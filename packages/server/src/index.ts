import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { promisify } from 'node:util';
import { fileURLToPath } from 'node:url';
import { WebSocketServer } from 'ws';
import {
  setupSignalingServer,
  registry,
  notifyUserSocket,
  evictClubChatMember,
  type SignalingServerOptions
} from './signalingServer.js';
import {
  authService,
  isValidUserRole,
  type AuthService,
  type LeaderboardCategory,
  type UserRole,
  type SupabaseHealthCheckResult
} from './auth/AuthService.js';
import { getPublicRecaptchaSiteKey } from './auth/RecaptchaService.js';
import {
  validateServerEnv,
  type EnvValidationIssue,
  type EnvValidationResult,
  type ValidateServerEnvOptions
} from './envValidation.js';
import { parseAcceptLanguageHeader } from '@legacyx/core';
import { attachErrorCode } from './httpErrors.js';
import {
  CANONICAL_ORIGIN,
  isKnownServerRoute,
  normalizePathname,
  resolveRouteSeoMeta,
  injectRouteMetadata,
  injectRouteBody
} from './seo/routeMetadata.js';
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const possibleClientDistPaths = [
  path.resolve(__dirname, '../../client/dist'),
  path.resolve(__dirname, '../client/dist'),
  path.resolve(process.cwd(), 'packages/client/dist'),
  path.resolve(process.cwd(), 'dist')
];
export const clientDistPath =
  possibleClientDistPaths.find((p) => fs.existsSync(p)) || possibleClientDistPaths[0];
const MIME_TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.xml': 'application/xml; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.wav': 'audio/wav',
  '.mp3': 'audio/mpeg',
  '.ogg': 'audio/ogg',
  '.m4a': 'audio/mp4',
  '.aac': 'audio/aac',
  '.flac': 'audio/flac',
  '.mp4': 'video/mp4',
  '.webm': 'video/webm',
  '.woff2': 'font/woff2'
};
const COMPRESSIBLE_EXTS = new Set([
  '.html',
  '.js',
  '.css',
  '.json',
  '.svg',
  '.xml',
  '.txt',
  '.webmanifest'
]);
const brotliCompressAsync = promisify(zlib.brotliCompress);
const gzipAsync = promisify(zlib.gzip);
const MAX_STATIC_COMPRESSED_CACHE_ENTRIES = 150;
const MAX_SSR_HTML_CACHE_ENTRIES = 128;
const DYNAMIC_ROOM_ROUTE_RE = /^\/room\/[A-Za-z0-9_-]+$/;
export class LruCache<K, V> {
  private readonly map = new Map<K, V>();
  constructor(private readonly maxEntries: number) {}
  get size(): number {
    return this.map.size;
  }
  get(key: K): V | undefined {
    const value = this.map.get(key);
    if (value === undefined) return undefined;
    this.map.delete(key);
    this.map.set(key, value);
    return value;
  }
  set(key: K, value: V): void {
    if (this.map.has(key)) {
      this.map.delete(key);
    } else if (this.map.size >= this.maxEntries) {
      const oldestKey = this.map.keys().next().value;
      if (oldestKey !== undefined) {
        this.map.delete(oldestKey);
      }
    }
    this.map.set(key, value);
  }
  has(key: K): boolean {
    return this.map.has(key);
  }
  delete(key: K): boolean {
    return this.map.delete(key);
  }
  clear(): void {
    this.map.clear();
  }
  keys(): IterableIterator<K> {
    return this.map.keys();
  }
}
interface StaticCompressedEntry {
  br: Buffer;
  gz: Buffer;
  etag: string;
}
interface PrecompressedHtmlEntry {
  raw: Buffer;
  br: Buffer | null;
  gz: Buffer | null;
}
interface CachedIndexHtml {
  mtimeMs: number;
  content: string;
}
interface CachedSsrBodies {
  mtimeMs: number;
  bodies: Record<string, string>;
}
const staticCompressedCache = new LruCache<string, StaticCompressedEntry>(
  MAX_STATIC_COMPRESSED_CACHE_ENTRIES
);
const staticCompressedInFlight = new Map<string, Promise<StaticCompressedEntry>>();
const ssrHtmlCache = new LruCache<string, PrecompressedHtmlEntry>(MAX_SSR_HTML_CACHE_ENTRIES);
const ssrHtmlInFlight = new Map<string, Promise<PrecompressedHtmlEntry>>();
const indexHtmlCache = new Map<string, CachedIndexHtml>();
const indexHtmlInFlight = new Map<string, Promise<CachedIndexHtml | null>>();
const ssrBodiesCache = new Map<string, CachedSsrBodies>();
const ssrBodiesInFlight = new Map<string, Promise<CachedSsrBodies>>();
export function getHttpCacheStats(): {
  staticCompressedSize: number;
  ssrHtmlSize: number;
  indexHtmlSize: number;
  ssrBodiesSize: number;
} {
  return {
    staticCompressedSize: staticCompressedCache.size,
    ssrHtmlSize: ssrHtmlCache.size,
    indexHtmlSize: indexHtmlCache.size,
    ssrBodiesSize: ssrBodiesCache.size
  };
}
async function loadIndexHtml(
  htmlPath: string,
  knownMtimeMs?: number
): Promise<CachedIndexHtml | null> {
  let mtimeMs: number;
  if (knownMtimeMs !== undefined) {
    mtimeMs = knownMtimeMs;
  } else {
    try {
      const stat = await fs.promises.stat(htmlPath);
      if (!stat.isFile()) {
        indexHtmlCache.delete(htmlPath);
        return null;
      }
      mtimeMs = stat.mtimeMs;
    } catch {
      indexHtmlCache.delete(htmlPath);
      return null;
    }
  }
  const cached = indexHtmlCache.get(htmlPath);
  if (cached && cached.mtimeMs === mtimeMs) {
    return cached;
  }

  const inFlightKey = `${htmlPath}:${mtimeMs}`;
  const pending = indexHtmlInFlight.get(inFlightKey);
  if (pending) {
    return pending;
  }
  const loadPromise = fs.promises
    .readFile(htmlPath, 'utf8')
    .then((content) => {
      const entry: CachedIndexHtml = { mtimeMs, content };
      indexHtmlCache.set(htmlPath, entry);
      return entry;
    })
    .catch(() => {
      indexHtmlCache.delete(htmlPath);
      return null;
    })
    .finally(() => {
      indexHtmlInFlight.delete(inFlightKey);
    });

  indexHtmlInFlight.set(inFlightKey, loadPromise);
  return loadPromise;
}

async function loadSsrBodies(distPath: string): Promise<CachedSsrBodies> {
  const ssrPath = path.join(path.resolve(distPath), 'ssr-bodies.json');
  let mtimeMs: number;
  try {
    const stat = await fs.promises.stat(ssrPath);
    mtimeMs = stat.mtimeMs;
  } catch {
    ssrBodiesCache.delete(ssrPath);
    return { mtimeMs: 0, bodies: {} };
  }

  const cached = ssrBodiesCache.get(ssrPath);
  if (cached && cached.mtimeMs === mtimeMs) {
    return cached;
  }

  const inFlightKey = `${ssrPath}:${mtimeMs}`;
  const pending = ssrBodiesInFlight.get(inFlightKey);
  if (pending) {
    return pending;
  }

  const loadPromise = fs.promises
    .readFile(ssrPath, 'utf8')
    .then((raw) => {
      const parsed = JSON.parse(raw) as Record<string, string>;
      const entry: CachedSsrBodies = { mtimeMs, bodies: parsed };
      ssrBodiesCache.set(ssrPath, entry);
      return entry;
    })
    .catch(() => {
      ssrBodiesCache.delete(ssrPath);
      return { mtimeMs: 0, bodies: {} };
    })
    .finally(() => {
      ssrBodiesInFlight.delete(inFlightKey);
    });

  ssrBodiesInFlight.set(inFlightKey, loadPromise);
  return loadPromise;
}

