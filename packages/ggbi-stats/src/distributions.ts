export const Z_95 = 1.959963984540054;
export const Z_998 = 3.090232306167813;

const LANCZOS_G = 7;
const LANCZOS_COEFFS = [
  0.99999999999980993,
  676.5203681218851,
  -1259.1392167224028,
  771.32342877765313,
  -176.61502916214059,
  12.507343278686905,
  -0.13857109526572012,
  9.9843695780195716e-6,
  1.5056327351493116e-7
];

/**
 * Natural logarithm of the Gamma function ln(Gamma(x)) using the Lanczos approximation.
 */
export function logGamma(x: number): number {
  if (!Number.isFinite(x)) {
    return x === Number.POSITIVE_INFINITY ? Number.POSITIVE_INFINITY : Number.NaN;
  }
  if (x <= 0 && Number.isInteger(x)) {
    return Number.POSITIVE_INFINITY;
  }
  if (x < 0.5) {
    const sinVal = Math.abs(Math.sin(Math.PI * x));
    if (sinVal === 0) return Number.POSITIVE_INFINITY;
    return Math.log(Math.PI / sinVal) - logGamma(1 - x);
  }
  const shifted = x - 1;
  let sum = LANCZOS_COEFFS[0];
  for (let i = 1; i < LANCZOS_COEFFS.length; i++) {
    sum += LANCZOS_COEFFS[i] / (shifted + i);
  }
  const t = shifted + LANCZOS_G + 0.5;
  return 0.5 * Math.log(2 * Math.PI) + (shifted + 0.5) * Math.log(t) - t + Math.log(sum);
}

/**
 * Regularized lower incomplete gamma function P(a, x) = gamma(a, x) / Gamma(a).
 */
export function regularizedGammaP(a: number, x: number): number {
  if (!Number.isFinite(a) || !Number.isFinite(x) || a <= 0 || x < 0) {
    if (x === Number.POSITIVE_INFINITY && a > 0) return 1;
    return Number.NaN;
  }
  if (x === 0) return 0;
  if (x < a + 1) {
    return gammaSeriesP(a, x);
  }
  return Math.max(0, 1 - gammaContinuedFractionQ(a, x));
}

/**
 * Regularized upper incomplete gamma function Q(a, x) = Gamma(a, x) / Gamma(a).
 */
export function regularizedGammaQ(a: number, x: number): number {
  if (!Number.isFinite(a) || !Number.isFinite(x) || a <= 0 || x < 0) {
    if (x === Number.POSITIVE_INFINITY && a > 0) return 0;
    return Number.NaN;
  }
  if (x === 0) return 1;
  if (x < a + 1) {
    return Math.max(0, 1 - gammaSeriesP(a, x));
  }
  return gammaContinuedFractionQ(a, x);
}

function gammaSeriesP(a: number, x: number): number {
  const maxIter = 500;
  const eps = 1e-14;
  let ap = a;
  let term = 1 / a;
  let sum = term;
  for (let n = 1; n <= maxIter; n++) {
    ap += 1;
    term *= x / ap;
    sum += term;
    if (Math.abs(term) <= Math.abs(sum) * eps) {
      break;
    }
  }
  return Math.min(1, Math.max(0, sum * Math.exp(-x + a * Math.log(x) - logGamma(a))));
}

function gammaContinuedFractionQ(a: number, x: number): number {
  const maxIter = 500;
  const eps = 1e-14;
  const fpMin = 1e-300;
  let b = x + 1 - a;
  let c = 1 / fpMin;
  let d = 1 / (Math.abs(b) < fpMin ? fpMin : b);
  let h = d;
  for (let i = 1; i <= maxIter; i++) {
    const an = -i * (i - a);
    b += 2;
    d = an * d + b;
    if (Math.abs(d) < fpMin) d = fpMin;
    c = b + an / c;
    if (Math.abs(c) < fpMin) c = fpMin;
    d = 1 / d;
    const del = d * c;
    h *= del;
    if (Math.abs(del - 1) <= eps) {
      break;
    }
  }
  return Math.min(1, Math.max(0, Math.exp(-x + a * Math.log(x) - logGamma(a)) * h));
}

/**
 * Continued fraction helper for the regularized incomplete beta function I_x(a, b).
 */
function betaContinuedFraction(a: number, b: number, x: number): number {
  const maxIter = 500;
  const eps = 1e-14;
  const fpMin = 1e-300;

  const qab = a + b;
  const qap = a + 1;
  const qam = a - 1;
  let c = 1;
  let d = 1 - (qab * x) / qap;
  if (Math.abs(d) < fpMin) d = fpMin;
  d = 1 / d;
  let h = d;

  for (let m = 1; m <= maxIter; m++) {
    const m2 = 2 * m;
    // Even step
    let aa = (m * (b - m) * x) / ((qam + m2) * (a + m2));
    d = 1 + aa * d;
    if (Math.abs(d) < fpMin) d = fpMin;
    c = 1 + aa / c;
    if (Math.abs(c) < fpMin) c = fpMin;
    d = 1 / d;
    h *= d * c;

    // Odd step
    aa = (-(a + m) * (qab + m) * x) / ((a + m2) * (qap + m2));
    d = 1 + aa * d;
    if (Math.abs(d) < fpMin) d = fpMin;
    c = 1 + aa / c;
    if (Math.abs(c) < fpMin) c = fpMin;
    d = 1 / d;
    const del = d * c;
    h *= del;

    if (Math.abs(del - 1) <= eps) {
      break;
    }
  }
  return h;
}

