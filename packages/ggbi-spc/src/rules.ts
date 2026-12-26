/**
 * SPC Special-Cause Rule Detectors & NHS Making Data Count (MDC) Classifier
 * - All 8 Nelson Rules (exact match to spcOracle.ts)
 * - Western Electric 4 Rules
 * - NHS Making Data Count 4 Rules
 * - Anhøj Run-Chart Rules (qicharts2, exact match to spcOracle.ts)
 * - Dual-encoded glyph & label assignment
 */

export type SpcRuleSet = "nelson_8" | "western_electric" | "anhoj" | "nhs_mdc";
export type SpcImprovementDirection = "neutral" | "increase" | "decrease";
export type SpcViolationGlyph = "diamond" | "triangle_up" | "triangle_down" | "square" | "cross";
export type NhsVariationIcon =
  | "common_cause"
  | "special_improving_high"
  | "special_improving_low"
  | "special_concern_high"
  | "special_concern_low"
  | "special_neither";
export type NhsAssuranceIcon = "none" | "pass" | "fail" | "hit_or_miss";

export interface NelsonViolation {
  index: number;
  rules: number[];
}

export interface SpcViolationDetail {
  index: number;
  rules: number[];
  labels: string[];
  glyph: SpcViolationGlyph;
}

export interface AnhojResult {
  median: number;
  nUseful: number;
  longestRun: number;
  longestRunMax: number;
  shiftSignal: boolean;
  crossings: number;
  crossingsMin: number;
  crossingsSignal: boolean;
}

export interface NhsMdcIcons {
  variation: NhsVariationIcon;
  assurance: NhsAssuranceIcon;
  variationLabel: string;
  assuranceLabel: string;
}

const NELSON_LABELS: Record<number, string> = {
  1: "Rule 1: Beyond ±3σ",
  2: "Rule 2: 9 Consecutive Same Side",
  3: "Rule 3: 6 Consecutive Trend",
  4: "Rule 4: 14 Alternating Up/Down",
  5: "Rule 5: 2 of 3 Beyond ±2σ",
  6: "Rule 6: 4 of 5 Beyond ±1σ",
  7: "Rule 7: 15 Within ±1σ (Stratification)",
  8: "Rule 8: 8 Outside ±1σ (Mixture)"
};

const WESTERN_ELECTRIC_LABELS: Record<number, string> = {
  1: "WE Rule 1: Beyond ±3σ",
  2: "WE Rule 2: 2 of 3 Beyond ±2σ",
  3: "WE Rule 3: 4 of 5 Beyond ±1σ",
  4: "WE Rule 4: 8 Consecutive Same Side"
};

const NHS_MDC_LABELS: Record<number, string> = {
  1: "NHS Rule 1: Beyond ±3σ",
  2: "NHS Rule 2: 7 Consecutive Same Side",
  3: "NHS Rule 3: 6 Consecutive Trend",
  4: "NHS Rule 4: 2 of 3 Beyond ±2σ"
};

const VARIATION_LABELS: Record<NhsVariationIcon, string> = {
  common_cause: "Common Cause (No Special Variation)",
  special_improving_high: "Special Cause — Improving (High)",
  special_improving_low: "Special Cause — Improving (Low)",
  special_concern_high: "Special Cause — Concern (High)",
  special_concern_low: "Special Cause — Concern (Low)",
  special_neither: "Special Cause — Neither (Neutral)"
};

const ASSURANCE_LABELS: Record<NhsAssuranceIcon, string> = {
  none: "No Target Set",
  pass: "Assurance — Pass (Consistently Meets Target)",
  fail: "Assurance — Fail (Consistently Misses Target)",
  hit_or_miss: "Assurance — Hit or Miss (Capable Partially)"
};

function computeZScores(
  values: number[],
  cl: number,
  sigma: number,
  sigmasPerPoint?: number[]
): number[] {
  const defaultS = Math.max(sigma, 1e-12);
  return values.map((v, i) => {
    const s = sigmasPerPoint && sigmasPerPoint[i] !== undefined
      ? Math.max(sigmasPerPoint[i], 1e-12)
      : defaultS;
    return (v - cl) / s;
  });
}

function finalizeViolations(violations: Map<number, Set<number>>): NelsonViolation[] {
  return Array.from(violations.entries())
    .sort((a, b) => a[0] - b[0])
    .map(([index, set]) => ({ index, rules: Array.from(set).sort((a, b) => a - b) }));
}

function createMarker(violations: Map<number, Set<number>>) {
  return (i: number, rule: number) => {
    let set = violations.get(i);
    if (!set) {
      set = new Set<number>();
      violations.set(i, set);
    }
    set.add(rule);
  };
}

/**
 * All 8 Nelson Rules (Nelson 1984). Matches mcp-server spcOracle.ts 100%.
 */
