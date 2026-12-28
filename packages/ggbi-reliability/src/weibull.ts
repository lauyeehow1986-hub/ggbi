/**
 * 2-Parameter Weibull Reliability Analysis (Pure TypeScript, Zero Dependencies).
 *
 * Supports right-censored data using Johnson's adjusted rank increments,
 * Bernard's median ranks for probability plotting, rank-regression seeding,
 * damped Newton-Raphson MLE on the shifted profile score equation,
 * Lanczos Gamma approximation for MTTF, and Fisher-information confidence bounds.
 */

export interface WeibullRecord {
  /** Strictly positive, finite time-to-event or censoring time. */
  time: number;
  /** Event indicator: 1 = observed failure, 0 = right-censored. */
  event: 0 | 1;
}

export type WeibullRegime = "infant_mortality" | "random" | "wear_out";

export interface WeibullOptions {
  /** Two-sided confidence level in (0, 1). Default: 0.95. */
  confidence?: number;
  /** Number of points to generate along the survival/hazard curve. Default: 50. */
  curvePoints?: number;
  /** Maximum Newton-Raphson iterations. Default: 100. */
  maxIterations?: number;
  /** Convergence tolerance for score function |g(beta)| and step size. Default: 1e-10. */
  tolerance?: number;
}

export interface WeibullPlotPoint {
  time: number;
  /** 1-based rank among sorted valid observations. */
  rank: number;
  /** Johnson's adjusted order number accounting for right-censoring. */
  adjustedRank: number;
  /** Bernard's median rank F_i = (adjRank - 0.3) / (n + 0.4). */
  medianRank: number;
  /** ln(time). */
  lnTime: number;
  /** ln(-ln(1 - medianRank)), linearized Weibull y-coordinate. */
  lnNegLnSurvival: number;
  event: 0 | 1;
}

export interface WeibullFittedPoint {
  time: number;
  failureProb: number;
  lnTime: number;
  lnNegLnSurvival: number;
}

export interface WeibullCurvePoint {
  time: number;
  survival: number;
  failureProb: number;
  hazard: number;
  density: number;
  survivalLower: number;
  survivalUpper: number;
  lnTime: number;
  lnNegLnSurvival: number;
}

export interface WeibullParameterCI {
  lower: number;
  upper: number;
}

export interface WeibullResult {
  /** Shape parameter (slope). */
  beta: number;
  /** Scale parameter (characteristic life, ~63.2% failed). */
  eta: number;
  betaCI: WeibullParameterCI;
  etaCI: WeibullParameterCI;
  /** 10th percentile life (10% cumulative failure). */
  b10: number;
  /** 50th percentile life (median life). */
  b50: number;
  /** Mean Time To Failure: eta * Gamma(1 + 1 / beta). */
  mttf: number;
  regime: WeibullRegime;
  nTotal: number;
  nFailures: number;
  nCensored: number;
  confidence: number;
  logLikelihood: number;
  /** Coefficient of determination of the probability-plot rank regression. */
  rSquared: number;
  converged: boolean;
  iterations: number;
  plotPoints: WeibullPlotPoint[];
  fittedLine: WeibullFittedPoint[];
  curvePoints: WeibullCurvePoint[];
}

const LANCZOS_G = 7;
const LANCZOS_COEFFS: readonly number[] = [
  0.99999999999980993,
  676.5203681218851,
  -1259.1392167224028,
  771.32342877765313,
  -176.61502916214059,
  12.507343278686905,
  -0.13857109526572012,
  9.9843695780195716e-6,
  1.5056327351493116e-7
];

/**
 * Computes Gamma(z) for real z > 0 using the 9-term Lanczos approximation
 * with Euler's reflection formula for z < 0.5.
 */
