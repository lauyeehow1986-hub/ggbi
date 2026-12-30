import { describe, expect, it } from "vitest";
import { computeParallelCoordinates } from "@ggbi/analytics";
import { computeMethodComparison } from "@ggbi/clinical";
import { computeTaylorDiagram } from "@ggbi/mlops";
import { computeBivariateHexCartogram } from "@ggbi/network";
import { computeLmDiagnostics } from "@ggbi/stats";

describe("v7 existing-domain engine upgrades", () => {
  it("computeParallelCoordinates normalizes dimensions into [0,1] and computes group medians", () => {
    const res = computeParallelCoordinates([
      { obsId: "A", dimension: "Len", value: 10, group: "G1" },
      { obsId: "A", dimension: "Wid", value: 2, group: "G1" },
      { obsId: "B", dimension: "Len", value: 20, group: "G2" },
      { obsId: "B", dimension: "Wid", value: 6, group: "G2" }
    ]);
    expect(res.axes).toHaveLength(2);
    expect(res.lines[0].normalizedValues).toEqual([0, 0]);
    expect(res.lines[1].normalizedValues).toEqual([1, 1]);
    expect(res.groupMedians).toHaveLength(2);
  });

  it("computeMethodComparison recovers exact Passing-Bablok and Deming line on noise-free linear data", () => {
    const xs = [10, 20, 30, 40, 50, 60, 70, 80, 90, 100];
    const ys = xs.map((x) => 1.15 * x + 2.5);
    const pb = computeMethodComparison(xs, ys, { method: "passing_bablok" })!;
    expect(pb.slope).toBeCloseTo(1.15, 9);
    expect(pb.intercept).toBeCloseTo(2.5, 9);
    expect(pb.isLinear).toBe(true);

    const dm = computeMethodComparison(xs, ys, { method: "deming", demingLambda: 1 })!;
    expect(dm.slope).toBeCloseTo(1.15, 9);
    expect(dm.intercept).toBeCloseTo(2.5, 9);
  });

  it("computeBivariateHexCartogram bins US states into 3x3 tertiles cleanly", () => {
    const res = computeBivariateHexCartogram(
      [
        { region: "CA", valueX: 90, valueY: 40 },
        { region: "TX", valueX: 70, valueY: 25 },
        { region: "NY", valueX: 85, valueY: 35 },
        { region: "FL", valueX: 60, valueY: 10 },
        { region: "WA", valueX: 88, valueY: 75 },
        { region: "WV", valueX: 48, valueY: 5 }
      ],
      { preset: "us_states", palette: "teal_plum" }
    );
    expect(res.preset).toBe("us_states");
    expect(res.matchedCount).toBe(6);
    const totalCount = res.cellCounts.flat().reduce((a, b) => a + b, 0);
    expect(totalCount).toBe(6);
  });

  it("computeTaylorDiagram satisfies the exact law-of-cosines RMSD identity", () => {
    const res = computeTaylorDiagram([
      { x: 0.9, y: 1.1, y2: 1.0, model: "ModelA" },
      { x: 0.5, y: 0.8, y2: 1.0, model: "ModelB" }
    ]);
    expect(res.mode).toBe("summary_stats");
    for (const m of res.models) {
      const lhs = m.crmsd * m.crmsd;
      const rhs = m.stdDev * m.stdDev + m.refStdDev * m.refStdDev - 2 * m.stdDev * m.refStdDev * m.correlation;
      expect(Math.abs(lhs - rhs)).toBeLessThan(1e-9);
    }
    expect(res.models[0].model).toBe("ModelA");
  });

  it("computeLmDiagnostics computes exact OLS residuals, leverage sum == p, and Cook's distance", () => {
    const pts = [
      { x: 1, y: 2.1, label: "P1" },
      { x: 2, y: 3.9, label: "P2" },
      { x: 3, y: 6.2, label: "P3" },
      { x: 4, y: 8.1, label: "P4" },
      { x: 5, y: 9.8, label: "P5" },
      { x: 10, y: 14.0, label: "Outlier" }
    ];
    const diag = computeLmDiagnostics(pts)!;
    // Sum of leverages must equal p = 2
    const sumH = diag.points.reduce((a, b) => a + b.leverage, 0);
    expect(Math.abs(sumH - 2)).toBeLessThan(1e-9);
    expect(diag.topInfluential[0].label).toBe("Outlier");
    expect(diag.cooksContours.d05Upper.length).toBeGreaterThan(10);
  });
});
