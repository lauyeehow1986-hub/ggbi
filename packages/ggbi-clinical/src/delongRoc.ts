/**
 * @ggbi/clinical — Sun & Xu (2014) O(N log N) Fast DeLong ROC AUC,
 * correlated two-model comparison, Youden J threshold, ROC & PR curves.
 * Zero-dependency, CSP-safe, pure TypeScript (ES2022).
 */

import { computeMidRanks, normalCdf } from "./distributions.js";

export interface DeLongYoudenPoint {
  threshold: number;
  youdenJ: number;
  sensitivity: number;
  specificity: number;
}

export interface DeLongSingleResult {
  mPos: number;
  nNeg: number;
  auc: number;
  se: number;
  variance: number;
  ciLower95: number;
  ciUpper95: number;
  youdenOptimal: DeLongYoudenPoint;
}

export interface DeLongComparison {
  aucDiff: number;
  covarianceAB: number;
  seDiff: number;
  zStatistic: number;
  twoSidedPValue: number;
}

export interface DeLongRocResult {
  modelA: DeLongSingleResult;
  modelB?: DeLongSingleResult;
  comparison?: DeLongComparison;
}

export interface RocCurvePoint {
  fpr: number;
  tpr: number;
  threshold: number;
}

export interface PrCurvePoint {
  recall: number;
  precision: number;
  threshold: number;
}

const Z_95 = 1.959963984540054;

interface InternalDeLongResult extends DeLongSingleResult {
  v10: number[];
  v01: number[];
  aucRaw: number;
  varianceRaw: number;
}

/**
 * Compute optimal Youden J threshold via O(N log N) descending sweep
 * grouped by tied threshold values (exact match to brute-force scan).
 */
function findOptimalYouden(
  labels: Array<0 | 1>,
  scores: number[],
  m: number,
  n: number
): DeLongYoudenPoint {
  const total = labels.length;
  const order = new Int32Array(total);
  for (let i = 0; i < total; i++) order[i] = i;
  order.sort((a, b) => scores[b] - scores[a]);

  let tp = 0;
  let fp = 0;
  let bestYouden = -Infinity;
  let bestThreshold = scores[order[0]] ?? 0;
  let bestSens = 0;
  let bestSpec = 0;

  let i = 0;
  while (i < total) {
    const thr = scores[order[i]];
    let j = i;
    while (j < total && scores[order[j]] === thr) {
      if (labels[order[j]] === 1) tp++;
      else fp++;
      j++;
    }
    const sens = tp / m;
    const spec = (n - fp) / n;
    const youden = sens + spec - 1;
    if (youden > bestYouden) {
      bestYouden = youden;
      bestThreshold = thr;
      bestSens = sens;
      bestSpec = spec;
    }
    i = j;
  }

  return {
    threshold: Number(bestThreshold.toFixed(6)),
    youdenJ: Number(bestYouden.toFixed(6)),
    sensitivity: Number(bestSens.toFixed(6)),
    specificity: Number(bestSpec.toFixed(6))
  };
}

function fastDeLongSingle(labels: Array<0 | 1>, scores: number[]): InternalDeLongResult {
  const pos: number[] = [];
  const neg: number[] = [];
  for (let i = 0; i < labels.length; i++) {
    if (labels[i] === 1) pos.push(scores[i]);
    else neg.push(scores[i]);
  }
  const m = pos.length;
  const n = neg.length;
  if (m < 2 || n < 2) {
    throw new Error("DeLong ROC requires at least 2 positive and 2 negative observations.");
  }

  const combined = new Array<number>(m + n);
  for (let i = 0; i < m; i++) combined[i] = pos[i];
  for (let j = 0; j < n; j++) combined[m + j] = neg[j];

  const tz = computeMidRanks(combined).ranks;
  const tx = computeMidRanks(pos).ranks;
  const ty = computeMidRanks(neg).ranks;

  const v10 = new Array<number>(m);
  const v01 = new Array<number>(n);
  let aucRaw = 0;
  for (let i = 0; i < m; i++) {
    const val = (tz[i] - tx[i]) / n;
    v10[i] = val;
    aucRaw += val;
  }
  aucRaw /= m;
  for (let j = 0; j < n; j++) {
    v01[j] = 1 - (tz[m + j] - ty[j]) / m;
  }

  let s10 = 0;
  for (let i = 0; i < m; i++) {
    const d = v10[i] - aucRaw;
    s10 += d * d;
  }
  s10 /= m - 1;

  let s01 = 0;
  for (let j = 0; j < n; j++) {
    const d = v01[j] - aucRaw;
    s01 += d * d;
  }
  s01 /= n - 1;

  const varianceRaw = s10 / m + s01 / n;
  const seRaw = Math.sqrt(Math.max(varianceRaw, 0));
  const youdenOptimal = findOptimalYouden(labels, scores, m, n);

  return {
    mPos: m,
    nNeg: n,
    auc: Number(aucRaw.toFixed(6)),
    se: Number(seRaw.toFixed(6)),
    variance: Number(varianceRaw.toFixed(8)),
    ciLower95: Number(Math.max(0, aucRaw - Z_95 * seRaw).toFixed(6)),
    ciUpper95: Number(Math.min(1, aucRaw + Z_95 * seRaw).toFixed(6)),
    youdenOptimal,
    v10,
    v01,
    aucRaw,
    varianceRaw
  };
}

function toPublicDeLongSingle(res: InternalDeLongResult): DeLongSingleResult {
  return {
    mPos: res.mPos,
    nNeg: res.nNeg,
    auc: res.auc,
    se: res.se,
    variance: res.variance,
    ciLower95: res.ciLower95,
    ciUpper95: res.ciUpper95,
    youdenOptimal: res.youdenOptimal
  };
}

