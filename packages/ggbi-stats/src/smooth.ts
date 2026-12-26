import { Z_95, studentTPValueTwoSided, studentTQuantile } from "./distributions.js";

export interface Point2D {
  x: number;
  y: number;
}

export interface SmoothCurvePoint {
  x: number;
  y: number;
  ciLower95: number;
  ciUpper95: number;
}

export interface OlsOptions {
  curvePoints?: number;
  confidenceLevel?: number;
}

export interface OlsResult {
  n: number;
  slope: number;
  intercept: number;
  rSquared: number;
  adjRSquared: number;
  seSlope: number;
  seIntercept: number;
  tStat: number;
  pValue: number;
  residualSe: number;
  df: number;
  curve: SmoothCurvePoint[];
}

export interface LoessOptions {
  span?: number;
  iterations?: number;
  curvePoints?: number;
  confidenceLevel?: number;
}

export interface LoessResult {
  n: number;
  span: number;
  iterations: number;
  curve: SmoothCurvePoint[];
}

function filterPoints(points: Point2D[]): Point2D[] {
  return points.filter(
    (p) =>
      p !== null &&
      p !== undefined &&
      Number.isFinite(p.x) &&
      Number.isFinite(p.y)
  );
}

/**
 * Ordinary Least Squares (OLS) simple linear regression with exact Student's t
 * inference and pointwise 95% confidence band for the mean response.
 */
export function computeOls(points: Point2D[], options: OlsOptions = {}): OlsResult {
  const valid = filterPoints(points);
  const n = valid.length;
  const curvePoints = Math.max(2, Math.floor(options.curvePoints ?? 80));
  const conf = options.confidenceLevel ?? 0.95;

  if (n === 0) {
    return {
      n: 0,
      slope: Number.NaN,
      intercept: Number.NaN,
      rSquared: Number.NaN,
      adjRSquared: Number.NaN,
      seSlope: Number.NaN,
      seIntercept: Number.NaN,
      tStat: Number.NaN,
      pValue: Number.NaN,
      residualSe: Number.NaN,
      df: 0,
      curve: []
    };
  }

  if (n === 1) {
    const p = valid[0];
    return {
      n: 1,
      slope: 0,
      intercept: p.y,
      rSquared: 1,
      adjRSquared: 1,
      seSlope: Number.NaN,
      seIntercept: Number.NaN,
      tStat: Number.NaN,
      pValue: Number.NaN,
      residualSe: 0,
      df: 0,
      curve: [{ x: p.x, y: p.y, ciLower95: p.y, ciUpper95: p.y }]
    };
  }

  const meanX = valid.reduce((s, p) => s + p.x, 0) / n;
  const meanY = valid.reduce((s, p) => s + p.y, 0) / n;

  let sxx = 0;
  let sxy = 0;
  let sst = 0;
  let minX = Number.POSITIVE_INFINITY;
  let maxX = Number.NEGATIVE_INFINITY;

  for (const p of valid) {
    const dx = p.x - meanX;
    const dy = p.y - meanY;
    sxx += dx * dx;
    sxy += dx * dy;
    sst += dy * dy;
    if (p.x < minX) minX = p.x;
    if (p.x > maxX) maxX = p.x;
  }

  const df = n - 2;
  if (sxx <= 1e-18) {
    return {
      n,
      slope: 0,
      intercept: meanY,
      rSquared: 0,
      adjRSquared: 0,
      seSlope: Number.NaN,
      seIntercept: Number.NaN,
      tStat: Number.NaN,
      pValue: Number.NaN,
      residualSe: df > 0 ? Math.sqrt(sst / df) : 0,
      df,
      curve: [{ x: meanX, y: meanY, ciLower95: meanY, ciUpper95: meanY }]
    };
  }

  const slope = sxy / sxx;
  const intercept = meanY - slope * meanX;

  let sse = 0;
  for (const p of valid) {
    const resid = p.y - (intercept + slope * p.x);
    sse += resid * resid;
  }

  const residualSe = df > 0 ? Math.sqrt(sse / df) : 0;
  const rSquared = sst > 1e-18 ? Math.max(0, Math.min(1, 1 - sse / sst)) : 1;
  const adjRSquared = df > 0 ? 1 - (1 - rSquared) * ((n - 1) / df) : rSquared;
  const seSlope = df > 0 ? residualSe / Math.sqrt(sxx) : 0;
  const seIntercept = df > 0 ? residualSe * Math.sqrt(1 / n + (meanX * meanX) / sxx) : 0;
  const tStat = seSlope > 0 ? slope / seSlope : 0;
  const pValue =
    df > 0 ? (seSlope > 0 ? studentTPValueTwoSided(tStat, df) : sse <= 1e-18 && Math.abs(slope) > 0 ? 0 : 1) : Number.NaN;

  const tCrit = df > 0 ? studentTQuantile(0.5 + conf / 2, df) : Z_95;
  const curve: SmoothCurvePoint[] = [];
  for (let i = 0; i < curvePoints; i++) {
    const x = minX + (i / (curvePoints - 1)) * (maxX - minX);
    const y = intercept + slope * x;
    const dx = x - meanX;
    const halfWidth = df > 0 ? tCrit * residualSe * Math.sqrt(1 / n + (dx * dx) / sxx) : 0;
    curve.push({
      x,
      y,
      ciLower95: y - halfWidth,
      ciUpper95: y + halfWidth
    });
  }

  return {
    n,
    slope,
    intercept,
    rSquared,
    adjRSquared,
    seSlope,
    seIntercept,
    tStat,
    pValue,
    residualSe,
    df,
    curve
  };
}

