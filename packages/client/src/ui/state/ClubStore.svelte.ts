import {
  CLUB_CREATION_COST_COINS,
  CLUB_CREATION_MIN_LEVEL,
  type ClubAnnouncementEntry,
  type ClubInviteCodeEntry,
  type ClubInviteEntry,
  type ClubJoinRequestEntry,
  type ClubKitSpec,
  type ClubLeaderboardEntry,
  type ClubMemberEntry,
  type ClubRecord,
  type ClubRecruitmentMode,
  type ClubRole
} from '@legacyx/core';
import { userProfile } from './userProfile.svelte.js';
import { gameUI } from './gameUI.svelte.js';
import { apiFetch } from '../../net/apiClient.js';
import { syncPlayGamesProgress } from '../../native/playGames.js';

export type {
  ClubKitSpec,
  ClubRecord,
  ClubRecruitmentMode,
  ClubJoinRequestEntry,
  ClubInviteCodeEntry,
  ClubMemberEntry,
  ClubAnnouncementEntry,
  ClubInviteEntry,
  ClubLeaderboardEntry,
  ClubRole
};

export { CLUB_CREATION_COST_COINS, CLUB_CREATION_MIN_LEVEL };

class ClubStore {
  public myClub = $state<ClubRecord | null>(null);
  public myRole = $state<'president' | 'captain' | 'member' | null>(null);
  public members = $state<ClubMemberEntry[]>([]);
  public announcements = $state<ClubAnnouncementEntry[]>([]);
  public pendingInvites = $state<ClubInviteEntry[]>([]);
  public joinRequests = $state<ClubJoinRequestEntry[]>([]);
  public myPendingRequestClubIds = $state<string[]>([]);
  public inviteCodes = $state<ClubInviteCodeEntry[]>([]);
  public directory = $state<ClubRecord[]>([]);
  public leaderboard = $state<ClubLeaderboardEntry[]>([]);
  public isLoading = $state<boolean>(false);
  public actionError = $state<string | null>(null);
  public clubKitsSyncStatus = $state<'idle' | 'saving' | 'saved' | 'error'>('idle');
  public clubKitsSyncError = $state<string | null>(null);
  private clubKitsSaveTimer: ReturnType<typeof setTimeout> | null = null;
  private pendingClubKits: { kitHome: ClubKitSpec; kitAway: ClubKitSpec } | null = null;
  private directorySearchAbortController: AbortController | null = null;
  private directorySearchSeq = 0;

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
      const cleanQuery = searchQuery.trim();
      const [dirRes, lbRes] = await Promise.all([
        apiFetch('/api/clubs', { query: cleanQuery ? { q: cleanQuery } : undefined }),
        apiFetch('/api/clubs/leaderboard', { query: { limit: 50 } })
      ]);
      if (dirRes.ok && Array.isArray(dirRes.data?.clubs)) {
        this.directory = dirRes.data.clubs;
      }
      if (lbRes.ok && Array.isArray(lbRes.data?.clubs)) {
        this.leaderboard = lbRes.data.clubs;
      }

