<script lang="ts">
  import { untrack } from 'svelte';
  import { resolveApiUrl } from '../../net/apiBase.js';
  import { decompressReplayGzip } from '../../recorder/replayCodec.js';
  import { matchRecorder } from '../../recorder/MatchRecorder.svelte.js';
  import ReplayViewerModal from '../modals/ReplayViewerModal.svelte';

  interface PublicReplayApiResponse {
    success?: boolean;
    error?: string;
    replay?: {
      id: string;
      name: string;
      stadiumId: string;
      durationSeconds: number;
      redScore: number;
      blueScore: number;
      redAcronym: string;
      blueAcronym: string;
      createdAt: string;
      downloadUrl: string;
      expiresInSeconds?: number;
    };
  }

  interface PublicReplayMeta {
    id: string;
    name: string;
    stadiumId: string;
    durationSeconds: number;
    redScore: number;
    blueScore: number;
    redAcronym: string;
    blueAcronym: string;
  }

  const {
    replayId,
    onNavigate
  }: {
    replayId: string;
    onNavigate?: (href: string) => void;
  } = $props();

  let status = $state<'loading' | 'ready' | 'unavailable'>('loading');
  let errorMessage = $state<string>('');
  let replayMeta = $state<PublicReplayMeta | null>(null);

  function goTo(href: string): void {
    if (onNavigate) {
      onNavigate(href);
    } else if (typeof window !== 'undefined') {
      window.location.href = href;
    }
  }

  $effect(() => {
    const targetId = String(replayId || '').trim();
    let cancelled = false;

    untrack(() => {
      status = 'loading';
      errorMessage = '';
      replayMeta = null;
    });

    if (!targetId) {
      status = 'unavailable';
      errorMessage = 'El enlace de repetición no es válido.';
      return;
    }

    (async () => {
      try {
        const metaRes = await fetch(
          resolveApiUrl(`/api/replays/public/${encodeURIComponent(targetId)}`),
          {
            method: 'GET',
            headers: { Accept: 'application/json' }
          }
        );
        const payload = (await metaRes.json().catch(() => null)) as PublicReplayApiResponse | null;
        if (cancelled) return;

        if (!metaRes.ok || !payload?.success || !payload.replay?.downloadUrl) {
          status = 'unavailable';
          errorMessage = payload?.error || 'Esta repetición es privada o ya no está disponible.';
          return;
        }

        const item = payload.replay;
        const binRes = await fetch(item.downloadUrl);
        if (cancelled) return;
        if (!binRes.ok) {
          status = 'unavailable';
          errorMessage = 'No se pudo descargar el archivo de la repetición.';
          return;
        }

        const buf = await binRes.arrayBuffer();
        if (cancelled) return;
        const parsed = await decompressReplayGzip(buf);
        if (cancelled) return;

        if (!parsed.frames || parsed.frames.length === 0) {
          status = 'unavailable';
          errorMessage = 'La repetición no contiene fotogramas reproducibles.';
          return;
        }

        replayMeta = {
          id: item.id,
          name: item.name,
          stadiumId: item.stadiumId,
          durationSeconds: item.durationSeconds,
          redScore: item.redScore,
          blueScore: item.blueScore,
          redAcronym: item.redAcronym,
          blueAcronym: item.blueAcronym
        };
        matchRecorder.openReplayInPlayer(parsed, false, item.id);
        status = 'ready';
      } catch {
        if (cancelled) return;
        status = 'unavailable';
        errorMessage = 'No se pudo cargar esta repetición. Intenta nuevamente más tarde.';
      }
    })();

    return () => {
      cancelled = true;
    };
  });
</script>

