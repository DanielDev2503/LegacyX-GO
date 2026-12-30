<script lang="ts">
  import { i18nState } from '../../i18n/locale.svelte.js';
</script>

<section class="campaign-view" aria-label={i18nState.lobby.soloTitle}>
  <div class="campaign-header">
    <div>
      <span class="campaign-kicker">{i18nState.lobby.navSolo.toUpperCase()}</span>
      <h2 class="campaign-title">{i18nState.lobby.soloTitle}</h2>
    </div>
    <p class="campaign-sub">
      {i18nState.lobby.soloSubtitle}
    </p>
  </div>

  <div class="campaign-grid">
    <!-- Modo Historia (Estilo NSS - Fase 3) -->
    <article class="campaign-card is-story">
      <div class="card-top-meta">
        <span class="card-badge soon">Próximamente · Fase 3</span>
        <span class="card-tag">MODO NARRATIVO</span>
      </div>
      <h3>Modo Historia · Camino al Estrellato</h3>
      <p>
        Campaña narrativa por temporadas: entrena atributos, firma contratos, gestiona energía y
        supera desafíos en cancha.
      </p>
      <div class="campaign-artwork" aria-hidden="true">
        <svg
          viewBox="0 0 360 116"
          class="campaign-svg"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
        >
          <defs>
            <linearGradient
              id="storyArc"
              x1="24"
              y1="74"
              x2="328"
              y2="26"
              gradientUnits="userSpaceOnUse"
            >
              <stop offset="0%" stop-color="#38bdf8" />
              <stop offset="60%" stop-color="#00e5ff" />
              <stop offset="100%" stop-color="#34d399" />
            </linearGradient>
          </defs>
          <rect
            x="2"
            y="2"
            width="356"
            height="112"
            rx="8"
            fill="#07111e"
            stroke="#16324f"
            stroke-width="1"
          />
          <line x1="2" y1="36" x2="358" y2="36" stroke="#12263f" stroke-width="1" />
          <line x1="2" y1="72" x2="358" y2="72" stroke="#12263f" stroke-width="1" />
          <line x1="90" y1="2" x2="90" y2="114" stroke="#12263f" stroke-width="1" />
          <line x1="180" y1="2" x2="180" y2="114" stroke="#12263f" stroke-width="1" />
          <line x1="270" y1="2" x2="270" y2="114" stroke="#12263f" stroke-width="1" />
          <!-- Trajectory path -->
          <path
            d="M 38 66 C 92 64, 108 42, 136 42 C 168 42, 198 54, 232 34 C 266 16, 294 24, 326 22"
            stroke="url(#storyArc)"
            stroke-width="2.5"
            stroke-dasharray="5 4"
            stroke-linecap="round"
          />
          <!-- Milestone nodes -->
          <circle cx="38" cy="66" r="11" fill="#0d233a" stroke="#38bdf8" stroke-width="2" />
          <circle cx="38" cy="66" r="4" fill="#00e5ff" />
          <text
            x="38"
            y="88"
            text-anchor="middle"
            fill="#94a3b8"
            font-size="8.5"
            font-weight="700"
            font-family="system-ui, sans-serif">JUVENIL</text
          >

          <circle cx="136" cy="42" r="7" fill="#0d233a" stroke="#38bdf8" stroke-width="2" />
          <circle cx="136" cy="42" r="2.5" fill="#7dd3fc" />
          <text
            x="136"
            y="61"
            text-anchor="middle"
            fill="#94a3b8"
            font-size="8.5"
            font-weight="700"
            font-family="system-ui, sans-serif">PRO</text
          >

          <circle cx="232" cy="34" r="7" fill="#0d233a" stroke="#2dd4bf" stroke-width="2" />
          <circle cx="232" cy="34" r="2.5" fill="#5eead4" />
          <text
            x="232"
            y="53"
            text-anchor="middle"
            fill="#94a3b8"
            font-size="8.5"
            font-weight="700"
            font-family="system-ui, sans-serif">SELECCIÓN</text
          >

          <circle cx="326" cy="22" r="9" fill="#0c2b29" stroke="#34d399" stroke-width="2" />
          <path
            d="M326 16L327.8 20.1L332 20.6L328.9 23.4L329.7 27.5L326 25.4L322.3 27.5L323.1 23.4L320 20.6L324.2 20.1Z"
            fill="#34d399"
          />
          <text
            x="326"
            y="42"
            text-anchor="middle"
            fill="#34d399"
            font-size="8.5"
            font-weight="800"
            font-family="system-ui, sans-serif">LEYENDA</text
          >

          <!-- Compact attribute bars -->
          <rect
            x="14"
            y="96"
            width="102"
            height="12"
            rx="4"
            fill="#0b1728"
            stroke="#1e3a5f"
            stroke-width="1"
          />
          <text
            x="20"
            y="105"
            fill="#7dd3fc"
            font-size="7.5"
            font-weight="800"
            font-family="system-ui, sans-serif">TIRO</text
          >
          <rect x="46" y="100" width="62" height="4" rx="2" fill="#172b45" />
          <rect x="46" y="100" width="48" height="4" rx="2" fill="#00e5ff" />

          <rect
            x="129"
            y="96"
            width="102"
            height="12"
            rx="4"
            fill="#0b1728"
            stroke="#1e3a5f"
            stroke-width="1"
          />
          <text
            x="135"
            y="105"
            fill="#5eead4"
            font-size="7.5"
            font-weight="800"
            font-family="system-ui, sans-serif">CURVA</text
          >
          <rect x="167" y="100" width="56" height="4" rx="2" fill="#172b45" />
          <rect x="167" y="100" width="46" height="4" rx="2" fill="#2dd4bf" />

          <rect
            x="244"
            y="96"
            width="102"
            height="12"
            rx="4"
            fill="#0b1728"
            stroke="#1e3a5f"
            stroke-width="1"
          />
          <text
            x="250"
            y="105"
            fill="#6ee7b7"
            font-size="7.5"
            font-weight="800"
            font-family="system-ui, sans-serif">RITMO</text
          >
          <rect x="282" y="100" width="56" height="4" rx="2" fill="#172b45" />
          <rect x="282" y="100" width="42" height="4" rx="2" fill="#34d399" />
        </svg>
      </div>
      <ul class="campaign-bullets">
        <li>Desbloqueos cosméticos exclusivos de historia (marcos, etiquetas y canchas)</li>
        <li>Decisiones de carrera, fichajes y partidos clave</li>
      </ul>
      <div class="campaign-chips">
        <span class="campaign-chip">Temporadas</span>
        <span class="campaign-chip">Contratos</span>
        <span class="campaign-chip">Cosméticos Exclusivos</span>
      </div>
      <div class="card-footer">
        <button type="button" class="campaign-soon-btn" disabled>Próximamente</button>
      </div>
    </article>

    <!-- Modo Carrera (Estilo DLS - Fase 4) -->
    <article class="campaign-card is-career">
      <div class="card-top-meta">
        <span class="card-badge soon">Próximamente · Fase 4</span>
        <span class="card-tag">MODO MÁNAGER</span>
      </div>
      <h3>Modo Carrera · Mánager de Club</h3>
      <p>
        Dirige tu club desde divisiones inferiores: ficha refuerzos, organiza formaciones y
        conquista copas de temporada.
      </p>
      <div class="campaign-artwork" aria-hidden="true">
        <svg
          viewBox="0 0 360 116"
          class="campaign-svg"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
        >
          <rect
            x="2"
            y="2"
            width="356"
            height="112"
            rx="8"
            fill="#0a101d"
            stroke="#443014"
            stroke-width="1"
          />
          <!-- Tactical pitch schematic -->
          <rect
            x="16"
            y="12"
            width="196"
            height="92"
            rx="5"
            fill="#07131d"
            stroke="#2c445c"
            stroke-width="1.3"
          />
          <line x1="114" y1="12" x2="114" y2="104" stroke="#253b52" stroke-width="1.2" />
          <circle cx="114" cy="58" r="18" stroke="#253b52" stroke-width="1.2" />
          <rect x="16" y="34" width="24" height="48" stroke="#253b52" stroke-width="1.1" />
          <rect x="188" y="34" width="24" height="48" stroke="#253b52" stroke-width="1.1" />
          <!-- 1-2-1 Tactical links -->
          <path
            d="M 46 58 L 96 32 L 154 58 L 96 84 Z"
            stroke="#f59e0b"
            stroke-opacity="0.45"
            stroke-width="1.5"
            stroke-dasharray="4 3"
          />
          <line
            x1="96"
            y1="32"
            x2="96"
            y2="84"
            stroke="#f59e0b"
            stroke-opacity="0.3"
            stroke-width="1.2"
          />
          <!-- 1-2-1 Player discs -->
          <circle cx="46" cy="58" r="7.5" fill="#172554" stroke="#60a5fa" stroke-width="2" />
          <circle cx="96" cy="32" r="7.5" fill="#451a03" stroke="#fbbf24" stroke-width="2" />
          <circle cx="96" cy="84" r="7.5" fill="#451a03" stroke="#fbbf24" stroke-width="2" />
          <circle cx="154" cy="58" r="7.5" fill="#451a03" stroke="#f59e0b" stroke-width="2" />
          <circle cx="192" cy="58" r="4" fill="#f8fafc" />

          <!-- Club crest emblem + division ladder -->
          <path
            d="M286 16L312 24V46C312 62 300 73 286 79C272 73 260 62 260 46V24L286 16Z"
            fill="#1a160c"
            stroke="#f59e0b"
            stroke-width="2"
          />
          <path
            d="M286 24L302 29V45C302 55 294 63 286 67C278 63 270 55 270 45V29L286 24Z"
            fill="#2a1d09"
            stroke="#fbbf24"
            stroke-opacity="0.45"
            stroke-width="1"
          />
          <path
            d="M286 35L288.6 41.2L295.2 41.8L290.2 46.2L291.7 52.6L286 49.2L280.3 52.6L281.8 46.2L276.8 41.8L283.4 41.2Z"
            fill="#fbbf24"
          />
          <rect
            x="228"
            y="88"
            width="116"
            height="16"
            rx="5"
            fill="#19130a"
            stroke="#784b14"
            stroke-width="1"
          />
          <text
            x="286"
            y="99"
            text-anchor="middle"
            fill="#fbbf24"
            font-size="8.2"
            font-weight="800"
            font-family="system-ui, sans-serif">DIV 3 → DIV 1 · COPA</text
          >
        </svg>
      </div>
      <ul class="campaign-bullets">
        <li>Ligas escalonadas, ascensos y torneos internacionales contra IA</li>
        <li>Economía del club, estadio y palmarés persistente</li>
      </ul>
      <div class="campaign-chips">
        <span class="campaign-chip">Ligas IA</span>
        <span class="campaign-chip">Fichajes</span>
        <span class="campaign-chip">Estadio Propio</span>
      </div>
      <div class="card-footer">
        <button type="button" class="campaign-soon-btn" disabled>Próximamente</button>
      </div>
    </article>
  </div>
