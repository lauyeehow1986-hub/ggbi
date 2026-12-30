/**
 * Event Study / Difference-in-Differences (DiD) engine.
 * Computes 95% CIs, joint pre-trend Wald chi-square p-value, and post-treatment ATT.
 */

export interface EventStudyInputRow {
  t: number;
  estimate: number;
  se?: number | null;
  group?: string | null;
}

export interface EventStudyPoint {
  t: number;
  estimate: number;
  se: number;
  ciLower: number;
  ciUpper: number;
  isReference: boolean;
  isPost: boolean;
  significant: boolean;
  group: string;
}

export interface EventStudyResult {
  points: EventStudyPoint[];
  refPeriod: number;
  preTrendChi2: number;
  preTrendDf: number;
  preTrendPValue: number;
  preTrendPass: boolean; // p >= 0.05
  postAtt: number;
  postAttSe: number;
  postAttCiLower: number;
  postAttCiUpper: number;
  postAttPValue: number;
}

const Z_95 = 1.959963984540054;

function erf(x: number): number {
  const sign = x < 0 ? -1 : 1;
  const ax = Math.abs(x);
  const t = 1 / (1 + 0.3275911 * ax);
  const y =
    1 -
    (((((1.061405429 * t - 1.453152027) * t + 1.421413741) * t - 0.284496736) * t +
      0.254829592) *
      t) *
      Math.exp(-ax * ax);
  return sign * y;
}

function normalTwoSidedP(z: number): number {
  if (!Number.isFinite(z)) return 1;
  return Math.max(0, Math.min(1, 1 - erf(Math.abs(z) / Math.SQRT2)));
}

function logGamma(x: number): number {
  const coeffs = [
    0.99999999999980993, 676.5203681218851, -1259.1392167224028, 771.32342877765313,
    -176.61502916214059, 12.507343278686905, -0.13857109526572012, 9.9843695780195716e-6,
    1.5056327351493116e-7
  ];
  if (x < 0.5) {
    return Math.log(Math.PI / Math.abs(Math.sin(Math.PI * x))) - logGamma(1 - x);
  }
  const s = x - 1;
  let sum = coeffs[0];
  for (let i = 1; i < coeffs.length; i++) sum += coeffs[i] / (s + i);
  const t = s + 7.5;
  return 0.5 * Math.log(2 * Math.PI) + (s + 0.5) * Math.log(t) - t + Math.log(sum);
}

function chiSquareUpperP(x: number, df: number): number {
  if (!Number.isFinite(x) || !Number.isFinite(df) || df <= 0) return 1;
  if (x <= 0) return 1;
  const a = df * 0.5;
  const z = x * 0.5;
  if (z < a + 1) {
    let ap = a;
    let term = 1 / a;
    let sum = term;
    for (let n = 1; n <= 400; n++) {
      ap += 1;
      term *= z / ap;
      sum += term;
      if (Math.abs(term) <= Math.abs(sum) * 1e-13) break;
    }
    const p = sum * Math.exp(-z + a * Math.log(z) - logGamma(a));
    return Math.max(0, Math.min(1, 1 - p));
  }
  let b = z + 1 - a;
  let c = 1 / 1e-30;
  let d = 1 / b;
  let h = d;
  for (let i = 1; i <= 400; i++) {
    const an = -i * (i - a);
    b += 2;
    d = an * d + b;
    if (Math.abs(d) < 1e-30) d = 1e-30;
    c = b + an / c;
    if (Math.abs(c) < 1e-30) c = 1e-30;
    d = 1 / d;
    const del = d * c;
    h *= del;
    if (Math.abs(del - 1) < 1e-13) break;
  }
  return Math.max(0, Math.min(1, Math.exp(-z + a * Math.log(z) - logGamma(a)) * h));
}

