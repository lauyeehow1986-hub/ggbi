export type DriftStatus = "stable" | "warn" | "alert";

export interface DriftPsiOptions {
  /** Number of quantile bins derived from reference distribution (default: 10). */
  bins?: number;
  /** PSI threshold for "warn" status (default: 0.1). */
  warnThreshold?: number;
  /** PSI threshold for "alert" status (default: 0.25). */
  alertThreshold?: number;
  /** Smoothing epsilon added to bin proportions before log ratio (default: 1e-6). */
  eps?: number;
}

export interface DriftPsiBin {
  binIndex: number;
  lower: number;
  upper: number;
  refCount: number;
  curCount: number;
  refPct: number;
  curPct: number;
  refPctSmoothed: number;
  curPctSmoothed: number;
  psiContribution: number;
}

export interface DriftPsiResult {
  refCount: number;
  curCount: number;
  bins: DriftPsiBin[];
  psi: number;
  status: DriftStatus;
  ksStat: number;
  ksApproxP: number;
}

export interface FeatureDriftRow {
  feature: string;
  split: "ref" | "cur" | "baseline" | "current";
  value: number;
}

export interface FeatureDriftSummaryItem {
  feature: string;
  refCount: number;
  curCount: number;
  psi: number;
  status: DriftStatus;
  ksStat: number;
  ksApproxP: number;
  bins: DriftPsiBin[];
}

function quantile(sorted: number[], q: number): number {
  const n = sorted.length;
  if (n === 0) return 0;
  if (n === 1) return sorted[0];
  const pos = Math.max(0, Math.min(1, q)) * (n - 1);
  const lo = Math.floor(pos);
  const hi = Math.ceil(pos);
  const frac = pos - lo;
  return sorted[lo] * (1 - frac) + sorted[hi] * frac;
}

/**
 * Asymptotic Kolmogorov distribution survival function Q_KS(lambda),
 * with Stephens (1970) finite-sample adjustment.
 */
function kolmogorovSurvival(d: number, n1: number, n2: number): number {
  if (n1 <= 0 || n2 <= 0 || d <= 0) return 1;
  const nEff = (n1 * n2) / (n1 + n2);
  const sqrtN = Math.sqrt(nEff);
  const lambda = (sqrtN + 0.12 + 0.11 / sqrtN) * d;
  if (lambda <= 0) return 1;

  let sum = 0;
  for (let j = 1; j <= 100; j += 1) {
    const term = Math.exp(-2 * j * j * lambda * lambda);
    sum += (j % 2 === 1 ? 1 : -1) * term;
    if (term < 1e-12) break;
  }
  const p = 2 * sum;
  if (!Number.isFinite(p)) return 0;
  return Math.max(0, Math.min(1, p));
}

function twoSampleKs(refSorted: number[], curSorted: number[]): {
  ksStat: number;
  ksApproxP: number;
} {
  const n1 = refSorted.length;
  const n2 = curSorted.length;
  if (n1 === 0 || n2 === 0) {
    return { ksStat: 0, ksApproxP: 1 };
  }

  let i = 0;
  let j = 0;
  let maxDiff = 0;
  while (i < n1 || j < n2) {
    const nextRef = i < n1 ? refSorted[i] : Infinity;
    const nextCur = j < n2 ? curSorted[j] : Infinity;
    const x = nextRef < nextCur ? nextRef : nextCur;
    while (i < n1 && refSorted[i] === x) i += 1;
    while (j < n2 && curSorted[j] === x) j += 1;
    const diff = Math.abs(i / n1 - j / n2);
    if (diff > maxDiff) maxDiff = diff;
  }

  return {
    ksStat: maxDiff,
    ksApproxP: kolmogorovSurvival(maxDiff, n1, n2)
  };
}

/**
 * Compute Population Stability Index (PSI) using quantile bins fitted on `reference`,
 * smoothed bin proportions (`eps = 1e-6`), drift status, and two-sample KS test.
 */
