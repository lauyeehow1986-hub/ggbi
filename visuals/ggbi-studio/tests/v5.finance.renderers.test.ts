// @vitest-environment jsdom
import {
  DEFAULT_GG_FINANCE_V5_CONFIG,
  DEFAULT_GG_SPEC,
  resolveTheme,
  type GGDataRow,
  type GGSpec,
  type HighContrastPalette
} from "@ggbi/core";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { renderDrawdownVar } from "../src/renderers/drawdownVar";
import { renderEfficientFrontier } from "../src/renderers/efficientFrontier";
import { renderIbcsVarianceBridge } from "../src/renderers/ibcsVarianceBridge";
import { renderLossTriangle } from "../src/renderers/lossTriangle";
import { elSvg } from "../src/renderers/svgHelpers";
import type { PanelRenderContext, PanelRenderResult, RenderChartCallbacks } from "../src/renderers/types";
import { renderYieldCurveNss } from "../src/renderers/yieldCurveNss";

function makeCallbacks(): RenderChartCallbacks<string> {
  return {
    onSelect: vi.fn(),
    onSelectMany: vi.fn(),
    onClearSelection: vi.fn(),
    onContextMenu: vi.fn(),
    onTooltipShow: vi.fn(),
    onTooltipMove: vi.fn(),
    onTooltipHide: vi.fn(),
    isSelected: () => false,
    hasActiveSelection: () => false,
    allowInteractions: true
  };
}

const HC_PALETTE: HighContrastPalette = {
  isHighContrast: true,
  background: "#000000",
  foreground: "#FFFFFF",
  foregroundNeutralSecondary: "#CCCCCC",
  hyperlink: "#FFFF00",
  good: "#00FF00",
  bad: "#FF00FF"
};

const VIEWPORTS: ReadonlyArray<readonly [number, number]> = [
  [300, 200],
  [800, 500],
  [1600, 900]
];

function runRenderer(
  renderer: (ctx: PanelRenderContext<string>) => PanelRenderResult,
  opts: {
    width: number;
    height: number;
    rows: GGDataRow<string>[];
    spec: GGSpec;
    highContrast?: HighContrastPalette;
  }
): { svg: SVGSVGElement; panelGroup: SVGGElement; result: PanelRenderResult } {
  const container = document.createElement("div");
  const svg = elSvg("svg", { width: opts.width, height: opts.height });
  const defs = elSvg("defs");
  const clipId = "test-clip-0";
  const padL = opts.width <= 320 ? 44 : 60;
  const padR = opts.width <= 320 ? 12 : 24;
  const padT = opts.width <= 320 ? 16 : 24;
  const padB = opts.width <= 320 ? 34 : 46;
  const panelRect = {
    x: padL,
    y: padT,
    width: Math.max(20, opts.width - padL - padR),
    height: Math.max(20, opts.height - padT - padB)
  };
  const clipPath = elSvg("clipPath", { id: clipId });
  clipPath.appendChild(
    elSvg("rect", {
      x: panelRect.x,
      y: panelRect.y,
      width: panelRect.width,
      height: panelRect.height
    })
  );
  defs.appendChild(clipPath);
  const panelGroup = elSvg("g", { class: "ggbi-panel" });
  svg.appendChild(defs);
  svg.appendChild(panelGroup);
  container.appendChild(svg);

  const ctx: PanelRenderContext<string> = {
    svg,
    panelGroup,
    defs,
    container,
    viewport: { width: opts.width, height: opts.height },
    panelRect,
    panelId: "p0",
    panelIndex: 0,
    panelCount: 1,
    rows: opts.rows,
    spec: opts.spec,
    theme: resolveTheme(opts.spec.theme, opts.highContrast),
    columnLabels: { x: "X", y: "Y", color: "Group", label: "Label" },
    highContrast: opts.highContrast,
    canvasThreshold: 2500,
    canvasCtx: null,
    ensureCanvas: () => null,
    xDomain: [0, 1],
    yDomain: [0, 1],
    callbacks: makeCallbacks(),
    clipId
  };

  const result = renderer(ctx);
  return { svg, panelGroup, result };
}

function assertNoNaNAttrs(svg: SVGSVGElement): void {
  const all = [svg, ...Array.from(svg.querySelectorAll("*"))];
  for (const el of all) {
    for (const attr of Array.from(el.attributes)) {
      expect(attr.value, `attr ${attr.name} on <${el.tagName}>`).not.toMatch(/\bNaN\b/);
      expect(attr.value, `attr ${attr.name} on <${el.tagName}>`).not.toMatch(/\bInfinity\b/);
    }
  }
}

