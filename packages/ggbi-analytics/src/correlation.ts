export interface CorrInputRow<TSelectionId = unknown> {
  rowIndex: number;
  x?: string | number | Date | null;
  y?: number | null;
  color?: string | number | null;
  label?: string | null;
  selectionId: TSelectionId;
}

export interface CorrCell<TSelectionId = unknown> {
  row: number;
  col: number;
  rowVar: string;
  colVar: string;
  r: number;
  pValue: number;
  stars: string;
  n: number;
  selectionIds: TSelectionId[];
}

export interface HcClusterRect {
  start: number;
  end: number;
  clusterId: number;
}

export interface CorrelationMatrixResult<TSelectionId = unknown> {
  variables: string[];
  cells: CorrCell<TSelectionId>[];
  hcRects: HcClusterRect[];
  method: "pearson" | "spearman";
}

// Lanczos approximation for ln(Gamma(z)), z > 0
const LANCZOS_COEFFS: readonly number[] = [
  0.99999999999980993,
  676.5203681218851,
  -1259.1392167224028,
  771.32342877765313,
  -176.61502916214059,
  12.507343278686905,
  -0.13857109526572012,
  9.9843695780195716e-6,
  1.5056327351493116e-7
];

export function logGamma(z: number): number {
  if (z <= 0 || !Number.isFinite(z)) {
    return NaN;
  }
  if (z < 0.5) {
    return Math.log(Math.PI / Math.sin(Math.PI * z)) - logGamma(1 - z);
  }
  const zm1 = z - 1;
  let x = LANCZOS_COEFFS[0];
  for (let i = 1; i < LANCZOS_COEFFS.length; i++) {
    x += LANCZOS_COEFFS[i] / (zm1 + i);
  }
  const t = zm1 + 7.5;
  return 0.5 * Math.log(2 * Math.PI) + (zm1 + 0.5) * Math.log(t) - t + Math.log(x);
}

function betaContinuedFraction(x: number, a: number, b: number): number {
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
    if (Math.abs(del - 1) < eps) {
      break;
    }
  }
  return h;
}

export function regularizedIncompleteBeta(x: number, a: number, b: number): number {
  if (!Number.isFinite(x) || !Number.isFinite(a) || !Number.isFinite(b) || a <= 0 || b <= 0) {
    return NaN;
  }
  if (x <= 0) return 0;
  if (x >= 1) return 1;
  const logBt =
    logGamma(a + b) - logGamma(a) - logGamma(b) + a * Math.log(x) + b * Math.log(1 - x);
  const bt = Math.exp(logBt);
  if (x < (a + 1) / (a + b + 2)) {
    return Math.min(1, Math.max(0, (bt * betaContinuedFraction(x, a, b)) / a));
  }
  return Math.min(1, Math.max(0, 1 - (bt * betaContinuedFraction(1 - x, b, a)) / b));
}

function correlationPValue(r: number, n: number): number {
  if (!Number.isFinite(r) || n < 3) {
    return 1;
  }
  const absR = Math.abs(r);
  if (absR >= 1 - 1e-15) {
    return 0;
  }
  const df = n - 2;
  const t2 = (r * r * df) / (1 - r * r);
  const x = df / (df + t2);
  const p = regularizedIncompleteBeta(x, df * 0.5, 0.5);
  return Number.isFinite(p) ? Math.min(1, Math.max(0, p)) : 1;
}

function starsForP(p: number): string {
  if (!Number.isFinite(p)) return "";
  if (p <= 0.001) return "***";
  if (p <= 0.01) return "**";
  if (p <= 0.05) return "*";
  return "";
}

function toRanks(values: readonly number[]): number[] {
  const n = values.length;
  const indexed = values.map((v, i) => ({ v, i }));
  indexed.sort((a, b) => a.v - b.v || a.i - b.i);
  const ranks = new Array<number>(n);
  let i = 0;
  while (i < n) {
    let j = i;
    while (j + 1 < n && indexed[j + 1].v === indexed[i].v) {
      j++;
    }
    const avgRank = (i + j) * 0.5 + 1;
    for (let k = i; k <= j; k++) {
      ranks[indexed[k].i] = avgRank;
    }
    i = j + 1;
  }
  return ranks;
}

