export interface ProjectionInputRow<TSelectionId = unknown> {
  rowIndex: number;
  x?: string | number | Date | null;
  y?: number | null;
  y2?: number | null;
  size?: number | null;
  color?: string | number | null;
  label?: string | null;
  selectionId: TSelectionId;
}

export interface ProjectedSample<TSelectionId = unknown> {
  id: string;
  label: string;
  group: string;
  pc1: number;
  pc2: number;
  selectionId: TSelectionId;
}

export interface PcaLoading {
  name: string;
  pc1: number;
  pc2: number;
}

export interface ConfidenceEllipse {
  group: string;
  cx: number;
  cy: number;
  rx: number;
  ry: number;
  angleRad: number;
  count: number;
}

export interface ProjectionResult<TSelectionId = unknown> {
  method: "pca" | "umap";
  samples: ProjectedSample<TSelectionId>[];
  loadings: PcaLoading[];
  varianceExplained: [number, number];
  ellipses: ConfidenceEllipse[];
}

const CHI2_2_95 = 5.9914645;
const MAX_PCA_FEATURES = 60;

/** Local deterministic Mulberry32 PRNG (zero external deps, zero Math.random). */
function mulberry32(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function asNumeric(v: unknown): number | null {
  if (v === null || v === undefined) return null;
  if (v instanceof Date) {
    const ms = v.getTime();
    return Number.isFinite(ms) ? ms : null;
  }
  if (typeof v === "number") {
    return Number.isFinite(v) ? v : null;
  }
  if (typeof v === "string") {
    const s = v.trim();
    if (s === "") return null;
    const n = Number(s);
    return Number.isFinite(n) ? n : null;
  }
  return null;
}

function asLabel(v: unknown): string | null {
  if (v === null || v === undefined) return null;
  const s = String(v).trim();
  return s === "" ? null : s;
}

interface FeatureMatrix<TSelectionId> {
  sampleIds: string[];
  sampleLabels: string[];
  sampleGroups: string[];
  selectionIds: TSelectionId[];
  featureNames: string[];
  data: number[][]; // [nSamples][nFeatures]
}

function buildFeatureMatrix<TSelectionId>(
  rows: ProjectionInputRow<TSelectionId>[]
): FeatureMatrix<TSelectionId> {
  if (rows.length === 0) {
    return {
      sampleIds: [],
      sampleLabels: [],
      sampleGroups: [],
      selectionIds: [],
      featureNames: [],
      data: []
    };
  }

  // Decide tidy feature table (x = categorical feature name, label = sampleId, y = value)
  // vs direct numeric rows (x, y, optional y2, size)
  const hasNonNumericX = rows.some((r) => r.x !== null && r.x !== undefined && asNumeric(r.x) === null);
  const labelCounts = new Map<string, number>();
  for (const r of rows) {
    const lbl = asLabel(r.label);
    if (lbl) labelCounts.set(lbl, (labelCounts.get(lbl) ?? 0) + 1);
  }
  const hasRepeatedLabels = Array.from(labelCounts.values()).some((c) => c >= 2);
  const isTidy = hasNonNumericX || hasRepeatedLabels;

  if (isTidy) {
    const featureNames: string[] = [];
    const featureIdx = new Map<string, number>();
    const samplesMap = new Map<
      string,
      { label: string; group: string; selectionId: TSelectionId; values: Map<number, number> }
    >();

    for (const r of rows) {
      if (typeof r.y !== "number" || !Number.isFinite(r.y)) continue;
      const fname = asLabel(r.x) ?? "Feature";
      let fi = featureIdx.get(fname);
      if (fi === undefined) {
        fi = featureNames.length;
        featureIdx.set(fname, fi);
        featureNames.push(fname);
      }
      const sid = asLabel(r.label) ?? `S${r.rowIndex + 1}`;
      let sEntry = samplesMap.get(sid);
      if (!sEntry) {
        sEntry = {
          label: sid,
          group: asLabel(r.color) ?? "All",
          selectionId: r.selectionId,
          values: new Map<number, number>()
        };
        samplesMap.set(sid, sEntry);
      } else if (sEntry.group === "All") {
        const g = asLabel(r.color);
        if (g) sEntry.group = g;
      }
      sEntry.values.set(fi, r.y);
    }

    const p = featureNames.length;
    const entries = Array.from(samplesMap.entries());
    const colMeans = new Array<number>(p).fill(0);
    const colCounts = new Array<number>(p).fill(0);
    for (const [, entry] of entries) {
      for (const [fi, val] of entry.values) {
        colMeans[fi] += val;
        colCounts[fi] += 1;
      }
    }
    for (let j = 0; j < p; j++) {
      colMeans[j] = colCounts[j] > 0 ? colMeans[j] / colCounts[j] : 0;
    }

    const data: number[][] = entries.map(([, entry]) =>
      Array.from({ length: p }, (_, j) => entry.values.get(j) ?? colMeans[j])
    );

    return {
      sampleIds: entries.map(([id]) => id),
      sampleLabels: entries.map(([, e]) => e.label),
      sampleGroups: entries.map(([, e]) => e.group),
      selectionIds: entries.map(([, e]) => e.selectionId),
      featureNames,
      data
    };
  }

  // Direct numeric rows
  const hasY2 = rows.some((r) => typeof r.y2 === "number" && Number.isFinite(r.y2));
  const hasSize = rows.some((r) => typeof r.size === "number" && Number.isFinite(r.size));
  const featureNames = ["X", "Y"];
  if (hasY2) featureNames.push("Y2");
  if (hasSize) featureNames.push("Size");

  const validRows = rows.filter(
    (r) => asNumeric(r.x) !== null && typeof r.y === "number" && Number.isFinite(r.y)
  );

  const data: number[][] = validRows.map((r) => {
    const vec = [asNumeric(r.x) as number, r.y as number];
    if (hasY2) vec.push(typeof r.y2 === "number" && Number.isFinite(r.y2) ? r.y2 : 0);
    if (hasSize) vec.push(typeof r.size === "number" && Number.isFinite(r.size) ? r.size : 0);
    return vec;
  });

  return {
    sampleIds: validRows.map((r) => asLabel(r.label) ?? `R${r.rowIndex + 1}`),
    sampleLabels: validRows.map((r) => asLabel(r.label) ?? `R${r.rowIndex + 1}`),
    sampleGroups: validRows.map((r) => asLabel(r.color) ?? "All"),
    selectionIds: validRows.map((r) => r.selectionId),
    featureNames,
    data
  };
}

function standardizeMatrix(
  data: number[][],
  featureNames: string[],
  scale: boolean
): { standardized: number[][]; keptNames: string[] } {
  const n = data.length;
  const p = featureNames.length;
  if (n === 0 || p === 0) {
    return { standardized: [], keptNames: [] };
  }

  const means = new Array<number>(p).fill(0);
  for (let i = 0; i < n; i++) {
    for (let j = 0; j < p; j++) {
      means[j] += data[i][j];
    }
  }
  for (let j = 0; j < p; j++) {
    means[j] /= n;
  }

  const vars = new Array<number>(p).fill(0);
  for (let i = 0; i < n; i++) {
    for (let j = 0; j < p; j++) {
      const d = data[i][j] - means[j];
      vars[j] += d * d;
    }
  }
  const denom = Math.max(1, n - 1);
  for (let j = 0; j < p; j++) {
    vars[j] /= denom;
  }

  // Cap features to MAX_PCA_FEATURES highest-variance columns for fast Jacobi
  let keptIdx = Array.from({ length: p }, (_, j) => j);
  if (p > MAX_PCA_FEATURES) {
    keptIdx.sort((a, b) => vars[b] - vars[a] || a - b);
    keptIdx = keptIdx.slice(0, MAX_PCA_FEATURES).sort((a, b) => a - b);
  }

  const keptNames = keptIdx.map((j) => featureNames[j]);
  const kp = keptIdx.length;
  const standardized: number[][] = Array.from({ length: n }, (_, i) => {
    const row = new Array<number>(kp);
    for (let k = 0; k < kp; k++) {
      const j = keptIdx[k];
      const centered = data[i][j] - means[j];
      const std = Math.sqrt(vars[j]);
      row[k] = scale && std > 1e-12 ? centered / std : centered;
    }
    return row;
  });

  return { standardized, keptNames };
}

/** Symmetric matrix Jacobi eigendecomposition (deterministic, descending eigenvalues). */
function jacobiEigen(mat: number[][]): { values: number[]; vectors: number[][] } {
  const n = mat.length;
  const a: number[][] = mat.map((r) => [...r]);
  const v: number[][] = Array.from({ length: n }, (_, i) =>
    Array.from({ length: n }, (_, j) => (i === j ? 1 : 0))
  );

  const maxSweeps = Math.min(80, Math.max(25, n * 10));
  const tol = 1e-12;

  for (let sweep = 0; sweep < maxSweeps; sweep++) {
    let maxOff = 0;
    let p = 0;
    let q = 1;
    for (let i = 0; i < n; i++) {
      for (let j = i + 1; j < n; j++) {
        const absVal = Math.abs(a[i][j]);
        if (absVal > maxOff) {
          maxOff = absVal;
          p = i;
          q = j;
        }
      }
    }
    if (maxOff < tol || n <= 1) {
      break;
    }

    const app = a[p][p];
    const aqq = a[q][q];
    const apq = a[p][q];
    const tau = (aqq - app) / (2 * apq);
    const t = tau >= 0 ? 1 / (tau + Math.sqrt(1 + tau * tau)) : -1 / (-tau + Math.sqrt(1 + tau * tau));
    const c = 1 / Math.sqrt(1 + t * t);
    const s = t * c;

    a[p][p] = app - t * apq;
    a[q][q] = aqq + t * apq;
    a[p][q] = 0;
    a[q][p] = 0;

    for (let k = 0; k < n; k++) {
      if (k !== p && k !== q) {
        const akp = a[k][p];
        const akq = a[k][q];
        a[k][p] = c * akp - s * akq;
        a[p][k] = a[k][p];
        a[k][q] = s * akp + c * akq;
        a[q][k] = a[k][q];
      }
    }

    for (let k = 0; k < n; k++) {
      const vkp = v[k][p];
      const vkq = v[k][q];
      v[k][p] = c * vkp - s * vkq;
      v[k][q] = s * vkp + c * vkq;
    }
  }

  const order = Array.from({ length: n }, (_, i) => i).sort(
    (i, j) => a[j][j] - a[i][i] || i - j
  );

  const values = order.map((idx) => Math.max(0, a[idx][idx]));
  const vectors: number[][] = Array.from({ length: n }, () => new Array<number>(n).fill(0));

  for (let col = 0; col < n; col++) {
    const srcCol = order[col];
    // Deterministic sign: element with largest absolute magnitude is positive
    let maxIdx = 0;
    let maxAbs = -1;
    for (let row = 0; row < n; row++) {
      const av = Math.abs(v[row][srcCol]);
      if (av > maxAbs) {
        maxAbs = av;
        maxIdx = row;
      }
    }
    const sign = v[maxIdx][srcCol] < 0 ? -1 : 1;
    for (let row = 0; row < n; row++) {
      vectors[row][col] = v[row][srcCol] * sign;
    }
  }

  return { values, vectors };
}

function computeConfidenceEllipses<TSelectionId>(
  samples: ProjectedSample<TSelectionId>[]
): ConfidenceEllipse[] {
  const groups = new Map<string, Array<{ x: number; y: number }>>();
  for (const s of samples) {
    if (!Number.isFinite(s.pc1) || !Number.isFinite(s.pc2)) continue;
    let list = groups.get(s.group);
    if (!list) {
      list = [];
      groups.set(s.group, list);
    }
    list.push({ x: s.pc1, y: s.pc2 });
  }

  const ellipses: ConfidenceEllipse[] = [];
  for (const [group, pts] of groups) {
    if (pts.length < 3) continue;
    const n = pts.length;
    let sx = 0;
    let sy = 0;
    for (const p of pts) {
      sx += p.x;
      sy += p.y;
    }
    const cx = sx / n;
    const cy = sy / n;
    let sxx = 0;
    let syy = 0;
    let sxy = 0;
    for (const p of pts) {
      const dx = p.x - cx;
      const dy = p.y - cy;
      sxx += dx * dx;
      syy += dy * dy;
      sxy += dx * dy;
    }
    const df = n - 1;
    sxx /= df;
    syy /= df;
    sxy /= df;

    const trace = sxx + syy;
    const detTerm = Math.sqrt(Math.max(0, (sxx - syy) * (sxx - syy) + 4 * sxy * sxy));
    const l1 = Math.max(0, (trace + detTerm) * 0.5);
    const l2 = Math.max(0, (trace - detTerm) * 0.5);
    const angleRad = 0.5 * Math.atan2(2 * sxy, sxx - syy);

    ellipses.push({
      group,
      cx,
      cy,
      rx: Math.sqrt(l1 * CHI2_2_95),
      ry: Math.sqrt(l2 * CHI2_2_95),
      angleRad,
      count: n
    });
  }
  return ellipses;
}

function runPcaCore<TSelectionId>(
  matrix: FeatureMatrix<TSelectionId>,
  scale: boolean
): ProjectionResult<TSelectionId> {
  const n = matrix.data.length;
  if (n === 0 || matrix.featureNames.length === 0) {
    return {
      method: "pca",
      samples: [],
      loadings: [],
      varianceExplained: [0, 0],
      ellipses: []
    };
  }

  const { standardized, keptNames } = standardizeMatrix(matrix.data, matrix.featureNames, scale);
  const p = keptNames.length;
  if (p === 1) {
    const samples: ProjectedSample<TSelectionId>[] = standardized.map((row, i) => ({
      id: matrix.sampleIds[i],
      label: matrix.sampleLabels[i],
      group: matrix.sampleGroups[i],
      pc1: row[0],
      pc2: 0,
      selectionId: matrix.selectionIds[i]
    }));
    return {
      method: "pca",
      samples,
      loadings: [{ name: keptNames[0], pc1: 1, pc2: 0 }],
      varianceExplained: [1, 0],
      ellipses: computeConfidenceEllipses(samples)
    };
  }

  // Covariance matrix p x p
  const cov: number[][] = Array.from({ length: p }, () => new Array<number>(p).fill(0));
  const denom = Math.max(1, n - 1);
  for (let i = 0; i < n; i++) {
    const row = standardized[i];
    for (let a = 0; a < p; a++) {
      for (let b = a; b < p; b++) {
        cov[a][b] += row[a] * row[b];
      }
    }
  }
  for (let a = 0; a < p; a++) {
    for (let b = a; b < p; b++) {
      const val = cov[a][b] / denom;
      cov[a][b] = val;
      cov[b][a] = val;
    }
  }

  const { values, vectors } = jacobiEigen(cov);
  const totalVar = values.reduce((acc, v) => acc + v, 0);
  const l1 = values[0] ?? 0;
  const l2 = values[1] ?? 0;
  const var1 = totalVar > 1e-15 ? l1 / totalVar : 0;
  const var2 = totalVar > 1e-15 ? l2 / totalVar : 0;

  const samples: ProjectedSample<TSelectionId>[] = standardized.map((row, i) => {
    let pc1 = 0;
    let pc2 = 0;
    for (let j = 0; j < p; j++) {
      pc1 += row[j] * vectors[j][0];
      pc2 += row[j] * (vectors[j][1] ?? 0);
    }
    return {
      id: matrix.sampleIds[i],
      label: matrix.sampleLabels[i],
      group: matrix.sampleGroups[i],
      pc1,
      pc2,
      selectionId: matrix.selectionIds[i]
    };
  });

  const s1 = scale ? Math.sqrt(Math.max(0, l1)) : 1;
  const s2 = scale ? Math.sqrt(Math.max(0, l2)) : 1;
  const loadings: PcaLoading[] = keptNames.map((name, j) => ({
    name,
    pc1: vectors[j][0] * s1,
    pc2: (vectors[j][1] ?? 0) * s2
  }));

  return {
    method: "pca",
    samples,
    loadings,
    varianceExplained: [var1, var2],
    ellipses: computeConfidenceEllipses(samples)
  };
}

export function computePcaBiplot<TSelectionId>(
  rows: ProjectionInputRow<TSelectionId>[],
  options?: { scale?: boolean }
): ProjectionResult<TSelectionId> {
  const matrix = buildFeatureMatrix(rows);
  return runPcaCore(matrix, options?.scale !== false);
}

function findCurveParams(minDist: number): { a: number; b: number } {
  // Smooth closed-form approximation matching McInnes et al. (2018) defaults
  const d = Math.max(0.01, Math.min(1, minDist));
  if (Math.abs(d - 0.1) < 0.01) {
    return { a: 1.57694346, b: 0.89506088 };
  }
  const b = 0.79 + 0.85 * Math.pow(d, 0.7);
  const a = 1.93 * Math.exp(-2.1 * d) + 0.18;
  return { a, b };
}

function clipGrad(g: number): number {
  if (g > 4) return 4;
  if (g < -4) return -4;
  return g;
}

export function computeSeededUmap<TSelectionId>(
  rows: ProjectionInputRow<TSelectionId>[],
  options?: { seed?: number; nNeighbors?: number; epochs?: number; minDist?: number }
): ProjectionResult<TSelectionId> {
  const seed = options?.seed ?? 42;
  const matrix = buildFeatureMatrix(rows);
  const n = matrix.data.length;

  if (n === 0 || matrix.featureNames.length === 0) {
    return {
      method: "umap",
      samples: [],
      loadings: [],
      varianceExplained: [0, 0],
      ellipses: []
    };
  }

  const pcaInit = runPcaCore(matrix, true);
  if (n <= 3) {
    return {
      ...pcaInit,
      method: "umap",
      loadings: []
    };
  }

  const rng = mulberry32(seed);
  const { standardized } = standardizeMatrix(matrix.data, matrix.featureNames, true);
  const p = standardized[0].length;
  const k = Math.max(2, Math.min(n - 1, Math.trunc(options?.nNeighbors ?? 15)));
  const minDist = options?.minDist ?? 0.1;
  const epochs = Math.max(
    10,
    Math.min(200, Math.trunc(options?.epochs ?? (n > 200 ? 60 : 90)))
  );
  const { a, b } = findCurveParams(minDist);

  // Pairwise squared Euclidean distances
  const knnIndices: number[][] = Array.from({ length: n }, () => []);
  const knnDists: number[][] = Array.from({ length: n }, () => []);
  const distBuf = new Array<{ j: number; d: number }>(n - 1);

  for (let i = 0; i < n; i++) {
    const ri = standardized[i];
    let pos = 0;
    for (let j = 0; j < n; j++) {
      if (i === j) continue;
      const rj = standardized[j];
      let sum = 0;
      for (let d = 0; d < p; d++) {
        const diff = ri[d] - rj[d];
        sum += diff * diff;
      }
      distBuf[pos++] = { j, d: Math.sqrt(sum) };
    }
    distBuf.sort((u, v) => u.d - v.d || u.j - v.j);
    const idxs = knnIndices[i];
    const dists = knnDists[i];
    for (let m = 0; m < k; m++) {
      idxs.push(distBuf[m].j);
      dists.push(distBuf[m].d);
    }
  }

  // Fuzzy simplicial set directed weights
  const target = Math.log2(k);
  const edgeMap = new Map<number, number>();
  const keyOf = (i: number, j: number): number => (i < j ? i * n + j : j * n + i);

  for (let i = 0; i < n; i++) {
    const dists = knnDists[i];
    const idxs = knnIndices[i];
    const rho = dists[0];
    let lo = 1e-6;
    let hi = 1e3;
    let mid = 1;
    for (let iter = 0; iter < 32; iter++) {
      mid = (lo + hi) * 0.5;
      let pSum = 0;
      for (let m = 0; m < k; m++) {
        const dm = Math.max(0, dists[m] - rho);
        pSum += Math.exp(-dm / mid);
      }
      if (Math.abs(pSum - target) < 1e-4) break;
      if (pSum > target) {
        hi = mid;
      } else {
        lo = mid;
      }
    }
    for (let m = 0; m < k; m++) {
      const j = idxs[m];
      const dm = Math.max(0, dists[m] - rho);
      const w = Math.exp(-dm / Math.max(1e-6, mid));
      const ek = keyOf(i, j);
      const prev = edgeMap.get(ek) ?? 0;
      // Fuzzy union: w1 + w2 - w1 * w2
      edgeMap.set(ek, prev + w - prev * w);
    }
  }

  const edgeSrc: number[] = [];
  const edgeDst: number[] = [];
  const edgeWeight: number[] = [];
  let maxW = 0;
  for (const [ek, w] of edgeMap) {
    if (w > 1e-4) {
      edgeSrc.push(Math.floor(ek / n));
      edgeDst.push(ek % n);
      edgeWeight.push(w);
      if (w > maxW) maxW = w;
    }
  }

  // Sort edges deterministically
  const edgeOrder = Array.from({ length: edgeSrc.length }, (_, idx) => idx).sort(
    (u, v) => edgeSrc[u] - edgeSrc[v] || edgeDst[u] - edgeDst[v]
  );
  const srcArr = edgeOrder.map((idx) => edgeSrc[idx]);
  const dstArr = edgeOrder.map((idx) => edgeDst[idx]);
  const wArr = edgeOrder.map((idx) => (maxW > 0 ? edgeWeight[idx] / maxW : 1));
  const numEdges = srcArr.length;

  // Initialize coordinates from PCA scaled into [-10, 10]
  let maxCoord = 1e-6;
  for (const s of pcaInit.samples) {
    const ax = Math.abs(s.pc1);
    const ay = Math.abs(s.pc2);
    if (ax > maxCoord) maxCoord = ax;
    if (ay > maxCoord) maxCoord = ay;
  }
  const initScale = 10 / maxCoord;
  const embX = new Float64Array(n);
  const embY = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    embX[i] = pcaInit.samples[i].pc1 * initScale + (rng() - 0.5) * 1e-3;
    embY[i] = pcaInit.samples[i].pc2 * initScale + (rng() - 0.5) * 1e-3;
  }

  // SGD optimization (deterministic with seeded Mulberry32)
  const negSampleRate = 3;
  const initAlpha = 1.0;

  for (let epoch = 0; epoch < epochs; epoch++) {
    const alpha = initAlpha * (1 - epoch / epochs);
    for (let e = 0; e < numEdges; e++) {
      if (rng() > wArr[e]) continue;
      const i = srcArr[e];
      const j = dstArr[e];

      let dx = embX[i] - embX[j];
      let dy = embY[i] - embY[j];
      const distSq = dx * dx + dy * dy;

      if (distSq > 0) {
        const gradCoeff =
          (-2 * a * b * Math.pow(distSq, b - 1)) / (1 + a * Math.pow(distSq, b));
        const gx = clipGrad(gradCoeff * dx);
        const gy = clipGrad(gradCoeff * dy);
        embX[i] += alpha * gx;
        embY[i] += alpha * gy;
        embX[j] -= alpha * gx;
        embY[j] -= alpha * gy;
      }

      for (let ns = 0; ns < negSampleRate; ns++) {
        const r = Math.floor(rng() * n);
        if (r === i) continue;
        dx = embX[i] - embX[r];
        dy = embY[i] - embY[r];
        const rDistSq = dx * dx + dy * dy;
        const gradCoeff =
          rDistSq > 0
            ? (2 * b) / ((0.001 + rDistSq) * (1 + a * Math.pow(rDistSq, b)))
            : 0;
        const gx = clipGrad(gradCoeff * dx);
        const gy = clipGrad(gradCoeff * dy);
        embX[i] += alpha * gx;
        embY[i] += alpha * gy;
      }
    }
  }

  // Center and guard finite coordinates
  let meanX = 0;
  let meanY = 0;
  for (let i = 0; i < n; i++) {
    if (!Number.isFinite(embX[i])) embX[i] = 0;
    if (!Number.isFinite(embY[i])) embY[i] = 0;
    meanX += embX[i];
    meanY += embY[i];
  }
  meanX /= n;
  meanY /= n;

  const samples: ProjectedSample<TSelectionId>[] = pcaInit.samples.map((s, i) => ({
    ...s,
    pc1: embX[i] - meanX,
    pc2: embY[i] - meanY
  }));

  return {
    method: "umap",
    samples,
    loadings: [],
    varianceExplained: [0, 0],
    ellipses: computeConfidenceEllipses(samples)
  };
}
