<script lang="ts">
  import type { Component } from 'svelte';
  import { onMount } from 'svelte';
  import LandingPage from './ui/screens/LandingPage.svelte';
  import { parseLegalDocFromLocation } from './legal/legalContent.js';
  import { i18nState } from './i18n/locale.svelte.js';
  import { initAnalytics, trackPageView } from './analytics/analytics.js';
  import {
    resolveAppRoute,
    resolveReplayIdFromPath,
    resolveSeoGuideFromPath,
    resolveDevlogSlugFromPath,
    resolveTrustPageFromPath,
    isEmbeddedAppRuntime,
    type AppView,
    type SeoGuideSlug,
    type SupportedLocale,
    type TrustPageKind
  } from './routing/appRoutes.js';

  let currentPath = $state<string>(typeof window !== 'undefined' ? window.location.pathname : '/');
  let appView = $state<AppView>('landing');
  const replayId = $derived(resolveReplayIdFromPath(currentPath));
  const legalDoc = $derived(parseLegalDocFromLocation('', currentPath) ?? 'privacy');
  const seoGuide = $derived(
    resolveSeoGuideFromPath(currentPath) ?? {
      slug: 'haxball' as SeoGuideSlug,
      locale: i18nState.locale
    }
  );
  const devlogSlug = $derived(resolveDevlogSlugFromPath(currentPath));
  const trustPage = $derived(
    resolveTrustPageFromPath(currentPath) ?? {
      kind: 'about' as TrustPageKind,
      locale: i18nState.locale
    }
  );

  // Cached lazy component chunks — nothing heavy is downloaded on landing/SEO routes
  let PlayShellComp = $state<Component<{ onNavigate?: (href: string) => void }> | null>(null);
  let SeoGuideComp = $state<Component<{ slug?: SeoGuideSlug; locale?: SupportedLocale }> | null>(
    null
  );
  let DevlogComp = $state<Component<{ slug?: string | null }> | null>(null);
  let TrustPageComp = $state<Component<{ kind?: TrustPageKind; locale?: SupportedLocale }> | null>(
    null
  );
  let LegalPageComp = $state<Component<{ initialDoc?: any }> | null>(null);
  let DeleteAccountComp = $state<Component | null>(null);
  let PublicReplayComp = $state<Component<{
    replayId: string;
    onNavigate?: (href: string) => void;
  }> | null>(null);
  let NotFoundComp = $state<Component<{ pathname?: string }> | null>(null);

  let playLoad: Promise<void> | null = null;
  let seoLoad: Promise<void> | null = null;
  let devlogLoad: Promise<void> | null = null;
  let trustLoad: Promise<void> | null = null;
  let legalLoad: Promise<void> | null = null;
  let deleteLoad: Promise<void> | null = null;
  let replayLoad: Promise<void> | null = null;
  let notFoundLoad: Promise<void> | null = null;

  function ensureViewLoaded(view: AppView): void {
    if (view === 'play' && !PlayShellComp && !playLoad) {
      playLoad = import('./ui/PlayShell.svelte')
        .then((m) => {
          PlayShellComp = m.default;
        })
        .catch((err) => {
          playLoad = null;
          console.error('[App] Failed to load PlayShell view:', err);
        });
    } else if (view === 'seoPage' && !SeoGuideComp && !seoLoad) {
      seoLoad = import('./ui/screens/SeoGuidePage.svelte')
        .then((m) => {
          SeoGuideComp = m.default;
        })
        .catch((err) => {
          seoLoad = null;
          console.error('[App] Failed to load SeoGuidePage view:', err);
        });
    } else if (view === 'devlog' && !DevlogComp && !devlogLoad) {
      devlogLoad = import('./ui/screens/DevlogPage.svelte')
        .then((m) => {
          DevlogComp = m.default;
        })
        .catch((err) => {
          devlogLoad = null;
          console.error('[App] Failed to load DevlogPage view:', err);
        });
    } else if (view === 'trustPage' && !TrustPageComp && !trustLoad) {
      trustLoad = import('./ui/screens/TrustPage.svelte')
        .then((m) => {
          TrustPageComp = m.default;
        })
        .catch((err) => {
          trustLoad = null;
          console.error('[App] Failed to load TrustPage view:', err);
        });
    } else if (view === 'legal' && !LegalPageComp && !legalLoad) {
      legalLoad = import('./ui/screens/LegalPage.svelte')
        .then((m) => {
          LegalPageComp = m.default;
        })
        .catch((err) => {
          legalLoad = null;
          console.error('[App] Failed to load LegalPage view:', err);
        });
    } else if (view === 'deleteAccount' && !DeleteAccountComp && !deleteLoad) {
      deleteLoad = import('./ui/screens/DeleteAccountPage.svelte')
        .then((m) => {
          DeleteAccountComp = m.default;
        })
        .catch((err) => {
          deleteLoad = null;
          console.error('[App] Failed to load DeleteAccountPage view:', err);
        });
    } else if (view === 'replay' && !PublicReplayComp && !replayLoad) {
      replayLoad = import('./ui/screens/PublicReplayPage.svelte')
        .then((m) => {
          PublicReplayComp = m.default;
        })
        .catch((err) => {
          replayLoad = null;
          console.error('[App] Failed to load PublicReplayPage view:', err);
        });
    } else if (view === 'notFound' && !NotFoundComp && !notFoundLoad) {
      notFoundLoad = import('./ui/screens/NotFoundPage.svelte')
        .then((m) => {
          NotFoundComp = m.default;
        })
        .catch((err) => {
          notFoundLoad = null;
          console.error('[App] Failed to load NotFoundPage view:', err);
        });
    }
  }

  let lastTrackedPagePath = '';

  function syncRoute(allowAutoDetectLocale = false): void {
    if (typeof window === 'undefined') return;
    const r = resolveAppRoute(
      window.location.pathname,
      window.location.search,
      window.location.hash,
      isEmbeddedAppRuntime()
    );
    if (r.redirectTo) {
      window.history.replaceState(window.history.state, '', r.redirectTo);
    }
    currentPath = window.location.pathname || '/';
    i18nState.syncFromPathname(currentPath, allowAutoDetectLocale);
    appView = r.view;
    ensureViewLoaded(r.view);
    if (currentPath !== lastTrackedPagePath) {
      lastTrackedPagePath = currentPath;
      trackPageView(currentPath, typeof document !== 'undefined' ? document.title : '');
    }
  }

  function navigateTo(href: string): void {
    if (typeof window === 'undefined') return;
    window.history.pushState(null, '', href);
    syncRoute(false);
    window.scrollTo?.(0, 0);
  }

  if (typeof window !== 'undefined') {
    syncRoute(false);
  }

  onMount(() => {
    i18nState.syncFromPathname(window.location.pathname || '/', true);
    void initAnalytics();

    const onPopState = () => syncRoute(false);
    window.addEventListener('popstate', onPopState);

    const handleSpaLinkClick = (e: MouseEvent) => {
      if (
        appView === 'play' ||
        e.defaultPrevented ||
        e.button !== 0 ||
        e.metaKey ||
        e.ctrlKey ||
        e.shiftKey ||
        e.altKey
      ) {
        return;
      }
      const anchor = (e.target as Element | null)?.closest?.('a[href]') as HTMLAnchorElement | null;
      if (!anchor) return;
      const target = anchor.getAttribute('target');
      if ((target && target !== '_self') || anchor.hasAttribute('download')) return;

      let url: URL;
      try {
        url = new URL(anchor.href, window.location.href);
      } catch {
        return;
      }
      if (url.origin !== window.location.origin) return;
      if (
        url.pathname === window.location.pathname &&
        url.search === window.location.search &&
        url.hash
      ) {
        return;
      }

      e.preventDefault();
      navigateTo(url.pathname + url.search + url.hash);
    };
    document.addEventListener('click', handleSpaLinkClick);

    return () => {
      window.removeEventListener('popstate', onPopState);
      document.removeEventListener('click', handleSpaLinkClick);
    };
  });
