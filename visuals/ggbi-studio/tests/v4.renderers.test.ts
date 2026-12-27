// @vitest-environment jsdom
import {
  DEFAULT_GG_CLINICAL_V4_CONFIG,
  DEFAULT_GG_QUALITY_V4_CONFIG,
  DEFAULT_GG_SPEC,
  type GGDataRow,
  type GGSpec,
  type HighContrastPalette
} from "@ggbi/core";
import { describe, expect, it, vi } from "vitest";
import { renderChart, type RenderChartCallbacks } from "../src/renderers/index";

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

const HC_PALETTE: HighContrastPalette = {
  isHighContrast: true,
  background: "#000000",
  foreground: "#FFFFFF",
  hyperlink: "#FFFF00",
  good: "#00FF00",
  bad: "#FF00FF"
};

function makeCompetingRisksRows(): GGDataRow<string>[] {
  const times = [2, 4, 5, 6, 8, 9, 11, 13, 15, 18, 20, 22, 24, 26, 28, 30, 32, 35, 38, 40];
  const statuses = [1, 2, 0, 1, 2, 1, 0, 2, 1, 0, 2, 1, 2, 0, 1, 0, 2, 1, 0, 2];
  return times.map((t, i) => ({
    rowIndex: i,
    x: t,
    y: statuses[i],
    color: i % 2 === 0 ? "Control" : "Treatment",
    tooltipExtras: [],
    selectionId: `cr-${i}`
  }));
}

function makeCalibrationRows(): GGDataRow<string>[] {
  const out: GGDataRow<string>[] = [];
  for (let i = 0; i < 40; i++) {
    const p = 0.05 + (i / 39) * 0.9;
    const y = (i % 5 === 0 ? p > 0.7 : p > 0.45) ? 1 : 0;
    out.push({
      rowIndex: i,
      x: Number(p.toFixed(3)),
      y,
      tooltipExtras: [],
      selectionId: `cal-${i}`
    });
  }
  return out;
}

function makeDoseResponseRows(): GGDataRow<string>[] {
  const concs = [0.001, 0.01, 0.05, 0.1, 0.5, 1, 5, 10, 50, 100];
  const rows: GGDataRow<string>[] = [];
  let idx = 0;
  for (const grp of ["Drug A", "Drug B"]) {
    const ic50 = grp === "Drug A" ? 1.0 : 8.0;
    for (const c of concs) {
      const resp = 5 + (95 - 5) / (1 + Math.pow(c / ic50, 1.2)) + Math.sin(idx) * 1.2;
      rows.push({
        rowIndex: idx,
        x: c,
        y: Number(resp.toFixed(2)),
        color: grp,
        tooltipExtras: [],
        selectionId: `dr-${idx}`
      });
      idx++;
    }
  }
  return rows;
}

function makeCapabilityRows(): GGDataRow<string>[] {
  const vals = [
    9.92, 10.04, 9.98, 10.12, 9.89, 10.01, 9.95, 10.07, 10.03, 9.91,
    10.14, 9.97, 10.02, 10.09, 9.88, 10.05, 9.96, 10.11, 10.0, 9.94,
    10.22, 10.18, 9.82, 10.06, 9.99
  ];
  return vals.map((v, i) => ({
    rowIndex: i,
    x: i + 1,
    y: v,
    tooltipExtras: [],
    selectionId: `cap-${i}`
  }));
}

function makeMspcWideRows(): GGDataRow<string>[] {
  const rows: GGDataRow<string>[] = [];
  for (let i = 0; i < 20; i++) {
    const spike = i === 18 ? 6.5 : 0;
    rows.push({
      rowIndex: i,
      label: `B${i + 1}`,
      x: 10 + Math.sin(i * 1.1) * 0.8 + spike,
      y: 20 + Math.cos(i * 0.9) * 0.7 + Math.sin(i * 1.1) * 0.5 + spike * 0.6,
      y2: 50 + Math.sin(i * 1.7) * 1.2 - spike * 0.5,
      tooltipExtras: [],
      selectionId: `mspc-${i}`
    });
  }
  return rows;
}

