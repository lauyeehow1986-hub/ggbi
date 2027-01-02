/**
 * Multi-Axis Stacked Strip Chart pure-TypeScript engine.
 * Supports 2..4 independent Y-axis series sharing a common X domain,
 * per-series summary statistics, deterministic variance-based series capping,
 * and deterministic Largest-Triangle-Three-Buckets (LTTB) downsampling
 * (Steinarsson 2013).
 *
 * Pure TypeScript: zero network, zero DOM globals, zero Math.random(),
 * zero eval / new Function / WebAssembly.
 */

export interface MultiAxisStripInputRow {
  x: number;
  y: number;
  series?: string | null;
  label?: string | null;
  rowIndex?: number;
}

export interface MultiAxisStripPoint {
  x: number;
  y: number;
  label: string | null;
  rowIndex: number;
}

export interface MultiAxisStripSeries {
  name: string;
  points: MultiAxisStripPoint[];
  inputCount: number;
  plottedCount: number;
  min: number;
  max: number;
  mean: number;
  latest: number;
  domain: [number, number];
  downsampled: boolean;
}

export interface MultiAxisStripOptions {
  /** Maximum number of displayed axes/series (default 4, clamped to 2..4). */
  maxAxes?: number;
  /** Per-series point count threshold above which LTTB downsampling runs (default 600). */
  downsampleThreshold?: number;
}

export interface MultiAxisStripResult {
  series: MultiAxisStripSeries[];
  xDomain: [number, number];
  /** Total finite input points across retained series. */
  totalInputPoints: number;
  /** Total plotted points across retained series after optional LTTB downsampling. */
  totalPlottedPoints: number;
  /** Number of finite series dropped due to maxAxes cap. */
  droppedSeriesCount: number;
}

const DEFAULT_MAX_AXES = 4;
const MIN_AXES = 2;
const MAX_AXES = 4;
const DEFAULT_DOWNSAMPLE_THRESHOLD = 600;
const DEFAULT_SERIES_NAME = "Series 1";

/**
 * Deterministic LTTB downsampling (Steinarsson 2013) inlined to keep
 * @ggbi/reliability dependency-free.
 */
function lttbDownsamplePoints(
  points: readonly MultiAxisStripPoint[],
  threshold: number
): MultiAxisStripPoint[] {
  const maxPoints = Math.floor(threshold);
  const n = points.length;
  if (n === 0) {
    return [];
  }
  if (!Number.isFinite(maxPoints) || maxPoints <= 0 || n <= maxPoints) {
    return points.slice();
  }
  if (maxPoints === 1) {
    return [points[0]];
  }
  if (maxPoints === 2) {
    return [points[0], points[n - 1]];
  }

  const sampled: MultiAxisStripPoint[] = [points[0]];
  const bucketSize = (n - 2) / (maxPoints - 2);
  let prevIndex = 0;

  for (let i = 0; i < maxPoints - 2; i++) {
    const avgRangeStart = Math.floor((i + 1) * bucketSize) + 1;
    const avgRangeEnd = Math.min(n, Math.floor((i + 2) * bucketSize) + 1);
    const avgRangeLength = Math.max(1, avgRangeEnd - avgRangeStart);

    let avgX = 0;
    let avgY = 0;
    for (let j = avgRangeStart; j < avgRangeEnd; j++) {
      avgX += points[j].x;
      avgY += points[j].y;
    }
    avgX /= avgRangeLength;
    avgY /= avgRangeLength;

    const rangeOffs = Math.floor(i * bucketSize) + 1;
    const rangeTo = Math.min(n - 1, Math.floor((i + 1) * bucketSize) + 1);

    const pointAX = points[prevIndex].x;
    const pointAY = points[prevIndex].y;

    let maxArea = -1;
    let nextIndex = rangeOffs;
    for (let j = rangeOffs; j < rangeTo; j++) {
      const area =
        Math.abs(
          (pointAX - avgX) * (points[j].y - pointAY) -
            (pointAX - points[j].x) * (avgY - pointAY)
        ) * 0.5;
      if (area > maxArea) {
        maxArea = area;
        nextIndex = j;
      }
    }

    sampled.push(points[nextIndex]);
    prevIndex = nextIndex;
  }

  sampled.push(points[n - 1]);
  return sampled;
}

function padDegenerateDomain(value: number): [number, number] {
  const pad = Math.abs(value) > 0 ? Math.abs(value) * 0.05 : 1;
  return [value - pad, value + pad];
}

function computeVariance(values: readonly MultiAxisStripPoint[]): number {
  const n = values.length;
  if (n <= 1) {
    return 0;
  }
  let mean = 0;
  for (let i = 0; i < n; i++) {
    mean += values[i].y;
  }
  mean /= n;

  let sumSq = 0;
  for (let i = 0; i < n; i++) {
    const d = values[i].y - mean;
    sumSq += d * d;
  }
  return sumSq / n;
}

