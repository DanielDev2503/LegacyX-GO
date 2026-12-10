<script lang="ts">
  import { onMount } from 'svelte';
  import {
    CLUB_CREATION_COST_COINS,
    CLUB_CREATION_MIN_LEVEL,
    clubStore,
    type ClubKitSpec
  } from '../state/ClubStore.svelte.js';
  import { userProfile } from '../state/userProfile.svelte.js';
  import { soundFX } from '../../audio/SoundFX.js';
  import AvatarWithFrame from './AvatarWithFrame.svelte';

  let searchQuery = $state('');
  let showCreateModal = $state(false);
  let subTab = $state<'overview' | 'leaderboard'>('overview');

  // Create form
  let newName = $state('');
  let newAcronym = $state('');
  let newPrimary = $state('#00e5ff');
  let newSecondary = $state('#0f172a');
  let newAccent = $state('#ffd700');
  let newDescription = $state('');
  let formError = $state<string | null>(null);
  let isBusy = $state(false);

  // Announcement form
  let annTitle = $state('');
  let annContent = $state('');

  // Kit editor state
  let homePrimary = $state('#e74c3c');
  let homeSecondary = $state('#991b1b');
  let awayPrimary = $state('#00e5ff');
  let awaySecondary = $state('#0284c7');
  let identityStatus = $state<string | null>(null);

  onMount(() => {
    void clubStore.loadClubState();
  });

  $effect(() => {
    if (clubStore.myClub) {
      homePrimary = clubStore.myClub.kit_home?.primaryColor || clubStore.myClub.primary_color;
      homeSecondary = clubStore.myClub.kit_home?.secondaryColor || clubStore.myClub.secondary_color;
      awayPrimary = clubStore.myClub.kit_away?.primaryColor || clubStore.myClub.accent_color;
      awaySecondary = clubStore.myClub.kit_away?.secondaryColor || clubStore.myClub.secondary_color;
    }
  });

  async function submitCreateClub() {
    formError = null;
    isBusy = true;
    try {
      const res = await clubStore.createClub({
        name: newName,
        acronym: newAcronym,
        primaryColor: newPrimary,
        secondaryColor: newSecondary,
        accentColor: newAccent,
        description: newDescription
      });
      if (res.ok) {
        soundFX.playUIClick();
        showCreateModal = false;
        newName = '';
        newAcronym = '';
        newDescription = '';
      } else {
        formError = res.error || 'No se pudo crear el club.';
      }
    } finally {
      isBusy = false;
    }
  }

  async function saveClubKits() {
    if (!clubStore.myClub) return;
    identityStatus = null;
    const kitHome: ClubKitSpec = {
      pattern: clubStore.myClub.kit_home?.pattern || 'solid',
      primaryColor: homePrimary,
      secondaryColor: homeSecondary,
      tertiaryColor: '#ffffff',
      hasOutline: true
    };
    const kitAway: ClubKitSpec = {
      pattern: clubStore.myClub.kit_away?.pattern || 'solid',
      primaryColor: awayPrimary,
      secondaryColor: awaySecondary,
      tertiaryColor: '#ffffff',
      hasOutline: true
    };
    const res = await clubStore.updateClubIdentity({
      kitHome,
      kitAway
    });
    identityStatus = res.ok ? 'Equipaciones oficiales guardadas' : (res.error || 'Error guardando.');
  }

  async function submitAnnouncement() {
    if (!annTitle.trim() || !annContent.trim()) return;
    const res = await clubStore.postAnnouncement(annTitle, annContent);
    if (res.ok) {
      soundFX.playUIClick();
      annTitle = '';
      annContent = '';
    }
  }
</script>

