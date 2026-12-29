<script lang="ts">
  import { onMount } from 'svelte';
  import { gameUI, type GamepadBindConfig } from '../state/gameUI.svelte.js';
  import { userProfile } from '../state/userProfile.svelte.js';
  import { mouseButtonToCode } from '../../controllers/InputManager.js';
  import { soundFX } from '../../audio/SoundFX.js';
  import { musicPlayer } from '../../audio/MusicPlayer.svelte.js';
  import { i18nState } from '../../i18n/locale.svelte.js';
  import { bootstrapGameplayI18n } from '../../i18n/gameplayBootstrap.js';

  bootstrapGameplayI18n();
  import { settingsEs } from '../../i18n/namespaces/settings/es.js';
  import type { SupportedLocale } from '../../routing/appRoutes.js';
  import './settings/SettingsModal.css';
  import SettingsControlsTab from './settings/SettingsControlsTab.svelte';
  import SettingsAudioTab from './settings/SettingsAudioTab.svelte';
  import SettingsVideoTab from './settings/SettingsVideoTab.svelte';
  import SettingsVisualTab from './settings/SettingsVisualTab.svelte';
  import SettingsKitsTab from './settings/SettingsKitsTab.svelte';
  import SettingsAvatarTab from './settings/SettingsAvatarTab.svelte';
  import SettingsAccountTab from './settings/SettingsAccountTab.svelte';
  import SettingsSocialTab from './settings/SettingsSocialTab.svelte';
  import SettingsLegalTab from './settings/SettingsLegalTab.svelte';

  type SettingsTab =
    'controls' | 'audio' | 'video' | 'visual' | 'kits' | 'avatar' | 'account' | 'social' | 'legal';

  const LOCALES: readonly SupportedLocale[] = ['es', 'en', 'pt'];
  const st = $derived(i18nState.settings ?? settingsEs);

  let activeTab = $state<SettingsTab>(
    (gameUI.activeSettingsTab as string) === 'club'
      ? 'avatar'
      : (
            [
              'controls',
              'audio',
              'video',
              'visual',
              'kits',
              'avatar',
              'account',
              'social',
              'legal'
            ] as const
          ).includes(gameUI.activeSettingsTab as SettingsTab)
        ? (gameUI.activeSettingsTab as SettingsTab)
        : 'controls'
  );

  let rebindingAction = $state<string | null>(null);
  let rebindingGamepadAction = $state<keyof GamepadBindConfig | null>(null);
  let connectedGamepadName = $state<string | null>(null);
  const gamepadPrevPressed = new Set<number>();

  function switchTab(tab: SettingsTab) {
    soundFX.playUIClick();
    activeTab = tab;
    gameUI.activeSettingsTab = tab as any;
  }

  function handleClose() {
    soundFX.playUIClick();
    gameUI.closeOverlay();
  }

  function handleBackdropClick(e: MouseEvent) {
    if (e.target === e.currentTarget && !rebindingAction) {
      handleClose();
    }
  }

  function startRebind(action: string) {
    soundFX.playUIClick();
    rebindingAction = action;
  }

  function startGamepadRebind(action: keyof GamepadBindConfig) {
    soundFX.playUIClick();
    rebindingAction = null;
    rebindingGamepadAction = rebindingGamepadAction === action ? null : action;
    gamepadPrevPressed.clear();
    if (typeof navigator !== 'undefined' && typeof navigator.getGamepads === 'function') {
      const pads = navigator.getGamepads();
      for (const pad of pads) {
        if (!pad || !pad.connected) continue;
        pad.buttons.forEach((btn, idx) => {
          if (btn?.pressed) gamepadPrevPressed.add(idx);
        });
      }
    }
  }

  function handleResetGamepad() {
    soundFX.playUIClick();
    rebindingGamepadAction = null;
    gameUI.resetGamepadBinds();
  }

  onMount(() => {
    void musicPlayer.refreshTracks();

    const pollPad = () => {
      if (typeof navigator === 'undefined' || typeof navigator.getGamepads !== 'function') return;
      const pads = navigator.getGamepads();
      let activePad: Gamepad | null = null;
      for (const p of pads) {
        if (p && p.connected) {
          activePad = p;
          break;
        }
      }
      connectedGamepadName = activePad ? activePad.id : null;

      if (rebindingGamepadAction && activePad) {
        for (let i = 0; i < activePad.buttons.length; i++) {
          const pressed = Boolean(
            activePad.buttons[i]?.pressed || (activePad.buttons[i]?.value ?? 0) > 0.65
          );
          if (pressed && !gamepadPrevPressed.has(i)) {
            soundFX.playUIClick();
            gameUI.remapGamepadButton(rebindingGamepadAction, `Gamepad${i}`);
            rebindingGamepadAction = null;
            gamepadPrevPressed.add(i);
            break;
          }
          if (!pressed) {
            gamepadPrevPressed.delete(i);
          }
        }
      }
    };

    pollPad();
    const timer = window.setInterval(pollPad, 90);
    window.addEventListener('gamepadconnected', pollPad);
    window.addEventListener('gamepaddisconnected', pollPad);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener('gamepadconnected', pollPad);
      window.removeEventListener('gamepaddisconnected', pollPad);
    };
  });

  function handleKeyDown(e: KeyboardEvent) {
    if (rebindingGamepadAction) {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        rebindingGamepadAction = null;
      }
      return;
    }

    if (rebindingAction) {
      e.preventDefault();
      e.stopPropagation();
      if (e.key === 'Escape') {
        rebindingAction = null;
        return;
      }
      gameUI.remapKey(rebindingAction as any, e.code);
      rebindingAction = null;
      return;
    }

    if (e.key === 'Escape') {
      e.preventDefault();
      handleClose();
      e.stopPropagation();
    }
  }

  function handleWindowMouseDown(e: MouseEvent) {
    if (!rebindingAction) return;
    const code = mouseButtonToCode(e.button);
    if (!code) return;
    e.preventDefault();
    e.stopPropagation();
    gameUI.remapKey(rebindingAction as any, code);
    rebindingAction = null;
  }

  function handleWindowContextMenu(e: MouseEvent) {
    if (rebindingAction) {
      e.preventDefault();
    }
  }
