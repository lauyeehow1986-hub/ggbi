import type { GGPaletteName } from "./types.js";

type RGB = readonly [number, number, number];

export const PALETTE_NAMES: readonly GGPaletteName[] = [
  "viridis",
  "cividis",
  "inferno",
  "plasma",
  "okabe_ito",
  "rdbu",
  "npg",
  "lancet",
  "nejm",
  "jama",
  "jco",
  "powerbi_theme"
];

/**
 * Default Power BI report theme colors used as offline fallback when
 * `palette === "powerbi_theme"` and the host does not supply custom colors.
 */
export const POWERBI_DEFAULT_THEME_COLORS: readonly string[] = [
  "#118DFF",
  "#12239E",
  "#E66C37",
  "#6B007B",
  "#E044A7",
  "#744EC2",
  "#D9B300",
  "#D64550",
  "#197278",
  "#1AAB40",
  "#15C6F4",
  "#4092FF"
];

/**
 * Exact 8-color Okabe-Ito colorblind-safe qualitative palette (Okabe & Ito 2008 / Wong 2011).
 */
export const OKABE_ITO_COLORS: readonly string[] = [
  "#e69f00",
  "#56b4e9",
  "#009e73",
  "#f0e442",
  "#0072b2",
  "#d55e00",
  "#cc79a7",
  "#000000"
];

/**
 * Offline ggsci scientific journal palettes (exact hex tables).
 */
export const NPG_COLORS: readonly string[] = [
  "#E64B35", "#4DBBD5", "#00A087", "#3C5488", "#F39B7F",
  "#8491B4", "#91D1C2", "#DC0000", "#7E6148", "#B09C85"
];

export const LANCET_COLORS: readonly string[] = [
  "#00468B", "#ED0000", "#42B540", "#0099B4", "#925E9F",
  "#FDAF91", "#AD002A", "#ADB6B6", "#1B1919"
];

export const NEJM_COLORS: readonly string[] = [
  "#BC3C29", "#0072B5", "#E18727", "#20854E", "#7876B1",
  "#6F99AD", "#FFDC91", "#EE4C97"
];

export const JAMA_COLORS: readonly string[] = [
  "#374E55", "#DF8F44", "#00A1D5", "#B24745", "#79AF97",
  "#6A6599", "#80796B"
];

export const JCO_COLORS: readonly string[] = [
  "#0073C2", "#EFC000", "#868686", "#CD534C", "#7AA6DC",
  "#003C67", "#8F7700", "#3B3B3B", "#A73030", "#4A6990"
];

function normalizeHex(hex: string | null | undefined): string | null {
  if (typeof hex !== "string") {
    return null;
  }
  const trimmed = hex.trim();
  const m3 = /^#([0-9a-fA-F]{3})$/.exec(trimmed);
  if (m3) {
    const raw = m3[1];
    return `#${raw[0]}${raw[0]}${raw[1]}${raw[1]}${raw[2]}${raw[2]}`.toLowerCase();
  }
  const m6 = /^#([0-9a-fA-F]{6})$/.exec(trimmed);
  if (m6) {
    return `#${m6[1].toLowerCase()}`;
  }
  return null;
}

function hexToRgb(hex: string): RGB {
  const clean = hex.startsWith("#") ? hex.slice(1) : hex;
  return [
    parseInt(clean.slice(0, 2), 16),
    parseInt(clean.slice(2, 4), 16),
    parseInt(clean.slice(4, 6), 16)
  ];
}

let activeReportThemeColors: readonly string[] | null = null;
let activeSeriesColors: readonly (string | null)[] | null = null;

/**
 * Synchronously bind Power BI report theme colors and per-series Data Color overrides
 * for the duration of a single `renderChart()` call. Always pair with
 * `clearActivePaletteContext()` inside a `finally` block.
 */
export function setActivePaletteContext(
  reportThemeColors?: readonly string[] | null,
  seriesColors?: readonly (string | null)[] | null
): void {
  const validTheme = Array.isArray(reportThemeColors)
    ? reportThemeColors.map((c) => normalizeHex(c)).filter((c): c is string => c !== null)
    : [];
  activeReportThemeColors = validTheme.length >= 2 ? validTheme : null;

  if (Array.isArray(seriesColors)) {
    const normalized = seriesColors.map((c) => normalizeHex(c));
    activeSeriesColors = normalized.some((c) => c !== null) ? normalized : null;
  } else {
    activeSeriesColors = null;
  }
}

