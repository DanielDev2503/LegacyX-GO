<script lang="ts">
  import { gameUI, LOBBY_TABS, type LobbyTabType } from '../state/gameUI.svelte.js';
  import { soundFX } from '../../audio/SoundFX.js';

  function selectTab(tab: LobbyTabType) {
    soundFX.playUIClick();
    gameUI.activeLobbyTab = tab;
  }
</script>

<nav class="mobile-rail" aria-label="Navegación móvil del Lobby">
  <div class="rail-tablist" role="tablist" aria-orientation="vertical" aria-label="Secciones del Lobby">
    {#each LOBBY_TABS as tab (tab.id)}
      <button
        type="button"
        role="tab"
        aria-selected={gameUI.activeLobbyTab === tab.id}
        aria-label={tab.label}
        class="rail-tab"
        class:is-active={gameUI.activeLobbyTab === tab.id}
        onclick={() => selectTab(tab.id)}
      >
        <span class="rail-ico" aria-hidden="true">
          {#if tab.id === 'play'}
            <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2.1">
              <circle cx="12" cy="12" r="9"></circle>
              <polygon points="10 8 16 12 10 16 10 8" fill="currentColor"></polygon>
            </svg>
          {:else if tab.id === 'solo'}
            <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2">
              <circle cx="12" cy="8" r="4"></circle>
              <path d="M5 20a7 7 0 0 1 14 0"></path>
            </svg>
          {:else if tab.id === 'club'}
            <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2">
              <path d="M12 3l7 3v6c0 4.5-3 7.8-7 9-4-1.2-7-4.5-7-9V6l7-3z"></path>
            </svg>
          {:else if tab.id === 'shop'}
            <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2">
              <path d="M6 7h12l1 13H5L6 7z"></path>
              <path d="M9 7a3 3 0 0 1 6 0"></path>
            </svg>
          {:else if tab.id === 'ranking'}
            <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2">
              <path d="M8 21h8"></path>
              <path d="M12 17v4"></path>
              <path d="M7 4h10v5a5 5 0 0 1-10 0V4z"></path>
              <path d="M4 5h3v3a3 3 0 0 1-3-3z"></path>
              <path d="M20 5h-3v3a3 3 0 0 0 3-3z"></path>
            </svg>
          {:else}
            <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2">
              <rect x="3" y="5" width="18" height="14" rx="2"></rect>
              <polygon points="10 9 15 12 10 15 10 9" fill="currentColor"></polygon>
            </svg>
          {/if}
        </span>
        <span class="rail-lbl">{tab.shortLabel}</span>
      </button>
    {/each}
  </div>
</nav>

<style>
  .mobile-rail {
    display: none;
  }

  @media (max-width: 960px) and (max-height: 540px),
    (max-width: 960px),
    (max-height: 500px) and (pointer: coarse) {
    .mobile-rail {
      display: flex;
      flex-direction: column;
      min-height: 0;
      min-width: 0;
      height: 100%;
      background: rgba(10, 16, 26, 0.96);
      border: 1px solid rgba(56, 189, 248, 0.24);
      border-radius: 10px;
      padding: 4px;
      box-sizing: border-box;
    }

    .rail-tablist {
      flex: 1;
      min-height: 0;
      display: flex;
      flex-direction: column;
      gap: 3px;
    }

    .rail-tab {
      flex: 1;
      min-height: 0;
      width: 100%;
      padding: 2px;
      border-radius: 7px;
      border: 1px solid transparent;
      background: transparent;
      color: #94a3b8;
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      gap: 2px;
      cursor: pointer;
      touch-action: manipulation;
    }

    .rail-tab:hover {
      color: #e2e8f0;
      background: rgba(255, 255, 255, 0.04);
    }

    .rail-tab.is-active {
      color: #00e5ff;
      background: rgba(0, 229, 255, 0.14);
      border-color: rgba(0, 229, 255, 0.45);
    }

    .rail-ico {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      line-height: 1;
    }

    .rail-lbl {
      font-size: 7.5px;
      font-weight: 800;
      line-height: 1;
      letter-spacing: -0.02em;
      text-transform: uppercase;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
      max-width: 100%;
    }
  }
</style>
