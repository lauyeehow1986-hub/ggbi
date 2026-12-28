/**
 * GSEA weighted running enrichment score (Subramanian et al., 2005)
 * and MA plot statistics (M vs A differential expression classification).
 * Zero-dependency, pure TypeScript, CSP-safe, deterministic.
 */

export interface GseaRankedItem {
  label?: string;
  metric: number;
  isHit: boolean;
}

export interface GseaOptions {
  /** Weight exponent p in Subramanian et al. (2005) (default 1). */
  weightExp?: number;
}

export interface GseaCurvePoint {
  /** Position along the walk: 0 is the starting origin (es = 0), 1..N correspond to ranked items. */
  step: number;
  /** 0-based index into the sorted ranked list (-1 at step 0 origin). */
  rankIndex: number;
  label?: string;
  metric: number;
  isHit: boolean;
  pHit: number;
  pMiss: number;
  es: number;
}

export interface GseaLeadingEdgeItem {
  rankIndex: number;
  label?: string;
  metric: number;
  es: number;
}

export interface GseaResult {
  curve: GseaCurvePoint[];
  /** Signed maximum deviation from zero of the running ES walk. */
  enrichmentScore: number;
  /** 0-based index into the sorted ranked list where enrichmentScore occurs (-1 if undefined). */
  maxIndex: number;
  /** Peak dominance ratio ES / (maxES - minES), bounded in [-1, 1]. */
  esRatio: number;
  /** Leading-edge hit items driving the enrichment peak. */
  leadingEdge: GseaLeadingEdgeItem[];
  /** 0-based indices into the sorted ranked list for barcode hit ticks. */
  hitIndices: number[];
  /** Total valid ranked items N. */
  nTotal: number;
  /** Number of gene-set hits N_H. */
  nHits: number;
  /** Number of non-hit items N - N_H. */
  nMiss: number;
  weightExp: number;
}

/**
 * Exact Subramanian et al. (2005) weighted running Enrichment Score walk.
 * Sorts items descending by `metric`, starts at ES = 0 (step 0), and ends at ES = 0 (step N).
 */
export function computeGseaRunningScore(
  ranked: GseaRankedItem[],
  opts: GseaOptions = {}
): GseaResult {
  const weightExp =
    opts.weightExp !== undefined && Number.isFinite(opts.weightExp) && opts.weightExp >= 0
      ? opts.weightExp
      : 1;

  const sorted = ranked
    .map((item, idx) => ({ item, idx }))
    .filter((x) => Number.isFinite(x.item.metric))
    .sort((a, b) => {
      if (b.item.metric !== a.item.metric) return b.item.metric - a.item.metric;
      return a.idx - b.idx;
    })
    .map((x) => x.item);

  const nTotal = sorted.length;
  let nHits = 0;
  let nR = 0;
  for (let i = 0; i < nTotal; i++) {
    if (sorted[i].isHit) {
      nHits++;
      nR += Math.pow(Math.abs(sorted[i].metric), weightExp);
    }
  }
  const nMiss = nTotal - nHits;

  if (nTotal === 0 || nHits === 0 || nMiss === 0) {
    return {
      curve: [],
      enrichmentScore: 0,
      maxIndex: -1,
      esRatio: 0,
      leadingEdge: [],
      hitIndices: [],
      nTotal,
      nHits,
      nMiss,
      weightExp
    };
  }

  const curve: GseaCurvePoint[] = new Array(nTotal + 1);
  curve[0] = {
    step: 0,
    rankIndex: -1,
    metric: sorted[0].metric,
    isHit: false,
    pHit: 0,
    pMiss: 0,
    es: 0
  };

  const hitIndices: number[] = [];
  let pHit = 0;
  let pMiss = 0;
  let maxAbsEs = -1;
  let enrichmentScore = 0;
  let maxIndex = 0;
  let maxPos = 0;
  let minNeg = 0;

  for (let i = 0; i < nTotal; i++) {
    const item = sorted[i];
    if (item.isHit) {
      hitIndices.push(i);
      const stepHit = nR > 0 ? Math.pow(Math.abs(item.metric), weightExp) / nR : 1 / nHits;
      pHit += stepHit;
    } else {
      pMiss += 1 / nMiss;
    }

    const es = pHit - pMiss;
    if (es > maxPos) maxPos = es;
    if (es < minNeg) minNeg = es;

    const absEs = Math.abs(es);
    if (absEs > maxAbsEs) {
      maxAbsEs = absEs;
      enrichmentScore = es;
      maxIndex = i;
    }

    curve[i + 1] = {
      step: i + 1,
      rankIndex: i,
      label: item.label,
      metric: item.metric,
      isHit: item.isHit,
      pHit,
      pMiss,
      es
    };
  }

  const span = maxPos - minNeg;
  const esRatio = span > 0 ? enrichmentScore / span : 0;

  // Leading-edge subset: hits at or before peak (positive ES), or at or after peak (negative ES).
  const leadingEdge: GseaLeadingEdgeItem[] = [];
  if (enrichmentScore >= 0) {
    for (let i = 0; i <= maxIndex; i++) {
      const item = sorted[i];
      if (item.isHit) {
        leadingEdge.push({
          rankIndex: i,
          label: item.label,
          metric: item.metric,
          es: curve[i + 1].es
        });
      }
    }
  } else {
    for (let i = maxIndex; i < nTotal; i++) {
      const item = sorted[i];
      if (item.isHit) {
        leadingEdge.push({
          rankIndex: i,
          label: item.label,
          metric: item.metric,
          es: curve[i + 1].es
        });
      }
    }
  }

  return {
    curve,
    enrichmentScore,
    maxIndex,
    esRatio,
    leadingEdge,
    hitIndices,
    nTotal,
    nHits,
    nMiss,
    weightExp
  };
}

