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
  import KitEditor from './KitEditor.svelte';
  import ClubRecruitmentPanel from './ClubRecruitmentPanel.svelte';
  import ClubDirectoryRow from './ClubDirectoryRow.svelte';
  import StatusBanner from './StatusBanner.svelte';
  import type { GuestUpgradeContext } from './GuestUpgradeModal.svelte';
  import { gameUI, sanitizeKitRecord, type TeamKitConfig } from '../state/gameUI.svelte.js';
  import { i18nState } from '../../i18n/locale.svelte.js';
  import { accessibleDialog } from '../actions/accessibleDialog.js';

  const { onOpenGuestUpgrade }: { onOpenGuestUpgrade?: (context: GuestUpgradeContext) => void } =
    $props();
  function handleCreateClubClick() {
    soundFX.playUIClick();
    if (!userProfile.isGuest) return void (showCreateModal = true);
    if (onOpenGuestUpgrade) return onOpenGuestUpgrade('club_create');
    userProfile.gatekeeperTab = 'register';
    gameUI.navigateTo('GATEKEEPER');
  }
  const SEARCH_DEBOUNCE_MS = 250;
  let searchQuery = $state('');
  let searchDebounceTimer: ReturnType<typeof setTimeout> | null = null;
  let showCreateModal = $state(false);
  let subTab = $state<'overview' | 'explore' | 'leaderboard'>('overview');
  let mobileClubColTab = $state<'identity' | 'announcements'>('identity');
  let expandedMemberId = $state<string | null>(null);
  let confirmKickUserId = $state<string | null>(null);
  let confirmLeaveClub = $state(false);
  let clubConfirmTimer: ReturnType<typeof setTimeout> | null = null;
  function handleLeaveClick() {
    soundFX.playUIClick();
    if (!confirmLeaveClub) {
      confirmLeaveClub = true;
      if (clubConfirmTimer) clearTimeout(clubConfirmTimer);
      clubConfirmTimer = setTimeout(() => {
        confirmLeaveClub = false;
      }, 3200);
      return;
    }
    if (clubConfirmTimer) clearTimeout(clubConfirmTimer);
    confirmLeaveClub = false;
    void clubStore.leaveOrKickMember();
  }
  function handleKickClick(userId: string) {
    soundFX.playUIClick();
    if (confirmKickUserId !== userId) {
      confirmKickUserId = userId;
      if (clubConfirmTimer) clearTimeout(clubConfirmTimer);
      clubConfirmTimer = setTimeout(() => {
        confirmKickUserId = null;
      }, 3200);
      return;
    }
    if (clubConfirmTimer) clearTimeout(clubConfirmTimer);
    confirmKickUserId = null;
    expandedMemberId = null;
    void clubStore.leaveOrKickMember(userId);
  }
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
  // Kit editor state derived from clubStore (shared KitEditor with cloud auto-save)
  const BASE_CLUB_KIT = {
    tertiaryColor: '#ffffff',
    pattern: 'solid' as const,
    hasOutline: true,
    outline: true,
    outlineColor: '#000000'
  };
  function buildClubKit(club: typeof clubStore.myClub, isHome: boolean): TeamKitConfig {
    const primary = isHome ? '#e74c3c' : '#00e5ff';
    if (!club) {
      return {
        name: 'CLUB',
        tag: 'CLB',
        primaryColor: primary,
        secondaryColor: isHome ? '#991b1b' : '#0284c7',
        ...BASE_CLUB_KIT
      };
    }
    return {
      ...sanitizeKitRecord(isHome ? club.kit_home : club.kit_away, {
        name: club.name,
        tag: club.acronym,
        primaryColor: (isHome ? club.primary_color : club.accent_color) || primary,
        secondaryColor: club.secondary_color || '#0f172a',
        ...BASE_CLUB_KIT
      }),
      name: club.name,
      tag: club.acronym
    };
  }
  const clubLocalKit = $derived(buildClubKit(clubStore.myClub, true));
  const clubVisitorKit = $derived(buildClubKit(clubStore.myClub, false));
  function handleSearchInput() {
    if (searchDebounceTimer) {
      clearTimeout(searchDebounceTimer);
    }
    searchDebounceTimer = setTimeout(() => {
      searchDebounceTimer = null;
      void clubStore.searchDirectory(searchQuery);
    }, SEARCH_DEBOUNCE_MS);
  }

  onMount(() => {
    void clubStore.loadClubState();
    return () => {
      if (searchDebounceTimer) {
        clearTimeout(searchDebounceTimer);
        searchDebounceTimer = null;
      }
      if (clubConfirmTimer) {
        clearTimeout(clubConfirmTimer);
        clubConfirmTimer = null;
      }
      clubStore.cancelDirectorySearch();
    };
  });

  function handleClubKitsChange(nextLocal: TeamKitConfig, nextVisitor: TeamKitConfig) {
    if (!clubStore.myClub || !clubStore.canManageClub) return;
    const toSpec = (k: TeamKitConfig): ClubKitSpec => ({
      pattern: k.pattern || 'solid',
      primaryColor: k.primaryColor,
      secondaryColor: k.secondaryColor,
      tertiaryColor: k.tertiaryColor || '#ffffff',
      hasOutline: k.hasOutline !== false && k.outline !== false,
      outline: k.hasOutline !== false && k.outline !== false,
      outlineColor: k.hasOutline === false || k.outline === false ? 'none' : '#000000'
    });
    clubStore.scheduleClubKitsCloudSave(toSpec(nextLocal), toSpec(nextVisitor));
  }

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
      <h2>
        {clubStore.myClub
          ? `[${clubStore.myClub.acronym}] ${clubStore.myClub.name}`
          : 'DIRECTORIO DE CLUBES'}
      </h2>
    </div>
    <div class="club-hdr-acts">
      {#if clubStore.myClub}
        <button
          type="button"
          class="c-tab"
          class:is-active={subTab === 'overview'}
          onclick={() => (subTab = 'overview')}
        >
          Mi Club
        </button>
      {/if}
      <button
        type="button"
        class="c-tab"
        class:is-active={subTab === 'explore' || (!clubStore.myClub && subTab === 'overview')}
        onclick={() => (subTab = 'explore')}
      >
        Explorar
      </button>
      <button
        type="button"
        class="c-tab"
        class:is-active={subTab === 'leaderboard'}
        onclick={() => (subTab = 'leaderboard')}
      >
        Ranking de Clubes
      </button>
      {#if !clubStore.myClub}
        <button
          type="button"
          class="c-btn primary"
          class:guest-create-club-btn={userProfile.isGuest}
          onclick={handleCreateClubClick}
        >
          {userProfile.isGuest ? '+ Crear Club' : `+ Crear Club (${CLUB_CREATION_COST_COINS} ◈)`}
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
            <span class="c-meta"
              >{i18nState.formatTemplate(i18nState.lobby.clubMembers, {
                count: row.member_count
              })}</span
            >
            <span class="c-elo">{row.club_elo} ELO</span>
          </div>
        {/each}
      {/if}
    </div>
  {:else if clubStore.myClub && subTab === 'overview'}
    {@const club = clubStore.myClub}
    <div class="club-grid">
      <!-- Left: Identity + Announcements -->
      <div class="club-col custom-scrollbar" data-mobile-section={mobileClubColTab}>
        <div class="club-mobile-subtabs" role="tablist" aria-label="Vistas del club">
          <button
            type="button"
            role="tab"
            aria-selected={mobileClubColTab === 'identity'}
            class="c-subtab"
            class:is-active={mobileClubColTab === 'identity'}
            onclick={() => (mobileClubColTab = 'identity')}
          >
            Club & Kits
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={mobileClubColTab === 'announcements'}
            class="c-subtab"
            class:is-active={mobileClubColTab === 'announcements'}
            onclick={() => (mobileClubColTab = 'announcements')}
          >
            Anuncios ({clubStore.announcements.length})
          </button>
        </div>

        <div class="club-card club-identity-card">
          <div class="club-hero">
            <div
              class="crest-badge"
              style:border-color={club.primary_color}
              style:background={club.secondary_color}
            >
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

          <div class="club-kit-editor-wrap">
            <h4>Equipaciones Oficiales del Club</h4>
            <KitEditor
              localKit={clubLocalKit}
              visitorKit={clubVisitorKit}
              showIdentityInputs={false}
              clubBadgeName={club.name}
              clubBadgeTag={club.acronym}
              syncStatus={clubStore.clubKitsSyncStatus}
              syncError={clubStore.clubKitsSyncError}
              readonly={!clubStore.canManageClub}
              onChange={handleClubKitsChange}
            />
          </div>
        </div>

        <ClubRecruitmentPanel />

        <div class="club-card club-ann-card">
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
              <input
                type="text"
                placeholder="Título del anuncio..."
                bind:value={annTitle}
                maxlength="80"
              />
              <input
                type="text"
                placeholder="Mensaje para el plantel..."
                bind:value={annContent}
                maxlength="400"
              />
              <button type="button" class="c-btn primary" onclick={submitAnnouncement}
                >Publicar anuncio</button
              >
            </div>
          {/if}
        </div>
      </div>

      <!-- Right: Roster & Permissions -->
      <div class="club-card club-roster-card custom-scrollbar">
        <div class="members-head">
          <h4>Plantel ({clubStore.members.length})</h4>
          <button
            type="button"
            class="c-btn danger"
            class:is-confirming={confirmLeaveClub}
            onclick={handleLeaveClick}
          >
            {confirmLeaveClub ? '¿Confirmar salida?' : 'Abandonar Club'}
          </button>
        </div>

        {#each clubStore.members as m (m.userId)}
          {@const canEditRole = clubStore.myRole === 'president' && m.role !== 'president'}
          {@const canKick =
            m.userId !== userProfile.id &&
            ((clubStore.myRole === 'president' && m.role !== 'president') ||
              (clubStore.myRole === 'captain' && m.role === 'member'))}
          <div class="club-member-item">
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
                <span
                  >{m.role === 'president'
                    ? 'Presidente'
                    : m.role === 'captain'
                      ? 'Capitán'
                      : 'Miembro'}</span
                >
              </div>
              {#if canEditRole || canKick}
                <button
                  type="button"
                  class="mem-more-btn"
                  class:is-open={expandedMemberId === m.userId}
                  aria-label="Gestionar miembro"
                  onclick={() => {
                    soundFX.playUIClick();
                    expandedMemberId = expandedMemberId === m.userId ? null : m.userId;
                    confirmKickUserId = null;
                  }}
                >
                  ⋯
                </button>
              {/if}
            </div>
            {#if expandedMemberId === m.userId && (canEditRole || canKick)}
              <div class="mem-manage-bar">
                {#if canEditRole}
                  <button
                    type="button"
                    class="mini-act"
                    onclick={() =>
                      clubStore.promoteMember(
                        m.userId,
                        m.role === 'captain' ? 'member' : 'captain'
                      )}
                  >
                    {m.role === 'captain' ? 'Quitar Cap.' : 'Hacer Cap.'}
                  </button>
                {/if}
                {#if canKick}
                  <button
                    type="button"
                    class="mini-act warn"
                    class:is-confirming={confirmKickUserId === m.userId}
                    onclick={() => handleKickClick(m.userId)}
                  >
                    {confirmKickUserId === m.userId ? '¿Expulsar?' : 'Expulsar'}
                  </button>
                {/if}
              </div>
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
          oninput={handleSearchInput}
        />
      </div>

      {#if clubStore.directory.length === 0}
        <p class="muted-note">
          No hay clubes registrados todavía. Requiere Nivel {CLUB_CREATION_MIN_LEVEL} y {CLUB_CREATION_COST_COINS}
          Créditos Legacy para fundar el primero.
        </p>
      {:else}
        {#each clubStore.directory as row (row.id)}
          <ClubDirectoryRow {row} />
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
      <div
        class="create-club-modal"
        role="dialog"
        aria-modal="true"
        aria-label="Crear Club"
        use:accessibleDialog={{
          modal: true,
          initialFocus: 'input',
          onClose: () => (showCreateModal = false)
        }}
      >
        <h3>Fundar Club Oficial</h3>
        <p class="muted-note">
          Requisito: Cuenta verificada, Nivel {CLUB_CREATION_MIN_LEVEL}+ y {CLUB_CREATION_COST_COINS}
          Créditos Legacy.
        </p>

        <input
          type="text"
          maxlength="24"
          placeholder="Nombre del Club (3-24)"
          bind:value={newName}
        />
        <input
          type="text"
          maxlength="4"
          placeholder="Acrónimo (2-4, ej. LXG)"
          bind:value={newAcronym}
        />
        <input
          type="text"
          maxlength="200"
          placeholder="Descripción opcional..."
          bind:value={newDescription}
        />

        <div class="kit-row">
          <label>Primario <input type="color" bind:value={newPrimary} /></label>
          <label>Secundario <input type="color" bind:value={newSecondary} /></label>
          <label>Acento <input type="color" bind:value={newAccent} /></label>
        </div>

        {#if formError}
          <StatusBanner message={formError} tone="alert" class="err-txt" tag="span" />
        {/if}

        <div class="modal-acts">
          <button type="button" class="c-btn" onclick={() => (showCreateModal = false)}
            >Cancelar</button
          >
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
  .club-header > div:first-child {
    min-width: 0;
    flex: 1;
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
    border-color: rgba(239, 68, 68, 0.45);
    color: #fca5a5;
  }
  .c-btn.danger.is-confirming {
    border-color: #ef4444;
    background: rgba(239, 68, 68, 0.24);
    color: #ffffff;
  }
  .club-mobile-subtabs {
    display: none;
  }
  .c-subtab {
    flex: 1;
    min-height: 32px;
    padding: 4px 8px;
    border-radius: 7px;
    border: 1px solid rgba(148, 163, 184, 0.25);
    background: rgba(15, 23, 42, 0.85);
    color: #94a3b8;
    font-size: 0.72rem;
    font-weight: 800;
    cursor: pointer;
    touch-action: manipulation;
  }

  .c-subtab.is-active {
    border-color: #00e5ff;
    background: rgba(0, 229, 255, 0.14);
    color: #00e5ff;
  }

  .club-panel {
    flex: 1;
    min-height: 0;
    overflow-y: auto;
    touch-action: pan-y;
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
    touch-action: pan-y;
  }

  .club-roster-card {
    min-height: 0;
    overflow-y: auto;
    touch-action: pan-y;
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
    flex-wrap: wrap;
    font-size: 0.75rem;
    color: #cbd5e1;
  }

  .club-hero > div:last-child {
    min-width: 0;
    flex: 1;
  }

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
    white-space: nowrap;
  }

  .c-name {
    min-width: 0;
    flex: 1;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .c-acr {
    padding: 2px 7px;
    border-radius: 5px;
    border: 1px solid #00e5ff;
    font-size: 0.72rem;
    font-weight: 900;
    flex-shrink: 0;
  }

  .mem-info {
    flex: 1;
    min-width: 0;
    display: flex;
    flex-direction: column;
    font-size: 0.76rem;
  }

  .mem-info strong,
  .mem-info span {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .mem-info span {
    font-size: 0.68rem;
    color: #94a3b8;
  }

  .club-member-item {
    display: flex;
    flex-direction: column;
    gap: 4px;
  }

  .mem-more-btn {
    min-width: 32px;
    min-height: 32px;
    border-radius: 6px;
    border: 1px solid rgba(148, 163, 184, 0.28);
    background: rgba(15, 23, 42, 0.9);
    color: #cbd5e1;
    font-size: 0.9rem;
    font-weight: 900;
    cursor: pointer;
    flex-shrink: 0;
    touch-action: manipulation;
  }

  .mem-more-btn.is-open {
    border-color: #00e5ff;
    color: #00e5ff;
  }

  .mem-manage-bar {
    display: flex;
    justify-content: flex-end;
    gap: 8px;
    padding: 4px 8px;
    border-radius: 7px;
    background: rgba(15, 23, 42, 0.95);
    border: 1px solid rgba(56, 189, 248, 0.22);
  }

  .mini-act {
    min-height: 30px;
    padding: 4px 10px;
    border-radius: 6px;
    border: 1px solid rgba(148, 163, 184, 0.3);
    background: transparent;
    color: #cbd5e1;
    font-size: 0.7rem;
    font-weight: 800;
    cursor: pointer;
    touch-action: manipulation;
  }

  .mini-act.warn {
    color: #fca5a5;
    border-color: rgba(239, 68, 68, 0.4);
  }

  .mini-act.warn.is-confirming {
    border-color: #ef4444;
    background: rgba(239, 68, 68, 0.22);
    color: #ffffff;
  }

  .muted-note {
    margin: 0;
    font-size: 0.76rem;
    color: #94a3b8;
  }

  .club-kit-editor-wrap {
    display: flex;
    flex-direction: column;
    gap: 6px;
    min-height: 0;
  }

  .club-kit-editor-wrap h4 {
    margin: 0;
    font-size: 0.78rem;
    color: #cbd5e1;
  }

  .create-club-modal :global(.err-txt) {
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
    max-height: 92dvh;
    overflow-y: auto;
    touch-action: pan-y;
    background: #0d1524;
    border: 1px solid rgba(0, 229, 255, 0.45);
    border-radius: 12px;
    padding: 16px;
    display: flex;
    flex-direction: column;
    gap: 10px;
    box-sizing: border-box;
  }

  .modal-acts {
    display: flex;
    justify-content: flex-end;
    gap: 8px;
  }

  @media (max-width: 960px) and (max-height: 540px),
    (max-width: 960px),
    (max-height: 500px) and (pointer: coarse) {
    .club-view {
      gap: 6px;
    }
    .club-header {
      padding: 6px 10px;
      border-radius: 10px;
      gap: 8px;
      flex-wrap: nowrap;
      flex-shrink: 0;
    }
    .club-header > div:first-child {
      min-width: 0;
      flex: 1;
    }

    .club-kicker {
      display: none;
    }
    .club-header h2 {
      margin: 0;
      font-size: 0.9rem;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }
    .club-hdr-acts {
      flex-wrap: nowrap;
      flex-shrink: 0;
    }
    .c-tab,
    .c-btn {
      padding: 5px 9px;
      font-size: 0.7rem;
      white-space: nowrap;
      touch-action: manipulation;
    }
    .club-panel,
    .club-card {
      padding: 9px 10px;
      border-radius: 10px;
      gap: 7px;
    }
    .club-grid {
      grid-template-columns: minmax(0, 1.15fr) minmax(0, 1fr);
      gap: 8px;
    }
    .club-mobile-subtabs {
      display: flex;
      gap: 6px;
      flex-shrink: 0;
    }
    .club-col[data-mobile-section='identity'] .club-ann-card {
      display: none;
    }
    .club-col[data-mobile-section='announcements'] .club-identity-card {
      display: none;
    }
    .kit-row {
      flex-wrap: wrap;
      gap: 6px 8px;
    }
    .kit-row label {
      white-space: nowrap;
      font-size: 0.68rem;
      gap: 4px;
    }
    .kit-row input[type='color'] {
      width: 30px;
      height: 26px;
      padding: 1px;
    }
    .crest-badge {
      width: 44px;
      height: 44px;
      font-size: 0.85rem;
      flex-shrink: 0;
    }
  }

  @media (max-width: 720px) {
    .club-roster-card .club-row {
      flex-wrap: wrap;
    }
  }

  @media (max-width: 540px) {
    .club-header {
      flex-wrap: wrap;
    }
    .club-hdr-acts {
      flex-wrap: wrap;
    }
    .club-grid {
      grid-template-columns: 1fr;
      overflow-y: auto;
      touch-action: pan-y;
    }
    .kit-row {
      flex-wrap: wrap;
    }
  }
</style>
