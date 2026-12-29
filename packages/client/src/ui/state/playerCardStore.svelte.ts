import { gameUI, type RosterPlayer } from './gameUI.svelte.js';
import { userProfile } from './userProfile.svelte.js';
import { presenceStore } from './PresenceStore.svelte.js';
import { resolveApiUrl } from '../../net/apiBase.js';

export const PLAYER_CARD_CACHE_TTL_MS = 60_000;

export type ReportReason = 'toxic_chat' | 'offensive_avatar' | 'cheating' | 'griefing_afk' | 'other';

export interface PlayerCardTarget {
  accountId?: string | null;
  playerId?: number | null;
  nickname: string;
  isGuest?: boolean;
  isBot?: boolean;
  isHost?: boolean;
  isAdmin?: boolean;
  isCaptain?: boolean;
  team?: 'red' | 'blue' | 'spectator';
  countryCode?: string;
  avatarUrl?: string | null;
  avatarPresetId?: string;
  frameId?: string;
  tagId?: string | null;
  level?: number;
  prestige?: number;
  roomStats?: {
    points: number;
    goals: number;
    assists: number;
    saves: number;
    passes: number;
    shots: number;
  } | null;
}

export interface PlayerCardData {
  id: string;
  username: string;
  displayName: string;
  role: string;
  isVerified: boolean;
  avatarUrl: string | null;
  avatarPresetId: string;
  xp: number;
  level: number;
  prestige: number;
  equippedFrameId: string;
  equippedTagId: string | null;
  allowDmFrom: 'all' | 'friends' | 'none';
  club: { id: string; name: string; acronym: string; crestId?: string; role?: string } | null;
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
}

interface CachedCardEntry {
  data: PlayerCardData;
  fetchedAtMs: number;
}

export function computePopoverPosition(
  anchorX: number,
  anchorY: number,
  cardWidth: number = 320,
  cardHeight: number = 420,
  viewportW: number = 1280,
  viewportH: number = 720,
  reservedRightPx: number = 0
): { left: number; top: number } {
  const margin = 12;
  const maxRight = Math.max(cardWidth + margin, viewportW - reservedRightPx - margin);
  let left = anchorX + 10;
  if (left + cardWidth > maxRight) {
    left = Math.max(margin, anchorX - cardWidth - 10);
  }
  if (left + cardWidth > maxRight) {
    left = Math.max(margin, maxRight - cardWidth);
  }
  let top = anchorY + 8;
  if (top + cardHeight > viewportH - margin) {
    top = Math.max(margin, viewportH - cardHeight - margin);
  }
  if (top < margin) top = margin;
  return { left: Math.round(left), top: Math.round(top) };
}

class PlayerCardStore {
  public visible = $state<boolean>(false);
  public anchorX = $state<number>(0);
  public anchorY = $state<number>(0);
  public target = $state<PlayerCardTarget | null>(null);
  public cardData = $state<PlayerCardData | null>(null);
  public isLoading = $state<boolean>(false);
  public error = $state<string | null>(null);
  public statsScope = $state<'global' | 'room'>('global');
  public showReportPanel = $state<boolean>(false);
  public reportStatus = $state<string | null>(null);
  public isSubmittingReport = $state<boolean>(false);
  public mutedKeys = $state<Set<string>>(new Set());

  private readonly cache = new Map<string, CachedCardEntry>();
  private openSeq = 0;

  private getMuteKey(accountId?: string | null, nickname?: string | null): string {
    if (accountId && accountId.trim()) return `uid:${accountId.trim()}`;
    return `nick:${String(nickname || '').trim().toLowerCase()}`;
  }

  public isMuted(accountId?: string | null, nickname?: string | null): boolean {
    if (accountId && this.mutedKeys.has(`uid:${accountId.trim()}`)) return true;
    const nickKey = nickname ? `nick:${nickname.trim().toLowerCase()}` : '';
    return Boolean(nickKey && this.mutedKeys.has(nickKey));
  }

