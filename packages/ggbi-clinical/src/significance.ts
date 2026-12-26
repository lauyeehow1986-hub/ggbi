/**
 * @ggbi/clinical — Automated significance brackets (ggsignif / ggpubr),
 * Welch's unequal-variance t-test, tie-corrected Mann-Whitney U,
 * Kruskal-Wallis H (+ epsilon-squared), and p-value adjustments (BH, Holm, Bonferroni).
 * Zero-dependency, CSP-safe, pure TypeScript (ES2022).
 */

import {
  chiSquareUpperP,
  computeMidRanks,
  normalCdf,
  studentTTwoSidedP
} from "./distributions.js";

export type PAdjustMethod = "BH" | "holm" | "bonferroni" | "none";
export type ComparisonTestMethod = "wilcoxon" | "welch_t" | "kruskal";

export interface WelchTResult {
  method: string;
  mean1: number;
  mean2: number;
  tStatistic: number;
  df: number;
  pValue: number;
}

export interface MannWhitneyResult {
  method: string;
  u1: number;
  u2: number;
  zStatistic: number;
  pValue: number;
}

export interface KruskalWallisResult {
  method: string;
  hStatistic: number;
  tieCorrectionFactor: number;
  df: number;
  pValue: number;
  epsilonSquared: number;
}

export interface SignificanceBracket {
  id: string;
  groupA: string;
  groupB: string;
  indexA: number;
  indexB: number;
  testMethod: "wilcoxon" | "welch_t";
  statistic: number;
  pRaw: number;
  pAdjusted: number;
  stars: string;
  formattedP: string;
  tier: number;
}

export interface GroupSignificanceSummary {
  testMethod: ComparisonTestMethod;
  pAdjustMethod: PAdjustMethod;
  brackets: SignificanceBracket[];
  kruskalWallis?: KruskalWallisResult;
}

