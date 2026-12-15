<script lang="ts">
  import { onMount } from 'svelte';
  import { gameUI } from '../state/gameUI.svelte.js';
  import { userProfile, type UserReplayRow } from '../state/userProfile.svelte.js';
  import { matchRecorder, compressReplayGzip, type LxrReplayFile } from '../../recorder/MatchRecorder.svelte.js';
  import { exportReplayToWebm, triggerWebmDownload } from '../../recorder/ReplayHudCompositor.js';
  import { soundFX } from '../../audio/SoundFX.js';

  const isGuest = $derived(userProfile.isGuest || !userProfile.isAuthenticated);
  const isOfficialUser = $derived(!isGuest);

  interface LocalReplayEntry {
    id: string;
    name: string;
    fileSizeBytes: number;
    replay: LxrReplayFile;
  }

  let localReplays = $state<LocalReplayEntry[]>([]);
  let busyId = $state<string | null>(null);
  let exportProgress = $state<number>(0);
  let renamingId = $state<string | null>(null);
  let renamingValue = $state('');
  let confirmDeleteId = $state<string | null>(null);
  let actionError = $state<string | null>(null);
  let actionStatus = $state<string | null>(null);

  onMount(() => {
    if (!isGuest) {
      void userProfile.fetchUserReplays();
    }
  });

  function formatDuration(sec: number): string {
    const safe = Math.max(0, Math.floor(sec || 0));
    const m = Math.floor(safe / 60);
    const s = safe % 60;
    return `${m}:${String(s).padStart(2, '0')}`;
  }

  async function handleLocalFilePicked(e: Event) {
    const input = e.currentTarget as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    if (!file) return;
    soundFX.playUIClick();
    actionError = null;
    try {
      const replay = await matchRecorder.loadReplayFile(file);
      const id = `local_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
      localReplays = [
        {
          id,
          name: replay.roomName || file.name.replace(/\.(lxr|json|gz)+$/gi, ''),
          fileSizeBytes: file.size || 1024,
          replay
        },
        ...localReplays
      ];
      matchRecorder.openReplayInPlayer(replay, true);
      gameUI.openModal('REPLAY_VIEWER');
    } catch (err) {
      actionError = err instanceof Error ? err.message : 'Archivo .lxr inválido o dañado.';
    }
  }

  function playLocalReplay(entry: LocalReplayEntry) {
    soundFX.playUIClick();
    matchRecorder.openReplayInPlayer(entry.replay, true);
    gameUI.openModal('REPLAY_VIEWER');
  }

  async function playCloudReplay(row: UserReplayRow) {
    if (busyId) return;
    soundFX.playUIClick();
    busyId = row.id;
    actionError = null;
    actionStatus = `Cargando "${row.name}"...`;
    try {
      const replay = await userProfile.downloadUserReplay(row.storage_path);
      actionStatus = null;
      matchRecorder.openReplayInPlayer(replay, true);
      gameUI.openModal('REPLAY_VIEWER');
    } catch (err) {
      actionError = err instanceof Error ? err.message : 'No se pudo descargar la repetición.';
      actionStatus = null;
    } finally {
      busyId = null;
    }
  }

  async function downloadCloudLxr(row: UserReplayRow) {
    if (busyId) return;
    soundFX.playUIClick();
    busyId = row.id;
    actionError = null;
    try {
      const replay = await userProfile.downloadUserReplay(row.storage_path);
      const bytes = await compressReplayGzip(replay);
      const blob = new Blob([bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer], {
        type: 'application/octet-stream'
      });
      const safeName = (row.name || 'legacyx_replay').replace(/[^\w\s-]/g, '').trim() || 'legacyx_replay';
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${safeName}.lxr`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    } catch (err) {
      actionError = err instanceof Error ? err.message : 'No se pudo descargar el archivo .lxr.';
    } finally {
      busyId = null;
    }
  }

  async function exportCloudWebm(row: UserReplayRow) {
    if (busyId) return;
    soundFX.playUIClick();
    busyId = row.id;
    exportProgress = 0;
    actionError = null;
    actionStatus = `Exportando "${row.name}" a WebM...`;
    try {
      const replay = await userProfile.downloadUserReplay(row.storage_path);
      const res = await exportReplayToWebm(replay, (pct) => {
        exportProgress = pct;
      });
      triggerWebmDownload(res);
      actionStatus = `Video listo: ${res.filename}`;
    } catch (err) {
      actionError = err instanceof Error ? err.message : 'Error exportando video WebM.';
      actionStatus = null;
    } finally {
      busyId = null;
      exportProgress = 0;
    }
  }

  async function exportLocalWebm(entry: LocalReplayEntry) {
    if (busyId) return;
    soundFX.playUIClick();
    busyId = entry.id;
    exportProgress = 0;
    actionError = null;
    actionStatus = `Exportando "${entry.name}" a WebM...`;
    try {
      const res = await exportReplayToWebm(entry.replay, (pct) => {
        exportProgress = pct;
      });
      triggerWebmDownload(res);
      actionStatus = `Video listo: ${res.filename}`;
    } catch (err) {
      actionError = err instanceof Error ? err.message : 'Error exportando video WebM.';
      actionStatus = null;
    } finally {
      busyId = null;
      exportProgress = 0;
    }
  }

  async function saveRename(row: UserReplayRow) {
    const clean = renamingValue.trim();
    if (!clean) return;
    soundFX.playUIClick();
    busyId = row.id;
    actionError = null;
    try {
      await userProfile.renameUserReplay(row.id, clean);
      renamingId = null;
    } catch (err) {
      actionError = err instanceof Error ? err.message : 'No se pudo renombrar.';
    } finally {
      busyId = null;
    }
  }

  async function confirmDelete(row: UserReplayRow) {
    soundFX.playUIClick();
    busyId = row.id;
    actionError = null;
    try {
      await userProfile.deleteUserReplay(row.id, row.storage_path);
      confirmDeleteId = null;
    } catch (err) {
      actionError = err instanceof Error ? err.message : 'No se pudo eliminar.';
    } finally {
      busyId = null;
    }
  }
