import { chiSquarePValue } from "./distributions.js";

export interface SurvivalRecord {
  time: number;
  event: 0 | 1;
  stratum?: string;
}

export interface KaplanMeierPoint {
  time: number;
  nRisk: number;
  nEvents: number;
  nCensored: number;
  survival: number;
  se: number;
  ciLower95: number;
  ciUpper95: number;
}

export interface KaplanMeierResult {
  nTotal: number;
  totalEvents: number;
  totalCensored: number;
  medianSurvival: number | null;
  censoredTimes: number[];
  curve: KaplanMeierPoint[];
}

export interface AtRiskRow {
  stratum: string;
  counts: number[];
}

export interface LogRankStratumSummary {
  stratum: string;
  n: number;
  observed: number;
  expected: number;
}

export interface LogRankTestResult {
  chiSquare: number;
  df: number;
  pValue: number;
  strata: LogRankStratumSummary[];
}

export interface StratifiedKaplanMeierResult {
  strata: Record<string, KaplanMeierResult>;
  riskTicks: number[];
  atRiskTable: AtRiskRow[];
  logRank: LogRankTestResult | null;
}

const KM_Z95 = 1.959963984540054;

function filterValidRecords(records: SurvivalRecord[]): SurvivalRecord[] {
  return records.filter(
    (r) =>
      r !== null &&
      r !== undefined &&
      Number.isFinite(r.time) &&
      r.time >= 0 &&
      (r.event === 0 || r.event === 1)
  );
}

/**
 * Compute Kaplan-Meier product-limit survival curve with Greenwood standard errors
 * and log-log transformed 95% confidence intervals (matching R survival::survfit).
 */
export function computeKaplanMeier(records: SurvivalRecord[]): KaplanMeierResult {
  const sorted = filterValidRecords(records).sort((a, b) => a.time - b.time);
  const nTotal = sorted.length;

  if (nTotal === 0) {
    return {
      nTotal: 0,
      totalEvents: 0,
      totalCensored: 0,
      medianSurvival: null,
      censoredTimes: [],
      curve: []
    };
  }

  const censoredTimes = sorted.filter((r) => r.event === 0).map((r) => r.time);
  const totalEvents = nTotal - censoredTimes.length;
  const totalCensored = censoredTimes.length;

  const uniqueEventTimes = Array.from(
    new Set(sorted.filter((r) => r.event === 1).map((r) => r.time))
  ).sort((a, b) => a - b);

  let survival = 1.0;
  let greenwoodSum = 0.0;
  let medianSurvival: number | null = null;

  const censoredAtZero = sorted.filter((r) => r.time === 0 && r.event === 0).length;
  const curve: KaplanMeierPoint[] = [
    {
      time: 0,
      nRisk: nTotal,
      nEvents: 0,
      nCensored: censoredAtZero,
      survival: 1,
      se: 0,
      ciLower95: 1,
      ciUpper95: 1
    }
  ];

  for (const t of uniqueEventTimes) {
    const nRisk = sorted.filter((r) => r.time >= t).length;
    const nEvents = sorted.filter((r) => r.time === t && r.event === 1).length;
    const nCensored = sorted.filter((r) => r.time === t && r.event === 0).length;
    if (nRisk === 0) break;

    survival *= 1 - nEvents / nRisk;
    if (nRisk > nEvents) {
      greenwoodSum += nEvents / (nRisk * (nRisk - nEvents));
    }
    const se = survival * Math.sqrt(greenwoodSum);

    let ciLower95 = Math.max(0, survival - KM_Z95 * se);
    let ciUpper95 = Math.min(1, survival + KM_Z95 * se);
    if (survival > 0 && survival < 1 && greenwoodSum > 0) {
      const sigmaLL = Math.sqrt(greenwoodSum) / Math.abs(Math.log(survival));
      ciLower95 = Math.pow(survival, Math.exp(KM_Z95 * sigmaLL));
      ciUpper95 = Math.pow(survival, Math.exp(-KM_Z95 * sigmaLL));
    }

    if (medianSurvival === null && survival <= 0.5) {
      medianSurvival = t;
    }

    curve.push({
      time: t,
      nRisk,
      nEvents,
      nCensored,
      survival,
      se,
      ciLower95,
      ciUpper95
    });
  }

  return {
    nTotal,
    totalEvents,
    totalCensored,
    medianSurvival,
    censoredTimes,
    curve
  };
}

/**
 * Solve linear system A * x = b using Gaussian elimination with partial pivoting.
 * Returns null if matrix A is singular.
 */
function solveLinearSystem(a: number[][], b: number[]): number[] | null {
  const m = b.length;
  const mat = a.map((row, i) => [...row, b[i]]);

  for (let col = 0; col < m; col++) {
    let pivotRow = col;
    let maxAbs = Math.abs(mat[col][col]);
    for (let r = col + 1; r < m; r++) {
      const val = Math.abs(mat[r][col]);
      if (val > maxAbs) {
        maxAbs = val;
        pivotRow = r;
      }
    }
    if (maxAbs <= 1e-12) {
      return null;
    }
    if (pivotRow !== col) {
      const tmp = mat[col];
      mat[col] = mat[pivotRow];
      mat[pivotRow] = tmp;
    }
    const pivot = mat[col][col];
    for (let r = col + 1; r < m; r++) {
      const factor = mat[r][col] / pivot;
      for (let c = col; c <= m; c++) {
        mat[r][c] -= factor * mat[col][c];
      }
    }
  }

  const x = new Array<number>(m).fill(0);
  for (let r = m - 1; r >= 0; r--) {
    let sum = mat[r][m];
    for (let c = r + 1; c < m; c++) {
      sum -= mat[r][c] * x[c];
    }
    x[r] = sum / mat[r][r];
  }
  return x;
}

