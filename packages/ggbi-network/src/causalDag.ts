export interface CausalDagEdgeInput {
  source: string;
  target: string;
  weight?: number;
  role?: string;
}

export type CausalNodeRole =
  | "exposure"
  | "outcome"
  | "confounder"
  | "mediator"
  | "collider"
  | "node";

export interface CausalDagOptions {
  exposure?: string;
  outcome?: string;
  barycenterPasses?: number;
  padding?: number;
}

export interface CausalDagNode {
  id: string;
  layer: number;
  orderInLayer: number;
  inDegree: number;
  outDegree: number;
  role: CausalNodeRole;
  isCycleMember: boolean;
  x: number;
  y: number;
}

export interface CausalDagEdge {
  source: string;
  target: string;
  weight: number;
  role?: string;
  isBackEdge: boolean;
}

export interface CausalDagResult {
  nodes: CausalDagNode[];
  edges: CausalDagEdge[];
  layers: string[][];
  topologicalOrder: string[];
  hasCycle: boolean;
  layerCount: number;
  crossingCount: number;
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

function computeReachable(
  start: number,
  adjacency: number[][]
): Set<number> {
  const visited = new Set<number>();
  const stack: number[] = [...adjacency[start]];
  while (stack.length > 0) {
    const curr = stack.pop() as number;
    if (visited.has(curr)) continue;
    visited.add(curr);
    const nexts = adjacency[curr];
    for (let i = 0; i < nexts.length; i++) {
      if (!visited.has(nexts[i])) {
        stack.push(nexts[i]);
      }
    }
  }
  return visited;
}

function countCrossings(
  layers: number[][],
  outEdgesByNode: number[][],
  layerOf: number[]
): number {
  let crossings = 0;
  for (let l = 0; l < layers.length - 1; l++) {
    const posNext = new Map<number, number>();
    const nextLayer = layers[l + 1];
    for (let i = 0; i < nextLayer.length; i++) {
      posNext.set(nextLayer[i], i);
    }

    const pairs: Array<{ uPos: number; vPos: number }> = [];
    const currLayer = layers[l];
    for (let uPos = 0; uPos < currLayer.length; uPos++) {
      const u = currLayer[uPos];
      const targets = outEdgesByNode[u];
      for (let t = 0; t < targets.length; t++) {
        const v = targets[t];
        if (layerOf[v] === l + 1) {
          const vPos = posNext.get(v);
          if (vPos !== undefined) {
            pairs.push({ uPos, vPos });
          }
        }
      }
    }

    for (let i = 0; i < pairs.length; i++) {
      for (let j = i + 1; j < pairs.length; j++) {
        const a = pairs[i];
        const b = pairs[j];
        if ((a.uPos < b.uPos && a.vPos > b.vPos) || (a.uPos > b.uPos && a.vPos < b.vPos)) {
          crossings += 1;
        }
      }
    }
  }
  return crossings;
}

export function computeCausalDag(
  edges: readonly CausalDagEdgeInput[],
  opts: CausalDagOptions = {}
): CausalDagResult {
  const barycenterPasses = clamp(Math.floor(opts.barycenterPasses ?? 2), 0, 20);
  const padding = clamp(opts.padding ?? 0, 0, 0.45);

  const nodeSet = new Set<string>();
  const edgeMap = new Map<
    string,
    { source: string; target: string; weight: number; role?: string }
  >();

  for (let i = 0; i < edges.length; i++) {
    const raw = edges[i];
    const source = raw.source.trim();
    const target = raw.target.trim();
    if (!source || !target) continue;
    const weight = raw.weight ?? 1;
    if (!Number.isFinite(weight) || weight <= 0) continue;

    nodeSet.add(source);
    nodeSet.add(target);

    const key = `${source}\u0000${target}`;
    const existing = edgeMap.get(key);
    if (existing) {
      existing.weight += weight;
      if (existing.role === undefined && raw.role !== undefined) {
        existing.role = raw.role;
      }
    } else {
      const entry: { source: string; target: string; weight: number; role?: string } = {
        source,
        target,
        weight
      };
      if (raw.role !== undefined) {
        entry.role = raw.role;
      }
      edgeMap.set(key, entry);
    }
  }

  const nodeIds = Array.from(nodeSet).sort(compareStrings);
  const nodeCount = nodeIds.length;
  if (nodeCount === 0) {
    return {
      nodes: [],
      edges: [],
      layers: [],
      topologicalOrder: [],
      hasCycle: false,
      layerCount: 0,
      crossingCount: 0
    };
  }

  const nodeIndex = new Map<string, number>();
  for (let i = 0; i < nodeCount; i++) {
    nodeIndex.set(nodeIds[i], i);
  }

  const rawEdges = Array.from(edgeMap.values()).sort((a, b) => {
    const c = compareStrings(a.source, b.source);
    return c !== 0 ? c : compareStrings(a.target, b.target);
  });

  const outAdj: number[][] = Array.from({ length: nodeCount }, () => []);
  const inAdj: number[][] = Array.from({ length: nodeCount }, () => []);
  const inDeg = new Array<number>(nodeCount).fill(0);
  const outDeg = new Array<number>(nodeCount).fill(0);
  const isCycleMember = new Array<boolean>(nodeCount).fill(false);

  let selfLoopDetected = false;
  for (let i = 0; i < rawEdges.length; i++) {
    const e = rawEdges[i];
    const u = nodeIndex.get(e.source) as number;
    const v = nodeIndex.get(e.target) as number;
    inDeg[v] += 1;
    outDeg[u] += 1;
    if (u === v) {
      selfLoopDetected = true;
      isCycleMember[u] = true;
      continue;
    }
    outAdj[u].push(v);
    inAdj[v].push(u);
  }

  // Kahn's topological sort (strictly cycle-safe)
  const kahnInDeg = inDeg.slice();
  for (let i = 0; i < rawEdges.length; i++) {
    const e = rawEdges[i];
    if (e.source === e.target) {
      kahnInDeg[nodeIndex.get(e.source) as number] -= 1;
    }
  }

  const placed = new Array<boolean>(nodeCount).fill(false);
  const topoIndices: number[] = [];

  while (topoIndices.length < nodeCount) {
    const ready: number[] = [];
    for (let i = 0; i < nodeCount; i++) {
      if (!placed[i] && kahnInDeg[i] === 0) {
        ready.push(i);
      }
    }

    if (ready.length > 0) {
      ready.sort((a, b) => compareStrings(nodeIds[a], nodeIds[b]));
      const pick = ready[0];
      placed[pick] = true;
      topoIndices.push(pick);
      for (const next of outAdj[pick]) {
        if (!placed[next]) kahnInDeg[next] -= 1;
      }
    } else {
      // Break cycle deterministically: remaining node with smallest remaining in-degree,
      // tie-break by largest out-degree, then node id.
      let pick = -1;
      for (let i = 0; i < nodeCount; i++) {
        if (placed[i]) continue;
        isCycleMember[i] = true;
        if (pick < 0) {
          pick = i;
        } else if (kahnInDeg[i] < kahnInDeg[pick]) {
          pick = i;
        } else if (
          kahnInDeg[i] === kahnInDeg[pick] &&
          outDeg[i] > outDeg[pick]
        ) {
          pick = i;
        }
      }
      if (pick < 0) break;
      placed[pick] = true;
      topoIndices.push(pick);
      for (const next of outAdj[pick]) {
        if (!placed[next]) kahnInDeg[next] -= 1;
      }
    }
  }

  const topoPos = new Array<number>(nodeCount).fill(0);
  for (let i = 0; i < topoIndices.length; i++) {
    topoPos[topoIndices[i]] = i;
  }

  let hasCycle = selfLoopDetected;
  const dagOutAdj: number[][] = Array.from({ length: nodeCount }, () => []);
  const dagInAdj: number[][] = Array.from({ length: nodeCount }, () => []);
  const finalEdges: CausalDagEdge[] = new Array(rawEdges.length);

  for (let i = 0; i < rawEdges.length; i++) {
    const e = rawEdges[i];
    const u = nodeIndex.get(e.source) as number;
    const v = nodeIndex.get(e.target) as number;
    const isBackEdge = u === v || topoPos[u] >= topoPos[v];
    if (isBackEdge) {
      hasCycle = true;
    } else {
      dagOutAdj[u].push(v);
      dagInAdj[v].push(u);
    }
    const edgeOut: CausalDagEdge = {
      source: e.source,
      target: e.target,
      weight: e.weight,
      isBackEdge
    };
    if (e.role !== undefined) {
      edgeOut.role = e.role;
    }
    finalEdges[i] = edgeOut;
  }

  // Longest-path Sugiyama layer assignment on the acyclic backbone
  const layerOf = new Array<number>(nodeCount).fill(0);
  for (let i = 0; i < topoIndices.length; i++) {
    const v = topoIndices[i];
    let maxParentLayer = -1;
    for (const u of dagInAdj[v]) {
      if (layerOf[u] > maxParentLayer) {
        maxParentLayer = layerOf[u];
      }
    }
    layerOf[v] = maxParentLayer + 1;
  }

  const layerCount = layerOf.reduce((m, l) => (l + 1 > m ? l + 1 : m), 1);
  const layers: number[][] = Array.from({ length: layerCount }, () => []);
  for (let i = 0; i < nodeCount; i++) {
    layers[layerOf[i]].push(i);
  }
  for (let l = 0; l < layerCount; l++) {
    layers[l].sort((a, b) => compareStrings(nodeIds[a], nodeIds[b]));
  }

  // 2-pass (or configurable) barycenter crossing reduction
  const orderOf = new Array<number>(nodeCount).fill(0);
  const syncOrders = () => {
    for (let l = 0; l < layerCount; l++) {
      for (let i = 0; i < layers[l].length; i++) {
        orderOf[layers[l][i]] = i;
      }
    }
  };
  syncOrders();

  for (let pass = 0; pass < barycenterPasses; pass++) {
    const forward = pass % 2 === 0;
    if (forward) {
      for (let l = 1; l < layerCount; l++) {
        const layer = layers[l];
        const scored = layer.map((node, idx) => {
          const parents = dagInAdj[node];
          if (parents.length === 0) {
            return { node, barycenter: idx, prevIdx: idx };
          }
          let sum = 0;
          for (let p = 0; p < parents.length; p++) {
            const parent = parents[p];
            const parentLayerLen = Math.max(1, layers[layerOf[parent]].length);
            sum += (orderOf[parent] + 0.5) / parentLayerLen;
          }
          return {
            node,
            barycenter: (sum / parents.length) * layer.length,
            prevIdx: idx
          };
        });
        scored.sort((a, b) => {
          if (Math.abs(a.barycenter - b.barycenter) > 1e-12) {
            return a.barycenter - b.barycenter;
          }
          if (a.prevIdx !== b.prevIdx) return a.prevIdx - b.prevIdx;
          return compareStrings(nodeIds[a.node], nodeIds[b.node]);
        });
        layers[l] = scored.map((s) => s.node);
        syncOrders();
      }
    } else {
      for (let l = layerCount - 2; l >= 0; l--) {
        const layer = layers[l];
        const scored = layer.map((node, idx) => {
          const children = dagOutAdj[node];
          if (children.length === 0) {
            return { node, barycenter: idx, prevIdx: idx };
          }
          let sum = 0;
          for (let c = 0; c < children.length; c++) {
            const child = children[c];
            const childLayerLen = Math.max(1, layers[layerOf[child]].length);
            sum += (orderOf[child] + 0.5) / childLayerLen;
          }
          return {
            node,
            barycenter: (sum / children.length) * layer.length,
            prevIdx: idx
          };
        });
        scored.sort((a, b) => {
          if (Math.abs(a.barycenter - b.barycenter) > 1e-12) {
            return a.barycenter - b.barycenter;
          }
          if (a.prevIdx !== b.prevIdx) return a.prevIdx - b.prevIdx;
          return compareStrings(nodeIds[a.node], nodeIds[b.node]);
        });
        layers[l] = scored.map((s) => s.node);
        syncOrders();
      }
    }
  }

  const crossingCount = countCrossings(layers, dagOutAdj, layerOf);

  // Reachability on acyclic backbone for causal role inference
  const reachableFrom: Array<Set<number>> = Array.from({ length: nodeCount }, (_, i) =>
    computeReachable(i, dagOutAdj)
  );

  const exposureIdx =
    opts.exposure !== undefined ? nodeIndex.get(opts.exposure.trim()) : undefined;
  const outcomeIdx =
    opts.outcome !== undefined ? nodeIndex.get(opts.outcome.trim()) : undefined;

  const isUnshieldedCollider = (v: number): boolean => {
    const parents = inAdj[v];
    if (parents.length < 2) return false;
    for (let i = 0; i < parents.length; i++) {
      for (let j = i + 1; j < parents.length; j++) {
        const p1 = parents[i];
        const p2 = parents[j];
        const p1ToP2 = outAdj[p1].includes(p2);
        const p2ToP1 = outAdj[p2].includes(p1);
        if (!p1ToP2 && !p2ToP1) {
          return true;
        }
      }
    }
    return false;
  };

  const inferRole = (v: number): CausalNodeRole => {
    if (exposureIdx !== undefined && v === exposureIdx) return "exposure";
    if (outcomeIdx !== undefined && v === outcomeIdx) return "outcome";

    if (exposureIdx !== undefined && outcomeIdx !== undefined) {
      const reachesExposure = reachableFrom[v].has(exposureIdx);
      const reachesOutcome = reachableFrom[v].has(outcomeIdx);
      const fromExposure = reachableFrom[exposureIdx].has(v);
      const fromOutcome = reachableFrom[outcomeIdx].has(v);

      if (reachesExposure && reachesOutcome) return "confounder";
      if (fromExposure && reachesOutcome) return "mediator";
      if (fromExposure && fromOutcome) return "collider";
    }

    if (inDeg[v] === 0 && outDeg[v] >= 2) return "confounder";
    if (isUnshieldedCollider(v)) return "collider";
    if (inDeg[v] >= 1 && outDeg[v] >= 1) return "mediator";
    if (inDeg[v] === 0 && outDeg[v] === 1) return "exposure";
    if (inDeg[v] >= 1 && outDeg[v] === 0) return "outcome";
    return "node";
  };

  const span = 1 - 2 * padding;
  const nodes: CausalDagNode[] = new Array(nodeCount);
  for (let i = 0; i < nodeCount; i++) {
    const l = layerOf[i];
    const ord = orderOf[i];
    const layerLen = layers[l].length;
    const x =
      layerCount > 1
        ? clamp(padding + (l / (layerCount - 1)) * span, 0, 1)
        : 0.5;
    const y =
      layerLen > 1
        ? clamp(padding + (ord / (layerLen - 1)) * span, 0, 1)
        : 0.5;

    nodes[i] = {
      id: nodeIds[i],
      layer: l,
      orderInLayer: ord,
      inDegree: inDeg[i],
      outDegree: outDeg[i],
      role: inferRole(i),
      isCycleMember: isCycleMember[i],
      x,
      y
    };
  }

  return {
    nodes,
    edges: finalEdges,
    layers: layers.map((layer) => layer.map((idx) => nodeIds[idx])),
    topologicalOrder: topoIndices.map((idx) => nodeIds[idx]),
    hasCycle,
    layerCount,
    crossingCount
  };
}