</script>

<section class="replays-view" aria-label="Centro de repeticiones">
  <header class="rep-header">
    <div>
      <span class="rep-kicker">REPRODUCTOR DIRECTO .LXR Y EXPORTACIÓN WEBM</span>
      <h2 class="rep-title">VISOR DE REPETICIONES</h2>
    </div>
    <div class="rep-actions">
      <label class="rep-btn primary rep-file-label">
        <input type="file" accept=".lxr,.json,.gz" class="sr-only-input" onchange={handleLocalFilePicked} />
        <span>+ Cargar .lxr local</span>
      </label>
      {#if isOfficialUser}
        <button
          type="button"
          class="rep-btn secondary"
          disabled={userProfile.isLoadingReplays}
          onclick={() => {
            soundFX.playUIClick();
            void userProfile.fetchUserReplays();
          }}
        >
          Actualizar nube ({userProfile.userReplays.length}/10)
        </button>
      {/if}
    </div>
  </header>

  {#if actionError}
    <div class="rep-banner err">{actionError}</div>
  {/if}
  {#if actionStatus}
    <div class="rep-banner info">
      <span>{actionStatus}</span>
      {#if busyId && exportProgress > 0}
        <span class="rep-pct">{exportProgress}%</span>
      {/if}
    </div>
  {/if}

  {#if localReplays.length === 0 && (isGuest || (!userProfile.isLoadingReplays && userProfile.userReplays.length === 0))}
    <div class="rep-empty-card">
      <h3>{isGuest ? 'Repeticiones locales .LXR' : 'Sin repeticiones en la nube todavía'}</h3>
      <p>
        {isGuest
          ? 'Carga cualquier archivo .lxr desde tu dispositivo arriba para reproducirlo o exportarlo a .webm. Las cuentas oficiales guardan hasta 10 partidas en la nube.'
          : 'Graba un encuentro mientras juegas para que aparezca aquí automáticamente, o carga un archivo .lxr local arriba.'}
      </p>
    </div>
  {:else if isOfficialUser && userProfile.isLoadingReplays && localReplays.length === 0}
    <div class="rep-empty-card">Cargando repeticiones en la nube...</div>
  {:else}
    <div class="rep-list custom-scrollbar">
      {#each localReplays as entry (entry.id)}
        <article class="rep-card is-local">
          <div class="rep-main">
            <strong>{entry.name}</strong>
            <span class="rep-score">
              LOCAL · {entry.replay.redScore} - {entry.replay.blueScore}
            </span>
          </div>
          <div class="rep-meta">
            <span>Estadio: {entry.replay.stadiumId}</span>
            <span>Duración: {formatDuration(entry.replay.durationSeconds)}</span>
            <span>{Math.max(1, Math.round(entry.fileSizeBytes / 1024))} KB</span>
          </div>
          <div class="rep-card-actions">
            <button type="button" class="rep-btn primary" onclick={() => playLocalReplay(entry)}>
              ▶ Reproducir
            </button>
            <button
              type="button"
              class="rep-btn secondary"
              disabled={busyId !== null}
              onclick={() => exportLocalWebm(entry)}
            >
              Exportar .webm
            </button>
          </div>
        </article>
      {/each}

      {#if isOfficialUser}
        {#each userProfile.userReplays as row (row.id)}
          <article class="rep-card">
            <div class="rep-main">
              {#if renamingId === row.id}
                <div class="rep-rename-row">
                  <input
                    type="text"
                    class="rep-rename-input"
                    bind:value={renamingValue}
                    maxlength="60"
                    onkeydown={(e) => {
                      if (e.key === 'Enter') void saveRename(row);
                      if (e.key === 'Escape') renamingId = null;
                    }}
                  />
                  <button type="button" class="rep-btn primary" onclick={() => saveRename(row)}>OK</button>
                  <button type="button" class="rep-btn secondary" onclick={() => (renamingId = null)}>✕</button>
                </div>
              {:else}
                <strong>{row.name}</strong>
                <span class="rep-score">{row.red_acronym} {row.red_score} - {row.blue_score} {row.blue_acronym}</span>
              {/if}
            </div>
            <div class="rep-meta">
              <span>Estadio: {row.stadium_id}</span>
              <span>Duración: {formatDuration(row.duration_seconds)}</span>
              <span>{Math.max(1, Math.round(row.file_size_bytes / 1024))} KB</span>
            </div>
            <div class="rep-card-actions">
              <button
                type="button"
                class="rep-btn primary"
                disabled={busyId !== null}
                onclick={() => playCloudReplay(row)}
              >
                ▶ Reproducir
              </button>
              <button
                type="button"
                class="rep-btn secondary"
                disabled={busyId !== null}
                onclick={() => {
                  renamingId = row.id;
                  renamingValue = row.name;
                  confirmDeleteId = null;
                }}
              >
                Renombrar
              </button>
              <button
                type="button"
                class="rep-btn secondary"
                disabled={busyId !== null}
                onclick={() => downloadCloudLxr(row)}
              >
                .LXR
              </button>
              <button
                type="button"
                class="rep-btn secondary"
                disabled={busyId !== null}
                onclick={() => exportCloudWebm(row)}
              >
                .WebM
              </button>
              {#if confirmDeleteId === row.id}
                <button
                  type="button"
                  class="rep-btn danger"
                  disabled={busyId !== null}
                  onclick={() => confirmDelete(row)}
                >
                  Confirmar
                </button>
                <button
                  type="button"
                  class="rep-btn secondary"
                  onclick={() => (confirmDeleteId = null)}
                >
                  No
                </button>
              {:else}
                <button
                  type="button"
                  class="rep-btn danger"
                  disabled={busyId !== null}
                  onclick={() => {
                    confirmDeleteId = row.id;
                    renamingId = null;
                  }}
                >
                  Eliminar
                </button>
              {/if}
            </div>
          </article>
        {/each}
      {/if}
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

  .rep-btn.danger {
    border: 1px solid rgba(239, 68, 68, 0.45);
    background: rgba(239, 68, 68, 0.14);
    color: #fca5a5;
  }

  .rep-file-label {
    display: inline-flex;
    align-items: center;
  }

  .sr-only-input {
    display: none;
  }

  .rep-banner {
    padding: 8px 12px;
    border-radius: 8px;
    font-size: 0.78rem;
    font-weight: 700;
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 10px;
  }

  .rep-banner.err {
    background: rgba(127, 29, 29, 0.45);
    border: 1px solid rgba(248, 113, 113, 0.45);
    color: #fecaca;
  }

  .rep-banner.info {
    background: rgba(8, 51, 68, 0.55);
    border: 1px solid rgba(0, 229, 255, 0.4);
    color: #cffafe;
  }

  .rep-pct {
    font-family: 'JetBrains Mono', monospace;
    color: #00e5ff;
  }

  .rep-card-actions {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
    margin-top: 2px;
  }

  .rep-card.is-local {
    border-color: rgba(0, 229, 255, 0.42);
  }

  .rep-rename-row {
    display: flex;
    align-items: center;
    gap: 6px;
    width: 100%;
  }

  .rep-rename-input {
    flex: 1;
    min-width: 0;
    padding: 5px 8px;
    border-radius: 6px;
    border: 1px solid rgba(0, 229, 255, 0.45);
    background: #060b14;
    color: #f8fafc;
    font-size: 0.8rem;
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
