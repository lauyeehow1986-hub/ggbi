/**
 * Pure TypeScript, zero-dependency, CSP-safe Actuarial Chain-Ladder & Mack (1993) Loss Reserving engine.
 */

export interface LossTriangleCell {
  origin: string | number;
  dev: string | number;
  value: number | null | undefined;
}

export interface ChainLadderOptions {
  /** Whether cell values represent cumulative or incremental claims. Default "cumulative". */
  inputType?: "cumulative" | "incremental";
  /** Optional tail development factor applied beyond the last observed development column. Default 1.0. */
  tailFactor?: number;
}

export interface ChainLadderOriginSummary {
  origin: string;
  latestDevIndex: number;
  latestDev: string;
  latestPaid: number;
  ultimate: number;
  ibnr: number;
  mackVariance: number;
  mackStdError: number;
  /** Coefficient of variation (mackStdError / ibnr), or 0 when ibnr <= 0. */
  cv: number;
}

export interface ChainLadderResult {
  origins: string[];
  developments: string[];
  inputType: "cumulative" | "incremental";
  observedMatrix: Array<Array<number | null>>;
  completedMatrix: Array<Array<number | null>>;
  isProjected: boolean[][];
  /** Volume-weighted age-to-age link ratios f_j (length = developments.length - 1). */
  linkRatios: number[];
  /** Cumulative development factors to ultimate (length = developments.length). */
  cumulativeFactors: number[];
  /** Mack (1993) variance factors sigma_j^2 (length = developments.length - 1). */
  mackSigmaSq: number[];
  originSummaries: ChainLadderOriginSummary[];
  totalLatestPaid: number;
  totalUltimate: number;
  totalIbnr: number;
  totalMackVariance: number;
  totalMackStdError: number;
  tailFactor: number;
  warnings: string[];
}

function isFiniteNum(v: unknown): v is number {
  return typeof v === "number" && Number.isFinite(v);
}

function compareLabels(a: string, b: string): number {
  const na = Number(a);
  const nb = Number(b);
  if (a.trim() !== "" && b.trim() !== "" && Number.isFinite(na) && Number.isFinite(nb)) {
    return na - nb;
  }
  return a.localeCompare(b);
}

/**
 * Compute volume-weighted Chain-Ladder reserves, IBNR, and Mack (1993) standard errors.
 */