function tricube(u: number): number {
  const au = Math.abs(u);
  if (au >= 1) return 0;
  const t = 1 - au * au * au;
  return t * t * t;
}

function medianValue(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const n = sorted.length;
  if (n === 0) return 0;
  const mid = Math.floor(n / 2);
  return n % 2 === 0 ? 0.5 * (sorted[mid - 1] + sorted[mid]) : sorted[mid];
}

interface LocalFit {
  yHat: number;
  sumWeightSq: number;
}

/**
 * Evaluate weighted local linear regression at target x0 given pre-sorted xs, ys.
 */
function fitLocalLinear(
  xs: number[],
  ys: number[],
  robWeights: number[],
  x0: number,
  k: number
): LocalFit {
  const n = xs.length;
  const dists = new Array<{ idx: number; dist: number }>(n);
  for (let i = 0; i < n; i++) {
    dists[i] = { idx: i, dist: Math.abs(xs[i] - x0) };
  }
  dists.sort((a, b) => a.dist - b.dist);

  let h = dists[Math.min(k - 1, n - 1)].dist;
  if (h <= 1e-18) {
    // Expand bandwidth to first non-zero distance if all k nearest share x0.
    for (let i = k; i < n; i++) {
      if (dists[i].dist > 1e-18) {
        h = dists[i].dist;
        break;
      }
    }
  }

  let s0 = 0;
  let s1 = 0;
  let s2 = 0;
  let sy = 0;
  let sxy = 0;
  const localW = new Array<number>(n).fill(0);

  if (h <= 1e-18) {
    // All x values are identical; return weighted mean.
    for (let i = 0; i < n; i++) {
      const w = robWeights[i];
      localW[i] = w;
      s0 += w;
      sy += w * ys[i];
    }
    const yHat = s0 > 0 ? sy / s0 : ys[0];
    const sumWeightSq = s0 > 0 ? localW.reduce((acc, w) => acc + (w / s0) ** 2, 0) : 1 / n;
    return { yHat, sumWeightSq };
  }

  for (let i = 0; i < n; i++) {
    const dx = xs[i] - x0;
    const w = tricube(dx / h) * robWeights[i];
    if (w === 0) continue;
    localW[i] = w;
    s0 += w;
    s1 += w * dx;
    s2 += w * dx * dx;
    sy += w * ys[i];
    sxy += w * dx * ys[i];
  }

  if (s0 <= 1e-18) {
    // Fallback to nearest neighbor if robustness weights zeroed the window.
    const nearest = dists[0].idx;
    return { yHat: ys[nearest], sumWeightSq: 1 };
  }

  const det = s0 * s2 - s1 * s1;
  if (Math.abs(det) <= 1e-18) {
    const yHat = sy / s0;
    let sumWeightSq = 0;
    for (let i = 0; i < n; i++) {
      if (localW[i] === 0) continue;
      const li = localW[i] / s0;
      sumWeightSq += li * li;
    }
    return { yHat, sumWeightSq };
  }

  const intercept = (s2 * sy - s1 * sxy) / det;
  let sumWeightSq = 0;
  for (let i = 0; i < n; i++) {
    if (localW[i] === 0) continue;
    const dx = xs[i] - x0;
    const li = (localW[i] * (s2 - s1 * dx)) / det;
    sumWeightSq += li * li;
  }

  return { yHat: intercept, sumWeightSq };
}