</script>

<svelte:window
  onkeydown={handleKeyDown}
  onmousedown={handleWindowMouseDown}
  oncontextmenu={handleWindowContextMenu}
/>

{#snippet lockBadge()}
  <span
    class="tab-lock-icon"
    aria-label="Solo cuentas registradas"
    title="Exclusivo para cuentas registradas"
  >
    <svg
      viewBox="0 0 24 24"
      width="13"
      height="13"
      fill="none"
      stroke="currentColor"
      stroke-width="2.2"
      stroke-linecap="round"
      stroke-linejoin="round"
      aria-hidden="true"
    >
      <rect x="3" y="11" width="18" height="11" rx="2" ry="2"></rect>
      <path d="M7 11V7a5 5 0 0 1 10 0v4"></path>
    </svg>
  </span>
{/snippet}

<div class="modal-backdrop settings-modal-root" role="presentation" onclick={handleBackdropClick}>
  <div
    class="settings-modal-card"
    role="dialog"
    aria-modal="true"
    aria-labelledby="settings-dialog-title"
  >
    <!-- Panel Izquierdo: Botón Volver integrado + Encabezado y Pestañas -->
    <aside class="tabs-sidebar">
      <div class="sidebar-back-row">
        <button
          type="button"
          class="header-back-btn"
          data-testid="settings-back-btn"
          onclick={handleClose}
          title={st.backBtn}
        >
          <svg
            class="back-arrow-svg"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            stroke-width="2.5"
            stroke-linecap="round"
            stroke-linejoin="round"
          >
            <line x1="19" y1="12" x2="5" y2="12"></line>
            <polyline points="12 19 5 12 12 5"></polyline>
          </svg>
          <span>{st.backBtn}</span>
        </button>
      </div>

      <div class="sidebar-header">
        <span class="settings-icon-box" aria-hidden="true">
          <svg
            viewBox="0 0 24 24"
            width="20"
            height="20"
            fill="none"
            stroke="#00e5ff"
            stroke-width="2"
            stroke-linecap="round"
            stroke-linejoin="round"
          >
            <circle cx="12" cy="12" r="3" />
            <path
              d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9c.26.6.85 1 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"
            />
          </svg>
        </span>
        <div>
          <h2 id="settings-dialog-title" class="main-header">{st.title}</h2>
          <span class="sub-header">{st.languageHint}</span>
        </div>
      </div>

      <div class="settings-lang-block" data-testid="settings-language-switcher">
        <span class="settings-lang-label">{st.languageLabel}</span>
        <div class="settings-lang-pills" role="group" aria-label={st.languageLabel}>
          {#each LOCALES as loc (loc)}
            <button
              type="button"
              class="settings-lang-btn"
              class:active={i18nState.locale === loc}
              data-testid={`settings-lang-${loc}`}
              onclick={() => {
                soundFX.playUIClick();
                i18nState.setLocale(loc);
              }}
            >
              {loc.toUpperCase()}
            </button>
          {/each}
        </div>
      </div>

      <nav class="nav-tabs" aria-label="Pestañas de ajustes">
        <button
          type="button"
          class="tab-btn"
          class:active={activeTab === 'controls'}
          onclick={() => switchTab('controls')}
        >
          <span class="tab-icon" aria-hidden="true">
            <svg
              viewBox="0 0 24 24"
              width="16"
              height="16"
              fill="none"
              stroke="currentColor"
              stroke-width="2"
              stroke-linecap="round"
              stroke-linejoin="round"
            >
              <rect x="2" y="6" width="20" height="12" rx="4" />
              <line x1="6" y1="12" x2="10" y2="12" />
              <line x1="8" y1="10" x2="8" y2="14" />
              <circle cx="15.5" cy="11" r="1" fill="currentColor" />
              <circle cx="18" cy="13" r="1" fill="currentColor" />
            </svg>
          </span>
          <span class="tab-label">{st.tabControls}</span>
        </button>

        <button
          type="button"
          class="tab-btn"
          class:active={activeTab === 'audio'}
          onclick={() => switchTab('audio')}
        >
          <span class="tab-icon" aria-hidden="true">
            <svg
              viewBox="0 0 24 24"
              width="16"
              height="16"
              fill="none"
              stroke="currentColor"
              stroke-width="2"
              stroke-linecap="round"
              stroke-linejoin="round"
            >
              <polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5" />
              <path d="M15.54 8.46a5 5 0 0 1 0 7.07" />
              <path d="M19.07 4.93a10 10 0 0 1 0 14.14" />
            </svg>
          </span>
          <span class="tab-label">{st.tabAudio}</span>
        </button>

        <button
          type="button"
          class="tab-btn"
          class:active={activeTab === 'video'}
          onclick={() => switchTab('video')}
        >
          <span class="tab-icon" aria-hidden="true">
            <svg
              viewBox="0 0 24 24"
              width="16"
              height="16"
              fill="none"
              stroke="currentColor"
              stroke-width="2"
              stroke-linecap="round"
              stroke-linejoin="round"
            >
              <rect x="2" y="3" width="20" height="14" rx="2" />
              <line x1="8" y1="21" x2="16" y2="21" />
              <line x1="12" y1="17" x2="12" y2="21" />
            </svg>
          </span>
          <span class="tab-label">{st.tabVideo}</span>
        </button>

        <button
          type="button"
          class="tab-btn"
          class:active={activeTab === 'visual'}
          class:locked={!userProfile.isAuthenticated}
          onclick={() => switchTab('visual')}
        >
          <span class="tab-icon" aria-hidden="true">
            <svg
              viewBox="0 0 24 24"
              width="16"
              height="16"
              fill="none"
              stroke="currentColor"
              stroke-width="2"
              stroke-linecap="round"
              stroke-linejoin="round"
            >
              <circle cx="12" cy="12" r="9" />
              <path d="M12 3v18" />
              <path d="M3 12h18" />
            </svg>
          </span>
          <span class="tab-label">{st.tabVisual}</span>
          {#if !userProfile.isAuthenticated}
            {@render lockBadge()}
          {/if}
        </button>

        <button
          type="button"
          class="tab-btn"
          class:active={activeTab === 'kits'}
          class:locked={!userProfile.isAuthenticated}
          onclick={() => switchTab('kits')}
        >
          <span class="tab-icon" aria-hidden="true">
            <svg
              viewBox="0 0 24 24"
              width="16"
              height="16"
              fill="none"
              stroke="currentColor"
              stroke-width="2"
              stroke-linecap="round"
              stroke-linejoin="round"
            >
              <path
                d="M20.38 3.46L16 2a4 4 0 0 1-8 0L3.62 3.46a2 2 0 0 0-1.34 2.23l.58 3.47a1 1 0 0 0 .99.84H6v10c0 1.1.9 2 2 2h8a2 2 0 0 0 2-2V10h2.15a1 1 0 0 0 .99-.84l.58-3.47a2 2 0 0 0-1.34-2.23z"
              />
            </svg>
          </span>
          <span class="tab-label">{st.tabKits}</span>
          {#if !userProfile.isAuthenticated}
            {@render lockBadge()}
          {/if}
        </button>

        <button
          type="button"
          class="tab-btn"
          class:active={activeTab === 'avatar'}
          class:locked={!userProfile.isAuthenticated}
          onclick={() => switchTab('avatar')}
        >
          <span class="tab-icon" aria-hidden="true">
            <svg
              viewBox="0 0 24 24"
              width="16"
              height="16"
              fill="none"
              stroke="currentColor"
              stroke-width="2"
              stroke-linecap="round"
              stroke-linejoin="round"
            >
              <circle cx="12" cy="12" r="9" />
              <path d="M8.5 14.5s1.5 2 3.5 2 3.5-2 3.5-2" />
              <line x1="9" y1="9.5" x2="9.01" y2="9.5" />
              <line x1="15" y1="9.5" x2="15.01" y2="9.5" />
            </svg>
          </span>
          <span class="tab-label">{st.tabAvatar}</span>
          {#if !userProfile.isAuthenticated}
            {@render lockBadge()}
          {/if}
        </button>

        <button
          type="button"
          class="tab-btn"
          class:active={activeTab === 'account'}
          class:locked={!userProfile.isAuthenticated}
          onclick={() => switchTab('account')}
        >
          <span class="tab-icon" aria-hidden="true">
            <svg
              viewBox="0 0 24 24"
              width="16"
              height="16"
              fill="none"
              stroke="currentColor"
              stroke-width="2"
              stroke-linecap="round"
              stroke-linejoin="round"
            >
              <path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2" />
              <circle cx="12" cy="7" r="4" />
            </svg>
          </span>
          <span class="tab-label">{st.tabAccount}</span>
          {#if !userProfile.isAuthenticated}
            {@render lockBadge()}
          {/if}
        </button>

        <button
          type="button"
          class="tab-btn"
          class:active={activeTab === 'social'}
          onclick={() => switchTab('social')}
        >
          <span class="tab-icon" aria-hidden="true">
            <svg
              viewBox="0 0 24 24"
              width="16"
              height="16"
              fill="none"
              stroke="currentColor"
              stroke-width="2"
              stroke-linecap="round"
              stroke-linejoin="round"
            >
              <circle cx="18" cy="5" r="3" />
              <circle cx="6" cy="12" r="3" />
              <circle cx="18" cy="19" r="3" />
              <line x1="8.59" y1="13.51" x2="15.42" y2="17.49" />
              <line x1="15.41" y1="6.51" x2="8.59" y2="10.49" />
            </svg>
          </span>
          <span class="tab-label">{st.tabSocial}</span>
        </button>

        <button
          type="button"
          class="tab-btn"
          class:active={activeTab === 'legal'}
          onclick={() => switchTab('legal')}
        >
          <span class="tab-icon" aria-hidden="true">
            <svg
              viewBox="0 0 24 24"
              width="16"
              height="16"
              fill="none"
              stroke="currentColor"
              stroke-width="2"
              stroke-linecap="round"
              stroke-linejoin="round"
            >
              <path d="M12 2l7 4v6c0 5-3.5 8.5-7 10-3.5-1.5-7-5-7-10V6l7-4z" />
              <line x1="12" y1="8" x2="12" y2="12" />
              <line x1="12" y1="16" x2="12.01" y2="16" />
            </svg>
          </span>
          <span class="tab-label">{st.tabLegal}</span>
        </button>
      </nav>
    </aside>

    <!-- Panel Derecho: Scroll independiente para la sección activa -->
    <div class="tab-content" role="region" aria-label="Contenido de la sección seleccionada">
      <!-- ======================================================== -->
      <!-- SECCIÓN 1: CONTROLES                                     -->
      {#if activeTab === 'controls'}
        <SettingsControlsTab
          {rebindingAction}
          {rebindingGamepadAction}
          {connectedGamepadName}
          onStartRebind={startRebind}
          onStartGamepadRebind={startGamepadRebind}
          onResetGamepad={handleResetGamepad}
        />
      {:else if activeTab === 'audio'}
        <SettingsAudioTab />
      {:else if activeTab === 'video'}
        <SettingsVideoTab />
      {:else if activeTab === 'visual'}
        <SettingsVisualTab onClose={handleClose} />
      {:else if activeTab === 'kits'}
        <SettingsKitsTab />
      {:else if activeTab === 'avatar'}
        <SettingsAvatarTab />
      {:else if activeTab === 'account'}
        <SettingsAccountTab onClose={handleClose} />
      {:else if activeTab === 'social'}
        <SettingsSocialTab />
      {:else if activeTab === 'legal'}
        <SettingsLegalTab />
      {/if}
    </div>
  </div>
</div>