</section>

<style>
  .campaign-view {
    display: flex;
    flex-direction: column;
    gap: 12px;
    height: 100%;
    min-height: 0;
  }

  .campaign-header {
    background: rgba(10, 16, 26, 0.96);
    border: 1px solid rgba(56, 189, 248, 0.22);
    border-radius: 12px;
    padding: 12px 16px;
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 14px;
    flex-wrap: wrap;
    flex-shrink: 0;
  }

  .campaign-kicker {
    display: block;
    font-size: 0.65rem;
    font-weight: 800;
    letter-spacing: 0.08em;
    color: #00e5ff;
  }

  .campaign-title {
    margin: 2px 0 0;
    font-family: 'Teko', 'Orbitron', sans-serif;
    font-size: 1.55rem;
    line-height: 0.95;
    color: #f8fafc;
  }

  .campaign-sub {
    margin: 0;
    font-size: 0.78rem;
    color: #94a3b8;
  }

  .campaign-grid {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 12px;
    flex: 1;
    min-height: 0;
  }

  .campaign-card {
    background: rgba(10, 16, 26, 0.96);
    border: 1px solid rgba(148, 163, 184, 0.22);
    border-radius: 12px;
    padding: 16px 18px;
    display: flex;
    flex-direction: column;
    gap: 10px;
    min-height: 0;
    overflow-y: auto;
    touch-action: pan-y;
  }

  .campaign-card.is-story {
    border-top: 3px solid #38bdf8;
  }

  .campaign-card.is-career {
    border-top: 3px solid #f59e0b;
  }

  .card-top-meta {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
  }

  .card-badge.soon {
    font-size: 0.68rem;
    font-weight: 800;
    text-transform: uppercase;
    padding: 3px 8px;
    border-radius: 999px;
    background: rgba(245, 158, 11, 0.14);
    color: #fbbf24;
    border: 1px solid rgba(245, 158, 11, 0.34);
  }

  .card-tag {
    font-size: 0.65rem;
    font-weight: 800;
    letter-spacing: 0.08em;
    color: var(--ui-text-secondary-dark, #94a3b8);
  }

  .campaign-card h3 {
    margin: 0;
    font-size: 1.04rem;
    color: #f8fafc;
  }

  .campaign-card p {
    margin: 0;
    font-size: 0.82rem;
    line-height: 1.45;
    color: #94a3b8;
  }

  .campaign-bullets {
    margin: 0;
    padding-left: 18px;
    display: flex;
    flex-direction: column;
    gap: 6px;
    font-size: 0.78rem;
    color: #cbd5e1;
  }

  .campaign-artwork {
    background: rgba(6, 11, 20, 0.92);
    border: 1px solid rgba(56, 189, 248, 0.18);
    border-radius: 10px;
    padding: 8px;
    flex-shrink: 0;
  }

  .campaign-card.is-career .campaign-artwork {
    border-color: rgba(245, 158, 11, 0.24);
  }

  .campaign-svg {
    display: block;
    width: 100%;
    height: auto;
    max-height: 132px;
  }

  .campaign-chips {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
    margin-top: 2px;
  }

  .campaign-chip {
    font-size: 0.68rem;
    font-weight: 800;
    letter-spacing: 0.03em;
    padding: 3px 9px;
    border-radius: 999px;
    background: rgba(15, 23, 42, 0.9);
    border: 1px solid rgba(56, 189, 248, 0.26);
    color: #bae6fd;
  }

  .campaign-card.is-career .campaign-chip {
    border-color: rgba(245, 158, 11, 0.3);
    color: #fde68a;
  }

  .card-footer {
    margin-top: auto;
    padding-top: 4px;
  }

  .campaign-soon-btn {
    width: 100%;
    padding: 10px 14px;
    border-radius: 9px;
    font-size: 0.82rem;
    font-weight: 800;
    background: rgba(30, 41, 59, 0.65);
    color: #94a3b8;
    border: 1px solid rgba(148, 163, 184, 0.25);
    cursor: not-allowed;
  }

  @media (max-width: 960px) and (max-height: 540px),
    (max-width: 960px),
    (max-height: 500px) and (pointer: coarse) {
    .campaign-view {
      gap: 6px;
    }

    .campaign-header {
      padding: 7px 10px;
    }

    .campaign-title {
      font-size: 1.2rem;
    }

    .campaign-sub {
      display: none;
    }

    .campaign-grid {
      gap: 8px;
    }

    .campaign-card {
      padding: 9px 11px;
      gap: 6px;
    }

    .campaign-card h3 {
      font-size: 0.86rem;
    }

    .campaign-card p,
    .campaign-bullets {
      font-size: 0.7rem;
      line-height: 1.3;
    }

    .campaign-artwork {
      display: none;
    }

    .campaign-chips {
      gap: 4px;
    }

    .campaign-chip {
      font-size: 0.6rem;
      padding: 2px 6px;
    }

    .campaign-soon-btn {
      padding: 6px 10px;
      font-size: 0.74rem;
    }
  }
</style>
