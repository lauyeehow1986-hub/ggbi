/**
 * Pure TypeScript, zero-dependency, CSP-safe Markowitz Efficient Frontier engine.
 * Long-only simplex QP solved via FISTA / Augmented Lagrangian with Duchi et al. (2008) projection.
 */

export interface AssetInput {
  name: string;
  /** Period return series (e.g. 0.01 = +1%). Null, undefined, and non-finite values are skipped. */
  returns?: ReadonlyArray<number | null | undefined>;
  /** Pre-aggregated mean return (used when `returns` is omitted). */
  meanReturn?: number;
  /** Pre-aggregated volatility / standard deviation (used when `returns` is omitted). */
  volatility?: number;
}

export interface EfficientFrontierOptions {
  /** Risk-free rate in the same units as asset returns (or annualized if `annualizationFactor` is set). Default 0.03. */
  riskFreeRate?: number;
  /** Number of target points along the efficient frontier curve. Default 30. */
  nPoints?: number;
  /** Diagonal ridge regularization added to covariance matrix for numerical stability. Default 1e-9. */
  ridge?: number;
  /** Optional n x n correlation matrix when passing pre-aggregated assets. */
  correlationMatrix?: ReadonlyArray<ReadonlyArray<number>>;
  /** Optional n x n covariance matrix when passing pre-aggregated assets. */
  covarianceMatrix?: ReadonlyArray<ReadonlyArray<number>>;
  /** Annualization factor: mean *= factor, covariance *= factor, vol *= sqrt(factor). Default 1. */
  annualizationFactor?: number;
  /** Maximum iterations per FISTA solve. Default 1500. */
  maxIterations?: number;
  /** Convergence tolerance for projected gradient updates. Default 1e-10. */
  tolerance?: number;
}

export interface AssetSummary {
  name: string;
  meanReturn: number;
  volatility: number;
  sharpe: number;
  nObservations: number;
}

export interface PortfolioPoint {
  expectedReturn: number;
  volatility: number;
  sharpe: number;
  weights: number[];
}

export interface CalPoint {
  volatility: number;
  expectedReturn: number;
}

export interface EfficientFrontierResult {
  assets: AssetSummary[];
  covarianceMatrix: number[][];
  correlationMatrix: number[][];
  riskFreeRate: number;
  minVariancePortfolio: PortfolioPoint;
  maxSharpePortfolio: PortfolioPoint;
  frontier: PortfolioPoint[];
  cal: CalPoint[];
  warnings: string[];
}

function isFiniteNum(v: unknown): v is number {
  return typeof v === "number" && Number.isFinite(v);
}

/**
 * Exact Euclidean projection onto the probability simplex { w >= 0, sum(w) = 1 }
 * (Duchi, Shalev-Shwartz, Singer, Chandra, 2008).
 */
function projectSimplex(v: ReadonlyArray<number>): number[] {
  const n = v.length;
  if (n === 0) return [];
  if (n === 1) return [1];

  const sorted = [...v].sort((a, b) => b - a);
  let cumulative = 0;
  let rho = 0;
  for (let i = 0; i < n; i++) {
    cumulative += sorted[i];
    const t = (cumulative - 1) / (i + 1);
    if (sorted[i] - t > 0) {
      rho = i;
    }
  }
  let sumRho = 0;
  for (let i = 0; i <= rho; i++) {
    sumRho += sorted[i];
  }
  const theta = (sumRho - 1) / (rho + 1);
  const out = new Array<number>(n);
  let total = 0;
  for (let i = 0; i < n; i++) {
    const val = Math.max(0, v[i] - theta);
    out[i] = val;
    total += val;
  }
  if (total <= 0) {
    return new Array<number>(n).fill(1 / n);
  }
  if (Math.abs(total - 1) > 1e-12) {
    for (let i = 0; i < n; i++) {
      out[i] /= total;
    }
  }
  return out;
}

function dot(a: ReadonlyArray<number>, b: ReadonlyArray<number>): number {
  let s = 0;
  for (let i = 0; i < a.length; i++) {
    s += a[i] * b[i];
  }
  return s;
}

function matVec(mat: ReadonlyArray<ReadonlyArray<number>>, x: ReadonlyArray<number>): number[] {
  const n = mat.length;
  const out = new Array<number>(n);
  for (let i = 0; i < n; i++) {
    let s = 0;
    const row = mat[i];
    for (let j = 0; j < n; j++) {
      s += row[j] * x[j];
    }
    out[i] = s;
  }
  return out;
}

