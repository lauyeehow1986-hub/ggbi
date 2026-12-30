/**
 * Clinical Method Comparison engine (CLSI EP09):
 * - Passing-Bablok non-parametric regression + exact 95% CI + Cusum linearity test
 * - Deming orthogonal/weighted regression (variance ratio lambda = varY/varX) + jackknife 95% CI
 */

import { normalCdf } from "./distributions.js";

export type MethodComparisonMode = "passing_bablok" | "deming";

export interface MethodComparisonOptions {
  method?: MethodComparisonMode;
  demingLambda?: number;
}

export interface MethodComparisonResult {
  method: MethodComparisonMode;
  n: number;
  slope: number;
  slopeCiLower: number;
  slopeCiUpper: number;
  intercept: number;
  interceptCiLower: number;
  interceptCiUpper: number;
  proportionalBias: boolean; // 95% CI of slope excludes 1
  constantBias: boolean; // 95% CI of intercept excludes 0
  r: number;
  cusumH: number; // Passing-Bablok Cusum linearity statistic
  cusumPValue: number;
  isLinear: boolean; // cusumPValue >= 0.05
  xMin: number;
  xMax: number;
  yMin: number;
  yMax: number;
  lambda: number;
}

const Z_975 = 1.959963984540054;

function medianSorted(sorted: readonly number[]): number {
  const n = sorted.length;
  if (n === 0) return Number.NaN;
  const mid = Math.floor(n / 2);
  return n % 2 === 1 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) * 0.5;
}

function pearsonR(xs: readonly number[], ys: readonly number[]): number {
  const n = xs.length;
  if (n < 2) return Number.NaN;
  const mx = xs.reduce((a, b) => a + b, 0) / n;
  const my = ys.reduce((a, b) => a + b, 0) / n;
  let num = 0;
  let sx = 0;
  let sy = 0;
  for (let i = 0; i < n; i++) {
    const dx = xs[i] - mx;
    const dy = ys[i] - my;
    num += dx * dy;
    sx += dx * dx;
    sy += dy * dy;
  }
  const denom = Math.sqrt(sx * sy);
  return denom > 0 ? Math.max(-1, Math.min(1, num / denom)) : 0;
}

function demingFit(xs: readonly number[], ys: readonly number[], lambda: number): { slope: number; intercept: number } {
  const n = xs.length;
  const mx = xs.reduce((a, b) => a + b, 0) / n;
  const my = ys.reduce((a, b) => a + b, 0) / n;
  let sxx = 0;
  let syy = 0;
  let sxy = 0;
  for (let i = 0; i < n; i++) {
    const dx = xs[i] - mx;
    const dy = ys[i] - my;
    sxx += dx * dx;
    syy += dy * dy;
    sxy += dx * dy;
  }
  const denom = 2 * sxy;
  if (Math.abs(denom) < 1e-12) {
    return { slope: 0, intercept: my };
  }
  const disc = syy - lambda * sxx;
  const slope = (disc + Math.sqrt(disc * disc + 4 * lambda * sxy * sxy)) / denom;
  const intercept = my - slope * mx;
  return { slope, intercept };
}

/**
 * Kolmogorov asymptotic survival function for Passing-Bablok Cusum linearity test.
 * H = max |C_i| / sqrt(L + l). Approximate P(H_max > h) ≈ 2 * sum (-1)^(k-1) exp(-2 k^2 h^2).
 */
function cusumPValue(h: number): number {
  if (!Number.isFinite(h) || h <= 0) return 1;
  let p = 0;
  for (let k = 1; k <= 50; k++) {
    const term = Math.exp(-2 * k * k * h * h);
    p += k % 2 === 1 ? 2 * term : -2 * term;
    if (term < 1e-12) break;
  }
  return Math.max(0, Math.min(1, p));
}

function computeCusumLinearity(
  xs: readonly number[],
  ys: readonly number[],
  slope: number,
  intercept: number
): { cusumH: number; pValue: number } {
  const n = xs.length;
  if (n < 5) return { cusumH: 0, pValue: 1 };
  const denom = Math.sqrt(1 + slope * slope);
  const scored = xs.map((x, i) => {
    const d = (ys[i] - intercept - slope * x) / denom;
    const r = (ys[i] + x / (slope === 0 ? 1e-9 : slope) - intercept) / denom;
    return { d, r };
  });
  scored.sort((a, b) => a.r - b.r);

  let pos = 0;
  let neg = 0;
  for (const s of scored) {
    if (s.d > 0) pos++;
    else if (s.d < 0) neg++;
  }
  if (pos === 0 || neg === 0) return { cusumH: 0, pValue: 1 };

  const stepPos = Math.sqrt(neg / pos);
  const stepNeg = -Math.sqrt(pos / neg);
  let cum = 0;
  let maxAbs = 0;
  for (const s of scored) {
    if (s.d > 0) cum += stepPos;
    else if (s.d < 0) cum += stepNeg;
    if (Math.abs(cum) > maxAbs) maxAbs = Math.abs(cum);
  }
  const h = maxAbs / Math.sqrt(pos + neg);
  return { cusumH: h, pValue: cusumPValue(h) };
}

