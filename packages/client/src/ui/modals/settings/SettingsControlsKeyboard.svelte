<script lang="ts">
  import { gameUI, formatKeybindCode } from '../../state/gameUI.svelte.js';
  import { soundFX } from '../../../audio/SoundFX.js';
  import { tooltip } from '../../actions/tooltip.js';

  const {
    rebindingAction,
    onStartRebind
  }: {
    rebindingAction: string | null;
    onStartRebind: (action: string) => void;
  } = $props();

  function startRebind(action: string) {
    onStartRebind(action);
  }

  function setMovementMode(mode: 'keyboard' | 'mouse') {
    soundFX.playUIClick();
    gameUI.settings.movementMode = mode;
    if (mode === 'mouse') {
      gameUI.remapKey('kick', 'Mouse0');
    } else {
      gameUI.remapKey('kick', 'Space');
    }
    gameUI.saveSettings();
  }

  function getKeyLabel(codes: string[] | undefined): string {
    if (!codes || codes.length === 0) return 'Sin asignar';
    return formatKeybindCode(codes[0]!) || 'Sin asignar';
  }
</script>

<!-- Selector de Modo de Movimiento (Teclado vs Ratón 360°) -->
<div class="controls-card movement-mode-card">
  <div class="movement-mode-header">
    <div>
      <h4 class="card-title">Modo de Movimiento</h4>
      <small class="bind-hint">
        {#if gameUI.settings.movementMode === 'mouse'}
          Dirección continua 360° hacia el puntero con zona muerta central (6 px). Puedes asignar
          acciones a Click Izquierdo, Central o Derecho.
        {:else}
          Desplazamiento direccional clásico mediante teclado (WASD o Flechas).
        {/if}
      </small>
    </div>
    <div class="segmented-pills">
      <button
        type="button"
        class="seg-pill"
        class:active={gameUI.settings.movementMode === 'keyboard'}
        onclick={() => setMovementMode('keyboard')}
      >
        Teclado
      </button>
      <button
        type="button"
        class="seg-pill"
        class:active={gameUI.settings.movementMode === 'mouse'}
        onclick={() => setMovementMode('mouse')}
      >
        Ratón (Seguir Puntero)
      </button>
    </div>
  </div>
</div>

<!-- Desplazamiento y Movimiento -->
<div class="controls-card" class:dimmed-controls={gameUI.settings.movementMode === 'mouse'}>
  <h4 class="card-title">
    Desplazamiento y Movimiento
    {#if gameUI.settings.movementMode === 'mouse'}
      <span class="card-mode-tag">CONTROLADO POR PUNTERO 360°</span>
    {/if}
  </h4>
  <div class="grid-2col">
    <div class="bind-row">
      <span class="bind-name">Arriba</span>
      <button
        type="button"
        class="key-badge"
        class:rebinding={rebindingAction === 'up'}
        onmousedown={(e) => {
          if (rebindingAction !== 'up') e.stopPropagation();
        }}
        onclick={() => {
          if (rebindingAction !== 'up') startRebind('up');
        }}
      >
        {rebindingAction === 'up' ? '...' : getKeyLabel(gameUI.keybinds.up)}
      </button>
    </div>
    <div class="bind-row">
      <span class="bind-name">Abajo</span>
      <button
        type="button"
        class="key-badge"
        class:rebinding={rebindingAction === 'down'}
        onmousedown={(e) => {
          if (rebindingAction !== 'down') e.stopPropagation();
        }}
        onclick={() => {
          if (rebindingAction !== 'down') startRebind('down');
        }}
      >
        {rebindingAction === 'down' ? '...' : getKeyLabel(gameUI.keybinds.down)}
      </button>
    </div>
    <div class="bind-row">
      <span class="bind-name">Izquierda</span>
      <button
        type="button"
        class="key-badge"
        class:rebinding={rebindingAction === 'left'}
        onmousedown={(e) => {
          if (rebindingAction !== 'left') e.stopPropagation();
        }}
        onclick={() => {
          if (rebindingAction !== 'left') startRebind('left');
        }}
      >
        {rebindingAction === 'left' ? '...' : getKeyLabel(gameUI.keybinds.left)}
      </button>
    </div>
    <div class="bind-row">
      <span class="bind-name">Derecha</span>
      <button
        type="button"
        class="key-badge"
        class:rebinding={rebindingAction === 'right'}
        onmousedown={(e) => {
          if (rebindingAction !== 'right') e.stopPropagation();
        }}
        onclick={() => {
          if (rebindingAction !== 'right') startRebind('right');
        }}
      >
        {rebindingAction === 'right' ? '...' : getKeyLabel(gameUI.keybinds.right)}
      </button>
    </div>
  </div>
</div>

<!-- Acciones Principales y Disparo -->
<div class="controls-card">
  <h4 class="card-title">Acciones Principales y Disparo</h4>
  <div class="grid-2col">
    <div class="bind-row">
      <div>
        <span class="bind-name">Patear / Remate</span>
        <small class="bind-hint">Contacto balístico o pase (admite Click)</small>
      </div>
      <button
        type="button"
        class="key-badge"
        class:rebinding={rebindingAction === 'kick'}
        onmousedown={(e) => {
          if (rebindingAction !== 'kick') e.stopPropagation();
        }}
        onclick={() => {
          if (rebindingAction !== 'kick') startRebind('kick');
        }}
      >
        {rebindingAction === 'kick' ? '...' : getKeyLabel(gameUI.keybinds.kick)}
      </button>
    </div>

    <div class="bind-row">
      <div>
        <span class="bind-name">Turbo / Sprint</span>
        <small class="bind-hint">Velocidad extra constante</small>
      </div>
      <button
        type="button"
        class="key-badge"
        class:rebinding={rebindingAction === 'turbo'}
        onmousedown={(e) => {
          if (rebindingAction !== 'turbo') e.stopPropagation();
        }}
        onclick={() => {
          if (rebindingAction !== 'turbo') startRebind('turbo');
        }}
      >
        {rebindingAction === 'turbo' ? '...' : getKeyLabel(gameUI.keybinds.turbo)}
      </button>
    </div>

    <div class="bind-row">
      <div>
        <span class="bind-name">Dash (Impulso)</span>
        <small class="bind-hint">Impulso explosivo con Estela</small>
      </div>
      <button
        type="button"
        class="key-badge"
        class:rebinding={rebindingAction === 'dash'}
        onmousedown={(e) => {
          if (rebindingAction !== 'dash') e.stopPropagation();
        }}
        onclick={() => {
          if (rebindingAction !== 'dash') startRebind('dash');
        }}
      >
        {rebindingAction === 'dash' ? '...' : getKeyLabel(gameUI.keybinds.dash)}
      </button>
    </div>

    <div class="bind-row">
      <div>
        <span class="bind-name">Enfocar Balón (Mantener)</span>
        <small class="bind-hint">Centra la cámara en el balón</small>
      </div>
      <button
        type="button"
        class="key-badge"
        class:rebinding={rebindingAction === 'focusBall'}
        onmousedown={(e) => {
          if (rebindingAction !== 'focusBall') e.stopPropagation();
        }}
        onclick={() => {
          if (rebindingAction !== 'focusBall') startRebind('focusBall');
        }}
      >
        {rebindingAction === 'focusBall' ? '...' : getKeyLabel(gameUI.keybinds.focusBall)}
      </button>
    </div>

    <div class="bind-row">
      <div>
        <span class="bind-name">Curva Magnus Izquierda</span>
        <small class="bind-hint">Efecto con giro antihorario</small>
      </div>
      <button
        type="button"
        class="key-badge"
        class:rebinding={rebindingAction === 'curveLeft'}
        onmousedown={(e) => {
          if (rebindingAction !== 'curveLeft') e.stopPropagation();
        }}
        onclick={() => {
          if (rebindingAction !== 'curveLeft') startRebind('curveLeft');
        }}
      >
        {rebindingAction === 'curveLeft' ? '...' : getKeyLabel(gameUI.keybinds.curveLeft)}
      </button>
    </div>

    <div class="bind-row">
      <div>
        <span class="bind-name">Curva Magnus Derecha</span>
        <small class="bind-hint">Efecto con giro horario</small>
      </div>
      <button
        type="button"
        class="key-badge"
        class:rebinding={rebindingAction === 'curveRight'}
        onmousedown={(e) => {
          if (rebindingAction !== 'curveRight') e.stopPropagation();
        }}
        onclick={() => {
          if (rebindingAction !== 'curveRight') startRebind('curveRight');
        }}
      >
        {rebindingAction === 'curveRight' ? '...' : getKeyLabel(gameUI.keybinds.curveRight)}
      </button>
    </div>
  </div>
</div>

<!-- Subsección: Interacción con la interfaz -->
<div class="controls-card">
  <h4 class="card-title">Interacción con la interfaz</h4>
  <div class="grid-2col">
    <div class="bind-row">
      <div>
        <span class="bind-name">Pausar partida</span>
        <small class="bind-hint">Congelar o reanudar el juego</small>
      </div>
      <button
        type="button"
        class="key-badge"
        class:rebinding={rebindingAction === 'pause'}
        onmousedown={(e) => {
          if (rebindingAction !== 'pause') e.stopPropagation();
        }}
        onclick={() => {
          if (rebindingAction !== 'pause') startRebind('pause');
        }}
      >
        {rebindingAction === 'pause' ? '...' : getKeyLabel(gameUI.keybinds.pause)}
      </button>
    </div>

    <div class="bind-row">
      <div>
        <span class="bind-name">Abrir menú / Cancelar</span>
        <small class="bind-hint">Cerrar modales o pausar</small>
      </div>
      <button
        type="button"
        class="key-badge"
        class:rebinding={rebindingAction === 'menu'}
        onmousedown={(e) => {
          if (rebindingAction !== 'menu') e.stopPropagation();
        }}
        onclick={() => {
          if (rebindingAction !== 'menu') startRebind('menu');
        }}
      >
        {rebindingAction === 'menu' ? '...' : getKeyLabel(gameUI.keybinds.menu)}
      </button>
    </div>

    <div class="bind-row">
      <div>
        <span class="bind-name">Interactuar con el chat</span>
        <small class="bind-hint">Abrir o enviar mensajes</small>
      </div>
      <button
        type="button"
        class="key-badge"
        class:rebinding={rebindingAction === 'chat'}
        onmousedown={(e) => {
          if (rebindingAction !== 'chat') e.stopPropagation();
        }}
        onclick={() => {
          if (rebindingAction !== 'chat') startRebind('chat');
        }}
      >
        {rebindingAction === 'chat' ? '...' : getKeyLabel(gameUI.keybinds.chat)}
      </button>
    </div>
  </div>
</div>
