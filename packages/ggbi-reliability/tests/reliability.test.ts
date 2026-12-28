import { describe, expect, it } from "vitest";
import {
  RELIABILITY_MODULE_VERSION,
  TERNARY_HEIGHT,
  computeGanttCpm,
  computeLorenzGini,
  computeParetoAnalysis,
  computePolarRose,
  computeTernaryDataset,
  computeWeibullAnalysis,
  lanczosGamma,
  projectTernaryPoint,
  type WeibullRecord
} from "@ggbi/reliability";

/** Deterministic inverse-CDF quantile sample from Weibull(beta, eta). */
function syntheticWeibullSample(
  beta: number,
  eta: number,
  n: number
): WeibullRecord[] {
  const out: WeibullRecord[] = [];
  for (let i = 1; i <= n; i += 1) {
    // Use Weibull median-rank-consistent plotting positions to represent population cleanly.
    const p = (i - 0.5) / n;
    const t = eta * Math.pow(-Math.log(1 - p), 1 / beta);
    out.push({ time: t, event: 1 });
  }
  return out;
}

describe("@ggbi/reliability", () => {
  it("exports module version", () => {
    expect(RELIABILITY_MODULE_VERSION).toBe("0.1.0");
  });

  describe("Weibull reliability analysis", () => {
    it("computes Lanczos gamma accurately at known values", () => {
      expect(lanczosGamma(1)).toBeCloseTo(1, 10);
      expect(lanczosGamma(2)).toBeCloseTo(1, 10);
      expect(lanczosGamma(5)).toBeCloseTo(24, 10);
      expect(lanczosGamma(0.5)).toBeCloseTo(Math.sqrt(Math.PI), 10);
      expect(lanczosGamma(1.4)).toBeCloseTo(0.8872638175, 8);
    });

    it("recovers synthetic beta=2.5, eta=100 accurately via damped Newton-Raphson MLE", () => {
      const trueBeta = 2.5;
      const trueEta = 100;
      const records = syntheticWeibullSample(trueBeta, trueEta, 120);
      const res = computeWeibullAnalysis(records, { confidence: 0.95, curvePoints: 40 });

      expect(res.converged).toBe(true);
      expect(res.nTotal).toBe(120);
      expect(res.nFailures).toBe(120);
      expect(res.nCensored).toBe(0);
      expect(res.beta).toBeCloseTo(trueBeta, 1);
      expect(res.eta).toBeCloseTo(trueEta, 0);
      expect(Math.abs(res.beta - trueBeta)).toBeLessThan(0.15);
      expect(Math.abs(res.eta - trueEta)).toBeLessThan(2);
      expect(res.regime).toBe("wear_out");
      expect(res.rSquared).toBeGreaterThan(0.99);

      // Quantile ordering for beta = 2.5
      expect(res.b10).toBeLessThan(res.b50);
      expect(res.b50).toBeLessThan(res.mttf);

      // Analytical checks
      const expectedB10 = res.eta * Math.pow(-Math.log(0.9), 1 / res.beta);
      const expectedB50 = res.eta * Math.pow(Math.LN2, 1 / res.beta);
      const expectedMttf = res.eta * lanczosGamma(1 + 1 / res.beta);
      expect(res.b10).toBeCloseTo(expectedB10, 10);
      expect(res.b50).toBeCloseTo(expectedB50, 10);
      expect(res.mttf).toBeCloseTo(expectedMttf, 10);

      // Fisher CI brackets true parameters
      expect(res.betaCI.lower).toBeLessThan(trueBeta);
      expect(res.betaCI.upper).toBeGreaterThan(trueBeta);
      expect(res.etaCI.lower).toBeLessThan(trueEta);
      expect(res.etaCI.upper).toBeGreaterThan(trueEta);

      // Curve properties
      expect(res.curvePoints).toHaveLength(40);
      for (let i = 0; i < res.curvePoints.length; i += 1) {
        const pt = res.curvePoints[i];
        const expectedHazard = (res.beta / res.eta) * Math.pow(pt.time / res.eta, res.beta - 1);
        expect(pt.hazard).toBeCloseTo(expectedHazard, 10);
        expect(pt.survival + pt.failureProb).toBeCloseTo(1, 10);
        expect(pt.survivalLower).toBeLessThanOrEqual(pt.survival + 1e-12);
        expect(pt.survivalUpper).toBeGreaterThanOrEqual(pt.survival - 1e-12);
        if (i > 0) {
          expect(pt.survival).toBeLessThanOrEqual(res.curvePoints[i - 1].survival + 1e-12);
        }
      }
    });

    it("supports right-censored data via Johnson adjusted ranks and censored MLE", () => {
      // Classic Weibull(beta=2.0, eta=50) quantile data with ~25% right-censoring above 40
      const base = syntheticWeibullSample(2.0, 50, 40);
      const censored: WeibullRecord[] = base.map((rec, idx) =>
        idx >= 10 && idx % 4 === 0 ? { time: rec.time * 0.9, event: 0 } : rec
      );

      const res = computeWeibullAnalysis(censored);
      expect(res.converged).toBe(true);
      expect(res.nTotal).toBe(40);
      expect(res.nCensored).toBe(7);
      expect(res.nFailures).toBe(33);
      expect(res.plotPoints).toHaveLength(33);
      expect(Math.abs(res.beta - 2.0)).toBeLessThan(0.35);
      expect(Math.abs(res.eta - 50)).toBeLessThan(6);

      // Verify Johnson rank adjustment increased adjusted rank past plain sequential index
      const lastPlot = res.plotPoints[res.plotPoints.length - 1];
      expect(lastPlot.adjustedRank).toBeGreaterThan(res.nFailures);
      expect(lastPlot.medianRank).toBeGreaterThan(0);
      expect(lastPlot.medianRank).toBeLessThan(1);
    });

    it("classifies infant_mortality, random, and wear_out regimes", () => {
      const infant = computeWeibullAnalysis(syntheticWeibullSample(0.6, 50, 40));
      const random = computeWeibullAnalysis(syntheticWeibullSample(1.0, 50, 40));
      const wearOut = computeWeibullAnalysis(syntheticWeibullSample(3.2, 50, 40));

      expect(infant.regime).toBe("infant_mortality");
      expect(random.regime).toBe("random");
      expect(wearOut.regime).toBe("wear_out");
    });

    it("filters invalid times and handles edge cases", () => {
      const dirty: WeibullRecord[] = [
        { time: -5, event: 1 },
        { time: 0, event: 1 },
        { time: Number.NaN, event: 1 },
        { time: Number.POSITIVE_INFINITY, event: 0 },
        { time: 10, event: 1 },
        { time: 20, event: 1 },
        { time: 30, event: 1 },
        { time: 40, event: 0 }
      ];
      const res = computeWeibullAnalysis(dirty);
      expect(res.nTotal).toBe(4);
      expect(res.nFailures).toBe(3);
      expect(res.nCensored).toBe(1);
      expect(Number.isFinite(res.beta)).toBe(true);
      expect(Number.isFinite(res.eta)).toBe(true);

      // Single failure does not crash or emit NaN
      const single = computeWeibullAnalysis([{ time: 42, event: 1 }]);
      expect(single.converged).toBe(false);
      expect(Number.isFinite(single.eta)).toBe(true);

      // Identical failure times do not crash
      const tied = computeWeibullAnalysis([
        { time: 10, event: 1 },
        { time: 10, event: 1 },
        { time: 10, event: 1 }
      ]);
      expect(tied.converged).toBe(false);
      expect(Number.isFinite(tied.mttf)).toBe(true);

      // Zero failures throws
      expect(() =>
        computeWeibullAnalysis([
          { time: 10, event: 0 },
          { time: 20, event: 0 }
        ])
      ).toThrow();
    });
  });

  describe("Pareto ABC & Lorenz / Gini", () => {
    it("aggregates duplicates, sorts descending, sums to 100%, and assigns ABC tiers", () => {
      const res = computeParetoAnalysis([
        { label: "Seal", value: 30 },
        { label: "Bearing", value: 45 },
        { label: "Seal", value: 15 },
        { label: "Valve", value: 12 },
        { label: "Gasket", value: 5 },
        { label: "Sensor", value: 3 }
      ]);

      // Aggregated: Bearing=45, Seal=45, Valve=12, Gasket=5, Sensor=3 (total=110)
      expect(res.total).toBe(110);
      expect(res.items).toHaveLength(5);
      expect(res.items[0].label).toBe("Bearing"); // tie-break alphabetical
      expect(res.items[1].label).toBe("Seal");

      const sumShare = res.items.reduce((acc, item) => acc + item.sharePct, 0);
      expect(sumShare).toBeCloseTo(100, 10);
      expect(res.items[res.items.length - 1].cumPct).toBeCloseTo(100, 10);

      // cumPct: 40.91% (A, vital), 81.82% (B, vital because crosses 80%), 92.73% (B), 97.27% (C), 100% (C)
      expect(res.items.map((x) => x.isVitalFew)).toEqual([true, true, false, false, false]);
      expect(res.items.map((x) => x.tier)).toEqual(["A", "B", "B", "C", "C"]);
      expect(res.vitalFewCount).toBe(2);
    });

    it("handles empty and zero Pareto inputs safely", () => {
      const empty = computeParetoAnalysis([]);
      expect(empty.items).toHaveLength(0);
      expect(empty.total).toBe(0);

      const zeros = computeParetoAnalysis([
        { label: "A", value: 0 },
        { label: "B", value: -10 },
        { label: "C", value: Number.NaN }
      ]);
      expect(zeros.items).toHaveLength(0);
      expect(zeros.total).toBe(0);
    });

    it("computes exact Gini = 0 for equal array and exact Gini = 0.75 for [0, 0, 0, 100]", () => {
      const equal = computeLorenzGini([10, 10, 10, 10]);
      expect(equal.gini).toBeCloseTo(0, 12);
      expect(equal.areaUnderLorenz).toBeCloseTo(0.5, 12);
      expect(equal.points[0]).toEqual({ populationShare: 0, valueShare: 0 });
      expect(equal.points[equal.points.length - 1]).toEqual({ populationShare: 1, valueShare: 1 });

      const skewed = computeLorenzGini([0, 0, 0, 100]);
      expect(skewed.gini).toBeCloseTo(0.75, 12);
      expect(skewed.areaUnderLorenz).toBeCloseTo(0.125, 12);
      expect(skewed.points).toEqual([
        { populationShare: 0, valueShare: 0 },
        { populationShare: 0.25, valueShare: 0 },
        { populationShare: 0.5, valueShare: 0 },
        { populationShare: 0.75, valueShare: 0 },
        { populationShare: 1, valueShare: 1 }
      ]);

      const empty = computeLorenzGini([]);
      expect(empty.gini).toBe(0);
      expect(empty.points).toHaveLength(2);

      const allZero = computeLorenzGini([0, 0, 0]);
      expect(allZero.gini).toBe(0);
    });
  });

  describe("Ternary projection", () => {
    it("maps equilateral simplex vertices accurately", () => {
      const vA = projectTernaryPoint(1, 0, 0);
      const vB = projectTernaryPoint(0, 1, 0);
      const vC = projectTernaryPoint(0, 0, 1);

      expect(vA.x).toBeCloseTo(0, 12);
      expect(vA.y).toBeCloseTo(0, 12);
      expect(vB.x).toBeCloseTo(1, 12);
      expect(vB.y).toBeCloseTo(0, 12);
      expect(vC.x).toBeCloseTo(0.5, 12);
      expect(vC.y).toBeCloseTo(TERNARY_HEIGHT, 12);

      // Normalization invariance
      const centroid = projectTernaryPoint(25, 25, 25);
      expect(centroid.a).toBeCloseTo(1 / 3, 12);
      expect(centroid.b).toBeCloseTo(1 / 3, 12);
      expect(centroid.c).toBeCloseTo(1 / 3, 12);
      expect(centroid.x).toBeCloseTo(0.5, 12);
      expect(centroid.y).toBeCloseTo(TERNARY_HEIGHT / 3, 12);
    });

    it("generates vertices, 20/40/60/80 gridlines, and filters invalid points", () => {
      const ds = computeTernaryDataset([
        { a: 1, b: 0, c: 0, label: "Pure A" },
        { a: 0, b: 1, c: 0, label: "Pure B" },
        { a: 0, b: 0, c: 0, label: "Zero" },
        { a: -1, b: 2, c: 1, label: "Neg" }
      ]);

      expect(ds.points).toHaveLength(2);
      expect(ds.skippedCount).toBe(2);
      expect(ds.vertices.a).toEqual({ x: 0, y: 0, label: "A" });
      expect(ds.vertices.b).toEqual({ x: 1, y: 0, label: "B" });
      expect(ds.vertices.c.x).toBeCloseTo(0.5, 12);
      expect(ds.vertices.c.y).toBeCloseTo(Math.sqrt(3) / 2, 12);
      // 4 levels (20, 40, 60, 80) * 3 axes = 12 gridline segments
      expect(ds.gridlines).toHaveLength(12);
      expect(new Set(ds.gridlines.map((g) => g.pct))).toEqual(new Set([20, 40, 60, 80]));
    });
  });

  describe("Gantt CPM scheduler", () => {
    it("computes exact textbook critical path, slack, and milestones", () => {
      // Classic network:
      // A (4) -> B (3) -> D (5) -> M (0 milestone)  [length 12]
      // A (4) -> C (6) -> E (4) -> M (0 milestone)  [length 14, CRITICAL]
      const res = computeGanttCpm([
        { id: "A", duration: 4 },
        { id: "B", duration: 3, dependsOn: "A" },
        { id: "C", duration: 6, dependsOn: ["A"] },
        { id: "D", duration: 5, dependsOn: "B, unknownTask" },
        { id: "E", duration: 4, dependsOn: "C" },
        { id: "M", duration: 0, dependsOn: "D, E" }
      ]);

      expect(res.hasCycle).toBe(false);
      expect(res.cycleTaskIds).toEqual([]);
      expect(res.projectDuration).toBe(14);
      expect(res.criticalPathIds).toEqual(["A", "C", "E", "M"]);

      const byId = new Map(res.tasks.map((t) => [t.id, t]));
      expect(byId.get("B")).toMatchObject({
        earlyStart: 4,
        earlyFinish: 7,
        lateStart: 6,
        lateFinish: 9,
        totalSlack: 2,
        freeSlack: 0,
        isCritical: false,
        isMilestone: false
      });
      expect(byId.get("D")).toMatchObject({
        earlyStart: 7,
        earlyFinish: 12,
        lateStart: 9,
        lateFinish: 14,
        totalSlack: 2,
        freeSlack: 2,
        isCritical: false
      });
      expect(byId.get("M")).toMatchObject({
        earlyStart: 14,
        earlyFinish: 14,
        lateStart: 14,
        lateFinish: 14,
        totalSlack: 0,
        isCritical: true,
        isMilestone: true
      });
      expect(res.edges.filter((e) => e.isCritical).map((e) => `${e.from}->${e.to}`)).toEqual([
        "A->C",
        "C->E",
        "E->M"
      ]);
    });

    it("detects dependency cycles and self-loops safely", () => {
      const cyclic = computeGanttCpm([
        { id: "Start", duration: 2 },
        { id: "X", duration: 3, dependsOn: "Y" },
        { id: "Y", duration: 4, dependsOn: "X" },
        { id: "Self", duration: 1, dependsOn: "Self" }
      ]);

      expect(cyclic.hasCycle).toBe(true);
      expect(new Set(cyclic.cycleTaskIds)).toEqual(new Set(["X", "Y", "Self"]));
      expect(cyclic.topologicalOrder).toEqual(["Start"]);
      expect(cyclic.projectDuration).toBe(2);
    });
  });

  describe("Polar Rose & Rayleigh test", () => {
    it("detects uniform circular distribution (R ~ 0, p ~ 1)", () => {
      const uniform = Array.from({ length: 24 }, (_, i) => ({
        angleDeg: i * 15,
        group: i % 2 === 0 ? "Even" : "Odd"
      }));
      const res = computePolarRose(uniform, { numBins: 12 });

      expect(res.numBins).toBe(12);
      expect(res.totalCount).toBe(24);
      expect(res.meanResultantR).toBeCloseTo(0, 10);
      expect(res.rayleighZ).toBeCloseTo(0, 10);
      expect(res.rayleighPValue).toBeCloseTo(1, 10);
      expect(res.groups).toEqual(["Even", "Odd"]);
      for (const bin of res.bins) {
        expect(bin.count).toBe(2);
        expect(bin.stacks).toHaveLength(2);
        expect(bin.stacks[0].startValue).toBe(0);
        expect(bin.stacks[0].endValue).toBe(1);
        expect(bin.stacks[1].startValue).toBe(1);
        expect(bin.stacks[1].endValue).toBe(2);
      }
    });

    it("detects concentrated distribution around 90 deg (R ~ 1, tiny p)", () => {
      const concentrated = [
        { angleDeg: 88, value: 2 },
        { angleDeg: 90, value: 3 },
        { angleDeg: 92, value: 2 },
        { angleDeg: 450, value: 1 }, // wraps to 90 deg
        { angleDeg: -270, value: 2 } // wraps to 90 deg
      ];
      const res = computePolarRose(concentrated, { numBins: 12 });

      expect(res.totalValue).toBe(10);
      expect(res.meanAngleDeg).toBeCloseTo(90, 1);
      expect(res.meanResultantR).toBeGreaterThan(0.999);
      expect(res.rayleighZ).toBeGreaterThan(9.98);
      expect(res.rayleighPValue).toBeLessThan(1e-4);
    });

    it("normalizes negative angles modulo 360 and handles empty input", () => {
      const res = computePolarRose([{ angleDeg: -30 }], { numBins: 12 });
      // -30 mod 360 = 330 -> bin index 11 ([330, 360))
      expect(res.bins[11].count).toBe(1);
      expect(res.meanAngleDeg).toBeCloseTo(330, 10);

      const empty = computePolarRose([]);
      expect(empty.totalCount).toBe(0);
      expect(empty.meanResultantR).toBe(0);
      expect(empty.rayleighZ).toBe(0);
      expect(empty.rayleighPValue).toBe(1);
    });
  });
});
