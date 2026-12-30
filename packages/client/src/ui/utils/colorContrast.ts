/**
 * Pure WCAG 2.2 relative-luminance and contrast-ratio helpers.
 */

export function parseCssColorToRgb(color?: string | null): [number, number, number] | null {
  if (!color) return null;
  const trimmed = color.trim().toLowerCase();

  if (trimmed.startsWith('#')) {
    const hex = trimmed.slice(1);
    if (hex.length === 3) {
      const r = parseInt(hex[0]! + hex[0]!, 16);
      const g = parseInt(hex[1]! + hex[1]!, 16);
      const b = parseInt(hex[2]! + hex[2]!, 16);
      return !Number.isNaN(r) && !Number.isNaN(g) && !Number.isNaN(b) ? [r, g, b] : null;
    }
    if (hex.length === 6 || hex.length === 8) {
      const r = parseInt(hex.slice(0, 2), 16);
      const g = parseInt(hex.slice(2, 4), 16);
      const b = parseInt(hex.slice(4, 6), 16);
      return !Number.isNaN(r) && !Number.isNaN(g) && !Number.isNaN(b) ? [r, g, b] : null;
    }
    return null;
  }

  const rgbMatch = /^rgba?\(\s*(\d{1,3})\s*,\s*(\d{1,3})\s*,\s*(\d{1,3})/.exec(trimmed);
  if (rgbMatch) {
    return [
      Math.min(255, Math.max(0, Number(rgbMatch[1]))),
      Math.min(255, Math.max(0, Number(rgbMatch[2]))),
      Math.min(255, Math.max(0, Number(rgbMatch[3])))
    ];
  }

  return null;
}

function linearizeSrgbChannel(channel255: number): number {
  const s = channel255 / 255;
  return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
}

/**
 * Computes WCAG 2.2 relative luminance in [0, 1] for a CSS hex or rgb() color.
 */
export function getRelativeLuminance(color: string): number | null {
  const rgb = parseCssColorToRgb(color);
  if (!rgb) return null;
  const [r, g, b] = rgb;
  return (
    0.2126 * linearizeSrgbChannel(r) +
    0.7152 * linearizeSrgbChannel(g) +
    0.0722 * linearizeSrgbChannel(b)
  );
}

/**
 * Computes WCAG 2.2 contrast ratio in [1, 21] between two CSS colors.
 */
export function getContrastRatio(foreground: string, background: string): number {
  const l1 = getRelativeLuminance(foreground);
  const l2 = getRelativeLuminance(background);
  if (l1 === null || l2 === null) return 1;
  const lighter = Math.max(l1, l2);
  const darker = Math.min(l1, l2);
  return (lighter + 0.05) / (darker + 0.05);
}
