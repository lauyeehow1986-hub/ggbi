/**
 * Pure TypeScript, zero-dependency, CSP-safe Bullet Chart KPI & Vintage Delinquency Cohort engines.
 * Zero network, zero DOM globals, zero Node globals, zero Math.random(), zero eval/new Function.
 */

export interface BulletInputRow {
  category: string;
  actual: number;
  target?: number | null;
  poor?: number | null;
  satisfactory?: number | null;
  good?: number | null;
}

export type BulletStatus = "poor" | "satisfactory" | "good";

export interface BulletMetricItem {
  index: number;
  category: string;
  actual: number;
  target: number;
  poor: number;
  satisfactory: number;
  good: number;
  /** Signed variance: actual - target. */
  variance: number;
  /** Actual as a percentage of target (e.g. 95 = 95%), or null when target is 0. */
  pctOfTarget: number | null;
  status: BulletStatus;
  /** Suggested upper axis bound covering actual, target, and qualitative bands. */
  scaleMax: number;
  targetDerived: boolean;
  bandsDerived: boolean;
}

export interface BulletMetricsResult {
  items: BulletMetricItem[];
  maxValue: number;
  counts: {
    poor: number;
    satisfactory: number;
    good: number;
  };
  warnings: string[];
}

export interface VintageInputRow {
  vintage: string;
  age: number;
  value: number;
  balance?: number | null;
}

export interface VintageCurvePoint {
  age: number;
  /** Observed (or balance-weighted average for duplicate cells) value at this age. */
  value: number;
  /** Running cumulative sum across observed ages for this vintage. */
  cumulative: number;
  balance: number | null;
}

export interface VintageCohortCurve {
  vintage: string;
  points: VintageCurvePoint[];
  latestValue: number;
  latestCumulative: number;
  peakValue: number;
  maxAge: number;
}

export interface VintageAveragePoint {
  age: number;
  /** Arithmetic mean of observed values across active vintages at this age. */
  value: number;
  /** Arithmetic mean of cumulative curve values across active vintages at this age. */
  cumulative: number;
  activeVintages: number;
}

export interface VintageDelinquencyResult {
  vintages: string[];
  ages: number[];
  /** Cohort x seasoning age matrix indexed `[vintageIdx][ageIdx]`; null where unseasoned/missing. */
  matrix: Array<Array<number | null>>;
  /** Running cumulative sum matrix indexed `[vintageIdx][ageIdx]`; null where unseasoned/missing. */
  cumulativeMatrix: Array<Array<number | null>>;
  /** Per-vintage cohort curve series ordered by ascending seasoning age. */
  curves: VintageCohortCurve[];
  /** Average curve across active vintages at each seasoning age. */
  averageCurve: VintageAveragePoint[];
  peakVintage: string | null;
  peakAge: number | null;
  peakValue: number;
  maxAge: number;
  warnings: string[];
}

function isFiniteNum(v: unknown): v is number {
  return typeof v === "number" && Number.isFinite(v);
}

/**
 * Compute bullet chart metrics, default qualitative bands (0.6 / 0.85 / 1.2 * target when omitted),
 * variance vs target, % of target, and performance status ("poor" | "satisfactory" | "good").
 */
