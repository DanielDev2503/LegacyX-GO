import { WebSocketServer, WebSocket } from 'ws';
import type { IncomingMessage } from 'node:http';
import { randomUUID } from 'node:crypto';
import {
  RoomRegistry,
  MAX_ROOM_PLAYERS,
  DEFAULT_HOST_GRACE_MS,
  hashPasswordAsync
} from './rooms/RoomRegistry.js';
import {
  authService,
  canCreateRankedRoom,
  canJoinRankedRoom,
  formatGuestNickname,
  isGuestNickname,
  validateRankedMatchReport,
  RANKED_GUEST_REJECT_MESSAGE,
  type UserProfileRecord
} from './auth/AuthService.js';
import {
  GlobalChatService,
  mapCountryToRegion,
  normalizeGlobalChatRegion,
  type GlobalChatRegion
} from './chat/GlobalChatService.js';
import {
  PresenceAndSocialService,
  type UserPresenceRecord
} from './social/PresenceAndSocialService.js';
import { getPublicRecaptchaSiteKey, verifyRecaptchaToken } from './auth/RecaptchaService.js';
import { fetchWithTimeout, getIceHttpTimeoutMs, safeParseJson } from './upstreamHttp.js';
import { enrichSignalError } from './httpErrors.js';
import {
  parseClientSignalMessage,
  type IceServerConfig,
  type LegacySignalType,
  type MatchProgressionPlayerResult,
  type RoomCategory,
  type ServerSignalMessage,
  type SignalType
} from '@legacyx/core';
export interface RoomConfig {
  name: string;
  maxPlayers: number;
  isPrivate: boolean;
  password?: string | undefined;
  timeLimit?: number;
  scoreLimit?: number;
  teamsLocked?: boolean;
  stadiumId?: string | undefined;
  stadium?: string | undefined;
  roomType?: RoomCategory | undefined;
  countryCode?: string | undefined;
}
export interface Room {
  id: string;
  config: RoomConfig;
  hostId: string;
  hostWs: WebSocket;
  peers: Map<string, WebSocket>;
  pendingPeers?: Map<string, WebSocket>;
}
const HEARTBEAT_INTERVAL_MS = 15_000;
const DEFAULT_ROOM_LIST_BROADCAST_DEBOUNCE_MS = 200;
const DEFAULT_HOST_RTT_BROADCAST_THRESHOLD_MS = 5;
const DEFAULT_ICE_CACHE_TTL_MS = 12 * 60 * 60 * 1000;
const DEFAULT_ICE_FAILURE_BACKOFF_MS = 30_000;
const ICE_CREDENTIAL_SAFETY_MARGIN_MS = 5 * 60 * 1000;
const ICE_PROACTIVE_REFRESH_FRACTION = 0.1;
const DEFAULT_RANKED_ABORT_MAX_RETRIES = 3;
const DEFAULT_RANKED_ABORT_RETRY_BASE_DELAY_MS = 250;
const DEFAULT_RANKED_ABORT_RETRY_MAX_DELAY_MS = 2_000;
const DEFAULT_PASSWORD_RATE_LIMIT_MAX = 5;
const DEFAULT_PASSWORD_RATE_LIMIT_WINDOW_MS = 10_000;
const DEFAULT_MAX_CONCURRENT_PASSWORD_OPS = 4;
const DEFAULT_MAX_PENDING_PASSWORD_OPS = 32;
const DEFAULT_MAX_PENDING_PROBES_PER_SOCKET = 16;
const DEFAULT_MAX_PENDING_PROBES_GLOBAL = 512;
const DEFAULT_SOFT_BUFFERED_AMOUNT_BYTES = 256 * 1024;
const DEFAULT_HARD_BUFFERED_AMOUNT_BYTES = 1024 * 1024;
const DEFAULT_MAX_SOFT_BACKPRESSURE_MS = 15_000;
function createPublicStunFallback(): RTCIceServer[] {
  return [{ urls: ['stun:stun.l.google.com:19302', 'stun:stun1.l.google.com:19302'] }];
}

function getIceFailureBackoffMs(): number {
  const configured = Number(process.env.METERED_ICE_FAILURE_BACKOFF_MS);
  return Number.isFinite(configured) && configured > 0
    ? Math.floor(configured)
    : DEFAULT_ICE_FAILURE_BACKOFF_MS;
}

class PasswordConcurrencyBusyError extends Error {
  constructor() {
    super(
      'El servidor está procesando demasiadas operaciones de contraseña. Intenta de nuevo en unos segundos.'
    );
    this.name = 'PasswordConcurrencyBusyError';
  }
}

interface AliveWebSocket extends WebSocket {
  isAlive: boolean;
  peerId?: string | undefined;
  lastPingSentAt?: number;
  rttMs?: number;
  detectedCountry?: string;
  globalRegion?: GlobalChatRegion;
  cachedProfile?: UserProfileRecord | null;
  accessToken?: string;
  softBackpressureSince?: number;
}

export type RTCIceServer = IceServerConfig;

const TIMEZONE_TO_COUNTRY: Record<string, string> = {
  'america/bogota': 'CO',
  'america/argentina/buenos_aires': 'AR',
  'america/argentina/cordoba': 'AR',
  'america/argentina/mendoza': 'AR',
  'america/buenos_aires': 'AR',
  'america/sao_paulo': 'BR',
  'america/fortaleza': 'BR',
  'america/recife': 'BR',
  'america/manaus': 'BR',
  'america/belem': 'BR',
  'america/mexico_city': 'MX',
  'america/monterrey': 'MX',
  'america/tijuana': 'MX',
  'america/cancun': 'MX',
  'america/santiago': 'CL',
  'america/punta_arenas': 'CL',
  'america/lima': 'PE',
  'america/montevideo': 'UY',
  'america/guayaquil': 'EC',
  'america/caracas': 'VE',
  'america/la_paz': 'BO',
  'america/asuncion': 'PY',
  'america/costa_rica': 'CR',
  'america/panama': 'PA',
  'america/santo_domingo': 'DO',
  'america/guatemala': 'GT',
  'america/el_salvador': 'SV',
  'america/tegucigalpa': 'HN',
  'america/managua': 'NI',
  'america/puerto_rico': 'PR',
  'america/havana': 'CU',
  'america/new_york': 'US',
  'america/chicago': 'US',
  'america/denver': 'US',
  'america/los_angeles': 'US',
  'america/phoenix': 'US',
  'america/detroit': 'US',
  'america/toronto': 'CA',
  'america/vancouver': 'CA',
  'america/montreal': 'CA',
  'europe/madrid': 'ES',
  'atlantic/canary': 'ES',
  'europe/lisbon': 'PT',
  'europe/london': 'GB',
  'europe/paris': 'FR',
  'europe/berlin': 'DE',
  'europe/rome': 'IT',
  'europe/amsterdam': 'NL',
  'asia/tokyo': 'JP',
  'asia/seoul': 'KR',
  'australia/sydney': 'AU'
};

export function resolveCountryCode(opts: {
  explicitCountry?: string | null;
  timeZone?: string | null;
  headers?: IncomingMessage['headers'];
}): string {
  const h = opts.headers;
  const headerCountry =
    (h?.['cf-ipcountry'] as string | undefined) ||
    (h?.['x-vercel-ip-country'] as string | undefined) ||
    (h?.['x-country-code'] as string | undefined) ||
    (h?.['x-appengine-country'] as string | undefined);

  if (
    headerCountry &&
    /^[A-Za-z]{2}$/.test(headerCountry.trim()) &&
    headerCountry.toUpperCase() !== 'XX'
  ) {
    return headerCountry.trim().toUpperCase();
  }

  if (opts.explicitCountry && /^[A-Za-z]{2}$/.test(opts.explicitCountry.trim())) {
    return opts.explicitCountry.trim().toUpperCase();
  }

  if (opts.timeZone) {
    const normTz = opts.timeZone.trim().toLowerCase();
    if (TIMEZONE_TO_COUNTRY[normTz]) {
      return TIMEZONE_TO_COUNTRY[normTz]!;
    }
    if (normTz.startsWith('america/argentina/')) return 'AR';
    if (normTz.startsWith('america/indiana/') || normTz.startsWith('america/kentucky/'))
      return 'US';
  }

  const acceptLang = h?.['accept-language'];
  if (typeof acceptLang === 'string') {
    const match = acceptLang.match(/[a-z]{2}-([A-Z]{2})/);
    if (match?.[1]) {
      return match[1].toUpperCase();
    }
  }

  return 'CO';
}

