/**
 * CSP-safe, zero-dependency TypeScript port of ggrepel's force-directed
 * non-overlapping text label placement solver with 2D Spatial Hash Grid
 * acceleration, extra obstacle avoidance, exact Ray-AABB leader-line clipping,
 * and optional quadratic Bézier leader paths.
 */

import {
  boxesOverlap,
  buildLeaderPath,
  clamp,
  clipRayToBox,
  type RepelSegment
} from "./geometry.js";
import { mulberry32 } from "./prng.js";
import { SpatialHashGrid } from "./spatialGrid.js";

export interface LabelNodeInput {
  id: string;
  anchorX: number;
  anchorY: number;
  width: number;
  height: number;
  pointRadius: number;
  priority: number;
  nudgeX?: number;
  nudgeY?: number;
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
  segmentCurvature?: number;
}

export interface RepelObstacle {
  x: number;
  y: number;
  radius: number;
}

export interface PlacedLabel {
  id: string;
  x: number;
  y: number;
  visible: boolean;
  overlapCount: number;
  segment: RepelSegment | null;
  curvedPath: string | null;
}

export interface RepelSolveMetrics {
  elapsedMs: number;
  iterations: number;
  totalLabels: number;
  visibleLabels: number;
  hiddenLabels: number;
  remainingOverlaps: number;
  labels: PlacedLabel[];
}

