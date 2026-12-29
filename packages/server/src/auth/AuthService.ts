import { createHash, createHmac, randomBytes, randomInt, timingSafeEqual } from 'node:crypto';
import type { RankedParticipantStat } from '@legacyx/core';
import {
  fetchWithTimeout,
  getEmailHttpTimeoutMs,
  getUpstreamHttpTimeoutMs,
  isTimeoutError,
  readResponseTextSafe,
  safeParseJson
} from '../upstreamHttp.js';

export type UserRole = 'superadmin' | 'representante' | 'jugador';
export type LeaderboardCategory = 'elo' | 'goals' | 'assists' | 'saves';

const VALID_USER_ROLES: ReadonlySet<UserRole> = new Set(['superadmin', 'representante', 'jugador']);

export function isValidUserRole(role: unknown): role is UserRole {
  return typeof role === 'string' && VALID_USER_ROLES.has(role as UserRole);
}

export const RANKED_GUEST_REJECT_MESSAGE =
  'Esta sala es Clasificatoria. Debes iniciar sesión con una cuenta verificada para entrar.';

export const DEFAULT_SUPABASE_URL = 'https://jeopwutoxmaagxlebpsl.supabase.co';
export const DEFAULT_SUPABASE_PUBLISHABLE_KEY = 'sb_publishable_YLPCQO9kz0l9oFkuEPIXow_uRebEaEf';

export interface UserProfileRecord {
  id: string;
  username: string;
  displayName: string;
  email: string;
  role: UserRole;
  isVerified: boolean;
  nameChanged: boolean;
  elo: number;
  matchesPlayed: number;
  wins: number;
  losses: number;
  draws: number;
  goals: number;
  assists: number;
  saves: number;
  mvpCount: number;
  avatarUrl?: string | null;
  avatarPresetId?: string;
  avatarUpdatedAt?: string | null;
  xp?: number;
  level?: number;
  prestige?: number;
  coins?: number;
  equippedFrameId?: string;
  equippedTagId?: string | null;
  equippedTurboId?: string;
  equippedMagnusId?: string;
  equippedExplosionId?: string;
  equippedBallId?: string;
  equippedPitchId?: string;
  allowDmFrom?: 'all' | 'friends' | 'none';
  localKit?: Record<string, unknown> | null;
  visitorKit?: Record<string, unknown> | null;
}

export interface PlayerCardRecord {
  found: boolean;
  id: string;
  username: string;
  displayName: string;
  role: UserRole;
  isVerified: boolean;
  avatarUrl: string | null;
  avatarPresetId: string;
  xp: number;
  level: number;
  prestige: number;
  equippedFrameId: string;
  equippedTagId: string | null;
  allowDmFrom: 'all' | 'friends' | 'none';
  club: null;
  elo: number;
  matchesPlayed: number;
  wins: number;
  losses: number;
  draws: number;
  goals: number;
  assists: number;
  saves: number;
  mvpCount: number;
  achievements: string[];
  createdAt?: string | null;
}

export interface MatchProgressionParticipant {
  playerId: string;
  won: boolean;
  draw: boolean;
  goals: number;
  assists: number;
  saves: number;
  isMvp: boolean;
}

export interface RankedMatchReportInput {
  matchToken: string;
  hostUserId?: string;
  stadiumId?: string;
  durationSeconds: number;
  redScore: number;
  blueScore: number;
  winner: 'red' | 'blue' | 'draw' | string;
  status?: 'COMPLETED' | 'ABORTED';
  participants: RankedParticipantStat[];
}

export interface RankedMatchValidationResult {
  valid: boolean;
  error?: string;
}

const MAX_RANKED_DURATION_SECONDS = 7200;
const MAX_RANKED_SCORE = 100;
const MAX_RANKED_SAVES = 300;
const MAX_RANKED_PARTICIPANTS = 30;
export const MATCH_TOKEN_MAX_AGE_MS = 3 * 60 * 60 * 1000;

let devFallbackMatchTokenSecret: string | null = null;

function resolveMatchTokenSecret(): string {
  const configured = (process.env.MATCH_TOKEN_SECRET || '').trim();
  if (configured) {
    return configured;
  }
  if (process.env.NODE_ENV === 'production') {
    throw new Error('MATCH_TOKEN_SECRET environment variable is required in production.');
  }
  if (!devFallbackMatchTokenSecret) {
    devFallbackMatchTokenSecret = randomBytes(32).toString('hex');
  }
  return devFallbackMatchTokenSecret;
}

export function validateRankedMatchReport(
  report: RankedMatchReportInput,
  options?: { expectedMatchToken?: string | null }
): RankedMatchValidationResult {
  if (!report || typeof report !== 'object') {
    return { valid: false, error: 'Reporte clasificatorio inválido.' };
  }
  if (typeof report.matchToken !== 'string' || !report.matchToken.trim()) {
    return { valid: false, error: 'MatchToken activo requerido.' };
  }
  if (options && 'expectedMatchToken' in options) {
    if (!options.expectedMatchToken || report.matchToken !== options.expectedMatchToken) {
      return { valid: false, error: 'MatchToken no corresponde a una partida clasificatoria activa.' };
    }
  }

  const status =
    report.status === 'ABORTED'
      ? 'ABORTED'
      : report.status === undefined || report.status === 'COMPLETED'
        ? 'COMPLETED'
        : null;
  if (!status) {
    return { valid: false, error: 'Estado de partida clasificatoria inválido.' };
  }

  if (
    typeof report.durationSeconds !== 'number' ||
    !Number.isFinite(report.durationSeconds) ||
    report.durationSeconds < (status === 'ABORTED' ? 0 : 1) ||
    report.durationSeconds > MAX_RANKED_DURATION_SECONDS
  ) {
    return { valid: false, error: 'Duración de partida fuera de límites válidos.' };
  }

  if (
    typeof report.redScore !== 'number' ||
    !Number.isInteger(report.redScore) ||
    report.redScore < 0 ||
    report.redScore > MAX_RANKED_SCORE ||
    typeof report.blueScore !== 'number' ||
    !Number.isInteger(report.blueScore) ||
    report.blueScore < 0 ||
    report.blueScore > MAX_RANKED_SCORE
  ) {
    return { valid: false, error: 'Marcador de partida inválido o fuera de rango.' };
  }

  if (status === 'ABORTED') {
    return { valid: true };
  }

  const expectedWinner =
    report.redScore > report.blueScore
      ? 'red'
      : report.blueScore > report.redScore
        ? 'blue'
        : 'draw';
  if (report.winner !== expectedWinner) {
    return { valid: false, error: 'El ganador declarado no coincide con el marcador.' };
  }

  if (
    !Array.isArray(report.participants) ||
    report.participants.length < 2 ||
    report.participants.length > MAX_RANKED_PARTICIPANTS
  ) {
    return { valid: false, error: 'La partida clasificatoria requiere al menos un jugador por equipo.' };
  }

  const seenUsers = new Set<string>();
  let redCount = 0;
  let blueCount = 0;
  let mvpCount = 0;
  let redGoals = 0;
  let blueGoals = 0;
  let redAssists = 0;
  let blueAssists = 0;

  for (const p of report.participants) {
    if (!p || typeof p !== 'object') {
      return { valid: false, error: 'Datos de participante inválidos.' };
    }
    const uid = typeof p.userId === 'string' ? p.userId.trim() : '';
    if (!uid || seenUsers.has(uid)) {
      return { valid: false, error: 'Identificador de participante faltante o duplicado.' };
    }
    seenUsers.add(uid);

    if (p.team !== 'red' && p.team !== 'blue') {
      return { valid: false, error: 'Equipo de participante inválido en reporte clasificatorio.' };
    }

    if (
      typeof p.goals !== 'number' ||
      !Number.isInteger(p.goals) ||
      p.goals < 0 ||
      p.goals > MAX_RANKED_SCORE ||
      typeof p.assists !== 'number' ||
      !Number.isInteger(p.assists) ||
      p.assists < 0 ||
      p.assists > MAX_RANKED_SCORE ||
      typeof p.saves !== 'number' ||
      !Number.isInteger(p.saves) ||
      p.saves < 0 ||
      p.saves > MAX_RANKED_SAVES
    ) {
      return { valid: false, error: 'Estadísticas individuales negativas o fuera de rango.' };
    }

    if (p.elo !== undefined && (typeof p.elo !== 'number' || !Number.isFinite(p.elo) || p.elo < 0 || p.elo > 10000)) {
      return { valid: false, error: 'ELO de participante inválido.' };
    }

    if (p.isMvp) mvpCount++;
    if (p.team === 'red') {
      redCount++;
      redGoals += p.goals;
      redAssists += p.assists;
    } else {
      blueCount++;
      blueGoals += p.goals;
      blueAssists += p.assists;
    }
  }

  if (redCount < 1 || blueCount < 1) {
    return { valid: false, error: 'Deben existir participantes en ambos equipos (Rojo y Azul).' };
  }
  if (mvpCount > 1) {
    return { valid: false, error: 'Solo puede existir un MVP por partida.' };
  }
  if (redGoals > report.redScore || blueGoals > report.blueScore) {
    return { valid: false, error: 'La suma de goles individuales excede el marcador del equipo.' };
  }
  if (redAssists > report.redScore || blueAssists > report.blueScore) {
    return { valid: false, error: 'La suma de asistencias excede el marcador del equipo.' };
  }

  return { valid: true };
}

export interface LeaderboardEntry {
  position: number;
  player_id: string;
  username: string;
  metric_value: number;
  elo: number;
  avatar_url?: string | null;
  avatar_preset_id?: string;
  equipped_frame_id?: string;
  equipped_tag_id?: string | null;
  level?: number;
  prestige?: number;
}

export interface SignedMatchTokenPayload {
  roomId: string;
  hostUserId: string;
  stadiumId: string;
  participantUserIds: string[];
  issuedAt: number;
  nonce: string;
}

export function formatGuestNickname(rawName: string): string {
  const trimmed = String(rawName ?? '').trim();
  const withoutGuestPrefix = trimmed.replace(/^(inv_)+/i, '').trim();
  const sanitized = withoutGuestPrefix.replace(/[^a-zA-Z0-9_\-. ]/g, '').trim();
  const base = (sanitized || `Player${randomInt(100, 999)}`).slice(0, 16);
  return `inv_${base}`;
}

export function isGuestNickname(name?: string | null): boolean {
  if (!name) return true;
  return /^inv_/i.test(name.trim());
}

export function validateRegistrationUsername(username: string): { valid: boolean; error?: string } {
  const clean = String(username ?? '').trim();
  if (clean.length < 3 || clean.length > 15) {
    return { valid: false, error: 'El nombre de usuario debe tener entre 3 y 15 caracteres.' };
  }
  if (/^inv_/i.test(clean)) {
    return { valid: false, error: 'El prefijo inv_ está reservado exclusivamente para invitados.' };
  }
  if (!/^[a-zA-Z0-9_]+$/.test(clean)) {
    return { valid: false, error: 'Usa únicamente letras, números o guion bajo (_).' };
  }
  return { valid: true };
}

export function canCreateRankedRoom(role?: UserRole | string | null, isGuest: boolean = false): boolean {
  if (isGuest) return false;
  return role === 'representante' || role === 'superadmin';
}

export function canJoinRankedRoom(opts: {
  isGuest?: boolean;
  isVerified?: boolean;
  nickname?: string | null;
}): { allowed: boolean; error?: string } {
  if (opts.isGuest || !opts.isVerified || isGuestNickname(opts.nickname)) {
    return {
      allowed: false,
      error: RANKED_GUEST_REJECT_MESSAGE
    };
  }
  return { allowed: true };
}

export function calculateEloDelta(
  playerElo: number,
  opponentAvgElo: number,
  outcome: 'win' | 'loss' | 'draw',
  kFactor: number = 32
): number {
  const expected = 1 / (1 + Math.pow(10, (opponentAvgElo - playerElo) / 400));
  const actual = outcome === 'win' ? 1 : outcome === 'draw' ? 0.5 : 0;
  return Math.round(kFactor * (actual - expected));
}

export interface SupabaseHealthCheckResult {
  ok: boolean;
  cached: boolean;
  checkedAt: number;
  latencyMs: number;
  status?: number;
  error?: string;
}

const DEFAULT_SUPABASE_HEALTH_CACHE_TTL_MS = 20_000;
const MIN_SUPABASE_HEALTH_CACHE_TTL_MS = 15_000;
const MAX_SUPABASE_HEALTH_CACHE_TTL_MS = 30_000;
const DEFAULT_SUPABASE_HEALTH_TIMEOUT_MS = 2_000;
const DEFAULT_LEADERBOARD_CACHE_TTL_MS = 20_000;

interface CachedLeaderboardSlice {
  entries: Array<LeaderboardEntry & { season_id?: string; season_name?: string }>;
  seasonId: string;
  seasonName: string;
  expiresAt: number;
}

const SESSION_CACHE_MAX_ENTRIES = 2_000;
const SESSION_CACHE_TTL_MS = 45_000;
const CLUB_MEMBERSHIP_CACHE_MAX_ENTRIES = 2_000;
const CLUB_MEMBERSHIP_CACHE_TTL_MS = 30_000;
const MUTE_CACHE_MAX_ENTRIES = 2_000;
const MUTE_NEGATIVE_CACHE_TTL_MS = 20_000;

export interface UserClubMembership {
  clubId: string;
  role: string;
}

interface SessionCacheEntry {
  profile: UserProfileRecord;
  expiresAt: number;
}

interface ClubMembershipCacheEntry {
  membership: UserClubMembership | null;
  expiresAt: number;
}

interface MuteNegativeCacheEntry {
  expiresAt: number;
}

export class AuthService {
  private readonly supabaseUrl: string;
  private readonly apiKey: string;
  private readonly serviceRoleKey: string;
  private readonly tokenSecret: string;
  private readonly superadminIdentifiers: Set<string>;
  private readonly leaderboardCacheTtlMs: number;
  private readonly leaderboardCache = new Map<string, CachedLeaderboardSlice>();
  private readonly leaderboardInFlight = new Map<string, Promise<CachedLeaderboardSlice>>();
  private leaderboardCacheGeneration: number = 0;
  private cachedHealthResult: SupabaseHealthCheckResult | null = null;
  private cachedHealthExpiresAt: number = 0;
  private inFlightHealthCheck: Promise<SupabaseHealthCheckResult> | null = null;
  private readonly sessionCache = new Map<string, SessionCacheEntry>();
  private readonly inFlightSessionVerifications = new Map<string, Promise<UserProfileRecord | null>>();
  private readonly clubMembershipCache = new Map<string, ClubMembershipCacheEntry>();
  private readonly inFlightClubMembership = new Map<string, Promise<UserClubMembership | null>>();
  private readonly globalMuteNegativeCache = new Map<string, MuteNegativeCacheEntry>();

