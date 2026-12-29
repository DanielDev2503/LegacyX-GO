import { afterEach, describe, expect, it, vi } from 'vitest';
import { createServer } from 'node:http';
import { WebSocket, WebSocketServer } from 'ws';
import {
  CLUB_CHAT_HISTORY_LIMIT,
  PresenceAndSocialService
} from '../src/social/PresenceAndSocialService.js';
import { setupSignalingServer } from '../src/signalingServer.js';
import { authService, type UserProfileRecord } from '../src/auth/AuthService.js';

async function startPresenceTestServer() {
  const httpServer = createServer();
  await new Promise<void>((resolve) => httpServer.listen(0, '127.0.0.1', () => resolve()));
  const port = (httpServer.address() as any).port;
  const wss = new WebSocketServer({ server: httpServer });
  const ctx = setupSignalingServer(wss);

  return {
    port,
    ctx,
    close: async () => {
      for (const c of wss.clients) {
        try {
          c.terminate();
        } catch {}
      }
      await new Promise<void>((resolve) => wss.close(() => resolve()));
      if (httpServer.listening) {
        await new Promise<void>((resolve) => httpServer.close(() => resolve()));
      }
    }
  };
}

async function connectClient(port: number): Promise<{ ws: WebSocket; messages: any[] }> {
  const ws = new WebSocket(`ws://127.0.0.1:${port}`);
  const messages: any[] = [];
  await new Promise<void>((resolve, reject) => {
    ws.on('error', reject);
    ws.on('message', (raw) => {
      const parsed = JSON.parse(raw.toString());
      messages.push(parsed);
      if (parsed.type === 'WELCOME') resolve();
    });
  });
  return { ws, messages };
}

function makeProfile(id: string, username: string): UserProfileRecord {
  return {
    id,
    username,
    displayName: username,
    email: `${username.toLowerCase()}@example.com`,
    role: 'jugador',
    isVerified: true,
    nameChanged: false,
    elo: 1000,
    matchesPlayed: 0,
    wins: 0,
    losses: 0,
    draws: 0,
    goals: 0,
    assists: 0,
    saves: 0,
    mvpCount: 0
  };
}

