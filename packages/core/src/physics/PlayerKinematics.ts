import {
  INPUT_UP,
  INPUT_DOWN,
  INPUT_LEFT,
  INPUT_RIGHT,
  INPUT_KICK,
  INPUT_TURBO,
  INPUT_DASH,
  INPUT_MOUSE_AIM,
  INPUT_MOUSE_ACTIVE,
  DASH_TICKS
} from '../game/Player.js';
import {
  resolveGoalAndPitchBoundaries,
  resolveDiscSegmentCollision,
  resolveDiscDiscCollision,
  KickoffPhysicsContext,
  StadiumBoundariesConfig
} from './ContinuousCollision.js';
import { PhysicsWorld } from './PhysicsWorld.js';
import { Stadium } from '../stadiums/Stadium.js';
import {
  Disc,
  COLLISION_GROUP_RED,
  COLLISION_GROUP_BLUE,
  COLLISION_GROUP_ALL
} from '../entities/Disc.js';
import { DEFAULT_GAMEPLAY_CONFIG } from '../game/GameConfig.js';

export interface KinematicsConfig {
  playerAcceleration?: number;
  kickingAcceleration?: number;
  playerMaxSpeed?: number;
  boostMultiplier?: number;
  turboMultiplier?: number;
  turboStaminaDrain?: number;
  dashDistance?: number;
  dashCooldown?: number;
  dashesPerFullBar?: number;
  dashStaminaCost?: number;
  dashSlowdownDuration?: number;
  dashSlowdownPercent?: number;
  staminaRechargeRate?: number;
  staminaRechargeDelay?: number;
  staminaRegenMoving?: boolean;
  staminaRegenMovingRate?: number;
  playerFriction?: number;
  dashEnabled?: boolean;
  turboEnabled?: boolean;
}

export interface PlayerKinematicsInput {
  inputMask?: number;
  aimAngle?: number | null;
  aimThrottle?: number;
}

export interface PlayerKinematicsState {
  pos: { x: number; y: number };
  vel: { x: number; y: number };
  radius: number;
  stamina: number;
  staminaIdleTimer?: number;
  staminaRegenUnlocked?: boolean;
  isDashing: boolean;
  dashTicksRemaining: number;
  dashCooldownTimer: number;
  dashSlowdownTimer?: number;
  dashDirX: number;
  dashDirY: number;
  isTurbo: boolean;
  kicking?: boolean;
  prevDashState?: boolean;
  triggerDash?: boolean;
  team: 'red' | 'blue' | 'spec' | number;
}

export interface StepKinematicsOptions {
  skipSubsteps?: boolean;
  suppressSpeedClamp?: boolean;
}

// Objetos scratch preasignados a nivel de módulo para Zero-GC en stepPlayerKinematics (60–240 Hz)
const SCRATCH_BOUNDARIES: StadiumBoundariesConfig = {
  halfWidth: 600,
  halfHeight: 270,
  goalHalfHeight: 85,
  goalDepth: 35,
  runOff: 0,
  postRadius: 8
};

const SCRATCH_KINEMATICS_DISC = new Disc({
  id: 99999,
  x: 0,
  y: 0,
  radius: 15,
  mass: 2,
  damping: 0.96,
  bounciness: 0.5,
  cGroup: COLLISION_GROUP_RED,
  cMask: COLLISION_GROUP_ALL,
  isBall: false
});

/**
 * Deterministic, Zero-GC isomorphic player kinematics step.
 * Executes exactly 1 tick (dt = 1/60s, SUBSTEPS = 4) identically on Host and Client.
 */
