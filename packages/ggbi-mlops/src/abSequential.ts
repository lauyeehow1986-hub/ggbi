export interface AbSequentialRow {
  step: number | string;
  variant: string;
  conversions: number;
  visitors: number;
}

export interface AbSequentialOptions {
  /** Two-sided Type I error rate (default: 0.05). */
  alpha?: number;
  /** Explicit override for whether input counts are cumulative or incremental. */
  isCumulative?: boolean;
  /** Baseline / control variant name (defaults to first sorted variant). */
  variantA?: string;
  /** Treatment variant name (defaults to second sorted variant). */
  variantB?: string;
  /** Optional futility threshold on |z| at final step when boundary not crossed. */
  futilityZ?: number;
  /** Minimum cumulative visitors per variant before allowing boundary crossing (default: 1). */
  minVisitorsPerVariant?: number;
}

export type AbSequentialDecision =
  | "continue"
  | "winner_a"
  | "winner_b"
  | "futility";

export interface AbSequentialStep {
  step: string;
  stepIndex: number;
  infoFraction: number;
  visitorsA: number;
  conversionsA: number;
  rateA: number;
  visitorsB: number;
  conversionsB: number;
  rateB: number;
  rateDiff: number;
  relativeLiftPct: number | null;
  zStat: number;
  zBound: number;
  pValue: number;
  ciLower: number;
  ciUpper: number;
  crossed: "none" | "winner_a" | "winner_b";
}

export interface AbSequentialResult {
  variantA: string | null;
  variantB: string | null;
  alpha: number;
  zAlpha: number;
  isCumulativeInput: boolean;
  decision: AbSequentialDecision;
  stoppedAtStep: string | null;
  finalStep: AbSequentialStep | null;
  steps: AbSequentialStep[];
}

/**
 * Pure-TS error function approximation (Abramowitz & Stegun 7.1.26, max error < 1.5e-7).
 */
function erf(x: number): number {
  const sign = x < 0 ? -1 : 1;
  const absX = Math.abs(x);
  const t = 1 / (1 + 0.3275911 * absX);
  const a1 = 0.254829592;
  const a2 = -0.284496736;
  const a3 = 1.421413741;
  const a4 = -1.453152027;
  const a5 = 1.061405429;
  const poly = ((((a5 * t + a4) * t + a3) * t + a2) * t + a1) * t;
  return sign * (1 - poly * Math.exp(-absX * absX));
}

/** Standard normal cumulative distribution function Φ(z). */
export function normalCdf(z: number): number {
  if (!Number.isFinite(z)) return z > 0 ? 1 : 0;
  return 0.5 * (1 + erf(z / Math.SQRT2));
}

/**
 * Inverse standard normal CDF Φ⁻¹(p) via Peter J. Acklam's rational approximation
 * (relative error < 1.15e-9 across (0, 1)).
 */
