<script lang="ts">
  import AccessibleFileTrigger from '../components/AccessibleFileTrigger.svelte';

  const {
    mode = 'auth',
    onLocalFilePicked,
    onGoToGatekeeper
  }: {
    mode?: 'auth' | 'empty';
    onLocalFilePicked?: (e: Event) => void;
    onGoToGatekeeper?: () => void;
  } = $props();
</script>

{#if mode === 'empty'}
  <div class="empty-cloud">
    <svg viewBox="0 0 24 24" width="42" height="42" fill="none" stroke="#8fa3bf" stroke-width="1.6">
      <path d="M18 10h-1.26A8 8 0 1 0 9 20h9a5 5 0 0 0 0-10z"></path>
    </svg>
    <h4>Aún no tienes grabaciones guardadas</h4>
    <p>
      Pulsa <strong>Grabar</strong> durante cualquier partido; al detenerlo se guardará automáticamente
      aquí.
    </p>
  </div>
{:else}
  <div class="auth-gate-box">
    <svg viewBox="0 0 24 24" width="46" height="46" fill="none" stroke="#fbbf24" stroke-width="1.8">
      <rect x="3" y="11" width="18" height="11" rx="2" ry="2"></rect>
      <path d="M7 11V7a5 5 0 0 1 10 0v4"></path>
    </svg>
    <h3>CUENTA REQUERIDA PARA REPETICIONES</h3>
    <p>
      Carga archivos locales <code>.lxr</code> para reproducirlos ahora mismo, o inicia sesión para guardar
      automáticamente hasta 10 grabaciones en la nube y exportarlas a video WebM con HUD.
    </p>
    <div style="display:flex;gap:10px;flex-wrap:wrap;justify-content:center;">
      <AccessibleFileTrigger class="cyber-btn" accept=".lxr,.json,.gz" onchange={onLocalFilePicked}>
        <span>CARGAR .LXR LOCAL</span>
      </AccessibleFileTrigger>
      <button type="button" class="cyber-btn accent" onclick={onGoToGatekeeper}>
        INICIAR SESIÓN / CREAR CUENTA
      </button>
    </div>
  </div>
{/if}

<style>
  .auth-gate-box,
  .empty-cloud {
    flex: 1;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    text-align: center;
    gap: 12px;
    padding: 32px;
    border: 1px dashed rgba(148, 163, 184, 0.24);
    border-radius: 14px;
    background: rgba(15, 23, 42, 0.45);
  }
  .auth-gate-box h3,
  .empty-cloud h4 {
    margin: 0;
    color: #f8fafc;
    font-size: 1.05rem;
  }
  .auth-gate-box p,
  .empty-cloud p {
    margin: 0;
    max-width: 480px;
    font-size: 0.86rem;
    color: #94a3b8;
    line-height: 1.45;
  }
  .auth-gate-box :global(.cyber-btn) {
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
  }
  .cyber-btn.accent {
    background: linear-gradient(135deg, #0ea5e9, #2563eb);
    border-color: rgba(56, 189, 248, 0.65);
    color: #fff;
  }
</style>
