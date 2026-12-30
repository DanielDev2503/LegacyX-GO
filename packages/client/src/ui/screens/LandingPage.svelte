<script lang="ts">
  import { onMount } from 'svelte';
  import { LEGAL_OPERATOR } from '../../legal/legalContent.js';
  import { SOCIAL_LINKS } from '../config/socialLinks.js';
  import { i18nState } from '../../i18n/locale.svelte.js';
  import { getLocalizedPath, type SupportedLocale } from '../../routing/appRoutes.js';
  import { resolveAnalyticsPlatform, trackEvent } from '../../analytics/analytics.js';
  import HeroPitchPreview from '../components/HeroPitchPreview.svelte';

  const LOCALES: readonly SupportedLocale[] = ['es', 'en', 'pt'];
  const copy = $derived(i18nState.t);
  const discordUrl =
    SOCIAL_LINKS.find((s) => s.id === 'discord')?.url ?? LEGAL_OPERATOR.discordInvite;

  onMount(() => {
    trackEvent('landing_view', { locale: i18nState.locale, platform: resolveAnalyticsPlatform() });
  });

  function trackPlayClick(source: string): void {
    trackEvent('play_click', {
      source,
      locale: i18nState.locale,
      platform: resolveAnalyticsPlatform()
    });
  }

  function scrollToAbout(event: MouseEvent): void {
    event.preventDefault();
    document?.getElementById('about')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  function handleLocalePick(loc: SupportedLocale): void {
    i18nState.setLocale(loc);
    if (typeof window !== 'undefined' && typeof window.history?.pushState === 'function') {
      const target = getLocalizedPath({ kind: 'landing' }, loc);
      if (window.location.pathname !== target) {
        window.history.pushState(null, '', `${target}${window.location.search}`);
      }
    }
  }
</script>

<div class="landing-root" data-testid="landing-page">
  <div class="pitch-grid-bg" aria-hidden="true"></div>

  <header class="landing-header">
    <a href={getLocalizedPath({ kind: 'landing' }, i18nState.locale)} class="brand">
      <img
        src="/icons/logo-72.webp"
        alt="Logo de LegacyX-GO"
        width="36"
        height="36"
        decoding="async"
      />
      <span>LegacyX-GO</span>
    </a>

    <nav class="header-nav" aria-label="Navegación principal">
      <a
        href={getLocalizedPath({ kind: 'seo', slug: 'haxball' }, i18nState.locale)}
        class="nav-link"
      >
        {copy.nav.haxball}
      </a>
      <a href={getLocalizedPath({ kind: 'seo', slug: 'howto' }, i18nState.locale)} class="nav-link">
        {copy.nav.howto}
      </a>
      <a href="/novedades" class="nav-link">{copy.nav.devlog}</a>
      <a
        href={getLocalizedPath({ kind: 'trust', page: 'about' }, i18nState.locale)}
        class="nav-link"
      >
        {copy.nav.about}
      </a>
      <a
        href={getLocalizedPath({ kind: 'trust', page: 'contact' }, i18nState.locale)}
        class="nav-link"
      >
        {copy.nav.contact}
      </a>
      <a href="#about" class="nav-link" onclick={scrollToAbout}>{copy.nav.legal}</a>

      <div class="lang-switch" role="group" aria-label="Language switcher">
        {#each LOCALES as loc (loc)}
          <a
            href={getLocalizedPath({ kind: 'landing' }, loc)}
            class="lang-btn"
            class:is-active={i18nState.locale === loc}
            aria-current={i18nState.locale === loc ? 'page' : undefined}
            onclick={(e) => {
              e.preventDefault();
              handleLocalePick(loc);
            }}
          >
            {loc.toUpperCase()}
          </a>
        {/each}
      </div>

      <a href="/play" class="nav-play" onclick={() => trackPlayClick('landing_nav')}
        >{copy.nav.play}</a
      >
    </nav>
  </header>

  <main class="landing-main">
    <section class="hero" aria-labelledby="hero-title">
      <div class="hero-copy">
        <span class="hero-badge">{copy.hero.badge}</span>
        <h1 id="hero-title">{copy.hero.title}</h1>
        <p class="hero-subtitle">{copy.hero.subtitle}</p>
        <div class="hero-actions">
          <a href="/play" class="cta-play" onclick={() => trackPlayClick('landing_hero')}
            >{copy.hero.ctaPrimary}</a
          >
          <a href={discordUrl} target="_blank" rel="noopener noreferrer" class="cta-discord">
            {copy.hero.ctaDiscord}
          </a>
        </div>
        <ul class="trust-pills" aria-label="Características clave">
          {#each copy.hero.pills as pill (pill)}
            <li>{pill}</li>
          {/each}
        </ul>
      </div>

      <div class="hero-visual">
        <HeroPitchPreview label={copy.hero.demoLabel} />
      </div>
    </section>

    <section class="features-section" aria-labelledby="features-title">
      <h2 id="features-title">{copy.features.heading}</h2>
      <p class="section-intro">{copy.features.intro}</p>
      <ul class="features-grid">
        {#each copy.features.items as feature (feature.title)}
          <li class="feature-item">
            <strong>{feature.title}</strong>
            <p>{feature.detail}</p>
          </li>
        {/each}
      </ul>
    </section>

    <section class="modes-section" aria-labelledby="modes-title">
      <h2 id="modes-title">{copy.modes.heading}</h2>
      <p class="section-intro">{copy.modes.intro}</p>
      <ul class="modes-grid">
        {#each copy.modes.items as mode (mode.title)}
          <li class="mode-card">
            <span class="mode-badge">{mode.badge}</span>
            <h3>{mode.title}</h3>
            <p>{mode.detail}</p>
          </li>
        {/each}
      </ul>
    </section>

    <section class="guides-section" aria-labelledby="guides-title">
      <h2 id="guides-title">{copy.guidesSection.heading}</h2>
      <p class="section-intro">{copy.guidesSection.subtitle}</p>
      <div class="guides-grid">
        {#each copy.guidesSection.cards as card (card.slug)}
          <a
            href={getLocalizedPath({ kind: 'seo', slug: card.slug }, i18nState.locale)}
            class="guide-card"
          >
            <span class="guide-badge">{card.badge}</span>
            <h3>{card.title}</h3>
            <p>{card.summary}</p>
            <span class="guide-cta">{card.cta}</span>
          </a>
        {/each}
      </div>
    </section>

    <section class="faq-section" aria-labelledby="faq-title">
      <h2 id="faq-title">{copy.faq.heading}</h2>
      <div class="faq-list">
        {#each copy.faq.items as item (item.q)}
          <details class="faq-item">
            <summary>{item.q}</summary>
            <p>{item.a}</p>
          </details>
        {/each}
      </div>
    </section>

    <section id="about" class="about-section" aria-labelledby="about-title">
      <details class="google-auth-box" open>
        <summary id="about-title" class="oauth-summary">{copy.oauth.heading}</summary>
        <div class="oauth-body">
          <p>{copy.oauth.summary}</p>
          <ul class="auth-purposes">
            {#each copy.oauth.purposes as purpose (purpose)}
              <li>{purpose}</li>
            {/each}
          </ul>
          <p class="auth-privacy-note">
            {copy.oauth.footerBefore}
            <a href="/delete-account">{copy.oauth.deleteLink}</a>
            {copy.oauth.footerMid}
            <a href="/legal/privacy">{copy.oauth.privacyLink}</a>.
          </p>
        </div>
      </details>
    </section>
  </main>

  <footer class="landing-footer">
    <div class="social-row" aria-label={copy.footer.community}>
      {#each SOCIAL_LINKS as social (social.id)}
        {#if social.url}
          <a
            href={social.url}
            target="_blank"
            rel="noopener noreferrer"
            class="social-chip is-live"
          >
            <span>{social.label}</span>
          </a>
        {:else}
          <span class="social-chip is-soon" title={social.description}>
            {social.label} · {social.badge}
          </span>
        {/if}
      {/each}
    </div>

    <div class="footer-links">
      <a href={getLocalizedPath({ kind: 'trust', page: 'about' }, i18nState.locale)}
        >{copy.footer.about}</a
      >
      <a href={getLocalizedPath({ kind: 'trust', page: 'contact' }, i18nState.locale)}
        >{copy.footer.contact}</a
      >
      <a href="/novedades">{copy.footer.devlog}</a>
      <a href="/legal/privacy">{copy.footer.privacy}</a>
      <a href="/legal/terms">{copy.footer.terms}</a>
      <a href="/legal/cookies">{copy.footer.cookies}</a>
      <a href="/legal">{copy.footer.legalCenter}</a>
      <a href="/delete-account">{copy.footer.deleteAccount}</a>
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
    background:
      radial-gradient(circle at 22% 8%, rgba(0, 229, 255, 0.14), transparent 50%),
      radial-gradient(circle at 86% 18%, rgba(46, 204, 113, 0.08), transparent 45%), #050811;
    color: #dde2f1;
    font-family:
      'Chivo',
      system-ui,
      -apple-system,
      sans-serif;
    display: flex;
    flex-direction: column;
  }

  .pitch-grid-bg {
    position: fixed;
    inset: 0;
    background:
      linear-gradient(90deg, rgba(0, 229, 255, 0.03) 1px, transparent 1px),
      linear-gradient(rgba(0, 229, 255, 0.03) 1px, transparent 1px);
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
    padding: 0.65rem clamp(1rem, 4vw, 2.5rem);
    background: rgba(10, 16, 26, 0.96);
    border-bottom: 1px solid rgba(0, 229, 255, 0.22);
  }

  .brand {
    display: inline-flex;
    align-items: center;
    gap: 0.6rem;
    min-height: 44px;
    text-decoration: none;
    color: #ffffff;
    font-family: 'Space Grotesk', system-ui, sans-serif;
    font-weight: 700;
    font-size: 1.12rem;
    letter-spacing: 0.02em;
    flex-shrink: 0;
  }

  .brand img {
    width: 36px;
    height: 36px;
    border-radius: 8px;
    object-fit: cover;
  }

  .header-nav {
    display: flex;
    align-items: center;
    gap: 0.35rem;
    flex-wrap: wrap;
    justify-content: flex-end;
  }

  .nav-link,
  .nav-play {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    min-height: 40px;
    padding: 0 0.78rem;
    border-radius: 8px;
    text-decoration: none;
    font-family: 'Space Grotesk', system-ui, sans-serif;
    font-weight: 600;
    font-size: 0.88rem;
    transition:
      background-color 0.15s ease,
      color 0.15s ease,
      transform 0.15s ease;
  }

  .nav-link {
    color: #cbd5e1;
  }

  .nav-link:hover {
    color: #00e5ff;
    background: rgba(0, 229, 255, 0.09);
  }

  .lang-switch {
    display: inline-flex;
    align-items: center;
    gap: 2px;
    padding: 2px;
    border-radius: 8px;
    border: 1px solid rgba(148, 163, 184, 0.25);
    background: rgba(5, 8, 17, 0.9);
  }

  .lang-btn {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    min-width: 30px;
    min-height: 30px;
    padding: 0 0.42rem;
    border-radius: 6px;
    color: #94a3b8;
    text-decoration: none;
    font-family: 'JetBrains Mono', monospace;
    font-size: 0.72rem;
    font-weight: 700;
  }

  .lang-btn.is-active {
    background: rgba(0, 229, 255, 0.18);
    color: #00e5ff;
  }

  .nav-play {
    background: linear-gradient(135deg, #2ecc71, #00e5ff);
    color: #031118;
    font-weight: 700;
    padding: 0 1.15rem;
    box-shadow: 0 0 16px rgba(0, 229, 255, 0.32);
  }

  .nav-play:hover {
    transform: translateY(-1px);
  }

  .landing-main {
    position: relative;
    z-index: 1;
    flex: 1;
    width: 100%;
    max-width: 1120px;
    margin: 0 auto;
    padding: clamp(1.75rem, 5vw, 3.5rem) clamp(1rem, 4vw, 2rem) 3rem;
    box-sizing: border-box;
    display: flex;
    flex-direction: column;
    gap: clamp(2.5rem, 6vw, 4rem);
  }

  .hero {
    display: grid;
    grid-template-columns: minmax(0, 1.15fr) minmax(0, 1fr);
    align-items: center;
    gap: clamp(1.5rem, 4vw, 2.75rem);
  }

  .hero-copy {
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    gap: 1rem;
  }

  .hero-visual {
    display: flex;
    justify-content: center;
  }

  .hero-badge {
    display: inline-block;
    padding: 0.3rem 0.8rem;
    border-radius: 999px;
    border: 1px solid rgba(0, 229, 255, 0.38);
    background: rgba(0, 229, 255, 0.09);
    color: #67e8f9;
    font-family: 'JetBrains Mono', monospace;
    font-size: 0.72rem;
    letter-spacing: 0.07em;
  }

  h1 {
    margin: 0;
    font-family: 'Space Grotesk', system-ui, sans-serif;
    font-size: clamp(2.5rem, 6vw, 4.1rem);
    font-weight: 700;
    line-height: 1.04;
    color: #ffffff;
    text-shadow: 0 0 28px rgba(0, 229, 255, 0.32);
  }

  .hero-subtitle {
    margin: 0;
    max-width: 560px;
    font-size: clamp(0.98rem, 2vw, 1.12rem);
    line-height: 1.62;
    color: #b8c6de;
  }

  .hero-actions {
    display: flex;
    flex-wrap: wrap;
    gap: 0.75rem;
    margin-top: 0.35rem;
  }

  .cta-play,
  .cta-discord {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    min-height: 50px;
    padding: 0.75rem 1.55rem;
    border-radius: 10px;
    text-decoration: none;
    font-family: 'Space Grotesk', system-ui, sans-serif;
    font-weight: 700;
    font-size: 1rem;
    transition:
      transform 0.15s ease,
      box-shadow 0.15s ease,
      border-color 0.15s ease;
  }

  .cta-play {
    background: linear-gradient(135deg, #2ecc71, #00e5ff);
    color: #031118;
    box-shadow: 0 0 24px rgba(0, 229, 255, 0.42);
  }

  .cta-play:hover {
    transform: translateY(-2px);
    box-shadow: 0 0 32px rgba(46, 204, 113, 0.55);
  }

  .cta-discord {
    background: rgba(88, 101, 242, 0.18);
    border: 1px solid rgba(88, 101, 242, 0.58);
    color: #e0e7ff;
  }

  .cta-discord:hover {
    border-color: #818cf8;
    color: #ffffff;
  }

  .trust-pills {
    list-style: none;
    margin: 0.25rem 0 0;
    padding: 0;
    display: flex;
    flex-wrap: wrap;
    gap: 0.5rem;
  }

  .trust-pills li {
    padding: 0.26rem 0.65rem;
    border-radius: 6px;
    background: rgba(10, 16, 26, 0.96);
    border: 1px solid rgba(46, 204, 113, 0.38);
    color: #86efac;
    font-family: 'JetBrains Mono', monospace;
    font-size: 0.72rem;
    font-weight: 600;
  }

  h2 {
    margin: 0 0 0.45rem;
    font-family: 'Space Grotesk', system-ui, sans-serif;
    font-size: clamp(1.45rem, 3vw, 1.9rem);
    color: #ffffff;
  }

  .section-intro {
    margin: 0 0 1.25rem;
    max-width: 720px;
    font-size: 0.98rem;
    line-height: 1.6;
    color: #a9b9d2;
  }

  .features-grid,
  .modes-grid,
  .guides-grid {
    list-style: none;
    margin: 0;
    padding: 0;
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(240px, 1fr));
    gap: 0.95rem;
  }

  .mode-card {
    background: rgba(10, 16, 26, 0.96);
    border: 1px solid rgba(46, 204, 113, 0.28);
    border-radius: 12px;
    padding: 1.1rem 1.2rem;
    display: flex;
    flex-direction: column;
    gap: 0.38rem;
  }

  .mode-badge {
    align-self: flex-start;
    padding: 0.16rem 0.52rem;
    border-radius: 4px;
    background: rgba(46, 204, 113, 0.14);
    color: #2ecc71;
    font-family: 'JetBrains Mono', monospace;
    font-size: 0.68rem;
    font-weight: 700;
  }

  .mode-card h3 {
    margin: 0;
    font-family: 'Space Grotesk', system-ui, sans-serif;
    font-size: 1.02rem;
    color: #f8fafc;
  }

  .mode-card p {
    margin: 0;
    font-size: 0.88rem;
    line-height: 1.52;
    color: #a6b6cf;
  }

  .feature-item {
    background: rgba(10, 16, 26, 0.96);
    border: 1px solid rgba(148, 163, 184, 0.2);
    border-radius: 12px;
    padding: 1.1rem 1.2rem;
    display: flex;
    flex-direction: column;
    gap: 0.38rem;
  }

  .feature-item strong {
    font-family: 'Space Grotesk', system-ui, sans-serif;
    color: #f8fafc;
    font-size: 1rem;
  }

  .feature-item p {
    margin: 0;
    font-size: 0.9rem;
    line-height: 1.52;
    color: #a6b6cf;
  }

  .guide-card {
    background: rgba(10, 16, 26, 0.96);
    border: 1px solid rgba(0, 229, 255, 0.24);
    border-radius: 12px;
    padding: 1.15rem 1.2rem;
    text-decoration: none;
    color: inherit;
    display: flex;
    flex-direction: column;
    gap: 0.45rem;
    transition:
      border-color 0.15s ease,
      transform 0.15s ease;
  }

  .guide-card:hover {
    border-color: #00e5ff;
    transform: translateY(-2px);
  }

  .guide-badge {
    align-self: flex-start;
    padding: 0.18rem 0.55rem;
    border-radius: 4px;
    background: rgba(0, 229, 255, 0.12);
    color: #00e5ff;
    font-family: 'JetBrains Mono', monospace;
    font-size: 0.68rem;
    font-weight: 700;
  }

  .guide-card h3 {
    margin: 0;
    font-family: 'Space Grotesk', system-ui, sans-serif;
    font-size: 1.05rem;
    color: #ffffff;
  }

  .guide-card p {
    margin: 0;
    font-size: 0.88rem;
    line-height: 1.5;
    color: #9fb0cb;
  }

  .guide-cta {
    margin-top: auto;
    padding-top: 0.35rem;
    color: #2ecc71;
    font-family: 'Space Grotesk', system-ui, sans-serif;
    font-weight: 700;
    font-size: 0.86rem;
  }

  .faq-list {
    display: flex;
    flex-direction: column;
    gap: 0.65rem;
  }

  .faq-item {
    background: rgba(10, 16, 26, 0.96);
    border: 1px solid rgba(148, 163, 184, 0.22);
    border-radius: 10px;
    padding: 0.85rem 1.1rem;
  }

  .faq-item summary {
    cursor: pointer;
    font-family: 'Space Grotesk', system-ui, sans-serif;
    font-weight: 700;
    color: #f8fafc;
    font-size: 0.98rem;
  }

  .faq-item p {
    margin: 0.6rem 0 0;
    font-size: 0.9rem;
    line-height: 1.58;
    color: #b4c2d9;
  }

  .about-section {
    scroll-margin-top: 84px;
  }

  .google-auth-box {
    background: rgba(10, 16, 26, 0.96);
    border: 1px solid rgba(0, 229, 255, 0.28);
    border-radius: 12px;
    padding: 1rem 1.25rem;
  }

  .oauth-summary {
    cursor: pointer;
    font-family: 'Space Grotesk', system-ui, sans-serif;
    font-weight: 700;
    font-size: 1rem;
    color: #67e8f9;
  }

  .oauth-body {
    margin-top: 0.75rem;
    display: flex;
    flex-direction: column;
    gap: 0.65rem;
  }

  .google-auth-box p {
    margin: 0;
    font-size: 0.9rem;
    line-height: 1.58;
    color: #cbd5e1;
  }

  .auth-purposes {
    margin: 0;
    padding-left: 1.25rem;
    display: flex;
    flex-direction: column;
    gap: 0.3rem;
    color: #e2e8f0;
    font-size: 0.88rem;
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
    background: rgba(5, 8, 17, 0.96);
    padding: 1.3rem clamp(1rem, 4vw, 2.5rem);
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 0.65rem;
    text-align: center;
  }

  .social-row {
    display: flex;
    flex-wrap: wrap;
    justify-content: center;
    gap: 0.5rem;
  }

  .social-chip {
    display: inline-flex;
    align-items: center;
    min-height: 36px;
    padding: 0 0.85rem;
    border-radius: 999px;
    font-size: 0.8rem;
    font-weight: 700;
    text-decoration: none;
  }

  .social-chip.is-live {
    background: rgba(88, 101, 242, 0.22);
    border: 1px solid rgba(88, 101, 242, 0.55);
    color: #c7d2fe;
  }

  .social-chip.is-live:hover {
    color: #ffffff;
    border-color: #818cf8;
  }

  .social-chip.is-soon {
    background: rgba(15, 23, 42, 0.9);
    border: 1px solid rgba(148, 163, 184, 0.25);
    color: #94a3b8;
  }

  .footer-links {
    display: flex;
    flex-wrap: wrap;
    justify-content: center;
    gap: 0.4rem 1.2rem;
  }

  .footer-links a {
    display: inline-flex;
    align-items: center;
    min-height: 40px;
    color: #9fb0cb;
    text-decoration: none;
    font-size: 0.88rem;
  }

  .footer-links a:hover {
    color: #00e5ff;
    text-decoration: underline;
  }

  .footer-copy {
    margin: 0;
    font-size: 0.8rem;
    color: #7c8da6;
  }

  a:focus-visible,
  summary:focus-visible {
    outline: var(--focus-ring-width, 2px) solid var(--focus-ring-color, #00e5ff);
    outline-offset: var(--focus-ring-offset, 2px);
    box-shadow: 0 0 0 var(--focus-ring-width, 2px) var(--focus-ring-inner, #050811);
  }

  @media (max-width: 860px) {
    .hero {
      grid-template-columns: 1fr;
      text-align: center;
    }

    .hero-copy {
      align-items: center;
    }

    .hero-actions,
    .trust-pills {
      justify-content: center;
    }
  }

  @media (max-width: 640px) {
    .landing-header {
      flex-wrap: wrap;
      justify-content: center;
      padding: max(0.55rem, env(safe-area-inset-top, 0.55rem))
        max(0.85rem, env(safe-area-inset-right, 0.85rem)) 0.55rem
        max(0.85rem, env(safe-area-inset-left, 0.85rem));
    }

    .header-nav {
      width: 100%;
      justify-content: center;
    }

    .nav-link,
    .nav-play {
      padding: 0 0.6rem;
      font-size: 0.82rem;
    }
  }
</style>
