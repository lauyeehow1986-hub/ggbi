// @vitest-environment jsdom
import {
  DEFAULT_GG_MLOPS_V6_CONFIG,
  DEFAULT_GG_SPEC,
  resolveTheme,
  type GGDataRow,
  type GGSpec,
  type GGViewport,
  type HighContrastPalette
} from "@ggbi/core";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { renderAbSequentialTest } from "../src/renderers/abSequentialTest";
import { renderConfusionLiftGain } from "../src/renderers/confusionLiftGain";
import { renderDriftPsiMonitor } from "../src/renderers/driftPsiMonitor";
import { renderPdpIcePlot } from "../src/renderers/pdpIcePlot";
import type {
  GGColumnLabels,
  PanelRenderContext,
  PanelRenderResult,
  RenderChartCallbacks
} from "../src/renderers/types";

const VIEWPORTS: ReadonlyArray<GGViewport> = [
  { width: 300, height: 200 },
  { width: 800, height: 500 },
  { width: 1600, height: 900 }
];

const HC_PALETTE: HighContrastPalette = {
  isHighContrast: true,
  background: "#000000",
  foreground: "#FFFFFF",
  hyperlink: "#FFFF00",
  good: "#00FF00",
  bad: "#FF00FF",
  tableAccent: "#00FFFF",
  foregroundNeutralSecondary: "#CCCCCC"
};

function makeCallbacks(allowInteractions = true): RenderChartCallbacks<string> {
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
    allowInteractions
  };
}

function makePanelContext(opts: {
  viewport: GGViewport;
  rows: GGDataRow<string>[];
  spec?: Partial<GGSpec>;
  columnLabels?: GGColumnLabels;
  highContrast?: HighContrastPalette;
  callbacks?: RenderChartCallbacks<string>;
  clipId?: string;
}): {
  ctx: PanelRenderContext<string>;
  svg: SVGSVGElement;
  container: HTMLDivElement;
} {
  const { viewport, rows, columnLabels = {}, highContrast, clipId = "mlops-clip" } = opts;
  const spec: GGSpec = {
    ...DEFAULT_GG_SPEC,
    ...opts.spec,
    mlopsV6: {
      ...DEFAULT_GG_MLOPS_V6_CONFIG,
      ...opts.spec?.mlopsV6
    }
  };
  const theme = resolveTheme(spec.theme, highContrast);

  const container = document.createElement("div");
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("width", String(viewport.width));
  svg.setAttribute("height", String(viewport.height));

  const defs = document.createElementNS("http://www.w3.org/2000/svg", "defs");
  const clipPath = document.createElementNS("http://www.w3.org/2000/svg", "clipPath");
  clipPath.setAttribute("id", clipId);
  const panelGroup = document.createElementNS("http://www.w3.org/2000/svg", "g");

  const padLeft = viewport.width <= 320 ? 36 : 56;
  const padRight = viewport.width <= 320 ? 16 : 28;
  const padTop = viewport.height <= 220 ? 18 : 28;
  const padBottom = viewport.height <= 220 ? 28 : 44;

  const panelRect = {
    x: padLeft,
    y: padTop,
    width: Math.max(40, viewport.width - padLeft - padRight),
    height: Math.max(40, viewport.height - padTop - padBottom)
  };

  const clipRect = document.createElementNS("http://www.w3.org/2000/svg", "rect");
  clipRect.setAttribute("x", String(panelRect.x));
  clipRect.setAttribute("y", String(panelRect.y));
  clipRect.setAttribute("width", String(panelRect.width));
  clipRect.setAttribute("height", String(panelRect.height));
  clipPath.appendChild(clipRect);
  defs.appendChild(clipPath);
  svg.appendChild(defs);
  svg.appendChild(panelGroup);
  container.appendChild(svg);

  const ctx: PanelRenderContext<string> = {
    svg,
    panelGroup,
    defs,
    container,
    viewport,
    panelRect,
    panelId: "p0",
    panelIndex: 0,
    panelCount: 1,
    rows,
    spec,
    theme,
    columnLabels,
    highContrast,
    canvasThreshold: 2500,
    canvasCtx: null,
    ensureCanvas: () => null,
    xDomain: [0, 1],
    yDomain: [0, 1],
    callbacks: opts.callbacks ?? makeCallbacks(),
    clipId
  };

  return { ctx, svg, container };
}

