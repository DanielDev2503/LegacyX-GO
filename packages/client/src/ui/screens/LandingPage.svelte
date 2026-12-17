<script lang="ts">
  import { LEGAL_OPERATOR } from '../../legal/legalContent.js';

  const FEATURES = [
    {
      title: 'Salas multijugador en tiempo real',
      detail: 'Conexión directa P2P WebRTC de baja latencia; crea salas o únete al instante mediante código o enlace.'
    },
    {
      title: 'Modo práctica',
      detail: 'Entrena libremente en la cancha, ajusta tus controles y prueba mecánicas sin esperar rivales.'
    },
    {
      title: 'Estadios y modificadores de física',
      detail: 'Elige entre varios estadios y personaliza radio del balón, jugadores, rebote y reglas de partido.'
    },
    {
      title: 'Tiros con efecto, turbo y dash',
      detail: 'Domina disparos curvos con efecto Magnus, acelera con turbo y ejecuta dashes precisos.'
    },
    {
      title: 'Multiplataforma y multicontrol',
      detail: 'Juega desde navegador o móvil con soporte completo para teclado, ratón, mando y controles táctiles.'
    },
    {
      title: 'Replays, ranking ELO y estadísticas',
      detail: 'Registra goles, asistencias, atajadas y repeticiones de tus partidos competitivos.'
    }
  ] as const;

  function scrollToAbout(event: MouseEvent): void {
    event.preventDefault();
    if (typeof document === 'undefined') return;
    document.getElementById('about')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }
</script>

