<script lang="ts">
  import { LEGAL_OPERATOR, getLegalHref } from '../../legal/legalContent.js';
  import { type LegalDocId } from '../state/gameUI.svelte.js';
  import { soundFX } from '../../audio/SoundFX.js';
  import { COOKIE_PREFS_STORAGE_KEY, updateAnalyticsConsent } from '../../analytics/analytics.js';
  import { i18nState } from '../../i18n/locale.svelte.js';
  import { legalEs } from '../../i18n/namespaces/legal/es.js';
  import { getLocalizedPath, type SupportedLocale } from '../../routing/appRoutes.js';

  i18nState.registerNamespaceFallback('legal', legalEs);

  const LOCALES: readonly SupportedLocale[] = ['es', 'en', 'pt'];

  const {
    initialDoc = 'privacy',
    onSelectDoc
  }: {
    initialDoc?: LegalDocId;
    onSelectDoc?: (docId: LegalDocId) => void;
  } = $props();

  $effect(() => {
    void i18nState.locale;
    void i18nState.loadNamespace('legal');
  });

  const lc = $derived(i18nState.legal ?? legalEs);
  const docs = $derived(lc.documents);
  let activeDocId = $derived<LegalDocId>(initialDoc);
  let cookieAnalytics = $state(false);
  let cookieFunctional = $state(true);
  let savedToast = $state(false);

  if (typeof localStorage !== 'undefined') {
    try {
      const rawPrefs = localStorage.getItem(COOKIE_PREFS_STORAGE_KEY);
      if (rawPrefs) {
        const parsed = JSON.parse(rawPrefs) as { analytics?: unknown; functional?: unknown } | null;
        if (parsed && typeof parsed === 'object') {
          cookieAnalytics = parsed.analytics === true;
          if (typeof parsed.functional === 'boolean') {
            cookieFunctional = parsed.functional;
          }
        }
      }
    } catch {
      // Ignore storage parse error
    }
  }

  const activeDoc = $derived(docs.find((d) => d.id === activeDocId) ?? docs[0]!);

  function selectDoc(id: LegalDocId) {
    soundFX.playUIClick();
    activeDocId = id;
    onSelectDoc?.(id);
    if (typeof window !== 'undefined' && typeof window.history?.pushState === 'function') {
      try {
        window.history.pushState({}, '', getLegalHref(id, i18nState.locale));
        window.dispatchEvent(new Event('popstate'));
      } catch {
        // Ignore security restrictions in non-HTTP test environments
      }
    }
  }

  function switchLegalLocale(loc: SupportedLocale) {
    soundFX.playUIClick();
    i18nState.setLocale(loc);
    if (typeof window !== 'undefined' && typeof window.history?.pushState === 'function') {
      try {
        window.history.pushState({}, '', getLegalHref(activeDocId, loc));
        window.dispatchEvent(new Event('popstate'));
      } catch {
        // Ignore security restrictions
      }
    }
  }

  function handleSaveCookiePrefs() {
    soundFX.playUIClick();
    if (typeof localStorage !== 'undefined') {
      try {
        localStorage.setItem(
          COOKIE_PREFS_STORAGE_KEY,
          JSON.stringify({
            essential: true,
            functional: cookieFunctional,
            analytics: cookieAnalytics,
            savedAt: Date.now()
          })
        );
      } catch {
        // Ignore storage error
      }
    }
    updateAnalyticsConsent(cookieAnalytics);
    savedToast = true;
    setTimeout(() => {
      savedToast = false;
    }, 2400);
  }
</script>

