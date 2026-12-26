import { describe, it, expect } from "vitest";
import {
  STATS_MODULE_VERSION,
  Z_95,
  Z_998,
  logGamma,
  regularizedGammaP,
  regularizedGammaQ,
  regularizedIncompleteBeta,
  normalCdf,
  normalQuantile,
  studentTCdf,
  studentTQuantile,
  studentTPValueTwoSided,
  chiSquarePValue,
  computeSpiegelhalterFunnel,
  computeKde,
  computeQuantiles,
  computeBoxplotStats,
  computeOls,
  computeLoess,
  normalizeMatrix,
  computePairDistance,
  computeDistanceMatrix,
  clusterAxis,
  computeClusteredHeatmap,
  computeKaplanMeier,
  computeStratifiedKaplanMeier,
  computeForestMeta,
  computeBlandAltman
} from "@ggbi/stats";

describe("@ggbi/stats distributions", () => {
  it("preserves module version", () => {
    expect(STATS_MODULE_VERSION).toBe("0.1.0");
  });

  it("computes logGamma accurately", () => {
    expect(logGamma(1)).toBeCloseTo(0, 12);
    expect(logGamma(5)).toBeCloseTo(Math.log(24), 12);
    expect(logGamma(0.5)).toBeCloseTo(Math.log(Math.sqrt(Math.PI)), 12);
    expect(logGamma(10)).toBeCloseTo(Math.log(362880), 11);
  });

  it("computes normalCdf and normalQuantile inverse pair to < 1e-9", () => {
    const probs = [1e-6, 0.001, 0.025, 0.05, 0.1, 0.25, 0.5, 0.75, 0.9, 0.95, 0.975, 0.999, 1 - 1e-6];
    for (const p of probs) {
      const z = normalQuantile(p);
      expect(Math.abs(normalCdf(z) - p)).toBeLessThan(1e-9);
    }
    expect(normalQuantile(0.975)).toBeCloseTo(Z_95, 9);
    expect(normalQuantile(0.999)).toBeCloseTo(Z_998, 9);
    expect(normalCdf(0)).toBe(0.5);
    expect(normalCdf(Number.POSITIVE_INFINITY)).toBe(1);
    expect(normalCdf(Number.NEGATIVE_INFINITY)).toBe(0);
    expect(normalQuantile(0)).toBe(Number.NEGATIVE_INFINITY);
    expect(normalQuantile(1)).toBe(Number.POSITIVE_INFINITY);
    expect(Number.isNaN(normalQuantile(-0.1))).toBe(true);
    expect(Number.isNaN(normalQuantile(1.1))).toBe(true);
  });

  it("computes regularized incomplete gamma and beta identities", () => {
    expect(regularizedGammaP(2, 1.5) + regularizedGammaQ(2, 1.5)).toBeCloseTo(1, 12);
    expect(regularizedGammaP(0.5, 0)).toBe(0);
    expect(regularizedGammaQ(0.5, 0)).toBe(1);
    expect(regularizedIncompleteBeta(0.5, 2, 2)).toBeCloseTo(0.5, 12);
    expect(regularizedIncompleteBeta(0.3, 1, 3)).toBeCloseTo(1 - Math.pow(0.7, 3), 12);
  });

  it("computes Student t CDF, quantiles, and two-sided p-values", () => {
    // Textbook t_{0.975, df} values
    expect(studentTQuantile(0.975, 1)).toBeCloseTo(12.7062047364, 8);
    expect(studentTQuantile(0.975, 2)).toBeCloseTo(4.3026527299, 8);
    expect(studentTQuantile(0.975, 9)).toBeCloseTo(2.2621571628, 8);
    expect(studentTQuantile(0.975, 20)).toBeCloseTo(2.0859634473, 8);
    expect(studentTQuantile(0.975, Number.POSITIVE_INFINITY)).toBeCloseTo(Z_95, 9);
    expect(studentTQuantile(0.025, 9)).toBeCloseTo(-2.2621571628, 8);

    // Round-trip CDF(Quantile(p, df), df) == p
    for (const df of [1, 2, 3, 5, 12, 50, 200]) {
      for (const p of [0.005, 0.025, 0.25, 0.5, 0.75, 0.975, 0.995]) {
        const t = studentTQuantile(p, df);
        expect(Math.abs(studentTCdf(t, df) - p)).toBeLessThan(1e-9);
      }
    }

    expect(studentTPValueTwoSided(2.2621571628, 9)).toBeCloseTo(0.05, 7);
    expect(studentTPValueTwoSided(0, 10)).toBe(1);
    expect(studentTPValueTwoSided(Number.POSITIVE_INFINITY, 10)).toBe(0);
  });

  it("computes chi-square upper-tail p-values accurately", () => {
    expect(chiSquarePValue(0, 1)).toBe(1);
    expect(chiSquarePValue(3.8414588207, 1)).toBeCloseTo(0.05, 7);
    expect(chiSquarePValue(5.9914645471, 2)).toBeCloseTo(0.05, 7);
    expect(chiSquarePValue(10.8275661707, 1)).toBeCloseTo(0.001, 7);
    expect(chiSquarePValue(Number.POSITIVE_INFINITY, 3)).toBe(0);
  });
});

