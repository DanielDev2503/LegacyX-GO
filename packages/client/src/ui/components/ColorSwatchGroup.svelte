<script lang="ts">
  import type { KitColorOption } from '../utils/kitPatterns.js';

  interface Props {
    options: readonly KitColorOption[];
    value?: string;
    ariaLabel?: string;
    ariaLabelledby?: string;
    disabled?: boolean;
    columns?: number;
    compact?: boolean;
    gridClass?: string;
    swatchClass?: string;
    onSelect: (hex: string) => void;
  }

  const {
    options,
    value = '',
    ariaLabel,
    ariaLabelledby,
    disabled = false,
    columns = 7,
    compact = false,
    gridClass = '',
    swatchClass = '',
    onSelect
  }: Props = $props();

  let focusedIndex = $state<number | null>(null);
  let listboxEl = $state<HTMLElement | null>(null);

  const normalizedValue = $derived((value || '').toLowerCase());
  const selectedIndex = $derived(
    options.findIndex((opt) => opt.hex.toLowerCase() === normalizedValue)
  );
  const activeTabIndex = $derived.by(() => {
    if (options.length === 0) return -1;
    if (focusedIndex !== null && focusedIndex >= 0 && focusedIndex < options.length) {
      return focusedIndex;
    }
    return selectedIndex >= 0 ? selectedIndex : 0;
  });

  function focusIndex(nextIndex: number) {
    if (options.length === 0) return;
    const clamped = Math.max(0, Math.min(options.length - 1, nextIndex));
    focusedIndex = clamped;
    const buttons = listboxEl?.querySelectorAll<HTMLButtonElement>('[role="option"]');
    buttons?.[clamped]?.focus();
  }

  function handleKeyDown(idx: number, e: KeyboardEvent) {
    if (disabled || options.length === 0) return;

    const total = options.length;
    const step = Math.max(1, columns);
    let nextIndex: number | null = null;

    switch (e.key) {
      case 'ArrowRight':
        nextIndex = (idx + 1) % total;
        break;
      case 'ArrowLeft':
        nextIndex = (idx - 1 + total) % total;
        break;
      case 'ArrowDown':
        nextIndex = idx + step < total ? idx + step : total - 1;
        break;
      case 'ArrowUp':
        nextIndex = idx - step >= 0 ? idx - step : 0;
        break;
      case 'Home':
        nextIndex = 0;
        break;
      case 'End':
        nextIndex = total - 1;
        break;
      default:
        return;
    }

    e.preventDefault();
    e.stopPropagation();
    focusIndex(nextIndex);
  }

  function handleFocusOut(e: FocusEvent) {
    const currentTarget = e.currentTarget as HTMLElement | null;
    const nextFocused = e.relatedTarget as Node | null;
    if (!currentTarget || !nextFocused || !currentTarget.contains(nextFocused)) {
      focusedIndex = null;
    }
  }
</script>

<div
  bind:this={listboxEl}
  class="palette-swatch-grid{compact ? ' compact' : ''}{gridClass ? ` ${gridClass}` : ''}"
  role="listbox"
  aria-label={ariaLabel}
  aria-labelledby={ariaLabelledby}
  aria-disabled={disabled || undefined}
  onfocusout={handleFocusOut}
>
  {#each options as swatch, idx (swatch.hex)}
    {@const isSelected = normalizedValue === swatch.hex.toLowerCase()}
    <button
      type="button"
      role="option"
      aria-selected={isSelected}
      aria-label={swatch.name}
      title={swatch.name}
      {disabled}
      tabindex={activeTabIndex === idx ? 0 : -1}
      class="palette-swatch{swatchClass ? ` ${swatchClass}` : ''}"
      class:active={isSelected}
      style="background-color: {swatch.hex};"
      onfocus={() => {
        focusedIndex = idx;
      }}
      onkeydown={(e) => handleKeyDown(idx, e)}
      onclick={() => {
        if (!disabled) onSelect(swatch.hex);
      }}
    ></button>
  {/each}
</div>

<style>
  .palette-swatch-grid {
    display: grid;
    grid-template-columns: repeat(7, minmax(0, 1fr));
    gap: 0.28rem;
  }

  .palette-swatch-grid.compact {
    gap: 0.32rem;
  }

  .palette-swatch {
    width: 100%;
    aspect-ratio: 1;
    min-height: 22px;
    max-height: 28px;
    border-radius: 0.32rem;
    border: 1.5px solid rgba(255, 255, 255, 0.2);
    cursor: pointer;
    padding: 0;
  }

  .palette-swatch.active {
    border-color: #00e5ff;
    box-shadow:
      0 0 0 2px #050811,
      0 0 0 3px #00e5ff;
    z-index: 2;
  }

  .palette-swatch:focus-visible {
    outline: 2px solid #ffffff;
    outline-offset: 2px;
    z-index: 4;
  }

  .palette-swatch:disabled {
    cursor: default;
  }
</style>
