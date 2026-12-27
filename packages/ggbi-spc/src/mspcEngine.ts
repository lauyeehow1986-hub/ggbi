/**
 * Workstream B — Multivariate SPC Engine (Hotelling T² + MYT Decomposition + Lowry MEWMA + 2D Covariance Ellipse)
 * Pure TypeScript, zero network, zero DOM globals, zero Math.random(), zero eval/new Function/WebAssembly.
 */

export interface HotellingT2Observation {
  index: number;
  phase: 1 | 2;
  t2: number;
  ucl: number;
  signal: boolean;
  mytDecomposition?: Record<string, number>;
}

export interface HotellingT2Result {
  variables: string[];
  phase1Count: number;
  alpha: number;
  meanVector: number[];
  uclPhase1: number;
  uclPhase2: number;
  signalCount: number;
  observations: HotellingT2Observation[];
}

export interface MewmaObservation {
  index: number;
  t2Mewma: number;
  signal: boolean;
}

export interface MewmaResult {
  chartType: "MEWMA";
  p: number;
  phase1Count: number;
  r: number;
  hLimit: number;
  signalCount: number;
  series: MewmaObservation[];
}

export interface CovarianceEllipse2D {
  center: [number, number];
  eigenvalues: [number, number];
  semiMajor: number;
  semiMinor: number;
  angleRad: number;
  angleDeg: number;
  thresholdT2: number;
  alpha: number;
  covariance: [[number, number], [number, number]];
}

function invertMatrix(M: number[][]): number[][] {
  const n = M.length;
  const A = M.map((row, i) => [
    ...row,
    ...Array.from({ length: n }, (_, j) => (i === j ? 1 : 0))
  ]);
  for (let col = 0; col < n; col++) {
    let pivot = col;
    for (let r = col + 1; r < n; r++) {
      if (Math.abs(A[r][col]) > Math.abs(A[pivot][col])) pivot = r;
    }
    if (Math.abs(A[pivot][col]) < 1e-12) {
      throw new Error(
        "Singular covariance matrix: ensure Phase I sample size exceeds variables and remove collinear columns."
      );
    }
    [A[col], A[pivot]] = [A[pivot], A[col]];
    const div = A[col][col];
    for (let j = 0; j < 2 * n; j++) A[col][j] /= div;
    for (let r = 0; r < n; r++) {
      if (r === col) continue;
      const f = A[r][col];
      for (let j = 0; j < 2 * n; j++) A[r][j] -= f * A[col][j];
    }
  }
  return A.map((row) => row.slice(n));
}

function quadForm(diff: number[], invCov: number[][]): number {
  let sum = 0;
  for (let i = 0; i < diff.length; i++) {
    let rowDot = 0;
    for (let j = 0; j < diff.length; j++) rowDot += invCov[i][j] * diff[j];
    sum += diff[i] * rowDot;
  }
  return Math.max(0, sum);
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
  const x = z;
  let y = z;
  let tmp = x + 5.5;
  tmp -= (x + 0.5) * Math.log(tmp);
  let ser = 1.000000000190015;
  for (let j = 0; j < c.length; j++) ser += c[j] / ++y;
  return -tmp + Math.log((2.5066282746310005 * ser) / x);
}

function betacf(a: number, b: number, x: number): number {
  let c = 1;
  let d = 1 - ((a + b) * x) / (a + 1);
  if (Math.abs(d) < 1e-30) d = 1e-30;
  d = 1 / d;
  let h = d;
  for (let m = 1; m <= 200; m++) {
    const m2 = 2 * m;
    let aa = (m * (b - m) * x) / ((a - 1 + m2) * (a + m2));
    d = 1 + aa * d;
    if (Math.abs(d) < 1e-30) d = 1e-30;
    c = 1 + aa / c;
    if (Math.abs(c) < 1e-30) c = 1e-30;
    d = 1 / d;
    h *= d * c;
    aa = (-(a + m) * (a + b + m) * x) / ((a + m2) * (a + 1 + m2));
    d = 1 + aa * d;
    if (Math.abs(d) < 1e-30) d = 1e-30;
    c = 1 + aa / c;
    if (Math.abs(c) < 1e-30) c = 1e-30;
    d = 1 / d;
    const del = d * c;
    h *= del;
    if (Math.abs(del - 1) < 1e-12) break;
  }
  return h;
}