describe("@ggbi/stats Spiegelhalter funnel", () => {
  // Exact live MCP oracle output from ggbi_ggbi-mcp::validate_statistical_oracle
  // (spiegelhalter_funnel, mode=binomial, adjustOverdispersion=true)
  const binomialPoints = [
    { id: "H1", numerator: 12, denominator: 100 },
    { id: "H2", numerator: 25, denominator: 120 },
    { id: "H3", numerator: 4, denominator: 80 },
    { id: "H4", numerator: 38, denominator: 200 },
    { id: "H5", numerator: 5, denominator: 20 },
    { id: "H6", numerator: 15, denominator: 150 },
    { id: "H7", numerator: 42, denominator: 160 },
    { id: "H8", numerator: 18, denominator: 90 },
    { id: "H9", numerator: 2, denominator: 50 },
    { id: "H10", numerator: 22, denominator: 110 }
  ];

  const oracleBinomialAdjusted = {
    target: 0.169444,
    overdispersionPhi: 3.492428,
    points: [
      { id: "H1", rate: 0.12, se: 0.070107, lower95: 0.032037, upper95: 0.306852, lower998: 0, upper998: 0.386092, status: "in-control" },
      { id: "H2", rate: 0.208333, se: 0.063999, lower95: 0.044009, upper95: 0.29488, lower998: 0, upper998: 0.367215, status: "in-control" },
      { id: "H3", rate: 0.05, se: 0.078382, lower95: 0.015818, upper95: 0.32307, lower998: 0, upper998: 0.411663, status: "in-control" },
      { id: "H4", rate: 0.19, se: 0.049573, lower95: 0.072283, upper95: 0.266606, lower998: 0.016252, upper998: 0.322637, status: "in-control" },
      { id: "H5", rate: 0.25, se: 0.156764, lower95: 0, upper95: 0.476697, lower998: 0, upper998: 0.653882, status: "in-control" },
      { id: "H6", rate: 0.1, se: 0.057242, lower95: 0.057252, upper95: 0.281637, lower998: 0, upper998: 0.346336, status: "in-control" },
      { id: "H7", rate: 0.2625, se: 0.055424, lower95: 0.060814, upper95: 0.278074, lower998: 0, upper998: 0.340719, status: "in-control" },
      { id: "H8", rate: 0.2, se: 0.073899, lower95: 0.024604, upper95: 0.314284, lower998: 0, upper998: 0.397811, status: "in-control" },
      { id: "H9", rate: 0.04, se: 0.099146, lower95: 0, upper95: 0.363768, lower998: 0, upper998: 0.47583, status: "in-control" },
      { id: "H10", rate: 0.2, se: 0.066844, lower95: 0.038432, upper95: 0.300457, lower998: 0, upper998: 0.376009, status: "in-control" }
    ]
  };

  it("matches MCP oracle for binomial overdispersion-adjusted funnel (< 1e-6)", () => {
    const res = computeSpiegelhalterFunnel(binomialPoints, {
      mode: "binomial",
      adjustOverdispersion: true
    });
    expect(res.mode).toBe("binomial");
    expect(res.adjusted).toBe(true);
    expect(Math.abs(res.target - oracleBinomialAdjusted.target)).toBeLessThan(1e-6);
    expect(Math.abs(res.overdispersionPhi - oracleBinomialAdjusted.overdispersionPhi)).toBeLessThan(1e-6);
    expect(res.limitsCurve.length).toBe(80);
    for (let i = 0; i < res.points.length; i++) {
      const actual = res.points[i];
      const expected = oracleBinomialAdjusted.points[i];
      expect(actual.id).toBe(expected.id);
      expect(actual.status).toBe(expected.status);
      expect(Math.abs(actual.rate - expected.rate)).toBeLessThan(1e-6);
      expect(Math.abs(actual.se - expected.se)).toBeLessThan(1e-6);
      expect(Math.abs(actual.lower95 - expected.lower95)).toBeLessThan(1e-6);
      expect(Math.abs(actual.upper95 - expected.upper95)).toBeLessThan(1e-6);
      expect(Math.abs(actual.lower998 - expected.lower998)).toBeLessThan(1e-6);
      expect(Math.abs(actual.upper998 - expected.upper998)).toBeLessThan(1e-6);
    }
  });

  // Exact live MCP oracle output from ggbi_ggbi-mcp::validate_statistical_oracle
  // (spiegelhalter_funnel, mode=poisson_smr, adjustOverdispersion=false)
  const poissonPoints = [
    { id: "P1", numerator: 10, denominator: 12 },
    { id: "P2", numerator: 28, denominator: 15 },
    { id: "P3", numerator: 4, denominator: 10 },
    { id: "P4", numerator: 45, denominator: 40 },
    { id: "P5", numerator: 18, denominator: 20 },
    { id: "P6", numerator: 32, denominator: 25 },
    { id: "P7", numerator: 6, denominator: 16 },
    { id: "P8", numerator: 55, denominator: 50 }
  ];

  const oraclePoisson = {
    target: 1,
    overdispersionPhi: 3.091875,
    points: [
      { id: "P1", rate: 0.833333, se: 0.288675, lower95: 0.434207, upper95: 1.565793, lower998: 0.107927, upper998: 1.892073, status: "in-control" },
      { id: "P2", rate: 1.866667, se: 0.258199, lower95: 0.493939, upper95: 1.506061, lower998: 0.202105, upper998: 1.797895, status: "alarm-99.8" },
      { id: "P3", rate: 0.4, se: 0.316228, lower95: 0.380205, upper95: 1.619795, lower998: 0.022783, upper998: 1.977217, status: "in-control" },
      { id: "P4", rate: 1.125, se: 0.158114, lower95: 0.690102, upper95: 1.309898, lower998: 0.511391, upper998: 1.488609, status: "in-control" },
      { id: "P5", rate: 0.9, se: 0.223607, lower95: 0.561739, upper95: 1.438261, lower998: 0.309003, upper998: 1.690997, status: "in-control" },
      { id: "P6", rate: 1.28, se: 0.2, lower95: 0.608007, upper95: 1.391993, lower998: 0.381954, upper998: 1.618046, status: "in-control" },
      { id: "P7", rate: 0.375, se: 0.25, lower95: 0.510009, upper95: 1.489991, lower998: 0.227442, upper998: 1.772558, status: "warning-95" },
      { id: "P8", rate: 1.1, se: 0.141421, lower95: 0.722819, upper95: 1.277181, lower998: 0.562975, upper998: 1.437025, status: "in-control" }
    ]
  };

  it("matches MCP oracle for poisson_smr unadjusted funnel (< 1e-6)", () => {
    const res = computeSpiegelhalterFunnel(poissonPoints, {
      mode: "poisson_smr",
      adjustOverdispersion: false
    });
    expect(res.mode).toBe("poisson_smr");
    expect(res.adjusted).toBe(false);
    expect(Math.abs(res.target - oraclePoisson.target)).toBeLessThan(1e-6);
    expect(Math.abs(res.overdispersionPhi - oraclePoisson.overdispersionPhi)).toBeLessThan(1e-6);
    for (let i = 0; i < res.points.length; i++) {
      const actual = res.points[i];
      const expected = oraclePoisson.points[i];
      expect(actual.status).toBe(expected.status);
      expect(Math.abs(actual.rate - expected.rate)).toBeLessThan(1e-6);
      expect(Math.abs(actual.se - expected.se)).toBeLessThan(1e-6);
      expect(Math.abs(actual.lower95 - expected.lower95)).toBeLessThan(1e-6);
      expect(Math.abs(actual.upper95 - expected.upper95)).toBeLessThan(1e-6);
      expect(Math.abs(actual.lower998 - expected.lower998)).toBeLessThan(1e-6);
      expect(Math.abs(actual.upper998 - expected.upper998)).toBeLessThan(1e-6);
    }
  });

  it("supports binomial unadjusted, continuous mode, and edge cases", () => {
    const unadj = computeSpiegelhalterFunnel(binomialPoints, { mode: "binomial" });
    expect(unadj.adjusted).toBe(false);
    expect(unadj.points.find((p) => p.id === "H3")?.status).toBe("warning-95");
    expect(unadj.points.find((p) => p.id === "H7")?.status).toBe("alarm-99.8");
    expect(unadj.points.find((p) => p.id === "H9")?.status).toBe("warning-95");

    const cont = computeSpiegelhalterFunnel(
      [
        { id: "A", numerator: 10, denominator: 25 },
        { id: "B", numerator: 12, denominator: 100 },
        { id: "C", numerator: 11, denominator: 50 }
      ],
      { mode: "continuous", continuousSd: 5 }
    );
    expect(cont.mode).toBe("continuous");
    expect(cont.sigma).toBe(5);
    expect(cont.points[1].se).toBeCloseTo(0.5, 9);

    const empty = computeSpiegelhalterFunnel([
      { id: "bad1", numerator: Number.NaN, denominator: 10 },
      { id: "bad2", numerator: 5, denominator: 0 },
      { id: "bad3", numerator: 5, denominator: -3 }
    ]);
    expect(empty.points).toEqual([]);
    expect(empty.limitsCurve).toEqual([]);

    const single = computeSpiegelhalterFunnel([{ id: "solo", numerator: 5, denominator: 10 }]);
    expect(single.points.length).toBe(1);
    expect(single.limitsCurve.length).toBe(1);
  });
});

