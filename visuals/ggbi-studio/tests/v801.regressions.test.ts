// @vitest-environment jsdom
import fs from "node:fs";
import path from "node:path";
import {
  DEFAULT_GG_ESG_OPS_V8_CONFIG,
  DEFAULT_GG_SPEC,
  DEFAULT_GG_STYLING_CONFIG,
  type GGDataRow
} from "@ggbi/core";
import { afterEach, describe, expect, it, vi } from "vitest";
import { renderChart } from "../src/renderers/index";

function row(idx: number, overrides: Partial<GGDataRow<string>>): GGDataRow<string> {
  return {
    rowIndex: idx,
    x: null,
    y: null,
    y2: null,
    y2Label: null,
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

describe("ggBI Studio v8.0.1 live stress-test regressions", () => {
  it("1. visual.less prevents .ggbi-landing-search from stretching vertically in the ? guide drawer", () => {
    const lessPath = path.resolve(__dirname, "../style/visual.less");
    const css = fs.readFileSync(lessPath, "utf8");
    expect(css).toMatch(/\.ggbi-guide-switch\s+\.ggbi-landing-search\s*\{[^}]*flex:\s*0\s+0\s+auto/);
  });

  it("2. macc_abatement renders data labels and callout annotations without requiring refLineX/refLineY", () => {
    const div = document.createElement("div");
    renderChart({
      container: div,
      viewport: { width: 1200, height: 700 },
      rows: [
        row(0, { x: "LED", y: 40, y2: -40, color: "Eff" }),
        row(1, { x: "Solar", y: 80, y2: 12, color: "Power" }),
        row(2, { x: "Heat Pump", y: 80, y2: 35, color: "Heat" })
      ],
      spec: {
        ...DEFAULT_GG_SPEC,
        preset: "macc_abatement",
        styling: {
          ...DEFAULT_GG_STYLING_CONFIG,
          showDataLabels: true,
          annotationsJson: '[{"x":100,"y":12,"text":"Tipping Point","color":"#D55E00"}]'
        }
      },
      columnLabels: { x: "measure", y: "abatement_kt", y2: "cost_usd_per_t" },
      callbacks: makeCallbacks()
    });
    expect(div.querySelectorAll(".ggbi-data-label").length).toBeGreaterThanOrEqual(3);
    expect(div.querySelector(".ggbi-annotation-text")?.textContent).toBe("Tipping Point");
  });

  it("3. energy_sankey_balance reports useful efficiency excluding Heat Loss", () => {
    const div = document.createElement("div");
    renderChart({
      container: div,
      viewport: { width: 1200, height: 700 },
      rows: [
        row(0, { x: "Grid", y: 100, color: "Plant" }),
        row(1, { x: "Plant", y: 70, color: "Customers" }),
        row(2, { x: "Plant", y: 30, color: "Heat Loss" })
      ],
      spec: { ...DEFAULT_GG_SPEC, preset: "energy_sankey_balance" },
      columnLabels: {},
      callbacks: makeCallbacks()
    });
    expect(div.textContent).toContain("Eff: 70%");
  });

  it("4. load_duration_carpet clarifies Base95 label and right-aligns Peak P05", () => {
    const rows: GGDataRow<string>[] = [];
    let i = 0;
    for (let d = 1; d <= 2; d++) {
      for (let h = 0; h < 12; h++) {
        rows.push(row(i++, { x: `D${d}`, y: 200 + h * 30 + d * 10, y2: h }));
      }
    }
    const carpet = document.createElement("div");
    renderChart({
      container: carpet,
      viewport: { width: 1000, height: 600 },
      rows,
      spec: { ...DEFAULT_GG_SPEC, preset: "load_duration_carpet", esgOpsV8: { ...DEFAULT_GG_ESG_OPS_V8_CONFIG, loadMode: "carpet" } },
      columnLabels: {},
      callbacks: makeCallbacks()
    });
    expect(carpet.textContent).toContain("Base95:");

    const ldc = document.createElement("div");
    renderChart({
      container: ldc,
      viewport: { width: 1000, height: 600 },
      rows,
      spec: { ...DEFAULT_GG_SPEC, preset: "load_duration_carpet", esgOpsV8: { ...DEFAULT_GG_ESG_OPS_V8_CONFIG, loadMode: "duration" } },
      columnLabels: {},
      callbacks: makeCallbacks()
    });
    expect(ldc.querySelector(".ggbi-ldc-p05-label")?.getAttribute("text-anchor")).toBe("end");
  });

  it("5. hr_nine_box displays a compact legend for color groups", () => {
    const div = document.createElement("div");
    renderChart({
      container: div,
      viewport: { width: 900, height: 600 },
      rows: [
        row(0, { x: 3, y: 3, color: "Engineering", y2Label: "E1" }),
        row(1, { x: 2, y: 2, color: "Sales", y2Label: "E2" }),
        row(2, { x: 1, y: 2, color: "Finance", y2Label: "E3" })
      ],
      spec: { ...DEFAULT_GG_SPEC, preset: "hr_nine_box" },
      columnLabels: {},
      callbacks: makeCallbacks()
    });
    const legend = div.querySelector(".ggbi-ninebox-legend");
    expect(legend).not.toBeNull();
    expect(legend?.textContent).toContain("Engineering");
    expect(legend?.textContent).toContain("Sales");
  });

  it("6. edish_hys_law falls back to y2Label for subject IDs when Repel Label is empty", () => {
    const div = document.createElement("div");
    const res = renderChart({
      container: div,
      viewport: { width: 900, height: 600 },
      rows: [
        row(0, { x: 1.1, y: 0.7, color: "Placebo", y2Label: "SUBJ-001" }),
        row(1, { x: 5.5, y: 3.4, color: "Drug", y2Label: "SUBJ-042" })
      ],
      spec: { ...DEFAULT_GG_SPEC, preset: "edish_hys_law" },
      columnLabels: {},
      callbacks: makeCallbacks()
    });
    expect(res.markCount).toBe(2);
    expect(div.querySelector(".ggbi-edish-labels")?.textContent).toContain("SUBJ-042");
  });

  it("7. splom_pairs falls back to y2Label for observation IDs (1-click Power BI checkbox binding)", () => {
    const div = document.createElement("div");
    const rows = [
      row(0, { x: "Sepal.Length", y: 5.1, y2Label: "F1", color: "setosa" }),
      row(1, { x: "Sepal.Width", y: 3.5, y2Label: "F1", color: "setosa" }),
      row(2, { x: "Sepal.Length", y: 4.9, y2Label: "F2", color: "setosa" }),
      row(3, { x: "Sepal.Width", y: 3.0, y2Label: "F2", color: "setosa" }),
      row(4, { x: "Sepal.Length", y: 6.4, y2Label: "F3", color: "versicolor" }),
      row(5, { x: "Sepal.Width", y: 3.2, y2Label: "F3", color: "versicolor" }),
      row(6, { x: "Sepal.Length", y: 6.9, y2Label: "F4", color: "versicolor" }),
      row(7, { x: "Sepal.Width", y: 3.1, y2Label: "F4", color: "versicolor" })
    ];
    const res = renderChart({
      container: div,
      viewport: { width: 900, height: 600 },
      rows,
      spec: { ...DEFAULT_GG_SPEC, preset: "splom_pairs" },
      columnLabels: {},
      callbacks: makeCallbacks()
    });
    expect(res.markCount).toBeGreaterThan(4);
    expect(div.querySelectorAll(".ggbi-splom-cell").length).toBe(4);
  });

  it("8. bode_nyquist_freq renders full controller legend names without aggressive truncation", () => {
    const div = document.createElement("div");
    renderChart({
      container: div,
      viewport: { width: 1200, height: 700 },
      rows: [
        row(0, { x: 0.1, y: 12, y2: -10, color: "Loop K=4 (Stable)" }),
        row(1, { x: 1.0, y: 0, y2: -135, color: "Loop K=4 (Stable)" }),
        row(2, { x: 10.0, y: -30, y2: -210, color: "Loop K=4 (Stable)" }),
        row(3, { x: 0.1, y: 16, y2: -10, color: "Loop K=6.5 (Tight)" }),
        row(4, { x: 1.0, y: 4, y2: -135, color: "Loop K=6.5 (Tight)" }),
        row(5, { x: 10.0, y: -26, y2: -210, color: "Loop K=6.5 (Tight)" })
      ],
      spec: { ...DEFAULT_GG_SPEC, preset: "bode_nyquist_freq" },
      columnLabels: {},
      callbacks: makeCallbacks()
    });
    expect(div.textContent).toContain("Loop K=4 (Stable)");
    expect(div.textContent).toContain("Loop K=6.5 (Tight)");
  });
});