export function clearActivePaletteContext(): void {
  activeReportThemeColors = null;
  activeSeriesColors = null;
}

function getEffectivePowerBiTheme(): readonly string[] {
  return activeReportThemeColors && activeReportThemeColors.length > 0
    ? activeReportThemeColors
    : POWERBI_DEFAULT_THEME_COLORS;
}

const DISCRETE_SWATCHES: Readonly<Partial<Record<GGPaletteName, readonly string[]>>> = {
  okabe_ito: OKABE_ITO_COLORS,
  npg: NPG_COLORS,
  lancet: LANCET_COLORS,
  nejm: NEJM_COLORS,
  jama: JAMA_COLORS,
  jco: JCO_COLORS
};

const VIRIDIS_STOPS: readonly RGB[] = [
  [68, 1, 84],
  [72, 36, 117],
  [65, 68, 135],
  [53, 95, 141],
  [42, 120, 142],
  [33, 145, 140],
  [34, 168, 132],
  [68, 191, 112],
  [122, 209, 81],
  [189, 223, 38],
  [253, 231, 37]
];

const CIVIDIS_STOPS: readonly RGB[] = [
  [0, 32, 77],
  [0, 50, 110],
  [42, 64, 108],
  [72, 82, 107],
  [97, 101, 111],
  [124, 123, 120],
  [151, 145, 121],
  [179, 167, 114],
  [208, 190, 99],
  [235, 212, 77],
  [255, 234, 70]
];

const INFERNO_STOPS: readonly RGB[] = [
  [0, 0, 4],
  [22, 11, 57],
  [66, 10, 104],
  [106, 23, 110],
  [147, 38, 103],
  [188, 55, 84],
  [221, 81, 58],
  [243, 118, 27],
  [252, 165, 10],
  [246, 215, 70],
  [252, 255, 164]
];

const PLASMA_STOPS: readonly RGB[] = [
  [13, 8, 135],
  [65, 4, 157],
  [106, 0, 168],
  [143, 13, 164],
  [177, 42, 144],
  [204, 71, 120],
  [225, 100, 98],
  [242, 132, 75],
  [252, 166, 54],
  [252, 206, 37],
  [240, 249, 33]
];

// ColorBrewer 11-class diverging RdBu palette (red -> neutral -> blue)
const RDBU_STOPS: readonly RGB[] = [
  [103, 0, 31],
  [178, 24, 43],
  [214, 96, 77],
  [244, 165, 130],
  [253, 219, 199],
  [247, 247, 247],
  [209, 229, 240],
  [146, 197, 222],
  [67, 147, 195],
  [33, 102, 172],
  [5, 48, 97]
];

const OKABE_ITO_STOPS: readonly RGB[] = [
  [230, 159, 0],
  [86, 180, 233],
  [0, 158, 115],
  [240, 228, 66],
  [0, 114, 178],
  [213, 94, 0],
  [204, 121, 167],
  [0, 0, 0]
];

const PALETTE_LUTS: Readonly<Record<GGPaletteName, readonly RGB[]>> = {
  viridis: VIRIDIS_STOPS,
  cividis: CIVIDIS_STOPS,
  inferno: INFERNO_STOPS,
  plasma: PLASMA_STOPS,
  rdbu: RDBU_STOPS,
  okabe_ito: OKABE_ITO_STOPS,
  npg: NPG_COLORS.map(hexToRgb),
  lancet: LANCET_COLORS.map(hexToRgb),
  nejm: NEJM_COLORS.map(hexToRgb),
  jama: JAMA_COLORS.map(hexToRgb),
  jco: JCO_COLORS.map(hexToRgb),
  powerbi_theme: POWERBI_DEFAULT_THEME_COLORS.map(hexToRgb)
};

const DEFAULT_DISCRETE_SAMPLES = 8;

function clampByte(v: number): number {
  if (!Number.isFinite(v)) {
    return 0;
  }
  if (v <= 0) {
    return 0;
  }
  if (v >= 255) {
    return 255;
  }
  return Math.round(v);
}

function byteToHex(v: number): string {
  return clampByte(v).toString(16).padStart(2, "0");
}

