<script lang="ts">
  import { gameUI, type RosterPlayer, type TeamSlot } from '../../state/gameUI.svelte.js';
  import AvatarWithFrame from '../../components/AvatarWithFrame.svelte';
  import { formatTimeLimit, formatGoalsLimit } from './teamSelectHelpers.js';

  const {
    specPlayers,
    benchSeats,
    roomCapacity,
    localTeam,
    canSwitchOwnTeam,
    draggedPlayerId,
    dragOverTeam,
    isMatchStopped,
    isMatchPaused,
    isResumeCountdown,
    isPauseLocked,
    canDragPlayer,
    onQuickJoinTeam,
    onDragOver,
    onDragLeave,
    onDrop,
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
    specPlayers: RosterPlayer[];
    benchSeats: Array<RosterPlayer | null>;
    roomCapacity: number;
    localTeam: TeamSlot;
    canSwitchOwnTeam: boolean;
    draggedPlayerId: number | null;
    dragOverTeam: TeamSlot | null;
    isMatchStopped: boolean;
    isMatchPaused: boolean;
    isResumeCountdown: boolean;
    isPauseLocked: boolean;
    canDragPlayer: (p: RosterPlayer) => boolean;
    onQuickJoinTeam: (team: TeamSlot) => void;
    onDragOver: (e: DragEvent, team: TeamSlot) => void;
    onDragLeave: (team: TeamSlot) => void;
    onDrop: (e: DragEvent, team: TeamSlot) => void;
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

  const handleQuickJoinTeam = (team: TeamSlot) => onQuickJoinTeam(team);
  const handleDragOver = (e: DragEvent, team: TeamSlot) => onDragOver(e, team);
  const handleDragLeave = (team: TeamSlot) => onDragLeave(team);
  const handleDrop = (e: DragEvent, team: TeamSlot) => onDrop(e, team);
  const handleDragStart = (e: DragEvent, p: RosterPlayer) => onDragStart(e, p);
  const handleDragEnd = () => onDragEnd();
  const handlePlayerPointerDown = (e: PointerEvent, p: RosterPlayer) => onPointerDown(e, p);
  const handlePlayerPointerMove = (e: PointerEvent, p: RosterPlayer) => onPointerMove(e, p);
  const handlePlayerPointerUp = (e: PointerEvent, p: RosterPlayer) => onPointerUp(e, p);
  const handlePlayerPointerCancel = (e: PointerEvent) => onPointerCancel(e);
  const handlePlayerCardClick = (e: MouseEvent, p: RosterPlayer) => onPlayerCardClick(e, p);
  const handleStartMatch = () => onStartMatch();
  const handleStopMatch = () => onStopMatch();
  const handlePauseToggle = () => onPauseToggle();
</script>

<section
  class="broadcast-center-col"
  data-team-column="spectator"
  class:is-drag-over={dragOverTeam === 'spectator'}
  ondragover={(e) => handleDragOver(e, 'spectator')}
  ondragleave={() => handleDragLeave('spectator')}
  ondrop={(e) => handleDrop(e, 'spectator')}
  aria-label="Banquillo Espectadores"
>
  <div class="center-spec-heading">
    <span class="banquillo-title">ESPECTADORES</span>
    <span class="banquillo-cap-badge">{specPlayers.length} / {roomCapacity} sillas</span>
  </div>

  <div class="dugout-middle-row">
    <div class="side-transfer-rail">
      <button
        type="button"
        class="rail-arrow-btn is-red"
        disabled={localTeam === 'red' || !canSwitchOwnTeam}
        onclick={() => handleQuickJoinTeam('red')}
        title="Unirse a Rojo"
        aria-label="Ir a Equipo Rojo">&lt;</button
      >
      <button
        type="button"
        class="rail-arrow-btn is-spec"
        disabled={localTeam === 'spectator' || !canSwitchOwnTeam}
        onclick={() => handleQuickJoinTeam('spectator')}
        title="Ir al Banquillo"
        aria-label="Ir al Banquillo">&gt;</button
      >
    </div>

    <div class="banquillo-dugout broadcast-dugout">
      <div class="banquillo-header">
        <span class="waiting-sub">Banquillo de Suplentes</span>
        <button
          type="button"
          class="bench-join-btn"
          disabled={localTeam === 'spectator' || !canSwitchOwnTeam}
          onclick={() => handleQuickJoinTeam('spectator')}>Sentarse</button
        >
      </div>

      <div id="specPlayersList" class="banquillo-chairs-grid broadcast-chairs custom-scrollbar">
        {#each benchSeats as chairPlayer, seatIdx (seatIdx)}
          {#if chairPlayer}
            {@const isDraggable = canDragPlayer(chairPlayer)}
            <div
              class="bench-seat-slot is-occupied"
              class:cursor-grab={isDraggable}
              class:is-dragging={draggedPlayerId === chairPlayer.id}
              role="button"
              tabindex="0"
              draggable={isDraggable}
              ondragstart={(e) => handleDragStart(e, chairPlayer)}
              ondragend={handleDragEnd}
              onpointerdown={(e) => handlePlayerPointerDown(e, chairPlayer)}
              onpointermove={(e) => handlePlayerPointerMove(e, chairPlayer)}
              onpointerup={(e) => handlePlayerPointerUp(e, chairPlayer)}
              onpointercancel={handlePlayerPointerCancel}
              onclick={(e) => handlePlayerCardClick(e, chairPlayer)}
              onkeydown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  handlePlayerCardClick(e as unknown as MouseEvent, chairPlayer);
                }
              }}
            >
              <span class="chair-num">{seatIdx + 1}</span>
              <div class="seat-backrest" aria-hidden="true"></div>
              <div class="seat-avatar-wrap">
                {#if !chairPlayer.isBot}
                  <AvatarWithFrame
                    avatarUrl={chairPlayer.isGuest ? null : chairPlayer.avatarUrl}
                    avatarPresetId={chairPlayer.avatarPresetId ?? 'preset_cyber_01'}
                    fallbackText={String(chairPlayer.avatar || chairPlayer.number || 'S')}
                    frameId={chairPlayer.isGuest
                      ? 'frame_default'
                      : (chairPlayer.frameId ?? 'frame_default')}
                    level={chairPlayer.level ?? 1}
                    prestige={chairPlayer.prestige ?? 0}
                    size="xs"
                    showLevelBadge={false}
                  />
                {:else}
                  <div class="slot-avatar spec">
                    {chairPlayer.avatar || chairPlayer.number || 'S'}
                  </div>
                {/if}
                {#if chairPlayer.isAdmin || chairPlayer.isHost}
                  <span class="seat-crown" title={chairPlayer.isHost ? 'Anfitrión' : 'Admin'}
                    >👑</span
                  >
                {/if}
              </div>
              <span class="seat-player-name">{chairPlayer.name || chairPlayer.nickname}</span>
            </div>
          {:else}
            <div
              class="bench-seat-slot is-empty"
              role="button"
              tabindex="0"
              aria-label="Silla vacía {seatIdx + 1}"
              onclick={() => handleQuickJoinTeam('spectator')}
              onkeydown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  handleQuickJoinTeam('spectator');
                }
              }}
            >
              <span class="chair-num">{seatIdx + 1}</span>
              <div class="seat-backrest empty-chair" aria-hidden="true"></div>
              <span class="seat-empty-plus">+</span>
            </div>
          {/if}
        {/each}
      </div>
    </div>

    <div class="side-transfer-rail">
      <button
        type="button"
        class="rail-arrow-btn is-blue"
        disabled={localTeam === 'blue' || !canSwitchOwnTeam}
        onclick={() => handleQuickJoinTeam('blue')}
        title="Unirse a Azul"
        aria-label="Ir a Equipo Azul">&gt;</button
      >
      <button
        type="button"
        class="rail-arrow-btn is-spec"
        disabled={localTeam === 'spectator' || !canSwitchOwnTeam}
        onclick={() => handleQuickJoinTeam('spectator')}
        title="Ir al Banquillo"
        aria-label="Ir al Banquillo">&lt;</button
      >
    </div>
  </div>

  <!-- Controles directos de Partido (Iniciar / Pausar / Detener) -->
  <div class="center-match-controls" data-testid="slide1-match-controls">
    {#if isMatchStopped}
      <button
        type="button"
        id="btn-slide1-match-toggle"
        class="slide1-match-btn is-start"
        disabled={!gameUI.isAdmin && !gameUI.isHost}
        onclick={handleStartMatch}
      >
        INICIAR PARTIDO
      </button>
    {:else}
      <div class="slide1-match-running">
        <button
          type="button"
          id="btn-slide1-match-toggle"
          class="slide1-match-btn is-stop"
          disabled={!gameUI.isAdmin && !gameUI.isHost}
          onclick={handleStopMatch}
        >
          DETENER
        </button>
        <button
          type="button"
          id="btn-slide1-fsm-pause"
          class="slide1-match-btn is-pause"
          class:is-resuming={isMatchPaused}
          disabled={(!gameUI.isAdmin && !gameUI.isHost) || isPauseLocked}
          onclick={handlePauseToggle}
        >
          {isResumeCountdown ? 'REANUDANDO...' : isMatchPaused ? 'REANUDAR' : 'PAUSAR'}
        </button>
      </div>
    {/if}
  </div>
</section>
