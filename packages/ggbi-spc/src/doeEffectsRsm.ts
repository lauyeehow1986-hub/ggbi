/**
 * Preset 84 — Six Sigma DOE Half-Normal Effects (Lenth 1989) &
 * Response Surface Methodology (RSM) Quadratic Contour Engine.
 * Pure TypeScript, zero network, zero DOM globals, zero Math.random(),
 * zero eval / new Function / WebAssembly.
 */

export interface DoeEffectInput {
  factor: string;
  effect: number;
  category?: string | null;
  rowIndex?: number;
}

export interface DoeEffectPoint {
  factor: string;
  effect: number;
  absEffect: number;
  rank: number;
  halfNormalQuantile: number;
  isSignificantMe: boolean;
  isSignificantSme: boolean;
  category: string | null;
  rowIndex: number | null;
}

export interface DoeHalfNormalOptions {
  alpha?: number;
}

export interface DoeHalfNormalResult {
  points: DoeEffectPoint[];
  m: number;
  alpha: number;
  s0: number;
  pse: number;
  df: number;
  gamma: number;
  tMe: number;
  tSme: number;
  me: number;
  sme: number;
  trimmedCount: number;
  significantMeCount: number;
  significantSmeCount: number;
}

export interface RsmPointInput {
  x1: number;
  x2: number;
  y: number;
  runType?: string | null;
  label?: string | null;
  rowIndex?: number;
}

export type RsmStationaryType = "maximum" | "minimum" | "saddle" | "degenerate";

export interface RsmQuadraticCoefficients {
  b0: number;
  b1: number;
  b2: number;
  b11: number;
  b22: number;
  b12: number;
}

export interface RsmContourOptions {
  gridSize?: number;
  numLevels?: number;
  paddingRatio?: number;
}

export interface RsmContourResult {
  n: number;
  points: {
    x1: number;
    x2: number;
    y: number;
    yHat: number;
    residual: number;
    runType: string | null;
    label: string | null;
    rowIndex: number | null;
  }[];
  standardizedCoefficients: RsmQuadraticCoefficients;
  coefficients: RsmQuadraticCoefficients;
  rSquared: number;
  adjRSquared: number;
  rmse: number;
  rse: number;
  x1Domain: readonly [number, number];
  x2Domain: readonly [number, number];
  x1Grid: number[];
  x2Grid: number[];
  zGrid: number[][];
  zMin: number;
  zMax: number;
  levels: number[];
  stationaryPoint: {
    x1: number;
    x2: number;
    y: number;
  } | null;
  eigenvalues: readonly [number, number];
  stationaryType: RsmStationaryType;
  ridgeApplied: boolean;
}

// ---------------------------------------------------------------------------
// Exact special functions (zero external dependencies)
// ---------------------------------------------------------------------------

function medianSorted(sorted: readonly number[]): number {
  const n = sorted.length;
  if (n === 0) return 0;
  const mid = n >> 1;
  return n % 2 === 1 ? sorted[mid] : 0.5 * (sorted[mid - 1] + sorted[mid]);
}

/**
 * Peter J. Acklam rational approximation for the inverse standard normal CDF.
 * Maximum relative error < 1.15e-9 on (0, 1).
 */
function inverseNormalCdf(p: number): number {
  if (p <= 0) return -Infinity;
  if (p >= 1) return Infinity;
  if (p === 0.5) return 0;

  const a = [
    -3.969683028665376e1,
    2.209460984245205e2,
    -2.759285104469687e2,
    1.38357751867269e2,
    -3.066479806614716e1,
    2.506628277459239
  ];
  const b = [
    -5.447609879822406e1,
    1.615858368580409e2,
    -1.556989798598866e2,
    6.680131188771972e1,
    -1.328068155288572e1
  ];
  const c = [
    -7.784894002430293e-3,
    -3.223964580411365e-1,
    -2.400758277161838,
    -2.549732539343734,
    4.374664141464968,
    2.938163982698783
  ];
  const d = [
    7.784695709041462e-3,
    3.224671290700398e-1,
    2.445134137142996,
    3.754408661907416
  ];

  const pLow = 0.02425;
  const pHigh = 1 - pLow;

  if (p < pLow) {
    const q = Math.sqrt(-2 * Math.log(p));
    return (
      (((((c[0] * q + c[1]) * q + c[2]) * q + c[3]) * q + c[4]) * q + c[5]) /
      ((((d[0] * q + d[1]) * q + d[2]) * q + d[3]) * q + 1)
    );
  }
  if (p <= pHigh) {
    const q = p - 0.5;
    const r = q * q;
    return (
      ((((((a[0] * r + a[1]) * r + a[2]) * r + a[3]) * r + a[4]) * r + a[5]) * q) /
      (((((b[0] * r + b[1]) * r + b[2]) * r + b[3]) * r + b[4]) * r + 1)
    );
  }
  const q = Math.sqrt(-2 * Math.log(1 - p));
  return (
    -(((((c[0] * q + c[1]) * q + c[2]) * q + c[3]) * q + c[4]) * q + c[5]) /
    ((((d[0] * q + d[1]) * q + d[2]) * q + d[3]) * q + 1)
  );
}

