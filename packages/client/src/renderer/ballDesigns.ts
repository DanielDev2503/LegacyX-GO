/**
 * ballDesigns.ts
 * 3D Spherical UV-Scrolling Renderer & Equirectangular Texture Atlas Baker for LegacyX-GO:
 * 'classic' | 'retro' | 'neon' | 'cyber' | 'gold' | 'solid' | 'champions' |
 * 'wc2006' | 'wc2010' | 'wc2014' | 'wc2018' | 'wc2022' | 'wc2026'
 *
 * Uses pre-baked seamless 256x128 equirectangular textures evaluated in 3D sphere
 * coordinates and mapped per-pixel through a cached spherical pixel LUT + 3x3
 * rotation matrix (with zero per-frame allocations and a Node/mock-canvas fallback).
 */

export const WORLD_CUP_BALL_SKINS = [
  'wc2006',
  'wc2010',
  'wc2014',
  'wc2018',
  'wc2022',
  'wc2026'
] as const;

export type WorldCupBallSkin = (typeof WORLD_CUP_BALL_SKINS)[number];

export const SHOP_BALL_SKINS = [
  'plasma_orb',
  'obsidian_pro',
  'solar_core',
  'prismatic_star'
] as const;

export type ShopBallSkin = (typeof SHOP_BALL_SKINS)[number];

export type BallSkin =
  | 'classic'
  | 'retro'
  | 'neon'
  | 'cyber'
  | 'gold'
  | 'solid'
  | 'champions'
  | WorldCupBallSkin
  | ShopBallSkin;

export function isBallSkin(value: string): value is BallSkin {
  return (
    value === 'classic' ||
    value === 'retro' ||
    value === 'neon' ||
    value === 'cyber' ||
    value === 'gold' ||
    value === 'solid' ||
    value === 'champions' ||
    (WORLD_CUP_BALL_SKINS as readonly string[]).includes(value) ||
    (SHOP_BALL_SKINS as readonly string[]).includes(value)
  );
}

export interface DrawBallDesignOptions {
  x: number;
  y: number;
  radius: number;
  skin: BallSkin;
  ballMode?: 'texture' | 'color';
  customColor?: string;
  rotX?: number;
  rotY?: number;
  rotMatrix?: Float32Array | readonly number[];
  isPowerShot?: boolean;
}

export interface BallAtlasTexture {
  width: number;
  height: number;
  data: Uint8ClampedArray;
}

type RgbTuple = [number, number, number];

const ATLAS_WIDTH = 256;
const ATLAS_HEIGHT = 128;
const TWO_PI = Math.PI * 2;
const INV_TWO_PI = 1 / TWO_PI;
const INV_PI = 1 / Math.PI;

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = clamp((x - edge0) / (edge1 - edge0 || 1e-6), 0, 1);
  return t * t * (3 - 2 * t);
}

function mixRgb(a: RgbTuple, b: RgbTuple, t: number): RgbTuple {
  const k = clamp(t, 0, 1);
  return [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k];
}

// ---------- Precomputed Spherical Polyhedron Symmetry Bases ----------

interface SymmetrySite {
  x: number;
  y: number;
  z: number;
  ux: number;
  uy: number;
  uz: number;
  vx: number;
  vy: number;
  vz: number;
}

function makeSite(x: number, y: number, z: number, refX = 0, refY = 1, refZ = 0): SymmetrySite {
  const len = Math.hypot(x, y, z) || 1;
  const nx = x / len;
  const ny = y / len;
  const nz = z / len;
  let rx = refX;
  let ry = refY;
  let rz = refZ;
  if (Math.abs(nx * rx + ny * ry + nz * rz) > 0.92) {
    rx = 1;
    ry = 0;
    rz = 0;
  }
  // u = normalize(ref x n), v = n x u
  let ux = ry * nz - rz * ny;
  let uy = rz * nx - rx * nz;
  let uz = rx * ny - ry * nx;
  const uLen = Math.hypot(ux, uy, uz) || 1;
  ux /= uLen;
  uy /= uLen;
  uz /= uLen;
  const vx = ny * uz - nz * uy;
  const vy = nz * ux - nx * uz;
  const vz = nx * uy - ny * ux;
  return { x: nx, y: ny, z: nz, ux, uy, uz, vx, vy, vz };
}

const PHI = (1 + Math.sqrt(5)) / 2;
const ICOSA_RAW: ReadonlyArray<[number, number, number]> = [
  [-1, PHI, 0],
  [1, PHI, 0],
  [-1, -PHI, 0],
  [1, -PHI, 0],
  [0, -1, PHI],
  [0, 1, PHI],
  [0, -1, -PHI],
  [0, 1, -PHI],
  [PHI, 0, -1],
  [PHI, 0, 1],
  [-PHI, 0, -1],
  [-PHI, 0, 1]
];

const ICOSA_SITES: readonly SymmetrySite[] = ICOSA_RAW.map(([x, y, z]) => makeSite(x, y, z));

// 20 dodecahedral face centroids = centroids of the 20 triangles of the icosahedron
const DODECA_SITES: readonly SymmetrySite[] = (() => {
  const sites: SymmetrySite[] = [];
  for (let i = 0; i < ICOSA_SITES.length; i++) {
    const a = ICOSA_SITES[i]!;
    for (let j = i + 1; j < ICOSA_SITES.length; j++) {
      const b = ICOSA_SITES[j]!;
      if (a.x * b.x + a.y * b.y + a.z * b.z < 0.4) continue;
      for (let k = j + 1; k < ICOSA_SITES.length; k++) {
        const c = ICOSA_SITES[k]!;
        if (a.x * c.x + a.y * c.y + a.z * c.z < 0.4) continue;
        if (b.x * c.x + b.y * c.y + b.z * c.z < 0.4) continue;
        sites.push(makeSite(a.x + b.x + c.x, a.y + b.y + c.y, a.z + b.z + c.z));
      }
    }
  }
  return sites;
})();

const TETRA_SITES: readonly SymmetrySite[] = [
  makeSite(1, 1, 1, 0, 1, -1),
  makeSite(1, -1, -1, 0, 1, 1),
  makeSite(-1, 1, -1, 1, 0, -1),
  makeSite(-1, -1, 1, 1, 0, 1)
];

