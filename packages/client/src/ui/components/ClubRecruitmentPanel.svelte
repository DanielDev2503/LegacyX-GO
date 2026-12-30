<script lang="ts">
  import { clubStore, type ClubRecruitmentMode } from '../state/ClubStore.svelte.js';
  import { presenceStore } from '../state/PresenceStore.svelte.js';
  import { userProfile } from '../state/userProfile.svelte.js';
  import { soundFX } from '../../audio/SoundFX.js';
  import { buildPublicClubUrl, buildPublicInviteUrl } from '../../routing/referralContext.js';

  let inviteSearch = $state('');
  let searchResults = $state<Array<{ id: string; username: string; level: number; elo: number }>>(
    []
  );
  let searching = $state(false);
  let feedback = $state<string | null>(null);
  let copiedClubUrl = $state(false);
  let copiedCodeId = $state<string | null>(null);
  let maxUses = $state(25);
  let expiresHours = $state(168);
  let busy = $state(false);

  const club = $derived(clubStore.myClub);
  const currentMode = $derived<ClubRecruitmentMode>(club?.recruitment_mode ?? 'invite_only');
  const publicClubUrl = $derived(
    club ? buildPublicClubUrl(club.acronym, userProfile.username || null) : ''
  );

  async function copyText(text: string, which: 'club' | string) {
    soundFX.playUIClick();
    try {
      await navigator.clipboard?.writeText(text);
    } catch {
      // Ignore clipboard restriction
    }
    if (which === 'club') {
      copiedClubUrl = true;
      setTimeout(() => (copiedClubUrl = false), 2000);
    } else {
      copiedCodeId = which;
      setTimeout(() => {
        if (copiedCodeId === which) copiedCodeId = null;
      }, 2000);
    }
  }

  async function handleModeChange(mode: ClubRecruitmentMode) {
    if (mode === currentMode || busy) return;
    soundFX.playUIClick();
    busy = true;
    feedback = null;
    try {
      const res = await clubStore.updateRecruitmentMode(mode);
      feedback = res.ok ? 'Modo de reclutamiento actualizado.' : res.error || 'Error.';
    } finally {
      busy = false;
    }
  }

  async function handleSearchPlayers(e: SubmitEvent) {
    e.preventDefault();
    feedback = null;
    const clean = inviteSearch.trim();
    if (clean.length < 2) {
      searchResults = [];
      feedback = 'Escribe al menos 2 caracteres.';
      return;
    }
    searching = true;
    try {
      const memberIds = new Set(clubStore.members.map((m) => m.userId));
      const found = await presenceStore.searchPlayers(clean);
      searchResults = found
        .filter((p) => !memberIds.has(p.id))
        .map((p) => ({ id: p.id, username: p.username, level: p.level, elo: p.elo }));
      if (searchResults.length === 0) {
        feedback = `No se encontraron candidatos para "${clean}".`;
      }
    } finally {
      searching = false;
    }
  }

  async function handleInvitePlayer(targetId: string, username: string) {
    soundFX.playUIClick();
    feedback = null;
    const res = await clubStore.inviteToClub(targetId);
    feedback = res.ok ? `Invitación enviada a ${username}.` : res.error || 'No se pudo invitar.';
  }

  async function handleCreateInviteCode() {
    soundFX.playUIClick();
    busy = true;
    feedback = null;
    try {
      const res = await clubStore.createInviteCode(maxUses, expiresHours);
      feedback = res.ok ? 'Enlace de invitación creado.' : res.error || 'Error creando enlace.';
    } finally {
      busy = false;
    }
  }

  async function handleRevokeCode(codeId: string) {
    soundFX.playUIClick();
    const res = await clubStore.revokeInviteCode(codeId);
    if (!res.ok) feedback = res.error || 'No se pudo revocar.';
  }

  async function handleReviewRequest(requestId: string, approve: boolean) {
    soundFX.playUIClick();
    const res = await clubStore.reviewJoinRequest(requestId, approve);
    feedback = res.ok
      ? approve
        ? 'Jugador aceptado en el club.'
        : 'Solicitud rechazada.'
      : res.error || 'Error procesando solicitud.';
  }
</script>

