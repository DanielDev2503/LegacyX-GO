import { resolveAnalyticsPlatform, trackEvent } from '../analytics/analytics.js';
import { gameUI } from '../ui/state/gameUI.svelte.js';
import { gameApp } from '../net/GameApp.js';
import { findActiveGamepad } from './InputManager.js';
import { userProfile } from '../ui/state/userProfile.svelte.js';
import {
  initMobileRuntime,
  lockLandscapeOrientation,
  enterImmersiveMode,
  closeInAppBrowser
} from './MobileRuntime.js';
import { isNativeCapacitorRuntime } from './PlayOAuthBridgeController.js';
import { isEmbeddedAppRuntime } from '../routing/appRoutes.js';

export function bindGamepadDetection(): () => void {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') {
    return () => {};
  }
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
}

export function bindInviteUrlSync(): () => void {
  if (typeof window === 'undefined') return () => {};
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
}

export function bindPlayMobileRuntime(): () => void {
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
        /\/room\/([A-Za-z0-9_-]{3,64})(?:[/?#]|$)/i.exec(clean) ||
        /[#?&]room=([A-Za-z0-9_-]{3,64})(?:[&#]|$)/i.exec(clean);
      if (roomMatch?.[1]) {
        const roomId = roomMatch[1].trim();
        gameUI.pendingInviteRoomId = roomId;
        gameUI.persistPendingInviteRoomId(roomId);
        const isLoggedAccount = Boolean(userProfile.isAuthenticated && !userProfile.isGuest);
        const hasActiveGuestSession = Boolean(
          userProfile.isGuest &&
          gameUI.nickname.trim().length > 0 &&
          gameUI.currentScreen !== 'GATEKEEPER'
        );
        if (isLoggedAccount || hasActiveGuestSession) {
          if (gameApp.currentRoomId && gameApp.currentRoomId !== roomId) {
            gameApp.leaveCurrentRoom();
          } else if (gameUI.currentScreen === 'IN_GAME' && !gameApp.currentRoomId) {
            gameApp.teardownNetworkSession();
          }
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
}
