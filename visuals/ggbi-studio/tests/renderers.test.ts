// @vitest-environment jsdom
import fs from "node:fs";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  DEFAULT_GG_SPEC,
  type GGDataRow,
  type GGPreset,
  type GGSpec,
  type HighContrastPalette
} from "@ggbi/core";
import { renderChart, type RenderChartCallbacks } from "../src/renderers/index";
import { formatPEquation } from "../src/renderers/svgHelpers";

function makeCallbacks<T = string>(overrides?: Partial<RenderChartCallbacks<T>>): RenderChartCallbacks<T> {
  return {
    onSelect: vi.fn(),
    onClearSelection: vi.fn(),
    onContextMenu: vi.fn(),
    onTooltipShow: vi.fn(),
    onTooltipMove: vi.fn(),
    onTooltipHide: vi.fn(),
    ...overrides
  };
}

function makeSpec(preset: GGPreset, overrides?: Partial<GGSpec>): GGSpec {
  return {
    ...DEFAULT_GG_SPEC,
    preset,
    repel: { ...DEFAULT_GG_SPEC.repel, maxTimeMs: 40 },
    ...overrides
  };
}

function assertNoNaNAttrs(container: HTMLElement): void {
  const all = container.querySelectorAll("*");
  all.forEach((node) => {
    for (let i = 0; i < node.attributes.length; i++) {
      const attr = node.attributes[i];
      expect(attr.value, `Attribute ${node.tagName}[${attr.name}] contained NaN: "${attr.value}"`).not.toMatch(/\bNaN\b/);
    }
  });
}

