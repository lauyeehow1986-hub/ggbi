import { describe, it, expect } from "vitest";
import {
  SpatialHashGrid,
  buildLeaderPath,
  clipRayToBox,
  mulberry32,
  solveRepelLabels,
  solveRepelWithMetrics,
  type LabelNodeInput,
  type RepelObstacle,
  type RepelPanelBounds,
  type RepelParams,
  type PlacedLabel
} from "@ggbi/repel";

function assertInsideBounds(
  labels: PlacedLabel[],
  nodes: LabelNodeInput[],
  bounds: RepelPanelBounds,
  boxPadding: number
): void {
  for (let i = 0; i < labels.length; i++) {
    const l = labels[i];
    if (!l.visible) continue;
    const hw = nodes[i].width / 2 + boxPadding;
    const hh = nodes[i].height / 2 + boxPadding;
    expect(l.x - hw).toBeGreaterThanOrEqual(bounds.left - 1e-6);
    expect(l.x + hw).toBeLessThanOrEqual(bounds.right + 1e-6);
    expect(l.y - hh).toBeGreaterThanOrEqual(bounds.top - 1e-6);
    expect(l.y + hh).toBeLessThanOrEqual(bounds.bottom + 1e-6);
  }
}

function assertValidSegments(
  labels: PlacedLabel[],
  nodes: LabelNodeInput[],
  boxPadding: number,
  pointPadding: number,
  minSegmentLength: number
): void {
  for (let i = 0; i < labels.length; i++) {
    const l = labels[i];
    if (!l.visible || !l.segment) continue;
    const node = nodes[i];
    const hw = node.width / 2 + boxPadding;
    const hh = node.height / 2 + boxPadding;
    const { x1, y1, x2, y2 } = l.segment;

    // Starts on padded box border (or inside if ray clipped at t=1)
    const rx = Math.abs(x1 - l.x) / hw;
    const ry = Math.abs(y1 - l.y) / hh;
    expect(Math.max(rx, ry)).toBeCloseTo(1, 5);

    // Ends at distance pointRadius + pointPadding from anchor
    const endDist = Math.hypot(node.anchorX - x2, node.anchorY - y2);
    expect(endDist).toBeCloseTo(node.pointRadius + pointPadding, 5);

    // Meets minimum segment length
    expect(Math.hypot(x2 - x1, y2 - y1)).toBeGreaterThanOrEqual(minSegmentLength - 1e-6);
  }
}

const CI_BUDGET_MULTIPLIER = process.env.CI ? 5 : 1;

const baseParams: RepelParams = {
  boxPadding: 4,
  pointPadding: 4,
  force: 1.0,
  forcePull: 1.0,
  maxIter: 1500,
  maxTimeMs: 200,
  maxOverlaps: 10,
  minSegmentLength: 6,
  direction: "both",
  seed: 42
};

