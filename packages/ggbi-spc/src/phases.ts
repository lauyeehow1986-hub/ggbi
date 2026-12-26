/**
 * Multi-Phase Fixed-Baseline SPC Suite Orchestrator
 * Splits data strictly on phase label transitions or explicit rebaseIndices
 * (NEVER rolling by default). Supports all 11 SPC chart types.
 */

import {
  computeCChart,
  computeLaneyPrimeChart,
  computeNpChart,
  computePChart,
  computeUChart
} from "./attributes.js";
import {
  classifyNhsMdcIcons,
  computeAnhojRules,
  detectViolationsByRuleSet,
  type AnhojResult,
  type NhsMdcIcons,
  type SpcImprovementDirection,
  type SpcRuleSet,
  type SpcViolationDetail
} from "./rules.js";
import { computeEwmaChart, computeTabularCusum } from "./smallShift.js";
import { computeXbarRChart, computeXbarSChart, computeXmRChart } from "./variables.js";

export type SpcChartType =
  | "xmr"
  | "xbar_r"
  | "xbar_s"
  | "p"
  | "np"
  | "c"
  | "u"
  | "laney_p"
  | "laney_u"
  | "ewma"
  | "cusum";

export interface SpcInputRow<TSelectionId = unknown> {
  rowIndex: number;
  x?: string | number | Date | null;
  y?: number | null;
  y2?: number | null;
  phase?: string | null;
  label?: string | null;
  selectionId: TSelectionId;
}

export interface SpcSuiteConfig {
  spcChartType: SpcChartType;
  ruleSet: SpcRuleSet;
  improvementDirection: SpcImprovementDirection;
  targetValue?: number | null;
  rebaseIndices?: number[];
  ewmaLambda?: number;
  ewmaL?: number;
  cusumK?: number;
  cusumH?: number;
}

export interface SpcPlottedPoint<TSelectionId = unknown> {
  index: number;
  xLabel: string;
  phaseIndex: number;
  phaseName: string;
  value: number;
  denominator?: number;
  cl: number;
  ucl: number;
  lcl: number;
  sigma1Upper: number | null;
  sigma1Lower: number | null;
  sigma2Upper: number | null;
  sigma2Lower: number | null;
  violation: SpcViolationDetail | null;
  secondaryValue?: number | null;
  secondaryCl?: number;
  secondaryUcl?: number;
  secondaryLcl?: number;
  cusumPlus?: number;
  cusumMinus?: number;
  cusumH?: number;
  cusumUpperSignal?: boolean;
  cusumLowerSignal?: boolean;
  selectionIds: TSelectionId[];
}

export interface SpcPhaseSummary {
  phaseIndex: number;
  phaseName: string;
  startIndex: number;
  endIndex: number;
  count: number;
  cl: number;
  ucl: number;
  lcl: number;
  sigmaZ?: number;
}

export interface SpcSuiteResult<TSelectionId = unknown> {
  chartType: SpcChartType;
  ruleSet: SpcRuleSet;
  points: SpcPlottedPoint<TSelectionId>[];
  phases: SpcPhaseSummary[];
  hasSecondaryPanel: boolean;
  secondaryTitle: string;
  primaryTitle: string;
  nhsMdcIcons: NhsMdcIcons;
  anhoj: AnhojResult;
  sigmaZ?: number;
  targetValue: number | null;
  improvementDirection: SpcImprovementDirection;
}

const PRIMARY_TITLES: Record<SpcChartType, string> = {
  xmr: "Individuals (I)",
  xbar_r: "Subgroup Mean (X̄)",
  xbar_s: "Subgroup Mean (X̄)",
  p: "Proportion (p)",
  np: "Defective Count (np)",
  c: "Count (c)",
  u: "Rate per Unit (u)",
  laney_p: "Laney p' Proportion",
  laney_u: "Laney u' Rate",
  ewma: "EWMA",
  cusum: "Process Values (vs Target μ₀)"
};

const SECONDARY_TITLES: Partial<Record<SpcChartType, string>> = {
  xmr: "Moving Range (MR)",
  xbar_r: "Range (R)",
  xbar_s: "Std Dev (S)",
  cusum: "Tabular CUSUM (C+ / C-)"
};

