/**
 * Parallel Coordinates Plot engine (tidy long input: X = dimension, Y = value, Label = obs ID, Color = group).
 * Zero network, zero DOM, zero Math.random().
 */

export interface ParallelCoordsInputRow {
  obsId: string;
  dimension: string;
  value: number;
  group?: string | null;
}

export interface ParallelAxisInfo {
  dimension: string;
  index: number;
  min: number;
  max: number;
  span: number;
}

export interface ParallelLine {
  obsId: string;
  group: string;
  rawValues: Array<number | null>;
  normalizedValues: Array<number | null>; // in [0, 1]
}

export interface ParallelGroupMedian {
  group: string;
  count: number;
  normalizedMedians: Array<number | null>;
}

export interface ParallelCoordsResult {
  axes: ParallelAxisInfo[];
  lines: ParallelLine[];
  groups: string[];
  groupMedians: ParallelGroupMedian[];
}

function median(vals: number[]): number | null {
  if (vals.length === 0) return null;
  const s = vals.slice().sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 === 1 ? s[mid] : (s[mid - 1] + s[mid]) * 0.5;
}

export function computeParallelCoordinates(
  rows: readonly ParallelCoordsInputRow[]
): ParallelCoordsResult {
  const clean = rows.filter(
    (r) =>
      String(r.obsId ?? "").trim() !== "" &&
      String(r.dimension ?? "").trim() !== "" &&
      Number.isFinite(r.value)
  );
  if (clean.length === 0) {
    return { axes: [], lines: [], groups: [], groupMedians: [] };
  }

  const dims: string[] = [];
  const dimSet = new Set<string>();
  const dimIndex = new Map<string, number>();
  const dimMin = new Map<string, number>();
  const dimMax = new Map<string, number>();

  for (const r of clean) {
    const d = String(r.dimension).trim();
    if (!dimSet.has(d)) {
      dimSet.add(d);
      dimIndex.set(d, dims.length);
      dims.push(d);
      dimMin.set(d, r.value);
      dimMax.set(d, r.value);
    } else {
      if (r.value < (dimMin.get(d) as number)) dimMin.set(d, r.value);
      if (r.value > (dimMax.get(d) as number)) dimMax.set(d, r.value);
    }
  }

  const axes: ParallelAxisInfo[] = dims.map((dimension, index) => {
    const min = dimMin.get(dimension) ?? 0;
    const max = dimMax.get(dimension) ?? 1;
    return {
      dimension,
      index,
      min,
      max,
      span: max - min
    };
  });

  const obsMap = new Map<string, { group: string; sum: number[]; count: number[] }>();
  const groupSet = new Set<string>();
  const groups: string[] = [];

  for (const r of clean) {
    const obsId = String(r.obsId).trim();
    const grp = String(r.group ?? "All").trim() || "All";
    if (!groupSet.has(grp)) {
      groupSet.add(grp);
      groups.push(grp);
    }
    const idx = dimIndex.get(String(r.dimension).trim())!;
    let entry = obsMap.get(obsId);
    if (!entry) {
      entry = {
        group: grp,
        sum: new Array<number>(axes.length).fill(0),
        count: new Array<number>(axes.length).fill(0)
      };
      obsMap.set(obsId, entry);
    }
    entry.sum[idx] += r.value;
    entry.count[idx] += 1;
  }

  const lines: ParallelLine[] = [];
  for (const [obsId, entry] of obsMap.entries()) {
    const rawValues: Array<number | null> = axes.map((_, i) =>
      entry.count[i] > 0 ? entry.sum[i] / entry.count[i] : null
    );
    const normalizedValues: Array<number | null> = rawValues.map((v, i) => {
      if (v === null) return null;
      const ax = axes[i];
      if (ax.span <= 0) return 0.5;
      return Math.max(0, Math.min(1, (v - ax.min) / ax.span));
    });
    lines.push({ obsId, group: entry.group, rawValues, normalizedValues });
  }

  const groupMedians: ParallelGroupMedian[] = groups.map((group) => {
    const grpLines = lines.filter((l) => l.group === group);
    const normalizedMedians = axes.map((_, i) => {
      const vals = grpLines
        .map((l) => l.normalizedValues[i])
        .filter((v): v is number => v !== null && Number.isFinite(v));
      return median(vals);
    });
    return { group, count: grpLines.length, normalizedMedians };
  });

  return { axes, lines, groups, groupMedians };
}