// ---------- Palette Constants (RGB) ----------

const C_PEARL: RgbTuple = [248, 250, 252];
const C_SILVER: RgbTuple = [203, 213, 225];
const C_SLATE: RgbTuple = [100, 116, 139];
const C_CHARCOAL: RgbTuple = [51, 65, 85];
const C_BLACK: RgbTuple = [15, 23, 42];
const C_GOLD: RgbTuple = [212, 175, 55];
const C_GOLD_BRIGHT: RgbTuple = [250, 204, 21];
const C_AMBER: RgbTuple = [245, 158, 11];
const C_RED: RgbTuple = [220, 38, 38];
const C_CRIMSON: RgbTuple = [225, 29, 72];
const C_GREEN: RgbTuple = [22, 163, 74];
const C_MEX_GREEN: RgbTuple = [21, 128, 61];
const C_BLUE: RgbTuple = [37, 99, 235];
const C_ROYAL: RgbTuple = [29, 78, 216];
const C_NAVY: RgbTuple = [11, 31, 82];
const C_NAVY_MID: RgbTuple = [30, 58, 138];
const C_CYAN: RgbTuple = [56, 189, 248];
const C_NEON_CYAN: RgbTuple = [0, 245, 255];
const C_NEON_PINK: RgbTuple = [255, 42, 133];
const C_ORANGE: RgbTuple = [234, 88, 12];
const C_BRIGHT_ORANGE: RgbTuple = [249, 115, 22];

// ---------- Geometric Helpers in 3D Sphere Coordinates ----------

function sampleTruncatedIcosa(
  x: number,
  y: number,
  z: number
): {
  inPentagon: boolean;
  pentBorderDist: number;
  hexSeamDist: number;
  closestPentDot: number;
} {
  let maxIco = -2;
  for (let i = 0; i < ICOSA_SITES.length; i++) {
    const s = ICOSA_SITES[i]!;
    const d = x * s.x + y * s.y + z * s.z;
    if (d > maxIco) maxIco = d;
  }
  let maxDod1 = -2;
  let maxDod2 = -2;
  for (let i = 0; i < DODECA_SITES.length; i++) {
    const s = DODECA_SITES[i]!;
    const d = x * s.x + y * s.y + z * s.z;
    if (d > maxDod1) {
      maxDod2 = maxDod1;
      maxDod1 = d;
    } else if (d > maxDod2) {
      maxDod2 = d;
    }
  }
  const angIco = Math.acos(clamp(maxIco, -1, 1));
  const angDod1 = Math.acos(clamp(maxDod1, -1, 1));
  const angDod2 = Math.acos(clamp(maxDod2, -1, 1));
  // Equal edge length balance on truncated icosahedron sphere
  const diffPentHex = angDod1 - 0.044 - angIco;
  const hexSeam = angDod2 - angDod1;
  return {
    inPentagon: diffPentHex > 0,
    pentBorderDist: Math.abs(diffPentHex),
    hexSeamDist: hexSeam,
    closestPentDot: maxIco
  };
}

/**
 * Signed distance to a crisp 5-pointed UEFA star in local 2D tangent plane `(u, v)`.
 * Returns negative inside the star, positive outside.
 */
function starSdf(u: number, v: number, outerR: number): number {
  const r = Math.hypot(u, v);
  if (r < 1e-6) return -outerR;
  let ang = Math.atan2(v, u) + Math.PI / 2;
  const sector = TWO_PI / 5;
  ang = ((ang % sector) + sector) % sector;
  if (ang > sector * 0.5) ang = sector - ang;
  // Linear edge from outer vertex (outerR, 0) to inner valley (innerR, PI/5)
  const innerR = outerR * 0.42;
  const ax = outerR;
  const ay = 0;
  const bx = innerR * Math.cos(sector * 0.5);
  const by = innerR * Math.sin(sector * 0.5);
  const px = r * Math.cos(ang);
  const py = r * Math.sin(ang);
  // Outward normal of edge A -> B
  const ex = bx - ax;
  const ey = by - ay;
  const eLen = Math.hypot(ex, ey) || 1;
  const nx = ey / eLen;
  const ny = -ex / eLen;
  return (px - ax) * nx + (py - ay) * ny;
}

/**
 * Computes pyritohedral (T_h) cube-panel local tangent projection `(axis, u, v, d1, d2)`
 * matching the interlocking figure-8 & propeller symmetries used by Teamgeist & Brazuca.
 */
function samplePyritoCube(
  x: number,
  y: number,
  z: number
): {
  axis: 0 | 1 | 2;
  sign: number;
  u: number;
  v: number;
  rEdge: number;
} {
  const ax = Math.abs(x);
  const ay = Math.abs(y);
  const az = Math.abs(z);
  if (ax >= ay && ax >= az) {
    const sign = x >= 0 ? 1 : -1;
    // Cyclic basis for X face: (y, z)
    return {
      axis: 0,
      sign,
      u: y / (ax || 1),
      v: (sign * z) / (ax || 1),
      rEdge: ax - Math.max(ay, az)
    };
  }
  if (ay >= ax && ay >= az) {
    const sign = y >= 0 ? 1 : -1;
    // Cyclic basis for Y face: (z, x)
    return {
      axis: 1,
      sign,
      u: z / (ay || 1),
      v: (sign * x) / (ay || 1),
      rEdge: ay - Math.max(ax, az)
    };
  }
  const sign = z >= 0 ? 1 : -1;
  // Cyclic basis for Z face: (x, y)
  return {
    axis: 2,
    sign,
    u: x / (az || 1),
    v: (sign * y) / (az || 1),
    rEdge: az - Math.max(ax, ay)
  };
}

// ---------- Per-Skin 3D Spherical Procedural Shaders ----------

function shadeClassic(x: number, y: number, z: number): RgbTuple {
  const m = sampleTruncatedIcosa(x, y, z);
  const border = Math.min(m.pentBorderDist, m.inPentagon ? 1 : m.hexSeamDist);
  if (border < 0.022) {
    return C_CHARCOAL;
  }
  if (m.inPentagon) {
    const bevel = smoothstep(0.022, 0.07, m.pentBorderDist);
    return mixRgb([30, 41, 59], [15, 20, 32], bevel);
  }
  const bevel = smoothstep(0.022, 0.08, border);
  return mixRgb([226, 232, 240], C_PEARL, bevel);
}

