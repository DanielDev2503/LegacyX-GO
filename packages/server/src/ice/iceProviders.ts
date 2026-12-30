import type { IceServerConfig } from '@legacyx/core';
import { fetchWithTimeout, getIceHttpTimeoutMs, safeParseJson } from '../upstreamHttp.js';

export type RTCIceServer = IceServerConfig;

const DEFAULT_ICE_CACHE_TTL_MS = 12 * 60 * 60 * 1000;
const DEFAULT_ICE_FAILURE_BACKOFF_MS = 30_000;
const ICE_CREDENTIAL_SAFETY_MARGIN_MS = 5 * 60 * 1000;
const ICE_PROACTIVE_REFRESH_FRACTION = 0.1;

let cachedIceServers: RTCIceServer[] | null = null;
let cacheExpiry = 0;
let cacheTtlMs = DEFAULT_ICE_CACHE_TTL_MS;
let cachedProvider: 'metered' | 'secondary' | null = null;

let lastGoodIceServers: RTCIceServer[] | null = null;
let lastGoodCacheExpiry = 0;

let iceNegativeCacheExpiry = 0;
let inFlightIceFetch: Promise<RTCIceServer[]> | null = null;

function createPublicStunFallback(): RTCIceServer[] {
  return [{ urls: ['stun:stun.l.google.com:19302', 'stun:stun1.l.google.com:19302'] }];
}

function getIceFailureBackoffMs(): number {
  const configured = Number(process.env.METERED_ICE_FAILURE_BACKOFF_MS);
  return Number.isFinite(configured) && configured > 0
    ? Math.floor(configured)
    : DEFAULT_ICE_FAILURE_BACKOFF_MS;
}

function computeIceCacheExpiry(
  servers: RTCIceServer[],
  now: number
): { expiry: number; ttlMs: number } {
  const configuredTtl = Number(process.env.METERED_ICE_TTL_MS);
  const baseTtl =
    Number.isFinite(configuredTtl) && configuredTtl >= 60_000
      ? Math.floor(configuredTtl)
      : DEFAULT_ICE_CACHE_TTL_MS;
  let expiry = now + baseTtl;

  // Detect TURN credentials with Unix timestamp (<unix_ts>:<user>) to refresh before expiry
  for (const s of servers) {
    if (typeof s.username !== 'string') continue;
    const match = /^(\d{9,11}):/.exec(s.username.trim());
    if (!match?.[1]) continue;
    const credExpMs = Number(match[1]) * 1000;
    if (Number.isFinite(credExpMs) && credExpMs > now + 60_000) {
      const safeExp = Math.max(now + 60_000, credExpMs - ICE_CREDENTIAL_SAFETY_MARGIN_MS);
      if (safeExp < expiry) {
        expiry = safeExp;
      }
    }
  }

  return { expiry, ttlMs: Math.max(60_000, expiry - now) };
}

function getStaticSecondaryTurnServers(): RTCIceServer[] | null {
  const rawUrls = (process.env.SECONDARY_TURN_URLS || '').trim();
  if (!rawUrls) return null;
  const urls = rawUrls
    .split(',')
    .map((u) => u.trim())
    .filter(Boolean);
  if (urls.length === 0) return null;

  const username = (process.env.SECONDARY_TURN_USERNAME || '').trim() || undefined;
  const credential = (process.env.SECONDARY_TURN_CREDENTIAL || '').trim() || undefined;

  const turnEntry: RTCIceServer = {
    urls: urls.length === 1 ? urls[0]! : urls,
    ...(username ? { username } : {}),
    ...(credential ? { credential } : {})
  };
  return [...createPublicStunFallback(), turnEntry];
}

function normalizeDynamicIceResponse(data: unknown): RTCIceServer[] | null {
  const list = Array.isArray(data)
    ? data
    : data &&
        typeof data === 'object' &&
        'iceServers' in data &&
        Array.isArray((data as { iceServers?: unknown }).iceServers)
      ? (data as { iceServers: unknown[] }).iceServers
      : null;
  if (!list || list.length === 0) return null;
  const valid = list.filter((entry): entry is RTCIceServer =>
    Boolean(entry && typeof entry === 'object' && 'urls' in entry && (entry as RTCIceServer).urls)
  );
  return valid.length > 0 ? valid : null;
}

async function fetchSecondaryTurnServers(now: number): Promise<RTCIceServer[] | null> {
  const secondaryRestUrl = (process.env.SECONDARY_TURN_URL || '').trim();
  if (secondaryRestUrl) {
    try {
      const apiKey = (process.env.SECONDARY_TURN_API_KEY || '').trim();
      const authHeader = (process.env.SECONDARY_TURN_AUTH_HEADER || '').trim();
      const headers: Record<string, string> = {};
      if (authHeader) {
        headers.Authorization = authHeader;
      } else if (apiKey) {
        headers.Authorization = `Bearer ${apiKey}`;
      }
      const res = await fetchWithTimeout(
        secondaryRestUrl,
        Object.keys(headers).length > 0 ? { headers } : {},
        getIceHttpTimeoutMs()
      );
      if (!res.ok) {
        const errBody = typeof res.text === 'function' ? await res.text().catch(() => '') : '';
        throw new Error(`Secondary TURN API status ${res.status}: ${errBody}`);
      }
      const parsed = await safeParseJson<unknown>(res);
      if (!parsed.ok) {
        throw new Error(`Respuesta no JSON de Secondary TURN: ${parsed.error.message}`);
      }
      const servers = normalizeDynamicIceResponse(parsed.data);
      if (servers) {
        cacheServers(servers, now, 'secondary');
        console.log(
          `[SignalingServer] ${servers.length} servidores ICE cacheados desde proveedor TURN secundario.`
        );
        return servers;
      }
      throw new Error('Respuesta inválida de Secondary TURN');
    } catch (err) {
      console.error('[SignalingServer] Error consultando proveedor TURN secundario:', err);
    }
  }

  const staticSecondary = getStaticSecondaryTurnServers();
  if (staticSecondary) {
    cacheServers(staticSecondary, now, 'secondary');
    return staticSecondary;
  }
  return null;
}

