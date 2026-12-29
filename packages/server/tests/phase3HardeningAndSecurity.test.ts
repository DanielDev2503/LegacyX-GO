import { afterEach, describe, expect, it, vi } from 'vitest';
import { createServer } from 'node:http';
import { WebSocket, WebSocketServer } from 'ws';
import { RoomRegistry } from '../src/rooms/RoomRegistry.js';
import { registry as sharedRegistry, setupSignalingServer } from '../src/signalingServer.js';
import { setRecaptchaVerifierForTests } from '../src/auth/RecaptchaService.js';
import { authService } from '../src/auth/AuthService.js';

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

describe('Phase 3 Server Security: Bots Room Limit, reCAPTCHA v2 & DM Account Isolation', () => {
  const cleanups: Array<() => Promise<void> | void> = [];

  afterEach(async () => {
    setRecaptchaVerifierForTests(null);
    vi.restoreAllMocks();
    while (cleanups.length > 0) {
      await cleanups.pop()?.();
    }
  });

  it('excludes bots from P2P RoomRegistry currentPlayers limit so real humans can always join up to maxPlayers', () => {
    const localRegistry = new RoomRegistry();
    const room = localRegistry.createRoom('host-1', {
      name: 'Sala con Bots',
      stadiumId: 'mediano',
      maxPlayers: 4,
      isDedicated: false
    });
    expect(room.currentPlayers).toBe(1);

    // Host reports 4 players because 3 bots were added -> human slots remain 1/4!
    localRegistry.updateRoom(room.id, { currentPlayers: 4 });
    expect(room.currentPlayers).toBe(1);

    const joinRes = localRegistry.joinRoom('guest-1', room.id);
    expect(joinRes.ok).toBe(true);
    expect(room.currentPlayers).toBe(2);

    const join2 = localRegistry.joinRoom('guest-2', room.id);
    expect(join2.ok).toBe(true);
    expect(room.currentPlayers).toBe(3);

    const join3 = localRegistry.joinRoom('guest-3', room.id);
    expect(join3.ok).toBe(true);
    expect(room.currentPlayers).toBe(4);

    // 5th human still blocked once 4 humans are present
    const fullRes = localRegistry.joinRoom('guest-4', room.id);
    expect(fullRes.ok).toBe(false);
    if (!fullRes.ok) {
      expect(fullRes.code).toBe('ROOM_FULL');
    }
  });

  it('enforces server-side reCAPTCHA v2 check on CREATE_ROOM', async () => {
    const srv = await startTestServer();
    cleanups.push(srv.close);

    setRecaptchaVerifierForTests(async (token) => {
      if (token === 'valid-recaptcha-tok') return { ok: true };
      return { ok: false, code: 'CAPTCHA_INVALID', error: 'reCAPTCHA inválido' };
    });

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

    ws.send(
      JSON.stringify({ type: 'CREATE_ROOM', name: 'Blocked Room', captchaToken: 'bad-token' })
    );
    await vi.waitFor(() => {
      expect(messages.some((m) => m.type === 'ERROR' && m.code === 'CAPTCHA_INVALID')).toBe(true);
    });
    expect(sharedRegistry.getPublicRooms().some((r) => r.name === 'Blocked Room')).toBe(false);

    ws.send(
      JSON.stringify({
        type: 'CREATE_ROOM',
        name: 'Allowed Room',
        captchaToken: 'valid-recaptcha-tok'
      })
    );
    await vi.waitFor(() => {
      expect(messages.some((m) => m.type === 'ROOM_CREATED' && m.roomName === 'Allowed Room')).toBe(
        true
      );
    });
    expect(sharedRegistry.getPublicRooms().some((r) => r.name === 'Allowed Room')).toBe(true);
  });

  it('clears socket auth/user mapping on AUTH_LOGOUT & userId:null IDENTIFY so previous account DMs never arrive on the socket', async () => {
    const srv = await startTestServer();
    cleanups.push(srv.close);

    vi.spyOn(authService, 'verifySession').mockImplementation(async (token?: string | null) => {
      if (token === 'tok-account-a') {
        return {
          id: 'user-a-uuid',
          username: 'AccountA',
          displayName: 'AccountA',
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
        };
      }
      if (token === 'tok-sender-b') {
        return {
          id: 'user-b-uuid',
          username: 'SenderB',
          displayName: 'SenderB',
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
        };
      }
      return null;
    });
    vi.spyOn(authService, 'sendDirectMessage').mockResolvedValue({ success: true, id: 'dm-1' });

    const wsClient = new WebSocket(`ws://127.0.0.1:${srv.port}`);
    const wsSenderB = new WebSocket(`ws://127.0.0.1:${srv.port}`);
    cleanups.push(() => {
      try {
        wsClient.terminate();
      } catch {}
    });
    cleanups.push(() => {
      try {
        wsSenderB.terminate();
      } catch {}
    });

    const clientMsgs: any[] = [];
    const senderMsgs: any[] = [];
    await Promise.all([
      new Promise<void>((resolve) => {
        wsClient.on('message', (raw) => {
          const parsed = JSON.parse(raw.toString());
          clientMsgs.push(parsed);
          if (parsed.type === 'WELCOME') resolve();
        });
      }),
      new Promise<void>((resolve) => {
        wsSenderB.on('message', (raw) => {
          const parsed = JSON.parse(raw.toString());
          senderMsgs.push(parsed);
          if (parsed.type === 'WELCOME') resolve();
        });
      })
    ]);

    // Authenticate wsClient as AccountA, then log out completely
    wsClient.send(
      JSON.stringify({ type: 'AUTH_SESSION', userId: 'user-a-uuid', accessToken: 'tok-account-a' })
    );
    await new Promise((r) => setTimeout(r, 40));

    wsClient.send(JSON.stringify({ type: 'IDENTIFY', userId: null, clientSessionId: 's1' }));
    wsClient.send(JSON.stringify({ type: 'AUTH_LOGOUT', clientSessionId: 's1' }));
    await new Promise((r) => setTimeout(r, 40));

    // SenderB sends a DM to AccountA -> wsClient MUST NOT receive AccountA's DM!
    wsSenderB.send(
      JSON.stringify({
        type: 'DM_SEND',
        accessToken: 'tok-sender-b',
        receiverId: 'user-a-uuid',
        text: 'Secreto para A'
      })
    );

    await vi.waitFor(() => {
      expect(senderMsgs.some((m) => m.type === 'DM_MSG')).toBe(true);
    });
    await new Promise((r) => setTimeout(r, 60));
    expect(clientMsgs.some((m) => m.type === 'DM_MSG')).toBe(false);

    // Attempting DM_SEND from logged-out socket without accessToken is rejected immediately
    wsClient.send(JSON.stringify({ type: 'DM_SEND', receiverId: 'user-b-uuid', text: 'Spoof' }));
    await vi.waitFor(() => {
      expect(clientMsgs.some((m) => m.type === 'DM_ERROR')).toBe(true);
    });
  });
});
