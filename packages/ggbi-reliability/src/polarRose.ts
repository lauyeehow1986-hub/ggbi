/**
 * Polar Rose / Circular Histogram & Rayleigh Uniformity Test.
 * Pure TypeScript, zero dependencies, CSP-safe.
 */

export interface PolarRoseSample {
  /** Angle in degrees (automatically normalized modulo 360). */
  angleDeg: number;
  /** Optional non-negative magnitude / weight. Default: 1. */
  value?: number;
  /** Optional series / category name for stacked wedges. */
  group?: string;
}

export interface PolarRoseOptions {
  /** Number of equal angular bins around [0, 360). Default: 12. */
  numBins?: number;
  /** Label assigned to samples without a group. Default: "default". */
  defaultGroup?: string;
}

export interface PolarRoseStack {
  group: string;
  value: number;
  count: number;
  startValue: number;
  endValue: number;
}

export interface PolarRoseBin {
  index: number;
  startDeg: number;
  endDeg: number;
  centerDeg: number;
  count: number;
  total: number;
  sharePct: number;
  stacks: PolarRoseStack[];
}

export interface PolarRoseResult {
  numBins: number;
  binWidthDeg: number;
  bins: PolarRoseBin[];
  groups: string[];
  totalCount: number;
  totalValue: number;
  maxBinTotal: number;
  /** Circular mean angle in [0, 360). */
  meanAngleDeg: number;
  /** Mean resultant length R in [0, 1] (0 = uniform/balanced, 1 = concentrated). */
  meanResultantR: number;
  /** Circular variance 1 - R in [0, 1]. */
  circularVariance: number;
  /** Rayleigh test statistic Z = n * R^2. */
  rayleighZ: number;
  /** Approximate Rayleigh uniformity test p-value in [0, 1]. */
  rayleighPValue: number;
}

function normalizeAngleDeg(angleDeg: number): number {
  const mod = ((angleDeg % 360) + 360) % 360;
  return mod >= 360 ? 0 : mod;
}

/**
 * Computes Zar's (1999) closed-form Rayleigh uniformity p-value approximation
 * using the cancellation-free algebraic conjugate form:
 *   exponent = -4nZ / (sqrt((2n + 1)^2 - 4nZ) + (2n + 1))
 */
function rayleighApproxPValue(n: number, z: number): number {
  if (!Number.isFinite(n) || n <= 0 || !Number.isFinite(z) || z <= 0) {
    return 1;
  }
  const boundedZ = Math.min(z, n);
  const twoNPlus1 = 2 * n + 1;
  const radicand = Math.max(0, twoNPlus1 * twoNPlus1 - 4 * n * boundedZ);
  const denom = Math.sqrt(radicand) + twoNPlus1;
  if (denom <= 0) return 0;
  const exponent = (-4 * n * boundedZ) / denom;
  const p = Math.exp(exponent);
  return p < 0 ? 0 : p > 1 ? 1 : p;
}

/**
 * Bins circular observations into equal wedges, stacks optional group series
 * per wedge deterministically, and computes circular summary statistics plus
 * the Rayleigh test for uniformity.
 */
export function computePolarRose(
  samples: readonly PolarRoseSample[],
  opts: PolarRoseOptions = {}
): PolarRoseResult {
  const rawBins = opts.numBins ?? 12;
  const numBins = Math.max(1, Math.floor(Number.isFinite(rawBins) ? rawBins : 12));
  const binWidthDeg = 360 / numBins;
  const defaultGroup = opts.defaultGroup ?? "default";

  const binTotals = new Array<number>(numBins).fill(0);
  const binCounts = new Array<number>(numBins).fill(0);
  const binGroupMaps: Array<Map<string, { value: number; count: number }>> = Array.from(
    { length: numBins },
    () => new Map<string, { value: number; count: number }>()
  );
  const groupSet = new Set<string>();

  let totalCount = 0;
  let totalValue = 0;
  let sumCos = 0;
  let sumSin = 0;

  for (let i = 0; i < samples.length; i += 1) {
    const s = samples[i];
    if (!s || !Number.isFinite(s.angleDeg)) continue;
    const weight = s.value === undefined ? 1 : s.value;
    if (!Number.isFinite(weight) || weight <= 0) continue;

    const normDeg = normalizeAngleDeg(s.angleDeg);
    const rad = (normDeg * Math.PI) / 180;
    const binIdx = Math.min(numBins - 1, Math.floor(normDeg / binWidthDeg));
    const group = s.group !== undefined && s.group.length > 0 ? s.group : defaultGroup;

    groupSet.add(group);
    totalCount += 1;
    totalValue += weight;
    binCounts[binIdx] += 1;
    binTotals[binIdx] += weight;
    sumCos += weight * Math.cos(rad);
    sumSin += weight * Math.sin(rad);

    const gMap = binGroupMaps[binIdx];
    const prev = gMap.get(group);
    if (prev) {
      prev.value += weight;
      prev.count += 1;
    } else {
      gMap.set(group, { value: weight, count: 1 });
    }
  }

  const groups = Array.from(groupSet).sort((a, b) => a.localeCompare(b));
  let maxBinTotal = 0;
  const bins: PolarRoseBin[] = [];

  for (let i = 0; i < numBins; i += 1) {
    const total = binTotals[i];
    if (total > maxBinTotal) maxBinTotal = total;

    const gMap = binGroupMaps[i];
    const stacks: PolarRoseStack[] = [];
    let running = 0;
    for (let g = 0; g < groups.length; g += 1) {
      const group = groups[g];
      const entry = gMap.get(group);
      if (!entry) continue;
      const startValue = running;
      running += entry.value;
      stacks.push({
        group,
        value: entry.value,
        count: entry.count,
        startValue,
        endValue: running
      });
    }

    const startDeg = i * binWidthDeg;
    bins.push({
      index: i,
      startDeg,
      endDeg: startDeg + binWidthDeg,
      centerDeg: startDeg + binWidthDeg / 2,
      count: binCounts[i],
      total,
      sharePct: totalValue > 0 ? (total / totalValue) * 100 : 0,
      stacks
    });
  }

  const rawR = totalValue > 0 ? Math.hypot(sumCos, sumSin) / totalValue : 0;
  const meanResultantR = rawR < 0 ? 0 : rawR > 1 ? 1 : rawR;
  const meanAngleDeg =
    totalValue > 0 && meanResultantR > 1e-12
      ? normalizeAngleDeg((Math.atan2(sumSin, sumCos) * 180) / Math.PI)
      : 0;
  const rayleighZ = totalValue * meanResultantR * meanResultantR;
  const rayleighPValue = rayleighApproxPValue(totalValue, rayleighZ);

  return {
    numBins,
    binWidthDeg,
    bins,
    groups,
    totalCount,
    totalValue,
    maxBinTotal,
    meanAngleDeg,
    meanResultantR,
    circularVariance: 1 - meanResultantR,
    rayleighZ,
    rayleighPValue
  };
}
