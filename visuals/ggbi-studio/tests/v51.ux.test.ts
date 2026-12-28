// @vitest-environment jsdom
import {
  DEFAULT_GG_SPEC,
  DEFAULT_GG_STYLING_CONFIG,
  resolveTheme,
  type GGDataRow,
  type GGSpec
} from "@ggbi/core";
import { describe, expect, it, vi } from "vitest";
import { InteractivityController } from "../src/interactivity";
import { renderChart, type RenderChartCallbacks } from "../src/renderers";
import { VisualFormattingSettingsModel, toGGSpec } from "../src/settings";

function makeCallbacks(): RenderChartCallbacks<string> {
  return {
    onSelect: vi.fn(),
    onSelectMany: vi.fn(),
    onClearSelection: vi.fn(),
    onContextMenu: vi.fn(),
    onTooltipShow: vi.fn(),
    onTooltipMove: vi.fn(),
    onTooltipHide: vi.fn(),
    allowInteractions: true
  };
}

function makeContainer(): HTMLDivElement {
  return document.createElement("div");
}

function scatterRows(count = 12): GGDataRow<string>[] {
  return Array.from({ length: count }, (_, i) => ({
    rowIndex: i,
    x: i + 1,
    y: (i + 1) * 10,
    color: i % 2 === 0 ? "Group A" : "Group B",
    label: `P${i + 1}`,
    tooltipExtras: [],
    selectionId: `sel-${i}`
  }));
}

