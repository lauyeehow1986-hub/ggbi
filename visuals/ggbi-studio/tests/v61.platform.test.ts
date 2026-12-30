// @vitest-environment jsdom
import {
  DEFAULT_GG_SPEC,
  DEFAULT_GG_STYLING_CONFIG,
  POWERBI_DEFAULT_THEME_COLORS,
  type GGDataRow,
  type GGPreset,
  type GGSpec
} from "@ggbi/core";
import powerbi from "powerbi-visuals-api";
import { afterEach, describe, expect, it, vi } from "vitest";
import { InteractivityController } from "../src/interactivity";
import { renderChart } from "../src/renderers/index";
import { toGGSpec, VisualFormattingSettingsModel } from "../src/settings";
import { Visual } from "../src/visual";

function makeRow(
  idx: number,
  overrides: Partial<GGDataRow<string>>
): GGDataRow<string> {
  return {
    rowIndex: idx,
    x: idx,
    y: idx + 1,
    y2: null,
    color: idx % 2 === 0 ? "Control" : "Treatment",
    size: null,
    label: null,
    labelPriority: null,
    facetRow: null,
    facetCol: null,
    tooltipExtras: [],
    selectionId: `sel-${idx}`,
    ...overrides
  };
}

function makeMockHost(overrides: Partial<{
  persistProperties: (changes: powerbi.VisualObjectInstancesToPersist) => void;
  getColor: (key: string) => { value: string };
}> = {}) {
  const select = vi.fn().mockResolvedValue([]);
  const clear = vi.fn().mockResolvedValue(undefined);
  const host = {
    createSelectionManager: () => ({
      select,
      clear,
      hasSelection: () => false,
      showContextMenu: vi.fn().mockResolvedValue(undefined),
      registerOnSelectCallback: vi.fn()
    }),
    createSelectionIdBuilder: () => {
      let rowIdx = 0;
      const builder = {
        withTable: (_table: unknown, idx: number) => {
          rowIdx = idx;
          return builder;
        },
        createSelectionId: () => ({ getKey: () => `row-${rowIdx}` })
      };
      return builder;
    },
    tooltipService: {
      enabled: () => true,
      show: vi.fn(),
      move: vi.fn(),
      hide: vi.fn()
    },
    eventService: {
      renderingStarted: vi.fn(),
      renderingFinished: vi.fn(),
      renderingFailed: vi.fn()
    },
    colorPalette: {
      isHighContrast: false,
      background: { value: "#ffffff" },
      foreground: { value: "#0f172a" },
      getColor:
        overrides.getColor ??
        ((key: string) => {
          const palette = ["#112233", "#224466", "#aa3344", "#228855"];
          const num = parseInt(key.replace(/\D+/g, ""), 10) || 0;
          return { value: palette[num % palette.length] };
        })
    },
    hostCapabilities: { allowInteractions: true },
    persistProperties: overrides.persistProperties ?? vi.fn(),
    applyJsonFilter: vi.fn()
  };
  return { host: host as unknown as powerbi.extensibility.visual.IVisualHost, select, clear };
}

afterEach(() => {
  document.body.innerHTML = "";
});

