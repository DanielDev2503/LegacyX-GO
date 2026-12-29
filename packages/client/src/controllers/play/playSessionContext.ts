import {
  EngineInstance,
  MatchPhase,
  DEFAULT_GAMEPLAY_CONFIG,
  type GameStateSnapshot
} from '@legacyx/core';
import type { GameRenderer } from '../../renderer/GameRenderer.js';
import type { SharedSimSync } from '../../net/SharedSimSync.js';
import {
  gameUI,
  type MatchBannerPayload,
  type PhysicsModifiers
} from '../../ui/state/gameUI.svelte.js';
import { gameApp } from '../../net/GameApp.js';
import { matchRecorder } from '../../recorder/MatchRecorder.svelte.js';
import { userProfile } from '../../ui/state/userProfile.svelte.js';
import { engineTutorialController } from '../../game/EngineTutorialController.svelte.js';

export interface MatchStatsSnapshotBundle {
  snapshot: {
    redScore: number;
    blueScore: number;
    matchDuration: number;
    winner: 'red' | 'blue' | 'draw';
    winnerTeamName: string;
    redTeamName: string;
    blueTeamName: string;
    redAcronym: string;
    blueAcronym: string;
    redKit: Record<string, unknown>;
    blueKit: Record<string, unknown>;
    mvpPlayerId: number | null;
    mvpName: string;
    mvpScore: number;
    players: any[];
  };
  allStats: any[];
  theMVP: any;
  redStats: any[];
  blueStats: any[];
}

export interface PlaySessionContext {
  canvasEl: HTMLCanvasElement;
  renderer: GameRenderer;
  engine: EngineInstance | null;
  sharedSimSync: SharedSimSync | null;
  prevSnapshot: GameStateSnapshot;
  currSnapshot: GameStateSnapshot;
  frozenMatchSnapshot: MatchStatsSnapshotBundle | null;
  goBannerTimer: ReturnType<typeof setTimeout> | null;
  lastObservedGuestRedScore: number;
  lastObservedGuestBlueScore: number;
  lastRecordedBannerSig: string;
  lastGuestSyncStadiumId: string;
  lastGuestSyncPracticeMode: boolean;
  lastGuestSyncScoreLimit: number;
  lastGuestSyncTimeLimitMinutes: number;
  renderedStadiumId: string;
  hostStadiumId: string;
  clientTick: number;
  lastSentInputMask: number;
  measuredChatWidth: number;
  measuredChatHeight: number;
  observedChatEl: Element | null;
  chatResizeObserver: ResizeObserver | null;
}

export function isMovablePhase(phase: number): boolean {
  return (
    phase === MatchPhase.KICKOFF ||
    phase === MatchPhase.PLAYING ||
    phase === MatchPhase.GOAL ||
    phase === MatchPhase.CELEBRATION
  );
}

export function applyModifiersToSession(
  ctx: PlaySessionContext,
  modifiers: PhysicsModifiers
): void {
  ctx.renderer.discRenderer.ballRadius =
    modifiers.ballRadius ?? gameUI.gameplayConfig.ballRadius ?? DEFAULT_GAMEPLAY_CONFIG.ballRadius;
  ctx.renderer.discRenderer.playerRadius =
    modifiers.playerRadius ??
    gameUI.gameplayConfig.playerRadius ??
    DEFAULT_GAMEPLAY_CONFIG.playerRadius;
  ctx.renderer.discRenderer.kickMargin =
    modifiers.kickMargin ?? gameUI.gameplayConfig.kickMargin ?? DEFAULT_GAMEPLAY_CONFIG.kickMargin;
  if (ctx.engine) {
    ctx.engine.applyModifiers(modifiers);
  }
}

export function syncEngineMatchLimits(targetEngine: EngineInstance | null): void {
  if (!targetEngine) return;
  targetEngine.isPracticeMode = Boolean(gameUI.isPracticeMode);
  targetEngine.setTimeLimit(Math.max(0, Number(gameUI.timeLimitMinutes ?? 0)) * 60);
  targetEngine.setScoreLimit(Math.max(0, Number(gameUI.scoreLimitGoals ?? 0)));
}

export function syncEnginePlayers(ctx: PlaySessionContext): void {
  const engine = ctx.engine;
  if (!engine) return;
  const activeIds = new Set<number>();
  let anyPositionChanged = false;
  for (const p of gameUI.rosterPlayers) {
    if (p.team === 'red' || p.team === 'blue') {
      activeIds.add(p.id);
      const currentTeam = engine.playerTeams.get(p.id);
      if (currentTeam !== p.team) {
        engine.setPlayerTeam(p.id, p.team);
      }
      const desiredPos = p.position ?? null;
      if (engine.playerPositions.get(p.id) !== desiredPos) {
        engine.setPlayerPosition(p.id, desiredPos);
        anyPositionChanged = true;
      }
      engine.playerNames.set(p.id, p.nickname || p.name || `Player ${p.id}`);
      engine.setPlayerLoadout(p.id, {
        turboSkinId: p.turboSkinId,
        magnusSkinId: p.magnusSkinId,
        goalExplosionId: p.goalExplosionId,
        goalExplosionPhysics: p.goalExplosionPhysics
      });
      engine.setBot(
        p.id,
        p.isBot
          ? {
              id: p.id,
              team: p.team,
              difficulty: p.botDifficulty ?? 'medium',
              position: p.position ?? 'MC'
            }
          : null
      );
    } else {
      engine.setBot(p.id, null);
      if (engine.players.has(p.id)) {
        engine.removePlayer(p.id);
      }
    }
  }
  for (const id of Array.from(engine.players.keys())) {
    if (
      !activeIds.has(id) &&
      !(gameUI.isTutorialMode && engineTutorialController.isTutorialNpc(id))
    ) {
      engine.removePlayer(id);
    }
  }
  if (anyPositionChanged && engine.fsm.state === MatchPhase.STOP) {
    engine.resetPositions();
  }
}

