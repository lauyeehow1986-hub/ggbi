import type { GGThemeName, HighContrastPalette } from "./types.js";

export interface GGThemeTokens {
  readonly name: GGThemeName;
  readonly isDark: boolean;
  readonly isHighContrast: boolean;
  readonly background: string;
  readonly panelBackground: string;
  readonly panelBorder: string;
  readonly panelBorderWidth: number;
  readonly gridMajor: string;
  readonly gridMajorWidth: number;
  readonly gridMinor: string;
  readonly gridMinorWidth: number;
  readonly showGridMinor: boolean;
  readonly axisLine: string;
  readonly axisLineWidth: number;
  readonly showAxisLines: boolean;
  readonly axisTick: string;
  readonly textPrimary: string;
  readonly textSecondary: string;
  readonly textMuted: string;
  readonly stripBackground: string;
  readonly stripBorder: string;
  readonly stripText: string;
  readonly tooltipBackground: string;
  readonly tooltipBorder: string;
  readonly tooltipText: string;
  readonly accent: string;
  readonly fontFamily: string;
  readonly fontSizeBase: number;
  readonly fontSizeTitle: number;
  readonly fontSizeSubtitle: number;
  readonly fontSizeAxisTitle: number;
  readonly fontSizeAxisTick: number;
  readonly fontSizeStrip: number;
  readonly fontSizeLabel: number;
}

const SYSTEM_SANS =
  '"Segoe UI", -apple-system, BlinkMacSystemFont, "Helvetica Neue", Arial, sans-serif';

