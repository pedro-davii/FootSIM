import { Team } from '../types/game';

export interface ClubTheme {
  bg: string;
  hdrBg: string;
  hdrText: string;
  railBg: string;
  railBorder: string;
  railText: string;
  panelBg: string;
  panelSub: string;
  panelBorder: string;
  panelRow: string;
  cardHdrBg: string;
  cardHdrText: string;
  heroShell: string;
  heroBar: string;
  heroPitch: string;
  heroPitchStripe: string;
  heroBorder: string;
  text: string;
  textMuted: string;
  textDim: string;
  accent: string;
  accentInk: string;
  accentSoft: string;
  accentBorder: string;
  ctaPrimary: string;
  ctaPrimaryInk: string;
  ctaSec: string;
  ctaSecInk: string;
  money: string;
  danger: string;
  warning: string;
  rowHighlightBg: string;
  rowHighlightText: string;
}

interface Rgb {
  r: number;
  g: number;
  b: number;
}

function parseHex(hex?: string): Rgb | null {
  if (!hex) return null;
  const clean = hex.trim().replace('#', '');
  if (clean.length === 3) {
    const r = parseInt(clean[0] + clean[0], 16);
    const g = parseInt(clean[1] + clean[1], 16);
    const b = parseInt(clean[2] + clean[2], 16);
    if (Number.isNaN(r) || Number.isNaN(g) || Number.isNaN(b)) return null;
    return { r, g, b };
  }
  if (clean.length === 6) {
    const r = parseInt(clean.slice(0, 2), 16);
    const g = parseInt(clean.slice(2, 4), 16);
    const b = parseInt(clean.slice(4, 6), 16);
    if (Number.isNaN(r) || Number.isNaN(g) || Number.isNaN(b)) return null;
    return { r, g, b };
  }
  return null;
}

function toHex({ r, g, b }: Rgb): string {
  const clamp = (n: number) => Math.max(0, Math.min(255, Math.round(n)));
  return (
    '#' +
    [clamp(r), clamp(g), clamp(b)]
      .map((v) => v.toString(16).padStart(2, '0'))
      .join('')
      .toUpperCase()
  );
}

function relativeLuminance({ r, g, b }: Rgb): number {
  const toLinear = (c: number) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  };
  return 0.2126 * toLinear(r) + 0.7152 * toLinear(g) + 0.0722 * toLinear(b);
}

function saturation({ r, g, b }: Rgb): number {
  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  if (max === 0) return 0;
  return (max - min) / max;
}

function mixRgb(a: Rgb, b: Rgb, t: number): Rgb {
  return {
    r: a.r + (b.r - a.r) * t,
    g: a.g + (b.g - a.g) * t,
    b: a.b + (b.b - a.b) * t,
  };
}

function rgba(rgb: Rgb, alpha: number): string {
  return `rgba(${Math.round(rgb.r)}, ${Math.round(rgb.g)}, ${Math.round(rgb.b)}, ${alpha})`;
}

/**
 * Ensures any chromatic club color stays vibrant and readable against the #151821 graphite canvas.
 * Pure black/white/gray clubs (e.g., Corinthians, Botafogo, Atlético-MG) automatically fall back to
 * a chromatic secondary/accent color if available, or crisp platinum-silver (#E2E8F0) with dark ink.
 */
function resolveClubAccent(team: Team): { accentRgb: Rgb; accentHex: string; accentInk: string } {
  const candidates = [team.primaryColor, team.accentColor, team.secondaryColor];

  for (const raw of candidates) {
    const rgb = parseHex(raw);
    if (!rgb) continue;
    const sat = saturation(rgb);
    const lum = relativeLuminance(rgb);

    // Reject achromatic colors (black, dark charcoal, gray, pure white)
    if (sat < 0.24 || lum < 0.025 || lum > 0.88) continue;

    // Gently brighten very dark chromatic colors (e.g. Palmeiras #006437, Cruzeiro #003DA5)
    let tuned = rgb;
    if (lum < 0.14) {
      tuned = mixRgb(rgb, { r: 255, g: 255, b: 255 }, lum < 0.07 ? 0.24 : 0.14);
    }

    const tunedLum = relativeLuminance(tuned);
    return {
      accentRgb: tuned,
      accentHex: toHex(tuned),
      accentInk: tunedLum > 0.42 ? '#0E1017' : '#FFFFFF',
    };
  }

  // Fallback for pure black-and-white clubs (Corinthians, Botafogo, Atlético-MG, etc.)
  const platinum: Rgb = { r: 226, g: 232, b: 240 };
  return {
    accentRgb: platinum,
    accentHex: '#E2E8F0',
    accentInk: '#0E1017',
  };
}

export function createClubTheme(team: Team): ClubTheme {
  const { accentRgb, accentHex, accentInk } = resolveClubAccent(team);

  return {
    bg: '#151821',
    hdrBg: '#0E1017',
    hdrText: '#FFFFFF',
    railBg: '#10131B',
    railBorder: 'rgba(255, 255, 255, 0.08)',
    railText: '#9CA3AF',
    panelBg: '#1C202B',
    panelSub: '#171A24',
    panelBorder: '#2B3142',
    panelRow: 'rgba(255, 255, 255, 0.07)',
    cardHdrBg: '#11141C',
    cardHdrText: '#F8FAFC',
    heroShell: '#1C202B',
    heroBar: '#11141C',
    heroPitch: '#166B3F',
    heroPitchStripe: '#135D36',
    heroBorder: '#2B3142',
    text: '#F8FAFC',
    textMuted: '#9CA3AF',
    textDim: '#6B7280',
    accent: accentHex,
    accentInk,
    accentSoft: rgba(accentRgb, 0.16),
    accentBorder: rgba(accentRgb, 0.48),
    ctaPrimary: '#22C55E',
    ctaPrimaryInk: '#042211',
    ctaSec: accentHex,
    ctaSecInk: accentInk,
    money: '#4ADE80',
    danger: '#E63946',
    warning: '#F59E0B',
    rowHighlightBg: accentHex,
    rowHighlightText: accentInk,
  };
}
