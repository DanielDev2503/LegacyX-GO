/**
 * pitchDesigns.ts — Renderizador Zero-GC y Zero-shadowBlur de diseños de cancha.
 *
 * Todos los trazos escalan proporcionalmente al tamaño activo del estadio
 * (`individual` 800×380, `AF 3v3` 840×400, `small` 1000×460, `classic` 1200×540,
 * `big` 1600×720, `7v7` 2100×940, `11v11` 2700×1200) y vistas previas de Tienda/Ajustes.
 *
 * 100% visual y local al cliente: no modifica físicas, hitboxes ni snapshots de red.
 */

export type PitchDesignId =
  | 'pitch_cyber_default'
  | 'pitch_botanical_garden'
  | 'pitch_urban_street'
  | 'pitch_world_stadium'
  | 'pitch_arctic_ice'
  | 'pitch_volcanic_magma'
  | 'pitch_imperial_gold'
  | 'pitch_cosmic_galaxy';

export const VALID_PITCH_DESIGN_IDS: readonly PitchDesignId[] = [
  'pitch_cyber_default',
  'pitch_botanical_garden',
  'pitch_urban_street',
  'pitch_world_stadium',
  'pitch_arctic_ice',
  'pitch_volcanic_magma',
  'pitch_imperial_gold',
  'pitch_cosmic_galaxy'
] as const;

const PITCH_SET = new Set<string>(VALID_PITCH_DESIGN_IDS);

export function isPitchDesignId(val: unknown): val is PitchDesignId {
  return typeof val === 'string' && PITCH_SET.has(val);
}

export function normalizePitchDesignId(val: unknown): PitchDesignId {
  return isPitchDesignId(val) ? val : 'pitch_cyber_default';
}

export interface PitchRenderParams {
  design: PitchDesignId;
  width: number;
  height: number;
  goalSize: number;
  goalDepth: number;
  centerRadius: number;
  runOff: number;
  padX: number;
  padY: number;
  isDark: boolean;
  redTeamColor: string;
  blueTeamColor: string;
}

export interface PitchPostStyle {
  rimColor: string;
  haloColor: string;
  coreStops: readonly [string, string, string, string];
}

function hexToRgba(hex: string, alpha: number): string {
  if (!hex || typeof hex !== 'string') return `rgba(255, 255, 255, ${alpha})`;
  let clean = hex.replace('#', '');
  if (clean.length === 3) {
    clean = clean
      .split('')
      .map((c) => c + c)
      .join('');
  }
  if (clean.length >= 6) {
    const r = parseInt(clean.substring(0, 2), 16) || 0;
    const g = parseInt(clean.substring(2, 4), 16) || 0;
    const b = parseInt(clean.substring(4, 6), 16) || 0;
    return `rgba(${r}, ${g}, ${b}, ${alpha})`;
  }
  return `rgba(255, 255, 255, ${alpha})`;
}

export function getPitchOuterBgColor(design: PitchDesignId, theme: 'dark' | 'light'): string {
  switch (design) {
    case 'pitch_botanical_garden':
      return '#174f1c';
    case 'pitch_world_stadium':
      return '#0b1623';
    case 'pitch_volcanic_magma':
      return '#120708';
    case 'pitch_arctic_ice':
      return '#081b2e';
    case 'pitch_urban_street':
      return '#14171d';
    case 'pitch_imperial_gold':
      return '#0c0a07';
    case 'pitch_cosmic_galaxy':
      return '#05040f';
    default:
      return theme === 'dark' ? '#050811' : '#E0F2FE';
  }
}

export function getPitchPostStyle(
  design: PitchDesignId,
  isLeft: boolean,
  redTeamColor: string,
  blueTeamColor: string
): PitchPostStyle {
  if (design === 'pitch_botanical_garden') {
    return {
      rimColor: '#e2e8f0',
      haloColor: 'rgba(255, 255, 255, 0.32)',
      coreStops: ['#ffffff', '#f1f5f9', '#cbd5e1', '#64748b']
    };
  }
  if (design === 'pitch_imperial_gold') {
    return {
      rimColor: '#ffd700',
      haloColor: 'rgba(255, 215, 0, 0.45)',
      coreStops: ['#fef9c3', '#facc15', '#d97706', '#78350f']
    };
  }
  if (design === 'pitch_volcanic_magma') {
    return {
      rimColor: isLeft ? '#f97316' : '#fb923c',
      haloColor: 'rgba(249, 115, 22, 0.48)',
      coreStops: ['#fef08a', '#fb923c', '#9a3412', '#291512']
    };
  }
  if (design === 'pitch_arctic_ice') {
    return {
      rimColor: '#bae6fd',
      haloColor: 'rgba(125, 211, 252, 0.45)',
      coreStops: ['#ffffff', '#e0f2fe', '#7dd3fc', '#0284c7']
    };
  }
  if (design === 'pitch_cosmic_galaxy') {
    return {
      rimColor: isLeft ? '#38bdf8' : '#c084fc',
      haloColor: isLeft ? 'rgba(56, 189, 248, 0.48)' : 'rgba(192, 132, 252, 0.48)',
      coreStops: ['#ffffff', '#e0e7ff', '#818cf8', '#312e81']
    };
  }
  if (design === 'pitch_urban_street') {
    return {
      rimColor: '#facc15',
      haloColor: 'rgba(250, 204, 21, 0.35)',
      coreStops: ['#f8fafc', '#cbd5e1', '#64748b', '#1e293b']
    };
  }
  const teamCol = isLeft ? redTeamColor : blueTeamColor;
  return {
    rimColor: teamCol,
    haloColor: hexToRgba(teamCol, 0.4),
    coreStops: ['#FFFFFF', '#E2E8F0', '#94A3B8', '#475569']
  };
}

function safeFillCircle(ctx: any, x: number, y: number, r: number): void {
  if (r <= 0 || typeof ctx.beginPath !== 'function' || typeof ctx.arc !== 'function') return;
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fill();
}

function safeStrokeCircle(ctx: any, x: number, y: number, r: number): void {
  if (r <= 0 || typeof ctx.beginPath !== 'function' || typeof ctx.arc !== 'function') return;
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.stroke();
}

function safeSetDash(ctx: any, segs: number[]): void {
  if (typeof ctx.setLineDash === 'function') {
    ctx.setLineDash(segs);
  }
}

