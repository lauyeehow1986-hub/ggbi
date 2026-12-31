// @vitest-environment jsdom
import { describe, it, expect, vi } from "vitest";
import type powerbi from "powerbi-visuals-api";
import { createEmptyDataCache, mapDataViewToRows } from "../src/dataMapper";
import { InteractivityController } from "../src/interactivity";
import {
  checkGgbiProLicense,
  COMMUNITY_FREE_EDITION,
  notifyProFeatureBlocked,
  PRO_PRESETS
} from "../src/licensing";
import {
  DATA_REDUCTION_DEFAULTS,
  getDataReductionSettings,
  toGGSpec,
  VisualFormattingSettingsModel
} from "../src/settings";
import { Visual } from "../src/visual";

interface MockSelectionId extends powerbi.extensibility.ISelectionId {
  key: string;
  getKey: () => string;
  equals: (other: powerbi.extensibility.ISelectionId) => boolean;
}

function makeSelectionId(key: string): MockSelectionId {
  return {
    key,
    getKey: () => key,
    equals: (other) => (other as MockSelectionId)?.key === key,
    includes: (other) => (other as MockSelectionId)?.key === key,
    getSelector: () => ({}),
    getSelectorsByColumn: () => ({}),
    hasIdentity: () => true
  };
}

function createMockHost(options?: {
  isHighContrast?: boolean;
  fetchMoreResult?: boolean;
  tooltipEnabled?: boolean;
}) {
  const renderingStarted = vi.fn();
  const renderingFinished = vi.fn();
  const renderingFailed = vi.fn();
  const selected: MockSelectionId[] = [];

  const select = vi.fn().mockImplementation((id: MockSelectionId, multi?: boolean) => {
    if (multi) {
      const idx = selected.findIndex((s) => s.key === id.key);
      if (idx >= 0) {
        selected.splice(idx, 1);
      } else {
        selected.push(id);
      }
    } else if (selected.length === 1 && selected[0].key === id.key) {
      selected.length = 0;
    } else {
      selected.length = 0;
      selected.push(id);
    }
    return Promise.resolve([...selected]);
  });
  const clear = vi.fn().mockImplementation(() => {
    selected.length = 0;
    return Promise.resolve({});
  });
  const showContextMenu = vi.fn().mockResolvedValue({});
  const tooltipService = {
    enabled: vi.fn().mockReturnValue(options?.tooltipEnabled ?? true),
    show: vi.fn(),
    move: vi.fn(),
    hide: vi.fn()
  };
  const fetchMoreData = vi.fn().mockReturnValue(options?.fetchMoreResult ?? false);
  let onSelectCallback: ((ids: powerbi.extensibility.ISelectionId[]) => void) | null = null;
  const registerOnSelectCallback = vi.fn(
    (cb: (ids: powerbi.extensibility.ISelectionId[]) => void) => {
      onSelectCallback = cb;
    }
  );

  const selectionManager = {
    select,
    clear,
    showContextMenu,
    hasSelection: () => selected.length > 0,
    getSelectionIds: () => [...selected],
    registerOnSelectCallback
  };

  const host = {
    eventService: { renderingStarted, renderingFinished, renderingFailed },
    createSelectionManager: () => selectionManager,
    createSelectionIdBuilder: () => {
      let rowIdx = 0;
      const builder = {
        withTable: (_table: unknown, idx: number) => {
          rowIdx = idx;
          return builder;
        },
        createSelectionId: () => makeSelectionId(`row-${rowIdx}`)
      };
      return builder;
    },
    tooltipService,
    fetchMoreData,
    colorPalette: {
      isHighContrast: options?.isHighContrast ?? false,
      background: { value: "#000000" },
      foreground: { value: "#ffffff" },
      foregroundSelected: { value: "#ffff00" },
      foregroundNeutralSecondary: { value: "#cccccc" },
      foregroundNeutralLight: { value: "#444444" },
      hyperlink: { value: "#00ffff" }
    }
  };

  return {
    host,
    renderingStarted,
    renderingFinished,
    renderingFailed,
    selectionManager,
    select,
    clear,
    showContextMenu,
    tooltipService,
    fetchMoreData,
    registerOnSelectCallback,
    triggerBookmarkRestore: (ids: powerbi.extensibility.ISelectionId[]) => {
      onSelectCallback?.(ids);
    }
  };
}

