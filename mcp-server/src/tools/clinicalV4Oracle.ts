/**
 * Workstream A — Clinical v4 Pure-TypeScript Oracles
 * 1. Aalen-Johansen Competing Risks Cumulative Incidence Function (CIF)
 * 2. Restricted Mean Survival Time (RMST) + Greenwood variance + 2-arm contrast (survRM2)
 * 3. Clinical Calibration (Intercept/Slope via IRLS, Brier, ICI) + Vickers Decision Curve Analysis (DCA)
 * 4. 4PL Hill Dose-Response Curve Fitter (damped Levenberg-Marquardt)
 */

import { normalCdf } from "./clinicalOracle.js";

export interface CompetingRiskRecord {
  time: number;
  status: number;
}

export function computeAalenJohansenCif(records: CompetingRiskRecord[], causeOfInterest = 1) {
  const sorted = [...records].sort((a, b) => a.time - b.time);
  const eventTimes = Array.from(new Set(sorted.filter((r) => r.status > 0).map((r) => r.time))).sort((a, b) => a - b);

  let sPrev = 1.0;
  let cifCause = 0.0;
  let cifCompeting = 0.0;
  const totalEventsInterest = sorted.filter((r) => r.status === causeOfInterest).length;
  const totalCompeting = sorted.filter((r) => r.status > 0 && r.status !== causeOfInterest).length;

  const curve: Array<{
    time: number;
    nRisk: number;
    dCause: number;
    dCompeting: number;
    overallSurvival: number;
    cifCause: number;
    cifCompeting: number;
  }> = [{ time: 0, nRisk: sorted.length, dCause: 0, dCompeting: 0, overallSurvival: 1, cifCause: 0, cifCompeting: 0 }];

  for (const t of eventTimes) {
    const nRisk = sorted.filter((r) => r.time >= t).length;
    const dCause = sorted.filter((r) => r.time === t && r.status === causeOfInterest).length;
    const dCompeting = sorted.filter((r) => r.time === t && r.status > 0 && r.status !== causeOfInterest).length;
    const dAll = dCause + dCompeting;
    if (nRisk === 0) break;

    cifCause += sPrev * (dCause / nRisk);
    cifCompeting += sPrev * (dCompeting / nRisk);
    const sNow = sPrev * (1 - dAll / nRisk);

    curve.push({
      time: t,
      nRisk,
      dCause,
      dCompeting,
      overallSurvival: Number(sNow.toFixed(6)),
      cifCause: Number(cifCause.toFixed(6)),
      cifCompeting: Number(cifCompeting.toFixed(6))
    });
    sPrev = sNow;
  }

  const competingProportion = totalCompeting / Math.max(sorted.length, 1);
  return {
    nTotal: sorted.length,
    causeOfInterest,
    totalEventsInterest,
    totalCompeting,
    competingProportion: Number(competingProportion.toFixed(4)),
    recommendCompetingRisksOverKm: competingProportion >= 0.1 || totalCompeting >= totalEventsInterest,
    curve
  };
}

export interface SurvivalArmRecord {
  time: number;
  event: 0 | 1;
}

function singleArmRmst(records: SurvivalArmRecord[], tau: number) {
  const sorted = [...records].sort((a, b) => a.time - b.time);
  const eventTimes = Array.from(
    new Set(sorted.filter((r) => r.event === 1 && r.time < tau).map((r) => r.time))
  ).sort((a, b) => a - b);

  const times = [0, ...eventTimes, tau];
  const survAfter: number[] = [1.0];
  const nRisks: number[] = [];
  const dEvents: number[] = [];

  let s = 1.0;
  for (const t of eventTimes) {
    const nRisk = sorted.filter((r) => r.time >= t).length;
    const d = sorted.filter((r) => r.time === t && r.event === 1).length;
    nRisks.push(nRisk);
    dEvents.push(d);
    s *= 1 - d / Math.max(nRisk, 1);
    survAfter.push(s);
  }
  survAfter.push(s);

  let rmst = 0;
  for (let i = 0; i < times.length - 1; i++) {
    rmst += survAfter[i] * (times[i + 1] - times[i]);
  }

  let variance = 0;
  for (let j = 0; j < eventTimes.length; j++) {
    const nRisk = nRisks[j];
    const d = dEvents[j];
    if (nRisk <= d) continue;
    let tailArea = 0;
    for (let k = j + 1; k < times.length - 1; k++) {
      tailArea += survAfter[k] * (times[k + 1] - times[k]);
    }
    variance += (tailArea * tailArea * d) / (nRisk * (nRisk - d));
  }

  const se = Math.sqrt(Math.max(variance, 0));
  const z95 = 1.959963984540054;
  return {
    n: sorted.length,
    eventsBeforeTau: dEvents.reduce((a, b) => a + b, 0),
    tau,
    rmst: Number(rmst.toFixed(6)),
    rmtl: Number((tau - rmst).toFixed(6)),
    se: Number(se.toFixed(6)),
    variance: Number(variance.toFixed(8)),
    ciLower95: Number(Math.max(0, rmst - z95 * se).toFixed(6)),
    ciUpper95: Number(Math.min(tau, rmst + z95 * se).toFixed(6))
  };
}

