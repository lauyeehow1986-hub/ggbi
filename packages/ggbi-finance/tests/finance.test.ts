import { describe, expect, it } from "vitest";
import {
  FINANCE_MODULE_VERSION,
  computeChainLadder,
  computeDrawdownAndVar,
  computeEfficientFrontier,
  computeIbcsBridge,
  evaluateNssYield,
  fitNelsonSiegelSvensson,
  normalInvCdf,
  parseTenorYears,
  type AssetInput,
  type LossTriangleCell
} from "../src/index.js";

function assertSimplex(weights: ReadonlyArray<number>, eps = 1e-9): void {
  const sum = weights.reduce((a, b) => a + b, 0);
  expect(sum).toBeCloseTo(1, 8);
  for (const w of weights) {
    expect(w).toBeGreaterThanOrEqual(-eps);
  }
}

describe("@ggbi/finance — metadata", () => {
  it("exports module version", () => {
    expect(FINANCE_MODULE_VERSION).toBe("0.1.0");
  });
});

describe("@ggbi/finance — efficientFrontier", () => {
  it("computes valid long-only Markowitz frontier, min-variance, max-Sharpe, and CAL from return series", () => {
    const assets: AssetInput[] = [
      { name: "Equities", returns: [0.05, -0.02, 0.08, 0.04, -0.03, 0.06, 0.02, 0.07, -0.01, 0.05, 0.03, 0.04] },
      { name: "Bonds", returns: [0.01, 0.015, 0.005, 0.012, 0.02, 0.008, 0.011, 0.006, 0.018, 0.01, 0.013, 0.009] },
      { name: "Gold", returns: [-0.01, 0.04, -0.005, 0.02, 0.05, -0.015, 0.01, 0.0, 0.03, -0.008, 0.02, 0.01] }
    ];
    const rf = 0.005;
    const res = computeEfficientFrontier(assets, { riskFreeRate: rf, nPoints: 25 });

    expect(res.assets).toHaveLength(3);
    expect(res.covarianceMatrix).toHaveLength(3);
    expect(res.correlationMatrix).toHaveLength(3);
    expect(res.frontier).toHaveLength(25);

    // Correlation diagonal is 1 and matrix is symmetric
    for (let i = 0; i < 3; i++) {
      expect(res.correlationMatrix[i][i]).toBeCloseTo(1, 10);
      for (let j = 0; j < 3; j++) {
        expect(res.covarianceMatrix[i][j]).toBeCloseTo(res.covarianceMatrix[j][i], 12);
        expect(res.correlationMatrix[i][j]).toBeCloseTo(res.correlationMatrix[j][i], 12);
      }
    }

    // Min-variance weights sum to 1 and are non-negative
    assertSimplex(res.minVariancePortfolio.weights);
    assertSimplex(res.maxSharpePortfolio.weights);

    // All frontier portfolios lie on the simplex and have vol >= min-variance vol
    for (const pt of res.frontier) {
      assertSimplex(pt.weights);
      expect(pt.volatility).toBeGreaterThanOrEqual(res.minVariancePortfolio.volatility - 1e-8);
    }

    // Min-variance portfolio is no riskier than any single asset
    for (const a of res.assets) {
      expect(res.minVariancePortfolio.volatility).toBeLessThanOrEqual(a.volatility + 1e-4);
    }

    // Max-Sharpe dominates every frontier point and single asset
    for (const pt of res.frontier) {
      expect(res.maxSharpePortfolio.sharpe).toBeGreaterThanOrEqual(pt.sharpe - 1e-7);
    }
    for (const a of res.assets) {
      expect(res.maxSharpePortfolio.sharpe).toBeGreaterThanOrEqual(a.sharpe - 1e-7);
    }

    // CAL passes exactly through (0, rf) and tangent portfolio
    expect(res.cal[0].volatility).toBeCloseTo(0, 12);
    expect(res.cal[0].expectedReturn).toBeCloseTo(rf, 12);
    expect(res.cal[1].volatility).toBeCloseTo(res.maxSharpePortfolio.volatility, 12);
    expect(res.cal[1].expectedReturn).toBeCloseTo(res.maxSharpePortfolio.expectedReturn, 12);
    if (res.cal.length > 2) {
      const last = res.cal[res.cal.length - 1];
      const slope = (last.expectedReturn - rf) / last.volatility;
      expect(slope).toBeCloseTo(res.maxSharpePortfolio.sharpe, 10);
    }
  });

  it("matches exact closed-form minimum-variance portfolio for 2 pre-aggregated assets", () => {
    // vol1 = 0.20, vol2 = 0.10, corr = 0 -> var1 = 0.04, var2 = 0.01
    // w1 = var2 / (var1 + var2) = 0.01 / 0.05 = 0.20, w2 = 0.80
    const res = computeEfficientFrontier(
      [
        { name: "Stock", meanReturn: 0.1, volatility: 0.2 },
        { name: "Bond", meanReturn: 0.05, volatility: 0.1 }
      ],
      {
        riskFreeRate: 0.03,
        correlationMatrix: [
          [1, 0],
          [0, 1]
        ],
        ridge: 0
      }
    );

    expect(res.minVariancePortfolio.weights[0]).toBeCloseTo(0.2, 10);
    expect(res.minVariancePortfolio.weights[1]).toBeCloseTo(0.8, 10);
    expect(res.minVariancePortfolio.expectedReturn).toBeCloseTo(0.06, 10);
    expect(res.minVariancePortfolio.volatility).toBeCloseTo(Math.sqrt(0.008), 10);
    expect(res.maxSharpePortfolio.sharpe).toBeCloseTo(Math.hypot(0.07 / 0.2, 0.02 / 0.1), 8);
  });

  it("handles 1 asset, constant series, NaNs/nulls, and singular covariance gracefully", () => {
    const single = computeEfficientFrontier([{ name: "Only", returns: [0.02, 0.04, null, NaN, 0.03] }]);
    expect(single.assets).toHaveLength(1);
    expect(single.assets[0].nObservations).toBe(3);
    expect(single.minVariancePortfolio.weights).toEqual([1]);
    expect(single.warnings.length).toBeGreaterThan(0);

    const singular = computeEfficientFrontier([
      { name: "A", returns: [0.01, 0.02, 0.03, 0.04] },
      { name: "A_dup", returns: [0.01, 0.02, 0.03, 0.04] },
      { name: "Const", returns: [0.02, 0.02, 0.02, 0.02] }
    ]);
    assertSimplex(singular.minVariancePortfolio.weights);
    assertSimplex(singular.maxSharpePortfolio.weights);
    expect(Number.isFinite(singular.maxSharpePortfolio.sharpe)).toBe(true);
    expect(singular.warnings.some((w) => w.includes("constant"))).toBe(true);

    const empty = computeEfficientFrontier([]);
    expect(empty.assets).toHaveLength(0);
    expect(empty.frontier).toHaveLength(0);
    expect(empty.warnings.length).toBeGreaterThan(0);
  });
});

