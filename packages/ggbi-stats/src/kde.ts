export type KdeKernel = "gaussian" | "epanechnikov";

export interface KdeOptions {
  kernel?: KdeKernel;
  bandwidth?: number;
  gridSize?: number;
  relMinHeight?: number;
}

export interface KdePoint {
  x: number;
  density: number;
}

export interface KdeResult {
  n: number;
  bandwidth: number;
  trapezoidIntegral: number;
  maxDensity: number;
  points: KdePoint[];
}

export interface BoxplotStats {
  n: number;
  min: number;
  q25: number;
  median: number;
  q75: number;
  max: number;
  iqr: number;
  whiskerLow: number;
  whiskerHigh: number;
  outliers: number[];
  mean: number;
  sd: number;
  se: number;
}

function filterFinite(values: number[]): number[] {
  return values.filter((v) => typeof v === "number" && Number.isFinite(v));
}

/**
 * Compute quantiles using linear interpolation (R type 7, Hyndman & Fan 1996).
 */
export function computeQuantiles(values: number[], probs: number[]): number[] {
  const sorted = filterFinite(values).sort((a, b) => a - b);
  const n = sorted.length;
  if (n === 0) {
    return probs.map(() => Number.NaN);
  }
  return probs.map((rawP) => {
    if (!Number.isFinite(rawP)) return Number.NaN;
    const p = Math.min(1, Math.max(0, rawP));
    const idx = p * (n - 1);
    const lo = Math.floor(idx);
    const hi = Math.ceil(idx);
    const frac = idx - lo;
    return sorted[lo] + (sorted[hi] - sorted[lo]) * frac;
  });
}

/**
 * Compute 1D Kernel Density Estimate using Silverman's nrd0 bandwidth rule
 * (matching the ggbi-mcp validate_statistical_oracle kde_nrd0 indexing).
 */
export function computeKde(values: number[], options: KdeOptions = {}): KdeResult {
  const sorted = filterFinite(values).sort((a, b) => a - b);
  const n = sorted.length;
  if (n === 0) {
    return {
      n: 0,
      bandwidth: 0,
      trapezoidIntegral: 0,
      maxDensity: 0,
      points: []
    };
  }

  const kernel: KdeKernel = options.kernel ?? "gaussian";
  const gridSize = Math.max(2, Math.floor(options.gridSize ?? 128));
  const relMinHeight =
    options.relMinHeight !== undefined && Number.isFinite(options.relMinHeight)
      ? Math.max(0, options.relMinHeight)
      : 0;

  const mean = sorted.reduce((a, b) => a + b, 0) / n;
  const sd = Math.sqrt(sorted.reduce((a, x) => a + (x - mean) ** 2, 0) / Math.max(n - 1, 1));
  const q25 = sorted[Math.floor(0.25 * (n - 1))] ?? mean;
  const q75 = sorted[Math.floor(0.75 * (n - 1))] ?? mean;
  const iqr = q75 - q25;
  const lo = Math.min(sd, iqr / 1.34) || sd || 1;
  const bandwidth =
    options.bandwidth !== undefined && Number.isFinite(options.bandwidth) && options.bandwidth > 0
      ? options.bandwidth
      : 0.9 * lo * Math.pow(n, -0.2);

  const minX = sorted[0] - 3 * bandwidth;
  const maxX = sorted[n - 1] + 3 * bandwidth;
  const step = (maxX - minX) / Math.max(gridSize - 1, 1);
  const invSqrt2Pi = 1 / Math.sqrt(2 * Math.PI);

  const rawPoints: KdePoint[] = [];
  let integral = 0;
  let maxDensity = 0;

  for (let i = 0; i < gridSize; i++) {
    const x = minX + i * step;
    let sum = 0;
    if (kernel === "gaussian") {
      for (let j = 0; j < n; j++) {
        const u = (x - sorted[j]) / bandwidth;
        sum += invSqrt2Pi * Math.exp(-0.5 * u * u);
      }
    } else {
      for (let j = 0; j < n; j++) {
        const u = (x - sorted[j]) / bandwidth;
        if (Math.abs(u) <= 1) {
          sum += 0.75 * (1 - u * u);
        }
      }
    }
    const density = sum / (n * bandwidth);
    rawPoints.push({ x, density });
    if (density > maxDensity) maxDensity = density;
    if (i > 0) {
      integral += 0.5 * (rawPoints[i - 1].density + density) * step;
    }
  }

  let points = rawPoints;
  if (relMinHeight > 0 && maxDensity > 0) {
    const threshold = relMinHeight * maxDensity;
    let first = 0;
    while (first < rawPoints.length && rawPoints[first].density < threshold) {
      first++;
    }
    let last = rawPoints.length - 1;
    while (last >= first && rawPoints[last].density < threshold) {
      last--;
    }
    points = first <= last ? rawPoints.slice(first, last + 1) : [];
  }

  return {
    n,
    bandwidth,
    trapezoidIntegral: integral,
    maxDensity,
    points
  };
}

/**
 * Compute Tukey boxplot statistics along with sample mean, SD, and SE.
 */
export function computeBoxplotStats(values: number[]): BoxplotStats {
  const sorted = filterFinite(values).sort((a, b) => a - b);
  const n = sorted.length;
  if (n === 0) {
    return {
      n: 0,
      min: Number.NaN,
      q25: Number.NaN,
      median: Number.NaN,
      q75: Number.NaN,
      max: Number.NaN,
      iqr: Number.NaN,
      whiskerLow: Number.NaN,
      whiskerHigh: Number.NaN,
      outliers: [],
      mean: Number.NaN,
      sd: Number.NaN,
      se: Number.NaN
    };
  }

  const [q25, median, q75] = computeQuantiles(sorted, [0.25, 0.5, 0.75]);
  const iqr = q75 - q25;
  const lowerFence = q25 - 1.5 * iqr;
  const upperFence = q75 + 1.5 * iqr;

  let whiskerLow = sorted[n - 1];
  for (let i = 0; i < n; i++) {
    if (sorted[i] >= lowerFence) {
      whiskerLow = sorted[i];
      break;
    }
  }
  let whiskerHigh = sorted[0];
  for (let i = n - 1; i >= 0; i--) {
    if (sorted[i] <= upperFence) {
      whiskerHigh = sorted[i];
      break;
    }
  }

  const outliers = sorted.filter((v) => v < lowerFence || v > upperFence);
  const mean = sorted.reduce((a, b) => a + b, 0) / n;
  const variance = n > 1 ? sorted.reduce((a, x) => a + (x - mean) ** 2, 0) / (n - 1) : 0;
  const sd = Math.sqrt(variance);
  const se = sd / Math.sqrt(n);

  return {
    n,
    min: sorted[0],
    q25,
    median,
    q75,
    max: sorted[n - 1],
    iqr,
    whiskerLow,
    whiskerHigh,
    outliers,
    mean,
    sd,
    se
  };
}
