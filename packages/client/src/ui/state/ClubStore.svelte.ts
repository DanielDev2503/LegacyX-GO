import { userProfile } from './userProfile.svelte.js';
import { resolveApiUrl } from '../../net/apiBase.js';

export interface ClubKitSpec {
  pattern: string;
  primaryColor: string;
  secondaryColor: string;
  tertiaryColor: string;
  hasOutline?: boolean;
}

export interface ClubRecord {
  id: string;
  name: string;
  acronym: string;
  crest_id: string;
  primary_color: string;
  secondary_color: string;
  accent_color: string;
  outline_color?: string;
  kit_home: ClubKitSpec;
  kit_away: ClubKitSpec;
  description: string;
  president_id: string;
  club_elo: number;
  matches_played: number;
  wins: number;
}

export interface ClubMemberEntry {
  userId: string;
  role: 'president' | 'captain' | 'member';
  joinedAt: string;
  username: string;
  avatarUrl: string | null;
  avatarPresetId: string;
  equippedFrameId: string;
  equippedTagId: string | null;
  level: number;
  prestige: number;
}

export interface ClubAnnouncementEntry {
  id: string;
  title: string;
  content: string;
  pinned: boolean;
  created_at: string;
}

export interface ClubInviteEntry {
  id: string;
  club_id: string;
  created_at: string;
  club: {
    id: string;
    name: string;
    acronym: string;
    crest_id: string;
    primary_color: string;
    accent_color: string;
  } | null;
}

export interface ClubLeaderboardEntry {
  club_id: string;
  name: string;
  acronym: string;
  crest_id: string;
  primary_color: string;
  accent_color: string;
  club_elo: number;
  matches_played: number;
  wins: number;
  member_count: number;
}

export const CLUB_CREATION_COST_COINS = 500;
export const CLUB_CREATION_MIN_LEVEL = 5;

class ClubStore {
  public myClub = $state<ClubRecord | null>(null);
  public myRole = $state<'president' | 'captain' | 'member' | null>(null);
  public members = $state<ClubMemberEntry[]>([]);
  public announcements = $state<ClubAnnouncementEntry[]>([]);
  public pendingInvites = $state<ClubInviteEntry[]>([]);
  public directory = $state<ClubRecord[]>([]);
  public leaderboard = $state<ClubLeaderboardEntry[]>([]);
  public isLoading = $state<boolean>(false);
  public actionError = $state<string | null>(null);

  public readonly canManageClub = $derived(
    this.myRole === 'president' || this.myRole === 'captain'
  );

  public readonly canCreateClub = $derived(
    !userProfile.isGuest &&
      userProfile.isAuthenticated &&
      userProfile.isVerified &&
      !this.myClub &&
      (userProfile.prestige > 0 || userProfile.level >= CLUB_CREATION_MIN_LEVEL) &&
      userProfile.coins >= CLUB_CREATION_COST_COINS
  );

  private async getToken(): Promise<string | null> {
    const t = await userProfile.resolveFreshToken().catch(() => null);
    return t || userProfile.jwt || null;
  }

  public async loadClubState(searchQuery: string = ''): Promise<void> {
    if (typeof fetch !== 'function') return;
    this.isLoading = true;
    try {
      const [dirRes, lbRes] = await Promise.all([
        fetch(resolveApiUrl(`/api/clubs${searchQuery.trim() ? `?q=${encodeURIComponent(searchQuery.trim())}` : ''}`)),
        fetch(resolveApiUrl('/api/clubs/leaderboard?limit=50'))
      ]);
      if (dirRes.ok) {
        const d = await dirRes.json().catch(() => null);
        if (Array.isArray(d?.clubs)) this.directory = d.clubs;
      }
      if (lbRes.ok) {
        const l = await lbRes.json().catch(() => null);
        if (Array.isArray(l?.clubs)) this.leaderboard = l.clubs;
      }

      if (!userProfile.isGuest && userProfile.isAuthenticated && userProfile.jwt) {
        const token = await this.getToken();
        if (!token) return;
        const meRes = await fetch(resolveApiUrl('/api/clubs/me'), {
          headers: { Authorization: `Bearer ${token}` }
        });
        if (meRes.ok) {
          const me = await meRes.json().catch(() => null);
          if (me?.success) {
            this.myClub = me.club ?? null;
            this.myRole = me.myRole ?? null;
            this.members = Array.isArray(me.members) ? me.members : [];
            this.announcements = Array.isArray(me.announcements) ? me.announcements : [];
            this.pendingInvites = Array.isArray(me.invites) ? me.invites : [];
          }
        }
      }
    } catch {
      // Offline/test fallback
    } finally {
      this.isLoading = false;
    }
  }

