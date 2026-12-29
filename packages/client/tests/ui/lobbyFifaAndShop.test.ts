import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { compile } from 'svelte/compiler';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SHOP_BALL_SKINS } from '../../src/renderer/ballDesigns.js';
import {
  ALL_COSMETIC_CATALOG,
  BALL_SHOP_CATALOG,
  EXPLOSION_CATALOG,
  FRAME_CATALOG,
  MAGNUS_CATALOG,
  TAG_CATALOG,
  TURBO_CATALOG
} from '../../src/ui/config/cosmeticsCatalog.js';
import { AVATAR_PRESETS } from '../../src/ui/config/avatarPresets.js';
import { chatStore } from '../../src/ui/state/ChatStore.svelte.js';
import { gameUI, VALID_BALL_TEXTURE_SKINS } from '../../src/ui/state/gameUI.svelte.js';
import { userProfile } from '../../src/ui/state/userProfile.svelte.js';

function readClientFile(rel: string): string {
  return readFileSync(resolve(process.cwd(), 'src', rel), 'utf8');
}

function createFakeValidJwt(sub: string): string {
  const header = Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'JWT' })).toString('base64url');
  const payload = Buffer.from(
    JSON.stringify({ sub, exp: Math.floor(Date.now() / 1000) + 3600 })
  ).toString('base64url');
  return `${header}.${payload}.sig`;
}

describe('Phase 2 FIFA Lobby Tabs, Reactive Shop & Clubs Integration', () => {
  const originalFetch = globalThis.fetch;

  beforeEach(() => {
    chatStore.resetForTests();
    gameUI.currentScreen = 'LOBBY';
    gameUI.activeLobbyTab = 'play';
    gameUI.settings.ballSkin = 'classic';

    userProfile.id = 'buyer-01';
    userProfile.username = 'ShopTester';
    userProfile.isGuest = false;
    userProfile.isAuthenticated = true;
    userProfile.isVerified = true;
    userProfile.level = 10;
    userProfile.prestige = 0;
    userProfile.coins = 1000;
    userProfile.inventoryIds = [];
    userProfile.jwt = createFakeValidJwt('buyer-01');
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
    vi.restoreAllMocks();
  });

  it('preserves active chat history and region state when switching across all 6 Lobby tabs', () => {
    chatStore.setGlobalRegion('canal_3');
    chatStore.receiveGlobalMessage({
      id: 'eu-msg-1',
      region: 'canal_3',
      senderId: 'u-eu',
      senderUsername: 'EuroKeeper',
      senderLevel: 12,
      senderPrestige: 0,
      senderRole: 'jugador',
      senderAvatarUrl: null,
      senderAvatarPresetId: 'preset_cyber_03',
      senderFrameId: 'frame_default',
      senderTagId: null,
      content: 'Sala abierta en Canal 3',
      createdAt: 1000
    });

    const tabs = ['training', 'replays', 'shop', 'missions', 'ranking', 'club', 'campaign', 'play'] as const;
    for (const tab of tabs) {
      gameUI.activeLobbyTab = tab;
      expect(chatStore.globalRegion).toBe('canal_3');
      expect(chatStore.currentGlobalMessages).toHaveLength(1);
    }
  });

  it('covers all cosmetic Shop categories and preserves all 12 free balls + 4 Shop balls', () => {
    expect(AVATAR_PRESETS.length).toBeGreaterThanOrEqual(8);
    expect(FRAME_CATALOG.some((f) => f.unlockSource === 'shop')).toBe(true);
    expect(TAG_CATALOG.some((t) => t.unlockSource === 'shop')).toBe(true);
    expect(TURBO_CATALOG).toHaveLength(6);
    expect(MAGNUS_CATALOG).toHaveLength(6);
    expect(EXPLOSION_CATALOG).toHaveLength(6);
    expect(BALL_SHOP_CATALOG).toHaveLength(17);
    expect(BALL_SHOP_CATALOG.filter((b) => b.unlockSource === 'free')).toHaveLength(13);
    expect(BALL_SHOP_CATALOG.filter((b) => b.unlockSource === 'shop')).toHaveLength(4);
    expect(BALL_SHOP_CATALOG.some((b) => b.id === 'ball_solid')).toBe(true);
    expect(BALL_SHOP_CATALOG.find((b) => b.id === 'ball_champions')?.name).toBe('Champions Starball');

    // 12 free balls + 4 Shop balls = 16 valid texture skins total
    expect(SHOP_BALL_SKINS).toHaveLength(4);
    expect(VALID_BALL_TEXTURE_SKINS.length).toBe(16);
    for (const skin of SHOP_BALL_SKINS) {
      expect(BALL_SHOP_CATALOG.some((b) => b.id === `ball_${skin}`)).toBe(true);
    }
    expect(ALL_COSMETIC_CATALOG.length).toBeGreaterThanOrEqual(30);
  });

  it('executes reactive purchaseCosmetic and equipCosmetic flow for VFX and Shop balls', async () => {
    globalThis.fetch = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes('/api/shop/purchase') || url.includes('purchase_cosmetic')) {
        return new Response(
          JSON.stringify({ success: true, cosmetic_id: 'ball_plasma_orb', coins: 740 }),
          { status: 200, headers: { 'content-type': 'application/json' } }
        );
      }
      if (url.includes('equip_cosmetic')) {
        return new Response(JSON.stringify({ success: true }), {
          status: 200,
          headers: { 'content-type': 'application/json' }
        });
      }
      return new Response(JSON.stringify({ success: true }), {
        status: 200,
        headers: { 'content-type': 'application/json' }
      });
    }) as unknown as typeof fetch;

    expect(userProfile.unlockedCosmeticSet.has('ball_plasma_orb')).toBe(false);
    const buyRes = await userProfile.purchaseCosmetic('ball_plasma_orb');
    expect(buyRes.ok).toBe(true);
    expect(userProfile.coins).toBe(740);
    expect(userProfile.unlockedCosmeticSet.has('ball_plasma_orb')).toBe(true);

    const equipRes = await userProfile.equipCosmetic('ball_plasma_orb');
    expect(equipRes.ok).toBe(true);
    expect(userProfile.equippedBallId).toBe('plasma_orb');
    expect(gameUI.settings.ballSkin).toBe('plasma_orb');
  });

  it('compiles ShopView, ClubView, SocialDrawer, Lobby, and TeamSelectModal with zero blur and zero unused selectors', () => {
    for (const rel of [
      'ui/components/ShopView.svelte',
      'ui/components/ClubView.svelte',
      'ui/components/SocialDrawer.svelte',
      'ui/components/InboxDrawer.svelte',
      'ui/components/LobbyTopBar.svelte',
      'ui/components/LobbyBottomDock.svelte',
      'ui/modals/InventoryModal.svelte',
      'ui/screens/Lobby.svelte',
      'ui/modals/TeamSelectModal.svelte'
    ]) {
      const src = readClientFile(rel);
      expect(src).not.toContain('backdrop-filter: blur');
      const compiled = compile(src, { filename: rel, generate: 'client' });
      expect(compiled.warnings.filter((w) => w.code === 'css_unused_selector')).toEqual([]);
    }

    const teamSelectSrc = readClientFile('ui/modals/TeamSelectModal.svelte');
    expect(teamSelectSrc).toContain('kit-source-toggle');
    expect(teamSelectSrc).toContain('selectTeamKitSource');
    const clubViewSrc = readClientFile('ui/components/ClubView.svelte');
    expect(clubViewSrc).toContain('<KitEditor');
  }, 15_000);
});