export function computeEventStudyDid(
  rows: readonly EventStudyInputRow[],
  options: { refPeriod?: number } = {}
): EventStudyResult {
  const refPeriod = Number.isFinite(options.refPeriod) ? (options.refPeriod as number) : -1;
  const clean = rows.filter((r) => Number.isFinite(r.t) && Number.isFinite(r.estimate));
  if (clean.length === 0) {
    return {
      points: [],
      refPeriod,
      preTrendChi2: 0,
      preTrendDf: 0,
      preTrendPValue: 1,
      preTrendPass: true,
      postAtt: 0,
      postAttSe: 0,
      postAttCiLower: 0,
      postAttCiUpper: 0,
      postAttPValue: 1
    };
  }

  // Group by (group, t) so raw repeated rows collapse to mean + sample SE
  const buckets = new Map<string, { group: string; t: number; vals: number[]; ses: number[] }>();
  for (const r of clean) {
    const group = String(r.group ?? "Overall").trim() || "Overall";
    const k = `${group}\u0000${r.t}`;
    let b = buckets.get(k);
    if (!b) {
      b = { group, t: r.t, vals: [], ses: [] };
      buckets.set(k, b);
    }
    b.vals.push(r.estimate);
    if (typeof r.se === "number" && Number.isFinite(r.se) && r.se >= 0) {
      b.ses.push(r.se);
    }
  }

  // If raw observations had no explicit SEs and reference period exists, normalize by reference mean
  const allMissingSe = Array.from(buckets.values()).every((b) => b.ses.length === 0);
  const refMeans = new Map<string, number>();
  if (allMissingSe) {
    for (const b of buckets.values()) {
      if (b.t === refPeriod) {
        const mean = b.vals.reduce((acc, v) => acc + v, 0) / b.vals.length;
        refMeans.set(b.group, mean);
      }
    }
  }

  const points: EventStudyPoint[] = [];
  for (const b of buckets.values()) {
    const rawMean = b.vals.reduce((acc, v) => acc + v, 0) / b.vals.length;
    const isRef = b.t === refPeriod;
    const estimate =
      allMissingSe && refMeans.has(b.group) ? rawMean - (refMeans.get(b.group) ?? 0) : rawMean;

    let se = 0;
    if (b.ses.length > 0) {
      se = b.ses.reduce((acc, v) => acc + v, 0) / b.ses.length;
    } else if (b.vals.length > 1) {
      const m = rawMean;
      const variance = b.vals.reduce((acc, v) => acc + (v - m) * (v - m), 0) / (b.vals.length - 1);
      se = Math.sqrt(variance / b.vals.length);
    }
    if (isRef) {
      se = 0;
    }
    const ciLower = estimate - Z_95 * se;
    const ciUpper = estimate + Z_95 * se;
    const significant = !isRef && se > 0 && (ciLower > 0 || ciUpper < 0);

    points.push({
      t: b.t,
      estimate: isRef && allMissingSe && refMeans.has(b.group) ? 0 : estimate,
      se,
      ciLower: isRef && allMissingSe && refMeans.has(b.group) ? 0 : ciLower,
      ciUpper: isRef && allMissingSe && refMeans.has(b.group) ? 0 : ciUpper,
      isReference: isRef,
      isPost: b.t >= 0,
      significant,
      group: b.group
    });
  }

  points.sort((a, b) => a.group.localeCompare(b.group) || a.t - b.t);

  // Use primary group (first alphabetically) for summary pre-trend & post-ATT badges
  const primaryGroup = points[0].group;
  const primaryPts = points.filter((p) => p.group === primaryGroup);

  const prePts = primaryPts.filter((p) => p.t < 0 && !p.isReference && p.se > 0);
  const preTrendChi2 = prePts.reduce((acc, p) => acc + Math.pow(p.estimate / p.se, 2), 0);
  const preTrendDf = prePts.length;
  const preTrendPValue = preTrendDf > 0 ? chiSquareUpperP(preTrendChi2, preTrendDf) : 1;

  const postPts = primaryPts.filter((p) => p.t >= 0);
  const postAtt =
    postPts.length > 0 ? postPts.reduce((acc, p) => acc + p.estimate, 0) / postPts.length : 0;
  const postAttSe =
    postPts.length > 0
      ? Math.sqrt(postPts.reduce((acc, p) => acc + p.se * p.se, 0)) / postPts.length
      : 0;
  const postAttCiLower = postAtt - Z_95 * postAttSe;
  const postAttCiUpper = postAtt + Z_95 * postAttSe;
  const postAttPValue = postAttSe > 0 ? normalTwoSidedP(postAtt / postAttSe) : 1;

  return {
    points,
    refPeriod,
    preTrendChi2,
    preTrendDf,
    preTrendPValue,
    preTrendPass: preTrendPValue >= 0.05,
    postAtt,
    postAttSe,
    postAttCiLower,
    postAttCiUpper,
    postAttPValue
  };
}
