import { logGamma } from "./correlation.js";

export interface CategoricalInputRow<TSelectionId = unknown> {
  rowIndex: number;
  x?: string | number | Date | null;
  y?: number | null;
  color?: string | number | null;
  facetCol?: string | null;
  label?: string | null;
  selectionId: TSelectionId;
}

export interface AlluvialNode {
  stage: number;
  name: string;
  value: number;
  y0: number;
  y1: number;
}

export interface AlluvialLink<TSelectionId = unknown> {
  stageFrom: number;
  source: string;
  target: string;
  value: number;
  sY0: number;
  sY1: number;
  tY0: number;
  tY1: number;
  selectionIds: TSelectionId[];
}

export interface AlluvialResult<TSelectionId = unknown> {
  stages: string[][];
  nodes: AlluvialNode[];
  links: AlluvialLink<TSelectionId>[];
  totalFlow: number;
}

export interface MosaicTile<TSelectionId = unknown> {
  rowCat: string;
  colCat: string;
  observed: number;
  expected: number;
  residual: number;
  x0: number;
  x1: number;
  y0: number;
  y1: number;
  selectionIds: TSelectionId[];
}

export interface MosaicResult<TSelectionId = unknown> {
  rowCats: string[];
  colCats: string[];
  tiles: MosaicTile<TSelectionId>[];
  chiSquare: number;
  df: number;
  pValue: number;
  total: number;
}

function asCategory(value: unknown, fallback: string): string {
  if (value === null || value === undefined) return fallback;
  const s = String(value).trim();
  return s === "" ? fallback : s;
}

function asNonEmpty(value: unknown): string | null {
  if (value === null || value === undefined) return null;
  const s = String(value).trim();
  return s === "" ? null : s;
}

function flowWeight(y: number | null | undefined): number {
  return typeof y === "number" && Number.isFinite(y) && y > 0 ? y : 1;
}

function gammaSeriesP(a: number, x: number): number {
  const maxIter = 200;
  const eps = 1e-12;
  const gln = logGamma(a);
  let ap = a;
  let sum = 1 / a;
  let del = sum;
  for (let n = 1; n <= maxIter; n++) {
    ap += 1;
    del *= x / ap;
    sum += del;
    if (Math.abs(del) < Math.abs(sum) * eps) {
      break;
    }
  }
  return sum * Math.exp(-x + a * Math.log(x) - gln);
}

function gammaContFracQ(a: number, x: number): number {
  const maxIter = 200;
  const eps = 1e-12;
  const fpMin = 1e-30;
  const gln = logGamma(a);
  let b = x + 1 - a;
  let c = 1 / fpMin;
  let d = 1 / b;
  let h = d;
  for (let i = 1; i <= maxIter; i++) {
    const an = -i * (i - a);
    b += 2;
    d = an * d + b;
    if (Math.abs(d) < fpMin) d = fpMin;
    c = b + an / c;
    if (Math.abs(c) < fpMin) c = fpMin;
    d = 1 / d;
    const del = d * c;
    h *= del;
    if (Math.abs(del - 1) < eps) {
      break;
    }
  }
  return Math.exp(-x + a * Math.log(x) - gln) * h;
}

function chiSquareUpperP(chi2: number, df: number): number {
  if (!Number.isFinite(chi2) || df <= 0) return 1;
  if (chi2 <= 0) return 1;
  const a = df * 0.5;
  const x = chi2 * 0.5;
  const q = x < a + 1 ? 1 - gammaSeriesP(a, x) : gammaContFracQ(a, x);
  return Number.isFinite(q) ? Math.min(1, Math.max(0, q)) : 1;
}

