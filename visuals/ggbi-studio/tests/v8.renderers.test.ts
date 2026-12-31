// @vitest-environment jsdom
import { DEFAULT_GG_ESG_OPS_V8_CONFIG, DEFAULT_GG_SPEC, type GGDataRow } from "@ggbi/core";
import { afterEach, describe, expect, it, vi } from "vitest";
import { renderChart } from "../src/renderers/index";

function row(idx: number, overrides: Partial<GGDataRow<string>>): GGDataRow<string> {
  return {
    rowIndex: idx,
    x: null,
    y: null,
    y2: null,
    color: null,
    size: null,
    label: null,
    labelPriority: null,
    facetRow: null,
    facetCol: null,
    tooltipExtras: [],
    selectionId: `s-${idx}`,
    ...overrides
  };
}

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

afterEach(() => {
  document.body.innerHTML = "";
});

describe("ggBI Studio v8.0 renderers (presets 71–80)", () => {
  it("71. macc_abatement renders variable-width bars, carbon price line, and handles empty data", () => {
    const empty = document.createElement("div");
    renderChart({
      container: empty,
      viewport: { width: 400, height: 300 },
      rows: [],
      spec: { ...DEFAULT_GG_SPEC, preset: "macc_abatement" },
      columnLabels: {},
      callbacks: makeCallbacks()
    });
    expect(empty.querySelector("svg")).not.toBeNull();

    const div = document.createElement("div");
    const res = renderChart({
      container: div,
      viewport: { width: 1200, height: 700 },
      rows: [
        row(0, { x: "LED", y: 20, y2: -45, color: "Efficiency" }),
        row(1, { x: "Solar", y: 40, y2: 15, color: "Power" }),
        row(2, { x: "DAC", y: 25, y2: 140, color: "Removals" })
      ],
      spec: {
        ...DEFAULT_GG_SPEC,
        preset: "macc_abatement",
        esgOpsV8: { ...DEFAULT_GG_ESG_OPS_V8_CONFIG, carbonPrice: 50 }
      },
      columnLabels: { x: "Measure", y: "ktCO2e", y2: "$/t" },
      callbacks: makeCallbacks()
    });
    expect(res.markCount).toBe(3);
    expect(div.querySelector("svg")).not.toBeNull();
  });

  it("72. energy_sankey_balance renders multi-layer flow and flags loss nodes", () => {
    const div = document.createElement("div");
    const res = renderChart({
      container: div,
      viewport: { width: 1200, height: 700 },
      rows: [
        row(0, { x: "Grid", color: "Plant", y: 120 }),
        row(1, { x: "Gas", color: "Plant", y: 80 }),
        row(2, { x: "Plant", color: "Product", y: 155 }),
        row(3, { x: "Plant", color: "Heat Loss", y: 45 })
      ],
      spec: { ...DEFAULT_GG_SPEC, preset: "energy_sankey_balance" },
      columnLabels: { x: "Source", color: "Target", y: "MWh" },
      callbacks: makeCallbacks()
    });
    expect(res.markCount).toBeGreaterThanOrEqual(4);
    expect(div.textContent).toContain("Heat Loss");
  });

  it("73. load_duration_carpet renders both carpet and duration modes", () => {
    const rows = [
      row(0, { x: "2026-07-01", y2: 0, y: 310 }),
      row(1, { x: "2026-07-01", y2: 12, y: 520 }),
      row(2, { x: "2026-07-02", y2: 0, y: 295 }),
      row(3, { x: "2026-07-02", y2: 12, y: 540 })
    ];
    for (const loadMode of ["carpet", "duration"] as const) {
      const div = document.createElement("div");
      const res = renderChart({
        container: div,
        viewport: { width: 1000, height: 600 },
        rows,
        spec: {
          ...DEFAULT_GG_SPEC,
          preset: "load_duration_carpet",
          esgOpsV8: { ...DEFAULT_GG_ESG_OPS_V8_CONFIG, loadMode }
        },
        columnLabels: { x: "Day", y: "MW", y2: "Hour" },
        callbacks: makeCallbacks()
      });
      expect(res.markCount).toBeGreaterThan(0);
    }
  });

  it("74. hr_nine_box renders 3x3 cells and employee dots deterministically", () => {
    const div = document.createElement("div");
    const res = renderChart({
      container: div,
      viewport: { width: 900, height: 700 },
      rows: [
        row(0, { x: 3, y: 3, label: "Alice", color: "Eng" }),
        row(1, { x: 2, y: 2, label: "Bob", color: "Ops" }),
        row(2, { x: 1, y: 1, label: "Carol", color: "Sales" })
      ],
      spec: { ...DEFAULT_GG_SPEC, preset: "hr_nine_box" },
      columnLabels: { x: "Performance", y: "Potential", label: "Employee" },
      callbacks: makeCallbacks()
    });
    expect(res.markCount).toBe(3);
    expect(div.textContent).toContain("Top Talent");
  });

  it("75. pay_equity_band renders OLS band, outliers, and High Contrast", () => {
    const div = document.createElement("div");
    const res = renderChart({
      container: div,
      viewport: { width: 1000, height: 600 },
      rows: [
        row(0, { x: 1, y: 55000, color: "A", label: "E1" }),
        row(1, { x: 2, y: 75000, color: "A", label: "E2" }),
        row(2, { x: 3, y: 95000, color: "A", label: "E3" }),
        row(3, { x: 2, y: 45000, color: "B", label: "E4" }),
        row(4, { x: 3, y: 88000, color: "B", label: "E5" })
      ],
      spec: { ...DEFAULT_GG_SPEC, preset: "pay_equity_band" },
      columnLabels: { x: "Grade", y: "Pay", color: "Cohort", label: "Staff" },
      columnFormats: { y: "$#,##0" },
      highContrast: { isHighContrast: true, background: "#000000", foreground: "#ffffff" },
      callbacks: makeCallbacks()
    });
    expect(res.markCount).toBe(5);
    expect(div.textContent).toContain("Max Gap");
  });

  it("76. abc_xyz_matrix renders 9 inventory cells at 300x200 compact size", () => {
    const div = document.createElement("div");
    const res = renderChart({
      container: div,
      viewport: { width: 300, height: 200 },
      rows: [
        row(0, { x: "SKU1", y: 85000, y2: 0.2, color: "Reagents" }),
        row(1, { x: "SKU2", y: 11000, y2: 0.7, color: "Packaging" }),
        row(2, { x: "SKU3", y: 4000, y2: 1.5, color: "Fasteners" })
      ],
      spec: { ...DEFAULT_GG_SPEC, preset: "abc_xyz_matrix" },
      columnLabels: { x: "SKU", y: "Annual Value", y2: "CV" },
      callbacks: makeCallbacks()
    });
    expect(res.markCount).toBe(9);
    expect(div.textContent).toContain("AX");
  });

  it("77. edish_hys_law plots log10 FDA quadrants and Hy's Law count", () => {
    const div = document.createElement("div");
    const res = renderChart({
      container: div,
      viewport: { width: 1000, height: 700 },
      rows: [
        row(0, { x: 1.1, y: 0.8, color: "Placebo", label: "P1" }),
        row(1, { x: 4.5, y: 1.2, color: "Drug", label: "D1" }),
        row(2, { x: 6.2, y: 3.1, color: "Drug", label: "D2" })
      ],
      spec: { ...DEFAULT_GG_SPEC, preset: "edish_hys_law" },
      columnLabels: { x: "ALT / ULN", y: "TBL / ULN", color: "Arm", label: "Subject" },
      callbacks: makeCallbacks()
    });
    expect(res.markCount).toBe(3);
    expect(div.textContent).toContain("Hy's Law");
  });

  it("78. epi_curve_rt renders daily incidence bars and Rt curve", () => {
    const rows = Array.from({ length: 18 }, (_, i) =>
      row(i, { x: `2026-03-${String(i + 1).padStart(2, "0")}`, y: 5 + Math.round(20 * Math.exp(-((i - 9) ** 2) / 18)) })
    );
    const div = document.createElement("div");
    const res = renderChart({
      container: div,
      viewport: { width: 1000, height: 700 },
      rows,
      spec: { ...DEFAULT_GG_SPEC, preset: "epi_curve_rt" },
      columnLabels: { x: "Date", y: "Cases" },
      callbacks: makeCallbacks()
    });
    expect(res.markCount).toBeGreaterThanOrEqual(18);
    expect(div.textContent).toContain("Rt");
  });

  it("79. splom_pairs renders k x k grid with correlations, KDE, and scatter", () => {
    const rows: GGDataRow<string>[] = [];
    let idx = 0;
    for (let i = 1; i <= 8; i++) {
      rows.push(row(idx++, { x: "A", y: i, label: `S${i}`, color: i <= 4 ? "G1" : "G2" }));
      rows.push(row(idx++, { x: "B", y: i * 2 + 1, label: `S${i}`, color: i <= 4 ? "G1" : "G2" }));
      rows.push(row(idx++, { x: "C", y: 15 - i, label: `S${i}`, color: i <= 4 ? "G1" : "G2" }));
    }
    const div = document.createElement("div");
    const res = renderChart({
      container: div,
      viewport: { width: 1000, height: 800 },
      rows,
      spec: { ...DEFAULT_GG_SPEC, preset: "splom_pairs" },
      columnLabels: { x: "Var", y: "Val", label: "ID", color: "Grp" },
      callbacks: makeCallbacks()
    });
    expect(res.markCount).toBeGreaterThan(0);
    expect(div.textContent).toContain("r =");
  });

  it("80. bode_nyquist_freq renders both bode and nyquist modes", () => {
    const rows: GGDataRow<string>[] = [];
    let idx = 0;
    for (let k = -10; k <= 14; k++) {
      const w = Math.pow(10, k / 10);
      const magDb = 20 * Math.log10(4 / Math.pow(1 + w * w, 1.5));
      const phaseDeg = (-3 * Math.atan(w) * 180) / Math.PI;
      rows.push(row(idx++, { x: w, y: magDb, y2: phaseDeg, color: "LoopA" }));
    }
    for (const freqMode of ["bode", "nyquist"] as const) {
      const div = document.createElement("div");
      const res = renderChart({
        container: div,
        viewport: { width: 1000, height: 700 },
        rows,
        spec: {
          ...DEFAULT_GG_SPEC,
          preset: "bode_nyquist_freq",
          esgOpsV8: { ...DEFAULT_GG_ESG_OPS_V8_CONFIG, freqMode }
        },
        columnLabels: { x: "Freq", y: "dB", y2: "Deg", color: "Loop" },
        callbacks: makeCallbacks()
      });
      expect(res.markCount).toBeGreaterThan(0);
      expect(div.textContent).toContain("STABLE");
    }
  });
});
