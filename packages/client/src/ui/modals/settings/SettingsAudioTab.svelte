<script lang="ts">
  import { gameUI } from '../../state/gameUI.svelte.js';
  import { soundFX } from '../../../audio/SoundFX.js';
  import { musicPlayer } from '../../../audio/MusicPlayer.svelte.js';
  import AccessibleRangeSlider from '../../components/AccessibleRangeSlider.svelte';

  let showChatAccordion = $state(false);
  let showSfxAccordion = $state(false);
  let showEnvAccordion = $state(false);
</script>

<div class="tab-pane">
  <div class="section-header-row">
    <h3 class="section-heading">Audio y Efectos Sonoros</h3>
  </div>

  <div class="settings-scroll-area">
    <!-- Full-Width Master Volume Card con switch de "Silenciar todo" integrado -->
    <div class="master-volume-card">
      <div class="master-header">
        <div class="master-title-box">
          <span class="master-icon" aria-hidden="true">
            <svg
              viewBox="0 0 24 24"
              width="22"
              height="22"
              fill="none"
              stroke="#00e5ff"
              stroke-width="2"
              stroke-linecap="round"
              stroke-linejoin="round"
            >
              <polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5" />
              <path d="M15.54 8.46a5 5 0 0 1 0 7.07" />
              <path d="M19.07 4.93a10 10 0 0 1 0 14.14" />
            </svg>
          </span>
          <div>
            <strong id="audio-master-volume-label" class="master-title"
              >Audio General (Master)</strong
            >
            <span class="master-desc">Control maestro de ganancia acústica</span>
          </div>
        </div>

        <div class="mute-all-toggle-wrap">
          <span class="mute-label" class:muted-active={gameUI.settings.isMuted}>
            {gameUI.settings.isMuted ? 'Silenciado' : 'Silenciar todo'}
          </span>
          <label class="switch-toggle" aria-label="Silenciar todo el audio">
            <input
              type="checkbox"
              checked={gameUI.settings.isMuted}
              onchange={(e) => {
                gameUI.settings.isMuted = (e.currentTarget as HTMLInputElement).checked;
                soundFX.setMuted(gameUI.settings.isMuted);
                musicPlayer.syncVolume();
                gameUI.saveSettings();
              }}
            />
            <span class="toggle-slider mute-slider" class:muted-active={gameUI.settings.isMuted}
            ></span>
          </label>
        </div>
      </div>

      <div class="master-slider-row">
        <AccessibleRangeSlider
          class="master-slider"
          labelledBy="audio-master-volume-label"
          min={0}
          max={1}
          step={0.01}
          style="--val-percent: {Math.round(gameUI.settings.masterVolume * 100)}%;"
          value={gameUI.settings.masterVolume}
          oninput={(e) => {
            gameUI.settings.masterVolume = Number((e.currentTarget as HTMLInputElement).value);
            soundFX.setMasterVolume(gameUI.settings.masterVolume);
            musicPlayer.syncVolume();
            gameUI.saveSettings();
          }}
        />
        <span class="volume-percent-large">{Math.round(gameUI.settings.masterVolume * 100)}%</span>
      </div>
    </div>

    <!-- Grupos secundarios en Rejilla de 2 Columnas (Desactivados en Mute) -->
    <div class="sound-grid-2col" class:sound-disabled={gameUI.settings.isMuted}>
      <!-- COLUMNA 1: Chat y Social -->
      <div class="channel-card">
        <div class="channel-header">
          <div class="channel-info">
            <span id="audio-chat-volume-label" class="channel-name">Chat y Social</span>
            <span class="channel-desc">Mensajes, menciones y emotes</span>
          </div>
          <div class="channel-actions">
            <span class="channel-val">{Math.round(gameUI.settings.chatVolume * 100)}%</span>
            <button
              type="button"
              class="accordion-btn"
              onclick={() => (showChatAccordion = !showChatAccordion)}
              title="Opciones individuales de chat"
            >
              {showChatAccordion ? '▲ Menos' : '▼ Opciones'}
            </button>
          </div>
        </div>

        <AccessibleRangeSlider
          labelledBy="audio-chat-volume-label"
          min={0}
          max={1}
          step={0.01}
          style="--val-percent: {Math.round(gameUI.settings.chatVolume * 100)}%;"
          value={gameUI.settings.chatVolume}
          oninput={(e) => {
            gameUI.settings.chatVolume = Number((e.currentTarget as HTMLInputElement).value);
            gameUI.saveSettings();
          }}
        />

        {#if showChatAccordion}
          <div class="subtoggles-box">
            <div class="subtoggle-row">
              <span>Notificación chat</span>
              <label class="switch-toggle mini" aria-label="Notificación chat">
                <input
                  type="checkbox"
                  checked={gameUI.settings.chatNormalSoundEnabled}
                  onchange={(e) => {
                    gameUI.settings.chatNormalSoundEnabled = (
                      e.currentTarget as HTMLInputElement
                    ).checked;
                    gameUI.saveSettings();
                  }}
                />
                <span class="toggle-slider"></span>
              </label>
            </div>

            <div class="subtoggle-row">
              <span>Menciones</span>
              <label class="switch-toggle mini" aria-label="Menciones">
                <input
                  type="checkbox"
                  checked={gameUI.settings.chatMentionSoundEnabled}
                  onchange={(e) => {
                    gameUI.settings.chatMentionSoundEnabled = (
                      e.currentTarget as HTMLInputElement
                    ).checked;
                    gameUI.saveSettings();
                  }}
                />
                <span class="toggle-slider"></span>
              </label>
            </div>

            <div class="subtoggle-row">
              <span>Emotes</span>
              <label class="switch-toggle mini" aria-label="Emotes">
                <input
                  type="checkbox"
                  checked={gameUI.settings.chatEmotesSoundEnabled}
                  onchange={(e) => {
                    gameUI.settings.chatEmotesSoundEnabled = (
                      e.currentTarget as HTMLInputElement
                    ).checked;
                    gameUI.saveSettings();
                  }}
                />
                <span class="toggle-slider"></span>
              </label>
            </div>

            <div class="subtoggle-row">
              <span>Silenciar avisos de Chat Global durante partidos</span>
              <label
                class="switch-toggle mini"
                aria-label="Silenciar avisos de Chat Global durante partidos"
              >
                <input
                  type="checkbox"
                  checked={gameUI.settings.muteGlobalChatInMatch}
                  onchange={(e) => {
                    gameUI.settings.muteGlobalChatInMatch = (
                      e.currentTarget as HTMLInputElement
                    ).checked;
                    gameUI.saveSettings();
                  }}
                />
                <span class="toggle-slider"></span>
              </label>
            </div>
          </div>
        {/if}
      </div>

      <!-- COLUMNA 2: SFX + Entorno -->
      <div class="col-sfx-env">
        <!-- SFX Card -->
        <div class="channel-card">
          <div class="channel-header">
            <div class="channel-info">
              <span id="audio-sfx-volume-label" class="channel-name">Efectos (SFX)</span>
              <span class="channel-desc">Impactos mecánicos y balísticos</span>
            </div>
            <div class="channel-actions">
              <span class="channel-val">{Math.round(gameUI.settings.sfxVolume * 100)}%</span>
              <button
                type="button"
                class="accordion-btn"
                onclick={() => (showSfxAccordion = !showSfxAccordion)}
                title="Opciones individuales de SFX"
              >
                {showSfxAccordion ? '▲ Menos' : '▼ Opciones'}
              </button>
            </div>
          </div>

          <AccessibleRangeSlider
            labelledBy="audio-sfx-volume-label"
            min={0}
            max={1}
            step={0.01}
            style="--val-percent: {Math.round(gameUI.settings.sfxVolume * 100)}%;"
            value={gameUI.settings.sfxVolume}
            oninput={(e) => {
              gameUI.settings.sfxVolume = Number((e.currentTarget as HTMLInputElement).value);
              gameUI.saveSettings();
            }}
          />

          {#if showSfxAccordion}
            <div class="subtoggles-box">
              <div class="subtoggle-row">
                <span>Disparo / Remate</span>
                <label class="switch-toggle mini" aria-label="Disparo / Remate">
                  <input
                    type="checkbox"
                    checked={gameUI.settings.kickSoundEnabled}
                    onchange={(e) => {
                      gameUI.settings.kickSoundEnabled = (
                        e.currentTarget as HTMLInputElement
                      ).checked;
                      gameUI.saveSettings();
                    }}
                  />
                  <span class="toggle-slider"></span>
                </label>
              </div>

              <div class="subtoggle-row">
                <span>Postes</span>
                <label class="switch-toggle mini" aria-label="Postes">
                  <input
                    type="checkbox"
                    checked={gameUI.settings.postHitSoundEnabled}
                    onchange={(e) => {
                      gameUI.settings.postHitSoundEnabled = (
                        e.currentTarget as HTMLInputElement
                      ).checked;
                      gameUI.saveSettings();
                    }}
                  />
                  <span class="toggle-slider"></span>
                </label>
              </div>
            </div>
          {/if}
        </div>

        <!-- Entorno Card -->
        <div class="channel-card">
          <div class="channel-header">
            <div class="channel-info">
              <span id="audio-env-volume-label" class="channel-name">Entorno</span>
              <span class="channel-desc">Silbato, ovaciones y ambiente</span>
            </div>
            <div class="channel-actions">
              <span class="channel-val">{Math.round(gameUI.settings.envVolume * 100)}%</span>
              <button
                type="button"
                class="accordion-btn"
                onclick={() => (showEnvAccordion = !showEnvAccordion)}
                title="Opciones individuales de entorno"
              >
                {showEnvAccordion ? '▲ Menos' : '▼ Opciones'}
              </button>
            </div>
          </div>

          <AccessibleRangeSlider
            labelledBy="audio-env-volume-label"
            min={0}
            max={1}
            step={0.01}
            style="--val-percent: {Math.round(gameUI.settings.envVolume * 100)}%;"
            value={gameUI.settings.envVolume}
            oninput={(e) => {
              gameUI.settings.envVolume = Number((e.currentTarget as HTMLInputElement).value);
              gameUI.saveSettings();
            }}
          />

          {#if showEnvAccordion}
            <div class="subtoggles-box">
              <div class="subtoggle-row">
                <span>Silbato</span>
                <label class="switch-toggle mini" aria-label="Silbato">
                  <input
                    type="checkbox"
                    checked={gameUI.settings.whistleSoundEnabled}
                    onchange={(e) => {
                      gameUI.settings.whistleSoundEnabled = (
                        e.currentTarget as HTMLInputElement
                      ).checked;
                      gameUI.saveSettings();
                    }}
                  />
                  <span class="toggle-slider"></span>
                </label>
              </div>

              <div class="subtoggle-row">
                <span>Bocina de gol</span>
                <label class="switch-toggle mini" aria-label="Bocina de gol">
                  <input
                    type="checkbox"
                    checked={gameUI.settings.goalSoundEnabled}
                    onchange={(e) => {
                      gameUI.settings.goalSoundEnabled = (
                        e.currentTarget as HTMLInputElement
                      ).checked;
                      gameUI.saveSettings();
                    }}
                  />
                  <span class="toggle-slider"></span>
                </label>
              </div>

              <div class="subtoggle-row">
                <span>Gradas / Ovación</span>
                <label class="switch-toggle mini" aria-label="Gradas y ovación">
                  <input
                    type="checkbox"
                    checked={gameUI.settings.crowdSoundEnabled}
                    onchange={(e) => {
                      gameUI.settings.crowdSoundEnabled = (
                        e.currentTarget as HTMLInputElement
                      ).checked;
                      gameUI.saveSettings();
                    }}
                  />
                  <span class="toggle-slider"></span>
                </label>
              </div>

              <div class="subtoggle-row">
                <span>Ambiente</span>
                <label class="switch-toggle mini" aria-label="Ambiente">
                  <input
                    type="checkbox"
                    checked={gameUI.settings.ambientSoundEnabled}
                    onchange={(e) => {
                      gameUI.settings.ambientSoundEnabled = (
                        e.currentTarget as HTMLInputElement
                      ).checked;
                      gameUI.saveSettings();
                    }}
                  />
                  <span class="toggle-slider"></span>
                </label>
              </div>
            </div>
          {/if}
        </div>
      </div>
    </div>

    <!-- Reproductor de Música (carpeta musica/) -->
    <div class="channel-card music-player-card" data-testid="music-player-card">
      <div class="channel-header">
        <div class="channel-info">
          <span id="audio-music-volume-label" class="channel-name"
            >Música de Fondo (carpeta <code>musica/</code>)</span
          >
          <span class="channel-desc">
            {musicPlayer.currentTrack
              ? `Sonando: ${musicPlayer.currentTrack.title}`
              : musicPlayer.tracks.length > 0
                ? `${musicPlayer.tracks.length} pista(s) disponible(s)`
                : 'Coloca archivos .mp3/.ogg/.wav en la carpeta musica/'}
          </span>
        </div>
        <div class="channel-actions">
          <span class="channel-val">{Math.round(gameUI.settings.musicVolume * 100)}%</span>
        </div>
      </div>

      <AccessibleRangeSlider
        labelledBy="audio-music-volume-label"
        min={0}
        max={1}
        step={0.01}
        style="--val-percent: {Math.round(gameUI.settings.musicVolume * 100)}%;"
        value={gameUI.settings.musicVolume}
        oninput={(e) => {
          gameUI.settings.musicVolume = Number((e.currentTarget as HTMLInputElement).value);
          musicPlayer.syncVolume();
          gameUI.saveSettings();
        }}
      />

      <div class="music-controls-row">
        <div class="music-transport-btns">
          <button
            type="button"
            class="accordion-btn"
            onclick={() => {
              soundFX.playUIClick();
              void musicPlayer.prevTrack();
            }}
            title="Pista anterior"
          >
            ⏮
          </button>
          <button
            type="button"
            class="accordion-btn music-play-btn"
            onclick={() => {
              soundFX.playUIClick();
              void musicPlayer.togglePlay();
            }}
          >
            {musicPlayer.isPlaying ? '⏸ Pausar' : '▶ Reproducir'}
          </button>
          <button
            type="button"
            class="accordion-btn"
            onclick={() => {
              soundFX.playUIClick();
              void musicPlayer.nextTrack();
            }}
            title="Siguiente pista"
          >
            ⏭
          </button>
          <button
            type="button"
            class="accordion-btn"
            onclick={() => {
              soundFX.playUIClick();
              void musicPlayer.refreshTracks();
            }}
            title="Recargar carpeta musica/"
          >
            ↻
          </button>
        </div>

        <div class="music-toggles-inline">
          <label class="music-inline-check">
            <input
              type="checkbox"
              checked={gameUI.settings.musicEnabled}
              onchange={(e) => {
                gameUI.settings.musicEnabled = (e.currentTarget as HTMLInputElement).checked;
                if (!gameUI.settings.musicEnabled) {
                  musicPlayer.pause();
                } else {
                  musicPlayer.syncVolume();
                  void musicPlayer.tryAutoStart();
                }
                gameUI.saveSettings();
              }}
            />
            <span>Activar música</span>
          </label>
          <label class="music-inline-check">
            <input
              type="checkbox"
              checked={gameUI.settings.musicInMatch}
              onchange={(e) => {
                gameUI.settings.musicInMatch = (e.currentTarget as HTMLInputElement).checked;
                musicPlayer.syncVolume();
                if (gameUI.settings.musicInMatch && gameUI.settings.musicEnabled) {
                  void musicPlayer.tryAutoStart();
                }
                gameUI.saveSettings();
              }}
            />
            <span>Sonar durante partido</span>
          </label>
        </div>
      </div>

      {#if musicPlayer.tracks.length > 0}
        <div class="music-track-pills">
          {#each musicPlayer.tracks as track, idx (track.url)}
            <button
              type="button"
              class="music-track-pill"
              class:active={musicPlayer.currentTrack?.url === track.url}
              onclick={() => {
                soundFX.playUIClick();
                void musicPlayer.play(idx);
              }}
            >
              {track.title}
            </button>
          {/each}
        </div>
      {/if}
    </div>
  </div>
</div>