export function computeAlluvialFlow<TSelectionId>(
  rows: CategoricalInputRow<TSelectionId>[]
): AlluvialResult<TSelectionId> {
  if (rows.length === 0) {
    return { stages: [], nodes: [], links: [], totalFlow: 0 };
  }

  const hasFacetCol = rows.some((r) => asNonEmpty(r.facetCol) !== null);
  const labelSet = new Set<string>();
  let hasAnyLabel = false;
  for (const r of rows) {
    const l = asNonEmpty(r.label);
    if (l !== null) {
      hasAnyLabel = true;
      labelSet.add(l);
    }
  }
  // Use label as stage 2 only when it behaves like a categorical stage (not unique row IDs)
  const useLabelStage =
    !hasFacetCol && hasAnyLabel && labelSet.size >= 1 && labelSet.size <= 12 && labelSet.size < rows.length;
  const hasStage2 = hasFacetCol || useLabelStage;
  const stageCount = hasStage2 ? 3 : 2;

  const stages: string[][] = Array.from({ length: stageCount }, () => []);
  const stageSets: Set<string>[] = Array.from({ length: stageCount }, () => new Set<string>());
  const nodeTotals: Map<string, number>[] = Array.from(
    { length: stageCount },
    () => new Map<string, number>()
  );

  interface EdgeAgg {
    stageFrom: number;
    source: string;
    target: string;
    value: number;
    selectionIds: TSelectionId[];
  }
  const edgeMaps: Map<string, EdgeAgg>[] = Array.from(
    { length: stageCount - 1 },
    () => new Map<string, EdgeAgg>()
  );

  let totalFlow = 0;

  for (const r of rows) {
    const w = flowWeight(r.y);
    totalFlow += w;

    const cats: string[] = [
      asCategory(r.x, "Start"),
      asCategory(r.color, "Group")
    ];
    if (hasStage2) {
      cats.push(
        hasFacetCol
          ? asCategory(r.facetCol, "Outcome")
          : asCategory(r.label, "Outcome")
      );
    }

    for (let s = 0; s < stageCount; s++) {
      const name = cats[s];
      if (!stageSets[s].has(name)) {
        stageSets[s].add(name);
        stages[s].push(name);
      }
      nodeTotals[s].set(name, (nodeTotals[s].get(name) ?? 0) + w);
    }

    for (let s = 0; s < stageCount - 1; s++) {
      const src = cats[s];
      const tgt = cats[s + 1];
      const key = `${src}\0${tgt}`;
      let edge = edgeMaps[s].get(key);
      if (!edge) {
        edge = { stageFrom: s, source: src, target: tgt, value: 0, selectionIds: [] };
        edgeMaps[s].set(key, edge);
      }
      edge.value += w;
      edge.selectionIds.push(r.selectionId);
    }
  }

  if (totalFlow <= 0) {
    return { stages: [], nodes: [], links: [], totalFlow: 0 };
  }

  const nodes: AlluvialNode[] = [];
  const nodeLayout = Array.from(
    { length: stageCount },
    () => new Map<string, { y0: number; y1: number; outCursor: number; inCursor: number }>()
  );

  for (let s = 0; s < stageCount; s++) {
    let cursor = 0;
    for (const name of stages[s]) {
      const val = nodeTotals[s].get(name) ?? 0;
      const h = val / totalFlow;
      const y0 = cursor;
      const y1 = cursor + h;
      cursor = y1;
      nodes.push({ stage: s, name, value: val, y0, y1 });
      nodeLayout[s].set(name, { y0, y1, outCursor: y0, inCursor: y0 });
    }
  }

  const links: AlluvialLink<TSelectionId>[] = [];
  for (let s = 0; s < stageCount - 1; s++) {
    const srcOrder = new Map<string, number>();
    stages[s].forEach((n, idx) => srcOrder.set(n, idx));
    const tgtOrder = new Map<string, number>();
    stages[s + 1].forEach((n, idx) => tgtOrder.set(n, idx));

    const sortedEdges = Array.from(edgeMaps[s].values()).sort(
      (a, b) =>
        (srcOrder.get(a.source) ?? 0) - (srcOrder.get(b.source) ?? 0) ||
        (tgtOrder.get(a.target) ?? 0) - (tgtOrder.get(b.target) ?? 0)
    );

    // Reserve source offsets in target order, target offsets in source order
    const allocated = sortedEdges.map((e) => {
      const h = e.value / totalFlow;
      const sInfo = nodeLayout[s].get(e.source)!;
      const sY0 = sInfo.outCursor;
      const sY1 = sY0 + h;
      sInfo.outCursor = sY1;
      return { e, h, sY0, sY1, tY0: 0, tY1: 0 };
    });

    const byTarget = [...allocated].sort(
      (a, b) =>
        (tgtOrder.get(a.e.target) ?? 0) - (tgtOrder.get(b.e.target) ?? 0) ||
        (srcOrder.get(a.e.source) ?? 0) - (srcOrder.get(b.e.source) ?? 0)
    );

    for (const item of byTarget) {
      const tInfo = nodeLayout[s + 1].get(item.e.target)!;
      item.tY0 = tInfo.inCursor;
      item.tY1 = item.tY0 + item.h;
      tInfo.inCursor = item.tY1;
    }

    for (const item of allocated) {
      links.push({
        stageFrom: item.e.stageFrom,
        source: item.e.source,
        target: item.e.target,
        value: item.e.value,
        sY0: item.sY0,
        sY1: item.sY1,
        tY0: item.tY0,
        tY1: item.tY1,
        selectionIds: item.e.selectionIds
      });
    }
  }

  return { stages, nodes, links, totalFlow };
}

