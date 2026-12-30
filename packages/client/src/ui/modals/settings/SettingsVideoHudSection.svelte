<script lang="ts">
  import { gameUI } from '../../state/gameUI.svelte.js';
  import { soundFX } from '../../../audio/SoundFX.js';
  import { tooltip } from '../../actions/tooltip.js';
  import AccessibleRangeSlider from '../../components/AccessibleRangeSlider.svelte';
</script>

<section class="graphics-card video-section-card" aria-labelledby="video-card-hud">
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
        <rect x="3" y="3" width="18" height="18" rx="2"></rect>
        <line x1="3" y1="9" x2="21" y2="9"></line>
        <line x1="9" y1="21" x2="9" y2="9"></line>
      </svg>
    </span>
    <div>
      <h4 id="video-card-hud" class="card-title">Interfaz, Chat y Minimapa</h4>
      <p class="video-card-sub">Transparencias del HUD, radar táctico y avisos en cancha</p>
    </div>
  </div>

  <!-- Opacidad del chat -->
  <div class="slider-block">
    <div class="slider-meta">
      <div class="setting-copy">
        <span class="setting-title label-with-tooltip">
          <span id="video-chat-opacity-label">Opacidad del chat</span>
          <span
            class="info-tooltip-wrapper"
            tabindex="0"
            role="button"
            aria-label="Info opacidad chat"
            use:tooltip={'Transparencia del cuadro de chat durante el partido'}
          >
            <svg
              class="info-help-icon"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              stroke-width="2"
            >
              <circle cx="12" cy="12" r="10"></circle>
              <line x1="12" y1="16" x2="12" y2="12"></line>
              <line x1="12" y1="8" x2="12.01" y2="8"></line>
            </svg>
          </span>
        </span>
        <span class="setting-desc"
          >Controla la visibilidad del fondo y mensajes del chat en partido</span
        >
      </div>
      <strong class="param-val-pill">{Math.round(gameUI.settings.chatOpacity)}%</strong>
    </div>
    <AccessibleRangeSlider
      labelledBy="video-chat-opacity-label"
      min={10}
      max={100}
      step={5}
      style="--val-percent: {((gameUI.settings.chatOpacity - 10) / 90) * 100}%;"
      value={gameUI.settings.chatOpacity}
      oninput={(e) => {
        gameUI.settings.chatOpacity = Number((e.currentTarget as HTMLInputElement).value);
        gameUI.saveSettings();
      }}
    />
  </div>

  <div class="card-inner-divider"></div>

  <!-- Minimapa activo -->
  <div class="video-setting-row">
    <div class="setting-copy">
      <span class="setting-title label-with-tooltip">
        Minimapa activo
        <span
          class="info-tooltip-wrapper"
          tabindex="0"
          role="button"
          aria-label="Info minimapa"
          use:tooltip={'Radar táctico de posiciones en la esquina de la pantalla'}
        >
          <svg
            class="info-help-icon"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            stroke-width="2"
          >
            <circle cx="12" cy="12" r="10"></circle>
            <line x1="12" y1="16" x2="12" y2="12"></line>
            <line x1="12" y1="8" x2="12.01" y2="8"></line>
          </svg>
        </span>
      </span>
      <span class="setting-desc">Muestra el radar táctico en tiempo real con jugadores y balón</span
      >
    </div>
    <div class="setting-control">
      <label class="switch-toggle" aria-label="Minimapa activo">
        <input
          type="checkbox"
          checked={gameUI.settings.minimapEnabled}
          onchange={(e) => {
            soundFX.playUIClick();
            gameUI.settings.minimapEnabled = (e.currentTarget as HTMLInputElement).checked;
            gameUI.saveSettings();
          }}
        />
        <span class="toggle-slider"></span>
      </label>
    </div>
  </div>

  <!-- Tamaño del minimapa -->
  <div class="video-setting-row wrap-on-narrow">
    <div class="setting-copy">
      <span class="setting-title">Tamaño del minimapa</span>
      <span class="setting-desc">Escala visual del radar en la esquina inferior</span>
    </div>
    <div class="setting-control">
      <div class="segmented-pills">
        <button
          type="button"
          class="seg-pill"
          class:active={gameUI.settings.minimapSize === 'small'}
          onclick={() => {
            soundFX.playUIClick();
            gameUI.settings.minimapSize = 'small';
            gameUI.saveSettings();
          }}
        >
          Pequeño
        </button>
        <button
          type="button"
          class="seg-pill"
          class:active={gameUI.settings.minimapSize === 'medium'}
          onclick={() => {
            soundFX.playUIClick();
            gameUI.settings.minimapSize = 'medium';
            gameUI.saveSettings();
          }}
        >
          Mediano
        </button>
        <button
          type="button"
          class="seg-pill"
          class:active={gameUI.settings.minimapSize === 'large'}
          onclick={() => {
            soundFX.playUIClick();
            gameUI.settings.minimapSize = 'large';
            gameUI.saveSettings();
          }}
        >
          Grande
        </button>
      </div>
    </div>
  </div>

  <!-- Cosméticos VFX en Cancha -->
  <div class="video-setting-row wrap-on-narrow">
    <div class="setting-copy">
      <span class="setting-title">Cosméticos VFX en Cancha</span>
      <span class="setting-desc"
        >Controla estelas de Turbo, Magnus y Explosiones visibles en partido</span
      >
    </div>
    <div class="setting-control">
      <div class="segmented-pills">
        <button
          type="button"
          class="seg-pill"
          class:active={gameUI.settings.vfxCosmeticMode === 'all'}
          onclick={() => {
            soundFX.playUIClick();
            gameUI.settings.vfxCosmeticMode = 'all';
            gameUI.saveSettings();
          }}
        >
          Todos
        </button>
        <button
          type="button"
          class="seg-pill"
          class:active={gameUI.settings.vfxCosmeticMode === 'self_only'}
          onclick={() => {
            soundFX.playUIClick();
            gameUI.settings.vfxCosmeticMode = 'self_only';
            gameUI.saveSettings();
          }}
        >
          Solo míos
        </button>
        <button
          type="button"
          class="seg-pill"
          class:active={gameUI.settings.vfxCosmeticMode === 'basic'}
          onclick={() => {
            soundFX.playUIClick();
            gameUI.settings.vfxCosmeticMode = 'basic';
            gameUI.saveSettings();
          }}
        >
          Básico
        </button>
      </div>
    </div>
  </div>

  <!-- Opacidad del minimapa -->
  <div class="slider-block">
    <div class="slider-meta">
      <div class="setting-copy">
        <span class="setting-title label-with-tooltip">
          <span id="video-minimap-opacity-label">Opacidad del minimapa</span>
          <span
            class="info-tooltip-wrapper"
            tabindex="0"
            role="button"
            aria-label="Info opacidad minimapa"
            use:tooltip={'Transparencia del radar sobre el campo de juego'}
          >
            <svg
              class="info-help-icon"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              stroke-width="2"
            >
              <circle cx="12" cy="12" r="10"></circle>
              <line x1="12" y1="16" x2="12" y2="12"></line>
              <line x1="12" y1="8" x2="12.01" y2="8"></line>
            </svg>
          </span>
        </span>
        <span class="setting-desc">Ajusta la transparencia del radar sobre la cancha</span>
      </div>
      <strong class="param-val-pill">{Math.round(gameUI.settings.minimapOpacity)}%</strong>
    </div>
    <AccessibleRangeSlider
      labelledBy="video-minimap-opacity-label"
      min={10}
      max={100}
      step={5}
      style="--val-percent: {((gameUI.settings.minimapOpacity - 10) / 90) * 100}%;"
      value={gameUI.settings.minimapOpacity}
      oninput={(e) => {
        gameUI.settings.minimapOpacity = Number((e.currentTarget as HTMLInputElement).value);
        gameUI.saveSettings();
      }}
    />
  </div>

  <!-- Cono de visión / recuadro de cámara en minimapa -->
  <div class="video-setting-row">
    <div class="setting-copy">
      <span class="setting-title label-with-tooltip">
        Cono de visión en minimapa
        <span
          class="info-tooltip-wrapper"
          tabindex="0"
          role="button"
          aria-label="Info cono de visión"
          use:tooltip={'Área proyectada de la cámara visible en el radar'}
        >
          <svg
            class="info-help-icon"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            stroke-width="2"
          >
            <circle cx="12" cy="12" r="10"></circle>
            <line x1="12" y1="16" x2="12" y2="12"></line>
            <line x1="12" y1="8" x2="12.01" y2="8"></line>
          </svg>
        </span>
      </span>
      <span class="setting-desc">Dibuja el recuadro de cámara visible dentro del minimapa</span>
    </div>
    <div class="setting-control">
      <label class="switch-toggle" aria-label="Cono de visión de cámara">
        <input
          type="checkbox"
          checked={gameUI.settings.cameraFrustumOnMinimap}
          onchange={(e) => {
            soundFX.playUIClick();
            gameUI.settings.cameraFrustumOnMinimap = (e.currentTarget as HTMLInputElement).checked;
            gameUI.settings.minimapCameraFrustum = gameUI.settings.cameraFrustumOnMinimap;
            gameUI.saveSettings();
          }}
        />
        <span class="toggle-slider"></span>
      </label>
    </div>
  </div>

  <div class="card-inner-divider"></div>

  <!-- Indicadores perimetrales / fuera de pantalla -->
  <div class="video-setting-row">
    <div class="setting-copy">
      <span class="setting-title label-with-tooltip">
        Indicadores perimetrales
        <span
          class="info-tooltip-wrapper"
          tabindex="0"
          role="button"
          aria-label="Info indicadores"
          use:tooltip={'Flechas direccionales para jugadores fuera de pantalla'}
        >
          <svg
            class="info-help-icon"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            stroke-width="2"
          >
            <circle cx="12" cy="12" r="10"></circle>
            <line x1="12" y1="16" x2="12" y2="12"></line>
            <line x1="12" y1="8" x2="12.01" y2="8"></line>
          </svg>
        </span>
      </span>
      <span class="setting-desc"
        >Marcadores en los bordes para ubicar jugadores fuera de pantalla</span
      >
    </div>
    <div class="setting-control">
      <label class="switch-toggle" aria-label="Indicadores perimetrales">
        <input
          type="checkbox"
          checked={gameUI.settings.offscreenIndicatorsEnabled}
          onchange={(e) => {
            soundFX.playUIClick();
            gameUI.settings.offscreenIndicatorsEnabled = (
              e.currentTarget as HTMLInputElement
            ).checked;
            gameUI.settings.offscreenIndicators = gameUI.settings.offscreenIndicatorsEnabled;
            gameUI.saveSettings();
          }}
        />
        <span class="toggle-slider"></span>
      </label>
    </div>
  </div>

  <!-- Textos flotantes de puntos / eventos -->
  <div class="video-setting-row">
    <div class="setting-copy">
      <span class="setting-title label-with-tooltip">
        Textos flotantes de puntos / eventos
        <span
          class="info-tooltip-wrapper"
          tabindex="0"
          role="button"
          aria-label="Info textos flotantes"
          use:tooltip={'Notificaciones dinámicas de puntos y eventos en pantalla (personalizables por categoría)'}
        >
          <svg
            class="info-help-icon"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            stroke-width="2"
          >
            <circle cx="12" cy="12" r="10"></circle>
            <line x1="12" y1="16" x2="12" y2="12"></line>
            <line x1="12" y1="8" x2="12.01" y2="8"></line>
          </svg>
        </span>
      </span>
      <span class="setting-desc">Etiquetas emergentes al anotar, asistir o atajar en cancha</span>
    </div>
    <div class="setting-control">
      <label class="switch-toggle" aria-label="Textos flotantes">
        <input
          type="checkbox"
          checked={gameUI.settings.floatingPointsEnabled}
          onchange={(e) => {
            soundFX.playUIClick();
            gameUI.settings.floatingPointsEnabled = (e.currentTarget as HTMLInputElement).checked;
            gameUI.saveSettings();
          }}
        />
        <span class="toggle-slider"></span>
      </label>
    </div>
  </div>

  {#if gameUI.settings.floatingPointsEnabled}
    <div class="floating-subtoggles-grid" aria-label="Categorías de textos flotantes">
      <label class="floating-subtoggle-chip">
        <input
          type="checkbox"
          checked={gameUI.settings.floatingGoals}
          onchange={(e) => {
            gameUI.settings.floatingGoals = (e.currentTarget as HTMLInputElement).checked;
            gameUI.saveSettings();
          }}
        />
        <span>Goles (+100)</span>
      </label>
      <label class="floating-subtoggle-chip">
        <input
          type="checkbox"
          checked={gameUI.settings.floatingAssists}
          onchange={(e) => {
            gameUI.settings.floatingAssists = (e.currentTarget as HTMLInputElement).checked;
            gameUI.saveSettings();
          }}
        />
        <span>Asistencias (+50)</span>
      </label>
      <label class="floating-subtoggle-chip">
        <input
          type="checkbox"
          checked={gameUI.settings.floatingSaves}
          onchange={(e) => {
            gameUI.settings.floatingSaves = (e.currentTarget as HTMLInputElement).checked;
            gameUI.saveSettings();
          }}
        />
        <span>Atajadas (+30)</span>
      </label>
      <label class="floating-subtoggle-chip">
        <input
          type="checkbox"
          checked={gameUI.settings.floatingShots}
          onchange={(e) => {
            gameUI.settings.floatingShots = (e.currentTarget as HTMLInputElement).checked;
            gameUI.saveSettings();
          }}
        />
        <span>Tiros al arco (+20)</span>
      </label>
      <label class="floating-subtoggle-chip">
        <input
          type="checkbox"
          checked={gameUI.settings.floatingPasses}
          onchange={(e) => {
            gameUI.settings.floatingPasses = (e.currentTarget as HTMLInputElement).checked;
            gameUI.saveSettings();
          }}
        />
        <span>Pases (+10)</span>
      </label>
      <label class="floating-subtoggle-chip">
        <input
          type="checkbox"
          checked={gameUI.settings.floatingHattricks}
          onchange={(e) => {
            gameUI.settings.floatingHattricks = (e.currentTarget as HTMLInputElement).checked;
            gameUI.saveSettings();
          }}
        />
        <span>Hat-Tricks</span>
      </label>
      <label class="floating-subtoggle-chip">
        <input
          type="checkbox"
          checked={gameUI.settings.floatingOwnGoals}
          onchange={(e) => {
            gameUI.settings.floatingOwnGoals = (e.currentTarget as HTMLInputElement).checked;
            gameUI.saveSettings();
          }}
        />
        <span>Autogoles (-50)</span>
      </label>
    </div>
  {/if}
</section>
