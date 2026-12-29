import {
  BinaryProtocol,
  MatchPhase,
  type GameStateSnapshot,
  type PlayerPosition
} from '@legacyx/core';
import { PeerConnection, type IceRouteLabel } from './PeerConnection';
import { SignalingClient } from './SignalingClient';
import { NetworkImpairmentSimulator } from './NetworkImpairmentSimulator';
import type { PlayerInfo } from './NetworkHost';
import { gameUI } from '../ui/state/gameUI.svelte.js';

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

export class NetworkClient {
  private signaling: SignalingClient;
  private peer: PeerConnection | null = null;
  private hostPeerId: string = '';
  private iceServers: RTCIceServer[] = [];
  private profile: ClientProfileOptions;
  private helloSent: boolean = false;
  private isDisconnecting: boolean = false;
  private roomClosedNotified: boolean = false;

  private boundOnWelcome!: (msg: any) => void;
  private boundOnJoinSuccess!: (msg: any) => void;
  private boundOnSignal!: (msg: any) => void;
  private boundOnPeerLeft!: (msg: any) => void;
  private boundOnRoomClosed!: (msg: any) => void;
  private boundOnRoomClosedNotice!: (msg: any) => void;
  private boundOnHostDisconnect!: (msg: any) => void;
  private boundOnHostReconnecting!: (msg: any) => void;
  private boundOnHostReconnected!: (msg: any) => void;
  private boundOnModerationNotice!: (msg: any) => void;

  private signalQueue: Promise<void> = Promise.resolve();
  public initialHandshakeConfirmed: boolean = false;
  private handshakeRetryTimer: ReturnType<typeof setTimeout> | null = null;
  private handshakeAttempts: number = 0;
  private handshakeWaiters: Array<(ok: boolean) => void> = [];
  private static readonly HANDSHAKE_RETRY_MS = 5000;
  private static readonly MAX_HANDSHAKE_RETRIES = 3;

  public roomId: string = '';
  public roomName: string = '';
  public localPlayerId: number | null = null;
  public players: PlayerInfo[] = [];
  public teamsLocked: boolean = false;
  public latestSnapshot: GameStateSnapshot | null = null;
  public activeGoalScorerId: number | null = null;
  private readonly scratchSnapshotA: GameStateSnapshot = {
    tick: 0,
    phase: MatchPhase.STOP,
    matchTimer: 0,
    redScore: 0,
    blueScore: 0,
    soundMask: 0,
    kickoffActive: false,
    isGoldenGoal: false,
    isNeutralKickoff: true,
    kickoffPossessingTeam: 'red',
    discs: []
  };
  private readonly scratchSnapshotB: GameStateSnapshot = {
    tick: 0,
    phase: MatchPhase.STOP,
    matchTimer: 0,
    redScore: 0,
    blueScore: 0,
    soundMask: 0,
    kickoffActive: false,
    isGoldenGoal: false,
    isNeutralKickoff: true,
    kickoffPossessingTeam: 'red',
    discs: []
  };
  private scratchDecodedSnapshot: GameStateSnapshot = this.scratchSnapshotA;
  private scratchPublishedSnapshot: GameStateSnapshot = this.scratchSnapshotB;

  // Telemetría real WebRTC + Packet Loss Zero-GC (Fase 4)
  public packetLossPct: number = 0;
  public iceRoute: IceRouteLabel = 'Unknown';
  public webrtcRttMs: number = 0;
  private lossWindowExpected: number = 0;
  private lossWindowMissing: number = 0;
  private lastLossTrackTick: number = -1;
  private prevDeltaTick: number = 0;
  private consecutiveStride2Count: number = 0;
  private stride40HzPairCount: number = 0;
  private nominalSnapshotStride: number = 1;

  // Simulador sintético de red 4G en vivo (/simlag)
  private uplinkImpairment: NetworkImpairmentSimulator<ArrayBuffer | string> | null = null;
  private downlinkImpairment: NetworkImpairmentSimulator<
    ArrayBuffer | Record<string, unknown>
  > | null = null;
  private impairmentTimer: ReturnType<typeof setInterval> | null = null;

  private highestSnapshotTick: number = -1;
  private lastSnapshotPhase: number | null = null;
  private lastSyncedStadiumId: string | null = null;
  private lastSyncedConfigSig: string = '';
  private rttSamples: number[] = [];
  private pingWarmupTimers: ReturnType<typeof setTimeout>[] = [];

  public onConnected?: (playerId: number) => void;
  public onDisconnected?: () => void;
  public onRoomClosed?: (
    reason?: 'kicked' | 'banned' | 'closed',
    message?: string,
    roomName?: string
  ) => void;
  public onPlayerListUpdated?: (players: PlayerInfo[]) => void;
  public onRoomStateSync?: (msg: Record<string, unknown>) => void;
  public onGoalScorerIdChanged?: (id: number | null) => void;
  public onChatMessage?: (
    sender: string,
    text: string,
    team?: string,
    isHost?: boolean,
    id?: string
  ) => void;
  public onEmote?: (playerId: number, emoji: string) => void;
  public onGameFx?: (fx: string, intensity?: number, countdownValue?: number) => void;
  public onGoalExplosion?: (
    goalX: number,
    goalY: number,
    explosionId: string,
    physicsType: 'radial_push' | 'black_hole' | 'seismic_pulse',
    scorerPlayerId: number | null,
    isOwnGoal: boolean
  ) => void;
  public onMatchBanner?: (banner: Record<string, unknown>) => void;
  public onScoreEvent?: (payload: Record<string, unknown>) => void;
  public onSnapshotBuffer?: (buffer: ArrayBuffer) => void;
  public onSnapshotDecoded?: (snapshot: GameStateSnapshot) => void;

