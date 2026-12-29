<script lang="ts">
  import { getRarityMeta, getTagById } from '../config/cosmeticsCatalog.js';

  interface Props {
    tagId?: string | null;
    compact?: boolean;
    animate?: boolean;
  }

  const { tagId = null, compact = false, animate = true }: Props = $props();

  const tag = $derived(getTagById(tagId));
  const rarity = $derived(tag ? getRarityMeta(tag.rarity) : null);
  const accent = $derived(tag?.accentColor || rarity?.color || '#cbd5e1');
  const isAnimatedTier = $derived(
    tag?.rarity === 'epic' || tag?.rarity === 'legendary' || tag?.rarity === 'event'
  );
</script>

{#if tag && rarity}
  <span
    class="player-tag-badge rarity-{tag.rarity}"
    class:is-compact={compact}
    class:is-sheen={animate && isAnimatedTier}
    style:--tag-color={accent}
    style:--tag-rarity-color={rarity.color}
    style:--tag-bg={rarity.bg}
    style:--tag-border={rarity.border}
  >
    <span class="tag-sheen-layer" aria-hidden="true"></span>
    <svg viewBox="0 0 16 16" class="tag-emblem" aria-hidden="true">
      {#if tag.id === 'tag_novato'}
        <polygon points="8,2 14,8 8,14 2,8" fill="none" stroke="currentColor" stroke-width="1.6" />
        <circle cx="8" cy="8" r="2.2" fill="currentColor" />
      {:else if tag.id === 'tag_veterano'}
        <polyline
          points="3,7 8,2 13,7"
          fill="none"
          stroke="currentColor"
          stroke-width="1.8"
          stroke-linecap="round"
          stroke-linejoin="round"
        />
        <polyline
          points="3,12 8,7 13,12"
          fill="none"
          stroke="currentColor"
          stroke-width="1.8"
          stroke-linecap="round"
          stroke-linejoin="round"
        />
      {:else if tag.id === 'tag_elite'}
        <polygon
          points="8,1 13,6 11,14 5,14 3,6"
          fill="currentColor"
          fill-opacity="0.24"
          stroke="currentColor"
          stroke-width="1.4"
        />
        <polygon points="8,4 10,8 8,12 6,8" fill="currentColor" />
      {:else if tag.id === 'tag_leyenda'}
        <path
          d="M2 12 L3 5 L6 8 L8 2 L10 8 L13 5 L14 12 Z"
          fill="currentColor"
          fill-opacity="0.32"
          stroke="currentColor"
          stroke-width="1.4"
          stroke-linejoin="round"
        />
      {:else if tag.id === 'tag_francotirador'}
        <circle cx="8" cy="8" r="5" fill="none" stroke="currentColor" stroke-width="1.5" />
        <line x1="8" y1="1" x2="8" y2="5" stroke="currentColor" stroke-width="1.5" />
        <line x1="8" y1="11" x2="8" y2="15" stroke="currentColor" stroke-width="1.5" />
        <line x1="1" y1="8" x2="5" y2="8" stroke="currentColor" stroke-width="1.5" />
        <line x1="11" y1="8" x2="15" y2="8" stroke="currentColor" stroke-width="1.5" />
        <circle cx="8" cy="8" r="1.4" fill="currentColor" />
      {:else if tag.id === 'tag_mago_curva'}
        <path
          d="M3 13 Q3 5 13 3"
          fill="none"
          stroke="currentColor"
          stroke-width="1.8"
          stroke-linecap="round"
        />
        <polyline
          points="9,2 13.5,3 11.5,7"
          fill="none"
          stroke="currentColor"
          stroke-width="1.5"
          stroke-linecap="round"
          stroke-linejoin="round"
        />
        <circle cx="4" cy="12" r="1.8" fill="currentColor" />
      {:else if tag.id === 'tag_guante_oro'}
        <path
          d="M3 3 L13 3 L12 9 L8 14 L4 9 Z"
          fill="currentColor"
          fill-opacity="0.28"
          stroke="currentColor"
          stroke-width="1.5"
          stroke-linejoin="round"
        />
        <line x1="8" y1="5" x2="8" y2="11" stroke="currentColor" stroke-width="1.4" />
      {:else if tag.id === 'tag_imparable'}
        <polygon
          points="9,1 3,9 7.5,9 6.5,15 13,7 8.5,7"
          fill="currentColor"
          stroke="currentColor"
          stroke-width="0.9"
          stroke-linejoin="round"
        />
      {:else if tag.id === 'tag_fundador_beta'}
        <polygon
          points="8,1.5 9.8,5.5 14,6 11,9 11.8,13.5 8,11.3 4.2,13.5 5,9 2,6 6.2,5.5"
          fill="currentColor"
          fill-opacity="0.3"
          stroke="currentColor"
          stroke-width="1.3"
          stroke-linejoin="round"
        />
      {:else if tag.id === 'tag_estratega'}
        <polygon
          points="8,2 14,5.5 14,10.5 8,14 2,10.5 2,5.5"
          fill="none"
          stroke="currentColor"
          stroke-width="1.4"
        />
        <circle cx="8" cy="8" r="2.2" fill="currentColor" />
      {:else}
        <!-- tag_galactico & fallback -->
        <ellipse
          cx="8"
          cy="8"
          rx="6.5"
          ry="2.6"
          transform="rotate(-24 8 8)"
          fill="none"
          stroke="currentColor"
          stroke-width="1.3"
        />
        <polygon
          points="8,2 9.4,6.4 13.5,8 9.4,9.6 8,14 6.6,9.6 2.5,8 6.6,6.4"
          fill="currentColor"
        />
      {/if}
    </svg>
    <span class="tag-text">{tag.tagLabel || tag.name}</span>
    <span class="tag-pip" aria-hidden="true"></span>
  </span>
{/if}

<style>
  .player-tag-badge {
    position: relative;
    overflow: hidden;
    display: inline-flex;
    align-items: center;
    gap: 5px;
    padding: 3px 9px 3px 7px;
    border-radius: 6px;
    background: linear-gradient(
      135deg,
      rgba(15, 23, 42, 0.96) 0%,
      var(--tag-bg, rgba(148, 163, 184, 0.14)) 100%
    );
    border: 1px solid var(--tag-border, rgba(148, 163, 184, 0.35));
    color: var(--tag-color, #cbd5e1);
    font-family: 'Space Grotesk', 'Chivo', system-ui, sans-serif;
    font-size: 10.5px;
    font-weight: 800;
    letter-spacing: 0.05em;
    line-height: 1.15;
    white-space: nowrap;
    box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.14);
  }

  .player-tag-badge.rarity-rare {
    background: linear-gradient(135deg, #0b192c 0%, rgba(56, 189, 248, 0.22) 100%);
    border-color: rgba(56, 189, 248, 0.6);
  }

  .player-tag-badge.rarity-epic {
    background: linear-gradient(
      135deg,
      #1b102c 0%,
      rgba(168, 85, 247, 0.28) 52%,
      rgba(56, 189, 248, 0.2) 100%
    );
    border-color: rgba(192, 132, 252, 0.72);
    box-shadow:
      inset 0 1px 0 rgba(255, 255, 255, 0.22),
      0 0 8px rgba(168, 85, 247, 0.22);
  }

  .player-tag-badge.rarity-legendary {
    background: linear-gradient(135deg, #271a05 0%, #4b3107 48%, rgba(255, 215, 0, 0.28) 100%);
    border-color: rgba(255, 215, 0, 0.85);
    color: #fef08a;
    box-shadow:
      inset 0 1px 0 rgba(255, 248, 180, 0.35),
      0 0 10px rgba(255, 215, 0, 0.24);
  }

  .player-tag-badge.rarity-event {
    background: linear-gradient(
      135deg,
      #062130 0%,
      rgba(0, 229, 255, 0.24) 50%,
      rgba(250, 204, 21, 0.22) 100%
    );
    border-color: rgba(0, 229, 255, 0.8);
    color: #e0f2fe;
    box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.28);
  }

  .tag-emblem {
    width: 12px;
    height: 12px;
    flex-shrink: 0;
    color: var(--tag-rarity-color, var(--tag-color, #cbd5e1));
  }

  .tag-text {
    position: relative;
    z-index: 1;
    text-transform: uppercase;
  }

  .tag-pip {
    width: 4px;
    height: 4px;
    transform: rotate(45deg);
    background: var(--tag-rarity-color, var(--tag-color, #cbd5e1));
    opacity: 0.75;
    flex-shrink: 0;
  }

  .tag-sheen-layer {
    display: none;
  }

  .player-tag-badge.is-sheen .tag-sheen-layer {
    display: block;
    position: absolute;
    inset: 0;
    width: 45%;
    background: linear-gradient(
      105deg,
      transparent 0%,
      rgba(255, 255, 255, 0.22) 50%,
      transparent 100%
    );
    transform: translateX(-140%);
    animation: tagSheen 4.2s ease-in-out infinite;
    pointer-events: none;
  }

  .player-tag-badge.is-compact {
    gap: 4px;
    padding: 1.5px 6px 1.5px 5px;
    font-size: 9px;
    border-radius: 4px;
  }

  .player-tag-badge.is-compact .tag-emblem {
    width: 10px;
    height: 10px;
  }

  .player-tag-badge.is-compact .tag-pip {
    display: none;
  }

  @keyframes tagSheen {
    0%,
    58% {
      transform: translateX(-160%);
    }
    82%,
    100% {
      transform: translateX(320%);
    }
  }
</style>
