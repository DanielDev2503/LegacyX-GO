// @vitest-environment happy-dom
import { fireEvent, render, within } from '@testing-library/svelte';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { DEFAULT_SETTINGS, gameUI } from '../../src/ui/state/gameUI.svelte.js';
import { userProfile } from '../../src/ui/state/userProfile.svelte.js';
import { KIT_COLOR_PALETTE, KIT_PATTERN_CATALOG } from '../../src/ui/utils/kitPatterns.js';
import {
  MobileTouchController,
  mobileTouchController,
  EMOTE_AUTH_WARNING_TEXT
} from '../../src/controllers/MobileTouchController.js';
import ColorSwatchGroup from '../../src/ui/components/ColorSwatchGroup.svelte';
import KitEditor from '../../src/ui/components/KitEditor.svelte';
import SettingsModal from '../../src/ui/modals/SettingsModal.svelte';
import MobileControlsOverlay from '../../src/ui/hud/MobileControlsOverlay.svelte';

function makeMemoryStorage() {
  const store = new Map<string, string>();
  return {
    getItem: (key: string) => store.get(key) ?? null,
    setItem: (key: string, value: string) => {
      store.set(key, String(value));
    },
    removeItem: (key: string) => {
      store.delete(key);
    },
    clear: () => {
      store.clear();
    }
  };
}

function collectSvelteFiles(dir: string): string[] {
  const results: string[] = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...collectSvelteFiles(full));
    } else if (entry.isFile() && entry.name.endsWith('.svelte')) {
      results.push(full);
    }
  }
  return results;
}

