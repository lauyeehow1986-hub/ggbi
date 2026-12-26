/**
 * Continuous Variable Control Charts:
 * - XmR (Individuals & Moving Range)
 * - Xbar-R (Subgroup Mean & Range)
 * - Xbar-S (Subgroup Mean & Std Dev)
 */

import { D2_2, D4_2, getSubgroupConstants } from "./constants.js";
import {
  classifyNhsMdcIcons,
  computeAnhojRules,
  detectNelsonRules,
  type AnhojResult,
  type NelsonViolation,
  type NhsMdcIcons,
  type SpcImprovementDirection
} from "./rules.js";

export interface XmRChartResult {
  chartType: "XmR";
  cl: number;
  mrBar: number;
  sigma: number;
  ucl: number;
  lcl: number;
  mrValues: Array<number | null>;
  mrCl: number;
  mrLcl: 0;
  mrUcl: number;
  nelsonViolations: NelsonViolation[];
  anhoj: AnhojResult;
  nhsMdcIcons: NhsMdcIcons;
}

export interface XbarRChartResult {
  chartType: "Xbar_R";
  subgroupSize: number;
  means: number[];
  ranges: number[];
  cl: number;
  rBar: number;
  sigma: number;
  ucl: number;
  lcl: number;
  rCl: number;
  rLcl: number;
  rUcl: number;
  nelsonViolations: NelsonViolation[];
  anhoj: AnhojResult;
  nhsMdcIcons: NhsMdcIcons;
}

export interface XbarSChartResult {
  chartType: "Xbar_S";
  subgroupSize: number;
  means: number[];
  sds: number[];
  cl: number;
  sBar: number;
  sigma: number;
  ucl: number;
  lcl: number;
  sCl: number;
  sLcl: number;
  sUcl: number;
  nelsonViolations: NelsonViolation[];
  anhoj: AnhojResult;
  nhsMdcIcons: NhsMdcIcons;
}

function round6(v: number): number {
  return Number(v.toFixed(6));
}

function mean(arr: number[]): number {
  if (arr.length === 0) return 0;
  let sum = 0;
  for (let i = 0; i < arr.length; i++) sum += arr[i];
  return sum / arr.length;
}

function sampleSd(arr: number[]): number {
  if (arr.length <= 1) return 0;
  const m = mean(arr);
  let sq = 0;
  for (let i = 0; i < arr.length; i++) {
    const d = arr[i] - m;
    sq += d * d;
  }
  return Math.sqrt(sq / (arr.length - 1));
}

/**
 * XmR (Individuals & Moving Range) chart.
 * Matches mcp-server spcOracle.ts 100%.
 */
export function computeXmRChart(
  values: number[],
  improvementDirection: SpcImprovementDirection = "neutral",
  targetValue?: number
): XmRChartResult {
  const n = values.length;
  const cl = n > 0 ? mean(values) : 0;
  const mrValues: Array<number | null> = [];
  const mrs: number[] = [];

  for (let i = 0; i < n; i++) {
    if (i === 0) {
      mrValues.push(null);
    } else {
      const mr = Math.abs(values[i] - values[i - 1]);
      mrValues.push(round6(mr));
      mrs.push(mr);
    }
  }

  const mrBar = mrs.length > 0 ? mean(mrs) : 0;
  const sigma = mrBar / D2_2;
  const ucl = cl + 3 * sigma;
  const lcl = cl - 3 * sigma;
  const mrUcl = D4_2 * mrBar;
  const nelsonViolations = detectNelsonRules(values, cl, sigma);
  const anhoj = computeAnhojRules(values);
  const nhsMdcIcons = classifyNhsMdcIcons(
    values,
    cl,
    ucl,
    lcl,
    nelsonViolations,
    improvementDirection,
    targetValue
  );

  return {
    chartType: "XmR",
    cl: round6(cl),
    mrBar: round6(mrBar),
    sigma: round6(sigma),
    ucl: round6(ucl),
    lcl: round6(lcl),
    mrValues,
    mrCl: round6(mrBar),
    mrLcl: 0,
    mrUcl: round6(mrUcl),
    nelsonViolations,
    anhoj,
    nhsMdcIcons
  };
}

/**
 * Xbar-R control chart for subgroups.
 * Gracefully falls back to moving-range sigma if all subgroups have size 1.
 */