function logGamma(z: number): number {
  const c = [
    76.18009172947146,
    -86.50532032941677,
    24.01409824083091,
    -1.231739572450155,
    0.001208650973866179,
    -0.000005395239384953
  ];
  let y = z;
  let tmp = z + 5.5;
  tmp -= (z + 0.5) * Math.log(tmp);
  let ser = 1.000000000190015;
  for (let j = 0; j < c.length; j++) {
    y += 1;
    ser += c[j] / y;
  }
  return -tmp + Math.log((2.5066282746310005 * ser) / z);
}

function betacf(a: number, b: number, x: number): number {
  const fpMin = 1e-30;
  const qab = a + b;
  const qap = a + 1;
  const qam = a - 1;
  let c = 1;
  let d = 1 - (qab * x) / qap;
  if (Math.abs(d) < fpMin) d = fpMin;
  d = 1 / d;
  let h = d;

  for (let m = 1; m <= 200; m++) {
    const m2 = 2 * m;
    let aa = (m * (b - m) * x) / ((qam + m2) * (a + m2));
    d = 1 + aa * d;
    if (Math.abs(d) < fpMin) d = fpMin;
    c = 1 + aa / c;
    if (Math.abs(c) < fpMin) c = fpMin;
    d = 1 / d;
    h *= d * c;

    aa = (-(a + m) * (qab + m) * x) / ((a + m2) * (qap + m2));
    d = 1 + aa * d;
    if (Math.abs(d) < fpMin) d = fpMin;
    c = 1 + aa / c;
    if (Math.abs(c) < fpMin) c = fpMin;
    d = 1 / d;
    const del = d * c;
    h *= del;
    if (Math.abs(del - 1) < 1e-12) break;
  }
  return h;
}

function regularizedIncompleteBeta(x: number, a: number, b: number): number {
  if (x <= 0) return 0;
  if (x >= 1) return 1;
  const bt = Math.exp(
    logGamma(a + b) - logGamma(a) - logGamma(b) + a * Math.log(x) + b * Math.log(1 - x)
  );
  if (x < (a + 1) / (a + b + 2)) {
    return (bt * betacf(a, b, x)) / a;
  }
  return 1 - (bt * betacf(b, a, 1 - x)) / b;
}

/**
 * Student's t CDF supporting arbitrary positive fractional degrees of freedom.
 */
function studentTCdf(t: number, df: number): number {
  if (!Number.isFinite(t)) return t < 0 ? 0 : 1;
  if (t === 0) return 0.5;
  const x = df / (df + t * t);
  const ib = regularizedIncompleteBeta(x, df / 2, 0.5);
  return t > 0 ? 1 - 0.5 * ib : 0.5 * ib;
}

/**
 * Exact Student's t quantile for any positive fractional df > 0 via
 * bracketed bisection on the regularized incomplete beta CDF (< 1e-10 error).
 */
function studentTQuantile(p: number, df: number): number {
  if (p <= 0) return -Infinity;
  if (p >= 1) return Infinity;
  if (p === 0.5) return 0;
  if (p < 0.5) return -studentTQuantile(1 - p, df);

  let lo = 0;
  let hi = Math.max(1, inverseNormalCdf(p));
  while (studentTCdf(hi, df) < p && hi < 1e6) {
    lo = hi;
    hi *= 2;
  }

  for (let i = 0; i < 80; i++) {
    const mid = 0.5 * (lo + hi);
    const cdf = studentTCdf(mid, df);
    if (Math.abs(cdf - p) < 1e-12 || hi - lo < 1e-11 * (1 + Math.abs(mid))) {
      return mid;
    }
    if (cdf < p) lo = mid;
    else hi = mid;
  }
  return 0.5 * (lo + hi);
}

// ---------------------------------------------------------------------------
// Preset 84A — Lenth (1989) Half-Normal Effects Plot
// ---------------------------------------------------------------------------

