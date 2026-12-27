// @vitest-environment jsdom
import { DEFAULT_GG_SPEC, type GGDataRow, type GGSpec } from "@ggbi/core";
import { describe, expect, it, vi } from "vitest";
import { InteractivityController } from "../src/interactivity";
import { renderChart } from "../src/renderers/index";
import { attachBrushLasso } from "../src/renderers/brushLasso";
import { elSvg } from "../src/renderers/svgHelpers";
import type { RenderChartCallbacks } from "../src/renderers/types";

function makeCallbacks(overrides: Partial<RenderChartCallbacks<string>> = {}): RenderChartCallbacks<string> {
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
    ...overrides
  };
}

describe("v2.0.1 live stress-test regressions", () => {
  it("applies and clears JSON IBasicFilter alongside selectionManager in InteractivityController", () => {
    const selectSpy = vi.fn().mockResolvedValue([]);
    const clearSpy = vi.fn().mockResolvedValue(undefined);
    const applyJsonFilter = vi.fn();

    const ctrl = new InteractivityController(
      { select: selectSpy, clear: clearSpy } as never,
      undefined,
      { applyJsonFilter } as never
    );
    ctrl.setCrossFilterResolver((ids) => ({
      target: { table: "movies_upset", column: "movie_id" },
      values: ids.map((id) => String((id as unknown as { getKey: () => string }).getKey()))
    }));

    const id1 = { getKey: () => "M001" } as never;
    const id2 = { getKey: () => "M002" } as never;

    ctrl.selectMany([id1, id2], false, vi.fn());
    expect(selectSpy).toHaveBeenCalledWith([id1, id2], false);
    expect(applyJsonFilter).toHaveBeenCalledTimes(1);
    expect(applyJsonFilter).toHaveBeenLastCalledWith(
      expect.objectContaining({
        target: { table: "movies_upset", column: "movie_id" },
        operator: "In",
        values: ["M001", "M002"],
        filterType: 1
      }),
      "general",
      "filter",
      expect.anything()
    );

    ctrl.clear(vi.fn());
    expect(clearSpy).toHaveBeenCalledTimes(1);
    expect(applyJsonFilter).toHaveBeenCalledTimes(2);
    expect(applyJsonFilter.mock.calls[1][0]).toBeNull();
  });

  it("suppresses auto-faceting for oncology_waterfall_swimmer and alluvial mode while keeping mosaic faceted", () => {
    const oncologyRows: GGDataRow<string>[] = [
      { rowIndex: 0, label: "P1", y: -60, y2: 40, color: "PR", facetCol: "Ongoing", selectionId: "p1" },
      { rowIndex: 1, label: "P2", y: 35, y2: 12, color: "PD", facetCol: "Death", selectionId: "p2" },
      { rowIndex: 2, label: "P3", y: -100, y2: 52, color: "CR", facetCol: "CR", selectionId: "p3" }
    ];
    const oncoContainer = document.createElement("div");
    const oncoSpec: GGSpec = {
      ...DEFAULT_GG_SPEC,
      preset: "oncology_waterfall_swimmer",
      facet: { mode: "none", ncol: 2, scales: "fixed" }
    };
    renderChart({
      container: oncoContainer,
      viewport: { width: 800, height: 500 },
      rows: oncologyRows,
      spec: oncoSpec,
      columnLabels: {},
      callbacks: makeCallbacks()
    });
    expect(oncoContainer.querySelectorAll(".ggbi-panel").length).toBe(1);
    const recistLabels = Array.from(oncoContainer.querySelectorAll(".ggbi-recist-label"));
    expect(recistLabels.length).toBeGreaterThanOrEqual(1);
    expect(oncoContainer.querySelector(".ggbi-recist-labels")).not.toBeNull();

    const titanicRows: GGDataRow<string>[] = [
      { rowIndex: 0, x: "1st", color: "Yes", facetCol: "Female", y: 140, selectionId: "t1" },
      { rowIndex: 1, x: "1st", color: "No", facetCol: "Female", y: 4, selectionId: "t2" },
      { rowIndex: 2, x: "3rd", color: "Yes", facetCol: "Male", y: 75, selectionId: "t3" },
      { rowIndex: 3, x: "3rd", color: "No", facetCol: "Male", y: 387, selectionId: "t4" }
    ];

    const alluvialContainer = document.createElement("div");
    renderChart({
      container: alluvialContainer,
      viewport: { width: 800, height: 500 },
      rows: titanicRows,
      spec: {
        ...DEFAULT_GG_SPEC,
        preset: "alluvial_mosaic",
        analytics: { ...DEFAULT_GG_SPEC.analytics, categoricalMode: "alluvial" }
      },
      columnLabels: {},
      callbacks: makeCallbacks()
    });
    expect(alluvialContainer.querySelectorAll(".ggbi-panel").length).toBe(1);

    const mosaicContainer = document.createElement("div");
    renderChart({
      container: mosaicContainer,
      viewport: { width: 800, height: 500 },
      rows: titanicRows,
      spec: {
        ...DEFAULT_GG_SPEC,
        preset: "alluvial_mosaic",
        analytics: { ...DEFAULT_GG_SPEC.analytics, categoricalMode: "mosaic" }
      },
      columnLabels: {},
      callbacks: makeCallbacks()
    });
    expect(mosaicContainer.querySelectorAll(".ggbi-panel").length).toBe(2);
  });

  it("dims unselected UpSet bars when selection is active and keeps selected bar at full opacity", () => {
    const rows: GGDataRow<string>[] = [
      { rowIndex: 0, x: "Drama", y: 1, label: "M1", selectionId: "m1" },
      { rowIndex: 1, x: "Comedy", y: 1, label: "M2", selectionId: "m2" },
      { rowIndex: 2, x: "Drama", y: 1, label: "M3", selectionId: "m3" },
      { rowIndex: 3, x: "Comedy", y: 1, label: "M3", selectionId: "m3" }
    ];
    const container = document.createElement("div");
    renderChart({
      container,
      viewport: { width: 640, height: 420 },
      rows,
      spec: { ...DEFAULT_GG_SPEC, preset: "upset_plot" },
      columnLabels: {},
      callbacks: makeCallbacks({
        hasActiveSelection: () => true,
        isSelected: (id) => id === "m1"
      })
    });
    const bars = Array.from(container.querySelectorAll(".ggbi-upset-bar"));
    expect(bars.length).toBeGreaterThanOrEqual(2);
    const opacities = bars.map((b) => Number(b.getAttribute("opacity")));
    expect(opacities).toContain(1);
    expect(opacities).toContain(0.3);
  });

  it("uses high-contrast non-yellow stroke for 2-model Viridis ROC on light theme and full CI legend", () => {
    const rows: GGDataRow<string>[] = [];
    for (let i = 0; i < 20; i++) {
      const outcome = i >= 10 ? 1 : 0;
      rows.push({
        rowIndex: i * 2,
        y: outcome ? 0.65 + (i % 5) * 0.06 : 0.15 + (i % 5) * 0.06,
        y2: outcome,
        color: "LogReg_Biomarker",
        label: `P${i}`,
        selectionId: `r-${i * 2}`
      });
      rows.push({
        rowIndex: i * 2 + 1,
        y: outcome ? 0.72 + (i % 5) * 0.05 : 0.12 + (i % 5) * 0.05,
        y2: outcome,
        color: "GBM_Combined",
        label: `P${i}`,
        selectionId: `r-${i * 2 + 1}`
      });
    }
    const container = document.createElement("div");
    renderChart({
      container,
      viewport: { width: 820, height: 500 },
      rows,
      spec: { ...DEFAULT_GG_SPEC, preset: "roc_delong", theme: "minimal", palette: "viridis" },
      columnLabels: {},
      callbacks: makeCallbacks()
    });
    const paths = Array.from(container.querySelectorAll(".ggbi-roc-curve"));
    expect(paths).toHaveLength(2);
    // Must not emit unreadable neon yellow (#fde725) on white light theme
    const strokes = paths.map((p) => (p.getAttribute("stroke") ?? "").toLowerCase());
    expect(strokes).not.toContain("#fde725");
    expect(strokes).not.toContain("rgb(253, 231, 37)");

    const legendTexts = Array.from(container.querySelectorAll(".ggbi-roc-legend text")).map(
      (t) => t.textContent ?? ""
    );
    expect(legendTexts.some((t) => t.includes("LogReg_Biomarker") && t.includes(")"))).toBe(true);
    expect(legendTexts.some((t) => t.includes("DeLong"))).toBe(true);
  });

  it("wires contextmenu on both hexbin cells and d3-brush overlay", () => {
    const onContextMenu = vi.fn();
    const hexRows: GGDataRow<string>[] = Array.from({ length: 30 }, (_, i) => ({
      rowIndex: i,
      x: 0.3 + (i % 6) * 0.1,
      y: 1000 + Math.floor(i / 6) * 500,
      selectionId: `h-${i}`
    }));
    const container = document.createElement("div");
    renderChart({
      container,
      viewport: { width: 640, height: 420 },
      rows: hexRows,
      spec: { ...DEFAULT_GG_SPEC, preset: "hexbin_contour" },
      columnLabels: {},
      callbacks: makeCallbacks({ onContextMenu })
    });
    const hexCell = container.querySelector(".ggbi-hexbin-cell");
    expect(hexCell).not.toBeNull();
    hexCell!.dispatchEvent(new MouseEvent("contextmenu", { bubbles: true, cancelable: true, clientX: 120, clientY: 140 }));
    expect(onContextMenu).toHaveBeenCalledTimes(1);

    const svg = elSvg("svg", { width: 400, height: 300 });
    const g = elSvg("g", {});
    svg.appendChild(g);
    const cb2 = makeCallbacks();
    attachBrushLasso(g, { x: 10, y: 10, width: 300, height: 200 }, [], cb2);
    const overlay = g.querySelector(".overlay");
    expect(overlay).not.toBeNull();
    overlay!.dispatchEvent(new MouseEvent("contextmenu", { bubbles: true, cancelable: true, clientX: 80, clientY: 90 }));
    expect(cb2.onContextMenu).toHaveBeenCalledTimes(1);
  });

  it("clears selectionManager and JSON filter on select/selectMany toggle-off", () => {
    const selectSpy = vi.fn().mockResolvedValue([]);
    const clearSpy = vi.fn().mockResolvedValue(undefined);
    const applyJsonFilter = vi.fn();

    const ctrl = new InteractivityController(
      { select: selectSpy, clear: clearSpy } as never,
      undefined,
      { applyJsonFilter } as never
    );
    ctrl.setCrossFilterResolver((ids) => ({
      target: { table: "movies_upset", column: "movie_id" },
      values: ids.map((id) => String((id as unknown as { getKey: () => string }).getKey()))
    }));

    const id1 = { getKey: () => "M001" } as never;
    const id2 = { getKey: () => "M002" } as never;

    ctrl.selectMany([id1, id2], false, vi.fn());
    expect(selectSpy).toHaveBeenCalledTimes(1);
    expect(clearSpy).toHaveBeenCalledTimes(0);

    // Toggle off the same selection: must call clear(), NOT select([id1, id2], false)
    ctrl.selectMany([id1, id2], false, vi.fn());
    expect(selectSpy).toHaveBeenCalledTimes(1);
    expect(clearSpy).toHaveBeenCalledTimes(1);
    expect(applyJsonFilter.mock.calls[1][0]).toBeNull();

    // Single select toggle-off: must also call clear(), NOT select(id1, false)
    ctrl.select(id1, false, vi.fn());
    expect(selectSpy).toHaveBeenCalledTimes(2);
    ctrl.select(id1, false, vi.fn());
    expect(selectSpy).toHaveBeenCalledTimes(2);
    expect(clearSpy).toHaveBeenCalledTimes(2);
  });

  it("clears on UpSet panel-bg click while preventing d3-brush click bubbling to svg", () => {
    const onClearSelection = vi.fn();
    const upsetRows: GGDataRow<string>[] = [
      { rowIndex: 0, x: "Drama", y: 1, label: "M1", selectionId: "m1" },
      { rowIndex: 1, x: "Comedy", y: 1, label: "M2", selectionId: "m2" }
    ];
    const container = document.createElement("div");
    renderChart({
      container,
      viewport: { width: 640, height: 420 },
      rows: upsetRows,
      spec: { ...DEFAULT_GG_SPEC, preset: "upset_plot" },
      columnLabels: {},
      callbacks: makeCallbacks({ onClearSelection })
    });
    const panelBg = container.querySelector(".ggbi-panel-bg");
    expect(panelBg).not.toBeNull();
    panelBg!.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));
    expect(onClearSelection).toHaveBeenCalledTimes(1);

    const onClearBrush = vi.fn();
    const svg = elSvg("svg", { width: 400, height: 300 });
    svg.addEventListener("click", () => onClearBrush());
    const g = elSvg("g", {});
    svg.appendChild(g);
    attachBrushLasso(g, { x: 10, y: 10, width: 300, height: 200 }, [], makeCallbacks({ onClearSelection: onClearBrush }));
    const overlay = g.querySelector(".overlay");
    expect(overlay).not.toBeNull();
    overlay!.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));
    expect(onClearBrush).toHaveBeenCalledTimes(0);
  });

  it("switches shap_beeswarm and violin_beeswarm to hybrid_canvas above canvasThreshold", () => {
    const shapRows: GGDataRow<string>[] = Array.from({ length: 60 }, (_, i) => ({
      rowIndex: i,
      x: i % 2 === 0 ? "MedInc" : "Latitude",
      y: Math.sin(i * 0.43) * 0.5,
      color: (i % 10) * 1.1,
      label: `H${i}`,
      selectionId: `sh-${i}`
    }));
    const shapContainer = document.createElement("div");
    const shapRes = renderChart({
      container: shapContainer,
      viewport: { width: 640, height: 420 },
      rows: shapRows,
      spec: {
        ...DEFAULT_GG_SPEC,
        preset: "shap_beeswarm",
        analytics: { ...DEFAULT_GG_SPEC.analytics, shapMode: "beeswarm" }
      },
      columnLabels: {},
      canvasThreshold: 25,
      callbacks: makeCallbacks()
    });
    expect(shapRes.renderMode).toBe("hybrid_canvas");
    expect(shapContainer.querySelector("canvas.ggbi-canvas")).not.toBeNull();
    expect(shapContainer.querySelectorAll(".ggbi-shap-dot").length).toBe(0);

    const violinRows: GGDataRow<string>[] = Array.from({ length: 60 }, (_, i) => ({
      rowIndex: i,
      x: i % 3 === 0 ? "Ideal" : i % 3 === 1 ? "Premium" : "Good",
      y: 500 + ((i * 733) % 4500),
      color: i % 3 === 0 ? "Ideal" : i % 3 === 1 ? "Premium" : "Good",
      tooltipExtras: [],
      selectionId: `v-${i}`
    }));
    const violinContainer = document.createElement("div");
    const violinRes = renderChart({
      container: violinContainer,
      viewport: { width: 640, height: 420 },
      rows: violinRows,
      spec: { ...DEFAULT_GG_SPEC, preset: "violin_beeswarm" },
      columnLabels: {},
      canvasThreshold: 25,
      callbacks: makeCallbacks()
    });
    expect(violinRes.renderMode).toBe("hybrid_canvas");
    expect(violinContainer.querySelector("canvas.ggbi-canvas")).not.toBeNull();
    expect(violinContainer.querySelectorAll(".ggbi-violin-path").length).toBe(3);
    expect(violinContainer.querySelectorAll(".ggbi-beeswarm-point").length).toBe(0);
  });
});
