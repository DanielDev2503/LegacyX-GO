import { BinaryProtocol } from '@legacyx/core';

export type IceLinkState =
  'new' | 'checking' | 'connected' | 'Completed' | 'disconnected' | 'failed' | 'closed';
export type IceRouteLabel =
  'Direct P2P (LAN/host)' | 'Direct P2P (STUN/srflx)' | 'Relay (TURN)' | 'Relay (WS)' | 'Unknown';

export interface WebRtcStatsSnapshot {
  rttMs: number;
  candidateType: string;
  remoteCandidateType: string;
  iceRoute: IceRouteLabel;
  isRelay: boolean;
  bytesSent: number;
  bytesReceived: number;
}

export const SCTP_BACKPRESSURE_LIMIT_BYTES = 16384; // 16 KB cap para prevenir bufferbloat SCTP
export const DISCONNECTED_GRACE_MS = 5000; // Ventana de gracia 5–8 s antes de ICE restart
export const NAT_KEEPALIVE_INTERVAL_MS = 4000; // Ping NAT binario cada 3–5 s en DataChannel
export const STATS_POLL_INTERVAL_MS = 1000; // Sondeo asíncrono pc.getStats() cada 1 s
export const OP_KEEPALIVE = 0xff;
const NAT_KEEPALIVE_PACKET = new Uint8Array([OP_KEEPALIVE]).buffer;

export interface PeerConnectionConfig {
  iceServers?: RTCIceServer[];
  disconnectedGraceMs?: number;
  signalingClient?: {
    isOpen: () => boolean;
    reconnect: () => void;
  };
}

export interface PeerConnectionOptions {
  peerId: string;
  isInitiator?: boolean;
  unreliableOnly?: boolean;
  disconnectedGraceMs?: number;
  iceServers?: RTCIceServer[];
  signalingClient?: {
    isOpen: () => boolean;
    reconnect: () => void;
  };
  onSignal?: (signalData: unknown) => void;
  onReliableMessage?: (msg: unknown) => void;
  onUnreliableSnapshot?: (buffer: ArrayBuffer) => void;
  onUnreliableInput?: (buffer: ArrayBuffer) => void;
  onUnreliableOpen?: () => void;
  onConnected?: () => void;
  onDisconnected?: () => void;
}

export const DEFAULT_STUN_SERVERS = [
  'stun:stun.l.google.com:19302',
  'stun:stun1.l.google.com:19302'
];
let dynamicIceServers: RTCIceServer[] | null = null;

export function setDynamicIceServers(servers: RTCIceServer[] | null): void {
  dynamicIceServers = servers && servers.length > 0 ? servers : null;
}

export function parseIceUrls(rawValue: string | undefined, fallback: string[]): string[] {
  if (!rawValue || rawValue.trim() === '') return fallback;
  const parsed = rawValue
    .split(',')
    .map((u) => u.trim())
    .filter(Boolean);
  return parsed.length > 0 ? parsed : fallback;
}

export function readEnvTurnServers(env?: Record<string, string | undefined>): RTCIceServer[] {
  const e =
    env ?? (import.meta as unknown as { env?: Record<string, string | undefined> }).env ?? {};
  const stunUrls = parseIceUrls(e.VITE_ICE_STUN_URLS, DEFAULT_STUN_SERVERS);
  return [{ urls: stunUrls }];
}

export function getIceServers(env?: Record<string, string | undefined>): RTCIceServer[] {
  if (dynamicIceServers && dynamicIceServers.length > 0) {
    return dynamicIceServers;
  }
  return readEnvTurnServers(env);
}

export class PeerConnection {
  public readonly peerId: string;
  public readonly remotePeerId: string;
  public readonly transportMode = 'webrtc' as const;
  public pc: RTCPeerConnection;
  public dataChannel: RTCDataChannel | null = null;
  public reliableChannel: RTCDataChannel | null = null;
  public unreliableChannel: RTCDataChannel | null = null;
  public isInitiator: boolean;
  public linkState: IceLinkState = 'new';