function regIncBeta(x: number, a: number, b: number): number {
  if (x <= 0) return 0;
  if (x >= 1) return 1;
  const bt = Math.exp(
    logGamma(a + b) - logGamma(a) - logGamma(b) + a * Math.log(x) + b * Math.log(1 - x)
  );
  return x < (a + 1) / (a + b + 2)
    ? (bt * betacf(a, b, x)) / a
    : 1 - (bt * betacf(b, a, 1 - x)) / b;
}

function betaQuantile(prob: number, a: number, b: number): number {
  let lo = 0;
  let hi = 1;
  for (let i = 0; i < 60; i++) {
    const mid = (lo + hi) / 2;
    if (regIncBeta(mid, a, b) < prob) lo = mid;
    else hi = mid;
  }
  return (lo + hi) / 2;
}

function fQuantile(prob: number, d1: number, d2: number): number {
  const bx = betaQuantile(prob, d1 / 2, d2 / 2);
  return (d2 * bx) / Math.max(d1 * (1 - bx), 1e-12);
}

function meanAndCov(rows: number[][]): { mean: number[]; cov: number[][] } {
  const m = rows.length;
  const p = rows[0].length;
  const mean = new Array<number>(p).fill(0);
  for (const row of rows) {
    for (let j = 0; j < p; j++) mean[j] += row[j] / m;
  }
  const cov = Array.from({ length: p }, () => new Array<number>(p).fill(0));
  for (const row of rows) {
    for (let i = 0; i < p; i++) {
      for (let j = 0; j < p; j++) {
        cov[i][j] += ((row[i] - mean[i]) * (row[j] - mean[j])) / (m - 1);
      }
    }
  }
  return { mean, cov };
}

/**
 * Hotelling's T² multivariate control chart with exact Beta Phase I UCL,
 * F-distribution Phase II UCL, and telescoping Mason-Tracy-Young (MYT)
 * variable decomposition on out-of-control signals.
 */
export function computeHotellingT2(
  rows: number[][],
  phase1Count: number,
  alpha = 0.05,
  variableNames?: string[]
): HotellingT2Result {
  const total = rows.length;
  const p = rows[0]?.length ?? 0;
  const m = Math.min(phase1Count, total);
  if (m <= p + 1) {
    throw new Error(`Phase I sample size (${m}) must exceed variables + 1 (${p + 1}).`);
  }

  const phase1 = rows.slice(0, m);
  const { mean, cov } = meanAndCov(phase1);
  const invCov = invertMatrix(cov);
  const names =
    variableNames && variableNames.length === p
      ? variableNames
      : Array.from({ length: p }, (_, i) => `V${i + 1}`);

  const uclPhase1 = ((m - 1) ** 2 / m) * betaQuantile(1 - alpha, p / 2, (m - p - 1) / 2);
  const uclPhase2 =
    ((p * (m + 1) * (m - 1)) / (m * m - m * p)) * fQuantile(1 - alpha, p, m - p);

  const prefixInvs: number[][][] = [];
  for (let k = 1; k <= p; k++) {
    const subCov = cov.slice(0, k).map((r) => r.slice(0, k));
    prefixInvs.push(invertMatrix(subCov));
  }

  const observations: HotellingT2Observation[] = rows.map((row, idx) => {
    const diff = row.map((v, j) => v - mean[j]);
    const t2 = quadForm(diff, invCov);
    const phase: 1 | 2 = idx < m ? 1 : 2;
    const ucl = phase === 1 ? uclPhase1 : uclPhase2;
    const signal = t2 > ucl;

    let mytDecomposition: Record<string, number> | undefined;
    if (signal) {
      mytDecomposition = {};
      let prevT2 = 0;
      for (let k = 1; k <= p; k++) {
        const subT2 = quadForm(diff.slice(0, k), prefixInvs[k - 1]);
        mytDecomposition[names[k - 1]] = Number((subT2 - prevT2).toFixed(8));
        prevT2 = subT2;
      }
    }

    return {
      index: idx,
      phase,
      t2: Number(t2.toFixed(8)),
      ucl: Number(ucl.toFixed(6)),
      signal,
      mytDecomposition
    };
  });

  return {
    variables: names,
    phase1Count: m,
    alpha,
    meanVector: mean.map((v) => Number(v.toFixed(6))),
    uclPhase1: Number(uclPhase1.toFixed(6)),
    uclPhase2: Number(uclPhase2.toFixed(6)),
    signalCount: observations.filter((o) => o.signal).length,
    observations
  };
}

