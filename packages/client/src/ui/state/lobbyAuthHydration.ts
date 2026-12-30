import { sharedSignaling } from '../../net/SignalingClient.js';
import { userProfile } from './userProfile.svelte.js';
import { presenceStore } from './PresenceStore.svelte.js';
import { clubStore } from './ClubStore.svelte.js';
import { chatStore } from './ChatStore.svelte.js';

export function hydrateAuthenticatedLobbySession(): void {
  if (userProfile.isGuest || !userProfile.isAuthenticated) return;
  void userProfile.resolveFreshToken().then((t) => {
    if (userProfile.id) {
      sharedSignaling.setUserId(userProfile.id, t);
    }
  });
  void userProfile.loadProgressionAndInventory();
  void presenceStore.loadSocialState();
  void clubStore.loadClubState();
  presenceStore.broadcastPresence('lobby');
  presenceStore.requestPresenceSnapshot();
  chatStore.loadRecentDmConversations();
  chatStore.joinGlobalChat();
}

export function mapStadiumToAspect(stadium?: string): '1v1' | '3v3' | '7v7' | '11v11' {
  const s = (stadium || '').toLowerCase();
  if (s.includes('individual') || s.includes('1v1')) return '1v1';
  if (s.includes('11v11') || s.includes('mundial')) return '11v11';
  if (s.includes('7v7') || s.includes('big') || s.includes('grande')) return '7v7';
  return '3v3';
}

export function getLobbyPingTier(pingMs: number): 'optimal' | 'good' | 'high' | 'pending' {
  if (!Number.isFinite(pingMs) || pingMs <= 0) return 'pending';
  if (pingMs < 75) return 'optimal';
  if (pingMs < 135) return 'good';
  return 'high';
}

export function getDisconnectBadgeLabel(kind: string): string {
  if (kind === 'banned' || kind === 'banned_join') return 'BAN DE SALA';
  if (kind === 'kicked') return 'EXPULSIÓN';
  if (kind === 'closed') return 'SALA CERRADA';
  return 'DESCONEXIÓN';
}

export function getDisconnectVariant(kind: string): 'ban' | 'kick' | 'closed' {
  if (kind === 'banned' || kind === 'banned_join') return 'ban';
  if (kind === 'kicked') return 'kick';
  return 'closed';
}