function pickEncoding(acceptEncodingHeader: string | string[] | undefined): 'br' | 'gzip' | null {
  const raw = Array.isArray(acceptEncodingHeader)
    ? acceptEncodingHeader.join(',')
    : acceptEncodingHeader || '';
  const lower = raw.toLowerCase();
  if (lower.includes('br')) return 'br';
  if (lower.includes('gzip')) return 'gzip';
  return null;
}

function sendPrecompressedHtml(
  req: http.IncomingMessage,
  res: http.ServerResponse,
  status: number,
  headers: Record<string, string>,
  entry: PrecompressedHtmlEntry
): void {
  if (res.writableEnded || res.destroyed) {
    return;
  }

  const compressible = entry.br !== null && entry.gz !== null;
  const enc = compressible ? pickEncoding(req.headers['accept-encoding']) : null;

  if (!enc) {
    res.writeHead(status, {
      ...headers,
      ...(compressible ? { Vary: 'Accept-Encoding' } : {}),
      'Content-Length': String(entry.raw.length)
    });
    res.end(entry.raw);
    return;
  }

  const payload = enc === 'br' ? entry.br! : entry.gz!;
  res.writeHead(status, {
    ...headers,
    'Content-Encoding': enc,
    Vary: 'Accept-Encoding',
    'Content-Length': String(payload.length)
  });
  res.end(payload);
}

async function getOrBuildCachedSsrHtml(
  cacheKey: string,
  buildHtml: () => string
): Promise<PrecompressedHtmlEntry> {
  const cached = ssrHtmlCache.get(cacheKey);
  if (cached) {
    return cached;
  }

  const pending = ssrHtmlInFlight.get(cacheKey);
  if (pending) {
    return pending;
  }

  const buildPromise = (async (): Promise<PrecompressedHtmlEntry> => {
    const raw = Buffer.from(buildHtml(), 'utf8');
    let br: Buffer | null = null;
    let gz: Buffer | null = null;
    if (raw.length >= 256) {
      [br, gz] = await Promise.all([
        brotliCompressAsync(raw, {
          params: { [zlib.constants.BROTLI_PARAM_QUALITY]: 5 }
        }),
        gzipAsync(raw, { level: 6 })
      ]);
    }
    const entry: PrecompressedHtmlEntry = { raw, br, gz };
    ssrHtmlCache.set(cacheKey, entry);
    return entry;
  })().finally(() => {
    ssrHtmlInFlight.delete(cacheKey);
  });

  ssrHtmlInFlight.set(cacheKey, buildPromise);
  return buildPromise;
}

async function sendCompressed(
  req: http.IncomingMessage,
  res: http.ServerResponse,
  status: number,
  headers: Record<string, string>,
  rawBuffer: Buffer,
  ext: string,
  cacheKey?: string
): Promise<void> {
  const compressible = COMPRESSIBLE_EXTS.has(ext) && rawBuffer.length >= 256;
  const enc = compressible ? pickEncoding(req.headers['accept-encoding']) : null;

  if (!enc) {
    if (res.writableEnded || res.destroyed) return;
    res.writeHead(status, {
      ...headers,
      ...(compressible ? { Vary: 'Accept-Encoding' } : {}),
      'Content-Length': String(rawBuffer.length)
    });
    res.end(rawBuffer);
    return;
  }

  let payload: Buffer;
  if (cacheKey) {
    let cached = staticCompressedCache.get(cacheKey);
    if (!cached) {
      let pending = staticCompressedInFlight.get(cacheKey);
      if (!pending) {
        pending = Promise.all([
          brotliCompressAsync(rawBuffer, {
            params: { [zlib.constants.BROTLI_PARAM_QUALITY]: 5 }
          }),
          gzipAsync(rawBuffer, { level: 6 })
        ])
          .then(([br, gz]) => {
            const entry: StaticCompressedEntry = {
              br,
              gz,
              etag: headers['ETag'] || ''
            };
            staticCompressedCache.set(cacheKey, entry);
            return entry;
          })
          .finally(() => {
            staticCompressedInFlight.delete(cacheKey);
          });
        staticCompressedInFlight.set(cacheKey, pending);
      }
      cached = await pending;
    }
    payload = enc === 'br' ? cached.br : cached.gz;
  } else {
    payload =
      enc === 'br'
        ? await brotliCompressAsync(rawBuffer, {
            params: { [zlib.constants.BROTLI_PARAM_QUALITY]: 4 }
          })
        : await gzipAsync(rawBuffer, { level: 6 });
  }

  if (res.writableEnded || res.destroyed) {
    return;
  }

  res.writeHead(status, {
    ...headers,
    'Content-Encoding': enc,
    Vary: 'Accept-Encoding',
    'Content-Length': String(payload.length)
  });
  res.end(payload);
}

function applySecurityHeaders(req: http.IncomingMessage, headers: Record<string, string>): void {
  headers['X-Content-Type-Options'] = 'nosniff';
  headers['X-Frame-Options'] = 'SAMEORIGIN';
  headers['Referrer-Policy'] = 'strict-origin-when-cross-origin';
  headers['Cross-Origin-Opener-Policy'] = 'same-origin-allow-popups';
  const fwdProto = req.headers['x-forwarded-proto'];
  if (fwdProto === 'https' || (Array.isArray(fwdProto) && fwdProto.includes('https'))) {
    headers['Strict-Transport-Security'] = 'max-age=31536000; includeSubDomains';
  }
}

const INTRO_EXTENSIONS = new Set(['.mp4', '.webm', '.ogg']);
const MUSIC_EXTENSIONS = new Set(['.mp3', '.wav', '.ogg', '.m4a', '.aac', '.flac']);

function resolveMediaDir(distPath: string, folder: 'video intro' | 'musica'): string | null {
  const distSubfolder = folder === 'video intro' ? 'intro' : 'musica';
  const candidates = [
    path.resolve(process.cwd(), folder),
    path.resolve(__dirname, `../../../${folder}`),
    path.resolve(__dirname, `../../${folder}`),
    path.join(path.resolve(distPath), 'media', distSubfolder)
  ];
  return (
    candidates.find((p) => {
      try {
        return fs.statSync(p).isDirectory();
      } catch {
        return false;
      }
    }) || null
  );
}

function listMediaEntries(dir: string | null, allowedExts: Set<string>, urlPrefix: string) {
  if (!dir) return [];
  try {
    return fs
      .readdirSync(dir, { withFileTypes: true })
      .filter((entry) => entry.isFile() && allowedExts.has(path.extname(entry.name).toLowerCase()))
      .map((entry) => {
        const ext = path.extname(entry.name);
        return {
          name: entry.name,
          title: entry.name.slice(0, entry.name.length - ext.length),
          url: `${urlPrefix}/${encodeURIComponent(entry.name)}`
        };
      })
      .sort((a, b) => a.name.localeCompare(b.name, 'es', { sensitivity: 'base' }));
  } catch {
    return [];
  }
}

function pipeMediaStream(stream: fs.ReadStream, res: http.ServerResponse): void {
  stream.on('error', (err) => {
    console.error('[LegacyX-GO Server] Media stream error:', err);
    if (!res.headersSent) {
      if (!res.writableEnded && !res.destroyed) {
        res.writeHead(500, { 'Content-Type': 'text/plain; charset=utf-8' });
        res.end('Internal Server Error');
      }
    } else if (!res.destroyed) {
      res.destroy();
    }
  });

  res.on('close', () => {
    if (!stream.destroyed) {
      stream.destroy();
    }
  });

  stream.pipe(res);
}

