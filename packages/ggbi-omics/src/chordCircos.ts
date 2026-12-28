/**
 * Chord / Circos diagram angular layout calculations.
 * Zero-dependency, pure TypeScript, CSP-safe, deterministic.
 */

export interface ChordLinkInput {
  source: string;
  target: string;
  value: number;
}

export interface ChordLayoutOptions {
  /** Padding angle in radians between adjacent outer node arcs (default 0.04). */
  padAngle?: number;
  /** Starting angle in radians for the first node arc (default 0). */
  startAngle?: number;
  /** Optional explicit ordering for nodes (unlisted nodes appended sorted). */
  nodeOrder?: string[];
}

export interface ChordNode {
  id: string;
  index: number;
  /** Total angular weight budgeted to this node (incident link weights; self-loops counted once). */
  value: number;
  /** Sum of outgoing link weights. */
  outgoing: number;
  /** Sum of incoming link weights. */
  incoming: number;
  startAngle: number;
  endAngle: number;
  midAngle: number;
}

export interface ChordRibbon {
  source: string;
  target: string;
  sourceIndex: number;
  targetIndex: number;
  value: number;
  isSelfLoop: boolean;
  sStart: number;
  sEnd: number;
  tStart: number;
  tEnd: number;
}

export interface ChordLayoutResult {
  nodes: ChordNode[];
  chords: ChordRibbon[];
  totalWeight: number;
  padAngle: number;
}

const TWO_PI = 2 * Math.PI;

/**
 * Compute proportional outer arc intervals summing cleanly to 2 * Math.PI (including padAngle)
 * and non-overlapping source -> target chord ribbon angular segments.
 */
export function computeChordLayout(
  links: ChordLinkInput[],
  opts: ChordLayoutOptions = {}
): ChordLayoutResult {
  const requestedPad =
    opts.padAngle !== undefined && Number.isFinite(opts.padAngle) && opts.padAngle >= 0
      ? opts.padAngle
      : 0.04;
  const startAngle =
    opts.startAngle !== undefined && Number.isFinite(opts.startAngle) ? opts.startAngle : 0;

  // Aggregate valid positive directed links deterministically.
  const agg = new Map<string, { source: string; target: string; value: number }>();
  const nodeSet = new Set<string>();

  for (let i = 0; i < links.length; i++) {
    const link = links[i];
    if (!Number.isFinite(link.value) || link.value <= 0) continue;
    const source = String(link.source ?? "").trim();
    const target = String(link.target ?? "").trim();
    if (!source || !target) continue;

    nodeSet.add(source);
    nodeSet.add(target);

    const key = `${source}\u0000${target}`;
    const existing = agg.get(key);
    if (existing) {
      existing.value += link.value;
    } else {
      agg.set(key, { source, target, value: link.value });
    }
  }

  if (agg.size === 0 || nodeSet.size === 0) {
    return {
      nodes: [],
      chords: [],
      totalWeight: 0,
      padAngle: 0
    };
  }

  // Build deterministic node ordering.
  const orderedIds: string[] = [];
  const seen = new Set<string>();
  if (opts.nodeOrder) {
    for (const id of opts.nodeOrder) {
      if (nodeSet.has(id) && !seen.has(id)) {
        orderedIds.push(id);
        seen.add(id);
      }
    }
  }
  const remaining = Array.from(nodeSet)
    .filter((id) => !seen.has(id))
    .sort((a, b) => a.localeCompare(b));
  for (const id of remaining) orderedIds.push(id);

  const n = orderedIds.length;
  const nodeIndex = new Map<string, number>();
  const nodeBudgets = new Array<number>(n).fill(0);
  const outgoing = new Array<number>(n).fill(0);
  const incoming = new Array<number>(n).fill(0);

  for (let i = 0; i < n; i++) {
    nodeIndex.set(orderedIds[i], i);
  }

  const aggregatedLinks = Array.from(agg.values()).sort((a, b) => {
    const sa = nodeIndex.get(a.source)!;
    const sb = nodeIndex.get(b.source)!;
    if (sa !== sb) return sa - sb;
    const ta = nodeIndex.get(a.target)!;
    const tb = nodeIndex.get(b.target)!;
    return ta - tb;
  });

  let totalWeight = 0;
  for (const l of aggregatedLinks) {
    const sIdx = nodeIndex.get(l.source)!;
    const tIdx = nodeIndex.get(l.target)!;
    outgoing[sIdx] += l.value;
    incoming[tIdx] += l.value;
    if (sIdx === tIdx) {
      // Self-loop occupies a single shared angular segment on its node arc.
      nodeBudgets[sIdx] += l.value;
      totalWeight += l.value;
    } else {
      nodeBudgets[sIdx] += l.value;
      nodeBudgets[tIdx] += l.value;
      totalWeight += 2 * l.value;
    }
  }

  // Clamp padding so at least half of the circle remains available for arcs (0 for single node).
  const padAngle = n <= 1 ? 0 : Math.min(requestedPad, (TWO_PI * 0.5) / n);
  const availableAngle = TWO_PI - n * padAngle;
  const anglePerUnit = availableAngle / totalWeight;

  const nodes: ChordNode[] = new Array(n);
  const cursors = new Array<number>(n);
  let angleCursor = startAngle;

  for (let i = 0; i < n; i++) {
    const arcSpan = nodeBudgets[i] * anglePerUnit;
    const s = angleCursor;
    const e = s + arcSpan;
    nodes[i] = {
      id: orderedIds[i],
      index: i,
      value: nodeBudgets[i],
      outgoing: outgoing[i],
      incoming: incoming[i],
      startAngle: s,
      endAngle: e,
      midAngle: (s + e) / 2
    };
    cursors[i] = s;
    angleCursor = e + padAngle;
  }

  const chords: ChordRibbon[] = new Array(aggregatedLinks.length);
  for (let i = 0; i < aggregatedLinks.length; i++) {
    const l = aggregatedLinks[i];
    const sIdx = nodeIndex.get(l.source)!;
    const tIdx = nodeIndex.get(l.target)!;
    const span = l.value * anglePerUnit;

    if (sIdx === tIdx) {
      const start = cursors[sIdx];
      const end = start + span;
      cursors[sIdx] = end;
      chords[i] = {
        source: l.source,
        target: l.target,
        sourceIndex: sIdx,
        targetIndex: tIdx,
        value: l.value,
        isSelfLoop: true,
        sStart: start,
        sEnd: end,
        tStart: start,
        tEnd: end
      };
    } else {
      const sStart = cursors[sIdx];
      const sEnd = sStart + span;
      cursors[sIdx] = sEnd;

      const tStart = cursors[tIdx];
      const tEnd = tStart + span;
      cursors[tIdx] = tEnd;

      chords[i] = {
        source: l.source,
        target: l.target,
        sourceIndex: sIdx,
        targetIndex: tIdx,
        value: l.value,
        isSelfLoop: false,
        sStart,
        sEnd,
        tStart,
        tEnd
      };
    }
  }

  return {
    nodes,
    chords,
    totalWeight,
    padAngle
  };
}
