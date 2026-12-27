export interface FunnelPointInput {
  id: string;
  numerator: number;
  denominator: number;
}

export function computeSpiegelhalterFunnel(
  points: FunnelPointInput[],
  mode: "binomial" | "poisson_smr" = "binomial",
  adjustOverdispersion = false
) {
  const sumNum = points.reduce((s, p) => s + p.numerator, 0);
  const sumDen = points.reduce((s, p) => s + p.denominator, 0);
  const target = mode === "binomial" ? sumNum / Math.max(sumDen, 1e-12) : 1.0;

  const zRaw = points.map((p) => {
    const rate = p.numerator / Math.max(p.denominator, 1e-12);
    const se =
      mode === "binomial"
        ? Math.sqrt((target * (1 - target)) / Math.max(p.denominator, 1e-12))
        : 1 / Math.sqrt(Math.max(p.denominator, 1e-12));
    return (rate - target) / Math.max(se, 1e-12);
  });

  // Winsorize 10% tails (5% each side) for Spiegelhalter overdispersion phi
  const sortedZ = [...zRaw].sort((a, b) => a - b);
  const loIdx = Math.floor(sortedZ.length * 0.05);
  const hiIdx = Math.max(loIdx, Math.ceil(sortedZ.length * 0.95) - 1);
  const loVal = sortedZ[loIdx] ?? -3;
  const hiVal = sortedZ[hiIdx] ?? 3;
  const winsorSq = zRaw.reduce((acc, z) => {
    const w = Math.min(Math.max(z, loVal), hiVal);
    return acc + w * w;
  }, 0);
  const phi = Math.max(1.0, winsorSq / Math.max(points.length, 1));
  const inflation = adjustOverdispersion ? Math.sqrt(phi) : 1.0;

  const z95 = 1.959963984540054;
  const z998 = 3.090232306167813;

  const evaluated = points.map((p) => {
    const rate = p.numerator / Math.max(p.denominator, 1e-12);
    const se =
      mode === "binomial"
        ? Math.sqrt((target * (1 - target)) / Math.max(p.denominator, 1e-12)) * inflation
        : (1 / Math.sqrt(Math.max(p.denominator, 1e-12))) * inflation;
    const clamp = (v: number) => (mode === "binomial" ? Math.min(1, Math.max(0, v)) : Math.max(0, v));
    const lower95 = clamp(target - z95 * se);
    const upper95 = clamp(target + z95 * se);
    const lower998 = clamp(target - z998 * se);
    const upper998 = clamp(target + z998 * se);
    let status: "in-control" | "warning-95" | "alarm-99.8" = "in-control";
    if (rate < lower998 || rate > upper998) status = "alarm-99.8";
    else if (rate < lower95 || rate > upper95) status = "warning-95";
    return {
      id: p.id,
      denominator: p.denominator,
      rate: Number(rate.toFixed(6)),
      se: Number(se.toFixed(6)),
      lower95: Number(lower95.toFixed(6)),
      upper95: Number(upper95.toFixed(6)),
      lower998: Number(lower998.toFixed(6)),
      upper998: Number(upper998.toFixed(6)),
      status
    };
  });

  return {
    mode,
    target: Number(target.toFixed(6)),
    overdispersionPhi: Number(phi.toFixed(6)),
    adjusted: adjustOverdispersion,
    points: evaluated
  };
}

export function computeKaplanMeier(records: Array<{ time: number; event: 0 | 1 }>) {
  const sorted = [...records].sort((a, b) => a.time - b.time);
  const uniqueEventTimes = Array.from(
    new Set(sorted.filter((r) => r.event === 1).map((r) => r.time))
  ).sort((a, b) => a - b);

  let survival = 1.0;
  let greenwoodSum = 0.0;
  const curve: Array<{
    time: number;
    nRisk: number;
    nEvents: number;
    survival: number;
    se: number;
    ciLower95: number;
    ciUpper95: number;
  }> = [{ time: 0, nRisk: sorted.length, nEvents: 0, survival: 1, se: 0, ciLower95: 1, ciUpper95: 1 }];

  for (const t of uniqueEventTimes) {
    const nRisk = sorted.filter((r) => r.time >= t).length;
    const nEvents = sorted.filter((r) => r.time === t && r.event === 1).length;
    if (nRisk === 0) break;
    survival *= 1 - nEvents / nRisk;
    if (nRisk > nEvents) {
      greenwoodSum += nEvents / (nRisk * (nRisk - nEvents));
    }
    const se = survival * Math.sqrt(greenwoodSum);
    let ciLower95 = Math.max(0, survival - 1.959964 * se);
    let ciUpper95 = Math.min(1, survival + 1.959964 * se);
    if (survival > 0 && survival < 1 && greenwoodSum > 0) {
      const sigmaLL = Math.sqrt(greenwoodSum) / Math.abs(Math.log(survival));
      ciLower95 = Math.pow(survival, Math.exp(1.959964 * sigmaLL));
      ciUpper95 = Math.pow(survival, Math.exp(-1.959964 * sigmaLL));
    }
    curve.push({
      time: t,
      nRisk,
      nEvents,
      survival: Number(survival.toFixed(6)),
      se: Number(se.toFixed(6)),
      ciLower95: Number(ciLower95.toFixed(6)),
      ciUpper95: Number(ciUpper95.toFixed(6))
    });
  }
  return { nTotal: sorted.length, totalEvents: sorted.filter((r) => r.event === 1).length, curve };
}

