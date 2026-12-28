/**
 * Gantt Chart & Critical Path Method (CPM) Scheduler.
 * Pure TypeScript, zero dependencies, CSP-safe.
 */

export interface GanttTaskInput {
  id: string;
  label?: string;
  duration: number;
  dependsOn?: string | readonly string[];
  group?: string;
  progress?: number;
}

export interface GanttTaskResult {
  id: string;
  label: string;
  duration: number;
  dependsOn: string[];
  group?: string;
  progress?: number;
  earlyStart: number;
  earlyFinish: number;
  lateStart: number;
  lateFinish: number;
  totalSlack: number;
  freeSlack: number;
  isCritical: boolean;
  isMilestone: boolean;
  inCycle: boolean;
}

export interface GanttDependencyEdge {
  from: string;
  to: string;
  isCritical: boolean;
}

export interface GanttCpmResult {
  tasks: GanttTaskResult[];
  edges: GanttDependencyEdge[];
  projectDuration: number;
  criticalPathIds: string[];
  hasCycle: boolean;
  cycleTaskIds: string[];
  topologicalOrder: string[];
}

const SLACK_EPS = 1e-9;

function parseDependencies(raw: string | readonly string[] | undefined): string[] {
  if (raw === undefined) return [];
  const items = typeof raw === "string" ? [raw] : raw;
  const seen = new Set<string>();
  const result: string[] = [];
  for (let i = 0; i < items.length; i += 1) {
    const entry = items[i];
    if (typeof entry !== "string") continue;
    const parts = entry.split(/[,;]/);
    for (let j = 0; j < parts.length; j += 1) {
      const id = parts[j].trim();
      if (id.length > 0 && !seen.has(id)) {
        seen.add(id);
        result.push(id);
      }
    }
  }
  return result;
}

/**
 * Performs cycle-safe topological sorting (Kahn's algorithm) and computes
 * forward pass (ES, EF), backward pass (LS, LF), total/free slack,
 * critical path flags, milestones, and dependency edges.
 */
