import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { AuthService } from '../src/auth/AuthService.js';
import { createHttpServer } from '../src/index.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const migrationPath = path.resolve(
  __dirname,
  '../../../supabase/migrations/20261229130100_index_leaderboard_rpcs.sql'
);

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' }
  });
}

function sendGetRequest(
  port: number,
  urlPath: string
): Promise<{ status: number; headers: http.IncomingHttpHeaders; body: any }> {
  return new Promise((resolve, reject) => {
    const req = http.request(
      {
        hostname: '127.0.0.1',
        port,
        path: urlPath,
        method: 'GET'
      },
      (res) => {
        const chunks: Buffer[] = [];
        res.on('data', (chunk) => chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk)));
        res.on('end', () => {
          const text = Buffer.concat(chunks).toString('utf8');
          resolve({
            status: res.statusCode ?? 0,
            headers: res.headers,
            body: text ? JSON.parse(text) : null
          });
        });
      }
    );
    req.on('error', reject);
    req.end();
  });
}

describe('AuthService leaderboard cache, deduplication, and invalidation', () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('serves cache hits within TTL and re-fetches after TTL expiry', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-29T12:00:00.000Z'));

    let rpcCount = 0;
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = String(input);
      if (url.endsWith('/rest/v1/rpc/get_leaderboard_v3')) {
        rpcCount += 1;
        return jsonResponse([
          {
            position: 1,
            player_id: 'p-1',
            username: `Alpha_${rpcCount}`,
            metric_value: 1500 + rpcCount,
            elo: 1500 + rpcCount,
            season_id: 'preseason',
            season_name: 'PRE-TEMPORADA'
          }
        ]);
      }
      throw new Error(`Unexpected fetch URL: ${url}`);
    });

    const auth = new AuthService({ leaderboardCacheTtlMs: 15_000 });

    const first = await auth.getLeaderboard('elo', 50, undefined, 'season');
    expect(rpcCount).toBe(1);
    expect(first.entries[0]?.username).toBe('Alpha_1');

    vi.advanceTimersByTime(14_999);
    const second = await auth.getLeaderboard('elo', 50, undefined, 'season');
    expect(rpcCount).toBe(1);
    expect(second.entries[0]?.username).toBe('Alpha_1');

    vi.advanceTimersByTime(2);
    const third = await auth.getLeaderboard('elo', 50, undefined, 'season');
    expect(rpcCount).toBe(2);
    expect(third.entries[0]?.username).toBe('Alpha_2');
    expect(fetchSpy).toHaveBeenCalledTimes(2);
  });

  it('coalesces concurrent cache misses for the same key into one get_leaderboard_v3 RPC call', async () => {
    let rpcCount = 0;
    let resolveRpc!: (res: Response) => void;
    vi.spyOn(globalThis, 'fetch').mockImplementation((input) => {
      const url = String(input);
      if (url.endsWith('/rest/v1/rpc/get_leaderboard_v3')) {
        rpcCount += 1;
        return new Promise<Response>((resolve) => {
          resolveRpc = resolve;
        });
      }
      return Promise.reject(new Error(`Unexpected fetch URL: ${url}`));
    });

    const auth = new AuthService({ leaderboardCacheTtlMs: 20_000 });
    const p1 = auth.getLeaderboard('goals', 50, undefined, 'season', 'preseason');
    const p2 = auth.getLeaderboard('goals', 50, undefined, 'season', 'preseason');
    const p3 = auth.getLeaderboard('goals', 50, undefined, 'season', 'PRESEASON');

    expect(rpcCount).toBe(1);
    resolveRpc(
      jsonResponse([
        {
          position: 1,
          player_id: 'p-1',
          username: 'Striker',
          metric_value: 42,
          elo: 1300,
          season_id: 'preseason',
          season_name: 'PRE-TEMPORADA'
        }
      ])
    );

    const [r1, r2, r3] = await Promise.all([p1, p2, p3]);
    expect(rpcCount).toBe(1);
    expect(r1.entries[0]?.username).toBe('Striker');
    expect(r2.entries[0]?.username).toBe('Striker');
    expect(r3.entries[0]?.username).toBe('Striker');
  });

  it('isolates season vs all_time cache entries and category/limit keys', async () => {
    const calls: Array<Record<string, unknown>> = [];
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = String(input);
      if (url.endsWith('/rest/v1/rpc/get_leaderboard_v3')) {
        const payload = JSON.parse(String(init?.body ?? '{}'));
        calls.push(payload);
        const scope = payload.p_scope;
        return jsonResponse([
          {
            position: 1,
            player_id: `${scope}-${payload.p_category}`,
            username: `${scope}_${payload.p_category}`,
            metric_value: scope === 'all_time' ? 2000 : 1200,
            elo: scope === 'all_time' ? 2000 : 1200,
            season_id: scope === 'all_time' ? 'all_time' : 'preseason',
            season_name: scope === 'all_time' ? 'ALL-TIME' : 'PRE-TEMPORADA'
          }
        ]);
      }
      throw new Error(`Unexpected fetch URL: ${url}`);
    });

    const auth = new AuthService({ leaderboardCacheTtlMs: 20_000 });

    const seasonRes = await auth.getLeaderboard('elo', 50, undefined, 'season');
    const allTimeRes = await auth.getLeaderboard('elo', 50, undefined, 'all_time');
    const goalsRes = await auth.getLeaderboard('goals', 50, undefined, 'all_time');
    const limit10Res = await auth.getLeaderboard('elo', 10, undefined, 'all_time');

    // Repeat cached calls
    const seasonRes2 = await auth.getLeaderboard('elo', 50, undefined, 'season');
    const allTimeRes2 = await auth.getLeaderboard('elo', 50, undefined, 'all_time');

    expect(calls).toHaveLength(4);
    expect(seasonRes.scope).toBe('season');
    expect(seasonRes.entries[0]?.username).toBe('season_elo');
    expect(allTimeRes.scope).toBe('all_time');
    expect(allTimeRes.entries[0]?.username).toBe('all_time_elo');
    expect(goalsRes.entries[0]?.username).toBe('all_time_goals');
    expect(limit10Res.entries[0]?.username).toBe('all_time_elo');
    expect(seasonRes2.entries[0]?.username).toBe('season_elo');
    expect(allTimeRes2.entries[0]?.username).toBe('all_time_elo');
  });

  it('keeps personalRank isolated per playerId while sharing cached leaderboard entries', async () => {
    let leaderboardCalls = 0;
    const rankSummaryPlayers: string[] = [];

    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = String(input);
      const payload = JSON.parse(String(init?.body ?? '{}'));
      if (url.endsWith('/rest/v1/rpc/get_leaderboard_v3')) {
        leaderboardCalls += 1;
        return jsonResponse([
          {
            position: 1,
            player_id: 'top-1',
            username: 'TopPlayer',
            metric_value: 1900,
            elo: 1900,
            season_id: 'preseason',
            season_name: 'PRE-TEMPORADA'
          }
        ]);
      }
      if (url.endsWith('/rest/v1/rpc/get_player_rank_summary_v3')) {
        const pid = String(payload.p_target_player_id);
        rankSummaryPlayers.push(pid);
        return jsonResponse([
          {
            position: pid === 'user-a' ? 7 : 42,
            player_id: pid,
            username: pid === 'user-a' ? 'UserA' : 'UserB',
            metric_value: pid === 'user-a' ? 1400 : 1050,
            elo: pid === 'user-a' ? 1400 : 1050,
            season_id: 'preseason',
            season_name: 'PRE-TEMPORADA'
          }
        ]);
      }
      throw new Error(`Unexpected fetch URL: ${url}`);
    });

    const auth = new AuthService({ leaderboardCacheTtlMs: 20_000 });

    const resA = await auth.getLeaderboard('elo', 50, 'user-a', 'season');
    const resB = await auth.getLeaderboard('elo', 50, 'user-b', 'season');
    const resAnon = await auth.getLeaderboard('elo', 50, undefined, 'season');

    expect(leaderboardCalls).toBe(1);
    expect(rankSummaryPlayers).toEqual(['user-a', 'user-b']);
    expect(resA.personalRank?.player_id).toBe('user-a');
    expect(resA.personalRank?.position).toBe(7);
    expect(resB.personalRank?.player_id).toBe('user-b');
    expect(resB.personalRank?.position).toBe(42);
    expect(resAnon.personalRank).toBeNull();
  });

  it('does not cache failed RPC calls and clears pending in-flight promises', async () => {
    let attempt = 0;
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = String(input);
      if (
        url.endsWith('/rest/v1/rpc/get_leaderboard_v3') ||
        url.endsWith('/rest/v1/rpc/get_leaderboard_v2') ||
        url.endsWith('/rest/v1/rpc/get_leaderboard')
      ) {
        attempt += 1;
        if (attempt <= 3) {
          return jsonResponse({ message: 'db unavailable' }, 503);
        }
        return jsonResponse([
          {
            position: 1,
            player_id: 'p-1',
            username: 'Recovered',
            metric_value: 1500,
            elo: 1500,
            season_id: 'preseason',
            season_name: 'PRE-TEMPORADA'
          }
        ]);
      }
      throw new Error(`Unexpected fetch URL: ${url}`);
    });

    const auth = new AuthService({ leaderboardCacheTtlMs: 20_000 });

    await expect(auth.getLeaderboard('elo', 50, undefined, 'season')).rejects.toThrow();

    const recovered = await auth.getLeaderboard('elo', 50, undefined, 'season');
    expect(recovered.entries[0]?.username).toBe('Recovered');
  });

  it('invalidates leaderboard cache when a COMPLETED ranked match succeeds (and not on ABORTED)', async () => {
    let leaderboardCalls = 0;
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = String(input);
      if (url.endsWith('/rest/v1/rpc/get_leaderboard_v3')) {
        leaderboardCalls += 1;
        return jsonResponse([
          {
            position: 1,
            player_id: 'p-1',
            username: `Player_${leaderboardCalls}`,
            metric_value: 1200 + leaderboardCalls * 10,
            elo: 1200 + leaderboardCalls * 10,
            season_id: 'preseason',
            season_name: 'PRE-TEMPORADA'
          }
        ]);
      }
      if (url.includes('/rest/v1/player_rankings?player_id=in.')) {
        return jsonResponse([
          { player_id: 'p-1', elo: 1200 },
          { player_id: 'p-2', elo: 1200 }
        ]);
      }
      if (url.endsWith('/rest/v1/rpc/report_ranked_match')) {
        return jsonResponse({ success: true, status: 'COMPLETED' });
      }
      throw new Error(`Unexpected fetch URL: ${url}`);
    });

    const auth = new AuthService({ leaderboardCacheTtlMs: 30_000 });
    const token = auth.issueMatchToken({
      roomId: 'room-1',
      hostUserId: 'host-1',
      stadiumId: 'mediano',
      participantUserIds: ['p-1', 'p-2']
    });

    await auth.getLeaderboard('elo', 50, undefined, 'season');
    expect(leaderboardCalls).toBe(1);

    // ABORTED match must NOT clear cache
    const abortRes = await auth.reportRankedMatch({
      matchToken: token,
      hostUserId: 'host-1',
      stadiumId: 'mediano',
      durationSeconds: 0,
      redScore: 0,
      blueScore: 0,
      winner: 'draw',
      status: 'ABORTED',
      participants: []
    });
    expect(abortRes.success).toBe(true);

    await auth.getLeaderboard('elo', 50, undefined, 'season');
    expect(leaderboardCalls).toBe(1);

    // COMPLETED match MUST clear cache
    const completedRes = await auth.reportRankedMatch({
      matchToken: token,
      hostUserId: 'host-1',
      stadiumId: 'mediano',
      durationSeconds: 180,
      redScore: 2,
      blueScore: 1,
      winner: 'red',
      status: 'COMPLETED',
      participants: [
        { userId: 'p-1', team: 'red', goals: 2, assists: 0, saves: 1, isMvp: true },
        { userId: 'p-2', team: 'blue', goals: 1, assists: 0, saves: 0, isMvp: false }
      ]
    });
    expect(completedRes.success).toBe(true);

    const afterMatch = await auth.getLeaderboard('elo', 50, undefined, 'season');
    expect(leaderboardCalls).toBe(2);
    expect(afterMatch.entries[0]?.username).toBe('Player_2');
  });

  it('invalidates leaderboard cache when deleteAccount succeeds', async () => {
    let leaderboardCalls = 0;
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = String(input);
      if (url.endsWith('/rest/v1/rpc/get_leaderboard_v3')) {
        leaderboardCalls += 1;
        return jsonResponse([
          {
            position: 1,
            player_id: 'p-1',
            username: `Snap_${leaderboardCalls}`,
            metric_value: 1500,
            elo: 1500,
            season_id: 'preseason',
            season_name: 'PRE-TEMPORADA'
          }
        ]);
      }
      if (url.endsWith('/auth/v1/user')) {
        return jsonResponse({ id: 'p-1' });
      }
      if (url.endsWith('/rest/v1/rpc/delete_own_account')) {
        return jsonResponse({ success: true });
      }
      throw new Error(`Unexpected fetch URL: ${url}`);
    });

    const auth = new AuthService({ leaderboardCacheTtlMs: 30_000 });

    await auth.getLeaderboard('elo', 50, undefined, 'all_time');
    expect(leaderboardCalls).toBe(1);

    const delRes = await auth.deleteAccount('valid-user-jwt');
    expect(delRes.success).toBe(true);

    const afterDelete = await auth.getLeaderboard('elo', 50, undefined, 'all_time');
    expect(leaderboardCalls).toBe(2);
    expect(afterDelete.entries[0]?.username).toBe('Snap_2');
  });
});

