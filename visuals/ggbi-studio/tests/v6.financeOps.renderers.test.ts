// @vitest-environment jsdom
import {
  DEFAULT_GG_FINANCE_V5_CONFIG,
  DEFAULT_GG_RELIABILITY_V5_CONFIG,
  DEFAULT_GG_SPEC,
  resolveTheme,
  type GGDataRow,
  type GGSpec,
  type HighContrastPalette
} from "@ggbi/core";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { renderBulletVintageCredit } from "../src/renderers/bulletVintageCredit";
import { renderCandlestickBollinger } from "../src/renderers/candlestickBollinger";
import { renderIshikawaOeeRul } from "../src/renderers/ishikawaOeeRul";
import { renderProcessMiningDfg } from "../src/renderers/processMiningDfg";
import { elSvg } from "../src/renderers/svgHelpers";
import type {
  GGColumnLabels,
  PanelRenderContext,
  PanelRenderResult,
  RenderChartCallbacks
} from "../src/renderers/types";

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
  bad: "#FF00FF",
  tableAccent: "#00FFFF"
};

const VIEWPORTS: ReadonlyArray<readonly [number, number]> = [
  [300, 200],
  [800, 500],
  [1600, 900]
];

function makeRow(
  idx: number,
  overrides: Partial<GGDataRow<string>>
): GGDataRow<string> {
  return {
    rowIndex: idx,
    selectionId: `sel-${idx}`,
    x: null,
    y: null,
    y2: null,
    color: null,
    size: null,
    label: null,
    facetRow: null,
    facetCol: null,
    tooltipExtras: [],
    ...overrides
  };
}

function runRenderer(
  renderer: (ctx: PanelRenderContext<string>) => PanelRenderResult,
  opts: {
    width: number;
    height: number;
    rows: GGDataRow<string>[];
    spec?: Partial<GGSpec>;
    columnLabels?: GGColumnLabels;
    highContrast?: HighContrastPalette;
    callbacks?: RenderChartCallbacks<string>;
  }
): {
  svg: SVGSVGElement;
  panelGroup: SVGGElement;
  result: PanelRenderResult;
  callbacks: RenderChartCallbacks<string>;
} {
  const callbacks = opts.callbacks ?? makeCallbacks();
  const spec: GGSpec = {
    ...DEFAULT_GG_SPEC,
    ...opts.spec,
    financeV5: {
      ...DEFAULT_GG_FINANCE_V5_CONFIG,
      ...opts.spec?.financeV5
    },
    reliabilityV5: {
      ...DEFAULT_GG_RELIABILITY_V5_CONFIG,
      ...opts.spec?.reliabilityV5
    }
  };
  const container = document.createElement("div");
  const svg = elSvg("svg", { width: opts.width, height: opts.height });
  const defs = elSvg("defs");
  const clipId = "v6-test-clip";
  const padL = opts.width <= 320 ? 40 : 60;
  const padR = opts.width <= 320 ? 14 : 24;
  const padT = opts.width <= 320 ? 14 : 24;
  const padB = opts.width <= 320 ? 32 : 46;
  const panelRect = {
    x: padL,
    y: padT,
    width: Math.max(30, opts.width - padL - padR),
    height: Math.max(30, opts.height - padT - padB)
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
    spec,
    theme: resolveTheme(spec.theme, opts.highContrast),
    columnLabels: opts.columnLabels ?? { x: "X", y: "Y", color: "Group", label: "Label" },
    highContrast: opts.highContrast,
    canvasThreshold: 2500,
    canvasCtx: null,
    ensureCanvas: () => null,
    xDomain: [0, 1],
    yDomain: [0, 1],
    callbacks,
    clipId
  };

  const result = renderer(ctx);
  return { svg, panelGroup, result, callbacks };
}

function assertNoNaNAttrs(svg: SVGSVGElement): void {
  const all = [svg, ...Array.from(svg.querySelectorAll("*"))];
  for (const el of all) {
    for (const attr of Array.from(el.attributes)) {
      expect(attr.value, `${el.tagName}[${attr.name}]`).not.toMatch(/NaN|Infinity/);
    }
  }
}