function makeMspcLongRows(): GGDataRow<string>[] {
  const rows: GGDataRow<string>[] = [];
  let idx = 0;
  for (let i = 0; i < 16; i++) {
    const spike = i === 14 ? 5 : 0;
    const obsId = `O${i + 1}`;
    const pairs: Array<[string, number]> = [
      ["Temp", 100 + Math.sin(i * 0.7) * 1.5 + spike],
      ["Press", 25 + Math.cos(i * 0.8) * 1.1 + spike * 0.8]
    ];
    for (const [varName, val] of pairs) {
      rows.push({
        rowIndex: idx,
        label: obsId,
        x: varName,
        y: val,
        tooltipExtras: [],
        selectionId: `mspcl-${idx}`
      });
      idx++;
    }
  }
  return rows;
}

function makeGageRrRows(): GGDataRow<string>[] {
  const parts = ["P1", "P2", "P3", "P4", "P5"];
  const ops = ["OpA", "OpB", "OpC"];
  const rows: GGDataRow<string>[] = [];
  let idx = 0;
  parts.forEach((part, pi) => {
    ops.forEach((op, oi) => {
      for (let rep = 0; rep < 2; rep++) {
        const val = 10 + pi * 1.4 + oi * 0.08 + (rep === 0 ? -0.05 : 0.05) + Math.sin(idx) * 0.04;
        rows.push({
          rowIndex: idx,
          label: part,
          color: op,
          y: Number(val.toFixed(4)),
          tooltipExtras: [],
          selectionId: `grr-${idx}`
        });
        idx++;
      }
    });
  });
  return rows;
}

interface PresetCase {
  name: string;
  spec: GGSpec;
  rows: GGDataRow<string>[];
  columnLabels: Record<string, string>;
  expectedSelector: string;
}

