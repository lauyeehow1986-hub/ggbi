/**
 * R-style OLS Regression Diagnostics 4-Pack (`plot.lm`) engine:
 * 1. Residuals vs Fitted
 * 2. Normal Q-Q (Blom plotting positions + Q1/Q3 reference line)
 * 3. Scale-Location (sqrt(|standardized residual|) vs Fitted)
 * 4. Residuals vs Leverage (with Cook's Distance D = 0.5 & 1.0 contours + top-3 influential)
 */

import { computeLoess } from "./smooth.js";

export interface LmDiagInputPoint {
  x: number;
  y: number;
  label?: string | null;
}

export interface LmDiagPoint {
  index: number;
  label: string;
  x: number;
  y: number;
  fitted: number;
  residual: number;
  leverage: number;
  stdResidual: number;
  sqrtAbsStdResidual: number;
  theoreticalQ: number;
  cooksD: number;
  isInfluential: boolean;
}

export interface LmDiagResult {
  n: number;
  slope: number;
  intercept: number;
  rSquared: number;
  residualSe: number;
  points: LmDiagPoint[];
  qqLineSlope: number;
  qqLineIntercept: number;
  residSmooth: Array<{ x: number; y: number }>;
  scaleLocSmooth: Array<{ x: number; y: number }>;
  topInfluential: LmDiagPoint[];
  cooksContours: {
    d05Upper: Array<{ h: number; r: number }>;
    d05Lower: Array<{ h: number; r: number }>;
    d10Upper: Array<{ h: number; r: number }>;
    d10Lower: Array<{ h: number; r: number }>;
  };
}

/**
 * Rational inverse standard normal CDF (Acklam's approximation, max error < 1.15e-9).
 */
function normalInvCdf(p: number): number {
  const clamped = Math.max(1e-12, Math.min(1 - 1e-12, p));
  const a = [
    -39.69683028665376, 220.9460984245205, -275.9285104469687,
    138.357751867269, -30.66479806614716, 2.506628277459239
  ];
  const b = [
    -54.47609879822406, 161.5858368580409, -155.6989798598866,
    66.80131188771972, -13.28068155288572
  ];
  const c = [
    -0.007784894002430293, -0.3223964580411365, -2.400758277161838,
    -2.549732539343734, 4.374664141464968, 2.938163982698783
  ];
  const d = [
    0.007784695709041462, 0.3224671290700398, 2.445134137142996,
    3.754408661907416
  ];
  const plow = 0.02425;
  const phigh = 1 - plow;

  if (clamped < plow) {
    const q = Math.sqrt(-2 * Math.log(clamped));
    return (
      (((((c[0] * q + c[1]) * q + c[2]) * q + c[3]) * q + c[4]) * q + c[5]) /
      ((((d[0] * q + d[1]) * q + d[2]) * q + d[3]) * q + 1)
    );
  }
  if (clamped > phigh) {
    const q = Math.sqrt(-2 * Math.log(1 - clamped));
    return -(
      (((((c[0] * q + c[1]) * q + c[2]) * q + c[3]) * q + c[4]) * q + c[5]) /
      ((((d[0] * q + d[1]) * q + d[2]) * q + d[3]) * q + 1)
    );
  }
  const q = clamped - 0.5;
  const r = q * q;
  return (
    ((((((a[0] * r + a[1]) * r + a[2]) * r + a[3]) * r + a[4]) * r + a[5]) * q) /
    (((((b[0] * r + b[1]) * r + b[2]) * r + b[3]) * r + b[4]) * r + 1)
  );
}

function quantile(sorted: readonly number[], p: number): number {
  const pos = p * (sorted.length - 1);
  const lo = Math.floor(pos);
  const hi = Math.ceil(pos);
  return sorted[lo] + (sorted[hi] - sorted[lo]) * (pos - lo);
}

