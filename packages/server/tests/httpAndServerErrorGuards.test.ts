import { describe, it, expect, beforeAll, afterAll, afterEach, vi } from 'vitest';
import fs from 'node:fs';
import http from 'node:http';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { PassThrough } from 'node:stream';
import { WebSocketServer } from 'ws';
import { createHttpServer, startSignalingServer, setupSignalingServer } from '../src/index.js';

function sendRawHttp(port: number, rawRequest: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    const socket = net.createConnection({ host: '127.0.0.1', port }, () => {
      socket.write(rawRequest);
    });
    socket.on('data', (chunk) => chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk)));
    socket.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    socket.on('close', () => resolve(Buffer.concat(chunks).toString('utf8')));
    socket.on('error', reject);
  });
}

function sendGetRequest(
  port: number,
  urlPath: string,
  headers: Record<string, string> = {}
): Promise<{ status: number; headers: http.IncomingHttpHeaders; body: string }> {
  return new Promise((resolve, reject) => {
    const req = http.request(
      {
        hostname: '127.0.0.1',
        port,
        path: urlPath,
        method: 'GET',
        headers
      },
      (res) => {
        const chunks: Buffer[] = [];
        res.on('data', (chunk) => chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk)));
        res.on('end', () => {
          resolve({
            status: res.statusCode ?? 0,
            headers: res.headers,
            body: Buffer.concat(chunks).toString('utf8')
          });
        });
      }
    );
    req.on('error', reject);
    req.end();
  });
}

