import { agnes, type AgglomerationMethod, type Cluster } from "ml-hclust";

export type DistanceMetric = "euclidean" | "manhattan" | "cosine" | "correlation";
export type LinkageMethod = "ward" | "complete" | "average" | "single";
export type MatrixNormalization = "none" | "row_zscore" | "col_zscore";

export interface DendrogramSegment {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  height: number;
}

export interface AxisClusterResult {
  leafOrder: number[];
  segments: DendrogramSegment[];
  maxHeight: number;
  tree: Cluster | null;
}

export interface ClusteredHeatmapOptions {
  metric?: DistanceMetric;
  linkage?: LinkageMethod;
  normalization?: MatrixNormalization;
  clusterRows?: boolean;
  clusterCols?: boolean;
}

export interface ClusteredHeatmapResult {
  matrix: number[][];
  normalizedMatrix: number[][];
  rows: AxisClusterResult;
  cols: AxisClusterResult;
}

function mapLinkageMethod(linkage: LinkageMethod): AgglomerationMethod {
  // Ward.D2 matches R's hclust(..., method = "ward.D2").
  return linkage === "ward" ? "ward2" : linkage;
}

function sanitizeVector(v: number[]): number[] {
  return v.map((x) => (Number.isFinite(x) ? x : 0));
}

function zscoreVector(v: number[]): number[] {
  const finite = v.filter((x) => Number.isFinite(x));
  if (finite.length === 0) return v.map(() => 0);
  const mean = finite.reduce((a, b) => a + b, 0) / finite.length;
  const variance =
    finite.length > 1
      ? finite.reduce((a, x) => a + (x - mean) ** 2, 0) / (finite.length - 1)
      : 0;
  const sd = Math.sqrt(variance);
  if (sd <= 1e-12) return v.map(() => 0);
  return v.map((x) => (Number.isFinite(x) ? (x - mean) / sd : 0));
}

/**
 * Normalize a 2D numeric matrix by row z-score, column z-score, or leave unchanged.
 * Constant rows/columns map cleanly to 0; non-finite entries are safely imputed to 0.
 */
export function normalizeMatrix(
  matrix: number[][],
  normalization: MatrixNormalization = "none"
): number[][] {
  if (matrix.length === 0) return [];
  const nCols = matrix[0]?.length ?? 0;

  if (normalization === "none") {
    return matrix.map((row) => sanitizeVector(row));
  }
  if (normalization === "row_zscore") {
    return matrix.map((row) => zscoreVector(row));
  }
  // col_zscore
  const result = matrix.map((row) => new Array<number>(row.length).fill(0));
  for (let c = 0; c < nCols; c++) {
    const col = matrix.map((row) => row[c] ?? Number.NaN);
    const zCol = zscoreVector(col);
    for (let r = 0; r < matrix.length; r++) {
      result[r][c] = zCol[r];
    }
  }
  return result;
}

/**
 * Compute pairwise distance between two numeric vectors.
 */
export function computePairDistance(a: number[], b: number[], metric: DistanceMetric): number {
  const len = Math.min(a.length, b.length);
  if (len === 0) return 0;

  if (metric === "euclidean") {
    let sumSq = 0;
    for (let i = 0; i < len; i++) {
      const d = (Number.isFinite(a[i]) ? a[i] : 0) - (Number.isFinite(b[i]) ? b[i] : 0);
      sumSq += d * d;
    }
    return Math.sqrt(sumSq);
  }

  if (metric === "manhattan") {
    let sum = 0;
    for (let i = 0; i < len; i++) {
      const d = (Number.isFinite(a[i]) ? a[i] : 0) - (Number.isFinite(b[i]) ? b[i] : 0);
      sum += Math.abs(d);
    }
    return sum;
  }

  if (metric === "cosine") {
    let dot = 0;
    let normA = 0;
    let normB = 0;
    for (let i = 0; i < len; i++) {
      const ai = Number.isFinite(a[i]) ? a[i] : 0;
      const bi = Number.isFinite(b[i]) ? b[i] : 0;
      dot += ai * bi;
      normA += ai * ai;
      normB += bi * bi;
    }
    if (normA <= 1e-18 && normB <= 1e-18) return 0;
    if (normA <= 1e-18 || normB <= 1e-18) return 1;
    const cos = Math.max(-1, Math.min(1, dot / Math.sqrt(normA * normB)));
    return Math.max(0, 1 - cos);
  }

  // Pearson correlation distance: d = 1 - r
  let sumA = 0;
  let sumB = 0;
  for (let i = 0; i < len; i++) {
    sumA += Number.isFinite(a[i]) ? a[i] : 0;
    sumB += Number.isFinite(b[i]) ? b[i] : 0;
  }
  const meanA = sumA / len;
  const meanB = sumB / len;
  let cov = 0;
  let varA = 0;
  let varB = 0;
  let identical = true;
  for (let i = 0; i < len; i++) {
    const ai = Number.isFinite(a[i]) ? a[i] : 0;
    const bi = Number.isFinite(b[i]) ? b[i] : 0;
    if (Math.abs(ai - bi) > 1e-12) identical = false;
    const da = ai - meanA;
    const db = bi - meanB;
    cov += da * db;
    varA += da * da;
    varB += db * db;
  }
  if (varA <= 1e-18 || varB <= 1e-18) {
    return identical ? 0 : 1;
  }
  const r = Math.max(-1, Math.min(1, cov / Math.sqrt(varA * varB)));
  return Math.max(0, 1 - r);
}

