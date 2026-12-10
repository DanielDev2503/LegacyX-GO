<script lang="ts">
  import { gameUI } from '../state/gameUI.svelte.js';
  import { soundFX } from '../../audio/SoundFX.js';

  function startTraining() {
    soundFX.playUIClick();
    gameUI.enterPracticeMode();
  }
</script>

<section class="solo-modes-view" aria-label="Modos en solitario">
  <div class="solo-header">
    <div>
      <span class="solo-kicker">CAMPAÑA Y PRÁCTICA</span>
      <h2 class="solo-title">MODOS SOLO</h2>
    </div>
    <p class="solo-sub">Perfecciona tu toque, efecto Magnus y atajadas sin presión de sala.</p>
  </div>

  <div class="solo-grid">
    <!-- Modo Entrenamiento (Funcional) -->
    <article class="solo-card is-active">
      <div class="card-badge live">DISPONIBLE</div>
      <h3>Modo Entrenamiento</h3>
      <p>
        Cancha libre con control inmediato del balón, prueba de tiros curvos (Magnus), sprint táctico y
        práctica de reflejos antes de entrar a Ranked.
      </p>
      <ul class="solo-bullets">
        <li>Física idéntica 60 Hz al modo multijugador</li>
        <li>Sin límite de tiempo ni coste de créditos</li>
      </ul>
      <button type="button" class="solo-play-btn" onclick={startTraining}>
        ENTRAR A CANCHA DE PRÁCTICA
      </button>
    </article>

    <!-- Modo Historia (Estilo NSS - Fase 3) -->
    <article class="solo-card is-upcoming">
      <div class="card-badge soon">Próximamente</div>
      <h3>Modo Historia · Camino al Estrellato</h3>
      <p>
        Campaña narrativa por temporadas al estilo New Star Soccer: entrena, firma contratos, gestiona energía
        y supera desafíos clave dentro del campo.
      </p>
      <ul class="solo-bullets">
        <li>Desbloqueos cosméticos exclusivos de historia</li>
        <li>Preparado para Fase 3</li>
      </ul>
      <button type="button" class="solo-soon-btn" disabled>Próximamente</button>
    </article>

    <!-- Modo Carrera (Estilo DLS - Fase 4) -->
    <article class="solo-card is-upcoming">
      <div class="card-badge soon">Próximamente</div>
      <h3>Modo Carrera · Mánager de Club</h3>
      <p>
        Dirige tu franquicia de club estilo Dream League Soccer: asciende divisiones contra rivales IA, mejora
        plantilla y conquista copas de temporada.
      </p>
      <ul class="solo-bullets">
        <li>Ligas, ascensos y copa internacional</li>
        <li>Preparado para Fase 4</li>
      </ul>
      <button type="button" class="solo-soon-btn" disabled>Próximamente</button>
    </article>
  </div>
</section>

<style>
  .solo-modes-view {
    display: flex;
    flex-direction: column;
    gap: 14px;
    height: 100%;
    overflow-y: auto;
    padding-right: 4px;
  }

  .solo-header {
    background: rgba(10, 16, 26, 0.96);
    border: 1px solid rgba(56, 189, 248, 0.22);
    border-radius: 12px;
    padding: 14px 16px;
  }

  .solo-kicker {
    display: block;
    font-size: 0.68rem;
    font-weight: 800;
    letter-spacing: 0.08em;
    color: #00e5ff;
  }

  .solo-title {
    margin: 2px 0 4px;
    font-size: 1.15rem;
    font-weight: 900;
    color: #f8fafc;
  }

  .solo-sub {
    margin: 0;
    font-size: 0.8rem;
    color: #94a3b8;
  }

  .solo-grid {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(250px, 1fr));
    gap: 12px;
  }

  .solo-card {
    background: rgba(10, 16, 26, 0.96);
    border: 1px solid rgba(148, 163, 184, 0.22);
    border-radius: 12px;
    padding: 16px;
    display: flex;
    flex-direction: column;
    gap: 10px;
  }

  .solo-card.is-active {
    border-color: rgba(0, 229, 255, 0.5);
  }

  .card-badge {
    align-self: flex-start;
    padding: 3px 9px;
    border-radius: 999px;
    font-size: 0.68rem;
    font-weight: 900;
    letter-spacing: 0.06em;
  }

  .card-badge.live {
    background: rgba(34, 197, 94, 0.16);
    color: #4ade80;
    border: 1px solid rgba(34, 197, 94, 0.45);
  }

  .card-badge.soon {
    background: rgba(250, 204, 21, 0.14);
    color: #fde047;
    border: 1px solid rgba(250, 204, 21, 0.4);
  }

  .solo-card h3 {
    margin: 0;
    font-size: 0.98rem;
    color: #f8fafc;
  }

  .solo-card p {
    margin: 0;
    font-size: 0.78rem;
    line-height: 1.45;
    color: #94a3b8;
    flex: 1;
  }

  .solo-bullets {
    margin: 0;
    padding-left: 16px;
    font-size: 0.74rem;
    color: #cbd5e1;
    display: flex;
    flex-direction: column;
    gap: 4px;
  }

  .solo-play-btn {
    margin-top: 6px;
    padding: 10px 14px;
    border-radius: 8px;
    border: 1px solid #00e5ff;
    background: rgba(0, 229, 255, 0.18);
    color: #e0f2fe;
    font-size: 0.8rem;
    font-weight: 900;
    cursor: pointer;
  }

  .solo-play-btn:hover {
    background: rgba(0, 229, 255, 0.28);
  }

  .solo-soon-btn {
    margin-top: 6px;
    padding: 9px 14px;
    border-radius: 8px;
    border: 1px solid rgba(148, 163, 184, 0.25);
    background: rgba(15, 23, 42, 0.8);
    color: #64748b;
    font-size: 0.78rem;
    font-weight: 800;
    cursor: not-allowed;
  }
</style>
