// @vitest-environment jsdom
import {
  DEFAULT_GG_SPEC,
  DEFAULT_GG_SURVEY_ECON_V7_CONFIG,
  type GGDataRow,
  type GGPreset,
  type GGSpec
} from "@ggbi/core";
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

const SAMPLES: ReadonlyArray<{ preset: GGPreset; rows: GGDataRow<string>[] }> = [
  {
    preset: "likert_diverging",
    rows: [
      row(0, { x: "Clarity", color: "Strongly Disagree", y: 5 }),
      row(1, { x: "Clarity", color: "Neutral", y: 15 }),
      row(2, { x: "Clarity", color: "Strongly Agree", y: 40 }),
      row(3, { x: "Speed", color: "Disagree", y: 20 }),
      row(4, { x: "Speed", color: "Agree", y: 30 })
    ]
  },
  {
    preset: "bump_rank_chart",
    rows: [
      row(0, { x: "2023", y: 10, color: "Alpha" }),
      row(1, { x: "2023", y: 20, color: "Beta" }),
      row(2, { x: "2024", y: 25, color: "Alpha" }),
      row(3, { x: "2024", y: 15, color: "Beta" })
    ]
  },
  {
    preset: "event_study_did",
    rows: [
      row(0, { x: -3, y: 0.01, y2: 0.08 }),
      row(1, { x: -2, y: -0.02, y2: 0.08 }),
      row(2, { x: -1, y: 0.0, y2: 0.0 }),
      row(3, { x: 0, y: 0.45, y2: 0.1 }),
      row(4, { x: 1, y: 0.72, y2: 0.11 })
    ]
  },
  {
    preset: "coef_multi_model",
    rows: [
      row(0, { x: "Income", y: 0.42, y2: 0.1, color: "OLS" }),
      row(1, { x: "Income", y: 0.35, y2: 0.12, color: "IV" }),
      row(2, { x: "Age", y: -0.1, y2: 0.08, color: "OLS" })
    ]
  },
  {
    preset: "mmm_saturation_curve",
    rows: [
      row(0, { x: 10, y: 80, color: "Search" }),
      row(1, { x: 30, y: 180, color: "Search" }),
      row(2, { x: 60, y: 260, color: "Search" }),
      row(3, { x: 100, y: 310, color: "Search" })
    ]
  },
  {
    preset: "parallel_coords",
    rows: [
      row(0, { x: "BillLen", y: 40, label: "P1", color: "Adelie" }),
      row(1, { x: "Mass", y: 3600, label: "P1", color: "Adelie" }),
      row(2, { x: "BillLen", y: 50, label: "P2", color: "Gentoo" }),
      row(3, { x: "Mass", y: 5200, label: "P2", color: "Gentoo" })
    ]
  },
  {
    preset: "method_comparison_pb",
    rows: [
      row(0, { x: 10, y: 11 }),
      row(1, { x: 20, y: 22 }),
      row(2, { x: 30, y: 31 }),
      row(3, { x: 40, y: 44 }),
      row(4, { x: 50, y: 53 })
    ]
  },
  {
    preset: "bivariate_hex_map",
    rows: [
      row(0, { x: "CA", y: 90, y2: 40 }),
      row(1, { x: "TX", y: 70, y2: 20 }),
      row(2, { x: "NY", y: 85, y2: 35 }),
      row(3, { x: "WA", y: 88, y2: 75 })
    ]
  },
  {
    preset: "taylor_diagram",
    rows: [
      row(0, { x: 0.92, y: 1.05, y2: 1.0, color: "CESM2" }),
      row(1, { x: 0.78, y: 0.85, y2: 1.0, color: "GFDL" })
    ]
  },
  {
    preset: "regression_diagnostics",
    rows: [
      row(0, { x: 1.5, y: 30, label: "Car1" }),
      row(1, { x: 2.2, y: 25, label: "Car2" }),
      row(2, { x: 3.1, y: 20, label: "Car3" }),
      row(3, { x: 4.0, y: 15, label: "Car4" }),
      row(4, { x: 5.2, y: 11, label: "Car5" })
    ]
  }
];

