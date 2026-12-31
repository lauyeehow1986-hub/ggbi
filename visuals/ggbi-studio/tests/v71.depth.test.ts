// @vitest-environment jsdom
import { DEFAULT_GG_SPEC, DEFAULT_GG_STYLING_CONFIG, type GGDataRow } from "@ggbi/core";
import { afterEach, describe, expect, it, vi } from "vitest";
import { InteractivityController } from "../src/interactivity";
import { renderChart } from "../src/renderers/index";
import {
  buildColorScaleFn,
  buildNumericTicks,
  parseAnnotationsJson,
  sortCategoryEntries
} from "../src/renderers/svgHelpers";
import { resolveTheme } from "@ggbi/core";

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

describe("v7.1 universal depth & UX sweep", () => {
  it("sortCategoryEntries handles alpha_asc, alpha_desc, value_desc, value_asc, and data order", () => {
    const items = [
      { name: "Beta", v: 10 },
      { name: "Alpha", v: 30 },
      { name: "Gamma", v: 20 }
    ];
    expect(sortCategoryEntries(items, (d) => d.name, (d) => d.v, "data").map((d) => d.name)).toEqual([
      "Beta",
      "Alpha",
      "Gamma"
    ]);
    expect(sortCategoryEntries(items, (d) => d.name, (d) => d.v, "alpha_asc").map((d) => d.name)).toEqual([
      "Alpha",
      "Beta",
      "Gamma"
    ]);
    expect(sortCategoryEntries(items, (d) => d.name, (d) => d.v, "alpha_desc").map((d) => d.name)).toEqual([
      "Gamma",
      "Beta",
      "Alpha"
    ]);
    expect(sortCategoryEntries(items, (d) => d.name, (d) => d.v, "value_desc").map((d) => d.name)).toEqual([
      "Alpha",
      "Gamma",
      "Beta"
    ]);
    expect(sortCategoryEntries(items, (d) => d.name, (d) => d.v, "value_asc").map((d) => d.name)).toEqual([
      "Beta",
      "Gamma",
      "Alpha"
    ]);
  });

  it("buildColorScaleFn passes through DAX hex colors directly when >=80% are valid hex", () => {
    const theme = resolveTheme("minimal");
    const scale = buildColorScaleFn("viridis", ["#D55E00", "#0072B2", "#009E73"], theme);
    expect(scale.isContinuous).toBe(false);
    expect(scale.getColor("#D55E00")).toBe("#D55E00");
    expect(scale.getColor("#0072B2")).toBe("#0072B2");
    expect(scale.getColor("invalid")).toBe(theme.textMuted);
  });

  it("buildNumericTicks formats tick labels with Power BI format strings", () => {
    const fakeScale = {
      scale: (v: number) => v,
      ticks: () => [0, 50, 100]
    };
    const ticks = buildNumericTicks(fakeScale, 400, 2, "$#,##0");
    expect(ticks.map((t) => t.label)).toEqual(["$0", "$50", "$100"]);
  });

  it("parseAnnotationsJson safely parses valid items and ignores malformed JSON", () => {
    expect(parseAnnotationsJson("{bad json")).toEqual([]);
    expect(parseAnnotationsJson("[]")).toEqual([]);
    const parsed = parseAnnotationsJson(
      JSON.stringify([
        { x: 2, y: 15, text: "Launch Event", color: "#D55E00" },
        { x: "nan", y: 5, text: "Drop me" },
        { x: 4, y: 20, text: "" }
      ])
    );
    expect(parsed).toEqual([{ x: 2, y: 15, text: "Launch Event", color: "#D55E00" }]);
  });

  it("renders data-bound ggrepel-ts annotations and formatted Power BI tooltips on scatter_repel", () => {
    const div = document.createElement("div");
    const callbacks = makeCallbacks();
    renderChart({
      container: div,
      viewport: { width: 800, height: 500 },
      rows: [
        row(0, { x: 1, y: 1000, label: "P1" }),
        row(1, { x: 2, y: 2500, label: "P2" }),
        row(2, { x: 3, y: 4000, label: "P3" })
      ],
      spec: {
        ...DEFAULT_GG_SPEC,
        preset: "scatter_repel",
        styling: {
          ...DEFAULT_GG_STYLING_CONFIG,
          refLineY: 2000,
          refLineYLabel: "Target",
          annotationsJson: JSON.stringify([{ x: 2, y: 2500, text: "Peak Promo", color: "#0072B2" }])
        }
      },
      columnLabels: { x: "Month", y: "Revenue" },
      columnFormats: { y: "$#,##0" },
      callbacks
    });
    expect(div.querySelectorAll(".ggbi-annotation-anchor")).toHaveLength(1);
    expect(div.textContent).toContain("Peak Promo");
    expect(div.textContent).toContain("$2,000");

    const dot = div.querySelector(".ggbi-mark");
    expect(dot).not.toBeNull();
    dot!.dispatchEvent(new Event("pointerenter"));
    expect(callbacks.onTooltipShow).toHaveBeenCalledTimes(1);
    const payload = callbacks.onTooltipShow.mock.calls[0][0];
    expect(payload.items.some((it: { value: string }) => it.value.includes("$"))).toBe(true);
  });

  it("InteractivityController.mountFieldGuideDrawer renders bound checkmarks and switches presets", () => {
    const div = document.createElement("div");
    const ctrl = new InteractivityController({} as never);
    const onSwitch = vi.fn();
    ctrl.mountFieldGuideDrawer(
      div,
      "scatter_repel",
      { x: "log2FC", y: "negLog10P", color: "reg" },
      undefined,
      onSwitch
    );
    const btn = div.querySelector("[data-ggbi-guide-toggle='true']") as HTMLButtonElement;
    expect(btn).not.toBeNull();
    btn.click();
    const drawer = div.querySelector(".ggbi-guide-drawer") as HTMLDivElement;
    expect(drawer.hidden).toBe(false);
    expect(drawer.textContent).toContain("X: log2FC");
    expect(drawer.textContent).toContain("Y: negLog10P");
    const switchBtn = drawer.querySelector("[data-quick-preset]") as HTMLButtonElement;
    expect(switchBtn).not.toBeNull();
    switchBtn.click();
    expect(onSwitch).toHaveBeenCalledTimes(1);
  });

  it("parallel_coords and pdp_ice_plot switch to Hybrid Canvas2D above canvasThreshold", () => {
    const origGetContext = HTMLCanvasElement.prototype.getContext;
    const mockCtx = {
      save: vi.fn(),
      restore: vi.fn(),
      beginPath: vi.fn(),
      rect: vi.fn(),
      clip: vi.fn(),
      moveTo: vi.fn(),
      lineTo: vi.fn(),
      stroke: vi.fn(),
      clearRect: vi.fn(),
      scale: vi.fn(),
      setTransform: vi.fn(),
      lineWidth: 1,
      globalAlpha: 1,
      strokeStyle: ""
    };
    HTMLCanvasElement.prototype.getContext = vi.fn(() => mockCtx) as unknown as typeof HTMLCanvasElement.prototype.getContext;
    try {
      const pcDiv = document.createElement("div");
      const pcRows: GGDataRow<string>[] = [];
      let idx = 0;
      for (let i = 0; i < 6; i++) {
        for (const dim of ["D1", "D2", "D3"]) {
          pcRows.push(row(idx++, { x: dim, y: i + dim.charCodeAt(1), label: `Obs${i}`, color: i % 2 ? "A" : "B" }));
        }
      }
      const pcRes = renderChart({
        container: pcDiv,
        viewport: { width: 800, height: 500 },
        rows: pcRows,
        spec: { ...DEFAULT_GG_SPEC, preset: "parallel_coords" },
        columnLabels: { x: "Dim", y: "Val", label: "Obs", color: "Grp" },
        canvasThreshold: 5,
        callbacks: makeCallbacks()
      });
      expect(pcRes.renderMode).toBe("hybrid_canvas");
      expect(pcDiv.querySelector("canvas")).not.toBeNull();
      expect(mockCtx.stroke).toHaveBeenCalled();

      const pdpDiv = document.createElement("div");
      const pdpRows: GGDataRow<string>[] = [];
      idx = 0;
      for (let i = 0; i < 5; i++) {
        for (let x = 0; x < 4; x++) {
          pdpRows.push(row(idx++, { x, y: i * 0.2 + x * 0.5, color: `Inst${i}` }));
        }
      }
      const pdpRes = renderChart({
        container: pdpDiv,
        viewport: { width: 800, height: 500 },
        rows: pdpRows,
        spec: { ...DEFAULT_GG_SPEC, preset: "pdp_ice_plot" },
        columnLabels: { x: "Feature", y: "Pred", color: "Instance" },
        canvasThreshold: 5,
        callbacks: makeCallbacks()
      });
      expect(pdpRes.renderMode).toBe("hybrid_canvas");
      expect(pdpDiv.querySelector("canvas")).not.toBeNull();
    } finally {
      HTMLCanvasElement.prototype.getContext = origGetContext;
    }
  });

  it("drawValueDataLabels activates across v5-v7 renderers when showDataLabels is true", () => {
    for (const [preset, rows] of [
      [
        "funnel_conversion",
        [
          row(0, { x: "Visit", y: 1000 }),
          row(1, { x: "Lead", y: 400 }),
          row(2, { x: "Close", y: 100 })
        ]
      ],
      [
        "mmm_saturation_curve",
        [
          row(0, { x: 10, y: 100, color: "Search" }),
          row(1, { x: 50, y: 300, color: "Search" }),
          row(2, { x: 100, y: 450, color: "Search" }),
          row(3, { x: 200, y: 550, color: "Search" })
        ]
      ]
    ] as Array<[GGDataRow<string>["x"] extends never ? never : typeof DEFAULT_GG_SPEC.preset, GGDataRow<string>[]]>) {
      const div = document.createElement("div");
      renderChart({
        container: div,
        viewport: { width: 800, height: 500 },
        rows,
        spec: {
          ...DEFAULT_GG_SPEC,
          preset,
          styling: { ...DEFAULT_GG_STYLING_CONFIG, showDataLabels: true }
        },
        columnLabels: { x: "X", y: "Y", color: "Grp" },
        callbacks: makeCallbacks()
      });
      expect(div.querySelectorAll(".ggbi-data-label").length).toBeGreaterThan(0);
    }
  });
});
