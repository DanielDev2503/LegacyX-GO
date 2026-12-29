<script module lang="ts">
  let hasPlayedIntroThisPageLoad = false;
</script>

<script lang="ts">
  import { untrack } from 'svelte';
  import { resolveAnalyticsPlatform, trackEvent } from '../analytics/analytics.js';
  import {
    EngineInstance,
    MatchPhase,
    createStadium,
    BinaryProtocol,
    type CompactDiscState,
    type GameStateSnapshot,
    type PlayerInput,
    INPUT_FLAG_UP,
    INPUT_FLAG_DOWN,
    INPUT_FLAG_LEFT,
    INPUT_FLAG_RIGHT,
    INPUT_FLAG_KICK,
    INPUT_FLAG_TURBO,
    INPUT_FLAG_DASH,
    INPUT_FLAG_MAGNUS_LEFT,
    INPUT_FLAG_MAGNUS_RIGHT,
    INPUT_FLAG_TYPING,
    INPUT_FLAG_MOUSE_AIM,
    INPUT_FLAG_MOUSE_ACTIVE,
    DEFAULT_GAMEPLAY_CONFIG
  } from '@legacyx/core';

  import { GameRenderer, triggerPitchEmote } from '../renderer/GameRenderer.js';
  import type { PlayerVisualInfo } from '../renderer/DiscRenderer.js';
  import {
    gameUI,
    isFloatingScoreCategoryEnabled,
    classifyScoreEvent,
    type PhysicsModifiers,
    type MatchBannerPayload
  } from './state/gameUI.svelte.js';
  import { soundFX } from '../audio/SoundFX.js';
  import { musicPlayer } from '../audio/MusicPlayer.svelte.js';
  import { gameApp } from '../net/GameApp.js';
  import { SimulationTicker } from '../net/SimulationTicker.js';
  import { SharedSimSync, type SharedSimSyncTelemetry } from '../net/SharedSimSync.js';
  import {
    computeMouseMovementVector,
    findActiveGamepad,
    mouseButtonToCode,
    pollGamepadInput
  } from '../controllers/InputManager.js';
  import { matchRecorder } from '../recorder/MatchRecorder.svelte.js';
  import { userProfile } from './state/userProfile.svelte.js';
  import { chatStore } from './state/ChatStore.svelte.js';
  import { presenceStore } from './state/PresenceStore.svelte.js';
  import { clubStore } from './state/ClubStore.svelte.js';
  import {
    initMobileRuntime,
    lockLandscapeOrientation,
    enterImmersiveMode,
    closeInAppBrowser,
    setHostWakeLock
  } from '../controllers/MobileRuntime.js';
  import { mobileTouchController } from '../controllers/MobileTouchController.js';
  import { mobileHaptics } from '../controllers/MobileHaptics.js';
  import { createGuardedRenderLoop } from '../controllers/utils/renderLoopGuard.js';

  import Gatekeeper from './screens/Gatekeeper.svelte';
  import Lobby from './screens/Lobby.svelte';
  import RoomCreator from './screens/RoomCreator.svelte';
  import InGameHUD from './hud/InGameHUD.svelte';
  import PhysicsModal from './modals/PhysicsModal.svelte';
  import TeamSelectModal from './modals/TeamSelectModal.svelte';
  import StadiumSelectModal from './modals/StadiumSelectModal.svelte';
  import SettingsModal from './modals/SettingsModal.svelte';
  import KeybindModal from './modals/KeybindModal.svelte';
  import ReplayViewerModal from './modals/ReplayViewerModal.svelte';
  import LegalModal from './modals/LegalModal.svelte';
  import IntroVideoOverlay from './components/IntroVideoOverlay.svelte';
  import TestAdOverlay from './components/ads/TestAdOverlay.svelte';
  import { adManager } from '../ads/AdManager.svelte.js';
  import GlobalTooltip from './components/GlobalTooltip.svelte';
  import PlayerCardPopover from './components/PlayerCardPopover.svelte';
  import ProfileEditorModal from './modals/ProfileEditorModal.svelte';
  import InventoryModal from './modals/InventoryModal.svelte';
  import TutorialHudOverlay from './hud/TutorialHudOverlay.svelte';
  import { engineTutorialController } from '../game/EngineTutorialController.svelte.js';
  import { playerCardStore } from './state/playerCardStore.svelte.js';
  import { parseLegalDocFromLocation } from '../legal/legalContent.js';
  import { hasPlayDeepLinkParams, isEmbeddedAppRuntime } from '../routing/appRoutes.js';

  const NATIVE_OAUTH_RETURN_KEY = 'legacyx_native_oauth_return';
  const NATIVE_OAUTH_COOKIE = 'legacyx_native_oauth';

  const { onNavigate }: { onNavigate?: (href: string) => void } = $props();
  let showIntroOverlay = $state<boolean>(false);
  let nativeOAuthBridgeMode = $state<'none' | 'starting' | 'returning'>('none');
  let nativeOAuthDeepLink = $state<string>('');
  let roomEnteredAtMs = 0;
  let prevScreenForAds: string = gameUI.currentScreen;

  function isNativeCapacitorRuntime(): boolean {
    try {
      const cap = (globalThis as { Capacitor?: { isNativePlatform?: () => boolean } }).Capacitor;
      return Boolean(cap?.isNativePlatform?.());
    } catch {
      return false;
    }
  }

  function hasNativeOAuthReturnMarker(): boolean {
    if (typeof window === 'undefined') return false;
    try {
      if (window.sessionStorage?.getItem(NATIVE_OAUTH_RETURN_KEY)) return true;
    } catch {
      // Ignore storage access errors
    }
    try {
      if (typeof document !== 'undefined' && document.cookie.includes(`${NATIVE_OAUTH_COOKIE}=1`))
        return true;
    } catch {
      // Ignore cookie access errors
    }
    try {
      const params = new URLSearchParams(window.location.search);
      if (params.get('native_oauth') === '1') return true;
    } catch {
      // Ignore malformed search string
    }
    return false;
  }

  function clearNativeOAuthReturnMarker(): void {
    try {
      window.sessionStorage?.removeItem(NATIVE_OAUTH_RETURN_KEY);
    } catch {
      // Ignore
    }
    try {
      if (typeof document !== 'undefined') {
        const secure = window.location.protocol === 'https:' ? '; Secure' : '';
        document.cookie = `${NATIVE_OAUTH_COOKIE}=; Path=/; Max-Age=0; SameSite=Lax${secure}`;
      }
    } catch {
      // Ignore
    }
  }

  function initNativeOAuthBridge(): boolean {
    if (typeof window === 'undefined' || isNativeCapacitorRuntime()) return false;
    let params: URLSearchParams;
    try {
      params = new URLSearchParams(window.location.search);
    } catch {
      return false;
    }

    if (params.get('native_oauth') === 'start') {
      nativeOAuthBridgeMode = 'starting';
      try {
        window.sessionStorage?.setItem(NATIVE_OAUTH_RETURN_KEY, String(Date.now()));
      } catch {
        // Ignore
      }
      try {
        if (typeof document !== 'undefined') {
          const secure = window.location.protocol === 'https:' ? '; Secure' : '';
          document.cookie = `${NATIVE_OAUTH_COOKIE}=1; Path=/; Max-Age=600; SameSite=Lax${secure}`;
        }
      } catch {
        // Ignore
      }
      const redirectUrl = `${window.location.origin}/play`;
      const authUrl = `${userProfile.getSupabaseUrl()}/auth/v1/authorize?provider=google&redirect_to=${encodeURIComponent(redirectUrl)}`;
      window.location.replace(authUrl);
      return true;
    }

    const hash = window.location.hash || '';
    const hasOAuthPayload =
      hash.includes('access_token=') ||
      hash.includes('error=') ||
      hash.includes('error_description=') ||
      params.has('error') ||
      params.has('error_description');

    if (hasOAuthPayload && hasNativeOAuthReturnMarker()) {
      clearNativeOAuthReturnMarker();
      nativeOAuthDeepLink = `com.legacyx.go://auth/callback${hash || window.location.search}`;
      nativeOAuthBridgeMode = 'returning';
      try {
        window.location.replace(nativeOAuthDeepLink);
      } catch {
        // Fallback manual link remains visible
      }
      return true;
    }

    return false;
  }

  function maybeStartIntro(): void {
    if (nativeOAuthBridgeMode !== 'none') return;
    if (hasPlayedIntroThisPageLoad || showIntroOverlay || typeof window === 'undefined') return;
    if (hasPlayDeepLinkParams(window.location.search, window.location.hash)) return;
    showIntroOverlay = true;
  }

  function navigateTo(href: string): void {
    if (onNavigate) {
      onNavigate(href);
    } else if (typeof window !== 'undefined') {
      window.history.pushState(null, '', href);
      window.dispatchEvent(new PopStateEvent('popstate'));
    }
  }

  if (typeof window !== 'undefined') {
    const bridgeActive = initNativeOAuthBridge();
    if (!bridgeActive) {
      maybeStartIntro();
    }
  }

  $effect(() => {
    const scr = gameUI.currentScreen;
    if (scr === 'IN_GAME' && prevScreenForAds !== 'IN_GAME') {
      roomEnteredAtMs = Date.now();
    } else if (prevScreenForAds === 'IN_GAME' && scr === 'LOBBY') {
      const secs = roomEnteredAtMs > 0 ? Math.floor((Date.now() - roomEnteredAtMs) / 1000) : 0;
      roomEnteredAtMs = 0;
      void adManager.onRoomLeft(secs);
    }
    prevScreenForAds = scr;
  });

  function handleIntroFinish(): void {
    hasPlayedIntroThisPageLoad = true;
    showIntroOverlay = false;
    void musicPlayer.tryAutoStart();
  }

  $effect(() => {
    if (typeof window === 'undefined' || typeof navigator === 'undefined') return;
    const syncGamepadConnected = () => {
      try {
        const gp = findActiveGamepad(navigator.getGamepads?.(), gameUI.settings.gamepadDeadzone);
        const nowConnected = Boolean(gp);
        if (nowConnected && !gameUI.isGamepadActive) {
          gameUI.touchControlsHiddenByGamepad = true;
          gameUI.touchRestoreOverride = false;
        } else if (!nowConnected && gameUI.isGamepadActive) {
          gameUI.touchControlsHiddenByGamepad = false;
          gameUI.touchRestoreOverride = false;
        }
        gameUI.isGamepadActive = nowConnected;
      } catch {
        gameUI.isGamepadActive = false;
        gameUI.touchControlsHiddenByGamepad = false;
        gameUI.touchRestoreOverride = false;
      }
    };
    const onGamepadConnectedEvent = () => {
      syncGamepadConnected();
      if (gameUI.isGamepadActive) {
        gameUI.touchControlsHiddenByGamepad = true;
        gameUI.touchRestoreOverride = false;
      }
    };
    const onTouchRestoreControls = (e: PointerEvent) => {
      if (e.pointerType !== 'touch') return;
      if (
        gameUI.currentScreen !== 'IN_GAME' ||
        gameUI.activeModal !== 'NONE' ||
        gameUI.isHudEditorOpen
      ) {
        return;
      }
      if ((e.target as Element | null)?.closest?.('.canvas-layer')) {
        gameUI.touchControlsHiddenByGamepad = false;
        gameUI.touchRestoreOverride = true;
      }
    };
    syncGamepadConnected();
    const pollTimer = window.setInterval(syncGamepadConnected, 150);
    window.addEventListener('gamepadconnected', onGamepadConnectedEvent);
    window.addEventListener('gamepaddisconnected', syncGamepadConnected);
    window.addEventListener('pointerdown', onTouchRestoreControls, { passive: true });
    return () => {
      window.clearInterval(pollTimer);
      window.removeEventListener('gamepadconnected', onGamepadConnectedEvent);
      window.removeEventListener('gamepaddisconnected', syncGamepadConnected);
      window.removeEventListener('pointerdown', onTouchRestoreControls);
    };
  });

  let lastMusicContext: 'lobby' | 'match' | null = null;

  $effect(() => {
    void gameUI.settings.isMuted;
    void gameUI.settings.masterVolume;
    void gameUI.settings.musicVolume;
    void gameUI.settings.musicEnabled;
    void gameUI.settings.musicInMatch;
    const isInGameScreen = gameUI.currentScreen === 'IN_GAME';
    const nextCtx: 'lobby' | 'match' = isInGameScreen ? 'match' : 'lobby';
    if (lastMusicContext !== null && lastMusicContext !== nextCtx) {
      lastMusicContext = nextCtx;
      void musicPlayer.setPlaybackContext(nextCtx);
    } else {
      lastMusicContext = nextCtx;
      musicPlayer.syncVolume(isInGameScreen);
    }
  });

  let canvasRef = $state<HTMLCanvasElement | null>(null);

  let rendererInstance: GameRenderer | null = null;
  let testEngine: EngineInstance | null = null;

  function applyModifiersToEngine(modifiers: PhysicsModifiers): void {
    if (rendererInstance) {
      rendererInstance.discRenderer.ballRadius =
        modifiers.ballRadius ??
        gameUI.gameplayConfig.ballRadius ??
        DEFAULT_GAMEPLAY_CONFIG.ballRadius;
      rendererInstance.discRenderer.playerRadius =
        modifiers.playerRadius ??
        gameUI.gameplayConfig.playerRadius ??
        DEFAULT_GAMEPLAY_CONFIG.playerRadius;
      rendererInstance.discRenderer.kickMargin =
        modifiers.kickMargin ??
        gameUI.gameplayConfig.kickMargin ??
        DEFAULT_GAMEPLAY_CONFIG.kickMargin;
    }
    if (!testEngine) return;
    testEngine.applyModifiers(modifiers);
  }

  function syncEngineMatchLimits(targetEngine: EngineInstance | null): void {
    if (!targetEngine) return;
    targetEngine.isPracticeMode = Boolean(gameUI.isPracticeMode);
    targetEngine.setTimeLimit(Math.max(0, Number(gameUI.timeLimitMinutes ?? 0)) * 60);
    targetEngine.setScoreLimit(Math.max(0, Number(gameUI.scoreLimitGoals ?? 0)));
  }

  let didAutoRouteAuthenticatedBoot = false;
  let wasAuthenticatedSession = Boolean(userProfile.isAuthenticated && !userProfile.isGuest);

  gameUI.registerUserRoleReader(() =>
    userProfile?.isAuthenticated && !userProfile?.isGuest ? userProfile.role : 'jugador'
  );
  userProfile.onSessionReplaced = () => {
    if (gameApp.currentRoomId || gameApp.networkHost || gameApp.networkClient) {
      gameApp.teardownNetworkSession();
    }
    gameUI.isPracticeMode = false;
    gameUI.clearModalStack();
    gameUI.navigateTo('GATEKEEPER');
  };

  if (typeof window !== 'undefined') {
    const deepLinkedLegal = parseLegalDocFromLocation(window.location.search, '');
    if (deepLinkedLegal && !gameUI.activeLegalDoc) {
      gameUI.activeLegalDoc = deepLinkedLegal;
    }
  }

  let prevTrackedBallRadius = gameUI.physicsModifiers.ballRadius;
  let prevTrackedPlayerRadius = gameUI.physicsModifiers.playerRadius;

  function syncRecordedModifierRadii(): void {
    const ballRadius = gameUI.physicsModifiers.ballRadius;
    const playerRadius = gameUI.physicsModifiers.playerRadius;
    if (!matchRecorder.isRecording) {
      prevTrackedBallRadius = ballRadius;
      prevTrackedPlayerRadius = playerRadius;
      return;
    }
    if (ballRadius !== prevTrackedBallRadius || playerRadius !== prevTrackedPlayerRadius) {
      prevTrackedBallRadius = ballRadius;
      prevTrackedPlayerRadius = playerRadius;
      matchRecorder.recordModifiers(
        gameUI.physicsModifiers.ballRadius,
        gameUI.physicsModifiers.playerRadius
      );
    }
  }

  $effect(() => {
    void matchRecorder.isRecording;
    void gameUI.physicsModifiers.ballRadius;
    void gameUI.physicsModifiers.playerRadius;
    syncRecordedModifierRadii();
  });

  let lastAuthenticatedUserId: string | null = null;

  $effect(() => {
    const isLoggedAccount = Boolean(userProfile.isAuthenticated && !userProfile.isGuest);
    const nextAccountId = isLoggedAccount ? (userProfile.id ?? null) : null;
    if (lastAuthenticatedUserId !== nextAccountId) {
      chatStore.syncSessionOwner(nextAccountId);
      if (lastAuthenticatedUserId !== null) {
        presenceStore.resetSession();
        clubStore.resetSession();
      }
      lastAuthenticatedUserId = nextAccountId;
    }
    gameApp.signaling.setUserId(nextAccountId, isLoggedAccount ? (userProfile.jwt ?? null) : null);

    if (wasAuthenticatedSession && !isLoggedAccount) {
      didAutoRouteAuthenticatedBoot = true;
      gameApp.handleLogout();
      wasAuthenticatedSession = false;
      return;
    }
    wasAuthenticatedSession = isLoggedAccount;

    // Sincronizar retorno OAuth y entrada automática al Lobby una única vez al arrancar con sesión activa
    if (nativeOAuthBridgeMode !== 'none') {
      return;
    }
    if (typeof window !== 'undefined' && window.location.hash?.includes('access_token=')) {
      void userProfile.handleOAuthRedirect().then(() => {
        try {
          window.sessionStorage?.removeItem('legacyx_ga_auth_mode');
          const postOAuth = window.sessionStorage?.getItem('legacyx_post_oauth_path');
          if (postOAuth === '/delete-account' || postOAuth === '/eliminar-cuenta') {
            window.sessionStorage.removeItem('legacyx_post_oauth_path');
            navigateTo('/delete-account');
            return;
          }
        } catch {
          // Ignore sessionStorage restrictions
        }
        const platform = resolveAnalyticsPlatform();
        trackEvent('gatekeeper_pass', { auth_mode: 'google', platform });
        trackEvent('signup_completed', { auth_mode: 'google', platform });
        const invite = gameUI.extractRoomIdFromLocation();
        if (invite && !gameUI.pendingInviteRoomId) {
          gameUI.pendingInviteRoomId = invite;
        }
      });
    } else if (
      !didAutoRouteAuthenticatedBoot &&
      isLoggedAccount &&
      gameUI.currentScreen === 'GATEKEEPER'
    ) {
      didAutoRouteAuthenticatedBoot = true;
      try {
        if (
          typeof window !== 'undefined' &&
          window.sessionStorage?.getItem('legacyx_ga_auth_mode') === 'google'
        ) {
          window.sessionStorage.removeItem('legacyx_ga_auth_mode');
          const platform = resolveAnalyticsPlatform();
          trackEvent('gatekeeper_pass', { auth_mode: 'google', platform });
          trackEvent('signup_completed', { auth_mode: 'google', platform });
        }
      } catch {
        // Ignore sessionStorage restrictions
      }
      const invite = gameUI.extractRoomIdFromLocation();
      if (invite && !gameUI.pendingInviteRoomId) {
        gameUI.pendingInviteRoomId = invite;
      }
      gameUI.setPlayerNickname(userProfile.username);
      gameUI.navigateTo('LOBBY');
    } else if (gameUI.currentScreen !== 'GATEKEEPER') {
      didAutoRouteAuthenticatedBoot = true;
    }
  });

  $effect(() => {
    if (typeof window === 'undefined') return;
    const syncInviteFromUrl = () => {
      const inviteId = gameUI.extractRoomIdFromLocation();
      if (!inviteId) return;
      gameUI.pendingInviteRoomId = inviteId;
      const isLoggedAccount = Boolean(userProfile.isAuthenticated && !userProfile.isGuest);
      const hasActiveGuestSession = Boolean(
        userProfile.isGuest &&
        gameUI.nickname.trim().length > 0 &&
        gameUI.currentScreen !== 'GATEKEEPER'
      );
      if (isLoggedAccount || hasActiveGuestSession) {
        if (gameApp.currentRoomId && gameApp.currentRoomId !== inviteId) {
          gameApp.leaveCurrentRoom();
        } else if (gameUI.currentScreen === 'IN_GAME' && !gameApp.currentRoomId) {
          gameApp.teardownNetworkSession();
        }
        gameUI.clearModalStack();
        gameUI.navigateTo('LOBBY');
      }
    };
    window.addEventListener('hashchange', syncInviteFromUrl);
    window.addEventListener('popstate', syncInviteFromUrl);
    return () => {
      window.removeEventListener('hashchange', syncInviteFromUrl);
      window.removeEventListener('popstate', syncInviteFromUrl);
    };
  });

  $effect(() => {
    return untrack(() => {
      const cleanup = initMobileRuntime({
        onViewportChange: (w, h) => {
          gameUI.refreshDeviceEnvironment();
          gameUI.setViewportEnvironment(w, h);
        },
        onAppUrlOpen: (rawUrl: string) => {
          const clean = String(rawUrl || '').trim();
          if (!clean) return;
          if (
            clean.toLowerCase().startsWith('com.legacyx.go://auth/callback') ||
            /(?:^|[#?&])(?:access_token|error_description)=/i.test(clean)
          ) {
            void closeInAppBrowser();
            void enterImmersiveMode();
            void userProfile.handleOAuthCallbackUrl(clean).then((ok) => {
              if (ok) {
                const platform = resolveAnalyticsPlatform();
                trackEvent('gatekeeper_pass', { auth_mode: 'google', platform });
                trackEvent('signup_completed', { auth_mode: 'google', platform });
                gameUI.setPlayerNickname(userProfile.username);
                gameUI.navigateTo('LOBBY');
              }
            });
            return;
          }
          const roomMatch =
            /\/room\/([A-Za-z0-9_-]+)/i.exec(clean) || /[#?&]room=([A-Za-z0-9_-]+)/i.exec(clean);
          if (roomMatch?.[1]) {
            gameUI.pendingInviteRoomId = roomMatch[1];
            const isLoggedAccount = Boolean(userProfile.isAuthenticated && !userProfile.isGuest);
            if (isLoggedAccount) {
              gameUI.clearModalStack();
              gameUI.navigateTo('LOBBY');
            }
          }
        },
        onBackButton: () => {
          if (gameUI.isHudEditorOpen) {
            gameUI.isHudEditorOpen = false;
            return true;
          }
          if (gameUI.roomDisconnectNotice !== null) {
            gameUI.clearRoomDisconnectNotice();
            return true;
          }
          if (gameUI.activeModal === 'PASSWORD_PROMPT' || gameUI.isSecondaryOverlayOpen) {
            gameUI.closeOverlay();
            return true;
          }
          if (gameUI.currentScreen === 'IN_GAME') {
            if (gameUI.isRoomPanelOpen) {
              if (gameUI.matchPhase !== 0) {
                gameUI.clearModalStack();
              } else {
                gameUI.leaveRoom();
              }
              return true;
            }
            gameUI.openModal('TEAM_MANAGEMENT');
            return true;
          }
          if (gameUI.currentScreen === 'ROOM_CREATOR') {
            gameUI.navigateTo('LOBBY');
            return true;
          }
          // On root screens (GATEKEEPER / LOBBY), return false so MobileRuntime minimizes the app cleanly.
          return false;
        }
      });

      const enforceNativeImmersive = () => {
        if (isEmbeddedAppRuntime() || isNativeCapacitorRuntime()) {
          void lockLandscapeOrientation();
          void enterImmersiveMode();
        }
      };

      if (gameUI.isMobileLayout || isEmbeddedAppRuntime() || isNativeCapacitorRuntime()) {
        void lockLandscapeOrientation();
        void enterImmersiveMode();
      }

      const onVisibilityRefocus = () => {
        if (document.visibilityState === 'visible') {
          enforceNativeImmersive();
        }
      };
      if (typeof document !== 'undefined') {
        document.addEventListener('visibilitychange', onVisibilityRefocus);
      }
      if (typeof window !== 'undefined') {
        window.addEventListener('focus', enforceNativeImmersive);
      }

      return () => {
        if (typeof document !== 'undefined') {
          document.removeEventListener('visibilitychange', onVisibilityRefocus);
        }
        if (typeof window !== 'undefined') {
          window.removeEventListener('focus', enforceNativeImmersive);
        }
        cleanup();
      };
    });
  });

  $effect(() => {
    const shouldKeepAwake = gameUI.currentScreen === 'IN_GAME' && gameUI.isHost;
    void setHostWakeLock(shouldKeepAwake, 'app-host');
    return () => {
      void setHostWakeLock(false, 'app-host');
    };
  });

  $effect(() => {
    if (gameUI.currentScreen !== 'IN_GAME' || !canvasRef) return;
    // untrack: el montaje del motor solo depende de pantalla y canvas. Sin esto, cualquier
    // cambio en activeModal/stadium re-ejecutaba el efecto y reabría el menú (bug overlays #).
    return untrack(() => mountGame(canvasRef!));
  });

  function mountGame(canvasEl: HTMLCanvasElement): () => void {
    const isHostInitial = gameUI.isHost;
    let engine: EngineInstance | null = null;
    let sharedSimSync: SharedSimSync | null = null;
    let lastGuestSyncStadiumId = '';
    let lastGuestSyncPracticeMode = false;
    let lastGuestSyncScoreLimit = -1;
    let lastGuestSyncTimeLimitMinutes = -1;
    let frozenMatchSnapshot: any = null;
    let goBannerTimer: ReturnType<typeof setTimeout> | null = null;
    let lastObservedGuestRedScore = 0;
    let lastObservedGuestBlueScore = 0;
    let lastRecordedBannerSig = '';
    let renderedStadiumId: string = gameUI.selectedStadiumId || 'mediano';
    let hostStadiumId: string = gameUI.selectedStadiumId || 'mediano';
    let releaseHostLock: (() => void) | null = null;

    if (isHostInitial) {
      engine = new EngineInstance(gameUI.selectedStadiumId || 'mediano');
      testEngine = engine;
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

    let prevSnapshot: GameStateSnapshot = engine ? engine.getState() : ({} as any);
    let currSnapshot: GameStateSnapshot = engine ? engine.getState() : ({} as any);

    if (isHostInitial && gameUI.isPracticeMode) {
      gameUI.fsmPhase = 'PLAYING';
      gameUI.matchPhase = MatchPhase.PLAYING;
      gameUI.previousMatchPhase = MatchPhase.PLAYING;
      gameUI.hasJoinedInitialSync = true;
      gameUI.applyMatchBanner({ kind: 'NONE' });
      gameUI.clearModalStack();
      gameUI.recordTelemetrySample(0, gameUI.fps);
    } else {
      // Inicializar siempre en 0: STOP con el menú de sala abierto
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

    // Sincronizar jugadores del engine con el roster reactivo y sus posiciones tácticas
    function syncEnginePlayers() {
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

    if (isHostInitial && engine) {
      syncEnginePlayers();
    }

    function setAndBroadcastBanner(banner: MatchBannerPayload): void {
      if (goBannerTimer !== null) {
        clearTimeout(goBannerTimer);
        goBannerTimer = null;
      }
      gameUI.applyMatchBanner(banner);
      gameApp.networkHost?.broadcastMatchBanner(banner as unknown as Record<string, unknown>);
    }

    gameUI.onChatAdded = (entry) => {
      if (!matchRecorder.isRecording) return;
      const senderTeam =
        entry.senderTeam === 'red' || entry.team === 'RED'
          ? 'RED'
          : entry.senderTeam === 'blue' || entry.team === 'BLUE'
            ? 'BLUE'
            : entry.senderTeam === 'spectator' || entry.team === 'SPEC'
              ? 'SPECTATOR'
              : undefined;
      const kind =
        entry.isSystem || entry.team === 'SYSTEM' || entry.senderTeam === 'system'
          ? 'system'
          : 'chat';
      matchRecorder.recordChat({
        kind,
        sender: entry.sender || '',
        ...(senderTeam ? { senderTeam } : {}),
        text: entry.text || ''
      });
    };

    gameUI.onBannerApplied = (banner) => {
      if (!matchRecorder.isRecording) {
        lastRecordedBannerSig = '';
        return;
      }
      const sig = JSON.stringify(banner);
      if (sig === lastRecordedBannerSig) return;
      lastRecordedBannerSig = sig;
      matchRecorder.recordBanner(banner);
    };

    function recordCurrentUiOverlay(): void {
      if (!matchRecorder.isRecording) return;
      matchRecorder.recordUiOverlay({
        overlay: gameUI.activeModal ?? 'NONE',
        activeSlide: gameUI.activeSlide ?? 'MENU',
        isPaused: gameUI.matchPhase === MatchPhase.PAUSE || gameUI.fsmPhase === 'PAUSED',
        postMatchStats: (gameUI.lastMatchStats as Record<string, unknown> | null) ?? null
      });
    }

    gameUI.onHudStateChange = (kind, detail) => {
      if (!matchRecorder.isRecording) return;
      if (kind === 'telemetry' && detail) {
        matchRecorder.recordTelemetry(Number(detail.pingMs ?? 0), Number(detail.fps ?? 60));
      } else if (kind === 'score_event' && detail) {
        const ptsText = String(detail.pointsText ?? '0').replace(/[^\d+-]/g, '');
        matchRecorder.recordScoreEvent({
          kind: String(detail.eventType || 'EVENT'),
          points: parseInt(ptsText, 10) || 0,
          label: String(detail.eventType || ''),
          playerName: String(detail.playerName || ''),
          team: detail.team === 'red' || detail.team === 'blue' ? detail.team : 'neutral',
          ...(detail.color ? { color: String(detail.color) } : {})
        });
      } else if (kind === 'ui_overlay') {
        matchRecorder.recordUiOverlay({
          overlay: String(detail?.activeModal ?? gameUI.activeModal ?? 'NONE'),
          activeSlide: String(detail?.activeSlide ?? gameUI.activeSlide ?? 'MENU'),
          isPaused: gameUI.matchPhase === MatchPhase.PAUSE || gameUI.fsmPhase === 'PAUSED',
          postMatchStats: (gameUI.lastMatchStats as Record<string, unknown> | null) ?? null
        });
      } else if (kind === 'kits_updated') {
        syncRecorderMetadata();
      }
    };

    function buildMatchStatsSnapshot(
      winnerOverride?: 'red' | 'blue' | 'draw' | null,
      statsOverride?: any[],
      mvpOverride?: any
    ) {
      const allStats = statsOverride ?? (engine ? engine.getMatchStats() : []);
      const theMVP = mvpOverride ?? (engine ? engine.getMVP() : null);
      const redStats = allStats.filter((s: any) => s.team === 'red');
      const blueStats = allStats.filter((s: any) => s.team === 'blue');
      const engineState = engine ? engine.getState() : null;
      const finalRedScore = engineState ? engineState.redScore : gameUI.redScore;
      const finalBlueScore = engineState ? engineState.blueScore : gameUI.blueScore;
      const finalDuration = engineState ? engineState.matchTimer : 0;
      const matchWinner: 'red' | 'blue' | 'draw' =
        (winnerOverride as 'red' | 'blue' | 'draw') ||
        (finalRedScore > finalBlueScore ? 'red' : finalBlueScore > finalRedScore ? 'blue' : 'draw');
      const redName = gameUI.redCaptainKit?.name || gameUI.redTeamKit?.name || 'Equipo Rojo';
      const blueName = gameUI.blueCaptainKit?.name || gameUI.blueTeamKit?.name || 'Equipo Azul';
      const redAcronym = gameUI.redCaptainKit?.tag || gameUI.redTeamKit?.tag || 'RED';
      const blueAcronym = gameUI.blueCaptainKit?.tag || gameUI.blueTeamKit?.tag || 'BLU';
      const winnerTeamName =
        matchWinner === 'red' ? redName : matchWinner === 'blue' ? blueName : 'Empate';

      return {
        snapshot: {
          redScore: finalRedScore,
          blueScore: finalBlueScore,
          matchDuration: Math.round(finalDuration),
          winner: matchWinner,
          winnerTeamName,
          redTeamName: redName,
          blueTeamName: blueName,
          redAcronym,
          blueAcronym,
          redKit: { ...gameUI.redCaptainKit },
          blueKit: { ...gameUI.blueCaptainKit },
          mvpPlayerId: theMVP?.playerId ?? null,
          mvpName: theMVP?.nickname ?? '',
          mvpScore: theMVP?.points ?? 0,
          players: allStats.map((s: any) => ({ ...s }))
        },
        allStats: allStats.map((s: any) => ({ ...s })),
        theMVP: theMVP ? { ...theMVP } : null,
        redStats: redStats.map((s: any) => ({ ...s })),
        blueStats: blueStats.map((s: any) => ({ ...s }))
      };
    }

    // Conectar callbacks de estado UI
    gameUI.onModifiersChanged = (mods) => {
      applyModifiersToEngine(mods);
      if (sharedSimSync) {
        sharedSimSync.configure(
          gameUI.selectedStadiumId || 'mediano',
          mods,
          Boolean(gameUI.isPracticeMode)
        );
      }
      syncRecordedModifierRadii();
    };

    gameUI.onTriggerShake = (intensity: number, durationMs: number) => {
      if (gameUI.screenShake) {
        rendererInstance?.triggerShake(intensity, durationMs);
      }
      if (!gameUI.isHost && gameUI.isMobileLayout) {
        void (intensity >= 12 ? mobileHaptics.impactHeavy() : mobileHaptics.impactMedium());
      }
    };

    gameUI.onStartMatch = () => {
      frozenMatchSnapshot = null;
      lastObservedGuestRedScore = 0;
      lastObservedGuestBlueScore = 0;
      gameUI.hasCompletedMatch = false;
      gameUI.lastMatchStats = null;
      gameUI.activeSlide = 'MENU';
      gameUI.redTeamStats = [];
      gameUI.blueTeamStats = [];
      gameUI.mvp = null;
      gameUI.activeModal = 'NONE';
      gameUI.clearModalStack();
      playerCardStore.close();
      if (typeof document !== 'undefined') {
        (document.activeElement as HTMLElement)?.blur();
      }
      if (gameUI.isHost && engine) {
        syncEnginePlayers();
        syncEngineMatchLimits(engine);
        engine.resetMatchStats();
        engine.startMatchWithIntro();
        gameApp.startRankedMatchSession();
        if (!gameUI.isPracticeMode && gameUI.roomType !== 'ranked') {
          gameApp.startCasualMatchTokenSession();
        }
        setAndBroadcastBanner({ kind: 'VS', durationMs: 1800 });
        gameUI.handleMatchPhaseTransition(engine.fsm.state);
        gameApp.syncMatchPhase(engine.fsm.state);
        gameApp.networkHost?.broadcastRoomStateSync();
      } else if (!gameUI.isHost && gameApp.networkClient) {
        gameApp.networkClient.sendAdminAction('START_MATCH');
      }
    };

    gameUI.onStopMatch = () => {
      let capturedStatsSnapshot: ReturnType<typeof buildMatchStatsSnapshot> | null = null;
      if (matchRecorder.isRecording) {
        matchRecorder.stop();
      }
      if (gameUI.isHost && engine) {
        const liveStats = engine.getMatchStats();
        const liveState = engine.getState();
        const hasMatchActivity =
          (liveState.redScore ?? 0) > 0 ||
          (liveState.blueScore ?? 0) > 0 ||
          (liveState.matchTimer ?? 0) > 0 ||
          liveStats.some(
            (s: any) =>
              (s.goals || 0) > 0 ||
              (s.assists || 0) > 0 ||
              (s.saves || 0) > 0 ||
              (s.shots || 0) > 0 ||
              (s.passes || 0) > 0 ||
              (s.ownGoals || 0) > 0 ||
              (s.points || 0) !== 0
          );
        if (hasMatchActivity) {
          capturedStatsSnapshot =
            frozenMatchSnapshot ?? buildMatchStatsSnapshot(undefined, liveStats);
        }
        frozenMatchSnapshot = null;
        engine.stopMatch();
        currSnapshot = engine.getState();
        prevSnapshot = currSnapshot;
        soundFX.playWhistle();
        gameApp.networkHost?.broadcastGameFx('whistle');
        setAndBroadcastBanner({ kind: 'NONE' });
        gameApp.syncMatchPhase(0);
        gameApp.networkHost?.broadcastRoomStateSync();
      } else if (!gameUI.isHost && gameApp.networkClient) {
        frozenMatchSnapshot = null;
        gameApp.networkClient.sendAdminAction('STOP_MATCH');
        return;
      }
      frozenMatchSnapshot = null;
      if (capturedStatsSnapshot) {
        gameUI.hasCompletedMatch = true;
        gameUI.activeSlide = 'STATS';
        gameUI.lastMatchStats = capturedStatsSnapshot.snapshot;
        gameUI.mvp = capturedStatsSnapshot.theMVP;
        gameUI.redTeamStats = capturedStatsSnapshot.redStats;
        gameUI.blueTeamStats = capturedStatsSnapshot.blueStats;
        gameApp.networkHost?.broadcastMatchStats(
          capturedStatsSnapshot.snapshot,
          capturedStatsSnapshot.allStats,
          capturedStatsSnapshot.theMVP,
          capturedStatsSnapshot.redStats,
          capturedStatsSnapshot.blueStats
        );
      } else {
        gameUI.hasCompletedMatch = false;
        gameUI.lastMatchStats = null;
        gameUI.activeSlide = 'MENU';
        gameUI.redTeamStats = [];
        gameUI.blueTeamStats = [];
        gameUI.mvp = null;
      }
      gameUI.clearModalStack();
      gameUI.activeModal = 'TEAM_SELECT';
      gameUI.syncUiOverlay();
    };

    gameUI.onTogglePause = () => {
      if (gameUI.isHost && engine) {
        engine.togglePause();
        gameUI.handleMatchPhaseTransition(engine.fsm.state);
        gameApp.syncMatchPhase(engine.fsm.state);
        gameApp.networkHost?.broadcastRoomStateSync();
      } else if (!gameUI.isHost && gameApp.networkClient) {
        gameApp.networkClient.sendAdminAction('TOGGLE_PAUSE');
      }
    };

    function activatePracticeEngine(targetEngine: EngineInstance): void {
      targetEngine.isPracticeMode = true;
      syncEngineMatchLimits(targetEngine);
      syncEnginePlayers();
      const p1Team = targetEngine.playerTeams.get(1);
      if (p1Team !== 'red' && p1Team !== 'blue') {
        targetEngine.setPlayerTeam(1, 'red');
      }
      targetEngine.startMatch(false);
      targetEngine.fsm.startPlaying();
      currSnapshot = targetEngine.getState();
      prevSnapshot = currSnapshot;
      gameUI.applyMatchBanner({ kind: 'NONE' });
      gameUI.hasJoinedInitialSync = true;
      gameUI.fsmPhase = 'PLAYING';
      gameUI.matchPhase = MatchPhase.PLAYING;
      gameUI.previousMatchPhase = MatchPhase.PLAYING;
      gameUI.clearModalStack();
      gameUI.recordTelemetrySample(0, gameUI.fps);
    }

    gameUI.onStartPracticeMode = () => {
      engineTutorialController.stop();
      gameApp.setupPracticeMode();
      sharedSimSync?.reset();
      sharedSimSync = null;
      lastGuestSyncStadiumId = '';
      lastGuestSyncPracticeMode = false;
      lastGuestSyncScoreLimit = -1;
      lastGuestSyncTimeLimitMinutes = -1;
      lastRecordedBannerSig = '';
      if (!engine) {
        engine = new EngineInstance('mediano');
        testEngine = engine;
        engine.applyModifiers(gameUI.physicsModifiers);
        wireHostEngineEvents(engine);
      }
      gameApp.attachHostEngine(engine);
      const stadiumId = gameUI.selectedStadiumId || 'mediano';
      engine.isPracticeMode = true;
      engine.loadStadium(stadiumId);
      hostStadiumId = stadiumId;
      renderedStadiumId = stadiumId;
      rendererInstance?.setStadium(createStadium(stadiumId));
      activatePracticeEngine(engine);
    };

    gameUI.onStartTutorialMode = () => {
      engineTutorialController.stop();
      gameApp.setupPracticeMode();
      sharedSimSync?.reset();
      sharedSimSync = null;
      lastGuestSyncStadiumId = '';
      lastGuestSyncPracticeMode = false;
      lastGuestSyncScoreLimit = -1;
      lastGuestSyncTimeLimitMinutes = -1;
      lastRecordedBannerSig = '';
      if (!engine) {
        engine = new EngineInstance('mediano');
        testEngine = engine;
        engine.applyModifiers(gameUI.physicsModifiers);
        wireHostEngineEvents(engine);
      }
      gameApp.attachHostEngine(engine);
      engine.isPracticeMode = true;
      engine.loadStadium('mediano');
      hostStadiumId = 'mediano';
      renderedStadiumId = 'mediano';
      rendererInstance?.setStadium(createStadium('mediano'));
      activatePracticeEngine(engine);
      if (rendererInstance) {
        engineTutorialController.start(engine, rendererInstance, gameUI.localPlayerId);
      }
    };

    gameUI.onTeamChanged = (playerId: number, team: 'red' | 'blue' | 'spectator') => {
      if (gameUI.isHost && engine) {
        engine.setPlayerTeam(playerId, team);
        if (gameUI.matchPhase === 0) {
          engine.resetPositions();
        }
        gameApp.networkHost?.setPlayerTeam(playerId, team);
      } else if (!gameUI.isHost && gameApp.networkClient) {
        gameApp.networkClient.requestTeamChange(team, playerId);
      }
    };

    gameUI.onStadiumChanged = (stadiumId: string) => {
      if (rendererInstance && renderedStadiumId !== stadiumId) {
        const nextStadium = createStadium(stadiumId);
        if (nextStadium.id !== rendererInstance.stadium.id) {
          rendererInstance.setStadium(nextStadium);
        }
        renderedStadiumId = stadiumId;
      }
      if (sharedSimSync) {
        const isPractice = Boolean(gameUI.isPracticeMode);
        sharedSimSync.configure(stadiumId, gameUI.physicsModifiers, isPractice);
        syncEngineMatchLimits(sharedSimSync.simWorld);
        syncEngineMatchLimits(sharedSimSync.extrapWorld);
        lastGuestSyncStadiumId = stadiumId;
        lastGuestSyncPracticeMode = isPractice;
        lastGuestSyncScoreLimit = Number(gameUI.scoreLimit ?? 0);
        lastGuestSyncTimeLimitMinutes = Number(gameUI.timeLimitMinutes ?? 0);
      }
      if (gameUI.isHost && engine) {
        if (hostStadiumId !== stadiumId) {
          hostStadiumId = stadiumId;
          engine.loadStadium(stadiumId);
        }
        gameApp.updateRoomConfig({ stadiumId });
      } else if (!gameUI.isHost && gameApp.networkClient && gameUI.isAdmin) {
        gameApp.networkClient.sendAdminAction('SET_RULES', { stadiumId });
      }
    };

    gameUI.onChatSent = (text: string) => {
      const canEmote =
        Boolean(userProfile.isAuthenticated && !userProfile.isGuest) &&
        (gameUI.myTeam === 'red' || gameUI.myTeam === 'blue') &&
        gameUI.settings.showPitchEmotes !== false;
      const emoteEmoji = canEmote ? gameUI.matchEmoteTrigger(text) : null;
      if (emoteEmoji) {
        const pid = gameUI.localPlayerId || (gameUI.isHost ? 1 : 0);
        if (pid > 0) {
          gameApp.markLocalEmoteDispatched(pid, emoteEmoji);
          gameUI.triggerPlayerEmote(pid, emoteEmoji);
          if (!gameUI.isPracticeMode && (gameApp.networkHost || gameApp.networkClient)) {
            if (gameUI.isHost) {
              gameApp.networkHost?.sendEmote(pid, emoteEmoji);
            } else {
              gameApp.networkClient?.sendEmote(emoteEmoji);
            }
          }
        }
        return;
      }

      if (gameUI.isPracticeMode || (!gameApp.networkHost && !gameApp.networkClient)) {
        const msgId = `local-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
        gameUI.addChatMessage({
          id: msgId,
          team: gameUI.myTeam === 'red' ? 'RED' : gameUI.myTeam === 'blue' ? 'BLUE' : 'SPEC',
          sender: gameUI.nickname,
          senderTeam: gameUI.myTeam,
          text
        });
      } else if (gameUI.isHost) {
        gameApp.networkHost?.sendChat(gameUI.nickname, text, gameUI.myTeam);
      } else {
        gameApp.networkClient?.sendChat(text);
      }
    };

    gameUI.onPlayerEmote = (playerId: number, emoji: string) => {
      if (gameUI.settings.showPitchEmotes !== false) {
        triggerPitchEmote(playerId, emoji);
      }
      if (matchRecorder.isRecording) {
        matchRecorder.recordEmote(playerId, emoji, 2200);
      }
    };

    function dispatchScoreEvent(ev: any): void {
      if (!ev) return;
      const localId = gameUI.localPlayerId || gameApp.networkClient?.localPlayerId || 0;
      const pId = String(ev.playerId ?? '');
      if (!localId || !pId || pId !== String(localId)) return;

      const { filterCat, eventType, pointsText } = classifyScoreEvent(ev);
      if (!isFloatingScoreCategoryEnabled(gameUI.settings, filterCat)) return;

      const player = gameUI.rosterPlayers.find((p) => String(p.id) === pId || p.peerId === pId);
      const team =
        player?.team === 'red' || player?.team === 'blue'
          ? player.team
          : ev.team === 'red' || ev.team === 'blue'
            ? ev.team
            : 'neutral';

      gameUI.pushScoreEvent({
        playerName: '',
        eventType,
        pointsText,
        color: String(
          ev.color || (team === 'red' ? '#ff0055' : team === 'blue' ? '#00e5ff' : '#ffd700')
        ),
        team
      });
    }

    // Recepción de eventos de puntos deslizantes para clientes No-Host (paridad 100% con Host)
    gameApp.onScoreEventReceived = (ev: Record<string, unknown>) => {
      dispatchScoreEvent(ev);
    };

    gameApp.onGoalExplosionReceived = (gx, gy, expId, phys, scorerId) => {
      const isReplayEcho = gameUI.matchPhase === MatchPhase.GOAL_REPLAY;
      if (!isReplayEcho) {
        sharedSimSync?.simWorld?.triggerGoalExplosion(gx, gy, phys, expId, scorerId);
        musicPlayer.duckForGoal(2200);
        matchRecorder.recordGoalExplosion({
          x: gx,
          y: gy,
          skinId: expId || 'explosion_cyber_wave',
          scorerPlayerId: scorerId ?? null
        });
      }
      rendererInstance?.triggerGoalExplosion(gx, gy, expId, scorerId, gameUI.localPlayerId);
      soundFX.playGoalExplosion(expId);
    };

    // Conectar eventos del motor al sintetizador procedural Web Audio API, Screen Shake y Red P2P
    function wireHostEngineEvents(hostEngine: EngineInstance): void {
      hostEngine.on('score_event', (ev: any) => {
        if (!ev) return;
        dispatchScoreEvent(ev);
        gameApp.networkHost?.broadcastScoreEvent(ev);
        if (ev.type === 'SAVE' || ev.kind === 'SAVE' || ev.category === 'SAVE') {
          soundFX.playCrowdGasp();
          gameApp.networkHost?.broadcastGameFx('save_gasp');
        }
      });

      hostEngine.on('goal', (payload: any) => {
        soundFX.playGoalCelebration();
        const expId = String(payload?.goalExplosionId || 'explosion_cyber_wave');
        const phys =
          payload?.goalExplosionPhysics === 'black_hole' ||
          payload?.goalExplosionPhysics === 'seismic_pulse'
            ? payload.goalExplosionPhysics
            : 'radial_push';
        const gx = Number(payload?.goalX ?? hostEngine.ball.pos.x ?? 0);
        const gy = Number(payload?.goalY ?? hostEngine.ball.pos.y ?? 0);
        const scorerForFx =
          typeof payload?.scorerPlayerId === 'number'
            ? payload.scorerPlayerId
            : typeof hostEngine.lastGoalScorerId === 'number'
              ? hostEngine.lastGoalScorerId
              : null;
        rendererInstance?.triggerGoalExplosion(gx, gy, expId, scorerForFx, gameUI.localPlayerId);
        soundFX.playGoalExplosion(expId);
        musicPlayer.duckForGoal(2200);
        if (gameUI.screenShake) {
          rendererInstance?.triggerShake(15, 500);
        }
        if (gameUI.isMobileLayout) {
          void mobileHaptics.impactHeavy();
        }
        gameApp.networkHost?.broadcastGameFx('goal');
        gameApp.networkHost?.broadcastGoalExplosion({
          goalX: gx,
          goalY: gy,
          explosionId: expId,
          physicsType: phys,
          scorerPlayerId: scorerForFx,
          isOwnGoal: Boolean(payload?.isOwnGoal)
        });

        if (typeof payload?.redScore === 'number') gameUI.redScore = payload.redScore;
        if (typeof payload?.blueScore === 'number') gameUI.blueScore = payload.blueScore;
        const scorerId =
          typeof payload?.scorerId === 'number'
            ? payload.scorerId
            : typeof hostEngine.lastGoalScorerId === 'number'
              ? hostEngine.lastGoalScorerId
              : null;
        gameUI.activeGoalScorerId = scorerId;

        matchRecorder.recordGoal({
          scoringTeam: payload?.scoringTeam === 'blue' ? 'blue' : 'red',
          scorerName: payload?.scorerName ?? null,
          redScore: payload?.redScore ?? gameUI.redScore,
          blueScore: payload?.blueScore ?? gameUI.blueScore
        });
        matchRecorder.recordGoalExplosion({
          x: gx,
          y: gy,
          skinId: expId,
          scorerPlayerId: scorerForFx,
          team: payload?.scoringTeam === 'blue' ? 'blue' : 'red'
        });

        const scorerRosterMeta =
          scorerId !== null ? gameUI.rosterPlayers.find((rp) => rp.id === scorerId) : undefined;

        // Si el gol no concluyó el partido (fase 3: GOAL) y no estamos en tutorial, desplegar Banner de Gol (3.0s)
        if (hostEngine.fsm.state === MatchPhase.GOAL && !gameUI.isTutorialMode) {
          setAndBroadcastBanner({
            kind: 'GOAL',
            scoringTeam: payload?.scoringTeam ?? 'red',
            scorerName: payload?.scorerName ?? null,
            assisterName: payload?.assisterName ?? null,
            isOwnGoal: Boolean(payload?.isOwnGoal),
            redScore: payload?.redScore ?? gameUI.redScore,
            blueScore: payload?.blueScore ?? gameUI.blueScore,
            ...(typeof payload?.speedKmh === 'number' ? { speedKmh: payload.speedKmh } : {}),
            isPower: Boolean(payload?.isPower),
            isCurve: Boolean(payload?.isCurve),
            ...(scorerRosterMeta
              ? {
                  scorerAvatarUrl: scorerRosterMeta.isGuest
                    ? null
                    : (scorerRosterMeta.avatarUrl ?? null),
                  scorerAvatarPresetId: scorerRosterMeta.avatarPresetId ?? 'preset_cyber_01',
                  scorerFrameId: scorerRosterMeta.isGuest
                    ? 'frame_default'
                    : (scorerRosterMeta.frameId ?? 'frame_default'),
                  scorerTagId: scorerRosterMeta.isGuest ? null : (scorerRosterMeta.tagId ?? null),
                  scorerLevel: scorerRosterMeta.level ?? 1,
                  scorerPrestige: scorerRosterMeta.prestige ?? 0,
                  scorerAvatar: scorerRosterMeta.avatar,
                  scorerIsGuest: scorerRosterMeta.isGuest
                }
              : {})
          });
        }
      });

      hostEngine.on(
        'victory_celebration',
        ({ winner, redScore, blueScore, stats, mvp, lastGoal }: any) => {
          // Congelar inmediatamente el snapshot inmutable de estadísticas al inicio de los 5.0s
          frozenMatchSnapshot = buildMatchStatsSnapshot(winner, stats, mvp);
          gameUI.lastMatchStats = frozenMatchSnapshot.snapshot;
          gameUI.mvp = frozenMatchSnapshot.theMVP;
          gameUI.redTeamStats = frozenMatchSnapshot.redStats;
          gameUI.blueTeamStats = frozenMatchSnapshot.blueStats;
          if (typeof redScore === 'number') gameUI.redScore = redScore;
          if (typeof blueScore === 'number') gameUI.blueScore = blueScore;

          setAndBroadcastBanner({
            kind: 'VICTORY',
            winner: winner ?? 'draw',
            redScore: redScore ?? gameUI.redScore,
            blueScore: blueScore ?? gameUI.blueScore,
            scorerName: lastGoal?.scorerName ?? null,
            assisterName: lastGoal?.assisterName ?? null,
            isOwnGoal: Boolean(lastGoal?.isOwnGoal),
            ...(typeof lastGoal?.speedKmh === 'number' ? { speedKmh: lastGoal.speedKmh } : {}),
            isPower: Boolean(lastGoal?.isPower),
            isCurve: Boolean(lastGoal?.isCurve)
          });
          gameUI.handleMatchPhaseTransition(MatchPhase.CELEBRATION);
          gameApp.syncMatchPhase(MatchPhase.CELEBRATION);
        }
      );

      hostEngine.on('post_hit', () => {
        soundFX.playPostHit();
        if (gameUI.screenShake) {
          rendererInstance?.triggerShake(7, 220);
        }
        if (gameUI.isMobileLayout) {
          void mobileHaptics.impactMedium();
        }
        gameApp.networkHost?.broadcastGameFx('post');
      });

      hostEngine.on('wall_hit', () => {
        soundFX.playBounce();
        gameApp.networkHost?.broadcastGameFx('wall');
      });

      hostEngine.on('kick', (payload: any) => {
        const isPower = Boolean(payload?.isPowerShot);
        const strength = payload?.strength ?? (isPower ? 1.8 : 1.0);
        soundFX.playKick(strength);
        if (payload?.isCurve) {
          soundFX.playMagnusSwirl();
          gameApp.networkHost?.broadcastGameFx('magnus');
        }
        if (gameUI.isMobileLayout) {
          void (isPower ? mobileHaptics.impactMedium() : mobileHaptics.impactLight());
        }
        gameApp.networkHost?.broadcastGameFx(isPower ? 'power_shot' : 'kick', strength);
      });

      hostEngine.on(
        'countdown_tick',
        ({ count, isResume }: { count: number; isResume: boolean }) => {
          soundFX.playCountdown(count === 0);
          gameApp.networkHost?.broadcastGameFx('countdown_tick', undefined, count);
          if (count > 0) {
            setAndBroadcastBanner({
              kind: 'COUNTDOWN',
              count,
              label: String(count),
              isResume
            });
          } else {
            setAndBroadcastBanner({
              kind: 'COUNTDOWN',
              count: 0,
              label: '¡JUEGUEN!',
              isResume
            });
            goBannerTimer = setTimeout(() => {
              goBannerTimer = null;
              if (gameUI.activeBanner.kind === 'COUNTDOWN' && gameUI.activeBanner.count === 0) {
                setAndBroadcastBanner({ kind: 'NONE' });
              }
            }, 650);
          }
        }
      );

      hostEngine.on('whistle', () => {
        soundFX.playWhistle();
        gameApp.networkHost?.broadcastGameFx('whistle');
      });

      hostEngine.on(
        'state_change',
        ({ newState, prevState }: { newState: MatchPhase; prevState: MatchPhase }) => {
          gameUI.handleMatchPhaseTransition(newState);
          gameApp.syncMatchPhase(newState);

          if (newState === MatchPhase.PAUSE) {
            setAndBroadcastBanner({ kind: 'PAUSED' });
          } else if (newState === MatchPhase.GOAL_REPLAY) {
            setAndBroadcastBanner({ kind: 'NONE' });
          } else if (
            newState === MatchPhase.KICKOFF &&
            (prevState === MatchPhase.GOAL || prevState === MatchPhase.GOAL_REPLAY)
          ) {
            soundFX.playWhistle();
            gameApp.networkHost?.broadcastGameFx('whistle');
            setAndBroadcastBanner({ kind: 'NONE' });
          } else if (newState === MatchPhase.STOP) {
            setAndBroadcastBanner({ kind: 'NONE' });
          }
        }
      );

      hostEngine.on('goal_replay_explosion', (payload: any) => {
        if (!payload) return;
        const expId = String(payload.goalExplosionId || 'explosion_cyber_wave');
        const phys =
          payload.goalExplosionPhysics === 'black_hole' ||
          payload.goalExplosionPhysics === 'seismic_pulse'
            ? payload.goalExplosionPhysics
            : 'radial_push';
        const gx = Number(payload.goalX ?? 0);
        const gy = Number(payload.goalY ?? 0);
        const scorerForFx = typeof payload.scorerId === 'number' ? payload.scorerId : null;
        rendererInstance?.triggerGoalExplosion(gx, gy, expId, scorerForFx, gameUI.localPlayerId);
        soundFX.playGoalExplosion(expId);
        gameApp.networkHost?.broadcastGoalExplosion({
          goalX: gx,
          goalY: gy,
          explosionId: expId,
          physicsType: phys,
          scorerPlayerId: scorerForFx,
          isOwnGoal: Boolean(payload.isOwnGoal)
        });
      });

      hostEngine.on('match_end', ({ winner, stats, mvp }: any) => {
        soundFX.playWhistle('fulltime');
        gameApp.networkHost?.broadcastGameFx('fulltime');
        setAndBroadcastBanner({ kind: 'NONE' });

        if (matchRecorder.isRecording) {
          matchRecorder.stop();
        }

        const frozen = frozenMatchSnapshot ?? buildMatchStatsSnapshot(winner, stats, mvp);
        frozenMatchSnapshot = null;

        gameApp.reportRankedMatchIfEligible({
          stadiumId: gameUI.selectedStadiumId || 'mediano',
          durationSeconds: Math.max(1, Number(frozen.snapshot.matchDuration || 1)),
          redScore: frozen.snapshot.redScore,
          blueScore: frozen.snapshot.blueScore,
          winner: frozen.snapshot.winner,
          stats: frozen.allStats,
          mvpPlayerId: frozen.theMVP?.playerId ?? null
        });
        gameApp.reportCasualProgressionIfEligible({
          durationSeconds: Math.max(1, Number(frozen.snapshot.matchDuration || 1)),
          winner: frozen.snapshot.winner,
          stats: frozen.allStats,
          mvpPlayerId: frozen.theMVP?.playerId ?? null
        });

        gameUI.hasCompletedMatch = true;
        gameUI.activeSlide = 'STATS';
        gameUI.fsmPhase = 'STOPPED';
        gameUI.matchPhase = 0;
        gameUI.previousMatchPhase = 0;
        hostEngine.stopMatch();
        currSnapshot = hostEngine.getState();
        prevSnapshot = currSnapshot;

        gameUI.lastMatchStats = frozen.snapshot;
        gameUI.mvp = frozen.theMVP;
        gameUI.redTeamStats = frozen.redStats;
        gameUI.blueTeamStats = frozen.blueStats;

        gameApp.syncMatchPhase(0);
        gameApp.networkHost?.broadcastMatchStats(
          frozen.snapshot,
          frozen.allStats,
          frozen.theMVP,
          frozen.redStats,
          frozen.blueStats
        );

        if (!gameUI.isSecondaryOverlayOpen) {
          gameUI.clearModalStack();
          gameUI.activeModal = 'TEAM_SELECT';
          gameUI.syncUiOverlay();
        }
      });
    }

    if (engine) {
      wireHostEngineEvents(engine);
      if (gameUI.isPracticeMode) {
        activatePracticeEngine(engine);
      }
    }

    // 2. Inicializar GameRenderer desacoplado
    const renderer = new GameRenderer(canvasEl, {
      stadium: engine?.stadium || createStadium(gameUI.selectedStadiumId || 'mediano'),
      playerInfos: new Map()
    });
    rendererInstance = renderer;
    renderer.isMobileLayout = gameUI.isMobileLayout;
    mobileTouchController.setMinimapRenderer(renderer.minimapRenderer);
    renderer.setTeamKits(gameUI.redCaptainKit, gameUI.blueCaptainKit);
    if (gameUI.isTutorialMode && engine) {
      engineTutorialController.start(engine, renderer, gameUI.localPlayerId);
    }

    let measuredChatWidth = 0;
    let measuredChatHeight = gameUI.chatHeight;
    let observedChatEl: Element | null = null;
    let chatResizeObserver: ResizeObserver | null = null;
    const mobileExclusionJoystick = { x: 0, y: 0, width: 0, height: 0, occludesDisc: false };
    const mobileExclusionKick = { x: 0, y: 0, width: 0, height: 0, occludesDisc: false };
    const mobileExclusionDash = { x: 0, y: 0, width: 0, height: 0, occludesDisc: false };
    const mobileExclusionTurbo = { x: 0, y: 0, width: 0, height: 0, occludesDisc: false };
    const mobileExclusionChat = { x: 0, y: 0, width: 0, height: 0, occludesDisc: false };
    const mobileExclusionList = [
      mobileExclusionJoystick,
      mobileExclusionKick,
      mobileExclusionDash,
      mobileExclusionTurbo,
      mobileExclusionChat
    ];

    function updateExclusionRect(
      selector: string,
      out: { x: number; y: number; width: number; height: number; occludesDisc?: boolean },
      cLeft: number,
      cTop: number
    ): void {
      const el = document.querySelector(selector);
      if (!el) {
        out.width = 0;
        out.height = 0;
        return;
      }
      const r = el.getBoundingClientRect();
      if (r.width <= 0 || r.height <= 0) {
        out.width = 0;
        out.height = 0;
        return;
      }
      out.x = Math.round(r.left - cLeft);
      out.y = Math.round(r.top - cTop);
      out.width = Math.round(r.width);
      out.height = Math.round(r.height);
    }

    function syncMobileExclusionZones(): void {
      if (!gameUI.isMobileLayout || typeof document === 'undefined') {
        for (let i = 0; i < mobileExclusionList.length; i++) {
          mobileExclusionList[i]!.width = 0;
          mobileExclusionList[i]!.height = 0;
        }
        renderer.mobileExclusionZones = [];
        return;
      }
      const canvasRect = canvasEl.getBoundingClientRect();
      const cLeft = canvasRect.left || 0;
      const cTop = canvasRect.top || 0;
      updateExclusionRect('.joystick-base', mobileExclusionJoystick, cLeft, cTop);
      updateExclusionRect('.node-kick-cluster', mobileExclusionKick, cLeft, cTop);
      updateExclusionRect('.node-dash', mobileExclusionDash, cLeft, cTop);
      updateExclusionRect('.node-turbo', mobileExclusionTurbo, cLeft, cTop);
      updateExclusionRect(
        '.hud-chat-container.mobile-chat-expanded',
        mobileExclusionChat,
        cLeft,
        cTop
      );
      renderer.mobileExclusionZones = mobileExclusionList;
    }

    function syncChatBounds(): void {
      if (typeof document !== 'undefined') {
        const chatEl = document.querySelector('.hud-chat-container');
        if (chatEl) {
          const rect = chatEl.getBoundingClientRect();
          if (rect.width > 0) measuredChatWidth = Math.round(rect.width);
          if (rect.height > 0) measuredChatHeight = Math.round(rect.height);
          if (chatEl !== observedChatEl && typeof ResizeObserver !== 'undefined') {
            chatResizeObserver?.disconnect();
            observedChatEl = chatEl;
            chatResizeObserver = new ResizeObserver((entries) => {
              const entry = entries[0];
              if (!entry) return;
              const { width, height } = entry.contentRect;
              if (width > 0) measuredChatWidth = Math.round(width);
              if (height > 0) measuredChatHeight = Math.round(height);
              renderer.setChatBounds(
                measuredChatWidth,
                Math.max(measuredChatHeight, gameUI.chatHeight)
              );
            });
            chatResizeObserver.observe(chatEl);
          }
        }
      }
      renderer.setChatBounds(measuredChatWidth, Math.max(measuredChatHeight, gameUI.chatHeight));
      syncMobileExclusionZones();
    }

    const handleResize = () => {
      if (canvasRef) {
        renderer.resize(window.innerWidth, window.innerHeight);
      }
      syncChatBounds();
    };
    window.addEventListener('resize', handleResize);
    handleResize();

    // 3. Captura y enrutamiento de inputs (Teclado + Clicks de Ratón + Puntero 360°)
    const keyState = new Map<string, boolean>();
    let dashTriggered = false;
    let mouseClientX = window.innerWidth / 2;
    let mouseClientY = window.innerHeight / 2;
    let hasMousePosition = false;

    const onPointerDown = () => {
      soundFX.ensureContext();
    };

    const onCanvasContextMenu = (e: MouseEvent) => {
      e.preventDefault();
    };

    const onMouseMove = (e: MouseEvent) => {
      mouseClientX = e.clientX;
      mouseClientY = e.clientY;
      hasMousePosition = true;
    };

    function getLocalPlayerWorldPos(): { x: number; y: number } | null {
      const localId = gameUI.localPlayerId;
      if (localId <= 0) return null;
      if (gameUI.isHost && engine) {
        const p = engine.players.get(localId);
        if (p) return { x: p.pos.x, y: p.pos.y };
      } else {
        const simDisc = sharedSimSync?.simWorld.players.get(localId);
        if (simDisc) return { x: simDisc.pos.x, y: simDisc.pos.y };
        const snapDisc = currSnapshot?.discs?.find((d) => d.id === localId);
        if (snapDisc) return { x: snapDisc.x, y: snapDisc.y };
      }
      return null;
    }

    const prevGamepadButtons = new Set<string>();
    const scratchPadPrev = new Set<string>();
    const EMPTY_GAMEPAD_RESULT = {
      connected: false,
      hasActivity: false,
      mask: 0,
      stickActive: false,
      aimAngle: null as number | null,
      aimThrottle: 0,
      dashRisingEdge: false,
      menuRisingEdge: false,
      pauseRisingEdge: false,
      focusBall: false
    };
    const scratchLocalInput: PlayerInput = {
      inputMask: 0,
      aimAngle: null,
      aimThrottle: 0
    };

    function hasConnectedGamepadFast(): boolean {
      if (typeof navigator === 'undefined' || typeof navigator.getGamepads !== 'function')
        return false;
      try {
        return Boolean(findActiveGamepad(navigator.getGamepads(), gameUI.settings.gamepadDeadzone));
      } catch {
        return false;
      }
    }

    function computeLocalPlayerInput(consumeDash: boolean): PlayerInput {
      let mask = 0;
      const isInputActive =
        gameUI.currentScreen === 'IN_GAME' &&
        gameUI.activeModal === 'NONE' &&
        !gameUI.isHudEditorOpen;
      const activeEl = document.activeElement;
      const isTyping =
        activeEl && (activeEl.tagName === 'INPUT' || activeEl.tagName === 'TEXTAREA');

      let padRes = EMPTY_GAMEPAD_RESULT;
      if (hasConnectedGamepadFast()) {
        let padPrev = prevGamepadButtons;
        if (!consumeDash) {
          scratchPadPrev.clear();
          prevGamepadButtons.forEach((b) => scratchPadPrev.add(b));
          padPrev = scratchPadPrev;
        }
        padRes = pollGamepadInput(
          gameUI.settings.gamepadBinds,
          gameUI.settings.gamepadDeadzone,
          padPrev
        );
      } else if (prevGamepadButtons.size > 0) {
        prevGamepadButtons.clear();
      }
      if (gameUI.isGamepadActive !== padRes.connected) {
        gameUI.isGamepadActive = padRes.connected;
      }
      if (!padRes.connected) {
        if (gameUI.touchControlsHiddenByGamepad) {
          gameUI.touchControlsHiddenByGamepad = false;
        }
        if (gameUI.touchRestoreOverride) {
          gameUI.touchRestoreOverride = false;
        }
      } else if (padRes.hasActivity) {
        gameUI.touchControlsHiddenByGamepad = true;
        gameUI.touchRestoreOverride = false;
      }

      if (
        consumeDash &&
        !isTyping &&
        gameUI.currentScreen === 'IN_GAME' &&
        !gameUI.isHudEditorOpen
      ) {
        if (padRes.menuRisingEdge) {
          const m = gameUI.activeModal as string;
          if (m === 'NONE') {
            soundFX.playUIClick();
            gameUI.openOverlay('TEAM_MANAGEMENT');
          } else if (m === 'TEAM_MANAGEMENT' || m === 'teamSelect' || m === 'TEAM_SELECT') {
            soundFX.playUIClick();
            gameUI.closeOverlay();
          }
        } else if (padRes.pauseRisingEdge && isInputActive) {
          soundFX.playUIClick();
          gameUI.onTogglePause?.();
        }
      }

      if (!isInputActive || isTyping) {
        keyState.clear();
        dashTriggered = false;
        gameUI.isFocusingBall = false;
        renderer.focusBallOnly = false;
        if (mobileTouchController.hasActiveInput() || mobileTouchController.isEmoteMenuOpen) {
          mobileTouchController.resetAll();
        }
        scratchLocalInput.inputMask =
          isTyping && chatStore.activeInGameChannel === 'room' ? INPUT_FLAG_TYPING : 0;
        scratchLocalInput.aimAngle = null;
        scratchLocalInput.aimThrottle = 0;
        return scratchLocalInput;
      }

      const currentPhase =
        gameUI.isHost && engine ? engine.fsm.state : (currSnapshot?.phase ?? gameUI.matchPhase);
      if (currentPhase === MatchPhase.GOAL_REPLAY) {
        // Mantener teclas/joystick activos para evitar bloqueo del non-host en la transición al KICKOFF
        dashTriggered = false;
        gameUI.isFocusingBall = false;
        renderer.focusBallOnly = false;
        scratchLocalInput.inputMask = 0;
        scratchLocalInput.aimAngle = null;
        scratchLocalInput.aimThrottle = 0;
        return scratchLocalInput;
      }

      const focusHeld =
        gameUI.keybinds.focusBall.some((k) => keyState.get(k)) ||
        padRes.focusBall ||
        (gameUI.isMobileLayout && mobileTouchController.isHoldingMinimap);
      gameUI.isFocusingBall = focusHeld;
      renderer.focusBallOnly = focusHeld;

      if (gameUI.keybinds.kick.some((k) => keyState.get(k))) mask |= INPUT_FLAG_KICK;
      if (gameUI.keybinds.turbo.some((k) => keyState.get(k))) mask |= INPUT_FLAG_TURBO;

      if (dashTriggered || (consumeDash && padRes.dashRisingEdge)) {
        mask |= INPUT_FLAG_DASH;
        if (consumeDash) {
          dashTriggered = false;
        }
      }

      if (gameUI.keybinds.curveLeft.some((k) => keyState.get(k))) {
        mask |= INPUT_FLAG_MAGNUS_LEFT;
      }
      if (gameUI.keybinds.curveRight.some((k) => keyState.get(k))) {
        mask |= INPUT_FLAG_MAGNUS_RIGHT;
      }

      // Combinar botones y cruceta del mando Plug & Play de forma simultánea
      mask |= padRes.mask & ~INPUT_FLAG_MOUSE_AIM;

      if (gameUI.isMobileLayout) {
        const touchPkt = mobileTouchController.sampleInput(consumeDash);
        mask |= touchPkt.inputMask ?? 0;
        if (touchPkt.aimAngle !== null && (touchPkt.aimThrottle ?? 0) > 0) {
          scratchLocalInput.inputMask = mask;
          scratchLocalInput.aimAngle = touchPkt.aimAngle;
          scratchLocalInput.aimThrottle = touchPkt.aimThrottle ?? 0;
          return scratchLocalInput;
        }
      }

      if (padRes.stickActive && padRes.aimAngle !== null) {
        scratchLocalInput.inputMask = mask | INPUT_FLAG_MOUSE_AIM;
        scratchLocalInput.aimAngle = padRes.aimAngle;
        scratchLocalInput.aimThrottle = padRes.aimThrottle;
        return scratchLocalInput;
      }

      if (!gameUI.isMobileLayout && gameUI.settings.movementMode === 'mouse') {
        const localPos = getLocalPlayerWorldPos();
        if (hasMousePosition && localPos) {
          const mouseWorld = renderer.clientToWorld(mouseClientX, mouseClientY);
          const vec = computeMouseMovementVector(
            localPos.x,
            localPos.y,
            mouseWorld.x,
            mouseWorld.y
          );
          if (vec.active) {
            mask |= INPUT_FLAG_MOUSE_AIM | INPUT_FLAG_MOUSE_ACTIVE;
            scratchLocalInput.inputMask = mask;
            scratchLocalInput.aimAngle = vec.angle;
            scratchLocalInput.aimThrottle = vec.throttle;
            return scratchLocalInput;
          }
        }
        scratchLocalInput.inputMask = mask;
        scratchLocalInput.aimAngle = null;
        scratchLocalInput.aimThrottle = 0;
        return scratchLocalInput;
      }

      if (gameUI.keybinds.up.some((k) => keyState.get(k))) mask |= INPUT_FLAG_UP;
      if (gameUI.keybinds.down.some((k) => keyState.get(k))) mask |= INPUT_FLAG_DOWN;
      if (gameUI.keybinds.left.some((k) => keyState.get(k))) mask |= INPUT_FLAG_LEFT;
      if (gameUI.keybinds.right.some((k) => keyState.get(k))) mask |= INPUT_FLAG_RIGHT;

      scratchLocalInput.inputMask = mask;
      scratchLocalInput.aimAngle = null;
      scratchLocalInput.aimThrottle = 0;
      return scratchLocalInput;
    }

    /** Despacho inmediato en cada cambio de tecla/ratón sin esperar al siguiente tick de 60 Hz. */
    function dispatchImmediateInputChange(criticalFlag: number = 0): void {
      if (gameUI.isHost || !gameApp.networkClient) return;
      if (
        gameUI.currentScreen !== 'IN_GAME' ||
        gameUI.activeModal !== 'NONE' ||
        gameUI.isHudEditorOpen
      )
        return;
      const phase = sharedSimSync
        ? sharedSimSync.simWorld.fsm.state
        : (currSnapshot?.phase ?? gameUI.matchPhase);
      if (!isMovablePhase(phase)) return;
      const pkt = computeLocalPlayerInput(false);
      const nextMask = (pkt.inputMask ?? 0) | criticalFlag;
      if (criticalFlag === 0 && nextMask === lastSentInputMask) return;
      clientTick = (clientTick + 1) >>> 0;
      lastSentInputMask = nextMask;
      gameApp.networkClient.sendInputImmediate(nextMask, clientTick, pkt.aimAngle, pkt.aimThrottle);
    }

    function hasAnyHeldInput(): boolean {
      if (dashTriggered || gameUI.isFocusingBall) return true;
      if (gameUI.isMobileLayout && mobileTouchController.hasActiveInput()) return true;
      for (const pressed of keyState.values()) {
        if (pressed) return true;
      }
      return false;
    }

    function releaseAndFlushHeldInputs(): void {
      const hadHeld = hasAnyHeldInput();
      keyState.clear();
      dashTriggered = false;
      gameUI.isFocusingBall = false;
      renderer.focusBallOnly = false;
      if (mobileTouchController.hasActiveInput() || mobileTouchController.isEmoteMenuOpen) {
        mobileTouchController.resetAll();
      }
      const activeTag = typeof document !== 'undefined' ? document.activeElement?.tagName : '';
      if (
        (hadHeld || activeTag === 'INPUT' || activeTag === 'TEXTAREA') &&
        !gameUI.isHost &&
        gameApp.networkClient
      ) {
        clientTick = (clientTick + 1) >>> 0;
        lastSentInputMask = 0;
        gameApp.networkClient.sendInputImmediate(0, clientTick, null, 0);
      }
    }

    const onMouseDown = (e: MouseEvent) => {
      soundFX.ensureContext();
      mouseClientX = e.clientX;
      mouseClientY = e.clientY;
      hasMousePosition = true;

      if (e.target !== canvasEl) return;
      if (
        gameUI.currentScreen !== 'IN_GAME' ||
        gameUI.activeModal !== 'NONE' ||
        gameUI.isHudEditorOpen
      )
        return;

      const activeEl = document.activeElement;
      const isTyping =
        activeEl && (activeEl.tagName === 'INPUT' || activeEl.tagName === 'TEXTAREA');
      if (isTyping) return;

      const code = mouseButtonToCode(e.button);
      if (!code) return;

      if (e.button === 1 || e.button === 2) {
        e.preventDefault();
      }

      const wasPressed = Boolean(keyState.get(code));
      let criticalFlag = 0;
      if (!wasPressed && gameUI.keybinds.dash.includes(code)) {
        dashTriggered = true;
        criticalFlag |= INPUT_FLAG_DASH;
      }
      if (!wasPressed && gameUI.keybinds.kick.includes(code)) {
        criticalFlag |= INPUT_FLAG_KICK;
      }

      keyState.set(code, true);
      if (!wasPressed) {
        dispatchImmediateInputChange(criticalFlag);
      }
    };

    const onMouseUp = (e: MouseEvent) => {
      const code = mouseButtonToCode(e.button);
      if (!code) return;
      if (keyState.get(code)) {
        keyState.set(code, false);
        dispatchImmediateInputChange(0);
      }
    };

    function skipGoalReplayIfAllowed(): boolean {
      const currentPhase =
        gameUI.isHost && engine ? engine.fsm.state : (currSnapshot?.phase ?? gameUI.matchPhase);
      if (currentPhase !== MatchPhase.GOAL_REPLAY) return false;
      const activeFieldPlayers = gameUI.rosterPlayers.filter(
        (p) => p.team === 'red' || p.team === 'blue'
      ).length;
      const isScorer =
        gameUI.localPlayerId > 0 &&
        gameUI.activeGoalScorerId !== null &&
        gameUI.localPlayerId === gameUI.activeGoalScorerId;
      const isSoloOrPractice = gameUI.isPracticeMode || activeFieldPlayers <= 1;
      if (!isScorer && !isSoloOrPractice) return false;

      if (gameUI.isHost && engine) {
        if (!gameApp.skipGoalReplay(engine)) {
          engine.skipGoalReplay(gameUI.localPlayerId);
        }
        gameApp.syncMatchPhase(engine.fsm.state);
        gameUI.handleMatchPhaseTransition(engine.fsm.state);
      } else {
        gameApp.skipGoalReplay();
      }
      return true;
    }

    gameUI.onSkipGoalReplay = () => {
      skipGoalReplayIfAllowed();
    };

    const onKeyDown = (e: KeyboardEvent) => {
      soundFX.ensureContext();

      if ((e.ctrlKey || e.metaKey) && !e.altKey) {
        return;
      }

      if (e.code === 'Escape') {
        if (e.defaultPrevented || gameUI.isSecondaryOverlayOpen) return;
        if (gameUI.currentScreen === 'IN_GAME') {
          gameUI.toggleRoomMenu();
        } else if (gameUI.activeModal !== 'NONE') {
          gameUI.closeOverlay();
        }
        e.preventDefault();
        return;
      }

      const activeEl = document.activeElement;
      const isTyping =
        activeEl && (activeEl.tagName === 'INPUT' || activeEl.tagName === 'TEXTAREA');
      if (isTyping) {
        return;
      }

      if (
        !e.repeat &&
        (e.key === 'Enter' || e.code === 'Enter' || e.code === 'NumpadEnter') &&
        gameUI.currentScreen === 'IN_GAME' &&
        gameUI.activeModal === 'NONE'
      ) {
        const currentPhase =
          gameUI.isHost && engine ? engine.fsm.state : (currSnapshot?.phase ?? gameUI.matchPhase);
        if (currentPhase === MatchPhase.GOAL_REPLAY) {
          if (skipGoalReplayIfAllowed()) {
            e.preventDefault();
          }
          return;
        }
      }

      if (
        !e.repeat &&
        gameUI.currentScreen === 'IN_GAME' &&
        (gameUI.isHost || gameUI.isAdmin) &&
        gameUI.keybinds.pause.includes(e.code)
      ) {
        e.preventDefault();
        gameUI.togglePause();
        return;
      }

      if (e.key === '#') {
        if (!gameUI.isHost) return;
        if (gameUI.activeModal === 'PHYSICS_MODIFIERS' || gameUI.activeModal === 'MODIFIERS') {
          gameUI.closeOverlay();
        } else {
          gameUI.openOverlay('PHYSICS_MODIFIERS');
        }
        e.preventDefault();
        return;
      }

      if (
        gameUI.currentScreen === 'IN_GAME' &&
        gameUI.activeModal === 'NONE' &&
        gameUI.keybinds.focusBall.includes(e.code)
      ) {
        e.preventDefault();
      }

      const wasPressed = Boolean(keyState.get(e.code));
      let criticalFlag = 0;
      if (!e.repeat && !wasPressed && gameUI.keybinds.dash.includes(e.code)) {
        dashTriggered = true;
        criticalFlag |= INPUT_FLAG_DASH;
      }
      if (!e.repeat && !wasPressed && gameUI.keybinds.kick.includes(e.code)) {
        criticalFlag |= INPUT_FLAG_KICK;
      }

      keyState.set(e.code, true);
      if (!e.repeat && !wasPressed) {
        dispatchImmediateInputChange(criticalFlag);
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      if (keyState.get(e.code)) {
        keyState.set(e.code, false);
        dispatchImmediateInputChange(0);
      }
    };

    const onWindowBlur = () => {
      releaseAndFlushHeldInputs();
    };

    const onVisibilityChange = () => {
      if (typeof document !== 'undefined' && document.hidden) {
        releaseAndFlushHeldInputs();
      }
    };

    const onFocusIn = (e: FocusEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA')) {
        releaseAndFlushHeldInputs();
      }
    };

    canvasEl.addEventListener('contextmenu', onCanvasContextMenu);
    window.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('mousemove', onMouseMove);
    window.addEventListener('mousedown', onMouseDown);
    window.addEventListener('mouseup', onMouseUp);
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onWindowBlur);
    document.addEventListener('visibilitychange', onVisibilityChange);
    window.addEventListener('focusin', onFocusIn);

    // 4. Bucle desacoplado: Simulación fija a 60 Hz sincronizada con rAF en primer plano + Render suave

    let clientTick = 0;
    let lastSentInputMask = -1;
    const hostSnapshotBuffers = new Map<number, ArrayBuffer>();

    function isMovablePhase(phase: number): boolean {
      return (
        phase === MatchPhase.KICKOFF ||
        phase === MatchPhase.PLAYING ||
        phase === MatchPhase.GOAL ||
        phase === MatchPhase.CELEBRATION
      );
    }

    function syncHudTelemetryFromSnapshot(snap: GameStateSnapshot): void {
      const rScore = snap.redScore ?? 0;
      if (gameUI.redScore !== rScore) gameUI.redScore = rScore;
      const bScore = snap.blueScore ?? 0;
      if (gameUI.blueScore !== bScore) gameUI.blueScore = bScore;

      const phase = snap.phase ?? 0;
      if (phase === MatchPhase.STOP || phase === 0) {
        if (gameUI.matchTimerSeconds !== 0) gameUI.matchTimerSeconds = 0;
        if (gameUI.matchTimeFormatted !== '00:00') gameUI.matchTimeFormatted = '00:00';
        if (gameUI.isGoldenGoal) gameUI.isGoldenGoal = false;
      } else {
        const golden = Boolean(snap.isGoldenGoal);
        if (gameUI.isGoldenGoal !== golden) gameUI.isGoldenGoal = golden;
        const totalSec = snap.matchTimer ?? 0;
        if (gameUI.matchTimerSeconds !== totalSec) {
          gameUI.matchTimerSeconds = totalSec;
          const mins = Math.floor(totalSec / 60)
            .toString()
            .padStart(2, '0');
          const secs = (totalSec % 60).toString().padStart(2, '0');
          const fmt = `${mins}:${secs}`;
          if (gameUI.matchTimeFormatted !== fmt) gameUI.matchTimeFormatted = fmt;
        }
      }
      gameUI.handleMatchPhaseTransition(phase);
    }

    const handleAuthoritativeSnapshot = (snap: GameStateSnapshot) => {
      if (!gameUI.isHost && matchRecorder.isRecording) {
        if (snap.redScore > lastObservedGuestRedScore) {
          matchRecorder.recordGoal({
            scoringTeam: 'red',
            scorerName: 'Equipo Rojo',
            redScore: snap.redScore,
            blueScore: snap.blueScore
          });
        } else if (snap.blueScore > lastObservedGuestBlueScore) {
          matchRecorder.recordGoal({
            scoringTeam: 'blue',
            scorerName: 'Equipo Azul',
            redScore: snap.redScore,
            blueScore: snap.blueScore
          });
        }
      }
      lastObservedGuestRedScore = snap.redScore ?? 0;
      lastObservedGuestBlueScore = snap.blueScore ?? 0;

      currSnapshot = snap;
      syncHudTelemetryFromSnapshot(snap);
      if (!gameUI.isHost) {
        const stadiumId = gameUI.selectedStadiumId || 'mediano';
        const practiceMode = Boolean(gameUI.isPracticeMode);
        const scoreLimit = Number(gameUI.scoreLimit ?? 0);
        const timeLimitMinutes = Number(gameUI.timeLimitMinutes ?? 0);
        if (!sharedSimSync) {
          sharedSimSync = new SharedSimSync(stadiumId, gameUI.physicsModifiers);
          sharedSimSync.configure(stadiumId, gameUI.physicsModifiers, practiceMode);
          syncEngineMatchLimits(sharedSimSync.simWorld);
          syncEngineMatchLimits(sharedSimSync.extrapWorld);
          lastGuestSyncStadiumId = stadiumId;
          lastGuestSyncPracticeMode = practiceMode;
          lastGuestSyncScoreLimit = scoreLimit;
          lastGuestSyncTimeLimitMinutes = timeLimitMinutes;
        } else {
          const configDirty =
            stadiumId !== lastGuestSyncStadiumId || practiceMode !== lastGuestSyncPracticeMode;
          const limitsDirty =
            configDirty ||
            scoreLimit !== lastGuestSyncScoreLimit ||
            timeLimitMinutes !== lastGuestSyncTimeLimitMinutes;
          if (configDirty) {
            sharedSimSync.configure(stadiumId, gameUI.physicsModifiers, practiceMode);
            lastGuestSyncStadiumId = stadiumId;
            lastGuestSyncPracticeMode = practiceMode;
          }
          if (limitsDirty) {
            syncEngineMatchLimits(sharedSimSync.simWorld);
            syncEngineMatchLimits(sharedSimSync.extrapWorld);
            lastGuestSyncScoreLimit = scoreLimit;
            lastGuestSyncTimeLimitMinutes = timeLimitMinutes;
          }
        }
        sharedSimSync.onSnapshot(snap, performance.now());
      }
    };

    if (!isHostInitial && gameApp.networkClient) {
      gameApp.networkClient.onSnapshotDecoded = handleAuthoritativeSnapshot;
      if (!gameApp.networkClient.onGoalScorerIdChanged) {
        gameApp.networkClient.onGoalScorerIdChanged = (scorerId) => {
          gameUI.activeGoalScorerId = scorerId;
        };
      }
    }

    const hostSimulationInputs = new Map<number, PlayerInput>();
    let wasModalOpen = gameUI.activeModal !== 'NONE' || gameUI.isHudEditorOpen;

    const simTicker = new SimulationTicker((now) => {
      const isModalOpen = gameUI.activeModal !== 'NONE' || gameUI.isHudEditorOpen;
      if (!wasModalOpen && isModalOpen) {
        releaseAndFlushHeldInputs();
      }
      wasModalOpen = isModalOpen;
      const localPkt = computeLocalPlayerInput(true);

      if (!gameUI.isHost) {
        // Guest (Opción 3): Simulación Determinista Compartida + envío de inputs con redundancia 4x
        if (gameApp.networkClient) {
          gameApp.networkClient.flushImpairment(now);
          if (!gameApp.networkClient.onSnapshotDecoded) {
            gameApp.networkClient.onSnapshotDecoded = handleAuthoritativeSnapshot;
          }
          clientTick = (clientTick + 1) >>> 0;
          const mask = localPkt.inputMask ?? 0;
          lastSentInputMask = mask;
          gameApp.networkClient.sendInput(
            mask,
            clientTick,
            localPkt.aimAngle,
            localPkt.aimThrottle
          );
        }
      } else if (engine) {
        // Host: Sincronizar jugadores, límites y procesar física autoritativa
        syncEnginePlayers();
        syncEngineMatchLimits(engine);
        hostSimulationInputs.clear();
        hostSimulationInputs.set(gameUI.localPlayerId, localPkt);
        gameApp.popRemoteInputsForTick(hostSimulationInputs);
        if (gameUI.isTutorialMode) {
          engineTutorialController.beforePhysicsTick(hostSimulationInputs, gameUI.localPlayerId);
        }

        prevSnapshot = currSnapshot;
        engine.step(hostSimulationInputs);
        gameApp.consumeRemoteImpulses();
        if (gameUI.isTutorialMode) {
          engineTutorialController.afterPhysicsTick(1 / 60);
        }
        currSnapshot = engine.getState();

        // Broadcast snapshot autoritativo a todos los peers conectados reutilizando buffer por tamaño
        const totalLen =
          BinaryProtocol.SNAPSHOT_HEADER_SIZE +
          currSnapshot.discs.length * BinaryProtocol.DISC_RECORD_SIZE;
        let cachedSnapBuf = hostSnapshotBuffers.get(totalLen);
        if (!cachedSnapBuf) {
          cachedSnapBuf = new ArrayBuffer(totalLen);
          hostSnapshotBuffers.set(totalLen, cachedSnapBuf);
        }
        const snapBuffer = BinaryProtocol.encodeSnapshot(currSnapshot, cachedSnapBuf);
        const isCriticalSnapshot =
          !prevSnapshot ||
          currSnapshot.phase !== prevSnapshot.phase ||
          currSnapshot.redScore !== prevSnapshot.redScore ||
          currSnapshot.blueScore !== prevSnapshot.blueScore ||
          currSnapshot.soundMask !== 0;
        gameApp.networkHost?.broadcastSnapshot(snapBuffer, { forceImmediate: isCriticalSnapshot });
      }
    });

    simTicker.start();

    let frameCount = 0;
    let lastFpsCalculation = performance.now();
    let lastNetDebugUpdateMs = performance.now();
    let lastRenderFrameTime = performance.now();
    let prevRawFrameTimeMs = performance.now();
    let lastRenderedFrameTimeMs = 0;
    let wasRecordingPrevFrame = false;
    let prevVarBallX = 0;
    let prevVarBallY = 0;
    let prevVarPlayerX = 0;
    let prevVarPlayerY = 0;
    let prevVarSampleTimeMs = 0;
    let hasPrevVarSample = false;
    let smoothedFallbackBallSpeedPx = 0;
    let smoothedFallbackPlayerSpeedPx = 0;
    const frameTimeSamples = new Float32Array(120);
    const frameTimeSortScratch = new Float32Array(120);
    let frameTimeHead = 0;
    let frameTimeCount = 0;
    let currentFrameTimeP99 = 0;
    const simTelemetryScratch: SharedSimSyncTelemetry = {
      lastServerTick: 0,
      lastPhase: 0,
      jitterMs: 0,
      syncCorrectionAvgPx: 0,
      syncCorrectionMaxPx: 0,
      lastCorrectionPx: 0,
      localStepsSinceSnap: 0,
      hardSnaps: 0,
      extrapolationMs: 0,
      networkStalled: false
    };

    function computeDiscTelemetrySpeed(
      disc: CompactDiscState | undefined,
      prevX: number,
      prevY: number,
      varDt: number,
      hasPrev: boolean,
      prevSmoothed: number
    ): number {
      if (!disc) return 0;
      const vxSpeed = Math.hypot(disc.vx || 0, disc.vy || 0);
      if (vxSpeed > 0 || !hasPrev || varDt <= 0.001) {
        return vxSpeed;
      }
      const instSpeed = Math.hypot(disc.x - prevX, disc.y - prevY) / varDt;
      if (instSpeed <= 1e-3) return 0;
      return prevSmoothed > 0 ? prevSmoothed * 0.6 + instSpeed * 0.4 : instSpeed;
    }

    function syncRecorderMetadata(): void {
      if (!matchRecorder.isRecording) return;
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

    const scratchActivePlayerIds = new Set<number>();
    const scratchStalePlayerIds: number[] = [];
    const prevDashingDiscIds = new Set<number>();
    const currDashingDiscIds = new Set<number>();
    let lastMobileHudSyncAt = 0;

    function renderLoop(currentTime: number): void {
      const now = currentTime || performance.now();
      simTicker.pump(now);

      // Frame pacing configurable sin afectar la simulación fija de 60 Hz
      const cap = gameUI.settings.fpsCap ?? 0;
      if (cap > 0) {
        const minIntervalMs = 1000 / cap;
        if (lastRenderedFrameTimeMs > 0 && now - lastRenderedFrameTimeMs < minIntervalMs - 0.5) {
          return;
        }
      }
      lastRenderedFrameTimeMs = now;

      const rawFrameDtMs =
        prevRawFrameTimeMs > 0 ? Math.max(0, Math.min(200, now - prevRawFrameTimeMs)) : 16.67;
      prevRawFrameTimeMs = now;
      frameTimeSamples[frameTimeHead] = rawFrameDtMs;
      frameTimeHead = (frameTimeHead + 1) % frameTimeSamples.length;
      if (frameTimeCount < frameTimeSamples.length) {
        frameTimeCount++;
      }

      const frameDt = Math.max(0.001, Math.min(0.1, (now - lastRenderFrameTime) / 1000));
      lastRenderFrameTime = now;

      // Interpolación lineal continua desde el acumulador exacto del ticker
      const alpha = simTicker.getInterpolationAlpha(now);

      // Sincronizar cámara, zoom y proyección 2D
      const liveRenderPhase =
        gameUI.isHost && engine ? engine.fsm.state : (currSnapshot?.phase ?? gameUI.matchPhase);
      if (renderer.isMobileLayout !== gameUI.isMobileLayout) {
        renderer.isMobileLayout = gameUI.isMobileLayout;
        syncMobileExclusionZones();
      }
      renderer.setResolutionMode(gameUI.settings.canvasResolutionMode || 'auto');
      const baseZoom = gameUI.settings.cameraZoom || 1.0;
      const targetZoom = gameUI.isMobileLayout ? baseZoom * renderer.getMobileAutoZoom() : baseZoom;
      renderer.camera.setZoom(targetZoom);
      renderer.scale = renderer.camera.zoom;
      renderer.focusBallOnly = gameUI.isFocusingBall || liveRenderPhase === MatchPhase.GOAL_REPLAY;
      if (renderer.theme !== gameUI.theme) {
        renderer.setTheme(gameUI.theme);
      }
      if (renderer.stadiumRenderer.pitchDesign !== gameUI.effectivePitchDesign) {
        renderer.setPitchDesign(gameUI.effectivePitchDesign);
      }

      // Sincronizar ajustes reactivos del minimapa y chat en el renderer
      const sz = gameUI.settings.minimapSize;
      const minimapPxWidth =
        gameUI.isTutorialMode && gameUI.isMobileLayout
          ? 144
          : sz === 'small' || sz === 160
            ? 160
            : sz === 'large' || sz === 280 || sz === 240
              ? 280
              : 220;
      renderer.minimapEnabled = gameUI.settings.minimapEnabled !== false;
      renderer.minimapOpacity = (gameUI.settings.minimapOpacity ?? 60) / 100;
      renderer.minimapSize = minimapPxWidth;
      renderer.minimapCameraFrustum = gameUI.settings.minimapCameraFrustum;
      renderer.setChatBounds(measuredChatWidth, Math.max(measuredChatHeight, gameUI.chatHeight));
      renderer.screenShakeEnabled = gameUI.screenShake;
      const effExtrapMs = gameUI.effectiveExtrapolationMs;
      renderer.discRenderer.dampingBall =
        gameUI.modifiers.ballFriction ?? gameUI.modifiers.pitchFriction ?? 0.99;
      renderer.discRenderer.dampingPlayer = gameUI.modifiers.playerFriction ?? 0.96;
      renderer.setGoalNets(gameUI.isHost && engine ? engine.world.goalNets : null);

      // Sincronizar equipaciones de los capitanes, balón y VFX en tiempo real
      const redActiveKit = gameUI.redCaptainKit;
      const blueActiveKit = gameUI.blueCaptainKit;
      renderer.setTeamKits(redActiveKit, blueActiveKit);
      renderer.discRenderer.ballRadius =
        gameUI.gameplayConfig.ballRadius ||
        gameUI.modifiers.ballRadius ||
        DEFAULT_GAMEPLAY_CONFIG.ballRadius;
      renderer.discRenderer.playerRadius =
        gameUI.gameplayConfig.playerRadius ||
        gameUI.modifiers.playerRadius ||
        DEFAULT_GAMEPLAY_CONFIG.playerRadius;
      renderer.discRenderer.kickMargin =
        gameUI.gameplayConfig.kickMargin ??
        gameUI.modifiers.kickMargin ??
        DEFAULT_GAMEPLAY_CONFIG.kickMargin;
      renderer.discRenderer.ballSkin = gameUI.effectiveBallSkin as any;
      renderer.discRenderer.ballMode = gameUI.effectiveBallMode;
      renderer.discRenderer.ballCustomColor = gameUI.effectiveBallCustomColor;
      renderer.discRenderer.playerGlowEnabled = gameUI.settings.playerGlowEnabled !== false;
      renderer.discRenderer.ballTrailEnabled = gameUI.settings.ballTrailEnabled !== false;
      const discRendererSettings = renderer.discRenderer as typeof renderer.discRenderer & {
        showTypingIndicator?: boolean;
        showPlayerAvatars?: boolean;
      };
      discRendererSettings.showTypingIndicator = gameUI.settings.showTypingIndicator !== false;
      discRendererSettings.showPlayerAvatars = gameUI.settings.showPlayerAvatars !== false;
      renderer.discRenderer.showPositionTags = gameUI.settings.showPositionTags !== false;
      renderer.discRenderer.showPlayerNicknames = gameUI.settings.showPlayerNicknames !== false;

      renderer.vfx.magnusTrailEnabled = gameUI.settings.magnusTrailEnabled !== false;
      renderer.vfx.fireTrailEnabled = gameUI.settings.fireShotEnabled !== false;
      renderer.vfx.floatingPointsEnabled = gameUI.settings.floatingPointsEnabled !== false;
      renderer.setVfxCosmeticMode(gameUI.settings.vfxCosmeticMode || 'all');

      // Sincronizar telemetría visual de TODOS los jugadores del roster en el Canvas sin asignaciones GC por frame
      scratchActivePlayerIds.clear();
      for (const p of gameUI.rosterPlayers) {
        scratchActivePlayerIds.add(p.id);
        const activeKit = p.team === 'red' ? redActiveKit : blueActiveKit;
        const pAvatarType = (p.avatarType as 'emoji' | 'text' | 'letters') || 'letters';
        const visual = renderer.playerInfos.get(p.id);
        if (!visual) {
          const newVisual: PlayerVisualInfo = {
            nickname: p.nickname || p.name,
            number: p.number ?? p.id,
            avatar: p.avatar || String(p.id),
            avatarType: pAvatarType,
            hasOutline: activeKit?.outlineColor !== 'none' && activeKit?.outlineColor !== '',
            tertiaryColor: activeKit?.tertiaryColor || '#ffffff',
            kit: activeKit,
            position: p.position,
            turboSkinId: p.turboSkinId,
            magnusSkinId: p.magnusSkinId,
            goalExplosionId: p.goalExplosionId
          };
          renderer.playerInfos.set(p.id, newVisual);
        } else {
          visual.nickname = p.nickname || p.name;
          visual.number = p.number ?? p.id;
          visual.avatar = p.avatar || String(p.id);
          visual.avatarType = pAvatarType;
          visual.hasOutline = activeKit?.outlineColor !== 'none' && activeKit?.outlineColor !== '';
          visual.tertiaryColor = activeKit?.tertiaryColor || '#ffffff';
          visual.kit = activeKit;
          visual.position = p.position;
          visual.turboSkinId = p.turboSkinId;
          visual.magnusSkinId = p.magnusSkinId;
          visual.goalExplosionId = p.goalExplosionId;
        }
      }
      scratchStalePlayerIds.length = 0;
      for (const id of renderer.playerInfos.keys()) {
        if (!scratchActivePlayerIds.has(id)) {
          scratchStalePlayerIds.push(id);
        }
      }
      for (let i = 0; i < scratchStalePlayerIds.length; i++) {
        renderer.playerInfos.delete(scratchStalePlayerIds[i]!);
      }

      if (!gameUI.isHost && gameApp.networkClient) {
        gameApp.networkClient.flushImpairment(now);
        let renderSnap: GameStateSnapshot | null = null;
        if (sharedSimSync) {
          sharedSimSync.update(frameDt, now);
          renderSnap = sharedSimSync.buildRenderSnapshot(effExtrapMs, now);
        }
        if (!renderSnap) {
          renderSnap = gameApp.networkClient.latestSnapshot;
        }
        if (renderSnap && renderSnap.discs) {
          currSnapshot = renderSnap;
          prevSnapshot = renderSnap;
          if (matchRecorder.isRecording && !wasRecordingPrevFrame) {
            lastRecordedBannerSig = '';
            syncRecorderMetadata();
            matchRecorder.recordTelemetry(gameUI.pingMs, gameUI.fps);
            recordCurrentUiOverlay();
            if (gameUI.activeBanner && gameUI.activeBanner.kind !== 'NONE') {
              gameUI.onBannerApplied?.(gameUI.activeBanner);
            }
          }
          renderer.render(renderSnap, renderSnap, 1.0, gameUI.localPlayerId);
          if (matchRecorder.isRecording) {
            matchRecorder.recordFrame(renderSnap);
          }
        }
      } else if (currSnapshot && currSnapshot.discs) {
        if (matchRecorder.isRecording && !wasRecordingPrevFrame) {
          lastRecordedBannerSig = '';
          syncRecorderMetadata();
          matchRecorder.recordTelemetry(0, gameUI.fps);
          recordCurrentUiOverlay();
          if (gameUI.activeBanner && gameUI.activeBanner.kind !== 'NONE') {
            gameUI.onBannerApplied?.(gameUI.activeBanner);
          }
        }
        renderer.render(prevSnapshot, currSnapshot, alpha, gameUI.localPlayerId);
        if (matchRecorder.isRecording) {
          matchRecorder.recordFrame(currSnapshot);
        }
      }
      wasRecordingPrevFrame = matchRecorder.isRecording;

      const localId = gameUI.localPlayerId;
      let nextStamina = 100;
      let nextDashCd = 0;
      let nextIsDashing = false;
      let nextIsTurbo = false;

      currDashingDiscIds.clear();
      if (currSnapshot && Array.isArray(currSnapshot.discs)) {
        let triggeredDashSfx = false;
        for (let i = 0; i < currSnapshot.discs.length; i++) {
          const d = currSnapshot.discs[i]!;
          if (d.team !== 1 && d.team !== 2) continue;
          const flags = d.flags ?? 0;
          const isDashingDisc = Boolean(flags & (1 << 1));
          if (isDashingDisc) {
            currDashingDiscIds.add(d.id);
            if (!triggeredDashSfx && !prevDashingDiscIds.has(d.id)) {
              triggeredDashSfx = true;
              soundFX.playDashWhoosh();
            }
          }
          if (localId > 0 && d.id === localId) {
            nextStamina = d.stamina ?? 100;
            nextDashCd = d.dashCooldown ?? 0;
            nextIsDashing = isDashingDisc;
            nextIsTurbo = Boolean(flags & (1 << 4));
          }
        }
      }
      prevDashingDiscIds.clear();
      for (const did of currDashingDiscIds) {
        prevDashingDiscIds.add(did);
      }

      soundFX.setTurboActive(
        nextIsTurbo &&
          liveRenderPhase !== MatchPhase.STOPPED &&
          liveRenderPhase !== MatchPhase.PAUSE &&
          gameUI.fsmPhase !== 'PAUSED',
        userProfile.equippedTurboId
      );

      if (gameUI.isMobileLayout) {
        const roundedStamina = Math.round(nextStamina);
        const roundedDashCd = Math.round(nextDashCd * 10) / 10;
        const stateChanged =
          gameUI.localIsDashing !== nextIsDashing ||
          gameUI.localIsTurbo !== nextIsTurbo ||
          (roundedDashCd === 0 && gameUI.localDashCooldown !== 0) ||
          ((roundedStamina === 0 || roundedStamina === 100) &&
            Math.round(gameUI.localStamina) !== roundedStamina);
        if (stateChanged || now - lastMobileHudSyncAt >= 66) {
          lastMobileHudSyncAt = now;
          const maxDashCd = Math.max(
            0.2,
            Number(gameUI.gameplayConfig.dashCooldown ?? gameUI.modifiers.dashCooldown ?? 1.0)
          );
          if (Math.abs(gameUI.localDashMaxCooldown - maxDashCd) > 0.01) {
            gameUI.localDashMaxCooldown = maxDashCd;
          }
          if (Math.round(gameUI.localStamina) !== roundedStamina) {
            gameUI.localStamina = roundedStamina;
          }
          if (gameUI.localDashCooldown !== roundedDashCd) {
            gameUI.localDashCooldown = roundedDashCd;
          }
          if (gameUI.localIsDashing !== nextIsDashing) {
            gameUI.localIsDashing = nextIsDashing;
          }
          if (gameUI.localIsTurbo !== nextIsTurbo) {
            gameUI.localIsTurbo = nextIsTurbo;
          }
        }
      }

      // Actualizar telemetría en vivo /var (Superadmin)
      if (gameUI.showVarMonitor && currSnapshot && Array.isArray(currSnapshot.discs)) {
        const discs = currSnapshot.discs;
        const localId = gameUI.localPlayerId;
        let ballDisc: CompactDiscState | undefined;
        let localDisc: CompactDiscState | undefined;
        for (let i = 0; i < discs.length; i++) {
          const d = discs[i]!;
          if (!ballDisc && (d.team === 0 || d.id === 0)) {
            ballDisc = d;
          }
          if (!localDisc && localId > 0 && d.id === localId) {
            localDisc = d;
          }
        }

        const varDt = hasPrevVarSample ? (now - prevVarSampleTimeMs) / 1000 : 0;
        const ballX = ballDisc ? ballDisc.x : 0;
        const ballY = ballDisc ? ballDisc.y : 0;
        const ballSpeedPx = computeDiscTelemetrySpeed(
          ballDisc,
          prevVarBallX,
          prevVarBallY,
          varDt,
          hasPrevVarSample,
          smoothedFallbackBallSpeedPx
        );
        smoothedFallbackBallSpeedPx = ballSpeedPx;
        const ballSpeedKmh = Math.round(ballSpeedPx * 0.18 * 10) / 10;

        const playerX = localDisc ? localDisc.x : 0;
        const playerY = localDisc ? localDisc.y : 0;
        const playerSpeedPx = computeDiscTelemetrySpeed(
          localDisc,
          prevVarPlayerX,
          prevVarPlayerY,
          varDt,
          hasPrevVarSample,
          smoothedFallbackPlayerSpeedPx
        );
        smoothedFallbackPlayerSpeedPx = playerSpeedPx;
        const playerSpeedKmh = Math.round(playerSpeedPx * 0.18 * 10) / 10;

        prevVarBallX = ballX;
        prevVarBallY = ballY;
        prevVarPlayerX = playerX;
        prevVarPlayerY = playerY;
        prevVarSampleTimeMs = now;
        hasPrevVarSample = true;

        gameUI.varTelemetry.ballSpeedPx = ballSpeedPx;
        gameUI.varTelemetry.ballSpeedKmh = ballSpeedKmh;
        gameUI.varTelemetry.ballX = ballX;
        gameUI.varTelemetry.ballY = ballY;
        gameUI.varTelemetry.playerSpeedPx = playerSpeedPx;
        gameUI.varTelemetry.playerSpeedKmh = playerSpeedKmh;
        gameUI.varTelemetry.playerX = playerX;
        gameUI.varTelemetry.playerY = playerY;
        gameUI.varTelemetry.tick = currSnapshot.tick ?? 0;
        gameUI.varTelemetry.ping = gameUI.isHost ? 0 : gameUI.pingMs;
      } else if (hasPrevVarSample) {
        hasPrevVarSample = false;
        smoothedFallbackBallSpeedPx = 0;
        smoothedFallbackPlayerSpeedPx = 0;
      }

      // Actualizar liveNetDebug no reactivo a 4 Hz (cero mutaciones $state en bucle de 60–240 Hz)
      if (now - lastNetDebugUpdateMs >= 250) {
        lastNetDebugUpdateMs = now;
        if (frameTimeCount > 0) {
          frameTimeSortScratch.set(frameTimeSamples.subarray(0, frameTimeCount));
          frameTimeSortScratch.subarray(0, frameTimeCount).sort();
          const p99Idx = Math.min(frameTimeCount - 1, Math.floor(frameTimeCount * 0.99));
          currentFrameTimeP99 = frameTimeSortScratch[p99Idx] ?? 0;
        }
        if (gameUI.isHost) {
          gameUI.updateLiveNetDebug({
            rttMs: 0,
            jitterMs: 0,
            lossPct: 0,
            iceRoute: gameApp.networkHost?.getPrimaryIceRoute() ?? 'Host Local',
            syncCorrectionAvgPx: 0,
            syncCorrectionMaxPx: 0,
            extrapolationMs: 0,
            localStepsSinceSnap: 0,
            frameTimeP99: currentFrameTimeP99
          });
        } else {
          const tel = sharedSimSync?.getTelemetry(simTelemetryScratch, now) ?? simTelemetryScratch;
          gameUI.updateLiveNetDebug({
            rttMs: gameUI.pingMs,
            jitterMs: tel.jitterMs,
            lossPct: gameApp.networkClient?.packetLossPct ?? 0,
            iceRoute: gameApp.networkClient?.iceRoute ?? 'Local',
            syncCorrectionAvgPx: tel.syncCorrectionAvgPx,
            syncCorrectionMaxPx: tel.syncCorrectionMaxPx,
            extrapolationMs: effExtrapMs,
            localStepsSinceSnap: tel.localStepsSinceSnap,
            frameTimeP99: currentFrameTimeP99
          });
        }
      }

      // Actualizar telemetría reactiva en UI (throttled cada 500 ms)
      frameCount++;
      if (now - lastFpsCalculation >= 500) {
        const currentFps = Math.round((frameCount * 1000) / (now - lastFpsCalculation));
        gameUI.recordTelemetrySample(gameUI.isHost ? 0 : gameUI.pingMs, currentFps);
        if (gameUI.isHost) {
          gameUI.updateNetworkDiagnostics({
            jitterMs: 0,
            packetLossPct: 0,
            iceRoute: gameApp.networkHost?.getPrimaryIceRoute() ?? 'Host Local',
            syncCorrectionAvgPx: 0,
            syncCorrectionMaxPx: 0,
            extrapolationMs: 0,
            localStepsSinceSnap: 0,
            frameTimeP99: currentFrameTimeP99
          });
        } else if (gameApp.networkClient) {
          const tel = sharedSimSync?.getTelemetry(simTelemetryScratch, now) ?? simTelemetryScratch;
          gameUI.updateNetworkDiagnostics({
            jitterMs: tel.jitterMs,
            packetLossPct: gameApp.networkClient.packetLossPct,
            iceRoute: gameApp.networkClient.iceRoute,
            syncCorrectionAvgPx: tel.syncCorrectionAvgPx,
            syncCorrectionMaxPx: tel.syncCorrectionMaxPx,
            extrapolationMs: effExtrapMs,
            localStepsSinceSnap: tel.localStepsSinceSnap,
            frameTimeP99: currentFrameTimeP99
          });
        }
        frameCount = 0;
        lastFpsCalculation = now;
        if (!observedChatEl) {
          syncChatBounds();
        }

        if (matchRecorder.isRecording) {
          syncRecorderMetadata();
        }

        if (currSnapshot && currSnapshot.discs) {
          gameUI.redScore =
            currSnapshot.redScore ?? (engine ? engine.fsm.redScore : gameUI.redScore);
          gameUI.blueScore =
            currSnapshot.blueScore ?? (engine ? engine.fsm.blueScore : gameUI.blueScore);

          if (
            gameUI.isHost &&
            engine &&
            typeof (engine.fsm as any).getPossessionPercentages === 'function'
          ) {
            const possession = (engine.fsm as any).getPossessionPercentages();
            if (possession) {
              gameUI.redPossession = possession.red;
              gameUI.bluePossession = possession.blue;
            }
          }

          const phase = currSnapshot.phase ?? (engine ? engine.fsm.state : 0);
          if (phase === MatchPhase.STOP || phase === 0) {
            gameUI.matchTimeFormatted = '00:00';
            gameUI.matchTimerSeconds = 0;
            if (gameUI.isGoldenGoal) gameUI.isGoldenGoal = false;
            gameUI.handleMatchPhaseTransition(0);
          } else {
            const isGolden = Boolean(
              currSnapshot.isGoldenGoal ??
              (gameUI.isHost && engine ? engine.fsm.isOvertime : gameUI.isGoldenGoal)
            );
            if (gameUI.isGoldenGoal !== isGolden) {
              if (!gameUI.isGoldenGoal && isGolden) {
                soundFX.playGoldenGoalSiren();
                if (gameUI.isHost) {
                  gameApp.networkHost?.broadcastGameFx('golden_goal');
                }
              }
              gameUI.isGoldenGoal = isGolden;
            }
            const totalSec =
              currSnapshot.matchTimer ??
              (engine ? Math.floor(engine.fsm.matchTicksElapsed / 60) : 0);
            gameUI.matchTimerSeconds = totalSec;
            const mins = Math.floor(totalSec / 60)
              .toString()
              .padStart(2, '0');
            const secs = (totalSec % 60).toString().padStart(2, '0');
            gameUI.matchTimeFormatted = `${mins}:${secs}`;
            gameUI.handleMatchPhaseTransition(phase);
          }

          if (gameUI.isHost) {
            gameApp.syncMatchPhase(phase);
          }
          gameUI.enforceStopMenu();
        }
      }
    }

    const renderLoopController = createGuardedRenderLoop(renderLoop);
    renderLoopController.start();

    return () => {
      if (matchRecorder.isRecording) {
        matchRecorder.stop();
      }
      if (goBannerTimer !== null) {
        clearTimeout(goBannerTimer);
        goBannerTimer = null;
      }
      simTicker.stop();
      soundFX.setTurboActive(false);
      if (releaseHostLock) {
        releaseHostLock();
        releaseHostLock = null;
      }
      if (gameUI.isHost) {
        soundFX.stopHostKeepAlive();
      }
      if (gameApp.networkClient) {
        gameApp.networkClient.onSnapshotDecoded = undefined;
      }
      sharedSimSync?.reset();
      sharedSimSync = null;
      lastGuestSyncStadiumId = '';
      lastGuestSyncScoreLimit = -1;
      lastGuestSyncTimeLimitMinutes = -1;
      gameApp.onScoreEventReceived = null;
      gameApp.onGoalExplosionReceived = null;
      gameUI.onTriggerShake = null;
      gameUI.onSkipGoalReplay = null;
      gameUI.onChatAdded = undefined;
      gameUI.onBannerApplied = undefined;
      gameUI.onHudStateChange = undefined;
      gameUI.isFocusingBall = false;
      mobileTouchController.setMinimapRenderer(null);
      mobileTouchController.resetAll();
      chatResizeObserver?.disconnect();
      chatResizeObserver = null;
      renderLoopController.stop();
      canvasEl.removeEventListener('contextmenu', onCanvasContextMenu);
      window.removeEventListener('resize', handleResize);
      window.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('mousemove', onMouseMove);
      window.removeEventListener('mousedown', onMouseDown);
      window.removeEventListener('mouseup', onMouseUp);
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onWindowBlur);
      document.removeEventListener('visibilitychange', onVisibilityChange);
      window.removeEventListener('focusin', onFocusIn);
      engineTutorialController.stop();
      renderer.destroy();
      rendererInstance = null;
      gameApp.attachHostEngine(null);
      testEngine = null;
    };
  }
</script>

<div class="play-shell-root">
  {#if nativeOAuthBridgeMode !== 'none'}
    <div class="native-oauth-bridge" data-testid="native-oauth-bridge">
      <div class="native-oauth-card">
        <img src="/icons/logo-72.webp" alt="LegacyX-GO" width="52" height="52" />
        {#if nativeOAuthBridgeMode === 'starting'}
          <h2>Conectando con Google...</h2>
          <p>Te redirigimos al inicio de sesión oficial de LegacyX-GO.</p>
        {:else}
          <h2>Sesión verificada</h2>
          <p>Volviendo automáticamente a LegacyX-GO...</p>
          <a href={nativeOAuthDeepLink} class="native-oauth-return-btn">Abrir LegacyX-GO</a>
        {/if}
      </div>
    </div>
  {:else}
    <!-- Capa 3: Canvas 2D en z-index 0 con GameRenderer desacoplado (solo montado en partida) -->
    {#if gameUI.currentScreen === 'IN_GAME'}
      <div class="canvas-layer">
        <canvas bind:this={canvasRef}></canvas>
      </div>
    {/if}

    <!-- Capa 1: Interfaz reactiva superpuesta en z-index 10 -->
    <div class="ui-layer" class:mobile-safe={gameUI.isMobileLayout}>
      <!-- Pantallas principales -->
      {#if gameUI.currentScreen === 'GATEKEEPER'}
        <Gatekeeper />
      {:else if gameUI.currentScreen === 'LOBBY'}
        <Lobby />
      {:else if gameUI.currentScreen === 'ROOM_CREATOR'}
        <RoomCreator />
      {:else if gameUI.currentScreen === 'IN_GAME'}
        <InGameHUD />
        {#if gameUI.isTutorialMode}
          <TutorialHudOverlay
            onExit={() => {
              engineTutorialController.stop();
              gameUI.leaveRoom();
            }}
            onGoPractice={() => {
              engineTutorialController.stop();
              gameUI.enterPracticeMode('mediano');
            }}
          />
        {/if}
      {/if}

      <!-- Modales canónicos -->
      {#if !gameUI.isHudEditorOpen}
        {#if gameUI.activeModal === 'PHYSICS_MODIFIERS' || gameUI.activeModal === 'physics' || gameUI.activeModal === 'MODIFIERS'}
          <PhysicsModal />
        {:else if gameUI.activeModal === 'TEAM_MANAGEMENT' || gameUI.activeModal === 'teamSelect' || gameUI.activeModal === 'TEAM_SELECT' || gameUI.activeModal === 'STATS' || gameUI.activeModal === 'stats'}
          <TeamSelectModal />
        {:else if gameUI.activeModal === 'STADIUM_SELECTOR' || gameUI.activeModal === 'stadiumSelect' || gameUI.activeModal === 'STADIUM_SELECT'}
          <StadiumSelectModal />
        {:else if gameUI.activeModal === 'SETTINGS' || gameUI.activeModal === 'settings'}
          <SettingsModal />
        {:else if gameUI.activeModal === 'KEYBINDS' || gameUI.activeModal === 'keybinds'}
          <KeybindModal />
        {:else if gameUI.activeModal === 'REPLAY_VIEWER' || gameUI.activeModal === 'replayViewer'}
          <ReplayViewerModal />
        {/if}
      {/if}

      <!-- Modal Legal Global (accesible desde Gatekeeper, Lobby, Ajustes y enlaces directos ?legal=*) -->
      <LegalModal />

      <!-- Tooltip Global Singleton (Portal) -->
      <GlobalTooltip />

      <!-- Popover de Tarjeta de Jugador v1 y Editor de Perfil -->
      <PlayerCardPopover />
      {#if gameUI.isProfileEditorOpen}
        <ProfileEditorModal />
      {/if}
      {#if gameUI.isInventoryModalOpen}
        <InventoryModal />
      {/if}

      <!-- Overlay simulado de anuncios (modo prueba) -->
      <TestAdOverlay />
    </div>

    <!-- Video Intro de arranque: fuera de .ui-layer (pointer-events: none) para bloquear clics al fondo -->
    {#if showIntroOverlay}
      <IntroVideoOverlay onFinish={handleIntroFinish} />
    {/if}

    {#if gameUI.isMobileLayout && gameUI.isPortraitOnMobile}
      <div
        class="portrait-rotate-overlay"
        role="dialog"
        aria-modal="true"
        aria-label="Girar dispositivo a horizontal"
      >
        <div class="portrait-rotate-card">
          <div class="portrait-rotate-icon" aria-hidden="true">📱</div>
          <h2 class="portrait-rotate-title">Gira tu dispositivo a horizontal</h2>
          <p class="portrait-rotate-desc">
            LegacyX-GO funciona en orientación horizontal (landscape) para disfrutar toda la cancha
            y los controles multitouch.
          </p>
          <button
            type="button"
            class="portrait-rotate-btn"
            onclick={() => {
              void lockLandscapeOrientation();
              void enterImmersiveMode();
            }}
          >
            Bloquear Horizontal y Pantalla Completa
          </button>
        </div>
      </div>
    {/if}
  {/if}
</div>

<style>
  .play-shell-root {
    position: relative;
    width: 100vw;
    height: 100vh;
    height: 100dvh;
    margin: 0;
    padding: 0;
    background-color: #050811;
    color: #dde2f1;
    overflow: hidden;
    overscroll-behavior: none;
    user-select: none;
    -webkit-tap-highlight-color: transparent;
    font-family:
      'Space Grotesk',
      -apple-system,
      BlinkMacSystemFont,
      'Segoe UI',
      Roboto,
      sans-serif;
  }

  .canvas-layer {
    position: absolute;
    inset: 0;
    z-index: 0;
    touch-action: none;
  }

  canvas {
    display: block;
    width: 100%;
    height: 100%;
    background-color: #050811;
    touch-action: none;
  }

  .ui-layer {
    position: absolute;
    inset: 0;
    z-index: 10;
    pointer-events: none;
  }

  .ui-layer.mobile-safe {
    padding: env(safe-area-inset-top, 0px) env(safe-area-inset-right, 0px)
      env(safe-area-inset-bottom, 0px) env(safe-area-inset-left, 0px);
    box-sizing: border-box;
  }

  .portrait-rotate-overlay {
    position: fixed;
    inset: 0;
    z-index: 9999;
    display: flex;
    align-items: center;
    justify-content: center;
    padding: 24px;
    background: rgba(5, 8, 17, 0.96);
    pointer-events: auto;
  }

  .portrait-rotate-card {
    max-width: 340px;
    width: 100%;
    padding: 24px 20px;
    border-radius: 16px;
    border: 1px solid rgba(0, 229, 255, 0.35);
    background: linear-gradient(160deg, rgba(14, 21, 38, 0.98), rgba(7, 11, 22, 0.98));
    box-shadow: 0 18px 42px rgba(0, 0, 0, 0.65);
    text-align: center;
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 12px;
  }

  .portrait-rotate-icon {
    font-size: 40px;
    line-height: 1;
    transform: rotate(-90deg);
    filter: drop-shadow(0 0 12px rgba(0, 229, 255, 0.45));
  }

  .portrait-rotate-title {
    margin: 0;
    font-size: 1.15rem;
    font-weight: 700;
    color: #f3f7ff;
    letter-spacing: 0.02em;
  }

  .portrait-rotate-desc {
    margin: 0;
    font-family: 'Chivo', sans-serif;
    font-size: 0.88rem;
    line-height: 1.45;
    color: #9eb0cf;
  }

  .portrait-rotate-btn {
    margin-top: 4px;
    width: 100%;
    min-height: 44px;
    padding: 10px 16px;
    border-radius: 10px;
    border: 1px solid rgba(0, 229, 255, 0.6);
    background: linear-gradient(135deg, rgba(0, 229, 255, 0.2), rgba(0, 145, 234, 0.25));
    color: #e6fbff;
    font-family: 'Space Grotesk', sans-serif;
    font-size: 0.88rem;
    font-weight: 700;
    cursor: pointer;
    touch-action: manipulation;
  }

  .portrait-rotate-btn:active {
    transform: scale(0.98);
  }

  .native-oauth-bridge {
    position: fixed;
    inset: 0;
    z-index: 9800;
    display: flex;
    align-items: center;
    justify-content: center;
    padding: 20px;
    background: #050811;
    pointer-events: auto;
  }

  .native-oauth-card {
    width: min(360px, 92vw);
    padding: 24px 20px;
    border-radius: 16px;
    border: 1px solid rgba(0, 229, 255, 0.35);
    background: rgba(11, 18, 32, 0.96);
    text-align: center;
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 10px;
  }

  .native-oauth-card img {
    border-radius: 12px;
  }

  .native-oauth-card h2 {
    margin: 0;
    font-size: 1.08rem;
    color: #f8fafc;
  }

  .native-oauth-card p {
    margin: 0;
    font-size: 0.85rem;
    color: #94a3b8;
  }

  .native-oauth-return-btn {
    margin-top: 6px;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    min-height: 44px;
    padding: 0 18px;
    border-radius: 10px;
    background: #00e5ff;
    color: #04101b;
    font-weight: 700;
    font-size: 0.88rem;
    text-decoration: none;
  }
</style>
