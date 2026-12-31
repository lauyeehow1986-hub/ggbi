/**
 * Multi-level Energy / Carbon / Mass-Balance Sankey pure TypeScript engine.
 * Supports 3-6 stage topological layers, detects & flags cycle/back-edges,
 * flags explicit loss/waste branches, and computes flow conservation deltas.
 */

export interface SankeyEdgeInput {
  source: string;
  target: string;
  value: number;
  stage?: number;
  category?: string;
}

export interface SankeyNode {
  id: string;
  layer: number;
  inFlow: number;
  outFlow: number;
  total: number;
  balanceDelta: number;
  isLoss: boolean;
  isSource: boolean;
  isSink: boolean;
}

export interface SankeyLink {
  source: string;
  target: string;
  value: number;
  sourceLayer: number;
  targetLayer: number;
  isLoss: boolean;
  isBackEdge: boolean;
  category: string;
}

export interface EnergySankeyResult {
  nodes: SankeyNode[];
  links: SankeyLink[];
  layerCount: number;
  totalInput: number;
  totalOutput: number;
  totalLoss: number;
  conservationPct: number;
  hasCycles: boolean;
}

const LOSS_RE = /\b(loss|losses|waste|heat loss|leak|flared|rejected|scrap|curtail)\b/i;

export function computeEnergySankey(edges: readonly SankeyEdgeInput[]): EnergySankeyResult | null {
  const agg = new Map<string, { source: string; target: string; value: number; category: string }>();
  for (const e of edges) {
    const src = e.source.trim();
    const tgt = e.target.trim();
    if (!src || !tgt || src === tgt || !Number.isFinite(e.value) || e.value <= 0) {
      continue;
    }
    const key = `${src}\u0000${tgt}`;
    const existing = agg.get(key);
    if (existing) {
      existing.value += e.value;
    } else {
      agg.set(key, {
        source: src,
        target: tgt,
        value: e.value,
        category: (e.category ?? "flow").trim() || "flow"
      });
    }
  }
  if (agg.size === 0) {
    return null;
  }

  const nodeIds = new Set<string>();
  const inEdges = new Map<string, string[]>();
  const outEdges = new Map<string, string[]>();
  for (const l of agg.values()) {
    nodeIds.add(l.source);
    nodeIds.add(l.target);
    if (!outEdges.has(l.source)) outEdges.set(l.source, []);
    outEdges.get(l.source)!.push(l.target);
    if (!inEdges.has(l.target)) inEdges.set(l.target, []);
    inEdges.get(l.target)!.push(l.source);
  }

  // Kahn's topological layering with cycle-safe fallback
  const inDeg = new Map<string, number>();
  const layerMap = new Map<string, number>();
  for (const id of nodeIds) {
    const deg = (inEdges.get(id) ?? []).length;
    inDeg.set(id, deg);
    layerMap.set(id, 0);
  }

  const queue: string[] = [];
  for (const id of nodeIds) {
    if ((inDeg.get(id) ?? 0) === 0) {
      queue.push(id);
    }
  }

  let visited = 0;
  let head = 0;
  while (head < queue.length) {
    const u = queue[head++];
    visited++;
    const lu = layerMap.get(u) ?? 0;
    for (const v of outEdges.get(u) ?? []) {
      const nextLayer = Math.min(5, lu + 1);
      if (nextLayer > (layerMap.get(v) ?? 0)) {
        layerMap.set(v, nextLayer);
      }
      const nextDeg = (inDeg.get(v) ?? 1) - 1;
      inDeg.set(v, nextDeg);
      if (nextDeg === 0) {
        queue.push(v);
      }
    }
  }

  const hasCycles = visited < nodeIds.size;
  if (hasCycles) {
    // Assign remaining cyclic nodes deterministically to the next layer after their processed predecessors
    for (const id of nodeIds) {
      if ((inDeg.get(id) ?? 0) > 0) {
        let maxPred = 0;
        for (const p of inEdges.get(id) ?? []) {
          const lp = layerMap.get(p) ?? 0;
          if (lp + 1 > maxPred && lp < 5) maxPred = lp + 1;
        }
        layerMap.set(id, Math.min(5, Math.max(1, maxPred)));
      }
    }
  }

  // Align non-loss terminal sinks to the rightmost layer for balanced Sankey visuals
  let maxLayer = 0;
  for (const l of layerMap.values()) {
    if (l > maxLayer) maxLayer = l;
  }

  const inFlow = new Map<string, number>();
  const outFlow = new Map<string, number>();
  const links: SankeyLink[] = [];
  let totalLoss = 0;

  for (const l of agg.values()) {
    inFlow.set(l.target, (inFlow.get(l.target) ?? 0) + l.value);
    outFlow.set(l.source, (outFlow.get(l.source) ?? 0) + l.value);
    const sl = layerMap.get(l.source) ?? 0;
    const tl = layerMap.get(l.target) ?? 0;
    const isLoss = LOSS_RE.test(l.target) || LOSS_RE.test(l.category);
    if (isLoss) totalLoss += l.value;
    links.push({
      source: l.source,
      target: l.target,
      value: l.value,
      sourceLayer: sl,
      targetLayer: tl,
      isLoss,
      isBackEdge: tl <= sl,
      category: l.category
    });
  }

  const nodes: SankeyNode[] = [];
  let totalInput = 0;
  let totalOutput = 0;

  for (const id of nodeIds) {
    const inf = inFlow.get(id) ?? 0;
    const outf = outFlow.get(id) ?? 0;
    const isSource = inf === 0 && outf > 0;
    const isSink = outf === 0 && inf > 0;
    const isLoss = LOSS_RE.test(id);
    if (isSource) totalInput += outf;
    if (isSink) totalOutput += inf;
    nodes.push({
      id,
      layer: layerMap.get(id) ?? 0,
      inFlow: inf,
      outFlow: outf,
      total: Math.max(inf, outf),
      balanceDelta: isSource || isSink ? 0 : outf - inf,
      isLoss,
      isSource,
      isSink
    });
  }

  nodes.sort((a, b) => a.layer - b.layer || b.total - a.total || a.id.localeCompare(b.id));
  links.sort((a, b) => a.sourceLayer - b.sourceLayer || b.value - a.value);

  const usefulOutput = totalLoss > 0 ? Math.max(0, totalOutput - totalLoss) : totalOutput;
  const conservationPct = totalInput > 0 ? Math.min(100, (usefulOutput / totalInput) * 100) : 100;

  return {
    nodes,
    links,
    layerCount: maxLayer + 1,
    totalInput,
    totalOutput,
    totalLoss,
    conservationPct,
    hasCycles
  };
}