function quadForm(mat: ReadonlyArray<ReadonlyArray<number>>, x: ReadonlyArray<number>): number {
  let s = 0;
  for (let i = 0; i < mat.length; i++) {
    const row = mat[i];
    let rowSum = 0;
    for (let j = 0; j < row.length; j++) {
      rowSum += row[j] * x[j];
    }
    s += x[i] * rowSum;
  }
  return s;
}

/**
 * Estimate the largest eigenvalue of a symmetric positive-semidefinite matrix via power iteration.
 */
function estimateSpectralNorm(mat: ReadonlyArray<ReadonlyArray<number>>): number {
  const n = mat.length;
  if (n === 0) return 1;
  let v = new Array<number>(n).fill(1 / Math.sqrt(n));
  let norm = 0;
  for (let iter = 0; iter < 40; iter++) {
    const av = matVec(mat, v);
    let lenSq = 0;
    for (let i = 0; i < n; i++) {
      lenSq += av[i] * av[i];
    }
    const len = Math.sqrt(lenSq);
    if (len <= 1e-18) {
      return 1e-12;
    }
    norm = len;
    for (let i = 0; i < n; i++) {
      v[i] = av[i] / len;
    }
  }
  return Math.max(norm * 1.05, 1e-12);
}

/**
 * Solve min 0.5 * w^T H w + c^T w  s.t. w >= 0, sum(w) = 1 via FISTA with adaptive restart.
 */
function solveSimplexQp(
  H: ReadonlyArray<ReadonlyArray<number>>,
  c: ReadonlyArray<number>,
  initW: ReadonlyArray<number>,
  maxIterations: number,
  tolerance: number
): number[] {
  const n = H.length;
  if (n === 0) return [];
  if (n === 1) return [1];

  const L = estimateSpectralNorm(H);
  const step = 1 / L;

  let w = projectSimplex(initW);
  let y = [...w];
  let t = 1;

  for (let iter = 0; iter < maxIterations; iter++) {
    const Hy = matVec(H, y);
    const trial = new Array<number>(n);
    for (let i = 0; i < n; i++) {
      trial[i] = y[i] - step * (Hy[i] + c[i]);
    }
    const wNext = projectSimplex(trial);

    let maxDiff = 0;
    let momentumDot = 0;
    for (let i = 0; i < n; i++) {
      const d = wNext[i] - w[i];
      if (Math.abs(d) > maxDiff) maxDiff = Math.abs(d);
      momentumDot += (y[i] - wNext[i]) * d;
    }

    if (maxDiff < tolerance) {
      w = wNext;
      break;
    }

    // Adaptive gradient restart (O'Donoghue & Candes, 2015)
    if (momentumDot > 0) {
      t = 1;
      y = [...wNext];
    } else {
      const tNext = 0.5 * (1 + Math.sqrt(1 + 4 * t * t));
      const beta = (t - 1) / tNext;
      for (let i = 0; i < n; i++) {
        y[i] = wNext[i] + beta * (wNext[i] - w[i]);
      }
      t = tNext;
    }
    w = wNext;
  }

  return projectSimplex(w);
}

function makePortfolioPoint(
  weights: ReadonlyArray<number>,
  mu: ReadonlyArray<number>,
  cov: ReadonlyArray<ReadonlyArray<number>>,
  riskFreeRate: number
): PortfolioPoint {
  const cleanW = projectSimplex(weights);
  const expectedReturn = dot(cleanW, mu);
  const variance = Math.max(0, quadForm(cov, cleanW));
  const volatility = Math.sqrt(variance);
  const sharpe = volatility > 1e-12 ? (expectedReturn - riskFreeRate) / volatility : 0;
  return { expectedReturn, volatility, sharpe, weights: cleanW };
}

