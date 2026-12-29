<script lang="ts">
  import type { Snippet } from 'svelte';
  import App from './App.svelte';

  interface Props {
    children?: Snippet;
  }

  const { children }: Props = $props();

  function handleBoundaryError(error: unknown): void {
    console.error('[AppErrorBoundary] Uncaught component render error:', error);
  }

  function reloadPage(): void {
    if (typeof window !== 'undefined' && window.location) {
      window.location.reload();
    }
  }
</script>

<svelte:boundary onerror={handleBoundaryError}>
  {#if children}
    {@render children()}
  {:else}
    <App />
  {/if}

  {#snippet failed(error, reset)}
    <div class="error-boundary-shell" role="alert" aria-live="assertive">
      <div class="error-boundary-card">
        <span class="error-boundary-badge">LEGACYX-GO</span>
        <h1 class="error-boundary-title">Ocurrió un error inesperado</h1>
        <p class="error-boundary-copy">
          La interfaz encontró un problema al renderizar. Puedes recargar la página o intentar
          recuperar la sesión.
        </p>
        {#if error instanceof Error && error.message}
          <pre class="error-boundary-detail">{error.message}</pre>
        {/if}
        <div class="error-boundary-actions">
          <button type="button" class="error-boundary-btn primary" onclick={reloadPage}>
            Recargar página
          </button>
          <button type="button" class="error-boundary-btn secondary" onclick={reset}>
            Reintentar
          </button>
        </div>
      </div>
    </div>
  {/snippet}
</svelte:boundary>

<style>
  .error-boundary-shell {
    position: fixed;
    inset: 0;
    display: flex;
    align-items: center;
    justify-content: center;
    padding: 24px;
    background: radial-gradient(circle at top, #0f1b33 0%, #050811 70%);
    color: #e2e8f0;
    font-family:
      'Space Grotesk',
      -apple-system,
      BlinkMacSystemFont,
      'Segoe UI',
      Roboto,
      sans-serif;
  }

  .error-boundary-card {
    width: 100%;
    max-width: 460px;
    padding: 28px 24px;
    border-radius: 16px;
    background: rgba(11, 17, 30, 0.94);
    border: 1px solid rgba(0, 229, 255, 0.32);
    box-shadow: 0 20px 50px rgba(0, 0, 0, 0.55);
    display: flex;
    flex-direction: column;
    gap: 14px;
    text-align: center;
  }

  .error-boundary-badge {
    align-self: center;
    padding: 4px 10px;
    border-radius: 999px;
    background: rgba(0, 229, 255, 0.14);
    border: 1px solid rgba(0, 229, 255, 0.4);
    color: #00e5ff;
    font-family: 'JetBrains Mono', monospace;
    font-size: 0.72rem;
    font-weight: 700;
    letter-spacing: 0.08em;
  }

  .error-boundary-title {
    margin: 0;
    font-size: 1.35rem;
    font-weight: 700;
    color: #ffffff;
  }

  .error-boundary-copy {
    margin: 0;
    font-size: 0.92rem;
    line-height: 1.5;
    color: #cbd5e1;
  }

  .error-boundary-detail {
    margin: 0;
    padding: 10px 12px;
    border-radius: 10px;
    background: rgba(15, 23, 42, 0.9);
    border: 1px solid rgba(248, 113, 113, 0.35);
    color: #fca5a5;
    font-family: 'JetBrains Mono', monospace;
    font-size: 0.76rem;
    text-align: left;
    white-space: pre-wrap;
    word-break: break-word;
    max-height: 120px;
    overflow: auto;
  }

  .error-boundary-actions {
    display: flex;
    gap: 10px;
    justify-content: center;
    margin-top: 6px;
  }

  .error-boundary-btn {
    padding: 10px 18px;
    border-radius: 10px;
    font-size: 0.9rem;
    font-weight: 600;
    cursor: pointer;
    border: 1px solid transparent;
    transition:
      transform 0.12s ease,
      opacity 0.12s ease;
  }

  .error-boundary-btn:hover {
    opacity: 0.92;
  }

  .error-boundary-btn:active {
    transform: scale(0.98);
  }

  .error-boundary-btn.primary {
    background: #00e5ff;
    color: #050811;
  }

  .error-boundary-btn.secondary {
    background: transparent;
    color: #e2e8f0;
    border-color: rgba(148, 163, 184, 0.45);
  }
</style>
