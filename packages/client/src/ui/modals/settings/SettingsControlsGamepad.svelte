<script lang="ts">
  import { gameUI, formatKeybindCode, type GamepadBindConfig } from '../../state/gameUI.svelte.js';

  const {
    rebindingGamepadAction,
    connectedGamepadName,
    onStartGamepadRebind,
    onResetGamepad
  }: {
    rebindingGamepadAction: keyof GamepadBindConfig | null;
    connectedGamepadName: string | null;
    onStartGamepadRebind: (action: keyof GamepadBindConfig) => void;
    onResetGamepad: () => void;
  } = $props();

  const GAMEPAD_BIND_ITEMS: readonly {
    action: keyof GamepadBindConfig;
    label: string;
    hint: string;
  }[] = [
    { action: 'kick', label: 'Patear / Disparar', hint: 'Chute principal o disparo con curva' },
    {
      action: 'dash',
      label: 'Dash Explosivo',
      hint: 'Acelerón instantáneo en la dirección actual'
    },
    { action: 'turbo', label: 'Turbo / Sprint', hint: 'Mantener para aumentar velocidad' },
    { action: 'curveLeft', label: 'Efecto Izq (Curva)', hint: 'Giro antihorario / efecto Magnus' },
    { action: 'curveRight', label: 'Efecto Der (Curva)', hint: 'Giro horario / efecto Magnus' },
    {
      action: 'focusBall',
      label: 'Enfocar Balón',
      hint: 'Centrar cámara momentáneamente en el balón'
    },
    { action: 'pause', label: 'Pausar Partido', hint: 'Solicitar o alternar pausa (admin)' },
    { action: 'menu', label: 'Menú / Alineación', hint: 'Abrir o cerrar panel de equipos' }
  ];

  function startGamepadRebind(action: keyof GamepadBindConfig) {
    onStartGamepadRebind(action);
  }

  function handleResetGamepad() {
    onResetGamepad();
  }

  function getKeyLabel(codes: string[] | undefined): string {
    if (!codes || codes.length === 0) return 'Sin asignar';
    return formatKeybindCode(codes[0]!) || 'Sin asignar';
  }
</script>

<!-- Subsección: Mando / Controlador (Gamepad Plug & Play) -->
<div class="controls-card gamepad-controls-card" data-testid="gamepad-controls-section">
  <div class="gamepad-header-row">
    <div>
      <h4 class="card-title">Mando / Control (Xbox, PlayStation, Genérico)</h4>
      <small class="bind-hint">
        Compatible con Stick Izquierdo 360° y Cruceta D-Pad de forma simultánea con teclado y ratón.
      </small>
    </div>
    <span class="gamepad-status-pill" class:connected={Boolean(connectedGamepadName)}>
      {connectedGamepadName
        ? `Conectado: ${connectedGamepadName.slice(0, 26)}`
        : 'Sin mando detectado'}
    </span>
  </div>

  <div class="gamepad-deadzone-row">
    <div class="setting-copy">
      <span class="setting-title">Zona muerta del Stick Izquierdo (Deadzone)</span>
      <span class="setting-desc"
        >Evita micro-movimientos involuntarios por desgaste del joystick</span
      >
    </div>
    <div class="gamepad-slider-wrap">
      <input
        type="range"
        class="custom-slider"
        min="0.05"
        max="0.4"
        step="0.01"
        style="--val-percent: {Math.round(
          ((gameUI.settings.gamepadDeadzone - 0.05) / 0.35) * 100
        )}%;"
        value={gameUI.settings.gamepadDeadzone}
        oninput={(e) => {
          gameUI.settings.gamepadDeadzone = Number((e.currentTarget as HTMLInputElement).value);
          gameUI.saveSettings();
        }}
      />
      <span class="channel-val">{Math.round(gameUI.settings.gamepadDeadzone * 100)}%</span>
    </div>
  </div>

  <div class="grid-2col">
    {#each GAMEPAD_BIND_ITEMS as gItem (gItem.action)}
      <div class="bind-row">
        <div>
          <span class="bind-name">{gItem.label}</span>
          <small class="bind-hint">{gItem.hint}</small>
        </div>
        <button
          type="button"
          class="key-badge"
          class:rebinding={rebindingGamepadAction === gItem.action}
          data-testid="gamepad-bind-{gItem.action}"
          onclick={() => startGamepadRebind(gItem.action)}
        >
          {rebindingGamepadAction === gItem.action
            ? 'Pulsa botón...'
            : getKeyLabel(gameUI.settings.gamepadBinds[gItem.action])}
        </button>
      </div>
    {/each}
  </div>

  <div class="gamepad-actions-footer">
    <button type="button" class="btn-hud-reset" onclick={handleResetGamepad}>
      ↺ Restaurar botones de mando
    </button>
  </div>
</div>
