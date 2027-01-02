// @vitest-environment jsdom
import { DEFAULT_GG_SPEC, lttbDownsample, type GGDataRow } from "@ggbi/core";
import { describe, expect, it, vi } from "vitest";
import { mapDataViewToRows } from "../src/dataMapper";
import { renderChart } from "../src/renderers";

function makeMockHost() {
  return {
    createSelectionIdBuilder: () => {
      const builder = {
        withTable: () => builder,
        withCategory: () => builder,
        createSelectionId: () => ({
          key: "mock-id",
          getKey: () => "mock-id",
          equals: () => false
        })
      };
      return builder;
    }
  } as unknown as Parameters<typeof mapDataViewToRows>[1];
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

describe("v8.1 platform depth: Wide-Table Auto-Unpivot & LTTB", () => {
  it("auto-unpivots wide `features` columns for SPLOM / multivariate presets", () => {
    const dataView = {
      table: {
        columns: [
          { displayName: "Species", queryName: "Iris.Species", roles: { color: true } },
          { displayName: "SampleID", queryName: "Iris.SampleID", roles: { label: true } },
          { displayName: "SepalLength", queryName: "Iris.SepalLength", roles: { features: true } },
          { displayName: "SepalWidth", queryName: "Iris.SepalWidth", roles: { features: true } },
          { displayName: "PetalLength", queryName: "Iris.PetalLength", roles: { features: true } }
        ],
        rows: [
          ["setosa", "S1", 5.1, 3.5, 1.4],
          ["versicolor", "S2", 6.4, 3.2, 4.5],
          ["virginica", "S3", 6.9, 3.1, 5.4],
          ["setosa", "S4", 4.9, 3.0, 1.5]
        ]
      }
    } as unknown as Parameters<typeof mapDataViewToRows>[0];

    const mapped = mapDataViewToRows(dataView, makeMockHost(), undefined, "splom_pairs");
    expect(mapped.wideSource).toBe(true);
    expect(mapped.rows).toHaveLength(12);
    expect(mapped.rows[0].x).toBe("SepalLength");
    expect(mapped.rows[0].y).toBe(5.1);
    expect(mapped.rows[0].label).toBe("S1");
    expect(mapped.rows[0].color).toBe("setosa");
    expect(mapped.rows[5].x).toBe("PetalLength");
    expect(mapped.rows[5].y).toBe(4.5);
    expect(mapped.rows[5].label).toBe("S2");

    // Verify rendered SPLOM works seamlessly with unpivoted rows
    const container = document.createElement("div");
    const res = renderChart({
      container,
      viewport: { width: 700, height: 500 },
      rows: mapped.rows as GGDataRow<unknown>[],
      spec: { ...DEFAULT_GG_SPEC, preset: "splom_pairs" },
      columnLabels: mapped.columnLabels,
      highContrast: { isHighContrast: false, background: "#fff", foreground: "#000" },
      callbacks: makeCallbacks()
    });
    expect(res.markCount).toBeGreaterThan(0);
  });

  it("auto-unpivots wide `features` columns for multi_axis_strip preserving shared X", () => {
    const dataView = {
      table: {
        columns: [
          { displayName: "TimeSec", queryName: "Tel.TimeSec", roles: { x: true } },
          { displayName: "Pressure", queryName: "Tel.Pressure", roles: { features: true } },
          { displayName: "Temp", queryName: "Tel.Temp", roles: { features: true } }
        ],
        rows: [
          [0, 10.2, 320],
          [1, 11.4, 335],
          [2, 10.9, 340]
        ]
      }
    } as unknown as Parameters<typeof mapDataViewToRows>[0];

    const mapped = mapDataViewToRows(dataView, makeMockHost(), undefined, "multi_axis_strip");
    expect(mapped.wideSource).toBe(true);
    expect(mapped.rows).toHaveLength(6);
    expect(mapped.rows[0].x).toBe(0);
    expect(mapped.rows[0].color).toBe("Pressure");
    expect(mapped.rows[0].y).toBe(10.2);
    expect(mapped.rows[1].x).toBe(0);
    expect(mapped.rows[1].color).toBe("Temp");
    expect(mapped.rows[1].y).toBe(320);
  });

  it("leaves non-wide single-column bindings completely untouched", () => {
    const dataView = {
      table: {
        columns: [
          { displayName: "X", queryName: "T.X", roles: { x: true } },
          { displayName: "Y", queryName: "T.Y", roles: { y: true } },
          { displayName: "ID", queryName: "T.ID", roles: { y2: true } }
        ],
        rows: [
          [1, 20, "RowA"],
          [2, 30, "RowB"]
        ]
      }
    } as unknown as Parameters<typeof mapDataViewToRows>[0];

    const mapped = mapDataViewToRows(dataView, makeMockHost(), undefined, "scatter_repel");
    expect(mapped.wideSource).toBe(false);
    expect(mapped.rows).toHaveLength(2);
    expect(mapped.rows[0].y2Label).toBe("RowA");
  });

  it("downsamples time series deterministically via LTTB preserving endpoints & spike", () => {
    const pts: Array<{ x: number; y: number }> = [];
    for (let i = 0; i < 1000; i++) {
      pts.push({ x: i, y: i === 500 ? 1000 : Math.sin(i * 0.05) });
    }
    const down = lttbDownsample(pts, (p) => p.x, (p) => p.y, 80);
    expect(down).toHaveLength(80);
    expect(down[0]).toEqual(pts[0]);
    expect(down[down.length - 1]).toEqual(pts[pts.length - 1]);
    expect(down.some((p) => p.y === 1000)).toBe(true);
    expect(lttbDownsample(pts, (p) => p.x, (p) => p.y, 80)).toEqual(down);
  });
});
