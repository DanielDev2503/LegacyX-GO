<script lang="ts">
  import { getLiveSocialLinks } from '../config/socialLinks.js';

  const {
    clubName,
    displayShareUrl,
    copied = false,
    onCopy
  }: {
    clubName: string;
    displayShareUrl: string;
    copied?: boolean;
    onCopy: () => void;
  } = $props();

  const liveLinks = $derived(getLiveSocialLinks());
</script>

<aside class="side-col">
  <section class="side-card">
    <h2>Invitar amigos al club</h2>
    <p class="side-desc">
      Comparte este enlace directo para que tus amigos se unan a <strong>{clubName}</strong>.
    </p>
    <div class="copy-box">
      <code class="copy-url">{displayShareUrl}</code>
      <button type="button" class="copy-btn" onclick={onCopy}>
        {copied ? '¡Copiado!' : 'Copiar'}
      </button>
    </div>
  </section>

  {#if liveLinks.length > 0}
    <section class="side-card">
      <h2>Comunidad Activa</h2>
      <div class="comm-list">
        {#each liveLinks as item (item.id)}
          {#if item.url}
            <a class="comm-link" href={item.url} target="_blank" rel="noopener noreferrer">
              <div class="comm-info">
                <strong>{item.label}</strong>
                <span>{item.cta}</span>
              </div>
              <span class="comm-ext" aria-hidden="true">↗</span>
            </a>
          {/if}
        {/each}
      </div>
    </section>
  {/if}
</aside>

<style>
  .side-col {
    min-width: 0;
    display: flex;
    flex-direction: column;
    gap: 1.25rem;
  }

  .side-card {
    min-width: 0;
    background: #1b2029;
    border: 1px solid #3b494c;
    border-radius: 10px;
    padding: 1.25rem;
    display: flex;
    flex-direction: column;
    gap: 0.85rem;
  }

  .side-card h2 {
    margin: 0;
    font-family: 'Space Grotesk', system-ui, sans-serif;
    font-size: 1.08rem;
    font-weight: 600;
    color: #dfe2f0;
  }

  .side-desc {
    margin: 0;
    font-size: 0.82rem;
    color: #bac9cc;
    line-height: 1.45;
  }

  .copy-box {
    display: flex;
    align-items: center;
    gap: 0.5rem;
    background: #0a0e17;
    border: 1px solid #3b494c;
    border-radius: 6px;
    padding: 0.35rem 0.35rem 0.35rem 0.7rem;
  }

  .copy-url {
    flex: 1;
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    font-family: 'JetBrains Mono', monospace;
    font-size: 0.72rem;
    color: #00e5ff;
  }

  .copy-btn {
    padding: 0.38rem 0.75rem;
    border-radius: 4px;
    background: #262a34;
    border: 1px solid #3b494c;
    color: #dfe2f0;
    font-family: 'JetBrains Mono', monospace;
    font-size: 0.74rem;
    font-weight: 600;
    cursor: pointer;
    flex-shrink: 0;
  }

  .copy-btn:hover {
    background: #31353f;
  }

  .comm-list {
    display: flex;
    flex-direction: column;
    gap: 0.65rem;
  }

  .comm-link {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.75rem;
    padding: 0.75rem 0.9rem;
    border-radius: 8px;
    background: #171c25;
    border: 1px solid #3b494c;
    text-decoration: none;
    color: inherit;
    transition:
      border-color 0.15s ease,
      background 0.15s ease;
  }

  .comm-link:hover {
    border-color: #00e5ff;
    background: #262a34;
  }

  .comm-info {
    display: flex;
    flex-direction: column;
    gap: 0.12rem;
  }

  .comm-info strong {
    font-size: 0.86rem;
    color: #dfe2f0;
  }

  .comm-info span {
    font-family: 'JetBrains Mono', monospace;
    font-size: 0.68rem;
    color: #a8ffd2;
  }

  .comm-ext {
    color: #849396;
    font-size: 0.95rem;
  }
</style>
