/**
 * Física determinista de Explosiones de Gol (Rocket League style) durante GOAL / CELEBRATION.
 * - 100% libre de DOM y asignaciones por tick.
 * - Ejecutado exclusivamente fuera de PLAYING.
 */

import type { GoalExplosionPhysicsType } from '../protocol/ControlMessages.js';

export interface ExplosionBody {
  pos: { x: number; y: number };
  vel: { x: number; y: number };
}

export const DEFAULT_GOAL_EXPLOSION_DURATION_TICKS = 180; // 3.0s @ 60Hz

export interface GoalExplosionState {
  active: boolean;
  physicsType: GoalExplosionPhysicsType;
  explosionId: string;
  scorerPlayerId: number | null;
  originX: number;
  originY: number;
  tickElapsed: number;
  durationTicks: number;
}

export function createInitialGoalExplosionState(): GoalExplosionState {
  return {
    active: false,
    physicsType: 'radial_push',
    explosionId: 'explosion_cyber_wave',
    scorerPlayerId: null,
    originX: 0,
    originY: 0,
    tickElapsed: 0,
    durationTicks: DEFAULT_GOAL_EXPLOSION_DURATION_TICKS
  };
}

export function resetGoalExplosionState(state: GoalExplosionState): void {
  state.active = false;
  state.tickElapsed = 0;
  state.scorerPlayerId = null;
}

export function triggerGoalExplosionState(
  state: GoalExplosionState,
  originX: number,
  originY: number,
  physicsType: GoalExplosionPhysicsType = 'radial_push',
  explosionId: string = 'explosion_cyber_wave',
  scorerPlayerId: number | null = null,
  durationTicks: number = DEFAULT_GOAL_EXPLOSION_DURATION_TICKS
): void {
  state.active = true;
  state.originX = Number.isFinite(originX) ? originX : 0;
  state.originY = Number.isFinite(originY) ? originY : 0;
  state.physicsType = physicsType;
  state.explosionId = explosionId || 'explosion_cyber_wave';
  state.scorerPlayerId = scorerPlayerId;
  state.tickElapsed = 0;
  state.durationTicks = Math.max(
    1,
    Math.floor(durationTicks || DEFAULT_GOAL_EXPLOSION_DURATION_TICKS)
  );
}

function applyRadialImpulseToDisc(
  disc: ExplosionBody,
  originX: number,
  originY: number,
  numerator: number,
  minImp: number,
  maxImp: number
): void {
  const dx = disc.pos.x - originX;
  const dy = disc.pos.y - originY;
  const distSq = dx * dx + dy * dy;
  let nx = 1;
  let ny = 0;
  let dist = 28;
  if (distSq > 1e-8) {
    dist = Math.sqrt(distSq);
    nx = dx / dist;
    ny = dy / dist;
  } else {
    nx = originX >= 0 ? -1 : 1;
    ny = 0;
  }
  const clampedDist = dist < 48 ? 48 : dist;
  let imp = numerator / clampedDist;
  if (imp < minImp) imp = minImp;
  else if (imp > maxImp) imp = maxImp;
  disc.vel.x += nx * imp;
  disc.vel.y += ny * imp;
}

export function stepGoalExplosionImpulse(
  state: GoalExplosionState,
  discs: Iterable<ExplosionBody>
): void {
  if (!state.active) return;

  const t = state.tickElapsed;
  const ox = state.originX;
  const oy = state.originY;

  if (state.physicsType === 'radial_push') {
    if (t === 0) {
      for (const disc of discs) {
        applyRadialImpulseToDisc(disc, ox, oy, 180000, 260, 960);
      }
    }
  } else if (state.physicsType === 'black_hole') {
    // Centro de succión levemente por delante de la línea de gol para concentrar discos en la boca del arco
    // sin que sobrepasen ox antes de la detonación en el tick 90.
    const focusX = ox >= 0 ? ox - 32 : ox + 32;
    if (t < 90) {
      for (const disc of discs) {
        const dx = focusX - disc.pos.x;
        const dy = oy - disc.pos.y;
        const distSq = dx * dx + dy * dy;
        if (distSq > 784) {
          const dist = Math.sqrt(distSq);
          const nx = dx / dist;
          const ny = dy / dist;
          const pull = Math.max(12, Math.min(28, 10 + dist * 0.024));
          disc.vel.x = disc.vel.x * 0.92 + nx * pull;
          disc.vel.y = disc.vel.y * 0.92 + ny * pull;
        } else {
          // Suspensión estable en el núcleo antes del estallido
          disc.vel.x *= 0.72;
          disc.vel.y *= 0.72;
        }
      }
    } else if (t === 90) {
      // Estallido radial expansivo potente en el tick 90 (1.5s) expulsando todos los discos hacia el campo
      for (const disc of discs) {
        applyRadialImpulseToDisc(disc, ox, oy, 220000, 340, 1080);
      }
    }
  } else if (state.physicsType === 'seismic_pulse') {
    if (t === 0) {
      for (const disc of discs) {
        applyRadialImpulseToDisc(disc, ox, oy, 150000, 220, 780);
      }
    } else if (t === 35) {
      for (const disc of discs) {
        applyRadialImpulseToDisc(disc, ox, oy, 175000, 260, 880);
      }
    }
  }

  state.tickElapsed = t + 1;
  if (state.tickElapsed >= state.durationTicks) {
    state.active = false;
  }
}
