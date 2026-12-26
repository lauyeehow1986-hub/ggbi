// @vitest-environment jsdom
import {
  DEFAULT_GG_ANALYTICS_CONFIG,
  DEFAULT_GG_SPEC,
  resolveTheme,
  type GGDataRow,
  type GGSpec,
  type HighContrastPalette
} from "@ggbi/core";
import { describe, expect, it, vi, afterEach } from "vitest";
import { renderAlluvialMosaic } from "../src/renderers/alluvialMosaic";
import { renderCorrplotClustered } from "../src/renderers/corrplotClustered";
import { renderHexbinContour } from "../src/renderers/hexbinContour";
import { renderPcaUmapBiplot } from "../src/renderers/pcaUmapBiplot";
import { renderShapBeeswarm } from "../src/renderers/shapBeeswarm";
import { elSvg } from "../src/renderers/svgHelpers";
import type { PanelRenderContext, PanelRenderResult, RenderChartCallbacks } from "../src/renderers/types";

const HC_PALETTE: HighContrastPalette = {
  isHighContrast: true,
  background: "#000000",
  foreground: "#ffffff",
  hyperlink: "#ffff00",
  good: "#00ff00",
  bad: "#ff0000"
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
    hasActiveSelection: () => false
  };
}

function makeAnalyticsSpec(
  preset: GGSpec["preset"],
  overrides?: Partial<NonNullable<GGSpec["analytics"]>>
): GGSpec {
  return {
    ...DEFAULT_GG_SPEC,
    preset,
    analytics: {
      ...DEFAULT_GG_ANALYTICS_CONFIG,
      ...overrides
    }
  };
}

function runRenderer(
  fn: (ctx: PanelRenderContext<string>) => PanelRenderResult,
  rows: GGDataRow<string>[],
  spec: GGSpec,
  width: number,
  height: number,
  highContrast?: HighContrastPalette,
  callbacks: RenderChartCallbacks<string> = makeCallbacks()
): { svg: SVGSVGElement; result: PanelRenderResult; callbacks: RenderChartCallbacks<string> } {
  const container = document.createElement("div");
  document.body.appendChild(container);
  const svg = elSvg("svg", { width, height, viewBox: `0 0 ${width} ${height}` });
  const defs = elSvg("defs");
  const panelGroup = elSvg("g", { class: "ggbi-panel" });
  svg.appendChild(defs);
  svg.appendChild(panelGroup);
  container.appendChild(svg);

  const margin = { top: 20, right: 20, bottom: 40, left: 52 };
  const panelRect = {
    x: margin.left,
    y: margin.top,
    width: Math.max(40, width - margin.left - margin.right),
    height: Math.max(40, height - margin.top - margin.bottom)
  };
  const clipId = "test-clip-1";
  const clipPath = elSvg("clipPath", { id: clipId });
  clipPath.appendChild(elSvg("rect", panelRect));
  defs.appendChild(clipPath);

  const ctx: PanelRenderContext<string> = {
    svg,
    panelGroup,
    defs,
    container,
    viewport: { width, height },
    panelRect,
    panelId: "p-0",
    panelIndex: 0,
    panelCount: 1,
    rows,
    spec,
    theme: resolveTheme(spec.theme, highContrast),
    columnLabels: { x: "X", y: "Y", color: "Group", label: "Label" },
    highContrast,
    canvasThreshold: 2500,
    canvasCtx: null,
    ensureCanvas: () => null,
    xDomain: [0, 1],
    yDomain: [0, 1],
    callbacks,
    clipId
  };

  const result = fn(ctx);
  return { svg, result, callbacks };
}

function assertNoNaNSvgAttrs(svg: SVGSVGElement): void {
  const attrsToCheck = ["x", "y", "x1", "y1", "x2", "y2", "cx", "cy", "r", "rx", "ry", "width", "height", "d", "points", "transform"];
  const nodes = svg.querySelectorAll("*");
  nodes.forEach((node) => {
    for (const attr of attrsToCheck) {
      const val = node.getAttribute(attr);
      if (val !== null) {
        expect(val, `${node.tagName}[${attr}]="${val}"`).not.toMatch(/NaN|Infinity|undefined/);
      }
    }
  });
}

