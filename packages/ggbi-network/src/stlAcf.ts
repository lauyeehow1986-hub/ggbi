export interface StlPointInput {
  label?: string;
  value: number;
}

export interface StlOptions {
  period?: number;
  iterations?: number;
  localTrendWindow?: number;
}

export interface StlComponentPoint {
  index: number;
  label: string;
  observed: number;
  trend: number;
  seasonal: number;
  remainder: number;
}

export interface StlResult {
  points: StlComponentPoint[];
  period: number;
  effectivePeriod: number;
  seasonalApplied: boolean;
  trendWindow: number;
  seasonalStrength: number;
  trendStrength: number;
  maxIdentityError: number;
}

export interface AcfPacfResult {
  n: number;
  maxLag: number;
  mean: number;
  variance: number;
  lags: number[];
  acf: number[];
  pacf: number[];
  sigBand: number;
}

function clamp(value: number, min: number, max: number): number {
  if (value < min) return min;
  if (value > max) return max;
  return value;
}

function sampleVariance(values: readonly number[]): number {
  const n = values.length;
  if (n <= 1) return 0;
  let sum = 0;
  for (let i = 0; i < n; i++) sum += values[i];
  const mean = sum / n;
  let sq = 0;
  for (let i = 0; i < n; i++) {
    const d = values[i] - mean;
    sq += d * d;
  }
  return sq / (n - 1);
}

function sanitizeValues(raw: readonly number[]): number[] {
  const n = raw.length;
  const out = raw.slice();
  const validIndices: number[] = [];
  for (let i = 0; i < n; i++) {
    if (Number.isFinite(out[i])) {
      validIndices.push(i);
    }
  }
  if (validIndices.length === 0) {
    return new Array<number>(n).fill(0);
  }
  if (validIndices.length === n) {
    return out;
  }

  // Clamp leading/trailing non-finite entries and linearly interpolate gaps
  const firstValid = validIndices[0];
  for (let i = 0; i < firstValid; i++) {
    out[i] = out[firstValid];
  }
  const lastValid = validIndices[validIndices.length - 1];
  for (let i = lastValid + 1; i < n; i++) {
    out[i] = out[lastValid];
  }
  for (let v = 0; v < validIndices.length - 1; v++) {
    const left = validIndices[v];
    const right = validIndices[v + 1];
    if (right - left > 1) {
      const y0 = out[left];
      const y1 = out[right];
      const span = right - left;
      for (let i = left + 1; i < right; i++) {
        out[i] = y0 + ((y1 - y0) * (i - left)) / span;
      }
    }
  }
  return out;
}

function localLinearSmooth(values: readonly number[], window: number): number[] {
  const n = values.length;
  if (n <= 2) return values.slice();

  const w = clamp(window % 2 === 0 ? window + 1 : window, 3, n);
  const out = new Array<number>(n);

  for (let i = 0; i < n; i++) {
    // Select the w nearest indices around i (shifted cleanly at boundaries)
    let start = i - Math.floor(w / 2);
    let end = start + w - 1;
    if (start < 0) {
      start = 0;
      end = Math.min(n - 1, w - 1);
    } else if (end >= n) {
      end = n - 1;
      start = Math.max(0, end - w + 1);
    }

    let maxDist = 0;
    for (let j = start; j <= end; j++) {
      const d = Math.abs(j - i);
      if (d > maxDist) maxDist = d;
    }
    const scale = maxDist > 0 ? maxDist + 1 : 1;

    let sw = 0;
    let swx = 0;
    let swy = 0;
    let swxx = 0;
    let swxy = 0;

    for (let j = start; j <= end; j++) {
      const u = Math.abs(j - i) / scale;
      const t = 1 - u * u * u;
      const weight = t * t * t; // Tricube kernel
      const dx = j - i;
      const y = values[j];
      sw += weight;
      swx += weight * dx;
      swy += weight * y;
      swxx += weight * dx * dx;
      swxy += weight * dx * y;
    }

    const denom = sw * swxx - swx * swx;
    if (Math.abs(denom) > 1e-12) {
      // Evaluate local linear fit at dx = 0 (intercept a)
      out[i] = (swxx * swy - swx * swxy) / denom;
    } else {
      out[i] = sw > 0 ? swy / sw : values[i];
    }
  }

  return out;
}

