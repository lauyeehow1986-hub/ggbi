/**
 * Small-Shift Control Charts:
 * - EWMA (exact time-varying control limits)
 * - Tabular CUSUM (strict > h signaling convention; equality does NOT signal)
 * Matches mcp-server spcOracle.ts 100%.
 */

import { D2_2 } from "./constants.js";

export interface EwmaPointResult {
  index: number;
  value: number;
  ewma: number;
  lcl: number;
  ucl: number;
  signal: boolean;
}

export interface EwmaChartResult {
  chartType: "EWMA";
  target: number;
  sigma: number;
  lambda: number;
  L: number;
  series: EwmaPointResult[];
}

export interface CusumPointResult {
  index: number;
  value: number;
  z: number;
  cPlus: number;
  cMinus: number;
  upperSignal: boolean;
  lowerSignal: boolean;
}

export interface TabularCusumResult {
  chartType: "Tabular_CUSUM";
  mu0: number;
  sigma: number;
  k: number;
  h: number;
  series: CusumPointResult[];
}

function round6(v: number): number {
  return Number(v.toFixed(6));
}

/**
 * Exponentially Weighted Moving Average (EWMA) with exact time-varying limits.
 */
export function computeEwmaChart(
  values: number[],
  lambda = 0.2,
  L = 3.0,
  target?: number,
  sigmaOverride?: number
): EwmaChartResult {
  const n = values.length;
  const mean = target ?? values.reduce((a, b) => a + b, 0) / Math.max(n, 1);
  let mrSum = 0;
  for (let i = 1; i < n; i++) mrSum += Math.abs(values[i] - values[i - 1]);
  const sigma = sigmaOverride ?? mrSum / Math.max(n - 1, 1) / D2_2;

  let zPrev = mean;
  const series: EwmaPointResult[] = values.map((x, idx) => {
    const i = idx + 1;
    const z = lambda * x + (1 - lambda) * zPrev;
    zPrev = z;
    const factor = Math.sqrt((lambda / (2 - lambda)) * (1 - Math.pow(1 - lambda, 2 * i)));
    const ucl = mean + L * sigma * factor;
    const lcl = mean - L * sigma * factor;
    return {
      index: idx,
      value: x,
      ewma: round6(z),
      lcl: round6(lcl),
      ucl: round6(ucl),
      signal: z > ucl || z < lcl
    };
  });

  return {
    chartType: "EWMA",
    target: round6(mean),
    sigma: round6(sigma),
    lambda,
    L,
    series
  };
}

/**
 * Tabular CUSUM (Montgomery / NIST).
 * Strict inequality signaling convention: signals ONLY when cPlus > h or cMinus > h.
 */
export function computeTabularCusum(
  values: number[],
  k = 0.5,
  h = 4.0,
  target?: number,
  sigmaOverride?: number
): TabularCusumResult {
  const n = values.length;
  const mu0 = target ?? values.reduce((a, b) => a + b, 0) / Math.max(n, 1);
  let mrSum = 0;
  for (let i = 1; i < n; i++) mrSum += Math.abs(values[i] - values[i - 1]);
  const sigma = Math.max(sigmaOverride ?? mrSum / Math.max(n - 1, 1) / D2_2, 1e-12);

  let cPlus = 0;
  let cMinus = 0;
  const series: CusumPointResult[] = values.map((x, idx) => {
    const z = (x - mu0) / sigma;
    cPlus = Math.max(0, cPlus + z - k);
    cMinus = Math.max(0, cMinus - z - k);
    // Strict > h threshold convention (equality does NOT signal)
    const upperSignal = cPlus > h;
    const lowerSignal = cMinus > h;
    return {
      index: idx,
      value: x,
      z: round6(z),
      cPlus: round6(cPlus),
      cMinus: round6(cMinus),
      upperSignal,
      lowerSignal
    };
  });

  return {
    chartType: "Tabular_CUSUM",
    mu0: round6(mu0),
    sigma: round6(sigma),
    k,
    h,
    series
  };
}
