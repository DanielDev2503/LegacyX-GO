import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AuthService } from '../src/auth/AuthService.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const migrationPath = path.resolve(
  __dirname,
  '../../../supabase/migrations/20261229130000_phase2_composite_indexes_dm_club_rpcs.sql'
);

describe('Phase 2 composite indexes & DM / club leaderboard RPC migration', () => {
  it('defines the four idempotent composite B-tree indexes without duplicating direct_messages index', () => {
    expect(fs.existsSync(migrationPath)).toBe(true);
    const sql = fs.readFileSync(migrationPath, 'utf8');

    expect(sql).toMatch(
      /CREATE INDEX IF NOT EXISTS\s+idx_friendships_requester_status\s+ON\s+public\.friendships\s*\(\s*requester_id\s*,\s*status\s*\)\s*;/i
    );
    expect(sql).toMatch(
      /CREATE INDEX IF NOT EXISTS\s+idx_club_invites_invitee_status\s+ON\s+public\.club_invites\s*\(\s*invitee_id\s*,\s*status\s*\)\s*;/i
    );
    expect(sql).toMatch(
      /CREATE INDEX IF NOT EXISTS\s+idx_club_announcements_club_created\s+ON\s+public\.club_announcements\s*\(\s*club_id\s*,\s*created_at\s+DESC\s*\)\s*;/i
    );
    expect(sql).toMatch(
      /CREATE INDEX IF NOT EXISTS\s+idx_clubs_leaderboard_sort\s+ON\s+public\.clubs\s*\(\s*club_elo\s+DESC\s*,\s*wins\s+DESC\s*,\s*created_at\s+ASC\s*\)\s*;/i
    );

    // Must not create a duplicate index on public.direct_messages
    expect(sql).not.toMatch(/CREATE\s+(?:UNIQUE\s+)?INDEX[\s\S]*?ON\s+public\.direct_messages\b/i);
  });

  it('defines SECURITY DEFINER get_direct_messages RPC aligned with idx_direct_messages_pair_created', () => {
    const sql = fs.readFileSync(migrationPath, 'utf8');
    const fnMatch = sql.match(
      /CREATE OR REPLACE FUNCTION\s+public\.get_direct_messages\s*\([\s\S]*?\$function\$;/i
    );
    expect(fnMatch).not.toBeNull();
    const fnSql = fnMatch![0];

    expect(fnSql).toMatch(/p_peer_user_id\s+UUID/i);
    expect(fnSql).toMatch(/p_limit\s+INTEGER\s+DEFAULT\s+80/i);
    expect(fnSql).toMatch(/SECURITY DEFINER/i);
    expect(fnSql).toMatch(/SET\s+search_path\s+TO\s+'public'\s*,\s*'pg_temp'/i);
    expect(fnSql).toMatch(/auth\.uid\(\)/i);
    expect(fnSql).toMatch(/IF\s+v_uid\s+IS\s+NULL/i);
    expect(fnSql).toMatch(
      /LEAST\s*\(\s*GREATEST\s*\(\s*COALESCE\s*\(\s*p_limit\s*,\s*80\s*\)\s*,\s*1\s*\)\s*,\s*100\s*\)/i
    );
    expect(fnSql).toMatch(
      /LEAST\s*\(\s*dm\.sender_id\s*,\s*dm\.receiver_id\s*\)\s*=\s*LEAST\s*\(\s*v_uid\s*,\s*p_peer_user_id\s*\)/i
    );
    expect(fnSql).toMatch(
      /GREATEST\s*\(\s*dm\.sender_id\s*,\s*dm\.receiver_id\s*\)\s*=\s*GREATEST\s*\(\s*v_uid\s*,\s*p_peer_user_id\s*\)/i
    );
    expect(fnSql).toMatch(/ORDER BY\s+dm\.created_at\s+DESC/i);

    expect(sql).toMatch(
      /REVOKE ALL ON FUNCTION\s+public\.get_direct_messages\s*\(\s*uuid\s*,\s*integer\s*\)\s+FROM\s+PUBLIC\s*,\s*anon\s*;/i
    );
    expect(sql).toMatch(
      /GRANT EXECUTE ON FUNCTION\s+public\.get_direct_messages\s*\(\s*uuid\s*,\s*integer\s*\)\s+TO\s+authenticated\s*;/i
    );
  });

  it('replaces get_club_leaderboard with a bounded top-N query and preserves return columns & grants', () => {
    const sql = fs.readFileSync(migrationPath, 'utf8');
    const fnMatch = sql.match(
      /CREATE OR REPLACE FUNCTION\s+public\.get_club_leaderboard\s*\([\s\S]*?\$function\$;/i
    );
    expect(fnMatch).not.toBeNull();
    const fnSql = fnMatch![0];

    expect(fnSql).toMatch(/p_limit\s+INTEGER\s+DEFAULT\s+50/i);
    expect(fnSql).toMatch(/SECURITY DEFINER/i);
    expect(fnSql).toMatch(/SET\s+search_path\s+TO\s+'public'\s*,\s*'pg_temp'/i);
    expect(fnSql).toMatch(/WITH\s+top_clubs\s+AS\s*\(/i);
    expect(fnSql).toMatch(
      /ORDER BY\s+c\.club_elo\s+DESC\s*,\s*c\.wins\s+DESC\s*,\s*c\.created_at\s+ASC/i
    );
    expect(fnSql).toMatch(
      /LIMIT\s+LEAST\s*\(\s*GREATEST\s*\(\s*COALESCE\s*\(\s*p_limit\s*,\s*50\s*\)\s*,\s*1\s*\)\s*,\s*100\s*\)/i
    );
    expect(fnSql).toMatch(/FROM\s+public\.club_members\s+cm\s+WHERE\s+cm\.club_id\s*=\s*tc\.id/i);
    expect(fnSql).not.toMatch(/GROUP BY\s+c\.id/i);

    for (const col of [
      'club_id UUID',
      'name VARCHAR(24)',
      'acronym VARCHAR(4)',
      'crest_id TEXT',
      'primary_color TEXT',
      'accent_color TEXT',
      'club_elo INTEGER',
      'matches_played INTEGER',
      'wins INTEGER',
      'member_count BIGINT'
    ]) {
      expect(fnSql).toContain(col);
    }

    expect(sql).toMatch(
      /GRANT EXECUTE ON FUNCTION\s+public\.get_club_leaderboard\s*\(\s*integer\s*\)\s+TO\s+anon\s*,\s*authenticated\s*;/i
    );
  });
});

describe('AuthService.fetchDirectMessages RPC integration', () => {
  const originalFetch = globalThis.fetch;

  afterEach(() => {
    globalThis.fetch = originalFetch;
    vi.restoreAllMocks();
  });

  it('calls get_direct_messages RPC with user accessToken, reverses rows into ascending order, and attaches senderUsername', async () => {
    const svc = new AuthService();
    const myId = '11111111-1111-4111-8111-111111111111';
    const peerId = '22222222-2222-4222-8222-222222222222';
    const token = 'user-jwt-token-123';

    vi.spyOn(svc, 'verifySession').mockResolvedValue({
      id: myId,
      username: 'PlayerOne',
      displayName: 'PlayerOne',
      email: 'p1@example.com',
      role: 'jugador',
      isVerified: true,
      nameChanged: false,
      elo: 1000,
      matchesPlayed: 0,
      wins: 0,
      losses: 0,
      draws: 0,
      goals: 0,
      assists: 0,
      saves: 0,
      mvpCount: 0
    });

    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url.includes('/rest/v1/rpc/get_direct_messages')) {
        const headers = (init?.headers ?? {}) as Record<string, string>;
        expect(init?.method).toBe('POST');
        expect(headers.Authorization).toBe(`Bearer ${token}`);
        expect(JSON.parse(String(init?.body))).toEqual({
          p_peer_user_id: peerId,
          p_limit: 80
        });
        return new Response(
          JSON.stringify([
            {
              id: 'msg-2',
              sender_id: peerId,
              receiver_id: myId,
              content: 'second message',
              read_at: null,
              created_at: '2026-12-29T10:02:00.000Z'
            },
            {
              id: 'msg-1',
              sender_id: myId,
              receiver_id: peerId,
              content: 'first message',
              read_at: null,
              created_at: '2026-12-29T10:01:00.000Z'
            }
          ]),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }

      if (url.includes('/rest/v1/profiles')) {
        return new Response(JSON.stringify([{ id: peerId, username: 'PeerTwo' }]), {
          status: 200,
          headers: { 'Content-Type': 'application/json' }
        });
      }

      throw new Error(`Unexpected fetch URL: ${url}`);
    });

    globalThis.fetch = fetchMock as unknown as typeof fetch;

    const rows = await svc.fetchDirectMessages(token, peerId);

    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(rows).toEqual([
      {
        id: 'msg-1',
        sender_id: myId,
        receiver_id: peerId,
        content: 'first message',
        read_at: null,
        created_at: '2026-12-29T10:01:00.000Z',
        senderUsername: 'PlayerOne'
      },
      {
        id: 'msg-2',
        sender_id: peerId,
        receiver_id: myId,
        content: 'second message',
        read_at: null,
        created_at: '2026-12-29T10:02:00.000Z',
        senderUsername: 'PeerTwo'
      }
    ]);
  });

  it('returns an empty array when unauthenticated, peerUserId is invalid, or RPC fails', async () => {
    const svc = new AuthService();
    const myId = '11111111-1111-4111-8111-111111111111';
    const peerId = '22222222-2222-4222-8222-222222222222';

    expect(await svc.fetchDirectMessages(null, peerId)).toEqual([]);
    expect(await svc.fetchDirectMessages('', peerId)).toEqual([]);
    expect(await svc.fetchDirectMessages('tok', 'not-a-uuid')).toEqual([]);

    const verifySpy = vi.spyOn(svc, 'verifySession').mockResolvedValue(null);
    expect(await svc.fetchDirectMessages('expired-tok', peerId)).toEqual([]);

    verifySpy.mockResolvedValue({
      id: myId,
      username: 'PlayerOne',
      displayName: 'PlayerOne',
      email: 'p1@example.com',
      role: 'jugador',
      isVerified: true,
      nameChanged: false,
      elo: 1000,
      matchesPlayed: 0,
      wins: 0,
      losses: 0,
      draws: 0,
      goals: 0,
      assists: 0,
      saves: 0,
      mvpCount: 0
    });

    globalThis.fetch = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes('/rest/v1/rpc/get_direct_messages')) {
        return new Response(JSON.stringify({ message: 'RPC error' }), {
          status: 500,
          headers: { 'Content-Type': 'application/json' }
        });
      }
      return new Response(JSON.stringify([]), {
        status: 200,
        headers: { 'Content-Type': 'application/json' }
      });
    }) as unknown as typeof fetch;

    expect(await svc.fetchDirectMessages('valid-tok', peerId)).toEqual([]);
  });
});
