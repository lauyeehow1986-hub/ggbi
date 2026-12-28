/**
 * Process Mining Directly-Follows Graph (DFG) Engine.
 * Pure TypeScript, zero dependencies, deterministic, CSP-safe.
 */

export interface EventLogRow {
  caseId: string;
  activity: string;
  timestamp: number;
  resource?: string | null;
}

export interface ProcessMiningEdgeInput {
  source: string;
  target: string;
  count: number;
  avgDuration?: number;
}

export interface ProcessMiningNode {
  id: string;
  label: string;
  count: number;
  caseCount: number;
  inCount: number;
  outCount: number;
  startCount: number;
  endCount: number;
  isStart: boolean;
  isEnd: boolean;
  isHappyPath: boolean;
  resources: string[];
  layer: number;
  order: number;
  nx: number;
  ny: number;
}

export interface ProcessMiningEdge {
  source: string;
  target: string;
  count: number;
  meanDuration: number;
  medianDuration: number;
  minDuration: number;
  maxDuration: number;
  totalDuration: number;
  hasDuration: boolean;
  isSelfLoop: boolean;
  isHappyPath: boolean;
  isBackEdge: boolean;
}

export interface ProcessMiningVariant {
  id: string;
  activities: string[];
  count: number;
  share: number;
  avgCaseDuration: number;
  medianCaseDuration: number;
}

export interface ProcessMiningDfgResult {
  nodes: ProcessMiningNode[];
  edges: ProcessMiningEdge[];
  startActivities: Array<{ activity: string; count: number }>;
  endActivities: Array<{ activity: string; count: number }>;
  variants: ProcessMiningVariant[];
  happyPath: ProcessMiningVariant | null;
  variantCount: number;
  caseCount: number;
  eventCount: number;
  totalTransitions: number;
  maxLayer: number;
}

function compareStrings(a: string, b: string): number {
  if (a < b) return -1;
  if (a > b) return 1;
  return 0;
}

function computeMedian(values: readonly number[]): number {
  if (values.length === 0) return 0;
  const sorted = values.slice().sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  if (sorted.length % 2 === 1) {
    return sorted[mid];
  }
  return (sorted[mid - 1] + sorted[mid]) / 2;
}

interface InternalEdgeStats {
  source: string;
  target: string;
  count: number;
  durations: number[];
  weightedDurationSum: number;
  weightedDurationWeight: number;
  hasDuration: boolean;
  minDuration: number;
  maxDuration: number;
  totalDuration: number;
}

function buildEdgeKey(source: string, target: string): string {
  return JSON.stringify([source, target]);
}

function emptyDfgResult(): ProcessMiningDfgResult {
  return {
    nodes: [],
    edges: [],
    startActivities: [],
    endActivities: [],
    variants: [],
    happyPath: null,
    variantCount: 0,
    caseCount: 0,
    eventCount: 0,
    totalTransitions: 0,
    maxLayer: 0
  };
}

interface LayoutAssignment {
  layer: number;
  order: number;
  nx: number;
  ny: number;
}

/**
 * Deterministic cycle-safe layered horizontal rank layout.
 * Identifies back-edges via deterministic DFS from prioritized roots, then
 * computes longest-path topological layers on the resulting DAG.
 */
