import { afterEach, describe, expect, it, vi } from 'vitest';
import { WebSocket, WebSocketServer } from 'ws';
import {
  CLUB_CHAT_HISTORY_LIMIT,
  PresenceAndSocialService
} from '../src/social/PresenceAndSocialService.js';
import { createHttpServer } from '../src/index.js';
import { setupSignalingServer } from '../src/signalingServer.js';
import { authService } from '../src/auth/AuthService.js';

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
});

async function startClubChatTestServer() {
  const httpServer = createHttpServer();
  await new Promise<void>((resolve) => httpServer.listen(0, '127.0.0.1', () => resolve()));
  const port = (httpServer.address() as any).port as number;
  const wss = new WebSocketServer({ server: httpServer });
  const signaling = setupSignalingServer(wss);

  return {
    port,
    signaling,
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

async function connectWsClient(port: number) {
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

describe('Club Chat Socket Membership Binding & Eviction on Member Removal', () => {
  const cleanups: Array<() => Promise<void> | void> = [];

  afterEach(async () => {
    vi.restoreAllMocks();
    while (cleanups.length > 0) {
      await cleanups.pop()?.();
    }
  });

  function mockClubAuth(initialMembers: Array<{ userId: string; username: string; role: string }>) {
    const CLUB_ID = 'club-1';
    const members = new Map(initialMembers.map((m) => [m.userId, m]));
    const tokens: Record<string, { id: string; username: string }> = {
      'tok-captain-12345': { id: 'captain-1', username: 'CaptainOne' },
      'tok-member-12345': { id: 'member-1', username: 'MemberOne' },
      'tok-teammate-123': { id: 'teammate-1', username: 'TeammateOne' },
      'cap-tok': { id: 'captain-1', username: 'CaptainOne' },
      'mem-tok': { id: 'member-1', username: 'MemberOne' },
      'tea-tok': { id: 'teammate-1', username: 'TeammateOne' }
    };

    vi.spyOn(authService, 'verifySession').mockImplementation(async (token?: string | null) => {
      const entry = token ? tokens[token] : undefined;
      if (!entry) return null;
      return {
        id: entry.id,
        username: entry.username,
        displayName: entry.username,
        email: `${entry.id}@example.com`,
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
    });

    vi.spyOn(authService, 'fetchMyClubState').mockImplementation(async (token?: string | null) => {
      const entry = token ? tokens[token] : undefined;
      if (!entry || !members.has(entry.id)) {
        return {
          success: true,
          club: null,
          myRole: null,
          members: [],
          announcements: [],
          invites: []
        };
      }
      const me = members.get(entry.id)!;
      return {
        success: true,
        club: {
          id: CLUB_ID,
          name: 'Legacy FC',
          acronym: 'LFC',
          crest_id: 'shield_1',
          primary_color: '#111827',
          secondary_color: '#ffffff',
          accent_color: '#22c55e',
          outline_color: '#000000',
          kit_home: {},
          kit_away: {},
          description: '',
          president_id: 'captain-1',
          club_elo: 1000,
          matches_played: 0,
          wins: 0,
          created_at: '2026-01-01T00:00:00.000Z'
        },
        myRole: me.role as 'president' | 'captain' | 'member',
        members: Array.from(members.values()).map((m) => ({
          userId: m.userId,
          role: m.role as 'president' | 'captain' | 'member',
          joinedAt: '2026-01-01T00:00:00.000Z',
          username: m.username,
          avatarUrl: null,
          avatarPresetId: 'default',
          equippedFrameId: 'default',
          equippedTagId: null,
          level: 1,
          prestige: 0
        })),
        announcements: [],
        invites: []
      };
    });

    vi.spyOn(authService, 'fetchUserClubMembership').mockImplementation(async (userId: string) => {
      const me = members.get(userId);
      if (!me) return null;
      return { clubId: CLUB_ID, role: me.role };
    });

    vi.spyOn(authService, 'fetchClubMessages').mockResolvedValue([]);
    vi.spyOn(authService, 'fetchFullProfile').mockResolvedValue(null);
    vi.spyOn(authService, 'persistClubMessage').mockResolvedValue(undefined);

    vi.spyOn(authService, 'leaveOrKickClubMember').mockImplementation(
      async (token?: string | null, targetUserId?: string | null) => {
        const entry = token ? tokens[token] : undefined;
        if (!entry) return { success: false, error: 'No autenticado.' };
        const removeId = targetUserId || entry.id;
        members.delete(removeId);
        return { success: true };
      }
    );

    return { CLUB_ID, members };
  }

  it('stops delivering CLUB_CHAT_MSG to a member kicked via POST /api/clubs/member/remove even while their WebSocket stays open', async () => {
    const srv = await startClubChatTestServer();
    cleanups.push(srv.close);

    const { CLUB_ID } = mockClubAuth([
      { userId: 'captain-1', username: 'CaptainOne', role: 'captain' },
      { userId: 'member-1', username: 'MemberOne', role: 'member' }
    ]);

    const captainConn = await connectWsClient(srv.port);
    const memberConn = await connectWsClient(srv.port);
    cleanups.push(() => {
      try {
        captainConn.ws.terminate();
      } catch {}
      try {
        memberConn.ws.terminate();
      } catch {}
    });

    // 1. Both captain and member join club chat while in club-1
    memberConn.ws.send(JSON.stringify({ type: 'CLUB_CHAT_JOIN', accessToken: 'tok-member-12345' }));
    captainConn.ws.send(
      JSON.stringify({ type: 'CLUB_CHAT_JOIN', accessToken: 'tok-captain-12345' })
    );

    await vi.waitFor(() => {
      expect(
        memberConn.messages.some((m) => m.type === 'CLUB_CHAT_HISTORY' && m.clubId === CLUB_ID)
      ).toBe(true);
      expect(
        captainConn.messages.some((m) => m.type === 'CLUB_CHAT_HISTORY' && m.clubId === CLUB_ID)
      ).toBe(true);
    });

    // 2. Captain removes member via POST /api/clubs/member/remove
    const removeRes = await fetch(`http://127.0.0.1:${srv.port}/api/clubs/member/remove`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer tok-captain-12345'
      },
      body: JSON.stringify({ targetUserId: 'member-1' })
    });
    expect(removeRes.status).toBe(200);
    const removeBody = (await removeRes.json()) as any;
    expect(removeBody.success).toBe(true);
    // HTTP removal must have already evicted the removed member's club chat binding
    expect(srv.signaling.evictClubChatMember('member-1')).toBe(0);

    // 3. Captain sends private club message; captain receives it, removed member does not
    captainConn.ws.send(
      JSON.stringify({
        type: 'CLUB_CHAT_SEND',
        accessToken: 'tok-captain-12345',
        text: 'CANARY_PRIVATE_CLUB_MSG'
      })
    );

    await vi.waitFor(() => {
      expect(
        captainConn.messages.some(
          (m) => m.type === 'CLUB_CHAT_MSG' && m.message?.content === 'CANARY_PRIVATE_CLUB_MSG'
        )
      ).toBe(true);
    });
    await new Promise((r) => setTimeout(r, 80));
    expect(memberConn.ws.readyState).toBe(WebSocket.OPEN);
    expect(
      memberConn.messages.some(
        (m) => m.type === 'CLUB_CHAT_MSG' && m.message?.content === 'CANARY_PRIVATE_CLUB_MSG'
      )
    ).toBe(false);
  });

  it('evicts the caller on self-leave via POST /api/clubs/member/remove without targetUserId', async () => {
    const srv = await startClubChatTestServer();
    cleanups.push(srv.close);

    const { CLUB_ID } = mockClubAuth([
      { userId: 'captain-1', username: 'CaptainOne', role: 'captain' },
      { userId: 'member-1', username: 'MemberOne', role: 'member' }
    ]);

    const captainConn = await connectWsClient(srv.port);
    const memberConn = await connectWsClient(srv.port);
    cleanups.push(() => {
      try {
        captainConn.ws.terminate();
      } catch {}
      try {
        memberConn.ws.terminate();
      } catch {}
    });

    memberConn.ws.send(JSON.stringify({ type: 'CLUB_CHAT_JOIN', accessToken: 'tok-member-12345' }));
    await vi.waitFor(() => {
      expect(
        memberConn.messages.some((m) => m.type === 'CLUB_CHAT_HISTORY' && m.clubId === CLUB_ID)
      ).toBe(true);
    });

    const leaveRes = await fetch(`http://127.0.0.1:${srv.port}/api/clubs/member/remove`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer tok-member-12345'
      },
      body: JSON.stringify({})
    });
    expect(leaveRes.status).toBe(200);

    captainConn.ws.send(
      JSON.stringify({
        type: 'CLUB_CHAT_SEND',
        accessToken: 'tok-captain-12345',
        text: 'POST_SELF_LEAVE_SECRET'
      })
    );

    await vi.waitFor(() => {
      expect(
        captainConn.messages.some(
          (m) => m.type === 'CLUB_CHAT_MSG' && m.message?.content === 'POST_SELF_LEAVE_SECRET'
        )
      ).toBe(true);
    });
    await new Promise((r) => setTimeout(r, 80));
    expect(
      memberConn.messages.some(
        (m) => m.type === 'CLUB_CHAT_MSG' && m.message?.content === 'POST_SELF_LEAVE_SECRET'
      )
    ).toBe(false);
  });

  it('filters out-of-band removed members across multiple open sockets while still delivering to active members', async () => {
    const srv = await startClubChatTestServer();
    cleanups.push(srv.close);

    const { CLUB_ID, members } = mockClubAuth([
      { userId: 'captain-1', username: 'CaptainOne', role: 'captain' },
      { userId: 'member-1', username: 'MemberOne', role: 'member' },
      { userId: 'teammate-1', username: 'TeammateOne', role: 'member' }
    ]);

    const captainConn = await connectWsClient(srv.port);
    const memberTab1 = await connectWsClient(srv.port);
    const memberTab2 = await connectWsClient(srv.port);
    const teammateConn = await connectWsClient(srv.port);
    cleanups.push(() => {
      try {
        captainConn.ws.terminate();
      } catch {}
      try {
        memberTab1.ws.terminate();
      } catch {}
      try {
        memberTab2.ws.terminate();
      } catch {}
      try {
        teammateConn.ws.terminate();
      } catch {}
    });

    // Use short tokens so enforceSingleSession does not close tab1 when tab2 joins
    memberTab1.ws.send(JSON.stringify({ type: 'CLUB_CHAT_JOIN', accessToken: 'mem-tok' }));
    memberTab2.ws.send(JSON.stringify({ type: 'CLUB_CHAT_JOIN', accessToken: 'mem-tok' }));
    teammateConn.ws.send(JSON.stringify({ type: 'CLUB_CHAT_JOIN', accessToken: 'tea-tok' }));

    await vi.waitFor(() => {
      expect(
        memberTab1.messages.some((m) => m.type === 'CLUB_CHAT_HISTORY' && m.clubId === CLUB_ID)
      ).toBe(true);
      expect(
        memberTab2.messages.some((m) => m.type === 'CLUB_CHAT_HISTORY' && m.clubId === CLUB_ID)
      ).toBe(true);
      expect(
        teammateConn.messages.some((m) => m.type === 'CLUB_CHAT_HISTORY' && m.clubId === CLUB_ID)
      ).toBe(true);
    });

    // Remove member out-of-band (simulating direct DB deletion or another server instance)
    members.delete('member-1');

    // Captain syncs club chat roster on join, pruning stale bindings for out-of-band removed members
    captainConn.ws.send(JSON.stringify({ type: 'CLUB_CHAT_JOIN', accessToken: 'cap-tok' }));
    await vi.waitFor(() => {
      expect(
        captainConn.messages.some((m) => m.type === 'CLUB_CHAT_HISTORY' && m.clubId === CLUB_ID)
      ).toBe(true);
    });

    captainConn.ws.send(
      JSON.stringify({
        type: 'CLUB_CHAT_SEND',
        accessToken: 'cap-tok',
        text: 'OUT_OF_BAND_SECRET'
      })
    );

    await vi.waitFor(() => {
      expect(
        captainConn.messages.some(
          (m) => m.type === 'CLUB_CHAT_MSG' && m.message?.content === 'OUT_OF_BAND_SECRET'
        )
      ).toBe(true);
      expect(
        teammateConn.messages.some(
          (m) => m.type === 'CLUB_CHAT_MSG' && m.message?.content === 'OUT_OF_BAND_SECRET'
        )
      ).toBe(true);
    });
    await new Promise((r) => setTimeout(r, 80));

    expect(
      memberTab1.messages.some(
        (m) => m.type === 'CLUB_CHAT_MSG' && m.message?.content === 'OUT_OF_BAND_SECRET'
      )
    ).toBe(false);
    expect(
      memberTab2.messages.some(
        (m) => m.type === 'CLUB_CHAT_MSG' && m.message?.content === 'OUT_OF_BAND_SECRET'
      )
    ).toBe(false);

    // Stale bindings for both tabs were already pruned during broadcast
    expect(srv.signaling.evictClubChatMember('member-1')).toBe(0);
  });

  it('clears previous club binding when CLUB_CHAT_JOIN sees no active club', async () => {
    const srv = await startClubChatTestServer();
    cleanups.push(srv.close);

    const { CLUB_ID, members } = mockClubAuth([
      { userId: 'member-1', username: 'MemberOne', role: 'member' }
    ]);

    const memberConn = await connectWsClient(srv.port);
    cleanups.push(() => {
      try {
        memberConn.ws.terminate();
      } catch {}
    });

    memberConn.ws.send(JSON.stringify({ type: 'CLUB_CHAT_JOIN', accessToken: 'tok-member-12345' }));
    await vi.waitFor(() => {
      expect(
        memberConn.messages.some((m) => m.type === 'CLUB_CHAT_HISTORY' && m.clubId === CLUB_ID)
      ).toBe(true);
    });

    members.delete('member-1');
    memberConn.ws.send(JSON.stringify({ type: 'CLUB_CHAT_JOIN', accessToken: 'tok-member-12345' }));
    await new Promise((r) => setTimeout(r, 60));

    expect(srv.signaling.evictClubChatMember('member-1')).toBe(0);
  });
});
