/**
 * Pure TypeScript, zero-dependency, CSP-safe Drawdown, VaR, Expected Shortfall (CVaR),
 * Cornish-Fisher VaR, and risk-adjusted ratio engine (Sharpe, Sortino, Calmar).
 */

export interface DrawdownInputPoint {
  label?: string | number;
  value: number | null | undefined;
}

export type DrawdownInputMode = "auto" | "returns" | "prices";

export interface DrawdownVarOptions {
  /** Whether input values are period returns, equity/price levels, or auto-detected. Default "auto". */
  inputMode?: DrawdownInputMode;
  /** Tail confidence level in (0, 1). Default 0.95. */
  confidence?: number;
  /** Risk-free rate (annualized when `annualize` is true, per-period otherwise). Default 0. */
  riskFreeRate?: number;
  /** Number of periods per year for annualization. Default 252. */
  periodsPerYear?: number;
  /** Whether to annualize Sharpe, Sortino, and Calmar numerator. Default true. */
  annualize?: boolean;
}

export interface DrawdownSeriesPoint {
  index: number;
  label: string;
  inputValue: number;
  periodReturn: number;
  wealthIndex: number;
  peakWealth: number;
  /** Underwater drawdown relative to running peak (always <= 0). */
  drawdown: number;
}

export interface DrawdownVarResult {
  detectedMode: "returns" | "prices";
  confidence: number;
  nObservations: number;
  nReturns: number;
  series: DrawdownSeriesPoint[];
  totalReturn: number;
  meanReturn: number;
  volatility: number;
  downsideDeviation: number;
  skewness: number;
  excessKurtosis: number;
  /** Most severe drawdown (<= 0, e.g. -0.25 for a 25% drawdown). */
  maxDrawdown: number;
  /** Index in `series` corresponding to the peak preceding `maxDrawdown`. */
  peakIndex: number;
  /** Index in `series` corresponding to the trough of `maxDrawdown`. */
  troughIndex: number;
  /** Index where wealth first recovered to `peakWealth`, or null if unrecovered. */
  recoveryIndex: number | null;
  /** Longest underwater duration in number of periods. */
  maxDrawdownDuration: number;
  /** Historical VaR as a return quantile (<= 0 for typical loss tails). */
  varHistorical: number;
  /** Historical Expected Shortfall / CVaR (mean of returns <= varHistorical, so cvarHistorical <= varHistorical). */
  cvarHistorical: number;
  /** Cornish-Fisher modified VaR as a return quantile. */
  varCornishFisher: number;
  /** Positive loss magnitude (-varHistorical). */
  varLoss: number;
  /** Positive loss magnitude (-cvarHistorical). */
  cvarLoss: number;
  /** Positive loss magnitude (-varCornishFisher). */
  cornishFisherVarLoss: number;
  sharpeRatio: number;
  sortinoRatio: number;
  calmarRatio: number;
  periodsPerYear: number;
  annualized: boolean;
  warnings: string[];
}

function isFiniteNum(v: unknown): v is number {
  return typeof v === "number" && Number.isFinite(v);
}

/**
 * Inverse standard normal CDF (Acklam's rational approximation, max error < 1.15e-9).
 */
export function normalInvCdf(p: number): number {
  if (p <= 0) return -Infinity;
  if (p >= 1) return Infinity;
  if (p === 0.5) return 0;

  const a = [
    -3.969683028665376e1, 2.209460984245205e2, -2.759285104469687e2,
    1.38357751867269e2, -3.066479806614716e1, 2.506628277459239
  ];
  const b = [
    -5.447609879822406e1, 1.615858368580409e2, -1.556989798598866e2,
    6.680131188771972e1, -1.328068155288572e1
  ];
  const c = [
    -7.784894002430293e-3, -3.223964580411365e-1, -2.400758277161838,
    -2.549732539343734, 4.374664141464968, 2.938163982698783
  ];
  const d = [
    7.784695709041462e-3, 3.224671290700398e-1, 2.445134137142996,
    3.754408661907416
  ];

  const pLow = 0.02425;
  const pHigh = 1 - pLow;

  if (p < pLow) {
    const q = Math.sqrt(-2 * Math.log(p));
    return (
      (((((c[0] * q + c[1]) * q + c[2]) * q + c[3]) * q + c[4]) * q + c[5]) /
      ((((d[0] * q + d[1]) * q + d[2]) * q + d[3]) * q + 1)
    );
  }
  if (p <= pHigh) {
    const q = p - 0.5;
    const r = q * q;
    return (
      ((((((a[0] * r + a[1]) * r + a[2]) * r + a[3]) * r + a[4]) * r + a[5]) * q) /
      (((((b[0] * r + b[1]) * r + b[2]) * r + b[3]) * r + b[4]) * r + 1)
    );
  }
  const q = Math.sqrt(-2 * Math.log(1 - p));
  return (
    -(((((c[0] * q + c[1]) * q + c[2]) * q + c[3]) * q + c[4]) * q + c[5]) /
    ((((d[0] * q + d[1]) * q + d[2]) * q + d[3]) * q + 1)
  );
}