export function solveRepelWithMetrics(
  nodes: LabelNodeInput[],
  bounds: RepelPanelBounds,
  params: RepelParams,
  extraObstacles?: RepelObstacle[]
): RepelSolveMetrics {
  const n = nodes.length;
  if (n === 0) {
    return {
      elapsedMs: 0,
      iterations: 0,
      totalLabels: 0,
      visibleLabels: 0,
      hiddenLabels: 0,
      remainingOverlaps: 0,
      labels: []
    };
  }

  const t0 = performance.now();
  const rng = mulberry32(params.seed);

  const cx = new Float64Array(n);
  const cy = new Float64Array(n);
  const vx = new Float64Array(n);
  const vy = new Float64Array(n);
  const hw = new Float64Array(n);
  const hh = new Float64Array(n);
  const targetX = new Float64Array(n);
  const targetY = new Float64Array(n);

  const obsCount = extraObstacles ? extraObstacles.length : 0;
  const totalPoints = n + obsCount;
  const pxArr = new Float64Array(totalPoints);
  const pyArr = new Float64Array(totalPoints);
  const prArr = new Float64Array(totalPoints);

  let avgSpan = 0;
  for (let i = 0; i < n; i++) {
    const node = nodes[i];
    hw[i] = node.width / 2 + params.boxPadding;
    hh[i] = node.height / 2 + params.boxPadding;
    pxArr[i] = node.anchorX;
    pyArr[i] = node.anchorY;
    prArr[i] = node.pointRadius + params.pointPadding;
    avgSpan += Math.max(hw[i], hh[i]) * 2;

    const tx = node.anchorX + (node.nudgeX ?? 0);
    const ty = node.anchorY + (node.nudgeY ?? 0);
    targetX[i] = tx;
    targetY[i] = ty;

    const jx = params.direction === "y" ? 0 : (rng() - 0.5) * 1.0;
    const jy = params.direction === "x" ? 0 : (rng() - 0.5) * 1.0;
    cx[i] = clamp(tx + jx, bounds.left + hw[i], bounds.right - hw[i]);
    cy[i] = clamp(ty + jy, bounds.top + hh[i], bounds.bottom - hh[i]);
  }

  for (let o = 0; o < obsCount; o++) {
    const obs = extraObstacles![o];
    const idx = n + o;
    pxArr[idx] = obs.x;
    pyArr[idx] = obs.y;
    prArr[idx] = obs.radius + params.pointPadding;
  }

  // Deterministic crossing-free 1D pre-relaxation for vertical slopegraph stacks
  if (params.direction === "y" && n > 1) {
    const order = Array.from({ length: n }, (_, i) => i).sort(
      (a, b) => targetY[a] - targetY[b] || a - b
    );
    const gap = 0.5;
    // Forward pass: preserve monotonic vertical order among X-overlapping labels
    for (let p = 0; p < n; p++) {
      const i = order[p];
      let minY = bounds.top + hh[i];
      for (let q = 0; q < p; q++) {
        const j = order[q];
        if (Math.abs(cx[i] - cx[j]) < hw[i] + hw[j]) {
          const floorY = cy[j] + hh[j] + hh[i] + gap;
          if (floorY > minY) minY = floorY;
        }
      }
      if (cy[i] < minY) cy[i] = minY;
    }
    // Backward pass: keep stack inside panel bounds and centered near targets
    for (let p = n - 1; p >= 0; p--) {
      const i = order[p];
      let maxY = bounds.bottom - hh[i];
      for (let q = n - 1; q > p; q--) {
        const j = order[q];
        if (Math.abs(cx[i] - cx[j]) < hw[i] + hw[j]) {
          const ceilY = cy[j] - hh[j] - hh[i] - gap;
          if (ceilY < maxY) maxY = ceilY;
        }
      }
      if (cy[i] > maxY) cy[i] = maxY;
      cy[i] = clamp(cy[i], bounds.top + hh[i], bounds.bottom - hh[i]);
    }
    // Re-center each column shift toward original target centroid when feasible
    for (let p = 0; p < n; p++) {
      const i = order[p];
      let minY = bounds.top + hh[i];
      for (let q = 0; q < p; q++) {
        const j = order[q];
        if (Math.abs(cx[i] - cx[j]) < hw[i] + hw[j]) {
          const floorY = cy[j] + hh[j] + hh[i] + gap;
          if (floorY > minY) minY = floorY;
        }
      }
      let maxY = bounds.bottom - hh[i];
      for (let q = p + 1; q < n; q++) {
        const j = order[q];
        if (Math.abs(cx[i] - cx[j]) < hw[i] + hw[j]) {
          const ceilY = cy[j] - hh[j] - hh[i] - gap;
          if (ceilY < maxY) maxY = ceilY;
        }
      }
      if (minY <= maxY) {
        cy[i] = clamp(cy[i], minY, maxY);
      }
    }
  }

  const grid = new SpatialHashGrid(Math.max(32, avgSpan / n));
  const pointGrid = new SpatialHashGrid(32);
  for (let k = 0; k < totalPoints; k++) {
    const r = prArr[k];
    pointGrid.insert(k, pxArr[k] - r, pyArr[k] - r, pxArr[k] + r, pyArr[k] + r);
  }

  const stamp = new Int32Array(Math.max(n, totalPoints));
  let stampId = 1;

  const candidates: number[] = [];
  const fx = new Float64Array(n);
  const fy = new Float64Array(n);
  const overlapped = new Uint8Array(n);
  const damping = 0.7;

  const stepPhysics = (allowPull: boolean, cool: number) => {
    if (stampId > 0x70000000) {
      stamp.fill(0);
      stampId = 1;
    }

    grid.clear();
    for (let i = 0; i < n; i++) {
      grid.insert(i, cx[i] - hw[i], cy[i] - hh[i], cx[i] + hw[i], cy[i] + hh[i]);
    }

    fx.fill(0);
    fy.fill(0);
    overlapped.fill(0);
    let totalOverlaps = 0;

    for (let i = 0; i < n; i++) {
      const ax1 = cx[i] - hw[i];
      const ax2 = cx[i] + hw[i];
      const ay1 = cy[i] - hh[i];
      const ay2 = cy[i] + hh[i];

      // Box-Box repulsion via spatial hash (extent-normalized + MTV nudge)
      grid.query(ax1, ay1, ax2, ay2, stamp, ++stampId, candidates);
      for (let c = 0; c < candidates.length; c++) {
        const j = candidates[c];
        if (j <= i) continue;
        const bx1 = cx[j] - hw[j];
        const bx2 = cx[j] + hw[j];
        const by1 = cy[j] - hh[j];
        const by2 = cy[j] + hh[j];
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
          const effForce = params.force * 3.0;
          const push = effForce * (1.2 + 0.45 * Math.min(ox, oy));
          let px = (nx / nDist) * push;
          let py = (ny / nDist) * push;
          if (ox < oy && params.direction !== "y") {
            px += (dx >= 0 ? 1 : -1) * Math.min(ox * 0.35, 6);
          } else if (params.direction !== "x") {
            py += (dy >= 0 ? 1 : -1) * Math.min(oy * 0.35, 6);
          }
          if (params.direction !== "y") {
            fx[i] += px;
            fx[j] -= px;
          }
          if (params.direction !== "x") {
            fy[i] += py;
            fy[j] -= py;
          }
        }
      }

      // Box-Point repulsion via static spatial hash (extent-normalized + MTV nudge)
      pointGrid.query(ax1, ay1, ax2, ay2, stamp, ++stampId, candidates);
      for (let c = 0; c < candidates.length; c++) {
        const k = candidates[c];
        const pxk = pxArr[k];
        const pyk = pyArr[k];
        const r = prArr[k];
        if (boxesOverlap(ax1, ay1, ax2, ay2, pxk - r, pyk - r, pxk + r, pyk + r)) {
          totalOverlaps++;
          overlapped[i] = 1;
          let dx = cx[i] - pxk;
          let dy = cy[i] - pyk;
          if (Math.abs(dx) < 1e-4 && Math.abs(dy) < 1e-4) {
            dx = (rng() - 0.5) * 2;
            dy = -1.0;
          }
          const nx = dx / (hw[i] + r);
          const ny = dy / (hh[i] + r);
          const nDist = Math.hypot(nx, ny) + 1e-4;
          const ox = Math.min(ax2, pxk + r) - Math.max(ax1, pxk - r);
          const oy = Math.min(ay2, pyk + r) - Math.max(ay1, pyk - r);
          const effForce = params.force * 3.0;
          const push = effForce * (1.6 + 0.45 * Math.min(ox, oy));
          let px = (nx / nDist) * push;
          let py = (ny / nDist) * push;
          if (ox < oy && params.direction !== "y") {
            px += (dx >= 0 ? 1 : -1) * Math.min(ox * 0.4, 6);
          } else if (params.direction !== "x") {
            py += (dy >= 0 ? 1 : -1) * Math.min(oy * 0.4, 6);
          }
          if (params.direction !== "y") fx[i] += px;
          if (params.direction !== "x") fy[i] += py;
        }
      }
    }

    // Guarded Hookean Spring Pull (only when free AND pull step won't re-collide)
    if (allowPull && params.forcePull > 0) {
      for (let i = 0; i < n; i++) {
        if (overlapped[i]) continue;
        const pullX =
          params.direction === "y"
            ? 0
            : clamp((targetX[i] - cx[i]) * params.forcePull * 0.03, -1.5, 1.5);
        const pullY =
          params.direction === "x"
            ? 0
            : clamp((targetY[i] - cy[i]) * params.forcePull * 0.03, -1.5, 1.5);
        if (Math.abs(pullX) < 1e-3 && Math.abs(pullY) < 1e-3) continue;
        const candX = clamp(cx[i] + pullX, bounds.left + hw[i], bounds.right - hw[i]);
        const candY = clamp(cy[i] + pullY, bounds.top + hh[i], bounds.bottom - hh[i]);
        const cax1 = candX - hw[i];
        const cax2 = candX + hw[i];
        const cay1 = candY - hh[i];
        const cay2 = candY + hh[i];

        let blocked = false;
        grid.query(cax1, cay1, cax2, cay2, stamp, ++stampId, candidates);
        for (let c = 0; c < candidates.length; c++) {
          const j = candidates[c];
          if (j === i) continue;
          if (
            boxesOverlap(
              cax1,
              cay1,
              cax2,
              cay2,
              cx[j] - hw[j],
              cy[j] - hh[j],
              cx[j] + hw[j],
              cy[j] + hh[j]
            )
          ) {
            blocked = true;
            break;
          }
        }
        if (!blocked) {
          pointGrid.query(cax1, cay1, cax2, cay2, stamp, ++stampId, candidates);
          for (let c = 0; c < candidates.length; c++) {
            const k = candidates[c];
            const pxk = pxArr[k];
            const pyk = pyArr[k];
            const r = prArr[k];
            if (boxesOverlap(cax1, cay1, cax2, cay2, pxk - r, pyk - r, pxk + r, pyk + r)) {
              blocked = true;
              break;
            }
          }
        }
        if (!blocked) {
          fx[i] += pullX;
          fy[i] += pullY;
        } else {
          // Stop cleanly against the blocking obstacle to prevent pull/repel limit cycles
          vx[i] = 0;
          vy[i] = 0;
        }
      }
    }

    let maxSpeed = 0;
    for (let i = 0; i < n; i++) {
      vx[i] = params.direction === "y" ? 0 : clamp((vx[i] + fx[i] * cool) * damping, -24, 24);
      vy[i] = params.direction === "x" ? 0 : clamp((vy[i] + fy[i] * cool) * damping, -24, 24);
      if (params.direction !== "y") {
        cx[i] = clamp(cx[i] + vx[i], bounds.left + hw[i], bounds.right - hw[i]);
      }
      if (params.direction !== "x") {
        cy[i] = clamp(cy[i] + vy[i], bounds.top + hh[i], bounds.bottom - hh[i]);
      }
      maxSpeed = Math.max(maxSpeed, Math.hypot(vx[i], vy[i]));
    }

    return { totalOverlaps, maxSpeed };
  };

  let iterations = 0;
  let lastOverlaps = 0;
  let zeroOverlapStreak = 0;
  const pullCutoff = params.maxIter * 0.6;
  for (let iter = 0; iter < params.maxIter; iter++) {
    if (iter % 25 === 0 && performance.now() - t0 >= params.maxTimeMs) break;
    // For vertical slopegraphs, preserve the crossing-free 1D pre-relaxed stack
    // when it is already collision-free instead of pulling neighbors into bounce cycles.
    const allowPull =
      params.direction === "y" && iter === 0
        ? false
        : iter < pullCutoff && zeroOverlapStreak < 80;
    const cool = Math.max(0.25, 1 - iter / (params.maxIter * 1.2));
    const { totalOverlaps, maxSpeed } = stepPhysics(allowPull, cool);
    iterations++;
    lastOverlaps = totalOverlaps;
    if (totalOverlaps === 0) {
      zeroOverlapStreak++;
      if (maxSpeed < 0.08) break;
    } else {
      zeroOverlapStreak = 0;
    }
  }

  // Zero-pull separation pass for any remaining grazing overlaps
  if (lastOverlaps > 0) {
    for (let extra = 0; extra < 150; extra++) {
      if (extra % 25 === 0 && performance.now() - t0 >= params.maxTimeMs) break;
      const { totalOverlaps } = stepPhysics(false, 0.35);
      iterations++;
      lastOverlaps = totalOverlaps;
      if (totalOverlaps === 0) break;
    }
  }

  // Final overlap count via spatial grids + priority pruning
  grid.clear();
  for (let i = 0; i < n; i++) {
    grid.insert(i, cx[i] - hw[i], cy[i] - hh[i], cx[i] + hw[i], cy[i] + hh[i]);
  }

  const visible = new Uint8Array(n).fill(1);
  const counts = new Int32Array(n);
  let boxBoxPairs = 0;
  let boxPointOverlaps = 0;

  for (let i = 0; i < n; i++) {
    const ax1 = cx[i] - hw[i];
    const ax2 = cx[i] + hw[i];
    const ay1 = cy[i] - hh[i];
    const ay2 = cy[i] + hh[i];

    grid.query(ax1, ay1, ax2, ay2, stamp, ++stampId, candidates);
    for (let c = 0; c < candidates.length; c++) {
      const j = candidates[c];
      if (j <= i) continue;
      if (
        boxesOverlap(
          ax1,
          ay1,
          ax2,
          ay2,
          cx[j] - hw[j],
          cy[j] - hh[j],
          cx[j] + hw[j],
          cy[j] + hh[j]
        )
      ) {
        counts[i]++;
        counts[j]++;
        boxBoxPairs++;
      }
    }

    pointGrid.query(ax1, ay1, ax2, ay2, stamp, ++stampId, candidates);
    for (let c = 0; c < candidates.length; c++) {
      const k = candidates[c];
      const pxk = pxArr[k];
      const pyk = pyArr[k];
      const r = prArr[k];
      if (boxesOverlap(ax1, ay1, ax2, ay2, pxk - r, pyk - r, pxk + r, pyk + r)) {
        counts[i]++;
        boxPointOverlaps++;
      }
    }
  }

  if (Number.isFinite(params.maxOverlaps)) {
    const byLowPriority = Array.from({ length: n }, (_, i) => i).sort(
      (a, b) => nodes[a].priority - nodes[b].priority
    );
    for (const idx of byLowPriority) {
      if (visible[idx] && counts[idx] > params.maxOverlaps) {
        visible[idx] = 0;
        const ax1 = cx[idx] - hw[idx];
        const ax2 = cx[idx] + hw[idx];
        const ay1 = cy[idx] - hh[idx];
        const ay2 = cy[idx] + hh[idx];

        grid.query(ax1, ay1, ax2, ay2, stamp, ++stampId, candidates);
        for (let c = 0; c < candidates.length; c++) {
          const j = candidates[c];
          if (j === idx || !visible[j]) continue;
          if (
            boxesOverlap(
              ax1,
              ay1,
              ax2,
              ay2,
              cx[j] - hw[j],
              cy[j] - hh[j],
              cx[j] + hw[j],
              cy[j] + hh[j]
            )
          ) {
            counts[j]--;
            boxBoxPairs--;
          }
        }

        pointGrid.query(ax1, ay1, ax2, ay2, stamp, ++stampId, candidates);
        for (let c = 0; c < candidates.length; c++) {
          const k = candidates[c];
          const pxk = pxArr[k];
          const pyk = pyArr[k];
          const r = prArr[k];
          if (boxesOverlap(ax1, ay1, ax2, ay2, pxk - r, pyk - r, pxk + r, pyk + r)) {
            boxPointOverlaps--;
          }
        }
        counts[idx] = 0;
      }
    }
  }

  let visibleLabels = 0;
  const curvature = params.segmentCurvature;
  const labels: PlacedLabel[] = new Array(n);
  for (let i = 0; i < n; i++) {
    const node = nodes[i];
    const isVisible = visible[i] === 1;
    if (isVisible) visibleLabels++;
    const segment = isVisible
      ? clipRayToBox(
          cx[i],
          cy[i],
          hw[i],
          hh[i],
          node.anchorX,
          node.anchorY,
          prArr[i],
          params.minSegmentLength
        )
      : null;
    const curvedPath =
      segment && curvature
        ? buildLeaderPath(segment, curvature).svgPath
        : null;
    labels[i] = {
      id: node.id,
      x: cx[i],
      y: cy[i],
      visible: isVisible,
      overlapCount: counts[i],
      segment,
      curvedPath
    };
  }

  const elapsedMs = performance.now() - t0;
  return {
    elapsedMs,
    iterations,
    totalLabels: n,
    visibleLabels,
    hiddenLabels: n - visibleLabels,
    remainingOverlaps: boxBoxPairs + boxPointOverlaps,
    labels
  };
}

export function solveRepelLabels(
  nodes: LabelNodeInput[],
  bounds: RepelPanelBounds,
  params: RepelParams,
  extraObstacles?: RepelObstacle[]
): PlacedLabel[] {
  return solveRepelWithMetrics(nodes, bounds, params, extraObstacles).labels;
}
