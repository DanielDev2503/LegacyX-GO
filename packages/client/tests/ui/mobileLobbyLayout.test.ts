import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { compile } from 'svelte/compiler';
import { describe, expect, it } from 'vitest';
import { COMPACT_LOBBY_MEDIA_QUERY, LOBBY_TABS } from '../../src/ui/state/gameUI.svelte.js';

function readClientFile(rel: string): string {
  return readFileSync(resolve(process.cwd(), 'src', rel), 'utf8');
}

describe('Mobile Landscape Lobby Redesign (Zero-Scroll Shell & Svelte 5 Compliance)', () => {
  it('defines canonical 6 Lobby tabs and unified compact media query', () => {
    expect(LOBBY_TABS).toHaveLength(6);
    expect(LOBBY_TABS.map((t) => t.id)).toEqual(['play', 'solo', 'club', 'shop', 'ranking', 'replays']);
    expect(COMPACT_LOBBY_MEDIA_QUERY).toContain('960px');
    expect(COMPACT_LOBBY_MEDIA_QUERY).toContain('540px');
  });

  it('compiles all redesigned Lobby & Drawer Svelte 5 components with zero warnings and zero backdrop-filter blur', () => {
    const files = [
      'ui/components/LobbyMobileRail.svelte',
      'ui/components/LobbyTopBar.svelte',
      'ui/screens/Lobby.svelte',
      'ui/components/LobbyDailyMissionsTile.svelte',
      'ui/components/LobbySoloModesView.svelte',
      'ui/components/ShopView.svelte',
      'ui/components/ClubView.svelte',
      'ui/components/LobbyRankingView.svelte',
      'ui/components/LobbyReplaysView.svelte',
      'ui/components/SocialDrawer.svelte',
      'ui/components/UnifiedChat.svelte'
    ];

    for (const rel of files) {
      const src = readClientFile(rel);
      expect(src, `${rel} must not use backdrop-filter: blur`).not.toContain('backdrop-filter: blur');
      const compiled = compile(src, {
        filename: rel,
        generate: 'client'
      });
      expect(compiled.warnings, `${rel} compiler warnings`).toEqual([]);
    }
  });

  it('keeps data-testid="btn-open-tutorial", safe-area box-sizing, and non-blocking scroll contracts', () => {
    const indexHtml = readFileSync(resolve(process.cwd(), 'index.html'), 'utf8');
    expect(indexHtml).not.toMatch(/html,\s*body\s*\{[^}]*touch-action:\s*none/s);

    const topBarSrc = readClientFile('ui/components/LobbyTopBar.svelte');
    expect(topBarSrc).toContain('data-testid="btn-open-tutorial"');
    expect(topBarSrc).toContain('flex-wrap: nowrap');

    const lobbySrc = readClientFile('ui/screens/Lobby.svelte');
    expect(lobbySrc).toContain('<LobbyMobileRail />');
    expect(lobbySrc).toContain('room-disconnect-modal');
    expect(lobbySrc).toContain('.lobby-hub-shell.chat-collapsed');
    expect(lobbySrc).toContain('box-sizing: border-box');
    expect(lobbySrc).toContain('touch-action: pan-y');

    const shopSrc = readClientFile('ui/components/ShopView.svelte');
    expect(shopSrc).not.toContain('@media (max-width: 900px)');
    expect(shopSrc).toContain('repeat(2, minmax(0, 1fr))');
    expect(shopSrc).toContain('aspect-ratio: 280 / 180');

    const clubSrc = readClientFile('ui/components/ClubView.svelte');
    expect(clubSrc).not.toContain('@media (max-width: 900px)');
    expect(clubSrc).toContain('club-roster-card');

    const socialSrc = readClientFile('ui/components/SocialDrawer.svelte');
    expect(socialSrc).toContain('box-sizing: border-box');
    expect(socialSrc).toContain('touch-action: pan-y');
  });
});
