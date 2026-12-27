// @vitest-environment jsdom
import { describe, expect, it, vi } from "vitest";
import { InteractivityController } from "../src/interactivity";
import { formatPbiValue } from "../src/renderers/svgHelpers";
import { attachBrushLasso } from "../src/renderers/brushLasso";
import { VisualFormattingSettingsModel } from "../src/settings";
import { Visual } from "../src/visual";

function makeSelectionId(key: string) {
  return {
    getKey: () => key,
    equals: (other: { getKey?: () => string }) => other?.getKey?.() === key,
    includes: () => false,
    getSelector: () => ({}),
    getSelectorsByColumn: () => ({}),
    hasIdentity: () => true
  };
}

function createHost(options?: {
  allowInteractions?: boolean;
  localizedStrings?: Record<string, string>;
}) {
  const renderingStarted = vi.fn();
  const renderingFinished = vi.fn();
  const renderingFailed = vi.fn();
  const selectionManager = {
    select: vi.fn().mockResolvedValue([]),
    clear: vi.fn().mockResolvedValue({}),
    showContextMenu: vi.fn().mockResolvedValue({}),
    hasSelection: vi.fn().mockReturnValue(false),
    getSelectionIds: vi.fn().mockReturnValue([]),
    registerOnSelectCallback: vi.fn()
  };
  let rowIdCounter = 0;
  const host = {
    eventService: { renderingStarted, renderingFinished, renderingFailed },
    hostCapabilities:
      options?.allowInteractions === undefined
        ? undefined
        : { allowInteractions: options.allowInteractions },
    tooltipService: {
      enabled: vi.fn().mockReturnValue(true),
      show: vi.fn(),
      move: vi.fn(),
      hide: vi.fn()
    },
    colorPalette: {
      isHighContrast: false,
      background: { value: "#ffffff" },
      foreground: { value: "#0f172a" }
    },
    createSelectionManager: () => selectionManager,
    createSelectionIdBuilder: () => ({
      withTable: function () {
        return this;
      },
      withMeasure: function () {
        return this;
      },
      withCategory: function () {
        return this;
      },
      createSelectionId: () => makeSelectionId(`row-${++rowIdCounter}`)
    }),
    createLocalizationManager: () => ({
      getDisplayName: (key: string) => options?.localizedStrings?.[key] ?? ""
    })
  };
  return { host, selectionManager, renderingStarted, renderingFinished, renderingFailed };
}

function makeTableDataView(preset: string, rows: Array<[number, number]>) {
  return {
    metadata: {
      columns: [
        { displayName: "X", queryName: "T.X", roles: { x: true }, type: { numeric: true } },
        {
          displayName: "Y",
          queryName: "T.Y",
          roles: { y: true },
          type: { numeric: true },
          format: "$#,##0.00"
        }
      ],
      objects: {
        chartConfig: {
          preset
        }
      }
    },
    table: {
      columns: [
        { displayName: "X", queryName: "T.X", roles: { x: true }, type: { numeric: true } },
        {
          displayName: "Y",
          queryName: "T.Y",
          roles: { y: true },
          type: { numeric: true },
          format: "$#,##0.00"
        }
      ],
      rows
    }
  };
}

