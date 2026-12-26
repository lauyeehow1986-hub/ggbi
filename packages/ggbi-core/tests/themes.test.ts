import { describe, it, expect } from "vitest";
import { THEMES, resolveTheme, type GGThemeName, type HighContrastPalette } from "@ggbi/core";

const ALL_THEMES: GGThemeName[] = ["minimal", "bw", "classic", "light", "dark", "pubr"];

describe("@ggbi/core themes", () => {
  it("defines all 6 named themes without external font URLs", () => {
    expect(Object.keys(THEMES).sort()).toEqual([...ALL_THEMES].sort());
    for (const name of ALL_THEMES) {
      const theme = THEMES[name];
      expect(theme.name).toBe(name);
      expect(theme.isHighContrast).toBe(false);
      expect(theme.fontFamily.length).toBeGreaterThan(0);
      expect(theme.fontFamily).not.toMatch(/https?:\/\//i);
    }
    expect(THEMES.dark.isDark).toBe(true);
    expect(THEMES.minimal.isDark).toBe(false);
    expect(THEMES.pubr.showAxisLines).toBe(true);
    expect(THEMES.classic.showGridMinor).toBe(false);
  });

  it("returns an isolated clone when high contrast is inactive", () => {
    const resolved = resolveTheme("minimal", {
      isHighContrast: false,
      background: "#000000",
      foreground: "#ffff00"
    });
    expect(resolved).toEqual(THEMES.minimal);
    expect(resolved).not.toBe(THEMES.minimal);
  });

  it("overrides all color tokens when Power BI High Contrast is enabled", () => {
    const hc: HighContrastPalette = {
      isHighContrast: true,
      background: "#000000",
      foreground: "#ffffff",
      foregroundNeutralSecondary: "#c0c0c0",
      foregroundNeutralLight: "#404040",
      hyperlink: "#1aebff"
    };

    for (const name of ALL_THEMES) {
      const t = resolveTheme(name, hc);
      expect(t.isHighContrast).toBe(true);
      expect(t.isDark).toBe(true);
      expect(t.background).toBe("#000000");
      expect(t.panelBackground).toBe("#000000");
      expect(t.stripBackground).toBe("#000000");
      expect(t.tooltipBackground).toBe("#000000");
      expect(t.panelBorder).toBe("#ffffff");
      expect(t.stripBorder).toBe("#ffffff");
      expect(t.tooltipBorder).toBe("#ffffff");
      expect(t.axisLine).toBe("#ffffff");
      expect(t.axisTick).toBe("#ffffff");
      expect(t.textPrimary).toBe("#ffffff");
      expect(t.textSecondary).toBe("#ffffff");
      expect(t.stripText).toBe("#ffffff");
      expect(t.tooltipText).toBe("#ffffff");
      expect(t.textMuted).toBe("#c0c0c0");
      expect(t.gridMajor).toBe("#404040");
      expect(t.gridMinor).toBe("#404040");
      expect(t.accent).toBe("#1aebff");
    }
  });

  it("detects light high-contrast backgrounds correctly", () => {
    const lightHC = resolveTheme("dark", {
      isHighContrast: true,
      background: "#ffffff",
      foreground: "#000000"
    });
    expect(lightHC.isHighContrast).toBe(true);
    expect(lightHC.isDark).toBe(false);
    expect(lightHC.textPrimary).toBe("#000000");
    expect(lightHC.accent).toBe("#000000");
  });
});
