export interface ConfusionInputRow {
  actual: string | number;
  predicted: string | number;
  score?: number | null;
}

export interface ConfusionLiftGainOptions {
  /** Explicit positive class label for binary Gain / Lift / KS deciles. */
  positiveClass?: string | number;
  /** Number of equal-depth bins for Gain / Lift / KS (default: 10). */
  numDeciles?: number;
}

export interface ConfusionPerClassMetric {
  label: string;
  tp: number;
  fp: number;
  fn: number;
  precision: number;
  recall: number;
  f1: number;
  support: number;
}

export interface GainLiftDecile {
  decile: number;
  count: number;
  positives: number;
  negatives: number;
  minScore: number;
  maxScore: number;
  cumulativePctTotal: number;
  cumulativePctPositives: number;
  cumulativePctNegatives: number;
  gainPct: number;
  lift: number;
  ksDiff: number;
}

export interface ConfusionLiftGainResult {
  labels: string[];
  matrix: number[][];
  rowNormalized: number[][];
  total: number;
  correct: number;
  accuracy: number;
  macroF1: number;
  cohenKappa: number;
  perClass: ConfusionPerClassMetric[];
  positiveClass: string | null;
  hasScoreMetrics: boolean;
  deciles: GainLiftDecile[];
  maxKs: number;
  maxKsDecile: number | null;
  aucApprox: number;
}

function isNumericLabel(value: string): boolean {
  if (value.trim() === "") return false;
  return Number.isFinite(Number(value));
}

function sortLabels(labels: string[]): string[] {
  const unique = Array.from(new Set(labels));
  const allNumeric = unique.length > 0 && unique.every(isNumericLabel);
  if (allNumeric) {
    return unique.sort((a, b) => Number(a) - Number(b));
  }
  return unique.sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
}

function inferPositiveClass(
  labels: string[],
  explicit?: string | number
): string | null {
  if (explicit !== undefined && explicit !== null) {
    return String(explicit);
  }
  if (labels.length === 0) return null;
  if (labels.length > 2) return null;

  const preferred = ["1", "true", "yes", "positive", "pos"];
  for (const label of labels) {
    if (preferred.includes(label.trim().toLowerCase())) {
      return label;
    }
  }
  if (labels.length === 2) {
    return labels[1];
  }
  return labels[0];
}

/**
 * Exact ROC AUC via the Wilcoxon-Mann-Whitney rank-sum statistic with mid-ranks for ties.
 * Guarantees AUC = 0.5 on constant scores regardless of row order.
 */
function computeMannWhitneyAuc(
  sortedAsc: ReadonlyArray<{ score: number; isPos: boolean }>
): number {
  const n = sortedAsc.length;
  let posCount = 0;
  for (let i = 0; i < n; i += 1) {
    if (sortedAsc[i].isPos) posCount += 1;
  }
  const negCount = n - posCount;
  if (posCount === 0 || negCount === 0) return 0;

  let posRankSum = 0;
  let i = 0;
  while (i < n) {
    let j = i + 1;
    while (j < n && sortedAsc[j].score === sortedAsc[i].score) {
      j += 1;
    }
    const avgRank = (i + 1 + j) / 2;
    let groupPos = 0;
    for (let k = i; k < j; k += 1) {
      if (sortedAsc[k].isPos) groupPos += 1;
    }
    posRankSum += groupPos * avgRank;
    i = j;
  }

  return (posRankSum - (posCount * (posCount + 1)) / 2) / (posCount * negCount);
}

/**
 * Compute a multiclass confusion matrix (counts, row-normalized proportions, accuracy,
 * per-class precision/recall/F1, macro-F1, Cohen's kappa) and, when numeric scores are
 * provided for a binary target, cumulative Gain, Lift, KS deciles, and exact tie-aware AUC.
 */
