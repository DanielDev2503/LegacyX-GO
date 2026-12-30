<script lang="ts">
  import { gameUI, type CanvasResolutionMode } from '../../state/gameUI.svelte.js';
  import { soundFX } from '../../../audio/SoundFX.js';
  import InfoTooltipButton from '../../components/InfoTooltipButton.svelte';
  import RangeSlider from '../../components/RangeSlider.svelte';
  import StepperControl from '../../components/StepperControl.svelte';

  const FPS_CAP_OPTIONS: readonly { value: 0 | 30 | 60 | 120 | 144 | 240; label: string }[] = [
    { value: 30, label: '30' },
    { value: 60, label: '60' },
    { value: 120, label: '120' },
    { value: 144, label: '144' },
    { value: 240, label: '240' },
    { value: 0, label: 'Ilimitado' }
  ];

  const CANVAS_RESOLUTION_OPTIONS: readonly { value: CanvasResolutionMode; label: string }[] = [
    { value: 'auto', label: 'Auto' },
    { value: 'performance', label: 'Máx FPS (1x)' },
    { value: 'native', label: 'Nativa (Ultra)' }
  ];

  function setFpsCap(cap: 0 | 30 | 60 | 120 | 144 | 240) {
    soundFX.playUIClick();
    gameUI.settings.fpsCap = cap;
    gameUI.saveSettings();
  }

  function setCanvasResolutionMode(mode: CanvasResolutionMode) {
    soundFX.playUIClick();
    gameUI.settings.canvasResolutionMode = mode;
    gameUI.saveSettings();
  }
</script>

