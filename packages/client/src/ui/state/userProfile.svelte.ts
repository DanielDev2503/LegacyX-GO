/**
 * userProfile.svelte.ts
 * Estado reactivo Svelte 5 ($state, $derived) para Cuentas Oficiales, Invitados (inv_),
 * Roles (superadmin, representante, jugador), Sesión JWT y Rankings Globales en Supabase.
 */

import { gameUI, type BallSkinType, type TeamKitConfig } from './gameUI.svelte.js';
import { normalizePitchDesignId } from '../../renderer/pitchDesigns.js';
import { PLAY_PATH, isEmbeddedAppRuntime } from '../../routing/appRoutes.js';
import { getPublicWebOrigin, resolveApiUrl } from '../../net/apiBase.js';
import { openInAppBrowser } from '../../controllers/MobileRuntime.js';
import { syncPlayGamesProgress } from '../../native/playGames.js';
import type { LxrReplayFile } from '../../recorder/MatchRecorder.svelte.js';
import {
  AVATAR_MAX_BYTES,
  canUploadCustomAvatar,
  computeLevelProgress,
  evaluateNewUnlocks,
  type LevelProgressInfo
} from '../utils/progression.js';
import {
  ALL_COSMETIC_CATALOG,
  FRAME_CATALOG,
  TAG_CATALOG,
  getDailyMissionsForDate,
  type DailyMissionTemplate
} from '../config/cosmeticsCatalog.js';

export type UserRole = 'superadmin' | 'representante' | 'jugador';
export type LeaderboardCategory = 'elo' | 'goals' | 'assists' | 'saves';
export const LEADERBOARD_CATEGORIES: readonly LeaderboardCategory[] = [
  'elo',
  'goals',
  'assists',
  'saves'
] as const;

export interface UserReplayRow {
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
  file_size_bytes: number;
  created_at: string;
}

export interface PlayerRankingStats {
  matchesPlayed: number;
  wins: number;
  losses: number;
  draws: number;
  goals: number;
  assists: number;
  saves: number;
  mvpCount: number;
}

export interface LeaderboardEntry {
  position: number;
  playerId: string;
  username: string;
  metricValue: number;
  elo: number;
  avatarUrl?: string | null;
  avatarPresetId?: string;
  equippedFrameId?: string;
  equippedTagId?: string | null;
  level?: number;
  prestige?: number;
}

export interface DailyMissionState extends DailyMissionTemplate {
  progress: number;
  claimed: boolean;
}

export interface UserNotification {
  id: string;
  title: string;
  body: string;
  createdAt: number;
  read: boolean;
  kind?: 'level_up' | 'unlock' | 'mission' | 'system';
}

export interface PersonalRankSummary {
  position: number;
  elo: number;
  goals: number;
  assists: number;
  saves: number;
}

export const AUTH_SESSION_STORAGE_KEY = 'legacyx_auth_session_v1';
export const GUEST_MODE_STORAGE_KEY = 'legacyx_is_guest_v1';
export const SINGLE_SESSION_CHANNEL = 'legacyx_single_session_v1';
export const SESSION_CLAIM_STORAGE_KEY = 'legacyx_active_session_claim_v1';

const DEFAULT_SUPABASE_URL = 'https://jeopwutoxmaagxlebpsl.supabase.co';
const DEFAULT_SUPABASE_PUBLISHABLE_KEY = 'sb_publishable_YLPCQO9kz0l9oFkuEPIXow_uRebEaEf';

function getEnvVar(name: string, fallback: string): string {
  try {
    const meta = (import.meta as any)?.env;
    if (meta && typeof meta[name] === 'string' && meta[name].trim()) {
      return meta[name].trim();
    }
  } catch {
    // Ignorar entorno fuera de Vite
  }
  return fallback;
}

export function formatGuestNickname(raw: string): string {
  const stripped = raw
    .trim()
    .replace(/^(inv_)+/i, '')
    .replace(/\s+/g, '_')
    .replace(/[^\p{L}\p{N}_\-]/gu, '')
    .slice(0, 18);
  const clean = stripped.length > 0 ? stripped : 'Jugador';
  return `inv_${clean}`;
}

export function validateAccountUsername(raw: string): { valid: boolean; error?: string } {
  const trimmed = raw.trim();
  if (trimmed.length < 3 || trimmed.length > 15) {
    return { valid: false, error: 'El usuario debe tener entre 3 y 15 caracteres.' };
  }
  if (/^inv_/i.test(trimmed)) {
    return { valid: false, error: 'El prefijo inv_ está reservado exclusivamente para invitados.' };
  }
  if (!/^[a-zA-Z0-9_.-]{3,15}$/.test(trimmed)) {
    return {
      valid: false,
      error: 'Solo se permiten letras, números, puntos, guiones y guiones bajos.'
    };
  }
  return { valid: true };
}

function decodeJwtExpirationMs(token: string | null): number | null {
  if (!token || typeof token !== 'string') return null;
  const parts = token.split('.');
  if (parts.length !== 3 || !parts[1]) return null;
  try {
    const normalized = parts[1].replace(/-/g, '+').replace(/_/g, '/');
    const padLength = (4 - (normalized.length % 4)) % 4;
    const padded = normalized + '='.repeat(padLength);
    const decoded =
      typeof atob === 'function'
        ? atob(padded)
        : Buffer.from(padded, 'base64').toString('utf8');
    const payload = JSON.parse(decoded) as { exp?: unknown };
    return typeof payload.exp === 'number' && Number.isFinite(payload.exp)
      ? payload.exp * 1000
      : null;
  } catch {
    return null;
  }
}

class UserProfileStore {
  public isAuthenticated = $state<boolean>(false);
  public isGuest = $state<boolean>(true);
  public jwt = $state<string | null>(null);
  public refreshToken = $state<string | null>(null);
  public id = $state<string | null>(null);
  public username = $state<string>('');
  public displayName = $state<string>('');
  public email = $state<string>('');
  public role = $state<UserRole>('jugador');
  public isVerified = $state<boolean>(false);
  public nameChanged = $state<boolean>(false);
  public elo = $state<number>(1000);
  public avatarUrl = $state<string | null>(null);
  public avatarPresetId = $state<string>('preset_cyber_01');
  public avatarUpdatedAt = $state<string | null>(null);
  public xp = $state<number>(0);
  public level = $state<number>(1);
  public prestige = $state<number>(0);
  public coins = $state<number>(0);
  public equippedFrameId = $state<string>('frame_default');
  public equippedTagId = $state<string | null>(null);
  public equippedTurboId = $state<string>('turbo_classic');
  public equippedMagnusId = $state<string>('magnus_cyan');
  public equippedExplosionId = $state<string>('explosion_cyber_wave');
  public equippedBallId = $state<string>('classic');
  public equippedPitchId = $state<string>('pitch_cyber_default');
  public allowDmFrom = $state<'all' | 'friends' | 'none'>('friends');
  public inventoryIds = $state<string[]>([]);
  public dailyMissions = $state<DailyMissionState[]>(
    getDailyMissionsForDate(new Date().toISOString().slice(0, 10)).map((m) => ({
      ...m,
      progress: 0,
      claimed: false
    }))
  );
  public achievements = $state<string[]>([]);
  public notifications = $state<UserNotification[]>([]);
  public userReplays = $state<UserReplayRow[]>([]);
  public isLoadingReplays = $state<boolean>(false);
  public stats = $state<PlayerRankingStats>({
    matchesPlayed: 0,
    wins: 0,
    losses: 0,
    draws: 0,
    goals: 0,
    assists: 0,
    saves: 0,
    mvpCount: 0
  });

  // Flujo de Gatekeeper y Verificación de 6 Dígitos
  public gatekeeperTab = $state<'login' | 'register' | 'verify'>('login');
  public pendingVerificationEmail = $state<string>('');
  public devVerificationCodeHint = $state<string | null>(null);
  private pendingPasswordCache: string = '';

  // Estado de UI
  public isLoading = $state<boolean>(false);
  public authError = $state<string | null>(null);
  public authNotice = $state<string | null>(null);
  public kitsCloudSyncStatus = $state<'idle' | 'saving' | 'saved' | 'error'>('idle');
  public kitsCloudSyncError = $state<string | null>(null);
  private kitsSaveTimer: ReturnType<typeof setTimeout> | null = null;
  private pendingKitsPayload: { localKit: TeamKitConfig; visitorKit: TeamKitConfig } | null = null;

  // Leaderboard Global en el Lobby (caché instantáneo por categoría)
  public leaderboardCategory = $state<LeaderboardCategory>('elo');
  public leaderboard = $state<LeaderboardEntry[]>([]);
  public personalRank = $state<PersonalRankSummary | null>(null);
  public isLeaderboardLoading = $state<boolean>(false);
  public leaderboardByCategory = $state<Record<LeaderboardCategory, LeaderboardEntry[]>>({
    elo: [],
    goals: [],
    assists: [],
    saves: []
  });
  public leaderboardLoadedByCategory = $state<Record<LeaderboardCategory, boolean>>({
    elo: false,
    goals: false,
    assists: false,
    saves: false
  });
  public personalRankByCategory = $state<Record<LeaderboardCategory, PersonalRankSummary | null>>({
    elo: null,
    goals: null,
    assists: null,
    saves: null
  });
  public activeSeasonId = $state<string>('preseason');
  public activeSeasonName = $state<string>('PRE-TEMPORADA');
  public seasonLeaderboardByCategory = $state<Record<LeaderboardCategory, LeaderboardEntry[]>>({
    elo: [],
    goals: [],
    assists: [],
    saves: []
  });
  public seasonLeaderboardLoadedByCategory = $state<Record<LeaderboardCategory, boolean>>({
    elo: false,
    goals: false,
    assists: false,
    saves: false
  });
  public personalSeasonRankByCategory = $state<Record<LeaderboardCategory, PersonalRankSummary | null>>({
    elo: null,
    goals: null,
    assists: null,
    saves: null
  });

  public readonly canCreateRanked = $derived(
    !this.isGuest &&
      this.isAuthenticated &&
      this.isVerified &&
      (this.role === 'representante' || this.role === 'superadmin')
  );

  public readonly canJoinRanked = $derived(
    !this.isGuest && this.isAuthenticated && this.isVerified
  );

  public readonly levelProgress = $derived<LevelProgressInfo>(computeLevelProgress(this.xp));

  public readonly unreadNotificationCount = $derived(
    this.notifications.filter((n) => !n.read).length
  );

  public readonly unlockedCosmeticSet = $derived.by(() => {
    const set = new Set<string>(this.inventoryIds);
    for (const item of ALL_COSMETIC_CATALOG) {
      if (item.unlockSource === 'free') set.add(item.id);
    }
    if (this.isAuthenticated && !this.isGuest && this.isVerified) {
      const autoUnlocked = evaluateNewUnlocks(this.stats, this.level, this.prestige, set);
      for (const id of autoUnlocked) set.add(id);
    }
    return set;
  });

  private readonly supabaseUrl = getEnvVar('VITE_SUPABASE_URL', DEFAULT_SUPABASE_URL);
  private readonly supabaseKey = getEnvVar(
    'VITE_SUPABASE_PUBLISHABLE_KEY',
    DEFAULT_SUPABASE_PUBLISHABLE_KEY
  );
  private refreshInFlight: Promise<string | null> | null = null;
  private leaderboardFetchedAt: Record<LeaderboardCategory, number> = {
    elo: 0,
    goals: 0,
    assists: 0,
    saves: 0
  };
  private seasonLeaderboardFetchedAt: Record<LeaderboardCategory, number> = {
    elo: 0,
    goals: 0,
    assists: 0,
    saves: 0
  };
  private seasonLeaderboardInFlight: Partial<Record<LeaderboardCategory, Promise<void>>> = {};
  private leaderboardInFlight: Partial<Record<LeaderboardCategory, Promise<void>>> = {};
  private personalRankInFlightByCategory: Partial<
    Record<LeaderboardCategory, Promise<PersonalRankSummary | null>>
  > = {};
  private serverLeaderboardApiAvailable: boolean | null = null;
  private static readonly LEADERBOARD_TTL_MS = 45_000;
  private readonly tabSessionId: string =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID()
      : `tab_${Math.random().toString(36).slice(2, 10)}_${Date.now().toString(36)}`;
  private sessionChannel: BroadcastChannel | null = null;
  private suppressClaimHandling: boolean = false;
  public onUsernameChanged: ((newUsername: string) => void) | null = null;
  public onSessionReplaced: ((message: string) => void) | null = null;

  constructor() {
    gameUI.setAuthStatusReader(() => Boolean(this.isAuthenticated && !this.isGuest));
    this.initSingleSessionSync();
    this.loadPersistedSession();
    void this.handleOAuthRedirect();
  }

