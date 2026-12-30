<script lang="ts">
  import { onMount } from 'svelte';
  import { gameUI, type TeamSlot, type RosterPlayer } from '../state/gameUI.svelte';
  import { soundFX } from '../../audio/SoundFX';
  import { gameApp } from '../../net/GameApp';
  import { getPublicWebOrigin } from '../../net/apiBase.js';
  import { chatStore } from '../state/ChatStore.svelte.js';
  import { playerCardStore } from '../state/playerCardStore.svelte.js';
  import { clubStore } from '../state/ClubStore.svelte.js';
  import './team-select/TeamSelectModal.css';
  import { computeFormationLabel, resolveTeamKitDisplay } from './team-select/teamSelectHelpers.js';
  import { createTeamDragController } from './team-select/teamDragController.svelte.js';
  import TeamMatchStatsSlide from './team-select/TeamMatchStatsSlide.svelte';
  import TeamRosterSlide from './team-select/TeamRosterSlide.svelte';
  import TeamRoomSettingsSlide from './team-select/TeamRoomSettingsSlide.svelte';
  import TeamMobileChatSlide from './team-select/TeamMobileChatSlide.svelte';
  import TeamRosterContextMenu from './team-select/TeamRosterContextMenu.svelte';

  const {
    onStartMatch = () => {},
    onStopMatch = () => {},
    onTogglePause = () => {},
    onLeaveRoom = () => {},
    onTeamChange = (_playerId: number, _team: TeamSlot) => {}
  }: {
    onStartMatch?: () => void;
    onStopMatch?: () => void;
    onTogglePause?: () => void;
    onLeaveRoom?: () => void;
    onTeamChange?: (playerId: number, team: TeamSlot) => void;
  } = $props();

  const canShowStats = $derived(
    gameUI.matchPhase === 0 && gameUI.hasCompletedMatch === true && gameUI.lastMatchStats !== null
  );
  const canSeeRoomSettings = $derived(gameUI.isAdmin || gameUI.isHost);

  let desktopActiveSlide = $state<0 | 1 | 2>(gameUI.activeSlide === 'STATS' ? 0 : 1);
  let mobileActiveSlide = $state<0 | 1 | 2 | 3>(gameUI.activeSlide === 'STATS' ? 0 : 1);

  $effect(() => {
    if (gameUI.isMobileLayout) {
      if (gameUI.activeSlide === 'STATS' && mobileActiveSlide !== 0) mobileActiveSlide = 0;
      else if (gameUI.activeSlide === 'MENU' && mobileActiveSlide === 0) mobileActiveSlide = 1;
      if (!canSeeRoomSettings && mobileActiveSlide === 2) mobileActiveSlide = 1;
    } else {
      if (gameUI.activeSlide === 'STATS' && canShowStats) desktopActiveSlide = 0;
      else if (desktopActiveSlide === 0 && (!canShowStats || gameUI.activeSlide === 'MENU')) {
        desktopActiveSlide = 1;
      }
      if (!canSeeRoomSettings && desktopActiveSlide === 2) desktopActiveSlide = 1;
    }
  });

  const chatSlideIndex = 3 as const;
  const currentSlide = $derived<0 | 1 | 2 | 3>(
    gameUI.isMobileLayout
      ? !canSeeRoomSettings && mobileActiveSlide === 2
        ? 1
        : mobileActiveSlide
      : canShowStats && desktopActiveSlide === 0
        ? 0
        : canSeeRoomSettings && desktopActiveSlide === 2
          ? 2
          : 1
  );

  let lastSeenChatCount = $state(gameUI.chatMessages.length);
  let mobileChatTab = $state<'room' | 'global' | 'club' | 'dm'>('room');

  function selectMobileChatTab(tab: 'room' | 'global' | 'club' | 'dm') {
    soundFX.playUIClick();
    mobileChatTab = tab;
    if (tab !== 'room') {
      chatStore.selectInGameChannel(tab);
      chatStore.selectLobbyChannel(tab);
    }
  }

  $effect(() => {
    const requested = gameUI.pendingTeamModalSlide;
    if (requested === null || requested === undefined) return;
    gameUI.pendingTeamModalSlide = null;
    if (requested === 3 && chatStore.activeInGameChannel !== 'room') {
      mobileChatTab =
        chatStore.activeInGameChannel === 'global' ||
        chatStore.activeInGameChannel === 'club' ||
        chatStore.activeInGameChannel === 'dm'
          ? chatStore.activeInGameChannel
          : 'global';
      chatStore.selectLobbyChannel(mobileChatTab);
    }
    goToSlide(requested as 0 | 1 | 2 | 3);
  });

  const unreadChatCount = $derived(
    currentSlide === chatSlideIndex
      ? 0
      : Math.max(0, gameUI.chatMessages.length - lastSeenChatCount)
  );
  const mobilePingClass = $derived(
    gameUI.pingMs < 60 ? 'is-good' : gameUI.pingMs <= 120 ? 'is-mid' : 'is-high'
  );

  function goToSlide(slide: 0 | 1 | 2 | 3) {
    if (slide === 2 && !canSeeRoomSettings) {
      if (gameUI.isMobileLayout) {
        mobileActiveSlide = 3;
        soundFX.playUIClick();
        lastSeenChatCount = gameUI.chatMessages.length;
      }
      return;
    }
    if (!gameUI.isMobileLayout) {
      if (slide === 3) return;
      if (slide === 0 && !canShowStats) return;
      desktopActiveSlide = slide as 0 | 1 | 2;
    } else {
      mobileActiveSlide = slide;
    }
    soundFX.playUIClick();
    if (slide === 0) {
      gameUI.activeSlide = 'STATS';
      gameUI.activeModal = 'STATS';
    } else {
      gameUI.activeSlide = 'MENU';
      gameUI.activeModal = 'TEAM_SELECT';
    }
    if (gameUI.isMobileLayout && slide === chatSlideIndex) {
      lastSeenChatCount = gameUI.chatMessages.length;
    }
  }

  let swipeStartX = 0;
  let swipeStartY = 0;
  let swipeTracking = false;

  function handleCorridorTouchStart(e: TouchEvent) {
    if (!gameUI.isMobileLayout || e.touches.length !== 1 || drag.isDragging) return;
    const target = e.target as HTMLElement | null;
    if (
      target?.closest(
        'input, select, textarea, .room-slider, .player-slot-card, .pitch-player-token, .bench-seat-slot, .stats-mobile-team-tabs, .table-scroll-body'
      )
    ) {
      swipeTracking = false;
      return;
    }
    const t = e.touches[0]!;
    swipeStartX = t.clientX;
    swipeStartY = t.clientY;
    swipeTracking = true;
  }

  function handleCorridorTouchEnd(e: TouchEvent) {
    if (!swipeTracking) return;
    swipeTracking = false;
    if (!gameUI.isMobileLayout || drag.isDragging) return;
    const t = e.changedTouches[0];
    if (!t) return;
    const dx = t.clientX - swipeStartX;
    const dy = t.clientY - swipeStartY;
    if (Math.abs(dx) < 48 || Math.abs(dx) <= Math.abs(dy) * 1.25) return;
    const validOrder: Array<0 | 1 | 2 | 3> = canSeeRoomSettings ? [0, 1, 2, 3] : [0, 1, 3];
    const curIdx = validOrder.indexOf(currentSlide);
    if (curIdx === -1) return;
    if (dx < 0 && curIdx < validOrder.length - 1) goToSlide(validOrder[curIdx + 1]!);
    else if (dx > 0 && curIdx > 0) goToSlide(validOrder[curIdx - 1]!);
  }

  let copyStatus = $state<'idle' | 'copied'>('idle');
  const redPlayers = $derived(gameUI.getTeamPlayers('red'));
  const specPlayers = $derived(gameUI.getTeamPlayers('spectator'));
  const bluePlayers = $derived(gameUI.getTeamPlayers('blue'));
  const localPlayer = $derived(gameUI.players.find((p) => p.id === gameUI.localPlayerId));
  const localTeam = $derived<TeamSlot>(localPlayer?.team ?? gameUI.myTeam);
  const canSwitchOwnTeam = $derived(!gameUI.teamsLocked || gameUI.isAdmin || gameUI.isHost);
  const canManageBots = $derived(
    (gameUI.isPracticeMode || gameUI.isHost) && gameUI.roomType !== 'ranked'
  );
  const canClearTeams = $derived(gameUI.isPracticeMode || gameUI.isHost || gameUI.isAdmin);
  const redFormation = $derived(computeFormationLabel(redPlayers));
  const blueFormation = $derived(computeFormationLabel(bluePlayers));

  const redCaptain = $derived(redPlayers[0] ?? null);
  const blueCaptain = $derived(bluePlayers[0] ?? null);
  const redKit = $derived(
    resolveTeamKitDisplay('red', redPlayers.length > 0, gameUI.redCaptainKit, gameUI.redTeamKit)
  );
  const blueKit = $derived(
    resolveTeamKitDisplay('blue', bluePlayers.length > 0, gameUI.blueCaptainKit, gameUI.blueTeamKit)
  );
  const isRedCaptainOrAdmin = $derived(
    Boolean(
      gameUI.isHost ||
      gameUI.isAdmin ||
      (gameUI.allowCaptainKitSwitch && redCaptain && redCaptain.id === gameUI.localPlayerId)
    )
  );
  const isBlueCaptainOrAdmin = $derived(
    Boolean(
      gameUI.isHost ||
      gameUI.isAdmin ||
      (gameUI.allowCaptainKitSwitch && blueCaptain && blueCaptain.id === gameUI.localPlayerId)
    )
  );

  const drag = createTeamDragController({
    getRedCaptainId: () => redCaptain?.id ?? null,
    getBlueCaptainId: () => blueCaptain?.id ?? null,
    onTeamChange: (playerId, team) => onTeamChange(playerId, team)
  });

  onMount(() => {
    if (!clubStore.myClub && !clubStore.isLoading && gameUI.isAuthenticatedUser) {
      void clubStore.loadClubState();
    }
  });

  const isMatchStopped = $derived(
    gameUI.fsmPhase === 'STOPPED' ||
      gameUI.matchPhase === 0 ||
      gameUI.matchState === 'STOPPED' ||
      gameUI.matchState === 'STATS'
  );
  const isMatchPaused = $derived(gameUI.fsmPhase === 'PAUSED' || gameUI.matchPhase === 2.1);
  const isResumeCountdown = $derived(
    gameUI.fsmPhase === 'RESUME_COUNTDOWN' || gameUI.matchPhase === 2.2
  );
  const isPauseLocked = $derived(
    isResumeCountdown ||
      gameUI.fsmPhase === 'PRE_MATCH_VS' ||
      gameUI.fsmPhase === 'START_COUNTDOWN' ||
      gameUI.fsmPhase === 'GOAL' ||
      gameUI.fsmPhase === 'CELEBRATION'
  );
  const canClose = $derived(!gameUI.isTeamSelectForcedOpen && gameUI.matchPhase !== 0);

  let contextMenu = $state<{
    visible: boolean;
    x: number;
    y: number;
    player: RosterPlayer | null;
  }>({ visible: false, x: 0, y: 0, player: null });

  function handlePlayerCardClick(e: MouseEvent, player: RosterPlayer) {
    if (drag.recentlyDragged) return;
    e.stopPropagation();
    const canOpenCtx =
      gameUI.isAdmin ||
      gameUI.isHost ||
      ((player.team === 'red' || player.team === 'blue') && drag.isLocalCaptainOf(player.team));
    if (player.isBot && canOpenCtx) {
      soundFX.playUIClick();
      let x = e.clientX;
      let y = e.clientY;
      if (typeof window !== 'undefined') {
        if (x + 210 > window.innerWidth - 12) x = Math.max(8, window.innerWidth - 222);
        if (y + 290 > window.innerHeight - 12) y = Math.max(8, window.innerHeight - 302);
      }
      contextMenu = { visible: true, x, y, player };
      return;
    }
    if (player.isBot) return;
    contextMenu.visible = false;
    soundFX.playUIClick();
    const isPlayerCap =
      (player.team === 'red' && redCaptain?.id === player.id) ||
      (player.team === 'blue' && blueCaptain?.id === player.id);
    void playerCardStore.openFromRosterPlayer(player, { x: e.clientX, y: e.clientY }, isPlayerCap);
  }

  function handleStartMatch() {
    if (!gameUI.isAdmin && !gameUI.isHost) return;
    soundFX.playUIClick();
    if (typeof document !== 'undefined') (document.activeElement as HTMLElement)?.blur();
    gameUI.startMatch();
    gameUI.clearModalStack();
    gameUI.activeModal = 'NONE';
    onStartMatch();
  }

  function handleStopMatch() {
    if (!gameUI.isAdmin && !gameUI.isHost) return;
    soundFX.playUIClick();
    gameUI.stopMatch();
    if (gameUI.isHost) gameUI.openOverlay('TEAM_MANAGEMENT');
    onStopMatch();
  }

  function handlePauseToggle() {
    if ((!gameUI.isAdmin && !gameUI.isHost) || isPauseLocked) return;
    const wasPaused = isMatchPaused;
    soundFX.playUIClick();
    gameUI.togglePause();
    if (wasPaused && canClose) gameUI.closeModal();
    onTogglePause();
  }

  function handleClose() {
    if (!canClose) return;
    soundFX.playUIClick();
    gameUI.closeModal();
  }

  function handleLeave() {
    soundFX.playUIClick();
    gameUI.leaveRoom();
    onLeaveRoom();
  }

  let roomCapacity = $state(gameUI.activeRoom?.maxPlayers || 12);
  $effect(() => {
    if (gameUI.activeRoom?.maxPlayers) roomCapacity = gameUI.activeRoom.maxPlayers;
  });

  const benchSeats = $derived(
    Array.from(
      { length: Math.max(2, Math.min(30, roomCapacity)) },
      (_, i) => specPlayers[i] ?? null
    )
  );

  function handleCopyLink() {
    soundFX.playUIClick();
    const roomCode = (gameUI.matchId || gameUI.activeRoom?.id || 'CTNYRS').trim();
    const fullUrl = `${getPublicWebOrigin()}/room/${encodeURIComponent(roomCode)}`;
    navigator.clipboard?.writeText(fullUrl).catch(() => {});
    copyStatus = 'copied';
    setTimeout(() => (copyStatus = 'idle'), 2000);
  }

  function changeCapacity(delta: number) {
    if (!gameUI.isHost) return;
    soundFX.playUIClick();
    const next = Math.max(2, Math.min(30, roomCapacity + delta));
    roomCapacity = next;
    if (gameUI.activeRoom) gameUI.activeRoom.maxPlayers = next;
    gameApp.updateRoomConfig({ maxPlayers: next });
    gameUI.onRoomConfigChanged?.({ maxPlayers: next });
  }

  function selectTeamKitSource(source: 'personal' | 'club', team: 'red' | 'blue') {
    soundFX.playUIClick();
    if (source === 'club') {
      const club = clubStore.myClub;
      if (!club) return;
      gameUI.setClubKits(club);
      gameUI.setKitSource('club');
    } else {
      gameUI.setKitSource('personal');
    }
    const targetVariant = team === 'red' ? 'home' : 'away';
    if (team === 'red') gameUI.setRedKitVariant(targetVariant);
    else gameUI.setBlueKitVariant(targetVariant);
    gameApp.setKitVariant(team, targetVariant);
  }