function drawStarPolygon(
  ctx: any,
  x: number,
  y: number,
  outerR: number,
  innerR: number,
  points: number,
  rot = 0
): void {
  if (
    typeof ctx.beginPath !== 'function' ||
    typeof ctx.moveTo !== 'function' ||
    typeof ctx.lineTo !== 'function'
  )
    return;
  ctx.beginPath();
  const total = points * 2;
  for (let i = 0; i < total; i++) {
    const r = (i & 1) === 0 ? outerR : innerR;
    const a = rot + (Math.PI * i) / points;
    const px = x + Math.cos(a) * r;
    const py = y + Math.sin(a) * r;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  if (typeof ctx.closePath === 'function') ctx.closePath();
}

function drawPolygon(ctx: any, x: number, y: number, radius: number, sides: number, rot = 0): void {
  if (
    typeof ctx.beginPath !== 'function' ||
    typeof ctx.moveTo !== 'function' ||
    typeof ctx.lineTo !== 'function'
  )
    return;
  ctx.beginPath();
  for (let i = 0; i < sides; i++) {
    const a = rot + (Math.PI * 2 * i) / sides;
    const px = x + Math.cos(a) * radius;
    const py = y + Math.sin(a) * radius;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  if (typeof ctx.closePath === 'function') ctx.closePath();
}

function tracePitchSkeleton(
  ctx: any,
  hw: number,
  hh: number,
  gh: number,
  cr: number,
  boxW: number,
  boxH: number,
  includeSixYard: boolean,
  includeCornerArcs: boolean,
  includeDArcs: boolean,
  gapGoalMouth: boolean
): void {
  // Outer touchlines / goal lines
  ctx.beginPath();
  if (gapGoalMouth) {
    ctx.moveTo(-hw, -hh);
    ctx.lineTo(hw, -hh);
    ctx.lineTo(hw, -gh);
    ctx.moveTo(hw, gh);
    ctx.lineTo(hw, hh);
    ctx.lineTo(-hw, hh);
    ctx.lineTo(-hw, gh);
    ctx.moveTo(-hw, -gh);
    ctx.lineTo(-hw, -hh);
  } else {
    ctx.moveTo(-hw, -hh);
    ctx.lineTo(hw, -hh);
    ctx.lineTo(hw, hh);
    ctx.lineTo(-hw, hh);
    ctx.closePath?.();
  }
  ctx.stroke();

  // Halfway line
  ctx.beginPath();
  ctx.moveTo(0, -hh);
  ctx.lineTo(0, hh);
  ctx.stroke();

  // Center circle
  safeStrokeCircle(ctx, 0, 0, cr);

  // Penalty areas
  const halfBoxH = boxH / 2;
  ctx.beginPath();
  ctx.moveTo(-hw, -halfBoxH);
  ctx.lineTo(-hw + boxW, -halfBoxH);
  ctx.lineTo(-hw + boxW, halfBoxH);
  ctx.lineTo(-hw, halfBoxH);
  ctx.moveTo(hw, -halfBoxH);
  ctx.lineTo(hw - boxW, -halfBoxH);
  ctx.lineTo(hw - boxW, halfBoxH);
  ctx.lineTo(hw, halfBoxH);
  ctx.stroke();

  if (includeSixYard) {
    const sixW = boxW * 0.42;
    const sixHalfH = Math.max(gh * 0.72, halfBoxH * 0.56);
    ctx.beginPath();
    ctx.moveTo(-hw, -sixHalfH);
    ctx.lineTo(-hw + sixW, -sixHalfH);
    ctx.lineTo(-hw + sixW, sixHalfH);
    ctx.lineTo(-hw, sixHalfH);
    ctx.moveTo(hw, -sixHalfH);
    ctx.lineTo(hw - sixW, -sixHalfH);
    ctx.lineTo(hw - sixW, sixHalfH);
    ctx.lineTo(hw, sixHalfH);
    ctx.stroke();
  }

  if (includeDArcs && typeof ctx.arc === 'function') {
    const arcR = Math.max(22, cr * 0.7);
    ctx.beginPath();
    ctx.arc(-hw + boxW * 0.72, 0, arcR, -0.92, 0.92);
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(hw - boxW * 0.72, 0, arcR, Math.PI - 0.92, Math.PI + 0.92);
    ctx.stroke();
  }

  if (includeCornerArcs && typeof ctx.arc === 'function') {
    const cR = Math.max(12, Math.min(26, Math.min(hw, hh) * 0.08));
    ctx.beginPath();
    ctx.arc(-hw, -hh, cR, 0, Math.PI * 0.5);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(hw, -hh, cR, Math.PI * 0.5, Math.PI);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(hw, hh, cR, Math.PI, Math.PI * 1.5);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(-hw, hh, cR, Math.PI * 1.5, Math.PI * 2);
    ctx.stroke();
  }
}

// ============================================================================
// 1. JARDÍN BOTÁNICO (Basado exactamente en la imagen adjunta del usuario)
// ============================================================================
function renderBotanicalGarden(ctx: any, p: PitchRenderParams): void {
  const hw = p.width / 2;
  const hh = p.height / 2;
  const fullW = p.width + p.padX * 2;
  const fullH = p.height + p.padY * 2;
  const gh = p.goalSize / 2;
  const gd = Math.max(26, p.goalDepth);
  const cr = p.centerRadius;
  const scale = Math.max(0.7, Math.min(1.65, Math.min(p.width, p.height) / 540));

  // Outer emerald lawn covering canvas + runoff apron
  ctx.fillStyle = '#1b5e20';
  ctx.fillRect(-hw - p.padX, -hh - p.padY, fullW, fullH);

  // Midtone apron lawn
  ctx.fillStyle = '#216724';
  ctx.fillRect(
    -hw - Math.max(20, p.runOff * 0.7),
    -hh - Math.max(20, p.runOff * 0.7),
    p.width + Math.max(40, p.runOff * 1.4),
    p.height + Math.max(40, p.runOff * 1.4)
  );

  // Pitch inner base + diagonal 45-degree mowed grass stripes clipped strictly inside pitch rectangle
  ctx.save();
  ctx.fillStyle = '#2b7a2c';
  ctx.fillRect(-hw, -hh, p.width, p.height);
  if (
    typeof ctx.clip === 'function' &&
    typeof ctx.beginPath === 'function' &&
    typeof ctx.rect === 'function'
  ) {
    ctx.beginPath();
    ctx.rect(-hw, -hh, p.width, p.height);
    ctx.clip();

    ctx.fillStyle = '#206722';
    const stripeW = Math.max(46, Math.round(p.width / 15));
    const span = p.width + p.height * 2;
    for (let sx = -hw - p.height; sx < hw + p.height; sx += stripeW * 2) {
      ctx.beginPath();
      ctx.moveTo(sx, hh);
      ctx.lineTo(sx + stripeW, hh);
      ctx.lineTo(sx + stripeW + p.height, -hh);
      ctx.lineTo(sx + p.height, -hh);
      ctx.closePath?.();
      ctx.fill();
    }
    void span;
  }
  ctx.restore();

  // Crisp white chalk pitch markings + netted white goal boxes
  ctx.save();
  ctx.strokeStyle = '#f8fafc';
  ctx.fillStyle = '#f8fafc';
  ctx.lineWidth = Math.max(2.6, 3.6 * scale);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  const boxW = Math.max(66, p.width * 0.088);
  const boxH = Math.min(p.height * 0.68, Math.max(gh * 2.15, gh + 95));
  tracePitchSkeleton(ctx, hw, hh, gh, cr, boxW, boxH, false, true, true, false);
  safeFillCircle(ctx, 0, 0, Math.max(4.5, 5.2 * scale));

  // White netted goal grid boxes behind left and right goals
  const drawNetBox = (gx: number, gWidth: number) => {
    ctx.lineWidth = Math.max(2.6, 3.2 * scale);
    ctx.strokeStyle = '#f8fafc';
    ctx.strokeRect(gx, -gh, gWidth, gh * 2);

    ctx.lineWidth = Math.max(1.2, 1.5 * scale);
    ctx.strokeStyle = 'rgba(248, 250, 252, 0.85)';
    const cols = 3;
    const rows = Math.max(6, Math.round((gh * 2) / 22));
    ctx.beginPath();
    for (let c = 1; c < cols; c++) {
      const cx = gx + (gWidth * c) / cols;
      ctx.moveTo(cx, -gh);
      ctx.lineTo(cx, gh);
    }
    for (let r = 1; r < rows; r++) {
      const ry = -gh + (gh * 2 * r) / rows;
      ctx.moveTo(gx, ry);
      ctx.lineTo(gx + gWidth, ry);
    }
    ctx.stroke();
  };
  drawNetBox(-hw - gd, gd);
  drawNetBox(hw, gd);
  ctx.restore();

  // Corner lush botanical bushes + pink blossoms (matching image in all 4 outer corners)
  const cornerConfigs: readonly { sx: number; sy: number; flipX: number; flipY: number }[] = [
    { sx: -hw, sy: -hh, flipX: 1, flipY: 1 },
    { sx: hw, sy: -hh, flipX: -1, flipY: 1 },
    { sx: -hw, sy: hh, flipX: 1, flipY: -1 },
    { sx: hw, sy: hh, flipX: -1, flipY: -1 }
  ];

  const drawFlower = (fx: number, fy: number, fr: number) => {
    ctx.fillStyle = '#fbcfe8';
    for (let k = 0; k < 5; k++) {
      const a = (Math.PI * 2 * k) / 5;
      safeFillCircle(ctx, fx + Math.cos(a) * fr * 0.65, fy + Math.sin(a) * fr * 0.65, fr * 0.48);
    }
    ctx.fillStyle = '#fdf2f8';
    safeFillCircle(ctx, fx, fy, fr * 0.45);
    ctx.fillStyle = '#fde047';
    safeFillCircle(ctx, fx, fy, fr * 0.25);
  };

  const drawTuft = (tx: number, ty: number, ts: number) => {
    ctx.fillStyle = '#65b847';
    ctx.beginPath();
    ctx.moveTo(tx, ty);
    ctx.lineTo(tx - ts * 0.7, ty - ts * 1.1);
    ctx.lineTo(tx - ts * 0.15, ty - ts * 0.2);
    ctx.lineTo(tx, ty - ts * 1.35);
    ctx.lineTo(tx + ts * 0.2, ty - ts * 0.2);
    ctx.lineTo(tx + ts * 0.72, ty - ts * 1.05);
    ctx.closePath?.();
    ctx.fill();
  };

  const bushSpread = Math.max(64, Math.min(130, p.runOff * 2.1 + 18));
  for (const c of cornerConfigs) {
    const ox = c.sx - c.flipX * Math.max(36, bushSpread * 0.55);
    const oy = c.sy - c.flipY * Math.max(36, bushSpread * 0.55);
    const baseClusters = [
      { dx: 0, dy: 0, r: bushSpread * 0.58 },
      { dx: c.flipX * bushSpread * 0.52, dy: c.flipY * 6, r: bushSpread * 0.44 },
      { dx: c.flipX * 6, dy: c.flipY * bushSpread * 0.52, r: bushSpread * 0.44 },
      { dx: c.flipX * bushSpread * 0.96, dy: -c.flipY * 4, r: bushSpread * 0.34 },
      { dx: -c.flipX * 4, dy: c.flipY * bushSpread * 0.96, r: bushSpread * 0.34 }
    ];

    ctx.fillStyle = '#113e15';
    for (const b of baseClusters) safeFillCircle(ctx, ox + b.dx, oy + b.dy, b.r * 1.12);

    ctx.fillStyle = '#1b5e21';
    for (const b of baseClusters)
      safeFillCircle(ctx, ox + b.dx + c.flipX * 3, oy + b.dy + c.flipY * 3, b.r * 0.88);

    ctx.fillStyle = '#338834';
    for (let i = 0; i < baseClusters.length; i++) {
      const b = baseClusters[i]!;
      safeFillCircle(ctx, ox + b.dx + c.flipX * 6, oy + b.dy + c.flipY * 6, b.r * 0.58);
    }

    // Pink & white flowers embedded in bushes
    drawFlower(ox + c.flipX * bushSpread * 0.34, oy + c.flipY * bushSpread * 0.14, 7.5 * scale);
    drawFlower(ox + c.flipX * bushSpread * 0.12, oy + c.flipY * bushSpread * 0.42, 6.8 * scale);
    drawFlower(ox + c.flipX * bushSpread * 0.65, oy + c.flipY * bushSpread * 0.04, 5.5 * scale);
    drawFlower(ox - c.flipX * bushSpread * 0.02, oy + c.flipY * bushSpread * 0.72, 5.8 * scale);
  }

  // Scattered 3-blade grass tufts along outer perimeter
  const edgeY = hh + Math.max(16, (p.runOff || 40) * 0.42);
  const edgeX = hw + Math.max(22, (p.runOff || 40) * 0.55);
  for (const fx of [-hw * 0.58, 0, hw * 0.58]) {
    drawTuft(fx, -edgeY, 6.5 * scale);
    drawTuft(fx + 18 * scale, edgeY + 4 * scale, 6.5 * scale);
  }
  drawTuft(-edgeX, -gh * 1.45, 6 * scale);
  drawTuft(-edgeX, gh * 1.45, 6 * scale);
  drawTuft(edgeX, -gh * 1.45, 6 * scale);
  drawTuft(edgeX, gh * 1.45, 6 * scale);
}

// ============================================================================
// 2. ESTADIO MUNDIALISTA PRO
// ============================================================================
function renderWorldStadium(ctx: any, p: PitchRenderParams): void {
  const hw = p.width / 2;
  const hh = p.height / 2;
  const fullW = p.width + p.padX * 2;
  const fullH = p.height + p.padY * 2;
  const gh = p.goalSize / 2;
  const cr = p.centerRadius;
  const scale = Math.max(0.7, Math.min(1.65, Math.min(p.width, p.height) / 540));

  // Stadium concrete bowl + terracotta Olympic track apron
  ctx.fillStyle = '#0b1623';
  ctx.fillRect(-hw - p.padX, -hh - p.padY, fullW, fullH);

  const trackPad = Math.max(36, p.runOff + 18);
  ctx.fillStyle = '#7c2d12';
  ctx.fillRect(-hw - trackPad, -hh - trackPad, p.width + trackPad * 2, p.height + trackPad * 2);

  // Track lane markings
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.16)';
  ctx.lineWidth = 1.2;
  ctx.strokeRect(
    -hw - trackPad * 0.82,
    -hh - trackPad * 0.82,
    p.width + trackPad * 1.64,
    p.height + trackPad * 1.64
  );
  ctx.strokeRect(
    -hw - trackPad * 0.62,
    -hh - trackPad * 0.62,
    p.width + trackPad * 1.24,
    p.height + trackPad * 1.24
  );

  // Technical grass apron
  const grassMargin = 14;
  ctx.fillStyle = '#11542a';
  ctx.fillRect(
    -hw - grassMargin,
    -hh - grassMargin,
    p.width + grassMargin * 2,
    p.height + grassMargin * 2
  );

  // Dual-tone vertical mowed pitch turf
  ctx.fillStyle = '#156c35';
  ctx.fillRect(-hw, -hh, p.width, p.height);
  const bands = 14;
  const bw = p.width / bands;
  ctx.fillStyle = '#1a8140';
  for (let i = 0; i < bands; i += 2) {
    ctx.fillRect(-hw + i * bw, -hh, bw, p.height);
  }
  // Subtle cross-cut weave
  ctx.fillStyle = 'rgba(255, 255, 255, 0.025)';
  const rows = 8;
  const rh = p.height / rows;
  for (let r = 0; r < rows; r += 2) {
    ctx.fillRect(-hw, -hh + r * rh, p.width, rh);
  }

  // LED Stadium Ad-Boards (top & bottom touchlines)
  const boardYTop = -hh - Math.max(24, trackPad * 0.68);
  const boardYBot = hh + Math.max(15, trackPad * 0.5);
  const boardH = Math.max(8, 10 * scale);
  const segCount = 8;
  const segW = (p.width * 0.88) / segCount;
  for (let s = 0; s < segCount; s++) {
    const bx = -p.width * 0.44 + s * segW;
    ctx.fillStyle = s % 2 === 0 ? '#0f172a' : '#1e293b';
    ctx.fillRect(bx, boardYTop, segW - 4, boardH);
    ctx.fillRect(bx, boardYBot, segW - 4, boardH);
    ctx.fillStyle = s % 3 === 0 ? '#00e5ff' : s % 3 === 1 ? '#facc15' : '#3b82f6';
    ctx.fillRect(bx + 2, boardYTop + boardH - 2.2, segW - 8, 2);
    ctx.fillRect(bx + 2, boardYBot, segW - 8, 2);
  }

  // Dugouts on top sideline (Red left, Blue right)
  ctx.fillStyle = hexToRgba(p.redTeamColor, 0.65);
  ctx.fillRect(-hw * 0.42, -hh - trackPad * 0.42, Math.max(46, 56 * scale), boardH * 0.9);
  ctx.fillStyle = hexToRgba(p.blueTeamColor, 0.65);
  ctx.fillRect(
    hw * 0.42 - Math.max(46, 56 * scale),
    -hh - trackPad * 0.42,
    Math.max(46, 56 * scale),
    boardH * 0.9
  );

  // Subtle floodlight illumination cones from 4 stadium towers
  if (typeof ctx.createRadialGradient === 'function') {
    for (const [cx, cy] of [
      [-hw, -hh],
      [hw, -hh],
      [-hw, hh],
      [hw, hh]
    ] as const) {
      const g = ctx.createRadialGradient(cx, cy, 4, cx, cy, Math.max(140, cr * 2.8));
      g.addColorStop(0, 'rgba(255, 255, 255, 0.14)');
      g.addColorStop(1, 'rgba(255, 255, 255, 0)');
      ctx.fillStyle = g;
      safeFillCircle(ctx, cx, cy, Math.max(140, cr * 2.8));
    }
  }

  // FIFA Crisp Broadcast Markings + 6-yard boxes + Penalty spots + Corner flags
  ctx.save();
  ctx.strokeStyle = 'rgba(248, 250, 252, 0.92)';
  ctx.fillStyle = 'rgba(248, 250, 252, 0.92)';
  ctx.lineWidth = Math.max(2.4, 3.0 * scale);
  const boxW = Math.max(66, p.width * 0.088);
  const boxH = Math.min(p.height * 0.68, Math.max(gh * 2.15, gh + 95));
  tracePitchSkeleton(ctx, hw, hh, gh, cr, boxW, boxH, true, true, true, true);
  safeFillCircle(ctx, 0, 0, Math.max(4, 4.8 * scale));
  safeFillCircle(ctx, -hw + boxW * 0.72, 0, Math.max(3, 3.6 * scale));
  safeFillCircle(ctx, hw - boxW * 0.72, 0, Math.max(3, 3.6 * scale));

  // Center subtle championship crest ring
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.16)';
  ctx.lineWidth = 1.5;
  drawPolygon(ctx, 0, 0, cr * 0.42, 6, 0);
  ctx.stroke();

  // Corner flags
  for (const [fx, fy] of [
    [-hw, -hh],
    [hw, -hh],
    [-hw, hh],
    [hw, hh]
  ] as const) {
    ctx.fillStyle = fx < 0 ? p.redTeamColor : p.blueTeamColor;
    safeFillCircle(ctx, fx, fy, 4 * scale);
  }
  ctx.restore();
}

