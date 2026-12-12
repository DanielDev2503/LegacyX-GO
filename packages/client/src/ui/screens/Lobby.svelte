<script lang="ts">
  import { onMount } from 'svelte';
  import { gameUI, type RoomInfo } from '../state/gameUI.svelte.js';
  import { userProfile, type LeaderboardCategory } from '../state/userProfile.svelte.js';
  import { chatStore } from '../state/ChatStore.svelte.js';
  import { presenceStore } from '../state/PresenceStore.svelte.js';
  import { clubStore } from '../state/ClubStore.svelte.js';
  import { soundFX } from '../../audio/SoundFX.js';
  import { sharedSignaling } from '../../net/SignalingClient.js';
  import { gameApp } from '../../net/GameApp.js';
  import { FEATURED_COSMETIC_HIGHLIGHTS, getRarityMeta } from '../config/cosmeticsCatalog.js';
  import CountryFlagSvg from '../components/CountryFlagSvg.svelte';
  import TutorialModal from '../modals/TutorialModal.svelte';
  import LobbyTopBar from '../components/LobbyTopBar.svelte';
  import LobbyMobileRail from '../components/LobbyMobileRail.svelte';
  import LobbyDailyMissionsTile from '../components/LobbyDailyMissionsTile.svelte';
  import LobbySoloModesView from '../components/LobbySoloModesView.svelte';
  import LobbyRankingView from '../components/LobbyRankingView.svelte';
  import LobbyReplaysView from '../components/LobbyReplaysView.svelte';
  import ShopView from '../components/ShopView.svelte';
  import ClubView from '../components/ClubView.svelte';
  import SocialDrawer from '../components/SocialDrawer.svelte';
  import UnifiedChat from '../components/UnifiedChat.svelte';

  let showTutorial = $state(false);
  let checkedTutorialOnce = false;
  const GUEST_TUTORIAL_SESSION_KEY = 'legacyx_tutorial_seen_guest_v1';

  let passwordInput = $state('');
  let passwordError = $state('');
  let isAutoJoiningInvite = $state(false);
  let pendingRankedInviteRoomId = $state<string | null>(null);
  let searchDraft = $state(gameUI.roomFilterQuery || '');
  let roomFilterChip = $state<'all' | 'ranked' | 'open'>('all');
  let featuredIdx = $state(0);
  let mobileRightPanel = $state<'missions' | 'summary'>('missions');

  const visibleLobbyRooms = $derived.by(() => {
    const base = gameUI.filteredRooms;
    if (roomFilterChip === 'ranked') return base.filter((r) => r.roomType === 'ranked');
    if (roomFilterChip === 'open') return base.filter((r) => !r.isPrivate && r.playersCount < r.maxPlayers);
    return base;
  });

  function handleQuickPlay() {
    soundFX.playUIClick();
    const candidates = visibleLobbyRooms
      .filter((r) => !r.isPrivate && r.playersCount < r.maxPlayers && (r.roomType !== 'ranked' || userProfile.canJoinRanked))
      .sort((a, b) => {
        const pa = a.ping > 0 ? a.ping : 9999;
        const pb = b.ping > 0 ? b.ping : 9999;
        return pa - pb;
      });
    const best = candidates[0];
    if (best) {
      void handleJoinRoom(best);
    } else {
      gameUI.enterPracticeMode();
    }
  }

  const claimableMissionsCount = $derived(
    userProfile.dailyMissions.filter((m) => !m.claimed && m.progress >= m.targetValue).length
  );

  function dismissTutorial() {
    showTutorial = false;
    if (typeof window !== 'undefined') {
      try {
        if (!userProfile.isGuest && userProfile.isAuthenticated && userProfile.id) {
          localStorage.setItem(`legacyx_tutorial_seen_${userProfile.id}`, '1');
        } else {
          sessionStorage.setItem(GUEST_TUTORIAL_SESSION_KEY, '1');
        }
      } catch {
        // Ignorar en entornos sin storage
      }
    }
  }

  onMount(() => {
    chatStore.joinGlobalChat();
    if (!userProfile.isGuest && userProfile.isAuthenticated) {
      void userProfile.resolveFreshToken().then((t) => {
        if (userProfile.id) {
          sharedSignaling.setUserId(userProfile.id, t);
        }
      });
      void userProfile.loadProgressionAndInventory();
      void presenceStore.loadSocialState();
      void clubStore.loadClubState();
      presenceStore.broadcastPresence('lobby');
      presenceStore.requestPresenceSnapshot();
      chatStore.loadRecentDmConversations();
    } else {
      void clubStore.loadClubState();
    }
    void userProfile.prefetchAllLeaderboards();
    userProfile.selectLeaderboardCategory(userProfile.leaderboardCategory);
    autoProbeVisibleRooms();

    const featuredTimer = setInterval(() => {
      featuredIdx = (featuredIdx + 1) % FEATURED_COSMETIC_HIGHLIGHTS.length;
    }, 6500);

    if (!checkedTutorialOnce && typeof window !== 'undefined') {
      checkedTutorialOnce = true;
      try {
        if (!userProfile.isGuest && userProfile.isAuthenticated && userProfile.id) {
          const key = `legacyx_tutorial_seen_${userProfile.id}`;
          if (!localStorage.getItem(key)) {
            showTutorial = true;
          }
        } else {
          const seen = Boolean(sessionStorage.getItem(GUEST_TUTORIAL_SESSION_KEY));
          if (!seen) {
            showTutorial = true;
          }
        }
      } catch {
        // Ignorar errores de storage
      }
    }

    return () => clearInterval(featuredTimer);
  });

  function getPingTier(pingMs: number): 'optimal' | 'good' | 'high' | 'pending' {
    if (!Number.isFinite(pingMs) || pingMs <= 0) return 'pending';
    if (pingMs < 75) return 'optimal';
    if (pingMs < 135) return 'good';
    return 'high';
  }

  function handleRoomHover(roomId: string) {
    if (!roomId) return;
    sharedSignaling.probeRoomPing(roomId).then((latency) => {
      if (typeof latency === 'number' && latency > 0) {
        gameUI.updateRoomHoverPing(roomId, latency);
      }
    });
  }

  function autoProbeVisibleRooms() {
    for (const room of gameUI.filteredRooms.slice(0, 8)) {
      if (!room.ping || room.ping <= 0) {
        handleRoomHover(room.id);
      }
    }
  }

  const featuredItem = $derived(
    FEATURED_COSMETIC_HIGHLIGHTS[featuredIdx % FEATURED_COSMETIC_HIGHLIGHTS.length] ??
      FEATURED_COSMETIC_HIGHLIGHTS[0]!
  );
  const featuredRarity = $derived(getRarityMeta(featuredItem.rarity));

  const averageLobbyPing = $derived.by(() => {
    const measured = gameUI.rooms.map((r) => r.ping).filter((p) => Number.isFinite(p) && p > 0);
    if (measured.length === 0) return null;
    return Math.round(measured.reduce((acc, v) => acc + v, 0) / measured.length);
  });

  const rankingPreviewList = $derived(
    (userProfile.leaderboardByCategory[userProfile.leaderboardCategory] ?? []).slice(0, 4)
  );
  const isRankingPreviewLoading = $derived(
    userProfile.isLeaderboardLoading &&
      !userProfile.leaderboardLoadedByCategory[userProfile.leaderboardCategory]
  );

  function handleSearchInput(e: Event) {
    const val = (e.currentTarget as HTMLInputElement).value;
    searchDraft = val;
    gameUI.roomFilterQuery = val;
  }

  function handleRefreshRooms() {
    soundFX.playUIClick();
    gameUI.refreshRooms();
    autoProbeVisibleRooms();
  }

  function selectRankingCategory(cat: LeaderboardCategory) {
    soundFX.playUIClick();
    userProfile.selectLeaderboardCategory(cat);
  }

  function goCreateAccount() {
    soundFX.playUIClick();
    if (pendingRankedInviteRoomId) {
      gameUI.pendingInviteRoomId = pendingRankedInviteRoomId;
      pendingRankedInviteRoomId = null;
    }
    userProfile.gatekeeperTab = 'register';
    gameUI.navigateTo('GATEKEEPER');
  }

  async function attemptInviteAutoJoin(targetRoomId: string): Promise<void> {
    if (!targetRoomId) {
      isAutoJoiningInvite = false;
      return;
    }
    gameUI.lobbyError = null;
    try {
      await sharedSignaling.ensureConnected().catch(() => {});
      const ok = await gameApp.joinRoom(targetRoomId);
      if (ok) {
        gameUI.navigateTo('IN_GAME');
        gameUI.clearModalStack();
        gameUI.openModal('TEAM_SELECT');
        gameUI.pendingInviteRoomId = null;
        pendingRankedInviteRoomId = null;
        gameUI.clearRoomInviteUrl();
        return;
      }

      const errMsg = gameApp.lastJoinError || '';
      const errCode = gameApp.lastJoinErrorCode || '';
      const existingRoom = gameUI.rooms.find((r) => r.id === targetRoomId);

      if (errCode === 'INVALID_PASSWORD') {
        gameUI.pendingInviteRoomId = null;
        gameUI.clearRoomInviteUrl();
        gameUI.pendingPasswordRoom = existingRoom ?? {
          id: targetRoomId,
          name: `Sala ${targetRoomId}`,
          playersCount: 1,
          maxPlayers: 12,
          ping: 0,
          isPrivate: true,
          stadium: 'mediano',
          roomType: 'casual',
          countryCode: 'UN'
        };
        passwordInput = '';
        passwordError = '';
        gameUI.openModal('PASSWORD_PROMPT');
      } else if (errCode === 'RANKED_ACCOUNT_REQUIRED') {
        pendingRankedInviteRoomId = targetRoomId;
        gameUI.lobbyError =
          errMsg || 'Esta invitación es para una sala RANKED. Inicia sesión con una cuenta oficial para entrar.';
        gameUI.pendingInviteRoomId = null;
      } else {
        gameUI.lobbyError =
          errMsg || `La sala invitada (${targetRoomId}) ya no está disponible o alcanzó su límite.`;
        gameUI.pendingInviteRoomId = null;
        gameUI.clearRoomInviteUrl();
      }
    } finally {
      isAutoJoiningInvite = false;
    }
  }

  $effect(() => {
    const targetRoomId = gameUI.pendingInviteRoomId;
    if (!targetRoomId || isAutoJoiningInvite) return;
    isAutoJoiningInvite = true;
    void attemptInviteAutoJoin(targetRoomId);
  });

  async function enterJoinedRoom(room: RoomInfo, password?: string): Promise<boolean> {
    const ok = await gameApp.joinRoom(room.id, password);
    if (ok) {
      gameUI.navigateTo('IN_GAME');
      gameUI.clearModalStack();
      gameUI.openModal('TEAM_SELECT');
      pendingRankedInviteRoomId = null;
      gameUI.clearRoomInviteUrl();
      return true;
    }
    return false;
  }

  async function handleJoinRoom(room: RoomInfo) {
    soundFX.playUIClick();
    if (room.roomType === 'ranked' && !userProfile.canJoinRanked) {
      gameUI.lobbyError =
        'Las salas RANKED requieren una cuenta verificada. Regístrate o inicia sesión para competir por ELO.';
      return;
    }
    gameUI.lobbyError = null;
    if (room.isPrivate) {
      gameUI.pendingPasswordRoom = room;
      passwordInput = '';
      passwordError = '';
      gameUI.openModal('PASSWORD_PROMPT');
      return;
    }
    const ok = await enterJoinedRoom(room);
    if (!ok) {
      gameUI.lobbyError = gameApp.lastJoinError || 'No se pudo entrar a la sala seleccionada.';
    }
  }

  async function handleConfirmPassword() {
    if (!gameUI.pendingPasswordRoom) return;
    const room = gameUI.pendingPasswordRoom;
    const ok = await enterJoinedRoom(room, passwordInput);
    if (ok) {
      passwordError = '';
      gameUI.closeModal();
    } else {
      passwordError = gameApp.lastJoinError || 'Contraseña incorrecta.';
    }
  }

  type DisconnectKind = NonNullable<typeof gameUI.roomDisconnectNotice>['kind'];

  function getDisconnectBadgeLabel(kind: DisconnectKind): string {
    if (kind === 'banned' || kind === 'banned_join') return 'BAN DE SALA';
    if (kind === 'kicked') return 'EXPULSIÓN';
    if (kind === 'closed') return 'SALA CERRADA';
    return 'DESCONEXIÓN';
  }

  function getDisconnectVariant(kind: DisconnectKind): 'ban' | 'kick' | 'closed' {
    if (kind === 'banned' || kind === 'banned_join') return 'ban';
    if (kind === 'kicked') return 'kick';
    return 'closed';
  }

  function dismissRoomDisconnectNotice() {
    soundFX.playUIClick();
    gameUI.clearRoomDisconnectNotice();
  }

  function handleLobbyWindowKeyDown(e: KeyboardEvent) {
    if (e.key === 'Escape' && gameUI.roomDisconnectNotice) {
      e.preventDefault();
      dismissRoomDisconnectNotice();
    }
  }
