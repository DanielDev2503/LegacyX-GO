// @vitest-environment happy-dom
import type { ComponentProps } from 'svelte';
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { render, fireEvent } from '@testing-library/svelte';
import ToggleSwitch from '../../src/ui/components/ToggleSwitch.svelte';
import AccessibleRangeSlider from '../../src/ui/components/AccessibleRangeSlider.svelte';
import RoomCreator from '../../src/ui/screens/RoomCreator.svelte';
import SettingsAudioTab from '../../src/ui/modals/settings/SettingsAudioTab.svelte';
import SettingsVideoTab from '../../src/ui/modals/settings/SettingsVideoTab.svelte';
import PhysicsModal from '../../src/ui/modals/PhysicsModal.svelte';
import Lobby from '../../src/ui/screens/Lobby.svelte';
import { gameUI } from '../../src/ui/state/gameUI.svelte.js';
import { soundFX } from '../../src/audio/SoundFX.js';

// Compile-time type safety verification:
// Omitting both `labelledBy` and `ariaLabel` must fail TypeScript / svelte-check.
type ToggleProps = ComponentProps<typeof ToggleSwitch>;
type SliderProps = ComponentProps<typeof AccessibleRangeSlider>;

const _validToggleById: ToggleProps = { labelledBy: 'label-id', checked: false };
const _validToggleByLabel: ToggleProps = { ariaLabel: 'Toggle feature', checked: true };
// @ts-expect-error ToggleSwitch requires either labelledBy or ariaLabel
const _invalidToggle: ToggleProps = { checked: true };

const _validSliderById: SliderProps = { labelledBy: 'slider-id', min: 0, max: 100, value: 50 };
const _validSliderByLabel: SliderProps = { ariaLabel: 'Volume', min: 0, max: 1, value: 0.5 };
// @ts-expect-error AccessibleRangeSlider requires either labelledBy or ariaLabel
const _invalidSlider: SliderProps = { min: 0, max: 100, value: 50 };

void [
  _validToggleById,
  _validToggleByLabel,
  _invalidToggle,
  _validSliderById,
  _validSliderByLabel,
  _invalidSlider
];

function resolveAccessibleName(el: HTMLElement, root: ParentNode): string {
  const labelledBy = el.getAttribute('aria-labelledby');
  if (labelledBy) {
    const parts = labelledBy
      .split(/\s+/)
      .map((id) => root.querySelector(`#${CSS.escape(id)}`)?.textContent?.trim() ?? '')
      .filter(Boolean);
    if (parts.length > 0) return parts.join(' ');
  }
  const ariaLabel = el.getAttribute('aria-label')?.trim();
  if (ariaLabel) return ariaLabel;
  const id = el.getAttribute('id');
  if (id) {
    const label = root.querySelector(`label[for="${CSS.escape(id)}"]`);
    if (label?.textContent?.trim()) return label.textContent.trim();
  }
  const enclosingLabel = el.closest('label');
  if (enclosingLabel?.textContent?.trim()) return enclosingLabel.textContent.trim();
  return '';
}