// ============================================================================
// 3. ARENA VOLCÁNICA MAGMA
// ============================================================================
function renderVolcanicMagma(ctx: any, p: PitchRenderParams): void {
  const hw = p.width / 2;
  const hh = p.height / 2;
  const fullW = p.width + p.padX * 2;
  const fullH = p.height + p.padY * 2;
  const gh = p.goalSize / 2;
  const cr = p.centerRadius;
  const scale = Math.max(0.7, Math.min(1.65, Math.min(p.width, p.height) / 540));

  // Volcanic obsidian void
  ctx.fillStyle = '#120708';
  ctx.fillRect(-hw - p.padX, -hh - p.padY, fullW, fullH);

  // Outer glowing magma pools in 4 corners
  const poolR = Math.max(60, Math.min(125, p.runOff * 2.1));
  for (const [cx, cy] of [
    [-hw - 12, -hh - 12],
    [hw + 12, -hh - 12],
    [-hw - 12, hh + 12],
    [hw + 12, hh + 12]
  ] as const) {
    if (typeof ctx.createRadialGradient === 'function') {
      const g = ctx.createRadialGradient(cx, cy, 4, cx, cy, poolR);
      g.addColorStop(0, '#fef08a');
      g.addColorStop(0.35, '#f97316');
      g.addColorStop(0.7, 'rgba(185, 28, 28, 0.7)');
      g.addColorStop(1, 'rgba(18, 7, 8, 0)');
      ctx.fillStyle = g;
      safeFillCircle(ctx, cx, cy, poolR);
    } else {
      ctx.fillStyle = '#ea580c';
      safeFillCircle(ctx, cx, cy, poolR * 0.5);
    }
  }

  // Charred basalt arena surface
  ctx.fillStyle = '#1a1013';
  ctx.fillRect(-hw, -hh, p.width, p.height);

  // Subtle geometric basalt tiles (very low contrast so players stand out)
  const tileW = Math.max(44, p.width / 16);
  ctx.fillStyle = '#140b0e';
  for (let row = 0; row * tileW < p.height; row++) {
    for (let col = row % 2; col * tileW < p.width; col += 2) {
      ctx.fillRect(
        -hw + col * tileW,
        -hh + row * tileW,
        tileW,
        Math.min(tileW, p.height - row * tileW)
      );
    }
  }

  // Glowing magma fissures beneath basalt (kept subtle at 0.22 alpha)
  ctx.save();
  ctx.strokeStyle = 'rgba(249, 115, 22, 0.22)';
  ctx.lineWidth = 2.2 * scale;
  ctx.beginPath();
  ctx.moveTo(-hw * 0.85, -hh * 0.6);
  ctx.lineTo(-hw * 0.55, -hh * 0.28);
  ctx.lineTo(-hw * 0.22, -hh * 0.44);
  ctx.moveTo(hw * 0.85, hh * 0.62);
  ctx.lineTo(hw * 0.48, hh * 0.3);
  ctx.lineTo(hw * 0.18, hh * 0.52);
  ctx.moveTo(-hw * 0.62, hh * 0.68);
  ctx.lineTo(-hw * 0.34, hh * 0.22);
  ctx.moveTo(hw * 0.58, -hh * 0.72);
  ctx.lineTo(hw * 0.26, -hh * 0.25);
  ctx.stroke();

  // Fiery Double-Stroke Caldera Markings
  const boxW = Math.max(66, p.width * 0.088);
  const boxH = Math.min(p.height * 0.68, Math.max(gh * 2.15, gh + 95));

  ctx.strokeStyle = 'rgba(234, 88, 12, 0.6)';
  ctx.lineWidth = Math.max(5, 6.2 * scale);
  tracePitchSkeleton(ctx, hw, hh, gh, cr, boxW, boxH, false, false, true, true);

  ctx.strokeStyle = '#fdba74';
  ctx.lineWidth = Math.max(2.2, 2.6 * scale);
  tracePitchSkeleton(ctx, hw, hh, gh, cr, boxW, boxH, false, false, true, true);

  // Inner volcanic rune octagon & glowing ember core
  ctx.strokeStyle = 'rgba(250, 204, 21, 0.45)';
  ctx.lineWidth = 1.6;
  drawPolygon(ctx, 0, 0, cr * 0.55, 8, Math.PI / 8);
  ctx.stroke();

  ctx.fillStyle = '#fef08a';
  safeFillCircle(ctx, 0, 0, Math.max(5, 5.8 * scale));
  ctx.restore();
}