describe('HTTP URL parsing, media stream, and server error guards', () => {
  let tempDistDir: string;
  let mediaIntroDir: string;
  let mediaFilePath: string;
  let server: http.Server;
  let port: number;

  beforeAll(async () => {
    tempDistDir = fs.mkdtempSync(path.join(os.tmpdir(), 'legacyx-http-guards-'));
    fs.writeFileSync(
      path.join(tempDistDir, 'index.html'),
      '<!doctype html><html><body>OK</body></html>'
    );
    mediaIntroDir = path.join(tempDistDir, 'media', 'intro');
    fs.mkdirSync(mediaIntroDir, { recursive: true });
    mediaFilePath = path.join(mediaIntroDir, 'sample.mp4');
    fs.writeFileSync(mediaFilePath, Buffer.from('0123456789abcdef'));

    server = createHttpServer(tempDistDir);
    await new Promise<void>((resolve) => {
      server.listen(0, '127.0.0.1', () => {
        const addr = server.address();
        port = typeof addr === 'object' && addr ? addr.port : 0;
        resolve();
      });
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  afterAll(async () => {
    if (server?.listening) {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
    fs.rmSync(tempDistDir, { recursive: true, force: true });
  });

  it('returns HTTP 400 for a malformed Host header without crashing the server', async () => {
    const rawRes = await sendRawHttp(
      port,
      'GET /some-route HTTP/1.1\r\nHost: [::1\r\nConnection: close\r\n\r\n'
    );

    expect(rawRes).toMatch(/^HTTP\/1\.1 400 Bad Request/i);

    const health = await sendGetRequest(port, '/healthz');
    expect(health.status).toBe(200);
  });

  it('catches unexpected errors in createHttpServer and returns HTTP 500 when headers are not sent', async () => {
    const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const resolveSpy = vi.spyOn(path, 'resolve').mockImplementationOnce(() => {
      throw new Error('simulated unexpected handler throw');
    });

    const res = await sendGetRequest(port, '/');

    expect(res.status).toBe(500);
    expect(res.body).toContain('Internal Server Error');
    expect(resolveSpy).toHaveBeenCalled();
    expect(consoleErrorSpy).toHaveBeenCalled();
  });

  it('treats fs.statSync errors on media files and static paths as 404/fallback without crashing', async () => {
    const realStatSync = fs.statSync.bind(fs);
    vi.spyOn(fs, 'statSync').mockImplementation((targetPath, options) => {
      if (
        String(targetPath).includes('unreadable.mp4') ||
        String(targetPath).includes('broken-static')
      ) {
        const err = Object.assign(new Error('EACCES: permission denied'), { code: 'EACCES' });
        throw err;
      }
      return realStatSync(targetPath, options as any);
    });

    const mediaRes = await sendGetRequest(port, '/media/intro/unreadable.mp4');
    expect(mediaRes.status).toBe(404);

    const staticRes = await sendGetRequest(port, '/broken-static');
    expect(staticRes.status).toBe(404);

    const health = await sendGetRequest(port, '/healthz');
    expect(health.status).toBe(200);
  });

  it('handles failing media ReadStream on 200 and 206 responses without crashing', async () => {
    const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const realStatSync = fs.statSync.bind(fs);
    vi.spyOn(fs, 'statSync').mockImplementation((targetPath, options) => {
      const p = String(targetPath);
      if (p.endsWith('video intro')) {
        const err = Object.assign(new Error('ENOENT'), { code: 'ENOENT' });
        throw err;
      }
      return realStatSync(targetPath, options as any);
    });

    const triggerFailingStream = (headers: Record<string, string>) => {
      const failingStream = new PassThrough();
      vi.spyOn(fs, 'createReadStream').mockImplementationOnce(() => {
        failingStream.write('0123');
        setTimeout(() => {
          failingStream.emit('error', new Error('EIO: simulated disk read failure'));
        }, 20);
        return failingStream as unknown as fs.ReadStream;
      });

      return new Promise<{ status: number; errored: boolean }>((resolve) => {
        let status = 0;
        let settled = false;
        const finish = (errored: boolean) => {
          if (settled) return;
          settled = true;
          resolve({ status, errored });
        };

        const req = http.request(
          {
            hostname: '127.0.0.1',
            port,
            path: '/media/intro/sample.mp4',
            method: 'GET',
            headers
          },
          (res) => {
            status = res.statusCode ?? 0;
            res.resume();
            res.on('aborted', () => finish(true));
            res.on('error', () => finish(true));
            res.on('close', () => finish(true));
            res.on('end', () => finish(false));
          }
        );
        req.on('error', () => finish(true));
        req.end();
      });
    };

    const fullResult = await triggerFailingStream({});
    expect(fullResult.status).toBe(200);
    expect(fullResult.errored).toBe(true);

    const rangeResult = await triggerFailingStream({ Range: 'bytes=0-7' });
    expect(rangeResult.status).toBe(206);
    expect(rangeResult.errored).toBe(true);

    expect(consoleErrorSpy).toHaveBeenCalled();

    const health = await sendGetRequest(port, '/healthz');
    expect(health.status).toBe(200);
  });

  it('destroys active media ReadStream when client disconnects mid-transfer', async () => {
    const realStatSync = fs.statSync.bind(fs);
    vi.spyOn(fs, 'statSync').mockImplementation((targetPath, options) => {
      const p = String(targetPath);
      if (p.endsWith('video intro')) {
        const err = Object.assign(new Error('ENOENT'), { code: 'ENOENT' });
        throw err;
      }
      return realStatSync(targetPath, options as any);
    });

    const slowStream = new PassThrough();
    const destroySpy = vi.spyOn(slowStream, 'destroy');
    vi.spyOn(fs, 'createReadStream').mockImplementationOnce(() => {
      slowStream.write('0123');
      return slowStream as unknown as fs.ReadStream;
    });

    await new Promise<void>((resolve) => {
      const req = http.request(
        {
          hostname: '127.0.0.1',
          port,
          path: '/media/intro/sample.mp4',
          method: 'GET'
        },
        (res) => {
          res.once('data', () => {
            req.destroy();
            setTimeout(resolve, 50);
          });
        }
      );
      req.on('error', () => {});
      req.end();
    });

    expect(destroySpy).toHaveBeenCalled();
  });

  it('handles emitted HTTP server and WebSocketServer error events cleanly', async () => {
    const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const customHttpServer = createHttpServer(tempDistDir);
    const wss = startSignalingServer(0, customHttpServer);

    const httpErr = new Error('simulated http server error');
    const wssErr = new Error('simulated wss error');

    try {
      expect(() => {
        customHttpServer.emit('error', httpErr);
      }).not.toThrow();

      expect(() => {
        wss.emit('error', wssErr);
      }).not.toThrow();

      expect(consoleErrorSpy).toHaveBeenCalledWith(
        '[LegacyX-GO Server] HTTP server error:',
        httpErr
      );
      expect(consoleErrorSpy).toHaveBeenCalledWith(
        '[LegacyX-GO Signaling] WebSocketServer error:',
        wssErr
      );
    } finally {
      await new Promise<void>((resolve) => wss.close(() => resolve()));
    }

    const standaloneWss = new WebSocketServer({ noServer: true });
    setupSignalingServer(standaloneWss);
    try {
      expect(() => {
        standaloneWss.emit('error', new Error('simulated standalone wss error'));
      }).not.toThrow();
    } finally {
      await new Promise<void>((resolve) => standaloneWss.close(() => resolve()));
    }
  });
});