  constructor(options?: { leaderboardCacheTtlMs?: number }) {
    this.supabaseUrl = (process.env.SUPABASE_URL || DEFAULT_SUPABASE_URL).replace(/\/+$/, '');
    this.apiKey =
      process.env.SUPABASE_PUBLISHABLE_KEY ||
      process.env.SUPABASE_ANON_KEY ||
      DEFAULT_SUPABASE_PUBLISHABLE_KEY;
    this.serviceRoleKey = (process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim();
    this.tokenSecret = resolveMatchTokenSecret();
    this.superadminIdentifiers = new Set(
      (process.env.SUPERADMIN_IDENTIFIERS || '')
        .split(',')
        .map((s) => s.trim().toLowerCase())
        .filter(Boolean)
    );
    const envLeaderboardTtl = Number(process.env.LEADERBOARD_CACHE_TTL_MS);
    const rawLeaderboardTtl =
      options?.leaderboardCacheTtlMs !== undefined
        ? options.leaderboardCacheTtlMs
        : Number.isFinite(envLeaderboardTtl) && envLeaderboardTtl > 0
          ? envLeaderboardTtl
          : DEFAULT_LEADERBOARD_CACHE_TTL_MS;
    this.leaderboardCacheTtlMs = Math.max(0, Math.floor(rawLeaderboardTtl));
  }

  public clearLeaderboardCache(): void {
    this.leaderboardCacheGeneration += 1;
    this.leaderboardCache.clear();
    this.leaderboardInFlight.clear();
  }

  public resetHealthCheckCache(): void {
    this.cachedHealthResult = null;
    this.cachedHealthExpiresAt = 0;
    this.inFlightHealthCheck = null;
  }

  public clearCaches(): void {
    this.sessionCache.clear();
    this.inFlightSessionVerifications.clear();
    this.clubMembershipCache.clear();
    this.inFlightClubMembership.clear();
    this.globalMuteNegativeCache.clear();
    this.clearLeaderboardCache();
  }

  private hashAccessToken(accessToken: string): string {
    return createHash('sha256').update(accessToken).digest('hex');
  }

  private extractJwtClaims(accessToken: string): { expMs?: number; sub?: string } {
    const parts = accessToken.split('.');
    if (parts.length !== 3 || !parts[1]) return {};
    try {
      const payload = JSON.parse(Buffer.from(parts[1], 'base64url').toString('utf8')) as {
        exp?: unknown;
        sub?: unknown;
      };
      const expMs =
        typeof payload.exp === 'number' && Number.isFinite(payload.exp)
          ? payload.exp * 1000
          : undefined;
      const sub = typeof payload.sub === 'string' && payload.sub.trim() ? payload.sub.trim() : undefined;
      return { expMs, sub };
    } catch {
      return {};
    }
  }

  private setBoundedCacheEntry<K, V>(map: Map<K, V>, key: K, value: V, maxSize: number): void {
    if (map.has(key)) {
      map.delete(key);
    } else if (map.size >= maxSize) {
      const oldestKey = map.keys().next().value;
      if (oldestKey !== undefined) {
        map.delete(oldestKey);
      }
    }
    map.set(key, value);
  }

  private cacheVerifiedSession(accessToken: string, profile: UserProfileRecord): void {
    const cleanToken = String(accessToken ?? '').trim();
    if (!cleanToken || !profile || !profile.isVerified) return;
    const now = Date.now();
    const { expMs } = this.extractJwtClaims(cleanToken);
    if (expMs !== undefined && expMs <= now) {
      return;
    }
    const expiresAt = expMs !== undefined ? Math.min(now + SESSION_CACHE_TTL_MS, expMs) : now + SESSION_CACHE_TTL_MS;
    if (expiresAt <= now) return;
    const tokenKey = this.hashAccessToken(cleanToken);
    this.setBoundedCacheEntry(
      this.sessionCache,
      tokenKey,
      { profile: { ...profile }, expiresAt },
      SESSION_CACHE_MAX_ENTRIES
    );
  }

  private invalidateSessionCacheForToken(accessToken?: string | null): void {
    const cleanToken = String(accessToken ?? '').trim();
    if (!cleanToken) return;
    const tokenKey = this.hashAccessToken(cleanToken);
    const existing = this.sessionCache.get(tokenKey);
    this.sessionCache.delete(tokenKey);
    if (existing?.profile.id) {
      this.invalidateSessionCacheForUser(existing.profile.id);
    }
  }

  private invalidateSessionCacheForUser(userId?: string | null): void {
    const cleanId = String(userId ?? '').trim();
    if (!cleanId) return;
    for (const [key, entry] of this.sessionCache.entries()) {
      if (entry.profile.id === cleanId) {
        this.sessionCache.delete(key);
      }
    }
  }

  private invalidateSessionCacheForUsername(username?: string | null): void {
    const cleanLower = String(username ?? '').trim().toLowerCase();
    if (!cleanLower) return;
    for (const [key, entry] of this.sessionCache.entries()) {
      if (entry.profile.username.toLowerCase() === cleanLower) {
        this.sessionCache.delete(key);
      }
    }
  }

  private resolveCachedUserIdFromToken(accessToken?: string | null): string | null {
    const cleanToken = String(accessToken ?? '').trim();
    if (!cleanToken) return null;
    const cached = this.sessionCache.get(this.hashAccessToken(cleanToken));
    if (cached?.profile.id) return cached.profile.id;
    const { sub } = this.extractJwtClaims(cleanToken);
    return sub ?? null;
  }

  public invalidateClubMembershipCache(userId?: string | null): void {
    const cleanId = String(userId ?? '').trim();
    if (!cleanId) return;
    this.clubMembershipCache.delete(cleanId);
  }

  private invalidateClubMembershipForToken(accessToken?: string | null): void {
    const userId = this.resolveCachedUserIdFromToken(accessToken);
    if (userId) {
      this.clubMembershipCache.delete(userId);
    } else {
      this.clubMembershipCache.clear();
    }
  }

  public invalidateGlobalMuteCache(userId?: string | null): void {
    const cleanId = String(userId ?? '').trim();
    if (!cleanId) return;
    this.globalMuteNegativeCache.delete(cleanId);
  }

  public async checkSupabaseHealth(options?: {
    force?: boolean;
    timeoutMs?: number;
    cacheTtlMs?: number;
  }): Promise<SupabaseHealthCheckResult> {
    const now = Date.now();
    if (!options?.force && this.cachedHealthResult && now < this.cachedHealthExpiresAt) {
      return {
        ...this.cachedHealthResult,
        cached: true
      };
    }

    if (this.inFlightHealthCheck) {
      return this.inFlightHealthCheck;
    }

    const envTtl = Number(process.env.SUPABASE_HEALTH_CACHE_TTL_MS);
    const rawTtl =
      options?.cacheTtlMs !== undefined
        ? options.cacheTtlMs
        : Number.isFinite(envTtl) && envTtl > 0
          ? envTtl
          : DEFAULT_SUPABASE_HEALTH_CACHE_TTL_MS;
    const cacheTtlMs =
      options?.cacheTtlMs !== undefined
        ? Math.max(0, Math.floor(rawTtl))
        : Math.min(MAX_SUPABASE_HEALTH_CACHE_TTL_MS, Math.max(MIN_SUPABASE_HEALTH_CACHE_TTL_MS, Math.floor(rawTtl)));

    const envTimeout = Number(process.env.SUPABASE_HEALTH_TIMEOUT_MS);
    const timeoutMs = Math.max(
      100,
      Math.floor(
        options?.timeoutMs !== undefined
          ? options.timeoutMs
          : Number.isFinite(envTimeout) && envTimeout > 0
            ? envTimeout
            : DEFAULT_SUPABASE_HEALTH_TIMEOUT_MS
      )
    );

    const task = (async (): Promise<SupabaseHealthCheckResult> => {
      const startedAt = Date.now();
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), timeoutMs);
      try {
        const res = await fetch(`${this.supabaseUrl}/auth/v1/health`, {
          method: 'GET',
          headers: {
            apikey: this.apiKey,
            Accept: 'application/json'
          },
          signal: controller.signal
        });
        const checkedAt = Date.now();
        const result: SupabaseHealthCheckResult = res.ok
          ? {
              ok: true,
              cached: false,
              checkedAt,
              latencyMs: Math.max(0, checkedAt - startedAt),
              status: res.status
            }
          : {
              ok: false,
              cached: false,
              checkedAt,
              latencyMs: Math.max(0, checkedAt - startedAt),
              status: res.status,
              error: `Supabase health returned HTTP ${res.status}`
            };
        this.cachedHealthResult = result;
        this.cachedHealthExpiresAt = checkedAt + cacheTtlMs;
        return result;
      } catch (err: any) {
        const checkedAt = Date.now();
        const isAbort = err?.name === 'AbortError';
        const result: SupabaseHealthCheckResult = {
          ok: false,
          cached: false,
          checkedAt,
          latencyMs: Math.max(0, checkedAt - startedAt),
          error: isAbort ? `Supabase health check timed out after ${timeoutMs}ms` : (err?.message || 'Supabase unreachable')
        };
        this.cachedHealthResult = result;
        this.cachedHealthExpiresAt = checkedAt + cacheTtlMs;
        return result;
      } finally {
        clearTimeout(timer);
        this.inFlightHealthCheck = null;
      }
    })();