{#if club}
  <div class="rec-card">
    <div class="rec-head">
      <h4>Reclutamiento y Enlaces Públicos</h4>
      <a
        class="rec-pub-link"
        href={`/club/${encodeURIComponent(club.acronym)}`}
        target="_blank"
        rel="noopener noreferrer"
      >
        Ver página pública ↗
      </a>
    </div>

    <!-- Public Club Share Link -->
    <div class="rec-block">
      <span class="rec-label">Enlace público del club</span>
      <div class="rec-copy-row">
        <code class="rec-code">{publicClubUrl.replace(/^https?:\/\//i, '')}</code>
        <button type="button" class="rec-btn" onclick={() => copyText(publicClubUrl, 'club')}>
          {copiedClubUrl ? '¡Copiado!' : 'Copiar'}
        </button>
      </div>
    </div>

    {#if clubStore.canManageClub}
      <!-- Recruitment Mode Selector -->
      <div class="rec-block">
        <span class="rec-label">Modo de ingreso</span>
        <div class="rec-modes">
          <button
            type="button"
            class="rec-mode-btn"
            class:is-active={currentMode === 'open'}
            disabled={busy}
            onclick={() => handleModeChange('open')}
          >
            Abierto
          </button>
          <button
            type="button"
            class="rec-mode-btn"
            class:is-active={currentMode === 'approval'}
            disabled={busy}
            onclick={() => handleModeChange('approval')}
          >
            Por solicitud
          </button>
          <button
            type="button"
            class="rec-mode-btn"
            class:is-active={currentMode === 'invite_only'}
            disabled={busy}
            onclick={() => handleModeChange('invite_only')}
          >
            Solo invitación
          </button>
        </div>
      </div>

      <!-- Invite by username (reuses GET /api/players/search) -->
      <div class="rec-block">
        <span class="rec-label">Invitar jugador por usuario</span>
        <form class="rec-search-form" onsubmit={handleSearchPlayers}>
          <input
            type="text"
            maxlength="15"
            placeholder="Buscar nick verificado..."
            bind:value={inviteSearch}
          />
          <button type="submit" class="rec-btn primary" disabled={searching}>
            {searching ? '...' : 'Buscar'}
          </button>
        </form>
        {#if searchResults.length > 0}
          <div class="rec-list">
            {#each searchResults as p (p.id)}
              <div class="rec-row">
                <div class="rec-row-info">
                  <strong>{p.username}</strong>
                  <span>Nvl {p.level} · {p.elo} ELO</span>
                </div>
                <button
                  type="button"
                  class="rec-btn primary"
                  onclick={() => handleInvitePlayer(p.id, p.username)}
                >
                  Invitar
                </button>
              </div>
            {/each}
          </div>
        {/if}
      </div>

      <!-- Shareable /invite/:code generator & active list -->
      <div class="rec-block">
        <span class="rec-label">Enlaces de invitación (/invite/:code)</span>
        <div class="rec-code-create">
          <label class="rec-mini-field">
            <span>Usos</span>
            <input type="number" min="1" max="500" bind:value={maxUses} />
          </label>
          <label class="rec-mini-field">
            <span>Horas</span>
            <input type="number" min="1" max="2160" bind:value={expiresHours} />
          </label>
          <button
            type="button"
            class="rec-btn primary"
            disabled={busy}
            onclick={handleCreateInviteCode}
          >
            + Generar
          </button>
        </div>

        {#if clubStore.inviteCodes.length > 0}
          <div class="rec-list">
            {#each clubStore.inviteCodes as ic (ic.id)}
              {@const inviteUrl = buildPublicInviteUrl(ic.code, userProfile.username || null)}
              <div class="rec-row">
                <div class="rec-row-info">
                  <code>{ic.code}</code>
                  <span>{ic.usesCount}/{ic.maxUses} usos</span>
                </div>
                <div class="rec-row-acts">
                  <button type="button" class="rec-btn" onclick={() => copyText(inviteUrl, ic.id)}>
                    {copiedCodeId === ic.id ? '¡Copiado!' : 'Copiar'}
                  </button>
                  <button
                    type="button"
                    class="rec-btn danger"
                    onclick={() => handleRevokeCode(ic.id)}
                  >
                    Revocar
                  </button>
                </div>
              </div>
            {/each}
          </div>
        {/if}
      </div>

      <!-- Pending Join Requests -->
      {#if clubStore.joinRequests.length > 0}
        <div class="rec-block">
          <span class="rec-label">Solicitudes pendientes ({clubStore.joinRequests.length})</span>
          <div class="rec-list">
            {#each clubStore.joinRequests as req (req.id)}
              <div class="rec-row">
                <div class="rec-row-info">
                  <strong>{req.username}</strong>
                  <span>Nvl {req.level} · {req.elo} ELO</span>
                </div>
                <div class="rec-row-acts">
                  <button
                    type="button"
                    class="rec-btn primary"
                    onclick={() => handleReviewRequest(req.id, true)}
                  >
                    Aprobar
                  </button>
                  <button
                    type="button"
                    class="rec-btn danger"
                    onclick={() => handleReviewRequest(req.id, false)}
                  >
                    Rechazar
                  </button>
                </div>
              </div>
            {/each}
          </div>
        </div>
      {/if}
    {/if}

    {#if feedback}
      <p class="rec-feedback">{feedback}</p>
    {/if}
  </div>
{/if}

<style>
  .rec-card {
    background: rgba(15, 23, 42, 0.72);
    border: 1px solid rgba(148, 163, 184, 0.16);
    border-radius: 10px;
    padding: 0.85rem;
    display: flex;
    flex-direction: column;
    gap: 0.75rem;
  }

  .rec-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.5rem;
  }

  .rec-head h4 {
    margin: 0;
    font-size: 0.82rem;
    color: #e2e8f0;
    text-transform: uppercase;
    letter-spacing: 0.05em;
  }

  .rec-pub-link {
    font-size: 0.72rem;
    color: #00e5ff;
    text-decoration: none;
    font-family: 'JetBrains Mono', monospace;
  }

  .rec-block {
    display: flex;
    flex-direction: column;
    gap: 0.4rem;
  }

  .rec-label {
    font-size: 0.7rem;
    color: #94a3b8;
    font-weight: 600;
  }

  .rec-copy-row,
  .rec-search-form,
  .rec-code-create {
    display: flex;
    align-items: center;
    gap: 0.4rem;
  }

  .rec-code {
    flex: 1;
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    background: #0a0e17;
    border: 1px solid rgba(148, 163, 184, 0.2);
    border-radius: 6px;
    padding: 0.35rem 0.55rem;
    font-size: 0.7rem;
    color: #00e5ff;
    font-family: 'JetBrains Mono', monospace;
  }

  .rec-modes {
    display: grid;
    grid-template-columns: repeat(3, 1fr);
    gap: 0.35rem;
  }

  .rec-mode-btn {
    padding: 0.38rem 0.45rem;
    border-radius: 6px;
    border: 1px solid rgba(148, 163, 184, 0.22);
    background: rgba(15, 23, 42, 0.85);
    color: #cbd5e1;
    font-size: 0.72rem;
    font-weight: 600;
    cursor: pointer;
  }

  .rec-mode-btn.is-active {
    border-color: #00e5ff;
    background: rgba(0, 229, 255, 0.14);
    color: #00e5ff;
  }

  .rec-search-form input,
  .rec-mini-field input {
    flex: 1;
    min-width: 0;
    background: #0a0e17;
    border: 1px solid rgba(148, 163, 184, 0.25);
    border-radius: 6px;
    padding: 0.38rem 0.55rem;
    color: #f8fafc;
    font-size: 0.76rem;
  }

  .rec-mini-field {
    display: flex;
    align-items: center;
    gap: 0.3rem;
    font-size: 0.7rem;
    color: #94a3b8;
  }

  .rec-mini-field input {
    width: 62px;
  }

  .rec-list {
    display: flex;
    flex-direction: column;
    gap: 0.35rem;
  }

  .rec-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.5rem;
    padding: 0.42rem 0.55rem;
    border-radius: 6px;
    background: rgba(10, 14, 23, 0.75);
    border: 1px solid rgba(148, 163, 184, 0.14);
  }

  .rec-row-info {
    display: flex;
    flex-direction: column;
    min-width: 0;
  }

  .rec-row-info strong,
  .rec-row-info code {
    font-size: 0.76rem;
    color: #f1f5f9;
  }

  .rec-row-info span {
    font-size: 0.66rem;
    color: #94a3b8;
  }

  .rec-row-acts {
    display: flex;
    gap: 0.3rem;
    flex-shrink: 0;
  }

  .rec-btn {
    padding: 0.32rem 0.58rem;
    border-radius: 6px;
    border: 1px solid rgba(148, 163, 184, 0.28);
    background: rgba(30, 41, 59, 0.9);
    color: #f1f5f9;
    font-size: 0.72rem;
    font-weight: 600;
    cursor: pointer;
    white-space: nowrap;
  }

  .rec-btn.primary {
    border-color: rgba(0, 229, 255, 0.55);
    background: rgba(0, 229, 255, 0.16);
    color: #00e5ff;
  }

  .rec-btn.danger {
    border-color: rgba(248, 113, 113, 0.45);
    background: rgba(248, 113, 113, 0.12);
    color: #fca5a5;
  }

  .rec-feedback {
    margin: 0;
    font-size: 0.72rem;
    color: #a8ffd2;
  }
</style>