function solveMinVariance(
  mu: ReadonlyArray<number>,
  cov: ReadonlyArray<ReadonlyArray<number>>,
  riskFreeRate: number,
  maxIterations: number,
  tolerance: number
): PortfolioPoint {
  const n = mu.length;
  if (n === 1) {
    return makePortfolioPoint([1], mu, cov, riskFreeRate);
  }
  if (n === 2) {
    const s00 = cov[0][0];
    const s11 = cov[1][1];
    const s01 = cov[0][1];
    const denom = s00 + s11 - 2 * s01;
    const w0 = denom > 1e-18 ? Math.min(1, Math.max(0, (s11 - s01) / denom)) : 0.5;
    return makePortfolioPoint([w0, 1 - w0], mu, cov, riskFreeRate);
  }

  // Warm-start with inverse diagonal variance weights
  const init = new Array<number>(n);
  let invSum = 0;
  for (let i = 0; i < n; i++) {
    const inv = 1 / Math.max(cov[i][i], 1e-12);
    init[i] = inv;
    invSum += inv;
  }
  for (let i = 0; i < n; i++) init[i] /= invSum;

  const zeros = new Array<number>(n).fill(0);
  const w = solveSimplexQp(cov, zeros, init, maxIterations, tolerance);
  let best = makePortfolioPoint(w, mu, cov, riskFreeRate);

  // Guard against degenerate flat regions by checking corners
  for (let i = 0; i < n; i++) {
    const e = new Array<number>(n).fill(0);
    e[i] = 1;
    const pt = makePortfolioPoint(e, mu, cov, riskFreeRate);
    if (pt.volatility < best.volatility - 1e-15) {
      best = pt;
    }
  }
  return best;
}

/**
 * Solve min 0.5 * w^T cov w  s.t. w >= 0, sum(w) = 1, mu^T w = targetReturn
 * using Augmented Lagrangian with normalized return constraint.
 */
function solveTargetReturn(
  targetReturn: number,
  mu: ReadonlyArray<number>,
  cov: ReadonlyArray<ReadonlyArray<number>>,
  riskFreeRate: number,
  initW: ReadonlyArray<number>,
  maxIterations: number,
  tolerance: number
): PortfolioPoint {
  const n = mu.length;
  if (n === 1) {
    return makePortfolioPoint([1], mu, cov, riskFreeRate);
  }
  if (n === 2) {
    const diff = mu[0] - mu[1];
    const w0 = Math.abs(diff) > 1e-15 ? Math.min(1, Math.max(0, (targetReturn - mu[1]) / diff)) : 0.5;
    return makePortfolioPoint([w0, 1 - w0], mu, cov, riskFreeRate);
  }

  let muMin = Infinity;
  let muMax = -Infinity;
  let maxDiag = 0;
  for (let i = 0; i < n; i++) {
    if (mu[i] < muMin) muMin = mu[i];
    if (mu[i] > muMax) muMax = mu[i];
    if (cov[i][i] > maxDiag) maxDiag = cov[i][i];
  }
  const muSpan = Math.max(muMax - muMin, 1e-12);
  const scaleMu = mu.map((m) => (m - muMin) / muSpan);
  const targetScaled = (targetReturn - muMin) / muSpan;

  let w = projectSimplex(initW);
  let lambda = 0;
  let rho = Math.max(maxDiag * 10, 1e-4);
  const H: number[][] = Array.from({ length: n }, () => new Array<number>(n).fill(0));
  const c = new Array<number>(n).fill(0);

  for (let outer = 0; outer < 12; outer++) {
    for (let i = 0; i < n; i++) {
      for (let j = 0; j < n; j++) {
        H[i][j] = cov[i][j] + rho * scaleMu[i] * scaleMu[j];
      }
      c[i] = (lambda - rho * targetScaled) * scaleMu[i];
    }

    w = solveSimplexQp(H, c, w, maxIterations, tolerance);
    const violation = dot(scaleMu, w) - targetScaled;
    if (Math.abs(violation) < 1e-6) {
      break;
    }
    lambda += rho * violation;
    rho *= 3.0;
  }

  return makePortfolioPoint(w, mu, cov, riskFreeRate);
}

/**
 * Polish the maximum-Sharpe long-only portfolio via projected gradient ascent with Armijo backtracking.
 */
