/**
 * Shewhart Control Chart Constants (NIST e-Handbook / Montgomery Table)
 * Pure TypeScript, zero dependencies, zero DOM globals.
 */

export const D2_2 = 1.1283791670955126;
export const D4_2 = 3.2665;

export interface SubgroupConstants {
  n: number;
  A2: number;
  D3: number;
  D4: number;
  A3: number;
  B3: number;
  B4: number;
  c4: number;
  d2: number;
}

const SUBGROUP_TABLE: Record<number, Omit<SubgroupConstants, "n">> = {
  2: { A2: 1.88, D3: 0, D4: 3.267, A3: 2.659, B3: 0, B4: 3.267, c4: 0.7979, d2: 1.128 },
  3: { A2: 1.023, D3: 0, D4: 2.574, A3: 1.954, B3: 0, B4: 2.568, c4: 0.8862, d2: 1.693 },
  4: { A2: 0.729, D3: 0, D4: 2.282, A3: 1.628, B3: 0, B4: 2.266, c4: 0.9213, d2: 2.059 },
  5: { A2: 0.577, D3: 0, D4: 2.114, A3: 1.427, B3: 0, B4: 2.089, c4: 0.94, d2: 2.326 },
  6: { A2: 0.483, D3: 0, D4: 2.004, A3: 1.287, B3: 0.03, B4: 1.97, c4: 0.9515, d2: 2.534 },
  7: { A2: 0.419, D3: 0.076, D4: 1.924, A3: 1.182, B3: 0.118, B4: 1.882, c4: 0.9594, d2: 2.704 },
  8: { A2: 0.373, D3: 0.136, D4: 1.864, A3: 1.099, B3: 0.185, B4: 1.815, c4: 0.965, d2: 2.847 },
  9: { A2: 0.337, D3: 0.184, D4: 1.816, A3: 1.032, B3: 0.239, B4: 1.761, c4: 0.9693, d2: 2.97 },
  10: { A2: 0.308, D3: 0.223, D4: 1.777, A3: 0.975, B3: 0.284, B4: 1.716, c4: 0.9727, d2: 3.078 },
  11: { A2: 0.285, D3: 0.256, D4: 1.744, A3: 0.927, B3: 0.321, B4: 1.679, c4: 0.9754, d2: 3.173 },
  12: { A2: 0.266, D3: 0.283, D4: 1.717, A3: 0.886, B3: 0.354, B4: 1.646, c4: 0.9776, d2: 3.258 },
  13: { A2: 0.249, D3: 0.307, D4: 1.693, A3: 0.85, B3: 0.382, B4: 1.618, c4: 0.9794, d2: 3.336 },
  14: { A2: 0.235, D3: 0.328, D4: 1.672, A3: 0.817, B3: 0.406, B4: 1.594, c4: 0.981, d2: 3.407 },
  15: { A2: 0.223, D3: 0.347, D4: 1.653, A3: 0.789, B3: 0.428, B4: 1.572, c4: 0.9823, d2: 3.472 },
  16: { A2: 0.212, D3: 0.363, D4: 1.637, A3: 0.763, B3: 0.448, B4: 1.552, c4: 0.9835, d2: 3.532 },
  17: { A2: 0.203, D3: 0.378, D4: 1.622, A3: 0.739, B3: 0.466, B4: 1.534, c4: 0.9845, d2: 3.588 },
  18: { A2: 0.194, D3: 0.391, D4: 1.608, A3: 0.718, B3: 0.482, B4: 1.518, c4: 0.9854, d2: 3.64 },
  19: { A2: 0.187, D3: 0.403, D4: 1.597, A3: 0.698, B3: 0.497, B4: 1.503, c4: 0.9862, d2: 3.689 },
  20: { A2: 0.18, D3: 0.415, D4: 1.585, A3: 0.68, B3: 0.51, B4: 1.49, c4: 0.9869, d2: 3.735 },
  21: { A2: 0.173, D3: 0.425, D4: 1.575, A3: 0.663, B3: 0.523, B4: 1.477, c4: 0.9876, d2: 3.778 },
  22: { A2: 0.167, D3: 0.434, D4: 1.566, A3: 0.647, B3: 0.534, B4: 1.466, c4: 0.9882, d2: 3.819 },
  23: { A2: 0.162, D3: 0.443, D4: 1.557, A3: 0.633, B3: 0.545, B4: 1.455, c4: 0.9887, d2: 3.858 },
  24: { A2: 0.157, D3: 0.451, D4: 1.548, A3: 0.619, B3: 0.555, B4: 1.445, c4: 0.9892, d2: 3.895 },
  25: { A2: 0.153, D3: 0.459, D4: 1.541, A3: 0.606, B3: 0.565, B4: 1.435, c4: 0.9896, d2: 3.931 }
};

