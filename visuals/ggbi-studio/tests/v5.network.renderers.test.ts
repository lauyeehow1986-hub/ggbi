// @vitest-environment jsdom
import {
  DEFAULT_GG_NETWORK_V5_CONFIG,
  DEFAULT_GG_SPEC,
  resolveTheme,
  type GGDataRow,
  type GGSpec,
  type HighContrastPalette
} from "@ggbi/core";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { renderCausalDag } from "../src/renderers/causalDag";
import { renderCohortRetention } from "../src/renderers/cohortRetention";
import { renderHexTileCartogram } from "../src/renderers/hexTileCartogram";
import { renderMarimekkoMekko } from "../src/renderers/marimekkoMekko";
import { renderNetworkGraph } from "../src/renderers/networkGraph";
import { renderStlAcfTimeseries } from "../src/renderers/stlAcfTimeseries";
import { elSvg } from "../src/renderers/svgHelpers";
import type { PanelRenderContext, PanelRenderResult, RenderChartCallbacks } from "../src/renderers/types";

const VIEWPORTS = [
  { width: 300, height: 200 },
  { width: 800, height: 500 },
  { width: 1600, height: 900 }
] as const;

const HC_PALETTE: HighContrastPalette = {
  isHighContrast: true,
  background: "#000000",
  foreground: "#FFFFFF",
  hyperlink: "#FFFF00",
  good: "#00FF00",
  bad: "#FF00FF"
};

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

function makeContext(opts: {
  viewport: { width: number; height: number };
  rows: GGDataRow<string>[];
  spec?: Partial<GGSpec>;
  columnLabels?: PanelRenderContext<string>["columnLabels"];
  highContrast?: HighContrastPalette;
  callbacks?: RenderChartCallbacks<string>;
}): { ctx: PanelRenderContext<string>; svg: SVGSVGElement; container: HTMLDivElement } {
  const container = document.createElement("div");
  const svg = elSvg("svg", {
    width: opts.viewport.width,
    height: opts.viewport.height
  });
  const defs = elSvg("defs");
  const panelGroup = elSvg("g", { class: "ggbi-panel" });
  svg.appendChild(defs);
  svg.appendChild(panelGroup);
  container.appendChild(svg);

  const spec: GGSpec = {
    ...DEFAULT_GG_SPEC,
    ...opts.spec,
    networkV5: {
      ...DEFAULT_GG_NETWORK_V5_CONFIG,
      ...(opts.spec?.networkV5 ?? {})
    }
  };
  const theme = resolveTheme(spec.theme, opts.highContrast);

  const ctx: PanelRenderContext<string> = {
    svg,
    panelGroup,
    defs,
    container,
    viewport: opts.viewport,
    panelRect: {
      x: 0,
      y: 0,
      width: opts.viewport.width,
      height: opts.viewport.height
    },
    panelId: "p0",
    panelIndex: 0,
    panelCount: 1,
    rows: opts.rows,
    spec,
    theme,
    columnLabels: opts.columnLabels ?? {},
    highContrast: opts.highContrast,
    canvasThreshold: 2500,
    canvasCtx: null,
    ensureCanvas: () => null,
    xDomain: [0, 1],
    yDomain: [0, 1],
    callbacks: opts.callbacks ?? makeCallbacks(),
    clipId: "clip-p0"
  };

  return { ctx, svg, container };
}

function assertNoNaNAttrs(svg: SVGSVGElement): void {
  const elements = [svg, ...Array.from(svg.querySelectorAll("*"))];
  for (const el of elements) {
    for (const attr of Array.from(el.attributes)) {
      expect(
        attr.value,
        `Found NaN/Infinity in <${el.tagName} ${attr.name}="${attr.value}">`
      ).not.toMatch(/\b(NaN|Infinity|-Infinity)\b/);
    }
  }
}