<div class="legal-page-root" data-testid="standalone-legal-page">
  <header class="legal-topbar">
    <div class="brand-area">
      <a href={getLocalizedPath({ kind: 'landing' }, i18nState.locale)} class="legal-home-link">
        <img
          src="/icons/logo-72.webp"
          alt="Logo de LegacyX-GO"
          width="32"
          height="32"
          decoding="async"
        />
        <span>LegacyX-GO</span>
      </a>
      <div class="brand-meta">
        <strong class="brand-title">{lc.centerTitle} · {LEGAL_OPERATOR.domain}</strong>
        <span class="brand-sub">{LEGAL_OPERATOR.legalBaseUrl}</span>
      </div>
    </div>

    <div class="operator-badges">
      <span class="meta-chip"
        >{i18nState.formatTemplate(lc.ownerLabel, { owner: LEGAL_OPERATOR.owner })}</span
      >
      <span class="meta-chip"
        >{i18nState.formatTemplate(lc.contactLabel, { email: LEGAL_OPERATOR.supportEmail })}</span
      >
      <span class="meta-chip"
        >{i18nState.formatTemplate(lc.updatedLabel, { date: LEGAL_OPERATOR.lastUpdated })}</span
      >
      <span class="meta-chip" role="group" aria-label="Language">
        {#each LOCALES as loc (loc)}
          <button
            type="button"
            class="legal-lang-btn"
            class:is-active={i18nState.locale === loc}
            onclick={() => switchLegalLocale(loc)}
          >
            {loc.toUpperCase()}
          </button>
        {/each}
      </span>
      <a href="/play" class="legal-play-link">{lc.playCta}</a>
    </div>
  </header>

  <main class="legal-main-shell">
    <nav class="legal-doc-tabs" aria-label={lc.docsNavAria}>
      {#each docs as doc (doc.id)}
        <button
          type="button"
          class="doc-tab-btn"
          class:is-active={activeDocId === doc.id}
          onclick={() => selectDoc(doc.id)}
        >
          <span class="doc-tab-short">{doc.shortLabel}</span>
          <span class="doc-tab-url">{getLegalHref(doc.id, i18nState.locale)}</span>
        </button>
      {/each}
    </nav>

    <article class="legal-reader-card">
      <header class="reader-header">
        <h1>{activeDoc.title}</h1>
        <p class="reader-summary">{activeDoc.summary}</p>
      </header>

      <div class="reader-sections">
        {#each activeDoc.sections as section (section.heading)}
          <section class="legal-section">
            <h2>{section.heading}</h2>
            {#each section.paragraphs as paragraph, pIdx (pIdx)}
              <p>{paragraph}</p>
            {/each}
          </section>
        {/each}

        {#if activeDoc.id === 'cookies'}
          <section class="cookie-prefs-box">
            <h3>{lc.cookiePrefsHeading}</h3>
            <label class="pref-row is-locked">
              <span>{lc.cookieEssentialLabel}</span>
              <input type="checkbox" checked disabled />
            </label>
            <label class="pref-row">
              <span>{lc.cookieFunctionalLabel}</span>
              <input type="checkbox" bind:checked={cookieFunctional} />
            </label>
            <label class="pref-row">
              <span>{lc.cookieAnalyticsLabel}</span>
              <input type="checkbox" bind:checked={cookieAnalytics} />
            </label>
            <div class="pref-actions">
              <button type="button" class="save-prefs-btn" onclick={handleSaveCookiePrefs}>
                {savedToast ? lc.cookieSavedBtn : lc.cookieSaveBtn}
              </button>
            </div>
          </section>
        {:else if activeDoc.id === 'rights'}
          <section class="delete-cta-box">
            <div>
              <h3>{lc.rightsDeleteHeading}</h3>
              <p>{lc.rightsDeleteDesc}</p>
            </div>
            <a
              href={getLocalizedPath({ kind: 'deleteAccount' }, i18nState.locale)}
              class="delete-account-link">{lc.rightsDeleteCta}</a
            >
          </section>
        {/if}
      </div>

      <footer class="reader-footer">
        <span>{lc.officialDomainLabel}: <strong>{LEGAL_OPERATOR.appUrl}</strong></span>
        <a
          href={LEGAL_OPERATOR.discordInvite}
          target="_blank"
          rel="noopener noreferrer"
          class="discord-pill"
        >
          {lc.discordSupport}
        </a>
      </footer>
    </article>
  </main>
</div>

<style>
  .legal-page-root {
    position: fixed;
    inset: 0;
    height: 100dvh;
    width: 100%;
    background: #060b14;
    color: #e2e8f0;
    font-family: 'Plus Jakarta Sans', 'Chivo', system-ui, sans-serif;
    display: flex;
    flex-direction: column;
    overflow-y: auto;
    overflow-x: hidden;
    -webkit-overflow-scrolling: touch;
    box-sizing: border-box;
  }

  .legal-topbar {
    display: flex;
    align-items: center;
    justify-content: space-between;
    flex-wrap: wrap;
    gap: 0.75rem;
    padding: 0.85rem 1.4rem;
    background: #0b1220;
    border-bottom: 1px solid rgba(0, 229, 255, 0.25);
  }

  .brand-area {
    display: flex;
    align-items: center;
    gap: 0.9rem;
    flex-wrap: wrap;
  }

  .legal-home-link {
    display: inline-flex;
    align-items: center;
    gap: 0.5rem;
    min-height: 44px;
    padding: 0 0.65rem 0 0.35rem;
    border-radius: 8px;
    border: 1px solid rgba(0, 229, 255, 0.25);
    background: rgba(15, 23, 42, 0.85);
    color: #ffffff;
    text-decoration: none;
    font-family: 'Space Grotesk', sans-serif;
    font-weight: 700;
    font-size: 0.92rem;
  }

  .legal-home-link:hover {
    border-color: #00e5ff;
  }

  .legal-home-link img {
    border-radius: 6px;
    object-fit: cover;
  }

  .legal-play-link {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    min-height: 36px;
    padding: 0 0.95rem;
    border-radius: 8px;
    background: #00e5ff;
    color: #04101b;
    text-decoration: none;
    font-family: 'Space Grotesk', sans-serif;
    font-weight: 700;
    font-size: 0.84rem;
  }

  .legal-play-link:hover {
    filter: brightness(1.08);
  }

  .brand-meta {
    display: flex;
    flex-direction: column;
  }

  .brand-title {
    font-size: 0.95rem;
    letter-spacing: 0.04em;
    color: #ffffff;
  }

  .brand-sub {
    font-family: 'JetBrains Mono', monospace;
    font-size: 0.72rem;
    color: #38bdf8;
  }

  .operator-badges {
    display: flex;
    flex-wrap: wrap;
    gap: 0.45rem;
  }

  .meta-chip {
    font-family: 'JetBrains Mono', monospace;
    font-size: 0.7rem;
    padding: 0.22rem 0.55rem;
    border-radius: 6px;
    background: rgba(15, 23, 42, 0.9);
    border: 1px solid rgba(148, 163, 184, 0.25);
    color: #cbd5e1;
  }

  .legal-main-shell {
    flex: 1;
    width: 100%;
    max-width: 1120px;
    margin: 0 auto;
    padding: 1.25rem 1.25rem 2rem 1.25rem;
    box-sizing: border-box;
    display: grid;
    grid-template-columns: 260px 1fr;
    gap: 1.1rem;
    align-items: start;
  }

  .legal-doc-tabs {
    display: flex;
    flex-direction: column;
    gap: 0.45rem;
    position: sticky;
    top: 1rem;
  }

  .doc-tab-btn {
    text-align: left;
    display: flex;
    flex-direction: column;
    gap: 0.15rem;
    padding: 0.65rem 0.85rem;
    border-radius: 0.6rem;
    background: rgba(13, 20, 34, 0.92);
    border: 1px solid rgba(148, 163, 184, 0.2);
    color: #cbd5e1;
    cursor: pointer;
    transition: all 0.15s ease;
  }

  .doc-tab-btn:hover {
    border-color: rgba(0, 229, 255, 0.5);
    color: #ffffff;
  }

  .doc-tab-btn.is-active {
    background: rgba(0, 229, 255, 0.14);
    border-color: #00e5ff;
    color: #ffffff;
  }

  .doc-tab-short {
    font-size: 0.85rem;
    font-weight: 800;
  }

  .doc-tab-url {
    font-family: 'JetBrains Mono', monospace;
    font-size: 0.68rem;
    color: #38bdf8;
  }

  .legal-reader-card {
    background: #0c1424;
    border: 1px solid rgba(0, 229, 255, 0.3);
    border-radius: 0.85rem;
    padding: 1.4rem 1.6rem;
    box-shadow: 0 12px 32px rgba(0, 0, 0, 0.45);
  }

  .reader-header {
    border-bottom: 1px solid rgba(255, 255, 255, 0.1);
    padding-bottom: 0.9rem;
    margin-bottom: 1.15rem;
  }

  .reader-header h1 {
    margin: 0 0 0.4rem 0;
    font-size: 1.35rem;
    color: #ffffff;
  }

  .reader-summary {
    margin: 0;
    font-size: 0.88rem;
    color: #94a3b8;
    line-height: 1.45;
  }

  .reader-sections {
    display: flex;
    flex-direction: column;
    gap: 1.1rem;
  }

  .legal-section h2 {
    margin: 0 0 0.4rem 0;
    font-size: 1rem;
    color: #38bdf8;
  }

  .legal-section p {
    margin: 0 0 0.5rem 0;
    font-size: 0.86rem;
    line-height: 1.6;
    color: #dbeafe;
    white-space: pre-line;
  }

  .cookie-prefs-box {
    background: rgba(8, 13, 24, 0.92);
    border: 1px solid rgba(0, 229, 255, 0.3);
    border-radius: 0.65rem;
    padding: 1rem;
    display: flex;
    flex-direction: column;
    gap: 0.65rem;
  }

  .cookie-prefs-box h3 {
    margin: 0;
    font-size: 0.92rem;
    color: #ffffff;
  }

  .pref-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.75rem;
    font-size: 0.82rem;
    color: #cbd5e1;
  }

  .pref-row.is-locked {
    opacity: 0.72;
  }

  .save-prefs-btn {
    padding: 0.45rem 0.95rem;
    border-radius: 0.45rem;
    background: #00e5ff;
    color: #06101c;
    border: none;
    font-weight: 800;
    font-size: 0.8rem;
    cursor: pointer;
  }

  .delete-cta-box {
    background: rgba(239, 68, 68, 0.08);
    border: 1px solid rgba(239, 68, 68, 0.35);
    border-radius: 0.65rem;
    padding: 1rem;
    display: flex;
    align-items: center;
    justify-content: space-between;
    flex-wrap: wrap;
    gap: 0.85rem;
  }

  .delete-cta-box h3 {
    margin: 0 0 0.25rem 0;
    font-size: 0.94rem;
    color: #fca5a5;
  }

  .delete-cta-box p {
    margin: 0;
    font-size: 0.82rem;
    color: #cbd5e1;
  }

  .delete-account-link {
    display: inline-flex;
    align-items: center;
    min-height: 40px;
    padding: 0 0.95rem;
    border-radius: 0.45rem;
    background: #dc2626;
    border: 1px solid rgba(248, 113, 113, 0.6);
    color: #ffffff;
    text-decoration: none;
    font-weight: 700;
    font-size: 0.82rem;
  }

  .reader-footer {
    margin-top: 1.4rem;
    padding-top: 0.9rem;
    border-top: 1px solid rgba(255, 255, 255, 0.08);
    display: flex;
    align-items: center;
    justify-content: space-between;
    flex-wrap: wrap;
    gap: 0.65rem;
    font-size: 0.78rem;
    color: #94a3b8;
  }

  .discord-pill {
    padding: 0.35rem 0.75rem;
    border-radius: 999px;
    background: rgba(88, 101, 242, 0.22);
    border: 1px solid rgba(88, 101, 242, 0.5);
    color: #c7d2fe;
    text-decoration: none;
    font-weight: 700;
  }

  .legal-lang-btn {
    padding: 0.28rem 0.55rem;
    border-radius: 0.4rem;
    border: 1px solid rgba(148, 163, 184, 0.3);
    background: rgba(15, 23, 42, 0.9);
    color: #cbd5e1;
    font-size: 0.72rem;
    font-weight: 800;
    cursor: pointer;
  }

  .legal-lang-btn.is-active {
    border-color: #00e5ff;
    background: rgba(0, 229, 255, 0.16);
    color: #00e5ff;
  }

  @media (max-width: 780px) {
    .legal-main-shell {
      grid-template-columns: 1fr;
      padding: 0.85rem;
    }

    .legal-doc-tabs {
      position: static;
      flex-direction: row;
      overflow-x: auto;
      padding-bottom: 0.25rem;
    }

    .doc-tab-btn {
      flex-shrink: 0;
      padding: 0.5rem 0.75rem;
    }
  }
</style>
