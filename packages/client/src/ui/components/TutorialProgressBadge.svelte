<script lang="ts">
  import {
    ENGINE_TUTORIAL_STAGES,
    engineTutorialController
  } from '../../game/EngineTutorialController.svelte.js';

  const totalStages = ENGINE_TUTORIAL_STAGES.length;
  const completedCount = $derived(engineTutorialController.completedStages.filter(Boolean).length);
  const isCompleted = $derived(engineTutorialController.hasSavedCompletion);
</script>

<div class="tut-badge-group">
  <span
    class="tut-progress-pill"
    class:is-done={isCompleted}
    data-testid="training-tutorial-progress"
  >
    {isCompleted ? 'Completado ✓' : `${completedCount}/${totalStages}`}
  </span>
  <span class="tut-gold-pill">60 HZ · MAGNUS</span>
</div>

<style>
  .tut-badge-group {
    display: inline-flex;
    align-items: center;
    gap: 0.35rem;
    flex-wrap: wrap;
    justify-content: flex-end;
  }

  .tut-progress-pill,
  .tut-gold-pill {
    font-size: 0.65rem;
    font-weight: 800;
    letter-spacing: 0.08em;
    padding: 0.24rem 0.55rem;
    border-radius: 999px;
  }

  .tut-progress-pill {
    background: rgba(15, 23, 42, 0.82);
    border: 1px solid rgba(148, 163, 184, 0.42);
    color: #e2e8f0;
  }

  .tut-progress-pill.is-done {
    background: rgba(34, 197, 94, 0.18);
    border-color: rgba(34, 197, 94, 0.55);
    color: #86efac;
  }

  .tut-gold-pill {
    background: rgba(250, 204, 21, 0.14);
    border: 1px solid rgba(250, 204, 21, 0.42);
    color: #fef08a;
  }

  @media (max-width: 960px) and (max-height: 540px), (max-width: 760px) {
    .tut-progress-pill,
    .tut-gold-pill {
      font-size: 0.56rem;
      padding: 0.16rem 0.44rem;
    }
  }
</style>