describe("@ggbi/stats KDE, quantiles, and boxplot", () => {
  const sample = [1.2, 2.1, 2.3, 2.8, 3.0, 3.4, 3.5, 3.9, 4.1, 4.8, 5.2, 6.0, 7.5];

  it("computes Gaussian nrd0 KDE integrating near 1 and matching exact Silverman bandwidth", () => {
    const res = computeKde(sample, { kernel: "gaussian", gridSize: 64 });
    // Compute exact expected bandwidth matching statsValidator formula
    const mean = sample.reduce((a, b) => a + b, 0) / sample.length;
    const sd = Math.sqrt(sample.reduce((a, x) => a + (x - mean) ** 2, 0) / (sample.length - 1));
    const sorted = [...sample].sort((a, b) => a - b);
    const iqr = sorted[Math.floor(0.75 * (sorted.length - 1))] - sorted[Math.floor(0.25 * (sorted.length - 1))];
    const expectedH = 0.9 * Math.min(sd, iqr / 1.34) * Math.pow(sample.length, -0.2);

    expect(res.n).toBe(sample.length);
    expect(res.points.length).toBe(64);
    expect(Math.abs(res.bandwidth - expectedH)).toBeLessThan(1e-12);
    expect(res.trapezoidIntegral).toBeGreaterThan(0.99);
    expect(res.trapezoidIntegral).toBeLessThan(1.01);
  });

  it("supports Epanechnikov kernel and relMinHeight trimming", () => {
    const ep = computeKde(sample, { kernel: "epanechnikov", gridSize: 128 });
    expect(ep.points.length).toBe(128);
    expect(ep.trapezoidIntegral).toBeGreaterThan(0.98);
    expect(ep.trapezoidIntegral).toBeLessThan(1.02);

    const trimmed = computeKde(sample, { relMinHeight: 0.05 });
    expect(trimmed.points.length).toBeLessThan(128);
    expect(trimmed.points[0].density).toBeGreaterThanOrEqual(0.05 * trimmed.maxDensity);
    expect(trimmed.points[trimmed.points.length - 1].density).toBeGreaterThanOrEqual(
      0.05 * trimmed.maxDensity
    );
  });

  it("computes quantiles and Tukey boxplot stats with outlier detection", () => {
    const qs = computeQuantiles([10, 20, 30, 40, 50], [0, 0.25, 0.5, 0.75, 1]);
    expect(qs).toEqual([10, 20, 30, 40, 50]);

    const box = computeBoxplotStats([1, 2, 2, 3, 4, 5, 6, 7, 25, Number.NaN, Number.POSITIVE_INFINITY]);
    expect(box.n).toBe(9);
    expect(box.min).toBe(1);
    expect(box.max).toBe(25);
    expect(box.outliers).toEqual([25]);
    expect(box.whiskerLow).toBe(1);
    expect(box.whiskerHigh).toBe(7);
    expect(box.se).toBeCloseTo(box.sd / Math.sqrt(9), 12);

    // Edge cases
    expect(computeKde([]).points).toEqual([]);
    expect(computeKde([5]).n).toBe(1);
    expect(computeKde([4, 4, 4, 4]).bandwidth).toBeCloseTo(0.9 * Math.pow(4, -0.2), 12);
    expect(computeBoxplotStats([]).n).toBe(0);
    expect(Number.isNaN(computeBoxplotStats([]).median)).toBe(true);
    expect(computeBoxplotStats([7]).sd).toBe(0);
  });
});