  private initSingleSessionSync(): void {
    if (typeof window === 'undefined') return;
    if (typeof BroadcastChannel === 'function') {
      try {
        this.sessionChannel = new BroadcastChannel(SINGLE_SESSION_CHANNEL);
        this.sessionChannel.onmessage = (ev: MessageEvent) => {
          const data = ev?.data;
          if (
            data?.type === 'SESSION_CLAIM' &&
            typeof data.userId === 'string' &&
            data.tabSessionId !== this.tabSessionId
          ) {
            this.handleExternalSessionClaim(data.userId);
          }
        };
      } catch {
        this.sessionChannel = null;
      }
    }
    window.addEventListener('storage', (ev: StorageEvent) => {
      if (ev.key !== SESSION_CLAIM_STORAGE_KEY || !ev.newValue) return;
      try {
        const parsed = JSON.parse(ev.newValue) as { userId?: string; tabSessionId?: string };
        if (parsed?.userId && parsed.tabSessionId && parsed.tabSessionId !== this.tabSessionId) {
          this.handleExternalSessionClaim(parsed.userId);
        }
      } catch {
        // Ignore storage claim parse errors
      }
    });
  }

  private handleExternalSessionClaim(claimedUserId: string): void {
    if (this.suppressClaimHandling) return;
    if (this.isAuthenticated && !this.isGuest && this.id && this.id === claimedUserId) {
      this.evictReplacedSession('Tu cuenta inició sesión en otro dispositivo o pestaña.', false);
    }
  }

  private broadcastSessionClaim(userId: string): void {
    if (!userId || typeof window === 'undefined') return;
    this.suppressClaimHandling = true;
    try {
      const payload = {
        type: 'SESSION_CLAIM',
        userId,
        tabSessionId: this.tabSessionId,
        at: Date.now()
      };
      this.sessionChannel?.postMessage(payload);
      if (typeof localStorage !== 'undefined') {
        localStorage.setItem(SESSION_CLAIM_STORAGE_KEY, JSON.stringify(payload));
      }
    } catch {
      // Ignore BroadcastChannel/storage errors
    } finally {
      this.suppressClaimHandling = false;
    }
  }

  public getSupabaseUrl(): string {
    return this.supabaseUrl;
  }

  public loginWithGoogle(): void {
    if (typeof window === 'undefined') return;
    let isNative = false;
    try {
      const cap = (globalThis as { Capacitor?: { isNativePlatform?: () => boolean } }).Capacitor;
      isNative = Boolean(cap?.isNativePlatform?.());
    } catch {
      isNative = false;
    }

    if (isNative) {
      const bridgeStartUrl = `${getPublicWebOrigin()}${PLAY_PATH}?native_oauth=start`;
      void openInAppBrowser(bridgeStartUrl).then((opened) => {
        if (!opened) {
          window.location.href = `${this.supabaseUrl}/auth/v1/authorize?provider=google&redirect_to=${encodeURIComponent(`${getPublicWebOrigin()}${PLAY_PATH}`)}`;
        }
      });
      return;
    }

    const redirectUrl = isEmbeddedAppRuntime()
      ? `${getPublicWebOrigin()}${PLAY_PATH}`
      : `${window.location.origin}${PLAY_PATH}`;
    window.location.href = `${this.supabaseUrl}/auth/v1/authorize?provider=google&redirect_to=${encodeURIComponent(redirectUrl)}`;
  }

  private async completeOAuthSession(accessToken: string, refreshToken: string | null): Promise<boolean> {
    const userRes = await fetch(`${this.supabaseUrl}/auth/v1/user`, {
      headers: this.supabaseHeaders(accessToken)
    });
    if (!userRes.ok) return false;
    const userData = await userRes.json();
    const userId = userData?.id;
    if (!userId) return false;

    let profile: any = null;
    for (let attempt = 0; attempt < 4; attempt++) {
      const pRes = await this.fetchOwnProfileRow(userId, accessToken);
      if (pRes.ok) {
        const rows = await pRes.json();
        profile = Array.isArray(rows) ? rows[0] : null;
        if (profile) break;
      }
      await new Promise((r) => setTimeout(r, 250));
    }

    if (!profile) return false;

    const rankRes = await fetch(
      `${this.supabaseUrl}/rest/v1/player_rankings?player_id=eq.${encodeURIComponent(userId)}&select=*`,
      { headers: this.supabaseHeaders(accessToken) }
    );
    const ranks = rankRes.ok ? await rankRes.json() : [];
    const ranking = Array.isArray(ranks) ? ranks[0] : {};

    this.applyServerProfilePayload({
      profile,
      ranking,
      session: { access_token: accessToken, refresh_token: refreshToken }
    });
    void this.fetchLeaderboard(this.leaderboardCategory);
    gameUI.navigateTo('LOBBY');
    return true;
  }

  public async handleOAuthCallbackUrl(rawUrl: string): Promise<boolean> {
    const clean = String(rawUrl || '').trim();
    if (!clean) return false;
    try {
      this.isLoading = true;
      this.authError = null;
      const hashIdx = clean.indexOf('#');
      const queryIdx = clean.indexOf('?');
      const hashStr = hashIdx >= 0 ? clean.slice(hashIdx + 1) : '';
      const queryStr =
        queryIdx >= 0
          ? clean.slice(queryIdx + 1, hashIdx >= 0 && hashIdx > queryIdx ? hashIdx : undefined)
          : '';
      const hashParams = new URLSearchParams(hashStr);
      const queryParams = new URLSearchParams(queryStr);

      const errMsg =
        hashParams.get('error_description') ||
        queryParams.get('error_description') ||
        hashParams.get('error') ||
        queryParams.get('error');
      if (errMsg) {
        this.authError = errMsg.replace(/\+/g, ' ');
        return false;
      }

      const accessToken = hashParams.get('access_token') || queryParams.get('access_token');
      const refreshToken = hashParams.get('refresh_token') || queryParams.get('refresh_token');
      if (!accessToken) return false;

      return await this.completeOAuthSession(accessToken, refreshToken);
    } catch (err) {
      console.warn('[userProfile] Error procesando callback OAuth nativo:', err);
      return false;
    } finally {
      this.isLoading = false;
    }
  }