export function computeRmstComparison(
  arm0: SurvivalArmRecord[],
  arm1?: SurvivalArmRecord[],
  tauOverride?: number
) {
  const max0 = Math.max(...arm0.map((r) => r.time));
  if (!arm1 || arm1.length === 0) {
    const tau = tauOverride ?? max0;
    return { tau, arm0: singleArmRmst(arm0, tau) };
  }
  const max1 = Math.max(...arm1.map((r) => r.time));
  const tau = tauOverride ?? Math.min(max0, max1);
  const res0 = singleArmRmst(arm0, tau);
  const res1 = singleArmRmst(arm1, tau);
  const diff = res1.rmst - res0.rmst;
  const seDiff = Math.sqrt(res0.variance + res1.variance);
  const z = diff / Math.max(seDiff, 1e-12);
  const pValue = 2 * (1 - normalCdf(Math.abs(z)));
  const z95 = 1.959963984540054;

  return {
    tau,
    arm0: res0,
    arm1: res1,
    contrast: {
      rmstDiffArm1MinusArm0: Number(diff.toFixed(6)),
      seDiff: Number(seDiff.toFixed(6)),
      ciLower95: Number((diff - z95 * seDiff).toFixed(6)),
      ciUpper95: Number((diff + z95 * seDiff).toFixed(6)),
      zStatistic: Number(z.toFixed(6)),
      twoSidedPValue: Number(pValue.toFixed(8))
    }
  };
}

function sigmoid(x: number): number {
  if (x >= 0) return 1 / (1 + Math.exp(-x));
  const e = Math.exp(x);
  return e / (1 + e);
}