function cacheServers(
  servers: RTCIceServer[],
  now: number,
  provider: 'metered' | 'secondary'
): void {
  const computed = computeIceCacheExpiry(servers, now);
  cachedIceServers = servers;
  cacheExpiry = computed.expiry;
  cacheTtlMs = computed.ttlMs;
  cachedProvider = provider;
  lastGoodIceServers = servers;
  lastGoodCacheExpiry = computed.expiry;
}

async function resolveFallbackIceServers(now: number): Promise<RTCIceServer[]> {
  if (lastGoodIceServers && now < lastGoodCacheExpiry) {
    return lastGoodIceServers;
  }
  const secondary = await fetchSecondaryTurnServers(now);
  if (secondary) {
    return secondary;
  }
  return createPublicStunFallback();
}

async function fetchFreshMeteredIceServers(
  cleanDomain: string,
  apiKey: string
): Promise<RTCIceServer[]> {
  if (inFlightIceFetch) {
    return inFlightIceFetch;
  }

  const task = (async () => {
    const now = Date.now();
    try {
      const url = `https://${cleanDomain}/api/v1/turn/credentials?apiKey=${apiKey}`;
      const res = await fetchWithTimeout(url, {}, getIceHttpTimeoutMs());

      if (!res.ok) {
        const errBody = typeof res.text === 'function' ? await res.text().catch(() => '') : '';
        throw new Error(`Metered API status ${res.status}: ${errBody}`);
      }

      const parsed = await safeParseJson<RTCIceServer[]>(res);
      if (!parsed.ok) {
        throw new Error(`Respuesta no JSON de Metered: ${parsed.error.message}`);
      }
      const servers = parsed.data;
      if (Array.isArray(servers) && servers.length > 0) {
        cacheServers(servers, now, 'metered');
        iceNegativeCacheExpiry = 0;
        console.log(`[SignalingServer] ${servers.length} servidores ICE cacheados exitosamente.`);
        return cachedIceServers!;
      }
      throw new Error('Respuesta inválida de Metered');
    } catch (err) {
      console.error('[SignalingServer] Error consultando Metered.ca:', err);
      const failureNow = Date.now();
      iceNegativeCacheExpiry = failureNow + getIceFailureBackoffMs();
      return resolveFallbackIceServers(failureNow);
    } finally {
      inFlightIceFetch = null;
    }
  })();

  inFlightIceFetch = task;
  return task;
}

export async function getMeteredIceServers(): Promise<RTCIceServer[]> {
  const now = Date.now();
  const rawDomain = process.env.METERED_DOMAIN || '';
  const cleanDomain = rawDomain
    .replace(/^https?:\/\//i, '')
    .replace(/\/+$/, '')
    .trim();
  const apiKey = (process.env.METERED_API_KEY || '').trim();
  const hasMeteredConfig = Boolean(cleanDomain && apiKey);

  if (cachedIceServers && now < cacheExpiry) {
    const remainingMs = cacheExpiry - now;
    if (
      hasMeteredConfig &&
      cachedProvider === 'metered' &&
      !inFlightIceFetch &&
      now >= iceNegativeCacheExpiry &&
      remainingMs < cacheTtlMs * ICE_PROACTIVE_REFRESH_FRACTION
    ) {
      void fetchFreshMeteredIceServers(cleanDomain, apiKey);
    }
    return cachedIceServers;
  }

  if (hasMeteredConfig && now < iceNegativeCacheExpiry) {
    return resolveFallbackIceServers(now);
  }

  if (!hasMeteredConfig) {
    const secondary = await fetchSecondaryTurnServers(now);
    if (secondary) {
      return secondary;
    }
    if (lastGoodIceServers && now < lastGoodCacheExpiry) {
      return lastGoodIceServers;
    }
    console.warn(
      '[SignalingServer] METERED_DOMAIN o METERED_API_KEY no configurados. Usando STUN público.'
    );
    return createPublicStunFallback();
  }

  return fetchFreshMeteredIceServers(cleanDomain, apiKey);
}

export function resetCachedIceServers(): void {
  cachedIceServers = null;
  cacheExpiry = 0;
  cacheTtlMs = DEFAULT_ICE_CACHE_TTL_MS;
  cachedProvider = null;
  lastGoodIceServers = null;
  lastGoodCacheExpiry = 0;
  iceNegativeCacheExpiry = 0;
  inFlightIceFetch = null;
}

export const getProvisionedIceServers = getMeteredIceServers;
export const getRuntimeIceServers = getMeteredIceServers;
