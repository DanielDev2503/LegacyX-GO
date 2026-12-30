<script lang="ts">
  import type { Snippet } from 'svelte';

  const {
    accept,
    disabled = false,
    onchange,
    ariaLabel,
    title,
    testId,
    class: className = '',
    children
  }: {
    accept?: string;
    disabled?: boolean;
    onchange?: (event: Event) => void;
    ariaLabel?: string;
    title?: string;
    testId?: string;
    class?: string;
    children?: Snippet;
  } = $props();
</script>

<label
  class={`accessible-file-trigger${className ? ` ${className}` : ''}`}
  class:is-disabled={disabled}
  {title}
  data-testid={testId}
>
  <input
    type="file"
    class="accessible-file-input sr-only"
    {accept}
    {disabled}
    aria-label={ariaLabel}
    {onchange}
  />
  {@render children?.()}
</label>

<style>
  .accessible-file-trigger {
    position: relative;
  }

  .accessible-file-trigger.is-disabled {
    cursor: not-allowed;
  }

  .accessible-file-trigger:focus-within {
    outline: 2px solid #00e5ff;
    outline-offset: 2px;
    box-shadow: 0 0 0 4px rgba(0, 229, 255, 0.25);
  }

  .accessible-file-input {
    position: absolute;
    width: 1px;
    height: 1px;
    padding: 0;
    margin: -1px;
    overflow: hidden;
    clip: rect(0, 0, 0, 0);
    clip-path: inset(50%);
    white-space: nowrap;
    border: 0;
  }

  .accessible-file-input:focus-visible {
    outline: 2px solid #00e5ff;
    outline-offset: 2px;
  }
</style>
