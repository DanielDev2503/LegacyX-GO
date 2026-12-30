<script lang="ts">
  import type { TeamKitConfig, PatternType } from '../state/gameUI.svelte.js';
  import { soundFX } from '../../audio/SoundFX.js';
  import KitPatternBadge from './KitPatternBadge.svelte';
  import ColorSwatchGroup from './ColorSwatchGroup.svelte';
  import SelectionButtonGroup from './SelectionButtonGroup.svelte';
  import {
    KIT_PATTERN_CATALOG,
    KIT_COLOR_PALETTE,
    getKitPatternCss
  } from '../utils/kitPatterns.js';

  interface Props {
    localKit: TeamKitConfig;
    visitorKit: TeamKitConfig;
    showIdentityInputs?: boolean;
    clubBadgeName?: string;
    clubBadgeTag?: string;
    syncStatus?: 'idle' | 'saving' | 'saved' | 'error';
    syncError?: string | null;
    readonly?: boolean;
    onChange: (local: TeamKitConfig, visitor: TeamKitConfig) => void;
  }

  const {
    localKit,
    visitorKit,
    showIdentityInputs = true,
    clubBadgeName = '',
    clubBadgeTag = '',
    syncStatus = 'idle',
    syncError = null,
    readonly = false,
    onChange
  }: Props = $props();

  type KitColorChannel = 'primaryColor' | 'secondaryColor' | 'tertiaryColor';

  let activeKitTab = $state<'local' | 'visitor'>('local');
  let activeKitColorChannel = $state<KitColorChannel>('primaryColor');

  const currentKit = $derived(activeKitTab === 'local' ? localKit : visitorKit);
  const activeChannelHex = $derived(
    activeKitColorChannel === 'primaryColor'
      ? currentKit.primaryColor
      : activeKitColorChannel === 'secondaryColor'
        ? currentKit.secondaryColor
        : currentKit.tertiaryColor || '#ffffff'
  );

  const hasOutline = $derived(
    Boolean(
      currentKit.outline === true ||
      currentKit.hasOutline === true ||
      (currentKit.outlineColor !== 'none' &&
        currentKit.outlineColor !== '' &&
        currentKit.outlineColor !== undefined &&
        currentKit.outline !== false &&
        currentKit.hasOutline !== false)
    )
  );

  const previewLabel = $derived(
    (showIdentityInputs ? currentKit.tag || localKit.tag : clubBadgeTag || currentKit.tag) ||
      (activeKitTab === 'local' ? 'RED' : 'BLU')
  );

  function getPaletteColorName(hex?: string): string {
    const norm = (hex || '').toLowerCase();
    return (
      KIT_COLOR_PALETTE.find((c) => c.hex.toLowerCase() === norm)?.name || hex || 'Personalizado'
    );
  }

  function emitUpdate(nextLocal: TeamKitConfig, nextVisitor: TeamKitConfig) {
    if (readonly) return;
    onChange(nextLocal, nextVisitor);
  }

  function updateCurrentKit(patch: Partial<TeamKitConfig>) {
    if (readonly) return;
    if (activeKitTab === 'local') {
      emitUpdate({ ...localKit, ...patch }, { ...visitorKit });
    } else {
      emitUpdate({ ...localKit }, { ...visitorKit, ...patch });
    }
  }

  function handleTeamNameInput(e: Event) {
    const nextName = (e.currentTarget as HTMLInputElement).value;
    emitUpdate({ ...localKit, name: nextName }, { ...visitorKit, name: nextName });
  }

  function handleTeamTagInput(e: Event) {
    const nextTag = (e.currentTarget as HTMLInputElement).value.toUpperCase();
    emitUpdate({ ...localKit, tag: nextTag }, { ...visitorKit, tag: nextTag });
  }

  function selectPaletteColor(hex: string) {
    if (readonly) return;
    soundFX.playUIClick();
    updateCurrentKit({ [activeKitColorChannel]: hex });
  }

  function handleOutlineToggle(e: Event) {
    if (readonly) return;
    const checked = (e.target as HTMLInputElement).checked;
    soundFX.playUIClick();
    updateCurrentKit({
      outline: checked,
      hasOutline: checked,
      outlineColor: checked ? '#000000' : 'none'
    });
  }

  function selectPattern(patternId: string) {
    if (readonly) return;
    soundFX.playUIClick();
    updateCurrentKit({ pattern: patternId as PatternType });
  }
