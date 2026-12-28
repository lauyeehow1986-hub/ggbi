/**
 * @ggbi/clinical — CONSORT Participant Flow & Attrition Engine (v6.0.0).
 * Zero-dependency, CSP-safe, pure TypeScript (ES2022).
 */

export type ConsortStageType =
  | "screen"
  | "exclude"
  | "enroll"
  | "allocate"
  | "followup"
  | "analyze";

export interface ConsortStageInput {
  id: string;
  label: string;
  count: number;
  stageType?: ConsortStageType;
  parentId?: string | null;
  reason?: string | null;
}

export interface ConsortNode {
  id: string;
  label: string;
  count: number;
  stageType: ConsortStageType;
  parentId: string | null;
  reason: string | null;
  retentionPct: number;
  stepRetentionPct: number;
  attritionFromParent: number;
  order: number;
}

export interface ConsortEdge {
  fromId: string;
  toId: string;
  count: number;
  edgeType: "retain" | "exclude";
  attritionCount: number;
  exclusionReasons: string[];
  retentionPct: number;
}

export interface ConsortFlowResult {
  nodes: ConsortNode[];
  edges: ConsortEdge[];
  totalScreened: number;
  totalAnalyzed: number;
  overallRetentionPct: number;
  excludedTotal: number;
  warnings: string[];
}

const VALID_STAGE_TYPES = new Set<ConsortStageType>([
  "screen",
  "exclude",
  "enroll",
  "allocate",
  "followup",
  "analyze"
]);

function normalizeCount(
  raw: number,
  stageId: string,
  warnings: string[]
): number {
  if (!Number.isFinite(raw)) {
    warnings.push(`Stage "${stageId}" has non-finite count (${String(raw)}); normalized to 0.`);
    return 0;
  }
  if (raw < 0) {
    warnings.push(`Stage "${stageId}" has negative count (${raw}); clamped to 0.`);
    return 0;
  }
  const rounded = Math.round(raw);
  if (rounded !== raw) {
    warnings.push(`Stage "${stageId}" count (${raw}) rounded to ${rounded}.`);
  }
  return rounded;
}

function resolveStageType(
  raw: ConsortStageType | undefined,
  index: number,
  total: number
): ConsortStageType {
  if (raw !== undefined && VALID_STAGE_TYPES.has(raw)) {
    return raw;
  }
  if (index === 0) return "screen";
  if (index === total - 1) return "analyze";
  return "followup";
}

function pct(numerator: number, denominator: number): number {
  if (denominator <= 0 || !Number.isFinite(numerator)) return 0;
  return (numerator / denominator) * 100;
}

/**
 * Normalizes CONSORT trial flow stages, builds retained and exclusion edges,
 * computes retention percentages relative to the initial screened stage, and
 * emits conservation warnings whenever excluded + retained != prior count.
 */
