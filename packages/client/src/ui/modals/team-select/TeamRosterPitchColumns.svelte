<script lang="ts">
  import type { PlayerPosition } from '@legacyx/core';
  import { gameUI, type RosterPlayer, type TeamSlot } from '../../state/gameUI.svelte.js';
  import { clubStore } from '../../state/ClubStore.svelte.js';
  import AvatarWithFrame from '../../components/AvatarWithFrame.svelte';
  import TeamRosterBenchColumn from './TeamRosterBenchColumn.svelte';
  import {
    RED_ZONE_ORDER,
    BLUE_ZONE_ORDER,
    POSITION_META,
    getZonePlayers,
    botDifficultyLabel
  } from './teamSelectHelpers.js';

  const {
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
    onQuickJoinTeam,
    onSelectTeamKitSource,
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
    onQuickJoinTeam: (team: TeamSlot) => void;
    onSelectTeamKitSource: (source: 'personal' | 'club', team: 'red' | 'blue') => void;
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

  const handleQuickJoinTeam = (team: TeamSlot) => onQuickJoinTeam(team);
  const selectTeamKitSource = (source: 'personal' | 'club', team: 'red' | 'blue') =>
    onSelectTeamKitSource(source, team);
  function isLocalCaptainOf(team: TeamSlot): boolean {
    if (team !== 'red' && team !== 'blue') return false;
    const cap = team === 'red' ? redCaptain : blueCaptain;
    return Boolean(cap && cap.id === gameUI.localPlayerId);
  }
  function canOpenContextMenuFor(player: RosterPlayer): boolean {
    if (gameUI.isAdmin || gameUI.isHost) return true;
    return (player.team === 'red' || player.team === 'blue') && isLocalCaptainOf(player.team);
  }
  const handleAddBotTo = (team: 'red' | 'blue') => onAddBotTo(team);
  const handleClearTeamList = (team: 'red' | 'blue') => onClearTeamList(team);
  const handleSetRedKitVariant = (v: 'home' | 'away') => onSetRedKitVariant(v);
  const handleSetBlueKitVariant = (v: 'home' | 'away') => onSetBlueKitVariant(v);
  const handleDragOver = (e: DragEvent, team: TeamSlot) => onDragOver(e, team);
  const handleZoneDragOver = (e: DragEvent, team: 'red' | 'blue', pos: PlayerPosition) =>
    onZoneDragOver(e, team, pos);
  const handleDragLeave = (team: TeamSlot) => onDragLeave(team);
  const handleDrop = (e: DragEvent, team: TeamSlot) => onDrop(e, team);
  const handleZoneDrop = (e: DragEvent, team: 'red' | 'blue', pos: PlayerPosition) =>
    onZoneDrop(e, team, pos);
  const handleDragStart = (e: DragEvent, p: RosterPlayer) => onDragStart(e, p);
  const handleDragEnd = () => onDragEnd();
  const handlePlayerPointerDown = (e: PointerEvent, p: RosterPlayer) => onPointerDown(e, p);
  const handlePlayerPointerMove = (e: PointerEvent, p: RosterPlayer) => onPointerMove(e, p);
  const handlePlayerPointerUp = (e: PointerEvent, p: RosterPlayer) => onPointerUp(e, p);
  const handlePlayerPointerCancel = (e: PointerEvent) => onPointerCancel(e);
  const handlePlayerCardClick = (e: MouseEvent, p: RosterPlayer) => onPlayerCardClick(e, p);
</script>

{#snippet playerPitchToken(p: RosterPlayer, team: 'red' | 'blue')}
  {@const isCaptain = team === 'red' ? p.id === redCaptain?.id : p.id === blueCaptain?.id}
  {@const isDraggable = canDragPlayer(p)}
  {@const tertiary = team === 'red' ? redKitTertiary : blueKitTertiary}
  {@const primary = team === 'red' ? redPrimaryColor : bluePrimaryColor}
  <div
    class="pitch-player-token {team}-token"
    class:is-captain={isCaptain}
    class:cursor-grab={isDraggable}
    class:cursor-not-allowed={!isDraggable}
    class:is-dragging={draggedPlayerId === p.id}
    role="button"
    tabindex="0"
    draggable={isDraggable}
    ondragstart={(e) => handleDragStart(e, p)}
    ondragend={handleDragEnd}
    onpointerdown={(e) => handlePlayerPointerDown(e, p)}
    onpointermove={(e) => handlePlayerPointerMove(e, p)}
    onpointerup={(e) => handlePlayerPointerUp(e, p)}
    onpointercancel={handlePlayerPointerCancel}
    onclick={(e) => handlePlayerCardClick(e, p)}
    onkeydown={(e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        handlePlayerCardClick(e as unknown as MouseEvent, p);
      }
    }}
    title={canOpenContextMenuFor(p)
      ? 'Haz clic o arrastra para organizar posición'
      : p.name || p.nickname}
  >
    <div class="token-avatar-wrap">
      {#if !p.isBot}
        <AvatarWithFrame
          avatarUrl={p.isGuest ? null : p.avatarUrl}
          avatarPresetId={p.avatarPresetId ?? 'preset_cyber_01'}
          fallbackText={String(p.avatar || p.number || '1')}
          frameId={p.isGuest ? 'frame_default' : (p.frameId ?? 'frame_default')}
          level={p.level ?? 1}
          prestige={p.prestige ?? 0}
          size="xs"
          showLevelBadge={false}
        />
      {:else}
        <div class="slot-avatar {team}" style="color: {tertiary};">
          {p.avatar || p.number || '1'}
        </div>
      {/if}
      {#if p.isAdmin || p.isHost}
        <span class="token-crown" title={p.isHost ? 'Anfitrión de la sala' : 'Administrador'}
          >👑</span
        >
      {/if}
      {#if isCaptain}
        <span
          class="token-captain-c"
          style="background-color: {primary}; color: {tertiary};"
          title="Capitán del equipo">C</span
        >
      {/if}
      {#if p.isBot}
        <span class="token-bot-badge" title="Bot IA ({botDifficultyLabel(p.botDifficulty)})"
          >{botDifficultyLabel(p.botDifficulty)}</span
        >
      {/if}
    </div>
    <span class="token-nickname">{p.name || p.nickname}</span>
  </div>
{/snippet}

<div class="pitch-lineup-workspace broadcast-3col" data-testid="broadcast-lineup-3col">
  <section
    class="broadcast-team-col red-col"
    data-team-column="red"
    class:is-drag-over={dragOverTeam === 'red'}
    ondragover={(e) => handleDragOver(e, 'red')}
    ondragleave={() => handleDragLeave('red')}
    ondrop={(e) => handleDrop(e, 'red')}
    aria-label="Columna Equipo Rojo"
  >
    <div
      class="pitch-team-bar red-bar captain-bicolor-header"
      style="--captain-local-primary: {redPrimaryColor}; background: {redKitBg}; border: {redHasOutline
        ? '1.5px solid #000000'
        : 'none'};"
    >
      <span
        class="team-name"
        style="color: {redKitTertiary}; {redHasOutline
          ? '-webkit-text-stroke: 2px #000000; paint-order: stroke fill;'
          : 'text-shadow: 0 1px 2px rgba(0, 0, 0, 0.75);'}"
        >{redTeamName} ({redPlayers.length})</span
      >
      <div class="bench-header-actions">
        <div class="kit-variant-toggles" role="group" aria-label="Equipación del equipo rojo">
          <button
            type="button"
            class="kit-variant-btn"
            class:active={gameUI.redKitVariant === 'home'}
            disabled={!isRedCaptainOrAdmin}
            onclick={() => handleSetRedKitVariant('home')}>Local</button
          >
          <button
            type="button"
            class="kit-variant-btn"
            class:active={gameUI.redKitVariant === 'away'}
            disabled={!isRedCaptainOrAdmin}
            onclick={() => handleSetRedKitVariant('away')}>Visit.</button
          >
        </div>
        <button
          type="button"
          class="bench-join-btn"
          disabled={localTeam === 'red' || !canSwitchOwnTeam}
          onclick={() => handleQuickJoinTeam('red')}>+ Unirse</button
        >
      </div>
    </div>

    <div class="formation-controls-row">
      {#if canManageBots}
        <button
          type="button"
          class="formation-action-btn is-add-bot"
          data-testid="btn-add-bot-red"
          title="Añadir Bot al equipo Rojo"
          onclick={() => handleAddBotTo('red')}
        >
          <span>+ Bot</span>
        </button>
      {/if}
      <div class="formation-badge red-formation">{redFormation}</div>
      {#if clubStore.myClub && (isLocalCaptainOf('red') || (gameUI.isHost && localTeam === 'red'))}
        <div class="kit-source-toggle" role="group" aria-label="Origen de equipación roja">
          <button
            type="button"
            class="kit-src-btn"
            class:active={gameUI.kitSource === 'personal'}
            onclick={() => selectTeamKitSource('personal', 'red')}>Personal</button
          >
          <button
            type="button"
            class="kit-src-btn"
            class:active={gameUI.kitSource === 'club'}
            onclick={() => selectTeamKitSource('club', 'red')}
            >Club [{clubStore.myClub.acronym}]</button
          >
        </div>
      {/if}
      {#if canClearTeams}
        <button
          type="button"
          class="formation-action-btn is-clear"
          data-testid="btn-clear-red"
          disabled={redPlayers.length === 0}
          title="Vaciar equipo Rojo"
          onclick={() => handleClearTeamList('red')}
        >
          <span aria-hidden="true">🗑</span>
          <span>Vaciar</span>
        </button>
      {/if}
    </div>

    <div id="redPlayersList" class="vertical-half-pitch red-pitch custom-scrollbar-red">
      <div class="vpitch-goal-arc top-goal" aria-hidden="true"></div>
      <div class="vpitch-mid-curve bottom-curve" aria-hidden="true"></div>
      {#each RED_ZONE_ORDER as zonePos (zonePos)}
        {@const zoneMembers = getZonePlayers(redPlayers, zonePos)}
        <div
          class="pitch-zone-col vertical-zone zone-{zonePos.toLowerCase()}"
          data-zone-team="red"
          data-zone-pos={zonePos}
          role="region"
          aria-label="Zona {POSITION_META[zonePos].title} Rojo"
          class:is-zone-hover={dragOverZone?.team === 'red' && dragOverZone?.pos === zonePos}
          ondragover={(e) => handleZoneDragOver(e, 'red', zonePos)}
          ondrop={(e) => handleZoneDrop(e, 'red', zonePos)}
        >
          <span
            class="zone-header-pill role-{zonePos.toLowerCase()}"
            title={POSITION_META[zonePos].title}
          >
            {POSITION_META[zonePos].label}
          </span>
          <div class="zone-players-stack vertical-stack">
            {#each zoneMembers as p (p.id)}
              {@render playerPitchToken(p, 'red')}
            {/each}
          </div>
        </div>
      {/each}
    </div>
  </section>

  <TeamRosterBenchColumn
    {specPlayers}
    {benchSeats}
    {roomCapacity}
    {localTeam}
    {canSwitchOwnTeam}
    {draggedPlayerId}
    {dragOverTeam}
    {isMatchStopped}
    {isMatchPaused}
    {isResumeCountdown}
    {isPauseLocked}
    {canDragPlayer}
    {onQuickJoinTeam}
    {onDragOver}
    {onDragLeave}
    {onDrop}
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

  <section
    class="broadcast-team-col blue-col"
    data-team-column="blue"
    class:is-drag-over={dragOverTeam === 'blue'}
    ondragover={(e) => handleDragOver(e, 'blue')}
    ondragleave={() => handleDragLeave('blue')}
    ondrop={(e) => handleDrop(e, 'blue')}
    aria-label="Columna Equipo Azul"
  >
    <div
      class="pitch-team-bar blue-bar captain-bicolor-header"
      style="--captain-visitor-primary: {bluePrimaryColor}; background: {blueKitBg}; border: {blueHasOutline
        ? '1.5px solid #000000'
        : 'none'};"
    >
      <span
        class="team-name"
        style="color: {blueKitTertiary}; {blueHasOutline
          ? '-webkit-text-stroke: 2px #000000; paint-order: stroke fill;'
          : 'text-shadow: 0 1px 2px rgba(0, 0, 0, 0.75);'}"
        >{blueTeamName} ({bluePlayers.length})</span
      >
      <div class="bench-header-actions">
        <div class="kit-variant-toggles" role="group" aria-label="Equipación del equipo azul">
          <button
            type="button"
            class="kit-variant-btn"
            class:active={gameUI.blueKitVariant === 'home'}
            disabled={!isBlueCaptainOrAdmin}
            onclick={() => handleSetBlueKitVariant('home')}>Local</button
          >
          <button
            type="button"
            class="kit-variant-btn"
            class:active={gameUI.blueKitVariant === 'away'}
            disabled={!isBlueCaptainOrAdmin}
            onclick={() => handleSetBlueKitVariant('away')}>Visit.</button
          >
        </div>
        <button
          type="button"
          class="bench-join-btn"
          disabled={localTeam === 'blue' || !canSwitchOwnTeam}
          onclick={() => handleQuickJoinTeam('blue')}>+ Unirse</button
        >
      </div>
    </div>

    <div class="formation-controls-row">
      {#if canManageBots}
        <button
          type="button"
          class="formation-action-btn is-add-bot"
          data-testid="btn-add-bot-blue"
          title="Añadir Bot al equipo Azul"
          onclick={() => handleAddBotTo('blue')}
        >
          <span>+ Bot</span>
        </button>
      {/if}
      {#if clubStore.myClub && (isLocalCaptainOf('blue') || (gameUI.isHost && localTeam === 'blue'))}
        <div class="kit-source-toggle" role="group" aria-label="Origen de equipación azul">
          <button
            type="button"
            class="kit-src-btn"
            class:active={gameUI.kitSource === 'personal'}
            onclick={() => selectTeamKitSource('personal', 'blue')}>Personal</button
          >
          <button
            type="button"
            class="kit-src-btn"
            class:active={gameUI.kitSource === 'club'}
            onclick={() => selectTeamKitSource('club', 'blue')}
            >Club [{clubStore.myClub.acronym}]</button
          >
        </div>
      {/if}
      <div class="formation-badge blue-formation">{blueFormation}</div>
      {#if canClearTeams}
        <button
          type="button"
          class="formation-action-btn is-clear"
          data-testid="btn-clear-blue"
          disabled={bluePlayers.length === 0}
          title="Vaciar equipo Azul"
          onclick={() => handleClearTeamList('blue')}
        >
          <span aria-hidden="true">🗑</span>
          <span>Vaciar</span>
        </button>
      {/if}
    </div>

    <div id="bluePlayersList" class="vertical-half-pitch blue-pitch custom-scrollbar">
      <div class="vpitch-goal-arc top-goal" aria-hidden="true"></div>
      <div class="vpitch-mid-curve bottom-curve" aria-hidden="true"></div>
      {#each RED_ZONE_ORDER as zonePos (zonePos)}
        {@const zoneMembers = getZonePlayers(bluePlayers, zonePos)}
        <div
          class="pitch-zone-col vertical-zone zone-{zonePos.toLowerCase()}"
          data-zone-team="blue"
          data-zone-pos={zonePos}
          role="region"
          aria-label="Zona {POSITION_META[zonePos].title} Azul"
          class:is-zone-hover={dragOverZone?.team === 'blue' && dragOverZone?.pos === zonePos}
          ondragover={(e) => handleZoneDragOver(e, 'blue', zonePos)}
          ondrop={(e) => handleZoneDrop(e, 'blue', zonePos)}
        >
          <span
            class="zone-header-pill role-{zonePos.toLowerCase()}"
            title={POSITION_META[zonePos].title}
          >
            {POSITION_META[zonePos].label}
          </span>
          <div class="zone-players-stack vertical-stack">
            {#each zoneMembers as p (p.id)}
              {@render playerPitchToken(p, 'blue')}
            {/each}
          </div>
        </div>
      {/each}
    </div>
  </section>
</div>
