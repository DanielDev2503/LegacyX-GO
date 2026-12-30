<script lang="ts">
  import { userProfile } from '../state/userProfile.svelte.js';
  import { soundFX } from '../../audio/SoundFX.js';
  import { buildPublicProfileUrl } from '../../routing/referralContext.js';

  let copied = $state(false);
  const profileUrl = $derived(
    userProfile.username ? buildPublicProfileUrl(userProfile.username) : ''
  );

  async function handleCopy() {
    if (!profileUrl) return;
    soundFX.playUIClick();
    try {
      await navigator.clipboard?.writeText(profileUrl);
    } catch {
      // Ignore clipboard restriction
    }
    copied = true;
    setTimeout(() => (copied = false), 2000);
  }
</script>

{#if profileUrl}
  <section class="share-sec" aria-label="Enlace de perfil y amigo">
    <h4>Tu Enlace de Perfil y Amigo</h4>
    <p class="share-hint">Comparte tu perfil para que tus amigos te agreguen en 1 clic.</p>
    <div class="share-row">
      <code class="share-url">{profileUrl.replace(/^https?:\/\//i, '')}</code>
      <button type="button" class="share-btn" onclick={handleCopy}>
        {copied ? '¡Copiado!' : 'Copiar'}
      </button>
    </div>
  </section>
{/if}

<style>
  .share-sec {
    display: flex;
    flex-direction: column;
    gap: 0.35rem;
    padding: 0.65rem 0.72rem;
    border-radius: 8px;
    background: rgba(10, 14, 23, 0.72);
    border: 1px solid rgba(0, 229, 255, 0.22);
  }

  .share-sec h4 {
    margin: 0;
    font-size: 0.74rem;
    color: #c3f5ff;
    text-transform: uppercase;
    letter-spacing: 0.05em;
  }

  .share-hint {
    margin: 0;
    font-size: 0.7rem;
    color: #94a3b8;
  }

  .share-row {
    display: flex;
    align-items: center;
    gap: 0.4rem;
  }

  .share-url {
    flex: 1;
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    font-family: 'JetBrains Mono', monospace;
    font-size: 0.68rem;
    color: #00e5ff;
    background: #050811;
    padding: 0.32rem 0.48rem;
    border-radius: 5px;
    border: 1px solid rgba(148, 163, 184, 0.2);
  }

  .share-btn {
    padding: 0.32rem 0.62rem;
    border-radius: 5px;
    border: 1px solid rgba(0, 229, 255, 0.5);
    background: rgba(0, 229, 255, 0.16);
    color: #00e5ff;
    font-size: 0.72rem;
    font-weight: 700;
    cursor: pointer;
    flex-shrink: 0;
  }
</style>