function assertNoNaNAttrs(svg: SVGSVGElement): void {
  const all = svg.querySelectorAll("*");
  for (const el of Array.from(all)) {
    for (const attr of Array.from(el.attributes)) {
      expect(attr.value, `<${el.tagName} ${attr.name}="${attr.value}">`).not.toMatch(/NaN/);
      expect(attr.value, `<${el.tagName} ${attr.name}="${attr.value}">`).not.toMatch(/Infinity/);
    }
  }
}

function makeBinaryEvalRows(): GGDataRow<string>[] {
  const rows: GGDataRow<string>[] = [];
  for (let i = 0; i < 40; i++) {
    const actual = i % 2 === 0 ? "1" : "0";
    const score = actual === "1" ? 0.55 + ((i * 7) % 41) / 100 : 0.05 + ((i * 11) % 47) / 100;
    const predicted = score >= 0.5 ? "1" : "0";
    rows.push({
      rowIndex: i,
      x: actual,
      color: predicted,
      y: score,
      tooltipExtras: [],
      selectionId: `eval-${i}`
    });
  }
  return rows;
}

function makeMulticlassRows(): GGDataRow<string>[] {
  const pairs: Array<[string, string]> = [
    ["Cat", "Cat"],
    ["Cat", "Cat"],
    ["Cat", "Dog"],
    ["Dog", "Dog"],
    ["Dog", "Dog"],
    ["Dog", "Bird"],
    ["Bird", "Bird"],
    ["Bird", "Bird"],
    ["Bird", "Cat"]
  ];
  return pairs.map(([actual, predicted], i) => ({
    rowIndex: i,
    x: actual,
    label: predicted,
    tooltipExtras: [],
    selectionId: `mc-${i}`
  }));
}

function makePdpIceRows(): GGDataRow<string>[] {
  const rows: GGDataRow<string>[] = [];
  const groups = ["Cohort A", "Cohort B", "Cohort C", "Cohort D", "Cohort E"];
  const xs = [10, 20, 30, 40, 50, 60];
  let idx = 0;
  for (let g = 0; g < groups.length; g++) {
    for (let j = 0; j < xs.length; j++) {
      const x = xs[j];
      const y = 1.2 + g * 0.45 + 0.03 * x + 0.001 * g * x;
      rows.push({
        rowIndex: idx,
        x,
        y,
        color: groups[g],
        tooltipExtras: [],
        selectionId: `pdp-${idx}`
      });
      idx++;
    }
  }
  return rows;
}

function makeMultiFeatureDriftRows(): GGDataRow<string>[] {
  const rows: GGDataRow<string>[] = [];
  let idx = 0;
  // Feature 1: stable (minimal shift)
  for (let i = 0; i < 30; i++) {
    rows.push({ rowIndex: idx++, x: "Age", color: "ref", y: 20 + i, tooltipExtras: [], selectionId: `dr-${idx}` });
    rows.push({ rowIndex: idx++, x: "Age", color: "cur", y: 20.5 + i, tooltipExtras: [], selectionId: `dr-${idx}` });
  }
  // Feature 2: alert (large shift)
  for (let i = 0; i < 30; i++) {
    rows.push({ rowIndex: idx++, x: "Income", color: "ref", y: 40 + i, tooltipExtras: [], selectionId: `dr-${idx}` });
    rows.push({ rowIndex: idx++, x: "Income", color: "cur", y: 68 + i * 1.1, tooltipExtras: [], selectionId: `dr-${idx}` });
  }
  // Feature 3: moderate shift
  for (let i = 0; i < 30; i++) {
    rows.push({ rowIndex: idx++, x: "Tenure", color: "baseline", y: 10 + i * 0.5, tooltipExtras: [], selectionId: `dr-${idx}` });
    rows.push({ rowIndex: idx++, x: "Tenure", color: "current", y: 13 + i * 0.5, tooltipExtras: [], selectionId: `dr-${idx}` });
  }
  return rows;
}

