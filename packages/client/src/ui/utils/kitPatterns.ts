/**
 * kitPatterns.ts
 * Pure helpers for crisp team jersey patterns across Svelte UI (CSS / SVG data URI)
 * and Canvas 2D (DiscRenderer, ReplayHudCompositor, thumbnails).
 * ZERO soft faded gradients: all color transitions use sharp geometric edges.
 */
import { getContrastRatio, getRelativeLuminance } from './colorContrast.js';

export { getContrastRatio, getRelativeLuminance };

export type KitPatternId =
  | 'solid'
  | 'vertical'
  | 'horizontal_stripes'
  | 'hoop'
  | 'vertical_stripe'
  | 'halves'
  | 'halves_horizontal'
  | 'diagonal'
  | 'diagonal_right'
  | 'diagonal_left'
  | 'quarters'
  | 'checkerboard'
  | 'cross'
  | 'chevrons'
  | 'pinstripes'
  | 'diagonal_checks';

export interface KitPatternMeta {
  readonly id: KitPatternId;
  readonly name: string;
}

export interface KitColorOption {
  readonly hex: string;
  readonly name: string;
}

export interface KitPatternInput {
  primaryColor?: string;
  secondaryColor?: string;
  tertiaryColor?: string;
  pattern?: KitPatternId | string;
  hasOutline?: boolean;
  outline?: boolean;
  outlineColor?: string;
  tag?: string;
  name?: string;
}

export interface ResolvedKitStyle {
  primaryColor: string;
  secondaryColor: string;
  tertiaryColor: string;
  pattern: KitPatternId;
  hasOutline: boolean;
}

export const KIT_PATTERN_CATALOG: readonly KitPatternMeta[] = [
  { id: 'solid', name: 'Liso' },
  { id: 'vertical', name: 'Franjas verticales' },
  { id: 'horizontal_stripes', name: 'Franjas horizontales' },
  { id: 'hoop', name: 'Banda horizontal' },
  { id: 'vertical_stripe', name: 'Banda vertical' },
  { id: 'halves', name: 'Mitades verticales' },
  { id: 'halves_horizontal', name: 'Mitades horizontales' },
  { id: 'diagonal', name: 'Mitad diagonal' },
  { id: 'diagonal_right', name: 'Banda diagonal derecha' },
  { id: 'diagonal_left', name: 'Banda diagonal izquierda' },
  { id: 'quarters', name: 'Arlequín / Cuartos' },
  { id: 'checkerboard', name: 'Ajerezado / Cuadros' },
  { id: 'cross', name: 'Cruz centrada' },
  { id: 'chevrons', name: 'Chevrón V' },
  { id: 'pinstripes', name: 'Rayas finas' },
  { id: 'diagonal_checks', name: 'Rayas diagonales' }
] as const;

export const KIT_PATTERNS: readonly KitPatternId[] = KIT_PATTERN_CATALOG.map((p) => p.id);

/**
 * Curated 28-color discrete palette for kits & solid ball styling.
 * Eliminates freeform color-picker clutter while keeping full football variety.
 */
export const KIT_COLOR_PALETTE: readonly KitColorOption[] = [
  { hex: '#ffffff', name: 'Blanco Puro' },
  { hex: '#d1d5db', name: 'Gris Plata' },
  { hex: '#4b5563', name: 'Gris Carbón' },
  { hex: '#111827', name: 'Negro Ónix' },
  { hex: '#000000', name: 'Negro Absoluto' },
  { hex: '#f5deb3', name: 'Crema Retro' },
  { hex: '#d4af37', name: 'Dorado Campeón' },

  { hex: '#e74c3c', name: 'Rojo Legacy' },
  { hex: '#dc2626', name: 'Rojo Pasión' },
  { hex: '#991b1b', name: 'Granate / Vino' },
  { hex: '#ec4899', name: 'Rosa Neón' },
  { hex: '#f97316', name: 'Naranja Holanda' },
  { hex: '#fbbf24', name: 'Ámbar / Oro' },
  { hex: '#f1c40f', name: 'Amarillo Brasil' },

  { hex: '#a3e635', name: 'Verde Lima' },
  { hex: '#22c55e', name: 'Verde Césped' },
  { hex: '#15803d', name: 'Verde Bosque' },
  { hex: '#065f46', name: 'Verde Esmeralda' },
  { hex: '#14b8a6', name: 'Turquesa' },
  { hex: '#00f2fe', name: 'Cian Neón' },
  { hex: '#38bdf8', name: 'Celeste Argentina' },

  { hex: '#3498db', name: 'Azul Legacy' },
  { hex: '#2563eb', name: 'Azul Francia' },
  { hex: '#1e3a8a', name: 'Azul Marino' },
  { hex: '#6366f1', name: 'Índigo Eléctrico' },
  { hex: '#7c3aed', name: 'Violeta Real' },
  { hex: '#a855f7', name: 'Púrpura Imperial' },
  { hex: '#78350f', name: 'Bronce / Terracota' }
] as const;