<section class="club-view" aria-label="Clubes competitivos">
  <header class="club-header">
    <div>
      <span class="club-kicker">FRANQUICIAS Y IDENTIDAD</span>
      <h2>{clubStore.myClub ? `[${clubStore.myClub.acronym}] ${clubStore.myClub.name}` : 'DIRECTORIO DE CLUBES'}</h2>
    </div>
    <div class="club-hdr-acts">
      <button type="button" class="c-tab" class:is-active={subTab === 'overview'} onclick={() => (subTab = 'overview')}>
        {clubStore.myClub ? 'Mi Club' : 'Explorar'}
      </button>
      <button type="button" class="c-tab" class:is-active={subTab === 'leaderboard'} onclick={() => (subTab = 'leaderboard')}>
        Ranking de Clubes
      </button>
      {#if !clubStore.myClub && !userProfile.isGuest}
        <button
          type="button"
          class="c-btn primary"
          onclick={() => {
            soundFX.playUIClick();
            showCreateModal = true;
          }}
        >
          + Crear Club ({CLUB_CREATION_COST_COINS} ◈)
        </button>
      {/if}
    </div>
  </header>

  {#if subTab === 'leaderboard'}
    <div class="club-panel custom-scrollbar">
      {#if clubStore.leaderboard.length === 0}
        <p class="muted-note">No hay clubes clasificados todavía.</p>
      {:else}
        {#each clubStore.leaderboard as row, i (row.club_id)}
          <div class="club-row">
            <span class="c-pos">#{i + 1}</span>
            <span class="c-acr" style:border-color={row.primary_color}>{row.acronym}</span>
            <strong class="c-name">{row.name}</strong>
            <span class="c-meta">{row.member_count} miembros</span>
            <span class="c-elo">{row.club_elo} ELO</span>
          </div>
        {/each}
      {/if}
    </div>
  {:else if clubStore.myClub}
    {@const club = clubStore.myClub}
    <div class="club-grid">
      <!-- Left: Identity + Announcements -->
      <div class="club-col">
        <div class="club-card">
          <div class="club-hero">
            <div class="crest-badge" style:border-color={club.primary_color} style:background={club.secondary_color}>
              <span style:color={club.accent_color}>{club.acronym}</span>
            </div>
            <div>
              <h3>{club.name}</h3>
              <p>{club.description || 'Sin descripción oficial.'}</p>
              <div class="club-stats">
                <span>ELO: <strong>{club.club_elo}</strong></span>
                <span>PJ: <strong>{club.matches_played}</strong></span>
                <span>V: <strong>{club.wins}</strong></span>
              </div>
            </div>
          </div>

          {#if clubStore.canManageClub}
            <div class="kit-editor">
              <h4>Equipaciones Oficiales (Aplicables por Capitán en Sala)</h4>
              <div class="kit-row">
                <label>Local Primario <input type="color" bind:value={homePrimary} /></label>
                <label>Local Sec. <input type="color" bind:value={homeSecondary} /></label>
                <label>Visitante <input type="color" bind:value={awayPrimary} /></label>
                <label>Vis. Sec. <input type="color" bind:value={awaySecondary} /></label>
              </div>
              <button type="button" class="c-btn primary" onclick={saveClubKits}>
                Guardar equipaciones del club
              </button>
              {#if identityStatus}
                <span class="status-note">{identityStatus}</span>
              {/if}
            </div>
          {/if}
        </div>

        <div class="club-card">
          <h4>Tablero de Anuncios</h4>
          {#if clubStore.announcements.length === 0}
            <p class="muted-note">Sin anuncios fijados.</p>
          {:else}
            {#each clubStore.announcements as ann (ann.id)}
              <article class="ann-box">
                <strong>📌 {ann.title}</strong>
                <p>{ann.content}</p>
              </article>
            {/each}
          {/if}

          {#if clubStore.canManageClub}
            <div class="ann-form">
              <input type="text" placeholder="Título del anuncio..." bind:value={annTitle} maxlength="80" />
              <input type="text" placeholder="Mensaje para el plantel..." bind:value={annContent} maxlength="400" />
              <button type="button" class="c-btn primary" onclick={submitAnnouncement}>Publicar anuncio</button>
            </div>
          {/if}
        </div>
      </div>

      <!-- Right: Roster & Permissions -->
      <div class="club-card custom-scrollbar">
        <div class="members-head">
          <h4>Plantel ({clubStore.members.length})</h4>
          <button type="button" class="c-btn danger" onclick={() => clubStore.leaveOrKickMember()}>
            Abandonar Club
          </button>
        </div>

        {#each clubStore.members as m (m.userId)}
          <div class="club-row">
            <AvatarWithFrame
              avatarUrl={m.avatarUrl}
              avatarPresetId={m.avatarPresetId}
              fallbackText={m.username}
              frameId={m.equippedFrameId}
              level={m.level}
              prestige={m.prestige}
              size="xs"
              showLevelBadge={false}
            />
            <div class="mem-info">
              <strong>{m.username}</strong>
              <span>{m.role === 'president' ? 'Presidente' : m.role === 'captain' ? 'Capitán' : 'Miembro'}</span>
            </div>
            {#if clubStore.myRole === 'president' && m.role !== 'president'}
              <button
                type="button"
                class="mini-act"
                onclick={() => clubStore.promoteMember(m.userId, m.role === 'captain' ? 'member' : 'captain')}
              >
                {m.role === 'captain' ? 'Quitar Cap.' : 'Hacer Cap.'}
              </button>
            {/if}
            {#if clubStore.canManageClub && m.userId !== userProfile.id && m.role !== 'president'}
              <button type="button" class="mini-act warn" onclick={() => clubStore.leaveOrKickMember(m.userId)}>
                Expulsar
              </button>
            {/if}
          </div>
        {/each}
      </div>
    </div>
  {:else}
    <div class="club-panel custom-scrollbar">
      <div class="dir-search">
        <input
          type="search"
          placeholder="Buscar club por nombre o acrónimo..."
          bind:value={searchQuery}
          oninput={() => clubStore.loadClubState(searchQuery)}
        />
      </div>

      {#if clubStore.directory.length === 0}
        <p class="muted-note">
          No hay clubes registrados todavía. Requiere Nivel {CLUB_CREATION_MIN_LEVEL} y {CLUB_CREATION_COST_COINS} Créditos
          Legacy para fundar el primero.
        </p>
      {:else}
        {#each clubStore.directory as row (row.id)}
          <div class="club-row">
            <span class="c-acr" style:border-color={row.primary_color}>{row.acronym}</span>
            <div class="mem-info">
              <strong>{row.name}</strong>
              <span>{row.description || 'Club competitivo LegacyX'}</span>
            </div>
            <span class="c-elo">{row.club_elo} ELO</span>
          </div>
        {/each}
      {/if}
    </div>
  {/if}

  {#if showCreateModal}
    <div
      class="modal-backdrop"
      role="presentation"
      onclick={(e) => {
        if (e.target === e.currentTarget) showCreateModal = false;
      }}
    >
      <div class="create-club-modal" role="dialog" aria-modal="true" aria-label="Crear Club">
        <h3>Fundar Club Oficial</h3>
        <p class="muted-note">
          Requisito: Cuenta verificada, Nivel {CLUB_CREATION_MIN_LEVEL}+ y {CLUB_CREATION_COST_COINS} Créditos Legacy.
        </p>

        <input type="text" maxlength="24" placeholder="Nombre del Club (3-24)" bind:value={newName} />
        <input type="text" maxlength="4" placeholder="Acrónimo (2-4, ej. LXG)" bind:value={newAcronym} />
        <input type="text" maxlength="200" placeholder="Descripción opcional..." bind:value={newDescription} />

        <div class="kit-row">
          <label>Primario <input type="color" bind:value={newPrimary} /></label>
          <label>Secundario <input type="color" bind:value={newSecondary} /></label>
          <label>Acento <input type="color" bind:value={newAccent} /></label>
        </div>

        {#if formError}
          <span class="err-txt">{formError}</span>
        {/if}

        <div class="modal-acts">
          <button type="button" class="c-btn" onclick={() => (showCreateModal = false)}>Cancelar</button>
          <button type="button" class="c-btn primary" disabled={isBusy} onclick={submitCreateClub}>
            {isBusy ? 'Fundando...' : `Crear (${CLUB_CREATION_COST_COINS} ◈)`}
          </button>
        </div>
      </div>
    </div>
  {/if}
</section>

<style>
  .club-view {
    display: flex;
    flex-direction: column;
    gap: 10px;
    height: 100%;
    min-height: 0;
    color: #f8fafc;
  }

  .club-header {
    display: flex;
    justify-content: space-between;
    align-items: center;
    flex-wrap: wrap;
    gap: 10px;
    background: rgba(10, 16, 26, 0.96);
    border: 1px solid rgba(56, 189, 248, 0.24);
    border-radius: 12px;
    padding: 10px 14px;
  }

  .club-kicker {
    display: block;
    font-size: 0.64rem;
    font-weight: 800;
    color: #ffd700;
  }

  .club-header h2 {
    margin: 2px 0 0;
    font-size: 1.04rem;
  }

  .club-hdr-acts {
    display: flex;
    gap: 6px;
    flex-wrap: wrap;
  }

  .c-tab,
  .c-btn {
    padding: 6px 11px;
    border-radius: 8px;
    border: 1px solid rgba(148, 163, 184, 0.26);
    background: rgba(15, 23, 42, 0.9);
    color: #cbd5e1;
    font-size: 0.76rem;
    font-weight: 800;
    cursor: pointer;
  }

  .c-tab.is-active,
  .c-btn.primary {
    border-color: #00e5ff;
    background: rgba(0, 229, 255, 0.16);
    color: #e0f2fe;
  }

  .c-btn.danger {
    border-color: rgba(239, 68, 68, 0.55);
    color: #fca5a5;
  }

  .club-panel {
    flex: 1;
    min-height: 0;
    overflow-y: auto;
    background: rgba(10, 16, 26, 0.96);
    border: 1px solid rgba(56, 189, 248, 0.2);
    border-radius: 12px;
    padding: 12px;
    display: flex;
    flex-direction: column;
    gap: 8px;
  }

  .club-grid {
    flex: 1;
    min-height: 0;
    display: grid;
    grid-template-columns: 1.15fr 1fr;
    gap: 10px;
  }

  .club-col {
    display: flex;
    flex-direction: column;
    gap: 10px;
    min-height: 0;
    overflow-y: auto;
  }

  .club-card {
    background: rgba(10, 16, 26, 0.96);
    border: 1px solid rgba(56, 189, 248, 0.2);
    border-radius: 12px;
    padding: 12px;
    display: flex;
    flex-direction: column;
    gap: 10px;
  }

  .club-hero {
    display: flex;
    gap: 12px;
    align-items: center;
  }

  .crest-badge {
    width: 58px;
    height: 58px;
    border-radius: 12px;
    border: 2px solid #00e5ff;
    display: flex;
    align-items: center;
    justify-content: center;
    font-weight: 900;
    font-size: 1rem;
    flex-shrink: 0;
  }

  .club-hero h3 {
    margin: 0;
    font-size: 1rem;
  }

  .club-hero p {
    margin: 2px 0 6px;
    font-size: 0.76rem;
    color: #94a3b8;
  }

  .club-stats {
    display: flex;
    gap: 12px;
    font-size: 0.75rem;
    color: #cbd5e1;
  }

  .kit-editor h4,
  .club-card h4 {
    margin: 0;
    font-size: 0.82rem;
    color: #38bdf8;
  }

  .kit-row {
    display: flex;
    gap: 10px;
    flex-wrap: wrap;
    font-size: 0.72rem;
    color: #cbd5e1;
  }

  .kit-row label {
    display: inline-flex;
    align-items: center;
    gap: 5px;
  }

  .ann-box {
    background: rgba(15, 23, 42, 0.85);
    border-left: 2px solid #ffd700;
    padding: 7px 10px;
    border-radius: 6px;
    font-size: 0.76rem;
  }

  .ann-box p {
    margin: 2px 0 0;
    color: #cbd5e1;
  }

  .ann-form,
  .dir-search {
    display: flex;
    flex-direction: column;
    gap: 6px;
  }

  input[type='text'],
  input[type='search'] {
    padding: 7px 10px;
    border-radius: 7px;
    border: 1px solid rgba(148, 163, 184, 0.28);
    background: #0f172a;
    color: #f8fafc;
    font-size: 0.78rem;
  }

  .members-head {
    display: flex;
    justify-content: space-between;
    align-items: center;
  }

  .club-row {
    display: flex;
    align-items: center;
    gap: 9px;
    padding: 7px 10px;
    border-radius: 8px;
    background: rgba(15, 23, 42, 0.8);
    border: 1px solid rgba(148, 163, 184, 0.14);
  }

  .c-pos,
  .c-elo {
    font-weight: 900;
    font-size: 0.78rem;
    color: #00e5ff;
  }

  .c-acr {
    padding: 2px 7px;
    border-radius: 5px;
    border: 1px solid #00e5ff;
    font-size: 0.72rem;
    font-weight: 900;
  }

  .mem-info {
    flex: 1;
    display: flex;
    flex-direction: column;
    font-size: 0.76rem;
  }

  .mem-info span {
    font-size: 0.68rem;
    color: #94a3b8;
  }

  .mini-act {
    padding: 3px 7px;
    border-radius: 5px;
    border: 1px solid rgba(148, 163, 184, 0.3);
    background: transparent;
    color: #cbd5e1;
    font-size: 0.68rem;
    cursor: pointer;
  }

  .mini-act.warn {
    color: #fca5a5;
  }

  .muted-note {
    margin: 0;
    font-size: 0.76rem;
    color: #94a3b8;
  }

  .status-note {
    font-size: 0.74rem;
    color: #4ade80;
  }

  .err-txt {
    font-size: 0.74rem;
    color: #fca5a5;
  }

  .modal-backdrop {
    position: fixed;
    inset: 0;
    z-index: 90;
    background: rgba(3, 7, 15, 0.84);
    display: flex;
    align-items: center;
    justify-content: center;
  }

  .create-club-modal {
    width: min(410px, 92vw);
    background: #0d1524;
    border: 1px solid rgba(0, 229, 255, 0.45);
    border-radius: 12px;
    padding: 16px;
    display: flex;
    flex-direction: column;
    gap: 10px;
  }

  .modal-acts {
    display: flex;
    justify-content: flex-end;
    gap: 8px;
  }

  @media (max-width: 900px) {
    .club-grid {
      grid-template-columns: 1fr;
    }
  }
</style>