export function computeBlandAltman(methodA: number[], methodB: number[]) {
  const n = Math.min(methodA.length, methodB.length);
  const diffs: number[] = [];
  const means: number[] = [];
  for (let i = 0; i < n; i++) {
    means.push((methodA[i] + methodB[i]) / 2);
    diffs.push(methodA[i] - methodB[i]);
  }
  const bias = diffs.reduce((a, b) => a + b, 0) / Math.max(n, 1);
  const variance = diffs.reduce((acc, d) => acc + (d - bias) ** 2, 0) / Math.max(n - 1, 1);
  const sd = Math.sqrt(variance);
  const upperLoA = bias + 1.96 * sd;
  const lowerLoA = bias - 1.96 * sd;
  const seBias = sd / Math.sqrt(Math.max(n, 1));
  const seLoA = sd * Math.sqrt(3 / Math.max(n, 1));
  return {
    n,
    bias: Number(bias.toFixed(6)),
    sd: Number(sd.toFixed(6)),
    lowerLoA: Number(lowerLoA.toFixed(6)),
    upperLoA: Number(upperLoA.toFixed(6)),
    seBias: Number(seBias.toFixed(6)),
    seLoA: Number(seLoA.toFixed(6))
  };
}

export function computeKdeNrd0(values: number[], gridSize = 64) {
  const sorted = [...values].sort((a, b) => a - b);
  const n = sorted.length;
  const mean = sorted.reduce((a, b) => a + b, 0) / Math.max(n, 1);
  const sd = Math.sqrt(sorted.reduce((a, x) => a + (x - mean) ** 2, 0) / Math.max(n - 1, 1));
  const quantileType7 = (p: number) => {
    if (n === 0) return mean;
    const idx = p * (n - 1);
    const loIdx = Math.floor(idx);
    const hiIdx = Math.ceil(idx);
    const frac = idx - loIdx;
    return sorted[loIdx] + (sorted[hiIdx] - sorted[loIdx]) * frac;
  };
  const q25 = quantileType7(0.25);
  const q75 = quantileType7(0.75);
  const iqr = q75 - q25;
  const lo = Math.min(sd, iqr / 1.34) || sd || 1;
  const bandwidth = 0.9 * lo * Math.pow(Math.max(n, 1), -0.2);

  const minX = (sorted[0] ?? 0) - 3 * bandwidth;
  const maxX = (sorted[n - 1] ?? 1) + 3 * bandwidth;
  const step = (maxX - minX) / Math.max(gridSize - 1, 1);
  const invSqrt2Pi = 1 / Math.sqrt(2 * Math.PI);

  const points: Array<{ x: number; density: number }> = [];
  let integral = 0;
  for (let i = 0; i < gridSize; i++) {
    const x = minX + i * step;
    let sum = 0;
    for (let j = 0; j < n; j++) {
      const u = (x - sorted[j]) / bandwidth;
      sum += invSqrt2Pi * Math.exp(-0.5 * u * u);
    }
    const density = sum / (Math.max(n, 1) * bandwidth);
    points.push({ x: Number(x.toFixed(5)), density: Number(density.toFixed(6)) });
    if (i > 0) integral += 0.5 * (points[i - 1].density + density) * step;
  }
  return {
    n,
    bandwidth: Number(bandwidth.toFixed(6)),
    trapezoidIntegral: Number(integral.toFixed(5)),
    points
  };
}