describe("@ggbi/finance — drawdownVar", () => {
  it("computes underwater drawdown <= 0, exact peak/trough/recovery, and CVaR <= VaR on returns", () => {
    const returns = [0.05, 0.02, -0.1, -0.05, 0.08, 0.1, 0.03, -0.04, -0.02, 0.01, -0.12, 0.04, 0.02, 0.01, -0.01, 0.03, 0.02, -0.03, 0.01, 0.02];
    const res = computeDrawdownAndVar(
      returns.map((value, i) => ({ label: `T${i}`, value })),
      { inputMode: "auto", confidence: 0.9, riskFreeRate: 0.02, periodsPerYear: 252 }
    );

    expect(res.detectedMode).toBe("returns");
    expect(res.nObservations).toBe(20);
    expect(res.nReturns).toBe(20);
    for (const pt of res.series) {
      expect(pt.drawdown).toBeLessThanOrEqual(0);
      expect(pt.wealthIndex).toBeLessThanOrEqual(pt.peakWealth + 1e-12);
    }

    // Exact deepest drawdown is peak idx 6 to trough idx 10: 0.96 * 0.98 * 1.01 * 0.88 - 1 = -0.16380928
    expect(res.peakIndex).toBe(6);
    expect(res.troughIndex).toBe(10);
    expect(res.maxDrawdown).toBeCloseTo(0.96 * 0.98 * 1.01 * 0.88 - 1, 10);
    expect(res.recoveryIndex).toBeNull();

    // Tail ordering: cvarHistorical <= varHistorical and |cvarLoss| >= |varLoss|
    expect(res.cvarHistorical).toBeLessThanOrEqual(res.varHistorical + 1e-12);
    expect(res.cvarLoss).toBeGreaterThanOrEqual(res.varLoss - 1e-12);
    expect(res.varLoss).toBeCloseTo(-res.varHistorical, 12);
    expect(res.cvarLoss).toBeCloseTo(-res.cvarHistorical, 12);
    expect(Number.isFinite(res.sharpeRatio)).toBe(true);
    expect(Number.isFinite(res.sortinoRatio)).toBe(true);
    expect(Number.isFinite(res.calmarRatio)).toBe(true);
  });

  it("auto-detects price series and reduces Cornish-Fisher VaR to normal VaR when symmetric/mesokurtic", () => {
    const prices = [100, 110, 120, 90, 96, 120, 126];
    const res = computeDrawdownAndVar(
      prices.map((value, i) => ({ label: `D${i}`, value })),
      { inputMode: "auto", confidence: 0.95, annualize: false }
    );
    expect(res.detectedMode).toBe("prices");
    expect(res.nReturns).toBe(6);
    expect(res.maxDrawdown).toBeCloseTo(90 / 120 - 1, 12); // -25%
    expect(res.peakIndex).toBe(2);
    expect(res.troughIndex).toBe(3);
    expect(res.recoveryIndex).toBe(5);
    expect(res.totalReturn).toBeCloseTo(0.26, 12);
    expect(res.varCornishFisher).toBeCloseTo(
      res.meanReturn +
        (normalInvCdf(0.05) +
          ((normalInvCdf(0.05) ** 2 - 1) * res.skewness) / 6 +
          ((normalInvCdf(0.05) ** 3 - 3 * normalInvCdf(0.05)) * res.excessKurtosis) / 24 -
          ((2 * normalInvCdf(0.05) ** 3 - 5 * normalInvCdf(0.05)) * res.skewness ** 2) / 36) *
          res.volatility,
      10
    );
  });

  it("handles empty, single row, and NaN inputs gracefully", () => {
    const empty = computeDrawdownAndVar([]);
    expect(empty.nObservations).toBe(0);
    expect(empty.maxDrawdown).toBe(0);
    expect(empty.warnings.length).toBeGreaterThan(0);

    const single = computeDrawdownAndVar([{ value: 100 }, { value: NaN }, { value: null }]);
    expect(single.detectedMode).toBe("prices");
    expect(single.nObservations).toBe(1);
    expect(single.nReturns).toBe(0);
    expect(single.sharpeRatio).toBe(0);
    expect(single.warnings.length).toBeGreaterThanOrEqual(2);
  });
});

