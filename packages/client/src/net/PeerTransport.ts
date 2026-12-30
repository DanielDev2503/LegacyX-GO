import { BinaryProtocol, type PlayerPosition } from '@legacyx/core';
import type { IceLinkState, IceRouteLabel, WebRtcStatsSnapshot } from './PeerConnection';
import type { SignalingClient } from './SignalingClient';

export interface PlayerInfo {
  id: number;
  peerId: string;
  userId?: string | null;
  isGuest?: boolean;
  elo?: number;
  nickname: string;
  name?: string;
  team: 'red' | 'blue' | 'spectator';
  position?: PlayerPosition;
  teamOrder?: number;
  number: number;
  isAdmin: boolean;
  isHost?: boolean;
  avatar?: string;
  avatarType?: 'letters' | 'emoji' | string;
  avatarUrl?: string | null;
  avatarPresetId?: string;
  frameId?: string;
  tagId?: string | null;
  level?: number;
  prestige?: number;
  countryCode?: string;
  turboSkinId?: string;
  magnusSkinId?: string;
  goalExplosionId?: string;
  goalExplosionPhysics?: 'radial_push' | 'black_hole' | 'seismic_pulse';
  isBot?: boolean;
  botDifficulty?: 'easy' | 'medium' | 'hard';
  ping?: number;
  kit?: any;
  localKit?: any;
  visitorKit?: any;
  isTyping?: boolean;
}

export interface ClientProfileOptions {
  userId?: string | null;
  isGuest?: boolean;
  elo?: number;
  avatar?: string;
  avatarType?: string;
  avatarUrl?: string | null;
  avatarPresetId?: string;
  frameId?: string;
  tagId?: string | null;
  level?: number;
  prestige?: number;
  countryCode?: string;
  turboSkinId?: string;
  magnusSkinId?: string;
  goalExplosionId?: string;
  goalExplosionPhysics?: 'radial_push' | 'black_hole' | 'seismic_pulse';
  kit?: any;
  localKit?: any;
  visitorKit?: any;
}

export function buildClientHelloPayload(
  nickname: string,
  number: number,
  profile: ClientProfileOptions
): Record<string, unknown> {
  return {
    type: 'CLIENT_HELLO',
    name: nickname,
    nickname,
    userId: profile.userId ?? null,
    isGuest: profile.isGuest ?? true,
    elo: profile.elo,
    number,
    avatar: profile.avatar,
    avatarType: profile.avatarType,
    avatarUrl: profile.avatarUrl ?? null,
    avatarPresetId: profile.avatarPresetId ?? 'preset_cyber_01',
    frameId: profile.frameId ?? 'frame_default',
    tagId: profile.tagId ?? null,
    level: profile.level ?? 1,
    prestige: profile.prestige ?? 0,
    countryCode: profile.countryCode,
    turboSkinId: profile.turboSkinId ?? 'turbo_classic',
    magnusSkinId: profile.magnusSkinId ?? 'magnus_cyan',
    goalExplosionId: profile.goalExplosionId ?? 'explosion_cyber_wave',
    goalExplosionPhysics: profile.goalExplosionPhysics ?? 'radial_push',
    kit: profile.kit,
    localKit: profile.localKit,
    visitorKit: profile.visitorKit
  };
}

export class IceFallbackController {
  private attempts = 0;
  private timer: ReturnType<typeof setTimeout> | null = null;
  public usingRelay = false;

  constructor(
    private readonly attemptTimeoutMs: number,
    private readonly maxAttemptsBeforeRelay: number,
    private readonly hooks: {
      isActive: () => boolean;
      restartIce: () => void;
      activateRelay: () => void;
    }
  ) {}

  public reset(): void {
    this.clearTimer();
    this.attempts = 0;
    this.usingRelay = false;
  }

  public clearTimer(): void {
    if (this.timer) {
      clearTimeout(this.timer);
      this.timer = null;
    }
  }

  public scheduleCheck(): void {
    this.clearTimer();
    if (this.usingRelay || !this.hooks.isActive()) return;
    this.timer = setTimeout(() => {
      this.timer = null;
      this.onAttemptFailed();
    }, this.attemptTimeoutMs);
  }

  public onAttemptFailed(): void {
    this.clearTimer();
    if (this.usingRelay || !this.hooks.isActive()) return;
    this.attempts++;
    if (this.attempts < this.maxAttemptsBeforeRelay) {
      this.hooks.restartIce();
      this.scheduleCheck();
      return;
    }
    this.usingRelay = true;
    this.hooks.activateRelay();
  }
}