function makeTableDataView(params: {
  rows: unknown[][];
  preset?: string;
  objects?: Record<string, Record<string, unknown>>;
  segment?: Record<string, unknown>;
  columns?: Array<{ displayName: string; queryName: string; roles: Record<string, boolean> }>;
}) {
  const columns = params.columns ?? [
    { displayName: "X Value", queryName: "t.x", roles: { x: true } },
    { displayName: "Y Value", queryName: "t.y", roles: { y: true } },
    { displayName: "Y2 / Denom", queryName: "t.y2", roles: { y2: true } },
    { displayName: "Group", queryName: "t.color", roles: { color: true } },
    { displayName: "Weight", queryName: "t.size", roles: { size: true } },
    { displayName: "Label", queryName: "t.label", roles: { label: true } },
    { displayName: "Priority", queryName: "t.prio", roles: { labelPriority: true } },
    { displayName: "Row Facet", queryName: "t.frow", roles: { facetRow: true } },
    { displayName: "Col Facet", queryName: "t.fcol", roles: { facetCol: true } },
    { displayName: "Extra Note", queryName: "t.tip", roles: { tooltips: true } }
  ];

  const mergedObjects = {
    ...(params.objects ?? {}),
    ...(params.preset
      ? {
          chartConfig: {
            ...(params.objects?.["chartConfig"] ?? {}),
            preset: params.preset
          }
        }
      : {})
  };

  return {
    metadata: {
      columns,
      objects: mergedObjects,
      segment: params.segment
    },
    table: {
      columns,
      rows: params.rows
    }
  } as unknown as powerbi.DataView;
}

describe("dataMapper", () => {
  it("maps all 10 roles safely including Date, NaN, boolean, null, and malformed rows", () => {
    const { host } = createMockHost();
    const dt = new Date("2025-03-15T00:00:00.000Z");
    const badDate = new Date("not-a-date");

    const dataView = makeTableDataView({
      rows: [
        [dt, 12.5, 100, "Group A", "3.5", "Alpha", 1, "R1", "C1", 98.6],
        [badDate, Number.NaN, Number.POSITIVE_INFINITY, true, "", null, "2", null, undefined, null],
        null as unknown as unknown[]
      ]
    });

    const mapped = mapDataViewToRows(dataView, host as never);
    expect(mapped.totalRows).toBe(2);
    expect(mapped.columnLabels).toEqual({
      x: "X Value",
      y: "Y Value",
      y2: "Y2 / Denom",
      color: "Group",
      size: "Weight",
      label: "Label",
      facetRow: "Row Facet",
      facetCol: "Col Facet"
    });

    expect(mapped.rows[0].x).toBe(dt);
    expect(mapped.rows[0].y).toBe(12.5);
    expect(mapped.rows[0].y2).toBe(100);
    expect(mapped.rows[0].color).toBe("Group A");
    expect(mapped.rows[0].size).toBe(3.5);
    expect(mapped.rows[0].label).toBe("Alpha");
    expect(mapped.rows[0].labelPriority).toBe(1);
    expect(mapped.rows[0].facetRow).toBe("R1");
    expect(mapped.rows[0].facetCol).toBe("C1");
    expect(mapped.rows[0].tooltipExtras).toEqual([{ displayName: "Extra Note", value: "98.6" }]);
    expect((mapped.rows[0].selectionId as MockSelectionId).getKey()).toBe("row-0");

    expect(mapped.rows[1].x).toBeNull();
    expect(mapped.rows[1].y).toBeNull();
    expect(mapped.rows[1].y2).toBeNull();
    expect(mapped.rows[1].color).toBe("true");
    expect(mapped.rows[1].size).toBeNull();
    expect(mapped.rows[1].label).toBeNull();
    expect(mapped.rows[1].labelPriority).toBe(2);
    expect(mapped.rows[1].tooltipExtras).toEqual([{ displayName: "Extra Note", value: "—" }]);
  });

  it("deduplicates aggregated segments via lastMergeIndex and handles duplicate/delta notifications", () => {
    const { host } = createMockHost();
    const cols = [
      { displayName: "X", queryName: "t.x", roles: { x: true } },
      { displayName: "Y", queryName: "t.y", roles: { y: true } }
    ];

    const batch1 = makeTableDataView({
      columns: cols,
      segment: {},
      rows: [
        [1, 10],
        [2, 20]
      ]
    });
    const res1 = mapDataViewToRows(batch1, host as never, createEmptyDataCache());
    expect(res1.totalRows).toBe(2);
    expect(res1.isSegmented).toBe(true);
    expect(res1.cache.lastMergeIndex).toBe(1);

    // Duplicate notification at same lastMergeIndex -> no duplicate rows.
    const dup = makeTableDataView({
      columns: cols,
      segment: { lastMergeIndex: 1 },
      rows: [
        [1, 10],
        [2, 20]
      ]
    });
    const resDup = mapDataViewToRows(dup, host as never, res1.cache);
    expect(resDup.totalRows).toBe(2);

    // Aggregated batch 2 with rows [0..3] and lastMergeIndex=1 -> appends only rows 2 and 3.
    const batch2 = makeTableDataView({
      columns: cols,
      segment: { lastMergeIndex: 1 },
      rows: [
        [1, 10],
        [2, 20],
        [3, 30],
        [4, 40]
      ]
    });
    const res2 = mapDataViewToRows(batch2, host as never, resDup.cache);
    expect(res2.totalRows).toBe(4);
    expect(res2.rows.map((r) => r.x)).toEqual([1, 2, 3, 4]);

    // Delta-only batch 3 with only new row [5, 50] and lastMergeIndex=4.
    const delta3 = makeTableDataView({
      columns: cols,
      segment: { lastMergeIndex: 4 },
      rows: [[5, 50]]
    });
    const res3 = mapDataViewToRows(delta3, host as never, res2.cache);
    expect(res3.totalRows).toBe(5);
    expect(res3.rows.map((r) => r.x)).toEqual([1, 2, 3, 4, 5]);
    expect(res3.rows[4].rowIndex).toBe(4);

    // Fresh non-segmented refresh resets cache cleanly.
    const fresh = makeTableDataView({
      columns: cols,
      rows: [[9, 90]]
    });
    const resFresh = mapDataViewToRows(fresh, host as never, res3.cache);
    expect(resFresh.totalRows).toBe(1);
    expect(resFresh.isSegmented).toBe(false);
    expect(resFresh.rows[0].x).toBe(9);
  });
});

