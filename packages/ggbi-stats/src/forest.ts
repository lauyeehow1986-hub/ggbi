import { Z_95, chiSquarePValue, normalCdf } from "./distributions.js";

export interface ForestStudyInput {
  id: string;
  label?: string;
  effect: number;
  se?: number;
  ciLower?: number;
  ciUpper?: number;
}

export interface ForestStudyResult {
  id: string;
  label: string;
  effect: number;
  se: number;
  variance: number;
  ciLower95: number;
  ciUpper95: number;
  fixedWeight: number;
  fixedWeightPct: number;
  randomWeight: number;
  randomWeightPct: number;
  pValue: number;
}

export interface PooledEstimate {
  estimate: number;
  se: number;
  ciLower95: number;
  ciUpper95: number;
  zStat: number;
  pValue: number;
}

export interface HeterogeneityStats {
  q: number;
  df: number;
  qPValue: number;
  iSquared: number;
  tauSquared: number;
}

export interface ForestMetaResult {
  k: number;
  studies: ForestStudyResult[];
  fixed: PooledEstimate;
  random: PooledEstimate;
  heterogeneity: HeterogeneityStats;
}

function twoSidedNormalP(z: number): number {
  if (!Number.isFinite(z)) return Number.isNaN(z) ? Number.NaN : 0;
  return Math.min(1, Math.max(0, 2 * (1 - normalCdf(Math.abs(z)))));
}

function deriveSe(study: ForestStudyInput): number | null {
  if (study.se !== undefined && Number.isFinite(study.se) && study.se > 0) {
    return study.se;
  }
  if (
    study.ciLower !== undefined &&
    study.ciUpper !== undefined &&
    Number.isFinite(study.ciLower) &&
    Number.isFinite(study.ciUpper) &&
    study.ciUpper > study.ciLower
  ) {
    return (study.ciUpper - study.ciLower) / (2 * Z_95);
  }
  return null;
}

/**
 * Compute inverse-variance fixed-effect and DerSimonian-Laird random-effects
 * meta-analysis summary statistics for a forest plot.
 */
export function computeForestMeta(studies: ForestStudyInput[]): ForestMetaResult {
  const valid: Array<{ id: string; label: string; effect: number; se: number; variance: number }> = [];
  for (const s of studies) {
    if (!Number.isFinite(s.effect)) continue;
    const se = deriveSe(s);
    if (se === null || se <= 0) continue;
    valid.push({
      id: s.id,
      label: s.label ?? s.id,
      effect: s.effect,
      se,
      variance: se * se
    });
  }

  const k = valid.length;
  if (k === 0) {
    const emptyPooled: PooledEstimate = {
      estimate: Number.NaN,
      se: Number.NaN,
      ciLower95: Number.NaN,
      ciUpper95: Number.NaN,
      zStat: Number.NaN,
      pValue: Number.NaN
    };
    return {
      k: 0,
      studies: [],
      fixed: emptyPooled,
      random: emptyPooled,
      heterogeneity: {
        q: 0,
        df: 0,
        qPValue: 1,
        iSquared: 0,
        tauSquared: 0
      }
    };
  }

  const fixedWeights = valid.map((s) => 1 / s.variance);
  const sumW = fixedWeights.reduce((a, b) => a + b, 0);
  const sumW2 = fixedWeights.reduce((a, w) => a + w * w, 0);

  const fixedEst = valid.reduce((a, s, i) => a + fixedWeights[i] * s.effect, 0) / sumW;
  const fixedSe = 1 / Math.sqrt(sumW);
  const fixedZ = fixedSe > 0 ? fixedEst / fixedSe : 0;
  const fixed: PooledEstimate = {
    estimate: fixedEst,
    se: fixedSe,
    ciLower95: fixedEst - Z_95 * fixedSe,
    ciUpper95: fixedEst + Z_95 * fixedSe,
    zStat: fixedZ,
    pValue: twoSidedNormalP(fixedZ)
  };

  const df = k - 1;
  const q = valid.reduce(
    (a, s, i) => a + fixedWeights[i] * (s.effect - fixedEst) * (s.effect - fixedEst),
    0
  );
  const qPValue = df > 0 ? chiSquarePValue(q, df) : 1;
  const iSquared = df > 0 && q > 0 ? Math.max(0, ((q - df) / q) * 100) : 0;
  const c = sumW - sumW2 / sumW;
  const tauSquared = df > 0 && c > 0 ? Math.max(0, (q - df) / c) : 0;

  const randomWeights = valid.map((s) => 1 / (s.variance + tauSquared));
  const sumWR = randomWeights.reduce((a, b) => a + b, 0);
  const randomEst = valid.reduce((a, s, i) => a + randomWeights[i] * s.effect, 0) / sumWR;
  const randomSe = 1 / Math.sqrt(sumWR);
  const randomZ = randomSe > 0 ? randomEst / randomSe : 0;
  const random: PooledEstimate = {
    estimate: randomEst,
    se: randomSe,
    ciLower95: randomEst - Z_95 * randomSe,
    ciUpper95: randomEst + Z_95 * randomSe,
    zStat: randomZ,
    pValue: twoSidedNormalP(randomZ)
  };

  const studyResults: ForestStudyResult[] = valid.map((s, i) => {
    const z = s.effect / s.se;
    return {
      id: s.id,
      label: s.label,
      effect: s.effect,
      se: s.se,
      variance: s.variance,
      ciLower95: s.effect - Z_95 * s.se,
      ciUpper95: s.effect + Z_95 * s.se,
      fixedWeight: fixedWeights[i],
      fixedWeightPct: (fixedWeights[i] / sumW) * 100,
      randomWeight: randomWeights[i],
      randomWeightPct: (randomWeights[i] / sumWR) * 100,
      pValue: twoSidedNormalP(z)
    };
  });

  return {
    k,
    studies: studyResults,
    fixed,
    random,
    heterogeneity: {
      q,
      df,
      qPValue,
      iSquared,
      tauSquared
    }
  };
}
