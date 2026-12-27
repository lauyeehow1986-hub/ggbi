/**
 * Workstream B — Normal & Non-Normal Process Capability Oracle (NIST 6.1.6 / ISO 7870)
 */

import { normalCdf } from "../clinical/clinicalStats";

const D2_2 = 1.1283791670955126;

function quantileSorted(sorted: number[], q: number): number {
  const n = sorted.length;
  if (n === 0) return 0;
  if (n === 1) return sorted[0];
  const pos = q * (n - 1);
  const lo = Math.floor(pos);
  const hi = Math.ceil(pos);
  const frac = pos - lo;
  return sorted[lo] * (1 - frac) + sorted[hi] * frac;
}

export function computeNormalCapability(values: number[], lsl: number, usl: number, target?: number) {
  const n = values.length;
  if (n < 2) throw new Error("Capability analysis requires at least 2 observations.");
  if (usl <= lsl) throw new Error("USL must be strictly greater than LSL.");

  const mean = values.reduce((a, b) => a + b, 0) / n;
  const sOverall = Math.sqrt(values.reduce((acc, x) => acc + (x - mean) ** 2, 0) / (n - 1));
  let mrSum = 0;
  for (let i = 1; i < n; i++) mrSum += Math.abs(values[i] - values[i - 1]);
  const sWithin = Math.max(mrSum / (n - 1) / D2_2, 1e-12);
  const T = target ?? (usl + lsl) / 2;

  const cp = (usl - lsl) / (6 * sWithin);
  const cpu = (usl - mean) / (3 * sWithin);
  const cpl = (mean - lsl) / (3 * sWithin);
  const cpk = Math.min(cpu, cpl);
  const cpm = (usl - lsl) / (6 * Math.sqrt(sWithin ** 2 + (mean - T) ** 2));

  const pp = (usl - lsl) / (6 * Math.max(sOverall, 1e-12));
  const ppk = Math.min((usl - mean) / (3 * Math.max(sOverall, 1e-12)), (mean - lsl) / (3 * Math.max(sOverall, 1e-12)));

  const pBelow = normalCdf((lsl - mean) / Math.max(sOverall, 1e-12));
  const pAbove = 1 - normalCdf((usl - mean) / Math.max(sOverall, 1e-12));
  const expectedPpm = (pBelow + pAbove) * 1e6;

  return {
    n,
    mean: Number(mean.toFixed(6)),
    sigmaWithin: Number(sWithin.toFixed(6)),
    sigmaOverall: Number(sOverall.toFixed(6)),
    lsl,
    usl,
    target: T,
    cp: Number(cp.toFixed(6)),
    cpk: Number(cpk.toFixed(6)),
    cpm: Number(cpm.toFixed(6)),
    pp: Number(pp.toFixed(6)),
    ppk: Number(ppk.toFixed(6)),
    expectedPpmOverall: Number(expectedPpm.toFixed(2)),
    instabilityWarning:
      ppk < 0.85 * cpk
        ? "Ppk is materially below Cpk (< 85%): inspect SPC control chart for special causes or multi-stream stratification before trusting capability."
        : "Process short-term and long-term variation are aligned."
  };
}

function boxCoxTransformVal(y: number, lambda: number): number {
  if (Math.abs(lambda) < 1e-8) return Math.log(y);
  return (Math.pow(y, lambda) - 1) / lambda;
}

export function computeNonNormalCapability(values: number[], lsl: number, usl: number, target?: number) {
  const n = values.length;
  const sorted = [...values].sort((a, b) => a - b);
  const T = target ?? (usl + lsl) / 2;

  const p00135 = quantileSorted(sorted, 0.00135);
  const p50 = quantileSorted(sorted, 0.5);
  const p99865 = quantileSorted(sorted, 0.99865);
  const span = Math.max(p99865 - p00135, 1e-12);
  const cnp = (usl - lsl) / span;
  const cnpk = Math.min(
    (usl - p50) / Math.max(p99865 - p50, 1e-12),
    (p50 - lsl) / Math.max(p50 - p00135, 1e-12)
  );
  const cnpm = (usl - lsl) / (6 * Math.sqrt((span / 6) ** 2 + (p50 - T) ** 2));

  const minAll = Math.min(sorted[0], lsl, usl);
  const offset = minAll <= 0 ? Math.abs(minAll) + 1e-3 : 0;
  const shifted = values.map((v) => v + offset);
  const sumLogY = shifted.reduce((acc, v) => acc + Math.log(v), 0);

  let bestLambda = 1.0;
  let bestLogLik = -Infinity;
  for (let step = -60; step <= 60; step++) {
    const lam = Number((step * 0.05).toFixed(2));
    const yt = shifted.map((v) => boxCoxTransformVal(v, lam));
    const m = yt.reduce((a, b) => a + b, 0) / n;
    const v = yt.reduce((acc, x) => acc + (x - m) ** 2, 0) / n;
    const ll = -0.5 * n * Math.log(Math.max(v, 1e-15)) + (lam - 1) * sumLogY;
    if (ll > bestLogLik) {
      bestLogLik = ll;
      bestLambda = lam;
    }
  }

  const transformed = shifted.map((v) => boxCoxTransformVal(v, bestLambda));
  let lslT = boxCoxTransformVal(lsl + offset, bestLambda);
  let uslT = boxCoxTransformVal(usl + offset, bestLambda);
  const targetT = boxCoxTransformVal(T + offset, bestLambda);
  let boundsSwapped = false;
  if (lslT > uslT) {
    [lslT, uslT] = [uslT, lslT];
    boundsSwapped = true;
  }

  const boxCoxCap = computeNormalCapability(transformed, lslT, uslT, targetT);

  return {
    n,
    clementsPercentile: {
      p00135: Number(p00135.toFixed(6)),
      median: Number(p50.toFixed(6)),
      p99865: Number(p99865.toFixed(6)),
      cnp: Number(cnp.toFixed(6)),
      cnpk: Number(cnpk.toFixed(6)),
      cnpm: Number(cnpm.toFixed(6))
    },
    boxCox: {
      optimalLambda: bestLambda,
      positiveOffsetApplied: Number(offset.toFixed(6)),
      negativeLambdaBoundsSwapped: boundsSwapped,
      transformedCp: boxCoxCap.cp,
      transformedCpk: boxCoxCap.cpk,
      transformedPp: boxCoxCap.pp,
      transformedPpk: boxCoxCap.ppk
    }
  };
}