  public onReliableMessage: ((data: string) => void) | null = null;
  public onUnreliableMessage: ((data: ArrayBuffer) => void) | null = null;
  public onUnreliableOpen: (() => void) | null = null;
  public onConnected: (() => void) | null = null;
  public onDisconnected: (() => void) | null = null;
  public onLocalDescription: ((sdp: RTCSessionDescriptionInit) => void) | null = null;
  public onLocalCandidate: ((candidate: RTCIceCandidateInit) => void) | null = null;
  public onIceRestartOffer: ((offer: RTCSessionDescriptionInit) => void) | null = null;
  public onStatsUpdated: ((stats: WebRtcStatsSnapshot) => void) | null = null;

  private pendingCandidates: RTCIceCandidateInit[] = [];
  private reliableOutbox: string[] = [];
  private isSettingRemoteDescription: boolean = false;
  private makingOffer: boolean = false;
  private iceRetryCount = 0;
  private readonly maxIceRetries = 3;
  private readonly disconnectedGraceMs: number;
  private iceRestartTimer: ReturnType<typeof setTimeout> | null = null;
  private isRecovering: boolean = false;
  private disconnectedGraceTimer: ReturnType<typeof setTimeout> | null = null;
  private natKeepAliveTimer: ReturnType<typeof setInterval> | null = null;
  private statsPollTimer: ReturnType<typeof setInterval> | null = null;
  private isPollingStats: boolean = false;
  public hasEverConnected: boolean = false;
  private notifiedConnected: boolean = false;
  private notifiedDisconnected: boolean = false;
  private signalingClient?: { isOpen: () => boolean; reconnect: () => void };
  private isClosingIntentionally = false;
  private options: PeerConnectionOptions | null = null;

  public rttMs: number = 0;
  public candidateType: string = 'unknown';
  public remoteCandidateType: string = 'unknown';
  public iceRoute: IceRouteLabel = 'Unknown';
  public bytesSent: number = 0;
  public bytesReceived: number = 0;

  constructor(
    peerIdOrOptions: string | PeerConnectionOptions,
    isInitiatorParam: boolean = false,
    config: PeerConnectionConfig = {}
  ) {
    if (typeof peerIdOrOptions === 'string') {
      this.peerId = peerIdOrOptions;
      this.remotePeerId = peerIdOrOptions;
      this.isInitiator = isInitiatorParam;
      this.signalingClient = config.signalingClient;
      this.disconnectedGraceMs = Math.max(500, config.disconnectedGraceMs ?? DISCONNECTED_GRACE_MS);
    } else {
      this.options = peerIdOrOptions;
      this.peerId = peerIdOrOptions.peerId;
      this.remotePeerId = peerIdOrOptions.peerId;
      this.isInitiator = Boolean(peerIdOrOptions.isInitiator);
      this.signalingClient = peerIdOrOptions.signalingClient;
      this.disconnectedGraceMs = Math.max(
        500,
        peerIdOrOptions.disconnectedGraceMs ?? DISCONNECTED_GRACE_MS
      );
      if (peerIdOrOptions.onUnreliableOpen)
        this.onUnreliableOpen = peerIdOrOptions.onUnreliableOpen;
      if (peerIdOrOptions.onConnected) this.onConnected = peerIdOrOptions.onConnected;
      if (peerIdOrOptions.onDisconnected) this.onDisconnected = peerIdOrOptions.onDisconnected;
      if (peerIdOrOptions.onSignal) {
        this.onLocalCandidate = (cand) => peerIdOrOptions.onSignal?.({ candidate: cand });
      }
    }

    const explicitIce =
      typeof peerIdOrOptions === 'string' ? config.iceServers : peerIdOrOptions.iceServers;
    const iceServers = explicitIce ?? getIceServers();

    const hasMeteredTurn = iceServers.some((s) => {
      const urls = Array.isArray(s.urls) ? s.urls : [s.urls];
      return urls.some(
        (u) =>
          typeof u === 'string' && (u.includes('relay.metered.ca') || u.includes('.metered.live'))
      );
    });

    if (hasMeteredTurn) {
      console.log('[WebRTC] Credenciales TURN activadas desde Metered.ca API.');
    }

    const pcConfig: RTCConfiguration = {
      iceServers,
      iceTransportPolicy: 'all',
      iceCandidatePoolSize: 4
    };
    try {
      this.pc = new RTCPeerConnection(pcConfig);
    } catch {
      this.pc = (RTCPeerConnection as unknown as (cfg: RTCConfiguration) => RTCPeerConnection)(
        pcConfig
      );
    }

    this.setupPeerEvents();

    if (this.isInitiator) {
      this.initChannels();
    }
  }

