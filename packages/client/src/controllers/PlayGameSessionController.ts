import { EngineInstance, MatchPhase, createStadium } from '@legacyx/core';
import { GameRenderer } from '../renderer/GameRenderer.js';
import { gameUI } from '../ui/state/gameUI.svelte.js';
import { soundFX } from '../audio/SoundFX.js';
import { gameApp } from '../net/GameApp.js';
import { SharedSimSync } from '../net/SharedSimSync.js';
import { matchRecorder } from '../recorder/MatchRecorder.svelte.js';
import { mobileTouchController } from './MobileTouchController.js';
import { engineTutorialController } from '../game/EngineTutorialController.svelte.js';
import {
  syncEngineMatchLimits,
  syncEnginePlayers,
  type PlaySessionContext
} from './play/playSessionContext.js';
import {
  activatePracticeEngine,
  bindPlayUiCallbacks,
  buildMatchStatsSnapshot,
  dispatchScoreEvent
} from './play/PlayMatchLifecycleController.js';
import { wireHostEngineEvents } from './play/PlayHostEventsController.js';
import { createPlayViewportLayoutController } from './play/PlayViewportLayoutController.js';
import { createPlayInputController } from './play/PlayInputController.js';
import { createPlayNetworkSyncController } from './play/PlayNetworkSyncController.js';
import { createPlayRenderLoopController } from './play/PlayRenderLoopController.js';

