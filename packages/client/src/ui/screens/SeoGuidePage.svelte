<script lang="ts">
  import { onMount } from 'svelte';
  import {
    getLocalizedPath,
    type SeoGuideSlug,
    type SupportedLocale
  } from '../../routing/appRoutes.js';
  import { getGuideContent } from '../../content/editorialContent.js';
  import { LEGAL_OPERATOR } from '../../legal/legalContent.js';
  import { SOCIAL_LINKS } from '../config/socialLinks.js';
  import { resolveAnalyticsPlatform, trackEvent } from '../../analytics/analytics.js';

  const {
    slug = 'haxball',
    locale = 'es'
  }: {
    slug?: SeoGuideSlug;
    locale?: SupportedLocale;
  } = $props();

  const LOCALES: readonly SupportedLocale[] = ['es', 'en', 'pt'];
  const article = $derived(getGuideContent(slug, locale));
  const PLAY_LABEL = $derived(
    locale === 'en'
      ? 'PLAY NOW — Free in 1 click'
      : locale === 'pt'
        ? 'JOGAR AGORA — Grátis em 1 clique'
        : 'JUGAR AHORA — Gratis en 1 clic'
  );
  const HOME_LABEL = $derived(locale === 'en' ? 'Home' : locale === 'pt' ? 'Início' : 'Inicio');
  const RELATED_TITLES: Record<SeoGuideSlug, { es: string; en: string; pt: string }> = {
    haxball: { es: 'Juegos como HaxBall', en: 'Games like HaxBall', pt: 'Jogos como HaxBall' },
    friends: {
      es: 'Fútbol online con amigos',
      en: 'Soccer with friends',
      pt: 'Futebol com amigos'
    },
    howto: {
      es: 'Cómo jugar y controles',
      en: 'How to play & controls',
      pt: 'Como jogar e controles'
    },
    magnus: {
      es: 'Guía del efecto Magnus',
      en: 'Magnus effect guide',
      pt: 'Guia do efeito Magnus'
    },
    tactics: {
      es: 'Estrategia y posiciones',
      en: 'Tactics & positions',
      pt: 'Estratégia e posições'
    }
  };

  onMount(() => {});

  function trackGuidePlay(source: string): void {
    trackEvent('play_click', {
      source: `seo_${slug}_${source}`,
      locale,
      platform: resolveAnalyticsPlatform()
    });
  }
</script>

