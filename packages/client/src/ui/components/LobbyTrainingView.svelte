<script lang="ts">
  import { gameUI, formatKeybindCode } from '../state/gameUI.svelte.js';
  import { soundFX } from '../../audio/SoundFX.js';
  import { renderPitchPreviewCanvas, type PitchDesignId } from '../../renderer/pitchDesigns.js';
  import { PITCH_CATALOG } from '../config/cosmeticsCatalog.js';
  import LobbyIcons from './LobbyIcons.svelte';

  interface Props {
    onOpenTutorial: () => void;
  }

  let { onOpenTutorial }: Props = $props();

  interface TrainingStadiumOption {
    id: string;
    label: string;
    format: string;
    dims: string;
    aspectMode: '1v1' | '3v3' | '7v7' | '11v11';
    note: string;
  }

  const STADIUM_OPTIONS: readonly TrainingStadiumOption[] = [
    {
      id: 'individual',
      label: 'Individual',
      format: '1v1',
      dims: '800 × 380',
      aspectMode: '1v1',
      note: 'Duelo cerrado ideal para regates rápidos y definición.'
    },
    {
      id: 'AF 3v3',
      label: 'AF 3v3 Oficial',
      format: '3v3',
      dims: '840 × 400',
      aspectMode: '3v3',
      note: 'Cancha canónica competitiva para pase al hueco y rebote en muro.'
    },
    {
      id: 'small',
      label: 'Pequeño',
      format: '2v2',
      dims: '1000 × 460',
      aspectMode: '3v3',
      note: 'Ritmo ágil con ángulos de tiro medios.'
    },
    {
      id: 'mediano',
      label: 'Mediano',
      format: '3v3 / 4v4',
      dims: '1200 × 540',
      aspectMode: '3v3',
      note: 'Estándar equilibrado de LegacyX-GO para efecto Magnus y turbo.'
    },
    {
      id: 'big',
      label: 'Grande',
      format: '4v4 / 5v5',
      dims: '1600 × 720',
      aspectMode: '7v7',
      note: 'Amplia profundidad para pases largos y contraataques.'
    },
    {
      id: '7v7',
      label: 'Profesional',
      format: '7v7',
      dims: '2100 × 940',
      aspectMode: '7v7',
      note: 'Campo grande para rotación posicional y tiros de larga distancia.'
    },
    {
      id: '11v11',
      label: 'Mundialista',
      format: '11v11',
      dims: '2700 × 1200',
      aspectMode: '11v11',
      note: 'Escala monumental de campeonato para táctica completa.'
    }
  ];

  let selectedStadiumId = $state<string>('mediano');
  let previewCanvas = $state<HTMLCanvasElement | null>(null);
  let rafId = 0;

  const selectedOption = $derived(
    STADIUM_OPTIONS.find((s) => s.id === selectedStadiumId) ?? STADIUM_OPTIONS[3]!
  );

  const activePitchName = $derived(
    PITCH_CATALOG.find((p) => p.id === gameUI.effectivePitchDesign)?.name || 'Cyber-Pitch Clásico'
  );

  const controlRows = $derived([
    {
      label: 'Mover',
      keys: [
        formatKeybindCode(gameUI.keybinds.up?.[0] || 'KeyW'),
        formatKeybindCode(gameUI.keybinds.left?.[0] || 'KeyA'),
        formatKeybindCode(gameUI.keybinds.down?.[0] || 'KeyS'),
        formatKeybindCode(gameUI.keybinds.right?.[0] || 'KeyD')
      ].join(' / ')
    },
    { label: 'Chutar', keys: formatKeybindCode(gameUI.keybinds.kick?.[0] || 'Space') },
    { label: 'Turbo', keys: formatKeybindCode(gameUI.keybinds.turbo?.[0] || 'ShiftLeft') },
    { label: 'Dash', keys: formatKeybindCode(gameUI.keybinds.dash?.[0] || 'ArrowUp') },
    {
      label: 'Curva Magnus',
      keys: `${formatKeybindCode(gameUI.keybinds.curveLeft?.[0] || 'ArrowLeft')} / ${formatKeybindCode(gameUI.keybinds.curveRight?.[0] || 'ArrowRight')}`
    }
  ]);

  $effect(() => {
    const canvas = previewCanvas;
    const design = gameUI.effectivePitchDesign as PitchDesignId;
    const aspectMode = selectedOption.aspectMode;
    const theme = gameUI.theme;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const drawLoop = (now: number) => {
      renderPitchPreviewCanvas(
        ctx,
        canvas.width,
        canvas.height,
        design,
        now * 0.001,
        theme,
        aspectMode
      );
      rafId = requestAnimationFrame(drawLoop);
    };

    drawLoop(typeof performance !== 'undefined' ? performance.now() : 0);
    return () => {
      if (rafId) cancelAnimationFrame(rafId);
      rafId = 0;
    };
  });

  function launchTraining() {
    soundFX.playUIClick();
    gameUI.enterPracticeMode(selectedOption.id);
  }
