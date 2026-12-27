import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import { createHttpServer, registry } from '../src/index.js';
import { DedicatedHost } from '../src/headless/DedicatedHost.js';

function requestRaw(
  port: number,
  urlPath: string,
  headers: Record<string, string> = {}
): Promise<{ status: number; headers: http.IncomingHttpHeaders; body: Buffer }> {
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
        res.on('data', (c) => chunks.push(Buffer.isBuffer(c) ? c : Buffer.from(c)));
        res.on('end', () => {
          resolve({
            status: res.statusCode ?? 0,
            headers: res.headers,
            body: Buffer.concat(chunks)
          });
        });
      }
    );
    req.on('error', reject);
    req.end();
  });
}

describe('Server SEO metadata, HTTP compression, canonical 301 & 24/7 Bot DedicatedHost', () => {
  let tmpDir: string;
  let server: http.Server;
  let port: number;
  let createdRoomId: string | null = null;

  beforeAll(async () => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'legacyx-seo-test-'));
    const assetsDir = path.join(tmpDir, 'assets');
    fs.mkdirSync(assetsDir, { recursive: true });

    const html = `<!doctype html>
<html lang="es">
  <head>
    <meta charset="UTF-8" />
    <title>Default Title</title>
    <meta name="description" content="Default desc" />
    <meta name="robots" content="index, follow" />
    <link rel="canonical" href="https://www.legacyxgo.com/" />
    <!-- hreflang-start --><!-- hreflang-end -->
    <meta property="og:type" content="website" />
    <meta property="og:title" content="Default OG" />
    <meta property="og:description" content="Default OG desc" />
    <meta property="og:url" content="https://www.legacyxgo.com/" />
    <meta property="og:image" content="https://www.legacyxgo.com/og-legacyxgo.png" />
    <meta property="og:locale" content="es_ES" />
    <meta name="twitter:title" content="Default TW" />
    <meta name="twitter:description" content="Default TW desc" />
    <meta name="twitter:image" content="https://www.legacyxgo.com/og-legacyxgo.png" />
    <script type="application/ld+json" id="ld-json-primary">{}</script>
  </head>
  <body>
    <!-- ssr-body-start -->
    <h1>LegacyX-GO</h1>
    <!-- ssr-body-end -->
    ${'<!-- padding -->'.repeat(40)}
  </body>
</html>`;

    fs.writeFileSync(path.join(tmpDir, 'index.html'), html, 'utf8');
    fs.writeFileSync(
      path.join(tmpDir, 'ssr-bodies.json'),
      JSON.stringify({
        '/juegos-como-haxball': '<div class="ssr-shell"><h1>Guía SSR HaxBall</h1><p>Contenido único pre-renderizado.</p></div>',
        '/guias/efecto-magnus': '<div class="ssr-shell"><h1>Guía Efecto Magnus SSR</h1></div>',
        '/novedades/motor-fisico-60hz-ccd': '<div class="ssr-shell"><h1>Artículo 60 Hz CCD SSR</h1></div>',
        '/acerca-de': '<div class="ssr-shell"><h1>Acerca de SSR</h1></div>',
        '/contacto': '<div class="ssr-shell"><h1>Contacto SSR</h1></div>',
        '/legal': '<div class="ssr-shell"><h1>Centro Legal y Documentación — LegacyX-GO</h1></div>',
        '/legal/privacy': '<div class="ssr-shell"><h1>Política de Privacidad — LegacyX-GO</h1></div>',
        '/legal/cookies': '<div class="ssr-shell"><h1>Política de Cookies — LegacyX-GO</h1></div>',
        '/legal/terms': '<div class="ssr-shell"><h1>Condiciones del Servicio — LegacyX-GO</h1></div>',
        '/legal/legal': '<div class="ssr-shell"><h1>Aviso Legal y Titularidad — LegacyX-GO</h1></div>',
        '/legal/rights': '<div class="ssr-shell"><h1>Derechos de Usuario (ARCO y GDPR) — LegacyX-GO</h1></div>',
        '/delete-account': '<div class="ssr-shell"><h1>Eliminar Cuenta y Datos — LegacyX-GO</h1></div>'
      }),
      'utf8'
    );
    fs.writeFileSync(path.join(assetsDir, 'bundle.js'), `console.log("ok");\n`.repeat(60), 'utf8');
    fs.writeFileSync(path.join(tmpDir, 'sample.png'), Buffer.alloc(1024, 7));

    const room = registry.createRoom('host-seo-test', {
      name: 'Torneo Nocturno 3v3',
      stadiumId: 'mediano',
      maxPlayers: 6,
      roomType: 'ranked'
    });
    createdRoomId = room.id;

    server = createHttpServer(tmpDir);
    await new Promise<void>((resolve) => {
      server.listen(0, '127.0.0.1', () => {
        const addr = server.address();
        port = typeof addr === 'object' && addr ? addr.port : 0;
        resolve();
      });
    });
  });

  afterAll(async () => {
    if (createdRoomId) {
      registry.removeRoom(createdRoomId);
    }
    await new Promise<void>((resolve) => server.close(() => resolve()));
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it('redirects apex legacyxgo.com to https://www.legacyxgo.com with 301 while keeping localhost intact', async () => {
    const apex = await requestRaw(port, '/juegos-como-haxball?ref=test', {
      Host: 'legacyxgo.com'
    });
    expect(apex.status).toBe(301);
    expect(apex.headers.location).toBe('https://www.legacyxgo.com/juegos-como-haxball?ref=test');

    const local = await requestRaw(port, '/', {
      Host: `localhost:${port}`
    });
    expect(local.status).toBe(200);
  });

  it('serves Brotli (br) and Gzip (gzip) compression for text assets with Vary: Accept-Encoding', async () => {
    const brRes = await requestRaw(port, '/assets/bundle.js', {
      'Accept-Encoding': 'br, gzip'
    });
    expect(brRes.status).toBe(200);
    expect(brRes.headers['content-encoding']).toBe('br');
    expect(brRes.headers['vary']).toMatch(/accept-encoding/i);
    expect(brRes.headers['cache-control']).toBe('public, max-age=31536000, immutable');
    const decodedBr = zlib.brotliDecompressSync(brRes.body).toString('utf8');
    expect(decodedBr).toContain('console.log("ok");');

    const gzRes = await requestRaw(port, '/assets/bundle.js', {
      'Accept-Encoding': 'gzip'
    });
    expect(gzRes.status).toBe(200);
    expect(gzRes.headers['content-encoding']).toBe('gzip');
    expect(zlib.gunzipSync(gzRes.body).toString('utf8')).toContain('console.log("ok");');
  });

  it('does not compress binary images and sets cache headers + ETag', async () => {
    const res = await requestRaw(port, '/sample.png', {
      'Accept-Encoding': 'br, gzip'
    });
    expect(res.status).toBe(200);
    expect(res.headers['content-encoding']).toBeUndefined();
    expect(res.headers['cache-control']).toBe('public, max-age=604800');
    expect(res.headers['etag']).toBeTruthy();
    expect(res.body.length).toBe(1024);

    const notMod = await requestRaw(port, '/sample.png', {
      'If-None-Match': String(res.headers['etag'])
    });
    expect(notMod.status).toBe(304);
  });

  it('injects localized SEO metadata, hreflang, dynamic /room/:id OG tags, and returns 404 on unknown routes', async () => {
    const rootRes = await requestRaw(port, '/');
    expect(rootRes.status).toBe(200);
    const rootHtml = rootRes.body.toString('utf8');
    expect(rootHtml).toContain('"@type":"FAQPage"');
    expect(rootHtml).toContain('https://www.instagram.com/legacyxgo/');
    expect(rootHtml).toContain('https://www.tiktok.com/@legacyxgo');
    expect(rootHtml).toContain('https://discord.gg/VBg4fqdY4N');
    expect(rootHtml).toContain('https://www.youtube.com/@LegacyX-GO');

    const enRes = await requestRaw(port, '/en/');
    expect(enRes.status).toBe(200);
    const enHtml = enRes.body.toString('utf8');
    expect(enHtml).toContain('<html lang="en">');
    expect(enHtml).toContain('https://www.legacyxgo.com/en/');
    expect(enHtml).toContain('hreflang="pt"');
    expect(enHtml).toContain('"@type":"FAQPage"');

    const ptRes = await requestRaw(port, '/pt/jogos-como-haxball');
    expect(ptRes.status).toBe(200);
    expect(ptRes.body.toString('utf8')).toContain('Jogos Parecidos com HaxBall');

    const esGuide = await requestRaw(port, '/juegos-como-haxball');
    expect(esGuide.status).toBe(200);
    const esGuideHtml = esGuide.body.toString('utf8');
    expect(esGuideHtml).toContain('Juegos como HaxBall');
    expect(esGuideHtml).toContain('Guía SSR HaxBall');
    expect(esGuideHtml).toContain('"@type":"Article"');
    expect(esGuideHtml).toContain('"@type":"FAQPage"');

    const magnusRes = await requestRaw(port, '/guias/efecto-magnus');
    expect(magnusRes.status).toBe(200);
    expect(magnusRes.body.toString('utf8')).toContain('Guía Efecto Magnus SSR');

    const tacticsRes = await requestRaw(port, '/guias/estrategia-y-posiciones');
    expect(tacticsRes.status).toBe(200);
    expect(tacticsRes.body.toString('utf8')).toContain('Estrategia y Posiciones 3v3');

    const devlogHubRes = await requestRaw(port, '/novedades');
    expect(devlogHubRes.status).toBe(200);
    expect(devlogHubRes.body.toString('utf8')).toContain('"@type":"Blog"');

    const devlogPostRes = await requestRaw(port, '/novedades/motor-fisico-60hz-ccd');
    expect(devlogPostRes.status).toBe(200);
    const devlogPostHtml = devlogPostRes.body.toString('utf8');
    expect(devlogPostHtml).toContain('"@type":"BlogPosting"');
    expect(devlogPostHtml).toContain('Artículo 60 Hz CCD SSR');

    const aboutRes = await requestRaw(port, '/acerca-de');
    expect(aboutRes.status).toBe(200);
    const aboutHtml = aboutRes.body.toString('utf8');
    expect(aboutHtml).toContain('"@type":"AboutPage"');
    expect(aboutHtml).toContain('Acerca de SSR');

    const contactRes = await requestRaw(port, '/contacto');
    expect(contactRes.status).toBe(200);
    const contactHtml = contactRes.body.toString('utf8');
    expect(contactHtml).toContain('"@type":"ContactPage"');
    expect(contactHtml).toContain('Contacto SSR');

    const playRes = await requestRaw(port, '/play');
    expect(playRes.status).toBe(200);
    expect(playRes.body.toString('utf8')).toContain('content="noindex, follow"');

    const enGuide = await requestRaw(port, '/en/games-like-haxball');
    expect(enGuide.status).toBe(200);
    expect(enGuide.body.toString('utf8')).toContain('Best Games Like HaxBall');

    const roomRes = await requestRaw(port, `/room/${createdRoomId}`);
    expect(roomRes.status).toBe(200);
    const roomHtml = roomRes.body.toString('utf8');
    expect(roomHtml).toContain('Torneo Nocturno 3v3');
    expect(roomHtml).toContain('Únete a esta partida en 1 clic sin descargar');

    const missing = await requestRaw(port, '/esta-ruta-no-existe-123');
    expect(missing.status).toBe(404);
    expect(missing.body.toString('utf8')).toContain('noindex, nofollow');

    const legalRoutes = ['/legal', '/legal/privacy', '/legal/cookies', '/legal/terms', '/legal/legal', '/legal/rights'];
    const titles = new Set<string>();
    const descs = new Set<string>();
    const h1s = new Set<string>();
    for (const r of legalRoutes) {
      const lr = await requestRaw(port, r);
      expect(lr.status).toBe(200);
      const lHtml = lr.body.toString('utf8');
      expect(lHtml).toContain(`rel="canonical" href="https://www.legacyxgo.com${r}"`);
      expect(lHtml).toContain('"@type":"WebPage"');
      const t = (lHtml.match(/<title>([\s\S]*?)<\/title>/i) || [])[1] ?? '';
      const d = (lHtml.match(/<meta\s+name="description"\s+content="([^"]*)"/i) || [])[1] ?? '';
      const h1 = (lHtml.match(/<h1[^>]*>([\s\S]*?)<\/h1>/i) || [])[1] ?? '';
      expect(titles.has(t)).toBe(false);
      expect(descs.has(d)).toBe(false);
      expect(h1s.has(h1)).toBe(false);
      titles.add(t);
      descs.add(d);
      h1s.add(h1);
    }

    const delRes = await requestRaw(port, '/delete-account');
    expect(delRes.status).toBe(200);
    const delHtml = delRes.body.toString('utf8');
    expect(delHtml).toContain('"@type":"WebPage"');
    expect(delHtml).toContain('Eliminar Cuenta y Datos — LegacyX-GO');
  });

  it('serves /.well-known/assetlinks.json with 200 application/json for Android App Links', async () => {
    const wellKnownDir = path.join(tmpDir, '.well-known');
    fs.mkdirSync(wellKnownDir, { recursive: true });
    fs.writeFileSync(
      path.join(wellKnownDir, 'assetlinks.json'),
      JSON.stringify([
        {
          relation: ['delegate_permission/common.handle_all_urls'],
          target: {
            namespace: 'android_app',
            package_name: 'com.legacyx.go',
            sha256_cert_fingerprints: [
              'C8:0B:75:BD:76:A5:A2:1D:54:37:87:42:33:79:1E:CB:27:BA:47:E6:03:64:13:BF:32:D4:81:93:E4:FC:F4:41'
            ]
          }
        }
      ]),
      'utf8'
    );

    const res = await requestRaw(port, '/.well-known/assetlinks.json');
    expect(res.status).toBe(200);
    expect(String(res.headers['content-type'] ?? '')).toContain('application/json');
    expect(String(res.headers['cache-control'] ?? '')).toContain('max-age=3600');
    const json = JSON.parse(res.body.toString('utf8'));
    expect(json[0]?.target?.package_name).toBe('com.legacyx.go');
    expect(json[0]?.relation).toContain('delegate_permission/common.handle_all_urls');
  });

  it('DedicatedHost spawns bots per team, yields slots on human join, and restores bots on disconnect', () => {
    const host = new DedicatedHost({
      roomName: 'Bot Arena Test',
      stadiumId: 'mediano',
      maxPlayers: 6,
      targetPlayersPerTeam: 2,
      botDifficulty: 'medium'
    });

    expect(host.getBotCount()).toBe(4);

    host.registerPlayer('human-1');
    expect(host.getBotCount()).toBe(3);

    host.registerPlayer('human-2');
    expect(host.getBotCount()).toBe(2);

    host.unregisterPlayer('human-1');
    expect(host.getBotCount()).toBe(3);

    host.unregisterPlayer('human-2');
    expect(host.getBotCount()).toBe(4);
  });
});