function serveMediaWithRange(
  req: http.IncomingMessage,
  res: http.ServerResponse,
  baseDir: string | null,
  rawName: string
): boolean {
  if (!baseDir) return false;
  let decodedName = '';
  try {
    decodedName = decodeURIComponent(rawName);
  } catch {
    res.writeHead(400);
    res.end('Invalid media path');
    return true;
  }

  const normalizedBase = path.resolve(baseDir);
  const resolvedFile = path.resolve(normalizedBase, decodedName);
  if (resolvedFile === normalizedBase || !resolvedFile.startsWith(normalizedBase + path.sep)) {
    res.writeHead(404);
    res.end('Media not found');
    return true;
  }

  let stat: fs.Stats;
  try {
    stat = fs.statSync(resolvedFile);
  } catch {
    res.writeHead(404);
    res.end('Media not found');
    return true;
  }
  if (!stat.isFile()) {
    res.writeHead(404);
    res.end('Media not found');
    return true;
  }

  const ext = path.extname(resolvedFile).toLowerCase();
  const contentType = MIME_TYPES[ext] || 'application/octet-stream';
  const fileSize = stat.size;
  const rangeHeader = req.headers.range;

  if (rangeHeader) {
    const match = rangeHeader.match(/bytes=(\d*)-(\d*)/);
    if (!match) {
      res.writeHead(416, { 'Content-Range': `bytes */${fileSize}` });
      res.end();
      return true;
    }
    const start = match[1] ? Number.parseInt(match[1], 10) : 0;
    const end = match[2] ? Math.min(Number.parseInt(match[2], 10), fileSize - 1) : fileSize - 1;
    if (Number.isNaN(start) || Number.isNaN(end) || start > end || start >= fileSize) {
      res.writeHead(416, { 'Content-Range': `bytes */${fileSize}` });
      res.end();
      return true;
    }

    res.writeHead(206, {
      'Content-Range': `bytes ${start}-${end}/${fileSize}`,
      'Accept-Ranges': 'bytes',
      'Content-Length': String(end - start + 1),
      'Content-Type': contentType,
      'Cache-Control': 'public, max-age=3600'
    });
    pipeMediaStream(fs.createReadStream(resolvedFile, { start, end }), res);
    return true;
  }

  res.writeHead(200, {
    'Accept-Ranges': 'bytes',
    'Content-Length': String(fileSize),
    'Content-Type': contentType,
    'Cache-Control': 'public, max-age=3600'
  });
  pipeMediaStream(fs.createReadStream(resolvedFile), res);
  return true;
}

const PORT = Number(process.env.PORT) || 8080;
const MAX_JSON_BODY_BYTES = 256_000;
const DEFAULT_SHUTDOWN_TIMEOUT_MS = 10_000;

export type ServerLifecycleState = 'starting' | 'ready' | 'draining' | 'stopped';

export class ServerLifecycleController {
  private currentState: ServerLifecycleState = 'starting';

  public get state(): ServerLifecycleState {
    return this.currentState;
  }

  public setState(next: ServerLifecycleState): void {
    this.currentState = next;
  }

  public markReady(): void {
    if (this.currentState === 'starting') {
      this.currentState = 'ready';
    }
  }

  public markDraining(): void {
    if (this.currentState !== 'stopped') {
      this.currentState = 'draining';
    }
  }

  public markStopped(): void {
    this.currentState = 'stopped';
  }

  public isAlive(): boolean {
    return this.currentState !== 'stopped';
  }

  public isReady(): boolean {
    return this.currentState === 'ready';
  }

  public isAcceptingTraffic(): boolean {
    return this.currentState === 'starting' || this.currentState === 'ready';
  }
}

export interface CreateHttpServerOptions {
  lifecycle?: ServerLifecycleController;
  checkSupabaseHealth?: () => Promise<SupabaseHealthCheckResult>;
  authService?: AuthService;
}

export interface ShutdownOptions {
  signal?: string;
  timeoutMs?: number;
  exitProcess?: boolean;
  onExit?: (code: number) => void;
}

export interface ShutdownResult {
  timedOut: boolean;
  state: ServerLifecycleState;
}

export interface StartSignalingServerOptions {
  shutdownTimeoutMs?: number;
  signalingOptions?: SignalingServerOptions;
  httpOptions?: CreateHttpServerOptions;
  distPath?: string;
}

const serverLifecycleMap = new WeakMap<http.Server, ServerLifecycleController>();

export function getServerLifecycle(
  target: http.Server | WebSocketServer
): ServerLifecycleController | undefined {
  if ((target as any)?.lifecycle instanceof ServerLifecycleController) {
    return (target as any).lifecycle as ServerLifecycleController;
  }
  const httpServer =
    (target as any)?.httpServer instanceof http.Server
      ? ((target as any).httpServer as http.Server)
      : (target as http.Server);
  return serverLifecycleMap.get(httpServer);
}

async function hasClientAssets(distPath: string): Promise<boolean> {
  try {
    await fs.promises.access(path.join(path.resolve(distPath), 'index.html'));
    return true;
  } catch {
    return false;
  }
}

function resolveShutdownTimeoutMs(overrideMs?: number): number {
  if (overrideMs !== undefined && Number.isFinite(overrideMs) && overrideMs > 0) {
    return Math.floor(overrideMs);
  }
  const envVal = Number(process.env.SHUTDOWN_TIMEOUT_MS);
  if (Number.isFinite(envVal) && envVal > 0) {
    return Math.floor(envVal);
  }
  return DEFAULT_SHUTDOWN_TIMEOUT_MS;
}

class PayloadTooLargeError extends Error {
  readonly statusCode = 413;

  constructor(message: string = 'Payload demasiado grande') {
    super(message);
    this.name = 'PayloadTooLargeError';
  }
}

class InvalidJsonError extends Error {
  readonly statusCode = 400;

  constructor(message: string = 'JSON inválido') {
    super(message);
    this.name = 'InvalidJsonError';
  }
}

class RequestAbortedError extends Error {
  constructor(message: string = 'Solicitud abortada') {
    super(message);
    this.name = 'RequestAbortedError';
  }
}

function readJsonBody(req: http.IncomingMessage): Promise<unknown> {
  const contentLengthHeader = req.headers['content-length'];
  if (contentLengthHeader !== undefined) {
    const declaredLength = Number(
      Array.isArray(contentLengthHeader) ? contentLengthHeader[0] : contentLengthHeader
    );
    if (Number.isFinite(declaredLength) && declaredLength > MAX_JSON_BODY_BYTES) {
      req.pause();
      return Promise.reject(new PayloadTooLargeError());
    }
  }

  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    let totalBytes = 0;
    let settled = false;

    const cleanup = () => {
      req.off('data', onData);
      req.off('end', onEnd);
      req.off('error', onError);
      req.off('aborted', onAborted);
    };

    const onData = (chunk: Buffer | string) => {
      if (settled) return;
      const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
      totalBytes += buf.length;
      if (totalBytes > MAX_JSON_BODY_BYTES) {
        settled = true;
        chunks.length = 0;
        cleanup();
        req.pause();
        reject(new PayloadTooLargeError());
        return;
      }
      chunks.push(buf);
    };

    const onEnd = () => {
      if (settled) return;
      settled = true;
      cleanup();
      try {
        const raw = chunks.length > 0 ? Buffer.concat(chunks).toString('utf8') : '';
        chunks.length = 0;
        resolve(raw ? JSON.parse(raw) : {});
      } catch {
        reject(new InvalidJsonError());
      }
    };

    const onError = (err: Error) => {
      if (settled) return;
      settled = true;
      chunks.length = 0;
      cleanup();
      reject(err);
    };

    const onAborted = () => {
      if (settled) return;
      settled = true;
      chunks.length = 0;
      cleanup();
      reject(new RequestAbortedError());
    };

    req.on('data', onData);
    req.on('end', onEnd);
    req.on('error', onError);
    req.on('aborted', onAborted);
  });
}

function asJsonRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