function shadeRetro(x: number, y: number, z: number): RgbTuple {
  // Authentic 1930s-50s stitched 12-panel T-leather football + cream lace band
  const c = samplePyritoCube(x, y, z);
  // Subtle leather grain modulation
  const grain = 0.5 + 0.5 * Math.sin(x * 38 + y * 29) * Math.cos(z * 33);
  let leather = mixRgb([126, 67, 28], [160, 96, 46], grain * 0.45 + 0.35);

  // Split each cube face cleanly into 2 parallel elongated strips (`v = 0` seam)
  const stripSeam = Math.min(c.rEdge, Math.abs(c.v) * 0.65);
  if (stripSeam < 0.036) {
    return [62, 33, 13];
  }
  // Stitch darken slightly near seam
  if (stripSeam < 0.065) {
    leather = mixRgb([90, 46, 18], leather, smoothstep(0.036, 0.065, stripSeam));
  }

  // Front lace eyelet strip along +Z face (`u` near 0, `|v| < 0.55`)
  if (z > 0.72 && Math.abs(x) < 0.08 && Math.abs(y) < 0.44) {
    const notch = Math.sin(y * 36);
    if (Math.abs(x) < 0.03 || notch > 0.35) {
      return [238, 220, 186]; // cream rawhide lacing
    }
    return [69, 36, 15];
  }
  return leather;
}

function shadeNeon(x: number, y: number, z: number): RgbTuple {
  const m = sampleTruncatedIcosa(x, y, z);
  const seam = Math.min(m.pentBorderDist, m.inPentagon ? 1 : m.hexSeamDist);
  if (seam < 0.03) {
    return C_NEON_CYAN;
  }
  if (seam < 0.06) {
    const glow = 1 - smoothstep(0.03, 0.06, seam);
    return mixRgb([11, 18, 32], C_NEON_CYAN, glow * 0.65);
  }
  if (m.inPentagon) {
    const coreGlow = smoothstep(0.86, 0.99, m.closestPentDot);
    return mixRgb([28, 12, 42], C_NEON_PINK, coreGlow * 0.85);
  }
  return [11, 18, 32];
}

function shadeCyber(x: number, y: number, z: number): RgbTuple {
  const c = samplePyritoCube(x, y, z);
  const gridU = Math.abs((c.u * 3) % 1);
  const gridV = Math.abs((c.v * 3) % 1);
  const circuitTrace =
    c.rEdge < 0.045 ||
    Math.abs(c.u) < 0.045 ||
    Math.abs(c.v) < 0.045 ||
    (Math.abs(gridU - 0.5) < 0.06 && Math.abs(c.v) < 0.62);

  if (c.rEdge < 0.028) {
    return [16, 185, 129]; // emerald cyber seam
  }
  if (circuitTrace) {
    return Math.abs(c.u) + Math.abs(c.v) < 0.28 ? C_NEON_CYAN : C_CYAN;
  }
  const plateTone = c.axis === 1 ? [20, 32, 54] : [15, 23, 42];
  return mixRgb(plateTone as RgbTuple, [30, 41, 59], smoothstep(0.05, 0.25, c.rEdge) * 0.5);
}

function shadeGold(x: number, y: number, z: number): RgbTuple {
  const m = sampleTruncatedIcosa(x, y, z);
  const seam = Math.min(m.pentBorderDist, m.inPentagon ? 1 : m.hexSeamDist);
  if (seam < 0.025) {
    return [254, 240, 138];
  }
  if (m.inPentagon) {
    const bevel = smoothstep(0.025, 0.08, m.pentBorderDist);
    return mixRgb([120, 53, 15], [69, 26, 3], bevel);
  }
  const grad = 0.5 + 0.5 * (y * 0.6 + z * 0.4);
  return mixRgb([180, 120, 16], [250, 204, 21], grad);
}

function shadeChampions(x: number, y: number, z: number): RgbTuple {
  let bestDot = -2;
  let bestSite: SymmetrySite = ICOSA_SITES[0]!;
  for (let i = 0; i < ICOSA_SITES.length; i++) {
    const s = ICOSA_SITES[i]!;
    const d = x * s.x + y * s.y + z * s.z;
    if (d > bestDot) {
      bestDot = d;
      bestSite = s;
    }
  }
  const lu = x * bestSite.ux + y * bestSite.uy + z * bestSite.uz;
  const lv = x * bestSite.vx + y * bestSite.vy + z * bestSite.vz;
  const sd = starSdf(lu, lv, 0.585);
  if (sd < -0.028) {
    const depth = smoothstep(-0.028, -0.22, sd);
    return mixRgb(C_NAVY_MID, C_NAVY, depth);
  }
  if (sd < 0.01) {
    return C_CYAN; // crisp UCL cyan star edge
  }
  if (sd < 0.026) {
    return C_SILVER;
  }
  // Subtle hexagon seam between white panels
  const m = sampleTruncatedIcosa(x, y, z);
  if (m.hexSeamDist < 0.018) return C_SILVER;
  return C_PEARL;
}

function shadeWc2006Teamgeist(x: number, y: number, z: number): RgbTuple {
  // Teamgeist 2006: 14-panel curved figure-8 / propeller thermally bonded silhouette
  // Pyritohedral field maps 6 bone panels along cube axes and 8 curved triangular panels at corners
  const c = samplePyritoCube(x, y, z);
  // Hourglass/propeller pinch: widen at ends (high |u|), narrow cleanly at waist (`u=0`)
  const waist = 0.3 + 0.42 * (c.u * c.u);
  const absV = Math.abs(c.v);
  const inBoneCore = c.rEdge > 0.03 && Math.abs(c.u) < 0.9 && absV < waist;
  const boneBorderDist = Math.min(Math.abs(absV - waist), Math.abs(Math.abs(c.u) - 0.9));

  const innerWhiteF = absV < waist * 0.38 && Math.abs(c.u) < 0.68;
  const innerBorderDist = Math.abs(absV - waist * 0.38);

  if (inBoneCore && !innerWhiteF) {
    // Bold championship gold edge trim framing sweeping figure-8 black Teamgeist propeller
    if (boneBorderDist < 0.026 || (Math.abs(c.u) < 0.7 && innerBorderDist < 0.022)) {
      return C_GOLD;
    }
    return C_BLACK;
  }
  if (inBoneCore && innerWhiteF) {
    return C_PEARL;
  }
  if (c.rEdge < 0.024) {
    return C_SILVER;
  }
  return C_PEARL;
}