function makeSingleFeatureDriftRows(): GGDataRow<string>[] {
  const rows: GGDataRow<string>[] = [];
  let idx = 0;
  for (let i = 0; i < 40; i++) {
    rows.push({ rowIndex: idx++, x: "CreditScore", color: "ref", y: 600 + i * 4, tooltipExtras: [], selectionId: `sd-${idx}` });
    rows.push({ rowIndex: idx++, x: "CreditScore", color: "cur", y: 645 + i * 4.2, tooltipExtras: [], selectionId: `sd-${idx}` });
  }
  return rows;
}

function makeAbRows(mode: "winner_b" | "futility" | "continue" = "winner_b"): GGDataRow<string>[] {
  const rows: GGDataRow<string>[] = [];
  const stepData = [
    { step: 1, va: 500, ca: 50, vb: 500, cb: mode === "winner_b" ? 72 : mode === "continue" ? 56 : 50 },
    { step: 2, va: 1000, ca: 102, vb: 1000, cb: mode === "winner_b" ? 148 : mode === "continue" ? 112 : 102 },
    { step: 3, va: 1500, ca: 151, vb: 1500, cb: mode === "winner_b" ? 225 : mode === "continue" ? 168 : 151 },
    { step: 4, va: 2000, ca: 200, vb: 2000, cb: mode === "winner_b" ? 310 : mode === "continue" ? 224 : 201 },
    { step: 5, va: 2500, ca: 252, vb: 2500, cb: mode === "winner_b" ? 390 : mode === "continue" ? 280 : 253 }
  ];
  let idx = 0;
  for (const s of stepData) {
    rows.push({ rowIndex: idx++, x: s.step, color: "Control", y: s.ca, y2: s.va, tooltipExtras: [], selectionId: `ab-${idx}` });
    rows.push({ rowIndex: idx++, x: s.step, color: "VariantB", y: s.cb, y2: s.vb, tooltipExtras: [], selectionId: `ab-${idx}` });
  }
  return rows;
}