// ============================================================================
// 4. PALACIO DE HIELO ÁRTICO
// ============================================================================
function renderArcticIce(ctx: any, p: PitchRenderParams): void {
  const hw = p.width / 2;
  const hh = p.height / 2;
  const fullW = p.width + p.padX * 2;
  const fullH = p.height + p.padY * 2;
  const gh = p.goalSize / 2;
  const cr = p.centerRadius;
  const scale = Math.max(0.7, Math.min(1.65, Math.min(p.width, p.height) / 540));

  // Deep glacier exterior
  ctx.fillStyle = '#081b2e';
  ctx.fillRect(-hw - p.padX, -hh - p.padY, fullW, fullH);

  // Snowdrift rim cushion
  const snowPad = Math.max(22, p.runOff * 0.72);
  ctx.fillStyle = '#123654';
  ctx.fillRect(-hw - snowPad, -hh - snowPad, p.width + snowPad * 2, p.height + snowPad * 2);

  // Ice rink gradient
  if (typeof ctx.createLinearGradient === 'function') {
    const iceGrad = ctx.createLinearGradient(-hw, -hh, hw, hh);
    iceGrad.addColorStop(0, '#0d3554');
    iceGrad.addColorStop(0.5, '#134d73');
    iceGrad.addColorStop(1, '#0b2d48');
    ctx.fillStyle = iceGrad;
  } else {
    ctx.fillStyle = '#134d73';
  }
  ctx.fillRect(-hw, -hh, p.width, p.height);

  // Diagonal crystal specular reflections clipped inside rink
  ctx.save();
  if (typeof ctx.clip === 'function' && typeof ctx.rect === 'function') {
    ctx.beginPath();
    ctx.rect(-hw, -hh, p.width, p.height);
    ctx.clip();

    ctx.fillStyle = 'rgba(224, 242, 254, 0.06)';
    for (let sx = -hw - p.height; sx < hw + p.height; sx += p.width * 0.28) {
      ctx.beginPath();
      ctx.moveTo(sx, hh);
      ctx.lineTo(sx + 48 * scale, hh);
      ctx.lineTo(sx + 48 * scale + p.height * 0.75, -hh);
      ctx.lineTo(sx + p.height * 0.75, -hh);
      ctx.closePath?.();
      ctx.fill();
    }

    // Subtle skate blade arcs
    ctx.strokeStyle = 'rgba(186, 230, 253, 0.08)';
    ctx.lineWidth = 1.1;
    safeStrokeCircle(ctx, -hw * 0.35, -hh * 0.15, cr * 1.4);
    safeStrokeCircle(ctx, hw * 0.35, hh * 0.15, cr * 1.3);
  }
  ctx.restore();

  // Frosted 6-point snowflake mandala inside center circle
  ctx.save();
  ctx.strokeStyle = 'rgba(224, 242, 254, 0.25)';
  ctx.lineWidth = 1.6 * scale;
  for (let k = 0; k < 6; k++) {
    const a = (Math.PI * k) / 3;
    const tx = Math.cos(a) * cr * 0.72;
    const ty = Math.sin(a) * cr * 0.72;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(tx, ty);
    ctx.stroke();
  }
  drawPolygon(ctx, 0, 0, cr * 0.44, 6, 0);
  ctx.stroke();

  // Ice Markings (electric sky outer + crisp frost white core)
  const boxW = Math.max(66, p.width * 0.088);
  const boxH = Math.min(p.height * 0.68, Math.max(gh * 2.15, gh + 95));
  ctx.strokeStyle = 'rgba(56, 189, 248, 0.55)';
  ctx.lineWidth = Math.max(4.5, 5.2 * scale);
  tracePitchSkeleton(ctx, hw, hh, gh, cr, boxW, boxH, false, true, true, true);

  ctx.strokeStyle = '#f0f9ff';
  ctx.lineWidth = Math.max(2.0, 2.5 * scale);
  tracePitchSkeleton(ctx, hw, hh, gh, cr, boxW, boxH, false, true, true, true);

  ctx.fillStyle = '#e0f2fe';
  safeFillCircle(ctx, 0, 0, Math.max(4.5, 5 * scale));

  // Corner Glacial Crystal Clusters outside perimeter
  const crSize = Math.max(18, 24 * scale);
  for (const [cx, cy] of [
    [-hw - 16, -hh - 14],
    [hw + 16, -hh - 14],
    [-hw - 16, hh + 14],
    [hw + 16, hh + 14]
  ] as const) {
    ctx.fillStyle = 'rgba(56, 189, 248, 0.5)';
    drawPolygon(ctx, cx, cy, crSize * 1.15, 6, 0.25);
    ctx.fill();
    ctx.fillStyle = 'rgba(186, 230, 253, 0.78)';
    drawPolygon(ctx, cx + 4, cy + 4, crSize * 0.72, 6, 0.5);
    ctx.fill();
  }
  ctx.restore();
}

