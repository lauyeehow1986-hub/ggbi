/**
 * Pure TypeScript, zero-dependency, CSP-safe Nelson-Siegel-Svensson (NSS) Yield Curve Fitting engine.
 * Solves linear OLS for (beta0..beta3) via Gaussian elimination with partial pivoting across a (tau1, tau2) grid.
 */

export interface YieldPointInput {
  tenor: string | number;
  yield: number | null | undefined;
}

export interface YieldCurveOptions {
  /** Model variant: "auto" selects NSS when >= 6 valid points, NS when 4-5 points. Default "auto". */
  model?: "auto" | "nss" | "ns";
  /** Number of points along the smooth output curve. Default 60. */
  curvePoints?: number;
  /** Optional upper bound (years) for the smooth curve. Defaults to max observed tenor. */
  maxTenor?: number;
  /** Optional ridge penalty added to OLS normal equations for stability. Default 1e-10. */
  ridge?: number;
  /** Custom candidate grid for tau1. */
  tau1Grid?: ReadonlyArray<number>;
  /** Custom candidate grid for tau2. */
  tau2Grid?: ReadonlyArray<number>;
}

export interface NssParams {
  beta0: number;
  beta1: number;
  beta2: number;
  beta3: number;
  tau1: number;
  tau2: number;
}

export interface FittedYieldPoint {
  tenorYears: number;
  yield: number;
}

export interface ObservedYieldFit {
  label: string;
  tenorYears: number;
  observed: number;
  fitted: number;
  residual: number;
}

export interface YieldCurveNssResult {
  model: "nss" | "ns";
  params: NssParams;
  observed: ObservedYieldFit[];
  curve: FittedYieldPoint[];
  rmse: number;
  rSquared: number;
  yield10y: number | null;
  yield2y: number | null;
  yield3m: number | null;
  spread10y2y: number | null;
  spread10y3m: number | null;
  isInverted: boolean;
  warnings: string[];
}

const DEFAULT_TAU1_GRID = [
  0.15, 0.25, 0.35, 0.5, 0.7, 0.95, 1.25, 1.6, 2.0, 2.5, 3.2, 4.0, 5.2, 7.0, 9.5, 12.0
];
const DEFAULT_TAU2_GRID = [
  0.2, 0.35, 0.55, 0.85, 1.2, 1.7, 2.3, 3.1, 4.2, 5.8, 8.0, 11.0, 15.0
];

function isFiniteNum(v: unknown): v is number {
  return typeof v === "number" && Number.isFinite(v);
}

/**
 * Parse a tenor label into years (e.g., "1M" -> 1/12, "6W" -> 6/52, "10Y" -> 10, "1Y6M" -> 1.5, 5 -> 5).
 * Returns null if the input cannot be parsed cleanly.
 */
export function parseTenorYears(label: string | number): number | null {
  if (typeof label === "number") {
    return Number.isFinite(label) && label >= 0 ? label : null;
  }
  if (typeof label !== "string") return null;

  const s = label.trim().toUpperCase();
  if (s === "") return null;

  if (s === "ON" || s === "O/N" || s === "OVERNIGHT" || s === "TN" || s === "T/N") {
    return 1 / 365;
  }

  // Plain numeric years
  if (/^\d+(?:\.\d+)?$/.test(s)) {
    const val = Number(s);
    return Number.isFinite(val) && val >= 0 ? val : null;
  }

  // Compound e.g. "1Y6M" or "2Y 3M"
  const compound = /^(\d+(?:\.\d+)?)\s*Y(?:RS?|EARS?)?\s*(\d+(?:\.\d+)?)\s*M(?:OS?|ONTHS?)?$/.exec(s);
  if (compound) {
    const yrs = Number(compound[1]);
    const mos = Number(compound[2]);
    if (Number.isFinite(yrs) && Number.isFinite(mos)) {
      return yrs + mos / 12;
    }
  }

  // Single unit e.g. "1M", "3M", "6W", "10Y", "30 DAYS"
  const match = /^(\d+(?:\.\d+)?)\s*(D|DAY|DAYS|W|WK|WKS|WEEK|WEEKS|M|MO|MOS|MON|MONTH|MONTHS|Y|YR|YRS|YEAR|YEARS)$/.exec(
    s
  );
  if (!match) return null;

  const num = Number(match[1]);
  if (!Number.isFinite(num) || num < 0) return null;

  const unit = match[2];
  if (unit.startsWith("D")) return num / 365;
  if (unit.startsWith("W")) return num / 52;
  if (unit.startsWith("M")) return num / 12;
  if (unit.startsWith("Y")) return num;
  return null;
}