function rgbToHex(r: number, g: number, b: number): string {
  return `#${byteToHex(r)}${byteToHex(g)}${byteToHex(b)}`;
}

function clampUnit(t: number): number {
  if (Number.isNaN(t)) {
    return 0.5;
  }
  if (t <= 0) {
    return 0;
  }
  if (t >= 1) {
    return 1;
  }
  return t;
}

function wrapIndex(index: number, length: number): number {
  if (length <= 0) {
    return 0;
  }
  const safe = Number.isFinite(index) ? Math.trunc(index) : 0;
  return ((safe % length) + length) % length;
}

function interpolateStops(stops: readonly RGB[], t: number): string {
  const clamped = clampUnit(t);
  const lastIdx = stops.length - 1;
  if (lastIdx <= 0) {
    const only = stops[0] ?? ([128, 128, 128] as const);
    return rgbToHex(only[0], only[1], only[2]);
  }
  const scaled = clamped * lastIdx;
  const lo = Math.floor(scaled);
  const hi = Math.min(lastIdx, lo + 1);
  const frac = scaled - lo;
  const c0 = stops[lo];
  const c1 = stops[hi];
  const r = c0[0] + (c1[0] - c0[0]) * frac;
  const g = c0[1] + (c1[1] - c0[1]) * frac;
  const b = c0[2] + (c1[2] - c0[2]) * frac;
  return rgbToHex(r, g, b);
}

/**
 * Sample a continuous color from an offline perceptual/diverging LUT.
 * Clamps `t` to `[0, 1]`; `NaN` maps cleanly to midpoint (`0.5`).
 */
export function getContinuousColor(palette: GGPaletteName, t: number): string {
  const stops =
    palette === "powerbi_theme"
      ? getEffectivePowerBiTheme().map(hexToRgb)
      : (PALETTE_LUTS[palette] ?? VIRIDIS_STOPS);
  return interpolateStops(stops, t);
}

/**
 * Sample a discrete category color.
 * Honors explicit per-series Data Color overrides (slots 0..7) when active.
 * For `powerbi_theme`, uses active report theme colors (falling back to Power BI default theme).
 * For `okabe_ito` and ggsci palettes, wraps across exact swatch tables.
 * For continuous palettes, distributes `total` (default 8) evenly across `[0, 1]`
 * and wraps `index` cleanly modulo `total`.
 */
export function getDiscreteColor(
  palette: GGPaletteName,
  index: number,
  total?: number
): string {
  const safeIndex = Number.isFinite(index) ? Math.trunc(index) : 0;
  if (activeSeriesColors && safeIndex >= 0 && safeIndex < activeSeriesColors.length) {
    const override = activeSeriesColors[safeIndex];
    if (override) {
      return override;
    }
  }
  if (palette === "powerbi_theme") {
    const themeSwatches = getEffectivePowerBiTheme();
    return themeSwatches[wrapIndex(safeIndex, themeSwatches.length)];
  }
  const swatches = DISCRETE_SWATCHES[palette];
  if (swatches && swatches.length > 0) {
    return swatches[wrapIndex(safeIndex, swatches.length)];
  }
  const safeTotal =
    total !== undefined && Number.isFinite(total) && Math.trunc(total) >= 1
      ? Math.trunc(total)
      : DEFAULT_DISCRETE_SAMPLES;
  if (safeTotal === 1) {
    return getContinuousColor(palette, 0.5);
  }
  const wrapped = wrapIndex(safeIndex, safeTotal);
  return getContinuousColor(palette, wrapped / (safeTotal - 1));
}

/**
 * Map a list of category labels to deterministic hex colors.
 * Preserves first-seen order for unique categories and uses prototype-safe assignment.
 */
export function resolveCategoryColors(
  palette: GGPaletteName,
  categories: readonly string[]
): Record<string, string> {
  const unique: string[] = [];
  const seen = new Set<string>();
  for (const cat of categories) {
    if (!seen.has(cat)) {
      seen.add(cat);
      unique.push(cat);
    }
  }
  const result: Record<string, string> = {};
  const total = unique.length;
  for (let i = 0; i < total; i++) {
    const key = unique[i];
    const color = getDiscreteColor(palette, i, total);
    Object.defineProperty(result, key, {
      value: color,
      enumerable: true,
      writable: true,
      configurable: true
    });
  }
  return result;
}
