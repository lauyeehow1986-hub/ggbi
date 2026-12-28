// @vitest-environment jsdom
import {
  DEFAULT_GG_NETWORK_V5_CONFIG,
  DEFAULT_GG_OMICS_V5_CONFIG,
  DEFAULT_GG_SPEC,
  DEFAULT_GG_STYLING_CONFIG,
  resolveTheme,
  type GGDataRow,
  type GGPanelRect,
  type GGSpec,
  type HighContrastPalette
} from "@ggbi/core";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { renderCalendarHorizonPyramid } from "../src/renderers/calendarHorizonPyramid";
import { renderPhyloTreeGgtree } from "../src/renderers/phyloTreeGgtree";
import { renderScrnaDotplot } from "../src/renderers/scrnaDotplot";
import { elSvg } from "../src/renderers/svgHelpers";
import type {
  GGColumnLabels,
  PanelRenderContext,
  PanelRenderResult,
  RenderChartCallbacks
} from "../src/renderers/types";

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

function makePanelContext(opts: {
  width: number;
  height: number;
  rows: GGDataRow<string>[];
  spec: GGSpec;
  columnLabels?: GGColumnLabels;
  highContrast?: HighContrastPalette;
}): {
  ctx: PanelRenderContext<string>;
  container: HTMLDivElement;
  svg: SVGSVGElement;
  callbacks: RenderChartCallbacks<string>;
} {
  const { width, height, rows, spec, columnLabels = {}, highContrast } = opts;
  const container = document.createElement("div");
  const svg = elSvg("svg", { width, height, viewBox: `0 0 ${width} ${height}` });
  const defs = elSvg("defs");
  const panelGroup = elSvg("g", { class: "ggbi-panel" });
  const clipId = "test-clip-v6-omics-policy";

  const margin = {
    left: Math.min(48, Math.max(24, Math.round(width * 0.06))),
    right: Math.min(24, Math.max(12, Math.round(width * 0.03))),
    top: Math.min(24, Math.max(12, Math.round(height * 0.04))),
    bottom: Math.min(36, Math.max(20, Math.round(height * 0.08)))
  };
  const panelRect: GGPanelRect = {
    x: margin.left,
    y: margin.top,
    width: Math.max(40, width - margin.left - margin.right),
    height: Math.max(40, height - margin.top - margin.bottom)
  };

  defs.appendChild(elSvg("clipPath", { id: clipId }));
  svg.appendChild(defs);
  svg.appendChild(panelGroup);
  container.appendChild(svg);

  const callbacks = makeCallbacks();
  const ctx: PanelRenderContext<string> = {
    svg,
    panelGroup,
    defs,
    container,
    viewport: { width, height },
    panelRect,
    panelId: "panel-v6-0",
    panelIndex: 0,
    panelCount: 1,
    rows,
    spec,
    theme: resolveTheme(spec.theme, highContrast),
    columnLabels,
    highContrast,
    canvasThreshold: 2500,
    canvasCtx: null,
    ensureCanvas: vi.fn(() => null),
    xDomain: [0, 1],
    yDomain: [0, 1],
    callbacks,
    clipId
  };

  return { ctx, container, svg, callbacks };
}

function assertZeroNanSvgAttrs(svg: SVGSVGElement): void {
  const all = [svg, ...Array.from(svg.querySelectorAll("*"))];
  for (const node of all) {
    for (const attr of Array.from(node.attributes)) {
      expect(
        /\bNaN\b/.test(attr.value),
        `Found NaN in <${node.tagName} ${attr.name}="${attr.value}">`
      ).toBe(false);
      expect(
        /Infinity/.test(attr.value),
        `Found Infinity in <${node.tagName} ${attr.name}="${attr.value}">`
      ).toBe(false);
    }
  }
}