function computeLayeredLayout(
  nodeIds: readonly string[],
  edgePairs: readonly { source: string; target: string; count: number }[],
  nodeWeight: ReadonlyMap<string, number>,
  startWeights: ReadonlyMap<string, number>
): {
  layout: Map<string, LayoutAssignment>;
  backEdges: Set<string>;
  maxLayer: number;
} {
  const adj = new Map<string, Array<{ target: string; count: number }>>();
  const inDegreeNonSelf = new Map<string, number>();

  for (let i = 0; i < nodeIds.length; i += 1) {
    const id = nodeIds[i];
    adj.set(id, []);
    inDegreeNonSelf.set(id, 0);
  }

  for (let i = 0; i < edgePairs.length; i += 1) {
    const e = edgePairs[i];
    if (e.source === e.target) continue;
    const list = adj.get(e.source);
    if (!list) continue;
    list.push({ target: e.target, count: e.count });
    inDegreeNonSelf.set(e.target, (inDegreeNonSelf.get(e.target) ?? 0) + 1);
  }

  for (const list of adj.values()) {
    list.sort((a, b) => {
      if (b.count !== a.count) return b.count - a.count;
      return compareStrings(a.target, b.target);
    });
  }

  // Prioritize explicit start activities, then zero in-degree roots, then remaining nodes.
  const dfsOrder = nodeIds.slice().sort((a, b) => {
    const sa = startWeights.get(a) ?? 0;
    const sb = startWeights.get(b) ?? 0;
    if (sb !== sa) return sb - sa;
    const ia = inDegreeNonSelf.get(a) ?? 0;
    const ib = inDegreeNonSelf.get(b) ?? 0;
    if ((ia === 0) !== (ib === 0)) return ia === 0 ? -1 : 1;
    const wa = nodeWeight.get(a) ?? 0;
    const wb = nodeWeight.get(b) ?? 0;
    if (wb !== wa) return wb - wa;
    return compareStrings(a, b);
  });

  // 0 = unvisited, 1 = on recursion stack, 2 = finished
  const color = new Map<string, number>();
  for (let i = 0; i < nodeIds.length; i += 1) {
    color.set(nodeIds[i], 0);
  }
  const backEdges = new Set<string>();

  function dfs(root: string): void {
    // Iterative DFS with explicit frame indices to avoid stack overflows on deep graphs.
    const stack: Array<{ node: string; nextIdx: number }> = [{ node: root, nextIdx: 0 }];
    color.set(root, 1);

    while (stack.length > 0) {
      const top = stack[stack.length - 1];
      const neighbors = adj.get(top.node) ?? [];
      if (top.nextIdx >= neighbors.length) {
        color.set(top.node, 2);
        stack.pop();
        continue;
      }
      const next = neighbors[top.nextIdx].target;
      top.nextIdx += 1;
      const nextColor = color.get(next) ?? 0;
      if (nextColor === 1) {
        backEdges.add(buildEdgeKey(top.node, next));
      } else if (nextColor === 0) {
        color.set(next, 1);
        stack.push({ node: next, nextIdx: 0 });
      }
    }
  }

  for (let i = 0; i < dfsOrder.length; i += 1) {
    const id = dfsOrder[i];
    if ((color.get(id) ?? 0) === 0) {
      dfs(id);
    }
  }

  // Build DAG (non-self, non-back edges) and compute longest-path ranks via Kahn's algorithm.
  const dagAdj = new Map<string, string[]>();
  const dagInDeg = new Map<string, number>();
  const layerMap = new Map<string, number>();

  for (let i = 0; i < nodeIds.length; i += 1) {
    const id = nodeIds[i];
    dagAdj.set(id, []);
    dagInDeg.set(id, 0);
    layerMap.set(id, 0);
  }

  for (let i = 0; i < edgePairs.length; i += 1) {
    const e = edgePairs[i];
    if (e.source === e.target) continue;
    if (backEdges.has(buildEdgeKey(e.source, e.target))) continue;
    dagAdj.get(e.source)?.push(e.target);
    dagInDeg.set(e.target, (dagInDeg.get(e.target) ?? 0) + 1);
  }

  const ready: string[] = [];
  for (let i = 0; i < nodeIds.length; i += 1) {
    const id = nodeIds[i];
    if ((dagInDeg.get(id) ?? 0) === 0) {
      ready.push(id);
    }
  }
  ready.sort(compareStrings);

  let queueIdx = 0;
  while (queueIdx < ready.length) {
    const u = ready[queueIdx];
    queueIdx += 1;
    const uLayer = layerMap.get(u) ?? 0;
    const neighbors = dagAdj.get(u) ?? [];
    for (let i = 0; i < neighbors.length; i += 1) {
      const v = neighbors[i];
      const nextLayer = uLayer + 1;
      if (nextLayer > (layerMap.get(v) ?? 0)) {
        layerMap.set(v, nextLayer);
      }
      const rem = (dagInDeg.get(v) ?? 1) - 1;
      dagInDeg.set(v, rem);
      if (rem === 0) {
        ready.push(v);
      }
    }
  }

  // Group nodes by layer and assign deterministic ordering & normalized [0, 1] coords.
  const layerBuckets = new Map<number, string[]>();
  let maxLayer = 0;
  for (let i = 0; i < nodeIds.length; i += 1) {
    const id = nodeIds[i];
    const layer = layerMap.get(id) ?? 0;
    if (layer > maxLayer) maxLayer = layer;
    const bucket = layerBuckets.get(layer);
    if (bucket) {
      bucket.push(id);
    } else {
      layerBuckets.set(layer, [id]);
    }
  }

  const layout = new Map<string, LayoutAssignment>();
  for (const [layer, bucket] of layerBuckets.entries()) {
    bucket.sort((a, b) => {
      const wa = nodeWeight.get(a) ?? 0;
      const wb = nodeWeight.get(b) ?? 0;
      if (wb !== wa) return wb - wa;
      return compareStrings(a, b);
    });
    const nx = maxLayer === 0 ? 0.5 : layer / maxLayer;
    const count = bucket.length;
    for (let order = 0; order < count; order += 1) {
      const ny = count === 1 ? 0.5 : (order + 0.5) / count;
      layout.set(bucket[order], { layer, order, nx, ny });
    }
  }

  return { layout, backEdges, maxLayer };
}