export function computeLmDiagnostics(
  inputs: readonly LmDiagInputPoint[]
): LmDiagResult | null {
  const clean = inputs.filter((d) => Number.isFinite(d.x) && Number.isFinite(d.y));
  const n = clean.length;
  if (n < 4) return null;

  const mx = clean.reduce((acc, d) => acc + d.x, 0) / n;
  const my = clean.reduce((acc, d) => acc + d.y, 0) / n;
  let sxx = 0;
  let sxy = 0;
  let syy = 0;
  for (const d of clean) {
    const dx = d.x - mx;
    const dy = d.y - my;
    sxx += dx * dx;
    sxy += dx * dy;
    syy += dy * dy;
  }
  const slope = sxx > 0 ? sxy / sxx : 0;
  const intercept = my - slope * mx;

  const p = 2; // simple linear regression parameters (intercept + slope)
  const residuals = clean.map((d) => d.y - (intercept + slope * d.x));
  const sse = residuals.reduce((acc, r) => acc + r * r, 0);
  const rSquared = syy > 0 ? Math.max(0, Math.min(1, 1 - sse / syy)) : 1;
  const residualSe = Math.sqrt(Math.max(0, sse / (n - p)));

  const points: LmDiagPoint[] = clean.map((d, i) => {
    const fitted = intercept + slope * d.x;
    const residual = residuals[i];
    const hRaw = sxx > 0 ? 1 / n + ((d.x - mx) * (d.x - mx)) / sxx : 1 / n;
    const leverage = Math.min(0.999999, Math.max(0, hRaw));
    const denom = residualSe * Math.sqrt(Math.max(1e-12, 1 - leverage));
    const stdResidual = denom > 0 ? residual / denom : 0;
    const sqrtAbsStdResidual = Math.sqrt(Math.abs(stdResidual));
    const cooksD =
      residualSe > 0 ? ((stdResidual * stdResidual) / p) * (leverage / Math.max(1e-12, 1 - leverage)) : 0;

    return {
      index: i,
      label: d.label && String(d.label).trim() !== "" ? String(d.label).trim() : `#${i + 1}`,
      x: d.x,
      y: d.y,
      fitted,
      residual,
      leverage,
      stdResidual,
      sqrtAbsStdResidual,
      theoreticalQ: 0,
      cooksD,
      isInfluential: false
    };
  });

  // Blom plotting positions for Normal Q-Q: (rank - 3/8) / (n + 1/4)
  const order = points.map((pt, idx) => ({ idx, r: pt.stdResidual })).sort((a, b) => a.r - b.r);
  order.forEach((entry, rankIdx) => {
    const prob = (rankIdx + 1 - 0.375) / (n + 0.25);
    points[entry.idx].theoreticalQ = normalInvCdf(prob);
  });

  const sortedStdR = order.map((o) => o.r);
  const q25Y = quantile(sortedStdR, 0.25);
  const q75Y = quantile(sortedStdR, 0.75);
  const q25X = normalInvCdf(0.25);
  const q75X = normalInvCdf(0.75);
  const qqLineSlope = (q75Y - q25Y) / (q75X - q25X);
  const qqLineIntercept = q25Y - qqLineSlope * q25X;

  // Top-3 influential points by Cook's Distance
  const rankedByCook = points.slice().sort((a, b) => b.cooksD - a.cooksD || a.index - b.index);
  const topInfluential = rankedByCook.slice(0, Math.min(3, rankedByCook.length));
  const infIdx = new Set(topInfluential.map((pt) => pt.index));
  for (const pt of points) {
    pt.isInfluential = infIdx.has(pt.index);
  }

  // LOESS trend curves for Panels 1 & 3 (reusing @ggbi/stats computeLoess)
  const residInput = points.map((pt) => ({ x: pt.fitted, y: pt.residual }));
  const scaleInput = points.map((pt) => ({ x: pt.fitted, y: pt.sqrtAbsStdResidual }));
  const residLoess = computeLoess(residInput, { span: 0.75, curvePoints: 40 });
  const scaleLoess = computeLoess(scaleInput, { span: 0.75, curvePoints: 40 });

  const residSmooth = residLoess.curve.map((pt) => ({ x: pt.x, y: pt.y }));
  const scaleLocSmooth = scaleLoess.curve.map((pt) => ({ x: pt.x, y: pt.y }));

  const maxH = Math.min(0.95, Math.max(...points.map((pt) => pt.leverage)) * 1.15);
  const buildContour = (D: number, sign: 1 | -1): Array<{ h: number; r: number }> => {
    const out: Array<{ h: number; r: number }> = [];
    const start = Math.max(0.005, maxH * 0.04);
    for (let i = 0; i <= 40; i++) {
      const h = start + ((maxH - start) * i) / 40;
      const rMag = Math.sqrt((D * p * (1 - h)) / Math.max(1e-9, h));
      if (Number.isFinite(rMag)) {
        out.push({ h, r: sign * rMag });
      }
    }
    return out;
  };

  return {
    n,
    slope,
    intercept,
    rSquared,
    residualSe,
    points,
    qqLineSlope,
    qqLineIntercept,
    residSmooth,
    scaleLocSmooth,
    topInfluential,
    cooksContours: {
      d05Upper: buildContour(0.5, 1),
      d05Lower: buildContour(0.5, -1),
      d10Upper: buildContour(1.0, 1),
      d10Lower: buildContour(1.0, -1)
    }
  };
}