<div class="landing-root" data-testid="landing-page">
  <div class="pitch-grid-bg" aria-hidden="true"></div>

  <header class="landing-header">
    <a href="/" class="brand">
      <img src="/logo.webp" alt="Logo de LegacyX-GO" width="36" height="36" />
      <span>LegacyX-GO</span>
    </a>

    <nav class="header-nav" aria-label="Navegación principal">
      <a href="#about" class="nav-link" onclick={scrollToAbout}>Acerca de</a>
      <a href="/legal" class="nav-link">Legal</a>
      <a href="/play" class="nav-play">Jugar</a>
    </nav>
  </header>

  <main class="landing-main">
    <section class="hero" aria-labelledby="hero-title">
      <span class="hero-badge">FÚTBOL ARCADE 2D · WEB Y MÓVIL</span>
      <h1 id="hero-title">LegacyX-GO</h1>
      <p class="hero-subtitle">
        Fútbol multijugador 2D en tiempo real para navegador y móvil. Entra a la cancha al instante como invitado o
        conecta tu cuenta para competir en el ranking.
      </p>
      <div class="hero-actions">
        <a href="/play" class="cta-play">Jugar</a>
        <a href="#about" class="cta-secondary" onclick={scrollToAbout}>Acerca de LegacyX-GO</a>
      </div>
    </section>

    <section id="about" class="about-section" aria-labelledby="about-title">
      <div class="about-card">
        <h2 id="about-title">¿Qué es LegacyX-GO?</h2>
        <p class="about-intro">
          <strong>LegacyX-GO</strong> es un juego de fútbol multijugador 2D en tiempo real diseñado para navegador y
          dispositivos móviles, con simulación física determinista a 60 Hz y partidas rápidas entre jugadores.
        </p>

        <ul class="features-grid">
          {#each FEATURES as feature (feature.title)}
            <li class="feature-item">
              <strong>{feature.title}</strong>
              <p>{feature.detail}</p>
            </li>
          {/each}
        </ul>

        <div class="google-auth-box">
          <h3>Inicio de sesión con Google</h3>
          <p>
            Puedes jugar en <strong>Modo Invitado</strong> sin crear cuenta. Si decides iniciar sesión con Google,
            <strong>LegacyX-GO</strong> solicita únicamente tu <strong>identidad básica y correo electrónico verificado</strong>
            para:
          </p>
          <ul class="auth-purposes">
            <li>Autenticación segura de tu cuenta oficial.</li>
            <li>Creación y gestión de tu perfil de jugador.</li>
            <li>Registro de estadísticas de partido y ranking ELO competitivo.</li>
            <li>Almacenamiento y consulta de replays en la nube.</li>
          </ul>
          <p class="auth-privacy-note">
            No accedemos a tus contactos, archivos ni calendario. Puedes eliminar tu cuenta permanentemente en cualquier
            momento desde <a href="/delete-account">la página de eliminación de cuenta</a>, en
            <strong>Ajustes &gt; Cuenta</strong> o escribiendo a
            <a href={`mailto:${LEGAL_OPERATOR.supportEmail}`}>{LEGAL_OPERATOR.supportEmail}</a>. Más información en la
            <a href="/legal/privacy">Política de Privacidad</a>.
          </p>
        </div>
      </div>
    </section>
  </main>

  <footer class="landing-footer">
    <div class="footer-links">
      <a href="/legal/privacy">Política de Privacidad</a>
      <a href="/legal/terms">Condiciones del Servicio</a>
      <a href="/legal">Centro legal</a>
      <a href="/delete-account">Eliminar cuenta</a>
      <a href={`mailto:${LEGAL_OPERATOR.supportEmail}`}>{LEGAL_OPERATOR.supportEmail}</a>
    </div>
    <p class="footer-copy">© 2026 {LEGAL_OPERATOR.appName} · {LEGAL_OPERATOR.owner}</p>
  </footer>
</div>

<style>
  .landing-root {
    position: fixed;
    inset: 0;
    overflow-y: auto;
    overflow-x: hidden;
    -webkit-overflow-scrolling: touch;
    touch-action: pan-y;
    user-select: text;
    scroll-behavior: smooth;
    background: radial-gradient(circle at 50% 0%, rgba(0, 229, 255, 0.12), transparent 55%), #050811;
    color: #dde2f1;
    font-family: 'Chivo', system-ui, -apple-system, sans-serif;
    display: flex;
    flex-direction: column;
  }

  .pitch-grid-bg {
    position: fixed;
    inset: 0;
    background:
      linear-gradient(90deg, rgba(0, 229, 255, 0.035) 1px, transparent 1px),
      linear-gradient(rgba(0, 229, 255, 0.035) 1px, transparent 1px);
    background-size: 48px 48px;
    pointer-events: none;
    z-index: 0;
  }

  .landing-header {
    position: sticky;
    top: 0;
    z-index: 20;
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 1rem;
    padding: 0.75rem clamp(1rem, 4vw, 2.5rem);
    background: rgba(5, 8, 17, 0.9);
    backdrop-filter: blur(10px);
    border-bottom: 1px solid rgba(0, 229, 255, 0.2);
  }

  .brand {
    display: inline-flex;
    align-items: center;
    gap: 0.65rem;
    min-height: 44px;
    text-decoration: none;
    color: #ffffff;
    font-family: 'Space Grotesk', sans-serif;
    font-weight: 700;
    font-size: 1.15rem;
    letter-spacing: 0.02em;
  }

  .brand img {
    border-radius: 8px;
    object-fit: cover;
  }

  .header-nav {
    display: flex;
    align-items: center;
    gap: 0.5rem;
    flex-wrap: wrap;
  }

  .nav-link,
  .nav-play {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    min-height: 44px;
    padding: 0 0.9rem;
    border-radius: 8px;
    text-decoration: none;
    font-family: 'Space Grotesk', sans-serif;
    font-weight: 600;
    font-size: 0.95rem;
    transition: background-color 0.15s ease, color 0.15s ease, transform 0.15s ease;
  }

  .nav-link {
    color: #cbd5e1;
  }

  .nav-link:hover {
    color: #00e5ff;
    background: rgba(0, 229, 255, 0.08);
  }

  .nav-play {
    background: linear-gradient(135deg, #00e5ff, #00b4d8);
    color: #04101b;
    font-weight: 700;
    padding: 0 1.2rem;
    box-shadow: 0 0 16px rgba(0, 229, 255, 0.35);
  }

  .nav-play:hover {
    transform: translateY(-1px);
    box-shadow: 0 0 22px rgba(0, 229, 255, 0.55);
  }

  .landing-main {
    position: relative;
    z-index: 1;
    flex: 1;
    width: 100%;
    max-width: 1040px;
    margin: 0 auto;
    padding: clamp(2rem, 6vw, 4.5rem) clamp(1rem, 4vw, 2rem) 3rem;
    box-sizing: border-box;
    display: flex;
    flex-direction: column;
    gap: clamp(3rem, 7vw, 5rem);
  }

  .hero {
    text-align: center;
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 1.1rem;
    padding: clamp(1rem, 4vw, 2.5rem) 0;
  }

  .hero-badge {
    display: inline-block;
    padding: 0.32rem 0.85rem;
    border-radius: 999px;
    border: 1px solid rgba(0, 229, 255, 0.35);
    background: rgba(0, 229, 255, 0.08);
    color: #67e8f9;
    font-family: 'JetBrains Mono', monospace;
    font-size: 0.75rem;
    letter-spacing: 0.08em;
  }

  h1 {
    margin: 0;
    font-family: 'Space Grotesk', sans-serif;
    font-size: clamp(2.5rem, 7vw, 4.25rem);
    font-weight: 700;
    line-height: 1.05;
    color: #ffffff;
    text-shadow: 0 0 28px rgba(0, 229, 255, 0.35);
  }

  .hero-subtitle {
    margin: 0;
    max-width: 620px;
    font-size: clamp(1rem, 2.2vw, 1.2rem);
    line-height: 1.6;
    color: #b4c2d9;
  }

  .hero-actions {
    display: flex;
    flex-wrap: wrap;
    justify-content: center;
    gap: 0.85rem;
    margin-top: 0.5rem;
  }

  .cta-play,
  .cta-secondary {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    min-height: 48px;
    padding: 0.75rem 2rem;
    border-radius: 10px;
    text-decoration: none;
    font-family: 'Space Grotesk', sans-serif;
    font-weight: 700;
    font-size: 1.05rem;
    transition: transform 0.15s ease, box-shadow 0.15s ease, border-color 0.15s ease;
  }

  .cta-play {
    background: linear-gradient(135deg, #00e5ff, #0ea5e9);
    color: #04101b;
    box-shadow: 0 0 24px rgba(0, 229, 255, 0.45);
    min-width: 170px;
  }

  .cta-play:hover {
    transform: translateY(-2px);
    box-shadow: 0 0 32px rgba(0, 229, 255, 0.65);
  }

  .cta-secondary {
    background: rgba(15, 23, 42, 0.85);
    border: 1px solid rgba(148, 163, 184, 0.35);
    color: #e2e8f0;
  }

  .cta-secondary:hover {
    border-color: #00e5ff;
    color: #ffffff;
  }

  .about-section {
    scroll-margin-top: 76px;
  }

  .about-card {
    background: rgba(11, 18, 32, 0.92);
    border: 1px solid rgba(0, 229, 255, 0.24);
    border-radius: 16px;
    padding: clamp(1.4rem, 4vw, 2.5rem);
    box-shadow: 0 18px 42px rgba(0, 0, 0, 0.55);
    display: flex;
    flex-direction: column;
    gap: 1.5rem;
  }

  h2,
  h3 {
    margin: 0;
    font-family: 'Space Grotesk', sans-serif;
    color: #ffffff;
  }

  h2 {
    font-size: clamp(1.5rem, 3vw, 2rem);
  }

  h3 {
    font-size: 1.2rem;
    color: #67e8f9;
  }

  .about-intro {
    margin: 0;
    font-size: 1rem;
    line-height: 1.65;
    color: #cbd5e1;
  }

  .features-grid {
    list-style: none;
    margin: 0;
    padding: 0;
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(240px, 1fr));
    gap: 0.95rem;
  }

  .feature-item {
    background: rgba(5, 10, 20, 0.78);
    border: 1px solid rgba(148, 163, 184, 0.2);
    border-radius: 12px;
    padding: 1rem 1.1rem;
    display: flex;
    flex-direction: column;
    gap: 0.35rem;
  }

  .feature-item strong {
    font-family: 'Space Grotesk', sans-serif;
    color: #f8fafc;
    font-size: 0.98rem;
  }

  .feature-item p {
    margin: 0;
    font-size: 0.9rem;
    line-height: 1.5;
    color: #9fb0cb;
  }

  .google-auth-box {
    background: rgba(0, 229, 255, 0.06);
    border: 1px solid rgba(0, 229, 255, 0.28);
    border-radius: 12px;
    padding: 1.25rem;
    display: flex;
    flex-direction: column;
    gap: 0.75rem;
  }

  .google-auth-box p {
    margin: 0;
    font-size: 0.95rem;
    line-height: 1.6;
    color: #cbd5e1;
  }

  .auth-purposes {
    margin: 0;
    padding-left: 1.25rem;
    display: flex;
    flex-direction: column;
    gap: 0.35rem;
    color: #e2e8f0;
    font-size: 0.93rem;
    line-height: 1.5;
  }

  .google-auth-box a {
    color: #00e5ff;
    text-decoration: underline;
  }

  .landing-footer {
    position: relative;
    z-index: 1;
    border-top: 1px solid rgba(148, 163, 184, 0.2);
    background: rgba(5, 8, 17, 0.92);
    padding: 1.4rem clamp(1rem, 4vw, 2.5rem);
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 0.65rem;
    text-align: center;
  }

  .footer-links {
    display: flex;
    flex-wrap: wrap;
    justify-content: center;
    gap: 0.5rem 1.25rem;
  }

  .footer-links a {
    display: inline-flex;
    align-items: center;
    min-height: 44px;
    color: #94a3b8;
    text-decoration: none;
    font-size: 0.9rem;
  }

  .footer-links a:hover {
    color: #00e5ff;
    text-decoration: underline;
  }

  .footer-copy {
    margin: 0;
    font-size: 0.82rem;
    color: #64748b;
  }

  a:focus-visible {
    outline: 2px solid #00e5ff;
    outline-offset: 2px;
  }

  @media (max-width: 600px) {
    .landing-header {
      flex-wrap: wrap;
      justify-content: center;
      padding: max(0.6rem, env(safe-area-inset-top, 0.6rem))
        max(0.85rem, env(safe-area-inset-right, 0.85rem))
        0.6rem
        max(0.85rem, env(safe-area-inset-left, 0.85rem));
    }

    .landing-main {
      padding: 1.4rem max(1rem, env(safe-area-inset-right, 1rem))
        max(2rem, env(safe-area-inset-bottom, 2rem))
        max(1rem, env(safe-area-inset-left, 1rem));
      gap: 2.25rem;
    }

    .header-nav {
      width: 100%;
      justify-content: center;
    }

    .nav-link,
    .nav-play {
      padding: 0 0.75rem;
      font-size: 0.9rem;
    }
  }

  @media (max-height: 520px) and (orientation: landscape) {
    .landing-main {
      padding: 1rem max(1.25rem, env(safe-area-inset-right, 1.25rem)) 1.5rem
        max(1.25rem, env(safe-area-inset-left, 1.25rem));
      gap: 1.5rem;
    }
    .hero {
      padding: 0.5rem 0;
      gap: 0.65rem;
    }
    h1 {
      font-size: clamp(1.9rem, 5vw, 2.75rem);
    }
  }
</style>
