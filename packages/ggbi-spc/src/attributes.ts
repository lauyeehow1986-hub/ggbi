/**
 * Attribute Control Charts:
 * - p (proportion defective, clamped [0, 1])
 * - np (count defective, floored 0, capped n_i)
 * - c (count of defects, floored 0)
 * - u (rate per unit, floored 0)
 * - Laney p' & Laney u' (overdispersion-adjusted, exact match to spcOracle.ts)
 */

import { D2_2 } from "./constants.js";

export interface AttributePointResult {
  index: number;
  value: number;
  denominator: number;
  cl: number;
  lcl: number;
  ucl: number;
  sigma: number;
  zScore?: number;
  outOfControl: boolean;
}

export interface LaneyPrimePointResult {
  index: number;
  rate: number;
  zScore: number;
  lcl: number;
  ucl: number;
  outOfControl: boolean;
}

export interface LaneyPrimeChartResult {
  chartType: "laney_p" | "laney_u";
  cl: number;
  mrZBar: number;
  sigmaZ: number;
  points: LaneyPrimePointResult[];
  sigmas: number[];
}

export interface PChartResult {
  chartType: "p";
  cl: number;
  points: AttributePointResult[];
  sigmas: number[];
}

export interface NpChartResult {
  chartType: "np";
  pBar: number;
  cl: number;
  points: AttributePointResult[];
  sigmas: number[];
}

export interface CChartResult {
  chartType: "c";
  cl: number;
  sigma: number;
  lcl: number;
  ucl: number;
  points: AttributePointResult[];
  sigmas: number[];
}

export interface UChartResult {
  chartType: "u";
  cl: number;
  points: AttributePointResult[];
  sigmas: number[];
}

function round6(v: number): number {
  return Number(v.toFixed(6));
}

/**
 * Classic p-chart (proportion defective). Limits strictly clamped to [0, 1].
 */
export function computePChart(numerators: number[], denominators: number[]): PChartResult {
  const n = Math.min(numerators.length, denominators.length);
  const sumNum = numerators.slice(0, n).reduce((a, b) => a + b, 0);
  const sumDen = denominators.slice(0, n).reduce((a, b) => a + Math.max(b, 0), 0);
  const cl = sumNum / Math.max(sumDen, 1e-12);

  const sigmas: number[] = [];
  const points: AttributePointResult[] = [];
  for (let i = 0; i < n; i++) {
    const ni = Math.max(denominators[i], 1e-12);
    const value = numerators[i] / ni;
    const sigma = Math.sqrt(Math.max(cl * (1 - cl), 0) / ni);
    const ucl = Math.min(1, cl + 3 * sigma);
    const lcl = Math.max(0, cl - 3 * sigma);
    const zScore = (value - cl) / Math.max(sigma, 1e-12);
    sigmas.push(sigma);
    points.push({
      index: i,
      value: round6(value),
      denominator: ni,
      cl: round6(cl),
      lcl: round6(lcl),
      ucl: round6(ucl),
      sigma: round6(sigma),
      zScore: round6(zScore),
      outOfControl: value > ucl || value < lcl
    });
  }

  return {
    chartType: "p",
    cl: round6(cl),
    points,
    sigmas
  };
}

/**
 * Classic np-chart (number defective). Limits strictly clamped to [0, n_i].
 */
export function computeNpChart(numerators: number[], denominators: number[]): NpChartResult {
  const n = Math.min(numerators.length, denominators.length);
  const sumNum = numerators.slice(0, n).reduce((a, b) => a + b, 0);
  const sumDen = denominators.slice(0, n).reduce((a, b) => a + Math.max(b, 0), 0);
  const pBar = sumNum / Math.max(sumDen, 1e-12);
  const avgDen = n > 0 ? sumDen / n : 0;
  const cl = avgDen * pBar;

  const sigmas: number[] = [];
  const points: AttributePointResult[] = [];
  for (let i = 0; i < n; i++) {
    const ni = Math.max(denominators[i], 1e-12);
    const value = numerators[i];
    const pointCl = ni * pBar;
    const sigma = Math.sqrt(Math.max(ni * pBar * (1 - pBar), 0));
    const ucl = Math.min(ni, pointCl + 3 * sigma);
    const lcl = Math.max(0, pointCl - 3 * sigma);
    const zScore = (value - pointCl) / Math.max(sigma, 1e-12);
    sigmas.push(sigma);
    points.push({
      index: i,
      value: round6(value),
      denominator: ni,
      cl: round6(pointCl),
      lcl: round6(lcl),
      ucl: round6(ucl),
      sigma: round6(sigma),
      zScore: round6(zScore),
      outOfControl: value > ucl || value < lcl
    });
  }

  return {
    chartType: "np",
    pBar: round6(pBar),
    cl: round6(cl),
    points,
    sigmas
  };
}

/**
 * Classic c-chart (count of defects per constant area of opportunity). LCL floored at 0.
 */
