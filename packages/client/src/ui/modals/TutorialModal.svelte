<script lang="ts">
  import { gameUI } from '../state/gameUI.svelte.js';
  import { soundFX } from '../../audio/SoundFX.js';
  import TutorialPlayableStage from '../components/TutorialPlayableStage.svelte';
  import {
    buildTutorialControlSummary,
    type TutorialControlMode
  } from '../components/tutorialControls.js';

  interface Props {
    isOpen: boolean;
    onClose: () => void;
  }

  const { isOpen = false, onClose }: Props = $props();

  const PLAYABLE_DRILLS = [
    { id: 'move', shortLabel: 'Mover', title: 'Control y Desplazamiento' },
    { id: 'kick', shortLabel: 'Patear', title: 'Control y Disparo Directo' },
    { id: 'turbo', shortLabel: 'Turbo', title: 'Aceleración y Estamina' },
    { id: 'dash', shortLabel: 'Dash', title: 'Impulso Explosivo y Regate' },
    { id: 'magnus', shortLabel: 'Magnus', title: 'Curva Magnus y Gol' }
  ] as const;

  const TOTAL_DRILLS = PLAYABLE_DRILLS.length;

  let currentDrill = $state(0);
  let completedDrills = $state<boolean[]>([false, false, false, false, false]);
  let showControlsSheet = $state(false);
  let controlMode = $state<TutorialControlMode>(
    gameUI.isGamepadActive ? 'gamepad' : gameUI.isMobileLayout ? 'mobile' : 'pc'
  );
  let wasOpen = false;
  let autoAdvanceTimer: ReturnType<typeof setTimeout> | null = null;

  const activeDrill = $derived(PLAYABLE_DRILLS[currentDrill] ?? PLAYABLE_DRILLS[0]!);
  const controlSummary = $derived(
    buildTutorialControlSummary(gameUI.keybinds, gameUI.settings.gamepadBinds)
  );
  const isMobileView = $derived(gameUI.isMobileLayout || controlMode === 'mobile');

  $effect(() => {
    if (isOpen && !wasOpen) {
      currentDrill = 0;
      completedDrills = [false, false, false, false, false];
      showControlsSheet = false;
      controlMode = gameUI.isGamepadActive ? 'gamepad' : gameUI.isMobileLayout ? 'mobile' : 'pc';
    }
    wasOpen = isOpen;
    return () => {
      if (autoAdvanceTimer) {
        clearTimeout(autoAdvanceTimer);
        autoAdvanceTimer = null;
      }
    };
  });

  function clearAutoAdvance(): void {
    if (autoAdvanceTimer) {
      clearTimeout(autoAdvanceTimer);
      autoAdvanceTimer = null;
    }
  }

  function selectDrill(index: number): void {
    if (index < 0 || index >= TOTAL_DRILLS || index === currentDrill) return;
    clearAutoAdvance();
    soundFX.playUIClick();
    showControlsSheet = false;
    currentDrill = index;
  }

  function selectControlMode(mode: TutorialControlMode): void {
    if (mode === controlMode) return;
    soundFX.playUIClick();
    controlMode = mode;
  }

  function toggleControlsSheet(): void {
    soundFX.playUIClick();
    showControlsSheet = !showControlsSheet;
  }

  function handleDrillComplete(drillIdx: number): void {
    const next = [...completedDrills];
    next[drillIdx] = true;
    completedDrills = next;

    clearAutoAdvance();
    if (drillIdx < TOTAL_DRILLS - 1) {
      autoAdvanceTimer = setTimeout(() => {
        if (isOpen && !showControlsSheet && currentDrill === drillIdx) {
          currentDrill = drillIdx + 1;
        }
      }, 950);
    }
  }

  function goPrev(): void {
    clearAutoAdvance();
    if (currentDrill > 0) {
      soundFX.playUIClick();
      currentDrill--;
    }
  }

  function goNext(): void {
    clearAutoAdvance();
    soundFX.playUIClick();
    if (showControlsSheet) {
      showControlsSheet = false;
      return;
    }
    if (currentDrill < TOTAL_DRILLS - 1) {
      currentDrill++;
    } else {
      handleFinish();
    }
  }

  function handleFinish(): void {
    clearAutoAdvance();
    soundFX.playUIClick();
    currentDrill = 0;
    showControlsSheet = false;
    onClose();
  }
</script>