export interface PeerTransport {
  readonly peerId: string;
  readonly transportMode: 'webrtc' | 'ws-relay';
  linkState: IceLinkState;
  iceRoute: IceRouteLabel;
  candidateType: string;
  readonly unreliableBufferedAmount: number;
  onStatsUpdated: ((stats: WebRtcStatsSnapshot) => void) | null;
  sendReliable(data: unknown): void;
  sendUnreliable(buffer: ArrayBuffer): void;
  sendUnreliableMessage(msg: unknown): void;
  areChannelsOpen(): boolean;
  close(): void;
}

export interface WebSocketRelayTransportOptions {
  peerId: string;
  roomId: string;
  signaling: SignalingClient;
  isHost: boolean;
  onReliableMessage?: (msg: unknown) => void;
  onUnreliableSnapshot?: (buffer: ArrayBuffer) => void;
  onUnreliableInput?: (buffer: ArrayBuffer) => void;
  onUnreliableOpen?: () => void;
  onConnected?: () => void;
  onDisconnected?: () => void;
}

export class WebSocketRelayTransport implements PeerTransport {
  public readonly peerId: string;
  public readonly transportMode = 'ws-relay' as const;
  public linkState: IceLinkState = 'checking';
  public iceRoute: IceRouteLabel = 'Relay (WS)';
  public candidateType: string = 'relay';
  public onStatsUpdated: ((stats: WebRtcStatsSnapshot) => void) | null = null;

  private readonly roomId: string;
  private readonly signaling: SignalingClient;
  private readonly options: WebSocketRelayTransportOptions;
  private reliableOutbox: unknown[] = [];
  private isOpened = false;
  private isClosed = false;
  private bytesSent = 0;
  private bytesReceived = 0;

  private readonly boundOnRelayAck: (msg: any) => void;
  private readonly boundOnRelayReliable: (msg: any) => void;
  private readonly boundOnRelayUnreliable: (msg: any) => void;
  private readonly boundOnRelayBinary: (msg: { fromPeerId: string; payload: ArrayBuffer }) => void;
  private readonly boundOnRelayClose: (msg: any) => void;

  constructor(options: WebSocketRelayTransportOptions) {
    this.peerId = options.peerId;
    this.roomId = options.roomId;
    this.signaling = options.signaling;
    this.options = options;

    this.boundOnRelayAck = (msg) => {
      if (this.isClosed || msg?.fromPeerId !== this.peerId) return;
      this.markOpen();
    };

    this.boundOnRelayReliable = (msg) => {
      if (this.isClosed || msg?.fromPeerId !== this.peerId) return;
      if (!this.isOpened) {
        this.markOpen();
      }
      const data = msg?.data;
      if (typeof data === 'string') {
        this.bytesReceived += data.length;
        try {
          this.options.onReliableMessage?.(JSON.parse(data));
        } catch {
          this.options.onReliableMessage?.(data);
        }
      } else if (data !== undefined) {
        this.options.onReliableMessage?.(data);
      }
    };

    this.boundOnRelayUnreliable = (msg) => {
      if (this.isClosed || msg?.fromPeerId !== this.peerId) return;
      const data = msg?.data;
      if (typeof data === 'string') {
        this.bytesReceived += data.length;
        try {
          this.options.onReliableMessage?.(JSON.parse(data));
        } catch {
          this.options.onReliableMessage?.(data);
        }
      }
    };

    this.boundOnRelayBinary = (msg) => {
      if (this.isClosed || msg.fromPeerId !== this.peerId) return;
      const buffer = msg.payload;
      this.bytesReceived += buffer.byteLength;
      if (this.options.onUnreliableSnapshot || this.options.onUnreliableInput) {
        const type = BinaryProtocol.peekPacketType(buffer);
        if (type === BinaryProtocol.PKT_SNAPSHOT) {
          this.options.onUnreliableSnapshot?.(buffer);
        } else if (type === BinaryProtocol.PKT_INPUT || type === BinaryProtocol.PKT_INPUT_BUNDLE) {
          this.options.onUnreliableInput?.(buffer);
        } else if (buffer.byteLength >= 17) {
          this.options.onUnreliableSnapshot?.(buffer);
        } else {
          this.options.onUnreliableInput?.(buffer);
        }
      }
    };

    this.boundOnRelayClose = (msg) => {
      if (this.isClosed || msg?.fromPeerId !== this.peerId) return;
      this.closeInternal(false, true);
    };

    this.signaling.on('RELAY_ACK', this.boundOnRelayAck);
    this.signaling.on('RELAY_RELIABLE', this.boundOnRelayReliable);
    this.signaling.on('RELAY_UNRELIABLE', this.boundOnRelayUnreliable);
    this.signaling.on('RELAY_BINARY', this.boundOnRelayBinary);
    this.signaling.on('RELAY_CLOSE', this.boundOnRelayClose);
  }

