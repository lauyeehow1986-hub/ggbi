/**
 * CSP-safe, zero-dependency TypeScript port of ggrepel's force-directed
 * non-overlapping text label placement solver with 2D Spatial Hash Grid
 * acceleration and exact Ray-AABB leader-line clipping.
 *
 * Certified Power BI Visual compliant:
 *  - Zero eval / new Function
 *  - Zero Math.random() (deterministic Mulberry32 PRNG)
 *  - Hard wall-clock budget (maxTimeMs) to prevent iframe stalls
 */

export interface LabelNodeInput {
  id: string;
  anchorX: number;
  anchorY: number;
  width: number;
  height: number;
  pointRadius: number;
  priority: number;
}

export interface RepelPanelBounds {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

export interface RepelParams {
  boxPadding: number;
  pointPadding: number;
  force: number;
  forcePull: number;
  maxIter: number;
  maxTimeMs: number;
  maxOverlaps: number;
  minSegmentLength: number;
  direction: "both" | "x" | "y";
  seed: number;
}

export interface PlacedLabel {
  id: string;
  x: number;
  y: number;
  visible: boolean;
  overlapCount: number;
  segment: { x1: number; y1: number; x2: number; y2: number } | null;
}

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

class SpatialHashGrid {
  private readonly cellSize: number;
  private readonly buckets = new Map<number, number[]>();

  constructor(cellSize: number) {
    this.cellSize = Math.max(16, cellSize);
  }

  public clear(): void {
    this.buckets.clear();
  }

  private key(cx: number, cy: number): number {
    return ((cx + 32768) << 16) ^ (cy + 32768);
  }

  public insert(idx: number, minX: number, minY: number, maxX: number, maxY: number): void {
    const x0 = Math.floor(minX / this.cellSize);
    const x1 = Math.floor(maxX / this.cellSize);
    const y0 = Math.floor(minY / this.cellSize);
    const y1 = Math.floor(maxY / this.cellSize);
    for (let gx = x0; gx <= x1; gx++) {
      for (let gy = y0; gy <= y1; gy++) {
        const k = this.key(gx, gy);
        let list = this.buckets.get(k);
        if (!list) {
          list = [];
          this.buckets.set(k, list);
        }
        list.push(idx);
      }
    }
  }

