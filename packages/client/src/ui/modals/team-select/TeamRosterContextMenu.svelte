<script lang="ts">
  import { PLAYER_POSITIONS, type PlayerPosition } from '@legacyx/core';
  import { gameUI, type RosterPlayer, type TeamSlot } from '../../state/gameUI.svelte.js';
  import { soundFX } from '../../../audio/SoundFX.js';

  const {
    contextMenu,
    canManageBots,
    onClose,
    onMoveTeam,
    onAssignPosition
  }: {
    contextMenu: { visible: boolean; x: number; y: number; player: RosterPlayer | null };
    canManageBots: boolean;
    onClose: () => void;
    onMoveTeam: (team: TeamSlot) => void;
    onAssignPosition: (pos: PlayerPosition) => void;
  } = $props();

  const closeContextMenu = () => onClose();
  const handleContextMoveTeam = (team: TeamSlot) => onMoveTeam(team);
  const handleContextAssignPosition = (pos: PlayerPosition) => onAssignPosition(pos);
</script>

{#if contextMenu.visible && contextMenu.player}
  {@const ctxPlayer = contextMenu.player}
  {@const canAssignPos =
    (ctxPlayer.team === 'red' || ctxPlayer.team === 'blue') &&
    gameUI.canManageTeamPositions(ctxPlayer.team)}
  {@const canModerate = gameUI.isAdmin || gameUI.isHost}
  <div
    class="context-menu-backdrop"
    role="button"
    tabindex="-1"
    aria-label="Cerrar menú contextual"
    onclick={closeContextMenu}
    onkeydown={(e) => {
      if (e.key === 'Escape') closeContextMenu();
    }}
    oncontextmenu={(e) => {
      e.preventDefault();
      closeContextMenu();
    }}
  ></div>
  <div class="admin-context-menu" style="left: {contextMenu.x}px; top: {contextMenu.y}px;">
    <div class="menu-target-header">
      <span class="target-name">{ctxPlayer.name || ctxPlayer.nickname}</span>
    </div>

    {#if canAssignPos}
      <div class="ctx-position-section">
        <span class="ctx-pos-label">Posición en cancha:</span>
        <div class="ctx-pos-grid">
          {#each PLAYER_POSITIONS as posOpt (posOpt)}
            <button
              type="button"
              class="ctx-pos-btn role-{posOpt.toLowerCase()}"
              class:is-current={ctxPlayer.position === posOpt}
              onclick={() => handleContextAssignPosition(posOpt)}
            >
              {posOpt}
            </button>
          {/each}
        </div>
      </div>
    {/if}

    {#if ctxPlayer.isBot && canManageBots}
      <div class="ctx-position-section" data-testid="ctx-bot-difficulty">
        <span class="ctx-pos-label">Dificultad del Bot:</span>
        <div class="ctx-bot-diff-grid">
          {#each [['easy', 'Fácil'], ['medium', 'Medio'], ['hard', 'Difícil']] as [diffKey, diffLabel] (diffKey)}
            <button
              type="button"
              class="ctx-pos-btn"
              class:is-current={(ctxPlayer.botDifficulty ?? 'medium') === diffKey}
              onclick={() => {
                gameUI.setBotDifficulty(ctxPlayer.id, diffKey as 'easy' | 'medium' | 'hard');
                closeContextMenu();
              }}
            >
              {diffLabel}
            </button>
          {/each}
        </div>
        <button
          type="button"
          class="context-menu-item item-danger"
          onclick={() => {
            gameUI.removeBot(ctxPlayer.id);
            closeContextMenu();
          }}
        >
          <span>Eliminar Bot</span>
        </button>
      </div>
    {:else if canModerate}
      {#if ctxPlayer.team !== 'red'}
        <button
          type="button"
          class="context-menu-item item-move-red"
          onclick={() => handleContextMoveTeam('red')}
        >
          <span>Mover a Rojo</span>
        </button>
      {/if}
      {#if ctxPlayer.team !== 'spectator'}
        <button
          type="button"
          class="context-menu-item item-move-spec"
          onclick={() => handleContextMoveTeam('spectator')}
        >
          <span>Mover al Banquillo</span>
        </button>
      {/if}
      {#if ctxPlayer.team !== 'blue'}
        <button
          type="button"
          class="context-menu-item item-move-blue"
          onclick={() => handleContextMoveTeam('blue')}
        >
          <span>Mover a Azul</span>
        </button>
      {/if}
      {#if !ctxPlayer.isHost}
        <button
          type="button"
          class="context-menu-item"
          onclick={() => {
            soundFX.playUIClick();
            gameUI.togglePlayerAdmin(ctxPlayer.id);
            closeContextMenu();
          }}
        >
          <span>{ctxPlayer.isAdmin ? '✕ Quitar Admin' : '★ Dar Admin'}</span>
        </button>
        {#if ctxPlayer.id !== gameUI.localPlayerId}
          <button
            type="button"
            class="context-menu-item item-danger"
            onclick={() => {
              soundFX.playUIClick();
              gameUI.kickPlayer(ctxPlayer.id);
              closeContextMenu();
            }}
          >
            <span>Expulsar (Kick)</span>
          </button>
          <button
            type="button"
            class="context-menu-item item-danger"
            onclick={() => {
              soundFX.playUIClick();
              gameUI.banPlayer(ctxPlayer.id);
              closeContextMenu();
            }}
          >
            <span>Banear (Ban)</span>
          </button>
        {/if}
      {:else}
        <div class="context-menu-item disabled">
          <span>Anfitrión (Inmutable)</span>
        </div>
      {/if}
    {/if}
  </div>
{/if}