function makeCorrRows(): GGDataRow<string>[] {
  const rows: GGDataRow<string>[] = [];
  let idx = 0;
  for (let s = 0; s < 16; s++) {
    const a = s * 1.1 + Math.sin(s);
    const b = a * 1.8 + Math.cos(s) * 0.2;
    const c = -a * 1.2 + Math.sin(s * 0.5) * 0.4;
    const d = Math.cos(s * 1.7) * 2;
    for (const [v, val] of [["Alpha", a], ["Beta", b], ["Gamma", c], ["Delta", d]] as const) {
      rows.push({
        rowIndex: idx,
        x: v,
        label: `Obs${s}`,
        y: val,
        tooltipExtras: [],
        selectionId: `c-${idx}`
      });
      idx++;
    }
  }
  return rows;
}

function makeProjRows(): GGDataRow<string>[] {
  const rows: GGDataRow<string>[] = [];
  let idx = 0;
  const groups = ["A", "B", "C"];
  for (let i = 0; i < 24; i++) {
    const g = i % 3;
    const shift = g === 0 ? -3 : g === 1 ? 0 : 3.5;
    for (const [f, v] of [
      ["G1", shift + Math.sin(i)],
      ["G2", shift * 0.8 + Math.cos(i)],
      ["G3", -shift * 0.4 + Math.sin(i * 1.5)]
    ] as const) {
      rows.push({
        rowIndex: idx,
        x: f,
        label: `S${i}`,
        y: v,
        color: groups[g],
        tooltipExtras: [],
        selectionId: `p-${i}`
      });
      idx++;
    }
  }
  return rows;
}

function makeShapRows(): GGDataRow<string>[] {
  const rows: GGDataRow<string>[] = [];
  let idx = 0;
  for (let s = 0; s < 10; s++) {
    const sid = `P${s}`;
    rows.push({ rowIndex: idx, x: "Age", y: 0.3 + s * 0.04, size: 30 + s * 4, label: sid, tooltipExtras: [], selectionId: `sh-${idx++}` });
    rows.push({ rowIndex: idx, x: "BP", y: -0.25 + s * 0.02, size: 110 + s * 5, label: sid, tooltipExtras: [], selectionId: `sh-${idx++}` });
    rows.push({ rowIndex: idx, x: "LDL", y: 0.12 - s * 0.02, y2: 2 + s * 0.2, label: sid, tooltipExtras: [], selectionId: `sh-${idx++}` });
  }
  return rows;
}

function makeCategoricalRows(threeStage = false): GGDataRow<string>[] {
  return [
    { rowIndex: 0, x: "DxA", color: "Drug1", facetCol: threeStage ? "Cured" : undefined, y: 35, tooltipExtras: [], selectionId: "k0" },
    { rowIndex: 1, x: "DxA", color: "Drug2", facetCol: threeStage ? "Stable" : undefined, y: 15, tooltipExtras: [], selectionId: "k1" },
    { rowIndex: 2, x: "DxB", color: "Drug1", facetCol: threeStage ? "Cured" : undefined, y: 10, tooltipExtras: [], selectionId: "k2" },
    { rowIndex: 3, x: "DxB", color: "Drug2", facetCol: threeStage ? "Relapse" : undefined, y: 40, tooltipExtras: [], selectionId: "k3" }
  ];
}

function makeDensityRows(): GGDataRow<string>[] {
  return Array.from({ length: 45 }, (_, i) => ({
    rowIndex: i,
    x: (i % 2 === 0 ? 2 : 7) + Math.cos(i * 1.1) * 1.2,
    y: (i % 2 === 0 ? 3 : 8) + Math.sin(i * 0.9) * 1.2,
    label: `D${i}`,
    tooltipExtras: [],
    selectionId: `d-${i}`
  }));
}

const VIEWPORTS: Array<[number, number]> = [
  [300, 200],
  [800, 500],
  [1600, 900]
];

