import { Capacitor, registerPlugin } from '@capacitor/core';

export const PLAY_GAMES_PROJECT_ID = '565859365333';

export const PLAY_GAMES_ACHIEVEMENTS = {
  FIRST_GOAL: 'CgkI1ePi_rsQEAIQAQ',
  FIRST_VICTORY: 'CgkI1ePi_rsQEAIQAg',
  CLUB_SPIRIT: 'CgkI1ePi_rsQEAIQAw',
  RANKED_COMPETITOR: 'CgkI1ePi_rsQEAIQBA',
  PITCH_VETERAN: 'CgkI1ePi_rsQEAIQBQ'
} as const;

export const PLAY_GAMES_LEADERBOARDS = {
  GLOBAL_ELO: 'CgkI1ePi_rsQEAIQBg',
  CAREER_GOALS: 'CgkI1ePi_rsQEAIQBw'
} as const;

export interface PlayGamesPluginContract {
  isSignedIn(): Promise<{ signedIn: boolean }>;
  signIn(): Promise<{ signedIn: boolean }>;
  unlockAchievement(options: { id: string }): Promise<void>;
  incrementAchievement(options: { id: string; steps: number }): Promise<void>;
  submitScore(options: { leaderboardId: string; score: number }): Promise<void>;
  showAchievements(): Promise<void>;
  showLeaderboards(): Promise<void>;
}

export interface PlayGamesProgressInput {
  elo?: number;
  goals?: number;
  wins?: number;
  matchesPlayed?: number;
  hasClub?: boolean;
}

let cachedPlugin: PlayGamesPluginContract | null = null;

function getPlugin(): PlayGamesPluginContract | null {
  if (!isPlayGamesAvailable()) return null;
  if (!cachedPlugin) {
    cachedPlugin = registerPlugin<PlayGamesPluginContract>('PlayGames');
  }
  return cachedPlugin;
}

const unlockedInSession = new Set<string>();
const submittedScoresInSession = new Map<string, number>();

export function isPlayGamesAvailable(): boolean {
  try {
    return Capacitor.isNativePlatform() && Capacitor.getPlatform() === 'android';
  } catch {
    return false;
  }
}

export function __resetPlayGamesSyncStateForTest(): void {
  unlockedInSession.clear();
  submittedScoresInSession.clear();
  cachedPlugin = null;
}

async function ensureSignedIn(plugin: PlayGamesPluginContract): Promise<boolean> {
  try {
    const status = await plugin.isSignedIn();
    if (status?.signedIn) return true;
    const retry = await plugin.signIn();
    return Boolean(retry?.signedIn);
  } catch {
    return false;
  }
}

async function unlockOnce(plugin: PlayGamesPluginContract, achievementId: string): Promise<void> {
  if (unlockedInSession.has(achievementId)) return;
  unlockedInSession.add(achievementId);
  try {
    await plugin.unlockAchievement({ id: achievementId });
  } catch {
    unlockedInSession.delete(achievementId);
  }
}

async function submitIfHigher(
  plugin: PlayGamesPluginContract,
  leaderboardId: string,
  rawScore: number
): Promise<void> {
  const score = Math.floor(rawScore);
  if (!Number.isFinite(score) || score <= 0) return;
  const prev = submittedScoresInSession.get(leaderboardId);
  if (prev !== undefined && score <= prev) return;
  submittedScoresInSession.set(leaderboardId, score);
  try {
    await plugin.submitScore({ leaderboardId, score });
  } catch {
    if (prev === undefined) {
      submittedScoresInSession.delete(leaderboardId);
    } else {
      submittedScoresInSession.set(leaderboardId, prev);
    }
  }
}

export async function syncPlayGamesProgress(input: PlayGamesProgressInput): Promise<void> {
  const plugin = getPlugin();
  if (!plugin) return;
  const signedIn = await ensureSignedIn(plugin);
  if (!signedIn) return;

  const jobs: Promise<void>[] = [];

  if (typeof input.goals === 'number' && input.goals >= 1) {
    jobs.push(unlockOnce(plugin, PLAY_GAMES_ACHIEVEMENTS.FIRST_GOAL));
    jobs.push(submitIfHigher(plugin, PLAY_GAMES_LEADERBOARDS.CAREER_GOALS, input.goals));
  }
  if (typeof input.wins === 'number' && input.wins >= 1) {
    jobs.push(unlockOnce(plugin, PLAY_GAMES_ACHIEVEMENTS.FIRST_VICTORY));
  }
  if (input.hasClub) {
    jobs.push(unlockOnce(plugin, PLAY_GAMES_ACHIEVEMENTS.CLUB_SPIRIT));
  }
  if (typeof input.elo === 'number' && input.elo > 0) {
    jobs.push(submitIfHigher(plugin, PLAY_GAMES_LEADERBOARDS.GLOBAL_ELO, input.elo));
    if (input.elo >= 1100) {
      jobs.push(unlockOnce(plugin, PLAY_GAMES_ACHIEVEMENTS.RANKED_COMPETITOR));
    }
  }

  await Promise.allSettled(jobs);
}

export async function onPlayGamesMatchCompleted(): Promise<void> {
  const plugin = getPlugin();
  if (!plugin) return;
  const signedIn = await ensureSignedIn(plugin);
  if (!signedIn) return;
  try {
    await plugin.incrementAchievement({
      id: PLAY_GAMES_ACHIEVEMENTS.PITCH_VETERAN,
      steps: 1
    });
  } catch {
    // Non-fatal
  }
}

export async function openPlayGamesAchievements(): Promise<void> {
  const plugin = getPlugin();
  if (!plugin) return;
  const signedIn = await ensureSignedIn(plugin);
  if (!signedIn) return;
  try {
    await plugin.showAchievements();
  } catch {
    // Non-fatal
  }
}

export async function openPlayGamesLeaderboards(): Promise<void> {
  const plugin = getPlugin();
  if (!plugin) return;
  const signedIn = await ensureSignedIn(plugin);
  if (!signedIn) return;
  try {
    await plugin.showLeaderboards();
  } catch {
    // Non-fatal
  }
}
