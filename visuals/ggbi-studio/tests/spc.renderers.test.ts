// @vitest-environment jsdom
import {
  DEFAULT_GG_SPC_CONFIG,
  DEFAULT_GG_SPEC,
  type GGDataRow,
  type GGSpcChartType,
  type GGSpec
} from "@ggbi/core";
import { describe, expect, it, vi } from "vitest";
import { renderChart, type RenderChartCallbacks } from "../src/renderers/index";
import { toGGSpec, VisualFormattingSettingsModel } from "../src/settings";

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

function makeRowsForChart(chartType: GGSpcChartType): GGDataRow<string>[] {
  if (chartType === "xbar_r" || chartType === "xbar_s") {
    const out: GGDataRow<string>[] = [];
    let idx = 0;
    for (let g = 1; g <= 8; g++) {
      for (let k = 0; k < 4; k++) {
        out.push({
          rowIndex: idx,
          x: `SG${g}`,
          y: 50 + (g === 7 ? 18 : 0) + (k - 1.5) * 2.1 + Math.sin(idx) * 1.4,
          tooltipExtras: [],
          selectionId: `sel-${idx}`
        });
        idx++;
      }
    }
    return out;
  }

  if (chartType === "p" || chartType === "laney_p") {
    return Array.from({ length: 14 }, (_, i) => ({
      rowIndex: i,
      x: `W${i + 1}`,
      y: i === 10 ? 48 : 12 + (i % 4) * 2,
      y2: 100 + (i % 3) * 40,
      tooltipExtras: [],
      selectionId: `sel-${i}`
    }));
  }

  if (chartType === "np") {
    return Array.from({ length: 14 }, (_, i) => ({
      rowIndex: i,
      x: `W${i + 1}`,
      y: i === 9 ? 28 : 6 + (i % 3) * 2,
      y2: 100,
      tooltipExtras: [],
      selectionId: `sel-${i}`
    }));
  }

  if (chartType === "c") {
    return Array.from({ length: 14 }, (_, i) => ({
      rowIndex: i,
      x: `M${i + 1}`,
      y: i === 11 ? 30 : 8 + (i % 5),
      tooltipExtras: [],
      selectionId: `sel-${i}`
    }));
  }

  if (chartType === "u" || chartType === "laney_u") {
    return Array.from({ length: 14 }, (_, i) => ({
      rowIndex: i,
      x: `M${i + 1}`,
      y: i === 8 ? 35 : 6 + (i % 4) * 2,
      y2: 10 + (i % 3) * 5,
      tooltipExtras: [],
      selectionId: `sel-${i}`
    }));
  }

  if (chartType === "cusum") {
    return Array.from({ length: 16 }, (_, i) => ({
      rowIndex: i,
      x: `T${i + 1}`,
      y: i < 8 ? 100 + (i % 3) - 1 : 112 + (i % 2),
      tooltipExtras: [],
      selectionId: `sel-${i}`
    }));
  }

  // xmr, ewma
  return Array.from({ length: 16 }, (_, i) => ({
    rowIndex: i,
    x: `D${i + 1}`,
    y: i === 12 ? 140 : 100 + Math.sin(i * 0.9) * 3.5,
    tooltipExtras: [],
    selectionId: `sel-${i}`
  }));
}

function makeSpcSpec(overrides?: Partial<NonNullable<GGSpec["spc"]>>): GGSpec {
  return {
    ...DEFAULT_GG_SPEC,
    preset: "spc_control_suite",
    spc: {
      ...DEFAULT_GG_SPC_CONFIG,
      ...overrides
    }
  };
}

function assertNoNaNAttrs(svg: SVGSVGElement): void {
  const all = svg.querySelectorAll("*");
  for (let i = 0; i < all.length; i++) {
    const el = all[i];
    for (let j = 0; j < el.attributes.length; j++) {
      const attr = el.attributes[j];
      expect(attr.value, `${el.tagName}[${attr.name}]`).not.toMatch(/\bNaN\b/);
    }
  }
}

const ALL_CHART_TYPES: GGSpcChartType[] = [
  "xmr",
  "xbar_r",
  "xbar_s",
  "p",
  "np",
  "c",
  "u",
  "laney_p",
  "laney_u",
  "ewma",
  "cusum"
];