describe('GET /api/leaderboard Cache-Control HTTP headers', () => {
  let tempDistDir: string;
  let server: http.Server;
  let port: number;
  let testAuthService: AuthService;

  beforeAll(async () => {
    tempDistDir = fs.mkdtempSync(path.join(os.tmpdir(), 'legacyx-lb-headers-'));
    fs.writeFileSync(
      path.join(tempDistDir, 'index.html'),
      '<!doctype html><html><body>OK</body></html>'
    );

    testAuthService = new AuthService({ leaderboardCacheTtlMs: 20_000 });
    server = createHttpServer(tempDistDir, { authService: testAuthService });
    await new Promise<void>((resolve) => {
      server.listen(0, '127.0.0.1', () => {
        const addr = server.address();
        port = typeof addr === 'object' && addr ? addr.port : 0;
        resolve();
      });
    });
  });

  afterEach(() => {
    testAuthService.clearLeaderboardCache();
    vi.restoreAllMocks();
  });

  afterAll(async () => {
    if (server?.listening) {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
    fs.rmSync(tempDistDir, { recursive: true, force: true });
  });

  it('emits public Cache-Control without playerId and private Cache-Control with playerId', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = String(input);
      if (url.endsWith('/rest/v1/rpc/get_leaderboard_v3')) {
        return jsonResponse([
          {
            position: 1,
            player_id: 'p-1',
            username: 'TopOne',
            metric_value: 1600,
            elo: 1600,
            season_id: 'all_time',
            season_name: 'ALL-TIME'
          }
        ]);
      }
      if (url.endsWith('/rest/v1/rpc/get_player_rank_summary_v3')) {
        return jsonResponse([
          {
            position: 5,
            player_id: 'user-123',
            username: 'Me',
            metric_value: 1200,
            elo: 1200,
            season_id: 'all_time',
            season_name: 'ALL-TIME'
          }
        ]);
      }
      throw new Error(`Unexpected fetch URL: ${url}`);
    });

    const publicRes = await sendGetRequest(
      port,
      '/api/leaderboard?category=elo&scope=all_time&limit=50'
    );
    expect(publicRes.status).toBe(200);
    expect(publicRes.headers['cache-control']).toBe(
      'public, max-age=15, stale-while-revalidate=30'
    );
    expect(publicRes.body?.success).toBe(true);
    expect(publicRes.body?.personalRank).toBeNull();

    const privateRes = await sendGetRequest(
      port,
      '/api/leaderboard?category=elo&scope=all_time&limit=50&playerId=user-123'
    );
    expect(privateRes.status).toBe(200);
    expect(privateRes.headers['cache-control']).toBe('private, max-age=15');
    expect(privateRes.body?.success).toBe(true);
    expect(privateRes.body?.personalRank?.player_id).toBe('user-123');
  });
});

