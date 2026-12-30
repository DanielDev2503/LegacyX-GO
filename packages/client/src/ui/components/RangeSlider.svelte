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
    size?: 'default' | 'master';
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
    size = 'default',
    labelledBy,
    ariaLabel,
    class: className = '',
    style,
    oninput,
    onchange
  }: Props = $props();

  const valPercent = $derived.by(() => {
    const span = max - min;
    if (span <= 0) return 0;
    const clamped = Math.max(min, Math.min(max, Number(value)));
    return Math.round(((clamped - min) / span) * 10000) / 100;
  });

  const combinedStyle = $derived(
    style ? `--val-percent: ${valPercent}%; ${style}` : `--val-percent: ${valPercent}%;`
  );
</script>

<input
  {id}
  type="range"
  class={['range-slider-input', size === 'master' ? 'is-master' : '', className]}
  {min}
  {max}
  {step}
  bind:value
  {disabled}
  style={combinedStyle}
  aria-labelledby={labelledBy || undefined}
  aria-label={ariaLabel || undefined}
  {oninput}
  {onchange}
/>

<style>
  .range-slider-input {
    display: block;
    width: 100%;
    height: 24px;
    min-height: 24px;
    margin: 0;
    padding: 0;
    background: transparent;
    -webkit-appearance: none;
    appearance: none;
    cursor: pointer;
    touch-action: pan-x;
    border-radius: 6px;
  }

  .range-slider-input:focus-visible {
    outline: 2px solid #00e5ff;
    outline-offset: 2px;
  }

  .range-slider-input::-webkit-slider-runnable-track {
    height: 6px;
    border-radius: 9999px;
    background: linear-gradient(
      to right,
      #00e5ff 0%,
      #00e5ff var(--val-percent, 50%),
      #223047 var(--val-percent, 50%),
      #223047 100%
    );
  }

  .range-slider-input.is-master::-webkit-slider-runnable-track {
    height: 8px;
  }

  .range-slider-input::-webkit-slider-thumb {
    -webkit-appearance: none;
    appearance: none;
    width: 20px;
    height: 20px;
    border-radius: 50%;
    background: #00e5ff;
    border: 2px solid #091220;
    box-shadow: 0 0 12px rgba(0, 229, 255, 0.75);
    margin-top: -7px;
    cursor: pointer;
    transition:
      transform 0.15s ease,
      box-shadow 0.15s ease;
  }

  .range-slider-input.is-master::-webkit-slider-thumb {
    margin-top: -6px;
  }

  .range-slider-input:not(:disabled)::-webkit-slider-thumb:hover {
    transform: scale(1.08);
    box-shadow: 0 0 16px rgba(0, 229, 255, 0.95);
  }

  .range-slider-input::-moz-range-track {
    height: 6px;
    border-radius: 9999px;
    background: #223047;
    border: none;
  }

  .range-slider-input.is-master::-moz-range-track {
    height: 8px;
  }

  .range-slider-input::-moz-range-progress {
    height: 6px;
    border-radius: 9999px;
    background: #00e5ff;
  }

  .range-slider-input.is-master::-moz-range-progress {
    height: 8px;
  }

  .range-slider-input::-moz-range-thumb {
    width: 20px;
    height: 20px;
    border-radius: 50%;
    background: #00e5ff;
    border: 2px solid #091220;
    box-shadow: 0 0 12px rgba(0, 229, 255, 0.75);
    cursor: pointer;
    box-sizing: border-box;
    transition:
      transform 0.15s ease,
      box-shadow 0.15s ease;
  }

  .range-slider-input:not(:disabled)::-moz-range-thumb:hover {
    transform: scale(1.08);
    box-shadow: 0 0 16px rgba(0, 229, 255, 0.95);
  }

  .range-slider-input:disabled {
    cursor: not-allowed;
    opacity: 0.5;
  }

  .range-slider-input:disabled::-webkit-slider-thumb {
    background: #0e7490;
    box-shadow: 0 0 6px rgba(0, 229, 255, 0.25);
    cursor: not-allowed;
  }

  .range-slider-input:disabled::-moz-range-thumb {
    background: #0e7490;
    box-shadow: 0 0 6px rgba(0, 229, 255, 0.25);
    cursor: not-allowed;
  }
</style>