const VIEWPORTS = [
  { width: 300, height: 200 },
  { width: 800, height: 500 },
  { width: 1600, height: 900 }
];

describe("spc_control_suite renderer", () => {
  it("renders all 11 SPC chart types cleanly at 300x200, 800x500, and 1600x900 with zero NaN attributes", () => {
    const errSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      for (const chartType of ALL_CHART_TYPES) {
        const rows = makeRowsForChart(chartType);
        const spec = makeSpcSpec({ spcChartType: chartType });
        for (const viewport of VIEWPORTS) {
          const container = document.createElement("div");
          const result = renderChart({
            container,
            viewport,
            rows,
            spec,
            columnLabels: { x: "Period", y: "Measure", y2: "Denom" },
            callbacks: makeCallbacks()
          });
          const svg = container.querySelector("svg");
          expect(svg, `${chartType} @ ${viewport.width}x${viewport.height}`).not.toBeNull();
          expect(result.panelCount).toBe(1);
          expect(result.markCount).toBeGreaterThan(0);
          assertNoNaNAttrs(svg!);
        }
      }
      expect(errSpy).not.toHaveBeenCalled();
    } finally {
      errSpy.mockRestore();
    }
  });

  it("renders dual panels for xmr, xbar_r, xbar_s, and cusum at 800x500", () => {
    const dualTypes: GGSpcChartType[] = ["xmr", "xbar_r", "xbar_s", "cusum"];
    for (const chartType of dualTypes) {
      const container = document.createElement("div");
      renderChart({
        container,
        viewport: { width: 800, height: 500 },
        rows: makeRowsForChart(chartType),
        spec: makeSpcSpec({ spcChartType: chartType, showSecondaryPanel: true }),
        columnLabels: { x: "Period", y: "Value" },
        callbacks: makeCallbacks()
      });
      expect(
        container.querySelector(".ggbi-spc-secondary-marks"),
        `${chartType} secondary panel`
      ).not.toBeNull();
      expect(container.querySelector(".ggbi-spc-secondary-title")).not.toBeNull();
      if (chartType === "cusum") {
        expect(container.querySelector(".ggbi-spc-cusum-plus")).not.toBeNull();
        expect(container.querySelector(".ggbi-spc-cusum-minus")).not.toBeNull();
        expect(container.querySelector(".ggbi-spc-cusum-h")).not.toBeNull();
      }
    }
  });

  it("renders phase re-basing splits inside a single unified panel when facetRow changes", () => {
    const rows: GGDataRow<string>[] = Array.from({ length: 16 }, (_, i) => ({
      rowIndex: i,
      x: `M${i + 1}`,
      y: i < 8 ? 100 + (i % 3) * 2 : 130 + (i % 3) * 2,
      facetRow: i < 8 ? "Baseline" : "Post-Intervention",
      tooltipExtras: [],
      selectionId: `sel-${i}`
    }));

    const container = document.createElement("div");
    const result = renderChart({
      container,
      viewport: { width: 800, height: 500 },
      rows,
      spec: makeSpcSpec({ spcChartType: "xmr" }),
      columnLabels: { x: "Month", y: "Score", facetRow: "Phase" },
      callbacks: makeCallbacks()
    });

    expect(result.panelCount).toBe(1);
    expect(container.querySelectorAll(".ggbi-spc-phase-split").length).toBe(1);
    expect(container.querySelectorAll(".ggbi-spc-phase-label").length).toBe(2);
    expect(container.querySelectorAll(".ggbi-spc-cl").length).toBe(2);
  });

  it("renders dual-encoded violation glyphs with accessible aria-label naming broken rule(s)", () => {
    const container = document.createElement("div");
    renderChart({
      container,
      viewport: { width: 800, height: 500 },
      rows: makeRowsForChart("xmr"),
      spec: makeSpcSpec({ spcChartType: "xmr", ruleSet: "nelson_8" }),
      columnLabels: { x: "Day", y: "Wait Time" },
      callbacks: makeCallbacks()
    });

    const violations = container.querySelectorAll(".ggbi-spc-violation");
    expect(violations.length).toBeGreaterThan(0);
    const first = violations[0];
    expect(first.getAttribute("data-glyph")).toBeTruthy();
    const aria = first.getAttribute("aria-label") ?? "";
    expect(aria).toContain("Special cause");
    expect(aria).toContain("Rule");
  });

  it("renders NHS MDC variation and assurance badges when targetValue and improvementDirection are set", () => {
    const container = document.createElement("div");
    renderChart({
      container,
      viewport: { width: 800, height: 500 },
      rows: makeRowsForChart("xmr"),
      spec: makeSpcSpec({
        spcChartType: "xmr",
        improvementDirection: "decrease",
        targetValue: 90,
        showMdcIcons: true
      }),
      columnLabels: { x: "Day", y: "LOS" },
      callbacks: makeCallbacks()
    });

    const badges = container.querySelectorAll(".ggbi-mdc-badge");
    expect(badges.length).toBe(2);
    expect(container.querySelector(".ggbi-mdc-variation")).not.toBeNull();
    expect(container.querySelector(".ggbi-mdc-assurance")).not.toBeNull();
    expect(container.querySelector(".ggbi-spc-target-line")).not.toBeNull();
  });

  it("supports High Contrast mode cleanly with zero NaN attributes and no heavy band fills", () => {
    const container = document.createElement("div");
    renderChart({
      container,
      viewport: { width: 800, height: 500 },
      rows: makeRowsForChart("xmr"),
      spec: makeSpcSpec({
        spcChartType: "xmr",
        improvementDirection: "increase",
        targetValue: 95,
        showMdcIcons: true
      }),
      columnLabels: { x: "Day", y: "Metric" },
      highContrast: {
        isHighContrast: true,
        background: "#000000",
        foreground: "#ffffff",
        foregroundNeutralSecondary: "#cccccc",
        hyperlink: "#00ffff",
        good: "#00ff00",
        bad: "#ff5555"
      },
      callbacks: makeCallbacks()
    });

    const svg = container.querySelector("svg")!;
    expect(svg).not.toBeNull();
    assertNoNaNAttrs(svg);
    expect(container.querySelectorAll(".ggbi-spc-zone-1sigma").length).toBe(0);
    expect(container.querySelectorAll(".ggbi-spc-zone-2sigma").length).toBe(0);
    expect(container.querySelectorAll(".ggbi-mdc-badge").length).toBe(2);
  });

  it("clamps SpcConfigCard parameters and maps blank targetValue to null in toGGSpec()", () => {
    const model = new VisualFormattingSettingsModel();
    expect(model.spcConfigCard.slices).toHaveLength(10);

    model.spcConfigCard.ewmaLambda.value = 5.0;
    model.spcConfigCard.ewmaL.value = 0.2;
    model.spcConfigCard.cusumK.value = -1;
    model.spcConfigCard.cusumH.value = 99;
    model.spcConfigCard.targetValue.value = Number.NaN;

    const spec = toGGSpec(model);
    expect(spec.spc?.ewmaLambda).toBe(1.0);
    expect(spec.spc?.ewmaL).toBe(1.0);
    expect(spec.spc?.cusumK).toBe(0.1);
    expect(spec.spc?.cusumH).toBe(15.0);
    expect(spec.spc?.targetValue).toBeNull();

    model.spcConfigCard.targetValue.value = 42.5;
    expect(toGGSpec(model).spc?.targetValue).toBe(42.5);
  });

  it("handles empty or non-numeric rows gracefully", () => {
    const container = document.createElement("div");
    const res = renderChart({
      container,
      viewport: { width: 640, height: 400 },
      rows: [
        { rowIndex: 0, x: "A", y: null, tooltipExtras: [], selectionId: "s0" },
        { rowIndex: 1, x: "B", y: Number.NaN, tooltipExtras: [], selectionId: "s1" }
      ],
      spec: makeSpcSpec({ spcChartType: "xmr" }),
      columnLabels: { x: "Period", y: "Value" },
      callbacks: makeCallbacks()
    });
    expect(res.markCount).toBe(0);
    expect(container.querySelector(".ggbi-empty-state")).not.toBeNull();
  });
});
