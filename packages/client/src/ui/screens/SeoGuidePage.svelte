<script lang="ts">
  import { onMount } from 'svelte';
  import {
    getLocalizedPath,
    type SeoGuideSlug,
    type SupportedLocale
  } from '../../routing/appRoutes.js';
  import { LEGAL_OPERATOR } from '../../legal/legalContent.js';
  import { initAnalytics, trackAnalyticsEvent } from '../../analytics/ga4.js';

  let {
    slug = 'haxball',
    locale = 'es'
  }: {
    slug?: SeoGuideSlug;
    locale?: SupportedLocale;
  } = $props();

  onMount(() => {
    initAnalytics();
  });

  function trackGuidePlay(source: string): void {
    trackAnalyticsEvent('play_click', { source: `seo_${slug}_${source}`, locale });
  }

  const PLAY_LABEL = $derived(
    locale === 'en' ? 'PLAY NOW — Free in 1 click' : locale === 'pt' ? 'JOGAR AGORA — Grátis em 1 clique' : 'JUGAR AHORA — Gratis en 1 clic'
  );
  const HOME_LABEL = $derived(
    locale === 'en' ? 'Home' : locale === 'pt' ? 'Início' : 'Inicio'
  );

  const LOCALES: readonly SupportedLocale[] = ['es', 'en', 'pt'];

  const HAXBALL_ROWS = $derived(
    locale === 'en'
      ? [
          ['Mobile touch controls', 'Native landscape HUD', 'Desktop focused'],
          ['Deterministic physics tick', '60 Hz + substepping CCD', 'Basic 60 Hz'],
          ['Magnus curve shots', 'Yes (spin left / right)', 'No'],
          ['Turbo & Dash with stamina', 'Yes (configurable)', 'No'],
          ['Cloud replays & 9:16 export', 'Yes (.lxr + 16:9 / 9:16 video)', 'Local .hbr2 only'],
          ['ELO ranked & clubs', 'Yes (global seasons)', 'Community plugins'],
          ['Mouse 360° & Gamepad', 'Built-in', 'Keyboard only']
        ]
      : locale === 'pt'
        ? [
            ['Controles táteis no celular', 'HUD horizontal nativo', 'Focado em PC'],
            ['Simulação física', '60 Hz + CCD', '60 Hz básico'],
            ['Chute com efeito Magnus', 'Sim (curva esq. / dir.)', 'Não'],
            ['Turbo e Dash com stamina', 'Sim (configurável)', 'Não'],
            ['Replays na nuvem e 9:16', 'Sim (.lxr + vídeo 16:9 / 9:16)', 'Apenas .hbr2 local'],
            ['Ranking ELO e clubes', 'Sim (temporadas globais)', 'Plugins da comunidade'],
            ['Mouse 360° e Gamepad', 'Nativo', 'Apenas teclado']
          ]
        : [
            ['Controles táctiles en móvil', 'HUD horizontal nativo', 'Enfocado en PC'],
            ['Simulación física determinista', '60 Hz + CCD anti-túnel', '60 Hz básico'],
            ['Tiros con efecto Magnus', 'Sí (curva izq. / der.)', 'No'],
            ['Turbo y Dash con estamina', 'Sí (configurable)', 'No'],
            ['Replays en la nube y 9:16', 'Sí (.lxr + video 16:9 / 9:16)', 'Solo .hbr2 local'],
            ['Ranking ELO y clubes', 'Sí (temporadas globales)', 'Plugins externos'],
            ['Ratón 360° y Gamepad', 'Integrado', 'Solo teclado']
          ]
  );

  const FRIENDS_STEPS = $derived(
    locale === 'en'
      ? [
          {
            n: '01',
            t: 'Enter the lobby in 1 click',
            d: 'Open /play as a guest with your nickname — no registration wall or downloads required.'
          },
          {
            n: '02',
            t: 'Create a public or private room',
            d: 'Pick your stadium (1v1 up to 11v11), optional password, time/goal limit, and physics preset.'
          },
          {
            n: '03',
            t: 'Share the invite link',
            d: 'Copy your /room/ID link and send it via Discord or WhatsApp. Friends drop straight onto the pitch.'
          }
        ]
      : [
          {
            n: '01',
            t: 'Entra al lobby en 1 clic',
            d: 'Abre /play como invitado con tu apodo favorito. Sin descargas ni registros obligatorios.'
          },
          {
            n: '02',
            t: 'Crea una sala pública o privada',
            d: 'Elige tamaño de cancha (1v1 hasta 11v11), contraseña opcional, goles/tiempo y preset de física.'
          },
          {
            n: '03',
            t: 'Comparte el enlace de invitación',
            d: 'Copia el link /room/ID y pásalo por WhatsApp o Discord. Tus amigos entran directo a la cancha.'
          }
        ]
  );

  const CONTROLS_ROWS = $derived(
    locale === 'en'
      ? [
          ['Keyboard', 'WASD / Arrows', 'Space / X (Kick), Shift (Turbo), Q/E or Z/C (Magnus curve), Ctrl (Dash)'],
          ['Mouse 360°', 'Cursor aim around disc', 'Left click (Kick), Right click (Dash), Scroll / keys for spin'],
          ['Gamepad', 'Left Stick / D-Pad', 'A/B/X (Kick, Dash, Turbo), Bumpers L1/R1 (Magnus curve)'],
          ['Mobile Touch', 'Left virtual joystick', 'Dedicated Kick, Dash, Turbo & Magnus curve buttons']
        ]
      : [
          ['Teclado', 'WASD / Flechas', 'Espacio / X (Chute), Shift (Turbo), Q/E o Z/C (Curva Magnus), Ctrl (Dash)'],
          ['Ratón 360°', 'Dirección con cursor', 'Clic izq. (Chute), Clic der. (Dash), teclas para efecto Magnus'],
          ['Gamepad', 'Stick izq. / Cruceta', 'A/B/X (Chute, Dash, Turbo), L1/R1 (Curva Magnus)'],
          ['Móvil táctil', 'Joystick virtual izq.', 'Botones táctiles dedicados para Chute, Dash, Turbo y Curva']
        ]
  );