export function computeDriftPsi(
  reference: number[],
  current: number[],
  opts?: DriftPsiOptions
): DriftPsiResult {
  const requestedBins = Math.max(1, Math.min(100, Math.round(opts?.bins ?? 10)));
  const warnThreshold = opts?.warnThreshold ?? 0.1;
  const alertThreshold = opts?.alertThreshold ?? 0.25;
  const eps = opts?.eps ?? 1e-6;

  const refSorted = reference.filter(Number.isFinite).sort((a, b) => a - b);
  const curSorted = current.filter(Number.isFinite).sort((a, b) => a - b);
  const refN = refSorted.length;
  const curN = curSorted.length;

  if (refN === 0 || curN === 0) {
    return {
      refCount: refN,
      curCount: curN,
      bins: [],
      psi: 0,
      status: "stable",
      ksStat: 0,
      ksApproxP: 1
    };
  }

  const refMin = refSorted[0];
  const refMax = refSorted[refN - 1];

  let refCounts: number[];
  let curCounts: number[];
  let bounds: Array<{ lower: number; upper: number }>;

  if (refMin === refMax) {
    // Constant reference: partition into < refMin, === refMin, > refMin so any shift registers.
    bounds = [
      { lower: -Infinity, upper: refMin },
      { lower: refMin, upper: refMin },
      { lower: refMin, upper: Infinity }
    ];
    refCounts = [0, refN, 0];
    curCounts = [0, 0, 0];
    for (let i = 0; i < curN; i += 1) {
      const v = curSorted[i];
      if (v < refMin) curCounts[0] += 1;
      else if (v > refMin) curCounts[2] += 1;
      else curCounts[1] += 1;
    }
  } else {
    const rawEdges: number[] = [];
    for (let b = 0; b <= requestedBins; b += 1) {
      rawEdges.push(quantile(refSorted, b / requestedBins));
    }
    const edges: number[] = [rawEdges[0]];
    for (let b = 1; b < rawEdges.length; b += 1) {
      if (rawEdges[b] > edges[edges.length - 1]) {
        edges.push(rawEdges[b]);
      }
    }
    const k = Math.max(1, edges.length - 1);
    refCounts = new Array<number>(k).fill(0);
    curCounts = new Array<number>(k).fill(0);
    bounds = [];
    for (let b = 0; b < k; b += 1) {
      bounds.push({ lower: edges[b], upper: edges[b + 1] });
    }

    const binForValue = (v: number): number => {
      if (k === 1) return 0;
      for (let b = 0; b < k - 1; b += 1) {
        if (v < edges[b + 1]) return b;
      }
      return k - 1;
    };

    for (let i = 0; i < refN; i += 1) {
      refCounts[binForValue(refSorted[i])] += 1;
    }
    for (let i = 0; i < curN; i += 1) {
      curCounts[binForValue(curSorted[i])] += 1;
    }
  }

  const k = bounds.length;
  const normDenom = 1 + k * eps;
  const bins: DriftPsiBin[] = [];
  let psi = 0;

  for (let b = 0; b < k; b += 1) {
    const refPct = refCounts[b] / refN;
    const curPct = curCounts[b] / curN;
    const refPctSmoothed = (refPct + eps) / normDenom;
    const curPctSmoothed = (curPct + eps) / normDenom;
    const psiContribution =
      (curPctSmoothed - refPctSmoothed) * Math.log(curPctSmoothed / refPctSmoothed);
    psi += psiContribution;
    bins.push({
      binIndex: b,
      lower: bounds[b].lower,
      upper: bounds[b].upper,
      refCount: refCounts[b],
      curCount: curCounts[b],
      refPct,
      curPct,
      refPctSmoothed,
      curPctSmoothed,
      psiContribution: psiContribution === 0 ? 0 : psiContribution
    });
  }

  const finalPsi = psi <= 0 ? 0 : psi;
  const status: DriftStatus =
    finalPsi >= alertThreshold
      ? "alert"
      : finalPsi >= warnThreshold
        ? "warn"
        : "stable";

  const { ksStat, ksApproxP } = twoSampleKs(refSorted, curSorted);

  return {
    refCount: refN,
    curCount: curN,
    bins,
    psi: finalPsi,
    status,
    ksStat,
    ksApproxP
  };
}

/**
 * Group labeled feature observations into reference ("ref" | "baseline") and current
 * ("cur" | "current") splits, compute PSI & KS per feature, and sort descending by PSI.
 */
export function computeFeatureDriftSummary(
  rows: FeatureDriftRow[],
  opts?: DriftPsiOptions
): FeatureDriftSummaryItem[] {
  const buckets = new Map<string, { ref: number[]; cur: number[] }>();

  for (let i = 0; i < rows.length; i += 1) {
    const r = rows[i];
    if (!Number.isFinite(r.value)) continue;
    let bucket = buckets.get(r.feature);
    if (!bucket) {
      bucket = { ref: [], cur: [] };
      buckets.set(r.feature, bucket);
    }
    const split = r.split.trim().toLowerCase();
    if (split === "ref" || split === "baseline") {
      bucket.ref.push(r.value);
    } else if (split === "cur" || split === "current") {
      bucket.cur.push(r.value);
    }
  }

  const summary: FeatureDriftSummaryItem[] = [];
  for (const [feature, { ref, cur }] of buckets.entries()) {
    const res = computeDriftPsi(ref, cur, opts);
    summary.push({
      feature,
      refCount: res.refCount,
      curCount: res.curCount,
      psi: res.psi,
      status: res.status,
      ksStat: res.ksStat,
      ksApproxP: res.ksApproxP,
      bins: res.bins
    });
  }

  summary.sort((a, b) => {
    if (b.psi !== a.psi) return b.psi - a.psi;
    return a.feature < b.feature ? -1 : a.feature > b.feature ? 1 : 0;
  });

  return summary;
}