export function computeChainLadder(
  cells: ReadonlyArray<LossTriangleCell>,
  opts: ChainLadderOptions = {}
): ChainLadderResult {
  const inputType = opts.inputType ?? "cumulative";
  const tailFactor = isFiniteNum(opts.tailFactor) && opts.tailFactor > 0 ? opts.tailFactor : 1.0;
  const warnings: string[] = [];

  if (!cells || cells.length === 0) {
    warnings.push("No loss triangle cells provided.");
    return {
      origins: [],
      developments: [],
      inputType,
      observedMatrix: [],
      completedMatrix: [],
      isProjected: [],
      linkRatios: [],
      cumulativeFactors: [],
      mackSigmaSq: [],
      originSummaries: [],
      totalLatestPaid: 0,
      totalUltimate: 0,
      totalIbnr: 0,
      totalMackVariance: 0,
      totalMackStdError: 0,
      tailFactor,
      warnings
    };
  }

  const originSet = new Set<string>();
  const devSet = new Set<string>();
  for (const cell of cells) {
    if (!cell) continue;
    originSet.add(String(cell.origin));
    devSet.add(String(cell.dev));
  }

  const origins = [...originSet].sort(compareLabels);
  const developments = [...devSet].sort(compareLabels);
  const nOrig = origins.length;
  const nDev = developments.length;

  const origIdx = new Map<string, number>();
  origins.forEach((o, i) => origIdx.set(o, i));
  const devIdx = new Map<string, number>();
  developments.forEach((d, j) => devIdx.set(d, j));

  const rawMatrix: Array<Array<number | null>> = Array.from({ length: nOrig }, () =>
    new Array<number | null>(nDev).fill(null)
  );

  for (const cell of cells) {
    if (!cell) continue;
    const i = origIdx.get(String(cell.origin));
    const j = devIdx.get(String(cell.dev));
    if (i === undefined || j === undefined) continue;
    if (isFiniteNum(cell.value)) {
      rawMatrix[i][j] = (rawMatrix[i][j] ?? 0) + cell.value;
    }
  }

  // Convert incremental triangle to cumulative if requested
  const observedMatrix: Array<Array<number | null>> = Array.from({ length: nOrig }, () =>
    new Array<number | null>(nDev).fill(null)
  );
  if (inputType === "incremental") {
    for (let i = 0; i < nOrig; i++) {
      let running = 0;
      let started = false;
      for (let j = 0; j < nDev; j++) {
        const v = rawMatrix[i][j];
        if (v !== null) {
          started = true;
          running += v;
          observedMatrix[i][j] = running;
        } else if (started) {
          observedMatrix[i][j] = null;
        }
      }
    }
  } else {
    for (let i = 0; i < nOrig; i++) {
      for (let j = 0; j < nDev; j++) {
        observedMatrix[i][j] = rawMatrix[i][j];
      }
    }
  }

  if (nDev <= 1) {
    warnings.push("Triangle has only one development period; no age-to-age link ratios computed.");
    const completedMatrix = observedMatrix.map((row) => [...row]);
    const isProjected = observedMatrix.map((row) => row.map(() => false));
    const originSummaries: ChainLadderOriginSummary[] = origins.map((origin, i) => {
      const latest = observedMatrix[i][0] ?? 0;
      const ultimate = latest * tailFactor;
      return {
        origin,
        latestDevIndex: 0,
        latestDev: developments[0],
        latestPaid: latest,
        ultimate,
        ibnr: ultimate - latest,
        mackVariance: 0,
        mackStdError: 0,
        cv: 0
      };
    });
    const totalLatestPaid = originSummaries.reduce((s, r) => s + r.latestPaid, 0);
    const totalUltimate = originSummaries.reduce((s, r) => s + r.ultimate, 0);
    return {
      origins,
      developments,
      inputType,
      observedMatrix,
      completedMatrix,
      isProjected,
      linkRatios: [],
      cumulativeFactors: [tailFactor],
      mackSigmaSq: [],
      originSummaries,
      totalLatestPaid,
      totalUltimate,
      totalIbnr: totalUltimate - totalLatestPaid,
      totalMackVariance: 0,
      totalMackStdError: 0,
      tailFactor,
      warnings
    };
  }

  // Volume-weighted age-to-age development factors f_j and denominators sumC_j
  const linkRatios = new Array<number>(nDev - 1).fill(1);
  const sumCurrArr = new Array<number>(nDev - 1).fill(0);
  const pairIndices: number[][] = Array.from({ length: nDev - 1 }, () => []);

  for (let j = 0; j < nDev - 1; j++) {
    let sumCurr = 0;
    let sumNext = 0;
    for (let i = 0; i < nOrig; i++) {
      const curr = observedMatrix[i][j];
      const next = observedMatrix[i][j + 1];
      if (curr !== null && next !== null && curr > 0) {
        sumCurr += curr;
        sumNext += next;
        pairIndices[j].push(i);
      }
    }
    sumCurrArr[j] = sumCurr;
    if (sumCurr > 0) {
      linkRatios[j] = sumNext / sumCurr;
    } else {
      linkRatios[j] = 1;
      warnings.push(
        `No valid positive pairs for development transition ${developments[j]} -> ${developments[j + 1]}; defaulted link ratio to 1.0.`
      );
    }
  }

  // Cumulative development factors (CDF) to ultimate
  const cumulativeFactors = new Array<number>(nDev).fill(tailFactor);
  for (let j = nDev - 2; j >= 0; j--) {
    cumulativeFactors[j] = cumulativeFactors[j + 1] * linkRatios[j];
  }

  // Mack (1993) variance parameters sigma_j^2
  const mackSigmaSq = new Array<number>(nDev - 1).fill(0);
  for (let j = 0; j < nDev - 1; j++) {
    const pairs = pairIndices[j];
    if (pairs.length >= 2) {
      const f = linkRatios[j];
      let sumWeightedSq = 0;
      for (const i of pairs) {
        const curr = observedMatrix[i][j]!;
        const next = observedMatrix[i][j + 1]!;
        const ratio = next / curr;
        const diff = ratio - f;
        sumWeightedSq += curr * diff * diff;
      }
      mackSigmaSq[j] = sumWeightedSq / (pairs.length - 1);
    }
  }

  // Standard Mack (1993) extrapolation for the final transition when only 1 pair exists
  if (nDev >= 3 && pairIndices[nDev - 2].length < 2) {
    const s1 = mackSigmaSq[nDev - 3];
    const s2 = mackSigmaSq[nDev - 4] ?? 0;
    if (nDev >= 4 && s2 > 1e-18) {
      mackSigmaSq[nDev - 2] = Math.min((s1 * s1) / s2, Math.min(s1, s2));
    } else {
      mackSigmaSq[nDev - 2] = 0;
    }
  }

  // Complete the lower triangle
  const completedMatrix: Array<Array<number | null>> = observedMatrix.map((row) => [...row]);
  const isProjected: boolean[][] = Array.from({ length: nOrig }, () =>
    new Array<boolean>(nDev).fill(false)
  );
  const latestIndices = new Array<number>(nOrig).fill(-1);

  for (let i = 0; i < nOrig; i++) {
    let latestIdx = -1;
    for (let j = nDev - 1; j >= 0; j--) {
      if (observedMatrix[i][j] !== null) {
        latestIdx = j;
        break;
      }
    }
    latestIndices[i] = latestIdx;
    if (latestIdx < 0) {
      warnings.push(`Origin "${origins[i]}" has no observed claims.`);
      continue;
    }
    for (let j = latestIdx + 1; j < nDev; j++) {
      const prev = completedMatrix[i][j - 1];
      if (prev !== null) {
        completedMatrix[i][j] = prev * linkRatios[j - 1];
        isProjected[i][j] = true;
      }
    }
  }

  // Origin summaries & Mack (1993) MSE per origin
  const originSummaries: ChainLadderOriginSummary[] = [];
  let totalLatestPaid = 0;
  let totalUltimate = 0;
  let sumOriginVariance = 0;

  for (let i = 0; i < nOrig; i++) {
    const latestIdx = latestIndices[i];
    if (latestIdx < 0) {
      originSummaries.push({
        origin: origins[i],
        latestDevIndex: -1,
        latestDev: "",
        latestPaid: 0,
        ultimate: 0,
        ibnr: 0,
        mackVariance: 0,
        mackStdError: 0,
        cv: 0
      });
      continue;
    }

    const latestPaid = observedMatrix[i][latestIdx] ?? 0;
    const rawUlt = completedMatrix[i][nDev - 1] ?? latestPaid;
    const ultimate = rawUlt * tailFactor;
    const ibnr = ultimate - latestPaid;

    let mackVarSum = 0;
    for (let j = latestIdx; j < nDev - 1; j++) {
      const f = linkRatios[j];
      const cIJ = completedMatrix[i][j];
      const sumCj = sumCurrArr[j];
      if (f > 1e-12 && cIJ !== null && cIJ > 0 && sumCj > 0) {
        mackVarSum += (mackSigmaSq[j] / (f * f)) * (1 / cIJ + 1 / sumCj);
      }
    }
    const mackVariance = Math.max(0, ultimate * ultimate * mackVarSum);
    const mackStdError = Math.sqrt(mackVariance);
    const cv = ibnr > 1e-12 ? mackStdError / ibnr : 0;

    originSummaries.push({
      origin: origins[i],
      latestDevIndex: latestIdx,
      latestDev: developments[latestIdx],
      latestPaid,
      ultimate,
      ibnr,
      mackVariance,
      mackStdError,
      cv
    });

    totalLatestPaid += latestPaid;
    totalUltimate += ultimate;
    sumOriginVariance += mackVariance;
  }

  // Mack (1993) cross-origin covariance terms for total reserve variance
  let covSum = 0;
  for (let i = 0; i < nOrig; i++) {
    const ki = latestIndices[i];
    if (ki < 0) continue;
    const ultI = originSummaries[i].ultimate;
    for (let m = i + 1; m < nOrig; m++) {
      const km = latestIndices[m];
      if (km < 0) continue;
      const ultM = originSummaries[m].ultimate;
      const startJ = Math.max(ki, km);
      let sharedSum = 0;
      for (let j = startJ; j < nDev - 1; j++) {
        const f = linkRatios[j];
        const sumCj = sumCurrArr[j];
        if (f > 1e-12 && sumCj > 0) {
          sharedSum += mackSigmaSq[j] / (f * f * sumCj);
        }
      }
      covSum += ultI * ultM * sharedSum;
    }
  }

  const totalMackVariance = Math.max(0, sumOriginVariance + 2 * covSum);
  const totalMackStdError = Math.sqrt(totalMackVariance);

  return {
    origins,
    developments,
    inputType,
    observedMatrix,
    completedMatrix,
    isProjected,
    linkRatios,
    cumulativeFactors,
    mackSigmaSq,
    originSummaries,
    totalLatestPaid,
    totalUltimate,
    totalIbnr: totalUltimate - totalLatestPaid,
    totalMackVariance,
    totalMackStdError,
    tailFactor,
    warnings
  };
}
