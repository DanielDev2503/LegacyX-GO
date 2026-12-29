import type { CompactDiscState, GameStateSnapshot } from '@legacyx/core';
import { userProfile } from '../ui/state/userProfile.svelte.js';
import {
  cloneJsonSafe,
  cloneKit,
  compressReplayGzip,
  decompressReplayGzip,
  defaultUiOverlay,
  normalizeBallSkin,
  normalizeFiniteOpacity,
  normalizeMinimapSize,
  normalizeParsedReplay,
  normalizePositiveRadius,
  normalizeScoreboardDesign,
  type LxrBallSkin,
  type LxrBannerEvent,
  type LxrBannerPayload,
  type LxrChatEntry,
  type LxrChatPayload,
  type LxrEmotePayload,
  type LxrFrame,
  type LxrGoalExplosionPayload,
  type LxrGoalMarker,
  type LxrHudEvent,
  type LxrKitsUpdatedPayload,
  type LxrModifiersUpdatedPayload,
  type LxrPlayerMeta,
  type LxrReplayFile,
  type LxrReplayV1,
  type LxrReplayV2,
  type LxrReplayV3,
  type LxrRoomType,
  type LxrScoreboardDesign,
  type LxrScoreEventPayload,
  type LxrTelemetryPayload,
  type LxrTheme,
  type LxrUiOverlayState
} from './replayCodec.js';

export {
  compressReplayGzip,
  decompressReplayGzip,
  normalizeParsedReplay,
  type LxrBallSkin,
  type LxrBannerEvent,
  type LxrBannerPayload,
  type LxrChatEntry,
  type LxrChatPayload,
  type LxrEmotePayload,
  type LxrFrame,
  type LxrGoalExplosionPayload,
  type LxrGoalMarker,
  type LxrHudEvent,
  type LxrKitsUpdatedPayload,
  type LxrModifiersUpdatedPayload,
  type LxrPlayerMeta,
  type LxrReplayFile,
  type LxrReplayV1,
  type LxrReplayV2,
  type LxrReplayV3,
  type LxrRoomType,
  type LxrScoreboardDesign,
  type LxrScoreEventPayload,
  type LxrTelemetryPayload,
  type LxrTheme,
  type LxrUiOverlayState
};

export interface MatchRecorderMetadata {
  roomName: string;
  roomType?: LxrRoomType;
  stadiumId: string;
  redKit?: Record<string, unknown>;
  blueKit?: Record<string, unknown>;
  players: LxrPlayerMeta[];
  recordingPlayerId?: number | null;
  recordingPlayerName?: string;
  cameraZoom?: number;
  viewportWidth?: number;
  viewportHeight?: number;
  timeLimitSeconds?: number;
  scoreboardDesign?: LxrScoreboardDesign;
  theme?: LxrTheme;
  ballMode?: 'texture' | 'color';
  ballSkin?: LxrBallSkin;
  ballCustomColor?: string;
  chatOpacity?: number;
  minimapEnabled?: boolean;
  minimapOpacity?: number;
  minimapSize?: 'small' | 'medium' | 'large' | number;
  minimapCameraFrustum?: boolean;
  ballRadius?: number;
  playerRadius?: number;
  pitchDesign?: string;
  vfxCosmeticMode?: 'all' | 'self_only' | 'basic';
  initialChatMessages?: LxrChatEntry[];
  initialUiOverlay?: Partial<LxrUiOverlayState>;
  maxFrames?: number;
}

export const DEFAULT_RECORD_MIN_INTERVAL_MS = 33;
export const DEFAULT_MAX_RECORDED_FRAMES = 18000;
const FRAME_CAP_REACHED_NOTICE_TEXT =
  'Se alcanzó el límite máximo de fotogramas de la grabación. La repetición se detuvo y guardó automáticamente.';