describe("@ggbi/finance — lossTriangle (Chain-Ladder & Mack)", () => {
  it("matches exact analytical link ratios, CDFs, ultimates, IBNR, and Mack variance on a textbook 4x4 triangle", () => {
    const cells: LossTriangleCell[] = [
      { origin: 2020, dev: 1, value: 100 },
      { origin: 2020, dev: 2, value: 150 },
      { origin: 2020, dev: 3, value: 180 },
      { origin: 2020, dev: 4, value: 198 },
      { origin: 2021, dev: 1, value: 200 },
      { origin: 2021, dev: 2, value: 320 },
      { origin: 2021, dev: 3, value: 384 },
      { origin: 2022, dev: 1, value: 300 },
      { origin: 2022, dev: 2, value: 465 },
      { origin: 2023, dev: 1, value: 400 }
    ];
    const res = computeChainLadder(cells);

    expect(res.origins).toEqual(["2020", "2021", "2022", "2023"]);
    expect(res.developments).toEqual(["1", "2", "3", "4"]);
    expect(res.linkRatios[0]).toBeCloseTo(935 / 600, 12);
    expect(res.linkRatios[1]).toBeCloseTo(1.2, 12);
    expect(res.linkRatios[2]).toBeCloseTo(1.1, 12);

    expect(res.cumulativeFactors[0]).toBeCloseTo(2.057, 12);
    expect(res.cumulativeFactors[1]).toBeCloseTo(1.32, 12);
    expect(res.cumulativeFactors[2]).toBeCloseTo(1.1, 12);
    expect(res.cumulativeFactors[3]).toBeCloseTo(1.0, 12);

    expect(res.originSummaries[0].ibnr).toBeCloseTo(0, 12);
    expect(res.originSummaries[1].ultimate).toBeCloseTo(422.4, 10);
    expect(res.originSummaries[1].ibnr).toBeCloseTo(38.4, 10);
    expect(res.originSummaries[2].ultimate).toBeCloseTo(613.8, 10);
    expect(res.originSummaries[2].ibnr).toBeCloseTo(148.8, 10);
    expect(res.originSummaries[3].ultimate).toBeCloseTo(822.8, 10);
    expect(res.originSummaries[3].ibnr).toBeCloseTo(422.8, 10);

    expect(res.totalLatestPaid).toBeCloseTo(1447, 10);
    expect(res.totalUltimate).toBeCloseTo(2057, 10);
    expect(res.totalIbnr).toBeCloseTo(610, 10);
    expect(res.mackSigmaSq[0]).toBeCloseTo(17 / 48, 10);
    expect(res.mackSigmaSq[1]).toBeCloseTo(0, 10);
    expect(res.originSummaries[3].mackStdError).toBeGreaterThan(0);
    expect(res.totalMackStdError).toBeCloseTo(res.originSummaries[3].mackStdError, 10);
    expect(res.isProjected[3][3]).toBe(true);
    expect(res.isProjected[0][3]).toBe(false);
  });

  it("supports incremental triangles, Mack cross-origin covariance, 2x2 triangles, and empty inputs", () => {
    const incCells: LossTriangleCell[] = [
      { origin: "Y1", dev: 1, value: 100 },
      { origin: "Y1", dev: 2, value: 50 },
      { origin: "Y1", dev: 3, value: 30 },
      { origin: "Y1", dev: 4, value: 18 },
      { origin: "Y2", dev: 1, value: 200 },
      { origin: "Y2", dev: 2, value: 120 },
      { origin: "Y2", dev: 3, value: 70 },
      { origin: "Y3", dev: 1, value: 300 },
      { origin: "Y3", dev: 2, value: 165 },
      { origin: "Y4", dev: 1, value: 400 }
    ];
    const res = computeChainLadder(incCells, { inputType: "incremental" });
    expect(res.observedMatrix[0]).toEqual([100, 150, 180, 198]);
    const sumOriginVar = res.originSummaries.reduce((s, r) => s + r.mackVariance, 0);
    expect(res.totalMackVariance).toBeGreaterThan(sumOriginVar);
    expect(res.totalMackStdError).toBeCloseTo(Math.sqrt(res.totalMackVariance), 12);

    const tiny = computeChainLadder([
      { origin: 1, dev: 1, value: 100 },
      { origin: 1, dev: 2, value: 150 },
      { origin: 2, dev: 1, value: 200 }
    ]);
    expect(tiny.linkRatios).toEqual([1.5]);
    expect(tiny.totalIbnr).toBeCloseTo(100, 10);

    const zeroAndEmpty = computeChainLadder([]);
    expect(zeroAndEmpty.totalUltimate).toBe(0);
    expect(zeroAndEmpty.warnings.length).toBeGreaterThan(0);

    const zeros = computeChainLadder([
      { origin: 1, dev: 1, value: 0 },
      { origin: 1, dev: 2, value: 0 },
      { origin: 2, dev: 1, value: 0 }
    ]);
    expect(zeros.linkRatios[0]).toBe(1);
    expect(zeros.warnings.length).toBeGreaterThan(0);
  });
});