describe("@ggbi/repel benchmark suite", () => {
  it("1. Sparse Scatter (50 points, 30 labels): 0 overlaps, < 15 ms, deterministic", () => {
    const bounds: RepelPanelBounds = { left: 0, top: 0, right: 800, bottom: 500 };
    const rng = mulberry32(101);
    const nodes: LabelNodeInput[] = Array.from({ length: 30 }, (_, i) => ({
      id: `S${i}`,
      anchorX: 60 + rng() * 680,
      anchorY: 50 + rng() * 400,
      width: 44,
      height: 14,
      pointRadius: 3.5,
      priority: 30 - i
    }));
    const extraObstacles: RepelObstacle[] = Array.from({ length: 20 }, () => ({
      x: 60 + rng() * 680,
      y: 50 + rng() * 400,
      radius: 3.5
    }));
    const params: RepelParams = { ...baseParams, boxPadding: 2, pointPadding: 2 };

    const m1 = solveRepelWithMetrics(nodes, bounds, params, extraObstacles);
    const m2 = solveRepelWithMetrics(nodes, bounds, params, extraObstacles);

    console.info(
      `[BENCH sparse] labels=${m1.visibleLabels}/${m1.totalLabels} overlaps=${m1.remainingOverlaps} iter=${m1.iterations} ms=${m1.elapsedMs.toFixed(2)}`
    );

    expect(m1.hiddenLabels).toBe(0);
    expect(m1.remainingOverlaps).toBe(0);
    expect(m1.elapsedMs).toBeLessThan(15 * CI_BUDGET_MULTIPLIER);
    expect(JSON.stringify(m1.labels)).toBe(JSON.stringify(m2.labels));
    assertInsideBounds(m1.labels, nodes, bounds, params.boxPadding);
    assertValidSegments(m1.labels, nodes, params.boxPadding, params.pointPadding, params.minSegmentLength);
  });

  it("2. Dense Volcano Plot (500 extraObstacles + 100 labels): 0 overlaps or pruned cleanly, < 80 ms, deterministic", () => {
    const bounds: RepelPanelBounds = { left: 0, top: 0, right: 800, bottom: 500 };
    const rng = mulberry32(123);
    const nodes: LabelNodeInput[] = Array.from({ length: 100 }, (_, i) => {
      const side = i < 50 ? -1 : 1;
      const cx = 400 + side * (160 + (rng() - 0.5) * 140);
      const cy = 170 + (rng() - 0.5) * 180;
      return {
        id: `G${i}`,
        anchorX: cx,
        anchorY: cy,
        width: 34,
        height: 12,
        pointRadius: 2.5,
        priority: 100 - i
      };
    });
    const extraObstacles: RepelObstacle[] = Array.from({ length: 500 }, () => ({
      x: 400 + (rng() - 0.5) * 260,
      y: 350 + (rng() - 0.5) * 220,
      radius: 2.0
    }));
    const params: RepelParams = { ...baseParams, boxPadding: 2, pointPadding: 2, maxOverlaps: 10 };

    const m1 = solveRepelWithMetrics(nodes, bounds, params, extraObstacles);
    const m2 = solveRepelWithMetrics(nodes, bounds, params, extraObstacles);

    console.info(
      `[BENCH volcano] labels=${m1.visibleLabels}/${m1.totalLabels} hidden=${m1.hiddenLabels} overlaps=${m1.remainingOverlaps} iter=${m1.iterations} ms=${m1.elapsedMs.toFixed(2)}`
    );

    expect(m1.visibleLabels).toBeGreaterThan(0);
    expect(m1.labels.filter((l) => l.visible).every((l) => l.overlapCount <= params.maxOverlaps)).toBe(true);
    expect(m1.elapsedMs).toBeLessThan(80 * CI_BUDGET_MULTIPLIER);
    expect(JSON.stringify(m1.labels)).toBe(JSON.stringify(m2.labels));
    assertInsideBounds(m1.labels, nodes, bounds, params.boxPadding);
    assertValidSegments(m1.labels, nodes, params.boxPadding, params.pointPadding, params.minSegmentLength);
  });

  it("3. Extreme Coincident Cluster (200 points, 60 labels at same x,y): 0 overlaps, < 120 ms, deterministic", () => {
    const bounds: RepelPanelBounds = { left: 0, top: 0, right: 800, bottom: 500 };
    const nodes: LabelNodeInput[] = Array.from({ length: 60 }, (_, i) => ({
      id: `C${i}`,
      anchorX: 400,
      anchorY: 250,
      width: 36,
      height: 12,
      pointRadius: 3,
      priority: 60 - i
    }));
    const extraObstacles: RepelObstacle[] = Array.from({ length: 140 }, () => ({
      x: 400,
      y: 250,
      radius: 3
    }));
    const params: RepelParams = { ...baseParams, boxPadding: 2, pointPadding: 2 };

    const m1 = solveRepelWithMetrics(nodes, bounds, params, extraObstacles);
    const m2 = solveRepelWithMetrics(nodes, bounds, params, extraObstacles);

    console.info(
      `[BENCH coincident] labels=${m1.visibleLabels}/${m1.totalLabels} hidden=${m1.hiddenLabels} overlaps=${m1.remainingOverlaps} iter=${m1.iterations} ms=${m1.elapsedMs.toFixed(2)}`
    );

    expect(m1.hiddenLabels).toBe(0);
    expect(m1.remainingOverlaps).toBe(0);
    expect(m1.elapsedMs).toBeLessThan(120 * CI_BUDGET_MULTIPLIER);
    expect(JSON.stringify(m1.labels)).toBe(JSON.stringify(m2.labels));
    assertInsideBounds(m1.labels, nodes, bounds, params.boxPadding);
    assertValidSegments(m1.labels, nodes, params.boxPadding, params.pointPadding, params.minSegmentLength);
  });

  it("4. Slopegraph Direct Labels (direction='y', 25 labels): 0 overlaps, < 10 ms, x unchanged, deterministic", () => {
    const bounds: RepelPanelBounds = { left: 0, top: 0, right: 600, bottom: 500 };
    const rng = mulberry32(77);
    const nodes: LabelNodeInput[] = Array.from({ length: 25 }, (_, i) => ({
      id: `SL${i}`,
      anchorX: 480,
      anchorY: 180 + (rng() - 0.5) * 140,
      // Place direct labels clearly outside the point column (hw=28 + pointPad=5 + gap=5)
      nudgeX: 38,
      width: 52,
      height: 12,
      pointRadius: 3,
      priority: 25 - i
    }));
    const params: RepelParams = {
      ...baseParams,
      direction: "y",
      boxPadding: 2,
      pointPadding: 2
    };

    const m1 = solveRepelWithMetrics(nodes, bounds, params);
    const m2 = solveRepelWithMetrics(nodes, bounds, params);

    console.info(
      `[BENCH slopegraph] labels=${m1.visibleLabels}/${m1.totalLabels} overlaps=${m1.remainingOverlaps} iter=${m1.iterations} ms=${m1.elapsedMs.toFixed(2)}`
    );

    expect(m1.hiddenLabels).toBe(0);
    expect(m1.remainingOverlaps).toBe(0);
    expect(m1.elapsedMs).toBeLessThan(10 * CI_BUDGET_MULTIPLIER);
    for (let i = 0; i < nodes.length; i++) {
      expect(m1.labels[i].x).toBe(nodes[i].anchorX + (nodes[i].nudgeX ?? 0));
    }
    expect(JSON.stringify(m1.labels)).toBe(JSON.stringify(m2.labels));
    assertInsideBounds(m1.labels, nodes, bounds, params.boxPadding);
    assertValidSegments(m1.labels, nodes, params.boxPadding, params.pointPadding, params.minSegmentLength);
  });

  it("5. Small Viewport (300×200, 80 points, 40 labels, maxOverlaps=10): inside bounds, < 50 ms, deterministic", () => {
    const bounds: RepelPanelBounds = { left: 0, top: 0, right: 300, bottom: 200 };
    const rng = mulberry32(314);
    const nodes: LabelNodeInput[] = Array.from({ length: 40 }, (_, i) => ({
      id: `V${i}`,
      anchorX: 30 + rng() * 240,
      anchorY: 25 + rng() * 150,
      width: 44,
      height: 14,
      pointRadius: 3,
      priority: 40 - i
    }));
    const extraObstacles: RepelObstacle[] = Array.from({ length: 40 }, () => ({
      x: 30 + rng() * 240,
      y: 25 + rng() * 150,
      radius: 3
    }));
    const params: RepelParams = {
      ...baseParams,
      boxPadding: 2,
      pointPadding: 2,
      maxOverlaps: 10
    };

    const m1 = solveRepelWithMetrics(nodes, bounds, params, extraObstacles);
    const m2 = solveRepelWithMetrics(nodes, bounds, params, extraObstacles);

    console.info(
      `[BENCH small] labels=${m1.visibleLabels}/${m1.totalLabels} hidden=${m1.hiddenLabels} overlaps=${m1.remainingOverlaps} iter=${m1.iterations} ms=${m1.elapsedMs.toFixed(2)}`
    );

    expect(m1.visibleLabels).toBeGreaterThan(0);
    expect(m1.labels.filter((l) => l.visible).every((l) => l.overlapCount <= params.maxOverlaps)).toBe(true);
    expect(m1.elapsedMs).toBeLessThan(50 * CI_BUDGET_MULTIPLIER);
    expect(JSON.stringify(m1.labels)).toBe(JSON.stringify(m2.labels));
    assertInsideBounds(m1.labels, nodes, bounds, params.boxPadding);
  });
});