function cloneSnapshotForReplay(snap: GameStateSnapshot): GameStateSnapshot {
  const discs: CompactDiscState[] = snap.discs.map((d) => ({
    id: d.id,
    team: d.team,
    x: Math.round(d.x * 100) / 100,
    y: Math.round(d.y * 100) / 100,
    vx: Math.round(d.vx * 100) / 100,
    vy: Math.round(d.vy * 100) / 100,
    flags: d.flags,
    stamina: d.stamina,
    spin: d.spin,
    ...(d.inputMask !== undefined ? { inputMask: d.inputMask } : {}),
    ...(d.dashTimer !== undefined ? { dashTimer: d.dashTimer } : {})
  }));
  return {
    tick: snap.tick,
    phase: snap.phase,
    redScore: snap.redScore,
    blueScore: snap.blueScore,
    matchTimer: snap.matchTimer,
    soundMask: snap.soundMask,
    ...(snap.isGoldenGoal !== undefined ? { isGoldenGoal: snap.isGoldenGoal } : {}),
    ...(snap.kickoffActive !== undefined ? { kickoffActive: snap.kickoffActive } : {}),
    ...(snap.isNeutralKickoff !== undefined ? { isNeutralKickoff: snap.isNeutralKickoff } : {}),
    ...(snap.kickoffPossessingTeam !== undefined
      ? { kickoffPossessingTeam: snap.kickoffPossessingTeam }
      : {}),
    discs
  };
}

const SAVED_CLOUD_NOTICE_TEXT =
  'Grabación guardada en tu cuenta. Ve al Visor de Repeticiones para verla o descargar el video.';

let uniqueRecordingCounter = 0;

export function buildUniqueRecordingName(
  roomName: string,
  scoreRed: number,
  scoreBlue: number,
  now: Date = new Date()
): string {
  uniqueRecordingCounter = (uniqueRecordingCounter + 1) % 1000;
  const base =
    (roomName || 'Partida LegacyX-GO').replace(/\s+/g, ' ').trim().slice(0, 28) || 'Partida';
  const hh = String(now.getHours()).padStart(2, '0');
  const mm = String(now.getMinutes()).padStart(2, '0');
  const ss = String(now.getSeconds()).padStart(2, '0');
  const dd = String(now.getDate()).padStart(2, '0');
  const mo = String(now.getMonth() + 1).padStart(2, '0');
  return `${base} ${scoreRed}-${scoreBlue} · ${dd}/${mo} ${hh}:${mm}:${ss}.${uniqueRecordingCounter}`.slice(
    0,
    60
  );
}

class MatchRecorderStore {
  isRecording = $state(false);
  elapsedSeconds = $state(0);
  hasRecordedClip = $state(false);
  showPostRecordPrompt = $state(false);
  isUploadingToCloud = $state(false);
  cloudSaveError = $state<string | null>(null);
  savedCloudNotice = $state<string | null>(null);
  frameCapReachedNotice = $state<string | null>(null);
  lastReplayData = $state<LxrReplayFile | null>(null);
  lastFileBaseName = $state<string>('legacyx-partido');
  pendingPlayerOpen = $state<boolean>(false);
  openedFromInlineList = $state<boolean>(false);

  formattedElapsed = $derived.by(() => {
    const total = Math.max(0, Math.floor(this.elapsedSeconds));
    const mins = Math.floor(total / 60)
      .toString()
      .padStart(2, '0');
    const secs = (total % 60).toString().padStart(2, '0');
    return `${mins}:${secs}`;
  });

  private startedAtMs = 0;
  private lastRecordedFrameMs = -999;
  private maxRecordedFrames = DEFAULT_MAX_RECORDED_FRAMES;
  private timerHandle: ReturnType<typeof setInterval> | null = null;
  private noticeTimeoutHandle: ReturnType<typeof setTimeout> | null = null;
  private activeUploadPromise: Promise<void> | null = null;
  private framesBuffer: LxrFrame[] = [];
  private goalsBuffer: LxrGoalMarker[] = [];
  private chatBuffer: LxrChatEntry[] = [];
  private bannersBuffer: LxrBannerEvent[] = [];
  private hudEventsBuffer: LxrHudEvent[] = [];
  private initialChatBuffer: LxrChatEntry[] = [];
  private initialUiOverlayState: LxrUiOverlayState = defaultUiOverlay();
  private lastKitsSignature = '';
  private currentMeta: MatchRecorderMetadata = {
    roomName: 'Sala LegacyX-GO',
    roomType: 'casual',
    stadiumId: 'mediano',
    players: [],
    recordingPlayerId: null,
    recordingPlayerName: '',
    cameraZoom: 1,
    viewportWidth: 1280,
    viewportHeight: 720,
    timeLimitSeconds: 180,
    scoreboardDesign: 'original',
    theme: 'dark',
    ballMode: 'texture',
    ballSkin: 'classic',
    ballCustomColor: '#ffffff',
    chatOpacity: 0.95,
    minimapEnabled: true,
    minimapOpacity: 0.6,
    minimapSize: 'medium',
    minimapCameraFrustum: true
  };
  private latestRedScore = 0;
  private latestBlueScore = 0;