export function mountPlayGameSession(
  canvasEl: HTMLCanvasElement,
  onSyncRecordedModifierRadii: () => void
): () => void {
  const isHostInitial = gameUI.isHost;
  let engine: EngineInstance | null = null;
  let sharedSimSync: SharedSimSync | null = null;
  let releaseHostLock: (() => void) | null = null;

  if (isHostInitial) {
    engine = new EngineInstance(gameUI.selectedStadiumId || 'mediano');
    gameApp.attachHostEngine(engine);
    engine.isPracticeMode = Boolean(gameUI.isPracticeMode);
    engine.applyModifiers(gameUI.physicsModifiers);
    syncEngineMatchLimits(engine);
    engine.resetPositions();
    soundFX.startHostKeepAlive();
    if (typeof navigator !== 'undefined' && navigator.locks?.request) {
      void navigator.locks
        .request(
          'legacyx-host-sim',
          { ifAvailable: true },
          () =>
            new Promise<void>((resolve) => {
              releaseHostLock = resolve;
            })
        )
        .catch(() => {});
    }
  } else {
    sharedSimSync = new SharedSimSync(
      gameUI.selectedStadiumId || 'mediano',
      gameUI.physicsModifiers
    );
    sharedSimSync.configure(
      gameUI.selectedStadiumId || 'mediano',
      gameUI.physicsModifiers,
      Boolean(gameUI.isPracticeMode)
    );
    syncEngineMatchLimits(sharedSimSync.simWorld);
    syncEngineMatchLimits(sharedSimSync.extrapWorld);
  }

  const renderer = new GameRenderer(canvasEl, {
    stadium: engine?.stadium || createStadium(gameUI.selectedStadiumId || 'mediano'),
    playerInfos: new Map()
  });
  renderer.isMobileLayout = gameUI.isMobileLayout;
  mobileTouchController.setMinimapRenderer(renderer.minimapRenderer);
  renderer.setTeamKits(gameUI.redCaptainKit, gameUI.blueCaptainKit);

  const initialSnap = engine ? engine.getState() : ({} as any);
  const ctx: PlaySessionContext = {
    canvasEl,
    renderer,
    engine,
    sharedSimSync,
    prevSnapshot: initialSnap,
    currSnapshot: initialSnap,
    frozenMatchSnapshot: null,
    goBannerTimer: null,
    lastObservedGuestRedScore: 0,
    lastObservedGuestBlueScore: 0,
    lastRecordedBannerSig: '',
    lastGuestSyncStadiumId: '',
    lastGuestSyncPracticeMode: false,
    lastGuestSyncScoreLimit: -1,
    lastGuestSyncTimeLimitMinutes: -1,
    renderedStadiumId: gameUI.selectedStadiumId || 'mediano',
    hostStadiumId: gameUI.selectedStadiumId || 'mediano',
    clientTick: 0,
    lastSentInputMask: -1,
    measuredChatWidth: 0,
    measuredChatHeight: gameUI.chatHeight,
    observedChatEl: null,
    chatResizeObserver: null
  };

  if (isHostInitial && gameUI.isPracticeMode) {
    gameUI.fsmPhase = 'PLAYING';
    gameUI.matchPhase = MatchPhase.PLAYING;
    gameUI.previousMatchPhase = MatchPhase.PLAYING;
    gameUI.hasJoinedInitialSync = true;
    gameUI.applyMatchBanner({ kind: 'NONE' });
    gameUI.clearModalStack();
    gameUI.recordTelemetrySample(0, gameUI.fps);
  } else {
    gameUI.fsmPhase = 'STOPPED';
    gameUI.matchPhase = 0;
    gameUI.previousMatchPhase = 0;
    gameUI.applyMatchBanner({ kind: 'NONE' });
    if (isHostInitial) {
      gameUI.hasJoinedInitialSync = true;
      gameUI.recordTelemetrySample(0, gameUI.fps);
    }
    gameUI.clearModalStack();
    gameUI.openOverlay('TEAM_MANAGEMENT');
  }

  if (isHostInitial && ctx.engine) {
    syncEnginePlayers(ctx);
  }

  bindPlayUiCallbacks(ctx, onSyncRecordedModifierRadii);

  if (ctx.engine) {
    wireHostEngineEvents(ctx, ctx.engine, {
      dispatchScoreEvent,
      buildMatchStatsSnapshot: (w, s, m) => buildMatchStatsSnapshot(ctx, w, s, m)
    });
    if (gameUI.isPracticeMode) {
      activatePracticeEngine(ctx, ctx.engine);
    }
    if (gameUI.isTutorialMode) {
      engineTutorialController.start(ctx.engine, renderer, gameUI.localPlayerId);
    }
  }

  const viewportLayout = createPlayViewportLayoutController(ctx);
  const inputController = createPlayInputController(ctx);
  const networkSync = createPlayNetworkSyncController(ctx, inputController, isHostInitial);
  const renderLoopController = createPlayRenderLoopController(
    ctx,
    networkSync.simTicker,
    viewportLayout
  );
  renderLoopController.start();

  return () => {
    if (matchRecorder.isRecording) {
      matchRecorder.stop();
    }
    if (ctx.goBannerTimer !== null) {
      clearTimeout(ctx.goBannerTimer);
      ctx.goBannerTimer = null;
    }
    networkSync.destroy();
    soundFX.setTurboActive(false);
    if (releaseHostLock) {
      releaseHostLock();
      releaseHostLock = null;
    }
    if (gameUI.isHost) {
      soundFX.stopHostKeepAlive();
    }
    ctx.sharedSimSync?.reset();
    ctx.sharedSimSync = null;
    ctx.lastGuestSyncStadiumId = '';
    ctx.lastGuestSyncScoreLimit = -1;
    ctx.lastGuestSyncTimeLimitMinutes = -1;
    gameApp.onScoreEventReceived = null;
    gameApp.onGoalExplosionReceived = null;
    gameUI.onTriggerShake = null;
    gameUI.onChatAdded = undefined;
    gameUI.onBannerApplied = undefined;
    gameUI.onHudStateChange = undefined;
    mobileTouchController.setMinimapRenderer(null);
    mobileTouchController.resetAll();
    viewportLayout.destroy();
    renderLoopController.stop();
    inputController.destroy();
    engineTutorialController.stop();
    renderer.destroy();
    gameApp.attachHostEngine(null);
    ctx.engine = null;
  };
}