  private initChannels(): void {
    if (this.unreliableChannel || this.reliableChannel) return;
    // Unordered, no-retransmit UDP-like DataChannel for 60Hz snapshots & inputs
    const gameDc = this.pc.createDataChannel('game', {
      ordered: false,
      maxRetransmits: 0
    });
    this.setupUnreliableChannel(gameDc);

    if (!this.options?.unreliableOnly) {
      // Reliable ordered channel for critical match state, chat, and lobby control
      const reliableDc = this.pc.createDataChannel('reliable', {
        ordered: true
      });
      this.setupReliableChannel(reliableDc);
    }
  }

  private setupPeerEvents(): void {
    this.pc.onicecandidate = (event) => {
      if (event.candidate) {
        const init =
          typeof event.candidate.toJSON === 'function'
            ? event.candidate.toJSON()
            : (event.candidate as RTCIceCandidateInit);
        if (this.onLocalCandidate) {
          this.onLocalCandidate(init);
        }
      }
    };

    this.pc.oniceconnectionstatechange = () => {
      if (this.isClosingIntentionally) return;
      const state = this.pc.iceConnectionState;
      if (state === 'connected' || state === 'completed') {
        this.linkState = 'connected';
        this.iceRetryCount = 0;
        this.isRecovering = false;
        this.clearRestartTimer();
        this.clearDisconnectedGraceTimer();
        void this.auditIceConnection();
        if (this.areChannelsOpen()) {
          this.emitConnectedOnce();
        }
      } else if (state === 'disconnected') {
        this.linkState = 'disconnected';
        if (
          !this.isClosingIntentionally &&
          this.hasEverConnected &&
          !this.isRecovering &&
          !this.disconnectedGraceTimer
        ) {
          this.disconnectedGraceTimer = setTimeout(() => {
            this.disconnectedGraceTimer = null;
            if (
              !this.isClosingIntentionally &&
              (this.pc.iceConnectionState === 'disconnected' ||
                this.pc.iceConnectionState === 'failed')
            ) {
              this.scheduleRecovery();
            }
          }, this.disconnectedGraceMs);
        }
      } else if (state === 'failed') {
        this.linkState = 'failed';
        this.notifiedConnected = false;
        this.clearDisconnectedGraceTimer();
        if (!this.isClosingIntentionally) {
          if (this.hasEverConnected) {
            this.scheduleRecovery();
          } else {
            this.emitDisconnectedOnce();
            this.close();
          }
        }
      } else if (state === 'closed') {
        this.linkState = 'closed';
        this.notifiedConnected = false;
        this.clearRestartTimer();
        this.clearDisconnectedGraceTimer();
        if (!this.isClosingIntentionally) {
          this.emitDisconnectedOnce();
        }
      }
    };

    this.pc.onconnectionstatechange = () => {
      if (this.isClosingIntentionally) return;
      const state = this.pc.connectionState;
      if (state === 'connected') {
        this.linkState = 'connected';
        this.iceRetryCount = 0;
        this.isRecovering = false;
        this.clearRestartTimer();
        this.clearDisconnectedGraceTimer();
        if (this.areChannelsOpen()) {
          this.emitConnectedOnce();
        }
      } else if (state === 'failed') {
        this.linkState = 'failed';
        this.notifiedConnected = false;
        this.clearDisconnectedGraceTimer();
        if (!this.isClosingIntentionally) {
          if (this.hasEverConnected) {
            this.scheduleRecovery();
          } else {
            this.emitDisconnectedOnce();
            this.close();
          }
        }
      } else if (state === 'closed') {
        this.linkState = 'closed';
        this.notifiedConnected = false;
        this.clearRestartTimer();
        this.clearDisconnectedGraceTimer();
        if (!this.isClosingIntentionally) {
          this.emitDisconnectedOnce();
        }
      }
    };

    this.pc.ondatachannel = (event) => {
      const channel = event.channel;
      if (channel.label === 'reliable') {
        this.setupReliableChannel(channel);
      } else {
        this.setupUnreliableChannel(channel);
      }
    };
  }

