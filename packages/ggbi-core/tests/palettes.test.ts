import { describe, it, expect } from "vitest";
import {
  JAMA_COLORS,
  JCO_COLORS,
  LANCET_COLORS,
  NEJM_COLORS,
  NPG_COLORS,
  OKABE_ITO_COLORS,
  PALETTE_NAMES,
  POWERBI_DEFAULT_THEME_COLORS,
  clearActivePaletteContext,
  getContinuousColor,
  getDiscreteColor,
  resolveCategoryColors,
  setActivePaletteContext
} from "@ggbi/core";

const HEX_COLOR_RE = /^#[0-9a-f]{6}$/;

describe("@ggbi/core palettes", () => {
  it("exports the exact 8-color Okabe-Ito palette", () => {
    expect(OKABE_ITO_COLORS).toHaveLength(8);
    expect(OKABE_ITO_COLORS).toEqual([
      "#e69f00",
      "#56b4e9",
      "#009e73",
      "#f0e442",
      "#0072b2",
      "#d55e00",
      "#cc79a7",
      "#000000"
    ]);
  });

  it("clamps continuous interpolation to [0, 1] and handles NaN/Infinity cleanly", () => {
    for (const palette of PALETTE_NAMES) {
      const low = getContinuousColor(palette, 0);
      const mid = getContinuousColor(palette, 0.5);
      const high = getContinuousColor(palette, 1);

      expect(low).toMatch(HEX_COLOR_RE);
      expect(mid).toMatch(HEX_COLOR_RE);
      expect(high).toMatch(HEX_COLOR_RE);

      expect(getContinuousColor(palette, -5)).toBe(low);
      expect(getContinuousColor(palette, -Infinity)).toBe(low);
      expect(getContinuousColor(palette, 42)).toBe(high);
      expect(getContinuousColor(palette, Infinity)).toBe(high);
      expect(getContinuousColor(palette, Number.NaN)).toBe(mid);
    }
  });

  it("matches expected endpoints for perceptual and diverging palettes", () => {
    expect(getContinuousColor("viridis", 0)).toBe("#440154");
    expect(getContinuousColor("viridis", 1)).toBe("#fde725");
    expect(getContinuousColor("cividis", 0)).toBe("#00204d");
    expect(getContinuousColor("cividis", 1)).toBe("#ffea46");
    expect(getContinuousColor("inferno", 0)).toBe("#000004");
    expect(getContinuousColor("inferno", 1)).toBe("#fcffa4");
    expect(getContinuousColor("plasma", 0)).toBe("#0d0887");
    expect(getContinuousColor("plasma", 1)).toBe("#f0f921");
    expect(getContinuousColor("rdbu", 0)).toBe("#67001f");
    expect(getContinuousColor("rdbu", 0.5)).toBe("#f7f7f7");
    expect(getContinuousColor("rdbu", 1)).toBe("#053061");
  });

  it("interpolates smoothly between stops", () => {
    const c25 = getContinuousColor("viridis", 0.25);
    const c0 = getContinuousColor("viridis", 0);
    const c50 = getContinuousColor("viridis", 0.5);
    expect(c25).toMatch(HEX_COLOR_RE);
    expect(c25).not.toBe(c0);
    expect(c25).not.toBe(c50);
  });

  it("wraps discrete indices cleanly including negative and non-finite inputs", () => {
    expect(getDiscreteColor("okabe_ito", 0)).toBe(OKABE_ITO_COLORS[0]);
    expect(getDiscreteColor("okabe_ito", 7)).toBe(OKABE_ITO_COLORS[7]);
    expect(getDiscreteColor("okabe_ito", 8)).toBe(OKABE_ITO_COLORS[0]);
    expect(getDiscreteColor("okabe_ito", 9)).toBe(OKABE_ITO_COLORS[1]);
    expect(getDiscreteColor("okabe_ito", -1)).toBe(OKABE_ITO_COLORS[7]);
    expect(getDiscreteColor("okabe_ito", -9)).toBe(OKABE_ITO_COLORS[7]);
    expect(getDiscreteColor("okabe_ito", Number.NaN)).toBe(OKABE_ITO_COLORS[0]);

    // Continuous palettes with explicit total
    expect(getDiscreteColor("viridis", 0, 3)).toBe(getContinuousColor("viridis", 0));
    expect(getDiscreteColor("viridis", 1, 3)).toBe(getContinuousColor("viridis", 0.5));
    expect(getDiscreteColor("viridis", 2, 3)).toBe(getContinuousColor("viridis", 1));
    expect(getDiscreteColor("viridis", 3, 3)).toBe(getContinuousColor("viridis", 0));
    expect(getDiscreteColor("viridis", -1, 3)).toBe(getContinuousColor("viridis", 1));
    expect(getDiscreteColor("viridis", 0, 1)).toBe(getContinuousColor("viridis", 0.5));
  });

  it("resolves unique category colors deterministically and safely", () => {
    expect(resolveCategoryColors("okabe_ito", [])).toEqual({});

    const mapped = resolveCategoryColors("okabe_ito", ["Alpha", "Beta", "Alpha", "Gamma"]);
    expect(Object.keys(mapped)).toEqual(["Alpha", "Beta", "Gamma"]);
    expect(mapped.Alpha).toBe(OKABE_ITO_COLORS[0]);
    expect(mapped.Beta).toBe(OKABE_ITO_COLORS[1]);
    expect(mapped.Gamma).toBe(OKABE_ITO_COLORS[2]);

    // Prototype key safety
    const protoTest = resolveCategoryColors("okabe_ito", ["__proto__", "safe"]);
    expect(Object.prototype.hasOwnProperty.call(protoTest, "__proto__")).toBe(true);
    expect(protoTest.safe).toBe(OKABE_ITO_COLORS[1]);
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();
  });

  it("exports exact offline ggsci scientific journal palettes", () => {
    expect(PALETTE_NAMES).toContain("npg");
    expect(PALETTE_NAMES).toContain("lancet");
    expect(PALETTE_NAMES).toContain("nejm");
    expect(PALETTE_NAMES).toContain("jama");
    expect(PALETTE_NAMES).toContain("jco");

    expect(NPG_COLORS[0]).toBe("#E64B35");
    expect(NPG_COLORS).toHaveLength(10);
    expect(LANCET_COLORS[0]).toBe("#00468B");
    expect(LANCET_COLORS).toHaveLength(9);
    expect(NEJM_COLORS[0]).toBe("#BC3C29");
    expect(NEJM_COLORS).toHaveLength(8);
    expect(JAMA_COLORS[0]).toBe("#374E55");
    expect(JAMA_COLORS).toHaveLength(7);
    expect(JCO_COLORS[0]).toBe("#0073C2");
    expect(JCO_COLORS).toHaveLength(10);

    expect(getDiscreteColor("npg", 0)).toBe("#E64B35");
    expect(getDiscreteColor("npg", 10)).toBe("#E64B35");
    expect(getDiscreteColor("lancet", 1)).toBe("#ED0000");
    expect(getDiscreteColor("nejm", 2)).toBe("#E18727");
    expect(getDiscreteColor("jama", 3)).toBe("#B24745");
    expect(getDiscreteColor("jco", 4)).toBe("#7AA6DC");
  });

  it("supports powerbi_theme runtime palette and per-series Data Color overrides with clean reset", () => {
    expect(PALETTE_NAMES).toContain("powerbi_theme");
    expect(getDiscreteColor("powerbi_theme", 0)).toBe(POWERBI_DEFAULT_THEME_COLORS[0]);
    expect(getDiscreteColor("powerbi_theme", 12)).toBe(POWERBI_DEFAULT_THEME_COLORS[0]);

    try {
      setActivePaletteContext(
        ["#aa1122", "#11bb44", "#2244dd"],
        ["#ff00ff", null, "#00cc88"]
      );
      expect(getDiscreteColor("powerbi_theme", 0)).toBe("#ff00ff");
      expect(getDiscreteColor("powerbi_theme", 1)).toBe("#11bb44");
      expect(getDiscreteColor("powerbi_theme", 2)).toBe("#00cc88");
      expect(getDiscreteColor("powerbi_theme", 3)).toBe("#aa1122");
      expect(getDiscreteColor("okabe_ito", 0)).toBe("#ff00ff");
      expect(getDiscreteColor("okabe_ito", 1)).toBe(OKABE_ITO_COLORS[1]);
      expect(getContinuousColor("powerbi_theme", 0)).toBe("#aa1122");
      expect(getContinuousColor("powerbi_theme", 1)).toBe("#2244dd");
    } finally {
      clearActivePaletteContext();
    }

    // Must cleanly restore defaults after clearActivePaletteContext()
    expect(getDiscreteColor("powerbi_theme", 0)).toBe(POWERBI_DEFAULT_THEME_COLORS[0]);
    expect(getDiscreteColor("okabe_ito", 0)).toBe(OKABE_ITO_COLORS[0]);
    expect(getContinuousColor("powerbi_theme", 0)).toBe(
      POWERBI_DEFAULT_THEME_COLORS[0].toLowerCase()
    );
  });
});