  public initiate(): void {
    if (this.isClosed) return;
    if (this.options.isHost) {
      this.signaling.send({
        type: 'RELAY_ACK',
        roomId: this.roomId || undefined,
        targetPeerId: this.peerId
      });
      this.markOpen();
    } else {
      this.signaling.send({
        type: 'RELAY_OPEN',
        roomId: this.roomId || undefined,
        targetPeerId: this.peerId
      });
    }
  }

  private markOpen(): void {
    if (this.isOpened || this.isClosed) return;
    this.isOpened = true;
    this.linkState = 'connected';
    this.flushReliableOutbox();
    this.emitTelemetry();
    this.options.onUnreliableOpen?.();
    this.options.onConnected?.();
  }

  private emitTelemetry(): void {
    this.onStatsUpdated?.({
      rttMs: this.signaling.pingMs ?? 0,
      candidateType: 'relay',
      remoteCandidateType: 'relay',
      iceRoute: 'Relay (WS)',
      isRelay: true,
      bytesSent: this.bytesSent,
      bytesReceived: this.bytesReceived
    });
  }

  private flushReliableOutbox(): void {
    if (!this.isOpened || this.isClosed) return;
    while (this.reliableOutbox.length > 0) {
      const next = this.reliableOutbox.shift();
      this.sendReliable(next);
    }
  }

  public get unreliableBufferedAmount(): number {
    return this.signaling.ws?.bufferedAmount ?? 0;
  }

  public areChannelsOpen(): boolean {
    return this.isOpened && !this.isClosed && this.signaling.isOpen();
  }

  public sendReliable(data: unknown): void {
    if (this.isClosed) return;
    if (!this.isOpened || !this.signaling.isOpen()) {
      if (this.reliableOutbox.length >= 64) {
        this.reliableOutbox.shift();
      }
      this.reliableOutbox.push(data);
      return;
    }
    const payload = typeof data === 'string' ? data : data;
    this.bytesSent += typeof data === 'string' ? data.length : 64;
    this.signaling.send({
      type: 'RELAY_RELIABLE',
      roomId: this.roomId || undefined,
      targetPeerId: this.peerId,
      data: payload
    });
  }

  public sendUnreliable(buffer: ArrayBuffer): void {
    if (!this.isOpened || this.isClosed || !this.signaling.isOpen()) return;
    if (this.signaling.sendRelayBinary(this.peerId, buffer)) {
      this.bytesSent += buffer.byteLength;
    }
  }

  public sendUnreliableMessage(msg: unknown): void {
    if (!this.isOpened || this.isClosed || !this.signaling.isOpen()) return;
    const text = typeof msg === 'string' ? msg : JSON.stringify(msg);
    this.bytesSent += text.length;
    this.signaling.send({
      type: 'RELAY_UNRELIABLE',
      roomId: this.roomId || undefined,
      targetPeerId: this.peerId,
      data: text
    });
  }

  public close(): void {
    this.closeInternal(true, false);
  }

  private closeInternal(sendRemoteClose: boolean, notifyDisconnected: boolean): void {
    if (this.isClosed) return;
    this.isClosed = true;
    this.isOpened = false;
    this.linkState = 'closed';
    this.reliableOutbox.length = 0;

    this.signaling.off('RELAY_ACK', this.boundOnRelayAck);
    this.signaling.off('RELAY_RELIABLE', this.boundOnRelayReliable);
    this.signaling.off('RELAY_UNRELIABLE', this.boundOnRelayUnreliable);
    this.signaling.off('RELAY_BINARY', this.boundOnRelayBinary);
    this.signaling.off('RELAY_CLOSE', this.boundOnRelayClose);

    if (sendRemoteClose && this.signaling.isOpen()) {
      this.signaling.send({
        type: 'RELAY_CLOSE',
        roomId: this.roomId || undefined,
        targetPeerId: this.peerId
      });
    }
    if (notifyDisconnected) {
      this.options.onDisconnected?.();
    }
  }
}