function makeEfficientFrontierRows(): GGDataRow<string>[] {
  const assets: Array<{ name: string; base: number; vol: number; phase: number }> = [
    { name: "US Equities", base: 0.012, vol: 0.045, phase: 0.1 },
    { name: "Intl Bonds", base: 0.004, vol: 0.012, phase: 1.2 },
    { name: "Gold", base: 0.007, vol: 0.028, phase: 2.3 },
    { name: "REITs", base: 0.009, vol: 0.036, phase: 0.7 }
  ];
  const rows: GGDataRow<string>[] = [];
  let idx = 0;
  for (const asset of assets) {
    for (let t = 0; t < 24; t++) {
      const r =
        asset.base +
        asset.vol * (0.75 * Math.sin(t * 0.65 + asset.phase) + 0.4 * Math.cos(t * 1.15 - asset.phase * 0.5));
      rows.push({
        rowIndex: idx,
        x: t + 1,
        y: Number(r.toFixed(5)),
        color: asset.name,
        label: asset.name,
        tooltipExtras: [],
        selectionId: `ef-${idx}`
      });
      idx++;
    }
  }
  return rows;
}

function makeDrawdownVarRows(): GGDataRow<string>[] {
  const rows: GGDataRow<string>[] = [];
  for (let i = 0; i < 60; i++) {
    const shock = i === 18 ? -0.075 : i === 19 ? -0.045 : i === 42 ? -0.055 : 0;
    const ret = 0.002 + 0.018 * Math.sin(i * 0.7) + 0.012 * Math.cos(i * 1.3) + shock;
    rows.push({
      rowIndex: i,
      x: `D${i + 1}`,
      y: Number(ret.toFixed(5)),
      label: `D${i + 1}`,
      tooltipExtras: [],
      selectionId: `dd-${i}`
    });
  }
  return rows;
}

function makeLossTriangleRows(): GGDataRow<string>[] {
  const matrix: Array<Array<number | null>> = [
    [1000, 1500, 1750, 1820, 1850],
    [1100, 1680, 1940, 2030, null],
    [1250, 1890, 2180, null, null],
    [1380, 2090, null, null, null],
    [1520, null, null, null, null]
  ];
  const years = ["2020", "2021", "2022", "2023", "2024"];
  const devs = ["12", "24", "36", "48", "60"];
  const rows: GGDataRow<string>[] = [];
  let idx = 0;
  for (let r = 0; r < years.length; r++) {
    for (let c = 0; c < devs.length; c++) {
      const val = matrix[r][c];
      if (val === null) continue;
      rows.push({
        rowIndex: idx,
        x: devs[c],
        y: val,
        color: years[r],
        label: years[r],
        tooltipExtras: [],
        selectionId: `lt-${idx}`
      });
      idx++;
    }
  }
  return rows;
}

function makeIbcsBridgeRows(): GGDataRow<string>[] {
  const items: Array<{ step: string; value: number; kind: string }> = [
    { step: "FY24 Rev", value: 1200, kind: "start" },
    { step: "Price", value: 140, kind: "delta" },
    { step: "Volume", value: 210, kind: "delta" },
    { step: "FX", value: -85, kind: "delta" },
    { step: "Gross", value: 1465, kind: "subtotal" },
    { step: "Churn", value: -115, kind: "delta" },
    { step: "FY25 Rev", value: 1350, kind: "end" }
  ];
  return items.map((it, i) => ({
    rowIndex: i,
    x: it.step,
    y: it.value,
    color: it.kind,
    label: it.step,
    tooltipExtras: [],
    selectionId: `ibcs-${i}`
  }));
}

function makeYieldCurveRows(inverted = false): GGDataRow<string>[] {
  const pts: Array<[string, number]> = inverted
    ? [
        ["1M", 5.42],
        ["3M", 5.38],
        ["6M", 5.25],
        ["1Y", 4.95],
        ["2Y", 4.62],
        ["5Y", 4.24],
        ["10Y", 4.18],
        ["20Y", 4.35],
        ["30Y", 4.30]
      ]
    : [
        ["1M", 3.55],
        ["3M", 3.68],
        ["6M", 3.82],
        ["1Y", 3.95],
        ["2Y", 4.10],
        ["5Y", 4.35],
        ["10Y", 4.62],
        ["20Y", 4.80],
        ["30Y", 4.88]
      ];
  return pts.map(([tenor, y], i) => ({
    rowIndex: i,
    x: tenor,
    y,
    label: tenor,
    tooltipExtras: [],
    selectionId: `yc-${i}`
  }));
}

interface FinanceCase {
  name: string;
  renderer: (ctx: PanelRenderContext<string>) => PanelRenderResult;
  spec: GGSpec;
  rows: GGDataRow<string>[];
  expectedSelector: string;
}

