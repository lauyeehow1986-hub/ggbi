// @vitest-environment jsdom
import {
  DEFAULT_GG_CLINICAL_CONFIG,
  DEFAULT_GG_SPEC,
  type GGDataRow,
  type GGPaletteName,
  type GGSpec,
  type HighContrastPalette
} from "@ggbi/core";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { renderChart, type RenderChartCallbacks } from "../src/renderers/index";

const CLINICAL_PRESETS = [
  "significance_brackets",
  "oncology_waterfall_swimmer",
  "roc_delong",
  "upset_plot"
] as const;

const GGSCI_PALETTES: readonly GGPaletteName[] = ["npg", "lancet", "nejm", "jama", "jco"];

const VIEWPORTS = [
  { width: 300, height: 200 },
  { width: 800, height: 500 },
  { width: 1600, height: 900 }
] as const;

const HIGH_CONTRAST: HighContrastPalette = {
  isHighContrast: true,
  background: "#000000",
  foreground: "#ffffff",
  foregroundNeutralSecondary: "#dddddd",
  foregroundNeutralLight: "#666666",
  hyperlink: "#00ffff",
  good: "#00ff00",
  bad: "#ff3333",
  selection: "#ffff00"
};

function makeCallbacks() {
  return {
    onSelect: vi.fn(),
    onSelectMany: vi.fn(),
    onClearSelection: vi.fn(),
    onContextMenu: vi.fn(),
    onTooltipShow: vi.fn(),
    onTooltipMove: vi.fn(),
    onTooltipHide: vi.fn(),
    isSelected: vi.fn(() => false),
    hasActiveSelection: vi.fn(() => false)
  } satisfies RenderChartCallbacks<string>;
}

function makeSpec(
  preset: GGSpec["preset"],
  overrides: Partial<GGSpec> = {}
): GGSpec {
  return {
    ...DEFAULT_GG_SPEC,
    ...overrides,
    preset,
    repel: { ...DEFAULT_GG_SPEC.repel, ...(overrides.repel ?? {}) },
    facet: { ...(DEFAULT_GG_SPEC.facet ?? { mode: "none", scales: "fixed" }), ...(overrides.facet ?? {}) },
    clinical: { ...DEFAULT_GG_CLINICAL_CONFIG, ...(overrides.clinical ?? {}) }
  };
}

function assertNoNaNAttrs(svg: SVGSVGElement): void {
  const all = svg.querySelectorAll("*");
  for (let i = 0; i < all.length; i++) {
    const el = all[i];
    for (let j = 0; j < el.attributes.length; j++) {
      const attr = el.attributes[j];
      if (attr.value.includes("NaN") || attr.value.includes("Infinity")) {
        throw new Error(`Invalid SVG attr ${el.tagName}[${attr.name}]="${attr.value}"`);
      }
    }
  }
}

function makeSignificanceRows(faceted = false): GGDataRow<string>[] {
  const rows: GGDataRow<string>[] = [];
  const groups = [
    { name: "Control", base: 10 },
    { name: "Dose Low", base: 18 },
    { name: "Dose High", base: 30 }
  ];
  const facets = faceted ? ["Cohort A", "Cohort B"] : [null];
  let idx = 0;
  for (const fc of facets) {
    const shift = fc === "Cohort B" ? 12 : 0;
    for (const g of groups) {
      for (let k = 0; k < 8; k++) {
        rows.push({
          rowIndex: idx,
          x: g.name,
          y: g.base + shift + (k - 3.5) * 1.1,
          color: g.name,
          facetCol: fc,
          tooltipExtras: [],
          selectionId: `sig-${idx}`
        });
        idx++;
      }
    }
  }
  return rows;
}

function makeOncologyRows(): GGDataRow<string>[] {
  const data = [
    { id: "P01", pct: -85, resp: "CR", dur: 24, ev: "ongoing" },
    { id: "P02", pct: -52, resp: "PR", dur: 18, ev: "pr" },
    { id: "P03", pct: -36, resp: "PR", dur: 14, ev: "death" },
    { id: "P04", pct: -10, resp: "SD", dur: 11, ev: "ongoing" },
    { id: "P05", pct: 12, resp: "SD", dur: 8, ev: "pd" },
    { id: "P06", pct: 42, resp: "PD", dur: 4, ev: "death" }
  ];
  return data.map((d, i) => ({
    rowIndex: i,
    x: d.id,
    y: d.pct,
    y2: d.dur,
    color: d.resp,
    tooltipExtras: [{ displayName: "Event", value: d.ev }],
    selectionId: `onco-${d.id}`
  }));
}

