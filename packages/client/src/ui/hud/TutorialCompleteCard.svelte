<script lang="ts">
  import { accessibleDialog } from '../actions/accessibleDialog.js';
  import { soundFX } from '../../audio/SoundFX.js';
  import { gameUI } from '../state/gameUI.svelte.js';
  import { userProfile } from '../state/userProfile.svelte.js';

  interface Props {
    completedCount: number;
    totalStages: number;
    onReplay: () => void;
    onExit: () => void;
    onGoPractice: () => void;
    onGoMissions?: () => void;
    onGoCreateAccount?: () => void;
  }

  const {
    completedCount,
    totalStages,
    onReplay,
    onExit,
    onGoPractice,
    onGoMissions,
    onGoCreateAccount
  }: Props = $props();

  function handleOpenMissions() {
    soundFX.playUIClick();
    if (onGoMissions) {
      onGoMissions();
      return;
    }
    onExit();
    gameUI.activeLobbyTab = 'missions';
  }

  function handleCreateAccount() {
    soundFX.playUIClick();
    if (onGoCreateAccount) {
      onGoCreateAccount();
      return;
    }
    onExit();
    userProfile.gatekeeperTab = 'register';
    gameUI.navigateTo('GATEKEEPER');
  }
</script>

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
    <span class="fin-progress-badge" data-testid="tutorial-complete-badge">
      ✓ {completedCount}/{totalStages} completado · Guardado en este navegador
    </span>
    <h3>¡Dominas todas las mecánicas!</h3>
    <p>Ya estás listo para jugar Práctica Libre, completar Misiones Diarias o competir online.</p>
    <div class="fin-actions">
      <button type="button" class="fin-btn sec" onclick={onReplay}> Repetir Tutorial </button>
      <button type="button" class="fin-btn sec" onclick={onExit}> Volver al Lobby </button>
      <button
        type="button"
        class="fin-btn sec is-missions"
        data-testid="tutorial-complete-missions-btn"
        onclick={handleOpenMissions}
      >
        Misiones Diarias
      </button>
      <button type="button" class="fin-btn prim" onclick={onGoPractice}>
        Ir a Práctica Libre
      </button>
    </div>
    {#if userProfile.isGuest}
      <button
        type="button"
        class="fin-account-cta"
        data-testid="tutorial-complete-register-btn"
        onclick={handleCreateAccount}
      >
        Crear cuenta gratis para ganar XP oficial en partidos →
      </button>
    {/if}
  </div>
</div>

<style>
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

  .fin-progress-badge {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    padding: 3px 10px;
    border-radius: 999px;
    background: rgba(34, 197, 94, 0.16);
    border: 1px solid rgba(34, 197, 94, 0.5);
    color: #bbf7d0;
    font-family: 'JetBrains Mono', monospace;
    font-size: 0.68rem;
    font-weight: 800;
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

  .fin-btn.is-missions {
    border-color: rgba(250, 204, 21, 0.45);
    color: #fef08a;
  }

  .fin-btn.prim {
    background: #0284c7;
    border-color: #38bdf8;
    color: #ffffff;
  }

  .fin-account-cta {
    margin-top: 2px;
    padding: 6px 12px;
    border-radius: 8px;
    border: 1px solid rgba(56, 189, 248, 0.35);
    background: rgba(14, 165, 233, 0.12);
    color: #bae6fd;
    font-size: 0.72rem;
    font-weight: 700;
    cursor: pointer;
  }
</style>
