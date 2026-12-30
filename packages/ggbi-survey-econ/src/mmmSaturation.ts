/**
 * Marketing Mix / Hill Saturation Response Curve engine.
 * Fits R(x) = S * x^alpha / (K^alpha + x^alpha) via deterministic grid-seeded
 * damped Gauss-Newton / Levenberg-Marquardt (zero Math.random()).
 */

export interface MmmInputRow {
  spend: number;
  response: number;
  channel?: string | null;
}

export interface MmmCurvePoint {
  spend: number;
  response: number;
  marginalRoi: number;
}

export interface MmmChannelResult {
  channel: string;
  S: number; // saturation ceiling
  K: number; // half-saturation spend
  alpha: number; // Hill shape exponent
  r2: number;
  currentSpend: number;
  currentResponse: number;
  currentMarginalRoi: number;
  currentAvgRoi: number;
  optimalSpend: number | null; // spend where mROI = 1 (if feasible within [0.01*maxX, 5*maxX])
  points: Array<{ spend: number; response: number }>;
  curve: MmmCurvePoint[];
}

export interface MmmSaturationResult {
  channels: MmmChannelResult[];
  maxSpend: number;
  maxResponse: number;
}

export function hillValue(x: number, S: number, K: number, alpha: number): number {
  if (x <= 0 || S <= 0 || K <= 0 || alpha <= 0) return 0;
  const xa = Math.pow(x, alpha);
  const ka = Math.pow(K, alpha);
  return (S * xa) / (ka + xa);
}

export function hillMarginalRoi(x: number, S: number, K: number, alpha: number): number {
  if (x <= 0 || S <= 0 || K <= 0 || alpha <= 0) return 0;
  const xa = Math.pow(x, alpha);
  const ka = Math.pow(K, alpha);
  const denom = (ka + xa) * (ka + xa);
  return (S * alpha * ka * Math.pow(x, alpha - 1)) / denom;
}

function solve3x3(A: number[][], b: number[]): number[] | null {
  const M = A.map((row, i) => [...row, b[i]]);
  for (let i = 0; i < 3; i++) {
    let pivot = i;
    for (let r = i + 1; r < 3; r++) {
      if (Math.abs(M[r][i]) > Math.abs(M[pivot][i])) pivot = r;
    }
    if (Math.abs(M[pivot][i]) < 1e-12) return null;
    if (pivot !== i) {
      const tmp = M[i];
      M[i] = M[pivot];
      M[pivot] = tmp;
    }
    const div = M[i][i];
    for (let c = i; c < 4; c++) M[i][c] /= div;
    for (let r = 0; r < 3; r++) {
      if (r === i) continue;
      const factor = M[r][i];
      for (let c = i; c < 4; c++) M[r][c] -= factor * M[i][c];
    }
  }
  return [M[0][3], M[1][3], M[2][3]];
}