export function detectNelsonRules(
  values: number[],
  cl: number,
  sigma: number,
  sigmasPerPoint?: number[]
): NelsonViolation[] {
  const n = values.length;
  const violations: Map<number, Set<number>> = new Map();
  const mark = createMarker(violations);
  const z = computeZScores(values, cl, sigma, sigmasPerPoint);

  for (let i = 0; i < n; i++) {
    // Rule 1: 1 point beyond +/- 3 sigma
    if (Math.abs(z[i]) > 3) mark(i, 1);

    // Rule 2: 9 consecutive points on the same side of CL
    if (i >= 8) {
      let allPos = true;
      let allNeg = true;
      for (let k = i - 8; k <= i; k++) {
        if (z[k] <= 0) allPos = false;
        if (z[k] >= 0) allNeg = false;
      }
      if (allPos || allNeg) mark(i, 2);
    }

    // Rule 3: 6 consecutive points strictly increasing or strictly decreasing
    if (i >= 5) {
      let inc = true;
      let dec = true;
      for (let k = i - 4; k <= i; k++) {
        if (values[k] <= values[k - 1]) inc = false;
        if (values[k] >= values[k - 1]) dec = false;
      }
      if (inc || dec) mark(i, 3);
    }

    // Rule 4: 14 consecutive points alternating up and down
    if (i >= 13) {
      let alt = true;
      for (let k = i - 12; k <= i; k++) {
        const d1 = values[k - 1] - values[k - 2];
        const d2 = values[k] - values[k - 1];
        if (k > i - 12 && d1 * d2 >= 0) {
          alt = false;
          break;
        }
      }
      if (alt) mark(i, 4);
    }

    // Rule 5: 2 of 3 consecutive points beyond +/- 2 sigma on same side
    if (i >= 2) {
      let hi = 0;
      let lo = 0;
      for (let k = i - 2; k <= i; k++) {
        if (z[k] > 2) hi++;
        if (z[k] < -2) lo++;
      }
      if (hi >= 2 || lo >= 2) mark(i, 5);
    }

    // Rule 6: 4 of 5 consecutive points beyond +/- 1 sigma on same side
    if (i >= 4) {
      let hi = 0;
      let lo = 0;
      for (let k = i - 4; k <= i; k++) {
        if (z[k] > 1) hi++;
        if (z[k] < -1) lo++;
      }
      if (hi >= 4 || lo >= 4) mark(i, 6);
    }

    // Rule 7: 15 consecutive points within +/- 1 sigma (stratification)
    if (i >= 14) {
      let within = true;
      for (let k = i - 14; k <= i; k++) {
        if (Math.abs(z[k]) >= 1) {
          within = false;
          break;
        }
      }
      if (within) mark(i, 7);
    }

    // Rule 8: 8 consecutive points outside +/- 1 sigma on either side (mixture)
    if (i >= 7) {
      let outside = true;
      for (let k = i - 7; k <= i; k++) {
        if (Math.abs(z[k]) <= 1) {
          outside = false;
          break;
        }
      }
      if (outside) mark(i, 8);
    }
  }

  return finalizeViolations(violations);
}

/**
 * Western Electric 4 Rules:
 * 1: 1 point beyond ±3σ
 * 2: 2 of 3 consecutive points beyond ±2σ on same side
 * 3: 4 of 5 consecutive points beyond ±1σ on same side
 * 4: 8 consecutive points on the same side of CL
 */
export function detectWesternElectricRules(
  values: number[],
  cl: number,
  sigma: number,
  sigmasPerPoint?: number[]
): NelsonViolation[] {
  const n = values.length;
  const violations: Map<number, Set<number>> = new Map();
  const mark = createMarker(violations);
  const z = computeZScores(values, cl, sigma, sigmasPerPoint);

  for (let i = 0; i < n; i++) {
    // Rule 1: 1 point beyond +/- 3 sigma
    if (Math.abs(z[i]) > 3) mark(i, 1);

    // Rule 2: 2 of 3 consecutive points beyond +/- 2 sigma on same side
    if (i >= 2) {
      let hi = 0;
      let lo = 0;
      for (let k = i - 2; k <= i; k++) {
        if (z[k] > 2) hi++;
        if (z[k] < -2) lo++;
      }
      if (hi >= 2 || lo >= 2) mark(i, 2);
    }

    // Rule 3: 4 of 5 consecutive points beyond +/- 1 sigma on same side
    if (i >= 4) {
      let hi = 0;
      let lo = 0;
      for (let k = i - 4; k <= i; k++) {
        if (z[k] > 1) hi++;
        if (z[k] < -1) lo++;
      }
      if (hi >= 4 || lo >= 4) mark(i, 3);
    }

    // Rule 4: 8 consecutive points on the same side of CL
    if (i >= 7) {
      let allPos = true;
      let allNeg = true;
      for (let k = i - 7; k <= i; k++) {
        if (z[k] <= 0) allPos = false;
        if (z[k] >= 0) allNeg = false;
      }
      if (allPos || allNeg) mark(i, 4);
    }
  }

  return finalizeViolations(violations);
}

