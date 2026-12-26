import { Z_95, Z_998 } from "./distributions.js";

export type FunnelMode = "binomial" | "poisson_smr" | "continuous";
export type FunnelStatus = "in-control" | "warning-95" | "alarm-99.8";

export interface FunnelPointInput {
  id: string;
  numerator: number;
  denominator: number;
  group?: string;
}

export interface FunnelOptions {
  mode?: FunnelMode;
  adjustOverdispersion?: boolean;
  targetOverride?: number;
  curveSamples?: number;
  continuousSd?: number;
}

export interface FunnelPointResult {
  id: string;
  denominator: number;
  rate: number;
  se: number;
  lower95: number;
  upper95: number;
  lower998: number;
  upper998: number;
  zScore: number;
  status: FunnelStatus;
  group?: string;
}

export interface FunnelLimitCurvePoint {
  denominator: number;
  lower95: number;
  upper95: number;
  lower998: number;
  upper998: number;
}

export interface FunnelResult {
  mode: FunnelMode;
  target: number;
  overdispersionPhi: number;
  adjusted: boolean;
  sigma: number;
  points: FunnelPointResult[];
  limitsCurve: FunnelLimitCurvePoint[];
}

function clampByMode(value: number, mode: FunnelMode): number {
  if (mode === "binomial") return Math.min(1, Math.max(0, value));
  if (mode === "poisson_smr") return Math.max(0, value);
  return value;
}

/**
 * Compute Spiegelhalter (2005) institutional funnel plot limits, Winsorized
 * multiplicative overdispersion factor (phi), smooth control-limit curves,
 * and per-institution control status.
 */