/**
 * Sun & Xu (2014) O(N log N) Fast DeLong ROC AUC, 95% CI, Youden optimal threshold,
 * and optional correlated two-model DeLong z-test comparison.
 */
export function computeFastDeLongRoc(
  labels: Array<0 | 1>,
  scoresA: number[],
  scoresB?: number[]
): DeLongRocResult {
  const resA = fastDeLongSingle(labels, scoresA);
  if (!scoresB || scoresB.length !== labels.length) {
    return { modelA: toPublicDeLongSingle(resA) };
  }

  const resB = fastDeLongSingle(labels, scoresB);
  const m = resA.mPos;
  const n = resA.nNeg;

  let cov10 = 0;
  for (let i = 0; i < m; i++) {
    cov10 += (resA.v10[i] - resA.aucRaw) * (resB.v10[i] - resB.aucRaw);
  }
  cov10 /= m - 1;

  let cov01 = 0;
  for (let j = 0; j < n; j++) {
    cov01 += (resA.v01[j] - resA.aucRaw) * (resB.v01[j] - resB.aucRaw);
  }
  cov01 /= n - 1;

  const covAB = cov10 / m + cov01 / n;
  const varDiff = Math.max(resA.varianceRaw + resB.varianceRaw - 2 * covAB, 1e-15);
  const seDiff = Math.sqrt(varDiff);
  const aucDiff = resA.aucRaw - resB.aucRaw;
  const zStat = aucDiff / seDiff;
  const pValue = 2 * (1 - normalCdf(Math.abs(zStat)));

  return {
    modelA: toPublicDeLongSingle(resA),
    modelB: toPublicDeLongSingle(resB),
    comparison: {
      aucDiff: Number(aucDiff.toFixed(8)),
      covarianceAB: Number(covAB.toFixed(8)),
      seDiff: Number(seDiff.toFixed(6)),
      zStatistic: Number(zStat.toFixed(6)),
      twoSidedPValue: Number(pValue.toFixed(8))
    }
  };
}

/**
 * O(N log N) descending threshold sweep ROC curve starting at (0,0) and ending at (1,1).
 */
export function computeRocCurve(
  labels: Array<0 | 1>,
  scores: number[]
): { points: RocCurvePoint[]; auc: number } {
  const total = Math.min(labels.length, scores.length);
  if (total === 0) {
    return { points: [], auc: 0 };
  }

  let mPos = 0;
  let nNeg = 0;
  for (let i = 0; i < total; i++) {
    if (labels[i] === 1) mPos++;
    else nNeg++;
  }
  if (mPos === 0 || nNeg === 0) {
    return {
      points: [
        { fpr: 0, tpr: 0, threshold: Number.POSITIVE_INFINITY },
        { fpr: 1, tpr: 1, threshold: Number.NEGATIVE_INFINITY }
      ],
      auc: 0.5
    };
  }

  const order = new Int32Array(total);
  for (let i = 0; i < total; i++) order[i] = i;
  order.sort((a, b) => scores[b] - scores[a]);

  const points: RocCurvePoint[] = [{ fpr: 0, tpr: 0, threshold: Number.POSITIVE_INFINITY }];
  let tp = 0;
  let fp = 0;
  let auc = 0;
  let prevFpr = 0;
  let prevTpr = 0;

  let i = 0;
  while (i < total) {
    const thr = scores[order[i]];
    let j = i;
    while (j < total && scores[order[j]] === thr) {
      if (labels[order[j]] === 1) tp++;
      else fp++;
      j++;
    }
    const fpr = fp / nNeg;
    const tpr = tp / mPos;
    auc += (fpr - prevFpr) * (tpr + prevTpr) * 0.5;
    prevFpr = fpr;
    prevTpr = tpr;
    points.push({ fpr, tpr, threshold: thr });
    i = j;
  }

  return {
    points,
    auc: Number(Math.max(0, Math.min(1, auc)).toFixed(6))
  };
}

/**
 * O(N log N) descending threshold sweep Precision-Recall curve with trapezoidal PR-AUC.
 */
export function computePrCurve(
  labels: Array<0 | 1>,
  scores: number[]
): { points: PrCurvePoint[]; prAuc: number; baseline: number } {
  const total = Math.min(labels.length, scores.length);
  if (total === 0) {
    return { points: [], prAuc: 0, baseline: 0 };
  }

  let mPos = 0;
  for (let i = 0; i < total; i++) {
    if (labels[i] === 1) mPos++;
  }
  const baseline = mPos / total;
  if (mPos === 0) {
    return { points: [], prAuc: 0, baseline: 0 };
  }

  const order = new Int32Array(total);
  for (let i = 0; i < total; i++) order[i] = i;
  order.sort((a, b) => scores[b] - scores[a]);

  const points: PrCurvePoint[] = [{ recall: 0, precision: 1, threshold: Number.POSITIVE_INFINITY }];
  let tp = 0;
  let fp = 0;
  let prAuc = 0;
  let prevRecall = 0;
  let prevPrecision = 1;

  let i = 0;
  while (i < total) {
    const thr = scores[order[i]];
    let j = i;
    while (j < total && scores[order[j]] === thr) {
      if (labels[order[j]] === 1) tp++;
      else fp++;
      j++;
    }
    const recall = tp / mPos;
    const denom = tp + fp;
    const precision = denom > 0 ? tp / denom : 1;
    prAuc += (recall - prevRecall) * (precision + prevPrecision) * 0.5;
    prevRecall = recall;
    prevPrecision = precision;
    points.push({ recall, precision, threshold: thr });
    i = j;
  }

  return {
    points,
    prAuc: Number(Math.max(0, Math.min(1, prAuc)).toFixed(6)),
    baseline: Number(baseline.toFixed(6))
  };
}
