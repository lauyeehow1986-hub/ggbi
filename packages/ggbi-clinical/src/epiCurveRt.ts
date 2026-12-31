/**
 * Epidemic Curve + Cori et al. (2013) Instantaneous Reproduction Number (Rt) engine.
 * Uses Bayesian Gamma-Poisson conjugate updating with a discrete shifted-Gamma
 * serial interval (default mean 4.8d, SD 2.3d) and Wilson-Hilferty 95% CrI.
 */

export interface EpiInputRow {
  dayLabel: string;
  cases: number;
  group?: string;
}

export interface EpiRtPoint {
  index: number;
  dayLabel: string;
  cases: number;
  rtMean: number | null;
  rtLower: number | null;
  rtUpper: number | null;
}

export interface EpiCurveRtResult {
  points: EpiRtPoint[];
  totalCases: number;
  peakCases: number;
  peakDay: string;
  latestRt: number | null;
  latestRtLower: number | null;
  latestRtUpper: number | null;
  windowDays: number;
}

function buildSerialIntervalWeights(maxLag: number, mean = 4.8, sd = 2.3): number[] {
  // Gamma shape/rate matching shifted serial interval on lags 1..maxLag
  const shape = (mean * mean) / (sd * sd);
  const scale = (sd * sd) / mean;
  const raw: number[] = [];
  let sum = 0;
  for (let s = 1; s <= maxLag; s++) {
    // Unnormalized Gamma PDF: x^(k-1) * exp(-x/theta)
    const w = Math.pow(s, shape - 1) * Math.exp(-s / scale);
    raw.push(w);
    sum += w;
  }
  return sum > 0 ? raw.map((w) => w / sum) : raw.map(() => 1 / maxLag);
}

/**
 * Wilson-Hilferty approximation for Gamma(shape=a, rate=b) quantiles.
 */
function gammaQuantile(a: number, b: number, z: number): number {
  if (a <= 0 || b <= 0) return 0;
  const term = 1 - 1 / (9 * a) + z / (3 * Math.sqrt(a));
  if (term <= 0) return 0;
  return (a / b) * term * term * term;
}

export function computeEpiCurveRt(
  rows: readonly EpiInputRow[],
  windowDays = 7,
  serialMean = 4.8,
  serialSd = 2.3
): EpiCurveRtResult | null {
  const agg = new Map<string, number>();
  for (const r of rows) {
    const lbl = r.dayLabel.trim();
    if (!lbl || !Number.isFinite(r.cases) || r.cases < 0) continue;
    agg.set(lbl, (agg.get(lbl) ?? 0) + r.cases);
  }
  if (agg.size === 0) {
    return null;
  }

  const ordered = Array.from(agg.entries()).sort((a, b) =>
    a[0].localeCompare(b[0], undefined, { numeric: true })
  );
  const win = Math.max(3, Math.min(21, Math.round(windowDays)));
  const maxLag = Math.min(18, Math.max(5, ordered.length));
  const weights = buildSerialIntervalWeights(maxLag, serialMean, serialSd);

  // Weakly informative Gamma prior: mean = 5, SD = 5 -> shape = 1, rate = 0.2
  const priorA = 1.0;
  const priorB = 0.2;

  // Compute instantaneous infectiousness Lambda_t = sum_{s=1..t} I_{t-s} * w_s
  const lambdas: number[] = new Array(ordered.length).fill(0);
  for (let t = 0; t < ordered.length; t++) {
    let lam = 0;
    for (let s = 1; s <= Math.min(t, weights.length); s++) {
      lam += ordered[t - s][1] * weights[s - 1];
    }
    lambdas[t] = lam;
  }

  let totalCases = 0;
  let peakCases = -1;
  let peakDay = ordered[0][0];

  const points: EpiRtPoint[] = ordered.map(([dayLabel, cases], t) => {
    totalCases += cases;
    if (cases > peakCases) {
      peakCases = cases;
      peakDay = dayLabel;
    }
    if (t < win - 1) {
      return { index: t, dayLabel, cases, rtMean: null, rtLower: null, rtUpper: null };
    }
    let sumCases = 0;
    let sumLam = 0;
    for (let k = t - win + 1; k <= t; k++) {
      sumCases += ordered[k][1];
      sumLam += lambdas[k];
    }
    if (sumLam < 0.1) {
      return { index: t, dayLabel, cases, rtMean: null, rtLower: null, rtUpper: null };
    }
    const postA = priorA + sumCases;
    const postB = priorB + sumLam;
    return {
      index: t,
      dayLabel,
      cases,
      rtMean: postA / postB,
      rtLower: Math.max(0, gammaQuantile(postA, postB, -1.959964)),
      rtUpper: gammaQuantile(postA, postB, 1.959964)
    };
  });

  const lastValid = [...points].reverse().find((p) => p.rtMean !== null) ?? null;

  return {
    points,
    totalCases,
    peakCases,
    peakDay,
    latestRt: lastValid?.rtMean ?? null,
    latestRtLower: lastValid?.rtLower ?? null,
    latestRtUpper: lastValid?.rtUpper ?? null,
    windowDays: win
  };
}