/**
 * Regularized incomplete beta function I_x(a, b) for x in [0, 1], a > 0, b > 0.
 */
export function regularizedIncompleteBeta(x: number, a: number, b: number): number {
  if (!Number.isFinite(x) || !Number.isFinite(a) || !Number.isFinite(b) || a <= 0 || b <= 0) {
    return Number.NaN;
  }
  if (x < 0 || x > 1) return Number.NaN;
  if (x === 0) return 0;
  if (x === 1) return 1;

  const lnBt =
    logGamma(a + b) -
    logGamma(a) -
    logGamma(b) +
    a * Math.log(x) +
    b * Math.log(1 - x);
  const bt = Math.exp(lnBt);

  if (x < (a + 1) / (a + b + 2)) {
    return Math.min(1, Math.max(0, (bt * betaContinuedFraction(a, b, x)) / a));
  }
  return Math.min(1, Math.max(0, 1 - (bt * betaContinuedFraction(b, a, 1 - x)) / b));
}

/**
 * Standard normal cumulative distribution function Phi(z).
 */
export function normalCdf(z: number): number {
  if (Number.isNaN(z)) return Number.NaN;
  if (z === Number.POSITIVE_INFINITY) return 1;
  if (z === Number.NEGATIVE_INFINITY) return 0;
  if (z === 0) return 0.5;
  const x = Math.abs(z) * Math.SQRT1_2;
  const p = regularizedGammaP(0.5, x * x);
  return z > 0 ? 0.5 * (1 + p) : 0.5 * (1 - p);
}

/**
 * Standard normal probability density function phi(z).
 */
export function normalPdf(z: number): number {
  if (!Number.isFinite(z)) return Number.isNaN(z) ? Number.NaN : 0;
  return Math.exp(-0.5 * z * z) / Math.sqrt(2 * Math.PI);
}

/**
 * Inverse standard normal CDF (Acklam rational approximation, refined with one Halley step).
 * Accuracy < 1e-12 across (0, 1).
 */
export function normalQuantile(p: number): number {
  if (Number.isNaN(p) || p < 0 || p > 1) return Number.NaN;
  if (p === 0) return Number.NEGATIVE_INFINITY;
  if (p === 1) return Number.POSITIVE_INFINITY;
  if (p === 0.5) return 0;

  // Coefficients in rational approximations (Peter J. Acklam).
  const a1 = -3.969683028665376e1;
  const a2 = 2.209460984245205e2;
  const a3 = -2.759285104469687e2;
  const a4 = 1.38357751867269e2;
  const a5 = -3.066479806614716e1;
  const a6 = 2.506628277459239;

  const b1 = -5.447609879822406e1;
  const b2 = 1.615858368580409e2;
  const b3 = -1.556989798598866e2;
  const b4 = 6.680131188771972e1;
  const b5 = -1.328068155288572e1;

  const c1 = -7.784894002430293e-3;
  const c2 = -3.223964580411365e-1;
  const c3 = -2.400758277161838;
  const c4 = -2.549732539343734;
  const c5 = 4.374664141464968;
  const c6 = 2.938163982698783;

  const d1 = 7.784695709041462e-3;
  const d2 = 3.224671290700398e-1;
  const d3 = 2.445134137142996;
  const d4 = 3.754408661907416;

  const pLow = 0.02425;
  const pHigh = 1 - pLow;

  let x: number;
  if (p < pLow) {
    const q = Math.sqrt(-2 * Math.log(p));
    x =
      (((((c1 * q + c2) * q + c3) * q + c4) * q + c5) * q + c6) /
      ((((d1 * q + d2) * q + d3) * q + d4) * q + 1);
  } else if (p <= pHigh) {
    const q = p - 0.5;
    const r = q * q;
    x =
      ((((((a1 * r + a2) * r + a3) * r + a4) * r + a5) * r + a6) * q) /
      (((((b1 * r + b2) * r + b3) * r + b4) * r + b5) * r + 1);
  } else {
    const q = Math.sqrt(-2 * Math.log(1 - p));
    x =
      -(((((c1 * q + c2) * q + c3) * q + c4) * q + c5) * q + c6) /
      ((((d1 * q + d2) * q + d3) * q + d4) * q + 1);
  }

  // One Halley refinement step for near-machine-precision accuracy.
  const err = normalCdf(x) - p;
  const pdf = normalPdf(x);
  if (pdf > 1e-300) {
    const u = err / pdf;
    x = x - u / (1 + 0.5 * x * u);
  }
  return x;
}

