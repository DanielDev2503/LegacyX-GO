import http from 'node:http';
import { afterEach, describe, expect, it } from 'vitest';
import { WebSocket, WebSocketServer } from 'ws';
import { startSignalingServer, registry } from '../src/index.js';
import type { DedicatedHost } from '../src/headless/DedicatedHost.js';

async function waitFor(predicate: () => boolean, timeoutMs = 4000): Promise<void> {
  const start = Date.now();
  while (!predicate()) {
    if (Date.now() - start > timeoutMs) {
      throw new Error(`Timed out after ${timeoutMs}ms waiting for condition`);
    }
    await new Promise((r) => setTimeout(r, 25));
  }
}

async function closeWss(wss: WebSocketServer): Promise<void> {
  await new Promise<void>((resolve) => {
    wss.close(() => resolve());
  });
}

describe('Embedded DedicatedHost auto-start on startSignalingServer', () => {
  const originalEnv = {
    NODE_ENV: process.env.NODE_ENV,
    RECAPTCHA_SECRET_KEY: process.env.RECAPTCHA_SECRET_KEY,
    DEDICATED_ROOM_SECRET: process.env.DEDICATED_ROOM_SECRET,
    ENABLE_DEDICATED_BOT_HOST: process.env.ENABLE_DEDICATED_BOT_HOST
  };
  const openServers: WebSocketServer[] = [];

  afterEach(async () => {
    while (openServers.length > 0) {
      const wss = openServers.pop()!;
      await closeWss(wss);
    }
    for (const [key, val] of Object.entries(originalEnv)) {
      if (val === undefined) {
        delete process.env[key];
      } else {
        process.env[key] = val;
      }
    }
  });

  it('auto-starts the 24/7 bot room from room.config.json in production with RECAPTCHA_SECRET_KEY even without DEDICATED_ROOM_SECRET and stops cleanly on wss.close', async () => {
    process.env.NODE_ENV = 'production';
    process.env.RECAPTCHA_SECRET_KEY = 'prod-recaptcha-secret';
    delete process.env.DEDICATED_ROOM_SECRET;
    delete process.env.ENABLE_DEDICATED_BOT_HOST;

    const wss = startSignalingServer(0);
    openServers.push(wss);

    await waitFor(() => {
      const host = (wss as any).dedicatedHost as DedicatedHost | null;
      return Boolean(host?.roomId && registry.getRoomById(host.roomId));
    });

    const host = (wss as any).dedicatedHost as DedicatedHost;
    expect(host).toBeTruthy();
    expect(host.roomId).toBeTruthy();
    expect(host.getBotCount()).toBe(6);

    const registeredRoom = registry.getRoomById(host.roomId!);
    expect(registeredRoom).toBeDefined();
    expect(registeredRoom?.name).toBe('LegacyX Arena 24/7 [Bots + Humanos]');
    expect(registeredRoom?.isDedicated).toBe(true);
    expect(registeredRoom?.maxPlayers).toBe(10);

    const createdRoomId = host.roomId!;
    await closeWss(wss);
    openServers.pop();

    expect((wss as any).dedicatedHost).toBeNull();
    expect(registry.getRoomById(createdRoomId)).toBeUndefined();
  });

  it('passes DEDICATED_ROOM_SECRET validation in production and rejects untrusted isDedicated room creation without secret', async () => {
    process.env.NODE_ENV = 'production';
    process.env.RECAPTCHA_SECRET_KEY = 'prod-recaptcha-secret';
    process.env.DEDICATED_ROOM_SECRET = 'super-secret-dedicated-token';
    delete process.env.ENABLE_DEDICATED_BOT_HOST;

    const wss = startSignalingServer(0);
    openServers.push(wss);

    await waitFor(() => {
      const host = (wss as any).dedicatedHost as DedicatedHost | null;
      return Boolean(host?.roomId && registry.getRoomById(host.roomId));
    });

    const host = (wss as any).dedicatedHost as DedicatedHost;
    expect(host.config.dedicatedSecret).toBe('super-secret-dedicated-token');
    expect(registry.getRoomById(host.roomId!)?.name).toBe('LegacyX Arena 24/7 [Bots + Humanos]');

    const httpServer = (wss as any).httpServer as http.Server;
    const port = (httpServer.address() as { port: number }).port;
    const untrustedWs = new WebSocket(`ws://127.0.0.1:${port}`);

    const errorCode = await new Promise<string>((resolve, reject) => {
      const timeout = setTimeout(() => reject(new Error('Timed out waiting for ERROR')), 3000);
      untrustedWs.on('message', (data) => {
        const msg = JSON.parse(data.toString());
        if (msg.type === 'WELCOME') {
          untrustedWs.send(
            JSON.stringify({
              type: 'ROOM_CREATE',
              name: 'Spoofed Dedicated Room',
              stadiumId: 'mediano',
              maxPlayers: 6,
              isDedicated: true
            })
          );
        } else if (msg.type === 'ERROR') {
          clearTimeout(timeout);
          resolve(String(msg.code || ''));
        }
      });
      untrustedWs.on('error', (err) => {
        clearTimeout(timeout);
        reject(err);
      });
    });

    untrustedWs.close();
    expect(errorCode).toContain('CAPTCHA');
  });

  it('does not auto-start DedicatedHost when ENABLE_DEDICATED_BOT_HOST=false', async () => {
    process.env.ENABLE_DEDICATED_BOT_HOST = 'false';

    const wss = startSignalingServer(0);
    openServers.push(wss);

    const httpServer = (wss as any).httpServer as http.Server;
    if (!httpServer.listening) {
      await new Promise<void>((resolve) => httpServer.once('listening', () => resolve()));
    }
    await new Promise((r) => setTimeout(r, 100));

    expect((wss as any).dedicatedHost).toBeNull();
  });
});