function makeRocRows(): GGDataRow<string>[] {
  const rows: GGDataRow<string>[] = [];
  const labels = [0, 0, 0, 0, 0, 0, 1, 1, 1, 1, 1, 1];
  const scoresA = [0.05, 0.12, 0.18, 0.25, 0.42, 0.35, 0.58, 0.72, 0.81, 0.88, 0.92, 0.97];
  const scoresB = [0.22, 0.48, 0.31, 0.55, 0.62, 0.19, 0.41, 0.63, 0.52, 0.78, 0.69, 0.85];
  let idx = 0;
  for (let i = 0; i < labels.length; i++) {
    rows.push({
      rowIndex: idx,
      y: scoresA[i],
      y2: labels[i],
      color: "Model A",
      tooltipExtras: [],
      selectionId: `roc-a-${i}`
    });
    idx++;
  }
  for (let i = 0; i < labels.length; i++) {
    rows.push({
      rowIndex: idx,
      y: scoresB[i],
      y2: labels[i],
      color: "Model B",
      tooltipExtras: [],
      selectionId: `roc-b-${i}`
    });
    idx++;
  }
  return rows;
}

function makeUpSetRows(): GGDataRow<string>[] {
  const raw = [
    { id: "S1", sets: "Diabetes|HTN" },
    { id: "S2", sets: "Diabetes|HTN" },
    { id: "S3", sets: "Diabetes|HTN|CKD" },
    { id: "S4", sets: "HTN" },
    { id: "S5", sets: "Diabetes" },
    { id: "S6", sets: "CKD" }
  ];
  return raw.map((d, i) => ({
    rowIndex: i,
    x: d.sets,
    label: d.id,
    tooltipExtras: [],
    selectionId: `upset-${d.id}`
  }));
}

function rowsForPreset(preset: (typeof CLINICAL_PRESETS)[number]): GGDataRow<string>[] {
  switch (preset) {
    case "significance_brackets":
      return makeSignificanceRows(false);
    case "oncology_waterfall_swimmer":
      return makeOncologyRows();
    case "roc_delong":
      return makeRocRows();
    case "upset_plot":
      return makeUpSetRows();
  }
}