function makeNetworkRows(): GGDataRow<string>[] {
  const edges: Array<[string, string, number]> = [
    ["Auth", "Gateway", 8],
    ["Gateway", "Orders", 12],
    ["Gateway", "Billing", 6],
    ["Orders", "Inventory", 9],
    ["Orders", "Shipping", 7],
    ["Billing", "Ledger", 10],
    ["Ledger", "Audit", 4],
    ["Inventory", "Shipping", 5],
    ["Auth", "Audit", 2],
    ["Shipping", "Shipping", 1]
  ];
  return edges.map(([source, target, weight], i) => ({
    rowIndex: i,
    x: source,
    color: target,
    y: weight,
    tooltipExtras: [],
    selectionId: `net-${i}`
  }));
}

function makeDagRows(includeCycle = false): GGDataRow<string>[] {
  const edges: Array<[string, string, number]> = [
    ["Age", "Smoking", 0.32],
    ["Age", "CVD", 0.45],
    ["Smoking", "Tar", 0.78],
    ["Tar", "CVD", 0.54],
    ["Smoking", "CVD", 0.25],
    ["Exercise", "CVD", -0.38]
  ];
  if (includeCycle) {
    edges.push(["CVD", "Smoking", 0.15]);
  }
  return edges.map(([source, target, weight], i) => ({
    rowIndex: i,
    x: source,
    color: target,
    y: weight,
    tooltipExtras: [],
    selectionId: `dag-${i}`
  }));
}

function makeMarimekkoRows(): GGDataRow<string>[] {
  const data: Array<[string, string, number]> = [
    ["APAC", "Cloud", 120],
    ["APAC", "On-Prem", 60],
    ["APAC", "Edge", 30],
    ["EMEA", "Cloud", 95],
    ["EMEA", "On-Prem", 55],
    ["EMEA", "Edge", 20],
    ["AMER", "Cloud", 180],
    ["AMER", "On-Prem", 80],
    ["AMER", "Edge", 50],
    ["LATAM", "Cloud", 45],
    ["LATAM", "On-Prem", 25]
  ];
  return data.map(([col, seg, val], i) => ({
    rowIndex: i,
    x: col,
    color: seg,
    y: val,
    tooltipExtras: [],
    selectionId: `mk-${i}`
  }));
}

function makeTimeSeriesRows(): GGDataRow<string>[] {
  const rows: GGDataRow<string>[] = [];
  for (let i = 0; i < 36; i++) {
    const trend = 100 + i * 2.1;
    const seasonal = 14 * Math.sin((2 * Math.PI * i) / 12);
    const noise = ((i * 7) % 5) - 2;
    rows.push({
      rowIndex: i,
      x: `M${String(i + 1).padStart(2, "0")}`,
      y: Number((trend + seasonal + noise).toFixed(2)),
      tooltipExtras: [],
      selectionId: `ts-${i}`
    });
  }
  return rows;
}

function makeCohortRows(): GGDataRow<string>[] {
  const cohorts = [
    { name: "2025-Q1", vals: [500, 390, 320, 275, 240] },
    { name: "2025-Q2", vals: [620, 465, 372, 310] },
    { name: "2025-Q3", vals: [580, 435, 360] },
    { name: "2025-Q4", vals: [710, 560] }
  ];
  const rows: GGDataRow<string>[] = [];
  let idx = 0;
  for (const c of cohorts) {
    c.vals.forEach((v, p) => {
      rows.push({
        rowIndex: idx++,
        color: c.name,
        x: `M${p}`,
        y: v,
        tooltipExtras: [],
        selectionId: `coh-${idx}`
      });
    });
  }
  return rows;
}

