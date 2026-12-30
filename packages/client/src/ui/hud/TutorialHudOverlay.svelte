<script lang="ts">
  import {
    ENGINE_TUTORIAL_STAGES,
    engineTutorialController
  } from '../../game/EngineTutorialController.svelte.js';
  import { buildTutorialControlSummary } from '../components/tutorialControls.js';
  import { gameUI } from '../state/gameUI.svelte.js';
  import { soundFX } from '../../audio/SoundFX.js';
  import LobbyIcons from '../components/LobbyIcons.svelte';
  import { i18nState } from '../../i18n/locale.svelte.js';
  import { accessibleDialog } from '../actions/accessibleDialog.js';

  interface Props {
    onExit: () => void;
    onGoPractice: () => void;
  }

  const { onExit, onGoPractice }: Props = $props();

  let showControlsPopup = $state(false);

  const controlSummary = $derived(
    buildTutorialControlSummary(gameUI.keybinds, gameUI.settings.gamepadBinds)
  );
  const currentStage = $derived(
    ENGINE_TUTORIAL_STAGES[engineTutorialController.stageIndex] ?? ENGINE_TUTORIAL_STAGES[0]!
  );
  const isTouch = $derived(gameUI.isMobileLayout);

  const dynamicPromptChips = $derived.by((): Array<{ text: string; isKey?: boolean }> => {
    const idx = engineTutorialController.stageIndex;
    if (idx === 0) {
      return isTouch
        ? [{ text: 'Joystick 360°', isKey: true }, { text: 'Aros 1 · 2 · 3' }]
        : [
            {
              text: `${controlSummary.pc.up.label} ${controlSummary.pc.left.label} ${controlSummary.pc.down.label} ${controlSummary.pc.right.label}`,
              isKey: true
            },
            { text: 'Aros 1 · 2 · 3' }
          ];
    }
    if (idx === 1) {
      return isTouch
        ? [
            { text: 'Acércate al balón' },
            { text: 'Pulsa PATEAR', isKey: true },
            { text: '→ Portería' }
          ]
        : [
            { text: 'Acércate al balón' },
            { text: controlSummary.pc.kick.label, isKey: true },
            { text: '→ Portería' }
          ];
    }
    if (idx === 2) {
      return isTouch
        ? [
            { text: 'Mantén TURBO + Joystick', isKey: true },
            { text: 'Cruza META antes que el Bot' }
          ]
        : [
            { text: 'Mantén ' + controlSummary.pc.turbo.label, isKey: true },
            { text: '+ Mover → META antes que el Bot' }
          ];
    }
    if (idx === 3) {
      return isTouch
        ? [{ text: 'Pulsa DASH', isKey: true }, { text: 'Desborda al Bot → META' }]
        : [
            { text: 'Pulsa ' + controlSummary.pc.dash.label, isKey: true },
            { text: 'Desborda al Bot → META' }
          ];
    }
    return isTouch
      ? [
          { text: 'Solo 1 toque' },
          { text: '< / > + PATEAR', isKey: true },
          { text: 'Rodea muro → Portería' }
        ]
      : [
          { text: 'Solo 1 toque' },
          {
            text: `${controlSummary.pc.curveLeft.label} / ${controlSummary.pc.curveRight.label} + ${controlSummary.pc.kick.label}`,
            isKey: true
          },
          { text: 'Rodea muro → Portería' }
        ];
  });

  function blurControl(e: MouseEvent) {
    (e.currentTarget as HTMLElement | null)?.blur?.();
  }
</script>

