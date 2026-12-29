<script lang="ts">
  import { gameUI, type RosterPlayer } from '../../state/gameUI.svelte.js';
  import { soundFX } from '../../../audio/SoundFX.js';
  import { gameApp } from '../../../net/GameApp.js';
  import StadiumPreviewCanvas from '../../components/StadiumPreviewCanvas.svelte';
  import { formatTimeLimit, formatGoalsLimit } from './teamSelectHelpers.js';

  const {
    currentSlide,
    canSeeRoomSettings,
    canClose,
    isMatchStopped,
    isMatchPaused,
    isResumeCountdown,
    isPauseLocked,
    roomCapacity,
    redPlayers,
    bluePlayers,
    specPlayers,
    onGoToSlide,
    onChangeCapacity,
    onStartMatch,
    onStopMatch,
    onPauseToggle,
    onClose
  }: {
    currentSlide: 0 | 1 | 2 | 3;
    canSeeRoomSettings: boolean;
    canClose: boolean;
    isMatchStopped: boolean;
    isMatchPaused: boolean;
    isResumeCountdown: boolean;
    isPauseLocked: boolean;
    roomCapacity: number;
    redPlayers: RosterPlayer[];
    bluePlayers: RosterPlayer[];
    specPlayers: RosterPlayer[];
    onGoToSlide: (slide: 0 | 1 | 2 | 3) => void;
    onChangeCapacity: (delta: number) => void;
    onStartMatch: () => void;
    onStopMatch: () => void;
    onPauseToggle: () => void;
    onClose: () => void;
  } = $props();

  let isRoomPublic = $state(gameUI.activeRoom ? !gameUI.activeRoom.isPrivate : true);
  let roomPassword = $state(gameUI.activeRoom?.password || '');

  const goToSlide = (slide: 0 | 1 | 2 | 3) => onGoToSlide(slide);
  const changeCapacity = (delta: number) => onChangeCapacity(delta);
  const handleStartMatch = () => onStartMatch();
  const handleStopMatch = () => onStopMatch();
  const handlePauseToggle = () => onPauseToggle();
  const handleClose = () => onClose();
</script>

