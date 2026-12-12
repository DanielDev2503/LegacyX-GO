<script lang="ts">
  import { getAvatarPresetById } from '../config/avatarPresets.js';
  import { getFrameById } from '../config/cosmeticsCatalog.js';

  interface Props {
    avatarUrl?: string | null;
    avatarPresetId?: string | null;
    fallbackText?: string;
    frameId?: string | null;
    level?: number;
    prestige?: number;
    size?: 'xs' | 'sm' | 'md' | 'lg' | 'xl';
    showLevelBadge?: boolean;
    clickable?: boolean;
    onclick?: (e: MouseEvent) => void;
    ariaLabel?: string;
  }

  let {
    avatarUrl = null,
    avatarPresetId = 'preset_cyber_01',
    fallbackText = 'LX',
    frameId = 'frame_default',
    level = 1,
    prestige = 0,
    size = 'md',
    showLevelBadge = false,
    clickable = false,
    onclick = undefined,
    ariaLabel = 'Avatar del jugador'
  }: Props = $props();

  let imgFailed = $state(false);
  let lastUrl = $state<string | null>(null);

  $effect(() => {
    if (avatarUrl !== lastUrl) {
      lastUrl = avatarUrl ?? null;
      imgFailed = false;
    }
  });

  const preset = $derived(getAvatarPresetById(avatarPresetId));
  const frame = $derived(getFrameById(frameId));
  const showCustomImg = $derived(Boolean(avatarUrl && !imgFailed));
  const sizePx = $derived(
    size === 'xs' ? 24 : size === 'sm' ? 32 : size === 'md' ? 42 : size === 'lg' ? 60 : 88
  );
  const badgeLabel = $derived(prestige > 0 ? `P${prestige}·${level}` : `${level}`);
</script>

{#snippet avatarBody()}
  <span class="avatar-stack" class:has-badge={showLevelBadge}>
    <span
      class="avatar-shell size-{size}"
      class:is-animated={frame.animated}
      class:is-legendary={frame.rarity === 'legendary' || frame.rarity === 'event'}
      style:--frame-color={frame.accentColor}
      style:--frame-secondary={frame.secondaryColor || frame.accentColor}
      style:--avatar-size="{sizePx}px"
    >
      <span class="avatar-ring" aria-hidden="true"></span>
      <span class="avatar-inner">
        {#if showCustomImg}
          <img
            src={avatarUrl!}
            alt={ariaLabel}
            class="avatar-img"
            onerror={() => {
              imgFailed = true;
            }}
          />
        {:else}
          <svg viewBox="0 0 64 64" class="avatar-svg" aria-hidden="true">
            <defs>
              <linearGradient id="avBg-{preset.id}-{size}" x1="0" y1="0" x2="1" y2="1">
                <stop offset="0%" stop-color={preset.bgStart} />
                <stop offset="100%" stop-color={preset.bgEnd} />
              </linearGradient>
            </defs>
            <rect width="64" height="64" rx="32" fill="url(#avBg-{preset.id}-{size})" />
            <circle cx="32" cy="32" r="25" fill="none" stroke={preset.accent} stroke-opacity="0.25" stroke-width="1.5" />
            {#if preset.motif === 'captain' || preset.motif === 'legend'}
              <path d="M18 42 L22 24 L32 31 L42 24 L46 42 Z" fill={preset.accent} fill-opacity="0.26" stroke={preset.accent} stroke-width="2" />
            {:else if preset.motif === 'keeper' || preset.motif === 'phantom'}
              <polygon points="32,12 50,22 46,44 32,53 18,44 14,22" fill={preset.accent} fill-opacity="0.18" stroke={preset.accent} stroke-width="2" />
            {:else if preset.motif === 'droid' || preset.motif === 'nova'}
              <rect x="17" y="17" width="30" height="30" rx="8" fill={preset.accent} fill-opacity="0.16" stroke={preset.accent} stroke-width="2" />
            {:else}
              <path d="M14 44 L32 14 L50 44 Z" fill={preset.accent} fill-opacity="0.2" stroke={preset.accent} stroke-width="2" />
            {/if}
            <text
              x="32"
              y="37"
              text-anchor="middle"
              fill="#f8fafc"
              font-family="'Space Grotesk', system-ui, sans-serif"
              font-size="16"
              font-weight="800"
            >
              {fallbackText && !avatarPresetId ? fallbackText.slice(0, 2).toUpperCase() : preset.badgeText}
            </text>
          </svg>
        {/if}
      </span>
    </span>
    {#if showLevelBadge}
      <span class="level-chip" class:is-prestige={prestige > 0}>{badgeLabel}</span>
    {/if}
  </span>
{/snippet}

{#if clickable && onclick}
  <button type="button" class="avatar-btn" aria-label={ariaLabel} {onclick}>
    {@render avatarBody()}
  </button>
{:else}
  {@render avatarBody()}
{/if}

<style>
  .avatar-btn {
    padding: 0;
    margin: 0;
    border: none;
    background: transparent;
    cursor: pointer;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    border-radius: 999px;
  }

  .avatar-btn:focus-visible {
    outline: 2px solid #00e5ff;
    outline-offset: 2px;
  }

  .avatar-stack {
    display: inline-flex;
    flex-direction: column;
    align-items: center;
    gap: 3px;
    flex-shrink: 0;
  }

  .avatar-shell {
    position: relative;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: var(--avatar-size);
    height: var(--avatar-size);
    flex-shrink: 0;
    border-radius: 999px;
  }

  .avatar-ring {
    position: absolute;
    inset: -2px;
    border-radius: 999px;
    border: 2px solid var(--frame-color, #00e5ff);
    box-shadow: 0 0 8px rgba(0, 229, 255, 0.25);
    pointer-events: none;
  }

  .avatar-shell.is-legendary .avatar-ring {
    border-width: 2.5px;
    box-shadow: 0 0 12px var(--frame-color, #ffd700);
  }

  .avatar-shell.is-animated .avatar-ring {
    animation: cyberFramePulse 2.6s ease-in-out infinite;
  }

  .avatar-inner {
    width: 100%;
    height: 100%;
    border-radius: 999px;
    overflow: hidden;
    background: #080e18;
    display: flex;
    align-items: center;
    justify-content: center;
  }

  .avatar-img,
  .avatar-svg {
    width: 100%;
    height: 100%;
    object-fit: cover;
    display: block;
  }

  .level-chip {
    position: static;
    transform: none;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    min-width: 18px;
    height: 16px;
    padding: 0 5px;
    white-space: nowrap;
    border-radius: 999px;
    background: #0a101a;
    border: 1px solid var(--frame-color, #00e5ff);
    color: #f8fafc;
    font-family: 'JetBrains Mono', monospace;
    font-size: 9px;
    font-weight: 700;
    line-height: 14px;
    text-align: center;
    pointer-events: none;
  }

  .level-chip.is-prestige {
    border-color: #ffd700;
    color: #ffd700;
  }

  @keyframes cyberFramePulse {
    0%, 100% {
      border-color: var(--frame-color, #00e5ff);
      transform: scale(1);
    }
    50% {
      border-color: var(--frame-secondary, #ffffff);
      transform: scale(1.03);
    }
  }
</style>
