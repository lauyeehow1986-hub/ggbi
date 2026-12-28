export interface NetworkEdgeInput {
  source: string;
  target: string;
  weight?: number;
  sourceGroup?: string;
  targetGroup?: string;
}

export type NetworkLayout = "force" | "circular";

export interface NetworkGraphOptions {
  layout?: NetworkLayout;
  seed?: number;
  iterations?: number;
  directed?: boolean;
  maxCommunityIterations?: number;
  padding?: number;
}

export interface NetworkNode {
  id: string;
  group?: string;
  degree: number;
  weightedDegree: number;
  betweenness: number;
  community: number;
  x: number;
  y: number;
}

export interface NetworkEdge {
  source: string;
  target: string;
  weight: number;
}

export interface NetworkGraphResult {
  nodes: NetworkNode[];
  edges: NetworkEdge[];
  layout: NetworkLayout;
  communityCount: number;
  totalWeight: number;
  density: number;
  maxBetweenness: number;
  seed: number;
}

function createMulberry32(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function compareStrings(a: string, b: string): number {
  if (a < b) return -1;
  if (a > b) return 1;
  return 0;
}

function clamp(value: number, min: number, max: number): number {
  if (value < min) return min;
  if (value > max) return max;
  return value;
}

function computeBrandesBetweenness(
  nodeCount: number,
  adjacency: number[][],
  directed: boolean
): number[] {
  const betweenness = new Array<number>(nodeCount).fill(0);
  if (nodeCount <= 2) {
    return betweenness;
  }

  for (let s = 0; s < nodeCount; s++) {
    const stack: number[] = [];
    const predecessors: number[][] = Array.from({ length: nodeCount }, () => []);
    const sigma = new Array<number>(nodeCount).fill(0);
    const distance = new Array<number>(nodeCount).fill(-1);
    const queue: number[] = [s];
    let head = 0;

    sigma[s] = 1;
    distance[s] = 0;

    while (head < queue.length) {
      const v = queue[head++];
      stack.push(v);
      const nextDist = distance[v] + 1;
      const neighbors = adjacency[v];
      for (let i = 0; i < neighbors.length; i++) {
        const w = neighbors[i];
        if (distance[w] < 0) {
          queue.push(w);
          distance[w] = nextDist;
        }
        if (distance[w] === nextDist) {
          sigma[w] += sigma[v];
          predecessors[w].push(v);
        }
      }
    }

    const delta = new Array<number>(nodeCount).fill(0);
    while (stack.length > 0) {
      const w = stack.pop() as number;
      const preds = predecessors[w];
      const coeff = (1 + delta[w]) / sigma[w];
      for (let i = 0; i < preds.length; i++) {
        const v = preds[i];
        delta[v] += sigma[v] * coeff;
      }
      if (w !== s) {
        betweenness[w] += delta[w];
      }
    }
  }

  const norm = directed
    ? (nodeCount - 1) * (nodeCount - 2)
    : ((nodeCount - 1) * (nodeCount - 2)) / 2;

  const divisor = directed ? norm : 2 * norm;
  for (let i = 0; i < nodeCount; i++) {
    betweenness[i] = divisor > 0 ? betweenness[i] / divisor : 0;
  }

  return betweenness;
}

function detectCommunitiesLabelPropagation(
  nodeCount: number,
  weightedAdj: Array<Array<{ neighbor: number; weight: number }>>,
  rng: () => number,
  maxIterations: number
): { labels: number[]; communityCount: number } {
  const labels = Array.from({ length: nodeCount }, (_, i) => i);
  const order = Array.from({ length: nodeCount }, (_, i) => i);

  for (let iter = 0; iter < maxIterations; iter++) {
    // Deterministic Fisher-Yates shuffle
    for (let i = nodeCount - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      const tmp = order[i];
      order[i] = order[j];
      order[j] = tmp;
    }

    let changed = false;
    for (let k = 0; k < nodeCount; k++) {
      const u = order[k];
      const neighbors = weightedAdj[u];
      if (neighbors.length === 0) continue;

      const labelWeights = new Map<number, number>();
      for (let i = 0; i < neighbors.length; i++) {
        const nb = neighbors[i];
        const lbl = labels[nb.neighbor];
        labelWeights.set(lbl, (labelWeights.get(lbl) ?? 0) + nb.weight);
      }

      let bestLabel = labels[u];
      let bestWeight = -1;
      for (const [lbl, w] of labelWeights) {
        if (w > bestWeight || (w === bestWeight && lbl < bestLabel)) {
          bestWeight = w;
          bestLabel = lbl;
        }
      }

      if (bestLabel !== labels[u]) {
        labels[u] = bestLabel;
        changed = true;
      }
    }

    if (!changed) break;
  }

  const remap = new Map<number, number>();
  let nextId = 0;
  for (let i = 0; i < nodeCount; i++) {
    const raw = labels[i];
    let mapped = remap.get(raw);
    if (mapped === undefined) {
      mapped = nextId++;
      remap.set(raw, mapped);
    }
    labels[i] = mapped;
  }

  return { labels, communityCount: nextId };
}

function normalizeCoordinates(
  xs: number[],
  ys: number[],
  padding: number
): void {
  const n = xs.length;
  if (n === 0) return;

  const spanTarget = 1 - 2 * padding;
  if (n === 1) {
    xs[0] = 0.5;
    ys[0] = 0.5;
    return;
  }

  let minX = xs[0];
  let maxX = xs[0];
  let minY = ys[0];
  let maxY = ys[0];
  for (let i = 1; i < n; i++) {
    if (xs[i] < minX) minX = xs[i];
    if (xs[i] > maxX) maxX = xs[i];
    if (ys[i] < minY) minY = ys[i];
    if (ys[i] > maxY) maxY = ys[i];
  }

  const rangeX = maxX - minX;
  const rangeY = maxY - minY;

  for (let i = 0; i < n; i++) {
    xs[i] =
      rangeX > 1e-12
        ? clamp(padding + ((xs[i] - minX) / rangeX) * spanTarget, 0, 1)
        : 0.5;
    ys[i] =
      rangeY > 1e-12
        ? clamp(padding + ((ys[i] - minY) / rangeY) * spanTarget, 0, 1)
        : 0.5;
  }
}

function computeForceLayout(
  nodeCount: number,
  edgeIndices: Array<{ u: number; v: number; weight: number }>,
  rng: () => number,
  iterations: number,
  padding: number
): { xs: number[]; ys: number[] } {
  const xs = new Array<number>(nodeCount);
  const ys = new Array<number>(nodeCount);

  if (nodeCount === 0) return { xs, ys };
  if (nodeCount === 1) {
    xs[0] = 0.5;
    ys[0] = 0.5;
    return { xs, ys };
  }

  for (let i = 0; i < nodeCount; i++) {
    xs[i] = (rng() * 2 - 1) * 0.9;
    ys[i] = (rng() * 2 - 1) * 0.9;
  }

  const area = 4.0;
  const k = Math.sqrt(area / nodeCount);
  const kSq = k * k;
  const initialTemp = 0.5;
  const dispX = new Array<number>(nodeCount);
  const dispY = new Array<number>(nodeCount);

  for (let iter = 0; iter < iterations; iter++) {
    const temp = initialTemp * (1 - iter / iterations);
    dispX.fill(0);
    dispY.fill(0);

    // Pairwise Fruchterman-Reingold repulsion
    for (let i = 0; i < nodeCount; i++) {
      for (let j = i + 1; j < nodeCount; j++) {
        let dx = xs[i] - xs[j];
        let dy = ys[i] - ys[j];
        let distSq = dx * dx + dy * dy;
        if (distSq < 1e-10) {
          const angle = rng() * Math.PI * 2;
          dx = Math.cos(angle) * 1e-3;
          dy = Math.sin(angle) * 1e-3;
          distSq = dx * dx + dy * dy;
        }
        const dist = Math.sqrt(distSq);
        const force = kSq / dist;
        const fx = (dx / dist) * force;
        const fy = (dy / dist) * force;
        dispX[i] += fx;
        dispY[i] += fy;
        dispX[j] -= fx;
        dispY[j] -= fy;
      }
    }

    // Edge attraction weighted by sqrt(weight)
    for (let e = 0; e < edgeIndices.length; e++) {
      const { u, v, weight } = edgeIndices[e];
      if (u === v) continue;
      const dx = xs[u] - xs[v];
      const dy = ys[u] - ys[v];
      const dist = Math.sqrt(dx * dx + dy * dy);
      if (dist < 1e-9) continue;
      const wScale = Math.min(4, Math.sqrt(weight));
      const force = ((dist * dist) / k) * wScale;
      const fx = (dx / dist) * force;
      const fy = (dy / dist) * force;
      dispX[u] -= fx;
      dispY[u] -= fy;
      dispX[v] += fx;
      dispY[v] += fy;
    }

    // Gentle centering gravity to keep disconnected components coherent
    const gravity = 0.05 * k;
    for (let i = 0; i < nodeCount; i++) {
      dispX[i] -= xs[i] * gravity;
      dispY[i] -= ys[i] * gravity;
    }

    // Apply clamped displacements with cooling schedule
    const maxStep = Math.max(temp, 1e-4);
    for (let i = 0; i < nodeCount; i++) {
      const dLen = Math.sqrt(dispX[i] * dispX[i] + dispY[i] * dispY[i]);
      if (dLen > 1e-12) {
        const step = Math.min(dLen, maxStep);
        xs[i] += (dispX[i] / dLen) * step;
        ys[i] += (dispY[i] / dLen) * step;
      }
    }
  }

  normalizeCoordinates(xs, ys, padding);
  return { xs, ys };
}

function computeCircularLayout(
  nodeCount: number,
  padding: number
): { xs: number[]; ys: number[] } {
  const xs = new Array<number>(nodeCount);
  const ys = new Array<number>(nodeCount);

  if (nodeCount === 0) return { xs, ys };
  if (nodeCount === 1) {
    xs[0] = 0.5;
    ys[0] = 0.5;
    return { xs, ys };
  }

  const radius = Math.max(0.05, 0.5 - padding);
  for (let i = 0; i < nodeCount; i++) {
    const angle = (2 * Math.PI * i) / nodeCount - Math.PI / 2;
    xs[i] = clamp(0.5 + Math.cos(angle) * radius, 0, 1);
    ys[i] = clamp(0.5 + Math.sin(angle) * radius, 0, 1);
  }
  return { xs, ys };
}

export function computeNetworkGraph(
  edges: readonly NetworkEdgeInput[],
  opts: NetworkGraphOptions = {}
): NetworkGraphResult {
  const layout: NetworkLayout = opts.layout ?? "force";
  const seed = opts.seed ?? 42;
  const iterations = clamp(Math.floor(opts.iterations ?? 150), 1, 2000);
  const directed = opts.directed ?? false;
  const maxCommunityIterations = clamp(
    Math.floor(opts.maxCommunityIterations ?? 50),
    1,
    500
  );
  const padding = clamp(opts.padding ?? 0, 0, 0.45);

  const nodeGroups = new Map<string, string | undefined>();
  const edgeMap = new Map<string, { source: string; target: string; weight: number }>();

  for (let i = 0; i < edges.length; i++) {
    const raw = edges[i];
    const source = raw.source.trim();
    const target = raw.target.trim();
    if (!source || !target) continue;

    const weight = raw.weight ?? 1;
    if (!Number.isFinite(weight) || weight <= 0) continue;

    if (!nodeGroups.has(source)) {
      nodeGroups.set(source, raw.sourceGroup);
    } else if (nodeGroups.get(source) === undefined && raw.sourceGroup !== undefined) {
      nodeGroups.set(source, raw.sourceGroup);
    }

    if (!nodeGroups.has(target)) {
      nodeGroups.set(target, raw.targetGroup);
    } else if (nodeGroups.get(target) === undefined && raw.targetGroup !== undefined) {
      nodeGroups.set(target, raw.targetGroup);
    }

    let edgeSource = source;
    let edgeTarget = target;
    if (!directed && compareStrings(edgeSource, edgeTarget) > 0) {
      edgeSource = target;
      edgeTarget = source;
    }

    const key = `${edgeSource}\u0000${edgeTarget}`;
    const existing = edgeMap.get(key);
    if (existing) {
      existing.weight += weight;
    } else {
      edgeMap.set(key, { source: edgeSource, target: edgeTarget, weight });
    }
  }

  const nodeIds = Array.from(nodeGroups.keys()).sort(compareStrings);
  const nodeCount = nodeIds.length;
  const nodeIndex = new Map<string, number>();
  for (let i = 0; i < nodeCount; i++) {
    nodeIndex.set(nodeIds[i], i);
  }

  const normalizedEdges: NetworkEdge[] = Array.from(edgeMap.values()).sort((a, b) => {
    const c = compareStrings(a.source, b.source);
    return c !== 0 ? c : compareStrings(a.target, b.target);
  });

  const degrees = new Array<number>(nodeCount).fill(0);
  const weightedDegrees = new Array<number>(nodeCount).fill(0);
  const brandesAdj: number[][] = Array.from({ length: nodeCount }, () => []);
  const undirectedWeightedAdj: Array<Array<{ neighbor: number; weight: number }>> =
    Array.from({ length: nodeCount }, () => []);
  const edgeIndices: Array<{ u: number; v: number; weight: number }> = [];

  let totalWeight = 0;
  let simpleEdgeCount = 0;

  for (let i = 0; i < normalizedEdges.length; i++) {
    const e = normalizedEdges[i];
    const u = nodeIndex.get(e.source) as number;
    const v = nodeIndex.get(e.target) as number;
    totalWeight += e.weight;
    edgeIndices.push({ u, v, weight: e.weight });

    if (u === v) {
      degrees[u] += 1;
      weightedDegrees[u] += e.weight;
      continue;
    }

    simpleEdgeCount += 1;
    degrees[u] += 1;
    degrees[v] += 1;
    weightedDegrees[u] += e.weight;
    weightedDegrees[v] += e.weight;

    if (directed) {
      brandesAdj[u].push(v);
    } else {
      brandesAdj[u].push(v);
      brandesAdj[v].push(u);
    }

    undirectedWeightedAdj[u].push({ neighbor: v, weight: e.weight });
    undirectedWeightedAdj[v].push({ neighbor: u, weight: e.weight });
  }

  const betweenness = computeBrandesBetweenness(nodeCount, brandesAdj, directed);
  const rngCommunity = createMulberry32(seed ^ 0x9e3779b9);
  const { labels: communities, communityCount } = detectCommunitiesLabelPropagation(
    nodeCount,
    undirectedWeightedAdj,
    rngCommunity,
    maxCommunityIterations
  );

  const rngLayout = createMulberry32(seed);
  const coords =
    layout === "circular"
      ? computeCircularLayout(nodeCount, padding)
      : computeForceLayout(nodeCount, edgeIndices, rngLayout, iterations, padding);

  let maxBetweenness = 0;
  const nodes: NetworkNode[] = new Array(nodeCount);
  for (let i = 0; i < nodeCount; i++) {
    const b = betweenness[i];
    if (b > maxBetweenness) maxBetweenness = b;
    const node: NetworkNode = {
      id: nodeIds[i],
      degree: degrees[i],
      weightedDegree: weightedDegrees[i],
      betweenness: b,
      community: communities[i],
      x: coords.xs[i],
      y: coords.ys[i]
    };
    const grp = nodeGroups.get(nodeIds[i]);
    if (grp !== undefined) {
      node.group = grp;
    }
    nodes[i] = node;
  }

  const maxPossibleEdges = directed
    ? nodeCount * (nodeCount - 1)
    : (nodeCount * (nodeCount - 1)) / 2;
  const density = maxPossibleEdges > 0 ? simpleEdgeCount / maxPossibleEdges : 0;

  return {
    nodes,
    edges: normalizedEdges,
    layout,
    communityCount,
    totalWeight,
    density,
    maxBetweenness,
    seed
  };
}