export function computeBulletMetrics(rows: ReadonlyArray<BulletInputRow>): BulletMetricsResult {
  const warnings: string[] = [];
  const items: BulletMetricItem[] = [];
  const counts = { poor: 0, satisfactory: 0, good: 0 };

  if (!rows || rows.length === 0) {
    warnings.push("No bullet metric rows provided.");
    return { items, maxValue: 0, counts, warnings };
  }

  let dropped = 0;
  let derivedTargets = 0;
  let maxValue = 0;

  for (let i = 0; i < rows.length; i++) {
    const r = rows[i];
    if (!r || !isFiniteNum(r.actual)) {
      dropped++;
      continue;
    }

    const actual = r.actual;
    const targetDerived = !isFiniteNum(r.target);
    const target = targetDerived ? actual : r.target!;
    if (targetDerived) {
      derivedTargets++;
    }

    const hasPoor = isFiniteNum(r.poor);
    const hasSat = isFiniteNum(r.satisfactory);
    const hasGood = isFiniteNum(r.good);
    const bandsDerived = !hasPoor || !hasSat || !hasGood;

    const poor = hasPoor ? r.poor! : 0.6 * target;
    const satisfactory = hasSat ? r.satisfactory! : 0.85 * target;
    const good = hasGood ? r.good! : 1.2 * target;

    const variance = actual - target;
    const pctOfTarget =
      Math.abs(target) > 1e-15 ? (actual / target) * 100 : Math.abs(actual) <= 1e-15 ? 100 : null;

    let status: BulletStatus;
    if (actual <= poor) {
      status = "poor";
    } else if (actual <= satisfactory) {
      status = "satisfactory";
    } else {
      status = "good";
    }
    counts[status]++;

    const scaleMax = Math.max(0, actual, target, poor, satisfactory, good);
    if (scaleMax > maxValue) {
      maxValue = scaleMax;
    }

    items.push({
      index: items.length,
      category: r.category !== undefined && r.category !== null ? String(r.category) : String(i),
      actual,
      target,
      poor,
      satisfactory,
      good,
      variance,
      pctOfTarget,
      status,
      scaleMax,
      targetDerived,
      bandsDerived
    });
  }

  if (dropped > 0) {
    warnings.push(`Ignored ${dropped} row(s) with missing or non-finite actual value.`);
  }
  if (derivedTargets > 0) {
    warnings.push(`Derived target from actual value for ${derivedTargets} row(s) missing target.`);
  }

  return { items, maxValue, counts, warnings };
}

interface CellAccumulator {
  weightedSum: number;
  weightTotal: number;
  rawSum: number;
  count: number;
  balanceSum: number;
  hasBalance: boolean;
}

/**
 * Compute cohort x seasoning age matrix (months on book), cumulative delinquency/loss curves
 * per vintage, average curve across active vintages, peak vintage/value, and maxAge.
 */