export interface MaPointInput {
  label?: string;
  baseMean: number;
  log2Fc: number;
  pValue?: number;
}

export type MaLogScale = "auto" | "raw" | "log2";
export type MaDeStatus = "up" | "down" | "ns";

export interface MaPlotOptions {
  /** Whether baseMean is raw expression counts or already log2-transformed (default "auto"). */
  logScale?: MaLogScale;
  /** Absolute log2 fold-change threshold for DE classification (default 1). */
  fcThreshold?: number;
  /** P-value significance threshold when pValue is supplied (default 0.05). */
  pThreshold?: number;
}

export interface MaPlotPoint {
  label?: string;
  baseMean: number;
  /** Average log2 expression axis value (A). */
  a: number;
  /** Log2 fold-change axis value (M). */
  m: number;
  pValue?: number;
  status: MaDeStatus;
}

export interface MaPlotResult {
  points: MaPlotPoint[];
  resolvedLogScale: "raw" | "log2";
  fcThreshold: number;
  pThreshold: number;
  upCount: number;
  downCount: number;
  nsCount: number;
  totalCount: number;
}

const MIN_BASE_MEAN = 1e-6;

/**
 * Compute MA plot coordinates (A = log2 average expression, M = log2 fold change)
 * and differential expression status ("up" | "down" | "ns").
 */
export function computeMaPlotStats(
  points: MaPointInput[],
  opts: MaPlotOptions = {}
): MaPlotResult {
  const requestedScale: MaLogScale = opts.logScale ?? "auto";
  const fcThreshold =
    opts.fcThreshold !== undefined && Number.isFinite(opts.fcThreshold) && opts.fcThreshold >= 0
      ? opts.fcThreshold
      : 1;
  const pThreshold =
    opts.pThreshold !== undefined && Number.isFinite(opts.pThreshold) && opts.pThreshold >= 0
      ? opts.pThreshold
      : 0.05;

  const valid = points.filter(
    (p) => Number.isFinite(p.baseMean) && Number.isFinite(p.log2Fc)
  );

  let resolvedLogScale: "raw" | "log2";
  if (requestedScale === "log2") {
    resolvedLogScale = "log2";
  } else if (requestedScale === "raw") {
    resolvedLogScale = "raw";
  } else {
    // Auto mode: treat negative values as already log2-transformed, otherwise raw expression.
    resolvedLogScale = valid.some((p) => p.baseMean < 0) ? "log2" : "raw";
  }

  let upCount = 0;
  let downCount = 0;
  let nsCount = 0;

  const output: MaPlotPoint[] = new Array(valid.length);
  for (let i = 0; i < valid.length; i++) {
    const p = valid[i];
    const a =
      resolvedLogScale === "log2"
        ? p.baseMean
        : Math.log2(Math.max(p.baseMean, MIN_BASE_MEAN));
    const m = p.log2Fc;

    const passesP =
      p.pValue === undefined ? true : Number.isFinite(p.pValue) && p.pValue <= pThreshold;

    let status: MaDeStatus = "ns";
    if (passesP) {
      if (m >= fcThreshold) {
        status = "up";
        upCount++;
      } else if (m <= -fcThreshold) {
        status = "down";
        downCount++;
      } else {
        nsCount++;
      }
    } else {
      nsCount++;
    }

    output[i] = {
      label: p.label,
      baseMean: p.baseMean,
      a,
      m,
      pValue: p.pValue,
      status
    };
  }

  return {
    points: output,
    resolvedLogScale,
    fcThreshold,
    pThreshold,
    upCount,
    downCount,
    nsCount,
    totalCount: output.length
  };
}
