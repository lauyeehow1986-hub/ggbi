// @vitest-environment jsdom
import { DEFAULT_GG_SPEC, type GGDataRow } from "@ggbi/core";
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

describe("v7.0.1.0 live Power BI Desktop polish regressions", () => {
  it("likert_diverging keeps full 'Strongly Disagree' legend label untruncated", () => {
    const div = document.createElement("div");
    renderChart({
      container: div,
      viewport: { width: 1600, height: 800 },
      rows: [
        row(0, { x: "Statistical Parity vs CRAN", color: "Strongly Disagree", y: 10 }),
        row(1, { x: "Statistical Parity vs CRAN", color: "Strongly Agree", y: 40 })
      ],
      spec: { ...DEFAULT_GG_SPEC, preset: "likert_diverging" },
      columnLabels: { x: "Item", color: "Response", y: "Count" },
      callbacks: makeCallbacks()
    });
    expect(div.textContent).toContain("Strongly Disagree");
    expect(div.textContent).toContain("Statistical Parity vs CRAN");
  });

  it("bivariate_hex_map scales up 3x3 legend cells on wide viewports", () => {
    const div = document.createElement("div");
    renderChart({
      container: div,
      viewport: { width: 1600, height: 900 },
      rows: [
        row(0, { x: "CA", y: 90, y2: 50 }),
        row(1, { x: "TX", y: 70, y2: 30 }),
        row(2, { x: "NY", y: 80, y2: 40 })
      ],
      spec: { ...DEFAULT_GG_SPEC, preset: "bivariate_hex_map" },
      columnLabels: { x: "state", y: "median_income_k", y2: "renewable_pct" },
      callbacks: makeCallbacks()
    });
    const rect = div.querySelector("g.ggbi-biv-legend rect");
    expect(rect).not.toBeNull();
    expect(Number(rect!.getAttribute("width"))).toBeGreaterThanOrEqual(30);
  });

  it("regression_diagnostics separates top X-axis title from bottom sub-panel heading", () => {
    const div = document.createElement("div");
    renderChart({
      container: div,
      viewport: { width: 1600, height: 900 },
      rows: [
        row(0, { x: 1.5, y: 30, label: "Car1" }),
        row(1, { x: 2.2, y: 25, label: "Car2" }),
        row(2, { x: 3.1, y: 20, label: "Car3" }),
        row(3, { x: 4.0, y: 15, label: "Car4" }),
        row(4, { x: 5.2, y: 11, label: "Car5" })
      ],
      spec: { ...DEFAULT_GG_SPEC, preset: "regression_diagnostics" },
      columnLabels: { x: "wt", y: "mpg", label: "car" },
      callbacks: makeCallbacks()
    });
    const titles = Array.from(div.querySelectorAll("text.ggbi-lmdiag-title")).map((el) =>
      Number(el.getAttribute("y"))
    );
    expect(titles).toHaveLength(4);
    expect(titles[2] - titles[0]).toBeGreaterThan(400);
    expect(div.querySelectorAll(".ggbi-repel-text").length).toBeGreaterThan(0);
  });

  it("parallel_coords adds halo stroke behind vertical axis min/max labels", () => {
    const div = document.createElement("div");
    renderChart({
      container: div,
      viewport: { width: 1200, height: 700 },
      rows: [
        row(0, { x: "A", y: 10, label: "P1", color: "G1" }),
        row(1, { x: "B", y: 20, label: "P1", color: "G1" }),
        row(2, { x: "A", y: 15, label: "P2", color: "G2" }),
        row(3, { x: "B", y: 25, label: "P2", color: "G2" })
      ],
      spec: { ...DEFAULT_GG_SPEC, preset: "parallel_coords" },
      columnLabels: { x: "Dim", y: "Val", label: "ID", color: "Grp" },
      callbacks: makeCallbacks()
    });
    const haloTexts = Array.from(div.querySelectorAll("text")).filter(
      (el) => el.getAttribute("paint-order") === "stroke"
    );
    expect(haloTexts.length).toBeGreaterThanOrEqual(4);
  });
});