export function computeGanttCpm(tasks: readonly GanttTaskInput[]): GanttCpmResult {
  const taskMap = new Map<
    string,
    {
      id: string;
      label: string;
      duration: number;
      rawDeps: string[];
      group?: string;
      progress?: number;
    }
  >();
  const order: string[] = [];

  for (let i = 0; i < tasks.length; i += 1) {
    const t = tasks[i];
    if (!t || typeof t.id !== "string") continue;
    const id = t.id.trim();
    if (id.length === 0 || taskMap.has(id)) continue;
    const duration = Number.isFinite(t.duration) && t.duration > 0 ? t.duration : 0;
    taskMap.set(id, {
      id,
      label: t.label ?? id,
      duration,
      rawDeps: parseDependencies(t.dependsOn),
      ...(t.group !== undefined ? { group: t.group } : {}),
      ...(t.progress !== undefined && Number.isFinite(t.progress)
        ? { progress: Math.max(0, t.progress) }
        : {})
    });
    order.push(id);
  }

  const predecessors = new Map<string, string[]>();
  const successors = new Map<string, string[]>();
  const inDegree = new Map<string, number>();

  for (let i = 0; i < order.length; i += 1) {
    const id = order[i];
    predecessors.set(id, []);
    successors.set(id, []);
    inDegree.set(id, 0);
  }

  const rawEdges: Array<{ from: string; to: string }> = [];
  for (let i = 0; i < order.length; i += 1) {
    const id = order[i];
    const task = taskMap.get(id)!;
    const validPreds: string[] = [];
    for (let j = 0; j < task.rawDeps.length; j += 1) {
      const depId = task.rawDeps[j];
      // Ignore unknown IDs; keep self-loops so cycle detection catches them.
      if (!taskMap.has(depId)) continue;
      validPreds.push(depId);
      successors.get(depId)!.push(id);
      inDegree.set(id, (inDegree.get(id) ?? 0) + 1);
      rawEdges.push({ from: depId, to: id });
    }
    predecessors.set(id, validPreds);
  }

  // Kahn's topological sort.
  const queue: string[] = [];
  for (let i = 0; i < order.length; i += 1) {
    const id = order[i];
    if ((inDegree.get(id) ?? 0) === 0) {
      queue.push(id);
    }
  }

  const topologicalOrder: string[] = [];
  let head = 0;
  while (head < queue.length) {
    const current = queue[head++];
    topologicalOrder.push(current);
    const succs = successors.get(current)!;
    for (let i = 0; i < succs.length; i += 1) {
      const next = succs[i];
      const deg = (inDegree.get(next) ?? 0) - 1;
      inDegree.set(next, deg);
      if (deg === 0) {
        queue.push(next);
      }
    }
  }

  const topoSet = new Set(topologicalOrder);
  const hasCycle = topologicalOrder.length < order.length;
  const cycleTaskIds: string[] = [];
  if (hasCycle) {
    for (let i = 0; i < order.length; i += 1) {
      if (!topoSet.has(order[i])) {
        cycleTaskIds.push(order[i]);
      }
    }
  }

  const earlyStart = new Map<string, number>();
  const earlyFinish = new Map<string, number>();
  const lateStart = new Map<string, number>();
  const lateFinish = new Map<string, number>();

  // Forward pass over acyclic nodes in topological order.
  let projectDuration = 0;
  for (let i = 0; i < topologicalOrder.length; i += 1) {
    const id = topologicalOrder[i];
    const task = taskMap.get(id)!;
    const preds = predecessors.get(id)!;
    let es = 0;
    for (let j = 0; j < preds.length; j += 1) {
      const pf = earlyFinish.get(preds[j]) ?? 0;
      if (pf > es) es = pf;
    }
    const ef = es + task.duration;
    earlyStart.set(id, es);
    earlyFinish.set(id, ef);
    if (ef > projectDuration) projectDuration = ef;
  }

  // Backward pass over acyclic nodes in reverse topological order.
  for (let i = topologicalOrder.length - 1; i >= 0; i -= 1) {
    const id = topologicalOrder[i];
    const task = taskMap.get(id)!;
    const succs = successors.get(id)!;
    let lf = projectDuration;
    let hasTopoSucc = false;
    for (let j = 0; j < succs.length; j += 1) {
      const succId = succs[j];
      if (!topoSet.has(succId)) continue;
      const sls = lateStart.get(succId)!;
      if (!hasTopoSucc || sls < lf) {
        lf = sls;
        hasTopoSucc = true;
      }
    }
    const ls = lf - task.duration;
    lateFinish.set(id, lf);
    lateStart.set(id, ls);
  }

  const resultMap = new Map<string, GanttTaskResult>();
  const resultTasks: GanttTaskResult[] = [];
  for (let i = 0; i < order.length; i += 1) {
    const id = order[i];
    const task = taskMap.get(id)!;
    const inCycle = !topoSet.has(id);
    const es = earlyStart.get(id) ?? 0;
    const ef = earlyFinish.get(id) ?? task.duration;
    const ls = lateStart.get(id) ?? es;
    const lf = lateFinish.get(id) ?? ef;
    const totalSlack = inCycle ? Number.NaN : ls - es;

    let freeSlack = 0;
    if (inCycle) {
      freeSlack = Number.NaN;
    } else {
      const succs = successors.get(id)!;
      let minSuccEs = projectDuration;
      let hasTopoSucc = false;
      for (let j = 0; j < succs.length; j += 1) {
        const succId = succs[j];
        if (!topoSet.has(succId)) continue;
        const ses = earlyStart.get(succId)!;
        if (!hasTopoSucc || ses < minSuccEs) {
          minSuccEs = ses;
          hasTopoSucc = true;
        }
      }
      freeSlack = minSuccEs - ef;
    }

    const isCritical = !inCycle && Math.abs(totalSlack) <= SLACK_EPS;
    const item: GanttTaskResult = {
      id,
      label: task.label,
      duration: task.duration,
      dependsOn: predecessors.get(id)!,
      ...(task.group !== undefined ? { group: task.group } : {}),
      ...(task.progress !== undefined ? { progress: task.progress } : {}),
      earlyStart: es,
      earlyFinish: ef,
      lateStart: ls,
      lateFinish: lf,
      totalSlack,
      freeSlack,
      isCritical,
      isMilestone: task.duration === 0,
      inCycle
    };
    resultMap.set(id, item);
    resultTasks.push(item);
  }

  const criticalPathIds: string[] = [];
  for (let i = 0; i < topologicalOrder.length; i += 1) {
    const id = topologicalOrder[i];
    if (resultMap.get(id)!.isCritical) {
      criticalPathIds.push(id);
    }
  }

  const edges: GanttDependencyEdge[] = rawEdges.map((edge) => {
    const fromTask = resultMap.get(edge.from)!;
    const toTask = resultMap.get(edge.to)!;
    const isCritical =
      fromTask.isCritical &&
      toTask.isCritical &&
      Math.abs(fromTask.earlyFinish - toTask.earlyStart) <= SLACK_EPS;
    return {
      from: edge.from,
      to: edge.to,
      isCritical
    };
  });

  return {
    tasks: resultTasks,
    edges,
    projectDuration,
    criticalPathIds,
    hasCycle,
    cycleTaskIds,
    topologicalOrder
  };
}
