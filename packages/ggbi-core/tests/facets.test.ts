import { describe, it, expect } from "vitest";
import { computeFacetLayout, type GGDataRow, type GGPanelRect } from "@ggbi/core";

function makeRow(
  idx: number,
  x: number | string,
  y: number,
  facetRow?: string,
  facetCol?: string
): GGDataRow<number> {
  return {
    rowIndex: idx,
    x,
    y,
    facetRow: facetRow ?? null,
    facetCol: facetCol ?? null,
    tooltipExtras: [],
    selectionId: idx
  };
}

function rectsOverlap(a: GGPanelRect, b: GGPanelRect): boolean {
  const eps = 1e-6;
  return (
    a.x < b.x + b.width - eps &&
    a.x + a.width > b.x + eps &&
    a.y < b.y + b.height - eps &&
    a.y + a.height > b.y + eps
  );
}

function assertInsideViewport(rect: GGPanelRect, width: number, height: number): void {
  const eps = 1e-6;
  expect(rect.x).toBeGreaterThanOrEqual(-eps);
  expect(rect.y).toBeGreaterThanOrEqual(-eps);
  expect(rect.width).toBeGreaterThanOrEqual(0);
  expect(rect.height).toBeGreaterThanOrEqual(0);
  expect(rect.x + rect.width).toBeLessThanOrEqual(width + eps);
  expect(rect.y + rect.height).toBeLessThanOrEqual(height + eps);
}

function assertNoOverlaps(rects: GGPanelRect[]): void {
  for (let i = 0; i < rects.length; i++) {
    for (let j = i + 1; j < rects.length; j++) {
      expect(rectsOverlap(rects[i], rects[j])).toBe(false);
    }
  }
}