/**
 * NHS Making Data Count 4 Rules:
 * 1: 1 point beyond ±3σ (astronomical point)
 * 2: 7 consecutive points on same side of CL (shift)
 * 3: 6 consecutive points strictly increasing or decreasing (trend)
 * 4: 2 of 3 consecutive points beyond ±2σ on same side
 */
export function detectNhsMdcRules(
  values: number[],
  cl: number,
  sigma: number,
  sigmasPerPoint?: number[]
): NelsonViolation[] {
  const n = values.length;
  const violations: Map<number, Set<number>> = new Map();
  const mark = createMarker(violations);
  const z = computeZScores(values, cl, sigma, sigmasPerPoint);

  for (let i = 0; i < n; i++) {
    // Rule 1: 1 point beyond +/- 3 sigma
    if (Math.abs(z[i]) > 3) mark(i, 1);

    // Rule 2: 7 consecutive points on the same side of CL
    if (i >= 6) {
      let allPos = true;
      let allNeg = true;
      for (let k = i - 6; k <= i; k++) {
        if (z[k] <= 0) allPos = false;
        if (z[k] >= 0) allNeg = false;
      }
      if (allPos || allNeg) mark(i, 2);
    }

    // Rule 3: 6 consecutive points strictly increasing or strictly decreasing
    if (i >= 5) {
      let inc = true;
      let dec = true;
      for (let k = i - 4; k <= i; k++) {
        if (values[k] <= values[k - 1]) inc = false;
        if (values[k] >= values[k - 1]) dec = false;
      }
      if (inc || dec) mark(i, 3);
    }

    // Rule 4: 2 of 3 consecutive points beyond +/- 2 sigma on same side
    if (i >= 2) {
      let hi = 0;
      let lo = 0;
      for (let k = i - 2; k <= i; k++) {
        if (z[k] > 2) hi++;
        if (z[k] < -2) lo++;
      }
      if (hi >= 2 || lo >= 2) mark(i, 4);
    }
  }

  return finalizeViolations(violations);
}

/**
 * Anhøj distribution-free run-chart rules (qicharts2).
 * Matches mcp-server spcOracle.ts 100%.
 */
export function computeAnhojRules(values: number[]): AnhojResult {
  if (values.length === 0) {
    return {
      median: 0,
      nUseful: 0,
      longestRun: 0,
      longestRunMax: 0,
      shiftSignal: false,
      crossings: 0,
      crossingsMin: 0,
      crossingsSignal: false
    };
  }

  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  const median =
    sorted.length % 2 === 1 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;

  const signs: number[] = [];
  for (const v of values) {
    if (v > median) signs.push(1);
    else if (v < median) signs.push(-1);
  }
  const nUseful = signs.length;
  let longestRun = 0;
  let curRun = 0;
  let crossings = 0;
  for (let i = 0; i < nUseful; i++) {
    if (i === 0 || signs[i] === signs[i - 1]) {
      curRun++;
    } else {
      crossings++;
      curRun = 1;
    }
    if (curRun > longestRun) longestRun = curRun;
  }

  const longestRunMax = nUseful >= 10 ? Math.floor(Math.log2(nUseful)) + 3 : nUseful;
  // Lower 5% binomial quantile for crossings ~ Bin(nUseful - 1, 0.5)
  const trials = Math.max(nUseful - 1, 0);
  let cdf = 0;
  let crossingsMin = 0;
  let logFact = 0;
  const logFactorials = new Array<number>(trials + 1).fill(0);
  for (let k = 1; k <= trials; k++) {
    logFact += Math.log(k);
    logFactorials[k] = logFact;
  }
  const logHalfN = trials * Math.log(0.5);
  for (let k = 0; k <= trials; k++) {
    const pmf = Math.exp(
      logFactorials[trials] - logFactorials[k] - logFactorials[trials - k] + logHalfN
    );
    cdf += pmf;
    if (cdf >= 0.05) {
      crossingsMin = k;
      break;
    }
  }

  return {
    median: Number(median.toFixed(6)),
    nUseful,
    longestRun,
    longestRunMax,
    shiftSignal: nUseful >= 10 && longestRun >= longestRunMax,
    crossings,
    crossingsMin,
    crossingsSignal: nUseful >= 10 && crossings < crossingsMin
  };
}