export function computeDoeHalfNormal(
  inputs: readonly DoeEffectInput[],
  options: DoeHalfNormalOptions = {}
): DoeHalfNormalResult {
  const alpha =
    options.alpha !== undefined && Number.isFinite(options.alpha) && options.alpha > 0 && options.alpha < 1
      ? options.alpha
      : 0.05;

  const valid = inputs.filter(
    (d) => typeof d.factor === "string" && d.factor.trim().length > 0 && Number.isFinite(d.effect)
  );

  if (valid.length === 0) {
    return {
      points: [],
      m: 0,
      alpha,
      s0: 0,
      pse: 0,
      df: 1,
      gamma: 1 - alpha / 2,
      tMe: 0,
      tSme: 0,
      me: 0,
      sme: 0,
      trimmedCount: 0,
      significantMeCount: 0,
      significantSmeCount: 0
    };
  }

  const sorted = valid
    .map((d) => ({
      factor: d.factor.trim(),
      effect: d.effect,
      absEffect: Math.abs(d.effect),
      category: typeof d.category === "string" && d.category.trim().length > 0 ? d.category.trim() : null,
      rowIndex: typeof d.rowIndex === "number" && Number.isFinite(d.rowIndex) ? d.rowIndex : null
    }))
    .sort((a, b) => {
      if (a.absEffect !== b.absEffect) return a.absEffect - b.absEffect;
      return a.factor < b.factor ? -1 : a.factor > b.factor ? 1 : 0;
    });

  const m = sorted.length;
  const absEffects = sorted.map((d) => d.absEffect);

  const s0 = 1.5 * medianSorted(absEffects);
  const trimmed = absEffects.filter((a) => a < 2.5 * s0);
  const pse = trimmed.length > 0 ? 1.5 * medianSorted(trimmed) : s0;

  const df = Math.max(1, m / 3);
  const tMe = studentTQuantile(1 - alpha / 2, df);
  const gamma = 0.5 * (1 + Math.pow(1 - alpha, 1 / m));
  const tSme = studentTQuantile(gamma, df);

  const me = tMe * pse;
  const sme = tSme * pse;

  const points: DoeEffectPoint[] = sorted.map((d, i) => {
    const pHalf = 0.5 + (0.5 * (i + 0.5)) / m;
    const z = inverseNormalCdf(pHalf);
    return {
      factor: d.factor,
      effect: d.effect,
      absEffect: d.absEffect,
      rank: i + 1,
      halfNormalQuantile: z,
      isSignificantMe: d.absEffect > me,
      isSignificantSme: d.absEffect > sme,
      category: d.category,
      rowIndex: d.rowIndex
    };
  });

  return {
    points,
    m,
    alpha,
    s0,
    pse,
    df,
    gamma,
    tMe,
    tSme,
    me,
    sme,
    trimmedCount: trimmed.length,
    significantMeCount: points.filter((p) => p.isSignificantMe).length,
    significantSmeCount: points.filter((p) => p.isSignificantSme).length
  };
}

// ---------------------------------------------------------------------------
// Preset 84B — Response Surface Methodology (RSM) Quadratic Contour
// ---------------------------------------------------------------------------

function solveLinearSystem(A: readonly (readonly number[])[], b: readonly number[], ridge: number): number[] | null {
  const n = b.length;
  const M: number[][] = A.map((row, i) => [
    ...row.map((val, j) => (i === j ? val + ridge : val)),
    b[i]
  ]);

  for (let col = 0; col < n; col++) {
    let pivotRow = col;
    let pivotAbs = Math.abs(M[col][col]);
    for (let r = col + 1; r < n; r++) {
      const val = Math.abs(M[r][col]);
      if (val > pivotAbs) {
        pivotAbs = val;
        pivotRow = r;
      }
    }
    if (pivotAbs < 1e-12) {
      return null;
    }
    if (pivotRow !== col) {
      const tmp = M[col];
      M[col] = M[pivotRow];
      M[pivotRow] = tmp;
    }
    const diag = M[col][col];
    for (let j = col; j <= n; j++) {
      M[col][j] /= diag;
    }
    for (let r = 0; r < n; r++) {
      if (r === col) continue;
      const factor = M[r][col];
      for (let j = col; j <= n; j++) {
        M[r][j] -= factor * M[col][j];
      }
    }
  }

  return M.map((row) => row[n]);
}

function evalQuad(c: RsmQuadraticCoefficients, u1: number, u2: number): number {
  return c.b0 + c.b1 * u1 + c.b2 * u2 + c.b11 * u1 * u1 + c.b22 * u2 * u2 + c.b12 * u1 * u2;
}