function makePhyloRows(): GGDataRow<string>[] {
  return [
    { rowIndex: 0, x: "LUCA", label: "Mammals", color: "Vertebrata", y: 0.5, tooltipExtras: [], selectionId: "p0" },
    { rowIndex: 1, x: "LUCA", label: "Birds", color: "Vertebrata", y: 0.6, tooltipExtras: [], selectionId: "p1" },
    { rowIndex: 2, x: "Mammals", label: "Primates", color: "Primate", y: 0.3, tooltipExtras: [], selectionId: "p2" },
    { rowIndex: 3, x: "Mammals", label: "Rodents", color: "Glires", y: 0.35, tooltipExtras: [], selectionId: "p3" },
    { rowIndex: 4, x: "Primates", label: "Human", color: "Primate", y: 0.12, tooltipExtras: [], selectionId: "p4" },
    { rowIndex: 5, x: "Primates", label: "Chimp", color: "Primate", y: 0.13, tooltipExtras: [], selectionId: "p5" },
    { rowIndex: 6, x: "Rodents", label: "Mouse", color: "Glires", y: 0.2, tooltipExtras: [], selectionId: "p6" },
    { rowIndex: 7, x: "Birds", label: "Chicken", color: "Avian", y: 0.4, tooltipExtras: [], selectionId: "p7" }
  ];
}

function makeScrnaRows(): GGDataRow<string>[] {
  const genes = ["CD3D", "CD8A", "MS4A1", "LYZ", "NKG7"];
  const clusters = ["T-CD4", "T-CD8", "B-Cell", "Monocyte", "NK"];
  const rows: GGDataRow<string>[] = [];
  let idx = 0;
  for (let g = 0; g < genes.length; g++) {
    for (let c = 0; c < clusters.length; c++) {
      const diag = g === c ? 2.8 : 0.4;
      const expr = Number((diag + ((g + c) % 3) * 0.25).toFixed(2));
      const pct = g === c ? 82 + (g % 3) * 6 : 12 + ((g * 7 + c * 5) % 28);
      rows.push({
        rowIndex: idx,
        x: clusters[c],
        label: genes[g],
        color: genes[g],
        y: expr,
        y2: pct,
        tooltipExtras: [],
        selectionId: `sc-${idx}`
      });
      idx += 1;
    }
  }
  return rows;
}

function makeCalendarRows(): GGDataRow<string>[] {
  const rows: GGDataRow<string>[] = [];
  const base = Date.UTC(2025, 0, 1);
  for (let d = 0; d < 120; d += 2) {
    const dt = new Date(base + d * 86_400_000).toISOString().slice(0, 10);
    rows.push({
      rowIndex: rows.length,
      x: dt,
      y: (d * 7) % 35 + 2,
      tooltipExtras: [],
      selectionId: `cal-${d}`
    });
  }
  return rows;
}

function makeHorizonRows(): GGDataRow<string>[] {
  const series = ["North", "Central", "South"];
  const rows: GGDataRow<string>[] = [];
  let idx = 0;
  for (let s = 0; s < series.length; s++) {
    for (let t = 0; t < 18; t++) {
      const value = Number((Math.sin(t * 0.55 + s * 1.1) * 40).toFixed(2));
      rows.push({
        rowIndex: idx,
        x: `2025-${String(Math.floor(t / 2) + 1).padStart(2, "0")}-${t % 2 === 0 ? "01" : "15"}`,
        y: value,
        color: series[s],
        tooltipExtras: [],
        selectionId: `hor-${idx}`
      });
      idx += 1;
    }
  }
  return rows;
}

function makePyramidRows(): GGDataRow<string>[] {
  const bands = ["0-14", "15-29", "30-44", "45-59", "60-74", "75+"];
  const leftVals = [420, 560, 610, 490, 320, 150];
  const rightVals = [395, 540, 635, 515, 360, 210];
  const rows: GGDataRow<string>[] = [];
  let idx = 0;
  for (let i = 0; i < bands.length; i++) {
    rows.push({
      rowIndex: idx++,
      x: bands[i],
      color: "Male",
      y: leftVals[i],
      tooltipExtras: [],
      selectionId: `pyr-m-${i}`
    });
    rows.push({
      rowIndex: idx++,
      x: bands[i],
      color: "Female",
      y: rightVals[i],
      tooltipExtras: [],
      selectionId: `pyr-f-${i}`
    });
  }
  return rows;
}

const VIEWPORTS = [
  { width: 300, height: 200 },
  { width: 800, height: 500 },
  { width: 1600, height: 900 }
] as const;

