<script lang="ts">
  import { onDestroy, onMount } from 'svelte';
  import { gameUI } from '../state/gameUI.svelte.js';
  import { userProfile, type UserReplayRow } from '../state/userProfile.svelte.js';
  import { matchRecorder } from '../../recorder/MatchRecorder.svelte.js';
  import { exportReplayToWebm, triggerWebmDownload } from '../../recorder/ReplayHudCompositor.js';
  import { soundFX } from '../../audio/SoundFX.js';
  import { i18nState } from '../../i18n/locale.svelte.js';
  import { lobbyEs } from '../../i18n/namespaces/lobby/es.js';
  import LobbyIcons from './LobbyIcons.svelte';
  const lb = $derived(i18nState.lobby ?? lobbyEs);
  import ReplayShareControls from './ReplayShareControls.svelte';
  import {
    formatReplayDurationShort as formatDuration,
    formatReplayRecordedDate
  } from '../../recorder/replayShareApi.js';
  const isGuest = $derived(userProfile.isGuest || !userProfile.isAuthenticated);
  const isOfficialUser = $derived(!isGuest);
  interface LocalWebmEntry {
    id: string;
    name: string;
    objectUrl: string;
    recordedAt: number;
    durationSeconds: number | null;
  }
  let localVideos = $state<LocalWebmEntry[]>([]);
  let activeVideoEntry = $state<LocalWebmEntry | null>(null);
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
  onDestroy(() => {
    for (const v of localVideos) {
      URL.revokeObjectURL(v.objectUrl);
    }
  });
  function formatRecordedDate(raw: string | number | undefined | null): string {
    return formatReplayRecordedDate(raw, i18nState.intlLocale);
  }

  let videoPlaybackError = $state<string | null>(null);

  function probeWebmDuration(objectUrl: string, entryId: string): void {
    if (typeof document === 'undefined') return;
    const probe = document.createElement('video');
    probe.preload = 'metadata';
    probe.src = objectUrl;
    const cleanup = () => {
      probe.onloadedmetadata = null;
      probe.onerror = null;
      probe.removeAttribute('src');
      probe.load();
    };
    probe.onloadedmetadata = () => {
      if (Number.isFinite(probe.duration) && probe.duration > 0) {
        localVideos = localVideos.map((item) =>
          item.id === entryId ? { ...item, durationSeconds: Math.round(probe.duration) } : item
        );
      }
      cleanup();
    };
    probe.onerror = cleanup;
  }

  function handleLocalWebmPicked(e: Event) {
    const input = e.currentTarget as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    if (!file) return;
    soundFX.playUIClick();
    actionError = null;

    const lower = file.name.toLowerCase();
    const isWebm = lower.endsWith('.webm') || file.type === 'video/webm';
    if (!isWebm) {
      actionError = 'Solo se admiten grabaciones de video en formato .webm.';
      return;
    }

    const objectUrl = URL.createObjectURL(file);
    const id = `local_webm_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    const entry: LocalWebmEntry = {
      id,
      name: file.name.replace(/\.webm$/i, '') || 'Grabación WebM',
      objectUrl,
      recordedAt: file.lastModified || Date.now(),
      durationSeconds: null
    };
    localVideos = [entry, ...localVideos];
    probeWebmDuration(objectUrl, id);
    activeVideoEntry = entry;
  }

  function openLocalWebm(entry: LocalWebmEntry) {
    soundFX.playUIClick();
    activeVideoEntry = entry;
  }

  function downloadLocalWebm(entry: LocalWebmEntry) {
    soundFX.playUIClick();
    const a = document.createElement('a');
    a.href = entry.objectUrl;
    a.download = `${entry.name.replace(/[^\w\s-]/g, '').trim() || 'legacyx_grabacion'}.webm`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  }

  function removeLocalWebm(entry: LocalWebmEntry) {
    soundFX.playUIClick();
    if (activeVideoEntry?.id === entry.id) activeVideoEntry = null;
    URL.revokeObjectURL(entry.objectUrl);
    localVideos = localVideos.filter((v) => v.id !== entry.id);
  }

  async function playCloudReplay(row: UserReplayRow) {
    if (busyId) return;
    soundFX.playUIClick();
    busyId = row.id;
    actionError = null;
    actionStatus = `Abriendo "${row.name}"...`;
    try {
      const replay = await userProfile.downloadUserReplay(row.storage_path);
      actionStatus = null;
      matchRecorder.openReplayInPlayer(replay, true, row.id);
      gameUI.openModal('REPLAY_VIEWER');
    } catch (err) {
      actionError = err instanceof Error ? err.message : 'No se pudo abrir la grabación.';
      actionStatus = null;
    } finally {
      busyId = null;
    }
  }

  async function exportCloudWebm(row: UserReplayRow, aspect: '16:9' | '9:16' = '16:9') {
    if (busyId) return;
    soundFX.playUIClick();
    busyId = row.id;
    exportProgress = 0;
    actionError = null;
    actionStatus =
      aspect === '9:16'
        ? `Preparando clip 9:16 de "${row.name}"...`
        : `Preparando descarga de "${row.name}"...`;
    try {
      const replay = await userProfile.downloadUserReplay(row.storage_path);
      const res = await exportReplayToWebm(
        replay,
        (pct) => {
          exportProgress = pct;
        },
        { aspect }
      );
      triggerWebmDownload(res);
      actionStatus = `Descarga lista: ${res.filename}`;
    } catch (err) {
      actionError = err instanceof Error ? err.message : 'No se pudo descargar el video.';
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

  function saveLocalRename(entryId: string) {
    const clean = renamingValue.trim();
    if (!clean) return;
    soundFX.playUIClick();
    localVideos = localVideos.map((v) => (v.id === entryId ? { ...v, name: clean } : v));
    renamingId = null;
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

<svelte:window
  onkeydown={(e) => {
    if (e.key === 'Escape' && activeVideoEntry) {
      activeVideoEntry = null;
      videoPlaybackError = null;
    }
  }}
/>

<section class="replays-view" aria-label="Centro de repeticiones">
  <header class="rep-header">
    <div class="rep-head-copy">
      <span class="rep-kicker">TUS PARTIDOS GRABADOS (.WEBM)</span>
      <h2 class="rep-title">REPETICIONES</h2>
    </div>

    <div class="rep-actions">
      <label
        class="rep-icon-cta"
        title="Abrir video .webm"
        aria-label="Abrir video .webm"
        data-testid="btn-upload-webm"
      >
        <input
          type="file"
          accept="video/webm,.webm"
          class="sr-only-input"
          onchange={handleLocalWebmPicked}
        />
        <LobbyIcons name="replays" size={16} active={true} />
        <span class="btn-label-sm">Abrir .webm</span>
      </label>

      {#if isOfficialUser}
        <button
          type="button"
          class="rep-icon-btn"
          title="Actualizar grabaciones en la nube"
          aria-label="Actualizar grabaciones en la nube"
          disabled={userProfile.isLoadingReplays}
          onclick={() => {
            soundFX.playUIClick();
            void userProfile.fetchUserReplays();
          }}
        >
          <LobbyIcons name="refresh" size={16} />
          <span class="cloud-count">Nube: {userProfile.userReplays.length}/10</span>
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

  {#if localVideos.length === 0 && (isGuest || (!userProfile.isLoadingReplays && userProfile.userReplays.length === 0))}
    <div class="rep-empty-card">
      <h3>{isGuest ? 'Sin videos cargados' : 'Sin grabaciones todavía'}</h3>
      <p>
        {isGuest
          ? 'Pulsa REC durante un partido para guardar en la nube con tu cuenta, o abre un archivo de video .webm desde tu dispositivo.'
          : 'Graba un partido desde el botón REC mientras juegas para verlo aquí al instante, o abre un video .webm desde tu dispositivo.'}
      </p>
      <label class="rep-icon-cta" data-testid="btn-empty-open-webm">
        <input
          type="file"
          accept="video/webm,.webm"
          class="sr-only-input"
          onchange={handleLocalWebmPicked}
        />
        <LobbyIcons name="replays" size={15} active={true} />
        <span>Abrir video .webm</span>
      </label>
    </div>
  {:else if isOfficialUser && userProfile.isLoadingReplays && localVideos.length === 0}
    <div class="rep-empty-card">Cargando grabaciones...</div>
  {:else}
    <div class="rep-list custom-scrollbar">
      {#each localVideos as entry (entry.id)}
        <article class="rep-card is-local">
          <div class="rep-main">
            {#if renamingId === entry.id}
              <div class="rep-rename-row">
                <input
                  type="text"
                  class="rep-rename-input"
                  bind:value={renamingValue}
                  maxlength="60"
                  onkeydown={(e) => {
                    if (e.key === 'Enter') saveLocalRename(entry.id);
                    if (e.key === 'Escape') renamingId = null;
                  }}
                />
                <button
                  type="button"
                  class="rep-mini-btn primary"
                  onclick={() => saveLocalRename(entry.id)}
                >
                  OK
                </button>
                <button type="button" class="rep-mini-btn" onclick={() => (renamingId = null)}>
                  ✕
                </button>
              </div>
            {:else}
              <div class="rep-name-group">
                <strong class="rep-name-text" title={entry.name}>{entry.name}</strong>
                <button
                  type="button"
                  class="rep-pencil-btn"
                  title="Renombrar grabación"
                  aria-label={`Renombrar ${entry.name}`}
                  onclick={() => {
                    soundFX.playUIClick();
                    renamingId = entry.id;
                    renamingValue = entry.name;
                  }}
                >
                  <LobbyIcons name="edit" size={14} />
                </button>
              </div>
              <span class="rep-score is-local-pill">LOCAL</span>
            {/if}
          </div>

          <div class="rep-meta">
            <span>{formatRecordedDate(entry.recordedAt)}</span>
            {#if entry.durationSeconds !== null}
              <span>· {formatDuration(entry.durationSeconds)}</span>
            {/if}
          </div>

          <div class="rep-card-actions">
            <button
              type="button"
              class="rep-icon-btn is-play"
              title="Reproducir"
              aria-label={`Reproducir ${entry.name}`}
              onclick={() => openLocalWebm(entry)}
            >
              <LobbyIcons name="play_triangle" size={16} active={true} />
            </button>
            <button
              type="button"
              class="rep-icon-btn"
              title="Descargar"
              aria-label={`Descargar ${entry.name}`}
              onclick={() => downloadLocalWebm(entry)}
            >
              <LobbyIcons name="download" size={16} />
            </button>
            <button
              type="button"
              class="rep-icon-btn is-danger"
              title="Quitar de la lista"
              aria-label={`Quitar ${entry.name}`}
              onclick={() => removeLocalWebm(entry)}
            >
              <LobbyIcons name="trash" size={16} />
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
                  <button
                    type="button"
                    class="rep-mini-btn primary"
                    onclick={() => saveRename(row)}
                  >
                    OK
                  </button>
                  <button type="button" class="rep-mini-btn" onclick={() => (renamingId = null)}>
                    ✕
                  </button>
                </div>
              {:else}
                <div class="rep-name-group">
                  <strong class="rep-name-text" title={row.name}>{row.name}</strong>
                  <button
                    type="button"
                    class="rep-pencil-btn"
                    title="Renombrar grabación"
                    aria-label={`Renombrar ${row.name}`}
                    disabled={busyId !== null}
                    onclick={() => {
                      soundFX.playUIClick();
                      renamingId = row.id;
                      renamingValue = row.name;
                      confirmDeleteId = null;
                    }}
                  >
                    <LobbyIcons name="edit" size={14} />
                  </button>
                </div>
                <span class="rep-score"
                  >{row.red_acronym} {row.red_score} - {row.blue_score} {row.blue_acronym}</span
                >
              {/if}
            </div>

            <div class="rep-meta">
              <span>Grabada: {formatRecordedDate(row.created_at)}</span>
              <span>· {formatDuration(row.duration_seconds)}</span>
            </div>

            <div class="rep-card-actions">
              <button
                type="button"
                class="rep-icon-btn is-play"
                title="Reproducir"
                aria-label={`Reproducir ${row.name}`}
                disabled={busyId !== null}
                onclick={() => playCloudReplay(row)}
              >
                <LobbyIcons name="play_triangle" size={16} active={true} />
              </button>

              <button
                type="button"
                class="rep-icon-btn"
                title="Descargar"
                aria-label={`Descargar ${row.name}`}
                disabled={busyId !== null}
                onclick={() => exportCloudWebm(row, '16:9')}
              >
                <LobbyIcons name="download" size={16} />
              </button>

              <button
                type="button"
                class="rep-mini-btn"
                title="Exportar clip vertical 9:16 para TikTok/Reels/Shorts"
                aria-label={`Exportar ${row.name} en 9:16`}
                disabled={busyId !== null}
                onclick={() => exportCloudWebm(row, '9:16')}
              >
                9:16
              </button>

              <ReplayShareControls
                replayId={row.id}
                replayName={row.name}
                isPublic={Boolean(row.is_public)}
                disabled={busyId !== null}
                onStatus={(msg) => (actionStatus = msg)}
                onError={(msg) => (actionError = msg)}
              />

              {#if confirmDeleteId === row.id}
                <button
                  type="button"
                  class="rep-mini-btn danger"
                  disabled={busyId !== null}
                  onclick={() => confirmDelete(row)}
                >
                  Confirmar
                </button>
                <button type="button" class="rep-mini-btn" onclick={() => (confirmDeleteId = null)}>
                  No
                </button>
              {:else}
                <button
                  type="button"
                  class="rep-icon-btn is-danger"
                  title="Eliminar grabación"
                  aria-label={`Eliminar ${row.name}`}
                  disabled={busyId !== null}
                  onclick={() => {
                    soundFX.playUIClick();
                    confirmDeleteId = row.id;
                    renamingId = null;
                  }}
                >
                  <LobbyIcons name="trash" size={16} />
                </button>
              {/if}
            </div>
          </article>
        {/each}
      {/if}
    </div>
  {/if}

  {#if activeVideoEntry}
    <div
      class="webm-modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label={`Reproductor de ${activeVideoEntry.name}`}
      tabindex="-1"
      onclick={(e) => {
        if (e.target === e.currentTarget) activeVideoEntry = null;
      }}
      onkeydown={(e) => {
        if (e.key === 'Escape') activeVideoEntry = null;
      }}
    >
      <div class="webm-modal-card">
        <header class="webm-modal-head">
          <div class="webm-head-copy">
            <span class="rep-kicker">REPRODUCTOR .WEBM</span>
            <h3>{activeVideoEntry.name}</h3>
          </div>
          <button
            type="button"
            class="rep-mini-btn"
            aria-label="Cerrar video"
            onclick={() => (activeVideoEntry = null)}
          >
            ✕
          </button>
        </header>
        {#if videoPlaybackError}
          <div class="rep-banner err">{videoPlaybackError}</div>
        {/if}
        <!-- svelte-ignore a11y_media_has_caption -->
        <video
          class="webm-video-el"
          src={activeVideoEntry.objectUrl}
          controls
          autoplay
          playsinline
          onerror={() => {
            videoPlaybackError = 'No se pudo reproducir este archivo .webm o está dañado.';
          }}
          onloadeddata={() => {
            videoPlaybackError = null;
          }}
        ></video>
      </div>
    </div>
  {/if}
</section>

<style>
  .replays-view {
    display: flex;
    flex-direction: column;
    gap: 10px;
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
    padding: 10px 14px;
    flex-shrink: 0;
  }

  .rep-head-copy {
    min-width: 0;
  }

  .rep-kicker {
    display: block;
    font-size: 0.64rem;
    font-weight: 800;
    color: #00e5ff;
    letter-spacing: 0.08em;
  }

  .rep-title {
    margin: 2px 0 0;
    font-size: 1.04rem;
    font-weight: 900;
    color: #f8fafc;
  }

  .rep-actions {
    display: flex;
    align-items: center;
    gap: 8px;
  }

  .rep-icon-cta,
  .rep-icon-btn {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 6px;
    height: 36px;
    padding: 0 11px;
    border-radius: 9px;
    font-size: 0.76rem;
    font-weight: 800;
    cursor: pointer;
    border: 1px solid rgba(148, 163, 184, 0.3);
    background: rgba(15, 23, 42, 0.92);
    color: #cbd5e1;
    transition:
      border-color 0.14s ease,
      background 0.14s ease,
      color 0.14s ease;
  }

  .rep-icon-cta {
    border-color: rgba(0, 229, 255, 0.55);
    background: rgba(0, 229, 255, 0.16);
    color: #e0f2fe;
  }

  .rep-icon-btn.is-play {
    border-color: rgba(16, 185, 129, 0.6);
    background: rgba(16, 185, 129, 0.18);
    color: #34d399;
    padding: 0 14px;
  }

  .rep-icon-btn.is-danger {
    border-color: rgba(239, 68, 68, 0.42);
    background: rgba(239, 68, 68, 0.12);
    color: #fca5a5;
  }

  .rep-icon-btn:hover:not(:disabled),
  .rep-icon-cta:hover {
    border-color: #38bdf8;
    color: #ffffff;
  }

  .rep-icon-btn:disabled {
    opacity: 0.45;
    cursor: not-allowed;
  }

  .cloud-count {
    font-size: 0.7rem;
    font-weight: 800;
    color: #38bdf8;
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
    flex-shrink: 0;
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
    grid-template-columns: repeat(auto-fill, minmax(260px, 1fr));
    gap: 10px;
    align-content: start;
  }

  .rep-card {
    background: rgba(10, 16, 26, 0.96);
    border: 1px solid rgba(148, 163, 184, 0.22);
    border-radius: 11px;
    padding: 11px 12px;
    display: flex;
    flex-direction: column;
    gap: 7px;
  }

  .rep-card.is-local {
    border-color: rgba(0, 229, 255, 0.42);
  }

  .rep-main {
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: 8px;
    color: #f8fafc;
    font-size: 0.84rem;
    min-width: 0;
  }

  .rep-name-group {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    min-width: 0;
    flex: 1;
  }

  .rep-name-text {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .rep-pencil-btn {
    flex-shrink: 0;
    width: 24px;
    height: 24px;
    padding: 0;
    border-radius: 6px;
    border: 1px solid rgba(148, 163, 184, 0.25);
    background: rgba(15, 23, 42, 0.85);
    color: #94a3b8;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    cursor: pointer;
  }

  .rep-pencil-btn:hover:not(:disabled) {
    border-color: #38bdf8;
    color: #38bdf8;
  }

  .rep-score {
    color: #ffd700;
    font-weight: 900;
    font-size: 0.76rem;
    flex-shrink: 0;
  }

  .rep-score.is-local-pill {
    padding: 2px 6px;
    border-radius: 6px;
    background: rgba(0, 229, 255, 0.14);
    color: #38bdf8;
    font-size: 0.65rem;
  }

  .rep-meta {
    display: flex;
    align-items: center;
    gap: 6px;
    flex-wrap: wrap;
    font-size: 0.72rem;
    color: #94a3b8;
  }

  .rep-card-actions {
    display: flex;
    align-items: center;
    gap: 6px;
    margin-top: 2px;
  }

  .rep-card-actions .rep-icon-btn {
    height: 32px;
    padding: 0 10px;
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

  .rep-mini-btn {
    padding: 5px 9px;
    border-radius: 6px;
    border: 1px solid rgba(148, 163, 184, 0.3);
    background: rgba(15, 23, 42, 0.9);
    color: #cbd5e1;
    font-size: 0.74rem;
    font-weight: 800;
    cursor: pointer;
  }

  .rep-mini-btn.primary {
    border-color: #00e5ff;
    color: #00e5ff;
  }

  .rep-mini-btn.danger {
    border-color: rgba(239, 68, 68, 0.6);
    background: rgba(239, 68, 68, 0.2);
    color: #fca5a5;
  }

  .webm-modal-backdrop {
    position: fixed;
    inset: 0;
    z-index: 1300;
    background: rgba(4, 8, 16, 0.92);
    display: flex;
    align-items: center;
    justify-content: center;
    padding: 16px;
  }

  .webm-modal-card {
    width: min(860px, 100%);
    max-height: 92dvh;
    background: #0a101a;
    border: 1px solid rgba(56, 189, 248, 0.4);
    border-radius: 14px;
    padding: 12px 14px;
    display: flex;
    flex-direction: column;
    gap: 10px;
  }

  .webm-modal-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 10px;
  }

  .webm-head-copy h3 {
    margin: 2px 0 0;
    font-size: 0.95rem;
    color: #f8fafc;
  }

  .webm-video-el {
    width: 100%;
    max-height: 76dvh;
    border-radius: 10px;
    background: #000000;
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
    }
    .rep-kicker {
      display: none;
    }
    .rep-title {
      margin: 0;
      font-size: 0.9rem;
    }
    .rep-icon-cta,
    .rep-icon-btn {
      height: 32px;
      padding: 0 9px;
      font-size: 0.72rem;
    }
    .rep-list {
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 7px;
    }
    .rep-card {
      padding: 8px 9px;
      gap: 5px;
    }
    .rep-main {
      font-size: 0.76rem;
    }
  }

  @media (max-width: 540px) {
    .rep-list {
      grid-template-columns: 1fr;
    }
  }
</style>