  public async createClub(payload: {
    name: string;
    acronym: string;
    crestId?: string;
    primaryColor?: string;
    secondaryColor?: string;
    accentColor?: string;
    description?: string;
  }): Promise<{ ok: boolean; error?: string }> {
    this.actionError = null;
    const token = await this.getToken();
    if (!token || userProfile.isGuest) {
      return { ok: false, error: 'Requiere cuenta oficial verificada.' };
    }
    try {
      const res = await fetch(resolveApiUrl('/api/clubs/create'), {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`
        },
        body: JSON.stringify(payload)
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data?.success) {
        this.actionError = data?.error || 'No se pudo fundar el club.';
        return { ok: false, error: this.actionError ?? undefined };
      }
      if (typeof data.coins === 'number') {
        userProfile.setCoinsBalance(data.coins);
      }
      await this.loadClubState();
      return { ok: true };
    } catch (err: any) {
      return { ok: false, error: err?.message || 'Error de red.' };
    }
  }

  public async inviteToClub(targetUserId: string): Promise<{ ok: boolean; error?: string }> {
    const token = await this.getToken();
    if (!token) return { ok: false, error: 'Sesión requerida.' };
    try {
      const res = await fetch(resolveApiUrl('/api/clubs/invite'), {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`
        },
        body: JSON.stringify({ targetUserId })
      });
      const data = await res.json().catch(() => ({}));
      return res.ok && data?.success ? { ok: true } : { ok: false, error: data?.error || 'No se pudo invitar.' };
    } catch {
      return { ok: false, error: 'Error de red.' };
    }
  }

  public async respondClubInvite(inviteId: string, accept: boolean): Promise<{ ok: boolean; error?: string }> {
    const token = await this.getToken();
    if (!token) return { ok: false, error: 'Sesión requerida.' };
    try {
      const res = await fetch(resolveApiUrl('/api/clubs/invite/respond'), {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`
        },
        body: JSON.stringify({ inviteId, accept })
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data?.success) return { ok: false, error: data?.error || 'Error.' };
      await this.loadClubState();
      return { ok: true };
    } catch {
      return { ok: false, error: 'Error de red.' };
    }
  }

  public async updateClubIdentity(payload: {
    description?: string;
    crestId?: string;
    primaryColor?: string;
    secondaryColor?: string;
    accentColor?: string;
    outlineColor?: string;
    kitHome?: ClubKitSpec;
    kitAway?: ClubKitSpec;
  }): Promise<{ ok: boolean; error?: string }> {
    const token = await this.getToken();
    if (!token) return { ok: false, error: 'Sesión requerida.' };
    try {
      const res = await fetch(resolveApiUrl('/api/clubs/identity'), {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`
        },
        body: JSON.stringify(payload)
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data?.success) return { ok: false, error: data?.error || 'No se pudo guardar identidad.' };
      await this.loadClubState();
      return { ok: true };
    } catch {
      return { ok: false, error: 'Error de red.' };
    }
  }

  public async promoteMember(targetUserId: string, role: 'captain' | 'member'): Promise<{ ok: boolean; error?: string }> {
    const token = await this.getToken();
    if (!token) return { ok: false, error: 'Sesión requerida.' };
    try {
      const res = await fetch(resolveApiUrl('/api/clubs/promote'), {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`
        },
        body: JSON.stringify({ targetUserId, role })
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data?.success) return { ok: false, error: data?.error || 'No se pudo actualizar el cargo.' };
      await this.loadClubState();
      return { ok: true };
    } catch {
      return { ok: false, error: 'Error de red.' };
    }
  }

  public async leaveOrKickMember(targetUserId?: string): Promise<{ ok: boolean; error?: string }> {
    const token = await this.getToken();
    if (!token) return { ok: false, error: 'Sesión requerida.' };
    try {
      const res = await fetch(resolveApiUrl('/api/clubs/member/remove'), {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`
        },
        body: JSON.stringify({ targetUserId: targetUserId ?? null })
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data?.success) return { ok: false, error: data?.error || 'Operación fallida.' };
      await this.loadClubState();
      return { ok: true };
    } catch {
      return { ok: false, error: 'Error de red.' };
    }
  }

  public async postAnnouncement(title: string, content: string): Promise<{ ok: boolean; error?: string }> {
    const token = await this.getToken();
    if (!token) return { ok: false, error: 'Sesión requerida.' };
    try {
      const res = await fetch(resolveApiUrl('/api/clubs/announcements'), {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`
        },
        body: JSON.stringify({ title, content })
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data?.success) return { ok: false, error: data?.error || 'Error publicando anuncio.' };
      await this.loadClubState();
      return { ok: true };
    } catch {
      return { ok: false, error: 'Error de red.' };
    }
  }

  public resetSession(): void {
    this.myClub = null;
    this.myRole = null;
    this.members = [];
    this.announcements = [];
    this.pendingInvites = [];
  }

  public resetForTests(): void {
    this.resetSession();
  }
}

export const clubStore = new ClubStore();
