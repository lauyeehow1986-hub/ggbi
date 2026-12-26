export interface Point2D<TSelectionId = unknown> {
  x: number;
  y: number;
  label: string;
  selectionId: TSelectionId;
}

export interface DensityGrid2D {
  width: number;
  height: number;
  values: number[];
  xDomain: [number, number];
  yDomain: [number, number];
  maxDensity: number;
}

function asNumeric(v: unknown): number | null {
  if (v === null || v === undefined) return null;
  if (v instanceof Date) {
    const ms = v.getTime();
    return Number.isFinite(ms) ? ms : null;
  }
  if (typeof v === "number") {
    return Number.isFinite(v) ? v : null;
  }
  if (typeof v === "string") {
    const s = v.trim();
    if (s === "") return null;
    const n = Number(s);
    return Number.isFinite(n) ? n : null;
  }
  return null;
}

export function extractNumericPoints<TSelectionId>(
  rows: Array<{
    rowIndex: number;
    x?: string | number | Date | null;
    y?: number | null;
    label?: string | null;
    selectionId: TSelectionId;
  }>
): Point2D<TSelectionId>[] {
  const out: Point2D<TSelectionId>[] = [];
  for (const r of rows) {
    const xv = asNumeric(r.x);
    const yv = typeof r.y === "number" && Number.isFinite(r.y) ? r.y : null;
    if (xv === null || yv === null) continue;
    const label =
      r.label !== null && r.label !== undefined && String(r.label).trim() !== ""
        ? String(r.label).trim()
        : `P${r.rowIndex + 1}`;
    out.push({ x: xv, y: yv, label, selectionId: r.selectionId });
  }
  return out;
}

function computeStd(values: readonly number[]): number {
  const n = values.length;
  if (n < 2) return 0;
  let sum = 0;
  for (let i = 0; i < n; i++) sum += values[i];
  const mean = sum / n;
  let sq = 0;
  for (let i = 0; i < n; i++) {
    const d = values[i] - mean;
    sq += d * d;
  }
  return Math.sqrt(sq / (n - 1));
}

export function computeDensityGrid2D<TSelectionId>(
  points: Point2D<TSelectionId>[],
  gridW = 36,
  gridH = 36
): DensityGrid2D {
  const width = Math.max(4, Math.min(128, Math.trunc(gridW)));
  const height = Math.max(4, Math.min(128, Math.trunc(gridH)));
  const values = new Array<number>(width * height).fill(0);

  if (points.length === 0) {
    return {
      width,
      height,
      values,
      xDomain: [0, 1],
      yDomain: [0, 1],
      maxDensity: 0
    };
  }

  let xMin = Infinity;
  let xMax = -Infinity;
  let yMin = Infinity;
  let yMax = -Infinity;
  const xs: number[] = [];
  const ys: number[] = [];

  for (const p of points) {
    if (!Number.isFinite(p.x) || !Number.isFinite(p.y)) continue;
    xs.push(p.x);
    ys.push(p.y);
    if (p.x < xMin) xMin = p.x;
    if (p.x > xMax) xMax = p.x;
    if (p.y < yMin) yMin = p.y;
    if (p.y > yMax) yMax = p.y;
  }

  if (xs.length === 0) {
    return {
      width,
      height,
      values,
      xDomain: [0, 1],
      yDomain: [0, 1],
      maxDensity: 0
    };
  }

  const rawXSpan = xMax - xMin;
  const rawYSpan = yMax - yMin;
  const xPad = rawXSpan > 0 ? rawXSpan * 0.06 : 1;
  const yPad = rawYSpan > 0 ? rawYSpan * 0.06 : 1;
  const xDomain: [number, number] = [xMin - xPad, xMax + xPad];
  const yDomain: [number, number] = [yMin - yPad, yMax + yPad];
  const xSpan = xDomain[1] - xDomain[0];
  const ySpan = yDomain[1] - yDomain[0];

  const n = xs.length;
  const silvermanFactor = 1.06 * Math.pow(n, -0.2);
  const hx = Math.max(xSpan * 0.04, computeStd(xs) * silvermanFactor);
  const hy = Math.max(ySpan * 0.04, computeStd(ys) * silvermanFactor);
  const invHx = 1 / hx;
  const invHy = 1 / hy;
  const norm = 1 / (2 * Math.PI * n * hx * hy);

  // Precompute grid cell centers
  const gxCenters = new Float64Array(width);
  for (let gx = 0; gx < width; gx++) {
    gxCenters[gx] = xDomain[0] + ((gx + 0.5) / width) * xSpan;
  }
  const gyCenters = new Float64Array(height);
  for (let gy = 0; gy < height; gy++) {
    gyCenters[gy] = yDomain[0] + ((gy + 0.5) / height) * ySpan;
  }

  const expX = new Float64Array(width);
  const expY = new Float64Array(height);

  // Truncate Gaussian support at 4 sigma for O(n * local) speed
  const maxDx = 4 * hx;
  const maxDy = 4 * hy;

  for (let i = 0; i < n; i++) {
    const px = xs[i];
    const py = ys[i];
    const xStart = Math.max(0, Math.floor(((px - maxDx - xDomain[0]) / xSpan) * width));
    const xEnd = Math.min(width - 1, Math.ceil(((px + maxDx - xDomain[0]) / xSpan) * width));
    const yStart = Math.max(0, Math.floor(((py - maxDy - yDomain[0]) / ySpan) * height));
    const yEnd = Math.min(height - 1, Math.ceil(((py + maxDy - yDomain[0]) / ySpan) * height));

    for (let gx = xStart; gx <= xEnd; gx++) {
      const u = (gxCenters[gx] - px) * invHx;
      expX[gx] = Math.exp(-0.5 * u * u);
    }
    for (let gy = yStart; gy <= yEnd; gy++) {
      const v = (gyCenters[gy] - py) * invHy;
      expY[gy] = Math.exp(-0.5 * v * v);
    }

    for (let gy = yStart; gy <= yEnd; gy++) {
      const rowOffset = gy * width;
      const ey = expY[gy] * norm;
      for (let gx = xStart; gx <= xEnd; gx++) {
        values[rowOffset + gx] += ey * expX[gx];
      }
    }
  }

  let maxDensity = 0;
  for (let i = 0; i < values.length; i++) {
    if (values[i] > maxDensity) maxDensity = values[i];
  }

  return {
    width,
    height,
    values,
    xDomain,
    yDomain,
    maxDensity
  };
}
