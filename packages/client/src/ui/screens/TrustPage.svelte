<script lang="ts">
  import { onMount } from 'svelte';
  import { getTrustPage, type TrustPageKind } from '../../content/editorialContent.js';
  import { getLocalizedPath, type SupportedLocale } from '../../routing/appRoutes.js';
  import { LEGAL_OPERATOR } from '../../legal/legalContent.js';
  import { SOCIAL_LINKS } from '../config/socialLinks.js';
  import { resolveAnalyticsPlatform, trackEvent } from '../../analytics/analytics.js';

  const {
    kind = 'about',
    locale = 'es'
  }: {
    kind?: TrustPageKind;
    locale?: SupportedLocale;
  } = $props();

  const page = $derived(getTrustPage(kind, locale));

  onMount(() => {});

  function trackTrustPlay(): void {
    trackEvent('play_click', {
      source: `trust_${kind}`,
      locale,
      platform: resolveAnalyticsPlatform()
    });
  }
</script>

<div class="trust-root" data-testid="trust-page">
  <header class="trust-header">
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
    <nav class="trust-nav" aria-label="Navegación principal">
      <a href={getLocalizedPath({ kind: 'landing' }, locale)}
        >{locale === 'en' ? 'Home' : 'Inicio'}</a
      >
      <a href={getLocalizedPath({ kind: 'seo', slug: 'haxball' }, locale)}
        >{locale === 'en' ? 'Guides' : 'Guías'}</a
      >
      <a href="/novedades">{locale === 'en' ? 'Devlog' : 'Novedades'}</a>
      <a
        href={getLocalizedPath({ kind: 'trust', page: 'about' }, locale)}
        class:is-active={kind === 'about'}
      >
        {locale === 'en' ? 'About' : 'Acerca de'}
      </a>
      <a
        href={getLocalizedPath({ kind: 'trust', page: 'contact' }, locale)}
        class:is-active={kind === 'contact'}
      >
        {locale === 'en' ? 'Contact' : 'Contacto'}
      </a>
      <a href="/play" class="nav-cta" onclick={trackTrustPlay}
        >{locale === 'en' ? 'Play' : 'Jugar'}</a
      >
    </nav>
  </header>

  <main class="trust-main">
    <article class="trust-article">
      <span class="badge">{page.badge}</span>
      <h1>{page.title}</h1>
      <p class="lead">{page.lead}</p>

      <div class="highlights-grid">
        {#each page.highlights as item (item.label)}
          <div class="highlight-card">
            <span class="hl-label">{item.label}</span>
            {#if item.value.startsWith('https://')}
              <a href={item.value} target="_blank" rel="noopener noreferrer" class="hl-value"
                >{item.value}</a
              >
            {:else if item.value.includes('@')}
              <a href={`mailto:${item.value}`} class="hl-value">{item.value}</a>
            {:else if item.value.startsWith('/')}
              <a href={item.value} class="hl-value">{item.value}</a>
            {:else}
              <strong class="hl-value">{item.value}</strong>
            {/if}
          </div>
        {/each}
      </div>

      {#each page.sections as section (section.heading)}
        <section class="trust-section">
          <h2>{section.heading}</h2>
          {#each section.paragraphs as paragraph, idx (idx)}
            <p>{paragraph}</p>
          {/each}
        </section>
      {/each}

      {#if kind === 'contact'}
        <section class="trust-section">
          <h2>
            {locale === 'en' ? 'Verified official channels' : 'Canales oficiales verificados'}
          </h2>
          <div class="social-row">
            {#each SOCIAL_LINKS as social (social.id)}
              {#if social.url}
                <a href={social.url} target="_blank" rel="noopener noreferrer" class="social-btn">
                  {social.label} — {social.cta}
                </a>
              {/if}
            {/each}
          </div>
        </section>
      {/if}
    </article>
  </main>

  <footer class="trust-footer">
    <div class="footer-links">
      <a href="/acerca-de">Acerca de</a>
      <a href="/contacto">Contacto</a>
      <a href="/novedades">Novedades</a>
      <a href="/legal/privacy">Privacidad</a>
      <a href="/legal/terms">Términos</a>
      <a href="/legal/cookies">Cookies</a>
      <a href="/delete-account">Eliminar cuenta</a>
    </div>
    <p class="footer-copy">© 2026 {LEGAL_OPERATOR.appName} · {LEGAL_OPERATOR.supportEmail}</p>
  </footer>
</div>

<style>
  .trust-root {
    position: fixed;
    inset: 0;
    overflow-y: auto;
    -webkit-overflow-scrolling: touch;
    touch-action: pan-y;
    user-select: text;
    background:
      radial-gradient(circle at 20% 10%, rgba(0, 229, 255, 0.1), transparent 46%), #050811;
    color: #dde2f1;
    font-family:
      'Chivo',
      system-ui,
      -apple-system,
      sans-serif;
    display: flex;
    flex-direction: column;
  }

  .trust-header {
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
  }

  .brand img {
    width: 32px;
    height: 32px;
    border-radius: 7px;
  }

  .trust-nav {
    display: flex;
    align-items: center;
    gap: 0.45rem;
    flex-wrap: wrap;
  }

  .trust-nav a {
    text-decoration: none;
    color: #cbd5e1;
    font-size: 0.85rem;
    padding: 0.4rem 0.62rem;
    border-radius: 8px;
  }

  .trust-nav a:hover,
  .trust-nav a.is-active {
    color: #00e5ff;
    background: rgba(0, 229, 255, 0.1);
  }

  .trust-nav a.nav-cta {
    background: #2ecc71;
    color: #050811;
    font-weight: 700;
    padding: 0.45rem 0.95rem;
  }

  .trust-main {
    width: min(880px, 100%);
    margin: 0 auto;
    padding: clamp(1.5rem, 4vw, 2.75rem) clamp(1rem, 4vw, 2rem) 3rem;
    box-sizing: border-box;
    flex: 1;
  }

  .trust-article {
    display: flex;
    flex-direction: column;
    gap: 1.25rem;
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
    font-size: clamp(1.7rem, 4vw, 2.45rem);
    color: #ffffff;
  }

  .lead {
    margin: 0;
    font-size: 1.05rem;
    line-height: 1.65;
    color: #e2e8f0;
  }

  .highlights-grid {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(220px, 1fr));
    gap: 0.8rem;
  }

  .highlight-card {
    background: rgba(10, 16, 26, 0.96);
    border: 1px solid rgba(0, 229, 255, 0.24);
    border-radius: 12px;
    padding: 0.9rem 1rem;
    display: flex;
    flex-direction: column;
    gap: 0.3rem;
  }

  .hl-label {
    font-family: 'JetBrains Mono', monospace;
    font-size: 0.7rem;
    text-transform: uppercase;
    color: #94a3b8;
  }

  .hl-value {
    color: #00e5ff;
    font-weight: 700;
    font-size: 0.94rem;
    text-decoration: none;
    word-break: break-word;
  }

  .trust-section {
    background: rgba(10, 16, 26, 0.96);
    border: 1px solid rgba(148, 163, 184, 0.18);
    border-radius: 14px;
    padding: 1.25rem 1.4rem;
  }

  .trust-section h2 {
    margin: 0 0 0.65rem;
    font-family: 'Space Grotesk', system-ui, sans-serif;
    color: #ffffff;
  }

  .trust-section p {
    margin: 0;
    color: #cbd5e1;
    line-height: 1.7;
  }

  .social-row {
    display: flex;
    flex-wrap: wrap;
    gap: 0.75rem;
  }

  .social-btn {
    text-decoration: none;
    color: #050811;
    background: #00e5ff;
    font-weight: 700;
    font-size: 0.9rem;
    padding: 0.65rem 1.05rem;
    border-radius: 9px;
  }

  .trust-footer {
    border-top: 1px solid rgba(148, 163, 184, 0.16);
    background: rgba(10, 16, 26, 0.96);
    padding: 1.5rem clamp(1rem, 4vw, 2.5rem);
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
    gap: 0.9rem;
    font-size: 0.86rem;
  }

  .trust-footer a {
    color: #94a3b8;
    text-decoration: none;
  }

  .trust-footer a:hover {
    color: #00e5ff;
  }

  .footer-copy {
    margin: 0;
    font-size: 0.8rem;
    color: var(--ui-text-secondary-dark, #94a3b8);
  }
</style>