/**
 * Linear-interpolated quantile (Hyndman & Fan Type 7, matching NumPy / R default).
 */
function quantileSorted(sorted: ReadonlyArray<number>, prob: number): number {
  const n = sorted.length;
  if (n === 0) return 0;
  if (n === 1) return sorted[0];
  const clamped = Math.max(0, Math.min(1, prob));
  const pos = clamped * (n - 1);
  const lo = Math.floor(pos);
  const hi = Math.ceil(pos);
  const frac = pos - lo;
  return sorted[lo] * (1 - frac) + sorted[hi] * frac;
}

function detectMode(values: ReadonlyArray<number>, requested: DrawdownInputMode): "returns" | "prices" {
  if (requested === "returns" || requested === "prices") {
    return requested;
  }
  if (values.length === 0) return "returns";
  let hasNonPositive = false;
  let allSmallMagnitude = true;
  for (const v of values) {
    if (v <= 0) {
      hasNonPositive = true;
      break;
    }
    if (Math.abs(v) >= 0.5) {
      allSmallMagnitude = false;
    }
  }
  if (hasNonPositive || allSmallMagnitude) {
    return "returns";
  }
  return "prices";
}

/**
 * Compute cumulative wealth index, underwater drawdown series, Historical VaR/CVaR,
 * Cornish-Fisher VaR, and Sharpe / Sortino / Calmar ratios.
 */
