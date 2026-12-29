<script lang="ts">
  import { gameUI, type GamepadBindConfig } from '../../state/gameUI.svelte.js';
  import { soundFX } from '../../../audio/SoundFX.js';
  import SettingsControlsKeyboard from './SettingsControlsKeyboard.svelte';
  import SettingsControlsGamepad from './SettingsControlsGamepad.svelte';
  import SettingsControlsTouch from './SettingsControlsTouch.svelte';

  const {
    rebindingAction,
    rebindingGamepadAction,
    connectedGamepadName,
    onStartRebind,
    onStartGamepadRebind,
    onResetGamepad
  }: {
    rebindingAction: string | null;
    rebindingGamepadAction: keyof GamepadBindConfig | null;
    connectedGamepadName: string | null;
    onStartRebind: (action: string) => void;
    onStartGamepadRebind: (action: keyof GamepadBindConfig) => void;
    onResetGamepad: () => void;
  } = $props();

  function handleResetControls() {
    soundFX.playUIClick();
    gameUI.resetKeybinds();
  }
</script>

<div class="tab-pane">
  <div class="section-header-row">
    <h3 class="section-heading">Configuración de Controles</h3>
    {#if rebindingAction}
      <span class="pulse-rebinding"
        >Presiona una tecla o click del ratón (Esc para cancelar)...</span
      >
    {/if}
  </div>

  {#if gameUI.lastKeybindSwapNotice}
    <div class="swap-notice-pill">{gameUI.lastKeybindSwapNotice}</div>
  {/if}

  <div class="controls-subtabs" role="tablist" aria-label="Subsecciones de Controles">
    <button
      type="button"
      role="tab"
      data-testid="controls-subtab-keyboard"
      aria-selected={gameUI.activeControlsSubTab === 'keyboard'}
      class="controls-subtab-btn"
      class:active={gameUI.activeControlsSubTab === 'keyboard'}
      onclick={() => {
        soundFX.playUIClick();
        gameUI.setControlsSubTab('keyboard');
      }}
    >
      Teclado y Mouse
    </button>
    <button
      type="button"
      role="tab"
      data-testid="controls-subtab-gamepad"
      aria-selected={gameUI.activeControlsSubTab === 'gamepad'}
      class="controls-subtab-btn"
      class:active={gameUI.activeControlsSubTab === 'gamepad'}
      onclick={() => {
        soundFX.playUIClick();
        gameUI.setControlsSubTab('gamepad');
      }}
    >
      Mando / Control
    </button>
    <button
      type="button"
      role="tab"
      data-testid="controls-subtab-touch"
      aria-selected={gameUI.activeControlsSubTab === 'touch'}
      class="controls-subtab-btn"
      class:active={gameUI.activeControlsSubTab === 'touch'}
      onclick={() => {
        soundFX.playUIClick();
        gameUI.setControlsSubTab('touch');
      }}
    >
      Control Táctil
    </button>
  </div>

  <div class="controls-scroll-area">
    {#if gameUI.activeControlsSubTab === 'keyboard'}
      <SettingsControlsKeyboard {rebindingAction} {onStartRebind} />
    {:else if gameUI.activeControlsSubTab === 'gamepad'}
      <SettingsControlsGamepad
        {rebindingGamepadAction}
        {connectedGamepadName}
        {onStartGamepadRebind}
        {onResetGamepad}
      />
    {:else}
      <SettingsControlsTouch />
    {/if}
  </div>

  <div class="pane-footer">
    <button type="button" class="btn-reset" onclick={handleResetControls}>
      ↺ Restablecer controles por defecto
    </button>
  </div>
</div>