/**
 * Compute Mantel-Haenszel log-rank test across 2 or more strata.
 */
function computeLogRankTest(
  grouped: Map<string, SurvivalRecord[]>,
  strataKeys: string[]
): LogRankTestResult {
  const k = strataKeys.length;
  const observed = new Array<number>(k).fill(0);
  const expected = new Array<number>(k).fill(0);
  const cov: number[][] = Array.from({ length: k }, () => new Array<number>(k).fill(0));

  const allRecords: SurvivalRecord[] = [];
  for (const key of strataKeys) {
    const list = grouped.get(key) ?? [];
    for (const r of list) allRecords.push(r);
  }

  const eventTimes = Array.from(
    new Set(allRecords.filter((r) => r.event === 1).map((r) => r.time))
  ).sort((a, b) => a - b);

  for (const t of eventTimes) {
    const nAtRisk = new Array<number>(k).fill(0);
    const dEvents = new Array<number>(k).fill(0);
    let nTotal = 0;
    let dTotal = 0;

    for (let i = 0; i < k; i++) {
      const list = grouped.get(strataKeys[i]) ?? [];
      for (const r of list) {
        if (r.time >= t) {
          nAtRisk[i]++;
          if (r.time === t && r.event === 1) {
            dEvents[i]++;
          }
        }
      }
      nTotal += nAtRisk[i];
      dTotal += dEvents[i];
    }

    if (nTotal === 0 || dTotal === 0) continue;

    for (let i = 0; i < k; i++) {
      observed[i] += dEvents[i];
      expected[i] += (nAtRisk[i] * dTotal) / nTotal;
    }

    if (nTotal > 1) {
      const factor = (dTotal * (nTotal - dTotal)) / (nTotal * nTotal * (nTotal - 1));
      for (let i = 0; i < k; i++) {
        cov[i][i] += nAtRisk[i] * (nTotal - nAtRisk[i]) * factor;
        for (let j = i + 1; j < k; j++) {
          const off = -nAtRisk[i] * nAtRisk[j] * factor;
          cov[i][j] += off;
          cov[j][i] += off;
        }
      }
    }
  }

  const df = k - 1;
  let chiSquare = 0;

  if (k === 2) {
    const diff = observed[0] - expected[0];
    const variance = cov[0][0];
    chiSquare = variance > 1e-12 ? (diff * diff) / variance : 0;
  } else {
    const diffSub = new Array<number>(df);
    const covSub: number[][] = Array.from({ length: df }, () => new Array<number>(df).fill(0));
    for (let i = 0; i < df; i++) {
      diffSub[i] = observed[i] - expected[i];
      for (let j = 0; j < df; j++) {
        covSub[i][j] = cov[i][j];
      }
    }
    const solved = solveLinearSystem(covSub, diffSub);
    if (solved) {
      for (let i = 0; i < df; i++) {
        chiSquare += diffSub[i] * solved[i];
      }
      chiSquare = Math.max(0, chiSquare);
    }
  }

  const pValue = chiSquarePValue(chiSquare, df);
  return {
    chiSquare,
    df,
    pValue,
    strata: strataKeys.map((stratum, i) => ({
      stratum,
      n: (grouped.get(stratum) ?? []).length,
      observed: observed[i],
      expected: expected[i]
    }))
  };
}

/**
 * Compute stratified Kaplan-Meier curves, a synchronized At-Risk table, and
 * (when 2+ strata are present) the exact Mantel-Haenszel log-rank test.
 */
export function computeStratifiedKaplanMeier(
  records: SurvivalRecord[],
  riskTicks?: number[]
): StratifiedKaplanMeierResult {
  const valid = filterValidRecords(records);
  if (valid.length === 0) {
    return {
      strata: {},
      riskTicks: riskTicks ? [...riskTicks] : [],
      atRiskTable: [],
      logRank: null
    };
  }

  const grouped = new Map<string, SurvivalRecord[]>();
  for (const r of valid) {
    const key = r.stratum ?? "All";
    const bucket = grouped.get(key);
    if (bucket) bucket.push(r);
    else grouped.set(key, [r]);
  }

  const strataKeys = Array.from(grouped.keys()).sort();
  const strata: Record<string, KaplanMeierResult> = {};
  for (const key of strataKeys) {
    strata[key] = computeKaplanMeier(grouped.get(key) ?? []);
  }

  let ticks: number[];
  if (riskTicks && riskTicks.length > 0) {
    ticks = riskTicks.filter((t) => Number.isFinite(t)).sort((a, b) => a - b);
  } else {
    const maxTime = valid.reduce((m, r) => Math.max(m, r.time), 0);
    if (maxTime <= 0) {
      ticks = [0];
    } else {
      const steps = 5;
      ticks = Array.from({ length: steps + 1 }, (_, i) => (i / steps) * maxTime);
    }
  }

  const atRiskTable: AtRiskRow[] = strataKeys.map((key) => {
    const list = grouped.get(key) ?? [];
    return {
      stratum: key,
      counts: ticks.map((tick) => list.filter((r) => r.time >= tick).length)
    };
  });

  const logRank = strataKeys.length >= 2 ? computeLogRankTest(grouped, strataKeys) : null;

  return {
    strata,
    riskTicks: ticks,
    atRiskTable,
    logRank
  };
}