export function normalInvCdf(p: number): number {
  if (p <= 0) return -Infinity;
  if (p >= 1) return Infinity;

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

function isNumericStep(value: string): boolean {
  if (value.trim() === "") return false;
  return Number.isFinite(Number(value));
}

function detectCumulative(
  seriesA: ReadonlyArray<{ visitors: number; conversions: number }>,
  seriesB: ReadonlyArray<{ visitors: number; conversions: number }>
): boolean {
  if (seriesA.length <= 1) return true;
  let sawIncrease = false;
  for (let i = 1; i < seriesA.length; i += 1) {
    if (
      seriesA[i].visitors < seriesA[i - 1].visitors ||
      seriesA[i].conversions < seriesA[i - 1].conversions ||
      seriesB[i].visitors < seriesB[i - 1].visitors ||
      seriesB[i].conversions < seriesB[i - 1].conversions
    ) {
      return false;
    }
    if (
      seriesA[i].visitors > seriesA[i - 1].visitors ||
      seriesB[i].visitors > seriesB[i - 1].visitors
    ) {
      sawIncrease = true;
    }
  }
  return sawIncrease;
}

/**
 * Run a sequential two-proportion A/B test with O'Brien-Fleming-like alpha-spending
 * boundaries (`zBound(t) = min(8, z_{alpha/2} / sqrt(t))`), pooled two-proportion z-stat,
 * two-sided normal p-value, relative lift %, and unpooled 95% (or `1 - alpha`) rate
 * difference confidence interval.
 */
export function computeAbSequentialTest(
  rows: AbSequentialRow[],
  opts?: AbSequentialOptions
): AbSequentialResult {
  const alpha = Math.max(1e-6, Math.min(0.5, opts?.alpha ?? 0.05));
  const zAlpha = normalInvCdf(1 - alpha / 2);
  const minVisitors = Math.max(1, Math.floor(opts?.minVisitorsPerVariant ?? 1));

  if (rows.length === 0) {
    return {
      variantA: null,
      variantB: null,
      alpha,
      zAlpha,
      isCumulativeInput: true,
      decision: "continue",
      stoppedAtStep: null,
      finalStep: null,
      steps: []
    };
  }

  const variants = Array.from(new Set(rows.map((r) => r.variant))).sort((a, b) =>
    a < b ? -1 : a > b ? 1 : 0
  );
  const variantA = opts?.variantA ?? variants[0] ?? null;
  const variantB =
    opts?.variantB ?? variants.find((v) => v !== variantA) ?? null;

  if (!variantA || !variantB || variantA === variantB) {
    return {
      variantA,
      variantB,
      alpha,
      zAlpha,
      isCumulativeInput: true,
      decision: "continue",
      stoppedAtStep: null,
      finalStep: null,
      steps: []
    };
  }

  // Group counts per (step, variant), summing duplicate entries at the same step.
  const stepOrderSeen: string[] = [];
  const stepMap = new Map<
    string,
    { va: number; ca: number; vb: number; cb: number }
  >();

  for (let i = 0; i < rows.length; i += 1) {
    const r = rows[i];
    if (r.variant !== variantA && r.variant !== variantB) continue;
    if (!Number.isFinite(r.visitors) || !Number.isFinite(r.conversions)) continue;
    const key = String(r.step);
    let entry = stepMap.get(key);
    if (!entry) {
      entry = { va: 0, ca: 0, vb: 0, cb: 0 };
      stepMap.set(key, entry);
      stepOrderSeen.push(key);
    }
    const vis = Math.max(0, r.visitors);
    const conv = Math.max(0, Math.min(vis, r.conversions));
    if (r.variant === variantA) {
      entry.va += vis;
      entry.ca += conv;
    } else {
      entry.vb += vis;
      entry.cb += conv;
    }
  }

  const allNumeric = stepOrderSeen.length > 0 && stepOrderSeen.every(isNumericStep);
  const orderedSteps = allNumeric
    ? [...stepOrderSeen].sort((a, b) => Number(a) - Number(b))
    : stepOrderSeen;

  if (orderedSteps.length === 0) {
    return {
      variantA,
      variantB,
      alpha,
      zAlpha,
      isCumulativeInput: true,
      decision: "continue",
      stoppedAtStep: null,
      finalStep: null,
      steps: []
    };
  }

  const rawA = orderedSteps.map((s) => {
    const e = stepMap.get(s)!;
    return { visitors: e.va, conversions: e.ca };
  });
  const rawB = orderedSteps.map((s) => {
    const e = stepMap.get(s)!;
    return { visitors: e.vb, conversions: e.cb };
  });

  const isCumulativeInput =
    opts?.isCumulative !== undefined
      ? opts.isCumulative
      : detectCumulative(rawA, rawB);

  const cumA: Array<{ visitors: number; conversions: number }> = [];
  const cumB: Array<{ visitors: number; conversions: number }> = [];
  if (isCumulativeInput) {
    for (let i = 0; i < orderedSteps.length; i += 1) {
      cumA.push({ ...rawA[i] });
      cumB.push({ ...rawB[i] });
    }
  } else {
    let va = 0;
    let ca = 0;
    let vb = 0;
    let cb = 0;
    for (let i = 0; i < orderedSteps.length; i += 1) {
      va += rawA[i].visitors;
      ca += rawA[i].conversions;
      vb += rawB[i].visitors;
      cb += rawB[i].conversions;
      cumA.push({ visitors: va, conversions: ca });
      cumB.push({ visitors: vb, conversions: cb });
    }
  }

  const finalTotalVisitors =
    cumA[cumA.length - 1].visitors + cumB[cumB.length - 1].visitors;

  const steps: AbSequentialStep[] = [];
  let decision: AbSequentialDecision = "continue";
  let stoppedAtStep: string | null = null;

  for (let i = 0; i < orderedSteps.length; i += 1) {
    const visitorsA = cumA[i].visitors;
    const conversionsA = cumA[i].conversions;
    const visitorsB = cumB[i].visitors;
    const conversionsB = cumB[i].conversions;

    const rateA = visitorsA > 0 ? conversionsA / visitorsA : 0;
    const rateB = visitorsB > 0 ? conversionsB / visitorsB : 0;
    const rateDiff = rateB - rateA;
    const relativeLiftPct =
      rateA > 0 ? (rateDiff / rateA) * 100 : rateB === 0 ? 0 : null;

    const totalVisitors = visitorsA + visitorsB;
    const infoFractionRaw =
      finalTotalVisitors > 0 ? totalVisitors / finalTotalVisitors : 1;
    const infoFraction = Math.max(1e-6, Math.min(1, infoFractionRaw));

    // O'Brien-Fleming-like alpha-spending boundary: zBound(t) = z_{alpha/2} / sqrt(t).
    const zBound = Math.min(8, zAlpha / Math.sqrt(infoFraction));

    let zStat = 0;
    let pValue = 1;
    let ciLower = rateDiff;
    let ciUpper = rateDiff;

    if (visitorsA > 0 && visitorsB > 0) {
      const pPool = (conversionsA + conversionsB) / totalVisitors;
      const sePool = Math.sqrt(
        pPool * (1 - pPool) * (1 / visitorsA + 1 / visitorsB)
      );
      zStat = sePool > 0 ? rateDiff / sePool : 0;
      pValue = Math.max(0, Math.min(1, 2 * (1 - normalCdf(Math.abs(zStat)))));

      const seDiff = Math.sqrt(
        (rateA * (1 - rateA)) / visitorsA + (rateB * (1 - rateB)) / visitorsB
      );
      ciLower = rateDiff - zAlpha * seDiff;
      ciUpper = rateDiff + zAlpha * seDiff;
    }

    let crossed: "none" | "winner_a" | "winner_b" = "none";
    if (visitorsA >= minVisitors && visitorsB >= minVisitors) {
      if (zStat >= zBound) {
        crossed = "winner_b";
      } else if (zStat <= -zBound) {
        crossed = "winner_a";
      }
    }

    if (decision === "continue" && crossed !== "none") {
      decision = crossed;
      stoppedAtStep = orderedSteps[i];
    }

    steps.push({
      step: orderedSteps[i],
      stepIndex: i,
      infoFraction,
      visitorsA,
      conversionsA,
      rateA,
      visitorsB,
      conversionsB,
      rateB,
      rateDiff,
      relativeLiftPct,
      zStat,
      zBound,
      pValue,
      ciLower,
      ciUpper,
      crossed
    });
  }

  const finalStep = steps[steps.length - 1];
  if (decision === "continue" && finalStep) {
    if (
      opts?.futilityZ !== undefined &&
      finalStep.infoFraction >= 0.5 &&
      Math.abs(finalStep.zStat) <= opts.futilityZ
    ) {
      decision = "futility";
    } else if (
      finalStep.visitorsA >= 1000 &&
      finalStep.visitorsB >= 1000 &&
      Math.abs(finalStep.zStat) <= 0.25
    ) {
      decision = "futility";
    }
  }

  return {
    variantA,
    variantB,
    alpha,
    zAlpha,
    isCumulativeInput,
    decision,
    stoppedAtStep,
    finalStep,
    steps
  };
}
