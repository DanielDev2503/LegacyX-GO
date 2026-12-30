<script lang="ts">
  import {
    gameUI,
    type PracticeFormatId,
    type PracticeSetupOptions
  } from '../state/gameUI.svelte.js';
  import { soundFX } from '../../audio/SoundFX.js';
  import { engineTutorialController } from '../../game/EngineTutorialController.svelte.js';
  import { renderPitchPreviewCanvas, type PitchDesignId } from '../../renderer/pitchDesigns.js';
  import LobbyIcons from './LobbyIcons.svelte';
  import TutorialProgressBadge from './TutorialProgressBadge.svelte';
  import { i18nState } from '../../i18n/locale.svelte.js';

  interface Props {
    onOpenTutorial?: () => void;
  }

  const { onOpenTutorial }: Props = $props();

  type TrainingViewMode = 'hub' | 'practice_config';

  interface TrainingStadiumOption {
    id: string;
    label: string;
    dims: string;
    aspectMode: '1v1' | '3v3' | '7v7' | '11v11';
  }

  const STADIUM_OPTIONS: readonly TrainingStadiumOption[] = [
    { id: 'individual', label: 'Individual', dims: '800×380', aspectMode: '1v1' },
    { id: 'AF 3v3', label: 'Clásica 3v3', dims: '840×400', aspectMode: '3v3' },
    { id: 'small', label: 'Pequeño', dims: '1000×460', aspectMode: '3v3' },
    { id: 'mediano', label: 'Mediano', dims: '1200×540', aspectMode: '3v3' },
    { id: 'big', label: 'Grande', dims: '1600×720', aspectMode: '7v7' },
    { id: '7v7', label: 'Profesional', dims: '2100×940', aspectMode: '7v7' },
    { id: '11v11', label: 'Mundialista', dims: '2700×1200', aspectMode: '11v11' }
  ];

  const FORMAT_OPTIONS: ReadonlyArray<{ id: PracticeFormatId; label: string }> = [
    { id: 'solo', label: 'Solo' },
    { id: '1v1', label: '1v1' },
    { id: '2v2', label: '2v2' },
    { id: '3v3', label: '3v3' },
    { id: '4v4', label: '4v4' },
    { id: '5v5', label: '5v5' },
    { id: '7v7', label: '7v7' },
    { id: '11v11', label: '11v11' }
  ];

  const SCORE_LIMIT_OPTIONS = [0, 1, 3, 5, 7, 10] as const;
  const TIME_LIMIT_OPTIONS = [0, 2, 3, 5, 7, 10] as const;
  const DIFFICULTY_OPTIONS: ReadonlyArray<{
    id: 'easy' | 'medium' | 'hard';
    label: string;
  }> = [
    { id: 'easy', label: 'Fácil' },
    { id: 'medium', label: 'Normal' },
    { id: 'hard', label: 'Difícil' }
  ];

  let viewMode = $state<TrainingViewMode>('hub');
  let selectedStadiumId = $state<string>('mediano');
  let selectedFormat = $state<PracticeFormatId>('3v3');
  let selectedScoreLimit = $state<number>(0);
  let selectedTimeLimit = $state<number>(0);
  let selectedDifficulty = $state<'easy' | 'medium' | 'hard'>('medium');
  let previewCanvas = $state<HTMLCanvasElement | null>(null);

  const selectedOption = $derived(
    STADIUM_OPTIONS.find((s) => s.id === selectedStadiumId) ?? STADIUM_OPTIONS[3]!
  );

  const botDifficultyLabel = $derived(
    DIFFICULTY_OPTIONS.find((d) => d.id === selectedDifficulty)?.label ?? 'Normal'
  );

  const summaryLine = $derived.by(() => {
    const fmt = selectedFormat === 'solo' ? 'Solo' : selectedFormat;
    const goals = selectedScoreLimit === 0 ? 'Sin límite de goles' : `${selectedScoreLimit} goles`;
    const mins = selectedTimeLimit === 0 ? 'Sin límite de tiempo' : `${selectedTimeLimit} min`;
    const bots = selectedFormat === 'solo' ? 'Sin bots' : `Bots ${botDifficultyLabel}`;
    return `${selectedOption.label} · ${fmt} · ${goals} · ${mins} · ${bots}`;
  });

  $effect(() => {
    if (viewMode !== 'practice_config') return;
    const canvas = previewCanvas;
    const design = gameUI.effectivePitchDesign as PitchDesignId;
    const aspectMode = selectedOption.aspectMode;
    const theme = gameUI.theme;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    renderPitchPreviewCanvas(ctx, canvas.width, canvas.height, design, 0, theme, aspectMode);
  });

  function openFreePracticeConfig() {
    soundFX.playUIClick();
    viewMode = 'practice_config';
  }

  function startEngineTutorial() {
    soundFX.playUIClick();
    engineTutorialController.markWelcomePromptDismissed();
    if (typeof gameUI.enterTutorialMode === 'function') {
      gameUI.enterTutorialMode();
    } else {
      onOpenTutorial?.();
    }
  }

  function launchFreePractice() {
    soundFX.playUIClick();
    const setup: PracticeSetupOptions = {
      stadiumId: selectedOption.id,
      scoreLimit: selectedScoreLimit,
      timeLimitMinutes: selectedTimeLimit,
      format: selectedFormat,
      botDifficulty: selectedDifficulty
    };
    gameUI.enterPracticeMode(setup);
  }