{#if isOpen}
  <!-- svelte-ignore a11y_no_static_element_interactions -->
  <div
    class="tutorial-backdrop"
    data-testid="tutorial-modal"
    role="dialog"
    aria-modal="true"
    tabindex="-1"
    aria-label="Tutorial interactivo de LegacyX-GO"
    onkeydown={(e) => {
      if (e.key === 'Escape') {
        if (showControlsSheet) showControlsSheet = false;
        else handleFinish();
      }
    }}
  >
    <div class="tutorial-card-shell">
      <header class="tutorial-header">
        <div class="tutorial-title-wrap">
          <div class="tutorial-meta-row">
            <span class="tutorial-badge"
              >PRÁCTICA EN CANCHA · {currentDrill + 1}/{TOTAL_DRILLS}</span
            >
            {#if isMobileView}
              <span class="tutorial-device-pill">MÓVIL</span>
            {/if}
          </div>
          <h2 class="tutorial-heading">{activeDrill.title}</h2>
        </div>

        <div class="header-actions-group">
          <button
            type="button"
            class="controls-toggle-btn"
            class:is-open={showControlsSheet}
            data-testid="btn-tutorial-controls-toggle"
            onclick={toggleControlsSheet}
          >
            {showControlsSheet ? 'Volver a cancha' : 'Controles'}
          </button>

          <button
            type="button"
            class="tutorial-close-btn"
            data-testid="btn-tutorial-skip"
            onclick={handleFinish}
            aria-label="Saltar tutorial"
          >
            ✕
          </button>
        </div>
      </header>

      <div class="tutorial-subbar">
        <nav class="step-tabs-rail" aria-label="Ejercicios del tutorial">
          {#each PLAYABLE_DRILLS as drill, idx (drill.id)}
            <button
              type="button"
              class="step-tab-pill"
              class:is-active={!showControlsSheet && currentDrill === idx}
              class:is-done={completedDrills[idx]}
              onclick={() => selectDrill(idx)}
            >
              <span class="tab-num">{completedDrills[idx] ? '✓' : idx + 1}</span>
              <span class="tab-label">{drill.shortLabel}</span>
            </button>
          {/each}
        </nav>

        <div class="mode-switcher" role="tablist" aria-label="Esquema de controles">
          <button
            type="button"
            role="tab"
            aria-selected={controlMode === 'pc'}
            data-testid="tutorial-mode-pc"
            class="mode-btn"
            class:is-selected={controlMode === 'pc'}
            onclick={() => selectControlMode('pc')}
          >
            PC
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={controlMode === 'mobile'}
            data-testid="tutorial-mode-mobile"
            class="mode-btn"
            class:is-selected={controlMode === 'mobile'}
            onclick={() => selectControlMode('mobile')}
          >
            Móvil
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={controlMode === 'gamepad'}
            data-testid="tutorial-mode-gamepad"
            class="mode-btn"
            class:is-selected={controlMode === 'gamepad'}
            onclick={() => selectControlMode('gamepad')}
          >
            Mando
          </button>
        </div>
      </div>

      <div class="tutorial-body" data-testid="tutorial-step-controls">
        {#if !showControlsSheet}
          <TutorialPlayableStage
            drillIndex={currentDrill}
            {controlMode}
            keys={controlSummary}
            onDrillComplete={handleDrillComplete}
          />
        {:else}
          <div class="controls-sheet-grid" data-testid="tutorial-controls-sheet">
            <div class="sheet-card">
              <h3 class="sheet-title">Teclado (PC)</h3>
              <div class="sheet-rows">
                <div class="sheet-row">
                  <span>Mover</span><kbd
                    >{controlSummary.pc.up.label}
                    {controlSummary.pc.left.label}
                    {controlSummary.pc.down.label}
                    {controlSummary.pc.right.label}</kbd
                  >
                </div>
                <div class="sheet-row">
                  <span>Patear</span><kbd>{controlSummary.pc.kick.label}</kbd>
                </div>
                <div class="sheet-row">
                  <span>Turbo · Estamina</span><kbd>{controlSummary.pc.turbo.label}</kbd>
                </div>
                <div class="sheet-row">
                  <span>Dash · Impulso</span><kbd>{controlSummary.pc.dash.label}</kbd>
                </div>
                <div class="sheet-row">
                  <span>Curva Magnus</span><kbd
                    >{controlSummary.pc.curveLeft.label} / {controlSummary.pc.curveRight.label}</kbd
                  >
                </div>
                <div class="sheet-row">
                  <span>Cámara al Balón</span><kbd>{controlSummary.pc.focusBall.label}</kbd>
                </div>
                <div class="sheet-row">
                  <span>Pausa · Menú · Chat</span><kbd
                    >{controlSummary.pc.pause.label} · {controlSummary.pc.menu.label} · {controlSummary
                      .pc.chat.label}</kbd
                  >
                </div>
              </div>
            </div>

            <div class="sheet-card">
              <h3 class="sheet-title">{controlMode === 'gamepad' ? 'Mando' : 'Móvil y Mando'}</h3>
              <div class="sheet-rows">
                <div class="sheet-row"><span>Joystick Izquierdo 360°</span><kbd>Mover</kbd></div>
                <div class="sheet-row">
                  <span>Patear</span><kbd>{controlSummary.gamepad.kick.label}</kbd>
                </div>
                <div class="sheet-row">
                  <span>Turbo · Estamina</span><kbd>{controlSummary.gamepad.turbo.label}</kbd>
                </div>
                <div class="sheet-row">
                  <span>Dash · Impulso</span><kbd>{controlSummary.gamepad.dash.label}</kbd>
                </div>
                <div class="sheet-row">
                  <span>Curva Magnus</span><kbd
                    >{controlSummary.gamepad.curveLeft.label} / {controlSummary.gamepad.curveRight
                      .label}</kbd
                  >
                </div>
                <div class="sheet-row">
                  <span>Cámara al Balón</span><kbd>{controlSummary.gamepad.focusBall.label}</kbd>
                </div>
              </div>
            </div>
          </div>
        {/if}
      </div>

      <footer class="tutorial-footer">
        <button type="button" class="tut-btn-ghost" onclick={handleFinish}> Saltar </button>

        <div class="tut-nav-group">
          {#if !showControlsSheet && currentDrill > 0}
            <button type="button" class="tut-btn-sec" onclick={goPrev}>Anterior</button>
          {/if}
          <button
            type="button"
            class="tut-btn-prim"
            data-testid="btn-tutorial-next"
            onclick={goNext}
          >
            {showControlsSheet
              ? 'Probar en cancha'
              : currentDrill === TOTAL_DRILLS - 1
                ? '¡Listo!'
                : 'Siguiente'}
          </button>
        </div>
      </footer>
    </div>
  </div>
{/if}

<style>
  .tutorial-backdrop {
    position: fixed;
    inset: 0;
    z-index: 80;
    background: rgba(4, 8, 16, 0.9);
    display: flex;
    align-items: center;
    justify-content: center;
    padding: max(0.5rem, env(safe-area-inset-top)) max(0.5rem, env(safe-area-inset-right))
      max(0.5rem, env(safe-area-inset-bottom)) max(0.5rem, env(safe-area-inset-left));
    box-sizing: border-box;
    overflow: hidden;
  }

  .tutorial-card-shell {
    width: min(860px, 96vw);
    max-height: calc(100dvh - 1rem);
    background: #0c1322;
    border: 1px solid rgba(0, 229, 255, 0.42);
    border-radius: 12px;
    display: flex;
    flex-direction: column;
    overflow: hidden;
  }

  .tutorial-header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.65rem;
    padding: 0.62rem 0.9rem;
    border-bottom: 1px solid rgba(56, 189, 248, 0.16);
    background: #080d18;
    flex-shrink: 0;
  }

  .tutorial-title-wrap {
    display: flex;
    flex-direction: column;
    gap: 0.15rem;
    min-width: 0;
  }

  .tutorial-meta-row {
    display: flex;
    align-items: center;
    gap: 0.4rem;
  }

  .tutorial-badge {
    font-family: 'JetBrains Mono', monospace;
    font-size: 0.64rem;
    font-weight: 800;
    color: #00e5ff;
    letter-spacing: 0.06em;
  }

  .tutorial-device-pill {
    font-size: 0.6rem;
    font-weight: 800;
    padding: 0.08rem 0.38rem;
    border-radius: 999px;
    background: rgba(34, 197, 94, 0.16);
    color: #86efac;
  }

  .tutorial-heading {
    margin: 0;
    font-family: 'Space Grotesk', system-ui, sans-serif;
    font-size: 1rem;
    font-weight: 800;
    color: #f8fafc;
  }

  .header-actions-group {
    display: flex;
    align-items: center;
    gap: 0.45rem;
    flex-shrink: 0;
  }

  .controls-toggle-btn {
    padding: 0.3rem 0.68rem;
    border-radius: 7px;
    border: 1px solid rgba(56, 189, 248, 0.35);
    background: rgba(15, 23, 42, 0.9);
    color: #bae6fd;
    font-size: 0.72rem;
    font-weight: 700;
    cursor: pointer;
  }

  .controls-toggle-btn.is-open {
    border-color: #00e5ff;
    background: rgba(0, 229, 255, 0.18);
    color: #ffffff;
  }

  .tutorial-close-btn {
    width: 30px;
    height: 30px;
    border-radius: 7px;
    border: 1px solid rgba(148, 163, 184, 0.3);
    background: rgba(15, 23, 42, 0.88);
    color: #cbd5e1;
    font-weight: 800;
    cursor: pointer;
  }

  .tutorial-subbar {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.6rem;
    padding: 0.45rem 0.9rem;
    background: rgba(10, 16, 28, 0.96);
    border-bottom: 1px solid rgba(148, 163, 184, 0.14);
    flex-wrap: wrap;
    flex-shrink: 0;
  }

  .step-tabs-rail {
    display: flex;
    align-items: center;
    gap: 0.32rem;
    overflow-x: auto;
  }

  .step-tab-pill {
    display: inline-flex;
    align-items: center;
    gap: 0.3rem;
    padding: 0.24rem 0.54rem;
    border-radius: 999px;
    border: 1px solid rgba(148, 163, 184, 0.24);
    background: rgba(15, 23, 42, 0.72);
    color: #94a3b8;
    font-size: 0.72rem;
    font-weight: 700;
    cursor: pointer;
    white-space: nowrap;
  }

  .step-tab-pill.is-done {
    border-color: rgba(34, 197, 94, 0.48);
    color: #86efac;
  }

  .step-tab-pill.is-active {
    border-color: #00e5ff;
    background: rgba(0, 229, 255, 0.18);
    color: #f8fafc;
  }

  .tab-num {
    width: 16px;
    height: 16px;
    border-radius: 999px;
    background: rgba(255, 255, 255, 0.1);
    display: inline-flex;
    align-items: center;
    justify-content: center;
    font-size: 0.65rem;
    font-weight: 800;
  }

  .mode-switcher {
    display: inline-flex;
    border-radius: 8px;
    padding: 2px;
    background: #080d18;
    border: 1px solid rgba(148, 163, 184, 0.22);
    gap: 2px;
  }

  .mode-btn {
    padding: 0.2rem 0.55rem;
    border-radius: 6px;
    border: none;
    background: transparent;
    color: #94a3b8;
    font-size: 0.7rem;
    font-weight: 700;
    cursor: pointer;
  }

  .mode-btn.is-selected {
    background: rgba(0, 229, 255, 0.22);
    color: #ffffff;
  }

  .tutorial-body {
    flex: 1;
    min-height: 0;
    overflow-y: auto;
    padding: 0.65rem 0.9rem;
    display: flex;
    flex-direction: column;
  }

  .controls-sheet-grid {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 0.75rem;
  }

  .sheet-card {
    padding: 0.75rem;
    border-radius: 10px;
    background: rgba(15, 23, 42, 0.92);
    border: 1px solid rgba(56, 189, 248, 0.2);
    display: flex;
    flex-direction: column;
    gap: 0.5rem;
  }

  .sheet-title {
    margin: 0;
    font-family: 'Space Grotesk', system-ui, sans-serif;
    font-size: 0.8rem;
    font-weight: 800;
    color: #00e5ff;
    text-transform: uppercase;
    letter-spacing: 0.04em;
  }

  .sheet-rows {
    display: flex;
    flex-direction: column;
    gap: 0.38rem;
  }

  .sheet-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.5rem;
    font-size: 0.76rem;
    color: #cbd5e1;
  }

  .sheet-row kbd {
    font-family: 'JetBrains Mono', monospace;
    font-size: 0.7rem;
    font-weight: 700;
    padding: 0.16rem 0.45rem;
    border-radius: 6px;
    background: #1e293b;
    border: 1px solid rgba(148, 163, 184, 0.35);
    color: #f8fafc;
    white-space: nowrap;
  }

  .tutorial-footer {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.6rem;
    padding: 0.55rem 0.9rem;
    border-top: 1px solid rgba(56, 189, 248, 0.16);
    background: #080d18;
    flex-shrink: 0;
  }

  .tut-nav-group {
    display: flex;
    align-items: center;
    gap: 0.45rem;
  }

  .tut-btn-ghost {
    padding: 0.36rem 0.75rem;
    border-radius: 7px;
    border: 1px solid rgba(148, 163, 184, 0.28);
    background: transparent;
    color: #94a3b8;
    font-size: 0.75rem;
    font-weight: 700;
    cursor: pointer;
  }

  .tut-btn-sec {
    padding: 0.38rem 0.8rem;
    border-radius: 7px;
    border: 1px solid rgba(56, 189, 248, 0.35);
    background: rgba(15, 23, 42, 0.9);
    color: #e2e8f0;
    font-size: 0.76rem;
    font-weight: 700;
    cursor: pointer;
  }

  .tut-btn-prim {
    padding: 0.4rem 0.95rem;
    border-radius: 7px;
    border: 1px solid #38bdf8;
    background: #0284c7;
    color: #ffffff;
    font-size: 0.76rem;
    font-weight: 800;
    cursor: pointer;
  }

  @media (max-width: 680px) {
    .controls-sheet-grid {
      grid-template-columns: 1fr;
    }
    .tutorial-heading {
      font-size: 0.88rem;
    }
  }
</style>