</script>

<div class="kit-editor-shell" class:is-readonly={readonly}>
  <div class="kit-editor-grid">
    <!-- Columna Izquierda: Identidad + Paleta + Contorno + Patrones (scroll vertical suave en móvil) -->
    <div class="kit-controls-col">
      {#if showIdentityInputs}
        <div class="team-identity-bar">
          <div class="id-field id-name">
            <label for="kit-team-name-input">Equipo</label>
            <input
              id="kit-team-name-input"
              type="text"
              maxlength="25"
              value={localKit.name || 'RED'}
              disabled={readonly}
              oninput={handleTeamNameInput}
              placeholder="RED"
            />
          </div>
          <div class="id-field id-tag">
            <label for="kit-team-tag-input">Siglas</label>
            <input
              id="kit-team-tag-input"
              type="text"
              maxlength="4"
              value={localKit.tag || 'RED'}
              disabled={readonly}
              oninput={handleTeamTagInput}
              placeholder="RED"
            />
          </div>
        </div>
      {:else if clubBadgeName || clubBadgeTag}
        <div class="club-identity-pill">
          <span class="club-acr-tag">[{clubBadgeTag || 'CLB'}]</span>
          <strong class="club-name-txt">{clubBadgeName}</strong>
          {#if readonly}
            <span class="club-ro-badge">Solo lectura</span>
          {/if}
        </div>
      {/if}

      <div class="kit-palette-box">
        <div class="kit-channel-tabs" role="tablist" aria-label="Canal de color de camiseta">
          <button
            type="button"
            role="tab"
            aria-selected={activeKitColorChannel === 'primaryColor'}
            class="kit-channel-btn"
            class:active={activeKitColorChannel === 'primaryColor'}
            onclick={() => {
              soundFX.playUIClick();
              activeKitColorChannel = 'primaryColor';
            }}
          >
            <span class="channel-dot" style="background-color: {currentKit.primaryColor};"></span>
            <span>Prim.</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeKitColorChannel === 'secondaryColor'}
            class="kit-channel-btn"
            class:active={activeKitColorChannel === 'secondaryColor'}
            onclick={() => {
              soundFX.playUIClick();
              activeKitColorChannel = 'secondaryColor';
            }}
          >
            <span class="channel-dot" style="background-color: {currentKit.secondaryColor};"></span>
            <span>Sec.</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeKitColorChannel === 'tertiaryColor'}
            class="kit-channel-btn"
            class:active={activeKitColorChannel === 'tertiaryColor'}
            onclick={() => {
              soundFX.playUIClick();
              activeKitColorChannel = 'tertiaryColor';
            }}
          >
            <span
              class="channel-dot"
              style="background-color: {currentKit.tertiaryColor || '#ffffff'};"
            ></span>
            <span>Dorsal</span>
          </button>
        </div>

        <div class="palette-meta">
          <span
            >{activeKitColorChannel === 'primaryColor'
              ? 'Primario'
              : activeKitColorChannel === 'secondaryColor'
                ? 'Secundario'
                : 'Borde / Dorsal'}</span
          >
          <strong>{getPaletteColorName(activeChannelHex)}</strong>
        </div>

        <ColorSwatchGroup
          options={KIT_COLOR_PALETTE}
          value={activeChannelHex}
          disabled={readonly}
          ariaLabel="Paleta oficial de colores"
          onSelect={selectPaletteColor}
        />
      </div>

      <label class="outline-toggle-row">
        <input
          type="checkbox"
          checked={hasOutline}
          disabled={readonly}
          onchange={handleOutlineToggle}
        />
        <span class="outline-box-ui" aria-hidden="true"></span>
        <span class="outline-label-txt">Contorno negro en textos y dorsal</span>
      </label>

      <div class="patterns-block">
        <span class="patterns-title">
          Patrón: <strong
            >{KIT_PATTERN_CATALOG.find((p) => p.id === currentKit.pattern)?.name || 'Liso'}</strong
          >
        </span>
        <SelectionButtonGroup
          options={KIT_PATTERN_CATALOG}
          value={currentKit.pattern}
          disabled={readonly}
          containerClass="patterns-grid"
          buttonClass="pattern-card"
          activeClass="active"
          ariaLabel="Patrón de camiseta"
          getButtonLabel={(pattern) => pattern.name}
          getButtonTitle={(pattern) => pattern.name}
          onSelect={(pattern) => selectPattern(pattern.id)}
        >
          {#snippet children(pattern)}
            <div
              class="pattern-sample"
              style="background: {getKitPatternCss({ ...currentKit, pattern: pattern.id })};"
            ></div>
          {/snippet}
        </SelectionButtonGroup>
      </div>
    </div>

    <!-- Columna Derecha Fija: Selector Local/Visitante + Previsualización en Vivo + Estado Nube -->
    <div class="kit-preview-col">
      <div class="team-variant-tabs" role="tablist" aria-label="Variante de equipación">
        <button
          type="button"
          role="tab"
          aria-selected={activeKitTab === 'local'}
          class="variant-pill local"
          class:active={activeKitTab === 'local'}
          onclick={() => {
            soundFX.playUIClick();
            activeKitTab = 'local';
          }}
        >
          Local
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeKitTab === 'visitor'}
          class="variant-pill visitor"
          class:active={activeKitTab === 'visitor'}
          onclick={() => {
            soundFX.playUIClick();
            activeKitTab = 'visitor';
          }}
        >
          Visit.
        </button>
      </div>

      <div class="tactical-pitch-box">
        <div class="tactical-pitch-lines" aria-hidden="true"></div>
        <div class="preview-pair">
          <div class="preview-cell">
            <span class="preview-cell-label">Camiseta</span>
            <div
              class="kit-live-disc"
              style="background: {getKitPatternCss(
                currentKit
              )}; border-color: {currentKit.tertiaryColor || currentKit.secondaryColor};"
            >
              <span
                class="captain-num"
                style="
                  color: {currentKit.tertiaryColor || '#ffffff'};
                  -webkit-text-stroke: {hasOutline ? '1.4px #000000' : 'none'};
                  text-shadow: {hasOutline
                  ? '-1px -1px 0 #000, 1px -1px 0 #000, -1px 1px 0 #000, 1px 1px 0 #000'
                  : 'none'};
                ">10</span
              >
            </div>
          </div>

          <div class="preview-cell">
            <span class="preview-cell-label">Marcador</span>
            <KitPatternBadge kit={currentKit} label={previewLabel} />
          </div>
        </div>
      </div>

      {#if !readonly}
        <div
          class="cloud-sync-pill"
          class:is-saving={syncStatus === 'saving'}
          class:is-saved={syncStatus === 'saved'}
          class:is-error={syncStatus === 'error'}
          role="status"
          aria-live="polite"
        >
          {#if syncStatus === 'saving'}
            <span class="sync-dot"></span>
            <span>Guardando...</span>
          {:else if syncStatus === 'saved'}
            <svg
              viewBox="0 0 24 24"
              width="12"
              height="12"
              fill="none"
              stroke="currentColor"
              stroke-width="2.4"
              stroke-linecap="round"
              stroke-linejoin="round"
              aria-hidden="true"
            >
              <path d="M17.5 19H9a7 7 0 1 1 6.71-9h1.79a4.5 4.5 0 1 1 0 9Z" />
            </svg>
            <span>Guardado en la nube</span>
          {:else if syncStatus === 'error'}
            <span>⚠ {syncError || 'Error al sincronizar'}</span>
          {:else}
            <svg
              viewBox="0 0 24 24"
              width="12"
              height="12"
              fill="none"
              stroke="currentColor"
              stroke-width="2.2"
              stroke-linecap="round"
              stroke-linejoin="round"
              aria-hidden="true"
            >
              <path d="M17.5 19H9a7 7 0 1 1 6.71-9h1.79a4.5 4.5 0 1 1 0 9Z" />
            </svg>
            <span>Auto-guardado nube</span>
          {/if}
        </div>
      {/if}
    </div>
  </div>
</div>

<style>
  .kit-editor-shell {
    display: flex;
    flex-direction: column;
    width: 100%;
    height: 100%;
    min-height: 0;
    box-sizing: border-box;
    container-type: inline-size;
  }

  .kit-editor-shell.is-readonly {
    opacity: 0.88;
  }

  .kit-editor-grid {
    display: grid;
    grid-template-columns: minmax(0, 1fr) 244px;
    gap: 0.75rem;
    width: 100%;
    height: 100%;
    min-height: 0;
    box-sizing: border-box;
  }

  .kit-controls-col {
    display: flex;
    flex-direction: column;
    gap: 0.55rem;
    padding: 0.75rem;
    background: #080e18;
    border: 1px solid rgba(0, 229, 255, 0.2);
    border-radius: 0.55rem;
    min-width: 0;
    min-height: 0;
    overflow-y: auto;
    overflow-x: hidden;
    touch-action: pan-y;
    -webkit-overflow-scrolling: touch;
    box-sizing: border-box;
  }

  .team-identity-bar {
    display: flex;
    gap: 0.5rem;
    align-items: flex-end;
  }

  .id-field {
    display: flex;
    flex-direction: column;
    gap: 0.2rem;
    min-width: 0;
  }

  .id-field label {
    font-size: 0.68rem;
    color: #94a3b8;
    font-weight: 700;
    text-transform: uppercase;
    letter-spacing: 0.04em;
  }

  .id-field input {
    padding: 0.36rem 0.55rem;
    background: #0b111e;
    border: 1px solid rgba(255, 255, 255, 0.14);
    border-radius: 0.35rem;
    color: #f8fafc;
    font-size: 0.82rem;
    font-weight: 700;
    min-width: 0;
  }

  .id-name {
    flex: 1;
  }

  .id-tag {
    width: 74px;
    flex-shrink: 0;
  }

  .id-tag input {
    text-align: center;
    font-family: 'JetBrains Mono', monospace;
  }

  .club-identity-pill {
    display: flex;
    align-items: center;
    gap: 0.45rem;
    padding: 0.38rem 0.6rem;
    background: rgba(15, 23, 42, 0.85);
    border: 1px solid rgba(56, 189, 248, 0.25);
    border-radius: 0.4rem;
    font-size: 0.78rem;
    min-width: 0;
  }

  .club-acr-tag {
    font-family: 'JetBrains Mono', monospace;
    font-weight: 800;
    color: #00e5ff;
    flex-shrink: 0;
  }

  .club-name-txt {
    color: #f8fafc;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .club-ro-badge {
    margin-left: auto;
    font-size: 0.64rem;
    font-weight: 700;
    color: #94a3b8;
    background: rgba(148, 163, 184, 0.14);
    padding: 2px 6px;
    border-radius: 999px;
    flex-shrink: 0;
  }

  .kit-palette-box {
    display: flex;
    flex-direction: column;
    gap: 0.4rem;
    padding: 0.5rem;
    background: rgba(11, 17, 30, 0.75);
    border: 1px solid rgba(255, 255, 255, 0.08);
    border-radius: 0.45rem;
  }

  .kit-channel-tabs {
    display: grid;
    grid-template-columns: repeat(3, 1fr);
    gap: 0.32rem;
  }

  .kit-channel-btn {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 0.3rem;
    padding: 0.34rem 0.35rem;
    background: #0b111e;
    border: 1px solid rgba(255, 255, 255, 0.12);
    border-radius: 0.36rem;
    color: #94a3b8;
    font-size: 0.72rem;
    font-weight: 700;
    cursor: pointer;
    white-space: nowrap;
  }

  .kit-channel-btn.active {
    background: rgba(0, 229, 255, 0.16);
    border-color: #00e5ff;
    color: #f8fafc;
  }

  .channel-dot {
    width: 11px;
    height: 11px;
    border-radius: 50%;
    border: 1.5px solid rgba(255, 255, 255, 0.5);
    flex-shrink: 0;
  }

  .palette-meta {
    display: flex;
    align-items: center;
    justify-content: space-between;
    font-size: 0.68rem;
    color: #94a3b8;
  }

  .palette-meta strong {
    color: #00e5ff;
    font-weight: 700;
  }

  .patterns-block :global(.pattern-card:disabled) {
    cursor: default;
  }

  .outline-toggle-row {
    display: inline-flex;
    align-items: center;
    gap: 0.45rem;
    cursor: pointer;
    user-select: none;
    padding: 0.15rem 0.1rem;
  }

  .outline-toggle-row input {
    position: absolute;
    opacity: 0;
    width: 0;
    height: 0;
  }

  .outline-box-ui {
    width: 16px;
    height: 16px;
    background: #0b111e;
    border: 1.5px solid rgba(0, 229, 255, 0.5);
    border-radius: 4px;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    flex-shrink: 0;
  }

  .outline-toggle-row input:checked ~ .outline-box-ui {
    background: #00e5ff;
    border-color: #00e5ff;
  }

  .outline-toggle-row input:focus-visible ~ .outline-box-ui {
    outline: var(--focus-ring-width, 2px) solid var(--focus-ring-color, #00e5ff);
    outline-offset: var(--focus-ring-offset, 2px);
    box-shadow: 0 0 0 var(--focus-ring-width, 2px) var(--focus-ring-inner, #050811);
  }

  .outline-toggle-row input:checked ~ .outline-box-ui::after {
    content: '';
    width: 4px;
    height: 8px;
    border: solid #050811;
    border-width: 0 2px 2px 0;
    transform: rotate(45deg);
    margin-bottom: 2px;
  }

  .outline-label-txt {
    font-size: 0.74rem;
    color: #e2e8f0;
    font-weight: 600;
  }

  .patterns-block {
    display: flex;
    flex-direction: column;
    gap: 0.32rem;
  }

  .patterns-title {
    font-size: 0.72rem;
    color: #94a3b8;
    font-weight: 600;
  }

  .patterns-title strong {
    color: #f8fafc;
  }

  .patterns-block :global(.patterns-grid) {
    display: grid;
    grid-template-columns: repeat(8, minmax(0, 1fr));
    gap: 0.28rem;
  }

  .patterns-block :global(.pattern-card) {
    display: flex;
    align-items: center;
    justify-content: center;
    padding: 0.26rem;
    background: rgba(11, 17, 30, 0.72);
    border: 1px solid rgba(255, 255, 255, 0.1);
    border-radius: 0.4rem;
    cursor: pointer;
  }

  .patterns-block :global(.pattern-card.active) {
    border-color: #00e5ff;
    background: rgba(0, 229, 255, 0.18);
  }

  .patterns-block :global(.pattern-card:focus-visible) {
    outline: var(--focus-ring-width, 2px) solid var(--focus-ring-color, #00e5ff);
    outline-offset: var(--focus-ring-offset, 2px);
    box-shadow: 0 0 0 var(--focus-ring-width, 2px) var(--focus-ring-inner, #050811);
  }

  .pattern-sample {
    width: 24px;
    height: 24px;
    border-radius: 50%;
    border: 1.5px solid rgba(255, 255, 255, 0.25);
  }

  /* Columna derecha fija: Local / Visitante + Vista previa + Nube */
  .kit-preview-col {
    display: flex;
    flex-direction: column;
    align-items: stretch;
    gap: 0.5rem;
    padding: 0.65rem;
    background: #080e18;
    border: 1px solid rgba(0, 229, 255, 0.2);
    border-radius: 0.55rem;
    min-width: 0;
    min-height: 0;
    justify-content: space-between;
    box-sizing: border-box;
  }

  .team-variant-tabs {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 0.35rem;
  }

  .variant-pill {
    padding: 0.4rem 0.45rem;
    background: #101928;
    border: 1px solid rgba(255, 255, 255, 0.12);
    border-radius: 0.4rem;
    color: #94a3b8;
    font-size: 0.75rem;
    font-weight: 800;
    cursor: pointer;
    white-space: nowrap;
  }

  .variant-pill.local.active {
    background: rgba(231, 76, 60, 0.2);
    border-color: #e74c3c;
    color: #ff7b7b;
  }

  .variant-pill.visitor.active {
    background: rgba(0, 229, 255, 0.16);
    border-color: #00e5ff;
    color: #67e8f9;
  }

  .tactical-pitch-box {
    flex: 1;
    min-height: 120px;
    width: 100%;
    background: #143521;
    border: 2px solid rgba(255, 255, 255, 0.18);
    border-radius: 0.45rem;
    position: relative;
    display: flex;
    align-items: center;
    justify-content: center;
    overflow: hidden;
    padding: 0.45rem;
    box-sizing: border-box;
  }

  .tactical-pitch-lines {
    position: absolute;
    inset: 8px;
    border: 1px solid rgba(255, 255, 255, 0.28);
    pointer-events: none;
  }

  .tactical-pitch-lines::after {
    content: '';
    position: absolute;
    top: 50%;
    left: 50%;
    transform: translate(-50%, -50%);
    width: 58px;
    height: 58px;
    border: 1px solid rgba(255, 255, 255, 0.28);
    border-radius: 50%;
  }

  .preview-pair {
    position: relative;
    z-index: 2;
    width: 100%;
    display: flex;
    align-items: center;
    justify-content: space-evenly;
    gap: 0.4rem;
    flex-wrap: wrap;
  }

  .preview-cell {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 0.28rem;
  }

  .preview-cell-label {
    font-family: 'JetBrains Mono', monospace;
    font-size: 0.58rem;
    font-weight: 700;
    color: rgba(255, 255, 255, 0.78);
    letter-spacing: 0.06em;
    text-transform: uppercase;
  }

  .kit-live-disc {
    width: 56px;
    height: 56px;
    border-radius: 50%;
    border: 3px solid;
    display: flex;
    align-items: center;
    justify-content: center;
    overflow: hidden;
  }

  .captain-num {
    font-family: 'JetBrains Mono', monospace;
    font-size: 1.15rem;
    font-weight: 900;
    letter-spacing: -0.04em;
  }

  .cloud-sync-pill {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 0.32rem;
    padding: 0.3rem 0.45rem;
    border-radius: 999px;
    font-size: 0.66rem;
    font-weight: 700;
    background: rgba(15, 23, 42, 0.9);
    border: 1px solid rgba(148, 163, 184, 0.25);
    color: #94a3b8;
    text-align: center;
  }

  .cloud-sync-pill.is-saving {
    border-color: rgba(250, 204, 21, 0.45);
    color: #fde047;
  }

  .cloud-sync-pill.is-saved {
    border-color: rgba(52, 211, 153, 0.45);
    color: #34d399;
  }

  .cloud-sync-pill.is-error {
    border-color: rgba(248, 113, 113, 0.5);
    color: #fca5a5;
  }

  .sync-dot {
    width: 7px;
    height: 7px;
    border-radius: 50%;
    background: #fde047;
    animation: syncPulse 1s ease-in-out infinite;
  }

  @keyframes syncPulse {
    0%,
    100% {
      opacity: 0.4;
    }
    50% {
      opacity: 1;
    }
  }

  /* Compact Mobile Landscape (740x360, 667x375): 2 columnas SIEMPRE visibles */
  @media (max-height: 520px), (max-width: 960px) {
    .kit-editor-grid {
      grid-template-columns: minmax(0, 1fr) 168px;
      gap: 0.45rem;
    }

    .kit-controls-col {
      padding: 0.48rem;
      gap: 0.38rem;
    }

    .id-field input {
      padding: 0.26rem 0.42rem;
      font-size: 0.74rem;
    }

    .id-tag {
      width: 60px;
    }

    .kit-palette-box {
      padding: 0.36rem;
      gap: 0.28rem;
    }

    .kit-channel-btn {
      padding: 0.26rem 0.22rem;
      font-size: 0.66rem;
    }

    .kit-palette-box :global(.palette-swatch-grid) {
      grid-template-columns: repeat(7, minmax(0, 1fr));
      gap: 0.2rem;
    }

    .kit-palette-box :global(.palette-swatch) {
      min-height: 20px;
      max-height: 24px;
    }

    .patterns-block :global(.patterns-grid) {
      grid-template-columns: repeat(8, minmax(0, 1fr));
      gap: 0.2rem;
    }

    .patterns-block :global(.pattern-card) {
      padding: 0.18rem;
    }

    .pattern-sample {
      width: 20px;
      height: 20px;
    }

    .kit-preview-col {
      padding: 0.45rem;
      gap: 0.35rem;
    }

    .variant-pill {
      padding: 0.3rem 0.3rem;
      font-size: 0.68rem;
    }

    .tactical-pitch-box {
      min-height: 98px;
      padding: 0.3rem;
    }

    .preview-pair {
      flex-direction: column;
      gap: 0.35rem;
    }

    .kit-live-disc {
      width: 48px;
      height: 48px;
    }

    .captain-num {
      font-size: 1rem;
    }

    .cloud-sync-pill {
      font-size: 0.6rem;
      padding: 0.22rem 0.34rem;
    }
  }

  /* Contenedor estrecho (ej. ClubView en móvil horizontal ~370px): vista previa arriba horizontal + controles 100% */
  @container (max-width: 430px) {
    .kit-editor-grid {
      grid-template-columns: 1fr;
      grid-template-rows: auto minmax(0, 1fr);
      gap: 0.4rem;
    }

    .kit-preview-col {
      order: -1;
      padding: 0.4rem;
      gap: 0.3rem;
    }

    .preview-pair {
      flex-direction: row;
      justify-content: space-evenly;
    }

    .tactical-pitch-box {
      min-height: 76px;
      padding: 0.28rem 0.4rem;
    }

    .kit-live-disc {
      width: 44px;
      height: 44px;
    }

    .captain-num {
      font-size: 0.92rem;
    }

    .kit-palette-box :global(.palette-swatch-grid) {
      grid-template-columns: repeat(7, minmax(0, 1fr));
      gap: 0.22rem;
    }

    .patterns-block :global(.patterns-grid) {
      grid-template-columns: repeat(8, minmax(0, 1fr));
      gap: 0.2rem;
    }
  }

  /* Portrait muy estrecho: vista previa arriba + controles abajo */
  @media (max-width: 500px) and (min-height: 521px) {
    .kit-editor-grid {
      grid-template-columns: 1fr;
      grid-template-rows: auto minmax(0, 1fr);
    }

    .kit-preview-col {
      order: -1;
    }

    .preview-pair {
      flex-direction: row;
    }

    .kit-palette-box :global(.palette-swatch-grid) {
      grid-template-columns: repeat(7, minmax(0, 1fr));
    }
  }
</style>
