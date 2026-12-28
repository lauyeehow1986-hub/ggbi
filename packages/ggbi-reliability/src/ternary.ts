/**
 * Ternary (Barycentric Simplex) Projection & Gridline Generator.
 * Pure TypeScript, zero dependencies, CSP-safe.
 */

export const TERNARY_HEIGHT = Math.sqrt(3) / 2;

export interface TernaryCoords {
  /** Normalized proportion of component A in [0, 1]. */
  a: number;
  /** Normalized proportion of component B in [0, 1]. */
  b: number;
  /** Normalized proportion of component C in [0, 1]. */
  c: number;
  /** Cartesian x coordinate in [0, 1]. */
  x: number;
  /** Cartesian y coordinate in [0, sqrt(3)/2]. */
  y: number;
}

export interface TernaryPointInput {
  a: number;
  b: number;
  c: number;
  label?: string;
  group?: string;
  size?: number;
}

export interface TernaryProjectedPoint extends TernaryCoords {
  rawA: number;
  rawB: number;
  rawC: number;
  label?: string;
  group?: string;
  size?: number;
}

export interface TernaryVertex {
  x: number;
  y: number;
  label: string;
}

export interface TernaryGridline {
  axis: "a" | "b" | "c";
  /** Fractional level in (0, 1), e.g. 0.2, 0.4, 0.6, 0.8. */
  level: number;
  /** Percentage level (level * 100). */
  pct: number;
  x1: number;
  y1: number;
  x2: number;
  y2: number;
}

export interface TernaryDatasetOptions {
  /** Vertex display labels. Default: { a: "A", b: "B", c: "C" }. */
  vertexLabels?: { a?: string; b?: string; c?: string };
  /** Gridline fractions in (0, 1). Default: [0.2, 0.4, 0.6, 0.8]. */
  gridLevels?: readonly number[];
}

export interface TernaryDataset {
  points: TernaryProjectedPoint[];
  vertices: {
    a: TernaryVertex;
    b: TernaryVertex;
    c: TernaryVertex;
  };
  gridlines: TernaryGridline[];
  skippedCount: number;
}

const DEFAULT_GRID_LEVELS: readonly number[] = [0.2, 0.4, 0.6, 0.8];

/**
 * Normalizes non-negative (a, b, c) to sum to 1 and projects to equilateral
 * triangle barycentric coordinates:
 *   x = 0.5 * (2*b + c)
 *   y = (Math.sqrt(3) / 2) * c
 *
 * Vertices:
 *   (1, 0, 0) -> (0, 0)
 *   (0, 1, 0) -> (1, 0)
 *   (0, 0, 1) -> (0.5, sqrt(3) / 2)
 */
export function projectTernaryPoint(a: number, b: number, c: number): TernaryCoords {
  const safeA = Number.isFinite(a) && a > 0 ? a : 0;
  const safeB = Number.isFinite(b) && b > 0 ? b : 0;
  const safeC = Number.isFinite(c) && c > 0 ? c : 0;
  const sum = safeA + safeB + safeC;

  if (sum <= 0) {
    return {
      a: 1 / 3,
      b: 1 / 3,
      c: 1 / 3,
      x: 0.5,
      y: TERNARY_HEIGHT / 3
    };
  }

  const na = safeA / sum;
  const nb = safeB / sum;
  const nc = safeC / sum;

  return {
    a: na,
    b: nb,
    c: nc,
    x: 0.5 * (2 * nb + nc),
    y: TERNARY_HEIGHT * nc
  };
}

/**
 * Projects a collection of ternary points and returns equilateral vertex
 * coordinates plus interior gridline segments (default at 20%, 40%, 60%, 80%).
 */
export function computeTernaryDataset(
  points: readonly TernaryPointInput[],
  opts: TernaryDatasetOptions = {}
): TernaryDataset {
  const vA = projectTernaryPoint(1, 0, 0);
  const vB = projectTernaryPoint(0, 1, 0);
  const vC = projectTernaryPoint(0, 0, 1);

  const vertices = {
    a: { x: vA.x, y: vA.y, label: opts.vertexLabels?.a ?? "A" },
    b: { x: vB.x, y: vB.y, label: opts.vertexLabels?.b ?? "B" },
    c: { x: vC.x, y: vC.y, label: opts.vertexLabels?.c ?? "C" }
  };

  const levels = opts.gridLevels ?? DEFAULT_GRID_LEVELS;
  const gridlines: TernaryGridline[] = [];
  for (let i = 0; i < levels.length; i += 1) {
    const level = levels[i];
    if (!Number.isFinite(level) || level <= 0 || level >= 1) continue;
    const pct = level * 100;
    const rem = 1 - level;

    // Constant a = level: from (level, rem, 0) to (level, 0, rem)
    const a1 = projectTernaryPoint(level, rem, 0);
    const a2 = projectTernaryPoint(level, 0, rem);
    gridlines.push({ axis: "a", level, pct, x1: a1.x, y1: a1.y, x2: a2.x, y2: a2.y });

    // Constant b = level: from (rem, level, 0) to (0, level, rem)
    const b1 = projectTernaryPoint(rem, level, 0);
    const b2 = projectTernaryPoint(0, level, rem);
    gridlines.push({ axis: "b", level, pct, x1: b1.x, y1: b1.y, x2: b2.x, y2: b2.y });

    // Constant c = level: from (rem, 0, level) to (0, rem, level)
    const c1 = projectTernaryPoint(rem, 0, level);
    const c2 = projectTernaryPoint(0, rem, level);
    gridlines.push({ axis: "c", level, pct, x1: c1.x, y1: c1.y, x2: c2.x, y2: c2.y });
  }

  const projected: TernaryProjectedPoint[] = [];
  let skippedCount = 0;

  for (let i = 0; i < points.length; i += 1) {
    const pt = points[i];
    if (
      !pt ||
      !Number.isFinite(pt.a) ||
      !Number.isFinite(pt.b) ||
      !Number.isFinite(pt.c) ||
      pt.a < 0 ||
      pt.b < 0 ||
      pt.c < 0 ||
      pt.a + pt.b + pt.c <= 0
    ) {
      skippedCount += 1;
      continue;
    }

    const coords = projectTernaryPoint(pt.a, pt.b, pt.c);
    projected.push({
      ...coords,
      rawA: pt.a,
      rawB: pt.b,
      rawC: pt.c,
      ...(pt.label !== undefined ? { label: pt.label } : {}),
      ...(pt.group !== undefined ? { group: pt.group } : {}),
      ...(pt.size !== undefined ? { size: pt.size } : {})
    });
  }

  return {
    points: projected,
    vertices,
    gridlines,
    skippedCount
  };
}
