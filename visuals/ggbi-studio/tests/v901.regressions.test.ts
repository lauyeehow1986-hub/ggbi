// @vitest-environment jsdom
import { DEFAULT_GG_SPEC, type GGDataRow } from "@ggbi/core";
import { describe, expect, it, vi } from "vitest";
import { renderChart } from "../src/renderers";

function makeCallbacks() {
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

function row(idx: number, patch: Partial<GGDataRow<string>>): GGDataRow<string> {
  return {
    rowIndex: idx,
    tooltipExtras: [],
    selectionId: `id-${idx}`,
    ...patch
  };
}

describe("v9.0.1 live stress-test regressions", () => {
  it("1. od_flow_map scales normalized [0,1] hub & polygon coordinates to full map pixels", () => {
    const rows: GGDataRow<string>[] = [
      row(0, { x: "LAX", y2Label: "NRT", y: 640, color: "Air" }),
      row(1, { x: "SIN", y2Label: "LHR", y: 530, color: "Sea" }),
      row(2, { x: "JFK", y2Label: "FRA", y: 510, color: "Air" })
    ];
    const container = document.createElement("div");
    renderChart({
      container,
      viewport: { width: 900, height: 500 },
      rows,
      spec: { ...DEFAULT_GG_SPEC, preset: "od_flow_map" },
      columnLabels: {},
      highContrast: { isHighContrast: false, background: "#fff", foreground: "#000" },
      callbacks: makeCallbacks()
    });
    const circles = Array.from(container.querySelectorAll(".ggbi-od-hubs circle"));
    const xs = circles.map((c) => Number(c.getAttribute("cx")));
    expect(Math.max(...xs) - Math.min(...xs)).toBeGreaterThan(300);
  });

  it("2. doe_effects_rsm RSM contour places filled grid ON TOP of opaque panel bg", () => {
    const rsmRows: GGDataRow<string>[] = [];
    for (let x1 = -1; x1 <= 1; x1++) {
      for (let x2 = -1; x2 <= 1; x2++) {
        rsmRows.push(row(rsmRows.length, { x: x1, y2: x2, y: 85 - 5 * x1 * x1 - 4 * x2 * x2 }));
      }
    }
    const container = document.createElement("div");
    renderChart({
      container,
      viewport: { width: 800, height: 500 },
      rows: rsmRows,
      spec: {
        ...DEFAULT_GG_SPEC,
        preset: "doe_effects_rsm",
        engV9: { ...DEFAULT_GG_SPEC.engV9!, doeMode: "rsm_contour" }
      },
      columnLabels: { x: "Temp", y: "Yield", y2: "Catalyst" },
      highContrast: { isHighContrast: false, background: "#fff", foreground: "#000" },
      callbacks: makeCallbacks()
    });
    const panelBg = container.querySelector(".ggbi-panel-bg");
    const gridG = container.querySelector(".ggbi-rsm-grid");
    expect(panelBg).not.toBeNull();
    expect(gridG).not.toBeNull();
    // DOCUMENT_POSITION_FOLLOWING (4) means gridG is painted AFTER (on top of) panelBg
    expect(panelBg!.compareDocumentPosition(gridG!) & Node.DOCUMENT_POSITION_FOLLOWING).toBe(4);
    expect(container.querySelector(".ggbi-rsm-opt-label")).not.toBeNull();
  });

  it("3. smith_chart swaps 1-click Y2 sweep when Color has many frequency labels & caps legend", () => {
    const rows: GGDataRow<string>[] = [];
    for (let i = 0; i < 14; i++) {
      rows.push(row(i, { x: 40 + i, y: -15 + i * 2, y2: null, y2Label: i < 7 ? "Patch" : "Matched", color: `${(2.0 + i * 0.05).toFixed(2)} GHz` }));
    }
    const container = document.createElement("div");
    renderChart({
      container,
      viewport: { width: 800, height: 500 },
      rows,
      spec: { ...DEFAULT_GG_SPEC, preset: "smith_chart" },
      columnLabels: { x: "R", y: "X" },
      highContrast: { isHighContrast: false, background: "#fff", foreground: "#000" },
      callbacks: makeCallbacks()
    });
    const legendItems = container.querySelectorAll(".ggbi-smith-legend-item");
    expect(legendItems).toHaveLength(2);
    expect(legendItems[0].textContent).toContain("Patch");
    expect(container.querySelector(".ggbi-smith-vswr-label")).not.toBeNull();
  });

  it("4. multi_axis_strip staggers adjacent axis spine titles vertically", () => {
    const rows: GGDataRow<string>[] = [];
    for (let t = 0; t < 10; t++) {
      rows.push(row(rows.length, { x: t, y: 10 + t, color: "Flow_Lpm" }));
      rows.push(row(rows.length, { x: t, y: 20 + t, color: "Pressure_Bar" }));
      rows.push(row(rows.length, { x: t, y: 3000 + t * 10, color: "Speed_RPM" }));
      rows.push(row(rows.length, { x: t, y: 300 + t * 5, color: "Temp_C" }));
    }
    const container = document.createElement("div");
    renderChart({
      container,
      viewport: { width: 1000, height: 500 },
      rows,
      spec: { ...DEFAULT_GG_SPEC, preset: "multi_axis_strip" },
      columnLabels: { x: "Time" },
      highContrast: { isHighContrast: false, background: "#fff", foreground: "#000" },
      callbacks: makeCallbacks()
    });
    const titles = Array.from(container.querySelectorAll(".ggbi-strip-axis-title"));
    expect(titles).toHaveLength(4);
    const ys = titles.map((t) => Number(t.getAttribute("y")));
    // Inner and outer spine titles differ by >= 8px vertically
    expect(Math.max(...ys) - Math.min(...ys)).toBeGreaterThanOrEqual(8);
  });

  it("5. splom_pairs empty-state mentions Features / Values (Wide)", () => {
    const container = document.createElement("div");
    renderChart({
      container,
      viewport: { width: 600, height: 400 },
      rows: [],
      spec: { ...DEFAULT_GG_SPEC, preset: "splom_pairs" },
      columnLabels: {},
      highContrast: { isHighContrast: false, background: "#fff", foreground: "#000" },
      callbacks: makeCallbacks()
    });
    expect(container.textContent).toContain("Features / Values (Wide)");
  });
});
