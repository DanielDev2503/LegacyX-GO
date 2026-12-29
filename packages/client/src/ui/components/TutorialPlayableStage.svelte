<script lang="ts">
  import { untrack } from 'svelte';
  import { soundFX } from '../../audio/SoundFX.js';
  import { gameUI } from '../state/gameUI.svelte.js';
  import type { TutorialControlMode, TutorialControlSummary } from './tutorialControls.js';

  interface Props {
    drillIndex: number;
    controlMode: TutorialControlMode;
    keys: TutorialControlSummary;
    onDrillComplete?: (drillIndex: number) => void;
  }

  const { drillIndex, controlMode, keys, onDrillComplete }: Props = $props();

  let canvasEl = $state<HTMLCanvasElement | null>(null);
  let drillCompleted = $state(false);
  let bannerText = $state('');
  let liveStaminaPct = $state(100);
  let dashCooldownPct = $state(0);

  // Touch virtual joystick & button state (reactive only for button press visuals)
  let touchJoystickActive = $state(false);
  let touchKnobX = $state(0);
  let touchKnobY = $state(0);
  let touchKickPressed = $state(false);
  let touchTurboPressed = $state(false);
  let touchDashPressed = $state(false);
  let touchCurveDir = $state<-1 | 0 | 1>(0);

  const PITCH_W = 640;
  const PITCH_H = 340;
  const FIELD_X = 28;
  const FIELD_Y = 22;
  const FIELD_W = 584;
  const FIELD_H = 296;
  const GOAL_TOP = 118;
  const GOAL_BOTTOM = 222;
  const PLAYER_R = 16;
  const BALL_R = 10;
  const FIXED_DT = 1 / 60;

  const DRILL_TITLES = [
    '1 · MOVER',
    '2 · PATEAR',
    '3 · TURBO',
    '4 · DASH',
    '5 · CURVA MAGNUS'
  ] as const;

  // Pre-allocated ring buffer for under-player turbo & ball Magnus trails (Zero-GC)
  const TRAIL_CAPACITY = 32;
  const playerTrailX = new Float32Array(TRAIL_CAPACITY);
  const playerTrailY = new Float32Array(TRAIL_CAPACITY);
  const playerTrailLife = new Float32Array(TRAIL_CAPACITY);
  let playerTrailCursor = 0;

  const ballTrailX = new Float32Array(TRAIL_CAPACITY);
  const ballTrailY = new Float32Array(TRAIL_CAPACITY);
  const ballTrailLife = new Float32Array(TRAIL_CAPACITY);
  let ballTrailCursor = 0;

  // Fixed pre-allocated target rings for drill 0 (3 checkpoints)
  const CP_X = new Float32Array([230, 460, 355]);
  const CP_Y = new Float32Array([112, 238, 88]);

  // Mutable simulation state (reused in-place, never reallocated per frame)
  const sim = {
    px: 130,
    py: 170,
    pvx: 0,
    pvy: 0,
    facingX: 1,
    facingY: 0,
    bx: 280,
    by: 170,
    bvx: 0,
    bvy: 0,
    bSpin: 0,
    stamina: 100,
    dashTimer: 0,
    dashCooldown: 0,
    postDashSlowTimer: 0,
    kickCooldown: 0,
    checkpointIdx: 0,
    turboDistanceAccum: 0,
    pulsePhase: 0,
    completionFreezeTimer: 0,
    drillIdx: 0,
    completedNotified: false,
    barrierX: 382,
    barrierTopY: 112,
    barrierBotY: 234,
    dummyX: 335,
    dummyY: 170,
    passedDummy: false
  };

  // Input flags mutated cleanly without allocations
  const inputState = {
    pressedCodes: new Set<string>(),
    joyX: 0,
    joyY: 0,
    joyPointerId: -1,
    joyOriginX: 0,
    joyOriginY: 0,
    touchKick: false,
    touchTurbo: false,
    touchDash: false,
    touchCurve: 0 as -1 | 0 | 1,
    prevKickHeld: false,
    prevDashHeld: false
  };

  function resetTrailBuffers(): void {
    playerTrailLife.fill(0);
    ballTrailLife.fill(0);
    playerTrailCursor = 0;
    ballTrailCursor = 0;
  }

  function loadDrill(index: number): void {
    const safeIdx = Math.max(0, Math.min(4, index));
    sim.drillIdx = safeIdx;
    sim.pvx = 0;
    sim.pvy = 0;
    sim.bvx = 0;
    sim.bvy = 0;
    sim.bSpin = 0;
    sim.facingX = 1;
    sim.facingY = 0;
    sim.stamina = 100;
    sim.dashTimer = 0;
    sim.dashCooldown = 0;
    sim.postDashSlowTimer = 0;
    sim.kickCooldown = 0;
    sim.checkpointIdx = 0;
    sim.turboDistanceAccum = 0;
    sim.completionFreezeTimer = 0;
    sim.completedNotified = false;
    sim.passedDummy = false;
    resetTrailBuffers();

    if (safeIdx === 0) {
      sim.px = 110;
      sim.py = 220;
      sim.bx = -100;
      sim.by = -100;
    } else if (safeIdx === 1) {
      sim.px = 140;
      sim.py = 170;
      sim.bx = 290;
      sim.by = 170;
    } else if (safeIdx === 2) {
      sim.px = 100;
      sim.py = 170;
      sim.bx = -100;
      sim.by = -100;
    } else if (safeIdx === 3) {
      sim.px = 120;
      sim.py = 170;
      sim.bx = -100;
      sim.by = -100;
      sim.dummyX = 335;
      sim.dummyY = 170;
    } else {
      sim.px = 145;
      sim.py = 170;
      sim.bx = 235;
      sim.by = 170;
    }

    drillCompleted = false;
    bannerText = '';
    liveStaminaPct = 100;
    dashCooldownPct = 0;
  }

  export function resetCurrentDrill(): void {
    soundFX.playUIClick();
    loadDrill(drillIndex);
  }

  function isCodeAnyBound(codes: readonly string[] | undefined): boolean {
    if (!codes) return false;
    for (let i = 0; i < codes.length; i++) {
      if (inputState.pressedCodes.has(codes[i]!)) return true;
    }
    return false;
  }

  function handleKeyDown(e: KeyboardEvent): void {
    const tag = (e.target as HTMLElement | null)?.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
    inputState.pressedCodes.add(e.code);
  }

  function handleKeyUp(e: KeyboardEvent): void {
    inputState.pressedCodes.delete(e.code);
  }

  function onJoyPointerDown(e: PointerEvent): void {
    if (inputState.joyPointerId !== -1) return;
    const target = e.currentTarget as HTMLElement;
    target.setPointerCapture(e.pointerId);
    const rect = target.getBoundingClientRect();
    inputState.joyPointerId = e.pointerId;
    inputState.joyOriginX = rect.left + rect.width * 0.5;
    inputState.joyOriginY = rect.top + rect.height * 0.5;
    touchJoystickActive = true;
    updateJoystickFromPointer(e.clientX, e.clientY);
  }

  function onJoyPointerMove(e: PointerEvent): void {
    if (e.pointerId !== inputState.joyPointerId) return;
    updateJoystickFromPointer(e.clientX, e.clientY);
  }

  function onJoyPointerUp(e: PointerEvent): void {
    if (e.pointerId !== inputState.joyPointerId) return;
    inputState.joyPointerId = -1;
    inputState.joyX = 0;
    inputState.joyY = 0;
    touchJoystickActive = false;
    touchKnobX = 0;
    touchKnobY = 0;
  }

  function updateJoystickFromPointer(cx: number, cy: number): void {
    const dx = cx - inputState.joyOriginX;
    const dy = cy - inputState.joyOriginY;
    const maxR = 34;
    const dist = Math.hypot(dx, dy);
    const clamped = dist > maxR ? maxR : dist;
    const angle = Math.atan2(dy, dx);
    touchKnobX = dist > 1 ? Math.cos(angle) * clamped : 0;
    touchKnobY = dist > 1 ? Math.sin(angle) * clamped : 0;
    const norm = dist > 6 ? clamped / maxR : 0;
    inputState.joyX = norm > 0 ? Math.cos(angle) * norm : 0;
    inputState.joyY = norm > 0 ? Math.sin(angle) * norm : 0;
  }

  function markDrillSuccess(label: string): void {
    if (sim.completedNotified) return;
    sim.completedNotified = true;
    sim.completionFreezeTimer = 0.75;
    drillCompleted = true;
    bannerText = label;
    soundFX.playGoalWhistle();
    onDrillComplete?.(sim.drillIdx);
  }

  function stepSimulation(dt: number): void {
    sim.pulsePhase += dt * 4.5;
    if (sim.kickCooldown > 0) sim.kickCooldown = Math.max(0, sim.kickCooldown - dt);
    if (sim.dashTimer > 0) sim.dashTimer = Math.max(0, sim.dashTimer - dt);
    if (sim.dashCooldown > 0) sim.dashCooldown = Math.max(0, sim.dashCooldown - dt);
    if (sim.postDashSlowTimer > 0) {
      sim.postDashSlowTimer = Math.max(0, sim.postDashSlowTimer - dt);
    }

    // Decay trails in-place
    for (let i = 0; i < TRAIL_CAPACITY; i++) {
      if (playerTrailLife[i]! > 0) {
        playerTrailLife[i] = Math.max(0, playerTrailLife[i]! - dt * 2.6);
      }
      if (ballTrailLife[i]! > 0) {
        ballTrailLife[i] = Math.max(0, ballTrailLife[i]! - dt * 2.1);
      }
    }

    // Collect merged inputs: keyboard + touch + gamepad
    const kb = gameUI.keybinds;
    let mx = 0;
    let my = 0;
    if (isCodeAnyBound(kb.left) || inputState.pressedCodes.has('KeyA')) mx -= 1;
    if (isCodeAnyBound(kb.right) || inputState.pressedCodes.has('KeyD')) mx += 1;
    if (isCodeAnyBound(kb.up) || inputState.pressedCodes.has('KeyW')) my -= 1;
    if (isCodeAnyBound(kb.down) || inputState.pressedCodes.has('KeyS')) my += 1;

    mx += inputState.joyX;
    my += inputState.joyY;

    let kickHeld = isCodeAnyBound(kb.kick) || inputState.touchKick;
    let turboHeld = isCodeAnyBound(kb.turbo) || inputState.touchTurbo;
    let dashHeld = isCodeAnyBound(kb.dash) || inputState.touchDash;
    let curveDir: number = inputState.touchCurve;
    if (isCodeAnyBound(kb.curveLeft)) curveDir -= 1;
    if (isCodeAnyBound(kb.curveRight)) curveDir += 1;

    // Live Gamepad polling
    if (typeof navigator !== 'undefined' && typeof navigator.getGamepads === 'function') {
      const pads = navigator.getGamepads();
      for (let i = 0; i < pads.length; i++) {
        const pad = pads[i];
        if (!pad) continue;
        const ax0 = Math.abs(pad.axes[0] ?? 0) > 0.2 ? (pad.axes[0] ?? 0) : 0;
        const ax1 = Math.abs(pad.axes[1] ?? 0) > 0.2 ? (pad.axes[1] ?? 0) : 0;
        mx += ax0;
        my += ax1;
        if (pad.buttons[0]?.pressed) kickHeld = true;
        if (pad.buttons[1]?.pressed) dashHeld = true;
        if ((pad.buttons[7]?.value ?? 0) > 0.35 || pad.buttons[7]?.pressed) turboHeld = true;
        if (pad.buttons[4]?.pressed) curveDir -= 1;
        if (pad.buttons[5]?.pressed) curveDir += 1;
        break;
      }
    }

    const mag = Math.hypot(mx, my);
    if (mag > 1) {
      mx /= mag;
      my /= mag;
    } else if (mag > 0.1) {
      sim.facingX = mx / mag;
      sim.facingY = my / mag;
    }

    const kickTriggered = kickHeld && !inputState.prevKickHeld;
    const dashTriggered = dashHeld && !inputState.prevDashHeld;
    inputState.prevKickHeld = kickHeld;
    inputState.prevDashHeld = dashHeld;

    // Turbo & Stamina (matches live engine: 15%/s drain, moving recharge)
    const isUsingTurbo = turboHeld && sim.stamina > 2 && mag > 0.08;
    if (isUsingTurbo) {
      sim.stamina = Math.max(0, sim.stamina - 15 * dt);
      playerTrailX[playerTrailCursor] = sim.px - sim.facingX * 14;
      playerTrailY[playerTrailCursor] = sim.py - sim.facingY * 14;
      playerTrailLife[playerTrailCursor] = 1;
      playerTrailCursor = (playerTrailCursor + 1) % TRAIL_CAPACITY;
    } else {
      const regenRate = mag > 0.1 ? 14 : 38;
      sim.stamina = Math.min(100, sim.stamina + regenRate * dt);
    }

    // Dash
    if (dashTriggered && sim.dashCooldown <= 0 && sim.stamina >= 18) {
      const dirX = mag > 0.1 ? mx / mag : sim.facingX;
      const dirY = mag > 0.1 ? my / mag : sim.facingY;
      sim.pvx = dirX * 560;
      sim.pvy = dirY * 560;
      sim.dashTimer = 0.2;
      sim.dashCooldown = 2.0;
      sim.postDashSlowTimer = 2.0;
      sim.stamina = Math.max(0, sim.stamina - 18);
      soundFX.playDashWhoosh();
    }

    // Player movement acceleration + damping + post-dash penalty (65% -> 0% over 2s)
    const slowFactor =
      sim.postDashSlowTimer > 0 && sim.dashTimer <= 0
        ? 1 - 0.65 * (sim.postDashSlowTimer / 2.0)
        : 1;
    const maxSpeed = (isUsingTurbo ? 330 : 225) * slowFactor;
    if (sim.dashTimer <= 0) {
      const targetVx = mx * maxSpeed;
      const targetVy = my * maxSpeed;
      sim.pvx += (targetVx - sim.pvx) * Math.min(1, dt * 11);
      sim.pvy += (targetVy - sim.pvy) * Math.min(1, dt * 11);
    } else {
      playerTrailX[playerTrailCursor] = sim.px;
      playerTrailY[playerTrailCursor] = sim.py;
      playerTrailLife[playerTrailCursor] = 0.9;
      playerTrailCursor = (playerTrailCursor + 1) % TRAIL_CAPACITY;
    }

    sim.px += sim.pvx * dt;
    sim.py += sim.pvy * dt;

    // Clamp player inside pitch walls
    if (sim.px < FIELD_X + PLAYER_R) {
      sim.px = FIELD_X + PLAYER_R;
      sim.pvx *= -0.3;
    } else if (sim.px > FIELD_X + FIELD_W - PLAYER_R) {
      sim.px = FIELD_X + FIELD_W - PLAYER_R;
      sim.pvx *= -0.3;
    }
    if (sim.py < FIELD_Y + PLAYER_R) {
      sim.py = FIELD_Y + PLAYER_R;
      sim.pvy *= -0.3;
    } else if (sim.py > FIELD_Y + FIELD_H - PLAYER_R) {
      sim.py = FIELD_Y + FIELD_H - PLAYER_R;
      sim.pvy *= -0.3;
    }

    // Dummy defender collision in drill 3
    if (sim.drillIdx === 3) {
      const dx = sim.px - sim.dummyX;
      const dy = sim.py - sim.dummyY;
      const dist = Math.hypot(dx, dy);
      const minD = PLAYER_R + 18;
      if (dist > 0.01 && dist < minD) {
        const nx = dx / dist;
        const ny = dy / dist;
        sim.px = sim.dummyX + nx * minD;
        sim.py = sim.dummyY + ny * minD;
      }
      if (sim.dashTimer > 0 && sim.px > sim.dummyX - 10) {
        sim.passedDummy = true;
      }
    }

    // Ball physics (drills 1 & 4)
    if (sim.drillIdx === 1 || sim.drillIdx === 4) {
      // Disc-ball contact push
      const dx = sim.bx - sim.px;
      const dy = sim.by - sim.py;
      const dist = Math.hypot(dx, dy);
      const minD = PLAYER_R + BALL_R;
      if (dist > 0.01 && dist < minD) {
        const nx = dx / dist;
        const ny = dy / dist;
        const overlap = minD - dist;
        sim.bx += nx * overlap;
        sim.by += ny * overlap;
        sim.bvx += nx * 130 + sim.pvx * 0.45;
        sim.bvy += ny * 130 + sim.pvy * 0.45;
      }

      // Kick shot (with optional Magnus curve in drill 4)
      if (kickTriggered && dist < minD + 22 && sim.kickCooldown <= 0) {
        const kdx = dist > 0.01 ? dx / dist : sim.facingX;
        const kdy = dist > 0.01 ? dy / dist : sim.facingY;
        const power = sim.drillIdx === 4 ? 540 : 490;
        sim.bvx = kdx * power + sim.pvx * 0.3;
        sim.bvy = kdy * power + sim.pvy * 0.3;
        sim.bSpin = curveDir !== 0 ? Math.sign(curveDir) * 3.8 : 0;
        sim.kickCooldown = 0.28;
        soundFX.playKick();
      }

      // Magnus lateral bend
      if (Math.abs(sim.bSpin) > 0.05) {
        const perpX = -sim.bvy;
        const perpY = sim.bvx;
        const bSpd = Math.hypot(sim.bvx, sim.bvy);
        if (bSpd > 25) {
          const factor = (sim.bSpin * 165 * dt) / bSpd;
          sim.bvx += perpX * factor;
          sim.bvy += perpY * factor;
          ballTrailX[ballTrailCursor] = sim.bx;
          ballTrailY[ballTrailCursor] = sim.by;
          ballTrailLife[ballTrailCursor] = 1;
          ballTrailCursor = (ballTrailCursor + 1) % TRAIL_CAPACITY;
        }
        sim.bSpin *= Math.pow(0.45, dt);
      }

      sim.bx += sim.bvx * dt;
      sim.by += sim.bvy * dt;
      sim.bvx *= Math.pow(0.28, dt);
      sim.bvy *= Math.pow(0.28, dt);

      // Barrier collision in drill 4
      if (sim.drillIdx === 4) {
        const bxMin = sim.barrierX - 10 - BALL_R;
        const bxMax = sim.barrierX + 10 + BALL_R;
        if (
          sim.bx >= bxMin &&
          sim.bx <= bxMax &&
          sim.by >= sim.barrierTopY - BALL_R &&
          sim.by <= sim.barrierBotY + BALL_R
        ) {
          sim.bvx *= -0.75;
          sim.bx = sim.bx < sim.barrierX ? bxMin - 1 : bxMax + 1;
          soundFX.playBounce();
        }
      }

      // Check goal on right net
      if (
        sim.bx >= FIELD_X + FIELD_W - BALL_R * 0.4 &&
        sim.by >= GOAL_TOP &&
        sim.by <= GOAL_BOTTOM
      ) {
        if (sim.drillIdx === 1) {
          markDrillSuccess('¡GOLAZO!');
        } else if (sim.drillIdx === 4) {
          markDrillSuccess('¡CURVA MAGNUS PERFECTA!');
        }
      } else {
        // Bounce on walls outside goal mouth
        if (sim.bx < FIELD_X + BALL_R) {
          sim.bx = FIELD_X + BALL_R;
          sim.bvx = Math.abs(sim.bvx) * 0.72;
        } else if (
          sim.bx > FIELD_X + FIELD_W - BALL_R &&
          (sim.by < GOAL_TOP || sim.by > GOAL_BOTTOM)
        ) {
          sim.bx = FIELD_X + FIELD_W - BALL_R;
          sim.bvx = -Math.abs(sim.bvx) * 0.72;
        }
        if (sim.by < FIELD_Y + BALL_R) {
          sim.by = FIELD_Y + BALL_R;
          sim.bvy = Math.abs(sim.bvy) * 0.72;
        } else if (sim.by > FIELD_Y + FIELD_H - BALL_R) {
          sim.by = FIELD_Y + FIELD_H - BALL_R;
          sim.bvy = -Math.abs(sim.bvy) * 0.72;
        }
      }
    }

    // Drill objective checks
    if (sim.drillIdx === 0 && !sim.completedNotified) {
      const tx = CP_X[sim.checkpointIdx]!;
      const ty = CP_Y[sim.checkpointIdx]!;
      if (Math.hypot(sim.px - tx, sim.py - ty) < 28) {
        soundFX.playUIClick();
        if (sim.checkpointIdx < 2) {
          sim.checkpointIdx++;
        } else {
          markDrillSuccess('¡CONTROL DOMINADO!');
        }
      }
    } else if (sim.drillIdx === 2 && !sim.completedNotified) {
      if (isUsingTurbo) {
        sim.turboDistanceAccum += Math.hypot(sim.pvx, sim.pvy) * dt;
      }
      if (sim.px >= 472 && Math.abs(sim.py - 170) < 56 && sim.turboDistanceAccum > 95) {
        markDrillSuccess('¡TURBO ACTIVADO!');
      }
    } else if (sim.drillIdx === 3 && !sim.completedNotified) {
      if (sim.passedDummy && sim.px >= 472 && Math.abs(sim.py - 170) < 62) {
        markDrillSuccess('¡REGATE CON DASH!');
      }
    }

    liveStaminaPct = Math.round(sim.stamina);
    dashCooldownPct = Math.round((sim.dashCooldown / 2.0) * 100);
  }

  function renderStage(ctx: CanvasRenderingContext2D): void {
    // 1. Cyber turf background (flat fills, no shadow filters)
    ctx.fillStyle = '#091522';
    ctx.fillRect(0, 0, PITCH_W, PITCH_H);

    const stripeCount = 8;
    const stripeW = FIELD_W / stripeCount;
    for (let i = 0; i < stripeCount; i++) {
      ctx.fillStyle = i % 2 === 0 ? '#0d2233' : '#10283d';
      ctx.fillRect(FIELD_X + i * stripeW, FIELD_Y, stripeW + 0.5, FIELD_H);
    }

    // Pitch lines
    ctx.strokeStyle = 'rgba(0, 229, 255, 0.35)';
    ctx.lineWidth = 2;
    ctx.strokeRect(FIELD_X, FIELD_Y, FIELD_W, FIELD_H);
    ctx.beginPath();
    ctx.moveTo(PITCH_W * 0.5, FIELD_Y);
    ctx.lineTo(PITCH_W * 0.5, FIELD_Y + FIELD_H);
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(PITCH_W * 0.5, PITCH_H * 0.5, 42, 0, Math.PI * 2);
    ctx.stroke();

    // Right Goal highlight for shooting drills
    const highlightGoal = sim.drillIdx === 1 || sim.drillIdx === 4;
    ctx.fillStyle = highlightGoal ? 'rgba(0, 229, 255, 0.16)' : 'rgba(56, 189, 248, 0.08)';
    ctx.fillRect(FIELD_X + FIELD_W, GOAL_TOP, 18, GOAL_BOTTOM - GOAL_TOP);
    ctx.strokeStyle = highlightGoal ? '#00e5ff' : 'rgba(148, 163, 184, 0.45)';
    ctx.lineWidth = highlightGoal ? 3 : 2;
    ctx.strokeRect(FIELD_X + FIELD_W, GOAL_TOP, 18, GOAL_BOTTOM - GOAL_TOP);

    const pulse = 0.5 + 0.5 * Math.sin(sim.pulsePhase);

    // Drill-specific visual targets
    if (sim.drillIdx === 0) {
      for (let i = 0; i < 3; i++) {
        const cx = CP_X[i]!;
        const cy = CP_Y[i]!;
        const isCurrent = i === sim.checkpointIdx && !sim.completedNotified;
        const isDone = i < sim.checkpointIdx || sim.completedNotified;
        ctx.beginPath();
        ctx.arc(cx, cy, isCurrent ? 22 + pulse * 4 : 18, 0, Math.PI * 2);
        ctx.fillStyle = isDone
          ? 'rgba(34, 197, 94, 0.24)'
          : isCurrent
            ? 'rgba(0, 229, 255, 0.22)'
            : 'rgba(148, 163, 184, 0.08)';
        ctx.fill();
        ctx.strokeStyle = isDone ? '#4ade80' : isCurrent ? '#00e5ff' : 'rgba(148, 163, 184, 0.4)';
        ctx.lineWidth = isCurrent ? 3 : 1.5;
        ctx.stroke();

        ctx.fillStyle = isDone ? '#86efac' : '#f8fafc';
        ctx.font = '800 12px "JetBrains Mono", monospace';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(isDone ? '✓' : String(i + 1), cx, cy);
      }
    } else if (sim.drillIdx === 2 || sim.drillIdx === 3) {
      // Speed/Dash target gate on right side
      ctx.fillStyle = 'rgba(34, 197, 94, 0.14)';
      ctx.fillRect(472, 114, 56, 112);
      ctx.strokeStyle = '#4ade80';
      ctx.lineWidth = 2.5;
      ctx.strokeRect(472, 114, 56, 112);
      ctx.fillStyle = '#86efac';
      ctx.font = '800 11px "Space Grotesk", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('META', 500, 174);

      if (sim.drillIdx === 3) {
        // Dummy defender
        ctx.beginPath();
        ctx.arc(sim.dummyX, sim.dummyY, 18, 0, Math.PI * 2);
        ctx.fillStyle = '#7f1d1d';
        ctx.fill();
        ctx.strokeStyle = '#f87171';
        ctx.lineWidth = 2.5;
        ctx.stroke();
        ctx.fillStyle = '#fecaca';
        ctx.font = '800 10px "Space Grotesk", sans-serif';
        ctx.fillText('RIVAL', sim.dummyX, sim.dummyY + 3);
      }
    } else if (sim.drillIdx === 4) {
      // Central wall obstacle forcing a Magnus bend shot
      ctx.fillStyle = 'rgba(249, 115, 22, 0.25)';
      ctx.fillRect(sim.barrierX - 10, sim.barrierTopY, 20, sim.barrierBotY - sim.barrierTopY);
      ctx.strokeStyle = '#fb923c';
      ctx.lineWidth = 2.5;
      ctx.strokeRect(sim.barrierX - 10, sim.barrierTopY, 20, sim.barrierBotY - sim.barrierTopY);

      // Visual curved hint arc
      ctx.strokeStyle = 'rgba(192, 132, 252, 0.5)';
      ctx.setLineDash([6, 6]);
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(sim.bx, sim.by);
      ctx.quadraticCurveTo(370, 58, FIELD_X + FIELD_W + 4, 152);
      ctx.stroke();
      ctx.setLineDash([]);
    }

    // Under-player Turbo / Dash flame trail (rendered beneath player disc!)
    for (let i = 0; i < TRAIL_CAPACITY; i++) {
      const life = playerTrailLife[i]!;
      if (life <= 0.02) continue;
      ctx.beginPath();
      ctx.arc(playerTrailX[i]!, playerTrailY[i]!, 5 + life * 11, 0, Math.PI * 2);
      ctx.fillStyle =
        sim.dashTimer > 0
          ? `rgba(250, 204, 21, ${(life * 0.55).toFixed(2)})`
          : `rgba(0, 229, 255, ${(life * 0.52).toFixed(2)})`;
      ctx.fill();
    }

    // Ball Magnus curve trail
    for (let i = 0; i < TRAIL_CAPACITY; i++) {
      const life = ballTrailLife[i]!;
      if (life <= 0.02) continue;
      ctx.beginPath();
      ctx.arc(ballTrailX[i]!, ballTrailY[i]!, 3 + life * 6, 0, Math.PI * 2);
      ctx.fillStyle = `rgba(192, 132, 252, ${(life * 0.65).toFixed(2)})`;
      ctx.fill();
    }

    // Player Disc
    ctx.beginPath();
    ctx.arc(sim.px, sim.py, PLAYER_R, 0, Math.PI * 2);
    ctx.fillStyle = '#0ea5e9';
    ctx.fill();
    ctx.strokeStyle = sim.postDashSlowTimer > 0 ? '#facc15' : '#e0f2fe';
    ctx.lineWidth = 3;
    ctx.stroke();

    // Facing notch + compact stamina arc
    ctx.beginPath();
    ctx.arc(
      sim.px + sim.facingX * (PLAYER_R + 4),
      sim.py + sim.facingY * (PLAYER_R + 4),
      3,
      0,
      Math.PI * 2
    );
    ctx.fillStyle = '#00e5ff';
    ctx.fill();

    ctx.beginPath();
    ctx.arc(
      sim.px,
      sim.py,
      PLAYER_R + 5,
      -Math.PI / 2,
      -Math.PI / 2 + Math.PI * 2 * (sim.stamina / 100)
    );
    ctx.strokeStyle = sim.stamina > 25 ? '#22c55e' : '#ef4444';
    ctx.lineWidth = 2;
    ctx.stroke();

    ctx.fillStyle = '#ffffff';
    ctx.font = '800 10px "Space Grotesk", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('TÚ', sim.px, sim.py + 0.5);

    // Ball (drills 1 & 4)
    if (sim.drillIdx === 1 || sim.drillIdx === 4) {
      ctx.beginPath();
      ctx.arc(sim.bx, sim.by, BALL_R, 0, Math.PI * 2);
      ctx.fillStyle = '#f8fafc';
      ctx.fill();
      ctx.strokeStyle = Math.abs(sim.bSpin) > 0.2 ? '#c084fc' : '#0f172a';
      ctx.lineWidth = 2.5;
      ctx.stroke();
    }
  }

  $effect(() => {
    const idx = drillIndex;
    untrack(() => loadDrill(idx));
  });

  $effect(() => {
    const canvas = canvasEl;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('keyup', handleKeyUp);

    let rafId = 0;
    let lastTime = performance.now();
    let acc = 0;

    const frame = (now: number) => {
      const elapsed = Math.min(0.1, (now - lastTime) / 1000);
      lastTime = now;
      acc += elapsed;
      while (acc >= FIXED_DT) {
        stepSimulation(FIXED_DT);
        acc -= FIXED_DT;
      }
      renderStage(ctx);
      rafId = requestAnimationFrame(frame);
    };

    rafId = requestAnimationFrame(frame);

    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('keyup', handleKeyUp);
      inputState.pressedCodes.clear();
    };
  });

  const isTouchUiVisible = $derived(controlMode === 'mobile' || gameUI.isMobileLayout);

  const activePromptChips = $derived.by(() => {
    if (drillIndex === 0) {
      return isTouchUiVisible
        ? ['Joystick 360° → Aros 1 · 2 · 3']
        : [
            `${keys.pc.up.label} ${keys.pc.left.label} ${keys.pc.down.label} ${keys.pc.right.label}`,
            '→ Aros 1 · 2 · 3'
          ];
    }
    if (drillIndex === 1) {
      return isTouchUiVisible
        ? ['Acércate al balón', 'Pulsa PATEAR → Portería']
        : ['Acércate al balón', keys.pc.kick.label, '→ Portería'];
    }
    if (drillIndex === 2) {
      return isTouchUiVisible
        ? ['Mantén TURBO + Joystick', 'Cruza META']
        : ['Mantén ' + keys.pc.turbo.label, '+ Mover', '→ Cruza META'];
    }
    if (drillIndex === 3) {
      return isTouchUiVisible
        ? ['Pulsa DASH', 'Esquiva al rival → META']
        : ['Pulsa ' + keys.pc.dash.label, 'Esquiva al rival → META'];
    }
    return isTouchUiVisible
      ? ['Mantén ↶ / ↷ + PATEAR', 'Rodea la barrera → Gol']
      : [
          keys.pc.curveLeft.label + ' / ' + keys.pc.curveRight.label,
          '+ ' + keys.pc.kick.label,
          'Rodea barrera → Gol'
        ];
  });