describe("@ggbi/stats smooth (OLS & LOESS)", () => {
  it("recovers exact linear fit and Student-t 95% CI with OLS", () => {
    const pts = [
      { x: 1, y: 3 },
      { x: 2, y: 5 },
      { x: 3, y: 7 },
      { x: 4, y: 9 },
      { x: 5, y: 11 }
    ];
    const ols = computeOls(pts, { curvePoints: 5 });
    expect(ols.n).toBe(5);
    expect(ols.slope).toBeCloseTo(2, 12);
    expect(ols.intercept).toBeCloseTo(1, 12);
    expect(ols.rSquared).toBeCloseTo(1, 12);
    expect(ols.residualSe).toBeCloseTo(0, 12);
    expect(ols.pValue).toBe(0);
    expect(ols.curve.length).toBe(5);
    expect(ols.curve[2].y).toBeCloseTo(7, 12);

    // Noisy data inference check
    const noisy = [
      { x: 1, y: 2.1 },
      { x: 2, y: 3.9 },
      { x: 3, y: 6.2 },
      { x: 4, y: 7.8 },
      { x: 5, y: 10.3 },
      { x: 6, y: 11.7 }
    ];
    const fit = computeOls(noisy);
    expect(fit.df).toBe(4);
    expect(fit.pValue).toBeLessThan(0.001);
    const mid = fit.curve[Math.floor(fit.curve.length / 2)];
    expect(mid.ciLower95).toBeLessThan(mid.y);
    expect(mid.ciUpper95).toBeGreaterThan(mid.y);
    // CI is narrower at mean x than at endpoints
    const midWidth = mid.ciUpper95 - mid.ciLower95;
    const endWidth = fit.curve[0].ciUpper95 - fit.curve[0].ciLower95;
    expect(endWidth).toBeGreaterThan(midWidth);
  });

  it("fits nonlinear curve and resists outliers with Cleveland LOESS", () => {
    const pts = Array.from({ length: 21 }, (_, i) => {
      const x = (i / 20) * Math.PI;
      return { x, y: Math.sin(x) + (i === 10 ? 5 : 0) };
    });
    const robust = computeLoess(pts, { span: 0.5, iterations: 3, curvePoints: 41 });
    expect(robust.curve.length).toBe(41);
    // Midpoint near x = pi/2 should track sin(pi/2)=1 closely despite the +5 outlier
    const mid = robust.curve[20];
    expect(mid.y).toBeGreaterThan(0.7);
    expect(mid.y).toBeLessThan(1.5);
    expect(mid.ciLower95).toBeLessThanOrEqual(mid.y);
    expect(mid.ciUpper95).toBeGreaterThanOrEqual(mid.y);
  });

  it("handles empty, single, constant-x, and NaN inputs gracefully", () => {
    expect(computeOls([]).curve).toEqual([]);
    expect(computeOls([{ x: 2, y: 5 }]).intercept).toBe(5);
    expect(computeOls([{ x: 3, y: 1 }, { x: 3, y: 5 }]).slope).toBe(0);
    expect(computeLoess([]).curve).toEqual([]);
    expect(computeLoess([{ x: 1, y: 2 }]).curve.length).toBe(1);
    expect(computeLoess([{ x: 1, y: 2 }, { x: 3, y: 6 }]).curve.length).toBe(80);
    expect(computeLoess([{ x: 1, y: 2 }, { x: 3, y: 6 }], { curvePoints: 2 }).curve.length).toBe(2);
    expect(computeLoess([{ x: 1, y: 2 }, { x: Number.NaN, y: 4 }]).n).toBe(1);
  });
});

