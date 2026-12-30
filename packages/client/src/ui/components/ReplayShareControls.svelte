<script lang="ts">
  import { soundFX } from '../../audio/SoundFX.js';
  import { userProfile } from '../state/userProfile.svelte.js';

  const {
    replayId,
    replayName,
    isPublic = false,
    publicMode = false,
    disabled = false,
    variant = 'mini',
    onStatus,
    onError
  }: {
    replayId: string;
    replayName?: string;
    isPublic?: boolean;
    publicMode?: boolean;
    disabled?: boolean;
    variant?: 'mini' | 'icon' | 'header';
    onStatus?: (msg: string | null) => void;
    onError?: (msg: string | null) => void;
  } = $props();

  let busy = $state(false);
  let copied = $state(false);

  async function handleCopyShareLink(): Promise<void> {
    if (!replayId || busy || disabled) return;
    soundFX.playUIClick();
    busy = true;
    onError?.(null);
    try {
      let shareUrl = userProfile.getReplayShareUrl(replayId);
      if (!publicMode && !isPublic) {
        const res = await userProfile.setReplayPublicSharing(replayId, true);
        if (!res.ok) {
          onError?.(res.error || 'No se pudo habilitar el enlace público.');
          return;
        }
        shareUrl = res.shareUrl || shareUrl;
      }
      await navigator.clipboard?.writeText(shareUrl).catch(() => {});
      copied = true;
      onStatus?.(`Enlace público copiado: ${shareUrl}`);
      setTimeout(() => {
        copied = false;
      }, 2500);
    } catch (err) {
      onError?.(err instanceof Error ? err.message : 'No se pudo copiar el enlace.');
    } finally {
      busy = false;
    }
  }

  async function handleTogglePrivacy(): Promise<void> {
    if (!replayId || busy || disabled || publicMode) return;
    soundFX.playUIClick();
    busy = true;
    onError?.(null);
    try {
      const nextPublic = !isPublic;
      const res = await userProfile.setReplayPublicSharing(replayId, nextPublic);
      if (!res.ok) {
        onError?.(res.error || 'No se pudo cambiar la privacidad.');
        return;
      }
      onStatus?.(
        nextPublic
          ? `Enlace público activado${replayName ? ` para "${replayName}"` : ''}.`
          : `${replayName ? `"${replayName}"` : 'La repetición'} ahora es privada.`
      );
    } catch (err) {
      onError?.(err instanceof Error ? err.message : 'No se pudo cambiar la privacidad.');
    } finally {
      busy = false;
    }
  }
</script>

{#if variant === 'mini'}
  <button
    type="button"
    class="rep-mini-btn"
    class:primary={copied || isPublic}
    title={isPublic
      ? 'Copiar enlace público de repetición'
      : 'Hacer pública y copiar enlace de repetición'}
    aria-label={`Copiar enlace de ${replayName || replayId}`}
    data-testid={`btn-share-replay-${replayId}`}
    disabled={disabled || busy}
    onclick={handleCopyShareLink}
  >
    {copied ? 'Copiado' : 'Copiar link'}
  </button>
  {#if isPublic && !publicMode}
    <button
      type="button"
      class="rep-mini-btn"
      title="Hacer privada (revocar enlace público)"
      aria-label={`Hacer privada ${replayName || replayId}`}
      data-testid={`btn-unshare-replay-${replayId}`}
      disabled={disabled || busy}
      onclick={handleTogglePrivacy}
    >
      Público
    </button>
  {/if}
{:else if variant === 'icon'}
  <button
    type="button"
    class="icon-action video"
    title={isPublic
      ? 'Copiar enlace público de repetición'
      : 'Hacer pública y copiar enlace de repetición'}
    aria-label={`Copiar enlace de ${replayName || replayId}`}
    data-testid={`btn-modal-share-replay-${replayId}`}
    disabled={disabled || busy}
    onclick={handleCopyShareLink}
  >
    <svg
      viewBox="0 0 24 24"
      width="14"
      height="14"
      fill="none"
      stroke="currentColor"
      stroke-width="2"
      stroke-linecap="round"
      stroke-linejoin="round"
    >
      <path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"></path>
      <path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"></path>
    </svg>
  </button>
{:else}
  <button
    type="button"
    class="cyber-btn"
    disabled={disabled || busy}
    title="Copiar enlace público de repetición"
    data-testid="btn-player-copy-replay-link"
    onclick={handleCopyShareLink}
  >
    <span>{copied ? 'Enlace copiado' : 'Copiar link'}</span>
  </button>
{/if}

<style>
  .cyber-btn {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    padding: 8px 13px;
    border-radius: 9px;
    border: 1px solid rgba(148, 163, 184, 0.3);
    background: rgba(30, 41, 59, 0.85);
    color: #e2e8f0;
    font-size: 0.78rem;
    font-weight: 700;
    letter-spacing: 0.03em;
    cursor: pointer;
    transition: all 0.16s ease;
  }
  .cyber-btn:hover:not(:disabled) {
    border-color: rgba(56, 189, 248, 0.65);
    color: #ffffff;
    background: rgba(51, 65, 85, 0.92);
  }
  .cyber-btn:disabled {
    opacity: 0.5;
    cursor: not-allowed;
  }

  .rep-mini-btn {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 4px;
    padding: 5px 10px;
    border-radius: 7px;
    border: 1px solid rgba(148, 163, 184, 0.28);
    background: rgba(30, 41, 59, 0.82);
    color: #cbd5e1;
    font-size: 0.74rem;
    font-weight: 700;
    cursor: pointer;
    transition: all 0.15s ease;
  }
  .rep-mini-btn:hover:not(:disabled) {
    border-color: rgba(56, 189, 248, 0.6);
    color: #f8fafc;
  }
  .rep-mini-btn.primary {
    border-color: rgba(56, 189, 248, 0.55);
    background: rgba(14, 165, 233, 0.2);
    color: #7dd3fc;
  }
  .rep-mini-btn:disabled {
    opacity: 0.5;
    cursor: not-allowed;
  }

  .icon-action {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 30px;
    height: 30px;
    border-radius: 7px;
    border: 1px solid rgba(148, 163, 184, 0.24);
    background: rgba(30, 41, 59, 0.75);
    color: #cbd5e1;
    cursor: pointer;
    transition: all 0.15s ease;
  }
  .icon-action.video:hover:not(:disabled) {
    border-color: rgba(56, 189, 248, 0.65);
    color: #38bdf8;
    background: rgba(14, 165, 233, 0.16);
  }
  .icon-action:disabled {
    opacity: 0.5;
    cursor: not-allowed;
  }
</style>
