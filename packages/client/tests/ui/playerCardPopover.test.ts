import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { compile } from 'svelte/compiler';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  PLAYER_CARD_CACHE_TTL_MS,
  computePopoverPosition,
  playerCardStore
} from '../../src/ui/state/playerCardStore.svelte.js';
import { presenceStore } from '../../src/ui/state/PresenceStore.svelte.js';
import { userProfile } from '../../src/ui/state/userProfile.svelte.js';

function readClientFile(rel: string): string {
  return readFileSync(resolve(process.cwd(), 'src', rel), 'utf8');
}

describe('Phase 1 PlayerCardPopover Store & Integration Contracts', () => {
  const originalFetch = globalThis.fetch;

  beforeEach(() => {
    playerCardStore.close();
    playerCardStore.clearCache();
    playerCardStore.mutedKeys = new Set();
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
    vi.restoreAllMocks();
  });

  it('clamps popover coordinates inside the viewport and respects reserved right chat width', () => {
    const p1 = computePopoverPosition(1250, 700, 328, 430, 1280, 720, 340);
    expect(p1.left + 328).toBeLessThanOrEqual(1280 - 340 - 12);
    expect(p1.top + 430).toBeLessThanOrEqual(720 - 12);
    expect(p1.left).toBeGreaterThanOrEqual(12);
    expect(p1.top).toBeGreaterThanOrEqual(12);
  });

  it('treats inv_* guests cleanly without issuing remote card fetches', async () => {
    const spyFetch = vi.fn();
    globalThis.fetch = spyFetch as unknown as typeof fetch;

    await playerCardStore.open(
      { accountId: null, playerId: 9, nickname: 'inv_TestGuest', isGuest: true },
      { x: 200, y: 180 }
    );

    expect(playerCardStore.visible).toBe(true);
    expect(playerCardStore.cardData).toBeNull();
    expect(spyFetch).not.toHaveBeenCalled();
  });

  it('caches loaded cards for 60 seconds and invalidates after TTL', async () => {
    let fetchCount = 0;
    globalThis.fetch = vi.fn(async () => {
      fetchCount++;
      return new Response(
        JSON.stringify({
          card: {
            id: 'acc-123',
            username: 'StrikerPro',
            displayName: 'StrikerPro',
            role: 'jugador',
            isVerified: true,
            avatarUrl: null,
            avatarPresetId: 'preset_cyber_02',
            xp: 450,
            level: 4,
            prestige: 0,
            equippedFrameId: 'frame_cyan_grid',
            equippedTagId: 'tag_novato',
            allowDmFrom: 'friends',
            club: null,
            elo: 1120,
            matchesPlayed: 15,
            wins: 10,
            losses: 4,
            draws: 1,
            goals: 21,
            assists: 9,
            saves: 3,
            mvpCount: 4,
            achievements: []
          }
        }),
        { status: 200, headers: { 'content-type': 'application/json' } }
      );
    }) as unknown as typeof fetch;

    await playerCardStore.open(
      { accountId: 'acc-123', nickname: 'StrikerPro', isGuest: false },
      { x: 100, y: 120 },
      1_000
    );
    expect(fetchCount).toBe(1);
    expect(playerCardStore.cardData?.elo).toBe(1120);

    // Within 60s -> uses cache (no additional fetch)
    expect(
      playerCardStore.getCachedCard('acc-123', 1_000 + PLAYER_CARD_CACHE_TTL_MS - 500)?.username
    ).toBe('StrikerPro');
    await playerCardStore.open(
      { accountId: 'acc-123', nickname: 'StrikerPro', isGuest: false },
      { x: 120, y: 140 },
      1_000 + PLAYER_CARD_CACHE_TTL_MS - 500
    );
    expect(fetchCount).toBe(1);

    // After 60s -> expires cache
    expect(
      playerCardStore.getCachedCard('acc-123', 1_000 + PLAYER_CARD_CACHE_TTL_MS + 1000)
    ).toBeNull();
  });

  it('toggles local mute keys cleanly by accountId and nickname', () => {
    expect(playerCardStore.isMuted('u1', 'Alpha')).toBe(false);
    expect(playerCardStore.toggleMute('u1', 'Alpha')).toBe(true);
    expect(playerCardStore.isMuted('u1', 'Alpha')).toBe(true);
    expect(playerCardStore.isMuted(null, 'alpha')).toBe(true);
    expect(playerCardStore.toggleMute('u1', 'Alpha')).toBe(false);
    expect(playerCardStore.isMuted('u1', 'Alpha')).toBe(false);
  });

  it('verifies !wasDragged click wiring, drag-close, Esc/match-start close, and admin section in Svelte files', () => {
    const teamSelectSrc = readClientFile('ui/modals/TeamSelectModal.svelte');
    expect(teamSelectSrc).toContain('if (wasDragged || Date.now() - dragStartTime < 200) return;');
    expect(teamSelectSrc).toContain('playerCardStore.openFromRosterPlayer');
    expect(teamSelectSrc).toContain('playerCardStore.close()');

    const popoverSrc = readClientFile('ui/components/PlayerCardPopover.svelte');
    expect(popoverSrc).toContain('ADMINISTRACIÓN DE SALA');
    expect(popoverSrc).toContain('Personalizar perfil');
    expect(popoverSrc).toContain("e.key === 'Escape'");
    expect(popoverSrc).toContain('gameUI.matchPhase !== 0 && playerCardStore.visible');
    expect(popoverSrc).not.toContain('backdrop-filter: blur');

    const appSrc = readClientFile('ui/PlayShell.svelte');
    expect(appSrc).toContain('<PlayerCardPopover />');
    expect(appSrc).toContain('<ProfileEditorModal />');
  });

  it('supports Phase 2 social actions (Add Friend, DM, Club Invite, Block) and club/presence chips cleanly', async () => {
    userProfile.id = 'me-1';
    presenceStore.friends = [];
    presenceStore.incomingRequests = [];
    presenceStore.outgoingRequests = [];
    presenceStore.blockedUsers = [];

    expect(presenceStore.getRelationshipStatus('me-1')).toBe('self');
    expect(presenceStore.getRelationshipStatus('target-1')).toBe('none');
    presenceStore.outgoingRequests = [
      { friendshipId: 'fr-1', userId: 'target-1', username: 'RivalOne' }
    ];
    expect(presenceStore.getRelationshipStatus('target-1')).toBe('outgoing');
    presenceStore.friends = [
      {
        friendshipId: 'fr-1',
        userId: 'target-1',
        username: 'RivalOne',
        avatarUrl: null,
        avatarPresetId: 'preset_cyber_01',
        equippedFrameId: 'frame_default',
        equippedTagId: null,
        level: 6,
        prestige: 0
      }
    ];
    expect(presenceStore.getRelationshipStatus('target-1')).toBe('friends');
    presenceStore.blockedUsers = [{ userId: 'target-1', username: 'RivalOne' }];
    expect(presenceStore.getRelationshipStatus('target-1')).toBe('blocked');

    const popoverSrc = readClientFile('ui/components/PlayerCardPopover.svelte');
    expect(popoverSrc).toContain('Añadir amigo');
    expect(popoverSrc).toContain('Aceptar solicitud');
    expect(popoverSrc).toContain('Escribir');
    expect(popoverSrc).toContain('Invitar al Club');
    expect(popoverSrc).toContain('Bloquear');
    expect(popoverSrc).toContain('Desbloquear');
    expect(popoverSrc).toContain('presenceStore.getPresence');
    const compiled = compile(popoverSrc, {
      filename: 'PlayerCardPopover.svelte',
      generate: 'client'
    });
    expect(compiled.warnings.filter((w) => w.code === 'css_unused_selector')).toEqual([]);
  });
});