{#if status === 'ready' && replayMeta}
  <ReplayViewerModal
    publicMode={true}
    publicReplayMeta={replayMeta}
    onPlayGame={() => goTo('/play')}
  />
{:else}
  <main class="public-replay-shell" data-testid="public-replay-shell">
    <div class="public-replay-card">
      <img src="/icons/logo-72.webp" alt="LegacyX-GO" width="56" height="56" class="brand-logo" />
      {#if status === 'loading'}
        <span class="badge-kicker">REPLAY LEGACYX-GO</span>
        <h1>Cargando repetición...</h1>
        <p class="card-desc">Preparando cancha 60 Hz y marcador del partido.</p>
        <div class="loading-spinner" aria-hidden="true"></div>
      {:else}
        <span class="badge-kicker is-error">REPETICIÓN NO DISPONIBLE</span>
        <h1>No se pudo abrir esta repetición</h1>
        <p class="card-desc" data-testid="public-replay-error">
          {errorMessage || 'Esta repetición es privada o ya no existe.'}
        </p>
        <div class="cta-row">
          <button
            type="button"
            class="cta-primary"
            data-testid="btn-public-replay-play"
            onclick={() => goTo('/play')}
          >
            Jugar LegacyX-GO
          </button>
          <a href="/" class="cta-secondary">Volver al inicio</a>
        </div>
      {/if}
    </div>
  </main>
{/if}

<style>
  .public-replay-shell {
    position: fixed;
    inset: 0;
    background: radial-gradient(circle at top, #111c33 0%, #050811 72%);
    display: flex;
    align-items: center;
    justify-content: center;
    padding: 24px;
    color: #e2e8f0;
    font-family: 'Space Grotesk', system-ui, sans-serif;
  }

  .public-replay-card {
    width: min(460px, 100%);
    padding: 32px 26px;
    border-radius: 18px;
    border: 1px solid rgba(0, 229, 255, 0.28);
    background: rgba(10, 16, 30, 0.94);
    box-shadow: 0 24px 64px rgba(0, 0, 0, 0.65);
    display: flex;
    flex-direction: column;
    align-items: center;
    text-align: center;
    gap: 12px;
  }

  .brand-logo {
    border-radius: 14px;
    box-shadow: 0 0 22px rgba(0, 229, 255, 0.25);
  }

  .badge-kicker {
    font-family: 'JetBrains Mono', monospace;
    font-size: 0.72rem;
    font-weight: 700;
    letter-spacing: 0.14em;
    color: #00e5ff;
    padding: 4px 10px;
    border-radius: 999px;
    background: rgba(0, 229, 255, 0.12);
    border: 1px solid rgba(0, 229, 255, 0.28);
  }

  .badge-kicker.is-error {
    color: #fda4af;
    background: rgba(244, 63, 94, 0.14);
    border-color: rgba(244, 63, 94, 0.35);
  }

  h1 {
    margin: 2px 0 0;
    font-size: 1.38rem;
    font-weight: 700;
    color: #f8fafc;
  }

  .card-desc {
    margin: 0;
    font-family: 'Chivo', sans-serif;
    font-size: 0.94rem;
    line-height: 1.5;
    color: #94a3b8;
  }

  .loading-spinner {
    margin-top: 8px;
    width: 32px;
    height: 32px;
    border-radius: 50%;
    border: 3px solid rgba(0, 229, 255, 0.2);
    border-top-color: #00e5ff;
    animation: spin 0.8s linear infinite;
  }

  @keyframes spin {
    to {
      transform: rotate(360deg);
    }
  }

  .cta-row {
    margin-top: 10px;
    display: flex;
    flex-wrap: wrap;
    gap: 10px;
    justify-content: center;
    width: 100%;
  }

  .cta-primary {
    min-height: 44px;
    padding: 10px 20px;
    border-radius: 10px;
    border: 1px solid rgba(0, 229, 255, 0.65);
    background: linear-gradient(135deg, #00c8ff, #0284c7);
    color: #04101d;
    font-family: 'Space Grotesk', sans-serif;
    font-size: 0.92rem;
    font-weight: 700;
    cursor: pointer;
    transition:
      transform 0.12s ease,
      filter 0.15s ease;
  }

  .cta-primary:hover {
    filter: brightness(1.08);
  }

  .cta-primary:active {
    transform: scale(0.98);
  }

  .cta-secondary {
    min-height: 44px;
    padding: 10px 18px;
    border-radius: 10px;
    border: 1px solid rgba(148, 163, 184, 0.32);
    background: rgba(15, 23, 42, 0.75);
    color: #cbd5e1;
    font-size: 0.9rem;
    font-weight: 600;
    text-decoration: none;
    display: inline-flex;
    align-items: center;
    justify-content: center;
  }

  .cta-secondary:hover {
    border-color: rgba(0, 229, 255, 0.45);
    color: #f8fafc;
  }
</style>