function sampleRowsForPreset(preset: GGPreset): GGDataRow<string>[] {
  switch (preset) {
    case "scatter_repel":
      return Array.from({ length: 18 }, (_, i) => ({
        rowIndex: i,
        x: i * 1.5 - 8,
        y: Math.sin(i * 0.6) * 4 + i * 0.4,
        color: i % 3 === 0 ? "A" : i % 3 === 1 ? "B" : "C",
        size: 10 + i * 2,
        label: i % 2 === 0 ? `Gene${i}` : null,
        labelPriority: i === 4 ? 10 : 1,
        tooltipExtras: [{ displayName: "Cohort", value: "Test" }],
        selectionId: `sel-${i}`
      }));
    case "funnel_spiegelhalter":
      return [
        { rowIndex: 0, x: "H1", y: 12, y2: 100, label: "Hospital A", tooltipExtras: [], selectionId: "h1" },
        { rowIndex: 1, x: "H2", y: 38, y2: 180, label: "Hospital B", tooltipExtras: [], selectionId: "h2" },
        { rowIndex: 2, x: "H3", y: 20, y2: 200, label: "Hospital C", tooltipExtras: [], selectionId: "h3" },
        { rowIndex: 3, x: "H4", y: 25, y2: 250, label: "Hospital D", tooltipExtras: [], selectionId: "h4" },
        { rowIndex: 4, x: "H5", y: 40, y2: 400, label: "Hospital E", tooltipExtras: [], selectionId: "h5" },
        { rowIndex: 5, x: "H6", y: 15, y2: 300, label: "Hospital F", tooltipExtras: [], selectionId: "h6" }
      ];
    case "funnel_conversion":
      return [
        { rowIndex: 0, x: "Visited", y: 1000, tooltipExtras: [], selectionId: "s0" },
        { rowIndex: 1, x: "Signed Up", y: 420, tooltipExtras: [], selectionId: "s1" },
        { rowIndex: 2, x: "Activated", y: 210, tooltipExtras: [], selectionId: "s2" },
        { rowIndex: 3, x: "Purchased", y: 85, tooltipExtras: [], selectionId: "s3" }
      ];
    case "heatmap_clustered": {
      const rows: GGDataRow<string>[] = [];
      const genes = ["G1", "G2", "G3", "G4"];
      const samples = ["S1", "S2", "S3", "S4", "S5"];
      let idx = 0;
      for (let r = 0; r < genes.length; r++) {
        for (let c = 0; c < samples.length; c++) {
          rows.push({
            rowIndex: idx++,
            x: samples[c],
            label: genes[r],
            y: Math.sin(r + c) * 2.5 + r * 0.6,
            tooltipExtras: [],
            selectionId: `hm-${r}-${c}`
          });
        }
      }
      return rows;
    }
    case "raincloud":
    case "ridgeline":
    case "violin_beeswarm": {
      const groups = ["Control", "DoseLow", "DoseHigh"];
      const rows: GGDataRow<string>[] = [];
      let idx = 0;
      for (let g = 0; g < groups.length; g++) {
        for (let k = 0; k < 14; k++) {
          rows.push({
            rowIndex: idx++,
            x: groups[g],
            y: g * 2.2 + (k % 5) * 0.7 + Math.cos(k * 1.1) * 1.3,
            color: groups[g],
            tooltipExtras: [],
            selectionId: `dist-${idx}`
          });
        }
      }
      return rows;
    }
    case "kaplan_meier":
      return [
        { rowIndex: 0, x: 2, y: 1, color: "Arm A", tooltipExtras: [], selectionId: "km0" },
        { rowIndex: 1, x: 5, y: 1, color: "Arm A", tooltipExtras: [], selectionId: "km1" },
        { rowIndex: 2, x: 8, y: 0, color: "Arm A", tooltipExtras: [], selectionId: "km2" },
        { rowIndex: 3, x: 12, y: 1, color: "Arm A", tooltipExtras: [], selectionId: "km3" },
        { rowIndex: 4, x: 18, y: 0, color: "Arm A", tooltipExtras: [], selectionId: "km4" },
        { rowIndex: 5, x: 4, y: 1, color: "Arm B", tooltipExtras: [], selectionId: "km5" },
        { rowIndex: 6, x: 9, y: 1, color: "Arm B", tooltipExtras: [], selectionId: "km6" },
        { rowIndex: 7, x: 15, y: 1, color: "Arm B", tooltipExtras: [], selectionId: "km7" },
        { rowIndex: 8, x: 22, y: 0, color: "Arm B", tooltipExtras: [], selectionId: "km8" },
        { rowIndex: 9, x: 24, y: 0, color: "Arm B", tooltipExtras: [], selectionId: "km9" }
      ];
    case "forest_plot":
      return [
        { rowIndex: 0, x: "Trial 2020", label: "Trial 2020", y: -0.35, y2: 0.14, tooltipExtras: [], selectionId: "f0" },
        { rowIndex: 1, x: "Trial 2021", label: "Trial 2021", y: -0.18, y2: 0.21, tooltipExtras: [], selectionId: "f1" },
        { rowIndex: 2, x: "Trial 2022", label: "Trial 2022", y: -0.52, y2: 0.16, tooltipExtras: [], selectionId: "f2" },
        { rowIndex: 3, x: "Trial 2023", label: "Trial 2023", y: -0.05, y2: 0.19, tooltipExtras: [], selectionId: "f3" }
      ];
    case "bland_altman":
      return Array.from({ length: 12 }, (_, i) => ({
        rowIndex: i,
        x: i + 1,
        y: 10 + i * 2.1,
        y2: 9.7 + i * 2.0 + (i % 3 === 0 ? 1.8 : -0.4),
        label: i % 3 === 0 ? `P${i}` : null,
        tooltipExtras: [],
        selectionId: `ba-${i}`
      }));
  }
}

const ALL_PRESETS: GGPreset[] = [
  "scatter_repel",
  "funnel_spiegelhalter",
  "funnel_conversion",
  "heatmap_clustered",
  "raincloud",
  "ridgeline",
  "violin_beeswarm",
  "kaplan_meier",
  "forest_plot",
  "bland_altman"
];

afterEach(() => {
  vi.restoreAllMocks();
});

