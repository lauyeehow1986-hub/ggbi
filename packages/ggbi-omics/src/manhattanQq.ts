/**
 * Manhattan and Q-Q plot computations for GWAS summary statistics.
 * Zero-dependency, pure TypeScript, CSP-safe, deterministic.
 */

export interface ChromosomeInfo {
  /** Canonical chromosome label (e.g., "1".."22", "X", "Y", "MT"). */
  label: string;
  /** Canonical sort rank (1..22 for autosomes, 23 for X, 24 for Y, 25 for MT, 26 for other). */
  rank: number;
}

export interface ManhattanVariantInput {
  chr: string | number;
  pos: number;
  pValue: number;
  label?: string;
}

export interface ManhattanOptions {
  /** Genome-wide significance p-value threshold (default 5e-8). */
  genomeWideP?: number;
  /** Suggestive significance p-value threshold (default 1e-5). */
  suggestiveP?: number;
  /** Spacing gap between adjacent chromosomes on cumulative x-axis (auto-scaled when omitted). */
  chrGap?: number;
  /** Maximum number of Q-Q points returned after deterministic downsampling (default 2000). */
  maxQqPoints?: number;
}

export type ManhattanHitClass = "genome_wide" | "suggestive" | "ns";

export interface ManhattanPoint {
  chr: string;
  chrRank: number;
  pos: number;
  cumulativePos: number;
  pValue: number;
  clampedPValue: number;
  negLog10P: number;
  hitClass: ManhattanHitClass;
  label?: string;
  bandIndex: number;
}

export interface ManhattanChromosomeBand {
  chr: string;
  rank: number;
  start: number;
  end: number;
  midpoint: number;
  bandIndex: number;
  count: number;
}

export interface QqPoint {
  expectedP: number;
  observedP: number;
  expectedNegLog10: number;
  observedNegLog10: number;
  hitClass: ManhattanHitClass;
  label?: string;
}

export interface ManhattanQqResult {
  points: ManhattanPoint[];
  chromosomes: ManhattanChromosomeBand[];
  qq: QqPoint[];
  /** Genomic inflation factor lambda_GC = median(chi^2_1) / 0.454936423119572 (NaN if empty). */
  lambdaGC: number;
  genomeWideP: number;
  suggestiveP: number;
  genomeWideThresholdNegLog10: number;
  suggestiveThresholdNegLog10: number;
  chrGap: number;
  totalLength: number;
  totalVariants: number;
  genomeWideCount: number;
  suggestiveCount: number;
}

/** Median of chi-squared distribution with 1 degree of freedom: (Phi^-1(0.75))^2. */
export const CHI_SQ_1_MEDIAN = 0.454936423119572;

/** Lower clamp for p-values to prevent Infinity/-Infinity in -log10(p) and probit. */
export const MIN_P_VALUE = 1e-300;

/**
 * Peter J. Acklam's rational approximation of the standard normal quantile function (probit).
 * Relative error < 1.15e-9 across (0, 1).
 */
export function probit(p: number): number {
  if (!Number.isFinite(p)) return Number.NaN;
  const clamped = Math.min(Math.max(p, 1e-308), 1 - 1e-16);

  // Coefficients in rational approximations.
  const a1 = -3.969683028665376e1;
  const a2 = 2.209460984245205e2;
  const a3 = -2.759285104469687e2;
  const a4 = 1.38357751867269e2;
  const a5 = -3.066479806614716e1;
  const a6 = 2.506628277459239;

  const b1 = -5.447609879822406e1;
  const b2 = 1.615858368580409e2;
  const b3 = -1.556989798598866e2;
  const b4 = 6.680131188771972e1;
  const b5 = -1.328068155288572e1;

  const c1 = -7.784894002430293e-3;
  const c2 = -3.223964580411365e-1;
  const c3 = -2.400758277161838;
  const c4 = -2.549732539343734;
  const c5 = 4.374664141464968;
  const c6 = 2.938163982698783;

  const d1 = 7.784695709041462e-3;
  const d2 = 3.224671290700398e-1;
  const d3 = 2.445134137142996;
  const d4 = 3.754408661907416;

  const pLow = 0.02425;
  const pHigh = 1 - pLow;

  if (clamped < pLow) {
    const q = Math.sqrt(-2 * Math.log(clamped));
    return (
      (((((c1 * q + c2) * q + c3) * q + c4) * q + c5) * q + c6) /
      ((((d1 * q + d2) * q + d3) * q + d4) * q + 1)
    );
  }

  if (clamped <= pHigh) {
    const q = clamped - 0.5;
    const r = q * q;
    return (
      ((((((a1 * r + a2) * r + a3) * r + a4) * r + a5) * r + a6) * q) /
      (((((b1 * r + b2) * r + b3) * r + b4) * r + b5) * r + 1)
    );
  }

  const q = Math.sqrt(-2 * Math.log(1 - clamped));
  return -(
    (((((c1 * q + c2) * q + c3) * q + c4) * q + c5) * q + c6) /
    ((((d1 * q + d2) * q + d3) * q + d4) * q + 1)
  );
}

