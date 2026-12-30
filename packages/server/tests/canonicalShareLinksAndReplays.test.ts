import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AuthService } from '../src/auth/AuthService.js';
import {
  buildAndroidAssetLinksPayload,
  buildAppleAppSiteAssociationPayload,
  createHttpServer
} from '../src/index.js';
import { isKnownServerRoute, resolveRouteSeoMeta } from '../src/seo/routeMetadata.js';

function requestHttp(
  port: number,
  reqPath: string,
  options: { method?: string; headers?: Record<string, string>; body?: string } = {}
): Promise<{ status: number; headers: http.IncomingHttpHeaders; body: string }> {
  return new Promise((resolve, reject) => {
    const req = http.request(
      {
        hostname: '127.0.0.1',
        port,
        path: reqPath,
        method: options.method ?? 'GET',
        headers: {
          ...(options.body ? { 'Content-Length': Buffer.byteLength(options.body).toString() } : {}),
          ...(options.headers ?? {})
        }
      },
      (res) => {
        const chunks: Buffer[] = [];
        res.on('data', (chunk) => chunks.push(Buffer.from(chunk)));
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
    if (options.body) req.write(options.body);
    req.end();
  });
}

describe('Canonical /room & /replay share links, assetlinks.json, and public replay API', () => {
  let tmpDir: string;
  let server: http.Server;
  let port: number;
  let originalFetch: typeof globalThis.fetch;

  const replaysDb = new Map<
    string,
    {
      id: string;
      user_id: string;
      name: string;
      storage_path: string;
      stadium_id: string;
      duration_seconds: number;
      red_score: number;
      blue_score: number;
      red_acronym: string;
      blue_acronym: string;
      is_public: boolean;
      created_at: string;
    }
  >();

  beforeEach(async () => {
    originalFetch = globalThis.fetch;
    replaysDb.clear();
    replaysDb.set('rep-public-01', {
      id: 'rep-public-01',
      user_id: 'owner-user-1',
      name: 'Clasico 3v3',
      storage_path: 'owner-user-1/rep-public-01.lxr.gz',
      stadium_id: 'grande',
      duration_seconds: 185,
      red_score: 4,
      blue_score: 2,
      red_acronym: 'RED',
      blue_acronym: 'BLU',
      is_public: true,
      created_at: '2026-12-29T12:00:00.000Z'
    });
    replaysDb.set('rep-private-02', {
      id: 'rep-private-02',
      user_id: 'owner-user-1',
      name: 'Entreno Secreto',
      storage_path: 'owner-user-1/rep-private-02.lxr.gz',
      stadium_id: 'mediano',
      duration_seconds: 60,
      red_score: 1,
      blue_score: 0,
      red_acronym: 'RED',
      blue_acronym: 'BLU',
      is_public: false,
      created_at: '2026-12-29T12:00:00.000Z'
    });

    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'legacyx-share-links-'));
    fs.writeFileSync(
      path.join(tmpDir, 'index.html'),
      `<!DOCTYPE html><html lang="es"><head><title>LegacyX-GO</title><meta name="description" content="d"><meta name="robots" content="index, follow"><link rel="canonical" href="https://www.legacyxgo.com/"><meta property="og:title" content="t"><meta property="og:description" content="d"><meta property="og:url" content="https://www.legacyxgo.com/"><meta property="og:image" content="https://www.legacyxgo.com/og-legacyxgo.png"><meta name="twitter:title" content="t"><meta name="twitter:description" content="d"><meta name="twitter:image" content="https://www.legacyxgo.com/og-legacyxgo.png"></head><body><div id="app"></div></body></html>`,
      'utf8'
    );

    process.env.SUPABASE_URL = 'https://supabase.test';
    process.env.SUPABASE_ANON_KEY = 'anon-key-test';
    process.env.SUPABASE_SERVICE_ROLE_KEY = 'super-secret-service-role-key-do-not-leak';

    const mockFetch = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      const method = (init?.method || 'GET').toUpperCase();

      if (url.includes('/rest/v1/user_replays')) {
        const parsed = new URL(url);
        const idEq = (parsed.searchParams.get('id') || '').replace(/^eq\./, '');
        const isPublicFilter = parsed.searchParams.get('is_public');
        const userEq = (parsed.searchParams.get('user_id') || '').replace(/^eq\./, '');
        const row = replaysDb.get(idEq);

        if (method === 'PATCH') {
          if (!row || (userEq && row.user_id !== userEq)) {
            return new Response(JSON.stringify([]), {
              status: 200,
              headers: { 'Content-Type': 'application/json' }
            });
          }
          const body = JSON.parse(String(init?.body || '{}')) as { is_public?: boolean };
          row.is_public = Boolean(body.is_public);
          return new Response(JSON.stringify([row]), {
            status: 200,
            headers: { 'Content-Type': 'application/json' }
          });
        }

        if (!row) {
          return new Response(JSON.stringify([]), {
            status: 200,
            headers: { 'Content-Type': 'application/json' }
          });
        }
        if (isPublicFilter === 'eq.true' && !row.is_public) {
          return new Response(JSON.stringify([]), {
            status: 200,
            headers: { 'Content-Type': 'application/json' }
          });
        }
        return new Response(JSON.stringify([row]), {
          status: 200,
          headers: { 'Content-Type': 'application/json' }
        });
      }

      if (url.includes('/storage/v1/object/sign/replays/')) {
        return new Response(
          JSON.stringify({ signedURL: '/object/sign/replays/signed-token-123?token=abc' }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }

      return new Response(JSON.stringify({}), { status: 404 });
    });
    globalThis.fetch = mockFetch as unknown as typeof globalThis.fetch;

    const customAuth = new AuthService();
    vi.spyOn(customAuth, 'verifySession').mockImplementation(async (token?: string | null) => {
      if (token === 'valid-owner-jwt') {
        return {
          id: 'owner-user-1',
          username: 'OwnerOne',
          email: 'owner@test.local',
          role: 'jugador'
        } as any;
      }
      return null;
    });

    server = createHttpServer(tmpDir, { authService: customAuth });
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
    const addr = server.address();
    if (!addr || typeof addr === 'string') throw new Error('Failed to bind server');
    port = addr.port;
  });

  afterEach(async () => {
    globalThis.fetch = originalFetch;
    delete process.env.ANDROID_ASSETLINKS_SHA256_FINGERPRINTS;
    delete process.env.ANDROID_APP_PACKAGE_NAME;
    delete process.env.APPLE_TEAM_ID;
    delete process.env.IOS_BUNDLE_ID;
    delete process.env.APPLE_APP_BUNDLE_ID;
    vi.restoreAllMocks();
    await new Promise<void>((resolve) => server.close(() => resolve()));
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it('serves /.well-known/assetlinks.json with fallback and env var overrides', async () => {
    const defaultRes = await requestHttp(port, '/.well-known/assetlinks.json');
    expect(defaultRes.status).toBe(200);
    expect(String(defaultRes.headers['content-type'])).toContain('application/json');
    const defaultJson = JSON.parse(defaultRes.body);
    expect(defaultJson[0].relation).toContain('delegate_permission/common.handle_all_urls');
    expect(defaultJson[0].target.package_name).toBe('com.legacyx.go');
    expect(defaultJson[0].target.sha256_cert_fingerprints.length).toBeGreaterThan(0);

    process.env.ANDROID_APP_PACKAGE_NAME = 'com.legacyx.go.beta';
    process.env.ANDROID_ASSETLINKS_SHA256_FINGERPRINTS = 'AA:BB:CC, DD:EE:FF';
    const overrideRes = await requestHttp(port, '/.well-known/assetlinks.json');
    expect(overrideRes.status).toBe(200);
    const overrideJson = JSON.parse(overrideRes.body);
    expect(overrideJson[0].target.package_name).toBe('com.legacyx.go.beta');
    expect(overrideJson[0].target.sha256_cert_fingerprints).toEqual(['AA:BB:CC', 'DD:EE:FF']);

    const built = buildAndroidAssetLinksPayload(process.env);
    expect(built[0]?.target.package_name).toBe('com.legacyx.go.beta');
  });

  it('serves /.well-known/apple-app-site-association as HTTP 200 JSON without redirects on www.legacyxgo.com', async () => {
    const fallbackRes = await requestHttp(port, '/.well-known/apple-app-site-association', {
      headers: { Host: 'www.legacyxgo.com' }
    });
    expect(fallbackRes.status).toBe(200);
    expect(fallbackRes.headers['content-type']).toBe('application/json; charset=utf-8');
    expect(fallbackRes.headers.location).toBeUndefined();
    const fallbackJson = JSON.parse(fallbackRes.body);
    expect(fallbackJson.applinks).toEqual({ apps: [], details: [] });
    expect(fallbackJson.webcredentials).toEqual({ apps: [] });

    // Invalid Apple Team ID safely falls back to empty details
    process.env.APPLE_TEAM_ID = 'not-valid';
    const invalidRes = await requestHttp(port, '/.well-known/apple-app-site-association');
    expect(invalidRes.status).toBe(200);
    expect(JSON.parse(invalidRes.body).applinks.details).toEqual([]);

    // Valid Apple Team ID + custom bundle ID emits Universal Links components
    process.env.APPLE_TEAM_ID = 'abcde12345';
    process.env.IOS_BUNDLE_ID = 'com.legacyx.go';
    const configuredRes = await requestHttp(port, '/.well-known/apple-app-site-association', {
      headers: { Host: 'www.legacyxgo.com' }
    });
    expect(configuredRes.status).toBe(200);
    expect(configuredRes.headers['content-type']).toBe('application/json; charset=utf-8');
    const configuredJson = JSON.parse(configuredRes.body);
    expect(configuredJson.applinks.details).toHaveLength(1);
    expect(configuredJson.applinks.details[0].appIDs).toEqual(['ABCDE12345.com.legacyx.go']);
    expect(
      configuredJson.applinks.details[0].components.map((c: { '/': string }) => c['/'])
    ).toEqual(['/room/*', '/play', '/play/*', '/replay/*']);
    expect(configuredJson.webcredentials.apps).toEqual(['ABCDE12345.com.legacyx.go']);

    const headRes = await requestHttp(port, '/.well-known/apple-app-site-association', {
      method: 'HEAD',
      headers: { Host: 'www.legacyxgo.com' }
    });
    expect(headRes.status).toBe(200);
    expect(headRes.headers['content-type']).toBe('application/json; charset=utf-8');
    expect(headRes.body).toBe('');

    const built = buildAppleAppSiteAssociationPayload(process.env);
    expect(built.applinks.details[0]?.appIDs).toEqual(['ABCDE12345.com.legacyx.go']);
  });

  it('registers /replay/:id in SEO metadata and injects dynamic OG + Twitter tags with noindex, follow', async () => {
    expect(isKnownServerRoute('/replay/rep-public-01')).toBe(true);
    const fallbackMeta = resolveRouteSeoMeta('/replay/rep-private-02');
    expect(fallbackMeta.robots).toBe('noindex, follow');
    expect(fallbackMeta.ogImage).toContain('og-legacyxgo.png');

    const res = await requestHttp(port, '/replay/rep-public-01');
    expect(res.status).toBe(200);
    expect(res.body).toContain('Clasico 3v3');
    expect(res.body).toContain('4-2');
    expect(res.body).toContain('3:05');
    expect(res.body).toContain('og-legacyxgo.png');
    expect(res.body).toContain('content="noindex, follow"');
    expect(res.body).toContain('property="og:title"');
    expect(res.body).toContain('name="twitter:title"');
  });

  it('toggles replay sharing via POST /api/replays/:id/share and gates GET /api/replays/public/:id without leaking secrets', async () => {
    const unauthShare = await requestHttp(port, '/api/replays/rep-private-02/share', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ isPublic: true })
    });
    expect(unauthShare.status).toBe(401);

    const privateGet = await requestHttp(port, '/api/replays/public/rep-private-02');
    expect(privateGet.status).toBe(404);
    expect(privateGet.body).not.toContain('storage_path');
    expect(privateGet.body).not.toContain('super-secret-service-role-key');

    const enableShare = await requestHttp(port, '/api/replays/rep-private-02/share', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer valid-owner-jwt'
      },
      body: JSON.stringify({ isPublic: true })
    });
    expect(enableShare.status).toBe(200);
    const sharePayload = JSON.parse(enableShare.body);
    expect(sharePayload.success).toBe(true);
    expect(sharePayload.replay.isPublic).toBe(true);
    expect(sharePayload.replay.shareUrl).toBe('https://www.legacyxgo.com/replay/rep-private-02');

    const publicGet = await requestHttp(port, '/api/replays/public/rep-private-02');
    expect(publicGet.status).toBe(200);
    const publicPayload = JSON.parse(publicGet.body);
    expect(publicPayload.success).toBe(true);
    expect(publicPayload.replay.id).toBe('rep-private-02');
    expect(publicPayload.replay.downloadUrl).toContain(
      'https://supabase.test/storage/v1/object/sign/replays/'
    );
    expect(publicPayload.replay.storage_path).toBeUndefined();
    expect(publicPayload.replay.user_id).toBeUndefined();
    expect(publicGet.body).not.toContain('owner-user-1');
    expect(publicGet.body).not.toContain('super-secret-service-role-key');
  });
});