/** Welch's unequal-variance two-sample t-test with Welch-Satterthwaite df. */
export function computeWelchTTest(groupA: number[], groupB: number[]): WelchTResult {
  const n1 = groupA.length;
  const n2 = groupB.length;
  const mean1 = n1 > 0 ? groupA.reduce((a, b) => a + b, 0) / n1 : 0;
  const mean2 = n2 > 0 ? groupB.reduce((a, b) => a + b, 0) / n2 : 0;

  if (n1 < 2 || n2 < 2) {
    return {
      method: "Welch two-sample t-test",
      mean1: Number(mean1.toFixed(6)),
      mean2: Number(mean2.toFixed(6)),
      tStatistic: 0,
      df: 0,
      pValue: 1
    };
  }

  let ss1 = 0;
  for (let i = 0; i < n1; i++) {
    const d = groupA[i] - mean1;
    ss1 += d * d;
  }
  let ss2 = 0;
  for (let i = 0; i < n2; i++) {
    const d = groupB[i] - mean2;
    ss2 += d * d;
  }

  const v1 = ss1 / (n1 - 1);
  const v2 = ss2 / (n2 - 1);
  const se1Sq = v1 / n1;
  const se2Sq = v2 / n2;
  const seSqSum = se1Sq + se2Sq;

  if (seSqSum <= 0 || !Number.isFinite(seSqSum)) {
    return {
      method: "Welch two-sample t-test",
      mean1: Number(mean1.toFixed(6)),
      mean2: Number(mean2.toFixed(6)),
      tStatistic: 0,
      df: n1 + n2 - 2,
      pValue: 1
    };
  }

  const seDiff = Math.sqrt(seSqSum);
  const tStat = (mean1 - mean2) / seDiff;
  const denom = (se1Sq * se1Sq) / (n1 - 1) + (se2Sq * se2Sq) / (n2 - 1);
  const df = denom > 0 ? (seSqSum * seSqSum) / denom : n1 + n2 - 2;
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

/** Mann-Whitney U / Wilcoxon rank-sum test (tie-corrected normal approximation). */
export function computeMannWhitneyU(
  groupA: number[],
  groupB: number[],
  continuityCorrection = true
): MannWhitneyResult {
  const n1 = groupA.length;
  const n2 = groupB.length;
  if (n1 === 0 || n2 === 0) {
    return {
      method: "Mann-Whitney U / Wilcoxon rank-sum (tie-adjusted normal approx)",
      u1: 0,
      u2: 0,
      zStatistic: 0,
      pValue: 1
    };
  }

  const N = n1 + n2;
  const { ranks, tieSizes } = computeMidRanks(groupA.concat(groupB));
  let r1 = 0;
  for (let i = 0; i < n1; i++) r1 += ranks[i];
  const u1 = r1 - (n1 * (n1 + 1)) / 2;
  const u2 = n1 * n2 - u1;
  const muU = (n1 * n2) / 2;

  let tieTerm = 0;
  for (let i = 0; i < tieSizes.length; i++) {
    const t = tieSizes[i];
    tieTerm += t * t * t - t;
  }
  const varianceU = ((n1 * n2) / 12) * (N + 1 - tieTerm / Math.max(N * (N - 1), 1));
  if (varianceU <= 0 || !Number.isFinite(varianceU)) {
    return {
      method: "Mann-Whitney U / Wilcoxon rank-sum (tie-adjusted normal approx)",
      u1: Number(u1.toFixed(4)),
      u2: Number(u2.toFixed(4)),
      zStatistic: 0,
      pValue: 1
    };
  }

  const sigmaU = Math.sqrt(varianceU);
  const diff = Math.abs(u1 - muU);
  const z = Math.max(0, diff - (continuityCorrection ? 0.5 : 0)) / sigmaU;
  const pValue = 2 * (1 - normalCdf(z));

  return {
    method: "Mann-Whitney U / Wilcoxon rank-sum (tie-adjusted normal approx)",
    u1: Number(u1.toFixed(4)),
    u2: Number(u2.toFixed(4)),
    zStatistic: Number(z.toFixed(6)),
    pValue: Number(pValue.toFixed(8))
  };
}

/** Kruskal-Wallis rank-sum test (tie-corrected H with epsilon-squared effect size). */
export function computeKruskalWallis(groups: number[][]): KruskalWallisResult {
  const nonEmpty = groups.filter((grp) => grp.length > 0);
  const g = nonEmpty.length;
  if (g < 2) {
    return {
      method: "Kruskal-Wallis rank sum test",
      hStatistic: 0,
      tieCorrectionFactor: 1,
      df: 0,
      pValue: 1,
      epsilonSquared: 0
    };
  }

  const flat: number[] = [];
  for (const grp of nonEmpty) {
    for (let i = 0; i < grp.length; i++) flat.push(grp[i]);
  }
  const N = flat.length;
  if (N < 2) {
    return {
      method: "Kruskal-Wallis rank sum test",
      hStatistic: 0,
      tieCorrectionFactor: 1,
      df: g - 1,
      pValue: 1,
      epsilonSquared: 0
    };
  }

  const { ranks, tieSizes } = computeMidRanks(flat);
  let offset = 0;
  let sumRiSqOverNi = 0;
  for (const grp of nonEmpty) {
    let rSum = 0;
    for (let i = 0; i < grp.length; i++) rSum += ranks[offset + i];
    offset += grp.length;
    sumRiSqOverNi += (rSum * rSum) / grp.length;
  }

  const hRaw = (12 / (N * (N + 1))) * sumRiSqOverNi - 3 * (N + 1);
  let tieTerm = 0;
  for (let i = 0; i < tieSizes.length; i++) {
    const t = tieSizes[i];
    tieTerm += t * t * t - t;
  }
  const cFactor = 1 - tieTerm / Math.max(N * N * N - N, 1);
  const df = g - 1;
  if (cFactor <= 0 || !Number.isFinite(cFactor)) {
    return {
      method: "Kruskal-Wallis rank sum test",
      hStatistic: 0,
      tieCorrectionFactor: 0,
      df,
      pValue: 1,
      epsilonSquared: 0
    };
  }

  const hCorr = Math.max(0, hRaw / Math.max(cFactor, 1e-12));
  const pValue = chiSquareUpperP(hCorr, df);
  const epsilonSq = N > g ? Math.max(0, (hCorr - g + 1) / (N - g)) : 0;

  return {
    method: "Kruskal-Wallis rank sum test",
    hStatistic: Number(hCorr.toFixed(6)),
    tieCorrectionFactor: Number(cFactor.toFixed(6)),
    df,
    pValue: Number(pValue.toFixed(8)),
    epsilonSquared: Number(epsilonSq.toFixed(6))
  };
}

/** Multiple-testing p-value adjustment: BH FDR, Holm-Bonferroni, Bonferroni, or none. */
export function adjustPValues(pValues: number[], method: PAdjustMethod = "BH"): number[] {
  const m = pValues.length;
  if (m === 0) return [];
  const safe = pValues.map((p) => (Number.isFinite(p) ? Math.min(1, Math.max(0, p)) : 1));
  if (method === "none") {
    return safe;
  }
  if (method === "bonferroni") {
    return safe.map((p) => Number(Math.min(1, p * m).toFixed(8)));
  }

  const order = Array.from({ length: m }, (_, i) => i).sort((a, b) => safe[a] - safe[b]);
  const out = new Array<number>(m);
  if (method === "BH") {
    let runningMin = 1;
    for (let k = m - 1; k >= 0; k--) {
      const idx = order[k];
      const rank = k + 1;
      const cand = Math.min(1, (safe[idx] * m) / rank);
      runningMin = Math.min(runningMin, cand);
      out[idx] = Number(runningMin.toFixed(8));
    }
  } else {
    let runningMax = 0;
    for (let k = 0; k < m; k++) {
      const idx = order[k];
      const cand = Math.min(1, safe[idx] * (m - k));
      runningMax = Math.max(runningMax, cand);
      out[idx] = Number(runningMax.toFixed(8));
    }
  }
  return out;
}

/** Map a p-value to standard publication significance stars. */
export function formatPStars(p: number): string {
  if (!Number.isFinite(p)) return "ns";
  if (p <= 0.0001) return "****";
  if (p <= 0.001) return "***";
  if (p <= 0.01) return "**";
  if (p <= 0.05) return "*";
  return "ns";
}

/** Format a p-value for display on significance brackets. */
export function formatPValue(p: number): string {
  if (!Number.isFinite(p)) return "p = 1";
  if (p < 0.0001) return "p < 0.0001";
  const trimmed = p.toFixed(4).replace(/\.?0+$/, "");
  return `p = ${trimmed}`;
}

function assignBracketTiers(brackets: SignificanceBracket[]): void {
  const order = brackets
    .map((_, i) => i)
    .sort((a, b) => {
      const spanA = Math.abs(brackets[a].indexB - brackets[a].indexA);
      const spanB = Math.abs(brackets[b].indexB - brackets[b].indexA);
      if (spanA !== spanB) return spanA - spanB;
      return Math.min(brackets[a].indexA, brackets[a].indexB) -
        Math.min(brackets[b].indexA, brackets[b].indexB);
    });

  const tierIntervals: Array<Array<[number, number]>> = [];
  for (const idx of order) {
    const br = brackets[idx];
    const start = Math.min(br.indexA, br.indexB);
    const end = Math.max(br.indexA, br.indexB);
    let assignedTier = -1;
    for (let t = 0; t < tierIntervals.length; t++) {
      const intervals = tierIntervals[t];
      let overlaps = false;
      for (const [s, e] of intervals) {
        if (start <= e && end >= s) {
          overlaps = true;
          break;
        }
      }
      if (!overlaps) {
        intervals.push([start, end]);
        assignedTier = t;
        break;
      }
    }
    if (assignedTier === -1) {
      assignedTier = tierIntervals.length;
      tierIntervals.push([[start, end]]);
    }
    br.tier = assignedTier;
  }
}

/**
 * Compute pairwise group significance brackets, optional Kruskal-Wallis omnibus test,
 * multiple-testing p-value adjustment, and greedy non-overlapping bracket tier assignment.
 */
export function computePairwiseSignificance(
  groups: Array<{ name: string; values: number[] }>,
  options?: {
    comparisonTest?: ComparisonTestMethod;
    pAdjustMethod?: PAdjustMethod;
    includeAllPairs?: boolean;
    maxBrackets?: number;
  }
): GroupSignificanceSummary {
  const testMethod: ComparisonTestMethod = options?.comparisonTest ?? "wilcoxon";
  const pAdjustMethod: PAdjustMethod = options?.pAdjustMethod ?? "BH";
  const includeAllPairs = options?.includeAllPairs ?? true;
  const maxBrackets = options?.maxBrackets;

  const kruskalWallis =
    groups.length >= 3 || testMethod === "kruskal"
      ? computeKruskalWallis(groups.map((g) => g.values))
      : undefined;

  const pairTest: "wilcoxon" | "welch_t" = testMethod === "welch_t" ? "welch_t" : "wilcoxon";

  const pairs: Array<[number, number]> = [];
  if (includeAllPairs) {
    for (let i = 0; i < groups.length; i++) {
      for (let j = i + 1; j < groups.length; j++) {
        pairs.push([i, j]);
      }
    }
    pairs.sort((a, b) => {
      const spanA = a[1] - a[0];
      const spanB = b[1] - b[0];
      if (spanA !== spanB) return spanA - spanB;
      return a[0] - b[0];
    });
  } else {
    for (let i = 0; i < groups.length - 1; i++) {
      pairs.push([i, i + 1]);
    }
  }

  const selectedPairs =
    typeof maxBrackets === "number" && maxBrackets >= 0 ? pairs.slice(0, maxBrackets) : pairs;

  const rawPs: number[] = [];
  const brackets: SignificanceBracket[] = [];

  for (const [indexA, indexB] of selectedPairs) {
    const grpA = groups[indexA];
    const grpB = groups[indexB];
    let statistic = 0;
    let pRaw = 1;

    if (pairTest === "welch_t") {
      if (grpA.values.length >= 2 && grpB.values.length >= 2) {
        const res = computeWelchTTest(grpA.values, grpB.values);
        statistic = Number.isFinite(res.tStatistic) ? res.tStatistic : 0;
        pRaw = Number.isFinite(res.pValue) ? res.pValue : 1;
      }
    } else if (grpA.values.length >= 2 && grpB.values.length >= 2) {
      const res = computeMannWhitneyU(grpA.values, grpB.values, true);
      statistic = Number.isFinite(res.zStatistic) ? res.zStatistic : 0;
      pRaw = Number.isFinite(res.pValue) ? res.pValue : 1;
    }

    rawPs.push(pRaw);
    brackets.push({
      id: `${grpA.name}__vs__${grpB.name}`,
      groupA: grpA.name,
      groupB: grpB.name,
      indexA,
      indexB,
      testMethod: pairTest,
      statistic,
      pRaw,
      pAdjusted: pRaw,
      stars: formatPStars(pRaw),
      formattedP: formatPValue(pRaw),
      tier: 0
    });
  }

  const adjusted = adjustPValues(rawPs, pAdjustMethod);
  for (let i = 0; i < brackets.length; i++) {
    const pAdj = adjusted[i];
    brackets[i].pAdjusted = pAdj;
    brackets[i].stars = formatPStars(pAdj);
    brackets[i].formattedP = formatPValue(pAdj);
  }

  assignBracketTiers(brackets);

  return {
    testMethod,
    pAdjustMethod,
    brackets,
    ...(kruskalWallis ? { kruskalWallis } : {})
  };
}

/**
 * Re-adjust all brackets across faceted panels by pooling every pRaw value
 * and returning cloned summaries with updated pAdjusted, stars, and formattedP.
 */
export function reAdjustFacetBrackets(
  panels: GroupSignificanceSummary[],
  method: PAdjustMethod
): GroupSignificanceSummary[] {
  const allRaw: number[] = [];
  for (const panel of panels) {
    for (const br of panel.brackets) {
      allRaw.push(br.pRaw);
    }
  }

  const allAdjusted = adjustPValues(allRaw, method);
  let cursor = 0;

  return panels.map((panel) => {
    const clonedBrackets = panel.brackets.map((br) => {
      const pAdjusted = allAdjusted[cursor++];
      return {
        ...br,
        pAdjusted,
        stars: formatPStars(pAdjusted),
        formattedP: formatPValue(pAdjusted)
      };
    });
    return {
      ...panel,
      pAdjustMethod: method,
      brackets: clonedBrackets,
      ...(panel.kruskalWallis ? { kruskalWallis: { ...panel.kruskalWallis } } : {})
    };
  });
}
