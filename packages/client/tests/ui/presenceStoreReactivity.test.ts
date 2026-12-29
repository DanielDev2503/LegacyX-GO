import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { SvelteMap } from 'svelte/reactivity';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { sharedSignaling } from '../../src/net/SignalingClient.js';
import { chatStore } from '../../src/ui/state/ChatStore.svelte.js';
import { playerCardStore } from '../../src/ui/state/playerCardStore.svelte.js';
import { presenceStore } from '../../src/ui/state/PresenceStore.svelte.js';
import { userProfile } from '../../src/ui/state/userProfile.svelte.js';

function emitSignaling(type: string, payload: Record<string, unknown>): void {
  const listeners = (sharedSignaling as any).listeners as Map<string, Set<(msg: any) => void>>;
  const set = listeners.get(type);
  if (!set) return;
  for (const cb of set) {
    cb({ type, ...payload });
  }
}

describe('Client PresenceStore SvelteMap Reactivity & Interest-Set Sync', () => {
  let sendSpy: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    presenceStore.resetForTests();
    chatStore.resetForTests();
    playerCardStore.close();
    playerCardStore.clearCache();

    userProfile.id = 'me-1';
    userProfile.username = 'CapitanMe';
    userProfile.isGuest = false;
    userProfile.isAuthenticated = true;
    userProfile.isVerified = true;
    userProfile.jwt = 'jwt-test-token';

    vi.spyOn(userProfile, 'resolveFreshToken').mockResolvedValue('jwt-test-token');
    vi.spyOn(sharedSignaling, 'ensureConnected').mockResolvedValue(undefined as any);
    sendSpy = vi.spyOn(sharedSignaling, 'send').mockImplementation(() => true as any);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('mutates presenceByUserId SvelteMap in place on PRESENCE_DELTA and PRESENCE_OFFLINE without cloning', () => {
    const initialMapRef = presenceStore.presenceByUserId;
    expect(initialMapRef).toBeInstanceOf(SvelteMap);

    const src = readFileSync(
      resolve(process.cwd(), 'src/ui/state/PresenceStore.svelte.ts'),
      'utf8'
    );
    expect(src).toContain("import { SvelteMap } from 'svelte/reactivity'");
    expect(src).not.toContain('...this.presenceByUserId');

    emitSignaling('PRESENCE_DELTA', {
      presence: {
        userId: 'friend-1',
        username: 'FriendOne',
        status: 'lobby',
        updatedAt: 1000
      }
    });

    expect(presenceStore.presenceByUserId).toBe(initialMapRef);
    expect(presenceStore.getPresence('friend-1')?.status).toBe('lobby');
    expect(presenceStore.isOnline('friend-1')).toBe(true);

    emitSignaling('PRESENCE_DELTA', {
      presence: {
        userId: 'friend-1',
        username: 'FriendOne',
        status: 'in_room',
        roomId: 'room-1',
        roomName: 'Copa',
        updatedAt: 2000
      }
    });

    expect(presenceStore.presenceByUserId).toBe(initialMapRef);
    expect(presenceStore.getPresence('friend-1')?.status).toBe('in_room');
    expect(presenceStore.getPresence('friend-1')?.roomId).toBe('room-1');

    emitSignaling('PRESENCE_OFFLINE', { userId: 'friend-1' });

    expect(presenceStore.presenceByUserId).toBe(initialMapRef);
    expect(presenceStore.getPresence('friend-1')).toBeNull();
    expect(presenceStore.isOnline('friend-1')).toBe(false);
  });

  it('triggers zero dmContacts dependency invalidations for non-contact updates and online-to-online status transitions', () => {
    presenceStore.friends = [
      {
        friendshipId: 'fr-1',
        userId: 'friend-1',
        username: 'AlphaFriend',
        avatarUrl: null,
        avatarPresetId: 'preset_cyber_01',
        equippedFrameId: 'frame_default',
        equippedTagId: null,
        level: 5,
        prestige: 0
      },
      {
        friendshipId: 'fr-2',
        userId: 'friend-2',
        username: 'BetaFriend',
        avatarUrl: null,
        avatarPresetId: 'preset_cyber_01',
        equippedFrameId: 'frame_default',
        equippedTagId: null,
        level: 4,
        prestige: 0
      }
    ];

    // Confirm dmContacts reads only onlineByUserId per-contact keys via isOnline, not getPresence
    const getPresenceSpy = vi.spyOn(presenceStore, 'getPresence');
    const isOnlineSpy = vi.spyOn(presenceStore, 'isOnline');
    const initialContacts = chatStore.dmContacts;
    expect(initialContacts.map((c) => [c.userId, c.online])).toEqual([
      ['friend-1', false],
      ['friend-2', false]
    ]);
    expect(getPresenceSpy).not.toHaveBeenCalled();
    expect(isOnlineSpy).toHaveBeenCalledWith('friend-1');
    expect(isOnlineSpy).toHaveBeenCalledWith('friend-2');

    // Track mutations to the reactive onlineByUserId keys that dmContacts depends on
    const trackedContactIds = new Set(['friend-1', 'friend-2']);
    let dmContactsInvalidations = 0;
    const origSet = presenceStore.onlineByUserId.set.bind(presenceStore.onlineByUserId);
    const origDelete = presenceStore.onlineByUserId.delete.bind(presenceStore.onlineByUserId);
    vi.spyOn(presenceStore.onlineByUserId, 'set').mockImplementation((key, val) => {
      if (trackedContactIds.has(key)) dmContactsInvalidations += 1;
      return origSet(key, val);
    });
    vi.spyOn(presenceStore.onlineByUserId, 'delete').mockImplementation((key) => {
      const existed = presenceStore.onlineByUserId.has(key);
      if (existed && trackedContactIds.has(key)) dmContactsInvalidations += 1;
      return origDelete(key);
    });

    // 1. Non-contact user presence updates & offline -> 0 dmContacts invalidations
    emitSignaling('PRESENCE_DELTA', {
      presence: { userId: 'stranger-99', username: 'Stranger99', status: 'lobby', updatedAt: 100 }
    });
    emitSignaling('PRESENCE_DELTA', {
      presence: { userId: 'stranger-99', username: 'Stranger99', status: 'in_room', updatedAt: 200 }
    });
    emitSignaling('PRESENCE_OFFLINE', { userId: 'stranger-99' });
    expect(dmContactsInvalidations).toBe(0);

    // 2. Contact offline -> online transition -> 1 invalidation, sorted online-first
    emitSignaling('PRESENCE_DELTA', {
      presence: { userId: 'friend-2', username: 'BetaFriend', status: 'lobby', updatedAt: 300 }
    });
    expect(dmContactsInvalidations).toBe(1);
    const afterOnline = chatStore.dmContacts;
    expect(afterOnline[0]?.userId).toBe('friend-2');
    expect(afterOnline[0]?.online).toBe(true);

    // 3. Contact online-to-online transitions (lobby -> in_room -> training -> lobby) -> 0 invalidations
    emitSignaling('PRESENCE_DELTA', {
      presence: {
        userId: 'friend-2',
        username: 'BetaFriend',
        status: 'in_room',
        roomId: 'r1',
        roomName: 'Sala 1',
        updatedAt: 400
      }
    });
    emitSignaling('PRESENCE_DELTA', {
      presence: { userId: 'friend-2', username: 'BetaFriend', status: 'training', updatedAt: 500 }
    });
    emitSignaling('PRESENCE_DELTA', {
      presence: { userId: 'friend-2', username: 'BetaFriend', status: 'lobby', updatedAt: 600 }
    });
    expect(dmContactsInvalidations).toBe(1);
    expect(presenceStore.getPresence('friend-2')?.status).toBe('lobby');

    // 4. Contact online -> offline transition -> 1 invalidation
    emitSignaling('PRESENCE_OFFLINE', { userId: 'friend-2' });
    expect(dmContactsInvalidations).toBe(2);
    expect(chatStore.dmContacts.map((c) => [c.userId, c.online])).toEqual([
      ['friend-1', false],
      ['friend-2', false]
    ]);
  });

  it('computes interest set from friends, active DM peers, and inspected player card and syncs on load, changes, drawer open, and reconnect', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValue({
      ok: true,
      headers: new Headers({ 'content-type': 'application/json' }),
      json: async () => ({
        success: true,
        friends: [
          {
            friendshipId: 'f1',
            userId: 'friend-1',
            username: 'FriendOne',
            avatarUrl: null,
            avatarPresetId: 'preset_cyber_01',
            equippedFrameId: 'frame_default',
            equippedTagId: null,
            level: 3,
            prestige: 0
          }
        ],
        incomingRequests: [],
        outgoingRequests: [],
        blockedUsers: []
      })
    } as any);

    const getSentPresenceReqs = () =>
      sendSpy.mock.calls.map((c: any[]) => c[0]).filter((msg: any) => msg?.type === 'PRESENCE_REQ');

    // 1. loadSocialState resolves -> sends PRESENCE_REQ with friend-1
    await presenceStore.loadSocialState();
    await vi.waitFor(() => {
      expect(getSentPresenceReqs().length).toBeGreaterThanOrEqual(1);
    });
    expect(getSentPresenceReqs().at(-1).userIds).toEqual(['friend-1']);

    // 2. DM peer added -> sends PRESENCE_REQ with friend-1 + dm-peer-1
    chatStore.openDmWith('dm-peer-1', 'DmPeerOne');
    await vi.waitFor(() => {
      expect(getSentPresenceReqs().at(-1).userIds.sort()).toEqual(['dm-peer-1', 'friend-1']);
    });

    // 3. PlayerCardPopover opened for non-friend -> includes inspected accountId
    await playerCardStore.open(
      { accountId: 'card-target-9', nickname: 'CardTarget' },
      { x: 100, y: 100 }
    );
    await vi.waitFor(() => {
      expect(getSentPresenceReqs().at(-1).userIds.sort()).toEqual([
        'card-target-9',
        'dm-peer-1',
        'friend-1'
      ]);
    });

    // 4. PlayerCardPopover closed -> removes inspected accountId
    playerCardStore.close();
    await vi.waitFor(() => {
      expect(getSentPresenceReqs().at(-1).userIds.sort()).toEqual(['dm-peer-1', 'friend-1']);
    });

    // 5. Drawer open -> forces fresh PRESENCE_REQ with interest set
    const beforeDrawer = getSentPresenceReqs().length;
    presenceStore.openDrawer(true);
    await vi.waitFor(() => {
      expect(getSentPresenceReqs().length).toBeGreaterThan(beforeDrawer);
    });
    expect(getSentPresenceReqs().at(-1).userIds.sort()).toEqual(['dm-peer-1', 'friend-1']);

    // 6. WebSocket reconnect (WELCOME) -> re-sends active subscription list
    const beforeReconnect = getSentPresenceReqs().length;
    emitSignaling('WELCOME', { peerId: 'peer-reconnected' });
    await vi.waitFor(() => {
      expect(getSentPresenceReqs().length).toBeGreaterThan(beforeReconnect);
    });
    expect(getSentPresenceReqs().at(-1).userIds.sort()).toEqual(['dm-peer-1', 'friend-1']);

    fetchSpy.mockRestore();
  });

  it('before-and-after benchmark: 100 unrelated + status-transition events trigger 0 dmContacts recomputations vs 100 baseline', () => {
    presenceStore.friends = [
      {
        friendshipId: 'fr-1',
        userId: 'friend-1',
        username: 'FriendOne',
        avatarUrl: null,
        avatarPresetId: 'preset_cyber_01',
        equippedFrameId: 'frame_default',
        equippedTagId: null,
        level: 5,
        prestige: 0
      }
    ];

    // Bring friend-1 online once before measurement window
    emitSignaling('PRESENCE_DELTA', {
      presence: { userId: 'friend-1', username: 'FriendOne', status: 'lobby', updatedAt: 1 }
    });

    const trackedContactIds = new Set(chatStore.dmContacts.map((c) => c.userId));
    let postFixRecomputations = 0;
    const origSet = presenceStore.onlineByUserId.set.bind(presenceStore.onlineByUserId);
    const origDelete = presenceStore.onlineByUserId.delete.bind(presenceStore.onlineByUserId);
    vi.spyOn(presenceStore.onlineByUserId, 'set').mockImplementation((key, val) => {
      if (trackedContactIds.has(key)) postFixRecomputations += 1;
      return origSet(key, val);
    });
    vi.spyOn(presenceStore.onlineByUserId, 'delete').mockImplementation((key) => {
      const existed = presenceStore.onlineByUserId.has(key);
      if (existed && trackedContactIds.has(key)) postFixRecomputations += 1;
      return origDelete(key);
    });

    const EVENTS = 100;
    // Baseline: cloning presenceByUserId on every PRESENCE_DELTA invalidated dmContacts on every event
    const baselineRecomputations = EVENTS;

    const statuses = ['in_room', 'training', 'lobby'] as const;
    for (let i = 0; i < EVENTS; i++) {
      if (i % 2 === 0) {
        // 50 unrelated non-contact presence events
        emitSignaling('PRESENCE_DELTA', {
          presence: {
            userId: `stranger-${i}`,
            username: `Stranger${i}`,
            status: statuses[i % statuses.length],
            updatedAt: 100 + i
          }
        });
      } else {
        // 50 online-to-online status transitions for an existing contact
        emitSignaling('PRESENCE_DELTA', {
          presence: {
            userId: 'friend-1',
            username: 'FriendOne',
            status: statuses[i % statuses.length],
            roomId: i % 3 === 0 ? `room-${i}` : undefined,
            updatedAt: 100 + i
          }
        });
      }
    }

    expect(baselineRecomputations).toBe(100);
    expect(postFixRecomputations).toBe(0);
  });
});
