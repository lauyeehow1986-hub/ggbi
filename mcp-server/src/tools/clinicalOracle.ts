/**
 * Track 1 — Clinical & Biostatistics Pure-TypeScript Oracle
 * - Sun & Xu (2014) O(N log N) Fast DeLong ROC AUC, 95% CI & correlated comparison
 * - Optimal Youden J threshold
 * - Welch's unequal-variance t-test (Welch-Satterthwaite df)
 * - Mann-Whitney U / Wilcoxon rank-sum (tie-corrected normal approximation)
 * - Kruskal-Wallis H (tie-corrected + epsilon-squared)
 * - Benjamini-Hochberg FDR & Holm-Bonferroni p.adjust
 */

function erf(x: number): number {
  const sign = x < 0 ? -1 : 1;
  const ax = Math.abs(x);
  const t = 1 / (1 + 0.3275911 * ax);
  const y =
    1 -
    (((((1.061405429 * t - 1.453152027) * t + 1.421413741) * t - 0.284496736) * t +
      0.254829592) *
      t) *
      Math.exp(-ax * ax);
  return sign * y;
}

export function normalCdf(z: number): number {
  return 0.5 * (1 + erf(z / Math.SQRT2));
}

function logGamma(z: number): number {
  const coeffs = [
    76.18009172947146, -86.50532032941677, 24.01409824083091,
    -1.231739572450155, 0.001208650973866179, -0.000005395239384953
  ];
  let x = z;
  let y = z;
  let tmp = x + 5.5;
  tmp -= (x + 0.5) * Math.log(tmp);
  let ser = 1.000000000190015;
  for (let j = 0; j < coeffs.length; j++) {
    ser += coeffs[j] / ++y;
  }
  return -tmp + Math.log((2.5066282746310005 * ser) / x);
}

function betacf(a: number, b: number, x: number): number {
  const maxIter = 200;
  const eps = 3e-12;
  const fpMin = 1e-30;
  const qab = a + b;
  const qap = a + 1;
  const qam = a - 1;
  let c = 1;
  let d = 1 - (qab * x) / qap;
  if (Math.abs(d) < fpMin) d = fpMin;
  d = 1 / d;
  let h = d;
  for (let m = 1; m <= maxIter; m++) {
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
    if (Math.abs(del - 1) < eps) break;
  }
  return h;
}

function regularizedIncompleteBeta(x: number, a: number, b: number): number {
  if (x <= 0) return 0;
  if (x >= 1) return 1;
  const bt = Math.exp(logGamma(a + b) - logGamma(a) - logGamma(b) + a * Math.log(x) + b * Math.log(1 - x));
  if (x < (a + 1) / (a + b + 2)) {
    return (bt * betacf(a, b, x)) / a;
  }
  return 1 - (bt * betacf(b, a, 1 - x)) / b;
}

function regularizedGammaQ(a: number, x: number): number {
  if (x <= 0) return 1;
  if (x < a + 1) {
    let ap = a;
    let sum = 1 / a;
    let del = sum;
    for (let n = 1; n <= 200; n++) {
      ap += 1;
      del *= x / ap;
      sum += del;
      if (Math.abs(del) < Math.abs(sum) * 1e-12) break;
    }
    const p = sum * Math.exp(-x + a * Math.log(x) - logGamma(a));
    return Math.max(0, 1 - p);
  }
  let b = x + 1 - a;
  let c = 1 / 1e-30;
  let d = 1 / b;
  let h = d;
  for (let i = 1; i <= 200; i++) {
    const an = -i * (i - a);
    b += 2;
    d = an * d + b;
    if (Math.abs(d) < 1e-30) d = 1e-30;
    c = b + an / c;
    if (Math.abs(c) < 1e-30) c = 1e-30;
    d = 1 / d;
    const del = d * c;
    h *= del;
    if (Math.abs(del - 1) < 1e-12) break;
  }
  return Math.max(0, Math.min(1, Math.exp(-x + a * Math.log(x) - logGamma(a)) * h));
}

export function studentTTwoSidedP(tAbs: number, df: number): number {
  if (!Number.isFinite(tAbs) || df <= 0) return 1;
  const x = df / (df + tAbs * tAbs);
  return regularizedIncompleteBeta(x, df / 2, 0.5);
}

export function chiSquareUpperP(stat: number, df: number): number {
  if (stat <= 0 || df <= 0) return 1;
  return regularizedGammaQ(df / 2, stat / 2);
}

/** O(N log N) mid-ranks (1-indexed) and tie-group counts */
export function computeMidRanks(values: number[]): { ranks: number[]; tieSizes: number[] } {
  const n = values.length;
  const idx = Array.from({ length: n }, (_, i) => i).sort((a, b) => values[a] - values[b]);
  const ranks = new Array<number>(n);
  const tieSizes: number[] = [];
  let i = 0;
  while (i < n) {
    let j = i + 1;
    while (j < n && values[idx[j]] === values[idx[i]]) j++;
    const count = j - i;
    if (count > 1) tieSizes.push(count);
    const avgRank = (i + 1 + j) / 2;
    for (let k = i; k < j; k++) ranks[idx[k]] = avgRank;
    i = j;
  }
  return { ranks, tieSizes };
}