function polishMaxSharpe(
  initW: ReadonlyArray<number>,
  mu: ReadonlyArray<number>,
  cov: ReadonlyArray<ReadonlyArray<number>>,
  riskFreeRate: number
): PortfolioPoint {
  const n = mu.length;
  let w = projectSimplex(initW);
  let best = makePortfolioPoint(w, mu, cov, riskFreeRate);
  if (n <= 1) return best;

  for (let iter = 0; iter < 400; iter++) {
    const excess = dot(w, mu) - riskFreeRate;
    const sigmaW = matVec(cov, w);
    const variance = Math.max(dot(w, sigmaW), 1e-18);
    const vol = Math.sqrt(variance);
    const currentSharpe = excess / vol;

    const grad = new Array<number>(n);
    let gradNormSq = 0;
    for (let i = 0; i < n; i++) {
      const g = ((mu[i] - riskFreeRate) * variance - excess * sigmaW[i]) / (vol * variance);
      grad[i] = g;
      gradNormSq += g * g;
    }
    if (Math.sqrt(gradNormSq) < 1e-12) break;

    let step = 0.5;
    let improved = false;
    while (step >= 1e-10) {
      const cand = new Array<number>(n);
      for (let i = 0; i < n; i++) {
        cand[i] = w[i] + step * grad[i];
      }
      const wCand = projectSimplex(cand);
      const pt = makePortfolioPoint(wCand, mu, cov, riskFreeRate);
      if (pt.sharpe > currentSharpe + 1e-12) {
        w = wCand;
        best = pt;
        improved = true;
        break;
      }
      step *= 0.5;
    }
    if (!improved) break;
  }

  return best;
}

/**
 * Compute sample statistics, covariance/correlation matrices, minimum-variance portfolio,
 * maximum-Sharpe tangent portfolio, long-only efficient frontier, and Capital Allocation Line (CAL).
 */