  public toggleMute(accountId?: string | null, nickname?: string | null): boolean {
    const next = new Set(this.mutedKeys);
    const uidKey = accountId && accountId.trim() ? `uid:${accountId.trim()}` : null;
    const nickKey = nickname && nickname.trim() ? `nick:${nickname.trim().toLowerCase()}` : null;
    const currentlyMuted = this.isMuted(accountId, nickname);

    if (currentlyMuted) {
      if (uidKey) next.delete(uidKey);
      if (nickKey) next.delete(nickKey);
    } else {
      if (uidKey) next.add(uidKey);
      if (nickKey) next.add(nickKey);
    }
    this.mutedKeys = next;
    return !currentlyMuted;
  }

  public getCachedCard(accountId: string, nowMs: number = Date.now()): PlayerCardData | null {
    const hit = this.cache.get(accountId);
    if (!hit) return null;
    if (nowMs - hit.fetchedAtMs > PLAYER_CARD_CACHE_TTL_MS) {
      this.cache.delete(accountId);
      return null;
    }
    return hit.data;
  }

  public clearCache(): void {
    this.cache.clear();
  }

  public close(): void {
    this.openSeq++;
    this.visible = false;
    this.showReportPanel = false;
    this.reportStatus = null;
    presenceStore.setInspectedUserId(null);
  }

  public openFromRosterPlayer(
    player: RosterPlayer,
    anchor: { x: number; y: number },
    isCaptain: boolean = false
  ): void {
    const matchedStats = [...gameUI.redTeamStats, ...gameUI.blueTeamStats].find(
      (s) => s.nickname.toLowerCase() === (player.nickname || player.name || '').toLowerCase()
    );
    void this.open(
      {
        accountId: player.accountId ?? null,
        playerId: player.id,
        nickname: player.nickname || player.name || `Jugador ${player.id}`,
        isGuest: player.isGuest ?? /^inv_/i.test(player.nickname || ''),
        isBot: player.isBot,
        isHost: player.isHost,
        isAdmin: player.isAdmin,
        isCaptain,
        team: player.team,
        countryCode: player.countryCode,
        avatarUrl: player.avatarUrl ?? null,
        avatarPresetId: player.avatarPresetId ?? 'preset_cyber_01',
        frameId: player.frameId ?? 'frame_default',
        tagId: player.tagId ?? null,
        level: player.level ?? 1,
        prestige: player.prestige ?? 0,
        roomStats: matchedStats
          ? {
              points: matchedStats.points ?? 0,
              goals: matchedStats.goals ?? 0,
              assists: matchedStats.assists ?? 0,
              saves: matchedStats.saves ?? 0,
              passes: matchedStats.passes ?? 0,
              shots: matchedStats.shots ?? 0
            }
          : null
      },
      anchor
    );
  }

  public async open(
    target: PlayerCardTarget,
    anchor: { x: number; y: number },
    nowMs: number = Date.now()
  ): Promise<void> {
    const seq = ++this.openSeq;
    this.target = target;
    this.anchorX = anchor.x;
    this.anchorY = anchor.y;
    this.statsScope = 'global';
    this.showReportPanel = false;
    this.reportStatus = null;
    this.error = null;
    this.visible = true;

    const isGuestTarget = Boolean(
      target.isGuest ||
        target.isBot ||
        !target.accountId ||
        /^inv_/i.test(target.nickname)
    );
    if (isGuestTarget) {
      this.cardData = null;
      this.isLoading = false;
      presenceStore.setInspectedUserId(null);
      return;
    }

    const accountId = target.accountId!;
    if (userProfile.isAuthenticated && !userProfile.isGuest && userProfile.id === accountId) {
      presenceStore.setInspectedUserId(null);
      this.cardData = {
        id: accountId,
        username: userProfile.username,
        displayName: userProfile.displayName || userProfile.username,
        role: userProfile.role,
        isVerified: userProfile.isVerified,
        avatarUrl: userProfile.avatarUrl,
        avatarPresetId: userProfile.avatarPresetId,
        xp: userProfile.xp,
        level: userProfile.level,
        prestige: userProfile.prestige,
        equippedFrameId: userProfile.equippedFrameId,
        equippedTagId: userProfile.equippedTagId,
        allowDmFrom: userProfile.allowDmFrom,
        club: null,
        elo: userProfile.elo,
        matchesPlayed: userProfile.stats.matchesPlayed,
        wins: userProfile.stats.wins,
        losses: userProfile.stats.losses,
        draws: userProfile.stats.draws,
        goals: userProfile.stats.goals,
        assists: userProfile.stats.assists,
        saves: userProfile.stats.saves,
        mvpCount: userProfile.stats.mvpCount,
        achievements: [...userProfile.achievements]
      };
      this.isLoading = false;
      return;
    }

    const cached = this.getCachedCard(accountId, nowMs);
    presenceStore.setInspectedUserId(accountId);
    if (cached) {
      this.cardData = cached;
      this.isLoading = false;
      return;
    }

    this.cardData = null;
    this.isLoading = true;
    try {
      const loaded = await this.fetchPlayerCard(accountId);
      if (seq !== this.openSeq) return;
      if (loaded) {
        this.cache.set(accountId, { data: loaded, fetchedAtMs: nowMs });
        this.cardData = loaded;
      } else {
        this.error = 'No se pudo cargar la tarjeta del jugador.';
      }
    } catch {
      if (seq === this.openSeq) {
        this.error = 'Error de red cargando la tarjeta.';
      }
    } finally {
      if (seq === this.openSeq) {
        this.isLoading = false;
      }
    }
  }

