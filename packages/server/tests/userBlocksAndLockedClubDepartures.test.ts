import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AuthService } from '../src/auth/AuthService.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const migrationPath = path.resolve(
  __dirname,
  '../../../supabase/migrations/20261229120000_user_blocks_and_locked_club_departures.sql'
);

function extractFunctionSql(sql: string, fnName: string): string {
  const fnRegex = new RegExp(
    `CREATE OR REPLACE FUNCTION\\s+public\\.${fnName}\\s*\\([\\s\\S]*?\\$function\\$;`,
    'i'
  );
  const match = sql.match(fnRegex);
  expect(match, `Expected function definition for public.${fnName}`).not.toBeNull();
  return match![0];
}

describe('user_blocks table & locked club departures SQL migration', () => {
  it('creates public.user_blocks keyed by (blocker_id, blocked_id) and idempotently migrates blocked friendships before deleting them', () => {
    expect(fs.existsSync(migrationPath)).toBe(true);
    const sql = fs.readFileSync(migrationPath, 'utf8');

    expect(sql).toMatch(/CREATE TABLE IF NOT EXISTS\s+public\.user_blocks\s*\(/i);
    expect(sql).toMatch(/PRIMARY KEY\s*\(\s*blocker_id\s*,\s*blocked_id\s*\)/i);
    expect(sql).toMatch(/CHECK\s*\(\s*blocker_id\s*<>\s*blocked_id\s*\)/i);

    const backfillIdx = sql.search(
      /INSERT INTO\s+public\.user_blocks\s*\(\s*blocker_id\s*,\s*blocked_id[\s\S]*?FROM\s+public\.friendships[\s\S]*?WHERE\s+status\s*=\s*'blocked'[\s\S]*?ON CONFLICT\s*\(\s*blocker_id\s*,\s*blocked_id\s*\)\s*DO NOTHING/i
    );
    const deleteIdx = sql.search(
      /DELETE FROM\s+public\.friendships\s+WHERE\s+status\s*=\s*'blocked'\s*;/i
    );

    expect(backfillIdx).toBeGreaterThan(-1);
    expect(deleteIdx).toBeGreaterThan(backfillIdx);
  });

  it('enforces blocker-only SELECT and DELETE RLS policies and revokes anon/public access on public.user_blocks', () => {
    const sql = fs.readFileSync(migrationPath, 'utf8');

    expect(sql).toMatch(/ALTER TABLE\s+public\.user_blocks\s+ENABLE ROW LEVEL SECURITY\s*;/i);
    expect(sql).toMatch(
      /REVOKE ALL ON TABLE\s+public\.user_blocks\s+FROM\s+PUBLIC\s*,\s*anon\s*;/i
    );
    expect(sql).toMatch(
      /GRANT\s+SELECT\s*,\s*DELETE\s+ON TABLE\s+public\.user_blocks\s+TO\s+authenticated\s*;/i
    );

    expect(sql).toMatch(
      /CREATE POLICY\s+"[^"]+"\s+ON\s+public\.user_blocks\s+FOR\s+SELECT\s+TO\s+authenticated\s+USING\s*\(\s*blocker_id\s*=\s*\(select\s+auth\.uid\(\)\)\s*\)\s*;/i
    );
    expect(sql).toMatch(
      /CREATE POLICY\s+"[^"]+"\s+ON\s+public\.user_blocks\s+FOR\s+DELETE\s+TO\s+authenticated\s+USING\s*\(\s*blocker_id\s*=\s*\(select\s+auth\.uid\(\)\)\s*\)\s*;/i
    );
    expect(sql).not.toMatch(/ON\s+public\.user_blocks\s+FOR\s+(?:INSERT|UPDATE)/i);
  });

  it('updates block_user, unblock_user, send_friend_request, and send_direct_message to use public.user_blocks', () => {
    const sql = fs.readFileSync(migrationPath, 'utf8');

    const blockFn = extractFunctionSql(sql, 'block_user');
    expect(blockFn).toMatch(
      /DELETE FROM\s+public\.friendships[\s\S]*?status IN\s*\(\s*'pending'\s*,\s*'accepted'\s*\)/i
    );
    expect(blockFn).toMatch(
      /INSERT INTO\s+public\.user_blocks\s*\(\s*blocker_id\s*,\s*blocked_id\s*\)\s*VALUES\s*\(\s*v_uid\s*,\s*p_target_user_id\s*\)\s*ON CONFLICT\s*\(\s*blocker_id\s*,\s*blocked_id\s*\)\s*DO NOTHING/i
    );
    expect(blockFn).not.toMatch(/INSERT INTO\s+public\.friendships/i);

    const unblockFn = extractFunctionSql(sql, 'unblock_user');
    expect(unblockFn).toMatch(
      /DELETE FROM\s+public\.user_blocks\s+WHERE\s+blocker_id\s*=\s*v_uid\s+AND\s+blocked_id\s*=\s*p_target_user_id\s*;/i
    );
    expect(unblockFn).not.toMatch(/DELETE FROM\s+public\.friendships/i);

    const friendReqFn = extractFunctionSql(sql, 'send_friend_request');
    expect(friendReqFn).toMatch(
      /FROM\s+public\.user_blocks[\s\S]*?\(\s*blocker_id\s*=\s*v_uid\s+AND\s+blocked_id\s*=\s*p_target_user_id\s*\)[\s\S]*?OR[\s\S]*?\(\s*blocker_id\s*=\s*p_target_user_id\s+AND\s+blocked_id\s*=\s*v_uid\s*\)/i
    );

    const dmFn = extractFunctionSql(sql, 'send_direct_message');
    expect(dmFn).toMatch(
      /FROM\s+public\.user_blocks[\s\S]*?\(\s*blocker_id\s*=\s*v_uid\s+AND\s+blocked_id\s*=\s*p_receiver_id\s*\)[\s\S]*?OR[\s\S]*?\(\s*blocker_id\s*=\s*p_receiver_id\s+AND\s+blocked_id\s*=\s*v_uid\s*\)/i
    );
  });

  it('locks parent club and member rows FOR UPDATE in leave_or_kick_club_member and blocks peer-captain kicks', () => {
    const sql = fs.readFileSync(migrationPath, 'utf8');
    const leaveFn = extractFunctionSql(sql, 'leave_or_kick_club_member');

    const lockClubIdx = leaveFn.search(
      /FROM\s+public\.clubs\s+WHERE\s+id\s*=\s*v_club_id\s+FOR UPDATE/i
    );
    const lockActorIdx = leaveFn.search(
      /FROM\s+public\.club_members\s+WHERE\s+club_id\s*=\s*v_club_id\s+AND\s+user_id\s*=\s*v_uid\s+FOR UPDATE/i
    );
    const lockTargetIdx = leaveFn.search(
      /FROM\s+public\.club_members\s+WHERE\s+club_id\s*=\s*v_club_id\s+AND\s+user_id\s*=\s*v_target\s+FOR UPDATE/i
    );
    const deleteMemberIdx = leaveFn.search(/DELETE FROM\s+public\.club_members/i);
    const lockNextOwnerIdx = leaveFn.search(
      /SELECT\s+user_id\s+INTO\s+v_next_owner\s+FROM\s+public\.club_members[\s\S]*?FOR UPDATE/i
    );

    expect(lockClubIdx).toBeGreaterThan(-1);
    expect(lockActorIdx).toBeGreaterThan(lockClubIdx);
    expect(lockTargetIdx).toBeGreaterThan(lockActorIdx);
    expect(deleteMemberIdx).toBeGreaterThan(lockTargetIdx);
    expect(lockNextOwnerIdx).toBeGreaterThan(deleteMemberIdx);

    expect(leaveFn).toMatch(/v_target_member\.role\s*=\s*'president'/i);
    expect(leaveFn).toMatch(
      /v_actor\.role\s*=\s*'captain'\s+AND\s+v_target_member\.role\s*<>\s*'member'/i
    );
  });

  it('tightens public.club_members DELETE RLS policy to exclude president self-delete and captain peer-kick', () => {
    const sql = fs.readFileSync(migrationPath, 'utf8');

    expect(sql).toMatch(
      /DROP POLICY IF EXISTS\s+"Members leave club self or leadership kicks"\s+ON\s+public\.club_members\s*;/i
    );
    expect(sql).toMatch(
      /CREATE POLICY\s+"Members leave club self or leadership kicks"\s+ON\s+public\.club_members\s+FOR\s+DELETE\s+TO\s+authenticated\s+USING\s*\([\s\S]*?user_id\s*=\s*\(select\s+auth\.uid\(\)\)\s+AND\s+role\s*<>\s*'president'[\s\S]*?role\s+IN\s*\(\s*'captain'\s*,\s*'member'\s*\)[\s\S]*?cm\.role\s*=\s*'president'[\s\S]*?role\s*=\s*'member'[\s\S]*?cm\.role\s*=\s*'captain'[\s\S]*?\)\s*;/i
    );
  });
});

