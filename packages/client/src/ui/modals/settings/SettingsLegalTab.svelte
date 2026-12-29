<script lang="ts">
  import { soundFX } from '../../../audio/SoundFX.js';
  import { LEGAL_DOCUMENTS, LEGAL_OPERATOR, getLegalHref } from '../../../legal/legalContent.js';
</script>

<div class="tab-pane">
  <div class="section-header-row">
    <h3 class="section-heading">Centro Legal y Privacidad</h3>
  </div>
  <div class="settings-scroll-area">
    <div class="legal-overview-card">
      <p class="legal-overview-copy">
        Operado por <strong>{LEGAL_OPERATOR.owner}</strong> ({LEGAL_OPERATOR.country}) en
        <strong>{LEGAL_OPERATOR.domain}</strong>. Consulta nuestros documentos legales
        independientes en <code>/legal</code>:
      </p>
      <div class="legal-docs-grid">
        {#each LEGAL_DOCUMENTS as doc (doc.id)}
          <a
            href={getLegalHref(doc.id)}
            target="_blank"
            rel="noopener noreferrer"
            class="legal-doc-open-btn"
            onclick={() => soundFX.playUIClick()}
          >
            <div class="legal-doc-btn-top">
              <strong>{doc.title}</strong>
              <span class="legal-doc-arrow">Abrir ↗</span>
            </div>
            <span class="legal-doc-summary">{doc.summary}</span>
          </a>
        {/each}
      </div>
      <p class="legal-support-note">
        Soporte y ejercicio de derechos: <a href="mailto:{LEGAL_OPERATOR.supportEmail}"
          >{LEGAL_OPERATOR.supportEmail}</a
        >
      </p>
    </div>
  </div>
</div>