</script>

<section class="training-view" aria-label="Selector de entrenamiento">
  <header class="tr-head">
    <div class="tr-title-wrap">
      <span class="tr-kicker">PRÁCTICA LIBRE · FÍSICA 60 HZ</span>
      <h2 class="tr-title">ENTRENAMIENTO</h2>
    </div>
    <button
      type="button"
      class="tr-tutorial-btn"
      data-testid="btn-open-tutorial"
      onclick={() => {
        soundFX.playUIClick();
        onOpenTutorial();
      }}
    >
      <span class="tut-q" aria-hidden="true">?</span>
      <span>Tutorial y Controles</span>
    </button>
  </header>

  <div class="tr-split">
    <div class="tr-stadium-col custom-scrollbar">
      <div class="tr-col-label">SELECCIONA TAMAÑO DE CANCHA</div>
      <div class="tr-stadium-grid" role="radiogroup" aria-label="Tamaños de cancha para entrenamiento">
        {#each STADIUM_OPTIONS as st (st.id)}
          {@const active = selectedStadiumId === st.id}
          <button
            type="button"
            role="radio"
            aria-checked={active}
            class="tr-stadium-card"
            class:is-active={active}
            onclick={() => {
              soundFX.playUIClick();
              selectedStadiumId = st.id;
            }}
          >
            <div class="st-top">
              <strong>{st.label}</strong>
              <span class="st-format">{st.format}</span>
            </div>
            <span class="st-dims">{st.dims}</span>
          </button>
        {/each}
      </div>

      <div class="tr-controls-panel">
        <div class="tr-controls-head">
          <span>CONTROLES ACTIVOS CONFIGURADOS</span>
          <button
            type="button"
            class="tr-edit-keys-btn"
            onclick={() => {
              soundFX.playUIClick();
              gameUI.activeSettingsTab = 'controls';
              gameUI.openModal('SETTINGS');
            }}
          >
            Editar en Ajustes →
          </button>
        </div>
        <div class="tr-controls-chips">
          {#each controlRows as row (row.label)}
            <div class="tr-key-chip">
              <span>{row.label}</span>
              <strong>{row.keys}</strong>
            </div>
          {/each}
        </div>
      </div>
    </div>

    <aside class="tr-launch-col">
      <div class="tr-preview-frame">
        <canvas
          bind:this={previewCanvas}
          width="320"
          height="200"
          class="tr-preview-canvas"
          aria-label={`Vista previa de cancha ${selectedOption.label}`}
        ></canvas>
        <div class="tr-preview-caption">
          <div class="caption-top">
            <strong>{selectedOption.label} ({selectedOption.format})</strong>
            <span class="caption-skin">{activePitchName}</span>
          </div>
          <span class="caption-note">{selectedOption.note}</span>
        </div>
      </div>

      <button
        type="button"
        class="tr-start-btn"
        data-testid="btn-start-training"
        onclick={launchTraining}
      >
        <LobbyIcons name="training" size={18} active={true} />
        <span>Iniciar Entrenamiento</span>
      </button>
    </aside>
  </div>
</section>

<style>
  .training-view {
    display: flex;
    flex-direction: column;
    gap: 10px;
    height: 100%;
    min-height: 0;
    background: rgba(10, 16, 26, 0.96);
    border: 1px solid rgba(56, 189, 248, 0.24);
    border-radius: 12px;
    padding: 12px 14px;
    box-sizing: border-box;
  }

  .tr-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 10px;
    flex-shrink: 0;
  }

  .tr-kicker {
    display: block;
    font-family: 'Rajdhani', 'Inter', system-ui, sans-serif;
    font-size: 0.74rem;
    font-weight: 800;
    letter-spacing: 0.06em;
    color: #10b981;
  }

  .tr-title {
    margin: 1px 0 0;
    font-family: 'Teko', 'Orbitron', sans-serif;
    font-size: 1.55rem;
    line-height: 0.95;
    color: #f8fafc;
  }

  .tr-tutorial-btn {
    display: inline-flex;
    align-items: center;
    gap: 7px;
    min-height: 36px;
    padding: 0 12px;
    border-radius: 8px;
    border: 1px solid rgba(56, 189, 248, 0.36);
    background: rgba(15, 23, 42, 0.9);
    color: #7dd3fc;
    font-size: 0.78rem;
    font-weight: 800;
    cursor: pointer;
    touch-action: manipulation;
  }

  .tr-tutorial-btn:hover {
    border-color: #00e5ff;
    color: #f8fafc;
    background: rgba(0, 229, 255, 0.14);
  }

  .tut-q {
    width: 18px;
    height: 18px;
    border-radius: 50%;
    background: rgba(0, 229, 255, 0.18);
    border: 1px solid rgba(0, 229, 255, 0.45);
    display: inline-flex;
    align-items: center;
    justify-content: center;
    font-size: 0.72rem;
    font-weight: 900;
  }

  .tr-split {
    display: grid;
    grid-template-columns: minmax(0, 1.35fr) minmax(280px, 360px);
    gap: 12px;
    flex: 1;
    min-height: 0;
  }

  .tr-stadium-col {
    display: flex;
    flex-direction: column;
    gap: 10px;
    min-height: 0;
    overflow-y: auto;
    touch-action: pan-y;
    padding-right: 4px;
  }

  .tr-col-label {
    font-size: 0.68rem;
    font-weight: 800;
    letter-spacing: 0.06em;
    color: #94a3b8;
  }

  .tr-stadium-grid {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(195px, 1fr));
    gap: 9px;
  }

  .tr-stadium-card {
    display: flex;
    flex-direction: column;
    gap: 6px;
    padding: 12px 13px;
    border-radius: 10px;
    background: rgba(15, 23, 42, 0.9);
    border: 1px solid rgba(148, 163, 184, 0.22);
    color: #f8fafc;
    text-align: left;
    cursor: pointer;
    transition: border-color 0.15s ease, background 0.15s ease;
    touch-action: manipulation;
  }

  .tr-stadium-card:hover {
    border-color: rgba(56, 189, 248, 0.55);
  }

  .tr-stadium-card.is-active {
    border-color: #10b981;
    background: linear-gradient(145deg, rgba(16, 185, 129, 0.2), rgba(15, 23, 42, 0.95));
  }

  .st-top {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 6px;
  }

  .st-top strong {
    font-size: 0.88rem;
    color: #f8fafc;
  }

  .st-format {
    font-size: 0.68rem;
    font-weight: 800;
    color: #34d399;
    background: rgba(16, 185, 129, 0.14);
    border: 1px solid rgba(16, 185, 129, 0.34);
    border-radius: 5px;
    padding: 1px 6px;
    white-space: nowrap;
  }

  .st-dims {
    font-size: 0.76rem;
    font-family: 'Rajdhani', 'Inter', system-ui, sans-serif;
    font-variant-numeric: tabular-nums;
    font-weight: 700;
    color: #94a3b8;
  }

  .tr-controls-panel {
    margin-top: auto;
    background: rgba(6, 11, 20, 0.86);
    border: 1px solid rgba(56, 189, 248, 0.2);
    border-radius: 10px;
    padding: 10px 12px;
    display: flex;
    flex-direction: column;
    gap: 8px;
  }

  .tr-controls-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    font-size: 0.68rem;
    font-weight: 800;
    color: #7dd3fc;
    letter-spacing: 0.05em;
  }

  .tr-edit-keys-btn {
    border: none;
    background: transparent;
    color: #38bdf8;
    font-size: 0.72rem;
    font-weight: 800;
    cursor: pointer;
    padding: 0;
  }

  .tr-controls-chips {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
  }

  .tr-key-chip {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    padding: 4px 9px;
    border-radius: 7px;
    background: rgba(15, 23, 42, 0.9);
    border: 1px solid rgba(148, 163, 184, 0.2);
    font-size: 0.72rem;
    color: #94a3b8;
  }

  .tr-key-chip strong {
    color: #f8fafc;
    font-family: 'Rajdhani', 'Inter', system-ui, sans-serif;
    font-weight: 800;
  }

  .tr-launch-col {
    display: flex;
    flex-direction: column;
    justify-content: space-between;
    gap: 10px;
    background: rgba(6, 11, 20, 0.92);
    border: 1px solid rgba(56, 189, 248, 0.2);
    border-radius: 10px;
    padding: 12px;
    min-height: 0;
  }

  .tr-preview-frame {
    display: flex;
    flex-direction: column;
    gap: 10px;
    min-height: 0;
    align-items: center;
  }

  .tr-preview-canvas {
    width: 100%;
    max-width: 336px;
    height: auto;
    aspect-ratio: 320 / 200;
    border-radius: 9px;
    border: 1px solid rgba(56, 189, 248, 0.3);
    background: #050811;
    display: block;
  }

  .tr-preview-caption {
    width: 100%;
    display: flex;
    flex-direction: column;
    gap: 4px;
  }

  .caption-top {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 6px;
    flex-wrap: wrap;
  }

  .caption-top strong {
    font-size: 0.88rem;
    color: #f8fafc;
  }

  .caption-skin {
    font-size: 0.68rem;
    font-weight: 800;
    color: #38bdf8;
    background: rgba(56, 189, 248, 0.12);
    border: 1px solid rgba(56, 189, 248, 0.28);
    border-radius: 5px;
    padding: 1px 6px;
  }

  .caption-note {
    font-size: 0.74rem;
    line-height: 1.38;
    color: #94a3b8;
  }

  .tr-start-btn {
    width: 100%;
    min-height: 44px;
    border: none;
    border-radius: 9px;
    background: linear-gradient(135deg, #10b981, #00e5ff);
    color: #03150e;
    font-size: 0.9rem;
    font-weight: 900;
    letter-spacing: 0.03em;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 8px;
    cursor: pointer;
    touch-action: manipulation;
  }

  .tr-start-btn:hover {
    filter: brightness(1.06);
  }

  @media (max-width: 960px) and (max-height: 540px), (max-width: 960px), (max-height: 500px) and (pointer: coarse) {
    .training-view {
      padding: 6px 9px;
      gap: 4px;
    }

    .tr-kicker {
      font-size: 0.62rem;
    }

    .tr-title {
      font-size: 1.06rem;
      line-height: 1.05;
    }

    .tr-tutorial-btn {
      min-height: 26px;
      padding: 0 9px;
      font-size: 0.68rem;
    }

    .tr-split {
      grid-template-columns: minmax(0, 1.48fr) minmax(190px, 224px);
      gap: 8px;
    }

    .tr-stadium-col {
      gap: 3px;
      padding-right: 0;
    }

    .tr-col-label {
      font-size: 0.6rem;
    }

    .tr-stadium-grid {
      grid-template-columns: repeat(3, minmax(0, 1fr));
      gap: 4px;
    }

    .tr-stadium-card {
      padding: 4px 7px;
      gap: 2px;
      border-radius: 7px;
    }

    .st-top {
      flex-direction: row;
      align-items: center;
      justify-content: space-between;
      flex-wrap: nowrap;
      gap: 4px;
    }

    .st-top strong {
      font-size: 0.68rem;
      line-height: 1.1;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
      min-width: 0;
    }

    .st-format {
      font-size: 0.56rem;
      padding: 0 4px;
      flex-shrink: 0;
    }

    .st-dims {
      font-size: 0.64rem;
    }

    .tr-controls-panel {
      display: none;
    }

    .tr-launch-col {
      padding: 6px 8px;
      gap: 5px;
    }

    .tr-preview-frame {
      gap: 5px;
    }

    .tr-preview-canvas {
      max-height: 98px;
      width: auto;
    }

    .caption-top strong {
      font-size: 0.74rem;
    }

    .caption-skin {
      display: none;
    }

    .caption-note {
      font-size: 0.66rem;
      line-height: 1.25;
      display: -webkit-box;
      -webkit-line-clamp: 2;
      line-clamp: 2;
      -webkit-box-orient: vertical;
      overflow: hidden;
    }

    .tr-start-btn {
      min-height: 34px;
      font-size: 0.76rem;
    }
  }
</style>