/**
 * Cleveland (1979) LOESS locally weighted linear regression with tricube kernel
 * and Tukey bisquare robustness iterations.
 */
export function computeLoess(points: Point2D[], options: LoessOptions = {}): LoessResult {
  const valid = filterPoints(points).sort((a, b) => a.x - b.x);
  const n = valid.length;
  const span = Math.min(1, Math.max(0.1, options.span ?? 0.75));
  const iterations = Math.max(0, Math.floor(options.iterations ?? 2));
  const curvePoints = Math.max(2, Math.floor(options.curvePoints ?? 80));
  const conf = options.confidenceLevel ?? 0.95;

  if (n === 0) {
    return { n: 0, span, iterations, curve: [] };
  }
  if (n === 1) {
    const p = valid[0];
    return {
      n: 1,
      span,
      iterations,
      curve: [{ x: p.x, y: p.y, ciLower95: p.y, ciUpper95: p.y }]
    };
  }
  if (n === 2) {
    const [p0, p1] = valid;
    const curve: SmoothCurvePoint[] = [];
    for (let i = 0; i < curvePoints; i++) {
      const frac = i / (curvePoints - 1);
      const x = p0.x + frac * (p1.x - p0.x);
      const y = p0.y + frac * (p1.y - p0.y);
      curve.push({ x, y, ciLower95: y, ciUpper95: y });
    }
    return { n: 2, span, iterations, curve };
  }

  const xs = valid.map((p) => p.x);
  const ys = valid.map((p) => p.y);
  const k = Math.max(2, Math.min(n, Math.round(span * n)));
  const robWeights = new Array<number>(n).fill(1);
  const fitted = new Array<number>(n).fill(0);

  for (let iter = 0; iter <= iterations; iter++) {
    for (let i = 0; i < n; i++) {
      fitted[i] = fitLocalLinear(xs, ys, robWeights, xs[i], k).yHat;
    }
    if (iter === iterations) break;

    const absResiduals = ys.map((y, i) => Math.abs(y - fitted[i]));
    const mad = medianValue(absResiduals);
    if (mad <= 1e-12) break;
    const scale = 6 * mad;
    for (let i = 0; i < n; i++) {
      const u = absResiduals[i] / scale;
      robWeights[i] = u < 1 ? (1 - u * u) ** 2 : 0;
    }
  }

  // Residual standard error using approximate effective df (conservative n - 2 fallback).
  const sse = ys.reduce((s, y, i) => s + (y - fitted[i]) ** 2, 0);
  const df = Math.max(1, n - Math.max(2, 2 / span));
  const residualSe = Math.sqrt(sse / df);
  const tCrit = studentTQuantile(0.5 + conf / 2, df);

  const minX = xs[0];
  const maxX = xs[n - 1];
  const curve: SmoothCurvePoint[] = [];

  if (maxX === minX) {
    const fit = fitLocalLinear(xs, ys, robWeights, minX, k);
    const hw = tCrit * residualSe * Math.sqrt(fit.sumWeightSq);
    curve.push({ x: minX, y: fit.yHat, ciLower95: fit.yHat - hw, ciUpper95: fit.yHat + hw });
  } else {
    for (let i = 0; i < curvePoints; i++) {
      const x = minX + (i / (curvePoints - 1)) * (maxX - minX);
      const fit = fitLocalLinear(xs, ys, robWeights, x, k);
      const hw = tCrit * residualSe * Math.sqrt(fit.sumWeightSq);
      curve.push({
        x,
        y: fit.yHat,
        ciLower95: fit.yHat - hw,
        ciUpper95: fit.yHat + hw
      });
    }
  }

  return { n, span, iterations, curve };
}
