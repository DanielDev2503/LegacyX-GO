<script module lang="ts">
  let hasPlayedIntroThisPageLoad = false;
</script>

<script lang="ts">
  import { untrack, type Component } from 'svelte';
  import { resolveAnalyticsPlatform, trackEvent } from '../analytics/analytics.js';
  import { gameUI } from './state/gameUI.svelte.js';
  import { musicPlayer } from '../audio/MusicPlayer.svelte.js';
  import { gameApp } from '../net/GameApp.js';
  import { matchRecorder } from '../recorder/MatchRecorder.svelte.js';
  import { userProfile } from './state/userProfile.svelte.js';
  import { chatStore } from './state/ChatStore.svelte.js';
  import { presenceStore } from './state/PresenceStore.svelte.js';
  import { clubStore } from './state/ClubStore.svelte.js';
  import {
    lockLandscapeOrientation,
    enterImmersiveMode,
    setHostWakeLock
  } from '../controllers/MobileRuntime.js';
  import {
    initNativeOAuthBridge,
    type NativeOAuthBridgeMode
  } from '../controllers/PlayOAuthBridgeController.js';
  import {
    bindGamepadDetection,
    bindInviteUrlSync,
    bindPlayMobileRuntime
  } from '../controllers/PlayShellRuntimeController.js';
  import { mountPlayGameSession } from '../controllers/PlayGameSessionController.js';
  import Gatekeeper from './screens/Gatekeeper.svelte';
  import LegalModal from './modals/LegalModal.svelte';
  import IntroVideoOverlay from './components/IntroVideoOverlay.svelte';
  import TestAdOverlay from './components/ads/TestAdOverlay.svelte';
  import { adManager } from '../ads/AdManager.svelte.js';
  import GlobalTooltip from './components/GlobalTooltip.svelte';
  import PlayerCardPopover from './components/PlayerCardPopover.svelte';
  import { engineTutorialController } from '../game/EngineTutorialController.svelte.js';
  import { parseLegalDocFromLocation } from '../legal/legalContent.js';
  import { hasPlayDeepLinkParams } from '../routing/appRoutes.js';
  import { i18nState } from '../i18n/locale.svelte.js';
  import { bootstrapGameplayI18n } from '../i18n/gameplayBootstrap.js';
  bootstrapGameplayI18n();
  $effect(() => {
    void i18nState.locale;
    void i18nState.loadGameplayNamespaces();
  });
  type AnyComponentModule = { default: Component<any> };
  const lazyComponentCache = new Map<string, Promise<AnyComponentModule>>();
  function loadLazyComponent(
    key: string,
    loader: () => Promise<AnyComponentModule>
  ): Promise<AnyComponentModule> {
    let pending = lazyComponentCache.get(key);
    if (!pending) {
      pending = loader();
      lazyComponentCache.set(key, pending);
    }
    return pending;
  }
  const { onNavigate }: { onNavigate?: (href: string) => void } = $props();
  let showIntroOverlay = $state<boolean>(false);
  let nativeOAuthBridgeMode = $state<NativeOAuthBridgeMode>('none');
  let nativeOAuthDeepLink = $state<string>('');
  let roomEnteredAtMs = 0;
  let prevScreenForAds: string = gameUI.currentScreen;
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
    const bridge = initNativeOAuthBridge();
    nativeOAuthBridgeMode = bridge.mode;
    nativeOAuthDeepLink = bridge.deepLink;
    if (!bridge.active) {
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

  $effect(() => bindGamepadDetection());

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

  $effect(() => bindInviteUrlSync());
  $effect(() => untrack(() => bindPlayMobileRuntime()));

  $effect(() => {
    const shouldKeepAwake = gameUI.currentScreen === 'IN_GAME' && gameUI.isHost;
    void setHostWakeLock(shouldKeepAwake, 'app-host');
    return () => {
      void setHostWakeLock(false, 'app-host');
    };
  });

  $effect(() => {
    if (gameUI.currentScreen !== 'IN_GAME' || !canvasRef) return;
    return untrack(() => mountPlayGameSession(canvasRef!, syncRecordedModifierRadii));
  });
</script>

<div class="play-shell-root">
  {#if nativeOAuthBridgeMode !== 'none'}
    <div class="native-oauth-bridge" data-testid="native-oauth-bridge">
      <div class="native-oauth-card">
        <img src="/icons/logo-72.webp" alt="LegacyX-GO" width="52" height="52" />
        {#if nativeOAuthBridgeMode === 'starting'}
          <h2>{i18nState.gatekeeper?.googleLoading ?? 'Conectando con Google...'}</h2>
          <p>{i18nState.t.loader.startingPitch}</p>
        {:else}
          <h2>{i18nState.gatekeeper?.accountTitle ?? 'Sesión verificada'}</h2>
          <p>{i18nState.t.loader.loading}</p>
          <a href={nativeOAuthDeepLink} class="native-oauth-return-btn">LegacyX-GO</a>
        {/if}
      </div>
    </div>
  {:else}
    {#if gameUI.currentScreen === 'IN_GAME'}
      <div class="canvas-layer">
        <canvas bind:this={canvasRef}></canvas>
      </div>
    {/if}

    <div class="ui-layer" class:mobile-safe={gameUI.isMobileLayout}>
      {#if gameUI.currentScreen === 'GATEKEEPER'}
        <Gatekeeper />
      {:else if gameUI.currentScreen === 'LOBBY'}
        {#await loadLazyComponent('LOBBY', () => import('./screens/Lobby.svelte')) then Mod}
          <Mod.default />
        {/await}
      {:else if gameUI.currentScreen === 'ROOM_CREATOR'}
        {#await loadLazyComponent('ROOM_CREATOR', () => import('./screens/RoomCreator.svelte')) then Mod}
          <Mod.default />
        {/await}
      {:else if gameUI.currentScreen === 'IN_GAME'}
        {#await loadLazyComponent('IN_GAME_HUD', () => import('./hud/InGameHUD.svelte')) then Mod}
          <Mod.default />
        {/await}
        {#if gameUI.isTutorialMode}
          {#await loadLazyComponent('TUTORIAL_HUD', () => import('./hud/TutorialHudOverlay.svelte')) then Mod}
            <Mod.default
              onExit={() => {
                engineTutorialController.stop();
                gameUI.leaveRoom();
              }}
              onGoPractice={() => {
                engineTutorialController.stop();
                gameUI.enterPracticeMode('mediano');
              }}
            />
          {/await}
        {/if}
      {/if}

      {#if !gameUI.isHudEditorOpen}
        {#if gameUI.activeModal === 'PHYSICS_MODIFIERS' || gameUI.activeModal === 'physics' || gameUI.activeModal === 'MODIFIERS'}
          {#await loadLazyComponent('PHYSICS_MODIFIERS', () => import('./modals/PhysicsModal.svelte')) then Mod}
            <Mod.default />
          {/await}
        {:else if gameUI.activeModal === 'TEAM_MANAGEMENT' || gameUI.activeModal === 'teamSelect' || gameUI.activeModal === 'TEAM_SELECT' || gameUI.activeModal === 'STATS' || gameUI.activeModal === 'stats'}
          {#await loadLazyComponent('TEAM_MANAGEMENT', () => import('./modals/TeamSelectModal.svelte')) then Mod}
            <Mod.default />
          {/await}
        {:else if gameUI.activeModal === 'STADIUM_SELECTOR' || gameUI.activeModal === 'stadiumSelect' || gameUI.activeModal === 'STADIUM_SELECT'}
          {#await loadLazyComponent('STADIUM_SELECTOR', () => import('./modals/StadiumSelectModal.svelte')) then Mod}
            <Mod.default />
          {/await}
        {:else if gameUI.activeModal === 'SETTINGS' || gameUI.activeModal === 'settings'}
          {#await loadLazyComponent('SETTINGS', () => import('./modals/SettingsModal.svelte')) then Mod}
            <Mod.default />
          {/await}
        {:else if gameUI.activeModal === 'KEYBINDS' || gameUI.activeModal === 'keybinds'}
          {#await loadLazyComponent('KEYBINDS', () => import('./modals/KeybindModal.svelte')) then Mod}
            <Mod.default />
          {/await}
        {:else if gameUI.activeModal === 'REPLAY_VIEWER' || gameUI.activeModal === 'replayViewer'}
          {#await loadLazyComponent('REPLAY_VIEWER', () => import('./modals/ReplayViewerModal.svelte')) then Mod}
            <Mod.default />
          {/await}
        {/if}
      {/if}

      <LegalModal />
      <GlobalTooltip />
      <PlayerCardPopover />

      {#if gameUI.isProfileEditorOpen}
        {#await loadLazyComponent('PROFILE_EDITOR', () => import('./modals/ProfileEditorModal.svelte')) then Mod}
          <Mod.default />
        {/await}
      {/if}
      {#if gameUI.isInventoryModalOpen}
        {#await loadLazyComponent('INVENTORY', () => import('./modals/InventoryModal.svelte')) then Mod}
          <Mod.default />
        {/await}
      {/if}

      <TestAdOverlay />
    </div>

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
          <h2 class="portrait-rotate-title">
            {i18nState.locale === 'en'
              ? 'Rotate your device to landscape'
              : i18nState.locale === 'pt'
                ? 'Gire seu dispositivo para horizontal'
                : 'Gira tu dispositivo a horizontal'}
          </h2>
          <p class="portrait-rotate-desc">
            {i18nState.locale === 'en'
              ? 'LegacyX-GO plays best in landscape orientation.'
              : i18nState.locale === 'pt'
                ? 'LegacyX-GO funciona melhor na orientação horizontal.'
                : 'LegacyX-GO funciona en orientación horizontal (landscape).'}
          </p>
          <button
            type="button"
            class="portrait-rotate-btn"
            onclick={() => {
              void lockLandscapeOrientation();
              void enterImmersiveMode();
            }}
          >
            {i18nState.locale === 'en'
              ? 'Lock Landscape'
              : i18nState.locale === 'pt'
                ? 'Bloquear Horizontal'
                : 'Bloquear Horizontal'}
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
