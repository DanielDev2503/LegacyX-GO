import type { GameStateSnapshot } from '@legacyx/core';

export type LxrRoomType = 'casual' | 'ranked';

export type LxrScoreboardDesign =
  'original' | 'champions' | 'wc2006' | 'wc2010' | 'wc2014' | 'wc2018' | 'wc2022' | 'wc2026';

export type LxrBallSkin =
  | 'classic'
  | 'retro'
  | 'neon'
  | 'cyber'
  | 'gold'
  | 'solid'
  | 'champions'
  | 'wc2006'
  | 'wc2010'
  | 'wc2014'
  | 'wc2018'
  | 'wc2022'
  | 'wc2026'
  | 'futsal'
  | 'neon_pulse'
  | 'cyber_carbon'
  | 'gold_trophy'
  | 'plasma_core';

export type LxrTheme = 'dark' | 'light';

export interface LxrPlayerMeta {
  id: number;
  nickname: string;
  team: 'red' | 'blue' | 'spectator';
  avatar?: string;
  avatarType?: string;
  number?: number | string;
  avatarUrl?: string | null;
  avatarPresetId?: string;
  frameId?: string;
  tagId?: string | null;
  level?: number;
  prestige?: number;
  position?: string;
  turboSkinId?: string;
  magnusSkinId?: string;
  goalExplosionId?: string;
  goalExplosionPhysics?: string;
}

export interface LxrGoalMarker {
  t: number;
  scoringTeam: 'red' | 'blue';
  scorerName: string;
  redScore: number;
  blueScore: number;
}

export interface LxrChatEntry {
  t: number;
  kind: 'chat' | 'system' | 'goal' | 'whisper' | 'team';
  sender: string;
  senderTeam?: 'RED' | 'BLUE' | 'SPECTATOR';
  text: string;
}

export interface LxrBannerPayload {
  kind: 'NONE' | 'VS' | 'COUNTDOWN' | 'PAUSED' | 'GOAL' | 'VICTORY' | 'GOAL_REPLAY';
  count?: number;
  label?: string;
  isResume?: boolean;
  scoringTeam?: 'red' | 'blue';
  scorerName?: string | null;
  assisterName?: string | null;
  isOwnGoal?: boolean;
  winner?: 'red' | 'blue' | 'draw';
  redScore?: number;
  blueScore?: number;
  durationMs?: number;
  speedKmh?: number;
  isPower?: boolean;
  isCurve?: boolean;
  scorerAvatarUrl?: string | null;
  scorerAvatarPresetId?: string;
  scorerFrameId?: string;
  scorerTagId?: string | null;
  scorerLevel?: number;
  scorerPrestige?: number;
  scorerAvatar?: string;
  scorerIsGuest?: boolean;
}

export interface LxrBannerEvent {
  t: number;
  payload: LxrBannerPayload;
}

export interface LxrTelemetryPayload {
  pingMs: number;
  fps: number;
}

export interface LxrScoreEventPayload {
  kind: string;
  points: number;
  label: string;
  playerName: string;
  team: 'red' | 'blue' | 'neutral';
  color?: string;
}

export interface LxrChatPayload {
  kind: 'chat' | 'system' | 'goal' | 'whisper' | 'team';
  sender: string;
  senderTeam?: 'RED' | 'BLUE' | 'SPECTATOR';
  text: string;
}

export interface LxrUiOverlayState {
  overlay: string;
  activeSlide: string;
  isPaused: boolean;
  postMatchStats: Record<string, unknown> | null;
}

export interface LxrKitsUpdatedPayload {
  redKit?: Record<string, unknown>;
  blueKit?: Record<string, unknown>;
}

export interface LxrEmotePayload {
  playerId: number;
  emoji: string;
  durationMs?: number;
}

export interface LxrModifiersUpdatedPayload {
  ballRadius: number;
  playerRadius: number;
}