function fitHillChannel(
  channel: string,
  pts: Array<{ spend: number; response: number }>
): MmmChannelResult {
  const n = pts.length;
  const maxX = Math.max(...pts.map((p) => p.spend), 1);
  const maxY = Math.max(...pts.map((p) => p.response), 1);
  const meanY = pts.reduce((acc, p) => acc + p.response, 0) / n;
  const ssTot = pts.reduce((acc, p) => acc + (p.response - meanY) * (p.response - meanY), 0);

  const sse = (S: number, K: number, a: number): number => {
    let sum = 0;
    for (let i = 0; i < n; i++) {
      const d = hillValue(pts[i].spend, S, K, a) - pts[i].response;
      sum += d * d;
    }
    return sum;
  };

  // Deterministic coarse grid search over (S, K, alpha) in positive domain
  let bestS = maxY * 1.25;
  let bestK = maxX * 0.4;
  let bestA = 1.2;
  let bestErr = sse(bestS, bestK, bestA);

  for (const sMult of [0.95, 1.15, 1.4, 1.8, 2.5]) {
    for (const kMult of [0.15, 0.3, 0.5, 0.8, 1.2]) {
      for (const aVal of [0.7, 1.0, 1.4, 2.0, 2.8]) {
        const S = maxY * sMult;
        const K = maxX * kMult;
        const err = sse(S, K, aVal);
        if (err < bestErr) {
          bestErr = err;
          bestS = S;
          bestK = K;
          bestA = aVal;
        }
      }
    }
  }

  // Damped Levenberg-Marquardt refinement in log-parameter space (guarantees S, K, alpha > 0)
  let logS = Math.log(bestS);
  let logK = Math.log(bestK);
  let logA = Math.log(bestA);
  let lambda = 1e-2;
  const eps = 1e-5;

  for (let iter = 0; iter < 60; iter++) {
    const S = Math.exp(logS);
    const K = Math.exp(logK);
    const a = Math.exp(logA);
    const currentErr = sse(S, K, a);

    const JtJ = [
      [0, 0, 0],
      [0, 0, 0],
      [0, 0, 0]
    ];
    const Jtr = [0, 0, 0];

    for (let i = 0; i < n; i++) {
      const x = pts[i].spend;
      const y0 = hillValue(x, S, K, a);
      const r = pts[i].response - y0;
      const j0 = (hillValue(x, Math.exp(logS + eps), K, a) - y0) / eps;
      const j1 = (hillValue(x, S, Math.exp(logK + eps), a) - y0) / eps;
      const j2 = (hillValue(x, S, K, Math.exp(logA + eps)) - y0) / eps;
      const j = [j0, j1, j2];
      for (let p = 0; p < 3; p++) {
        Jtr[p] += j[p] * r;
        for (let q = 0; q < 3; q++) {
          JtJ[p][q] += j[p] * j[q];
        }
      }
    }

    const damped = [
      [JtJ[0][0] * (1 + lambda) + 1e-8, JtJ[0][1], JtJ[0][2]],
      [JtJ[1][0], JtJ[1][1] * (1 + lambda) + 1e-8, JtJ[1][2]],
      [JtJ[2][0], JtJ[2][1], JtJ[2][2] * (1 + lambda) + 1e-8]
    ];
    const step = solve3x3(damped, Jtr);
    if (!step) {
      lambda *= 10;
      continue;
    }

    const nLogS = Math.max(Math.log(maxY * 0.2), Math.min(Math.log(maxY * 20), logS + step[0]));
    const nLogK = Math.max(Math.log(maxX * 0.01), Math.min(Math.log(maxX * 20), logK + step[1]));
    const nLogA = Math.max(Math.log(0.25), Math.min(Math.log(6), logA + step[2]));
    const nextErr = sse(Math.exp(nLogS), Math.exp(nLogK), Math.exp(nLogA));

    if (nextErr < currentErr) {
      logS = nLogS;
      logK = nLogK;
      logA = nLogA;
      lambda = Math.max(1e-7, lambda * 0.3);
      if (Math.abs(currentErr - nextErr) / (currentErr + 1e-12) < 1e-10) {
        break;
      }
    } else {
      lambda = Math.min(1e6, lambda * 5);
    }
  }

  const S = Math.exp(logS);
  const K = Math.exp(logK);
  const alpha = Math.exp(logA);
  const finalErr = sse(S, K, alpha);
  const r2 = ssTot > 0 ? Math.max(0, Math.min(1, 1 - finalErr / ssTot)) : 1;

  const currentSpend = maxX;
  const currentResponse = hillValue(currentSpend, S, K, alpha);
  const currentMarginalRoi = hillMarginalRoi(currentSpend, S, K, alpha);
  const currentAvgRoi = currentSpend > 0 ? currentResponse / currentSpend : 0;

  // Scan for optimal spend where mROI crosses 1.0 downward
  let optimalSpend: number | null = null;
  const loScan = Math.max(1e-4, maxX * 0.02);
  const hiScan = maxX * 3;
  const steps = 200;
  let prevMroi = hillMarginalRoi(loScan, S, K, alpha);
  let prevX = loScan;
  for (let i = 1; i <= steps; i++) {
    const x = loScan + ((hiScan - loScan) * i) / steps;
    const m = hillMarginalRoi(x, S, K, alpha);
    if (prevMroi >= 1 && m <= 1) {
      const t = (prevMroi - 1) / Math.max(1e-12, prevMroi - m);
      optimalSpend = prevX + t * (x - prevX);
      break;
    }
    prevMroi = m;
    prevX = x;
  }

  const curveEnd = maxX * 1.25;
  const curveSteps = 60;
  const curve: MmmCurvePoint[] = [];
  for (let i = 0; i <= curveSteps; i++) {
    const spend = (curveEnd * i) / curveSteps;
    curve.push({
      spend,
      response: hillValue(spend, S, K, alpha),
      marginalRoi: hillMarginalRoi(spend, S, K, alpha)
    });
  }

  return {
    channel,
    S,
    K,
    alpha,
    r2,
    currentSpend,
    currentResponse,
    currentMarginalRoi,
    currentAvgRoi,
    optimalSpend,
    points: pts.slice().sort((a, b) => a.spend - b.spend),
    curve
  };
}

export function computeMmmSaturation(
  rows: readonly MmmInputRow[]
): MmmSaturationResult {
  const clean = rows.filter(
    (r) => Number.isFinite(r.spend) && r.spend >= 0 && Number.isFinite(r.response) && r.response >= 0
  );
  if (clean.length === 0) {
    return { channels: [], maxSpend: 1, maxResponse: 1 };
  }

  const byChannel = new Map<string, Array<{ spend: number; response: number }>>();
  for (const r of clean) {
    const ch = String(r.channel ?? "Overall").trim() || "Overall";
    const list = byChannel.get(ch) ?? [];
    list.push({ spend: r.spend, response: r.response });
    byChannel.set(ch, list);
  }

  const channels: MmmChannelResult[] = [];
  let maxSpend = 0;
  let maxResponse = 0;

  for (const [ch, pts] of byChannel.entries()) {
    if (pts.length < 2) continue;
    const fitted = fitHillChannel(ch, pts);
    channels.push(fitted);
    for (const c of fitted.curve) {
      if (c.spend > maxSpend) maxSpend = c.spend;
      if (c.response > maxResponse) maxResponse = c.response;
    }
    for (const p of fitted.points) {
      if (p.spend > maxSpend) maxSpend = p.spend;
      if (p.response > maxResponse) maxResponse = p.response;
    }
  }

  channels.sort((a, b) => b.currentResponse - a.currentResponse || a.channel.localeCompare(b.channel));
  return {
    channels,
    maxSpend: maxSpend > 0 ? maxSpend : 1,
    maxResponse: maxResponse > 0 ? maxResponse : 1
  };
}
