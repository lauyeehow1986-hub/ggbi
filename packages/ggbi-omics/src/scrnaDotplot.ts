/**
 * Single-cell RNA-seq dotplot aggregation engine (mean expression, per-gene z-score,
 * and percentage of expressing cells).
 * Zero-dependency, pure TypeScript, CSP-safe, deterministic.
 */

export interface ScrnaDotplotRowInput {
  gene: string;
  cluster: string;
  expression: number;
  pctExpressing?: number | null;
}

export interface ScrnaDotplotCell {
  gene: string;
  cluster: string;
  geneIndex: number;
  clusterIndex: number;
  meanExpr: number;
  zScore: number;
  pctExpressing: number;
  count: number;
}

export interface ScrnaDotplotResult {
  genes: string[];
  clusters: string[];
  cells: ScrnaDotplotCell[];
  minExpr: number;
  maxExpr: number;
  maxPct: number;
}

interface CellAccumulator {
  exprSum: number;
  exprCount: number;
  positiveCount: number;
  pctSum: number;
  pctCount: number;
}

function compareStrings(a: string, b: string): number {
  if (a < b) return -1;
  if (a > b) return 1;
  return 0;
}

function clampPct(value: number): number {
  if (!Number.isFinite(value) || value < 0) return 0;
  if (value > 100) return 100;
  return value;
}

/**
 * Aggregate single-cell or pre-summarized expression rows into a deterministic
 * gene x cluster dotplot matrix with per-gene z-scores and % expressing values.
 */
export function computeScrnaDotplot(
  rows: readonly ScrnaDotplotRowInput[]
): ScrnaDotplotResult {
  const geneSet = new Set<string>();
  const clusterSet = new Set<string>();
  const cellMap = new Map<string, CellAccumulator>();

  for (let i = 0; i < rows.length; i++) {
    const raw = rows[i];
    const gene = String(raw.gene ?? "").trim();
    const cluster = String(raw.cluster ?? "").trim();
    const expression = raw.expression;
    if (!gene || !cluster || !Number.isFinite(expression)) continue;

    geneSet.add(gene);
    clusterSet.add(cluster);

    const key = `${gene}\u0000${cluster}`;
    let acc = cellMap.get(key);
    if (!acc) {
      acc = {
        exprSum: 0,
        exprCount: 0,
        positiveCount: 0,
        pctSum: 0,
        pctCount: 0
      };
      cellMap.set(key, acc);
    }

    acc.exprSum += expression;
    acc.exprCount += 1;
    if (expression > 0) {
      acc.positiveCount += 1;
    }

    if (
      raw.pctExpressing !== null &&
      raw.pctExpressing !== undefined &&
      Number.isFinite(raw.pctExpressing)
    ) {
      acc.pctSum += clampPct(raw.pctExpressing);
      acc.pctCount += 1;
    }
  }

  const genes = Array.from(geneSet).sort(compareStrings);
  const clusters = Array.from(clusterSet).sort(compareStrings);
  if (genes.length === 0 || clusters.length === 0) {
    return {
      genes: [],
      clusters: [],
      cells: [],
      minExpr: 0,
      maxExpr: 0,
      maxPct: 0
    };
  }

  const cells: ScrnaDotplotCell[] = [];
  let minExpr = Number.POSITIVE_INFINITY;
  let maxExpr = Number.NEGATIVE_INFINITY;
  let maxPct = 0;

  for (let g = 0; g < genes.length; g++) {
    const gene = genes[g];
    const geneCells: Array<{
      cluster: string;
      clusterIndex: number;
      meanExpr: number;
      pctExpressing: number;
      count: number;
    }> = [];

    let meanSum = 0;
    for (let c = 0; c < clusters.length; c++) {
      const cluster = clusters[c];
      const acc = cellMap.get(`${gene}\u0000${cluster}`);
      if (!acc || acc.exprCount === 0) continue;

      const meanExpr = acc.exprSum / acc.exprCount;
      const pctExpressing =
        acc.pctCount > 0
          ? clampPct(acc.pctSum / acc.pctCount)
          : clampPct((acc.positiveCount / acc.exprCount) * 100);

      geneCells.push({
        cluster,
        clusterIndex: c,
        meanExpr,
        pctExpressing,
        count: acc.exprCount
      });
      meanSum += meanExpr;

      if (meanExpr < minExpr) minExpr = meanExpr;
      if (meanExpr > maxExpr) maxExpr = meanExpr;
      if (pctExpressing > maxPct) maxPct = pctExpressing;
    }

    const m = geneCells.length;
    if (m === 0) continue;

    const mu = meanSum / m;
    let varSum = 0;
    for (let i = 0; i < m; i++) {
      const diff = geneCells[i].meanExpr - mu;
      varSum += diff * diff;
    }
    const sd = Math.sqrt(varSum / m);

    for (let i = 0; i < m; i++) {
      const gc = geneCells[i];
      const zScore = sd > 0 ? (gc.meanExpr - mu) / sd : 0;
      cells.push({
        gene,
        cluster: gc.cluster,
        geneIndex: g,
        clusterIndex: gc.clusterIndex,
        meanExpr: gc.meanExpr,
        zScore,
        pctExpressing: gc.pctExpressing,
        count: gc.count
      });
    }
  }

  return {
    genes,
    clusters,
    cells,
    minExpr: Number.isFinite(minExpr) ? minExpr : 0,
    maxExpr: Number.isFinite(maxExpr) ? maxExpr : 0,
    maxPct
  };
}