export function computeCalibrationAndDca(
  outcomes: Array<0 | 1>,
  probs: number[],
  bins = 10,
  thresholds?: number[]
) {
  const n = Math.min(outcomes.length, probs.length);
  const eps = 1e-7;
  const y = outcomes.slice(0, n);
  const p = probs.slice(0, n).map((v) => Math.min(1 - eps, Math.max(eps, v)));
  const lp = p.map((v) => Math.log(v / (1 - v)));

  const prevalence = y.reduce<number>((a, b) => a + b, 0) / Math.max(n, 1);
  const brierScore = y.reduce<number>((acc, yi, i) => acc + (yi - p[i]) ** 2, 0) / Math.max(n, 1);

  let a = 0;
  let b = 1;
  for (let iter = 0; iter < 30; iter++) {
    let g0 = 0, g1 = 0, h00 = 0, h01 = 0, h11 = 0;
    for (let i = 0; i < n; i++) {
      const pi = sigmoid(a + b * lp[i]);
      const w = Math.max(pi * (1 - pi), 1e-9);
      const r = y[i] - pi;
      g0 += r;
      g1 += r * lp[i];
      h00 += w;
      h01 += w * lp[i];
      h11 += w * lp[i] * lp[i];
    }
    const det = h00 * h11 - h01 * h01;
    if (Math.abs(det) < 1e-12) break;
    const da = (h11 * g0 - h01 * g1) / det;
    const db = (-h01 * g0 + h00 * g1) / det;
    a += da;
    b += db;
    if (Math.abs(da) < 1e-9 && Math.abs(db) < 1e-9) break;
  }

  let citl = 0;
  for (let iter = 0; iter < 25; iter++) {
    let g = 0, h = 0;
    for (let i = 0; i < n; i++) {
      const pi = sigmoid(citl + lp[i]);
      g += y[i] - pi;
      h += Math.max(pi * (1 - pi), 1e-9);
    }
    const d = g / Math.max(h, 1e-12);
    citl += d;
    if (Math.abs(d) < 1e-9) break;
  }

  const order = Array.from({ length: n }, (_, i) => i).sort((i, j) => p[i] - p[j]);
  const nBins = Math.max(2, Math.min(bins, Math.floor(n / 5) || 2));
  const calibrationBins: Array<{ bin: number; count: number; meanPred: number; obsRate: number; absError: number }> = [];
  let weightedAbsErr = 0;
  let eMax = 0;

  for (let k = 0; k < nBins; k++) {
    const start = Math.floor((k * n) / nBins);
    const end = Math.floor(((k + 1) * n) / nBins);
    if (end <= start) continue;
    let sumP = 0, sumY = 0;
    for (let j = start; j < end; j++) {
      sumP += p[order[j]];
      sumY += y[order[j]];
    }
    const count = end - start;
    const meanPred = sumP / count;
    const obsRate = sumY / count;
    const absError = Math.abs(obsRate - meanPred);
    weightedAbsErr += absError * count;
    eMax = Math.max(eMax, absError);
    calibrationBins.push({
      bin: k + 1,
      count,
      meanPred: Number(meanPred.toFixed(6)),
      obsRate: Number(obsRate.toFixed(6)),
      absError: Number(absError.toFixed(6))
    });
  }
  const ici = weightedAbsErr / Math.max(n, 1);

  const ptGrid = thresholds && thresholds.length > 0
    ? thresholds
    : Array.from({ length: 19 }, (_, k) => Number(((k + 1) * 0.05).toFixed(2)));

  const dcaCurve = ptGrid.map((pt) => {
    let tp = 0, fp = 0;
    for (let i = 0; i < n; i++) {
      if (p[i] >= pt) {
        if (y[i] === 1) tp++;
        else fp++;
      }
    }
    const odds = pt / Math.max(1 - pt, 1e-9);
    const nbModel = tp / n - (fp / n) * odds;
    const nbAll = prevalence - (1 - prevalence) * odds;
    return {
      thresholdPt: pt,
      netBenefitModel: Number(nbModel.toFixed(6)),
      netBenefitTreatAll: Number(nbAll.toFixed(6)),
      netBenefitTreatNone: 0,
      netInterventionsAvoidedPer100: Number((((nbModel - nbAll) / Math.max(odds, 1e-9)) * 100).toFixed(3))
    };
  });

  return {
    n,
    prevalence: Number(prevalence.toFixed(6)),
    brierScore: Number(brierScore.toFixed(6)),
    calibrationInTheLarge: Number(citl.toFixed(6)),
    calibrationIntercept: Number(a.toFixed(6)),
    calibrationSlope: Number(b.toFixed(6)),
    ici: Number(ici.toFixed(6)),
    eMax: Number(eMax.toFixed(6)),
    calibrationBins,
    dcaCurve
  };
}

function solveLinear4x4(A: number[][], b: number[]): number[] | null {
  const n = 4;
  const M = A.map((row, i) => [...row, b[i]]);
  for (let col = 0; col < n; col++) {
    let pivot = col;
    for (let r = col + 1; r < n; r++) {
      if (Math.abs(M[r][col]) > Math.abs(M[pivot][col])) pivot = r;
    }
    if (Math.abs(M[pivot][col]) < 1e-14) return null;
    [M[col], M[pivot]] = [M[pivot], M[col]];
    const div = M[col][col];
    for (let j = col; j <= n; j++) M[col][j] /= div;
    for (let r = 0; r < n; r++) {
      if (r === col) continue;
      const factor = M[r][col];
      for (let j = col; j <= n; j++) M[r][j] -= factor * M[col][j];
    }
  }
  return M.map((row) => row[n]);
}

