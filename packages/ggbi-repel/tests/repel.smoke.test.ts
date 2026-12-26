import { describe, it, expect } from "vitest";
import { mulberry32, solveRepelLabels, type LabelNodeInput } from "@ggbi/repel";

const CI_BUDGET_MULTIPLIER = process.env.CI ? 5 : 1;

describe("@ggbi/repel smoke", () => {
  const coincident: LabelNodeInput[] = [
    { id: "A", anchorX: 400, anchorY: 250, width: 50, height: 18, pointRadius: 3.5, priority: 1 },
    { id: "B", anchorX: 402, anchorY: 251, width: 50, height: 18, pointRadius: 3.5, priority: 2 },
    { id: "C", anchorX: 398, anchorY: 249, width: 50, height: 18, pointRadius: 3.5, priority: 3 },
    { id: "D", anchorX: 401, anchorY: 252, width: 50, height: 18, pointRadius: 3.5, priority: 4 },
    { id: "E", anchorX: 399, anchorY: 248, width: 50, height: 18, pointRadius: 3.5, priority: 5 }
  ];

  const bounds = { left: 0, top: 0, right: 800, bottom: 500 };
  const params = {
    boxPadding: 4,
    pointPadding: 4,
    force: 1.0,
    forcePull: 1.0,
    maxIter: 1500,
    maxTimeMs: 200,
    maxOverlaps: 10,
    minSegmentLength: 6,
    direction: "both" as const,
    seed: 42
  };

  it("resolves 5 tightly coincident labels with zero overlaps", () => {
    const out = solveRepelLabels(coincident, bounds, params);
    expect(out.length).toBe(5);
    expect(out.every((l) => l.visible)).toBe(true);
    expect(out.reduce((sum, l) => sum + l.overlapCount, 0)).toBe(0);
  });

  it("is bitwise deterministic for the same seed", () => {
    const run1 = solveRepelLabels(coincident, bounds, params);
    const run2 = solveRepelLabels(coincident, bounds, params);
    expect(JSON.stringify(run1)).toBe(JSON.stringify(run2));
  });

  it("resolves 100-label clustered volcano fixture with 0 overlaps in < 80ms", () => {
    const rng = mulberry32(123);
    const nodes: LabelNodeInput[] = Array.from({ length: 100 }, (_, i) => {
      const side = i < 50 ? -1 : 1;
      const cx = 400 + side * (160 + (rng() - 0.5) * 140);
      const cy = 170 + (rng() - 0.5) * 180;
      return { id: `G${i}`, anchorX: cx, anchorY: cy, width: 34, height: 12, pointRadius: 2.5, priority: 100 - i };
    });
    const volcanoParams = { ...params, boxPadding: 2, pointPadding: 2 };
    const t0 = performance.now();
    const run1 = solveRepelLabels(nodes, bounds, volcanoParams);
    const elapsedMs = performance.now() - t0;
    const run2 = solveRepelLabels(nodes, bounds, volcanoParams);

    expect(run1.every((l) => l.visible)).toBe(true);
    expect(run1.reduce((sum, l) => sum + l.overlapCount, 0)).toBe(0);
    expect(elapsedMs).toBeLessThan(80 * CI_BUDGET_MULTIPLIER);
    expect(JSON.stringify(run1)).toBe(JSON.stringify(run2));
  });
});
