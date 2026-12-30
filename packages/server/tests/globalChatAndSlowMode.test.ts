import { describe, expect, it } from 'vitest';
import {
  GLOBAL_CHAT_LFG_COOLDOWN_MS,
  GLOBAL_CHAT_LFG_PRESETS,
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

  it('allows verified Level 1-2 players to publish allowlisted LFG presets under a 10s cooldown while blocking free-text, guests, and muted accounts', () => {
    const svc = new GlobalChatService();
    const lvl1Sender = {
      ...verifiedSender,
      userId: 'user-lvl1',
      username: 'Sora_GG',
      level: 1,
      prestige: 0
    };
    const lvl2Sender = {
      ...verifiedSender,
      userId: 'user-lvl2',
      username: 'Novato2',
      level: 2,
      prestige: 0
    };

    expect(GLOBAL_CHAT_LFG_PRESETS.length).toBeGreaterThanOrEqual(3);
    expect(GLOBAL_CHAT_LFG_COOLDOWN_MS).toBe(10_000);

    // Level 1 publishes allowlisted preset by presetKey (even with tampered raw text, canonical text is used)
    const okLfg = svc.validateAndPublish(lvl1Sender, 'canal_1', 'texto manipulado', 50_000, {
      presetKey: 'busco_2v2_casual'
    });
    expect(okLfg.ok).toBe(true);
    if (okLfg.ok) {
      expect(okLfg.message.content).toBe('Busco 2v2 Casual');
      expect(okLfg.message.region).toBe('canal_1');
    }

    // 10-second cooldown applies to Level 1-2 LFG presets
    const tooFast = svc.validateAndPublish(lvl1Sender, 'canal_1', 'Sala abierta', 55_000, {
      presetKey: 'sala_abierta'
    });
    expect(tooFast.ok).toBe(false);
    if (!tooFast.ok) {
      expect(tooFast.code).toBe('SLOW_MODE');
      expect(tooFast.retryAfterMs).toBe(5_000);
    }

    // After 10s cooldown, Level 1 can publish again (including the same LFG chip)
    const okAgain = svc.validateAndPublish(lvl1Sender, 'canal_3', 'Busco 2v2 Casual', 60_500, {
      presetKey: 'busco_2v2_casual'
    });
    expect(okAgain.ok).toBe(true);

    // Level 2 arbitrary free-text and invalid presetKey still return LEVEL_REQUIRED
    const freeText = svc.validateAndPublish(lvl2Sender, 'canal_2', 'Hola a todos!', 70_000);
    expect(freeText.ok).toBe(false);
    if (!freeText.ok) expect(freeText.code).toBe('LEVEL_REQUIRED');

    const badPreset = svc.validateAndPublish(lvl2Sender, 'canal_2', 'Busco 2v2 Casual', 70_000, {
      presetKey: 'not_a_real_preset'
    });
    expect(badPreset.ok).toBe(false);
    if (!badPreset.ok) expect(badPreset.code).toBe('LEVEL_REQUIRED');

    // Guest remains blocked even with a valid LFG presetKey
    const guestLfg = svc.validateAndPublish(
      { userId: null, username: 'inv_Guest', isGuest: true, isVerified: false, level: 1 },
      'canal_1',
      'Busco 2v2 Casual',
      70_000,
      { presetKey: 'busco_2v2_casual' }
    );
    expect(guestLfg.ok).toBe(false);
    if (!guestLfg.ok) expect(guestLfg.code).toBe('GUEST_READ_ONLY');

    // Muted Level 2 player is blocked from publishing LFG presets
    svc.muteUser('superadmin', lvl2Sender.userId, 600_000, 'spam', 70_000);
    const mutedLfg = svc.validateAndPublish(lvl2Sender, 'canal_2', 'Busco 3v3 Ranked', 71_000, {
      presetKey: 'busco_3v3_ranked'
    });
    expect(mutedLfg.ok).toBe(false);
    if (!mutedLfg.ok) expect(mutedLfg.code).toBe('MUTED');
  });
});