function fastDeLongSingle(labels: Array<0 | 1>, scores: number[]) {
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

  const combined = pos.concat(neg);
  const tz = computeMidRanks(combined).ranks;
  const tx = computeMidRanks(pos).ranks;
  const ty = computeMidRanks(neg).ranks;

  const v10 = new Array<number>(m);
  const v01 = new Array<number>(n);
  let auc = 0;
  for (let i = 0; i < m; i++) {
    v10[i] = (tz[i] - tx[i]) / n;
    auc += v10[i];
  }
  auc /= m;
  for (let j = 0; j < n; j++) {
    v01[j] = 1 - (tz[m + j] - ty[j]) / m;
  }

  let s10 = 0;
  for (let i = 0; i < m; i++) s10 += (v10[i] - auc) ** 2;
  s10 /= m - 1;
  let s01 = 0;
  for (let j = 0; j < n; j++) s01 += (v01[j] - auc) ** 2;
  s01 /= n - 1;

  const variance = s10 / m + s01 / n;
  const se = Math.sqrt(Math.max(variance, 0));
  const z95 = 1.959963984540054;

  // Optimal Youden J threshold
  const uniqueThresholds = Array.from(new Set(scores)).sort((a, b) => b - a);
  let bestYouden = -Infinity;
  let bestThreshold = uniqueThresholds[0] ?? 0;
  let bestSens = 0;
  let bestSpec = 0;
  for (const thr of uniqueThresholds) {
    let tp = 0;
    let tn = 0;
    for (let i = 0; i < m; i++) if (pos[i] >= thr) tp++;
    for (let j = 0; j < n; j++) if (neg[j] < thr) tn++;
    const sens = tp / m;
    const spec = tn / n;
    const youden = sens + spec - 1;
    if (youden > bestYouden) {
      bestYouden = youden;
      bestThreshold = thr;
      bestSens = sens;
      bestSpec = spec;
    }
  }

  return {
    mPos: m,
    nNeg: n,
    auc: Number(auc.toFixed(6)),
    se: Number(se.toFixed(6)),
    variance: Number(variance.toFixed(8)),
    ciLower95: Number(Math.max(0, auc - z95 * se).toFixed(6)),
    ciUpper95: Number(Math.min(1, auc + z95 * se).toFixed(6)),
    youdenOptimal: {
      threshold: Number(bestThreshold.toFixed(6)),
      youdenJ: Number(bestYouden.toFixed(6)),
      sensitivity: Number(bestSens.toFixed(6)),
      specificity: Number(bestSpec.toFixed(6))
    },
    v10,
    v01
  };
}

export function computeFastDeLongRoc(
  labels: Array<0 | 1>,
  scoresA: number[],
  scoresB?: number[]
) {
  const resA = fastDeLongSingle(labels, scoresA);
  if (!scoresB || scoresB.length !== labels.length) {
    const { v10: _v10, v01: _v01, ...pubA } = resA;
    return { modelA: pubA };
  }
  const resB = fastDeLongSingle(labels, scoresB);
  const m = resA.mPos;
  const n = resA.nNeg;
  let cov10 = 0;
  for (let i = 0; i < m; i++) cov10 += (resA.v10[i] - resA.auc) * (resB.v10[i] - resB.auc);
  cov10 /= m - 1;
  let cov01 = 0;
  for (let j = 0; j < n; j++) cov01 += (resA.v01[j] - resA.auc) * (resB.v01[j] - resB.auc);
  cov01 /= n - 1;
  const covAB = cov10 / m + cov01 / n;
  const varDiff = Math.max(resA.variance + resB.variance - 2 * covAB, 1e-15);
  const zStat = (resA.auc - resB.auc) / Math.sqrt(varDiff);
  const pValue = 2 * (1 - normalCdf(Math.abs(zStat)));

  const { v10: _a1, v01: _a2, ...pubA } = resA;
  const { v10: _b1, v01: _b2, ...pubB } = resB;
  return {
    modelA: pubA,
    modelB: pubB,
    comparison: {
      aucDiff: Number((resA.auc - resB.auc).toFixed(6)),
      covarianceAB: Number(covAB.toFixed(8)),
      seDiff: Number(Math.sqrt(varDiff).toFixed(6)),
      zStatistic: Number(zStat.toFixed(6)),
      twoSidedPValue: Number(pValue.toFixed(8))
    }
  };
}