/**
 * Lanczos approximation of ln(Gamma(z)) for z > 0.
 * Used for exact c4(n) when n > 25.
 */
function logGamma(z: number): number {
  const coeffs = [
    676.5203681218851,
    -1259.1392167224028,
    771.32342877765313,
    -176.61502916214059,
    12.507343278686905,
    -0.13857109526572012,
    9.9843695780195716e-6,
    1.5056327351493116e-7
  ];
  if (z < 0.5) {
    return Math.log(Math.PI / Math.sin(Math.PI * z)) - logGamma(1 - z);
  }
  const zm1 = z - 1;
  let x = 0.99999999999980993;
  for (let i = 0; i < coeffs.length; i++) {
    x += coeffs[i] / (zm1 + i + 1);
  }
  const t = zm1 + coeffs.length - 0.5;
  return 0.5 * Math.log(2 * Math.PI) + (zm1 + 0.5) * Math.log(t) - t + Math.log(x);
}

/**
 * Standard normal CDF via Abramowitz & Stegun 7.1.26 erf approximation.
 */
function normalCdf(x: number): number {
  const sign = x < 0 ? -1 : 1;
  const ax = Math.abs(x) / Math.SQRT2;
  const t = 1 / (1 + 0.3275911 * ax);
  const y =
    1 -
    (((((1.061405429 * t - 1.453152027) * t + 1.421413741) * t - 0.284496736) * t + 0.254829592) *
      t) *
      Math.exp(-ax * ax);
  return 0.5 * (1 + sign * y);
}

/**
 * Expected sample range d2(n) for n i.i.d. N(0, 1) observations via midpoint quadrature.
 * d2(n) = ∫_{-∞}^{∞} [1 - Φ(x)^n - (1 - Φ(x))^n] dx
 */
function computeD2Asymptotic(n: number): number {
  const lo = -7.0;
  const hi = 7.0;
  const steps = 280;
  const dx = (hi - lo) / steps;
  let sum = 0;
  for (let i = 0; i < steps; i++) {
    const x = lo + (i + 0.5) * dx;
    const p = normalCdf(x);
    sum += 1 - Math.pow(p, n) - Math.pow(1 - p, n);
  }
  return sum * dx;
}

/**
 * Asymptotic standard deviation of sample range d3(n) anchored smoothly to table n=25.
 * For large n, Var(Range) ≈ π² / (6 * ln(n)) for extreme-value normal max/min.
 */
function computeD3Asymptotic(n: number): number {
  const raw = Math.PI / Math.sqrt(6 * Math.log(n));
  const raw25 = Math.PI / Math.sqrt(6 * Math.log(25));
  // Anchor factor matching NIST d3(25) = 0.7084 so continuity at n=25 -> 26 is seamless
  const anchor = 0.7084 / raw25;
  return raw * anchor;
}

/**
 * Retrieve Shewhart subgroup constants for subgroup size n.
 * Uses exact NIST/Montgomery table for n = 2..25 and accurate asymptotic
 * fallback for n > 25. Values n < 2 are clamped to n = 2.
 */
export function getSubgroupConstants(n: number): SubgroupConstants {
  const nInt = Number.isFinite(n) ? Math.max(2, Math.floor(n)) : 2;
  const tableEntry = SUBGROUP_TABLE[nInt];
  if (tableEntry) {
    return { n: nInt, ...tableEntry };
  }

  // Asymptotic / exact-formula fallback for n > 25
  const c4 = Math.exp(
    0.5 * Math.log(2 / (nInt - 1)) + logGamma(nInt / 2) - logGamma((nInt - 1) / 2)
  );
  const c4Ratio = Math.sqrt(Math.max(0, 1 - c4 * c4)) / c4;
  const A3 = 3 / (c4 * Math.sqrt(nInt));
  const B3 = Math.max(0, 1 - 3 * c4Ratio);
  const B4 = 1 + 3 * c4Ratio;

  const d2 = computeD2Asymptotic(nInt);
  const d3 = computeD3Asymptotic(nInt);
  const A2 = 3 / (d2 * Math.sqrt(nInt));
  const D3 = Math.max(0, 1 - (3 * d3) / d2);
  const D4 = 1 + (3 * d3) / d2;

  return {
    n: nInt,
    A2: Number(A2.toFixed(6)),
    D3: Number(D3.toFixed(6)),
    D4: Number(D4.toFixed(6)),
    A3: Number(A3.toFixed(6)),
    B3: Number(B3.toFixed(6)),
    B4: Number(B4.toFixed(6)),
    c4: Number(c4.toFixed(6)),
    d2: Number(d2.toFixed(6))
  };
}
