/**
 * Pure geometry helpers for AABB collision detection, Ray-AABB leader-line
 * clipping, and optional quadratic Bézier leader path construction.
 */

export interface RepelSegment {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
}

export interface LeaderPath {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  cx?: number;
  cy?: number;
  svgPath: string;
}

export function clamp(v: number, lo: number, hi: number): number {
  if (lo > hi) return (lo + hi) / 2;
  return Math.min(Math.max(v, lo), hi);
}

export function boxesOverlap(
  ax1: number,
  ay1: number,
  ax2: number,
  ay2: number,
  bx1: number,
  by1: number,
  bx2: number,
  by2: number
): boolean {
  return ax1 < bx2 && ax2 > bx1 && ay1 < by2 && ay2 > by1;
}

export function clipRayToBox(
  cx: number,
  cy: number,
  halfW: number,
  halfH: number,
  ax: number,
  ay: number,
  pointPad: number,
  minLen: number
): RepelSegment | null {
  const dx = ax - cx;
  const dy = ay - cy;
  const dist = Math.hypot(dx, dy);
  if (dist < 1e-6) return null;

  const tx = Math.abs(dx) > 1e-6 ? halfW / Math.abs(dx) : Infinity;
  const ty = Math.abs(dy) > 1e-6 ? halfH / Math.abs(dy) : Infinity;
  const t = Math.min(tx, ty, 1);

  const x1 = cx + dx * t;
  const y1 = cy + dy * t;
  const x2 = ax - (dx / dist) * pointPad;
  const y2 = ay - (dy / dist) * pointPad;

  const len = Math.hypot(x2 - x1, y2 - y1);
  if (len < minLen || (x2 - x1) * dx + (y2 - y1) * dy <= 0) return null;
  return { x1, y1, x2, y2 };
}

export function buildLeaderPath(
  segment: RepelSegment,
  curvature?: number
): LeaderPath {
  const { x1, y1, x2, y2 } = segment;
  if (!curvature || !Number.isFinite(curvature)) {
    return {
      x1,
      y1,
      x2,
      y2,
      svgPath: `M ${x1} ${y1} L ${x2} ${y2}`
    };
  }

  const dx = x2 - x1;
  const dy = y2 - y1;
  const len = Math.hypot(dx, dy);
  if (len < 1e-6) {
    return {
      x1,
      y1,
      x2,
      y2,
      svgPath: `M ${x1} ${y1} L ${x2} ${y2}`
    };
  }

  const mx = (x1 + x2) / 2;
  const my = (y1 + y2) / 2;
  const nx = -dy / len;
  const ny = dx / len;
  const offset = len * curvature;
  const cx = mx + nx * offset;
  const cy = my + ny * offset;

  return {
    x1,
    y1,
    x2,
    y2,
    cx,
    cy,
    svgPath: `M ${x1} ${y1} Q ${cx} ${cy} ${x2} ${y2}`
  };
}