describe("@ggbi/core facets", () => {
  const multiRows: GGDataRow<number>[] = [
    makeRow(0, 1, 10, "R1", "C1"),
    makeRow(1, 5, 20, "R1", "C1"),
    makeRow(2, 100, 200, "R1", "C2"),
    makeRow(3, 200, 400, "R1", "C2"),
    makeRow(4, 2, 15, "R2", "C1"),
    makeRow(5, 8, 35, "R2", "C1"),
    makeRow(6, 50, 1000, "R2", "C2"),
    makeRow(7, 150, 2000, "R2", "C2")
  ];

  it("produces a single full inner panel for mode='none'", () => {
    const layout = computeFacetLayout(multiRows, { width: 800, height: 500 }, { mode: "none" });
    expect(layout.nrow).toBe(1);
    expect(layout.ncol).toBe(1);
    expect(layout.panels).toHaveLength(1);
    expect(layout.panels[0].stripRect).toBeNull();
    expect(layout.panels[0].rows).toHaveLength(8);
    assertInsideViewport(layout.panels[0].rect, 800, 500);
  });

  it("supports wrap layout with ncol and zero overlaps", () => {
    const rows = [
      makeRow(0, 1, 10, undefined, "G1"),
      makeRow(1, 2, 20, undefined, "G2"),
      makeRow(2, 3, 30, undefined, "G3"),
      makeRow(3, 4, 40, undefined, "G4"),
      makeRow(4, 5, 50, undefined, "G5")
    ];
    const layout = computeFacetLayout(rows, { width: 900, height: 600 }, {
      mode: "wrap",
      ncol: 3,
      panelGapX: 14,
      panelGapY: 14,
      stripHeight: 22
    });
    expect(layout.ncol).toBe(3);
    expect(layout.nrow).toBe(2);
    expect(layout.panels).toHaveLength(5);

    const allRects: GGPanelRect[] = [];
    for (const p of layout.panels) {
      assertInsideViewport(p.rect, 900, 600);
      allRects.push(p.rect);
      if (p.stripRect) {
        assertInsideViewport(p.stripRect, 900, 600);
        allRects.push(p.stripRect);
      }
    }
    assertNoOverlaps(allRects);
  });

  it("keeps every panel and strip strictly inside an extreme 300x200 viewport", () => {
    const rows = [
      makeRow(0, 1, 10, "R1", "C1"),
      makeRow(1, 2, 20, "R1", "C2"),
      makeRow(2, 3, 30, "R1", "C3"),
      makeRow(3, 4, 40, "R2", "C1"),
      makeRow(4, 5, 50, "R2", "C2"),
      makeRow(5, 6, 60, "R2", "C3")
    ];
    const layout = computeFacetLayout(rows, { width: 300, height: 200 }, {
      mode: "grid",
      margins: { top: 60, right: 60, bottom: 60, left: 80 },
      panelGapX: 40,
      panelGapY: 40,
      stripHeight: 50
    });
    expect(layout.panels).toHaveLength(6);

    const allRects: GGPanelRect[] = [];
    for (const p of layout.panels) {
      expect(p.rect.width).toBeGreaterThan(0);
      expect(p.rect.height).toBeGreaterThan(0);
      assertInsideViewport(p.rect, 300, 200);
      allRects.push(p.rect);
      expect(p.stripRect).not.toBeNull();
      if (p.stripRect) {
        assertInsideViewport(p.stripRect, 300, 200);
        allRects.push(p.stripRect);
      }
    }
    assertNoOverlaps(allRects);
  });

  it("distinguishes fixed, free_x, free_y, and free facet scales", () => {
    const fixed = computeFacetLayout(multiRows, { width: 800, height: 600 }, {
      mode: "grid",
      scales: "fixed"
    });
    const freeX = computeFacetLayout(multiRows, { width: 800, height: 600 }, {
      mode: "grid",
      scales: "free_x"
    });
    const freeY = computeFacetLayout(multiRows, { width: 800, height: 600 }, {
      mode: "grid",
      scales: "free_y"
    });
    const freeBoth = computeFacetLayout(multiRows, { width: 800, height: 600 }, {
      mode: "grid",
      scales: "free"
    });

    // Global domain across all rows: x in [1, 200], y in [10, 2000]
    expect(fixed.globalXDomain).toEqual([1, 200]);
    expect(fixed.globalYDomain).toEqual([10, 2000]);

    for (const p of fixed.panels) {
      expect(p.xDomain).toEqual([1, 200]);
      expect(p.yDomain).toEqual([10, 2000]);
    }

    const r1c1FreeX = freeX.panels.find((p) => p.rowLabel === "R1" && p.colLabel === "C1")!;
    expect(r1c1FreeX.xDomain).toEqual([1, 5]);
    expect(r1c1FreeX.yDomain).toEqual([10, 2000]);

    const r1c1FreeY = freeY.panels.find((p) => p.rowLabel === "R1" && p.colLabel === "C1")!;
    expect(r1c1FreeY.xDomain).toEqual([1, 200]);
    expect(r1c1FreeY.yDomain).toEqual([10, 20]);

    const r2c2Free = freeBoth.panels.find((p) => p.rowLabel === "R2" && p.colLabel === "C2")!;
    expect(r2c2Free.xDomain).toEqual([50, 150]);
    expect(r2c2Free.yDomain).toEqual([1000, 2000]);
  });

  it("handles empty rows and categorical band domains cleanly", () => {
    const empty = computeFacetLayout([], { width: 400, height: 300 }, { mode: "wrap" });
    expect(empty.panels).toHaveLength(1);
    expect(empty.panels[0].rows).toHaveLength(0);

    const catRows = [
      makeRow(0, "CatA", 1, undefined, "P1"),
      makeRow(1, "CatB", 2, undefined, "P1"),
      makeRow(2, "CatC", 3, undefined, "P2")
    ];
    const layout = computeFacetLayout(catRows, { width: 600, height: 300 }, {
      mode: "wrap",
      scales: "free_x"
    });
    expect(layout.panels[0].xScaleType).toBe("band");
    expect(layout.panels[0].xDomain).toEqual(["CatA", "CatB"]);
    expect(layout.panels[1].xDomain).toEqual(["CatC"]);
  });
});
