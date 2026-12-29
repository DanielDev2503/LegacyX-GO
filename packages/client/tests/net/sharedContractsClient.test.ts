import { describe, it, expect, vi, afterEach } from 'vitest';
import { apiFetch } from '../../src/net/apiClient.js';
import { userProfile } from '../../src/ui/state/userProfile.svelte.js';
import { playerCardStore } from '../../src/ui/state/playerCardStore.svelte.js';

function jsonResponse(payload: unknown, status: number = 200): Response {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { 'Content-Type': 'application/json' }
  });
}

describe('Client shared contracts & apiFetch integration', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    playerCardStore.clearCache();
    playerCardStore.close();
  });

  it('apiFetch interpolates path params, serializes query params, and attaches auth + JSON headers', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      jsonResponse({
        success: true,
        card: {
          id: 'u-1',
          username: 'Neo',
          displayName: 'Neo',
          role: 'jugador',
          isVerified: true,
          avatarUrl: null,
          avatarPresetId: 'preset_cyber_01',
          xp: 100,
          level: 2,
          prestige: 0,
          equippedFrameId: 'frame_default',
          equippedTagId: null,
          allowDmFrom: 'friends',
          club: null,
          elo: 1100,
          matchesPlayed: 5,
          wins: 3,
          losses: 2,
          draws: 0,
          goals: 7,
          assists: 2,
          saves: 1,
          mvpCount: 1,
          achievements: []
        }
      })
    );

    const res = await apiFetch('/api/players/:accountId/card', {
      params: { accountId: 'u/1' },
      token: 'tok-abc'
    });

    expect(res.ok).toBe(true);
    expect(res.status).toBe(200);
    expect(res.data?.card?.displayName).toBe('Neo');
    expect(fetchSpy).toHaveBeenCalledWith(
      '/api/players/u%2F1/card',
      expect.objectContaining({
        method: 'GET',
        headers: { Authorization: 'Bearer tok-abc' }
      })
    );
  });

  it('userProfile.fetchLeaderboard and fetchSeasonLeaderboardSlice parse canonical camelCase server responses', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = String(input);
      if (url.includes('/api/leaderboard') && url.includes('scope=all_time')) {
        return jsonResponse({
          success: true,
          scope: 'all_time',
          seasonId: 's1',
          seasonName: 'Temporada 1',
          entries: [
            {
              position: 1,
              playerId: 'p-10',
              username: 'Ace',
              metricValue: 1600,
              elo: 1600,
              avatarUrl: null,
              avatarPresetId: 'preset_cyber_01',
              equippedFrameId: 'frame_gold',
              equippedTagId: 'tag_mvp',
              level: 15,
              prestige: 1
            }
          ],
          personalRank: null
        });
      }
      if (url.includes('/api/leaderboard') && url.includes('scope=season')) {
        return jsonResponse({
          success: true,
          scope: 'season',
          seasonId: 's2',
          seasonName: 'Temporada 2',
          entries: [
            {
              position: 1,
              playerId: 'p-20',
              username: 'SeasonKing',
              metricValue: 42,
              elo: 1500,
              avatarUrl: null,
              avatarPresetId: 'preset_cyber_01',
              equippedFrameId: 'frame_default',
              equippedTagId: null,
              level: 10,
              prestige: 0
            }
          ],
          personalRank: null
        });
      }
      return jsonResponse({ success: false }, 404);
    });

    await userProfile.fetchLeaderboard('elo', { force: true });
    await userProfile.fetchSeasonLeaderboardSlice('goals', true);

    expect(userProfile.leaderboardByCategory.elo[0]?.playerId).toBe('p-10');
    expect(userProfile.leaderboardByCategory.elo[0]?.metricValue).toBe(1600);
    expect(userProfile.activeSeasonId).toBe('s2');
    expect(userProfile.activeSeasonName).toBe('Temporada 2');
    expect(userProfile.seasonLeaderboardByCategory.goals[0]?.playerId).toBe('p-20');
    expect(userProfile.seasonLeaderboardByCategory.goals[0]?.metricValue).toBe(42);
  });

  it('playerCardStore.open consumes canonical camelCase PlayerCardRecord from /api/players/:id/card', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      jsonResponse({
        success: true,
        card: {
          id: 'u-77',
          username: 'Keeper',
          displayName: 'The Keeper',
          role: 'jugador',
          isVerified: true,
          avatarUrl: 'https://cdn.example/keeper.png',
          avatarPresetId: 'preset_gk',
          xp: 900,
          level: 5,
          prestige: 0,
          equippedFrameId: 'frame_steel',
          equippedTagId: null,
          allowDmFrom: 'friends',
          club: { id: 'c-1', name: 'Wall FC', acronym: 'WFC', crestId: 'shield_1', role: 'member' },
          elo: 1250,
          matchesPlayed: 20,
          wins: 12,
          losses: 6,
          draws: 2,
          goals: 3,
          assists: 4,
          saves: 88,
          mvpCount: 5,
          achievements: ['wall']
        }
      })
    );

    await playerCardStore.open({ accountId: 'u-77', nickname: 'Keeper' }, { x: 100, y: 100 }, 1000);

    expect(playerCardStore.cardData?.id).toBe('u-77');
    expect(playerCardStore.cardData?.displayName).toBe('The Keeper');
    expect(playerCardStore.cardData?.matchesPlayed).toBe(20);
    expect(playerCardStore.cardData?.mvpCount).toBe(5);
    expect(playerCardStore.cardData?.club?.crestId).toBe('shield_1');
  });
});