  private nickname: string;
  private number: number;
  // Ring buffer Zero-GC de los últimos 4 inputs sin confirmar para redundancia 4x (OP_INPUT_BUNDLE, 38 bytes)
  private readonly inputHistory: Array<{
    sequence: number;
    tick: number;
    inputMask: number;
    aimAngle: number | null;
    aimThrottle: number;
  }> = [
    { sequence: 0, tick: 0, inputMask: 0, aimAngle: null, aimThrottle: 0 },
    { sequence: 0, tick: 0, inputMask: 0, aimAngle: null, aimThrottle: 0 },
    { sequence: 0, tick: 0, inputMask: 0, aimAngle: null, aimThrottle: 0 },
    { sequence: 0, tick: 0, inputMask: 0, aimAngle: null, aimThrottle: 0 }
  ];
  private inputHistoryCount: number = 0;
  private readonly reusableBundleBuffers: [ArrayBuffer, ArrayBuffer, ArrayBuffer, ArrayBuffer] = [
    new ArrayBuffer(
      BinaryProtocol.INPUT_BUNDLE_HEADER_SIZE + BinaryProtocol.INPUT_BUNDLE_ENTRY_SIZE
    ),
    new ArrayBuffer(
      BinaryProtocol.INPUT_BUNDLE_HEADER_SIZE + BinaryProtocol.INPUT_BUNDLE_ENTRY_SIZE * 2
    ),
    new ArrayBuffer(
      BinaryProtocol.INPUT_BUNDLE_HEADER_SIZE + BinaryProtocol.INPUT_BUNDLE_ENTRY_SIZE * 3
    ),
    new ArrayBuffer(
      BinaryProtocol.INPUT_BUNDLE_HEADER_SIZE + BinaryProtocol.INPUT_BUNDLE_ENTRY_SIZE * 4
    )
  ];
  private pingIntervalId: ReturnType<typeof setInterval> | null = null;

  constructor(
    signaling: SignalingClient,
    nickname: string,
    number: number = 7,
    profile: ClientProfileOptions = {}
  ) {
    this.signaling = signaling;
    this.nickname = nickname;
    this.number = number;
    this.profile = profile;
    this.setupSignalingListeners();
  }

  public async connectToHost(hostPeerId: string): Promise<void> {
    if (!hostPeerId) return;
    this.hostPeerId = hostPeerId;
    await this.signaling.whenIceReady();
    if (!this.peer && !this.isDisconnecting) {
      this.initPeerConnection();
    }
  }