function makeOhlcRows(): GGDataRow<string>[] {
  const rows: GGDataRow<string>[] = [];
  let price = 100;
  for (let i = 0; i < 32; i++) {
    const delta = ((i * 7) % 5) - 2 + (i % 3 === 0 ? 1.2 : -0.4);
    const open = price;
    const close = Number((open + delta).toFixed(2));
    const high = Number((Math.max(open, close) + 1.1).toFixed(2));
    const low = Number((Math.min(open, close) - 0.9).toFixed(2));
    price = close;
    rows.push(
      makeRow(i, {
        x: `D${String(i + 1).padStart(2, "0")}`,
        y: close,
        y2: open,
        size: 1200 + i * 80,
        tooltipExtras: [
          { displayName: "High", value: String(high) },
          { displayName: "Low", value: String(low) }
        ]
      })
    );
  }
  return rows;
}

function makeBulletRows(): GGDataRow<string>[] {
  return [
    makeRow(0, {
      label: "Revenue",
      y: 118,
      y2: 100,
      tooltipExtras: [
        { displayName: "Poor", value: "60" },
        { displayName: "Satisfactory", value: "85" },
        { displayName: "Good", value: "130" }
      ]
    }),
    makeRow(1, { label: "Margin", y: 74, y2: 100 }),
    makeRow(2, { label: "Retention", y: 52, y2: 100 })
  ];
}

function makeVintageRows(): GGDataRow<string>[] {
  const cohorts = [
    { name: "2024-Q1", mult: 0.9 },
    { name: "2024-Q2", mult: 1.2 },
    { name: "2024-Q3", mult: 1.6 }
  ];
  const rows: GGDataRow<string>[] = [];
  let idx = 0;
  for (const c of cohorts) {
    for (let age = 1; age <= 6; age++) {
      rows.push(
        makeRow(idx++, {
          x: age,
          y: Number((0.4 * age * c.mult).toFixed(2)),
          color: c.name,
          size: 100000
        })
      );
    }
  }
  return rows;
}

function makeEventLogRows(): GGDataRow<string>[] {
  const rows: GGDataRow<string>[] = [];
  const traces: Array<[string, string[]]> = [
    ["C1", ["Start", "Review", "Approve", "End"]],
    ["C2", ["Start", "Review", "Approve", "End"]],
    ["C3", ["Start", "Review", "Approve", "End"]],
    ["C4", ["Start", "Review", "Reject", "End"]]
  ];
  let idx = 0;
  for (const [caseId, acts] of traces) {
    acts.forEach((act, step) => {
      rows.push(
        makeRow(idx++, {
          x: caseId,
          color: act,
          y: step * 10 + idx
        })
      );
    });
  }
  return rows;
}

function makeEdgeRows(): GGDataRow<string>[] {
  return [
    makeRow(0, { x: "Receive", color: "Verify", y: 80, size: 2.5 }),
    makeRow(1, { x: "Verify", color: "Approve", y: 60, size: 4.0 }),
    makeRow(2, { x: "Verify", color: "Rework", y: 20, size: 6.5 }),
    makeRow(3, { x: "Rework", color: "Verify", y: 20, size: 3.0 }),
    makeRow(4, { x: "Approve", color: "Close", y: 60, size: 1.5 })
  ];
}

function makeOeeRows(): GGDataRow<string>[] {
  return [
    makeRow(0, { label: "Line A", y: 0.9, y2: 0.95, size: 0.99 }),
    makeRow(1, { label: "Line B", y: 0.85, y2: 0.9, size: 0.96 })
  ];
}

function makeIshikawaRows(): GGDataRow<string>[] {
  return [
    makeRow(0, { color: "Man", label: "Shift handoff gap", y: 12 }),
    makeRow(1, { color: "Man", label: "Training lag", y: 6 }),
    makeRow(2, { color: "Machine", label: "Bearing wear", y: 18 }),
    makeRow(3, { color: "Method", label: "SOP outdated", y: 9 }),
    makeRow(4, { color: "Material", label: "Resin moisture", y: 14 }),
    makeRow(5, { color: "Measurement", label: "Sensor drift", y: 10 }),
    makeRow(6, { color: "Environment", label: "High humidity", y: 7 })
  ];
}