function centeredMovingAverage(
  values: readonly number[],
  period: number
): number[] {
  const n = values.length;
  const out = new Array<number>(n);
  const half = Math.floor(period / 2);

  for (let i = 0; i < n; i++) {
    if (period % 2 === 0) {
      if (i - half < 0 || i + half >= n) {
        out[i] = Number.NaN;
      } else {
        let sum = 0.5 * values[i - half] + 0.5 * values[i + half];
        for (let j = i - half + 1; j <= i + half - 1; j++) {
          sum += values[j];
        }
        out[i] = sum / period;
      }
    } else {
      if (i - half < 0 || i + half >= n) {
        out[i] = Number.NaN;
      } else {
        let sum = 0;
        for (let j = i - half; j <= i + half; j++) {
          sum += values[j];
        }
        out[i] = sum / period;
      }
    }
  }

  return out;
}

function estimateTrend(
  deseasonalized: readonly number[],
  period: number,
  seasonalApplied: boolean,
  trendWindow: number
): number[] {
  const n = deseasonalized.length;
  if (!seasonalApplied) {
    return localLinearSmooth(deseasonalized, trendWindow);
  }

  // First pass: centered moving average for exact seasonal cancellation in interior,
  // with local linear smoothing filling boundary points and preserving linear ramps.
  const cma = centeredMovingAverage(deseasonalized, period);
  const lo = localLinearSmooth(deseasonalized, trendWindow);
  const blended = new Array<number>(n);
  for (let i = 0; i < n; i++) {
    blended[i] = Number.isFinite(cma[i]) ? cma[i] : lo[i];
  }
  return localLinearSmooth(blended, trendWindow);
}

function extractZeroMeanSeasonal(
  detrended: readonly number[],
  period: number
): number[] {
  const n = detrended.length;
  const sums = new Array<number>(period).fill(0);
  const counts = new Array<number>(period).fill(0);

  for (let i = 0; i < n; i++) {
    const p = i % period;
    sums[p] += detrended[i];
    counts[p] += 1;
  }

  const cycle = new Array<number>(period);
  let cycleSum = 0;
  for (let p = 0; p < period; p++) {
    cycle[p] = counts[p] > 0 ? sums[p] / counts[p] : 0;
    cycleSum += cycle[p];
  }

  const cycleMean = cycleSum / period;
  for (let p = 0; p < period; p++) {
    cycle[p] -= cycleMean;
  }

  const seasonal = new Array<number>(n);
  for (let i = 0; i < n; i++) {
    seasonal[i] = cycle[i % period];
  }
  return seasonal;
}

export function computeStlDecomposition(
  series: readonly StlPointInput[],
  opts: StlOptions = {}
): StlResult {
  const n = series.length;
  const requestedPeriod = Math.max(1, Math.floor(opts.period ?? 12));
  const iterations = clamp(Math.floor(opts.iterations ?? 3), 1, 20);

  if (n === 0) {
    return {
      points: [],
      period: requestedPeriod,
      effectivePeriod: 0,
      seasonalApplied: false,
      trendWindow: 0,
      seasonalStrength: 0,
      trendStrength: 0,
      maxIdentityError: 0
    };
  }

  const observed = sanitizeValues(series.map((p) => p.value));
  const maxSafePeriod = Math.floor(n / 2);
  const seasonalApplied = requestedPeriod >= 2 && maxSafePeriod >= 2;
  const effectivePeriod = seasonalApplied
    ? Math.min(requestedPeriod, maxSafePeriod)
    : 1;

  const autoWindow = seasonalApplied
    ? Math.max(5, effectivePeriod % 2 === 0 ? effectivePeriod + 1 : effectivePeriod)
    : Math.max(3, Math.min(n, Math.floor(n / 2) * 2 + 1));

  const rawWindow = opts.localTrendWindow ?? autoWindow;
  const oddWindow = rawWindow % 2 === 0 ? rawWindow + 1 : rawWindow;
  const trendWindow = n >= 3 ? clamp(Math.floor(oddWindow), 3, n % 2 === 0 ? n - 1 : n) : n;

  let seasonal = new Array<number>(n).fill(0);
  let trend = new Array<number>(n).fill(0);

  for (let iter = 0; iter < iterations; iter++) {
    const deseasonalized = new Array<number>(n);
    for (let i = 0; i < n; i++) {
      deseasonalized[i] = observed[i] - seasonal[i];
    }

    trend = estimateTrend(deseasonalized, effectivePeriod, seasonalApplied, trendWindow);

    if (seasonalApplied) {
      const detrended = new Array<number>(n);
      for (let i = 0; i < n; i++) {
        detrended[i] = observed[i] - trend[i];
      }
      seasonal = extractZeroMeanSeasonal(detrended, effectivePeriod);
    }
  }

  const remainder = new Array<number>(n);
  const seasonalPlusRem = new Array<number>(n);
  const trendPlusRem = new Array<number>(n);
  let maxIdentityError = 0;

  const points: StlComponentPoint[] = new Array(n);
  for (let i = 0; i < n; i++) {
    const obs = observed[i];
    const tr = trend[i];
    const se = seasonal[i];
    const rem = obs - tr - se;
    remainder[i] = rem;
    seasonalPlusRem[i] = se + rem;
    trendPlusRem[i] = tr + rem;

    const err = Math.abs(obs - (tr + se + rem));
    if (err > maxIdentityError) maxIdentityError = err;

    points[i] = {
      index: i,
      label: series[i].label ?? String(i),
      observed: obs,
      trend: tr,
      seasonal: se,
      remainder: rem
    };
  }

  const varRem = sampleVariance(remainder);
  const varSR = sampleVariance(seasonalPlusRem);
  const varTR = sampleVariance(trendPlusRem);

  const seasonalStrength =
    seasonalApplied && varSR > 1e-12 ? Math.max(0, 1 - varRem / varSR) : 0;
  const trendStrength =
    varTR > 1e-12 ? Math.max(0, 1 - varRem / varTR) : 0;

  return {
    points,
    period: requestedPeriod,
    effectivePeriod,
    seasonalApplied,
    trendWindow,
    seasonalStrength,
    trendStrength,
    maxIdentityError
  };
}

