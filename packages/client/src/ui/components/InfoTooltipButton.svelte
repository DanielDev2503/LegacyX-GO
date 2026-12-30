<script lang="ts">
  import { tooltip } from '../actions/tooltip.js';

  type Props = {
    text: string;
    ariaLabel: string;
    class?: string;
  };

  const { text, ariaLabel, class: className = '' }: Props = $props();
</script>

<button
  type="button"
  class={['info-tooltip-btn', className]}
  aria-label={ariaLabel}
  use:tooltip={text}
>
  <svg
    class="info-tooltip-icon"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    stroke-width="2"
    stroke-linecap="round"
    stroke-linejoin="round"
    aria-hidden="true"
  >
    <circle cx="12" cy="12" r="10"></circle>
    <line x1="12" y1="16" x2="12" y2="12"></line>
    <line x1="12" y1="8" x2="12.01" y2="8"></line>
  </svg>
</button>

<style>
  .info-tooltip-btn {
    position: relative;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 24px;
    height: 24px;
    min-width: 24px;
    min-height: 24px;
    padding: 0;
    margin: 0;
    border-radius: 9999px;
    border: 1px solid rgba(34, 211, 238, 0.3);
    background: #101c2c;
    color: #67e8f9;
    cursor: help;
    flex-shrink: 0;
    transition:
      background-color 0.15s ease,
      border-color 0.15s ease,
      color 0.15s ease,
      box-shadow 0.15s ease;
  }

  .info-tooltip-btn:hover {
    background: rgba(0, 229, 255, 0.15);
    border-color: rgba(0, 229, 255, 0.65);
    color: #00e5ff;
  }

  .info-tooltip-btn:focus-visible {
    outline: 2px solid #00e5ff;
    outline-offset: 2px;
    background: rgba(0, 229, 255, 0.18);
    border-color: #00e5ff;
    color: #00e5ff;
  }

  .info-tooltip-icon {
    width: 14px;
    height: 14px;
    pointer-events: none;
  }
</style>