export function computeCChart(counts: number[]): CChartResult {
  const n = counts.length;
  const cl = n > 0 ? counts.reduce((a, b) => a + b, 0) / n : 0;
  const sigma = Math.sqrt(Math.max(cl, 0));
  const ucl = cl + 3 * sigma;
  const lcl = Math.max(0, cl - 3 * sigma);

  const sigmas: number[] = [];
  const points: AttributePointResult[] = [];
  for (let i = 0; i < n; i++) {
    const value = counts[i];
    const zScore = (value - cl) / Math.max(sigma, 1e-12);
    sigmas.push(sigma);
    points.push({
      index: i,
      value: round6(value),
      denominator: 1,
      cl: round6(cl),
      lcl: round6(lcl),
      ucl: round6(ucl),
      sigma: round6(sigma),
      zScore: round6(zScore),
      outOfControl: value > ucl || value < lcl
    });
  }

  return {
    chartType: "c",
    cl: round6(cl),
    sigma: round6(sigma),
    lcl: round6(lcl),
    ucl: round6(ucl),
    points,
    sigmas
  };
}

/**
 * Classic u-chart (rate of defects per unit). LCL floored at 0.
 */
export function computeUChart(numerators: number[], denominators: number[]): UChartResult {
  const n = Math.min(numerators.length, denominators.length);
  const sumNum = numerators.slice(0, n).reduce((a, b) => a + b, 0);
  const sumDen = denominators.slice(0, n).reduce((a, b) => a + Math.max(b, 0), 0);
  const cl = sumNum / Math.max(sumDen, 1e-12);

  const sigmas: number[] = [];
  const points: AttributePointResult[] = [];
  for (let i = 0; i < n; i++) {
    const ni = Math.max(denominators[i], 1e-12);
    const value = numerators[i] / ni;
    const sigma = Math.sqrt(Math.max(cl, 0) / ni);
    const ucl = cl + 3 * sigma;
    const lcl = Math.max(0, cl - 3 * sigma);
    const zScore = (value - cl) / Math.max(sigma, 1e-12);
    sigmas.push(sigma);
    points.push({
      index: i,
      value: round6(value),
      denominator: ni,
      cl: round6(cl),
      lcl: round6(lcl),
      ucl: round6(ucl),
      sigma: round6(sigma),
      zScore: round6(zScore),
      outOfControl: value > ucl || value < lcl
    });
  }

  return {
    chartType: "u",
    cl: round6(cl),
    points,
    sigmas
  };
}

/**
 * Laney p' and Laney u' overdispersion/underdispersion-adjusted attribute charts.
 * Matches mcp-server spcOracle.ts 100%.
 */
export function computeLaneyPrimeChart(
  numerators: number[],
  denominators: number[],
  kind: "laney_p" | "laney_u" = "laney_p"
): LaneyPrimeChartResult {
  const n = Math.min(numerators.length, denominators.length);
  const sumNum = numerators.slice(0, n).reduce((a, b) => a + b, 0);
  const sumDen = denominators.slice(0, n).reduce((a, b) => a + b, 0);
  const cl = sumNum / Math.max(sumDen, 1e-12);

  const rates: number[] = [];
  const baseSigmas: number[] = [];
  const zScores: number[] = [];

  for (let i = 0; i < n; i++) {
    const ni = Math.max(denominators[i], 1e-12);
    const rate = numerators[i] / ni;
    const baseSigma =
      kind === "laney_p"
        ? Math.sqrt(Math.max(cl * (1 - cl), 0) / ni)
        : Math.sqrt(Math.max(cl, 0) / ni);
    rates.push(rate);
    baseSigmas.push(baseSigma);
    zScores.push((rate - cl) / Math.max(baseSigma, 1e-12));
  }

  let mrZSum = 0;
  for (let i = 1; i < n; i++) mrZSum += Math.abs(zScores[i] - zScores[i - 1]);
  const mrZBar = mrZSum / Math.max(n - 1, 1);
  const sigmaZ = mrZBar / D2_2;
  const sigmas = baseSigmas.map((bs) => sigmaZ * bs);

  const points: LaneyPrimePointResult[] = rates.map((rate, i) => {
    const spread = 3 * sigmaZ * baseSigmas[i];
    const uclRaw = cl + spread;
    const lclRaw = cl - spread;
    const ucl = kind === "laney_p" ? Math.min(1, uclRaw) : uclRaw;
    const lcl = Math.max(0, lclRaw);
    return {
      index: i,
      rate: round6(rate),
      zScore: round6(zScores[i]),
      lcl: round6(lcl),
      ucl: round6(ucl),
      outOfControl: rate > ucl || rate < lcl
    };
  });

  return {
    chartType: kind,
    cl: round6(cl),
    mrZBar: round6(mrZBar),
    sigmaZ: round6(sigmaZ),
    points,
    sigmas
  };
}