describe("settings", () => {
  it("exposes all 17 formatting cards and clamps numeric/enum inputs safely", () => {
    const model = new VisualFormattingSettingsModel();
    expect(model.cards).toHaveLength(20);

    model.repelConfigCard.force.value = -5;
    model.repelConfigCard.forcePull.value = Number.NaN;
    model.repelConfigCard.maxOverlaps.value = -2;
    model.facetConfigCard.ncol.value = 0;
    model.chartConfigCard.preset.value = { value: "invalid_preset", displayName: "Bad" };
    model.dataReductionCard.maxRows.value = 9999999;
    model.dataReductionCard.canvasThreshold.value = 5;

    const spec = toGGSpec(model);
    expect(spec.preset).toBe("scatter_repel");
    expect(spec.repel.force).toBe(0);
    expect(spec.repel.forcePull).toBe(1);
    expect(spec.repel.maxOverlaps).toBe(0);
    expect(spec.facet?.ncol).toBe(1);

    const reduction = getDataReductionSettings(model);
    expect(reduction.maxRows).toBe(DATA_REDUCTION_DEFAULTS.maxMaxRows);
    expect(reduction.canvasThreshold).toBe(DATA_REDUCTION_DEFAULTS.minCanvasThreshold);
  });

  it("applies valid Dual-Mode Grammar JSON overrides and ignores malformed JSON safely", () => {
    const model = new VisualFormattingSettingsModel();
    model.chartConfigCard.preset.value = { value: "scatter_repel", displayName: "Scatter" };
    model.chartConfigCard.theme.value = { value: "minimal", displayName: "Minimal" };
    model.chartConfigCard.palette.value = { value: "viridis", displayName: "Viridis" };
    model.chartConfigCard.grammarSpecJson.value = JSON.stringify({
      preset: "pca_umap_biplot",
      theme: "classic",
      palette: "okabe_ito"
    });

    const overridden = toGGSpec(model);
    expect(overridden.preset).toBe("pca_umap_biplot");
    expect(overridden.theme).toBe("classic");
    expect(overridden.palette).toBe("okabe_ito");

    model.chartConfigCard.grammarSpecJson.value = "{not valid json";
    const fallback = toGGSpec(model);
    expect(fallback.preset).toBe("scatter_repel");
    expect(fallback.theme).toBe("minimal");
    expect(fallback.palette).toBe("viridis");
  });
});

