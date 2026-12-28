export interface PdpIceInputRow {
  x: number;
  y: number;
  group?: string | null;
}

export interface PdpIceOptions {
  /** When true, subtract each curve's first valid y from all points on that curve. */
  centered?: boolean;
  /** Maximum number of individual ICE curves before quantile-bucketing (default: 25). */
  maxIceCurves?: number;
  /** Maximum number of x-axis grid points before quantile binning (default: 40). */
  gridBins?: number;
}

export interface IceCurvePoint {
  x: number;
  y: number | null;
  rawY: number | null;
}

export interface IceCurve {
  group: string;
  baselineY: number | null;
  points: IceCurvePoint[];
}

export interface PdpCurvePoint {
  x: number;
  mean: number;
  rawMean: number;
  sd: number;
  upper: number;
  lower: number;
  count: number;
}

export type PdpIceGroupingMode = "explicit" | "quantile-groups" | "quantile-rows";

export interface PdpIceResult {
  centered: boolean;
  groupingMode: PdpIceGroupingMode;
  xGrid: number[];
  iceCurves: IceCurve[];
  pdp: PdpCurvePoint[];
  totalRows: number;
}

function isNumericLabel(value: string): boolean {
  if (value.trim() === "") return false;
  return Number.isFinite(Number(value));
}

function sortLabels(labels: string[]): string[] {
  const allNumeric = labels.length > 0 && labels.every(isNumericLabel);
  if (allNumeric) {
    return [...labels].sort((a, b) => Number(a) - Number(b));
  }
  return [...labels].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
}

function quantile(sorted: number[], q: number): number {
  const n = sorted.length;
  if (n === 0) return 0;
  if (n === 1) return sorted[0];
  const pos = Math.max(0, Math.min(1, q)) * (n - 1);
  const lo = Math.floor(pos);
  const hi = Math.ceil(pos);
  const frac = pos - lo;
  return sorted[lo] * (1 - frac) + sorted[hi] * frac;
}

/**
 * Compute Partial Dependence Plot (PDP) mean ± 1 SD band and Individual Conditional
 * Expectation (ICE) curves (raw or centered so each curve starts at 0).
 *
 * Grouping modes:
 * - "explicit": distinct non-empty `group` values when count <= `maxIceCurves`
 * - "quantile-groups": groups collapsed into `maxIceCurves` balanced quantile bands by mean `y`
 * - "quantile-rows": when no `group` is present, builds quantile curves across `y` at each x bin
 */