describe("@ggbi/stats hierarchical clustering (ml-hclust)", () => {
  const mat = [
    [1, 1, 10, 10],
    [1.1, 0.9, 9.8, 10.2],
    [10, 10, 1, 1],
    [9.9, 10.1, 1.2, 0.8]
  ];

  it("normalizes rows/columns and handles constant rows", () => {
    const rowZ = normalizeMatrix([...mat, [5, 5, 5, 5]], "row_zscore");
    expect(rowZ[4]).toEqual([0, 0, 0, 0]);
    const row0Mean = rowZ[0].reduce((a, b) => a + b, 0) / 4;
    expect(row0Mean).toBeCloseTo(0, 12);

    const colZ = normalizeMatrix(mat, "col_zscore");
    const col0Mean = colZ.reduce((a, r) => a + r[0], 0) / 4;
    expect(col0Mean).toBeCloseTo(0, 12);
  });

  it("computes all 4 distance metrics accurately", () => {
    expect(computePairDistance([0, 0], [3, 4], "euclidean")).toBeCloseTo(5, 12);
    expect(computePairDistance([0, 0], [3, 4], "manhattan")).toBeCloseTo(7, 12);
    expect(computePairDistance([1, 0], [0, 1], "cosine")).toBeCloseTo(1, 12);
    expect(computePairDistance([1, 2, 3], [2, 4, 6], "correlation")).toBeCloseTo(0, 12);
    expect(computePairDistance([1, 2, 3], [3, 2, 1], "correlation")).toBeCloseTo(2, 12);
    // Constant rows
    expect(computePairDistance([5, 5], [5, 5], "correlation")).toBe(0);
    expect(computePairDistance([5, 5], [1, 2], "correlation")).toBe(1);
    expect(computePairDistance([0, 0], [0, 0], "cosine")).toBe(0);

    const dm = computeDistanceMatrix(mat, "euclidean");
    expect(dm.length).toBe(4);
    expect(dm[0][0]).toBe(0);
    expect(dm[0][1]).toBeCloseTo(dm[1][0], 12);
  });

  it("groups similar rows/cols across all linkages and emits orthogonal SVG dendrogram segments", () => {
    for (const linkage of ["ward", "complete", "average", "single"] as const) {
      const res = computeClusteredHeatmap(mat, {
        metric: "euclidean",
        linkage,
        normalization: "row_zscore"
      });
      expect(res.rows.leafOrder.length).toBe(4);
      expect(res.cols.leafOrder.length).toBe(4);
      // Rows 0 & 1 must be adjacent in leafOrder; rows 2 & 3 adjacent.
      const pos0 = res.rows.leafOrder.indexOf(0);
      const pos1 = res.rows.leafOrder.indexOf(1);
      expect(Math.abs(pos0 - pos1)).toBe(1);
      // 3 internal merges * 3 orthogonal segments each = 9 segments
      expect(res.rows.segments.length).toBe(9);
      expect(res.rows.maxHeight).toBeGreaterThan(0);
      for (const seg of res.rows.segments) {
        const isHorizontal = Math.abs(seg.y1 - seg.y2) < 1e-12;
        const isVertical = Math.abs(seg.x1 - seg.x2) < 1e-12;
        expect(isHorizontal || isVertical).toBe(true);
      }
    }
  });

  it("handles 0, 1, and constant matrices gracefully", () => {
    expect(clusterAxis([]).leafOrder).toEqual([]);
    expect(clusterAxis([]).segments).toEqual([]);
    expect(clusterAxis([[1, 2]]).leafOrder).toEqual([0]);
    expect(clusterAxis([[1, 2]]).segments).toEqual([]);

    const constRes = computeClusteredHeatmap([
      [5, 5],
      [5, 5],
      [5, 5]
    ], { metric: "correlation", normalization: "row_zscore" });
    expect(constRes.rows.leafOrder.length).toBe(3);
    expect(Number.isFinite(constRes.rows.maxHeight)).toBe(true);
  });
});