describe("v6.1 platform & UX multiplier", () => {
  it("renders searchable in-canvas preset browser on landing page and persists 1-click switch", () => {
    const container = document.createElement("div");
    document.body.appendChild(container);
    const persistProperties = vi.fn();
    const { host } = makeMockHost({ persistProperties });

    const visual = new Visual({
      element: container,
      host
    } as powerbi.extensibility.visual.VisualConstructorOptions);

    visual.update({
      viewport: { width: 1200, height: 800 },
      type: 2,
      dataViews: []
    } as unknown as powerbi.extensibility.visual.VisualUpdateOptions);

    const search = container.querySelector<HTMLInputElement>("input.ggbi-landing-search");
    expect(search).not.toBeNull();
    expect(container.querySelectorAll("button.ggbi-landing-preset-btn").length).toBeGreaterThanOrEqual(60);

    // Domain pill filter narrows list
    const clinicalPill = container.querySelector<HTMLButtonElement>('button[data-domain="Clinical"]');
    expect(clinicalPill).not.toBeNull();
    clinicalPill!.click();
    const clinicalCount = container.querySelectorAll("button.ggbi-landing-preset-btn").length;
    expect(clinicalCount).toBeGreaterThan(0);
    expect(clinicalCount).toBeLessThan(60);

    // Reset to All and search for "roc"
    const allPill = container.querySelector<HTMLButtonElement>('button[data-domain="All"]');
    allPill!.click();
    search!.value = "roc";
    search!.dispatchEvent(new Event("input"));

    const rocBtn = container.querySelector<HTMLButtonElement>('button[data-preset="roc_delong"]');
    expect(rocBtn).not.toBeNull();
    rocBtn!.click();

    expect(persistProperties).toHaveBeenCalledTimes(1);
    expect(persistProperties).toHaveBeenCalledWith({
      merge: [
        {
          objectName: "chartConfig",
          selector: null,
          properties: { preset: "roc_delong" }
        }
      ]
    });
    // Optimistically updates the landing field guide card
    expect(container.querySelector(".ggbi-landing-preset-title")?.textContent).toContain("ROC");

    visual.destroy();
  });

  it("extracts report theme colors for powerbi_theme and honors DataColorsCard overrides", () => {
    const model = new VisualFormattingSettingsModel();
    model.chartConfigCard.palette.value = {
      value: "powerbi_theme",
      displayName: "Power BI Report Theme"
    };
    model.dataColorsCard.series1.value = { value: "#ee1177" };
    model.dataColorsCard.applyCategoryLabels(["Control", "Treatment"]);
    expect(model.dataColorsCard.series1.displayName).toBe("Control");
    expect(model.dataColorsCard.series2.displayName).toBe("Treatment");
    expect(model.dataColorsCard.series3.visible).toBe(true);
    expect(model.dataColorsCard.series4.visible).toBe(false);

    const spec: GGSpec = {
      ...toGGSpec(model),
      preset: "scatter_repel",
      styling: {
        ...DEFAULT_GG_STYLING_CONFIG,
        ...toGGSpec(model).styling,
        reportThemeColors: ["#113355", "#22aa77", "#cc8800"]
      }
    };

    const container = document.createElement("div");
    document.body.appendChild(container);
    const rows = [
      makeRow(0, { x: 1, y: 10, color: "Control" }),
      makeRow(1, { x: 2, y: 20, color: "Treatment" })
    ];
    const callbacks = {
      onSelect: vi.fn(),
      onSelectMany: vi.fn(),
      onClearSelection: vi.fn(),
      onContextMenu: vi.fn(),
      onTooltipShow: vi.fn(),
      onTooltipMove: vi.fn(),
      onTooltipHide: vi.fn()
    };

    renderChart({
      container,
      viewport: { width: 800, height: 500 },
      rows,
      spec,
      columnLabels: { x: "X", y: "Y", color: "Arm" },
      callbacks
    });

    const circles = Array.from(container.querySelectorAll("circle.ggbi-point"));
    expect(circles).toHaveLength(2);
    expect(circles[0].getAttribute("fill")).toBe("#ee1177"); // series1 override
    expect(circles[1].getAttribute("fill")).toBe("#22aa77"); // report theme slot 1

    // Confirm legend item click selects all matching rows
    const treatmentLegend = container.querySelector<SVGGElement>(
      '.ggbi-legend-item[data-legend-category="Treatment"]'
    );
    expect(treatmentLegend).not.toBeNull();
    treatmentLegend!.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    expect(callbacks.onSelectMany).toHaveBeenCalledWith(["sel-1"], false);
  });

  it("supports yScaleType (log10 / sqrt), reverseY, and showDataLabels on scatter_repel", () => {
    const rows = [
      makeRow(0, { x: 1, y: 10, color: "A" }),
      makeRow(1, { x: 2, y: 100, color: "A" }),
      makeRow(2, { x: 3, y: 1000, color: "A" })
    ];
    const baseCallbacks = {
      onSelect: vi.fn(),
      onSelectMany: vi.fn(),
      onClearSelection: vi.fn(),
      onContextMenu: vi.fn(),
      onTooltipShow: vi.fn(),
      onTooltipMove: vi.fn(),
      onTooltipHide: vi.fn()
    };

    const cLog = document.createElement("div");
    renderChart({
      container: cLog,
      viewport: { width: 640, height: 420 },
      rows,
      spec: {
        ...DEFAULT_GG_SPEC,
        preset: "scatter_repel",
        styling: {
          ...DEFAULT_GG_STYLING_CONFIG,
          yScaleType: "log10",
          showDataLabels: true
        }
      },
      columnLabels: { x: "X", y: "Y" },
      callbacks: baseCallbacks
    });

    const logPts = Array.from(cLog.querySelectorAll("circle.ggbi-point")).map((el) =>
      Number(el.getAttribute("cy"))
    );
    // Log10 of 10, 100, 1000 are equally spaced!
    const d1 = logPts[0] - logPts[1];
    const d2 = logPts[1] - logPts[2];
    expect(Math.abs(d1 - d2)).toBeLessThan(1.5);
    expect(cLog.querySelectorAll("text.ggbi-data-label").length).toBe(3);

    const cRev = document.createElement("div");
    renderChart({
      container: cRev,
      viewport: { width: 640, height: 420 },
      rows,
      spec: {
        ...DEFAULT_GG_SPEC,
        preset: "scatter_repel",
        styling: {
          ...DEFAULT_GG_STYLING_CONFIG,
          yScaleType: "sqrt",
          reverseY: true
        }
      },
      columnLabels: { x: "X", y: "Y" },
      callbacks: baseCallbacks
    });
    const revPts = Array.from(cRev.querySelectorAll("circle.ggbi-point")).map((el) =>
      Number(el.getAttribute("cy"))
    );
    // Reversed Y puts larger values lower on screen (larger SVG cy).
    expect(revPts[2]).toBeGreaterThan(revPts[0]);
  });

  it("shows dismissible Silent Tuple-Deduplication Detector pill only when Tooltips/unique ID absent", () => {
    const callbacks = {
      onSelect: vi.fn(),
      onSelectMany: vi.fn(),
      onClearSelection: vi.fn(),
      onContextMenu: vi.fn(),
      onTooltipShow: vi.fn(),
      onTooltipMove: vi.fn(),
      onTooltipHide: vi.fn()
    };
    const smallKmRows = [
      makeRow(0, { x: 2, y: 1, color: "Arm A" }),
      makeRow(1, { x: 5, y: 0, color: "Arm A" }),
      makeRow(2, { x: 7, y: 1, color: "Arm B" })
    ];

    const cWarn = document.createElement("div");
    renderChart({
      container: cWarn,
      viewport: { width: 800, height: 500 },
      rows: smallKmRows,
      spec: { ...DEFAULT_GG_SPEC, preset: "kaplan_meier" as GGPreset },
      columnLabels: { x: "Time", y: "Event", color: "Arm" },
      callbacks
    });
    const pill = cWarn.querySelector<HTMLElement>('[data-ggbi-dedup-hint="true"]');
    expect(pill).not.toBeNull();
    pill!.querySelector<HTMLButtonElement>("button.ggbi-dedup-dismiss")!.click();
    expect(cWarn.querySelector('[data-ggbi-dedup-hint="true"]')).toBeNull();

    // Suppressed when Tooltips ID column is bound
    const cClean = document.createElement("div");
    renderChart({
      container: cClean,
      viewport: { width: 800, height: 500 },
      rows: smallKmRows.map((r, i) => ({
        ...r,
        tooltipExtras: [{ displayName: "Patient ID", value: `PT-${i}` }]
      })),
      spec: { ...DEFAULT_GG_SPEC, preset: "kaplan_meier" as GGPreset },
      columnLabels: { x: "Time", y: "Event", color: "Arm" },
      callbacks
    });
    expect(cClean.querySelector('[data-ggbi-dedup-hint="true"]')).toBeNull();
  });

  it("interactivity landing page stays backwards compatible without onSelectPreset callback", () => {
    const { host } = makeMockHost();
    const ctrl = new InteractivityController(host.createSelectionManager());
    const el = document.createElement("div");
    ctrl.renderLandingPage(el, { isHighContrast: false, background: "#fff", foreground: "#000" }, "scatter_repel");
    expect(el.querySelector(".ggbi-landing-card")).not.toBeNull();
    expect(el.querySelector(".ggbi-landing-browser")).toBeNull();
    expect(POWERBI_DEFAULT_THEME_COLORS.length).toBe(12);
  });
});
