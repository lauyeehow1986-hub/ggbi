export interface RepelLabelInput {
  id: string;
  x: number;
  y: number;
  width: number;
  height: number;
  pointRadius?: number;
  priority?: number;
}

export interface RepelConfig {
  panelWidth: number;
  panelHeight: number;
  boxPadding?: number;
  pointPadding?: number;
  force?: number;
  forcePull?: number;
  maxIter?: number;
  maxTimeMs?: number;
  maxOverlaps?: number;
  minSegmentLength?: number;
  direction?: "both" | "x" | "y";
  seed?: number;
}

export interface RepelLabelOutput {
  id: string;
  anchorX: number;
  anchorY: number;
  x: number;
  y: number;
  width: number;
  height: number;
  visible: boolean;
  overlapCount: number;
  segment: { x1: number; y1: number; x2: number; y2: number } | null;
}

export interface RepelBenchmarkResult {
  elapsedMs: number;
  iterations: number;
  totalLabels: number;
  visibleLabels: number;
  hiddenLabels: number;
  remainingOverlaps: number;
  labels: RepelLabelOutput[];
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

function clamp(v: number, lo: number, hi: number): number {
  if (lo > hi) return (lo + hi) / 2;
  return Math.min(Math.max(v, lo), hi);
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

  public query(
    minX: number,
    minY: number,
    maxX: number,
    maxY: number,
    stamp: Int32Array,
    stampId: number,
    out: number[]
  ): void {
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

function boxesOverlap(
  ax1: number, ay1: number, ax2: number, ay2: number,
  bx1: number, by1: number, bx2: number, by2: number
): boolean {
  return ax1 < bx2 && ax2 > bx1 && ay1 < by2 && ay2 > by1;
}

function clipSegmentToBox(
  cx: number, cy: number, halfW: number, halfH: number,
  ax: number, ay: number, pointPad: number, minLen: number
): { x1: number; y1: number; x2: number; y2: number } | null {
  const dx = ax - cx;
  const dy = ay - cy;
  const dist = Math.hypot(dx, dy);
  if (dist < 1e-6) return null;

  const tx = Math.abs(dx) > 1e-6 ? halfW / Math.abs(dx) : Infinity;
  const ty = Math.abs(dy) > 1e-6 ? halfH / Math.abs(dy) : Infinity;
  const tBox = Math.min(tx, ty, 1);

  const sx1 = cx + dx * tBox;
  const sy1 = cy + dy * tBox;

  const ux = dx / dist;
  const uy = dy / dist;
  const sx2 = ax - ux * pointPad;
  const sy2 = ay - uy * pointPad;

  const segLen = Math.hypot(sx2 - sx1, sy2 - sy1);
  if (segLen < minLen || (sx2 - sx1) * dx + (sy2 - sy1) * dy <= 0) {
    return null;
  }
  return {
    x1: Number(sx1.toFixed(2)),
    y1: Number(sy1.toFixed(2)),
    x2: Number(sx2.toFixed(2)),
    y2: Number(sy2.toFixed(2))
  };
}

export function runGgrepelSimulation(
  inputs: RepelLabelInput[],
  config: RepelConfig
): RepelBenchmarkResult {
  const t0 = performance.now();
  const boxPad = config.boxPadding ?? 4;
  const pointPad = config.pointPadding ?? 4;
  const force = (config.force ?? 1.0) * 3.0;
  const forcePull = config.forcePull ?? 1.0;
  const maxIter = config.maxIter ?? 1500;
  const maxTimeMs = config.maxTimeMs ?? 200;
  const maxOverlaps = config.maxOverlaps ?? 10;
  const minSegLen = config.minSegmentLength ?? 6;
  const direction = config.direction ?? "both";
  const rng = mulberry32(config.seed ?? 42);

  const n = inputs.length;
  const cx = new Float64Array(n);
  const cy = new Float64Array(n);
  const vx = new Float64Array(n);
  const vy = new Float64Array(n);
  const hw = new Float64Array(n);
  const hh = new Float64Array(n);
  const pr = new Float64Array(n);

  let avgSpan = 0;
  for (let i = 0; i < n; i++) {
    const item = inputs[i];
    hw[i] = item.width / 2 + boxPad;
    hh[i] = item.height / 2 + boxPad;
    pr[i] = (item.pointRadius ?? 3.5) + pointPad;
    avgSpan += Math.max(hw[i], hh[i]) * 2;
    const jx = direction === "y" ? 0 : (rng() - 0.5) * 1.0;
    const jy = direction === "x" ? 0 : (rng() - 0.5) * 1.0;
    cx[i] = clamp(item.x + jx, hw[i], config.panelWidth - hw[i]);
    cy[i] = clamp(item.y + jy, hh[i], config.panelHeight - hh[i]);
  }

  const grid = new SpatialHashGrid(Math.max(32, n > 0 ? avgSpan / n : 32));
  const pointGrid = new SpatialHashGrid(32);
  for (let i = 0; i < n; i++) {
    const p = inputs[i];
    pointGrid.insert(i, p.x - pr[i], p.y - pr[i], p.x + pr[i], p.y + pr[i]);
  }

  const stamp = new Int32Array(n);
  let stampId = 1;
  const candidates: number[] = [];
  const fx = new Float64Array(n);
  const fy = new Float64Array(n);
  const overlapped = new Uint8Array(n);

  let iter = 0;
  let lastOverlaps = 0;
  const damping = 0.7;

  const stepPhysics = (allowPull: boolean, cool: number) => {
    grid.clear();
    for (let i = 0; i < n; i++) {
      grid.insert(i, cx[i] - hw[i], cy[i] - hh[i], cx[i] + hw[i], cy[i] + hh[i]);
    }

    fx.fill(0);
    fy.fill(0);
    overlapped.fill(0);
    let totalOverlaps = 0;

    for (let i = 0; i < n; i++) {
      const ax1 = cx[i] - hw[i], ax2 = cx[i] + hw[i];
      const ay1 = cy[i] - hh[i], ay2 = cy[i] + hh[i];

      // 1. Box-Box repulsion via spatial hash (extent-normalized + MTV nudge)
      grid.query(ax1, ay1, ax2, ay2, stamp, ++stampId, candidates);
      for (let c = 0; c < candidates.length; c++) {
        const j = candidates[c];
        if (j <= i) continue;
        const bx1 = cx[j] - hw[j], bx2 = cx[j] + hw[j];
        const by1 = cy[j] - hh[j], by2 = cy[j] + hh[j];
        if (boxesOverlap(ax1, ay1, ax2, ay2, bx1, by1, bx2, by2)) {
          totalOverlaps++;
          overlapped[i] = 1;
          overlapped[j] = 1;
          let dx = cx[i] - cx[j];
          let dy = cy[i] - cy[j];
          if (Math.abs(dx) < 1e-4 && Math.abs(dy) < 1e-4) {
            dx = (rng() - 0.5) * 2;
            dy = (rng() - 0.5) * 2;
          }
          const nx = dx / (hw[i] + hw[j]);
          const ny = dy / (hh[i] + hh[j]);
          const nDist = Math.hypot(nx, ny) + 1e-4;
          const ox = Math.min(ax2, bx2) - Math.max(ax1, bx1);
          const oy = Math.min(ay2, by2) - Math.max(ay1, by1);
          const push = force * (1.2 + 0.45 * Math.min(ox, oy));
          let px = (nx / nDist) * push;
          let py = (ny / nDist) * push;
          if (ox < oy && direction !== "y") {
            px += (dx >= 0 ? 1 : -1) * Math.min(ox * 0.35, 6);
          } else if (direction !== "x") {
            py += (dy >= 0 ? 1 : -1) * Math.min(oy * 0.35, 6);
          }
          if (direction !== "y") { fx[i] += px; fx[j] -= px; }
          if (direction !== "x") { fy[i] += py; fy[j] -= py; }
        }
      }

      // 2. Box-Point repulsion via static spatial hash (extent-normalized + MTV nudge)
      pointGrid.query(ax1, ay1, ax2, ay2, stamp, ++stampId, candidates);
      for (let c = 0; c < candidates.length; c++) {
        const k = candidates[c];
        const p = inputs[k];
        const r = pr[k];
        if (boxesOverlap(ax1, ay1, ax2, ay2, p.x - r, p.y - r, p.x + r, p.y + r)) {
          totalOverlaps++;
          overlapped[i] = 1;
          let dx = cx[i] - p.x;
          let dy = cy[i] - p.y;
          if (Math.abs(dx) < 1e-4 && Math.abs(dy) < 1e-4) {
            dx = (rng() - 0.5) * 2;
            dy = -1.0;
          }
          const nx = dx / (hw[i] + r);
          const ny = dy / (hh[i] + r);
          const nDist = Math.hypot(nx, ny) + 1e-4;
          const ox = Math.min(ax2, p.x + r) - Math.max(ax1, p.x - r);
          const oy = Math.min(ay2, p.y + r) - Math.max(ay1, p.y - r);
          const push = force * (1.6 + 0.45 * Math.min(ox, oy));
          let px = (nx / nDist) * push;
          let py = (ny / nDist) * push;
          if (ox < oy && direction !== "y") {
            px += (dx >= 0 ? 1 : -1) * Math.min(ox * 0.4, 6);
          } else if (direction !== "x") {
            py += (dy >= 0 ? 1 : -1) * Math.min(oy * 0.4, 6);
          }
          if (direction !== "y") fx[i] += px;
          if (direction !== "x") fy[i] += py;
        }
      }
    }

    // 3. Guarded Hookean Spring Pull (only when free AND pull step won't re-collide)
    if (allowPull && forcePull > 0) {
      for (let i = 0; i < n; i++) {
        if (overlapped[i]) continue;
        const pullX = direction === "y" ? 0 : clamp((inputs[i].x - cx[i]) * forcePull * 0.03, -1.5, 1.5);
        const pullY = direction === "x" ? 0 : clamp((inputs[i].y - cy[i]) * forcePull * 0.03, -1.5, 1.5);
        const candX = clamp(cx[i] + pullX, hw[i], config.panelWidth - hw[i]);
        const candY = clamp(cy[i] + pullY, hh[i], config.panelHeight - hh[i]);
        const cax1 = candX - hw[i], cax2 = candX + hw[i];
        const cay1 = candY - hh[i], cay2 = candY + hh[i];

        let blocked = false;
        grid.query(cax1, cay1, cax2, cay2, stamp, ++stampId, candidates);
        for (let c = 0; c < candidates.length; c++) {
          const j = candidates[c];
          if (j === i) continue;
          if (boxesOverlap(cax1, cay1, cax2, cay2, cx[j] - hw[j], cy[j] - hh[j], cx[j] + hw[j], cy[j] + hh[j])) {
            blocked = true;
            break;
          }
        }
        if (!blocked) {
          pointGrid.query(cax1, cay1, cax2, cay2, stamp, ++stampId, candidates);
          for (let c = 0; c < candidates.length; c++) {
            const k = candidates[c];
            const p = inputs[k];
            const r = pr[k];
            if (boxesOverlap(cax1, cay1, cax2, cay2, p.x - r, p.y - r, p.x + r, p.y + r)) {
              blocked = true;
              break;
            }
          }
        }
        if (!blocked) {
          fx[i] += pullX;
          fy[i] += pullY;
        } else {
          vx[i] *= 0.5;
          vy[i] *= 0.5;
        }
      }
    }

    // 4. Integrate + velocity cap + clamp
    let maxStep = 0;
    for (let i = 0; i < n; i++) {
      vx[i] = clamp((vx[i] + fx[i] * cool) * damping, -24, 24);
      vy[i] = clamp((vy[i] + fy[i] * cool) * damping, -24, 24);
      cx[i] = clamp(cx[i] + vx[i], hw[i], config.panelWidth - hw[i]);
      cy[i] = clamp(cy[i] + vy[i], hh[i], config.panelHeight - hh[i]);
      maxStep = Math.max(maxStep, Math.hypot(vx[i], vy[i]));
    }

    return { overlaps: totalOverlaps, maxStep };
  };

  for (; iter < maxIter; iter++) {
    if (iter % 25 === 0 && performance.now() - t0 >= maxTimeMs) break;
    const allowPull = iter < maxIter * 0.6;
    const cool = Math.max(0.25, 1 - iter / (maxIter * 1.2));
    const { overlaps, maxStep } = stepPhysics(allowPull, cool);
    lastOverlaps = overlaps;
    if (overlaps === 0 && maxStep < 0.08) {
      iter++;
      break;
    }
  }

  // Zero-pull separation pass for any remaining grazing overlaps
  if (lastOverlaps > 0) {
    for (let extra = 0; extra < 150; extra++) {
      if (extra % 25 === 0 && performance.now() - t0 >= maxTimeMs) break;
      const { overlaps } = stepPhysics(false, 0.35);
      iter++;
      lastOverlaps = overlaps;
      if (overlaps === 0) break;
    }
  }

  // Overlap counting & priority pruning
  const visible = new Uint8Array(n).fill(1);
  const overlapCounts = new Int32Array(n);

  const recomputeOverlaps = () => {
    overlapCounts.fill(0);
    for (let i = 0; i < n; i++) {
      if (!visible[i]) continue;
      for (let j = i + 1; j < n; j++) {
        if (!visible[j]) continue;
        if (boxesOverlap(
          cx[i] - hw[i], cy[i] - hh[i], cx[i] + hw[i], cy[i] + hh[i],
          cx[j] - hw[j], cy[j] - hh[j], cx[j] + hw[j], cy[j] + hh[j]
        )) {
          overlapCounts[i]++;
          overlapCounts[j]++;
        }
      }
      for (let k = 0; k < n; k++) {
        const p = inputs[k];
        const r = pr[k];
        if (boxesOverlap(
          cx[i] - hw[i], cy[i] - hh[i], cx[i] + hw[i], cy[i] + hh[i],
          p.x - r, p.y - r, p.x + r, p.y + r
        )) {
          overlapCounts[i]++;
        }
      }
    }
  };

  recomputeOverlaps();
  if (Number.isFinite(maxOverlaps)) {
    const order = Array.from({ length: n }, (_, i) => i).sort(
      (a, b) => (inputs[a].priority ?? 0) - (inputs[b].priority ?? 0)
    );
    for (const idx of order) {
      if (visible[idx] && overlapCounts[idx] > maxOverlaps) {
        visible[idx] = 0;
        recomputeOverlaps();
      }
    }
  }

  let visibleLabels = 0;
  let remainingOverlaps = 0;
  const labels: RepelLabelOutput[] = inputs.map((item, i) => {
    const isVis = visible[i] === 1;
    if (isVis) {
      visibleLabels++;
      remainingOverlaps += overlapCounts[i];
    }
    return {
      id: item.id,
      anchorX: item.x,
      anchorY: item.y,
      x: Number(cx[i].toFixed(2)),
      y: Number(cy[i].toFixed(2)),
      width: item.width,
      height: item.height,
      visible: isVis,
      overlapCount: overlapCounts[i],
      segment: isVis
        ? clipSegmentToBox(cx[i], cy[i], hw[i], hh[i], item.x, item.y, pr[i], minSegLen)
        : null
    };
  });

  return {
    elapsedMs: Number((performance.now() - t0).toFixed(2)),
    iterations: iter,
    totalLabels: n,
    visibleLabels,
    hiddenLabels: n - visibleLabels,
    remainingOverlaps,
    labels
  };
}