describe('Phase 2 Server PresenceAndSocialService (Presence, Club Chat & DM Policies)', () => {
  it('tracks online presences across lobby, open rooms, and training, removing on disconnect', () => {
    const svc = new PresenceAndSocialService();

    svc.updatePresence({ userId: 'u1', username: 'Capitan1', status: 'lobby' }, 1000);
    svc.updatePresence(
      {
        userId: 'u2',
        username: 'Striker2',
        status: 'in_room',
        roomId: 'room-42',
        roomName: 'Copa LATAM 3v3',
        isLocked: false,
        isFull: false
      },
      1050
    );
    svc.updatePresence({ userId: 'u3', username: 'Trainer3', status: 'training' }, 1100);

    expect(svc.listOnlinePresences(['u1', 'u2'])).toHaveLength(2);
    const r2 = svc.getPresence('u2');
    expect(r2?.roomId).toBe('room-42');
    expect(r2?.isLocked).toBe(false);
    expect(r2?.isFull).toBe(false);

    expect(svc.removePresence('u2')).toBe(true);
    expect(svc.getPresence('u2')).toBeNull();
  });

  it('caps club chat history to 150 messages cleanly and validates content bounds', () => {
    const svc = new PresenceAndSocialService();

    const emptyRes = svc.publishClubMessage('club-1', { userId: 'u1', username: 'A' }, '   ');
    expect(emptyRes.ok).toBe(false);

    const tooLong = svc.publishClubMessage(
      'club-1',
      { userId: 'u1', username: 'A' },
      'x'.repeat(401)
    );
    expect(tooLong.ok).toBe(false);

    for (let i = 1; i <= 165; i++) {
      const res = svc.publishClubMessage(
        'club-1',
        { userId: 'u1', username: 'A' },
        `msg-${i}`,
        1000 + i
      );
      expect(res.ok).toBe(true);
    }

    const hist = svc.getClubHistory('club-1');
    expect(hist).toHaveLength(CLUB_CHAT_HISTORY_LIMIT);
    expect(hist[0]!.content).toBe('msg-16');
    expect(hist[hist.length - 1]!.content).toBe('msg-165');
  });

  it('enforces mutual blocks and allow_dm_from policies on direct messages', () => {
    const svc = new PresenceAndSocialService();

    expect(
      svc.canSendDirectMessage({
        senderId: 'u1',
        receiverId: 'u2',
        receiverAllowDmFrom: 'all',
        areFriends: false,
        content: 'Hola crack'
      })
    ).toMatchObject({ ok: true, cleanContent: 'Hola crack' });

    // Friends-only DM rejected when not friends
    expect(
      svc.canSendDirectMessage({
        senderId: 'u1',
        receiverId: 'u2',
        receiverAllowDmFrom: 'friends',
        areFriends: false,
        content: 'Hola'
      }).ok
    ).toBe(false);

    // Accepted when friends
    expect(
      svc.canSendDirectMessage({
        senderId: 'u1',
        receiverId: 'u2',
        receiverAllowDmFrom: 'friends',
        areFriends: true,
        content: 'Hola'
      }).ok
    ).toBe(true);

    // Never allow when 'none'
    expect(
      svc.canSendDirectMessage({
        senderId: 'u1',
        receiverId: 'u2',
        receiverAllowDmFrom: 'none',
        areFriends: true,
        content: 'Hola'
      }).ok
    ).toBe(false);

    // Block in either direction prevents DM
    svc.addBlock('u2', 'u1');
    expect(svc.isBlockedEitherWay('u1', 'u2')).toBe(true);
    expect(
      svc.canSendDirectMessage({
        senderId: 'u1',
        receiverId: 'u2',
        receiverAllowDmFrom: 'all',
        areFriends: true,
        content: 'Hola'
      }).ok
    ).toBe(false);

    svc.removeBlock('u2', 'u1');
    expect(svc.isBlockedEitherWay('u1', 'u2')).toBe(false);
  });

  it('scopes presence visibility to non-blocked friends/clubmates and redacts locked room metadata', () => {
    const svc = new PresenceAndSocialService();
    svc.setUserFriends('u1', ['u2']);
    svc.setUserClub('u1', 'club-a');
    svc.setUserClub('u3', 'club-a');

    svc.updatePresence(
      {
        userId: 'u2',
        username: 'Friend2',
        status: 'in_room',
        roomId: 'LOCKED_ROOM_99',
        roomName: 'Private Scrim',
        isLocked: true,
        isFull: false
      },
      2000
    );
    svc.updatePresence(
      {
        userId: 'u3',
        username: 'Clubmate3',
        status: 'in_room',
        roomId: 'PUBLIC_ROOM_1',
        roomName: 'Open Lobby',
        isLocked: false,
        isFull: false
      },
      2000
    );
    svc.updatePresence({ userId: 'u4', username: 'Stranger4', status: 'lobby' }, 2000);

    expect(svc.canViewPresence('u1', 'u2')).toBe(true);
    expect(svc.canViewPresence('u1', 'u3')).toBe(true);
    expect(svc.canViewPresence('u1', 'u4')).toBe(false);
    expect(svc.canViewPresence('u4', 'u2')).toBe(false);

    // Stranger with empty friend/club list gets empty snapshot
    expect(svc.listVisiblePresences('u4')).toEqual([]);

    // Viewer u1 sees friend u2 (with locked roomId/roomName stripped) and clubmate u3 (with public room intact)
    const visibleToU1 = svc.listVisiblePresences('u1');
    expect(visibleToU1).toHaveLength(2);
    const u2Rec = visibleToU1.find((p) => p.userId === 'u2');
    expect(u2Rec).toBeDefined();
    expect(u2Rec?.status).toBe('in_room');
    expect(u2Rec?.isLocked).toBe(true);
    expect(u2Rec?.roomId).toBeUndefined();
    expect(u2Rec?.roomName).toBeUndefined();

    const u3Rec = visibleToU1.find((p) => p.userId === 'u3');
    expect(u3Rec?.roomId).toBe('PUBLIC_ROOM_1');
    expect(u3Rec?.roomName).toBe('Open Lobby');

    // Authorized viewer sees locked room details
    const authorizedView = svc.listVisiblePresences('u1', (rec) => rec.roomId === 'LOCKED_ROOM_99');
    const u2Authorized = authorizedView.find((p) => p.userId === 'u2');
    expect(u2Authorized?.roomId).toBe('LOCKED_ROOM_99');
    expect(u2Authorized?.roomName).toBe('Private Scrim');

    // Blocking either way hides presence even for friends or clubmates
    svc.addBlock('u2', 'u1');
    expect(svc.canViewPresence('u1', 'u2')).toBe(false);
    expect(svc.canViewPresence('u2', 'u1')).toBe(false);
    expect(svc.listVisiblePresences('u1').some((p) => p.userId === 'u2')).toBe(false);

    // Unfriending updates both directions
    svc.removeBlock('u2', 'u1');
    expect(svc.areFriends('u1', 'u2')).toBe(true);
    svc.setUserFriends('u2', []);
    expect(svc.areFriends('u1', 'u2')).toBe(false);
    expect(svc.areFriends('u2', 'u1')).toBe(false);

    // Syncing club members evicts removed members from presence clubmate visibility
    svc.setUserClub('u5', 'club-a');
    expect(svc.canViewPresence('u5', 'u3')).toBe(true);
    svc.syncClubMembers('club-a', ['u1', 'u3']);
    expect(svc.canViewPresence('u5', 'u3')).toBe(false);
    expect(svc.canViewPresence('u1', 'u3')).toBe(true);
  });
});