export function computeMosaicResiduals<TSelectionId>(
  rows: CategoricalInputRow<TSelectionId>[]
): MosaicResult<TSelectionId> {
  if (rows.length === 0) {
    return {
      rowCats: [],
      colCats: [],
      tiles: [],
      chiSquare: 0,
      df: 0,
      pValue: 1,
      total: 0
    };
  }

  const rowCats: string[] = [];
  const colCats: string[] = [];
  const rowSet = new Set<string>();
  const colSet = new Set<string>();
  const cellObs = new Map<string, number>();
  const cellIds = new Map<string, TSelectionId[]>();
  const rowTotals = new Map<string, number>();
  const colTotals = new Map<string, number>();
  let total = 0;

  for (const r of rows) {
    const rCat = asCategory(r.x, "Row");
    const cCat = asCategory(r.color ?? r.facetCol ?? r.label, "Col");
    const w = flowWeight(r.y);

    if (!rowSet.has(rCat)) {
      rowSet.add(rCat);
      rowCats.push(rCat);
    }
    if (!colSet.has(cCat)) {
      colSet.add(cCat);
      colCats.push(cCat);
    }

    const key = `${rCat}\0${cCat}`;
    cellObs.set(key, (cellObs.get(key) ?? 0) + w);
    let ids = cellIds.get(key);
    if (!ids) {
      ids = [];
      cellIds.set(key, ids);
    }
    ids.push(r.selectionId);

    rowTotals.set(rCat, (rowTotals.get(rCat) ?? 0) + w);
    colTotals.set(cCat, (colTotals.get(cCat) ?? 0) + w);
    total += w;
  }

  if (total <= 0) {
    return {
      rowCats: [],
      colCats: [],
      tiles: [],
      chiSquare: 0,
      df: 0,
      pValue: 1,
      total: 0
    };
  }

  const tiles: MosaicTile<TSelectionId>[] = [];
  let chiSquare = 0;
  let xCursor = 0;

  for (const colCat of colCats) {
    const colTot = colTotals.get(colCat) ?? 0;
    const x0 = xCursor;
    const x1 = xCursor + colTot / total;
    xCursor = x1;

    let yCursor = 0;
    for (const rowCat of rowCats) {
      const rowTot = rowTotals.get(rowCat) ?? 0;
      const key = `${rowCat}\0${colCat}`;
      const observed = cellObs.get(key) ?? 0;
      const expected = (rowTot * colTot) / total;
      const residual = expected > 0 ? (observed - expected) / Math.sqrt(expected) : 0;
      if (expected > 0) {
        chiSquare += ((observed - expected) * (observed - expected)) / expected;
      }

      const h = colTot > 0 ? observed / colTot : 0;
      const y0 = yCursor;
      const y1 = yCursor + h;
      yCursor = y1;

      tiles.push({
        rowCat,
        colCat,
        observed,
        expected,
        residual,
        x0,
        x1,
        y0,
        y1,
        selectionIds: cellIds.get(key) ?? []
      });
    }
  }

  const df = Math.max(0, (rowCats.length - 1) * (colCats.length - 1));
  const pValue = df > 0 ? chiSquareUpperP(chiSquare, df) : 1;

  return {
    rowCats,
    colCats,
    tiles,
    chiSquare,
    df,
    pValue,
    total
  };
}