export function fitDoseResponse4PL(concentrations: number[], responses: number[], molarUnitScale = 1e-6) {
  const pairs: Array<{ lx: number; y: number }> = [];
  for (let i = 0; i < Math.min(concentrations.length, responses.length); i++) {
    if (concentrations[i] > 0 && Number.isFinite(responses[i])) {
      pairs.push({ lx: Math.log10(concentrations[i]), y: responses[i] });
    }
  }
  if (pairs.length < 4) throw new Error("4PL dose-response requires at least 4 positive concentration points.");
  pairs.sort((a, b) => a.lx - b.lx);

  const yVals = pairs.map((p) => p.y);
  const yMin = Math.min(...yVals);
  const yMax = Math.max(...yVals);
  const midLx = (pairs[0].lx + pairs[pairs.length - 1].lx) / 2;
  const decreasing = pairs[0].y > pairs[pairs.length - 1].y;

  let params = [yMin, yMax, midLx, decreasing ? 1.0 : -1.0];
  const evalY = (p: number[], lx: number) => p[0] + (p[1] - p[0]) / (1 + Math.pow(10, (lx - p[2]) * p[3]));
  const sse = (p: number[]) => pairs.reduce((acc, pt) => acc + (pt.y - evalY(p, pt.lx)) ** 2, 0);

  let lambda = 1e-2;
  let currentSse = sse(params);
  let iter = 0;

  for (; iter < 200; iter++) {
    const JtJ = Array.from({ length: 4 }, () => new Array<number>(4).fill(0));
    const Jtr = new Array<number>(4).fill(0);
    const eps = 1e-6;

    for (const pt of pairs) {
      const f0 = evalY(params, pt.lx);
      const r = pt.y - f0;
      const J = new Array<number>(4);
      for (let k = 0; k < 4; k++) {
        const pPlus = [...params];
        pPlus[k] += eps;
        J[k] = (evalY(pPlus, pt.lx) - f0) / eps;
      }
      for (let rIdx = 0; rIdx < 4; rIdx++) {
        Jtr[rIdx] += J[rIdx] * r;
        for (let cIdx = 0; cIdx < 4; cIdx++) JtJ[rIdx][cIdx] += J[rIdx] * J[cIdx];
      }
    }

    for (let k = 0; k < 4; k++) JtJ[k][k] += lambda * Math.max(JtJ[k][k], 1e-4);
    const step = solveLinear4x4(JtJ, Jtr);
    if (!step) {
      lambda *= 10;
      continue;
    }

    const cand = params.map((v, k) => v + step[k]);
    const candSse = sse(cand);
    if (candSse < currentSse) {
      const improvement = Math.abs(currentSse - candSse) / Math.max(currentSse, 1e-12);
      params = cand;
      currentSse = candSse;
      lambda = Math.max(lambda / 5, 1e-9);
      if (improvement < 1e-10) {
        iter++;
        break;
      }
    } else {
      lambda = Math.min(lambda * 10, 1e9);
    }
  }

  const [bottom, top, logEc50, hillSlope] = params;
  const ec50 = Math.pow(10, logEc50);
  const pIC50 = -Math.log10(ec50 * molarUnitScale);
  const absHill = Math.max(Math.abs(hillSlope), 1e-6);
  const ic10 = ec50 * Math.pow(10 / 90, 1 / absHill);
  const ic90 = ec50 * Math.pow(90 / 10, 1 / absHill);

  const yMean = yVals.reduce((a, b) => a + b, 0) / yVals.length;
  const ssTot = yVals.reduce((acc, y) => acc + (y - yMean) ** 2, 0);
  const rSquared = 1 - currentSse / Math.max(ssTot, 1e-12);

  return {
    model: "4PL_Hill_LevenbergMarquardt",
    iterations: iter,
    bottom: Number(bottom.toFixed(6)),
    top: Number(top.toFixed(6)),
    log10EC50: Number(logEc50.toFixed(6)),
    ec50: Number(ec50.toFixed(6)),
    pIC50: Number(pIC50.toFixed(4)),
    hillSlope: Number(hillSlope.toFixed(6)),
    ic10: Number(ic10.toFixed(6)),
    ic90: Number(ic90.toFixed(6)),
    rSquared: Number(rSquared.toFixed(6)),
    sse: Number(currentSse.toFixed(8))
  };
}