function makeUsHexRows(): GGDataRow<string>[] {
  const pairs: Array<[string, number]> = [
    ["CA", 92.4], ["TX", 78.1], ["NY", 88.6], ["FL", 67.3],
    ["WA", 84.2], ["IL", 71.5], ["MA", 95.0], ["CO", 81.9],
    ["GA", 62.0], ["OH", 58.4], ["NC", 69.8], ["AZ", 64.7]
  ];
  return pairs.map(([region, value], i) => ({
    rowIndex: i,
    x: region,
    y: value,
    tooltipExtras: [],
    selectionId: `us-${i}`
  }));
}

function makeSgHexRows(): GGDataRow<string>[] {
  const pairs: Array<[string, number]> = [
    ["Tampines", 88], ["Bedok", 76], ["Woodlands", 64],
    ["Jurong East", 82], ["Orchard", 94], ["Punggol", 71]
  ];
  return pairs.map(([region, value], i) => ({
    rowIndex: i,
    x: region,
    y: value,
    tooltipExtras: [],
    selectionId: `sg-${i}`
  }));
}

function makeWorldHexRows(): GGDataRow<string>[] {
  const pairs: Array<[string, number]> = [
    ["SGP", 96], ["JPN", 89], ["USA", 85], ["DEU", 81],
    ["GBR", 78], ["AUS", 83], ["BRA", 59]
  ];
  return pairs.map(([region, value], i) => ({
    rowIndex: i,
    x: region,
    y: value,
    tooltipExtras: [],
    selectionId: `wd-${i}`
  }));
}

interface RendererCase {
  name: string;
  render: (ctx: PanelRenderContext<string>) => PanelRenderResult;
  rows: () => GGDataRow<string>[];
  expectedSelector: string;
  columnLabels: PanelRenderContext<string>["columnLabels"];
  spec?: Partial<GGSpec>;
}

const CASES: RendererCase[] = [
  {
    name: "networkGraph",
    render: renderNetworkGraph,
    rows: makeNetworkRows,
    expectedSelector: ".ggbi-network-node",
    columnLabels: { x: "Source", color: "Target", y: "Weight" }
  },
  {
    name: "causalDag",
    render: renderCausalDag,
    rows: () => makeDagRows(false),
    expectedSelector: ".ggbi-dag-node",
    columnLabels: { x: "Cause", color: "Effect", y: "Beta" }
  },
  {
    name: "marimekkoMekko",
    render: renderMarimekkoMekko,
    rows: makeMarimekkoRows,
    expectedSelector: ".ggbi-mekko-rect",
    columnLabels: { x: "Region", color: "Product", y: "Revenue" }
  },
  {
    name: "stlAcfTimeseries (STL)",
    render: renderStlAcfTimeseries,
    rows: makeTimeSeriesRows,
    expectedSelector: ".ggbi-stl-panel",
    columnLabels: { x: "Month", y: "Demand" },
    spec: { networkV5: { ...DEFAULT_GG_NETWORK_V5_CONFIG, stlMode: "stl", stlPeriod: 12 } }
  },
  {
    name: "stlAcfTimeseries (ACF/PACF)",
    render: renderStlAcfTimeseries,
    rows: makeTimeSeriesRows,
    expectedSelector: ".ggbi-acf-bar",
    columnLabels: { x: "Month", y: "Demand" },
    spec: { networkV5: { ...DEFAULT_GG_NETWORK_V5_CONFIG, stlMode: "acf_pacf" } }
  },
  {
    name: "cohortRetention",
    render: renderCohortRetention,
    rows: makeCohortRows,
    expectedSelector: ".ggbi-cohort-cell",
    columnLabels: { x: "Period", color: "Cohort", y: "Users" }
  },
  {
    name: "hexTileCartogram",
    render: renderHexTileCartogram,
    rows: makeUsHexRows,
    expectedSelector: ".ggbi-hex-tile",
    columnLabels: { x: "State", y: "Score" }
  }
];