/**
 * Computes a Directly-Follows Graph (DFG) from raw event log rows.
 * Sorts events per case by timestamp, computes transition frequencies,
 * mean/median durations, variants, happy path, and deterministic layered ranks.
 */
export function computeProcessMiningDfg(
  events: readonly EventLogRow[]
): ProcessMiningDfgResult {
  const caseEvents = new Map<
    string,
    Array<{ activity: string; timestamp: number; resource: string | null; index: number }>
  >();

  let validEventCount = 0;
  for (let i = 0; i < events.length; i += 1) {
    const row = events[i];
    if (!row || typeof row.caseId !== "string" || typeof row.activity !== "string") {
      continue;
    }
    const caseId = row.caseId.trim();
    const activity = row.activity.trim();
    if (caseId.length === 0 || activity.length === 0 || !Number.isFinite(row.timestamp)) {
      continue;
    }
    const resource =
      typeof row.resource === "string" && row.resource.trim().length > 0
        ? row.resource.trim()
        : null;
    const list = caseEvents.get(caseId);
    const entry = { activity, timestamp: row.timestamp, resource, index: i };
    if (list) {
      list.push(entry);
    } else {
      caseEvents.set(caseId, [entry]);
    }
    validEventCount += 1;
  }

  if (validEventCount === 0) {
    return emptyDfgResult();
  }

  const nodeCount = new Map<string, number>();
  const nodeCases = new Map<string, Set<string>>();
  const nodeIn = new Map<string, number>();
  const nodeOut = new Map<string, number>();
  const nodeResources = new Map<string, Set<string>>();
  const startCounts = new Map<string, number>();
  const endCounts = new Map<string, number>();
  const edgeStatsMap = new Map<string, InternalEdgeStats>();
  const variantMap = new Map<string, { activities: string[]; count: number; durations: number[] }>();

  let totalTransitions = 0;

  const caseIds = Array.from(caseEvents.keys()).sort(compareStrings);
  for (let c = 0; c < caseIds.length; c += 1) {
    const caseId = caseIds[c];
    const trace = caseEvents.get(caseId)!;
    trace.sort((a, b) => {
      if (a.timestamp !== b.timestamp) return a.timestamp - b.timestamp;
      if (a.index !== b.index) return a.index - b.index;
      return compareStrings(a.activity, b.activity);
    });

    const activities: string[] = [];
    for (let i = 0; i < trace.length; i += 1) {
      const ev = trace[i];
      activities.push(ev.activity);
      nodeCount.set(ev.activity, (nodeCount.get(ev.activity) ?? 0) + 1);
      let cSet = nodeCases.get(ev.activity);
      if (!cSet) {
        cSet = new Set<string>();
        nodeCases.set(ev.activity, cSet);
      }
      cSet.add(caseId);
      if (ev.resource !== null) {
        let rSet = nodeResources.get(ev.activity);
        if (!rSet) {
          rSet = new Set<string>();
          nodeResources.set(ev.activity, rSet);
        }
        rSet.add(ev.resource);
      }

      if (i > 0) {
        const prev = trace[i - 1];
        const duration = Math.max(0, ev.timestamp - prev.timestamp);
        const key = buildEdgeKey(prev.activity, ev.activity);
        let st = edgeStatsMap.get(key);
        if (!st) {
          st = {
            source: prev.activity,
            target: ev.activity,
            count: 0,
            durations: [],
            weightedDurationSum: 0,
            weightedDurationWeight: 0,
            hasDuration: true,
            minDuration: duration,
            maxDuration: duration,
            totalDuration: 0
          };
          edgeStatsMap.set(key, st);
        }
        st.count += 1;
        st.durations.push(duration);
        st.totalDuration += duration;
        if (duration < st.minDuration) st.minDuration = duration;
        if (duration > st.maxDuration) st.maxDuration = duration;

        nodeOut.set(prev.activity, (nodeOut.get(prev.activity) ?? 0) + 1);
        nodeIn.set(ev.activity, (nodeIn.get(ev.activity) ?? 0) + 1);
        totalTransitions += 1;
      }
    }

    const firstAct = activities[0];
    const lastAct = activities[activities.length - 1];
    startCounts.set(firstAct, (startCounts.get(firstAct) ?? 0) + 1);
    endCounts.set(lastAct, (endCounts.get(lastAct) ?? 0) + 1);

    const caseDuration = Math.max(0, trace[trace.length - 1].timestamp - trace[0].timestamp);
    const vKey = JSON.stringify(activities);
    let variant = variantMap.get(vKey);
    if (!variant) {
      variant = { activities, count: 0, durations: [] };
      variantMap.set(vKey, variant);
    }
    variant.count += 1;
    variant.durations.push(caseDuration);
  }

  const caseCount = caseIds.length;
  const variants: ProcessMiningVariant[] = Array.from(variantMap.entries())
    .map(([id, v]) => {
      let sum = 0;
      for (let i = 0; i < v.durations.length; i += 1) {
        sum += v.durations[i];
      }
      return {
        id,
        activities: v.activities,
        count: v.count,
        share: v.count / caseCount,
        avgCaseDuration: v.durations.length > 0 ? sum / v.durations.length : 0,
        medianCaseDuration: computeMedian(v.durations)
      };
    })
    .sort((a, b) => {
      if (b.count !== a.count) return b.count - a.count;
      return compareStrings(a.id, b.id);
    });

  const happyPath = variants.length > 0 ? variants[0] : null;
  const happyNodeSet = new Set<string>();
  const happyEdgeSet = new Set<string>();
  if (happyPath) {
    for (let i = 0; i < happyPath.activities.length; i += 1) {
      happyNodeSet.add(happyPath.activities[i]);
      if (i > 0) {
        happyEdgeSet.add(buildEdgeKey(happyPath.activities[i - 1], happyPath.activities[i]));
      }
    }
  }

  const nodeIds = Array.from(nodeCount.keys()).sort(compareStrings);
  const edgeList = Array.from(edgeStatsMap.values()).sort((a, b) => {
    if (b.count !== a.count) return b.count - a.count;
    const sc = compareStrings(a.source, b.source);
    return sc !== 0 ? sc : compareStrings(a.target, b.target);
  });

  const { layout, backEdges, maxLayer } = computeLayeredLayout(
    nodeIds,
    edgeList,
    nodeCount,
    startCounts
  );

  const nodes: ProcessMiningNode[] = nodeIds
    .map((id) => {
      const pos = layout.get(id)!;
      const sc = startCounts.get(id) ?? 0;
      const ec = endCounts.get(id) ?? 0;
      const resources = nodeResources.get(id);
      return {
        id,
        label: id,
        count: nodeCount.get(id) ?? 0,
        caseCount: nodeCases.get(id)?.size ?? 0,
        inCount: nodeIn.get(id) ?? 0,
        outCount: nodeOut.get(id) ?? 0,
        startCount: sc,
        endCount: ec,
        isStart: sc > 0,
        isEnd: ec > 0,
        isHappyPath: happyNodeSet.has(id),
        resources: resources ? Array.from(resources).sort(compareStrings) : [],
        layer: pos.layer,
        order: pos.order,
        nx: pos.nx,
        ny: pos.ny
      };
    })
    .sort((a, b) => {
      if (a.layer !== b.layer) return a.layer - b.layer;
      if (a.order !== b.order) return a.order - b.order;
      return compareStrings(a.id, b.id);
    });

  const edges: ProcessMiningEdge[] = edgeList.map((st) => {
    const key = buildEdgeKey(st.source, st.target);
    const meanDuration = st.count > 0 ? st.totalDuration / st.count : 0;
    return {
      source: st.source,
      target: st.target,
      count: st.count,
      meanDuration,
      medianDuration: computeMedian(st.durations),
      minDuration: st.minDuration,
      maxDuration: st.maxDuration,
      totalDuration: st.totalDuration,
      hasDuration: true,
      isSelfLoop: st.source === st.target,
      isHappyPath: happyEdgeSet.has(key),
      isBackEdge: backEdges.has(key)
    };
  });

  const startActivities = Array.from(startCounts.entries())
    .map(([activity, count]) => ({ activity, count }))
    .sort((a, b) => (b.count !== a.count ? b.count - a.count : compareStrings(a.activity, b.activity)));

  const endActivities = Array.from(endCounts.entries())
    .map(([activity, count]) => ({ activity, count }))
    .sort((a, b) => (b.count !== a.count ? b.count - a.count : compareStrings(a.activity, b.activity)));

  return {
    nodes,
    edges,
    startActivities,
    endActivities,
    variants,
    happyPath,
    variantCount: variants.length,
    caseCount,
    eventCount: validEventCount,
    totalTransitions,
    maxLayer
  };
}