  private clearRestartTimer(): void {
    if (this.iceRestartTimer) {
      clearTimeout(this.iceRestartTimer);
      this.iceRestartTimer = null;
    }
  }

  private clearDisconnectedGraceTimer(): void {
    if (this.disconnectedGraceTimer) {
      clearTimeout(this.disconnectedGraceTimer);
      this.disconnectedGraceTimer = null;
    }
  }

  private startNatKeepAlive(): void {
    if (this.natKeepAliveTimer || this.isClosingIntentionally) return;
    this.natKeepAliveTimer = setInterval(() => {
      if (this.isClosingIntentionally) {
        this.stopNatKeepAlive();
        return;
      }
      const target = this.unreliableChannel || this.dataChannel;
      if (
        target &&
        target.readyState === 'open' &&
        (target.bufferedAmount ?? 0) <= SCTP_BACKPRESSURE_LIMIT_BYTES
      ) {
        try {
          target.send(NAT_KEEPALIVE_PACKET);
        } catch {
          // Ignore transient keepalive failure
        }
      }
    }, NAT_KEEPALIVE_INTERVAL_MS);
  }

  private stopNatKeepAlive(): void {
    if (this.natKeepAliveTimer) {
      clearInterval(this.natKeepAliveTimer);
      this.natKeepAliveTimer = null;
    }
  }

  private startStatsPolling(): void {
    if (this.statsPollTimer || this.isClosingIntentionally) return;
    if (!this.pc || typeof this.pc.getStats !== 'function') return;
    void this.auditIceConnection();
    this.statsPollTimer = setInterval(() => {
      if (this.isClosingIntentionally) {
        this.stopStatsPolling();
        return;
      }
      if (!this.isPollingStats) {
        this.isPollingStats = true;
        void this.auditIceConnection().finally(() => {
          this.isPollingStats = false;
        });
      }
    }, STATS_POLL_INTERVAL_MS);
  }

  private stopStatsPolling(): void {
    if (this.statsPollTimer) {
      clearInterval(this.statsPollTimer);
      this.statsPollTimer = null;
    }
    this.isPollingStats = false;
  }

  private scheduleRecovery(): void {
    if (this.isClosingIntentionally) return;
    if (!this.hasEverConnected) return;
    if (this.isRecovering) return;

    if (this.iceRetryCount >= this.maxIceRetries) {
      this.isRecovering = false;
      this.linkState = 'failed';
      this.emitDisconnectedOnce();
      return;
    }

    this.isRecovering = true;
    const delayMs = Math.min(2000 * Math.pow(2, this.iceRetryCount), 6000);
    this.iceRetryCount++;

    this.clearRestartTimer();
    this.iceRestartTimer = setTimeout(async () => {
      this.iceRestartTimer = null;
      if (this.isClosingIntentionally) {
        this.isRecovering = false;
        return;
      }

      if (
        this.pc.iceConnectionState === 'connected' ||
        this.pc.iceConnectionState === 'completed' ||
        this.pc.connectionState === 'connected'
      ) {
        this.isRecovering = false;
        this.iceRetryCount = 0;
        return;
      }

      if (this.signalingClient && !this.signalingClient.isOpen()) {
        this.signalingClient.reconnect();
      } else {
        await this.executeIceRestart();
      }

      this.iceRestartTimer = setTimeout(() => {
        this.iceRestartTimer = null;
        if (
          !this.isClosingIntentionally &&
          this.pc.iceConnectionState !== 'connected' &&
          this.pc.iceConnectionState !== 'completed' &&
          this.pc.connectionState !== 'connected'
        ) {
          this.isRecovering = false;
          this.scheduleRecovery();
        }
      }, 4000);
    }, delayMs);
  }

  private emitConnectedOnce(): void {
    if (this.notifiedConnected) return;
    this.notifiedConnected = true;
    this.startStatsPolling();
    if (this.onConnected) this.onConnected();
  }

  private emitDisconnectedOnce(): void {
    if (this.isClosingIntentionally || this.notifiedDisconnected) return;
    this.notifiedDisconnected = true;
    if (this.onDisconnected) this.onDisconnected();
  }