describe("@ggbi/finance — ibcsBridge", () => {
  it("auto-infers start/delta/subtotal/end and satisfies exact reconciliation end === start + sum(deltas)", () => {
    const res = computeIbcsBridge([
      { label: "PY Revenue", value: 1000 },
      { label: "Volume", value: 180 },
      { label: "Price", value: 70 },
      { label: "Gross Margin", value: 1250 },
      { label: "FX", value: -90 },
      { label: "Churn", value: -60 },
      { label: "CY Revenue", value: 1100 }
    ]);

    expect(res.reconciled).toBe(true);
    expect(res.startValue).toBe(1000);
    expect(res.endValue).toBe(1100);
    expect(res.totalDelta).toBe(100);
    expect(res.endValue).toBeCloseTo(res.startValue + res.totalDelta, 12);

    expect(res.steps[0].kind).toBe("start");
    expect(res.steps[0].polarity).toBe("base");
    expect(res.steps[1].polarity).toBe("positive");
    expect(res.steps[1].y0).toBe(1000);
    expect(res.steps[1].y1).toBe(1180);
    expect(res.steps[1].pctVsBaseline).toBeCloseTo(0.18, 12);
    expect(res.steps[3].kind).toBe("subtotal");
    expect(res.steps[3].polarity).toBe("subtotal");
    expect(res.steps[4].polarity).toBe("negative");
    expect(res.steps[6].kind).toBe("end");
    expect(res.steps[6].polarity).toBe("end");
  });

  it("handles explicit kinds, missing end value, reconciliation mismatch, empty, and single item", () => {
    const computedEnd = computeIbcsBridge([
      { label: "Start", value: 200, kind: "start" },
      { label: "Up", value: 50, kind: "delta" },
      { label: "Down", value: -20, kind: "delta" },
      { label: "End", value: null, kind: "end" }
    ]);
    expect(computedEnd.reconciled).toBe(true);
    expect(computedEnd.endValue).toBe(230);

    const mismatch = computeIbcsBridge([
      { label: "Start", value: 100 },
      { label: "Add", value: 20 },
      { label: "End", value: 150 }
    ]);
    expect(mismatch.reconciled).toBe(false);
    expect(mismatch.reconciliationDiff).toBe(30);
    expect(mismatch.warnings.length).toBeGreaterThan(0);

    const empty = computeIbcsBridge([]);
    expect(empty.steps).toHaveLength(0);
    expect(empty.warnings.length).toBeGreaterThan(0);

    const single = computeIbcsBridge([{ label: "Only", value: 42 }]);
    expect(single.steps).toHaveLength(1);
    expect(single.steps[0].kind).toBe("start");
    expect(single.endValue).toBe(42);
  });
});