export function computeEfficientFrontier(
  assets: ReadonlyArray<AssetInput>,
  opts: EfficientFrontierOptions = {}
): EfficientFrontierResult {
  const riskFreeRate = isFiniteNum(opts.riskFreeRate) ? opts.riskFreeRate : 0.03;
  const nPoints = Math.max(2, Math.floor(isFiniteNum(opts.nPoints) ? opts.nPoints : 30));
  const ridge = isFiniteNum(opts.ridge) && opts.ridge >= 0 ? opts.ridge : 1e-9;
  const annualizationFactor =
    isFiniteNum(opts.annualizationFactor) && opts.annualizationFactor > 0
      ? opts.annualizationFactor
      : 1;
  const maxIterations = Math.max(100, Math.floor(opts.maxIterations ?? 1500));
  const tolerance = isFiniteNum(opts.tolerance) && opts.tolerance > 0 ? opts.tolerance : 1e-10;
  const warnings: string[] = [];

  if (!assets || assets.length === 0) {
    return {
      assets: [],
      covarianceMatrix: [],
      correlationMatrix: [],
      riskFreeRate,
      minVariancePortfolio: { expectedReturn: 0, volatility: 0, sharpe: 0, weights: [] },
      maxSharpePortfolio: { expectedReturn: 0, volatility: 0, sharpe: 0, weights: [] },
      frontier: [],
      cal: [{ volatility: 0, expectedReturn: riskFreeRate }],
      warnings: ["No assets provided."]
    };
  }

  // Classify valid assets
  interface PreparedAsset {
    name: string;
    hasSeries: boolean;
    series: Array<number | null>;
    meanReturn: number;
    volatility: number;
    nObservations: number;
    originalIndex: number;
  }

  const prepared: PreparedAsset[] = [];
  for (let idx = 0; idx < assets.length; idx++) {
    const a = assets[idx];
    const name = a.name?.trim() || `Asset ${idx + 1}`;
    if (Array.isArray(a.returns)) {
      const series = a.returns.map((v) => (isFiniteNum(v) ? v : null));
      const finiteVals = series.filter((v): v is number => v !== null);
      if (finiteVals.length === 0) {
        warnings.push(`Asset "${name}" has no finite return observations and was skipped.`);
        continue;
      }
      const mean = finiteVals.reduce((acc, v) => acc + v, 0) / finiteVals.length;
      let varSum = 0;
      for (const v of finiteVals) {
        const d = v - mean;
        varSum += d * d;
      }
      const sampleVar = finiteVals.length >= 2 ? varSum / (finiteVals.length - 1) : 0;
      if (sampleVar === 0) {
        warnings.push(`Asset "${name}" has constant returns (zero volatility).`);
      }
      prepared.push({
        name,
        hasSeries: true,
        series,
        meanReturn: mean,
        volatility: Math.sqrt(Math.max(0, sampleVar)),
        nObservations: finiteVals.length,
        originalIndex: idx
      });
    } else if (isFiniteNum(a.meanReturn) && isFiniteNum(a.volatility)) {
      const vol = Math.max(0, a.volatility);
      if (vol === 0) {
        warnings.push(`Asset "${name}" has zero volatility.`);
      }
      prepared.push({
        name,
        hasSeries: false,
        series: [],
        meanReturn: a.meanReturn,
        volatility: vol,
        nObservations: 0,
        originalIndex: idx
      });
    } else {
      warnings.push(`Asset "${name}" is missing valid returns or meanReturn/volatility and was skipped.`);
    }
  }

  const n = prepared.length;
  if (n === 0) {
    return {
      assets: [],
      covarianceMatrix: [],
      correlationMatrix: [],
      riskFreeRate,
      minVariancePortfolio: { expectedReturn: 0, volatility: 0, sharpe: 0, weights: [] },
      maxSharpePortfolio: { expectedReturn: 0, volatility: 0, sharpe: 0, weights: [] },
      frontier: [],
      cal: [{ volatility: 0, expectedReturn: riskFreeRate }],
      warnings
    };
  }

  // Build unregularized sample covariance matrix
  const rawCov: number[][] = Array.from({ length: n }, () => new Array<number>(n).fill(0));
  const useProvidedCov =
    opts.covarianceMatrix && opts.covarianceMatrix.length === assets.length;
  const useProvidedCorr =
    opts.correlationMatrix && opts.correlationMatrix.length === assets.length;

  for (let i = 0; i < n; i++) {
    const ai = prepared[i];
    for (let j = i; j < n; j++) {
      const aj = prepared[j];
      let covVal = 0;

      if (useProvidedCov) {
        const c1 = opts.covarianceMatrix![ai.originalIndex]?.[aj.originalIndex];
        const c2 = opts.covarianceMatrix![aj.originalIndex]?.[ai.originalIndex];
        if (isFiniteNum(c1) && isFiniteNum(c2)) {
          covVal = 0.5 * (c1 + c2);
        } else if (isFiniteNum(c1)) {
          covVal = c1;
        } else if (i === j) {
          covVal = ai.volatility * ai.volatility;
        }
      } else if (ai.hasSeries && aj.hasSeries) {
        const len = Math.min(ai.series.length, aj.series.length);
        const xs: number[] = [];
        const ys: number[] = [];
        for (let t = 0; t < len; t++) {
          const xi = ai.series[t];
          const yj = aj.series[t];
          if (xi !== null && yj !== null) {
            xs.push(xi);
            ys.push(yj);
          }
        }
        const m = xs.length;
        if (m >= 2) {
          const mx = xs.reduce((s, v) => s + v, 0) / m;
          const my = ys.reduce((s, v) => s + v, 0) / m;
          let sumProd = 0;
          for (let t = 0; t < m; t++) {
            sumProd += (xs[t] - mx) * (ys[t] - my);
          }
          covVal = sumProd / (m - 1);
        } else if (i === j) {
          covVal = ai.volatility * ai.volatility;
        }
      } else if (useProvidedCorr) {
        const r =
          i === j
            ? 1
            : opts.correlationMatrix![ai.originalIndex]?.[aj.originalIndex];
        const clampedR = isFiniteNum(r) ? Math.max(-1, Math.min(1, r)) : 0;
        covVal = clampedR * ai.volatility * aj.volatility;
      } else if (i === j) {
        covVal = ai.volatility * ai.volatility;
      }

      rawCov[i][j] = covVal;
      rawCov[j][i] = covVal;
    }
  }

  // Annualize and apply ridge regularization for optimization stability
  const mu = prepared.map((a) => a.meanReturn * annualizationFactor);
  const scaledCov: number[][] = Array.from({ length: n }, () => new Array<number>(n).fill(0));
  const regCov: number[][] = Array.from({ length: n }, () => new Array<number>(n).fill(0));
  const correlationMatrix: number[][] = Array.from({ length: n }, () => new Array<number>(n).fill(0));

  for (let i = 0; i < n; i++) {
    for (let j = 0; j < n; j++) {
      const val = rawCov[i][j] * annualizationFactor;
      scaledCov[i][j] = val;
      regCov[i][j] = i === j ? Math.max(0, val) + ridge : val;
    }
  }

  const assetSummaries: AssetSummary[] = prepared.map((a, i) => {
    const vol = Math.sqrt(Math.max(0, scaledCov[i][i]));
    const sharpe = vol > 1e-12 ? (mu[i] - riskFreeRate) / vol : 0;
    return {
      name: a.name,
      meanReturn: mu[i],
      volatility: vol,
      sharpe,
      nObservations: a.nObservations
    };
  });

  for (let i = 0; i < n; i++) {
    const vi = assetSummaries[i].volatility;
    for (let j = 0; j < n; j++) {
      const vj = assetSummaries[j].volatility;
      if (i === j) {
        correlationMatrix[i][j] = 1;
      } else if (vi > 1e-15 && vj > 1e-15) {
        correlationMatrix[i][j] = Math.max(-1, Math.min(1, scaledCov[i][j] / (vi * vj)));
      } else {
        correlationMatrix[i][j] = 0;
      }
    }
  }

  if (n === 1) {
    warnings.push("Only one valid asset provided; frontier degenerates to a single point.");
  }

  // Minimum-variance portfolio
  const minVarPt = solveMinVariance(mu, regCov, riskFreeRate, maxIterations, tolerance);

  // Build efficient frontier from min-variance return to max asset return
  let maxMu = -Infinity;
  let maxMuIdx = 0;
  let maxAssetVol = 0;
  for (let i = 0; i < n; i++) {
    if (assetSummaries[i].volatility > maxAssetVol) {
      maxAssetVol = assetSummaries[i].volatility;
    }
    if (
      mu[i] > maxMu + 1e-15 ||
      (Math.abs(mu[i] - maxMu) <= 1e-15 && regCov[i][i] < regCov[maxMuIdx][maxMuIdx])
    ) {
      maxMu = mu[i];
      maxMuIdx = i;
    }
  }

  const frontier: PortfolioPoint[] = [];
  if (n === 1 || maxMu - minVarPt.expectedReturn <= 1e-12) {
    frontier.push(minVarPt);
    if (n > 1) {
      warnings.push("All assets share essentially the same expected return; frontier collapsed.");
    }
  } else {
    let warmW = [...minVarPt.weights];
    for (let k = 0; k < nPoints; k++) {
      const frac = k / (nPoints - 1);
      if (k === 0) {
        frontier.push(minVarPt);
      } else if (k === nPoints - 1) {
        const e = new Array<number>(n).fill(0);
        e[maxMuIdx] = 1;
        frontier.push(makePortfolioPoint(e, mu, regCov, riskFreeRate));
      } else {
        const target = minVarPt.expectedReturn + frac * (maxMu - minVarPt.expectedReturn);
        const pt = solveTargetReturn(
          target,
          mu,
          regCov,
          riskFreeRate,
          warmW,
          maxIterations,
          tolerance
        );
        warmW = pt.weights;
        frontier.push(pt);
      }
    }
  }

  // Max-Sharpe tangent portfolio: best across frontier, corners, and projected gradient polish
  let bestSharpe = minVarPt;
  for (const pt of frontier) {
    if (pt.sharpe > bestSharpe.sharpe) {
      bestSharpe = pt;
    }
  }
  for (let i = 0; i < n; i++) {
    const e = new Array<number>(n).fill(0);
    e[i] = 1;
    const pt = makePortfolioPoint(e, mu, regCov, riskFreeRate);
    if (pt.sharpe > bestSharpe.sharpe) {
      bestSharpe = pt;
    }
  }
  const polished = polishMaxSharpe(bestSharpe.weights, mu, regCov, riskFreeRate);
  if (polished.sharpe >= bestSharpe.sharpe) {
    bestSharpe = polished;
  }

  // Capital Allocation Line (CAL): passes exactly through (0, riskFreeRate) and tangent point
  const cal: CalPoint[] = [{ volatility: 0, expectedReturn: riskFreeRate }];
  if (bestSharpe.volatility > 1e-12) {
    cal.push({
      volatility: bestSharpe.volatility,
      expectedReturn: bestSharpe.expectedReturn
    });
    const maxCalVol = Math.max(bestSharpe.volatility * 1.25, maxAssetVol * 1.1);
    if (maxCalVol > bestSharpe.volatility + 1e-12) {
      cal.push({
        volatility: maxCalVol,
        expectedReturn: riskFreeRate + bestSharpe.sharpe * maxCalVol
      });
    }
  }

  return {
    assets: assetSummaries,
    covarianceMatrix: scaledCov,
    correlationMatrix,
    riskFreeRate,
    minVariancePortfolio: minVarPt,
    maxSharpePortfolio: bestSharpe,
    frontier,
    cal,
    warnings
  };
}