  public async executeIceRestart(): Promise<RTCSessionDescriptionInit | null> {
    if (this.isClosingIntentionally) return null;
    this.notifiedConnected = false;
    this.makingOffer = true;
    try {
      if (typeof this.pc.restartIce === 'function') {
        this.pc.restartIce();
      }
      const offer = await this.pc.createOffer({ iceRestart: true });
      await this.pc.setLocalDescription(offer);
      if (this.onIceRestartOffer) {
        this.onIceRestartOffer(offer);
      } else if (this.onLocalDescription) {
        this.onLocalDescription(offer);
      } else if (this.options?.onSignal) {
        this.options.onSignal(offer);
      }
      return offer;
    } catch {
      return null;
    } finally {
      this.makingOffer = false;
    }
  }

  private static classifyIceRoute(localType: string, remoteType: string): IceRouteLabel {
    if (localType === 'relay' || remoteType === 'relay') return 'Relay (TURN)';
    if (
      localType === 'srflx' ||
      localType === 'prflx' ||
      remoteType === 'srflx' ||
      remoteType === 'prflx'
    ) {
      return 'Direct P2P (STUN/srflx)';
    }
    if (localType === 'host' || remoteType === 'host') return 'Direct P2P (LAN/host)';
    return 'Unknown';
  }

  public async auditIceConnection(): Promise<WebRtcStatsSnapshot> {
    if (!this.pc || typeof this.pc.getStats !== 'function') {
      return {
        rttMs: this.rttMs,
        candidateType: this.candidateType,
        remoteCandidateType: this.remoteCandidateType,
        iceRoute: this.iceRoute,
        isRelay: this.iceRoute === 'Relay (TURN)',
        bytesSent: this.bytesSent,
        bytesReceived: this.bytesReceived
      };
    }
    try {
      const stats = await this.pc.getStats();
      let activeLocalCandidateId: string | null = null;
      let activeRemoteCandidateId: string | null = null;
      let fallbackLocalId: string | null = null;
      let fallbackRemoteId: string | null = null;

      stats.forEach((report: any) => {
        if (report.type === 'candidate-pair' && report.state === 'succeeded') {
          if (report.nominated || report.selected) {
            if (
              typeof report.currentRoundTripTime === 'number' &&
              Number.isFinite(report.currentRoundTripTime)
            ) {
              this.rttMs = Math.max(1, Math.round(report.currentRoundTripTime * 1000));
            }
            if (typeof report.bytesSent === 'number') this.bytesSent = report.bytesSent;
            if (typeof report.bytesReceived === 'number') this.bytesReceived = report.bytesReceived;
            activeLocalCandidateId = report.localCandidateId ?? null;
            activeRemoteCandidateId = report.remoteCandidateId ?? null;
          } else if (!fallbackLocalId) {
            fallbackLocalId = report.localCandidateId ?? null;
            fallbackRemoteId = report.remoteCandidateId ?? null;
          }
        }
      });

      const resolvedLocalId = activeLocalCandidateId ?? fallbackLocalId;
      const resolvedRemoteId = activeRemoteCandidateId ?? fallbackRemoteId;
      let localType = this.candidateType;
      let remoteType = this.remoteCandidateType;

      if (resolvedLocalId || resolvedRemoteId) {
        stats.forEach((report: any) => {
          if (
            resolvedLocalId &&
            report.id === resolvedLocalId &&
            report.type === 'local-candidate'
          ) {
            localType = report.candidateType || 'unknown';
          } else if (
            resolvedRemoteId &&
            report.id === resolvedRemoteId &&
            report.type === 'remote-candidate'
          ) {
            remoteType = report.candidateType || 'unknown';
          }
        });
      }

      this.remoteCandidateType = remoteType;
      this.iceRoute = PeerConnection.classifyIceRoute(localType, remoteType);
      this.candidateType = this.iceRoute === 'Relay (TURN)' ? 'relay' : localType;

      const snapshot: WebRtcStatsSnapshot = {
        rttMs: this.rttMs,
        candidateType: this.candidateType,
        remoteCandidateType: this.remoteCandidateType,
        iceRoute: this.iceRoute,
        isRelay: this.iceRoute === 'Relay (TURN)',
        bytesSent: this.bytesSent,
        bytesReceived: this.bytesReceived
      };
      this.onStatsUpdated?.(snapshot);
      return snapshot;
    } catch {
      // Ignore stats error in mock environments
    }
    return {
      rttMs: this.rttMs,
      candidateType: this.candidateType,
      remoteCandidateType: this.remoteCandidateType,
      iceRoute: this.iceRoute,
      isRelay: this.iceRoute === 'Relay (TURN)',
      bytesSent: this.bytesSent,
      bytesReceived: this.bytesReceived
    };
  }

