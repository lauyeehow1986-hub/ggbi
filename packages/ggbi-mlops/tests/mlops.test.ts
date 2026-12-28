import { describe, expect, it } from "vitest";
import {
  MLOPS_MODULE_VERSION,
  computeAbSequentialTest,
  computeConfusionLiftGain,
  computeDriftPsi,
  computeFeatureDriftSummary,
  computePdpIce,
  normalCdf,
  normalInvCdf,
  type AbSequentialRow,
  type ConfusionInputRow,
  type FeatureDriftRow,
  type PdpIceInputRow
} from "@ggbi/mlops";

/** Deterministic sequence evenly spaced in (0, 1). */
function linspace(n: number, start = 0, end = 1): number[] {
  if (n <= 1) return [start];
  const out: number[] = [];
  for (let i = 0; i < n; i += 1) {
    out.push(start + ((end - start) * i) / (n - 1));
  }
  return out;
}

describe("@ggbi/mlops", () => {
  it("exports module version", () => {
    expect(MLOPS_MODULE_VERSION).toBe("0.1.0");
  });

  describe("computeConfusionLiftGain", () => {
    it("handles empty input cleanly", () => {
      const res = computeConfusionLiftGain([]);
      expect(res.total).toBe(0);
      expect(res.labels).toEqual([]);
      expect(res.matrix).toEqual([]);
      expect(res.accuracy).toBe(0);
      expect(res.macroF1).toBe(0);
      expect(res.cohenKappa).toBe(0);
      expect(res.hasScoreMetrics).toBe(false);
      expect(res.deciles).toEqual([]);
    });

    it("computes exact multiclass confusion matrix, macro-F1, and Cohen's kappa", () => {
      // 3-class matrix (rows = actual, cols = predicted):
      // A: 4 A, 1 B, 0 C (rowSum=5)
      // B: 1 A, 3 B, 1 C (rowSum=5)
      // C: 0 A, 2 B, 3 C (rowSum=5)
      // Total N=15, correct=10 -> accuracy = 10/15 = 2/3
      // colSums = [5, 6, 4]
      // p_e = (5*5 + 5*6 + 5*4) / 225 = 75/225 = 1/3
      // kappa = (2/3 - 1/3) / (1 - 1/3) = 0.5
      const rows: ConfusionInputRow[] = [
        ...Array.from({ length: 4 }, () => ({ actual: "A", predicted: "A" })),
        { actual: "A", predicted: "B" },
        { actual: "B", predicted: "A" },
        ...Array.from({ length: 3 }, () => ({ actual: "B", predicted: "B" })),
        { actual: "B", predicted: "C" },
        ...Array.from({ length: 2 }, () => ({ actual: "C", predicted: "B" })),
        ...Array.from({ length: 3 }, () => ({ actual: "C", predicted: "C" }))
      ];

      const res = computeConfusionLiftGain(rows);
      expect(res.labels).toEqual(["A", "B", "C"]);
      expect(res.matrix).toEqual([
        [4, 1, 0],
        [1, 3, 1],
        [0, 2, 3]
      ]);
      expect(res.rowNormalized[0]).toEqual([0.8, 0.2, 0]);
      expect(res.rowNormalized[1]).toEqual([0.2, 0.6, 0.2]);
      expect(res.rowNormalized[2]).toEqual([0, 0.4, 0.6]);
      expect(res.total).toBe(15);
      expect(res.correct).toBe(10);
      expect(res.accuracy).toBeCloseTo(2 / 3, 12);
      expect(res.cohenKappa).toBeCloseTo(0.5, 12);

      // Per-class:
      // A: tp=4, fp=1, fn=1 -> prec=4/5, rec=4/5, f1=4/5
      // B: tp=3, fp=3, fn=2 -> prec=3/6=0.5, rec=3/5=0.6, f1=2*0.3/1.1=6/11
      // C: tp=3, fp=1, fn=2 -> prec=3/4=0.75, rec=3/5=0.6, f1=2*0.45/1.35=2/3
      expect(res.perClass[0].label).toBe("A");
      expect(res.perClass[0].tp).toBe(4);
      expect(res.perClass[0].fp).toBe(1);
      expect(res.perClass[0].fn).toBe(1);
      expect(res.perClass[0].precision).toBeCloseTo(0.8, 12);
      expect(res.perClass[0].recall).toBeCloseTo(0.8, 12);
      expect(res.perClass[0].f1).toBeCloseTo(0.8, 12);
      expect(res.perClass[0].support).toBe(5);
      expect(res.perClass[1].f1).toBeCloseTo(6 / 11, 12);
      expect(res.perClass[2].f1).toBeCloseTo(2 / 3, 12);

      const expectedMacroF1 = (0.8 + 6 / 11 + 2 / 3) / 3;
      expect(res.macroF1).toBeCloseTo(expectedMacroF1, 12);
      expect(res.hasScoreMetrics).toBe(false);
    });

    it("handles degenerate single-class perfect agreement without NaN", () => {
      const res = computeConfusionLiftGain([
        { actual: "pos", predicted: "pos" },
        { actual: "pos", predicted: "pos" }
      ]);
      expect(res.accuracy).toBe(1);
      expect(res.cohenKappa).toBe(1);
      expect(Number.isFinite(res.macroF1)).toBe(true);
    });

    it("computes binary Gain, Lift, KS deciles, and exact AUC on perfect ranking", () => {
      // 100 rows: 20 positives scored 0.81..1.00, 80 negatives scored 0.01..0.80
      const rows: ConfusionInputRow[] = [];
      for (let i = 1; i <= 100; i += 1) {
        const isPos = i > 80;
        rows.push({
          actual: isPos ? 1 : 0,
          predicted: isPos ? 1 : 0,
          score: i / 100
        });
      }

      const res = computeConfusionLiftGain(rows);
      expect(res.hasScoreMetrics).toBe(true);
      expect(res.positiveClass).toBe("1");
      expect(res.accuracy).toBe(1);
      expect(res.cohenKappa).toBe(1);
      expect(res.aucApprox).toBeCloseTo(1, 12);
      expect(res.deciles).toHaveLength(10);

      // Top 2 deciles contain all 20 positives -> Lift = 5.0, Gain = 100% at decile 2, KS = 100
      expect(res.deciles[0].positives).toBe(10);
      expect(res.deciles[0].gainPct).toBeCloseTo(50, 10);
      expect(res.deciles[0].lift).toBeCloseTo(5.0, 10);
      expect(res.deciles[1].gainPct).toBeCloseTo(100, 10);
      expect(res.deciles[1].lift).toBeCloseTo(5.0, 10);
      expect(res.deciles[1].ksDiff).toBeCloseTo(100, 10);
      expect(res.maxKs).toBeCloseTo(100, 10);
      expect(res.maxKsDecile).toBe(2);

      // Final decile always ends at 100% total, 100% gain, and lift = 1.0 baseline.
      const last = res.deciles[9];
      expect(last.cumulativePctTotal).toBeCloseTo(100, 10);
      expect(last.cumulativePctPositives).toBeCloseTo(100, 10);
      expect(last.lift).toBeCloseTo(1.0, 10);
      expect(last.ksDiff).toBeCloseTo(0, 10);
    });

    it("produces lift = 1.0 baseline and AUC = 0.5 on tied constant scores", () => {
      // Interleave 50% positive / 50% negative uniformly with constant score = 0.5.
      const rows: ConfusionInputRow[] = [];
      for (let i = 0; i < 100; i += 1) {
        rows.push({
          actual: i % 2 === 0 ? 1 : 0,
          predicted: i % 2 === 0 ? 1 : 0,
          score: 0.5
        });
      }

      const res = computeConfusionLiftGain(rows);
      expect(res.hasScoreMetrics).toBe(true);
      expect(res.aucApprox).toBeCloseTo(0.5, 12);
      for (const d of res.deciles) {
        expect(d.lift).toBeCloseTo(1.0, 10);
        expect(d.ksDiff).toBeCloseTo(0, 10);
      }
      expect(res.maxKs).toBeCloseTo(0, 10);
    });

    it("computes AUC = 0.0 on completely inverted scores", () => {
      const rows: ConfusionInputRow[] = [
        { actual: 1, predicted: 0, score: 0.1 },
        { actual: 1, predicted: 0, score: 0.2 },
        { actual: 0, predicted: 1, score: 0.8 },
        { actual: 0, predicted: 1, score: 0.9 }
      ];
      const res = computeConfusionLiftGain(rows, { numDeciles: 2 });
      expect(res.aucApprox).toBeCloseTo(0, 12);
      expect(res.maxKs).toBeCloseTo(100, 10);
      expect(res.deciles[0].ksDiff).toBeCloseTo(-100, 10);
    });
  });

  describe("computePdpIce", () => {
    it("handles empty and non-finite rows", () => {
      const res = computePdpIce([
        { x: Number.NaN, y: 1 },
        { x: 2, y: Number.POSITIVE_INFINITY }
      ]);
      expect(res.totalRows).toBe(0);
      expect(res.xGrid).toEqual([]);
      expect(res.iceCurves).toEqual([]);
      expect(res.pdp).toEqual([]);
    });

    it("computes exact PDP mean, ±1 SD band, and explicit ICE curves", () => {
      // Three parallel curves: y = 2x + offset with offsets [0, 10, 20]
      // At any x: mean = 2x + 10, population SD = sqrt((( -10)^2 + 0 + 10^2)/3) = sqrt(200/3)
      const xs = [0, 1, 2, 3];
      const offsets = [0, 10, 20];
      const rows: PdpIceInputRow[] = [];
      for (let gi = 0; gi < offsets.length; gi += 1) {
        for (const x of xs) {
          rows.push({ x, y: 2 * x + offsets[gi], group: `G${gi + 1}` });
        }
      }

      const res = computePdpIce(rows, { centered: false });
      expect(res.groupingMode).toBe("explicit");
      expect(res.xGrid).toEqual(xs);
      expect(res.iceCurves).toHaveLength(3);

      const expectedSd = Math.sqrt(200 / 3);
      for (let i = 0; i < xs.length; i += 1) {
        const expectedMean = 2 * xs[i] + 10;
        expect(res.pdp[i].mean).toBeCloseTo(expectedMean, 12);
        expect(res.pdp[i].sd).toBeCloseTo(expectedSd, 12);
        expect(res.pdp[i].upper).toBeCloseTo(expectedMean + expectedSd, 12);
        expect(res.pdp[i].lower).toBeCloseTo(expectedMean - expectedSd, 12);
        expect(res.pdp[i].count).toBe(3);
      }
    });

    it("centers every ICE curve to start at 0 when centered = true", () => {
      const rows: PdpIceInputRow[] = [
        // G1 starts at x=0, y=5
        { x: 0, y: 5, group: "G1" },
        { x: 1, y: 8, group: "G1" },
        { x: 2, y: 12, group: "G1" },
        // G2 misses x=0, starts at x=1, y=20
        { x: 1, y: 20, group: "G2" },
        { x: 2, y: 26, group: "G2" }
      ];

      const res = computePdpIce(rows, { centered: true });
      expect(res.centered).toBe(true);
      expect(res.iceCurves).toHaveLength(2);

      // G1: first valid is x=0 (rawY=5) -> [0, 3, 7]
      expect(res.iceCurves[0].baselineY).toBe(5);
      expect(res.iceCurves[0].points.map((p) => p.y)).toEqual([0, 3, 7]);

      // G2: first valid is x=1 (rawY=20) -> [null, 0, 6]
      expect(res.iceCurves[1].baselineY).toBe(20);
      expect(res.iceCurves[1].points.map((p) => p.y)).toEqual([null, 0, 6]);

      // Centered PDP starts at 0 at x=0
      expect(res.pdp[0].mean).toBe(0);
      expect(res.pdp[1].mean).toBeCloseTo(1.5, 12);
      expect(res.pdp[2].mean).toBeCloseTo(6.5, 12);
    });

    it("falls back to quantile-groups when groups exceed maxIceCurves", () => {
      const rows: PdpIceInputRow[] = [];
      for (let g = 0; g < 30; g += 1) {
        for (const x of [1, 2, 3]) {
          rows.push({ x, y: g + x * 2, group: `ID-${g}` });
        }
      }
      const res = computePdpIce(rows, { maxIceCurves: 5, centered: true });
      expect(res.groupingMode).toBe("quantile-groups");
      expect(res.iceCurves).toHaveLength(5);
      for (const curve of res.iceCurves) {
        expect(curve.points[0].y).toBe(0);
      }
    });

    it("falls back to quantile-rows when no group is provided", () => {
      const rows: PdpIceInputRow[] = [];
      for (const x of [0, 1, 2]) {
        for (let k = 0; k < 20; k += 1) {
          rows.push({ x, y: x * 5 + k });
        }
      }
      const res = computePdpIce(rows, { maxIceCurves: 4, centered: true });
      expect(res.groupingMode).toBe("quantile-rows");
      expect(res.iceCurves).toHaveLength(4);
      for (const curve of res.iceCurves) {
        expect(curve.points[0].y).toBe(0);
        // Parallel spread -> slope at x=2 should equal 10
        expect(curve.points[2].y).toBeCloseTo(10, 10);
      }
    });

    it("bins large x domains into at most gridBins points", () => {
      const rows: PdpIceInputRow[] = [];
      for (let i = 0; i < 200; i += 1) {
        rows.push({ x: i, y: 0.5 * i, group: i % 2 === 0 ? "A" : "B" });
      }
      const res = computePdpIce(rows, { gridBins: 10 });
      expect(res.xGrid.length).toBeLessThanOrEqual(10);
      expect(res.xGrid.length).toBeGreaterThanOrEqual(2);
      for (let i = 1; i < res.xGrid.length; i += 1) {
        expect(res.xGrid[i]).toBeGreaterThan(res.xGrid[i - 1]);
      }
    });
  });

  describe("computeDriftPsi & computeFeatureDriftSummary", () => {
    it("returns PSI = 0, stable, KS = 0, p = 1 on identical distributions", () => {
      const sample = linspace(100, 0, 10);
      const res = computeDriftPsi(sample, [...sample]);
      expect(res.psi).toBe(0);
      expect(res.status).toBe("stable");
      expect(res.ksStat).toBe(0);
      expect(res.ksApproxP).toBe(1);
      expect(res.bins).toHaveLength(10);
    });

    it("detects alert drift (PSI > 0.25) and tiny KS p-value on shifted distribution", () => {
      const ref = linspace(200, 0, 10);
      const cur = ref.map((v) => v + 6);
      const res = computeDriftPsi(ref, cur);
      expect(res.psi).toBeGreaterThan(0.25);
      expect(res.status).toBe("alert");
      expect(res.ksStat).toBeCloseTo(0.6, 2);
      expect(res.ksApproxP).toBeLessThan(1e-6);
    });

    it("flags moderate drift as warn when between warn and alert thresholds", () => {
      // Shift 7% of mass from lowest bin (0.1 -> 0.03) to highest bin (0.1 -> 0.17):
      // exact theoretical PSI = 0.07 * ln(0.17 / 0.03) ≈ 0.1214 (in default warn band [0.1, 0.25)).
      const ref = linspace(100, 0, 100);
      const cur = ref.map((v, idx) => (idx < 7 ? 99 : v));
      const res = computeDriftPsi(ref, cur);
      expect(res.psi).toBeGreaterThan(0.1);
      expect(res.psi).toBeLessThan(0.25);
      expect(res.status).toBe("warn");
    });

    it("handles constant reference distributions shifted in current", () => {
      const ref = Array.from({ length: 50 }, () => 5);
      const cur = Array.from({ length: 50 }, () => 8);
      const res = computeDriftPsi(ref, cur);
      expect(res.psi).toBeGreaterThan(0.25);
      expect(res.status).toBe("alert");
      expect(res.ksStat).toBe(1);
      expect(res.ksApproxP).toBeLessThan(1e-6);
    });

    it("groups and sorts feature drift summary descending by PSI", () => {
      const base = linspace(100, 0, 10);
      const rows: FeatureDriftRow[] = [];
      for (const v of base) {
        rows.push({ feature: "stable_feat", split: "ref", value: v });
        rows.push({ feature: "stable_feat", split: "cur", value: v });

        rows.push({ feature: "severe_feat", split: "baseline", value: v });
        rows.push({ feature: "severe_feat", split: "current", value: v + 8 });

        rows.push({ feature: "mild_feat", split: "baseline", value: v });
        rows.push({ feature: "mild_feat", split: "cur", value: v + 1.5 });
      }

      const summary = computeFeatureDriftSummary(rows);
      expect(summary.map((s) => s.feature)).toEqual([
        "severe_feat",
        "mild_feat",
        "stable_feat"
      ]);
      expect(summary[0].status).toBe("alert");
      expect(summary[2].psi).toBe(0);
      expect(summary[2].status).toBe("stable");
    });
  });

  describe("computeAbSequentialTest & normal helpers", () => {
    it("computes normalCdf and normalInvCdf accurately", () => {
      expect(normalCdf(0)).toBeCloseTo(0.5, 6);
      expect(normalCdf(1.959964)).toBeCloseTo(0.975, 6);
      expect(normalCdf(-1.959964)).toBeCloseTo(0.025, 6);
      expect(normalInvCdf(0.5)).toBeCloseTo(0, 9);
      expect(normalInvCdf(0.975)).toBeCloseTo(1.9599639845, 7);
      expect(normalInvCdf(0.025)).toBeCloseTo(-1.9599639845, 7);
      for (const p of [0.001, 0.05, 0.25, 0.5, 0.75, 0.95, 0.999]) {
        expect(normalCdf(normalInvCdf(p))).toBeCloseTo(p, 6);
      }
    });

    it("handles empty and single-variant inputs safely", () => {
      const empty = computeAbSequentialTest([]);
      expect(empty.decision).toBe("continue");
      expect(empty.steps).toEqual([]);

      const single = computeAbSequentialTest([
        { step: 1, variant: "A", conversions: 10, visitors: 100 }
      ]);
      expect(single.decision).toBe("continue");
      expect(single.variantB).toBeNull();
    });

    it("detects strong winner_b with decreasing O'Brien-Fleming boundaries", () => {
      const rows: AbSequentialRow[] = [
        { step: 1, variant: "A", conversions: 20, visitors: 200 },
        { step: 1, variant: "B", conversions: 38, visitors: 200 },
        { step: 2, variant: "A", conversions: 42, visitors: 400 },
        { step: 2, variant: "B", conversions: 78, visitors: 400 },
        { step: 3, variant: "A", conversions: 60, visitors: 600 },
        { step: 3, variant: "B", conversions: 120, visitors: 600 },
        { step: 4, variant: "A", conversions: 80, visitors: 800 },
        { step: 4, variant: "B", conversions: 160, visitors: 800 }
      ];

      const res = computeAbSequentialTest(rows);
      expect(res.isCumulativeInput).toBe(true);
      expect(res.decision).toBe("winner_b");
      expect(res.stoppedAtStep).not.toBeNull();
      expect(res.finalStep).not.toBeNull();
      expect(res.finalStep!.rateA).toBeCloseTo(0.1, 10);
      expect(res.finalStep!.rateB).toBeCloseTo(0.2, 10);
      expect(res.finalStep!.relativeLiftPct).toBeCloseTo(100, 10);
      expect(res.finalStep!.zStat).toBeGreaterThan(5);
      expect(res.finalStep!.pValue).toBeLessThan(1e-6);
      expect(res.finalStep!.ciLower).toBeGreaterThan(0);

      // O'Brien-Fleming boundary decreases strictly and hits zAlpha at t = 1.
      expect(res.steps[0].zBound).toBeGreaterThan(res.steps[1].zBound);
      expect(res.steps[1].zBound).toBeGreaterThan(res.steps[2].zBound);
      expect(res.steps[3].zBound).toBeCloseTo(res.zAlpha, 9);
    });

    it("detects strong winner_a when control outperforms treatment", () => {
      const rows: AbSequentialRow[] = [
        { step: 1, variant: "A", conversions: 100, visitors: 500 },
        { step: 1, variant: "B", conversions: 40, visitors: 500 },
        { step: 2, variant: "A", conversions: 200, visitors: 1000 },
        { step: 2, variant: "B", conversions: 80, visitors: 1000 }
      ];
      const res = computeAbSequentialTest(rows);
      expect(res.decision).toBe("winner_a");
      expect(res.finalStep!.zStat).toBeLessThan(-5);
      expect(res.finalStep!.ciUpper).toBeLessThan(0);
    });

    it("holds on null effect (continue for moderate N, futility for large flat N)", () => {
      const moderateNull: AbSequentialRow[] = [
        { step: 1, variant: "A", conversions: 20, visitors: 200 },
        { step: 1, variant: "B", conversions: 21, visitors: 200 },
        { step: 2, variant: "A", conversions: 40, visitors: 400 },
        { step: 2, variant: "B", conversions: 42, visitors: 400 }
      ];
      const resMod = computeAbSequentialTest(moderateNull);
      expect(resMod.decision).toBe("continue");
      expect(resMod.stoppedAtStep).toBeNull();
      expect(resMod.finalStep!.ciLower).toBeLessThan(0);
      expect(resMod.finalStep!.ciUpper).toBeGreaterThan(0);

      const largeNull: AbSequentialRow[] = [
        { step: 1, variant: "A", conversions: 50, visitors: 500 },
        { step: 1, variant: "B", conversions: 50, visitors: 500 },
        { step: 2, variant: "A", conversions: 120, visitors: 1200 },
        { step: 2, variant: "B", conversions: 120, visitors: 1200 }
      ];
      const resLarge = computeAbSequentialTest(largeNull);
      expect(resLarge.decision).toBe("futility");
      expect(resLarge.finalStep!.zStat).toBe(0);
    });

    it("auto-detects incremental step counts and sorts numeric steps numerically", () => {
      const rows: AbSequentialRow[] = [
        { step: 10, variant: "A", conversions: 20, visitors: 200 },
        { step: 10, variant: "B", conversions: 40, visitors: 200 },
        { step: 2, variant: "A", conversions: 30, visitors: 300 },
        { step: 2, variant: "B", conversions: 60, visitors: 300 },
        { step: 1, variant: "A", conversions: 10, visitors: 100 },
        { step: 1, variant: "B", conversions: 20, visitors: 100 }
      ];
      const res = computeAbSequentialTest(rows);
      expect(res.steps.map((s) => s.step)).toEqual(["1", "2", "10"]);
      // Step 2 (300) -> Step 10 (200) drops, so auto-detected as incremental!
      expect(res.isCumulativeInput).toBe(false);
      expect(res.finalStep!.visitorsA).toBe(600);
      expect(res.finalStep!.conversionsA).toBe(60);
      expect(res.finalStep!.visitorsB).toBe(600);
      expect(res.finalStep!.conversionsB).toBe(120);
      expect(res.decision).toBe("winner_b");
    });
  });
});