</script>

<section class="training-view" aria-label={i18nState.lobby.trainingTitle}>
  {#if viewMode === 'hub'}
    <div class="hub-wrap">
      <header class="tr-head">
        <div class="tr-title-wrap">
          <span class="tr-kicker">{i18nState.lobby.trainingSubtitle}</span>
          <h2 class="tr-title">{i18nState.lobby.trainingTitle}</h2>
        </div>
      </header>

      <div class="hub-grid">
        <button
          type="button"
          class="hub-card is-practice"
          data-testid="card-free-practice"
          onclick={openFreePracticeConfig}
        >
          <div class="hub-card-badge">
            <LobbyIcons name="bot_practice" size={30} active={true} />
            <span class="badge-pill">{i18nState.lobby.navSolo}</span>
          </div>
          <div class="hub-card-copy">
            <h3>{i18nState.lobby.soloFreePracticeTitle}</h3>
            <p>{i18nState.lobby.soloFreePracticeDesc}</p>
          </div>
          <span class="hub-card-cta">{i18nState.lobby.soloFreePracticeCta} →</span>
        </button>

        <button
          type="button"
          class="hub-card is-tutorial"
          data-testid="btn-start-engine-tutorial"
          onclick={startEngineTutorial}
        >
          <div class="hub-card-badge">
            <LobbyIcons name="tutorial_target" size={30} active={true} />
            <TutorialProgressBadge />
          </div>
          <div class="hub-card-copy">
            <h3>{i18nState.lobby.soloTutorialTitle}</h3>
            <p>{i18nState.lobby.soloTutorialDesc}</p>
          </div>
          <span class="hub-card-cta">{i18nState.lobby.soloTutorialCta} →</span>
        </button>
      </div>
    </div>
  {:else}
    <header class="cfg-head">
      <div class="cfg-head-left">
        <button
          type="button"
          class="cfg-back-btn"
          data-testid="btn-practice-back"
          onclick={() => {
            soundFX.playUIClick();
            viewMode = 'hub';
          }}
        >
          ← {i18nState.lobby.back}
        </button>
        <div class="tr-title-wrap">
          <span class="tr-kicker">{i18nState.lobby.trainingTitle}</span>
          <h2 class="tr-title is-sm">{i18nState.lobby.soloFreePracticeTitle}</h2>
        </div>
      </div>

      <button
        type="button"
        class="tr-edit-keys-btn"
        onclick={() => {
          soundFX.playUIClick();
          gameUI.activeSettingsTab = 'controls';
          gameUI.openModal('SETTINGS');
        }}
      >
        <LobbyIcons name="settings" size={14} />
        <span>Controles</span>
      </button>
    </header>

    <div class="cfg-grid">
      <div class="cfg-controls custom-scrollbar">
        <div class="cfg-block">
          <span class="cfg-label">TAMAÑO DE CANCHA</span>
          <div class="chip-row" role="radiogroup" aria-label="Tamaño de cancha">
            {#each STADIUM_OPTIONS as st (st.id)}
              <button
                type="button"
                role="radio"
                aria-checked={selectedStadiumId === st.id}
                class="cfg-chip"
                class:is-active={selectedStadiumId === st.id}
                onclick={() => {
                  soundFX.playUIClick();
                  selectedStadiumId = st.id;
                }}
              >
                <span>{st.label}</span>
                <small>{st.dims}</small>
              </button>
            {/each}
          </div>
        </div>

        <div class="cfg-block">
          <span class="cfg-label">FORMATO DE EQUIPOS (SOLO O CON BOTS)</span>
          <div class="chip-row" role="radiogroup" aria-label="Formato de práctica">
            {#each FORMAT_OPTIONS as fmt (fmt.id)}
              <button
                type="button"
                role="radio"
                aria-checked={selectedFormat === fmt.id}
                class="cfg-chip is-compact"
                class:is-active={selectedFormat === fmt.id}
                onclick={() => {
                  soundFX.playUIClick();
                  selectedFormat = fmt.id;
                }}
              >
                {fmt.label}
              </button>
            {/each}
          </div>
        </div>

        <div class="cfg-triple">
          <div class="cfg-block">
            <span class="cfg-label">GOLES LÍMITE</span>
            <div class="chip-row" role="radiogroup" aria-label="Cantidad de goles">
              {#each SCORE_LIMIT_OPTIONS as g (g)}
                <button
                  type="button"
                  role="radio"
                  aria-checked={selectedScoreLimit === g}
                  class="cfg-chip is-compact"
                  class:is-active={selectedScoreLimit === g}
                  onclick={() => {
                    soundFX.playUIClick();
                    selectedScoreLimit = g;
                  }}
                >
                  {g === 0 ? '∞' : g}
                </button>
              {/each}
            </div>
          </div>

          <div class="cfg-block">
            <span class="cfg-label">DURACIÓN</span>
            <div class="chip-row" role="radiogroup" aria-label="Duración de práctica">
              {#each TIME_LIMIT_OPTIONS as m (m)}
                <button
                  type="button"
                  role="radio"
                  aria-checked={selectedTimeLimit === m}
                  class="cfg-chip is-compact"
                  class:is-active={selectedTimeLimit === m}
                  onclick={() => {
                    soundFX.playUIClick();
                    selectedTimeLimit = m;
                  }}
                >
                  {m === 0 ? '∞' : `${m}m`}
                </button>
              {/each}
            </div>
          </div>

          <div class="cfg-block" class:is-muted={selectedFormat === 'solo'}>
            <span class="cfg-label">DIFICULTAD BOTS</span>
            <div class="chip-row" role="radiogroup" aria-label="Dificultad de bots">
              {#each DIFFICULTY_OPTIONS as diff (diff.id)}
                <button
                  type="button"
                  role="radio"
                  aria-checked={selectedDifficulty === diff.id}
                  disabled={selectedFormat === 'solo'}
                  class="cfg-chip is-compact"
                  class:is-active={selectedDifficulty === diff.id && selectedFormat !== 'solo'}
                  onclick={() => {
                    soundFX.playUIClick();
                    selectedDifficulty = diff.id;
                  }}
                >
                  {diff.label}
                </button>
              {/each}
            </div>
          </div>
        </div>
      </div>

      <aside class="cfg-aside">
        <div class="tr-preview-frame">
          <canvas
            bind:this={previewCanvas}
            width="300"
            height="172"
            class="tr-preview-canvas"
            aria-label={`Vista previa de cancha ${selectedOption.label}`}
          ></canvas>
          <div class="cfg-summary">{summaryLine}</div>
        </div>

        <button
          type="button"
          class="tr-start-btn"
          data-testid="btn-start-training"
          onclick={launchFreePractice}
        >
          <LobbyIcons name="play_triangle" size={16} active={true} />
          <span>Iniciar Práctica</span>
        </button>
      </aside>
    </div>
  {/if}
</section>

<style>
  .training-view {
    height: 100%;
    min-height: 0;
    display: flex;
    flex-direction: column;
    gap: 0.7rem;
    padding: 0.85rem 1rem;
    box-sizing: border-box;
    background: var(--lobby-surface-panel, rgba(10, 16, 26, 0.94));
    border: 1px solid rgba(56, 189, 248, 0.16);
    border-radius: 16px;
    overflow: hidden;
  }

  .hub-wrap {
    flex: 1;
    min-height: 0;
    display: flex;
    flex-direction: column;
    gap: 0.85rem;
  }

  .tr-head,
  .cfg-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.75rem;
    flex-shrink: 0;
  }

  .cfg-head-left {
    display: flex;
    align-items: center;
    gap: 0.65rem;
    min-width: 0;
  }

  .tr-title-wrap {
    display: flex;
    flex-direction: column;
    gap: 0.1rem;
    min-width: 0;
  }

  .tr-kicker {
    font-size: 0.66rem;
    font-weight: 800;
    letter-spacing: 0.1em;
    color: #38bdf8;
    text-transform: uppercase;
  }

  .tr-title {
    margin: 0;
    font-size: 1.35rem;
    font-weight: 900;
    letter-spacing: 0.03em;
    color: #f8fafc;
    line-height: 1.05;
  }

  .tr-title.is-sm {
    font-size: 1.1rem;
  }

  .hub-grid {
    flex: 1;
    min-height: 0;
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 0.9rem;
    align-items: center;
  }

  .hub-card {
    display: flex;
    flex-direction: column;
    justify-content: space-between;
    min-height: 240px;
    max-height: 360px;
    height: 100%;
    gap: 1rem;
    padding: 1.3rem 1.35rem;
    text-align: left;
    border-radius: 16px;
    border: 1px solid rgba(56, 189, 248, 0.28);
    background: linear-gradient(155deg, rgba(14, 24, 40, 0.96), rgba(9, 15, 25, 0.98));
    color: #f8fafc;
    cursor: pointer;
    transition:
      transform 0.14s ease,
      border-color 0.14s ease,
      background 0.14s ease;
  }

  .hub-card.is-tutorial {
    border-color: rgba(250, 204, 21, 0.34);
    background: linear-gradient(155deg, rgba(28, 22, 12, 0.94), rgba(10, 16, 26, 0.98));
  }

  .hub-card:hover {
    transform: translateY(-2px);
    border-color: #38bdf8;
  }

  .hub-card.is-tutorial:hover {
    border-color: #facc15;
  }

  .hub-card-badge {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.6rem;
    color: #38bdf8;
  }

  .hub-card.is-tutorial .hub-card-badge {
    color: #facc15;
  }

  .badge-pill {
    font-size: 0.65rem;
    font-weight: 800;
    letter-spacing: 0.08em;
    padding: 0.24rem 0.55rem;
    border-radius: 999px;
    background: rgba(56, 189, 248, 0.14);
    border: 1px solid rgba(56, 189, 248, 0.36);
    color: #bae6fd;
  }

  .hub-card-copy h3 {
    margin: 0 0 0.35rem;
    font-size: 1.25rem;
    font-weight: 900;
    letter-spacing: 0.02em;
  }

  .hub-card-copy p {
    margin: 0;
    font-size: 0.84rem;
    line-height: 1.45;
    color: #cbd5e1;
  }

  .hub-card-cta {
    align-self: flex-start;
    padding: 0.48rem 0.88rem;
    border-radius: 10px;
    font-size: 0.8rem;
    font-weight: 900;
    letter-spacing: 0.03em;
    background: rgba(56, 189, 248, 0.18);
    border: 1px solid rgba(56, 189, 248, 0.45);
    color: #e0f2fe;
  }

  .hub-card.is-tutorial .hub-card-cta {
    background: rgba(250, 204, 21, 0.18);
    border-color: rgba(250, 204, 21, 0.48);
    color: #fef08a;
  }

  .cfg-back-btn,
  .tr-edit-keys-btn {
    display: inline-flex;
    align-items: center;
    gap: 0.35rem;
    padding: 0.4rem 0.72rem;
    border-radius: 9px;
    background: rgba(15, 23, 42, 0.92);
    border: 1px solid rgba(148, 163, 184, 0.28);
    color: #e2e8f0;
    font-size: 0.76rem;
    font-weight: 800;
    cursor: pointer;
  }

  .cfg-back-btn:hover,
  .tr-edit-keys-btn:hover {
    border-color: #38bdf8;
    color: #ffffff;
  }

  .cfg-grid {
    flex: 1;
    min-height: 0;
    display: grid;
    grid-template-columns: minmax(0, 1.45fr) minmax(240px, 0.8fr);
    gap: 0.85rem;
    overflow: hidden;
  }

  .cfg-controls {
    min-height: 0;
    overflow-y: auto;
    display: flex;
    flex-direction: column;
    gap: 0.65rem;
    padding-right: 0.25rem;
  }

  .cfg-block {
    display: flex;
    flex-direction: column;
    gap: 0.34rem;
    background: rgba(15, 23, 42, 0.62);
    border: 1px solid rgba(148, 163, 184, 0.16);
    border-radius: 12px;
    padding: 0.55rem 0.65rem;
  }

  .cfg-block.is-muted {
    opacity: 0.52;
  }

  .cfg-label {
    font-size: 0.65rem;
    font-weight: 800;
    letter-spacing: 0.08em;
    color: #94a3b8;
  }

  .chip-row {
    display: flex;
    flex-wrap: wrap;
    gap: 0.34rem;
  }

  .cfg-chip {
    display: inline-flex;
    align-items: center;
    gap: 0.35rem;
    padding: 0.32rem 0.62rem;
    border-radius: 8px;
    border: 1px solid rgba(148, 163, 184, 0.24);
    background: rgba(9, 14, 24, 0.9);
    color: #cbd5e1;
    font-size: 0.76rem;
    font-weight: 800;
    cursor: pointer;
    transition:
      border-color 0.12s ease,
      background 0.12s ease,
      color 0.12s ease;
  }

  .cfg-chip small {
    font-size: 0.65rem;
    font-weight: 700;
    color: var(--ui-text-secondary-dark, #94a3b8);
  }

  .cfg-chip.is-compact {
    padding: 0.28rem 0.56rem;
    font-size: 0.74rem;
  }

  .cfg-chip.is-active {
    background: rgba(14, 165, 233, 0.22);
    border-color: #38bdf8;
    color: #f0f9ff;
  }

  .cfg-chip.is-active small {
    color: #bae6fd;
  }

  .cfg-chip:disabled {
    cursor: not-allowed;
  }

  .cfg-triple {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: 0.55rem;
  }

  .cfg-aside {
    display: flex;
    flex-direction: column;
    justify-content: space-between;
    gap: 0.65rem;
    min-height: 0;
  }

  .tr-preview-frame {
    flex: 1;
    min-height: 0;
    display: flex;
    flex-direction: column;
    justify-content: space-between;
    gap: 0.45rem;
    background: rgba(9, 15, 26, 0.92);
    border: 1px solid rgba(56, 189, 248, 0.22);
    border-radius: 12px;
    padding: 0.55rem;
  }

  .tr-preview-canvas {
    width: 100%;
    height: auto;
    max-height: 180px;
    border-radius: 8px;
    display: block;
    object-fit: cover;
  }

  .cfg-summary {
    font-size: 0.74rem;
    font-weight: 700;
    color: #bae6fd;
    text-align: center;
    line-height: 1.3;
  }

  .tr-start-btn {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 0.5rem;
    width: 100%;
    padding: 0.72rem 1rem;
    border-radius: 11px;
    border: 1px solid rgba(52, 211, 153, 0.75);
    background: linear-gradient(135deg, #10b981, #0ea5e9);
    color: #ffffff;
    font-size: 0.9rem;
    font-weight: 900;
    letter-spacing: 0.04em;
    cursor: pointer;
    flex-shrink: 0;
  }

  .tr-start-btn:hover {
    filter: brightness(1.06);
  }

  @media (max-width: 960px) and (max-height: 540px), (max-width: 760px) {
    .training-view {
      padding: 0.45rem 0.6rem;
      gap: 0.4rem;
    }

    .hub-wrap {
      gap: 0.4rem;
    }

    .tr-kicker {
      display: none;
    }

    .tr-title {
      font-size: 1.02rem;
    }

    .hub-grid {
      gap: 0.45rem;
      align-items: stretch;
      overflow-y: auto;
    }

    .hub-card {
      min-height: 0;
      max-height: none;
      height: 100%;
      padding: 0.55rem 0.72rem;
      gap: 0.34rem;
      justify-content: space-between;
      border-radius: 12px;
    }

    .badge-pill {
      font-size: 0.56rem;
      padding: 0.16rem 0.44rem;
    }

    .hub-card-copy h3 {
      font-size: 0.9rem;
      margin-bottom: 0.14rem;
    }

    .hub-card-copy p {
      font-size: 0.67rem;
      line-height: 1.24;
    }

    .hub-card-cta {
      padding: 0.28rem 0.56rem;
      font-size: 0.68rem;
    }

    .cfg-grid {
      grid-template-columns: minmax(0, 1.7fr) minmax(160px, 0.72fr);
      gap: 0.45rem;
    }

    .cfg-controls {
      gap: 0.28rem;
    }

    .cfg-block {
      padding: 0.26rem 0.4rem;
      gap: 0.18rem;
    }

    .cfg-label {
      font-size: 0.56rem;
    }

    .cfg-chip {
      padding: 0.17rem 0.38rem;
      font-size: 0.63rem;
    }

    .cfg-chip.is-compact {
      padding: 0.16rem 0.34rem;
      font-size: 0.62rem;
    }

    .cfg-chip small {
      display: none;
    }

    .cfg-triple {
      grid-template-columns: repeat(3, minmax(0, 1fr));
      gap: 0.28rem;
    }

    .tr-preview-canvas {
      max-height: 76px;
    }

    .cfg-summary {
      font-size: 0.66rem;
    }

    .tr-start-btn {
      padding: 0.5rem 0.75rem;
      font-size: 0.78rem;
    }
  }

  @media (max-width: 560px) {
    .hub-grid {
      grid-template-columns: 1fr;
      align-content: start;
    }

    .hub-card {
      height: auto;
    }
  }
</style>
