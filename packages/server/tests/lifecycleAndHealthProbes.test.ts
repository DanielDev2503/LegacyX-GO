import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { WebSocket } from 'ws';
import {
  createHttpServer,
  startSignalingServer,
  shutdownSignalingServer,
  getServerLifecycle,
  ServerLifecycleController,
  authService,
  AuthService,
  registry
} from '../src/index.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const REPO_ROOT = path.resolve(__dirname, '../../..');

function httpGetJson(
  port: number,
  urlPath: string
): Promise<{ status: number; headers: http.IncomingHttpHeaders; json: any }> {
  return new Promise((resolve, reject) => {
    const req = http.get(
      {
        hostname: '127.0.0.1',
        port,
        path: urlPath,
        headers: { Connection: 'close' }
      },
      (res) => {
        const chunks: Buffer[] = [];
        res.on('data', (c) => chunks.push(Buffer.isBuffer(c) ? c : Buffer.from(c)));
        res.on('end', () => {
          const raw = Buffer.concat(chunks).toString('utf8');
          resolve({
            status: res.statusCode ?? 0,
            headers: res.headers,
            json: raw ? JSON.parse(raw) : null
          });
        });
      }
    );
    req.on('error', reject);
  });
}

function makeTempClientDist(withIndexHtml: boolean): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'legacyx-dist-'));
  if (withIndexHtml) {
    fs.writeFileSync(
      path.join(dir, 'index.html'),
      '<!doctype html><html><body>OK</body></html>',
      'utf8'
    );
  }
  return dir;
}