function shadeWc2010Jabulani(x: number, y: number, z: number): RgbTuple {
  // Jabulani 2010: Bright white pearl body + 4 tetrahedral rounded triangular graphic motifs
  let bestDot = -2;
  let bestIdx = 0;
  for (let i = 0; i < TETRA_SITES.length; i++) {
    const s = TETRA_SITES[i]!;
    const d = x * s.x + y * s.y + z * s.z;
    if (d > bestDot) {
      bestDot = d;
      bestIdx = i;
    }
  }
  const site = TETRA_SITES[bestIdx]!;
  const lu = x * site.ux + y * site.uy + z * site.uz;
  const lv = x * site.vx + y * site.vy + z * site.vz;
  const rAng = Math.acos(clamp(bestDot, -1, 1));
  const phi = Math.atan2(lv, lu);
  // Rounded triangular silhouette warping radius smoothly with cos(3*phi)
  const triScale = 1 + 0.19 * Math.cos(3 * phi);
  const rTri = rAng / triScale;

  // Aero-groove white seam rings
  if (rAng > 0.77 && rAng < 0.8) {
    return C_SILVER;
  }

  // Outer sweeping rounded triangle motif band (`0.17 < rTri < 0.56`)
  if (rTri < 0.57 && rTri > 0.14) {
    // Thick black rounded frame around outer edge
    if (rTri > 0.485) {
      return C_BLACK;
    }
    if (rTri > 0.455) {
      return C_GOLD_BRIGHT;
    }
    // Inner circular white center hub ring
    if (rTri < 0.185) {
      return C_BLACK;
    }
    // Swirling 3-sector South Africa color swoosh blades inside the triangle ring
    const swirlPhi = phi + 1.15 * rTri;
    const normPhi = (((swirlPhi % TWO_PI) + TWO_PI) % TWO_PI) / TWO_PI; // 0..1
    const band = Math.floor((normPhi * 3 + rTri * 1.4) % 3);
    const radialSub = (rTri - 0.185) / 0.27;
    if (radialSub > 0.66) {
      return band === 0 ? C_RED : band === 1 ? C_GREEN : C_BLUE;
    }
    if (radialSub > 0.33) {
      return band === 0 ? C_GOLD_BRIGHT : band === 1 ? C_BRIGHT_ORANGE : C_RED;
    }
    return band === 0 ? C_GREEN : band === 1 ? C_BLUE : C_GOLD_BRIGHT;
  }

  return C_PEARL;
}

function shadeWc2014Brazuca(x: number, y: number, z: number): RgbTuple {
  // Brazuca 2014: 6 pyritohedral interlocking wavy propeller ribbons in blue, orange, green + white stars
  const ax = Math.abs(x);
  const ay = Math.abs(y);
  const az = Math.abs(z);
  const vals = [ax, ay, az];
  vals.sort((a, b) => b - a);
  const d12 = vals[0]! - vals[1]!;

  // Smooth wavy modulation matching the Brazuca interlocking serpentine seam
  const c = samplePyritoCube(x, y, z);
  const wave = 0.085 * Math.sin(c.u * 4.2) + 0.04 * Math.cos(c.v * 5.0);
  const ribbonDist = Math.abs(d12 - 0.02 + wave);

  if (ribbonDist < 0.145) {
    // Crisp dark navy/black border framing the carnival ribbon
    if (ribbonDist > 0.125) {
      return C_BLACK;
    }
    // Secondary white inner pinline separating parallel color bands
    if (Math.abs(ribbonDist - 0.062) < 0.01) {
      return C_PEARL;
    }
    // Determine ribbon color cyclically by axis + side
    const bandIdx = (c.axis + (c.u + c.v > 0 ? 1 : 0)) % 3;
    // White five-pointed stars stamped near ribbon midpoints (`|u|` around 0.45)
    if (ribbonDist < 0.055 && Math.abs(Math.abs(c.u) - 0.48) < 0.09) {
      const su = (Math.abs(c.u) - 0.48) * 1.4;
      const sv = (ribbonDist - 0.02) * 1.5;
      if (starSdf(su, sv, 0.058) < 0) {
        return C_PEARL;
      }
    }
    if (bandIdx === 0) return ribbonDist < 0.062 ? C_ROYAL : C_GREEN;
    if (bandIdx === 1) return ribbonDist < 0.062 ? C_ORANGE : C_ROYAL;
    return ribbonDist < 0.062 ? C_GREEN : C_ORANGE;
  }

  return C_PEARL;
}

function shadeWc2018Telstar(x: number, y: number, z: number): RgbTuple {
  // Telstar 18: Crisp white sphere + 6 stepped monochrome pixel-mosaic L/T panel bands + gold emblem
  const c = samplePyritoCube(x, y, z);

  // Thin geometric thermally-bonded grey panel seams around octant curves
  if (c.rEdge < 0.018) {
    return C_SILVER;
  }

  // Discrete tangent grid (zero UV polar stretching) forming stepped Telstar pixel blocks
  const gx = Math.round(c.u * 6.5);
  const gy = Math.round(c.v * 6.5);

  // Two distinct asymmetric stepped L-clusters matching iconic Telstar 18 layout
  const isCornerBand =
    (Math.abs(gx) >= 2 && Math.abs(gx) <= 5 && Math.abs(gy) <= 2 && gx * gy >= -1) ||
    (Math.abs(gy) >= 3 && Math.abs(gy) <= 5 && Math.abs(gx) <= 2);

  if (isCornerBand) {
    // Metallic gold small rectangular badge accent on +Z face edge
    if (c.axis === 2 && c.sign > 0 && gx === 0 && (gy === 3 || gy === 4)) {
      return [217, 119, 6];
    }
    const edgeScore = Math.abs(gx) + Math.abs(gy);
    const checker = ((gx >> 1) ^ gy) & 1;
    if (edgeScore >= 7) return checker ? C_SILVER : C_PEARL;
    if (edgeScore === 6) return checker ? C_SLATE : C_SILVER;
    if (edgeScore === 5) return checker ? C_CHARCOAL : C_SLATE;
    return C_BLACK;
  }

  return C_PEARL;
}