  private nowMs(): number {
    return typeof performance !== 'undefined' ? performance.now() : Date.now();
  }

  private elapsedSec(): number {
    return Math.round(Math.max(0, (this.nowMs() - this.startedAtMs) / 1000) * 1000) / 1000;
  }

  private clearNoticeTimer(): void {
    if (this.noticeTimeoutHandle !== null) {
      clearTimeout(this.noticeTimeoutHandle);
      this.noticeTimeoutHandle = null;
    }
  }

  public start(canvas: HTMLCanvasElement | null, meta?: Partial<MatchRecorderMetadata>): boolean {
    if (this.isRecording) return true;

    this.clearNoticeTimer();
    this.framesBuffer = [];
    this.goalsBuffer = [];
    this.chatBuffer = [];
    this.bannersBuffer = [];
    this.hudEventsBuffer = [];
    this.initialChatBuffer = Array.isArray(meta?.initialChatMessages)
      ? meta.initialChatMessages.map((m) => ({ ...m }))
      : [];
    this.initialUiOverlayState = defaultUiOverlay(meta?.initialUiOverlay);
    this.latestRedScore = 0;
    this.latestBlueScore = 0;
    this.lastRecordedFrameMs = -999;
    this.startedAtMs = this.nowMs();
    this.elapsedSeconds = 0;
    this.showPostRecordPrompt = false;
    this.cloudSaveError = null;
    this.savedCloudNotice = null;
    this.frameCapReachedNotice = null;
    this.maxRecordedFrames =
      typeof meta?.maxFrames === 'number' && Number.isFinite(meta.maxFrames) && meta.maxFrames >= 1
        ? Math.floor(meta.maxFrames)
        : DEFAULT_MAX_RECORDED_FRAMES;

    const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
    const cleanRoom = (meta?.roomName || 'legacyx-partido')
      .toLowerCase()
      .replace(/[^a-z0-9_-]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 24);
    this.lastFileBaseName = `${cleanRoom || 'legacyx'}-${stamp}`;

    const winW = typeof window !== 'undefined' && window.innerWidth > 0 ? window.innerWidth : 1280;
    const winH = typeof window !== 'undefined' && window.innerHeight > 0 ? window.innerHeight : 720;
    const canvasW = canvas?.clientWidth || canvas?.width || winW;
    const canvasH = canvas?.clientHeight || canvas?.height || winH;

    const redKit = cloneKit(meta?.redKit);
    const blueKit = cloneKit(meta?.blueKit);
    const ballRadius = normalizePositiveRadius(meta?.ballRadius);
    const playerRadius = normalizePositiveRadius(meta?.playerRadius);
    this.lastKitsSignature =
      redKit || blueKit ? JSON.stringify({ redKit: redKit ?? null, blueKit: blueKit ?? null }) : '';

    this.currentMeta = {
      roomName: meta?.roomName || 'Sala LegacyX-GO',
      roomType: meta?.roomType === 'ranked' ? 'ranked' : 'casual',
      stadiumId: meta?.stadiumId || 'mediano',
      redKit,
      blueKit,
      players: meta?.players ? meta.players.map((p) => ({ ...p })) : [],
      recordingPlayerId: meta?.recordingPlayerId ?? null,
      recordingPlayerName: meta?.recordingPlayerName ?? '',
      cameraZoom:
        typeof meta?.cameraZoom === 'number' &&
        Number.isFinite(meta.cameraZoom) &&
        meta.cameraZoom > 0
          ? meta.cameraZoom
          : 1,
      viewportWidth:
        typeof meta?.viewportWidth === 'number' && meta.viewportWidth > 0
          ? meta.viewportWidth
          : canvasW,
      viewportHeight:
        typeof meta?.viewportHeight === 'number' && meta.viewportHeight > 0
          ? meta.viewportHeight
          : canvasH,
      timeLimitSeconds:
        typeof meta?.timeLimitSeconds === 'number' && meta.timeLimitSeconds >= 0
          ? meta.timeLimitSeconds
          : 180,
      scoreboardDesign: normalizeScoreboardDesign(meta?.scoreboardDesign),
      theme: meta?.theme === 'light' ? 'light' : 'dark',
      ballMode: meta?.ballMode === 'color' ? 'color' : 'texture',
      ballSkin: normalizeBallSkin(meta?.ballSkin),
      ballCustomColor:
        typeof meta?.ballCustomColor === 'string' && meta.ballCustomColor.trim()
          ? meta.ballCustomColor
          : '#ffffff',
      chatOpacity: normalizeFiniteOpacity(meta?.chatOpacity, 0.95),
      minimapEnabled: meta?.minimapEnabled !== false,
      minimapOpacity: normalizeFiniteOpacity(meta?.minimapOpacity, 0.6),
      minimapSize: normalizeMinimapSize(meta?.minimapSize),
      minimapCameraFrustum: meta?.minimapCameraFrustum !== false,
      ...(ballRadius !== undefined ? { ballRadius } : {}),
      ...(playerRadius !== undefined ? { playerRadius } : {}),
      ...(typeof meta?.pitchDesign === 'string' && meta.pitchDesign.trim()
        ? { pitchDesign: meta.pitchDesign.trim() }
        : {}),
      ...(meta?.vfxCosmeticMode ? { vfxCosmeticMode: meta.vfxCosmeticMode } : {})
    };

    this.isRecording = true;
    if (this.timerHandle !== null) clearInterval(this.timerHandle);
    this.timerHandle = setInterval(() => {
      if (!this.isRecording) return;
      this.elapsedSeconds = Math.max(0, Math.floor((this.nowMs() - this.startedAtMs) / 1000));
    }, 250);

    return true;
  }