describe("@ggbi/repel geometry & API helpers", () => {
  it("clips leader rays to padded box border, outside pointPadding, and suppresses short segments", () => {
    const seg = clipRayToBox(100, 100, 20, 10, 160, 100, 6, 5);
    expect(seg).not.toBeNull();
    expect(seg!.x1).toBeCloseTo(120, 6);
    expect(seg!.y1).toBeCloseTo(100, 6);
    expect(seg!.x2).toBeCloseTo(154, 6);
    expect(seg!.y2).toBeCloseTo(100, 6);

    // Too short after box + point padding
    const shortSeg = clipRayToBox(100, 100, 20, 10, 128, 100, 6, 5);
    expect(shortSeg).toBeNull();

    // Coincident center and anchor
    expect(clipRayToBox(100, 100, 20, 10, 100, 100, 4, 2)).toBeNull();
  });

  it("builds straight L path without curvature and quadratic Bézier Q path with curvature=0.25", () => {
    const seg = { x1: 100, y1: 100, x2: 200, y2: 100 };
    const straight = buildLeaderPath(seg);
    expect(straight.svgPath).toBe("M 100 100 L 200 100");
    expect(straight.cx).toBeUndefined();
    expect(straight.cy).toBeUndefined();

    const curved = buildLeaderPath(seg, 0.25);
    expect(curved.cx).toBeCloseTo(150, 6);
    expect(curved.cy).toBeCloseTo(125, 6);
    expect(curved.svgPath).toBe("M 100 100 Q 150 125 200 100");
  });

  it("emits valid SVG Q curvedPath via solveRepelLabels when segmentCurvature=0.25", () => {
    const nodes: LabelNodeInput[] = [
      { id: "P1", anchorX: 200, anchorY: 200, nudgeX: 80, nudgeY: -40, width: 40, height: 14, pointRadius: 4, priority: 1 }
    ];
    const bounds: RepelPanelBounds = { left: 0, top: 0, right: 500, bottom: 400 };
    const outCurved = solveRepelLabels(nodes, bounds, { ...baseParams, segmentCurvature: 0.25 });
    expect(outCurved[0].segment).not.toBeNull();
    expect(outCurved[0].curvedPath).toMatch(/^M [-\d.e]+ [-\d.e]+ Q [-\d.e]+ [-\d.e]+ [-\d.e]+ [-\d.e]+$/);

    const outStraight = solveRepelLabels(nodes, bounds, baseParams);
    expect(outStraight[0].segment).not.toBeNull();
    expect(outStraight[0].curvedPath).toBeNull();
  });

  it("SpatialHashGrid deduplicates multi-cell hits and clears cleanly", () => {
    const grid = new SpatialHashGrid(32);
    grid.insert(0, 10, 10, 80, 80);
    grid.insert(1, 50, 50, 90, 90);
    const stamp = new Int32Array(2);
    const out: number[] = [];
    grid.query(0, 0, 100, 100, stamp, 1, out);
    expect(out.sort()).toEqual([0, 1]);

    grid.clear();
    grid.query(0, 0, 100, 100, stamp, 2, out);
    expect(out).toEqual([]);
  });
});
