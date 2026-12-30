<script lang="ts">
  import { onMount } from 'svelte';
  import LobbyIcons from './LobbyIcons.svelte';
  import { accessibleDialog } from '../actions/accessibleDialog.js';
  import { engineTutorialController } from '../../game/EngineTutorialController.svelte.js';
  import { soundFX } from '../../audio/SoundFX.js';
  import { i18nState } from '../../i18n/locale.svelte.js';

  interface Props {
    blocked: boolean;
    onStart: () => void;
  }

  const { blocked, onStart }: Props = $props();
  let visible = $state(false);

  onMount(() => {
    if (!blocked && engineTutorialController.shouldShowFirstVisitPrompt()) {
      visible = true;
    }
  });

  $effect(() => {
    if (visible && blocked) {
      visible = false;
    }
  });

  function handleDismiss() {
    soundFX.playUIClick();
    engineTutorialController.markWelcomePromptDismissed();
    visible = false;
  }

  function handleStart() {
    visible = false;
    onStart();
  }
</script>

{#if visible}
  <div
    class="tutorial-welcome-backdrop"
    role="presentation"
    onclick={(e) => {
      if (e.target === e.currentTarget) handleDismiss();
    }}
  >
    <div
      class="tutorial-welcome-card"
      data-testid="tutorial-welcome-modal"
      role="dialog"
      aria-modal="true"
      aria-labelledby="tutorial-welcome-title"
      aria-describedby="tutorial-welcome-desc"
      use:accessibleDialog={{ modal: true, onClose: handleDismiss }}
    >
      <div class="tutorial-welcome-head">
        <span class="tutorial-welcome-badge">TUTORIAL · 5 ETAPAS</span>
        <button
          type="button"
          class="tutorial-welcome-close"
          aria-label={i18nState.lobby.close}
          onclick={handleDismiss}
        >
          ✕
        </button>
      </div>
      <h3 id="tutorial-welcome-title" class="tutorial-welcome-title">
        ¿Primera vez en LegacyX-GO?
      </h3>
      <p id="tutorial-welcome-desc" class="tutorial-welcome-copy">
        Domina movimiento, disparo, Turbo, Dash y efecto Magnus en 2 minutos antes de saltar a las
        salas online.
      </p>
      <div class="tutorial-welcome-actions">
        <button
          type="button"
          class="tutorial-welcome-sec-btn"
          data-testid="tutorial-welcome-dismiss-btn"
          onclick={handleDismiss}
        >
          Ir al Lobby
        </button>
        <button
          type="button"
          class="tutorial-welcome-prim-btn"
          data-testid="tutorial-welcome-start-btn"
          onclick={handleStart}
        >
          <LobbyIcons name="tutorial_target" size={15} active={true} />
          <span>{i18nState.lobby.soloTutorialCta}</span>
        </button>
      </div>
    </div>
  </div>
{/if}

<style>
  .tutorial-welcome-backdrop {
    position: fixed;
    inset: 0;
    z-index: 90;
    background: rgba(3, 7, 15, 0.86);
    display: flex;
    align-items: center;
    justify-content: center;
    padding: 16px;
  }

  .tutorial-welcome-card {
    width: min(420px, 92vw);
    max-height: 92dvh;
    overflow-y: auto;
    box-sizing: border-box;
    background: #0d1524;
    border: 1px solid rgba(250, 204, 21, 0.45);
    border-radius: 12px;
    padding: 18px;
    display: flex;
    flex-direction: column;
    gap: 10px;
    color: #f8fafc;
  }

  .tutorial-welcome-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
  }

  .tutorial-welcome-badge {
    font-family: 'JetBrains Mono', monospace;
    font-size: 0.66rem;
    font-weight: 800;
    letter-spacing: 0.08em;
    padding: 3px 8px;
    border-radius: 999px;
    background: rgba(250, 204, 21, 0.14);
    border: 1px solid rgba(250, 204, 21, 0.42);
    color: #fef08a;
  }

  .tutorial-welcome-close {
    min-width: 28px;
    min-height: 28px;
    border-radius: 7px;
    border: 1px solid rgba(148, 163, 184, 0.28);
    background: rgba(15, 23, 42, 0.8);
    color: #cbd5e1;
    font-size: 0.85rem;
    font-weight: 800;
    cursor: pointer;
  }

  .tutorial-welcome-title {
    margin: 0;
    font-size: 1.05rem;
    font-weight: 900;
    color: #f8fafc;
  }

  .tutorial-welcome-copy {
    margin: 0;
    font-size: 0.82rem;
    line-height: 1.45;
    color: #cbd5e1;
  }

  .tutorial-welcome-actions {
    display: flex;
    justify-content: flex-end;
    align-items: center;
    gap: 8px;
    margin-top: 4px;
    flex-wrap: wrap;
  }

  .tutorial-welcome-sec-btn,
  .tutorial-welcome-prim-btn {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 6px;
    min-height: 36px;
    padding: 8px 14px;
    border-radius: 8px;
    font-size: 0.78rem;
    font-weight: 800;
    cursor: pointer;
  }

  .tutorial-welcome-sec-btn {
    border: 1px solid rgba(148, 163, 184, 0.35);
    background: transparent;
    color: #cbd5e1;
  }

  .tutorial-welcome-prim-btn {
    border: 1px solid rgba(250, 204, 21, 0.7);
    background: linear-gradient(135deg, rgba(250, 204, 21, 0.26), rgba(14, 165, 233, 0.26));
    color: #fef9c3;
  }
</style>