describe("v5 Network, Causal & Time-Series Studio Renderers", () => {
  let consoleErrorSpy: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    consoleErrorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
  });

  afterEach(() => {
    expect(consoleErrorSpy).not.toHaveBeenCalled();
    consoleErrorSpy.mockRestore();
  });

  for (const tc of CASES) {
    for (const vp of VIEWPORTS) {
      it(`renders ${tc.name} at ${vp.width}x${vp.height} with zero NaN SVG attrs`, () => {
        const { ctx, svg } = makeContext({
          viewport: vp,
          rows: tc.rows(),
          columnLabels: tc.columnLabels,
          spec: tc.spec
        });
        const res = tc.render(ctx);
        expect(res.renderMode).toBe("svg");
        expect(res.markCount).toBeGreaterThan(0);
        expect(svg.querySelector(tc.expectedSelector)).not.toBeNull();
        assertNoNaNAttrs(svg);
      });
    }

    it(`renders ${tc.name} cleanly in High Contrast mode`, () => {
      const { ctx, svg } = makeContext({
        viewport: { width: 800, height: 500 },
        rows: tc.rows(),
        columnLabels: tc.columnLabels,
        spec: tc.spec,
        highContrast: HC_PALETTE
      });
      const res = tc.render(ctx);
      expect(res.markCount).toBeGreaterThan(0);
      expect(svg.querySelector(tc.expectedSelector)).not.toBeNull();
      expect(svg.querySelector(".ggbi-panel-bg")?.getAttribute("fill")).toBe("#000000");
      assertNoNaNAttrs(svg);
    });

    it(`handles empty rows gracefully for ${tc.name}`, () => {
      const { ctx, svg } = makeContext({
        viewport: { width: 480, height: 320 },
        rows: [],
        columnLabels: tc.columnLabels,
        spec: tc.spec
      });
      const res = tc.render(ctx);
      expect(res.renderMode).toBe("svg");
      expect(res.markCount).toBe(0);
      expect(res.visibleLabelCount).toBe(0);
      expect(svg.querySelector(".ggbi-empty-state")).not.toBeNull();
      assertNoNaNAttrs(svg);
    });
  }

  it("supports circular layout in networkGraph and renders summary badge", () => {
    const { ctx, svg } = makeContext({
      viewport: { width: 800, height: 500 },
      rows: makeNetworkRows(),
      spec: {
        networkV5: { ...DEFAULT_GG_NETWORK_V5_CONFIG, networkLayout: "circular" }
      }
    });
    const res = renderNetworkGraph(ctx);
    expect(res.markCount).toBeGreaterThan(0);
    const summary = svg.querySelector(".ggbi-network-summary");
    expect(summary?.textContent).toContain("Circular");
    expect(summary?.textContent).toContain("Density");
    assertNoNaNAttrs(svg);
  });

  it("renders cycle warning banner and dashed back-edge in causalDag when graph has a cycle", () => {
    const { ctx, svg } = makeContext({
      viewport: { width: 800, height: 500 },
      rows: makeDagRows(true)
    });
    const res = renderCausalDag(ctx);
    expect(res.markCount).toBeGreaterThan(0);
    expect(svg.querySelector(".ggbi-dag-cycle-warning")).not.toBeNull();
    const backEdge = svg.querySelector(".ggbi-dag-back-edge");
    expect(backEdge).not.toBeNull();
    expect(backEdge?.getAttribute("stroke-dasharray")).toBe("5,3");
    assertNoNaNAttrs(svg);
  });

  it("triggers click selection and tooltip callbacks on marimekkoMekko marks", () => {
    const callbacks = makeCallbacks();
    const { ctx, svg } = makeContext({
      viewport: { width: 800, height: 500 },
      rows: makeMarimekkoRows(),
      callbacks
    });
    renderMarimekkoMekko(ctx);
    const rect = svg.querySelector(".ggbi-mekko-rect");
    expect(rect).not.toBeNull();
    rect?.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    expect(callbacks.onSelect).toHaveBeenCalledTimes(1);
    rect?.dispatchEvent(new Event("pointerenter"));
    expect(callbacks.onTooltipShow).toHaveBeenCalledTimes(1);
  });

  it("renders all 4 STL panels with zero baselines on seasonal and remainder", () => {
    const { ctx, svg } = makeContext({
      viewport: { width: 800, height: 500 },
      rows: makeTimeSeriesRows(),
      spec: {
        networkV5: { ...DEFAULT_GG_NETWORK_V5_CONFIG, stlMode: "stl", stlPeriod: 12 }
      }
    });
    renderStlAcfTimeseries(ctx);
    expect(svg.querySelectorAll(".ggbi-stl-panel").length).toBe(4);
    expect(svg.querySelectorAll(".ggbi-stl-zero-line").length).toBe(2);
    expect(svg.textContent).toContain("Observed");
    expect(svg.textContent).toContain("Trend");
    expect(svg.textContent).toContain("Seasonal");
    expect(svg.textContent).toContain("Remainder");
  });

  it("renders ±1.96/√N significance bands in ACF/PACF mode", () => {
    const { ctx, svg } = makeContext({
      viewport: { width: 800, height: 500 },
      rows: makeTimeSeriesRows(),
      spec: {
        networkV5: { ...DEFAULT_GG_NETWORK_V5_CONFIG, stlMode: "acf_pacf" }
      }
    });
    renderStlAcfTimeseries(ctx);
    expect(svg.querySelectorAll(".ggbi-acf-panel").length).toBe(2);
    expect(svg.querySelectorAll(".ggbi-acf-sig-band").length).toBe(4);
    expect(svg.querySelectorAll(".ggbi-acf-bar").length).toBeGreaterThan(0);
    expect(svg.querySelectorAll(".ggbi-pacf-bar").length).toBeGreaterThan(0);
  });

  it("renders weighted-average row and base n labels in cohortRetention", () => {
    const { ctx, svg } = makeContext({
      viewport: { width: 800, height: 500 },
      rows: makeCohortRows()
    });
    renderCohortRetention(ctx);
    expect(svg.querySelectorAll(".ggbi-cohort-avg-cell").length).toBe(5);
    expect(svg.textContent).toContain("n=500");
    expect(svg.textContent).toContain("Avg");
    expect(svg.querySelector(".ggbi-cohort-legend")).not.toBeNull();
  });

  it("auto-detects US States, Singapore Areas, World Regions, and Custom Grid presets in hexTileCartogram", () => {
    const presetCases: Array<{ rows: GGDataRow<string>[]; expectedLabel: string }> = [
      { rows: makeUsHexRows(), expectedLabel: "US States" },
      { rows: makeSgHexRows(), expectedLabel: "Singapore Areas" },
      { rows: makeWorldHexRows(), expectedLabel: "World Regions" },
      {
        rows: [
          { rowIndex: 0, x: "AlphaZone", y: 10, tooltipExtras: [], selectionId: "c-0" },
          { rowIndex: 1, x: "BetaZone", y: 25, tooltipExtras: [], selectionId: "c-1" },
          { rowIndex: 2, x: "GammaZone", y: 40, tooltipExtras: [], selectionId: "c-2" }
        ],
        expectedLabel: "Custom Grid"
      }
    ];

    for (const pc of presetCases) {
      const { ctx, svg } = makeContext({
        viewport: { width: 800, height: 500 },
        rows: pc.rows,
        spec: {
          networkV5: { ...DEFAULT_GG_NETWORK_V5_CONFIG, hexMapPreset: "auto" }
        }
      });
      const res = renderHexTileCartogram(ctx);
      expect(res.markCount).toBeGreaterThan(0);
      expect(svg.querySelector(".ggbi-hex-preset-badge")?.textContent).toContain(pc.expectedLabel);
      expect(svg.querySelector(".ggbi-hex-legend")).not.toBeNull();
      assertNoNaNAttrs(svg);
    }
  });
});