function formatXLabel(row: SpcInputRow<unknown>, fallbackIdx: number): string {
  if (row.label !== undefined && row.label !== null && String(row.label).length > 0) {
    return String(row.label);
  }
  if (row.x instanceof Date) {
    return Number.isFinite(row.x.getTime()) ? row.x.toISOString().slice(0, 10) : String(fallbackIdx);
  }
  if (row.x !== undefined && row.x !== null && String(row.x).length > 0) {
    return String(row.x);
  }
  return String(fallbackIdx + 1);
}

function numericY(v: number | null | undefined): number {
  return typeof v === "number" && Number.isFinite(v) ? v : 0;
}

function positiveDen(v: number | null | undefined): number {
  return typeof v === "number" && Number.isFinite(v) && v > 0 ? v : 1;
}

function normalizePhaseName(phase: string | null | undefined, idx: number): string {
  const trimmed = phase !== undefined && phase !== null ? String(phase).trim() : "";
  return trimmed.length > 0 ? trimmed : `Phase ${idx + 1}`;
}

function partitionPhases<TSelectionId>(
  rows: SpcInputRow<TSelectionId>[],
  rebaseIndices?: number[]
): Array<{ phaseIndex: number; phaseName: string; rows: SpcInputRow<TSelectionId>[] }> {
  if (rows.length === 0) return [];
  const rebaseSet = new Set(rebaseIndices ?? []);
  const buckets: Array<{
    phaseIndex: number;
    phaseName: string;
    rows: SpcInputRow<TSelectionId>[];
  }> = [];

  let currentPhaseIdx = 0;
  let currentRows: SpcInputRow<TSelectionId>[] = [rows[0]];
  let currentRawPhase = (rows[0].phase ?? "").trim();

  for (let i = 1; i < rows.length; i++) {
    const rawPhase = (rows[i].phase ?? "").trim();
    const phaseChanged = rawPhase !== currentRawPhase;
    const explicitRebase = rebaseSet.has(i);

    if (phaseChanged || explicitRebase) {
      buckets.push({
        phaseIndex: currentPhaseIdx,
        phaseName: normalizePhaseName(currentRawPhase, currentPhaseIdx),
        rows: currentRows
      });
      currentPhaseIdx++;
      currentRows = [rows[i]];
      currentRawPhase = rawPhase;
    } else {
      currentRows.push(rows[i]);
    }
  }

  buckets.push({
    phaseIndex: currentPhaseIdx,
    phaseName: normalizePhaseName(currentRawPhase, currentPhaseIdx),
    rows: currentRows
  });

  return buckets;
}

function buildSubgroups<TSelectionId>(
  phaseRows: SpcInputRow<TSelectionId>[]
): Array<{ xLabel: string; values: number[]; selectionIds: TSelectionId[] }> {
  const map = new Map<string, { xLabel: string; values: number[]; selectionIds: TSelectionId[] }>();
  const ordered: Array<{ xLabel: string; values: number[]; selectionIds: TSelectionId[] }> = [];

  for (let i = 0; i < phaseRows.length; i++) {
    const row = phaseRows[i];
    const key = formatXLabel(row, row.rowIndex);
    let group = map.get(key);
    if (!group) {
      group = { xLabel: key, values: [], selectionIds: [] };
      map.set(key, group);
      ordered.push(group);
    }
    group.values.push(numericY(row.y));
    group.selectionIds.push(row.selectionId);
  }

  // If every subgroup has size 1 and we have at least 2 points, pair consecutive rows
  // into subgroups of size 2 so Xbar-R/Xbar-S remain meaningful with zero NaN.
  const allSingletons = ordered.length > 0 && ordered.every((g) => g.values.length === 1);
  if (allSingletons && ordered.length >= 2) {
    const paired: Array<{ xLabel: string; values: number[]; selectionIds: TSelectionId[] }> = [];
    for (let i = 0; i < ordered.length; i += 2) {
      if (i + 1 < ordered.length) {
        paired.push({
          xLabel: `${ordered[i].xLabel}–${ordered[i + 1].xLabel}`,
          values: [...ordered[i].values, ...ordered[i + 1].values],
          selectionIds: [...ordered[i].selectionIds, ...ordered[i + 1].selectionIds]
        });
      } else if (paired.length > 0) {
        const last = paired[paired.length - 1];
        last.xLabel = `${last.xLabel}+`;
        last.values.push(...ordered[i].values);
        last.selectionIds.push(...ordered[i].selectionIds);
      }
    }
    return paired;
  }

  return ordered;
}

