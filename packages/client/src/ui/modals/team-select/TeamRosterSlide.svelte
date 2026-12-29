<script lang="ts">
  import type { PlayerPosition } from '@legacyx/core';
  import { gameUI, type RosterPlayer, type TeamSlot } from '../../state/gameUI.svelte.js';
  import { soundFX } from '../../../audio/SoundFX.js';
  import { clubStore } from '../../state/ClubStore.svelte.js';
  import LobbyIcons from '../../components/LobbyIcons.svelte';
  import TeamRosterPitchColumns from './TeamRosterPitchColumns.svelte';

  const {
    currentSlide,
    canShowStats,
    canSeeRoomSettings,
    canClose,
    mobilePingClass,
    copyStatus,
    redPlayers,
    bluePlayers,
    specPlayers,
    benchSeats,
    roomCapacity,
    redCaptain,
    blueCaptain,
    redTeamName,
    redPrimaryColor,
    redSecondaryColor,
    redKitTertiary,
    redHasOutline,
    redKitBg,
    redFormation,
    blueTeamName,
    bluePrimaryColor,
    blueSecondaryColor,
    blueKitTertiary,
    blueHasOutline,
    blueKitBg,
    blueFormation,
    localTeam,
    canSwitchOwnTeam,
    canManageBots,
    canClearTeams,
    isRedCaptainOrAdmin,
    isBlueCaptainOrAdmin,
    draggedPlayerId,
    dragOverTeam,
    dragOverZone,
    isMatchStopped,
    isMatchPaused,
    isResumeCountdown,
    isPauseLocked,
    canDragPlayer,
    onGoToSlide,
    onCopyLink,
    onLeave,
    onClose,
    onSelectTeamKitSource,
    onQuickJoinTeam,
    onAddBotTo,
    onClearTeamList,
    onSetRedKitVariant,
    onSetBlueKitVariant,
    onDragOver,
    onZoneDragOver,
    onDragLeave,
    onDrop,
    onZoneDrop,
    onDragStart,
    onDragEnd,
    onPointerDown,
    onPointerMove,
    onPointerUp,
    onPointerCancel,
    onPlayerCardClick,
    onStartMatch,
    onStopMatch,
    onPauseToggle
  }: {
    currentSlide: 0 | 1 | 2 | 3;
    canShowStats: boolean;
    canSeeRoomSettings: boolean;
    canClose: boolean;
    mobilePingClass: string;
    copyStatus: 'idle' | 'copied';
    redPlayers: RosterPlayer[];
    bluePlayers: RosterPlayer[];
    specPlayers: RosterPlayer[];
    benchSeats: Array<RosterPlayer | null>;
    roomCapacity: number;
    redCaptain: RosterPlayer | null;
    blueCaptain: RosterPlayer | null;
    redTeamName: string;
    redPrimaryColor: string;
    redSecondaryColor: string;
    redKitTertiary: string;
    redHasOutline: boolean;
    redKitBg: string;
    redFormation: string;
    blueTeamName: string;
    bluePrimaryColor: string;
    blueSecondaryColor: string;
    blueKitTertiary: string;
    blueHasOutline: boolean;
    blueKitBg: string;
    blueFormation: string;
    localTeam: TeamSlot;
    canSwitchOwnTeam: boolean;
    canManageBots: boolean;
    canClearTeams: boolean;
    isRedCaptainOrAdmin: boolean;
    isBlueCaptainOrAdmin: boolean;
    draggedPlayerId: number | null;
    dragOverTeam: TeamSlot | null;
    dragOverZone: { team: 'red' | 'blue'; pos: PlayerPosition } | null;
    isMatchStopped: boolean;
    isMatchPaused: boolean;
    isResumeCountdown: boolean;
    isPauseLocked: boolean;
    canDragPlayer: (p: RosterPlayer) => boolean;
    onGoToSlide: (slide: 0 | 1 | 2 | 3) => void;
    onCopyLink: () => void;
    onLeave: () => void;
    onClose: () => void;
    onSelectTeamKitSource: (source: 'personal' | 'club', team: 'red' | 'blue') => void;
    onQuickJoinTeam: (team: TeamSlot) => void;
    onAddBotTo: (team: 'red' | 'blue') => void;
    onClearTeamList: (team: 'red' | 'blue') => void;
    onSetRedKitVariant: (variant: 'home' | 'away') => void;
    onSetBlueKitVariant: (variant: 'home' | 'away') => void;
    onDragOver: (e: DragEvent, team: TeamSlot) => void;
    onZoneDragOver: (e: DragEvent, team: 'red' | 'blue', pos: PlayerPosition) => void;
    onDragLeave: (team: TeamSlot) => void;
    onDrop: (e: DragEvent, team: TeamSlot) => void;
    onZoneDrop: (e: DragEvent, team: 'red' | 'blue', pos: PlayerPosition) => void;
    onDragStart: (e: DragEvent, p: RosterPlayer) => void;
    onDragEnd: () => void;
    onPointerDown: (e: PointerEvent, p: RosterPlayer) => void;
    onPointerMove: (e: PointerEvent, p: RosterPlayer) => void;
    onPointerUp: (e: PointerEvent, p: RosterPlayer) => void;
    onPointerCancel: (e: PointerEvent) => void;
    onPlayerCardClick: (e: MouseEvent, p: RosterPlayer) => void;
    onStartMatch: () => void;
    onStopMatch: () => void;
    onPauseToggle: () => void;
  } = $props();

  const goToSlide = (slide: 0 | 1 | 2 | 3) => onGoToSlide(slide);
  const handleCopyLink = () => onCopyLink();
  const handleLeave = () => onLeave();
  const handleClose = () => onClose();
  const selectTeamKitSource = (source: 'personal' | 'club', team: 'red' | 'blue') =>
    onSelectTeamKitSource(source, team);
