import { describe, expect, it } from 'vitest';
import {
  GLOBAL_CHAT_SLOW_MODE_MS,
  GlobalChatService,
  mapCountryToRegion,
  normalizeGlobalChatRegion
} from '../src/chat/GlobalChatService.js';

describe('Phase 1 GlobalChatService Region Partitioning, Slow Mode & Moderation', () => {
  const verifiedSender = {
    userId: 'user-1',
    username: 'Carlos99',
    role: 'jugador' as const,
    isGuest: false,
    isVerified: true,
    level: 5,
    prestige: 0
  };

  it('normalizes legacy LATAM/NA/EU and channel 1/2/3 ids into canal_1, canal_2, canal_3 cleanly', () => {
    expect(mapCountryToRegion('CO')).toBe('canal_1');
    expect(normalizeGlobalChatRegion('LATAM')).toBe('canal_1');
    expect(normalizeGlobalChatRegion('NA')).toBe('canal_2');
    expect(normalizeGlobalChatRegion('eu')).toBe('canal_3');
    expect(normalizeGlobalChatRegion('canal_2')).toBe('canal_2');
    expect(normalizeGlobalChatRegion('3')).toBe('canal_3');
    expect(normalizeGlobalChatRegion('unknown')).toBe('canal_1');
  });

  it('blocks inv_* guests and level < 3 accounts from writing', () => {
    const svc = new GlobalChatService();

    const guestRes = svc.validateAndPublish(
      { userId: null, username: 'inv_Pepe', isGuest: true, isVerified: false, level: 10 },
      'LATAM',
      'Hola',
      10_000
    );
    expect(guestRes.ok).toBe(false);
    if (!guestRes.ok) expect(guestRes.code).toBe('GUEST_READ_ONLY');

    const lowLvRes = svc.validateAndPublish(
      { ...verifiedSender, level: 2, prestige: 0 },
      'LATAM',
      'Hola',
      10_000
    );
    expect(lowLvRes.ok).toBe(false);
    if (!lowLvRes.ok) expect(lowLvRes.code).toBe('LEVEL_REQUIRED');
  });

  it('enforces 4s slow mode, duplicate spam filter, and separates region history', () => {
    const svc = new GlobalChatService();

    const first = svc.validateAndPublish(verifiedSender, 'LATAM', 'Primer mensaje', 10_000);
    expect(first.ok).toBe(true);

    const tooFast = svc.validateAndPublish(
      verifiedSender,
      'LATAM',
      'Segundo muy rapido',
      10_000 + GLOBAL_CHAT_SLOW_MODE_MS - 500
    );
    expect(tooFast.ok).toBe(false);
    if (!tooFast.ok) expect(tooFast.code).toBe('SLOW_MODE');

    const dup = svc.validateAndPublish(
      verifiedSender,
      'LATAM',
      'Primer mensaje',
      10_000 + GLOBAL_CHAT_SLOW_MODE_MS + 100
    );
    expect(dup.ok).toBe(false);
    if (!dup.ok) expect(dup.code).toBe('SPAM_DUPLICATE');

    const okAfterWait = svc.validateAndPublish(
      verifiedSender,
      'canal_2',
      'Mensaje en Canal 2',
      10_000 + GLOBAL_CHAT_SLOW_MODE_MS + 500
    );
    expect(okAfterWait.ok).toBe(true);
    expect(svc.getHistory('canal_1')).toHaveLength(1);
    expect(svc.getHistory('canal_2')).toHaveLength(1);
    expect(svc.getHistory('canal_3')).toHaveLength(0);
  });

  it('restricts global mute to superadmin/representante and rejects muted sender messages', () => {
    const svc = new GlobalChatService();

    const denied = svc.muteUser('jugador', 'user-1', 600_000, 'spam', 10_000);
    expect(denied.ok).toBe(false);

    const allowed = svc.muteUser('superadmin', 'user-1', 600_000, 'spam', 10_000);
    expect(allowed.ok).toBe(true);

    const blockedMsg = svc.validateAndPublish(verifiedSender, 'LATAM', 'Puedo hablar?', 12_000);
    expect(blockedMsg.ok).toBe(false);
    if (!blockedMsg.ok) expect(blockedMsg.code).toBe('MUTED');
  });

  it('allows superadmin/representante accounts to write regardless of level and deduplicates seeded DB history', () => {
    const svc = new GlobalChatService();

    const adminRes = svc.validateAndPublish(
      {
        userId: 'staff-1',
        username: 'Yami',
        role: 'superadmin',
        isGuest: false,
        isVerified: true,
        level: 1,
        prestige: 0
      },
      'LATAM',
      'Bienvenidos a LegacyX-GO',
      20_000
    );
    expect(adminRes.ok).toBe(true);

    svc.seedHistory('canal_1', [
      {
        id: 'db-old-1',
        region: 'canal_1',
        senderId: 'user-2',
        senderUsername: 'OldMsg',
        senderLevel: 4,
        senderPrestige: 0,
        senderRole: 'jugador',
        senderAvatarUrl: null,
        senderAvatarPresetId: 'preset_cyber_01',
        senderFrameId: 'frame_default',
        senderTagId: null,
        content: 'Mensaje persistido',
        createdAt: 5_000
      }
    ]);
    // Duplicate seed is ignored and sorted oldest -> newest
    svc.seedHistory('canal_1', [
      {
        id: 'db-old-1',
        region: 'canal_1',
        senderId: 'user-2',
        senderUsername: 'OldMsg',
        senderLevel: 4,
        senderPrestige: 0,
        senderRole: 'jugador',
        senderAvatarUrl: null,
        senderAvatarPresetId: 'preset_cyber_01',
        senderFrameId: 'frame_default',
        senderTagId: null,
        content: 'Mensaje persistido',
        createdAt: 5_000
      }
    ]);

    const hist = svc.getHistory('canal_1');
    expect(hist).toHaveLength(2);
    expect(hist[0]!.id).toBe('db-old-1');
    expect(hist[1]!.senderUsername).toBe('Yami');
  });
});