describe("ggBI Studio v4.1 AppSource Certification Hardening", () => {
  it("suppresses selection, brush lasso, context menu, and a11y toggle when allowInteractions is false", () => {
    const { host, selectionManager, renderingFinished } = createHost({ allowInteractions: false });
    const el = document.createElement("div");
    const visual = new Visual({ element: el, host: host as never });

    visual.update({
      type: 2, // VisualUpdateType.Data
      viewport: { width: 640, height: 400 },
      dataViews: [makeTableDataView("scatter_repel", [[1, 10], [2, 20], [3, 30]])]
    } as never);

    expect(renderingFinished).toHaveBeenCalledTimes(1);
    expect(el.querySelector(".ggbi-a11y-toggle")).toBeNull();

    const brushGroup = el.querySelector(".ggbi-brush-lasso");
    if (brushGroup) {
      expect(brushGroup.getAttribute("data-brush-active")).toBe("false");
    }

    const mark = el.querySelector(".ggbi-mark");
    expect(mark).not.toBeNull();
    expect(mark?.getAttribute("tabindex")).toBeNull();
    mark?.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    mark?.dispatchEvent(new MouseEvent("contextmenu", { bubbles: true }));
    el.querySelector("svg")?.dispatchEvent(new MouseEvent("click", { bubbles: true }));

    expect(selectionManager.select).not.toHaveBeenCalled();
    expect(selectionManager.clear).not.toHaveBeenCalled();
    expect(selectionManager.showContextMenu).not.toHaveBeenCalled();

    // Direct controller & brush checks
    const ctrl = new InteractivityController(selectionManager as never, undefined, host as never);
    ctrl.setAllowInteractions(false);
    const noop = vi.fn();
    ctrl.select(makeSelectionId("a") as never, false, noop);
    ctrl.selectMany([makeSelectionId("a") as never, makeSelectionId("b") as never], true, noop);
    ctrl.clear(noop);
    ctrl.showContextMenu(null, { x: 10, y: 10 });
    expect(selectionManager.select).not.toHaveBeenCalled();
    expect(selectionManager.clear).not.toHaveBeenCalled();
    expect(selectionManager.showContextMenu).not.toHaveBeenCalled();

    const g = document.createElementNS("http://www.w3.org/2000/svg", "g");
    const brushEl = attachBrushLasso(
      g,
      { x: 0, y: 0, width: 100, height: 100 },
      [],
      ctrl.createRenderCallbacks(noop)
    );
    expect(brushEl.getAttribute("data-brush-active")).toBe("false");
    expect(brushEl.querySelector(".overlay")).toBeNull();
  });

  it("reuses cached rows on VisualUpdateType.Resize (type=4) and remaps on Data (type=2)", () => {
    const { host, renderingFinished } = createHost();
    const el = document.createElement("div");
    const visual = new Visual({ element: el, host: host as never });

    visual.update({
      type: 2, // Data
      viewport: { width: 500, height: 320 },
      dataViews: [makeTableDataView("scatter_repel", [[1, 10], [2, 20], [3, 30]])]
    } as never);
    expect(el.querySelectorAll(".ggbi-mark").length).toBeGreaterThanOrEqual(3);

    // Resize without Data flag passes empty dataViews — must retain cached 3 marks
    visual.update({
      type: 4, // Resize
      viewport: { width: 800, height: 500 },
      dataViews: []
    } as never);
    expect(renderingFinished).toHaveBeenCalledTimes(2);
    const svg = el.querySelector("svg");
    expect(svg?.getAttribute("width")).toBe("800");
    expect(el.querySelectorAll(".ggbi-mark").length).toBeGreaterThanOrEqual(3);

    // Data update with 1 new row updates marks
    visual.update({
      type: 2, // Data
      viewport: { width: 800, height: 500 },
      dataViews: [makeTableDataView("scatter_repel", [[1, 10], [2, 20], [3, 30], [4, 40]])]
    } as never);
    expect(el.querySelectorAll(".ggbi-mark").length).toBeGreaterThanOrEqual(4);
  });

  it("dynamically hides irrelevant Format Pane cards per preset", () => {
    const model = new VisualFormattingSettingsModel();

    model.applyPresetVisibility("scatter_repel");
    expect(model.repelConfigCard.visible).toBe(true);
    expect(model.spcConfigCard.visible).toBe(false);
    expect(model.qualityV4ConfigCard.visible).toBe(false);
    expect(model.clinicalV4ConfigCard.visible).toBe(false);

    model.applyPresetVisibility("spc_control_suite");
    expect(model.spcConfigCard.visible).toBe(true);
    expect(model.repelConfigCard.visible).toBe(true);
    expect(model.clinicalConfigCard.visible).toBe(false);
    expect(model.qualityV4ConfigCard.visible).toBe(false);

    model.applyPresetVisibility("competing_risks_rmst");
    expect(model.clinicalV4ConfigCard.visible).toBe(true);
    expect(model.spcConfigCard.visible).toBe(false);

    model.applyPresetVisibility("process_capability");
    expect(model.qualityV4ConfigCard.visible).toBe(true);
    expect(model.clinicalV4ConfigCard.visible).toBe(false);

    model.applyPresetVisibility("pca_umap_biplot");
    expect(model.analyticsConfigCard.visible).toBe(true);
    expect(model.spcConfigCard.visible).toBe(false);

    // Always-visible cards remain visible across all presets
    expect(model.chartConfigCard.visible).toBe(true);
    expect(model.facetConfigCard.visible).toBe(true);
    expect(model.accessibilityConfigCard.visible).toBe(true);
    expect(model.dataReductionCard.visible).toBe(true);
  });

  it("localizes Format Pane card titles via ILocalizationManager", () => {
    const { host } = createHost({
      localizedStrings: {
        Visual_Grammar_Theme: "Grammatik & Design",
        Visual_Stats_Transforms: "Statistische Transformationen",
        Visual_Facet_Layout: "Facetten-Layout",
        Visual_Clinical_V4: "Klinik & Biostatistik v4 (Reguliert)",
        Visual_Analytics_Interactivity: "Analysen & Interaktivität",
        Visual_Accessibility: "Barrierefreiheit (WCAG 2.2 AA)",
        Visual_Data_Reduction: "Datenreduktion & Canvas2D"
      }
    });
    const el = document.createElement("div");
    const visual = new Visual({ element: el, host: host as never });
    const fm = visual.getFormattingModel();
    const titles = new Map(fm.cards.map((c) => [c.uid, c.displayName]));
    expect(titles.get("chartConfig-card")).toBe("Grammatik & Design");
    expect(titles.get("statsConfig-card")).toBe("Statistische Transformationen");
    expect(titles.get("facetConfig-card")).toBe("Facetten-Layout");
    expect(titles.get("analyticsConfig-card")).toBe("Analysen & Interaktivität");
    expect(titles.get("accessibility-card")).toBe("Barrierefreiheit (WCAG 2.2 AA)");
    expect(titles.get("dataReductionConfig-card")).toBe("Datenreduktion & Canvas2D");

    // Verify Clinical v4 card title is localized when a Clinical v4 preset is active
    visual.update({
      type: 2,
      viewport: { width: 640, height: 400 },
      dataViews: [makeTableDataView("competing_risks_rmst", [[1, 1], [2, 0]])]
    } as never);
    const fmV4 = visual.getFormattingModel();
    const titlesV4 = new Map(fmV4.cards.map((c) => [c.uid, c.displayName]));
    expect(titlesV4.get("clinicalV4-card")).toBe("Klinik & Biostatistik v4 (Reguliert)");
  });

  it("formats Power BI dynamic format strings safely without eval", () => {
    expect(formatPbiValue(1234.5, "$#,##0.00")).toBe("$1,234.50");
    expect(formatPbiValue(-42.1, "S$#,##0.0")).toBe("-S$42.1");
    expect(formatPbiValue(0.256, "0.0%")).toBe("25.6%");
    expect(formatPbiValue(98765, "#,##0")).toBe("98,765");
    expect(formatPbiValue(0.00123, "0.00E+00")).toBe("1.23e-3");
    expect(formatPbiValue(null, "$#,##0.00")).toBe("—");
    expect(formatPbiValue(3.14159)).toBe("3.14");
  });

  it("renders preset-specific Quick-Start field guidance on the Landing Page safely", () => {
    const { host, selectionManager } = createHost();
    const ctrl = new InteractivityController(selectionManager as never, undefined, host as never);
    const container = document.createElement("div");
    ctrl.renderLandingPage(container, undefined, "kaplan_meier");
    expect(container.querySelector(".ggbi-landing-hint")?.textContent).toContain("kaplan_meier");
    expect(container.querySelector(".ggbi-landing-hint")?.textContent).toContain("event 0/1");
  });
});
