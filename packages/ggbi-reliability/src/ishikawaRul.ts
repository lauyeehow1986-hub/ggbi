/**
 * Ishikawa (6M Fishbone), OEE Breakdown, and RUL Degradation Trajectory Engines.
 * Pure TypeScript, zero dependencies, deterministic, CSP-safe.
 */

// ---------------------------------------------------------------------------
// Shared utilities
// ---------------------------------------------------------------------------

function compareStrings(a: string, b: string): number {
  if (a < b) return -1;
  if (a > b) return 1;
  return 0;
}

function clamp(value: number, min: number, max: number): number {
  if (value < min) return min;
  if (value > max) return max;
  return value;
}

/**
 * Peter John Acklam rational approximation for the standard normal quantile (inverse CDF).
 * Accurate to ~1e-9 on (0, 1). Zero dependencies, CSP-safe.
 */
function normalInvCdf(p: number): number {
  if (p <= 0 || p >= 1 || !Number.isFinite(p)) return 1.959963984540054;
  if (Math.abs(p - 0.975) < 1e-12) return 1.959963984540054;

  const a1 = -3.969683028665376e1;
  const a2 = 2.209460984245205e2;
  const a3 = -2.759285104469687e2;
  const a4 = 1.38357751867269e2;
  const a5 = -3.066479806614716e1;
  const a6 = 2.506628277459239e0;

  const b1 = -5.447609879822406e1;
  const b2 = 1.615858368580409e2;
  const b3 = -1.556989798598866e2;
  const b4 = 6.680131188771972e1;
  const b5 = -1.328068155288572e1;

  const c1 = -7.784894002430293e-3;
  const c2 = -3.223964580411365e-1;
  const c3 = -2.400758277161838e0;
  const c4 = -2.549732539343734e0;
  const c5 = 4.374664141464968e0;
  const c6 = 2.938163982698783e0;

  const d1 = 7.784695709041462e-3;
  const d2 = 3.224671290700398e-1;
  const d3 = 2.445134137142996e0;
  const d4 = 3.754408661907416e0;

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

// ---------------------------------------------------------------------------
// 1. Ishikawa (6M Fishbone) Diagram
// ---------------------------------------------------------------------------

export const ISHIKAWA_CANONICAL_6M: readonly string[] = [
  "Man",
  "Machine",
  "Method",
  "Material",
  "Measurement",
  "Mother Nature"
];

const ISHIKAWA_ALIAS_MAP: ReadonlyMap<string, string> = new Map<string, string>([
  ["man", "Man"],
  ["people", "Man"],
  ["operator", "Man"],
  ["operators", "Man"],
  ["personnel", "Man"],
  ["human", "Man"],
  ["staff", "Man"],
  ["workforce", "Man"],
  ["machine", "Machine"],
  ["machines", "Machine"],
  ["equipment", "Machine"],
  ["tool", "Machine"],
  ["tools", "Machine"],
  ["hardware", "Machine"],
  ["system", "Machine"],
  ["systems", "Machine"],
  ["method", "Method"],
  ["methods", "Method"],
  ["process", "Method"],
  ["procedure", "Method"],
  ["procedures", "Method"],
  ["workflow", "Method"],
  ["material", "Material"],
  ["materials", "Material"],
  ["supply", "Material"],
  ["supplies", "Material"],
  ["input", "Material"],
  ["inputs", "Material"],
  ["component", "Material"],
  ["components", "Material"],
  ["measurement", "Measurement"],
  ["measurements", "Measurement"],
  ["measure", "Measurement"],
  ["metric", "Measurement"],
  ["metrics", "Measurement"],
  ["inspection", "Measurement"],
  ["metrology", "Measurement"],
  ["data", "Measurement"],
  ["mother nature", "Mother Nature"],
  ["mothernature", "Mother Nature"],
  ["environment", "Mother Nature"],
  ["environmental", "Mother Nature"],
  ["milieu", "Mother Nature"],
  ["climate", "Mother Nature"],
  ["ambient", "Mother Nature"],
  ["facility", "Mother Nature"]
]);

export interface IshikawaCauseInput {
  category: string;
  cause: string;
  weight?: number | null;
}

export interface IshikawaCauseResult {
  cause: string;
  weight: number;
  share: number;
  ribShare: number;
  rank: number;
}

export interface IshikawaRibResult {
  category: string;
  isCanonical6M: boolean;
  side: "top" | "bottom";
  ribIndex: number;
  pairIndex: number;
  spineX: number;
  totalWeight: number;
  share: number;
  causeCount: number;
  causes: IshikawaCauseResult[];
}

export interface IshikawaDiagramResult {
  ribs: IshikawaRibResult[];
  topCount: number;
  bottomCount: number;
  isBalanced: boolean;
  totalWeight: number;
  totalCauses: number;
}

function normalizeIshikawaCategory(raw: string): { category: string; isCanonical6M: boolean } {
  const trimmed = raw.trim();
  const key = trimmed.toLowerCase().replace(/[_-]+/g, " ").replace(/\s+/g, " ");
  const canonical = ISHIKAWA_ALIAS_MAP.get(key);
  if (canonical) {
    return { category: canonical, isCanonical6M: true };
  }
  return { category: trimmed, isCanonical6M: false };
}

/**
 * Groups causes into canonical 6M fishbone ribs (or supplied custom categories),
 * alternates top/bottom ribs deterministically so |topCount - bottomCount| <= 1,
 * and sorts causes within each rib by weight descending.
 */
export function computeIshikawaDiagram(
  rows: readonly IshikawaCauseInput[]
): IshikawaDiagramResult {
  const categoryMap = new Map<
    string,
    {
      category: string;
      isCanonical6M: boolean;
      causeWeights: Map<string, number>;
      totalWeight: number;
    }
  >();

  let overallWeight = 0;

  for (let i = 0; i < rows.length; i += 1) {
    const row = rows[i];
    if (!row || typeof row.category !== "string" || typeof row.cause !== "string") continue;
    const rawCat = row.category.trim();
    const cause = row.cause.trim();
    if (rawCat.length === 0 || cause.length === 0) continue;

    const { category, isCanonical6M } = normalizeIshikawaCategory(rawCat);
    const weight =
      row.weight === null || row.weight === undefined || !Number.isFinite(row.weight)
        ? 1
        : Math.max(0, row.weight);

    let bucket = categoryMap.get(category);
    if (!bucket) {
      bucket = {
        category,
        isCanonical6M,
        causeWeights: new Map<string, number>(),
        totalWeight: 0
      };
      categoryMap.set(category, bucket);
    }

    bucket.causeWeights.set(cause, (bucket.causeWeights.get(cause) ?? 0) + weight);
    bucket.totalWeight += weight;
    overallWeight += weight;
  }

  if (categoryMap.size === 0) {
    return {
      ribs: [],
      topCount: 0,
      bottomCount: 0,
      isBalanced: true,
      totalWeight: 0,
      totalCauses: 0
    };
  }

  const canonicalIndex = new Map<string, number>();
  for (let i = 0; i < ISHIKAWA_CANONICAL_6M.length; i += 1) {
    canonicalIndex.set(ISHIKAWA_CANONICAL_6M[i], i);
  }

  const orderedBuckets = Array.from(categoryMap.values()).sort((a, b) => {
    if (a.isCanonical6M !== b.isCanonical6M) {
      return a.isCanonical6M ? -1 : 1;
    }
    if (a.isCanonical6M && b.isCanonical6M) {
      return (canonicalIndex.get(a.category) ?? 99) - (canonicalIndex.get(b.category) ?? 99);
    }
    if (b.totalWeight !== a.totalWeight) return b.totalWeight - a.totalWeight;
    return compareStrings(a.category, b.category);
  });

  const totalPairs = Math.ceil(orderedBuckets.length / 2);
  let topCount = 0;
  let bottomCount = 0;
  let totalCauses = 0;

  const ribs: IshikawaRibResult[] = orderedBuckets.map((bucket, ribIndex) => {
    const side: "top" | "bottom" = ribIndex % 2 === 0 ? "top" : "bottom";
    if (side === "top") topCount += 1;
    else bottomCount += 1;

    const pairIndex = Math.floor(ribIndex / 2);
    const spineX = (pairIndex + 0.5) / totalPairs;

    const causes: IshikawaCauseResult[] = Array.from(bucket.causeWeights.entries())
      .map(([cause, weight]) => ({
        cause,
        weight,
        share: overallWeight > 0 ? weight / overallWeight : 0,
        ribShare: bucket.totalWeight > 0 ? weight / bucket.totalWeight : 0,
        rank: 0
      }))
      .sort((a, b) => {
        if (b.weight !== a.weight) return b.weight - a.weight;
        return compareStrings(a.cause, b.cause);
      })
      .map((c, idx) => ({ ...c, rank: idx + 1 }));

    totalCauses += causes.length;

    return {
      category: bucket.category,
      isCanonical6M: bucket.isCanonical6M,
      side,
      ribIndex,
      pairIndex,
      spineX,
      totalWeight: bucket.totalWeight,
      share: overallWeight > 0 ? bucket.totalWeight / overallWeight : 0,
      causeCount: causes.length,
      causes
    };
  });

  return {
    ribs,
    topCount,
    bottomCount,
    isBalanced: Math.abs(topCount - bottomCount) <= 1,
    totalWeight: overallWeight,
    totalCauses
  };
}

// ---------------------------------------------------------------------------
// 2. OEE (Overall Equipment Effectiveness) Breakdown
// ---------------------------------------------------------------------------

export type OeeClassification = "world_class" | "good" | "needs_improvement";

export interface OeeRowInput {
  label: string;
  availability?: number | null;
  performance?: number | null;
  quality?: number | null;
  oee?: number | null;
}

export interface OeeItemResult {
  label: string;
  availability: number;
  performance: number;
  quality: number;
  oee: number;
  computedOee: number;
  availabilityPct: number;
  performancePct: number;
  qualityPct: number;
  oeePct: number;
  availabilityLoss: number;
  performanceLoss: number;
  qualityLoss: number;
  residualLoss: number;
  totalLoss: number;
  availabilityLossPct: number;
  performanceLossPct: number;
  qualityLossPct: number;
  residualLossPct: number;
  classification: OeeClassification;
}

export interface OeeSummary {
  count: number;
  availability: number;
  performance: number;
  quality: number;
  oee: number;
  availabilityPct: number;
  performancePct: number;
  qualityPct: number;
  oeePct: number;
  availabilityLoss: number;
  performanceLoss: number;
  qualityLoss: number;
  residualLoss: number;
  totalLoss: number;
  availabilityLossPct: number;
  performanceLossPct: number;
  qualityLossPct: number;
  residualLossPct: number;
  classification: OeeClassification;
  worldClassCount: number;
  goodCount: number;
  needsImprovementCount: number;
}

export interface OeeBreakdownResult {
  items: OeeItemResult[];
  summary: OeeSummary;
}

const PCT_EPS = 1e-12;

function normalizeOeeRate(value: number | null | undefined): number | null {
  if (value === null || value === undefined || !Number.isFinite(value)) return null;
  const scaled = value > 1 ? value / 100 : value;
  return clamp(scaled, 0, 1);
}

function classifyOee(oee: number): OeeClassification {
  if (oee >= 0.85 - PCT_EPS) return "world_class";
  if (oee >= 0.65 - PCT_EPS) return "good";
  return "needs_improvement";
}

/**
 * Computes Overall Equipment Effectiveness (OEE) and sequential waterfall loss shares.
 * Values > 1 are interpreted as 0–100 percentages; values <= 1 as 0–1 proportions.
 * When `oee` is omitted, computes `oee = availability * performance * quality`.
 * For computed OEE, `oee + availabilityLoss + performanceLoss + qualityLoss === 1` (100%).
 */
export function computeOeeBreakdown(rows: readonly OeeRowInput[]): OeeBreakdownResult {
  const items: OeeItemResult[] = [];
  let sumA = 0;
  let sumP = 0;
  let sumQ = 0;
  let sumOee = 0;
  let sumALoss = 0;
  let sumPLoss = 0;
  let sumQLoss = 0;
  let sumResLoss = 0;
  let worldClassCount = 0;
  let goodCount = 0;
  let needsImprovementCount = 0;

  for (let i = 0; i < rows.length; i += 1) {
    const row = rows[i];
    if (!row || typeof row.label !== "string") continue;
    const label = row.label.trim();
    if (label.length === 0) continue;

    const a = normalizeOeeRate(row.availability) ?? 1;
    const p = normalizeOeeRate(row.performance) ?? 1;
    const q = normalizeOeeRate(row.quality) ?? 1;
    const suppliedOee = normalizeOeeRate(row.oee);
    const computedOee = a * p * q;
    const oee = suppliedOee !== null ? suppliedOee : computedOee;

    // Sequential TPM waterfall decomposition:
    // 1 - a*p*q = (1 - a) + a*(1 - p) + a*p*(1 - q)
    const availabilityLoss = 1 - a;
    const performanceLoss = a * (1 - p);
    const qualityLoss = a * p * (1 - q);
    const totalLoss = 1 - oee;
    const residualLoss = totalLoss - (availabilityLoss + performanceLoss + qualityLoss);

    const classification = classifyOee(oee);
    if (classification === "world_class") worldClassCount += 1;
    else if (classification === "good") goodCount += 1;
    else needsImprovementCount += 1;

    sumA += a;
    sumP += p;
    sumQ += q;
    sumOee += oee;
    sumALoss += availabilityLoss;
    sumPLoss += performanceLoss;
    sumQLoss += qualityLoss;
    sumResLoss += residualLoss;

    items.push({
      label,
      availability: a,
      performance: p,
      quality: q,
      oee,
      computedOee,
      availabilityPct: a * 100,
      performancePct: p * 100,
      qualityPct: q * 100,
      oeePct: oee * 100,
      availabilityLoss,
      performanceLoss,
      qualityLoss,
      residualLoss,
      totalLoss,
      availabilityLossPct: availabilityLoss * 100,
      performanceLossPct: performanceLoss * 100,
      qualityLossPct: qualityLoss * 100,
      residualLossPct: residualLoss * 100,
      classification
    });
  }

  const n = items.length;
  if (n === 0) {
    return {
      items: [],
      summary: {
        count: 0,
        availability: 0,
        performance: 0,
        quality: 0,
        oee: 0,
        availabilityPct: 0,
        performancePct: 0,
        qualityPct: 0,
        oeePct: 0,
        availabilityLoss: 0,
        performanceLoss: 0,
        qualityLoss: 0,
        residualLoss: 0,
        totalLoss: 0,
        availabilityLossPct: 0,
        performanceLossPct: 0,
        qualityLossPct: 0,
        residualLossPct: 0,
        classification: "needs_improvement",
        worldClassCount: 0,
        goodCount: 0,
        needsImprovementCount: 0
      }
    };
  }

  const avgA = sumA / n;
  const avgP = sumP / n;
  const avgQ = sumQ / n;
  const avgOee = sumOee / n;
  const avgALoss = sumALoss / n;
  const avgPLoss = sumPLoss / n;
  const avgQLoss = sumQLoss / n;
  const avgResLoss = sumResLoss / n;
  const avgTotalLoss = 1 - avgOee;

  return {
    items,
    summary: {
      count: n,
      availability: avgA,
      performance: avgP,
      quality: avgQ,
      oee: avgOee,
      availabilityPct: avgA * 100,
      performancePct: avgP * 100,
      qualityPct: avgQ * 100,
      oeePct: avgOee * 100,
      availabilityLoss: avgALoss,
      performanceLoss: avgPLoss,
      qualityLoss: avgQLoss,
      residualLoss: avgResLoss,
      totalLoss: avgTotalLoss,
      availabilityLossPct: avgALoss * 100,
      performanceLossPct: avgPLoss * 100,
      qualityLossPct: avgQLoss * 100,
      residualLossPct: avgResLoss * 100,
      classification: classifyOee(avgOee),
      worldClassCount,
      goodCount,
      needsImprovementCount
    }
  };
}

// ---------------------------------------------------------------------------
// 3. RUL (Remaining Useful Life) Linear Degradation Trajectory
// ---------------------------------------------------------------------------

export type RulStatus = "critical" | "warning" | "healthy";
export type RulTrend = "degrading" | "stable" | "improving";

export interface RulRowInput {
  time: number;
  health: number;
  asset?: string | null;
}

export interface RulOptions {
  failureThreshold?: number | null;
  confidenceLevel?: number | null;
}

export interface RulPointResult {
  time: number;
  health: number;
  fitted: number;
  lower: number;
  upper: number;
  residual: number;
}

export interface RulAssetResult {
  asset: string;
  pointCount: number;
  currentTime: number;
  currentHealth: number;
  failureThreshold: number;
  slope: number;
  intercept: number;
  rSquared: number;
  residualStd: number;
  bandHalfWidth: number;
  confidenceLevel: number;
  trend: RulTrend;
  estimatedFailureTime: number | null;
  failureTimeLower: number | null;
  failureTimeUpper: number | null;
  rul: number | null;
  status: RulStatus;
  points: RulPointResult[];
}

export interface RulTrajectoryResult {
  assets: RulAssetResult[];
  failureThreshold: number;
  confidenceLevel: number;
  criticalCount: number;
  warningCount: number;
  healthyCount: number;
}

const SLOPE_EPS = 1e-9;

/**
 * Fits an Ordinary Least Squares (OLS) linear degradation model per asset,
 * projects failure threshold crossing and remaining useful life (RUL),
 * computes a 95% (configurable) residual band, and classifies asset health status.
 */
export function computeRulTrajectory(
  rows: readonly RulRowInput[],
  opts?: RulOptions
): RulTrajectoryResult {
  const failureThreshold =
    opts?.failureThreshold !== null &&
    opts?.failureThreshold !== undefined &&
    Number.isFinite(opts.failureThreshold)
      ? opts.failureThreshold
      : 0;

  const rawConf = opts?.confidenceLevel;
  const confidenceLevel =
    rawConf !== null && rawConf !== undefined && Number.isFinite(rawConf) && rawConf > 0 && rawConf < 1
      ? rawConf
      : 0.95;

  const z = normalInvCdf(0.5 + confidenceLevel / 2);

  const grouped = new Map<string, Array<{ time: number; health: number; index: number }>>();
  for (let i = 0; i < rows.length; i += 1) {
    const row = rows[i];
    if (!row || !Number.isFinite(row.time) || !Number.isFinite(row.health)) continue;
    const asset =
      typeof row.asset === "string" && row.asset.trim().length > 0
        ? row.asset.trim()
        : "default";
    let list = grouped.get(asset);
    if (!list) {
      list = [];
      grouped.set(asset, list);
    }
    list.push({ time: row.time, health: row.health, index: i });
  }

  const assetNames = Array.from(grouped.keys()).sort(compareStrings);
  const assets: RulAssetResult[] = [];
  let criticalCount = 0;
  let warningCount = 0;
  let healthyCount = 0;

  for (let aIdx = 0; aIdx < assetNames.length; aIdx += 1) {
    const asset = assetNames[aIdx];
    const pts = grouped.get(asset)!;
    pts.sort((a, b) => (a.time !== b.time ? a.time - b.time : a.index - b.index));

    const n = pts.length;
    let sumT = 0;
    let sumH = 0;
    for (let i = 0; i < n; i += 1) {
      sumT += pts[i].time;
      sumH += pts[i].health;
    }
    const meanT = sumT / n;
    const meanH = sumH / n;

    let sXX = 0;
    let sXY = 0;
    let sYY = 0;
    for (let i = 0; i < n; i += 1) {
      const dt = pts[i].time - meanT;
      const dh = pts[i].health - meanH;
      sXX += dt * dt;
      sXY += dt * dh;
      sYY += dh * dh;
    }

    const slope = n >= 2 && sXX > 0 ? sXY / sXX : 0;
    const intercept = meanH - slope * meanT;

    let ssRes = 0;
    const residuals: number[] = [];
    for (let i = 0; i < n; i += 1) {
      const fitted = intercept + slope * pts[i].time;
      const res = pts[i].health - fitted;
      residuals.push(res);
      ssRes += res * res;
    }

    const residualStd = n > 2 ? Math.sqrt(ssRes / (n - 2)) : 0;
    const bandHalfWidth = z * residualStd;
    const rSquared =
      n >= 2 && sXX > 0
        ? sYY > 0
          ? clamp(1 - ssRes / sYY, 0, 1)
          : 1
        : 0;

    const points: RulPointResult[] = pts.map((pt, i) => {
      const fitted = intercept + slope * pt.time;
      return {
        time: pt.time,
        health: pt.health,
        fitted,
        lower: fitted - bandHalfWidth,
        upper: fitted + bandHalfWidth,
        residual: residuals[i]
      };
    });

    const firstTime = pts[0].time;
    const currentTime = pts[n - 1].time;
    const currentHealth = pts[n - 1].health;

    let trend: RulTrend = "stable";
    if (slope < -SLOPE_EPS) trend = "degrading";
    else if (slope > SLOPE_EPS) trend = "improving";

    let estimatedFailureTime: number | null = null;
    let failureTimeLower: number | null = null;
    let failureTimeUpper: number | null = null;
    let rul: number | null = null;

    if (trend === "degrading") {
      estimatedFailureTime = (failureThreshold - intercept) / slope;
      const lowerCross = (failureThreshold - (intercept - bandHalfWidth)) / slope;
      const upperCross = (failureThreshold - (intercept + bandHalfWidth)) / slope;
      failureTimeLower = Math.min(lowerCross, upperCross);
      failureTimeUpper = Math.max(lowerCross, upperCross);
      rul = Math.max(0, estimatedFailureTime - currentTime);
    }

    let status: RulStatus = "healthy";
    if (currentHealth <= failureThreshold) {
      status = "critical";
    } else if (rul !== null) {
      const elapsedSpan = Math.max(0, currentTime - firstTime);
      const totalLife = elapsedSpan + rul;
      const remainingFraction = totalLife > 0 ? rul / totalLife : 0;
      if (rul <= 0 || remainingFraction <= 0.15) {
        status = "critical";
      } else if (remainingFraction <= 0.4) {
        status = "warning";
      }
    }

    if (status === "critical") criticalCount += 1;
    else if (status === "warning") warningCount += 1;
    else healthyCount += 1;

    assets.push({
      asset,
      pointCount: n,
      currentTime,
      currentHealth,
      failureThreshold,
      slope,
      intercept,
      rSquared,
      residualStd,
      bandHalfWidth,
      confidenceLevel,
      trend,
      estimatedFailureTime,
      failureTimeLower,
      failureTimeUpper,
      rul,
      status,
      points
    });
  }

  return {
    assets,
    failureThreshold,
    confidenceLevel,
    criticalCount,
    warningCount,
    healthyCount
  };
}