export function computePdpIce(
  rows: PdpIceInputRow[],
  opts?: PdpIceOptions
): PdpIceResult {
  const centered = Boolean(opts?.centered);
  const maxIceCurves = Math.max(1, Math.floor(opts?.maxIceCurves ?? 25));
  const gridBins = Math.max(2, Math.floor(opts?.gridBins ?? 40));

  const valid: Array<{ x: number; y: number; group: string | null }> = [];
  for (let i = 0; i < rows.length; i += 1) {
    const r = rows[i];
    if (Number.isFinite(r.x) && Number.isFinite(r.y)) {
      const g =
        r.group !== null && r.group !== undefined && String(r.group).trim() !== ""
          ? String(r.group)
          : null;
      valid.push({ x: r.x, y: r.y, group: g });
    }
  }

  if (valid.length === 0) {
    return {
      centered,
      groupingMode: "explicit",
      xGrid: [],
      iceCurves: [],
      pdp: [],
      totalRows: 0
    };
  }

  // Build sorted x grid (unique values if small, otherwise equal-count quantile bins).
  const uniqueX = Array.from(new Set(valid.map((r) => r.x))).sort((a, b) => a - b);
  let xGrid: number[];
  let assignBin: (x: number) => number;

  if (uniqueX.length <= gridBins) {
    xGrid = uniqueX;
    const xMap = new Map<number, number>();
    for (let i = 0; i < uniqueX.length; i += 1) {
      xMap.set(uniqueX[i], i);
    }
    assignBin = (x: number) => xMap.get(x) ?? 0;
  } else {
    const sortedX = valid.map((r) => r.x).sort((a, b) => a - b);
    const numBins = Math.min(gridBins, sortedX.length);
    const sums = new Array<number>(numBins).fill(0);
    const counts = new Array<number>(numBins).fill(0);

    const edges: number[] = [];
    for (let b = 0; b <= numBins; b += 1) {
      edges.push(quantile(sortedX, b / numBins));
    }
    // Deduplicate internal edges while preserving monotonicity.
    const cleanEdges: number[] = [edges[0]];
    for (let b = 1; b < edges.length; b += 1) {
      if (edges[b] > cleanEdges[cleanEdges.length - 1]) {
        cleanEdges.push(edges[b]);
      }
    }
    const actualBins = Math.max(1, cleanEdges.length - 1);
    const rawBinForX = (x: number): number => {
      if (actualBins === 1) return 0;
      for (let b = 0; b < actualBins - 1; b += 1) {
        if (x < cleanEdges[b + 1]) return b;
      }
      return actualBins - 1;
    };

    for (let i = 0; i < valid.length; i += 1) {
      const b = rawBinForX(valid[i].x);
      sums[b] += valid[i].x;
      counts[b] += 1;
    }

    xGrid = [];
    const binRemap = new Array<number>(actualBins).fill(0);
    for (let b = 0; b < actualBins; b += 1) {
      if (counts[b] > 0) {
        binRemap[b] = xGrid.length;
        xGrid.push(sums[b] / counts[b]);
      }
    }
    assignBin = (x: number) => binRemap[rawBinForX(x)];
  }

  const numGrid = xGrid.length;
  const hasGroups = valid.some((r) => r.group !== null);

  let groupingMode: PdpIceGroupingMode;
  let curveLabels: string[] = [];
  // rawMatrix[curveIdx][gridIdx] = average y or null
  let rawMatrix: Array<Array<number | null>> = [];

  if (hasGroups) {
    const groupRows = valid.filter((r) => r.group !== null) as Array<{
      x: number;
      y: number;
      group: string;
    }>;
    const uniqueGroups = sortLabels(Array.from(new Set(groupRows.map((r) => r.group))));

    if (uniqueGroups.length <= maxIceCurves) {
      groupingMode = "explicit";
      curveLabels = uniqueGroups;
      const gMap = new Map<string, number>();
      uniqueGroups.forEach((g, idx) => gMap.set(g, idx));

      const sums = uniqueGroups.map(() => new Array<number>(numGrid).fill(0));
      const counts = uniqueGroups.map(() => new Array<number>(numGrid).fill(0));
      for (let i = 0; i < groupRows.length; i += 1) {
        const gi = gMap.get(groupRows[i].group)!;
        const xi = assignBin(groupRows[i].x);
        sums[gi][xi] += groupRows[i].y;
        counts[gi][xi] += 1;
      }
      rawMatrix = uniqueGroups.map((_, gi) =>
        sums[gi].map((s, xi) => (counts[gi][xi] > 0 ? s / counts[gi][xi] : null))
      );
    } else {
      groupingMode = "quantile-groups";
      const gSum = new Map<string, number>();
      const gCnt = new Map<string, number>();
      for (let i = 0; i < groupRows.length; i += 1) {
        const g = groupRows[i].group;
        gSum.set(g, (gSum.get(g) ?? 0) + groupRows[i].y);
        gCnt.set(g, (gCnt.get(g) ?? 0) + 1);
      }
      const sortedGroups = [...uniqueGroups].sort((a, b) => {
        const ma = (gSum.get(a) ?? 0) / (gCnt.get(a) ?? 1);
        const mb = (gSum.get(b) ?? 0) / (gCnt.get(b) ?? 1);
        if (ma !== mb) return ma - mb;
        return a < b ? -1 : a > b ? 1 : 0;
      });
      const numCurves = Math.min(maxIceCurves, sortedGroups.length);
      const groupToBucket = new Map<string, number>();
      for (let i = 0; i < sortedGroups.length; i += 1) {
        const bucket = Math.min(
          numCurves - 1,
          Math.floor((i * numCurves) / sortedGroups.length)
        );
        groupToBucket.set(sortedGroups[i], bucket);
      }
      curveLabels = Array.from({ length: numCurves }, (_, i) => `Q${i + 1}`);
      const sums = curveLabels.map(() => new Array<number>(numGrid).fill(0));
      const counts = curveLabels.map(() => new Array<number>(numGrid).fill(0));
      for (let i = 0; i < groupRows.length; i += 1) {
        const bi = groupToBucket.get(groupRows[i].group)!;
        const xi = assignBin(groupRows[i].x);
        sums[bi][xi] += groupRows[i].y;
        counts[bi][xi] += 1;
      }
      rawMatrix = curveLabels.map((_, bi) =>
        sums[bi].map((s, xi) => (counts[bi][xi] > 0 ? s / counts[bi][xi] : null))
      );
    }
  } else {
    groupingMode = "quantile-rows";
    const byBin: number[][] = Array.from({ length: numGrid }, () => []);
    for (let i = 0; i < valid.length; i += 1) {
      byBin[assignBin(valid[i].x)].push(valid[i].y);
    }
    const maxBinSize = byBin.reduce((acc, arr) => Math.max(acc, arr.length), 1);
    const numCurves = Math.min(maxIceCurves, maxBinSize);
    curveLabels = Array.from({ length: numCurves }, (_, i) => `Q${i + 1}`);
    const sortedBins = byBin.map((arr) => arr.sort((a, b) => a - b));
    rawMatrix = Array.from({ length: numCurves }, (_, ci) => {
      const q = (ci + 0.5) / numCurves;
      return sortedBins.map((arr) => (arr.length > 0 ? quantile(arr, q) : null));
    });
  }

  // Apply optional centering: subtract each curve's first valid y value.
  const iceCurves: IceCurve[] = curveLabels.map((label, ci) => {
    const rawValues = rawMatrix[ci];
    let baselineY: number | null = null;
    for (let xi = 0; xi < numGrid; xi += 1) {
      const v = rawValues[xi];
      if (v !== null && Number.isFinite(v)) {
        baselineY = v;
        break;
      }
    }
    const points: IceCurvePoint[] = rawValues.map((rawY, xi) => {
      if (rawY === null) {
        return { x: xGrid[xi], y: null, rawY: null };
      }
      const y = centered && baselineY !== null ? rawY - baselineY : rawY;
      return { x: xGrid[xi], y, rawY };
    });
    return {
      group: label,
      baselineY,
      points
    };
  });

  // Compute PDP mean, rawMean, and ±1 SD band at each grid point across valid ICE curves.
  const pdp: PdpCurvePoint[] = [];
  for (let xi = 0; xi < numGrid; xi += 1) {
    const vals: number[] = [];
    const rawVals: number[] = [];
    for (let ci = 0; ci < iceCurves.length; ci += 1) {
      const pt = iceCurves[ci].points[xi];
      if (pt.y !== null && pt.rawY !== null) {
        vals.push(pt.y);
        rawVals.push(pt.rawY);
      }
    }
    const count = vals.length;
    if (count === 0) {
      pdp.push({
        x: xGrid[xi],
        mean: 0,
        rawMean: 0,
        sd: 0,
        upper: 0,
        lower: 0,
        count: 0
      });
      continue;
    }
    const mean = vals.reduce((s, v) => s + v, 0) / count;
    const rawMean = rawVals.reduce((s, v) => s + v, 0) / count;
    let varSum = 0;
    for (let i = 0; i < count; i += 1) {
      const d = vals[i] - mean;
      varSum += d * d;
    }
    const sd = Math.sqrt(varSum / count);
    pdp.push({
      x: xGrid[xi],
      mean,
      rawMean,
      sd,
      upper: mean + sd,
      lower: mean - sd,
      count
    });
  }

  return {
    centered,
    groupingMode,
    xGrid,
    iceCurves,
    pdp,
    totalRows: valid.length
  };
}