export function computeMethodComparison(
  xValues: readonly number[],
  yValues: readonly number[],
  options: MethodComparisonOptions = {}
): MethodComparisonResult | null {
  const xs: number[] = [];
  const ys: number[] = [];
  const len = Math.min(xValues.length, yValues.length);
  for (let i = 0; i < len; i++) {
    const x = xValues[i];
    const y = yValues[i];
    if (Number.isFinite(x) && Number.isFinite(y)) {
      xs.push(x);
      ys.push(y);
    }
  }
  const n = xs.length;
  if (n < 3) return null;

  const method: MethodComparisonMode = options.method === "deming" ? "deming" : "passing_bablok";
  const lambda =
    typeof options.demingLambda === "number" && Number.isFinite(options.demingLambda) && options.demingLambda > 0
      ? options.demingLambda
      : 1.0;

  const xMin = Math.min(...xs);
  const xMax = Math.max(...xs);
  const yMin = Math.min(...ys);
  const yMax = Math.max(...ys);
  const r = pearsonR(xs, ys);

  if (method === "deming") {
    const full = demingFit(xs, ys, lambda);
    // Jackknife SE for slope & intercept
    const jSlopes: number[] = [];
    const jInts: number[] = [];
    for (let i = 0; i < n; i++) {
      const subX = xs.filter((_, idx) => idx !== i);
      const subY = ys.filter((_, idx) => idx !== i);
      const jf = demingFit(subX, subY, lambda);
      jSlopes.push(jf.slope);
      jInts.push(jf.intercept);
    }
    const ms = jSlopes.reduce((a, b) => a + b, 0) / n;
    const mi = jInts.reduce((a, b) => a + b, 0) / n;
    const seSlope = Math.sqrt(((n - 1) / n) * jSlopes.reduce((a, b) => a + (b - ms) * (b - ms), 0));
    const seInt = Math.sqrt(((n - 1) / n) * jInts.reduce((a, b) => a + (b - mi) * (b - mi), 0));
    const tCrit = Z_975 + 0.5 / Math.max(2, n - 2); // slight small-sample t adjustment
    const slopeCiLower = full.slope - tCrit * seSlope;
    const slopeCiUpper = full.slope + tCrit * seSlope;
    const interceptCiLower = full.intercept - tCrit * seInt;
    const interceptCiUpper = full.intercept + tCrit * seInt;
    const lin = computeCusumLinearity(xs, ys, full.slope, full.intercept);

    return {
      method: "deming",
      n,
      slope: full.slope,
      slopeCiLower,
      slopeCiUpper,
      intercept: full.intercept,
      interceptCiLower,
      interceptCiUpper,
      proportionalBias: slopeCiLower > 1 || slopeCiUpper < 1,
      constantBias: interceptCiLower > 0 || interceptCiUpper < 0,
      r,
      cusumH: lin.cusumH,
      cusumPValue: lin.pValue,
      isLinear: lin.pValue >= 0.05,
      xMin,
      xMax,
      yMin,
      yMax,
      lambda
    };
  }

  // Exact Passing-Bablok non-parametric regression
  const slopes: number[] = [];
  let kOffset = 0;
  for (let i = 0; i < n - 1; i++) {
    for (let j = i + 1; j < n; j++) {
      const dx = xs[j] - xs[i];
      const dy = ys[j] - ys[i];
      if (dx === 0 && dy === 0) continue;
      if (dx === 0) {
        slopes.push(dy > 0 ? Number.POSITIVE_INFINITY : Number.NEGATIVE_INFINITY);
        continue;
      }
      const s = dy / dx;
      if (Math.abs(s + 1) < 1e-12) continue; // exclude exact -1
      if (s < -1) kOffset++;
      slopes.push(s);
    }
  }
  if (slopes.length === 0) return null;

  slopes.sort((a, b) => a - b);
  const N = slopes.length;
  // Shifted median index per Passing & Bablok (1983)
  const rawMid = (N + 1) / 2 + kOffset;
  const pickSlope = (oneBasedIdx: number): number => {
    const clamped = Math.max(1, Math.min(N, oneBasedIdx));
    const lo = Math.floor(clamped) - 1;
    const hi = Math.ceil(clamped) - 1;
    return (slopes[lo] + slopes[hi]) * 0.5;
  };

  let slope = pickSlope(rawMid);
  if (!Number.isFinite(slope)) {
    const finiteSlopes = slopes.filter(Number.isFinite);
    slope = finiteSlopes.length > 0 ? medianSorted(finiteSlopes) : 1;
  }

  const cGamma = Z_975 * Math.sqrt((n * (n - 1) * (2 * n + 5)) / 18);
  const m1 = Math.round((N - cGamma) / 2) + kOffset;
  const m2 = N - Math.round((N - cGamma) / 2) + 1 + kOffset;
  const slopeCiLower = pickSlope(m1);
  const slopeCiUpper = pickSlope(m2);

  const intercept = medianSorted(xs.map((x, i) => ys[i] - slope * x).sort((a, b) => a - b));
  const interceptCiLower = medianSorted(
    xs.map((x, i) => ys[i] - slopeCiUpper * x).sort((a, b) => a - b)
  );
  const interceptCiUpper = medianSorted(
    xs.map((x, i) => ys[i] - slopeCiLower * x).sort((a, b) => a - b)
  );

  // Confirm normalCdf import stays useful via two-sided z check fallback if needed
  const lin = computeCusumLinearity(xs, ys, slope, intercept);
  const pFinal = Number.isFinite(lin.pValue) ? lin.pValue : 2 * (1 - normalCdf(lin.cusumH));

  return {
    method: "passing_bablok",
    n,
    slope,
    slopeCiLower,
    slopeCiUpper,
    intercept,
    interceptCiLower,
    interceptCiUpper,
    proportionalBias: slopeCiLower > 1 || slopeCiUpper < 1,
    constantBias: interceptCiLower > 0 || interceptCiUpper < 0,
    r,
    cusumH: lin.cusumH,
    cusumPValue: pFinal,
    isLinear: pFinal >= 0.05,
    xMin,
    xMax,
    yMin,
    yMax,
    lambda
  };
}