export function stepPlayerKinematics(
  player: PlayerKinematicsState,
  input: PlayerKinematicsInput,
  stadium?: Stadium | StadiumBoundariesConfig | null,
  kickoff?: KickoffPhysicsContext | null,
  config?: KinematicsConfig,
  dt: number = 1 / 60,
  options?: StepKinematicsOptions
): void {
  // 1. Dash cooldown and post-dash slowdown decay
  if (player.dashCooldownTimer > 0) {
    player.dashCooldownTimer = Math.max(0, player.dashCooldownTimer - dt);
  }
  if ((player.dashSlowdownTimer ?? 0) > 0 && !player.isDashing) {
    player.dashSlowdownTimer = Math.max(0, (player.dashSlowdownTimer ?? 0) - dt);
  }

  // 2. Parse input mask & continuous 360° aim
  const mask = input.inputMask ?? 0;
  let uMoveX = 0;
  let uMoveY = 0;
  let moveThrottle = 0;

  const isMouseActive =
    ((mask & INPUT_MOUSE_ACTIVE) !== 0 || (mask & INPUT_MOUSE_AIM) !== 0) &&
    input.aimAngle !== null &&
    input.aimAngle !== undefined &&
    input.aimAngle !== 0xff &&
    (input.aimThrottle ?? 0) > 0;

  if (isMouseActive && typeof input.aimAngle === 'number') {
    moveThrottle = Math.max(0, Math.min(1, input.aimThrottle ?? 1));
    uMoveX = Math.cos(input.aimAngle);
    uMoveY = Math.sin(input.aimAngle);
  } else {
    let dirX = 0;
    let dirY = 0;
    if (mask & INPUT_UP) dirY -= 1;
    if (mask & INPUT_DOWN) dirY += 1;
    if (mask & INPUT_LEFT) dirX -= 1;
    if (mask & INPUT_RIGHT) dirX += 1;

    if (dirX !== 0 || dirY !== 0) {
      const len = Math.hypot(dirX, dirY);
      uMoveX = dirX / len;
      uMoveY = dirY / len;
      moveThrottle = 1.0;
    }
  }

  const hasMoveInput = moveThrottle > 0;
  const vSpeed = Math.hypot(player.vel.x, player.vel.y);

  // 3. Dash evaluation (Rising edge trigger or triggerDash flag)
  const isDashKeyDown = (mask & INPUT_DASH) !== 0;
  const wantsDash = Boolean(player.triggerDash || (isDashKeyDown && !player.prevDashState));
  const dashesPerFullBar = config?.dashesPerFullBar ?? DEFAULT_GAMEPLAY_CONFIG.dashesPerFullBar;
  const hasExplicitDashCost =
    typeof config?.dashStaminaCost === 'number' && Number.isFinite(config.dashStaminaCost);
  const dashCost = hasExplicitDashCost
    ? config!.dashStaminaCost !== DEFAULT_GAMEPLAY_CONFIG.dashStaminaCost ||
      dashesPerFullBar === DEFAULT_GAMEPLAY_CONFIG.dashesPerFullBar
      ? Math.max(10, Math.min(100, config!.dashStaminaCost!))
      : 100 / Math.max(1, Math.min(6, dashesPerFullBar))
    : 100 / Math.max(1, Math.min(6, dashesPerFullBar));
  const canDash = config?.dashEnabled !== false;
  const dashCooldownCfg = config?.dashCooldown ?? DEFAULT_GAMEPLAY_CONFIG.dashCooldown;
  let spentStaminaThisTick = false;

  if (
    canDash &&
    wantsDash &&
    !player.prevDashState &&
    player.stamina >= dashCost &&
    !player.isDashing &&
    player.dashCooldownTimer <= 1e-6
  ) {
    player.stamina = Math.max(0, player.stamina - dashCost);
    player.isDashing = true;
    player.dashTicksRemaining = DASH_TICKS; // 7 ticks
    player.dashCooldownTimer = dashCooldownCfg;
    spentStaminaThisTick = true;

    if (vSpeed > 0.05) {
      player.dashDirX = player.vel.x / vSpeed;
      player.dashDirY = player.vel.y / vSpeed;
    } else if (hasMoveInput) {
      player.dashDirX = uMoveX;
      player.dashDirY = uMoveY;
    } else {
      player.dashDirX = player.team === 'red' || player.team === 1 ? 1 : -1;
      player.dashDirY = 0;
    }
  }
  player.prevDashState = isDashKeyDown;
  player.triggerDash = false;

  // 4. Kicking state & Acceleration calculation (patear NO altera velocidad ni aceleración)
  const isKicking = (mask & INPUT_KICK) !== 0;
  player.kicking = isKicking;

  const pAccel = config?.playerAcceleration ?? DEFAULT_GAMEPLAY_CONFIG.playerAcceleration;
  const accel = (pAccel / 0.11) * 7.5;
  const effectiveAccel = accel * (hasMoveInput ? moveThrottle : 1.0);

  const wasDashing = player.isDashing;

  if (player.isDashing) {
    spentStaminaThisTick = true;
    player.dashTicksRemaining--;
    const dashDistance = config?.dashDistance ?? DEFAULT_GAMEPLAY_CONFIG.dashDistance;
    const dashSpeed = (dashDistance / DASH_TICKS) * 60;
    player.vel.x = player.dashDirX * dashSpeed;
    player.vel.y = player.dashDirY * dashSpeed;

    if (player.dashTicksRemaining <= 0) {
      player.isDashing = false;
      const slowdownDur = Math.max(
        0,
        config?.dashSlowdownDuration ?? DEFAULT_GAMEPLAY_CONFIG.dashSlowdownDuration
      );
      if (slowdownDur > 0) {
        player.dashSlowdownTimer = slowdownDur;
      }
    }
  } else {
    const slowdownDurationCfg = Math.max(
      0,
      Math.min(4.0, config?.dashSlowdownDuration ?? DEFAULT_GAMEPLAY_CONFIG.dashSlowdownDuration)
    );
    const slowdownPctCfg = Math.max(
      0,
      Math.min(85, config?.dashSlowdownPercent ?? DEFAULT_GAMEPLAY_CONFIG.dashSlowdownPercent)
    );
    let postDashScale = 1.0;
    if ((player.dashSlowdownTimer ?? 0) > 0 && slowdownDurationCfg > 0 && slowdownPctCfg > 0) {
      const ratio = Math.min(1, (player.dashSlowdownTimer ?? 0) / slowdownDurationCfg);
      postDashScale = 1 - (slowdownPctCfg / 100) * ratio;
    }

    const pMaxSpeed = config?.playerMaxSpeed ?? DEFAULT_GAMEPLAY_CONFIG.playerMaxSpeed;
    const baseMaxSpeed =
      (pMaxSpeed / 2.8) * 168.0 * postDashScale * (hasMoveInput ? moveThrottle : 1.0);
    const kSpeedTurbo =
      config?.boostMultiplier ?? config?.turboMultiplier ?? DEFAULT_GAMEPLAY_CONFIG.boostMultiplier;
    const turboMaxSpeed = baseMaxSpeed * kSpeedTurbo;
    const kAccelTurbo = Math.max(2.8, kSpeedTurbo * 1.5);
    const turboAccel = effectiveAccel * postDashScale * kAccelTurbo;
    const slowedBaseAccel = effectiveAccel * postDashScale;

    const canTurbo = config?.turboEnabled !== false;
    const wantsTurbo = canTurbo && (mask & INPUT_TURBO) !== 0;

    if (wantsTurbo && hasMoveInput && player.stamina > 0) {
      spentStaminaThisTick = true;
      player.isTurbo = true;
      const turboDrain =
        typeof config?.turboStaminaDrain === 'number' && Number.isFinite(config.turboStaminaDrain)
          ? Math.max(5, Math.min(100, config.turboStaminaDrain))
          : DEFAULT_GAMEPLAY_CONFIG.turboStaminaDrain;
      player.stamina = Math.max(0, player.stamina - turboDrain * dt);
      if (player.stamina <= 0) {
        player.isTurbo = false;
      }

      const curSpeedBeforeTurbo = Math.hypot(player.vel.x, player.vel.y);
      player.vel.x += uMoveX * turboAccel;
      player.vel.y += uMoveY * turboAccel;

      const curSpeed = Math.hypot(player.vel.x, player.vel.y);
      const effectiveTurboCap =
        options?.suppressSpeedClamp && curSpeedBeforeTurbo > turboMaxSpeed
          ? curSpeedBeforeTurbo
          : turboMaxSpeed;
      if (curSpeed > effectiveTurboCap) {
        player.vel.x = (player.vel.x / curSpeed) * effectiveTurboCap;
        player.vel.y = (player.vel.y / curSpeed) * effectiveTurboCap;
      }
    } else {
      player.isTurbo = false;
      if (hasMoveInput) {
        const curSpeed = Math.hypot(player.vel.x, player.vel.y);
        if (curSpeed < baseMaxSpeed) {
          player.vel.x += uMoveX * slowedBaseAccel;
          player.vel.y += uMoveY * slowedBaseAccel;
          const postSpeed = Math.hypot(player.vel.x, player.vel.y);
          if (postSpeed > baseMaxSpeed) {
            player.vel.x = (player.vel.x / postSpeed) * baseMaxSpeed;
            player.vel.y = (player.vel.y / postSpeed) * baseMaxSpeed;
          }
        } else if (curSpeed > 1e-6) {
          // Redirección fluida post-Turbo/Dash; frena el remanente rápido al haber penalización post-dash activa
          player.vel.x += uMoveX * slowedBaseAccel;
          player.vel.y += uMoveY * slowedBaseAccel;
          const postSpeed = Math.hypot(player.vel.x, player.vel.y);
          if (postSpeed > 1e-6) {
            const targetCap =
              !options?.suppressSpeedClamp && postDashScale < 0.999
                ? Math.min(
                    curSpeed,
                    baseMaxSpeed > 0 ? Math.max(baseMaxSpeed, curSpeed * 0.88) : curSpeed
                  )
                : curSpeed;
            player.vel.x = (player.vel.x / postSpeed) * targetCap;
            player.vel.y = (player.vel.y / postSpeed) * targetCap;
          }
        }
      } else if (!options?.suppressSpeedClamp && postDashScale < 0.999) {
        const curSpeed = Math.hypot(player.vel.x, player.vel.y);
        if (curSpeed > baseMaxSpeed && curSpeed > 1e-6) {
          const damped = Math.max(baseMaxSpeed, curSpeed * 0.88);
          player.vel.x = (player.vel.x / curSpeed) * damped;
          player.vel.y = (player.vel.y / curSpeed) * damped;
        }
      }
    }
  }

  // 5. Stamina regeneration con retardo en reposo (staminaRechargeDelay)
  const regenDelay = Math.max(
    0,
    config?.staminaRechargeDelay ?? DEFAULT_GAMEPLAY_CONFIG.staminaRechargeDelay
  );
  const regenMoving = config?.staminaRegenMoving ?? DEFAULT_GAMEPLAY_CONFIG.staminaRegenMoving;
  const isUsingStamina = spentStaminaThisTick || player.isDashing || wasDashing || player.isTurbo;

  if (isUsingStamina) {
    player.staminaIdleTimer = 0;
    player.staminaRegenUnlocked = false;
  } else {
    const canRegenNow = regenDelay <= 1e-6 || Boolean(player.staminaRegenUnlocked);

    if (!hasMoveInput) {
      if (canRegenNow) {
        player.staminaRegenUnlocked = true;
        if (player.stamina < 100) {
          const staminaRechargeRate =
            config?.staminaRechargeRate ?? DEFAULT_GAMEPLAY_CONFIG.staminaRechargeRate;
          player.stamina = Math.min(100, player.stamina + staminaRechargeRate * dt);
        }
      } else {
        const nextIdle = (player.staminaIdleTimer ?? 0) + dt;
        player.staminaIdleTimer = Math.min(regenDelay, nextIdle);
        if (nextIdle + 1e-5 >= regenDelay) {
          player.staminaRegenUnlocked = true;
        }
      }
    } else if (regenMoving) {
      if (player.staminaRegenUnlocked || regenDelay <= 1e-6) {
        player.staminaRegenUnlocked = true;
        if (player.stamina < 100) {
          const staminaRechargeRate =
            config?.staminaRechargeRate ?? DEFAULT_GAMEPLAY_CONFIG.staminaRechargeRate;
          const movingFactor =
            Math.max(
              0,
              Math.min(
                200,
                config?.staminaRegenMovingRate ?? DEFAULT_GAMEPLAY_CONFIG.staminaRegenMovingRate
              )
            ) / 100;
          if (movingFactor > 0) {
            player.stamina = Math.min(
              100,
              player.stamina + staminaRechargeRate * movingFactor * dt
            );
          }
        }
      } else {
        player.staminaIdleTimer = 0;
      }
    } else {
      player.staminaIdleTimer = 0;
      player.staminaRegenUnlocked = false;
    }
  }

  // If caller requested forces/accel only (e.g. Host inside PhysicsWorld), stop here
  if (options?.skipSubsteps) {
    return;
  }

  // 6. Substepping: Integration, stadium boundaries, kickoff barriers and friction damping
  const SUBSTEPS = 4;
  const subDt = dt / SUBSTEPS;
  const playerFriction = config?.playerFriction ?? DEFAULT_GAMEPLAY_CONFIG.playerFriction;
  const subDamping = Math.pow(playerFriction, 1 / SUBSTEPS);

  const teamStr: 'red' | 'blue' = player.team === 'blue' || player.team === 2 ? 'blue' : 'red';
  SCRATCH_BOUNDARIES.halfWidth = (stadium as any)?.halfWidth ?? 600;
  SCRATCH_BOUNDARIES.halfHeight = (stadium as any)?.halfHeight ?? 270;
  SCRATCH_BOUNDARIES.goalHalfHeight = (stadium as any)?.goalHalfHeight ?? 85;
  SCRATCH_BOUNDARIES.goalDepth = (stadium as any)?.goalDepth ?? 35;
  SCRATCH_BOUNDARIES.runOff = (stadium as any)?.runOff ?? 0;
  SCRATCH_BOUNDARIES.postRadius = (stadium as any)?.postRadius ?? 8;

  const centerRadius = kickoff?.centerRadius ?? (stadium as any)?.centerRadius ?? 80;

  // Reutilizar SCRATCH_KINEMATICS_DISC preasignado (Zero-GC) si el estadio tiene segmentos explícitos
  let scratchDisc: Disc | null = null;
  const stadiumSegments =
    stadium && 'segments' in stadium && Array.isArray((stadium as any).segments)
      ? (stadium as any).segments
      : null;
  const stadiumPosts =
    stadium && 'posts' in stadium && Array.isArray((stadium as any).posts)
      ? (stadium as any).posts
      : null;

  if (stadiumSegments && stadiumSegments.length > 0) {
    scratchDisc = SCRATCH_KINEMATICS_DISC;
    scratchDisc.pos.x = player.pos.x;
    scratchDisc.pos.y = player.pos.y;
    scratchDisc.vel.x = player.vel.x;
    scratchDisc.vel.y = player.vel.y;
    scratchDisc.radius = player.radius;
    scratchDisc.damping = playerFriction;
    scratchDisc.cGroup = teamStr === 'red' ? COLLISION_GROUP_RED : COLLISION_GROUP_BLUE;
    scratchDisc.cMask = COLLISION_GROUP_ALL;
  }

  for (let s = 0; s < SUBSTEPS; s++) {
    // 6a. Numerical integration
    player.pos.x += player.vel.x * subDt;
    player.pos.y += player.vel.y * subDt;

    // 6b. Stadium boundary resolution: use explicit segments & posts if present, fallback to box boundaries
    if (scratchDisc && stadiumSegments && stadiumSegments.length > 0) {
      scratchDisc.pos.x = player.pos.x;
      scratchDisc.pos.y = player.pos.y;
      scratchDisc.vel.x = player.vel.x;
      scratchDisc.vel.y = player.vel.y;

      for (let k = 0; k < stadiumSegments.length; k++) {
        resolveDiscSegmentCollision(scratchDisc, stadiumSegments[k], undefined, kickoff);
      }

      if (stadiumPosts && stadiumPosts.length > 0) {
        for (let p = 0; p < stadiumPosts.length; p++) {
          resolveDiscDiscCollision(scratchDisc, stadiumPosts[p]);
        }
      }

      player.pos.x = scratchDisc.pos.x;
      player.pos.y = scratchDisc.pos.y;
      player.vel.x = scratchDisc.vel.x;
      player.vel.y = scratchDisc.vel.y;
    } else {
      resolveGoalAndPitchBoundaries(player.pos, player.vel, player.radius, SCRATCH_BOUNDARIES);
    }

    // 6d. Kickoff barrier enforcement
    if (kickoff && kickoff.active) {
      const isPossessing = kickoff.possessingTeam === teamStr;
      if (kickoff.possessingTeam === null) {
        PhysicsWorld.enforceMidfieldBarrierStatic(player.pos, player.vel, player.radius, teamStr);
      } else if (isPossessing) {
        PhysicsWorld.enforceKickoffPossessionBarrierStatic(
          player.pos,
          player.vel,
          player.radius,
          teamStr,
          centerRadius
        );
      } else {
        // Defending team: Midfield barrier + Center circle exclusion
        if (teamStr === 'red') {
          if (player.pos.x > -player.radius) {
            player.pos.x = -player.radius;
            if (player.vel.x > 0) player.vel.x = 0;
          }
        } else if (teamStr === 'blue') {
          if (player.pos.x < player.radius) {
            player.pos.x = player.radius;
            if (player.vel.x < 0) player.vel.x = 0;
          }
        }

        const limitR = centerRadius + player.radius;
        const px = player.pos.x;
        const py = player.pos.y;
        const distSq = px * px + py * py;

        if (distSq < limitR * limitR) {
          const dist = Math.sqrt(distSq);
          if (dist > 1e-6) {
            const nx = px / dist;
            const ny = py / dist;
            player.pos.x = nx * limitR;
            player.pos.y = ny * limitR;
            const vDotN = player.vel.x * nx + player.vel.y * ny;
            if (vDotN < 0) {
              player.vel.x -= vDotN * nx;
              player.vel.y -= vDotN * ny;
            }
          } else {
            const dirX = teamStr === 'red' ? -1 : 1;
            player.pos.x = dirX * limitR;
            player.pos.y = 0;
            if (teamStr === 'red' && player.vel.x > 0) player.vel.x = 0;
            if (teamStr === 'blue' && player.vel.x < 0) player.vel.x = 0;
          }

          if (teamStr === 'red' && player.pos.x > -player.radius) {
            player.pos.x = -player.radius;
            if (player.vel.x > 0) player.vel.x = 0;
          } else if (teamStr === 'blue' && player.pos.x < player.radius) {
            player.pos.x = player.radius;
            if (player.vel.x < 0) player.vel.x = 0;
          }
        }
      }
    }

    // 6e. Substep friction damping
    player.vel.x *= subDamping;
    player.vel.y *= subDamping;
  }
}