const CASES: PresetCase[] = [
  {
    name: "competing_risks_rmst (CIF)",
    spec: {
      ...DEFAULT_GG_SPEC,
      preset: "competing_risks_rmst",
      clinicalV4: { ...DEFAULT_GG_CLINICAL_V4_CONFIG, competingRiskMode: "cif" }
    },
    rows: makeCompetingRisksRows(),
    columnLabels: { x: "Months", y: "Status" },
    expectedSelector: ".ggbi-cif-cause"
  },
  {
    name: "competing_risks_rmst (RMST)",
    spec: {
      ...DEFAULT_GG_SPEC,
      preset: "competing_risks_rmst",
      clinicalV4: { ...DEFAULT_GG_CLINICAL_V4_CONFIG, competingRiskMode: "rmst", rmstTau: 30 }
    },
    rows: makeCompetingRisksRows(),
    columnLabels: { x: "Months", y: "Status", color: "Arm" },
    expectedSelector: ".ggbi-rmst-card"
  },
  {
    name: "calibration_dca (both)",
    spec: {
      ...DEFAULT_GG_SPEC,
      preset: "calibration_dca",
      clinicalV4: { ...DEFAULT_GG_CLINICAL_V4_CONFIG, calibrationDcaMode: "both", calibrationBins: 5 }
    },
    rows: makeCalibrationRows(),
    columnLabels: { x: "Pred Prob", y: "Outcome" },
    expectedSelector: ".ggbi-dca-model"
  },
  {
    name: "dose_response_4pl (4PL)",
    spec: {
      ...DEFAULT_GG_SPEC,
      preset: "dose_response_4pl",
      clinicalV4: { ...DEFAULT_GG_CLINICAL_V4_CONFIG, doseResponseModel: "4pl" }
    },
    rows: makeDoseResponseRows(),
    columnLabels: { x: "Conc (uM)", y: "Response (%)", color: "Compound" },
    expectedSelector: ".ggbi-dose-curve"
  },
  {
    name: "dose_response_4pl (5PL)",
    spec: {
      ...DEFAULT_GG_SPEC,
      preset: "dose_response_4pl",
      clinicalV4: { ...DEFAULT_GG_CLINICAL_V4_CONFIG, doseResponseModel: "5pl" }
    },
    rows: makeDoseResponseRows(),
    columnLabels: { x: "Conc (uM)", y: "Response (%)", color: "Compound" },
    expectedSelector: ".ggbi-dose-curve"
  },
  {
    name: "process_capability (normal)",
    spec: {
      ...DEFAULT_GG_SPEC,
      preset: "process_capability",
      qualityV4: {
        ...DEFAULT_GG_QUALITY_V4_CONFIG,
        capabilityMode: "normal",
        specLsl: 9.6,
        specUsl: 10.4,
        specTarget: 10.0
      }
    },
    rows: makeCapabilityRows(),
    columnLabels: { y: "Diameter (mm)" },
    expectedSelector: ".ggbi-cap-scorecard"
  },
  {
    name: "process_capability (non_normal, auto limits)",
    spec: {
      ...DEFAULT_GG_SPEC,
      preset: "process_capability",
      qualityV4: {
        ...DEFAULT_GG_QUALITY_V4_CONFIG,
        capabilityMode: "non_normal",
        specLsl: null,
        specUsl: null
      }
    },
    rows: makeCapabilityRows(),
    columnLabels: { y: "Cycle Time" },
    expectedSelector: ".ggbi-cap-scorecard"
  },
  {
    name: "multivariate_spc (Hotelling T2 wide)",
    spec: {
      ...DEFAULT_GG_SPEC,
      preset: "multivariate_spc",
      qualityV4: { ...DEFAULT_GG_QUALITY_V4_CONFIG, mspcMode: "hotelling_t2", mspcPhase1Count: 14 }
    },
    rows: makeMspcWideRows(),
    columnLabels: { x: "Temp", y: "Press", y2: "Flow" },
    expectedSelector: ".ggbi-mspc-ellipse"
  },
  {
    name: "multivariate_spc (MEWMA long tidy)",
    spec: {
      ...DEFAULT_GG_SPEC,
      preset: "multivariate_spc",
      qualityV4: { ...DEFAULT_GG_QUALITY_V4_CONFIG, mspcMode: "mewma", mspcPhase1Count: 12 }
    },
    rows: makeMspcLongRows(),
    columnLabels: { label: "Obs", x: "Variable", y: "Value" },
    expectedSelector: ".ggbi-mspc-line"
  },
  {
    name: "gage_rr_anova (MSA 6-pack)",
    spec: {
      ...DEFAULT_GG_SPEC,
      preset: "gage_rr_anova",
      qualityV4: { ...DEFAULT_GG_QUALITY_V4_CONFIG, gageRrTolerance: 8.0 }
    },
    rows: makeGageRrRows(),
    columnLabels: { label: "Part", color: "Operator", y: "Measurement" },
    expectedSelector: ".ggbi-grr-verdict-badge"
  }
];