describe("Step 1 UX & Depth Hardening (v5.1)", () => {
  it("scales all fontSize tokens via resolveTheme(..., fontScale) and clamps to [0.75, 1.5]", () => {
    const base = resolveTheme("minimal");
    const big = resolveTheme("minimal", undefined, 1.4);
    const tooBig = resolveTheme("minimal", undefined, 5.0);
    const tooSmall = resolveTheme("minimal", undefined, 0.2);

    expect(big.fontSizeBase).toBeCloseTo(base.fontSizeBase * 1.4, 2);
    expect(big.fontSizeAxisTick).toBeCloseTo(base.fontSizeAxisTick * 1.4, 2);
    expect(tooBig.fontSizeBase).toBeCloseTo(base.fontSizeBase * 1.5, 2);
    expect(tooSmall.fontSizeBase).toBeCloseTo(base.fontSizeBase * 0.75, 2);
  });

  it("renders custom axis titles, custom Y/X reference lines, and legendPosition hidden in scatter_repel", () => {
    const container = makeContainer();
    const spec: GGSpec = {
      ...DEFAULT_GG_SPEC,
      preset: "scatter_repel",
      styling: {
        ...DEFAULT_GG_STYLING_CONFIG,
        customXTitle: "Custom Dose (mg)",
        customYTitle: "Custom Response (%)",
        yMin: 0,
        yMax: 150,
        refLineY: 60,
        refLineYLabel: "Target 60",
        refLineX: 6,
        refLineXLabel: "Pivot",
        fontScale: 1.25,
        legendPosition: "hidden"
      }
    };

    renderChart({
      container,
      viewport: { width: 800, height: 500 },
      rows: scatterRows(),
      spec,
      columnLabels: { x: "raw_x", y: "raw_y", color: "grp" },
      callbacks: makeCallbacks()
    });

    const axisTitles = Array.from(container.querySelectorAll(".ggbi-axis-title")).map(
      (el) => el.textContent
    );
    expect(axisTitles).toContain("Custom Dose (mg)");
    expect(axisTitles).toContain("Custom Response (%)");
    expect(container.querySelector(".ggbi-custom-ref-y")).not.toBeNull();
    expect(container.querySelector(".ggbi-custom-ref-y-label")?.textContent).toBe("Target 60");
    expect(container.querySelector(".ggbi-custom-ref-x")).not.toBeNull();
    expect(container.querySelector(".ggbi-custom-ref-x-label")?.textContent).toBe("Pivot");
    expect(container.querySelector(".ggbi-legend")).toBeNull();
  });

  it("renders structured safe-DOM landing page card with domain badge and required/optional chips", () => {
    const container = makeContainer();
    const controller = new InteractivityController({
      select: vi.fn(),
      clear: vi.fn(),
      hasSelection: vi.fn(() => false),
      registerOnSelectCallback: vi.fn(),
      getSelectionIds: vi.fn(() => [])
    } as never);

    controller.renderLandingPage(container, undefined, "yield_curve_nss");

    expect(container.querySelector(".ggbi-landing-card")).not.toBeNull();
    expect(container.querySelector(".ggbi-landing-badge")?.textContent).toBe("Finance");
    expect(container.querySelector(".ggbi-landing-preset-title")?.textContent).toContain("Yield Curve");
    expect(container.querySelectorAll(".ggbi-landing-chip-req").length).toBeGreaterThanOrEqual(2);
    expect(container.querySelectorAll(".ggbi-landing-chip-opt").length).toBeGreaterThanOrEqual(1);
    expect(container.querySelector(".ggbi-landing-tip")?.textContent).toContain("3M");
  });

  it("enables auto-faceting on newly unlocked presets (yield_curve_nss, drawdown_var, stl_acf_timeseries)", () => {
    const yieldRows: GGDataRow<string>[] = [
      { rowIndex: 0, x: "3M", y: 5.1, facetCol: "2024", tooltipExtras: [], selectionId: "a" },
      { rowIndex: 1, x: "2Y", y: 4.8, facetCol: "2024", tooltipExtras: [], selectionId: "b" },
      { rowIndex: 2, x: "10Y", y: 4.2, facetCol: "2024", tooltipExtras: [], selectionId: "c" },
      { rowIndex: 3, x: "3M", y: 4.3, facetCol: "2025", tooltipExtras: [], selectionId: "d" },
      { rowIndex: 4, x: "2Y", y: 4.1, facetCol: "2025", tooltipExtras: [], selectionId: "e" },
      { rowIndex: 5, x: "10Y", y: 4.5, facetCol: "2025", tooltipExtras: [], selectionId: "f" }
    ];
    const container = makeContainer();
    const res = renderChart({
      container,
      viewport: { width: 900, height: 420 },
      rows: yieldRows,
      spec: { ...DEFAULT_GG_SPEC, preset: "yield_curve_nss" },
      columnLabels: { x: "Tenor", y: "Yield" },
      callbacks: makeCallbacks()
    });
    expect(res.panelCount).toBe(2);
    expect(container.querySelectorAll(".ggbi-facet-strip").length).toBe(2);
  });

  it("attaches horizontal brushX on drawdown_var, stl_acf_timeseries, and manhattan_qq when interactions are allowed", () => {
    const ddRows: GGDataRow<string>[] = Array.from({ length: 12 }, (_, i) => ({
      rowIndex: i,
      x: i + 1,
      y: 100 + Math.sin(i) * 8 - i * 0.5,
      tooltipExtras: [],
      selectionId: `dd-${i}`
    }));

    const c1 = makeContainer();
    renderChart({
      container: c1,
      viewport: { width: 800, height: 500 },
      rows: ddRows,
      spec: { ...DEFAULT_GG_SPEC, preset: "drawdown_var" },
      columnLabels: { x: "Day", y: "Price" },
      callbacks: makeCallbacks()
    });
    expect(c1.querySelector(".ggbi-brush-x")).not.toBeNull();
    expect(c1.querySelector(".ggbi-brush-x")?.getAttribute("data-brush-active")).toBe("true");

    const c2 = makeContainer();
    renderChart({
      container: c2,
      viewport: { width: 800, height: 500 },
      rows: ddRows,
      spec: { ...DEFAULT_GG_SPEC, preset: "stl_acf_timeseries" },
      columnLabels: { x: "Month", y: "Value" },
      callbacks: makeCallbacks()
    });
    expect(c2.querySelector(".ggbi-brush-x")).not.toBeNull();

    const gwasRows: GGDataRow<string>[] = Array.from({ length: 16 }, (_, i) => ({
      rowIndex: i,
      x: (i + 1) * 1000,
      y: i === 5 ? 1e-9 : 0.2,
      color: i < 8 ? "1" : "2",
      label: `rs${i}`,
      tooltipExtras: [],
      selectionId: `g-${i}`
    }));
    const c3 = makeContainer();
    renderChart({
      container: c3,
      viewport: { width: 800, height: 500 },
      rows: gwasRows,
      spec: { ...DEFAULT_GG_SPEC, preset: "manhattan_qq" },
      columnLabels: { x: "Pos", y: "P" },
      callbacks: makeCallbacks()
    });
    expect(c3.querySelector(".ggbi-brush-x")).not.toBeNull();
  });

  it("maps AxisStylingCard settings through toGGSpec and keeps card visible across presets", () => {
    const model = new VisualFormattingSettingsModel();
    model.axisStylingCard.customXTitle.value = "Time (wk)";
    model.axisStylingCard.refLineY.value = 42;
    model.axisStylingCard.fontScale.value = 2.0; // clamped to 1.5
    model.applyPresetVisibility("kaplan_meier");

    expect(model.axisStylingCard.visible).toBe(true);
    const spec = toGGSpec(model);
    expect(spec.styling?.customXTitle).toBe("Time (wk)");
    expect(spec.styling?.refLineY).toBe(42);
    expect(spec.styling?.fontScale).toBe(1.5);
  });
});
