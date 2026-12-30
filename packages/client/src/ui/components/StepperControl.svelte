<script lang="ts">
  import type { Snippet } from 'svelte';

  type Props = {
    variant?: 'slider' | 'numeric';
    decrementLabel: string;
    incrementLabel: string;
    decrementSymbol?: string;
    incrementSymbol?: string;
    decrementDisabled?: boolean;
    incrementDisabled?: boolean;
    onDecrement: () => void;
    onIncrement: () => void;
    // Numeric input mode props
    inputId?: string;
    inputAriaLabel?: string;
    value?: number;
    min?: number;
    max?: number;
    step?: number;
    disabled?: boolean;
    unit?: string;
    onInput?: (e: Event & { currentTarget: EventTarget & HTMLInputElement }) => void;
    class?: string;
    children?: Snippet;
  };

  const {
    variant = 'slider',
    decrementLabel,
    incrementLabel,
    decrementSymbol = '−',
    incrementSymbol = '+',
    decrementDisabled = false,
    incrementDisabled = false,
    onDecrement,
    onIncrement,
    inputId,
    inputAriaLabel,
    value,
    min,
    max,
    step,
    disabled = false,
    unit,
    onInput,
    class: className = '',
    children
  }: Props = $props();
</script>

<div class={['stepper-control', variant === 'numeric' ? 'is-numeric' : 'is-slider', className]}>
  <button
    type="button"
    class="stepper-btn"
    aria-label={decrementLabel}
    disabled={disabled || decrementDisabled}
    onclick={onDecrement}
  >
    {decrementSymbol}
  </button>

  {#if variant === 'numeric'}
    <div class="stepper-value-wrap">
      <input
        id={inputId}
        type="number"
        class="stepper-number-input"
        {min}
        {max}
        {step}
        aria-label={inputAriaLabel}
        {disabled}
        {value}
        oninput={onInput}
      />
      {#if unit}
        <span class="stepper-unit-badge">{unit}</span>
      {/if}
    </div>
  {:else if children}
    <div class="stepper-slot">
      {@render children()}
    </div>
  {/if}

  <button
    type="button"
    class="stepper-btn"
    aria-label={incrementLabel}
    disabled={disabled || incrementDisabled}
    onclick={onIncrement}
  >
    {incrementSymbol}
  </button>
</div>

<style>
  .stepper-control.is-slider {
    width: 100%;
    display: flex;
    align-items: center;
    gap: 0.75rem;
  }

  .stepper-slot {
    flex: 1 1 auto;
    min-width: 0;
  }

  .stepper-control.is-numeric {
    display: inline-flex;
    align-items: center;
    gap: 0.25rem;
    background: #080e18;
    border: 1px solid rgba(0, 229, 255, 0.28);
    border-radius: 0.5rem;
    padding: 0.15rem;
    flex-shrink: 0;
  }

  .stepper-btn {
    width: 28px;
    height: 28px;
    min-width: 28px;
    min-height: 28px;
    padding: 0;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    border-radius: 0.375rem;
    border: 1px solid rgba(0, 229, 255, 0.25);
    background: #122036;
    color: #00e5ff;
    font-family: 'JetBrains Mono', monospace;
    font-size: 0.9rem;
    font-weight: 800;
    cursor: pointer;
    line-height: 1;
    transition:
      background-color 0.15s ease,
      border-color 0.15s ease,
      color 0.15s ease,
      box-shadow 0.15s ease;
    flex-shrink: 0;
  }

  .stepper-btn:hover:not(:disabled) {
    background: #00e5ff;
    border-color: #00e5ff;
    color: #050811;
    box-shadow: 0 0 8px rgba(0, 229, 255, 0.45);
  }

  .stepper-btn:focus-visible {
    outline: 2px solid #00e5ff;
    outline-offset: 2px;
  }

  .stepper-btn:disabled {
    opacity: 0.35;
    cursor: not-allowed;
  }

  .stepper-value-wrap {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 0.2rem;
    padding: 0 0.25rem;
  }

  .stepper-number-input {
    width: 2.75rem;
    min-height: 24px;
    height: 24px;
    padding: 0 0.15rem;
    background: transparent;
    border: none;
    border-radius: 0.25rem;
    color: #00e5ff;
    font-family: 'JetBrains Mono', monospace;
    font-size: 0.82rem;
    font-weight: 800;
    text-align: right;
    appearance: textfield;
    -moz-appearance: textfield;
  }

  .stepper-number-input:focus-visible {
    outline: 2px solid #00e5ff;
    outline-offset: 1px;
  }

  .stepper-number-input::-webkit-outer-spin-button,
  .stepper-number-input::-webkit-inner-spin-button {
    -webkit-appearance: none;
    margin: 0;
  }

  .stepper-unit-badge {
    font-family: 'JetBrains Mono', monospace;
    font-size: 0.72rem;
    font-weight: 700;
    color: var(--ui-text-muted-strong, #9fb3c8);
    padding-right: 0.15rem;
    user-select: none;
  }
</style>