export function computeVintageDelinquency(
  rows: ReadonlyArray<VintageInputRow>
): VintageDelinquencyResult {
  const warnings: string[] = [];

  if (!rows || rows.length === 0) {
    warnings.push("No vintage delinquency rows provided.");
    return {
      vintages: [],
      ages: [],
      matrix: [],
      cumulativeMatrix: [],
      curves: [],
      averageCurve: [],
      peakVintage: null,
      peakAge: null,
      peakValue: 0,
      maxAge: 0,
      warnings
    };
  }

  const vintageSet = new Set<string>();
  const ageSet = new Set<number>();
  const cellMap = new Map<string, Map<number, CellAccumulator>>();
  let dropped = 0;

  for (let i = 0; i < rows.length; i++) {
    const r = rows[i];
    if (!r || r.vintage === undefined || r.vintage === null || !isFiniteNum(r.age) || !isFiniteNum(r.value)) {
      dropped++;
      continue;
    }

    const vintage = String(r.vintage);
    const age = r.age;
    const value = r.value;
    const balance = isFiniteNum(r.balance) && r.balance > 0 ? r.balance : null;

    vintageSet.add(vintage);
    ageSet.add(age);

    let ageMap = cellMap.get(vintage);
    if (!ageMap) {
      ageMap = new Map<number, CellAccumulator>();
      cellMap.set(vintage, ageMap);
    }

    let acc = ageMap.get(age);
    if (!acc) {
      acc = {
        weightedSum: 0,
        weightTotal: 0,
        rawSum: 0,
        count: 0,
        balanceSum: 0,
        hasBalance: false
      };
      ageMap.set(age, acc);
    }

    acc.rawSum += value;
    acc.count += 1;
    if (balance !== null) {
      acc.weightedSum += value * balance;
      acc.weightTotal += balance;
      acc.balanceSum += balance;
      acc.hasBalance = true;
    }
  }

  if (dropped > 0) {
    warnings.push(`Ignored ${dropped} invalid vintage row(s).`);
  }

  const vintages = Array.from(vintageSet).sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
  const ages = Array.from(ageSet).sort((a, b) => a - b);

  if (vintages.length === 0 || ages.length === 0) {
    warnings.push("No valid vintage cohorts found.");
    return {
      vintages: [],
      ages: [],
      matrix: [],
      cumulativeMatrix: [],
      curves: [],
      averageCurve: [],
      peakVintage: null,
      peakAge: null,
      peakValue: 0,
      maxAge: 0,
      warnings
    };
  }

  const matrix: Array<Array<number | null>> = [];
  const cumulativeMatrix: Array<Array<number | null>> = [];
  const curves: VintageCohortCurve[] = [];

  let peakVintage: string | null = null;
  let peakAge: number | null = null;
  let peakValue = -Infinity;

  for (let vi = 0; vi < vintages.length; vi++) {
    const vintage = vintages[vi];
    const ageMap = cellMap.get(vintage)!;
    const rowVals: Array<number | null> = [];
    const cumRowVals: Array<number | null> = [];
    const points: VintageCurvePoint[] = [];

    let runningCum = 0;
    let cohortPeak = -Infinity;
    let cohortMaxAge = ages[0];

    for (let ai = 0; ai < ages.length; ai++) {
      const age = ages[ai];
      const acc = ageMap.get(age);
      if (!acc) {
        rowVals.push(null);
        cumRowVals.push(null);
        continue;
      }

      const cellValue =
        acc.hasBalance && acc.weightTotal > 0 ? acc.weightedSum / acc.weightTotal : acc.rawSum / acc.count;
      const cellBalance = acc.hasBalance ? acc.balanceSum : null;

      runningCum += cellValue;
      rowVals.push(cellValue);
      cumRowVals.push(runningCum);

      points.push({
        age,
        value: cellValue,
        cumulative: runningCum,
        balance: cellBalance
      });

      if (cellValue > cohortPeak) {
        cohortPeak = cellValue;
      }
      cohortMaxAge = age;

      if (cellValue > peakValue) {
        peakValue = cellValue;
        peakVintage = vintage;
        peakAge = age;
      }
    }

    matrix.push(rowVals);
    cumulativeMatrix.push(cumRowVals);

    const lastPt = points[points.length - 1];
    curves.push({
      vintage,
      points,
      latestValue: lastPt ? lastPt.value : 0,
      latestCumulative: lastPt ? lastPt.cumulative : 0,
      peakValue: Number.isFinite(cohortPeak) ? cohortPeak : 0,
      maxAge: cohortMaxAge
    });
  }

  // Average curve across active vintages at each seasoning age
  const averageCurve: VintageAveragePoint[] = [];
  for (let ai = 0; ai < ages.length; ai++) {
    let valSum = 0;
    let cumSum = 0;
    let activeVintages = 0;
    for (let vi = 0; vi < vintages.length; vi++) {
      const v = matrix[vi][ai];
      const c = cumulativeMatrix[vi][ai];
      if (v !== null && c !== null) {
        valSum += v;
        cumSum += c;
        activeVintages++;
      }
    }
    if (activeVintages > 0) {
      averageCurve.push({
        age: ages[ai],
        value: valSum / activeVintages,
        cumulative: cumSum / activeVintages,
        activeVintages
      });
    }
  }

  return {
    vintages,
    ages,
    matrix,
    cumulativeMatrix,
    curves,
    averageCurve,
    peakVintage,
    peakAge,
    peakValue: Number.isFinite(peakValue) ? peakValue : 0,
    maxAge: ages[ages.length - 1],
    warnings
  };
}