describe("@ggbi/stats survival (Kaplan-Meier & log-rank)", () => {
  const records = [
    { time: 1, event: 0 as const },
    { time: 2, event: 1 as const },
    { time: 2, event: 1 as const },
    { time: 4, event: 1 as const },
    { time: 5, event: 0 as const },
    { time: 6, event: 1 as const },
    { time: 8, event: 1 as const },
    { time: 10, event: 0 as const },
    { time: 12, event: 1 as const },
    { time: 15, event: 0 as const }
  ];

  it("matches exact Kaplan-Meier product-limit survival, Greenwood SE, and log-log 95% CI", () => {
    const km = computeKaplanMeier(records);
    expect(km.nTotal).toBe(10);
    expect(km.totalEvents).toBe(6);
    expect(km.totalCensored).toBe(4);
    expect(km.censoredTimes).toEqual([1, 5, 10, 15]);
    expect(km.medianSurvival).toBe(8);

    // Manually verify exact step values:
    // t=2: nRisk=9, d=2 -> S = 7/9 = 0.77777778
    // t=4: nRisk=7, d=1 -> S = (7/9)*(6/7) = 6/9 = 0.66666667
    // t=6: nRisk=5, d=1 -> S = (2/3)*(4/5) = 8/15 = 0.53333333 -> wait! > 0.5
    // t=8: nRisk=4, d=1 -> S = (8/15)*(3/4) = 2/5 = 0.4 -> <= 0.5!
    expect(km.curve[1].survival).toBeCloseTo(7 / 9, 10);
    expect(km.curve[2].survival).toBeCloseTo(6 / 9, 10);
    expect(km.curve[3].survival).toBeCloseTo(8 / 15, 10);
    expect(km.curve[4].survival).toBeCloseTo(0.4, 10);

    // Check Greenwood variance at t=2
    const gw2 = 2 / (9 * 7);
    const se2 = (7 / 9) * Math.sqrt(gw2);
    expect(km.curve[1].se).toBeCloseTo(se2, 10);

    // All log-log CIs stay strictly within [0, 1]
    for (const pt of km.curve) {
      expect(pt.ciLower95).toBeGreaterThanOrEqual(0);
      expect(pt.ciUpper95).toBeLessThanOrEqual(1);
      expect(pt.ciLower95).toBeLessThanOrEqual(pt.survival);
      expect(pt.ciUpper95).toBeGreaterThanOrEqual(pt.survival);
    }
  });

  it("computes median survival accurately at first crossing <= 0.5", () => {
    const km = computeKaplanMeier(records);
    expect(km.medianSurvival).toBe(8);
  });

  it("computes stratified KM, At-Risk table, and 2- and 3-strata log-rank tests", () => {
    const twoGroup = [
      { time: 1, event: 1 as const, stratum: "Control" },
      { time: 2, event: 1 as const, stratum: "Control" },
      { time: 3, event: 1 as const, stratum: "Control" },
      { time: 4, event: 1 as const, stratum: "Control" },
      { time: 5, event: 1 as const, stratum: "Control" },
      { time: 10, event: 1 as const, stratum: "Treatment" },
      { time: 12, event: 1 as const, stratum: "Treatment" },
      { time: 14, event: 0 as const, stratum: "Treatment" },
      { time: 16, event: 1 as const, stratum: "Treatment" },
      { time: 18, event: 0 as const, stratum: "Treatment" }
    ];
    const strat = computeStratifiedKaplanMeier(twoGroup, [0, 5, 10, 15]);
    expect(Object.keys(strat.strata)).toEqual(["Control", "Treatment"]);
    expect(strat.atRiskTable[0]).toEqual({ stratum: "Control", counts: [5, 1, 0, 0] });
    expect(strat.atRiskTable[1]).toEqual({ stratum: "Treatment", counts: [5, 5, 5, 2] });
    expect(strat.logRank).not.toBeNull();
    expect(strat.logRank!.df).toBe(1);
    expect(strat.logRank!.chiSquare).toBeGreaterThan(6);
    expect(strat.logRank!.pValue).toBeLessThan(0.01);

    const threeGroup = [
      ...twoGroup,
      { time: 6, event: 1 as const, stratum: "Combo" },
      { time: 7, event: 1 as const, stratum: "Combo" },
      { time: 8, event: 0 as const, stratum: "Combo" },
      { time: 11, event: 1 as const, stratum: "Combo" }
    ];
    const strat3 = computeStratifiedKaplanMeier(threeGroup);
    expect(strat3.logRank!.df).toBe(2);
    expect(strat3.logRank!.chiSquare).toBeGreaterThan(0);
    expect(strat3.logRank!.pValue).toBeGreaterThan(0);
    expect(strat3.logRank!.pValue).toBeLessThan(1);

    expect(computeKaplanMeier([]).curve).toEqual([]);
    expect(computeStratifiedKaplanMeier([]).logRank).toBeNull();
  });
});