  public updateMetadata(meta: Partial<MatchRecorderMetadata>): void {
    if (!this.isRecording) return;
    if (meta.roomName) this.currentMeta.roomName = meta.roomName;
    if (meta.roomType === 'casual' || meta.roomType === 'ranked') {
      this.currentMeta.roomType = meta.roomType;
    }
    if (meta.stadiumId) this.currentMeta.stadiumId = meta.stadiumId;

    if (meta.redKit || meta.blueKit) {
      const nextRed = meta.redKit ? cloneKit(meta.redKit) : this.currentMeta.redKit;
      const nextBlue = meta.blueKit ? cloneKit(meta.blueKit) : this.currentMeta.blueKit;
      const nextSig = JSON.stringify({ redKit: nextRed ?? null, blueKit: nextBlue ?? null });
      if (!this.lastKitsSignature) {
        this.currentMeta.redKit = nextRed;
        this.currentMeta.blueKit = nextBlue;
        this.lastKitsSignature = nextSig;
      } else if (nextSig !== this.lastKitsSignature) {
        this.lastKitsSignature = nextSig;
        this.hudEventsBuffer.push({
          t: this.elapsedSec(),
          type: 'kits_updated',
          payload: {
            ...(nextRed ? { redKit: nextRed } : {}),
            ...(nextBlue ? { blueKit: nextBlue } : {})
          }
        });
      }
    }

    if (meta.players && meta.players.length > 0) {
      this.currentMeta.players = meta.players.map((p) => ({ ...p }));
    }
    if (meta.recordingPlayerId !== undefined) {
      this.currentMeta.recordingPlayerId = meta.recordingPlayerId;
    }
    if (meta.recordingPlayerName !== undefined) {
      this.currentMeta.recordingPlayerName = meta.recordingPlayerName;
    }
    if (
      typeof meta.cameraZoom === 'number' &&
      Number.isFinite(meta.cameraZoom) &&
      meta.cameraZoom > 0
    ) {
      this.currentMeta.cameraZoom = meta.cameraZoom;
    }
    if (typeof meta.viewportWidth === 'number' && meta.viewportWidth > 0) {
      this.currentMeta.viewportWidth = meta.viewportWidth;
    }
    if (typeof meta.viewportHeight === 'number' && meta.viewportHeight > 0) {
      this.currentMeta.viewportHeight = meta.viewportHeight;
    }
    if (typeof meta.timeLimitSeconds === 'number' && meta.timeLimitSeconds >= 0) {
      this.currentMeta.timeLimitSeconds = meta.timeLimitSeconds;
    }
    if (meta.scoreboardDesign !== undefined) {
      this.currentMeta.scoreboardDesign = normalizeScoreboardDesign(meta.scoreboardDesign);
    }
    if (typeof meta.pitchDesign === 'string' && meta.pitchDesign.trim()) {
      this.currentMeta.pitchDesign = meta.pitchDesign.trim();
    }
    if (meta.vfxCosmeticMode) {
      this.currentMeta.vfxCosmeticMode = meta.vfxCosmeticMode;
    }
    if (meta.theme === 'dark' || meta.theme === 'light') {
      this.currentMeta.theme = meta.theme;
    }
    if (meta.ballMode === 'texture' || meta.ballMode === 'color') {
      this.currentMeta.ballMode = meta.ballMode;
    }
    if (meta.ballSkin !== undefined) {
      this.currentMeta.ballSkin = normalizeBallSkin(meta.ballSkin);
    }
    if (typeof meta.ballCustomColor === 'string' && meta.ballCustomColor.trim()) {
      this.currentMeta.ballCustomColor = meta.ballCustomColor;
    }
    if (meta.chatOpacity !== undefined) {
      this.currentMeta.chatOpacity = normalizeFiniteOpacity(meta.chatOpacity, 0.95);
    }
    if (meta.minimapEnabled !== undefined) {
      this.currentMeta.minimapEnabled = Boolean(meta.minimapEnabled);
    }
    if (meta.minimapOpacity !== undefined) {
      this.currentMeta.minimapOpacity = normalizeFiniteOpacity(meta.minimapOpacity, 0.6);
    }
    if (meta.minimapSize !== undefined) {
      this.currentMeta.minimapSize = normalizeMinimapSize(meta.minimapSize);
    }
    if (meta.minimapCameraFrustum !== undefined) {
      this.currentMeta.minimapCameraFrustum = Boolean(meta.minimapCameraFrustum);
    }
    const nextBallRadius = normalizePositiveRadius(meta.ballRadius);
    if (nextBallRadius !== undefined && this.currentMeta.ballRadius === undefined) {
      this.currentMeta.ballRadius = nextBallRadius;
    }
    const nextPlayerRadius = normalizePositiveRadius(meta.playerRadius);
    if (nextPlayerRadius !== undefined && this.currentMeta.playerRadius === undefined) {
      this.currentMeta.playerRadius = nextPlayerRadius;
    }
  }