function pearsonOfArrays(xs: readonly number[], ys: readonly number[]): number {
  const n = xs.length;
  if (n < 2) {
    return 0;
  }
  let sumX = 0;
  let sumY = 0;
  for (let i = 0; i < n; i++) {
    sumX += xs[i];
    sumY += ys[i];
  }
  const meanX = sumX / n;
  const meanY = sumY / n;
  let num = 0;
  let denX = 0;
  let denY = 0;
  for (let i = 0; i < n; i++) {
    const dx = xs[i] - meanX;
    const dy = ys[i] - meanY;
    num += dx * dy;
    denX += dx * dx;
    denY += dy * dy;
  }
  const den = Math.sqrt(denX * denY);
  if (den <= 1e-15) {
    return 0;
  }
  return Math.max(-1, Math.min(1, num / den));
}

function clampCorr(r: number): number {
  if (!Number.isFinite(r)) return 0;
  return Math.max(-1, Math.min(1, r));
}

interface HcCluster {
  leaves: number[];
  mergeOrder: number;
}

function clusterCorrelationMatrix(
  rMat: number[][],
  maxClusters: number
): { order: number[]; rects: HcClusterRect[] } {
  const m = rMat.length;
  if (m <= 1) {
    return {
      order: m === 1 ? [0] : [],
      rects: m === 1 ? [{ start: 0, end: 0, clusterId: 0 }] : []
    };
  }

  const targetK = Math.max(1, Math.min(m, Math.trunc(maxClusters)));
  const clusters: HcCluster[] = Array.from({ length: m }, (_, i) => ({
    leaves: [i],
    mergeOrder: -1
  }));

  const dist = (a: number, b: number): number => {
    const r = rMat[a]?.[b] ?? 0;
    return Math.max(0, Math.min(2, 1 - r));
  };

  let snapshotClusters: HcCluster[] | null = targetK === m ? clusters.map((c) => ({ leaves: [...c.leaves], mergeOrder: c.mergeOrder })) : null;
  let step = 0;

  while (clusters.length > 1) {
    let bestI = 0;
    let bestJ = 1;
    let bestDist = Infinity;

    for (let i = 0; i < clusters.length; i++) {
      for (let j = i + 1; j < clusters.length; j++) {
        const li = clusters[i].leaves;
        const lj = clusters[j].leaves;
        let sum = 0;
        for (let a = 0; a < li.length; a++) {
          for (let b = 0; b < lj.length; b++) {
            sum += dist(li[a], lj[b]);
          }
        }
        const avg = sum / (li.length * lj.length);
        if (avg < bestDist - 1e-12) {
          bestDist = avg;
          bestI = i;
          bestJ = j;
        }
      }
    }

    const left = clusters[bestI];
    const right = clusters[bestJ];
    // Deterministic left-right ordering by smallest original index
    const mergedLeaves =
      left.leaves[0] <= right.leaves[0]
        ? [...left.leaves, ...right.leaves]
        : [...right.leaves, ...left.leaves];

    clusters[bestI] = { leaves: mergedLeaves, mergeOrder: ++step };
    clusters.splice(bestJ, 1);

    if (clusters.length === targetK) {
      snapshotClusters = clusters.map((c) => ({
        leaves: [...c.leaves],
        mergeOrder: c.mergeOrder
      }));
    }
  }

  const order = clusters[0].leaves;
  const finalGroups = snapshotClusters ?? [{ leaves: [...order], mergeOrder: step }];

  // Order groups by their first appearance in the dendrogram leaf order
  const posByLeaf = new Map<number, number>();
  order.forEach((leaf, pos) => posByLeaf.set(leaf, pos));

  const rects: HcClusterRect[] = finalGroups
    .map((grp) => {
      const positions = grp.leaves
        .map((leaf) => posByLeaf.get(leaf) ?? 0)
        .sort((a, b) => a - b);
      return {
        start: positions[0],
        end: positions[positions.length - 1],
        clusterId: 0
      };
    })
    .sort((a, b) => a.start - b.start)
    .map((r, idx) => ({
      start: r.start,
      end: r.end,
      clusterId: idx
    }));

  return { order, rects };
}