/**
 * Normalize a chromosome identifier to a canonical label and sort rank (1..25 for standard chromosomes).
 */
export function normalizeChromosome(chr: string | number): ChromosomeInfo {
  const raw = String(chr ?? "").trim();
  const stripped = raw.replace(/^chr/i, "").trim();
  const upper = stripped.toUpperCase();

  if (upper === "X") {
    return { label: "X", rank: 23 };
  }
  if (upper === "Y") {
    return { label: "Y", rank: 24 };
  }
  if (upper === "MT" || upper === "M") {
    return { label: "MT", rank: 25 };
  }
  if (/^\d+$/.test(upper)) {
    const n = Number.parseInt(upper, 10);
    if (n >= 1 && n <= 22) {
      return { label: String(n), rank: n };
    }
  }

  return { label: upper.length > 0 ? upper : "UNKNOWN", rank: 26 };
}

function classifyPValue(p: number, genomeWideP: number, suggestiveP: number): ManhattanHitClass {
  if (p <= genomeWideP) return "genome_wide";
  if (p <= suggestiveP) return "suggestive";
  return "ns";
}

function medianSorted(sortedValues: number[]): number {
  const n = sortedValues.length;
  if (n === 0) return Number.NaN;
  const mid = Math.floor(n / 2);
  if (n % 2 === 1) {
    return sortedValues[mid];
  }
  return (sortedValues[mid - 1] + sortedValues[mid]) / 2;
}

/**
 * Compute Manhattan plot coordinates, alternating chromosome bands, Q-Q plot points,
 * and exact genomic inflation factor lambda_GC.
 */
