import { PLAYER_POSITIONS, type PlayerPosition } from '@legacyx/core';
import { gameUI, type RosterPlayer, type TeamSlot } from '../../state/gameUI.svelte.js';
import { soundFX } from '../../../audio/SoundFX.js';
import { playerCardStore } from '../../state/playerCardStore.svelte.js';

const POINTER_DRAG_THRESHOLD_PX = 10;

export function createTeamDragController(opts: {
  getRedCaptainId: () => number | null;
  getBlueCaptainId: () => number | null;
  onTeamChange: (playerId: number, team: TeamSlot) => void;
}) {
  let draggedPlayerId = $state<number | null>(null);
  let dragOverTeam = $state<TeamSlot | null>(null);
  let dragOverZone = $state<{ team: 'red' | 'blue'; pos: PlayerPosition } | null>(null);
  let wasDragged = $state(false);
  let dragStartTime = 0;

  let pointerDragPlayerId = $state<number | null>(null);
  let pointerDragId = $state<number | null>(null);
  let pointerStartX = 0;
  let pointerStartY = 0;
  let pointerHasMoved = false;

  function isLocalCaptainOf(team: TeamSlot): boolean {
    if (team !== 'red' && team !== 'blue') return false;
    const capId = team === 'red' ? opts.getRedCaptainId() : opts.getBlueCaptainId();
    return Boolean(capId !== null && capId === gameUI.localPlayerId);
  }

  function canDragPlayer(player: RosterPlayer): boolean {
    if (gameUI.isAdmin || gameUI.isHost) return true;
    if ((player.team === 'red' || player.team === 'blue') && isLocalCaptainOf(player.team)) {
      return true;
    }
    return !gameUI.teamsLocked && player.id === gameUI.localPlayerId;
  }

  function resolveDropTargetAtPoint(clientX: number, clientY: number) {
    if (typeof document === 'undefined' || typeof document.elementFromPoint !== 'function') {
      return { team: null as TeamSlot | null, zone: null as PlayerPosition | null };
    }
    const hitEl = document.elementFromPoint(clientX, clientY);
    const zoneEl = hitEl?.closest?.('[data-zone-team]') as HTMLElement | null;
    if (zoneEl) {
      const zTeam = zoneEl.dataset.zoneTeam;
      const zPos = zoneEl.dataset.zonePos as PlayerPosition | undefined;
      if ((zTeam === 'red' || zTeam === 'blue') && zPos && PLAYER_POSITIONS.includes(zPos)) {
        return { team: zTeam as TeamSlot, zone: zPos };
      }
    }
    const raw = (hitEl?.closest?.('[data-team-column]') as HTMLElement | null)?.dataset?.teamColumn;
    if (raw === 'red' || raw === 'spectator' || raw === 'blue') {
      return { team: raw as TeamSlot, zone: null as PlayerPosition | null };
    }
    return { team: null as TeamSlot | null, zone: null as PlayerPosition | null };
  }

  function applyDropMove(
    player: RosterPlayer,
    targetTeam: TeamSlot | null,
    targetZone: PlayerPosition | null
  ) {
    if (!targetTeam) return;
    if (
      targetTeam === player.team &&
      targetZone &&
      (targetTeam === 'red' || targetTeam === 'blue')
    ) {
      gameUI.changePlayerPosition(player.id, targetZone);
      return;
    }
    if (targetTeam !== player.team) {
      if (!gameUI.isAdmin && !gameUI.isHost && player.id !== gameUI.localPlayerId) return;
      soundFX.playUIClick();
      if (gameUI.changeTeam(player.id, targetTeam)) {
        opts.onTeamChange(player.id, targetTeam);
        if (targetZone && (targetTeam === 'red' || targetTeam === 'blue')) {
          gameUI.changePlayerPosition(player.id, targetZone);
        }
      }
    }
  }

  function handlePointerDown(e: PointerEvent, player: RosterPlayer) {
    if (!canDragPlayer(player) || (typeof e.button === 'number' && e.button !== 0)) return;
    pointerDragPlayerId = player.id;
    pointerDragId = e.pointerId;
    pointerStartX = e.clientX;
    pointerStartY = e.clientY;
    pointerHasMoved = false;
    if (e.pointerType === 'touch' || e.pointerType === 'pen') {
      (e.currentTarget as HTMLElement | null)?.setPointerCapture?.(e.pointerId);
    }
  }

  function handlePointerMove(e: PointerEvent, player: RosterPlayer) {
    if (
      pointerDragPlayerId !== player.id ||
      (pointerDragId !== null && e.pointerId !== pointerDragId)
    ) {
      return;
    }
    if (
      !pointerHasMoved &&
      Math.hypot(e.clientX - pointerStartX, e.clientY - pointerStartY) <= POINTER_DRAG_THRESHOLD_PX
    ) {
      return;
    }
    if (!pointerHasMoved) {
      pointerHasMoved = true;
      draggedPlayerId = player.id;
      wasDragged = true;
      dragStartTime = Date.now();
      playerCardStore.close();
      (e.currentTarget as HTMLElement | null)?.setPointerCapture?.(e.pointerId);
    }
    const hit = resolveDropTargetAtPoint(e.clientX, e.clientY);
    dragOverTeam = hit.team;
    dragOverZone =
      hit.zone && (hit.team === 'red' || hit.team === 'blue')
        ? { team: hit.team, pos: hit.zone }
        : null;
  }

  function handlePointerUp(e: PointerEvent, player: RosterPlayer) {
    if (
      pointerDragPlayerId !== player.id ||
      (pointerDragId !== null && e.pointerId !== pointerDragId)
    ) {
      return;
    }
    if (pointerHasMoved) {
      const hit = resolveDropTargetAtPoint(e.clientX, e.clientY);
      const targetTeam = hit.team ?? dragOverTeam;
      const targetZone = hit.zone ?? dragOverZone?.pos ?? null;
      dragOverTeam = null;
      dragOverZone = null;
      draggedPlayerId = null;
      applyDropMove(player, targetTeam, targetZone);
      dragStartTime = Date.now();
      setTimeout(() => {
        wasDragged = false;
      }, 150);
    }
    (e.currentTarget as HTMLElement | null)?.releasePointerCapture?.(e.pointerId);
    pointerDragPlayerId = null;
    pointerDragId = null;
    pointerHasMoved = false;
  }

  function handlePointerCancel(e: PointerEvent) {
    (e.currentTarget as HTMLElement | null)?.releasePointerCapture?.(e.pointerId);
    pointerDragPlayerId = null;
    pointerDragId = null;
    pointerHasMoved = false;
    dragOverTeam = null;
    dragOverZone = null;
    draggedPlayerId = null;
    setTimeout(() => {
      wasDragged = false;
    }, 150);
  }

  function handleDragStart(e: DragEvent, player: RosterPlayer) {
    if (!canDragPlayer(player)) {
      e.preventDefault();
      return;
    }
    playerCardStore.close();
    draggedPlayerId = player.id;
    wasDragged = true;
    dragStartTime = Date.now();
    if (e.dataTransfer) {
      e.dataTransfer.setData('text/plain', String(player.id));
      e.dataTransfer.effectAllowed = 'move';
    }
  }

  function handleDragEnd() {
    draggedPlayerId = null;
    dragOverTeam = null;
    dragOverZone = null;
    setTimeout(() => {
      wasDragged = false;
    }, 150);
  }

  function handleDragOver(e: DragEvent, team: TeamSlot) {
    e.preventDefault();
    if (e.dataTransfer) e.dataTransfer.dropEffect = 'move';
    dragOverTeam = team;
  }

  function handleZoneDragOver(e: DragEvent, team: 'red' | 'blue', pos: PlayerPosition) {
    e.preventDefault();
    e.stopPropagation();
    if (e.dataTransfer) e.dataTransfer.dropEffect = 'move';
    dragOverTeam = team;
    dragOverZone = { team, pos };
  }

  function handleDragLeave(team: TeamSlot) {
    if (dragOverTeam === team) dragOverTeam = null;
  }

  function completeDrop(e: DragEvent, targetTeam: TeamSlot, targetPos: PlayerPosition | null) {
    e.preventDefault();
    if (targetPos) e.stopPropagation();
    const idStr = e.dataTransfer?.getData('text/plain');
    const playerId = idStr ? Number(idStr) : draggedPlayerId;
    dragOverTeam = null;
    dragOverZone = null;
    draggedPlayerId = null;
    if (playerId !== null && !isNaN(playerId)) {
      const p = gameUI.players.find((item) => item.id === playerId);
      if (p) applyDropMove(p, targetTeam, targetPos);
    }
    setTimeout(() => {
      wasDragged = false;
    }, 150);
  }

  return {
    get draggedPlayerId() {
      return draggedPlayerId;
    },
    get dragOverTeam() {
      return dragOverTeam;
    },
    get dragOverZone() {
      return dragOverZone;
    },
    get isDragging() {
      return draggedPlayerId !== null || pointerDragPlayerId !== null;
    },
    get recentlyDragged() {
      return wasDragged || Date.now() - dragStartTime < 200;
    },
    isLocalCaptainOf,
    canDragPlayer,
    handlePointerDown,
    handlePointerMove,
    handlePointerUp,
    handlePointerCancel,
    handleDragStart,
    handleDragEnd,
    handleDragOver,
    handleZoneDragOver,
    handleDragLeave,
    completeDrop
  };
}