<div class="tutorial-hud-overlay" data-testid="tutorial-hud-overlay">
  <header class="tut-top-banner">
    <div class="tut-stage-info">
      <div class="tut-badge-row">
        <span class="tut-badge"
          >{i18nState.lobby.soloTutorialTitle.toUpperCase()} · {currentStage.index + 1}/5</span
        >
        <span class="tut-title">{currentStage.title}</span>
      </div>
      <div class="tut-pills-row">
        {#each ENGINE_TUTORIAL_STAGES as st (st.id)}
          <button
            type="button"
            tabindex="-1"
            class="tut-step-pill"
            class:is-active={engineTutorialController.stageIndex === st.index}
            class:is-done={engineTutorialController.completedStages[st.index]}
            onclick={(e) => {
              blurControl(e);
              engineTutorialController.selectStage(st.index);
            }}
          >
            <span>{engineTutorialController.completedStages[st.index] ? '✓' : st.index + 1}</span>
            <span class="pill-lbl">{st.shortLabel}</span>
          </button>
        {/each}
      </div>
    </div>

    <div class="tut-controls-banner">
      <span class="tut-obj">{currentStage.objectiveLabel}</span>
      <div class="tut-keycaps">
        {#each dynamicPromptChips as chip}
          {#if chip.isKey}
            <kbd class="tut-kbd">{chip.text}</kbd>
          {:else}
            <span class="tut-step-chip">{chip.text}</span>
          {/if}
        {/each}
      </div>
    </div>

    <div class="tut-actions">
      <button
        type="button"
        tabindex="-1"
        class="tut-act-btn"
        onclick={(e) => {
          blurControl(e);
          soundFX.playUIClick();
          showControlsPopup = !showControlsPopup;
        }}
      >
        Controles
      </button>
      <button
        type="button"
        tabindex="-1"
        class="tut-act-btn"
        title="Repetir etapa"
        onclick={(e) => {
          blurControl(e);
          engineTutorialController.repeatStage();
        }}
      >
        <LobbyIcons name="refresh" size={14} />
        <span class="act-txt">Repetir</span>
      </button>
      <button
        type="button"
        tabindex="-1"
        class="tut-act-btn is-skip"
        onclick={(e) => {
          blurControl(e);
          engineTutorialController.skipStage();
        }}
      >
        Saltar
      </button>
      <button
        type="button"
        tabindex="-1"
        class="tut-act-btn is-exit"
        title="Salir del tutorial"
        onclick={(e) => {
          blurControl(e);
          soundFX.playUIClick();
          onExit();
        }}
      >
        <LobbyIcons name="exit_door" size={14} />
        <span class="act-txt">Salir</span>
      </button>
    </div>
  </header>

  {#if engineTutorialController.retryFeedback}
    <div class="tut-toast is-warn" role="status" data-testid="tutorial-retry-toast">
      ⚠ {engineTutorialController.retryFeedback}
    </div>
  {:else if engineTutorialController.stageSuccessBanner}
    <div class="tut-toast is-ok" role="status" data-testid="tutorial-success-toast">
      ✓ {engineTutorialController.stageSuccessBanner}
    </div>
  {/if}

  {#if showControlsPopup}
    <div
      class="tut-controls-card"
      data-testid="tutorial-controls-sheet"
      role="dialog"
      aria-label="Controles Rápidos"
      use:accessibleDialog={{ modal: false, onClose: () => (showControlsPopup = false) }}
    >
      <div class="cc-head">
        <strong>Controles Rápidos</strong>
        <button
          type="button"
          aria-label="Cerrar controles"
          onclick={() => (showControlsPopup = false)}>✕</button
        >
      </div>
      <div class="cc-grid">
        {#if isTouch}
          <div><span>Mover</span><kbd>Joystick izquierdo 360°</kbd></div>
          <div><span>Patear</span><kbd>Botón PATEAR</kbd></div>
          <div><span>Curva Magnus</span><kbd>&lt; / &gt; junto a PATEAR</kbd></div>
          <div><span>Turbo</span><kbd>Botón Turbo</kbd></div>
          <div><span>Dash</span><kbd>Botón Dash</kbd></div>
        {:else}
          <div>
            <span>Mover</span><kbd
              >{controlSummary.pc.up.label}
              {controlSummary.pc.left.label}
              {controlSummary.pc.down.label}
              {controlSummary.pc.right.label}</kbd
            >
          </div>
          <div><span>Patear</span><kbd>{controlSummary.pc.kick.label}</kbd></div>
          <div><span>Turbo</span><kbd>{controlSummary.pc.turbo.label}</kbd></div>
          <div><span>Dash</span><kbd>{controlSummary.pc.dash.label}</kbd></div>
          <div>
            <span>Curva Magnus</span><kbd
              >{controlSummary.pc.curveLeft.label} / {controlSummary.pc.curveRight.label}</kbd
            >
          </div>
          <div>
            <span>Mando</span><kbd
              >{controlSummary.gamepad.kick.label} · {controlSummary.gamepad.turbo.label} · {controlSummary
                .gamepad.dash.label}</kbd
            >
          </div>
        {/if}
      </div>
    </div>
  {/if}

  {#if engineTutorialController.isFinished}
    <div class="tut-finish-backdrop">
      <div
        class="tut-finish-card"
        data-testid="tutorial-complete-card"
        role="dialog"
        aria-modal="true"
        aria-label="Entrenamiento completado"
        use:accessibleDialog={{ modal: true, onClose: onExit }}
      >
        <span class="fin-badge">ENTRENAMIENTO COMPLETADO</span>
        <h3>¡Dominas todas las mecánicas!</h3>
        <p>Ya estás listo para jugar Práctica Libre o competir en salas online.</p>
        <div class="fin-actions">
          <button
            type="button"
            class="fin-btn sec"
            onclick={() => engineTutorialController.selectStage(0)}
          >
            Repetir Tutorial
          </button>
          <button type="button" class="fin-btn sec" onclick={onExit}> Volver al Lobby </button>
          <button type="button" class="fin-btn prim" onclick={onGoPractice}>
            Ir a Práctica Libre
          </button>
        </div>
      </div>
    </div>
  {/if}
</div>

<style>
  .tutorial-hud-overlay {
    position: fixed;
    inset: 0;
    z-index: 40;
    pointer-events: none;
    display: flex;
    flex-direction: column;
    align-items: center;
    padding: max(8px, env(safe-area-inset-top, 8px)) 10px 0;
    box-sizing: border-box;
    gap: 8px;
  }

  .tut-top-banner {
    pointer-events: auto;
    width: min(1180px, 98vw);
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 10px;
    padding: 8px 12px;
    border-radius: 12px;
    background: rgba(8, 14, 26, 0.94);
    border: 1px solid rgba(0, 229, 255, 0.42);
    flex-wrap: wrap;
  }

  .tut-stage-info {
    display: flex;
    flex-direction: column;
    gap: 4px;
  }

  .tut-badge-row {
    display: flex;
    align-items: center;
    gap: 8px;
  }

  .tut-badge {
    font-family: 'JetBrains Mono', monospace;
    font-size: 0.64rem;
    font-weight: 800;
    color: #00e5ff;
  }

  .tut-title {
    font-family: 'Space Grotesk', system-ui, sans-serif;
    font-size: 0.85rem;
    font-weight: 800;
    color: #f8fafc;
  }

  .tut-pills-row {
    display: flex;
    align-items: center;
    gap: 4px;
  }

  .tut-step-pill {
    display: inline-flex;
    align-items: center;
    gap: 4px;
    padding: 2px 7px;
    border-radius: 999px;
    border: 1px solid rgba(148, 163, 184, 0.28);
    background: rgba(15, 23, 42, 0.78);
    color: #94a3b8;
    font-size: 0.66rem;
    font-weight: 800;
    cursor: pointer;
  }

  .tut-step-pill.is-done {
    border-color: rgba(34, 197, 94, 0.55);
    color: #86efac;
  }

  .tut-step-pill.is-active {
    border-color: #00e5ff;
    background: rgba(0, 229, 255, 0.2);
    color: #ffffff;
  }

  .tut-controls-banner {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 4px;
  }

  .tut-obj {
    font-size: 0.72rem;
    font-weight: 700;
    color: #cbd5e1;
  }

  .tut-keycaps {
    display: flex;
    align-items: center;
    gap: 5px;
    flex-wrap: wrap;
    justify-content: center;
  }

  .tut-kbd {
    font-family: 'JetBrains Mono', monospace;
    font-size: 0.68rem;
    font-weight: 800;
    padding: 2px 7px;
    border-radius: 6px;
    background: #17253b;
    border: 1px solid rgba(56, 189, 248, 0.45);
    color: #f8fafc;
  }

  .tut-step-chip {
    padding: 2px 7px;
    border-radius: 5px;
    background: rgba(30, 41, 59, 0.72);
    border: 1px solid rgba(148, 163, 184, 0.28);
    color: #cbd5e1;
    font-size: 0.67rem;
    font-weight: 700;
  }

  .tut-actions {
    display: flex;
    align-items: center;
    gap: 5px;
  }

  .tut-act-btn {
    display: inline-flex;
    align-items: center;
    gap: 4px;
    padding: 5px 9px;
    border-radius: 7px;
    border: 1px solid rgba(148, 163, 184, 0.35);
    background: rgba(15, 23, 42, 0.92);
    color: #e2e8f0;
    font-size: 0.7rem;
    font-weight: 800;
    cursor: pointer;
  }

  .tut-act-btn.is-skip {
    border-color: rgba(56, 189, 248, 0.45);
    color: #7dd3fc;
  }

  .tut-act-btn.is-exit {
    border-color: rgba(239, 68, 68, 0.55);
    background: rgba(220, 38, 38, 0.18);
    color: #fca5a5;
  }

  .tut-toast {
    pointer-events: none;
    padding: 6px 14px;
    border-radius: 999px;
    font-size: 0.78rem;
    font-weight: 800;
  }

  .tut-toast.is-warn {
    background: rgba(120, 53, 15, 0.94);
    border: 1px solid #f59e0b;
    color: #fef3c7;
  }

  .tut-toast.is-ok {
    background: rgba(20, 83, 45, 0.94);
    border: 1px solid #4ade80;
    color: #dcfce7;
  }

  .tut-controls-card {
    pointer-events: auto;
    width: min(440px, 94vw);
    padding: 12px 14px;
    border-radius: 10px;
    background: rgba(8, 14, 26, 0.96);
    border: 1px solid rgba(0, 229, 255, 0.45);
    display: flex;
    flex-direction: column;
    gap: 8px;
  }

  .cc-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    color: #00e5ff;
    font-size: 0.8rem;
  }

  .cc-head button {
    background: transparent;
    border: none;
    color: #cbd5e1;
    font-weight: 800;
    cursor: pointer;
  }

  .cc-grid {
    display: flex;
    flex-direction: column;
    gap: 5px;
  }

  .cc-grid > div {
    display: flex;
    align-items: center;
    justify-content: space-between;
    font-size: 0.74rem;
    color: #cbd5e1;
  }

  .cc-grid kbd {
    font-family: 'JetBrains Mono', monospace;
    font-size: 0.68rem;
    padding: 2px 6px;
    border-radius: 5px;
    background: #1e293b;
    color: #f8fafc;
  }

  .tut-finish-backdrop {
    pointer-events: auto;
    position: fixed;
    inset: 0;
    background: rgba(4, 8, 16, 0.86);
    display: flex;
    align-items: center;
    justify-content: center;
    padding: 16px;
  }

  .tut-finish-card {
    width: min(460px, 94vw);
    padding: 20px;
    border-radius: 14px;
    background: #0c1424;
    border: 1px solid rgba(34, 197, 94, 0.6);
    display: flex;
    flex-direction: column;
    align-items: center;
    text-align: center;
    gap: 10px;
  }

  .fin-badge {
    font-family: 'JetBrains Mono', monospace;
    font-size: 0.68rem;
    font-weight: 800;
    color: #4ade80;
  }

  .tut-finish-card h3 {
    margin: 0;
    font-size: 1.15rem;
    color: #ffffff;
  }

  .tut-finish-card p {
    margin: 0;
    font-size: 0.82rem;
    color: #94a3b8;
  }

  .fin-actions {
    display: flex;
    gap: 8px;
    flex-wrap: wrap;
    justify-content: center;
    margin-top: 6px;
  }

  .fin-btn {
    padding: 8px 14px;
    border-radius: 8px;
    font-size: 0.78rem;
    font-weight: 800;
    cursor: pointer;
    border: 1px solid rgba(148, 163, 184, 0.35);
    background: rgba(15, 23, 42, 0.9);
    color: #e2e8f0;
  }

  .fin-btn.prim {
    background: #0284c7;
    border-color: #38bdf8;
    color: #ffffff;
  }

  @media (max-height: 520px), (max-width: 960px) {
    .tut-top-banner {
      padding: 4px 8px;
      gap: 5px;
    }
    .pill-lbl,
    .act-txt {
      display: none;
    }
    .tut-title {
      font-size: 0.72rem;
    }
    .tut-obj {
      font-size: 0.64rem;
    }
  }
</style>