function makeRulRows(): GGDataRow<string>[] {
  const rows: GGDataRow<string>[] = [];
  for (let i = 0; i < 10; i++) {
    const t = i * 10;
    const noise = i % 2 === 0 ? 1.4 : -1.2;
    rows.push(
      makeRow(i, {
        x: t,
        y: Number((100 - t * 0.7 + noise).toFixed(2)),
        color: "Pump-1"
      })
    );
  }
  return rows;
}

describe("v6 Finance & Ops Studio Renderers", () => {
  beforeEach(() => {
    document.body.textContent = "";
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  describe("renderCandlestickBollinger", () => {
    it("renders dual price+RSI panels across all viewports with zero NaN attrs", () => {
      const rows = makeOhlcRows();
      for (const [width, height] of VIEWPORTS) {
        const { svg, result } = runRenderer(renderCandlestickBollinger, {
          width,
          height,
          rows,
          spec: {
            financeV5: { ...DEFAULT_GG_FINANCE_V5_CONFIG, bollingerWindow: 10, bollingerK: 2 },
            styling: { refLineY: 102, refLineYLabel: "Target" }
          }
        });
        expect(result.markCount).toBe(rows.length);
        expect(svg.querySelectorAll(".ggbi-candle-body").length).toBe(rows.length);
        expect(svg.querySelector(".ggbi-bollinger-ribbon")).not.toBeNull();
        expect(svg.querySelector(".ggbi-bollinger-sma")).not.toBeNull();
        expect(svg.querySelector(".ggbi-volume-bar")).not.toBeNull();
        expect(svg.querySelector(".ggbi-rsi-line")).not.toBeNull();
        expect(svg.querySelector(".ggbi-rsi-overbought")).not.toBeNull();
        expect(svg.querySelector(".ggbi-rsi-oversold")).not.toBeNull();
        expect(svg.querySelector(".ggbi-custom-ref-y")).not.toBeNull();
        expect(svg.querySelector(".ggbi-summary-badge")?.textContent).toContain("Close");
        assertNoNaNAttrs(svg);
      }
    });

    it("supports High Contrast, interactive marks, and empty data fallback", () => {
      const { svg, callbacks } = runRenderer(renderCandlestickBollinger, {
        width: 800,
        height: 500,
        rows: makeOhlcRows(),
        highContrast: HC_PALETTE
      });
      const mark = svg.querySelector(".ggbi-mark");
      expect(mark).not.toBeNull();
      mark?.dispatchEvent(new MouseEvent("click", { bubbles: true }));
      expect(callbacks.onSelect).toHaveBeenCalledTimes(1);
      assertNoNaNAttrs(svg);

      const empty = runRenderer(renderCandlestickBollinger, {
        width: 800,
        height: 500,
        rows: []
      });
      expect(empty.result.markCount).toBe(0);
      expect(empty.svg.querySelector(".ggbi-empty-state")).not.toBeNull();
      assertNoNaNAttrs(empty.svg);
    });
  });

  describe("renderBulletVintageCredit", () => {
    it("renders bullet KPI mode across all viewports with variance badges & ref lines", () => {
      const rows = makeBulletRows();
      for (const [width, height] of VIEWPORTS) {
        const { svg, result } = runRenderer(renderBulletVintageCredit, {
          width,
          height,
          rows,
          spec: {
            financeV5: { ...DEFAULT_GG_FINANCE_V5_CONFIG, bulletVintageMode: "bullet" },
            styling: { refLineX: 100, refLineXLabel: "Plan" }
          }
        });
        expect(result.markCount).toBe(rows.length);
        expect(svg.querySelectorAll(".ggbi-bullet-actual").length).toBe(rows.length);
        expect(svg.querySelectorAll(".ggbi-bullet-target").length).toBe(rows.length);
        expect(svg.querySelectorAll(".ggbi-bullet-variance-badge").length).toBe(rows.length);
        expect(svg.querySelector(".ggbi-custom-ref-x")).not.toBeNull();
        assertNoNaNAttrs(svg);
      }
    });

    it("renders credit vintage seasoning curves + average curve + High Contrast", () => {
      const rows = makeVintageRows();
      for (const [width, height] of VIEWPORTS) {
        const { svg, result, callbacks } = runRenderer(renderBulletVintageCredit, {
          width,
          height,
          rows,
          spec: {
            financeV5: { ...DEFAULT_GG_FINANCE_V5_CONFIG, bulletVintageMode: "vintage" },
            styling: { refLineY: 8, refLineYLabel: "Cap" }
          },
          highContrast: width === 800 ? HC_PALETTE : undefined
        });
        expect(result.markCount).toBe(rows.length);
        expect(svg.querySelectorAll(".ggbi-vintage-curve").length).toBe(3);
        expect(svg.querySelector(".ggbi-vintage-average")).not.toBeNull();
        expect(svg.querySelector(".ggbi-custom-ref-y")).not.toBeNull();
        expect(svg.querySelector(".ggbi-summary-badge")?.textContent).toContain("Peak");
        const pt = svg.querySelector(".ggbi-vintage-point");
        pt?.dispatchEvent(new MouseEvent("click", { bubbles: true }));
        expect(callbacks.onSelect).toHaveBeenCalledTimes(1);
        assertNoNaNAttrs(svg);
      }
    });

    it("renders graceful empty state for both bullet and vintage modes", () => {
      for (const mode of ["bullet", "vintage"] as const) {
        const empty = runRenderer(renderBulletVintageCredit, {
          width: 800,
          height: 500,
          rows: [],
          spec: { financeV5: { ...DEFAULT_GG_FINANCE_V5_CONFIG, bulletVintageMode: mode } }
        });
        expect(empty.result.markCount).toBe(0);
        expect(empty.svg.querySelector(".ggbi-empty-state")).not.toBeNull();
        assertNoNaNAttrs(empty.svg);
      }
    });
  });

  describe("renderProcessMiningDfg", () => {
    it("auto-detects event-log mode across viewports with variants & happy path", () => {
      const rows = makeEventLogRows();
      for (const [width, height] of VIEWPORTS) {
        const { svg, result, callbacks } = runRenderer(renderProcessMiningDfg, {
          width,
          height,
          rows,
          highContrast: width === 1600 ? HC_PALETTE : undefined
        });
        expect(result.markCount).toBeGreaterThan(0);
        expect(svg.querySelectorAll(".ggbi-dfg-node").length).toBe(5);
        expect(svg.querySelectorAll(".ggbi-dfg-happy-edge").length).toBeGreaterThan(0);
        expect(svg.querySelector(".ggbi-dfg-start-accent")).not.toBeNull();
        expect(svg.querySelector(".ggbi-dfg-end-accent")).not.toBeNull();
        const badge = svg.querySelector(".ggbi-summary-badge")?.textContent ?? "";
        expect(badge).toMatch(/V(ariants)?:?\s*2/);
        const node = svg.querySelector(".ggbi-dfg-node");
        node?.dispatchEvent(new MouseEvent("click", { bubbles: true }));
        expect(callbacks.onSelect).toHaveBeenCalledTimes(1);
        assertNoNaNAttrs(svg);
      }
    });

    it("auto-detects pre-aggregated edge mode including back-edges", () => {
      const { svg, result } = runRenderer(renderProcessMiningDfg, {
        width: 800,
        height: 500,
        rows: makeEdgeRows()
      });
      expect(result.markCount).toBeGreaterThan(0);
      expect(svg.querySelectorAll(".ggbi-dfg-node").length).toBe(5);
      expect(svg.querySelectorAll(".ggbi-dfg-edge").length).toBe(5);
      expect(svg.querySelector(".ggbi-summary-badge")?.textContent).toContain("Edge");
      assertNoNaNAttrs(svg);
    });

    it("renders graceful empty state when no valid transitions exist", () => {
      const empty = runRenderer(renderProcessMiningDfg, {
        width: 800,
        height: 500,
        rows: []
      });
      expect(empty.result.markCount).toBe(0);
      expect(empty.svg.querySelector(".ggbi-empty-state")).not.toBeNull();
      assertNoNaNAttrs(empty.svg);
    });
  });

  describe("renderIshikawaOeeRul", () => {
    it("renders OEE TPM waterfall mode across all viewports with tier badge & ref line", () => {
      for (const [width, height] of VIEWPORTS) {
        const { svg, result, callbacks } = runRenderer(renderIshikawaOeeRul, {
          width,
          height,
          rows: makeOeeRows(),
          spec: {
            reliabilityV5: { ...DEFAULT_GG_RELIABILITY_V5_CONFIG, ishikawaRulMode: "oee" },
            styling: { refLineY: 85, refLineYLabel: "Target" }
          },
          highContrast: width === 800 ? HC_PALETTE : undefined
        });
        expect(result.markCount).toBeGreaterThanOrEqual(5);
        expect(svg.querySelectorAll(".ggbi-oee-bar").length).toBeGreaterThanOrEqual(5);
        expect(svg.querySelector(".ggbi-custom-ref-y")).not.toBeNull();
        expect(svg.querySelector(".ggbi-summary-badge")?.textContent).toMatch(/Good|World-Class|Needs|%/);
        svg.querySelector(".ggbi-oee-bar")?.dispatchEvent(new MouseEvent("click", { bubbles: true }));
        expect(callbacks.onSelect).toHaveBeenCalledTimes(1);
        assertNoNaNAttrs(svg);
      }
    });

    it("renders Ishikawa 6M fishbone diagram across viewports & High Contrast", () => {
      for (const [width, height] of VIEWPORTS) {
        const { svg, result } = runRenderer(renderIshikawaOeeRul, {
          width,
          height,
          rows: makeIshikawaRows(),
          spec: {
            title: "Line Defects",
            reliabilityV5: { ...DEFAULT_GG_RELIABILITY_V5_CONFIG, ishikawaRulMode: "ishikawa" }
          },
          highContrast: width === 300 ? HC_PALETTE : undefined
        });
        expect(result.markCount).toBeGreaterThan(0);
        expect(svg.querySelector(".ggbi-ishikawa-spine")).not.toBeNull();
        expect(svg.querySelector(".ggbi-ishikawa-effect-box")).not.toBeNull();
        expect(svg.querySelectorAll(".ggbi-ishikawa-rib").length).toBe(6);
        expect(svg.querySelectorAll(".ggbi-ishikawa-cause-label").length).toBeGreaterThan(0);
        assertNoNaNAttrs(svg);
      }
    });

    it("renders RUL linear degradation trajectory with band, threshold, crossing marker & ref lines", () => {
      const rows = makeRulRows();
      for (const [width, height] of VIEWPORTS) {
        const { svg, result, callbacks } = runRenderer(renderIshikawaOeeRul, {
          width,
          height,
          rows,
          spec: {
            reliabilityV5: {
              ...DEFAULT_GG_RELIABILITY_V5_CONFIG,
              ishikawaRulMode: "rul",
              rulThreshold: 20
            },
            styling: { refLineY: 40, refLineYLabel: "Warn" }
          }
        });
        expect(result.markCount).toBe(rows.length);
        expect(svg.querySelector(".ggbi-rul-band")).not.toBeNull();
        expect(svg.querySelector(".ggbi-rul-trendline")).not.toBeNull();
        expect(svg.querySelector(".ggbi-rul-threshold")).not.toBeNull();
        expect(svg.querySelector(".ggbi-rul-crossing-marker")).not.toBeNull();
        expect(svg.querySelector(".ggbi-custom-ref-y")).not.toBeNull();
        expect(svg.querySelector(".ggbi-summary-badge")?.textContent).toMatch(/CRITICAL|WARNING|HEALTHY/);
        svg.querySelector(".ggbi-rul-point")?.dispatchEvent(new MouseEvent("click", { bubbles: true }));
        expect(callbacks.onSelect).toHaveBeenCalledTimes(1);
        assertNoNaNAttrs(svg);
      }
    });

    it("renders graceful empty states for oee, ishikawa, and rul modes", () => {
      for (const mode of ["oee", "ishikawa", "rul"] as const) {
        const empty = runRenderer(renderIshikawaOeeRul, {
          width: 800,
          height: 500,
          rows: [],
          spec: { reliabilityV5: { ...DEFAULT_GG_RELIABILITY_V5_CONFIG, ishikawaRulMode: mode } }
        });
        expect(empty.result.markCount).toBe(0);
        expect(empty.svg.querySelector(".ggbi-empty-state")).not.toBeNull();
        assertNoNaNAttrs(empty.svg);
      }
    });
  });
});