describe("@ggbi/stats forest meta-analysis", () => {
  it("computes fixed-effect, Cochran Q, I², DerSimonian-Laird tau², and random-effects", () => {
    const studies = [
      { id: "S1", label: "Study 1", effect: 0.2, se: 0.1 },
      { id: "S2", label: "Study 2", effect: 0.5, se: 0.15 },
      { id: "S3", label: "Study 3", effect: 0.8, se: 0.2 },
      { id: "S4", label: "Study 4", effect: -0.1, se: 0.25 }
    ];
    const res = computeForestMeta(studies);
    expect(res.k).toBe(4);
    expect(res.heterogeneity.df).toBe(3);

    // Weights sum to 100%
    const sumFixedPct = res.studies.reduce((s, st) => s + st.fixedWeightPct, 0);
    const sumRandPct = res.studies.reduce((s, st) => s + st.randomWeightPct, 0);
    expect(sumFixedPct).toBeCloseTo(100, 10);
    expect(sumRandPct).toBeCloseTo(100, 10);

    // Exact manual fixed-effect verification
    const w = [100, 1 / 0.0225, 25, 16];
    const sw = w.reduce((a, b) => a + b, 0);
    const muFE = (w[0] * 0.2 + w[1] * 0.5 + w[2] * 0.8 + w[3] * -0.1) / sw;
    const seFE = 1 / Math.sqrt(sw);
    expect(res.fixed.estimate).toBeCloseTo(muFE, 12);
    expect(res.fixed.se).toBeCloseTo(seFE, 12);

    const q =
      w[0] * (0.2 - muFE) ** 2 +
      w[1] * (0.5 - muFE) ** 2 +
      w[2] * (0.8 - muFE) ** 2 +
      w[3] * (-0.1 - muFE) ** 2;
    expect(res.heterogeneity.q).toBeCloseTo(q, 10);
    expect(res.heterogeneity.iSquared).toBeCloseTo(Math.max(0, ((q - 3) / q) * 100), 10);
    expect(res.heterogeneity.tauSquared).toBeGreaterThan(0);
    expect(res.random.se).toBeGreaterThan(res.fixed.se);
  });

  it("derives SE from CI bounds and handles empty/single studies", () => {
    const res = computeForestMeta([
      { id: "CI1", effect: 0.5, ciLower: 0.5 - Z_95 * 0.2, ciUpper: 0.5 + Z_95 * 0.2 }
    ]);
    expect(res.k).toBe(1);
    expect(res.studies[0].se).toBeCloseTo(0.2, 10);
    expect(res.heterogeneity.tauSquared).toBe(0);
    expect(res.fixed.estimate).toBeCloseTo(0.5, 12);
    expect(res.random.estimate).toBeCloseTo(0.5, 12);

    expect(computeForestMeta([]).k).toBe(0);
  });
});