  public async handleOAuthRedirect(): Promise<boolean> {
    if (typeof window === 'undefined') return false;
    // Defer to PlayShell's native Android OAuth bridge when returning inside Chrome Custom Tabs
    try {
      const cap = (globalThis as { Capacitor?: { isNativePlatform?: () => boolean } }).Capacitor;
      const isNative = Boolean(cap?.isNativePlatform?.());
      if (!isNative) {
        const hasSessionMarker = Boolean(window.sessionStorage?.getItem('legacyx_native_oauth_return'));
        const hasCookieMarker = typeof document !== 'undefined' && document.cookie.includes('legacyx_native_oauth=1');
        const params = new URLSearchParams(window.location.search || '');
        const hasParamMarker = params.get('native_oauth') === '1' || params.get('native_oauth') === 'start';
        if (hasSessionMarker || hasCookieMarker || hasParamMarker) {
          return false;
        }
      }
    } catch {
      // Ignore storage/URL read issues
    }
    const hash = window.location.hash;
    if (!hash || !hash.includes('access_token=')) {
      return false;
    }

    try {
      this.isLoading = true;
      const params = new URLSearchParams(hash.replace(/^#/, ''));
      const accessToken = params.get('access_token');
      const refreshToken = params.get('refresh_token');

      if (!accessToken) return false;

      window.history.replaceState(null, '', window.location.pathname + window.location.search);

      return await this.completeOAuthSession(accessToken, refreshToken);
    } catch (err) {
      console.warn('[userProfile] Error procesando retorno OAuth:', err);
      return false;
    } finally {
      this.isLoading = false;
    }
  }

  private supabaseHeaders(token?: string | null): Record<string, string> {
    return {
      apikey: this.supabaseKey,
      Authorization: `Bearer ${token || this.supabaseKey}`,
      'Content-Type': 'application/json'
    };
  }

  private async fetchOwnProfileRow(userId: string, bearerToken: string): Promise<Response> {
    const ext =
      'id,username,display_name,email,role,is_verified,name_changed,avatar_url,avatar_preset_id,avatar_updated_at,xp,level,prestige,coins,equipped_frame_id,equipped_tag_id,equipped_turbo_id,equipped_magnus_id,equipped_explosion_id,equipped_ball_id,equipped_pitch_id,allow_dm_from,local_kit,visitor_kit';
    const res = await fetch(
      `${this.supabaseUrl}/rest/v1/profiles?id=eq.${encodeURIComponent(userId)}&select=${ext}`,
      { headers: this.supabaseHeaders(bearerToken) }
    );
    if (res.status === 400) {
      const errBody = await res
        .clone()
        .text()
        .catch(() => '');
      if (/column|does not exist|42703/i.test(errBody)) {
        return fetch(
          `${this.supabaseUrl}/rest/v1/profiles?id=eq.${encodeURIComponent(userId)}&select=id,username,display_name,email,role,is_verified,name_changed`,
          { headers: this.supabaseHeaders(bearerToken) }
        );
      }
    }
    return res;
  }

  public setCoinsBalance(nextCoins: number): void {
    this.coins = Math.max(0, Math.floor(Number.isFinite(nextCoins) ? nextCoins : this.coins));
    this.persistSession();
  }

  private persistSession(): void {
    if (typeof localStorage === 'undefined') return;
    try {
      if (this.isAuthenticated && this.jwt && this.id) {
        localStorage.setItem(
          AUTH_SESSION_STORAGE_KEY,
          JSON.stringify({
            jwt: this.jwt,
            refreshToken: this.refreshToken,
            id: this.id,
            username: this.username,
            displayName: this.displayName,
            email: this.email,
            role: this.role,
            isVerified: this.isVerified,
            nameChanged: this.nameChanged,
            elo: this.elo,
            stats: this.stats,
            avatarUrl: this.avatarUrl,
            avatarPresetId: this.avatarPresetId,
            avatarUpdatedAt: this.avatarUpdatedAt,
            xp: this.xp,
            level: this.level,
            prestige: this.prestige,
            coins: this.coins,
            equippedFrameId: this.equippedFrameId,
            equippedTagId: this.equippedTagId,
            equippedTurboId: this.equippedTurboId,
            equippedMagnusId: this.equippedMagnusId,
            equippedExplosionId: this.equippedExplosionId,
            equippedBallId: this.equippedBallId,
            equippedPitchId: this.equippedPitchId,
            allowDmFrom: this.allowDmFrom
          })
        );
        localStorage.setItem(GUEST_MODE_STORAGE_KEY, 'false');
      } else {
        localStorage.removeItem(AUTH_SESSION_STORAGE_KEY);
        localStorage.setItem(GUEST_MODE_STORAGE_KEY, 'true');
      }
    } catch {
      // Ignorar límites de almacenamiento
    }
  }

  public async resolveFreshToken(): Promise<string | null> {
    if (!this.jwt) return null;
    if (this.refreshToken) {
      return await this.ensureValidAccessToken();
    }
    const expMs = decodeJwtExpirationMs(this.jwt);
    if (expMs !== null && expMs <= Date.now()) {
      return await this.ensureValidAccessToken();
    }
    return this.jwt;
  }

  public async ensureValidAccessToken(forceRefresh: boolean = false): Promise<string | null> {
    if (!this.jwt && !this.refreshToken) return null;

    const expMs = decodeJwtExpirationMs(this.jwt);
    if (!forceRefresh && this.jwt && expMs !== null && expMs - Date.now() > 60_000) {
      return this.jwt;
    }

    if (!this.refreshToken) {
      this.clearExpiredSession();
      return null;
    }

    if (this.refreshInFlight) {
      return this.refreshInFlight;
    }

    const currentRefreshToken = this.refreshToken;
    this.refreshInFlight = (async () => {
      try {
        const res = await fetch(`${this.supabaseUrl}/auth/v1/token?grant_type=refresh_token`, {
          method: 'POST',
          headers: {
            apikey: this.supabaseKey,
            'Content-Type': 'application/json'
          },
          body: JSON.stringify({ refresh_token: currentRefreshToken })
        });

        if (!res.ok) {
          if (res.status === 400 || res.status === 401 || res.status === 403) {
            this.clearExpiredSession();
            return null;
          }
          if (expMs !== null && expMs > Date.now() && this.jwt) {
            return this.jwt;
          }
          this.clearExpiredSession();
          return null;
        }

        const data = await res.json().catch(() => ({}));
        const nextAccess = typeof data?.access_token === 'string' ? data.access_token : null;
        if (!nextAccess) {
          this.clearExpiredSession();
          return null;
        }

        this.jwt = nextAccess;
        if (typeof data.refresh_token === 'string' && data.refresh_token.trim()) {
          this.refreshToken = data.refresh_token;
        }
        this.persistSession();
        return this.jwt;
      } catch {
        if (expMs !== null && expMs > Date.now() && this.jwt) {
          return this.jwt;
        }
        this.clearExpiredSession();
        return null;
      } finally {
        this.refreshInFlight = null;
      }
    })();

    return this.refreshInFlight;
  }

  public loadPersistedSession(): void {
    if (typeof localStorage === 'undefined') return;
    try {
      const raw = localStorage.getItem(AUTH_SESSION_STORAGE_KEY);
      if (!raw) {
        this.isGuest = true;
        this.isAuthenticated = false;
        return;
      }
      const parsed = JSON.parse(raw);
      if (parsed && parsed.jwt && parsed.id && parsed.username && parsed.isVerified) {
        const expMs = decodeJwtExpirationMs(parsed.jwt);
        const isExpiredOrMalformed = expMs === null || expMs <= Date.now();
        if (isExpiredOrMalformed && !parsed.refreshToken) {
          localStorage.removeItem(AUTH_SESSION_STORAGE_KEY);
          this.isGuest = true;
          this.isAuthenticated = false;
          return;
        }

        this.jwt = parsed.jwt;
        this.refreshToken = parsed.refreshToken ?? null;
        this.id = parsed.id;
        this.username = parsed.username;
        this.displayName = parsed.displayName ?? parsed.username;
        this.email = parsed.email ?? '';
        this.role = parsed.role ?? 'jugador';
        this.isVerified = Boolean(parsed.isVerified);
        this.nameChanged = Boolean(parsed.nameChanged ?? false);
        this.elo = Number(parsed.elo ?? 1000);
        this.avatarUrl = parsed.avatarUrl ?? null;
        this.avatarPresetId = parsed.avatarPresetId || 'preset_cyber_01';
        this.avatarUpdatedAt = parsed.avatarUpdatedAt ?? null;
        this.xp = Math.max(0, Number(parsed.xp ?? 0));
        this.level = Math.max(1, Number(parsed.level ?? 1));
        this.prestige = Math.max(0, Number(parsed.prestige ?? 0));
        this.coins = Math.max(0, Number(parsed.coins ?? 0));
        this.equippedFrameId = parsed.equippedFrameId || 'frame_default';
        this.equippedTagId = parsed.equippedTagId ?? null;
        this.equippedTurboId = parsed.equippedTurboId || 'turbo_classic';
        this.equippedMagnusId = parsed.equippedMagnusId || 'magnus_cyan';
        this.equippedExplosionId = parsed.equippedExplosionId || 'explosion_cyber_wave';
        this.equippedBallId = parsed.equippedBallId || 'classic';
        this.equippedPitchId = normalizePitchDesignId(parsed.equippedPitchId);
        this.allowDmFrom =
          parsed.allowDmFrom === 'all' || parsed.allowDmFrom === 'none' ? parsed.allowDmFrom : 'friends';
        if (parsed.stats) {
          this.stats = { ...this.stats, ...parsed.stats };
        }
        this.isAuthenticated = true;
        this.isGuest = false;
        gameUI.setPlayerNickname(this.username);
        if (this.id) {
          this.broadcastSessionClaim(this.id);
        }
        if (typeof window !== 'undefined' && typeof fetch === 'function') {
          void this.refreshSessionProfile();
        }
      }
    } catch {
      this.isGuest = true;
      this.isAuthenticated = false;
    }
  }

  public async refreshSessionProfile(): Promise<boolean> {
    if (!this.isAuthenticated || !this.id || typeof fetch !== 'function') {
      return false;
    }

    try {
      let token = await this.ensureValidAccessToken();
      if (!token || !this.id) return false;

      const apiRes = await this.tryServerApi('/api/auth/session', {
        headers: { Authorization: `Bearer ${token}` }
      });
      if (apiRes.handled && apiRes.ok && apiRes.data?.profile) {
        this.applyServerProfilePayload({ profile: apiRes.data.profile });
        return true;
      }

      let pRes = await this.fetchOwnProfileRow(this.id!, token);
      if (pRes.status === 401) {
        const refreshed = await this.ensureValidAccessToken(true);
        if (!refreshed) return false;
        token = refreshed;
        pRes = await this.fetchOwnProfileRow(this.id!, token);
      }
      if (!pRes.ok) return false;

      const rows = await pRes.json().catch(() => null);
      const profile = Array.isArray(rows) ? rows[0] : null;
      if (!profile || !profile.id) return false;

      let ranking: any = undefined;
      try {
        const rankRes = await fetch(
          `${this.supabaseUrl}/rest/v1/player_rankings?player_id=eq.${encodeURIComponent(this.id!)}&select=*`,
          { headers: this.supabaseHeaders(token) }
        );
        if (rankRes.ok) {
          const rankRows = await rankRes.json().catch(() => []);
          if (Array.isArray(rankRows) && rankRows[0]) {
            ranking = rankRows[0];
          }
        }
      } catch {
        // Mantener ranking actual si falla consulta auxiliar
      }

      this.applyServerProfilePayload({ profile, ranking });
      return true;
    } catch {
      return false;
    }
  }

  public enterAsGuest(
    rawNick: string,
    avatar: string = '1',
    avatarMode: 'letters' | 'emoji' = 'letters'
  ): string {
    const guestNick = formatGuestNickname(rawNick);
    this.isAuthenticated = false;
    this.isGuest = true;
    this.jwt = null;
    this.refreshToken = null;
    this.id = null;
    this.username = guestNick;
    this.displayName = guestNick;
    this.email = '';
    this.role = 'jugador';
    this.isVerified = false;
    this.elo = 1000;
    this.avatarUrl = null;
    this.avatarPresetId = 'preset_cyber_01';
    this.avatarUpdatedAt = null;
    this.xp = 0;
    this.level = 1;
    this.prestige = 0;
    this.coins = 0;
    this.equippedFrameId = 'frame_default';
    this.equippedTagId = null;
    this.equippedTurboId = 'turbo_classic';
    this.equippedMagnusId = 'magnus_cyan';
    this.equippedExplosionId = 'explosion_cyber_wave';
    this.equippedBallId = 'classic';
    this.equippedPitchId = 'pitch_cyber_default';
    this.allowDmFrom = 'friends';
    this.inventoryIds = [];
    this.achievements = [];
    this.notifications = [];
    this.dailyMissions = getDailyMissionsForDate(new Date().toISOString().slice(0, 10)).map((m) => ({
      ...m,
      progress: 0,
      claimed: false
    }));
    this.personalRank = null;
    this.personalSeasonRankByCategory = { elo: null, goals: null, assists: null, saves: null };
    this.authError = null;
    this.authNotice = null;
    this.persistSession();
    gameUI.saveProfile(guestNick, avatar, avatarMode);
    return guestNick;
  }

  private resetSessionFields(shouldPersist: boolean = true): void {
    this.isAuthenticated = false;
    this.isGuest = true;
    this.jwt = null;
    this.refreshToken = null;
    this.id = null;
    this.username = '';
    this.displayName = '';
    this.email = '';
    this.role = 'jugador';
    this.isVerified = false;
    this.nameChanged = false;
    this.elo = 1000;
    this.stats = {
      matchesPlayed: 0,
      wins: 0,
      losses: 0,
      draws: 0,
      goals: 0,
      assists: 0,
      saves: 0,
      mvpCount: 0
    };
    this.equippedExplosionId = 'explosion_cyber_wave';
    this.equippedBallId = 'classic';
    this.equippedPitchId = 'pitch_cyber_default';
    this.inventoryIds = [];
    this.personalRank = null;
    this.personalRankByCategory = { elo: null, goals: null, assists: null, saves: null };
    this.personalSeasonRankByCategory = { elo: null, goals: null, assists: null, saves: null };
    this.userReplays = [];
    this.authNotice = null;
    if (this.kitsSaveTimer) {
      clearTimeout(this.kitsSaveTimer);
      this.kitsSaveTimer = null;
    }
    this.pendingKitsPayload = null;
    this.kitsCloudSyncStatus = 'idle';
    this.kitsCloudSyncError = null;
    gameUI.setClubKits(null);
    if (shouldPersist) {
      this.persistSession();
    }
  }

  public evictReplacedSession(
    message: string = 'Tu cuenta inició sesión en otro dispositivo o pestaña.',
    clearStorage: boolean = true
  ): void {
    this.resetSessionFields(clearStorage);
    this.authError = message;
    this.authNotice = null;
    gameUI.setPlayerNickname('');
    gameUI.clearModalStack();
    gameUI.navigateTo('GATEKEEPER');
    this.onSessionReplaced?.(message);
  }

  private clearExpiredSession(): void {
    this.resetSessionFields();
    this.authError = 'Tu sesión expiró. Vuelve a iniciar sesión.';
  }

  public logout(): void {
    this.resetSessionFields();
    this.authError = null;
    gameUI.setPlayerNickname('');
    gameUI.navigateTo('GATEKEEPER');
  }

  private applyServerProfilePayload(payload: any): void {
    const profile = payload.profile ?? payload;
    const hasRanking = Boolean(payload.ranking && typeof payload.ranking === 'object');
    const ranking = hasRanking ? payload.ranking : {};
    const session = payload.session ?? {};
    const statSource = hasRanking
      ? ranking
      : profile.matchesPlayed !== undefined || profile.matches_played !== undefined
        ? profile
        : null;

    this.id = profile.id;
    this.username = profile.username;
    const nameChanged = Boolean(profile.nameChanged ?? profile.name_changed ?? false);
    this.nameChanged = nameChanged;
    this.displayName = nameChanged
      ? profile.username
      : (profile.display_name ?? profile.displayName ?? profile.username);
    this.email = profile.email ?? this.email;
    this.role = (profile.role as UserRole) ?? 'jugador';
    this.isVerified = Boolean(profile.is_verified ?? profile.isVerified ?? true);
    if (profile.avatar_url !== undefined || profile.avatarUrl !== undefined) {
      this.avatarUrl = profile.avatar_url ?? profile.avatarUrl ?? null;
    }
    if (profile.avatar_preset_id || profile.avatarPresetId) {
      this.avatarPresetId = String(profile.avatar_preset_id ?? profile.avatarPresetId);
    }
    if (profile.avatar_updated_at !== undefined || profile.avatarUpdatedAt !== undefined) {
      this.avatarUpdatedAt = profile.avatar_updated_at ?? profile.avatarUpdatedAt ?? null;
    }
    if (profile.xp !== undefined) {
      this.xp = Math.max(0, Number(profile.xp ?? 0));
      const computed = computeLevelProgress(this.xp);
      this.level = Math.max(1, Number(profile.level ?? computed.level));
      this.prestige = Math.max(0, Number(profile.prestige ?? computed.prestige));
    } else {
      if (profile.level !== undefined) this.level = Math.max(1, Number(profile.level ?? 1));
      if (profile.prestige !== undefined) this.prestige = Math.max(0, Number(profile.prestige ?? 0));
    }
    if (profile.coins !== undefined) {
      this.coins = Math.max(0, Number(profile.coins ?? 0));
    }
    if (profile.equipped_frame_id || profile.equippedFrameId) {
      this.equippedFrameId = String(profile.equipped_frame_id ?? profile.equippedFrameId);
    }
    if (profile.equipped_tag_id !== undefined || profile.equippedTagId !== undefined) {
      this.equippedTagId = profile.equipped_tag_id ?? profile.equippedTagId ?? null;
    }
    if (profile.equipped_turbo_id || profile.equippedTurboId) {
      this.equippedTurboId = String(profile.equipped_turbo_id ?? profile.equippedTurboId);
    }
    if (profile.equipped_magnus_id || profile.equippedMagnusId) {
      this.equippedMagnusId = String(profile.equipped_magnus_id ?? profile.equippedMagnusId);
    }
    if (profile.equipped_explosion_id || profile.equippedExplosionId) {
      this.equippedExplosionId = String(profile.equipped_explosion_id ?? profile.equippedExplosionId);
    }
    if (profile.equipped_ball_id || profile.equippedBallId) {
      this.equippedBallId = String(profile.equipped_ball_id ?? profile.equippedBallId);
    }
    if (profile.equipped_pitch_id || profile.equippedPitchId) {
      this.equippedPitchId = normalizePitchDesignId(profile.equipped_pitch_id ?? profile.equippedPitchId);
      gameUI.settings.pitchDesign = this.equippedPitchId as any;
    }
    if (profile.allow_dm_from || profile.allowDmFrom) {
      const dm = profile.allow_dm_from ?? profile.allowDmFrom;
      if (dm === 'all' || dm === 'friends' || dm === 'none') this.allowDmFrom = dm;
    }
    const cloudLocalKit = profile.local_kit ?? profile.localKit;
    const cloudVisitorKit = profile.visitor_kit ?? profile.visitorKit;
    if (cloudLocalKit || cloudVisitorKit) {
      gameUI.applyCloudKits(cloudLocalKit ?? null, cloudVisitorKit ?? null);
    }
    if (hasRanking || profile.elo !== undefined) {
      this.elo = Number(ranking.elo ?? profile.elo ?? this.elo ?? 1000);
    }
    if (statSource) {
      this.stats = {
        matchesPlayed: Number(statSource.matches_played ?? statSource.matchesPlayed ?? 0),
        wins: Number(statSource.wins ?? 0),
        losses: Number(statSource.losses ?? 0),
        draws: Number(statSource.draws ?? 0),
        goals: Number(statSource.goals ?? 0),
        assists: Number(statSource.assists ?? 0),
        saves: Number(statSource.saves ?? 0),
        mvpCount: Number(statSource.mvp_count ?? statSource.mvpCount ?? 0)
      };
    }
    if (session.access_token || payload.accessToken || payload.jwt) {
      this.jwt = session.access_token ?? payload.accessToken ?? payload.jwt;
    }
    if (session.refresh_token || payload.refreshToken) {
      this.refreshToken = session.refresh_token ?? payload.refreshToken;
    }
    this.isAuthenticated = Boolean(this.jwt && this.isVerified);
    this.isGuest = !this.isAuthenticated;
    this.persistSession();
    if (this.isAuthenticated && this.username) {
      gameUI.setPlayerNickname(this.username);
      void syncPlayGamesProgress({
        elo: this.elo,
        goals: this.stats.goals,
        wins: this.stats.wins,
        matchesPlayed: this.stats.matchesPlayed
      });
      if (this.id) {
        this.broadcastSessionClaim(this.id);
      }
    }
  }

  private async tryServerApi(path: string, init?: RequestInit): Promise<{ handled: boolean; ok: boolean; status: number; data: any }> {
    if (typeof fetch === 'undefined') {
      return { handled: false, ok: false, status: 0, data: null };
    }
    try {
      const res = await fetch(resolveApiUrl(path), init);
      const contentType = res.headers.get('content-type') || '';
      if (res.status === 404 && !contentType.includes('application/json')) {
        return { handled: false, ok: false, status: 404, data: null };
      }
      if (!contentType.includes('application/json')) {
        return { handled: false, ok: false, status: res.status, data: null };
      }
      const data = await res.json();
      return { handled: true, ok: res.ok && data?.ok !== false, status: res.status, data };
    } catch {
      return { handled: false, ok: false, status: 0, data: null };
    }
  }

  public async register(
    rawUsername: string,
    rawEmail: string,
    password: string
  ): Promise<{ ok: boolean; error?: string }> {
    this.authError = null;
    this.authNotice = null;
    this.devVerificationCodeHint = null;

    const userCheck = validateAccountUsername(rawUsername);
    if (!userCheck.valid) {
      this.authError = userCheck.error!;
      return { ok: false, error: this.authError };
    }

    const cleanEmail = rawEmail.trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      this.authError = 'Ingresa un correo electrónico válido.';
      return { ok: false, error: this.authError };
    }

    if (password.length < 8) {
      this.authError = 'La contraseña debe tener al menos 8 caracteres.';
      return { ok: false, error: this.authError };
    }

    const cleanUsername = rawUsername.trim();
    this.isLoading = true;

    try {
      const apiRes = await this.tryServerApi('/api/auth/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          username: cleanUsername,
          displayName: cleanUsername,
          email: cleanEmail,
          password
        })
      });