export function computeConsortFlow(stages: ConsortStageInput[]): ConsortFlowResult {
  if (!Array.isArray(stages) || stages.length === 0) {
    return {
      nodes: [],
      edges: [],
      totalScreened: 0,
      totalAnalyzed: 0,
      overallRetentionPct: 0,
      excludedTotal: 0,
      warnings: []
    };
  }

  const warnings: string[] = [];
  const seenIds = new Map<string, number>();

  interface NormalizedStage {
    id: string;
    label: string;
    count: number;
    stageType: ConsortStageType;
    explicitParentId: string | null;
    effectiveParentId: string | null;
    reason: string | null;
    order: number;
  }

  const normalized: NormalizedStage[] = [];
  for (let i = 0; i < stages.length; i++) {
    const s = stages[i];
    const baseId = typeof s.id === "string" && s.id.trim().length > 0
      ? s.id.trim()
      : `stage-${i}`;

    let id = baseId;
    const seenCount = seenIds.get(baseId) ?? 0;
    if (seenCount > 0) {
      id = `${baseId}-${seenCount + 1}`;
      warnings.push(`Duplicate stage id "${baseId}" renamed to "${id}".`);
    }
    seenIds.set(baseId, seenCount + 1);

    const label = typeof s.label === "string" && s.label.trim().length > 0
      ? s.label.trim()
      : id;
    const stageType = resolveStageType(s.stageType, i, stages.length);
    const count = normalizeCount(s.count, id, warnings);
    const explicitParentId =
      typeof s.parentId === "string" && s.parentId.trim().length > 0
        ? s.parentId.trim()
        : null;
    const reason =
      typeof s.reason === "string" && s.reason.trim().length > 0
        ? s.reason.trim()
        : null;

    normalized.push({
      id,
      label,
      count,
      stageType,
      explicitParentId,
      effectiveParentId: null,
      reason,
      order: i
    });
  }

  const byId = new Map<string, NormalizedStage>();
  for (const st of normalized) {
    byId.set(st.id, st);
  }

  const mainStages = normalized.filter((st) => st.stageType !== "exclude");
  const excludeStages = normalized.filter((st) => st.stageType === "exclude");

  // Resolve effective parents sequentially unless an explicit parentId is provided.
  let lastMainId: string | null = null;
  for (const st of normalized) {
    if (st.explicitParentId !== null) {
      if (byId.has(st.explicitParentId) && st.explicitParentId !== st.id) {
        st.effectiveParentId = st.explicitParentId;
      } else {
        warnings.push(
          `Stage "${st.id}" references missing or invalid parentId "${st.explicitParentId}".`
        );
        st.effectiveParentId = null;
      }
    } else if (st.stageType === "exclude") {
      st.effectiveParentId = lastMainId;
    } else {
      st.effectiveParentId = lastMainId;
    }

    if (st.stageType !== "exclude") {
      lastMainId = st.id;
    }
  }

  // Group children by effective parent ID.
  const mainChildrenByParent = new Map<string, NormalizedStage[]>();
  const exclChildrenByParent = new Map<string, NormalizedStage[]>();

  for (const st of normalized) {
    if (st.effectiveParentId === null) continue;
    if (st.stageType === "exclude") {
      const list = exclChildrenByParent.get(st.effectiveParentId) ?? [];
      list.push(st);
      exclChildrenByParent.set(st.effectiveParentId, list);
    } else {
      const list = mainChildrenByParent.get(st.effectiveParentId) ?? [];
      list.push(st);
      mainChildrenByParent.set(st.effectiveParentId, list);
    }
  }

  const firstScreenStage =
    mainStages.find((st) => st.stageType === "screen") ?? mainStages[0] ?? null;
  const totalScreened = firstScreenStage ? firstScreenStage.count : 0;

  const analyzeStages = mainStages.filter((st) => st.stageType === "analyze");
  let totalAnalyzed = 0;
  if (analyzeStages.length > 0) {
    totalAnalyzed = analyzeStages.reduce((sum, st) => sum + st.count, 0);
  } else if (mainStages.length > 0) {
    // Use leaf main stages (no main children).
    const leafMain = mainStages.filter(
      (st) => (mainChildrenByParent.get(st.id)?.length ?? 0) === 0
    );
    totalAnalyzed = leafMain.reduce((sum, st) => sum + st.count, 0);
  }

  const excludedTotal = excludeStages.reduce((sum, st) => sum + st.count, 0);
  const overallRetentionPct = pct(totalAnalyzed, totalScreened);

  // Conservation checks for every parent node that has children.
  for (const parent of mainStages) {
    const mainChildren = mainChildrenByParent.get(parent.id) ?? [];
    const exclChildren = exclChildrenByParent.get(parent.id) ?? [];
    if (mainChildren.length === 0 && exclChildren.length === 0) continue;

    const sumExcluded = exclChildren.reduce((sum, c) => sum + c.count, 0);
    const sumRetained = mainChildren.reduce((sum, c) => sum + c.count, 0);

    if (mainChildren.length > 0) {
      if (sumExcluded + sumRetained !== parent.count) {
        warnings.push(
          `Conservation mismatch at "${parent.id}": excluded (${sumExcluded}) + retained (${sumRetained}) = ${sumExcluded + sumRetained}, expected ${parent.count}.`
        );
      }
    } else if (sumExcluded > parent.count) {
      warnings.push(
        `Conservation mismatch at "${parent.id}": excluded (${sumExcluded}) exceeds parent count (${parent.count}).`
      );
    }
  }

  // Build nodes.
  const nodes: ConsortNode[] = normalized.map((st) => {
    const parent = st.effectiveParentId !== null ? byId.get(st.effectiveParentId) ?? null : null;
    const stepRetentionPct = parent !== null ? pct(st.count, parent.count) : pct(st.count, totalScreened);
    const attritionFromParent =
      st.stageType === "exclude"
        ? st.count
        : parent !== null
          ? Math.max(0, parent.count - st.count)
          : 0;

    return {
      id: st.id,
      label: st.label,
      count: st.count,
      stageType: st.stageType,
      parentId: st.effectiveParentId,
      reason: st.reason,
      retentionPct: pct(st.count, totalScreened),
      stepRetentionPct,
      attritionFromParent,
      order: st.order
    };
  });

  // Build edges.
  const edges: ConsortEdge[] = [];
  for (const parent of mainStages) {
    const exclChildren = exclChildrenByParent.get(parent.id) ?? [];
    const mainChildren = mainChildrenByParent.get(parent.id) ?? [];
    const parentReasons = exclChildren.map((ex) => ex.reason ?? ex.label);
    const totalRetained = mainChildren.reduce((sum, c) => sum + c.count, 0);
    const transitionAttrition = Math.max(0, parent.count - totalRetained);

    for (const ex of exclChildren) {
      edges.push({
        fromId: parent.id,
        toId: ex.id,
        count: ex.count,
        edgeType: "exclude",
        attritionCount: ex.count,
        exclusionReasons: [ex.reason ?? ex.label],
        retentionPct: pct(ex.count, parent.count)
      });
    }

    for (const child of mainChildren) {
      edges.push({
        fromId: parent.id,
        toId: child.id,
        count: child.count,
        edgeType: "retain",
        attritionCount: mainChildren.length === 1
          ? Math.max(0, parent.count - child.count)
          : transitionAttrition,
        exclusionReasons: parentReasons,
        retentionPct: pct(child.count, parent.count)
      });
    }
  }

  return {
    nodes,
    edges,
    totalScreened,
    totalAnalyzed,
    overallRetentionPct,
    excludedTotal,
    warnings
  };
}