describe("v4 Preset Renderers (Presets 21-26)", () => {
  for (const tc of CASES) {
    it(`renders ${tc.name} at 800x500 and 300x200 with zero throws`, () => {
      for (const vp of [
        { width: 800, height: 500 },
        { width: 300, height: 200 }
      ]) {
        const container = document.createElement("div");
        const res = renderChart({
          container,
          viewport: vp,
          rows: tc.rows,
          spec: tc.spec,
          columnLabels: tc.columnLabels,
          callbacks: makeCallbacks()
        });

        expect(res.preset).toBe(tc.spec.preset);
        expect(res.panelCount).toBe(1);
        expect(res.markCount).toBeGreaterThan(0);
        expect(container.querySelector("svg")).not.toBeNull();
        expect(container.querySelector(tc.expectedSelector)).not.toBeNull();
      }
    });

    it(`renders ${tc.name} cleanly in High Contrast mode`, () => {
      const container = document.createElement("div");
      const res = renderChart({
        container,
        viewport: { width: 800, height: 500 },
        rows: tc.rows,
        spec: tc.spec,
        columnLabels: tc.columnLabels,
        highContrast: HC_PALETTE,
        callbacks: makeCallbacks()
      });

      expect(res.markCount).toBeGreaterThan(0);
      expect(container.querySelector(tc.expectedSelector)).not.toBeNull();
      const bg = container.querySelector(".ggbi-chart-bg");
      expect(bg?.getAttribute("fill")).toBe("#000000");
    });
  }

  const PRESETS: GGSpec["preset"][] = [
    "competing_risks_rmst",
    "calibration_dca",
    "dose_response_4pl",
    "process_capability",
    "multivariate_spc",
    "gage_rr_anova"
  ];

  for (const preset of PRESETS) {
    it(`handles empty rows gracefully for ${preset}`, () => {
      const container = document.createElement("div");
      const res = renderChart({
        container,
        viewport: { width: 480, height: 320 },
        rows: [],
        spec: { ...DEFAULT_GG_SPEC, preset },
        columnLabels: {},
        callbacks: makeCallbacks()
      });

      expect(res.markCount).toBe(0);
      expect(container.querySelector(".ggbi-empty-state")).not.toBeNull();
    });
  }

  it("suppresses auto-faceting when facetRow/facetCol are bound on v4 presets", () => {
    const rows = makeGageRrRows().map((r) => ({ ...r, facetRow: "SiteA", facetCol: "Line1" }));
    const container = document.createElement("div");
    const res = renderChart({
      container,
      viewport: { width: 800, height: 500 },
      rows,
      spec: { ...DEFAULT_GG_SPEC, preset: "gage_rr_anova" },
      columnLabels: { label: "Part", color: "Operator", y: "Measurement" },
      callbacks: makeCallbacks()
    });
    expect(res.panelCount).toBe(1);
    expect(res.markCount).toBeGreaterThan(0);
  });

  it("falls back to y2 status in competing_risks_rmst when y is empty", () => {
    const rows: GGDataRow<string>[] = makeCompetingRisksRows().map((r) => ({
      ...r,
      y: null,
      y2: typeof r.y === "number" ? r.y : 0
    }));
    const container = document.createElement("div");
    const res = renderChart({
      container,
      viewport: { width: 640, height: 420 },
      rows,
      spec: { ...DEFAULT_GG_SPEC, preset: "competing_risks_rmst" },
      columnLabels: { x: "Time", y2: "Status" },
      callbacks: makeCallbacks()
    });
    expect(res.markCount).toBeGreaterThan(0);
    expect(container.querySelector(".ggbi-cif-cause")).not.toBeNull();
    expect(container.querySelector(".ggbi-cif-warning-badge")).not.toBeNull();
  });

  it("shows MYT Σ check and warning badge for multivariate_spc signal and process_capability stratification", () => {
    const mspcContainer = document.createElement("div");
    renderChart({
      container: mspcContainer,
      viewport: { width: 800, height: 500 },
      rows: makeMspcWideRows(),
      spec: {
        ...DEFAULT_GG_SPEC,
        preset: "multivariate_spc",
        qualityV4: { ...DEFAULT_GG_QUALITY_V4_CONFIG, mspcMode: "hotelling_t2", mspcPhase1Count: 14 }
      },
      columnLabels: { x: "Temp", y: "Press", y2: "Flow" },
      callbacks: makeCallbacks()
    });
    expect(mspcContainer.textContent).toContain("Σ=");
    expect(mspcContainer.querySelector(".ggbi-mspc-myt-bar")).not.toBeNull();

    // Stratified dataset with large between-batch shift so Ppk < 0.85 * Cpk
    const stratifiedVals = [
      ...Array.from({ length: 12 }, (_, i) => 9.0 + (i % 2) * 0.02),
      ...Array.from({ length: 12 }, (_, i) => 11.0 + (i % 2) * 0.02)
    ];
    const capContainer = document.createElement("div");
    renderChart({
      container: capContainer,
      viewport: { width: 800, height: 500 },
      rows: stratifiedVals.map((v, i) => ({
        rowIndex: i,
        x: i + 1,
        y: v,
        tooltipExtras: [],
        selectionId: `s-${i}`
      })),
      spec: {
        ...DEFAULT_GG_SPEC,
        preset: "process_capability",
        qualityV4: { ...DEFAULT_GG_QUALITY_V4_CONFIG, specLsl: 8, specUsl: 12 }
      },
      columnLabels: { y: "Val" },
      callbacks: makeCallbacks()
    });
    expect(capContainer.querySelector(".ggbi-cap-warning-badge")).not.toBeNull();
  });
});