/**
 * Compute a symmetric n x n pairwise distance matrix with zero diagonal.
 */
export function computeDistanceMatrix(vectors: number[][], metric: DistanceMetric): number[][] {
  const n = vectors.length;
  const dist: number[][] = Array.from({ length: n }, () => new Array<number>(n).fill(0));
  for (let i = 0; i < n; i++) {
    for (let j = i + 1; j < n; j++) {
      const d = computePairDistance(vectors[i], vectors[j], metric);
      dist[i][j] = d;
      dist[j][i] = d;
    }
  }
  return dist;
}

/**
 * Extract leaf permutation and orthogonal SVG dendrogram segments from an ml-hclust Cluster tree.
 * Leaf positions are placed at 0.5, 1.5, ..., n - 0.5 along the index axis and 0 on the height axis.
 */
export function buildDendrogram(tree: Cluster | null): {
  leafOrder: number[];
  segments: DendrogramSegment[];
  maxHeight: number;
} {
  if (!tree) {
    return { leafOrder: [], segments: [], maxHeight: 0 };
  }
  const leafOrder = tree.indices();
  const leafPos = new Map<number, number>();
  leafOrder.forEach((origIdx, pos) => {
    leafPos.set(origIdx, pos + 0.5);
  });

  const segments: DendrogramSegment[] = [];
  let maxHeight = 0;

  function visit(node: Cluster): { x: number; y: number } {
    if (node.isLeaf || node.children.length === 0) {
      return { x: leafPos.get(node.index) ?? 0.5, y: 0 };
    }
    const left = visit(node.children[0]);
    const right = node.children.length > 1 ? visit(node.children[1]) : left;

    const rawHeight = Number.isFinite(node.height) ? Math.max(0, node.height) : 0;
    const h = Math.max(rawHeight, left.y, right.y);
    if (h > maxHeight) maxHeight = h;

    segments.push(
      { x1: left.x, y1: left.y, x2: left.x, y2: h, height: h },
      { x1: right.x, y1: right.y, x2: right.x, y2: h, height: h },
      { x1: left.x, y1: h, x2: right.x, y2: h, height: h }
    );

    return { x: 0.5 * (left.x + right.x), y: h };
  }

  visit(tree);
  return { leafOrder, segments, maxHeight };
}

/**
 * Perform hierarchical agglomerative clustering along one axis using ml-hclust.
 */
export function clusterAxis(
  vectors: number[][],
  metric: DistanceMetric = "euclidean",
  linkage: LinkageMethod = "ward"
): AxisClusterResult {
  const n = vectors.length;
  if (n === 0) {
    return { leafOrder: [], segments: [], maxHeight: 0, tree: null };
  }
  if (n === 1) {
    return { leafOrder: [0], segments: [], maxHeight: 0, tree: null };
  }

  const distMatrix = computeDistanceMatrix(vectors, metric);
  const tree = agnes(distMatrix, {
    isDistanceMatrix: true,
    method: mapLinkageMethod(linkage)
  });
  const { leafOrder, segments, maxHeight } = buildDendrogram(tree);
  return { leafOrder, segments, maxHeight, tree };
}

function transposeMatrix(matrix: number[][]): number[][] {
  if (matrix.length === 0) return [];
  const nCols = matrix[0]?.length ?? 0;
  const transposed: number[][] = Array.from({ length: nCols }, () =>
    new Array<number>(matrix.length).fill(0)
  );
  for (let r = 0; r < matrix.length; r++) {
    for (let c = 0; c < nCols; c++) {
      transposed[c][r] = matrix[r][c] ?? 0;
    }
  }
  return transposed;
}

/**
 * Normalize a heatmap matrix and compute hierarchical row & column clusterings
 * with aligned leaf orderings and orthogonal SVG dendrogram segments.
 * Note: `matrix` and `normalizedMatrix` keep the original indexing; use
 * `rows.leafOrder` and `cols.leafOrder` to permute them for rendering.
 */
export function computeClusteredHeatmap(
  matrix: number[][],
  options: ClusteredHeatmapOptions = {}
): ClusteredHeatmapResult {
  const metric: DistanceMetric = options.metric ?? "euclidean";
  const linkage: LinkageMethod = options.linkage ?? "ward";
  const normalization: MatrixNormalization = options.normalization ?? "none";
  const shouldClusterRows = options.clusterRows ?? true;
  const shouldClusterCols = options.clusterCols ?? true;

  const nRows = matrix.length;
  const nCols = matrix[0]?.length ?? 0;
  const normalizedMatrix = normalizeMatrix(matrix, normalization);

  const rows: AxisClusterResult = shouldClusterRows
    ? clusterAxis(normalizedMatrix, metric, linkage)
    : {
        leafOrder: Array.from({ length: nRows }, (_, i) => i),
        segments: [],
        maxHeight: 0,
        tree: null
      };

  const cols: AxisClusterResult = shouldClusterCols
    ? clusterAxis(transposeMatrix(normalizedMatrix), metric, linkage)
    : {
        leafOrder: Array.from({ length: nCols }, (_, i) => i),
        segments: [],
        maxHeight: 0,
        tree: null
      };

  return {
    matrix,
    normalizedMatrix,
    rows,
    cols
  };
}
