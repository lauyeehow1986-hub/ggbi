/**
 * Phylogenetic tree layout engine supporting rectangular and radial coordinates.
 * Zero-dependency, pure TypeScript, CSP-safe, deterministic.
 */

export type PhyloLayout = "rectangular" | "radial";

export interface PhyloEdgeInput {
  parent: string;
  child: string;
  length?: number | null;
  group?: string | null;
}

export interface PhyloTreeOptions {
  layout?: PhyloLayout;
}

export interface PhyloNode {
  id: string;
  parent: string | null;
  children: string[];
  isLeaf: boolean;
  isRoot: boolean;
  /** Hop depth from root (root = 0). */
  depth: number;
  /** Cumulative branch length from root (root = 0). */
  branchDistance: number;
  /** 0..nLeaves-1 for leaves; average of children for internal nodes. */
  leafOrder: number;
  group: string | null;
  /** Normalized rectangular X coordinate in [0, 1]. */
  x: number;
  /** Normalized rectangular Y coordinate in [0, 1]. */
  y: number;
  /** Radial angle in radians in [0, 2*PI). */
  angle: number;
  /** Normalized radial radius in [0, 1]. */
  radius: number;
  /** Normalized radial Cartesian X coordinate in [0, 1]. */
  rx: number;
  /** Normalized radial Cartesian Y coordinate in [0, 1]. */
  ry: number;
  /** True if node participates in a broken cycle or back-edge. */
  inCycle: boolean;
}

export interface PhyloLink {
  parent: string;
  child: string;
  length: number;
  group: string | null;
  isBackEdge: boolean;
}

export interface PhyloTreeResult {
  nodes: PhyloNode[];
  links: PhyloLink[];
  nLeaves: number;
  maxDepth: number;
  layout: PhyloLayout;
}

function compareStrings(a: string, b: string): number {
  if (a < b) return -1;
  if (a > b) return 1;
  return 0;
}

function clamp01(value: number): number {
  if (!Number.isFinite(value) || value < 0) return 0;
  if (value > 1) return 1;
  return value;
}

/**
 * Compute deterministic rectangular and radial coordinates for a phylogenetic tree
 * from parent -> child edge records. Handles disconnected roots and cycles safely.
 */