export function computeManhattanAndQq(
  variants: ManhattanVariantInput[],
  opts: ManhattanOptions = {}
): ManhattanQqResult {
  const genomeWideP = opts.genomeWideP ?? 5e-8;
  const suggestiveP = opts.suggestiveP ?? 1e-5;
  const maxQqPoints = Math.max(2, Math.floor(opts.maxQqPoints ?? 2000));

  const genomeWideThresholdNegLog10 = -Math.log10(Math.max(genomeWideP, MIN_P_VALUE));
  const suggestiveThresholdNegLog10 = -Math.log10(Math.max(suggestiveP, MIN_P_VALUE));

  interface NormalizedEntry {
    chr: string;
    chrRank: number;
    pos: number;
    pValue: number;
    clampedPValue: number;
    negLog10P: number;
    hitClass: ManhattanHitClass;
    label?: string;
    originalIndex: number;
  }

  const valid: NormalizedEntry[] = [];
  for (let i = 0; i < variants.length; i++) {
    const v = variants[i];
    if (!Number.isFinite(v.pos) || !Number.isFinite(v.pValue)) continue;
    const norm = normalizeChromosome(v.chr);
    const clampedPValue = Math.min(Math.max(v.pValue, MIN_P_VALUE), 1);
    const negLog10P = -Math.log10(clampedPValue);
    const hitClass = classifyPValue(clampedPValue, genomeWideP, suggestiveP);
    valid.push({
      chr: norm.label,
      chrRank: norm.rank,
      pos: Math.max(0, v.pos),
      pValue: v.pValue,
      clampedPValue,
      negLog10P,
      hitClass,
      label: v.label,
      originalIndex: i
    });
  }

  if (valid.length === 0) {
    return {
      points: [],
      chromosomes: [],
      qq: [],
      lambdaGC: Number.NaN,
      genomeWideP,
      suggestiveP,
      genomeWideThresholdNegLog10,
      suggestiveThresholdNegLog10,
      chrGap: opts.chrGap ?? 0,
      totalLength: 0,
      totalVariants: 0,
      genomeWideCount: 0,
      suggestiveCount: 0
    };
  }

  // Group by normalized chromosome.
  const chrMap = new Map<string, { rank: number; entries: NormalizedEntry[] }>();
  for (const entry of valid) {
    const existing = chrMap.get(entry.chr);
    if (existing) {
      existing.entries.push(entry);
    } else {
      chrMap.set(entry.chr, { rank: entry.chrRank, entries: [entry] });
    }
  }

  const orderedChrs = Array.from(chrMap.entries()).sort((a, b) => {
    if (a[1].rank !== b[1].rank) return a[1].rank - b[1].rank;
    return a[0].localeCompare(b[0]);
  });

  // Determine spacing gap between chromosomes.
  let sumChrMax = 0;
  for (const [, group] of orderedChrs) {
    let maxPos = 0;
    for (const e of group.entries) {
      if (e.pos > maxPos) maxPos = e.pos;
    }
    sumChrMax += maxPos;
  }
  const chrGap =
    opts.chrGap !== undefined && Number.isFinite(opts.chrGap) && opts.chrGap >= 0
      ? opts.chrGap
      : orderedChrs.length > 1
        ? Math.max(1, Math.round(sumChrMax * 0.02))
        : 0;

  const points: ManhattanPoint[] = [];
  const chromosomes: ManhattanChromosomeBand[] = [];
  let cursor = 0;
  let genomeWideCount = 0;
  let suggestiveCount = 0;

  for (let bIdx = 0; bIdx < orderedChrs.length; bIdx++) {
    const [chrLabel, group] = orderedChrs[bIdx];
    const bandIndex = bIdx % 2;

    group.entries.sort((a, b) => {
      if (a.pos !== b.pos) return a.pos - b.pos;
      return a.originalIndex - b.originalIndex;
    });

    const chrStart = cursor;
    let maxPos = 0;

    for (const e of group.entries) {
      if (e.pos > maxPos) maxPos = e.pos;
      if (e.hitClass === "genome_wide") genomeWideCount++;
      else if (e.hitClass === "suggestive") suggestiveCount++;

      points.push({
        chr: e.chr,
        chrRank: e.chrRank,
        pos: e.pos,
        cumulativePos: cursor + e.pos,
        pValue: e.pValue,
        clampedPValue: e.clampedPValue,
        negLog10P: e.negLog10P,
        hitClass: e.hitClass,
        label: e.label,
        bandIndex
      });
    }

    const chrEnd = cursor + maxPos;
    chromosomes.push({
      chr: chrLabel,
      rank: group.rank,
      start: chrStart,
      end: chrEnd,
      midpoint: (chrStart + chrEnd) / 2,
      bandIndex,
      count: group.entries.length
    });

    cursor = chrEnd + (bIdx < orderedChrs.length - 1 ? chrGap : 0);
  }

  // Compute Q-Q values & exact genomic inflation factor over ALL valid variants.
  const sortedByP = [...valid].sort((a, b) => {
    if (a.clampedPValue !== b.clampedPValue) return a.clampedPValue - b.clampedPValue;
    return a.originalIndex - b.originalIndex;
  });

  const n = sortedByP.length;
  const chiSqValues: number[] = new Array(n);
  for (let i = 0; i < n; i++) {
    // Use symmetry -probit(p/2) instead of probit(1 - p/2) to avoid float64 cancellation near 1.
    const z = -probit(sortedByP[i].clampedPValue / 2);
    chiSqValues[i] = z * z;
  }
  chiSqValues.sort((a, b) => a - b);
  const lambdaGC = medianSorted(chiSqValues) / CHI_SQ_1_MEDIAN;

  // Determine which indices to include in the Q-Q output (deterministic capping).
  let selectedIndices: number[];
  if (n <= maxQqPoints) {
    selectedIndices = new Array(n);
    for (let i = 0; i < n; i++) selectedIndices[i] = i;
  } else {
    const keepHead = Math.min(50, Math.floor(maxQqPoints * 0.25));
    const remainingBudget = maxQqPoints - keepHead;
    const indexSet = new Set<number>();

    // Always retain the most extreme observed p-values.
    for (let i = 0; i < keepHead; i++) {
      indexSet.add(i);
    }

    // Evenly sample the rest of the distribution deterministically.
    const tailStart = keepHead;
    const tailSpan = n - 1 - tailStart;
    if (remainingBudget === 1) {
      indexSet.add(n - 1);
    } else if (remainingBudget > 1) {
      for (let j = 0; j < remainingBudget; j++) {
        const idx = tailStart + Math.round((j * tailSpan) / (remainingBudget - 1));
        indexSet.add(Math.min(n - 1, Math.max(tailStart, idx)));
      }
    }

    selectedIndices = Array.from(indexSet).sort((a, b) => a - b);
  }

  const qq: QqPoint[] = new Array(selectedIndices.length);
  for (let j = 0; j < selectedIndices.length; j++) {
    const idx = selectedIndices[j];
    const entry = sortedByP[idx];
    const expectedP = (idx + 0.5) / n;
    qq[j] = {
      expectedP,
      observedP: entry.clampedPValue,
      expectedNegLog10: -Math.log10(expectedP),
      observedNegLog10: entry.negLog10P,
      hitClass: entry.hitClass,
      label: entry.label
    };
  }

  return {
    points,
    chromosomes,
    qq,
    lambdaGC,
    genomeWideP,
    suggestiveP,
    genomeWideThresholdNegLog10,
    suggestiveThresholdNegLog10,
    chrGap,
    totalLength: cursor,
    totalVariants: n,
    genomeWideCount,
    suggestiveCount
  };
}