describe("@ggbi/stats Bland-Altman agreement", () => {
  it("computes exact bias, SD, LoA, SEs, and t-based 95% CIs", () => {
    const a = [120, 132, 118, 145, 129, 138, 150, 112, 126, 141];
    const b = [118, 135, 115, 140, 130, 133, 146, 114, 122, 139];
    const res = computeBlandAltman(a, b);

    // diffs = [2, -3, 3, 5, -1, 5, 4, -2, 4, 2], sum=19, mean=1.9
    const diffs = a.map((v, i) => v - b[i]);
    const bias = 19 / 10;
    const sd = Math.sqrt(diffs.reduce((acc, d) => acc + (d - bias) ** 2, 0) / 9);
    const seBias = sd / Math.sqrt(10);
    const seLoA = sd * Math.sqrt(3 / 10);
    const tCrit = studentTQuantile(0.975, 9);

    expect(res.n).toBe(10);
    expect(res.points.length).toBe(10);
    expect(res.bias).toBeCloseTo(bias, 12);
    expect(res.sd).toBeCloseTo(sd, 12);
    expect(res.lowerLoA).toBeCloseTo(bias - 1.96 * sd, 12);
    expect(res.upperLoA).toBeCloseTo(bias + 1.96 * sd, 12);
    expect(res.seBias).toBeCloseTo(seBias, 12);
    expect(res.seLoA).toBeCloseTo(seLoA, 12);
    expect(res.tCritical).toBeCloseTo(tCrit, 12);
    expect(res.biasCI95[0]).toBeCloseTo(bias - tCrit * seBias, 12);
    expect(res.biasCI95[1]).toBeCloseTo(bias + tCrit * seBias, 12);
    expect(res.lowerLoACI95[0]).toBeCloseTo(res.lowerLoA - tCrit * seLoA, 12);
    expect(res.upperLoACI95[1]).toBeCloseTo(res.upperLoA + tCrit * seLoA, 12);
  });

  it("filters NaN/Infinity pairs and handles empty/single input", () => {
    const filtered = computeBlandAltman([10, Number.NaN, 20], [8, 5, Number.POSITIVE_INFINITY]);
    expect(filtered.n).toBe(1);
    expect(filtered.bias).toBe(2);
    expect(filtered.sd).toBe(0);

    const empty = computeBlandAltman([], []);
    expect(empty.n).toBe(0);
    expect(Number.isNaN(empty.bias)).toBe(true);
  });
});