const KNOWN_PATTERNS = new Set<KitPatternId>(KIT_PATTERNS);

export function normalizeKitPattern(pattern?: string | null): KitPatternId {
  if (pattern && KNOWN_PATTERNS.has(pattern as KitPatternId)) {
    return pattern as KitPatternId;
  }
  return 'solid';
}

export function resolveKitStyle(
  kit?: KitPatternInput | null,
  fallbackPrimary: string = '#e74c3c'
): ResolvedKitStyle {
  const primaryColor = kit?.primaryColor || fallbackPrimary;
  const secondaryColor = kit?.secondaryColor || '#ffffff';
  const tertiaryColor = kit?.tertiaryColor || '#ffffff';
  const pattern = normalizeKitPattern(kit?.pattern);

  let hasOutline = false;
  if (kit?.hasOutline !== undefined) {
    hasOutline = Boolean(kit.hasOutline);
  } else if (kit?.outline !== undefined) {
    hasOutline = Boolean(kit.outline);
  } else if (kit?.outlineColor !== undefined) {
    hasOutline =
      kit.outlineColor !== 'none' && kit.outlineColor !== 'transparent' && kit.outlineColor !== '';
  }

  return {
    primaryColor,
    secondaryColor,
    tertiaryColor,
    pattern,
    hasOutline
  };
}

export interface AccessibleBadgeTextResolution {
  color: string;
  useBackingPill: boolean;
  backingBackground: string | null;
  contrastRatio: number;
}

const DARK_BADGE_TEXT = '#050811';
const LIGHT_BADGE_TEXT = '#ffffff';
const BACKING_PILL_BG = '#0b111c';
const WCAG_AA_NORMAL_TEXT_RATIO = 4.5;

/**
 * Deterministically selects an accessible WCAG 2.2 AA (>= 4.5:1) label color for a kit badge.
 * Evaluates primaryColor and secondaryColor:
 * - Solid kits select #050811 or #ffffff when >= 4.5:1 is achieved.
 * - Patterned kits (with distinct primary/secondary colors) or unparseable/mid-tone colors
 *   enable a solid dark backing pill (#0b111c with #ffffff text) to avoid WCAG Failure F83
 *   and guarantee >= 4.5:1 contrast.
 */
export function resolveAccessibleBadgeTextColor(
  kit?: KitPatternInput | null,
  fallbackPrimary: string = '#e74c3c'
): AccessibleBadgeTextResolution {
  const { primaryColor, secondaryColor, pattern } = resolveKitStyle(kit, fallbackPrimary);
  const backingContrast = getContrastRatio(LIGHT_BADGE_TEXT, BACKING_PILL_BG);

  const primaryNorm = primaryColor.trim().toLowerCase();
  const secondaryNorm = secondaryColor.trim().toLowerCase();
  const isPatternedMultiColor = pattern !== 'solid' && primaryNorm !== secondaryNorm;

  if (isPatternedMultiColor || getRelativeLuminance(primaryColor) === null) {
    return {
      color: LIGHT_BADGE_TEXT,
      useBackingPill: true,
      backingBackground: BACKING_PILL_BG,
      contrastRatio: backingContrast
    };
  }

  const darkContrast = getContrastRatio(DARK_BADGE_TEXT, primaryColor);
  const lightContrast = getContrastRatio(LIGHT_BADGE_TEXT, primaryColor);

  if (darkContrast >= lightContrast && darkContrast >= WCAG_AA_NORMAL_TEXT_RATIO) {
    return {
      color: DARK_BADGE_TEXT,
      useBackingPill: false,
      backingBackground: null,
      contrastRatio: darkContrast
    };
  }

  if (lightContrast >= WCAG_AA_NORMAL_TEXT_RATIO) {
    return {
      color: LIGHT_BADGE_TEXT,
      useBackingPill: false,
      backingBackground: null,
      contrastRatio: lightContrast
    };
  }

  return {
    color: LIGHT_BADGE_TEXT,
    useBackingPill: true,
    backingBackground: BACKING_PILL_BG,
    contrastRatio: backingContrast
  };
}

