import { afterEach, describe, expect, it, vi } from 'vitest';
import { createServer } from 'node:http';
import { WebSocket, WebSocketServer } from 'ws';
import { AuthService } from '../src/auth/AuthService.js';
import { setupSignalingServer } from '../src/signalingServer.js';

async function startTestServer() {
  const httpServer = createServer();
  await new Promise<void>((resolve) => httpServer.listen(0, '127.0.0.1', () => resolve()));
  const port = (httpServer.address() as any).port;
  const wss = new WebSocketServer({ server: httpServer });
  setupSignalingServer(wss);

  return {
    port,
    close: async () => {
      for (const c of wss.clients) {
        try {
          c.terminate();
        } catch {}
      }
      await new Promise<void>((resolve) => wss.close(() => resolve()));
      if (httpServer.listening) {
        await new Promise<void>((resolve) => httpServer.close(() => resolve()));
      }
    }
  };
}

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' }
  });
}

describe('Global Chat Mute Fresh Token Verification & No Service-Role Fallback', () => {
  const cleanups: Array<() => Promise<void> | void> = [];
  const origServiceRole = process.env.SUPABASE_SERVICE_ROLE_KEY;

  afterEach(async () => {
    vi.restoreAllMocks();
    if (origServiceRole === undefined) {
      delete process.env.SUPABASE_SERVICE_ROLE_KEY;
    } else {
      process.env.SUPABASE_SERVICE_ROLE_KEY = origServiceRole;
    }
    while (cleanups.length > 0) {
      await cleanups.pop()?.();
    }
  });

  it('AuthService.muteUserGlobal rejects missing accessToken without calling fetch and never uses service role key', async () => {
    process.env.SUPABASE_SERVICE_ROLE_KEY = 'super-secret-service-role-key';
    const svc = new AuthService();

    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(async () =>
      jsonResponse({
        success: true,
        user_id: 'target-uuid',
        expires_at: new Date(Date.now() + 600_000).toISOString()
      })
    );

    const missingRes = await svc.muteUserGlobal({
      accessToken: '',
      targetUsername: 'canary_user',
      minutes: 10,
      reason: 'canary'
    });
    expect(missingRes).toEqual({ success: false, error: 'No autenticado.' });
    expect(fetchSpy).not.toHaveBeenCalled();

    const okRes = await svc.muteUserGlobal({
      accessToken: 'user-jwt-token-12345',
      targetUsername: 'canary_user',
      minutes: 10,
      reason: 'canary'
    });
    expect(okRes.success).toBe(true);
    expect(fetchSpy).toHaveBeenCalledTimes(1);

    const [url, init] = fetchSpy.mock.calls[0]!;
    expect(String(url)).toContain('/rest/v1/rpc/mute_user_global');
    const headers = (init?.headers ?? {}) as Record<string, string>;
    expect(headers.Authorization).toBe('Bearer user-jwt-token-12345');
    expect(headers.apikey).not.toBe('super-secret-service-role-key');
  });

  it('rejects GLOBAL_CHAT_MUTE and /mute when accessToken is omitted, revoked (401), or moderator is demoted', async () => {
    const srv = await startTestServer();
    cleanups.push(srv.close);

    let moderatorRole: 'representante' | 'jugador' = 'representante';
    let tokenRevoked = false;
    const muteRpcCalls: Array<{ url: string; headers: Record<string, string>; body: any }> = [];

    vi.spyOn(globalThis, 'fetch').mockImplementation(
      async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input);
        const headers = (init?.headers ?? {}) as Record<string, string>;

        if (url.includes('/auth/v1/user')) {
          if (tokenRevoked || headers.Authorization !== 'Bearer valid-rep-token-12345') {
            return jsonResponse({ message: 'Invalid JWT' }, 401);
          }
          return jsonResponse({ id: 'mod-user-1' }, 200);
        }

        if (url.includes('/rest/v1/profiles') && url.includes('id=eq.mod-user-1')) {
          return jsonResponse([
            {
              id: 'mod-user-1',
              username: 'ModRep',
              display_name: 'ModRep',
              email: 'mod@example.com',
              role: moderatorRole,
              is_verified: true,
              name_changed: false,
              level: 10,
              prestige: 0
            }
          ]);
        }

        if (url.includes('/rest/v1/profiles') && url.includes('username=ilike.canary_user')) {
          return jsonResponse([{ id: 'canary-user-1' }]);
        }

        if (url.includes('/rest/v1/player_rankings')) {
          return jsonResponse([{ elo: 1200 }]);
        }

        if (url.includes('/rest/v1/rpc/mute_user_global')) {
          muteRpcCalls.push({
            url,
            headers,
            body: init?.body ? JSON.parse(String(init.body)) : null
          });
          return jsonResponse({
            success: true,
            user_id: 'canary-user-1',
            expires_at: new Date(Date.now() + 600_000).toISOString()
          });
        }

        return jsonResponse([]);
      }
    );

    const ws = new WebSocket(`ws://127.0.0.1:${srv.port}`);
    cleanups.push(() => {
      try {
        ws.terminate();
      } catch {}
    });

    const messages: any[] = [];
    await new Promise<void>((resolve) => {
      ws.on('message', (raw) => {
        const parsed = JSON.parse(raw.toString());
        messages.push(parsed);
        if (parsed.type === 'WELCOME') resolve();
      });
    });

    // 1. Authenticate WebSocket while mock Supabase returns role: "representante"
    ws.send(JSON.stringify({ type: 'AUTH_SESSION', accessToken: 'valid-rep-token-12345' }));
    await new Promise((r) => setTimeout(r, 50));

    // 2. Demote user to role: "jugador" and return HTTP 401 from /auth/v1/user
    moderatorRole = 'jugador';
    tokenRevoked = true;

    // 3a. Send GLOBAL_CHAT_MUTE omitting accessToken -> expect FORBIDDEN and 0 RPC calls
    ws.send(
      JSON.stringify({
        type: 'GLOBAL_CHAT_MUTE',
        targetUsername: 'canary_user',
        minutes: 10,
        reason: 'canary'
      })
    );
    await vi.waitFor(() => {
      expect(
        messages.filter((m) => m.type === 'GLOBAL_CHAT_ERROR' && m.code === 'FORBIDDEN')
      ).toHaveLength(1);
    });
    expect(muteRpcCalls).toHaveLength(0);

    // 3b. Send GLOBAL_CHAT_SEND "/mute" omitting accessToken -> expect FORBIDDEN and 0 RPC calls
    ws.send(
      JSON.stringify({
        type: 'GLOBAL_CHAT_SEND',
        region: 'canal_1',
        text: '/mute canary_user 10 canary'
      })
    );
    await vi.waitFor(() => {
      expect(
        messages.filter((m) => m.type === 'GLOBAL_CHAT_ERROR' && m.code === 'FORBIDDEN')
      ).toHaveLength(2);
    });
    expect(muteRpcCalls).toHaveLength(0);

    // 3c. Send GLOBAL_CHAT_MUTE with revoked token -> expect FORBIDDEN and 0 RPC calls
    ws.send(
      JSON.stringify({
        type: 'GLOBAL_CHAT_MUTE',
        accessToken: 'valid-rep-token-12345',
        targetUsername: 'canary_user',
        minutes: 10,
        reason: 'canary'
      })
    );
    await vi.waitFor(() => {
      expect(
        messages.filter((m) => m.type === 'GLOBAL_CHAT_ERROR' && m.code === 'FORBIDDEN')
      ).toHaveLength(3);
    });
    expect(muteRpcCalls).toHaveLength(0);

    // 3d. Re-enable token validity (200) while keeping demoted role: "jugador" -> still FORBIDDEN
    tokenRevoked = false;
    ws.send(
      JSON.stringify({
        type: 'GLOBAL_CHAT_SEND',
        region: 'canal_1',
        accessToken: 'valid-rep-token-12345',
        text: '/mute canary_user 10 canary'
      })
    );
    await vi.waitFor(() => {
      expect(
        messages.filter((m) => m.type === 'GLOBAL_CHAT_ERROR' && m.code === 'FORBIDDEN')
      ).toHaveLength(4);
    });
    expect(muteRpcCalls).toHaveLength(0);
  });

  it('does not apply in-memory mute when mute_user_global RPC rejects, and succeeds when active moderator sends valid token', async () => {
    const srv = await startTestServer();
    cleanups.push(srv.close);

    let rpcShouldFail = true;
    const muteRpcAuthHeaders: string[] = [];

    vi.spyOn(globalThis, 'fetch').mockImplementation(
      async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input);
        const headers = (init?.headers ?? {}) as Record<string, string>;

        if (url.includes('/auth/v1/user')) {
          if (headers.Authorization === 'Bearer valid-rep-token-12345') {
            return jsonResponse({ id: 'mod-user-2' }, 200);
          }
          if (headers.Authorization === 'Bearer valid-target-token-999') {
            return jsonResponse({ id: 'canary-user-2' }, 200);
          }
          return jsonResponse({ message: 'Invalid JWT' }, 401);
        }

        if (url.includes('/rest/v1/profiles') && url.includes('id=eq.mod-user-2')) {
          return jsonResponse([
            {
              id: 'mod-user-2',
              username: 'ActiveRep',
              display_name: 'ActiveRep',
              email: 'rep@example.com',
              role: 'representante',
              is_verified: true,
              name_changed: false,
              level: 10,
              prestige: 0
            }
          ]);
        }

        if (url.includes('/rest/v1/profiles') && url.includes('id=eq.canary-user-2')) {
          return jsonResponse([
            {
              id: 'canary-user-2',
              username: 'canary_user_2',
              display_name: 'canary_user_2',
              email: 'canary2@example.com',
              role: 'jugador',
              is_verified: true,
              name_changed: false,
              level: 5,
              prestige: 0
            }
          ]);
        }

        if (url.includes('/rest/v1/profiles') && url.includes('username=ilike.canary_user_2')) {
          return jsonResponse([{ id: 'canary-user-2' }]);
        }

        if (url.includes('/rest/v1/player_rankings')) {
          return jsonResponse([{ elo: 1100 }]);
        }

        if (url.includes('/rest/v1/rpc/mute_user_global')) {
          muteRpcAuthHeaders.push(headers.Authorization || '');
          if (rpcShouldFail) {
            return jsonResponse({
              success: false,
              error: 'Solo superadmin o representante puede mutear en Chat Global.'
            });
          }
          return jsonResponse({
            success: true,
            user_id: 'canary-user-2',
            expires_at: new Date(Date.now() + 600_000).toISOString()
          });
        }

        return jsonResponse([]);
      }
    );

    const wsMod = new WebSocket(`ws://127.0.0.1:${srv.port}`);
    const wsTarget = new WebSocket(`ws://127.0.0.1:${srv.port}`);
    cleanups.push(() => {
      try {
        wsMod.terminate();
      } catch {}
    });
    cleanups.push(() => {
      try {
        wsTarget.terminate();
      } catch {}
    });

    const modMsgs: any[] = [];
    const targetMsgs: any[] = [];
    await Promise.all([
      new Promise<void>((resolve) => {
        wsMod.on('message', (raw) => {
          const parsed = JSON.parse(raw.toString());
          modMsgs.push(parsed);
          if (parsed.type === 'WELCOME') resolve();
        });
      }),
      new Promise<void>((resolve) => {
        wsTarget.on('message', (raw) => {
          const parsed = JSON.parse(raw.toString());
          targetMsgs.push(parsed);
          if (parsed.type === 'WELCOME') resolve();
        });
      })
    ]);

    wsTarget.send(JSON.stringify({ type: 'AUTH_SESSION', accessToken: 'valid-target-token-999' }));
    wsTarget.send(JSON.stringify({ type: 'GLOBAL_CHAT_JOIN', region: 'canal_1' }));
    await new Promise((r) => setTimeout(r, 50));

    // Case 1: RPC rejects mute -> mod receives FORBIDDEN, target receives no mute notice and can still chat
    wsMod.send(
      JSON.stringify({
        type: 'GLOBAL_CHAT_MUTE',
        accessToken: 'valid-rep-token-12345',
        targetUsername: 'canary_user_2',
        minutes: 10,
        reason: 'db-rejected'
      })
    );
    await vi.waitFor(() => {
      expect(modMsgs.some((m) => m.type === 'GLOBAL_CHAT_ERROR' && m.code === 'FORBIDDEN')).toBe(
        true
      );
    });
    expect(modMsgs.some((m) => m.type === 'GLOBAL_CHAT_MUTE_RESULT')).toBe(false);
    expect(targetMsgs.some((m) => m.type === 'GLOBAL_CHAT_MUTE_NOTICE')).toBe(false);

    // Target can still send a global chat message because in-memory mute was NOT applied
    wsTarget.send(
      JSON.stringify({
        type: 'GLOBAL_CHAT_SEND',
        region: 'canal_1',
        accessToken: 'valid-target-token-999',
        text: 'Todavia puedo hablar'
      })
    );
    await vi.waitFor(() => {
      expect(
        targetMsgs.some(
          (m) => m.type === 'GLOBAL_CHAT_MSG' && m.message?.content === 'Todavia puedo hablar'
        )
      ).toBe(true);
    });

    // Case 2: RPC succeeds -> mod receives GLOBAL_CHAT_MUTE_RESULT, target receives GLOBAL_CHAT_MUTE_NOTICE
    rpcShouldFail = false;
    wsMod.send(
      JSON.stringify({
        type: 'GLOBAL_CHAT_MUTE',
        accessToken: 'valid-rep-token-12345',
        targetUsername: 'canary_user_2',
        minutes: 10,
        reason: 'spam'
      })
    );
    await vi.waitFor(() => {
      expect(modMsgs.some((m) => m.type === 'GLOBAL_CHAT_MUTE_RESULT' && m.success === true)).toBe(
        true
      );
      expect(targetMsgs.some((m) => m.type === 'GLOBAL_CHAT_MUTE_NOTICE')).toBe(true);
    });
    expect(muteRpcAuthHeaders).toEqual([
      'Bearer valid-rep-token-12345',
      'Bearer valid-rep-token-12345'
    ]);
  });
});