      if (!userProfile.isGuest && userProfile.isAuthenticated && userProfile.jwt) {
        const token = await this.getToken();
        if (!token) return;
        const meRes = await apiFetch('/api/clubs/me', { token });
        if (meRes.ok && meRes.data?.success) {
          const me = meRes.data;
          this.myClub = me.club ?? null;
          this.myRole = me.myRole ?? null;
          if (this.myClub) {
            void syncPlayGamesProgress({ hasClub: true });
          }
          this.members = Array.isArray(me.members) ? me.members : [];
          this.announcements = Array.isArray(me.announcements) ? me.announcements : [];
          this.pendingInvites = Array.isArray(me.invites) ? me.invites : [];
          gameUI.setClubKits(this.myClub);
          await this.loadRecruitmentState(token);
        }
      }
    } catch {
      // Offline/test fallback
    } finally {
      this.isLoading = false;
    }
  }

  public cancelDirectorySearch(): void {
    this.directorySearchSeq += 1;
    if (this.directorySearchAbortController) {
      this.directorySearchAbortController.abort();
      this.directorySearchAbortController = null;
    }
  }

  public async searchDirectory(searchQuery: string = ''): Promise<void> {
    if (typeof fetch !== 'function') return;
    this.cancelDirectorySearch();
    const seq = this.directorySearchSeq;
    const controller = typeof AbortController === 'function' ? new AbortController() : null;
    this.directorySearchAbortController = controller;
    try {
      const cleanQuery = searchQuery.trim();
      const dirRes = await apiFetch('/api/clubs', {
        query: cleanQuery ? { q: cleanQuery } : undefined,
        signal: controller?.signal
      });
      if (seq !== this.directorySearchSeq || controller?.signal.aborted) {
        return;
      }
      if (dirRes.ok && Array.isArray(dirRes.data?.clubs)) {
        this.directory = dirRes.data.clubs;
      }
    } catch {
      // Aborted requests and offline/network errors return quietly without mutating directory or error state
    } finally {
      if (this.directorySearchAbortController === controller) {
        this.directorySearchAbortController = null;
      }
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
      const { ok, data } = await apiFetch('/api/clubs/create', {
        method: 'POST',
        token,
        body: payload
      });
      if (!ok || !data?.success) {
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
      const { ok, data } = await apiFetch('/api/clubs/invite', {
        method: 'POST',
        token,
        body: { targetUserId }
      });
      return ok && data?.success
        ? { ok: true }
        : { ok: false, error: data?.error || 'No se pudo invitar.' };
    } catch {
      return { ok: false, error: 'Error de red.' };
    }
  }

  public async respondClubInvite(
    inviteId: string,
    accept: boolean
  ): Promise<{ ok: boolean; error?: string }> {
    const token = await this.getToken();
    if (!token) return { ok: false, error: 'Sesión requerida.' };
    try {
      const { ok, data } = await apiFetch('/api/clubs/invite/respond', {
        method: 'POST',
        token,
        body: { inviteId, accept }
      });
      if (!ok || !data?.success) return { ok: false, error: data?.error || 'Error.' };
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
      const { ok, data } = await apiFetch('/api/clubs/identity', {
        method: 'POST',
        token,
        body: payload
      });
      if (!ok || !data?.success)
        return { ok: false, error: data?.error || 'No se pudo guardar identidad.' };
      await this.loadClubState();
      return { ok: true };
    } catch {
      return { ok: false, error: 'Error de red.' };
    }
  }

  public async promoteMember(
    targetUserId: string,
    role: 'captain' | 'member'
  ): Promise<{ ok: boolean; error?: string }> {
    const token = await this.getToken();
    if (!token) return { ok: false, error: 'Sesión requerida.' };
    try {
      const { ok, data } = await apiFetch('/api/clubs/promote', {
        method: 'POST',
        token,
        body: { targetUserId, role }
      });
      if (!ok || !data?.success)
        return { ok: false, error: data?.error || 'No se pudo actualizar el cargo.' };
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
      const { ok, data } = await apiFetch('/api/clubs/member/remove', {
        method: 'POST',
        token,
        body: { targetUserId: targetUserId ?? null }
      });
      if (!ok || !data?.success) return { ok: false, error: data?.error || 'Operación fallida.' };
      await this.loadClubState();
      return { ok: true };
    } catch {
      return { ok: false, error: 'Error de red.' };
    }
  }

  public async loadRecruitmentState(explicitToken?: string): Promise<void> {
    const token = explicitToken ?? (await this.getToken());
    if (!token) return;
    try {
      const [reqRes, codeRes] = await Promise.all([
        apiFetch('/api/clubs/requests', { token }),
        this.canManageClub
          ? apiFetch('/api/clubs/invite-codes', { token })
          : Promise.resolve({ ok: false, data: null })
      ]);
      if (reqRes.ok && reqRes.data?.success) {
        this.joinRequests = Array.isArray(reqRes.data.requests) ? reqRes.data.requests : [];
        this.myPendingRequestClubIds = Array.isArray(reqRes.data.myPendingClubIds)
          ? reqRes.data.myPendingClubIds
          : [];
      }
      if (codeRes.ok && codeRes.data?.success) {
        this.inviteCodes = Array.isArray(codeRes.data.inviteCodes) ? codeRes.data.inviteCodes : [];
      } else if (!this.canManageClub) {
        this.inviteCodes = [];
      }
    } catch {
      // Ignore network fallback
    }
  }

  public async updateRecruitmentMode(
    mode: ClubRecruitmentMode
  ): Promise<{ ok: boolean; error?: string }> {
    const token = await this.getToken();
    if (!token) return { ok: false, error: 'Sesión requerida.' };
    try {
      const { ok, data } = await apiFetch('/api/clubs/recruitment-mode', {
        method: 'POST',
        token,
        body: { recruitmentMode: mode }
      });
      if (!ok || !data?.success) {
        return { ok: false, error: data?.error || 'No se pudo actualizar el reclutamiento.' };
      }
      if (this.myClub) {
        this.myClub = { ...this.myClub, recruitment_mode: mode };
      }
      return { ok: true };
    } catch {
      return { ok: false, error: 'Error de red.' };
    }
  }

  public async joinOpenClub(clubId: string): Promise<{ ok: boolean; error?: string }> {
    const token = await this.getToken();
    if (!token || userProfile.isGuest) {
      return { ok: false, error: 'Requiere cuenta oficial verificada.' };
    }
    try {
      const { ok, data } = await apiFetch('/api/clubs/join', {
        method: 'POST',
        token,
        body: { clubId }
      });
      if (!ok || !data?.success) {
        return { ok: false, error: data?.error || 'No se pudo unir al club.' };
      }
      await this.loadClubState();
      return { ok: true };
    } catch {
      return { ok: false, error: 'Error de red.' };
    }
  }

  public async submitJoinRequest(
    clubId: string,
    message: string = ''
  ): Promise<{ ok: boolean; error?: string }> {
    const token = await this.getToken();
    if (!token || userProfile.isGuest) {
      return { ok: false, error: 'Requiere cuenta oficial verificada.' };
    }
    try {
      const { ok, data } = await apiFetch('/api/clubs/requests', {
        method: 'POST',
        token,
        body: { clubId, message }
      });
      if (!ok || !data?.success) {
        return { ok: false, error: data?.error || 'No se pudo enviar la solicitud.' };
      }
      if (!this.myPendingRequestClubIds.includes(clubId)) {
        this.myPendingRequestClubIds = [...this.myPendingRequestClubIds, clubId];
      }
      return { ok: true };
    } catch {
      return { ok: false, error: 'Error de red.' };
    }
  }

  public async reviewJoinRequest(
    requestId: string,
    approve: boolean
  ): Promise<{ ok: boolean; error?: string }> {
    const token = await this.getToken();
    if (!token) return { ok: false, error: 'Sesión requerida.' };
    try {
      const { ok, data } = await apiFetch('/api/clubs/requests/review', {
        method: 'POST',
        token,
        body: { requestId, approve }
      });
      if (!ok || !data?.success) {
        return { ok: false, error: data?.error || 'No se pudo procesar la solicitud.' };
      }
      await this.loadClubState();
      return { ok: true };
    } catch {
      return { ok: false, error: 'Error de red.' };
    }
  }

  public async createInviteCode(
    maxUses: number = 25,
    expiresInHours: number = 168
  ): Promise<{ ok: boolean; inviteCode?: ClubInviteCodeEntry; error?: string }> {
    const token = await this.getToken();
    if (!token) return { ok: false, error: 'Sesión requerida.' };
    try {
      const { ok, data } = await apiFetch('/api/clubs/invite-codes', {
        method: 'POST',
        token,
        body: { maxUses, expiresInHours }
      });
      if (!ok || !data?.success || !data.inviteCode) {
        return { ok: false, error: data?.error || 'No se pudo generar el enlace.' };
      }
      this.inviteCodes = [data.inviteCode as ClubInviteCodeEntry, ...this.inviteCodes];
      return { ok: true, inviteCode: data.inviteCode as ClubInviteCodeEntry };
    } catch {
      return { ok: false, error: 'Error de red.' };
    }
  }

  public async revokeInviteCode(codeId: string): Promise<{ ok: boolean; error?: string }> {
    const token = await this.getToken();
    if (!token) return { ok: false, error: 'Sesión requerida.' };
    try {
      const { ok, data } = await apiFetch('/api/clubs/invite-codes/revoke', {
        method: 'POST',
        token,
        body: { codeId }
      });
      if (!ok || !data?.success) {
        return { ok: false, error: data?.error || 'No se pudo revocar el enlace.' };
      }
      this.inviteCodes = this.inviteCodes.filter((c) => c.id !== codeId);
      return { ok: true };
    } catch {
      return { ok: false, error: 'Error de red.' };
    }
  }

  public async redeemInviteCode(
    code: string
  ): Promise<{ ok: boolean; acronym?: string; clubName?: string; error?: string }> {
    const token = await this.getToken();
    if (!token || userProfile.isGuest) {
      return { ok: false, error: 'Requiere cuenta oficial verificada.' };
    }
    try {
      const { ok, data } = await apiFetch('/api/clubs/invite-codes/redeem', {
        method: 'POST',
        token,
        body: { code }
      });
      if (!ok || !data?.success) {
        return { ok: false, error: data?.error || 'No se pudo canjear la invitación.' };
      }
      await this.loadClubState();
      return {
        ok: true,
        acronym: typeof data.acronym === 'string' ? data.acronym : undefined,
        clubName: typeof data.clubName === 'string' ? data.clubName : undefined
      };
    } catch {
      return { ok: false, error: 'Error de red.' };
    }
  }

  public async postAnnouncement(
    title: string,
    content: string
  ): Promise<{ ok: boolean; error?: string }> {
    const token = await this.getToken();
    if (!token) return { ok: false, error: 'Sesión requerida.' };
    try {
      const { ok, data } = await apiFetch('/api/clubs/announcements', {
        method: 'POST',
        token,
        body: { title, content }
      });
      if (!ok || !data?.success)
        return { ok: false, error: data?.error || 'Error publicando anuncio.' };
      await this.loadClubState();
      return { ok: true };
    } catch {
      return { ok: false, error: 'Error de red.' };
    }
  }

  public scheduleClubKitsCloudSave(
    kitHome: ClubKitSpec,
    kitAway: ClubKitSpec,
    delayMs: number = 800
  ): void {
    if (!this.myClub || !this.canManageClub) return;
    const cleanHome: ClubKitSpec = { ...kitHome };
    const cleanAway: ClubKitSpec = { ...kitAway };
    this.myClub = {
      ...this.myClub,
      primary_color: cleanHome.primaryColor,
      secondary_color: cleanHome.secondaryColor,
      accent_color: cleanAway.primaryColor,
      kit_home: cleanHome,
      kit_away: cleanAway
    };
    gameUI.setClubKits(this.myClub);
    this.pendingClubKits = { kitHome: cleanHome, kitAway: cleanAway };
    this.clubKitsSyncStatus = 'saving';
    this.clubKitsSyncError = null;
    if (this.clubKitsSaveTimer) {
      clearTimeout(this.clubKitsSaveTimer);
    }
    this.clubKitsSaveTimer = setTimeout(
      () => {
        this.clubKitsSaveTimer = null;
        const pending = this.pendingClubKits;
        this.pendingClubKits = null;
        if (!pending) return;
        void this.flushClubKitsToCloud(pending.kitHome, pending.kitAway);
      },
      Math.max(0, delayMs)
    );
  }

  private async flushClubKitsToCloud(
    kitHome: ClubKitSpec,
    kitAway: ClubKitSpec
  ): Promise<{ ok: boolean; error?: string }> {
    const token = await this.getToken();
    if (!token) {
      this.clubKitsSyncStatus = 'error';
      this.clubKitsSyncError = 'Sesión requerida.';
      return { ok: false, error: 'Sesión requerida.' };
    }
    try {
      const { ok, data } = await apiFetch('/api/clubs/identity', {
        method: 'POST',
        token,
        body: {
          primaryColor: kitHome.primaryColor,
          secondaryColor: kitHome.secondaryColor,
          accentColor: kitAway.primaryColor,
          outlineColor: kitHome.hasOutline === false ? 'none' : '#000000',
          kitHome,
          kitAway
        }
      });
      if (!ok || !data?.success) {
        const msg = data?.error || 'No se pudo guardar en la nube.';
        this.clubKitsSyncStatus = 'error';
        this.clubKitsSyncError = msg;
        return { ok: false, error: msg };
      }
      this.clubKitsSyncStatus = 'saved';
      this.clubKitsSyncError = null;
      return { ok: true };
    } catch {
      this.clubKitsSyncStatus = 'error';
      this.clubKitsSyncError = 'Error de red.';
      return { ok: false, error: 'Error de red.' };
    }
  }

  public resetSession(): void {
    if (this.clubKitsSaveTimer) {
      clearTimeout(this.clubKitsSaveTimer);
      this.clubKitsSaveTimer = null;
    }
    this.cancelDirectorySearch();
    this.pendingClubKits = null;
    this.clubKitsSyncStatus = 'idle';
    this.clubKitsSyncError = null;
    this.myClub = null;
    this.myRole = null;
    this.members = [];
    this.announcements = [];
    this.pendingInvites = [];
    this.joinRequests = [];
    this.myPendingRequestClubIds = [];
    this.inviteCodes = [];
    gameUI.setClubKits(null);
  }

  public resetForTests(): void {
    this.resetSession();
  }
}

export const clubStore = new ClubStore();