  public recordFrame(
    snapshot: GameStateSnapshot,
    minIntervalMs: number = DEFAULT_RECORD_MIN_INTERVAL_MS
  ): void {
    if (!this.isRecording || !snapshot || !Array.isArray(snapshot.discs)) return;
    const now = this.nowMs();
    if (
      minIntervalMs > 0 &&
      now - this.lastRecordedFrameMs < minIntervalMs &&
      this.framesBuffer.length > 0
    ) {
      return;
    }
    this.lastRecordedFrameMs = now;
    const elapsedSec = Math.max(0, (now - this.startedAtMs) / 1000);
    this.latestRedScore = snapshot.redScore ?? this.latestRedScore;
    this.latestBlueScore = snapshot.blueScore ?? this.latestBlueScore;
    this.framesBuffer.push({
      t: Math.round(elapsedSec * 1000) / 1000,
      snapshot: cloneSnapshotForReplay(snapshot)
    });
    if (this.framesBuffer.length >= this.maxRecordedFrames) {
      this.frameCapReachedNotice = FRAME_CAP_REACHED_NOTICE_TEXT;
      this.stop();
    }
  }

  public recordGoal(goal: {
    scoringTeam: 'red' | 'blue';
    scorerName?: string | null;
    redScore: number;
    blueScore: number;
  }): void {
    if (!this.isRecording) return;
    this.latestRedScore = goal.redScore;
    this.latestBlueScore = goal.blueScore;
    this.goalsBuffer.push({
      t: this.elapsedSec(),
      scoringTeam: goal.scoringTeam,
      scorerName: goal.scorerName || 'Gol',
      redScore: goal.redScore,
      blueScore: goal.blueScore
    });
  }

