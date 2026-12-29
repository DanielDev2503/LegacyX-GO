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

const GLOBALS_SYM = Symbol.for('legacyx.vitest.initialGlobals');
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

function getInitialGlobals(): Record<string, PropertyDescriptor | undefined> {
  const existing = (globalThis as Record<symbol, unknown>)[GLOBALS_SYM] as
    | Record<string, PropertyDescriptor | undefined>
    | undefined;
  if (existing) return existing;

  const captured: Record<string, PropertyDescriptor | undefined> = {};
  for (const key of GLOBAL_KEYS) {
    captured[key] = Object.getOwnPropertyDescriptor(globalThis, key);
  }
  (globalThis as Record<symbol, unknown>)[GLOBALS_SYM] = captured;
  return captured;
}

const initialGlobals = getInitialGlobals();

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

  // Clear legacy atom subscribers (e.g. un-destroyed TeamSelectModal / RoomLobby instances)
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

  // Clear callbacks that GameApp or UI tests may attach to the gameUI singleton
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

  // Restore core gameUI defaults so cross-file tests see fresh state
  gameUI.isHost = true;
  gameUI.isAdmin = false;
  gameUI.isPracticeMode = false;
  gameUI.fsmPhase = 'STOPPED';
  gameUI.matchPhase = 0;
  gameUI.activeModal = 'NONE';
  gameUI.setAuthStatusReader(() => Boolean(userProfile.isAuthenticated && !userProfile.isGuest));
  gameUI.setViewportEnvironment(1280, 720, false, false, false, false);
  gameUI.settings = { ...DEFAULT_SETTINGS };

  // Reset userProfile auth and leaderboard caches
  userProfile.isAuthenticated = false;
  userProfile.isGuest = true;
  userProfile.id = null;
  userProfile.jwt = null;
  userProfile.refreshToken = null;
  userProfile.email = '';
  userProfile.username = '';
  userProfile.role = 'jugador';
  userProfile.isVerified = false;
  userProfile.leaderboardCategory = 'elo';
  userProfile.leaderboard = [];
  userProfile.leaderboardByCategory = { elo: [], goals: [], assists: [], saves: [] };
  userProfile.leaderboardLoadedByCategory = { elo: false, goals: false, assists: false, saves: false };
  (userProfile as any).leaderboardFetchedAt = { elo: 0, goals: 0, assists: 0, saves: 0 };
  (userProfile as any).leaderboardInFlight = {};

  // Reset chatStore then presenceStore so no stray PRESENCE_REQ is queued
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