  public async measureRtt(): Promise<number> {
    const res = await this.auditIceConnection();
    return res.rttMs;
  }

  public getRtt(): number {
    return this.rttMs;
  }

  private setupReliableChannel(channel: RTCDataChannel): void {
    this.reliableChannel = channel;
    try {
      channel.bufferedAmountLowThreshold = SCTP_BACKPRESSURE_LIMIT_BYTES;
    } catch {
      // Ignore readonly/mock DataChannel property
    }
    channel.onopen = () => {
      this.hasEverConnected = true;
      this.linkState = 'connected';
      this.flushReliableOutbox();
      if (this.areChannelsOpen()) {
        this.emitConnectedOnce();
      }
    };
    channel.onclose = () => {
      if (!this.isClosingIntentionally) {
        this.emitDisconnectedOnce();
      }
    };
    channel.onerror = (event) => {
      if (this.isClosingIntentionally) return;
      console.warn(`[WebRTC] Reliable DataChannel error for peer ${this.peerId}:`, event);
      this.emitDisconnectedOnce();
    };
    channel.onmessage = (event) => {
      if (typeof event.data === 'string') {
        if (this.onReliableMessage) this.onReliableMessage(event.data);
        if (this.options?.onReliableMessage) {
          try {
            this.options.onReliableMessage(JSON.parse(event.data));
          } catch {
            this.options.onReliableMessage(event.data);
          }
        }
      }
    };
  }

  private setupUnreliableChannel(channel: RTCDataChannel): void {
    channel.binaryType = 'arraybuffer';
    try {
      channel.bufferedAmountLowThreshold = SCTP_BACKPRESSURE_LIMIT_BYTES;
    } catch {
      // Ignore readonly/mock DataChannel property
    }
    this.unreliableChannel = channel;
    this.dataChannel = channel;

    channel.onopen = () => {
      this.linkState = 'connected';
      this.startNatKeepAlive();
      this.flushReliableOutbox();
      if (this.onUnreliableOpen) this.onUnreliableOpen();
      if (this.areChannelsOpen()) {
        this.emitConnectedOnce();
      }
    };

    channel.onclose = () => {
      this.stopNatKeepAlive();
      if (!this.isClosingIntentionally) {
        this.emitDisconnectedOnce();
      }
    };

    channel.onerror = (event) => {
      if (this.isClosingIntentionally) return;
      this.stopNatKeepAlive();
      console.warn(`[WebRTC] Unreliable DataChannel error for peer ${this.peerId}:`, event);
      this.emitDisconnectedOnce();
    };

    channel.onmessage = (event) => {
      if (typeof event.data === 'string') {
        if (this.onReliableMessage) this.onReliableMessage(event.data);
        if (this.options?.onReliableMessage) {
          try {
            this.options.onReliableMessage(JSON.parse(event.data));
          } catch {
            this.options.onReliableMessage(event.data);
          }
        }
      } else if (event.data instanceof ArrayBuffer) {
        // Ignorar ping NAT Keep-Alive binario mínimo (1 byte 0xff) sin alocaciones
        if (
          event.data.byteLength === 1 &&
          BinaryProtocol.peekPacketType(event.data) === OP_KEEPALIVE
        ) {
          return;
        }
        if (this.onUnreliableMessage) this.onUnreliableMessage(event.data);
        if (this.options?.onUnreliableSnapshot || this.options?.onUnreliableInput) {
          const type = BinaryProtocol.peekPacketType(event.data);
          if (type === BinaryProtocol.PKT_SNAPSHOT) {
            this.options.onUnreliableSnapshot?.(event.data);
          } else if (
            type === BinaryProtocol.PKT_INPUT ||
            type === BinaryProtocol.PKT_INPUT_BUNDLE
          ) {
            this.options.onUnreliableInput?.(event.data);
          } else if (event.data.byteLength >= 17) {
            this.options.onUnreliableSnapshot?.(event.data);
          } else {
            this.options.onUnreliableInput?.(event.data);
          }
        }
      }
    };
  }