/**
 * Returns a crisp CSS background value with hard color stops (no soft faded linear blending).
 */
export function getKitPatternCss(
  kit?: KitPatternInput | null,
  fallbackPrimary: string = '#e74c3c'
): string {
  const { primaryColor: c1, secondaryColor: c2, pattern } = resolveKitStyle(kit, fallbackPrimary);

  switch (pattern) {
    case 'vertical':
      return `linear-gradient(90deg, ${c1} 0%, ${c1} 25%, ${c2} 25%, ${c2} 50%, ${c1} 50%, ${c1} 75%, ${c2} 75%, ${c2} 100%)`;
    case 'horizontal_stripes':
      return `linear-gradient(180deg, ${c1} 0%, ${c1} 25%, ${c2} 25%, ${c2} 50%, ${c1} 50%, ${c1} 75%, ${c2} 75%, ${c2} 100%)`;
    case 'hoop':
      return `linear-gradient(180deg, ${c1} 0%, ${c1} 30%, ${c2} 30%, ${c2} 70%, ${c1} 70%, ${c1} 100%)`;
    case 'vertical_stripe':
      return `linear-gradient(90deg, ${c1} 0%, ${c1} 32%, ${c2} 32%, ${c2} 68%, ${c1} 68%, ${c1} 100%)`;
    case 'halves':
      return `linear-gradient(90deg, ${c1} 0%, ${c1} 50%, ${c2} 50%, ${c2} 100%)`;
    case 'halves_horizontal':
      return `linear-gradient(180deg, ${c1} 0%, ${c1} 50%, ${c2} 50%, ${c2} 100%)`;
    case 'diagonal':
      return `linear-gradient(135deg, ${c1} 0%, ${c1} 50%, ${c2} 50%, ${c2} 100%)`;
    case 'diagonal_right':
      return `linear-gradient(135deg, ${c1} 0%, ${c1} 36%, ${c2} 36%, ${c2} 64%, ${c1} 64%, ${c1} 100%)`;
    case 'diagonal_left':
      return `linear-gradient(45deg, ${c1} 0%, ${c1} 36%, ${c2} 36%, ${c2} 64%, ${c1} 64%, ${c1} 100%)`;
    case 'quarters':
      return `conic-gradient(${c2} 0deg 90deg, ${c1} 90deg 180deg, ${c2} 180deg 270deg, ${c1} 270deg 360deg)`;
    case 'checkerboard':
      return `repeating-conic-gradient(${c1} 0deg 90deg, ${c2} 90deg 180deg) 0 0 / 50% 50%`;
    case 'cross':
      return `linear-gradient(90deg, transparent 0%, transparent 36%, ${c2} 36%, ${c2} 64%, transparent 64%, transparent 100%), linear-gradient(180deg, ${c1} 0%, ${c1} 36%, ${c2} 36%, ${c2} 64%, ${c1} 64%, ${c1} 100%)`;
    case 'chevrons':
      return `linear-gradient(32deg, transparent 38%, ${c2} 38%, ${c2} 58%, transparent 58%) 0 0 / 50% 100% no-repeat, linear-gradient(-32deg, transparent 38%, ${c2} 38%, ${c2} 58%, transparent 58%) 100% 0 / 50% 100% no-repeat, ${c1}`;
    case 'pinstripes':
      return `linear-gradient(90deg, ${c1} 0%, ${c1} 14%, ${c2} 14%, ${c2} 20%, ${c1} 20%, ${c1} 36%, ${c2} 36%, ${c2} 42%, ${c1} 42%, ${c1} 58%, ${c2} 58%, ${c2} 64%, ${c1} 64%, ${c1} 80%, ${c2} 80%, ${c2} 86%, ${c1} 86%, ${c1} 100%)`;
    case 'diagonal_checks':
      return `repeating-linear-gradient(45deg, ${c1} 0px, ${c1} 7px, ${c2} 7px, ${c2} 14px)`;
    case 'solid':
    default:
      return c1;
  }
}