</script>

<svelte:window onkeydown={handleLobbyWindowKeyDown} />

<div class="lobby-root">
  <LobbyTopBar
    onOpenTutorial={() => (showTutorial = true)}
    onGoCreateAccount={goCreateAccount}
    onToggleMobileChat={() => chatStore.toggleMobileDrawer()}
    averagePingMs={averageLobbyPing}
  />

  {#if gameUI.lobbyError}
    <div class="lobby-error-banner" role="alert">
      <span class="err-msg">{gameUI.lobbyError}</span>
      <div class="err-actions">
        {#if userProfile.isGuest || pendingRankedInviteRoomId}
          <button type="button" class="err-login-btn" onclick={goCreateAccount}>
            Crear cuenta / Iniciar sesión
          </button>
        {/if}
        <button
          type="button"
          class="err-dismiss-btn"
          aria-label="Cerrar aviso"
          onclick={() => {
            gameUI.lobbyError = null;
            pendingRankedInviteRoomId = null;
          }}
        >
          ✕
        </button>
      </div>
    </div>
  {/if}

  <div class="lobby-hub-shell" class:chat-collapsed={!chatStore.isLobbyDockOpen}>
    <LobbyMobileRail />
    <main class="hub-main">
      {#if gameUI.activeLobbyTab === 'play'}
        <div class="fifa-play-grid">
          <!-- HERO TILE: Explorador de Salas -->
          <section class="hero-rooms-tile" aria-label="Explorador de salas">
            <header class="rooms-toolbar">
              <div class="rooms-heading">
                <span class="hero-kicker">MULTIJUGADOR EN TIEMPO REAL</span>
                <h1 class="hero-title">EXPLORADOR DE SALAS</h1>
              </div>

              <div class="rooms-controls">
                <input
                  type="search"
                  class="room-search-input"
                  placeholder="Buscar sala..."
                  value={searchDraft}
                  oninput={handleSearchInput}
                />
                <button
                  type="button"
                  class="toolbar-btn quick-play-btn"
                  title="Unirse a la mejor sala disponible"
                  onclick={handleQuickPlay}
                >
                  ⚡ Rápida
                </button>
                <button type="button" class="toolbar-btn refresh-btn" aria-label="Actualizar salas" onclick={handleRefreshRooms}>
                  <span class="refresh-ico" aria-hidden="true">↻</span>
                  <span class="refresh-lbl">Actualizar</span>
                </button>
                <button
                  type="button"
                  class="toolbar-btn create-room-btn"
                  onclick={() => {
                    soundFX.playUIClick();
                    gameUI.navigateTo('ROOM_CREATOR');
                  }}
                >
                  + Crear
                </button>
              </div>
            </header>

            <div class="room-filter-row" role="tablist" aria-label="Filtrar salas">
              <button
                type="button"
                role="tab"
                aria-selected={roomFilterChip === 'all'}
                class="rf-chip"
                class:is-active={roomFilterChip === 'all'}
                onclick={() => (roomFilterChip = 'all')}
              >
                Todas ({gameUI.filteredRooms.length})
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={roomFilterChip === 'ranked'}
                class="rf-chip"
                class:is-active={roomFilterChip === 'ranked'}
                onclick={() => (roomFilterChip = 'ranked')}
              >
                Ranked
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={roomFilterChip === 'open'}
                class="rf-chip"
                class:is-active={roomFilterChip === 'open'}
                onclick={() => (roomFilterChip = 'open')}
              >
                Abiertas
              </button>
              <span class="rf-region-pill" title="Región y ping actual">
                {chatStore.globalRegion} · {averageLobbyPing && averageLobbyPing > 0 ? `${averageLobbyPing}ms` : `${gameUI.onlineUsersCount} en línea`}
              </span>
            </div>

            <div class="rooms-list custom-scrollbar">
              {#if visibleLobbyRooms.length === 0}
                <div class="rooms-empty">
                  <p>No hay salas activas con ese filtro ahora mismo.</p>
                  <button
                    type="button"
                    class="toolbar-btn create-room-btn"
                    onclick={() => {
                      soundFX.playUIClick();
                      gameUI.navigateTo('ROOM_CREATOR');
                    }}
                  >
                    Crear la primera sala
                  </button>
                </div>
              {:else}
                {#each visibleLobbyRooms as room (room.id)}
                  {@const tier = getPingTier(room.ping)}
                  <button
                    type="button"
                    class="room-row-card"
                    class:is-ranked={room.roomType === 'ranked'}
                    onmouseenter={() => handleRoomHover(room.id)}
                    onfocus={() => handleRoomHover(room.id)}
                    onclick={() => handleJoinRoom(room)}
                  >
                    <span class="room-flag-cell">
                      <CountryFlagSvg code={room.countryCode || 'UN'} size={20} />
                    </span>
                    <span class="room-name">{room.name}</span>
                    <div class="room-badges">
                      {#if room.roomType === 'ranked'}
                        <span class="mode-tag ranked">RANKED</span>
                      {:else}
                        <span class="mode-tag casual">CASUAL</span>
                      {/if}
                      {#if room.isPrivate}
                        <span class="mode-tag locked">PRIVADA</span>
                      {/if}
                      {#if room.stadium}
                        <span class="mode-tag stadium">{room.stadium}</span>
                      {/if}
                    </div>

                    <div class="room-meta-col">
                      <span class="room-players">{room.playersCount ?? 0}/{room.maxPlayers ?? 0}</span>
                      <span class="ping-pill ping-{tier}">
                        {room.ping > 0 ? `${room.ping} ms` : 'Midiendo...'}
                      </span>
                      <span class="join-cue" aria-hidden="true">Unirse ›</span>
                    </div>
                  </button>
                {/each}
              {/if}
            </div>
          </section>

          <!-- SECONDARY ASYMMETRIC COLUMN -->
          <div class="secondary-tiles-col custom-scrollbar" data-mobile-panel={mobileRightPanel}>
            <div class="mobile-right-switch" role="tablist" aria-label="Panel secundario móvil">
              <button
                type="button"
                role="tab"
                aria-selected={mobileRightPanel === 'missions'}
                class="mrs-btn"
                class:is-active={mobileRightPanel === 'missions'}
                onclick={() => {
                  soundFX.playUIClick();
                  mobileRightPanel = 'missions';
                }}
              >
                Misiones{#if claimableMissionsCount > 0}<span class="mrs-dot">{claimableMissionsCount}</span>{/if}
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={mobileRightPanel === 'summary'}
                class="mrs-btn"
                class:is-active={mobileRightPanel === 'summary'}
                onclick={() => {
                  soundFX.playUIClick();
                  mobileRightPanel = 'summary';
                }}
              >
                Resumen · Top
              </button>
            </div>

            <div class="sec-missions-wrap">
              <LobbyDailyMissionsTile onGoCreateAccount={goCreateAccount} />
            </div>

            <!-- Modos Solo Quick Tile -->
            <section class="fifa-side-card" aria-label="Accesos rápidos de juego solo">
              <div class="side-card-head">
                <span class="side-kicker">MODOS EN SOLITARIO</span>
                <button
                  type="button"
                  class="link-btn"
                  onclick={() => {
                    soundFX.playUIClick();
                    gameUI.activeLobbyTab = 'solo';
                  }}
                >
                  Ver todos →
                </button>
              </div>
              <div class="solo-mini-grid">
                <button
                  type="button"
                  class="solo-mini-tile is-ready"
                  onclick={() => {
                    soundFX.playUIClick();
                    gameUI.enterPracticeMode();
                  }}
                >
                  <strong>Entrenamiento</strong>
                  <span>Cancha libre</span>
                </button>
                <div class="solo-mini-tile is-soon">
                  <strong>Modo Historia</strong>
                  <span class="soon-pill">Próximamente</span>
                </div>
                <div class="solo-mini-tile is-soon">
                  <strong>Modo Carrera</strong>
                  <span class="soon-pill">Próximamente</span>
                </div>
              </div>
            </section>

            <!-- Destacado de Tienda + Top Ranking -->
            <div class="bottom-tiles-split">
              <button
                type="button"
                class="featured-shop-tile custom-scrollbar"
                style:border-color={featuredItem.accent}
                onclick={() => {
                  soundFX.playUIClick();
                  gameUI.activeLobbyTab = 'shop';
                }}
              >
                <span class="feat-kicker" style:color={featuredRarity.color}>
                  DESTACADO · {featuredItem.category}
                </span>
                <strong class="feat-title">{featuredItem.title}</strong>
                <span class="feat-sub">{featuredItem.subtitle}</span>
                <span class="feat-cta">Ir a TIENDA →</span>
              </button>

              <section class="mini-ranking-tile custom-scrollbar" aria-label="Resumen Ranking">
                <div class="mini-rank-head">
                  <strong>TOP RANKING</strong>
                  <div class="mini-rank-tabs">
                    <button
                      type="button"
                      class:is-active={userProfile.leaderboardCategory === 'elo'}
                      onclick={() => selectRankingCategory('elo')}
                    >
                      ELO
                    </button>
                    <button
                      type="button"
                      class:is-active={userProfile.leaderboardCategory === 'goals'}
                      onclick={() => selectRankingCategory('goals')}
                    >
                      Goles
                    </button>
                  </div>
                </div>

                {#if isRankingPreviewLoading}
                  <div class="rank-skeleton-row"></div>
                  <div class="rank-skeleton-row"></div>
                {:else if rankingPreviewList.length === 0}
                  <span class="mini-rank-empty">Sin partidas Ranked aún.</span>
                {:else}
                  {#each rankingPreviewList as row (row.playerId)}
                    <div class="mini-rank-row">
                      <span>#{row.position} {row.username}</span>
                      <strong>{row.metricValue}</strong>
                    </div>
                  {/each}
                {/if}
              </section>
            </div>

            <!-- Mobile 1-tap quick training CTA pinned bottom -->
            <div class="mobile-solo-strip">
              <button
                type="button"
                class="mss-train-btn"
                onclick={() => {
                  soundFX.playUIClick();
                  gameUI.enterPracticeMode();
                }}
              >
                ⚽ Práctica libre
              </button>
            </div>
          </div>
        </div>
      {:else if gameUI.activeLobbyTab === 'solo'}
        <LobbySoloModesView />
      {:else if gameUI.activeLobbyTab === 'ranking'}
        <LobbyRankingView onGoCreateAccount={goCreateAccount} />
      {:else if gameUI.activeLobbyTab === 'replays'}
        <LobbyReplaysView />
      {:else if gameUI.activeLobbyTab === 'shop'}
        <ShopView />
      {:else if gameUI.activeLobbyTab === 'club'}
        <ClubView />
      {/if}
    </main>

    <!-- DOCK LATERAL DE CHAT -->
    <aside class="lobby-chat-dock" class:is-collapsed={!chatStore.isLobbyDockOpen} aria-label="Panel de chat">
      <div class="dock-toggle-bar">
        <button
          type="button"
          class="dock-collapse-btn"
          onclick={() => {
            soundFX.playUIClick();
            chatStore.toggleLobbyDock();
          }}
          title={chatStore.isLobbyDockOpen ? 'Contraer chat' : 'Expandir chat'}
        >
          {chatStore.isLobbyDockOpen ? 'Chat ▸' : '◂ Chat'}
        </button>
      </div>
      {#if chatStore.isLobbyDockOpen}
        <div class="dock-chat-inner">
          <UnifiedChat />
        </div>
      {/if}
    </aside>
  </div>

  <SocialDrawer />

  <!-- MOBILE CHAT DRAWER -->
  {#if chatStore.isMobileLobbyDrawerOpen}
    <div
      class="mobile-chat-backdrop"
      role="presentation"
      onclick={(e) => {
        if (e.target === e.currentTarget) chatStore.toggleMobileDrawer(false);
      }}
    >
      <div class="mobile-chat-drawer">
        <div class="drawer-head">
          <strong>CHAT LEGACYX</strong>
          <button type="button" aria-label="Cerrar chat" onclick={() => chatStore.toggleMobileDrawer(false)}>✕</button>
        </div>
        <div class="drawer-body">
          <UnifiedChat />
        </div>
      </div>
    </div>
  {/if}

  <TutorialModal isOpen={showTutorial} onClose={dismissTutorial} />

  <!-- PASSWORD PROMPT MODAL -->
  {#if gameUI.activeModal === 'PASSWORD_PROMPT' && gameUI.pendingPasswordRoom}
    <div class="modal-backdrop" role="presentation">
      <div class="password-modal-card">
        <h3 class="modal-title">SALA PRIVADA</h3>
        <p class="modal-sub">
          Introduce la clave de acceso para <strong>{gameUI.pendingPasswordRoom.name}</strong>:
        </p>

        <input
          type="password"
          class="modal-password-input"
          placeholder="Contraseña de la sala..."
          bind:value={passwordInput}
          onkeydown={(e) => e.key === 'Enter' && handleConfirmPassword()}
        />

        {#if passwordError}
          <p class="error-msg">{passwordError}</p>
        {/if}

        <div class="modal-actions">
          <button type="button" class="modal-cancel-btn" onclick={() => gameUI.closeModal()}>
            CANCELAR
          </button>
          <button type="button" class="modal-submit-btn" onclick={handleConfirmPassword}>
            ENTRAR
          </button>
        </div>
      </div>
    </div>
  {/if}

  <!-- ROOM DISCONNECT / KICK / BAN / CLOSED MODAL -->
  {#if gameUI.roomDisconnectNotice}
    {@const notice = gameUI.roomDisconnectNotice}
    {@const variant = getDisconnectVariant(notice.kind)}
    <div
      class="modal-backdrop disconnect-backdrop"
      role="presentation"
      onclick={(e) => {
        if (e.target === e.currentTarget) dismissRoomDisconnectNotice();
      }}
    >
      <div
        id="room-disconnect-modal"
        class="disconnect-modal-card variant-{variant}"
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="disconnect-modal-title"
        aria-describedby="disconnect-modal-message"
      >
        <div class="disconnect-top-bar" aria-hidden="true"></div>
        <span class="disconnect-kind-chip">{getDisconnectBadgeLabel(notice.kind)}</span>

        {#if notice.roomName}
          <div class="disconnect-room-pill">
            <span class="room-pill-label">SALA</span>
            <strong class="room-pill-name">{notice.roomName}</strong>
          </div>
        {/if}

        <h3 id="disconnect-modal-title" class="disconnect-title">{notice.title}</h3>
        <p id="disconnect-modal-message" class="disconnect-message">{notice.message}</p>

        <button type="button" class="disconnect-confirm-btn" onclick={dismissRoomDisconnectNotice}>
          ENTENDIDO
        </button>
      </div>
    </div>
  {/if}
</div>

<style>
  .lobby-root {
    position: fixed;
    inset: 0;
    z-index: 10;
    width: 100%;
    height: 100dvh;
    padding: 0.75rem 1rem;
    box-sizing: border-box;
    background-color: #0b111e;
    background: radial-gradient(circle at 50% 18%, #111a2e 0%, #070b14 100%);
    pointer-events: auto;
    user-select: none;
    overflow: hidden;
    display: flex;
    flex-direction: column;
    gap: 10px;
  }

  .lobby-error-banner {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 10px;
    padding: 8px 12px;
    border-radius: 10px;
    background: rgba(127, 29, 29, 0.85);
    border: 1px solid rgba(248, 113, 113, 0.6);
    color: #fee2e2;
    font-size: 0.8rem;
  }

  .err-actions {
    display: flex;
    align-items: center;
    gap: 8px;
  }

  .err-login-btn {
    padding: 5px 10px;
    border-radius: 7px;
    border: 1px solid #ffd700;
    background: rgba(250, 204, 21, 0.16);
    color: #fef08a;
    font-size: 0.74rem;
    font-weight: 800;
    cursor: pointer;
    white-space: nowrap;
    flex-shrink: 0;
  }

  .err-dismiss-btn {
    background: none;
    border: none;
    color: #fecaca;
    cursor: pointer;
    font-size: 0.9rem;
  }

  .lobby-hub-shell {
    flex: 1;
    min-height: 0;
    display: grid;
    grid-template-columns: minmax(0, 1fr) 320px;
    gap: 12px;
  }

  .lobby-hub-shell.chat-collapsed {
    grid-template-columns: minmax(0, 1fr) 74px;
  }

  .hub-main {
    min-width: 0;
    min-height: 0;
    display: flex;
    flex-direction: column;
  }

  .fifa-play-grid {
    flex: 1;
    min-height: 0;
    display: grid;
    grid-template-columns: minmax(0, 1.35fr) minmax(0, 1fr);
    gap: 12px;
  }

  .hero-rooms-tile {
    background: rgba(10, 16, 26, 0.96);
    border: 1px solid rgba(56, 189, 248, 0.28);
    border-radius: 12px;
    padding: 12px 14px;
    display: flex;
    flex-direction: column;
    gap: 10px;
    min-height: 0;
  }

  .rooms-toolbar {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 10px;
    flex-wrap: wrap;
  }

  .hero-kicker {
    display: block;
    font-size: 0.65rem;
    font-weight: 800;
    letter-spacing: 0.08em;
    color: #00e5ff;
  }

  .hero-title {
    margin: 2px 0 0;
    font-size: 1.05rem;
    font-weight: 900;
    color: #f8fafc;
  }

  .rooms-controls {
    display: flex;
    align-items: center;
    gap: 6px;
    flex-wrap: wrap;
  }

  .room-search-input {
    padding: 6px 10px;
    border-radius: 8px;
    border: 1px solid rgba(148, 163, 184, 0.3);
    background: #0f172a;
    color: #f8fafc;
    font-size: 0.78rem;
    width: 150px;
  }

  .toolbar-btn {
    padding: 6px 11px;
    border-radius: 8px;
    border: 1px solid rgba(148, 163, 184, 0.3);
    background: rgba(15, 23, 42, 0.9);
    color: #cbd5e1;
    font-size: 0.76rem;
    font-weight: 800;
    cursor: pointer;
  }

  .create-room-btn {
    border-color: #00e5ff;
    background: rgba(0, 229, 255, 0.16);
    color: #e0f2fe;
  }

  .quick-play-btn {
    border-color: rgba(34, 197, 94, 0.6);
    background: rgba(34, 197, 94, 0.16);
    color: #86efac;
  }

  .room-filter-row {
    display: flex;
    align-items: center;
    gap: 5px;
    flex-shrink: 0;
  }

  .rf-region-pill {
    display: none;
  }

  .rf-chip {
    padding: 3px 9px;
    border-radius: 999px;
    border: 1px solid rgba(148, 163, 184, 0.24);
    background: rgba(15, 23, 42, 0.85);
    color: #94a3b8;
    font-size: 0.68rem;
    font-weight: 800;
    cursor: pointer;
    white-space: nowrap;
    touch-action: manipulation;
  }

  .rf-chip.is-active {
    border-color: #00e5ff;
    background: rgba(0, 229, 255, 0.14);
    color: #00e5ff;
  }

  .rooms-list {
    flex: 1;
    min-height: 0;
    overflow-y: auto;
    touch-action: pan-y;
    display: flex;
    flex-direction: column;
    gap: 7px;
  }

  .refresh-ico {
    display: none;
  }

  .join-cue {
    font-size: 0.68rem;
    font-weight: 800;
    color: #38bdf8;
    white-space: nowrap;
    padding: 4px 8px;
    min-height: 28px;
    box-sizing: border-box;
    display: inline-flex;
    align-items: center;
    border-radius: 6px;
    background: rgba(56, 189, 248, 0.12);
    border: 1px solid rgba(56, 189, 248, 0.32);
  }

  .rooms-empty {
    margin: auto;
    text-align: center;
    color: #94a3b8;
    font-size: 0.82rem;
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 10px;
  }

  .room-row-card {
    display: grid;
    grid-template-columns: auto minmax(0, 1fr) auto;
    grid-template-rows: auto auto;
    align-items: center;
    column-gap: 10px;
    row-gap: 3px;
    padding: 10px 12px;
    border-radius: 10px;
    border: 1px solid rgba(148, 163, 184, 0.18);
    background: rgba(15, 23, 42, 0.85);
    color: #f8fafc;
    cursor: pointer;
    text-align: left;
    flex-shrink: 0;
  }

  .room-row-card:hover {
    border-color: rgba(0, 229, 255, 0.55);
    background: rgba(20, 30, 52, 0.95);
  }

  .room-row-card.is-ranked {
    border-color: rgba(255, 215, 0, 0.35);
  }

  .room-flag-cell {
    grid-column: 1;
    grid-row: 1 / 3;
    display: inline-flex;
    align-items: center;
  }

  .room-name {
    grid-column: 2;
    grid-row: 1;
    min-width: 0;
    font-size: 0.86rem;
    font-weight: 800;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .room-badges {
    grid-column: 2;
    grid-row: 2;
    display: flex;
    align-items: center;
    gap: 5px;
    flex-wrap: nowrap;
    min-width: 0;
    overflow: hidden;
  }

  .room-meta-col {
    grid-column: 3;
    grid-row: 1 / 3;
    display: flex;
    align-items: center;
    gap: 8px;
    flex-shrink: 0;
  }

  .mode-tag {
    font-size: 0.64rem;
    font-weight: 900;
    padding: 2px 6px;
    border-radius: 999px;
    white-space: nowrap;
    flex-shrink: 0;
  }

  .mode-tag.ranked {
    background: rgba(255, 215, 0, 0.16);
    color: #fde047;
    border: 1px solid rgba(255, 215, 0, 0.45);
  }

  .mode-tag.casual {
    background: rgba(56, 189, 248, 0.14);
    color: #7dd3fc;
  }

  .mode-tag.locked {
    background: rgba(244, 63, 94, 0.16);
    color: #fda4af;
  }

  .mode-tag.stadium {
    background: rgba(148, 163, 184, 0.14);
    color: #b6c5d8;
    text-transform: uppercase;
    flex-shrink: 1;
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .room-meta-col {
    display: flex;
    align-items: center;
    gap: 8px;
    flex-shrink: 0;
  }

  .room-players {
    font-size: 0.78rem;
    font-weight: 800;
    color: #cbd5e1;
  }

  .ping-pill {
    font-size: 0.72rem;
    font-weight: 800;
    padding: 3px 7px;
    border-radius: 999px;
    background: rgba(15, 23, 42, 0.9);
  }

  .ping-optimal {
    color: #4ade80;
  }

  .ping-good {
    color: #facc15;
  }

  .ping-high {
    color: #f87171;
  }

  .ping-pending {
    color: #94a3b8;
  }

  .secondary-tiles-col {
    display: flex;
    flex-direction: column;
    gap: 8px;
    min-height: 0;
    overflow-y: auto;
    touch-action: pan-y;
  }

  .mobile-right-switch,
  .mobile-solo-strip {
    display: none;
  }

  .sec-missions-wrap {
    display: flex;
    flex-direction: column;
  }

  .fifa-side-card {
    background: rgba(10, 16, 26, 0.96);
    border: 1px solid rgba(56, 189, 248, 0.22);
    border-radius: 12px;
    padding: 8px 10px;
    display: flex;
    flex-direction: column;
    gap: 6px;
  }

  .side-card-head {
    display: flex;
    justify-content: space-between;
    align-items: center;
  }

  .side-kicker {
    font-size: 0.68rem;
    font-weight: 900;
    color: #38bdf8;
    letter-spacing: 0.06em;
  }

  .link-btn {
    background: none;
    border: none;
    color: #94a3b8;
    font-size: 0.72rem;
    font-weight: 700;
    cursor: pointer;
  }

  .solo-mini-grid {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: 6px;
  }

  .solo-mini-tile {
    padding: 8px;
    border-radius: 8px;
    background: rgba(15, 23, 42, 0.85);
    border: 1px solid rgba(148, 163, 184, 0.18);
    display: flex;
    flex-direction: column;
    gap: 3px;
    text-align: left;
    color: #e2e8f0;
    min-width: 0;
    overflow: hidden;
  }

  .solo-mini-tile.is-ready {
    border-color: rgba(0, 229, 255, 0.45);
    cursor: pointer;
  }

  .solo-mini-tile strong {
    font-size: 0.76rem;
  }

  .solo-mini-tile span {
    font-size: 0.68rem;
    color: #94a3b8;
  }

  .soon-pill {
    color: #fde047 !important;
    font-weight: 800;
  }

  .bottom-tiles-split {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 8px;
  }

  .featured-shop-tile,
  .mini-ranking-tile {
    background: rgba(10, 16, 26, 0.96);
    border: 1px solid rgba(148, 163, 184, 0.24);
    border-radius: 12px;
    padding: 8px 10px;
    display: flex;
    flex-direction: column;
    gap: 4px;
    text-align: left;
    color: #f8fafc;
  }

  .featured-shop-tile {
    cursor: pointer;
  }

  .feat-kicker {
    font-size: 0.64rem;
    font-weight: 900;
    letter-spacing: 0.06em;
  }

  .feat-title {
    font-size: 0.84rem;
  }

  .feat-sub {
    font-size: 0.7rem;
    color: #94a3b8;
    flex: 1;
  }

  .feat-cta {
    display: inline-flex;
    align-items: center;
    align-self: flex-start;
    min-height: 28px;
    padding: 4px 10px;
    border-radius: 7px;
    border: 1px solid rgba(0, 229, 255, 0.45);
    background: rgba(0, 229, 255, 0.12);
    font-size: 0.72rem;
    font-weight: 800;
    color: #00e5ff;
  }

  .mini-rank-head {
    display: flex;
    justify-content: space-between;
    align-items: center;
    font-size: 0.74rem;
  }

  .mini-rank-tabs {
    display: flex;
    gap: 4px;
  }

  .mini-rank-tabs button {
    padding: 2px 6px;
    font-size: 0.66rem;
    font-weight: 800;
    border-radius: 5px;
    border: 1px solid rgba(148, 163, 184, 0.25);
    background: transparent;
    color: #94a3b8;
    cursor: pointer;
  }

  .mini-rank-tabs button.is-active {
    border-color: #00e5ff;
    color: #00e5ff;
  }

  .rank-skeleton-row {
    height: 18px;
    border-radius: 4px;
    background: rgba(30, 41, 59, 0.7);
  }

  .mini-rank-empty {
    font-size: 0.72rem;
    color: #64748b;
  }

  .mini-rank-row {
    display: flex;
    justify-content: space-between;
    font-size: 0.72rem;
    color: #cbd5e1;
  }

  .mini-rank-row strong {
    color: #00e5ff;
  }

  .lobby-chat-dock {
    background: rgba(10, 16, 26, 0.96);
    border: 1px solid rgba(56, 189, 248, 0.24);
    border-radius: 12px;
    display: flex;
    flex-direction: column;
    min-height: 0;
    overflow: hidden;
  }

  .dock-toggle-bar {
    padding: 6px 8px;
    border-bottom: 1px solid rgba(255, 255, 255, 0.06);
    display: flex;
    justify-content: flex-end;
  }

  .dock-collapse-btn {
    padding: 3px 8px;
    border-radius: 6px;
    border: 1px solid rgba(148, 163, 184, 0.25);
    background: rgba(15, 23, 42, 0.9);
    color: #94a3b8;
    font-size: 0.7rem;
    font-weight: 800;
    cursor: pointer;
  }

  .dock-chat-inner {
    flex: 1;
    min-height: 0;
    display: flex;
    flex-direction: column;
  }

  .mobile-chat-backdrop {
    position: fixed;
    inset: 0;
    z-index: 80;
    background: rgba(3, 7, 15, 0.85);
    display: flex;
    justify-content: flex-end;
  }

  .mobile-chat-drawer {
    width: min(360px, 92vw);
    height: 100%;
    height: 100dvh;
    max-height: 100dvh;
    box-sizing: border-box;
    background: #0a101a;
    border-left: 1px solid rgba(0, 229, 255, 0.35);
    display: flex;
    flex-direction: column;
    padding: max(8px, var(--sat, 0px)) max(10px, var(--sar, 0px)) max(8px, var(--sab, 0px)) 10px;
    gap: 6px;
  }

  .drawer-head {
    display: flex;
    justify-content: space-between;
    align-items: center;
    color: #f8fafc;
    font-size: 0.84rem;
  }

  .drawer-head button {
    background: rgba(15, 23, 42, 0.8);
    border: 1px solid rgba(148, 163, 184, 0.3);
    border-radius: 7px;
    min-width: 36px;
    min-height: 36px;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    color: #cbd5e1;
    font-size: 1rem;
    cursor: pointer;
    touch-action: manipulation;
  }

  .drawer-body {
    flex: 1;
    min-height: 0;
    display: flex;
    flex-direction: column;
  }

  .modal-backdrop {
    position: fixed;
    inset: 0;
    z-index: 90;
    background: rgba(3, 7, 15, 0.86);
    display: flex;
    align-items: center;
    justify-content: center;
    padding: 16px;
  }

  .password-modal-card,
  .disconnect-modal-card {
    width: min(400px, 92vw);
    max-height: 92dvh;
    overflow-y: auto;
    touch-action: pan-y;
    box-sizing: border-box;
    background: #0d1524;
    border: 1px solid rgba(0, 229, 255, 0.4);
    border-radius: 12px;
    padding: 18px;
    display: flex;
    flex-direction: column;
    gap: 10px;
    color: #f8fafc;
  }

  .modal-title {
    margin: 0;
    font-size: 1rem;
    color: #00e5ff;
  }

  .modal-sub {
    margin: 0;
    font-size: 0.82rem;
    color: #cbd5e1;
  }

  .modal-password-input {
    padding: 9px 11px;
    border-radius: 8px;
    border: 1px solid rgba(148, 163, 184, 0.35);
    background: #09101c;
    color: #f8fafc;
  }

  .error-msg {
    margin: 0;
    font-size: 0.78rem;
    color: #fca5a5;
  }

  .modal-actions {
    display: flex;
    justify-content: flex-end;
    gap: 8px;
  }

  .modal-cancel-btn,
  .modal-submit-btn,
  .disconnect-confirm-btn {
    padding: 8px 14px;
    border-radius: 8px;
    font-size: 0.78rem;
    font-weight: 800;
    cursor: pointer;
  }

  .modal-cancel-btn {
    border: 1px solid rgba(148, 163, 184, 0.35);
    background: transparent;
    color: #cbd5e1;
  }

  .modal-submit-btn,
  .disconnect-confirm-btn {
    border: 1px solid #00e5ff;
    background: rgba(0, 229, 255, 0.2);
    color: #e0f2fe;
  }

  .disconnect-top-bar {
    height: 3px;
    border-radius: 2px;
    background: #00e5ff;
  }

  .disconnect-kind-chip {
    align-self: flex-start;
    font-size: 0.68rem;
    font-weight: 900;
    padding: 3px 8px;
    border-radius: 999px;
    background: rgba(239, 68, 68, 0.18);
    color: #fca5a5;
  }

  .disconnect-room-pill {
    display: inline-flex;
    gap: 6px;
    font-size: 0.76rem;
    color: #94a3b8;
  }

  .disconnect-title {
    margin: 0;
    font-size: 1rem;
  }

  .disconnect-message {
    margin: 0;
    font-size: 0.82rem;
    color: #cbd5e1;
  }

  @supports not selector(::-webkit-scrollbar) {
    :global(.custom-scrollbar) {
      scrollbar-width: thin;
      scrollbar-color: rgba(0, 229, 255, 0.35) transparent;
    }
  }

  :global(.custom-scrollbar::-webkit-scrollbar) {
    width: 4px;
    height: 4px;
  }

  :global(.custom-scrollbar::-webkit-scrollbar-thumb) {
    background: rgba(0, 229, 255, 0.35);
    border-radius: 999px;
  }

  :global(.custom-scrollbar::-webkit-scrollbar-button) {
    display: none;
    width: 0;
    height: 0;
  }

  @media (max-width: 960px) and (max-height: 540px),
    (max-width: 960px),
    (max-height: 500px) and (pointer: coarse) {
    .lobby-root {
      padding: max(4px, var(--sat, 0px)) max(6px, var(--sar, 0px)) max(4px, var(--sab, 0px)) max(6px, var(--sal, 0px));
      gap: 6px;
    }
    .lobby-error-banner {
      padding: 5px 10px;
      font-size: 0.72rem;
      flex-wrap: wrap;
    }
    .lobby-hub-shell,
    .lobby-hub-shell.chat-collapsed {
      grid-template-columns: 56px minmax(0, 1fr);
      gap: 6px;
    }
    .lobby-chat-dock {
      display: none;
    }
    .fifa-play-grid {
      grid-template-columns: minmax(0, 1.48fr) minmax(0, 1fr);
      gap: 8px;
      overflow: hidden;
    }
    .hero-rooms-tile {
      padding: 8px 10px;
      gap: 5px;
      border-radius: 10px;
    }
    .rooms-toolbar {
      flex-wrap: nowrap;
      gap: 5px;
    }
    .rooms-heading {
      display: none;
    }
    .rooms-controls {
      flex: 1 1 auto;
      min-width: 0;
      flex-wrap: nowrap;
      justify-content: flex-end;
      gap: 5px;
    }
    .room-search-input {
      flex: 1 1 auto;
      min-width: 110px;
      max-width: 240px;
      width: auto;
      min-height: 32px;
      padding: 4px 9px;
      font-size: 0.72rem;
      box-sizing: border-box;
    }
    .toolbar-btn {
      min-height: 32px;
      padding: 4px 8px;
      font-size: 0.7rem;
      white-space: nowrap;
      flex-shrink: 0;
      touch-action: manipulation;
    }
    .refresh-btn {
      min-width: 34px;
      min-height: 34px;
      padding: 4px 7px;
    }
    .refresh-ico {
      display: inline;
      font-size: 0.88rem;
    }
    .refresh-lbl {
      display: none;
    }
    .rf-chip {
      min-height: 30px;
      padding: 3px 10px;
      font-size: 0.68rem;
    }
    .rooms-list {
      gap: 5px;
      padding-bottom: 10px;
      -webkit-mask-image: linear-gradient(to bottom, #000 0%, #000 90%, transparent 100%);
      mask-image: linear-gradient(to bottom, #000 0%, #000 90%, transparent 100%);
    }
    .room-row-card {
      padding: 6px 9px;
      min-height: 44px;
      gap: 8px;
      border-radius: 8px;
    }
    .room-name {
      font-size: 0.78rem;
    }
    .mode-tag {
      font-size: 0.58rem;
      padding: 1px 5px;
    }
    .room-players,
    .ping-pill,
    .join-cue {
      font-size: 0.68rem;
    }
    .secondary-tiles-col {
      overflow: hidden;
      gap: 6px;
    }
    .mobile-right-switch {
      display: flex;
      gap: 5px;
      flex-shrink: 0;
    }
    .mrs-btn {
      flex: 1;
      min-width: 0;
      min-height: 32px;
      padding: 4px 8px;
      border-radius: 7px;
      border: 1px solid rgba(148, 163, 184, 0.24);
      background: rgba(15, 23, 42, 0.85);
      color: #b6c5d8;
      font-size: 0.7rem;
      font-weight: 800;
      cursor: pointer;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      gap: 5px;
      white-space: nowrap;
      touch-action: manipulation;
    }
    .mrs-btn.is-active {
      border-color: #00e5ff;
      background: rgba(0, 229, 255, 0.14);
      color: #00e5ff;
    }
    .mrs-dot {
      min-width: 15px;
      height: 15px;
      padding: 0 3px;
      border-radius: 999px;
      background: #ffd700;
      color: #09101c;
      font-size: 0.62rem;
      font-weight: 900;
      display: inline-flex;
      align-items: center;
      justify-content: center;
    }
    .fifa-side-card {
      display: none;
    }
    .secondary-tiles-col[data-mobile-panel='missions'] .sec-missions-wrap {
      flex: 1;
      min-height: 0;
      display: flex;
      flex-direction: column;
    }
    .secondary-tiles-col[data-mobile-panel='missions'] .bottom-tiles-split {
      display: none;
    }
    .secondary-tiles-col[data-mobile-panel='summary'] .sec-missions-wrap {
      display: none;
    }
    .secondary-tiles-col[data-mobile-panel='summary'] .bottom-tiles-split {
      flex: 1;
      min-height: 0;
      display: grid;
      grid-template-columns: minmax(0, 1fr);
      grid-template-rows: auto minmax(0, 1fr);
      gap: 6px;
      overflow: hidden;
    }
    .featured-shop-tile,
    .mini-ranking-tile {
      min-height: 0;
      overflow-y: auto;
      touch-action: pan-y;
      padding: 8px 10px;
    }
    .mobile-solo-strip {
      display: flex;
      flex-shrink: 0;
    }
    .mss-train-btn {
      flex: 1;
      min-height: 36px;
      padding: 7px 12px;
      border-radius: 8px;
      font-size: 0.74rem;
      font-weight: 800;
      cursor: pointer;
      white-space: nowrap;
      border: 1px solid rgba(0, 229, 255, 0.55);
      background: rgba(0, 229, 255, 0.16);
      color: #e0f2fe;
      text-align: center;
      touch-action: manipulation;
    }
  }

  @media (max-width: 780px) {
    .rf-region-pill {
      display: inline-flex;
      align-items: center;
      margin-left: auto;
      min-height: 28px;
      padding: 3px 9px;
      border-radius: 999px;
      background: rgba(15, 23, 42, 0.9);
      border: 1px solid rgba(56, 189, 248, 0.28);
      font-size: 0.66rem;
      font-weight: 800;
      color: #38bdf8;
      white-space: nowrap;
      box-sizing: border-box;
    }
  }

  @media (max-width: 740px) {
    .room-filter-row {
      gap: 4px;
      flex-wrap: nowrap;
      min-width: 0;
      overflow: hidden;
    }
    .rf-chip {
      padding: 3px 7px;
      font-size: 0.65rem;
      min-height: 30px;
    }
    .rf-region-pill {
      padding: 3px 7px;
      font-size: 0.62rem;
      flex-shrink: 1;
      min-width: 0;
      overflow: hidden;
      text-overflow: ellipsis;
    }
    .room-search-input {
      max-width: none;
    }
    .room-row-card {
      padding: 5px 8px;
      column-gap: 6px;
      row-gap: 3px;
      min-height: 0;
    }
    .room-flag-cell {
      grid-column: 1;
      grid-row: 1;
    }
    .room-name {
      grid-column: 2 / 4;
      grid-row: 1;
      font-size: 0.74rem;
    }
    .room-badges {
      grid-column: 1 / 3;
      grid-row: 2;
    }
    .room-meta-col {
      grid-column: 3;
      grid-row: 2;
      gap: 5px;
    }
    .mode-tag.stadium {
      max-width: 96px;
    }
    .join-cue {
      font-size: 0.66rem;
      padding: 3px 8px;
      min-height: 30px;
    }
  }

  @media (max-height: 260px) {
    .drawer-head {
      padding: 2px 0;
      font-size: 0.74rem;
    }
    .drawer-head button {
      min-width: 28px;
      min-height: 28px;
    }
  }

  @media (max-width: 540px) {
    .fifa-play-grid {
      grid-template-columns: 1fr;
      overflow-y: auto;
      touch-action: pan-y;
    }
  }
</style>
