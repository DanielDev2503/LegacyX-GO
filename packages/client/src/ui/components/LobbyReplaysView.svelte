<script lang="ts">
  import { onMount } from 'svelte';
  import { gameUI } from '../state/gameUI.svelte.js';
  import { userProfile } from '../state/userProfile.svelte.js';
  import { soundFX } from '../../audio/SoundFX.js';

  const isGuest = $derived(userProfile.isGuest || !userProfile.isAuthenticated);
  const isOfficialUser = $derived(!isGuest);

  onMount(() => {
    if (!isGuest) {
      void userProfile.fetchUserReplays();
    }
  });

  function openReplayViewer() {
    soundFX.playUIClick();
    gameUI.openModal('REPLAY_VIEWER');
  }

  function formatDuration(sec: number): string {
    const safe = Math.max(0, Math.floor(sec || 0));
    const m = Math.floor(safe / 60);
    const s = safe % 60;
    return `${m}:${String(s).padStart(2, '0')}`;
  }
</script>

<section class="replays-view" aria-label="Centro de repeticiones">
  <header class="rep-header">
    <div>
      <span class="rep-kicker">FORMATOS .LXR Y EXPORTACIÓN WEBM</span>
      <h2 class="rep-title">REPETICIONES GUARDADAS</h2>
    </div>
    <div class="rep-actions">
      {#if !isGuest}
        <button
          type="button"
          class="rep-btn secondary"
          onclick={() => {
            soundFX.playUIClick();
            void userProfile.fetchUserReplays();
          }}
        >
          Actualizar nube
        </button>
      {/if}
      {#if isOfficialUser && userProfile.userReplays.length > 0}
        <button type="button" class="rep-btn primary" onclick={openReplayViewer}>
          Abrir Visor de Replays
        </button>
      {/if}
    </div>
  </header>

  {#if isGuest}
    <div class="rep-empty-card">
      <h3>Repeticiones locales .LXR</h3>
      <p>
        Puedes abrir archivos <code>.lxr</code> locales desde el Visor de Replays y exportarlos a video
        <code>.webm</code>. El almacenamiento en la nube (hasta 10 repeticiones) está reservado para cuentas
        oficiales.
      </p>
      <button type="button" class="rep-btn primary" onclick={openReplayViewer}>
        Abrir Visor y Cargar .lxr Local
      </button>
    </div>
  {:else if userProfile.isLoadingReplays}
    <div class="rep-empty-card">Cargando repeticiones en la nube...</div>
  {:else if userProfile.userReplays.length === 0}
    <div class="rep-empty-card">
      <h3>Sin repeticiones en la nube todavía</h3>
      <p>Graba un encuentro mientras juegas y súbelo desde el Visor para conservar tus mejores jugadas.</p>
      <button type="button" class="rep-btn primary" onclick={openReplayViewer}>
        Abrir Visor de Replays
      </button>
    </div>
  {:else}
    <div class="rep-list custom-scrollbar">
      {#each userProfile.userReplays as row (row.id)}
        <article class="rep-card">
          <div class="rep-main">
            <strong>{row.name}</strong>
            <span class="rep-score">{row.red_acronym} {row.red_score} - {row.blue_score} {row.blue_acronym}</span>
          </div>
          <div class="rep-meta">
            <span>Estadio: {row.stadium_id}</span>
            <span>Duración: {formatDuration(row.duration_seconds)}</span>
            <span>{Math.max(1, Math.round(row.file_size_bytes / 1024))} KB</span>
          </div>
          <button type="button" class="rep-btn primary" onclick={openReplayViewer}>
            Gestionar / Reproducir
          </button>
        </article>
      {/each}
    </div>
  {/if}
</section>

<style>
  .replays-view {
    display: flex;
    flex-direction: column;
    gap: 12px;
    height: 100%;
    min-height: 0;
  }

  .rep-header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    flex-wrap: wrap;
    background: rgba(10, 16, 26, 0.96);
    border: 1px solid rgba(56, 189, 248, 0.22);
    border-radius: 12px;
    padding: 12px 16px;
  }

  .rep-kicker {
    display: block;
    font-size: 0.66rem;
    font-weight: 800;
    color: #00e5ff;
    letter-spacing: 0.08em;
  }

  .rep-title {
    margin: 2px 0 0;
    font-size: 1.05rem;
    font-weight: 900;
    color: #f8fafc;
  }

  .rep-actions {
    display: flex;
    gap: 8px;
    flex-wrap: wrap;
  }

  .rep-btn {
    padding: 8px 13px;
    border-radius: 8px;
    font-size: 0.78rem;
    font-weight: 800;
    cursor: pointer;
  }

  .rep-btn.primary {
    border: 1px solid #00e5ff;
    background: rgba(0, 229, 255, 0.16);
    color: #e0f2fe;
  }

  .rep-btn.secondary {
    border: 1px solid rgba(148, 163, 184, 0.3);
    background: rgba(15, 23, 42, 0.85);
    color: #cbd5e1;
  }

  .rep-empty-card {
    background: rgba(10, 16, 26, 0.96);
    border: 1px solid rgba(56, 189, 248, 0.2);
    border-radius: 12px;
    padding: 20px;
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    gap: 10px;
    color: #94a3b8;
    font-size: 0.82rem;
  }

  .rep-empty-card h3 {
    margin: 0;
    color: #f8fafc;
  }

  .rep-empty-card p {
    margin: 0;
    line-height: 1.45;
  }

  .rep-list {
    flex: 1;
    min-height: 0;
    overflow-y: auto;
    touch-action: pan-y;
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(260px, 1fr));
    gap: 10px;
  }

  .rep-card {
    background: rgba(10, 16, 26, 0.96);
    border: 1px solid rgba(148, 163, 184, 0.22);
    border-radius: 11px;
    padding: 12px;
    display: flex;
    flex-direction: column;
    gap: 8px;
  }

  .rep-main {
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: 8px;
    color: #f8fafc;
    font-size: 0.84rem;
  }

  .rep-score {
    color: #ffd700;
    font-weight: 900;
    font-size: 0.78rem;
  }

  .rep-meta {
    display: flex;
    gap: 10px;
    flex-wrap: wrap;
    font-size: 0.72rem;
    color: #94a3b8;
  }

  @media (max-width: 960px) and (max-height: 540px),
    (max-width: 960px),
    (max-height: 500px) and (pointer: coarse) {
    .replays-view {
      gap: 6px;
    }
    .rep-header {
      padding: 6px 10px;
      border-radius: 10px;
      gap: 8px;
      flex-wrap: nowrap;
      flex-shrink: 0;
    }
    .rep-header > div:first-child {
      min-width: 0;
      flex: 1;
    }
    .rep-kicker {
      display: none;
    }
    .rep-title {
      margin: 0;
      font-size: 0.9rem;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }
    .rep-actions {
      flex-wrap: nowrap;
      flex-shrink: 0;
    }
    .rep-btn {
      min-height: 34px;
      padding: 5px 10px;
      font-size: 0.72rem;
      white-space: nowrap;
      touch-action: manipulation;
    }
    .rep-empty-card {
      flex: 1;
      justify-content: center;
      align-items: center;
      text-align: center;
      padding: 14px 18px;
      gap: 8px;
      border-radius: 10px;
      font-size: 0.78rem;
      color: #b6c5d8;
    }
    .rep-list {
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 7px;
    }
    .rep-card {
      padding: 9px 10px;
      gap: 5px;
    }
    .rep-main {
      font-size: 0.78rem;
    }
  }

  @media (max-width: 540px) {
    .rep-list {
      grid-template-columns: 1fr;
    }
  }
</style>