export function computeWelchTTest(groupA: number[], groupB: number[]) {
  const n1 = groupA.length;
  const n2 = groupB.length;
  const mean1 = groupA.reduce((a, b) => a + b, 0) / n1;
  const mean2 = groupB.reduce((a, b) => a + b, 0) / n2;
  const v1 = groupA.reduce((acc, x) => acc + (x - mean1) ** 2, 0) / (n1 - 1);
  const v2 = groupB.reduce((acc, x) => acc + (x - mean2) ** 2, 0) / (n2 - 1);
  const se1Sq = v1 / n1;
  const se2Sq = v2 / n2;
  const seDiff = Math.sqrt(se1Sq + se2Sq);
  const tStat = (mean1 - mean2) / Math.max(seDiff, 1e-15);
  const df =
    (se1Sq + se2Sq) ** 2 /
    ((se1Sq ** 2) / (n1 - 1) + (se2Sq ** 2) / (n2 - 1));
  const pValue = studentTTwoSidedP(Math.abs(tStat), df);
  return {
    method: "Welch two-sample t-test",
    mean1: Number(mean1.toFixed(6)),
    mean2: Number(mean2.toFixed(6)),
    tStatistic: Number(tStat.toFixed(6)),
    df: Number(df.toFixed(6)),
    pValue: Number(pValue.toFixed(8))
  };
}

export function computeMannWhitneyU(groupA: number[], groupB: number[], continuityCorrection = true) {
  const n1 = groupA.length;
  const n2 = groupB.length;
  const N = n1 + n2;
  const { ranks, tieSizes } = computeMidRanks(groupA.concat(groupB));
  let r1 = 0;
  for (let i = 0; i < n1; i++) r1 += ranks[i];
  const u1 = r1 - (n1 * (n1 + 1)) / 2;
  const u2 = n1 * n2 - u1;
  const muU = (n1 * n2) / 2;
  const tieTerm = tieSizes.reduce((acc, t) => acc + (t ** 3 - t), 0);
  const sigmaU = Math.sqrt(
    ((n1 * n2) / 12) * (N + 1 - tieTerm / Math.max(N * (N - 1), 1))
  );
  const diff = Math.abs(u1 - muU);
  const z = Math.max(0, diff - (continuityCorrection ? 0.5 : 0)) / Math.max(sigmaU, 1e-15);
  const pValue = 2 * (1 - normalCdf(z));
  return {
    method: "Mann-Whitney U / Wilcoxon rank-sum (tie-adjusted normal approx)",
    u1: Number(u1.toFixed(4)),
    u2: Number(u2.toFixed(4)),
    zStatistic: Number(z.toFixed(6)),
    pValue: Number(pValue.toFixed(8))
  };
}

export function computeKruskalWallis(groups: number[][]) {
  const g = groups.length;
  const flat: number[] = [];
  for (const grp of groups) flat.push(...grp);
  const N = flat.length;
  const { ranks, tieSizes } = computeMidRanks(flat);

  let offset = 0;
  let sumRiSqOverNi = 0;
  for (const grp of groups) {
    let rSum = 0;
    for (let i = 0; i < grp.length; i++) rSum += ranks[offset + i];
    offset += grp.length;
    sumRiSqOverNi += (rSum * rSum) / grp.length;
  }

  const hRaw = (12 / (N * (N + 1))) * sumRiSqOverNi - 3 * (N + 1);
  const tieTerm = tieSizes.reduce((acc, t) => acc + (t ** 3 - t), 0);
  const cFactor = 1 - tieTerm / Math.max(N ** 3 - N, 1);
  const hCorr = hRaw / Math.max(cFactor, 1e-12);
  const df = g - 1;
  const pValue = chiSquareUpperP(hCorr, df);
  const epsilonSq = Math.max(0, (hCorr - g + 1) / Math.max(N - g, 1));

  return {
    method: "Kruskal-Wallis rank sum test",
    hStatistic: Number(hCorr.toFixed(6)),
    tieCorrectionFactor: Number(cFactor.toFixed(6)),
    df,
    pValue: Number(pValue.toFixed(8)),
    epsilonSquared: Number(epsilonSq.toFixed(6))
  };
}

export function adjustPValues(pValues: number[], method: "BH" | "holm" | "bonferroni" = "BH") {
  const m = pValues.length;
  if (m === 0) return [];
  if (method === "bonferroni") {
    return pValues.map((p) => Number(Math.min(1, p * m).toFixed(8)));
  }
  const order = Array.from({ length: m }, (_, i) => i).sort((a, b) => pValues[a] - pValues[b]);
  const out = new Array<number>(m);
  if (method === "BH") {
    let runningMin = 1;
    for (let k = m - 1; k >= 0; k--) {
      const idx = order[k];
      const rank = k + 1;
      const cand = Math.min(1, (pValues[idx] * m) / rank);
      runningMin = Math.min(runningMin, cand);
      out[idx] = Number(runningMin.toFixed(8));
    }
  } else {
    let runningMax = 0;
    for (let k = 0; k < m; k++) {
      const idx = order[k];
      const cand = Math.min(1, pValues[idx] * (m - k));
      runningMax = Math.max(runningMax, cand);
      out[idx] = Number(runningMax.toFixed(8));
    }
  }
  return out;
}