describe('AuthService social blocks integration with public.user_blocks', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('fetchSocialState reads blockedUsers from public.user_blocks and resolves their usernames', async () => {
    const svc = new AuthService();
    vi.spyOn(svc, 'verifySession').mockResolvedValue({
      id: 'user-a',
      username: 'PlayerA',
      displayName: 'PlayerA',
      email: 'a@example.com',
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

    const requestedUrls: string[] = [];
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = String(input);
      requestedUrls.push(url);
      if (url.includes('/rest/v1/friendships?')) {
        return new Response(
          JSON.stringify([
            { id: 'f-1', requester_id: 'user-a', addressee_id: 'user-friend', status: 'accepted' },
            // Even if a stale blocked row existed, blockedUsers must come from user_blocks only
            { id: 'f-stale', requester_id: 'user-a', addressee_id: 'user-stale', status: 'blocked' }
          ]),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      if (url.includes('/rest/v1/user_blocks?')) {
        return new Response(
          JSON.stringify([{ blocked_id: 'user-b', created_at: '2026-12-29T00:00:00Z' }]),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      if (url.includes('/rest/v1/profiles?')) {
        return new Response(
          JSON.stringify([
            { id: 'user-friend', username: 'BestFriend', level: 10, prestige: 1 },
            { id: 'user-b', username: 'BlockedPlayer', level: 4, prestige: 0 }
          ]),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      return new Response('[]', { status: 404 });
    });

    const state = await svc.fetchSocialState('valid-jwt');
    expect(state.success).toBe(true);
    expect(state.friends).toHaveLength(1);
    expect(state.friends[0]).toMatchObject({ userId: 'user-friend', username: 'BestFriend' });
    expect(state.blockedUsers).toEqual([{ userId: 'user-b', username: 'BlockedPlayer' }]);
    expect(
      requestedUrls.some((u) =>
        u.includes('/rest/v1/user_blocks?blocker_id=eq.user-a&select=blocked_id,created_at')
      )
    ).toBe(true);
  });

  it('unblockUser REST fallback deletes only the caller row in public.user_blocks', async () => {
    const svc = new AuthService();
    vi.spyOn(svc, 'verifySession').mockResolvedValue({
      id: 'user-b',
      username: 'PlayerB',
      displayName: 'PlayerB',
      email: 'b@example.com',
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

    const calls: Array<{ url: string; method?: string }> = [];
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = String(input);
      calls.push({ url, method: init?.method });
      if (url.includes('/rest/v1/rpc/unblock_user')) {
        return new Response(
          JSON.stringify({ message: 'Could not find the function public.unblock_user' }),
          { status: 404, headers: { 'Content-Type': 'application/json' } }
        );
      }
      if (url.includes('/rest/v1/user_blocks?')) {
        return new Response(null, { status: 204 });
      }
      return new Response('', { status: 500 });
    });

    const res = await svc.unblockUser('valid-jwt', 'user-a');
    expect(res).toEqual({ success: true });
    expect(
      calls.some(
        (c) =>
          c.method === 'DELETE' &&
          c.url.endsWith('/rest/v1/user_blocks?blocker_id=eq.user-b&blocked_id=eq.user-a')
      )
    ).toBe(true);
    expect(calls.some((c) => c.url.includes('/rest/v1/friendships'))).toBe(false);
  });

  it('fetchSocialState fails safely when public.user_blocks query fails', async () => {
    const svc = new AuthService();
    vi.spyOn(svc, 'verifySession').mockResolvedValue({
      id: 'user-a',
      username: 'PlayerA',
      displayName: 'PlayerA',
      email: 'a@example.com',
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

    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = String(input);
      if (url.includes('/rest/v1/friendships?')) {
        return new Response('[]', { status: 200, headers: { 'Content-Type': 'application/json' } });
      }
      if (url.includes('/rest/v1/user_blocks?')) {
        return new Response('error', { status: 500 });
      }
      return new Response('[]', { status: 200 });
    });

    const state = await svc.fetchSocialState('valid-jwt');
    expect(state.success).toBe(false);
    expect(state.blockedUsers).toEqual([]);
  });
});