export const THEMES: Readonly<Record<GGThemeName, GGThemeTokens>> = {
  minimal: {
    name: "minimal",
    isDark: false,
    isHighContrast: false,
    background: "#ffffff",
    panelBackground: "#ffffff",
    panelBorder: "transparent",
    panelBorderWidth: 0,
    gridMajor: "#e5e7eb",
    gridMajorWidth: 1,
    gridMinor: "#f3f4f6",
    gridMinorWidth: 0.75,
    showGridMinor: true,
    axisLine: "#d1d5db",
    axisLineWidth: 0,
    showAxisLines: false,
    axisTick: "#9ca3af",
    textPrimary: "#111827",
    textSecondary: "#374151",
    textMuted: "#6b7280",
    stripBackground: "#f3f4f6",
    stripBorder: "#e5e7eb",
    stripText: "#1f2937",
    tooltipBackground: "#111827",
    tooltipBorder: "#374151",
    tooltipText: "#f9fafb",
    accent: "#0072b2",
    fontFamily: SYSTEM_SANS,
    fontSizeBase: 12,
    fontSizeTitle: 15,
    fontSizeSubtitle: 12,
    fontSizeAxisTitle: 11,
    fontSizeAxisTick: 10,
    fontSizeStrip: 10.5,
    fontSizeLabel: 10
  },
  bw: {
    name: "bw",
    isDark: false,
    isHighContrast: false,
    background: "#ffffff",
    panelBackground: "#ffffff",
    panelBorder: "#333333",
    panelBorderWidth: 1,
    gridMajor: "#e0e0e0",
    gridMajorWidth: 0.85,
    gridMinor: "#f0f0f0",
    gridMinorWidth: 0.6,
    showGridMinor: true,
    axisLine: "#333333",
    axisLineWidth: 0.85,
    showAxisLines: true,
    axisTick: "#333333",
    textPrimary: "#111111",
    textSecondary: "#222222",
    textMuted: "#555555",
    stripBackground: "#d9d9d9",
    stripBorder: "#333333",
    stripText: "#111111",
    tooltipBackground: "#1f2937",
    tooltipBorder: "#111111",
    tooltipText: "#ffffff",
    accent: "#111111",
    fontFamily: SYSTEM_SANS,
    fontSizeBase: 12,
    fontSizeTitle: 15,
    fontSizeSubtitle: 12,
    fontSizeAxisTitle: 11,
    fontSizeAxisTick: 10,
    fontSizeStrip: 10.5,
    fontSizeLabel: 10
  },
  classic: {
    name: "classic",
    isDark: false,
    isHighContrast: false,
    background: "#ffffff",
    panelBackground: "#ffffff",
    panelBorder: "transparent",
    panelBorderWidth: 0,
    gridMajor: "transparent",
    gridMajorWidth: 0,
    gridMinor: "transparent",
    gridMinorWidth: 0,
    showGridMinor: false,
    axisLine: "#111111",
    axisLineWidth: 1,
    showAxisLines: true,
    axisTick: "#111111",
    textPrimary: "#111111",
    textSecondary: "#222222",
    textMuted: "#4b5563",
    stripBackground: "#ffffff",
    stripBorder: "#111111",
    stripText: "#111111",
    tooltipBackground: "#111111",
    tooltipBorder: "#111111",
    tooltipText: "#ffffff",
    accent: "#0072b2",
    fontFamily: SYSTEM_SANS,
    fontSizeBase: 12,
    fontSizeTitle: 15,
    fontSizeSubtitle: 12,
    fontSizeAxisTitle: 11.5,
    fontSizeAxisTick: 10,
    fontSizeStrip: 10.5,
    fontSizeLabel: 10
  },
  light: {
    name: "light",
    isDark: false,
    isHighContrast: false,
    background: "#ffffff",
    panelBackground: "#fafafa",
    panelBorder: "#b3b3b3",
    panelBorderWidth: 0.75,
    gridMajor: "#e5e5e5",
    gridMajorWidth: 0.75,
    gridMinor: "#f2f2f2",
    gridMinorWidth: 0.5,
    showGridMinor: true,
    axisLine: "#b3b3b3",
    axisLineWidth: 0.75,
    showAxisLines: true,
    axisTick: "#999999",
    textPrimary: "#1f2937",
    textSecondary: "#4b5563",
    textMuted: "#6b7280",
    stripBackground: "#e5e7eb",
    stripBorder: "#b3b3b3",
    stripText: "#1f2937",
    tooltipBackground: "#374151",
    tooltipBorder: "#1f2937",
    tooltipText: "#f9fafb",
    accent: "#2563eb",
    fontFamily: SYSTEM_SANS,
    fontSizeBase: 12,
    fontSizeTitle: 15,
    fontSizeSubtitle: 12,
    fontSizeAxisTitle: 11,
    fontSizeAxisTick: 10,
    fontSizeStrip: 10.5,
    fontSizeLabel: 10
  },
  dark: {
    name: "dark",
    isDark: true,
    isHighContrast: false,
    background: "#111827",
    panelBackground: "#1f2937",
    panelBorder: "#374151",
    panelBorderWidth: 1,
    gridMajor: "#374151",
    gridMajorWidth: 0.85,
    gridMinor: "#283344",
    gridMinorWidth: 0.5,
    showGridMinor: true,
    axisLine: "#9ca3af",
    axisLineWidth: 1,
    showAxisLines: true,
    axisTick: "#9ca3af",
    textPrimary: "#f9fafb",
    textSecondary: "#e5e7eb",
    textMuted: "#9ca3af",
    stripBackground: "#374151",
    stripBorder: "#4b5563",
    stripText: "#f3f4f6",
    tooltipBackground: "#030712",
    tooltipBorder: "#4b5563",
    tooltipText: "#f9fafb",
    accent: "#56b4e9",
    fontFamily: SYSTEM_SANS,
    fontSizeBase: 12,
    fontSizeTitle: 15,
    fontSizeSubtitle: 12,
    fontSizeAxisTitle: 11,
    fontSizeAxisTick: 10,
    fontSizeStrip: 10.5,
    fontSizeLabel: 10
  },
  pubr: {
    name: "pubr",
    isDark: false,
    isHighContrast: false,
    background: "#ffffff",
    panelBackground: "#ffffff",
    panelBorder: "transparent",
    panelBorderWidth: 0,
    gridMajor: "transparent",
    gridMajorWidth: 0,
    gridMinor: "transparent",
    gridMinorWidth: 0,
    showGridMinor: false,
    axisLine: "#000000",
    axisLineWidth: 1.25,
    showAxisLines: true,
    axisTick: "#000000",
    textPrimary: "#000000",
    textSecondary: "#1a1a1a",
    textMuted: "#4a4a4a",
    stripBackground: "#f0f0f0",
    stripBorder: "#000000",
    stripText: "#000000",
    tooltipBackground: "#000000",
    tooltipBorder: "#333333",
    tooltipText: "#ffffff",
    accent: "#0072b2",
    fontFamily: SYSTEM_SANS,
    fontSizeBase: 12,
    fontSizeTitle: 16,
    fontSizeSubtitle: 12.5,
    fontSizeAxisTitle: 12,
    fontSizeAxisTick: 10.5,
    fontSizeStrip: 11,
    fontSizeLabel: 10.5
  }
};

