<script lang="ts">
  import { untrack } from 'svelte';
  import { soundFX } from '../../audio/SoundFX.js';
  import type {
    TutorialControlMode,
    TutorialControlSummary,
    TutorialStepId
  } from './tutorialControls.js';

  interface Props {
    stepId: TutorialStepId;
    controlMode: TutorialControlMode;
    keys: TutorialControlSummary;
  }

  const { stepId, controlMode, keys }: Props = $props();

  let canvasEl = $state<HTMLCanvasElement | null>(null);
  let isPaused = $state(false);
  let progressPct = $state(0);
  let phaseCaption = $state('');
  let restartNonce = $state(0);
  let lastRenderedStepId: TutorialStepId | null = null;

  const VIRTUAL_W = 480;
  const VIRTUAL_H = 270;

  const LOOP_DURATION_MS: Record<TutorialStepId, number> = {
    controls: 4400,
    curve: 4600,
    stamina: 4600,
    camera: 4600,
    modes: 4400,
    lineup: 4600
  };

  function clamp01(v: number): number {
    return Math.max(0, Math.min(1, v));
  }

  function easeInOut(t: number): number {
    const x = clamp01(t);
    return x < 0.5 ? 2 * x * x : 1 - Math.pow(-2 * x + 2, 2) / 2;
  }

  function easeOutCubic(t: number): number {
    const x = 1 - clamp01(t);
    return 1 - x * x * x;
  }

  function lerp(a: number, b: number, t: number): number {
    return a + (b - a) * clamp01(t);
  }

  function drawRoundedRect(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    w: number,
    h: number,
    r: number
  ): void {
    const rad = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + rad, y);
    ctx.lineTo(x + w - rad, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + rad);
    ctx.lineTo(x + w, y + h - rad);
    ctx.quadraticCurveTo(x + w, y + h, x + w - rad, y + h);
    ctx.lineTo(x + rad, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - rad);
    ctx.lineTo(x, y + rad);
    ctx.quadraticCurveTo(x, y, x + rad, y);
    ctx.closePath();
  }

  function drawPitchBase(ctx: CanvasRenderingContext2D, camOffsetX = 0): void {
    ctx.fillStyle = '#071625';
    ctx.fillRect(0, 0, VIRTUAL_W, VIRTUAL_H);

    // Franjas de césped oscuro estilo Cyber-Pitch
    const stripeW = 48;
    for (let sx = -stripeW * 2; sx < VIRTUAL_W + stripeW * 2; sx += stripeW * 2) {
      const shifted = sx - (camOffsetX % (stripeW * 2));
      ctx.fillStyle = 'rgba(13, 38, 60, 0.55)';
      ctx.fillRect(shifted, 16, stripeW, VIRTUAL_H - 32);
    }

    // Borde exterior de la cancha
    ctx.strokeStyle = 'rgba(0, 229, 255, 0.32)';
    ctx.lineWidth = 2;
    ctx.strokeRect(20, 20, VIRTUAL_W - 40, VIRTUAL_H - 40);

    // Línea central y círculo
    const midX = VIRTUAL_W / 2 - camOffsetX * 0.65;
    ctx.strokeStyle = 'rgba(226, 232, 240, 0.16)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(midX, 20);
    ctx.lineTo(midX, VIRTUAL_H - 20);
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(midX, VIRTUAL_H / 2, 42, 0, Math.PI * 2);
    ctx.stroke();
  }

  function drawGoalNetBox(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    w: number,
    h: number,
    color: string,
    rippleT: number
  ): void {
    const bulge = Math.sin(rippleT * Math.PI * 3) * (1 - clamp01(rippleT)) * 8;
    ctx.save();
    ctx.fillStyle = 'rgba(10, 18, 32, 0.72)';
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + w + bulge, y + 3);
    ctx.lineTo(x + w + bulge, y + h - 3);
    ctx.lineTo(x, y + h);
    ctx.closePath();
    ctx.fill();

    // Malla sutil
    ctx.strokeStyle = 'rgba(203, 213, 225, 0.22)';
    ctx.lineWidth = 1;
    for (let gy = y + 10; gy < y + h; gy += 10) {
      ctx.beginPath();
      ctx.moveTo(x, gy);
      ctx.lineTo(x + w + bulge * 0.7, gy);
      ctx.stroke();
    }

    // Postes
    ctx.strokeStyle = color;
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + w + bulge, y + 3);
    ctx.lineTo(x + w + bulge, y + h - 3);
    ctx.lineTo(x, y + h);
    ctx.stroke();

    ctx.fillStyle = '#f8fafc';
    ctx.beginPath();
    ctx.arc(x, y, 4.2, 0, Math.PI * 2);
    ctx.arc(x, y + h, 4.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  function drawPlayerDisc(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    team: 'red' | 'blue',
    num: string,
    opts?: {
      staminaPct?: number;
      isDashing?: boolean;
      isTurbo?: boolean;
      isKicking?: boolean;
      isSlowdown?: boolean;
      crown?: boolean;
      radius?: number;
    }
  ): void {
    const r = opts?.radius ?? 14;
    const fill = team === 'red' ? '#e74c3c' : '#3498db';

    ctx.save();

    if (opts?.isDashing) {
      ctx.strokeStyle = 'rgba(16, 185, 129, 0.85)';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(x, y, r + 6, 0, Math.PI * 2);
      ctx.stroke();
    } else if (opts?.isTurbo) {
      ctx.strokeStyle = 'rgba(0, 229, 255, 0.65)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(x, y, r + 5, 0, Math.PI * 2);
      ctx.stroke();
    }

    if (typeof opts?.staminaPct === 'number') {
      const pct = clamp01(opts.staminaPct / 100);
      ctx.strokeStyle = 'rgba(15, 23, 42, 0.85)';
      ctx.lineWidth = 3.2;
      ctx.beginPath();
      ctx.arc(x, y, r + 5, 0, Math.PI * 2);
      ctx.stroke();

      ctx.strokeStyle = opts.isSlowdown ? '#f59e0b' : pct > 0.35 ? '#10b981' : '#ff4757';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(x, y, r + 5, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * pct);
      ctx.stroke();
    }

    if (opts?.isKicking) {
      ctx.strokeStyle = '#ffd700';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(x, y, r + 3, 0, Math.PI * 2);
      ctx.stroke();
    }

    ctx.fillStyle = fill;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = opts?.isKicking ? '#ffd700' : '#f8fafc';
    ctx.lineWidth = 2;
    ctx.stroke();

    ctx.fillStyle = '#ffffff';
    ctx.font = '700 10px "JetBrains Mono", monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(num, x, y + 0.5);

    if (opts?.crown) {
      ctx.fillStyle = '#ffd700';
      ctx.font = '700 12px system-ui, sans-serif';
      ctx.fillText('👑', x, y - r - 8);
    }

    ctx.restore();
  }

  function drawBall(ctx: CanvasRenderingContext2D, x: number, y: number, glowColor?: string): void {
    ctx.save();
    if (glowColor) {
      ctx.shadowColor = glowColor;
      ctx.shadowBlur = 12;
    }
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(x, y, 8.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = glowColor ?? '#00e5ff';
    ctx.lineWidth = 1.8;
    ctx.stroke();
    ctx.restore();
  }

  function drawKeyBadge(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    w: number,
    h: number,
    label: string,
    active: boolean,
    accent = '#00e5ff'
  ): void {
    ctx.save();
    drawRoundedRect(ctx, x, y, w, h, 5);
    ctx.fillStyle = active ? accent : '#131d31';
    ctx.fill();
    ctx.strokeStyle = active ? '#ffffff' : 'rgba(148, 163, 184, 0.45)';
    ctx.lineWidth = active ? 1.8 : 1;
    ctx.stroke();

    ctx.fillStyle = active ? '#06101c' : '#e2e8f0';
    ctx.font = '800 9px "JetBrains Mono", monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(label, x + w / 2, y + h / 2 + 0.5);
    ctx.restore();
  }

  function drawOverlayPill(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    text: string,
    accent: string
  ): void {
    ctx.save();
    ctx.font = '700 10px "JetBrains Mono", monospace';
    const w = ctx.measureText(text).width + 16;
    drawRoundedRect(ctx, x, y, w, 20, 6);
    ctx.fillStyle = 'rgba(8, 14, 26, 0.9)';
    ctx.fill();
    ctx.strokeStyle = accent;
    ctx.lineWidth = 1;
    ctx.stroke();

    ctx.fillStyle = accent;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, x + 8, y + 10.5);
    ctx.restore();
  }

  function drawControlsScene(ctx: CanvasRenderingContext2D, t: number): string {
    drawPitchBase(ctx);

    const angle = t * Math.PI * 2;
    const px = VIRTUAL_W * 0.42 + Math.cos(angle) * 76;
    const py = VIRTUAL_H * 0.52 + Math.sin(angle * 2) * 34;
    const vx = -Math.sin(angle) * 76;
    const vy = Math.cos(angle * 2) * 68;

    const lead = 24;
    const len = Math.max(1, Math.hypot(vx, vy));
    const bx = px + (vx / len) * lead;
    const by = py + (vy / len) * lead;

    // Estela de movimiento suave
    ctx.strokeStyle = 'rgba(0, 229, 255, 0.28)';
    ctx.lineWidth = 2;
    ctx.setLineDash([4, 4]);
    ctx.beginPath();
    ctx.ellipse(VIRTUAL_W * 0.42, VIRTUAL_H * 0.52, 76, 34, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);

    drawPlayerDisc(ctx, px, py, 'red', '10');
    drawBall(ctx, bx, by);

    // Widget sincronizado en esquina inferior derecha del lienzo
    if (controlMode === 'mobile') {
      const cx = 64;
      const cy = VIRTUAL_H - 58;
      ctx.strokeStyle = 'rgba(0, 229, 255, 0.65)';
      ctx.lineWidth = 2;
      ctx.fillStyle = 'rgba(8, 14, 26, 0.85)';
      ctx.beginPath();
      ctx.arc(cx, cy, 30, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      const kx = cx + (vx / len) * 14;
      const ky = cy + (vy / len) * 14;
      ctx.fillStyle = '#00e5ff';
      ctx.beginPath();
      ctx.arc(kx, ky, 11, 0, Math.PI * 2);
      ctx.fill();

      drawOverlayPill(ctx, 102, VIRTUAL_H - 42, 'Joystick 360°', '#00e5ff');
      return 'Desliza el joystick izquierdo en 360° para conducir el balón';
    }

    if (controlMode === 'gamepad') {
      const cx = 64;
      const cy = VIRTUAL_H - 58;
      ctx.fillStyle = 'rgba(8, 14, 26, 0.88)';
      ctx.strokeStyle = 'rgba(16, 185, 129, 0.7)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(cx, cy, 28, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = '#10b981';
      ctx.beginPath();
      ctx.arc(cx + (vx / len) * 13, cy + (vy / len) * 13, 10, 0, Math.PI * 2);
      ctx.fill();
      drawOverlayPill(ctx, 100, VIRTUAL_H - 42, 'Stick Izq / D-Pad', '#10b981');
      return 'Mueve con el Stick analógico izquierdo (360°) o D-Pad';
    }

    // PC WASD en tiempo real
    const upAct = vy < -15;
    const downAct = vy > 15;
    const leftAct = vx < -15;
    const rightAct = vx > 15;

    const baseX = VIRTUAL_W - 118;
    const baseY = VIRTUAL_H - 76;
    drawRoundedRect(ctx, baseX - 10, baseY - 8, 106, 66, 8);
    ctx.fillStyle = 'rgba(8, 14, 26, 0.88)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(56, 189, 248, 0.35)';
    ctx.lineWidth = 1;
    ctx.stroke();

    drawKeyBadge(ctx, baseX + 29, baseY, 26, 22, keys.pc.up.keys[0] ?? 'W', upAct);
    drawKeyBadge(ctx, baseX, baseY + 26, 26, 22, keys.pc.left.keys[0] ?? 'A', leftAct);
    drawKeyBadge(ctx, baseX + 29, baseY + 26, 26, 22, keys.pc.down.keys[0] ?? 'S', downAct);
    drawKeyBadge(ctx, baseX + 58, baseY + 26, 26, 22, keys.pc.right.keys[0] ?? 'D', rightAct);

    return `Muévete con ${keys.pc.up.label}/${keys.pc.left.label}/${keys.pc.down.label}/${keys.pc.right.label} o activa Ratón 360°`;
  }

  function drawCurveScene(ctx: CanvasRenderingContext2D, t: number): string {
    drawPitchBase(ctx);
    const netRipple = t > 0.68 ? (t - 0.68) / 0.26 : 0;
    drawGoalNetBox(ctx, VIRTUAL_W - 56, 84, 24, 102, '#38bdf8', netRipple);

    const kickPhase = t < 0.24;
    const curvePhase = t >= 0.22 && t < 0.72;
    const goalPhase = t >= 0.68;

    const strikerX = lerp(96, 134, clamp01(t / 0.22));
    const strikerY = 178;
    const gkY = lerp(150, 166, easeInOut(clamp01((t - 0.15) / 0.45)));

    // Trayectoria Bézier curva (efecto Magnus)
    const p0x = 152;
    const p0y = 176;
    const cpx = 290;
    const cpy = 62;
    const p1x = VIRTUAL_W - 44;
    const p1y = 114;

    // Estela de trayectoria
    ctx.strokeStyle =
      curvePhase || goalPhase ? 'rgba(0, 229, 255, 0.8)' : 'rgba(148, 163, 184, 0.28)';
    ctx.lineWidth = curvePhase || goalPhase ? 3 : 1.5;
    ctx.setLineDash([6, 4]);
    ctx.beginPath();
    ctx.moveTo(p0x, p0y);
    ctx.quadraticCurveTo(cpx, cpy, p1x, p1y);
    ctx.stroke();
    ctx.setLineDash([]);

    const u = clamp01((t - 0.18) / 0.52);
    const bx =
      t < 0.18 ? strikerX + 20 : (1 - u) * (1 - u) * p0x + 2 * (1 - u) * u * cpx + u * u * p1x;
    const by =
      t < 0.18 ? strikerY - 2 : (1 - u) * (1 - u) * p0y + 2 * (1 - u) * u * cpy + u * u * p1y;

    drawPlayerDisc(ctx, strikerX, strikerY, 'red', '9', { isKicking: kickPhase && t > 0.1 });
    drawPlayerDisc(ctx, VIRTUAL_W - 88, gkY, 'blue', '1');
    drawBall(ctx, bx, by, curvePhase ? '#00e5ff' : '#ffd700');

    if (goalPhase && t < 0.94) {
      drawOverlayPill(ctx, 164, 34, '¡GOL CON EFECTO MAGNUS!', '#ffd700');
    }

    // Controles activos por plataforma
    if (controlMode === 'mobile') {
      const baseX = VIRTUAL_W - 150;
      const baseY = VIRTUAL_H - 60;
      drawKeyBadge(ctx, baseX, baseY, 32, 26, '<', curvePhase, '#00e5ff');
      drawKeyBadge(ctx, baseX + 36, baseY - 2, 54, 30, 'Patear', kickPhase, '#f59e0b');
      drawKeyBadge(ctx, baseX + 94, baseY, 32, 26, '>', false, '#00e5ff');

      // Dedo animando deslizamiento de Patear hacia <
      const fingerX = curvePhase
        ? lerp(baseX + 63, baseX + 16, easeOutCubic((t - 0.22) / 0.22))
        : baseX + 63;
      ctx.fillStyle = 'rgba(255, 255, 255, 0.85)';
      ctx.beginPath();
      ctx.arc(fingerX, baseY + 18, 6, 0, Math.PI * 2);
      ctx.fill();
      return 'Toca Patear y desliza hacia < o > (o tócalos en vuelo) para meter rosca';
    }

    const kickLabel =
      controlMode === 'gamepad'
        ? (keys.gamepad.kick.keys[0] ?? 'A')
        : (keys.pc.kick.keys[0] ?? 'ESPACIO');
    const curveL =
      controlMode === 'gamepad'
        ? (keys.gamepad.curveLeft.keys[0] ?? 'LB')
        : (keys.pc.curveLeft.keys[0] ?? '←');
    const curveR =
      controlMode === 'gamepad'
        ? (keys.gamepad.curveRight.keys[0] ?? 'RB')
        : (keys.pc.curveRight.keys[0] ?? '→');

    drawKeyBadge(ctx, 26, VIRTUAL_H - 50, 74, 24, kickLabel, kickPhase, '#f59e0b');
    drawKeyBadge(ctx, 108, VIRTUAL_H - 50, 48, 24, curveL, curvePhase, '#00e5ff');
    drawKeyBadge(ctx, 162, VIRTUAL_H - 50, 48, 24, curveR, false, '#00e5ff');

    return curvePhase
      ? `Pulsa ${curveL} / ${curveR} en el aire (hasta 2 giros en 3s) para combar el balón`
      : `Dispara con ${kickLabel} y luego curva con ${curveL} / ${curveR}`;
  }

  function drawStaminaScene(ctx: CanvasRenderingContext2D, t: number): string {
    drawPitchBase(ctx);

    const turboActive = t < 0.36;
    const dashBurst = t >= 0.36 && t < 0.56;
    const slowdown = t >= 0.56 && t < 0.76;

    // Estamina sube/baja suavemente
    let stamina = 100;
    if (turboActive) {
      stamina = lerp(100, 62, t / 0.36);
    } else if (dashBurst) {
      stamina = lerp(62, 32, (t - 0.36) / 0.14);
    } else if (slowdown) {
      stamina = 32;
    } else {
      stamina = lerp(32, 92, (t - 0.76) / 0.24);
    }

    const blueX = lerp(95, 290, easeInOut(t));
    let redX = 78;
    if (turboActive) {
      redX = lerp(78, 198, t / 0.36);
    } else if (dashBurst) {
      redX = lerp(198, 326, easeOutCubic((t - 0.36) / 0.2));
    } else if (slowdown) {
      redX = lerp(326, 344, (t - 0.56) / 0.2);
    } else {
      redX = lerp(344, 386, (t - 0.76) / 0.24);
    }

    // Estelas de Dash
    if (dashBurst) {
      for (let g = 1; g <= 3; g++) {
        ctx.strokeStyle = `rgba(16, 185, 129, ${0.45 - g * 0.12})`;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(redX - g * 20, 118, 14, 0, Math.PI * 2);
        ctx.stroke();
      }
    }

    const ballX = t < 0.52 ? 326 : lerp(326, 404, clamp01((t - 0.52) / 0.45));
    drawPlayerDisc(ctx, blueX, 168, 'blue', '4');
    drawPlayerDisc(ctx, redX, 118, 'red', '10', {
      staminaPct: stamina,
      isTurbo: turboActive,
      isDashing: dashBurst,
      isSlowdown: slowdown
    });
    drawBall(ctx, ballX, 134);

    if (slowdown) {
      drawOverlayPill(ctx, 250, 34, 'FRENO POST-DASH', '#f59e0b');
    } else if (t >= 0.76) {
      drawOverlayPill(ctx, 236, 34, 'RECUPERANDO ESTAMINA', '#10b981');
    }

    const turboLbl =
      controlMode === 'mobile'
        ? 'Turbo'
        : controlMode === 'gamepad'
          ? (keys.gamepad.turbo.keys[0] ?? 'RT')
          : (keys.pc.turbo.keys[0] ?? 'SHIFT');
    const dashLbl =
      controlMode === 'mobile'
        ? 'Dash'
        : controlMode === 'gamepad'
          ? (keys.gamepad.dash.keys[0] ?? 'B')
          : (keys.pc.dash.keys[0] ?? '↑');
    drawKeyBadge(ctx, 28, VIRTUAL_H - 50, 68, 24, turboLbl, turboActive, '#00e5ff');
    drawKeyBadge(ctx, 104, VIRTUAL_H - 50, 60, 24, dashLbl, dashBurst, '#10b981');

    if (dashBurst) return `¡${dashLbl} activado! Impulso rápido para ganar el balón`;
    if (slowdown) return 'Tras el Dash hay un breve freno y cooldown de recarga';
    if (turboActive) return `${turboLbl} acelera consumiendo tu anillo de estamina`;
    return 'Suelta Turbo y Dash un momento para recargar la estamina';
  }

  function drawCameraScene(ctx: CanvasRenderingContext2D, t: number): string {
    const focusOn = t >= 0.25 && t < 0.74;
    const emoteOn = t >= 0.74;
    const camPan = focusOn
      ? easeInOut(clamp01((t - 0.25) / 0.16)) * (1 - clamp01((t - 0.66) / 0.1))
      : 0;
    const camOffset = camPan * 110;

    drawPitchBase(ctx, camOffset);

    const playerX = 128 - camOffset;
    const playerY = 140;
    const ballX = 415 - camOffset;
    const ballY = 104;

    drawPlayerDisc(ctx, playerX, playerY, 'red', '10');
    if (ballX > 16 && ballX < VIRTUAL_W - 16) {
      drawBall(ctx, ballX, ballY, focusOn ? '#00e5ff' : undefined);
    } else {
      // Flecha offscreen indicador de balón
      ctx.fillStyle = '#ffd700';
      ctx.beginPath();
      ctx.moveTo(VIRTUAL_W - 22, ballY);
      ctx.lineTo(VIRTUAL_W - 36, ballY - 8);
      ctx.lineTo(VIRTUAL_W - 36, ballY + 8);
      ctx.closePath();
      ctx.fill();
    }

    if (focusOn && ballX < VIRTUAL_W - 20) {
      ctx.strokeStyle = '#00e5ff';
      ctx.lineWidth = 1.5;
      ctx.setLineDash([4, 3]);
      ctx.beginPath();
      ctx.arc(ballX, ballY, 22, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
      drawOverlayPill(ctx, 165, 34, 'ENFOCANDO BALÓN', '#00e5ff');
    }

    // Miniatura de minimapa abajo al centro
    const mmW = 104;
    const mmH = 44;
    const mmX = (VIRTUAL_W - mmW) / 2;
    const mmY = VIRTUAL_H - 64;
    drawRoundedRect(ctx, mmX, mmY, mmW, mmH, 6);
    ctx.fillStyle = 'rgba(8, 14, 26, 0.9)';
    ctx.fill();
    ctx.strokeStyle = focusOn ? '#00e5ff' : 'rgba(148, 163, 184, 0.4)';
    ctx.lineWidth = focusOn ? 2 : 1;
    ctx.stroke();
    ctx.fillStyle = '#ef4444';
    ctx.beginPath();
    ctx.arc(mmX + 26, mmY + 24, 3.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#ffd700';
    ctx.beginPath();
    ctx.arc(mmX + 86, mmY + 18, 3.2, 0, Math.PI * 2);
    ctx.fill();

    if (emoteOn) {
      drawRoundedRect(ctx, playerX - 18, playerY - 46, 36, 22, 10);
      ctx.fillStyle = '#0f172a';
      ctx.fill();
      ctx.strokeStyle = '#ffd700';
      ctx.lineWidth = 1.5;
      ctx.stroke();
      ctx.fillStyle = '#ffffff';
      ctx.font = '13px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('🔥', playerX, playerY - 35);
    }

    if (controlMode === 'mobile') {
      drawKeyBadge(ctx, 24, VIRTUAL_H - 50, 82, 24, 'MINIMAPA', focusOn, '#00e5ff');
      drawKeyBadge(ctx, VIRTUAL_W - 106, VIRTUAL_H - 50, 82, 24, '😊 Emotes', emoteOn, '#ffd700');
      return focusOn
        ? 'Mantén presionado el Minimapa para centrar la cámara en el balón'
        : 'Mantén Emotes y desliza para lanzar un emote rápido en cancha';
    }

    const focusKey =
      controlMode === 'gamepad'
        ? (keys.gamepad.focusBall.keys[0] ?? 'Y')
        : keys.pc.focusBall.label || 'V / TAB';
    drawKeyBadge(ctx, 24, VIRTUAL_H - 50, 96, 24, focusKey, focusOn, '#00e5ff');
    return `Mantén ${focusKey} para enfocar el balón en cualquier lugar de la cancha`;
  }

  function drawModesScene(ctx: CanvasRenderingContext2D, t: number): string {
    drawPitchBase(ctx);
    const pulse = 0.75 + 0.25 * Math.sin(t * Math.PI * 2);

    // Mitad izquierda: Entrenamiento
    drawRoundedRect(ctx, 28, 32, 204, 206, 10);
    ctx.fillStyle = 'rgba(9, 28, 22, 0.84)';
    ctx.fill();
    ctx.strokeStyle = `rgba(16, 185, 129, ${pulse})`;
    ctx.lineWidth = 1.8;
    ctx.stroke();

    ctx.fillStyle = '#34d399';
    ctx.font = '800 11px "Space Grotesk", system-ui, sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText('ENTRENAMIENTO', 42, 54);

    drawPlayerDisc(ctx, 84, 128, 'red', 'TÚ');
    drawPlayerDisc(ctx, 186, 128, 'blue', 'BOT');
    drawBall(ctx, lerp(112, 162, (Math.sin(t * Math.PI * 2) + 1) / 2), 128);
    drawOverlayPill(ctx, 42, 186, 'Bots IA + 19 Modificadores', '#10b981');

    // Mitad derecha: Salas Online
    drawRoundedRect(ctx, 248, 32, 204, 206, 10);
    ctx.fillStyle = 'rgba(10, 20, 38, 0.88)';
    ctx.fill();
    ctx.strokeStyle = `rgba(0, 229, 255, ${pulse})`;
    ctx.lineWidth = 1.8;
    ctx.stroke();

    ctx.fillStyle = '#38bdf8';
    ctx.font = '800 11px "Space Grotesk", system-ui, sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText('SALAS ONLINE', 262, 54);

    drawOverlayPill(ctx, 314, 72, 'RED 2 - 1 BLU', '#ffd700');
    drawPlayerDisc(ctx, 294, 134, 'red', '7');
    drawPlayerDisc(ctx, 356, 118, 'red', '10');
    drawPlayerDisc(ctx, 408, 138, 'blue', '5');
    drawBall(ctx, lerp(318, 384, (Math.cos(t * Math.PI * 2) + 1) / 2), 146);
    drawOverlayPill(ctx, 266, 186, 'Casual · Ranked ELO · MVP', '#00e5ff');

    return 'Prueba físicas en Entrenamiento o compite por ELO en Salas Online';
  }

  function drawLineupScene(ctx: CanvasRenderingContext2D, t: number): string {
    drawPitchBase(ctx);

    const zones = [
      { code: 'GK', label: 'Portero', x: 64, color: '#f59e0b' },
      { code: 'DFC', label: 'Defensa', x: 144, color: '#00e5ff' },
      { code: 'MC', label: 'Medio', x: 234, color: '#10b981' },
      { code: 'ST', label: 'Delantero', x: 326, color: '#ff4757' }
    ];

    const moveT = easeInOut(clamp01((t - 0.16) / 0.54));

    for (let i = 0; i < zones.length; i++) {
      const z = zones[i]!;
      drawRoundedRect(ctx, z.x - 28, 36, 56, 180, 8);
      ctx.fillStyle = 'rgba(8, 14, 26, 0.45)';
      ctx.fill();
      ctx.strokeStyle = z.color;
      ctx.lineWidth = 1.2;
      ctx.stroke();

      ctx.fillStyle = z.color;
      ctx.font = '800 10px "JetBrains Mono", monospace';
      ctx.textAlign = 'center';
      ctx.fillText(z.code, z.x, 52);

      const startX = 180 + (i - 1.5) * 26;
      const startY = 205;
      const targetY = 135 + (i % 2 === 0 ? -18 : 18);
      const px = lerp(startX, z.x, moveT);
      const py = lerp(startY, targetY, moveT);

      drawPlayerDisc(ctx, px, py, 'red', String(i + 1), { crown: i === 0 });
    }

    drawBall(ctx, VIRTUAL_W * 0.84, 135);
    drawOverlayPill(ctx, 294, 224, '👑 Capitán asigna zonas', '#ffd700');

    return 'El Capitán organiza las 4 zonas (GK, DFC, MC, ST) para cada saque';
  }

  function renderFrame(normalizedT: number): void {
    const canvas = canvasEl;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const dpr =
      typeof window !== 'undefined' ? Math.max(1, Math.min(2, window.devicePixelRatio || 1)) : 1;
    const targetW = Math.round(VIRTUAL_W * dpr);
    const targetH = Math.round(VIRTUAL_H * dpr);
    if (canvas.width !== targetW || canvas.height !== targetH) {
      canvas.width = targetW;
      canvas.height = targetH;
    }

    ctx.save();
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    let caption = '';
    if (stepId === 'controls') caption = drawControlsScene(ctx, normalizedT);
    else if (stepId === 'curve') caption = drawCurveScene(ctx, normalizedT);
    else if (stepId === 'stamina') caption = drawStaminaScene(ctx, normalizedT);
    else if (stepId === 'camera') caption = drawCameraScene(ctx, normalizedT);
    else if (stepId === 'modes') caption = drawModesScene(ctx, normalizedT);
    else caption = drawLineupScene(ctx, normalizedT);

    ctx.restore();
    phaseCaption = caption;
    progressPct = Math.round(normalizedT * 100);
  }

  function togglePlayPause(): void {
    soundFX.playUIClick();
    isPaused = !isPaused;
  }

  function restartLoop(): void {
    soundFX.playUIClick();
    progressPct = 0;
    isPaused = false;
    restartNonce++;
    renderFrame(0);
  }

  $effect(() => {
    const activeStep = stepId;
    void controlMode;
    void keys;
    void restartNonce;
    if (typeof window === 'undefined' || !canvasEl) return;

    const stepChanged = lastRenderedStepId !== activeStep;
    lastRenderedStepId = activeStep;
    const initialFrac = stepChanged ? 0 : clamp01(untrack(() => progressPct) / 100);

    const prefersReducedMotion =
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (prefersReducedMotion) {
      isPaused = true;
      renderFrame(0.38);
      return;
    }

    if (isPaused) {
      renderFrame(initialFrac);
      return;
    }

    const duration = LOOP_DURATION_MS[activeStep];
    const originMs = performance.now() - initialFrac * duration;
    let rafId = 0;

    const tick = (now: number) => {
      const elapsed = Math.max(0, now - originMs);
      const t = (elapsed % duration) / duration;
      renderFrame(t);
      rafId = window.requestAnimationFrame(tick);
    };

    renderFrame(initialFrac);
    rafId = window.requestAnimationFrame(tick);
    return () => {
      if (rafId) window.cancelAnimationFrame(rafId);
    };
  });
</script>

<div class="demo-stage-shell" data-testid="tutorial-demo-stage">
  <div class="demo-stage-topbar">
    <span class="demo-live-pill">
      <span class="demo-rec-dot" class:is-paused={isPaused}></span>
      {isPaused ? 'PAUSADO' : 'DEMO ANIMADA · 60 FPS'}
    </span>

    <div class="demo-stage-actions">
      <button
        type="button"
        class="demo-icon-btn"
        onclick={togglePlayPause}
        aria-label={isPaused ? 'Reproducir demo' : 'Pausar demo'}
        title={isPaused ? 'Reproducir' : 'Pausar'}
      >
        {isPaused ? '▶' : '⏸'}
      </button>
      <button
        type="button"
        class="demo-icon-btn"
        onclick={restartLoop}
        aria-label="Reiniciar demo"
        title="Reiniciar"
      >
        ↺
      </button>
    </div>
  </div>

  <canvas
    bind:this={canvasEl}
    class="demo-stage-canvas"
    width={VIRTUAL_W}
    height={VIRTUAL_H}
    aria-label="Demostración animada del paso actual"
  ></canvas>

  <div class="demo-caption-bar">
    <div class="demo-progress-track" aria-hidden="true">
      <div class="demo-progress-fill" style="width: {progressPct}%;"></div>
    </div>
    <p class="demo-caption-text">{phaseCaption || 'Vista previa interactiva en tiempo real'}</p>
  </div>
</div>

<style>
  .demo-stage-shell {
    position: relative;
    width: 100%;
    border-radius: 10px;
    overflow: hidden;
    background: #071320;
    border: 1px solid rgba(0, 229, 255, 0.35);
    display: flex;
    flex-direction: column;
    box-shadow: 0 8px 22px rgba(0, 0, 0, 0.45);
  }

  .demo-stage-topbar {
    position: absolute;
    top: 6px;
    left: 6px;
    right: 6px;
    z-index: 2;
    display: flex;
    align-items: center;
    justify-content: space-between;
    pointer-events: none;
  }

  .demo-live-pill {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    padding: 2px 7px;
    border-radius: 5px;
    background: rgba(8, 14, 26, 0.92);
    border: 1px solid rgba(0, 229, 255, 0.32);
    font-family: 'JetBrains Mono', monospace;
    font-size: 0.62rem;
    font-weight: 700;
    color: #9cf0ff;
    letter-spacing: 0.04em;
  }

  .demo-rec-dot {
    width: 6px;
    height: 6px;
    border-radius: 50%;
    background: #10b981;
  }

  .demo-rec-dot.is-paused {
    background: #f59e0b;
  }

  .demo-stage-actions {
    display: inline-flex;
    gap: 4px;
    pointer-events: auto;
  }

  .demo-icon-btn {
    width: 26px;
    height: 26px;
    border-radius: 6px;
    border: 1px solid rgba(148, 163, 184, 0.35);
    background: rgba(8, 14, 26, 0.92);
    color: #e2e8f0;
    font-size: 0.72rem;
    font-weight: 800;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    cursor: pointer;
  }

  .demo-icon-btn:hover {
    border-color: #00e5ff;
    color: #00e5ff;
  }

  .demo-stage-canvas {
    width: 100%;
    aspect-ratio: 16 / 9;
    display: block;
    background: #071625;
  }

  .demo-caption-bar {
    background: #080f1c;
    border-top: 1px solid rgba(148, 163, 184, 0.16);
  }

  .demo-progress-track {
    width: 100%;
    height: 2.5px;
    background: rgba(148, 163, 184, 0.16);
  }

  .demo-progress-fill {
    height: 100%;
    background: #00e5ff;
    transition: width 60ms linear;
  }

  .demo-caption-text {
    margin: 0;
    padding: 0.38rem 0.6rem;
    font-family: 'Chivo', system-ui, sans-serif;
    font-size: 0.74rem;
    font-weight: 600;
    color: #cbd5e1;
    line-height: 1.3;
    text-align: center;
  }
</style>
