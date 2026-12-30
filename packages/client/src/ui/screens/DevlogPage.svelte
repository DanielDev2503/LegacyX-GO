<script lang="ts">
  import { onMount } from 'svelte';
  import { getDevlogPost, getDevlogPosts } from '../../content/editorialContent.js';
  import { LEGAL_OPERATOR, getLegalHref } from '../../legal/legalContent.js';
  import { SOCIAL_LINKS } from '../config/socialLinks.js';
  import { resolveAnalyticsPlatform, trackEvent } from '../../analytics/analytics.js';
  import { i18nState, interpolate } from '../../i18n/locale.svelte.js';
  import { legalEs } from '../../i18n/namespaces/legal/es.js';
  import { getLocalizedPath } from '../../routing/appRoutes.js';

  i18nState.registerNamespaceFallback('legal', legalEs);
  $effect(() => {
    void i18nState.locale;
    void i18nState.loadNamespace('legal');
  });

  const { slug = null }: { slug?: string | null } = $props();
  const lc = $derived(i18nState.legal ?? legalEs);

  const posts = getDevlogPosts();
  const activePost = $derived(slug ? getDevlogPost(slug) : undefined);

  onMount(() => {});

  function trackDevlogPlay(): void {
    trackEvent('play_click', {
      source: slug ? `devlog_${slug}` : 'devlog_hub',
      platform: resolveAnalyticsPlatform()
    });
  }
</script>