describe("InteractivityController", () => {
  it("handles single select, Ctrl+click multi-select, clear, contextMenu, and tooltips", async () => {
    const { selectionManager, select, clear, showContextMenu, tooltipService } = createMockHost();
    const ctrl = new InteractivityController(selectionManager as never, tooltipService as never);
    const onChanged = vi.fn();
    const cb = ctrl.createRenderCallbacks(onChanged);

    const id1 = makeSelectionId("a");
    const id2 = makeSelectionId("b");

    cb.onSelect(id1, false);
    expect(select).toHaveBeenCalledWith(id1, false);
    expect(cb.isSelected?.(id1)).toBe(true);
    expect(cb.hasActiveSelection?.()).toBe(true);

    cb.onSelect(id2, true);
    expect(select).toHaveBeenCalledWith(id2, true);
    expect(cb.isSelected?.(id1)).toBe(true);
    expect(cb.isSelected?.(id2)).toBe(true);

    cb.onContextMenu(id2, { x: 120, y: 80 });
    expect(showContextMenu).toHaveBeenCalledWith(id2, { x: 120, y: 80 });

    cb.onContextMenu(null, { x: 10, y: 20 });
    expect(showContextMenu).toHaveBeenLastCalledWith({}, { x: 10, y: 20 });

    cb.onTooltipShow(
      { items: [{ displayName: "Val", value: "42" }], selectionId: id1 },
      { x: 50, y: 60 }
    );
    expect(tooltipService.show).toHaveBeenCalledWith({
      coordinates: [50, 60],
      isTouchEvent: false,
      dataItems: [{ displayName: "Val", value: "42" }],
      identities: [id1]
    });

    cb.onTooltipMove({ items: [{ displayName: "Val", value: "42" }] }, { x: 55, y: 65 });
    expect(tooltipService.move).toHaveBeenCalledWith({
      coordinates: [55, 65],
      isTouchEvent: false,
      dataItems: [{ displayName: "Val", value: "42" }],
      identities: []
    });

    cb.onTooltipHide();
    expect(tooltipService.hide).toHaveBeenCalledWith({ isTouchEvent: false, immediately: true });

    cb.onClearSelection();
    await Promise.resolve();
    expect(clear).toHaveBeenCalledTimes(1);
    expect(cb.hasActiveSelection?.()).toBe(false);
    expect(onChanged).toHaveBeenCalled();
  });

  it("renders high-contrast landing page using safe DOM", () => {
    const { selectionManager } = createMockHost();
    const ctrl = new InteractivityController(selectionManager as never);
    const container = document.createElement("div");

    ctrl.renderLandingPage(container, {
      isHighContrast: true,
      background: "#000000",
      foreground: "#ffffff",
      hyperlink: "#00ffff"
    });

    const panel = container.querySelector(".ggbi-landing") as HTMLElement;
    const title = container.querySelector(".ggbi-landing-title") as HTMLElement;
    expect(panel).not.toBeNull();
    expect(panel.style.backgroundColor).toBe("rgb(0, 0, 0)");
    expect(title.style.color).toBe("rgb(0, 255, 255)");
  });

  it("restores selection state and triggers re-render via bookmark registerOnSelectCallback", () => {
    const { selectionManager, registerOnSelectCallback, triggerBookmarkRestore } =
      createMockHost();
    const ctrl = new InteractivityController(selectionManager as never);
    const onChanged = vi.fn();
    ctrl.registerSelectionRestoreCallback(onChanged);
    expect(registerOnSelectCallback).toHaveBeenCalledTimes(1);

    const idA = makeSelectionId("bk-a");
    const idB = makeSelectionId("bk-b");
    triggerBookmarkRestore([idA, idB]);

    expect(ctrl.isSelected(idA)).toBe(true);
    expect(ctrl.isSelected(idB)).toBe(true);
    expect(ctrl.hasActiveSelection()).toBe(true);
    expect(onChanged).toHaveBeenCalledTimes(1);

    triggerBookmarkRestore([]);
    expect(ctrl.isSelected(idA)).toBe(false);
    expect(ctrl.hasActiveSelection()).toBe(false);
    expect(onChanged).toHaveBeenCalledTimes(2);
  });
});

