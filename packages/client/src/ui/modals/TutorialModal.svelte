<script lang="ts">
  import { gameUI } from '../state/gameUI.svelte.js';
  import { soundFX } from '../../audio/SoundFX.js';
  import TutorialDemoStage from '../components/TutorialDemoStage.svelte';
  import {
    TUTORIAL_STEPS,
    buildTutorialControlSummary,
    type TutorialControlMode
  } from '../components/tutorialControls.js';

  interface Props {
    isOpen: boolean;
    onClose: () => void;
  }

  let { isOpen = false, onClose }: Props = $props();

  let currentStep = $state(0);
  let controlMode = $state<TutorialControlMode>(
    gameUI.isGamepadActive ? 'gamepad' : gameUI.isMobileLayout ? 'mobile' : 'pc'
  );
  let wasOpen = false;
  let touchStartX = 0;
  let touchStartY = 0;

  const TOTAL_STEPS = TUTORIAL_STEPS.length;

  let activeStep = $derived(TUTORIAL_STEPS[currentStep] ?? TUTORIAL_STEPS[0]!);
  let controlSummary = $derived(
    buildTutorialControlSummary(gameUI.keybinds, gameUI.settings.gamepadBinds)
  );
  let hasTouchNavigationContext = $derived(
    gameUI.isMobileLayout || controlMode === 'mobile'
  );

  $effect(() => {
    if (isOpen && !wasOpen) {
      currentStep = 0;
      controlMode = gameUI.isGamepadActive
        ? 'gamepad'
        : gameUI.isMobileLayout
          ? 'mobile'
          : 'pc';
    }
    wasOpen = isOpen;
  });

  function selectStep(index: number): void {
    if (index < 0 || index >= TOTAL_STEPS || index === currentStep) return;
    soundFX.playUIClick();
    currentStep = index;
  }

  function selectControlMode(mode: TutorialControlMode): void {
    if (mode === controlMode) return;
    soundFX.playUIClick();
    controlMode = mode;
  }

  function goPrev(): void {
    if (currentStep > 0) {
      soundFX.playUIClick();
      currentStep--;
    }
  }

  function goNext(): void {
    soundFX.playUIClick();
    if (currentStep < TOTAL_STEPS - 1) {
      currentStep++;
    } else {
      handleFinish();
    }
  }

  function handleFinish(): void {
    soundFX.playUIClick();
    currentStep = 0;
    onClose();
  }

  function onCardTouchStart(e: TouchEvent): void {
    const touch = e.changedTouches[0];
    if (!touch) return;
    touchStartX = touch.clientX;
    touchStartY = touch.clientY;
  }

  function onCardTouchEnd(e: TouchEvent): void {
    const touch = e.changedTouches[0];
    if (!touch) return;
    const dx = touch.clientX - touchStartX;
    const dy = touch.clientY - touchStartY;
    if (Math.abs(dx) < 52 || Math.abs(dx) <= Math.abs(dy) * 1.45) return;
    if (dx < 0 && currentStep < TOTAL_STEPS - 1) {
      soundFX.playUIClick();
      currentStep++;
    } else if (dx > 0 && currentStep > 0) {
      soundFX.playUIClick();
      currentStep--;
    }
  }
</script>