<div class="devlog-root" data-testid="devlog-page">
  <header class="devlog-header">
    <a href={getLocalizedPath({ kind: 'landing' }, i18nState.locale)} class="brand">
      <img
        src="/icons/logo-72.webp"
        alt="Logo de LegacyX-GO"
        width="32"
        height="32"
        decoding="async"
      />
      <span>LegacyX-GO</span>
    </a>
    <nav class="devlog-nav" aria-label={lc.devlogNavDevlog}>
      <a href={getLocalizedPath({ kind: 'landing' }, i18nState.locale)}>{lc.devlogNavHome}</a>
      <a href={getLocalizedPath({ kind: 'seo', slug: 'haxball' }, i18nState.locale)}
        >{lc.devlogNavGuides}</a
      >
      <a href={getLocalizedPath({ kind: 'devlog' }, i18nState.locale)} class:is-active={!activePost}
        >{lc.devlogNavDevlog}</a
      >
      <a href={getLocalizedPath({ kind: 'trust', page: 'about' }, i18nState.locale)}
        >{lc.devlogNavAbout}</a
      >
      <a href={getLocalizedPath({ kind: 'trust', page: 'contact' }, i18nState.locale)}
        >{lc.devlogNavContact}</a
      >
      <a href="/play" class="nav-cta" onclick={trackDevlogPlay}>{lc.devlogNavPlay}</a>
    </nav>
  </header>

  <main class="devlog-main">
    {#if activePost}
      <nav class="breadcrumb" aria-label="Breadcrumb">
        <a href={getLocalizedPath({ kind: 'landing' }, i18nState.locale)}>{lc.devlogNavHome}</a>
        <span>/</span>
        <a href={getLocalizedPath({ kind: 'devlog' }, i18nState.locale)}>{lc.devlogNavDevlog}</a>
        <span>/</span>
        <span>{activePost.category}</span>
      </nav>

      <article class="post-article">
        <span class="badge">{activePost.category}</span>
        <h1>{activePost.title}</h1>
        <div class="post-meta">
          <time datetime={activePost.date}>{activePost.date}</time>
          <span>·</span>
          <span>{activePost.author}</span>
          <span>·</span>
          <span>{interpolate(lc.devlogMinRead, { minutes: activePost.readingMinutes })}</span>
        </div>
        <p class="post-lead">{activePost.summary}</p>

        <blockquote class="post-callout">{activePost.callout}</blockquote>

        {#each activePost.sections as section (section.heading)}
          <section class="post-section">
            <h2>{section.heading}</h2>
            {#each section.paragraphs as paragraph, idx (idx)}
              <p>{paragraph}</p>
            {/each}
          </section>
        {/each}

        <div class="tags-row">
          {#each activePost.tags as tag (tag)}
            <span class="tag-pill">{tag}</span>
          {/each}
        </div>

        <div class="cta-banner">
          <div>
            <strong>{lc.devlogCtaTitle}</strong>
            <p>{lc.devlogCtaDesc}</p>
          </div>
          <a href="/play" class="cta-btn" onclick={trackDevlogPlay}>{lc.devlogCtaBtn}</a>
        </div>

        <section class="more-posts">
          <h2>{lc.devlogMorePosts}</h2>
          <div class="post-grid">
            {#each posts.filter((p) => p.slug !== activePost.slug) as other (other.slug)}
              <a
                href={getLocalizedPath({ kind: 'devlog', slug: other.slug }, i18nState.locale)}
                class="post-card"
              >
                <span class="card-meta">{other.date} · {other.category}</span>
                <h3>{other.title}</h3>
                <p>{other.summary}</p>
              </a>
            {/each}
          </div>
        </section>
      </article>
    {:else}
      <span class="badge">{lc.devlogBadge}</span>
      <h1>{lc.devlogHubTitle}</h1>
      <p class="post-lead">{lc.devlogHubLead}</p>

      <div class="post-grid">
        {#each posts as post (post.slug)}
          <a
            href={getLocalizedPath({ kind: 'devlog', slug: post.slug }, i18nState.locale)}
            class="post-card"
          >
            <span class="card-meta">{post.date} · {post.category} · {post.readingMinutes} min</span>
            <h2>{post.title}</h2>
            <p>{post.summary}</p>
            <span class="read-more">{lc.devlogReadMore}</span>
          </a>
        {/each}
      </div>

      <section class="guides-strip">
        <h2>{lc.devlogRecommendedGuides}</h2>
        <div class="strip-links">
          <a href={getLocalizedPath({ kind: 'seo', slug: 'haxball' }, i18nState.locale)}
            >LegacyX-GO vs HaxBall</a
          >
          <a href={getLocalizedPath({ kind: 'seo', slug: 'magnus' }, i18nState.locale)}>Magnus</a>
          <a href={getLocalizedPath({ kind: 'seo', slug: 'tactics' }, i18nState.locale)}>3v3</a>
          <a href={getLocalizedPath({ kind: 'seo', slug: 'howto' }, i18nState.locale)}
            >{lc.devlogNavGuides}</a
          >
          <a href={getLocalizedPath({ kind: 'seo', slug: 'friends' }, i18nState.locale)}
            >{lc.devlogNavPlay}</a
          >
        </div>
      </section>
    {/if}
  </main>

  <footer class="devlog-footer">
    <div class="footer-links">
      <a href={getLocalizedPath({ kind: 'trust', page: 'about' }, i18nState.locale)}
        >{lc.devlogNavAbout}</a
      >
      <a href={getLocalizedPath({ kind: 'trust', page: 'contact' }, i18nState.locale)}
        >{lc.devlogNavContact}</a
      >
      <a href={getLegalHref('privacy', i18nState.locale)}>{lc.documents[0]?.shortLabel}</a>
      <a href={getLegalHref('terms', i18nState.locale)}>{lc.documents[1]?.shortLabel}</a>
      <a href={getLegalHref('cookies', i18nState.locale)}>{lc.documents[3]?.shortLabel}</a>
      <a href={getLocalizedPath({ kind: 'deleteAccount' }, i18nState.locale)}
        >{lc.deletePageBrandTitle}</a
      >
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
  .devlog-root {
    position: fixed;
    inset: 0;
    overflow-y: auto;
    -webkit-overflow-scrolling: touch;
    touch-action: pan-y;
    user-select: text;
    background:
      radial-gradient(circle at 80% 6%, rgba(46, 204, 113, 0.09), transparent 46%), #050811;
    color: #dde2f1;
    font-family:
      'Chivo',
      system-ui,
      -apple-system,
      sans-serif;
    display: flex;
    flex-direction: column;
  }

  .devlog-header {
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

  .devlog-nav {
    display: flex;
    align-items: center;
    gap: 0.45rem;
    flex-wrap: wrap;
  }

  .devlog-nav a {
    text-decoration: none;
    color: #cbd5e1;
    font-size: 0.85rem;
    padding: 0.4rem 0.62rem;
    border-radius: 8px;
  }

  .devlog-nav a:hover,
  .devlog-nav a.is-active {
    color: #00e5ff;
    background: rgba(0, 229, 255, 0.1);
  }

  .devlog-nav a.nav-cta {
    background: #2ecc71;
    color: #050811;
    font-weight: 700;
    padding: 0.45rem 0.95rem;
  }

  .devlog-main {
    width: min(920px, 100%);
    margin: 0 auto;
    padding: clamp(1.5rem, 4vw, 2.75rem) clamp(1rem, 4vw, 2rem) 3rem;
    box-sizing: border-box;
    flex: 1;
    display: flex;
    flex-direction: column;
    gap: 1.25rem;
  }

  .breadcrumb {
    display: flex;
    gap: 0.45rem;
    font-family: 'JetBrains Mono', monospace;
    font-size: 0.76rem;
    color: #94a3b8;
  }

  .breadcrumb a {
    color: #00e5ff;
    text-decoration: none;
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
    font-size: clamp(1.7rem, 4vw, 2.55rem);
    line-height: 1.12;
    color: #ffffff;
  }

  .post-meta {
    display: flex;
    flex-wrap: wrap;
    gap: 0.5rem;
    font-family: 'JetBrains Mono', monospace;
    font-size: 0.78rem;
    color: #94a3b8;
  }

  .post-lead {
    margin: 0;
    font-size: 1.05rem;
    line-height: 1.65;
    color: #e2e8f0;
  }

  .post-callout {
    margin: 0;
    padding: 1rem 1.2rem;
    border-left: 3px solid #00e5ff;
    background: rgba(10, 16, 26, 0.96);
    border-radius: 0 12px 12px 0;
    color: #bae6fd;
    font-size: 0.95rem;
    line-height: 1.6;
  }

  .post-article {
    display: flex;
    flex-direction: column;
    gap: 1.25rem;
  }

  .post-section {
    background: rgba(10, 16, 26, 0.96);
    border: 1px solid rgba(148, 163, 184, 0.18);
    border-radius: 14px;
    padding: 1.25rem 1.4rem;
  }

  .post-section h2,
  .more-posts h2,
  .guides-strip h2 {
    margin: 0 0 0.65rem;
    font-family: 'Space Grotesk', system-ui, sans-serif;
    color: #ffffff;
  }

  .post-section p {
    margin: 0 0 0.85rem;
    line-height: 1.7;
    color: #cbd5e1;
  }

  .post-section p:last-child {
    margin-bottom: 0;
  }

  .tags-row {
    display: flex;
    flex-wrap: wrap;
    gap: 0.45rem;
  }

  .tag-pill {
    font-family: 'JetBrains Mono', monospace;
    font-size: 0.72rem;
    color: #86efac;
    border: 1px solid rgba(46, 204, 113, 0.35);
    background: rgba(46, 204, 113, 0.1);
    padding: 0.2rem 0.55rem;
    border-radius: 6px;
  }

  .post-grid {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(260px, 1fr));
    gap: 1rem;
  }

  .post-card {
    text-decoration: none;
    color: inherit;
    background: rgba(10, 16, 26, 0.96);
    border: 1px solid rgba(0, 229, 255, 0.22);
    border-radius: 14px;
    padding: 1.2rem;
    display: flex;
    flex-direction: column;
    gap: 0.55rem;
  }

  .post-card:hover {
    border-color: #00e5ff;
  }

  .card-meta {
    font-family: 'JetBrains Mono', monospace;
    font-size: 0.72rem;
    color: #00e5ff;
  }

  .post-card h2,
  .post-card h3 {
    margin: 0;
    font-family: 'Space Grotesk', system-ui, sans-serif;
    font-size: 1.12rem;
    color: #ffffff;
  }

  .post-card p {
    margin: 0;
    color: #94a3b8;
    font-size: 0.92rem;
    line-height: 1.55;
    flex: 1;
  }

  .read-more {
    color: #2ecc71;
    font-weight: 700;
    font-size: 0.88rem;
  }

  .cta-banner {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 1rem;
    padding: 1.2rem 1.4rem;
    border-radius: 14px;
    background: linear-gradient(135deg, rgba(0, 229, 255, 0.14), rgba(46, 204, 113, 0.14));
    border: 1px solid rgba(0, 229, 255, 0.4);
  }

  .cta-banner strong {
    font-family: 'Space Grotesk', system-ui, sans-serif;
    color: #ffffff;
    display: block;
  }

  .cta-banner p {
    margin: 0.2rem 0 0;
    color: #cbd5e1;
    font-size: 0.92rem;
  }

  .cta-btn {
    text-decoration: none;
    background: #2ecc71;
    color: #050811;
    font-weight: 700;
    padding: 0.75rem 1.3rem;
    border-radius: 10px;
  }

  .guides-strip {
    background: rgba(10, 16, 26, 0.96);
    border: 1px solid rgba(148, 163, 184, 0.18);
    border-radius: 14px;
    padding: 1.15rem 1.3rem;
  }

  .strip-links {
    display: flex;
    flex-wrap: wrap;
    gap: 0.6rem;
  }

  .strip-links a {
    text-decoration: none;
    color: #7dd3fc;
    border: 1px solid rgba(0, 229, 255, 0.3);
    padding: 0.42rem 0.78rem;
    border-radius: 8px;
    font-size: 0.88rem;
  }

  .devlog-footer {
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

  .devlog-footer a {
    color: #94a3b8;
    text-decoration: none;
  }

  .devlog-footer a:hover {
    color: #00e5ff;
  }

  .footer-copy {
    margin: 0;
    font-size: 0.8rem;
    color: var(--ui-text-secondary-dark, #94a3b8);
  }
</style>