      if (apiRes.handled) {
        if (!apiRes.ok) {
          this.authError = apiRes.data?.error || 'No se pudo completar el registro.';
          return { ok: false, error: this.authError ?? undefined };
        }
        this.pendingVerificationEmail = cleanEmail;
        this.pendingPasswordCache = password;
        this.devVerificationCodeHint = apiRes.data?.devVerificationCode ?? null;
        this.gatekeeperTab = 'verify';
        this.authNotice = 'Cuenta creada. Ingresa el código de 6 dígitos enviado a tu correo.';
        return { ok: true };
      }

      // Fallback directo contra Supabase Auth + RPC check_account_availability
      const availRes = await fetch(`${this.supabaseUrl}/rest/v1/rpc/check_account_availability`, {
        method: 'POST',
        headers: this.supabaseHeaders(),
        body: JSON.stringify({ p_username: cleanUsername, p_email: cleanEmail })
      });
      if (availRes.ok) {
        const avail = await availRes.json();
        const row = Array.isArray(avail) ? avail[0] : avail;
        if (row?.username_taken) {
          this.authError = 'Ese nombre de usuario ya está en uso.';
          return { ok: false, error: this.authError };
        }
        if (row?.email_taken) {
          this.authError = 'Ese correo electrónico ya está registrado.';
          return { ok: false, error: this.authError };
        }
      }

      const generatedCode = String(Math.floor(100000 + Math.random() * 900000));
      const signupRes = await fetch(`${this.supabaseUrl}/auth/v1/signup`, {
        method: 'POST',
        headers: this.supabaseHeaders(),
        body: JSON.stringify({
          email: cleanEmail,
          password,
          data: {
            username: cleanUsername,
            display_name: cleanUsername,
            verification_code: generatedCode
          }
        })
      });

      const signupData = await signupRes.json();
      if (!signupRes.ok) {
        const rawErr = signupData?.msg || signupData?.error_description || signupData?.message || '';
        if (rawErr.toLowerCase().includes('mail') || rawErr.toLowerCase().includes('smtp') || signupRes.status >= 500) {
          this.authError =
            'Error al enviar el correo (SMTP): Verifica en Supabase la clave SMTP de Brevo (o desactiva "Confirm email" en Authentication > Providers > Email para permitir registro directo).';
        } else {
          this.authError = rawErr || 'Error al registrar la cuenta.';
        }
        return { ok: false, error: this.authError ?? undefined };
      }