/** Loading factor L1(x) = (1 - exp(-x)) / x with Taylor expansion near 0. */
function loading1(x: number): number {
  if (Math.abs(x) < 1e-6) {
    return 1 - x / 2 + (x * x) / 6 - (x * x * x) / 24;
  }
  return (1 - Math.exp(-x)) / x;
}

/** Loading factor L2(x) = (1 - exp(-x)) / x - exp(-x) with Taylor expansion near 0. */
function loading2(x: number): number {
  if (Math.abs(x) < 1e-6) {
    return x / 2 - (x * x) / 3 + (x * x * x) / 8;
  }
  return (1 - Math.exp(-x)) / x - Math.exp(-x);
}

/**
 * Evaluate the Nelson-Siegel or Nelson-Siegel-Svensson yield curve at maturity `t` years.
 */
export function evaluateNssYield(t: number, params: NssParams): number {
  const safeT = Math.max(0, t);
  const tau1 = Math.max(1e-6, params.tau1);
  const x1 = safeT / tau1;
  let y = params.beta0 + params.beta1 * loading1(x1) + params.beta2 * loading2(x1);
  if (params.beta3 !== 0 && params.tau2 > 1e-6) {
    const x2 = safeT / params.tau2;
    y += params.beta3 * loading2(x2);
  }
  return y;
}

/**
 * Solve a small dense linear system A * x = b using Gaussian elimination with partial pivoting.
 * Returns null if the system is singular.
 */
function solveLinearSystem(A: ReadonlyArray<ReadonlyArray<number>>, b: ReadonlyArray<number>): number[] | null {
  const n = b.length;
  const M: number[][] = Array.from({ length: n }, (_, i) => [...A[i], b[i]]);

  for (let col = 0; col < n; col++) {
    let pivotRow = col;
    let pivotAbs = Math.abs(M[col][col]);
    for (let row = col + 1; row < n; row++) {
      const val = Math.abs(M[row][col]);
      if (val > pivotAbs) {
        pivotAbs = val;
        pivotRow = row;
      }
    }
    if (pivotAbs < 1e-15) {
      return null;
    }
    if (pivotRow !== col) {
      const tmp = M[col];
      M[col] = M[pivotRow];
      M[pivotRow] = tmp;
    }

    const pivot = M[col][col];
    for (let row = col + 1; row < n; row++) {
      const factor = M[row][col] / pivot;
      M[row][col] = 0;
      for (let k = col + 1; k <= n; k++) {
        M[row][k] -= factor * M[col][k];
      }
    }
  }

  const x = new Array<number>(n).fill(0);
  for (let i = n - 1; i >= 0; i--) {
    let sum = M[i][n];
    for (let k = i + 1; k < n; k++) {
      sum -= M[i][k] * x[k];
    }
    x[i] = sum / M[i][i];
  }
  return x;
}