export function computeRsmContour(
  inputs: readonly RsmPointInput[],
  options: RsmContourOptions = {}
): RsmContourResult {
  const valid = inputs.filter(
    (d) => Number.isFinite(d.x1) && Number.isFinite(d.x2) && Number.isFinite(d.y)
  );
  const n = valid.length;
  if (n < 6) {
    throw new Error(`RSM quadratic model requires at least 6 valid points (received ${n}).`);
  }

  const gridSize = Math.max(8, Math.min(128, Math.floor(options.gridSize ?? 32)));
  const numLevels = Math.max(2, Math.min(32, Math.floor(options.numLevels ?? 8)));
  const paddingRatio =
    options.paddingRatio !== undefined && Number.isFinite(options.paddingRatio) && options.paddingRatio >= 0
      ? options.paddingRatio
      : 0.08;

  let x1Min = Infinity;
  let x1Max = -Infinity;
  let x2Min = Infinity;
  let x2Max = -Infinity;
  let ySum = 0;
  for (const p of valid) {
    if (p.x1 < x1Min) x1Min = p.x1;
    if (p.x1 > x1Max) x1Max = p.x1;
    if (p.x2 < x2Min) x2Min = p.x2;
    if (p.x2 > x2Max) x2Max = p.x2;
    ySum += p.y;
  }

  const yMean = ySum / n;
  const x1Span = x1Max - x1Min;
  const x2Span = x2Max - x2Min;
  const cx1 = 0.5 * (x1Min + x1Max);
  const cx2 = 0.5 * (x2Min + x2Max);
  const sx1 = x1Span > 1e-12 ? 0.5 * x1Span : 1;
  const sx2 = x2Span > 1e-12 ? 0.5 * x2Span : 1;

  // Assemble 6x6 normal equations in coded/standardized coordinates (u1, u2)
  const k = 6;
  const XtX: number[][] = Array.from({ length: k }, () => new Array<number>(k).fill(0));
  const Xty: number[] = new Array<number>(k).fill(0);

  const coded = valid.map((p) => {
    const u1 = (p.x1 - cx1) / sx1;
    const u2 = (p.x2 - cx2) / sx2;
    const row = [1, u1, u2, u1 * u1, u2 * u2, u1 * u2];
    for (let i = 0; i < k; i++) {
      Xty[i] += row[i] * p.y;
      for (let j = 0; j < k; j++) {
        XtX[i][j] += row[i] * row[j];
      }
    }
    return { p, u1, u2 };
  });

  let ridgeApplied = false;
  let beta = solveLinearSystem(XtX, Xty, 0);
  if (!beta) {
    ridgeApplied = true;
    beta = solveLinearSystem(XtX, Xty, 1e-10);
  }
  if (!beta) {
    beta = solveLinearSystem(XtX, Xty, 1e-6);
  }
  if (!beta) {
    throw new Error("Unable to fit RSM quadratic surface: design matrix is severely singular.");
  }

  const standardizedCoefficients: RsmQuadraticCoefficients = {
    b0: beta[0],
    b1: beta[1],
    b2: beta[2],
    b11: beta[3],
    b22: beta[4],
    b12: beta[5]
  };

  // Transform back to original (x1, x2) coordinates
  const { b0, b1, b2, b11, b22, b12 } = standardizedCoefficients;
  const coefficients: RsmQuadraticCoefficients = {
    b0:
      b0 -
      (b1 * cx1) / sx1 -
      (b2 * cx2) / sx2 +
      (b11 * cx1 * cx1) / (sx1 * sx1) +
      (b22 * cx2 * cx2) / (sx2 * sx2) +
      (b12 * cx1 * cx2) / (sx1 * sx2),
    b1: b1 / sx1 - (2 * b11 * cx1) / (sx1 * sx1) - (b12 * cx2) / (sx1 * sx2),
    b2: b2 / sx2 - (2 * b22 * cx2) / (sx2 * sx2) - (b12 * cx1) / (sx1 * sx2),
    b11: b11 / (sx1 * sx1),
    b22: b22 / (sx2 * sx2),
    b12: b12 / (sx1 * sx2)
  };

  let sse = 0;
  let sst = 0;
  const points = coded.map(({ p, u1, u2 }) => {
    const yHat = evalQuad(standardizedCoefficients, u1, u2);
    const residual = p.y - yHat;
    sse += residual * residual;
    const dy = p.y - yMean;
    sst += dy * dy;
    return {
      x1: p.x1,
      x2: p.x2,
      y: p.y,
      yHat,
      residual,
      runType: typeof p.runType === "string" && p.runType.trim().length > 0 ? p.runType.trim() : null,
      label: typeof p.label === "string" && p.label.trim().length > 0 ? p.label.trim() : null,
      rowIndex: typeof p.rowIndex === "number" && Number.isFinite(p.rowIndex) ? p.rowIndex : null
    };
  });

  const rSquared = sst > 1e-15 ? Math.max(0, Math.min(1, 1 - sse / sst)) : 1;
  const adjRSquared = n > 6 && sst > 1e-15 ? 1 - (1 - rSquared) * ((n - 1) / (n - 6)) : rSquared;
  const rmse = Math.sqrt(sse / n);
  const rse = n > 6 ? Math.sqrt(sse / (n - 6)) : 0;

  // Hessian H = [[2*b11, b12], [b12, 2*b22]] in standardized coordinates
  const h11 = 2 * b11;
  const h22 = 2 * b22;
  const h12 = b12;
  const trace = h11 + h22;
  const disc = Math.sqrt(Math.max(0, (h11 - h22) * (h11 - h22) + 4 * h12 * h12));
  const lambda1 = 0.5 * (trace + disc);
  const lambda2 = 0.5 * (trace - disc);
  const det = h11 * h22 - h12 * h12;
  const scaleMag = Math.max(1, Math.abs(h11) + Math.abs(h22) + Math.abs(h12));
  const tol = 1e-9 * scaleMag;

  let stationaryType: RsmStationaryType = "degenerate";
  let stationaryPoint: { x1: number; x2: number; y: number } | null = null;

  if (Math.abs(det) > 1e-12 * scaleMag * scaleMag) {
    const u1Star = (-h22 * b1 + h12 * b2) / det;
    const u2Star = (-h11 * b2 + h12 * b1) / det;
    stationaryPoint = {
      x1: cx1 + u1Star * sx1,
      x2: cx2 + u2Star * sx2,
      y: evalQuad(standardizedCoefficients, u1Star, u2Star)
    };
    if (lambda1 < -tol && lambda2 < -tol) {
      stationaryType = "maximum";
    } else if (lambda1 > tol && lambda2 > tol) {
      stationaryType = "minimum";
    } else if ((lambda1 > tol && lambda2 < -tol) || (lambda1 < -tol && lambda2 > tol)) {
      stationaryType = "saddle";
    } else {
      stationaryType = "degenerate";
    }
  }

  // Evaluate grid over padded domain
  const pad1 = x1Span > 1e-12 ? x1Span * paddingRatio : 0.5;
  const pad2 = x2Span > 1e-12 ? x2Span * paddingRatio : 0.5;
  const x1Domain: readonly [number, number] = [x1Min - pad1, x1Max + pad1];
  const x2Domain: readonly [number, number] = [x2Min - pad2, x2Max + pad2];

  const x1Grid: number[] = [];
  const x2Grid: number[] = [];
  for (let i = 0; i < gridSize; i++) {
    const t = i / (gridSize - 1);
    x1Grid.push(x1Domain[0] + t * (x1Domain[1] - x1Domain[0]));
    x2Grid.push(x2Domain[0] + t * (x2Domain[1] - x2Domain[0]));
  }

  const zGrid: number[][] = [];
  let zMin = Infinity;
  let zMax = -Infinity;
  for (let j = 0; j < gridSize; j++) {
    const u2 = (x2Grid[j] - cx2) / sx2;
    const row: number[] = [];
    for (let i = 0; i < gridSize; i++) {
      const u1 = (x1Grid[i] - cx1) / sx1;
      const z = evalQuad(standardizedCoefficients, u1, u2);
      row.push(z);
      if (z < zMin) zMin = z;
      if (z > zMax) zMax = z;
    }
    zGrid.push(row);
  }

  const levels: number[] = [];
  if (zMax - zMin > 1e-12) {
    for (let l = 1; l <= numLevels; l++) {
      levels.push(zMin + (l / (numLevels + 1)) * (zMax - zMin));
    }
  } else {
    levels.push(zMin);
  }

  return {
    n,
    points,
    standardizedCoefficients,
    coefficients,
    rSquared,
    adjRSquared,
    rmse,
    rse,
    x1Domain,
    x2Domain,
    x1Grid,
    x2Grid,
    zGrid,
    zMin,
    zMax,
    levels,
    stationaryPoint,
    eigenvalues: [lambda1, lambda2],
    stationaryType,
    ridgeApplied
  };
}
