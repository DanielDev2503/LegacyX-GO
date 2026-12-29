import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { compile } from 'svelte/compiler';
import { describe, expect, it } from 'vitest';

const clientSrc = resolve(import.meta.dirname, '../../src');

const ZERO_WARNING_COMPONENTS = [
  'ui/screens/Lobby.svelte',
  'ui/screens/RoomCreator.svelte',
  'ui/modals/SettingsModal.svelte',
  'ui/modals/InventoryModal.svelte',
  'ui/modals/ReplayViewerModal.svelte',
  'ui/modals/TeamSelectModal.svelte',
  'ui/modals/TutorialModal.svelte',
  'ui/hud/InGameHUD.svelte',
  'ui/hud/ChatBox.svelte',
  'ui/components/ClubView.svelte',
  'ui/components/InboxDrawer.svelte',
  'ui/components/LobbyBottomDock.svelte',
  'ui/components/LobbyDailyMissionsTile.svelte',
  'ui/components/LobbyIcons.svelte',
  'ui/components/LobbyMissionsView.svelte',
  'ui/components/LobbyRankingView.svelte',
  'ui/components/LobbyReplaysView.svelte',
  'ui/components/LobbySoloModesView.svelte',
  'ui/components/LobbyTopBar.svelte',
  'ui/components/LobbyTrainingView.svelte',
  'ui/components/ShopView.svelte',
  'ui/components/SocialDrawer.svelte',
  'ui/components/TutorialPlayableStage.svelte',
  'ui/components/UnifiedChat.svelte'
] as const;

const CLIENT_COMPILE_COMPONENTS = [
  'ui/screens/Gatekeeper.svelte',
  'ui/hud/MobileControlsOverlay.svelte',
  'ui/components/PlayerCardPopover.svelte'
] as const;

describe('Deduplicated Svelte 5 Compiler Smoke Suite', () => {
  it('compiles all core Svelte 5 UI components once with zero warnings', () => {
    for (const rel of ZERO_WARNING_COMPONENTS) {
      const code = readFileSync(resolve(clientSrc, rel), 'utf8');
      const compiled = compile(code, {
        filename: rel,
        generate: 'client',
        runes: true
      });
      expect(compiled.js.code.length, `${rel} compiled output`).toBeGreaterThan(100);
      expect(compiled.warnings, `${rel} compiler warnings`).toEqual([]);
    }
  }, 30000);

  it('compiles Gatekeeper, MobileControlsOverlay, and PlayerCardPopover cleanly in Svelte 5 without unused CSS selectors', () => {
    for (const rel of CLIENT_COMPILE_COMPONENTS) {
      const code = readFileSync(resolve(clientSrc, rel), 'utf8');
      const compiled = compile(code, {
        filename: rel,
        generate: 'client'
      });
      expect(compiled.js.code.length, `${rel} compiled output`).toBeGreaterThan(100);
      expect(
        compiled.warnings.filter((w) => w.code === 'css_unused_selector'),
        `${rel} unused CSS selectors`
      ).toEqual([]);
    }
  }, 15000);
});