function fitOlsForTau(
  tenors: ReadonlyArray<number>,
  yields: ReadonlyArray<number>,
  tau1: number,
  tau2: number | null,
  ridge: number
): { params: NssParams; sse: number } | null {
  const n = tenors.length;
  const p = tau2 !== null ? 4 : 3;
  const xtx: number[][] = Array.from({ length: p }, () => new Array<number>(p).fill(0));
  const xty = new Array<number>(p).fill(0);

  for (let i = 0; i < n; i++) {
    const t = tenors[i];
    const x1 = t / tau1;
    const row =
      p === 4
        ? [1, loading1(x1), loading2(x1), loading2(t / tau2!)]
        : [1, loading1(x1), loading2(x1)];
    const y = yields[i];
    for (let r = 0; r < p; r++) {
      xty[r] += row[r] * y;
      for (let c = r; c < p; c++) {
        xtx[r][c] += row[r] * row[c];
      }
    }
  }
  for (let r = 0; r < p; r++) {
    xtx[r][r] += ridge;
    for (let c = 0; c < r; c++) {
      xtx[r][c] = xtx[c][r];
    }
  }

  const beta = solveLinearSystem(xtx, xty);
  if (!beta || beta.some((v) => !Number.isFinite(v))) {
    return null;
  }

  const params: NssParams = {
    beta0: beta[0],
    beta1: beta[1],
    beta2: beta[2],
    beta3: p === 4 ? beta[3] : 0,
    tau1,
    tau2: tau2 ?? 0
  };

  let sse = 0;
  for (let i = 0; i < n; i++) {
    const err = yields[i] - evaluateNssYield(tenors[i], params);
    sse += err * err;
  }
  return { params, sse };
}

/**
 * Fit a Nelson-Siegel-Svensson (6-parameter) or Nelson-Siegel (4-parameter) yield curve
 * via grid search over (tau1, tau2) with local refinement and OLS beta estimation.
 */