  public async createOffer(): Promise<RTCSessionDescriptionInit> {
    if (!this.unreliableChannel && !this.reliableChannel && this.options) {
      this.initChannels();
    }
    this.makingOffer = true;
    try {
      const offer = await this.pc.createOffer();
      await this.pc.setLocalDescription(offer);
      if (this.onLocalDescription) this.onLocalDescription(offer);
      if (this.options?.onSignal) this.options.onSignal(offer);
      return offer;
    } finally {
      this.makingOffer = false;
    }
  }

  private createSessionDesc(desc: RTCSessionDescriptionInit): RTCSessionDescriptionInit {
    if (typeof RTCSessionDescription === 'undefined') return desc;
    try {
      return new RTCSessionDescription(desc);
    } catch {
      return (
        RTCSessionDescription as unknown as (
          d: RTCSessionDescriptionInit
        ) => RTCSessionDescriptionInit
      )(desc);
    }
  }

  private createIceCand(cand: RTCIceCandidateInit): RTCIceCandidateInit {
    if (typeof RTCIceCandidate === 'undefined') return cand;
    try {
      return new RTCIceCandidate(cand);
    } catch {
      return (RTCIceCandidate as unknown as (c: RTCIceCandidateInit) => RTCIceCandidateInit)(cand);
    }
  }

  public async handleOffer(offer: RTCSessionDescriptionInit): Promise<RTCSessionDescriptionInit> {
    const isPolite = !this.isInitiator;
    const offerCollision =
      this.makingOffer ||
      (this.pc.signalingState !== undefined && this.pc.signalingState !== 'stable');
    if (offerCollision) {
      if (!isPolite) {
        // Host impolite: descarta oferta concurrente (glare) y mantiene su propia oferta
        return this.pc.localDescription ?? offer;
      }
      try {
        await this.pc.setLocalDescription({ type: 'rollback' });
      } catch {
        // Ignore in mocks lacking rollback support
      }
    }

    this.isSettingRemoteDescription = true;
    try {
      await this.pc.setRemoteDescription(this.createSessionDesc(offer));
    } finally {
      this.isSettingRemoteDescription = false;
    }
    await this.flushPendingCandidates();

    const answer = await this.pc.createAnswer();
    await this.pc.setLocalDescription(answer);
    if (this.onLocalDescription) this.onLocalDescription(answer);
    if (this.options?.onSignal) this.options.onSignal(answer);
    return answer;
  }

  public async handleAnswer(answer: RTCSessionDescriptionInit): Promise<void> {
    if (this.pc.signalingState === 'stable') return;
    this.isSettingRemoteDescription = true;
    try {
      await this.pc.setRemoteDescription(this.createSessionDesc(answer));
    } finally {
      this.isSettingRemoteDescription = false;
    }
    await this.flushPendingCandidates();
  }

  public async handleCandidate(candidate: RTCIceCandidateInit): Promise<void> {
    return this.handleRemoteCandidate(candidate);
  }

  public async handleRemoteCandidate(candidate: RTCIceCandidateInit): Promise<void> {
    if (
      !this.pc.remoteDescription ||
      !this.pc.remoteDescription.type ||
      this.isSettingRemoteDescription
    ) {
      this.pendingCandidates.push(candidate);
      return;
    }
    try {
      await this.pc.addIceCandidate(this.createIceCand(candidate));
    } catch {
      // Ignore benign late candidate errors
    }
  }

  public async handleSignal(signal: unknown): Promise<void> {
    const data = signal as {
      type?: RTCSdpType;
      sdp?: string;
      candidate?: RTCIceCandidateInit;
    };
    if (data.type === 'offer') {
      await this.handleOffer(data as RTCSessionDescriptionInit);
    } else if (data.type === 'answer') {
      await this.handleAnswer(data as RTCSessionDescriptionInit);
    } else if (data.candidate) {
      await this.handleRemoteCandidate(data.candidate);
    }
  }

  private async flushPendingCandidates(): Promise<void> {
    if (!this.pc.remoteDescription) return;
    while (this.pendingCandidates.length > 0) {
      const candidate = this.pendingCandidates.shift();
      if (candidate) {
        try {
          await this.pc.addIceCandidate(this.createIceCand(candidate));
        } catch {
          // Ignore invalid candidate
        }
      }
    }
  }

