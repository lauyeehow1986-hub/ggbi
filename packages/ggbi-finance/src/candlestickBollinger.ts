/**
 * Pure TypeScript, zero-dependency, CSP-safe Candlestick + Bollinger Bands + Wilder RSI-14 engine.
 * Zero network, zero DOM globals, zero Node globals, zero Math.random(), zero eval/new Function.
 */

export interface OhlcInputRow {
  label: string;
  open?: number | null;
  high?: number | null;
  low?: number | null;
  close: number;
  volume?: number | null;
}

export type CandleDirection = "bullish" | "bearish" | "doji";

export interface CandlestickBollingerOptions {
  /** Rolling window length for SMA and Bollinger Bands. Default 20. */
  window?: number;
  /** Standard-deviation multiplier for upper/lower bands. Default 2. */
  k?: number;
  /** Wilder smoothing period for RSI. Default 14. */
  rsiPeriod?: number;
  /** Standard deviation estimator used for bands: "pop" (N, standard Bollinger) or "sample" (N-1). Default "pop". */
  sdMode?: "pop" | "sample";
}

export interface CandlestickBollingerBar {
  index: number;
  label: string;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number | null;
  direction: CandleDirection;
  isBullish: boolean;
  /** Rolling Simple Moving Average over `window` bars, or null before window is filled. */
  sma: number | null;
  /** Population standard deviation over `window` bars, or null before window is filled. */
  sdPop: number | null;
  /** Sample standard deviation over `window` bars (N-1), or null before window is filled or if window < 2. */
  sdSample: number | null;
  /** Standard deviation used to construct Bollinger bands (matches `sdMode`). */
  sd: number | null;
  /** Upper Bollinger band: sma + k * sd. */
  upper: number | null;
  /** Lower Bollinger band: sma - k * sd. */
  lower: number | null;
  /** Bollinger %B: (close - lower) / (upper - lower), 0.5 when band width is 0. */
  percentB: number | null;
  /** Bollinger bandwidth: (upper - lower) / |sma|, 0 when sma is 0 or constant series. */
  bandwidth: number | null;
  /** Wilder-smoothed RSI (0-100), or null before `rsiPeriod` price changes exist. */
  rsi14: number | null;
}

export interface CandlestickBollingerSummary {
  minPrice: number;
  maxPrice: number;
  maxVolume: number;
  lastClose: number | null;
  lastRsi: number | null;
  /** Percentage return from first valid close to last valid close (e.g. 10 = +10%). */
  periodReturnPct: number | null;
}

export interface CandlestickBollingerResult {
  bars: CandlestickBollingerBar[];
  window: number;
  k: number;
  rsiPeriod: number;
  sdMode: "pop" | "sample";
  summary: CandlestickBollingerSummary;
  warnings: string[];
}

function isFiniteNum(v: unknown): v is number {
  return typeof v === "number" && Number.isFinite(v);
}

/**
 * Compute synthesized OHLC bars, Bollinger Bands (SMA, population & sample SD, %B, bandwidth),
 * candle direction, Wilder RSI-14, and summary statistics.
 */