export function computeSpiegelhalterFunnel(
  points: FunnelPointInput[],
  options: FunnelOptions = {}
): FunnelResult {
  const mode: FunnelMode = options.mode ?? "binomial";
  const adjustOverdispersion = Boolean(options.adjustOverdispersion);
  const curveSamples = Math.max(2, Math.floor(options.curveSamples ?? 80));

  const valid = points.filter(
    (p) =>
      Number.isFinite(p.numerator) &&
      Number.isFinite(p.denominator) &&
      p.denominator > 0
  );

  if (valid.length === 0) {
    return {
      mode,
      target:
        options.targetOverride !== undefined && Number.isFinite(options.targetOverride)
          ? options.targetOverride
          : mode === "poisson_smr"
            ? 1
            : 0,
      overdispersionPhi: 1,
      adjusted: adjustOverdispersion,
      sigma: 0,
      points: [],
      limitsCurve: []
    };
  }

  const sumNum = valid.reduce((s, p) => s + p.numerator, 0);
  const sumDen = valid.reduce((s, p) => s + p.denominator, 0);

  let target: number;
  if (options.targetOverride !== undefined && Number.isFinite(options.targetOverride)) {
    target = options.targetOverride;
  } else if (mode === "binomial") {
    target = sumNum / Math.max(sumDen, 1e-12);
  } else if (mode === "poisson_smr") {
    target = 1.0;
  } else {
    // Continuous mode: weighted mean of institution means (numerator) by sample size (denominator).
    target = valid.reduce((s, p) => s + p.numerator * p.denominator, 0) / Math.max(sumDen, 1e-12);
  }

  // For continuous mode, estimate unit-level SD sigma unless explicitly supplied.
  let sigma = 0;
  if (mode === "continuous") {
    if (options.continuousSd !== undefined && Number.isFinite(options.continuousSd) && options.continuousSd >= 0) {
      sigma = options.continuousSd;
    } else {
      const denomDf = Math.max(valid.length - 1, 1);
      const weightedSq = valid.reduce(
        (s, p) => s + p.denominator * (p.numerator - target) * (p.numerator - target),
        0
      );
      sigma = Math.sqrt(weightedSq / denomDf);
    }
  }

  const rateOf = (p: FunnelPointInput): number =>
    mode === "continuous" ? p.numerator : p.numerator / Math.max(p.denominator, 1e-12);

  const baseSe = (denominator: number): number => {
    const d = Math.max(denominator, 1e-12);
    if (mode === "binomial") {
      const pVar = Math.max(0, target * (1 - target));
      return Math.sqrt(pVar / d);
    }
    if (mode === "poisson_smr") {
      return 1 / Math.sqrt(d);
    }
    return sigma / Math.sqrt(d);
  };

  const zRaw = valid.map((p) => {
    const rate = rateOf(p);
    const se = baseSe(p.denominator);
    return (rate - target) / Math.max(se, 1e-12);
  });

  // Winsorize 10% tails (5% each side) for Spiegelhalter overdispersion phi.
  const sortedZ = [...zRaw].sort((a, b) => a - b);
  const loIdx = Math.floor(sortedZ.length * 0.05);
  const hiIdx = Math.max(loIdx, Math.ceil(sortedZ.length * 0.95) - 1);
  const loVal = sortedZ[loIdx] ?? -3;
  const hiVal = sortedZ[hiIdx] ?? 3;
  const winsorSq = zRaw.reduce((acc, z) => {
    const w = Math.min(Math.max(z, loVal), hiVal);
    return acc + w * w;
  }, 0);
  const phi = Math.max(1.0, winsorSq / Math.max(valid.length, 1));
  const inflation = adjustOverdispersion ? Math.sqrt(phi) : 1.0;

  const evaluated: FunnelPointResult[] = valid.map((p, idx) => {
    const rate = rateOf(p);
    const se = baseSe(p.denominator) * inflation;
    const lower95 = clampByMode(target - Z_95 * se, mode);
    const upper95 = clampByMode(target + Z_95 * se, mode);
    const lower998 = clampByMode(target - Z_998 * se, mode);
    const upper998 = clampByMode(target + Z_998 * se, mode);

    let status: FunnelStatus = "in-control";
    if (rate < lower998 || rate > upper998) {
      status = "alarm-99.8";
    } else if (rate < lower95 || rate > upper95) {
      status = "warning-95";
    }

    const res: FunnelPointResult = {
      id: p.id,
      denominator: p.denominator,
      rate,
      se,
      lower95,
      upper95,
      lower998,
      upper998,
      zScore: zRaw[idx] / inflation,
      status
    };
    if (p.group !== undefined) {
      res.group = p.group;
    }
    return res;
  });

  // Smooth control limits curve across the observed precision range.
  const minDen = valid.reduce((m, p) => Math.min(m, p.denominator), Number.POSITIVE_INFINITY);
  const maxDen = valid.reduce((m, p) => Math.max(m, p.denominator), Number.NEGATIVE_INFINITY);
  const limitsCurve: FunnelLimitCurvePoint[] = [];

  if (minDen === maxDen) {
    const se = baseSe(minDen) * inflation;
    limitsCurve.push({
      denominator: minDen,
      lower95: clampByMode(target - Z_95 * se, mode),
      upper95: clampByMode(target + Z_95 * se, mode),
      lower998: clampByMode(target - Z_998 * se, mode),
      upper998: clampByMode(target + Z_998 * se, mode)
    });
  } else {
    const logMin = Math.log(minDen);
    const logMax = Math.log(maxDen);
    for (let i = 0; i < curveSamples; i++) {
      const frac = i / (curveSamples - 1);
      const d = Math.exp(logMin + frac * (logMax - logMin));
      const se = baseSe(d) * inflation;
      limitsCurve.push({
        denominator: d,
        lower95: clampByMode(target - Z_95 * se, mode),
        upper95: clampByMode(target + Z_95 * se, mode),
        lower998: clampByMode(target - Z_998 * se, mode),
        upper998: clampByMode(target + Z_998 * se, mode)
      });
    }
  }

  return {
    mode,
    target,
    overdispersionPhi: phi,
    adjusted: adjustOverdispersion,
    sigma,
    points: evaluated,
    limitsCurve
  };
}