function shadeWc2022AlRihla(x: number, y: number, z: number): RgbTuple {
  // Al Rihla 2022: Iridescent pearl white + 8 dynamic triangular dhow-sail Speedshell darts
  let bestDot = -2;
  let bestIdx = 0;
  for (let i = 0; i < TETRA_SITES.length; i++) {
    const s = TETRA_SITES[i]!;
    const d = Math.abs(x * s.x + y * s.y + z * s.z);
    if (d > bestDot) {
      bestDot = d;
      bestIdx = i;
    }
  }
  const site = TETRA_SITES[bestIdx]!;
  const sign = x * site.x + y * site.y + z * site.z >= 0 ? 1 : -1;
  const lu = (x * site.ux + y * site.uy + z * site.uz) * sign;
  const lv = x * site.vx + y * site.vy + z * site.vz;
  const ang = Math.atan2(lv, lu);
  const r = Math.acos(clamp(bestDot, 0, 1));

  // Sweeping angular Speedshell panel grooves across white
  if (Math.abs(r - 0.68) < 0.015) {
    return C_SILVER;
  }

  // Dynamic boomerang dhow sails curving outward from each corner (`0.18 < r < 0.65`)
  const sweep = r - 0.24 - 0.16 * Math.sin(2 * ang + r * 2.5);
  if (r < 0.64 && sweep > 0 && sweep < 0.28) {
    const sector = (((ang + TWO_PI) % TWO_PI) / TWO_PI) * 3;
    const frac = sector - Math.floor(sector);
    if (frac < 0.14) return C_PEARL; // sharp Speedshell sail cutout separator
    if (sweep < 0.095) return C_CRIMSON; // Qatar burgundy-crimson outer sail
    if (sweep < 0.185) return Math.floor(sector) % 2 === 0 ? C_CYAN : C_BLUE;
    return sweep < 0.235 ? C_NAVY_MID : C_AMBER; // Royal indigo & desert gold accent edge
  }

  return C_PEARL;
}

function shadeWc2026Trionda(x: number, y: number, z: number): RgbTuple {
  // Trionda 2026: 3 fluid interlocking wave ribbons (Mexico green, Canada red, USA blue)
  // swirling dynamically around the 4 tetrahedral junctions over crisp white
  let bestDot = -2;
  let bestIdx = 0;
  for (let i = 0; i < TETRA_SITES.length; i++) {
    const s = TETRA_SITES[i]!;
    const d = x * s.x + y * s.y + z * s.z;
    if (d > bestDot) {
      bestDot = d;
      bestIdx = i;
    }
  }
  const site = TETRA_SITES[bestIdx]!;
  const lu = x * site.ux + y * site.uy + z * site.uz;
  const lv = x * site.vx + y * site.vy + z * site.vz;
  const r = Math.acos(clamp(bestDot, -1, 1));
  const phi = Math.atan2(lv, lu);

  // Swirling triple-wave angular phase
  const swirl = phi + 1.45 * r;
  const normArm = (((swirl % TWO_PI) + TWO_PI) % TWO_PI) / TWO_PI; // 0..1
  const armPhase = (normArm * 3) % 1;
  const armIdx = Math.floor(normArm * 3) % 3;

  // Center white star-junction medallion at tetrahedral nodes
  if (r < 0.13) {
    return starSdf(lu, lv, 0.085) < 0 ? C_GOLD : C_PEARL;
  }

  // Three sweeping wave ribbons spanning radial band `0.13 < r < 0.86` with tapered wave edges
  const widthEnv = 0.56 * smoothstep(0.12, 0.28, r) * (1 - 0.35 * smoothstep(0.65, 0.92, r));
  if (r < 0.88 && armPhase < widthEnv) {
    // Championship gold edge trim on one side of each host wave
    if (armPhase > widthEnv - 0.07) {
      return C_AMBER;
    }
    if (armPhase < 0.06) {
      return C_BLACK;
    }
    if (armIdx === 0) return armPhase < widthEnv * 0.5 ? C_MEX_GREEN : C_GREEN;
    if (armIdx === 1) return armPhase < widthEnv * 0.5 ? C_RED : [239, 68, 68];
    return armPhase < widthEnv * 0.5 ? C_ROYAL : C_CYAN;
  }

  if (Math.abs(r - 0.88) < 0.016) return C_SILVER;
  return C_PEARL;
}

function shadePlasmaOrb(x: number, y: number, z: number): RgbTuple {
  const wave = Math.sin(x * 7.5 + y * 5.0) * Math.cos(z * 6.5 - x * 4.0);
  if (Math.abs(wave) > 0.42) return C_CYAN;
  if (wave > 0.15) return [168, 85, 247];
  return [12, 18, 36];
}

function shadeObsidianPro(x: number, y: number, z: number): RgbTuple {
  const band = Math.abs(Math.sin((x + y * 0.65) * 6.2) * Math.cos((z - y * 0.5) * 6.2));
  if (band < 0.08) return C_GOLD;
  return [22, 26, 36];
}

function shadeSolarCore(x: number, y: number, z: number): RgbTuple {
  const flare = Math.sin(x * 8.0) * Math.sin(y * 8.0) + z * 0.4;
  if (flare > 0.55) return [254, 240, 138];
  if (flare > 0.05) return [249, 115, 22];
  return [42, 14, 14];
}

function shadePrismaticStar(x: number, y: number, z: number): RgbTuple {
  const angle = Math.atan2(y, x);
  const ring = Math.abs(Math.cos(angle * 5) * Math.sin(z * 4.5));
  if (ring > 0.58) return C_PEARL;
  if (ring > 0.32) return C_CYAN;
  if (y > 0) return [236, 72, 153];
  return [59, 130, 246];
}