export function computeCandlestickBollinger(
  rows: ReadonlyArray<OhlcInputRow>,
  opts: CandlestickBollingerOptions = {}
): CandlestickBollingerResult {
  const rawWindow = isFiniteNum(opts.window) ? Math.floor(opts.window) : 20;
  const window = Math.max(1, rawWindow);
  const k = isFiniteNum(opts.k) && opts.k >= 0 ? opts.k : 2;
  const rawRsiPeriod = isFiniteNum(opts.rsiPeriod) ? Math.floor(opts.rsiPeriod) : 14;
  const rsiPeriod = Math.max(1, rawRsiPeriod);
  const sdMode: "pop" | "sample" = opts.sdMode === "sample" ? "sample" : "pop";
  const warnings: string[] = [];

  if (rawWindow < 1) {
    warnings.push(`Window ${rawWindow} clamped to 1.`);
  }
  if (rawRsiPeriod < 1) {
    warnings.push(`RSI period ${rawRsiPeriod} clamped to 1.`);
  }
  if (isFiniteNum(opts.k) && opts.k < 0) {
    warnings.push(`Bollinger multiplier k=${opts.k} is negative; defaulting to 2.`);
  }

  const valid: OhlcInputRow[] = [];
  let dropped = 0;
  for (let i = 0; i < (rows?.length ?? 0); i++) {
    const r = rows[i];
    if (r && isFiniteNum(r.close)) {
      valid.push(r);
    } else {
      dropped++;
    }
  }
  if (dropped > 0) {
    warnings.push(`Ignored ${dropped} row(s) with missing or non-finite close price.`);
  }

  if (valid.length === 0) {
    warnings.push("No valid OHLC rows provided.");
    return {
      bars: [],
      window,
      k,
      rsiPeriod,
      sdMode,
      summary: {
        minPrice: 0,
        maxPrice: 0,
        maxVolume: 0,
        lastClose: null,
        lastRsi: null,
        periodReturnPct: null
      },
      warnings
    };
  }

  const bars: CandlestickBollingerBar[] = [];
  const closes: number[] = [];

  // Running Wilder RSI state
  let sumInitGain = 0;
  let sumInitLoss = 0;
  let avgGain = 0;
  let avgLoss = 0;

  let minPrice = Infinity;
  let maxPrice = -Infinity;
  let maxVolume = 0;
  let lastRsi: number | null = null;
  let synthesizedOpenCount = 0;
  let synthesizedRangeCount = 0;

  for (let i = 0; i < valid.length; i++) {
    const row = valid[i];
    const close = row.close;
    closes.push(close);

    const prevClose = i > 0 ? valid[i - 1].close : close;
    let open: number;
    if (isFiniteNum(row.open)) {
      open = row.open;
    } else {
      open = prevClose;
      synthesizedOpenCount++;
    }

    const bodyMax = Math.max(open, close);
    const bodyMin = Math.min(open, close);

    let high: number;
    if (isFiniteNum(row.high)) {
      high = Math.max(row.high, bodyMax);
    } else {
      high = bodyMax;
      synthesizedRangeCount++;
    }

    let low: number;
    if (isFiniteNum(row.low)) {
      low = Math.min(row.low, bodyMin);
    } else {
      low = bodyMin;
      synthesizedRangeCount++;
    }

    const volume = isFiniteNum(row.volume) && row.volume >= 0 ? row.volume : null;
    if (volume !== null && volume > maxVolume) {
      maxVolume = volume;
    }
    if (low < minPrice) minPrice = low;
    if (high > maxPrice) maxPrice = high;

    const direction: CandleDirection =
      close > open ? "bullish" : close < open ? "bearish" : "doji";
    const isBullish = close >= open;

    // Bollinger Bands (rolling window)
    let sma: number | null = null;
    let sdPop: number | null = null;
    let sdSample: number | null = null;
    let sd: number | null = null;
    let upper: number | null = null;
    let lower: number | null = null;
    let percentB: number | null = null;
    let bandwidth: number | null = null;

    if (i >= window - 1) {
      const start = i - window + 1;
      let sum = 0;
      for (let j = start; j <= i; j++) {
        sum += closes[j];
      }
      const mean = sum / window;
      let sumSq = 0;
      for (let j = start; j <= i; j++) {
        const diff = closes[j] - mean;
        sumSq += diff * diff;
      }
      const popStd = Math.sqrt(Math.max(0, sumSq / window));
      const sampStd = window >= 2 ? Math.sqrt(Math.max(0, sumSq / (window - 1))) : 0;
      const activeSd = sdMode === "sample" ? sampStd : popStd;

      sma = mean;
      sdPop = popStd;
      sdSample = window >= 2 ? sampStd : null;
      sd = activeSd;
      upper = mean + k * activeSd;
      lower = mean - k * activeSd;

      const spread = upper - lower;
      bandwidth = Math.abs(mean) > 1e-15 ? spread / Math.abs(mean) : 0;
      if (spread <= 1e-15) {
        percentB = 0.5;
      } else {
        percentB = (close - lower) / spread;
      }
    }

    // Wilder RSI-14
    let rsi14: number | null = null;
    if (i > 0) {
      const change = close - prevClose;
      const gain = change > 0 ? change : 0;
      const loss = change < 0 ? -change : 0;

      if (i <= rsiPeriod) {
        sumInitGain += gain;
        sumInitLoss += loss;
        if (i === rsiPeriod) {
          avgGain = sumInitGain / rsiPeriod;
          avgLoss = sumInitLoss / rsiPeriod;
          rsi14 = computeWilderRsi(avgGain, avgLoss);
        }
      } else {
        avgGain = (avgGain * (rsiPeriod - 1) + gain) / rsiPeriod;
        avgLoss = (avgLoss * (rsiPeriod - 1) + loss) / rsiPeriod;
        rsi14 = computeWilderRsi(avgGain, avgLoss);
      }
    }

    if (rsi14 !== null) {
      lastRsi = rsi14;
    }

    bars.push({
      index: i,
      label: row.label !== undefined && row.label !== null ? String(row.label) : String(i),
      open,
      high,
      low,
      close,
      volume,
      direction,
      isBullish,
      sma,
      sdPop,
      sdSample,
      sd,
      upper,
      lower,
      percentB,
      bandwidth,
      rsi14
    });
  }

  if (synthesizedOpenCount > 0) {
    warnings.push(
      `Synthesized missing open price from prior close for ${synthesizedOpenCount} bar(s).`
    );
  }
  if (synthesizedRangeCount > 0) {
    warnings.push(
      `Synthesized missing high/low bounds from open/close for ${synthesizedRangeCount} field(s).`
    );
  }

  const firstClose = closes[0];
  const lastClose = closes[closes.length - 1];
  const periodReturnPct =
    Math.abs(firstClose) > 1e-15 ? ((lastClose - firstClose) / Math.abs(firstClose)) * 100 : null;

  return {
    bars,
    window,
    k,
    rsiPeriod,
    sdMode,
    summary: {
      minPrice,
      maxPrice,
      maxVolume,
      lastClose,
      lastRsi,
      periodReturnPct
    },
    warnings
  };
}

function computeWilderRsi(avgGain: number, avgLoss: number): number {
  const eps = 1e-15;
  if (avgGain <= eps && avgLoss <= eps) {
    return 50;
  }
  if (avgLoss <= eps) {
    return 100;
  }
  if (avgGain <= eps) {
    return 0;
  }
  const rs = avgGain / avgLoss;
  const rsi = 100 - 100 / (1 + rs);
  return Math.max(0, Math.min(100, rsi));
}
