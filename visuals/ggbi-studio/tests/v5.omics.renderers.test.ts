// @vitest-environment jsdom
import {
  DEFAULT_GG_OMICS_V5_CONFIG,
  DEFAULT_GG_SPEC,
  resolveTheme,
  type GGDataRow,
  type GGPanelRect,
  type GGSpec,
  type HighContrastPalette
} from "@ggbi/core";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { mountCanvasLayer } from "../src/renderers/canvasLayer";
import { renderChordCircos } from "../src/renderers/chordCircos";
import { renderGseaMaPlot } from "../src/renderers/gseaMaPlot";
import { renderManhattanQq } from "../src/renderers/manhattanQq";
import { renderOncoprintMatrix } from "../src/renderers/oncoprintMatrix";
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
  canvasThreshold?: number;
}): {
  ctx: PanelRenderContext<string>;
  container: HTMLDivElement;
  svg: SVGSVGElement;
  ensureCanvasSpy: ReturnType<typeof vi.fn>;
} {
  const { width, height, rows, spec, columnLabels = {}, highContrast, canvasThreshold = 2500 } = opts;
  const container = document.createElement("div");
  const svg = elSvg("svg", { width, height, viewBox: `0 0 ${width} ${height}` });
  const defs = elSvg("defs");
  const panelGroup = elSvg("g", { class: "ggbi-panel" });
  const clipId = "test-clip-omics";

  const margin = {
    left: Math.min(54, Math.max(36, Math.round(width * 0.08))),
    right: Math.min(24, Math.max(12, Math.round(width * 0.03))),
    top: Math.min(28, Math.max(14, Math.round(height * 0.05))),
    bottom: Math.min(44, Math.max(26, Math.round(height * 0.1)))
  };
  const panelRect: GGPanelRect = {
    x: margin.left,
    y: margin.top,
    width: Math.max(40, width - margin.left - margin.right),
    height: Math.max(40, height - margin.top - margin.bottom)
  };

  defs.appendChild(
    elSvg("clipPath", { id: clipId }, undefined)
  );
  svg.appendChild(defs);
  svg.appendChild(panelGroup);
  container.appendChild(svg);

  const theme = resolveTheme(spec.theme, highContrast);
  let mountedCtx: CanvasRenderingContext2D | null = null;
  const ensureCanvasSpy = vi.fn((markCount: number): CanvasRenderingContext2D | null => {
    const canvas = mountCanvasLayer(container, { width, height }, markCount);
    mountedCtx = canvas.getContext?.("2d") ?? null;
    return mountedCtx;
  });

  const ctx: PanelRenderContext<string> = {
    svg,
    panelGroup,
    defs,
    container,
    viewport: { width, height },
    panelRect,
    panelId: "panel-0",
    panelIndex: 0,
    panelCount: 1,
    rows,
    spec,
    theme,
    columnLabels,
    highContrast,
    canvasThreshold,
    canvasCtx: null,
    ensureCanvas: ensureCanvasSpy,
    xDomain: [0, 1],
    yDomain: [0, 1],
    callbacks: makeCallbacks(),
    clipId
  };

  return { ctx, container, svg, ensureCanvasSpy };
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

function makeManhattanRows(count = 60): GGDataRow<string>[] {
  const chrs = ["1", "2", "3", "4", "5", "6", "7", "8", "X"];
  const rows: GGDataRow<string>[] = [];
  for (let i = 0; i < count; i++) {
    const chr = chrs[i % chrs.length];
    const pos = 1000 + (i * 13750) % 900000;
    let pValue = 0.05 + ((i * 37) % 90) / 100;
    let label: string | undefined;
    if (i === 5) {
      pValue = 1.2e-11;
      label = "rs12345";
    } else if (i === 14) {
      pValue = 4.5e-9;
      label = "BRCA1";
    } else if (i === 23) {
      pValue = 2.5e-6;
      label = "rs9988";
    } else if (i === 31) {
      pValue = 8.0e-6;
      label = "APOE";
    }
    rows.push({
      rowIndex: i,
      x: pos,
      y: pValue,
      color: chr,
      label,
      tooltipExtras: [],
      selectionId: `snp-${i}`
    });
  }
  return rows;
}

function makeOncoprintRows(): GGDataRow<string>[] {
  return [
    { rowIndex: 0, label: "TP53", x: "S1", color: "Missense;Amp", tooltipExtras: [], selectionId: "o0" },
    { rowIndex: 1, label: "TP53", x: "S2", color: "Truncating", tooltipExtras: [], selectionId: "o1" },
    { rowIndex: 2, label: "TP53", x: "S3", color: "Missense", tooltipExtras: [], selectionId: "o2" },
    { rowIndex: 3, label: "TP53", x: "S4", color: "Del", tooltipExtras: [], selectionId: "o3" },
    { rowIndex: 4, label: "KRAS", x: "S1", color: "Missense", tooltipExtras: [], selectionId: "o4" },
    { rowIndex: 5, label: "KRAS", x: "S2", color: "Amp,Missense", tooltipExtras: [], selectionId: "o5" },
    { rowIndex: 6, label: "EGFR", x: "S3", color: "Amp", tooltipExtras: [], selectionId: "o6" },
    { rowIndex: 7, label: "EGFR", x: "S5", color: "Fusion", tooltipExtras: [], selectionId: "o7" },
    { rowIndex: 8, label: "PIK3CA", x: "S4", color: "Missense", tooltipExtras: [], selectionId: "o8" },
    { rowIndex: 9, label: "PTEN", x: "S6", color: "Del", tooltipExtras: [], selectionId: "o9" }
  ];
}

function makeGseaRows(): GGDataRow<string>[] {
  const rows: GGDataRow<string>[] = [];
  for (let i = 0; i < 60; i++) {
    const metric = 4.0 - (i / 59) * 7.5 + Math.sin(i * 0.6) * 0.15;
    const isHit = i < 18 && i % 2 === 0 ? "hit" : i === 25 || i === 42 ? "hit" : "miss";
    rows.push({
      rowIndex: i,
      label: `G${i + 1}`,
      x: i + 1,
      y: Number(metric.toFixed(4)),
      color: isHit,
      tooltipExtras: [],
      selectionId: `gsea-${i}`
    });
  }
  return rows;
}

function makeMaRows(): GGDataRow<string>[] {
  const rows: GGDataRow<string>[] = [];
  for (let i = 0; i < 45; i++) {
    const baseMean = 10 + i * 25;
    let log2Fc = Math.sin(i * 1.1) * 0.7;
    let pValue = 0.25;
    if (i % 9 === 0) {
      log2Fc = 2.4 + (i % 3) * 0.3;
      pValue = 0.002;
    } else if (i % 11 === 0) {
      log2Fc = -2.2 - (i % 3) * 0.25;
      pValue = 0.004;
    }
    rows.push({
      rowIndex: i,
      label: `GENE_${i}`,
      x: baseMean,
      y: Number(log2Fc.toFixed(3)),
      y2: pValue,
      tooltipExtras: [],
      selectionId: `ma-${i}`
    });
  }
  return rows;
}

function makeChordRows(): GGDataRow<string>[] {
  return [
    { rowIndex: 0, x: "T-Cell", color: "Tumor", y: 42, tooltipExtras: [], selectionId: "c0" },
    { rowIndex: 1, x: "T-Cell", color: "Macrophage", y: 28, tooltipExtras: [], selectionId: "c1" },
    { rowIndex: 2, x: "Macrophage", color: "Tumor", y: 35, tooltipExtras: [], selectionId: "c2" },
    { rowIndex: 3, x: "Macrophage", color: "Fibroblast", y: 18, tooltipExtras: [], selectionId: "c3" },
    { rowIndex: 4, x: "Fibroblast", color: "Tumor", y: 22, tooltipExtras: [], selectionId: "c4" },
    { rowIndex: 5, x: "B-Cell", color: "T-Cell", y: 15, tooltipExtras: [], selectionId: "c5" },
    { rowIndex: 6, x: "Tumor", color: "Tumor", y: 12, tooltipExtras: [], selectionId: "c6" }
  ];
}

const VIEWPORTS = [
  { width: 300, height: 200 },
  { width: 800, height: 500 },
  { width: 1600, height: 900 }
] as const;

describe("Omics v5 Studio Renderers", () => {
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
      name: "manhattan_qq (SVG)",
      spec: {
        ...DEFAULT_GG_SPEC,
        preset: "manhattan_qq",
        omicsV5: { ...DEFAULT_GG_OMICS_V5_CONFIG, showQqInset: true }
      },
      rows: makeManhattanRows(60),
      columnLabels: { x: "Pos", y: "P-Value", color: "Chr", label: "SNP" },
      render: renderManhattanQq,
      expectedSelector: ".ggbi-manhattan-gw-line"
    },
    {
      name: "oncoprint_matrix",
      spec: {
        ...DEFAULT_GG_SPEC,
        preset: "oncoprint_matrix"
      },
      rows: makeOncoprintRows(),
      columnLabels: { x: "Sample", label: "Gene", color: "Alteration" },
      render: renderOncoprintMatrix,
      expectedSelector: ".ggbi-oncoprint-cell"
    },
    {
      name: "gsea_ma_plot (GSEA 3-strip)",
      spec: {
        ...DEFAULT_GG_SPEC,
        preset: "gsea_ma_plot",
        omicsV5: { ...DEFAULT_GG_OMICS_V5_CONFIG, gseaMode: "gsea" }
      },
      rows: makeGseaRows(),
      columnLabels: { y: "RankMetric", color: "InSet", label: "Gene" },
      render: renderGseaMaPlot,
      expectedSelector: ".ggbi-gsea-curve"
    },
    {
      name: "gsea_ma_plot (MA)",
      spec: {
        ...DEFAULT_GG_SPEC,
        preset: "gsea_ma_plot",
        omicsV5: { ...DEFAULT_GG_OMICS_V5_CONFIG, gseaMode: "ma" }
      },
      rows: makeMaRows(),
      columnLabels: { x: "BaseMean", y: "log2FC", y2: "P-Value", label: "Gene" },
      render: renderGseaMaPlot,
      expectedSelector: ".ggbi-ma-de-point"
    },
    {
      name: "chord_circos",
      spec: {
        ...DEFAULT_GG_SPEC,
        preset: "chord_circos"
      },
      rows: makeChordRows(),
      columnLabels: { x: "Source", color: "Target", y: "Weight" },
      render: renderChordCircos,
      expectedSelector: ".ggbi-chord-ribbon"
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

  it("manhattan_qq renders Hybrid Canvas2D when variants > canvasThreshold while keeping top SVG hits & labels", () => {
    const rows = makeManhattanRows(80);
    const { ctx, container, svg, ensureCanvasSpy } = makePanelContext({
      width: 800,
      height: 500,
      rows,
      spec: {
        ...DEFAULT_GG_SPEC,
        preset: "manhattan_qq",
        omicsV5: {
          gwasGenomeWideP: 5e-8,
          gwasSuggestiveP: 1e-5,
          showQqInset: true,
          gseaMode: "gsea"
        }
      },
      columnLabels: { x: "Pos", y: "P-Value", color: "Chr", label: "SNP" },
      canvasThreshold: 10
    });

    const res = renderManhattanQq(ctx);
    expect(res.renderMode).toBe("hybrid_canvas");
    expect(res.markCount).toBe(rows.length);
    expect(ensureCanvasSpy).toHaveBeenCalledWith(rows.length);
    expect(container.querySelector("canvas.ggbi-canvas")).not.toBeNull();
    // Top genome-wide / suggestive hits remain interactive SVG marks
    expect(svg.querySelectorAll(".ggbi-manhattan-hit").length).toBe(4);
    expect(svg.querySelector(".ggbi-canvas-hit-overlay")).not.toBeNull();
    expect(svg.querySelector(".ggbi-qq-inset")).not.toBeNull();
    expect(svg.querySelector(".ggbi-lambda-gc-text")?.textContent).toContain("λGC");
    expect(res.visibleLabelCount).toBeGreaterThan(0);
    assertZeroNanSvgAttrs(svg);
  });

  it("manhattan_qq hides Q-Q inset when showQqInset=false and parses chr:pos x-prefix", () => {
    const rows: GGDataRow<string>[] = [
      { rowIndex: 0, x: "chr1:12000", y: 1e-9, label: "rs1", tooltipExtras: [], selectionId: "p0" },
      { rowIndex: 1, x: "chr2:50000", y: 0.02, label: "rs2", tooltipExtras: [], selectionId: "p1" },
      { rowIndex: 2, x: "chrX:85000", y: 5e-6, label: "rs3", tooltipExtras: [], selectionId: "p2" }
    ];
    const { ctx, svg } = makePanelContext({
      width: 800,
      height: 500,
      rows,
      spec: {
        ...DEFAULT_GG_SPEC,
        preset: "manhattan_qq",
        omicsV5: { ...DEFAULT_GG_OMICS_V5_CONFIG, showQqInset: false }
      },
      columnLabels: { x: "Locus", y: "P-Value", label: "SNP" }
    });

    const res = renderManhattanQq(ctx);
    expect(res.markCount).toBe(3);
    expect(svg.querySelector(".ggbi-qq-inset")).toBeNull();
    expect(svg.querySelector(".ggbi-lambda-gc-badge")?.textContent).toContain("λGC=");
    assertZeroNanSvgAttrs(svg);
  });

  it("oncoprint_matrix renders stacked multi-alteration glyphs, burden bars, % bars, and legend", () => {
    const { ctx, svg } = makePanelContext({
      width: 800,
      height: 500,
      rows: makeOncoprintRows(),
      spec: { ...DEFAULT_GG_SPEC, preset: "oncoprint_matrix" },
      columnLabels: { x: "Sample", label: "Gene", color: "Alteration" }
    });

    const res = renderOncoprintMatrix(ctx);
    expect(res.markCount).toBe(10);
    // Two multi-alteration cells (TP53/S1 and KRAS/S2) produce 2 stacked rects each => 12 total glyphs
    expect(svg.querySelectorAll(".ggbi-oncoprint-glyph").length).toBe(12);
    expect(svg.querySelectorAll(".ggbi-oncoprint-burden-bar").length).toBeGreaterThan(0);
    expect(svg.querySelectorAll(".ggbi-oncoprint-pct-bar").length).toBeGreaterThan(0);
    expect(svg.querySelector(".ggbi-oncoprint-legend")).not.toBeNull();
    assertZeroNanSvgAttrs(svg);
  });

  it("gsea_ma_plot handles all-background GSEA gracefully and renders all 3 strips on valid input", () => {
    const allMiss: GGDataRow<string>[] = [
      { rowIndex: 0, label: "A", y: 2.0, color: "miss", tooltipExtras: [], selectionId: "m0" },
      { rowIndex: 1, label: "B", y: -1.0, color: "0", tooltipExtras: [], selectionId: "m1" }
    ];
    const missRun = makePanelContext({
      width: 600,
      height: 400,
      rows: allMiss,
      spec: { ...DEFAULT_GG_SPEC, preset: "gsea_ma_plot", omicsV5: { ...DEFAULT_GG_OMICS_V5_CONFIG, gseaMode: "gsea" } }
    });
    expect(renderGseaMaPlot(missRun.ctx)).toEqual({ renderMode: "svg", markCount: 0, visibleLabelCount: 0 });
    expect(missRun.svg.querySelector(".ggbi-empty-state")).not.toBeNull();

    const fullRun = makePanelContext({
      width: 800,
      height: 500,
      rows: makeGseaRows(),
      spec: { ...DEFAULT_GG_SPEC, preset: "gsea_ma_plot", omicsV5: { ...DEFAULT_GG_OMICS_V5_CONFIG, gseaMode: "gsea" } }
    });
    renderGseaMaPlot(fullRun.ctx);
    expect(fullRun.svg.querySelector(".ggbi-gsea-curve")).not.toBeNull();
    expect(fullRun.svg.querySelector(".ggbi-gsea-barcode-strip")).not.toBeNull();
    expect(fullRun.svg.querySelectorAll(".ggbi-gsea-hit-tick").length).toBe(11);
    expect(fullRun.svg.querySelector(".ggbi-gsea-metric-area")).not.toBeNull();
    expect(fullRun.svg.querySelector(".ggbi-gsea-peak")).not.toBeNull();
    assertZeroNanSvgAttrs(fullRun.svg);
  });

  it("chord_circos renders quadratic Bézier ribbons, outer arcs, labels, and hover opacity dimming", () => {
    const { ctx, svg } = makePanelContext({
      width: 800,
      height: 500,
      rows: makeChordRows(),
      spec: { ...DEFAULT_GG_SPEC, preset: "chord_circos" },
      columnLabels: { x: "Source", color: "Target", y: "Weight" }
    });

    const res = renderChordCircos(ctx);
    const ribbons = Array.from(svg.querySelectorAll(".ggbi-chord-ribbon"));
    const arcs = Array.from(svg.querySelectorAll(".ggbi-chord-arc"));
    const labels = Array.from(svg.querySelectorAll(".ggbi-chord-label"));

    expect(ribbons.length).toBe(7);
    expect(arcs.length).toBe(5);
    expect(labels.length).toBe(5);
    expect(res.markCount).toBe(12);
    // Non-self-loop ribbons include quadratic Bézier Q0,0
    expect(ribbons.some((p) => (p.getAttribute("d") ?? "").includes("Q0,0"))).toBe(true);

    // Hover dimming on first ribbon
    ribbons[0].dispatchEvent(new Event("pointerenter"));
    expect(ribbons[0].getAttribute("opacity")).toBe("0.9");
    expect(ribbons[1].getAttribute("opacity")).toBe("0.14");
    ribbons[0].dispatchEvent(new Event("pointerleave"));
    expect(ribbons[1].getAttribute("opacity")).toBe("0.6");

    assertZeroNanSvgAttrs(svg);
  });
});