const CASES: FinanceCase[] = [
  {
    name: "efficient_frontier",
    renderer: renderEfficientFrontier,
    spec: {
      ...DEFAULT_GG_SPEC,
      preset: "efficient_frontier",
      financeV5: { ...DEFAULT_GG_FINANCE_V5_CONFIG, riskFreeRate: 0.003 }
    },
    rows: makeEfficientFrontierRows(),
    expectedSelector: ".ggbi-ef-curve"
  },
  {
    name: "drawdown_var",
    renderer: renderDrawdownVar,
    spec: {
      ...DEFAULT_GG_SPEC,
      preset: "drawdown_var",
      financeV5: { ...DEFAULT_GG_FINANCE_V5_CONFIG, varConfidence: 0.95 }
    },
    rows: makeDrawdownVarRows(),
    expectedSelector: ".ggbi-dd-area"
  },
  {
    name: "loss_triangle",
    renderer: renderLossTriangle,
    spec: {
      ...DEFAULT_GG_SPEC,
      preset: "loss_triangle"
    },
    rows: makeLossTriangleRows(),
    expectedSelector: ".ggbi-lt-projected"
  },
  {
    name: "ibcs_variance_bridge",
    renderer: renderIbcsVarianceBridge,
    spec: {
      ...DEFAULT_GG_SPEC,
      preset: "ibcs_variance_bridge",
      financeV5: { ...DEFAULT_GG_FINANCE_V5_CONFIG, bridgeShowPct: true }
    },
    rows: makeIbcsBridgeRows(),
    expectedSelector: ".ggbi-ibcs-bar"
  },
  {
    name: "yield_curve_nss (curve)",
    renderer: renderYieldCurveNss,
    spec: {
      ...DEFAULT_GG_SPEC,
      preset: "yield_curve_nss",
      financeV5: { ...DEFAULT_GG_FINANCE_V5_CONFIG, nssMode: "curve" }
    },
    rows: makeYieldCurveRows(false),
    expectedSelector: ".ggbi-nss-curve"
  },
  {
    name: "yield_curve_nss (spread, inverted)",
    renderer: renderYieldCurveNss,
    spec: {
      ...DEFAULT_GG_SPEC,
      preset: "yield_curve_nss",
      financeV5: { ...DEFAULT_GG_FINANCE_V5_CONFIG, nssMode: "spread" }
    },
    rows: makeYieldCurveRows(true),
    expectedSelector: ".ggbi-nss-spread-bar"
  }
];

