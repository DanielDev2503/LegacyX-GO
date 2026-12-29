<script lang="ts">
  import { adManager } from '../../../ads/AdManager.svelte.js';

  let secondsLeft = $state(0);

  $effect(() => {
    const overlay = adManager.testOverlay;
    if (!overlay) {
      secondsLeft = 0;
      return;
    }
    secondsLeft = overlay.durationSec;
    const timer = window.setInterval(() => {
      if (secondsLeft <= 1) {
        secondsLeft = 0;
        clearInterval(timer);
      } else {
        secondsLeft -= 1;
      }
    }, 1000);
    return () => clearInterval(timer);
  });
</script>

{#if adManager.testOverlay}
  {@const ov = adManager.testOverlay}
  <div class="test-ad-backdrop" role="dialog" aria-modal="true" aria-label="Anuncio de prueba">
    <div class="test-ad-card">
      <div class="test-ad-badge">MODO PRUEBA · ANUNCIO SIMULADO</div>
      <h3>
        {ov.kind === 'rewarded'
          ? `Recompensa: +${ov.rewardAmount} Créditos Legacy`
          : 'Pausa publicitaria entre partidas'}
      </h3>
      <p class="test-ad-sub">
        {#if ov.kind === 'rewarded'}
          En producción aquí se mostrará un video de Google AdSense H5 / AdMob antes de acreditar
          monedas.
        {:else}
          Nunca mostramos anuncios dentro de un partido activo.
        {/if}
      </p>

      <div class="test-ad-timer">
        {#if secondsLeft > 0}
          <span>{secondsLeft}s restantes</span>
        {:else}
          <span class="is-ready">¡Completado!</span>
        {/if}
      </div>

      <div class="test-ad-actions">
        {#if ov.kind === 'rewarded'}
          <button
            type="button"
            class="btn-cancel"
            onclick={() => adManager.resolveTestOverlay(false)}
          >
            Cancelar sin recompensa
          </button>
          <button
            type="button"
            class="btn-claim"
            disabled={secondsLeft > 0}
            onclick={() => adManager.resolveTestOverlay(true)}
          >
            {secondsLeft > 0 ? `Espera ${secondsLeft}s` : `Reclamar +${ov.rewardAmount} ◈`}
          </button>
        {:else}
          <button
            type="button"
            class="btn-claim"
            disabled={secondsLeft > 0}
            onclick={() => adManager.resolveTestOverlay(true)}
          >
            {secondsLeft > 0 ? `Continuar en ${secondsLeft}s` : 'Volver al Lobby'}
          </button>
        {/if}
      </div>
    </div>
  </div>
{/if}

<style>
  .test-ad-backdrop {
    position: fixed;
    inset: 0;
    z-index: 9800;
    background: rgba(5, 8, 17, 0.96);
    display: flex;
    align-items: center;
    justify-content: center;
    padding: 1rem;
    pointer-events: auto;
  }

  .test-ad-card {
    width: min(440px, 94vw);
    border-radius: 14px;
    background: rgba(10, 16, 26, 0.96);
    border: 1px solid rgba(0, 229, 255, 0.45);
    box-shadow:
      0 20px 50px rgba(0, 0, 0, 0.7),
      0 0 28px rgba(0, 229, 255, 0.16);
    padding: 1.5rem;
    text-align: center;
    display: flex;
    flex-direction: column;
    gap: 0.9rem;
    color: #f8fafc;
  }

  .test-ad-badge {
    align-self: center;
    padding: 0.24rem 0.7rem;
    border-radius: 999px;
    background: rgba(0, 229, 255, 0.12);
    border: 1px solid rgba(0, 229, 255, 0.4);
    color: #00e5ff;
    font-family: 'JetBrains Mono', monospace;
    font-size: 0.68rem;
    font-weight: 700;
    letter-spacing: 0.06em;
  }

  h3 {
    margin: 0;
    font-family: 'Space Grotesk', system-ui, sans-serif;
    font-size: 1.2rem;
  }

  .test-ad-sub {
    margin: 0;
    font-size: 0.88rem;
    line-height: 1.5;
    color: #a9b9d2;
  }

  .test-ad-timer {
    padding: 0.85rem;
    border-radius: 10px;
    background: #050811;
    border: 1px solid rgba(148, 163, 184, 0.22);
    font-family: 'JetBrains Mono', monospace;
    font-size: 1.05rem;
    font-weight: 700;
    color: #00e5ff;
  }

  .test-ad-timer .is-ready {
    color: #2ecc71;
  }

  .test-ad-actions {
    display: flex;
    justify-content: center;
    flex-wrap: wrap;
    gap: 0.65rem;
  }

  .btn-cancel,
  .btn-claim {
    min-height: 42px;
    padding: 0 1.15rem;
    border-radius: 9px;
    font-family: 'Space Grotesk', system-ui, sans-serif;
    font-weight: 700;
    font-size: 0.88rem;
    cursor: pointer;
  }

  .btn-cancel {
    background: rgba(15, 23, 42, 0.9);
    border: 1px solid rgba(148, 163, 184, 0.35);
    color: #cbd5e1;
  }

  .btn-claim {
    background: linear-gradient(135deg, #2ecc71, #00e5ff);
    border: none;
    color: #031118;
  }

  .btn-claim:disabled {
    opacity: 0.5;
    cursor: not-allowed;
  }
</style>
