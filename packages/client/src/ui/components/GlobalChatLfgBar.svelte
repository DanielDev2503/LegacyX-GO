<script lang="ts">
  import { GLOBAL_CHAT_LFG_PRESETS, type GlobalChatLfgPresetKey } from '@legacyx/core';

  interface Props {
    slowCooldownSec: number;
    onSelectPreset: (presetKey: GlobalChatLfgPresetKey) => void;
  }

  const { slowCooldownSec, onSelectPreset }: Props = $props();
</script>

<div class="uc-lfg-bar" aria-label="Mensajes rápidos LFG">
  <div class="uc-lfg-chips">
    {#each GLOBAL_CHAT_LFG_PRESETS as preset (preset.key)}
      <button
        type="button"
        class="uc-lfg-chip"
        disabled={slowCooldownSec > 0}
        onclick={() => onSelectPreset(preset.key)}
      >
        {preset.text}
      </button>
    {/each}
  </div>
  {#if slowCooldownSec > 0}
    <span class="uc-lfg-cooldown">{slowCooldownSec}s</span>
  {/if}
</div>

<style>
  .uc-lfg-bar {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 6px;
    padding: 7px 8px 4px;
    background: #0c1424;
    border-top: 1px solid rgba(255, 255, 255, 0.06);
  }

  .uc-lfg-chips {
    display: flex;
    flex-wrap: wrap;
    gap: 5px;
  }

  .uc-lfg-chip {
    padding: 4px 8px;
    border-radius: 6px;
    border: 1px solid rgba(0, 229, 255, 0.42);
    background: rgba(0, 229, 255, 0.1);
    color: #00e5ff;
    font-size: 0.69rem;
    font-weight: 700;
    cursor: pointer;
  }

  .uc-lfg-chip:hover:not(:disabled) {
    background: #00e5ff;
    color: #001f24;
  }

  .uc-lfg-chip:disabled {
    opacity: 0.45;
    cursor: not-allowed;
  }

  .uc-lfg-cooldown {
    flex-shrink: 0;
    font-size: 0.68rem;
    font-weight: 700;
    color: #94a3b8;
    font-variant-numeric: tabular-nums;
  }
</style>