export function computeAcfPacf(
  values: readonly number[],
  maxLag?: number
): AcfPacfResult {
  const clean: number[] = [];
  for (let i = 0; i < values.length; i++) {
    if (Number.isFinite(values[i])) {
      clean.push(values[i]);
    }
  }

  const n = clean.length;
  if (n === 0) {
    return {
      n: 0,
      maxLag: 0,
      mean: 0,
      variance: 0,
      lags: [],
      acf: [],
      pacf: [],
      sigBand: 0
    };
  }

  let sum = 0;
  for (let i = 0; i < n; i++) sum += clean[i];
  const mean = sum / n;

  const centered = new Array<number>(n);
  let gamma0 = 0;
  for (let i = 0; i < n; i++) {
    const d = clean[i] - mean;
    centered[i] = d;
    gamma0 += d * d;
  }
  gamma0 /= n;

  const defaultMaxLag =
    n <= 1 ? 0 : Math.min(n - 1, Math.max(10, Math.floor(10 * Math.log10(n))));
  const effectiveMaxLag =
    maxLag !== undefined
      ? clamp(Math.floor(maxLag), 0, n - 1)
      : defaultMaxLag;

  const lags = Array.from({ length: effectiveMaxLag + 1 }, (_, i) => i);
  const acf = new Array<number>(effectiveMaxLag + 1).fill(0);
  const pacf = new Array<number>(effectiveMaxLag + 1).fill(0);
  acf[0] = 1;
  pacf[0] = 1;

  const sigBand = 1.959963984540054 / Math.sqrt(n);

  if (gamma0 <= 1e-18 || effectiveMaxLag === 0) {
    return {
      n,
      maxLag: effectiveMaxLag,
      mean,
      variance: gamma0,
      lags,
      acf,
      pacf,
      sigBand
    };
  }

  for (let k = 1; k <= effectiveMaxLag; k++) {
    let cov = 0;
    for (let t = k; t < n; t++) {
      cov += centered[t] * centered[t - k];
    }
    acf[k] = cov / (n * gamma0);
  }

  // Levinson-Durbin recursion for exact sample partial autocorrelations
  let phiPrev: number[] = [0, acf[1]];
  pacf[1] = acf[1];
  let v = 1 - acf[1] * acf[1];

  for (let k = 2; k <= effectiveMaxLag; k++) {
    if (v <= 1e-12) {
      break;
    }
    let num = acf[k];
    for (let j = 1; j < k; j++) {
      num -= phiPrev[j] * acf[k - j];
    }
    let phiKK = num / v;
    if (phiKK > 1 && phiKK < 1 + 1e-9) phiKK = 1;
    if (phiKK < -1 && phiKK > -1 - 1e-9) phiKK = -1;

    const phiCurr = new Array<number>(k + 1).fill(0);
    phiCurr[k] = phiKK;
    for (let j = 1; j < k; j++) {
      phiCurr[j] = phiPrev[j] - phiKK * phiPrev[k - j];
    }

    pacf[k] = phiKK;
    v = v * (1 - phiKK * phiKK);
    phiPrev = phiCurr;
  }

  return {
    n,
    maxLag: effectiveMaxLag,
    mean,
    variance: gamma0,
    lags,
    acf,
    pacf,
    sigBand
  };
}