export function sampleBallSkinRgb(skin: BallSkin, sx: number, sy: number, sz: number): RgbTuple {
  const len = Math.hypot(sx, sy, sz) || 1;
  const x = sx / len;
  const y = sy / len;
  const z = sz / len;

  switch (skin) {
    case 'plasma_orb':
      return shadePlasmaOrb(x, y, z);
    case 'obsidian_pro':
      return shadeObsidianPro(x, y, z);
    case 'solar_core':
      return shadeSolarCore(x, y, z);
    case 'prismatic_star':
      return shadePrismaticStar(x, y, z);
    case 'wc2006':
      return shadeWc2006Teamgeist(x, y, z);
    case 'wc2010':
      return shadeWc2010Jabulani(x, y, z);
    case 'wc2014':
      return shadeWc2014Brazuca(x, y, z);
    case 'wc2018':
      return shadeWc2018Telstar(x, y, z);
    case 'wc2022':
      return shadeWc2022AlRihla(x, y, z);
    case 'wc2026':
      return shadeWc2026Trionda(x, y, z);
    case 'champions':
      return shadeChampions(x, y, z);
    case 'retro':
      return shadeRetro(x, y, z);
    case 'neon':
      return shadeNeon(x, y, z);
    case 'cyber':
      return shadeCyber(x, y, z);
    case 'gold':
      return shadeGold(x, y, z);
    case 'solid':
      return C_PEARL;
    case 'classic':
    default:
      return shadeClassic(x, y, z);
  }
}

// ---------- Cached Equirectangular Atlas Generator (256x128) ----------

const ATLAS_CACHE = new Map<BallSkin, BallAtlasTexture>();

export function getBallAtlasTexture(skin: BallSkin): BallAtlasTexture {
  const cached = ATLAS_CACHE.get(skin);
  if (cached) return cached;

  const data = new Uint8ClampedArray(ATLAS_WIDTH * ATLAS_HEIGHT * 4);
  for (let ty = 0; ty < ATLAS_HEIGHT; ty++) {
    // v in (0..1) -> lat from +PI/2 (top) to -PI/2 (bottom); screen Y down => py = -sin(lat)
    const v = (ty + 0.5) / ATLAS_HEIGHT;
    const lat = (0.5 - v) * Math.PI;
    const cosLat = Math.cos(lat);
    const py = -Math.sin(lat);

    for (let tx = 0; tx < ATLAS_WIDTH; tx++) {
      const u = (tx + 0.5) / ATLAS_WIDTH;
      const lon = (u - 0.5) * TWO_PI;
      const px = cosLat * Math.sin(lon);
      const pz = cosLat * Math.cos(lon);

      const rgb = sampleBallSkinRgb(skin, px, py, pz);
      const idx = (ty * ATLAS_WIDTH + tx) * 4;
      data[idx] = Math.round(rgb[0]);
      data[idx + 1] = Math.round(rgb[1]);
      data[idx + 2] = Math.round(rgb[2]);
      data[idx + 3] = 255;
    }
  }

  const atlas: BallAtlasTexture = { width: ATLAS_WIDTH, height: ATLAS_HEIGHT, data };
  ATLAS_CACHE.set(skin, atlas);
  return atlas;
}

// ---------- Cached Spherical Pixel LUT & Scratch Canvas Blitter ----------

interface SphereLut {
  size: number;
  count: number;
  offsets: Int32Array; // pixel index inside ImageData (0 .. size*size - 1)
  nx: Float32Array;
  ny: Float32Array;
  nz: Float32Array;
  shade: Float32Array; // diffuse + ambient multiplier
  spec: Float32Array; // additive specular highlight (0..255)
  alpha: Uint8ClampedArray;
}

const LUT_CACHE = new Map<number, SphereLut>();

function getSphereLut(size: number): SphereLut {
  const cached = LUT_CACHE.get(size);
  if (cached) return cached;

  const maxCount = size * size;
  const offsetsTmp = new Int32Array(maxCount);
  const nxTmp = new Float32Array(maxCount);
  const nyTmp = new Float32Array(maxCount);
  const nzTmp = new Float32Array(maxCount);
  const shadeTmp = new Float32Array(maxCount);
  const specTmp = new Float32Array(maxCount);
  const alphaTmp = new Uint8ClampedArray(maxCount);

  const half = size * 0.5;
  const rPx = Math.max(1, half - 0.5);
  // Light direction from upper-left viewer side
  const lx = -0.45;
  const ly = -0.48;
  const lz = 0.753;

  let count = 0;
  for (let py = 0; py < size; py++) {
    const dy = (py + 0.5 - half) / rPx;
    for (let px = 0; px < size; px++) {
      const dx = (px + 0.5 - half) / rPx;
      const r2 = dx * dx + dy * dy;
      const distPx = Math.sqrt(r2) * rPx;
      if (distPx > rPx + 0.75) continue;

      const edgeAlpha =
        distPx <= rPx - 0.5 ? 255 : Math.round(clamp(rPx + 0.5 - distPx, 0, 1) * 255);
      if (edgeAlpha <= 0) continue;

      const clampedR2 = Math.min(0.9995, r2);
      const nz = Math.sqrt(1 - clampedR2);
      const nDotL = Math.max(0, dx * lx + dy * ly + nz * lz);
      const rimAO = 0.76 + 0.24 * nz;
      const shade = rimAO * (0.64 + 0.44 * nDotL);
      // Blinn-style upper-left highlight
      const hx = lx * 0.5;
      const hy = ly * 0.5;
      const hz = (lz + 1) * 0.5;
      const hLen = Math.hypot(hx, hy, hz) || 1;
      const ndh = Math.max(0, (dx * hx + dy * hy + nz * hz) / hLen);
      const spec = Math.pow(ndh, 24) * 95;

      offsetsTmp[count] = py * size + px;
      nxTmp[count] = dx;
      nyTmp[count] = dy;
      nzTmp[count] = nz;
      shadeTmp[count] = shade;
      specTmp[count] = spec;
      alphaTmp[count] = edgeAlpha;
      count++;
    }
  }

  const lut: SphereLut = {
    size,
    count,
    offsets: offsetsTmp.slice(0, count),
    nx: nxTmp.slice(0, count),
    ny: nyTmp.slice(0, count),
    nz: nzTmp.slice(0, count),
    shade: shadeTmp.slice(0, count),
    spec: specTmp.slice(0, count),
    alpha: alphaTmp.slice(0, count)
  };
  if (LUT_CACHE.size > 24) {
    LUT_CACHE.clear();
  }
  LUT_CACHE.set(size, lut);
  return lut;
}