<div class="seo-root" data-testid="seo-guide-page">
  <header class="seo-header">
    <a href={getLocalizedPath({ kind: 'landing' }, locale)} class="brand">
      <img
        src="/icons/logo-72.webp"
        alt="Logo de LegacyX-GO"
        width="32"
        height="32"
        decoding="async"
      />
      <span>LegacyX-GO</span>
    </a>

    <nav class="seo-nav" aria-label="Navegación de guías">
      <a href={getLocalizedPath({ kind: 'landing' }, locale)} class="nav-link">{HOME_LABEL}</a>
      <a
        href={getLocalizedPath({ kind: 'seo', slug: 'haxball' }, locale)}
        class="nav-link"
        class:is-active={slug === 'haxball'}
      >
        {locale === 'en' ? 'Like HaxBall' : locale === 'pt' ? 'Como HaxBall' : 'Como HaxBall'}
      </a>
      <a
        href={getLocalizedPath({ kind: 'seo', slug: 'magnus' }, locale)}
        class="nav-link"
        class:is-active={slug === 'magnus'}
      >
        {locale === 'en' ? 'Magnus' : 'Magnus'}
      </a>
      <a
        href={getLocalizedPath({ kind: 'seo', slug: 'tactics' }, locale)}
        class="nav-link"
        class:is-active={slug === 'tactics'}
      >
        {locale === 'en' ? 'Tactics' : 'Táctica'}
      </a>
      <a href="/novedades" class="nav-link">{locale === 'en' ? 'Devlog' : 'Novedades'}</a>
      <div class="lang-switch" role="group" aria-label="Language switcher">
        {#each LOCALES as loc (loc)}
          <a
            href={getLocalizedPath({ kind: 'seo', slug }, loc)}
            class="lang-btn"
            class:is-active={locale === loc}
          >
            {loc.toUpperCase()}
          </a>
        {/each}
      </div>
      <a href="/play" class="nav-cta" onclick={() => trackGuidePlay('nav')}>
        {locale === 'en' ? 'Play' : locale === 'pt' ? 'Jogar' : 'Jugar'}
      </a>
    </nav>
  </header>

  <main class="seo-main">
    <nav class="breadcrumb" aria-label="Ruta de navegación">
      <a href={getLocalizedPath({ kind: 'landing' }, locale)}>{HOME_LABEL}</a>
      <span aria-hidden="true">/</span>
      <span>{article.badge}</span>
    </nav>

    <article class="guide-article">
      <span class="badge">{article.badge}</span>
      <h1>{article.title}</h1>
      <div class="meta-row">
        <span
          >{locale === 'en' ? 'Updated' : locale === 'pt' ? 'Atualizado' : 'Actualizado'}: {article.updatedAt}</span
        >
        <span>·</span>
        <span
          >{article.readingMinutes} min {locale === 'en'
            ? 'read'
            : locale === 'pt'
              ? 'leitura'
              : 'lectura'}</span
        >
        <span>·</span>
        <span>Equipo LegacyX-GO</span>
      </div>
      <p class="lead">{article.lead}</p>

      {#if article.diagramKind === 'magnus'}
        <figure class="diagram-card">
          <svg
            viewBox="0 0 640 240"
            width="640"
            height="240"
            role="img"
            aria-label="Diagrama del efecto Magnus curvando el balón alrededor de un defensa hacia la portería"
          >
            <rect
              x="8"
              y="8"
              width="624"
              height="224"
              rx="14"
              fill="#07111f"
              stroke="rgba(0,229,255,0.45)"
              stroke-width="2"
            />
            <line x1="560" y1="68" x2="560" y2="172" stroke="#2ecc71" stroke-width="4" />
            <path
              d="M560 68 H600 V172 H560"
              fill="none"
              stroke="rgba(46,204,113,0.45)"
              stroke-width="2"
              stroke-dasharray="4 4"
            />
            <line
              x1="120"
              y1="168"
              x2="554"
              y2="112"
              stroke="rgba(148,163,184,0.4)"
              stroke-width="2"
              stroke-dasharray="6 6"
            />
            <path d="M120 168 Q 340 28 556 96" fill="none" stroke="#00e5ff" stroke-width="4" />
            <circle cx="102" cy="176" r="14" fill="#3b82f6" stroke="#ffffff" stroke-width="2" />
            <circle cx="120" cy="168" r="8" fill="#ffffff" stroke="#00e5ff" stroke-width="2" />
            <circle cx="355" cy="118" r="16" fill="#ef4444" stroke="#ffffff" stroke-width="2" />
            <text
              x="355"
              y="152"
              fill="#fca5a5"
              font-size="11"
              text-anchor="middle"
              font-family="monospace">DEFENSA</text
            >
            <circle cx="534" cy="136" r="14" fill="#ef4444" stroke="#fde047" stroke-width="2" />
            <text
              x="534"
              y="168"
              fill="#fde047"
              font-size="11"
              text-anchor="middle"
              font-family="monospace">GK</text
            >
            <text
              x="310"
              y="54"
              fill="#00e5ff"
              font-size="12"
              font-weight="700"
              text-anchor="middle"
              font-family="monospace">Trayectoria con efecto Magnus (comba)</text
            >
            <text
              x="320"
              y="198"
              fill="#94a3b8"
              font-size="11"
              text-anchor="middle"
              font-family="monospace">Línea recta sin efecto (bloqueada)</text
            >
          </svg>
          <figcaption>
            {locale === 'en'
              ? 'Lateral Magnus acceleration curves the shot around the defender and out of reach of the keeper.'
              : 'La aceleración lateral del efecto Magnus curva el disparo alrededor del defensa hacia el ángulo largo.'}
          </figcaption>
        </figure>
      {:else if article.diagramKind === 'formation'}
        <figure class="diagram-card">
          <svg
            viewBox="0 0 640 240"
            width="640"
            height="240"
            role="img"
            aria-label="Diagrama táctico del triángulo elástico 3v3 en LegacyX-GO"
          >
            <rect
              x="8"
              y="8"
              width="624"
              height="224"
              rx="14"
              fill="#07111f"
              stroke="rgba(46,204,113,0.45)"
              stroke-width="2"
            />
            <line
              x1="320"
              y1="8"
              x2="320"
              y2="232"
              stroke="rgba(255,255,255,0.16)"
              stroke-width="2"
            />
            <circle
              cx="320"
              cy="120"
              r="38"
              fill="none"
              stroke="rgba(255,255,255,0.16)"
              stroke-width="2"
            />
            <polygon
              points="115,120 270,66 270,174"
              fill="rgba(0,229,255,0.10)"
              stroke="#00e5ff"
              stroke-width="2"
              stroke-dasharray="6 5"
            />
            <circle cx="115" cy="120" r="16" fill="#0ea5e9" stroke="#ffffff" stroke-width="2" />
            <text
              x="115"
              y="124"
              fill="#ffffff"
              font-size="10"
              font-weight="700"
              text-anchor="middle"
              font-family="monospace">GK</text
            >
            <circle cx="270" cy="66" r="16" fill="#3b82f6" stroke="#ffffff" stroke-width="2" />
            <text
              x="270"
              y="70"
              fill="#ffffff"
              font-size="10"
              font-weight="700"
              text-anchor="middle"
              font-family="monospace">DFC</text
            >
            <circle cx="270" cy="174" r="16" fill="#3b82f6" stroke="#ffffff" stroke-width="2" />
            <text
              x="270"
              y="178"
              fill="#ffffff"
              font-size="10"
              font-weight="700"
              text-anchor="middle"
              font-family="monospace">MC</text
            >
            <line
              x1="270"
              y1="66"
              x2="420"
              y2="120"
              stroke="rgba(46,204,113,0.75)"
              stroke-width="2"
              stroke-dasharray="4 4"
            />
            <line
              x1="270"
              y1="174"
              x2="420"
              y2="120"
              stroke="rgba(46,204,113,0.75)"
              stroke-width="2"
              stroke-dasharray="4 4"
            />
            <circle cx="420" cy="120" r="16" fill="#2ecc71" stroke="#050811" stroke-width="2" />
            <text
              x="420"
              y="124"
              fill="#050811"
              font-size="10"
              font-weight="800"
              text-anchor="middle"
              font-family="monospace">ST</text
            >
            <circle cx="335" cy="120" r="7" fill="#ffffff" stroke="#00e5ff" stroke-width="2" />
            <text
              x="320"
              y="218"
              fill="#7dd3fc"
              font-size="11"
              text-anchor="middle"
              font-family="monospace"
              >Triángulo elástico: cobertura escalonada sin duplicar marca</text
            >
          </svg>
          <figcaption>
            {locale === 'en'
              ? 'Balanced spacing keeps passing triangles open and prevents 2v1 counterattacks.'
              : 'Mantener líneas diagonales evita regalar 2v1 en contragolpe y ofrece siempre un pase seguro.'}
          </figcaption>
        </figure>
      {/if}

      {#if article.table}
        <div class="table-wrap">
          <table>
            <caption>{article.table.caption}</caption>
            <thead>
              <tr>
                {#each article.table.headers as header, idx (header)}
                  <th class:col-hl={idx === 1}>{header}</th>
                {/each}
              </tr>
            </thead>
            <tbody>
              {#each article.table.rows as row (row[0])}
                <tr>
                  {#each row as cell, idx (idx)}
                    <td class:col-hl={idx === 1}>{cell}</td>
                  {/each}
                </tr>
              {/each}
            </tbody>
          </table>
        </div>
      {/if}

      {#each article.sections as section (section.heading)}
        <section class="article-section">
          <h2>{section.heading}</h2>
          {#each section.paragraphs as paragraph, pIdx (pIdx)}
            <p>{paragraph}</p>
          {/each}
          {#if section.bullets && section.bullets.length > 0}
            <ul class="article-list">
              {#each section.bullets as bullet (bullet)}
                <li>{bullet}</li>
              {/each}
            </ul>
          {/if}
        </section>
      {/each}

      <div class="cta-banner">
        <div>
          <strong
            >{locale === 'en'
              ? 'Put this guide into action'
              : locale === 'pt'
                ? 'Coloque este guia em prática'
                : 'Pon esta guía en práctica en la cancha'}</strong
          >
          <p>
            {locale === 'en'
              ? 'Jump straight into 3v3 vs bots or private rooms — zero downloads.'
              : 'Entra directo a práctica libre, 3v3 contra bots o sala privada sin descargar.'}
          </p>
        </div>
        <a href="/play" class="cta-btn" onclick={() => trackGuidePlay('cta')}>{PLAY_LABEL}</a>
      </div>

      {#if article.faqs.length > 0}
        <section
          class="faq-block"
          aria-label={locale === 'en' ? 'Frequently asked questions' : 'Preguntas frecuentes'}
        >
          <h2>
            {locale === 'en'
              ? 'Frequently asked questions'
              : locale === 'pt'
                ? 'Perguntas frequentes'
                : 'Preguntas frecuentes'}
          </h2>
          <div class="faq-list">
            {#each article.faqs as faq (faq.q)}
              <details class="faq-item">
                <summary>{faq.q}</summary>
                <p>{faq.a}</p>
              </details>
            {/each}
          </div>
        </section>
      {/if}

      {#if article.related.length > 0}
        <section class="related-block">
          <h2>
            {locale === 'en'
              ? 'Keep learning'
              : locale === 'pt'
                ? 'Continue aprendendo'
                : 'Sigue leyendo'}
          </h2>
          <div class="related-grid">
            {#each article.related as relSlug (relSlug)}
              <a
                href={getLocalizedPath({ kind: 'seo', slug: relSlug }, locale)}
                class="related-card"
              >
                <span>{RELATED_TITLES[relSlug][locale]}</span>
                <span class="related-arrow" aria-hidden="true">→</span>
              </a>
            {/each}
          </div>
        </section>
      {/if}
    </article>
  </main>

  <footer class="seo-footer">
    <div class="footer-links">
      <a href="/novedades">Novedades</a>
      <a href="/acerca-de">Acerca de</a>
      <a href="/contacto">Contacto</a>
      <a href="/legal/privacy">Privacidad</a>
      <a href="/legal/terms">Términos</a>
      <a href="/legal/cookies">Cookies</a>
      <a href="/delete-account">Eliminar cuenta</a>
    </div>
    <div class="footer-socials">
      {#each SOCIAL_LINKS as social (social.id)}
        {#if social.url}
          <a href={social.url} target="_blank" rel="noopener noreferrer">{social.label}</a>
        {/if}
      {/each}
    </div>
    <p class="footer-copy">© 2026 {LEGAL_OPERATOR.appName} · {LEGAL_OPERATOR.supportEmail}</p>
  </footer>
</div>

<style>
  .seo-root {
    position: fixed;
    inset: 0;
    overflow-y: auto;
    -webkit-overflow-scrolling: touch;
    touch-action: pan-y;
    user-select: text;
    background:
      radial-gradient(circle at 18% 6%, rgba(0, 229, 255, 0.11), transparent 46%), #050811;
    color: #dde2f1;
    font-family:
      'Chivo',
      system-ui,
      -apple-system,
      sans-serif;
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
    gap: 1rem;
    padding: 0.65rem clamp(1rem, 4vw, 2.5rem);
    background: rgba(10, 16, 26, 0.96);
    border-bottom: 1px solid rgba(0, 229, 255, 0.22);
    flex-wrap: wrap;
  }

  .brand {
    display: inline-flex;
    align-items: center;
    gap: 0.55rem;
    text-decoration: none;
    color: #ffffff;
    font-family: 'Space Grotesk', system-ui, sans-serif;
    font-weight: 700;
    font-size: 1.08rem;
  }

  .brand img {
    width: 32px;
    height: 32px;
    border-radius: 7px;
  }

  .seo-nav {
    display: flex;
    align-items: center;
    gap: 0.35rem;
    flex-wrap: wrap;
  }

  .nav-link {
    text-decoration: none;
    color: #cbd5e1;
    font-size: 0.85rem;
    padding: 0.42rem 0.62rem;
    border-radius: 8px;
  }

  .nav-link:hover,
  .nav-link.is-active {
    color: #00e5ff;
    background: rgba(0, 229, 255, 0.1);
  }

  .lang-switch {
    display: inline-flex;
    border: 1px solid rgba(148, 163, 184, 0.3);
    border-radius: 8px;
    overflow: hidden;
    margin: 0 0.25rem;
  }

  .lang-btn {
    text-decoration: none;
    color: #94a3b8;
    font-family: 'JetBrains Mono', monospace;
    font-size: 0.72rem;
    padding: 0.35rem 0.5rem;
    font-weight: 700;
  }

  .lang-btn.is-active {
    background: rgba(0, 229, 255, 0.2);
    color: #00e5ff;
  }

  .nav-cta {
    text-decoration: none;
    background: #2ecc71;
    color: #050811;
    font-weight: 700;
    font-size: 0.85rem;
    padding: 0.45rem 0.9rem;
    border-radius: 8px;
  }

  .seo-main {
    width: min(940px, 100%);
    margin: 0 auto;
    padding: clamp(1.5rem, 4vw, 2.75rem) clamp(1rem, 4vw, 2rem) 3rem;
    box-sizing: border-box;
    flex: 1;
  }

  .breadcrumb {
    display: flex;
    gap: 0.45rem;
    align-items: center;
    font-family: 'JetBrains Mono', monospace;
    font-size: 0.75rem;
    color: #94a3b8;
    margin-bottom: 1rem;
  }

  .breadcrumb a {
    color: #00e5ff;
    text-decoration: none;
  }

  .guide-article {
    display: flex;
    flex-direction: column;
    gap: 1.35rem;
  }

  .badge {
    align-self: flex-start;
    font-family: 'JetBrains Mono', monospace;
    font-size: 0.72rem;
    font-weight: 700;
    letter-spacing: 0.08em;
    color: #00e5ff;
    background: rgba(0, 229, 255, 0.12);
    border: 1px solid rgba(0, 229, 255, 0.35);
    padding: 0.25rem 0.65rem;
    border-radius: 999px;
  }

  h1 {
    margin: 0;
    font-family: 'Space Grotesk', system-ui, sans-serif;
    font-size: clamp(1.75rem, 4.2vw, 2.65rem);
    line-height: 1.12;
    color: #ffffff;
  }

  .meta-row {
    display: flex;
    flex-wrap: wrap;
    gap: 0.5rem;
    color: #94a3b8;
    font-family: 'JetBrains Mono', monospace;
    font-size: 0.78rem;
  }

  .lead {
    margin: 0;
    font-size: 1.08rem;
    line-height: 1.65;
    color: #e2e8f0;
  }

  .diagram-card {
    margin: 0;
    padding: 1rem;
    border-radius: 14px;
    background: rgba(10, 16, 26, 0.96);
    border: 1px solid rgba(0, 229, 255, 0.28);
  }

  .diagram-card svg {
    width: 100%;
    height: auto;
    display: block;
  }

  .diagram-card figcaption {
    margin-top: 0.65rem;
    font-size: 0.85rem;
    color: #94a3b8;
    text-align: center;
  }

  .table-wrap {
    overflow-x: auto;
    border-radius: 12px;
    border: 1px solid rgba(148, 163, 184, 0.24);
    background: rgba(10, 16, 26, 0.96);
  }

  table {
    width: 100%;
    border-collapse: collapse;
    font-size: 0.92rem;
  }

  caption {
    text-align: left;
    padding: 0.8rem 1rem 0.45rem;
    font-family: 'Space Grotesk', system-ui, sans-serif;
    font-weight: 700;
    color: #00e5ff;
    font-size: 0.95rem;
  }

  th,
  td {
    text-align: left;
    padding: 0.72rem 1rem;
    border-top: 1px solid rgba(148, 163, 184, 0.14);
    line-height: 1.45;
  }

  thead th {
    color: #ffffff;
    font-weight: 700;
    background: rgba(15, 23, 42, 0.9);
  }

  .col-hl {
    color: #86efac;
    font-weight: 600;
  }

  .article-section {
    background: rgba(10, 16, 26, 0.96);
    border: 1px solid rgba(148, 163, 184, 0.18);
    border-radius: 14px;
    padding: 1.25rem 1.4rem;
  }

  .article-section h2,
  .faq-block h2,
  .related-block h2 {
    margin: 0 0 0.65rem;
    font-family: 'Space Grotesk', system-ui, sans-serif;
    font-size: clamp(1.2rem, 2.5vw, 1.5rem);
    color: #ffffff;
  }

  .article-section p {
    margin: 0 0 0.85rem;
    line-height: 1.7;
    color: #cbd5e1;
  }

  .article-section p:last-child {
    margin-bottom: 0;
  }

  .article-list {
    margin: 0.5rem 0 0;
    padding-left: 1.25rem;
    color: #cbd5e1;
    line-height: 1.65;
  }

  .article-list li {
    margin-bottom: 0.45rem;
  }

  .cta-banner {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 1rem;
    padding: 1.25rem 1.5rem;
    border-radius: 14px;
    background: linear-gradient(135deg, rgba(0, 229, 255, 0.14), rgba(46, 204, 113, 0.14));
    border: 1px solid rgba(0, 229, 255, 0.42);
  }

  .cta-banner strong {
    font-family: 'Space Grotesk', system-ui, sans-serif;
    font-size: 1.12rem;
    color: #ffffff;
    display: block;
    margin-bottom: 0.25rem;
  }

  .cta-banner p {
    margin: 0;
    color: #cbd5e1;
    font-size: 0.94rem;
  }

  .cta-btn {
    text-decoration: none;
    background: #2ecc71;
    color: #050811;
    font-family: 'Space Grotesk', system-ui, sans-serif;
    font-weight: 700;
    padding: 0.78rem 1.35rem;
    border-radius: 10px;
    white-space: nowrap;
  }

  .faq-list {
    display: flex;
    flex-direction: column;
    gap: 0.6rem;
  }

  .faq-item {
    background: rgba(10, 16, 26, 0.96);
    border: 1px solid rgba(148, 163, 184, 0.2);
    border-radius: 10px;
    padding: 0.85rem 1.05rem;
  }

  .faq-item summary {
    cursor: pointer;
    font-weight: 600;
    color: #f8fafc;
  }

  .faq-item p {
    margin: 0.6rem 0 0;
    color: #cbd5e1;
    line-height: 1.6;
  }

  .related-grid {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(200px, 1fr));
    gap: 0.75rem;
  }

  .related-card {
    display: flex;
    align-items: center;
    justify-content: space-between;
    text-decoration: none;
    color: #e2e8f0;
    background: rgba(10, 16, 26, 0.96);
    border: 1px solid rgba(0, 229, 255, 0.24);
    border-radius: 10px;
    padding: 0.85rem 1rem;
    font-weight: 600;
  }

  .related-card:hover {
    border-color: #00e5ff;
    color: #00e5ff;
  }

  .related-arrow {
    color: #00e5ff;
  }

  .seo-footer {
    border-top: 1px solid rgba(148, 163, 184, 0.16);
    background: rgba(10, 16, 26, 0.96);
    padding: 1.5rem clamp(1rem, 4vw, 2.5rem);
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 0.7rem;
    text-align: center;
  }

  .footer-links,
  .footer-socials {
    display: flex;
    flex-wrap: wrap;
    justify-content: center;
    gap: 0.9rem;
    font-size: 0.86rem;
  }

  .seo-footer a {
    color: #94a3b8;
    text-decoration: none;
  }

  .seo-footer a:hover {
    color: #00e5ff;
  }

  .footer-copy {
    margin: 0;
    font-size: 0.8rem;
    color: var(--ui-text-secondary-dark, #94a3b8);
  }
</style>