let cachedIceServers: RTCIceServer[] | null = null;
let cacheExpiry = 0;
let cacheTtlMs = DEFAULT_ICE_CACHE_TTL_MS;
let iceNegativeCacheExpiry = 0;
let inFlightIceFetch: Promise<RTCIceServer[]> | null = null;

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

  // Detecta credenciales TURN con marca de tiempo Unix (<unix_ts>:<user>) para renovar antes de caducar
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
        cachedIceServers = servers;
        const computed = computeIceCacheExpiry(servers, now);
        cacheExpiry = computed.expiry;
        cacheTtlMs = computed.ttlMs;
        iceNegativeCacheExpiry = 0;
        console.log(`[SignalingServer] ${servers.length} servidores ICE cacheados exitosamente.`);
        return cachedIceServers;
      }
      throw new Error('Respuesta inválida de Metered');
    } catch (err) {
      console.error('[SignalingServer] Error consultando Metered.ca:', err);
      const failureNow = Date.now();
      iceNegativeCacheExpiry = failureNow + getIceFailureBackoffMs();
      if (cachedIceServers && failureNow < cacheExpiry) {
        return cachedIceServers;
      }
      return createPublicStunFallback();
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

  if (cachedIceServers && now < cacheExpiry) {
    // Renovación proactiva en segundo plano cuando queda menos del 10% del TTL
    const remainingMs = cacheExpiry - now;
    if (
      cleanDomain &&
      apiKey &&
      !inFlightIceFetch &&
      now >= iceNegativeCacheExpiry &&
      remainingMs < cacheTtlMs * ICE_PROACTIVE_REFRESH_FRACTION
    ) {
      void fetchFreshMeteredIceServers(cleanDomain, apiKey);
    }
    return cachedIceServers;
  }

  if (now < iceNegativeCacheExpiry) {
    return createPublicStunFallback();
  }

  if (!cleanDomain || !apiKey) {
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
  iceNegativeCacheExpiry = 0;
  inFlightIceFetch = null;
}

export const getProvisionedIceServers = getMeteredIceServers;
export const getRuntimeIceServers = getMeteredIceServers;

export const registry = new RoomRegistry();

let activeSocketMapRef: Map<string, WebSocket> | null = null;
const activeClubChatEvictors = new Set<(userId: string) => number>();

export function evictClubChatMember(userId: string): number {
  const cleanUserId = String(userId || '').trim();
  if (!cleanUserId) return 0;
  let evicted = 0;
  for (const evict of activeClubChatEvictors) {
    evicted += evict(cleanUserId);
  }
  return evicted;
}

export function notifyUserSocket(userId: string, payload: ServerSignalMessage): boolean {
  if (!userId || !activeSocketMapRef) return false;
  const sock = activeSocketMapRef.get(userId);
  if (sock && sock.readyState === WebSocket.OPEN) {
    if ((sock.bufferedAmount ?? 0) >= DEFAULT_HARD_BUFFERED_AMOUNT_BYTES) {
      try {
        sock.terminate();
      } catch {
        // Ignore terminate errors
      }
      return false;
    }
    try {
      sock.send(JSON.stringify(payload));
      return true;
    } catch {
      return false;
    }
  }
  return false;
}

export interface SignalingServerOptions {
  pingProbeTimeoutMs?: number;
  hostGraceMs?: number;
  heartbeatIntervalMs?: number;
  roomListBroadcastDebounceMs?: number;
  hostRttBroadcastThresholdMs?: number;
  globalChatService?: GlobalChatService;
  passwordRateLimitMax?: number;
  passwordRateLimitWindowMs?: number;
  maxConcurrentPasswordOps?: number;
  maxPendingPasswordOps?: number;
  maxPendingProbesPerSocket?: number;
  maxPendingProbesGlobal?: number;
  softBufferedAmountBytes?: number;
  hardBufferedAmountBytes?: number;
  maxSoftBackpressureMs?: number;
  rankedAbortMaxRetries?: number;
  rankedAbortRetryBaseDelayMs?: number;
  rankedAbortRetryMaxDelayMs?: number;
  internalDedicatedSecret?: string;
}

export function setupSignalingServer(wss: WebSocketServer, options?: SignalingServerOptions) {
  const peerSockets = new Map<string, WebSocket>();
  const socketToPeerId = new Map<WebSocket, string>();
  const socketIdentity = new Map<
    WebSocket,
    { userId?: string; verified?: boolean; clientSessionId?: string }
  >();
  const lobbySubscribers = new Set<WebSocket>();
  const trackedOnlineKeyBySocket = new Map<WebSocket, string | null>();
  const onlineKeyRefCounts = new Map<string, number>();
  let anonymousOnlineCount = 0;

  function computeOnlineKey(ident?: {
    userId?: string;
    verified?: boolean;
    clientSessionId?: string;
  }): string | null {
    if (ident?.verified && ident.userId) {
      return `user:${ident.userId}`;
    }
    if (ident?.clientSessionId) {
      return `session:${ident.clientSessionId}`;
    }
    return null;
  }

  function untrackOnlineSocket(socket: WebSocket): void {
    if (!trackedOnlineKeyBySocket.has(socket)) return;
    const prevKey = trackedOnlineKeyBySocket.get(socket) ?? null;
    trackedOnlineKeyBySocket.delete(socket);
    if (prevKey === null) {
      anonymousOnlineCount = Math.max(0, anonymousOnlineCount - 1);
    } else {
      const prevCount = onlineKeyRefCounts.get(prevKey) ?? 0;
      if (prevCount <= 1) {
        onlineKeyRefCounts.delete(prevKey);
      } else {
        onlineKeyRefCounts.set(prevKey, prevCount - 1);
      }
    }
  }

  function syncOnlineSocket(socket: WebSocket): void {
    const isTracked = trackedOnlineKeyBySocket.has(socket);
    if (socket.readyState !== WebSocket.OPEN) {
      if (isTracked) {
        untrackOnlineSocket(socket);
      }
      return;
    }

    const nextKey = computeOnlineKey(socketIdentity.get(socket));
    if (isTracked) {
      const prevKey = trackedOnlineKeyBySocket.get(socket) ?? null;
      if (prevKey === nextKey) return;
      if (prevKey === null) {
        anonymousOnlineCount = Math.max(0, anonymousOnlineCount - 1);
      } else {
        const prevCount = onlineKeyRefCounts.get(prevKey) ?? 0;
        if (prevCount <= 1) {
          onlineKeyRefCounts.delete(prevKey);
        } else {
          onlineKeyRefCounts.set(prevKey, prevCount - 1);
        }
      }
    }

    trackedOnlineKeyBySocket.set(socket, nextKey);
    if (nextKey === null) {
      anonymousOnlineCount += 1;
    } else {
      onlineKeyRefCounts.set(nextKey, (onlineKeyRefCounts.get(nextKey) ?? 0) + 1);
    }
  }
  const getVerifiedSocketUserId = (sock: WebSocket | undefined): string | undefined => {
    if (!sock) return undefined;
    const ident = socketIdentity.get(sock);
    if (!ident?.verified || !ident.userId) return undefined;
    const alive = sock as AliveWebSocket;
    if (alive.cachedProfile && alive.cachedProfile.id !== ident.userId) return undefined;
    if (alive.cachedProfile && !alive.cachedProfile.isVerified) return undefined;
    return ident.userId;
  };
  const activeUserSockets = new Map<string, WebSocket>();
  activeSocketMapRef = activeUserSockets;
  const socketClubBinding = new Map<WebSocket, { clubId: string; userId: string }>();
  const MAX_PRESENCE_SUBSCRIPTIONS = 500;
  const presenceSubsBySocket = new Map<WebSocket, Set<string>>();
  const presenceSubscribersByUserId = new Map<string, Set<WebSocket>>();
  const socketImplicitPresenceMode = new Set<WebSocket>();
  const globalChat = options?.globalChatService ?? new GlobalChatService();
  const socialService = new PresenceAndSocialService();
  function evictClubChatMemberLocal(userId: string): number {
    const cleanUserId = String(userId || '').trim();
    if (!cleanUserId) return 0;
    socialService.setUserClub(cleanUserId, null);
    let evicted = 0;
    for (const [sock, binding] of socketClubBinding.entries()) {
      if (binding.userId === cleanUserId) {
        socketClubBinding.delete(sock);
        evicted += 1;
      }
    }
    return evicted;
  }
  activeClubChatEvictors.add(evictClubChatMemberLocal);
  const pendingPingProbes = new Map<
    string,
    {
      timer: NodeJS.Timeout;
      requesterId: string;
      hostPeerId: string;
      serverForwardedAt: number;
      clientSentAt?: number;
      isDedicated: boolean;
    }
  >();
  const pendingProbeCountByPeer = new Map<string, number>();
  const pingProbeTimeoutMs = Math.max(20, options?.pingProbeTimeoutMs ?? 2500);
  const hostGraceMs = Math.max(50, options?.hostGraceMs ?? DEFAULT_HOST_GRACE_MS);
  const heartbeatIntervalMs = Math.max(50, options?.heartbeatIntervalMs ?? HEARTBEAT_INTERVAL_MS);
  const roomListBroadcastDebounceMs = Math.max(
    0,
    Math.floor(options?.roomListBroadcastDebounceMs ?? DEFAULT_ROOM_LIST_BROADCAST_DEBOUNCE_MS)
  );
  const hostRttBroadcastThresholdMs = Math.max(
    1,
    Math.floor(options?.hostRttBroadcastThresholdMs ?? DEFAULT_HOST_RTT_BROADCAST_THRESHOLD_MS)
  );
  let roomListBroadcastTimer: NodeJS.Timeout | null = null;
  const passwordRateLimitMax = Math.max(
    1,
    Math.floor(options?.passwordRateLimitMax ?? DEFAULT_PASSWORD_RATE_LIMIT_MAX)
  );
  const passwordRateLimitWindowMs = Math.max(
    100,
    Math.floor(options?.passwordRateLimitWindowMs ?? DEFAULT_PASSWORD_RATE_LIMIT_WINDOW_MS)
  );
  const maxConcurrentPasswordOps = Math.max(
    1,
    Math.floor(options?.maxConcurrentPasswordOps ?? DEFAULT_MAX_CONCURRENT_PASSWORD_OPS)
  );
  const maxPendingPasswordOps = Math.max(
    0,
    Math.floor(options?.maxPendingPasswordOps ?? DEFAULT_MAX_PENDING_PASSWORD_OPS)
  );
  const maxPendingProbesPerSocket = Math.max(
    1,
    Math.floor(options?.maxPendingProbesPerSocket ?? DEFAULT_MAX_PENDING_PROBES_PER_SOCKET)
  );
  const maxPendingProbesGlobal = Math.max(
    maxPendingProbesPerSocket,
    Math.floor(options?.maxPendingProbesGlobal ?? DEFAULT_MAX_PENDING_PROBES_GLOBAL)
  );
  const softBufferedAmountBytes = Math.max(
    1,
    Math.floor(options?.softBufferedAmountBytes ?? DEFAULT_SOFT_BUFFERED_AMOUNT_BYTES)
  );
  const hardBufferedAmountBytes = Math.max(
    softBufferedAmountBytes,
    Math.floor(options?.hardBufferedAmountBytes ?? DEFAULT_HARD_BUFFERED_AMOUNT_BYTES)
  );
  const maxSoftBackpressureMs = Math.max(
    100,
    Math.floor(options?.maxSoftBackpressureMs ?? DEFAULT_MAX_SOFT_BACKPRESSURE_MS)
  );
  const passwordOpTimestamps = new WeakMap<WebSocket, number[]>();
  let activePasswordOps = 0;
  const passwordOpQueue: Array<() => void> = [];
  const rankedAbortMaxRetries = Math.max(
    0,
    Math.floor(options?.rankedAbortMaxRetries ?? DEFAULT_RANKED_ABORT_MAX_RETRIES)
  );
  const rankedAbortRetryBaseDelayMs = Math.max(
    1,
    Math.floor(options?.rankedAbortRetryBaseDelayMs ?? DEFAULT_RANKED_ABORT_RETRY_BASE_DELAY_MS)
  );
  const rankedAbortRetryMaxDelayMs = Math.max(
    rankedAbortRetryBaseDelayMs,
    Math.floor(options?.rankedAbortRetryMaxDelayMs ?? DEFAULT_RANKED_ABORT_RETRY_MAX_DELAY_MS)
  );
  const hostGraceTimers = new Map<string, NodeJS.Timeout>();
  const activeRankedAborts = new Set<Promise<unknown>>();
  const rankedAbortRetryTimers = new Set<{ timer: NodeJS.Timeout; cancel: () => void }>();
  let isShuttingDown = false;
  let serverClosed = false;

  function cancelPendingAbortRetryWaits(): void {
    for (const entry of [...rankedAbortRetryTimers]) {
      clearTimeout(entry.timer);
      rankedAbortRetryTimers.delete(entry);
      entry.cancel();
    }
  }

  function checkPasswordRateLimit(
    sock: WebSocket,
    now: number = Date.now()
  ): { ok: true } | { ok: false; retryAfterMs: number } {
    const timestamps = passwordOpTimestamps.get(sock) ?? [];
    const cutoff = now - passwordRateLimitWindowMs;
    const recent = timestamps.filter((ts) => ts > cutoff);
    if (recent.length >= passwordRateLimitMax) {
      passwordOpTimestamps.set(sock, recent);
      const oldest = recent[0] ?? now;
      return { ok: false, retryAfterMs: Math.max(1, oldest + passwordRateLimitWindowMs - now) };
    }
    recent.push(now);
    passwordOpTimestamps.set(sock, recent);
    return { ok: true };
  }

  async function runPasswordOp<T>(task: () => Promise<T>): Promise<T> {
    if (activePasswordOps >= maxConcurrentPasswordOps) {
      if (passwordOpQueue.length >= maxPendingPasswordOps) {
        throw new PasswordConcurrencyBusyError();
      }
      await new Promise<void>((resolve) => {
        passwordOpQueue.push(resolve);
      });
    }
    activePasswordOps += 1;
    try {
      return await task();
    } finally {
      activePasswordOps -= 1;
      const next = passwordOpQueue.shift();
      if (next) next();
    }
  }

  function deletePendingProbe(probeKey: string) {
    const entry = pendingPingProbes.get(probeKey);
    if (!entry) return undefined;
    clearTimeout(entry.timer);
    pendingPingProbes.delete(probeKey);
    const prevCount = pendingProbeCountByPeer.get(entry.requesterId) ?? 0;
    if (prevCount <= 1) {
      pendingProbeCountByPeer.delete(entry.requesterId);
    } else {
      pendingProbeCountByPeer.set(entry.requesterId, prevCount - 1);
    }
    return entry;
  }

  function clearHostGraceTimer(roomId: string): void {
    const t = hostGraceTimers.get(roomId);
    if (t) {
      clearTimeout(t);
      hostGraceTimers.delete(roomId);
    }
  }

  function notifyRoomDestroyed(room: { id: string; name: string; guests: Iterable<string> }): void {
    for (const guestId of room.guests) {
      const targetSock = peerSockets.get(guestId);
      if (targetSock) {
        if (targetSock.readyState === WebSocket.OPEN) {
          lobbySubscribers.add(targetSock);
        }
        send(targetSock, {
          type: 'room_closed',
          roomId: room.id,
          reason: 'El anfitrión ha abandonado la sala.'
        });
        send(targetSock, {
          type: 'HOST_DISCONNECT',
          roomId: room.id
        });
        send(targetSock, {
          type: 'ROOM_CLOSED_NOTICE',
          roomId: room.id,
          roomName: room.name,
          message: 'La sala ha sido cerrada por el anfitrión.'
        });
      }
    }
  }

  function finalizeExpiredHostRoom(roomId: string): void {
    clearHostGraceTimer(roomId);
    const room = registry.getRoomById(roomId);
    if (!room || room.hostDisconnectedAt == null) return;
    const removed = registry.deleteRoom(roomId);
    if (removed) {
      maybeAbortRankedRoomMatch(removed);
      notifyRoomDestroyed(removed);
      scheduleRoomListBroadcast();
    }
  }

  function sendRaw(ws: WebSocket, payload: string, opts?: { droppable?: boolean }): boolean {
    if (!ws || ws.readyState !== WebSocket.OPEN) return false;
    const aliveWs = ws as AliveWebSocket;
    const buffered = ws.bufferedAmount ?? 0;
    if (buffered >= hardBufferedAmountBytes) {
      untrackOnlineSocket(ws);
      lobbySubscribers.delete(ws);
      try {
        ws.terminate();
      } catch {
        // Ignore terminate errors
      }
      return false;
    }
    if (buffered >= softBufferedAmountBytes) {
      const now = Date.now();
      if (aliveWs.softBackpressureSince === undefined) {
        aliveWs.softBackpressureSince = now;
      } else if (now - aliveWs.softBackpressureSince >= maxSoftBackpressureMs) {
        untrackOnlineSocket(ws);
        lobbySubscribers.delete(ws);
        try {
          ws.terminate();
        } catch {
          // Ignore terminate errors
        }
        return false;
      }
      if (opts?.droppable) {
        return false;
      }
    } else if (aliveWs.softBackpressureSince !== undefined) {
      aliveWs.softBackpressureSince = undefined;
    }
    try {
      ws.send(payload);
      return true;
    } catch (err) {
      console.warn('[SignalingServer] Error sending payload:', err);
      return false;
    }
  }

  function send(ws: WebSocket, data: ServerSignalMessage, opts?: { droppable?: boolean }): boolean {
    if (!ws || ws.readyState !== WebSocket.OPEN) return false;
    return sendRaw(ws, JSON.stringify(enrichSignalError(data)), opts);
  }

  function enforceSingleSessionForUser(socket: WebSocket, userId?: string): void {
    const cleanUserId = typeof userId === 'string' && userId.trim() ? userId.trim() : undefined;
    if (!cleanUserId) return;

    const prevSocket = activeUserSockets.get(cleanUserId);
    if (prevSocket && prevSocket !== socket) {
      const prevWs = prevSocket as AliveWebSocket;
      const prevPeerId = socketToPeerId.get(prevSocket) ?? prevWs.peerId;
      const prevPeerIds = prevPeerId ? [prevPeerId] : [];
      if (prevPeerIds.length > 0) {
        const leftAny = handlePeerLeave(prevPeerIds);
        if (leftAny) {
          scheduleRoomListBroadcast();
        }
      }
      if (prevSocket.readyState === WebSocket.OPEN) {
        send(prevSocket, {
          type: 'SESSION_REPLACED',
          code: 'SESSION_REPLACED',
          message: 'Tu cuenta inició sesión en otro dispositivo o pestaña.'
        });
      }
      socketIdentity.delete(prevSocket);
      untrackOnlineSocket(prevSocket);
      lobbySubscribers.delete(prevSocket);
      clearPresenceSubscriptions(prevSocket);
      try {
        prevSocket.close(4001, 'SESSION_REPLACED');
      } catch {
        // Ignore close errors
      }
    }
    activeUserSockets.set(cleanUserId, socket);
  }

  function updateSocketIdentity(
    socket: WebSocket,
    msg: { clientSessionId?: unknown } | null | undefined,
    explicitUserId?: string,
    enforceSingleSession: boolean = false,
    opts?: { clearUserId?: boolean }
  ): void {
    const prevIdentity = socketIdentity.get(socket);
    const prevUserId = prevIdentity?.verified ? prevIdentity.userId : undefined;
    const current = { ...(prevIdentity ?? {}) };
    let changed = false;

    const cleanExplicitUserId =
      typeof explicitUserId === 'string' && explicitUserId.trim()
        ? explicitUserId.trim()
        : undefined;

    if (cleanExplicitUserId) {
      if (current.userId !== cleanExplicitUserId || !current.verified) {
        current.userId = cleanExplicitUserId;
        current.verified = true;
        changed = true;
      }
    } else if (opts?.clearUserId) {
      if (current.userId !== undefined || current.verified) {
        delete current.userId;
        delete current.verified;
        changed = true;
      }
    }

    if (msg && typeof msg === 'object' && 'clientSessionId' in msg) {
      const nextSessionId =
        typeof msg.clientSessionId === 'string' && msg.clientSessionId.trim()
          ? msg.clientSessionId.trim()
          : undefined;
      if (current.clientSessionId !== nextSessionId) {
        if (nextSessionId) current.clientSessionId = nextSessionId;
        else delete current.clientSessionId;
        changed = true;
      }
    }

    if (prevUserId && prevUserId !== current.userId) {
      if (activeUserSockets.get(prevUserId) === socket) {
        activeUserSockets.delete(prevUserId);
      }
      socketClubBinding.delete(socket);
      if (!current.userId) {
        (socket as AliveWebSocket).cachedProfile = null;
        (socket as AliveWebSocket).accessToken = undefined;
      }
    }

    if (changed) {
      if ((current.verified && current.userId) || current.clientSessionId) {
        socketIdentity.set(socket, current);
      } else {
        socketIdentity.delete(socket);
      }
      syncOnlineSocket(socket);
    }

    if (enforceSingleSession && current.verified && current.userId) {
      enforceSingleSessionForUser(socket, current.userId);
    }
  }

  function isViewerAuthorizedForLockedRoom(
    viewerUserId: string,
    viewerSocket: AliveWebSocket,
    rec: UserPresenceRecord
  ): boolean {
    if (!rec.isLocked) return true;
    if (viewerUserId === rec.userId) return true;
    if (viewerSocket.cachedProfile?.role === 'superadmin') return true;
    if (!rec.roomId) return false;
    const room = registry.getRoomById(rec.roomId);
    if (!room) return false;
    if (room.hostUserId && room.hostUserId === viewerUserId) return true;
    const viewerPeerId = socketToPeerId.get(viewerSocket) ?? viewerSocket.peerId;
    if (viewerPeerId && (room.hostPeerId === viewerPeerId || room.guests.has(viewerPeerId))) {
      return true;
    }
    return false;
  }

  function sanitizePresenceUserIds(raw: unknown): string[] {
    if (!Array.isArray(raw)) return [];
    const out: string[] = [];
    const seen = new Set<string>();
    for (const entry of raw) {
      if (typeof entry !== 'string') continue;
      const clean = entry.trim();
      if (!clean || seen.has(clean)) continue;
      seen.add(clean);
      out.push(clean);
      if (out.length >= MAX_PRESENCE_SUBSCRIPTIONS) break;
    }
    return out;
  }

  function clearPresenceSubscriptions(socket: WebSocket): void {
    socketImplicitPresenceMode.delete(socket);
    const prevTargets = presenceSubsBySocket.get(socket);
    if (!prevTargets) return;
    presenceSubsBySocket.delete(socket);
    for (const targetUserId of prevTargets) {
      const subscribers = presenceSubscribersByUserId.get(targetUserId);
      if (!subscribers) continue;
      subscribers.delete(socket);
      if (subscribers.size === 0) {
        presenceSubscribersByUserId.delete(targetUserId);
      }
    }
  }

  function setPresenceSubscriptions(
    socket: WebSocket,
    userIds: Iterable<string>,
    opts?: { implicit?: boolean }
  ): string[] {
    clearPresenceSubscriptions(socket);
    const nextTargets = new Set<string>();
    for (const rawId of userIds) {
      if (typeof rawId !== 'string') continue;
      const clean = rawId.trim();
      if (!clean || nextTargets.has(clean)) continue;
      nextTargets.add(clean);
      if (nextTargets.size >= MAX_PRESENCE_SUBSCRIPTIONS) break;
    }
    if (opts?.implicit) {
      socketImplicitPresenceMode.add(socket);
    }
    if (nextTargets.size === 0) {
      return [];
    }
    presenceSubsBySocket.set(socket, nextTargets);
    for (const targetUserId of nextTargets) {
      let subscribers = presenceSubscribersByUserId.get(targetUserId);
      if (!subscribers) {
        subscribers = new Set<WebSocket>();
        presenceSubscribersByUserId.set(targetUserId, subscribers);
      }
      subscribers.add(socket);
    }
    return Array.from(nextTargets);
  }

  async function resolveVerifiedPresenceProfile(
    socket: WebSocket,
    msg: { accessToken?: unknown; clientSessionId?: unknown } | null | undefined
  ): Promise<{ profile: UserProfileRecord; accessToken?: string } | null> {
    const aliveWs = socket as AliveWebSocket;
    const accessToken = typeof msg?.accessToken === 'string' ? msg.accessToken.trim() : '';
    if (accessToken) {
      const prof = await authService.verifySession(accessToken);
      if (!prof?.id) {
        aliveWs.cachedProfile = null;
        aliveWs.accessToken = undefined;
        socketClubBinding.delete(socket);
        clearPresenceSubscriptions(socket);
        return null;
      }
      aliveWs.cachedProfile = prof;
      aliveWs.accessToken = accessToken;
      updateSocketIdentity(socket, msg, prof.id, true);
      return { profile: prof, accessToken };
    }

    const cached = aliveWs.cachedProfile;
    const verifiedUserId = getVerifiedSocketUserId(socket);
    if (!cached?.id || verifiedUserId !== cached.id) {
      return null;
    }
    if (activeUserSockets.get(cached.id) !== socket) {
      return null;
    }
    return { profile: cached, accessToken: aliveWs.accessToken };
  }

  function broadcastPresenceDelta(rec: UserPresenceRecord): void {
    const subscribers = presenceSubscribersByUserId.get(rec.userId);
    if (!subscribers || subscribers.size === 0) return;
    for (const client of subscribers) {
      if (client.readyState !== WebSocket.OPEN) continue;
      const viewerUserId = getVerifiedSocketUserId(client);
      if (!viewerUserId || viewerUserId === rec.userId) continue;
      const viewerWs = client as AliveWebSocket;
      if (viewerWs.cachedProfile?.id !== viewerUserId) continue;
      if (socialService.isBlockedEitherWay(viewerUserId, rec.userId)) continue;
      if (
        socketImplicitPresenceMode.has(client) &&
        !socialService.canViewPresence(viewerUserId, rec.userId)
      ) {
        continue;
      }
      const allowLockedRoom = isViewerAuthorizedForLockedRoom(viewerUserId, viewerWs, rec);
      const presence = socialService.sanitizePresenceForViewer(rec, allowLockedRoom);
      send(client, { type: 'PRESENCE_DELTA', presence }, { droppable: true });
    }
  }

  function broadcastPresenceOffline(offlineUserId: string, excludeSocket?: WebSocket): void {
    if (!offlineUserId) return;
    const subscribers = presenceSubscribersByUserId.get(offlineUserId);
    if (!subscribers || subscribers.size === 0) return;
    for (const client of subscribers) {
      if (client === excludeSocket || client.readyState !== WebSocket.OPEN) continue;
      const viewerUserId = getVerifiedSocketUserId(client);
      if (!viewerUserId || viewerUserId === offlineUserId) continue;
      const viewerWs = client as AliveWebSocket;
      if (viewerWs.cachedProfile?.id !== viewerUserId) continue;
      if (socialService.isBlockedEitherWay(viewerUserId, offlineUserId)) continue;
      if (
        socketImplicitPresenceMode.has(client) &&
        !socialService.canViewPresence(viewerUserId, offlineUserId)
      ) {
        continue;
      }
      send(client, { type: 'PRESENCE_OFFLINE', userId: offlineUserId }, { droppable: true });
    }
  }

  function clearPendingProbesForPeers(peerIds: Iterable<string>): void {
    const peerSet = new Set(peerIds);
    for (const [key, entry] of [...pendingPingProbes.entries()]) {
      if (peerSet.has(entry.requesterId) || peerSet.has(entry.hostPeerId)) {
        deletePendingProbe(key);
      }
    }
  }

  function getRealOnlineCount(): number {
    return onlineKeyRefCounts.size + anonymousOnlineCount;
  }

  function clearRoomListBroadcastTimer(): void {
    if (roomListBroadcastTimer) {
      clearTimeout(roomListBroadcastTimer);
      roomListBroadcastTimer = null;
    }
  }

  function broadcastRoomList(): void {
    clearRoomListBroadcastTimer();
    if (lobbySubscribers.size === 0) {
      return;
    }
    const activePeerIds = new Set(peerSockets.keys());
    const publicRooms = registry.getPublicRooms(activePeerIds);
    const payload = JSON.stringify({
      type: 'room_list',
      rooms: publicRooms,
      onlineCount: getRealOnlineCount()
    } satisfies ServerSignalMessage);

    for (const client of lobbySubscribers) {
      if (client.readyState === WebSocket.OPEN) {
        sendRaw(client, payload, { droppable: true });
      } else if (
        client.readyState === WebSocket.CLOSING ||
        client.readyState === WebSocket.CLOSED
      ) {
        lobbySubscribers.delete(client);
      }
    }
  }

  function scheduleRoomListBroadcast(): void {
    if (serverClosed || isShuttingDown) return;
    if (roomListBroadcastDebounceMs === 0) {
      broadcastRoomList();
      return;
    }
    if (roomListBroadcastTimer) return;
    roomListBroadcastTimer = setTimeout(() => {
      roomListBroadcastTimer = null;
      if (serverClosed || isShuttingDown) return;
      broadcastRoomList();
    }, roomListBroadcastDebounceMs);
  }

  function maybeAbortRankedRoomMatch(room: {
    roomType: RoomCategory;
    activeMatchToken?: string | null;
    activeMatchParticipantUserIds?: Set<string>;
    hostUserId?: string;
    hostAccessToken?: string;
    stadiumId: string;
  }): Promise<unknown> | null {
    if (room.roomType === 'ranked' && room.activeMatchToken && room.hostUserId) {
      const tokenToAbort = room.activeMatchToken;
      const hostUserId = room.hostUserId;
      const stadiumId = room.stadiumId;
      const accessToken = room.hostAccessToken;
      room.activeMatchToken = null;
      room.activeMatchParticipantUserIds?.clear();

      const executeAbortWithRetry = async (): Promise<void> => {
        const totalAttempts = 1 + rankedAbortMaxRetries;
        for (let attempt = 1; attempt <= totalAttempts; attempt++) {
          let lastError = 'Unknown error';
          try {
            const res = await authService.abortRankedMatch({
              matchToken: tokenToAbort,
              hostUserId,
              stadiumId,
              accessToken
            });
            if (res?.success) {
              return;
            }
            lastError = res?.error || 'abortRankedMatch returned unsuccessful result';
          } catch (err: any) {
            lastError = err?.message || String(err);
          }

          const isFinalAttempt = attempt >= totalAttempts || serverClosed || isShuttingDown;
          console.error('[SignalingServer] Failed to abort ranked match:', {
            hostUserId,
            stadiumId,
            attempt,
            maxAttempts: totalAttempts,
            finalFailure: isFinalAttempt,
            error: lastError
          });

          if (isFinalAttempt) {
            return;
          }

          const delayMs = Math.min(
            rankedAbortRetryMaxDelayMs,
            rankedAbortRetryBaseDelayMs * Math.pow(2, attempt - 1)
          );
          const shouldContinue = await new Promise<boolean>((resolve) => {
            if (serverClosed || isShuttingDown) {
              resolve(false);
              return;
            }
            const waitEntry = {
              timer: undefined as unknown as NodeJS.Timeout,
              cancel: () => resolve(false)
            };
            waitEntry.timer = setTimeout(() => {
              rankedAbortRetryTimers.delete(waitEntry);
              resolve(!serverClosed && !isShuttingDown);
            }, delayMs);
            rankedAbortRetryTimers.add(waitEntry);
          });
          if (!shouldContinue) {
            return;
          }
        }
      };

      const abortPromise = executeAbortWithRetry()
        .catch((err) => {
          console.warn('[SignalingServer] Error aborting ranked match:', err);
        })
        .finally(() => {
          activeRankedAborts.delete(abortPromise);
        });
      activeRankedAborts.add(abortPromise);
      return abortPromise;
    }
    return null;
  }

  function handlePeerLeave(
    peerIdsToLeave: Iterable<string>,
    explicitRoomId?: string,
    opts?: { allowHostGrace?: boolean }
  ): boolean {
    let anyChanged = false;
    const processedRooms = new Set<string>();
    const allowHostGrace = Boolean(opts?.allowHostGrace);

    for (const pid of peerIdsToLeave) {
      const currentRoom = registry.getRoomOfPeer(pid);
      if (
        allowHostGrace &&
        currentRoom &&
        currentRoom.hostPeerId === pid &&
        !processedRooms.has(currentRoom.id)
      ) {
        const marked = registry.markHostDisconnected(pid, hostGraceMs);
        if (marked) {
          processedRooms.add(marked.room.id);
          anyChanged = true;
          clearHostGraceTimer(marked.room.id);
          const timer = setTimeout(() => {
            finalizeExpiredHostRoom(marked.room.id);
          }, marked.graceMs);
          hostGraceTimers.set(marked.room.id, timer);
          for (const guestId of marked.notify) {
            const targetSock = peerSockets.get(guestId);
            if (targetSock) {
              send(targetSock, {
                type: 'HOST_RECONNECTING',
                roomId: marked.room.id,
                graceMs: marked.graceMs
              });
            }
          }
          continue;
        }
      }

      const left = registry.leaveRoom(pid);
      if (left && !processedRooms.has(left.room.id)) {
        processedRooms.add(left.room.id);
        anyChanged = true;
        if (left.destroyed) {
          clearHostGraceTimer(left.room.id);
          maybeAbortRankedRoomMatch(left.room);
          notifyRoomDestroyed({ id: left.room.id, name: left.room.name, guests: left.notify });
        } else {
          for (const notifyPeerId of left.notify) {
            const targetSock = peerSockets.get(notifyPeerId);
            if (targetSock) {
              send(targetSock, { type: 'PEER_DISCONNECT', peerId: pid });
              send(targetSock, { type: 'PEER_LEFT', peerId: pid });
            }
          }
        }
      }
    }

    if (explicitRoomId && !processedRooms.has(explicitRoomId)) {
      const room = registry.getRoomById(explicitRoomId);
      if (room) {
        const pidSet = new Set(peerIdsToLeave);
        if (pidSet.has(room.hostPeerId)) {
          clearHostGraceTimer(explicitRoomId);
          const removed = registry.removeRoom(explicitRoomId);
          if (removed) {
            anyChanged = true;
            maybeAbortRankedRoomMatch(removed);
            notifyRoomDestroyed(removed);
          }
        }
      }
    }

    return anyChanged;
  }

  // Heartbeat bidireccional (15 s) + expiración de salas con Host desconectado
  const heartbeatInterval = setInterval(() => {
    let rttUpdated = false;
    const now = Date.now();

    const expiredRooms = registry.expireDisconnectedHostRooms(now);
    for (const removed of expiredRooms) {
      clearHostGraceTimer(removed.id);
      maybeAbortRankedRoomMatch(removed);
      notifyRoomDestroyed(removed);
      rttUpdated = true;
    }

    for (const client of wss.clients) {
      const ws = client as AliveWebSocket;
      if (!ws.isAlive || (ws.bufferedAmount ?? 0) >= hardBufferedAmountBytes) {
        untrackOnlineSocket(ws);
        lobbySubscribers.delete(ws);
        ws.terminate();
        continue;
      }
      ws.isAlive = false;
      ws.lastPingSentAt = now;
      try {
        ws.ping();
      } catch {
        untrackOnlineSocket(ws);
        lobbySubscribers.delete(ws);
        ws.terminate();
      }
      if (ws.peerId && ws.rttMs !== undefined) {
        const hostRoom = registry.getRoomOfPeer(ws.peerId);
        if (
          hostRoom &&
          hostRoom.hostPeerId === ws.peerId &&
          Math.abs(hostRoom.hostPingMs - ws.rttMs) >= hostRttBroadcastThresholdMs
        ) {
          registry.updateRoom(hostRoom.id, { hostPingMs: ws.rttMs });
          rttUpdated = true;
        }
      }
    }
    if (rttUpdated) {
      scheduleRoomListBroadcast();
    }
  }, heartbeatIntervalMs);

  wss.on('error', (err) => {
    console.error('[LegacyX-GO Signaling] WebSocketServer error:', err);
  });

  wss.on('close', () => {
    serverClosed = true;
    clearInterval(heartbeatInterval);
    clearRoomListBroadcastTimer();
    lobbySubscribers.clear();
    trackedOnlineKeyBySocket.clear();
    onlineKeyRefCounts.clear();
    anonymousOnlineCount = 0;
    activeClubChatEvictors.delete(evictClubChatMemberLocal);
    socketClubBinding.clear();
    presenceSubsBySocket.clear();
    presenceSubscribersByUserId.clear();
    socketImplicitPresenceMode.clear();
    for (const timer of hostGraceTimers.values()) {
      clearTimeout(timer);
    }
    hostGraceTimers.clear();
    cancelPendingAbortRetryWaits();
    for (const entry of pendingPingProbes.values()) {
      clearTimeout(entry.timer);
    }
    pendingPingProbes.clear();
    pendingProbeCountByPeer.clear();
  });

  wss.on('connection', (socket: WebSocket, req?: IncomingMessage) => {
    const ws = socket as AliveWebSocket;
    ws.isAlive = true;
    ws.rttMs = undefined;
    ws.detectedCountry = resolveCountryCode({ headers: req?.headers });
    ws.globalRegion = mapCountryToRegion(ws.detectedCountry);
    ws.cachedProfile = null;
    const initialPeerId = randomUUID().slice(0, 8);
    ws.peerId = initialPeerId;

    peerSockets.set(initialPeerId, socket);
    socketToPeerId.set(socket, initialPeerId);
    lobbySubscribers.add(socket);
    syncOnlineSocket(socket);

    ws.on('error', () => {
      socketIdentity.delete(socket);
      syncOnlineSocket(socket);
    });

    ws.on('pong', () => {
      ws.isAlive = true;
      if (ws.lastPingSentAt) {
        const measured = Math.max(1, Math.round(Date.now() - ws.lastPingSentAt));
        ws.rttMs =
          ws.rttMs !== undefined ? Math.round(ws.rttMs * 0.65 + measured * 0.35) : measured;
        if (ws.peerId) {
          const room = registry.getRoomOfPeer(ws.peerId);
          if (room && room.hostPeerId === ws.peerId) {
            registry.updateRoom(room.id, { hostPingMs: ws.rttMs });
          }
        }
      }
    });

    ws.on('message', async (raw: string | Buffer) => {
      try {
        ws.isAlive = true;
        let rawParsed: unknown;
        try {
          rawParsed = JSON.parse(raw.toString());
        } catch {
          send(socket, {
            type: 'ERROR',
            code: 'INVALID_JSON',
            message: 'Payload no es JSON válido'
          });
          return;
        }

        const msg = parseClientSignalMessage(rawParsed);
        const effectivePeerId = initialPeerId;
        if (!msg) {
          const unknownType =
            rawParsed && typeof rawParsed === 'object' && 'type' in rawParsed
              ? (rawParsed as { type?: unknown }).type
              : undefined;
          console.warn(`[SignalingServer] Mensaje desconocido de ${effectivePeerId}:`, unknownType);
          return;
        }

        const isActiveRoomHost = (room: { hostPeerId: string } | undefined | null): boolean =>
          Boolean(
            room &&
            room.hostPeerId === effectivePeerId &&
            peerSockets.get(room.hostPeerId) === socket
          );

        switch (msg.type) {
          case 'GET_ICE_CONFIG':
          case 'REQUEST_ICE_CONFIG': {
            const servers = await getMeteredIceServers();
            send(ws, { type: 'ice_config', iceServers: servers });
            break;
          }

          case 'HEARTBEAT':
          case 'PING': {
            ws.isAlive = true;
            send(ws, {
              type: 'pong',
              timestamp: msg.timestamp ?? msg.clientSentAt,
              clientSentAt: msg.clientSentAt ?? msg.timestamp,
              serverTime: Date.now(),
              onlineCount: getRealOnlineCount()
            });
            break;
          }

          case 'ROOM_PING_PROBE': {
            const roomId = String(msg.roomId || '');
            const clientSentAt =
              typeof msg.clientSentAt === 'number' ? msg.clientSentAt : undefined;
            const probeId = typeof msg.probeId === 'string' ? msg.probeId.slice(0, 128) : undefined;
            const targetRoom = registry.getRoomById(roomId);
            const hostWs = targetRoom ? peerSockets.get(targetRoom.hostPeerId) : undefined;

            const sendFallback = (
              requesterWs: AliveWebSocket,
              timedOut: boolean,
              hostRelayMs?: number
            ): void => {
              if (targetRoom?.isDedicated) {
                const measured =
                  requesterWs.rttMs !== undefined && Number.isFinite(requesterWs.rttMs)
                    ? Math.max(1, Math.round(requesterWs.rttMs))
                    : typeof hostRelayMs === 'number'
                      ? Math.max(1, Math.round(hostRelayMs))
                      : undefined;
                send(requesterWs, {
                  type: 'ROOM_PING_RESULT',
                  roomId,
                  clientSentAt,
                  probeId,
                  isDedicated: true,
                  ...(hostRelayMs !== undefined ? { hostRelayMs } : {}),
                  ...(measured !== undefined ? { pingMs: measured, ping: measured } : {}),
                  ...(timedOut ? { timedOut: true } : {})
                });
                return;
              }
              send(requesterWs, {
                type: 'ROOM_PING_RESULT',
                roomId,
                clientSentAt,
                probeId,
                ...(hostRelayMs !== undefined ? { hostRelayMs } : {}),
                ...(timedOut ? { timedOut: true } : {}),
                unreachable: true
              });
            };

            if (!targetRoom || !hostWs || hostWs.readyState !== WebSocket.OPEN) {
              sendFallback(ws, false);
              break;
            }

            const probeKey = `${roomId}:${effectivePeerId}:${probeId ?? ''}`;
            if (pendingPingProbes.has(probeKey)) {
              deletePendingProbe(probeKey);
            }

            const activeSocketProbes = pendingProbeCountByPeer.get(effectivePeerId) ?? 0;
            if (
              activeSocketProbes >= maxPendingProbesPerSocket ||
              pendingPingProbes.size >= maxPendingProbesGlobal
            ) {
              send(
                ws,
                {
                  type: 'ERROR',
                  code: 'PROBE_LIMIT_EXCEEDED',
                  message: 'Límite de sondas de ping activas alcanzado.'
                },
                { droppable: true }
              );
              break;
            }

            const serverForwardedAt = Date.now();
            const timer = setTimeout(() => {
              const entry = deletePendingProbe(probeKey);
              const requesterWs = peerSockets.get(effectivePeerId) as AliveWebSocket | undefined;
              if (!requesterWs || requesterWs.readyState !== WebSocket.OPEN) return;
              const elapsedRelayMs = Math.max(
                0,
                Date.now() - (entry?.serverForwardedAt ?? serverForwardedAt)
              );
              sendFallback(requesterWs, true, elapsedRelayMs);
            }, pingProbeTimeoutMs);

            pendingPingProbes.set(probeKey, {
              timer,
              requesterId: effectivePeerId,
              hostPeerId: targetRoom.hostPeerId,
              serverForwardedAt,
              clientSentAt,
              isDedicated: Boolean(targetRoom.isDedicated)
            });
            pendingProbeCountByPeer.set(effectivePeerId, activeSocketProbes + 1);

            send(hostWs, {
              type: 'PING_PROBE',
              roomId,
              requesterId: effectivePeerId,
              clientSentAt,
              probeId
            });
            break;
          }

          case 'PONG_PROBE': {
            const roomId = String(msg.roomId || '');
            const requesterId = String(msg.requesterId || '');
            const probeId = typeof msg.probeId === 'string' ? msg.probeId.slice(0, 128) : undefined;
            const targetRoom = registry.getRoomById(roomId);
            if (!targetRoom || !isActiveRoomHost(targetRoom)) {
              break;
            }

            const probeKey = `${roomId}:${requesterId}:${probeId ?? ''}`;
            const pending = deletePendingProbe(probeKey);

            const requesterWs = peerSockets.get(requesterId) as AliveWebSocket | undefined;
            if (!requesterWs || requesterWs.readyState !== WebSocket.OPEN) {
              break;
            }

            // Measure only server-side host relay latency; client measures full RTT on its own monotonic clock
            const hostRelayMs = pending ? Math.max(0, Date.now() - pending.serverForwardedAt) : 0;
            const isDedicated = pending ? pending.isDedicated : Boolean(targetRoom.isDedicated);
            const clientSentAt = pending
              ? pending.clientSentAt
              : typeof msg.clientSentAt === 'number'
                ? msg.clientSentAt
                : undefined;
            const dedicatedPingMs = isDedicated
              ? requesterWs.rttMs !== undefined && Number.isFinite(requesterWs.rttMs)
                ? Math.max(1, Math.round(requesterWs.rttMs))
                : Math.max(1, hostRelayMs)
              : undefined;

            send(requesterWs, {
              type: 'ROOM_PING_RESULT',
              roomId,
              probeId: msg.probeId,
              clientSentAt,
              hostRelayMs,
              ...(isDedicated && dedicatedPingMs !== undefined
                ? { pingMs: dedicatedPingMs, ping: dedicatedPingMs, isDedicated: true }
                : {})
            });
            break;
          }

          case 'REPORT_PING': {
            if (typeof msg.pingMs === 'number' && Number.isFinite(msg.pingMs)) {
              ws.rttMs = Math.max(1, Math.min(999, Math.round(msg.pingMs)));
              const room = registry.getRoomOfPeer(effectivePeerId);
              if (room && room.hostPeerId === effectivePeerId) {
                registry.updateRoom(room.id, { hostPingMs: ws.rttMs });
              }
            }
            break;
          }

          case 'PONG': {
            ws.isAlive = true;
            break;
          }

          case 'CREATE_ROOM':
          case 'ROOM_CREATE':
          case 'REGISTER_HOST': {
            const config = msg.roomConfig || msg.config || {};
            const cleanName = String(msg.name || config.name || `Room #${effectivePeerId}`).slice(
              0,
              50
            );
            const stadium = String(
              msg.stadiumId || msg.stadium || config.stadiumId || config.stadium || 'mediano'
            );
            const maxPlayers = Math.max(
              2,
              Math.min(MAX_ROOM_PLAYERS, Number(msg.maxPlayers ?? config.maxPlayers ?? 12))
            );
            const password = String(msg.password || config.password || '');
            const isPublic = msg.isPublic !== false && config.isPublic !== false;
            const isDedicated = Boolean(msg.isDedicated ?? config.isDedicated);
            const requestedRoomType: RoomCategory =
              (msg.roomType || config.roomType) === 'ranked' ? 'ranked' : 'casual';
            const accessToken = typeof msg.accessToken === 'string' ? msg.accessToken : undefined;

            const dedicatedSecret = String(process.env.DEDICATED_ROOM_SECRET || '').trim();
            const internalSecret = String(options?.internalDedicatedSecret || '').trim();
            const trustedDedicatedWorker =
              isDedicated &&
              (!process.env.RECAPTCHA_SECRET_KEY ||
                (dedicatedSecret || internalSecret
                  ? (Boolean(dedicatedSecret) && msg.dedicatedSecret === dedicatedSecret) ||
                    (Boolean(internalSecret) && msg.dedicatedSecret === internalSecret)
                  : process.env.NODE_ENV !== 'production'));

            if (!trustedDedicatedWorker) {
              const captchaToken =
                typeof msg.captchaToken === 'string'
                  ? msg.captchaToken
                  : typeof config.captchaToken === 'string'
                    ? config.captchaToken
                    : '';
              const remoteIp =
                (typeof req?.headers?.['x-forwarded-for'] === 'string'
                  ? req.headers['x-forwarded-for'].split(',')[0]?.trim()
                  : undefined) || req?.socket?.remoteAddress;
              const captchaRes = await verifyRecaptchaToken(captchaToken, remoteIp);
              if (!captchaRes.ok) {
                send(socket, {
                  type: 'ERROR',
                  code: captchaRes.code || 'CAPTCHA_INVALID',
                  message: captchaRes.error || 'Verificación reCAPTCHA requerida.'
                });
                return;
              }
            }

            let hostUserId: string | undefined;
            let verifiedHostAccessToken: string | undefined;
            if (requestedRoomType === 'ranked') {
              const sessionProfile = await authService.verifySession(accessToken);
              if (!sessionProfile || !canCreateRankedRoom(sessionProfile.role, false)) {
                send(socket, {
                  type: 'ERROR',
                  code: 'RANKED_ROLE_REQUIRED',
                  message:
                    'Solo cuentas con rol Representante o Superadmin pueden crear salas Clasificatorias (Ranked).'
                });
                return;
              }
              hostUserId = sessionProfile.id;
              verifiedHostAccessToken = accessToken;
              ws.cachedProfile = sessionProfile;
            } else if (accessToken && accessToken.trim()) {
              const sessionProfile = await authService.verifySession(accessToken.trim());
              if (sessionProfile?.id) {
                hostUserId = sessionProfile.id;
                verifiedHostAccessToken = accessToken.trim();
                ws.cachedProfile = sessionProfile;
              } else {
                hostUserId = getVerifiedSocketUserId(socket);
              }
            } else {
              hostUserId = getVerifiedSocketUserId(socket);
            }

            const countryCode = resolveCountryCode({
              explicitCountry: msg.countryCode || config.countryCode,
              timeZone: msg.timeZone || config.timeZone,
              headers: req?.headers
            });

            let passwordHash: string | null = null;
            if (password) {
              const rateCheck = checkPasswordRateLimit(socket);
              if (!rateCheck.ok) {
                send(socket, {
                  type: 'ERROR',
                  code: 'RATE_LIMITED',
                  retryAfterMs: rateCheck.retryAfterMs,
                  message: 'Demasiados intentos de contraseña. Intenta de nuevo en unos segundos.'
                });
                return;
              }
              try {
                passwordHash = await runPasswordOp(() => hashPasswordAsync(password));
              } catch (err) {
                if (err instanceof PasswordConcurrencyBusyError) {
                  send(socket, {
                    type: 'ERROR',
                    code: 'SERVER_BUSY',
                    message: err.message
                  });
                  return;
                }
                throw err;
              }
              if (
                socket.readyState !== WebSocket.OPEN ||
                peerSockets.get(effectivePeerId) !== socket
              ) {
                return;
              }
            }

            handlePeerLeave([effectivePeerId]);

            const room = registry.createRoom(effectivePeerId, {
              name: cleanName,
              stadiumId: stadium,
              maxPlayers,
              passwordHash,
              isPublic,
              isDedicated: trustedDedicatedWorker,
              roomType: requestedRoomType,
              countryCode,
              hostPingMs: ws.rttMs ?? 24,
              hostUserId,
              hostAccessToken: verifiedHostAccessToken,
              hostClientSessionId:
                typeof msg.clientSessionId === 'string' && msg.clientSessionId.trim()
                  ? msg.clientSessionId.trim()
                  : socketIdentity.get(socket)?.clientSessionId
            });

            updateSocketIdentity(socket, msg, hostUserId);
            lobbySubscribers.delete(socket);

            send(socket, {
              type: 'ROOM_CREATED',
              roomId: room.id,
              reclaimToken: room.reclaimToken,
              roomName: room.name,
              roomType: room.roomType,
              countryCode: room.countryCode,
              roomConfig: room,
              config: room
            });

            scheduleRoomListBroadcast();
            break;
          }

          case 'RECLAIM_ROOM': {
            const roomId = String(msg.roomId || '').trim();
            const reclaimToken =
              typeof msg.reclaimToken === 'string' ? msg.reclaimToken.trim() : undefined;
            const previousPeerId =
              typeof msg.previousPeerId === 'string' ? msg.previousPeerId.trim() : undefined;
            const hostClientSessionId =
              typeof msg.clientSessionId === 'string' && msg.clientSessionId.trim()
                ? msg.clientSessionId.trim()
                : socketIdentity.get(socket)?.clientSessionId;
            let verifiedUserId = getVerifiedSocketUserId(socket);
            const reclaimAccessToken =
              typeof msg.accessToken === 'string' ? msg.accessToken.trim() : '';
            if (!verifiedUserId && reclaimAccessToken) {
              const verified = await authService.verifySession(reclaimAccessToken);
              if (verified?.id) {
                verifiedUserId = verified.id;
                ws.cachedProfile = verified;
              }
            }

            const reclaimed = registry.reclaimRoom(roomId, effectivePeerId, {
              reclaimToken,
              previousHostPeerId: previousPeerId,
              hostUserId: verifiedUserId,
              hostClientSessionId
            });

            if (!reclaimed.ok) {
              send(socket, {
                type: 'ERROR',
                code: reclaimed.code,
                message: reclaimed.message
              });
              break;
            }

            clearHostGraceTimer(reclaimed.room.id);
            updateSocketIdentity(socket, msg, verifiedUserId);
            lobbySubscribers.delete(socket);

            send(socket, {
              type: 'ROOM_RECLAIMED',
              roomId: reclaimed.room.id,
              hostPeerId: effectivePeerId,
              reclaimToken: reclaimed.room.reclaimToken,
              guests: reclaimed.guests
            });

            for (const guestId of reclaimed.guests) {
              const guestSock = peerSockets.get(guestId);
              if (guestSock) {
                send(guestSock, {
                  type: 'HOST_RECONNECTED',
                  roomId: reclaimed.room.id,
                  hostPeerId: effectivePeerId
                });
              }
            }

            scheduleRoomListBroadcast();
            break;
          }

          case 'UPDATE_ROOM':
          case 'UPDATE_ROOM_COUNT': {
            const room =
              (msg.roomId ? registry.getRoomById(String(msg.roomId)) : undefined) ??
              registry.getRoomOfPeer(effectivePeerId);
            if (room && isActiveRoomHost(room)) {
              const cfg = msg.config || msg.roomConfig || msg;
              const rawPassword = cfg.password;
              const wantsNewPassword =
                cfg.isPrivate !== false &&
                typeof rawPassword === 'string' &&
                rawPassword.length > 0;
              let passwordHash: string | null | undefined;
              if (wantsNewPassword) {
                const rateCheck = checkPasswordRateLimit(socket);
                if (!rateCheck.ok) {
                  send(socket, {
                    type: 'ERROR',
                    code: 'RATE_LIMITED',
                    retryAfterMs: rateCheck.retryAfterMs,
                    message: 'Demasiados intentos de contraseña. Intenta de nuevo en unos segundos.'
                  });
                  break;
                }
                try {
                  passwordHash = await runPasswordOp(() => hashPasswordAsync(rawPassword));
                } catch (err) {
                  if (err instanceof PasswordConcurrencyBusyError) {
                    send(socket, {
                      type: 'ERROR',
                      code: 'SERVER_BUSY',
                      message: err.message
                    });
                    break;
                  }
                  throw err;
                }
                const refreshedRoom = registry.getRoomById(room.id);
                if (
                  socket.readyState !== WebSocket.OPEN ||
                  !refreshedRoom ||
                  !isActiveRoomHost(refreshedRoom)
                ) {
                  break;
                }
              } else if (rawPassword === '' || rawPassword === null) {
                passwordHash = null;
              }
              registry.updateRoom(room.id, {
                name: cfg.name,
                stadiumId: cfg.stadiumId ?? cfg.stadium,
                maxPlayers: cfg.maxPlayers,
                currentPlayers: msg.playerCount ?? cfg.playerCount ?? cfg.currentPlayers,
                passwordHash,
                isPrivate: cfg.isPrivate,
                hostPingMs: typeof msg.hostPingMs === 'number' ? msg.hostPingMs : ws.rttMs
              });
              scheduleRoomListBroadcast();
            }
            break;
          }

          case 'AUTH_LOGOUT': {
            const prevOnline = getRealOnlineCount();
            const prevUserId = getVerifiedSocketUserId(socket);
            const ownedActiveSocket = Boolean(
              prevUserId && activeUserSockets.get(prevUserId) === socket
            );
            ws.cachedProfile = null;
            ws.accessToken = undefined;
            socketClubBinding.delete(socket);
            clearPresenceSubscriptions(socket);
            updateSocketIdentity(
              socket,
              { clientSessionId: msg.clientSessionId },
              undefined,
              false,
              {
                clearUserId: true
              }
            );
            if (prevUserId && ownedActiveSocket && socialService.removePresence(prevUserId)) {
              broadcastPresenceOffline(prevUserId, socket);
            }
            const nextOnline = getRealOnlineCount();
            if (nextOnline !== prevOnline) {
              scheduleRoomListBroadcast();
            }
            break;
          }

          case 'AUTH_SESSION':
          case 'SET_USER_ID': {
            const accessToken = typeof msg.accessToken === 'string' ? msg.accessToken.trim() : '';
            const explicitSignOut =
              !accessToken && 'userId' in msg && (msg.userId === null || msg.userId === '');
            let verifiedUserId: string | undefined;

            if (accessToken) {
              const verified = await authService.verifySession(accessToken);
              if (verified?.id) {
                verifiedUserId = verified.id;
                ws.cachedProfile = verified;
                ws.accessToken = accessToken;
              } else {
                break;
              }
            } else if (explicitSignOut) {
              ws.cachedProfile = null;
              ws.accessToken = undefined;
              socketClubBinding.delete(socket);
              clearPresenceSubscriptions(socket);
            } else {
              break;
            }

            const prevOnline = getRealOnlineCount();
            updateSocketIdentity(socket, msg, verifiedUserId, Boolean(verifiedUserId), {
              clearUserId: explicitSignOut
            });
            const nextOnline = getRealOnlineCount();
            if (nextOnline !== prevOnline) {
              scheduleRoomListBroadcast();
            }
            break;
          }

          case 'GLOBAL_CHAT_JOIN': {
            const region = normalizeGlobalChatRegion(msg.region ?? ws.globalRegion);
            ws.globalRegion = region;
            if (globalChat.getHistory(region).length === 0) {
              const dbHistory = await authService.fetchGlobalChatHistory(region, 50);
              if (dbHistory.length > 0) {
                globalChat.seedHistory(region, dbHistory);
              }
            }
            send(socket, {
              type: 'GLOBAL_CHAT_HISTORY',
              region,
              messages: globalChat.getHistory(region)
            });
            break;
          }

          case 'GLOBAL_CHAT_SEND': {
            const region = normalizeGlobalChatRegion(msg.region ?? ws.globalRegion);
            ws.globalRegion = region;

            const rawText = String(msg.text ?? '');
            const muteCmdMatch = rawText
              .trim()
              .match(/^\/mute\s+([A-Za-z0-9_.-]+)(?:\s+(\d+))?(?:\s+(.+))?$/i);
            if (muteCmdMatch) {
              const accessToken = typeof msg.accessToken === 'string' ? msg.accessToken.trim() : '';
              const actor = accessToken
                ? await authService.verifySession(accessToken, { bypassCache: true })
                : null;
              if (!actor || (actor.role !== 'superadmin' && actor.role !== 'representante')) {
                ws.cachedProfile = null;
                send(socket, {
                  type: 'GLOBAL_CHAT_ERROR',
                  code: 'FORBIDDEN',
                  error: 'Solo Superadmin o Representante puede usar /mute en Chat Global.'
                });
                break;
              }
              ws.cachedProfile = actor;
              updateSocketIdentity(socket, msg, actor.id, false);

              const targetUsername = muteCmdMatch[1]!;
              const minutes = Math.max(
                1,
                Math.min(10080, muteCmdMatch[2] ? Number.parseInt(muteCmdMatch[2], 10) : 30)
              );
              const reason = muteCmdMatch[3] || '';
              const targetId =
                (await authService.resolveUserIdByUsername(targetUsername)) ??
                (() => {
                  for (const client of wss.clients) {
                    const cWs = client as AliveWebSocket;
                    if (
                      cWs.cachedProfile?.username?.toLowerCase() === targetUsername.toLowerCase()
                    ) {
                      return cWs.cachedProfile.id;
                    }
                  }
                  return null;
                })();

              if (!targetId) {
                send(socket, {
                  type: 'GLOBAL_CHAT_ERROR',
                  code: 'USER_NOT_FOUND',
                  error: `Usuario ${targetUsername} no encontrado.`
                });
                break;
              }

              const muteRes = await authService.muteUserGlobal({
                accessToken,
                targetUsername,
                minutes,
                reason
              });
              if (!muteRes.success) {
                const errLower = (muteRes.error || '').toLowerCase();
                const isForbidden =
                  errLower.includes('autenticado') ||
                  errLower.includes('superadmin') ||
                  errLower.includes('representante');
                if (isForbidden) {
                  ws.cachedProfile = null;
                }
                send(socket, {
                  type: 'GLOBAL_CHAT_ERROR',
                  code: errLower.includes('no encontrado')
                    ? 'USER_NOT_FOUND'
                    : isForbidden
                      ? 'FORBIDDEN'
                      : 'MUTE_FAILED',
                  error: muteRes.error || 'No se pudo aplicar el silencio en Chat Global.'
                });
                break;
              }

              const effectiveTargetId = muteRes.userId || targetId;
              authService.invalidateGlobalMuteCache(effectiveTargetId);
              if (targetId !== effectiveTargetId) {
                authService.invalidateGlobalMuteCache(targetId);
              }
              globalChat.muteUser(
                actor.role,
                effectiveTargetId,
                minutes * 60_000,
                reason,
                Date.now(),
                actor.id
              );
              const targetSock = activeUserSockets.get(effectiveTargetId);
              if (targetSock && targetSock.readyState === WebSocket.OPEN) {
                send(targetSock, {
                  type: 'GLOBAL_CHAT_MUTE_NOTICE',
                  minutes,
                  reason,
                  message: `Has sido silenciado en Chat Global por ${minutes} min${reason ? `: ${reason}` : '.'}`
                });
              }
              send(socket, {
                type: 'GLOBAL_CHAT_SYSTEM',
                region,
                message: `${targetUsername} silenciado por ${minutes} min.`
              });
              break;
            }

            let profile = ws.cachedProfile ?? null;
            if (typeof msg.accessToken === 'string' && msg.accessToken.length > 10) {
              const verified = await authService.verifySession(msg.accessToken);
              if (verified) {
                profile = verified;
                ws.cachedProfile = verified;
                updateSocketIdentity(socket, msg, verified.id, false);
              }
            }

            if (profile && !globalChat.getActiveMute(profile.id)) {
              const dbMute = await authService.checkGlobalMute(profile.id);
              if (dbMute.muted && dbMute.expiresAtMs) {
                globalChat.setMuteFromRecord(profile.id, dbMute.expiresAtMs, dbMute.reason);
              }
            }

            const senderInfo = profile
              ? {
                  userId: profile.id,
                  username: profile.username,
                  role: profile.role,
                  isGuest: false,
                  isVerified: profile.isVerified,
                  level: Math.max(1, Number(profile.level ?? msg.level ?? 1)),
                  prestige: Math.max(0, Number(profile.prestige ?? msg.prestige ?? 0)),
                  avatarUrl: profile.avatarUrl ?? null,
                  avatarPresetId: profile.avatarPresetId ?? 'preset_cyber_01',
                  frameId: profile.equippedFrameId ?? 'frame_default',
                  tagId: profile.equippedTagId ?? null
                }
              : {
                  userId: null,
                  username: String(msg.nickname || 'inv_Guest'),
                  isGuest: true,
                  isVerified: false,
                  level: 1,
                  prestige: 0
                };

            const publishRes = globalChat.validateAndPublish(senderInfo, region, rawText);
            if (!publishRes.ok) {
              send(socket, {
                type: 'GLOBAL_CHAT_ERROR',
                code: publishRes.code,
                error: publishRes.error,
                retryAfterMs: publishRes.retryAfterMs
              });
              break;
            }

            void authService.persistGlobalChatMessage(
              publishRes.message,
              typeof msg.accessToken === 'string' ? msg.accessToken : undefined
            );
            for (const client of wss.clients) {
              const cWs = client as AliveWebSocket;
              if (cWs.readyState === WebSocket.OPEN && (cWs.globalRegion ?? 'canal_1') === region) {
                send(
                  cWs,
                  {
                    type: 'GLOBAL_CHAT_MSG',
                    region,
                    message: publishRes.message
                  },
                  { droppable: true }
                );
              }
            }
            break;
          }

          case 'GLOBAL_CHAT_MUTE': {
            const accessToken = typeof msg.accessToken === 'string' ? msg.accessToken.trim() : '';
            const actor = accessToken
              ? await authService.verifySession(accessToken, { bypassCache: true })
              : null;
            if (!actor || (actor.role !== 'superadmin' && actor.role !== 'representante')) {
              ws.cachedProfile = null;
              send(socket, {
                type: 'GLOBAL_CHAT_ERROR',
                code: 'FORBIDDEN',
                error: 'Solo Superadmin o Representante puede silenciar en Chat Global.'
              });
              break;
            }
            ws.cachedProfile = actor;
            updateSocketIdentity(socket, msg, actor.id, false);

            const minutes = Math.max(1, Math.min(10080, Number(msg.minutes || 30)));
            const reason = typeof msg.reason === 'string' ? msg.reason.trim() : '';
            const targetUsername =
              typeof msg.targetUsername === 'string' ? msg.targetUsername.trim() : '';
            const targetUserId =
              typeof msg.targetUserId === 'string' && msg.targetUserId.trim()
                ? msg.targetUserId.trim()
                : targetUsername
                  ? await authService.resolveUserIdByUsername(targetUsername)
                  : null;

            if (!targetUserId) {
              send(socket, {
                type: 'GLOBAL_CHAT_ERROR',
                code: 'USER_NOT_FOUND',
                error: 'Usuario objetivo no encontrado.'
              });
              break;
            }

            let effectiveTargetId = targetUserId;
            if (targetUsername) {
              const muteRes = await authService.muteUserGlobal({
                accessToken,
                targetUsername,
                minutes,
                reason
              });
              if (!muteRes.success) {
                const errLower = (muteRes.error || '').toLowerCase();
                const isForbidden =
                  errLower.includes('autenticado') ||
                  errLower.includes('superadmin') ||
                  errLower.includes('representante');
                if (isForbidden) {
                  ws.cachedProfile = null;
                }
                send(socket, {
                  type: 'GLOBAL_CHAT_ERROR',
                  code: errLower.includes('no encontrado')
                    ? 'USER_NOT_FOUND'
                    : isForbidden
                      ? 'FORBIDDEN'
                      : 'MUTE_FAILED',
                  error: muteRes.error || 'No se pudo aplicar el silencio en Chat Global.'
                });
                break;
              }
              if (muteRes.userId) {
                effectiveTargetId = muteRes.userId;
              }
            }

            authService.invalidateGlobalMuteCache(effectiveTargetId);
            if (targetUserId !== effectiveTargetId) {
              authService.invalidateGlobalMuteCache(targetUserId);
            }
            globalChat.muteUser(
              actor.role,
              effectiveTargetId,
              minutes * 60_000,
              reason,
              Date.now(),
              actor.id
            );
            const targetSock = activeUserSockets.get(effectiveTargetId);
            if (targetSock && targetSock.readyState === WebSocket.OPEN) {
              send(targetSock, {
                type: 'GLOBAL_CHAT_MUTE_NOTICE',
                minutes,
                reason,
                message: `Has sido silenciado en Chat Global por ${minutes} min${reason ? `: ${reason}` : '.'}`
              });
            }
            send(socket, {
              type: 'GLOBAL_CHAT_MUTE_RESULT',
              success: true,
              targetUserId: effectiveTargetId,
              minutes
            });
            break;
          }

          case 'IDENTIFY':
          case 'ROOM_LIST':
          case 'LIST_ROOMS':
          case 'GET_ROOMS':
          case 'JOIN_LOBBY': {
            const prevOnline = getRealOnlineCount();
            const accessToken = typeof msg.accessToken === 'string' ? msg.accessToken.trim() : '';
            let verifiedUserId: string | undefined;
            if (accessToken) {
              const verified = await authService.verifySession(accessToken);
              if (verified?.id) {
                verifiedUserId = verified.id;
                ws.cachedProfile = verified;
                ws.accessToken = accessToken;
              }
            }
            const explicitSignOut =
              msg.type === 'IDENTIFY' &&
              !accessToken &&
              'userId' in msg &&
              (msg.userId === null || msg.userId === '');
            if (explicitSignOut) {
              ws.cachedProfile = null;
              ws.accessToken = undefined;
              socketClubBinding.delete(socket);
              clearPresenceSubscriptions(socket);
            }
            updateSocketIdentity(socket, msg, verifiedUserId, false, {
              clearUserId: explicitSignOut
            });
            if (msg.type !== 'IDENTIFY') {
              lobbySubscribers.add(socket);
            }
            const nextOnline = getRealOnlineCount();
            const activePeerIds = new Set(peerSockets.keys());
            const publicRooms = registry.getPublicRooms(activePeerIds);
            send(socket, { type: 'room_list', rooms: publicRooms, onlineCount: nextOnline });
            if (nextOnline !== prevOnline) {
              scheduleRoomListBroadcast();
            }
            break;
          }

          case 'ROOM_JOIN':
          case 'JOIN_ROOM': {
            const roomId = String(msg.roomId || '');
            const password = msg.password ? String(msg.password) : undefined;
            const targetRoom = registry.getRoomById(roomId);

            if (!targetRoom) {
              send(socket, {
                type: 'ERROR',
                code: 'ROOM_NOT_FOUND',
                message: 'La sala solicitada no existe o ha cerrado.'
              });
              return;
            }

            let effectiveNickname = String(msg.nickname ?? 'Guest').trim();
            let joinerUserId: string | undefined;
            let joinerIsGuest = Boolean(msg.isGuest);
            let joinerIsVerified = false;

            if (typeof msg.accessToken === 'string' && msg.accessToken.trim().length > 0) {
              const verifiedProfile = await authService.verifySession(msg.accessToken);
              if (verifiedProfile && verifiedProfile.isVerified) {
                joinerUserId = verifiedProfile.id;
                joinerIsGuest = false;
                joinerIsVerified = true;
                effectiveNickname = verifiedProfile.username;
                ws.cachedProfile = verifiedProfile;
                ws.accessToken = msg.accessToken.trim();
              } else {
                ws.cachedProfile = null;
                ws.accessToken = undefined;
                joinerIsGuest = true;
              }
            } else if (targetRoom.roomType === 'ranked') {
              // Sin token válido en sala Clasificatoria -> bloquear ingreso
              joinerIsGuest = true;
              joinerIsVerified = false;
            } else if (msg.isGuest === true || isGuestNickname(effectiveNickname)) {
              joinerIsGuest = true;
              effectiveNickname = formatGuestNickname(effectiveNickname);
            }

            if (targetRoom.roomType === 'ranked') {
              const check = canJoinRankedRoom({
                isGuest: joinerIsGuest,
                isVerified: joinerIsVerified,
                nickname: effectiveNickname
              });
              if (!check.allowed) {
                send(socket, {
                  type: 'ERROR',
                  code: 'RANKED_ACCOUNT_REQUIRED',
                  message: check.error ?? RANKED_GUEST_REJECT_MESSAGE
                });
                return;
              }
            }

            const effectiveJoinerUserId = joinerUserId ?? getVerifiedSocketUserId(socket);
            const joinerAuth = {
              isGuest: joinerIsGuest,
              isVerified: joinerIsVerified,
              nickname: effectiveNickname,
              userId: effectiveJoinerUserId
            };
            const alreadyInTargetRoom = registry.getRoomOfPeer(effectivePeerId)?.id === roomId;
            let result;
            if (targetRoom.passwordHash && !alreadyInTargetRoom) {
              const rateCheck = checkPasswordRateLimit(socket);
              if (!rateCheck.ok) {
                send(socket, {
                  type: 'ERROR',
                  code: 'RATE_LIMITED',
                  retryAfterMs: rateCheck.retryAfterMs,
                  message: 'Demasiados intentos de contraseña. Intenta de nuevo en unos segundos.'
                });
                return;
              }
              try {
                result = await runPasswordOp(() =>
                  registry.joinRoomAsync(effectivePeerId, roomId, password, joinerAuth)
                );
              } catch (err) {
                if (err instanceof PasswordConcurrencyBusyError) {
                  send(socket, {
                    type: 'ERROR',
                    code: 'SERVER_BUSY',
                    message: err.message
                  });
                  return;
                }
                throw err;
              }
              if (
                socket.readyState !== WebSocket.OPEN ||
                peerSockets.get(effectivePeerId) !== socket
              ) {
                if (result.ok) {
                  registry.leaveRoom(effectivePeerId);
                }
                return;
              }
            } else {
              result = registry.joinRoom(effectivePeerId, roomId, undefined, joinerAuth);
            }

            if (!result.ok) {
              send(socket, {
                type: 'ERROR',
                code: result.code,
                message: result.message || `Error al unirse a la sala: ${result.code}`
              });
              return;
            }

            const room = result.room;
            updateSocketIdentity(socket, msg, joinerUserId);
            lobbySubscribers.delete(socket);

            send(socket, {
              type: 'ROOM_JOINED',
              roomId: room.id,
              hostId: room.hostPeerId,
              hostPeerId: room.hostPeerId,
              roomName: room.name,
              stadiumId: room.stadiumId,
              maxPlayers: room.maxPlayers,
              roomType: room.roomType,
              countryCode: room.countryCode
            });

            const hostSocket = peerSockets.get(room.hostPeerId);
            if (hostSocket) {
              send(hostSocket, {
                type: 'PEER_JOINED',
                peerId: effectivePeerId,
                nickname: effectiveNickname,
                userId: joinerUserId,
                isGuest: joinerIsGuest
              });
            }

            scheduleRoomListBroadcast();
            break;
          }

          case 'RANKED_MATCH_START': {
            const room =
              registry.getRoomById(String(msg.roomId || '')) ??
              registry.getRoomOfPeer(effectivePeerId);
            if (!room || !isActiveRoomHost(room) || room.roomType !== 'ranked') {
              send(socket, {
                type: 'ERROR',
                code: 'RANKED_START_DENIED',
                message: 'La sala no está habilitada para emitir un MatchToken clasificatorio.'
              });
              return;
            }
            const accessToken =
              typeof msg.accessToken === 'string'
                ? msg.accessToken
                : peerSockets.get(room.hostPeerId) === socket
                  ? room.hostAccessToken
                  : undefined;
            const hostProfile = await authService.verifySession(accessToken);
            if (!hostProfile || !canCreateRankedRoom(hostProfile.role, false)) {
              send(socket, {
                type: 'ERROR',
                code: 'RANKED_HOST_INVALID',
                message: 'Sesión del Host no autorizada para iniciar partida Clasificatoria.'
              });
              return;
            }
            const verifiedParticipantSet = new Set<string>([hostProfile.id]);
            for (const guestPeerId of room.guests) {
              const verifiedGuestUserId = room.guestUserIds.get(guestPeerId);
              if (verifiedGuestUserId) {
                verifiedParticipantSet.add(verifiedGuestUserId);
              }
            }
            const participantIds = Array.from(verifiedParticipantSet);
            const matchToken = authService.issueMatchToken({
              roomId: room.id,
              hostUserId: hostProfile.id,
              stadiumId: String(msg.stadiumId || room.stadiumId || 'mediano'),
              participantUserIds: participantIds
            });
            room.hostUserId = hostProfile.id;
            room.verifiedUserIds.add(hostProfile.id);
            room.hostAccessToken = accessToken;
            room.activeMatchToken = matchToken;
            room.activeMatchParticipantUserIds = new Set(participantIds);

            send(socket, {
              type: 'RANKED_MATCH_TOKEN',
              roomId: room.id,
              matchToken
            });
            break;
          }

          case 'START_MATCH_TOKEN': {
            const room =
              registry.getRoomById(String(msg.roomId || '')) ??
              registry.getRoomOfPeer(effectivePeerId);
            if (!room || !isActiveRoomHost(room)) {
              send(socket, {
                type: 'ERROR',
                code: 'MATCH_TOKEN_DENIED',
                message: 'Solo el anfitrión de la sala puede iniciar un token de partida.'
              });
              break;
            }
            const accessToken =
              typeof msg.accessToken === 'string' && msg.accessToken.trim()
                ? msg.accessToken.trim()
                : peerSockets.get(room.hostPeerId) === socket
                  ? room.hostAccessToken
                  : undefined;
            const hostProfile = accessToken ? await authService.verifySession(accessToken) : null;
            if (!hostProfile || (room.hostUserId && room.hostUserId !== hostProfile.id)) {
              send(socket, {
                type: 'ERROR',
                code: 'MATCH_TOKEN_DENIED',
                message:
                  'Se requiere una sesión verificada de anfitrión para iniciar un token de partida.'
              });
              break;
            }

            const verifiedParticipantSet = new Set<string>([hostProfile.id]);
            for (const guestPeerId of room.guests) {
              const guestSock = peerSockets.get(guestPeerId);
              const guestUserId =
                getVerifiedSocketUserId(guestSock) ?? room.guestUserIds.get(guestPeerId);
              if (guestUserId) {
                verifiedParticipantSet.add(guestUserId);
              }
            }
            const participantIds = Array.from(verifiedParticipantSet);
            if (participantIds.length < 2) {
              send(socket, {
                type: 'ERROR',
                code: 'MATCH_TOKEN_DENIED',
                message:
                  'Se requieren al menos 2 jugadores autenticados en la sala para otorgar progresión.'
              });
              break;
            }

            ws.cachedProfile = hostProfile;
            ws.accessToken = accessToken;
            updateSocketIdentity(socket, msg, hostProfile.id, false);

            const matchToken = authService.issueMatchToken({
              roomId: room.id,
              hostUserId: hostProfile.id,
              stadiumId: String(msg.stadiumId || room.stadiumId || 'mediano'),
              participantUserIds: participantIds
            });
            room.hostUserId = hostProfile.id;
            room.hostAccessToken = accessToken;
            room.activeMatchToken = matchToken;
            room.activeMatchParticipantUserIds = new Set(participantIds);
            send(socket, {
              type: 'MATCH_TOKEN',
              roomId: room.id,
              mode: room.roomType,
              matchToken
            });
            break;
          }

          case 'REPORT_MATCH_PROGRESSION': {
            const room =
              registry.getRoomById(String(msg.roomId || '')) ??
              registry.getRoomOfPeer(effectivePeerId);
            if (!room || !isActiveRoomHost(room)) {
              send(socket, {
                type: 'MATCH_PROGRESSION_RESULT',
                success: false,
                error: 'Solo el anfitrión de la sala puede reportar progresión de partida.'
              });
              break;
            }
            if (msg.isPracticeMode === true) {
              send(socket, {
                type: 'MATCH_PROGRESSION_RESULT',
                success: false,
                error: 'El modo entrenamiento no otorga XP ni Créditos Legacy.'
              });
              break;
            }
            const accessToken =
              typeof msg.accessToken === 'string' && msg.accessToken.trim()
                ? msg.accessToken.trim()
                : room.hostAccessToken;
            const hostProfile = accessToken ? await authService.verifySession(accessToken) : null;
            if (!hostProfile || !room.hostUserId || hostProfile.id !== room.hostUserId) {
              send(socket, {
                type: 'MATCH_PROGRESSION_RESULT',
                success: false,
                error: 'Sesión del anfitrión no autorizada para reportar progresión de partida.'
              });
              break;
            }
            const matchToken = String(msg.matchToken || '');
            if (!matchToken || room.activeMatchToken !== matchToken) {
              send(socket, {
                type: 'MATCH_PROGRESSION_RESULT',
                success: false,
                error: 'MatchToken no corresponde a la partida activa.'
              });
              break;
            }
            const durationSeconds = Number(msg.durationSeconds ?? 0);
            const participants = Array.isArray(msg.participants) ? msg.participants : [];
            const progRes = await authService.grantMatchProgression({
              matchToken,
              roomId: room.id,
              hostUserId: hostProfile.id,
              mode: room.roomType === 'ranked' ? 'ranked' : 'casual',
              durationSeconds,
              participants
            });
            if (room.activeMatchToken === matchToken) {
              room.activeMatchToken = null;
              room.activeMatchParticipantUserIds.clear();
            }
            send(socket, {
              type: 'MATCH_PROGRESSION_RESULT',
              roomId: room.id,
              ...progRes
            });
            if (progRes.success) {
              for (const guestPeerId of room.guests) {
                const guestSock = peerSockets.get(guestPeerId);
                if (guestSock && guestSock !== socket) {
                  send(guestSock, {
                    type: 'MATCH_PROGRESSION_RESULT',
                    roomId: room.id,
                    ...progRes
                  });
                }
              }
            }
            break;
          }

          case 'RANKED_MATCH_REPORT': {
            const room =
              registry.getRoomById(String(msg.roomId || '')) ??
              registry.getRoomOfPeer(effectivePeerId);
            if (!room || room.roomType !== 'ranked' || !isActiveRoomHost(room)) {
              send(socket, {
                type: 'RANKED_MATCH_RESULT',
                roomId: String(msg.roomId || room?.id || ''),
                success: false,
                error: 'La sala no es Clasificatoria o no pertenece al anfitrión autorizado.'
              });
              return;
            }
            const accessToken =
              typeof msg.accessToken === 'string'
                ? msg.accessToken
                : peerSockets.get(room.hostPeerId) === socket
                  ? room.hostAccessToken
                  : undefined;
            const hostProfile = await authService.verifySession(accessToken);
            if (!hostProfile || !canCreateRankedRoom(hostProfile.role, false)) {
              send(socket, {
                type: 'RANKED_MATCH_RESULT',
                roomId: String(msg.roomId || room.id || ''),
                success: false,
                error: 'No autorizado para reportar partida Clasificatoria.'
              });
              return;
            }

            const reportPayload = {
              matchToken: String(msg.matchToken || ''),
              hostUserId: hostProfile.id,
              stadiumId: String(msg.stadiumId || room.stadiumId || 'mediano'),
              durationSeconds:
                typeof msg.durationSeconds === 'number' ? msg.durationSeconds : Number.NaN,
              redScore: typeof msg.redScore === 'number' ? msg.redScore : Number.NaN,
              blueScore: typeof msg.blueScore === 'number' ? msg.blueScore : Number.NaN,
              winner:
                msg.winner === 'red' || msg.winner === 'blue' || msg.winner === 'draw'
                  ? msg.winner
                  : String(msg.winner || ''),
              status:
                msg.status === 'ABORTED'
                  ? ('ABORTED' as const)
                  : msg.status === undefined || msg.status === 'COMPLETED'
                    ? ('COMPLETED' as const)
                    : (msg.status as 'COMPLETED' | 'ABORTED'),
              participants: Array.isArray(msg.participants) ? msg.participants : [],
              allowedParticipantUserIds: Array.from(room.activeMatchParticipantUserIds),
              accessToken
            };

            const validation = validateRankedMatchReport(reportPayload, {
              expectedMatchToken: room.activeMatchToken ?? null
            });
            if (!validation.valid) {
              send(socket, {
                type: 'RANKED_MATCH_RESULT',
                roomId: String(msg.roomId || room.id || ''),
                success: false,
                error: validation.error || 'Reporte clasificatorio inválido.'
              });
              return;
            }

            if (reportPayload.status === 'COMPLETED') {
              const allowedRoomParticipants = room.activeMatchParticipantUserIds;
              const hasUnauthorizedParticipant = reportPayload.participants.some((p) => {
                const uid = typeof p?.userId === 'string' ? p.userId.trim() : '';
                return !uid || !allowedRoomParticipants.has(uid);
              });
              if (hasUnauthorizedParticipant) {
                send(socket, {
                  type: 'RANKED_MATCH_RESULT',
                  roomId: String(msg.roomId || room.id || ''),
                  success: false,
                  error:
                    'El reporte contiene participantes que no pertenecen a esta sala clasificatoria.'
                });
                return;
              }
            }

            const reportRes = await authService.reportRankedMatch({
              ...reportPayload,
              winner: reportPayload.winner as 'red' | 'blue' | 'draw'
            });

            let progressionRes: {
              success: boolean;
              players?: MatchProgressionPlayerResult[];
            } | null = null;
            if (
              reportRes.success &&
              reportPayload.status === 'COMPLETED' &&
              reportPayload.durationSeconds >= 60 &&
              reportPayload.participants.length >= 2
            ) {
              const progParticipants = reportPayload.participants
                .filter((p) => Boolean(p.userId))
                .map((p) => ({
                  playerId: String(p.userId),
                  won: reportPayload.winner !== 'draw' && p.team === reportPayload.winner,
                  draw: reportPayload.winner === 'draw',
                  goals: Math.max(0, Math.floor(p.goals || 0)),
                  assists: Math.max(0, Math.floor(p.assists || 0)),
                  saves: Math.max(0, Math.floor(p.saves || 0)),
                  isMvp: Boolean(p.isMvp)
                }));
              if (progParticipants.length >= 2) {
                progressionRes = await authService.grantMatchProgression({
                  matchToken: reportPayload.matchToken,
                  roomId: room.id,
                  hostUserId: hostProfile.id,
                  mode: 'ranked',
                  durationSeconds: reportPayload.durationSeconds,
                  participants: progParticipants
                });
              }
            }

            if (room.activeMatchToken === msg.matchToken) {
              room.activeMatchToken = null;
              room.activeMatchParticipantUserIds.clear();
            }

            send(socket, {
              type: 'RANKED_MATCH_RESULT',
              roomId: String(msg.roomId || room.id || ''),
              success: reportRes.success,
              status: reportRes.status,
              error: reportRes.error
            });

            if (progressionRes?.success) {
              send(socket, {
                type: 'MATCH_PROGRESSION_RESULT',
                roomId: room.id,
                ...progressionRes
              });
            }

            if (reportRes.success) {
              for (const peerId of room.guests) {
                const peerSock = peerSockets.get(peerId);
                if (peerSock && peerSock !== socket) {
                  send(peerSock, {
                    type: 'RANKED_MATCH_RESULT',
                    roomId: String(msg.roomId || room.id || ''),
                    success: true,
                    status: reportRes.status
                  });
                  if (progressionRes?.success) {
                    send(peerSock, {
                      type: 'MATCH_PROGRESSION_RESULT',
                      roomId: room.id,
                      ...progressionRes
                    });
                  }
                }
              }
            }
            break;
          }

          case 'ROOM_LEAVE':
          case 'LEAVE_ROOM':
          case 'CLOSE_ROOM': {
            handlePeerLeave([effectivePeerId], msg.roomId ? String(msg.roomId) : undefined, {
              allowHostGrace: false
            });
            lobbySubscribers.add(socket);
            scheduleRoomListBroadcast();
            break;
          }

          case 'SIGNAL_OFFER':
          case 'OFFER':
          case 'SIGNAL_ANSWER':
          case 'ANSWER':
          case 'SIGNAL_ICE_CANDIDATE':
          case 'SIGNAL_ICE':
          case 'ICE_CANDIDATE': {
            const targetId = msg.targetId || msg.targetPeerId;
            const targetSocket = targetId ? peerSockets.get(targetId) : undefined;
            if (targetSocket) {
              const forwarded: ServerSignalMessage = {
                type: (msg.rawType as SignalType | LegacySignalType) || msg.type,
                fromId: effectivePeerId,
                senderPeerId: effectivePeerId,
                targetId,
                targetPeerId: targetId,
                data:
                  msg.data ||
                  (msg.sdp
                    ? { sdp: msg.sdp }
                    : msg.candidate
                      ? { candidate: msg.candidate }
                      : undefined),
                sdp: msg.sdp || msg.data?.sdp,
                candidate: msg.candidate || msg.data?.candidate
              };
              send(targetSocket, forwarded);
            } else {
              send(socket, {
                type: 'ERROR',
                code: 'PEER_NOT_FOUND',
                message: `El peer de destino ${targetId} no está disponible.`
              });
            }
            break;
          }

          case 'SIGNAL': {
            const targetId = msg.targetPeerId || msg.targetId;
            const targetSocket = targetId ? peerSockets.get(targetId) : undefined;
            if (targetId && targetSocket) {
              send(targetSocket, {
                type: 'SIGNAL',
                fromPeerId: effectivePeerId,
                senderPeerId: effectivePeerId,
                targetPeerId: targetId,
                data: msg.data
              });
            }
            break;
          }

          case 'RTC_PING_SIGNAL': {
            const roomId = typeof msg.roomId === 'string' ? msg.roomId : '';
            const probeId = typeof msg.probeId === 'string' ? msg.probeId : '';
            if (!roomId || !probeId || !msg.data) {
              break;
            }
            const targetRoom = registry.getRoomById(roomId);
            if (!targetRoom) {
              break;
            }
            const bannedSet = (targetRoom as { bannedPeerIds?: Set<string> }).bannedPeerIds;
            const isHostSender = isActiveRoomHost(targetRoom);
            if (!isHostSender && bannedSet?.has(effectivePeerId)) {
              break;
            }
            const targetPeerId = isHostSender
              ? typeof msg.targetPeerId === 'string'
                ? msg.targetPeerId
                : ''
              : targetRoom.hostPeerId;
            if (!targetPeerId || targetPeerId === effectivePeerId) {
              break;
            }
            const targetSocket = peerSockets.get(targetPeerId);
            if (targetSocket && targetSocket.readyState === WebSocket.OPEN) {
              send(targetSocket, {
                type: 'RTC_PING_SIGNAL',
                roomId,
                probeId,
                fromPeerId: isHostSender ? targetRoom.hostPeerId : effectivePeerId,
                targetPeerId,
                data: msg.data
              });
            }
            break;
          }

          case 'ROOM_MODERATION_ACTION': {
            const action = msg.action === 'ban' ? 'ban' : msg.action === 'kick' ? 'kick' : null;
            const targetPeerId =
              typeof msg.targetPeerId === 'string' ? msg.targetPeerId.trim() : '';
            const requestedRoomId = typeof msg.roomId === 'string' ? msg.roomId.trim() : '';
            const room =
              (requestedRoomId ? registry.getRoomById(requestedRoomId) : undefined) ??
              registry.getRoomOfPeer(effectivePeerId);

            if (!action || !targetPeerId || !room) {
              break;
            }
            const isHostSender = isActiveRoomHost(room);
            if (!isHostSender || targetPeerId === room.hostPeerId) {
              break;
            }

            const targetSocket = peerSockets.get(targetPeerId);
            const targetUserId =
              typeof msg.targetUserId === 'string' && msg.targetUserId.trim()
                ? msg.targetUserId.trim()
                : targetSocket
                  ? getVerifiedSocketUserId(targetSocket)
                  : undefined;

            if (action === 'ban') {
              registry.banPeerInRoom(room.id, targetPeerId, targetUserId);
            }

            const reason =
              typeof msg.reason === 'string' && msg.reason.trim()
                ? msg.reason.trim()
                : action === 'ban'
                  ? 'Has sido baneado de la sala por el anfitrión.'
                  : 'Has sido expulsado de la sala por el anfitrión.';

            if (targetSocket && targetSocket.readyState === WebSocket.OPEN) {
              send(targetSocket, {
                type: 'ROOM_MODERATION_NOTICE',
                kind: action === 'ban' ? 'banned' : 'kicked',
                roomId: room.id,
                roomName: room.name,
                reason
              });
            }

            const kickedUserId = room.guestUserIds.get(targetPeerId) ?? targetUserId;
            if (kickedUserId) {
              room.activeMatchParticipantUserIds.delete(kickedUserId);
            }
            const targetLeft = registry.leaveRoom(targetPeerId);
            if (!targetLeft && room.guests.has(targetPeerId)) {
              room.guests.delete(targetPeerId);
              room.guestUserIds.delete(targetPeerId);
              room.currentPlayers = room.guests.size + 1;
            }
            room.guestUserIds.delete(targetPeerId);
            if (targetSocket && targetSocket.readyState === WebSocket.OPEN) {
              lobbySubscribers.add(targetSocket);
            }
            scheduleRoomListBroadcast();
            break;
          }

          case 'VERIFY_SUPERADMIN_ROOM_ADMIN': {
            const requestedRoomId = String(msg.roomId || '').trim();
            const room =
              (requestedRoomId ? registry.getRoomById(requestedRoomId) : undefined) ??
              registry.getRoomOfPeer(effectivePeerId);
            const accessToken = typeof msg.accessToken === 'string' ? msg.accessToken : '';
            const requesterProfile = await authService.verifySession(accessToken);

            if (!requesterProfile || requesterProfile.role !== 'superadmin') {
              send(socket, {
                type: 'SUPERADMIN_ADMIN_RESULT',
                success: false,
                message: 'Comando /admin exclusivo para Superadmin autenticado.'
              });
              break;
            }

            if (!room) {
              send(socket, {
                type: 'SUPERADMIN_ADMIN_RESULT',
                success: false,
                message: 'Debes estar dentro de una sala para usar /admin.'
              });
              break;
            }

            const hostSock = peerSockets.get(room.hostPeerId);
            if (hostSock && hostSock.readyState === WebSocket.OPEN) {
              send(hostSock, {
                type: 'SUPERADMIN_ELEVATE_PEER',
                roomId: room.id,
                peerId: effectivePeerId,
                userId: requesterProfile.id,
                username: requesterProfile.username
              });
            }
            send(socket, {
              type: 'SUPERADMIN_ADMIN_RESULT',
              success: true,
              roomId: room.id,
              message: 'Permisos de administrador de sala activados.'
            });
            break;
          }

          case 'PRESENCE_UPDATE': {
            const auth = await resolveVerifiedPresenceProfile(socket, msg);
            if (!auth) break;
            const { profile: prof } = auth;
            const status =
              msg.status === 'in_room' || msg.status === 'training' ? msg.status : 'lobby';
            const roomId = typeof msg.roomId === 'string' ? msg.roomId : undefined;
            const registryRoom = roomId ? registry.getRoomById(roomId) : undefined;
            const isLocked =
              typeof msg.isLocked === 'boolean'
                ? msg.isLocked || Boolean(registryRoom?.isLocked)
                : registryRoom
                  ? Boolean(registryRoom.isLocked)
                  : undefined;
            const rec = socialService.updatePresence({
              userId: prof.id,
              username: prof.username || String(msg.username || 'Jugador'),
              status,
              roomId,
              roomName: typeof msg.roomName === 'string' ? msg.roomName : undefined,
              isLocked,
              isFull: typeof msg.isFull === 'boolean' ? msg.isFull : undefined
            });
            broadcastPresenceDelta(rec);
            break;
          }

          case 'PRESENCE_SUBSCRIBE':
          case 'PRESENCE_REQ': {
            const auth = await resolveVerifiedPresenceProfile(socket, msg);
            if (!auth || socket.readyState !== WebSocket.OPEN) break;
            const { profile: prof, accessToken } = auth;
            const hasExplicitUserIds = Array.isArray(msg.userIds);
            if (hasExplicitUserIds) {
              const requestedIds = sanitizePresenceUserIds(msg.userIds);
              setPresenceSubscriptions(socket, requestedIds, { implicit: false });
              const presences =
                requestedIds.length === 0
                  ? []
                  : socialService
                      .listOnlinePresences(requestedIds)
                      .filter(
                        (rec) =>
                          rec.userId !== prof.id &&
                          !socialService.isBlockedEitherWay(prof.id, rec.userId)
                      )
                      .map((rec) =>
                        socialService.sanitizePresenceForViewer(
                          rec,
                          isViewerAuthorizedForLockedRoom(prof.id, ws, rec)
                        )
                      );
              send(socket, {
                type: 'PRESENCE_SNAPSHOT',
                presences
              });
              break;
            }
            if (accessToken) {
              const socialState = await authService.fetchSocialState(accessToken);
              if (socket.readyState !== WebSocket.OPEN) break;
              if (socialState?.success) {
                socialService.setUserFriends(
                  prof.id,
                  (socialState.friends ?? []).map((f) => f.userId)
                );
                socialService.setUserBlocks(
                  prof.id,
                  (socialState.blockedUsers ?? []).map((b) => b.userId)
                );
              }
            }
            setPresenceSubscriptions(socket, socialService.getDefaultPresenceTargets(prof.id), {
              implicit: true
            });
            send(socket, {
              type: 'PRESENCE_SNAPSHOT',
              presences: []
            });
            break;
          }

          case 'CLUB_CHAT_JOIN': {
            const accessToken = typeof msg.accessToken === 'string' ? msg.accessToken : '';
            const prof = accessToken ? await authService.verifySession(accessToken) : null;
            if (!prof?.id) {
              ws.cachedProfile = null;
              ws.accessToken = undefined;
              socketClubBinding.delete(socket);
              break;
            }
            ws.cachedProfile = prof;
            ws.accessToken = accessToken;
            updateSocketIdentity(socket, msg, prof.id, false);
            const clubState = await authService.fetchMyClubState(accessToken);
            if (!clubState.success || !clubState.club?.id) {
              socketClubBinding.delete(socket);
              socialService.setUserClub(prof.id, null);
              break;
            }
            const clubId = String(clubState.club.id);
            const verifiedUserId = String(prof.id);
            const activeMemberIds = new Set<string>(
              Array.isArray(clubState.members)
                ? clubState.members
                    .map((m) =>
                      m?.userId !== undefined && m?.userId !== null ? String(m.userId) : ''
                    )
                    .filter(Boolean)
                : []
            );
            activeMemberIds.add(verifiedUserId);
            socialService.syncClubMembers(clubId, activeMemberIds);
            for (const [sock, binding] of socketClubBinding.entries()) {
              if (binding.clubId === clubId && !activeMemberIds.has(binding.userId)) {
                socketClubBinding.delete(sock);
              }
            }
            socketClubBinding.set(socket, { clubId, userId: verifiedUserId });
            if (socialService.getClubHistory(clubId).length === 0) {
              const rows = await authService.fetchClubMessages(accessToken, clubId);
              if (rows.length > 0) {
                const memMap = new Map(clubState.members.map((m) => [m.userId, m]));
                socialService.seedClubHistory(
                  clubId,
                  rows.map((r) => {
                    const m = memMap.get(r.sender_id);
                    return {
                      id: String(r.id),
                      clubId,
                      senderId: String(r.sender_id),
                      senderUsername: m?.username || 'Miembro',
                      senderRole: m?.role,
                      senderAvatarUrl: m?.avatarUrl ?? null,
                      senderAvatarPresetId: m?.avatarPresetId ?? 'preset_cyber_01',
                      senderFrameId: m?.equippedFrameId ?? 'frame_default',
                      senderTagId: m?.equippedTagId ?? null,
                      content: String(r.content || ''),
                      createdAt: Date.parse(r.created_at) || Date.now()
                    };
                  })
                );
              }
            }
            // Verify binding is still active after async history load (evicted members must not get history)
            const currentBinding = socketClubBinding.get(socket);
            if (
              !currentBinding ||
              currentBinding.clubId !== clubId ||
              currentBinding.userId !== verifiedUserId
            ) {
              break;
            }
            send(socket, {
              type: 'CLUB_CHAT_HISTORY',
              clubId,
              messages: socialService.getClubHistory(clubId)
            });
            break;
          }

          case 'CLUB_CHAT_SEND': {
            const accessToken = typeof msg.accessToken === 'string' ? msg.accessToken : '';
            if (!accessToken) {
              send(socket, { type: 'CLUB_CHAT_ERROR', error: 'Sesión requerida.' });
              break;
            }
            const prof = await authService.verifySession(accessToken);
            if (!prof) {
              ws.cachedProfile = null;
              ws.accessToken = undefined;
              socketClubBinding.delete(socket);
              send(socket, { type: 'CLUB_CHAT_ERROR', error: 'Sesión inválida o expirada.' });
              break;
            }
            ws.cachedProfile = prof;
            ws.accessToken = accessToken;
            updateSocketIdentity(socket, msg, prof.id, false);
            const membership = await authService.fetchUserClubMembership(prof.id, accessToken);
            if (!membership?.clubId) {
              socketClubBinding.delete(socket);
              socialService.setUserClub(prof.id, null);
              send(socket, { type: 'CLUB_CHAT_ERROR', error: 'No perteneces a ningún Club.' });
              break;
            }
            const clubId = String(membership.clubId);
            const verifiedUserId = String(prof.id);
            socialService.setUserClub(verifiedUserId, clubId);
            socketClubBinding.set(socket, { clubId, userId: verifiedUserId });
            const pub = socialService.publishClubMessage(
              clubId,
              {
                userId: prof.id,
                username: prof.username,
                role: membership.role ?? undefined,
                avatarUrl: prof.avatarUrl ?? null,
                avatarPresetId: prof.avatarPresetId ?? 'preset_cyber_01',
                frameId: prof.equippedFrameId ?? 'frame_default',
                tagId: prof.equippedTagId ?? null
              },
              String(msg.text || '')
            );
            if (!pub.ok) {
              send(socket, { type: 'CLUB_CHAT_ERROR', error: pub.error });
              break;
            }
            void authService.persistClubMessage(clubId, prof.id, pub.message.content, accessToken);
            const pkt = JSON.stringify({
              type: 'CLUB_CHAT_MSG',
              message: pub.message
            } satisfies ServerSignalMessage);
            for (const client of wss.clients) {
              const binding = socketClubBinding.get(client);
              if (!binding || binding.clubId !== clubId) continue;
              if (client.readyState === WebSocket.OPEN) {
                sendRaw(client, pkt, { droppable: true });
              }
            }
            break;
          }

          case 'DM_SEND': {
            const accessToken = typeof msg.accessToken === 'string' ? msg.accessToken : '';
            const prof = accessToken ? await authService.verifySession(accessToken) : null;
            const targetId = String(msg.receiverId || '').trim();
            const content = String(msg.text || '').trim();
            if (!prof || !targetId || !content) {
              if (!prof) {
                ws.cachedProfile = null;
                ws.accessToken = undefined;
                socketClubBinding.delete(socket);
              }
              send(socket, {
                type: 'DM_ERROR',
                error: 'Sesión o destinatario inválido para mensaje privado.'
              });
              break;
            }
            ws.cachedProfile = prof;
            updateSocketIdentity(socket, msg, prof.id, false);
            try {
              const rpcRes = await authService.sendDirectMessage(accessToken, targetId, content);
              if (!rpcRes?.success) {
                send(socket, {
                  type: 'DM_ERROR',
                  error: rpcRes?.error || 'No se pudo enviar el mensaje privado.'
                });
                break;
              }
              const dmMsg = {
                id: String(rpcRes.id || randomUUID()),
                senderId: prof.id,
                senderUsername: prof.username,
                receiverId: targetId,
                content,
                createdAt: Date.now()
              };
              send(socket, { type: 'DM_MSG', ownerUserId: prof.id, message: dmMsg });
              const targetSock = activeUserSockets.get(targetId);
              const targetBoundUserId = targetSock
                ? getVerifiedSocketUserId(targetSock)
                : undefined;
              if (
                targetSock &&
                targetSock.readyState === WebSocket.OPEN &&
                targetSock !== socket &&
                targetBoundUserId === targetId
              ) {
                send(targetSock, { type: 'DM_MSG', ownerUserId: targetId, message: dmMsg });
              }
            } catch (dmErr: any) {
              send(socket, {
                type: 'DM_ERROR',
                error:
                  dmErr?.message || 'El servidor de mensajería privada no pudo entregar el mensaje.'
              });
            }
            break;
          }

          case 'DM_HISTORY_REQ': {
            const accessToken = typeof msg.accessToken === 'string' ? msg.accessToken : '';
            const peerUserId = String(msg.peerUserId || '').trim();
            if (!accessToken || !peerUserId) break;
            const prof = await authService.verifySession(accessToken);
            if (!prof?.id) {
              ws.cachedProfile = null;
              send(socket, { type: 'DM_ERROR', error: 'Sesión inválida para historial privado.' });
              break;
            }
            ws.cachedProfile = prof;
            updateSocketIdentity(socket, msg, prof.id, false);
            const rows = await authService.fetchDirectMessages(accessToken, peerUserId);
            send(socket, {
              type: 'DM_HISTORY',
              ownerUserId: prof.id,
              peerUserId,
              messages: rows.map((r: any) => ({
                id: String(r.id),
                senderId: String(r.sender_id),
                senderUsername: r.senderUsername ? String(r.senderUsername) : undefined,
                receiverId: String(r.receiver_id),
                content: String(r.content || ''),
                createdAt: Date.parse(r.created_at) || Date.now()
              }))
            });
            break;
          }

          case 'DM_CONVERSATIONS_REQ': {
            const accessToken = typeof msg.accessToken === 'string' ? msg.accessToken : '';
            if (!accessToken) break;
            const prof = await authService.verifySession(accessToken);
            if (!prof?.id) {
              ws.cachedProfile = null;
              send(socket, {
                type: 'DM_ERROR',
                error: 'Sesión inválida para conversaciones privadas.'
              });
              break;
            }
            ws.cachedProfile = prof;
            updateSocketIdentity(socket, msg, prof.id, false);
            const conv = await authService.fetchDirectMessageConversations(accessToken);
            if (conv.success) {
              send(socket, {
                type: 'DM_CONVERSATIONS',
                ownerUserId: prof.id,
                threadsByPeerId: conv.threadsByPeerId,
                usernamesById: conv.usernamesById
              });
            }
            break;
          }

          default: {
            const exhaustiveCheck: never = msg;
            console.warn(
              `[SignalingServer] Mensaje desconocido de ${effectivePeerId}:`,
              exhaustiveCheck
            );
          }
        }
      } catch (err) {
        console.error('[SignalingServer] Error processing message:', err);
      }
    });

    ws.on('close', () => {
      const allSocketPeerIds = [initialPeerId];

      for (const pid of allSocketPeerIds) {
        if (peerSockets.get(pid) === socket) {
          peerSockets.delete(pid);
        }
      }
      const prevClosingUserId = getVerifiedSocketUserId(socket);
      clearPresenceSubscriptions(socket);
      if (prevClosingUserId && activeUserSockets.get(prevClosingUserId) === socket) {
        activeUserSockets.delete(prevClosingUserId);
        socialService.removePresence(prevClosingUserId);
        broadcastPresenceOffline(prevClosingUserId, socket);
      }
      socketToPeerId.delete(socket);
      socketIdentity.delete(socket);
      untrackOnlineSocket(socket);
      lobbySubscribers.delete(socket);
      socketClubBinding.delete(socket);
      clearPendingProbesForPeers(allSocketPeerIds);

      if (!isShuttingDown) {
        handlePeerLeave(allSocketPeerIds, undefined, { allowHostGrace: true });
        scheduleRoomListBroadcast();
      }
    });

    void getMeteredIceServers()
      .catch(() => createPublicStunFallback())
      .then((iceServers) => {
        if (socket.readyState !== WebSocket.OPEN) {
          return;
        }
        send(socket, {
          type: 'ice_config',
          iceServers,
          onlineCount: getRealOnlineCount()
        });
        send(socket, {
          type: 'WELCOME',
          peerId: initialPeerId,
          iceServers,
          detectedCountry: ws.detectedCountry,
          recaptchaSiteKey: getPublicRecaptchaSiteKey()
        });
        ws.lastPingSentAt = Date.now();
        try {
          ws.ping();
        } catch {
          // Ignore
        }
        send(socket, {
          type: 'room_list',
          rooms: registry.getPublicRooms(new Set(peerSockets.keys())),
          onlineCount: getRealOnlineCount()
        });
      });
  });

  async function drainForShutdown(): Promise<void> {
    isShuttingDown = true;
    clearRoomListBroadcastTimer();
    cancelPendingAbortRetryWaits();

    for (const timer of hostGraceTimers.values()) {
      clearTimeout(timer);
    }
    hostGraceTimers.clear();

    for (const entry of pendingPingProbes.values()) {
      clearTimeout(entry.timer);
    }
    pendingPingProbes.clear();
    pendingProbeCountByPeer.clear();

    for (const client of wss.clients) {
      if (client.readyState === WebSocket.OPEN) {
        send(client, {
          type: 'SERVER_SHUTDOWN',
          code: 'SERVER_SHUTDOWN',
          reason: 'server_shutdown',
          message: 'El servidor se está reiniciando. Por favor reconecta en unos segundos.'
        });
      }
    }

    const rooms = registry.getAllRooms();
    for (const room of rooms) {
      maybeAbortRankedRoomMatch(room);
      registry.deleteRoom(room.id);
    }

    if (activeRankedAborts.size > 0) {
      await Promise.allSettled([...activeRankedAborts]);
    }

    for (const client of wss.clients) {
      try {
        if (client.readyState === WebSocket.OPEN || client.readyState === WebSocket.CONNECTING) {
          client.close(1001, 'Server shutting down');
        }
      } catch {
        // Ignore close errors
      }
    }
  }

  return {
    registry,
    peerSockets,
    socketToPeerId,
    socketIdentity,
    lobbySubscribers,
    pendingPingProbes,
    broadcastRoomList,
    scheduleRoomListBroadcast,
    getRealOnlineCount,
    globalChat,
    socialService,
    presenceSubsBySocket,
    presenceSubscribersByUserId,
    evictClubChatMember: evictClubChatMemberLocal,
    drainForShutdown
  };
}

export const setupSignaling = setupSignalingServer;