type ScratchSurface = {
  canvas: any;
  ctx: CanvasRenderingContext2D;
  imageData: ImageData;
  size: number;
};

let sharedScratch: ScratchSurface | null = null;

function ensureScratchSurface(size: number): ScratchSurface | null {
  try {
    if (sharedScratch && sharedScratch.size === size) {
      return sharedScratch;
    }
    let canvas: any = null;
    if (typeof OffscreenCanvas !== 'undefined') {
      canvas = new OffscreenCanvas(size, size);
    } else if (typeof document !== 'undefined' && typeof document.createElement === 'function') {
      canvas = document.createElement('canvas');
      canvas.width = size;
      canvas.height = size;
    }
    if (!canvas) return null;
    const ctx = canvas.getContext('2d') as CanvasRenderingContext2D | null;
    if (
      !ctx ||
      typeof ctx.createImageData !== 'function' ||
      typeof ctx.putImageData !== 'function'
    ) {
      return null;
    }
    const imageData = ctx.createImageData(size, size);
    sharedScratch = { canvas, ctx, imageData, size };
    return sharedScratch;
  } catch {
    return null;
  }
}

const TEMP_MAT = new Float32Array(9);

function rotationFromEuler(rotX: number, rotY: number, out: Float32Array): Float32Array {
  const cy = Math.cos(rotX);
  const sy = Math.sin(rotX);
  const cp = Math.cos(rotY);
  const sp = Math.sin(rotY);
  // R = RotX(rotY) * RotY(rotX)
  out[0] = cy;
  out[1] = 0;
  out[2] = sy;
  out[3] = sp * sy;
  out[4] = cp;
  out[5] = -sp * cy;
  out[6] = -cp * sy;
  out[7] = sp;
  out[8] = cp * cy;
  return out;
}

function getRimColor(skin: BallSkin): string {
  switch (skin) {
    case 'neon':
      return '#EA580C';
    case 'retro':
      return '#451A03';
    case 'cyber':
      return '#00E5FF';
    case 'gold':
      return '#CA8A04';
    case 'champions':
      return '#1D4ED8';
    case 'wc2006':
      return '#D4AF37';
    case 'wc2010':
      return '#16A34A';
    case 'wc2014':
      return '#0284C7';
    case 'wc2018':
      return '#334155';
    case 'wc2022':
      return '#E11D48';
    case 'wc2026':
      return '#2563EB';
    case 'plasma_orb':
      return '#A855F7';
    case 'obsidian_pro':
      return '#FFD700';
    case 'solar_core':
      return '#F97316';
    case 'prismatic_star':
      return '#EC4899';
    default:
      return '#0284C7';
  }
}

function renderSphereUvToScratch(
  skin: BallSkin,
  size: number,
  mat: Float32Array | readonly number[]
): ScratchSurface | null {
  const scratch = ensureScratchSurface(size);
  if (!scratch) return null;

  const atlas = getBallAtlasTexture(skin);
  const lut = getSphereLut(size);
  const buf = scratch.imageData.data;
  buf.fill(0);

  const aData = atlas.data;
  const r00 = mat[0]!;
  const r01 = mat[1]!;
  const r02 = mat[2]!;
  const r10 = mat[3]!;
  const r11 = mat[4]!;
  const r12 = mat[5]!;
  const r20 = mat[6]!;
  const r21 = mat[7]!;
  const r22 = mat[8]!;

  const {
    offsets,
    nx: nxArr,
    ny: nyArr,
    nz: nzArr,
    shade: shadeArr,
    spec: specArr,
    alpha: alphaArr,
    count
  } = lut;

  for (let i = 0; i < count; i++) {
    const nx = nxArr[i]!;
    const ny = nyArr[i]!;
    const nz = nzArr[i]!;

    // Texture space vector P = R^T * N
    const px = r00 * nx + r10 * ny + r20 * nz;
    const py = r01 * nx + r11 * ny + r21 * nz;
    const pz = r02 * nx + r12 * ny + r22 * nz;

    // Equirectangular UV lookup with wrapped horizontal seam
    const u = Math.atan2(px, pz) * INV_TWO_PI + 0.5;
    const v = 0.5 - Math.asin(py < -1 ? -1 : py > 1 ? 1 : py) * INV_PI;

    const fx = u * ATLAS_WIDTH - 0.5;
    const fy = v * ATLAS_HEIGHT - 0.5;
    const ix0 = ((Math.floor(fx) % ATLAS_WIDTH) + ATLAS_WIDTH) % ATLAS_WIDTH;
    const ix1 = (ix0 + 1) % ATLAS_WIDTH;
    const iy0 = clamp(Math.floor(fy), 0, ATLAS_HEIGHT - 1);
    const iy1 = Math.min(iy0 + 1, ATLAS_HEIGHT - 1);
    const wx = fx - Math.floor(fx);
    const wy = fy - Math.floor(fy);

    const o00 = (iy0 * ATLAS_WIDTH + ix0) * 4;
    const o10 = (iy0 * ATLAS_WIDTH + ix1) * 4;
    const o01 = (iy1 * ATLAS_WIDTH + ix0) * 4;
    const o11 = (iy1 * ATLAS_WIDTH + ix1) * 4;

    const w00 = (1 - wx) * (1 - wy);
    const w10 = wx * (1 - wy);
    const w01 = (1 - wx) * wy;
    const w11 = wx * wy;

    const rTex = aData[o00]! * w00 + aData[o10]! * w10 + aData[o01]! * w01 + aData[o11]! * w11;
    const gTex =
      aData[o00 + 1]! * w00 + aData[o10 + 1]! * w10 + aData[o01 + 1]! * w01 + aData[o11 + 1]! * w11;
    const bTex =
      aData[o00 + 2]! * w00 + aData[o10 + 2]! * w10 + aData[o01 + 2]! * w01 + aData[o11 + 2]! * w11;

    const sh = shadeArr[i]!;
    const sp = specArr[i]!;
    const dst = offsets[i]! * 4;

    buf[dst] = Math.min(255, rTex * sh + sp);
    buf[dst + 1] = Math.min(255, gTex * sh + sp);
    buf[dst + 2] = Math.min(255, bTex * sh + sp);
    buf[dst + 3] = alphaArr[i]!;
  }

  scratch.ctx.putImageData(scratch.imageData, 0, 0);
  return scratch;
}