export function fitNelsonSiegelSvensson(
  points: ReadonlyArray<YieldPointInput>,
  opts: YieldCurveOptions = {}
): YieldCurveNssResult {
  const ridge = isFiniteNum(opts.ridge) && opts.ridge >= 0 ? opts.ridge : 1e-10;
  const curvePoints = Math.max(2, Math.floor(opts.curvePoints ?? 60));
  const warnings: string[] = [];

  const parsed: Array<{ label: string; tenorYears: number; yield: number }> = [];
  for (const pt of points ?? []) {
    if (!pt || !isFiniteNum(pt.yield)) continue;
    const t = parseTenorYears(pt.tenor);
    if (t === null) {
      warnings.push(`Could not parse tenor "${String(pt.tenor)}"; point skipped.`);
      continue;
    }
    parsed.push({ label: String(pt.tenor), tenorYears: t, yield: pt.yield });
  }

  parsed.sort((a, b) => a.tenorYears - b.tenorYears);

  if (parsed.length === 0) {
    warnings.push("No valid yield curve points provided.");
    return {
      model: "ns",
      params: { beta0: 0, beta1: 0, beta2: 0, beta3: 0, tau1: 1, tau2: 0 },
      observed: [],
      curve: [],
      rmse: 0,
      rSquared: 0,
      yield10y: null,
      yield2y: null,
      yield3m: null,
      spread10y2y: null,
      spread10y3m: null,
      isInverted: false,
      warnings
    };
  }

  const tenors = parsed.map((p) => p.tenorYears);
  const yields = parsed.map((p) => p.yield);
  const meanY = yields.reduce((s, v) => s + v, 0) / yields.length;

  let model: "nss" | "ns";
  if (opts.model === "ns") {
    model = "ns";
  } else if (opts.model === "nss") {
    model = parsed.length >= 4 ? "nss" : "ns";
    if (parsed.length < 4) {
      warnings.push("Fewer than 4 points provided; fell back from NSS to NS.");
    }
  } else {
    model = parsed.length >= 6 ? "nss" : "ns";
    if (parsed.length < 6) {
      warnings.push(`Only ${parsed.length} points provided; using 4-parameter Nelson-Siegel model.`);
    }
  }

  const tau1Grid = opts.tau1Grid && opts.tau1Grid.length > 0 ? opts.tau1Grid : DEFAULT_TAU1_GRID;
  const tau2Grid = opts.tau2Grid && opts.tau2Grid.length > 0 ? opts.tau2Grid : DEFAULT_TAU2_GRID;

  let best: { params: NssParams; sse: number } = {
    params: { beta0: meanY, beta1: 0, beta2: 0, beta3: 0, tau1: 1.5, tau2: model === "nss" ? 3.0 : 0 },
    sse: yields.reduce((s, y) => s + (y - meanY) * (y - meanY), 0)
  };

  if (parsed.length >= 3) {
    if (model === "nss") {
      // Coarse grid search
      for (const tau1 of tau1Grid) {
        if (!isFiniteNum(tau1) || tau1 <= 0) continue;
        for (const tau2 of tau2Grid) {
          if (!isFiniteNum(tau2) || tau2 <= 0) continue;
          if (Math.abs(tau1 - tau2) < 0.05) continue;
          const fit = fitOlsForTau(tenors, yields, tau1, tau2, ridge);
          if (fit && fit.sse < best.sse) {
            best = fit;
          }
        }
      }

      // Multi-scale local refinement around best (tau1, tau2)
      const scales = [0.25, 0.12, 0.05, 0.02];
      for (const s of scales) {
        const baseT1 = best.params.tau1;
        const baseT2 = best.params.tau2 || 2.0;
        const mults = [1 - s, 1 - s / 2, 1, 1 + s / 2, 1 + s];
        for (const m1 of mults) {
          const t1 = Math.max(0.05, baseT1 * m1);
          for (const m2 of mults) {
            const t2 = Math.max(0.05, baseT2 * m2);
            if (Math.abs(t1 - t2) < 0.02) continue;
            const fit = fitOlsForTau(tenors, yields, t1, t2, ridge);
            if (fit && fit.sse < best.sse) {
              best = fit;
            }
          }
        }
      }
    } else {
      // 4-parameter Nelson-Siegel
      for (const tau1 of tau1Grid) {
        if (!isFiniteNum(tau1) || tau1 <= 0) continue;
        const fit = fitOlsForTau(tenors, yields, tau1, null, ridge);
        if (fit && fit.sse < best.sse) {
          best = fit;
        }
      }
      const scales = [0.25, 0.12, 0.05, 0.02];
      for (const s of scales) {
        const baseT1 = best.params.tau1;
        for (const m1 of [1 - s, 1 - s / 2, 1, 1 + s / 2, 1 + s]) {
          const t1 = Math.max(0.05, baseT1 * m1);
          const fit = fitOlsForTau(tenors, yields, t1, null, ridge);
          if (fit && fit.sse < best.sse) {
            best = fit;
          }
        }
      }
    }
  } else {
    warnings.push("Fewer than 3 points provided; fitted flat curve at mean yield.");
  }

  const observed: ObservedYieldFit[] = parsed.map((p) => {
    const fitted = evaluateNssYield(p.tenorYears, best.params);
    return {
      label: p.label,
      tenorYears: p.tenorYears,
      observed: p.yield,
      fitted,
      residual: p.yield - fitted
    };
  });

  const sse = observed.reduce((s, o) => s + o.residual * o.residual, 0);
  const sst = observed.reduce((s, o) => s + (o.observed - meanY) * (o.observed - meanY), 0);
  const rmse = Math.sqrt(sse / observed.length);
  const rSquared = sst > 1e-18 ? 1 - sse / sst : sse < 1e-18 ? 1 : 0;

  // Smooth curve spanning observed minTenor to maxTenor (or opts.maxTenor)
  const minT = Math.min(...tenors);
  const maxT = Math.max(minT, isFiniteNum(opts.maxTenor) ? opts.maxTenor : Math.max(...tenors));
  const curve: FittedYieldPoint[] = [];
  for (let i = 0; i < curvePoints; i++) {
    const t = minT + ((maxT - minT) * i) / (curvePoints - 1);
    curve.push({ tenorYears: t, yield: evaluateNssYield(t, best.params) });
  }

  const yield10y = parsed.length >= 1 ? evaluateNssYield(10, best.params) : null;
  const yield2y = parsed.length >= 1 ? evaluateNssYield(2, best.params) : null;
  const yield3m = parsed.length >= 1 ? evaluateNssYield(0.25, best.params) : null;
  const spread10y2y = yield10y !== null && yield2y !== null ? yield10y - yield2y : null;
  const spread10y3m = yield10y !== null && yield3m !== null ? yield10y - yield3m : null;
  const isInverted =
    (spread10y2y !== null && spread10y2y < 0) || (spread10y3m !== null && spread10y3m < 0);

  return {
    model,
    params: best.params,
    observed,
    curve,
    rmse,
    rSquared,
    yield10y,
    yield2y,
    yield3m,
    spread10y2y,
    spread10y3m,
    isInverted,
    warnings
  };
}
