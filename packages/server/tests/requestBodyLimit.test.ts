import { describe, it, expect, beforeAll, afterAll, afterEach, vi } from 'vitest';
import http from 'node:http';
import net from 'node:net';
import { createHttpServer, authService } from '../src/index.js';

function sendPostRequest(
  port: number,
  urlPath: string,
  body: string | Buffer,
  headers: Record<string, string> = {}
): Promise<{ status: number; headers: http.IncomingHttpHeaders; body: string }> {
  return new Promise((resolve, reject) => {
    const payload = Buffer.isBuffer(body) ? body : Buffer.from(body, 'utf8');
    const req = http.request(
      {
        hostname: '127.0.0.1',
        port,
        path: urlPath,
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Content-Length': String(payload.length),
          ...headers
        }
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
    req.end(payload);
  });
}

function parseRawHttpBody(rawResponse: string): string {
  const sepIndex = rawResponse.indexOf('\r\n\r\n');
  if (sepIndex === -1) return '';
  const headerSection = rawResponse.slice(0, sepIndex);
  const bodySection = rawResponse.slice(sepIndex + 4);
  if (!/transfer-encoding:\s*chunked/i.test(headerSection)) {
    return bodySection;
  }
  let decoded = '';
  let offset = 0;
  while (offset < bodySection.length) {
    const lineEnd = bodySection.indexOf('\r\n', offset);
    if (lineEnd === -1) break;
    const chunkSize = Number.parseInt(bodySection.slice(offset, lineEnd).trim(), 16);
    if (!Number.isFinite(chunkSize) || chunkSize === 0) break;
    const dataStart = lineEnd + 2;
    decoded += bodySection.slice(dataStart, dataStart + chunkSize);
    offset = dataStart + chunkSize + 2;
  }
  return decoded;
}

describe('HTTP API JSON body limit (256 KB) and stream abort handling', () => {
  let server: http.Server;
  let port: number;

  beforeAll(async () => {
    server = createHttpServer();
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
  });

  it('allows valid JSON bodies under 256,000 bytes to reach authService.login', async () => {
    const loginSpy = vi
      .spyOn(authService, 'login')
      .mockResolvedValue({ success: false, error: 'Credenciales inválidas.' } as any);

    const res = await sendPostRequest(
      port,
      '/api/auth/login',
      JSON.stringify({ identifier: 'player1', password: 'secret' })
    );

    expect(res.status).toBe(401);
    expect(loginSpy).toHaveBeenCalledWith({ identifier: 'player1', password: 'secret' });
    expect(JSON.parse(res.body)).toEqual({
      success: false,
      error: 'Credenciales inválidas.',
      error_code: 'AUTH_INVALID_CREDENTIALS'
    });
  });

  it('returns HTTP 400 with existing JSON error shape for malformed JSON', async () => {
    const loginSpy = vi.spyOn(authService, 'login');

    const res = await sendPostRequest(port, '/api/auth/login', '{"identifier": "broken"');

    expect(res.status).toBe(400);
    expect(res.headers['access-control-allow-origin']).toBe('*');
    expect(JSON.parse(res.body)).toEqual({
      success: false,
      error: 'JSON inválido',
      error_code: 'INVALID_JSON'
    });
    expect(loginSpy).not.toHaveBeenCalled();
  });

  it('immediately returns HTTP 413 with Connection: close when Content-Length exceeds 256,000 bytes without buffering', async () => {
    const loginSpy = vi.spyOn(authService, 'login');

    const responseText = await new Promise<string>((resolve, reject) => {
      const socket = net.connect({ host: '127.0.0.1', port });
      let received = '';
      let settled = false;

      const finish = () => {
        if (settled) return;
        settled = true;
        resolve(received);
      };

      socket.on('connect', () => {
        // Send only headers declaring Content-Length > 256,000 and no body bytes at all.
        socket.write(
          'POST /api/auth/login HTTP/1.1\r\n' +
            `Host: 127.0.0.1:${port}\r\n` +
            'Content-Type: application/json\r\n' +
            'Content-Length: 300000\r\n' +
            'Connection: keep-alive\r\n\r\n'
        );
      });

      socket.on('data', (chunk) => {
        received += chunk.toString('utf8');
      });

      socket.on('close', finish);
      socket.on('end', finish);
      socket.on('error', (err) => {
        if (received.length > 0) {
          finish();
        } else if (!settled) {
          settled = true;
          reject(err);
        }
      });
    });

    expect(responseText).toMatch(/^HTTP\/1\.1 413 /);
    expect(responseText.toLowerCase()).toContain('connection: close');
    expect(responseText.toLowerCase()).toContain('access-control-allow-origin: *');
    expect(JSON.parse(parseRawHttpBody(responseText))).toEqual({
      success: false,
      error: 'Payload demasiado grande',
      error_code: 'PAYLOAD_TOO_LARGE'
    });
    expect(loginSpy).not.toHaveBeenCalled();
  });

  it('measures payload size in UTF-8 bytes rather than UTF-16 string length', async () => {
    const loginSpy = vi.spyOn(authService, 'login');
    // 'é' is 1 UTF-16 code unit (string.length === 1) but 2 UTF-8 bytes.
    // 140,000 'é' characters = 140,018 UTF-16 chars (< 256,000) but > 280,000 UTF-8 bytes (> 256,000).
    const payload = JSON.stringify({ identifier: 'é'.repeat(140_000) });
    expect(payload.length).toBeLessThan(256_000);
    expect(Buffer.byteLength(payload, 'utf8')).toBeGreaterThan(256_000);

    const responseText = await new Promise<string>((resolve, reject) => {
      const socket = net.connect({ host: '127.0.0.1', port });
      let received = '';
      let settled = false;

      const finish = () => {
        if (settled) return;
        settled = true;
        resolve(received);
      };

      socket.on('connect', () => {
        const chunkBuf = Buffer.from(payload, 'utf8');
        socket.write(
          'POST /api/auth/login HTTP/1.1\r\n' +
            `Host: 127.0.0.1:${port}\r\n` +
            'Content-Type: application/json\r\n' +
            'Transfer-Encoding: chunked\r\n' +
            'Connection: keep-alive\r\n\r\n'
        );
        socket.write(`${chunkBuf.length.toString(16)}\r\n`);
        socket.write(chunkBuf);
        socket.write('\r\n0\r\n\r\n');
      });

      socket.on('data', (chunk) => {
        received += chunk.toString('utf8');
      });
      socket.on('close', finish);
      socket.on('end', finish);
      socket.on('error', (err) => {
        if (received.length > 0) {
          finish();
        } else if (!settled) {
          settled = true;
          reject(err);
        }
      });
    });

    expect(responseText).toMatch(/^HTTP\/1\.1 413 /);
    expect(responseText.toLowerCase()).toContain('connection: close');
    expect(loginSpy).not.toHaveBeenCalled();
  });

  it('aborts oversized chunked stream with HTTP 413, Connection: close, and rejects subsequent chunks', async () => {
    const loginSpy = vi.spyOn(authService, 'login');

    const result = await new Promise<{
      statusCode: number;
      hasConnectionClose: boolean;
      bodyText: string;
      socketClosedBeforeExtraWrites: boolean;
      extraWriteFailed: boolean;
    }>((resolve, reject) => {
      const socket = net.connect({ host: '127.0.0.1', port });
      let received = '';
      let socketClosed = false;
      let extraWriteFailed = false;

      const chunkData = Buffer.alloc(64 * 1024, 'a');
      const chunkFrame = Buffer.concat([
        Buffer.from(`${chunkData.length.toString(16)}\r\n`, 'ascii'),
        chunkData,
        Buffer.from('\r\n', 'ascii')
      ]);

      socket.on('data', (d) => {
        received += d.toString('utf8');
      });

      socket.on('close', () => {
        socketClosed = true;
      });

      socket.on('error', () => {
        extraWriteFailed = true;
      });

      socket.on('connect', async () => {
        try {
          const headers =
            'POST /api/auth/login HTTP/1.1\r\n' +
            `Host: 127.0.0.1:${port}\r\n` +
            'Content-Type: application/json\r\n' +
            'Transfer-Encoding: chunked\r\n' +
            'Connection: keep-alive\r\n\r\n';
          socket.write(headers);

          // Stream 5 x 64 KB chunks (320 KB)
          for (let i = 0; i < 5; i++) {
            if (!socket.destroyed && socket.writable) {
              socket.write(chunkFrame);
            }
          }

          // Wait 300 ms for the limit-exceeded response
          await new Promise((r) => setTimeout(r, 300));

          const socketClosedBeforeExtraWrites =
            socketClosed || socket.destroyed || !socket.writable;

          // Attempt to send 12 more 64 KB chunks (768 KB)
          for (let i = 0; i < 12; i++) {
            if (socketClosed || socket.destroyed || !socket.writable) {
              extraWriteFailed = true;
              break;
            }
            socket.write(chunkFrame, (err) => {
              if (err) extraWriteFailed = true;
            });
          }

          await new Promise((r) => setTimeout(r, 100));

          const statusMatch = received.match(/^HTTP\/1\.1 (\d{3}) /);
          const statusCode = statusMatch ? Number(statusMatch[1]) : 0;
          const headerSection = received.split('\r\n\r\n')[0] || '';
          const bodyText = parseRawHttpBody(received);
          const hasConnectionClose = /^connection:\s*close$/im.test(headerSection);

          socket.destroy();
          resolve({
            statusCode,
            hasConnectionClose,
            bodyText,
            socketClosedBeforeExtraWrites,
            extraWriteFailed
          });
        } catch (err) {
          socket.destroy();
          reject(err);
        }
      });
    });

    expect(result.statusCode).toBe(413);
    expect(result.hasConnectionClose).toBe(true);
    expect(JSON.parse(result.bodyText)).toEqual({
      success: false,
      error: 'Payload demasiado grande',
      error_code: 'PAYLOAD_TOO_LARGE'
    });
    expect(result.socketClosedBeforeExtraWrites || result.extraWriteFailed).toBe(true);
    expect(loginSpy).not.toHaveBeenCalled();
  });

  it('does not crash or send HTTP 500 when a client disconnects mid-upload', async () => {
    const loginSpy = vi.spyOn(authService, 'login');
    const received = await new Promise<string>((resolve) => {
      const socket = net.connect({ host: '127.0.0.1', port });
      let data = '';
      socket.on('data', (chunk) => {
        data += chunk.toString('utf8');
      });
      socket.on('close', () => resolve(data));
      socket.on('error', () => resolve(data));
      socket.on('connect', () => {
        socket.write(
          'POST /api/auth/login HTTP/1.1\r\n' +
            `Host: 127.0.0.1:${port}\r\n` +
            'Content-Type: application/json\r\n' +
            'Content-Length: 1000\r\n\r\n{"partial":'
        );
        setTimeout(() => socket.destroy(), 30);
      });
    });

    expect(received).not.toMatch(/HTTP\/1\.1 500/);
    expect(loginSpy).not.toHaveBeenCalled();
  });
});