describe('Accessible Picker Primitives & Keyboard Emote Menu', () => {
  beforeEach(() => {
    vi.stubGlobal('localStorage', makeMemoryStorage());
    userProfile.isAuthenticated = true;
    userProfile.isGuest = false;
    userProfile.username = 'A11yTester';
    gameUI.resetRoomSession();
    gameUI.isTutorialMode = false;
    gameUI.isHudEditorOpen = false;
    gameUI.localPlayerId = 1;
    gameUI.onChatSent = null;
    gameUI.saveSettings({
      ...DEFAULT_SETTINGS,
      localKit: { ...DEFAULT_SETTINGS.localKit },
      visitorKit: { ...DEFAULT_SETTINGS.visitorKit },
      emoteTriggers: [...DEFAULT_SETTINGS.emoteTriggers]
    });
    mobileTouchController.closeEmoteMenu();
  });

  afterEach(() => {
    mobileTouchController.closeEmoteMenu();
    gameUI.onChatSent = null;
    vi.unstubAllGlobals();
  });

  describe('1. ColorSwatchGroup primitive', () => {
    it('renders role="listbox" with role="option", aria-selected, aria-label, single roving tab stop, and Arrow/Home/End navigation', async () => {
      const onSelect = vi.fn();
      const { getByRole } = render(ColorSwatchGroup, {
        props: {
          options: KIT_COLOR_PALETTE,
          value: '#e74c3c',
          ariaLabel: 'Paleta de prueba',
          onSelect
        }
      });

      const listbox = getByRole('listbox', { name: 'Paleta de prueba' });
      const options = within(listbox).getAllByRole('option');
      expect(options).toHaveLength(KIT_COLOR_PALETTE.length);

      const selectedIdx = KIT_COLOR_PALETTE.findIndex((c) => c.hex === '#e74c3c');
      expect(selectedIdx).toBeGreaterThan(0);

      // Single roving tabindex stop across 28 swatches
      const tabbable = options.filter((el) => el.getAttribute('tabindex') === '0');
      expect(tabbable).toHaveLength(1);
      expect(tabbable[0]).toBe(options[selectedIdx]);
      expect(options[selectedIdx].getAttribute('aria-selected')).toBe('true');
      expect(options[0].getAttribute('aria-selected')).toBe('false');
      expect(options[selectedIdx].getAttribute('aria-label')).toBe(
        KIT_COLOR_PALETTE[selectedIdx].name
      );

      // ArrowRight moves focus to next swatch
      options[selectedIdx].focus();
      await fireEvent.keyDown(options[selectedIdx], { key: 'ArrowRight' });
      expect(document.activeElement).toBe(options[selectedIdx + 1]);

      // ArrowLeft moves focus back
      await fireEvent.keyDown(options[selectedIdx + 1], { key: 'ArrowLeft' });
      expect(document.activeElement).toBe(options[selectedIdx]);

      // ArrowDown moves down one row (7 columns)
      await fireEvent.keyDown(options[selectedIdx], { key: 'ArrowDown' });
      expect(document.activeElement).toBe(options[selectedIdx + 7]);

      // ArrowUp moves back up one row
      await fireEvent.keyDown(options[selectedIdx + 7], { key: 'ArrowUp' });
      expect(document.activeElement).toBe(options[selectedIdx]);

      // Home and End jump to first and last swatch
      await fireEvent.keyDown(options[selectedIdx], { key: 'Home' });
      expect(document.activeElement).toBe(options[0]);
      await fireEvent.keyDown(options[0], { key: 'End' });
      expect(document.activeElement).toBe(options[options.length - 1]);

      // Activating swatch invokes onSelect
      await fireEvent.click(options[options.length - 1]);
      expect(onSelect).toHaveBeenCalledWith(KIT_COLOR_PALETTE[KIT_COLOR_PALETTE.length - 1].hex);
    });

    it('falls back to index 0 as the single tab stop when value is not in the palette', () => {
      const { getByRole } = render(ColorSwatchGroup, {
        props: {
          options: KIT_COLOR_PALETTE,
          value: '#123456',
          ariaLabel: 'Paleta personalizada',
          onSelect: vi.fn()
        }
      });

      const options = within(getByRole('listbox')).getAllByRole('option');
      expect(options[0].getAttribute('tabindex')).toBe('0');
      expect(options.filter((el) => el.getAttribute('tabindex') === '0')).toHaveLength(1);
      expect(options.every((el) => el.getAttribute('aria-selected') === 'false')).toBe(true);
    });
  });

  describe('2. KitEditor (editable & ClubView readonly mode)', () => {
    it('exposes listbox/option semantics for colors and group/aria-pressed for patterns, preserving readonly disabled state', async () => {
      const onChange = vi.fn();
      const { getByRole, unmount } = render(KitEditor, {
        props: {
          localKit: { ...DEFAULT_SETTINGS.localKit, primaryColor: '#e74c3c', pattern: 'vertical' },
          visitorKit: { ...DEFAULT_SETTINGS.visitorKit },
          readonly: true,
          onChange
        }
      });

      const listbox = getByRole('listbox', { name: 'Paleta oficial de colores' });
      const swatches = within(listbox).getAllByRole('option');
      expect(swatches).toHaveLength(KIT_COLOR_PALETTE.length);
      expect(swatches.every((btn) => (btn as HTMLButtonElement).disabled)).toBe(true);
      const selectedSwatch = swatches.find((btn) => btn.getAttribute('aria-selected') === 'true');
      expect(selectedSwatch?.getAttribute('aria-label')).toBe('Rojo Legacy');

      const patternGroup = getByRole('group', { name: 'Patrón de camiseta' });
      const patternButtons = within(patternGroup).getAllByRole('button');
      expect(patternButtons).toHaveLength(KIT_PATTERN_CATALOG.length);
      expect(patternButtons.every((btn) => (btn as HTMLButtonElement).disabled)).toBe(true);
      const activePattern = patternButtons.find(
        (btn) => btn.getAttribute('aria-pressed') === 'true'
      );
      expect(activePattern?.getAttribute('aria-label')).toBe('Franjas verticales');

      await fireEvent.click(patternButtons[0]);
      expect(onChange).not.toHaveBeenCalled();
      unmount();

      // Editable mode updates on selection
      const editView = render(KitEditor, {
        props: {
          localKit: { ...DEFAULT_SETTINGS.localKit, primaryColor: '#e74c3c', pattern: 'solid' },
          visitorKit: { ...DEFAULT_SETTINGS.visitorKit },
          readonly: false,
          onChange
        }
      });
      const editPatterns = within(
        editView.getByRole('group', { name: 'Patrón de camiseta' })
      ).getAllByRole('button');
      await fireEvent.click(editPatterns[1]);
      expect(onChange).toHaveBeenCalledTimes(1);
      expect(onChange.mock.calls[0][0].pattern).toBe(KIT_PATTERN_CATALOG[1].id);
    });
  });

  describe('3. SettingsModal Visual & Kits tabs (authenticated)', () => {
    it('exposes aria-pressed on ball mode, ball skins, and scoreboard designs, and role="option" on solid ball colors', async () => {
      gameUI.activeSettingsTab = 'visual';
      const { getByRole } = render(SettingsModal);

      // Ball mode selector
      const modeGroup = getByRole('group', { name: 'Modo de visualización del balón' });
      const textureBtn = within(modeGroup).getByRole('button', { name: 'Diseño' });
      const solidBtn = within(modeGroup).getByRole('button', { name: 'Color sólido' });
      expect(textureBtn.getAttribute('aria-pressed')).toBe('true');
      expect(solidBtn.getAttribute('aria-pressed')).toBe('false');

      // Ball skin grid
      const ballSkinGroup = getByRole('group', { name: 'Personalización del Balón' });
      const ballSkinButtons = within(ballSkinGroup).getAllByRole('button');
      expect(ballSkinButtons.length).toBeGreaterThanOrEqual(11);
      expect(ballSkinButtons.some((b) => b.getAttribute('aria-pressed') === 'true')).toBe(true);
      const retroBtn = within(ballSkinGroup).getByRole('button', { name: /Retro/i });
      await fireEvent.click(retroBtn);
      expect(retroBtn.getAttribute('aria-pressed')).toBe('true');

      // Scoreboard design grid
      const scoreboardGroup = getByRole('group', { name: 'Personalización del Marcador' });
      const sbButtons = within(scoreboardGroup).getAllByRole('button');
      expect(sbButtons.length).toBeGreaterThanOrEqual(7);
      expect(sbButtons[0].getAttribute('aria-pressed')).toBe('true');
      await fireEvent.click(sbButtons[1]);
      expect(sbButtons[1].getAttribute('aria-pressed')).toBe('true');
      expect(sbButtons[0].getAttribute('aria-pressed')).toBe('false');

      // Switch to solid ball color mode -> ColorSwatchGroup listbox
      await fireEvent.click(solidBtn);
      expect(solidBtn.getAttribute('aria-pressed')).toBe('true');
      const ballPalette = getByRole('listbox', { name: 'Paleta de color del balón' });
      const colorOptions = within(ballPalette).getAllByRole('option');
      expect(colorOptions).toHaveLength(KIT_COLOR_PALETTE.length);
      expect(colorOptions.filter((el) => el.getAttribute('tabindex') === '0')).toHaveLength(1);
    });
  });

  describe('4. MobileTouchController.toggleEmoteMenu & MobileControlsOverlay keyboard/touch menu', () => {
    it('toggles emote menu for authenticated accounts and blocks guests with auth warning', () => {
      const ctrl = new MobileTouchController();
      userProfile.isAuthenticated = false;
      userProfile.isGuest = true;
      expect(ctrl.toggleEmoteMenu()).toBe(false);
      expect(ctrl.isEmoteMenuOpen).toBe(false);
      expect(ctrl.emoteAuthWarning).toBe(EMOTE_AUTH_WARNING_TEXT);

      userProfile.isAuthenticated = true;
      userProfile.isGuest = false;
      expect(ctrl.toggleEmoteMenu()).toBe(true);
      expect(ctrl.isEmoteMenuOpen).toBe(true);
      expect(ctrl.toggleEmoteMenu()).toBe(false);
      expect(ctrl.isEmoteMenuOpen).toBe(false);
    });

    it('supports full keyboard navigation, activation, Escape focus return, and deduplicates pointer + synthetic click', async () => {
      const chatSpy = vi.fn();
      gameUI.onChatSent = chatSpy;

      const { getByRole, queryByRole } = render(MobileControlsOverlay);
      const trigger = getByRole('button', { name: 'Emotes' });

      expect(trigger.getAttribute('aria-haspopup')).toBe('menu');
      expect(trigger.getAttribute('aria-expanded')).toBe('false');
      expect(queryByRole('menu')).toBeNull();

      // Open via keyboard Enter
      trigger.focus();
      await fireEvent.keyDown(trigger, { key: 'Enter' });

      expect(trigger.getAttribute('aria-expanded')).toBe('true');
      const menu = getByRole('menu', { name: 'Menú radial de emotes' });
      const items = within(menu).getAllByRole('menuitem');
      expect(items.length).toBeGreaterThan(1);
      expect(items.filter((el) => el.getAttribute('tabindex') === '0')).toHaveLength(1);
      expect(document.activeElement).toBe(items[0]);

      // ArrowRight / End / Home navigation
      await fireEvent.keyDown(items[0], { key: 'ArrowRight' });
      expect(document.activeElement).toBe(items[1]);
      await fireEvent.keyDown(items[1], { key: 'End' });
      expect(document.activeElement).toBe(items[items.length - 1]);
      await fireEvent.keyDown(items[items.length - 1], { key: 'Home' });
      expect(document.activeElement).toBe(items[0]);

      // Escape closes menu and restores focus to Emotes trigger
      await fireEvent.keyDown(items[0], { key: 'Escape' });
      expect(queryByRole('menu')).toBeNull();
      expect(trigger.getAttribute('aria-expanded')).toBe('false');
      expect(document.activeElement).toBe(trigger);

      // Re-open with Space and activate second item with Enter
      await fireEvent.keyDown(trigger, { key: ' ' });
      const openItems = within(getByRole('menu')).getAllByRole('menuitem');
      await fireEvent.keyDown(openItems[0], { key: 'ArrowDown' });
      expect(document.activeElement).toBe(openItems[1]);
      await fireEvent.keyDown(openItems[1], { key: 'Enter' });
      expect(chatSpy).toHaveBeenCalledTimes(1);
      expect(queryByRole('menu')).toBeNull();
      expect(document.activeElement).toBe(trigger);

      // Touch tap deduplication: pointerdown + synthetic click on trigger keeps menu open,
      // and pointerdown + synthetic click on menuitem dispatches emote only ONCE
      await fireEvent.pointerDown(trigger, { pointerId: 21, clientX: 650, clientY: 220 });
      await fireEvent.pointerUp(trigger, { pointerId: 21, clientX: 650, clientY: 220 });
      await fireEvent.click(trigger);
      const touchMenu = getByRole('menu');
      const touchItems = within(touchMenu).getAllByRole('menuitem');

      await fireEvent.pointerDown(touchItems[0], { pointerId: 22 });
      await fireEvent.click(touchItems[0]);
      expect(chatSpy).toHaveBeenCalledTimes(2);
    });
  });

  describe('5. Static ARIA composite container verification across packages/client/src/ui/', () => {
    it('ensures every role="listbox", role="menu", role="tablist", and role="radiogroup" has required child roles', () => {
      const workspaceUiRoot = join(process.cwd(), 'src/ui');
      const uiRoot = existsSync(workspaceUiRoot)
        ? workspaceUiRoot
        : join(process.cwd(), 'packages/client/src/ui');
      const files = collectSvelteFiles(uiRoot);
      expect(files.length).toBeGreaterThan(10);

      const requiredChildren: Record<string, string> = {
        listbox: 'role="option"',
        menu: 'role="menuitem"',
        tablist: 'role="tab"',
        radiogroup: 'role="radio"'
      };

      const violations: string[] = [];
      for (const file of files) {
        const src = readFileSync(file, 'utf8');
        for (const [containerRole, childRoleAttr] of Object.entries(requiredChildren)) {
          if (src.includes(`role="${containerRole}"`) && !src.includes(childRoleAttr)) {
            violations.push(`${file} declares role="${containerRole}" without ${childRoleAttr}`);
          }
        }
      }

      expect(violations).toEqual([]);
    });
  });
});