function resolveGlyph(
  values: number[],
  index: number,
  rules: number[],
  ruleSet: SpcRuleSet
): SpcViolationGlyph {
  if (rules.includes(1)) return "diamond";

  if (ruleSet === "nelson_8" || ruleSet === "nhs_mdc") {
    if (rules.includes(3)) {
      const prev = index > 0 ? values[index - 1] : values[index];
      return values[index] >= prev ? "triangle_up" : "triangle_down";
    }
    if (rules.includes(2)) return "square";
    return "cross";
  }

  if (ruleSet === "western_electric") {
    if (rules.includes(4)) return "square";
    return "cross";
  }

  return "square";
}

/**
 * Run the selected rule set and enrich violations with human-readable labels
 * and dual-encoded accessible SVG glyphs.
 */
export function detectViolationsByRuleSet(
  values: number[],
  cl: number,
  sigma: number,
  ruleSet: SpcRuleSet,
  sigmasPerPoint?: number[]
): SpcViolationDetail[] {
  if (ruleSet === "anhoj") {
    const anhoj = computeAnhojRules(values);
    if (!anhoj.shiftSignal) return [];

    // Recompute exact median matching computeAnhojRules
    const sorted = [...values].sort((a, b) => a - b);
    const mid = Math.floor(sorted.length / 2);
    const median =
      sorted.length % 2 === 1 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;

    const useful: Array<{ index: number; sign: number }> = [];
    for (let i = 0; i < values.length; i++) {
      if (values[i] > median) useful.push({ index: i, sign: 1 });
      else if (values[i] < median) useful.push({ index: i, sign: -1 });
    }

    const flagged = new Set<number>();
    let runStart = 0;
    for (let i = 1; i <= useful.length; i++) {
      if (i === useful.length || useful[i].sign !== useful[i - 1].sign) {
        const runLen = i - runStart;
        if (runLen >= anhoj.longestRunMax) {
          for (let j = runStart; j < i; j++) {
            flagged.add(useful[j].index);
          }
        }
        runStart = i;
      }
    }

    return Array.from(flagged)
      .sort((a, b) => a - b)
      .map((index) => ({
        index,
        rules: [1],
        labels: ["Anhøj Shift (Long Run)"],
        glyph: "square"
      }));
  }

  const raw =
    ruleSet === "western_electric"
      ? detectWesternElectricRules(values, cl, sigma, sigmasPerPoint)
      : ruleSet === "nhs_mdc"
        ? detectNhsMdcRules(values, cl, sigma, sigmasPerPoint)
        : detectNelsonRules(values, cl, sigma, sigmasPerPoint);

  const labelTable =
    ruleSet === "western_electric"
      ? WESTERN_ELECTRIC_LABELS
      : ruleSet === "nhs_mdc"
        ? NHS_MDC_LABELS
        : NELSON_LABELS;

  return raw.map((v) => ({
    index: v.index,
    rules: v.rules,
    labels: v.rules.map((r) => labelTable[r] ?? `Rule ${r}`),
    glyph: resolveGlyph(values, v.index, v.rules, ruleSet)
  }));
}

/**
 * NHS Making Data Count (MDC) Variation & Assurance Icon Classifier.
 * Matches mcp-server spcOracle.ts 100% for variation & assurance icon codes.
 */
export function classifyNhsMdcIcons(
  values: number[],
  cl: number,
  ucl: number,
  lcl: number,
  violations: Array<{ index: number; rules: number[] }>,
  improvementDirection: SpcImprovementDirection = "neutral",
  targetValue?: number | null
): NhsMdcIcons {
  let variation: NhsVariationIcon = "common_cause";
  if (values.length > 0) {
    const lastIdx = values.length - 1;
    const lastViolation = violations.find((v) => v.index === lastIdx);
    if (lastViolation) {
      const isHigh = values[lastIdx] > cl;
      if (improvementDirection === "neutral") {
        variation = "special_neither";
      } else if (
        (isHigh && improvementDirection === "increase") ||
        (!isHigh && improvementDirection === "decrease")
      ) {
        variation = isHigh ? "special_improving_high" : "special_improving_low";
      } else {
        variation = isHigh ? "special_concern_high" : "special_concern_low";
      }
    }
  }

  let assurance: NhsAssuranceIcon = "none";
  if (typeof targetValue === "number" && Number.isFinite(targetValue)) {
    if (improvementDirection === "increase") {
      assurance = lcl >= targetValue ? "pass" : ucl <= targetValue ? "fail" : "hit_or_miss";
    } else if (improvementDirection === "decrease") {
      assurance = ucl <= targetValue ? "pass" : lcl >= targetValue ? "fail" : "hit_or_miss";
    }
  }

  return {
    variation,
    assurance,
    variationLabel: VARIATION_LABELS[variation],
    assuranceLabel: ASSURANCE_LABELS[assurance]
  };
}