describe("v7.0 Studio renderers (Presets 61-70)", () => {
  for (const sample of SAMPLES) {
    it(`renders ${sample.preset} cleanly at 300x200, 800x500, 1600x900, High Contrast, and empty`, () => {
      for (const vp of [
        { width: 300, height: 200 },
        { width: 800, height: 500 },
        { width: 1600, height: 900 }
      ]) {
        const container = document.createElement("div");
        const spec: GGSpec = {
          ...DEFAULT_GG_SPEC,
          preset: sample.preset,
          surveyEconV7: { ...DEFAULT_GG_SURVEY_ECON_V7_CONFIG }
        };
        const res = renderChart({
          container,
          viewport: vp,
          rows: sample.rows,
          spec,
          columnLabels: { x: "X", y: "Y", y2: "Y2", color: "Group", label: "Label" },
          callbacks: makeCallbacks()
        });
        expect(res.preset).toBe(sample.preset);
        expect(res.markCount).toBeGreaterThan(0);
        expect(container.querySelector("svg")).not.toBeNull();
      }

      // High Contrast mode
      const hcDiv = document.createElement("div");
      const hcRes = renderChart({
        container: hcDiv,
        viewport: { width: 800, height: 500 },
        rows: sample.rows,
        spec: { ...DEFAULT_GG_SPEC, preset: sample.preset },
        columnLabels: { x: "X", y: "Y", y2: "Y2", color: "Group", label: "Label" },
        highContrast: {
          isHighContrast: true,
          background: "#000000",
          foreground: "#ffffff",
          hyperlink: "#ffff00"
        },
        callbacks: makeCallbacks()
      });
      expect(hcRes.markCount).toBeGreaterThan(0);

      // Empty rows graceful handling
      const emptyDiv = document.createElement("div");
      const emptyRes = renderChart({
        container: emptyDiv,
        viewport: { width: 800, height: 500 },
        rows: [],
        spec: { ...DEFAULT_GG_SPEC, preset: sample.preset },
        columnLabels: {},
        callbacks: makeCallbacks()
      });
      expect(emptyRes.markCount).toBe(0);
    });
  }

  it("supports secondary modes (Deming regression, blue_orange bivariate palette)", () => {
    const dmDiv = document.createElement("div");
    renderChart({
      container: dmDiv,
      viewport: { width: 800, height: 500 },
      rows: [
        row(0, { x: 10, y: 12 }),
        row(1, { x: 20, y: 21 }),
        row(2, { x: 30, y: 33 }),
        row(3, { x: 40, y: 41 })
      ],
      spec: {
        ...DEFAULT_GG_SPEC,
        preset: "method_comparison_pb",
        surveyEconV7: { ...DEFAULT_GG_SURVEY_ECON_V7_CONFIG, pbMethod: "deming", demingLambda: 1.5 }
      },
      columnLabels: { x: "Ref", y: "Test" },
      callbacks: makeCallbacks()
    });
    expect(dmDiv.textContent).toContain("Deming");

    const bivDiv = document.createElement("div");
    renderChart({
      container: bivDiv,
      viewport: { width: 800, height: 500 },
      rows: [
        row(0, { x: "CA", y: 90, y2: 40 }),
        row(1, { x: "TX", y: 60, y2: 20 }),
        row(2, { x: "NY", y: 80, y2: 35 })
      ],
      spec: {
        ...DEFAULT_GG_SPEC,
        preset: "bivariate_hex_map",
        surveyEconV7: { ...DEFAULT_GG_SURVEY_ECON_V7_CONFIG, bivariatePalette: "blue_orange" }
      },
      columnLabels: { x: "State", y: "Income", y2: "Renewable" },
      callbacks: makeCallbacks()
    });
    expect(bivDiv.querySelectorAll("polygon.ggbi-biv-hex.is-data").length).toBe(3);
  });
});