</script>

<div class="app-root">
  {#if appView === 'landing'}
    <LandingPage />
  {:else if appView === 'seoPage'}
    {#if SeoGuideComp}
      <SeoGuideComp slug={seoGuide.slug} locale={seoGuide.locale} />
    {:else}
      <div class="route-loader"><span>Cargando...</span></div>
    {/if}
  {:else if appView === 'devlog'}
    {#if DevlogComp}
      <DevlogComp slug={devlogSlug} />
    {:else}
      <div class="route-loader"><span>Cargando...</span></div>
    {/if}
  {:else if appView === 'trustPage'}
    {#if TrustPageComp}
      <TrustPageComp kind={trustPage.kind} locale={trustPage.locale} />
    {:else}
      <div class="route-loader"><span>Cargando...</span></div>
    {/if}
  {:else if appView === 'legal'}
    {#if LegalPageComp}
      <LegalPageComp initialDoc={legalDoc} />
    {:else}
      <div class="route-loader"><span>Cargando...</span></div>
    {/if}
  {:else if appView === 'deleteAccount'}
    {#if DeleteAccountComp}
      <DeleteAccountComp />
    {:else}
      <div class="route-loader"><span>Cargando...</span></div>
    {/if}
  {:else if appView === 'replay'}
    {#if PublicReplayComp}
      <PublicReplayComp replayId={replayId ?? ''} onNavigate={navigateTo} />
    {:else}
      <div class="route-loader is-game" aria-label="Cargando repetición">
        <img src="/icons/logo-72.webp" alt="LegacyX-GO" width="56" height="56" />
        <span class="loader-text">Cargando repetición...</span>
      </div>
    {/if}
  {:else if appView === 'notFound'}
    {#if NotFoundComp}
      <NotFoundComp pathname={currentPath} />
    {:else}
      <div class="route-loader"><span>Cargando...</span></div>
    {/if}
  {:else if PlayShellComp}
    <PlayShellComp onNavigate={navigateTo} />
  {:else}
    <div class="route-loader is-game" aria-label="Cargando LegacyX-GO">
      <img src="/icons/logo-72.webp" alt="LegacyX-GO" width="56" height="56" />
      <span class="loader-text">Iniciando cancha 60 Hz...</span>
    </div>
  {/if}
</div>

<style>
  .app-root {
    position: relative;
    width: 100vw;
    height: 100vh;
    height: 100dvh;
    margin: 0;
    padding: 0;
    background-color: #050811;
    color: #dde2f1;
    overflow: hidden;
    overscroll-behavior: none;
    user-select: none;
    -webkit-tap-highlight-color: transparent;
    font-family:
      'Space Grotesk',
      -apple-system,
      BlinkMacSystemFont,
      'Segoe UI',
      Roboto,
      sans-serif;
  }

  .route-loader {
    position: fixed;
    inset: 0;
    background: #050811;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 14px;
    color: #7dd3fc;
    font-family: 'JetBrains Mono', monospace;
    font-size: 0.85rem;
  }

  .route-loader.is-game img {
    width: 56px;
    height: 56px;
    border-radius: 12px;
  }

  .loader-text {
    letter-spacing: 0.06em;
    color: #00e5ff;
  }
</style>