  public waitForInitialHandshake(timeoutMs: number = 15_000): Promise<boolean> {
    if (this.initialHandshakeConfirmed && this.localPlayerId !== null) {
      return Promise.resolve(true);
    }
    if (this.isDisconnecting || this.roomClosedNotified) {
      return Promise.resolve(false);
    }
    return new Promise<boolean>((resolve) => {
      let settled = false;
      const done = (ok: boolean) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        resolve(ok);
      };
      const timer = setTimeout(
        () => {
          const idx = this.handshakeWaiters.indexOf(done);
          if (idx !== -1) this.handshakeWaiters.splice(idx, 1);
          done(false);
        },
        Math.max(1000, timeoutMs)
      );
      this.handshakeWaiters.push(done);
    });
  }

  private resolveHandshakeWaiters(ok: boolean): void {
    this.clearHandshakeRetryTimer();
    const waiters = this.handshakeWaiters.splice(0);
    for (let i = 0; i < waiters.length; i++) {
      waiters[i]!(ok);
    }
  }

  private clearHandshakeRetryTimer(): void {
    if (this.handshakeRetryTimer) {
      clearTimeout(this.handshakeRetryTimer);
      this.handshakeRetryTimer = null;
    }
  }

  private startAtomicHandshake(): void {
    if (this.initialHandshakeConfirmed || this.isDisconnecting || !this.peer) return;
    if (!this.peer.areChannelsOpen()) return;
    this.helloSent = true;
    this.handshakeAttempts = 1;
    this.sendClientHello();
    this.scheduleHandshakeRetry();
  }

  private scheduleHandshakeRetry(): void {
    this.clearHandshakeRetryTimer();
    if (this.initialHandshakeConfirmed || this.isDisconnecting) return;
    this.handshakeRetryTimer = setTimeout(() => {
      this.handshakeRetryTimer = null;
      if (this.initialHandshakeConfirmed || this.isDisconnecting || !this.peer) return;
      if (this.handshakeAttempts >= NetworkClient.MAX_HANDSHAKE_RETRIES) {
        this.resolveHandshakeWaiters(false);
        return;
      }
      this.handshakeAttempts++;
      if (!this.peer.areChannelsOpen()) {
        void this.peer.executeIceRestart();
      } else {
        this.sendClientHello();
      }
      this.scheduleHandshakeRetry();
    }, NetworkClient.HANDSHAKE_RETRY_MS);
  }

  public updateProfile(nickname: string, profile: ClientProfileOptions = {}): void {
    this.nickname = nickname;
    this.profile = { ...this.profile, ...profile };
    this.sendClientHello();
  }

  private sendClientHello(): void {
    if (!this.peer) return;
    this.peer.sendReliable({
      type: 'CLIENT_HELLO',
      name: this.nickname,
      nickname: this.nickname,
      userId: this.profile.userId ?? null,
      isGuest: this.profile.isGuest ?? true,
      elo: this.profile.elo,
      number: this.number,
      avatar: this.profile.avatar,
      avatarType: this.profile.avatarType,
      avatarUrl: this.profile.avatarUrl ?? null,
      avatarPresetId: this.profile.avatarPresetId ?? 'preset_cyber_01',
      frameId: this.profile.frameId ?? 'frame_default',
      tagId: this.profile.tagId ?? null,
      level: this.profile.level ?? 1,
      prestige: this.profile.prestige ?? 0,
      countryCode: this.profile.countryCode,
      turboSkinId: this.profile.turboSkinId ?? 'turbo_classic',
      magnusSkinId: this.profile.magnusSkinId ?? 'magnus_cyan',
      goalExplosionId: this.profile.goalExplosionId ?? 'explosion_cyber_wave',
      goalExplosionPhysics: this.profile.goalExplosionPhysics ?? 'radial_push',
      kit: this.profile.kit,
      localKit: this.profile.localKit,
      visitorKit: this.profile.visitorKit
    });
  }

  private setupSignalingListeners(): void {
    this.boundOnWelcome = (msg) => {
      if (msg.iceServers) {
        this.iceServers = msg.iceServers;
      }
    };

    this.boundOnJoinSuccess = async (msg) => {
      if (typeof msg.roomId === 'string' && msg.roomId) {
        this.roomId = msg.roomId;
      }
      if (typeof msg.roomName === 'string' && msg.roomName) {
        this.roomName = msg.roomName;
      }
      const hId = (msg.hostPeerId ?? msg.hostId) as string;
      if (
        this.peer &&
        (this.peer.linkState === 'connected' || this.peer.linkState === 'Completed') &&
        this.peer.areChannelsOpen()
      ) {
        if (hId) {
          this.hostPeerId = hId;
        }
        return;
      }
      if (this.peer && (this.peer.linkState === 'closed' || this.peer.linkState === 'failed')) {
        this.peer.close();
        this.peer = null;
      }
      if (hId) {
        await this.connectToHost(hId);
      }
    };

    this.boundOnSignal = (msg) => {
      const fromPeerId = (msg.fromPeerId ?? msg.senderPeerId ?? msg.fromId) as string;
      if (!this.hostPeerId && fromPeerId) {
        this.hostPeerId = fromPeerId;
      }
      if (fromPeerId !== this.hostPeerId) return;
      // Garantiza orden estricto y espera iceConfigReady ANTES de instanciar RTCPeerConnection
      this.signalQueue = this.signalQueue
        .then(async () => {
          if (this.isDisconnecting) return;
          if (!this.peer) {
            await this.signaling.whenIceReady();
            if (this.isDisconnecting) return;
            if (!this.peer) {
              this.initPeerConnection();
            }
          }
          if (this.peer) {
            await this.peer.handleSignal(msg.data ?? msg);
          }
        })
        .catch(() => {
          // Ignore stale signal error during teardown
        });
    };

    this.boundOnPeerLeft = (msg) => {
      if (msg.peerId && msg.peerId === this.hostPeerId) {
        this.notifyRoomClosed(
          'closed',
          'El anfitrión ha abandonado la sala.',
          typeof msg.roomName === 'string' ? msg.roomName : undefined
        );
      }
    };

    this.boundOnRoomClosed = (msg) => {
      if (msg?.roomId && this.roomId && msg.roomId !== this.roomId) return;
      this.notifyRoomClosed(
        'closed',
        String(msg?.reason || msg?.message || 'El anfitrión ha cerrado la sala.'),
        typeof msg?.roomName === 'string' ? msg.roomName : undefined
      );
    };

    this.boundOnRoomClosedNotice = (msg) => {
      if (msg?.roomId && this.roomId && msg.roomId !== this.roomId) return;
      this.notifyRoomClosed(
        'closed',
        String(msg?.message || msg?.reason || 'La sala ha sido cerrada por el anfitrión.'),
        typeof msg?.roomName === 'string' ? msg.roomName : undefined
      );
    };

    this.boundOnHostDisconnect = (msg) => {
      if (msg?.roomId && this.roomId && msg.roomId !== this.roomId) return;
      this.notifyRoomClosed(
        'closed',
        'El anfitrión ha cerrado la sala o se ha desconectado.',
        typeof msg?.roomName === 'string' ? msg.roomName : undefined
      );
    };

    this.boundOnModerationNotice = (msg) => {
      if (msg?.roomId && this.roomId && msg.roomId !== this.roomId) return;
      const reason = msg?.kind === 'banned' ? 'banned' : 'kicked';
      const defaultMsg =
        reason === 'banned'
          ? 'Has sido baneado de la sala por el anfitrión.'
          : 'Has sido expulsado de la sala por el anfitrión.';
      this.notifyRoomClosed(
        reason,
        typeof msg?.reason === 'string' && msg.reason.trim() ? msg.reason : defaultMsg,
        typeof msg?.roomName === 'string' ? msg.roomName : undefined
      );
    };

    this.boundOnHostReconnecting = (msg) => {
      if (msg?.roomId && this.roomId && msg.roomId !== this.roomId) return;
      // Mantener el enlace P2P vivo durante la ventana de gracia del Host
    };

    this.boundOnHostReconnected = (msg) => {
      if (msg?.roomId && this.roomId && msg.roomId !== this.roomId) return;
      if (typeof msg?.hostPeerId === 'string' && msg.hostPeerId) {
        this.hostPeerId = msg.hostPeerId;
      }
    };

    this.signaling.on('WELCOME', this.boundOnWelcome);
    this.signaling.on('JOIN_SUCCESS', this.boundOnJoinSuccess);
    this.signaling.on('SIGNAL', this.boundOnSignal);
    this.signaling.on('PEER_LEFT', this.boundOnPeerLeft);
    this.signaling.on('ROOM_CLOSED', this.boundOnRoomClosed);
    this.signaling.on('room_closed', this.boundOnRoomClosed);
    this.signaling.on('ROOM_CLOSED_NOTICE', this.boundOnRoomClosedNotice);
    this.signaling.on('HOST_DISCONNECT', this.boundOnHostDisconnect);
    this.signaling.on('HOST_RECONNECTING', this.boundOnHostReconnecting);
    this.signaling.on('HOST_RECONNECTED', this.boundOnHostReconnected);
    this.signaling.on('ROOM_MODERATION_NOTICE', this.boundOnModerationNotice);
  }

  private cleanupSignalingListeners(): void {
    this.signaling.off('WELCOME', this.boundOnWelcome);
    this.signaling.off('JOIN_SUCCESS', this.boundOnJoinSuccess);
    this.signaling.off('SIGNAL', this.boundOnSignal);
    this.signaling.off('PEER_LEFT', this.boundOnPeerLeft);
    this.signaling.off('ROOM_CLOSED', this.boundOnRoomClosed);
    this.signaling.off('room_closed', this.boundOnRoomClosed);
    this.signaling.off('ROOM_CLOSED_NOTICE', this.boundOnRoomClosedNotice);
    this.signaling.off('HOST_DISCONNECT', this.boundOnHostDisconnect);
    this.signaling.off('HOST_RECONNECTING', this.boundOnHostReconnecting);
    this.signaling.off('HOST_RECONNECTED', this.boundOnHostReconnected);
    this.signaling.off('ROOM_MODERATION_NOTICE', this.boundOnModerationNotice);
  }

  private notifyRoomClosed(
    reason: 'kicked' | 'banned' | 'closed',
    message?: string,
    roomName?: string
  ): void {
    if (this.roomClosedNotified) return;
    this.roomClosedNotified = true;
    this.onRoomClosed?.(reason, message, roomName ?? (this.roomName || undefined));
    this.disconnect();
  }

  private initPeerConnection(): void {
    if (this.peer) return;
    this.helloSent = false;
    this.inputHistoryCount = 0;
    this.highestSnapshotTick = -1;
    this.lastSnapshotPhase = null;
    this.lastLossTrackTick = -1;
    this.prevDeltaTick = 0;
    this.lossWindowExpected = 0;
    this.lossWindowMissing = 0;
    this.packetLossPct = 0;
    this.iceRoute = 'Unknown';
    this.webrtcRttMs = 0;
    this.consecutiveStride2Count = 0;
    this.stride40HzPairCount = 0;
    this.nominalSnapshotStride = 1;
    this.peer = new PeerConnection({
      peerId: this.hostPeerId,
      isInitiator: false,
      iceServers: this.iceServers.length > 0 ? this.iceServers : undefined,
      signalingClient: this.signaling,
      onSignal: (data) => {
        this.signaling.sendSignal(this.hostPeerId, data);
      },
      onReliableMessage: (msg: unknown) => {
        this.handleReliableMessage(msg as Record<string, unknown>);
      },
      onUnreliableSnapshot: (buffer: ArrayBuffer) => {
        if (this.downlinkImpairment) {
          this.downlinkImpairment.send(buffer, performance.now(), (delayedBuf, arrivedAtMs) => {
            if (delayedBuf instanceof ArrayBuffer) {
              this.processIncomingSnapshot(delayedBuf, arrivedAtMs);
            }
          });
          return;
        }
        this.processIncomingSnapshot(buffer, performance.now());
      },
      onUnreliableOpen: () => {
        this.sendPingProbe();
      },
      onConnected: () => {
        if (!this.helloSent) {
          this.startAtomicHandshake();
        }
        this.startPingProbe();
      },
      onDisconnected: () => {
        if (
          !this.isDisconnecting &&
          !this.roomClosedNotified &&
          (this.localPlayerId !== null || Boolean(this.hostPeerId))
        ) {
          this.notifyRoomClosed(
            'closed',
            'Se ha perdido la conexión con el anfitrión o la sala ha sido cerrada.'
          );
          return;
        }
        this.onDisconnected?.();
      }
    });
    this.peer.onStatsUpdated = (stats) => {
      this.webrtcRttMs = stats.rttMs;
      this.iceRoute = stats.iceRoute;
      if (stats.rttMs > 0 && this.rttSamples.length === 0) {
        gameUI.recordTelemetrySample(stats.rttMs, gameUI.fps);
      }
    };
  }

  private processIncomingSnapshot(buffer: ArrayBuffer, _receivedAtMs: number): void {
    const incoming = this.scratchDecodedSnapshot;
    const ok = BinaryProtocol.decodeSnapshotInto(buffer, incoming);
    if (!ok) return;

    const phaseChangedToSpecial =
      incoming.phase !== this.lastSnapshotPhase && (incoming.phase === 0 || incoming.phase === 3.5);
    const isTickReset =
      this.highestSnapshotTick >= 0 && incoming.tick + 100 < this.highestSnapshotTick;
    const isMonotonic =
      this.highestSnapshotTick < 0 ||
      incoming.tick >= this.highestSnapshotTick ||
      phaseChangedToSpecial ||
      isTickReset;

    if (!isMonotonic) return;

    // Intercambiar doble buffer preasignado solo tras confirmar monotonicidad (0 alocaciones)
    const prevPublished = this.scratchPublishedSnapshot;
    this.scratchPublishedSnapshot = incoming;
    this.scratchDecodedSnapshot = prevPublished;
    const snapshot = incoming;

    // Medición real de pérdida UDP compatible con emisión adaptativa 60 / 40 / 30 Hz (Zero-GC)
    if (this.lastLossTrackTick >= 0 && snapshot.tick > this.lastLossTrackTick) {
      const deltaTicks = snapshot.tick - this.lastLossTrackTick;
      if (deltaTicks < 120) {
        if (
          (this.prevDeltaTick === 1 && deltaTicks === 2) ||
          (this.prevDeltaTick === 2 && deltaTicks === 1)
        ) {
          this.stride40HzPairCount = Math.min(10, this.stride40HzPairCount + 1);
          this.consecutiveStride2Count = 0;
          if (this.stride40HzPairCount >= 4) {
            this.nominalSnapshotStride = 1.5;
          }
        } else if (deltaTicks === 2 && this.prevDeltaTick === 2) {
          this.consecutiveStride2Count = Math.min(10, this.consecutiveStride2Count + 1);
          this.stride40HzPairCount = 0;
          if (this.consecutiveStride2Count >= 4) {
            this.nominalSnapshotStride = 2;
          }
        } else if (deltaTicks === 1 && this.prevDeltaTick === 1) {
          this.consecutiveStride2Count = 0;
          this.stride40HzPairCount = 0;
          this.nominalSnapshotStride = 1;
        }
        this.prevDeltaTick = deltaTicks;

        const stride = this.nominalSnapshotStride;
        const expectedPackets = Math.max(1, Math.round(deltaTicks / stride));
        const missingPackets = Math.max(0, expectedPackets - 1);
        this.lossWindowExpected += expectedPackets;
        this.lossWindowMissing += missingPackets;
        if (this.lossWindowExpected >= 30) {
          const rawPct = (this.lossWindowMissing / this.lossWindowExpected) * 100;
          this.packetLossPct = Math.round(Math.min(100, rawPct) * 10) / 10;
          this.lossWindowExpected = Math.floor(this.lossWindowExpected * 0.5);
          this.lossWindowMissing = Math.floor(this.lossWindowMissing * 0.5);
        }
      }
    }
    this.lastLossTrackTick = snapshot.tick;

    this.highestSnapshotTick = snapshot.tick;
    this.lastSnapshotPhase = snapshot.phase;
    this.latestSnapshot = snapshot;
    if (snapshot.phase === 0 || snapshot.phase === 1) {
      this.updateActiveGoalScorerId(null);
    }
    this.onSnapshotDecoded?.(snapshot);
    this.onSnapshotBuffer?.(buffer);
  }

  public setNetworkImpairment(cfg: {
    enabled: boolean;
    rttMs: number;
    jitterMs: number;
    lossPct: number;
  }): void {
    if (this.impairmentTimer !== null) {
      clearInterval(this.impairmentTimer);
      this.impairmentTimer = null;
    }
    if (!cfg.enabled || (cfg.rttMs <= 0 && cfg.jitterMs <= 0 && cfg.lossPct <= 0)) {
      this.uplinkImpairment = null;
      this.downlinkImpairment = null;
      return;
    }
    const oneWayLatency = Math.max(0, cfg.rttMs / 2);
    const perDirectionJitter = Math.max(0, Math.round(cfg.jitterMs * 1.4));
    const lossRate = Math.max(0, Math.min(0.5, cfg.lossPct / 100));
    const reorderRate = cfg.jitterMs > 0 ? Math.min(0.15, cfg.jitterMs / 400) : 0;

    this.uplinkImpairment = new NetworkImpairmentSimulator({
      latencyMs: oneWayLatency,
      jitterMs: perDirectionJitter,
      packetLossRate: lossRate,
      reorderRate,
      seed: 0x41a2b3c4
    });
    this.downlinkImpairment = new NetworkImpairmentSimulator({
      latencyMs: oneWayLatency,
      jitterMs: perDirectionJitter,
      packetLossRate: lossRate,
      reorderRate,
      seed: 0x9e3779b9
    });
    this.impairmentTimer = setInterval(() => {
      this.flushImpairment(performance.now());
    }, 8);
  }

  public flushImpairment(nowMs: number = performance.now()): void {
    if (this.uplinkImpairment) {
      this.uplinkImpairment.flushDue(nowMs);
    }
    if (this.downlinkImpairment) {
      this.downlinkImpairment.flushDue(nowMs);
    }
  }

  private updateActiveGoalScorerId(nextId: number | null): void {
    const normalized = typeof nextId === 'number' && Number.isFinite(nextId) ? nextId : null;
    if (this.activeGoalScorerId !== normalized) {
      this.activeGoalScorerId = normalized;
      this.onGoalScorerIdChanged?.(normalized);
    }
  }

  private handleReliableMessage(msg: Record<string, unknown>): void {
    if (
      msg.type === 'ROOM_STATE_SYNC' ||
      msg.type === 'INITIAL_STATE_PACKET' ||
      msg.type === 'ASSIGN_ID'
    ) {
      const assignedId = (msg.assignedPlayerId ?? msg.playerId) as number;
      if (typeof assignedId === 'number' && assignedId > 0) {
        this.localPlayerId = assignedId;
      }
      this.players = ((msg.playersList ?? msg.players) as PlayerInfo[]) || [];
      if (typeof msg.teamsLocked === 'boolean') {
        this.teamsLocked = msg.teamsLocked;
      }
      if (typeof msg.allowCaptainKitSwitch === 'boolean') {
        gameUI.allowCaptainKitSwitch = msg.allowCaptainKitSwitch;
      }
      if (
        typeof msg.stadiumId === 'string' &&
        msg.stadiumId &&
        msg.stadiumId !== this.lastSyncedStadiumId &&
        gameUI.onStadiumChanged
      ) {
        this.lastSyncedStadiumId = msg.stadiumId;
        gameUI.onStadiumChanged(msg.stadiumId);
      }
      if (msg.redKitVariant === 'home' || msg.redKitVariant === 'away') {
        gameUI.redKitVariant = msg.redKitVariant;
      }
      if (msg.blueKitVariant === 'home' || msg.blueKitVariant === 'away') {
        gameUI.blueKitVariant = msg.blueKitVariant;
      }
      if (msg.gameplayConfig || msg.modifiers) {
        let configSig = '';
        try {
          configSig = JSON.stringify([msg.gameplayConfig ?? null, msg.modifiers ?? null]);
        } catch {
          configSig = String(Date.now());
        }
        if (configSig !== this.lastSyncedConfigSig) {
          this.lastSyncedConfigSig = configSig;
          gameUI.applyRemoteGameplayConfig(msg.gameplayConfig as any, msg.modifiers as any);
        }
      }

      // Gestionar transición de fase sin cerrar el menú en bucle durante el partido
      if (typeof msg.matchPhase === 'number') {
        gameUI.handleMatchPhaseTransition(msg.matchPhase, msg.type === 'INITIAL_STATE_PACKET');
        if (msg.matchPhase === 0 || msg.matchPhase === 1) {
          this.updateActiveGoalScorerId(null);
        } else if ('lastGoalScorerId' in msg || 'scorerPlayerId' in msg) {
          const rawScorer = msg.lastGoalScorerId ?? msg.scorerPlayerId;
          this.updateActiveGoalScorerId(typeof rawScorer === 'number' ? rawScorer : null);
        }
      } else if ('lastGoalScorerId' in msg || 'scorerPlayerId' in msg) {
        const rawScorer = msg.lastGoalScorerId ?? msg.scorerPlayerId;
        this.updateActiveGoalScorerId(typeof rawScorer === 'number' ? rawScorer : null);
      }
      if (msg.activeBanner && typeof msg.activeBanner === 'object') {
        this.onMatchBanner?.(msg.activeBanner as Record<string, unknown>);
      }

      this.onRoomStateSync?.(msg);
      this.onPlayerListUpdated?.(this.players);
      if (this.localPlayerId !== null) {
        if (!this.initialHandshakeConfirmed) {
          this.initialHandshakeConfirmed = true;
          this.resolveHandshakeWaiters(true);
        }
        this.onConnected?.(this.localPlayerId);
      }
    } else if (msg.type === 'PLAYER_LIST') {
      this.players = ((msg.playersList ?? msg.players) as PlayerInfo[]) || [];
      if (typeof msg.teamsLocked === 'boolean') {
        this.teamsLocked = msg.teamsLocked;
      }
      this.onPlayerListUpdated?.(this.players);
    } else if (msg.type === 'CHAT') {
      this.onChatMessage?.(
        String(msg.sender || 'Player'),
        String(msg.text || ''),
        msg.team as string | undefined,
        Boolean(msg.isHost),
        typeof msg.id === 'string' || typeof msg.id === 'number' ? String(msg.id) : undefined
      );
    } else if (msg.type === 'PONG_PROBE') {
      if (this.downlinkImpairment) {
        const pongCopy = { type: 'PONG_PROBE', t: Number(msg.t || 0) };
        this.downlinkImpairment.send(pongCopy, performance.now(), (delayedMsg, arrivedAt) => {
          if (
            delayedMsg &&
            typeof delayedMsg === 'object' &&
            !(delayedMsg instanceof ArrayBuffer)
          ) {
            this.processPongProbe(Number(delayedMsg.t || 0), arrivedAt);
          }
        });
      } else {
        this.processPongProbe(Number(msg.t || 0), performance.now());
      }
    } else if (msg.type === 'MATCH_STATS_SUMMARY') {
      if (msg.snapshot) {
        gameUI.lastMatchStats = msg.snapshot as any;
      } else if (Array.isArray(msg.stats)) {
        gameUI.lastMatchStats = msg.stats as any;
      }
      if (msg.snapshot || Array.isArray(msg.stats)) {
        gameUI.hasCompletedMatch = true;
        gameUI.activeSlide = 'STATS';
        gameUI.fsmPhase = 'STOPPED';
        gameUI.matchPhase = 0;
        gameUI.previousMatchPhase = 0;
        if (msg.mvp) {
          gameUI.mvp = msg.mvp as any;
        }
        if (Array.isArray(msg.redTeamStats)) {
          gameUI.redTeamStats = msg.redTeamStats;
        }
        if (Array.isArray(msg.blueTeamStats)) {
          gameUI.blueTeamStats = msg.blueTeamStats;
        }
        if (!gameUI.isSecondaryOverlayOpen) {
          gameUI.clearModalStack();
          gameUI.activeModal = 'TEAM_SELECT';
        }
      }
    } else if (msg.type === 'EMOTE') {
      const pid = Number(msg.playerId ?? 0);
      const emoji = String(msg.emoji || '');
      if (pid > 0 && emoji) {
        this.onEmote?.(pid, emoji);
      }
    } else if (msg.type === 'GAME_FX_EVENT') {
      const fx = String(msg.fx || '');
      if (fx) {
        this.onGameFx?.(
          fx,
          typeof msg.intensity === 'number' ? msg.intensity : undefined,
          typeof msg.countdownValue === 'number' ? msg.countdownValue : undefined
        );
      }
    } else if (msg.type === 'GOAL_EXPLOSION') {
      const gx = Number(msg.goalX ?? 0);
      const gy = Number(msg.goalY ?? 0);
      const expId = String(msg.explosionId || 'explosion_cyber_wave');
      const phys =
        msg.physicsType === 'black_hole' || msg.physicsType === 'seismic_pulse'
          ? msg.physicsType
          : 'radial_push';
      const scorerId = typeof msg.scorerPlayerId === 'number' ? msg.scorerPlayerId : null;
      const isOg = Boolean(msg.isOwnGoal);
      this.onGoalExplosion?.(gx, gy, expId, phys, scorerId, isOg);
    } else if (msg.type === 'MATCH_BANNER_EVENT') {
      const bannerObj =
        msg.banner && typeof msg.banner === 'object'
          ? (msg.banner as Record<string, unknown>)
          : null;
      const rawScorer =
        msg.lastGoalScorerId ??
        msg.scorerPlayerId ??
        bannerObj?.lastGoalScorerId ??
        bannerObj?.scorerPlayerId;
      if (bannerObj?.kind === 'NONE') {
        this.updateActiveGoalScorerId(null);
      } else if (rawScorer !== undefined) {
        this.updateActiveGoalScorerId(typeof rawScorer === 'number' ? rawScorer : null);
      }
      if (bannerObj) {
        this.onMatchBanner?.(bannerObj);
      }
    } else if (msg.type === 'SCORE_EVENT') {
      this.onScoreEvent?.(msg);
    } else if (msg.type === 'MATCH_PAUSED') {
      gameUI.handleMatchPhaseTransition(MatchPhase.PAUSE);
    } else if (msg.type === 'MATCH_RESUMED') {
      gameUI.handleMatchPhaseTransition(MatchPhase.PLAYING);
    } else if (msg.type === 'ROOM_CLOSED') {
      this.notifyRoomClosed(
        'closed',
        String(msg.reason || 'El anfitrión ha cerrado la sala.'),
        typeof msg.roomName === 'string' ? msg.roomName : undefined
      );
    } else if (msg.type === 'PLAYER_KICKED' || msg.type === 'PLAYER_BANNED') {
      const reason = msg.type === 'PLAYER_BANNED' ? 'banned' : 'kicked';
      const defaultMsg =
        reason === 'banned'
          ? 'Has sido baneado de la sala por el anfitrión.'
          : 'Has sido expulsado de la sala por el anfitrión.';
      this.notifyRoomClosed(
        reason,
        String(msg.reason || defaultMsg),
        typeof msg.roomName === 'string' ? msg.roomName : undefined
      );
    }
  }

  private processPongProbe(sentTime: number, now: number): void {
    if (sentTime > 0) {
      const rtt = Math.max(1, Math.round(now - sentTime));
      this.rttSamples.push(rtt);
      if (this.rttSamples.length > 5) {
        this.rttSamples.shift();
      }
      let targetPing = rtt;
      if (this.rttSamples.length >= 2) {
        const sorted = this.rttSamples.slice().sort((a, b) => a - b);
        targetPing = sorted[Math.floor(sorted.length / 2)]!;
      }
      gameUI.recordTelemetrySample(targetPing, gameUI.fps);
    }
  }

  public sendInput(
    inputMask: number,
    tick: number,
    aimAngle?: number | null,
    aimThrottle: number = 1
  ): void {
    if (!this.peer) return;
    const seq = tick >>> 0;
    const normalizedAngle = aimAngle ?? null;
    const normalizedThrottle = aimAngle !== null && aimAngle !== undefined ? aimThrottle : 0;

    if (this.inputHistoryCount > 0 && this.inputHistory[0]!.sequence === seq) {
      // Mismo seq (flanco ascendente inmediato + tick 60 Hz): fusionar bits críticos sin alocar
      this.inputHistory[0]!.inputMask |= inputMask;
      this.inputHistory[0]!.aimAngle = normalizedAngle;
      this.inputHistory[0]!.aimThrottle = normalizedThrottle;
    } else {
      // Desplazar [2] -> [3], [1] -> [2], [0] -> [1] in-place (Zero-GC, 4x redundancia)
      const h3 = this.inputHistory[3]!;
      const h2 = this.inputHistory[2]!;
      const h1 = this.inputHistory[1]!;
      const h0 = this.inputHistory[0]!;

      h3.sequence = h2.sequence;
      h3.tick = h2.tick;
      h3.inputMask = h2.inputMask;
      h3.aimAngle = h2.aimAngle;
      h3.aimThrottle = h2.aimThrottle;

      h2.sequence = h1.sequence;
      h2.tick = h1.tick;
      h2.inputMask = h1.inputMask;
      h2.aimAngle = h1.aimAngle;
      h2.aimThrottle = h1.aimThrottle;

      h1.sequence = h0.sequence;
      h1.tick = h0.tick;
      h1.inputMask = h0.inputMask;
      h1.aimAngle = h0.aimAngle;
      h1.aimThrottle = h0.aimThrottle;

      h0.sequence = seq;
      h0.tick = seq;
      h0.inputMask = inputMask;
      h0.aimAngle = normalizedAngle;
      h0.aimThrottle = normalizedThrottle;

      if (this.inputHistoryCount < 4) {
        this.inputHistoryCount++;
      }
    }

    const count = this.inputHistoryCount;
    const buffer = BinaryProtocol.encodeInputBundle(
      this.inputHistory,
      count,
      this.reusableBundleBuffers[count - 1]
    );
    if (this.uplinkImpairment) {
      const targetPeer = this.peer;
      this.uplinkImpairment.send(buffer, performance.now(), (delayedBuf) => {
        if (delayedBuf instanceof ArrayBuffer) {
          targetPeer.sendUnreliable(delayedBuf);
        }
      });
      return;
    }
    this.peer.sendUnreliable(buffer);
  }

  public requestTeamChange(team: 'red' | 'blue' | 'spectator', targetPlayerId?: number): void {
    this.peer?.sendReliable({
      type: 'TEAM_CHANGE',
      team,
      targetPlayerId: targetPlayerId ?? this.localPlayerId
    });
  }

  public requestPositionChange(targetPlayerId: number, position: PlayerPosition): void {
    this.peer?.sendReliable({
      type: 'POSITION_CHANGE',
      targetPlayerId,
      position
    });
  }

  public sendAdminAction(action: string, payload: Record<string, unknown> = {}): void {
    this.peer?.sendReliable({
      type: 'ADMIN_ACTION',
      action,
      ...payload
    });
  }

  public sendChat(text: string): void {
    this.peer?.sendReliable({
      type: 'CHAT',
      text
    });
  }

  public sendProfileUpdate(profile: {
    nickname?: string;
    userId?: string | null;
    isGuest?: boolean;
    elo?: number;
    avatar?: string;
    avatarType?: string;
    kit?: any;
    localKit?: any;
    visitorKit?: any;
  }): void {
    this.profile = { ...this.profile, ...profile };
    this.peer?.sendReliable({
      type: 'UPDATE_PLAYER_PROFILE',
      playerId: this.localPlayerId,
      ...profile
    });
  }

  public sendEmote(emoji: string): void {
    this.peer?.sendReliable({
      type: 'EMOTE',
      emoji
    });
  }

  public sendKitVariantChange(team: 'red' | 'blue', variant: 'home' | 'away'): void {
    this.peer?.sendReliable({
      type: 'KIT_VARIANT_CHANGE',
      team,
      variant
    });
  }

  public sendSkipGoalReplay(): void {
    this.peer?.sendReliable({
      type: 'SKIP_GOAL_REPLAY'
    });
  }

  /** Despacho inmediato ante cambios de tecla (keydown/keyup/mouse) sobre canal no confiable. */
  public sendInputImmediate(
    inputMask: number,
    tick: number,
    aimAngle?: number | null,
    aimThrottle: number = 1
  ): void {
    this.sendInput(inputMask, tick, aimAngle, aimThrottle);
  }

  private lastTypingStateSent: boolean | null = null;

  public sendTyping(isTyping: boolean): void {
    if (this.lastTypingStateSent === isTyping) return;
    this.lastTypingStateSent = isTyping;
    this.peer?.sendReliable({
      type: 'CHAT_TYPING',
      isTyping
    });
  }

  private sendPingProbe(): void {
    const payload = {
      type: 'PING_PROBE',
      t: performance.now()
    };
    if (this.uplinkImpairment) {
      const targetPeer = this.peer;
      this.uplinkImpairment.send(JSON.stringify(payload), performance.now(), (delayedStr) => {
        if (typeof delayedStr === 'string') {
          targetPeer?.sendUnreliableMessage(delayedStr);
        }
      });
      return;
    }
    this.peer?.sendUnreliableMessage(payload);
  }

  public startPingProbe(): void {
    this.sendPingProbe();
    if (this.pingIntervalId !== null) return;
    this.pingWarmupTimers.push(
      setTimeout(() => this.sendPingProbe(), 250),
      setTimeout(() => this.sendPingProbe(), 550)
    );
    this.pingIntervalId = setInterval(() => {
      this.sendPingProbe();
    }, 1000);
  }

  public stopPingProbe(): void {
    for (let i = 0; i < this.pingWarmupTimers.length; i++) {
      clearTimeout(this.pingWarmupTimers[i]);
    }
    this.pingWarmupTimers.length = 0;
    this.rttSamples.length = 0;
    if (this.pingIntervalId !== null) {
      clearInterval(this.pingIntervalId);
      this.pingIntervalId = null;
    }
  }

  public disconnect(): void {
    this.isDisconnecting = true;
    this.inputHistoryCount = 0;
    if (this.impairmentTimer !== null) {
      clearInterval(this.impairmentTimer);
      this.impairmentTimer = null;
    }
    this.uplinkImpairment = null;
    this.downlinkImpairment = null;
    this.resolveHandshakeWaiters(false);
    this.stopPingProbe();
    this.highestSnapshotTick = -1;
    this.lastSnapshotPhase = null;
    this.lastSyncedStadiumId = null;
    this.lastSyncedConfigSig = '';
    this.cleanupSignalingListeners();
    if (this.peer) {
      if (
        !this.roomClosedNotified &&
        typeof this.peer.sendReliable === 'function' &&
        this.peer.areChannelsOpen?.()
      ) {
        this.peer.sendReliable({ type: 'CLIENT_LEAVE' });
      }
      this.peer.close();
      this.peer = null;
    }
    this.localPlayerId = null;
    this.updateActiveGoalScorerId(null);
    this.onDisconnected?.();
  }
}