      this.pendingVerificationEmail = cleanEmail;
      this.pendingPasswordCache = password;
      this.devVerificationCodeHint = null;
      this.gatekeeperTab = 'verify';
      this.authNotice = 'Cuenta creada. Revisa tu correo e ingresa el código de verificación de 6 dígitos.';
      return { ok: true };
    } catch {
      this.authError = 'Error de conexión al registrar tu cuenta.';
      return { ok: false, error: this.authError };
    } finally {
      this.isLoading = false;
    }
  }

  public async verifyCode(
    emailInput: string,
    codeInput: string,
    passwordInput?: string
  ): Promise<{ ok: boolean; error?: string }> {
    this.authError = null;
    this.authNotice = null;
    const cleanEmail = (emailInput || this.pendingVerificationEmail).trim().toLowerCase();
    const cleanCode = codeInput.trim();
    const pwd = passwordInput || this.pendingPasswordCache;

    if (!/^\d{6}$/.test(cleanCode)) {
      this.authError = 'Ingresa los 6 dígitos numéricos del código de verificación.';
      return { ok: false, error: this.authError };
    }

    this.isLoading = true;
    try {
      const apiRes = await this.tryServerApi('/api/auth/verify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: cleanEmail, code: cleanCode, password: pwd })
      });

      if (apiRes.handled) {
        if (!apiRes.ok) {
          this.authError = apiRes.data?.error || 'Código inválido o expirado.';
          return { ok: false, error: this.authError ?? undefined };
        }
        this.applyServerProfilePayload(apiRes.data);
        this.pendingPasswordCache = '';
        this.devVerificationCodeHint = null;
        void this.fetchLeaderboard(this.leaderboardCategory);
        return { ok: true };
      }

      // 1. Intentar validar vía Supabase Auth OTP nativo si el código corresponde al {{ .Token }} del correo GoTrue
      let supSessionToken: string | null = null;
      try {
        const supVerifyRes = await fetch(`${this.supabaseUrl}/auth/v1/verify`, {
          method: 'POST',
          headers: this.supabaseHeaders(),
          body: JSON.stringify({
            type: 'signup',
            email: cleanEmail,
            token: cleanCode
          })
        });
        if (supVerifyRes.ok) {
          const supVerifyData = await supVerifyRes.json();
          supSessionToken = supVerifyData?.access_token || null;
          // Sincronizar en profiles para que verify_account_code complete el registro
          await fetch(`${this.supabaseUrl}/rest/v1/rpc/refresh_verification_code`, {
            method: 'POST',
            headers: this.supabaseHeaders(),
            body: JSON.stringify({ p_email: cleanEmail, p_new_code: cleanCode })
          });
        }
      } catch (err) {
        console.warn('[userProfile] Falló chequeo previo Supabase OTP:', err);
      }

      // 2. Fallback / validación contra Supabase RPC verify_account_code + token login
      const rpcRes = await fetch(`${this.supabaseUrl}/rest/v1/rpc/verify_account_code`, {
        method: 'POST',
        headers: this.supabaseHeaders(),
        body: JSON.stringify({ p_email: cleanEmail, p_code: cleanCode })
      });
      const rpcData = await rpcRes.json();
      const verifyRow = Array.isArray(rpcData) ? rpcData[0] : rpcData;
      if (!rpcRes.ok || !verifyRow?.success) {
        this.authError = verifyRow?.message || 'Código de verificación inválido o expirado.';
        return { ok: false, error: this.authError ?? undefined };
      }

      if (supSessionToken) {
        this.jwt = supSessionToken;
      }

      if (pwd) {
        return await this.login(cleanEmail, pwd);
      }

      this.gatekeeperTab = 'login';
      this.authNotice = 'Cuenta verificada con 1000 ELO inicial. Inicia sesión para entrar.';
      return { ok: true };
    } catch {
      this.authError = 'No se pudo validar el código de verificación.';
      return { ok: false, error: this.authError };
    } finally {
      this.isLoading = false;
    }
  }

  public async resendCode(emailInput?: string): Promise<{ ok: boolean; error?: string }> {
    this.authError = null;
    const cleanEmail = (emailInput || this.pendingVerificationEmail).trim().toLowerCase();
    if (!cleanEmail) {
      this.authError = 'No hay correo pendiente de verificación.';
      return { ok: false, error: this.authError };
    }

    this.isLoading = true;
    try {
      // 1. Notificar a Supabase Auth GoTrue para que despache el correo vía SMTP (Brevo)
      let supResendOk = false;
      try {
        const supResendRes = await fetch(`${this.supabaseUrl}/auth/v1/resend`, {
          method: 'POST',
          headers: this.supabaseHeaders(),
          body: JSON.stringify({
            type: 'signup',
            email: cleanEmail
          })
        });
        if (supResendRes.ok) {
          supResendOk = true;
        } else if (supResendRes.status === 429) {
          this.authError = 'Por seguridad, debes esperar 60 segundos antes de reenviar el código.';
          return { ok: false, error: this.authError };
        }
      } catch (err) {
        console.warn('[userProfile] Falló envío Supabase auth/v1/resend:', err);
      }

      const apiRes = await this.tryServerApi('/api/auth/resend-code', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: cleanEmail })
      });
      if (apiRes.handled) {
        if (!apiRes.ok) {
          this.authError = apiRes.data?.error || 'No se pudo reenviar el código.';
          return { ok: false, error: this.authError ?? undefined };
        }
        this.devVerificationCodeHint = apiRes.data?.devVerificationCode ?? null;
        this.authNotice = 'Nuevo código enviado por correo. Revisa tu bandeja de entrada.';
        return { ok: true };
      }

      const newCode = String(Math.floor(100000 + Math.random() * 900000));
      const rpcRes = await fetch(`${this.supabaseUrl}/rest/v1/rpc/refresh_verification_code`, {
        method: 'POST',
        headers: this.supabaseHeaders(),
        body: JSON.stringify({ p_email: cleanEmail, p_new_code: newCode })
      });
      if (!rpcRes.ok && !supResendOk) {
        this.authError = 'No se pudo regenerar el código.';
        return { ok: false, error: this.authError };
      }
      this.devVerificationCodeHint = null;
      this.authNotice = 'Nuevo código enviado por correo. Revisa tu bandeja de entrada.';
      return { ok: true };
    } catch {
      this.authError = 'Error de red al reenviar el código.';
      return { ok: false, error: this.authError };
    } finally {
      this.isLoading = false;
    }
  }

  public async login(
    identifier: string,
    password: string
  ): Promise<{ ok: boolean; needsVerification?: boolean; error?: string }> {
    this.authError = null;
    this.authNotice = null;
    const cleanId = identifier.trim();
    if (!cleanId || !password) {
      this.authError = 'Ingresa tu usuario/correo y contraseña.';
      return { ok: false, error: this.authError };
    }

    this.isLoading = true;
    try {
      const apiRes = await this.tryServerApi('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ identifier: cleanId, password })
      });

      if (apiRes.handled) {
        if (!apiRes.ok) {
          if (apiRes.data?.needsVerification && apiRes.data?.email) {
            this.pendingVerificationEmail = apiRes.data.email;
            this.pendingPasswordCache = password;
            this.devVerificationCodeHint = apiRes.data?.devVerificationCode ?? null;
            this.gatekeeperTab = 'verify';
            this.authNotice = 'Tu cuenta aún no está verificada. Ingresa tu código de 6 dígitos.';
            return { ok: false, needsVerification: true };
          }
          this.authError = apiRes.data?.error || 'Credenciales inválidas.';
          return { ok: false, error: this.authError ?? undefined };
        }
        this.applyServerProfilePayload(apiRes.data);
        void this.fetchLeaderboard(this.leaderboardCategory);
        return { ok: true };
      }

      // Fallback directo contra Supabase Auth + PostgREST
      let loginEmail = cleanId.toLowerCase();
      if (!cleanId.includes('@')) {
        const resolveRes = await fetch(
          `${this.supabaseUrl}/rest/v1/rpc/resolve_login_identifier`,
          {
            method: 'POST',
            headers: this.supabaseHeaders(),
            body: JSON.stringify({ p_identifier: cleanId })
          }
        );
        if (resolveRes.ok) {
          const rows = await resolveRes.json();
          const first = Array.isArray(rows) ? rows[0] : rows;
          if (!first?.email) {
            this.authError = 'Usuario o contraseña incorrectos.';
            return { ok: false, error: this.authError };
          }
          loginEmail = first.email;
          if (first.is_verified === false) {
            this.pendingVerificationEmail = loginEmail;
            this.pendingPasswordCache = password;
            this.gatekeeperTab = 'verify';
            this.authNotice = 'Debes verificar tu correo con el código de 6 dígitos.';
            return { ok: false, needsVerification: true };
          }
        }
      }

      const tokenRes = await fetch(
        `${this.supabaseUrl}/auth/v1/token?grant_type=password`,
        {
          method: 'POST',
          headers: this.supabaseHeaders(),
          body: JSON.stringify({ email: loginEmail, password })
        }
      );
      const tokenData = await tokenRes.json();
      if (!tokenRes.ok || !tokenData?.access_token) {
        this.authError = 'Usuario/correo o contraseña incorrectos.';
        return { ok: false, error: this.authError };
      }

      const userId = tokenData.user?.id;
      const accessToken = tokenData.access_token as string;
      const profileRes = await this.fetchOwnProfileRow(userId, accessToken);
      const profileRows = await profileRes.json();
      const profile = Array.isArray(profileRows) ? profileRows[0] : null;
      if (!profile) {
        this.authError = 'No se encontró el perfil asociado a esta cuenta.';
        return { ok: false, error: this.authError };
      }
      if (!profile.is_verified) {
        this.pendingVerificationEmail = profile.email;
        this.pendingPasswordCache = password;
        this.gatekeeperTab = 'verify';
        this.authNotice = 'Verifica tu cuenta ingresando el código de 6 dígitos.';
        return { ok: false, needsVerification: true };
      }

      const rankRes = await fetch(
        `${this.supabaseUrl}/rest/v1/player_rankings?player_id=eq.${encodeURIComponent(userId)}&select=*`,
        { headers: this.supabaseHeaders(accessToken) }
      );
      const rankRows = await rankRes.json();
      const ranking = Array.isArray(rankRows) ? rankRows[0] : {};

      this.applyServerProfilePayload({
        profile,
        ranking,
        session: tokenData
      });
      void this.fetchLeaderboard(this.leaderboardCategory);
      return { ok: true };
    } catch {
      this.authError = 'Error de conexión al iniciar sesión.';
      return { ok: false, error: this.authError };
    } finally {
      this.isLoading = false;
    }
  }

  public selectLeaderboardCategory(category: LeaderboardCategory): void {
    this.leaderboardCategory = category;
    this.leaderboard = this.leaderboardByCategory[category];
    this.personalRank = this.personalRankByCategory[category];
    const loaded = this.leaderboardLoadedByCategory[category];
    const seasonLoaded = this.seasonLeaderboardLoadedByCategory[category];
    this.isLeaderboardLoading = !loaded && !seasonLoaded;
    const isStale =
      Date.now() - this.leaderboardFetchedAt[category] > UserProfileStore.LEADERBOARD_TTL_MS;
    const isSeasonStale =
      Date.now() - this.seasonLeaderboardFetchedAt[category] > UserProfileStore.LEADERBOARD_TTL_MS;
    if (!loaded || isStale) {
      void this.fetchLeaderboard(category, { silent: loaded, activate: false });
    } else if (!seasonLoaded || isSeasonStale) {
      void this.fetchSeasonLeaderboardSlice(category, false);
    }
  }

  public async prefetchAllLeaderboards(force: boolean = false): Promise<void> {
    await Promise.all(
      LEADERBOARD_CATEGORIES.map((cat) =>
        this.fetchLeaderboard(cat, { force, silent: true, activate: false })
      )
    );
  }

  public async fetchLeaderboard(
    category: LeaderboardCategory = this.leaderboardCategory,
    options?: { force?: boolean; silent?: boolean; activate?: boolean }
  ): Promise<void> {
    const activate = options?.activate ?? true;
    const force = options?.force ?? false;

    if (activate) {
      this.leaderboardCategory = category;
      this.leaderboard = this.leaderboardByCategory[category];
      this.personalRank = this.personalRankByCategory[category];
    }

    const isFresh =
      this.leaderboardLoadedByCategory[category] &&
      Date.now() - this.leaderboardFetchedAt[category] < UserProfileStore.LEADERBOARD_TTL_MS;
    if (!force && isFresh) {
      if (this.leaderboardCategory === category) {
        this.isLeaderboardLoading = false;
      }
      return;
    }

    const existing = this.leaderboardInFlight[category];
    if (existing && !force) {
      return existing;
    }

    if (this.leaderboardCategory === category) {
      this.isLeaderboardLoading = !this.leaderboardLoadedByCategory[category] && !options?.silent;
    }

    const run = (async () => {
      try {
        void this.fetchSeasonLeaderboardSlice(category, force);
        if (this.serverLeaderboardApiAvailable !== false) {
          const apiRes = await this.tryServerApi(
            `/api/leaderboard?category=${encodeURIComponent(category)}&scope=all_time&limit=50${
              this.id ? `&playerId=${encodeURIComponent(this.id)}` : ''
            }`
          );
          if (!apiRes.handled) {
            this.serverLeaderboardApiAvailable = false;
          } else if (apiRes.ok) {
            this.serverLeaderboardApiAvailable = true;
            const rows = Array.isArray(apiRes.data?.entries ?? apiRes.data?.leaderboard)
              ? (apiRes.data.entries ?? apiRes.data.leaderboard)
              : [];
            const mapped: LeaderboardEntry[] = rows
              .filter((r: any) => r?.username && !/^inv_/i.test(String(r.username)))
              .map((r: any) => ({
                position: Number(r.position),
                playerId: String(r.player_id ?? r.playerId),
                username: String(r.username),
                metricValue: Number(r.metric_value ?? r.metricValue ?? 0),
                elo: Number(r.elo ?? 1000),
                avatarUrl: r.avatar_url ?? r.avatarUrl ?? null,
                avatarPresetId: r.avatar_preset_id ?? r.avatarPresetId ?? 'preset_cyber_01',
                equippedFrameId: r.equipped_frame_id ?? r.equippedFrameId ?? 'frame_default',
                equippedTagId: r.equipped_tag_id ?? r.equippedTagId ?? null,
                level: r.level !== undefined ? Math.max(1, Number(r.level)) : 1,
                prestige: r.prestige !== undefined ? Math.max(0, Number(r.prestige)) : 0
              }));

            this.leaderboardByCategory[category] = mapped;
            this.leaderboardLoadedByCategory[category] = true;
            this.leaderboardFetchedAt[category] = Date.now();

            const pr = apiRes.data?.personalRank;
            if (pr) {
              const summary: PersonalRankSummary = {
                position: Number(pr.position ?? pr.rank_position ?? 0),
                elo: Number(pr.elo ?? this.elo),
                goals: Number(pr.goals ?? this.stats.goals),
                assists: Number(pr.assists ?? this.stats.assists),
                saves: Number(pr.saves ?? this.stats.saves)
              };
              this.personalRankByCategory[category] = summary;
              this.elo = summary.elo;
            } else {
              this.personalRankByCategory[category] = this.buildPersonalRankFromList(mapped);
            }

            if (this.leaderboardCategory === category) {
              this.leaderboard = this.leaderboardByCategory[category];
              this.personalRank = this.personalRankByCategory[category];
            }
            return;
          }
        }

        // Fallback paralelo directo contra Supabase RPC (leaderboard + personal rank simultáneos)
        const leaderboardPromise = fetch(`${this.supabaseUrl}/rest/v1/rpc/get_leaderboard_v2`, {
          method: 'POST',
          headers: this.supabaseHeaders(this.jwt),
          body: JSON.stringify({ category, limit_count: 50 })
        }).then(async (res) => {
          if (res.ok) return res.json();
          const legacyRes = await fetch(`${this.supabaseUrl}/rest/v1/rpc/get_leaderboard`, {
            method: 'POST',
            headers: this.supabaseHeaders(this.jwt),
            body: JSON.stringify({ category, limit_count: 50 })
          });
          return legacyRes.ok ? legacyRes.json() : null;
        });

        const personalPromise =
          this.isAuthenticated && this.id
            ? this.fetchPersonalRank(category, { skipListFallback: true })
            : Promise.resolve(null);

        const [rows, personalSummary] = await Promise.all([leaderboardPromise, personalPromise]);

        if (Array.isArray(rows)) {
          const mapped: LeaderboardEntry[] = rows
            .filter((r: any) => r?.username && !/^inv_/i.test(String(r.username)))
            .map((r: any) => ({
              position: Number(r.position),
              playerId: String(r.player_id),
              username: String(r.username),
              metricValue: Number(r.metric_value ?? 0),
              elo: Number(r.elo ?? 1000),
              avatarUrl: r.avatar_url ?? null,
              avatarPresetId: r.avatar_preset_id ?? 'preset_cyber_01',
              equippedFrameId: r.equipped_frame_id ?? 'frame_default',
              equippedTagId: r.equipped_tag_id ?? null,
              level: r.level !== undefined ? Math.max(1, Number(r.level)) : 1,
              prestige: r.prestige !== undefined ? Math.max(0, Number(r.prestige)) : 0
            }));
          this.leaderboardByCategory[category] = mapped;
          this.leaderboardLoadedByCategory[category] = true;
          this.leaderboardFetchedAt[category] = Date.now();
        } else if (!this.leaderboardLoadedByCategory[category]) {
          this.leaderboardLoadedByCategory[category] = true;
        }

        if (personalSummary) {
          this.personalRankByCategory[category] = personalSummary;
        } else if (this.isAuthenticated && this.id) {
          this.personalRankByCategory[category] = this.buildPersonalRankFromList(
            this.leaderboardByCategory[category]
          );
        } else {
          this.personalRankByCategory[category] = null;
        }

        if (this.leaderboardCategory === category) {
          this.leaderboard = this.leaderboardByCategory[category];
          this.personalRank = this.personalRankByCategory[category];
        }
      } catch {
        // Mantener último estado en caso offline
      } finally {
        if (this.leaderboardCategory === category) {
          this.isLeaderboardLoading = false;
        }
        delete this.leaderboardInFlight[category];
      }
    })();

    this.leaderboardInFlight[category] = run;
    return run;
  }

  public async fetchPersonalRank(
    category: LeaderboardCategory = this.leaderboardCategory,
    options?: { skipListFallback?: boolean }
  ): Promise<PersonalRankSummary | null> {
    if (!this.isAuthenticated || !this.id) {
      this.personalRankByCategory[category] = null;
      if (this.leaderboardCategory === category) {
        this.personalRank = null;
      }
      return null;
    }

    const existing = this.personalRankInFlightByCategory[category];
    if (existing) {
      return existing;
    }

    const playerId = this.id;
    const task = (async () => {
      try {
        const pRes = await fetch(`${this.supabaseUrl}/rest/v1/rpc/get_player_rank_summary`, {
          method: 'POST',
          headers: this.supabaseHeaders(this.jwt),
          body: JSON.stringify({ p_player_id: playerId, p_category: category })
        });
        if (pRes.ok) {
          const pRows = await pRes.json();
          const pRow = Array.isArray(pRows) ? pRows[0] : pRows;
          const pos = Number(pRow?.rank_position ?? pRow?.position ?? 0);
          if (pRow && pos > 0) {
            const summary: PersonalRankSummary = {
              position: pos,
              elo: Number(pRow.elo ?? this.elo),
              goals: Number(pRow.goals ?? this.stats.goals),
              assists: Number(pRow.assists ?? this.stats.assists),
              saves: Number(pRow.saves ?? this.stats.saves)
            };
            this.personalRankByCategory[category] = summary;
            this.elo = summary.elo;
            if (this.leaderboardCategory === category) {
              this.personalRank = summary;
            }
            return summary;
          }
        }
      } catch {
        // Usar lista en caché si falla red
      }

      if (options?.skipListFallback) {
        return null;
      }

      const fallback = this.buildPersonalRankFromList(this.leaderboardByCategory[category]);
      this.personalRankByCategory[category] = fallback;
      if (this.leaderboardCategory === category) {
        this.personalRank = fallback;
      }
      return fallback;
    })();

    this.personalRankInFlightByCategory[category] = task;
    try {
      return await task;
    } finally {
      delete this.personalRankInFlightByCategory[category];
    }
  }

  private buildPersonalRankFromList(
    list: LeaderboardEntry[],
    syncGlobalElo: boolean = true
  ): PersonalRankSummary | null {
    if (!this.isAuthenticated || !this.id) {
      return null;
    }
    const found = list.find((item) => item.playerId === this.id);
    if (found) {
      if (syncGlobalElo) {
        this.elo = found.elo;
      }
      return {
        position: found.position,
        elo: found.elo,
        goals: this.stats.goals,
        assists: this.stats.assists,
        saves: this.stats.saves
      };
    }
    return {
      position: list.length + 1,
      elo: this.elo,
      goals: this.stats.goals,
      assists: this.stats.assists,
      saves: this.stats.saves
    };
  }

  public async fetchSeasonLeaderboardSlice(
    category: LeaderboardCategory = this.leaderboardCategory,
    force: boolean = false
  ): Promise<void> {
    if (typeof fetch !== 'function') return;
    const isFresh =
      this.seasonLeaderboardLoadedByCategory[category] &&
      Date.now() - this.seasonLeaderboardFetchedAt[category] < UserProfileStore.LEADERBOARD_TTL_MS;
    if (!force && isFresh) {
      return;
    }
    if (this.seasonLeaderboardInFlight[category] && !force) {
      return this.seasonLeaderboardInFlight[category];
    }

    const mapRows = (rows: any[]): LeaderboardEntry[] =>
      rows
        .filter((r: any) => r?.username && !/^inv_/i.test(String(r.username)))
        .map((r: any) => ({
          position: Number(r.position),
          playerId: String(r.player_id ?? r.playerId),
          username: String(r.username),
          metricValue: Number(r.metric_value ?? r.metricValue ?? 0),
          elo: Number(r.elo ?? 1000),
          avatarUrl: r.avatar_url ?? r.avatarUrl ?? null,
          avatarPresetId: r.avatar_preset_id ?? r.avatarPresetId ?? 'preset_cyber_01',
          equippedFrameId: r.equipped_frame_id ?? r.equippedFrameId ?? 'frame_default',
          equippedTagId: r.equipped_tag_id ?? r.equippedTagId ?? null,
          level: r.level !== undefined ? Math.max(1, Number(r.level)) : 1,
          prestige: r.prestige !== undefined ? Math.max(0, Number(r.prestige)) : 0
        }));

    const task = (async () => {
      try {
        if (this.serverLeaderboardApiAvailable !== false) {
          const apiRes = await this.tryServerApi(
            `/api/leaderboard?category=${encodeURIComponent(category)}&scope=season&seasonId=${encodeURIComponent(this.activeSeasonId)}&limit=50${
              this.id ? `&playerId=${encodeURIComponent(this.id)}` : ''
            }`
          );
          if (apiRes.handled && apiRes.ok) {
            if (typeof apiRes.data?.season?.id === 'string' && apiRes.data.season.id) {
              this.activeSeasonId = apiRes.data.season.id;
            }
            if (typeof apiRes.data?.season?.name === 'string' && apiRes.data.season.name) {
              this.activeSeasonName = apiRes.data.season.name;
            }
            const rawRows = Array.isArray(apiRes.data?.entries ?? apiRes.data?.leaderboard)
              ? (apiRes.data.entries ?? apiRes.data.leaderboard)
              : [];
            const mapped = mapRows(rawRows);
            this.seasonLeaderboardByCategory[category] = mapped;
            this.seasonLeaderboardLoadedByCategory[category] = true;
            this.seasonLeaderboardFetchedAt[category] = Date.now();
            const pr = apiRes.data?.personalRank;
            if (pr) {
              this.personalSeasonRankByCategory[category] = {
                position: Number(pr.position ?? pr.rank_position ?? 0),
                elo: Number(pr.elo ?? 1000),
                goals: Number(pr.goals ?? 0),
                assists: Number(pr.assists ?? 0),
                saves: Number(pr.saves ?? 0)
              };
            } else {
              this.personalSeasonRankByCategory[category] = this.buildPersonalRankFromList(mapped, false);
            }
            return;
          }
        }

        const lbPromise = fetch(`${this.supabaseUrl}/rest/v1/rpc/get_leaderboard_v3`, {
          method: 'POST',
          headers: this.supabaseHeaders(this.jwt),
          body: JSON.stringify({
            p_category: category,
            p_scope: 'season',
            p_season_id: this.activeSeasonId,
            p_limit: 50
          })
        }).then((r) => (r.ok ? r.json() : null));

        const prPromise =
          this.isAuthenticated && this.id
            ? fetch(`${this.supabaseUrl}/rest/v1/rpc/get_player_rank_summary_v3`, {
                method: 'POST',
                headers: this.supabaseHeaders(this.jwt),
                body: JSON.stringify({
                  p_player_id: this.id,
                  p_category: category,
                  p_scope: 'season',
                  p_season_id: this.activeSeasonId
                })
              }).then((r) => (r.ok ? r.json() : null))
            : Promise.resolve(null);

        const [rows, prData] = await Promise.all([lbPromise, prPromise]);
        if (Array.isArray(rows)) {
          const mapped = mapRows(rows);
          if (typeof rows[0]?.season_id === 'string' && rows[0].season_id) {
            this.activeSeasonId = rows[0].season_id;
          }
          if (typeof rows[0]?.season_name === 'string' && rows[0].season_name) {
            this.activeSeasonName = rows[0].season_name;
          }
          this.seasonLeaderboardByCategory[category] = mapped;
          this.seasonLeaderboardLoadedByCategory[category] = true;
          this.seasonLeaderboardFetchedAt[category] = Date.now();
        }
        const prRow = Array.isArray(prData) ? prData[0] : prData;
        if (prRow && Number(prRow?.rank_position ?? prRow?.position ?? 0) > 0) {
          this.personalSeasonRankByCategory[category] = {
            position: Number(prRow.rank_position ?? prRow.position),
            elo: Number(prRow.elo ?? 1000),
            goals: Number(prRow.goals ?? 0),
            assists: Number(prRow.assists ?? 0),
            saves: Number(prRow.saves ?? 0)
          };
        } else {
          this.personalSeasonRankByCategory[category] = this.buildPersonalRankFromList(
            this.seasonLeaderboardByCategory[category],
            false
          );
        }
      } catch {
        // Offline / pre-migration graceful fallback
      } finally {
        this.seasonLeaderboardLoadedByCategory[category] = true;
        delete this.seasonLeaderboardInFlight[category];
      }
    })();

    this.seasonLeaderboardInFlight[category] = task;
    return task;
  }

  public async changeUsernameOnce(newName: string): Promise<boolean> {
    const clean = newName.trim();
    if (!this.isAuthenticated || !this.id) {
      const msg = 'Debes iniciar sesión para cambiar tu nombre de usuario.';
      this.authError = msg;
      throw new Error(msg);
    }
    if (this.nameChanged) {
      const msg = 'El nombre de usuario ya ha sido cambiado anteriormente y no puede modificarse más.';
      this.authError = msg;
      throw new Error(msg);
    }
    const validation = validateAccountUsername(clean);
    if (!validation.valid) {
      const msg = validation.error || 'Nombre de usuario inválido.';
      this.authError = msg;
      throw new Error(msg);
    }
    let token = await this.ensureValidAccessToken();
    if (!token) {
      const msg = this.authError || 'Tu sesión expiró. Vuelve a iniciar sesión.';
      this.authError = msg;
      throw new Error(msg);
    }

    this.authError = null;

    const invokeRpc = async (bearerToken: string) =>
      fetch(`${this.supabaseUrl}/rest/v1/rpc/change_username_once`, {
        method: 'POST',
        headers: this.supabaseHeaders(bearerToken),
        body: JSON.stringify({ p_new_username: clean })
      });

    let res = await invokeRpc(token);
    if (res.status === 401) {
      const refreshedToken = await this.ensureValidAccessToken(true);
      if (!refreshedToken) {
        const msg = this.authError || 'Tu sesión expiró. Vuelve a iniciar sesión.';
        this.authError = msg;
        throw new Error(msg);
      }
      token = refreshedToken;
      res = await invokeRpc(token);
    }

    const raw = await res.json().catch(() => null);
    const result = Array.isArray(raw) ? raw[0] : raw;

    if (!res.ok) {
      const msg = String(
        result?.error || result?.message || 'Error al actualizar el nombre en el servidor.'
      );
      this.authError = msg;
      throw new Error(msg);
    }

    if (!result || result.success !== true) {
      const msg = String(
        result?.error || result?.message || 'No se pudo actualizar el nombre de usuario.'
      );
      this.authError = msg;
      throw new Error(msg);
    }

    const nextUsername = String(result.username ?? clean).trim() || clean;
    const nextDisplayName = String(result.display_name ?? nextUsername).trim() || nextUsername;
    this.username = nextUsername;
    this.displayName = nextDisplayName;
    this.nameChanged = Boolean(result.name_changed ?? true);
    this.persistSession();
    gameUI.setPlayerNickname(nextUsername);
    this.onUsernameChanged?.(nextUsername);

    await Promise.all([
      this.fetchPersonalRank(this.leaderboardCategory),
      this.fetchLeaderboard(this.leaderboardCategory)
    ]);
    return true;
  }

  public async fetchUserReplays(): Promise<UserReplayRow[]> {
    if (!this.isAuthenticated || !this.id) {
      this.userReplays = [];
      return [];
    }
    const token = await this.ensureValidAccessToken();
    if (!token) {
      this.userReplays = [];
      return [];
    }
    this.isLoadingReplays = true;
    try {
      const res = await fetch(
        `${this.supabaseUrl}/rest/v1/user_replays?user_id=eq.${encodeURIComponent(this.id)}&order=created_at.desc`,
        { headers: this.supabaseHeaders(token) }
      );
      if (res.ok) {
        const rows: UserReplayRow[] = await res.json();
        this.userReplays = Array.isArray(rows) ? rows : [];
        return this.userReplays;
      }
      return [];
    } catch (err) {
      console.warn('[userProfile] Error cargando repeticiones:', err);
      return [];
    } finally {
      this.isLoadingReplays = false;
    }
  }

  public async uploadUserReplay(replayFile: LxrReplayFile, customName?: string): Promise<UserReplayRow> {
    if (!this.isAuthenticated || !this.id) {
      throw new Error('Debes iniciar sesión con Google para guardar repeticiones en la nube.');
    }
    const token = await this.ensureValidAccessToken();
    if (!token) {
      throw new Error(this.authError || 'Tu sesión expiró. Vuelve a iniciar sesión.');
    }

    // 1. Obtener lista actual para certificar el límite de 10
    const currentList = await this.fetchUserReplays();
    if (currentList.length >= 10) {
      // Auto-prune de la(s) más antigua(s) para dejar espacio
      const toDelete = currentList.slice(9);
      for (const old of toDelete) {
        await this.deleteUserReplay(old.id, old.storage_path);
      }
    }

    const activeToken = (await this.ensureValidAccessToken()) ?? token;
    if (!activeToken) {
      throw new Error(this.authError || 'Tu sesión expiró. Vuelve a iniciar sesión.');
    }

    // 2. Comprimir con GZIP
    const { compressReplayGzip } = await import('../../recorder/MatchRecorder.svelte.js');
    const compressed = await compressReplayGzip(replayFile);
    const replayId =
      typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
        ? crypto.randomUUID()
        : `rep_${Date.now()}`;
    const storagePath = `${this.id}/${replayId}.lxr.gz`;

    // 3. Subir archivo comprimido a Supabase Storage bucket 'replays'
    const uploadRes = await fetch(`${this.supabaseUrl}/storage/v1/object/replays/${storagePath}`, {
      method: 'POST',
      headers: {
        apikey: this.supabaseKey,
        Authorization: `Bearer ${activeToken}`,
        'Content-Type': 'application/gzip',
        'x-upsert': 'true'
      },
      body: compressed as unknown as BodyInit
    });

    if (!uploadRes.ok) {
      const err = await uploadRes.json().catch(() => ({}));
      throw new Error(err.message || 'Error al subir la repetición a Storage.');
    }

    // 4. Insertar fila en public.user_replays
    const safeName =
      (customName || replayFile.roomName || 'Partida grabada').trim().slice(0, 60) || 'Partida grabada';
    const rowPayload = {
      user_id: this.id,
      name: safeName,
      storage_path: storagePath,
      stadium_id: replayFile.stadiumId || 'mediano',
      duration_seconds: Math.max(1, Math.round(replayFile.durationSeconds)),
      red_score: replayFile.redScore ?? 0,
      blue_score: replayFile.blueScore ?? 0,
      red_acronym: String((replayFile.redKit as any)?.tag || 'RED').slice(0, 6),
      blue_acronym: String((replayFile.blueKit as any)?.tag || 'BLUE').slice(0, 6),
      file_size_bytes: compressed.byteLength
    };

    const dbRes = await fetch(`${this.supabaseUrl}/rest/v1/user_replays`, {
      method: 'POST',
      headers: {
        ...this.supabaseHeaders(activeToken),
        Prefer: 'return=representation'
      },
      body: JSON.stringify(rowPayload)
    });

    if (!dbRes.ok) {
      // Limpiar objeto huérfano en Storage si falló el registro en DB
      await fetch(`${this.supabaseUrl}/storage/v1/object/replays/${storagePath}`, {
        method: 'DELETE',
        headers: {
          apikey: this.supabaseKey,
          Authorization: `Bearer ${activeToken}`
        }
      }).catch(() => {});
      const err = await dbRes.json().catch(() => ({}));
      throw new Error(err.message || 'Error al registrar la repetición en la base de datos.');
    }

    const insertedRows: UserReplayRow[] = await dbRes.json();
    const inserted = insertedRows[0]!;
    await this.fetchUserReplays();
    return inserted;
  }

  public async downloadUserReplay(storagePath: string): Promise<LxrReplayFile> {
    const token = await this.ensureValidAccessToken();
    if (!token) {
      throw new Error(this.authError || 'Usuario no autenticado.');
    }
    const res = await fetch(`${this.supabaseUrl}/storage/v1/object/replays/${storagePath}`, {
      headers: {
        apikey: this.supabaseKey,
        Authorization: `Bearer ${token}`
      }
    });
    if (!res.ok) {
      throw new Error('No se pudo descargar la repetición del servidor.');
    }
    const buf = await res.arrayBuffer();
    const { decompressReplayGzip } = await import('../../recorder/MatchRecorder.svelte.js');
    return decompressReplayGzip(buf);
  }

  public async deleteUserReplay(id: string, storagePath: string): Promise<void> {
    const token = await this.ensureValidAccessToken();
    if (!token) return;
    try {
      await fetch(`${this.supabaseUrl}/storage/v1/object/replays/${storagePath}`, {
        method: 'DELETE',
        headers: {
          apikey: this.supabaseKey,
          Authorization: `Bearer ${token}`
        }
      });
      await fetch(`${this.supabaseUrl}/rest/v1/user_replays?id=eq.${encodeURIComponent(id)}`, {
        method: 'DELETE',
        headers: this.supabaseHeaders(token)
      });
    } finally {
      this.userReplays = this.userReplays.filter((r) => r.id !== id);
    }
  }

  public async renameUserReplay(id: string, newName: string): Promise<void> {
    const token = await this.ensureValidAccessToken();
    if (!token) return;
    const clean = newName.trim().slice(0, 60);
    if (!clean) return;
    const res = await fetch(`${this.supabaseUrl}/rest/v1/user_replays?id=eq.${encodeURIComponent(id)}`, {
      method: 'PATCH',
      headers: {
        ...this.supabaseHeaders(token),
        Prefer: 'return=representation'
      },
      body: JSON.stringify({ name: clean })
    });
    if (res.ok) {
      const item = this.userReplays.find((r) => r.id === id);
      if (item) item.name = clean;
    }
  }

  public async deleteAccount(): Promise<{ ok: boolean; error?: string }> {
    if (!this.isAuthenticated || this.isGuest) {
      return { ok: false, error: 'Solo las cuentas registradas pueden eliminarse.' };
    }

    let token = await this.ensureValidAccessToken();
    if (!token) {
      return { ok: false, error: this.authError || 'Tu sesión expiró. Vuelve a iniciar sesión.' };
    }

    this.authError = null;
    try {
      // Limpiar repeticiones del usuario en Storage antes de revocar el perfil/auth
      await this.fetchUserReplays().catch(() => []);
      const replaysToRemove = [...this.userReplays];
      await Promise.allSettled(
        replaysToRemove.map((r) => this.deleteUserReplay(r.id, r.storage_path))
      );

      let rpcRes = await fetch(`${this.supabaseUrl}/rest/v1/rpc/delete_own_account`, {
        method: 'POST',
        headers: this.supabaseHeaders(token),
        body: JSON.stringify({})
      });

      if (rpcRes.status === 401) {
        const refreshed = await this.ensureValidAccessToken(true);
        if (!refreshed) {
          return { ok: false, error: 'Tu sesión expiró. Vuelve a iniciar sesión.' };
        }
        token = refreshed;
        rpcRes = await fetch(`${this.supabaseUrl}/rest/v1/rpc/delete_own_account`, {
          method: 'POST',
          headers: this.supabaseHeaders(token),
          body: JSON.stringify({})
        });
      }

      if (rpcRes.ok) {
        const raw = await rpcRes.json().catch(() => null);
        const result = Array.isArray(raw) ? raw[0] : raw;
        if (result && result.success === false) {
          return { ok: false, error: String(result.error || 'No se pudo eliminar la cuenta.') };
        }
      } else {
        const fallbackRes = await fetch(resolveApiUrl('/api/auth/delete-account'), {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`
          }
        }).catch(() => null);

        if (!fallbackRes || !fallbackRes.ok) {
          const errBody = fallbackRes ? await fallbackRes.json().catch(() => null) : null;
          return {
            ok: false,
            error: String(errBody?.error || 'No se pudo completar la eliminación de la cuenta.')
          };
        }
      }

      this.userReplays = [];
      this.resetSessionFields();
      this.authNotice = 'Tu cuenta ha sido eliminada permanentemente.';
      gameUI.setPlayerNickname('');
      return { ok: true };
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Error al eliminar la cuenta.';
      this.authError = msg;
      return { ok: false, error: msg };
    }
  }

  public pushNotification(title: string, body: string, kind: UserNotification['kind'] = 'system'): void {
    const note: UserNotification = {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      title,
      body,
      createdAt: Date.now(),
      read: false,
      kind
    };
    this.notifications = [note, ...this.notifications].slice(0, 20);
  }

  public markNotificationsRead(): void {
    this.notifications = this.notifications.map((n) => ({ ...n, read: true }));
  }

  public async loadProgressionAndInventory(): Promise<void> {
    const todayUtc = new Date().toISOString().slice(0, 10);
    const baseMissions = getDailyMissionsForDate(todayUtc);

    if (!this.isAuthenticated || this.isGuest || !this.id || typeof fetch !== 'function') {
      this.dailyMissions = baseMissions.map((m) => ({ ...m, progress: 0, claimed: false }));
      return;
    }

    const token = await this.ensureValidAccessToken();
    if (!token) return;

    try {
      const [invRes, progRes, achRes] = await Promise.all([
        fetch(
          `${this.supabaseUrl}/rest/v1/user_inventory?user_id=eq.${encodeURIComponent(this.id)}&select=cosmetic_id`,
          { headers: this.supabaseHeaders(token) }
        ).catch(() => null),
        fetch(
          `${this.supabaseUrl}/rest/v1/user_daily_missions?user_id=eq.${encodeURIComponent(this.id)}&mission_date=eq.${todayUtc}&select=mission_id,progress,claimed`,
          { headers: this.supabaseHeaders(token) }
        ).catch(() => null),
        fetch(
          `${this.supabaseUrl}/rest/v1/user_achievements?user_id=eq.${encodeURIComponent(this.id)}&select=achievement_id`,
          { headers: this.supabaseHeaders(token) }
        ).catch(() => null)
      ]);

      if (invRes?.ok) {
        const rows = (await invRes.json().catch(() => [])) as Array<{ cosmetic_id?: string }>;
        if (Array.isArray(rows)) {
          this.inventoryIds = rows.map((r) => String(r.cosmetic_id || '')).filter(Boolean);
        }
      }

      if (achRes?.ok) {
        const rows = (await achRes.json().catch(() => [])) as Array<{ achievement_id?: string }>;
        if (Array.isArray(rows)) {
          this.achievements = rows.map((r) => String(r.achievement_id || '')).filter(Boolean);
        }
      }

      if (progRes?.ok) {
        const rows = (await progRes.json().catch(() => [])) as Array<{
          mission_id: string;
          progress: number;
          claimed: boolean;
        }>;
        const map = new Map(rows.map((r) => [r.mission_id, r]));
        this.dailyMissions = baseMissions.map((m) => {
          const hit = map.get(m.id);
          return {
            ...m,
            progress: Math.min(m.targetValue, Math.max(0, Number(hit?.progress ?? 0))),
            claimed: Boolean(hit?.claimed)
          };
        });
      } else {
        this.dailyMissions = baseMissions.map((m) => ({ ...m, progress: 0, claimed: false }));
      }
    } catch {
      // Keep current mission/inventory state when offline
    }
  }

  public async equipCosmetic(cosmeticId: string): Promise<{ ok: boolean; error?: string }> {
    const cleanId = String(cosmeticId || '').trim();
    if (!cleanId) return { ok: false, error: 'Cosmético inválido.' };

    // Invitados: solo presets de avatar gratuitos en sesión local
    if (this.isGuest || !this.isAuthenticated) {
      if (cleanId.startsWith('preset_')) {
        this.avatarPresetId = cleanId;
        this.avatarUrl = null;
        gameUI.onProfileUpdated?.();
        return { ok: true };
      }
      return {
        ok: false,
        error: 'Inicia sesión con una cuenta verificada para equipar marcos y títulos.'
      };
    }

    if (cleanId !== 'tag_none' && !this.unlockedCosmeticSet.has(cleanId)) {
      return { ok: false, error: 'Aún no has desbloqueado este cosmético.' };
    }

    const token = await this.ensureValidAccessToken();
    if (!token) return { ok: false, error: 'Sesión expirada. Vuelve a iniciar sesión.' };

    try {
      const res = await fetch(`${this.supabaseUrl}/rest/v1/rpc/equip_cosmetic`, {
        method: 'POST',
        headers: this.supabaseHeaders(token),
        body: JSON.stringify({ p_cosmetic_id: cleanId })
      });
      if (!res.ok) {
        const errPayload = await res.json().catch(() => null);
        return {
          ok: false,
          error: String(errPayload?.message || errPayload?.error || `Error ${res.status} equipando cosmético.`)
        };
      }
      const data = await res.json().catch(() => null);
      const result = Array.isArray(data) ? data[0] : data;
      if (result && result.success === false) {
        return { ok: false, error: String(result.error || 'No se pudo equipar.') };
      }
      if (cleanId !== 'tag_none' && !this.inventoryIds.includes(cleanId)) {
        this.inventoryIds = [...this.inventoryIds, cleanId];
      }
    } catch {
      // Optimistic local fallback if RPC unreachable in offline tests
    }

    if (cleanId === 'tag_none') {
      this.equippedTagId = null;
    } else if (cleanId.startsWith('preset_')) {
      this.avatarPresetId = cleanId;
      this.avatarUrl = null;
    } else if (cleanId.startsWith('frame_')) {
      this.equippedFrameId = cleanId;
    } else if (cleanId.startsWith('tag_')) {
      this.equippedTagId = cleanId;
    } else if (cleanId.startsWith('turbo_')) {
      this.equippedTurboId = cleanId;
    } else if (cleanId.startsWith('magnus_')) {
      this.equippedMagnusId = cleanId;
    } else if (cleanId.startsWith('explosion_')) {
      this.equippedExplosionId = cleanId;
    } else if (cleanId.startsWith('ball_')) {
      const skin = cleanId.replace(/^ball_/, '');
      this.equippedBallId = skin;
      gameUI.settings.ballSkin = skin as BallSkinType;
      gameUI.saveSettings();
    } else if (cleanId.startsWith('pitch_')) {
      const nextPitch = normalizePitchDesignId(cleanId);
      this.equippedPitchId = nextPitch;
      gameUI.settings.pitchDesign = nextPitch;
      gameUI.saveSettings();
    }

    this.persistSession();
    gameUI.onProfileUpdated?.();
    return { ok: true };
  }

  public async purchaseCosmetic(
    cosmeticId: string
  ): Promise<{ ok: boolean; coins?: number; error?: string }> {
    const cleanId = String(cosmeticId || '').trim();
    if (!cleanId) return { ok: false, error: 'Artículo inválido.' };
    if (this.isGuest || !this.isAuthenticated || !this.isVerified) {
      return { ok: false, error: 'Solo cuentas verificadas pueden comprar en la Tienda.' };
    }
    if (this.unlockedCosmeticSet.has(cleanId)) {
      return { ok: false, error: 'Ya posees este cosmético.' };
    }
    const item = ALL_COSMETIC_CATALOG.find((c) => c.id === cleanId);
    if (!item || item.unlockSource !== 'shop') {
      return { ok: false, error: 'Este artículo no está disponible en Tienda.' };
    }
    if (this.coins < item.priceCoins) {
      return { ok: false, error: 'Créditos Legacy insuficientes.' };
    }

    const token = await this.ensureValidAccessToken();
    if (!token) return { ok: false, error: 'Tu sesión expiró. Vuelve a iniciar sesión.' };

    try {
      let data: any = null;
      const apiRes = await fetch(resolveApiUrl('/api/shop/purchase'), {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`
        },
        body: JSON.stringify({ cosmeticId: cleanId })
      }).catch(() => null);

      const ct = apiRes?.headers.get('content-type') || '';
      if (apiRes && ct.includes('application/json')) {
        data = await apiRes.json().catch(() => null);
      } else {
        const rpcRes = await fetch(`${this.supabaseUrl}/rest/v1/rpc/purchase_cosmetic`, {
          method: 'POST',
          headers: this.supabaseHeaders(token),
          body: JSON.stringify({ p_cosmetic_id: cleanId })
        });
        data = await rpcRes.json().catch(() => null);
      }

      const result = Array.isArray(data) ? data[0] : data;
      if (!result || result.success === false) {
        return { ok: false, error: String(result?.error || 'No se pudo completar la compra.') };
      }

      if (typeof result.coins === 'number') {
        this.coins = result.coins;
      } else {
        this.coins = Math.max(0, this.coins - item.priceCoins);
      }
      if (!this.inventoryIds.includes(cleanId)) {
        this.inventoryIds = [...this.inventoryIds, cleanId];
      }
      this.pushNotification('Compra completada', `Adquiriste "${item.name}".`, 'unlock');
      this.persistSession();
      return { ok: true, coins: this.coins };
    } catch (err: any) {
      return { ok: false, error: err?.message || 'Error de conexión realizando compra.' };
    }
  }

  public async uploadCustomAvatar(webpBlob: Blob): Promise<{ ok: boolean; avatarUrl?: string; error?: string }> {
    const gate = canUploadCustomAvatar({
      isGuest: this.isGuest,
      isVerified: this.isVerified,
      level: this.level,
      prestige: this.prestige,
      avatarUpdatedAt: this.avatarUpdatedAt
    });
    if (!gate.allowed) {
      return { ok: false, error: gate.reason };
    }
    if (!this.id) {
      return { ok: false, error: 'Cuenta no identificada.' };
    }
    if (webpBlob.type !== 'image/webp') {
      return { ok: false, error: 'La imagen debe estar en formato WebP.' };
    }
    if (webpBlob.size > AVATAR_MAX_BYTES) {
      return { ok: false, error: 'La imagen WebP supera el límite de 150 KB.' };
    }

    const token = await this.ensureValidAccessToken();
    if (!token) return { ok: false, error: 'Tu sesión expiró. Vuelve a iniciar sesión.' };

    const storagePath = `${this.id}/avatar.webp`;
    try {
      let uploadRes = await fetch(`${this.supabaseUrl}/storage/v1/object/avatars/${storagePath}`, {
        method: 'POST',
        headers: {
          apikey: this.supabaseKey,
          Authorization: `Bearer ${token}`,
          'Content-Type': 'image/webp',
          'x-upsert': 'true'
        },
        body: webpBlob
      });

      if (!uploadRes.ok) {
        uploadRes = await fetch(`${this.supabaseUrl}/storage/v1/object/avatars/${storagePath}`, {
          method: 'PUT',
          headers: {
            apikey: this.supabaseKey,
            Authorization: `Bearer ${token}`,
            'Content-Type': 'image/webp',
            'x-upsert': 'true'
          },
          body: webpBlob
        });
      }

      if (!uploadRes.ok) {
        const err = await uploadRes.json().catch(() => ({}));
        return { ok: false, error: String(err?.message || err?.error || 'Error al subir la imagen a Storage.') };
      }

      const publicUrl = `${this.supabaseUrl}/storage/v1/object/public/avatars/${storagePath}?v=${Date.now()}`;
      const rpcRes = await fetch(`${this.supabaseUrl}/rest/v1/rpc/update_avatar_metadata`, {
        method: 'POST',
        headers: this.supabaseHeaders(token),
        body: JSON.stringify({ p_avatar_url: publicUrl })
      });

      if (!rpcRes.ok) {
        const errPayload = await rpcRes.json().catch(() => ({}));
        return {
          ok: false,
          error: String(errPayload?.message || errPayload?.error || `Error ${rpcRes.status} guardando metadata del avatar.`)
        };
      }
      const raw = await rpcRes.json().catch(() => null);
      const result = Array.isArray(raw) ? raw[0] : raw;
      if (result && result.success === false) {
        return { ok: false, error: String(result.error || 'No se pudo actualizar el avatar.') };
      }

      this.avatarUrl = publicUrl;
      this.avatarUpdatedAt = new Date().toISOString();
      this.persistSession();
      gameUI.onProfileUpdated?.();
      return { ok: true, avatarUrl: publicUrl };
    } catch (err: unknown) {
      return { ok: false, error: err instanceof Error ? err.message : 'Error de red subiendo avatar.' };
    }
  }

  public async claimDailyMission(missionId: string): Promise<{ ok: boolean; error?: string; xpGained?: number; coinsGained?: number }> {
    if (this.isGuest || !this.isAuthenticated) {
      return { ok: false, error: 'Inicia sesión para reclamar misiones diarias.' };
    }
    const mission = this.dailyMissions.find((m) => m.id === missionId);
    if (!mission) return { ok: false, error: 'Misión no encontrada.' };
    if (mission.claimed) return { ok: false, error: 'Misión ya reclamada.' };
    if (mission.progress < mission.targetValue) {
      return { ok: false, error: 'Aún no completas el objetivo.' };
    }

    const token = await this.ensureValidAccessToken();
    if (!token) return { ok: false, error: 'Sesión expirada.' };

    try {
      const res = await fetch(`${this.supabaseUrl}/rest/v1/rpc/claim_daily_mission`, {
        method: 'POST',
        headers: this.supabaseHeaders(token),
        body: JSON.stringify({ p_mission_id: missionId })
      });
      if (!res.ok) {
        return { ok: false, error: 'No se pudo reclamar la misión en el servidor.' };
      }
      const raw = await res.json().catch(() => null);
      const result = Array.isArray(raw) ? raw[0] : raw;
      if (!result || result.success !== true) {
        return { ok: false, error: String(result?.error || 'No se pudo reclamar la misión.') };
      }

      const prevLevel = this.level;
      const prevPrestige = this.prestige;
      this.xp = Number(result.xp ?? this.xp + mission.rewardXp);
      this.level = Math.max(1, Number(result.level ?? this.level));
      this.prestige = Math.max(0, Number(result.prestige ?? this.prestige));
      this.coins = Math.max(0, Number(result.coins ?? this.coins + mission.rewardCoins));
      this.dailyMissions = this.dailyMissions.map((m) =>
        m.id === missionId ? { ...m, claimed: true } : m
      );
      if (Array.isArray(result.unlocked_cosmetics)) {
        const merged = new Set(this.inventoryIds);
        for (const id of result.unlocked_cosmetics) merged.add(String(id));
        this.inventoryIds = Array.from(merged);
      }
      if (this.level > prevLevel || this.prestige > prevPrestige) {
        this.pushNotification('¡Subiste de Nivel!', `Alcanzaste Nivel ${this.level}`, 'level_up');
      }
      this.pushNotification(
        'Misión completada',
        `+${mission.rewardXp} XP y +${mission.rewardCoins} Créditos Legacy.`,
        'mission'
      );
      this.persistSession();
      gameUI.onProfileUpdated?.();
      return { ok: true, xpGained: mission.rewardXp, coinsGained: mission.rewardCoins };
    } catch {
      return { ok: false, error: 'Error de red reclamando misión.' };
    }
  }

  public scheduleUserKitsCloudSave(
    localKit: TeamKitConfig,
    visitorKit: TeamKitConfig,
    delayMs: number = 800
  ): void {
    if (this.isGuest || !this.isAuthenticated || !this.isVerified) return;
    this.pendingKitsPayload = {
      localKit: { ...localKit },
      visitorKit: { ...visitorKit }
    };
    this.kitsCloudSyncStatus = 'saving';
    this.kitsCloudSyncError = null;
    if (this.kitsSaveTimer) {
      clearTimeout(this.kitsSaveTimer);
    }
    this.kitsSaveTimer = setTimeout(() => {
      this.kitsSaveTimer = null;
      const pending = this.pendingKitsPayload;
      this.pendingKitsPayload = null;
      if (pending) {
        void this.saveUserKitsToCloud(pending.localKit, pending.visitorKit);
      }
    }, Math.max(0, delayMs));
  }

  public async saveUserKitsToCloud(
    localKit: TeamKitConfig,
    visitorKit: TeamKitConfig
  ): Promise<{ ok: boolean; error?: string }> {
    if (this.isGuest || !this.isAuthenticated || !this.isVerified) {
      return { ok: false, error: 'Requiere cuenta oficial verificada.' };
    }
    const token = await this.ensureValidAccessToken().catch(() => this.jwt);
    if (!token) {
      this.kitsCloudSyncStatus = 'error';
      this.kitsCloudSyncError = 'Sesión expirada.';
      return { ok: false, error: 'Sesión expirada.' };
    }

    this.kitsCloudSyncStatus = 'saving';
    this.kitsCloudSyncError = null;

    try {
      const apiRes = await this.tryServerApi('/api/profile/kits', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`
        },
        body: JSON.stringify({ localKit, visitorKit })
      });
      if (apiRes.handled) {
        if (!apiRes.ok) {
          this.kitsCloudSyncStatus = 'error';
          this.kitsCloudSyncError = apiRes.data?.error || 'Error al guardar en la nube.';
          return { ok: false, error: this.kitsCloudSyncError ?? undefined };
        }
        this.kitsCloudSyncStatus = 'saved';
        this.kitsCloudSyncError = null;
        return { ok: true };
      }

      const rpcRes = await fetch(`${this.supabaseUrl}/rest/v1/rpc/save_user_kits`, {
        method: 'POST',
        headers: this.supabaseHeaders(token),
        body: JSON.stringify({
          p_local_kit: localKit,
          p_visitor_kit: visitorKit
        })
      });
      const rpcData = await rpcRes.json().catch(() => ({}));
      if (!rpcRes.ok || rpcData?.success === false) {
        const msg = rpcData?.error || rpcData?.message || 'Error al guardar equipaciones.';
        this.kitsCloudSyncStatus = 'error';
        this.kitsCloudSyncError = msg;
        return { ok: false, error: msg };
      }
      this.kitsCloudSyncStatus = 'saved';
      this.kitsCloudSyncError = null;
      return { ok: true };
    } catch {
      this.kitsCloudSyncStatus = 'error';
      this.kitsCloudSyncError = 'Sin conexión al guardar equipaciones.';
      return { ok: false, error: 'Sin conexión al guardar equipaciones.' };
    }
  }

  public applyMatchProgressionResult(payload: { players?: Array<any> }): void {
    if (!this.id || !Array.isArray(payload?.players)) return;
    const mine = payload.players.find((p) => String(p?.player_id) === this.id);
    if (!mine) return;

    const prevLevel = this.level;
    const prevPrestige = this.prestige;
    this.xp = Math.max(0, Number(mine.total_xp ?? this.xp));
    this.level = Math.max(1, Number(mine.level ?? this.level));
    this.prestige = Math.max(0, Number(mine.prestige ?? this.prestige));
    this.coins = Math.max(0, Number(mine.coins ?? this.coins));

    const xpGained = Number(mine.xp_gained ?? 0);
    const coinsGained = Number(mine.coins_gained ?? 0);
    if (xpGained > 0 || coinsGained > 0) {
      this.pushNotification('Recompensa de Partido', `+${xpGained} XP · +${coinsGained} Créditos Legacy`, 'system');
    }
    if (this.level > prevLevel || this.prestige > prevPrestige) {
      this.pushNotification('¡Nuevo Nivel!', `Ahora eres Nivel ${this.level}`, 'level_up');
    }
    if (Array.isArray(mine.unlocked_cosmetics) && mine.unlocked_cosmetics.length > 0) {
      const merged = new Set(this.inventoryIds);
      for (const cid of mine.unlocked_cosmetics) merged.add(String(cid));
      this.inventoryIds = Array.from(merged);
      this.pushNotification(
        'Cosmético desbloqueado',
        `Has desbloqueado ${mine.unlocked_cosmetics.length} nuevo(s) artículo(s) de perfil.`,
        'unlock'
      );
    }
    this.persistSession();
    void this.loadProgressionAndInventory();
    gameUI.onProfileUpdated?.();
  }
}

export const userProfile = new UserProfileStore();
