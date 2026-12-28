// @vitest-environment jsdom
import {
  DEFAULT_GG_RELIABILITY_V5_CONFIG,
  DEFAULT_GG_SPEC,
  resolveTheme,
  type GGDataRow,
  type GGSpec,
  type GGViewport,
  type HighContrastPalette
} from "@ggbi/core";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { renderGanttCpm } from "../src/renderers/ganttCpm";
import { renderLorenzPareto } from "../src/renderers/lorenzPareto";
import { renderPolarWindRose } from "../src/renderers/polarWindRose";
import { renderTernaryDiagram } from "../src/renderers/ternaryDiagram";
import type {
  GGColumnLabels,
  PanelRenderContext,
  PanelRenderResult,
  RenderChartCallbacks
} from "../src/renderers/types";
import { renderWeibullReliability } from "../src/renderers/weibullReliability";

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
  const { viewport, rows, columnLabels = {}, highContrast, clipId = "test-clip" } = opts;
  const spec: GGSpec = {
    ...DEFAULT_GG_SPEC,
    ...opts.spec,
    reliabilityV5: {
      ...DEFAULT_GG_RELIABILITY_V5_CONFIG,
      ...opts.spec?.reliabilityV5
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

function makeWeibullRows(): GGDataRow<string>[] {
  const data: Array<[number, number]> = [
    [120, 1],
    [185, 1],
    [240, 0],
    [310, 1],
    [405, 1],
    [490, 0],
    [560, 1],
    [640, 1],
    [720, 1],
    [850, 0],
    [910, 1],
    [1080, 1]
  ];
  return data.map(([t, ev], i) => ({
    rowIndex: i,
    x: t,
    y2: ev,
    label: `Unit-${i + 1}`,
    tooltipExtras: [],
    selectionId: `wb-${i}`
  }));
}

function makeParetoRows(): GGDataRow<string>[] {
  const items: Array<[string, number]> = [
    ["Seal Leak", 420],
    ["Bearing Wear", 290],
    ["Sensor Drift", 145],
    ["Valve Jam", 80],
    ["Wiring Fault", 42],
    ["Cosmetic Dent", 18],
    ["Label Peel", 5]
  ];
  return items.map(([cat, val], i) => ({
    rowIndex: i,
    x: cat,
    y: val,
    tooltipExtras: [],
    selectionId: `par-${i}`
  }));
}

function makeTernaryRows(): GGDataRow<string>[] {
  const pts: Array<[number, number, number, string, string, number]> = [
    [60, 25, 15, "Mix A", "Batch 1", 10],
    [20, 60, 20, "Mix B", "Batch 1", 22],
    [15, 25, 60, "Mix C", "Batch 2", 35],
    [33, 33, 34, "Center", "Batch 2", 18],
    [50, 45, 5, "Edge AB", "Batch 3", 12],
    [10, 10, 80, "High C", "Batch 3", 28]
  ];
  return pts.map(([a, b, c, label, group, size], i) => ({
    rowIndex: i,
    x: a,
    y: b,
    y2: c,
    label,
    color: group,
    size,
    tooltipExtras: [],
    selectionId: `ter-${i}`
  }));
}

function makeGanttRows(): GGDataRow<string>[] {
  return [
    {
      rowIndex: 0,
      x: "A",
      y: 4,
      color: "Design",
      tooltipExtras: [],
      selectionId: "g-0"
    },
    {
      rowIndex: 1,
      x: "B",
      y: 6,
      color: "Build",
      tooltipExtras: [{ displayName: "depends", value: "A" }],
      selectionId: "g-1"
    },
    {
      rowIndex: 2,
      x: "C",
      y: 2,
      color: "QA",
      tooltipExtras: [{ displayName: "predecessor", value: "A" }],
      selectionId: "g-2"
    },
    {
      rowIndex: 3,
      x: "D",
      y: 3,
      color: "Release",
      facetCol: "B,C",
      tooltipExtras: [],
      selectionId: "g-3"
    },
    {
      rowIndex: 4,
      x: "M1",
      y: 0,
      color: "Milestone",
      tooltipExtras: [{ displayName: "dependsOn", value: "D" }],
      selectionId: "g-4"
    }
  ];
}

function makePolarRows(): GGDataRow<string>[] {
  const samples: Array<[number, number, string]> = [
    [15, 8, "Day"],
    [22, 12, "Day"],
    [35, 10, "Night"],
    [42, 6, "Day"],
    [95, 4, "Night"],
    [140, 2, "Day"],
    [210, 3, "Night"],
    [350, 9, "Day"],
    [355, 7, "Night"]
  ];
  return samples.map(([deg, mag, grp], i) => ({
    rowIndex: i,
    x: deg,
    y: mag,
    color: grp,
    tooltipExtras: [],
    selectionId: `pol-${i}`
  }));
}

describe("v5 reliability & operations renderers", () => {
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
      name: "weibullReliability",
      render: renderWeibullReliability,
      rows: makeWeibullRows,
      spec: { reliabilityV5: { ...DEFAULT_GG_RELIABILITY_V5_CONFIG, weibullConfidence: 0.95 } },
      columnLabels: { x: "Hours", y2: "Failed" },
      expectedSelector: ".ggbi-weibull-fit"
    },
    {
      name: "lorenzPareto (pareto mode)",
      render: renderLorenzPareto,
      rows: makeParetoRows,
      spec: { reliabilityV5: { ...DEFAULT_GG_RELIABILITY_V5_CONFIG, paretoMode: "pareto", paretoThresholdPct: 80 } },
      columnLabels: { x: "Defect", y: "Count" },
      expectedSelector: ".ggbi-pareto-bar"
    },
    {
      name: "lorenzPareto (lorenz mode)",
      render: renderLorenzPareto,
      rows: makeParetoRows,
      spec: { reliabilityV5: { ...DEFAULT_GG_RELIABILITY_V5_CONFIG, paretoMode: "lorenz" } },
      columnLabels: { y: "Count" },
      expectedSelector: ".ggbi-lorenz-curve"
    },
    {
      name: "ternaryDiagram",
      render: renderTernaryDiagram,
      rows: makeTernaryRows,
      columnLabels: { x: "Sand", y: "Silt", y2: "Clay" },
      expectedSelector: ".ggbi-ternary-point"
    },
    {
      name: "ganttCpm",
      render: renderGanttCpm,
      rows: makeGanttRows,
      columnLabels: { x: "Task", y: "Days" },
      expectedSelector: ".ggbi-gantt-bar"
    },
    {
      name: "polarWindRose",
      render: renderPolarWindRose,
      rows: makePolarRows,
      spec: { reliabilityV5: { ...DEFAULT_GG_RELIABILITY_V5_CONFIG, polarBins: 12 } },
      columnLabels: { x: "Heading", y: "Wind Speed", color: "Shift" },
      expectedSelector: ".ggbi-polar-wedge"
    }
  ];

  for (const tc of cases) {
    describe(tc.name, () => {
      for (const vp of VIEWPORTS) {
        it(`renders cleanly at ${vp.width}x${vp.height} with zero NaN attributes`, () => {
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
          assertNoNaNAttrs(svg);
        });
      }

      it("renders empty state cleanly with zero marks and zero NaN attributes", () => {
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

      it("renders High Contrast mode with zero NaN attributes", () => {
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

  it("weibullReliability renders KPI badge, CI band, censored ticks, and supports y=time fallback", () => {
    const yTimeRows: GGDataRow<string>[] = makeWeibullRows().map((r) => ({
      ...r,
      x: r.label ?? null,
      y: typeof r.x === "number" ? r.x : null
    }));
    const { ctx, svg } = makePanelContext({
      viewport: { width: 800, height: 500 },
      rows: yTimeRows,
      columnLabels: { y: "TTF" }
    });
    const res = renderWeibullReliability(ctx);
    expect(res.markCount).toBeGreaterThan(10);
    expect(svg.querySelector(".ggbi-weibull-ci-band")).not.toBeNull();
    expect(svg.querySelectorAll(".ggbi-weibull-censored").length).toBe(3);
    expect(svg.querySelectorAll(".ggbi-weibull-point").length).toBe(9);
    const badgeText = svg.querySelector(".ggbi-weibull-kpi-badge")?.textContent ?? "";
    expect(badgeText).toContain("β");
    expect(badgeText).toContain("η");
    expect(badgeText).toContain("B10");
    expect(badgeText).toContain("B50");
    expect(badgeText).toContain("MTTF");
    assertNoNaNAttrs(svg);
  });

  it("weibullReliability handles all-censored rows as empty state without throwing", () => {
    const censoredOnly: GGDataRow<string>[] = [10, 20, 30].map((t, i) => ({
      rowIndex: i,
      x: t,
      y2: 0,
      tooltipExtras: [],
      selectionId: `c-${i}`
    }));
    const { ctx, svg } = makePanelContext({
      viewport: { width: 800, height: 500 },
      rows: censoredOnly
    });
    const res = renderWeibullReliability(ctx);
    expect(res.markCount).toBe(0);
    expect(svg.querySelector(".ggbi-empty-state")).not.toBeNull();
    assertNoNaNAttrs(svg);
  });

  it("lorenzPareto shows ABC tier classes, cumulative line, cutoff marker, and Gini badge", () => {
    const paretoCtx = makePanelContext({
      viewport: { width: 800, height: 500 },
      rows: makeParetoRows(),
      spec: { reliabilityV5: { ...DEFAULT_GG_RELIABILITY_V5_CONFIG, paretoMode: "pareto", paretoThresholdPct: 80 } }
    });
    renderLorenzPareto(paretoCtx.ctx);
    expect(paretoCtx.svg.querySelector(".ggbi-pareto-cum-line")).not.toBeNull();
    expect(paretoCtx.svg.querySelector(".ggbi-pareto-cutoff")).not.toBeNull();
    expect(paretoCtx.svg.querySelector(".ggbi-pareto-tier-a")).not.toBeNull();
    expect(paretoCtx.svg.querySelector(".ggbi-pareto-cutoff-label")?.textContent).toContain("80%");
    assertNoNaNAttrs(paretoCtx.svg);

    const lorenzCtx = makePanelContext({
      viewport: { width: 800, height: 500 },
      rows: makeParetoRows(),
      spec: { reliabilityV5: { ...DEFAULT_GG_RELIABILITY_V5_CONFIG, paretoMode: "lorenz" } }
    });
    renderLorenzPareto(lorenzCtx.ctx);
    expect(lorenzCtx.svg.querySelector(".ggbi-lorenz-equality")).not.toBeNull();
    expect(lorenzCtx.svg.querySelector(".ggbi-lorenz-gini-area")).not.toBeNull();
    expect(lorenzCtx.svg.querySelector(".ggbi-lorenz-gini-badge")?.textContent).toContain("Gini =");
    assertNoNaNAttrs(lorenzCtx.svg);
  });

  it("ternaryDiagram renders 20/40/60/80% gridlines (12 lines) and custom vertex labels", () => {
    const { ctx, svg } = makePanelContext({
      viewport: { width: 800, height: 500 },
      rows: makeTernaryRows(),
      columnLabels: { x: "Sand", y: "Silt", y2: "Clay" }
    });
    renderTernaryDiagram(ctx);
    expect(svg.querySelector(".ggbi-ternary-frame")).not.toBeNull();
    expect(svg.querySelectorAll(".ggbi-ternary-grid").length).toBe(12);
    const vertexLabels = Array.from(svg.querySelectorAll(".ggbi-ternary-vertex-label")).map((n) => n.textContent);
    expect(vertexLabels).toEqual(["Sand", "Silt", "Clay"]);
    assertNoNaNAttrs(svg);
  });

  it("ganttCpm renders critical path bars, slack whiskers, milestone diamonds, dependency arrows, and label deps", () => {
    const { ctx, svg } = makePanelContext({
      viewport: { width: 800, height: 500 },
      rows: makeGanttRows()
    });
    renderGanttCpm(ctx);
    expect(svg.querySelectorAll(".ggbi-gantt-critical").length).toBeGreaterThanOrEqual(3);
    expect(svg.querySelectorAll(".ggbi-gantt-slack").length).toBeGreaterThanOrEqual(1);
    expect(svg.querySelectorAll(".ggbi-gantt-milestone").length).toBe(1);
    expect(svg.querySelectorAll(".ggbi-gantt-edge").length).toBe(5);
    expect(svg.querySelector(".ggbi-gantt-duration-badge")?.textContent).toContain("Total: 13");
    assertNoNaNAttrs(svg);

    // Cycle detection safety check + dependsOn via row.label
    const cycleRows: GGDataRow<string>[] = [
      { rowIndex: 0, x: "T1", y: 3, label: "T2", tooltipExtras: [], selectionId: "cy-0" },
      { rowIndex: 1, x: "T2", y: 4, label: "T1", tooltipExtras: [], selectionId: "cy-1" }
    ];
    const cycleCtx = makePanelContext({ viewport: { width: 800, height: 500 }, rows: cycleRows });
    renderGanttCpm(cycleCtx.ctx);
    expect(cycleCtx.svg.querySelector(".ggbi-gantt-duration-badge")?.textContent).toContain("Cycle");
    assertNoNaNAttrs(cycleCtx.svg);
  });

  it("polarWindRose renders cardinal labels, mean angle vector, Rayleigh readout, and respects allowInteractions", () => {
    const callbacks = makeCallbacks(true);
    const { ctx, svg } = makePanelContext({
      viewport: { width: 800, height: 500 },
      rows: makePolarRows(),
      spec: { reliabilityV5: { ...DEFAULT_GG_RELIABILITY_V5_CONFIG, polarBins: 8 } },
      callbacks
    });
    renderPolarWindRose(ctx);
    const cardinals = Array.from(svg.querySelectorAll(".ggbi-polar-cardinal")).map((n) => n.textContent);
    expect(cardinals).toEqual(["N 0°", "E 90°", "S 180°", "W 270°"]);
    expect(svg.querySelector(".ggbi-polar-mean-arrow")).not.toBeNull();
    const rayleighText = svg.querySelector(".ggbi-polar-rayleigh-badge")?.textContent ?? "";
    expect(rayleighText).toContain("R̄");
    expect(rayleighText).toMatch(/p\s*[=<]/);
    expect(rayleighText).toContain("8 bins");

    // Keyboard & click interactivity check
    const firstWedge = svg.querySelector(".ggbi-polar-wedge") as SVGElement;
    expect(firstWedge.getAttribute("tabindex")).toBe("0");
    firstWedge.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    expect(callbacks.onSelect).toHaveBeenCalledTimes(1);

    // allowInteractions = false removes tabindex
    const nonIntCtx = makePanelContext({
      viewport: { width: 800, height: 500 },
      rows: makePolarRows(),
      callbacks: makeCallbacks(false)
    });
    renderPolarWindRose(nonIntCtx.ctx);
    const niWedge = nonIntCtx.svg.querySelector(".ggbi-polar-wedge") as SVGElement;
    expect(niWedge.getAttribute("tabindex")).toBeNull();
    assertNoNaNAttrs(svg);
    assertNoNaNAttrs(nonIntCtx.svg);
  });
});