describe("v6 MLOps Studio renderers", () => {
  let consoleErrorSpy: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    consoleErrorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
  });

  afterEach(() => {
    expect(consoleErrorSpy).not.toHaveBeenCalled();
    consoleErrorSpy.mockRestore();
  });

  const cases: Array<{
    name: string;
    render: (ctx: PanelRenderContext<string>) => PanelRenderResult;
    rows: () => GGDataRow<string>[];
    spec?: Partial<GGSpec>;
    columnLabels?: GGColumnLabels;
    expectedSelector: string;
  }> = [
    {
      name: "confusionLiftGain (confusion)",
      render: renderConfusionLiftGain,
      rows: makeMulticlassRows,
      spec: { mlopsV6: { ...DEFAULT_GG_MLOPS_V6_CONFIG, evalMode: "confusion" } },
      columnLabels: { x: "Actual", label: "Predicted" },
      expectedSelector: ".ggbi-confusion-cell"
    },
    {
      name: "confusionLiftGain (gain)",
      render: renderConfusionLiftGain,
      rows: makeBinaryEvalRows,
      spec: { mlopsV6: { ...DEFAULT_GG_MLOPS_V6_CONFIG, evalMode: "gain" } },
      columnLabels: { x: "Actual", color: "Predicted", y: "Score" },
      expectedSelector: ".ggbi-gain-curve"
    },
    {
      name: "confusionLiftGain (lift)",
      render: renderConfusionLiftGain,
      rows: makeBinaryEvalRows,
      spec: { mlopsV6: { ...DEFAULT_GG_MLOPS_V6_CONFIG, evalMode: "lift" } },
      columnLabels: { x: "Actual", color: "Predicted", y: "Score" },
      expectedSelector: ".ggbi-lift-bar"
    },
    {
      name: "pdpIcePlot (raw)",
      render: renderPdpIcePlot,
      rows: makePdpIceRows,
      spec: { mlopsV6: { ...DEFAULT_GG_MLOPS_V6_CONFIG, iceCentered: false } },
      columnLabels: { x: "Age", y: "Risk Score", color: "Cohort" },
      expectedSelector: ".ggbi-pdp-curve"
    },
    {
      name: "pdpIcePlot (centered)",
      render: renderPdpIcePlot,
      rows: makePdpIceRows,
      spec: { mlopsV6: { ...DEFAULT_GG_MLOPS_V6_CONFIG, iceCentered: true } },
      columnLabels: { x: "Age", y: "Risk Score", color: "Cohort" },
      expectedSelector: ".ggbi-pdp-zero-line"
    },
    {
      name: "driftPsiMonitor (multi-feature)",
      render: renderDriftPsiMonitor,
      rows: makeMultiFeatureDriftRows,
      columnLabels: { x: "Feature", y: "Value", color: "Split" },
      expectedSelector: ".ggbi-drift-bar"
    },
    {
      name: "driftPsiMonitor (single-feature)",
      render: renderDriftPsiMonitor,
      rows: makeSingleFeatureDriftRows,
      columnLabels: { x: "Feature", y: "Value", color: "Split" },
      expectedSelector: ".ggbi-drift-ref-bar"
    },
    {
      name: "abSequentialTest",
      render: renderAbSequentialTest,
      rows: () => makeAbRows("winner_b"),
      columnLabels: { x: "Day", color: "Variant", y: "Conversions", y2: "Visitors" },
      expectedSelector: ".ggbi-ab-z-line"
    }
  ];

  for (const tc of cases) {
    describe(tc.name, () => {
      for (const vp of VIEWPORTS) {
        it(`renders cleanly at ${vp.width}x${vp.height} with interactive marks and zero NaN`, () => {
          const { ctx, svg } = makePanelContext({
            viewport: vp,
            rows: tc.rows(),
            spec: tc.spec,
            columnLabels: tc.columnLabels,
            clipId: `${tc.name.replace(/\W+/g, "-")}-${vp.width}x${vp.height}`
          });
          const res = tc.render(ctx);
          expect(res.renderMode).toBe("svg");
          expect(res.markCount).toBeGreaterThan(0);
          expect(svg.querySelector(tc.expectedSelector)).not.toBeNull();
          expect(svg.querySelectorAll(".ggbi-mark").length).toBeGreaterThan(0);
          assertNoNaNAttrs(svg);
        });
      }

      it("renders empty state cleanly with zero marks and zero NaN", () => {
        const { ctx, svg } = makePanelContext({
          viewport: { width: 800, height: 500 },
          rows: [],
          spec: tc.spec,
          columnLabels: tc.columnLabels,
          clipId: `${tc.name.replace(/\W+/g, "-")}-empty`
        });
        const res = tc.render(ctx);
        expect(res.renderMode).toBe("svg");
        expect(res.markCount).toBe(0);
        expect(res.visibleLabelCount).toBe(0);
        expect(svg.querySelector(".ggbi-empty-state")).not.toBeNull();
        assertNoNaNAttrs(svg);
      });

      it("renders High Contrast mode with zero NaN", () => {
        const { ctx, svg } = makePanelContext({
          viewport: { width: 800, height: 500 },
          rows: tc.rows(),
          spec: tc.spec,
          columnLabels: tc.columnLabels,
          highContrast: HC_PALETTE,
          clipId: `${tc.name.replace(/\W+/g, "-")}-hc`
        });
        const res = tc.render(ctx);
        expect(res.renderMode).toBe("svg");
        expect(res.markCount).toBeGreaterThan(0);
        expect(svg.querySelector(tc.expectedSelector)).not.toBeNull();
        assertNoNaNAttrs(svg);
      });
    });
  }

  it("confusionLiftGain renders diagonal highlights, Accuracy/F1/kappa badge, KS marker, and Lift 1.0x baseline", () => {
    const cm = makePanelContext({
      viewport: { width: 800, height: 500 },
      rows: makeMulticlassRows(),
      spec: { mlopsV6: { ...DEFAULT_GG_MLOPS_V6_CONFIG, evalMode: "confusion" } }
    });
    renderConfusionLiftGain(cm.ctx);
    expect(cm.svg.querySelectorAll(".ggbi-confusion-diag").length).toBe(3);
    const cmBadge = cm.svg.querySelector(".ggbi-confusion-badge")?.textContent ?? "";
    expect(cmBadge).toContain("Accuracy");
    expect(cmBadge).toContain("Macro F1");
    expect(cmBadge).toContain("κ");

    const gain = makePanelContext({
      viewport: { width: 800, height: 500 },
      rows: makeBinaryEvalRows(),
      spec: {
        mlopsV6: { ...DEFAULT_GG_MLOPS_V6_CONFIG, evalMode: "gain" },
        styling: { ...DEFAULT_GG_SPEC.styling!, refLineY: 80, refLineYLabel: "Target 80%" }
      }
    });
    renderConfusionLiftGain(gain.ctx);
    expect(gain.svg.querySelector(".ggbi-gain-baseline")).not.toBeNull();
    expect(gain.svg.querySelector(".ggbi-gain-ks-marker")).not.toBeNull();
    expect(gain.svg.querySelector(".ggbi-custom-ref-y")).not.toBeNull();
    const gainBadge = gain.svg.querySelector(".ggbi-gain-badge")?.textContent ?? "";
    expect(gainBadge).toContain("KS");
    expect(gainBadge).toContain("AUC");

    const lift = makePanelContext({
      viewport: { width: 800, height: 500 },
      rows: makeBinaryEvalRows(),
      spec: { mlopsV6: { ...DEFAULT_GG_MLOPS_V6_CONFIG, evalMode: "lift" } }
    });
    renderConfusionLiftGain(lift.ctx);
    expect(lift.svg.querySelector(".ggbi-lift-baseline")).not.toBeNull();
    expect(lift.svg.querySelectorAll(".ggbi-lift-bar").length).toBeGreaterThanOrEqual(5);

    assertNoNaNAttrs(cm.svg);
    assertNoNaNAttrs(gain.svg);
    assertNoNaNAttrs(lift.svg);
  });

  it("pdpIcePlot draws ICE curves, SD ribbon, PDP markers, custom ref line, and supports click interactivity", () => {
    const callbacks = makeCallbacks(true);
    const { ctx, svg } = makePanelContext({
      viewport: { width: 800, height: 500 },
      rows: makePdpIceRows(),
      spec: {
        mlopsV6: { ...DEFAULT_GG_MLOPS_V6_CONFIG, iceCentered: true },
        styling: { ...DEFAULT_GG_SPEC.styling!, refLineX: 35, refLineXLabel: "Split" }
      },
      callbacks
    });
    renderPdpIcePlot(ctx);
    expect(svg.querySelectorAll(".ggbi-ice-curve").length).toBe(5);
    expect(svg.querySelector(".ggbi-pdp-sd-band")).not.toBeNull();
    expect(svg.querySelectorAll(".ggbi-pdp-point").length).toBe(6);
    expect(svg.querySelector(".ggbi-custom-ref-x")).not.toBeNull();
    const pdpBadge = svg.querySelector(".ggbi-pdp-badge")?.textContent ?? "";
    expect(pdpBadge).toContain("Centered");

    const dot = svg.querySelector(".ggbi-pdp-point") as SVGElement;
    dot.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    expect(callbacks.onSelect).toHaveBeenCalledTimes(1);
    assertNoNaNAttrs(svg);
  });

  it("driftPsiMonitor draws threshold lines, status glyphs, and single-feature density overlay", () => {
    const multi = makePanelContext({
      viewport: { width: 800, height: 500 },
      rows: makeMultiFeatureDriftRows(),
      spec: {
        mlopsV6: { ...DEFAULT_GG_MLOPS_V6_CONFIG, psiWarnThreshold: 0.1, psiAlertThreshold: 0.25 }
      }
    });
    renderDriftPsiMonitor(multi.ctx);
    expect(multi.svg.querySelector(".ggbi-drift-warn-line")).not.toBeNull();
    expect(multi.svg.querySelector(".ggbi-drift-alert-line")).not.toBeNull();
    const glyphs = Array.from(multi.svg.querySelectorAll(".ggbi-drift-status-glyph")).map((n) => n.textContent ?? "");
    expect(glyphs.length).toBe(3);
    expect(glyphs.some((g) => g.includes("✓") || g.includes("⚠") || g.includes("✖"))).toBe(true);
    expect(multi.svg.querySelector(".ggbi-drift-badge")?.textContent ?? "").toContain("KS");

    const single = makePanelContext({
      viewport: { width: 800, height: 500 },
      rows: makeSingleFeatureDriftRows()
    });
    renderDriftPsiMonitor(single.ctx);
    expect(single.svg.querySelectorAll(".ggbi-drift-ref-bar").length).toBeGreaterThan(0);
    expect(single.svg.querySelectorAll(".ggbi-drift-cur-bar").length).toBeGreaterThan(0);
    const singleBadge = single.svg.querySelector(".ggbi-drift-badge")?.textContent ?? "";
    expect(singleBadge).toContain("PSI");
    expect(singleBadge).toContain("KS");

    assertNoNaNAttrs(multi.svg);
    assertNoNaNAttrs(single.svg);
  });

  it("abSequentialTest draws OBF bounds, significance zones, and reports WINNER B vs FUTILITY", () => {
    const win = makePanelContext({
      viewport: { width: 800, height: 500 },
      rows: makeAbRows("winner_b"),
      spec: {
        mlopsV6: { ...DEFAULT_GG_MLOPS_V6_CONFIG, abAlpha: 0.05 },
        styling: { ...DEFAULT_GG_SPEC.styling!, refLineY: 1.96, refLineYLabel: "Fixed 1.96" }
      }
    });
    renderAbSequentialTest(win.ctx);
    expect(win.svg.querySelector(".ggbi-ab-bound-upper")).not.toBeNull();
    expect(win.svg.querySelector(".ggbi-ab-bound-lower")).not.toBeNull();
    expect(win.svg.querySelector(".ggbi-ab-sig-zone-upper")).not.toBeNull();
    expect(win.svg.querySelector(".ggbi-ab-sig-zone-lower")).not.toBeNull();
    expect(win.svg.querySelector(".ggbi-custom-ref-y")).not.toBeNull();
    const winBadge = win.svg.querySelector(".ggbi-ab-decision-badge")?.textContent ?? "";
    expect(winBadge).toContain("WINNER B");
    expect(winBadge).toContain("p < 0.0001");

    const cont = makePanelContext({
      viewport: { width: 800, height: 500 },
      rows: makeAbRows("continue"),
      spec: { mlopsV6: { ...DEFAULT_GG_MLOPS_V6_CONFIG, abAlpha: 0.05 } }
    });
    renderAbSequentialTest(cont.ctx);
    const contBadge = cont.svg.querySelector(".ggbi-ab-decision-badge")?.textContent ?? "";
    expect(contBadge).toContain("CONTINUE");

    const fut = makePanelContext({
      viewport: { width: 800, height: 500 },
      rows: makeAbRows("futility"),
      spec: { mlopsV6: { ...DEFAULT_GG_MLOPS_V6_CONFIG, abAlpha: 0.05 } }
    });
    renderAbSequentialTest(fut.ctx);
    const futBadge = fut.svg.querySelector(".ggbi-ab-decision-badge")?.textContent ?? "";
    expect(futBadge).toContain("FUTILITY");

    assertNoNaNAttrs(win.svg);
    assertNoNaNAttrs(cont.svg);
    assertNoNaNAttrs(fut.svg);
  });
});
