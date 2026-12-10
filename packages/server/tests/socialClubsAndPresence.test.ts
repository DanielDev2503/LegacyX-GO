import { describe, expect, it } from 'vitest';
import {
  CLUB_CHAT_HISTORY_LIMIT,
  PresenceAndSocialService
} from '../src/social/PresenceAndSocialService.js';

describe('Phase 2 Server PresenceAndSocialService (Presence, Club Chat & DM Policies)', () => {
  it('tracks online presences across lobby, open rooms, and training, removing on disconnect', () => {
    const svc = new PresenceAndSocialService();

    svc.updatePresence(
      { userId: 'u1', username: 'Capitan1', status: 'lobby' },
      1000
    );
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

    const tooLong = svc.publishClubMessage('club-1', { userId: 'u1', username: 'A' }, 'x'.repeat(401));
    expect(tooLong.ok).toBe(false);

    for (let i = 1; i <= 165; i++) {
      const res = svc.publishClubMessage('club-1', { userId: 'u1', username: 'A' }, `msg-${i}`, 1000 + i);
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
