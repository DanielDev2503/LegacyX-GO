<script lang="ts">
  import { gameUI } from '../../state/gameUI.svelte.js';
  import { soundFX } from '../../../audio/SoundFX.js';
  import { tooltip } from '../../actions/tooltip.js';
</script>

<section class="graphics-card video-section-card" aria-labelledby="video-card-players">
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
        <circle cx="12" cy="12" r="9"></circle>
        <path d="M12 3a9 9 0 0 1 6 15.7"></path>
        <circle cx="12" cy="12" r="3"></circle>
      </svg>
    </span>
    <div>
      <h4 id="video-card-players" class="card-title">Jugadores y Efectos Visuales</h4>
      <p class="video-card-sub">
        Visibilidad de discos, indicadores sociales y efectos sobre el campo
      </p>
    </div>
  </div>

  <div class="toggles-column video-toggles-list">
    <!-- Ver avatares de cada jugador -->
    <div class="video-setting-row">
      <div class="setting-copy">
        <span class="setting-title">Ver avatares de cada jugador</span>
        <span class="setting-desc"
          >Al desactivarlo, los discos muestran únicamente el color y diseño de su camiseta.</span
        >
      </div>
      <div class="setting-control">
        <label class="switch-toggle" aria-label="Ver avatares de cada jugador">
          <input
            type="checkbox"
            checked={gameUI.settings.showPlayerAvatars !== false}
            onchange={(e) => {
              soundFX.playUIClick();
              gameUI.settings.showPlayerAvatars = (e.currentTarget as HTMLInputElement).checked;
              gameUI.saveSettings();
            }}
          />
          <span class="toggle-slider"></span>
        </label>
      </div>
    </div>

    <!-- Mostrar burbuja de escribiendo -->
    <div class="video-setting-row">
      <div class="setting-copy">
        <span class="setting-title">Mostrar burbuja de escribiendo</span>
        <span class="setting-desc"
          >Muestra u oculta el indicador sobre el jugador cuando está escribiendo en el chat.</span
        >
      </div>
      <div class="setting-control">
        <label class="switch-toggle" aria-label="Mostrar burbuja de escribiendo">
          <input
            type="checkbox"
            checked={gameUI.settings.showTypingIndicator !== false}
            onchange={(e) => {
              soundFX.playUIClick();
              gameUI.settings.showTypingIndicator = (e.currentTarget as HTMLInputElement).checked;
              gameUI.saveSettings();
            }}
          />
          <span class="toggle-slider"></span>
        </label>
      </div>
    </div>

    <!-- Resplandor / Aura en jugadores -->
    <div class="video-setting-row">
      <div class="setting-copy">
        <span class="setting-title label-with-tooltip">
          Resplandor / Aura en jugadores
          <span
            class="info-tooltip-wrapper"
            tabindex="0"
            role="button"
            aria-label="Info aura"
            use:tooltip={'Aura neón distintiva alrededor del disco del jugador'}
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
          >Halo luminoso alrededor de los discos para distinguir el ritmo en cancha</span
        >
      </div>
      <div class="setting-control">
        <label class="switch-toggle" aria-label="Resplandor de jugadores">
          <input
            type="checkbox"
            checked={gameUI.settings.playerGlowEnabled}
            onchange={(e) => {
              soundFX.playUIClick();
              gameUI.settings.playerGlowEnabled = (e.currentTarget as HTMLInputElement).checked;
              gameUI.saveSettings();
            }}
          />
          <span class="toggle-slider"></span>
        </label>
      </div>
    </div>

    <!-- Estela de curva Magnus -->
    <div class="video-setting-row">
      <div class="setting-copy">
        <span class="setting-title label-with-tooltip">
          Estela de curva Magnus
          <span
            class="info-tooltip-wrapper"
            tabindex="0"
            role="button"
            aria-label="Info estela"
            use:tooltip={'Rastro visual curvado al aplicar efecto de giro al balón'}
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
          >Trayectoria luminosa neón cuando el balón lleva efecto de giro</span
        >
      </div>
      <div class="setting-control">
        <label class="switch-toggle" aria-label="Estela de curva Magnus">
          <input
            type="checkbox"
            checked={gameUI.settings.magnusTrailEnabled}
            onchange={(e) => {
              soundFX.playUIClick();
              gameUI.settings.magnusTrailEnabled = (e.currentTarget as HTMLInputElement).checked;
              gameUI.settings.ballTrailEnabled = gameUI.settings.magnusTrailEnabled;
              gameUI.saveSettings();
            }}
          />
          <span class="toggle-slider"></span>
        </label>
      </div>
    </div>

    <!-- Efecto de fuego en tiros (>950 px/s) -->
    <div class="video-setting-row">
      <div class="setting-copy">
        <span class="setting-title label-with-tooltip">
          Efecto de fuego en tiros (&gt;950 px/s)
          <span
            class="info-tooltip-wrapper"
            tabindex="0"
            role="button"
            aria-label="Info fuego"
            use:tooltip={'Llamas visuales en lanzamientos de alta potencia'}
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
          >Ignición en el balón al superar los 950 px/s tras un remate potente</span
        >
      </div>
      <div class="setting-control">
        <label class="switch-toggle" aria-label="Efecto de fuego">
          <input
            type="checkbox"
            checked={gameUI.settings.fireShotEnabled}
            onchange={(e) => {
              soundFX.playUIClick();
              gameUI.settings.fireShotEnabled = (e.currentTarget as HTMLInputElement).checked;
              gameUI.saveSettings();
            }}
          />
          <span class="toggle-slider"></span>
        </label>
      </div>
    </div>

    <!-- Sacudida de pantalla (Screen shake) -->
    <div class="video-setting-row">
      <div class="setting-copy">
        <span class="setting-title label-with-tooltip">
          Sacudida de pantalla (Screen shake)
          <span
            class="info-tooltip-wrapper"
            tabindex="0"
            role="button"
            aria-label="Info screen shake"
            use:tooltip={'Vibración sutil al impactar postes o marcar gol'}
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
        <span class="setting-desc">Micro-vibración de cámara en goles y choques con los postes</span
        >
      </div>
      <div class="setting-control">
        <label class="switch-toggle" aria-label="Screen shake">
          <input
            type="checkbox"
            checked={gameUI.screenShake}
            onchange={(e) => {
              soundFX.playUIClick();
              gameUI.screenShake = (e.currentTarget as HTMLInputElement).checked;
            }}
          />
          <span class="toggle-slider"></span>
        </label>
      </div>
    </div>

    <!-- Etiquetas de Posición Táctica en Cancha (GK / DFC / MC / ST) -->
    <div class="video-setting-row">
      <div class="setting-copy">
        <span class="setting-title">Etiquetas de posición en cancha (GK / DFC / MC / ST)</span>
        <span class="setting-desc"
          >Muestra una pequeña insignia táctica debajo de cada jugador según su zona asignada</span
        >
      </div>
      <div class="setting-control">
        <label class="switch-toggle" aria-label="Etiquetas de posición en cancha">
          <input
            type="checkbox"
            data-testid="toggle-position-tags"
            checked={gameUI.settings.showPositionTags !== false}
            onchange={(e) => {
              soundFX.playUIClick();
              gameUI.settings.showPositionTags = (e.currentTarget as HTMLInputElement).checked;
              gameUI.saveSettings();
            }}
          />
          <span class="toggle-slider"></span>
        </label>
      </div>
    </div>

    <!-- Mostrar nombres de jugadores en cancha -->
    <div class="video-setting-row">
      <div class="setting-copy">
        <span class="setting-title">Mostrar nombres en cancha</span>
        <span class="setting-desc"
          >Muestra el apodo del jugador debajo de su disco y encima de su etiqueta de posición</span
        >
      </div>
      <div class="setting-control">
        <label class="switch-toggle" aria-label="Mostrar nombres en cancha">
          <input
            type="checkbox"
            data-testid="toggle-player-nicknames"
            checked={gameUI.settings.showPlayerNicknames !== false}
            onchange={(e) => {
              soundFX.playUIClick();
              gameUI.settings.showPlayerNicknames = (e.currentTarget as HTMLInputElement).checked;
              gameUI.saveSettings();
            }}
          />
          <span class="toggle-slider"></span>
        </label>
      </div>
    </div>

    <!-- Mostrar tarjeta de Ping y FPS -->
    <div class="video-setting-row">
      <div class="setting-copy">
        <span class="setting-title">Mostrar tarjeta de Ping y FPS</span>
        <span class="setting-desc"
          >Muestra el monitor en vivo de latencia (ms) y cuadros por segundo en una esquina durante
          el partido</span
        >
      </div>
      <div class="setting-control">
        <label class="switch-toggle" aria-label="Mostrar tarjeta de Ping y FPS">
          <input
            type="checkbox"
            data-testid="toggle-telemetry-card"
            checked={gameUI.settings.showTelemetryCard === true}
            onchange={(e) => {
              soundFX.playUIClick();
              gameUI.settings.showTelemetryCard = (e.currentTarget as HTMLInputElement).checked;
              gameUI.saveSettings();
            }}
          />
          <span class="toggle-slider"></span>
        </label>
      </div>
    </div>
  </div>
</section>