export function computePhyloTree(
  edges: readonly PhyloEdgeInput[],
  opts: PhyloTreeOptions = {}
): PhyloTreeResult {
  const layout: PhyloLayout = opts.layout === "radial" ? "radial" : "rectangular";

  const nodeSet = new Set<string>();
  const adj = new Map<string, Array<{ child: string; length: number; group: string | null }>>();
  const inDegree = new Map<string, number>();
  const rawLinks: Array<{ parent: string; child: string; length: number; group: string | null }> = [];
  const seenEdgeKeys = new Set<string>();

  for (let i = 0; i < edges.length; i++) {
    const raw = edges[i];
    const parent = String(raw.parent ?? "").trim();
    const child = String(raw.child ?? "").trim();
    if (!parent || !child) continue;

    const rawLen = raw.length;
    const length =
      rawLen !== null && rawLen !== undefined && Number.isFinite(rawLen) && rawLen >= 0
        ? rawLen
        : 1;
    const groupTrimmed =
      raw.group !== null && raw.group !== undefined ? String(raw.group).trim() : "";
    const group = groupTrimmed.length > 0 ? groupTrimmed : null;

    nodeSet.add(parent);
    nodeSet.add(child);
    if (!inDegree.has(parent)) inDegree.set(parent, 0);
    if (!inDegree.has(child)) inDegree.set(child, 0);

    const key = `${parent}\u0000${child}`;
    if (seenEdgeKeys.has(key)) continue;
    seenEdgeKeys.add(key);

    inDegree.set(child, (inDegree.get(child) ?? 0) + 1);
    let children = adj.get(parent);
    if (!children) {
      children = [];
      adj.set(parent, children);
    }
    children.push({ child, length, group });
    rawLinks.push({ parent, child, length, group });
  }

  const allNodeIds = Array.from(nodeSet).sort(compareStrings);
  if (allNodeIds.length === 0) {
    return {
      nodes: [],
      links: [],
      nLeaves: 0,
      maxDepth: 0,
      layout
    };
  }

  // Sort adjacency lists deterministically for reproducible traversal.
  for (const children of adj.values()) {
    children.sort((a, b) => compareStrings(a.child, b.child));
  }

  // Identify natural roots (in-degree 0).
  const naturalRoots = allNodeIds.filter((id) => (inDegree.get(id) ?? 0) === 0);

  const visited = new Set<string>();
  const onStack = new Set<string>();
  const inCycleSet = new Set<string>();
  const treeParent = new Map<string, string | null>();
  const treeChildren = new Map<string, string[]>();
  const nodeDepth = new Map<string, number>();
  const nodeBranchDist = new Map<string, number>();
  const nodeGroup = new Map<string, string | null>();
  const isRootSet = new Set<string>();
  const edgeIsBack = new Map<string, boolean>();
  const postOrder: string[] = [];

  for (const id of allNodeIds) {
    treeChildren.set(id, []);
    treeParent.set(id, null);
    nodeDepth.set(id, 0);
    nodeBranchDist.set(id, 0);
    nodeGroup.set(id, null);
  }

  // Iterative DFS spanning-forest builder (cycle-safe, no recursion overflow).
  const traverseFromRoot = (rootId: string) => {
    isRootSet.add(rootId);
    visited.add(rootId);
    onStack.add(rootId);
    nodeDepth.set(rootId, 0);
    nodeBranchDist.set(rootId, 0);

    const stack: Array<{ id: string; nextIdx: number }> = [{ id: rootId, nextIdx: 0 }];

    while (stack.length > 0) {
      const frame = stack[stack.length - 1];
      const children = adj.get(frame.id) ?? [];

      if (frame.nextIdx < children.length) {
        const edge = children[frame.nextIdx];
        frame.nextIdx += 1;
        const edgeKey = `${frame.id}\u0000${edge.child}`;

        if (edge.child === frame.id || onStack.has(edge.child)) {
          // Cycle back-edge or self-loop.
          edgeIsBack.set(edgeKey, true);
          inCycleSet.add(frame.id);
          inCycleSet.add(edge.child);
          continue;
        }

        if (visited.has(edge.child)) {
          // Cross/forward edge in a DAG or secondary entry into a visited node.
          edgeIsBack.set(edgeKey, true);
          continue;
        }

        edgeIsBack.set(edgeKey, false);
        visited.add(edge.child);
        onStack.add(edge.child);
        treeParent.set(edge.child, frame.id);
        treeChildren.get(frame.id)!.push(edge.child);
        nodeDepth.set(edge.child, (nodeDepth.get(frame.id) ?? 0) + 1);
        nodeBranchDist.set(edge.child, (nodeBranchDist.get(frame.id) ?? 0) + edge.length);
        nodeGroup.set(edge.child, edge.group);

        stack.push({ id: edge.child, nextIdx: 0 });
      } else {
        onStack.delete(frame.id);
        postOrder.push(frame.id);
        stack.pop();
      }
    }
  };

  for (const rootId of naturalRoots) {
    if (!visited.has(rootId)) {
      traverseFromRoot(rootId);
    }
  }

  // Handle pure cycles or disconnected cyclic components deterministically.
  for (const id of allNodeIds) {
    if (!visited.has(id)) {
      inCycleSet.add(id);
      traverseFromRoot(id);
    }
  }

  // Assign leaf order (0..nLeaves-1) via DFS pre-order on the spanning forest,
  // and internal node leafOrder as arithmetic mean of children via post-order.
  const leafOrderMap = new Map<string, number>();
  let nextLeafOrder = 0;

  const rootOrder = allNodeIds.filter((id) => isRootSet.has(id));
  const orderStack: string[] = [];
  for (let i = rootOrder.length - 1; i >= 0; i--) {
    orderStack.push(rootOrder[i]);
  }

  while (orderStack.length > 0) {
    const id = orderStack.pop()!;
    const kids = treeChildren.get(id) ?? [];
    if (kids.length === 0) {
      leafOrderMap.set(id, nextLeafOrder);
      nextLeafOrder += 1;
    } else {
      for (let i = kids.length - 1; i >= 0; i--) {
        orderStack.push(kids[i]);
      }
    }
  }

  const nLeaves = nextLeafOrder;

  for (let i = 0; i < postOrder.length; i++) {
    const id = postOrder[i];
    const kids = treeChildren.get(id) ?? [];
    if (kids.length > 0) {
      let sum = 0;
      for (let j = 0; j < kids.length; j++) {
        sum += leafOrderMap.get(kids[j]) ?? 0;
      }
      leafOrderMap.set(id, sum / kids.length);
    }
  }

  let maxDepth = 0;
  for (const dist of nodeBranchDist.values()) {
    if (dist > maxDepth) maxDepth = dist;
  }

  const nodes: PhyloNode[] = allNodeIds.map((id) => {
    const kids = treeChildren.get(id) ?? [];
    const isLeaf = kids.length === 0;
    const isRoot = isRootSet.has(id);
    const depth = nodeDepth.get(id) ?? 0;
    const branchDistance = nodeBranchDist.get(id) ?? 0;
    const leafOrder = leafOrderMap.get(id) ?? 0;

    const x = maxDepth > 0 ? clamp01(branchDistance / maxDepth) : 0;
    const y = nLeaves > 1 ? clamp01(leafOrder / (nLeaves - 1)) : 0.5;

    const rawAngle = nLeaves > 0 ? (leafOrder / nLeaves) * 2 * Math.PI : 0;
    const angle = rawAngle >= 2 * Math.PI ? 0 : Math.max(0, rawAngle);
    const radius = x;
    const rx = clamp01(0.5 + 0.5 * radius * Math.cos(angle));
    const ry = clamp01(0.5 + 0.5 * radius * Math.sin(angle));

    return {
      id,
      parent: treeParent.get(id) ?? null,
      children: kids,
      isLeaf,
      isRoot,
      depth,
      branchDistance,
      leafOrder,
      group: nodeGroup.get(id) ?? null,
      x,
      y,
      angle,
      radius,
      rx,
      ry,
      inCycle: inCycleSet.has(id)
    };
  });

  const links: PhyloLink[] = rawLinks
    .map((l) => ({
      parent: l.parent,
      child: l.child,
      length: l.length,
      group: l.group,
      isBackEdge: edgeIsBack.get(`${l.parent}\u0000${l.child}`) ?? false
    }))
    .sort((a, b) => {
      const c = compareStrings(a.parent, b.parent);
      return c !== 0 ? c : compareStrings(a.child, b.child);
    });

  return {
    nodes,
    links,
    nLeaves,
    maxDepth,
    layout
  };
}
