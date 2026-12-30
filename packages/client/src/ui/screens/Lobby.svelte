<script lang="ts">
  import { onDestroy, onMount } from 'svelte';
  import { DEFAULT_BOT_PRACTICE_SETUP, gameUI, type RoomInfo } from '../state/gameUI.svelte.js';
  import { userProfile } from '../state/userProfile.svelte.js';
  import { chatStore } from '../state/ChatStore.svelte.js';
  import { presenceStore } from '../state/PresenceStore.svelte.js';
  import { clubStore } from '../state/ClubStore.svelte.js';
  import {
    getDisconnectBadgeLabel,
    getDisconnectVariant,
    getLobbyPingTier as getPingTier,
    hydrateAuthenticatedLobbySession,
    mapStadiumToAspect
  } from '../state/lobbyAuthHydration.js';
  import { soundFX } from '../../audio/SoundFX.js';
  import { sharedSignaling } from '../../net/SignalingClient.js';
  import { gameApp } from '../../net/GameApp.js';
  import { renderPitchPreviewCanvas, type PitchDesignId } from '../../renderer/pitchDesigns.js';
  import CountryFlagSvg from '../components/CountryFlagSvg.svelte';
  import LobbyTopBar from '../components/LobbyTopBar.svelte';
  import LobbyBottomDock from '../components/LobbyBottomDock.svelte';
  import LobbyTrainingView from '../components/LobbyTrainingView.svelte';
  import LobbyMissionsView from '../components/LobbyMissionsView.svelte';
  import LobbySoloModesView from '../components/LobbySoloModesView.svelte';
  import LobbyRankingView from '../components/LobbyRankingView.svelte';
  import LobbyReplaysView from '../components/LobbyReplaysView.svelte';
  import ShopView from '../components/ShopView.svelte';
  import ClubView from '../components/ClubView.svelte';
  import SocialDrawer from '../components/SocialDrawer.svelte';
  import InboxDrawer from '../components/InboxDrawer.svelte';
  import UnifiedChat from '../components/UnifiedChat.svelte';
  import StatusBanner from '../components/StatusBanner.svelte';
  import GuestUpgradeModal, {
    type GuestUpgradeContext
  } from '../components/GuestUpgradeModal.svelte';
  import LobbyIcons from '../components/LobbyIcons.svelte';
  import { accessibleDialog } from '../actions/accessibleDialog.js';
  import SidebarAdSlot from '../components/ads/SidebarAdSlot.svelte';
  import RewardedCoinsButton from '../components/ads/RewardedCoinsButton.svelte';
  import ReferralWelcomeBanner from '../components/ReferralWelcomeBanner.svelte';
  import { createHorizontalSeparatorHandlers } from '../utils/keyboardWidgets.js';
  import { i18nState } from '../../i18n/locale.svelte.js';
  import { bootstrapGameplayI18n } from '../../i18n/gameplayBootstrap.js';
  bootstrapGameplayI18n();
  import {
    resolveAnalyticsPlatform,
    resolveRoomMode,
    trackEvent
  } from '../../analytics/analytics.js';
  let passwordInput = $state('');
  let passwordError = $state('');
  let pwErrNonce = $state(0);
  let isAutoJoiningInvite = $state(false);
  let pendingRankedInviteRoomId = $state<string | null>(null);
  let searchDraft = $state(gameUI.roomFilterQuery || '');
  let roomFilterChip = $state<'all' | 'ranked' | 'open'>('all');
  let inspectedRoomId = $state<string | null>(null);
  let roomPreviewCanvas = $state<HTMLCanvasElement | null>(null);
  const LOBBY_CHAT_MIN_WIDTH = 340;
  const LOBBY_CHAT_MAX_WIDTH = 640;
  let lobbyChatWidth = $state(420);
  let isResizingLobbyChat = $state(false);
  let guestUpgradeContext = $state<GuestUpgradeContext | null>(null);
  const canDragResizeLobbyChat = $derived(!gameUI.isMobileLayout && !gameUI.hasCoarsePointer);
  const lobbyChatResize = createHorizontalSeparatorHandlers({
    getValue: () => lobbyChatWidth,
    isEnabled: () => canDragResizeLobbyChat,
    min: LOBBY_CHAT_MIN_WIDTH,
    max: LOBBY_CHAT_MAX_WIDTH,
    invertHorizontal: true,
    onChange: (next) => (lobbyChatWidth = next),
    onResizingChange: (active) => (isResizingLobbyChat = active)
  });
  onDestroy(() => lobbyChatResize.destroy());
  const visibleLobbyRooms = $derived.by(() => {
    const base = gameUI.filteredRooms;
    if (roomFilterChip === 'ranked') return base.filter((r) => r.roomType === 'ranked');
    if (roomFilterChip === 'open')
      return base.filter((r) => !r.isPrivate && r.playersCount < r.maxPlayers);
    return base;
  });
  const inspectedRoom = $derived(
    visibleLobbyRooms.find((r) => r.id === inspectedRoomId) ?? visibleLobbyRooms[0] ?? null
  );

  $effect(() => {
    const canvas = roomPreviewCanvas;
    const design = gameUI.effectivePitchDesign as PitchDesignId;
    const theme = gameUI.theme;
    const aspectMode = mapStadiumToAspect(inspectedRoom?.stadium);
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    renderPitchPreviewCanvas(ctx, canvas.width, canvas.height, design, 0.45, theme, aspectMode);
  });

  function handleQuickPlay() {
    soundFX.playUIClick();
    const candidates = gameUI.rooms
      .filter(
        (r) =>
          !r.isPrivate &&
          r.playersCount < r.maxPlayers &&
          (r.roomType !== 'ranked' || userProfile.canJoinRanked)
      )
      .sort((a, b) => {
        const pa = a.ping > 0 ? a.ping : 9999;
        const pb = b.ping > 0 ? b.ping : 9999;
        return pa - pb;
      });
    const best = candidates[0];
    if (best) {
      void handleJoinRoom(best);
    } else {
      gameUI.enterPracticeMode(DEFAULT_BOT_PRACTICE_SETUP);
    }
  }

  function openGuestUpgrade(context: GuestUpgradeContext) {
    soundFX.playUIClick();
    userProfile.authError = null;
    userProfile.authNotice = null;
    guestUpgradeContext = context;
  }

  function handleGuestUpgraded() {
    guestUpgradeContext = null;
    hydrateAuthenticatedLobbySession();
  }

  onMount(() => {
    chatStore.joinGlobalChat();
    if (!userProfile.isGuest && userProfile.isAuthenticated) hydrateAuthenticatedLobbySession();
    else void clubStore.loadClubState();
    autoProbeVisibleRooms();
  });

  function handleRoomHover(roomId: string) {
    if (!roomId) return;
    inspectedRoomId = roomId;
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
        const matched = gameUI.rooms.find((r) => r.id === targetRoomId);
        trackEvent('join_room', {
          mode: resolveRoomMode(matched?.maxPlayers ?? 12),
          is_private: Boolean(matched?.isPrivate),
          stadium: matched?.stadium || 'mediano',
          platform: resolveAnalyticsPlatform()
        });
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
          errMsg ||
          'Esta invitación es para una sala RANKED. Inicia sesión con una cuenta oficial para entrar.';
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
      trackEvent('join_room', {
        mode: resolveRoomMode(room.maxPlayers),
        is_private: Boolean(room.isPrivate),
        stadium: room.stadium || 'mediano',
        platform: resolveAnalyticsPlatform()
      });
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
      pwErrNonce += 1;
    }
  }

  function dismissRoomDisconnectNotice() {
    soundFX.playUIClick();
    gameUI.clearRoomDisconnectNotice();
  }

  function handleLobbyWindowKeyDown(e: KeyboardEvent) {
    if (e.key === 'Escape') {
      if (guestUpgradeContext) {
        e.preventDefault();
        guestUpgradeContext = null;
      } else if (gameUI.roomDisconnectNotice) {
        e.preventDefault();
        dismissRoomDisconnectNotice();
      }
    }
  }