  public recordGoalExplosion(payload: LxrGoalExplosionPayload, t?: number): void {
    if (!this.isRecording) return;
    const time = typeof t === 'number' && Number.isFinite(t) ? t : this.elapsedSec();
    this.hudEventsBuffer.push({
      t: time,
      type: 'goal_explosion',
      payload: { ...payload }
    });
  }

  public recordChat(entry: Omit<LxrChatEntry, 't'> & { t?: number }): void {
    if (!this.isRecording) return;
    const t = typeof entry.t === 'number' && Number.isFinite(entry.t) ? entry.t : this.elapsedSec();
    const chatItem: LxrChatEntry = {
      t,
      kind: entry.kind,
      sender: entry.sender,
      ...(entry.senderTeam ? { senderTeam: entry.senderTeam } : {}),
      text: entry.text
    };
    this.chatBuffer.push(chatItem);
    this.hudEventsBuffer.push({
      t,
      type: 'chat',
      payload: {
        kind: entry.kind,
        sender: entry.sender,
        ...(entry.senderTeam ? { senderTeam: entry.senderTeam } : {}),
        text: entry.text
      }
    });
  }

  public recordBanner(payload: LxrBannerPayload, t?: number): void {
    if (!this.isRecording) return;
    const time = typeof t === 'number' && Number.isFinite(t) ? t : this.elapsedSec();
    const cloned = { ...payload };
    this.bannersBuffer.push({
      t: time,
      payload: cloned
    });
    this.hudEventsBuffer.push({
      t: time,
      type: 'banner',
      payload: { ...cloned }
    });
  }

  public recordTelemetry(pingMs: number, fps: number, t?: number): void {
    if (!this.isRecording) return;
    const time = typeof t === 'number' && Number.isFinite(t) ? t : this.elapsedSec();
    this.hudEventsBuffer.push({
      t: time,
      type: 'telemetry',
      payload: {
        pingMs: Number.isFinite(pingMs) ? Math.max(0, Math.round(pingMs)) : 0,
        fps: Number.isFinite(fps) ? Math.max(0, Math.round(fps)) : 60
      }
    });
  }

  public recordScoreEvent(event: LxrScoreEventPayload, t?: number): void {
    if (!this.isRecording) return;
    const time = typeof t === 'number' && Number.isFinite(t) ? t : this.elapsedSec();
    this.hudEventsBuffer.push({
      t: time,
      type: 'score_event',
      payload: {
        kind: event.kind,
        points: Number(event.points) || 0,
        label: event.label,
        playerName: event.playerName,
        team: event.team,
        ...(event.color ? { color: event.color } : {})
      }
    });
  }

  public recordUiOverlay(state: Partial<LxrUiOverlayState>, t?: number): void {
    if (!this.isRecording) return;
    const time = typeof t === 'number' && Number.isFinite(t) ? t : this.elapsedSec();
    this.hudEventsBuffer.push({
      t: time,
      type: 'ui_overlay',
      payload: defaultUiOverlay(state)
    });
  }

  public recordKitsUpdated(kits: LxrKitsUpdatedPayload, t?: number): void {
    if (!this.isRecording) return;
    const time = typeof t === 'number' && Number.isFinite(t) ? t : this.elapsedSec();
    const redKit = cloneKit(kits.redKit);
    const blueKit = cloneKit(kits.blueKit);
    this.lastKitsSignature = JSON.stringify({
      redKit: redKit ?? null,
      blueKit: blueKit ?? null
    });
    this.hudEventsBuffer.push({
      t: time,
      type: 'kits_updated',
      payload: {
        ...(redKit ? { redKit } : {}),
        ...(blueKit ? { blueKit } : {})
      }
    });
  }