function readStringField(obj: Record<string, unknown>, key: string): string {
  const val = obj[key];
  return typeof val === 'string' ? val : val == null ? '' : String(val);
}

function readOptionalStringField(obj: Record<string, unknown>, key: string): string | undefined {
  const val = obj[key];
  return typeof val === 'string' ? val : undefined;
}

function readNullableStringField(obj: Record<string, unknown>, key: string): string | null {
  const val = obj[key];
  if (val === null || val === undefined) return null;
  return typeof val === 'string' ? val : String(val);
}

function readOptionalRecordField(
  obj: Record<string, unknown>,
  key: string
): Record<string, unknown> | null {
  const val = obj[key];
  return val && typeof val === 'object' && !Array.isArray(val)
    ? (val as Record<string, unknown>)
    : null;
}

function sendJson(
  res: http.ServerResponse,
  status: number,
  body: unknown,
  extraHeaders?: Record<string, string>,
  onFinish?: () => void
): void {
  const payload =
    body && typeof body === 'object' && !Array.isArray(body)
      ? attachErrorCode(body as Record<string, unknown>, status)
      : body;
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization, Accept-Language',
    ...extraHeaders
  });
  res.end(JSON.stringify(payload), onFinish);
}

function handleUnhandledRequestError(res: http.ServerResponse, err: unknown): void {
  console.error('[LegacyX-GO Server] Unhandled HTTP request error:', err);
  if (!res.headersSent) {
    if (!res.writableEnded && !res.destroyed) {
      res.writeHead(500, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Internal Server Error');
    }
  } else if (!res.destroyed) {
    res.destroy();
  }
}

export function createHttpServer(
  distPath: string = clientDistPath,
  options?: CreateHttpServerOptions
): http.Server {
  const lifecycle = options?.lifecycle ?? new ServerLifecycleController();
  const activeAuthService = options?.authService ?? authService;
  const checkSupabase =
    options?.checkSupabaseHealth ?? (() => activeAuthService.checkSupabaseHealth());
  const normalizedDistPath = path.resolve(distPath);
  const indexHtmlPath = path.join(normalizedDistPath, 'index.html');

  // Preload index.html and ssr-bodies.json asynchronously at startup
  void Promise.allSettled([loadIndexHtml(indexHtmlPath), loadSsrBodies(normalizedDistPath)]);

  const server = http.createServer(async (req, res) => {
    try {
      if (!req.url) {
        res.writeHead(400);
        return res.end('Bad Request');
      }

      // Canonical 301 redirect: legacyxgo.com (apex) -> https://www.legacyxgo.com
      const rawHost = String(req.headers.host || '')
        .split(':')[0]
        .toLowerCase();
      if (rawHost === 'legacyxgo.com') {
        res.writeHead(301, {
          Location: `${CANONICAL_ORIGIN}${req.url}`,
          'Cache-Control': 'public, max-age=3600'
        });
        return res.end();
      }

      let parsedUrl: URL;
      try {
        parsedUrl = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
      } catch {
        res.writeHead(400, { 'Content-Type': 'text/plain; charset=utf-8' });
        return res.end('Bad Request');
      }

      // Fast liveness probe: does not call external services
      if (parsedUrl.pathname === '/healthz') {
        if (lifecycle.isAlive()) {
          return sendJson(
            res,
            200,
            { status: 'ok', state: lifecycle.state, time: Date.now() },
            { 'Cache-Control': 'no-store' }
          );
        }
        return sendJson(
          res,
          503,
          { status: 'stopped', state: lifecycle.state, time: Date.now() },
          { 'Cache-Control': 'no-store', Connection: 'close' }
        );
      }

      // Readiness probes: require ready state, listening HTTP server, client assets, and cached Supabase reachability
      if (parsedUrl.pathname === '/readyz' || parsedUrl.pathname === '/api/health') {
        const listening = server.listening;
        const clientAssets = await hasClientAssets(distPath);
        if (!lifecycle.isReady()) {
          return sendJson(
            res,
            503,
            {
              status: 'not_ready',
              state: lifecycle.state,
              checks: {
                listening,
                clientAssets,
                supabase: { ok: false, skipped: true }
              },
              time: Date.now()
            },
            {
              'Cache-Control': 'no-store',
              ...(lifecycle.state === 'draining' || lifecycle.state === 'stopped'
                ? { Connection: 'close' }
                : {})
            }
          );
        }

        const supabase = await checkSupabase();
        const readyNow = lifecycle.isReady() && server.listening && clientAssets && supabase.ok;
        return sendJson(
          res,
          readyNow ? 200 : 503,
          {
            status: readyNow ? 'ok' : 'not_ready',
            state: lifecycle.state,
            checks: {
              listening: server.listening,
              clientAssets,
              supabase
            },
            time: Date.now()
          },
          {
            'Cache-Control': 'no-store',
            ...(!lifecycle.isAcceptingTraffic() ? { Connection: 'close' } : {})
          }
        );
      }

      if (!lifecycle.isAcceptingTraffic()) {
        return sendJson(
          res,
          503,
          { success: false, status: lifecycle.state, error: 'Server is shutting down' },
          { 'Cache-Control': 'no-store', Connection: 'close' }
        );
      }

      if (req.method === 'OPTIONS' && parsedUrl.pathname.startsWith('/api/')) {
        res.writeHead(204, {
          'Access-Control-Allow-Origin': '*',
          'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
          'Access-Control-Allow-Headers': 'Content-Type, Authorization, Accept-Language'
        });
        return res.end();
      }
      if (parsedUrl.pathname.startsWith('/api/')) {
        try {
          if (parsedUrl.pathname === '/api/auth/register' && req.method === 'POST') {
            const body = asJsonRecord(await readJsonBody(req));
            const acceptLang =
              typeof req.headers['accept-language'] === 'string'
                ? req.headers['accept-language']
                : undefined;
            const result = await authService.register({
              username: readStringField(body, 'username'),
              email: readStringField(body, 'email'),
              password: readStringField(body, 'password'),
              locale: readOptionalStringField(body, 'locale') ?? acceptLang
            });
            return sendJson(res, result.success ? 200 : 400, result);
          }

          if (parsedUrl.pathname === '/api/auth/verify' && req.method === 'POST') {
            const body = asJsonRecord(await readJsonBody(req));
            const result = await authService.verifyCode({
              email: readStringField(body, 'email'),
              code: readStringField(body, 'code'),
              password: readOptionalStringField(body, 'password')
            });
            return sendJson(res, result.success ? 200 : 400, result);
          }

          if (
            (parsedUrl.pathname === '/api/auth/resend' ||
              parsedUrl.pathname === '/api/auth/resend-code') &&
            req.method === 'POST'
          ) {
            const body = asJsonRecord(await readJsonBody(req));
            const acceptLang =
              typeof req.headers['accept-language'] === 'string'
                ? req.headers['accept-language']
                : undefined;
            const result = await authService.resendVerificationCode(
              readStringField(body, 'email'),
              readOptionalStringField(body, 'locale') ?? acceptLang
            );
            return sendJson(res, result.success ? 200 : 400, result);
          }

          if (parsedUrl.pathname === '/api/auth/login' && req.method === 'POST') {
            const body = asJsonRecord(await readJsonBody(req));
            const result = await authService.login({
              identifier:
                readOptionalStringField(body, 'identifier') ??
                readOptionalStringField(body, 'username') ??
                readStringField(body, 'email'),
              password: readStringField(body, 'password')
            });
            return sendJson(res, result.success ? 200 : 401, result);
          }

          if (parsedUrl.pathname === '/api/auth/session' && req.method === 'GET') {
            const authHeader = req.headers.authorization || '';
            const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
            const profile = await authService.verifySession(token);
            if (!profile) {
              return sendJson(res, 401, { success: false, error: 'Sesión expirada o no válida.' });
            }
            return sendJson(res, 200, { success: true, profile });
          }

          if (parsedUrl.pathname === '/api/auth/role' && req.method === 'POST') {
            const authHeader =
              typeof req.headers.authorization === 'string' ? req.headers.authorization : '';
            const token = /^Bearer\s+/i.test(authHeader)
              ? authHeader.replace(/^Bearer\s+/i, '').trim()
              : '';
            if (!token) {
              return sendJson(res, 401, { success: false, error: 'Token de sesión requerido.' });
            }

            const profile = await authService.verifySession(token);
            if (!profile) {
              return sendJson(res, 401, { success: false, error: 'Sesión expirada o no válida.' });
            }
            if (profile.role !== 'superadmin') {
              return sendJson(res, 403, {
                success: false,
                error: 'Permisos insuficientes. Se requiere rol superadmin.'
              });
            }

            const rawBody = await readJsonBody(req);
            const body = asJsonRecord(rawBody);
            const targetUsername = typeof body.username === 'string' ? body.username.trim() : '';
            if (!targetUsername) {
              return sendJson(res, 400, {
                success: false,
                error: 'Nombre de usuario objetivo requerido.'
              });
            }
            if (!isValidUserRole(body.role)) {
              return sendJson(res, 400, {
                success: false,
                error: 'Rol inválido. Valores permitidos: superadmin, representante, jugador.'
              });
            }

            const result = await authService.setUserRole({
              accessToken: token,
              targetUsername,
              newRole: body.role
            });
            return sendJson(res, result.success ? 200 : 403, result);
          }

          if (parsedUrl.pathname === '/api/auth/delete-account' && req.method === 'POST') {
            const authHeader = req.headers.authorization || '';
            const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
            const result = await authService.deleteAccount(token);
            return sendJson(res, result.success ? 200 : 401, result);
          }

          if (parsedUrl.pathname === '/api/config/public' && req.method === 'GET') {
            return sendJson(res, 200, {
              success: true,
              recaptchaSiteKey: getPublicRecaptchaSiteKey()
            });
          }

          if (parsedUrl.pathname === '/api/leaderboard' && req.method === 'GET') {
            const category = (parsedUrl.searchParams.get('category') ||
              'elo') as LeaderboardCategory;
            const scopeParam = parsedUrl.searchParams.get('scope');
            const scope: 'season' | 'all_time' = scopeParam === 'all_time' ? 'all_time' : 'season';
            const seasonId = parsedUrl.searchParams.get('seasonId') || undefined;
            const limit = Number(parsedUrl.searchParams.get('limit') || 50);
            const playerId = parsedUrl.searchParams.get('playerId') || undefined;
            const data = await activeAuthService.getLeaderboard(
              category,
              limit,
              playerId,
              scope,
              seasonId
            );
            const cacheControl = playerId
              ? 'private, max-age=15'
              : 'public, max-age=15, stale-while-revalidate=30';
            return sendJson(
              res,
              200,
              { success: true, ...data },
              { 'Cache-Control': cacheControl }
            );
          }

          if (parsedUrl.pathname === '/api/players/search' && req.method === 'GET') {
            const q = parsedUrl.searchParams.get('q') || '';
            const players = await authService.searchPlayers(q, 15);
            return sendJson(res, 200, { success: true, players });
          }

          const playerCardMatch = parsedUrl.pathname.match(/^\/api\/players\/([^/]+)\/card$/);
          if (playerCardMatch && req.method === 'GET') {
            const accountId = decodeURIComponent(playerCardMatch[1] || '');
            const card = await authService.getPlayerCard(accountId);
            if (!card) {
              return sendJson(res, 404, { success: false, error: 'Jugador no encontrado.' });
            }
            return sendJson(res, 200, { success: true, card });
          }

          if (parsedUrl.pathname === '/api/reports' && req.method === 'POST') {
            const authHeader = req.headers.authorization || '';
            const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
            const body = asJsonRecord(await readJsonBody(req));
            const result = await authService.submitPlayerReport(token, {
              reportedId: readNullableStringField(body, 'reportedId'),
              reportedNickname: readNullableStringField(body, 'reportedNickname'),
              roomId: readNullableStringField(body, 'roomId'),
              reason: readStringField(body, 'reason') || 'other',
              details: readNullableStringField(body, 'details')
            });
            return sendJson(res, result.success ? 200 : 400, result);
          }

          const bearer = (req.headers.authorization || '').startsWith('Bearer ')
            ? (req.headers.authorization || '').slice(7).trim()
            : '';

          if (parsedUrl.pathname === '/api/shop/purchase' && req.method === 'POST') {
            const body = asJsonRecord(await readJsonBody(req));
            const result = await authService.purchaseCosmetic(
              bearer,
              readStringField(body, 'cosmeticId')
            );
            return sendJson(res, result.success ? 200 : 400, result);
          }

          if (parsedUrl.pathname === '/api/social/state' && req.method === 'GET') {
            const state = await authService.fetchSocialState(bearer);
            const status = state.success
              ? 200
              : state.error === 'No autenticado.' || !bearer
                ? 401
                : 500;
            return sendJson(res, status, state);
          }

          if (parsedUrl.pathname === '/api/social/dm-privacy' && req.method === 'POST') {
            const body = asJsonRecord(await readJsonBody(req));
            const mode =
              body.allowDmFrom === 'all' || body.allowDmFrom === 'none'
                ? body.allowDmFrom
                : 'friends';
            const result = await authService.updateDmPrivacy(bearer, mode);
            return sendJson(res, result?.success ? 200 : 400, result ?? { success: false });
          }

          if (parsedUrl.pathname === '/api/social/dm/conversations' && req.method === 'GET') {
            const conv = await authService.fetchDirectMessageConversations(bearer);
            return sendJson(res, conv.success ? 200 : 401, conv);
          }

          if (parsedUrl.pathname === '/api/social/friends/request' && req.method === 'POST') {
            const body = asJsonRecord(await readJsonBody(req));
            const targetId = readStringField(body, 'targetUserId');
            const result = await authService.sendFriendRequest(bearer, targetId);
            if (result?.success && targetId) {
              notifyUserSocket(targetId, { type: 'SOCIAL_UPDATED', reason: 'friend_request' });
            }
            return sendJson(res, result?.success ? 200 : 400, result ?? { success: false });
          }

          if (parsedUrl.pathname === '/api/social/friends/respond' && req.method === 'POST') {
            const body = asJsonRecord(await readJsonBody(req));
            const result = await authService.respondFriendRequest(
              bearer,
              readStringField(body, 'friendshipId'),
              body.action === 'accept' ? 'accept' : 'reject'
            );
            const targetUserId = readStringField(body, 'targetUserId');
            if (result?.success && targetUserId) {
              notifyUserSocket(targetUserId, { type: 'SOCIAL_UPDATED', reason: 'friend_response' });
            }
            return sendJson(res, result?.success ? 200 : 400, result ?? { success: false });
          }

          if (parsedUrl.pathname === '/api/social/friends/remove' && req.method === 'POST') {
            const body = asJsonRecord(await readJsonBody(req));
            const targetId = readStringField(body, 'targetUserId');
            const result = await authService.removeFriend(bearer, targetId);
            if (result?.success && targetId) {
              notifyUserSocket(targetId, { type: 'SOCIAL_UPDATED', reason: 'friend_removed' });
            }
            return sendJson(res, result?.success ? 200 : 400, result ?? { success: false });
          }

          if (parsedUrl.pathname === '/api/social/block' && req.method === 'POST') {
            const body = asJsonRecord(await readJsonBody(req));
            const targetId = readStringField(body, 'targetUserId');
            const result = await authService.blockUser(bearer, targetId);
            if (result?.success && targetId) {
              notifyUserSocket(targetId, { type: 'SOCIAL_UPDATED', reason: 'blocked' });
            }
            return sendJson(res, result?.success ? 200 : 400, result ?? { success: false });
          }

          if (parsedUrl.pathname === '/api/social/unblock' && req.method === 'POST') {
            const body = asJsonRecord(await readJsonBody(req));
            const targetId = readStringField(body, 'targetUserId');
            const result = await authService.unblockUser(bearer, targetId);
            return sendJson(res, result?.success ? 200 : 400, result ?? { success: false });
          }

          if (parsedUrl.pathname === '/api/clubs' && req.method === 'GET') {
            const q = parsedUrl.searchParams.get('q') || '';
            const clubs = await authService.fetchClubsDirectory(q);
            return sendJson(res, 200, { success: true, clubs });
          }

          if (parsedUrl.pathname === '/api/clubs/me' && req.method === 'GET') {
            const state = await authService.fetchMyClubState(bearer);
            return sendJson(res, state.success ? 200 : 401, state);
          }

          if (parsedUrl.pathname === '/api/clubs/leaderboard' && req.method === 'GET') {
            const limit = Number(parsedUrl.searchParams.get('limit') || 50);
            const clubs = await authService.getClubLeaderboard(limit);
            return sendJson(res, 200, { success: true, clubs });
          }

          if (parsedUrl.pathname === '/api/clubs/create' && req.method === 'POST') {
            const body = asJsonRecord(await readJsonBody(req));
            const result = await authService.createClub(bearer, {
              name: readStringField(body, 'name'),
              acronym: readStringField(body, 'acronym'),
              crestId: readOptionalStringField(body, 'crestId'),
              primaryColor: readOptionalStringField(body, 'primaryColor'),
              secondaryColor: readOptionalStringField(body, 'secondaryColor'),
              accentColor: readOptionalStringField(body, 'accentColor'),
              description: readOptionalStringField(body, 'description')
            });
            return sendJson(res, result?.success ? 200 : 400, result ?? { success: false });
          }

          if (parsedUrl.pathname === '/api/clubs/invite' && req.method === 'POST') {
            const body = asJsonRecord(await readJsonBody(req));
            const result = await authService.inviteToClub(
              bearer,
              readStringField(body, 'targetUserId')
            );
            return sendJson(res, result?.success ? 200 : 400, result ?? { success: false });
          }

          if (parsedUrl.pathname === '/api/clubs/invite/respond' && req.method === 'POST') {
            const body = asJsonRecord(await readJsonBody(req));
            const result = await authService.respondClubInvite(
              bearer,
              readStringField(body, 'inviteId'),
              Boolean(body.accept)
            );
            return sendJson(res, result?.success ? 200 : 400, result ?? { success: false });
          }

          if (parsedUrl.pathname === '/api/profile/kits' && req.method === 'POST') {
            const authHeader = req.headers.authorization || '';
            const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
            const body = asJsonRecord(await readJsonBody(req));
            const result = await authService.saveUserKits(
              token,
              readOptionalRecordField(body, 'localKit') ??
                readOptionalRecordField(body, 'local_kit'),
              readOptionalRecordField(body, 'visitorKit') ??
                readOptionalRecordField(body, 'visitor_kit')
            );
            return sendJson(res, result.success ? 200 : 400, result);
          }

          if (parsedUrl.pathname === '/api/clubs/identity' && req.method === 'POST') {
            const body = asJsonRecord(await readJsonBody(req));
            const result = await authService.updateClubIdentity(bearer, {
              description:
                'description' in body ? readNullableStringField(body, 'description') : undefined,
              crestId: 'crestId' in body ? readNullableStringField(body, 'crestId') : undefined,
              primaryColor:
                'primaryColor' in body ? readNullableStringField(body, 'primaryColor') : undefined,
              secondaryColor:
                'secondaryColor' in body
                  ? readNullableStringField(body, 'secondaryColor')
                  : undefined,
              accentColor:
                'accentColor' in body ? readNullableStringField(body, 'accentColor') : undefined,
              outlineColor:
                'outlineColor' in body ? readNullableStringField(body, 'outlineColor') : undefined,
              kitHome: 'kitHome' in body ? readOptionalRecordField(body, 'kitHome') : undefined,
              kitAway: 'kitAway' in body ? readOptionalRecordField(body, 'kitAway') : undefined
            });
            return sendJson(res, result?.success ? 200 : 400, result ?? { success: false });
          }

          if (parsedUrl.pathname === '/api/clubs/promote' && req.method === 'POST') {
            const body = asJsonRecord(await readJsonBody(req));
            const result = await authService.promoteClubMember(
              bearer,
              readStringField(body, 'targetUserId'),
              body.role === 'captain' ? 'captain' : 'member'
            );
            return sendJson(res, result?.success ? 200 : 400, result ?? { success: false });
          }

          if (parsedUrl.pathname === '/api/clubs/member/remove' && req.method === 'POST') {
            const body = asJsonRecord(await readJsonBody(req));
            const rawTargetUserId = readStringField(body, 'targetUserId').trim();
            const targetUserId = rawTargetUserId || null;
            const result = await authService.leaveOrKickClubMember(bearer, targetUserId);
            if (result?.success) {
              let removedUserId = targetUserId;
              if (!removedUserId && bearer) {
                try {
                  const callerProfile = await authService.verifySession(bearer);
                  removedUserId = callerProfile?.id ? String(callerProfile.id) : null;
                } catch {
                  removedUserId = null;
                }
              }
              if (removedUserId) {
                evictClubChatMember(removedUserId);
              }
            }
            return sendJson(res, result?.success ? 200 : 400, result ?? { success: false });
          }

          if (parsedUrl.pathname === '/api/clubs/announcements' && req.method === 'POST') {
            const body = asJsonRecord(await readJsonBody(req));
            const result = await authService.postClubAnnouncement(
              bearer,
              readStringField(body, 'title'),
              readStringField(body, 'content')
            );
            return sendJson(res, result.success ? 200 : 400, result);
          }

          if (parsedUrl.pathname === '/api/media/list' && req.method === 'GET') {
            const introDir = resolveMediaDir(distPath, 'video intro');
            const musicDir = resolveMediaDir(distPath, 'musica');
            const lobbyMusicDir =
              musicDir && fs.existsSync(path.join(musicDir, 'lobby'))
                ? path.join(musicDir, 'lobby')
                : null;
            const matchMusicDir =
              musicDir && fs.existsSync(path.join(musicDir, 'match'))
                ? path.join(musicDir, 'match')
                : null;
            return sendJson(res, 200, {
              success: true,
              intros: listMediaEntries(introDir, INTRO_EXTENSIONS, '/media/intro'),
              music: listMediaEntries(musicDir, MUSIC_EXTENSIONS, '/media/musica'),
              lobbyMusic: listMediaEntries(lobbyMusicDir, MUSIC_EXTENSIONS, '/media/musica/lobby'),
              matchMusic: listMediaEntries(matchMusicDir, MUSIC_EXTENSIONS, '/media/musica/match')
            });
          }

          return sendJson(res, 404, { success: false, error: 'Endpoint API no encontrado.' });
        } catch (err: any) {
          if (err instanceof PayloadTooLargeError) {
            req.on('error', () => {});
            const destroyStream = () => {
              if (!req.destroyed) {
                req.destroy();
              }
              if (req.socket && !req.socket.destroyed) {
                req.socket.destroy();
              }
            };
            if (!res.writableEnded && !res.destroyed) {
              return sendJson(
                res,
                err.statusCode,
                { success: false, error: err.message },
                { Connection: 'close' },
                () => {
                  if (req.socket && !req.socket.destroyed) {
                    req.socket.end();
                  }
                  const forceCloseTimer = setTimeout(destroyStream, 50);
                  forceCloseTimer.unref?.();
                }
              );
            }
            setImmediate(destroyStream);
            return;
          }
          if (err instanceof RequestAbortedError) {
            return;
          }
          if (err instanceof InvalidJsonError) {
            if (!res.writableEnded && !res.destroyed) {
              return sendJson(res, err.statusCode, { success: false, error: err.message });
            }
            return;
          }
          if (!res.writableEnded && !res.destroyed) {
            return sendJson(res, 500, {
              success: false,
              error: err?.message || 'Error interno del servidor.'
            });
          }
          return;
        }
      }

      if (parsedUrl.pathname.startsWith('/media/intro/')) {
        const rel = parsedUrl.pathname.slice('/media/intro/'.length);
        if (serveMediaWithRange(req, res, resolveMediaDir(distPath, 'video intro'), rel)) {
          return;
        }
        res.writeHead(404);
        return res.end('Intro media not found');
      }

      if (parsedUrl.pathname.startsWith('/media/musica/')) {
        const rel = parsedUrl.pathname.slice('/media/musica/'.length);
        if (serveMediaWithRange(req, res, resolveMediaDir(distPath, 'musica'), rel)) {
          return;
        }
        res.writeHead(404);
        return res.end('Music media not found');
      }

      const filePath = path.join(normalizedDistPath, parsedUrl.pathname);

      let normalizedFilePath = path.resolve(filePath);
      if (!normalizedFilePath.startsWith(normalizedDistPath)) {
        res.writeHead(403);
        return res.end('Forbidden');
      }

      let fileExists = false;
      let fileStat: fs.Stats | null = null;
      try {
        const stat = await fs.promises.stat(normalizedFilePath);
        if (stat.isDirectory()) {
          normalizedFilePath = path.join(normalizedFilePath, 'index.html');
          const dirIndexStat = await fs.promises.stat(normalizedFilePath);
          if (dirIndexStat.isFile()) {
            fileExists = true;
            fileStat = dirIndexStat;
          }
        } else if (stat.isFile()) {
          fileExists = true;
          fileStat = stat;
        }
      } catch {
        fileExists = false;
        fileStat = null;
      }

      let isUnknownRoute = false;
      if (!fileExists) {
        isUnknownRoute = !isKnownServerRoute(parsedUrl.pathname);
        normalizedFilePath = indexHtmlPath;
      }

      const ext = path.extname(normalizedFilePath).toLowerCase();
      const contentType = MIME_TYPES[ext] || 'application/octet-stream';

      const headers: Record<string, string> = {
        'Content-Type': contentType
      };
      applySecurityHeaders(req, headers);

      if (ext === '.html') {
        const indexData = await loadIndexHtml(normalizedFilePath, fileStat?.mtimeMs);
        if (!indexData) {
          res.writeHead(404, { 'Content-Type': 'text/plain' });
          return res.end('404 Not Found - Build client not found');
        }

        headers['Cache-Control'] = 'no-cache, must-revalidate';
        const cleanPathname = normalizePathname(parsedUrl.pathname);
        const routeKey = cleanPathname.toLowerCase();

        // Dynamic /room/:id routes depend on live room player counts, so bypass the static SSR cache
        if (!isUnknownRoute && DYNAMIC_ROOM_ROUTE_RE.test(cleanPathname)) {
          const routeMeta = resolveRouteSeoMeta(parsedUrl.pathname, (roomId) => {
            const r = registry.getRoomById(roomId);
            if (!r) return undefined;
            return {
              id: r.id,
              name: r.name,
              stadiumId: r.stadiumId,
              currentPlayers: r.currentPlayers,
              maxPlayers: r.maxPlayers,
              roomType: r.roomType
            };
          });
          const injectedHead = injectRouteMetadata(indexData.content, routeMeta);
          const ssrBodiesData = await loadSsrBodies(normalizedDistPath);
          const injectedHtml = injectRouteBody(injectedHead, ssrBodiesData.bodies[routeKey]);
          return await sendCompressed(
            req,
            res,
            200,
            headers,
            Buffer.from(injectedHtml, 'utf8'),
            ext
          );
        }

        if (isUnknownRoute) {
          const notFoundCacheKey = `${normalizedFilePath}|__404__|${indexData.mtimeMs}`;
          const entry = await getOrBuildCachedSsrHtml(notFoundCacheKey, () => {
            const routeMeta = resolveRouteSeoMeta('/__404__');
            return injectRouteMetadata(indexData.content, routeMeta);
          });
          return sendPrecompressedHtml(req, res, 404, headers, entry);
        }

        const ssrBodiesData = await loadSsrBodies(normalizedDistPath);
        const acceptLang =
          typeof req.headers['accept-language'] === 'string'
            ? req.headers['accept-language']
            : undefined;
        const playLang = routeKey === '/play' ? parseAcceptLanguageHeader(acceptLang) : '';
        if (playLang) headers['Vary'] = 'Accept-Language';
        const ssrCacheKey = `${normalizedFilePath}|${routeKey}|${playLang}|${indexData.mtimeMs}|${ssrBodiesData.mtimeMs}`;
        const entry = await getOrBuildCachedSsrHtml(ssrCacheKey, () => {
          const routeMeta = resolveRouteSeoMeta(routeKey, undefined, acceptLang);
          const injectedHead = injectRouteMetadata(indexData.content, routeMeta);
          return injectRouteBody(injectedHead, ssrBodiesData.bodies[routeKey]);
        });
        return sendPrecompressedHtml(req, res, 200, headers, entry);
      }

      let statMtimeMs = 0;
      try {
        const st = fileStat ?? (await fs.promises.stat(normalizedFilePath));
        statMtimeMs = Math.floor(st.mtimeMs);
        const etag = `W/"${st.size}-${statMtimeMs}"`;
        headers['ETag'] = etag;
        if (req.headers['if-none-match'] === etag) {
          res.writeHead(304, headers);
          return res.end();
        }
      } catch {
        // Ignore stat error
      }

      let data: Buffer;
      try {
        data = await fs.promises.readFile(normalizedFilePath);
      } catch {
        res.writeHead(404, { 'Content-Type': 'text/plain' });
        return res.end('404 Not Found - Build client not found');
      }

      if (normalizedFilePath.includes('/assets/') || normalizedFilePath.includes('\\assets\\')) {
        headers['Cache-Control'] = 'public, max-age=31536000, immutable';
      } else if (
        normalizedFilePath.includes('/.well-known/') ||
        normalizedFilePath.includes('\\.well-known\\')
      ) {
        headers['Cache-Control'] = 'public, max-age=3600';
      } else if (
        ext === '.webp' ||
        ext === '.png' ||
        ext === '.jpg' ||
        ext === '.jpeg' ||
        ext === '.svg' ||
        ext === '.ico' ||
        ext === '.webmanifest' ||
        ext === '.txt' ||
        ext === '.xml' ||
        ext === '.woff2'
      ) {
        headers['Cache-Control'] = 'public, max-age=604800';
      }

      const cacheKey = statMtimeMs ? `${normalizedFilePath}:${statMtimeMs}` : undefined;
      await sendCompressed(req, res, isUnknownRoute ? 404 : 200, headers, data, ext, cacheKey);
    } catch (err) {
      handleUnhandledRequestError(res, err);
    }
  });

  serverLifecycleMap.set(server, lifecycle);
  server.on('listening', () => {
    lifecycle.markReady();
  });
  server.on('close', () => {
    lifecycle.markStopped();
  });

  return server;
}

export const MAX_WS_PAYLOAD_BYTES = 65_536;

export function startSignalingServer(
  port: number = PORT,
  customHttpServer?: http.Server,
  options?: StartSignalingServerOptions
): WebSocketServer {
  const server =
    customHttpServer || createHttpServer(options?.distPath ?? clientDistPath, options?.httpOptions);
  server.on('error', (err) => {
    console.error('[LegacyX-GO Server] HTTP server error:', err);
  });
  let lifecycle = serverLifecycleMap.get(server);
  if (!lifecycle) {
    lifecycle = new ServerLifecycleController();
    serverLifecycleMap.set(server, lifecycle);
    server.on('listening', () => {
      lifecycle!.markReady();
    });
    server.on('close', () => {
      lifecycle!.markStopped();
    });
  }
  if (server.listening) {
    lifecycle.markReady();
  }

  const wss = new WebSocketServer({
    server,
    maxPayload: MAX_WS_PAYLOAD_BYTES,
    verifyClient: (_info, cb) => {
      if (!lifecycle!.isAcceptingTraffic()) {
        cb(false, 503, 'Server is shutting down');
        return;
      }
      cb(true);
    }
  });

  if (!server.listening) {
    server.listen(port, '0.0.0.0', () => {
      lifecycle!.markReady();
      console.log(`[LegacyX-GO Server] HTTP & WebSockets escuchando en puerto ${port}`);
      console.log(
        `[LegacyX-GO Server] Sirviendo frontend desde: ${options?.distPath ?? clientDistPath}`
      );
    });
  }

  const originalClose = wss.close.bind(wss);
  wss.close = function (this: WebSocketServer, cb?: (err?: Error) => void) {
    if (server.listening) {
      try {
        server.close();
      } catch {}
    }
    return originalClose(cb);
  };
  (wss as any).httpServer = server;
  (wss as any).lifecycle = lifecycle;

  const signaling = setupSignalingServer(wss, options?.signalingOptions);

  let activeShutdownPromise: Promise<ShutdownResult> | null = null;
  const shutdown = (shutdownOpts?: ShutdownOptions): Promise<ShutdownResult> => {
    if (activeShutdownPromise) {
      return activeShutdownPromise;
    }

    const timeoutMs = resolveShutdownTimeoutMs(
      shutdownOpts?.timeoutMs ?? options?.shutdownTimeoutMs
    );
    const signalLabel = shutdownOpts?.signal ?? 'MANUAL';
    const exitProcess = shutdownOpts?.exitProcess ?? false;
    const onExit = shutdownOpts?.onExit ?? ((code: number) => process.exit(code));

    lifecycle!.markDraining();
    console.log(
      `[LegacyX-GO Server] Señal de apagado (${signalLabel}) recibida. Drenando conexiones (timeout ${timeoutMs}ms)...`
    );

    activeShutdownPromise = new Promise<ShutdownResult>((resolve) => {
      let settled = false;

      const finalize = (timedOut: boolean) => {
        if (settled) return;
        settled = true;
        clearTimeout(forceTimer);
        lifecycle!.markStopped();
        resolve({ timedOut, state: lifecycle!.state });
        if (exitProcess) {
          onExit(timedOut ? 1 : 0);
        }
      };

      const forceTimer = setTimeout(() => {
        console.error(
          `[LegacyX-GO Server] Tiempo de apagado (${timeoutMs}ms) excedido. Forzando salida.`
        );
        for (const client of wss.clients) {
          try {
            client.terminate();
          } catch {
            // Ignore terminate errors
          }
        }
        try {
          (server as any).closeAllConnections?.();
        } catch {
          // Ignore
        }
        try {
          originalClose();
        } catch {
          // Ignore
        }
        try {
          if (server.listening) {
            server.close();
          }
        } catch {
          // Ignore
        }
        finalize(true);
      }, timeoutMs);
      if (typeof forceTimer.unref === 'function') {
        forceTimer.unref();
      }

      (async () => {
        try {
          await signaling.drainForShutdown();

          await new Promise<void>((resWss) => {
            try {
              originalClose(() => resWss());
            } catch {
              resWss();
            }
          });

          await new Promise<void>((resHttp) => {
            if (!server.listening) {
              resHttp();
              return;
            }
            try {
              server.close(() => resHttp());
              (server as any).closeIdleConnections?.();
            } catch {
              resHttp();
            }
          });

          finalize(false);
        } catch (err) {
          console.error('[LegacyX-GO Server] Error durante el cierre ordenado:', err);
          finalize(true);
        }
      })();
    });

    return activeShutdownPromise;
  };

  (wss as any).shutdown = shutdown;

  return wss;
}

export function shutdownSignalingServer(
  wss: WebSocketServer,
  options?: ShutdownOptions
): Promise<ShutdownResult> {
  const shutdownFn = (wss as any)?.shutdown as
    ((opts?: ShutdownOptions) => Promise<ShutdownResult>) | undefined;
  if (typeof shutdownFn === 'function') {
    return shutdownFn(options);
  }
  return new Promise<ShutdownResult>((resolve) => {
    wss.close(() => resolve({ timedOut: false, state: 'stopped' }));
  });
}

export { registry };
export {
  isKnownServerRoute,
  injectRouteMetadata,
  injectRouteBody,
  resolveRouteSeoMeta
} from './seo/routeMetadata.js';
export {
  authService,
  AuthService,
  formatGuestNickname,
  isGuestNickname,
  validateRegistrationUsername,
  canCreateRankedRoom,
  canJoinRankedRoom,
  calculateEloDelta,
  validateRankedMatchReport,
  RANKED_GUEST_REJECT_MESSAGE,
  type UserRole,
  type UserProfileRecord,
  type LeaderboardCategory,
  type LeaderboardEntry,
  type RankedMatchReportInput,
  type RankedMatchValidationResult,
  type SupabaseHealthCheckResult
} from './auth/AuthService.js';
export { MAX_ROOM_PLAYERS } from './rooms/RoomRegistry.js';
export {
  GlobalChatService,
  mapCountryToRegion,
  normalizeGlobalChatRegion,
  GLOBAL_CHAT_REGIONS,
  GLOBAL_CHAT_CHANNEL_LABELS,
  GLOBAL_CHAT_SLOW_MODE_MS,
  GLOBAL_CHAT_MIN_LEVEL,
  type GlobalChatRegion,
  type GlobalChatMessage,
  type GlobalChatSender,
  type GlobalChatPublishResult
} from './chat/GlobalChatService.js';
export {
  verifyRecaptchaToken,
  setRecaptchaVerifierForTests,
  getPublicRecaptchaSiteKey,
  type RecaptchaVerifyResult,
  type RecaptchaVerifierFn
} from './auth/RecaptchaService.js';
export {
  PresenceAndSocialService,
  CLUB_CHAT_HISTORY_LIMIT,
  MAX_SOCIAL_MESSAGE_LENGTH,
  type UserPresenceStatus,
  type UserPresenceRecord,
  type ClubChatMessageRecord,
  type DirectMessageRecord
} from './social/PresenceAndSocialService.js';
export {
  getMeteredIceServers,
  resetCachedIceServers,
  getProvisionedIceServers,
  getRuntimeIceServers,
  setupSignalingServer,
  setupSignaling,
  evictClubChatMember,
  resolveCountryCode,
  type RoomConfig,
  type Room,
  type RTCIceServer
} from './signalingServer.js';

const isDirectExecution =
  process.argv[1] && (process.argv[1].endsWith('index.ts') || process.argv[1].endsWith('index.js'));

export {
  validateServerEnv,
  type EnvValidationIssue,
  type EnvValidationResult,
  type ValidateServerEnvOptions
};

if (isDirectExecution) {
  validateServerEnv();
  process.on('unhandledRejection', (reason) => {
    console.error('[LegacyX-GO Server] Unhandled promise rejection:', reason);
  });
  process.on('uncaughtException', (err) => {
    console.error('[LegacyX-GO Server] Uncaught exception:', err);
  });

  const wss = startSignalingServer();

  const handleShutdownSignal = (signal: NodeJS.Signals) => {
    void shutdownSignalingServer(wss, { signal, exitProcess: true });
  };

  process.on('SIGINT', () => handleShutdownSignal('SIGINT'));
  process.on('SIGTERM', () => handleShutdownSignal('SIGTERM'));
}
