// @vitest-environment happy-dom
import type { ComponentProps } from 'svelte';
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { render, fireEvent } from '@testing-library/svelte';
import InfoTooltipButton from '../../src/ui/components/InfoTooltipButton.svelte';
import RangeSlider from '../../src/ui/components/RangeSlider.svelte';
import StepperControl from '../../src/ui/components/StepperControl.svelte';
import SettingsVideoTab from '../../src/ui/modals/settings/SettingsVideoTab.svelte';
import RoomCreator from '../../src/ui/screens/RoomCreator.svelte';
import { tooltipState } from '../../src/ui/state/tooltipState.svelte.js';

// Compile-time check: RangeSlider requires either labelledBy or ariaLabel
type RangeSliderProps = ComponentProps<typeof RangeSlider>;
const _validRangeById: RangeSliderProps = { labelledBy: 'zoom-lbl', min: 0.4, max: 2.5, value: 1 };
const _validRangeByLabel: RangeSliderProps = { ariaLabel: 'Zoom', min: 0.4, max: 2.5, value: 1 };
// @ts-expect-error RangeSlider requires either labelledBy or ariaLabel
const _invalidRange: RangeSliderProps = { min: 0, max: 100, value: 50 };
void [_validRangeById, _validRangeByLabel, _invalidRange];

describe('Shared Accessible Control Primitives (WCAG 2.2 SC 2.5.8)', () => {
  beforeEach(() => {
    tooltipState.hide();
    vi.restoreAllMocks();
  });

  describe('InfoTooltipButton', () => {
    it('renders a native <button type="button"> and triggers tooltip on hover and focus/blur', async () => {
      const { container } = render(InfoTooltipButton, {
        props: {
          ariaLabel: 'Info zoom',
          text: 'Nivel de magnificación de la cámara'
        }
      });

      const btn = container.querySelector<HTMLButtonElement>('button');
      expect(btn).not.toBeNull();
      expect(btn?.type).toBe('button');
      expect(btn?.getAttribute('aria-label')).toBe('Info zoom');

      await fireEvent.focus(btn!);
      expect(tooltipState.visible).toBe(true);
      expect(tooltipState.text).toBe('Nivel de magnificación de la cámara');

      await fireEvent.blur(btn!);
      expect(tooltipState.visible).toBe(false);

      await fireEvent.pointerEnter(btn!);
      expect(tooltipState.visible).toBe(true);

      await fireEvent.pointerLeave(btn!);
      expect(tooltipState.visible).toBe(false);
    });
  });

  describe('RangeSlider', () => {
    it('renders native range input with computed --val-percent and accessible name', async () => {
      const onInput = vi.fn();
      const { container } = render(RangeSlider, {
        props: {
          id: 'zoom-range',
          ariaLabel: 'Zoom de la cámara',
          min: 0,
          max: 200,
          step: 10,
          value: 50,
          size: 'master',
          oninput: onInput
        }
      });

      const input = container.querySelector<HTMLInputElement>('input[type="range"]');
      expect(input).not.toBeNull();
      expect(input?.id).toBe('zoom-range');
      expect(input?.getAttribute('aria-label')).toBe('Zoom de la cámara');
      expect(input?.classList.contains('is-master')).toBe(true);
      expect(input?.getAttribute('style')).toContain('--val-percent: 25%');

      await fireEvent.input(input!, { target: { value: '100' } });
      expect(onInput).toHaveBeenCalledTimes(1);
    });
  });

  describe('StepperControl', () => {
    it('renders native decrement/increment buttons and numeric input in numeric variant', async () => {
      const onDecrement = vi.fn();
      const onIncrement = vi.fn();
      const onInput = vi.fn();

      const { container } = render(StepperControl, {
        props: {
          variant: 'numeric',
          inputId: 'extrap-input',
          inputAriaLabel: 'Extrapolación en milisegundos',
          decrementLabel: 'Reducir 5 ms',
          incrementLabel: 'Aumentar 5 ms',
          min: 0,
          max: 250,
          step: 5,
          value: 20,
          unit: 'ms',
          onDecrement,
          onIncrement,
          onInput
        }
      });

      const buttons = container.querySelectorAll<HTMLButtonElement>('button[type="button"]');
      expect(buttons).toHaveLength(2);
      expect(buttons[0].getAttribute('aria-label')).toBe('Reducir 5 ms');
      expect(buttons[1].getAttribute('aria-label')).toBe('Aumentar 5 ms');

      await fireEvent.click(buttons[0]);
      expect(onDecrement).toHaveBeenCalledTimes(1);

      await fireEvent.click(buttons[1]);
      expect(onIncrement).toHaveBeenCalledTimes(1);

      const numInput = container.querySelector<HTMLInputElement>('input[type="number"]');
      expect(numInput).not.toBeNull();
      expect(numInput?.id).toBe('extrap-input');
      expect(numInput?.value).toBe('20');

      await fireEvent.input(numInput!, { target: { value: '35' } });
      expect(onInput).toHaveBeenCalledTimes(1);
    });
  });

  describe('SettingsVideoTab & RoomCreator native tooltip button adoption', () => {
    it('uses native <button type="button"> for all 14 video settings tooltips and RoomCreator tooltip', async () => {
      const videoView = render(SettingsVideoTab);
      expect(videoView.container.querySelectorAll('.info-tooltip-wrapper')).toHaveLength(0);
      const videoTooltips = videoView.container.querySelectorAll<HTMLButtonElement>(
        'button.info-tooltip-btn[type="button"]'
      );
      expect(videoTooltips).toHaveLength(14);
      videoView.unmount();

      const roomView = render(RoomCreator);
      const advBtn = roomView.container.querySelector<HTMLButtonElement>(
        '[data-testid="btn-room-advanced-modal"]'
      );
      expect(advBtn).not.toBeNull();
      await fireEvent.click(advBtn!);
      expect(roomView.container.querySelectorAll('.info-tooltip-wrapper')).toHaveLength(0);
      const roomTooltips = roomView.container.querySelectorAll<HTMLButtonElement>(
        'button.info-tooltip-btn[type="button"]'
      );
      expect(roomTooltips).toHaveLength(1);
      roomView.unmount();
    });
  });
});
