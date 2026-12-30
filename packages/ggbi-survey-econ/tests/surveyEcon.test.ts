import { describe, expect, it } from "vitest";
import {
  computeBumpRankings,
  computeEventStudyDid,
  computeLikertDiverging,
  computeMmmSaturation,
  computeMultiModelCoefs,
  hillMarginalRoi,
  hillValue
} from "@ggbi/survey-econ";

describe("@ggbi/survey-econ engines", () => {
  it("computeLikertDiverging splits odd neutral 50/50 and computes exact net agreement", () => {
    const rows = [
      { item: "Clarity", response: "Strongly Disagree", weight: 10 },
      { item: "Clarity", response: "Disagree", weight: 10 },
      { item: "Clarity", response: "Neutral", weight: 20 },
      { item: "Clarity", response: "Agree", weight: 30 },
      { item: "Clarity", response: "Strongly Agree", weight: 30 },
      { item: "Speed", response: "Strongly Disagree", weight: 40 },
      { item: "Speed", response: "Neutral", weight: 20 },
      { item: "Speed", response: "Strongly Agree", weight: 40 }
    ];
    const res = computeLikertDiverging(rows, { neutralSplit: true });
    expect(res.scaleSize).toBe(5);
    expect(res.levels).toEqual([
      "Strongly Disagree",
      "Disagree",
      "Neutral",
      "Agree",
      "Strongly Agree"
    ]);
    expect(res.items[0].item).toBe("Clarity"); // net +40 > 0
    expect(res.items[0].negativePct).toBeCloseTo(20, 9);
    expect(res.items[0].neutralPct).toBeCloseTo(20, 9);
    expect(res.items[0].positivePct).toBeCloseTo(60, 9);
    expect(res.items[0].netAgreement).toBeCloseTo(40, 9);

    const neutSeg = res.items[0].segments.find((s) => s.polarity === "neutral")!;
    expect(neutSeg.x0).toBeCloseTo(-10, 9);
    expect(neutSeg.x1).toBeCloseTo(10, 9);

    expect(res.items[1].netAgreement).toBeCloseTo(0, 9);
  });

  it("computeBumpRankings tracks ranks and deltas deterministically", () => {
    const rows = [
      { entity: "Python", period: 2023, value: 15 },
      { entity: "TypeScript", period: 2023, value: 5 },
      { entity: "Rust", period: 2023, value: 2 },
      { entity: "Python", period: 2025, value: 18 },
      { entity: "TypeScript", period: 2025, value: 12 },
      { entity: "Rust", period: 2025, value: 14 }
    ];
    const res = computeBumpRankings(rows);
    expect(res.periods).toEqual(["2023", "2025"]);
    expect(res.maxRank).toBe(3);
    const rust = res.series.find((s) => s.entity === "Rust")!;
    expect(rust.startRank).toBe(3);
    expect(rust.endRank).toBe(2);
    expect(rust.rankDelta).toBe(1);
  });

  it("computeEventStudyDid verifies joint pre-trend Wald chi2 and post-ATT", () => {
    const rows = [
      { t: -3, estimate: 0.02, se: 0.1 },
      { t: -2, estimate: -0.01, se: 0.1 },
      { t: -1, estimate: 0.0, se: 0.0 },
      { t: 0, estimate: 1.0, se: 0.2 },
      { t: 1, estimate: 1.5, se: 0.2 },
      { t: 2, estimate: 2.0, se: 0.2 }
    ];
    const res = computeEventStudyDid(rows, { refPeriod: -1 });
    expect(res.preTrendDf).toBe(2);
    // chi2 = (0.02/0.1)^2 + (-0.01/0.1)^2 = 0.04 + 0.01 = 0.05
    expect(res.preTrendChi2).toBeCloseTo(0.05, 9);
    expect(res.preTrendPass).toBe(true);
    expect(res.postAtt).toBeCloseTo(1.5, 9);
    expect(res.postAttPValue).toBeLessThan(1e-6);
  });

  it("computeMultiModelCoefs produces 90% and 95% CIs and dodge offsets", () => {
    const rows = [
      { term: "Treatment", estimate: 1.0, se: 0.2, model: "OLS" },
      { term: "Treatment", estimate: 0.2, se: 0.2, model: "IV" }
    ];
    const res = computeMultiModelCoefs(rows, { nullValue: 0 });
    expect(res.models).toEqual(["OLS", "IV"]);
    expect(res.points[0].significant).toBe(true);
    expect(res.points[1].significant).toBe(false);
    expect(res.points[0].ci95Upper).toBeCloseTo(1 + 1.959963984540054 * 0.2, 9);
    expect(res.points[0].dodgeOffset).toBeLessThan(res.points[1].dodgeOffset);
  });

  it("computeMmmSaturation recovers Hill curve parameters and matches analytical derivative", () => {
    const S = 1000;
    const K = 200;
    const a = 1.5;
    const spends = [20, 50, 100, 150, 200, 300, 450, 600];
    const rows = spends.map((spend) => ({
      spend,
      response: hillValue(spend, S, K, a),
      channel: "Search"
    }));
    const res = computeMmmSaturation(rows);
    expect(res.channels).toHaveLength(1);
    const ch = res.channels[0];
    expect(ch.r2).toBeGreaterThan(0.9999);
    expect(Math.abs(ch.S - S) / S).toBeLessThan(0.01);
    expect(Math.abs(ch.K - K) / K).toBeLessThan(0.01);
    expect(Math.abs(ch.alpha - a) / a).toBeLessThan(0.01);

    // Finite-difference derivative check for hillMarginalRoi
    const x = 180;
    const eps = 1e-4;
    const fd = (hillValue(x + eps, S, K, a) - hillValue(x - eps, S, K, a)) / (2 * eps);
    expect(Math.abs(hillMarginalRoi(x, S, K, a) - fd)).toBeLessThan(1e-6);
  });
});