  public query(minX: number, minY: number, maxX: number, maxY: number, stamp: Int32Array, stampId: number, out: number[]): void {
    out.length = 0;
    const x0 = Math.floor(minX / this.cellSize);
    const x1 = Math.floor(maxX / this.cellSize);
    const y0 = Math.floor(minY / this.cellSize);
    const y1 = Math.floor(maxY / this.cellSize);
    for (let gx = x0; gx <= x1; gx++) {
      for (let gy = y0; gy <= y1; gy++) {
        const list = this.buckets.get(this.key(gx, gy));
        if (!list) continue;
        for (let i = 0; i < list.length; i++) {
          const id = list[i];
          if (stamp[id] !== stampId) {
            stamp[id] = stampId;
            out.push(id);
          }
        }
      }
    }
  }
}

export function solveRepelLabels(
  nodes: LabelNodeInput[],
  bounds: RepelPanelBounds,
  params: RepelParams
): PlacedLabel[] {
  const n = nodes.length;
  if (n === 0) return [];

  const t0 = performance.now();
  const rng = mulberry32(params.seed);
  const cx = new Float64Array(n);
  const cy = new Float64Array(n);
  const vx = new Float64Array(n);
  const vy = new Float64Array(n);
  const hw = new Float64Array(n);
  const hh = new Float64Array(n);
  const pr = new Float64Array(n);

  let avgSpan = 0;
  for (let i = 0; i < n; i++) {
    const node = nodes[i];
    hw[i] = node.width / 2 + params.boxPadding;
    hh[i] = node.height / 2 + params.boxPadding;
    pr[i] = node.pointRadius + params.pointPadding;
    avgSpan += Math.max(hw[i], hh[i]) * 2;
    const jx = params.direction === "y" ? 0 : (rng() - 0.5) * 1.0;
    const jy = params.direction === "x" ? 0 : (rng() - 0.5) * 1.0;
    cx[i] = clamp(node.anchorX + jx, bounds.left + hw[i], bounds.right - hw[i]);
    cy[i] = clamp(node.anchorY + jy, bounds.top + hh[i], bounds.bottom - hh[i]);
  }

  const grid = new SpatialHashGrid(Math.max(32, avgSpan / n));
  const pointGrid = new SpatialHashGrid(32);
  for (let i = 0; i < n; i++) {
    const p = nodes[i];
    pointGrid.insert(i, p.anchorX - pr[i], p.anchorY - pr[i], p.anchorX + pr[i], p.anchorY + pr[i]);
  }

  const stamp = new Int32Array(n);
  let stampId = 1;
  const candidates: number[] = [];
  const damping = 0.72;

  for (let iter = 0; iter < params.maxIter; iter++) {
    if (iter % 20 === 0 && performance.now() - t0 >= params.maxTimeMs) break;

    grid.clear();
    for (let i = 0; i < n; i++) {
      grid.insert(i, cx[i] - hw[i], cy[i] - hh[i], cx[i] + hw[i], cy[i] + hh[i]);
    }

    const fx = new Float64Array(n);
    const fy = new Float64Array(n);
    const overlapped = new Uint8Array(n);
    let totalOverlaps = 0;

    for (let i = 0; i < n; i++) {
      const ax1 = cx[i] - hw[i], ax2 = cx[i] + hw[i];
      const ay1 = cy[i] - hh[i], ay2 = cy[i] + hh[i];

      // Box-Box repulsion via spatial hash
      grid.query(ax1, ay1, ax2, ay2, stamp, ++stampId, candidates);
      for (let c = 0; c < candidates.length; c++) {
        const j = candidates[c];
        if (j <= i) continue;
        const bx1 = cx[j] - hw[j], bx2 = cx[j] + hw[j];
        const by1 = cy[j] - hh[j], by2 = cy[j] + hh[j];
        if (ax1 < bx2 && ax2 > bx1 && ay1 < by2 && ay2 > by1) {
          totalOverlaps++;
          overlapped[i] = 1;
          overlapped[j] = 1;
          let dx = cx[i] - cx[j];
          let dy = cy[i] - cy[j];
          if (Math.abs(dx) < 1e-4 && Math.abs(dy) < 1e-4) {
            dx = (rng() - 0.5) * 2;
            dy = (rng() - 0.5) * 2;
          }
          const ox = Math.min(ax2, bx2) - Math.max(ax1, bx1);
          const oy = Math.min(ay2, by2) - Math.max(ay1, by1);
          const dist = Math.hypot(dx, dy) + 1e-4;
          const push = params.force * (0.45 + 0.35 * Math.min(ox, oy));
          if (params.direction !== "y") { fx[i] += (dx / dist) * push; fx[j] -= (dx / dist) * push; }
          if (params.direction !== "x") { fy[i] += (dy / dist) * push; fy[j] -= (dy / dist) * push; }
        }
      }

      // Box-Point repulsion via static spatial hash
      pointGrid.query(ax1, ay1, ax2, ay2, stamp, ++stampId, candidates);
      for (let c = 0; c < candidates.length; c++) {
        const k = candidates[c];
        const p = nodes[k];
        const r = pr[k];
        if (ax1 < p.anchorX + r && ax2 > p.anchorX - r && ay1 < p.anchorY + r && ay2 > p.anchorY - r) {
          totalOverlaps++;
          overlapped[i] = 1;
          let dx = cx[i] - p.anchorX;
          let dy = cy[i] - p.anchorY;
          if (Math.abs(dx) < 1e-4 && Math.abs(dy) < 1e-4) {
            dx = (rng() - 0.5) * 2;
            dy = -1.0;
          }
          const dist = Math.hypot(dx, dy) + 1e-4;
          const push = params.force * 1.45;
          if (params.direction !== "y") fx[i] += (dx / dist) * push;
          if (params.direction !== "x") fy[i] += (dy / dist) * push;
        }
      }
    }

    let maxSpeed = 0;
    const cool = Math.max(0.15, 1 - iter / (params.maxIter * 1.1));
    for (let i = 0; i < n; i++) {
      const pull = overlapped[i] ? 0.025 : 0.08;
      if (params.direction !== "y") fx[i] += (nodes[i].anchorX - cx[i]) * params.forcePull * pull;
      if (params.direction !== "x") fy[i] += (nodes[i].anchorY - cy[i]) * params.forcePull * pull;

      vx[i] = (vx[i] + fx[i] * cool) * damping;
      vy[i] = (vy[i] + fy[i] * cool) * damping;
      cx[i] = clamp(cx[i] + vx[i], bounds.left + hw[i], bounds.right - hw[i]);
      cy[i] = clamp(cy[i] + vy[i], bounds.top + hh[i], bounds.bottom - hh[i]);
      maxSpeed = Math.max(maxSpeed, Math.hypot(vx[i], vy[i]));
    }

    if (totalOverlaps === 0 && maxSpeed < 0.08) break;
  }

  // Final overlap count + priority pruning
  const visible = new Uint8Array(n).fill(1);
  const counts = new Int32Array(n);

  const tally = () => {
    counts.fill(0);
    for (let i = 0; i < n; i++) {
      if (!visible[i]) continue;
      for (let j = i + 1; j < n; j++) {
        if (!visible[j]) continue;
        if (cx[i] - hw[i] < cx[j] + hw[j] && cx[i] + hw[i] > cx[j] - hw[j] &&
            cy[i] - hh[i] < cy[j] + hh[j] && cy[i] + hh[i] > cy[j] - hh[j]) {
          counts[i]++;
          counts[j]++;
        }
      }
      for (let k = 0; k < n; k++) {
        const p = nodes[k];
        const r = pr[k];
        if (cx[i] - hw[i] < p.anchorX + r && cx[i] + hw[i] > p.anchorX - r &&
            cy[i] - hh[i] < p.anchorY + r && cy[i] + hh[i] > p.anchorY - r) {
          counts[i]++;
        }
      }
    }
  };

  tally();
  if (Number.isFinite(params.maxOverlaps)) {
    const byLowPriority = Array.from({ length: n }, (_, i) => i).sort((a, b) => nodes[a].priority - nodes[b].priority);
    for (const idx of byLowPriority) {
      if (visible[idx] && counts[idx] > params.maxOverlaps) {
        visible[idx] = 0;
        tally();
      }
    }
  }

  return nodes.map((node, i) => ({
    id: node.id,
    x: cx[i],
    y: cy[i],
    visible: visible[i] === 1,
    overlapCount: counts[i],
    segment: visible[i] === 1
      ? clipRayToBox(cx[i], cy[i], hw[i], hh[i], node.anchorX, node.anchorY, pr[i], params.minSegmentLength)
      : null
  }));
}

function clamp(v: number, lo: number, hi: number): number {
  if (lo > hi) return (lo + hi) / 2;
  return Math.min(Math.max(v, lo), hi);
}

function clipRayToBox(
  cx: number, cy: number, halfW: number, halfH: number,
  ax: number, ay: number, pointPad: number, minLen: number
): { x1: number; y1: number; x2: number; y2: number } | null {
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