function parseHexIsDark(color: string, fallback: boolean): boolean {
  const match = /^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/.exec(color.trim());
  if (!match) {
    return fallback;
  }
  const raw = match[1];
  const full = raw.length === 3 ? raw[0] + raw[0] + raw[1] + raw[1] + raw[2] + raw[2] : raw;
  const r = parseInt(full.slice(0, 2), 16) / 255;
  const g = parseInt(full.slice(2, 4), 16) / 255;
  const b = parseInt(full.slice(4, 6), 16) / 255;
  const luminance = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  return luminance < 0.45;
}

/**
 * Resolve a named theme into immutable rendering tokens.
 * When `highContrast.isHighContrast === true`, every color token is overridden
 * with the supplied Power BI High Contrast palette.
 * `fontScale` scales all fontSize* tokens and is clamped to [0.75, 1.5].
 */
export function resolveTheme(
  name: GGThemeName,
  highContrast?: HighContrastPalette,
  fontScale = 1
): GGThemeTokens {
  const base = THEMES[name] ?? THEMES.minimal;
  const clampedScale = Number.isFinite(fontScale)
    ? Math.max(0.75, Math.min(1.5, fontScale))
    : 1;
  const scaleFont = (sz: number): number => Math.round(sz * clampedScale * 100) / 100;
  const scaledBase: GGThemeTokens =
    clampedScale === 1
      ? { ...base }
      : {
          ...base,
          fontSizeBase: scaleFont(base.fontSizeBase),
          fontSizeTitle: scaleFont(base.fontSizeTitle),
          fontSizeSubtitle: scaleFont(base.fontSizeSubtitle),
          fontSizeAxisTitle: scaleFont(base.fontSizeAxisTitle),
          fontSizeAxisTick: scaleFont(base.fontSizeAxisTick),
          fontSizeStrip: scaleFont(base.fontSizeStrip),
          fontSizeLabel: scaleFont(base.fontSizeLabel)
        };

  if (!highContrast?.isHighContrast) {
    return scaledBase;
  }

  const bg = highContrast.background;
  const fg = highContrast.foreground;
  const muted = highContrast.muted ?? highContrast.foregroundNeutralSecondary ?? fg;
  const grid = highContrast.grid ?? highContrast.foregroundNeutralLight ?? fg;
  const axis = highContrast.axis ?? fg;
  const accent = highContrast.hyperlink ?? highContrast.tableAccent ?? fg;

  return {
    ...scaledBase,
    isDark: parseHexIsDark(bg, scaledBase.isDark),
    isHighContrast: true,
    background: bg,
    panelBackground: bg,
    panelBorder: axis,
    gridMajor: grid,
    gridMinor: grid,
    axisLine: axis,
    axisTick: axis,
    textPrimary: fg,
    textSecondary: fg,
    textMuted: muted,
    stripBackground: bg,
    stripBorder: axis,
    stripText: fg,
    tooltipBackground: bg,
    tooltipBorder: fg,
    tooltipText: fg,
    accent
  };
}