describe("Track 1 Clinical Renderers", () => {
  let consoleErrorSpy: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    consoleErrorSpy = vi.spyOn(console, "error").mockImplementation(() => undefined);
  });

  afterEach(() => {
    consoleErrorSpy.mockRestore();
  });

  it("renders all 4 clinical presets across 300x200, 800x500, and 1600x900 with zero NaN and zero console errors", () => {
    for (const preset of CLINICAL_PRESETS) {
      const rows = rowsForPreset(preset);
      for (const viewport of VIEWPORTS) {
        const container = document.createElement("div");
        const result = renderChart({
          container,
          viewport,
          rows,
          spec: makeSpec(preset, { palette: "npg" }),
          columnLabels: { x: "Category", y: "Value", y2: "Outcome", color: "Group" },
          callbacks: makeCallbacks()
        });

        const svg = container.querySelector("svg") as SVGSVGElement;
        expect(svg).not.toBeNull();
        expect(result.markCount).toBeGreaterThan(0);
        assertNoNaNAttrs(svg);
      }
    }
    expect(consoleErrorSpy).not.toHaveBeenCalled();
  });

  it("renders all 5 ggsci palettes cleanly across the clinical presets", () => {
    for (const palette of GGSCI_PALETTES) {
      for (const preset of CLINICAL_PRESETS) {
        const container = document.createElement("div");
        renderChart({
          container,
          viewport: { width: 800, height: 500 },
          rows: rowsForPreset(preset),
          spec: makeSpec(preset, { palette }),
          columnLabels: {},
          callbacks: makeCallbacks()
        });
        const svg = container.querySelector("svg") as SVGSVGElement;
        expect(svg).not.toBeNull();
        assertNoNaNAttrs(svg);
      }
    }
    expect(consoleErrorSpy).not.toHaveBeenCalled();
  });

  it("renders significance_brackets with stars, p-values, KW summary, and panel vs facet adjustment scopes", () => {
    const containerPanel = document.createElement("div");
    renderChart({
      container: containerPanel,
      viewport: { width: 800, height: 500 },
      rows: makeSignificanceRows(false),
      spec: makeSpec("significance_brackets", {
        clinical: {
          ...DEFAULT_GG_CLINICAL_CONFIG,
          comparisonTest: "wilcoxon",
          pAdjustMethod: "BH",
          pAdjustScope: "panel"
        }
      }),
      columnLabels: { x: "Arm", y: "Biomarker" },
      callbacks: makeCallbacks()
    });
    expect(containerPanel.querySelectorAll(".ggbi-sig-bracket").length).toBeGreaterThan(0);
    expect(containerPanel.querySelectorAll(".ggbi-sig-label").length).toBeGreaterThan(0);
    expect(containerPanel.querySelector(".ggbi-kw-summary")?.textContent).toContain("KW H =");
    const firstLabel = containerPanel.querySelector(".ggbi-sig-label")?.textContent ?? "";
    expect(firstLabel).toMatch(/(\*|ns)/);
    expect(firstLabel).toContain("p");

    // Facet-wide pAdjustScope === "facet"
    const containerFacet = document.createElement("div");
    const resFacet = renderChart({
      container: containerFacet,
      viewport: { width: 900, height: 500 },
      rows: makeSignificanceRows(true),
      spec: makeSpec("significance_brackets", {
        facet: { mode: "wrap", ncol: 2, scales: "fixed" },
        clinical: {
          ...DEFAULT_GG_CLINICAL_CONFIG,
          comparisonTest: "welch_t",
          pAdjustMethod: "holm",
          pAdjustScope: "facet"
        }
      }),
      columnLabels: { x: "Arm", y: "Biomarker", facetCol: "Cohort" },
      callbacks: makeCallbacks()
    });
    expect(resFacet.panelCount).toBe(2);
    expect(containerFacet.querySelectorAll(".ggbi-sig-bracket").length).toBeGreaterThan(0);
    assertNoNaNAttrs(containerFacet.querySelector("svg") as SVGSVGElement);
  });

  it("adds optional significance bracket overlay on violin_beeswarm and raincloud only when enabled", () => {
    const rows = makeSignificanceRows(false);
    for (const preset of ["violin_beeswarm", "raincloud"] as const) {
      const offEl = document.createElement("div");
      renderChart({
        container: offEl,
        viewport: { width: 800, height: 500 },
        rows,
        spec: makeSpec(preset, {
          clinical: { ...DEFAULT_GG_CLINICAL_CONFIG, showBracketsOnDistributions: false }
        }),
        columnLabels: {},
        callbacks: makeCallbacks()
      });
      expect(offEl.querySelectorAll(".ggbi-sig-bracket").length).toBe(0);

      const onEl = document.createElement("div");
      renderChart({
        container: onEl,
        viewport: { width: 800, height: 500 },
        rows,
        spec: makeSpec(preset, {
          clinical: { ...DEFAULT_GG_CLINICAL_CONFIG, showBracketsOnDistributions: true }
        }),
        columnLabels: {},
        callbacks: makeCallbacks()
      });
      expect(onEl.querySelectorAll(".ggbi-sig-bracket").length).toBeGreaterThan(0);
      assertNoNaNAttrs(onEl.querySelector("svg") as SVGSVGElement);
    }
  });

  it("renders oncology_waterfall_swimmer with RECIST dashed lines, deterministic order, synchronized swimmer bars, and event glyphs", () => {
    const rows = makeOncologyRows();
    const el1 = document.createElement("div");
    renderChart({
      container: el1,
      viewport: { width: 800, height: 500 },
      rows,
      spec: makeSpec("oncology_waterfall_swimmer", { palette: "lancet" }),
      columnLabels: {},
      callbacks: makeCallbacks()
    });

    const el2 = document.createElement("div");
    renderChart({
      container: el2,
      viewport: { width: 800, height: 500 },
      rows: rows.slice().reverse(),
      spec: makeSpec("oncology_waterfall_swimmer", { palette: "lancet" }),
      columnLabels: {},
      callbacks: makeCallbacks()
    });

    const recistLines = el1.querySelectorAll(".ggbi-recist-line");
    expect(recistLines.length).toBe(2);
    expect(Array.from(recistLines).map((l) => l.getAttribute("data-recist"))).toEqual(["-30", "20"]);
    expect(recistLines[0].getAttribute("stroke-dasharray")).toBeTruthy();

    const order1 = Array.from(el1.querySelectorAll(".ggbi-waterfall-bar")).map((b) =>
      b.getAttribute("data-patient")
    );
    const order2 = Array.from(el2.querySelectorAll(".ggbi-waterfall-bar")).map((b) =>
      b.getAttribute("data-patient")
    );
    expect(order1).toEqual(order2);

    const swimPatients = Array.from(el1.querySelectorAll(".ggbi-swimmer-bar")).map((b) =>
      b.getAttribute("data-patient")
    );
    expect(swimPatients).toEqual(order1);

    const glyphs = el1.querySelectorAll(".ggbi-onco-glyph");
    expect(glyphs.length).toBe(rows.length);
    for (let i = 0; i < glyphs.length; i++) {
      expect(glyphs[i].getAttribute("aria-label")).toBeTruthy();
    }
    assertNoNaNAttrs(el1.querySelector("svg") as SVGSVGElement);
  });

  it("renders roc_delong multi-model ROC curves, AUC 95% CI legend, DeLong p-value, Youden repel callout, and PR mode", () => {
    const rocEl = document.createElement("div");
    renderChart({
      container: rocEl,
      viewport: { width: 800, height: 500 },
      rows: makeRocRows(),
      spec: makeSpec("roc_delong", {
        palette: "nejm",
        clinical: { ...DEFAULT_GG_CLINICAL_CONFIG, rocCurveMode: "roc", showYoudenLabel: true }
      }),
      columnLabels: { y: "Score", y2: "Outcome", color: "Model" },
      callbacks: makeCallbacks()
    });
    expect(rocEl.querySelectorAll(".ggbi-roc-curve").length).toBe(2);
    expect(rocEl.querySelectorAll(".ggbi-youden-marker").length).toBe(2);
    expect(rocEl.querySelector(".ggbi-roc-legend")?.textContent).toContain("AUC");
    expect(rocEl.querySelector(".ggbi-delong-pvalue")?.textContent).toContain("DeLong");
    expect(rocEl.querySelectorAll(".ggbi-repel-text").length).toBeGreaterThan(0);
    assertNoNaNAttrs(rocEl.querySelector("svg") as SVGSVGElement);

    const prEl = document.createElement("div");
    renderChart({
      container: prEl,
      viewport: { width: 800, height: 500 },
      rows: makeRocRows(),
      spec: makeSpec("roc_delong", {
        palette: "jama",
        clinical: { ...DEFAULT_GG_CLINICAL_CONFIG, rocCurveMode: "pr" }
      }),
      columnLabels: { y: "Score", y2: "Outcome", color: "Model" },
      callbacks: makeCallbacks()
    });
    expect(prEl.querySelectorAll(".ggbi-pr-curve").length).toBe(2);
    expect(prEl.querySelector(".ggbi-pr-baseline")).not.toBeNull();
    expect(prEl.querySelector(".ggbi-roc-legend")?.textContent).toContain("PR-AUC");
    assertNoNaNAttrs(prEl.querySelector("svg") as SVGSVGElement);
  });

  it("renders upset_plot regions and clicking an intersection bar calls onSelectMany with exact aggregated selectionIds", () => {
    const callbacks = makeCallbacks();
    const container = document.createElement("div");
    renderChart({
      container,
      viewport: { width: 800, height: 500 },
      rows: makeUpSetRows(),
      spec: makeSpec("upset_plot", { palette: "jco" }),
      columnLabels: {},
      callbacks
    });

    const bars = container.querySelectorAll(".ggbi-upset-bar");
    expect(bars.length).toBeGreaterThan(0);
    expect(container.querySelectorAll(".ggbi-upset-setbar").length).toBe(3);
    expect(container.querySelectorAll(".ggbi-upset-dot-active").length).toBeGreaterThan(0);
    expect(container.querySelectorAll(".ggbi-upset-spine").length).toBeGreaterThan(0);

    // Find the Diabetes∩HTN intersection (size 2: S1, S2)
    const targetBar = Array.from(bars).find(
      (b) => b.getAttribute("data-size") === "2"
    ) as SVGElement;
    expect(targetBar).toBeTruthy();
    targetBar.dispatchEvent(new MouseEvent("click", { bubbles: true }));

    expect(callbacks.onSelectMany).toHaveBeenCalledTimes(1);
    const [selectedIds, multiSelect] = callbacks.onSelectMany.mock.calls[0];
    expect(multiSelect).toBe(false);
    expect(selectedIds).toHaveLength(2);
    expect(selectedIds.slice().sort()).toEqual(["upset-S1", "upset-S2"]);
    assertNoNaNAttrs(container.querySelector("svg") as SVGSVGElement);
  });

  it("renders all 4 clinical presets cleanly in High Contrast mode", () => {
    for (const preset of CLINICAL_PRESETS) {
      const container = document.createElement("div");
      renderChart({
        container,
        viewport: { width: 800, height: 500 },
        rows: rowsForPreset(preset),
        spec: makeSpec(preset),
        columnLabels: {},
        highContrast: HIGH_CONTRAST,
        callbacks: makeCallbacks()
      });
      const svg = container.querySelector("svg") as SVGSVGElement;
      expect(svg).not.toBeNull();
      const bg = container.querySelector(".ggbi-chart-bg");
      expect(bg?.getAttribute("fill")).toBe("#000000");
      assertNoNaNAttrs(svg);
    }
    expect(consoleErrorSpy).not.toHaveBeenCalled();
  });
});
