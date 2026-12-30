<script lang="ts">
  import {
    gameUI,
    LOBBY_TABS,
    COMPACT_LOBBY_MEDIA_QUERY,
    type LobbyTabType
  } from '../state/gameUI.svelte.js';
  import { userProfile } from '../state/userProfile.svelte.js';
  import { soundFX } from '../../audio/SoundFX.js';
  import { tooltip } from '../actions/tooltip.js';
  import LobbyIcons, { type LobbyIconName } from './LobbyIcons.svelte';
  import { i18nState } from '../../i18n/locale.svelte.js';
  import { bootstrapGameplayI18n } from '../../i18n/gameplayBootstrap.js';

  bootstrapGameplayI18n();

  let isCompactDock = $state(false);

  $effect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    const mq = window.matchMedia(COMPACT_LOBBY_MEDIA_QUERY);
    const sync = () => {
      isCompactDock = mq.matches;
    };
    sync();
    mq.addEventListener('change', sync);
    return () => mq.removeEventListener('change', sync);
  });

  const claimableMissionsCount = $derived(
    userProfile.dailyMissions.filter((m) => !m.claimed && m.progress >= m.targetValue).length
  );

  function selectTab(tab: LobbyTabType) {
    soundFX.playUIClick();
    gameUI.activeLobbyTab = tab;
  }

  function getTabIcon(id: LobbyTabType): LobbyIconName {
    return id;
  }

  function getTabLabel(id: LobbyTabType, fallback: string): string {
    const l = i18nState.lobby;
    switch (id) {
      case 'training':
        return l.navTraining;
      case 'replays':
        return l.navReplays;
      case 'shop':
        return l.navShop;
      case 'club':
        return l.navClub;
      case 'ranking':
        return l.navRanking;
      case 'missions':
        return l.navMissions;
      case 'campaign':
        return l.navSolo;
      case 'play':
        return l.navPlay;
      default:
        return fallback;
    }
  }
</script>