export interface LxrGoalExplosionPayload {
  x: number;
  y: number;
  skinId: string;
  scorerPlayerId: number | null;
  team?: 'red' | 'blue';
}

export type LxrHudEvent =
  | { t: number; type: 'telemetry'; payload: LxrTelemetryPayload }
  | { t: number; type: 'score_event'; payload: LxrScoreEventPayload }
  | { t: number; type: 'chat'; payload: LxrChatPayload }
  | { t: number; type: 'banner'; payload: LxrBannerPayload }
  | { t: number; type: 'ui_overlay'; payload: LxrUiOverlayState }
  | { t: number; type: 'kits_updated'; payload: LxrKitsUpdatedPayload }
  | { t: number; type: 'emote'; payload: LxrEmotePayload }
  | { t: number; type: 'modifiers_updated'; payload: LxrModifiersUpdatedPayload }
  | { t: number; type: 'goal_explosion'; payload: LxrGoalExplosionPayload };

export interface LxrFrame {
  t: number;
  snapshot: GameStateSnapshot;
}

export interface LxrReplayV1 {
  magic: 'LXR1';
  version: 1;
  createdAt: string;
  roomName: string;
  stadiumId: string;
  durationSeconds: number;
  redScore: number;
  blueScore: number;
  redKit?: Record<string, unknown>;
  blueKit?: Record<string, unknown>;
  players: LxrPlayerMeta[];
  frames: LxrFrame[];
  goals: LxrGoalMarker[];
}

export interface LxrReplayV2 {
  magic: 'LXR2';
  version: 2;
  createdAt: string;
  roomName: string;
  stadiumId: string;
  durationSeconds: number;
  redScore: number;
  blueScore: number;
  recordingPlayerId: number | null;
  recordingPlayerName: string;
  cameraZoom: number;
  viewportWidth: number;
  viewportHeight: number;
  timeLimitSeconds: number;
  redKit?: Record<string, unknown>;
  blueKit?: Record<string, unknown>;
  players: LxrPlayerMeta[];
  chatMessages: LxrChatEntry[];
  banners: LxrBannerEvent[];
  frames: LxrFrame[];
  goals: LxrGoalMarker[];
}

export interface LxrReplayV3 {
  magic: 'LXR3';
  version: 3;
  createdAt: string;
  roomName: string;
  roomType: LxrRoomType;
  stadiumId: string;
  durationSeconds: number;
  redScore: number;
  blueScore: number;
  recordingPlayerId: number | null;
  recordingPlayerName: string;
  cameraZoom: number;
  viewportWidth: number;
  viewportHeight: number;
  timeLimitSeconds: number;
  scoreboardDesign: LxrScoreboardDesign;
  theme: LxrTheme;
  ballMode: 'texture' | 'color';
  ballSkin: LxrBallSkin;
  ballCustomColor: string;
  chatOpacity: number;
  minimapEnabled: boolean;
  minimapOpacity: number;
  minimapSize: 'small' | 'medium' | 'large' | number;
  minimapCameraFrustum: boolean;
  ballRadius?: number;
  playerRadius?: number;
  pitchDesign?: string;
  vfxCosmeticMode?: 'all' | 'self_only' | 'basic';
  meta?: {
    ballRadius?: number;
    playerRadius?: number;
  };
  modifiers?: {
    ballRadius?: number;
    playerRadius?: number;
  };
  redKit?: Record<string, unknown>;
  blueKit?: Record<string, unknown>;
  players: LxrPlayerMeta[];
  initialChatMessages: LxrChatEntry[];
  initialUiOverlay: LxrUiOverlayState;
  chatMessages: LxrChatEntry[];
  banners: LxrBannerEvent[];
  hudEvents: LxrHudEvent[];
  frames: LxrFrame[];
  goals: LxrGoalMarker[];
}

export type LxrReplayFile = LxrReplayV1 | LxrReplayV2 | LxrReplayV3;
