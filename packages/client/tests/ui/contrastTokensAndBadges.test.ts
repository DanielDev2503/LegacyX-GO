// @vitest-environment happy-dom
import { describe, it, expect, beforeEach } from 'vitest';
import { render } from '@testing-library/svelte';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  getContrastRatio,
  getRelativeLuminance,
  KIT_COLOR_PALETTE,
  KIT_PATTERNS,
  resolveAccessibleBadgeTextColor
} from '../../src/ui/utils/kitPatterns.js';
import { gameUI, type TeamKitConfig } from '../../src/ui/state/gameUI.svelte.js';
import KitPatternBadge from '../../src/ui/components/KitPatternBadge.svelte';
import SettingsModal from '../../src/ui/modals/SettingsModal.svelte';

const GameUIStoreCtor = gameUI.constructor as unknown as {
  DEFAULT_RED_KIT: TeamKitConfig;
  DEFAULT_BLUE_KIT: TeamKitConfig;
};

describe('Shared Contrast Tokens and Adaptive Badge Contrast (WCAG 2.2 SC 1.4.3)', () => {
  describe('1. resolveAccessibleBadgeTextColor WCAG 2.2 contrast guarantees', () => {
    it('computes accurate WCAG 2.2 relative luminance and contrast ratios', () => {
      expect(getRelativeLuminance('#000000')).toBeCloseTo(0, 5);
      expect(getRelativeLuminance('#ffffff')).toBeCloseTo(1, 5);
      expect(getContrastRatio('#ffffff', '#000000')).toBeCloseTo(21, 2);
      expect(getContrastRatio('#94a3b8', '#0b111c')).toBeGreaterThanOrEqual(7.3);
      expect(getContrastRatio('#94a3b8', '#1a202a')).toBeGreaterThanOrEqual(6.3);
      expect(getContrastRatio('#94a3b8', '#0d1626')).toBeGreaterThanOrEqual(6.3);
      expect(getContrastRatio('#94a3b8', '#080e18')).toBeGreaterThanOrEqual(7.5);
      expect(getContrastRatio('#9fb3c8', '#080e18')).toBeGreaterThanOrEqual(8.5);
    });

    it('returns >= 4.5:1 pairing for DEFAULT_RED_KIT (#e74c3c) and DEFAULT_BLUE_KIT (#3498db)', () => {
      expect(GameUIStoreCtor.DEFAULT_RED_KIT.primaryColor).toBe('#e74c3c');
      expect(GameUIStoreCtor.DEFAULT_BLUE_KIT.primaryColor).toBe('#3498db');

      const redRes = resolveAccessibleBadgeTextColor(GameUIStoreCtor.DEFAULT_RED_KIT);
      expect(redRes.useBackingPill).toBe(false);
      expect(redRes.color).toBe('#050811');
      expect(redRes.contrastRatio).toBeGreaterThanOrEqual(4.5);
      expect(
        getContrastRatio(redRes.color, GameUIStoreCtor.DEFAULT_RED_KIT.primaryColor)
      ).toBeGreaterThanOrEqual(4.5);

      const blueRes = resolveAccessibleBadgeTextColor(GameUIStoreCtor.DEFAULT_BLUE_KIT);
      expect(blueRes.useBackingPill).toBe(false);
      expect(blueRes.color).toBe('#050811');
      expect(blueRes.contrastRatio).toBeGreaterThanOrEqual(4.5);
      expect(
        getContrastRatio(blueRes.color, GameUIStoreCtor.DEFAULT_BLUE_KIT.primaryColor)
      ).toBeGreaterThanOrEqual(4.5);
    });

    it('returns >= 4.5:1 pairing for all 28 solid colors in KIT_COLOR_PALETTE', () => {
      expect(KIT_COLOR_PALETTE.length).toBe(28);

      for (const option of KIT_COLOR_PALETTE) {
        const res = resolveAccessibleBadgeTextColor({
          primaryColor: option.hex,
          secondaryColor: '#ffffff',
          tertiaryColor: '#ffffff',
          pattern: 'solid',
          hasOutline: false
        });

        expect(res.contrastRatio).toBeGreaterThanOrEqual(4.5);
        const bg = res.useBackingPill ? res.backingBackground! : option.hex;
        expect(getContrastRatio(res.color, bg)).toBeGreaterThanOrEqual(4.5);
        expect(['#050811', '#ffffff']).toContain(res.color);
      }
    });

    it('enables dark backing pill (#0b111c with #ffffff text) for patterned multi-color kits and invalid colors', () => {
      for (const pattern of KIT_PATTERNS.filter((p) => p !== 'solid')) {
        const res = resolveAccessibleBadgeTextColor({
          primaryColor: '#e74c3c',
          secondaryColor: '#ffffff',
          tertiaryColor: '#ffffff',
          pattern,
          hasOutline: false
        });
        expect(res.useBackingPill).toBe(true);
        expect(res.backingBackground).toBe('#0b111c');
        expect(res.color).toBe('#ffffff');
        expect(res.contrastRatio).toBeGreaterThanOrEqual(15);
      }

      const invalidRes = resolveAccessibleBadgeTextColor({
        primaryColor: 'not-a-color',
        pattern: 'solid'
      });
      expect(invalidRes.useBackingPill).toBe(true);
      expect(invalidRes.backingBackground).toBe('#0b111c');
      expect(invalidRes.color).toBe('#ffffff');
    });
  });

  describe('2. KitPatternBadge.svelte adaptive rendering', () => {
    it('applies dark foreground #050811 on DEFAULT_RED_KIT and DEFAULT_BLUE_KIT when hasOutline is false', () => {
      const redView = render(KitPatternBadge, {
        props: {
          kit: GameUIStoreCtor.DEFAULT_RED_KIT,
          label: 'RED',
          showLabel: true
        }
      });
      const redBadge = redView.container.querySelector('.kit-pattern-badge') as HTMLElement;
      const redLabel = redView.container.querySelector('.kit-badge-label') as HTMLElement;
      expect(redBadge.dataset.backingPill).toBe('false');
      expect(redLabel.classList.contains('has-backing-pill')).toBe(false);
      expect(redLabel.style.color).toMatch(/^(#050811|rgb\(5,\s*8,\s*17\))$/i);
      redView.unmount();

      const blueView = render(KitPatternBadge, {
        props: {
          kit: GameUIStoreCtor.DEFAULT_BLUE_KIT,
          label: 'BLU',
          showLabel: true
        }
      });
      const blueLabel = blueView.container.querySelector('.kit-badge-label') as HTMLElement;
      expect(blueLabel.classList.contains('has-backing-pill')).toBe(false);
      expect(blueLabel.style.color).toMatch(/^(#050811|rgb\(5,\s*8,\s*17\))$/i);
      blueView.unmount();
    });

    it('renders dark backing pill for patterned kits when hasOutline is false and preserves tertiaryColor when hasOutline is true', () => {
      const stripedView = render(KitPatternBadge, {
        props: {
          kit: {
            primaryColor: '#e74c3c',
            secondaryColor: '#ffffff',
            tertiaryColor: '#ffffff',
            pattern: 'vertical',
            hasOutline: false
          },
          label: 'STR',
          showLabel: true
        }
      });
      const stripedBadge = stripedView.container.querySelector('.kit-pattern-badge') as HTMLElement;
      const stripedLabel = stripedView.container.querySelector('.kit-badge-label') as HTMLElement;
      expect(stripedBadge.dataset.backingPill).toBe('true');
      expect(stripedLabel.classList.contains('has-backing-pill')).toBe(true);
      expect(stripedLabel.style.backgroundColor).toMatch(/^(#0b111c|rgb\(11,\s*17,\s*28\))$/i);
      expect(stripedLabel.style.color).toMatch(/^(#ffffff|rgb\(255,\s*255,\s*255\))$/i);
      stripedView.unmount();

      const outlinedView = render(KitPatternBadge, {
        props: {
          kit: {
            primaryColor: '#dc2626',
            secondaryColor: '#ffffff',
            tertiaryColor: '#fde047',
            pattern: 'vertical',
            hasOutline: true
          },
          label: 'ATL',
          showLabel: true
        }
      });
      const outlinedBadge = outlinedView.container.querySelector(
        '.kit-pattern-badge'
      ) as HTMLElement;
      const outlinedLabel = outlinedView.container.querySelector('.kit-badge-label') as HTMLElement;
      expect(outlinedBadge.dataset.backingPill).toBe('false');
      expect(outlinedLabel.classList.contains('has-backing-pill')).toBe(false);
      expect(outlinedLabel.style.color).toMatch(/^(#fde047|rgb\(253,\s*224,\s*71\))$/i);
      outlinedView.unmount();
    });
  });

  describe('3. Root contrast tokens and SettingsModal auto-extrapolation cues', () => {
    beforeEach(() => {
      gameUI.activeSettingsTab = 'video';
      gameUI.settings.autoExtrapolation = true;
    });

    it('defines --ui-text-secondary-dark and --ui-text-muted-strong in index.html and removes opacity dimming from .control-dimmed', () => {
      const clientRoot = existsSync(resolve(process.cwd(), 'index.html'))
        ? process.cwd()
        : resolve(process.cwd(), 'packages/client');
      const indexHtml = readFileSync(resolve(clientRoot, 'index.html'), 'utf8');
      expect(indexHtml).toContain('--ui-text-secondary-dark: #94a3b8;');
      expect(indexHtml).toContain('--ui-text-muted-strong: #9fb3c8;');

      const settingsCss = readFileSync(
        resolve(clientRoot, 'src/ui/modals/settings/SettingsModal.css'),
        'utf8'
      );
      expect(settingsCss).not.toMatch(/\.slider-block\.control-dimmed\s*\{[^}]*opacity:\s*0\./);
      expect(settingsCss).not.toContain('color: #64748b');
    });

    it('renders accessible Auto status pill and keeps manual extrapolation unit badge readable when autoExtrapolation is enabled', () => {
      const view = render(SettingsModal);
      const dimmedBlock = view.container.querySelector('.slider-block.control-dimmed');
      expect(dimmedBlock).not.toBeNull();
      expect(view.container.querySelector('.extrap-auto-status-pill')?.textContent).toContain(
        'Auto'
      );
      expect(view.container.querySelector('.stepper-unit-badge')?.textContent).toBe('ms');
      view.unmount();
    });
  });
});