/**
 * Compute a complete multi-phase fixed-baseline SPC suite across any of the 11 chart types.
 */
export function computeSpcSuite<TSelectionId = unknown>(
  rows: SpcInputRow<TSelectionId>[],
  config: SpcSuiteConfig
): SpcSuiteResult<TSelectionId> {
  const { spcChartType, ruleSet, improvementDirection } = config;
  const targetValue =
    typeof config.targetValue === "number" && Number.isFinite(config.targetValue)
      ? config.targetValue
      : null;

  const secondaryTitle = SECONDARY_TITLES[spcChartType] ?? "";
  const hasSecondaryPanel = secondaryTitle.length > 0;
  const primaryTitle = PRIMARY_TITLES[spcChartType];

  if (rows.length === 0) {
    return {
      chartType: spcChartType,
      ruleSet,
      points: [],
      phases: [],
      hasSecondaryPanel,
      secondaryTitle,
      primaryTitle,
      nhsMdcIcons: classifyNhsMdcIcons(
        [],
        0,
        0,
        0,
        [],
        improvementDirection,
        targetValue
      ),
      anhoj: computeAnhojRules([]),
      targetValue,
      improvementDirection
    };
  }

  const phaseBuckets = partitionPhases(rows, config.rebaseIndices);
  const allPoints: SpcPlottedPoint<TSelectionId>[] = [];
  const phaseSummaries: SpcPhaseSummary[] = [];
  const allSeriesValues: number[] = [];
  let latestSigmaZ: number | undefined;

  for (const bucket of phaseBuckets) {
    const startIndex = allPoints.length;
    const { phaseIndex, phaseName, rows: pRows } = bucket;

    if (spcChartType === "xmr") {
      const vals = pRows.map((r) => numericY(r.y));
      const res = computeXmRChart(vals, improvementDirection, targetValue ?? undefined);
      const violations = detectViolationsByRuleSet(vals, res.cl, res.sigma, ruleSet);
      const vMap = new Map(violations.map((v) => [v.index, v]));

      for (let i = 0; i < pRows.length; i++) {
        const val = vals[i];
        allSeriesValues.push(val);
        allPoints.push({
          index: startIndex + i,
          xLabel: formatXLabel(pRows[i], pRows[i].rowIndex),
          phaseIndex,
          phaseName,
          value: val,
          cl: res.cl,
          ucl: res.ucl,
          lcl: res.lcl,
          sigma1Upper: Number((res.cl + res.sigma).toFixed(6)),
          sigma1Lower: Number((res.cl - res.sigma).toFixed(6)),
          sigma2Upper: Number((res.cl + 2 * res.sigma).toFixed(6)),
          sigma2Lower: Number((res.cl - 2 * res.sigma).toFixed(6)),
          violation: vMap.get(i)
            ? { ...vMap.get(i)!, index: startIndex + i }
            : null,
          secondaryValue: res.mrValues[i],
          secondaryCl: res.mrCl,
          secondaryUcl: res.mrUcl,
          secondaryLcl: 0,
          selectionIds: [pRows[i].selectionId]
        });
      }

      phaseSummaries.push({
        phaseIndex,
        phaseName,
        startIndex,
        endIndex: allPoints.length - 1,
        count: pRows.length,
        cl: res.cl,
        ucl: res.ucl,
        lcl: res.lcl
      });
    } else if (spcChartType === "xbar_r") {
      const groups = buildSubgroups(pRows);
      const subgroups = groups.map((g) => g.values);
      const res = computeXbarRChart(subgroups, improvementDirection, targetValue ?? undefined);
      const sigmaXbar = Math.max((res.ucl - res.cl) / 3, 0);
      const violations = detectViolationsByRuleSet(res.means, res.cl, sigmaXbar, ruleSet);
      const vMap = new Map(violations.map((v) => [v.index, v]));

      for (let i = 0; i < groups.length; i++) {
        const val = res.means[i];
        allSeriesValues.push(val);
        allPoints.push({
          index: startIndex + i,
          xLabel: groups[i].xLabel,
          phaseIndex,
          phaseName,
          value: val,
          cl: res.cl,
          ucl: res.ucl,
          lcl: res.lcl,
          sigma1Upper: Number((res.cl + sigmaXbar).toFixed(6)),
          sigma1Lower: Number((res.cl - sigmaXbar).toFixed(6)),
          sigma2Upper: Number((res.cl + 2 * sigmaXbar).toFixed(6)),
          sigma2Lower: Number((res.cl - 2 * sigmaXbar).toFixed(6)),
          violation: vMap.get(i)
            ? { ...vMap.get(i)!, index: startIndex + i }
            : null,
          secondaryValue: res.ranges[i],
          secondaryCl: res.rCl,
          secondaryUcl: res.rUcl,
          secondaryLcl: res.rLcl,
          selectionIds: groups[i].selectionIds
        });
      }

      phaseSummaries.push({
        phaseIndex,
        phaseName,
        startIndex,
        endIndex: allPoints.length - 1,
        count: groups.length,
        cl: res.cl,
        ucl: res.ucl,
        lcl: res.lcl
      });
    } else if (spcChartType === "xbar_s") {
      const groups = buildSubgroups(pRows);
      const subgroups = groups.map((g) => g.values);
      const res = computeXbarSChart(subgroups, improvementDirection, targetValue ?? undefined);
      const sigmaXbar = Math.max((res.ucl - res.cl) / 3, 0);
      const violations = detectViolationsByRuleSet(res.means, res.cl, sigmaXbar, ruleSet);
      const vMap = new Map(violations.map((v) => [v.index, v]));

      for (let i = 0; i < groups.length; i++) {
        const val = res.means[i];
        allSeriesValues.push(val);
        allPoints.push({
          index: startIndex + i,
          xLabel: groups[i].xLabel,
          phaseIndex,
          phaseName,
          value: val,
          cl: res.cl,
          ucl: res.ucl,
          lcl: res.lcl,
          sigma1Upper: Number((res.cl + sigmaXbar).toFixed(6)),
          sigma1Lower: Number((res.cl - sigmaXbar).toFixed(6)),
          sigma2Upper: Number((res.cl + 2 * sigmaXbar).toFixed(6)),
          sigma2Lower: Number((res.cl - 2 * sigmaXbar).toFixed(6)),
          violation: vMap.get(i)
            ? { ...vMap.get(i)!, index: startIndex + i }
            : null,
          secondaryValue: res.sds[i],
          secondaryCl: res.sCl,
          secondaryUcl: res.sUcl,
          secondaryLcl: res.sLcl,
          selectionIds: groups[i].selectionIds
        });
      }

      phaseSummaries.push({
        phaseIndex,
        phaseName,
        startIndex,
        endIndex: allPoints.length - 1,
        count: groups.length,
        cl: res.cl,
        ucl: res.ucl,
        lcl: res.lcl
      });
    } else if (spcChartType === "p") {
      const nums = pRows.map((r) => numericY(r.y));
      const dens = pRows.map((r) => positiveDen(r.y2));
      const res = computePChart(nums, dens);
      const vals = res.points.map((pt) => pt.value);
      const violations = detectViolationsByRuleSet(vals, res.cl, 0, ruleSet, res.sigmas);
      const vMap = new Map(violations.map((v) => [v.index, v]));

      for (let i = 0; i < res.points.length; i++) {
        const pt = res.points[i];
        const s = res.sigmas[i];
        allSeriesValues.push(pt.value);
        allPoints.push({
          index: startIndex + i,
          xLabel: formatXLabel(pRows[i], pRows[i].rowIndex),
          phaseIndex,
          phaseName,
          value: pt.value,
          denominator: pt.denominator,
          cl: res.cl,
          ucl: Math.min(1, pt.ucl),
          lcl: Math.max(0, pt.lcl),
          sigma1Upper: Number(Math.min(1, res.cl + s).toFixed(6)),
          sigma1Lower: Number(Math.max(0, res.cl - s).toFixed(6)),
          sigma2Upper: Number(Math.min(1, res.cl + 2 * s).toFixed(6)),
          sigma2Lower: Number(Math.max(0, res.cl - 2 * s).toFixed(6)),
          violation: vMap.get(i)
            ? { ...vMap.get(i)!, index: startIndex + i }
            : null,
          selectionIds: [pRows[i].selectionId]
        });
      }

      const lastPt = res.points[res.points.length - 1];
      phaseSummaries.push({
        phaseIndex,
        phaseName,
        startIndex,
        endIndex: allPoints.length - 1,
        count: res.points.length,
        cl: res.cl,
        ucl: lastPt.ucl,
        lcl: lastPt.lcl
      });
    } else if (spcChartType === "np") {
      const nums = pRows.map((r) => numericY(r.y));
      const dens = pRows.map((r) => positiveDen(r.y2));
      const res = computeNpChart(nums, dens);
      const vals = res.points.map((pt) => pt.value);
      const violations = detectViolationsByRuleSet(vals, res.cl, 0, ruleSet, res.sigmas);
      const vMap = new Map(violations.map((v) => [v.index, v]));

      for (let i = 0; i < res.points.length; i++) {
        const pt = res.points[i];
        const s = res.sigmas[i];
        allSeriesValues.push(pt.value);
        allPoints.push({
          index: startIndex + i,
          xLabel: formatXLabel(pRows[i], pRows[i].rowIndex),
          phaseIndex,
          phaseName,
          value: pt.value,
          denominator: pt.denominator,
          cl: pt.cl,
          ucl: Math.min(pt.denominator, pt.ucl),
          lcl: Math.max(0, pt.lcl),
          sigma1Upper: Number(Math.min(pt.denominator, pt.cl + s).toFixed(6)),
          sigma1Lower: Number(Math.max(0, pt.cl - s).toFixed(6)),
          sigma2Upper: Number(Math.min(pt.denominator, pt.cl + 2 * s).toFixed(6)),
          sigma2Lower: Number(Math.max(0, pt.cl - 2 * s).toFixed(6)),
          violation: vMap.get(i)
            ? { ...vMap.get(i)!, index: startIndex + i }
            : null,
          selectionIds: [pRows[i].selectionId]
        });
      }

      const lastPt = res.points[res.points.length - 1];
      phaseSummaries.push({
        phaseIndex,
        phaseName,
        startIndex,
        endIndex: allPoints.length - 1,
        count: res.points.length,
        cl: res.cl,
        ucl: lastPt.ucl,
        lcl: lastPt.lcl
      });
    } else if (spcChartType === "c") {
      const counts = pRows.map((r) => numericY(r.y));
      const res = computeCChart(counts);
      const violations = detectViolationsByRuleSet(counts, res.cl, res.sigma, ruleSet);
      const vMap = new Map(violations.map((v) => [v.index, v]));

      for (let i = 0; i < res.points.length; i++) {
        const pt = res.points[i];
        allSeriesValues.push(pt.value);
        allPoints.push({
          index: startIndex + i,
          xLabel: formatXLabel(pRows[i], pRows[i].rowIndex),
          phaseIndex,
          phaseName,
          value: pt.value,
          denominator: 1,
          cl: res.cl,
          ucl: res.ucl,
          lcl: Math.max(0, res.lcl),
          sigma1Upper: Number((res.cl + res.sigma).toFixed(6)),
          sigma1Lower: Number(Math.max(0, res.cl - res.sigma).toFixed(6)),
          sigma2Upper: Number((res.cl + 2 * res.sigma).toFixed(6)),
          sigma2Lower: Number(Math.max(0, res.cl - 2 * res.sigma).toFixed(6)),
          violation: vMap.get(i)
            ? { ...vMap.get(i)!, index: startIndex + i }
            : null,
          selectionIds: [pRows[i].selectionId]
        });
      }

      phaseSummaries.push({
        phaseIndex,
        phaseName,
        startIndex,
        endIndex: allPoints.length - 1,
        count: res.points.length,
        cl: res.cl,
        ucl: res.ucl,
        lcl: res.lcl
      });
    } else if (spcChartType === "u") {
      const nums = pRows.map((r) => numericY(r.y));
      const dens = pRows.map((r) => positiveDen(r.y2));
      const res = computeUChart(nums, dens);
      const vals = res.points.map((pt) => pt.value);
      const violations = detectViolationsByRuleSet(vals, res.cl, 0, ruleSet, res.sigmas);
      const vMap = new Map(violations.map((v) => [v.index, v]));

      for (let i = 0; i < res.points.length; i++) {
        const pt = res.points[i];
        const s = res.sigmas[i];
        allSeriesValues.push(pt.value);
        allPoints.push({
          index: startIndex + i,
          xLabel: formatXLabel(pRows[i], pRows[i].rowIndex),
          phaseIndex,
          phaseName,
          value: pt.value,
          denominator: pt.denominator,
          cl: res.cl,
          ucl: pt.ucl,
          lcl: Math.max(0, pt.lcl),
          sigma1Upper: Number((res.cl + s).toFixed(6)),
          sigma1Lower: Number(Math.max(0, res.cl - s).toFixed(6)),
          sigma2Upper: Number((res.cl + 2 * s).toFixed(6)),
          sigma2Lower: Number(Math.max(0, res.cl - 2 * s).toFixed(6)),
          violation: vMap.get(i)
            ? { ...vMap.get(i)!, index: startIndex + i }
            : null,
          selectionIds: [pRows[i].selectionId]
        });
      }

      const lastPt = res.points[res.points.length - 1];
      phaseSummaries.push({
        phaseIndex,
        phaseName,
        startIndex,
        endIndex: allPoints.length - 1,
        count: res.points.length,
        cl: res.cl,
        ucl: lastPt.ucl,
        lcl: lastPt.lcl
      });
    } else if (spcChartType === "laney_p" || spcChartType === "laney_u") {
      const nums = pRows.map((r) => numericY(r.y));
      const dens = pRows.map((r) => positiveDen(r.y2));
      const res = computeLaneyPrimeChart(nums, dens, spcChartType);
      latestSigmaZ = res.sigmaZ;
      const vals = res.points.map((pt) => pt.rate);
      const violations = detectViolationsByRuleSet(vals, res.cl, 0, ruleSet, res.sigmas);
      const vMap = new Map(violations.map((v) => [v.index, v]));
      const cap1 = spcChartType === "laney_p";

      for (let i = 0; i < res.points.length; i++) {
        const pt = res.points[i];
        const s = res.sigmas[i];
        allSeriesValues.push(pt.rate);
        allPoints.push({
          index: startIndex + i,
          xLabel: formatXLabel(pRows[i], pRows[i].rowIndex),
          phaseIndex,
          phaseName,
          value: pt.rate,
          denominator: dens[i],
          cl: res.cl,
          ucl: cap1 ? Math.min(1, pt.ucl) : pt.ucl,
          lcl: Math.max(0, pt.lcl),
          sigma1Upper: Number((cap1 ? Math.min(1, res.cl + s) : res.cl + s).toFixed(6)),
          sigma1Lower: Number(Math.max(0, res.cl - s).toFixed(6)),
          sigma2Upper: Number((cap1 ? Math.min(1, res.cl + 2 * s) : res.cl + 2 * s).toFixed(6)),
          sigma2Lower: Number(Math.max(0, res.cl - 2 * s).toFixed(6)),
          violation: vMap.get(i)
            ? { ...vMap.get(i)!, index: startIndex + i }
            : null,
          selectionIds: [pRows[i].selectionId]
        });
      }

      const lastPt = res.points[res.points.length - 1];
      phaseSummaries.push({
        phaseIndex,
        phaseName,
        startIndex,
        endIndex: allPoints.length - 1,
        count: res.points.length,
        cl: res.cl,
        ucl: lastPt.ucl,
        lcl: lastPt.lcl,
        sigmaZ: res.sigmaZ
      });
    } else if (spcChartType === "ewma") {
      const vals = pRows.map((r) => numericY(r.y));
      const res = computeEwmaChart(
        vals,
        config.ewmaLambda ?? 0.2,
        config.ewmaL ?? 3.0,
        targetValue ?? undefined
      );

      for (let i = 0; i < res.series.length; i++) {
        const pt = res.series[i];
        const halfSpread = (pt.ucl - res.target) / 3;
        allSeriesValues.push(pt.ewma);
        allPoints.push({
          index: startIndex + i,
          xLabel: formatXLabel(pRows[i], pRows[i].rowIndex),
          phaseIndex,
          phaseName,
          value: pt.ewma,
          cl: res.target,
          ucl: pt.ucl,
          lcl: pt.lcl,
          sigma1Upper: Number((res.target + halfSpread).toFixed(6)),
          sigma1Lower: Number((res.target - halfSpread).toFixed(6)),
          sigma2Upper: Number((res.target + 2 * halfSpread).toFixed(6)),
          sigma2Lower: Number((res.target - 2 * halfSpread).toFixed(6)),
          violation: pt.signal
            ? {
                index: startIndex + i,
                rules: [1],
                labels: ["EWMA Signal: Beyond Time-Varying Control Limit"],
                glyph: "diamond"
              }
            : null,
          selectionIds: [pRows[i].selectionId]
        });
      }

      const lastPt = res.series[res.series.length - 1];
      phaseSummaries.push({
        phaseIndex,
        phaseName,
        startIndex,
        endIndex: allPoints.length - 1,
        count: res.series.length,
        cl: res.target,
        ucl: lastPt.ucl,
        lcl: lastPt.lcl
      });
    } else {
      // cusum
      const vals = pRows.map((r) => numericY(r.y));
      const res = computeTabularCusum(
        vals,
        config.cusumK ?? 0.5,
        config.cusumH ?? 4.0,
        targetValue ?? undefined
      );
      const ucl = Number((res.mu0 + 3 * res.sigma).toFixed(6));
      const lcl = Number((res.mu0 - 3 * res.sigma).toFixed(6));

      for (let i = 0; i < res.series.length; i++) {
        const pt = res.series[i];
        allSeriesValues.push(pt.value);
        const labels: string[] = [];
        const rules: number[] = [];
        if (pt.upperSignal) {
          rules.push(1);
          labels.push(`CUSUM Upper Signal (C+ = ${pt.cPlus} > h = ${res.h})`);
        }
        if (pt.lowerSignal) {
          rules.push(2);
          labels.push(`CUSUM Lower Signal (C- = ${pt.cMinus} > h = ${res.h})`);
        }
        allPoints.push({
          index: startIndex + i,
          xLabel: formatXLabel(pRows[i], pRows[i].rowIndex),
          phaseIndex,
          phaseName,
          value: pt.value,
          cl: res.mu0,
          ucl,
          lcl,
          sigma1Upper: Number((res.mu0 + res.sigma).toFixed(6)),
          sigma1Lower: Number((res.mu0 - res.sigma).toFixed(6)),
          sigma2Upper: Number((res.mu0 + 2 * res.sigma).toFixed(6)),
          sigma2Lower: Number((res.mu0 - 2 * res.sigma).toFixed(6)),
          violation: rules.length > 0
            ? {
                index: startIndex + i,
                rules,
                labels,
                glyph: "diamond"
              }
            : null,
          secondaryValue: Math.max(pt.cPlus, pt.cMinus),
          secondaryCl: 0,
          secondaryUcl: res.h,
          secondaryLcl: 0,
          cusumPlus: pt.cPlus,
          cusumMinus: pt.cMinus,
          cusumH: res.h,
          cusumUpperSignal: pt.upperSignal,
          cusumLowerSignal: pt.lowerSignal,
          selectionIds: [pRows[i].selectionId]
        });
      }

      phaseSummaries.push({
        phaseIndex,
        phaseName,
        startIndex,
        endIndex: allPoints.length - 1,
        count: res.series.length,
        cl: res.mu0,
        ucl,
        lcl
      });
    }
  }

  // Classify NHS MDC icons against latest phase baseline & violations
  const lastPhase = phaseSummaries[phaseSummaries.length - 1];
  const lastPhasePoints = allPoints.slice(lastPhase.startIndex, lastPhase.endIndex + 1);
  const lastPhaseValues = lastPhasePoints.map((p) => p.value);
  const lastPhaseViolations = lastPhasePoints
    .map((p, idx) => (p.violation ? { index: idx, rules: p.violation.rules } : null))
    .filter((v): v is { index: number; rules: number[] } => v !== null);

  const nhsMdcIcons = classifyNhsMdcIcons(
    lastPhaseValues,
    lastPhase.cl,
    lastPhase.ucl,
    lastPhase.lcl,
    lastPhaseViolations,
    improvementDirection,
    targetValue
  );

  return {
    chartType: spcChartType,
    ruleSet,
    points: allPoints,
    phases: phaseSummaries,
    hasSecondaryPanel,
    secondaryTitle,
    primaryTitle,
    nhsMdcIcons,
    anhoj: computeAnhojRules(allSeriesValues),
    sigmaZ: latestSigmaZ,
    targetValue,
    improvementDirection
  };
}
