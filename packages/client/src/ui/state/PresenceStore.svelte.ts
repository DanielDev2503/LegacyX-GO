import { sharedSignaling } from '../../net/SignalingClient.js';
import { userProfile } from './userProfile.svelte.js';
import { resolveApiUrl } from '../../net/apiBase.js';

export type OnlinePresenceStatus = 'lobby' | 'in_room' | 'training';

export interface OnlinePresenceInfo {
  userId: string;
  username: string;
  status: OnlinePresenceStatus;
  roomId?: string;
  roomName?: string;
  isLocked?: boolean;
  isFull?: boolean;
  updatedAt: number;
}

export interface FriendEntry {
  friendshipId: string;
  userId: string;
  username: string;
  avatarUrl: string | null;
  avatarPresetId: string;
  equippedFrameId: string;
  equippedTagId: string | null;
  level: number;
  prestige: number;
}

export interface IncomingFriendRequest {
  friendshipId: string;
  userId: string;
  username: string;
  avatarPresetId: string;
  level: number;
}

export interface OutgoingFriendRequest {
  friendshipId: string;
  userId: string;
  username: string;
}

export interface BlockedUserEntry {
  userId: string;
  username: string;
}

export type FriendRelationship = 'self' | 'none' | 'friends' | 'outgoing' | 'incoming' | 'blocked';

class PresenceStore {
  public friends = $state<FriendEntry[]>([]);
  public incomingRequests = $state<IncomingFriendRequest[]>([]);
  public outgoingRequests = $state<OutgoingFriendRequest[]>([]);
  public blockedUsers = $state<BlockedUserEntry[]>([]);
  public presenceByUserId = $state<Record<string, OnlinePresenceInfo>>({});
  public isDrawerOpen = $state<boolean>(false);
  public isLoading = $state<boolean>(false);
  public statusMessage = $state<string | null>(null);

  public readonly pendingCount = $derived(this.incomingRequests.length);

  private wired = false;

  constructor() {
    this.wireSignaling();
  }

  public wireSignaling(): void {
    if (this.wired) return;
    this.wired = true;

    sharedSignaling.on('PRESENCE_SNAPSHOT', (msg: any) => {
      const list = Array.isArray(msg?.presences) ? msg.presences : [];
      const next: Record<string, OnlinePresenceInfo> = {};
      for (const p of list) {
        if (p?.userId) next[String(p.userId)] = p as OnlinePresenceInfo;
      }
      this.presenceByUserId = next;
    });

    sharedSignaling.on('PRESENCE_DELTA', (msg: any) => {
      const p = msg?.presence as OnlinePresenceInfo | undefined;
      if (!p?.userId) return;
      this.presenceByUserId = {
        ...this.presenceByUserId,
        [p.userId]: p
      };
    });

    sharedSignaling.on('PRESENCE_OFFLINE', (msg: any) => {
      const uid = String(msg?.userId || '');
      if (!uid || !(uid in this.presenceByUserId)) return;
      const copy = { ...this.presenceByUserId };
      delete copy[uid];
      this.presenceByUserId = copy;
    });

    sharedSignaling.on('SOCIAL_UPDATED', () => {
      if (!userProfile.isGuest && userProfile.isAuthenticated) {
        void this.loadSocialState();
      }
    });
  }

  private async getToken(): Promise<string | null> {
    const t = await userProfile.resolveFreshToken().catch(() => null);
    return t || userProfile.jwt || null;
  }

  public broadcastPresence(
    status: OnlinePresenceStatus,
    room?: { roomId?: string; roomName?: string; isLocked?: boolean; isFull?: boolean }
  ): void {
    if (userProfile.isGuest || !userProfile.isAuthenticated || !userProfile.jwt) return;
    void Promise.all([this.getToken(), sharedSignaling.ensureConnected()])
      .then(([token]) => {
        if (!token) return;
        sharedSignaling.send({
          type: 'PRESENCE_UPDATE',
          accessToken: token,
          username: userProfile.username,
          status,
          ...(room?.roomId ? { roomId: room.roomId } : {}),
          ...(room?.roomName ? { roomName: room.roomName } : {}),
          ...(typeof room?.isLocked === 'boolean' ? { isLocked: room.isLocked } : {}),
          ...(typeof room?.isFull === 'boolean' ? { isFull: room.isFull } : {})
        });
      })
      .catch(() => {});
  }