describe('Accessible Svelte 5 Form Primitives', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    gameUI.isHost = true;
    gameUI.activeModal = 'NONE';
    gameUI.pendingPasswordRoom = null;
    gameUI.activeLobbyTab = 'play';
  });

  describe('ToggleSwitch primitive', () => {
    it('binds aria-labelledby and aria-label directly onto the native checkbox and fires onchange', async () => {
      const onChange = vi.fn();
      const { container } = render(ToggleSwitch, {
        props: {
          id: 'test-toggle',
          checked: false,
          ariaLabel: 'Activar modo turbo',
          onchange: onChange
        }
      });

      const input = container.querySelector<HTMLInputElement>('input[type="checkbox"]');
      expect(input).not.toBeNull();
      expect(input?.id).toBe('test-toggle');
      expect(input?.getAttribute('aria-label')).toBe('Activar modo turbo');
      expect(input?.checked).toBe(false);

      await fireEvent.click(input!);
      expect(input?.checked).toBe(true);
      expect(onChange).toHaveBeenCalledTimes(1);
    });
  });

  describe('AccessibleRangeSlider primitive', () => {
    it('binds aria-labelledby directly onto native range input and fires oninput', async () => {
      const onInput = vi.fn();
      const { container } = render(AccessibleRangeSlider, {
        props: {
          id: 'test-slider',
          labelledBy: 'heading-id',
          min: 0,
          max: 100,
          step: 5,
          value: 25,
          oninput: onInput
        }
      });

      const input = container.querySelector<HTMLInputElement>('input[type="range"]');
      expect(input).not.toBeNull();
      expect(input?.id).toBe('test-slider');
      expect(input?.getAttribute('aria-labelledby')).toBe('heading-id');
      expect(input?.min).toBe('0');
      expect(input?.max).toBe('100');
      expect(input?.step).toBe('5');
      expect(input?.value).toBe('25');

      await fireEvent.input(input!, { target: { value: '60' } });
      expect(onInput).toHaveBeenCalledTimes(1);
    });
  });

  describe('RoomCreator.svelte accessible controls', () => {
    it('exposes programmatic names for all 6 controls and preserves click + sound behavior', async () => {
      const clickSoundSpy = vi.spyOn(soundFX, 'playUIClick').mockImplementation(() => {});
      const { container } = render(RoomCreator);

      // 1. Room name input
      const roomNameInput = container.querySelector<HTMLInputElement>('#room-name');
      expect(roomNameInput).not.toBeNull();
      expect(resolveAccessibleName(roomNameInput!, container)).toBe('NOMBRE DE LA SALA');

      // 2. Password toggle switch + clicking visible label reveals password input
      const passwordToggle = container.querySelector<HTMLInputElement>('#rc-password-toggle');
      expect(passwordToggle).not.toBeNull();
      expect(resolveAccessibleName(passwordToggle!, container)).toBe('Proteger con contraseña');

      const passwordLabel = container.querySelector<HTMLLabelElement>('#rc-password-toggle-label');
      expect(passwordLabel).not.toBeNull();
      await fireEvent.click(passwordLabel!);
      expect(passwordToggle?.checked).toBe(true);
      expect(clickSoundSpy).toHaveBeenCalled();

      // 3. Password text input
      const passwordInput = container.querySelector<HTMLInputElement>('#room-password');
      expect(passwordInput).not.toBeNull();
      expect(resolveAccessibleName(passwordInput!, container)).toBe('Contraseña de la sala');

      // Open advanced settings modal
      const advBtn = container.querySelector<HTMLButtonElement>(
        '[data-testid="btn-room-advanced-modal"]'
      );
      expect(advBtn).not.toBeNull();
      await fireEvent.click(advBtn!);

      // 4. Public room toggle switch
      const publicToggle = container.querySelector<HTMLInputElement>('#rc-public-toggle');
      expect(publicToggle).not.toBeNull();
      expect(resolveAccessibleName(publicToggle!, container)).toBe('Mostrar en lista pública');

      // 5. Time limit select
      const timeSelect = container.querySelector<HTMLSelectElement>('#room-time-limit');
      expect(timeSelect).not.toBeNull();
      expect(resolveAccessibleName(timeSelect!, container)).toBe('Tiempo de partido');

      // 6. Goals limit select
      const goalsSelect = container.querySelector<HTMLSelectElement>('#room-goals-limit');
      expect(goalsSelect).not.toBeNull();
      expect(resolveAccessibleName(goalsSelect!, container)).toBe('Límite de goles');
    });
  });

  describe('Settings Audio & Video sliders', () => {
    it('links all 5 audio sliders to their visible titles', () => {
      const { container } = render(SettingsAudioTab);
      const sliders = Array.from(
        container.querySelectorAll<HTMLInputElement>('input[type="range"]')
      );
      expect(sliders).toHaveLength(5);

      const names = sliders.map((slider) => resolveAccessibleName(slider, container));
      expect(names).toEqual([
        'Audio General (Master)',
        'Chat y Social',
        'Efectos (SFX)',
        'Entorno',
        'Música de Fondo (carpeta musica/)'
      ]);
    });

    it('links all 4 video sliders to their visible titles without tooltip noise', () => {
      const { container } = render(SettingsVideoTab);
      const sliders = Array.from(
        container.querySelectorAll<HTMLInputElement>('input[type="range"]')
      );
      expect(sliders).toHaveLength(4);

      const names = sliders.map((slider) => resolveAccessibleName(slider, container));
      expect(names).toEqual([
        'Zoom de la cámara',
        'Extrapolación manual (0 - 250 ms)',
        'Opacidad del chat',
        'Opacidad del minimapa'
      ]);
    });
  });

  describe('PhysicsModal.svelte 44 number and range inputs', () => {
    it('exposes 44 unique programmatic names across player, ball, and mechanics tabs', () => {
      const allNames: string[] = [];

      for (const tab of ['player', 'ball', 'mechanics'] as const) {
        gameUI.activeModifiersTab = tab;
        const { container, unmount } = render(PhysicsModal);
        const inputs = Array.from(
          container.querySelectorAll<HTMLInputElement>('input[type="number"], input[type="range"]')
        );
        for (const input of inputs) {
          const name = resolveAccessibleName(input, container);
          expect(name.length).toBeGreaterThan(0);
          allNames.push(name);
        }
        unmount();
      }

      expect(allNames).toHaveLength(44);
      expect(new Set(allNames).size).toBe(44);
    });
  });

  describe('Lobby.svelte search and password inputs', () => {
    it('exposes programmatic names on both the room search input and private room password input', () => {
      gameUI.activeModal = 'PASSWORD_PROMPT';
      gameUI.pendingPasswordRoom = {
        id: 'room-1',
        name: 'Sala Privada',
        playersCount: 2,
        maxPlayers: 12,
        ping: 0,
        roomType: 'casual',
        isPrivate: true,
        stadium: 'mediano'
      };

      const { container } = render(Lobby);

      const searchInput = container.querySelector<HTMLInputElement>('input[type="search"]');
      expect(searchInput).not.toBeNull();
      expect(resolveAccessibleName(searchInput!, container).length).toBeGreaterThan(0);

      const passwordInput = container.querySelector<HTMLInputElement>('.modal-password-input');
      expect(passwordInput).not.toBeNull();
      expect(resolveAccessibleName(passwordInput!, container)).toBe('Contraseña de la sala');
    });
  });
});