<section class="graphics-card video-section-card" aria-labelledby="video-card-camera">
  <div class="video-card-head">
    <span class="video-card-icon" aria-hidden="true">
      <svg
        viewBox="0 0 24 24"
        width="16"
        height="16"
        fill="none"
        stroke="currentColor"
        stroke-width="2"
        stroke-linecap="round"
        stroke-linejoin="round"
      >
        <path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z"
        ></path>
        <circle cx="12" cy="13" r="4"></circle>
      </svg>
    </span>
    <div>
      <h4 id="video-card-camera" class="card-title">Cámara y Rendimiento</h4>
      <p class="video-card-sub">Óptica de cancha, tasa de refresco y compensación visual de red</p>
    </div>
  </div>

  <!-- Zoom de la cámara -->
  <div class="slider-block">
    <div class="slider-meta">
      <div class="setting-copy">
        <span class="setting-title label-with-tooltip">
          <span id="video-camera-zoom-label">Zoom de la cámara</span>
          <InfoTooltipButton
            ariaLabel="Info zoom"
            text="Nivel de magnificación de la cámara respecto a la acción"
          />
        </span>
        <span class="setting-desc">Ajusta cuánto campo abarca tu vista durante el partido</span>
      </div>
      <strong class="param-val-pill"
        >{gameUI.settings.cameraZoom.toFixed(2)}x ({Math.round(
          gameUI.settings.cameraZoom * 100
        )}%)</strong
      >
    </div>

    <StepperControl
      variant="slider"
      decrementLabel="Reducir zoom 0.05x"
      incrementLabel="Aumentar zoom 0.05x"
      decrementSymbol="-"
      decrementDisabled={gameUI.settings.cameraZoom <= 0.4}
      incrementDisabled={gameUI.settings.cameraZoom >= 2.5}
      onDecrement={() => {
        const next = Math.max(0.4, Math.round((gameUI.settings.cameraZoom - 0.05) * 100) / 100);
        gameUI.settings.cameraZoom = next;
        gameUI.saveSettings();
      }}
      onIncrement={() => {
        const next = Math.min(2.5, Math.round((gameUI.settings.cameraZoom + 0.05) * 100) / 100);
        gameUI.settings.cameraZoom = next;
        gameUI.saveSettings();
      }}
    >
      <RangeSlider
        labelledBy="video-camera-zoom-label"
        min={0.4}
        max={2.5}
        step={0.05}
        value={gameUI.settings.cameraZoom}
        oninput={(e) => {
          const val = Math.max(
            0.4,
            Math.min(2.5, Number((e.currentTarget as HTMLInputElement).value))
          );
          gameUI.settings.cameraZoom = val;
          gameUI.saveSettings();
        }}
      />
    </StepperControl>

    <div class="zoom-presets-row">
      {#each [0.5, 0.75, 1.0, 1.25, 1.5, 2.0, 2.5] as preset}
        <button
          type="button"
          class="zoom-preset-chip"
          class:active={Math.abs(gameUI.settings.cameraZoom - preset) < 0.02}
          onclick={() => {
            gameUI.settings.cameraZoom = preset;
            gameUI.saveSettings();
          }}>{preset}x</button
        >
      {/each}
    </div>
  </div>

  <div class="card-inner-divider"></div>

  <!-- Límite de FPS -->
  <div class="video-setting-row wrap-on-narrow">
    <div class="setting-copy">
      <span class="setting-title label-with-tooltip">
        Límite de FPS
        <InfoTooltipButton
          ariaLabel="Info límite de FPS"
          text="Limita la frecuencia de renderizado visual sin alterar el paso físico fijo de 60 Hz."
        />
      </span>
      <span class="setting-desc"
        >Frecuencia máxima de cuadros por segundo (Ilimitado usa el refresco nativo)</span
      >
    </div>
    <div class="setting-control">
      <div class="segmented-pills fps-pills" role="group" aria-label="Límite de FPS">
        {#each FPS_CAP_OPTIONS as opt (opt.value)}
          <button
            type="button"
            class="seg-pill"
            class:active={(gameUI.settings.fpsCap ?? 0) === opt.value}
            onclick={() => setFpsCap(opt.value)}
          >
            {opt.label}
          </button>
        {/each}
      </div>
    </div>
  </div>

  <div class="card-inner-divider"></div>

  <!-- Resolución de Canvas (Optimización FPS en Móvil/Android) -->
  <div class="video-setting-row wrap-on-narrow">
    <div class="setting-copy">
      <span class="setting-title">Resolución de Canvas</span>
      <span class="setting-desc"
        >Auto limita la nitidez a 1.5x en móvil/app para mantener 60–120 FPS estables.</span
      >
    </div>
    <div class="setting-control">
      <div class="segmented-pills" role="group" aria-label="Resolución de Canvas">
        {#each CANVAS_RESOLUTION_OPTIONS as opt (opt.value)}
          <button
            type="button"
            class="seg-pill"
            data-testid={`canvas-res-${opt.value}`}
            class:active={(gameUI.settings.canvasResolutionMode ?? 'auto') === opt.value}
            onclick={() => setCanvasResolutionMode(opt.value)}
          >
            {opt.label}
          </button>
        {/each}
      </div>
    </div>
  </div>

  <div class="card-inner-divider"></div>

  <!-- Extrapolación automática inteligente -->
  <div class="video-setting-row">
    <div class="setting-copy">
      <span class="setting-title label-with-tooltip">
        Extrapolación automática (según ping)
        <InfoTooltipButton
          ariaLabel="Info extrapolación automática"
          text="Calcula dinámicamente la extrapolación física real (0 a 85 ms) según tu RTT, proyectando trayectorias y rebotes con @legacyx/core sin alterar al Host."
        />
      </span>
      <span class="setting-desc"
        >Ajusta automáticamente la extrapolación física real según tu latencia en sala</span
      >
    </div>
    <div class="setting-control auto-extrap-controls">
      {#if gameUI.settings.autoExtrapolation !== false}
        <span class="val-badge auto-extrap-badge">Auto: {gameUI.effectiveExtrapolationMs} ms</span>
      {/if}
      <label class="switch-toggle" aria-label="Extrapolación automática (según ping)">
        <input
          id="toggle-auto-extrapolation"
          type="checkbox"
          checked={gameUI.settings.autoExtrapolation !== false}
          onchange={(e) => {
            soundFX.playUIClick();
            gameUI.saveSettings({
              autoExtrapolation: (e.currentTarget as HTMLInputElement).checked
            });
          }}
        />
        <span class="toggle-slider"></span>
      </label>
    </div>
  </div>

  <!-- Extrapolación manual (0 - 250 ms) -->
  <div class="slider-block" class:control-dimmed={gameUI.settings.autoExtrapolation !== false}>
    <div class="slider-meta">
      <div class="setting-copy">
        <span class="setting-title label-with-tooltip">
          <span id="video-extrapolation-label">Extrapolación manual (0 - 250 ms)</span>
          {#if gameUI.settings.autoExtrapolation !== false}
            <span class="extrap-auto-status-pill">Auto activo</span>
          {/if}
          <InfoTooltipButton
            ariaLabel="Info extrapolación"
            text="Ejecuta extrapolación física real (0 a 250 ms) con @legacyx/core sobre paredes y postes sin alterar el estado del Host ni disparar eventos falsos. Comando rápido: /extrapolation <0-250>"
          />
        </span>
        <span class="setting-desc"
          >Desactiva el modo automático para fijar un adelanto manual en milisegundos</span
        >
      </div>
      <StepperControl
        variant="numeric"
        inputId="input-extrapolation-ms"
        inputAriaLabel="Extrapolación en milisegundos"
        decrementLabel="Reducir extrapolación 5 ms"
        incrementLabel="Aumentar extrapolación 5 ms"
        min={0}
        max={250}
        step={5}
        unit="ms"
        disabled={gameUI.settings.autoExtrapolation !== false}
        decrementDisabled={gameUI.extrapolationMs <= 0}
        incrementDisabled={gameUI.extrapolationMs >= 250}
        value={gameUI.extrapolationMs}
        onDecrement={() => {
          soundFX.playUIClick();
          gameUI.setExtrapolationMs(gameUI.extrapolationMs - 5);
        }}
        onIncrement={() => {
          soundFX.playUIClick();
          gameUI.setExtrapolationMs(gameUI.extrapolationMs + 5);
        }}
        onInput={(e) => {
          const raw = Number((e.currentTarget as HTMLInputElement).value);
          if (Number.isFinite(raw)) {
            gameUI.setExtrapolationMs(raw);
          }
        }}
      />
    </div>
    <RangeSlider
      id="slider-extrapolation-ms"
      labelledBy="video-extrapolation-label"
      min={0}
      max={250}
      step={5}
      disabled={gameUI.settings.autoExtrapolation !== false}
      value={gameUI.extrapolationMs}
      oninput={(e) => {
        gameUI.setExtrapolationMs(Number((e.currentTarget as HTMLInputElement).value));
      }}
    />
  </div>
</section>