  public requestPresenceSnapshot(): void {
    if (userProfile.isGuest || !userProfile.isAuthenticated || !userProfile.jwt) return;
    void Promise.all([this.getToken(), sharedSignaling.ensureConnected()])
      .then(([token]) => {
        if (!token) return;
        sharedSignaling.send({ type: 'PRESENCE_REQ', accessToken: token });
      })
      .catch(() => {});
  }

  public getPresence(userId?: string | null): OnlinePresenceInfo | null {
    if (!userId) return null;
    return this.presenceByUserId[userId] ?? null;
  }

  public isBlocked(userId?: string | null, nickname?: string | null): boolean {
    if (userId && this.blockedUsers.some((b) => b.userId === userId)) return true;
    if (nickname) {
      const lower = nickname.trim().toLowerCase();
      if (this.blockedUsers.some((b) => b.username.toLowerCase() === lower)) return true;
    }
    return false;
  }

  public getRelationshipStatus(targetUserId?: string | null): FriendRelationship {
    if (!targetUserId) return 'none';
    if (userProfile.id && targetUserId === userProfile.id) return 'self';
    if (this.blockedUsers.some((b) => b.userId === targetUserId)) return 'blocked';
    if (this.friends.some((f) => f.userId === targetUserId)) return 'friends';
    if (this.incomingRequests.some((r) => r.userId === targetUserId)) return 'incoming';
    if (this.outgoingRequests.some((r) => r.userId === targetUserId)) return 'outgoing';
    return 'none';
  }

  public openDrawer(open?: boolean): void {
    this.isDrawerOpen = typeof open === 'boolean' ? open : !this.isDrawerOpen;
    if (this.isDrawerOpen && !userProfile.isGuest && userProfile.isAuthenticated) {
      void this.loadSocialState();
      this.requestPresenceSnapshot();
    }
  }

  public async loadSocialState(): Promise<void> {
    if (userProfile.isGuest || !userProfile.isAuthenticated || !userProfile.jwt) return;
    if (typeof fetch !== 'function') return;
    const token = await this.getToken();
    if (!token) return;
    this.isLoading = true;
    try {
      const res = await fetch(resolveApiUrl('/api/social/state'), {
        headers: { Authorization: `Bearer ${token}` }
      });
      if (!res.ok) return;
      const data = await res.json();
      if (data?.success) {
        this.friends = Array.isArray(data.friends) ? data.friends : [];
        this.incomingRequests = Array.isArray(data.incomingRequests) ? data.incomingRequests : [];
        this.outgoingRequests = Array.isArray(data.outgoingRequests) ? data.outgoingRequests : [];
        this.blockedUsers = Array.isArray(data.blockedUsers) ? data.blockedUsers : [];
      }
    } catch {
      // Silenciar en modo offline/test
    } finally {
      this.isLoading = false;
    }
  }

  public async sendFriendRequest(targetUserId: string, targetUsername?: string): Promise<{ ok: boolean; error?: string }> {
    const token = await this.getToken();
    if (userProfile.isGuest || !userProfile.isAuthenticated || !token) {
      return { ok: false, error: 'Inicia sesión con una cuenta verificada para añadir amigos.' };
    }
    try {
      const res = await fetch(resolveApiUrl('/api/social/friends/request'), {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`
        },
        body: JSON.stringify({ targetUserId })
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data?.success) {
        return { ok: false, error: data?.error || 'No se pudo enviar la solicitud.' };
      }
      if (data.status === 'pending' && !this.outgoingRequests.some((r) => r.userId === targetUserId)) {
        this.outgoingRequests = [
          ...this.outgoingRequests,
          {
            friendshipId: String(data.friendship_id || `req_${targetUserId}`),
            userId: targetUserId,
            username: targetUsername || 'Jugador'
          }
        ];
      }
      await this.loadSocialState();
      return { ok: true };
    } catch (err: any) {
      return { ok: false, error: err?.message || 'Error de red.' };
    }
  }

  public async respondFriendRequest(
    friendshipId: string,
    action: 'accept' | 'reject',
    targetUserId?: string
  ): Promise<{ ok: boolean; error?: string }> {
    const token = await this.getToken();
    if (!token) return { ok: false, error: 'Sesión expirada.' };
    try {
      const res = await fetch(resolveApiUrl('/api/social/friends/respond'), {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`
        },
        body: JSON.stringify({ friendshipId, action, ...(targetUserId ? { targetUserId } : {}) })
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data?.success) {
        return { ok: false, error: data?.error || 'No se pudo responder la solicitud.' };
      }
      await this.loadSocialState();
      return { ok: true };
    } catch (err: any) {
      return { ok: false, error: err?.message || 'Error de red.' };
    }
  }

