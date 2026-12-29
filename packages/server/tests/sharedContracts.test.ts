import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { parseClientSignalMessage } from '@legacyx/core';
import { AuthService } from '../src/auth/AuthService.js';

function jsonResponse(payload: unknown, status: number = 200): Response {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { 'Content-Type': 'application/json' }
  });
}

describe('Shared @legacyx/core protocol contracts', () => {
  describe('parseClientSignalMessage', () => {
    it('accepts canonical uppercase client signaling messages', () => {
      const msg = parseClientSignalMessage({
        type: 'GLOBAL_CHAT_SEND',
        region: 'canal_1',
        text: 'Hola mundo'
      });
      expect(msg).not.toBeNull();
      expect(msg?.type).toBe('GLOBAL_CHAT_SEND');
      expect(msg?.rawType).toBe('GLOBAL_CHAT_SEND');
    });

    it('normalizes legacy lowercase aliases to uppercase while preserving rawType', () => {
      const aliases: Array<[string, string]> = [
        ['ping', 'PING'],
        ['pong', 'PONG'],
        ['room_list', 'ROOM_LIST'],
        ['list_rooms', 'LIST_ROOMS'],
        ['create_room', 'CREATE_ROOM'],
        ['register_host', 'REGISTER_HOST'],
        ['join_room', 'JOIN_ROOM'],
        ['leave_room', 'LEAVE_ROOM'],
        ['close_room', 'CLOSE_ROOM'],
        ['update_room', 'UPDATE_ROOM'],
        ['update_room_count', 'UPDATE_ROOM_COUNT'],
        ['offer', 'OFFER'],
        ['answer', 'ANSWER'],
        ['ice_candidate', 'ICE_CANDIDATE']
      ];

      for (const [wireType, expectedNormalized] of aliases) {
        const parsed = parseClientSignalMessage({ type: wireType });
        expect(parsed).not.toBeNull();
        expect(parsed?.type).toBe(expectedNormalized);
        expect(parsed?.rawType).toBe(wireType);
      }
    });

    it('rejects malformed, non-object, missing-type, and unknown payloads', () => {
      expect(parseClientSignalMessage(null)).toBeNull();
      expect(parseClientSignalMessage(undefined)).toBeNull();
      expect(parseClientSignalMessage('PING')).toBeNull();
      expect(parseClientSignalMessage(123)).toBeNull();
      expect(parseClientSignalMessage([])).toBeNull();
      expect(parseClientSignalMessage({})).toBeNull();
      expect(parseClientSignalMessage({ type: '' })).toBeNull();
      expect(parseClientSignalMessage({ type: 'UNKNOWN_EVENT_XYZ' })).toBeNull();
    });
  });

  describe('AuthService canonical camelCase serialization', () => {
    const prevUrl = process.env.SUPABASE_URL;
    const prevKey = process.env.SUPABASE_ANON_KEY;

    beforeEach(() => {
      process.env.SUPABASE_URL = 'https://example.supabase.co';
      process.env.SUPABASE_ANON_KEY = 'anon-key-test';
    });

    afterEach(() => {
      vi.restoreAllMocks();
      process.env.SUPABASE_URL = prevUrl;
      process.env.SUPABASE_ANON_KEY = prevKey;
    });

    it('serializes getLeaderboard entries and personalRank to canonical camelCase', async () => {
      vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
        const url = String(input);
        if (url.endsWith('/rest/v1/rpc/get_leaderboard_v3')) {
          return jsonResponse([
            {
              position: 1,
              player_id: 'u-1',
              username: 'Striker',
              metric_value: 1450,
              elo: 1450,
              avatar_url: 'https://cdn.example/a.png',
              avatar_preset_id: 'preset_pro',
              equipped_frame_id: 'frame_gold',
              equipped_tag_id: 'tag_mvp',
              level: 12,
              prestige: 1,
              season_id: 's1',
              season_name: 'Temporada 1'
            }
          ]);
        }
        if (url.endsWith('/rest/v1/rpc/get_player_rank_summary_v3')) {
          return jsonResponse([
            {
              player_id: 'u-2',
              rank_position: 9,
              elo: 1210,
              goals: 18,
              assists: 7,
              saves: 4
            }
          ]);
        }
        throw new Error(`Unexpected fetch URL: ${url}`);
      });

      const auth = new AuthService();
      const res = await auth.getLeaderboard('elo', 50, 'u-2', 'season');

      expect(res.seasonId).toBe('s1');
      expect(res.seasonName).toBe('Temporada 1');
      expect(res.entries).toHaveLength(1);
      expect(res.entries[0]).toEqual({
        position: 1,
        playerId: 'u-1',
        username: 'Striker',
        metricValue: 1450,
        elo: 1450,
        avatarUrl: 'https://cdn.example/a.png',
        avatarPresetId: 'preset_pro',
        equippedFrameId: 'frame_gold',
        equippedTagId: 'tag_mvp',
        level: 12,
        prestige: 1
      });
      expect('player_id' in res.entries[0]!).toBe(false);
      expect('metric_value' in res.entries[0]!).toBe(false);

      expect(res.personalRank).toEqual({
        playerId: 'u-2',
        position: 9,
        elo: 1210,
        goals: 18,
        assists: 7,
        saves: 4
      });
      expect('player_id' in (res.personalRank as unknown as Record<string, unknown>)).toBe(false);
    });

    it('serializes getPlayerCard and nested club to canonical camelCase', async () => {
      vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
        const url = String(input);
        if (url.endsWith('/rest/v1/rpc/get_player_card')) {
          return jsonResponse({
            found: true,
            id: 'u-99',
            username: 'CaptainX',
            display_name: 'Captain X',
            role: 'representante',
            is_verified: true,
            avatar_url: null,
            avatar_preset_id: 'preset_cyber_01',
            xp: 4200,
            level: 9,
            prestige: 2,
            equipped_frame_id: 'frame_neon',
            equipped_tag_id: 'tag_pro',
            allow_dm_from: 'all',
            club: {
              id: 'club-1',
              name: 'Legacy FC',
              acronym: 'LFC',
              crest_id: 'shield_dragon',
              role: 'captain'
            },
            elo: 1380,
            matches_played: 40,
            wins: 25,
            losses: 10,
            draws: 5,
            goals: 60,
            assists: 22,
            saves: 15,
            mvp_count: 8,
            achievements: ['first_win']
          });
        }
        throw new Error(`Unexpected fetch URL: ${url}`);
      });

      const auth = new AuthService();
      const card = await auth.getPlayerCard('u-99');

      expect(card).toEqual({
        found: true,
        id: 'u-99',
        username: 'CaptainX',
        displayName: 'Captain X',
        role: 'representante',
        isVerified: true,
        avatarUrl: null,
        avatarPresetId: 'preset_cyber_01',
        xp: 4200,
        level: 9,
        prestige: 2,
        equippedFrameId: 'frame_neon',
        equippedTagId: 'tag_pro',
        allowDmFrom: 'all',
        createdAt: null,
        club: {
          id: 'club-1',
          name: 'Legacy FC',
          acronym: 'LFC',
          crestId: 'shield_dragon',
          role: 'captain'
        },
        elo: 1380,
        matchesPlayed: 40,
        wins: 25,
        losses: 10,
        draws: 5,
        goals: 60,
        assists: 22,
        saves: 15,
        mvpCount: 8,
        achievements: ['first_win']
      });
    });
  });
});