{#if canSeeRoomSettings}
  <div
    class="corridor-slide slide-settings"
    class:is-active={currentSlide === 2}
    class:slide-out-left={currentSlide > 2}
    class:slide-out-right={currentSlide < 2}
    id="slide-settings"
  >
    {#if !gameUI.isMobileLayout}
      <button
        type="button"
        id="btn-settings-to-players"
        class="external-nav-tab left-tab"
        aria-label="Volver a Lista de Jugadores"
        onclick={() => goToSlide(1)}
      >
        <span class="nav-chevron">&lt;</span>
        <span>JUGADORES</span>
      </button>
    {/if}

    <div class="team-modal-card settings-slide-card">
      <header class="modal-header">
        <div class="room-identity">
          <h2 class="room-title">AJUSTES DE SALA & CONTROL</h2>
          <span class="header-divider">|</span>
          <span class="room-id-badge">{gameUI.isHost ? 'ANFITRIÓN' : 'ADMIN'}</span>
        </div>
        <div class="header-actions">
          <button type="button" class="btn-copy-link" onclick={() => goToSlide(1)}>
            &lt; Ver Cancha
          </button>
          {#if canClose}
            <button
              type="button"
              class="btn-close-x"
              onclick={handleClose}
              aria-label="Cerrar menú"
            >
              ✕
            </button>
          {/if}
        </div>
      </header>

      <div class="settings-slide-body custom-scrollbar">
        <div class="settings-2col-grid">
          <!-- Columna Izquierda: Reglas de Partido & Estadio -->
          <div class="settings-panel-box">
            <span class="card-micro-title">REGLAS DEL PARTIDO Y ESTADIO</span>

            <div class="rules-4btn-grid">
              <!-- Tiempo -->
              <div class="rule-cartouche" title="Tiempo de partido">
                <span class="rule-cartouche-content">
                  <svg
                    class="rule-svg"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    stroke-width="2"
                    aria-hidden="true"
                  >
                    <circle cx="12" cy="13" r="8"></circle>
                    <polyline points="12 9 12 13 14.5 14.5"></polyline>
                    <line x1="9" y1="2" x2="15" y2="2"></line>
                  </svg>
                  <span class="rule-value">{formatTimeLimit(gameUI.timeLimitMinutes)}</span>
                </span>
                <span class="rule-arrow">▾</span>
                <select
                  id="select-time-limit"
                  class="rule-select-overlay"
                  value={gameUI.timeLimitMinutes}
                  disabled={(!gameUI.isAdmin && !gameUI.isHost) || gameUI.isMatchActive}
                  onchange={(e) => {
                    const val = Number((e.currentTarget as HTMLSelectElement).value);
                    soundFX.playUIClick();
                    gameUI.timeLimitMinutes = val;
                    gameUI.physicsModifiers.timeLimit = val;
                    if (gameUI.activeRoom) gameUI.activeRoom.timeLimit = val;
                    if (gameUI.isHost && !gameUI.isPracticeMode) {
                      gameApp.updateRoomConfig({ timeLimit: val });
                    }
                    gameUI.onRoomConfigChanged?.({ timeLimit: val });
                  }}
                >
                  {#each Array.from({ length: 16 }, (_, i) => i) as t}
                    <option value={t}>{formatTimeLimit(t)}</option>
                  {/each}
                </select>
              </div>

              <!-- Goles -->
              <div class="rule-cartouche" title="Límite de goles">
                <span class="rule-cartouche-content">
                  <svg
                    class="rule-svg"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    stroke-width="2"
                    aria-hidden="true"
                  >
                    <circle cx="12" cy="12" r="9"></circle>
                    <polygon points="12 7.5 15.8 10.3 14.4 14.8 9.6 14.8 8.2 10.3 12 7.5"></polygon>
                  </svg>
                  <span class="rule-value">{formatGoalsLimit(gameUI.scoreLimitGoals)}</span>
                </span>
                <span class="rule-arrow">▾</span>
                <select
                  id="select-goal-limit"
                  class="rule-select-overlay"
                  value={gameUI.scoreLimitGoals}
                  disabled={(!gameUI.isAdmin && !gameUI.isHost) || gameUI.isMatchActive}
                  onchange={(e) => {
                    const val = Number((e.currentTarget as HTMLSelectElement).value);
                    soundFX.playUIClick();
                    gameUI.scoreLimitGoals = val;
                    gameUI.physicsModifiers.scoreLimit = val;
                    if (gameUI.activeRoom) gameUI.activeRoom.scoreLimit = val;
                    if (gameUI.isHost && !gameUI.isPracticeMode) {
                      gameApp.updateRoomConfig({ scoreLimit: val });
                    }
                    gameUI.onRoomConfigChanged?.({ scoreLimit: val });
                  }}
                >
                  {#each Array.from({ length: 16 }, (_, i) => i) as g}
                    <option value={g}>{formatGoalsLimit(g)}</option>
                  {/each}
                </select>
              </div>

              {#if !gameUI.isPracticeMode}
                <button
                  type="button"
                  id="btn-lock-teams"
                  class="rule-cartouche-btn lock-teams-btn"
                  class:active-locked={gameUI.teamsLocked}
                  disabled={(!gameUI.isAdmin && !gameUI.isHost) || gameUI.isMatchActive}
                  onclick={() => {
                    soundFX.playUIClick();
                    gameUI.toggleTeamsLock();
                    gameUI.onRoomConfigChanged?.({ teamsLocked: gameUI.teamsLocked });
                  }}
                >
                  <span class="lock-label"
                    >{gameUI.teamsLocked ? 'Bloqueados' : 'Equipos Libres'}</span
                  >
                  <span class="lock-tag">{gameUI.teamsLocked ? 'ADMINS' : 'TODOS'}</span>
                </button>

                <button
                  type="button"
                  id="btn-lock-captain-kits"
                  class="rule-cartouche-btn lock-teams-btn"
                  class:active-locked={!gameUI.allowCaptainKitSwitch}
                  disabled={(!gameUI.isAdmin && !gameUI.isHost) || gameUI.isMatchActive}
                  onclick={() => {
                    soundFX.playUIClick();
                    gameUI.allowCaptainKitSwitch = !gameUI.allowCaptainKitSwitch;
                    if (gameUI.isHost) {
                      gameApp.updateRoomConfig({
                        allowCaptainKitSwitch: gameUI.allowCaptainKitSwitch
                      });
                    } else {
                      gameApp.dispatchAdminAction('TOGGLE_CAPTAIN_KIT_SWITCH', {
                        allowCaptainKitSwitch: gameUI.allowCaptainKitSwitch
                      });
                    }
                  }}
                >
                  <span class="lock-label"
                    >{gameUI.allowCaptainKitSwitch ? 'Kits Libres' : 'Kits Fijos'}</span
                  >
                  <span class="lock-tag">{gameUI.allowCaptainKitSwitch ? 'CAPITÁN' : 'FIJO'}</span>
                </button>
              {/if}

              <div class="grid grid-cols-2 gap-1.5 w-full h-10 auto-reset-container">
                <button
                  type="button"
                  id="btn-auto-balance"
                  class="rule-cartouche-btn btn-auto-balance h-full w-full flex items-center justify-center"
                  disabled={(!gameUI.isAdmin && !gameUI.isHost) || specPlayers.length === 0}
                  onclick={() => gameUI.autoBalanceSpectators()}
                >
                  <span class="lock-label">Auto</span>
                </button>

                <button
                  type="button"
                  id="btn-reset-teams"
                  class="rule-cartouche-btn btn-reset-teams h-full w-full flex items-center justify-center"
                  disabled={(!gameUI.isAdmin && !gameUI.isHost) ||
                    (redPlayers.length === 0 && bluePlayers.length === 0)}
                  onclick={() => gameUI.resetTeamsToSpectators()}
                >
                  <span class="lock-label">Reset</span>
                </button>
              </div>

              <button
                type="button"
                id="btn-open-physics-modifiers"
                class="rule-cartouche-btn btn-modifiers"
                disabled={!gameUI.isHost || gameUI.isMatchActive}
                onclick={() => {
                  if (!gameUI.isHost) return;
                  gameUI.openOverlay('MODIFIERS');
                }}
              >
                <svg class="rule-svg" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                  <polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"></polygon>
                </svg>
                <span>Modifiers</span>
              </button>
            </div>

            <div class="stadium-section w-full">
              <div class="param-label-row">
                <span class="param-name">Escoger estadio</span>
              </div>
              <div
                class="stadium-preview-box"
                tabindex="0"
                role="button"
                onmouseenter={() => soundFX.playUIHover()}
                onclick={() => {
                  if ((gameUI.isAdmin || gameUI.isHost) && !gameUI.isMatchActive) {
                    soundFX.playUIClick();
                    gameUI.openOverlay('STADIUM_SELECT');
                  }
                }}
                onkeydown={(e) => {
                  if (
                    (e.key === 'Enter' || e.key === ' ') &&
                    (gameUI.isAdmin || gameUI.isHost) &&
                    !gameUI.isMatchActive
                  ) {
                    e.preventDefault();
                    soundFX.playUIClick();
                    gameUI.openOverlay('STADIUM_SELECT');
                  }
                }}
              >
                <div class="stadium-canvas-wrap">
                  <StadiumPreviewCanvas
                    stadiumId={gameUI.selectedStadiumId || 'mediano'}
                    compact={true}
                  />
                </div>
                <div class="stadium-overlay">
                  <span class="stadium-name">{gameUI.activeStadiumName || 'Mediano'}</span>
                  <span class="stadium-action-text">Dar click para cambiar de estadio</span>
                </div>
              </div>
            </div>
          </div>

          <!-- Columna Derecha: Ajustes Avanzados (Host) + Botones FSM Exclusivos -->
          <div class="settings-panel-box">
            {#if !gameUI.isPracticeMode}
              <div class="advanced-settings-card w-full">
                <span class="card-micro-title"
                  >CONFIGURACIÓN DE LA SALA {#if !gameUI.isHost}<span class="text-xs text-muted"
                      >(Solo Host)</span
                    >{/if}</span
                >

                <div class="adv-row">
                  <label for="room-name-input">Nombre de Sala</label>
                  <input
                    id="room-name-input"
                    type="text"
                    maxlength="50"
                    class="styled-adv-input"
                    bind:value={gameUI.activeRoomName}
                    disabled={!gameUI.isHost || gameUI.isMatchActive}
                    oninput={() => gameUI.onRoomConfigChanged?.({ name: gameUI.activeRoomName })}
                  />
                </div>

                <div class="adv-capacity-row">
                  <span class="adv-label">Capacidad (Sillas Banquillo):</span>
                  <div class="cap-stepper">
                    <button
                      type="button"
                      id="btn-cap-minus"
                      class="cap-step-btn"
                      disabled={!gameUI.isHost || gameUI.isMatchActive}
                      onclick={() => changeCapacity(-1)}>-</button
                    >
                    <span id="capacity-value" class="cap-num-val">{roomCapacity}</span>
                    <button
                      type="button"
                      id="btn-cap-plus"
                      class="cap-step-btn"
                      disabled={!gameUI.isHost || gameUI.isMatchActive}
                      onclick={() => changeCapacity(1)}>+</button
                    >
                  </div>
                </div>

                <div class="toggle-row">
                  <span class="toggle-label">{isRoomPublic ? 'Sala pública' : 'Sala privada'}</span>
                  <label class="switch">
                    <input
                      type="checkbox"
                      bind:checked={isRoomPublic}
                      disabled={!gameUI.isHost || gameUI.isMatchActive}
                      onchange={() => {
                        soundFX.playUIClick();
                        if (isRoomPublic) {
                          roomPassword = '';
                          if (gameUI.activeRoom) {
                            gameUI.activeRoom.isPrivate = false;
                            gameUI.activeRoom.password = '';
                          }
                        } else {
                          if (gameUI.activeRoom) {
                            gameUI.activeRoom.isPrivate = true;
                          }
                        }
                        gameUI.onRoomConfigChanged?.({
                          isPrivate: !isRoomPublic,
                          password: roomPassword
                        });
                      }}
                    />
                    <span class="slider"></span>
                  </label>
                </div>

                {#if !isRoomPublic}
                  <div class="adv-row password-row">
                    <label for="room-password-input">Contraseña de Sala</label>
                    <input
                      id="room-password-input"
                      type="text"
                      maxlength="30"
                      placeholder="Escribe la clave de acceso..."
                      class="styled-adv-input"
                      bind:value={roomPassword}
                      disabled={!gameUI.isHost || gameUI.isMatchActive}
                      oninput={(e) => {
                        const val = (e.currentTarget as HTMLInputElement).value;
                        roomPassword = val;
                        if (gameUI.activeRoom) gameUI.activeRoom.password = val;
                        gameUI.onRoomConfigChanged?.({
                          isPrivate: true,
                          password: val
                        });
                      }}
                    />
                  </div>
                {/if}
              </div>
            {/if}

            <!-- Control de Partido (Exclusivo dentro de Ajustes de Sala) -->
            <div class="fsm-footer-controls settings-fsm-box">
              <span class="card-micro-title">CONTROL DEL PARTIDO</span>
              {#if isMatchStopped}
                <button
                  type="button"
                  id="btn-match-toggle"
                  class="btn-start-match btn btn-success btn-match-toggle"
                  disabled={!gameUI.isAdmin && !gameUI.isHost}
                  onclick={handleStartMatch}
                >
                  <span>INICIAR PARTIDO</span>
                </button>
              {:else}
                <div class="fsm-running-grid">
                  <button
                    type="button"
                    id="btn-match-toggle"
                    class="btn-stop-match btn btn-danger btn-match-toggle"
                    disabled={!gameUI.isAdmin && !gameUI.isHost}
                    onclick={handleStopMatch}
                  >
                    <span>DETENER PARTIDO</span>
                  </button>

                  <button
                    type="button"
                    id="btn-fsm-pause"
                    class="btn-pause-match btn btn-warning"
                    class:is-resuming={isMatchPaused}
                    disabled={(!gameUI.isAdmin && !gameUI.isHost) || isPauseLocked}
                    onclick={handlePauseToggle}
                  >
                    <span
                      >{isResumeCountdown
                        ? 'REANUDANDO...'
                        : isMatchPaused
                          ? 'REANUDAR'
                          : 'PAUSAR'}</span
                    >
                  </button>
                </div>
              {/if}
            </div>
          </div>
        </div>
      </div>
    </div>
  </div>
{/if}