function asNonEmptyString(value: unknown): string | null {
  if (value === null || value === undefined) return null;
  const s = String(value).trim();
  return s === "" ? null : s;
}

export function computeCorrelationMatrix<TSelectionId>(
  rows: CorrInputRow<TSelectionId>[],
  options?: { method?: "pearson" | "spearman"; maxClusters?: number }
): CorrelationMatrixResult<TSelectionId> {
  const method = options?.method ?? "pearson";
  const validRows = rows.filter(
    (r) =>
      r.x !== null &&
      r.x !== undefined &&
      asNonEmptyString(r.x) !== null &&
      typeof r.y === "number" &&
      Number.isFinite(r.y)
  );

  if (validRows.length === 0) {
    return { variables: [], cells: [], hcRects: [], method };
  }

  // Detect precomputed pair table vs tidy observation matrix
  const xVars = new Set<string>();
  const colorVars = new Set<string>();
  const labelVars = new Set<string>();
  let allInUnitInterval = true;

  for (const r of validRows) {
    const xv = asNonEmptyString(r.x);
    if (xv) xVars.add(xv);
    const cv = asNonEmptyString(r.color);
    if (cv) colorVars.add(cv);
    const lv = asNonEmptyString(r.label);
    if (lv) labelVars.add(lv);
    if ((r.y as number) < -1.0001 || (r.y as number) > 1.0001) {
      allInUnitInterval = false;
    }
  }

  const countOverlap = (a: Set<string>, b: Set<string>): number => {
    let c = 0;
    for (const k of a) {
      if (b.has(k)) c++;
    }
    return c;
  };

  const colorOverlap = colorVars.size > 0 ? countOverlap(xVars, colorVars) / Math.min(xVars.size, colorVars.size) : 0;
  const labelOverlap = labelVars.size > 0 ? countOverlap(xVars, labelVars) / Math.min(xVars.size, labelVars.size) : 0;
  const useColorAsVar2 = colorOverlap >= labelOverlap && colorVars.size > 0;
  const bestOverlap = useColorAsVar2 ? colorOverlap : labelOverlap;
  const isPairTable = allInUnitInterval && xVars.size >= 2 && bestOverlap >= 0.5;

  let rawVars: string[] = [];
  let rMat: number[][] = [];
  let pMat: number[][] = [];
  let nMat: number[][] = [];
  let selMat: TSelectionId[][][] = [];

  if (isPairTable) {
    const varList: string[] = [];
    const seenVar = new Set<string>();
    const addVar = (v: string): void => {
      if (!seenVar.has(v)) {
        seenVar.add(v);
        varList.push(v);
      }
    };
    for (const r of validRows) {
      const v1 = asNonEmptyString(r.x);
      const v2 = useColorAsVar2 ? asNonEmptyString(r.color) : asNonEmptyString(r.label);
      if (v1) addVar(v1);
      if (v2) addVar(v2);
    }
    rawVars = varList;
    const m = rawVars.length;
    const idxOf = new Map<string, number>();
    rawVars.forEach((v, i) => idxOf.set(v, i));

    rMat = Array.from({ length: m }, (_, i) =>
      Array.from({ length: m }, (_, j) => (i === j ? 1 : 0))
    );
    pMat = Array.from({ length: m }, () => Array.from({ length: m }, () => 1));
    nMat = Array.from({ length: m }, () => Array.from({ length: m }, () => 0));
    selMat = Array.from({ length: m }, () => Array.from({ length: m }, () => [] as TSelectionId[]));

    for (const r of validRows) {
      const v1 = asNonEmptyString(r.x);
      const v2 = useColorAsVar2 ? asNonEmptyString(r.color) : asNonEmptyString(r.label);
      if (!v1 || !v2) continue;
      const i = idxOf.get(v1);
      const j = idxOf.get(v2);
      if (i === undefined || j === undefined) continue;
      const val = clampCorr(r.y as number);
      rMat[i][j] = val;
      rMat[j][i] = val;
      pMat[i][j] = i === j ? 0 : 1;
      pMat[j][i] = i === j ? 0 : 1;
      selMat[i][j].push(r.selectionId);
      if (i !== j) selMat[j][i].push(r.selectionId);
    }
    for (let i = 0; i < m; i++) {
      rMat[i][i] = 1;
      pMat[i][i] = 0;
    }
  } else {
    // Tidy observation matrix: x = Variable, label = Observation ID, y = Value
    const varList: string[] = [];
    const varSet = new Set<string>();
    const obsMap = new Map<string, { values: Map<string, number>; selectionIds: TSelectionId[] }>();

    for (const r of validRows) {
      const varName = asNonEmptyString(r.x);
      if (!varName) continue;
      if (!varSet.has(varName)) {
        varSet.add(varName);
        varList.push(varName);
      }
      const obsId =
        asNonEmptyString(r.label) ??
        asNonEmptyString(r.color) ??
        `__obs_${r.rowIndex}`;
      let entry = obsMap.get(obsId);
      if (!entry) {
        entry = { values: new Map<string, number>(), selectionIds: [] };
        obsMap.set(obsId, entry);
      }
      entry.values.set(varName, r.y as number);
      entry.selectionIds.push(r.selectionId);
    }

    rawVars = varList;
    const m = rawVars.length;
    const obsEntries = Array.from(obsMap.values());

    rMat = Array.from({ length: m }, () => new Array<number>(m).fill(0));
    pMat = Array.from({ length: m }, () => new Array<number>(m).fill(1));
    nMat = Array.from({ length: m }, () => new Array<number>(m).fill(0));
    selMat = Array.from({ length: m }, () => Array.from({ length: m }, () => [] as TSelectionId[]));

    for (let i = 0; i < m; i++) {
      for (let j = i; j < m; j++) {
        const vi = rawVars[i];
        const vj = rawVars[j];
        const xs: number[] = [];
        const ys: number[] = [];
        const ids: TSelectionId[] = [];
        const seenId = new Set<TSelectionId>();

        for (const obs of obsEntries) {
          const a = obs.values.get(vi);
          const b = obs.values.get(vj);
          if (a !== undefined && b !== undefined && Number.isFinite(a) && Number.isFinite(b)) {
            xs.push(a);
            ys.push(b);
            for (const id of obs.selectionIds) {
              if (!seenId.has(id)) {
                seenId.add(id);
                ids.push(id);
              }
            }
          }
        }

        const n = xs.length;
        const rVal =
          i === j
            ? 1
            : n < 2
              ? 0
              : method === "spearman"
                ? pearsonOfArrays(toRanks(xs), toRanks(ys))
                : pearsonOfArrays(xs, ys);
        const pVal = i === j ? 0 : correlationPValue(rVal, n);

        rMat[i][j] = rVal;
        rMat[j][i] = rVal;
        pMat[i][j] = pVal;
        pMat[j][i] = pVal;
        nMat[i][j] = n;
        nMat[j][i] = n;
        selMat[i][j] = ids;
        selMat[j][i] = ids;
      }
    }
  }

  const m = rawVars.length;
  const defaultClusters = Math.max(1, Math.min(4, Math.floor(m / 2) || 1));
  const maxClusters = options?.maxClusters ?? defaultClusters;
  const { order, rects } = clusterCorrelationMatrix(rMat, maxClusters);

  const variables = order.map((idx) => rawVars[idx]);
  const cells: CorrCell<TSelectionId>[] = [];
  for (let row = 0; row < m; row++) {
    const oi = order[row];
    for (let col = 0; col < m; col++) {
      const oj = order[col];
      const rVal = rMat[oi][oj];
      const pVal = pMat[oi][oj];
      cells.push({
        row,
        col,
        rowVar: rawVars[oi],
        colVar: rawVars[oj],
        r: rVal,
        pValue: pVal,
        stars: row === col ? "" : starsForP(pVal),
        n: nMat[oi][oj],
        selectionIds: selMat[oi][oj]
      });
    }
  }

  return {
    variables,
    cells,
    hcRects: rects,
    method
  };
}