describe("ggBI Studio Preset Renderers", () => {
  it("renders all 10 presets cleanly with zero NaN attributes and zero console errors", () => {
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => undefined);

    for (const preset of ALL_PRESETS) {
      const container = document.createElement("div");
      const res = renderChart({
        container,
        viewport: { width: 800, height: 500 },
        rows: sampleRowsForPreset(preset),
        spec: makeSpec(preset, {
          smoothMethod: preset === "scatter_repel" ? "ols" : preset === "bland_altman" ? "loess" : "none",
          showRiskTable: preset === "kaplan_meier"
        }),
        columnLabels: { x: "X", y: "Y", y2: "Y2", label: "Label", color: "Group" },
        callbacks: makeCallbacks()
      });

      expect(res.preset).toBe(preset);
      expect(res.renderMode).toBe("svg");
      expect(res.panelCount).toBe(1);
      expect(res.markCount).toBeGreaterThan(0);
      expect(container.querySelector("svg.ggbi-svg")).not.toBeNull();
      assertNoNaNAttrs(container);
    }

    expect(errorSpy).not.toHaveBeenCalled();
  });

  it("renders cleanly at 300x200, 800x500, and 1920x1080 viewports", () => {
    const viewports = [
      { width: 300, height: 200 },
      { width: 800, height: 500 },
      { width: 1920, height: 1080 }
    ];

    for (const vp of viewports) {
      for (const preset of ALL_PRESETS) {
        const container = document.createElement("div");
        const res = renderChart({
          container,
          viewport: vp,
          rows: sampleRowsForPreset(preset),
          spec: makeSpec(preset),
          columnLabels: { x: "X", y: "Y", y2: "Y2" },
          callbacks: makeCallbacks()
        });
        const svg = container.querySelector("svg.ggbi-svg");
        expect(svg?.getAttribute("width")).toBe(String(vp.width));
        expect(svg?.getAttribute("height")).toBe(String(vp.height));
        expect(res.markCount).toBeGreaterThan(0);
        assertNoNaNAttrs(container);
      }
    }
  });

  it("supports coordFlip on scatter, raincloud, and violin", () => {
    for (const preset of ["scatter_repel", "raincloud", "violin_beeswarm"] as GGPreset[]) {
      const container = document.createElement("div");
      const res = renderChart({
        container,
        viewport: { width: 640, height: 420 },
        rows: sampleRowsForPreset(preset),
        spec: makeSpec(preset, { coordFlip: true, smoothMethod: preset === "scatter_repel" ? "loess" : "none" }),
        columnLabels: { x: "Group", y: "Value" },
        callbacks: makeCallbacks()
      });
      expect(res.markCount).toBeGreaterThan(0);
      assertNoNaNAttrs(container);
    }
  });

  it("renders categorical dumbbell/slopegraph when bland_altman has string x", () => {
    const container = document.createElement("div");
    const rows: GGDataRow<string>[] = [
      { rowIndex: 0, x: "Clinic A", y: 55, y2: 72, label: "+17", tooltipExtras: [], selectionId: "d0" },
      { rowIndex: 1, x: "Clinic B", y: 68, y2: 64, label: "-4", tooltipExtras: [], selectionId: "d1" },
      { rowIndex: 2, x: "Clinic C", y: 48, y2: 81, label: "+33", tooltipExtras: [], selectionId: "d2" }
    ];
    const res = renderChart({
      container,
      viewport: { width: 600, height: 380 },
      rows,
      spec: makeSpec("bland_altman"),
      columnLabels: { x: "Clinic", y: "Pre", y2: "Post" },
      callbacks: makeCallbacks()
    });
    expect(res.markCount).toBe(3);
    expect(container.querySelectorAll(".ggbi-dumbbell-segment").length).toBe(3);
    assertNoNaNAttrs(container);
  });

  it("renders poisson_smr overdispersed funnel when y > y2", () => {
    const container = document.createElement("div");
    const rows: GGDataRow<string>[] = [
      { rowIndex: 0, x: "Site1", y: 120, y2: 80, label: "S1", tooltipExtras: [], selectionId: "p0" },
      { rowIndex: 1, x: "Site2", y: 60, y2: 70, label: "S2", tooltipExtras: [], selectionId: "p1" },
      { rowIndex: 2, x: "Site3", y: 95, y2: 100, label: "S3", tooltipExtras: [], selectionId: "p2" },
      { rowIndex: 3, x: "Site4", y: 40, y2: 30, label: "S4", tooltipExtras: [], selectionId: "p3" }
    ];
    const res = renderChart({
      container,
      viewport: { width: 640, height: 420 },
      rows,
      spec: makeSpec("funnel_spiegelhalter", { overdispersion: true }),
      columnLabels: { x: "Site", y: "Observed", y2: "Expected" },
      callbacks: makeCallbacks()
    });
    expect(res.markCount).toBe(4);
    expect(container.querySelector(".ggbi-annotation")?.textContent).toContain("Poisson SMR");
    assertNoNaNAttrs(container);
  });

  it("renders kaplan_meier with synchronized at-risk table and log-rank test", () => {
    const container = document.createElement("div");
    renderChart({
      container,
      viewport: { width: 700, height: 460 },
      rows: sampleRowsForPreset("kaplan_meier"),
      spec: makeSpec("kaplan_meier", { showRiskTable: true }),
      columnLabels: { x: "Months", y: "Event", color: "Arm" },
      callbacks: makeCallbacks()
    });
    expect(container.querySelector(".ggbi-risk-table")).not.toBeNull();
    expect(container.querySelector(".ggbi-km-logrank")?.textContent).toContain("Log-rank");
    assertNoNaNAttrs(container);
  });

  it("renders forest_plot with pooled diamonds and heterogeneity footer", () => {
    const container = document.createElement("div");
    renderChart({
      container,
      viewport: { width: 760, height: 420 },
      rows: sampleRowsForPreset("forest_plot"),
      spec: makeSpec("forest_plot"),
      columnLabels: { label: "Trial", y: "Log OR", y2: "SE" },
      callbacks: makeCallbacks()
    });
    expect(container.querySelector(".ggbi-forest-diamond-fixed")).not.toBeNull();
    expect(container.querySelector(".ggbi-forest-diamond-random")).not.toBeNull();
    expect(container.querySelector(".ggbi-forest-heterogeneity")?.textContent).toContain("I²");
    assertNoNaNAttrs(container);
  });

  it("applies High Contrast palette overrides to background and foreground", () => {
    const container = document.createElement("div");
    const hc: HighContrastPalette = {
      isHighContrast: true,
      background: "#000000",
      foreground: "#FFFF00",
      hyperlink: "#00FFFF",
      bad: "#FF00FF",
      selection: "#00FF00"
    };
    renderChart({
      container,
      viewport: { width: 640, height: 420 },
      rows: sampleRowsForPreset("scatter_repel"),
      spec: makeSpec("scatter_repel"),
      columnLabels: { x: "X", y: "Y" },
      highContrast: hc,
      callbacks: makeCallbacks({
        isSelected: (id) => id === "sel-0",
        hasActiveSelection: () => true
      })
    });

    const bg = container.querySelector(".ggbi-chart-bg");
    expect(bg?.getAttribute("fill")).toBe("#000000");

    const selected = container.querySelector("[data-selected='true']");
    expect(selected?.getAttribute("stroke")).toBe("#00FF00");
    assertNoNaNAttrs(container);
  });

  it("switches to hybrid_canvas mode when scatter exceeds 2,500 rows", () => {
    const container = document.createElement("div");
    const bigRows: GGDataRow<string>[] = Array.from({ length: 2600 }, (_, i) => ({
      rowIndex: i,
      x: i % 100,
      y: Math.sin(i * 0.1) * 50,
      color: i % 2 === 0 ? "A" : "B",
      label: i < 5 ? `Top${i}` : null,
      tooltipExtras: [],
      selectionId: `big-${i}`
    }));

    const res = renderChart({
      container,
      viewport: { width: 800, height: 500 },
      rows: bigRows,
      spec: makeSpec("scatter_repel"),
      columnLabels: { x: "X", y: "Y" },
      callbacks: makeCallbacks()
    });

    expect(res.renderMode).toBe("hybrid_canvas");
    expect(res.markCount).toBe(2600);
    const canvas = container.querySelector("canvas.ggbi-canvas");
    expect(canvas).not.toBeNull();
    expect(canvas?.getAttribute("data-render-mode")).toBe("canvas2d");
    expect(canvas?.getAttribute("data-mark-count")).toBe("2600");
    assertNoNaNAttrs(container);
  });

  it("switches to hybrid_canvas mode when heatmap exceeds 2,500 cells", () => {
    const container = document.createElement("div");
    const rows: GGDataRow<string>[] = [];
    let idx = 0;
    for (let r = 0; r < 52; r++) {
      for (let c = 0; c < 50; c++) {
        rows.push({
          rowIndex: idx++,
          x: `C${c}`,
          label: `R${r}`,
          y: (r * 3 + c) % 17,
          tooltipExtras: [],
          selectionId: `hm-${r}-${c}`
        });
      }
    }

    const res = renderChart({
      container,
      viewport: { width: 800, height: 600 },
      rows,
      spec: makeSpec("heatmap_clustered", { clusterMethod: "none" }),
      columnLabels: { x: "Col", label: "Row", y: "Val" },
      callbacks: makeCallbacks()
    });

    expect(res.renderMode).toBe("hybrid_canvas");
    expect(res.markCount).toBe(2600);
    expect(container.querySelector("canvas.ggbi-canvas")).not.toBeNull();
    assertNoNaNAttrs(container);
  });

  it("renders facet grid with multiple panels and strip headers", () => {
    const container = document.createElement("div");
    const rows: GGDataRow<string>[] = [];
    let idx = 0;
    for (const fr of ["Row1", "Row2"]) {
      for (const fc of ["ColA", "ColB"]) {
        for (let k = 0; k < 5; k++) {
          rows.push({
            rowIndex: idx++,
            x: k,
            y: k * 2 + (fr === "Row2" ? 3 : 0),
            facetRow: fr,
            facetCol: fc,
            tooltipExtras: [],
            selectionId: `f-${idx}`
          });
        }
      }
    }

    const res = renderChart({
      container,
      viewport: { width: 800, height: 500 },
      rows,
      spec: makeSpec("scatter_repel"),
      columnLabels: { x: "X", y: "Y", facetRow: "R", facetCol: "C" },
      callbacks: makeCallbacks()
    });

    expect(res.panelCount).toBe(4);
    expect(container.querySelectorAll(".ggbi-panel").length).toBe(4);
    expect(container.querySelectorAll(".ggbi-facet-strip").length).toBe(4);
    assertNoNaNAttrs(container);
  });

  it("wires click, Ctrl+click, Enter/Space, contextmenu, pointer hover, and background clear", () => {
    const callbacks = makeCallbacks({
      isSelected: (id) => id === "sel-0",
      hasActiveSelection: () => true
    });
    const container = document.createElement("div");
    renderChart({
      container,
      viewport: { width: 640, height: 420 },
      rows: sampleRowsForPreset("scatter_repel"),
      spec: makeSpec("scatter_repel"),
      columnLabels: { x: "X", y: "Y" },
      callbacks
    });

    const marks = container.querySelectorAll<SVGElement>(".ggbi-mark");
    expect(marks.length).toBeGreaterThan(2);

    // Selection dimming applied to unselected mark
    expect(marks[1].getAttribute("opacity")).toBe("0.25");

    // Regular click
    marks[0].dispatchEvent(new MouseEvent("click", { bubbles: true }));
    expect(callbacks.onSelect).toHaveBeenCalledWith("sel-0", false);

    // Ctrl+click multi-select
    marks[1].dispatchEvent(new MouseEvent("click", { bubbles: true, ctrlKey: true }));
    expect(callbacks.onSelect).toHaveBeenCalledWith("sel-1", true);

    // Keyboard Enter and Space
    marks[0].dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
    marks[1].dispatchEvent(new KeyboardEvent("keydown", { key: " ", bubbles: true }));
    expect(callbacks.onSelect).toHaveBeenCalledTimes(4);

    // Context menu
    marks[0].dispatchEvent(new MouseEvent("contextmenu", { bubbles: true, cancelable: true, clientX: 50, clientY: 60 }));
    expect(callbacks.onContextMenu).toHaveBeenCalledWith("sel-0", { x: 50, y: 60 });

    // Pointer hover
    marks[0].dispatchEvent(new MouseEvent("pointerenter", { bubbles: true, clientX: 12, clientY: 24 }));
    expect(callbacks.onTooltipShow).toHaveBeenCalledTimes(1);
    marks[0].dispatchEvent(new MouseEvent("pointerleave", { bubbles: true }));
    expect(callbacks.onTooltipHide).toHaveBeenCalledTimes(1);

    // Background click clears selection
    container.querySelector(".ggbi-chart-bg")?.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    expect(callbacks.onClearSelection).toHaveBeenCalledTimes(1);
  });

  it("handles 1-row, null, and NaN edge cases without throwing or emitting NaN", () => {
    for (const preset of ALL_PRESETS) {
      const containerSingle = document.createElement("div");
      renderChart({
        container: containerSingle,
        viewport: { width: 400, height: 300 },
        rows: [
          {
            rowIndex: 0,
            x: preset === "funnel_conversion" || preset === "forest_plot" ? "Only" : 10,
            y: 5,
            y2: 10,
            label: "Single",
            tooltipExtras: [],
            selectionId: "single"
          }
        ],
        spec: makeSpec(preset),
        columnLabels: { x: "X", y: "Y", y2: "Y2" },
        callbacks: makeCallbacks()
      });
      assertNoNaNAttrs(containerSingle);

      const containerBad = document.createElement("div");
      renderChart({
        container: containerBad,
        viewport: { width: 400, height: 300 },
        rows: [
          { rowIndex: 0, x: null, y: Number.NaN, y2: null, label: null, tooltipExtras: [], selectionId: "bad0" },
          { rowIndex: 1, x: "bad", y: null, y2: Number.NaN, label: null, tooltipExtras: [], selectionId: "bad1" }
        ],
        spec: makeSpec(preset),
        columnLabels: { x: "X", y: "Y", y2: "Y2" },
        callbacks: makeCallbacks()
      });
      assertNoNaNAttrs(containerBad);
    }
  });

  it("enforces certification hygiene (zero innerHTML, Math.random, eval, or network APIs)", () => {
    const dir = path.resolve(__dirname, "../src/renderers");
    const files = fs.readdirSync(dir).filter((f) => f.endsWith(".ts"));
    const forbidden = [
      /\.innerHTML\b/,
      /\.outerHTML\b/,
      /\.insertAdjacentHTML\b/,
      /\bdocument\.write\s*\(/,
      /\bd3\.html\s*\(/,
      /\bMath\.random\s*\(/,
      /\beval\s*\(/,
      /\bnew\s+Function\b/,
      /\bfetch\s*\(/,
      /\bXMLHttpRequest\b/,
      /\bWebSocket\b/
    ];

    for (const file of files) {
      const content = fs.readFileSync(path.join(dir, file), "utf8");
      for (const re of forbidden) {
        expect(re.test(content), `Forbidden pattern ${re} matched in ${file}`).toBe(false);
      }
    }
  });

  it("formats p-value equations without double operator ('p = <')", () => {
    expect(formatPEquation(1e-6)).toBe("p < 0.0001");
    expect(formatPEquation(0.0072)).toBe("p = 0.0072");
    expect(formatPEquation(Number.NaN)).toBe("p = —");

    // OLS annotation on a strongly linear scatter
    const olsContainer = document.createElement("div");
    renderChart({
      container: olsContainer,
      viewport: { width: 640, height: 420 },
      rows: Array.from({ length: 20 }, (_, i) => ({
        rowIndex: i,
        x: i,
        y: i * 3 + (i % 2 === 0 ? 0.1 : -0.1),
        color: i % 2 === 0 ? "Group A" : "Group B",
        tooltipExtras: [],
        selectionId: `ols-${i}`
      })),
      spec: makeSpec("scatter_repel", { smoothMethod: "ols" }),
      columnLabels: { x: "X", y: "Y", color: "Group" },
      callbacks: makeCallbacks()
    });
    const olsNote = olsContainer.querySelector(".ggbi-annotation")?.textContent ?? "";
    expect(olsNote).toContain("p < 0.0001");
    expect(olsNote).not.toContain("p = <");
    // Discrete color legend rendered on scatter plot
    expect(olsContainer.querySelector(".ggbi-legend")).not.toBeNull();
  });

  it("keeps ridgeline peaks inside panel top bounds (no flat clipping)", () => {
    const container = document.createElement("div");
    renderChart({
      container,
      viewport: { width: 640, height: 400 },
      rows: sampleRowsForPreset("ridgeline"),
      spec: makeSpec("ridgeline"),
      columnLabels: { x: "Group", y: "Value" },
      callbacks: makeCallbacks()
    });
    const panelBg = container.querySelector(".ggbi-panel-bg");
    const panelY = Number(panelBg?.getAttribute("y") ?? "0");
    const ridgePaths = container.querySelectorAll(".ggbi-ridge-area");
    expect(ridgePaths.length).toBeGreaterThanOrEqual(3);
    ridgePaths.forEach((p) => {
      const d = p.getAttribute("d") ?? "";
      const yMatches = Array.from(d.matchAll(/[ML]-?\d+(?:\.\d+)?,(-?\d+(?:\.\d+)?)/g));
      expect(yMatches.length).toBeGreaterThan(2);
      const minY = Math.min(...yMatches.map((m) => Number(m[1])));
      expect(minY).toBeGreaterThanOrEqual(panelY - 0.1);
    });
  });

  it("renders right-side row labels on clustered heatmaps with <= 40 rows", () => {
    const container = document.createElement("div");
    renderChart({
      container,
      viewport: { width: 640, height: 420 },
      rows: sampleRowsForPreset("heatmap_clustered"),
      spec: makeSpec("heatmap_clustered", { clusterMethod: "ward" }),
      columnLabels: { x: "Sample", y: "Value", label: "Gene" },
      callbacks: makeCallbacks()
    });
    expect(container.querySelector(".ggbi-dendrogram-left")).not.toBeNull();
    expect(container.querySelectorAll(".ggbi-heatmap-row-label").length).toBe(4);
  });

  it("extends Kaplan-Meier step plateau through trailing censored observations", () => {
    const container = document.createElement("div");
    renderChart({
      container,
      viewport: { width: 640, height: 420 },
      rows: [
        { rowIndex: 0, x: 10, y: 1, color: "Arm A", tooltipExtras: [], selectionId: "k0" },
        { rowIndex: 1, x: 20, y: 1, color: "Arm A", tooltipExtras: [], selectionId: "k1" },
        { rowIndex: 2, x: 100, y: 0, color: "Arm A", tooltipExtras: [], selectionId: "k2" }
      ],
      spec: makeSpec("kaplan_meier"),
      columnLabels: { x: "Time", y: "Event", color: "Arm" },
      callbacks: makeCallbacks()
    });
    const curveD = container.querySelector(".ggbi-km-curve")?.getAttribute("d") ?? "";
    const xs = Array.from(curveD.matchAll(/[ML](-?\d+(?:\.\d+)?),/g)).map((m) => Number(m[1]));
    const censorLines = container.querySelectorAll(".ggbi-km-censor");
    const maxCensorX = Math.max(...Array.from(censorLines).map((l) => Number(l.getAttribute("x1") ?? "0")));
    expect(Math.max(...xs)).toBeGreaterThanOrEqual(maxCensorX - 0.5);
  });

  it("naturally sorts numbered forest studies and places footer below X-axis ticks", () => {
    const container = document.createElement("div");
    renderChart({
      container,
      viewport: { width: 720, height: 420 },
      rows: [
        { rowIndex: 0, x: "Study 1 (1948)", y: -0.94, y2: 0.6, tooltipExtras: [], selectionId: "f0" },
        { rowIndex: 1, x: "Study 10 (1961)", y: -1.4, y2: 0.27, tooltipExtras: [], selectionId: "f1" },
        { rowIndex: 2, x: "Study 2 (1949)", y: -1.67, y2: 0.45, tooltipExtras: [], selectionId: "f2" }
      ],
      spec: makeSpec("forest_plot"),
      columnLabels: { x: "Study", y: "Effect", y2: "SE" },
      callbacks: makeCallbacks()
    });
    const studyLabels = Array.from(container.querySelectorAll(".ggbi-forest-study-label")).map((n) => n.textContent);
    expect(studyLabels).toEqual(["Study 1 (1948)", "Study 2 (1949)", "Study 10 (1961)"]);
    const footer = container.querySelector(".ggbi-forest-heterogeneity");
    const footerY = Number(footer?.getAttribute("y") ?? "0");
    const maxTickY = Math.max(...Array.from(container.querySelectorAll(".ggbi-tick-label")).map((n) => Number(n.getAttribute("y") ?? "0")));
    expect(footerY).toBeGreaterThan(maxTickY + 12);
    expect(footer?.textContent ?? "").not.toContain("p = <");
  });
});
