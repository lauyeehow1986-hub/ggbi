/**
 * Pareto ABC Analysis & Lorenz Curve / Gini Inequality Coefficient.
 * Pure TypeScript, zero dependencies, CSP-safe.
 */

export interface ParetoItemInput {
  label: string;
  value: number;
}

export interface ParetoOptions {
  /** Cumulative share percentage marking the vital-few cutoff. Default: 80. */
  thresholdPct?: number;
  /** Upper cumulative share percentage for ABC Tier A. Default: 80. */
  tierAThresholdPct?: number;
  /** Upper cumulative share percentage for ABC Tier B. Default: 95. */
  tierBThresholdPct?: number;
  /** Include aggregated items whose total value is exactly 0. Default: false. */
  includeZero?: boolean;
}

export type ParetoTier = "A" | "B" | "C";

export interface ParetoItemResult {
  rank: number;
  label: string;
  value: number;
  sharePct: number;
  cumPct: number;
  isVitalFew: boolean;
  tier: ParetoTier;
}

export interface ParetoResult {
  items: ParetoItemResult[];
  total: number;
  thresholdPct: number;
  vitalFewCount: number;
  vitalFewSharePct: number;
}

export interface LorenzPoint {
  /** Cumulative share of population in [0, 1]. */
  populationShare: number;
  /** Cumulative share of total value in [0, 1]. */
  valueShare: number;
}

export interface LorenzGiniResult {
  points: LorenzPoint[];
  /** Exact trapezoidal Gini coefficient in [0, 1]. */
  gini: number;
  /** Area under the Lorenz curve B = (1 - G) / 2. */
  areaUnderLorenz: number;
  total: number;
  count: number;
  mean: number;
}

const EPS = 1e-9;

/**
 * Computes Pareto ABC classification: aggregates duplicate labels, sorts descending,
 * calculates share percentages, cumulative percentages, vital-few flag (up to and
 * including the item that crosses `thresholdPct`), and ABC tier.
 */
export function computeParetoAnalysis(
  items: readonly ParetoItemInput[],
  opts: ParetoOptions = {}
): ParetoResult {
  const thresholdPct = Number.isFinite(opts.thresholdPct)
    ? Math.max(0, Math.min(100, opts.thresholdPct as number))
    : 80;
  const tierAThresholdPct = Number.isFinite(opts.tierAThresholdPct)
    ? Math.max(0, Math.min(100, opts.tierAThresholdPct as number))
    : 80;
  const tierBThresholdPct = Number.isFinite(opts.tierBThresholdPct)
    ? Math.max(tierAThresholdPct, Math.min(100, opts.tierBThresholdPct as number))
    : 95;
  const includeZero = opts.includeZero === true;

  const aggregated = new Map<string, number>();
  for (let i = 0; i < items.length; i += 1) {
    const item = items[i];
    if (!item || !Number.isFinite(item.value) || item.value < 0) {
      continue;
    }
    const prev = aggregated.get(item.label) ?? 0;
    aggregated.set(item.label, prev + item.value);
  }

  const entries: Array<{ label: string; value: number }> = [];
  let total = 0;
  for (const [label, value] of aggregated.entries()) {
    if (!includeZero && value === 0) continue;
    entries.push({ label, value });
    total += value;
  }

  entries.sort((a, b) =>
    b.value !== a.value ? b.value - a.value : a.label.localeCompare(b.label)
  );

  const resultItems: ParetoItemResult[] = [];
  let runningValue = 0;
  let vitalFewCount = 0;
  let vitalFewSharePct = 0;

  for (let i = 0; i < entries.length; i += 1) {
    const entry = entries[i];
    const prevCumPct = total > 0 ? (runningValue / total) * 100 : 0;
    runningValue += entry.value;
    const sharePct = total > 0 ? (entry.value / total) * 100 : 0;
    const cumPct = total > 0 ? (runningValue / total) * 100 : 0;
    const isVitalFew = total > 0 && prevCumPct < thresholdPct - EPS;

    let tier: ParetoTier;
    if (cumPct <= tierAThresholdPct + EPS) {
      tier = "A";
    } else if (cumPct <= tierBThresholdPct + EPS) {
      tier = "B";
    } else {
      tier = "C";
    }

    if (isVitalFew) {
      vitalFewCount += 1;
      vitalFewSharePct = cumPct;
    }

    resultItems.push({
      rank: i + 1,
      label: entry.label,
      value: entry.value,
      sharePct,
      cumPct,
      isVitalFew,
      tier
    });
  }

  return {
    items: resultItems,
    total,
    thresholdPct,
    vitalFewCount,
    vitalFewSharePct
  };
}

/**
 * Computes the Lorenz curve starting at (0, 0) and ending at (1, 1),
 * plus the exact trapezoidal Gini coefficient in [0, 1].
 */
export function computeLorenzGini(values: readonly number[]): LorenzGiniResult {
  const clean: number[] = [];
  let total = 0;
  for (let i = 0; i < values.length; i += 1) {
    const v = values[i];
    if (Number.isFinite(v) && v >= 0) {
      clean.push(v);
      total += v;
    }
  }

  const count = clean.length;
  if (count === 0) {
    return {
      points: [
        { populationShare: 0, valueShare: 0 },
        { populationShare: 1, valueShare: 1 }
      ],
      gini: 0,
      areaUnderLorenz: 0.5,
      total: 0,
      count: 0,
      mean: 0
    };
  }

  clean.sort((a, b) => a - b);

  if (total === 0) {
    const points: LorenzPoint[] = [{ populationShare: 0, valueShare: 0 }];
    for (let i = 1; i <= count; i += 1) {
      const share = i / count;
      points.push({ populationShare: share, valueShare: share });
    }
    return {
      points,
      gini: 0,
      areaUnderLorenz: 0.5,
      total: 0,
      count,
      mean: 0
    };
  }

  const points: LorenzPoint[] = [{ populationShare: 0, valueShare: 0 }];
  let cumValue = 0;
  let area = 0;
  let prevX = 0;
  let prevY = 0;

  for (let i = 0; i < count; i += 1) {
    cumValue += clean[i];
    const x = (i + 1) / count;
    const y = cumValue / total;
    points.push({ populationShare: x, valueShare: y });
    area += 0.5 * (prevY + y) * (x - prevX);
    prevX = x;
    prevY = y;
  }

  // Clamp strictly to [0, 1] against floating-point overshoot.
  const rawGini = 1 - 2 * area;
  const gini = rawGini < 0 ? 0 : rawGini > 1 ? 1 : rawGini;

  return {
    points,
    gini,
    areaUnderLorenz: area,
    total,
    count,
    mean: total / count
  };
}