<div class="bottom-dock" aria-label={i18nState.lobby.navRooms} role="tablist">
  {#each LOBBY_TABS as tab (tab.id)}
    {@const isActive = gameUI.activeLobbyTab === tab.id}
    {@const badgeCount = tab.id === 'missions' ? claimableMissionsCount : 0}
    {@const tabLabel = getTabLabel(tab.id, tab.label)}
    <button
      type="button"
      role="tab"
      aria-selected={isActive}
      aria-label={tabLabel}
      use:tooltip={tab.kind === 'icon' ? tabLabel : null}
      data-testid={`dock-tab-${tab.id}`}
      class="dock-tab tab-{tab.id} tier-{tab.tier}"
      class:is-active={isActive}
      onclick={() => selectTab(tab.id)}
    >
      <span class="dock-bevel" aria-hidden="true">
        <span class="dock-face"></span>
      </span>
      <span class="dock-content">
        {#if tab.kind === 'text'}
          <span class="dock-label-raised">{tabLabel}</span>
        {:else if tab.kind === 'hero'}
          <span class="hero-content">
            <LobbyIcons name="play" size={isCompactDock ? 18 : 22} active={isActive} />
            <span class="dock-label-hero">{tabLabel}</span>
          </span>
        {:else}
          <span class="icon-wrap">
            <LobbyIcons
              name={getTabIcon(tab.id)}
              size={isCompactDock ? 18 : 22}
              active={isActive}
            />
          </span>
        {/if}

        {#if badgeCount > 0}
          <span class="dock-badge" aria-label={`${badgeCount}`}>
            {badgeCount > 9 ? '9+' : badgeCount}
          </span>
        {/if}
      </span>
    </button>
  {/each}
</div>

<style>
  .bottom-dock {
    --slant-base: 10px;
    --slant-mid: 12px;
    --slant-hero: 14px;
    --h-base: 46px;
    --h-mid: 55px;
    --h-hero: 64px;

    display: flex;
    align-items: flex-end;
    width: 100%;
    height: var(--h-hero);
    flex-shrink: 0;
    position: relative;
    z-index: 25;
    user-select: none;
  }

  .dock-tab {
    position: relative;
    border: none;
    background: transparent;
    padding: 0;
    margin: 0;
    cursor: pointer;
    color: #94a3b8;
    display: flex;
    align-items: center;
    justify-content: center;
    transition:
      color 0.14s ease,
      filter 0.14s ease;
  }

  .dock-tab:focus-visible {
    outline: var(--focus-ring-width, 2px) solid var(--focus-ring-color, #00e5ff);
    outline-offset: -2px;
    box-shadow: inset 0 0 0 var(--focus-ring-width, 2px) var(--focus-ring-inner, #050811);
  }

  .dock-tab:focus-visible .dock-bevel {
    background: #ffffff;
  }

  .dock-tab:hover {
    color: #e2e8f0;
  }

  .dock-tab.is-active {
    color: #f8fafc;
  }

  .dock-bevel {
    position: absolute;
    inset: 0;
    background: rgba(56, 189, 248, 0.34);
    transition: background 0.16s ease;
    pointer-events: none;
  }

  .dock-face {
    position: absolute;
    inset: 2px 1.5px 0 1.5px;
    background: linear-gradient(180deg, rgba(14, 24, 40, 0.98) 0%, rgba(7, 13, 24, 0.99) 100%);
    transition: background 0.16s ease;
  }

  .dock-tab:hover .dock-bevel {
    background: rgba(0, 229, 255, 0.6);
  }

  .dock-tab:hover .dock-face {
    background: linear-gradient(180deg, rgba(20, 34, 56, 0.98) 0%, rgba(10, 18, 32, 0.99) 100%);
  }

  .dock-tab.is-active .dock-bevel {
    background: #00e5ff;
  }

  .dock-tab.is-active .dock-face {
    background: linear-gradient(180deg, rgba(14, 52, 78, 0.98) 0%, rgba(8, 28, 46, 0.99) 100%);
  }

  /* Geometrías escalonadas fieles al boceto con costuras diagonales paralelas exactas */
  .tab-training {
    flex: 1.65 1 0;
    min-width: 124px;
    height: var(--h-mid);
    z-index: 6;
  }
  .tab-training .dock-bevel,
  .tab-training .dock-face {
    clip-path: polygon(0 0, 100% 0, calc(100% - var(--slant-mid)) 100%, 0 100%);
  }
  .tab-training .dock-face {
    inset: 2px 1.5px 0 0;
  }

  .tier-base {
    flex: 0.88 1 0;
    min-width: 44px;
    height: var(--h-base);
    z-index: 4;
    margin-left: calc(-1 * var(--slant-base));
  }
  .tab-replays {
    margin-left: calc(-1 * var(--slant-mid));
  }
  .tier-base .dock-bevel,
  .tier-base .dock-face {
    clip-path: polygon(var(--slant-base) 0, 100% 0, calc(100% - var(--slant-base)) 100%, 0 100%);
  }
  .tier-base.is-active {
    z-index: 8;
  }

  .tab-campaign {
    flex: 1.38 1 0;
    min-width: 98px;
    height: var(--h-mid);
    z-index: 6;
    margin-left: calc(-1 * var(--slant-base));
  }
  .tab-campaign .dock-bevel,
  .tab-campaign .dock-face {
    clip-path: polygon(var(--slant-mid) 0, 100% 0, calc(100% - var(--slant-mid)) 100%, 0 100%);
  }
  .tab-campaign.is-active {
    z-index: 9;
  }

  .tab-play {
    flex: 2.05 1 0;
    min-width: 132px;
    height: var(--h-hero);
    z-index: 10;
    margin-left: calc(-1 * var(--slant-mid));
    color: #94a3b8;
  }
  .tab-play .dock-bevel,
  .tab-play .dock-face {
    clip-path: polygon(var(--slant-hero) 0, 100% 0, 100% 100%, 0 100%);
  }
  .tab-play .dock-face {
    inset: 2px 0 0 2px;
    background: linear-gradient(135deg, rgba(13, 28, 46, 0.98) 0%, rgba(8, 16, 30, 0.99) 100%);
  }
  .tab-play .dock-bevel {
    background: rgba(56, 189, 248, 0.36);
  }
  .tab-play.is-active {
    color: #f8fafc;
  }
  .tab-play.is-active .dock-bevel {
    background: linear-gradient(90deg, #00e5ff 0%, #10b981 100%);
  }
  .tab-play.is-active .dock-face {
    background: linear-gradient(135deg, rgba(14, 116, 144, 0.96) 0%, rgba(6, 95, 70, 0.96) 100%);
  }
  .tab-play:hover:not(.is-active) {
    color: #e2e8f0;
  }
  .tab-play:hover .dock-bevel {
    background: linear-gradient(90deg, #38bdf8 0%, #34d399 100%);
  }

  .dock-content {
    position: relative;
    z-index: 2;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    padding: 0 14px;
    max-width: 100%;
    pointer-events: none;
  }

  .tab-training .dock-content {
    padding: 0 16px 0 10px;
  }

  .tab-play .dock-content {
    padding: 0 12px 0 18px;
  }

  .dock-label-raised {
    font-family: 'Teko', 'Orbitron', sans-serif;
    font-size: 1.28rem;
    font-weight: 700;
    letter-spacing: 0.04em;
    line-height: 1;
    white-space: nowrap;
    text-transform: uppercase;
  }

  .hero-content {
    display: inline-flex;
    align-items: center;
    gap: 8px;
  }

  .dock-label-hero {
    font-family: 'Teko', 'Orbitron', sans-serif;
    font-size: 1.72rem;
    font-weight: 800;
    letter-spacing: 0.06em;
    line-height: 1;
    text-transform: uppercase;
  }

  .icon-wrap {
    display: inline-flex;
    align-items: center;
    justify-content: center;
  }

  .dock-badge {
    position: absolute;
    top: -6px;
    right: -1px;
    min-width: 16px;
    height: 16px;
    padding: 0 4px;
    border-radius: 999px;
    background: #10b981;
    color: #03150e;
    font-size: 0.62rem;
    font-weight: 900;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    border: 1px solid #04121b;
  }

  @media (max-width: 960px) and (max-height: 540px),
    (max-width: 960px),
    (max-height: 500px) and (pointer: coarse) {
    .bottom-dock {
      --slant-base: 8px;
      --slant-mid: 9px;
      --slant-hero: 11px;
      --h-base: 36px;
      --h-mid: 43px;
      --h-hero: 50px;
    }

    .tab-training {
      min-width: 108px;
      flex: 1.85 1 0;
    }

    .tier-base {
      min-width: 34px;
      flex: 0.72 1 0;
    }

    .tab-campaign {
      min-width: 78px;
      flex: 1.28 1 0;
    }

    .tab-play {
      min-width: 96px;
      flex: 1.65 1 0;
    }

    .dock-content {
      padding: 0 8px;
    }

    .tab-training .dock-content {
      padding: 0 12px 0 8px;
    }

    .tab-campaign .dock-content {
      padding: 0 11px;
    }

    .tab-play .dock-content {
      padding: 0 10px 0 14px;
    }

    .dock-label-raised {
      font-family: 'Rajdhani', 'Inter', system-ui, sans-serif;
      font-size: 0.76rem;
      font-weight: 800;
      letter-spacing: 0.02em;
    }

    .dock-label-hero {
      font-size: 1.32rem;
    }

    .hero-content {
      gap: 5px;
    }

    .dock-tab {
      touch-action: manipulation;
    }
  }
</style>
