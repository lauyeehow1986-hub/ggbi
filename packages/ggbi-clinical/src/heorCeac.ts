/**
 * @ggbi/clinical — Health Economics & Outcomes Research (HEOR) Cost-Effectiveness
 * Plane & CEAC Engine (v6.0.0).
 * Zero-dependency, CSP-safe, pure TypeScript (ES2022).
 */

export type HeorQuadrant = "NE" | "NW" | "SE" | "SW";

export interface HeorCeacInputRow {
  deltaCost: number;
  deltaQaly: number;
  label?: string | null;
  group?: string | null;
}

export interface HeorCeacOptions {
  wtp?: number;
  wtpSteps?: number;
  maxWtp?: number;
}

export interface HeorCeacPoint {
  deltaCost: number;
  deltaQaly: number;
  label: string | null;
  group: string;
  quadrant: HeorQuadrant;
  nmb: number;
  costEffective: boolean;
}

export interface HeorCovariance2D {
  varQaly: number;
  varCost: number;
  cov: number;
}

export interface HeorConfidenceEllipse {
  centerX: number;
  centerY: number;
  semiMajor: number;
  semiMinor: number;
  angleRad: number;
  angleDeg: number;
  eigenvalues: [number, number];
  chi2Scale: number;
  covariance: HeorCovariance2D;
}

export interface HeorCeacCurvePoint {
  wtp: number;
  probCostEffective: number;
}

export interface HeorCeacResult {
  n: number;
  wtp: number;
  meanDeltaCost: number;
  meanDeltaQaly: number;
  icer: number | null;
  nmb: number;
  quadrant: HeorQuadrant;
  quadrantCounts: Record<HeorQuadrant, number>;
  quadrantPct: Record<HeorQuadrant, number>;
  ellipse: HeorConfidenceEllipse | null;
  ceac: HeorCeacCurvePoint[];
  points: HeorCeacPoint[];
}

/**
 * 95% quantile of chi-square distribution with df = 2: -2 * ln(0.05).
 */
export const HEOR_CHI2_2DF_95 = -2 * Math.log(0.05);

const EPS_QALY = 1e-12;
const DEFAULT_WTP = 50000;
const DEFAULT_WTP_STEPS = 50;
const DEFAULT_MAX_WTP = 150000;

/**
 * Computes Net Monetary Benefit: NMB(wtp) = deltaQaly * wtp - deltaCost.
 */
export function computeNmb(deltaCost: number, deltaQaly: number, wtp: number): number {
  return deltaQaly * wtp - deltaCost;
}

/**
 * Classifies a point on the cost-effectiveness plane (x = deltaQaly, y = deltaCost).
 */
export function classifyHeorQuadrant(deltaCost: number, deltaQaly: number): HeorQuadrant {
  if (deltaQaly >= 0 && deltaCost >= 0) return "NE";
  if (deltaQaly < 0 && deltaCost >= 0) return "NW";
  if (deltaQaly >= 0 && deltaCost < 0) return "SE";
  return "SW";
}

function normalizeGroup(group: string | null | undefined): string {
  if (typeof group !== "string") return "All";
  const trimmed = group.trim();
  return trimmed.length > 0 ? trimmed : "All";
}

function computeConfidenceEllipse2D(
  meanX: number,
  meanY: number,
  xs: number[],
  ys: number[]
): HeorConfidenceEllipse | null {
  const n = xs.length;
  if (n < 2) return null;

  let sumXX = 0;
  let sumYY = 0;
  let sumXY = 0;
  for (let i = 0; i < n; i++) {
    const dx = xs[i] - meanX;
    const dy = ys[i] - meanY;
    sumXX += dx * dx;
    sumYY += dy * dy;
    sumXY += dx * dy;
  }

  const denom = n - 1;
  const varQaly = sumXX / denom;
  const varCost = sumYY / denom;
  const cov = sumXY / denom;

  const trace = varQaly + varCost;
  const diff = varQaly - varCost;
  const disc = Math.sqrt(diff * diff + 4 * cov * cov);
  const lambda1 = Math.max(0, 0.5 * (trace + disc));
  const lambda2 = Math.max(0, 0.5 * (trace - disc));

  const angleRad =
    Math.abs(cov) < 1e-18 && Math.abs(diff) < 1e-18
      ? 0
      : 0.5 * Math.atan2(2 * cov, diff);

  return {
    centerX: meanX,
    centerY: meanY,
    semiMajor: Math.sqrt(lambda1 * HEOR_CHI2_2DF_95),
    semiMinor: Math.sqrt(lambda2 * HEOR_CHI2_2DF_95),
    angleRad,
    angleDeg: (angleRad * 180) / Math.PI,
    eigenvalues: [lambda1, lambda2],
    chi2Scale: HEOR_CHI2_2DF_95,
    covariance: { varQaly, varCost, cov }
  };
}

/**
 * Computes HEOR cost-effectiveness plane statistics (mean deltaCost/deltaQaly,
 * ICER, NMB, quadrant counts, 95% confidence ellipse via 2D covariance
 * eigen-decomposition) and the Cost-Effectiveness Acceptability Curve (CEAC).
 */