describe("@ggbi/finance — yieldCurveNss", () => {
  it("parses standard, fractional, compound, and numeric tenors accurately", () => {
    expect(parseTenorYears("1M")).toBeCloseTo(1 / 12, 10);
    expect(parseTenorYears("3M")).toBeCloseTo(0.25, 10);
    expect(parseTenorYears("6M")).toBeCloseTo(0.5, 10);
    expect(parseTenorYears("9M")).toBeCloseTo(0.75, 10);
    expect(parseTenorYears("1Y")).toBeCloseTo(1, 10);
    expect(parseTenorYears("2Y")).toBeCloseTo(2, 10);
    expect(parseTenorYears("3Y")).toBeCloseTo(3, 10);
    expect(parseTenorYears("5Y")).toBeCloseTo(5, 10);
    expect(parseTenorYears("7Y")).toBeCloseTo(7, 10);
    expect(parseTenorYears("10Y")).toBeCloseTo(10, 10);
    expect(parseTenorYears("20Y")).toBeCloseTo(20, 10);
    expect(parseTenorYears("30Y")).toBeCloseTo(30, 10);
    expect(parseTenorYears("6W")).toBeCloseTo(6 / 52, 10);
    expect(parseTenorYears("1Y6M")).toBeCloseTo(1.5, 10);
    expect(parseTenorYears("2.5")).toBeCloseTo(2.5, 10);
    expect(parseTenorYears(7)).toBe(7);
    expect(parseTenorYears("invalid")).toBeNull();
    expect(parseTenorYears(-1)).toBeNull();
  });

  it("recovers a synthetic NSS yield curve with R^2 > 0.999 and detects normal vs inverted curves", () => {
    const tenors = ["1M", "3M", "6M", "9M", "1Y", "2Y", "3Y", "5Y", "7Y", "10Y", "20Y", "30Y"];
    const trueNormal = { beta0: 4.6, beta1: -2.1, beta2: 0.9, beta3: -0.6, tau1: 1.4, tau2: 4.8 };
    const normalPts = tenors.map((tenor) => ({
      tenor,
      yield: evaluateNssYield(parseTenorYears(tenor)!, trueNormal)
    }));

    const fitNormal = fitNelsonSiegelSvensson(normalPts);
    expect(fitNormal.model).toBe("nss");
    expect(fitNormal.rSquared).toBeGreaterThan(0.999);
    expect(fitNormal.rmse).toBeLessThan(0.01);
    expect(fitNormal.spread10y2y).toBeGreaterThan(0);
    expect(fitNormal.spread10y3m).toBeGreaterThan(0);
    expect(fitNormal.isInverted).toBe(false);

    // Inverted curve: short rates > long rates
    const trueInv = { beta0: 3.4, beta1: 2.1, beta2: -0.5, beta3: 0.4, tau1: 1.8, tau2: 5.0 };
    const invPts = tenors.map((tenor) => ({
      tenor,
      yield: evaluateNssYield(parseTenorYears(tenor)!, trueInv)
    }));

    const fitInv = fitNelsonSiegelSvensson(invPts);
    expect(fitInv.rSquared).toBeGreaterThan(0.999);
    expect(fitInv.spread10y2y).toBeLessThan(0);
    expect(fitInv.spread10y3m).toBeLessThan(0);
    expect(fitInv.isInverted).toBe(true);
  });

  it("falls back to 4-parameter NS for < 6 points and handles empty/single/NaN inputs", () => {
    const fourPts = [
      { tenor: "3M", yield: 3.1 },
      { tenor: "2Y", yield: 3.6 },
      { tenor: "5Y", yield: 4.0 },
      { tenor: "10Y", yield: 4.4 }
    ];
    const nsFit = fitNelsonSiegelSvensson(fourPts);
    expect(nsFit.model).toBe("ns");
    expect(nsFit.params.beta3).toBe(0);
    expect(nsFit.rSquared).toBeGreaterThan(0.99);

    const empty = fitNelsonSiegelSvensson([]);
    expect(empty.observed).toHaveLength(0);
    expect(empty.isInverted).toBe(false);
    expect(empty.warnings.length).toBeGreaterThan(0);

    const singleAndBad = fitNelsonSiegelSvensson([
      { tenor: "bad", yield: 3.0 },
      { tenor: "5Y", yield: NaN },
      { tenor: "10Y", yield: 4.2 }
    ]);
    expect(singleAndBad.observed).toHaveLength(1);
    expect(singleAndBad.warnings.length).toBeGreaterThanOrEqual(2);
  });
});