/**
 * Lowry (1992) Multivariate EWMA (MEWMA) chart with exact finite-time covariance scaling.
 */
export function computeMewmaChart(
  rows: number[][],
  phase1Count: number,
  r = 0.2,
  hLimit = 10.97
): MewmaResult {
  const m = Math.min(phase1Count, rows.length);
  const p = rows[0]?.length ?? 0;
  if (m <= p + 1) {
    throw new Error("Phase I sample size must exceed variables + 1.");
  }

  const { mean, cov } = meanAndCov(rows.slice(0, m));
  const invCov = invertMatrix(cov);
  let z = new Array<number>(p).fill(0);

  const series: MewmaObservation[] = rows.map((row, idx) => {
    const t = idx + 1;
    const centered = row.map((v, j) => v - mean[j]);
    z = z.map((prev, j) => r * centered[j] + (1 - r) * prev);
    const scaleFactor = (r / (2 - r)) * (1 - Math.pow(1 - r, 2 * t));
    const t2Mewma = quadForm(z, invCov) / Math.max(scaleFactor, 1e-12);
    return {
      index: idx,
      t2Mewma: Number(t2Mewma.toFixed(6)),
      signal: t2Mewma > hLimit
    };
  });

  return {
    chartType: "MEWMA",
    p,
    phase1Count: m,
    r,
    hLimit,
    signalCount: series.filter((s) => s.signal).length,
    series
  };
}

/**
 * Compute eigenvalues, orientation angle, and semi-axes of the 2D Phase I
 * Hotelling T² control ellipse for Preset 25 rendering.
 */
export function computeCovarianceEllipse2D(
  rows: number[][],
  alpha = 0.05
): CovarianceEllipse2D {
  const m = rows.length;
  if (m <= 3) {
    throw new Error(`2D covariance ellipse requires at least 4 Phase I observations (got ${m}).`);
  }
  if ((rows[0]?.length ?? 0) < 2) {
    throw new Error("2D covariance ellipse requires at least 2 variables per row.");
  }

  const rows2d = rows.map((row) => [row[0], row[1]]);
  const { mean, cov } = meanAndCov(rows2d);
  const sxx = cov[0][0];
  const syy = cov[1][1];
  const sxy = cov[0][1];

  const trace = sxx + syy;
  const diff = sxx - syy;
  const disc = Math.sqrt(diff * diff + 4 * sxy * sxy);
  const lambda1 = Math.max(0, 0.5 * (trace + disc));
  const lambda2 = Math.max(0, 0.5 * (trace - disc));

  const angleRad =
    Math.abs(sxy) < 1e-15 ? (sxx >= syy ? 0 : Math.PI / 2) : 0.5 * Math.atan2(2 * sxy, diff);
  const angleDeg = (angleRad * 180) / Math.PI;

  const thresholdT2 = ((m - 1) ** 2 / m) * betaQuantile(1 - alpha, 1, (m - 3) / 2);
  const semiMajor = Math.sqrt(lambda1 * thresholdT2);
  const semiMinor = Math.sqrt(lambda2 * thresholdT2);

  return {
    center: [Number(mean[0].toFixed(6)), Number(mean[1].toFixed(6))],
    eigenvalues: [Number(lambda1.toFixed(6)), Number(lambda2.toFixed(6))],
    semiMajor: Number(semiMajor.toFixed(6)),
    semiMinor: Number(semiMinor.toFixed(6)),
    angleRad: Number(angleRad.toFixed(6)),
    angleDeg: Number(angleDeg.toFixed(6)),
    thresholdT2: Number(thresholdT2.toFixed(6)),
    alpha,
    covariance: [
      [Number(sxx.toFixed(6)), Number(sxy.toFixed(6))],
      [Number(cov[1][0].toFixed(6)), Number(syy.toFixed(6))]
    ]
  };
}
