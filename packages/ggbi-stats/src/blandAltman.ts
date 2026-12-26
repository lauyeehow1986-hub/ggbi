import { Z_95, studentTQuantile } from "./distributions.js";

export interface BlandAltmanPoint {
  index: number;
  methodA: number;
  methodB: number;
  mean: number;
  diff: number;
}

export interface BlandAltmanResult {
  n: number;
  points: BlandAltmanPoint[];
  bias: number;
  sd: number;
  lowerLoA: number;
  upperLoA: number;
  seBias: number;
  seLoA: number;
  tCritical: number;
  biasCI95: [number, number];
  lowerLoACI95: [number, number];
  upperLoACI95: [number, number];
}

/**
 * Compute Bland & Altman (1986) method-comparison agreement statistics,
 * Limits of Agreement (bias +/- 1.96 * SD), and exact t-based 95% confidence intervals.
 */
export function computeBlandAltman(methodA: number[], methodB: number[]): BlandAltmanResult {
  const limit = Math.min(methodA.length, methodB.length);
  const points: BlandAltmanPoint[] = [];

  for (let i = 0; i < limit; i++) {
    const a = methodA[i];
    const b = methodB[i];
    if (!Number.isFinite(a) || !Number.isFinite(b)) continue;
    points.push({
      index: i,
      methodA: a,
      methodB: b,
      mean: 0.5 * (a + b),
      diff: a - b
    });
  }

  const n = points.length;
  if (n === 0) {
    return {
      n: 0,
      points: [],
      bias: Number.NaN,
      sd: Number.NaN,
      lowerLoA: Number.NaN,
      upperLoA: Number.NaN,
      seBias: Number.NaN,
      seLoA: Number.NaN,
      tCritical: Number.NaN,
      biasCI95: [Number.NaN, Number.NaN],
      lowerLoACI95: [Number.NaN, Number.NaN],
      upperLoACI95: [Number.NaN, Number.NaN]
    };
  }

  const bias = points.reduce((sum, p) => sum + p.diff, 0) / n;
  const variance =
    n > 1
      ? points.reduce((acc, p) => acc + (p.diff - bias) ** 2, 0) / (n - 1)
      : 0;
  const sd = Math.sqrt(variance);
  const upperLoA = bias + 1.96 * sd;
  const lowerLoA = bias - 1.96 * sd;
  const seBias = sd / Math.sqrt(n);
  const seLoA = sd * Math.sqrt(3 / n);
  const tCritical = n > 1 ? studentTQuantile(0.975, n - 1) : Z_95;

  return {
    n,
    points,
    bias,
    sd,
    lowerLoA,
    upperLoA,
    seBias,
    seLoA,
    tCritical,
    biasCI95: [bias - tCritical * seBias, bias + tCritical * seBias],
    lowerLoACI95: [lowerLoA - tCritical * seLoA, lowerLoA + tCritical * seLoA],
    upperLoACI95: [upperLoA - tCritical * seLoA, upperLoA + tCritical * seLoA]
  };
}