  public recordEmote(playerId: number, emoji: string, durationMs: number = 2200, t?: number): void {
    if (!this.isRecording) return;
    if (!Number.isFinite(playerId) || typeof emoji !== 'string' || !emoji.trim()) return;
    const time = typeof t === 'number' && Number.isFinite(t) ? t : this.elapsedSec();
    const cleanDuration =
      typeof durationMs === 'number' && Number.isFinite(durationMs) && durationMs > 0
        ? Math.round(durationMs)
        : 2200;
    this.hudEventsBuffer.push({
      t: time,
      type: 'emote',
      payload: {
        playerId,
        emoji,
        durationMs: cleanDuration
      }
    });
  }

  public recordModifiers(ballRadius: number, playerRadius: number, t?: number): void {
    if (!this.isRecording) return;
    const validBall = normalizePositiveRadius(ballRadius);
    const validPlayer = normalizePositiveRadius(playerRadius);
    if (validBall === undefined && validPlayer === undefined) return;
    const resolvedBall = validBall ?? this.currentMeta.ballRadius ?? 5.8;
    const resolvedPlayer = validPlayer ?? this.currentMeta.playerRadius ?? 15;
    const time = typeof t === 'number' && Number.isFinite(t) ? t : this.elapsedSec();
    this.hudEventsBuffer.push({
      t: time,
      type: 'modifiers_updated',
      payload: {
        ballRadius: resolvedBall,
        playerRadius: resolvedPlayer
      }
    });
  }

  private async uploadReplayToCloud(replayFile: LxrReplayV3): Promise<void> {
    this.isUploadingToCloud = true;
    this.cloudSaveError = null;
    this.savedCloudNotice = null;
    this.clearNoticeTimer();

    try {
      const uniqueName = buildUniqueRecordingName(
        replayFile.roomName,
        replayFile.redScore,
        replayFile.blueScore
      );
      await userProfile.uploadUserReplay(replayFile, uniqueName);
      this.savedCloudNotice = SAVED_CLOUD_NOTICE_TEXT;
      this.noticeTimeoutHandle = setTimeout(() => {
        this.savedCloudNotice = null;
        this.noticeTimeoutHandle = null;
      }, 5500);
    } catch (err) {
      this.savedCloudNotice = null;
      this.cloudSaveError =
        err instanceof Error ? err.message : 'No se pudo guardar la grabación en tu cuenta.';
    } finally {
      this.isUploadingToCloud = false;
    }
  }

  public async waitForCloudUpload(): Promise<void> {
    if (this.activeUploadPromise) {
      await this.activeUploadPromise;
    }
  }