export function setAndBroadcastBanner(ctx: PlaySessionContext, banner: MatchBannerPayload): void {
  if (ctx.goBannerTimer !== null) {
    clearTimeout(ctx.goBannerTimer);
    ctx.goBannerTimer = null;
  }
  gameUI.applyMatchBanner(banner);
  gameApp.networkHost?.broadcastMatchBanner(banner as unknown as Record<string, unknown>);
}

export function recordCurrentUiOverlay(): void {
  if (!matchRecorder.isRecording) return;
  matchRecorder.recordUiOverlay({
    overlay: gameUI.activeModal ?? 'NONE',
    activeSlide: gameUI.activeSlide ?? 'MENU',
    isPaused: gameUI.matchPhase === MatchPhase.PAUSE || gameUI.fsmPhase === 'PAUSED',
    postMatchStats: (gameUI.lastMatchStats as Record<string, unknown> | null) ?? null
  });
}

export function syncRecorderMetadata(ctx: PlaySessionContext): void {
  if (!matchRecorder.isRecording) return;
  const renderer = ctx.renderer;
  const canvasEl = ctx.canvasEl;
  const r = renderer as any;
  const effectiveZoom =
    typeof r.getEffectiveZoom === 'function'
      ? r.getEffectiveZoom()
      : renderer.camera.scale !== 1.0
        ? renderer.camera.scale
        : renderer.camera.zoom !== 1.0
          ? renderer.camera.zoom
          : renderer.scale || gameUI.settings.cameraZoom || 1.0;
  const viewportWidth = canvasEl.clientWidth || canvasEl.width || window.innerWidth || 1280;
  const viewportHeight = canvasEl.clientHeight || canvasEl.height || window.innerHeight || 720;
  const rawChatOpacity = Number(gameUI.settings.chatOpacity ?? 85);
  const rawMinimapOpacity = Number(gameUI.settings.minimapOpacity ?? 60);
  matchRecorder.updateMetadata({
    roomName: gameUI.activeRoom?.name || gameUI.activeRoomName || 'Partida LegacyX-GO',
    roomType: gameUI.roomType === 'ranked' && !gameUI.isPracticeMode ? 'ranked' : 'casual',
    stadiumId: gameUI.selectedStadiumId || 'mediano',
    redKit: gameUI.redCaptainKit as unknown as Record<string, unknown>,
    blueKit: gameUI.blueCaptainKit as unknown as Record<string, unknown>,
    recordingPlayerId: gameUI.localPlayerId ?? null,
    recordingPlayerName: gameUI.nickname || userProfile.username || '',
    cameraZoom: effectiveZoom,
    viewportWidth,
    viewportHeight,
    timeLimitSeconds: Math.max(0, Number(gameUI.timeLimitMinutes ?? 3)) * 60,
    scoreboardDesign: gameUI.effectiveScoreboardDesign as any,
    theme: gameUI.theme,
    ballMode: gameUI.effectiveBallMode,
    ballSkin: gameUI.effectiveBallSkin as any,
    ballCustomColor: gameUI.effectiveBallCustomColor,
    chatOpacity: rawChatOpacity > 1 ? rawChatOpacity / 100 : rawChatOpacity,
    minimapEnabled: gameUI.settings.minimapEnabled !== false,
    minimapOpacity: rawMinimapOpacity > 1 ? rawMinimapOpacity / 100 : rawMinimapOpacity,
    minimapSize: gameUI.settings.minimapSize,
    minimapCameraFrustum: gameUI.settings.minimapCameraFrustum !== false,
    ballRadius: gameUI.physicsModifiers.ballRadius,
    playerRadius: gameUI.physicsModifiers.playerRadius,
    pitchDesign: gameUI.effectivePitchDesign,
    vfxCosmeticMode: gameUI.settings.vfxCosmeticMode || 'all',
    players: gameUI.rosterPlayers.map((rp) => ({
      id: rp.id,
      nickname: rp.nickname || rp.name || `P${rp.id}`,
      team: rp.team,
      avatar: rp.avatar,
      avatarType: rp.avatarType,
      number: rp.number,
      avatarUrl: rp.avatarUrl ?? null,
      avatarPresetId: rp.avatarPresetId,
      frameId: rp.frameId,
      tagId: rp.tagId ?? null,
      level: rp.level,
      prestige: rp.prestige,
      position: rp.position,
      turboSkinId: rp.turboSkinId,
      magnusSkinId: rp.magnusSkinId,
      goalExplosionId: rp.goalExplosionId,
      goalExplosionPhysics: rp.goalExplosionPhysics
    }))
  });
}