export function lanczosGamma(z: number): number {
  if (!Number.isFinite(z)) {
    return Number.NaN;
  }
  if (z < 0.5) {
    const sinVal = Math.sin(Math.PI * z);
    if (Math.abs(sinVal) < 1e-15) {
      return Number.POSITIVE_INFINITY;
    }
    return Math.PI / (sinVal * lanczosGamma(1 - z));
  }
  const zm1 = z - 1;
  let x = LANCZOS_COEFFS[0];
  for (let i = 1; i < LANCZOS_COEFFS.length; i += 1) {
    x += LANCZOS_COEFFS[i] / (zm1 + i);
  }
  const t = zm1 + LANCZOS_G + 0.5;
  return Math.sqrt(2 * Math.PI) * Math.pow(t, zm1 + 0.5) * Math.exp(-t) * x;
}

/**
 * Peter Acklam's rational approximation for the inverse standard normal CDF.
 * Accurate to ~1.15e-9 across (0, 1).
 */
function inverseStandardNormal(p: number): number {
  if (p <= 0) return Number.NEGATIVE_INFINITY;
  if (p >= 1) return Number.POSITIVE_INFINITY;
  if (p === 0.5) return 0;

  const a1 = -3.969683028665376e1;
  const a2 = 2.209460984245205e2;
  const a3 = -2.759285104469687e2;
  const a4 = 1.38357751867269e2;
  const a5 = -3.066479806614716e1;
  const a6 = 2.506628277459239;

  const b1 = -5.447609879822406e1;
  const b2 = 1.615858368580409e2;
  const b3 = -1.556989798598866e2;
  const b4 = 6.680131188771972e1;
  const b5 = -1.328068155288572e1;

  const c1 = -7.784894002430293e-3;
  const c2 = -3.223964580411365e-1;
  const c3 = -2.400758277161838;
  const c4 = -2.549732539343734;
  const c5 = 4.374664141464968;
  const c6 = 2.938163982698783;

  const d1 = 7.784695709041462e-3;
  const d2 = 3.224671290700398e-1;
  const d3 = 2.445134137142996;
  const d4 = 3.754408661907416;

  const pLow = 0.02425;
  const pHigh = 1 - pLow;

  if (p < pLow) {
    const q = Math.sqrt(-2 * Math.log(p));
    return (
      (((((c1 * q + c2) * q + c3) * q + c4) * q + c5) * q + c6) /
      ((((d1 * q + d2) * q + d3) * q + d4) * q + 1)
    );
  }
  if (p <= pHigh) {
    const q = p - 0.5;
    const r = q * q;
    return (
      ((((((a1 * r + a2) * r + a3) * r + a4) * r + a5) * r + a6) * q) /
      (((((b1 * r + b2) * r + b3) * r + b4) * r + b5) * r + 1)
    );
  }
  const q = Math.sqrt(-2 * Math.log(1 - p));
  return -(
    (((((c1 * q + c2) * q + c3) * q + c4) * q + c5) * q + c6) /
    ((((d1 * q + d2) * q + d3) * q + d4) * q + 1)
  );
}

function classifyRegime(beta: number): WeibullRegime {
  if (beta < 0.9) return "infant_mortality";
  if (beta <= 1.1) return "random";
  return "wear_out";
}

function clamp(value: number, min: number, max: number): number {
  if (value < min) return min;
  if (value > max) return max;
  return value;
}

function computeWeibullLogLikelihood(
  logTimes: number[],
  events: Array<0 | 1>,
  beta: number,
  eta: number
): number {
  const lnBeta = Math.log(beta);
  const lnEta = Math.log(eta);
  let sum = 0;
  for (let i = 0; i < logTimes.length; i += 1) {
    const z = beta * (logTimes[i] - lnEta);
    const expZ = Math.exp(clamp(z, -700, 700));
    if (events[i] === 1) {
      sum += lnBeta - lnEta + (beta - 1) * (logTimes[i] - lnEta) - expZ;
    } else {
      sum -= expZ;
    }
  }
  return sum;
}