function buildPatternSvgShapes(c1: string, c2: string, pattern: KitPatternId): string {
  switch (pattern) {
    case 'vertical':
      return `<rect x="0" y="0" width="64" height="36" fill="${c1}"/><rect x="16" y="0" width="16" height="36" fill="${c2}"/><rect x="48" y="0" width="16" height="36" fill="${c2}"/>`;
    case 'horizontal_stripes':
      return `<rect x="0" y="0" width="64" height="36" fill="${c1}"/><rect x="0" y="9" width="64" height="9" fill="${c2}"/><rect x="0" y="27" width="64" height="9" fill="${c2}"/>`;
    case 'hoop':
      return `<rect x="0" y="0" width="64" height="36" fill="${c1}"/><rect x="0" y="11" width="64" height="14" fill="${c2}"/>`;
    case 'vertical_stripe':
      return `<rect x="0" y="0" width="64" height="36" fill="${c1}"/><rect x="21" y="0" width="22" height="36" fill="${c2}"/>`;
    case 'halves':
      return `<rect x="0" y="0" width="32" height="36" fill="${c1}"/><rect x="32" y="0" width="32" height="36" fill="${c2}"/>`;
    case 'halves_horizontal':
      return `<rect x="0" y="0" width="64" height="18" fill="${c1}"/><rect x="0" y="18" width="64" height="18" fill="${c2}"/>`;
    case 'diagonal':
      return `<rect x="0" y="0" width="64" height="36" fill="${c1}"/><polygon points="0,36 64,0 64,36" fill="${c2}"/>`;
    case 'diagonal_right':
      return `<rect x="0" y="0" width="64" height="36" fill="${c1}"/><polygon points="0,36 22,36 64,0 42,0" fill="${c2}"/>`;
    case 'diagonal_left':
      return `<rect x="0" y="0" width="64" height="36" fill="${c1}"/><polygon points="0,0 22,0 64,36 42,36" fill="${c2}"/>`;
    case 'quarters':
      return `<rect x="0" y="0" width="64" height="36" fill="${c1}"/><rect x="32" y="0" width="32" height="18" fill="${c2}"/><rect x="0" y="18" width="32" height="18" fill="${c2}"/>`;
    case 'checkerboard':
      return [
        `<rect x="0" y="0" width="64" height="36" fill="${c1}"/>`,
        `<rect x="16" y="0" width="16" height="18" fill="${c2}"/>`,
        `<rect x="48" y="0" width="16" height="18" fill="${c2}"/>`,
        `<rect x="0" y="18" width="16" height="18" fill="${c2}"/>`,
        `<rect x="32" y="18" width="16" height="18" fill="${c2}"/>`
      ].join('');
    case 'cross':
      return `<rect x="0" y="0" width="64" height="36" fill="${c1}"/><rect x="23" y="0" width="18" height="36" fill="${c2}"/><rect x="0" y="12" width="64" height="12" fill="${c2}"/>`;
    case 'chevrons':
      return `<rect x="0" y="0" width="64" height="36" fill="${c1}"/><polygon points="0,8 32,25 64,8 64,17 32,34 0,17" fill="${c2}"/>`;
    case 'pinstripes':
      return [
        `<rect x="0" y="0" width="64" height="36" fill="${c1}"/>`,
        `<rect x="9" y="0" width="4" height="36" fill="${c2}"/>`,
        `<rect x="23" y="0" width="4" height="36" fill="${c2}"/>`,
        `<rect x="37" y="0" width="4" height="36" fill="${c2}"/>`,
        `<rect x="51" y="0" width="4" height="36" fill="${c2}"/>`
      ].join('');
    case 'diagonal_checks':
      return [
        `<rect x="0" y="0" width="64" height="36" fill="${c1}"/>`,
        `<polygon points="-16,36 0,36 36,0 20,0" fill="${c2}"/>`,
        `<polygon points="16,36 32,36 68,0 52,0" fill="${c2}"/>`,
        `<polygon points="48,36 64,36 100,0 84,0" fill="${c2}"/>`
      ].join('');
    case 'solid':
    default:
      return `<rect x="0" y="0" width="64" height="36" fill="${c1}"/>`;
  }
}

