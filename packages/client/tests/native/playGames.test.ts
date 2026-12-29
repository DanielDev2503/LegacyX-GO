import { beforeEach, describe, expect, it, vi } from 'vitest';

const mockPlugin = {
  isSignedIn: vi.fn(),
  signIn: vi.fn(),
  unlockAchievement: vi.fn(),
  incrementAchievement: vi.fn(),
  submitScore: vi.fn(),
  showAchievements: vi.fn(),
  showLeaderboards: vi.fn()
};

const mockCapacitor = {
  isNativePlatform: vi.fn(() => false),
  getPlatform: vi.fn(() => 'web')
};

vi.mock('@capacitor/core', () => ({
  Capacitor: mockCapacitor,
  registerPlugin: vi.fn(() => mockPlugin)
}));

const playGamesMod = await import('../../src/native/playGames.js');

describe('playGames native bridge', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    playGamesMod.__resetPlayGamesSyncStateForTest();
    mockCapacitor.isNativePlatform.mockReturnValue(false);
    mockCapacitor.getPlatform.mockReturnValue('web');
    mockPlugin.isSignedIn.mockResolvedValue({ signedIn: true });
    mockPlugin.signIn.mockResolvedValue({ signedIn: true });
    mockPlugin.unlockAchievement.mockResolvedValue(undefined);
    mockPlugin.incrementAchievement.mockResolvedValue(undefined);
    mockPlugin.submitScore.mockResolvedValue(undefined);
    mockPlugin.showAchievements.mockResolvedValue(undefined);
    mockPlugin.showLeaderboards.mockResolvedValue(undefined);
  });

  it('is a safe no-op on web', async () => {
    expect(playGamesMod.isPlayGamesAvailable()).toBe(false);
    await playGamesMod.syncPlayGamesProgress({ elo: 1250, goals: 5, wins: 2, hasClub: true });
    await playGamesMod.onPlayGamesMatchCompleted();
    await playGamesMod.openPlayGamesAchievements();
    await playGamesMod.openPlayGamesLeaderboards();
    expect(mockPlugin.isSignedIn).not.toHaveBeenCalled();
    expect(mockPlugin.unlockAchievement).not.toHaveBeenCalled();
    expect(mockPlugin.submitScore).not.toHaveBeenCalled();
  });

  it('unlocks achievements and submits leaderboards on Android with deduplication', async () => {
    mockCapacitor.isNativePlatform.mockReturnValue(true);
    mockCapacitor.getPlatform.mockReturnValue('android');
    expect(playGamesMod.isPlayGamesAvailable()).toBe(true);

    await playGamesMod.syncPlayGamesProgress({ elo: 1120, goals: 3, wins: 1, hasClub: true });

    expect(mockPlugin.unlockAchievement).toHaveBeenCalledWith({
      id: playGamesMod.PLAY_GAMES_ACHIEVEMENTS.FIRST_GOAL
    });
    expect(mockPlugin.unlockAchievement).toHaveBeenCalledWith({
      id: playGamesMod.PLAY_GAMES_ACHIEVEMENTS.FIRST_VICTORY
    });
    expect(mockPlugin.unlockAchievement).toHaveBeenCalledWith({
      id: playGamesMod.PLAY_GAMES_ACHIEVEMENTS.CLUB_SPIRIT
    });
    expect(mockPlugin.unlockAchievement).toHaveBeenCalledWith({
      id: playGamesMod.PLAY_GAMES_ACHIEVEMENTS.RANKED_COMPETITOR
    });
    expect(mockPlugin.submitScore).toHaveBeenCalledWith({
      leaderboardId: playGamesMod.PLAY_GAMES_LEADERBOARDS.GLOBAL_ELO,
      score: 1120
    });
    expect(mockPlugin.submitScore).toHaveBeenCalledWith({
      leaderboardId: playGamesMod.PLAY_GAMES_LEADERBOARDS.CAREER_GOALS,
      score: 3
    });

    mockPlugin.unlockAchievement.mockClear();
    mockPlugin.submitScore.mockClear();

    // Same or lower values should not re-submit
    await playGamesMod.syncPlayGamesProgress({ elo: 1090, goals: 3, wins: 1, hasClub: true });
    expect(mockPlugin.unlockAchievement).not.toHaveBeenCalled();
    expect(mockPlugin.submitScore).not.toHaveBeenCalled();

    // Higher score submits again
    await playGamesMod.syncPlayGamesProgress({ elo: 1185, goals: 6 });
    expect(mockPlugin.submitScore).toHaveBeenCalledTimes(2);
    expect(mockPlugin.submitScore).toHaveBeenCalledWith({
      leaderboardId: playGamesMod.PLAY_GAMES_LEADERBOARDS.GLOBAL_ELO,
      score: 1185
    });
    expect(mockPlugin.submitScore).toHaveBeenCalledWith({
      leaderboardId: playGamesMod.PLAY_GAMES_LEADERBOARDS.CAREER_GOALS,
      score: 6
    });
  });

  it('increments Pitch Veteran on completed match and opens native UI overlays', async () => {
    mockCapacitor.isNativePlatform.mockReturnValue(true);
    mockCapacitor.getPlatform.mockReturnValue('android');

    await playGamesMod.onPlayGamesMatchCompleted();
    expect(mockPlugin.incrementAchievement).toHaveBeenCalledWith({
      id: playGamesMod.PLAY_GAMES_ACHIEVEMENTS.PITCH_VETERAN,
      steps: 1
    });

    await playGamesMod.openPlayGamesAchievements();
    await playGamesMod.openPlayGamesLeaderboards();
    expect(mockPlugin.showAchievements).toHaveBeenCalledTimes(1);
    expect(mockPlugin.showLeaderboards).toHaveBeenCalledTimes(1);
  });
});