describe("Analytics Renderers (Presets 16–20)", () => {
  afterEach(() => {
    document.body.replaceChildren();
  });

  it("renders corrplot_clustered across viewports, layouts, methods, and high contrast", () => {
    const errSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    const rows = makeCorrRows();

    for (const [w, h] of VIEWPORTS) {
      const { svg, result } = runRenderer(
        renderCorrplotClustered,
        rows,
        makeAnalyticsSpec("corrplot_clustered", { correlationMethod: "pearson", correlationLayout: "full" }),
        w,
        h
      );
      expect(result.markCount).toBe(16);
      expect(svg.querySelectorAll(".ggbi-corr-tile").length).toBe(16);
      expect(svg.querySelectorAll(".ggbi-corr-hc-rect").length).toBeGreaterThanOrEqual(1);
      assertNoNaNSvgAttrs(svg);
    }

    const upper = runRenderer(
      renderCorrplotClustered,
      rows,
      makeAnalyticsSpec("corrplot_clustered", { correlationMethod: "spearman", correlationLayout: "upper" }),
      800,
      500
    );
    expect(upper.svg.querySelectorAll(".ggbi-corr-tile").length).toBe(10);
    assertNoNaNSvgAttrs(upper.svg);

    const lowerHC = runRenderer(
      renderCorrplotClustered,
      rows,
      makeAnalyticsSpec("corrplot_clustered", { correlationLayout: "lower" }),
      800,
      500,
      HC_PALETTE
    );
    expect(lowerHC.svg.querySelectorAll(".ggbi-corr-tile").length).toBe(10);
    assertNoNaNSvgAttrs(lowerHC.svg);

    expect(errSpy).not.toHaveBeenCalled();
    errSpy.mockRestore();
  });

  it("renders pca_umap_biplot (PCA + UMAP + ellipses + HC) and fires brush lasso onSelectMany", async () => {
    const errSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    const rows = makeProjRows();

    for (const [w, h] of VIEWPORTS) {
      const pca = runRenderer(
        renderPcaUmapBiplot,
        rows,
        makeAnalyticsSpec("pca_umap_biplot", { projectionMethod: "pca", showConfidenceEllipses: true, enableBrushLasso: true }),
        w,
        h
      );
      expect(pca.result.markCount).toBe(24);
      expect(pca.svg.querySelectorAll(".ggbi-confidence-ellipse").length).toBe(3);
      expect(pca.svg.querySelector(".ggbi-brush-lasso")).not.toBeNull();
      assertNoNaNSvgAttrs(pca.svg);

      const umap = runRenderer(
        renderPcaUmapBiplot,
        rows,
        makeAnalyticsSpec("pca_umap_biplot", { projectionMethod: "umap", showConfidenceEllipses: true }),
        w,
        h
      );
      expect(umap.result.markCount).toBe(24);
      assertNoNaNSvgAttrs(umap.svg);
    }

    // Trigger d3-brush lasso via synthetic mouse drag across overlay covering all points
    const cb = makeCallbacks();
    const { svg } = runRenderer(
      renderPcaUmapBiplot,
      rows,
      makeAnalyticsSpec("pca_umap_biplot", { projectionMethod: "pca", enableBrushLasso: true }),
      800,
      500,
      undefined,
      cb
    );
    const overlay = svg.querySelector(".ggbi-brush-lasso .overlay");
    expect(overlay).not.toBeNull();
    // Simulate drag from top-left to bottom-right of plot area (with view: window for d3-drag)
    const overlayEl = overlay as SVGElement;
    overlayEl.getBoundingClientRect = () =>
      ({
        x: 52,
        y: 20,
        left: 52,
        top: 20,
        right: 780,
        bottom: 460,
        width: 728,
        height: 440,
        toJSON: () => ({})
      }) as DOMRect;
    svg.getBoundingClientRect = () =>
      ({
        x: 0,
        y: 0,
        left: 0,
        top: 0,
        right: 800,
        bottom: 500,
        width: 800,
        height: 500,
        toJSON: () => ({})
      }) as DOMRect;
    // Simulate drag from top-left to bottom-right of plot area via d3-brush mouse events
    const makeBrushMouseEvent = (type: string, clientX: number, clientY: number): MouseEvent => {
      const evt = new window.MouseEvent(type, {
        bubbles: true,
        cancelable: true,
        clientX,
        clientY,
        button: 0
      });
      if (!evt.view && overlayEl.ownerDocument.defaultView) {
        Object.defineProperty(evt, "view", { value: overlayEl.ownerDocument.defaultView });
      }
      return evt;
    };
    overlayEl.dispatchEvent(makeBrushMouseEvent("mousedown", 52, 20));
    window.dispatchEvent(makeBrushMouseEvent("mousemove", 780, 460));
    window.dispatchEvent(makeBrushMouseEvent("mouseup", 780, 460));
    // Flush d3-drag's zero-ms click suppression timer after drag ends
    await new Promise<void>((resolve) => setTimeout(resolve, 0));
    expect(cb.onSelectMany).toHaveBeenCalledTimes(1);
    const selectedIds = (cb.onSelectMany as ReturnType<typeof vi.fn>).mock.calls[0][0] as string[];
    expect(selectedIds.length).toBe(24);
    expect(svg.querySelectorAll(".ggbi-proj-point").length).toBe(24);

    // High contrast check
    const hc = runRenderer(
      renderPcaUmapBiplot,
      rows,
      makeAnalyticsSpec("pca_umap_biplot", { projectionMethod: "pca" }),
      800,
      500,
      HC_PALETTE
    );
    assertNoNaNSvgAttrs(hc.svg);

    expect(errSpy).not.toHaveBeenCalled();
    errSpy.mockRestore();
  });

  it("renders shap_beeswarm in beeswarm and waterfall modes across viewports and HC", () => {
    const errSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    const rows = makeShapRows();

    for (const [w, h] of VIEWPORTS) {
      const bee = runRenderer(
        renderShapBeeswarm,
        rows,
        makeAnalyticsSpec("shap_beeswarm", { shapMode: "beeswarm" }),
        w,
        h
      );
      expect(bee.result.markCount).toBe(30);
      expect(bee.svg.querySelectorAll(".ggbi-shap-dot").length).toBe(30);
      expect(bee.svg.querySelector(".ggbi-shap-zero-line")).not.toBeNull();
      assertNoNaNSvgAttrs(bee.svg);

      const wf = runRenderer(
        renderShapBeeswarm,
        rows,
        makeAnalyticsSpec("shap_beeswarm", { shapMode: "waterfall" }),
        w,
        h
      );
      expect(wf.result.markCount).toBe(3);
      expect(wf.svg.querySelectorAll(".ggbi-shap-waterfall-bar").length).toBe(3);
      assertNoNaNSvgAttrs(wf.svg);
    }

    const hc = runRenderer(
      renderShapBeeswarm,
      rows,
      makeAnalyticsSpec("shap_beeswarm", { shapMode: "waterfall" }),
      800,
      500,
      HC_PALETTE
    );
    assertNoNaNSvgAttrs(hc.svg);

    expect(errSpy).not.toHaveBeenCalled();
    errSpy.mockRestore();
  });

  it("renders alluvial_mosaic in alluvial (2/3-stage) and mosaic modes with click selection", () => {
    const errSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    const twoStage = makeCategoricalRows(false);
    const threeStage = makeCategoricalRows(true);

    for (const [w, h] of VIEWPORTS) {
      const alv = runRenderer(
        renderAlluvialMosaic,
        twoStage,
        makeAnalyticsSpec("alluvial_mosaic", { categoricalMode: "alluvial" }),
        w,
        h
      );
      expect(alv.svg.querySelectorAll(".ggbi-alluvial-ribbon").length).toBe(4);
      assertNoNaNSvgAttrs(alv.svg);

      const mos = runRenderer(
        renderAlluvialMosaic,
        twoStage,
        makeAnalyticsSpec("alluvial_mosaic", { categoricalMode: "mosaic" }),
        w,
        h
      );
      expect(mos.svg.querySelectorAll(".ggbi-mosaic-tile").length).toBe(4);
      expect(mos.svg.querySelector(".ggbi-mosaic-stats")?.textContent).toContain("χ²");
      assertNoNaNSvgAttrs(mos.svg);
    }

    const alv3 = runRenderer(
      renderAlluvialMosaic,
      threeStage,
      makeAnalyticsSpec("alluvial_mosaic", { categoricalMode: "alluvial" }),
      800,
      500
    );
    const firstRibbon = alv3.svg.querySelector(".ggbi-alluvial-ribbon");
    expect(firstRibbon).not.toBeNull();
    firstRibbon!.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    expect(alv3.callbacks.onSelectMany).toHaveBeenCalledTimes(1);

    const mosHC = runRenderer(
      renderAlluvialMosaic,
      twoStage,
      makeAnalyticsSpec("alluvial_mosaic", { categoricalMode: "mosaic" }),
      800,
      500,
      HC_PALETTE
    );
    const firstTile = mosHC.svg.querySelector(".ggbi-mosaic-tile");
    firstTile!.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    expect(mosHC.callbacks.onSelectMany).toHaveBeenCalledTimes(1);
    assertNoNaNSvgAttrs(mosHC.svg);

    expect(errSpy).not.toHaveBeenCalled();
    errSpy.mockRestore();
  });

  it("renders hexbin_contour in hexbin, contour, and both modes across viewports and HC", () => {
    const errSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    const rows = makeDensityRows();

    for (const [w, h] of VIEWPORTS) {
      const hex = runRenderer(
        renderHexbinContour,
        rows,
        makeAnalyticsSpec("hexbin_contour", { densityMode: "hexbin", enableBrushLasso: true }),
        w,
        h
      );
      expect(hex.svg.querySelectorAll(".ggbi-hexbin-cell").length).toBeGreaterThan(0);
      expect(hex.svg.querySelector(".ggbi-brush-lasso")).not.toBeNull();
      assertNoNaNSvgAttrs(hex.svg);

      const con = runRenderer(
        renderHexbinContour,
        rows,
        makeAnalyticsSpec("hexbin_contour", { densityMode: "contour" }),
        w,
        h
      );
      expect(con.svg.querySelectorAll(".ggbi-contour-ring").length).toBeGreaterThan(0);
      assertNoNaNSvgAttrs(con.svg);

      const both = runRenderer(
        renderHexbinContour,
        rows,
        makeAnalyticsSpec("hexbin_contour", { densityMode: "both" }),
        w,
        h
      );
      expect(both.svg.querySelectorAll(".ggbi-hexbin-cell").length).toBeGreaterThan(0);
      expect(both.svg.querySelectorAll(".ggbi-contour-ring").length).toBeGreaterThan(0);
      assertNoNaNSvgAttrs(both.svg);
    }

    // Trigger click on hexbin cell and hover on contour overlay
    const hexClick = runRenderer(
      renderHexbinContour,
      rows,
      makeAnalyticsSpec("hexbin_contour", { densityMode: "hexbin" }),
      800,
      500
    );
    const cell = hexClick.svg.querySelector(".ggbi-hexbin-cell");
    cell!.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    expect(hexClick.callbacks.onSelectMany).toHaveBeenCalledTimes(1);

    const contourHover = runRenderer(
      renderHexbinContour,
      rows,
      makeAnalyticsSpec("hexbin_contour", { densityMode: "contour", enableBrushLasso: false }),
      800,
      500,
      HC_PALETTE
    );
    const overlay = contourHover.svg.querySelector(".ggbi-delaunay-overlay");
    expect(overlay).not.toBeNull();
    overlay!.dispatchEvent(new MouseEvent("pointermove", { bubbles: true, clientX: 200, clientY: 200 }));
    expect(contourHover.callbacks.onTooltipMove).toHaveBeenCalledTimes(1);
    assertNoNaNSvgAttrs(contourHover.svg);

    expect(errSpy).not.toHaveBeenCalled();
    errSpy.mockRestore();
  });
});