    this.inFlightHealthCheck = task;
    return task;
  }

  private buildHeaders(bearerToken?: string, useServiceRole: boolean = false): Record<string, string> {
    const cleanBearer = typeof bearerToken === 'string' ? bearerToken.trim() : undefined;
    const allowServiceFallback = bearerToken === undefined && useServiceRole && Boolean(this.serviceRoleKey);
    const key = useServiceRole && this.serviceRoleKey ? this.serviceRoleKey : this.apiKey;
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      apikey: key
    };
    if (cleanBearer) {
      headers.Authorization = `Bearer ${cleanBearer}`;
    } else if (allowServiceFallback) {
      headers.Authorization = `Bearer ${this.serviceRoleKey}`;
    }
    return headers;
  }

  private normalizeBearer(bearerToken?: string | null): string | undefined {
    const clean = typeof bearerToken === 'string' ? bearerToken.trim() : '';
    return clean || undefined;
  }

  private generateSixDigitCode(): string {
    return String(randomInt(100000, 1000000));
  }

  private async callRpc<T = any>(
    fnName: string,
    args: Record<string, unknown>,
    bearerToken?: string,
    useServiceRole: boolean = false
  ): Promise<T> {
    const res = await fetchWithTimeout(
      `${this.supabaseUrl}/rest/v1/rpc/${fnName}`,
      {
        method: 'POST',
        headers: this.buildHeaders(bearerToken, useServiceRole),
        body: JSON.stringify(args)
      },
      getUpstreamHttpTimeoutMs()
    );
    const parsedResult = await safeParseJson<any>(res);
    const parsed = parsedResult.ok ? parsedResult.data : null;
    if (!res.ok) {
      const msg =
        (parsed && typeof parsed === 'object'
          ? parsed.message || parsed.error_description || parsed.error
          : undefined) || `RPC ${fnName} failed (${res.status})`;
      throw new Error(msg);
    }
    if (!parsedResult.ok) {
      throw new Error(`RPC ${fnName} returned invalid JSON (${res.status})`);
    }
    return parsed as T;
  }

  private async maybeSendVerificationEmail(email: string, username: string, code: string): Promise<boolean> {
    const brevoApiKey = (process.env.BREVO_API_KEY || '').trim();
    const resendKey = (process.env.RESEND_API_KEY || '').trim();
    const from = process.env.VERIFICATION_FROM_EMAIL || 'LegacyX-GO <noreply@legacyx-go.gg>';

    const emailHtml = `<div style="font-family:sans-serif;background:#090d14;color:#e6edf3;padding:24px;border:1px solid #00e5ff;border-radius:8px;max-width:480px;margin:0 auto">
      <h2 style="color:#00e5ff;margin:0 0 12px;letter-spacing:1px">LEGACYX-GO // VERIFICACIÓN</h2>
      <p style="color:#cbd5e1;font-size:15px;line-height:1.5">Hola <strong>${username}</strong>, ingresa este código de 6 dígitos en la aplicación web para activar tu cuenta competitiva:</p>
      <div style="font-size:36px;font-weight:700;letter-spacing:10px;color:#ffd700;margin:24px 0;background:#05070a;padding:16px;text-align:center;border-radius:6px;border:1px dashed #ffd700">${code}</div>
      <p style="font-size:13px;color:#8b949e;margin:0">Válido durante 15 minutos. Si no solicitaste esta cuenta, puedes ignorar este mensaje.</p>
    </div>`;

    // 1. Envío directo mediante Brevo API (Recomendado)
    if (brevoApiKey) {
      try {
        const senderMatch = from.match(/^(.*?)\s*<(.+)>$/);
        const senderName = senderMatch ? senderMatch[1].trim() : 'LegacyX-GO';
        const senderEmail = senderMatch ? senderMatch[2].trim() : from;

        const res = await fetchWithTimeout(
          'https://api.brevo.com/v3/smtp/email',
          {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              'api-key': brevoApiKey,
              Accept: 'application/json'
            },
            body: JSON.stringify({
              sender: { name: senderName, email: senderEmail },
              to: [{ email, name: username }],
              subject: `Tu código de verificación LegacyX-GO: ${code}`,
              htmlContent: emailHtml
            })
          },
          getEmailHttpTimeoutMs()
        );
        if (res.ok) {
          console.info(`[AuthService] Código de verificación enviado con éxito vía Brevo a ${email}`);
          return true;
        } else {
          const errText = await readResponseTextSafe(res).catch(() => '');
          console.warn(`[AuthService] Falló envío Brevo API (${res.status}): ${errText}`);
        }
      } catch (err) {
        console.warn('[AuthService] Error de conexión con Brevo API:', err);
      }
    }

    // 2. Envío mediante Resend API
    if (resendKey) {
      try {
        const res = await fetchWithTimeout(
          'https://api.resend.com/emails',
          {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${resendKey}`
            },
            body: JSON.stringify({
              from,
              to: [email],
              subject: `Tu código de verificación LegacyX-GO: ${code}`,
              html: emailHtml
            })
          },
          getEmailHttpTimeoutMs()
        );
        if (res.ok) {
          console.info(`[AuthService] Código de verificación enviado con éxito vía Resend a ${email}`);
          return true;
        }
      } catch (err) {
        console.warn('[AuthService] Fallo envío Resend:', err);
      }
    }

    console.warn(`[AuthService] No se pudo enviar el código de verificación a ${email}: proveedor de correo no configurado o no disponible.`);
    return false;
  }

  public async fetchFullProfile(userId: string, bearerToken?: string): Promise<UserProfileRecord | null> {
    const extendedSelect =
      'id,username,display_name,email,role,is_verified,name_changed,avatar_url,avatar_preset_id,avatar_updated_at,xp,level,prestige,coins,equipped_frame_id,equipped_tag_id,equipped_turbo_id,equipped_magnus_id,equipped_explosion_id,equipped_ball_id,equipped_pitch_id,allow_dm_from,local_kit,visitor_kit';
    const baseSelect = 'id,username,display_name,email,role,is_verified,name_changed';

    const cleanBearer = this.normalizeBearer(bearerToken);
    try {
      const encodedUserId = encodeURIComponent(userId);
      const profileHeaders = this.buildHeaders(cleanBearer, Boolean(this.serviceRoleKey));
      const rankHeaders = this.buildHeaders(bearerToken, Boolean(this.serviceRoleKey));

      const profileTask = (async (): Promise<any | null> => {
        let profileRes = await fetchWithTimeout(
          `${this.supabaseUrl}/rest/v1/profiles?id=eq.${encodedUserId}&select=${extendedSelect}`,
          { headers: profileHeaders },
          getUpstreamHttpTimeoutMs()
        );
        if (!profileRes.ok && profileRes.status === 400) {
          profileRes = await fetchWithTimeout(
            `${this.supabaseUrl}/rest/v1/profiles?id=eq.${encodedUserId}&select=${baseSelect}`,
            { headers: profileHeaders },
            getUpstreamHttpTimeoutMs()
          );
        }
        if (!profileRes.ok) return null;
        const parsedProfiles = await safeParseJson<any[]>(profileRes);
        if (!parsedProfiles.ok || !Array.isArray(parsedProfiles.data)) return null;
        return parsedProfiles.data[0] ?? null;
      })();

      const rankTask = (async (): Promise<any[]> => {
        try {
          const rankRes = await fetchWithTimeout(
            `${this.supabaseUrl}/rest/v1/player_rankings?player_id=eq.${encodedUserId}&select=*`,
            { headers: rankHeaders },
            getUpstreamHttpTimeoutMs()
          );
          if (rankRes.ok) {
            const parsedRanks = await safeParseJson<any[]>(rankRes);
            if (parsedRanks.ok && Array.isArray(parsedRanks.data)) {
              return parsedRanks.data;
            }
          }
        } catch {
          return [];
        }
        return [];
      })();

      const [p, ranks] = await Promise.all([profileTask, rankTask]);
      if (!p) return null;
      const r = ranks[0] || {};

      const nameChanged = Boolean(p.name_changed);

      return {
        id: p.id,
        username: p.username,
        displayName: nameChanged ? p.username : (p.display_name || p.username),
        email: p.email,
        role: (p.role as UserRole) || 'jugador',
        isVerified: Boolean(p.is_verified),
        nameChanged,
        elo: Number(r.elo ?? 1000),
        matchesPlayed: Number(r.matches_played ?? 0),
        wins: Number(r.wins ?? 0),
        losses: Number(r.losses ?? 0),
        draws: Number(r.draws ?? 0),
        goals: Number(r.goals ?? 0),
        assists: Number(r.assists ?? 0),
        saves: Number(r.saves ?? 0),
        mvpCount: Number(r.mvp_count ?? 0),
        avatarUrl: p.avatar_url ?? null,
        avatarPresetId: p.avatar_preset_id || 'preset_cyber_01',
        avatarUpdatedAt: p.avatar_updated_at ?? null,
        xp: Number(p.xp ?? 0),
        level: Math.max(1, Number(p.level ?? 1)),
        prestige: Math.max(0, Number(p.prestige ?? 0)),
        coins: Math.max(0, Number(p.coins ?? 0)),
        equippedFrameId: p.equipped_frame_id || 'frame_default',
        equippedTagId: p.equipped_tag_id ?? null,
        equippedTurboId: p.equipped_turbo_id || 'turbo_classic',
        equippedMagnusId: p.equipped_magnus_id || 'magnus_cyan',
        equippedExplosionId: p.equipped_explosion_id || 'explosion_cyber_wave',
        equippedBallId: p.equipped_ball_id || 'classic',
        equippedPitchId: p.equipped_pitch_id || 'pitch_cyber_default',
        allowDmFrom: p.allow_dm_from === 'all' || p.allow_dm_from === 'none' ? p.allow_dm_from : 'friends',
        localKit: p.local_kit ?? null,
        visitorKit: p.visitor_kit ?? null
      };
    } catch (err) {
      console.warn('[AuthService] Error fetching full profile:', err);
      return null;
    }
  }

  public async register(params: {
    username: string;
    email: string;
    password: string;
  }): Promise<{
    success: boolean;
    requiresVerification?: boolean;
    email?: string;
    username?: string;
    emailDelivered?: boolean;
    error?: string;
  }> {
    const cleanUsername = String(params.username ?? '').trim();
    const cleanEmail = String(params.email ?? '').trim().toLowerCase();
    const password = String(params.password ?? '');

    const uCheck = validateRegistrationUsername(cleanUsername);
    if (!uCheck.valid) {
      return { success: false, error: uCheck.error };
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      return { success: false, error: 'Ingresa un correo electrónico válido.' };
    }
    if (password.length < 8) {
      return { success: false, error: 'La contraseña debe tener al menos 8 caracteres.' };
    }

    let avail: { username_taken: boolean; email_taken: boolean } | null = null;
    try {
      avail = await this.callRpc<{ username_taken: boolean; email_taken: boolean }>(
        'check_account_availability',
        { p_username: cleanUsername, p_email: cleanEmail }
      );
    } catch (err: any) {
      return {
        success: false,
        error: isTimeoutError(err)
          ? 'Tiempo de espera agotado al verificar disponibilidad de la cuenta.'
          : err?.message || 'Error al verificar disponibilidad de la cuenta.'
      };
    }
    if (avail?.username_taken) {
      return { success: false, error: 'Ese nombre de usuario ya está en uso.' };
    }
    if (avail?.email_taken) {
      return { success: false, error: 'Ese correo electrónico ya está registrado.' };
    }

    const code = this.generateSixDigitCode();
    let signupRes: Response;
    try {
      signupRes = await fetchWithTimeout(
        `${this.supabaseUrl}/auth/v1/signup`,
        {
          method: 'POST',
          headers: this.buildHeaders(),
          body: JSON.stringify({
            email: cleanEmail,
            password,
            data: {
              username: cleanUsername,
              display_name: cleanUsername,
              verification_code: code
            }
          })
        },
        getUpstreamHttpTimeoutMs()
      );
    } catch (err: any) {
      return {
        success: false,
        error: isTimeoutError(err)
          ? 'Tiempo de espera agotado al registrar la cuenta. Inténtalo nuevamente.'
          : err?.message || 'Error de conexión al registrar la cuenta.'
      };
    }

    const parsedSignup = await safeParseJson<any>(signupRes);
    const signupBody = parsedSignup.ok ? parsedSignup.data : null;
    if (!signupRes.ok) {
      const rawErr =
        (signupBody && typeof signupBody === 'object'
          ? signupBody.msg || signupBody.error_description || signupBody.message
          : '') || '';
      const isSmtpErr =
        rawErr.toLowerCase().includes('mail') || rawErr.toLowerCase().includes('smtp') || signupRes.status >= 500;
      return {
        success: false,
        error: isSmtpErr
          ? 'Error al enviar el correo (SMTP): Verifica en Supabase la clave SMTP de Brevo (o desactiva "Confirm email" en Authentication > Providers > Email para permitir registro directo).'
          : rawErr || `Error al registrar la cuenta (${signupRes.status}).`
      };
    }
    if (!parsedSignup.ok) {
      return {
        success: false,
        error: 'Respuesta inválida del servicio de autenticación al registrar la cuenta.'
      };
    }

    if (
      this.serviceRoleKey &&
      (this.superadminIdentifiers.has(cleanUsername.toLowerCase()) ||
        this.superadminIdentifiers.has(cleanEmail))
    ) {
      try {
        await this.callRpc(
          'admin_set_user_role',
          { p_target_username: cleanUsername, p_new_role: 'superadmin' },
          undefined,
          true
        );
      } catch (err) {
        console.warn('[AuthService] No se pudo auto-elevar superadmin:', err);
      }
    }

    const delivered = await this.maybeSendVerificationEmail(cleanEmail, cleanUsername, code);

    return {
      success: true,
      requiresVerification: true,
      email: cleanEmail,
      username: cleanUsername,
      emailDelivered: delivered
    };
  }

  public async verifyCode(params: {
    email: string;
    code: string;
    password?: string;
  }): Promise<{
    success: boolean;
    accessToken?: string;
    refreshToken?: string;
    profile?: UserProfileRecord;
    error?: string;
  }> {
    const cleanEmail = String(params.email ?? '').trim().toLowerCase();
    const cleanCode = String(params.code ?? '').trim();

    // Intentar primero validación contra Supabase Auth OTP si el código proviene del correo GoTrue
    try {
      const supVerifyRes = await fetchWithTimeout(
        `${this.supabaseUrl}/auth/v1/verify`,
        {
          method: 'POST',
          headers: this.buildHeaders(),
          body: JSON.stringify({
            type: 'signup',
            email: cleanEmail,
            token: cleanCode
          })
        },
        getUpstreamHttpTimeoutMs()
      );
      if (supVerifyRes.ok) {
        // Sincronizar en profiles para que verify_account_code complete el registro
        await this.callRpc('refresh_verification_code', {
          p_email: cleanEmail,
          p_new_code: cleanCode
        });
      }
    } catch (err) {
      console.warn('[AuthService] Falló verificación previa Supabase OTP:', err);
    }

    let rpcResult: {
      success: boolean;
      user_id?: string;
      username?: string;
      error?: string;
    };
    try {
      rpcResult = await this.callRpc<{
        success: boolean;
        user_id?: string;
        username?: string;
        error?: string;
      }>('verify_account_code', {
        p_email: cleanEmail,
        p_code: cleanCode
      });
    } catch (err: any) {
      return {
        success: false,
        error: isTimeoutError(err)
          ? 'Tiempo de espera agotado al verificar el código.'
          : err?.message || 'Error al verificar el código.'
      };
    }

    if (!rpcResult?.success) {
      return { success: false, error: rpcResult?.error || 'Código inválido o expirado.' };
    }

    if (params.password) {
      const loginRes = await this.login({
        identifier: cleanEmail,
        password: params.password
      });
      if (loginRes.success) {
        return {
          success: true,
          accessToken: loginRes.accessToken,
          refreshToken: loginRes.refreshToken,
          profile: loginRes.profile
        };
      }
    }

    const profile = rpcResult.user_id ? await this.fetchFullProfile(rpcResult.user_id) : undefined;
    return {
      success: true,
      profile: profile ?? undefined
    };
  }

  public async resendVerificationCode(email: string): Promise<{
    success: boolean;
    emailDelivered?: boolean;
    error?: string;
  }> {
    const cleanEmail = String(email ?? '').trim().toLowerCase();

    // Notificar a Supabase Auth para que envíe el correo vía SMTP configurado (Brevo)
    try {
      await fetchWithTimeout(
        `${this.supabaseUrl}/auth/v1/resend`,
        {
          method: 'POST',
          headers: this.buildHeaders(),
          body: JSON.stringify({
            type: 'signup',
            email: cleanEmail
          })
        },
        getUpstreamHttpTimeoutMs()
      );
    } catch (err) {
      console.warn('[AuthService] Supabase resend error:', err);
    }

    const newCode = this.generateSixDigitCode();
    let rpcRes: { success: boolean; error?: string };
    try {
      rpcRes = await this.callRpc<{ success: boolean; error?: string }>(
        'refresh_verification_code',
        { p_email: cleanEmail, p_new_code: newCode }
      );
    } catch (err: any) {
      return {
        success: false,
        error: isTimeoutError(err)
          ? 'Tiempo de espera agotado al regenerar el código.'
          : err?.message || 'No se pudo regenerar el código.'
      };
    }
    if (!rpcRes?.success) {
      return { success: false, error: rpcRes?.error || 'No se pudo regenerar el código.' };
    }
    const delivered = await this.maybeSendVerificationEmail(cleanEmail, cleanEmail.split('@')[0] || 'Jugador', newCode);
    return {
      success: true,
      emailDelivered: delivered
    };
  }

  public async login(params: {
    identifier: string;
    password: string;
  }): Promise<{
    success: boolean;
    requiresVerification?: boolean;
    email?: string;
    accessToken?: string;
    refreshToken?: string;
    profile?: UserProfileRecord;
    error?: string;
  }> {
    const rawId = String(params.identifier ?? '').trim();
    const password = String(params.password ?? '');
    if (!rawId || !password) {
      return { success: false, error: 'Ingresa tu usuario/correo y contraseña.' };
    }

    let resolved: {
      found: boolean;
      id?: string;
      username?: string;
      email?: string;
      is_verified?: boolean;
    } | null = null;
    try {
      resolved = await this.callRpc<{
        found: boolean;
        id?: string;
        username?: string;
        email?: string;
        is_verified?: boolean;
      }>('resolve_login_identifier', { p_identifier: rawId });
    } catch (err: any) {
      return {
        success: false,
        error: isTimeoutError(err)
          ? 'Tiempo de espera agotado al iniciar sesión. Inténtalo nuevamente.'
          : err?.message || 'El servicio de autenticación no está disponible temporalmente.'
      };
    }

    const emailToUse = resolved?.found && resolved.email ? resolved.email : rawId.toLowerCase();

    let tokenRes: Response;
    try {
      tokenRes = await fetchWithTimeout(
        `${this.supabaseUrl}/auth/v1/token?grant_type=password`,
        {
          method: 'POST',
          headers: this.buildHeaders(),
          body: JSON.stringify({
            email: emailToUse,
            password
          })
        },
        getUpstreamHttpTimeoutMs()
      );
    } catch (err: any) {
      return {
        success: false,
        error: isTimeoutError(err)
          ? 'Tiempo de espera agotado al iniciar sesión. Inténtalo nuevamente.'
          : err?.message || 'Error de conexión al iniciar sesión.'
      };
    }

    const parsedToken = await safeParseJson<any>(tokenRes);
    const tokenBody = parsedToken.ok ? parsedToken.data : null;
    if (!tokenRes.ok || !tokenBody?.access_token) {
      if (!tokenRes.ok && tokenRes.status >= 500) {
        return {
          success: false,
          error: 'El servicio de autenticación no está disponible temporalmente. Inténtalo nuevamente.'
        };
      }
      if (tokenRes.ok && !parsedToken.ok) {
        return {
          success: false,
          error: 'Respuesta inválida del servicio de autenticación.'
        };
      }
      const rawErr = String(
        tokenBody?.error_code || tokenBody?.error_description || tokenBody?.msg || tokenBody?.message || ''
      ).toLowerCase();
      if (rawErr.includes('email_not_confirmed') || rawErr.includes('email not confirmed')) {
        return {
          success: false,
          requiresVerification: true,
          error: 'Tu cuenta aún no está verificada. Revisa tu correo electrónico para ingresar el código de verificación o solicita un reenvío.'
        };
      }
      return {
        success: false,
        error: 'Credenciales inválidas. Verifica tu usuario/correo y contraseña.'
      };
    }

    const userId = tokenBody.user?.id || resolved?.id;
    const profile = userId ? await this.fetchFullProfile(userId, tokenBody.access_token) : null;
    if (!profile) {
      return { success: false, error: 'No se encontró el perfil asociado a esta cuenta.' };
    }

    if (!profile.isVerified) {
      await this.resendVerificationCode(profile.email);
      return {
        success: false,
        requiresVerification: true,
        email: profile.email,
        error: 'Debes verificar tu correo con el código de 6 dígitos antes de ingresar.'
      };
    }

    this.cacheVerifiedSession(tokenBody.access_token, profile);

    return {
      success: true,
      accessToken: tokenBody.access_token,
      refreshToken: tokenBody.refresh_token,
      profile
    };
  }

  public async verifySession(
    accessToken?: string | null,
    options?: { bypassCache?: boolean }
  ): Promise<UserProfileRecord | null> {
    const cleanToken = String(accessToken ?? '').trim();
    if (!cleanToken) return null;

    const tokenKey = this.hashAccessToken(cleanToken);
    const bypassCache = Boolean(options?.bypassCache);
    const now = Date.now();

    if (!bypassCache) {
      const cached = this.sessionCache.get(tokenKey);
      if (cached) {
        if (now < cached.expiresAt) {
          // Refresh insertion order for LRU eviction
          this.sessionCache.delete(tokenKey);
          this.sessionCache.set(tokenKey, cached);
          return { ...cached.profile };
        }
        this.sessionCache.delete(tokenKey);
      }

      const inFlight = this.inFlightSessionVerifications.get(tokenKey);
      if (inFlight) {
        const shared = await inFlight;
        return shared ? { ...shared } : null;
      }
    }

    const verifyTask = (async (): Promise<UserProfileRecord | null> => {
      try {
        const userRes = await fetchWithTimeout(
          `${this.supabaseUrl}/auth/v1/user`,
          {
            headers: this.buildHeaders(cleanToken)
          },
          getUpstreamHttpTimeoutMs()
        );
        if (!userRes.ok) {
          if (bypassCache) this.sessionCache.delete(tokenKey);
          return null;
        }
        const parsedUser = await safeParseJson<any>(userRes);
        const user = parsedUser.ok ? parsedUser.data : null;
        if (!user?.id) {
          if (bypassCache) this.sessionCache.delete(tokenKey);
          return null;
        }
        const profile = await this.fetchFullProfile(user.id, cleanToken);
        if (!profile || !profile.isVerified) {
          if (bypassCache) this.sessionCache.delete(tokenKey);
          return null;
        }
        this.cacheVerifiedSession(cleanToken, profile);
        return { ...profile };
      } catch {
        return null;
      } finally {
        if (!bypassCache) {
          this.inFlightSessionVerifications.delete(tokenKey);
        }
      }
    })();

    if (!bypassCache) {
      this.inFlightSessionVerifications.set(tokenKey, verifyTask);
    }
    return verifyTask;
  }

  private async callSafeRpc<T = any>(
    fnName: string,
    args: Record<string, unknown>,
    bearerToken?: string | null,
    defaultError: string = 'Operación no disponible.'
  ): Promise<T> {
    try {
      const res = await this.callRpc<T>(fnName, args, bearerToken ?? undefined, false);
      return (res ?? { success: false, error: defaultError }) as T;
    } catch (err: any) {
      return { success: false, error: err?.message || defaultError } as T;
    }
  }

  private async fetchLeaderboardSliceCached(
    safeCategory: LeaderboardCategory,
    safeScope: 'season' | 'all_time',
    normalizedSeasonId: string | null,
    clampedLimit: number
  ): Promise<CachedLeaderboardSlice> {
    const seasonKey = normalizedSeasonId
      ? normalizedSeasonId.toLowerCase()
      : safeScope === 'all_time'
        ? 'all_time'
        : '__active__';
    const cacheKey = `${safeScope}:${seasonKey}:${safeCategory}:${clampedLimit}`;

    const cached = this.leaderboardCache.get(cacheKey);
    if (cached) {
      if (Date.now() < cached.expiresAt) {
        return cached;
      }
      this.leaderboardCache.delete(cacheKey);
    }

    const existing = this.leaderboardInFlight.get(cacheKey);
    if (existing) {
      return existing;
    }

    const generation = this.leaderboardCacheGeneration;
    const task = (async (): Promise<CachedLeaderboardSlice> => {
      let entries: Array<LeaderboardEntry & { season_id?: string; season_name?: string }> = [];
      try {
        entries = await this.callRpc<Array<LeaderboardEntry & { season_id?: string; season_name?: string }>>(
          'get_leaderboard_v3',
          {
            p_category: safeCategory,
            p_scope: safeScope,
            p_season_id: normalizedSeasonId,
            p_limit: clampedLimit
          }
        );
      } catch {
        try {
          entries = await this.callRpc<LeaderboardEntry[]>('get_leaderboard_v2', {
            category: safeCategory,
            limit_count: clampedLimit
          });
        } catch {
          entries = await this.callRpc<LeaderboardEntry[]>('get_leaderboard', {
            category: safeCategory,
            limit_count: clampedLimit
          });
        }
      }

      const safeEntries = Array.isArray(entries) ? entries : [];
      const slice: CachedLeaderboardSlice = {
        entries: safeEntries,
        seasonId: String(
          safeEntries[0]?.season_id ||
            (safeScope === 'all_time' ? 'all_time' : normalizedSeasonId || 'preseason')
        ),
        seasonName: String(
          safeEntries[0]?.season_name ||
            (safeScope === 'all_time' ? 'ALL-TIME' : 'PRE-TEMPORADA')
        ),
        expiresAt: Date.now() + this.leaderboardCacheTtlMs
      };

      if (this.leaderboardCacheGeneration === generation && this.leaderboardCacheTtlMs > 0) {
        this.leaderboardCache.set(cacheKey, slice);
      }
      return slice;
    })();

    this.leaderboardInFlight.set(cacheKey, task);
    try {
      return await task;
    } finally {
      if (this.leaderboardInFlight.get(cacheKey) === task) {
        this.leaderboardInFlight.delete(cacheKey);
      }
    }
  }

  public async getLeaderboard(
    category: LeaderboardCategory = 'elo',
    limit: number = 50,
    playerId?: string,
    scope: 'season' | 'all_time' = 'season',
    seasonId?: string
  ): Promise<{
    entries: Array<LeaderboardEntry & { season_id?: string; season_name?: string }>;
    personalRank: (LeaderboardEntry & { matches_played?: number; season_id?: string; season_name?: string }) | null;
    scope: 'season' | 'all_time';
    seasonId: string;
    seasonName: string;
  }> {
    const safeCategory: LeaderboardCategory =
      category === 'goals' || category === 'assists' || category === 'saves' ? category : 'elo';
    const safeScope: 'season' | 'all_time' = scope === 'all_time' ? 'all_time' : 'season';
    const numericLimit = Number.isFinite(limit) ? Math.floor(limit) : 50;
    const clampedLimit = Math.max(1, Math.min(100, numericLimit));
    const normalizedSeasonId =
      typeof seasonId === 'string' && seasonId.trim() ? seasonId.trim() : null;
    const normalizedPlayerId =
      typeof playerId === 'string' && playerId.trim() ? playerId.trim() : undefined;

    const slicePromise = this.fetchLeaderboardSliceCached(
      safeCategory,
      safeScope,
      normalizedSeasonId,
      clampedLimit
    );

    const personalRankPromise = normalizedPlayerId
      ? (async (): Promise<any> => {
          try {
            const summaryV3 = await this.callRpc<any[]>('get_player_rank_summary_v3', {
              p_target_player_id: normalizedPlayerId,
              p_category: safeCategory,
              p_scope: safeScope,
              p_season_id: normalizedSeasonId
            });
            if (Array.isArray(summaryV3) && summaryV3.length > 0) {
              return summaryV3[0];
            }
            return null;
          } catch {
            const summary = await this.callRpc<any[]>('get_player_rank_summary', {
              target_player_id: normalizedPlayerId,
              category: safeCategory
            });
            if (Array.isArray(summary) && summary.length > 0) {
              return summary[0];
            }
            return null;
          }
        })()
      : Promise.resolve(null);

    const [slice, personalRank] = await Promise.all([slicePromise, personalRankPromise]);

    const resolvedSeasonId =
      slice.entries[0]?.season_id ||
      personalRank?.season_id ||
      slice.seasonId;
    const resolvedSeasonName =
      slice.entries[0]?.season_name ||
      personalRank?.season_name ||
      slice.seasonName;

    return {
      entries: [...slice.entries],
      personalRank,
      scope: safeScope,
      seasonId: String(resolvedSeasonId),
      seasonName: String(resolvedSeasonName)
    };
  }

  public issueMatchToken(params: {
    roomId: string;
    hostUserId: string;
    stadiumId: string;
    participantUserIds: string[];
  }): string {
    const payload: SignedMatchTokenPayload = {
      roomId: params.roomId,
      hostUserId: params.hostUserId,
      stadiumId: params.stadiumId,
      participantUserIds: Array.from(new Set(params.participantUserIds)),
      issuedAt: Date.now(),
      nonce: String(randomInt(100000, 999999))
    };
    const encoded = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
    const sig = createHmac('sha256', this.tokenSecret).update(encoded).digest('base64url');
    return `${encoded}.${sig}`;
  }

  public verifyMatchToken(token: string): SignedMatchTokenPayload | null {
    if (!token || !token.includes('.')) return null;
    const [encoded, sig] = token.split('.');
    if (!encoded || !sig) return null;
    const expectedSig = createHmac('sha256', this.tokenSecret).update(encoded).digest('base64url');
    const bufA = Buffer.from(sig);
    const bufB = Buffer.from(expectedSig);
    if (bufA.length !== bufB.length || !timingSafeEqual(bufA, bufB)) {
      return null;
    }
    try {
      const parsed = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8')) as SignedMatchTokenPayload;
      if (!parsed.roomId || !parsed.hostUserId || !Array.isArray(parsed.participantUserIds)) return null;
      if (typeof parsed.issuedAt !== 'number' || !Number.isFinite(parsed.issuedAt)) return null;
      const now = Date.now();
      if (parsed.issuedAt > now || now - parsed.issuedAt > MATCH_TOKEN_MAX_AGE_MS) {
        return null;
      }
      return parsed;
    } catch {
      return null;
    }
  }

  private async fetchAuthoritativeElos(
    playerIds: string[],
    bearerToken?: string
  ): Promise<Map<string, number> | null> {
    const uniqueIds = Array.from(new Set(playerIds.map((id) => String(id).trim()).filter(Boolean)));
    if (uniqueIds.length === 0) {
      return new Map();
    }
    try {
      const inList = uniqueIds.map((id) => encodeURIComponent(id)).join(',');
      const res = await fetchWithTimeout(
        `${this.supabaseUrl}/rest/v1/player_rankings?player_id=in.(${inList})&select=player_id,elo`,
        { headers: this.buildHeaders(this.normalizeBearer(bearerToken), Boolean(this.serviceRoleKey)) },
        getUpstreamHttpTimeoutMs()
      );
      if (!res.ok) {
        return null;
      }
      const parsedRows = await safeParseJson<any[]>(res);
      const rows = parsedRows.ok ? parsedRows.data : null;
      if (!Array.isArray(rows)) {
        return null;
      }
      const eloByPlayerId = new Map<string, number>();
      for (const row of rows) {
        const playerId = typeof row?.player_id === 'string' ? row.player_id.trim() : '';
        const elo = Number(row?.elo);
        if (playerId && Number.isFinite(elo)) {
          eloByPlayerId.set(playerId, elo);
        }
      }
      return eloByPlayerId;
    } catch {
      return null;
    }
  }

  public async reportRankedMatch(params: {
    matchToken: string;
    hostUserId: string;
    stadiumId: string;
    durationSeconds: number;
    redScore: number;
    blueScore: number;
    winner: 'red' | 'blue' | 'draw';
    status?: 'COMPLETED' | 'ABORTED';
    participants: RankedParticipantStat[];
    allowedParticipantUserIds?: string[];
    accessToken?: string;
  }): Promise<{ success: boolean; status?: string; error?: string }> {
    const verified = this.verifyMatchToken(params.matchToken);
    if (!verified || verified.hostUserId !== params.hostUserId) {
      return { success: false, error: 'MatchToken inválido o no coincide con el Host autorizado.' };
    }

    const validation = validateRankedMatchReport(params);
    if (!validation.valid) {
      return { success: false, error: validation.error || 'Reporte clasificatorio inválido.' };
    }

    const status = params.status === 'ABORTED' ? 'ABORTED' : 'COMPLETED';

    let playerUpdates: Array<{
      player_id: string;
      won: boolean;
      draw: boolean;
      result: 'win' | 'loss' | 'draw';
      elo_delta: number;
      goals: number;
      assists: number;
      saves: number;
      is_mvp: boolean;
    }> = [];

    if (status === 'COMPLETED') {
      const allowedParticipantIds = new Set<string>();
      for (const id of verified.participantUserIds) {
        if (typeof id === 'string' && id.trim()) {
          allowedParticipantIds.add(id.trim());
        }
      }
      if (Array.isArray(params.allowedParticipantUserIds)) {
        for (const id of params.allowedParticipantUserIds) {
          if (typeof id === 'string' && id.trim()) {
            allowedParticipantIds.add(id.trim());
          }
        }
      }

      const activeParticipants = params.participants.filter((p) => Boolean(p && typeof p.userId === 'string'));
      for (const p of params.participants) {
        const uid = typeof p?.userId === 'string' ? p.userId.trim() : '';
        if (!uid || !allowedParticipantIds.has(uid)) {
          return {
            success: false,
            error: 'El reporte contiene participantes que no pertenecen a la partida verificada.'
          };
        }
      }

      const participantIds = activeParticipants.map((p) => p.userId.trim()).filter(Boolean);
      const authoritativeElos = await this.fetchAuthoritativeElos(participantIds, params.accessToken);
      if (!authoritativeElos) {
        return {
          success: false,
          error: 'No se pudo obtener el ELO autoritativo de los participantes.'
        };
      }

      const getServerElo = (userId: string): number => authoritativeElos.get(userId.trim()) ?? 1000;

      const redPlayers = activeParticipants.filter((p) => p.team === 'red' && p.userId.trim());
      const bluePlayers = activeParticipants.filter((p) => p.team === 'blue' && p.userId.trim());
      const redAvgElo =
        redPlayers.length > 0
          ? redPlayers.reduce((sum, p) => sum + getServerElo(p.userId), 0) / redPlayers.length
          : 1000;
      const blueAvgElo =
        bluePlayers.length > 0
          ? bluePlayers.reduce((sum, p) => sum + getServerElo(p.userId), 0) / bluePlayers.length
          : 1000;

      playerUpdates = activeParticipants
        .filter((p) => Boolean(p.userId.trim()))
        .map((p) => {
          const isDraw = params.winner === 'draw';
          const won = !isDraw && p.team === params.winner;
          const outcome: 'win' | 'loss' | 'draw' = isDraw ? 'draw' : won ? 'win' : 'loss';
          const oppElo = p.team === 'red' ? blueAvgElo : redAvgElo;
          const eloDelta = calculateEloDelta(getServerElo(p.userId), oppElo, outcome);

          return {
            player_id: p.userId.trim(),
            won,
            draw: isDraw,
            result: outcome,
            elo_delta: eloDelta,
            goals: Math.max(0, Math.floor(p.goals || 0)),
            assists: Math.max(0, Math.floor(p.assists || 0)),
            saves: Math.max(0, Math.floor(p.saves || 0)),
            is_mvp: Boolean(p.isMvp)
          };
        });
    }

    try {
      const rpcRes = await this.callRpc<{ success: boolean; status?: string; error?: string }>(
        'report_ranked_match',
        {
          p_match_token: params.matchToken,
          p_host_id: params.hostUserId,
          p_stadium_id: params.stadiumId || verified.stadiumId || 'mediano',
          p_duration_seconds: Math.max(0, Math.round(params.durationSeconds || 0)),
          p_red_score: Math.max(0, Math.round(params.redScore || 0)),
          p_blue_score: Math.max(0, Math.round(params.blueScore || 0)),
          p_winner: params.winner || 'draw',
          p_status: status,
          p_player_updates: playerUpdates
        },
        this.normalizeBearer(params.accessToken),
        Boolean(this.serviceRoleKey)
      );
      if (!rpcRes?.success) {
        console.error('[AuthService] report_ranked_match RPC returned failure:', {
          hostUserId: params.hostUserId,
          stadiumId: params.stadiumId || verified.stadiumId || 'mediano',
          status,
          error: rpcRes?.error || 'Unknown RPC failure'
        });
      } else if (status === 'COMPLETED') {
        this.clearLeaderboardCache();
      }
      return rpcRes;
    } catch (err: any) {
      const errorMessage = err?.message || 'Error al registrar partida clasificatoria.';
      console.error('[AuthService] report_ranked_match RPC failed:', {
        hostUserId: params.hostUserId,
        stadiumId: params.stadiumId || verified.stadiumId || 'mediano',
        status,
        error: errorMessage
      });
      return { success: false, error: errorMessage };
    }
  }

  public async abortRankedMatch(params: {
    matchToken: string;
    hostUserId: string;
    stadiumId: string;
    accessToken?: string;
  }): Promise<{ success: boolean; error?: string }> {
    return this.reportRankedMatch({
      matchToken: params.matchToken,
      hostUserId: params.hostUserId,
      stadiumId: params.stadiumId,
      durationSeconds: 0,
      redScore: 0,
      blueScore: 0,
      winner: 'draw',
      status: 'ABORTED',
      participants: [],
      accessToken: params.accessToken
    });
  }

  public async setUserRole(params: {
    accessToken: string;
    targetUsername: string;
    newRole: UserRole;
  }): Promise<{ success: boolean; error?: string }> {
    const cleanToken = String(params.accessToken ?? '').trim();
    if (!cleanToken) {
      return { success: false, error: 'Token de sesión requerido.' };
    }

    const cleanUsername = typeof params.targetUsername === 'string' ? params.targetUsername.trim() : '';
    if (!cleanUsername) {
      return { success: false, error: 'Nombre de usuario objetivo requerido.' };
    }

    if (!isValidUserRole(params.newRole)) {
      return {
        success: false,
        error: 'Rol inválido. Valores permitidos: superadmin, representante, jugador.'
      };
    }

    const caller = await this.verifySession(cleanToken);
    if (!caller) {
      return { success: false, error: 'Sesión expirada o no válida.' };
    }
    if (caller.role !== 'superadmin') {
      return { success: false, error: 'Permisos insuficientes. Se requiere rol superadmin.' };
    }

    try {
      const res = await this.callRpc<{ success: boolean; error?: string }>(
        'admin_set_user_role',
        {
          p_target_username: cleanUsername,
          p_new_role: params.newRole
        },
        cleanToken,
        false
      );
      if (res?.success) {
        this.invalidateSessionCacheForUsername(cleanUsername);
      }
      return res;
    } catch (err: any) {
      return { success: false, error: err?.message || 'Error al actualizar rol.' };
    }
  }

  public async deleteAccount(accessToken?: string | null): Promise<{ success: boolean; error?: string }> {
    const cleanToken = String(accessToken ?? '').trim();
    if (!cleanToken) {
      return { success: false, error: 'Token de sesión requerido para eliminar la cuenta.' };
    }
    try {
      const userRes = await fetchWithTimeout(
        `${this.supabaseUrl}/auth/v1/user`,
        {
          headers: this.buildHeaders(cleanToken)
        },
        getUpstreamHttpTimeoutMs()
      );
      if (!userRes.ok) {
        return { success: false, error: 'Sesión expirada o no válida.' };
      }
      const parsedUser = await safeParseJson<{ id?: string }>(userRes);
      const user = parsedUser.ok ? parsedUser.data : null;
      if (!user?.id) {
        return { success: false, error: 'No se pudo verificar la identidad del usuario.' };
      }

      const rpcRes = await this.callRpc<{ success: boolean; error?: string }>(
        'delete_own_account',
        {},
        cleanToken,
        false
      );
      if (rpcRes?.success) {
        this.invalidateSessionCacheForToken(cleanToken);
        this.invalidateSessionCacheForUser(user.id);
        this.invalidateClubMembershipCache(user.id);
        this.invalidateGlobalMuteCache(user.id);
        this.clearLeaderboardCache();
        return { success: true };
      }

      if (this.serviceRoleKey) {
        const adminDelRes = await fetchWithTimeout(
          `${this.supabaseUrl}/auth/v1/admin/users/${encodeURIComponent(user.id)}`,
          {
            method: 'DELETE',
            headers: this.buildHeaders(this.serviceRoleKey, true)
          },
          getUpstreamHttpTimeoutMs()
        );
        if (adminDelRes.ok) {
          this.invalidateSessionCacheForToken(cleanToken);
          this.invalidateSessionCacheForUser(user.id);
          this.invalidateClubMembershipCache(user.id);
          this.invalidateGlobalMuteCache(user.id);
          this.clearLeaderboardCache();
          return { success: true };
        }
      }

      return { success: false, error: rpcRes?.error || 'No se pudo completar la eliminación de la cuenta.' };
    } catch (err: any) {
      return { success: false, error: err?.message || 'Error interno al eliminar la cuenta.' };
    }
  }

  public async getPlayerCard(targetUserId: string): Promise<PlayerCardRecord | null> {
    const cleanId = String(targetUserId || '').trim();
    if (!cleanId) return null;

    try {
      const rpc = await this.callRpc<any>('get_player_card', { p_target_user_id: cleanId });
      if (rpc && rpc.found) {
        return {
          found: true,
          id: rpc.id,
          username: rpc.username,
          displayName: rpc.display_name || rpc.username,
          role: (rpc.role as UserRole) || 'jugador',
          isVerified: Boolean(rpc.is_verified),
          avatarUrl: rpc.avatar_url ?? null,
          avatarPresetId: rpc.avatar_preset_id || 'preset_cyber_01',
          xp: Number(rpc.xp ?? 0),
          level: Math.max(1, Number(rpc.level ?? 1)),
          prestige: Math.max(0, Number(rpc.prestige ?? 0)),
          equippedFrameId: rpc.equipped_frame_id || 'frame_default',
          equippedTagId: rpc.equipped_tag_id ?? null,
          allowDmFrom: rpc.allow_dm_from === 'all' || rpc.allow_dm_from === 'none' ? rpc.allow_dm_from : 'friends',
          club: rpc.club ?? null,
          elo: Number(rpc.elo ?? 1000),
          matchesPlayed: Number(rpc.matches_played ?? 0),
          wins: Number(rpc.wins ?? 0),
          losses: Number(rpc.losses ?? 0),
          draws: Number(rpc.draws ?? 0),
          goals: Number(rpc.goals ?? 0),
          assists: Number(rpc.assists ?? 0),
          saves: Number(rpc.saves ?? 0),
          mvpCount: Number(rpc.mvp_count ?? 0),
          achievements: Array.isArray(rpc.achievements) ? rpc.achievements : [],
          createdAt: rpc.created_at ?? null
        };
      }
      if (rpc && rpc.found === false) {
        return null;
      }
    } catch {
      // Fallback to direct safe public projection if Phase 1 migration is not yet applied
    }

    const full = await this.fetchFullProfile(cleanId);
    if (!full) return null;
    return {
      found: true,
      id: full.id,
      username: full.username,
      displayName: full.displayName,
      role: full.role,
      isVerified: full.isVerified,
      avatarUrl: full.avatarUrl ?? null,
      avatarPresetId: full.avatarPresetId ?? 'preset_cyber_01',
      xp: full.xp ?? 0,
      level: full.level ?? 1,
      prestige: full.prestige ?? 0,
      equippedFrameId: full.equippedFrameId ?? 'frame_default',
      equippedTagId: full.equippedTagId ?? null,
      allowDmFrom: full.allowDmFrom ?? 'friends',
      club: null,
      elo: full.elo,
      matchesPlayed: full.matchesPlayed,
      wins: full.wins,
      losses: full.losses,
      draws: full.draws,
      goals: full.goals,
      assists: full.assists,
      saves: full.saves,
      mvpCount: full.mvpCount,
      achievements: [],
      createdAt: null
    };
  }

  public async submitPlayerReport(
    accessToken: string | null | undefined,
    payload: {
      reportedId?: string | null;
      reportedNickname?: string | null;
      roomId?: string | null;
      reason: string;
      details?: string | null;
    }
  ): Promise<{ success: boolean; error?: string }> {
    const profile = await this.verifySession(accessToken);
    if (!profile) {
      return { success: false, error: 'Debes iniciar sesión con una cuenta verificada para enviar reportes.' };
    }
    const validReasons = new Set(['toxic_chat', 'offensive_avatar', 'cheating', 'griefing_afk', 'other']);
    if (!validReasons.has(payload.reason)) {
      return { success: false, error: 'Motivo de reporte inválido.' };
    }
    if (payload.reportedId && payload.reportedId === profile.id) {
      return { success: false, error: 'No puedes reportarte a ti mismo.' };
    }
    try {
      const res = await fetchWithTimeout(
        `${this.supabaseUrl}/rest/v1/player_reports`,
        {
          method: 'POST',
          headers: {
            ...this.buildHeaders(accessToken || undefined, Boolean(this.serviceRoleKey)),
            Prefer: 'return=minimal'
          },
          body: JSON.stringify({
            reporter_id: profile.id,
            reported_id: payload.reportedId || null,
            reported_nickname: payload.reportedNickname ? String(payload.reportedNickname).slice(0, 30) : null,
            room_id: payload.roomId ? String(payload.roomId).slice(0, 32) : null,
            reason: payload.reason,
            details: payload.details ? String(payload.details).trim().slice(0, 500) : null
          })
        },
        getUpstreamHttpTimeoutMs()
      );
      if (!res.ok) {
        return { success: false, error: 'No se pudo registrar el reporte.' };
      }
      return { success: true };
    } catch (err: any) {
      return { success: false, error: err?.message || 'Error de red al enviar el reporte.' };
    }
  }

  public async grantMatchProgression(params: {
    matchToken: string;
    roomId: string;
    hostUserId: string;
    mode: 'casual' | 'ranked';
    durationSeconds: number;
    participants: MatchProgressionParticipant[];
  }): Promise<{ success: boolean; players?: any[]; error?: string }> {
    const verified = params.matchToken ? this.verifyMatchToken(params.matchToken) : null;
    if (!verified) {
      return { success: false, error: 'MatchToken inválido para progresión.' };
    }
    if (!params.roomId || verified.roomId !== params.roomId) {
      return { success: false, error: 'MatchToken no corresponde a esta sala.' };
    }
    if (!params.hostUserId || verified.hostUserId !== params.hostUserId) {
      return { success: false, error: 'MatchToken no coincide con el anfitrión autorizado.' };
    }
    if (typeof verified.issuedAt !== 'number' || !Number.isFinite(verified.issuedAt)) {
      return { success: false, error: 'MatchToken inválido: marca de tiempo faltante.' };
    }
    const elapsedSeconds = (Date.now() - verified.issuedAt) / 1000;
    if (!Number.isFinite(elapsedSeconds) || elapsedSeconds < 60) {
      return { success: false, error: 'La partida debe durar al menos 60 segundos reales.' };
    }
    if (!Number.isFinite(params.durationSeconds) || params.durationSeconds < 60) {
      return { success: false, error: 'La partida debe durar al menos 60 segundos.' };
    }
    const effectiveDurationSeconds = Math.floor(Math.min(params.durationSeconds, elapsedSeconds));
    if (effectiveDurationSeconds < 60) {
      return { success: false, error: 'La partida debe durar al menos 60 segundos reales.' };
    }
    const allowedParticipantIds = new Set(
      Array.isArray(verified.participantUserIds)
        ? verified.participantUserIds
            .map((id) => (typeof id === 'string' ? id.trim() : ''))
            .filter(Boolean)
        : []
    );
    if (allowedParticipantIds.size < 2) {
      return { success: false, error: 'MatchToken sin participantes verificados suficientes.' };
    }
    if (!Array.isArray(params.participants) || params.participants.length < 2) {
      return { success: false, error: 'Se requieren al menos 2 participantes activos.' };
    }
    const seenPlayerIds = new Set<string>();
    const dedupedParticipants: MatchProgressionParticipant[] = [];
    for (const p of params.participants) {
      const pid = typeof p?.playerId === 'string' ? p.playerId.trim() : '';
      if (!pid) {
        return { success: false, error: 'Participante inválido en el reporte de progresión.' };
      }
      if (!allowedParticipantIds.has(pid)) {
        return { success: false, error: 'Uno o más participantes no pertenecen a la sala verificada.' };
      }
      if (seenPlayerIds.has(pid)) {
        continue;
      }
      seenPlayerIds.add(pid);
      dedupedParticipants.push({ ...p, playerId: pid });
    }
    if (dedupedParticipants.length < 2) {
      return { success: false, error: 'Se requieren al menos 2 participantes verificados distintos.' };
    }
    if (!this.serviceRoleKey) {
      return { success: false, error: 'SUPABASE_SERVICE_ROLE_KEY no configurada en el servidor.' };
    }
    try {
      const updates = dedupedParticipants.map((p) => ({
        player_id: p.playerId,
        won: Boolean(p.won),
        draw: Boolean(p.draw),
        goals: Math.max(0, Math.floor(p.goals || 0)),
        assists: Math.max(0, Math.floor(p.assists || 0)),
        saves: Math.max(0, Math.floor(p.saves || 0)),
        is_mvp: Boolean(p.isMvp)
      }));
      const res = await this.callRpc<{ success: boolean; players?: any[]; error?: string }>(
        'grant_match_progression',
        {
          p_match_token: params.matchToken,
          p_mode: params.mode,
          p_duration_seconds: effectiveDurationSeconds,
          p_player_updates: updates
        },
        undefined,
        true
      );
      return res;
    } catch (err: any) {
      return { success: false, error: err?.message || 'Error otorgando progresión.' };
    }
  }

  public async resolveUserIdByUsername(username: string): Promise<string | null> {
    const clean = String(username || '').trim();
    if (!clean) return null;
    try {
      const res = await fetchWithTimeout(
        `${this.supabaseUrl}/rest/v1/profiles?username=ilike.${encodeURIComponent(clean)}&select=id&limit=1`,
        { headers: this.buildHeaders(undefined, Boolean(this.serviceRoleKey)) },
        getUpstreamHttpTimeoutMs()
      );
      if (!res.ok) return null;
      const parsed = await safeParseJson<Array<{ id?: string }>>(res);
      if (!parsed.ok || !Array.isArray(parsed.data)) return null;
      return parsed.data[0]?.id ?? null;
    } catch {
      return null;
    }
  }

  public async checkGlobalMute(userId: string): Promise<{ muted: boolean; expiresAtMs?: number; reason?: string }> {
    const cleanUserId = String(userId || '').trim();
    if (!cleanUserId) return { muted: false };

    const now = Date.now();
    const cachedNeg = this.globalMuteNegativeCache.get(cleanUserId);
    if (cachedNeg) {
      if (now < cachedNeg.expiresAt) {
        this.globalMuteNegativeCache.delete(cleanUserId);
        this.globalMuteNegativeCache.set(cleanUserId, cachedNeg);
        return { muted: false };
      }
      this.globalMuteNegativeCache.delete(cleanUserId);
    }

    try {
      const nowIso = new Date().toISOString();
      const res = await fetchWithTimeout(
        `${this.supabaseUrl}/rest/v1/user_mutes?user_id=eq.${encodeURIComponent(cleanUserId)}&expires_at=gt.${encodeURIComponent(nowIso)}&select=expires_at,reason&order=expires_at.desc&limit=1`,
        { headers: this.buildHeaders(undefined, Boolean(this.serviceRoleKey)) },
        getUpstreamHttpTimeoutMs()
      );
      if (!res.ok) return { muted: false };
      const parsed = await safeParseJson<Array<{ expires_at?: string; reason?: string }>>(res);
      if (!parsed.ok || !Array.isArray(parsed.data)) return { muted: false };
      const row = parsed.data[0];
      if (!row?.expires_at) {
        this.setBoundedCacheEntry(
          this.globalMuteNegativeCache,
          cleanUserId,
          { expiresAt: Date.now() + MUTE_NEGATIVE_CACHE_TTL_MS },
          MUTE_CACHE_MAX_ENTRIES
        );
        return { muted: false };
      }
      this.globalMuteNegativeCache.delete(cleanUserId);
      return {
        muted: true,
        expiresAtMs: Date.parse(row.expires_at),
        reason: row.reason || undefined
      };
    } catch {
      return { muted: false };
    }
  }

  public async muteUserGlobal(params: {
    accessToken: string;
    targetUsername: string;
    minutes?: number;
    reason?: string;
  }): Promise<{ success: boolean; userId?: string; expiresAt?: string; error?: string }> {
    const accessToken = typeof params.accessToken === 'string' ? params.accessToken.trim() : '';
    if (!accessToken) {
      return { success: false, error: 'No autenticado.' };
    }
    try {
      const res = await this.callRpc<any>(
        'mute_user_global',
        {
          p_target_username: params.targetUsername,
          p_minutes: params.minutes ?? 30,
          p_reason: params.reason ?? ''
        },
        accessToken,
        false
      );
      if (res?.success && res?.user_id) {
        this.invalidateGlobalMuteCache(String(res.user_id));
      }
      return {
        success: Boolean(res?.success),
        userId: res?.user_id,
        expiresAt: res?.expires_at,
        error: res?.error
      };
    } catch (err: any) {
      return { success: false, error: err?.message || 'Error al aplicar mute global.' };
    }
  }

  public async persistGlobalChatMessage(
    msg: {
      region: string;
      senderId: string;
      senderUsername: string;
      senderLevel: number;
      senderFrameId: string;
      senderTagId: string | null;
      senderAvatarUrl: string | null;
      senderAvatarPresetId: string;
      content: string;
    },
    accessToken?: string
  ): Promise<void> {
    try {
      if (this.serviceRoleKey) {
        await fetchWithTimeout(
          `${this.supabaseUrl}/rest/v1/global_chat_messages`,
          {
            method: 'POST',
            headers: {
              ...this.buildHeaders(undefined, true),
              Prefer: 'return=minimal'
            },
            body: JSON.stringify({
              region: msg.region,
              sender_id: msg.senderId,
              sender_username: msg.senderUsername,
              sender_level: msg.senderLevel,
              sender_frame_id: msg.senderFrameId,
              sender_tag_id: msg.senderTagId,
              sender_avatar_url: msg.senderAvatarUrl,
              sender_avatar_preset_id: msg.senderAvatarPresetId,
              content: msg.content
            })
          },
          getUpstreamHttpTimeoutMs()
        );
        return;
      }
      if (accessToken) {
        await this.callRpc(
          'post_global_chat_message',
          { p_region: msg.region, p_content: msg.content },
          accessToken,
          false
        );
      }
    } catch {
      // Persistence failure never blocks realtime delivery
    }
  }

  public async fetchGlobalChatHistory(region: string, limit: number = 50): Promise<any[]> {
    const raw = String(region || 'canal_1').trim().toLowerCase();
    const safeChannel =
      raw === 'canal_2' || raw === '2' || raw === 'na'
        ? 'canal_2'
        : raw === 'canal_3' || raw === '3' || raw === 'eu'
          ? 'canal_3'
          : 'canal_1';
    const safeLimit = Math.max(1, Math.min(100, Math.floor(limit || 50)));
    try {
      const res = await fetchWithTimeout(
        `${this.supabaseUrl}/rest/v1/global_chat_messages?region=eq.${safeChannel}&order=created_at.desc&limit=${safeLimit}`,
        { headers: this.buildHeaders(undefined, Boolean(this.serviceRoleKey)) },
        getUpstreamHttpTimeoutMs()
      );
      if (!res.ok) return [];
      const parsed = await safeParseJson<any[]>(res);
      if (!parsed.ok || !Array.isArray(parsed.data)) return [];
      const rows = parsed.data.reverse();
      return rows.map((r) => ({
        id: String(r.id),
        region: safeChannel,
        senderId: String(r.sender_id),
        senderUsername: String(r.sender_username || 'Jugador'),
        senderLevel: Math.max(1, Number(r.sender_level ?? 1)),
        senderPrestige: 0,
        senderRole: 'jugador' as UserRole,
        senderAvatarUrl: r.sender_avatar_url ?? null,
        senderAvatarPresetId: r.sender_avatar_preset_id || 'preset_cyber_01',
        senderFrameId: r.sender_frame_id || 'frame_default',
        senderTagId: r.sender_tag_id ?? null,
        content: String(r.content || ''),
        createdAt: Date.parse(r.created_at) || Date.now()
      }));
    } catch {
      return [];
    }
  }

  public async purchaseCosmetic(
    accessToken: string | null | undefined,
    cosmeticId: string
  ): Promise<{ success: boolean; cosmetic_id?: string; coins?: number; error?: string }> {
    const cleanToken = String(accessToken || '').trim();
    if (!cleanToken) return { success: false, error: 'Sesión requerida para comprar.' };
    try {
      const res = await this.callRpc<{ success: boolean; cosmetic_id?: string; coins?: number; error?: string }>(
        'purchase_cosmetic',
        { p_cosmetic_id: String(cosmeticId || '').trim() },
        cleanToken,
        false
      );
      if (res?.success) {
        this.invalidateSessionCacheForToken(cleanToken);
      }
      return res ?? { success: false, error: 'No se pudo completar la compra.' };
    } catch (err: any) {
      return { success: false, error: err?.message || 'Error procesando la compra.' };
    }
  }

  public async fetchSocialState(accessToken: string | null | undefined): Promise<{
    success: boolean;
    friends: Array<{
      friendshipId: string;
      userId: string;
      username: string;
      avatarUrl: string | null;
      avatarPresetId: string;
      equippedFrameId: string;
      equippedTagId: string | null;
      level: number;
      prestige: number;
    }>;
    incomingRequests: Array<{ friendshipId: string; userId: string; username: string; avatarPresetId: string; level: number }>;
    outgoingRequests: Array<{ friendshipId: string; userId: string; username: string }>;
    blockedUsers: Array<{ userId: string; username: string }>;
    error?: string;
  }> {
    const profile = await this.verifySession(accessToken);
    if (!profile) {
      return { success: false, friends: [], incomingRequests: [], outgoingRequests: [], blockedUsers: [], error: 'No autenticado.' };
    }
    const headers = this.buildHeaders(accessToken ?? undefined, Boolean(this.serviceRoleKey && !accessToken));
    const uid = encodeURIComponent(profile.id);
    try {
      const [res, blocksRes] = await Promise.all([
        fetchWithTimeout(
          `${this.supabaseUrl}/rest/v1/friendships?or=(requester_id.eq.${uid},addressee_id.eq.${uid})&select=id,requester_id,addressee_id,status,created_at`,
          { headers },
          getUpstreamHttpTimeoutMs()
        ),
        fetchWithTimeout(
          `${this.supabaseUrl}/rest/v1/user_blocks?blocker_id=eq.${uid}&select=blocked_id,created_at`,
          { headers },
          getUpstreamHttpTimeoutMs()
        )
      ]);
      if (!res.ok || !blocksRes.ok) {
        return { success: false, friends: [], incomingRequests: [], outgoingRequests: [], blockedUsers: [], error: 'No disponible.' };
      }
      const [parsedRows, parsedBlocks] = await Promise.all([
        safeParseJson<Array<{ id: string; requester_id: string; addressee_id: string; status: string }>>(res),
        safeParseJson<Array<{ blocked_id: string; created_at?: string }>>(blocksRes)
      ]);
      if (!parsedRows.ok || !Array.isArray(parsedRows.data) || !parsedBlocks.ok || !Array.isArray(parsedBlocks.data)) {
        return { success: false, friends: [], incomingRequests: [], outgoingRequests: [], blockedUsers: [], error: 'Respuesta inválida del servicio social.' };
      }
      const rows = parsedRows.data;
      const blockRows = parsedBlocks.data;
      const otherIds = Array.from(
        new Set([
          ...rows.map((r) => (r.requester_id === profile.id ? r.addressee_id : r.requester_id)),
          ...blockRows.map((b) => b.blocked_id)
        ])
      );
      const profileMap = new Map<string, any>();
      if (otherIds.length > 0) {
        const inClause = otherIds.map((id) => encodeURIComponent(id)).join(',');
        const pRes = await fetchWithTimeout(
          `${this.supabaseUrl}/rest/v1/profiles?id=in.(${inClause})&select=id,username,avatar_url,avatar_preset_id,equipped_frame_id,equipped_tag_id,level,prestige`,
          { headers: this.buildHeaders(accessToken ?? undefined, Boolean(this.serviceRoleKey)) },
          getUpstreamHttpTimeoutMs()
        );
        if (pRes.ok) {
          const parsedProfiles = await safeParseJson<any[]>(pRes);
          const pRows = parsedProfiles.ok && Array.isArray(parsedProfiles.data) ? parsedProfiles.data : [];
          for (const pr of pRows) profileMap.set(pr.id, pr);
        }
      }

      const friends: any[] = [];
      const incomingRequests: any[] = [];
      const outgoingRequests: any[] = [];
      const blockedUsers: any[] = [];

      for (const r of rows) {
        const otherId = r.requester_id === profile.id ? r.addressee_id : r.requester_id;
        const p = profileMap.get(otherId);
        const username = p?.username || 'Jugador';
        if (r.status === 'accepted') {
          friends.push({
            friendshipId: r.id,
            userId: otherId,
            username,
            avatarUrl: p?.avatar_url ?? null,
            avatarPresetId: p?.avatar_preset_id ?? 'preset_cyber_01',
            equippedFrameId: p?.equipped_frame_id ?? 'frame_default',
            equippedTagId: p?.equipped_tag_id ?? null,
            level: Number(p?.level ?? 1),
            prestige: Number(p?.prestige ?? 0)
          });
        } else if (r.status === 'pending') {
          if (r.addressee_id === profile.id) {
            incomingRequests.push({
              friendshipId: r.id,
              userId: otherId,
              username,
              avatarPresetId: p?.avatar_preset_id ?? 'preset_cyber_01',
              level: Number(p?.level ?? 1)
            });
          } else {
            outgoingRequests.push({ friendshipId: r.id, userId: otherId, username });
          }
        }
      }

      for (const b of blockRows) {
        const p = profileMap.get(b.blocked_id);
        const username = p?.username || 'Jugador';
        blockedUsers.push({ userId: b.blocked_id, username });
      }

      return { success: true, friends, incomingRequests, outgoingRequests, blockedUsers };
    } catch (err: any) {
      return { success: false, friends: [], incomingRequests: [], outgoingRequests: [], blockedUsers: [], error: err?.message };
    }
  }

  public async sendFriendRequest(accessToken: string | null | undefined, targetUserId: string) {
    return this.callSafeRpc<any>(
      'send_friend_request',
      { p_target_user_id: targetUserId },
      accessToken,
      'No se pudo enviar la solicitud de amistad.'
    );
  }

  public async respondFriendRequest(
    accessToken: string | null | undefined,
    friendshipId: string,
    action: 'accept' | 'reject'
  ) {
    return this.callSafeRpc<any>(
      'respond_friend_request',
      { p_friendship_id: friendshipId, p_action: action },
      accessToken,
      'No se pudo responder la solicitud.'
    );
  }

  public async removeFriend(accessToken: string | null | undefined, targetUserId: string) {
    const rpcRes = await this.callSafeRpc<any>(
      'remove_friend',
      { p_target_user_id: targetUserId },
      accessToken,
      'REMOVE_FRIEND_RPC_FAILED'
    );
    if (rpcRes?.success) return rpcRes;
    if (!accessToken || rpcRes?.error !== 'REMOVE_FRIEND_RPC_FAILED' && !String(rpcRes?.error || '').includes('Could not find the function')) {
      return rpcRes;
    }
    // RLS-protected REST fallback when remove_friend RPC is absent
    const prof = await this.verifySession(accessToken);
    if (!prof) return { success: false, error: 'No autenticado.' };
    try {
      const a = encodeURIComponent(prof.id);
      const b = encodeURIComponent(targetUserId);
      const res = await fetchWithTimeout(
        `${this.supabaseUrl}/rest/v1/friendships?status=in.(accepted,pending)&or=(and(requester_id.eq.${a},addressee_id.eq.${b}),and(requester_id.eq.${b},addressee_id.eq.${a}))`,
        {
          method: 'DELETE',
          headers: this.buildHeaders(accessToken, Boolean(this.serviceRoleKey))
        },
        getUpstreamHttpTimeoutMs()
      );
      return res.ok ? { success: true } : { success: false, error: 'No se pudo eliminar la amistad.' };
    } catch (err: any) {
      return { success: false, error: err?.message || 'Error eliminando amistad.' };
    }
  }

  public async blockUser(accessToken: string | null | undefined, targetUserId: string) {
    return this.callSafeRpc<any>(
      'block_user',
      { p_target_user_id: targetUserId },
      accessToken,
      'No se pudo bloquear al usuario.'
    );
  }

  public async unblockUser(accessToken: string | null | undefined, targetUserId: string) {
    const rpcRes = await this.callSafeRpc<any>(
      'unblock_user',
      { p_target_user_id: targetUserId },
      accessToken,
      'UNBLOCK_RPC_FAILED'
    );
    if (rpcRes?.success) return rpcRes;
    if (!accessToken || (rpcRes?.error !== 'UNBLOCK_RPC_FAILED' && !String(rpcRes?.error || '').includes('Could not find the function'))) {
      return rpcRes;
    }
    const prof = await this.verifySession(accessToken);
    if (!prof) return { success: false, error: 'No autenticado.' };
    try {
      const res = await fetchWithTimeout(
        `${this.supabaseUrl}/rest/v1/user_blocks?blocker_id=eq.${encodeURIComponent(prof.id)}&blocked_id=eq.${encodeURIComponent(targetUserId)}`,
        {
          method: 'DELETE',
          headers: this.buildHeaders(accessToken, Boolean(this.serviceRoleKey))
        },
        getUpstreamHttpTimeoutMs()
      );
      return res.ok ? { success: true } : { success: false, error: 'No se pudo desbloquear.' };
    } catch (err: any) {
      return { success: false, error: err?.message || 'Error desbloqueando usuario.' };
    }
  }

  public async searchPlayers(query: string, limit: number = 15): Promise<any[]> {
    const clean = String(query || '').trim();
    if (clean.length < 2) return [];
    try {
      const res = await this.callRpc<any[]>('search_players_by_username', {
        p_query: clean,
        p_limit: Math.max(1, Math.min(25, limit))
      });
      return Array.isArray(res) ? res : [];
    } catch {
      return [];
    }
  }

  public async updateDmPrivacy(
    accessToken: string | null | undefined,
    allowDmFrom: 'all' | 'friends' | 'none'
  ) {
    return this.callSafeRpc<any>(
      'update_dm_privacy',
      { p_allow_dm_from: allowDmFrom },
      accessToken,
      'No se pudo actualizar la privacidad de mensajes privados.'
    );
  }

  public async getClubLeaderboard(limit: number = 50): Promise<any[]> {
    try {
      const res = await this.callRpc<any[]>('get_club_leaderboard', { p_limit: limit });
      return Array.isArray(res) ? res : [];
    } catch {
      return [];
    }
  }

  public async fetchClubsDirectory(query?: string): Promise<any[]> {
    try {
      const headers = this.buildHeaders(undefined, Boolean(this.serviceRoleKey));
      let url = `${this.supabaseUrl}/rest/v1/clubs?select=id,name,acronym,crest_id,primary_color,secondary_color,accent_color,description,club_elo,matches_played,wins&order=club_elo.desc&limit=50`;
      if (query && query.trim()) {
        const clean = encodeURIComponent(`%${query.trim()}%`);
        url += `&or=(name.ilike.${clean},acronym.ilike.${clean})`;
      }
      const res = await fetchWithTimeout(url, { headers }, getUpstreamHttpTimeoutMs());
      if (!res.ok) return [];
      const parsed = await safeParseJson<any[]>(res);
      return parsed.ok && Array.isArray(parsed.data) ? parsed.data : [];
    } catch {
      return [];
    }
  }

  public async fetchUserClubMembership(
    userId: string,
    accessToken?: string | null
  ): Promise<UserClubMembership | null> {
    const cleanUserId = String(userId || '').trim();
    if (!cleanUserId) return null;

    const now = Date.now();
    const cached = this.clubMembershipCache.get(cleanUserId);
    if (cached) {
      if (now < cached.expiresAt) {
        this.clubMembershipCache.delete(cleanUserId);
        this.clubMembershipCache.set(cleanUserId, cached);
        return cached.membership ? { ...cached.membership } : null;
      }
      this.clubMembershipCache.delete(cleanUserId);
    }

    const inFlight = this.inFlightClubMembership.get(cleanUserId);
    if (inFlight) {
      const shared = await inFlight;
      return shared ? { ...shared } : null;
    }

    const task = (async (): Promise<UserClubMembership | null> => {
      try {
        const headers = this.buildHeaders(this.normalizeBearer(accessToken), Boolean(this.serviceRoleKey));
        const res = await fetchWithTimeout(
          `${this.supabaseUrl}/rest/v1/club_members?user_id=eq.${encodeURIComponent(cleanUserId)}&select=club_id,role&limit=1`,
          { headers },
          getUpstreamHttpTimeoutMs()
        );
        if (!res.ok) return null;
        const parsed = await safeParseJson<Array<{ club_id?: string; role?: string }>>(res);
        if (!parsed.ok || !Array.isArray(parsed.data)) return null;
        const row = parsed.data[0];
        const membership: UserClubMembership | null = row?.club_id
          ? { clubId: String(row.club_id), role: String(row.role || 'member') }
          : null;
        this.setBoundedCacheEntry(
          this.clubMembershipCache,
          cleanUserId,
          { membership, expiresAt: Date.now() + CLUB_MEMBERSHIP_CACHE_TTL_MS },
          CLUB_MEMBERSHIP_CACHE_MAX_ENTRIES
        );
        return membership ? { ...membership } : null;
      } catch {
        return null;
      } finally {
        this.inFlightClubMembership.delete(cleanUserId);
      }
    })();

    this.inFlightClubMembership.set(cleanUserId, task);
    return task;
  }

  public async fetchMyClubState(accessToken: string | null | undefined): Promise<{
    success: boolean;
    club: any | null;
    myRole: string | null;
    members: any[];
    announcements: any[];
    invites: any[];
  }> {
    const profile = await this.verifySession(accessToken);
    if (!profile) {
      return { success: false, club: null, myRole: null, members: [], announcements: [], invites: [] };
    }
    const headers = this.buildHeaders(accessToken ?? undefined, Boolean(this.serviceRoleKey));
    const uid = encodeURIComponent(profile.id);
    try {
      const [invRes, memRes] = await Promise.all([
        fetchWithTimeout(
          `${this.supabaseUrl}/rest/v1/club_invites?invitee_id=eq.${uid}&status=eq.pending&select=id,club_id,created_at`,
          { headers },
          getUpstreamHttpTimeoutMs()
        ),
        fetchWithTimeout(
          `${this.supabaseUrl}/rest/v1/club_members?user_id=eq.${uid}&select=club_id,role&limit=1`,
          { headers },
          getUpstreamHttpTimeoutMs()
        )
      ]);

      const [parsedInvites, parsedMem] = await Promise.all([
        invRes.ok ? safeParseJson<any[]>(invRes) : Promise.resolve(null),
        memRes.ok ? safeParseJson<any[]>(memRes) : Promise.resolve(null)
      ]);

      const rawInvites = parsedInvites?.ok && Array.isArray(parsedInvites.data) ? parsedInvites.data : [];
      const myMemRows = parsedMem?.ok && Array.isArray(parsedMem.data) ? parsedMem.data : [];

      if (memRes.ok && parsedMem?.ok && Array.isArray(parsedMem.data)) {
        const membership: UserClubMembership | null = myMemRows[0]?.club_id
          ? { clubId: String(myMemRows[0].club_id), role: String(myMemRows[0].role || 'member') }
          : null;
        this.setBoundedCacheEntry(
          this.clubMembershipCache,
          profile.id,
          { membership, expiresAt: Date.now() + CLUB_MEMBERSHIP_CACHE_TTL_MS },
          CLUB_MEMBERSHIP_CACHE_MAX_ENTRIES
        );
      }

      const uniqueInviteClubIds = Array.from(
        new Set(rawInvites.map((inv) => String(inv?.club_id || '').trim()).filter(Boolean))
      );
      const fetchInviteClubsTask = async (): Promise<Map<string, any>> => {
        const clubMap = new Map<string, any>();
        if (uniqueInviteClubIds.length === 0) return clubMap;
        const inClause = uniqueInviteClubIds.map((id) => encodeURIComponent(id)).join(',');
        const cRes = await fetchWithTimeout(
          `${this.supabaseUrl}/rest/v1/clubs?id=in.(${inClause})&select=id,name,acronym,crest_id,primary_color,accent_color`,
          { headers },
          getUpstreamHttpTimeoutMs()
        );
        const parsedClubs = cRes.ok ? await safeParseJson<any[]>(cRes) : null;
        const cRows = parsedClubs?.ok && Array.isArray(parsedClubs.data) ? parsedClubs.data : [];
        for (const c of cRows) {
          if (c?.id !== undefined && c?.id !== null) {
            clubMap.set(String(c.id), c);
          }
        }
        return clubMap;
      };

      if (!myMemRows[0]) {
        const inviteClubMap = await fetchInviteClubsTask();
        const invites = rawInvites.map((inv) => ({
          ...inv,
          club: inviteClubMap.get(String(inv?.club_id || '')) ?? null
        }));
        return { success: true, club: null, myRole: null, members: [], announcements: [], invites };
      }

      const clubId = myMemRows[0].club_id;
      const myRole = myMemRows[0].role;

      const [inviteClubMap, clubRes, membersRes, annRes] = await Promise.all([
        fetchInviteClubsTask(),
        fetchWithTimeout(
          `${this.supabaseUrl}/rest/v1/clubs?id=eq.${encodeURIComponent(clubId)}&select=*&limit=1`,
          { headers },
          getUpstreamHttpTimeoutMs()
        ),
        fetchWithTimeout(
          `${this.supabaseUrl}/rest/v1/club_members?club_id=eq.${encodeURIComponent(clubId)}&select=user_id,role,joined_at`,
          { headers },
          getUpstreamHttpTimeoutMs()
        ),
        fetchWithTimeout(
          `${this.supabaseUrl}/rest/v1/club_announcements?club_id=eq.${encodeURIComponent(clubId)}&order=created_at.desc&limit=10`,
          { headers },
          getUpstreamHttpTimeoutMs()
        )
      ]);

      const invites = rawInvites.map((inv) => ({
        ...inv,
        club: inviteClubMap.get(String(inv?.club_id || '')) ?? null
      }));

      const [parsedClubRows, parsedMemList, parsedAnn] = await Promise.all([
        clubRes.ok ? safeParseJson<any[]>(clubRes) : Promise.resolve(null),
        membersRes.ok ? safeParseJson<any[]>(membersRes) : Promise.resolve(null),
        annRes.ok ? safeParseJson<any[]>(annRes) : Promise.resolve(null)
      ]);
      const clubRows = parsedClubRows?.ok && Array.isArray(parsedClubRows.data) ? parsedClubRows.data : [];
      const memList = parsedMemList?.ok && Array.isArray(parsedMemList.data) ? parsedMemList.data : [];
      const announcements = parsedAnn?.ok && Array.isArray(parsedAnn.data) ? parsedAnn.data : [];

      const memberIds = memList.map((m) => m.user_id);
      const profMap = new Map<string, any>();
      if (memberIds.length > 0) {
        const pRes = await fetchWithTimeout(
          `${this.supabaseUrl}/rest/v1/profiles?id=in.(${memberIds.map(encodeURIComponent).join(',')})&select=id,username,avatar_url,avatar_preset_id,equipped_frame_id,equipped_tag_id,level,prestige`,
          { headers: this.buildHeaders(undefined, Boolean(this.serviceRoleKey)) },
          getUpstreamHttpTimeoutMs()
        );
        if (pRes.ok) {
          const parsedProfs = await safeParseJson<any[]>(pRes);
          const pRows = parsedProfs.ok && Array.isArray(parsedProfs.data) ? parsedProfs.data : [];
          for (const pr of pRows) profMap.set(pr.id, pr);
        }
      }

      const members = memList.map((m) => {
        const pr = profMap.get(m.user_id);
        return {
          userId: m.user_id,
          role: m.role,
          joinedAt: m.joined_at,
          username: pr?.username || 'Miembro',
          avatarUrl: pr?.avatar_url ?? null,
          avatarPresetId: pr?.avatar_preset_id ?? 'preset_cyber_01',
          equippedFrameId: pr?.equipped_frame_id ?? 'frame_default',
          equippedTagId: pr?.equipped_tag_id ?? null,
          level: Number(pr?.level ?? 1),
          prestige: Number(pr?.prestige ?? 0)
        };
      });

      return { success: true, club: clubRows[0] ?? null, myRole, members, announcements, invites };
    } catch {
      return { success: false, club: null, myRole: null, members: [], announcements: [], invites: [] };
    }
  }

  public async createClub(
    accessToken: string | null | undefined,
    payload: {
      name: string;
      acronym: string;
      crestId?: string;
      primaryColor?: string;
      secondaryColor?: string;
      accentColor?: string;
      description?: string;
    }
  ) {
    const res = await this.callSafeRpc<any>(
      'create_club',
      {
        p_name: payload.name,
        p_acronym: payload.acronym,
        p_crest_id: payload.crestId ?? 'crest_cyber',
        p_primary_color: payload.primaryColor ?? '#00e5ff',
        p_secondary_color: payload.secondaryColor ?? '#0f172a',
        p_accent_color: payload.accentColor ?? '#ffd700',
        p_description: payload.description ?? ''
      },
      accessToken,
      'No se pudo fundar el club.'
    );
    if (res?.success) {
      this.invalidateClubMembershipForToken(accessToken);
    }
    return res;
  }

  public async inviteToClub(accessToken: string | null | undefined, targetUserId: string) {
    return this.callSafeRpc<any>('invite_to_club', { p_target_user_id: targetUserId }, accessToken, 'No se pudo invitar.');
  }

  public async respondClubInvite(accessToken: string | null | undefined, inviteId: string, accept: boolean) {
    const res = await this.callSafeRpc<any>(
      'respond_club_invite',
      { p_invite_id: inviteId, p_accept: accept },
      accessToken,
      'No se pudo responder la invitación.'
    );
    if (res?.success) {
      this.invalidateClubMembershipForToken(accessToken);
    }
    return res;
  }

  public async saveUserKits(
    accessToken: string | null | undefined,
    localKit: Record<string, unknown> | null | undefined,
    visitorKit: Record<string, unknown> | null | undefined
  ): Promise<{
    success: boolean;
    localKit?: Record<string, unknown> | null;
    visitorKit?: Record<string, unknown> | null;
    error?: string;
  }> {
    if (!accessToken) {
      return { success: false, error: 'Sesión requerida para guardar equipaciones.' };
    }
    const res = await this.callSafeRpc<any>(
      'save_user_kits',
      {
        p_local_kit: localKit ?? null,
        p_visitor_kit: visitorKit ?? null
      },
      accessToken,
      'No se pudieron guardar las equipaciones en la nube.'
    );
    if (!res?.success) {
      return {
        success: false,
        error: res?.error || 'No se pudieron guardar las equipaciones en la nube.'
      };
    }
    return {
      success: true,
      localKit: res.local_kit ?? localKit ?? null,
      visitorKit: res.visitor_kit ?? visitorKit ?? null
    };
  }

  public async updateClubIdentity(
    accessToken: string | null | undefined,
    payload: {
      description?: string | null;
      crestId?: string | null;
      primaryColor?: string | null;
      secondaryColor?: string | null;
      accentColor?: string | null;
      outlineColor?: string | null;
      kitHome?: Record<string, unknown> | null;
      kitAway?: Record<string, unknown> | null;
    }
  ) {
    return this.callSafeRpc<any>(
      'update_club_identity',
      {
        p_description: payload.description ?? null,
        p_crest_id: payload.crestId ?? null,
        p_primary_color: payload.primaryColor ?? null,
        p_secondary_color: payload.secondaryColor ?? null,
        p_accent_color: payload.accentColor ?? null,
        p_outline_color: payload.outlineColor ?? null,
        p_kit_home: payload.kitHome ?? null,
        p_kit_away: payload.kitAway ?? null
      },
      accessToken,
      'No se pudo actualizar la identidad del club.'
    );
  }

  public async promoteClubMember(
    accessToken: string | null | undefined,
    targetUserId: string,
    role: 'captain' | 'member'
  ) {
    const res = await this.callSafeRpc<any>(
      'promote_club_member',
      { p_target_user_id: targetUserId, p_role: role },
      accessToken,
      'No se pudo actualizar el cargo.'
    );
    if (res?.success) {
      this.invalidateClubMembershipCache(targetUserId);
    }
    return res;
  }

  public async leaveOrKickClubMember(
    accessToken: string | null | undefined,
    targetUserId?: string | null
  ) {
    const rpcRes = await this.callSafeRpc<any>(
      'leave_or_kick_club_member',
      { p_target_user_id: targetUserId ?? null },
      accessToken,
      'LEAVE_OR_KICK_RPC_FAILED'
    );
    if (rpcRes?.success) {
      if (targetUserId) {
        this.invalidateClubMembershipCache(targetUserId);
      } else {
        this.invalidateClubMembershipForToken(accessToken);
      }
      return rpcRes;
    }
    if (!accessToken || !String(rpcRes?.error || '').includes('Could not find the function')) {
      return rpcRes;
    }
    const prof = await this.verifySession(accessToken);
    if (!prof) return { success: false, error: 'No autenticado.' };
    const uid = targetUserId || prof.id;
    try {
      const res = await fetchWithTimeout(
        `${this.supabaseUrl}/rest/v1/club_members?user_id=eq.${encodeURIComponent(uid)}`,
        {
          method: 'DELETE',
          headers: this.buildHeaders(accessToken, Boolean(this.serviceRoleKey))
        },
        getUpstreamHttpTimeoutMs()
      );
      if (res.ok) {
        this.invalidateClubMembershipCache(uid);
        return { success: true };
      }
      return { success: false, error: 'No se pudo completar la operación.' };
    } catch (err: any) {
      return { success: false, error: err?.message || 'Error en miembro de club.' };
    }
  }

  public async postClubAnnouncement(
    accessToken: string | null | undefined,
    title: string,
    content: string
  ): Promise<{ success: boolean; error?: string }> {
    const profile = await this.verifySession(accessToken);
    if (!profile) return { success: false, error: 'No autenticado.' };
    const membership = await this.fetchUserClubMembership(profile.id, accessToken);
    if (!membership?.clubId || (membership.role !== 'president' && membership.role !== 'captain')) {
      return { success: false, error: 'Solo Presidente o Capitanes pueden fijar anuncios.' };
    }
    try {
      const res = await fetchWithTimeout(
        `${this.supabaseUrl}/rest/v1/club_announcements`,
        {
          method: 'POST',
          headers: this.buildHeaders(accessToken ?? undefined, Boolean(this.serviceRoleKey)),
          body: JSON.stringify({
            club_id: membership.clubId,
            author_id: profile.id,
            title: String(title || '').trim().slice(0, 80),
            content: String(content || '').trim().slice(0, 400),
            pinned: true
          })
        },
        getUpstreamHttpTimeoutMs()
      );
      return res.ok ? { success: true } : { success: false, error: 'No se pudo publicar el anuncio.' };
    } catch (err: any) {
      return { success: false, error: err?.message || 'Error publicando anuncio.' };
    }
  }

  public async persistClubMessage(
    clubId: string,
    senderId: string,
    content: string,
    accessToken?: string
  ): Promise<void> {
    try {
      if (this.serviceRoleKey) {
        await fetchWithTimeout(
          `${this.supabaseUrl}/rest/v1/club_messages`,
          {
            method: 'POST',
            headers: { ...this.buildHeaders(undefined, true), Prefer: 'return=minimal' },
            body: JSON.stringify({ club_id: clubId, sender_id: senderId, content })
          },
          getUpstreamHttpTimeoutMs()
        );
        return;
      }
      if (accessToken) {
        await this.callRpc(
          'post_club_chat_message',
          { p_club_id: clubId, p_content: content },
          accessToken,
          false
        );
      }
    } catch {
      // Realtime delivery does not block on DB persistence
    }
  }

  public async fetchClubMessages(accessToken: string | null | undefined, clubId: string): Promise<any[]> {
    try {
      const headers = this.buildHeaders(accessToken ?? undefined, Boolean(this.serviceRoleKey));
      const res = await fetchWithTimeout(
        `${this.supabaseUrl}/rest/v1/club_messages?club_id=eq.${encodeURIComponent(clubId)}&order=created_at.desc&limit=150`,
        { headers },
        getUpstreamHttpTimeoutMs()
      );
      if (!res.ok) return [];
      const parsed = await safeParseJson<any[]>(res);
      if (!parsed.ok || !Array.isArray(parsed.data)) return [];
      const rows = parsed.data.reverse();
      return rows;
    } catch {
      return [];
    }
  }

  public async sendDirectMessage(
    accessToken: string | null | undefined,
    receiverId: string,
    content: string
  ) {
    return this.callSafeRpc<any>(
      'send_direct_message',
      { p_receiver_id: receiverId, p_content: content },
      accessToken,
      'No se pudo enviar el mensaje privado.'
    );
  }

  public async fetchDirectMessages(accessToken: string | null | undefined, peerUserId: string): Promise<any[]> {
    const uuidRe = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
    const cleanPeerId = String(peerUserId || '').trim();
    const cleanToken = this.normalizeBearer(accessToken);
    if (!cleanToken || !uuidRe.test(cleanPeerId)) return [];
    const profile = await this.verifySession(cleanToken);
    if (!profile || !uuidRe.test(String(profile.id || '').trim())) return [];
    try {
      const b = encodeURIComponent(cleanPeerId);
      const [rpcRows, peerRes] = await Promise.all([
        this.callRpc<any[]>(
          'get_direct_messages',
          { p_peer_user_id: cleanPeerId, p_limit: 80 },
          cleanToken,
          false
        ),
        fetchWithTimeout(
          `${this.supabaseUrl}/rest/v1/profiles?id=eq.${b}&select=id,username&limit=1`,
          { headers: this.buildHeaders(cleanToken, Boolean(this.serviceRoleKey)) },
          getUpstreamHttpTimeoutMs()
        )
      ]);
      if (!Array.isArray(rpcRows)) return [];
      const parsedPeer = peerRes.ok ? await safeParseJson<any[]>(peerRes) : null;
      const peerRows = parsedPeer?.ok && Array.isArray(parsedPeer.data) ? parsedPeer.data : [];
      const peerUsername = String(peerRows[0]?.username || 'Jugador');
      const rows = [...rpcRows].reverse();
      return rows.map((r) => ({
        ...r,
        senderUsername: String(r.sender_id) === profile.id ? profile.username : peerUsername
      }));
    } catch {
      return [];
    }
  }

  public async fetchDirectMessageConversations(accessToken: string | null | undefined): Promise<{
    success: boolean;
    threadsByPeerId: Record<string, Array<{ id: string; senderId: string; senderUsername: string; receiverId: string; content: string; createdAt: number }>>;
    usernamesById: Record<string, string>;
  }> {
    const profile = await this.verifySession(accessToken);
    if (!profile) {
      return { success: false, threadsByPeerId: {}, usernamesById: {} };
    }
    try {
      const uid = encodeURIComponent(profile.id);
      const headers = this.buildHeaders(accessToken ?? undefined, Boolean(this.serviceRoleKey));
      const res = await fetchWithTimeout(
        `${this.supabaseUrl}/rest/v1/direct_messages?or=(sender_id.eq.${uid},receiver_id.eq.${uid})&order=created_at.desc&limit=150`,
        { headers },
        getUpstreamHttpTimeoutMs()
      );
      if (!res.ok) {
        return { success: false, threadsByPeerId: {}, usernamesById: {} };
      }
      const parsedRows = await safeParseJson<any[]>(res);
      if (!parsedRows.ok || !Array.isArray(parsedRows.data)) {
        return { success: false, threadsByPeerId: {}, usernamesById: {} };
      }
      const rows = parsedRows.data.reverse();
      const peerIds = Array.from(
        new Set(rows.map((r) => (String(r.sender_id) === profile.id ? String(r.receiver_id) : String(r.sender_id))))
      );
      const usernamesById: Record<string, string> = {};
      if (peerIds.length > 0) {
        const pRes = await fetchWithTimeout(
          `${this.supabaseUrl}/rest/v1/profiles?id=in.(${peerIds.map(encodeURIComponent).join(',')})&select=id,username`,
          { headers },
          getUpstreamHttpTimeoutMs()
        );
        if (pRes.ok) {
          const parsedProfiles = await safeParseJson<any[]>(pRes);
          const pRows = parsedProfiles.ok && Array.isArray(parsedProfiles.data) ? parsedProfiles.data : [];
          for (const pr of pRows) {
            usernamesById[String(pr.id)] = String(pr.username || 'Jugador');
          }
        }
      }
      const threadsByPeerId: Record<
        string,
        Array<{ id: string; senderId: string; senderUsername: string; receiverId: string; content: string; createdAt: number }>
      > = {};
      for (const r of rows) {
        const senderId = String(r.sender_id);
        const receiverId = String(r.receiver_id);
        const peerId = senderId === profile.id ? receiverId : senderId;
        if (!threadsByPeerId[peerId]) threadsByPeerId[peerId] = [];
        threadsByPeerId[peerId]!.push({
          id: String(r.id),
          senderId,
          senderUsername: senderId === profile.id ? profile.username : (usernamesById[peerId] || 'Jugador'),
          receiverId,
          content: String(r.content || ''),
          createdAt: Date.parse(r.created_at) || Date.now()
        });
      }
      return { success: true, threadsByPeerId, usernamesById };
    } catch {
      return { success: false, threadsByPeerId: {}, usernamesById: {} };
    }
  }
}

export const authService = new AuthService();