export function computeXbarRChart(
  subgroups: number[][],
  improvementDirection: SpcImprovementDirection = "neutral",
  targetValue?: number
): XbarRChartResult {
  const validGroups = subgroups.filter((g) => g.length > 0);
  if (validGroups.length === 0) {
    const emptyAnhoj = computeAnhojRules([]);
    return {
      chartType: "Xbar_R",
      subgroupSize: 0,
      means: [],
      ranges: [],
      cl: 0,
      rBar: 0,
      sigma: 0,
      ucl: 0,
      lcl: 0,
      rCl: 0,
      rLcl: 0,
      rUcl: 0,
      nelsonViolations: [],
      anhoj: emptyAnhoj,
      nhsMdcIcons: classifyNhsMdcIcons([], 0, 0, 0, [], improvementDirection, targetValue)
    };
  }

  const means: number[] = [];
  const ranges: number[] = [];
  let totalSize = 0;

  for (const g of validGroups) {
    totalSize += g.length;
    means.push(round6(mean(g)));
    let minV = g[0];
    let maxV = g[0];
    for (let i = 1; i < g.length; i++) {
      if (g[i] < minV) minV = g[i];
      if (g[i] > maxV) maxV = g[i];
    }
    ranges.push(round6(maxV - minV));
  }

  const avgSize = totalSize / validGroups.length;
  const rawMeans = validGroups.map((g) => mean(g));
  const rawRanges = validGroups.map((g) => Math.max(...g) - Math.min(...g));
  const cl = mean(rawMeans);
  const rBar = mean(rawRanges);

  let sigma: number;
  let ucl: number;
  let lcl: number;
  let rCl: number;
  let rLcl: number;
  let rUcl: number;
  let sigmaXbar: number;
  const subgroupSize = Math.max(1, Math.round(avgSize));

  if (avgSize < 1.5) {
    // Graceful fallback when subgroups are singletons: use moving range of means
    const mrs: number[] = [];
    for (let i = 1; i < rawMeans.length; i++) mrs.push(Math.abs(rawMeans[i] - rawMeans[i - 1]));
    const mrBar = mrs.length > 0 ? mean(mrs) : 0;
    sigma = mrBar / D2_2;
    sigmaXbar = sigma;
    ucl = cl + 3 * sigma;
    lcl = cl - 3 * sigma;
    rCl = mrBar;
    rLcl = 0;
    rUcl = D4_2 * mrBar;
  } else {
    const c = getSubgroupConstants(Math.max(2, subgroupSize));
    sigma = rBar / c.d2;
    sigmaXbar = (c.A2 * rBar) / 3;
    ucl = cl + c.A2 * rBar;
    lcl = cl - c.A2 * rBar;
    rCl = rBar;
    rLcl = Math.max(0, c.D3 * rBar);
    rUcl = c.D4 * rBar;
  }

  const nelsonViolations = detectNelsonRules(rawMeans, cl, sigmaXbar);
  const anhoj = computeAnhojRules(rawMeans);
  const nhsMdcIcons = classifyNhsMdcIcons(
    rawMeans,
    cl,
    ucl,
    lcl,
    nelsonViolations,
    improvementDirection,
    targetValue
  );

  return {
    chartType: "Xbar_R",
    subgroupSize,
    means,
    ranges,
    cl: round6(cl),
    rBar: round6(rBar),
    sigma: round6(sigma),
    ucl: round6(ucl),
    lcl: round6(lcl),
    rCl: round6(rCl),
    rLcl: round6(rLcl),
    rUcl: round6(rUcl),
    nelsonViolations,
    anhoj,
    nhsMdcIcons
  };
}

/**
 * Xbar-S control chart for subgroups.
 * Gracefully falls back to moving-range sigma if all subgroups have size 1.
 */
export function computeXbarSChart(
  subgroups: number[][],
  improvementDirection: SpcImprovementDirection = "neutral",
  targetValue?: number
): XbarSChartResult {
  const validGroups = subgroups.filter((g) => g.length > 0);
  if (validGroups.length === 0) {
    const emptyAnhoj = computeAnhojRules([]);
    return {
      chartType: "Xbar_S",
      subgroupSize: 0,
      means: [],
      sds: [],
      cl: 0,
      sBar: 0,
      sigma: 0,
      ucl: 0,
      lcl: 0,
      sCl: 0,
      sLcl: 0,
      sUcl: 0,
      nelsonViolations: [],
      anhoj: emptyAnhoj,
      nhsMdcIcons: classifyNhsMdcIcons([], 0, 0, 0, [], improvementDirection, targetValue)
    };
  }

  const rawMeans = validGroups.map((g) => mean(g));
  const rawSds = validGroups.map((g) => sampleSd(g));
  const totalSize = validGroups.reduce((acc, g) => acc + g.length, 0);
  const avgSize = totalSize / validGroups.length;
  const subgroupSize = Math.max(1, Math.round(avgSize));

  const cl = mean(rawMeans);
  const sBar = mean(rawSds);

  let sigma: number;
  let ucl: number;
  let lcl: number;
  let sCl: number;
  let sLcl: number;
  let sUcl: number;
  let sigmaXbar: number;

  if (avgSize < 1.5) {
    const mrs: number[] = [];
    for (let i = 1; i < rawMeans.length; i++) mrs.push(Math.abs(rawMeans[i] - rawMeans[i - 1]));
    const mrBar = mrs.length > 0 ? mean(mrs) : 0;
    sigma = mrBar / D2_2;
    sigmaXbar = sigma;
    ucl = cl + 3 * sigma;
    lcl = cl - 3 * sigma;
    sCl = 0;
    sLcl = 0;
    sUcl = 0;
  } else {
    const c = getSubgroupConstants(Math.max(2, subgroupSize));
    sigma = sBar / c.c4;
    sigmaXbar = (c.A3 * sBar) / 3;
    ucl = cl + c.A3 * sBar;
    lcl = cl - c.A3 * sBar;
    sCl = sBar;
    sLcl = Math.max(0, c.B3 * sBar);
    sUcl = c.B4 * sBar;
  }

  const nelsonViolations = detectNelsonRules(rawMeans, cl, sigmaXbar);
  const anhoj = computeAnhojRules(rawMeans);
  const nhsMdcIcons = classifyNhsMdcIcons(
    rawMeans,
    cl,
    ucl,
    lcl,
    nelsonViolations,
    improvementDirection,
    targetValue
  );

  return {
    chartType: "Xbar_S",
    subgroupSize,
    means: rawMeans.map(round6),
    sds: rawSds.map(round6),
    cl: round6(cl),
    sBar: round6(sBar),
    sigma: round6(sigma),
    ucl: round6(ucl),
    lcl: round6(lcl),
    sCl: round6(sCl),
    sLcl: round6(sLcl),
    sUcl: round6(sUcl),
    nelsonViolations,
    anhoj,
    nhsMdcIcons
  };
}
