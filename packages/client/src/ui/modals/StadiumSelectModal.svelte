<script lang="ts">
  import { gameUI, type StadiumPresetKey } from '../state/gameUI.svelte.js';
  import { soundFX } from '../../audio/SoundFX.js';
  import { $roomConfig as roomConfigStore } from '../../controllers/stores/gameStore.js';
  import StadiumPreviewCanvas from '../components/StadiumPreviewCanvas.svelte';

  const {
    onSelectStadium = (_id: StadiumPresetKey) => {}
  }: {
    onSelectStadium?: (id: StadiumPresetKey) => void;
  } = $props();

  interface ArenaOption {
    id: string;
    canonicalId: StadiumPresetKey;
    name: string;
    author: string;
    recommendedMode: string;
    fieldSize: string;
    goalWidth: string;
    measuresText: string;
    colorHue: string;
  }

  const ARENA_CATALOG: ArenaOption[] = [
    {
      id: 'individual',
      canonicalId: 'individual',
      name: 'Individual',
      author: 'Yami',
      recommendedMode: '1v1',
      fieldSize: '800 x 380 px',
      goalWidth: '162 px',
      measuresText: '800 x 380 px | Arcos: 162 px',
      colorHue: '#0d1d1a'
    },
    {
      id: 'small',
      canonicalId: 'small',
      name: 'Pequeño',
      author: 'Yami',
      recommendedMode: '2v2',
      fieldSize: '1000 x 460 px',
      goalWidth: '176 px',
      measuresText: '1000 x 460 px | Arcos: 176 px',
      colorHue: '#0a1926'
    },
    {
      id: 'classic',
      canonicalId: 'classic',
      name: 'Mediano',
      author: 'Yami',
      recommendedMode: '3v3',
      fieldSize: '1200 x 540 px',
      goalWidth: '189 px',
      measuresText: '1200 x 540 px | Arcos: 189 px',
      colorHue: '#081d14'
    },
    {
      id: 'big',
      canonicalId: 'big',
      name: 'Grande',
      author: 'Yami',
      recommendedMode: '4v4',
      fieldSize: '1600 x 720 px',
      goalWidth: '216 px',
      measuresText: '1600 x 720 px | Arcos: 216 px',
      colorHue: '#061816'
    },
    {
      id: '7v7',
      canonicalId: '7v7',
      name: 'Profesional',
      author: 'Yami',
      recommendedMode: '7v7',
      fieldSize: '2100 x 940 px',
      goalWidth: '245 px',
      measuresText: '2100 x 940 px | Arcos: 245 px',
      colorHue: '#071c22'
    },
    {
      id: '11v11',
      canonicalId: '11v11',
      name: 'Mundialista',
      author: 'Yami',
      recommendedMode: '11v11',
      fieldSize: '2700 x 1200 px',
      goalWidth: '285 px',
      measuresText: '2700 x 1200 px | Arcos: 285 px',
      colorHue: '#0b1826'
    }
  ];

  function matchCurrentArenaId(): string {
    const curr = (gameUI.selectedStadiumId || 'classic').toLowerCase();
    if (curr.includes('indiv') || curr.includes('1v1')) return 'individual';
    if (curr.includes('small') || curr.includes('peque') || curr.includes('2v2')) return 'small';
    if (curr.includes('7v7') || curr.includes('profe')) return '7v7';
    if (curr.includes('11v11') || curr.includes('mundial')) return '11v11';
    if (curr.includes('big') || curr.includes('grand') || curr.includes('4v4')) return 'big';
    return 'classic';
  }

  // Estado del estadio confirmado/activo
  let activeConfirmedId = $state<string>(matchCurrentArenaId());

  // Estado del estadio actualmente inspeccionado en el panel de detalle
  let inspectedId = $state<string>(matchCurrentArenaId());

  let showConfirmationToast = $state(false);
  let isSelecting = $state(false);

  const inspectedArena = $derived(
    ARENA_CATALOG.find((a) => a.id === inspectedId) ?? ARENA_CATALOG[2]!
  );

  // Regla B.2: Bloqueo Justificado
  // En ROOM_CREATOR o LOBBY: NUNCA se bloquea
  // En IN_GAME: Solo se bloquea si el partido está en juego activo (matchPhase !== 0 y fsmPhase !== 'STOPPED')
  const isMatchLocked = $derived(
    gameUI.currentScreen === 'IN_GAME' && gameUI.matchPhase !== 0 && gameUI.fsmPhase !== 'STOPPED'
  );

  const canSelect = $derived(
    (gameUI.currentScreen === 'ROOM_CREATOR' || gameUI.isHost || gameUI.isAdmin) && !isMatchLocked
  );

  function handleInspectArena(arenaId: string) {
    soundFX.playUIClick();
    inspectedId = arenaId;
  }

  function handleClose() {
    soundFX.playUIClick();
    gameUI.closeOverlay();
  }

  function handleBackdropClick(e: MouseEvent) {
    if (e.target === e.currentTarget) {
      handleClose();
    }
  }

  function handleConfirmSelection() {
    if (!canSelect || isSelecting) return;

    soundFX.playUIClick();
    isSelecting = true;
    activeConfirmedId = inspectedId;

    gameUI.selectStadium(inspectedArena.canonicalId, inspectedArena.name);
    onSelectStadium(inspectedArena.canonicalId);
    roomConfigStore.set({ ...roomConfigStore.get(), stadiumId: inspectedArena.id });

    showConfirmationToast = true;

    // Pausa deliberada de 1000 ms para retroalimentación visual al usuario
    setTimeout(() => {
      showConfirmationToast = false;
      isSelecting = false;
      gameUI.closeOverlay();
    }, 1000);
  }

  function handleKeyDown(e: KeyboardEvent) {
    if (e.key === 'Escape') {
      e.preventDefault();
      handleClose();
      e.stopPropagation();
    }
  }