describe('Server lifecycle coordinator, health/readiness probes, and deployment config', () => {
  const tempDirs: string[] = [];

  beforeEach(() => {
    authService.resetHealthCheckCache();
  });

  afterEach(() => {
    vi.restoreAllMocks();
    authService.resetHealthCheckCache();
    for (const room of registry.getAllRooms()) {
      registry.deleteRoom(room.id);
    }
    while (tempDirs.length > 0) {
      const dir = tempDirs.pop()!;
      try {
        fs.rmSync(dir, { recursive: true, force: true });
      } catch {
        // Ignore cleanup errors
      }
    }
  });

  it('parses /healthz, /readyz, and /api/health with query strings and enforces liveness vs readiness checks', async () => {
    const distDir = makeTempClientDist(true);
    tempDirs.push(distDir);

    const supabaseSpy = vi.fn().mockResolvedValue({
      ok: true,
      cached: false,
      checkedAt: Date.now(),
      latencyMs: 12,
      status: 200
    });
    const lifecycle = new ServerLifecycleController();
    const server = createHttpServer(distDir, {
      lifecycle,
      checkSupabaseHealth: supabaseSpy
    });

    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
    const port = (server.address() as { port: number }).port;

    try {
      expect(lifecycle.state).toBe('ready');

      // 1. /healthz with query string returns 200 and does NOT call Supabase
      const healthz = await httpGetJson(port, '/healthz?probe=1');
      expect(healthz.status).toBe(200);
      expect(healthz.json.status).toBe('ok');
      expect(healthz.json.state).toBe('ready');
      expect(supabaseSpy).not.toHaveBeenCalled();

      // 2. /readyz and /api/health with query strings return 200 when ready + assets + Supabase ok
      const readyz = await httpGetJson(port, '/readyz?probe=1');
      expect(readyz.status).toBe(200);
      expect(readyz.json.status).toBe('ok');
      expect(readyz.json.checks.listening).toBe(true);
      expect(readyz.json.checks.clientAssets).toBe(true);
      expect(readyz.json.checks.supabase.ok).toBe(true);

      const apiHealth = await httpGetJson(port, '/api/health?probe=1');
      expect(apiHealth.status).toBe(200);
      expect(apiHealth.json.status).toBe('ok');
      expect(supabaseSpy).toHaveBeenCalledTimes(2);

      // 3. During starting state: /healthz -> 200, /readyz -> 503 (without calling Supabase)
      lifecycle.setState('starting');
      const healthzStarting = await httpGetJson(port, '/healthz?probe=2');
      expect(healthzStarting.status).toBe(200);
      expect(healthzStarting.json.state).toBe('starting');

      const readyzStarting = await httpGetJson(port, '/readyz?probe=2');
      expect(readyzStarting.status).toBe(503);
      expect(readyzStarting.json.state).toBe('starting');
      expect(supabaseSpy).toHaveBeenCalledTimes(2);

      // 4. During draining state: /healthz -> 200, /readyz & /api/health -> 503, other routes -> 503
      lifecycle.markDraining();
      const healthzDraining = await httpGetJson(port, '/healthz?probe=3');
      expect(healthzDraining.status).toBe(200);
      expect(healthzDraining.json.state).toBe('draining');

      const readyzDraining = await httpGetJson(port, '/readyz?probe=3');
      expect(readyzDraining.status).toBe(503);
      expect(readyzDraining.json.state).toBe('draining');

      const apiHealthDraining = await httpGetJson(port, '/api/health?probe=3');
      expect(apiHealthDraining.status).toBe(503);

      const otherRouteDraining = await httpGetJson(port, '/api/config/public');
      expect(otherRouteDraining.status).toBe(503);

      // 5. When Supabase fails: /healthz -> 200, /readyz -> 503
      lifecycle.setState('ready');
      supabaseSpy.mockResolvedValueOnce({
        ok: false,
        cached: false,
        checkedAt: Date.now(),
        latencyMs: 25,
        error: 'Supabase unreachable'
      });
      const healthzOutage = await httpGetJson(port, '/healthz');
      expect(healthzOutage.status).toBe(200);

      const readyzOutage = await httpGetJson(port, '/readyz');
      expect(readyzOutage.status).toBe(503);
      expect(readyzOutage.json.checks.supabase.ok).toBe(false);

      // 6. When stopped: /healthz -> 503
      lifecycle.markStopped();
      const healthzStopped = await httpGetJson(port, '/healthz');
      expect(healthzStopped.status).toBe(503);
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  });

  it('returns 503 on /readyz when client build assets are missing', async () => {
    const emptyDir = makeTempClientDist(false);
    tempDirs.push(emptyDir);

    const server = createHttpServer(emptyDir, {
      checkSupabaseHealth: vi.fn().mockResolvedValue({
        ok: true,
        cached: false,
        checkedAt: Date.now(),
        latencyMs: 5,
        status: 200
      })
    });

    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
    const port = (server.address() as { port: number }).port;

    try {
      const readyz = await httpGetJson(port, '/readyz?probe=missing-assets');
      expect(readyz.status).toBe(503);
      expect(readyz.json.checks.clientAssets).toBe(false);
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  });

  it('caches Supabase health checks within TTL and enforces short request timeout', async () => {
    const svc = new AuthService();
    const fetchMock = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(new Response(JSON.stringify({ version: '1.0' }), { status: 200 }));

    const first = await svc.checkSupabaseHealth({ cacheTtlMs: 20_000, timeoutMs: 2_000 });
    expect(first.ok).toBe(true);
    expect(first.cached).toBe(false);
    expect(fetchMock).toHaveBeenCalledTimes(1);

    const second = await svc.checkSupabaseHealth({ cacheTtlMs: 20_000, timeoutMs: 2_000 });
    expect(second.ok).toBe(true);
    expect(second.cached).toBe(true);
    expect(fetchMock).toHaveBeenCalledTimes(1);

    // Timeout behavior
    svc.resetHealthCheckCache();
    fetchMock.mockImplementationOnce((_input: any, init?: RequestInit) => {
      return new Promise((_resolve, reject) => {
        init?.signal?.addEventListener('abort', () => {
          const err = new Error('Aborted');
          err.name = 'AbortError';
          reject(err);
        });
      });
    });

    const timedOut = await svc.checkSupabaseHealth({ timeoutMs: 120, cacheTtlMs: 20_000 });
    expect(timedOut.ok).toBe(false);
    expect(timedOut.error).toContain('timed out');
  });

  it('drains gracefully on shutdown: flips /readyz to 503, rejects new WS upgrades, notifies peers, aborts ranked matches, closes with 1001, and is idempotent', async () => {
    const distDir = makeTempClientDist(true);
    tempDirs.push(distDir);

    const wss = startSignalingServer(0, undefined, {
      distPath: distDir,
      httpOptions: {
        checkSupabaseHealth: vi.fn().mockResolvedValue({
          ok: true,
          cached: false,
          checkedAt: Date.now(),
          latencyMs: 5,
          status: 200
        })
      },
      signalingOptions: {
        heartbeatIntervalMs: 60_000
      }
    });

    const httpServer = (wss as any).httpServer as http.Server;
    if (!httpServer.listening) {
      await new Promise<void>((resolve) => httpServer.once('listening', () => resolve()));
    }
    const port = (httpServer.address() as { port: number }).port;
    const lifecycle = getServerLifecycle(wss);
    expect(lifecycle?.state).toBe('ready');

    // Connect a WebSocket client
    const clientWs = new WebSocket(`ws://127.0.0.1:${port}`);
    const receivedMessages: any[] = [];
    await new Promise<void>((resolve, reject) => {
      clientWs.once('open', () => resolve());
      clientWs.once('error', reject);
    });
    clientWs.on('message', (data) => {
      try {
        receivedMessages.push(JSON.parse(data.toString()));
      } catch {
        // Ignore non-JSON
      }
    });

    // Seed an active ranked room with an active matchToken
    const rankedRoom = registry.createRoom('host-peer-ranked', {
      name: 'Ranked Shutdown Room',
      stadiumId: 'AF 3v3',
      maxPlayers: 6,
      roomType: 'ranked',
      hostUserId: 'user-host-1',
      hostAccessToken: 'tok-host-1'
    });
    rankedRoom.activeMatchToken = 'signed-ranked-token-123';

    // Control when abortRankedMatch resolves so we can probe /readyz and WS upgrade during draining
    let resolveAbort!: () => void;
    const abortStarted = new Promise<void>((resolve) => {
      vi.spyOn(authService, 'abortRankedMatch').mockImplementation(async () => {
        resolve();
        await new Promise<void>((r) => {
          resolveAbort = r;
        });
        return { success: true };
      });
    });

    const wssClosedPromise = new Promise<void>((resolve) => {
      wss.once('close', () => resolve());
    });

    const clientClosePromise = new Promise<{ code: number; reason: string }>((resolve) => {
      clientWs.once('close', (code, reason) => {
        resolve({ code, reason: reason.toString('utf8') });
      });
    });

    // Trigger idempotent shutdown twice concurrently
    const shutdownPromise1 = shutdownSignalingServer(wss, { signal: 'SIGTERM', timeoutMs: 5_000 });
    const shutdownPromise2 = shutdownSignalingServer(wss, { signal: 'SIGTERM', timeoutMs: 5_000 });
    expect(shutdownPromise2).toBe(shutdownPromise1);

    await abortStarted;

    // Immediately while draining: /readyz returns 503, /healthz returns 200
    const drainingReady = await httpGetJson(port, '/readyz?probe=draining');
    expect(drainingReady.status).toBe(503);
    expect(drainingReady.json.state).toBe('draining');

    const drainingLive = await httpGetJson(port, '/healthz?probe=draining');
    expect(drainingLive.status).toBe(200);
    expect(drainingLive.json.state).toBe('draining');

    // New WebSocket upgrades are rejected while draining
    const rejectedUpgradeStatus = await new Promise<number>((resolve, reject) => {
      const ws2 = new WebSocket(`ws://127.0.0.1:${port}`);
      ws2.once('unexpected-response', (_req, res) => {
        resolve(res.statusCode ?? 0);
        ws2.terminate();
      });
      ws2.once('open', () => {
        ws2.close();
        reject(new Error('Expected WebSocket upgrade to be rejected while draining'));
      });
      ws2.once('error', () => {
        // Handled by unexpected-response
      });
    });
    expect(rejectedUpgradeStatus).toBe(503);

    // Allow Supabase ranked abort to finish
    resolveAbort();

    const [shutdownResult, closeInfo] = await Promise.all([shutdownPromise1, clientClosePromise]);
    await wssClosedPromise;

    expect(shutdownResult.timedOut).toBe(false);
    expect(shutdownResult.state).toBe('stopped');
    expect(closeInfo.code).toBe(1001);
    expect(receivedMessages.some((m) => m?.type === 'SERVER_SHUTDOWN')).toBe(true);
    expect(authService.abortRankedMatch).toHaveBeenCalledTimes(1);
    expect(authService.abortRankedMatch).toHaveBeenCalledWith(
      expect.objectContaining({
        matchToken: 'signed-ranked-token-123',
        hostUserId: 'user-host-1',
        stadiumId: 'AF 3v3'
      })
    );
    expect(registry.getRoomById(rankedRoom.id)).toBeUndefined();
  });

  it('enforces bounded shutdown timeout when draining stalls', async () => {
    const wss = startSignalingServer(0, undefined, {
      signalingOptions: { heartbeatIntervalMs: 60_000 }
    });
    const httpServer = (wss as any).httpServer as http.Server;
    if (!httpServer.listening) {
      await new Promise<void>((resolve) => httpServer.once('listening', () => resolve()));
    }

    const rankedRoom = registry.createRoom('host-stalled', {
      name: 'Stalled Ranked Room',
      stadiumId: 'AF 3v3',
      maxPlayers: 6,
      roomType: 'ranked',
      hostUserId: 'user-stalled'
    });
    rankedRoom.activeMatchToken = 'stalled-token';

    // Simulate a hanging Supabase abort call
    vi.spyOn(authService, 'abortRankedMatch').mockImplementation(
      () =>
        new Promise(() => {
          // Never resolves
        })
    );

    const exitCodes: number[] = [];
    const result = await shutdownSignalingServer(wss, {
      signal: 'SIGTERM',
      timeoutMs: 120,
      exitProcess: true,
      onExit: (code) => exitCodes.push(code)
    });

    expect(result.timedOut).toBe(true);
    expect(result.state).toBe('stopped');
    expect(exitCodes).toEqual([1]);
  });

  it('validates Dockerfile tini ENTRYPOINT, non-root node user, Node-based HEALTHCHECK, and railway.json schema fields', () => {
    const dockerfile = fs.readFileSync(path.join(REPO_ROOT, 'Dockerfile'), 'utf8');
    expect(dockerfile).toContain('apk add --no-cache tini');
    expect(dockerfile).toContain('USER node');
    expect(dockerfile).toContain('ENTRYPOINT ["/sbin/tini", "--"]');
    expect(dockerfile).toContain('HEALTHCHECK');
    expect(dockerfile).toContain('/healthz');
    expect(dockerfile).not.toMatch(/\bcurl\b|\bwget\b/);

    const railwayRaw = fs.readFileSync(path.join(REPO_ROOT, 'railway.json'), 'utf8');
    const railway = JSON.parse(railwayRaw);
    expect(railway.$schema).toBe('https://railway.app/railway.schema.json');
    expect(railway.deploy.healthcheckPath).toBe('/readyz');
    expect(typeof railway.deploy.healthcheckTimeout).toBe('number');
    expect(railway.deploy.healthcheckTimeout).toBeGreaterThan(0);
    expect(railway.deploy.restartPolicyMaxRetries).toBe(10);
  });
});