export function computeWeibullAnalysis(
  records: readonly WeibullRecord[],
  opts: WeibullOptions = {}
): WeibullResult {
  const confidenceRaw = opts.confidence ?? 0.95;
  const confidence = clamp(
    Number.isFinite(confidenceRaw) ? confidenceRaw : 0.95,
    1e-6,
    1 - 1e-6
  );
  const curveCount = Math.max(
    2,
    Math.floor(Number.isFinite(opts.curvePoints ?? 50) ? (opts.curvePoints ?? 50) : 50)
  );
  const maxIterations = Math.max(
    1,
    Math.floor(Number.isFinite(opts.maxIterations ?? 100) ? (opts.maxIterations ?? 100) : 100)
  );
  const tolerance =
    Number.isFinite(opts.tolerance ?? 1e-10) && (opts.tolerance ?? 1e-10) > 0
      ? (opts.tolerance ?? 1e-10)
      : 1e-10;

  // Filter non-positive / NaN / non-finite times and sort ascending (failures before censored on ties).
  const valid: WeibullRecord[] = [];
  for (let i = 0; i < records.length; i += 1) {
    const rec = records[i];
    if (rec && Number.isFinite(rec.time) && rec.time > 0) {
      valid.push({ time: rec.time, event: rec.event === 1 ? 1 : 0 });
    }
  }
  valid.sort((a, b) => (a.time !== b.time ? a.time - b.time : b.event - a.event));

  const nTotal = valid.length;
  let nFailures = 0;
  for (let i = 0; i < nTotal; i += 1) {
    if (valid[i].event === 1) nFailures += 1;
  }
  const nCensored = nTotal - nFailures;

  if (nFailures === 0) {
    throw new Error("Weibull analysis requires at least 1 valid failure observation (event = 1).");
  }

  // Johnson's adjusted ranks & Bernard's median ranks for observed failures.
  const plotPoints: WeibullPlotPoint[] = [];
  let prevAdjRank = 0;
  for (let i = 0; i < nTotal; i += 1) {
    const rec = valid[i];
    if (rec.event !== 1) continue;
    const reverseRank = nTotal - i;
    const increment = (nTotal + 1 - prevAdjRank) / (1 + reverseRank);
    const adjustedRank = prevAdjRank + increment;
    prevAdjRank = adjustedRank;

    const medianRank = clamp((adjustedRank - 0.3) / (nTotal + 0.4), 1e-12, 1 - 1e-12);
    plotPoints.push({
      time: rec.time,
      rank: i + 1,
      adjustedRank,
      medianRank,
      lnTime: Math.log(rec.time),
      lnNegLnSurvival: Math.log(-Math.log(1 - medianRank)),
      event: 1
    });
  }

  // Rank regression seed (RRY: y = beta * x - beta * ln(eta)).
  const m = plotPoints.length;
  let sumX = 0;
  let sumY = 0;
  for (let i = 0; i < m; i += 1) {
    sumX += plotPoints[i].lnTime;
    sumY += plotPoints[i].lnNegLnSurvival;
  }
  const meanX = sumX / m;
  const meanY = sumY / m;
  let sXX = 0;
  let sYY = 0;
  let sXY = 0;
  for (let i = 0; i < m; i += 1) {
    const dx = plotPoints[i].lnTime - meanX;
    const dy = plotPoints[i].lnNegLnSurvival - meanY;
    sXX += dx * dx;
    sYY += dy * dy;
    sXY += dx * dy;
  }

  let seedBeta = 1;
  let rSquared = 0;
  if (m >= 2 && sXX > 1e-15) {
    const slope = sXY / sXX;
    if (Number.isFinite(slope) && slope > 0) {
      seedBeta = clamp(slope, 0.1, 20);
    }
    if (sYY > 1e-15) {
      rSquared = clamp((sXY * sXY) / (sXX * sYY), 0, 1);
    }
  }

  // Precompute shifted log-times for numerically stable profile MLE.
  const logTimes = new Array<number>(nTotal);
  const events = new Array<0 | 1>(nTotal);
  let maxLogTime = Number.NEGATIVE_INFINITY;
  for (let i = 0; i < nTotal; i += 1) {
    const lt = Math.log(valid[i].time);
    logTimes[i] = lt;
    events[i] = valid[i].event;
    if (lt > maxLogTime) maxLogTime = lt;
  }

  const shiftedU = new Array<number>(nTotal);
  let meanFailureU = 0;
  let minFailureU = Number.POSITIVE_INFINITY;
  let maxFailureU = Number.NEGATIVE_INFINITY;
  for (let i = 0; i < nTotal; i += 1) {
    const u = logTimes[i] - maxLogTime;
    shiftedU[i] = u;
    if (events[i] === 1) {
      meanFailureU += u;
      if (u < minFailureU) minFailureU = u;
      if (u > maxFailureU) maxFailureU = u;
    }
  }
  meanFailureU /= nFailures;

  const evalProfile = (b: number): { g: number; dg: number; s0: number } => {
    let s0 = 0;
    let s1 = 0;
    let s2 = 0;
    for (let i = 0; i < nTotal; i += 1) {
      const u = shiftedU[i];
      const bu = b * u;
      if (bu < -700) continue;
      const w = Math.exp(bu);
      s0 += w;
      s1 += w * u;
      s2 += w * u * u;
    }
    const meanU = s1 / s0;
    const varU = Math.max(0, s2 / s0 - meanU * meanU);
    return {
      g: 1 / b + meanFailureU - meanU,
      dg: -(1 / (b * b)) - varU,
      s0
    };
  };

  // Handle degenerate single-failure or identical failure times safely.
  const hasSpread = nFailures >= 2 && maxFailureU - minFailureU > 1e-12;
  let beta = seedBeta;
  let converged = false;
  let iterations = 0;

  if (hasSpread) {
    let current = evalProfile(beta);
    for (let iter = 1; iter <= maxIterations; iter += 1) {
      iterations = iter;
      if (!Number.isFinite(current.g) || !Number.isFinite(current.dg) || current.dg >= 0) {
        break;
      }
      if (Math.abs(current.g) < tolerance) {
        converged = true;
        break;
      }

      const rawStep = -current.g / current.dg;
      let stepScale = 1;
      let nextBeta = beta;
      let nextEval = current;
      let accepted = false;

      // Damped backtracking to guarantee positive beta and monotonic reduction in |g(beta)|.
      for (let bt = 0; bt < 40; bt += 1) {
        const candidate = clamp(beta + stepScale * rawStep, 1e-4, 1e3);
        const ev = evalProfile(candidate);
        if (
          Number.isFinite(ev.g) &&
          Number.isFinite(ev.s0) &&
          ev.s0 > 0 &&
          (Math.abs(ev.g) < Math.abs(current.g) || Math.abs(candidate - beta) < tolerance * 0.1)
        ) {
          nextBeta = candidate;
          nextEval = ev;
          accepted = true;
          break;
        }
        stepScale *= 0.5;
      }

      const relChange = Math.abs(nextBeta - beta) / Math.max(1, beta);
      beta = nextBeta;
      current = nextEval;

      if (Math.abs(current.g) < tolerance || relChange < tolerance) {
        converged = true;
        break;
      }
      if (!accepted) {
        break;
      }
    }
  }

  const finalEval = evalProfile(beta);
  const lnEta = maxLogTime + Math.log(finalEval.s0 / nFailures) / beta;
  const eta = Math.exp(lnEta);

  // Observed Fisher information matrix at MLE for (beta, eta).
  let iBB = nFailures / (beta * beta);
  let iBE = 0;
  for (let i = 0; i < nTotal; i += 1) {
    const lnRatio = logTimes[i] - lnEta;
    const z = beta * lnRatio;
    if (z < -700) continue;
    const tRatioBeta = Math.exp(clamp(z, -700, 700));
    iBB += tRatioBeta * lnRatio * lnRatio;
    iBE += tRatioBeta * lnRatio;
  }
  iBE *= -beta / eta;
  const iEE = (nFailures * beta * beta) / (eta * eta);

  const det = iBB * iEE - iBE * iBE;
  let varBeta = 0;
  let varEta = 0;
  let covBetaEta = 0;
  if (Number.isFinite(det) && det > 1e-30) {
    varBeta = Math.max(0, iEE / det);
    varEta = Math.max(0, iBB / det);
    covBetaEta = -iBE / det;
  }

  const zCrit = inverseStandardNormal(0.5 + confidence / 2);
  const seBeta = Math.sqrt(varBeta);
  const seEta = Math.sqrt(varEta);

  // Log-transformed (Meeker & Escobar) confidence intervals remain strictly positive.
  const betaCI: WeibullParameterCI =
    seBeta > 0 && beta > 0
      ? {
          lower: beta * Math.exp((-zCrit * seBeta) / beta),
          upper: beta * Math.exp((zCrit * seBeta) / beta)
        }
      : { lower: beta, upper: beta };
  const etaCI: WeibullParameterCI =
    seEta > 0 && eta > 0
      ? {
          lower: eta * Math.exp((-zCrit * seEta) / eta),
          upper: eta * Math.exp((zCrit * seEta) / eta)
        }
      : { lower: eta, upper: eta };

  const b10 = eta * Math.pow(-Math.log(0.9), 1 / beta);
  const b50 = eta * Math.pow(Math.LN2, 1 / beta);
  const mttf = eta * lanczosGamma(1 + 1 / beta);
  const regime = classifyRegime(beta);
  const logLikelihood = computeWeibullLogLikelihood(logTimes, events, beta, eta);

  const minTime = valid[0].time;
  const maxTime = valid[nTotal - 1].time;
  const minLnTime = Math.log(minTime);
  const maxLnTime = Math.log(maxTime);
  const lnSpan = maxLnTime - minLnTime;
  const plotMinLn = lnSpan > 1e-12 ? minLnTime : minLnTime - 0.5;
  const plotMaxLn = lnSpan > 1e-12 ? maxLnTime : maxLnTime + 0.5;

  const fittedLine: WeibullFittedPoint[] = [];
  const lineSteps = 20;
  for (let i = 0; i < lineSteps; i += 1) {
    const frac = i / (lineSteps - 1);
    const lt = plotMinLn + frac * (plotMaxLn - plotMinLn);
    const t = Math.exp(lt);
    const w = beta * (lt - lnEta);
    const failureProb = 1 - Math.exp(-Math.exp(clamp(w, -700, 700)));
    fittedLine.push({
      time: t,
      failureProb,
      lnTime: lt,
      lnNegLnSurvival: w
    });
  }

  const curveStart = Math.max(minTime * 0.5, Number.MIN_VALUE);
  const curveEnd = maxTime > minTime ? maxTime : minTime * 2;
  const curvePoints: WeibullCurvePoint[] = [];
  for (let i = 0; i < curveCount; i += 1) {
    const frac = i / (curveCount - 1);
    const t = curveStart + frac * (curveEnd - curveStart);
    const lt = Math.log(t);
    const ratio = t / eta;
    const lnRatio = lt - lnEta;
    const w = beta * lnRatio;
    const expW = Math.exp(clamp(w, -700, 700));
    const survival = Math.exp(-expW);
    const failureProb = 1 - survival;
    const hazard = (beta / eta) * Math.pow(ratio, beta - 1);
    const density = hazard * survival;

    // Delta-method CI on w = ln(-ln(S(t))) = beta * (ln(t) - ln(eta)).
    const dwDBeta = lnRatio;
    const dwDEta = -beta / eta;
    const varW = Math.max(
      0,
      dwDBeta * dwDBeta * varBeta +
        2 * dwDBeta * dwDEta * covBetaEta +
        dwDEta * dwDEta * varEta
    );
    const halfWidth = zCrit * Math.sqrt(varW);
    const survivalLower = Math.exp(-Math.exp(clamp(w + halfWidth, -700, 700)));
    const survivalUpper = Math.exp(-Math.exp(clamp(w - halfWidth, -700, 700)));

    curvePoints.push({
      time: t,
      survival,
      failureProb,
      hazard,
      density,
      survivalLower,
      survivalUpper,
      lnTime: lt,
      lnNegLnSurvival: w
    });
  }

  return {
    beta,
    eta,
    betaCI,
    etaCI,
    b10,
    b50,
    mttf,
    regime,
    nTotal,
    nFailures,
    nCensored,
    confidence,
    logLikelihood,
    rSquared,
    converged,
    iterations,
    plotPoints,
    fittedLine,
    curvePoints
  };
}