describe('Leaderboard composite index & RPC migration invariants', () => {
  it('creates composite indexes, drops superseded indexes, and preserves SECURITY DEFINER + branch structure', () => {
    expect(fs.existsSync(migrationPath)).toBe(true);
    const sql = fs.readFileSync(migrationPath, 'utf8');

    // Composite indexes on player_season_rankings
    expect(sql).toMatch(
      /ON\s+public\.player_season_rankings\s*\(\s*season_id\s*,\s*elo\s+DESC\s*,\s*player_id\s+ASC\s*\)/i
    );
    expect(sql).toMatch(
      /ON\s+public\.player_season_rankings\s*\(\s*season_id\s*,\s*goals\s+DESC\s*,\s*elo\s+DESC\s*,\s*player_id\s+ASC\s*\)/i
    );
    expect(sql).toMatch(
      /ON\s+public\.player_season_rankings\s*\(\s*season_id\s*,\s*assists\s+DESC\s*,\s*elo\s+DESC\s*,\s*player_id\s+ASC\s*\)/i
    );
    expect(sql).toMatch(
      /ON\s+public\.player_season_rankings\s*\(\s*season_id\s*,\s*saves\s+DESC\s*,\s*elo\s+DESC\s*,\s*player_id\s+ASC\s*\)/i
    );

    // Composite indexes on player_rankings
    expect(sql).toMatch(
      /ON\s+public\.player_rankings\s*\(\s*elo\s+DESC\s*,\s*player_id\s+ASC\s*\)/i
    );
    expect(sql).toMatch(
      /ON\s+public\.player_rankings\s*\(\s*goals\s+DESC\s*,\s*elo\s+DESC\s*,\s*player_id\s+ASC\s*\)/i
    );
    expect(sql).toMatch(
      /ON\s+public\.player_rankings\s*\(\s*assists\s+DESC\s*,\s*elo\s+DESC\s*,\s*player_id\s+ASC\s*\)/i
    );
    expect(sql).toMatch(
      /ON\s+public\.player_rankings\s*\(\s*saves\s+DESC\s*,\s*elo\s+DESC\s*,\s*player_id\s+ASC\s*\)/i
    );

    // Drops superseded indexes
    for (const oldIdx of [
      'idx_season_rankings_elo',
      'idx_season_rankings_goals',
      'idx_season_rankings_assists',
      'idx_season_rankings_saves',
      'idx_rankings_elo',
      'idx_rankings_goals',
      'idx_rankings_assists',
      'idx_rankings_saves'
    ]) {
      expect(sql).toMatch(new RegExp(`DROP INDEX IF EXISTS\\s+public\\.${oldIdx}\\s*;`, 'i'));
    }

    // No dynamic CASE expressions in ORDER BY and no cross-table p.created_at tie-breakers
    expect(sql).not.toMatch(/ORDER BY[\s\S]*?\bCASE\b/i);
    expect(sql).not.toMatch(/p\.created_at/i);

    // Security invariants preserved across all 5 functions
    for (const fnName of [
      'get_leaderboard',
      'get_leaderboard_v2',
      'get_leaderboard_v3',
      'get_player_rank_summary',
      'get_player_rank_summary_v3'
    ]) {
      const fnMatch = sql.match(
        new RegExp(
          `CREATE OR REPLACE FUNCTION\\s+public\\.${fnName}\\s*\\([\\s\\S]*?\\$function\\$;`,
          'i'
        )
      );
      expect(fnMatch, `Missing function ${fnName}`).not.toBeNull();
      const fnSql = fnMatch![0];
      expect(fnSql).toMatch(/SECURITY DEFINER/i);
      expect(fnSql).toMatch(/SET\s+search_path\s*=\s*public\s*,\s*pg_temp/i);
      expect(fnSql).toMatch(/NOT ILIKE\s+'inv\\_%'\s+ESCAPE\s+'\\'/i);
      expect(fnSql).toMatch(/IF\s+v_category\s*=\s*'goals'\s+THEN/i);
      expect(fnSql).toMatch(/ELSIF\s+v_category\s*=\s*'assists'\s+THEN/i);
      expect(fnSql).toMatch(/ELSIF\s+v_category\s*=\s*'saves'\s+THEN/i);
    }
  });
});