</script>

<div
  id="modal-team-select"
  data-id="ingame-menu"
  class="modal-backdrop team-select-modal-root"
  class:is-forced-open={gameUI.isTeamSelectForcedOpen || gameUI.matchPhase === 0}
  role="dialog"
  aria-modal="true"
  tabindex="-1"
  onclick={(e) => {
    if (e.target === e.currentTarget && canClose) handleClose();
  }}
  onkeydown={(e) => {
    if (e.key === 'Escape' && canClose) {
      e.preventDefault();
      e.stopPropagation();
      handleClose();
    }
  }}
>
  <div class="corridor-viewport">
    <div
      class="corridor-container"
      class:is-mobile-carousel={gameUI.isMobileLayout}
      role="region"
      aria-label="Carrusel de vistas de sala"
      ontouchstart={handleCorridorTouchStart}
      ontouchend={handleCorridorTouchEnd}
    >
      <TeamMatchStatsSlide
        {currentSlide}
        {canShowStats}
        redTeamName={redKit.name}
        redTeamTag={redKit.tag}
        redPrimaryColor={redKit.primaryColor}
        redSecondaryColor={redKit.secondaryColor}
        redKitTertiary={redKit.tertiaryColor}
        redHasOutline={redKit.hasOutline}
        redKitBg={redKit.kitBg}
        blueTeamName={blueKit.name}
        blueTeamTag={blueKit.tag}
        bluePrimaryColor={blueKit.primaryColor}
        blueSecondaryColor={blueKit.secondaryColor}
        blueKitTertiary={blueKit.tertiaryColor}
        blueHasOutline={blueKit.hasOutline}
        blueKitBg={blueKit.kitBg}
        onGoToSlide={goToSlide}
      />

      <TeamRosterSlide
        {currentSlide}
        {canShowStats}
        {canSeeRoomSettings}
        {canClose}
        {mobilePingClass}
        {copyStatus}
        {redPlayers}
        {bluePlayers}
        {specPlayers}
        {benchSeats}
        {roomCapacity}
        {redCaptain}
        {blueCaptain}
        redTeamName={redKit.name}
        redPrimaryColor={redKit.primaryColor}
        redSecondaryColor={redKit.secondaryColor}
        redKitTertiary={redKit.tertiaryColor}
        redHasOutline={redKit.hasOutline}
        redKitBg={redKit.kitBg}
        {redFormation}
        blueTeamName={blueKit.name}
        bluePrimaryColor={blueKit.primaryColor}
        blueSecondaryColor={blueKit.secondaryColor}
        blueKitTertiary={blueKit.tertiaryColor}
        blueHasOutline={blueKit.hasOutline}
        blueKitBg={blueKit.kitBg}
        {blueFormation}
        {localTeam}
        {canSwitchOwnTeam}
        {canManageBots}
        {canClearTeams}
        {isRedCaptainOrAdmin}
        {isBlueCaptainOrAdmin}
        draggedPlayerId={drag.draggedPlayerId}
        dragOverTeam={drag.dragOverTeam}
        dragOverZone={drag.dragOverZone}
        {isMatchStopped}
        {isMatchPaused}
        {isResumeCountdown}
        {isPauseLocked}
        canDragPlayer={drag.canDragPlayer}
        onGoToSlide={goToSlide}
        onCopyLink={handleCopyLink}
        onLeave={handleLeave}
        onClose={handleClose}
        onSelectTeamKitSource={selectTeamKitSource}
        onQuickJoinTeam={(team) => {
          if (localTeam === team || !canSwitchOwnTeam) return;
          soundFX.playUIClick();
          if (gameUI.changeTeam(gameUI.localPlayerId, team))
            onTeamChange(gameUI.localPlayerId, team);
        }}
        onAddBotTo={(team) => canManageBots && gameUI.addBotToTeam(team, 'medium')}
        onClearTeamList={(team) => canClearTeams && gameUI.clearTeam(team)}
        onSetRedKitVariant={(v) => {
          if (!isRedCaptainOrAdmin) return;
          soundFX.playUIClick();
          gameUI.setRedKitVariant(v);
          gameApp.setKitVariant('red', v);
        }}
        onSetBlueKitVariant={(v) => {
          if (!isBlueCaptainOrAdmin) return;
          soundFX.playUIClick();
          gameUI.setBlueKitVariant(v);
          gameApp.setKitVariant('blue', v);
        }}
        onDragOver={drag.handleDragOver}
        onZoneDragOver={drag.handleZoneDragOver}
        onDragLeave={drag.handleDragLeave}
        onDrop={(e, team) => drag.completeDrop(e, team, null)}
        onZoneDrop={(e, team, pos) => drag.completeDrop(e, team, pos)}
        onDragStart={drag.handleDragStart}
        onDragEnd={drag.handleDragEnd}
        onPointerDown={drag.handlePointerDown}
        onPointerMove={drag.handlePointerMove}
        onPointerUp={drag.handlePointerUp}
        onPointerCancel={drag.handlePointerCancel}
        onPlayerCardClick={handlePlayerCardClick}
        onStartMatch={handleStartMatch}
        onStopMatch={handleStopMatch}
        onPauseToggle={handlePauseToggle}
      />

      <TeamRoomSettingsSlide
        {currentSlide}
        {canSeeRoomSettings}
        {canClose}
        {isMatchStopped}
        {isMatchPaused}
        {isResumeCountdown}
        {isPauseLocked}
        {roomCapacity}
        {redPlayers}
        {bluePlayers}
        {specPlayers}
        onGoToSlide={goToSlide}
        onChangeCapacity={changeCapacity}
        onStartMatch={handleStartMatch}
        onStopMatch={handleStopMatch}
        onPauseToggle={handlePauseToggle}
        onClose={handleClose}
      />

      <TeamMobileChatSlide
        {currentSlide}
        {chatSlideIndex}
        {mobileChatTab}
        {mobilePingClass}
        onGoToSlide={goToSlide}
        onSelectMobileChatTab={selectMobileChatTab}
        onChatSeen={(count) => {
          lastSeenChatCount = count;
        }}
      />
    </div>

    {#if gameUI.isMobileLayout}
      <nav class="mobile-carousel-indicator" aria-label="Indicador de vistas del menú">
        <button
          type="button"
          class="carousel-pill is-stats"
          class:is-active={currentSlide === 0}
          onclick={() => goToSlide(0)}
        >
          <span class="pill-arrow" aria-hidden="true">‹</span>
          <span class="pill-dot" aria-hidden="true"></span>
          <span class="pill-label">Stats</span>
        </button>

        <button
          type="button"
          class="carousel-pill is-menu"
          class:is-active={currentSlide === 1}
          onclick={() => goToSlide(1)}
        >
          <span class="pill-dot" aria-hidden="true"></span>
          <span class="pill-label">Jugadores</span>
        </button>

        {#if canSeeRoomSettings}
          <button
            type="button"
            class="carousel-pill is-settings"
            class:is-active={currentSlide === 2}
            onclick={() => goToSlide(2)}
          >
            <span class="pill-dot" aria-hidden="true"></span>
            <span class="pill-label">Ajustes</span>
          </button>
        {/if}

        <button
          type="button"
          class="carousel-pill is-chat"
          class:is-active={currentSlide === chatSlideIndex}
          onclick={() => goToSlide(chatSlideIndex)}
        >
          <span class="pill-dot" aria-hidden="true"></span>
          <span class="pill-label">Chat</span>
          {#if unreadChatCount > 0}
            <span class="pill-unread-badge">{unreadChatCount > 9 ? '9+' : unreadChatCount}</span>
          {/if}
          <span class="pill-arrow" aria-hidden="true">›</span>
        </button>
      </nav>
    {/if}
  </div>

  <TeamRosterContextMenu
    {contextMenu}
    {canManageBots}
    onClose={() => {
      contextMenu.visible = false;
    }}
    onMoveTeam={(team) => {
      if (!contextMenu.player || (!gameUI.isAdmin && !gameUI.isHost)) return;
      soundFX.playUIClick();
      if (gameUI.changeTeam(contextMenu.player.id, team)) {
        onTeamChange(contextMenu.player.id, team);
      }
      contextMenu.visible = false;
    }}
    onAssignPosition={(pos) => {
      if (!contextMenu.player) return;
      gameUI.changePlayerPosition(contextMenu.player.id, pos);
      contextMenu.visible = false;
    }}
  />
</div>