export function computeConfusionLiftGain(
  rows: ConfusionInputRow[],
  opts?: ConfusionLiftGainOptions
): ConfusionLiftGainResult {
  const total = rows.length;
  if (total === 0) {
    return {
      labels: [],
      matrix: [],
      rowNormalized: [],
      total: 0,
      correct: 0,
      accuracy: 0,
      macroF1: 0,
      cohenKappa: 0,
      perClass: [],
      positiveClass: null,
      hasScoreMetrics: false,
      deciles: [],
      maxKs: 0,
      maxKsDecile: null,
      aucApprox: 0
    };
  }

  const rawLabels: string[] = [];
  for (let i = 0; i < total; i += 1) {
    rawLabels.push(String(rows[i].actual), String(rows[i].predicted));
  }
  const labels = sortLabels(rawLabels);
  const k = labels.length;
  const labelIndex = new Map<string, number>();
  for (let i = 0; i < k; i += 1) {
    labelIndex.set(labels[i], i);
  }

  const matrix: number[][] = Array.from({ length: k }, () =>
    Array.from({ length: k }, () => 0)
  );
  const rowSums = new Array<number>(k).fill(0);
  const colSums = new Array<number>(k).fill(0);

  let correct = 0;
  for (let i = 0; i < total; i += 1) {
    const r = labelIndex.get(String(rows[i].actual))!;
    const c = labelIndex.get(String(rows[i].predicted))!;
    matrix[r][c] += 1;
    rowSums[r] += 1;
    colSums[c] += 1;
    if (r === c) correct += 1;
  }

  const rowNormalized: number[][] = matrix.map((row, r) => {
    const sum = rowSums[r];
    if (sum === 0) return row.map(() => 0);
    return row.map((count) => count / sum);
  });

  const perClass: ConfusionPerClassMetric[] = [];
  let f1Sum = 0;
  for (let i = 0; i < k; i += 1) {
    const tp = matrix[i][i];
    const fp = colSums[i] - tp;
    const fn = rowSums[i] - tp;
    const support = rowSums[i];
    const precision = tp + fp > 0 ? tp / (tp + fp) : 0;
    const recall = tp + fn > 0 ? tp / (tp + fn) : 0;
    const f1 =
      precision + recall > 0 ? (2 * precision * recall) / (precision + recall) : 0;
    f1Sum += f1;
    perClass.push({
      label: labels[i],
      tp,
      fp,
      fn,
      precision,
      recall,
      f1,
      support
    });
  }

  const accuracy = correct / total;
  const macroF1 = k > 0 ? f1Sum / k : 0;

  let expectedAgree = 0;
  const denom = total * total;
  for (let i = 0; i < k; i += 1) {
    expectedAgree += (rowSums[i] * colSums[i]) / denom;
  }
  const cohenKappa =
    1 - expectedAgree > 0
      ? (accuracy - expectedAgree) / (1 - expectedAgree)
      : accuracy === 1
        ? 1
        : 0;

  // Binary Gain / Lift / KS deciles when numeric scores are supplied.
  const actualLabels = sortLabels(rows.map((r) => String(r.actual)));
  const positiveClass = inferPositiveClass(actualLabels, opts?.positiveClass);

  const scored: Array<{ score: number; isPos: boolean; idx: number }> = [];
  if (positiveClass !== null) {
    for (let i = 0; i < total; i += 1) {
      const s = rows[i].score;
      if (s !== null && s !== undefined && Number.isFinite(s)) {
        scored.push({
          score: s,
          isPos: String(rows[i].actual) === positiveClass,
          idx: i
        });
      }
    }
  }

  if (scored.length === 0 || positiveClass === null) {
    return {
      labels,
      matrix,
      rowNormalized,
      total,
      correct,
      accuracy,
      macroF1,
      cohenKappa,
      perClass,
      positiveClass: null,
      hasScoreMetrics: false,
      deciles: [],
      maxKs: 0,
      maxKsDecile: null,
      aucApprox: 0
    };
  }

  // Sort ascending for tie-aware Mann-Whitney AUC, then reverse to descending for deciles.
  const sortedAsc = [...scored].sort((a, b) =>
    a.score !== b.score ? a.score - b.score : a.idx - b.idx
  );
  const aucApprox = computeMannWhitneyAuc(sortedAsc);

  const sortedDesc = [...scored].sort((a, b) =>
    a.score !== b.score ? b.score - a.score : a.idx - b.idx
  );
  const n = sortedDesc.length;
  let totalPos = 0;
  for (let i = 0; i < n; i += 1) {
    if (sortedDesc[i].isPos) totalPos += 1;
  }
  const totalNeg = n - totalPos;

  const requestedBins = Math.max(1, Math.min(100, Math.round(opts?.numDeciles ?? 10)));
  const numBins = Math.min(requestedBins, n);

  const deciles: GainLiftDecile[] = [];
  let cumCount = 0;
  let cumPos = 0;
  let cumNeg = 0;
  let maxKs = -1;
  let maxKsDecile: number | null = null;

  for (let d = 0; d < numBins; d += 1) {
    const start = Math.floor((d * n) / numBins);
    const end = Math.floor(((d + 1) * n) / numBins);
    const count = end - start;
    if (count <= 0) continue;

    let pos = 0;
    let minScore = Infinity;
    let maxScore = -Infinity;
    for (let i = start; i < end; i += 1) {
      const item = sortedDesc[i];
      if (item.isPos) pos += 1;
      if (item.score < minScore) minScore = item.score;
      if (item.score > maxScore) maxScore = item.score;
    }
    const neg = count - pos;
    cumCount += count;
    cumPos += pos;
    cumNeg += neg;

    const cumulativePctTotal = (cumCount / n) * 100;
    const cumulativePctPositives = totalPos > 0 ? (cumPos / totalPos) * 100 : 0;
    const cumulativePctNegatives = totalNeg > 0 ? (cumNeg / totalNeg) * 100 : 0;
    const gainPct = cumulativePctPositives;
    const lift =
      cumulativePctTotal > 0 ? cumulativePctPositives / cumulativePctTotal : 0;
    const ksDiff = cumulativePctPositives - cumulativePctNegatives;

    const decileNum = d + 1;
    if (Math.abs(ksDiff) > maxKs) {
      maxKs = Math.abs(ksDiff);
      maxKsDecile = decileNum;
    }

    deciles.push({
      decile: decileNum,
      count,
      positives: pos,
      negatives: neg,
      minScore,
      maxScore,
      cumulativePctTotal,
      cumulativePctPositives,
      cumulativePctNegatives,
      gainPct,
      lift,
      ksDiff
    });
  }

  return {
    labels,
    matrix,
    rowNormalized,
    total,
    correct,
    accuracy,
    macroF1,
    cohenKappa,
    perClass,
    positiveClass,
    hasScoreMetrics: true,
    deciles,
    maxKs: maxKs >= 0 ? maxKs : 0,
    maxKsDecile,
    aucApprox
  };
}