</script>

<div
  class="corridor-slide slide-menu"
  class:is-active={currentSlide === 1}
  class:slide-out-right={currentSlide === 0}
  class:slide-out-left={currentSlide > 1}
  id="slide-lobby"
>
  {#if canShowStats && !gameUI.isMobileLayout}
    <button
      type="button"
      id="btn-goto-stats"
      class="external-nav-tab left-tab"
      aria-label="Ir a Estadísticas"
      onclick={() => goToSlide(0)}
    >
      <span class="nav-chevron">&lt;</span>
      <span id="lobby-to-stats-btn">STATS</span>
    </button>
  {/if}

  {#if canSeeRoomSettings && !gameUI.isMobileLayout}
    <button
      type="button"
      id="btn-goto-settings"
      class="external-nav-tab right-tab"
      aria-label="Ir a Ajustes de Sala"
      onclick={() => goToSlide(2)}
    >
      <span id="lobby-to-settings-btn">AJUSTES</span>
      <span class="nav-chevron">&gt;</span>
    </button>
  {/if}

  <div class="team-modal-card lobby-modal-card">
    <!-- Cabecera + Mini Tarjeta Goles/Minutos -->
    <header class="modal-header">
      <div class="room-identity">
        <div class="room-title-slot">
          <h2 class="room-title">{gameUI.activeRoomName || 'TORNEO NOCTURNO #12'}</h2>
        </div>
        <button
          type="button"
          class="btn-title-leave"
          data-testid="btn-team-modal-leave-title"
          onclick={handleLeave}
          title="Salir de la sala"
          aria-label="Salir de la sala"
        >
          <LobbyIcons name="exit_door" size={15} />
        </button>
        <span class="header-divider">|</span>
        {#if gameUI.isPracticeMode}
          <span class="practice-offline-badge" id="practice-offline-badge">
            MODO ENTRENAMIENTO (OFFLINE)
          </span>
        {:else}
          <span class="room-id-badge"
            >ID: {gameUI.matchId || gameUI.activeRoom?.id || 'CTNYRS'}</span
          >
        {/if}

        <!-- Mini tarjeta de Goles y Minutos configurados -->
        <div
          class="match-rules-minicard"
          data-testid="match-rules-minicard"
          title="Reglas configuradas para el partido"
        >
          <span class="minicard-item">
            <span aria-hidden="true">⚽</span>
            <span
              >{gameUI.scoreLimitGoals === 0
                ? '∞ Goles'
                : `${gameUI.scoreLimitGoals} ${gameUI.scoreLimitGoals === 1 ? 'Gol' : 'Goles'}`}</span
            >
          </span>
          <span class="minicard-sep">·</span>
          <span class="minicard-item">
            <span aria-hidden="true">⏱️</span>
            <span>{gameUI.timeLimitMinutes === 0 ? '∞ Min' : `${gameUI.timeLimitMinutes} Min`}</span
            >
          </span>
        </div>

        {#if gameUI.isMobileLayout}
          <span class="mobile-menu-telemetry {mobilePingClass}" aria-label="Ping y FPS en vivo">
            <span class="m-tel-dot" aria-hidden="true"></span>
            <span>{gameUI.pingMs} ms</span>
            <span class="m-tel-sep">·</span>
            <span>{gameUI.fps} FPS</span>
          </span>
        {/if}
      </div>

      <div class="header-actions">
        {#if canSeeRoomSettings}
          <button
            type="button"
            id="btn-header-room-settings"
            class="btn-settings-quick"
            onclick={() => goToSlide(2)}
            title="Ir a Ajustes de Sala y Control de Partido"
          >
            <span aria-hidden="true">⚙️</span>
            <span>Ajustes</span>
          </button>
        {/if}

        {#if !gameUI.isPracticeMode}
          <button
            type="button"
            id="btn-header-copy-link"
            class="btn-copy-link"
            onclick={handleCopyLink}
            title="Copiar enlace directo a la sala"
          >
            <svg
              class="header-btn-svg"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              stroke-width="2"
            >
              <path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"></path>
              <path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"></path>
            </svg>
            <span>{copyStatus === 'copied' ? '¡COPIADO!' : 'COPIAR LINK'}</span>
          </button>
        {/if}

        <button
          type="button"
          id="btn-quick-close"
          class="btn-leave"
          onclick={handleLeave}
          title="Abandonar la sala"
        >
          <svg
            class="header-btn-svg"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            stroke-width="2"
          >
            <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"></path>
            <polyline points="16 17 21 12 16 7"></polyline>
            <line x1="21" y1="12" x2="9" y2="12"></line>
          </svg>
          <span>ABANDONAR</span>
        </button>

        {#if canClose}
          <button
            type="button"
            id="menu-close-btn"
            class="btn-close-x"
            onclick={handleClose}
            aria-label="Cerrar menú"
          >
            ✕
          </button>
        {/if}
      </div>
    </header>

    <TeamRosterPitchColumns
      {redPlayers}
      {bluePlayers}
      {specPlayers}
      {benchSeats}
      {roomCapacity}
      {redCaptain}
      {blueCaptain}
      {redTeamName}
      {redPrimaryColor}
      {redSecondaryColor}
      {redKitTertiary}
      {redHasOutline}
      {redKitBg}
      {redFormation}
      {blueTeamName}
      {bluePrimaryColor}
      {blueSecondaryColor}
      {blueKitTertiary}
      {blueHasOutline}
      {blueKitBg}
      {blueFormation}
      {localTeam}
      {canSwitchOwnTeam}
      {canManageBots}
      {canClearTeams}
      {isRedCaptainOrAdmin}
      {isBlueCaptainOrAdmin}
      {draggedPlayerId}
      {dragOverTeam}
      {dragOverZone}
      {isMatchStopped}
      {isMatchPaused}
      {isResumeCountdown}
      {isPauseLocked}
      {canDragPlayer}
      {onQuickJoinTeam}
      {onSelectTeamKitSource}
      {onAddBotTo}
      {onClearTeamList}
      {onSetRedKitVariant}
      {onSetBlueKitVariant}
      {onDragOver}
      {onZoneDragOver}
      {onDragLeave}
      {onDrop}
      {onZoneDrop}
      {onDragStart}
      {onDragEnd}
      {onPointerDown}
      {onPointerMove}
      {onPointerUp}
      {onPointerCancel}
      {onPlayerCardClick}
      {onStartMatch}
      {onStopMatch}
      {onPauseToggle}
    />
  </div>
</div>