describe("Omics & Policy v6 Studio Renderers", () => {
  let consoleErrorSpy: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    consoleErrorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
  });

  afterEach(() => {
    expect(consoleErrorSpy).not.toHaveBeenCalled();
    consoleErrorSpy.mockRestore();
  });

  interface RendererCase {
    name: string;
    spec: GGSpec;
    rows: GGDataRow<string>[];
    columnLabels: GGColumnLabels;
    render: (ctx: PanelRenderContext<string>) => PanelRenderResult;
    expectedSelector: string;
  }

  const cases: RendererCase[] = [
    {
      name: "phylo_tree_ggtree (rectangular)",
      spec: {
        ...DEFAULT_GG_SPEC,
        omicsV5: { ...DEFAULT_GG_OMICS_V5_CONFIG, phyloLayout: "rectangular" }
      },
      rows: makePhyloRows(),
      columnLabels: { x: "Parent", label: "Child", color: "Clade", y: "Length" },
      render: renderPhyloTreeGgtree,
      expectedSelector: ".ggbi-phylo-scale-bar"
    },
    {
      name: "phylo_tree_ggtree (radial)",
      spec: {
        ...DEFAULT_GG_SPEC,
        omicsV5: { ...DEFAULT_GG_OMICS_V5_CONFIG, phyloLayout: "radial" }
      },
      rows: makePhyloRows(),
      columnLabels: { x: "Parent", label: "Child", color: "Clade", y: "Length" },
      render: renderPhyloTreeGgtree,
      expectedSelector: ".ggbi-phylo-radial"
    },
    {
      name: "scrna_dotplot",
      spec: { ...DEFAULT_GG_SPEC },
      rows: makeScrnaRows(),
      columnLabels: { x: "Cluster", label: "Gene", y: "Expression", y2: "% Expressing" },
      render: renderScrnaDotplot,
      expectedSelector: ".ggbi-scrna-dot"
    },
    {
      name: "calendar_horizon_pyramid (calendar)",
      spec: {
        ...DEFAULT_GG_SPEC,
        networkV5: { ...DEFAULT_GG_NETWORK_V5_CONFIG, policyMode: "calendar" }
      },
      rows: makeCalendarRows(),
      columnLabels: { x: "Date", y: "Incidents" },
      render: renderCalendarHorizonPyramid,
      expectedSelector: ".ggbi-calendar-cell"
    },
    {
      name: "calendar_horizon_pyramid (horizon)",
      spec: {
        ...DEFAULT_GG_SPEC,
        networkV5: { ...DEFAULT_GG_NETWORK_V5_CONFIG, policyMode: "horizon", horizonBands: 3 }
      },
      rows: makeHorizonRows(),
      columnLabels: { x: "Date", y: "Delta", color: "Region" },
      render: renderCalendarHorizonPyramid,
      expectedSelector: ".ggbi-horizon-band"
    },
    {
      name: "calendar_horizon_pyramid (pyramid)",
      spec: {
        ...DEFAULT_GG_SPEC,
        networkV5: { ...DEFAULT_GG_NETWORK_V5_CONFIG, policyMode: "pyramid" }
      },
      rows: makePyramidRows(),
      columnLabels: { x: "Age Band", y: "Population", color: "Cohort" },
      render: renderCalendarHorizonPyramid,
      expectedSelector: ".ggbi-pyramid-bar-left"
    }
  ];

  for (const tc of cases) {
    for (const vp of VIEWPORTS) {
      it(`renders ${tc.name} at ${vp.width}x${vp.height} with zero NaN SVG attrs`, () => {
        const { ctx, svg } = makePanelContext({
          width: vp.width,
          height: vp.height,
          rows: tc.rows,
          spec: tc.spec,
          columnLabels: tc.columnLabels
        });

        const res = tc.render(ctx);
        expect(res.renderMode).toBe("svg");
        expect(res.markCount).toBeGreaterThan(0);
        expect(svg.querySelector(tc.expectedSelector)).not.toBeNull();
        assertZeroNanSvgAttrs(svg);
      });
    }

    it(`renders ${tc.name} cleanly in High Contrast mode`, () => {
      const { ctx, svg } = makePanelContext({
        width: 800,
        height: 500,
        rows: tc.rows,
        spec: tc.spec,
        columnLabels: tc.columnLabels,
        highContrast: HC_PALETTE
      });

      const res = tc.render(ctx);
      expect(res.markCount).toBeGreaterThan(0);
      expect(svg.querySelector(tc.expectedSelector)).not.toBeNull();
      assertZeroNanSvgAttrs(svg);
    });

    it(`handles empty data cleanly for ${tc.name}`, () => {
      const { ctx, svg } = makePanelContext({
        width: 600,
        height: 400,
        rows: [],
        spec: tc.spec,
        columnLabels: tc.columnLabels
      });

      const res = tc.render(ctx);
      expect(res).toEqual({ renderMode: "svg", markCount: 0, visibleLabelCount: 0 });
      expect(svg.querySelector(".ggbi-empty-state")).not.toBeNull();
      assertZeroNanSvgAttrs(svg);
    });
  }

  it("phylo_tree_ggtree renders orthogonal branches, summary badge, and interactive marks", () => {
    const { ctx, svg, callbacks } = makePanelContext({
      width: 800,
      height: 500,
      rows: makePhyloRows(),
      spec: {
        ...DEFAULT_GG_SPEC,
        omicsV5: { ...DEFAULT_GG_OMICS_V5_CONFIG, phyloLayout: "rectangular" },
        styling: { ...DEFAULT_GG_STYLING_CONFIG, refLineX: 0.5, refLineXLabel: "Mid" }
      }
    });

    renderPhyloTreeGgtree(ctx);
    const branch = svg.querySelector(".ggbi-phylo-branch");
    expect(branch?.getAttribute("d")).toMatch(/^M.*V.*H/);
    expect(svg.querySelector(".ggbi-phylo-badge")?.textContent).toContain("Leaves:");
    expect(svg.querySelector(".ggbi-phylo-badge")?.textContent).toContain("rectangular");
    expect(svg.querySelector(".ggbi-custom-ref-x")).not.toBeNull();

    const leaf = svg.querySelector(".ggbi-phylo-leaf");
    expect(leaf).not.toBeNull();
    leaf!.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    expect(callbacks.onSelect).toHaveBeenCalledTimes(1);
    assertZeroNanSvgAttrs(svg);
  });

  it("scrna_dotplot encodes radius from % expressing, color from z-score, and draws dual legends", () => {
    const { ctx, svg, callbacks } = makePanelContext({
      width: 800,
      height: 500,
      rows: makeScrnaRows(),
      spec: {
        ...DEFAULT_GG_SPEC,
        styling: { ...DEFAULT_GG_STYLING_CONFIG, refLineY: 2 }
      }
    });

    const res = renderScrnaDotplot(ctx);
    expect(res.markCount).toBe(25);
    expect(svg.querySelector(".ggbi-scrna-colorbar")).not.toBeNull();
    expect(svg.querySelectorAll(".ggbi-scrna-size-key").length).toBeGreaterThanOrEqual(2);
    expect(svg.querySelector(".ggbi-custom-ref-y")).not.toBeNull();

    const dots = Array.from(svg.querySelectorAll(".ggbi-scrna-dot"));
    const radii = new Set(dots.map((d) => d.getAttribute("r")));
    expect(radii.size).toBeGreaterThan(1);

    dots[0].dispatchEvent(new Event("pointerenter"));
    expect(callbacks.onTooltipShow).toHaveBeenCalledTimes(1);
    assertZeroNanSvgAttrs(svg);
  });

  it("calendar_horizon_pyramid renders interactive marks and custom reference lines in pyramid mode", () => {
    const { ctx, svg, callbacks } = makePanelContext({
      width: 800,
      height: 500,
      rows: makePyramidRows(),
      spec: {
        ...DEFAULT_GG_SPEC,
        networkV5: { ...DEFAULT_GG_NETWORK_V5_CONFIG, policyMode: "pyramid" },
        styling: { ...DEFAULT_GG_STYLING_CONFIG, refLineX: 300, refLineXLabel: "300" }
      }
    });

    const res = renderCalendarHorizonPyramid(ctx);
    expect(res.markCount).toBe(12);
    expect(svg.querySelector(".ggbi-pyramid-badge")?.textContent).toContain("Ratio");
    expect(svg.querySelector(".ggbi-pyramid-bar-right")).not.toBeNull();
    expect(svg.querySelector(".ggbi-custom-ref-x")).not.toBeNull();

    const leftBar = svg.querySelector(".ggbi-pyramid-bar-left");
    leftBar!.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    expect(callbacks.onSelect).toHaveBeenCalledTimes(1);
    assertZeroNanSvgAttrs(svg);
  });
});