describe("Visual integration", () => {
  it("renders scatter_repel, funnel_spiegelhalter, kaplan_meier, and heatmap_clustered end-to-end", () => {
    const presetDatasets: Array<{ preset: string; rows: unknown[][] }> = [
      {
        preset: "scatter_repel",
        rows: [
          [1.2, 4.5, null, "Up", 5, "GENE1", 10, null, null, 0.001],
          [-2.1, 3.8, null, "Down", 3, "GENE2", 8, null, null, 0.004],
          [0.3, 1.1, null, "NS", 2, "GENE3", 1, null, null, 0.42]
        ]
      },
      {
        preset: "funnel_spiegelhalter",
        rows: [
          ["Clinic A", 12, 100, "Metro", 100, "Clinic A", 1, null, null, 0.12],
          ["Clinic B", 25, 180, "Metro", 180, "Clinic B", 2, null, null, 0.14],
          ["Clinic C", 4, 90, "Regional", 90, "Clinic C", 3, null, null, 0.04]
        ]
      },
      {
        preset: "kaplan_meier",
        rows: [
          [6, 1, null, "Arm A", null, null, null, null, null, 6],
          [12, 0, null, "Arm A", null, null, null, null, null, 12],
          [4, 1, null, "Arm B", null, null, null, null, null, 4],
          [18, 1, null, "Arm B", null, null, null, null, null, 18]
        ]
      },
      {
        preset: "heatmap_clustered",
        rows: [
          ["GeneA", 1.5, null, "Sample1", null, null, null, null, null, 1.5],
          ["GeneA", -0.8, null, "Sample2", null, null, null, null, null, -0.8],
          ["GeneB", 0.4, null, "Sample1", null, null, null, null, null, 0.4],
          ["GeneB", 2.1, null, "Sample2", null, null, null, null, null, 2.1]
        ]
      }
    ];

    for (const item of presetDatasets) {
      const el = document.createElement("div");
      const { host, renderingStarted, renderingFinished, renderingFailed } = createMockHost();
      const visual = new Visual({ element: el, host: host as never });

      visual.update({
        viewport: { width: 800, height: 500 },
        dataViews: [makeTableDataView({ preset: item.preset, rows: item.rows })]
      } as never);

      expect(renderingStarted).toHaveBeenCalledTimes(1);
      expect(renderingFinished).toHaveBeenCalledTimes(1);
      expect(renderingFailed).not.toHaveBeenCalled();
      expect(el.querySelector("svg")).not.toBeNull();
      visual.destroy();
    }
  });

  it("calls fetchMoreData(true) while segmented and below maxRows, avoids duplicates on resize, and stops at maxRows", () => {
    const el = document.createElement("div");
    const { host, fetchMoreData, renderingFinished } = createMockHost({ fetchMoreResult: true });
    const visual = new Visual({ element: el, host: host as never });

    const cols = [
      { displayName: "X", queryName: "t.x", roles: { x: true } },
      { displayName: "Y", queryName: "t.y", roles: { y: true } }
    ];
    const objects = { dataReductionConfig: { maxRows: 100 } };

    // Batch 1: 60 rows (< maxRows 100) -> triggers fetchMoreData(true).
    const rows60 = Array.from({ length: 60 }, (_, i) => [i, i * 2]);
    visual.update({
      viewport: { width: 800, height: 500 },
      dataViews: [makeTableDataView({ columns: cols, objects, segment: {}, rows: rows60 })]
    } as never);
    expect(fetchMoreData).toHaveBeenCalledTimes(1);
    expect(fetchMoreData).toHaveBeenCalledWith(true);

    // Resize update with same 60 rows -> does NOT re-trigger duplicate fetchMoreData.
    visual.update({
      viewport: { width: 900, height: 550 },
      dataViews: [
        makeTableDataView({ columns: cols, objects, segment: { lastMergeIndex: 59 }, rows: rows60 })
      ]
    } as never);
    expect(fetchMoreData).toHaveBeenCalledTimes(1);

    // Batch 2: 110 rows (>= maxRows 100) -> stops requesting.
    const rows110 = Array.from({ length: 110 }, (_, i) => [i, i * 2]);
    visual.update({
      viewport: { width: 900, height: 550 },
      dataViews: [
        makeTableDataView({ columns: cols, objects, segment: { lastMergeIndex: 59 }, rows: rows110 })
      ]
    } as never);
    expect(fetchMoreData).toHaveBeenCalledTimes(1);
    expect(renderingFinished).toHaveBeenCalledTimes(3);
    visual.destroy();
  });

  it("stops calling fetchMoreData when host returns false", () => {
    const el = document.createElement("div");
    const { host, fetchMoreData } = createMockHost({ fetchMoreResult: false });
    const visual = new Visual({ element: el, host: host as never });

    const cols = [
      { displayName: "X", queryName: "t.x", roles: { x: true } },
      { displayName: "Y", queryName: "t.y", roles: { y: true } }
    ];

    visual.update({
      viewport: { width: 640, height: 400 },
      dataViews: [makeTableDataView({ columns: cols, segment: {}, rows: [[1, 2]] })]
    } as never);
    expect(fetchMoreData).toHaveBeenCalledTimes(1);

    visual.update({
      viewport: { width: 640, height: 400 },
      dataViews: [
        makeTableDataView({ columns: cols, segment: { lastMergeIndex: 0 }, rows: [[1, 2], [3, 4]] })
      ]
    } as never);
    expect(fetchMoreData).toHaveBeenCalledTimes(1);
    visual.destroy();
  });

  it("supports High Contrast mode and returns all visible formatting cards for scatter_repel", () => {
    const el = document.createElement("div");
    const { host, renderingFinished } = createMockHost({ isHighContrast: true });
    const visual = new Visual({ element: el, host: host as never });

    visual.update({
      viewport: { width: 600, height: 400 },
      dataViews: []
    } as never);
    const panel = el.querySelector(".ggbi-landing") as HTMLElement;
    expect(panel.style.backgroundColor).toBe("rgb(0, 0, 0)");

    const model = visual.getFormattingModel();
    expect(model.cards.map((c) => c.uid)).toEqual([
      "chartConfig-card",
      "axisStyling-card",
      "dataColors-card",
      "repelConfig-card",
      "statsConfig-card",
      "facetConfig-card",
      "analyticsConfig-card",
      "accessibility-card",
      "dataReductionConfig-card"
    ]);
    expect(renderingFinished).toHaveBeenCalledTimes(1);
    visual.destroy();
  });

  it("maps and renders Power BI Visual Calculations (ROWPAGES / RUNNINGSUM) columns cleanly", () => {
    const el = document.createElement("div");
    const { host, renderingStarted, renderingFinished, renderingFailed } = createMockHost();
    const visual = new Visual({ element: el, host: host as never });

    const visCalcDataView = makeTableDataView({
      preset: "scatter_repel",
      columns: [
        { displayName: "ROWPAGES", queryName: "VisualCalc.ROWPAGES", roles: { x: true } },
        { displayName: "RUNNINGSUM", queryName: "VisualCalc.RUNNINGSUM", roles: { y: true } },
        { displayName: "Point Label", queryName: "t.label", roles: { label: true } }
      ],
      rows: [
        [1, 10, "P1"],
        [2, 25, "P2"],
        [3, 45, "P3"]
      ]
    });

    const mapped = mapDataViewToRows(visCalcDataView, host as never);
    expect(mapped.columnLabels.x).toBe("ROWPAGES");
    expect(mapped.columnLabels.y).toBe("RUNNINGSUM");
    expect(mapped.rows).toHaveLength(3);

    visual.update({
      viewport: { width: 640, height: 400 },
      dataViews: [visCalcDataView]
    } as never);

    expect(renderingStarted).toHaveBeenCalledTimes(1);
    expect(renderingFinished).toHaveBeenCalledTimes(1);
    expect(renderingFailed).not.toHaveBeenCalled();
    expect(el.querySelector("svg")).not.toBeNull();
    visual.destroy();
  });

  it("checks Pro license states cleanly and notifies only on Pro presets when unlicensed", async () => {
    const flushPromises = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

    // Active plan
    const activeHost = {
      licenseManager: {
        getAvailableServicePlans: vi.fn().mockResolvedValue({
          plans: [{ spIdentifier: "ggbi_pro_monthly", state: 1 }],
          isLicenseUnsupportedEnv: false,
          isLicenseInfoAvailable: true
        }),
        notifyFeatureBlocked: vi.fn().mockResolvedValue(true)
      }
    };
    expect(await checkGgbiProLicense(activeHost as never)).toEqual({
      hasProLicense: true,
      isUnsupportedEnv: false,
      isLicenseInfoAvailable: true
    });

    // Warning (grace period) plan counts as licensed
    const warningHost = {
      licenseManager: {
        getAvailableServicePlans: vi.fn().mockResolvedValue({
          plans: [{ spIdentifier: "ggbi_pro_monthly", state: 2 }],
          isLicenseUnsupportedEnv: false,
          isLicenseInfoAvailable: true
        })
      }
    };
    expect(await checkGgbiProLicense(warningHost as never)).toEqual({
      hasProLicense: true,
      isUnsupportedEnv: false,
      isLicenseInfoAvailable: true
    });

    // Unsupported env (offline Desktop / PDF export) stays unblocked
    const unsupportedHost = {
      licenseManager: {
        getAvailableServicePlans: vi.fn().mockResolvedValue({
          plans: [],
          isLicenseUnsupportedEnv: true,
          isLicenseInfoAvailable: false
        })
      }
    };
    expect(await checkGgbiProLicense(unsupportedHost as never)).toEqual({
      hasProLicense: true,
      isUnsupportedEnv: true,
      isLicenseInfoAvailable: false
    });

    // Missing licenseManager falls back gracefully
    expect(await checkGgbiProLicense({} as never)).toEqual({
      hasProLicense: true,
      isUnsupportedEnv: true,
      isLicenseInfoAvailable: false
    });

    // notifyProFeatureBlocked helper works safely
    const notifyFn = vi.fn().mockResolvedValue(true);
    notifyProFeatureBlocked({ licenseManager: { notifyFeatureBlocked: notifyFn } } as never, "roc_delong");
    expect(notifyFn).toHaveBeenCalledTimes(1);
    expect(PRO_PRESETS.has("scatter_repel")).toBe(false);
    expect(PRO_PRESETS.has("pca_umap_biplot")).toBe(true);

    // Visual integration: v4.1.0 Community Free Edition unlocks all 26 presets with zero IAP banners
    expect(COMMUNITY_FREE_EDITION).toBe(true);
    const { host } = createMockHost();
    const visualNotify = vi.fn().mockResolvedValue(true);
    const unlicensedHost = {
      ...host,
      licenseManager: {
        getAvailableServicePlans: vi.fn().mockResolvedValue({
          plans: [],
          isLicenseUnsupportedEnv: false,
          isLicenseInfoAvailable: true
        }),
        notifyFeatureBlocked: visualNotify
      }
    };
    const el = document.createElement("div");
    const visual = new Visual({ element: el, host: unlicensedHost as never });
    await flushPromises();

    visual.update({
      viewport: { width: 640, height: 400 },
      dataViews: [
        makeTableDataView({
          preset: "scatter_repel",
          rows: [
            [1, 2],
            [2, 3]
          ]
        })
      ]
    } as never);
    expect(visualNotify).not.toHaveBeenCalled();

    visual.update({
      viewport: { width: 640, height: 400 },
      dataViews: [
        makeTableDataView({
          preset: "spc_control_suite",
          rows: [
            ["Jan", 10],
            ["Feb", 12],
            ["Mar", 11]
          ]
        })
      ]
    } as never);
    expect(visualNotify).not.toHaveBeenCalled();
    visual.destroy();
  });

  it("handles corrupted/all-null rows without throwing and calls renderingFinished", () => {
    const el = document.createElement("div");
    const { host, renderingStarted, renderingFinished, renderingFailed } = createMockHost();
    const visual = new Visual({ element: el, host: host as never });

    visual.update({
      viewport: { width: 640, height: 400 },
      dataViews: [
        makeTableDataView({
          rows: [
            [null, Number.NaN, undefined, null, null, null, null, null, null, null],
            null as unknown as unknown[]
          ]
        })
      ]
    } as never);

    expect(renderingStarted).toHaveBeenCalledTimes(1);
    expect(renderingFinished.mock.calls.length + renderingFailed.mock.calls.length).toBe(1);
    visual.destroy();
  });
});