  public async removeFriend(targetUserId: string): Promise<{ ok: boolean; error?: string }> {
    const token = await this.getToken();
    if (!token) return { ok: false, error: 'Sesión expirada.' };
    try {
      const res = await fetch(resolveApiUrl('/api/social/friends/remove'), {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`
        },
        body: JSON.stringify({ targetUserId })
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data?.success) return { ok: false, error: data?.error || 'Error.' };
      this.friends = this.friends.filter((f) => f.userId !== targetUserId);
      this.outgoingRequests = this.outgoingRequests.filter((r) => r.userId !== targetUserId);
      return { ok: true };
    } catch {
      return { ok: false, error: 'Error de red.' };
    }
  }

  public async blockUser(targetUserId: string, username?: string): Promise<{ ok: boolean; error?: string }> {
    const token = await this.getToken();
    if (userProfile.isGuest || !token) {
      return { ok: false, error: 'Requiere cuenta verificada.' };
    }
    try {
      const res = await fetch(resolveApiUrl('/api/social/block'), {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`
        },
        body: JSON.stringify({ targetUserId })
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data?.success) return { ok: false, error: data?.error || 'Error bloqueando usuario.' };
      if (!this.blockedUsers.some((b) => b.userId === targetUserId)) {
        this.blockedUsers = [...this.blockedUsers, { userId: targetUserId, username: username || 'Usuario' }];
      }
      this.friends = this.friends.filter((f) => f.userId !== targetUserId);
      this.incomingRequests = this.incomingRequests.filter((r) => r.userId !== targetUserId);
      this.outgoingRequests = this.outgoingRequests.filter((r) => r.userId !== targetUserId);
      return { ok: true };
    } catch {
      return { ok: false, error: 'Error de red.' };
    }
  }

  public async unblockUser(targetUserId: string): Promise<{ ok: boolean; error?: string }> {
    const token = await this.getToken();
    if (!token) return { ok: false, error: 'Sesión expirada.' };
    try {
      const res = await fetch(resolveApiUrl('/api/social/unblock'), {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`
        },
        body: JSON.stringify({ targetUserId })
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data?.success) return { ok: false, error: data?.error || 'Error.' };
      this.blockedUsers = this.blockedUsers.filter((b) => b.userId !== targetUserId);
      return { ok: true };
    } catch {
      return { ok: false, error: 'Error de red.' };
    }
  }

  public async searchPlayers(query: string): Promise<Array<{
    id: string;
    username: string;
    avatar_url: string | null;
    avatar_preset_id: string;
    equipped_frame_id: string;
    equipped_tag_id: string | null;
    level: number;
    prestige: number;
    elo: number;
  }>> {
    const clean = query.trim();
    if (clean.length < 2 || typeof fetch !== 'function') return [];
    try {
      const res = await fetch(resolveApiUrl(`/api/players/search?q=${encodeURIComponent(clean)}`));
      if (!res.ok) return [];
      const data = await res.json().catch(() => null);
      return Array.isArray(data?.players) ? data.players : [];
    } catch {
      return [];
    }
  }

  public async updateDmPrivacy(mode: 'all' | 'friends' | 'none'): Promise<{ ok: boolean; error?: string }> {
    const token = await this.getToken();
    if (userProfile.isGuest || !token) return { ok: false, error: 'Requiere cuenta verificada.' };
    try {
      const res = await fetch(resolveApiUrl('/api/social/dm-privacy'), {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`
        },
        body: JSON.stringify({ allowDmFrom: mode })
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data?.success) return { ok: false, error: data?.error || 'No se pudo guardar.' };
      userProfile.allowDmFrom = mode;
      return { ok: true };
    } catch {
      return { ok: false, error: 'Error de red.' };
    }
  }

  public resetSession(): void {
    this.friends = [];
    this.incomingRequests = [];
    this.outgoingRequests = [];
    this.blockedUsers = [];
    this.presenceByUserId = {};
    this.isDrawerOpen = false;
  }

  public resetForTests(): void {
    this.resetSession();
  }
}

export const presenceStore = new PresenceStore();