  public getPendingCandidateCount(): number {
    return this.pendingCandidates.length;
  }

  private flushReliableOutbox(): void {
    if (this.reliableOutbox.length === 0) return;
    const channel =
      this.reliableChannel && this.reliableChannel.readyState === 'open'
        ? this.reliableChannel
        : this.options?.unreliableOnly && this.dataChannel && this.dataChannel.readyState === 'open'
          ? this.dataChannel
          : null;
    if (!channel) return;
    while (this.reliableOutbox.length > 0) {
      const msg = this.reliableOutbox.shift()!;
      try {
        channel.send(msg);
      } catch {
        this.reliableOutbox.unshift(msg);
        break;
      }
    }
  }

  public sendReliable(data: unknown): void {
    const payload = typeof data === 'string' ? data : JSON.stringify(data);
    if (this.reliableChannel && this.reliableChannel.readyState === 'open') {
      try {
        this.reliableChannel.send(payload);
        return;
      } catch {
        // Fall through to bounded queue on transient send failure
      }
    } else if (
      this.options?.unreliableOnly &&
      this.dataChannel &&
      this.dataChannel.readyState === 'open'
    ) {
      try {
        this.dataChannel.send(payload);
        return;
      } catch {
        // Fall through to bounded queue
      }
    }
    if (this.reliableOutbox.length >= 64) {
      this.reliableOutbox.shift();
    }
    this.reliableOutbox.push(payload);
  }

  public get unreliableBufferedAmount(): number {
    const target = this.unreliableChannel || this.dataChannel;
    return target?.bufferedAmount ?? 0;
  }

  public sendUnreliable(buffer: ArrayBuffer): void {
    const target = this.unreliableChannel || this.dataChannel;
    if (target && target.readyState === 'open') {
      try {
        if ((target.bufferedAmount ?? 0) <= SCTP_BACKPRESSURE_LIMIT_BYTES) {
          target.send(buffer);
        }
      } catch {
        // Ignore transient UDP-like drop
      }
    }
  }

  public sendUnreliableMessage(msg: unknown): void {
    const target = this.unreliableChannel || this.dataChannel;
    if (target && target.readyState === 'open') {
      try {
        if ((target.bufferedAmount ?? 0) <= SCTP_BACKPRESSURE_LIMIT_BYTES) {
          target.send(typeof msg === 'string' ? msg : JSON.stringify(msg));
        }
      } catch {
        // Ignore transient drop
      }
    }
  }

  public areChannelsOpen(): boolean {
    const uOpen = Boolean(this.unreliableChannel && this.unreliableChannel.readyState === 'open');
    if (this.options?.unreliableOnly) {
      return uOpen;
    }
    const rOpen = Boolean(this.reliableChannel && this.reliableChannel.readyState === 'open');
    return uOpen && rOpen;
  }

  public get currentRecoveryAttempts(): number {
    return this.iceRetryCount;
  }

  public get isRecoveryActive(): boolean {
    return this.isRecovering;
  }

  public close(): void {
    if (this.isClosingIntentionally) return;
    this.isClosingIntentionally = true;
    this.isRecovering = false;
    this.notifiedConnected = false;
    this.clearRestartTimer();
    this.clearDisconnectedGraceTimer();
    this.stopNatKeepAlive();
    this.stopStatsPolling();
    this.pendingCandidates = [];
    if (this.reliableChannel) {
      this.reliableChannel.onopen = null;
      this.reliableChannel.onclose = null;
      this.reliableChannel.onerror = null;
      this.reliableChannel.onmessage = null;
      try {
        this.reliableChannel.close();
      } catch {
        // Ignore close error on already-closed channel
      }
      this.reliableChannel = null;
    }
    if (this.unreliableChannel) {
      this.unreliableChannel.onopen = null;
      this.unreliableChannel.onclose = null;
      this.unreliableChannel.onerror = null;
      this.unreliableChannel.onmessage = null;
      try {
        this.unreliableChannel.close();
      } catch {
        // Ignore close error on already-closed channel
      }
      this.unreliableChannel = null;
    }
    this.dataChannel = null;
    try {
      this.pc.close();
    } catch {
      // Ignore close error on already-closed RTCPeerConnection
    }
    this.linkState = 'closed';
  }
}