  public stop(): LxrReplayFile | null {
    if (!this.isRecording) return this.lastReplayData;

    this.isRecording = false;
    if (this.timerHandle !== null) {
      clearInterval(this.timerHandle);
      this.timerHandle = null;
    }

    const totalSec = Math.max(
      this.framesBuffer.length > 0 ? this.framesBuffer[this.framesBuffer.length - 1]!.t : 0,
      (this.nowMs() - this.startedAtMs) / 1000
    );
    this.elapsedSeconds = Math.round(totalSec);

    const initialChatMessages = this.initialChatBuffer;
    const chatMessages = this.chatBuffer;
    const banners = this.bannersBuffer;
    const sortedHudEvents = this.hudEventsBuffer;
    const frames = this.framesBuffer;
    const goals = this.goalsBuffer;

    sortedHudEvents.sort((a, b) => a.t - b.t);

    this.framesBuffer = [];
    this.goalsBuffer = [];
    this.chatBuffer = [];
    this.bannersBuffer = [];
    this.hudEventsBuffer = [];
    this.initialChatBuffer = [];

    const ballRadius = normalizePositiveRadius(this.currentMeta.ballRadius);
    const playerRadius = normalizePositiveRadius(this.currentMeta.playerRadius);

    const replayFile: LxrReplayV3 = {
      magic: 'LXR3',
      version: 3,
      createdAt: new Date().toISOString(),
      roomName: this.currentMeta.roomName,
      roomType: this.currentMeta.roomType ?? 'casual',
      stadiumId: this.currentMeta.stadiumId,
      durationSeconds: Math.max(0.5, Math.round(totalSec * 100) / 100),
      redScore: this.latestRedScore,
      blueScore: this.latestBlueScore,
      recordingPlayerId: this.currentMeta.recordingPlayerId ?? null,
      recordingPlayerName: this.currentMeta.recordingPlayerName ?? '',
      cameraZoom: this.currentMeta.cameraZoom ?? 1,
      viewportWidth: this.currentMeta.viewportWidth ?? 1280,
      viewportHeight: this.currentMeta.viewportHeight ?? 720,
      timeLimitSeconds: this.currentMeta.timeLimitSeconds ?? 180,
      scoreboardDesign: this.currentMeta.scoreboardDesign ?? 'original',
      theme: this.currentMeta.theme ?? 'dark',
      ballMode: this.currentMeta.ballMode ?? 'texture',
      ballSkin: this.currentMeta.ballSkin ?? 'classic',
      ballCustomColor: this.currentMeta.ballCustomColor ?? '#ffffff',
      chatOpacity: this.currentMeta.chatOpacity ?? 0.95,
      minimapEnabled: this.currentMeta.minimapEnabled !== false,
      minimapOpacity: this.currentMeta.minimapOpacity ?? 0.6,
      minimapSize: this.currentMeta.minimapSize ?? 'medium',
      minimapCameraFrustum: this.currentMeta.minimapCameraFrustum !== false,
      ...(ballRadius !== undefined ? { ballRadius } : {}),
      ...(playerRadius !== undefined ? { playerRadius } : {}),
      ...(this.currentMeta.pitchDesign ? { pitchDesign: this.currentMeta.pitchDesign } : {}),
      ...(this.currentMeta.vfxCosmeticMode
        ? { vfxCosmeticMode: this.currentMeta.vfxCosmeticMode }
        : {}),
      ...(ballRadius !== undefined || playerRadius !== undefined
        ? {
            meta: {
              ...(ballRadius !== undefined ? { ballRadius } : {}),
              ...(playerRadius !== undefined ? { playerRadius } : {})
            },
            modifiers: {
              ...(ballRadius !== undefined ? { ballRadius } : {}),
              ...(playerRadius !== undefined ? { playerRadius } : {})
            }
          }
        : {}),
      redKit: cloneKit(this.currentMeta.redKit),
      blueKit: cloneKit(this.currentMeta.blueKit),
      players: this.currentMeta.players,
      initialChatMessages,
      initialUiOverlay: defaultUiOverlay(this.initialUiOverlayState),
      chatMessages,
      banners,
      hudEvents: sortedHudEvents,
      frames,
      goals
    };

    this.lastReplayData = replayFile;
    this.hasRecordedClip = true;
    this.showPostRecordPrompt = true;

    if (userProfile.isAuthenticated) {
      this.activeUploadPromise = this.uploadReplayToCloud(replayFile);
    }

    return replayFile;
  }

  public toggle(canvas: HTMLCanvasElement | null, meta?: Partial<MatchRecorderMetadata>): void {
    if (this.isRecording) {
      this.stop();
    } else {
      this.start(canvas, meta);
    }
  }

  public dismissSavedCloudNotice(): void {
    this.clearNoticeTimer();
    this.savedCloudNotice = null;
  }

  public dismissPrompt(): void {
    this.dismissSavedCloudNotice();
    this.showPostRecordPrompt = false;
    this.cloudSaveError = null;
    this.frameCapReachedNotice = null;
  }

  public parseReplayText(raw: string): LxrReplayFile {
    const parsed = JSON.parse(raw) as Partial<LxrReplayFile>;
    const valid = normalizeParsedReplay(parsed);
    this.lastReplayData = valid;
    this.hasRecordedClip = true;
    return valid;
  }

  public loadReplayData(replay: LxrReplayFile): void {
    this.lastReplayData = replay;
    this.hasRecordedClip = true;
  }

  public openReplayInPlayer(replay: LxrReplayFile, fromInlineList: boolean = true): void {
    this.lastReplayData = replay;
    this.hasRecordedClip = true;
    this.openedFromInlineList = fromInlineList;
    this.pendingPlayerOpen = true;
  }

  public async loadReplayFile(file: File): Promise<LxrReplayFile> {
    if (typeof file.arrayBuffer === 'function') {
      const buf = await file.arrayBuffer();
      const parsed = await decompressReplayGzip(buf);
      this.loadReplayData(parsed);
      return parsed;
    }
    const raw = await file.text();
    return this.parseReplayText(raw);
  }
}

export const matchRecorder = new MatchRecorderStore();