export function drawBallDesign(ctx: CanvasRenderingContext2D, opts: DrawBallDesignOptions): void {
  const {
    x,
    y,
    radius,
    skin = 'classic',
    ballMode = 'texture',
    customColor = '#ffffff',
    rotX = 0,
    rotY = 0,
    rotMatrix,
    isPowerShot = false
  } = opts;

  ctx.save();

  // 1. Power Shot Aura
  if (isPowerShot && typeof ctx.createRadialGradient === 'function') {
    ctx.save();
    const auraGrad = ctx.createRadialGradient(x, y, radius * 0.2, x, y, radius * 3.2);
    auraGrad.addColorStop(0, 'rgba(255, 215, 0, 0.85)');
    auraGrad.addColorStop(0.45, 'rgba(255, 107, 0, 0.45)');
    auraGrad.addColorStop(1, 'rgba(255, 0, 0, 0)');
    ctx.fillStyle = auraGrad;
    ctx.beginPath();
    ctx.arc(x, y, radius * 3.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  // 2. Soft ground shadow
  ctx.fillStyle = 'rgba(15, 23, 42, 0.28)';
  ctx.beginPath();
  if (typeof ctx.ellipse === 'function') {
    ctx.ellipse(x + 1.5, y + radius * 0.45, radius * 0.95, radius * 0.55, 0, 0, Math.PI * 2);
  } else {
    ctx.arc(x + 1.5, y + 3, radius, 0, Math.PI * 2);
  }
  ctx.fill();

  const mat =
    rotMatrix && rotMatrix.length >= 9 ? rotMatrix : rotationFromEuler(rotX, rotY, TEMP_MAT);

  if (ballMode === 'color' || skin === 'solid') {
    ctx.save();
    ctx.beginPath();
    ctx.arc(x, y, radius, 0, Math.PI * 2);
    if (typeof ctx.clip === 'function') ctx.clip();
    ctx.fillStyle = customColor || '#ffffff';
    ctx.fill();
    if (typeof ctx.createRadialGradient === 'function') {
      const shine = ctx.createRadialGradient(
        x - radius * 0.35,
        y - radius * 0.35,
        radius * 0.05,
        x,
        y,
        radius
      );
      shine.addColorStop(0, 'rgba(255, 255, 255, 0.65)');
      shine.addColorStop(0.35, 'rgba(255, 255, 255, 0.20)');
      shine.addColorStop(0.7, 'rgba(0, 0, 0, 0.05)');
      shine.addColorStop(1, 'rgba(0, 0, 0, 0.40)');
      ctx.fillStyle = shine;
      ctx.fill();
    }
    ctx.restore();
  } else {
    // Quantize even canvas pixel diameter (16..128) for cache hits & crisp HiDPI edges
    const dpr = typeof window !== 'undefined' ? Math.min(2, window.devicePixelRatio || 1) : 1;
    const rawSize = Math.round(radius * 2 * dpr);
    const quantSize = Math.max(16, Math.min(128, rawSize + (rawSize & 1)));
    const scratch =
      typeof ctx.drawImage === 'function' ? renderSphereUvToScratch(skin, quantSize, mat) : null;

    if (scratch) {
      ctx.save();
      ctx.beginPath();
      ctx.arc(x, y, radius, 0, Math.PI * 2);
      if (typeof ctx.clip === 'function') ctx.clip();
      ctx.drawImage(scratch.canvas, x - radius, y - radius, radius * 2, radius * 2);
      ctx.restore();
    } else {
      // Headless / mock Canvas 2D fallback (unit tests without browser OffscreenCanvas)
      const atlas = getBallAtlasTexture(skin);
      const px = mat[2]!;
      const py = mat[5]!;
      const pz = mat[8]!;
      if (skin === 'gold' && typeof ctx.createRadialGradient === 'function') {
        const goldGrad = ctx.createRadialGradient(
          x - radius * 0.3,
          y - radius * 0.3,
          radius * 0.1,
          x,
          y,
          radius
        );
        goldGrad.addColorStop(0, '#FEF9C3');
        goldGrad.addColorStop(0.4, '#FACC15');
        goldGrad.addColorStop(0.85, '#CA8A04');
        goldGrad.addColorStop(1, '#713F12');
        ctx.fillStyle = goldGrad;
        ctx.beginPath();
        ctx.arc(x, y, radius, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#451A03';
        ctx.fillRect?.(x - radius * 0.12, y - radius * 0.12, radius * 0.24, radius * 0.24);
        ctx.strokeStyle = '#854D0E';
        ctx.lineWidth = Math.max(1.0, radius * 0.08);
        ctx.stroke();
      } else {
        const centerRgb = sampleBallSkinRgb(skin, px, py, pz);
        const hexCenter = `#${Math.round(centerRgb[0]).toString(16).padStart(2, '0')}${Math.round(centerRgb[1]).toString(16).padStart(2, '0')}${Math.round(centerRgb[2]).toString(16).padStart(2, '0')}`;
        ctx.fillStyle = atlas.data.length > 0 ? hexCenter : '#f8fafc';
        ctx.beginPath();
        ctx.arc(x, y, radius, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }

  // 3. Outer perimeter stroke (inward so visual edge matches physical hitbox)
  const rimWidth = 1.4;
  ctx.strokeStyle = getRimColor(skin);
  ctx.lineWidth = rimWidth;
  ctx.beginPath();
  ctx.arc(x, y, Math.max(1, radius - rimWidth * 0.5), 0, Math.PI * 2);
  ctx.stroke();

  ctx.restore();
}