describe('WebSocket Presence Authorization, Scoping & Locked Room Redaction', () => {
  const cleanups: Array<() => Promise<void> | void> = [];

  afterEach(async () => {
    vi.restoreAllMocks();
    while (cleanups.length > 0) {
      await cleanups.pop()?.();
    }
  });

  it('prevents unauthenticated and spoofed sockets from receiving PRESENCE_DELTA or PRESENCE_SNAPSHOT with locked rooms', async () => {
    const srv = await startPresenceTestServer();
    cleanups.push(srv.close);

    vi.spyOn(authService, 'verifySession').mockImplementation(async (token?: string | null) => {
      if (token === 'valid-victim-token') return makeProfile('victim-1', 'VictimOne');
      return null;
    });
    vi.spyOn(authService, 'fetchSocialState').mockResolvedValue({
      success: true,
      friends: [],
      incomingRequests: [],
      outgoingRequests: [],
      blockedUsers: []
    });

    const victim = await connectClient(srv.port);
    const anon = await connectClient(srv.port);
    cleanups.push(() => victim.ws.terminate());
    cleanups.push(() => anon.ws.terminate());

    // Local proof scenario: victim enters locked room, anon requests presence
    victim.ws.send(
      JSON.stringify({
        type: 'PRESENCE_UPDATE',
        accessToken: 'valid-victim-token',
        status: 'in_room',
        roomId: 'CANARY_LOCKED_ROOM',
        roomName: 'Secret Canary Room',
        isLocked: true
      })
    );
    anon.ws.send(JSON.stringify({ type: 'PRESENCE_REQ' }));

    // Spoofed SET_USER_ID without valid accessToken must also be rejected
    anon.ws.send(JSON.stringify({ type: 'SET_USER_ID', userId: 'victim-1' }));
    anon.ws.send(JSON.stringify({ type: 'PRESENCE_REQ' }));
    anon.ws.send(
      JSON.stringify({
        type: 'PRESENCE_REQ',
        accessToken: 'invalid-forged-token'
      })
    );

    await new Promise((r) => setTimeout(r, 120));

    const leaked = anon.messages.filter(
      (m) =>
        m.type === 'PRESENCE_DELTA' ||
        m.type === 'PRESENCE_SNAPSHOT' ||
        m.type === 'PRESENCE_OFFLINE'
    );
    expect(leaked).toHaveLength(0);
    expect(JSON.stringify(anon.messages)).not.toContain('CANARY_LOCKED_ROOM');
  });

  it('scopes presence snapshots, deltas, and offline events to non-blocked friends/clubmates and redacts locked rooms', async () => {
    const srv = await startPresenceTestServer();
    cleanups.push(srv.close);

    const profilesByToken: Record<string, UserProfileRecord> = {
      'tok-victim-12345': makeProfile('victim-1', 'VictimOne'),
      'tok-friend-12345': makeProfile('friend-1', 'FriendOne'),
      'tok-club-12345': makeProfile('club-1', 'ClubmateOne'),
      'tok-stranger-12345': makeProfile('stranger-1', 'StrangerOne')
    };

    let victimBlockedIds: string[] = [];

    vi.spyOn(authService, 'verifySession').mockImplementation(async (token?: string | null) => {
      if (!token) return null;
      return profilesByToken[token] ?? null;
    });

    vi.spyOn(authService, 'fetchSocialState').mockImplementation(async (token?: string | null) => {
      if (token === 'tok-victim-12345') {
        return {
          success: true,
          friends: victimBlockedIds.includes('friend-1')
            ? []
            : [
                {
                  friendshipId: 'f1',
                  userId: 'friend-1',
                  username: 'FriendOne',
                  avatarUrl: null,
                  avatarPresetId: 'preset_cyber_01',
                  equippedFrameId: 'frame_default',
                  equippedTagId: null,
                  level: 1,
                  prestige: 0
                }
              ],
          incomingRequests: [],
          outgoingRequests: [],
          blockedUsers: victimBlockedIds.map((id) => ({ userId: id, username: 'BlockedUser' }))
        };
      }
      if (token === 'tok-friend-12345') {
        return {
          success: true,
          friends: victimBlockedIds.includes('friend-1')
            ? []
            : [
                {
                  friendshipId: 'f1',
                  userId: 'victim-1',
                  username: 'VictimOne',
                  avatarUrl: null,
                  avatarPresetId: 'preset_cyber_01',
                  equippedFrameId: 'frame_default',
                  equippedTagId: null,
                  level: 1,
                  prestige: 0
                }
              ],
          incomingRequests: [],
          outgoingRequests: [],
          blockedUsers: []
        };
      }
      if (token === 'tok-club-12345' || token === 'tok-stranger-12345') {
        return {
          success: true,
          friends: [],
          incomingRequests: [],
          outgoingRequests: [],
          blockedUsers: []
        };
      }
      return {
        success: false,
        friends: [],
        incomingRequests: [],
        outgoingRequests: [],
        blockedUsers: []
      };
    });

    // Put victim-1 and club-1 in the same club
    srv.ctx.socialService.setUserClub('victim-1', 'club-alpha');
    srv.ctx.socialService.setUserClub('club-1', 'club-alpha');

    const victim = await connectClient(srv.port);
    const friend = await connectClient(srv.port);
    const clubmate = await connectClient(srv.port);
    const stranger = await connectClient(srv.port);
    const anon = await connectClient(srv.port);
    cleanups.push(() => victim.ws.terminate());
    cleanups.push(() => friend.ws.terminate());
    cleanups.push(() => clubmate.ws.terminate());
    cleanups.push(() => stranger.ws.terminate());
    cleanups.push(() => anon.ws.terminate());

    // Authenticate friend, clubmate, stranger via PRESENCE_REQ with accessToken (before AUTH_SESSION)
    friend.ws.send(JSON.stringify({ type: 'PRESENCE_REQ', accessToken: 'tok-friend-12345' }));
    clubmate.ws.send(JSON.stringify({ type: 'PRESENCE_REQ', accessToken: 'tok-club-12345' }));
    stranger.ws.send(JSON.stringify({ type: 'PRESENCE_REQ', accessToken: 'tok-stranger-12345' }));

    await vi.waitFor(() => {
      expect(friend.messages.some((m) => m.type === 'PRESENCE_SNAPSHOT')).toBe(true);
      expect(clubmate.messages.some((m) => m.type === 'PRESENCE_SNAPSHOT')).toBe(true);
      expect(stranger.messages.some((m) => m.type === 'PRESENCE_SNAPSHOT')).toBe(true);
    });

    // Stranger with empty friend/club list gets empty snapshot
    const strangerSnap = stranger.messages.find((m) => m.type === 'PRESENCE_SNAPSHOT');
    expect(strangerSnap.presences).toEqual([]);

    // Victim enters a public joinable room -> friend and clubmate see full roomId/roomName
    victim.ws.send(
      JSON.stringify({
        type: 'PRESENCE_UPDATE',
        accessToken: 'tok-victim-12345',
        status: 'in_room',
        roomId: 'PUBLIC_ROOM_7',
        roomName: 'Copa Publica',
        isLocked: false,
        isFull: false
      })
    );

    await vi.waitFor(() => {
      expect(
        friend.messages.some(
          (m) => m.type === 'PRESENCE_DELTA' && m.presence?.roomId === 'PUBLIC_ROOM_7'
        )
      ).toBe(true);
      expect(
        clubmate.messages.some(
          (m) => m.type === 'PRESENCE_DELTA' && m.presence?.roomId === 'PUBLIC_ROOM_7'
        )
      ).toBe(true);
    });

    // Victim moves to a locked room -> friend receives delta with roomId/roomName redacted
    victim.ws.send(
      JSON.stringify({
        type: 'PRESENCE_UPDATE',
        accessToken: 'tok-victim-12345',
        status: 'in_room',
        roomId: 'CANARY_LOCKED_ROOM',
        roomName: 'Secret Vault',
        isLocked: true,
        isFull: false
      })
    );

    await vi.waitFor(() => {
      expect(
        friend.messages.some((m) => m.type === 'PRESENCE_DELTA' && m.presence?.isLocked === true)
      ).toBe(true);
    });

    const lockedDelta = friend.messages.find(
      (m) => m.type === 'PRESENCE_DELTA' && m.presence?.isLocked === true
    );
    expect(lockedDelta.presence.userId).toBe('victim-1');
    expect(lockedDelta.presence.status).toBe('in_room');
    expect(lockedDelta.presence.roomId).toBeUndefined();
    expect(lockedDelta.presence.roomName).toBeUndefined();

    // Stranger and anon must never have received any PRESENCE_DELTA
    expect(stranger.messages.filter((m) => m.type === 'PRESENCE_DELTA')).toHaveLength(0);
    expect(anon.messages.filter((m) => m.type === 'PRESENCE_DELTA')).toHaveLength(0);

    // Victim blocks friend-1 and refreshes via PRESENCE_REQ -> newly blocked user immediately stops receiving PRESENCE_DELTA
    victimBlockedIds = ['friend-1'];
    victim.ws.send(JSON.stringify({ type: 'PRESENCE_REQ', accessToken: 'tok-victim-12345' }));
    await vi.waitFor(() => {
      expect(victim.messages.some((m) => m.type === 'PRESENCE_SNAPSHOT')).toBe(true);
    });

    const friendDeltaCountBeforeBlock = friend.messages.filter(
      (m) => m.type === 'PRESENCE_DELTA'
    ).length;
    victim.ws.send(
      JSON.stringify({
        type: 'PRESENCE_UPDATE',
        accessToken: 'tok-victim-12345',
        status: 'training'
      })
    );

    await vi.waitFor(() => {
      expect(
        clubmate.messages.some(
          (m) => m.type === 'PRESENCE_DELTA' && m.presence?.status === 'training'
        )
      ).toBe(true);
    });
    await new Promise((r) => setTimeout(r, 80));

    // Blocked friend received no new PRESENCE_DELTA
    expect(friend.messages.filter((m) => m.type === 'PRESENCE_DELTA')).toHaveLength(
      friendDeltaCountBeforeBlock
    );

    // Blocked friend's PRESENCE_REQ snapshot excludes victim-1
    const friendSnapCountBefore = friend.messages.filter(
      (m) => m.type === 'PRESENCE_SNAPSHOT'
    ).length;
    friend.ws.send(JSON.stringify({ type: 'PRESENCE_REQ', accessToken: 'tok-friend-12345' }));
    await vi.waitFor(() => {
      expect(friend.messages.filter((m) => m.type === 'PRESENCE_SNAPSHOT').length).toBeGreaterThan(
        friendSnapCountBefore
      );
    });
    const latestFriendSnap = friend.messages.filter((m) => m.type === 'PRESENCE_SNAPSHOT').pop();
    expect(latestFriendSnap.presences.some((p: any) => p.userId === 'victim-1')).toBe(false);

    // Victim disconnects -> PRESENCE_OFFLINE goes ONLY to authorized non-blocked clubmate, not anon/stranger/blocked friend
    victim.ws.close();
    await vi.waitFor(() => {
      expect(
        clubmate.messages.some((m) => m.type === 'PRESENCE_OFFLINE' && m.userId === 'victim-1')
      ).toBe(true);
    });
    await new Promise((r) => setTimeout(r, 80));

    expect(anon.messages.some((m) => m.type === 'PRESENCE_OFFLINE')).toBe(false);
    expect(stranger.messages.some((m) => m.type === 'PRESENCE_OFFLINE')).toBe(false);
    expect(friend.messages.some((m) => m.type === 'PRESENCE_OFFLINE')).toBe(false);
  });
});
