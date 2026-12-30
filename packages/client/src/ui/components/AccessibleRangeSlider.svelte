<script lang="ts">
  type LabelProps =
    { labelledBy: string; ariaLabel?: string } | { ariaLabel: string; labelledBy?: string };

  type Props = LabelProps & {
    value?: number;
    min: number;
    max: number;
    step?: number;
    id?: string;
    disabled?: boolean;
    variant?: 'settings' | 'physics';
    class?: string;
    style?: string;
    oninput?: (e: Event & { currentTarget: EventTarget & HTMLInputElement }) => void;
    onchange?: (e: Event & { currentTarget: EventTarget & HTMLInputElement }) => void;
  };

  let {
    value = $bindable(0),
    min,
    max,
    step,
    id,
    disabled = false,
    variant = 'settings',
    labelledBy,
    ariaLabel,
    class: className = '',
    style,
    oninput,
    onchange
  }: Props = $props();
</script>

<input
  {id}
  type="range"
  class={[variant === 'physics' ? 'range-slider' : 'custom-slider', className]}
  {min}
  {max}
  {step}
  bind:value
  {disabled}
  {style}
  aria-labelledby={labelledBy || undefined}
  aria-label={ariaLabel || undefined}
  {oninput}
  {onchange}
/>

<style>
  .range-slider {
    position: relative;
    width: 100%;
    height: 24px;
    touch-action: pan-x;
    background: transparent;
    appearance: none;
    cursor: pointer;
    z-index: 3;
    border-radius: 4px;
    margin: 0;
  }

  .range-slider:focus-visible {
    outline: var(--focus-ring-width, 2px) solid var(--focus-ring-color, #00e5ff);
    outline-offset: var(--focus-ring-offset, 2px);
    box-shadow: 0 0 0 var(--focus-ring-width, 2px) var(--focus-ring-inner, #050811);
  }

  .range-slider::-webkit-slider-thumb {
    appearance: none;
    width: 14px;
    height: 14px;
    border-radius: 50%;
    background: #00e5ff;
    border: 2px solid #0d1526;
    box-shadow: 0 0 8px #00e5ff;
    cursor: pointer;
    transition:
      transform 0.1s ease,
      box-shadow 0.1s ease;
  }

  .range-slider::-webkit-slider-thumb:hover {
    transform: scale(1.25);
    box-shadow: 0 0 14px #00e5ff;
  }

  .range-slider::-moz-range-thumb {
    width: 14px;
    height: 14px;
    border-radius: 50%;
    background: #00e5ff;
    border: 2px solid #0d1526;
    box-shadow: 0 0 8px #00e5ff;
    cursor: pointer;
  }

  .range-slider:disabled {
    cursor: not-allowed;
    opacity: 0.5;
  }

  @media (pointer: coarse) {
    .range-slider {
      touch-action: pan-x;
    }
  }
</style>