describe("Finance v5 studio renderers", () => {
  let consoleErrorSpy: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    consoleErrorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
  });

  afterEach(() => {
    expect(consoleErrorSpy).not.toHaveBeenCalled();
    consoleErrorSpy.mockRestore();
  });

  for (const tc of CASES) {
    describe(tc.name, () => {
      for (const [w, h] of VIEWPORTS) {
        it(`renders cleanly at ${w}x${h} with zero NaN attrs and interactive marks`, () => {
          const { svg, result } = runRenderer(tc.renderer, {
            width: w,
            height: h,
            rows: tc.rows,
            spec: tc.spec
          });
          assertNoNaNAttrs(svg);
          expect(result.renderMode).toBe("svg");
          expect(result.markCount).toBeGreaterThan(0);
          expect(svg.querySelectorAll(".ggbi-mark").length).toBeGreaterThan(0);
          expect(svg.querySelector(tc.expectedSelector)).not.toBeNull();
        });
      }

      it("handles empty rows gracefully with zero NaN attrs", () => {
        const { svg, result } = runRenderer(tc.renderer, {
          width: 800,
          height: 500,
          rows: [],
          spec: tc.spec
        });
        assertNoNaNAttrs(svg);
        expect(result).toEqual({ renderMode: "svg", markCount: 0, visibleLabelCount: 0 });
        expect(svg.querySelector(".ggbi-empty-state")).not.toBeNull();
      });

      it("renders cleanly in High Contrast mode with zero NaN attrs", () => {
        const { svg, result } = runRenderer(tc.renderer, {
          width: 800,
          height: 500,
          rows: tc.rows,
          spec: tc.spec,
          highContrast: HC_PALETTE
        });
        assertNoNaNAttrs(svg);
        expect(result.markCount).toBeGreaterThan(0);
        expect(svg.querySelectorAll(".ggbi-mark").length).toBeGreaterThan(0);
      });
    });
  }

  it("efficientFrontier renders CAL line, min-var diamond, max-Sharpe star, and Sharpe badge", () => {
    const { svg } = runRenderer(renderEfficientFrontier, {
      width: 800,
      height: 500,
      rows: makeEfficientFrontierRows(),
      spec: {
        ...DEFAULT_GG_SPEC,
        preset: "efficient_frontier",
        financeV5: { ...DEFAULT_GG_FINANCE_V5_CONFIG, riskFreeRate: 0.002 }
      }
    });
    expect(svg.querySelector(".ggbi-ef-cal")).not.toBeNull();
    expect(svg.querySelector(".ggbi-ef-minvar")).not.toBeNull();
    expect(svg.querySelector(".ggbi-ef-maxsharpe")).not.toBeNull();
    expect(svg.querySelector(".ggbi-ef-badge")?.textContent).toContain("Max Sharpe");
  });

  it("drawdownVar renders VaR, CVaR, Cornish-Fisher marker, and Sortino/Calmar badge", () => {
    const { svg } = runRenderer(renderDrawdownVar, {
      width: 800,
      height: 500,
      rows: makeDrawdownVarRows(),
      spec: {
        ...DEFAULT_GG_SPEC,
        preset: "drawdown_var",
        financeV5: { ...DEFAULT_GG_FINANCE_V5_CONFIG, varConfidence: 0.95 }
      }
    });
    expect(svg.querySelector(".ggbi-var-line")).not.toBeNull();
    expect(svg.querySelector(".ggbi-cvar-line")).not.toBeNull();
    expect(svg.querySelector(".ggbi-cf-marker")).not.toBeNull();
    expect(svg.querySelector(".ggbi-dd-max-label")?.textContent).toContain("Max DD");
    expect(svg.querySelector(".ggbi-var-badge")?.textContent).toContain("Sortino");
  });

  it("lossTriangle distinguishes observed vs projected cells and renders Ultimate/IBNR/Mack SE totals", () => {
    const { svg } = runRenderer(renderLossTriangle, {
      width: 900,
      height: 500,
      rows: makeLossTriangleRows(),
      spec: { ...DEFAULT_GG_SPEC, preset: "loss_triangle" }
    });
    expect(svg.querySelectorAll(".ggbi-lt-observed").length).toBeGreaterThan(0);
    expect(svg.querySelectorAll(".ggbi-lt-projected").length).toBeGreaterThan(0);
    expect(svg.querySelectorAll(".ggbi-lt-total").length).toBe(3);
    expect(svg.textContent).toContain("Mack SE");
  });

  it("ibcsVarianceBridge toggles % labels via bridgeShowPct", () => {
    const withPct = runRenderer(renderIbcsVarianceBridge, {
      width: 800,
      height: 500,
      rows: makeIbcsBridgeRows(),
      spec: {
        ...DEFAULT_GG_SPEC,
        preset: "ibcs_variance_bridge",
        financeV5: { ...DEFAULT_GG_FINANCE_V5_CONFIG, bridgeShowPct: true }
      }
    });
    expect(withPct.svg.querySelectorAll(".ggbi-ibcs-pct-label").length).toBeGreaterThan(0);
    expect(withPct.svg.querySelectorAll(".ggbi-ibcs-connector").length).toBe(6);

    const noPct = runRenderer(renderIbcsVarianceBridge, {
      width: 800,
      height: 500,
      rows: makeIbcsBridgeRows(),
      spec: {
        ...DEFAULT_GG_SPEC,
        preset: "ibcs_variance_bridge",
        financeV5: { ...DEFAULT_GG_FINANCE_V5_CONFIG, bridgeShowPct: false }
      }
    });
    expect(noPct.svg.querySelectorAll(".ggbi-ibcs-pct-label").length).toBe(0);
  });

  it("yieldCurveNss reports NORMAL vs INVERTED alert badge accurately", () => {
    const normal = runRenderer(renderYieldCurveNss, {
      width: 800,
      height: 500,
      rows: makeYieldCurveRows(false),
      spec: {
        ...DEFAULT_GG_SPEC,
        preset: "yield_curve_nss",
        financeV5: { ...DEFAULT_GG_FINANCE_V5_CONFIG, nssMode: "curve" }
      }
    });
    expect(normal.svg.querySelector(".ggbi-nss-status-badge")?.textContent).toContain("NORMAL");
    expect(normal.svg.querySelector(".ggbi-nss-metrics-badge")?.textContent).toContain("R²");

    const inv = runRenderer(renderYieldCurveNss, {
      width: 800,
      height: 500,
      rows: makeYieldCurveRows(true),
      spec: {
        ...DEFAULT_GG_SPEC,
        preset: "yield_curve_nss",
        financeV5: { ...DEFAULT_GG_FINANCE_V5_CONFIG, nssMode: "curve" }
      }
    });
    expect(inv.svg.querySelector(".ggbi-nss-status-badge")?.textContent).toContain("INVERTED");
  });
});