</script>

<div class="seo-root" data-testid="seo-guide-page">
  <header class="seo-header">
    <a href={getLocalizedPath({ kind: 'landing' }, locale)} class="brand">
      <img src="/icons/logo-72.webp" alt="Logo de LegacyX-GO" width="32" height="32" decoding="async" />
      <span>LegacyX-GO</span>
    </a>

    <nav class="seo-nav" aria-label="Navegación de guías">
      <a href={getLocalizedPath({ kind: 'landing' }, locale)}>{HOME_LABEL}</a>
      <a href={getLocalizedPath({ kind: 'seo', slug: 'haxball' }, locale)}>HaxBall</a>
      {#if locale !== 'pt'}
        <a href={getLocalizedPath({ kind: 'seo', slug: 'friends' }, locale)}>
          {locale === 'en' ? 'Friends' : 'Amigos'}
        </a>
        <a href={getLocalizedPath({ kind: 'seo', slug: 'howto' }, locale)}>
          {locale === 'en' ? 'Controls' : 'Controles'}
        </a>
      {/if}
      <div class="lang-switch">
        {#each LOCALES as loc (loc)}
          <a
            href={getLocalizedPath({ kind: 'seo', slug }, loc)}
            class:is-active={locale === loc}
          >
            {loc.toUpperCase()}
          </a>
        {/each}
      </div>
      <a href="/play" class="nav-cta" onclick={() => trackGuidePlay('nav')}>{locale === 'en' ? 'Play' : 'Jugar'}</a>
    </nav>
  </header>

  <main class="seo-main">
    {#if slug === 'haxball'}
      <article class="guide-article">
        <span class="badge">
          {locale === 'en' ? 'COMPARISON GUIDE' : locale === 'pt' ? 'GUIA COMPARATIVO' : 'GUÍA COMPARATIVA'}
        </span>
        <h1>
          {#if locale === 'en'}
            Best Games Like HaxBall Free on PC & Mobile
          {:else if locale === 'pt'}
            Jogos Parecidos com HaxBall Grátis (PC e Celular)
          {:else}
            Juegos como HaxBall Gratis en PC y Móvil
          {/if}
        </h1>
        <p class="lead">
          {#if locale === 'en'}
            If you love HaxBall's fast top-down soccer but want mobile touch controls, curved Magnus shots, replays ready for TikTok/Shorts, and competitive ELO ladders, LegacyX-GO is built for you.
          {:else if locale === 'pt'}
            Se você curte o futebol 2D rápido do HaxBall, mas quer controles táteis no celular, efeito Magnus, replays prontos para TikTok/Shorts e ranking ELO, o LegacyX-GO foi feito para você.
          {:else}
            Si te encanta el fútbol 2D rápido de HaxBall pero buscas controles táctiles nativos en móvil, tiros con efecto Magnus, replays listos para TikTok/Shorts y ranking ELO, LegacyX-GO lleva la fórmula al siguiente nivel.
          {/if}
        </p>

        <div class="table-wrap">
          <table>
            <thead>
              <tr>
                <th>{locale === 'en' ? 'Feature' : locale === 'pt' ? 'Recurso' : 'Característica'}</th>
                <th class="col-hl">LegacyX-GO</th>
                <th>{locale === 'en' ? 'Classic HaxBall' : 'HaxBall Clásico'}</th>
              </tr>
            </thead>
            <tbody>
              {#each HAXBALL_ROWS as row (row[0])}
                <tr>
                  <td>{row[0]}</td>
                  <td class="col-hl">{row[1]}</td>
                  <td>{row[2]}</td>
                </tr>
              {/each}
            </tbody>
          </table>
        </div>

        <div class="cta-banner">
          <p>
            {#if locale === 'en'}
              Ready to try curved shots at 60 Hz? Jump in with no registration.
            {:else if locale === 'pt'}
              Pronto para testar chutes com curva a 60 Hz? Entre sem cadastro.
            {:else}
              ¿Listo para meter goles con efecto a 60 Hz? Entra sin registrarte.
            {/if}
          </p>
          <a href="/play" class="cta-btn" onclick={() => trackGuidePlay('cta')}>{PLAY_LABEL}</a>
        </div>
      </article>
    {:else if slug === 'friends'}
      <article class="guide-article">
        <span class="badge">{locale === 'en' ? 'MULTIPLAYER GUIDE' : 'GUÍA MULTIJUGADOR'}</span>
        <h1>
          {locale === 'en'
            ? 'How to Play Soccer Online With Friends (No Download)'
            : 'Cómo Jugar Fútbol Online con Amigos Gratis y Sin Descargar'}
        </h1>
        <p class="lead">
          {locale === 'en'
            ? 'Launch a private P2P match in seconds. Desktop and mobile players share the exact same pitch.'
            : 'Crea una partida privada P2P en segundos. Jugadores de PC y celular comparten exactamente la misma cancha.'}
        </p>

        <div class="steps-grid">
          {#each FRIENDS_STEPS as s (s.n)}
            <div class="step-card">
              <span class="step-num">{s.n}</span>
              <h2>{s.t}</h2>
              <p>{s.d}</p>
            </div>
          {/each}
        </div>

        <div class="cta-banner">
          <p>
            {locale === 'en'
              ? 'Create your first room right now and share the link.'
              : 'Crea tu primera sala privada ahora y comparte el link en Discord o WhatsApp.'}
          </p>
          <a href="/play" class="cta-btn" onclick={() => trackGuidePlay('cta')}>{PLAY_LABEL}</a>
        </div>
      </article>
    {:else}
      <article class="guide-article">
        <span class="badge">{locale === 'en' ? 'CONTROLS & TACTICS' : 'CONTROLES Y TÁCTICAS'}</span>
        <h1>
          {locale === 'en'
            ? 'How to Play LegacyX-GO: Controls, Magnus Curve & Stamina'
            : 'Cómo Jugar LegacyX-GO: Controles, Efecto Magnus y Estamina'}
        </h1>
        <p class="lead">
          {locale === 'en'
            ? 'Master every input method and learn how spin, turbo, and dash timing decide tight matches.'
            : 'Domina cada método de control y aprende cómo la curva Magnus, el turbo y el dash definen los partidos cerrados.'}
        </p>

        <div class="table-wrap">
          <table>
            <thead>
              <tr>
                <th>{locale === 'en' ? 'Input' : 'Control'}</th>
                <th>{locale === 'en' ? 'Movement' : 'Movimiento'}</th>
                <th>{locale === 'en' ? 'Actions' : 'Acciones'}</th>
              </tr>
            </thead>
            <tbody>
              {#each CONTROLS_ROWS as row (row[0])}
                <tr>
                  <td class="col-hl">{row[0]}</td>
                  <td>{row[1]}</td>
                  <td>{row[2]}</td>
                </tr>
              {/each}
            </tbody>
          </table>
        </div>

        <div class="tips-grid">
          <div class="tip-card">
            <h2>{locale === 'en' ? 'Magnus Curve' : 'Efecto Magnus'}</h2>
            <p>
              {locale === 'en'
                ? 'Hold spin left or right when kicking to bend the ball around defenders and keepers.'
                : 'Mantén curva izquierda o derecha al patear para rodear defensas y engañar al portero.'}
            </p>
          </div>
          <div class="tip-card">
            <h2>{locale === 'en' ? 'Stamina & Dash' : 'Estamina y Dash'}</h2>
            <p>
              {locale === 'en'
                ? 'Save turbo for breakaways and use dash to intercept passes or beat the last defender.'
                : 'Reserva turbo para contragolpes y usa dash para cortar pases o definir mano a mano.'}
            </p>
          </div>
        </div>

        <div class="cta-banner">
          <p>
            {locale === 'en'
              ? 'Practice free inside the pitch or jump into a 3v3 bot match.'
              : 'Practica libremente en cancha o entra directo a un 3v3 contra bots.'}
          </p>
          <a href="/play" class="cta-btn" onclick={() => trackGuidePlay('cta')}>{PLAY_LABEL}</a>
        </div>
      </article>
    {/if}
  </main>

  <footer class="seo-footer">
    <a href="/legal/privacy">Privacidad</a>
    <a href="/legal/terms">Términos</a>
    <a href={LEGAL_OPERATOR.discordInvite} target="_blank" rel="noopener noreferrer">Discord</a>
    <span>© 2026 {LEGAL_OPERATOR.appName}</span>
  </footer>
</div>

<style>
  .seo-root {
    position: fixed;
    inset: 0;
    overflow-y: auto;
    overflow-x: hidden;
    -webkit-overflow-scrolling: touch;
    touch-action: pan-y;
    user-select: text;
    background: radial-gradient(circle at 18% 0%, rgba(0, 229, 255, 0.12), transparent 50%), #050811;
    color: #dde2f1;
    font-family: 'Chivo', system-ui, sans-serif;
    display: flex;
    flex-direction: column;
  }

  .seo-header {
    position: sticky;
    top: 0;
    z-index: 15;
    display: flex;
    align-items: center;
    justify-content: space-between;
    flex-wrap: wrap;
    gap: 0.75rem;
    padding: 0.65rem clamp(1rem, 4vw, 2.5rem);
    background: rgba(10, 16, 26, 0.96);
    border-bottom: 1px solid rgba(0, 229, 255, 0.22);
  }

  .brand {
    display: inline-flex;
    align-items: center;
    gap: 0.55rem;
    color: #fff;
    text-decoration: none;
    font-family: 'Space Grotesk', system-ui, sans-serif;
    font-weight: 700;
    font-size: 1.05rem;
  }

  .brand img {
    width: 32px;
    height: 32px;
    border-radius: 7px;
  }

  .seo-nav {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 0.45rem;
  }

  .seo-nav a {
    color: #cbd5e1;
    text-decoration: none;
    font-size: 0.85rem;
    font-weight: 600;
    padding: 0.35rem 0.65rem;
    border-radius: 7px;
  }

  .seo-nav a:hover {
    color: #00e5ff;
    background: rgba(0, 229, 255, 0.08);
  }

  .lang-switch {
    display: inline-flex;
    gap: 2px;
    padding: 2px;
    border-radius: 7px;
    border: 1px solid rgba(148, 163, 184, 0.28);
    background: #050811;
  }

  .lang-switch a {
    padding: 0.22rem 0.45rem;
    font-family: 'JetBrains Mono', monospace;
    font-size: 0.72rem;
    color: #94a3b8;
  }

  .lang-switch a.is-active {
    background: rgba(0, 229, 255, 0.18);
    color: #00e5ff;
  }

  .seo-nav .nav-cta {
    background: linear-gradient(135deg, #2ecc71, #00e5ff);
    color: #031118;
    font-family: 'Space Grotesk', system-ui, sans-serif;
    font-weight: 700;
    padding: 0.42rem 1rem;
  }

  .seo-main {
    flex: 1;
    width: 100%;
    max-width: 960px;
    margin: 0 auto;
    padding: clamp(1.5rem, 4vw, 3rem) clamp(1rem, 4vw, 2rem);
    box-sizing: border-box;
  }

  .guide-article {
    display: flex;
    flex-direction: column;
    gap: 1.25rem;
  }

  .badge {
    align-self: flex-start;
    padding: 0.25rem 0.7rem;
    border-radius: 999px;
    background: rgba(0, 229, 255, 0.12);
    border: 1px solid rgba(0, 229, 255, 0.38);
    color: #67e8f9;
    font-family: 'JetBrains Mono', monospace;
    font-size: 0.72rem;
    font-weight: 700;
  }

  h1 {
    margin: 0;
    font-family: 'Space Grotesk', system-ui, sans-serif;
    font-size: clamp(1.85rem, 4.5vw, 2.75rem);
    color: #fff;
    line-height: 1.15;
  }

  .lead {
    margin: 0;
    font-size: 1.05rem;
    line-height: 1.6;
    color: #b8c6de;
  }

  .table-wrap {
    overflow-x: auto;
    border-radius: 12px;
    border: 1px solid rgba(0, 229, 255, 0.24);
    background: rgba(10, 16, 26, 0.96);
  }

  table {
    width: 100%;
    border-collapse: collapse;
    font-size: 0.92rem;
  }

  th,
  td {
    text-align: left;
    padding: 0.85rem 1rem;
    border-bottom: 1px solid rgba(148, 163, 184, 0.16);
  }

  th {
    font-family: 'Space Grotesk', system-ui, sans-serif;
    color: #94a3b8;
    font-size: 0.82rem;
    text-transform: uppercase;
    letter-spacing: 0.05em;
  }

  .col-hl {
    color: #67e8f9;
    font-weight: 700;
  }

  .steps-grid,
  .tips-grid {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(230px, 1fr));
    gap: 1rem;
  }

  .step-card,
  .tip-card {
    background: rgba(10, 16, 26, 0.96);
    border: 1px solid rgba(0, 229, 255, 0.24);
    border-radius: 12px;
    padding: 1.15rem;
  }

  .step-num {
    display: inline-block;
    font-family: 'JetBrains Mono', monospace;
    font-weight: 700;
    color: #2ecc71;
    margin-bottom: 0.4rem;
  }

  .step-card h2,
  .tip-card h2 {
    margin: 0 0 0.45rem;
    font-family: 'Space Grotesk', system-ui, sans-serif;
    font-size: 1.08rem;
    color: #fff;
  }

  .step-card p,
  .tip-card p {
    margin: 0;
    font-size: 0.9rem;
    line-height: 1.55;
    color: #a9b9d2;
  }

  .cta-banner {
    display: flex;
    align-items: center;
    justify-content: space-between;
    flex-wrap: wrap;
    gap: 1rem;
    padding: 1.25rem 1.4rem;
    border-radius: 12px;
    background: rgba(10, 16, 26, 0.96);
    border: 1px solid rgba(46, 204, 113, 0.42);
  }

  .cta-banner p {
    margin: 0;
    font-size: 0.98rem;
    color: #e2e8f0;
  }

  .cta-btn {
    display: inline-flex;
    align-items: center;
    min-height: 46px;
    padding: 0 1.4rem;
    border-radius: 10px;
    background: linear-gradient(135deg, #2ecc71, #00e5ff);
    color: #031118;
    text-decoration: none;
    font-family: 'Space Grotesk', system-ui, sans-serif;
    font-weight: 700;
  }

  .seo-footer {
    display: flex;
    justify-content: center;
    flex-wrap: wrap;
    gap: 1rem;
    padding: 1.2rem;
    border-top: 1px solid rgba(148, 163, 184, 0.18);
    font-size: 0.84rem;
    color: #94a3b8;
  }

  .seo-footer a {
    color: #94a3b8;
    text-decoration: none;
  }

  .seo-footer a:hover {
    color: #00e5ff;
  }
</style>
