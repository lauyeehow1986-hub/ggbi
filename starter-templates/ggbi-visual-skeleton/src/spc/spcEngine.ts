/**
 * Track 2 — SPC & Healthcare QI Pure-TypeScript Oracle
 * - XmR (Individuals & Moving Range)
 * - Laney p' and Laney u' (overdispersion-adjusted attributes)
 * - EWMA (exact time-varying limits)
 * - Tabular CUSUM (strict > h signaling)
 * - All 8 Nelson Rules
 * - Anhøj Run-Chart Rules (qicharts2)
 * - NHS Making Data Count (MDC) Variation & Assurance Icon Classifier
 */

const D2_2 = 1.1283791670955126;
const D4_2 = 3.2665;

export interface NelsonViolation {
  index: number;
  rules: number[];
}

export function detectNelsonRules(values: number[], cl: number, sigma: number): NelsonViolation[] {
  const n = values.length;
  const s = Math.max(sigma, 1e-12);
  const violations: Map<number, Set<number>> = new Map();
  const mark = (i: number, rule: number) => {
    let set = violations.get(i);
    if (!set) {
      set = new Set<number>();
      violations.set(i, set);
    }
    set.add(rule);
  };

  const z = values.map((v) => (v - cl) / s);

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

  return Array.from(violations.entries())
    .sort((a, b) => a[0] - b[0])
    .map(([index, set]) => ({ index, rules: Array.from(set).sort((a, b) => a - b) }));
}