/**
 * Generates an inline SVG data URI rendering the crisp team kit pattern.
 */
export function getKitPatternSvgDataUri(
  kit?: KitPatternInput | null,
  fallbackPrimary: string = '#e74c3c'
): string {
  const { primaryColor, secondaryColor, pattern } = resolveKitStyle(kit, fallbackPrimary);
  const shapes = buildPatternSvgShapes(primaryColor, secondaryColor, pattern);
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 36" preserveAspectRatio="none">${shapes}</svg>`;
  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
}

function traceRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
): void {
  ctx.beginPath();
  if (r > 0 && typeof ctx.roundRect === 'function') {
    ctx.roundRect(x, y, w, h, r);
  } else {
    ctx.rect(x, y, w, h);
  }
}

/**
 * Draws the secondary pattern geometry inside an already-clipped box `(x, y, w, h)`
 * filled with primaryColor. Shared between rounded badges and circular player discs.
 */
export function drawKitPatternShapes(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  pattern: KitPatternId,
  secondaryColor: string
): void {
  ctx.fillStyle = secondaryColor;
  switch (pattern) {
    case 'vertical': {
      const colW = w * 0.25;
      ctx.fillRect?.(x + colW, y, colW, h);
      ctx.fillRect?.(x + colW * 3, y, colW, h);
      break;
    }
    case 'horizontal_stripes': {
      const rowH = h * 0.25;
      ctx.fillRect?.(x, y + rowH, w, rowH);
      ctx.fillRect?.(x, y + rowH * 3, w, rowH);
      break;
    }
    case 'hoop': {
      ctx.fillRect?.(x, y + h * 0.3, w, h * 0.4);
      break;
    }
    case 'vertical_stripe': {
      ctx.fillRect?.(x + w * 0.32, y, w * 0.36, h);
      break;
    }
    case 'halves': {
      ctx.fillRect?.(x + w * 0.5, y, w * 0.5, h);
      break;
    }
    case 'halves_horizontal': {
      ctx.fillRect?.(x, y + h * 0.5, w, h * 0.5);
      break;
    }
    case 'diagonal': {
      ctx.beginPath?.();
      ctx.moveTo?.(x, y + h);
      ctx.lineTo?.(x + w, y);
      ctx.lineTo?.(x + w, y + h);
      ctx.closePath?.();
      ctx.fill?.();
      break;
    }
    case 'diagonal_right': {
      ctx.beginPath?.();
      ctx.moveTo?.(x, y + h);
      ctx.lineTo?.(x + w * 0.34, y + h);
      ctx.lineTo?.(x + w, y);
      ctx.lineTo?.(x + w * 0.66, y);
      ctx.closePath?.();
      ctx.fill?.();
      break;
    }
    case 'diagonal_left': {
      ctx.beginPath?.();
      ctx.moveTo?.(x, y);
      ctx.lineTo?.(x + w * 0.34, y);
      ctx.lineTo?.(x + w, y + h);
      ctx.lineTo?.(x + w * 0.66, y + h);
      ctx.closePath?.();
      ctx.fill?.();
      break;
    }
    case 'quarters': {
      ctx.fillRect?.(x + w * 0.5, y, w * 0.5, h * 0.5);
      ctx.fillRect?.(x, y + h * 0.5, w * 0.5, h * 0.5);
      break;
    }
    case 'checkerboard': {
      const cols = 4;
      const rows = w > h * 1.35 ? 2 : 4;
      const cw = w / cols;
      const ch = h / rows;
      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
          if ((r + c) % 2 === 1) {
            ctx.fillRect?.(x + c * cw, y + r * ch, cw, ch);
          }
        }
      }
      break;
    }
    case 'cross': {
      ctx.fillRect?.(x + w * 0.36, y, w * 0.28, h);
      ctx.fillRect?.(x, y + h * 0.34, w, h * 0.32);
      break;
    }
    case 'chevrons': {
      ctx.beginPath?.();
      ctx.moveTo?.(x, y + h * 0.22);
      ctx.lineTo?.(x + w * 0.5, y + h * 0.64);
      ctx.lineTo?.(x + w, y + h * 0.22);
      ctx.lineTo?.(x + w, y + h * 0.46);
      ctx.lineTo?.(x + w * 0.5, y + h * 0.88);
      ctx.lineTo?.(x, y + h * 0.46);
      ctx.closePath?.();
      ctx.fill?.();
      break;
    }
    case 'pinstripes': {
      const stripeW = Math.max(1.5, w * 0.065);
      for (const ratio of [0.14, 0.36, 0.58, 0.8]) {
        ctx.fillRect?.(x + w * ratio, y, stripeW, h);
      }
      break;
    }
    case 'diagonal_checks': {
      const step = Math.max(6, Math.min(w, h) * 0.28);
      for (let ox = -h; ox < w + h; ox += step * 2) {
        ctx.beginPath?.();
        ctx.moveTo?.(x + ox, y + h);
        ctx.lineTo?.(x + ox + step, y + h);
        ctx.lineTo?.(x + ox + h + step, y);
        ctx.lineTo?.(x + ox + h, y);
        ctx.closePath?.();
        ctx.fill?.();
      }
      break;
    }
    case 'solid':
    default:
      break;
  }
}

