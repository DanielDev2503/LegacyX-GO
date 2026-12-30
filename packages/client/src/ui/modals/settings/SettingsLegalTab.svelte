<script lang="ts">
  import { soundFX } from '../../../audio/SoundFX.js';
  import { LEGAL_OPERATOR, getLegalHref } from '../../../legal/legalContent.js';
  import { i18nState } from '../../../i18n/locale.svelte.js';
  import { legalEs } from '../../../i18n/namespaces/legal/es.js';
  import { settingsEs } from '../../../i18n/namespaces/settings/es.js';

  const lc = $derived(i18nState.legal ?? legalEs);
  const st = $derived(i18nState.settings ?? settingsEs);
</script>

<div class="tab-pane">
  <div class="section-header-row">
    <h3 class="section-heading">{st.legalHeading}</h3>
  </div>
  <div class="settings-scroll-area">
    <div class="legal-overview-card">
      <p class="legal-overview-copy">
        {lc.ownerLabel}: <strong>{LEGAL_OPERATOR.owner}</strong> ({LEGAL_OPERATOR.country}) ·
        <strong>{LEGAL_OPERATOR.domain}</strong>
      </p>
      <div class="legal-docs-grid">
        {#each lc.documents as doc (doc.id)}
          <a
            href={getLegalHref(doc.id, i18nState.locale)}
            target="_blank"
            rel="noopener noreferrer"
            class="legal-doc-open-btn"
            onclick={() => soundFX.playUIClick()}
          >
            <div class="legal-doc-btn-top">
              <strong>{doc.title}</strong>
              <span class="legal-doc-arrow">↗</span>
            </div>
            <span class="legal-doc-summary">{doc.summary}</span>
          </a>
        {/each}
      </div>
      <p class="legal-support-note">
        {lc.contactLabel}:
        <a href="mailto:{LEGAL_OPERATOR.supportEmail}">{LEGAL_OPERATOR.supportEmail}</a>
      </p>
    </div>
  </div>
</div>