export function computeHeorCeac(
  rows: HeorCeacInputRow[],
  opts?: HeorCeacOptions
): HeorCeacResult {
  const wtp =
    opts?.wtp !== undefined && Number.isFinite(opts.wtp)
      ? opts.wtp
      : DEFAULT_WTP;
  const wtpSteps =
    opts?.wtpSteps !== undefined && Number.isFinite(opts.wtpSteps) && opts.wtpSteps >= 1
      ? Math.floor(opts.wtpSteps)
      : DEFAULT_WTP_STEPS;
  const maxWtp =
    opts?.maxWtp !== undefined && Number.isFinite(opts.maxWtp) && opts.maxWtp >= 0
      ? opts.maxWtp
      : Math.max(DEFAULT_MAX_WTP, Math.max(0, wtp) * 2);

  const quadrantCounts: Record<HeorQuadrant, number> = { NE: 0, NW: 0, SE: 0, SW: 0 };
  const quadrantPct: Record<HeorQuadrant, number> = { NE: 0, NW: 0, SE: 0, SW: 0 };

  if (!Array.isArray(rows) || rows.length === 0) {
    const emptyCeac: HeorCeacCurvePoint[] = [];
    for (let i = 0; i <= wtpSteps; i++) {
      emptyCeac.push({
        wtp: (maxWtp * i) / wtpSteps,
        probCostEffective: 0
      });
    }
    return {
      n: 0,
      wtp,
      meanDeltaCost: 0,
      meanDeltaQaly: 0,
      icer: null,
      nmb: 0,
      quadrant: "NE",
      quadrantCounts,
      quadrantPct,
      ellipse: null,
      ceac: emptyCeac,
      points: []
    };
  }

  const validPoints: HeorCeacPoint[] = [];
  const xs: number[] = [];
  const ys: number[] = [];
  let sumCost = 0;
  let sumQaly = 0;

  for (const row of rows) {
    if (!Number.isFinite(row.deltaCost) || !Number.isFinite(row.deltaQaly)) continue;
    const quadrant = classifyHeorQuadrant(row.deltaCost, row.deltaQaly);
    const pointNmb = computeNmb(row.deltaCost, row.deltaQaly, wtp);
    quadrantCounts[quadrant] += 1;
    sumCost += row.deltaCost;
    sumQaly += row.deltaQaly;
    xs.push(row.deltaQaly);
    ys.push(row.deltaCost);

    const label =
      typeof row.label === "string" && row.label.trim().length > 0
        ? row.label.trim()
        : null;

    validPoints.push({
      deltaCost: row.deltaCost,
      deltaQaly: row.deltaQaly,
      label,
      group: normalizeGroup(row.group),
      quadrant,
      nmb: pointNmb,
      costEffective: pointNmb >= 0
    });
  }

  const n = validPoints.length;
  if (n === 0) {
    const emptyCeac: HeorCeacCurvePoint[] = [];
    for (let i = 0; i <= wtpSteps; i++) {
      emptyCeac.push({
        wtp: (maxWtp * i) / wtpSteps,
        probCostEffective: 0
      });
    }
    return {
      n: 0,
      wtp,
      meanDeltaCost: 0,
      meanDeltaQaly: 0,
      icer: null,
      nmb: 0,
      quadrant: "NE",
      quadrantCounts,
      quadrantPct,
      ellipse: null,
      ceac: emptyCeac,
      points: []
    };
  }

  const meanDeltaCost = sumCost / n;
  const meanDeltaQaly = sumQaly / n;
  const icer = Math.abs(meanDeltaQaly) < EPS_QALY ? null : meanDeltaCost / meanDeltaQaly;
  const nmb = computeNmb(meanDeltaCost, meanDeltaQaly, wtp);
  const quadrant = classifyHeorQuadrant(meanDeltaCost, meanDeltaQaly);

  quadrantPct.NE = (quadrantCounts.NE / n) * 100;
  quadrantPct.NW = (quadrantCounts.NW / n) * 100;
  quadrantPct.SE = (quadrantCounts.SE / n) * 100;
  quadrantPct.SW = (quadrantCounts.SW / n) * 100;

  const ellipse = computeConfidenceEllipse2D(meanDeltaQaly, meanDeltaCost, xs, ys);

  const ceac: HeorCeacCurvePoint[] = [];
  for (let i = 0; i <= wtpSteps; i++) {
    const w = (maxWtp * i) / wtpSteps;
    let ceCount = 0;
    for (let j = 0; j < n; j++) {
      if (xs[j] * w - ys[j] >= 0) {
        ceCount += 1;
      }
    }
    ceac.push({
      wtp: w,
      probCostEffective: ceCount / n
    });
  }

  return {
    n,
    wtp,
    meanDeltaCost,
    meanDeltaQaly,
    icer,
    nmb,
    quadrant,
    quadrantCounts,
    quadrantPct,
    ellipse,
    ceac,
    points: validPoints
  };
}