export function computeAnhojRules(values: number[]) {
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
    const pmf = Math.exp(logFactorials[trials] - logFactorials[k] - logFactorials[trials - k] + logHalfN);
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

export function computeXmRChart(
  values: number[],
  improvementDirection: "increase" | "decrease" | "neutral" = "neutral",
  targetValue?: number
) {
  const n = values.length;
  const cl = values.reduce((a, b) => a + b, 0) / Math.max(n, 1);
  const mrs: number[] = [];
  for (let i = 1; i < n; i++) mrs.push(Math.abs(values[i] - values[i - 1]));
  const mrBar = mrs.reduce((a, b) => a + b, 0) / Math.max(mrs.length, 1);
  const sigma = mrBar / D2_2;
  const ucl = cl + 3 * sigma;
  const lcl = cl - 3 * sigma;
  const mrUcl = D4_2 * mrBar;
  const nelsonViolations = detectNelsonRules(values, cl, sigma);
  const anhoj = computeAnhojRules(values);

  // NHS Making Data Count icon classification
  const lastIdx = n - 1;
  const lastViolation = nelsonViolations.find((v) => v.index === lastIdx);
  let variationIcon = "common_cause";
  if (lastViolation) {
    const isHigh = values[lastIdx] > cl;
    if (improvementDirection === "neutral") variationIcon = "special_neither";
    else if ((isHigh && improvementDirection === "increase") || (!isHigh && improvementDirection === "decrease")) {
      variationIcon = isHigh ? "special_improving_high" : "special_improving_low";
    } else {
      variationIcon = isHigh ? "special_concern_high" : "special_concern_low";
    }
  }

  let assuranceIcon = "none";
  if (typeof targetValue === "number" && Number.isFinite(targetValue)) {
    if (improvementDirection === "increase") {
      assuranceIcon = lcl >= targetValue ? "pass" : ucl <= targetValue ? "fail" : "hit_or_miss";
    } else if (improvementDirection === "decrease") {
      assuranceIcon = ucl <= targetValue ? "pass" : lcl >= targetValue ? "fail" : "hit_or_miss";
    }
  }

  return {
    chartType: "XmR",
    cl: Number(cl.toFixed(6)),
    mrBar: Number(mrBar.toFixed(6)),
    sigma: Number(sigma.toFixed(6)),
    ucl: Number(ucl.toFixed(6)),
    lcl: Number(lcl.toFixed(6)),
    mrUcl: Number(mrUcl.toFixed(6)),
    nelsonViolations,
    anhoj,
    nhsMdcIcons: { variation: variationIcon, assurance: assuranceIcon }
  };
}

export function computeLaneyPrimeChart(
  numerators: number[],
  denominators: number[],
  kind: "laney_p" | "laney_u" = "laney_p"
) {
  const n = Math.min(numerators.length, denominators.length);
  const sumNum = numerators.slice(0, n).reduce((a, b) => a + b, 0);
  const sumDen = denominators.slice(0, n).reduce((a, b) => a + b, 0);
  const cl = sumNum / Math.max(sumDen, 1e-12);

  const rates: number[] = [];
  const baseSigmas: number[] = [];
  const zScores: number[] = [];

  for (let i = 0; i < n; i++) {
    const ni = Math.max(denominators[i], 1e-12);
    const rate = numerators[i] / ni;
    const baseSigma =
      kind === "laney_p"
        ? Math.sqrt(Math.max(cl * (1 - cl), 0) / ni)
        : Math.sqrt(Math.max(cl, 0) / ni);
    rates.push(rate);
    baseSigmas.push(baseSigma);
    zScores.push((rate - cl) / Math.max(baseSigma, 1e-12));
  }

  let mrZSum = 0;
  for (let i = 1; i < n; i++) mrZSum += Math.abs(zScores[i] - zScores[i - 1]);
  const mrZBar = mrZSum / Math.max(n - 1, 1);
  const sigmaZ = mrZBar / D2_2;

  const points = rates.map((rate, i) => {
    const spread = 3 * sigmaZ * baseSigmas[i];
    const uclRaw = cl + spread;
    const lclRaw = cl - spread;
    const ucl = kind === "laney_p" ? Math.min(1, uclRaw) : uclRaw;
    const lcl = Math.max(0, lclRaw);
    return {
      index: i,
      rate: Number(rate.toFixed(6)),
      zScore: Number(zScores[i].toFixed(6)),
      lcl: Number(lcl.toFixed(6)),
      ucl: Number(ucl.toFixed(6)),
      outOfControl: rate > ucl || rate < lcl
    };
  });

  return {
    chartType: kind,
    cl: Number(cl.toFixed(6)),
    mrZBar: Number(mrZBar.toFixed(6)),
    sigmaZ: Number(sigmaZ.toFixed(6)),
    points
  };
}

export function computeEwmaChart(values: number[], lambda = 0.2, L = 3.0, target?: number, sigmaOverride?: number) {
  const n = values.length;
  const mean = target ?? values.reduce((a, b) => a + b, 0) / Math.max(n, 1);
  let mrSum = 0;
  for (let i = 1; i < n; i++) mrSum += Math.abs(values[i] - values[i - 1]);
  const sigma = sigmaOverride ?? mrSum / Math.max(n - 1, 1) / D2_2;

  let zPrev = mean;
  const series = values.map((x, idx) => {
    const i = idx + 1;
    const z = lambda * x + (1 - lambda) * zPrev;
    zPrev = z;
    const factor = Math.sqrt((lambda / (2 - lambda)) * (1 - Math.pow(1 - lambda, 2 * i)));
    const ucl = mean + L * sigma * factor;
    const lcl = mean - L * sigma * factor;
    return {
      index: idx,
      value: x,
      ewma: Number(z.toFixed(6)),
      lcl: Number(lcl.toFixed(6)),
      ucl: Number(ucl.toFixed(6)),
      signal: z > ucl || z < lcl
    };
  });

  return { chartType: "EWMA", target: Number(mean.toFixed(6)), sigma: Number(sigma.toFixed(6)), lambda, L, series };
}

export function computeTabularCusum(values: number[], k = 0.5, h = 4.0, target?: number, sigmaOverride?: number) {
  const n = values.length;
  const mu0 = target ?? values.reduce((a, b) => a + b, 0) / Math.max(n, 1);
  let mrSum = 0;
  for (let i = 1; i < n; i++) mrSum += Math.abs(values[i] - values[i - 1]);
  const sigma = Math.max(sigmaOverride ?? mrSum / Math.max(n - 1, 1) / D2_2, 1e-12);

  let cPlus = 0;
  let cMinus = 0;
  const series = values.map((x, idx) => {
    const z = (x - mu0) / sigma;
    cPlus = Math.max(0, cPlus + z - k);
    cMinus = Math.max(0, cMinus - z - k);
    // Strict > h threshold convention (equality does not signal)
    const upperSignal = cPlus > h;
    const lowerSignal = cMinus > h;
    return {
      index: idx,
      value: x,
      z: Number(z.toFixed(6)),
      cPlus: Number(cPlus.toFixed(6)),
      cMinus: Number(cMinus.toFixed(6)),
      upperSignal,
      lowerSignal
    };
  });

  return { chartType: "Tabular_CUSUM", mu0: Number(mu0.toFixed(6)), sigma: Number(sigma.toFixed(6)), k, h, series };
}
