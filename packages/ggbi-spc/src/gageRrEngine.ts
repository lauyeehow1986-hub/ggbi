/**
 * Workstream B — Crossed Two-Way ANOVA Gage R&R Engine (AIAG MSA 4th Ed. / Minitab / SixSigma::ss.rr)
 * Pure TypeScript, zero network, zero DOM globals, zero Math.random(), zero eval/new Function/WebAssembly.
 */

export interface GageMeasurement {
  part: string;
  operator: string;
  value: number;
}

export type GageRrAiagVerdict = "ACCEPTABLE" | "MARGINAL" | "UNACCEPTABLE";

export interface GageRrDesign {
  parts: number;
  operators: number;
  replicates: number;
  totalMeasurements: number;
}

export interface GageRrAnova {
  ssPart: number;
  ssOperator: number;
  ssInteraction: number;
  ssRepeatability: number;
  fInteraction: number;
  pInteraction: number;
  pooledInteraction: boolean;
}

export interface GageRrVarianceComponents {
  repeatability: number;
  operator: number;
  interaction: number;
  reproducibility: number;
  totalGageRR: number;
  partToPart: number;
  totalVariation: number;
}

export interface GageRrMetrics {
  sdRepeatability: number;
  sdReproducibility: number;
  sdGageRR: number;
  sdPart: number;
  sdTotal: number;
  pctContributionGrr: number;
  pctStudyVarGrr: number;
  pctToleranceGrr: number | null;
  ndc: number;
  aiagVerdict: GageRrAiagVerdict;
}

export interface GageRrResult {
  design: GageRrDesign;
  anova: GageRrAnova;
  varianceComponents: GageRrVarianceComponents;
  metrics: GageRrMetrics;
}

function logGamma(z: number): number {
  const c = [
    76.18009172947146,
    -86.50532032941677,
    24.01409824083091,
    -1.231739572450155,
    0.001208650973866179,
    -0.000005395239384953
  ];
  const x = z;
  let y = z;
  let tmp = x + 5.5;
  tmp -= (x + 0.5) * Math.log(tmp);
  let ser = 1.000000000190015;
  for (let j = 0; j < c.length; j++) ser += c[j] / ++y;
  return -tmp + Math.log((2.5066282746310005 * ser) / x);
}

function betacf(a: number, b: number, x: number): number {
  let c = 1;
  let d = 1 - ((a + b) * x) / (a + 1);
  if (Math.abs(d) < 1e-30) d = 1e-30;
  d = 1 / d;
  let h = d;
  for (let m = 1; m <= 200; m++) {
    const m2 = 2 * m;
    let aa = (m * (b - m) * x) / ((a - 1 + m2) * (a + m2));
    d = 1 + aa * d;
    if (Math.abs(d) < 1e-30) d = 1e-30;
    c = 1 + aa / c;
    if (Math.abs(c) < 1e-30) c = 1e-30;
    d = 1 / d;
    h *= d * c;
    aa = (-(a + m) * (a + b + m) * x) / ((a + m2) * (a + 1 + m2));
    d = 1 + aa * d;
    if (Math.abs(d) < 1e-30) d = 1e-30;
    c = 1 + aa / c;
    if (Math.abs(c) < 1e-30) c = 1e-30;
    d = 1 / d;
    const del = d * c;
    h *= del;
    if (Math.abs(del - 1) < 1e-12) break;
  }
  return h;
}

function fUpperPValue(fStat: number, d1: number, d2: number): number {
  if (fStat <= 0 || d1 <= 0 || d2 <= 0) return 1;
  const x = d2 / (d2 + d1 * fStat);
  const a = d2 / 2;
  const b = d1 / 2;
  const bt = Math.exp(
    logGamma(a + b) - logGamma(a) - logGamma(b) + a * Math.log(x) + b * Math.log(1 - x)
  );
  return x < (a + 1) / (a + b + 2)
    ? (bt * betacf(a, b, x)) / a
    : 1 - (bt * betacf(b, a, 1 - x)) / b;
}

/**
 * Crossed Two-Way ANOVA Gage R&R with automatic Operator×Part interaction pooling,
 * non-negative variance clamping, %Contribution, %StudyVar, %Tolerance, and AIAG ndc verdict.
 */