/**
 * Compute stacked multi-axis strip chart series with independent Y domains,
 * deterministic series capping (highest variance retained when exceeding
 * maxAxes, preserving first-seen order), and optional LTTB downsampling.
 */
export function computeMultiAxisStrip(
  records: readonly MultiAxisStripInputRow[],
  options: MultiAxisStripOptions = {}
): MultiAxisStripResult {
  const rawMaxAxes = options.maxAxes ?? DEFAULT_MAX_AXES;
  const maxAxes = Number.isFinite(rawMaxAxes)
    ? Math.max(MIN_AXES, Math.min(MAX_AXES, Math.floor(rawMaxAxes)))
    : DEFAULT_MAX_AXES;

  const rawThreshold = options.downsampleThreshold ?? DEFAULT_DOWNSAMPLE_THRESHOLD;
  const downsampleThreshold =
    Number.isFinite(rawThreshold) && rawThreshold > 0
      ? Math.max(2, Math.floor(rawThreshold))
      : DEFAULT_DOWNSAMPLE_THRESHOLD;

  const grouped = new Map<string, { order: number; points: MultiAxisStripPoint[] }>();
  let nextOrder = 0;

  for (let i = 0; i < records.length; i++) {
    const row = records[i];
    if (!row || !Number.isFinite(row.x) || !Number.isFinite(row.y)) {
      continue;
    }
    const rawName = typeof row.series === "string" ? row.series.trim() : "";
    const name = rawName.length > 0 ? rawName : DEFAULT_SERIES_NAME;
    const label =
      typeof row.label === "string" && row.label.trim().length > 0
        ? row.label
        : null;
    const rowIndex =
      typeof row.rowIndex === "number" && Number.isFinite(row.rowIndex)
        ? row.rowIndex
        : i;

    let entry = grouped.get(name);
    if (!entry) {
      entry = { order: nextOrder++, points: [] };
      grouped.set(name, entry);
    }
    entry.points.push({ x: row.x, y: row.y, label, rowIndex });
  }

  if (grouped.size === 0) {
    return {
      series: [],
      xDomain: [0, 1],
      totalInputPoints: 0,
      totalPlottedPoints: 0,
      droppedSeriesCount: 0
    };
  }

  const allEntries = Array.from(grouped.entries()).map(([name, entry]) => ({
    name,
    order: entry.order,
    points: entry.points
  }));

  let selectedEntries = allEntries;
  let droppedSeriesCount = 0;
  if (allEntries.length > maxAxes) {
    droppedSeriesCount = allEntries.length - maxAxes;
    const ranked = allEntries
      .map((entry) => ({
        entry,
        variance: computeVariance(entry.points)
      }))
      .sort((a, b) => {
        if (b.variance !== a.variance) {
          return b.variance - a.variance;
        }
        return a.entry.order - b.entry.order;
      })
      .slice(0, maxAxes)
      .map((item) => item.entry);

    // Restore first-seen order among retained series for deterministic layout.
    ranked.sort((a, b) => a.order - b.order);
    selectedEntries = ranked;
  }

  let globalMinX = Infinity;
  let globalMaxX = -Infinity;
  let totalInputPoints = 0;
  let totalPlottedPoints = 0;
  const series: MultiAxisStripSeries[] = [];

  for (const entry of selectedEntries) {
    const pts = entry.points;
    pts.sort((a, b) => (a.x !== b.x ? a.x - b.x : a.rowIndex - b.rowIndex));

    let minY = Infinity;
    let maxY = -Infinity;
    let sumY = 0;
    for (let i = 0; i < pts.length; i++) {
      const p = pts[i];
      if (p.x < globalMinX) globalMinX = p.x;
      if (p.x > globalMaxX) globalMaxX = p.x;
      if (p.y < minY) minY = p.y;
      if (p.y > maxY) maxY = p.y;
      sumY += p.y;
    }

    const inputCount = pts.length;
    const mean = sumY / inputCount;
    const latest = pts[inputCount - 1].y;
    const domain: [number, number] =
      minY === maxY ? padDegenerateDomain(minY) : [minY, maxY];

    const plotted =
      inputCount > downsampleThreshold
        ? lttbDownsamplePoints(pts, downsampleThreshold)
        : pts.slice();

    const plottedCount = plotted.length;
    totalInputPoints += inputCount;
    totalPlottedPoints += plottedCount;

    series.push({
      name: entry.name,
      points: plotted,
      inputCount,
      plottedCount,
      min: minY,
      max: maxY,
      mean,
      latest,
      domain,
      downsampled: plottedCount < inputCount
    });
  }

  const xDomain: [number, number] =
    globalMinX === globalMaxX
      ? padDegenerateDomain(globalMinX)
      : [globalMinX, globalMaxX];

  return {
    series,
    xDomain,
    totalInputPoints,
    totalPlottedPoints,
    droppedSeriesCount
  };
}