// ============================================================================
// 5. CANCHA CALLEJERA URBANA
// ============================================================================
function renderUrbanStreet(ctx: any, p: PitchRenderParams): void {
  const hw = p.width / 2;
  const hh = p.height / 2;
  const fullW = p.width + p.padX * 2;
  const fullH = p.height + p.padY * 2;
  const gh = p.goalSize / 2;
  const cr = p.centerRadius;
  const scale = Math.max(0.7, Math.min(1.65, Math.min(p.width, p.height) / 540));

  // Concrete sidewalk & urban apron
  ctx.fillStyle = '#14171d';
  ctx.fillRect(-hw - p.padX, -hh - p.padY, fullW, fullH);

  // Sidewalk expansion joints
  ctx.strokeStyle = 'rgba(148, 163, 184, 0.14)';
  ctx.lineWidth = 1.5;
  const jointStep = Math.max(70, p.width / 10);
  ctx.beginPath();
  for (let x = -hw; x <= hw; x += jointStep) {
    ctx.moveTo(x, -hh - p.padY);
    ctx.lineTo(x, -hh);
    ctx.moveTo(x, hh);
    ctx.lineTo(x, hh + p.padY);
  }
  ctx.stroke();

  // Storm drain grates along top/bottom sidewalks
  for (const gx of [-hw * 0.55, hw * 0.55]) {
    for (const gy of [-hh - 26, hh + 14]) {
      ctx.fillStyle = '#090b0f';
      ctx.fillRect(gx - 18, gy, 36, 12);
      ctx.strokeStyle = '#475569';
      ctx.lineWidth = 1.2;
      ctx.strokeRect(gx - 18, gy, 36, 12);
    }
  }

  // Dark slate asphalt playing surface
  ctx.fillStyle = '#252a33';
  ctx.fillRect(-hw, -hh, p.width, p.height);

  // Tarmac diagonal subtle patches & pavement cracks
  ctx.fillStyle = '#1e222a';
  ctx.fillRect(-hw, -hh, p.width * 0.5, p.height);
  ctx.fillStyle = 'rgba(255, 255, 255, 0.02)';
  for (let i = 0; i < 16; i++) {
    const px = -hw + ((i * 193) % Math.max(10, p.width));
    const py = -hh + ((i * 137) % Math.max(10, p.height));
    ctx.fillRect(px, py, 16 * scale, 3 * scale);
  }

  // Painted street-court penalty zones
  const boxW = Math.max(66, p.width * 0.088);
  const boxH = Math.min(p.height * 0.68, Math.max(gh * 2.15, gh + 95));
  ctx.fillStyle = hexToRgba(p.redTeamColor, 0.12);
  ctx.fillRect(-hw, -boxH / 2, boxW, boxH);
  ctx.fillStyle = hexToRgba(p.blueTeamColor, 0.12);
  ctx.fillRect(hw - boxW, -boxH / 2, boxW, boxH);

  // Center geometric LX stencil circle
  ctx.fillStyle = 'rgba(250, 204, 21, 0.1)';
  safeFillCircle(ctx, 0, 0, cr);

  // Markings: dashed chalky white outer + hazard yellow center accents
  ctx.save();
  ctx.strokeStyle = '#e2e8f0';
  ctx.lineWidth = Math.max(2.6, 3.2 * scale);
  tracePitchSkeleton(ctx, hw, hh, gh, cr, boxW, boxH, false, true, true, true);

  // Stencil 'LX' watermark inside center circle
  if (typeof ctx.fillText === 'function') {
    ctx.fillStyle = 'rgba(250, 204, 21, 0.25)';
    ctx.font = `900 ${Math.round(cr * 0.68)}px "Space Grotesk", system-ui, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('LX', 0, 1);
  }

  // Urban corner bollards (yellow/black)
  for (const [bx, by] of [
    [-hw - 12, -hh - 12],
    [hw + 12, -hh - 12],
    [-hw - 12, hh + 12],
    [hw + 12, hh + 12]
  ] as const) {
    ctx.fillStyle = '#0f172a';
    safeFillCircle(ctx, bx, by, 6 * scale);
    ctx.fillStyle = '#facc15';
    safeFillCircle(ctx, bx, by, 3.6 * scale);
  }
  ctx.restore();
}

// ============================================================================
// 6. COLISEO DORADO IMPERIAL
// ============================================================================
function renderImperialGold(ctx: any, p: PitchRenderParams): void {
  const hw = p.width / 2;
  const hh = p.height / 2;
  const fullW = p.width + p.padX * 2;
  const fullH = p.height + p.padY * 2;
  const gh = p.goalSize / 2;
  const cr = p.centerRadius;
  const scale = Math.max(0.7, Math.min(1.65, Math.min(p.width, p.height) / 540));

  // Stepped Obsidian-Bronze Colosseum Terrace
  ctx.fillStyle = '#0c0a07';
  ctx.fillRect(-hw - p.padX, -hh - p.padY, fullW, fullH);

  const stepPad = Math.max(22, p.runOff * 0.72);
  ctx.fillStyle = '#18130c';
  ctx.fillRect(-hw - stepPad, -hh - stepPad, p.width + stepPad * 2, p.height + stepPad * 2);
  ctx.strokeStyle = 'rgba(217, 119, 6, 0.45)';
  ctx.lineWidth = 2;
  ctx.strokeRect(
    -hw - stepPad * 0.75,
    -hh - stepPad * 0.75,
    p.width + stepPad * 1.5,
    p.height + stepPad * 1.5
  );

  // Emerald-obsidian velvet marble pitch
  if (typeof ctx.createLinearGradient === 'function') {
    const mGrad = ctx.createLinearGradient(-hw, 0, hw, 0);
    mGrad.addColorStop(0, '#0a1916');
    mGrad.addColorStop(0.5, '#0f2621');
    mGrad.addColorStop(1, '#0a1916');
    ctx.fillStyle = mGrad;
  } else {
    ctx.fillStyle = '#0d201c';
  }
  ctx.fillRect(-hw, -hh, p.width, p.height);

  // Faint Art Deco gold sunburst / diamond inlays clipped inside pitch
  ctx.save();
  if (typeof ctx.clip === 'function' && typeof ctx.rect === 'function') {
    ctx.beginPath();
    ctx.rect(-hw, -hh, p.width, p.height);
    ctx.clip();

    ctx.strokeStyle = 'rgba(255, 215, 0, 0.08)';
    ctx.lineWidth = 1.2;
    for (let k = 0; k < 16; k++) {
      const a = (Math.PI * 2 * k) / 16;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(Math.cos(a) * cr * 2.4, Math.sin(a) * cr * 2.4);
      ctx.stroke();
    }
  }
  ctx.restore();

  // Championship Double-Bevel Gold Markings
  ctx.save();
  const boxW = Math.max(66, p.width * 0.088);
  const boxH = Math.min(p.height * 0.68, Math.max(gh * 2.15, gh + 95));

  ctx.strokeStyle = 'rgba(180, 83, 9, 0.75)';
  ctx.lineWidth = Math.max(5, 6 * scale);
  tracePitchSkeleton(ctx, hw, hh, gh, cr, boxW, boxH, true, true, true, true);

  ctx.strokeStyle = '#ffd700';
  ctx.lineWidth = Math.max(2.0, 2.6 * scale);
  tracePitchSkeleton(ctx, hw, hh, gh, cr, boxW, boxH, true, true, true, true);

  // Golden laurel wreath around center circle
  ctx.strokeStyle = 'rgba(250, 204, 21, 0.42)';
  ctx.lineWidth = 2.2;
  if (typeof ctx.arc === 'function') {
    ctx.beginPath();
    ctx.arc(0, 0, cr * 1.15, 0.45, Math.PI - 0.45);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(0, 0, cr * 1.15, Math.PI + 0.45, Math.PI * 2 - 0.45);
    ctx.stroke();
  }
  ctx.fillStyle = '#fef08a';
  drawStarPolygon(ctx, 0, 0, 7.5 * scale, 3 * scale, 4, 0);
  ctx.fill();

  // Ornate Fluted Marble-and-Gold Column Medallions on 4 outer corners
  for (const [cx, cy] of [
    [-hw - 18, -hh - 18],
    [hw + 18, -hh - 18],
    [-hw - 18, hh + 18],
    [hw + 18, hh + 18]
  ] as const) {
    ctx.fillStyle = '#1c1917';
    safeFillCircle(ctx, cx, cy, 12 * scale);
    ctx.strokeStyle = '#ffd700';
    ctx.lineWidth = 2;
    safeStrokeCircle(ctx, cx, cy, 11.5 * scale);
    ctx.fillStyle = '#fef08a';
    drawStarPolygon(ctx, cx, cy, 5.5 * scale, 2.2 * scale, 4, 0);
    ctx.fill();
  }
  ctx.restore();
}

// ============================================================================
// 7. GALAXIA NEBULOSA ESPACIAL
// ============================================================================
function renderCosmicGalaxy(ctx: any, p: PitchRenderParams): void {
  const hw = p.width / 2;
  const hh = p.height / 2;
  const fullW = p.width + p.padX * 2;
  const fullH = p.height + p.padY * 2;
  const gh = p.goalSize / 2;
  const cr = p.centerRadius;
  const scale = Math.max(0.7, Math.min(1.65, Math.min(p.width, p.height) / 540));

  // Deep Space Void
  ctx.fillStyle = '#05040f';
  ctx.fillRect(-hw - p.padX, -hh - p.padY, fullW, fullH);

  // Layered Nebula Glows in outer & inner regions
  if (typeof ctx.createRadialGradient === 'function') {
    const nebulae: readonly { x: number; y: number; r: number; c: string }[] = [
      { x: -hw * 0.55, y: -hh * 0.4, r: Math.max(140, hw * 0.55), c: 'rgba(126, 34, 206, 0.24)' },
      { x: hw * 0.55, y: hh * 0.4, r: Math.max(140, hw * 0.55), c: 'rgba(14, 165, 233, 0.22)' },
      { x: 0, y: 0, r: Math.max(110, cr * 2.2), c: 'rgba(219, 39, 119, 0.14)' }
    ];
    for (const n of nebulae) {
      const g = ctx.createRadialGradient(n.x, n.y, 4, n.x, n.y, n.r);
      g.addColorStop(0, n.c);
      g.addColorStop(1, 'rgba(5, 4, 15, 0)');
      ctx.fillStyle = g;
      safeFillCircle(ctx, n.x, n.y, n.r);
    }
  }

  // Astral translucent pitch plane
  ctx.fillStyle = 'rgba(12, 10, 34, 0.72)';
  ctx.fillRect(-hw, -hh, p.width, p.height);

  // Deterministic starfield across canvas
  for (let i = 0; i < 64; i++) {
    const sx =
      -hw - p.padX * 0.7 + ((i * 223 + 37) % Math.max(20, Math.round(p.width + p.padX * 1.4)));
    const sy =
      -hh - p.padY * 0.7 + ((i * 151 + 19) % Math.max(20, Math.round(p.height + p.padY * 1.4)));
    ctx.fillStyle =
      i % 3 === 0
        ? 'rgba(192, 132, 252, 0.75)'
        : i % 3 === 1
          ? 'rgba(56, 189, 248, 0.75)'
          : 'rgba(248, 250, 252, 0.8)';
    if (i % 9 === 0) {
      drawStarPolygon(ctx, sx, sy, 4.2 * scale, 1.4 * scale, 4, 0);
      ctx.fill();
    } else {
      safeFillCircle(ctx, sx, sy, (1 + (i % 2) * 0.7) * scale);
    }
  }

  // Space-time warped grid inside pitch (ultra-low opacity)
  ctx.strokeStyle = 'rgba(168, 85, 247, 0.08)';
  ctx.lineWidth = 1;
  const step = Math.max(40, Math.round(p.width / 16));
  ctx.beginPath();
  for (let x = -hw; x <= hw; x += step) {
    ctx.moveTo(x, -hh);
    ctx.lineTo(x, hh);
  }
  for (let y = -hh; y <= hh; y += step) {
    ctx.moveTo(-hw, y);
    ctx.lineTo(hw, y);
  }
  ctx.stroke();

  // Radiant Dual-Stroke Astral Markings (violet halo + cyan-white core)
  ctx.save();
  const boxW = Math.max(66, p.width * 0.088);
  const boxH = Math.min(p.height * 0.68, Math.max(gh * 2.15, gh + 95));

  ctx.strokeStyle = 'rgba(168, 85, 247, 0.6)';
  ctx.lineWidth = Math.max(4.8, 5.6 * scale);
  tracePitchSkeleton(ctx, hw, hh, gh, cr, boxW, boxH, false, true, true, true);

  ctx.strokeStyle = '#7dd3fc';
  ctx.lineWidth = Math.max(2.0, 2.4 * scale);
  tracePitchSkeleton(ctx, hw, hh, gh, cr, boxW, boxH, false, true, true, true);

  // Orbital planetary rings around center star
  if (typeof ctx.ellipse === 'function') {
    ctx.strokeStyle = 'rgba(244, 114, 182, 0.42)';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.ellipse(0, 0, cr * 1.25, cr * 0.42, -0.35, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.ellipse(0, 0, cr * 1.25, cr * 0.42, 0.35, 0, Math.PI * 2);
    ctx.stroke();
  }

  ctx.fillStyle = '#ffffff';
  drawStarPolygon(ctx, 0, 0, 7 * scale, 2.5 * scale, 4, 0);
  ctx.fill();

  // Miniature ringed planet in outer top-left & moon in bottom-right
  const px1 = -hw - Math.max(22, p.runOff * 0.5);
  const py1 = -hh - Math.max(18, p.runOff * 0.45);
  ctx.fillStyle = '#a855f7';
  safeFillCircle(ctx, px1, py1, 10 * scale);
  if (typeof ctx.ellipse === 'function') {
    ctx.strokeStyle = '#38bdf8';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.ellipse(px1, py1, 18 * scale, 5 * scale, -0.4, 0, Math.PI * 2);
    ctx.stroke();
  }

  const px2 = hw + Math.max(22, p.runOff * 0.5);
  const py2 = hh + Math.max(18, p.runOff * 0.45);
  ctx.fillStyle = '#38bdf8';
  safeFillCircle(ctx, px2, py2, 8 * scale);
  ctx.restore();
}

export function renderPitchDesignToCanvas(
  ctx: CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D,
  p: PitchRenderParams
): void {
  switch (p.design) {
    case 'pitch_botanical_garden':
      renderBotanicalGarden(ctx, p);
      return;
    case 'pitch_world_stadium':
      renderWorldStadium(ctx, p);
      return;
    case 'pitch_volcanic_magma':
      renderVolcanicMagma(ctx, p);
      return;
    case 'pitch_arctic_ice':
      renderArcticIce(ctx, p);
      return;
    case 'pitch_urban_street':
      renderUrbanStreet(ctx, p);
      return;
    case 'pitch_imperial_gold':
      renderImperialGold(ctx, p);
      return;
    case 'pitch_cosmic_galaxy':
      renderCosmicGalaxy(ctx, p);
      return;
    default:
      return;
  }
}

/**
 * Overlays ambientales Zero-GC (motes exteriores / flashes / destellos orbitales).
 * Se desactiva automáticamente en modo competitivo VFX 'basic'.
 */
export function renderPitchAmbientOverlay(
  ctx: CanvasRenderingContext2D,
  p: PitchRenderParams,
  timeSec: number
): void {
  if (p.design === 'pitch_cyber_default') return;
  const hw = p.width / 2;
  const hh = p.height / 2;
  const pulse = 0.5 + 0.5 * Math.sin(timeSec * 2.2);

  ctx.save();
  if (p.design === 'pitch_botanical_garden') {
    // Drifting tiny pink blossoms near 4 corner hedges
    ctx.fillStyle = '#fbcfe8';
    for (let i = 0; i < 6; i++) {
      const sx = (i & 1 ? 1 : -1) * (hw - 20 - i * 19);
      const sy = (i < 3 ? -1 : 1) * (hh + 12) + Math.sin(timeSec * 1.4 + i * 2) * 8;
      ctx.globalAlpha = 0.45 + 0.35 * Math.sin(timeSec * 2 + i);
      safeFillCircle(ctx, sx, sy, 2.5);
    }
  } else if (p.design === 'pitch_volcanic_magma') {
    ctx.globalAlpha = 0.2 + 0.2 * pulse;
    ctx.fillStyle = '#f97316';
    for (const [cx, cy] of [
      [-hw - 10, -hh - 10],
      [hw + 10, -hh - 10],
      [-hw - 10, hh + 10],
      [hw + 10, hh + 10]
    ] as const) {
      safeFillCircle(ctx, cx, cy, 18 + pulse * 8);
    }
  } else if (p.design === 'pitch_arctic_ice') {
    ctx.fillStyle = '#e0f2fe';
    for (let i = 0; i < 8; i++) {
      const fx = -hw + ((i * 197 + timeSec * 14) % p.width);
      const fy = -hh - 28 + ((i * 31) % 24);
      ctx.globalAlpha = 0.35 + 0.3 * Math.sin(timeSec * 3 + i);
      safeFillCircle(ctx, fx, fy, 1.8);
    }
  } else if (p.design === 'pitch_imperial_gold') {
    ctx.globalAlpha = 0.35 + 0.45 * pulse;
    ctx.fillStyle = '#fef08a';
    for (const [cx, cy] of [
      [-hw - 18, -hh - 18],
      [hw + 18, -hh - 18],
      [-hw - 18, hh + 18],
      [hw + 18, hh + 18]
    ] as const) {
      drawStarPolygon(ctx, cx, cy, 6 + pulse * 3, 2, 4, timeSec * 0.7);
      ctx.fill();
    }
  } else if (p.design === 'pitch_cosmic_galaxy') {
    ctx.globalAlpha = 0.35 + 0.4 * pulse;
    ctx.fillStyle = '#e0e7ff';
    drawStarPolygon(ctx, 0, 0, 8 + pulse * 3, 2.5, 4, timeSec * 0.4);
    ctx.fill();
  } else if (p.design === 'pitch_world_stadium') {
    const flashIdx = Math.floor(timeSec * 2.5) % 4;
    const fx = (flashIdx & 1 ? 1 : -1) * hw * 0.55;
    const fy = (flashIdx < 2 ? -1 : 1) * (hh + 34);
    ctx.globalAlpha = 0.55 * (1 - ((timeSec * 2.5) % 1));
    ctx.fillStyle = '#ffffff';
    drawStarPolygon(ctx, fx, fy, 7, 2, 4, 0);
    ctx.fill();
  } else if (p.design === 'pitch_urban_street') {
    ctx.globalAlpha = 0.16 + 0.14 * pulse;
    ctx.fillStyle = '#facc15';
    for (const [bx, by] of [
      [-hw - 12, -hh - 12],
      [hw + 12, -hh - 12],
      [-hw - 12, hh + 12],
      [hw + 12, hh + 12]
    ] as const) {
      safeFillCircle(ctx, bx, by, 14 + pulse * 5);
    }
  }
  ctx.restore();
}

export function renderPitchPreviewCanvas(
  ctx: CanvasRenderingContext2D,
  canvasWidth: number,
  canvasHeight: number,
  design: PitchDesignId,
  timeSec: number,
  theme: 'dark' | 'light' = 'dark',
  aspectMode: '3v3' | '1v1' | '7v7' | '11v11' = '3v3'
): void {
  const isDark = theme !== 'light';
  const spec =
    aspectMode === '1v1'
      ? { w: 680, h: 330, cr: 58, gs: 136, gd: 36, runOff: 46 }
      : aspectMode === '7v7'
        ? { w: 780, h: 370, cr: 62, gs: 130, gd: 36, runOff: 44 }
        : aspectMode === '11v11'
          ? { w: 800, h: 375, cr: 56, gs: 118, gd: 34, runOff: 42 }
          : { w: 740, h: 360, cr: 68, gs: 150, gd: 40, runOff: 48 };

  const s = Math.min(canvasWidth / 960, canvasHeight / 580);
  const padX = Math.max(70, (canvasWidth / s - spec.w) / 2);
  const padY = Math.max(60, (canvasHeight / s - spec.h) / 2);

  ctx.save();
  ctx.fillStyle = getPitchOuterBgColor(design, theme);
  ctx.fillRect(0, 0, canvasWidth, canvasHeight);
  ctx.translate(canvasWidth / 2, canvasHeight / 2);
  if (typeof ctx.scale === 'function') {
    ctx.scale(s, s);
  }

  if (design === 'pitch_cyber_default') {
    const hw = spec.w / 2;
    const hh = spec.h / 2;
    const gridStep = 34;
    ctx.fillStyle = isDark ? '#070F1E' : '#F8FAFC';
    ctx.fillRect(-hw, -hh, spec.w, spec.h);
    ctx.strokeStyle = isDark ? 'rgba(0, 229, 255, 0.08)' : 'rgba(14, 165, 233, 0.1)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    for (let x = -hw; x <= hw; x += gridStep) {
      ctx.moveTo(x, -hh);
      ctx.lineTo(x, hh);
    }
    for (let y = -hh; y <= hh; y += gridStep) {
      ctx.moveTo(-hw, y);
      ctx.lineTo(hw, y);
    }
    ctx.stroke();

    ctx.strokeStyle = isDark ? 'rgba(0, 229, 255, 0.65)' : '#0EA5E9';
    ctx.lineWidth = 4;
    tracePitchSkeleton(
      ctx,
      hw,
      hh,
      spec.gs * 0.5,
      spec.cr,
      spec.w * 0.085,
      spec.gs * 1.5,
      false,
      false,
      false,
      false
    );
    ctx.fillStyle = '#00E5FF';
    safeFillCircle(ctx, 0, 0, 6);
  } else {
    const params: PitchRenderParams = {
      design,
      width: spec.w,
      height: spec.h,
      goalSize: spec.gs,
      goalDepth: spec.gd,
      centerRadius: spec.cr,
      runOff: spec.runOff,
      padX,
      padY,
      isDark,
      redTeamColor: '#FF0055',
      blueTeamColor: '#00E5FF'
    };
    renderPitchDesignToCanvas(ctx, params);
    renderPitchAmbientOverlay(ctx, params, timeSec);
  }
  ctx.restore();
}
