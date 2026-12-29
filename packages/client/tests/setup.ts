import '@testing-library/jest-dom/vitest';
import { afterAll, vi } from 'vitest';
import { gameUI, DEFAULT_SETTINGS } from '../src/ui/state/gameUI.svelte.js';
import { userProfile } from '../src/ui/state/userProfile.svelte.js';
import { presenceStore } from '../src/ui/state/PresenceStore.svelte.js';
import { chatStore } from '../src/ui/state/ChatStore.svelte.js';
import { clearPitchEmotes } from '../src/renderer/DiscRenderer.js';
import {
  $matchPhase,
  $score,
  $timer,
  $subStateTimer,
  $ping,
  $players,
  $gameConfig,
  $roomConfig
} from '../src/controllers/stores/gameStore.js';

const GLOBAL_KEYS = [
  'document',
  'window',
  'localStorage',
  'sessionStorage',
  'RTCPeerConnection',
  'WebSocket',
  'fetch',
  'AudioContext'
] as const;

const initialGlobals: Record<string, PropertyDescriptor | undefined> = {};
for (const key of GLOBAL_KEYS) {
  initialGlobals[key] = Object.getOwnPropertyDescriptor(globalThis, key);
}

if (typeof window !== 'undefined') {
  if (typeof window.matchMedia !== 'function') {
    Object.defineProperty(window, 'matchMedia', {
      writable: true,
      configurable: true,
      value: (query: string) => ({
        matches: false,
        media: query,
        onchange: null,
        addListener: () => {},
        removeListener: () => {},
        addEventListener: () => {},
        removeEventListener: () => {},
        dispatchEvent: () => false
      })
    });
  }

  if (typeof globalThis.ResizeObserver === 'undefined') {
    class MockResizeObserver {
      observe() {}
      unobserve() {}
      disconnect() {}
    }
    globalThis.ResizeObserver = MockResizeObserver as unknown as typeof ResizeObserver;
  }

  if (typeof HTMLCanvasElement !== 'undefined') {
    const noop = () => {};
    const mockGradient = () => ({ addColorStop: noop });
    const createMock2dContext = () => ({
      save: noop,
      restore: noop,
      beginPath: noop,
      closePath: noop,
      arc: noop,
      ellipse: noop,
      clip: noop,
      fill: noop,
      stroke: noop,
      moveTo: noop,
      lineTo: noop,
      quadraticCurveTo: noop,
      bezierCurveTo: noop,
      rect: noop,
      roundRect: noop,
      fillRect: noop,
      strokeRect: noop,
      clearRect: noop,
      translate: noop,
      rotate: noop,
      scale: noop,
      setTransform: noop,
      resetTransform: noop,
      setLineDash: noop,
      drawImage: noop,
      fillText: noop,
      strokeText: noop,
      measureText: (t: string) => ({ width: t.length * 7 }),
      createRadialGradient: mockGradient,
      createLinearGradient: mockGradient,
      createPattern: () => null,
      getImageData: () => ({ data: new Uint8ClampedArray(4), width: 1, height: 1 }),
      putImageData: noop,
      canvas: { width: 300, height: 150 }
    });

    Object.defineProperty(HTMLCanvasElement.prototype, 'getContext', {
      writable: true,
      configurable: true,
      value: function getContext(contextId: string) {
        if (contextId === '2d') {
          return createMock2dContext();
        }
        return null;
      }
    });
  }

  if (typeof Element !== 'undefined' && typeof Element.prototype.scrollIntoView !== 'function') {
    Element.prototype.scrollIntoView = () => {};
  }

  // Prevent happy-dom component mounts from making real HTTP requests to localhost:3000
  globalThis.fetch = (async () =>
    new Response(JSON.stringify({}), {
      status: 200,
      headers: { 'content-type': 'application/json' }
    })) as unknown as typeof fetch;
}

function restoreGlobals(): void {
  for (const key of GLOBAL_KEYS) {
    const desc = initialGlobals[key];
    if (desc) {
      Object.defineProperty(globalThis, key, desc);
    } else {
      delete (globalThis as Record<string, unknown>)[key];
    }
  }
}

function resetSingletons(): void {
  clearPitchEmotes();

  $matchPhase.clearSubscribers();
  $score.clearSubscribers();
  $timer.clearSubscribers();
  $subStateTimer.clearSubscribers();
  $ping.clearSubscribers();
  $players.clearSubscribers();
  $gameConfig.clearSubscribers();
  $roomConfig.clearSubscribers();
  $matchPhase.set(0);
  $score.set({ red: 0, blue: 0 });
  $players.set([]);

  gameUI.onLeaveRoom = null;
  gameUI.onRoomConfigChanged = null;
  gameUI.onAdminAction = null;
  gameUI.onProfileUpdated = null;
  gameUI.onPositionChange = null;
  gameUI.onAddBot = null;
  gameUI.onSetBotDifficulty = null;
  gameUI.onRemoveBot = null;
  gameUI.onClearTeam = null;
  gameUI.onSuperadminElevate = null;
  gameUI.onSimLagChanged = null;
  gameUI.onStadiumChanged = null;
  gameUI.onHudStateChange = undefined;
  gameUI.onStartMatch = null;
  gameUI.onStopMatch = null;
  gameUI.onSkipGoalReplay = null;
  gameUI.onChatSent = null;

  gameUI.isHost = true;
  gameUI.isAdmin = false;
  gameUI.isPracticeMode = false;
  gameUI.fsmPhase = 'STOPPED';
  gameUI.matchPhase = 0;
  gameUI.activeModal = 'NONE';
  gameUI.setAuthStatusReader(() => Boolean(userProfile.isAuthenticated && !userProfile.isGuest));
  gameUI.setViewportEnvironment(1280, 720, false, false, false, false);
  gameUI.settings = { ...DEFAULT_SETTINGS };

  userProfile.isAuthenticated = false;
  userProfile.isGuest = true;
  userProfile.id = null;
  userProfile.jwt = null;
  userProfile.refreshToken = null;
  userProfile.email = '';
  userProfile.username = '';
  userProfile.displayName = '';
  userProfile.role = 'jugador';
  userProfile.isVerified = false;
  userProfile.nameChanged = false;
  userProfile.onUsernameChanged = null;
  userProfile.userReplays = [];
  userProfile.isLoadingReplays = false;
  userProfile.authError = null;
  userProfile.authNotice = null;
  userProfile.leaderboardCategory = 'elo';
  userProfile.leaderboard = [];
  userProfile.leaderboardByCategory = { elo: [], goals: [], assists: [], saves: [] };
  userProfile.leaderboardLoadedByCategory = {
    elo: false,
    goals: false,
    assists: false,
    saves: false
  };
  (userProfile as any).leaderboardFetchedAt = { elo: 0, goals: 0, assists: 0, saves: 0 };
  (userProfile as any).leaderboardInFlight = {};
  (userProfile as any).serverLeaderboardApiAvailable = null;
  userProfile.seasonLeaderboardByCategory = { elo: [], goals: [], assists: [], saves: [] };
  userProfile.seasonLeaderboardLoadedByCategory = {
    elo: false,
    goals: false,
    assists: false,
    saves: false
  };
  (userProfile as any).seasonLeaderboardFetchedAt = { elo: 0, goals: 0, assists: 0, saves: 0 };
  (userProfile as any).seasonLeaderboardInFlight = {};

  chatStore.resetForTests();
  presenceStore.resetForTests();
}

afterAll(() => {
  try {
    vi.restoreAllMocks();
    vi.useRealTimers();
    resetSingletons();
  } finally {
    restoreGlobals();
  }
});