/**
 * Computes a Directly-Follows Graph (DFG) from pre-aggregated direct edges.
 * Aggregates duplicate edges, infers start/end nodes from flow topology,
 * derives a greedy cycle-safe happy path, and assigns deterministic layered ranks.
 * Note: Because individual case traces are absent, `variants` is empty and `variantCount` is 0.
 */
export function computeProcessMiningDfgFromEdges(
  edges: readonly ProcessMiningEdgeInput[]
): ProcessMiningDfgResult {
  const edgeStatsMap = new Map<string, InternalEdgeStats>();
  const nodeIn = new Map<string, number>();
  const nodeOut = new Map<string, number>();
  const nonSelfIn = new Map<string, number>();
  const nonSelfOut = new Map<string, number>();
  const nodeSet = new Set<string>();

  let totalTransitions = 0;

  for (let i = 0; i < edges.length; i += 1) {
    const e = edges[i];
    if (!e || typeof e.source !== "string" || typeof e.target !== "string") continue;
    const source = e.source.trim();
    const target = e.target.trim();
    if (source.length === 0 || target.length === 0) continue;
    if (!Number.isFinite(e.count) || e.count <= 0) continue;

    nodeSet.add(source);
    nodeSet.add(target);

    const key = buildEdgeKey(source, target);
    const hasAvg = typeof e.avgDuration === "number" && Number.isFinite(e.avgDuration) && e.avgDuration >= 0;
    let st = edgeStatsMap.get(key);
    if (!st) {
      st = {
        source,
        target,
        count: 0,
        durations: [],
        weightedDurationSum: 0,
        weightedDurationWeight: 0,
        hasDuration: false,
        minDuration: Infinity,
        maxDuration: -Infinity,
        totalDuration: 0
      };
      edgeStatsMap.set(key, st);
    }

    st.count += e.count;
    if (hasAvg) {
      const d = e.avgDuration as number;
      st.hasDuration = true;
      st.weightedDurationSum += d * e.count;
      st.weightedDurationWeight += e.count;
      st.totalDuration += d * e.count;
      if (d < st.minDuration) st.minDuration = d;
      if (d > st.maxDuration) st.maxDuration = d;
    }

    nodeOut.set(source, (nodeOut.get(source) ?? 0) + e.count);
    nodeIn.set(target, (nodeIn.get(target) ?? 0) + e.count);
    if (source !== target) {
      nonSelfOut.set(source, (nonSelfOut.get(source) ?? 0) + e.count);
      nonSelfIn.set(target, (nonSelfIn.get(target) ?? 0) + e.count);
    }
    totalTransitions += e.count;
  }

  if (nodeSet.size === 0) {
    return emptyDfgResult();
  }

  const nodeIds = Array.from(nodeSet).sort(compareStrings);
  const nodeCount = new Map<string, number>();
  for (let i = 0; i < nodeIds.length; i += 1) {
    const id = nodeIds[i];
    nodeCount.set(id, Math.max(nodeIn.get(id) ?? 0, nodeOut.get(id) ?? 0));
  }

  const startCounts = new Map<string, number>();
  const endCounts = new Map<string, number>();
  for (let i = 0; i < nodeIds.length; i += 1) {
    const id = nodeIds[i];
    if ((nonSelfIn.get(id) ?? 0) === 0) {
      startCounts.set(id, nodeOut.get(id) ?? nodeCount.get(id) ?? 0);
    }
    if ((nonSelfOut.get(id) ?? 0) === 0) {
      endCounts.set(id, nodeIn.get(id) ?? nodeCount.get(id) ?? 0);
    }
  }

  // Fallback for strongly connected cycles with no zero in-degree / out-degree nodes.
  if (startCounts.size === 0) {
    const best = nodeIds.slice().sort((a, b) => {
      const ca = nodeCount.get(a) ?? 0;
      const cb = nodeCount.get(b) ?? 0;
      return cb !== ca ? cb - ca : compareStrings(a, b);
    })[0];
    startCounts.set(best, nodeCount.get(best) ?? 0);
  }
  if (endCounts.size === 0) {
    const best = nodeIds.slice().sort((a, b) => {
      const ca = nodeCount.get(a) ?? 0;
      const cb = nodeCount.get(b) ?? 0;
      return cb !== ca ? cb - ca : compareStrings(a, b);
    })[0];
    endCounts.set(best, nodeCount.get(best) ?? 0);
  }

  const edgeList = Array.from(edgeStatsMap.values()).sort((a, b) => {
    if (b.count !== a.count) return b.count - a.count;
    const sc = compareStrings(a.source, b.source);
    return sc !== 0 ? sc : compareStrings(a.target, b.target);
  });

  const startActivities = Array.from(startCounts.entries())
    .map(([activity, count]) => ({ activity, count }))
    .sort((a, b) => (b.count !== a.count ? b.count - a.count : compareStrings(a.activity, b.activity)));

  const endActivities = Array.from(endCounts.entries())
    .map(([activity, count]) => ({ activity, count }))
    .sort((a, b) => (b.count !== a.count ? b.count - a.count : compareStrings(a.activity, b.activity)));

  // Greedy max-flow happy path from top start activity, avoiding cycles.
  const happyActivities: string[] = [];
  const happyNodeSet = new Set<string>();
  const happyEdgeSet = new Set<string>();
  let bottleneck = Infinity;
  let pathDuration = 0;

  let current: string | null = startActivities[0]?.activity ?? null;
  while (current !== null && !happyNodeSet.has(current)) {
    happyActivities.push(current);
    happyNodeSet.add(current);
    if (endCounts.has(current) && happyActivities.length > 1) {
      break;
    }
    let bestEdge: InternalEdgeStats | null = null;
    for (let i = 0; i < edgeList.length; i += 1) {
      const e = edgeList[i];
      if (e.source !== current || e.source === e.target || happyNodeSet.has(e.target)) continue;
      if (
        bestEdge === null ||
        e.count > bestEdge.count ||
        (e.count === bestEdge.count && compareStrings(e.target, bestEdge.target) < 0)
      ) {
        bestEdge = e;
      }
    }
    if (bestEdge === null) break;
    happyEdgeSet.add(buildEdgeKey(bestEdge.source, bestEdge.target));
    if (bestEdge.count < bottleneck) bottleneck = bestEdge.count;
    if (bestEdge.hasDuration && bestEdge.weightedDurationWeight > 0) {
      pathDuration += bestEdge.weightedDurationSum / bestEdge.weightedDurationWeight;
    }
    current = bestEdge.target;
  }

  const happyPath: ProcessMiningVariant | null =
    happyActivities.length > 0
      ? {
          id: JSON.stringify(happyActivities),
          activities: happyActivities,
          count: Number.isFinite(bottleneck) ? bottleneck : nodeCount.get(happyActivities[0]) ?? 0,
          share: 1,
          avgCaseDuration: pathDuration,
          medianCaseDuration: pathDuration
        }
      : null;

  const { layout, backEdges, maxLayer } = computeLayeredLayout(
    nodeIds,
    edgeList,
    nodeCount,
    startCounts
  );

  const nodes: ProcessMiningNode[] = nodeIds
    .map((id) => {
      const pos = layout.get(id)!;
      const sc = startCounts.get(id) ?? 0;
      const ec = endCounts.get(id) ?? 0;
      return {
        id,
        label: id,
        count: nodeCount.get(id) ?? 0,
        caseCount: nodeCount.get(id) ?? 0,
        inCount: nodeIn.get(id) ?? 0,
        outCount: nodeOut.get(id) ?? 0,
        startCount: sc,
        endCount: ec,
        isStart: sc > 0,
        isEnd: ec > 0,
        isHappyPath: happyNodeSet.has(id),
        resources: [],
        layer: pos.layer,
        order: pos.order,
        nx: pos.nx,
        ny: pos.ny
      };
    })
    .sort((a, b) => {
      if (a.layer !== b.layer) return a.layer - b.layer;
      if (a.order !== b.order) return a.order - b.order;
      return compareStrings(a.id, b.id);
    });

  const outEdges: ProcessMiningEdge[] = edgeList.map((st) => {
    const key = buildEdgeKey(st.source, st.target);
    const meanDuration =
      st.hasDuration && st.weightedDurationWeight > 0
        ? st.weightedDurationSum / st.weightedDurationWeight
        : 0;
    return {
      source: st.source,
      target: st.target,
      count: st.count,
      meanDuration,
      medianDuration: meanDuration,
      minDuration: st.hasDuration ? st.minDuration : 0,
      maxDuration: st.hasDuration ? st.maxDuration : 0,
      totalDuration: st.hasDuration ? st.totalDuration : 0,
      hasDuration: st.hasDuration,
      isSelfLoop: st.source === st.target,
      isHappyPath: happyEdgeSet.has(key),
      isBackEdge: backEdges.has(key)
    };
  });

  const totalStartWeight = startActivities.reduce((acc, s) => acc + s.count, 0);

  return {
    nodes,
    edges: outEdges,
    startActivities,
    endActivities,
    variants: [],
    happyPath,
    variantCount: 0,
    caseCount: totalStartWeight,
    eventCount: 0,
    totalTransitions,
    maxLayer
  };
}