/**
 * Student's t probability density function.
 */
function studentTPdf(t: number, df: number): number {
  const lnCoeff = logGamma((df + 1) / 2) - logGamma(df / 2) - 0.5 * Math.log(df * Math.PI);
  return Math.exp(lnCoeff - ((df + 1) / 2) * Math.log(1 + (t * t) / df));
}

/**
 * Student's t cumulative distribution function F(t; df).
 */
export function studentTCdf(t: number, df: number): number {
  if (Number.isNaN(t) || Number.isNaN(df) || df <= 0) return Number.NaN;
  if (df === Number.POSITIVE_INFINITY) return normalCdf(t);
  if (t === Number.POSITIVE_INFINITY) return 1;
  if (t === Number.NEGATIVE_INFINITY) return 0;
  if (t === 0) return 0.5;

  const x = df / (df + t * t);
  const ib = regularizedIncompleteBeta(x, df / 2, 0.5);
  return t > 0 ? 1 - 0.5 * ib : 0.5 * ib;
}

/**
 * Exact two-sided p-value for a Student's t statistic with df degrees of freedom.
 */
export function studentTPValueTwoSided(t: number, df: number): number {
  if (Number.isNaN(t) || Number.isNaN(df) || df <= 0) return Number.NaN;
  if (!Number.isFinite(t)) return 0;
  if (df === Number.POSITIVE_INFINITY) return 2 * (1 - normalCdf(Math.abs(t)));
  if (t === 0) return 1;
  const x = df / (df + t * t);
  return Math.min(1, Math.max(0, regularizedIncompleteBeta(x, df / 2, 0.5)));
}

/**
 * Student's t quantile function F^{-1}(p; df) for p in (0, 1) and df > 0.
 */
export function studentTQuantile(p: number, df: number): number {
  if (Number.isNaN(p) || Number.isNaN(df) || p < 0 || p > 1 || df <= 0) {
    return Number.NaN;
  }
  if (p === 0) return Number.NEGATIVE_INFINITY;
  if (p === 1) return Number.POSITIVE_INFINITY;
  if (p === 0.5) return 0;
  if (df === Number.POSITIVE_INFINITY) return normalQuantile(p);

  // Exact closed forms for df = 1 (Cauchy) and df = 2.
  if (df === 1) {
    return Math.tan(Math.PI * (p - 0.5));
  }
  if (df === 2) {
    return (2 * p - 1) / Math.sqrt(2 * p * (1 - p));
  }

  // Exploit symmetry: solve for upper tail q in (0.5, 1) and restore sign.
  const isLower = p < 0.5;
  const targetP = isLower ? 1 - p : p;

  // Cornish-Fisher expansion as starting guess.
  const z = normalQuantile(targetP);
  const z2 = z * z;
  const z3 = z2 * z;
  const z5 = z3 * z2;
  const z7 = z5 * z2;
  let x =
    z +
    (z3 + z) / (4 * df) +
    (5 * z5 + 16 * z3 + 3 * z) / (96 * df * df) +
    (3 * z7 + 19 * z5 + 17 * z3 - 15 * z) / (384 * df * df * df);
  if (!Number.isFinite(x) || x <= 0) x = Math.max(z, 0.5);

  // Establish a guaranteed bracket [lo, hi] where CDF(lo) <= targetP <= CDF(hi).
  let lo = 0;
  let hi = Math.max(x * 2, 1);
  while (studentTCdf(hi, df) < targetP && hi < 1e12) {
    hi *= 2;
  }

  // Safeguarded Newton-Raphson with bisection fallback.
  for (let i = 0; i < 80; i++) {
    const f = studentTCdf(x, df) - targetP;
    if (Math.abs(f) <= 1e-13) break;
    if (f < 0) lo = x;
    else hi = x;

    const pdf = studentTPdf(x, df);
    let next = pdf > 1e-300 ? x - f / pdf : Number.NaN;
    if (!Number.isFinite(next) || next <= lo || next >= hi) {
      next = 0.5 * (lo + hi);
    }
    if (Math.abs(next - x) <= 1e-13 * (1 + Math.abs(x))) {
      x = next;
      break;
    }
    x = next;
  }

  return isLower ? -x : x;
}

/**
 * Upper-tail chi-square p-value P(X >= chi2) for X ~ chi^2(df).
 */
export function chiSquarePValue(chi2: number, df: number): number {
  if (Number.isNaN(chi2) || Number.isNaN(df) || df <= 0) return Number.NaN;
  if (chi2 <= 0) return 1;
  if (chi2 === Number.POSITIVE_INFINITY) return 0;
  return regularizedGammaQ(df / 2, chi2 / 2);
}