export function computeCrossedGageRR(
  records: GageMeasurement[],
  alphaInteraction = 0.25,
  tolerance?: number,
  sigmaMultiplier = 6.0
): GageRrResult {
  const parts = Array.from(new Set(records.map((r) => r.part))).sort();
  const operators = Array.from(new Set(records.map((r) => r.operator))).sort();
  const p = parts.length;
  const o = operators.length;
  const N = records.length;
  if (p < 2 || o < 2) {
    throw new Error("Crossed Gage R&R requires at least 2 parts and 2 operators.");
  }

  const r = N / (p * o);
  if (!Number.isInteger(r) || r < 2) {
    throw new Error(
      "Crossed balanced Gage R&R requires >= 2 replicate measurements per (part, operator) cell."
    );
  }

  const grandMean = records.reduce((s, d) => s + d.value, 0) / N;
  const partMeans = new Map<string, number>();
  const opMeans = new Map<string, number>();
  const cellMeans = new Map<string, number>();

  for (const part of parts) {
    const vals = records.filter((d) => d.part === part).map((d) => d.value);
    partMeans.set(part, vals.reduce((a, b) => a + b, 0) / vals.length);
  }
  for (const op of operators) {
    const vals = records.filter((d) => d.operator === op).map((d) => d.value);
    opMeans.set(op, vals.reduce((a, b) => a + b, 0) / vals.length);
  }
  for (const part of parts) {
    for (const op of operators) {
      const vals = records
        .filter((d) => d.part === part && d.operator === op)
        .map((d) => d.value);
      cellMeans.set(`${part}||${op}`, vals.reduce((a, b) => a + b, 0) / vals.length);
    }
  }

  let ssPart = 0;
  for (const part of parts) ssPart += o * r * (partMeans.get(part)! - grandMean) ** 2;
  let ssOp = 0;
  for (const op of operators) ssOp += p * r * (opMeans.get(op)! - grandMean) ** 2;
  let ssInt = 0;
  for (const part of parts) {
    for (const op of operators) {
      const mCell = cellMeans.get(`${part}||${op}`)!;
      ssInt += r * (mCell - partMeans.get(part)! - opMeans.get(op)! + grandMean) ** 2;
    }
  }
  let ssEquip = 0;
  for (const d of records) {
    const mCell = cellMeans.get(`${d.part}||${d.operator}`)!;
    ssEquip += (d.value - mCell) ** 2;
  }

  const dfPart = p - 1;
  const dfOp = o - 1;
  const dfInt = (p - 1) * (o - 1);
  const dfEquip = p * o * (r - 1);

  const msPart = ssPart / dfPart;
  const msOp = ssOp / dfOp;
  const msInt = ssInt / dfInt;
  const msEquip = ssEquip / dfEquip;

  const fInt = msInt / Math.max(msEquip, 1e-15);
  const pInt = fUpperPValue(fInt, dfInt, dfEquip);
  const pooledInteraction = pInt > alphaInteraction;

  let varRepeat: number;
  let varOp: number;
  let varInt: number;
  let varPart: number;
  if (pooledInteraction) {
    const msPooled = (ssInt + ssEquip) / (dfInt + dfEquip);
    varRepeat = msPooled;
    varInt = 0;
    varOp = Math.max(0, (msOp - msPooled) / (p * r));
    varPart = Math.max(0, (msPart - msPooled) / (o * r));
  } else {
    varRepeat = msEquip;
    varInt = Math.max(0, (msInt - msEquip) / r);
    varOp = Math.max(0, (msOp - msInt) / (p * r));
    varPart = Math.max(0, (msPart - msInt) / (o * r));
  }

  const varReprod = varOp + varInt;
  const varGrr = varRepeat + varReprod;
  const varTotal = varGrr + varPart;

  const sdRepeat = Math.sqrt(varRepeat);
  const sdReprod = Math.sqrt(varReprod);
  const sdGrr = Math.sqrt(varGrr);
  const sdPart = Math.sqrt(varPart);
  const sdTotal = Math.sqrt(Math.max(varTotal, 1e-15));

  const pctContributionGrr = (varGrr / Math.max(varTotal, 1e-15)) * 100;
  const pctStudyVarGrr = (sdGrr / sdTotal) * 100;
  const pctToleranceGrr =
    tolerance && tolerance > 0 ? ((sigmaMultiplier * sdGrr) / tolerance) * 100 : null;
  const ndc = Math.max(1, Math.floor((Math.SQRT2 * sdPart) / Math.max(sdGrr, 1e-12)));

  let aiagVerdict: GageRrAiagVerdict = "ACCEPTABLE";
  if (pctStudyVarGrr > 30 || ndc < 5) aiagVerdict = "UNACCEPTABLE";
  else if (pctStudyVarGrr >= 10) aiagVerdict = "MARGINAL";

  return {
    design: { parts: p, operators: o, replicates: r, totalMeasurements: N },
    anova: {
      ssPart: Number(ssPart.toFixed(6)),
      ssOperator: Number(ssOp.toFixed(6)),
      ssInteraction: Number(ssInt.toFixed(6)),
      ssRepeatability: Number(ssEquip.toFixed(6)),
      fInteraction: Number(fInt.toFixed(6)),
      pInteraction: Number(pInt.toFixed(6)),
      pooledInteraction
    },
    varianceComponents: {
      repeatability: Number(varRepeat.toFixed(6)),
      operator: Number(varOp.toFixed(6)),
      interaction: Number(varInt.toFixed(6)),
      reproducibility: Number(varReprod.toFixed(6)),
      totalGageRR: Number(varGrr.toFixed(6)),
      partToPart: Number(varPart.toFixed(6)),
      totalVariation: Number(varTotal.toFixed(6))
    },
    metrics: {
      sdRepeatability: Number(sdRepeat.toFixed(6)),
      sdReproducibility: Number(sdReprod.toFixed(6)),
      sdGageRR: Number(sdGrr.toFixed(6)),
      sdPart: Number(sdPart.toFixed(6)),
      sdTotal: Number(sdTotal.toFixed(6)),
      pctContributionGrr: Number(pctContributionGrr.toFixed(2)),
      pctStudyVarGrr: Number(pctStudyVarGrr.toFixed(2)),
      pctToleranceGrr: pctToleranceGrr === null ? null : Number(pctToleranceGrr.toFixed(2)),
      ndc,
      aiagVerdict
    }
  };
}