</script>

<svelte:window onkeydown={handleLobbyWindowKeyDown} />

<div class="lobby-root">
  <!-- Sutil trama de campo Cyber-Pitch en el fondo -->
  <svg
    class="lobby-pitch-aura"
    viewBox="0 0 1200 700"
    preserveAspectRatio="xMidYMid slice"
    aria-hidden="true"
  >
    <line x1="600" y1="30" x2="600" y2="670" stroke="rgba(0,229,255,0.06)" stroke-width="2" />
    <circle cx="600" cy="350" r="115" fill="none" stroke="rgba(0,229,255,0.06)" stroke-width="2" />
    <circle cx="600" cy="350" r="6" fill="rgba(0,229,255,0.12)" />
    <rect
      x="40"
      y="30"
      width="1120"
      height="640"
      fill="none"
      stroke="rgba(56,189,248,0.05)"
      stroke-width="2"
    />
    <rect
      x="40"
      y="190"
      width="140"
      height="320"
      fill="none"
      stroke="rgba(255,0,85,0.06)"
      stroke-width="2"
    />
    <rect
      x="1020"
      y="190"
      width="140"
      height="320"
      fill="none"
      stroke="rgba(0,229,255,0.06)"
      stroke-width="2"
    />
  </svg>

  <LobbyTopBar onGoCreateAccount={goCreateAccount} />
  <ReferralWelcomeBanner />

  {#if gameUI.lobbyError}
    <div class="lobby-error-banner" role="alert">
      <span class="err-msg">{gameUI.lobbyError}</span>
      <div class="err-actions">
        {#if userProfile.isGuest || pendingRankedInviteRoomId}
          <button type="button" class="err-login-btn" onclick={goCreateAccount}>
            {i18nState.lobby.topBarSignIn}
          </button>
        {/if}
        <button
          type="button"
          class="err-dismiss-btn"
          aria-label={i18nState.lobby.close}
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

  <main class="hub-stage">
    {#if gameUI.activeLobbyTab === 'play'}
      <div class="play-split-shell">
        <section class="hero-rooms-tile" aria-label={i18nState.lobby.navRooms}>
          <header class="rooms-toolbar">
            <div class="rooms-heading">
              <span class="hero-kicker">LEGACYX-GO · 60 HZ</span>
              <h1 class="hero-title">{i18nState.lobby.navRooms.toUpperCase()}</h1>
            </div>

            <div class="rooms-controls">
              <div class="room-search-wrap">
                <span class="room-search-ico" aria-hidden="true">
                  <LobbyIcons name="search" size={14} />
                </span>
                <input
                  type="search"
                  class="room-search-input"
                  aria-label={i18nState.lobby.searchRoomsPlaceholder}
                  placeholder={i18nState.lobby.searchRoomsPlaceholder}
                  value={searchDraft}
                  oninput={handleSearchInput}
                />
              </div>
              <button
                type="button"
                class="toolbar-btn quick-play-btn"
                title={i18nState.lobby.quickPlayBtn}
                onclick={handleQuickPlay}
              >
                <LobbyIcons name="bolt" size={14} active={true} />
                <span>{i18nState.lobby.quickPlayBtn}</span>
              </button>
              <button
                type="button"
                class="toolbar-btn refresh-btn"
                title={i18nState.lobby.refreshBtn}
                aria-label={i18nState.lobby.refreshBtn}
                onclick={handleRefreshRooms}
              >
                <LobbyIcons name="refresh" size={14} />
                <span class="refresh-lbl">{i18nState.lobby.refreshBtn}</span>
              </button>
              <button
                type="button"
                class="toolbar-btn create-room-btn"
                title={i18nState.lobby.createRoomBtn}
                onclick={() => {
                  soundFX.playUIClick();
                  gameUI.navigateTo('ROOM_CREATOR');
                }}
              >
                <LobbyIcons name="plus" size={14} active={true} />
                <span>{i18nState.lobby.createRoomBtn}</span>
              </button>
            </div>
          </header>

          <div class="room-filter-row" role="tablist" aria-label={i18nState.lobby.navRooms}>
            <button
              type="button"
              role="tab"
              aria-selected={roomFilterChip === 'all'}
              class="rf-chip"
              class:is-active={roomFilterChip === 'all'}
              onclick={() => (roomFilterChip = 'all')}
            >
              {i18nState.lobby.filterAll} ({gameUI.filteredRooms.length})
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={roomFilterChip === 'ranked'}
              class="rf-chip"
              class:is-active={roomFilterChip === 'ranked'}
              onclick={() => (roomFilterChip = 'ranked')}
            >
              {i18nState.lobby.filterRanked}
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={roomFilterChip === 'open'}
              class="rf-chip"
              class:is-active={roomFilterChip === 'open'}
              onclick={() => (roomFilterChip = 'open')}
            >
              {i18nState.lobby.filterHideFull}
            </button>
            <div class="mobile-reward-slot">
              <RewardedCoinsButton onGoCreateAccount={goCreateAccount} compact={true} />
            </div>
          </div>

          <div class="rooms-list custom-scrollbar">
            {#if visibleLobbyRooms.length === 0}
              <div class="rooms-empty">
                <p>{i18nState.lobby.noRoomsTitle}</p>
                <div class="empty-ctas">
                  <button
                    type="button"
                    class="toolbar-btn quick-play-btn"
                    onclick={() => {
                      soundFX.playUIClick();
                      gameUI.enterPracticeMode(DEFAULT_BOT_PRACTICE_SETUP);
                    }}
                  >
                    <LobbyIcons name="bolt" size={14} active={true} />
                    <span>{i18nState.lobby.soloVsBotsCta}</span>
                  </button>
                  <button
                    type="button"
                    class="toolbar-btn create-room-btn"
                    onclick={() => {
                      soundFX.playUIClick();
                      gameUI.navigateTo('ROOM_CREATOR');
                    }}
                  >
                    <LobbyIcons name="plus" size={14} active={true} />
                    <span>{i18nState.lobby.createRoomBtn}</span>
                  </button>
                  <button
                    type="button"
                    class="toolbar-btn"
                    onclick={() => {
                      soundFX.playUIClick();
                      gameUI.activeLobbyTab = 'training';
                    }}
                  >
                    <LobbyIcons name="training" size={14} active={true} />
                    <span>{i18nState.lobby.navTraining}</span>
                  </button>
                </div>
              </div>
            {:else}
              {#each visibleLobbyRooms as room (room.id)}
                {@const tier = getPingTier(room.ping)}
                <button
                  type="button"
                  class="room-row-card"
                  class:is-ranked={room.roomType === 'ranked'}
                  class:is-inspected={inspectedRoom?.id === room.id}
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
                      <span class="mode-tag ranked">{i18nState.lobby.roomRankedBadge}</span>
                    {:else}
                      <span class="mode-tag casual">{i18nState.lobby.roomCasualBadge}</span>
                    {/if}
                    {#if room.isPrivate}
                      <span class="mode-tag locked">PRIVADA</span>
                    {/if}
                    {#if room.stadium}
                      <span class="mode-tag stadium">{room.stadium}</span>
                    {/if}
                  </div>

                  <div class="room-meta-col">
                    <span class="room-players">{room.playersCount ?? 0}/{room.maxPlayers ?? 0}</span
                    >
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

        <!-- Panel Táctico Derecho (Desktop): Vista previa de sala y accesos directos de juego -->
        <aside class="room-inspector-card" aria-label="Detalle táctico de sala">
          <div class="insp-head">
            <span class="insp-kicker">VISOR DE CAMPO</span>
            <h3>{inspectedRoom ? inspectedRoom.name : 'Listo para saltar a cancha'}</h3>
          </div>

          <div class="insp-pitch-wrap">
            <canvas
              bind:this={roomPreviewCanvas}
              width="300"
              height="185"
              class="insp-pitch-canvas"
              aria-label="Vista previa de cancha"
            ></canvas>
          </div>

          {#if inspectedRoom}
            <div class="insp-meta-grid">
              <div class="insp-stat">
                <span>Estadio</span>
                <strong>{inspectedRoom.stadium || 'Mediano'}</strong>
              </div>
              <div class="insp-stat">
                <span>Modo</span>
                <strong
                  >{inspectedRoom.roomType === 'ranked' ? 'Ranked · ELO' : 'Casual Libre'}</strong
                >
              </div>
              <div class="insp-stat">
                <span>Cupo</span>
                <strong>{inspectedRoom.playersCount ?? 0} / {inspectedRoom.maxPlayers ?? 0}</strong>
              </div>
              <div class="insp-stat">
                <span>Latencia</span>
                <strong
                  >{inspectedRoom.ping > 0 ? `${inspectedRoom.ping} ms` : 'Midiendo...'}</strong
                >
              </div>
            </div>

            <button
              type="button"
              class="insp-join-btn"
              onclick={() => handleJoinRoom(inspectedRoom)}
            >
              <LobbyIcons name="play_triangle" size={14} active={true} />
              <span>Unirse a esta sala</span>
            </button>
          {:else}
            <p class="insp-idle-copy">
              Crea una sala personalizada, entra a práctica libre para calentar tu efecto Magnus o
              revisa los controles antes de competir.
            </p>
            <button
              type="button"
              class="insp-join-btn"
              onclick={() => {
                soundFX.playUIClick();
                gameUI.navigateTo('ROOM_CREATOR');
              }}
            >
              <LobbyIcons name="plus" size={14} active={true} />
              <span>Crear Sala Ahora</span>
            </button>
          {/if}

          <button
            type="button"
            class="insp-tutorial-link"
            onclick={() => {
              soundFX.playUIClick();
              gameUI.enterTutorialMode();
            }}
          >
            <span>? Ir al Tutorial en cancha</span>
          </button>

          <RewardedCoinsButton onGoCreateAccount={goCreateAccount} />
        </aside>

        <SidebarAdSlot />
      </div>
    {:else if gameUI.activeLobbyTab === 'training'}
      <LobbyTrainingView onOpenTutorial={() => gameUI.enterTutorialMode()} />
    {:else if gameUI.activeLobbyTab === 'campaign'}
      <LobbySoloModesView />
    {:else if gameUI.activeLobbyTab === 'missions'}
      <LobbyMissionsView onGoCreateAccount={goCreateAccount} />
    {:else if gameUI.activeLobbyTab === 'ranking'}
      <LobbyRankingView onGoCreateAccount={goCreateAccount} />
    {:else if gameUI.activeLobbyTab === 'replays'}
      <LobbyReplaysView />
    {:else if gameUI.activeLobbyTab === 'shop'}
      <ShopView onGoCreateAccount={goCreateAccount} />
    {:else if gameUI.activeLobbyTab === 'club'}
      <ClubView onOpenGuestUpgrade={openGuestUpgrade} />
    {/if}
  </main>

  <LobbyBottomDock />

  <SocialDrawer onGoCreateAccount={goCreateAccount} />
  <InboxDrawer onGoCreateAccount={goCreateAccount} />

  <!-- UNIFIED CHAT DRAWER (PC + MÓVIL) -->
  {#if chatStore.isMobileLobbyDrawerOpen}
    <div
      class="chat-drawer-backdrop"
      role="presentation"
      onclick={(e) => {
        if (e.target === e.currentTarget) chatStore.toggleMobileDrawer(false);
      }}
    >
      <div
        id="lobby-chat-drawer-dialog"
        class="chat-drawer"
        class:is-resizing={isResizingLobbyChat}
        style:width={canDragResizeLobbyChat ? `${lobbyChatWidth}px` : undefined}
        role="dialog"
        aria-modal="true"
        aria-label="Chat multicanal de LegacyX"
        use:accessibleDialog={{ modal: true, onClose: () => chatStore.toggleMobileDrawer(false) }}
      >
        {#if canDragResizeLobbyChat}
          <!-- svelte-ignore a11y_no_noninteractive_tabindex, a11y_no_noninteractive_element_interactions -->
          <div
            class="chat-drawer-resize-handle"
            role="separator"
            aria-orientation="vertical"
            aria-label="Arrastra para ajustar el ancho del chat"
            aria-valuenow={lobbyChatWidth}
            aria-valuemin={LOBBY_CHAT_MIN_WIDTH}
            aria-valuemax={LOBBY_CHAT_MAX_WIDTH}
            aria-valuetext={`${lobbyChatWidth}px`}
            tabindex="0"
            onpointerdown={lobbyChatResize.onPointerDown}
            onkeydown={lobbyChatResize.onKeydown}
          ></div>
        {/if}
        <div class="drawer-head">
          <strong>CHAT LEGACYX</strong>
          <button
            type="button"
            aria-label="Cerrar chat"
            onclick={() => chatStore.toggleMobileDrawer(false)}
          >
            ✕
          </button>
        </div>
        <div class="drawer-body">
          <UnifiedChat onOpenGuestUpgrade={openGuestUpgrade} />
        </div>
      </div>
    </div>
  {/if}

  {#if guestUpgradeContext}
    <GuestUpgradeModal
      context={guestUpgradeContext}
      onClose={() => (guestUpgradeContext = null)}
      onAuthenticated={handleGuestUpgraded}
    />
  {/if}

  <!-- PASSWORD PROMPT MODAL -->
  {#if gameUI.activeModal === 'PASSWORD_PROMPT' && gameUI.pendingPasswordRoom}
    <div class="modal-backdrop" role="presentation">
      <div
        class="password-modal-card"
        role="dialog"
        aria-modal="true"
        aria-labelledby="password-modal-title"
        use:accessibleDialog={{
          modal: true,
          initialFocus: '.modal-password-input',
          onClose: () => gameUI.closeModal()
        }}
      >
        <h3 id="password-modal-title" class="modal-title">SALA PRIVADA</h3>
        <p class="modal-sub">
          Introduce la clave de acceso para <strong>{gameUI.pendingPasswordRoom.name}</strong>:
        </p>

        <input
          type="password"
          class="modal-password-input"
          aria-label="Contraseña de la sala"
          placeholder="Contraseña de la sala..."
          bind:value={passwordInput}
          onkeydown={(e) => e.key === 'Enter' && handleConfirmPassword()}
        />

        {#if passwordError}
          <StatusBanner message={passwordError} tone="alert" class="error-msg" nonce={pwErrNonce} />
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
    padding: 0;
    box-sizing: border-box;
    background-color: #09101d;
    background: radial-gradient(circle at 50% 28%, rgba(16, 40, 68, 0.95) 0%, #070b14 78%);
    pointer-events: auto;
    user-select: none;
    overflow: hidden;
    display: grid;
    grid-template-rows: auto minmax(0, 1fr) auto;
    gap: 8px;
  }

  .lobby-pitch-aura {
    position: fixed;
    inset: 0;
    width: 100%;
    height: 100%;
    pointer-events: none;
    z-index: 0;
  }

  .lobby-error-banner {
    position: fixed;
    top: 66px;
    left: 50%;
    transform: translateX(-50%);
    z-index: 65;
    width: min(620px, calc(100vw - 24px));
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 10px;
    padding: 8px 12px;
    border-radius: 10px;
    background: rgba(127, 29, 29, 0.96);
    border: 1px solid rgba(248, 113, 113, 0.65);
    color: #fee2e2;
    font-size: 0.8rem;
    box-shadow: 0 12px 28px rgba(0, 0, 0, 0.55);
  }
  .err-actions {
    display: flex;
    align-items: center;
    gap: 8px;
  }
  .err-login-btn {
    min-height: 24px;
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
    min-width: 24px;
    min-height: 24px;
    background: none;
    border: none;
    color: #fecaca;
    cursor: pointer;
    font-size: 0.9rem;
  }
  .hub-stage {
    position: relative;
    z-index: 2;
    min-width: 0;
    min-height: 0;
    padding: 0 12px;
    box-sizing: border-box;
    display: flex;
    flex-direction: column;
  }

  .play-split-shell {
    flex: 1;
    min-height: 0;
    display: grid;
    grid-template-columns: minmax(0, 1fr) 310px;
    gap: 12px;
  }

  @media (min-width: 1280px) {
    .play-split-shell {
      grid-template-columns: minmax(0, 1fr) 310px 168px;
    }
  }

  .hero-rooms-tile {
    background: rgba(10, 16, 28, 0.93);
    border: 1px solid rgba(56, 189, 248, 0.28);
    border-radius: 12px;
    padding: 12px 14px;
    display: flex;
    flex-direction: column;
    gap: 9px;
    min-height: 0;
  }

  .rooms-toolbar {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 10px;
    flex-wrap: wrap;
    flex-shrink: 0;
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

  .room-search-wrap {
    position: relative;
    display: inline-flex;
    align-items: center;
  }
  .room-search-ico {
    position: absolute;
    left: 9px;
    color: var(--ui-text-secondary-dark, #94a3b8);
    display: inline-flex;
    pointer-events: none;
  }

  .room-search-input {
    padding: 6px 10px 6px 28px;
    border-radius: 8px;
    border: 1px solid rgba(148, 163, 184, 0.3);
    background: #0f172a;
    color: #f8fafc;
    font-size: 0.78rem;
    width: 170px;
  }

  .toolbar-btn {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    padding: 6px 12px;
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
    gap: 6px;
    flex-shrink: 0;
  }

  .mobile-reward-slot {
    margin-left: auto;
    display: none;
  }

  @media (max-width: 960px) {
    .mobile-reward-slot {
      display: inline-flex;
    }
  }
  .rf-chip {
    min-height: 24px;
    padding: 4px 10px;
    border-radius: 999px;
    border: 1px solid rgba(148, 163, 184, 0.24);
    background: rgba(15, 23, 42, 0.85);
    color: #94a3b8;
    font-size: 0.7rem;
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
    display: inline;
    font-size: 0.88rem;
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
    font-size: 0.84rem;
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 12px;
  }

  .empty-ctas {
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 8px;
    flex-wrap: wrap;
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
    background: rgba(15, 23, 42, 0.88);
    color: #f8fafc;
    cursor: pointer;
    text-align: left;
    flex-shrink: 0;
  }

  .room-row-card:hover,
  .room-row-card.is-inspected {
    border-color: rgba(0, 229, 255, 0.62);
    background: rgba(20, 32, 54, 0.96);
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
    font-size: 0.88rem;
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

  .room-players {
    font-size: 0.8rem;
    font-variant-numeric: tabular-nums;
    font-weight: 800;
    color: #cbd5e1;
  }

  .ping-pill {
    font-size: 0.72rem;
    font-variant-numeric: tabular-nums;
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

  /* Inspector Táctico de Sala (Desktop) */
  .room-inspector-card {
    background: rgba(10, 16, 28, 0.95);
    border: 1px solid rgba(56, 189, 248, 0.28);
    border-radius: 12px;
    padding: 14px;
    display: flex;
    flex-direction: column;
    gap: 10px;
    min-height: 0;
    color: #f8fafc;
  }

  .insp-kicker {
    display: block;
    font-size: 0.64rem;
    font-weight: 800;
    letter-spacing: 0.08em;
    color: #10b981;
  }

  .insp-head h3 {
    margin: 2px 0 0;
    font-size: 0.96rem;
    font-weight: 900;
    color: #f8fafc;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .insp-pitch-wrap {
    border-radius: 10px;
    overflow: hidden;
    border: 1px solid rgba(56, 189, 248, 0.25);
    background: #050811;
  }

  .insp-pitch-canvas {
    width: 100%;
    height: auto;
    aspect-ratio: 300 / 185;
    display: block;
  }

  .insp-meta-grid {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 7px;
  }

  .insp-stat {
    background: rgba(15, 23, 42, 0.9);
    border: 1px solid rgba(148, 163, 184, 0.16);
    border-radius: 8px;
    padding: 7px 9px;
    display: flex;
    flex-direction: column;
    gap: 2px;
  }

  .insp-stat span {
    font-size: 0.65rem;
    color: #94a3b8;
    text-transform: uppercase;
    font-weight: 700;
  }

  .insp-stat strong {
    font-size: 0.8rem;
    color: #f8fafc;
    font-variant-numeric: tabular-nums;
  }

  .insp-idle-copy {
    margin: 0;
    font-size: 0.78rem;
    line-height: 1.45;
    color: #94a3b8;
  }

  .insp-join-btn {
    margin-top: auto;
    width: 100%;
    min-height: 40px;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 6px;
    border: none;
    border-radius: 9px;
    background: linear-gradient(135deg, #0ea5e9, #10b981);
    color: #03150e;
    font-size: 0.84rem;
    font-weight: 900;
    cursor: pointer;
  }

  .insp-tutorial-link {
    width: 100%;
    min-height: 32px;
    border-radius: 8px;
    border: 1px solid rgba(148, 163, 184, 0.25);
    background: rgba(15, 23, 42, 0.72);
    color: #94a3b8;
    font-size: 0.74rem;
    font-weight: 700;
    cursor: pointer;
  }

  .insp-tutorial-link:hover {
    border-color: rgba(56, 189, 248, 0.45);
    color: #e2e8f0;
  }

  .chat-drawer-backdrop {
    position: fixed;
    inset: 0;
    z-index: 84;
    background: rgba(3, 7, 15, 0.82);
    display: flex;
    justify-content: flex-end;
  }

  .chat-drawer {
    position: relative;
    width: min(420px, 92vw);
    max-width: 94vw;
    height: 100%;
    height: 100dvh;
    max-height: 100dvh;
    box-sizing: border-box;
    background: #0a101a;
    border-left: 1px solid rgba(0, 229, 255, 0.35);
    display: flex;
    flex-direction: column;
    padding: max(10px, var(--sat, 0px)) max(12px, var(--sar, 0px)) max(10px, var(--sab, 0px)) 12px;
    gap: 8px;
  }

  .chat-drawer.is-resizing {
    user-select: none;
  }

  .chat-drawer-resize-handle {
    position: absolute;
    left: -4px;
    top: 0;
    bottom: 0;
    width: 8px;
    cursor: ew-resize;
    background: transparent;
    transition: background 0.14s ease;
  }

  .chat-drawer-resize-handle:hover,
  .chat-drawer-resize-handle:focus-visible,
  .chat-drawer.is-resizing .chat-drawer-resize-handle {
    background: rgba(56, 189, 248, 0.36);
  }

  .room-row-card:focus-visible,
  .chat-drawer-resize-handle:focus-visible {
    outline: var(--focus-ring-width, 2px) solid var(--focus-ring-color, #00e5ff);
    outline-offset: -2px;
    box-shadow: inset 0 0 0 var(--focus-ring-width, 2px) var(--focus-ring-inner, #050811);
  }
  .drawer-head {
    display: flex;
    justify-content: space-between;
    align-items: center;
    color: #f8fafc;
    font-size: 0.88rem;
  }

  .drawer-head button {
    background: rgba(15, 23, 42, 0.85);
    border: 1px solid rgba(148, 163, 184, 0.3);
    border-radius: 7px;
    min-width: 34px;
    min-height: 34px;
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
  .modal-password-input:focus-visible {
    border-color: var(--focus-ring-color, #00e5ff);
    outline: var(--focus-ring-width, 2px) solid var(--focus-ring-color, #00e5ff);
    outline-offset: var(--focus-ring-offset, 2px);
    box-shadow: 0 0 0 var(--focus-ring-width, 2px) var(--focus-ring-inner, #050811);
  }
  .password-modal-card :global(.error-msg) {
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
    .custom-scrollbar {
      scrollbar-width: thin;
      scrollbar-color: rgba(0, 229, 255, 0.35) transparent;
    }
  }

  .custom-scrollbar::-webkit-scrollbar {
    width: 4px;
    height: 4px;
  }

  .custom-scrollbar::-webkit-scrollbar-thumb {
    background: rgba(0, 229, 255, 0.35);
    border-radius: 999px;
  }

  .custom-scrollbar::-webkit-scrollbar-button {
    display: none;
    width: 0;
    height: 0;
  }

  @media (max-width: 960px) and (max-height: 540px),
    (max-width: 960px),
    (max-height: 500px) and (pointer: coarse) {
    .lobby-root {
      gap: 5px;
    }

    .lobby-error-banner {
      top: 52px;
      padding: 5px 10px;
      font-size: 0.72rem;
      flex-wrap: wrap;
    }

    .hub-stage {
      padding: 0 max(8px, var(--sar, 8px)) 0 max(8px, var(--sal, 8px));
    }

    .play-split-shell {
      grid-template-columns: 1fr;
    }

    .room-inspector-card {
      display: none;
    }

    .hero-rooms-tile {
      padding: 8px 10px;
      gap: 5px;
      border-radius: 10px;
    }

    .rooms-toolbar {
      flex-wrap: nowrap;
      gap: 6px;
    }

    .rooms-heading .hero-kicker {
      display: none;
    }

    .hero-title {
      font-size: 0.86rem;
      margin: 0;
      white-space: nowrap;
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
      min-height: 30px;
      padding: 3px 9px;
      font-size: 0.72rem;
      box-sizing: border-box;
    }

    .toolbar-btn {
      min-height: 30px;
      padding: 3px 8px;
      font-size: 0.7rem;
      white-space: nowrap;
      flex-shrink: 0;
      touch-action: manipulation;
    }

    .refresh-btn {
      min-width: 32px;
      min-height: 30px;
      padding: 3px 7px;
    }

    .refresh-lbl {
      display: none;
    }

    .rf-chip {
      min-height: 26px;
      padding: 2px 9px;
      font-size: 0.66rem;
    }

    .rooms-list {
      gap: 5px;
    }

    .room-row-card {
      padding: 6px 9px;
      min-height: 40px;
      gap: 6px;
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
  }
</style>