/**
 * Draws the crisp jersey pattern inside a Canvas 2D rectangle (with optional corner radius and black outline).
 */
export function drawKitPatternCanvas(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  kit?: KitPatternInput | null,
  radius: number = 0,
  fallbackPrimary: string = '#e74c3c'
): void {
  const {
    primaryColor: c1,
    secondaryColor: c2,
    pattern,
    hasOutline
  } = resolveKitStyle(kit, fallbackPrimary);

  ctx.save();
  traceRoundedRect(ctx, x, y, w, h, radius);
  if (typeof ctx.clip === 'function') {
    ctx.clip();
  }

  ctx.fillStyle = c1;
  ctx.fillRect(x, y, w, h);
  drawKitPatternShapes(ctx, x, y, w, h, pattern, c2);
  ctx.restore();

  if (hasOutline) {
    ctx.save();
    traceRoundedRect(ctx, x, y, w, h, radius);
    ctx.strokeStyle = '#000000';
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.restore();
  }
}

/**
 * Convenience Canvas 2D helper drawing both the crisp kit pattern and the acronym/label
 * with tertiaryColor + optional black text outline.
 */
export function drawKitBadgeCanvas(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  kit: KitPatternInput | null | undefined,
  label: string,
  radius: number = 6,
  fallbackPrimary: string = '#e74c3c'
): void {
  const { tertiaryColor, hasOutline } = resolveKitStyle(kit, fallbackPrimary);
  drawKitPatternCanvas(ctx, x, y, w, h, kit, radius, fallbackPrimary);

  const cleanLabel = (label || '').trim();
  if (!cleanLabel || typeof ctx.fillText !== 'function') return;

  ctx.save();
  ctx.font = `900 ${Math.max(10, Math.round(h * 0.42))}px "Space Grotesk", system-ui, sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const tx = x + w / 2;
  const ty = y + h / 2;
  if (hasOutline && typeof ctx.strokeText === 'function') {
    ctx.strokeStyle = '#000000';
    ctx.lineWidth = 3;
    ctx.lineJoin = 'round';
    ctx.strokeText(cleanLabel, tx, ty);
  }
  ctx.fillStyle = tertiaryColor;
  ctx.fillText(cleanLabel, tx, ty);
  ctx.restore();
}
