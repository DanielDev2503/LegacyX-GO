<script lang="ts" generics="T extends { id: string }">
  import type { Snippet } from 'svelte';

  interface Props {
    options: readonly T[];
    value?: string;
    ariaLabel?: string;
    ariaLabelledby?: string;
    disabled?: boolean;
    containerClass?: string;
    buttonClass?: string;
    activeClass?: string;
    getButtonLabel?: (option: T) => string | undefined;
    getButtonTitle?: (option: T) => string | undefined;
    isOptionDisabled?: (option: T) => boolean;
    onSelect: (option: T) => void;
    children: Snippet<[T, boolean]>;
  }

  const {
    options,
    value,
    ariaLabel,
    ariaLabelledby,
    disabled = false,
    containerClass = '',
    buttonClass = '',
    activeClass = 'active',
    getButtonLabel,
    getButtonTitle,
    isOptionDisabled,
    onSelect,
    children
  }: Props = $props();
</script>

<div class={containerClass} role="group" aria-label={ariaLabel} aria-labelledby={ariaLabelledby}>
  {#each options as option (option.id)}
    {@const isSelected = value === option.id}
    {@const optionDisabled = disabled || Boolean(isOptionDisabled?.(option))}
    <button
      type="button"
      class="{buttonClass}{isSelected && activeClass ? ` ${activeClass}` : ''}"
      aria-pressed={isSelected}
      aria-label={getButtonLabel?.(option)}
      title={getButtonTitle?.(option)}
      disabled={optionDisabled}
      onclick={() => {
        if (!optionDisabled) onSelect(option);
      }}
    >
      {@render children(option, isSelected)}
    </button>
  {/each}
</div>