</script>

<div class="playable-stage-root" data-testid="tutorial-playable-stage">
  <div class="playable-topbar">
    <div class="prompt-chips">
      <span class="drill-tag">{DRILL_TITLES[drillIndex] ?? DRILL_TITLES[0]}</span>
      {#each activePromptChips as chip}
        <kbd class="keycap-chip">{chip}</kbd>
      {/each}
    </div>

    <div class="stage-telemetry">
      <span class="tel-pill">Estamina {liveStaminaPct}%</span>
      {#if dashCooldownPct > 0}
        <span class="tel-pill is-warn">Post-Dash {dashCooldownPct}%</span>
      {/if}
      <button
        type="button"
        class="btn-reset-drill"
        onclick={resetCurrentDrill}
        title="Reiniciar ejercicio"
      >
        ↺ Reiniciar
      </button>
    </div>
  </div>

  <div class="canvas-stage-frame">
    <canvas
      bind:this={canvasEl}
      width={PITCH_W}
      height={PITCH_H}
      class="playable-canvas"
      aria-label="Cancha interactiva del tutorial"
    ></canvas>

    {#if drillCompleted}
      <div class="drill-success-banner" data-testid="tutorial-drill-complete">
        <span class="success-check">✓</span>
        <span>{bannerText}</span>
      </div>
    {/if}

    {#if isTouchUiVisible}
      <div class="touch-stage-overlay" data-testid="tutorial-touch-controls">
        <!-- Virtual left joystick -->
        <!-- svelte-ignore a11y_no_static_element_interactions -->
        <div
          class="v-joy-base"
          class:is-active={touchJoystickActive}
          onpointerdown={onJoyPointerDown}
          onpointermove={onJoyPointerMove}
          onpointerup={onJoyPointerUp}
          onpointercancel={onJoyPointerUp}
        >
          <div
            class="v-joy-knob"
            style="transform: translate({touchKnobX}px, {touchKnobY}px);"
          ></div>
        </div>

        <!-- Touch action buttons -->
        <div class="v-actions-cluster">
          <div class="v-curve-row">
            <button
              type="button"
              class="v-btn is-curve"
              class:is-down={touchCurveDir === -1}
              onpointerdown={() => {
                inputState.touchCurve = -1;
                touchCurveDir = -1;
              }}
              onpointerup={() => {
                inputState.touchCurve = 0;
                touchCurveDir = 0;
              }}
              onpointercancel={() => {
                inputState.touchCurve = 0;
                touchCurveDir = 0;
              }}>↶</button
            >
            <button
              type="button"
              class="v-btn is-curve"
              class:is-down={touchCurveDir === 1}
              onpointerdown={() => {
                inputState.touchCurve = 1;
                touchCurveDir = 1;
              }}
              onpointerup={() => {
                inputState.touchCurve = 0;
                touchCurveDir = 0;
              }}
              onpointercancel={() => {
                inputState.touchCurve = 0;
                touchCurveDir = 0;
              }}>↷</button
            >
          </div>
          <div class="v-main-row">
            <button
              type="button"
              class="v-btn is-dash"
              class:is-down={touchDashPressed}
              onpointerdown={() => {
                inputState.touchDash = true;
                touchDashPressed = true;
              }}
              onpointerup={() => {
                inputState.touchDash = false;
                touchDashPressed = false;
              }}
              onpointercancel={() => {
                inputState.touchDash = false;
                touchDashPressed = false;
              }}>Dash</button
            >
            <button
              type="button"
              class="v-btn is-turbo"
              class:is-down={touchTurboPressed}
              onpointerdown={() => {
                inputState.touchTurbo = true;
                touchTurboPressed = true;
              }}
              onpointerup={() => {
                inputState.touchTurbo = false;
                touchTurboPressed = false;
              }}
              onpointercancel={() => {
                inputState.touchTurbo = false;
                touchTurboPressed = false;
              }}>Turbo</button
            >
            <button
              type="button"
              class="v-btn is-kick"
              class:is-down={touchKickPressed}
              onpointerdown={() => {
                inputState.touchKick = true;
                touchKickPressed = true;
              }}
              onpointerup={() => {
                inputState.touchKick = false;
                touchKickPressed = false;
              }}
              onpointercancel={() => {
                inputState.touchKick = false;
                touchKickPressed = false;
              }}>Patear</button
            >
          </div>
        </div>
      </div>
    {/if}
  </div>
</div>

<style>
  .playable-stage-root {
    display: flex;
    flex-direction: column;
    gap: 0.45rem;
    width: 100%;
    min-height: 0;
  }

  .playable-topbar {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.5rem;
    flex-wrap: wrap;
    padding: 0.35rem 0.55rem;
    border-radius: 8px;
    background: rgba(15, 23, 42, 0.92);
    border: 1px solid rgba(56, 189, 248, 0.25);
  }

  .prompt-chips {
    display: flex;
    align-items: center;
    gap: 0.35rem;
    flex-wrap: wrap;
  }

  .drill-tag {
    font-family: 'Space Grotesk', system-ui, sans-serif;
    font-size: 0.72rem;
    font-weight: 800;
    letter-spacing: 0.04em;
    color: #00e5ff;
    padding: 0.16rem 0.45rem;
    border-radius: 6px;
    background: rgba(0, 229, 255, 0.12);
    border: 1px solid rgba(0, 229, 255, 0.35);
  }

  .keycap-chip {
    font-family: 'JetBrains Mono', monospace;
    font-size: 0.7rem;
    font-weight: 700;
    padding: 0.16rem 0.48rem;
    border-radius: 6px;
    background: #1e293b;
    border: 1px solid rgba(148, 163, 184, 0.4);
    color: #f8fafc;
  }

  .stage-telemetry {
    display: flex;
    align-items: center;
    gap: 0.35rem;
  }

  .tel-pill {
    font-family: 'JetBrains Mono', monospace;
    font-size: 0.68rem;
    font-weight: 700;
    padding: 0.15rem 0.45rem;
    border-radius: 999px;
    background: rgba(34, 197, 94, 0.15);
    color: #86efac;
  }

  .tel-pill.is-warn {
    background: rgba(250, 204, 21, 0.18);
    color: #fde047;
  }

  .btn-reset-drill {
    padding: 0.18rem 0.5rem;
    border-radius: 6px;
    border: 1px solid rgba(148, 163, 184, 0.35);
    background: rgba(30, 41, 59, 0.9);
    color: #e2e8f0;
    font-size: 0.68rem;
    font-weight: 700;
    cursor: pointer;
  }

  .btn-reset-drill:hover {
    border-color: #00e5ff;
    color: #ffffff;
  }

  .canvas-stage-frame {
    position: relative;
    width: 100%;
    aspect-ratio: 640 / 340;
    max-height: min(52vh, 360px);
    border-radius: 10px;
    overflow: hidden;
    border: 1px solid rgba(0, 229, 255, 0.3);
    background: #091522;
  }

  .playable-canvas {
    width: 100%;
    height: 100%;
    display: block;
    object-fit: contain;
  }

  .drill-success-banner {
    position: absolute;
    left: 50%;
    top: 14px;
    transform: translateX(-50%);
    display: inline-flex;
    align-items: center;
    gap: 0.4rem;
    padding: 0.38rem 0.9rem;
    border-radius: 999px;
    background: rgba(21, 128, 61, 0.95);
    border: 1px solid #4ade80;
    color: #ffffff;
    font-family: 'Space Grotesk', system-ui, sans-serif;
    font-size: 0.8rem;
    font-weight: 800;
    letter-spacing: 0.04em;
    pointer-events: none;
  }

  .success-check {
    font-size: 0.95rem;
    color: #bbf7d0;
  }

  .touch-stage-overlay {
    position: absolute;
    inset: 0;
    pointer-events: none;
    display: flex;
    align-items: flex-end;
    justify-content: space-between;
    padding: 0.65rem;
  }

  .v-joy-base {
    pointer-events: auto;
    width: 82px;
    height: 82px;
    border-radius: 999px;
    border: 2px solid rgba(0, 229, 255, 0.45);
    background: rgba(8, 14, 24, 0.72);
    display: flex;
    align-items: center;
    justify-content: center;
    touch-action: none;
  }

  .v-joy-base.is-active {
    border-color: #00e5ff;
  }

  .v-joy-knob {
    width: 34px;
    height: 34px;
    border-radius: 999px;
    background: rgba(0, 229, 255, 0.85);
    border: 2px solid #ffffff;
    pointer-events: none;
  }

  .v-actions-cluster {
    pointer-events: auto;
    display: flex;
    flex-direction: column;
    align-items: flex-end;
    gap: 0.35rem;
  }

  .v-curve-row,
  .v-main-row {
    display: flex;
    gap: 0.35rem;
  }

  .v-btn {
    padding: 0.42rem 0.62rem;
    border-radius: 10px;
    border: 1px solid rgba(148, 163, 184, 0.5);
    background: rgba(10, 16, 28, 0.84);
    color: #f8fafc;
    font-size: 0.7rem;
    font-weight: 800;
    touch-action: none;
    cursor: pointer;
  }

  .v-btn.is-kick {
    border-color: rgba(34, 197, 94, 0.75);
  }
  .v-btn.is-turbo {
    border-color: rgba(0, 229, 255, 0.75);
  }
  .v-btn.is-dash {
    border-color: rgba(250, 204, 21, 0.75);
  }
  .v-btn.is-curve {
    border-color: rgba(192, 132, 252, 0.75);
    padding: 0.32rem 0.7rem;
  }
  .v-btn.is-down {
    background: rgba(0, 229, 255, 0.35);
    color: #ffffff;
  }
</style>