  private async fetchPlayerCard(accountId: string): Promise<PlayerCardData | null> {
    if (typeof fetch !== 'function') return null;

    // 1. Try local server endpoint
    try {
      const apiRes = await fetch(resolveApiUrl(`/api/players/${encodeURIComponent(accountId)}/card`));
      const ct = apiRes.headers.get('content-type') || '';
      if (apiRes.ok && ct.includes('application/json')) {
        const body = await apiRes.json();
        const c = body?.card;
        if (c && c.id) {
          return {
            id: String(c.id),
            username: String(c.username),
            displayName: String(c.displayName ?? c.display_name ?? c.username),
            role: String(c.role ?? 'jugador'),
            isVerified: Boolean(c.isVerified ?? c.is_verified),
            avatarUrl: c.avatarUrl ?? c.avatar_url ?? null,
            avatarPresetId: String(c.avatarPresetId ?? c.avatar_preset_id ?? 'preset_cyber_01'),
            xp: Number(c.xp ?? 0),
            level: Math.max(1, Number(c.level ?? 1)),
            prestige: Math.max(0, Number(c.prestige ?? 0)),
            equippedFrameId: String(c.equippedFrameId ?? c.equipped_frame_id ?? 'frame_default'),
            equippedTagId: c.equippedTagId ?? c.equipped_tag_id ?? null,
            allowDmFrom: c.allowDmFrom ?? 'friends',
            club: c.club ?? null,
            elo: Number(c.elo ?? 1000),
            matchesPlayed: Number(c.matchesPlayed ?? c.matches_played ?? 0),
            wins: Number(c.wins ?? 0),
            losses: Number(c.losses ?? 0),
            draws: Number(c.draws ?? 0),
            goals: Number(c.goals ?? 0),
            assists: Number(c.assists ?? 0),
            saves: Number(c.saves ?? 0),
            mvpCount: Number(c.mvpCount ?? c.mvp_count ?? 0),
            achievements: Array.isArray(c.achievements) ? c.achievements : []
          };
        }
      }
    } catch {
      // Fallback to direct Supabase RPC
    }

    // 2. Fallback direct Supabase RPC get_player_card
    const supabaseUrl = (userProfile as any).supabaseUrl as string;
    const supabaseKey = (userProfile as any).supabaseKey as string;
    if (!supabaseUrl || !supabaseKey) return null;

    const rpcRes = await fetch(`${supabaseUrl}/rest/v1/rpc/get_player_card`, {
      method: 'POST',
      headers: {
        apikey: supabaseKey,
        Authorization: `Bearer ${userProfile.jwt || supabaseKey}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({ p_target_user_id: accountId })
    });
    if (!rpcRes.ok) return null;
    const c = await rpcRes.json().catch(() => null);
    if (!c || c.found === false || !c.id) return null;
    return {
      id: String(c.id),
      username: String(c.username),
      displayName: String(c.display_name ?? c.username),
      role: String(c.role ?? 'jugador'),
      isVerified: Boolean(c.is_verified),
      avatarUrl: c.avatar_url ?? null,
      avatarPresetId: String(c.avatar_preset_id ?? 'preset_cyber_01'),
      xp: Number(c.xp ?? 0),
      level: Math.max(1, Number(c.level ?? 1)),
      prestige: Math.max(0, Number(c.prestige ?? 0)),
      equippedFrameId: String(c.equipped_frame_id ?? 'frame_default'),
      equippedTagId: c.equipped_tag_id ?? null,
      allowDmFrom: c.allow_dm_from === 'all' || c.allow_dm_from === 'none' ? c.allow_dm_from : 'friends',
      club: c.club ?? null,
      elo: Number(c.elo ?? 1000),
      matchesPlayed: Number(c.matches_played ?? 0),
      wins: Number(c.wins ?? 0),
      losses: Number(c.losses ?? 0),
      draws: Number(c.draws ?? 0),
      goals: Number(c.goals ?? 0),
      assists: Number(c.assists ?? 0),
      saves: Number(c.saves ?? 0),
      mvpCount: Number(c.mvp_count ?? 0),
      achievements: Array.isArray(c.achievements) ? c.achievements : []
    };
  }

  public async submitReport(reason: ReportReason, details: string): Promise<{ ok: boolean; error?: string }> {
    if (!this.target) return { ok: false, error: 'Sin objetivo seleccionado.' };
    if (userProfile.isGuest || !userProfile.isAuthenticated) {
      const err = 'Debes iniciar sesión con una cuenta verificada para enviar reportes.';
      this.reportStatus = err;
      return { ok: false, error: err };
    }
    if (this.target.accountId && this.target.accountId === userProfile.id) {
      const err = 'No puedes reportarte a ti mismo.';
      this.reportStatus = err;
      return { ok: false, error: err };
    }

    this.isSubmittingReport = true;
    this.reportStatus = null;
    try {
      const token = await userProfile.ensureValidAccessToken();
      if (!token) {
        const err = 'Sesión expirada.';
        this.reportStatus = err;
        return { ok: false, error: err };
      }

      const payload = {
        reportedId: this.target.accountId ?? null,
        reportedNickname: this.target.nickname,
        roomId: gameUI.activeRoom?.id ?? gameUI.matchId ?? null,
        reason,
        details: details.trim().slice(0, 500)
      };

      const res = await fetch(resolveApiUrl('/api/reports'), {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`
        },
        body: JSON.stringify(payload)
      }).catch(() => null);

      if (res && res.headers.get('content-type')?.includes('application/json')) {
        const body = await res.json();
        if (!res.ok || body.success === false) {
          const err = String(body.error || 'No se pudo enviar el reporte.');
          this.reportStatus = err;
          return { ok: false, error: err };
        }
        this.reportStatus = 'Reporte enviado al equipo de moderación.';
        this.showReportPanel = false;
        return { ok: true };
      }

      // Direct Supabase REST fallback
      const supabaseUrl = (userProfile as any).supabaseUrl as string;
      const supabaseKey = (userProfile as any).supabaseKey as string;
      const sbRes = await fetch(`${supabaseUrl}/rest/v1/player_reports`, {
        method: 'POST',
        headers: {
          apikey: supabaseKey,
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
          Prefer: 'return=minimal'
        },
        body: JSON.stringify({
          reporter_id: userProfile.id,
          reported_id: payload.reportedId,
          reported_nickname: payload.reportedNickname,
          room_id: payload.roomId,
          reason: payload.reason,
          details: payload.details || null
        })
      });

      if (!sbRes.ok) {
        const err = 'No se pudo registrar el reporte.';
        this.reportStatus = err;
        return { ok: false, error: err };
      }

      this.reportStatus = 'Reporte enviado al equipo de moderación.';
      this.showReportPanel = false;
      return { ok: true };
    } finally {
      this.isSubmittingReport = false;
    }
  }
}

export const playerCardStore = new PlayerCardStore();
