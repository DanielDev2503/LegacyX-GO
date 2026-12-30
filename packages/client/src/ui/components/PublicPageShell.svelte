<script lang="ts">
  import type { Snippet } from 'svelte';
  import { getLiveSocialLinks } from '../config/socialLinks.js';
  import { userProfile } from '../state/userProfile.svelte.js';

  interface Props {
    breadcrumbSection: string;
    breadcrumbCurrent: string;
    children: Snippet;
  }

  const { breadcrumbSection, breadcrumbCurrent, children }: Props = $props();
  const liveLinks = $derived(getLiveSocialLinks());
  const isLoggedIn = $derived(Boolean(userProfile.isAuthenticated && !userProfile.isGuest));
</script>

<div class="pub-page">
  <header class="pub-nav">
    <div class="pub-nav-inner">
      <div class="pub-nav-left">
        <a class="pub-brand" href="/">
          <span class="pub-brand-icon" aria-hidden="true">⚽</span>
          <span>LegacyX-GO</span>
        </a>
        <span class="pub-sep" aria-hidden="true">/</span>
        <nav aria-label="Breadcrumb" class="pub-crumb">
          <a href="/play" class="pub-crumb-link">{breadcrumbSection}</a>
          <span class="pub-sep" aria-hidden="true">/</span>
          <span class="pub-crumb-current">{breadcrumbCurrent}</span>
        </nav>
      </div>

      <div class="pub-nav-actions">
        {#if isLoggedIn}
          <a class="pub-btn-outline" href={`/u/${encodeURIComponent(userProfile.username)}`}>
            {userProfile.username}
          </a>
        {:else}
          <a class="pub-btn-outline" href="/play">Iniciar sesión</a>
        {/if}
        <a class="pub-btn-primary" href="/play">
          <span aria-hidden="true">▶</span>
          <span>Jugar ahora</span>
        </a>
      </div>
    </div>
  </header>

  <main class="pub-main">
    {@render children()}
  </main>

  <footer class="pub-footer">
    <div class="pub-footer-inner">
      <span>LegacyX-GO · Fútbol 2D competitivo a 60 Hz</span>
      <div class="pub-footer-links">
        {#each liveLinks as link (link.id)}
          {#if link.url}
            <a href={link.url} target="_blank" rel="noopener noreferrer">{link.label}</a>
          {/if}
        {/each}
        <a href="/legal">Legal</a>
      </div>
    </div>
  </footer>
</div>

<style>
  .pub-page {
    height: 100%;
    width: 100%;
    overflow-y: auto;
    overflow-x: hidden;
    background: #0f131d;
    color: #dfe2f0;
    display: flex;
    flex-direction: column;
    font-family: 'Inter', 'Space Grotesk', system-ui, sans-serif;
    user-select: text;
    box-sizing: border-box;
  }

  .pub-nav {
    position: sticky;
    top: 0;
    z-index: 30;
    width: 100%;
    background: #171c25;
    border-bottom: 1px solid #3b494c;
  }

  .pub-nav-inner {
    max-width: 1200px;
    margin: 0 auto;
    padding: 0.9rem 1.5rem;
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 1rem;
    flex-wrap: wrap;
  }

  .pub-nav-left {
    display: flex;
    align-items: center;
    gap: 0.75rem;
    min-width: 0;
    flex-wrap: wrap;
  }

  .pub-brand {
    display: inline-flex;
    align-items: center;
    gap: 0.45rem;
    text-decoration: none;
    color: #c3f5ff;
    font-family: 'Space Grotesk', system-ui, sans-serif;
    font-size: 1.35rem;
    font-weight: 700;
    letter-spacing: -0.015em;
  }

  .pub-brand-icon {
    color: #00e5ff;
    font-size: 1.2rem;
  }

  .pub-sep {
    color: #3b494c;
    user-select: none;
  }

  .pub-crumb {
    display: inline-flex;
    align-items: center;
    gap: 0.5rem;
    font-family: 'JetBrains Mono', monospace;
    font-size: 0.78rem;
    color: #bac9cc;
    min-width: 0;
  }

  .pub-crumb-link {
    color: #bac9cc;
    text-decoration: none;
  }

  .pub-crumb-link:hover {
    color: #dfe2f0;
  }

  .pub-crumb-current {
    color: #dfe2f0;
    font-weight: 600;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .pub-nav-actions {
    display: flex;
    align-items: center;
    gap: 0.75rem;
    flex-shrink: 0;
  }

  .pub-btn-outline {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    padding: 0.52rem 1rem;
    border-radius: 6px;
    border: 1px solid #00e5ff;
    color: #00e5ff;
    text-decoration: none;
    font-family: 'JetBrains Mono', monospace;
    font-size: 0.82rem;
    font-weight: 600;
    transition: background 0.15s ease;
  }

  .pub-btn-outline:hover {
    background: #262a34;
  }

  .pub-btn-primary {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 0.4rem;
    padding: 0.55rem 1.15rem;
    border-radius: 6px;
    background: #00e5ff;
    color: #00363d;
    text-decoration: none;
    font-family: 'JetBrains Mono', monospace;
    font-size: 0.82rem;
    font-weight: 700;
    transition: box-shadow 0.15s ease;
  }

  .pub-btn-primary:hover {
    box-shadow: 0 0 16px rgba(0, 229, 255, 0.28);
  }

  .pub-main {
    flex: 1;
    width: 100%;
    max-width: 1200px;
    margin: 0 auto;
    padding: 1.75rem 1.5rem 2.5rem;
    box-sizing: border-box;
    display: flex;
    flex-direction: column;
    gap: 1.5rem;
  }

  .pub-footer {
    border-top: 1px solid #262a34;
    background: #0a0e17;
    padding: 1.1rem 1.5rem;
  }

  .pub-footer-inner {
    max-width: 1200px;
    margin: 0 auto;
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 1rem;
    flex-wrap: wrap;
    font-size: 0.78rem;
    color: #849396;
  }

  .pub-footer-links {
    display: flex;
    align-items: center;
    gap: 1rem;
    flex-wrap: wrap;
  }

  .pub-footer-links a {
    color: #bac9cc;
    text-decoration: none;
  }

  .pub-footer-links a:hover {
    color: #00e5ff;
  }

  @media (max-width: 640px) {
    .pub-nav-inner {
      padding: 0.75rem 1rem;
    }
    .pub-main {
      padding: 1.15rem 1rem 2rem;
    }
  }
</style>
