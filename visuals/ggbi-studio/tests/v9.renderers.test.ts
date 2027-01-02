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

describe("v9.0 renderers (Presets 81-84)", () => {
  it("renders Preset 81 multi_axis_strip with 4 independent Y-axes and compact mode", () => {
    const rows: GGDataRow<string>[] = [];
    for (let t = 0; t < 20; t++) {
      rows.push(row(rows.length, { x: t, y: 10 + t * 0.2, color: "Pressure" }));
      rows.push(row(rows.length, { x: t, y: 300 + Math.sin(t) * 20, color: "Temp" }));
      rows.push(row(rows.length, { x: t, y: 50 + t * 2, color: "Flow" }));
      rows.push(row(rows.length, { x: t, y: 3000 + t * 15, color: "RPM" }));
    }
    const container = document.createElement("div");
    const res = renderChart({
      container,
      viewport: { width: 800, height: 480 },
      rows,
      spec: { ...DEFAULT_GG_SPEC, preset: "multi_axis_strip" },
      columnLabels: { x: "Time (s)" },
      highContrast: { isHighContrast: false, background: "#fff", foreground: "#000" },
      callbacks: makeCallbacks()
    });
    expect(res.markCount).toBeGreaterThan(0);
    expect(container.querySelectorAll(".ggbi-strip-line")).toHaveLength(4);

    // Compact viewport check
    const small = document.createElement("div");
    const smallRes = renderChart({
      container: small,
      viewport: { width: 300, height: 200 },
      rows,
      spec: { ...DEFAULT_GG_SPEC, preset: "multi_axis_strip" },
      columnLabels: {},
      highContrast: { isHighContrast: true, background: "#000", foreground: "#fff" },
      callbacks: makeCallbacks()
    });
    expect(smallRes.markCount).toBeGreaterThan(0);
  });

  it("renders Preset 82 smith_chart with VSWR circles, trace & KPI pill", () => {
    const rows: GGDataRow<string>[] = [
      row(0, { x: 25, y: -40, color: "Antenna A", label: "2.0 GHz" }),
      row(1, { x: 48, y: 2, color: "Antenna A", label: "2.4 GHz" }),
      row(2, { x: 80, y: 35, color: "Antenna A", label: "2.8 GHz" }),
      row(3, { x: 52, y: -5, color: "Matched", label: "2.4 GHz" })
    ];
    const container = document.createElement("div");
    const res = renderChart({
      container,
      viewport: { width: 700, height: 500 },
      rows,
      spec: { ...DEFAULT_GG_SPEC, preset: "smith_chart" },
      columnLabels: { x: "R (Ω)", y: "X (Ω)" },
      highContrast: { isHighContrast: false, background: "#fff", foreground: "#000" },
      callbacks: makeCallbacks()
    });
    expect(res.markCount).toBe(4);
    expect(container.querySelector(".ggbi-smith-kpi")?.textContent).toContain("Z₀ = 50Ω");
    expect(container.querySelectorAll(".ggbi-smith-trace").length).toBeGreaterThanOrEqual(1);
  });

  it("renders Preset 83 od_flow_map offline with y2Label destination support", () => {
    const rows: GGDataRow<string>[] = [
      row(0, { x: "SIN", y2Label: "HKG", y: 420, color: "Air" }),
      row(1, { x: "HKG", y2Label: "SIN", y: 310, color: "Air" }),
      row(2, { x: "SIN", y2Label: "LHR", y: 280, color: "Sea" }),
      row(3, { x: "LAX", y2Label: "NRT", y: 510, color: "Air" })
    ];
    const container = document.createElement("div");
    const res = renderChart({
      container,
      viewport: { width: 820, height: 480 },
      rows,
      spec: { ...DEFAULT_GG_SPEC, preset: "od_flow_map" },
      columnLabels: {},
      highContrast: { isHighContrast: false, background: "#fff", foreground: "#000" },
      callbacks: makeCallbacks()
    });
    expect(res.markCount).toBe(4);
    expect(container.querySelectorAll(".ggbi-od-arc")).toHaveLength(4);
    expect(container.querySelector(".ggbi-od-kpi")?.textContent).toContain("4 corridors");
  });

  it("renders Preset 84 doe_effects_rsm in both half_normal and rsm_contour modes", () => {
    const effRows: GGDataRow<string>[] = [
      row(0, { x: "Temp", y: 12.4 }),
      row(1, { x: "Catalyst", y: 8.2 }),
      row(2, { x: "Temp*Cat", y: -6.1 }),
      row(3, { x: "Time", y: 1.4 }),
      row(4, { x: "Stir", y: -0.9 }),
      row(5, { x: "Pressure", y: 0.5 }),
      row(6, { x: "Feed", y: -0.3 })
    ];
    const c1 = document.createElement("div");
    const r1 = renderChart({
      container: c1,
      viewport: { width: 700, height: 450 },
      rows: effRows,
      spec: { ...DEFAULT_GG_SPEC, preset: "doe_effects_rsm", engV9: { ...DEFAULT_GG_SPEC.engV9!, doeMode: "half_normal" } },
      columnLabels: { x: "Factor", y: "Effect" },
      highContrast: { isHighContrast: false, background: "#fff", foreground: "#000" },
      callbacks: makeCallbacks()
    });
    expect(r1.markCount).toBe(7);
    expect(c1.querySelector(".ggbi-doe-kpi")?.textContent).toContain("PSE=");

    const rsmRows: GGDataRow<string>[] = [];
    for (let x1 = -1; x1 <= 1; x1++) {
      for (let x2 = -1; x2 <= 1; x2++) {
        rsmRows.push(row(rsmRows.length, { x: x1, y2: x2, y: 85 - 5 * x1 * x1 - 4 * x2 * x2 + 1.5 * x1 * x2 }));
      }
    }
    const c2 = document.createElement("div");
    const r2 = renderChart({
      container: c2,
      viewport: { width: 700, height: 450 },
      rows: rsmRows,
      spec: { ...DEFAULT_GG_SPEC, preset: "doe_effects_rsm", engV9: { ...DEFAULT_GG_SPEC.engV9!, doeMode: "rsm_contour" } },
      columnLabels: { x: "Temp", y: "Yield", y2: "Catalyst" },
      highContrast: { isHighContrast: false, background: "#fff", foreground: "#000" },
      callbacks: makeCallbacks()
    });
    expect(r2.markCount).toBe(9);
    expect(c2.querySelector(".ggbi-rsm-kpi")?.textContent).toContain("MAXIMUM");
  });

  it("handles empty datasets cleanly across all 4 v9 presets", () => {
    for (const preset of ["multi_axis_strip", "smith_chart", "od_flow_map", "doe_effects_rsm"] as const) {
      const container = document.createElement("div");
      const res = renderChart({
        container,
        viewport: { width: 500, height: 350 },
        rows: [],
        spec: { ...DEFAULT_GG_SPEC, preset },
        columnLabels: {},
        highContrast: { isHighContrast: false, background: "#fff", foreground: "#000" },
        callbacks: makeCallbacks()
      });
      expect(res.markCount).toBe(0);
    }
  });
});