{#if isOpen}
  <!-- svelte-ignore a11y_no_static_element_interactions -->
  <div
    class="tutorial-backdrop"
    data-testid="tutorial-modal"
    role="dialog"
    aria-modal="true"
    tabindex="-1"
    aria-label="Tutorial interactivo de LegacyX-GO"
    onkeydown={(e) => {
      if (e.key === 'Escape') handleFinish();
      else if (e.key === 'ArrowRight' && currentStep < TOTAL_STEPS - 1) {
        soundFX.playUIClick();
        currentStep++;
      } else if (e.key === 'ArrowLeft' && currentStep > 0) {
        soundFX.playUIClick();
        currentStep--;
      }
    }}
  >
    <div
      class="tutorial-card-shell"
      ontouchstart={onCardTouchStart}
      ontouchend={onCardTouchEnd}
    >
      <header class="tutorial-header">
        <div class="tutorial-title-wrap">
          <div class="tutorial-meta-row">
            <span class="tutorial-badge">GUÍA RÁPIDA · {currentStep + 1} / {TOTAL_STEPS}</span>
            {#if gameUI.isMobileLayout}
              <span class="tutorial-device-pill">MODO MÓVIL</span>
            {/if}
          </div>
          <h2 class="tutorial-heading">
            {hasTouchNavigationContext && activeStep.mobileTitle
              ? activeStep.mobileTitle
              : activeStep.title}
          </h2>
        </div>

        <button
          type="button"
          class="tutorial-close-btn"
          data-testid="btn-tutorial-skip"
          onclick={handleFinish}
          aria-label="Cerrar tutorial"
        >
          ✕
        </button>
      </header>

      <div class="tutorial-subbar">
        <nav class="step-tabs-rail" aria-label="Pasos del tutorial">
          {#each TUTORIAL_STEPS as step, idx (step.id)}
            <button
              type="button"
              class="step-tab-pill"
              class:is-active={currentStep === idx}
              class:is-done={idx < currentStep}
              onclick={() => selectStep(idx)}
            >
              <span class="tab-num">{idx + 1}</span>
              <span class="tab-label">{step.shortLabel}</span>
            </button>
          {/each}
        </nav>

        {#if currentStep <= 3}
          <div class="mode-switcher" role="tablist" aria-label="Esquema de controles">
            <button
              type="button"
              role="tab"
              aria-selected={controlMode === 'pc'}
              data-testid="tutorial-mode-pc"
              class="mode-btn"
              class:is-selected={controlMode === 'pc'}
              onclick={() => selectControlMode('pc')}
            >
              ⌨️ PC
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={controlMode === 'mobile'}
              data-testid="tutorial-mode-mobile"
              class="mode-btn"
              class:is-selected={controlMode === 'mobile'}
              onclick={() => selectControlMode('mobile')}
            >
              📱 Móvil
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={controlMode === 'gamepad'}
              data-testid="tutorial-mode-gamepad"
              class="mode-btn"
              class:is-selected={controlMode === 'gamepad'}
              onclick={() => selectControlMode('gamepad')}
            >
              🎮 Mando
            </button>
          </div>
        {/if}
      </div>

      <div class="tutorial-body">
        {#if activeStep.id === 'controls'}
          <div class="step-grid" data-testid="tutorial-step-controls">
            <div class="stage-col">
              <TutorialDemoStage stepId="controls" {controlMode} keys={controlSummary} />
            </div>

            <div class="info-col">
              {#if controlMode === 'mobile'}
                <div class="mobile-hud-map">
                  <div class="hud-map-left">
                    <div class="diag-stick-ring">
                      <div class="diag-stick-knob"></div>
                    </div>
                    <span class="map-title">Joystick Izquierdo 360°</span>
                    <span class="map-sub">Fijo o dinámico en Ajustes</span>
                  </div>

                  <div class="hud-map-right">
                    <div class="touch-chip is-turbo">Turbo · Estamina</div>
                    <div class="touch-chip is-emotes">😊 Emotes (deslizar)</div>
                    <div class="touch-kick-row">
                      <span class="wing-chip">&lt;</span>
                      <span class="kick-chip">Patear</span>
                      <span class="wing-chip">&gt;</span>
                    </div>
                    <div class="touch-chip is-dash">Dash · Impulso</div>
                  </div>
                </div>

                <div class="detail-card is-accent">
                  <strong>Controles en Pantalla + Mando</strong>
                  <p>
                    Desliza el pulgar izquierdo para moverte con precisión 360° y usa los botones derechos para patear, activar Turbo o hacer Dash. Si conectas un <strong>mando Bluetooth/USB</strong>, el HUD táctil se oculta automáticamente.
                  </p>
                </div>
              {:else if controlMode === 'gamepad'}
                <div class="actions-grid">
                  <div class="action-card">
                    <span class="key-pill is-green">Stick Izq / D-Pad</span>
                    <span class="action-desc">Movimiento 360° / 8 direcciones</span>
                  </div>
                  <div class="action-card">
                    <span class="key-pill is-gold">{controlSummary.gamepad.kick.label}</span>
                    <span class="action-desc">Patear balón</span>
                  </div>
                  <div class="action-card">
                    <span class="key-pill is-cyan">{controlSummary.gamepad.turbo.label}</span>
                    <span class="action-desc">Turbo sprint</span>
                  </div>
                  <div class="action-card">
                    <span class="key-pill is-green">{controlSummary.gamepad.dash.label}</span>
                    <span class="action-desc">Dash explosivo</span>
                  </div>
                  <div class="action-card">
                    <span class="key-pill is-cyan">{controlSummary.gamepad.curveLeft.label} / {controlSummary.gamepad.curveRight.label}</span>
                    <span class="action-desc">Curva Magnus Izq / Der</span>
                  </div>
                  <div class="action-card">
                    <span class="key-pill">{controlSummary.gamepad.focusBall.label}</span>
                    <span class="action-desc">Enfocar balón</span>
                  </div>
                </div>
                <div class="detail-card is-accent">
                  <strong>Mando Plug &amp; Play</strong>
                  <p>
                    Pulsa <strong>{controlSummary.gamepad.pause.label}</strong> para pausar o <strong>{controlSummary.gamepad.menu.label}</strong> para abrir el menú. Configura botones y zona muerta en <strong>Ajustes &gt; Controles</strong>.
                  </p>
                </div>
              {:else}
                <div class="pc-clusters-row">
                  <div class="cluster-box">
                    <span class="cluster-label">MOVERSE</span>
                    <div class="keys-cross">
                      <span class="key-cap row-top">{controlSummary.pc.up.keys[0]}</span>
                      <div class="keys-bottom-row">
                        <span class="key-cap">{controlSummary.pc.left.keys[0]}</span>
                        <span class="key-cap">{controlSummary.pc.down.keys[0]}</span>
                        <span class="key-cap">{controlSummary.pc.right.keys[0]}</span>
                      </div>
                    </div>
                  </div>

                  <div class="cluster-box">
                    <span class="cluster-label">DASH Y ROSCA</span>
                    <div class="keys-cross">
                      <span class="key-cap is-dash row-top" title="Dash">{controlSummary.pc.dash.keys[0]}</span>
                      <div class="keys-bottom-row">
                        <span class="key-cap is-curve" title="Curva Izquierda">{controlSummary.pc.curveLeft.keys[0]}</span>
                        <span class="key-cap is-muted" aria-hidden="true">·</span>
                        <span class="key-cap is-curve" title="Curva Derecha">{controlSummary.pc.curveRight.keys[0]}</span>
                      </div>
                    </div>
                  </div>
                </div>

                <div class="actions-grid">
                  <div class="action-card">
                    <span class="key-pill is-gold">{controlSummary.pc.kick.label}</span>
                    <span class="action-desc">Patear / Disparo</span>
                  </div>
                  <div class="action-card">
                    <span class="key-pill is-cyan">{controlSummary.pc.turbo.label}</span>
                    <span class="action-desc">Turbo sprint</span>
                  </div>
                  <div class="action-card">
                    <span class="key-pill is-green">{controlSummary.pc.dash.label}</span>
                    <span class="action-desc">Dash explosivo</span>
                  </div>
                  <div class="action-card">
                    <span class="key-pill is-cyan">{controlSummary.pc.curveLeft.label} / {controlSummary.pc.curveRight.label}</span>
                    <span class="action-desc">Curva Magnus Izq / Der</span>
                  </div>
                </div>

                <div class="detail-card">
                  <strong>Atajos rápidos y Ratón 360°</strong>
                  <p>
                    Por defecto las <strong>flechas</strong> ejecutan <strong>Dash ({controlSummary.pc.dash.label})</strong> y <strong>Curva ({controlSummary.pc.curveLeft.label}/{controlSummary.pc.curveRight.label})</strong>, no movimiento. También puedes jugar con <strong>Ratón 360°</strong> o reasignar teclas en <strong>Ajustes &gt; Controles</strong>.
                  </p>
                </div>
              {/if}
            </div>
          </div>
        {:else if activeStep.id === 'curve'}
          <div class="step-grid" data-testid="tutorial-step-curve">
            <div class="stage-col">
              <TutorialDemoStage stepId="curve" {controlMode} keys={controlSummary} />
            </div>

            <div class="info-col">
              <div class="detail-card is-gold">
                <strong>1. Disparo y Power Shot</strong>
                <p>
                  {#if controlMode === 'mobile'}
                    Toca <strong>Patear</strong> cerca del balón. Si pateas mientras corres con <strong>Turbo</strong> o tras un <strong>Dash</strong>, lanzarás un <strong>Disparo Potente</strong> con estela de fuego.
                  {:else if controlMode === 'gamepad'}
                    Pulsa <strong>{controlSummary.gamepad.kick.label}</strong> cerca del balón. Si pateas a máxima velocidad con <strong>Turbo ({controlSummary.gamepad.turbo.label})</strong> sale un <strong>Disparo Potente</strong>.
                  {:else}
                    Pulsa <strong>{controlSummary.pc.kick.label}</strong> cerca del balón. Si pateas en carrera con <strong>Turbo ({controlSummary.pc.turbo.label})</strong> lanzas un <strong>Disparo Potente</strong>.
                  {/if}
                </p>
              </div>

              <div class="detail-card is-accent">
                <strong>2. Efecto Magnus en pleno vuelo</strong>
                <p>
                  {#if controlMode === 'mobile'}
                    Durante los <strong>3 segundos</strong> tras patear puedes curvar el balón (hasta <strong>2 giros</strong>): toca las alas <strong>&lt; / &gt;</strong> junto a Patear, o <strong>desliza el dedo desde Patear hacia la izquierda o derecha</strong> sin soltar.
                  {:else if controlMode === 'gamepad'}
                    Durante <strong>3 segundos</strong> tras tu tiro (hasta <strong>2 activaciones</strong>), mantén <strong>{controlSummary.gamepad.curveLeft.label}</strong> o <strong>{controlSummary.gamepad.curveRight.label}</strong> para combar el balón alrededor del portero.
                  {:else}
                    Durante <strong>3 segundos</strong> tras patear (hasta <strong>2 activaciones</strong>), mantén <strong>{controlSummary.pc.curveLeft.label}</strong> o <strong>{controlSummary.pc.curveRight.label}</strong> para aplicar efecto Magnus y rodear defensas.
                  {/if}
                </p>
              </div>
            </div>
          </div>
        {:else if activeStep.id === 'stamina'}
          <div class="step-grid" data-testid="tutorial-step-stamina">
            <div class="stage-col">
              <TutorialDemoStage stepId="stamina" {controlMode} keys={controlSummary} />
            </div>

            <div class="info-col">
              <div class="detail-card is-accent">
                <strong>
                  Turbo
                  ({controlMode === 'mobile'
                    ? 'Botón Turbo'
                    : controlMode === 'gamepad'
                      ? controlSummary.gamepad.turbo.label
                      : controlSummary.pc.turbo.label})
                </strong>
                <p>
                  {#if controlMode === 'mobile'}
                    Acelera de forma continua consumiendo tu anillo de estamina. Truco pro: <strong>desliza el dedo desde Turbo hacia Patear</strong> para esprintar y rematar en un solo movimiento.
                  {:else}
                    Sprint continuo mientras mantienes pulsado el botón. Vigila el anillo de energía alrededor de tu jugador y suéltalo un instante para regenerar estamina.
                  {/if}
                </p>
              </div>

              <div class="detail-card is-green">
                <strong>
                  Dash
                  ({controlMode === 'mobile'
                    ? 'Botón Dash'
                    : controlMode === 'gamepad'
                      ? controlSummary.gamepad.dash.label
                      : controlSummary.pc.dash.label})
                </strong>
                <p>
                  Impulso instantáneo para ganar balones divididos o interceptar pases. Consume estamina de golpe y aplica un <strong>breve freno post-dash</strong> con anillo de recarga antes de volver a usarlo.
                </p>
              </div>
            </div>
          </div>
        {:else if activeStep.id === 'camera'}
          <div class="step-grid" data-testid="tutorial-step-camera">
            <div class="stage-col">
              <TutorialDemoStage stepId="camera" {controlMode} keys={controlSummary} />
            </div>

            <div class="info-col">
              <div class="detail-card is-accent">
                <strong>Cámara al Balón (Visión de Campo)</strong>
                <p>
                  {#if controlMode === 'mobile'}
                    <strong>Mantén presionado el Minimapa</strong> en la parte inferior central para desplazar la cámara hacia el balón cuando la jugada esté lejos.
                  {:else if controlMode === 'gamepad'}
                    Mantén <strong>{controlSummary.gamepad.focusBall.label}</strong> para centrar la cámara en el balón en estadios grandes.
                  {:else}
                    Mantén <strong>{controlSummary.pc.focusBall.label}</strong> para enfocar el balón al instante y anticipar jugadas al otro lado de la cancha.
                  {/if}
                </p>
              </div>

              <div class="detail-card">
                <strong>Chat, Emotes y HUD Personalizable</strong>
                <p>
                  {#if controlMode === 'mobile'}
                    Mantén <strong>😊 Emotes</strong> y desliza en el abanico radial (cuentas registradas). En <strong>Ajustes &gt; Controles &gt; Táctil</strong> abre el <strong>Editor de Botones en Pantalla</strong> para mover, escalar o cambiar el joystick a modo dinámico.
                  {:else}
                    Chat rápido con <strong>{controlSummary.pc.chat.label}</strong>, Pausa con <strong>{controlSummary.pc.pause.label}</strong> y Menú con <strong>{controlSummary.pc.menu.label}</strong>. En <strong>Ajustes &gt; Controles</strong> puedes personalizar teclas, Ratón 360° o mando.
                  {/if}
                </p>
              </div>
            </div>
          </div>
        {:else if activeStep.id === 'modes'}
          <div class="step-grid" data-testid="tutorial-step-modes">
            <div class="stage-col">
              <TutorialDemoStage stepId="modes" {controlMode} keys={controlSummary} />
            </div>

            <div class="info-col">
              <div class="detail-card is-green">
                <strong>MODO ENTRENAMIENTO</strong>
                <ul>
                  <li>Entra al campo al instante sin esperar sala.</li>
                  <li>Añade <strong>Bots IA</strong> (Fácil / Medio / Difícil) en ambos equipos.</li>
                  <li>Prueba los <strong>19 modificadores físicos</strong> en vivo (gravedad, Dash, Turbo, tamaño y Magnus).</li>
                </ul>
              </div>

              <div class="detail-card is-accent">
                <strong>SALAS ONLINE (CASUAL &amp; RANKED)</strong>
                <ul>
                  <li>Juega partidas <strong>Casuales</strong> (el Host elige estadio, reglas y bots) o <strong>Ranked</strong> competitivas.</li>
                  <li>Suma estadísticas reales, premios <strong>MVP</strong> y sube en el ranking <strong>ELO</strong> oficial.</li>
                </ul>
              </div>
            </div>
          </div>
        {:else}
          <div class="step-grid" data-testid="tutorial-step-lineup">
            <div class="stage-col">
              <TutorialDemoStage stepId="lineup" {controlMode} keys={controlSummary} />
            </div>

            <div class="info-col">
              <div class="zones-diagram">
                <span class="z-chip z-gk">GK · Portero</span>
                <span class="z-chip z-dfc">DFC · Defensa</span>
                <span class="z-chip z-mc">MC · Medio</span>
                <span class="z-chip z-st">ST · Delantero</span>
              </div>

              <div class="detail-card is-gold">
                <strong>Capitanía 👑 y Zonas de Saque</strong>
                <p>
                  El primer jugador en unirse a un equipo asume la <strong>Capitanía</strong> y puede asignar a cada compañero su zona táctica (<strong>GK, DFC, MC, ST</strong>) para controlar en qué parte del campo reaparece tras cada gol.
                </p>
              </div>
            </div>
          </div>
        {/if}
      </div>

      <footer class="tutorial-footer">
        <button type="button" class="tut-btn-ghost" onclick={handleFinish}>
          Saltar
        </button>

        <div class="footer-center-meta">
          <div class="step-dots" aria-hidden="true">
            {#each TUTORIAL_STEPS as step, idx (step.id)}
              <button
                type="button"
                class="step-dot"
                class:active={currentStep === idx}
                onclick={() => selectStep(idx)}
                aria-label="Paso {idx + 1}: {step.shortLabel}"
              ></button>
            {/each}
          </div>
          {#if gameUI.isMobileLayout}
            <span class="swipe-hint">Desliza ← →</span>
          {/if}
        </div>

        <div class="tut-nav-group">
          {#if currentStep > 0}
            <button type="button" class="tut-btn-sec" onclick={goPrev}>Anterior</button>
          {/if}
          <button
            type="button"
            class="tut-btn-prim"
            data-testid="btn-tutorial-next"
            onclick={goNext}
          >
            {currentStep === TOTAL_STEPS - 1 ? '¡A jugar!' : 'Siguiente'}
          </button>
        </div>
      </footer>
    </div>
  </div>
{/if}

<style>
  .tutorial-backdrop {
    position: fixed;
    inset: 0;
    z-index: 80;
    background: rgba(4, 8, 16, 0.88);
    display: flex;
    align-items: center;
    justify-content: center;
    padding: max(0.5rem, env(safe-area-inset-top))
      max(0.5rem, env(safe-area-inset-right))
      max(0.5rem, env(safe-area-inset-bottom))
      max(0.5rem, env(safe-area-inset-left));
    box-sizing: border-box;
    overflow: hidden;
  }

  .tutorial-card-shell {
    width: min(840px, 96vw);
    max-height: calc(100dvh - 1rem);
    background: #0c1322;
    border: 1px solid rgba(0, 229, 255, 0.42);
    border-radius: 12px;
    display: flex;
    flex-direction: column;
    overflow: hidden;
    box-shadow: 0 22px 48px rgba(0, 0, 0, 0.78);
  }

  .tutorial-header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.75rem;
    padding: 0.75rem 1rem;
    background: #080e1a;
    border-bottom: 1px solid rgba(148, 163, 184, 0.18);
    flex-shrink: 0;
  }

  .tutorial-title-wrap {
    display: flex;
    flex-direction: column;
    gap: 0.18rem;
    min-width: 0;
  }

  .tutorial-meta-row {
    display: flex;
    align-items: center;
    gap: 0.45rem;
    flex-wrap: wrap;
  }

  .tutorial-badge {
    font-family: 'JetBrains Mono', monospace;
    font-size: 0.66rem;
    font-weight: 800;
    color: #38bdf8;
    letter-spacing: 0.06em;
  }

  .tutorial-device-pill {
    font-family: 'JetBrains Mono', monospace;
    font-size: 0.6rem;
    font-weight: 800;
    color: #34d399;
    background: rgba(16, 185, 129, 0.14);
    border: 1px solid rgba(16, 185, 129, 0.4);
    border-radius: 4px;
    padding: 1px 6px;
  }

  .tutorial-heading {
    margin: 0;
    font-family: 'Space Grotesk', system-ui, sans-serif;
    font-size: 1.06rem;
    font-weight: 800;
    color: #f8fafc;
    line-height: 1.2;
  }

  .tutorial-close-btn {
    width: 36px;
    height: 36px;
    border-radius: 8px;
    border: 1px solid rgba(148, 163, 184, 0.32);
    background: #131c2e;
    color: #cbd5e1;
    cursor: pointer;
    font-weight: 800;
    flex-shrink: 0;
    display: inline-flex;
    align-items: center;
    justify-content: center;
  }

  .tutorial-close-btn:hover {
    border-color: #00e5ff;
    color: #ffffff;
  }

  .tutorial-subbar {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.5rem;
    padding: 0.48rem 1rem;
    background: #091120;
    border-bottom: 1px solid rgba(148, 163, 184, 0.14);
    flex-shrink: 0;
    flex-wrap: wrap;
  }

  .step-tabs-rail {
    display: flex;
    align-items: center;
    gap: 0.32rem;
    overflow-x: auto;
    scrollbar-width: none;
    max-width: 100%;
  }

  .step-tabs-rail::-webkit-scrollbar {
    display: none;
  }

  .step-tab-pill {
    display: inline-flex;
    align-items: center;
    gap: 0.3rem;
    padding: 0.28rem 0.55rem;
    border-radius: 6px;
    border: 1px solid rgba(148, 163, 184, 0.22);
    background: #10192b;
    color: #94a3b8;
    font-size: 0.7rem;
    font-weight: 700;
    cursor: pointer;
    white-space: nowrap;
    flex-shrink: 0;
  }

  .step-tab-pill.is-done {
    color: #cbd5e1;
    border-color: rgba(16, 185, 129, 0.35);
  }

  .step-tab-pill.is-active {
    background: rgba(0, 229, 255, 0.14);
    border-color: #00e5ff;
    color: #c3f5ff;
  }

  .tab-num {
    font-family: 'JetBrains Mono', monospace;
    font-size: 0.65rem;
    font-weight: 800;
    opacity: 0.85;
  }

  .mode-switcher {
    display: inline-flex;
    align-items: center;
    gap: 0.25rem;
    background: #0d1627;
    padding: 2px;
    border-radius: 7px;
    border: 1px solid rgba(148, 163, 184, 0.2);
    flex-shrink: 0;
  }

  .mode-btn {
    border: none;
    background: transparent;
    color: #94a3b8;
    font-size: 0.7rem;
    font-weight: 700;
    padding: 0.24rem 0.52rem;
    border-radius: 5px;
    cursor: pointer;
    white-space: nowrap;
  }

  .mode-btn.is-selected {
    background: #00e5ff;
    color: #06101c;
    font-weight: 800;
  }

  .tutorial-body {
    padding: 0.85rem 1rem;
    overflow-y: auto;
    overflow-x: hidden;
    flex: 1 1 auto;
    min-height: 0;
  }

  .step-grid {
    display: grid;
    grid-template-columns: minmax(0, 1.08fr) minmax(0, 1fr);
    gap: 0.85rem;
    align-items: start;
  }

  .stage-col {
    display: flex;
    flex-direction: column;
    gap: 0.45rem;
  }

  .info-col {
    display: flex;
    flex-direction: column;
    gap: 0.58rem;
  }

  .pc-clusters-row {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 0.5rem;
  }

  .cluster-box {
    background: #091120;
    border: 1px solid rgba(148, 163, 184, 0.2);
    border-radius: 8px;
    padding: 0.52rem;
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 0.32rem;
  }

  .cluster-label {
    font-family: 'JetBrains Mono', monospace;
    font-size: 0.62rem;
    font-weight: 800;
    color: #94a3b8;
    letter-spacing: 0.05em;
  }

  .keys-cross {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 0.22rem;
  }

  .keys-bottom-row {
    display: flex;
    gap: 0.22rem;
  }

  .key-cap {
    min-width: 28px;
    height: 26px;
    padding: 0 4px;
    border-radius: 6px;
    background: #17233a;
    border: 1px solid rgba(56, 189, 248, 0.55);
    color: #f8fafc;
    font-family: 'JetBrains Mono', monospace;
    font-weight: 800;
    font-size: 0.72rem;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    box-sizing: border-box;
  }

  .key-cap.is-dash {
    border-color: #10b981;
    color: #34d399;
  }

  .key-cap.is-curve {
    border-color: #00e5ff;
    color: #9cf0ff;
  }

  .key-cap.is-muted {
    border-color: rgba(148, 163, 184, 0.2);
    color: #475569;
    background: #0f172a;
  }

  .actions-grid {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 0.42rem;
  }

  .action-card {
    background: #0f182a;
    border: 1px solid rgba(148, 163, 184, 0.18);
    border-radius: 8px;
    padding: 0.4rem 0.5rem;
    display: flex;
    flex-direction: column;
    gap: 0.22rem;
  }

  .key-pill {
    align-self: flex-start;
    padding: 2px 6px;
    border-radius: 5px;
    font-family: 'JetBrains Mono', monospace;
    font-size: 0.66rem;
    font-weight: 800;
    background: #162238;
    border: 1px solid rgba(148, 163, 184, 0.35);
    color: #f8fafc;
  }

  .key-pill.is-gold {
    border-color: rgba(245, 158, 11, 0.65);
    color: #fbbf24;
  }

  .key-pill.is-cyan {
    border-color: rgba(0, 229, 255, 0.65);
    color: #9cf0ff;
  }

  .key-pill.is-green {
    border-color: rgba(16, 185, 129, 0.65);
    color: #34d399;
  }

  .action-desc {
    font-size: 0.72rem;
    color: #cbd5e1;
    font-weight: 600;
  }

  .mobile-hud-map {
    display: grid;
    grid-template-columns: 0.92fr 1.08fr;
    gap: 0.55rem;
    padding: 0.6rem;
    border-radius: 9px;
    background: #091120;
    border: 1px solid rgba(148, 163, 184, 0.2);
  }

  .hud-map-left {
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 0.24rem;
    text-align: center;
  }

  .diag-stick-ring {
    width: 52px;
    height: 52px;
    border-radius: 50%;
    border: 2px dashed rgba(0, 229, 255, 0.65);
    display: flex;
    align-items: center;
    justify-content: center;
  }

  .diag-stick-knob {
    width: 22px;
    height: 22px;
    border-radius: 50%;
    background: #00e5ff;
  }

  .map-title {
    font-size: 0.72rem;
    font-weight: 800;
    color: #e2e8f0;
  }

  .map-sub {
    font-size: 0.64rem;
    color: #94a3b8;
  }

  .hud-map-right {
    display: flex;
    flex-direction: column;
    gap: 0.3rem;
    justify-content: center;
  }

  .touch-kick-row {
    display: grid;
    grid-template-columns: 28px 1fr 28px;
    gap: 0.24rem;
  }

  .wing-chip,
  .kick-chip,
  .touch-chip {
    border-radius: 6px;
    padding: 0.28rem 0.42rem;
    font-size: 0.68rem;
    font-weight: 800;
    text-align: center;
    background: #142138;
    border: 1px solid rgba(148, 163, 184, 0.3);
    color: #e2e8f0;
  }

  .wing-chip {
    border-color: rgba(0, 229, 255, 0.55);
    color: #9cf0ff;
  }

  .kick-chip {
    border-color: rgba(245, 158, 11, 0.7);
    color: #fbbf24;
  }

  .touch-chip.is-turbo {
    border-color: rgba(0, 229, 255, 0.45);
    color: #9cf0ff;
  }

  .touch-chip.is-dash {
    border-color: rgba(16, 185, 129, 0.55);
    color: #34d399;
  }

  .touch-chip.is-emotes {
    border-color: rgba(255, 215, 0, 0.42);
    color: #ffe16d;
  }

  .detail-card {
    background: #10192b;
    border: 1px solid rgba(148, 163, 184, 0.2);
    border-left: 3px solid rgba(148, 163, 184, 0.55);
    border-radius: 8px;
    padding: 0.58rem 0.68rem;
    display: flex;
    flex-direction: column;
    gap: 0.26rem;
    font-size: 0.77rem;
    line-height: 1.42;
    color: #cbd5e1;
  }

  .detail-card.is-accent {
    border-left-color: #00e5ff;
  }

  .detail-card.is-gold {
    border-left-color: #f59e0b;
  }

  .detail-card.is-green {
    border-left-color: #10b981;
  }

  .detail-card strong {
    color: #f8fafc;
    font-size: 0.8rem;
  }

  .detail-card p {
    margin: 0;
  }

  .detail-card ul {
    margin: 0;
    padding-left: 1rem;
    display: flex;
    flex-direction: column;
    gap: 0.2rem;
  }

  .zones-diagram {
    width: 100%;
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 0.42rem;
    padding: 0.58rem;
    border-radius: 9px;
    background: #0a1f19;
    border: 1px solid rgba(16, 185, 129, 0.42);
    box-sizing: border-box;
  }

  .z-chip {
    text-align: center;
    font-size: 0.72rem;
    font-weight: 800;
    padding: 0.42rem 0.35rem;
    border-radius: 7px;
    background: #0b1322;
    border: 1px solid rgba(148, 163, 184, 0.35);
    color: #f8fafc;
  }

  .z-gk { border-color: #f59e0b; color: #fbbf24; }
  .z-dfc { border-color: #00e5ff; color: #67e8f9; }
  .z-mc { border-color: #10b981; color: #34d399; }
  .z-st { border-color: #ff4757; color: #ff6b81; }

  .tutorial-footer {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.5rem;
    padding: 0.65rem 1rem;
    background: #080e1a;
    border-top: 1px solid rgba(148, 163, 184, 0.18);
    flex-shrink: 0;
  }

  .footer-center-meta {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 0.2rem;
  }

  .step-dots {
    display: flex;
    align-items: center;
    gap: 0.32rem;
  }

  .step-dot {
    width: 8px;
    height: 8px;
    padding: 0;
    border: none;
    border-radius: 999px;
    background: rgba(148, 163, 184, 0.35);
    cursor: pointer;
  }

  .step-dot.active {
    width: 20px;
    background: #00e5ff;
  }

  .swipe-hint {
    font-size: 0.6rem;
    color: #64748b;
    font-weight: 700;
    letter-spacing: 0.03em;
  }

  .tut-nav-group {
    display: flex;
    align-items: center;
    gap: 0.42rem;
  }

  .tut-btn-ghost,
  .tut-btn-sec,
  .tut-btn-prim {
    padding: 0.46rem 0.9rem;
    min-height: 36px;
    border-radius: 8px;
    font-size: 0.78rem;
    font-weight: 800;
    cursor: pointer;
  }

  .tut-btn-ghost {
    background: transparent;
    border: 1px solid rgba(148, 163, 184, 0.3);
    color: #94a3b8;
  }

  .tut-btn-sec {
    background: #152136;
    border: 1px solid rgba(148, 163, 184, 0.4);
    color: #f8fafc;
  }

  .tut-btn-prim {
    background: #00e5ff;
    border: none;
    color: #06101c;
  }

  /* Móvil Vertical (Portrait): apilado legible y botones táctiles de >= 42px */
  @media (max-width: 720px) and (min-height: 521px) {
    .tutorial-card-shell {
      width: 100%;
      max-height: calc(100dvh - 0.85rem);
    }

    .tutorial-header {
      padding: 0.6rem 0.75rem;
    }

    .tutorial-heading {
      font-size: 0.96rem;
    }

    .tutorial-subbar {
      padding: 0.4rem 0.75rem;
      gap: 0.4rem;
    }

    .mode-switcher {
      width: 100%;
      justify-content: space-between;
    }

    .mode-btn {
      flex: 1;
      text-align: center;
      padding: 0.34rem 0.35rem;
    }

    .tutorial-body {
      padding: 0.65rem 0.75rem;
    }

    .step-grid {
      grid-template-columns: 1fr;
      gap: 0.65rem;
    }

    .tutorial-footer {
      padding: 0.55rem 0.75rem;
    }

    .tut-btn-ghost,
    .tut-btn-sec,
    .tut-btn-prim {
      min-height: 42px;
      padding: 0.45rem 0.78rem;
    }
  }

  /* Móvil Horizontal (Landscape): aprovecha el ancho en 2 columnas sin recortar */
  @media (max-height: 520px) {
    .tutorial-card-shell {
      width: min(98vw, 880px);
      max-height: calc(100dvh - 0.5rem);
    }

    .tutorial-header {
      padding: 0.42rem 0.75rem;
    }

    .tutorial-heading {
      font-size: 0.92rem;
    }

    .tutorial-close-btn {
      width: 30px;
      height: 30px;
    }

    .tutorial-subbar {
      padding: 0.3rem 0.75rem;
    }

    .tutorial-body {
      padding: 0.5rem 0.75rem;
    }

    .step-grid {
      grid-template-columns: minmax(220px, 1fr) minmax(240px, 1.05fr);
      gap: 0.65rem;
    }

    .tutorial-footer {
      padding: 0.42rem 0.75rem;
    }
  }
</style>