export function computeDrawdownAndVar(
  points: ReadonlyArray<DrawdownInputPoint>,
  opts: DrawdownVarOptions = {}
): DrawdownVarResult {
  const rawConf = isFiniteNum(opts.confidence) ? opts.confidence : 0.95;
  const confidence = Math.min(0.9999, Math.max(0.5, rawConf));
  const riskFreeRate = isFiniteNum(opts.riskFreeRate) ? opts.riskFreeRate : 0;
  const periodsPerYear =
    isFiniteNum(opts.periodsPerYear) && opts.periodsPerYear > 0 ? opts.periodsPerYear : 252;
  const annualize = opts.annualize ?? true;
  const warnings: string[] = [];

  if (rawConf !== confidence) {
    warnings.push(`Confidence ${rawConf} clamped to valid range [0.5, 0.9999].`);
  }

  const valid: Array<{ label: string; value: number }> = [];
  let droppedCount = 0;
  for (let i = 0; i < (points?.length ?? 0); i++) {
    const p = points[i];
    if (p && isFiniteNum(p.value)) {
      valid.push({
        label: p.label !== undefined ? String(p.label) : String(i),
        value: p.value
      });
    } else {
      droppedCount++;
    }
  }
  if (droppedCount > 0) {
    warnings.push(`Ignored ${droppedCount} non-finite or missing input point(s).`);
  }

  const detectedMode = detectMode(
    valid.map((v) => v.value),
    opts.inputMode ?? "auto"
  );

  if (valid.length === 0) {
    warnings.push("No valid input points provided.");
    return {
      detectedMode,
      confidence,
      nObservations: 0,
      nReturns: 0,
      series: [],
      totalReturn: 0,
      meanReturn: 0,
      volatility: 0,
      downsideDeviation: 0,
      skewness: 0,
      excessKurtosis: 0,
      maxDrawdown: 0,
      peakIndex: 0,
      troughIndex: 0,
      recoveryIndex: null,
      maxDrawdownDuration: 0,
      varHistorical: 0,
      cvarHistorical: 0,
      varCornishFisher: 0,
      varLoss: 0,
      cvarLoss: 0,
      cornishFisherVarLoss: 0,
      sharpeRatio: 0,
      sortinoRatio: 0,
      calmarRatio: 0,
      periodsPerYear,
      annualized: annualize,
      warnings
    };
  }

  const series: DrawdownSeriesPoint[] = [];
  const returns: number[] = [];

  if (detectedMode === "prices") {
    const basePrice = valid[0].value;
    if (basePrice <= 0) {
      warnings.push("Initial price is non-positive; falling back to return mode.");
    }
    const safeBase = basePrice > 0 ? basePrice : 1;
    let peakWealth = 1;
    for (let i = 0; i < valid.length; i++) {
      const price = valid[i].value;
      const wealth = price / safeBase;
      const prevPrice = i > 0 ? valid[i - 1].value : price;
      const periodReturn = i > 0 && prevPrice > 0 ? price / prevPrice - 1 : 0;
      if (i > 0) {
        returns.push(periodReturn);
      }
      if (wealth > peakWealth) peakWealth = wealth;
      const drawdown = peakWealth > 0 ? Math.min(0, wealth / peakWealth - 1) : 0;
      series.push({
        index: i,
        label: valid[i].label,
        inputValue: price,
        periodReturn,
        wealthIndex: wealth,
        peakWealth,
        drawdown
      });
    }
  } else {
    let wealth = 1;
    let peakWealth = 1;
    for (let i = 0; i < valid.length; i++) {
      const r = valid[i].value;
      returns.push(r);
      wealth *= 1 + r;
      if (wealth < 0) wealth = 0;
      if (wealth > peakWealth) peakWealth = wealth;
      const drawdown = peakWealth > 0 ? Math.min(0, wealth / peakWealth - 1) : 0;
      series.push({
        index: i,
        label: valid[i].label,
        inputValue: r,
        periodReturn: r,
        wealthIndex: wealth,
        peakWealth,
        drawdown
      });
    }
  }

  // Max drawdown, peak index, trough index, recovery index, max duration
  let maxDrawdown = 0;
  let runningPeakIdx = 0;
  let runningPeakWealth = detectedMode === "returns" ? Math.max(1, series[0].wealthIndex) : series[0].wealthIndex;
  if (detectedMode === "returns" && series[0].wealthIndex < 1) {
    runningPeakIdx = 0;
    runningPeakWealth = 1;
  }
  let peakIndex = 0;
  let troughIndex = 0;
  let currentDuration = 0;
  let maxDrawdownDuration = 0;

  for (let i = 0; i < series.length; i++) {
    const pt = series[i];
    if (pt.wealthIndex >= runningPeakWealth - 1e-15) {
      runningPeakWealth = pt.wealthIndex;
      runningPeakIdx = i;
      currentDuration = 0;
    } else {
      currentDuration++;
      if (currentDuration > maxDrawdownDuration) {
        maxDrawdownDuration = currentDuration;
      }
    }
    if (pt.drawdown < maxDrawdown) {
      maxDrawdown = pt.drawdown;
      peakIndex = runningPeakIdx;
      troughIndex = i;
    }
  }

  let recoveryIndex: number | null = null;
  if (maxDrawdown < 0) {
    const targetPeak = series[troughIndex].peakWealth;
    for (let i = troughIndex + 1; i < series.length; i++) {
      if (series[i].wealthIndex >= targetPeak - 1e-12) {
        recoveryIndex = i;
        break;
      }
    }
  }

  const finalWealth = series[series.length - 1].wealthIndex;
  const totalReturn = finalWealth - 1;

  // Return distribution moments
  const m = returns.length;
  if (m === 0) {
    warnings.push("Single price observation produces zero returns; risk metrics default to 0.");
    return {
      detectedMode,
      confidence,
      nObservations: valid.length,
      nReturns: 0,
      series,
      totalReturn,
      meanReturn: 0,
      volatility: 0,
      downsideDeviation: 0,
      skewness: 0,
      excessKurtosis: 0,
      maxDrawdown,
      peakIndex,
      troughIndex,
      recoveryIndex,
      maxDrawdownDuration,
      varHistorical: 0,
      cvarHistorical: 0,
      varCornishFisher: 0,
      varLoss: 0,
      cvarLoss: 0,
      cornishFisherVarLoss: 0,
      sharpeRatio: 0,
      sortinoRatio: 0,
      calmarRatio: 0,
      periodsPerYear,
      annualized: annualize,
      warnings
    };
  }

  const meanReturn = returns.reduce((s, v) => s + v, 0) / m;
  let sumSq = 0;
  let sumCube = 0;
  let sumQuad = 0;
  for (const r of returns) {
    const d = r - meanReturn;
    const d2 = d * d;
    sumSq += d2;
    sumCube += d2 * d;
    sumQuad += d2 * d2;
  }

  const variance = m >= 2 ? sumSq / (m - 1) : 0;
  const volatility = Math.sqrt(Math.max(0, variance));
  const popStd = Math.sqrt(Math.max(0, sumSq / m));
  const skewness = m >= 3 && popStd > 1e-15 ? sumCube / (m * Math.pow(popStd, 3)) : 0;
  const excessKurtosis =
    m >= 4 && popStd > 1e-15 ? sumQuad / (m * Math.pow(popStd, 4)) - 3 : 0;

  // Historical VaR & Expected Shortfall (CVaR) at alpha = 1 - confidence
  const sorted = [...returns].sort((a, b) => a - b);
  const alpha = 1 - confidence;
  const varHistorical = quantileSorted(sorted, alpha);

  let tailSum = 0;
  let tailCount = 0;
  for (const r of sorted) {
    if (r <= varHistorical + 1e-15) {
      tailSum += r;
      tailCount++;
    } else {
      break;
    }
  }
  const cvarHistorical = tailCount > 0 ? tailSum / tailCount : sorted[0];

  // Cornish-Fisher modified VaR
  const z = normalInvCdf(alpha);
  const z2 = z * z;
  const z3 = z2 * z;
  const zCf =
    z +
    ((z2 - 1) * skewness) / 6 +
    ((z3 - 3 * z) * excessKurtosis) / 24 -
    ((2 * z3 - 5 * z) * skewness * skewness) / 36;
  const varCornishFisher = meanReturn + zCf * volatility;

  // Risk-adjusted ratios
  const rfPerPeriod = annualize ? riskFreeRate / periodsPerYear : riskFreeRate;
  const meanExcess = meanReturn - rfPerPeriod;
  const scale = annualize ? Math.sqrt(periodsPerYear) : 1;

  let downsideSumSq = 0;
  for (const r of returns) {
    const neg = Math.min(0, r - rfPerPeriod);
    downsideSumSq += neg * neg;
  }
  const downsideDeviation = Math.sqrt(downsideSumSq / m);

  const sharpeRatio = volatility > 1e-15 ? (meanExcess / volatility) * scale : 0;
  const sortinoRatio =
    downsideDeviation > 1e-15 ? (meanExcess / downsideDeviation) * scale : 0;

  const annReturn =
    annualize && m > 0
      ? finalWealth > 1e-12
        ? Math.pow(finalWealth, periodsPerYear / m) - 1
        : meanReturn * periodsPerYear
      : meanReturn;
  const calmarRatio = maxDrawdown < -1e-15 ? annReturn / Math.abs(maxDrawdown) : 0;

  return {
    detectedMode,
    confidence,
    nObservations: valid.length,
    nReturns: m,
    series,
    totalReturn,
    meanReturn,
    volatility,
    downsideDeviation,
    skewness,
    excessKurtosis,
    maxDrawdown,
    peakIndex,
    troughIndex,
    recoveryIndex,
    maxDrawdownDuration,
    varHistorical,
    cvarHistorical,
    varCornishFisher,
    varLoss: -varHistorical,
    cvarLoss: -cvarHistorical,
    cornishFisherVarLoss: -varCornishFisher,
    sharpeRatio,
    sortinoRatio,
    calmarRatio,
    periodsPerYear,
    annualized: annualize,
    warnings
  };
}