</script>

<svelte:window onkeydown={handleKeyDown} />

<!-- OVERLAY BACKDROP (Condición #) -->
<div class="modal-backdrop" role="presentation" onclick={handleBackdropClick}>
  <!-- MODAL CONTAINER -->
  <div
    class="stadium-modal-card"
    role="dialog"
    aria-modal="true"
    aria-labelledby="stadium-dialog-title"
  >
    <!-- Top Ribbon & Header Limpio con Volver integrado (zero overlap) -->
    <header class="modal-header-ribbon">
      <div class="header-left">
        <button
          type="button"
          class="header-back-btn"
          data-testid="stadium-back-btn"
          onclick={handleClose}
          aria-label="Volver a la pantalla anterior"
          title="Volver [Esc]"
        >
          <svg
            class="back-arrow-svg"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            stroke-width="2.5"
            stroke-linecap="round"
            stroke-linejoin="round"
          >
            <line x1="19" y1="12" x2="5" y2="12"></line>
            <polyline points="12 19 5 12 12 5"></polyline>
          </svg>
          <span>Volver</span>
        </button>

        <!-- Glifo reglamentario de cancha / estadio de fútbol -->
        <div class="stadium-icon-box" aria-hidden="true">
          <svg
            viewBox="0 0 24 24"
            class="stadium-pitch-glyph"
            fill="none"
            stroke="currentColor"
            stroke-width="1.8"
            stroke-linecap="round"
            stroke-linejoin="round"
          >
            <rect x="2" y="4" width="20" height="16" rx="2" />
            <line x1="12" y1="4" x2="12" y2="20" />
            <circle cx="12" cy="12" r="3.5" />
            <path d="M2 9h3v6H2" />
            <path d="M22 9h-3v6h3" />
          </svg>
        </div>
        <div class="title-meta">
          <h1 id="stadium-dialog-title" class="dialog-title">Elegir Estadio</h1>
          <span class="dialog-subtitle">Canchas y dimensiones oficiales reglamentarias</span>
        </div>
      </div>

      <div class="header-right">
        {#if isMatchLocked}
          <span class="warning-pill">
            <svg
              viewBox="0 0 24 24"
              width="14"
              height="14"
              fill="none"
              stroke="currentColor"
              stroke-width="2.2"
              stroke-linecap="round"
              stroke-linejoin="round"
              style="display:inline-block;vertical-align:-2px;margin-right:4px;"
            >
              <path
                d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"
              />
              <line x1="12" y1="9" x2="12" y2="13" />
              <line x1="12" y1="17" x2="12.01" y2="17" />
            </svg>
            PARTIDO EN CURSO (BLOQUEADO)
          </span>
        {/if}
      </div>
    </header>

    <!-- Subtitle Bar -->
    <div class="subtitle-bar">
      <div class="subtitle-content">
        <span class="info-icon">ℹ</span>
        <span
          >Haz clic para inspeccionar cualquier cancha y confirma tu selección con el botón
          principal.</span
        >
      </div>
    </div>

    <!-- CENTRAL LAYOUT (2 Columnas: Lista de 4 Estadios + Previsualización e Información) -->
    <div class="stadium-content-grid">
      <!-- LEFT COLUMN: Carrusel Vertical de los 4 Estadios Oficiales -->
      <aside class="stadium-sidebar">
        <div class="sidebar-header-row">
          <span>CATÁLOGO OFICIAL</span>
          <span class="arenas-count">{ARENA_CATALOG.length} ESTADIOS</span>
        </div>

        <div class="stadium-scroll-list">
          {#each ARENA_CATALOG as arena (arena.id)}
            {@const isConfirmed = activeConfirmedId === arena.id}
            {@const isInspected = inspectedId === arena.id}
            <button
              type="button"
              class="arena-card"
              class:inspected={isInspected}
              class:confirmed={isConfirmed}
              onclick={() => handleInspectArena(arena.id)}
            >
              <!-- Checkbox visual de confirmación: Solo marcado en el estadio activo -->
              <div class="checkbox-container">
                <span class="custom-checkbox" class:checked={isConfirmed}>
                  {#if isConfirmed}
                    <svg viewBox="0 0 16 16" class="check-icon" fill="currentColor">
                      <path
                        d="M13.854 3.646a.5.5 0 0 1 0 .708l-7 7a.5.5 0 0 1-.708 0l-3.5-3.5a.5.5 0 1 1 .708-.708L6.5 10.293l6.646-6.647a.5.5 0 0 1 .708 0z"
                      />
                    </svg>
                  {/if}
                </span>
              </div>

              <div class="card-text">
                <div class="card-title-row">
                  <span class="arena-name">{arena.name}</span>
                  <span class="format-badge">{arena.recommendedMode}</span>
                </div>
                <span class="card-author">Autor: {arena.author}</span>
              </div>
            </button>
          {/each}
        </div>
      </aside>

      <!-- RIGHT COLUMN: Vista Previa Táctica a Escala Real e Información del Mapa -->
      <section class="stadium-detail-panel">
        <div class="tactical-pitch-surface" style="background-color: {inspectedArena.colorHue};">
          <StadiumPreviewCanvas stadiumId={inspectedArena.canonicalId} />
        </div>

        <!-- Panel Formal: Información del mapa -->
        <div class="technical-specs-panel">
          <div class="specs-header">
            <span class="terminal-icon" aria-hidden="true">
              <svg
                viewBox="0 0 24 24"
                width="17"
                height="17"
                fill="none"
                stroke="#00e5ff"
                stroke-width="2"
                stroke-linecap="round"
                stroke-linejoin="round"
              >
                <rect x="2" y="4" width="20" height="16" rx="2" />
                <line x1="12" y1="4" x2="12" y2="20" />
                <circle cx="12" cy="12" r="3.2" />
              </svg>
            </span>
            <span class="specs-title">Información del mapa</span>
          </div>

          <ul class="specs-list">
            <li>
              <span class="bullet">•</span>
              <span class="label">Nombre del mapa:</span>
              <strong class="highlight">{inspectedArena.name}</strong>
            </li>
            <li>
              <span class="bullet">•</span>
              <span class="label">Autor:</span>
              <strong class="highlight author-tag">{inspectedArena.author}</strong>
            </li>
            <li>
              <span class="bullet">•</span>
              <span class="label">Modo recomendado:</span>
              <span class="badge-mode">{inspectedArena.recommendedMode}</span>
            </li>
            <li>
              <span class="bullet">•</span>
              <span class="label">Medidas:</span>
              <span class="measures-val">{inspectedArena.measuresText}</span>
            </li>
          </ul>
        </div>
      </section>
    </div>

    <!-- MODAL FOOTER: Botón principal "Seleccionar estadio" -->
    <footer class="modal-footer">
      <button
        type="button"
        class="confirm-selection-btn"
        disabled={!canSelect || isSelecting}
        onclick={handleConfirmSelection}
      >
        {#if isSelecting}
          <span class="spinner"></span>
          <span>Aplicando estadio...</span>
        {:else if showConfirmationToast}
          <span>✓ ¡Estadio Seleccionado!</span>
        {:else}
          <span>Seleccionar estadio</span>
        {/if}
      </button>

      {#if !canSelect && !isMatchLocked}
        <p class="guest-notice">
          Solo el anfitrión de la sala tiene permisos para cambiar el estadio.
        </p>
      {/if}
    </footer>

    {#if showConfirmationToast}
      <div class="toast-notification">
        <span>✓</span>
        <span>Estadio {inspectedArena.name} configurado correctamente</span>
      </div>
    {/if}
  </div>
</div>

<style>
  .header-back-btn {
    display: inline-flex;
    align-items: center;
    gap: 0.4rem;
    padding: 0.4rem 0.85rem;
    background: rgba(10, 16, 26, 0.92);
    border: 1px solid rgba(0, 229, 255, 0.35);
    border-radius: 9999px;
    color: #67e8f9;
    font-family: 'Chivo', system-ui, sans-serif;
    font-size: 0.8rem;
    font-weight: 700;
    cursor: pointer;
    flex-shrink: 0;
    transition: all 0.16s ease;
    user-select: none;
  }

  .header-back-btn:hover {
    background: rgba(0, 229, 255, 0.15);
    border-color: #00e5ff;
    color: #ffffff;
  }

  .back-arrow-svg {
    width: 1rem;
    height: 1rem;
    flex-shrink: 0;
  }

  /* Modal Backdrop Overlay */
  .modal-backdrop {
    position: fixed;
    inset: 0;
    z-index: 50;
    display: flex;
    align-items: center;
    justify-content: center;
    background: rgba(5, 8, 14, 0.85);
    padding: 0.75rem;
    box-sizing: border-box;
    pointer-events: auto;
    user-select: none;
    font-family:
      'Space Grotesk',
      system-ui,
      -apple-system,
      sans-serif;
  }

  /* Main Modal Card */
  .stadium-modal-card {
    position: relative;
    width: min(96vw, 920px);
    max-width: 100%;
    min-width: 0;
    height: min(640px, calc(100dvh - 1.5rem));
    max-height: calc(100dvh - 1.5rem);
    background: rgba(10, 16, 26, 0.95);
    border: 1px solid rgba(0, 229, 255, 0.6);
    border-radius: 0.5rem;
    box-shadow:
      0 0 24px rgba(0, 229, 255, 0.35),
      inset 0 0 12px rgba(0, 229, 255, 0.15);
    display: flex;
    flex-direction: column;
    overflow: hidden;
    overflow-x: hidden;
    color: #dde2f1;
    pointer-events: auto;
  }

  /* Header Ribbon */
  .modal-header-ribbon {
    width: 100%;
    background: #080e18;
    padding: 1rem 1.25rem;
    display: flex;
    align-items: center;
    justify-content: space-between;
    border-bottom: 1px solid rgba(0, 229, 255, 0.15);
    box-sizing: border-box;
  }

  .header-left {
    display: flex;
    align-items: center;
    gap: 0.85rem;
  }

  .stadium-icon-box {
    width: 2.35rem;
    height: 2.35rem;
    border-radius: 0.5rem;
    background: rgba(0, 229, 255, 0.12);
    border: 1px solid rgba(0, 229, 255, 0.35);
    color: #00e5ff;
    display: flex;
    align-items: center;
    justify-content: center;
    box-shadow: 0 0 10px rgba(0, 229, 255, 0.2);
  }

  .stadium-pitch-glyph {
    width: 1.35rem;
    height: 1.35rem;
  }

  .title-meta {
    display: flex;
    flex-direction: column;
    gap: 0.15rem;
  }

  .dialog-title {
    margin: 0;
    font-size: 1.15rem;
    font-weight: 800;
    color: #ffffff;
    letter-spacing: -0.01em;
  }

  .dialog-subtitle {
    font-size: 0.72rem;
    color: #94a3b8;
  }

  .warning-pill {
    padding: 0.35rem 0.75rem;
    background: rgba(245, 158, 11, 0.15);
    border: 1px solid rgba(245, 158, 11, 0.4);
    border-radius: 0.4rem;
    color: #fbbf24;
    font-size: 0.72rem;
    font-weight: 700;
    letter-spacing: 0.03em;
  }

  /* Subtitle Bar */
  .subtitle-bar {
    padding: 0.5rem 1.25rem;
    background: rgba(14, 21, 37, 0.9);
    border-bottom: 1px solid rgba(255, 255, 255, 0.06);
    display: flex;
    align-items: center;
    justify-content: space-between;
    font-size: 0.75rem;
    color: #94a3b8;
  }

  .subtitle-content {
    display: flex;
    align-items: center;
    gap: 0.5rem;
  }

  .info-icon {
    color: #00e5ff;
  }

  /* Content Grid: 2 Columns */
  .stadium-content-grid {
    flex: 1;
    display: flex;
    overflow: hidden;
  }

  /* Left Sidebar: 4 Arenas List */
  .stadium-sidebar {
    width: 270px;
    background: #090f1b;
    border-right: 1px solid rgba(0, 229, 255, 0.15);
    display: flex;
    flex-direction: column;
    padding: 1rem 0.85rem;
    box-sizing: border-box;
    flex-shrink: 0;
  }

  .sidebar-header-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    font-size: 0.72rem;
    font-weight: 800;
    color: #00e5ff;
    letter-spacing: 0.05em;
    padding-bottom: 0.75rem;
    border-bottom: 1px solid rgba(255, 255, 255, 0.06);
    margin-bottom: 0.75rem;
  }

  .arenas-count {
    font-family: 'JetBrains Mono', monospace;
    font-variant-numeric: tabular-nums;
    background: rgba(0, 229, 255, 0.12);
    padding: 0.15rem 0.45rem;
    border-radius: 0.25rem;
    color: #00e5ff;
    font-size: 0.68rem;
  }

  .stadium-scroll-list {
    display: flex;
    flex-direction: column;
    gap: 0;
    overflow-y: auto;
    touch-action: pan-y;
    -webkit-overflow-scrolling: touch;
    scrollbar-width: thin;
    scrollbar-color: rgba(0, 229, 255, 0.35) rgba(8, 14, 24, 0.6);
  }

  .stadium-scroll-list::-webkit-scrollbar,
  .stadium-detail-panel::-webkit-scrollbar {
    width: 4px;
  }

  .stadium-scroll-list::-webkit-scrollbar-track,
  .stadium-detail-panel::-webkit-scrollbar-track {
    background: rgba(8, 14, 24, 0.6);
    border-radius: 4px;
  }

  .stadium-scroll-list::-webkit-scrollbar-thumb,
  .stadium-detail-panel::-webkit-scrollbar-thumb {
    background: rgba(0, 229, 255, 0.35);
    border-radius: 4px;
  }

  /* Sleek, continuous compact arena item with subtle bottom border */
  .arena-card {
    display: flex;
    align-items: center;
    gap: 0.75rem;
    padding: 0.75rem 0.65rem;
    background: transparent;
    border: none;
    border-bottom: 1px solid rgba(255, 255, 255, 0.06);
    border-radius: 4px;
    cursor: pointer;
    text-align: left;
    transition: all 0.15s ease;
  }

  .arena-card:last-child {
    border-bottom: none;
  }

  .arena-card:hover {
    background: rgba(0, 229, 255, 0.06);
  }

  .arena-card.inspected {
    background: rgba(0, 229, 255, 0.12);
    box-shadow:
      inset 2px 0 0 #00e5ff,
      0 0 12px rgba(0, 229, 255, 0.15);
  }

  /* Custom Checkbox */
  .checkbox-container {
    flex-shrink: 0;
  }

  .custom-checkbox {
    display: flex;
    align-items: center;
    justify-content: center;
    width: 1.25rem;
    height: 1.25rem;
    border-radius: 0.35rem;
    border: 1.5px solid rgba(255, 255, 255, 0.25);
    background: rgba(11, 17, 30, 0.8);
    transition: all 0.15s ease;
  }

  .custom-checkbox.checked {
    background: #00e5ff;
    border-color: #00e5ff;
    box-shadow: 0 0 8px rgba(0, 229, 255, 0.5);
  }

  .check-icon {
    width: 0.9rem;
    height: 0.9rem;
    color: #0a101a;
  }

  .card-text {
    display: flex;
    flex-direction: column;
    gap: 0.2rem;
    overflow: hidden;
    flex: 1;
  }

  .card-title-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.5rem;
  }

  .arena-name {
    font-family: 'Space Grotesk', system-ui, sans-serif;
    font-size: 0.88rem;
    font-weight: 700;
    color: #f8fafc;
  }

  .format-badge {
    font-family: 'JetBrains Mono', monospace;
    font-variant-numeric: tabular-nums;
    font-size: 0.68rem;
    font-weight: 800;
    color: #00e5ff;
    background: rgba(0, 229, 255, 0.12);
    padding: 0.15rem 0.4rem;
    border-radius: 0.25rem;
  }

  .card-author {
    font-family: 'Chivo', system-ui, sans-serif;
    font-size: 0.72rem;
    color: #38bdf8;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  /* Right Detail Panel */
  .stadium-detail-panel {
    flex: 1;
    min-width: 0;
    display: flex;
    flex-direction: column;
    background: #080e18;
    overflow-y: auto;
    overflow-x: hidden;
    touch-action: pan-y;
    -webkit-overflow-scrolling: touch;
    padding: 1.25rem;
    box-sizing: border-box;
    gap: 1rem;
    scrollbar-width: thin;
    scrollbar-color: rgba(0, 229, 255, 0.35) rgba(8, 14, 24, 0.6);
  }

  .tactical-pitch-surface {
    position: relative;
    width: 100%;
    height: 250px;
    border-radius: 0.5rem;
    overflow: hidden;
    border: 1px solid rgba(0, 229, 255, 0.25);
    box-shadow: inset 0 0 40px rgba(0, 0, 0, 0.7);
    display: flex;
    align-items: center;
    justify-content: center;
  }

  /* Information Panel */
  .technical-specs-panel {
    background: rgba(13, 21, 38, 0.85);
    border: 1px solid rgba(0, 229, 255, 0.2);
    border-radius: 0.5rem;
    padding: 1rem 1.25rem;
  }

  .specs-header {
    display: flex;
    align-items: center;
    gap: 0.5rem;
    margin-bottom: 0.85rem;
    padding-bottom: 0.5rem;
    border-bottom: 1px solid rgba(255, 255, 255, 0.08);
  }

  .terminal-icon {
    font-size: 1.1rem;
    color: #00e5ff;
  }

  .specs-title {
    font-family: 'Space Grotesk', system-ui, sans-serif;
    font-size: 0.85rem;
    font-weight: 800;
    color: #00e5ff;
    letter-spacing: 0.04em;
    text-transform: uppercase;
  }

  .specs-list {
    list-style: none;
    padding: 0;
    margin: 0;
    display: grid;
    grid-template-columns: repeat(2, 1fr);
    gap: 0.75rem 1.25rem;
  }

  .specs-list li {
    display: flex;
    align-items: center;
    gap: 0.5rem;
    font-family: 'Chivo', system-ui, sans-serif;
    font-size: 0.8rem;
    color: #94a3b8;
  }

  .bullet {
    color: #00e5ff;
  }

  .label {
    color: #94a3b8;
    font-weight: 500;
  }

  .highlight {
    color: #f1f5f9;
    font-weight: 700;
  }

  .author-tag {
    color: #38bdf8;
    font-family: 'JetBrains Mono', monospace;
  }

  .badge-mode {
    font-family: 'JetBrains Mono', monospace;
    font-variant-numeric: tabular-nums;
    background: rgba(0, 229, 255, 0.12);
    color: #00e5ff;
    padding: 0.15rem 0.5rem;
    border-radius: 0.25rem;
    font-weight: 800;
  }

  .measures-val {
    color: #f1f5f9;
    font-family: 'JetBrains Mono', monospace;
    font-variant-numeric: tabular-nums;
    font-size: 0.75rem;
  }

  /* Modal Footer */
  .modal-footer {
    padding: 0.9rem 1.25rem;
    background: #080e18;
    border-top: 1px solid rgba(0, 229, 255, 0.15);
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 1rem;
  }

  .confirm-selection-btn {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 0.6rem;
    padding: 0.75rem 1.75rem;
    background: linear-gradient(135deg, #00e5ff 0%, #00b4d8 100%);
    border: none;
    border-radius: 0.5rem;
    color: #070d18;
    font-size: 0.875rem;
    font-weight: 800;
    letter-spacing: 0.02em;
    cursor: pointer;
    box-shadow: 0 0 20px rgba(0, 229, 255, 0.4);
    transition: all 0.2s ease;
  }

  .confirm-selection-btn:hover:not(:disabled) {
    box-shadow: 0 0 30px rgba(0, 229, 255, 0.7);
    transform: translateY(-1px);
    color: #000000;
  }

  .confirm-selection-btn:active:not(:disabled) {
    transform: translateY(0);
  }

  .confirm-selection-btn:disabled {
    opacity: 0.45;
    cursor: not-allowed;
    box-shadow: none;
  }

  .spinner {
    width: 14px;
    height: 14px;
    border: 2px solid rgba(0, 0, 0, 0.3);
    border-top-color: #000000;
    border-radius: 50%;
    animation: spin 0.6s linear infinite;
  }

  @keyframes spin {
    to {
      transform: rotate(360deg);
    }
  }

  .guest-notice {
    margin: 0;
    font-size: 0.75rem;
    color: #fbbf24;
  }

  .toast-notification {
    position: absolute;
    bottom: 4.5rem;
    right: 1.5rem;
    background: #059669;
    color: #ffffff;
    padding: 0.65rem 1.15rem;
    border-radius: 0.5rem;
    font-size: 0.8rem;
    font-weight: 700;
    display: flex;
    align-items: center;
    gap: 0.5rem;
    box-shadow: 0 10px 25px rgba(0, 0, 0, 0.6);
    animation: slideUp 0.3s cubic-bezier(0.16, 1, 0.3, 1);
    z-index: 10;
  }

  @keyframes slideUp {
    from {
      opacity: 0;
      transform: translateY(10px);
    }
    to {
      opacity: 1;
      transform: translateY(0);
    }
  }

  /* Responsive — Mobile Landscape & Compact Touch Viewports */
  @media (max-height: 520px), (max-width: 960px) {
    .header-back-btn {
      padding: 0.32rem 0.7rem;
      font-size: 0.74rem;
    }

    .modal-backdrop {
      padding: max(0.35rem, env(safe-area-inset-top, 0.35rem))
        max(0.5rem, env(safe-area-inset-right, 0.5rem))
        max(0.35rem, env(safe-area-inset-bottom, 0.35rem))
        max(0.5rem, env(safe-area-inset-left, 0.5rem));
    }

    .stadium-modal-card {
      width: min(98vw, 920px);
      height: calc(
        100dvh - 0.7rem - env(safe-area-inset-top, 0px) - env(safe-area-inset-bottom, 0px)
      );
      max-height: calc(
        100dvh - 0.7rem - env(safe-area-inset-top, 0px) - env(safe-area-inset-bottom, 0px)
      );
    }

    .modal-header-ribbon {
      padding: 0.5rem 0.9rem;
    }

    .stadium-icon-box {
      width: 1.85rem;
      height: 1.85rem;
    }

    .dialog-title {
      font-size: 0.95rem;
    }

    .dialog-subtitle {
      font-size: 0.65rem;
    }

    .subtitle-bar {
      padding: 0.3rem 0.9rem;
      font-size: 0.68rem;
    }

    .stadium-sidebar {
      width: 210px;
      padding: 0.6rem 0.55rem;
    }

    .sidebar-header-row {
      padding-bottom: 0.45rem;
      margin-bottom: 0.45rem;
    }

    .stadium-scroll-list,
    .stadium-detail-panel {
      touch-action: pan-y;
      -webkit-overflow-scrolling: touch;
    }

    .arena-card {
      padding: 0.55rem 0.6rem;
      min-height: 42px;
      gap: 0.55rem;
    }

    .arena-name {
      font-size: 0.82rem;
    }

    .stadium-detail-panel {
      padding: 0.7rem 0.9rem;
      gap: 0.65rem;
      overflow-y: auto;
    }

    .tactical-pitch-surface {
      height: 140px;
      min-height: 115px;
      flex-shrink: 0;
    }

    .technical-specs-panel {
      padding: 0.6rem 0.85rem;
    }

    .specs-header {
      margin-bottom: 0.5rem;
      padding-bottom: 0.35rem;
    }

    .specs-list {
      gap: 0.45rem 0.85rem;
    }

    .specs-list li {
      font-size: 0.74rem;
    }

    .modal-footer {
      padding: 0.55rem 0.9rem;
    }

    .confirm-selection-btn {
      padding: 0.6rem 1.45rem;
      min-height: 42px;
      font-size: 0.82rem;
    }
  }

  @media (max-width: 720px) {
    .stadium-content-grid {
      flex-direction: column;
    }
    .stadium-sidebar {
      width: 100%;
      max-height: none;
      flex-shrink: 0;
      border-right: none;
      border-bottom: 1px solid rgba(0, 229, 255, 0.15);
    }
    .stadium-scroll-list {
      flex-direction: row;
      overflow-x: auto;
      overflow-y: hidden;
      touch-action: pan-x;
      -webkit-overflow-scrolling: touch;
      gap: 0.45rem;
      padding-bottom: 0.25rem;
    }
    .arena-card {
      flex: 0 0 auto;
      min-width: 128px;
    }
    .specs-list {
      grid-template-columns: 1fr;
    }
  }
</style>
