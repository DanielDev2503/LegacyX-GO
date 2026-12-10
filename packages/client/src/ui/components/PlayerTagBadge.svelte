<script lang="ts">
  import { getRarityMeta, getTagById } from '../config/cosmeticsCatalog.js';

  interface Props {
    tagId?: string | null;
    compact?: boolean;
  }

  let { tagId = null, compact = false }: Props = $props();

  const tag = $derived(getTagById(tagId));
  const rarity = $derived(tag ? getRarityMeta(tag.rarity) : null);
</script>

{#if tag && rarity}
  <span
    class="player-tag-badge"
    class:is-compact={compact}
    style:--tag-color={rarity.color}
    style:--tag-bg={rarity.bg}
    style:--tag-border={rarity.border}
  >
    «{tag.tagLabel || tag.name}»
  </span>
{/if}

<style>
  .player-tag-badge {
    display: inline-flex;
    align-items: center;
    padding: 2px 7px;
    border-radius: 4px;
    background: var(--tag-bg, rgba(148, 163, 184, 0.14));
    border: 1px solid var(--tag-border, rgba(148, 163, 184, 0.35));
    color: var(--tag-color, #cbd5e1);
    font-family: 'Chivo', system-ui, sans-serif;
    font-size: 10px;
    font-weight: 700;
    letter-spacing: 0.04em;
    line-height: 1.2;
    white-space: nowrap;
  }

  .player-tag-badge.is-compact {
    padding: 1px 5px;
    font-size: 9px;
  }
</style>
