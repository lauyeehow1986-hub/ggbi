import type { GGScaleType } from "./types.js";

export interface ContinuousScale {
  readonly type: "linear" | "log10" | "sqrt";
  readonly domain: readonly [number, number];
  readonly range: readonly [number, number];
  scale(value: number): number;
  invert(pixel: number): number;
  ticks(count?: number): number[];
}

export interface BandScale {
  readonly type: "band";
  readonly domain: readonly string[];
  readonly range: readonly [number, number];
  scale(value: string): number;
  bandwidth(): number;
  step(): number;
  center(value: string): number;
  ticks(): string[];
}

export interface TimeScale {
  readonly type: "time";
  readonly domain: readonly [Date, Date];
  readonly range: readonly [number, number];
  scale(value: Date | number): number;
  invert(pixel: number): Date;
  ticks(count?: number): Date[];
}

export type AnyScale = ContinuousScale | BandScale | TimeScale;

const NICE_MULTIPLIERS = [1, 2, 5, 10] as const;

const TIME_STEPS_MS: readonly number[] = [
  1_000, // 1s
  5_000, // 5s
  15_000, // 15s
  30_000, // 30s
  60_000, // 1m
  5 * 60_000, // 5m
  15 * 60_000, // 15m
  30 * 60_000, // 30m
  3_600_000, // 1h
  3 * 3_600_000, // 3h
  6 * 3_600_000, // 6h
  12 * 3_600_000, // 12h
  86_400_000, // 1d
  2 * 86_400_000, // 2d
  7 * 86_400_000, // 1w
  14 * 86_400_000, // 2w
  30 * 86_400_000, // ~1mo
  90 * 86_400_000, // ~1q
  365 * 86_400_000 // ~1y
];

function sanitizeRange(range: readonly [number, number]): readonly [number, number] {
  const r0 = Number.isFinite(range[0]) ? range[0] : 0;
  const r1 = Number.isFinite(range[1]) ? range[1] : 1;
  return [r0, r1];
}

function niceStep(span: number, targetCount: number): number {
  const safeCount = Math.max(1, Math.trunc(Number.isFinite(targetCount) ? targetCount : 5));
  const rawStep = Math.abs(span) / safeCount;
  if (!Number.isFinite(rawStep) || rawStep <= 0) {
    return 1;
  }
  const exponent = Math.floor(Math.log10(rawStep));
  const power = Math.pow(10, exponent);
  const normalized = rawStep / power;
  for (const mult of NICE_MULTIPLIERS) {
    if (normalized <= mult) {
      return mult * power;
    }
  }
  return 10 * power;
}

function computeNiceLinearTicks(d0: number, d1: number, count = 5): number[] {
  if (!Number.isFinite(d0) || !Number.isFinite(d1)) {
    return [0];
  }
  if (d0 === d1) {
    return [d0];
  }
  const lo = Math.min(d0, d1);
  const hi = Math.max(d0, d1);
  const span = hi - lo;
  const step = niceStep(span, count);
  const eps = step * 1e-10;
  const start = Math.ceil((lo - eps) / step) * step;
  const stop = Math.floor((hi + eps) / step) * step;
  const result: number[] = [];
  if (start > stop + eps) {
    return [lo, hi];
  }
  // Guard against excessive loop counts on pathological inputs
  const maxTicks = Math.min(500, Math.max(2, Math.trunc(count) * 4 + 4));
  for (let v = start; v <= stop + eps && result.length < maxTicks; v += step) {
    // Clean floating-point noise such as 0.30000000000000004
    const rounded = Math.abs(v) < step * 1e-9 ? 0 : Number(v.toPrecision(12));
    result.push(rounded);
  }
  if (result.length === 0) {
    return [lo, hi];
  }
  return d0 <= d1 ? result : result.reverse();
}

/**
 * Create a linear continuous scale with graceful degenerate-domain handling.
 */
export function createLinearScale(
  domain: readonly [number, number],
  range: readonly [number, number]
): ContinuousScale {
  const safeRange = sanitizeRange(range);
  const d0 = Number.isFinite(domain[0]) ? domain[0] : 0;
  const d1 = Number.isFinite(domain[1]) ? domain[1] : d0;
  const safeDomain: readonly [number, number] = [d0, d1];
  const dSpan = d1 - d0;
  const rSpan = safeRange[1] - safeRange[0];
  const rMid = (safeRange[0] + safeRange[1]) * 0.5;

  return {
    type: "linear",
    domain: safeDomain,
    range: safeRange,
    scale(value: number): number {
      if (!Number.isFinite(value)) {
        return rMid;
      }
      if (dSpan === 0) {
        return rMid;
      }
      return safeRange[0] + ((value - d0) / dSpan) * rSpan;
    },
    invert(pixel: number): number {
      if (!Number.isFinite(pixel) || rSpan === 0 || dSpan === 0) {
        return d0;
      }
      return d0 + ((pixel - safeRange[0]) / rSpan) * dSpan;
    },
    ticks(count = 5): number[] {
      return computeNiceLinearTicks(d0, d1, count);
    }
  };
}

function sanitizeLog10Domain(domain: readonly [number, number]): readonly [number, number] {
  const raw0 = domain[0];
  const raw1 = domain[1];
  const valid0 = Number.isFinite(raw0) && raw0 > 0;
  const valid1 = Number.isFinite(raw1) && raw1 > 0;

  if (!valid0 && !valid1) {
    return [1, 10];
  }
  if (valid0 && valid1) {
    return [raw0, raw1];
  }
  const positive = valid0 ? raw0 : raw1;
  const floor = Math.max(1e-12, Math.min(1, positive / 10));
  return valid0 ? [raw0, floor] : [floor, raw1];
}

/**
 * Create a base-10 logarithmic scale.
 * Non-positive domain bounds and inputs are clamped to strictly positive values
 * so `scale`, `invert`, and `ticks` never produce `NaN` or `Infinity`.
 */
export function createLog10Scale(
  domain: readonly [number, number],
  range: readonly [number, number]
): ContinuousScale {
  const safeRange = sanitizeRange(range);
  const safeDomain = sanitizeLog10Domain(domain);
  const [d0, d1] = safeDomain;
  const minPos = Math.min(d0, d1);
  const log0 = Math.log10(d0);
  const log1 = Math.log10(d1);
  const logSpan = log1 - log0;
  const rSpan = safeRange[1] - safeRange[0];
  const rMid = (safeRange[0] + safeRange[1]) * 0.5;

  return {
    type: "log10",
    domain: safeDomain,
    range: safeRange,
    scale(value: number): number {
      if (Number.isNaN(value)) {
        return rMid;
      }
      if (logSpan === 0) {
        return rMid;
      }
      const clamped = Number.isFinite(value) && value > 0 ? value : value === Infinity ? Math.max(d0, d1) : minPos;
      return safeRange[0] + ((Math.log10(clamped) - log0) / logSpan) * rSpan;
    },
    invert(pixel: number): number {
      if (!Number.isFinite(pixel) || rSpan === 0 || logSpan === 0) {
        return d0;
      }
      const exp = log0 + ((pixel - safeRange[0]) / rSpan) * logSpan;
      const clampedExp = Math.max(-300, Math.min(300, exp));
      return Math.pow(10, clampedExp);
    },
    ticks(count = 5): number[] {
      if (d0 === d1) {
        return [d0];
      }
      const lo = Math.min(d0, d1);
      const hi = Math.max(d0, d1);
      const pMin = Math.floor(Math.log10(lo));
      const pMax = Math.ceil(Math.log10(hi));
      const eps = 1e-12;
      const out: number[] = [];

      for (let p = pMin; p <= pMax; p++) {
        const val = Math.pow(10, p);
        if (val >= lo * (1 - eps) && val <= hi * (1 + eps)) {
          out.push(Number(val.toPrecision(12)));
        }
      }

      // If spanning less than ~2 decades, add 2x and 5x subdivisions for readability
      if (out.length < Math.min(3, Math.max(2, count))) {
        const detailed: number[] = [];
        for (let p = pMin; p <= pMax; p++) {
          for (const mult of [1, 2, 5]) {
            const val = mult * Math.pow(10, p);
            if (val >= lo * (1 - eps) && val <= hi * (1 + eps)) {
              detailed.push(Number(val.toPrecision(12)));
            }
          }
        }
        if (detailed.length > out.length) {
          return d0 <= d1 ? detailed : detailed.reverse();
        }
      }

      if (out.length === 0) {
        return d0 <= d1 ? [lo, hi] : [hi, lo];
      }
      return d0 <= d1 ? out : out.reverse();
    }
  };
}

/**
 * Create a square-root continuous scale.
 * Negative domain bounds and inputs are clamped to `0` to avoid `NaN`.
 */
export function createSqrtScale(
  domain: readonly [number, number],
  range: readonly [number, number]
): ContinuousScale {
  const safeRange = sanitizeRange(range);
  const d0 = Number.isFinite(domain[0]) ? Math.max(0, domain[0]) : 0;
  const d1 = Number.isFinite(domain[1]) ? Math.max(0, domain[1]) : d0;
  const safeDomain: readonly [number, number] = [d0, d1];
  const s0 = Math.sqrt(d0);
  const s1 = Math.sqrt(d1);
  const sSpan = s1 - s0;
  const rSpan = safeRange[1] - safeRange[0];
  const rMid = (safeRange[0] + safeRange[1]) * 0.5;

  return {
    type: "sqrt",
    domain: safeDomain,
    range: safeRange,
    scale(value: number): number {
      if (!Number.isFinite(value)) {
        return rMid;
      }
      if (sSpan === 0) {
        return rMid;
      }
      const clamped = Math.max(0, value);
      return safeRange[0] + ((Math.sqrt(clamped) - s0) / sSpan) * rSpan;
    },
    invert(pixel: number): number {
      if (!Number.isFinite(pixel) || rSpan === 0 || sSpan === 0) {
        return d0;
      }
      const s = s0 + ((pixel - safeRange[0]) / rSpan) * sSpan;
      const nonNeg = Math.max(0, s);
      return nonNeg * nonNeg;
    },
    ticks(count = 5): number[] {
      return computeNiceLinearTicks(d0, d1, count).filter((t) => t >= 0);
    }
  };
}

/**
 * Create a categorical band scale with optional inner/outer padding ratios.
 */
export function createBandScale(
  domain: readonly string[],
  range: readonly [number, number],
  paddingInner = 0.1,
  paddingOuter = 0.05
): BandScale {
  const safeRange = sanitizeRange(range);
  const uniqueDomain: string[] = [];
  const indexMap = new Map<string, number>();
  for (const label of domain) {
    if (!indexMap.has(label)) {
      indexMap.set(label, uniqueDomain.length);
      uniqueDomain.push(label);
    }
  }

  const innerPad = Number.isFinite(paddingInner) ? Math.max(0, Math.min(0.99, paddingInner)) : 0.1;
  const outerPad = Number.isFinite(paddingOuter) ? Math.max(0, Math.min(1, paddingOuter)) : 0.05;
  const n = uniqueDomain.length;
  const minR = Math.min(safeRange[0], safeRange[1]);
  const span = Math.abs(safeRange[1] - safeRange[0]);
  const rMid = (safeRange[0] + safeRange[1]) * 0.5;

  const denom = n === 0 ? 1 : Math.max(1, n - innerPad + outerPad * 2);
  const stepSize = n === 0 ? 0 : span / denom;
  const bw = n === 0 ? 0 : Math.max(0, stepSize * (1 - innerPad));
  const start = minR + outerPad * stepSize;
  const reversed = safeRange[0] > safeRange[1];

  function startPos(idx: number): number {
    if (reversed) {
      return safeRange[0] - outerPad * stepSize - idx * stepSize - bw;
    }
    return start + idx * stepSize;
  }

  return {
    type: "band",
    domain: uniqueDomain,
    range: safeRange,
    scale(value: string): number {
      const idx = indexMap.get(value);
      if (idx === undefined || n === 0) {
        return rMid;
      }
      return startPos(idx);
    },
    bandwidth(): number {
      return bw;
    },
    step(): number {
      return stepSize;
    },
    center(value: string): number {
      const idx = indexMap.get(value);
      if (idx === undefined || n === 0) {
        return rMid;
      }
      return startPos(idx) + bw * 0.5;
    },
    ticks(): string[] {
      return [...uniqueDomain];
    }
  };
}

function toEpochMs(value: Date | number): number {
  if (value instanceof Date) {
    return value.getTime();
  }
  return value;
}

/**
 * Create a time scale mapping `Date` or epoch-ms numbers onto a numeric pixel range.
 */
export function createTimeScale(
  domain: readonly [Date | number, Date | number],
  range: readonly [number, number]
): TimeScale {
  const safeRange = sanitizeRange(range);
  const raw0 = toEpochMs(domain[0]);
  const raw1 = toEpochMs(domain[1]);
  const ms0 = Number.isFinite(raw0) ? raw0 : 0;
  const ms1 = Number.isFinite(raw1) ? raw1 : ms0;
  const safeDomain: readonly [Date, Date] = [new Date(ms0), new Date(ms1)];
  const dSpan = ms1 - ms0;
  const rSpan = safeRange[1] - safeRange[0];
  const rMid = (safeRange[0] + safeRange[1]) * 0.5;

  return {
    type: "time",
    domain: safeDomain,
    range: safeRange,
    scale(value: Date | number): number {
      const ms = toEpochMs(value);
      if (!Number.isFinite(ms) || dSpan === 0) {
        return rMid;
      }
      return safeRange[0] + ((ms - ms0) / dSpan) * rSpan;
    },
    invert(pixel: number): Date {
      if (!Number.isFinite(pixel) || rSpan === 0 || dSpan === 0) {
        return new Date(ms0);
      }
      return new Date(ms0 + ((pixel - safeRange[0]) / rSpan) * dSpan);
    },
    ticks(count = 5): Date[] {
      if (ms0 === ms1) {
        return [new Date(ms0)];
      }
      const lo = Math.min(ms0, ms1);
      const hi = Math.max(ms0, ms1);
      const span = hi - lo;
      const safeCount = Math.max(1, Math.trunc(Number.isFinite(count) ? count : 5));
      const targetStep = span / safeCount;
      let step = TIME_STEPS_MS[TIME_STEPS_MS.length - 1];
      for (const candidate of TIME_STEPS_MS) {
        if (candidate >= targetStep) {
          step = candidate;
          break;
        }
      }
      if (targetStep < TIME_STEPS_MS[0]) {
        step = niceStep(span, safeCount);
      } else if (targetStep > step) {
        step = niceStep(span, safeCount);
      }

      const start = Math.ceil(lo / step) * step;
      const result: Date[] = [];
      const maxTicks = Math.min(200, Math.max(2, safeCount * 3 + 2));
      for (let t = start; t <= hi && result.length < maxTicks; t += step) {
        result.push(new Date(t));
      }
      if (result.length === 0) {
        result.push(new Date(lo), new Date(hi));
      }
      return ms0 <= ms1 ? result : result.reverse();
    }
  };
}

export function createScale(
  type: "linear" | "log10" | "sqrt",
  domain: readonly [number, number],
  range: readonly [number, number]
): ContinuousScale;
export function createScale(
  type: "band",
  domain: readonly string[],
  range: readonly [number, number]
): BandScale;
export function createScale(
  type: "time",
  domain: readonly [Date | number, Date | number],
  range: readonly [number, number]
): TimeScale;
export function createScale(
  type: GGScaleType,
  domain: readonly [number, number] | readonly string[] | readonly [Date | number, Date | number],
  range: readonly [number, number]
): AnyScale {
  switch (type) {
    case "log10":
      return createLog10Scale(domain as readonly [number, number], range);
    case "sqrt":
      return createSqrtScale(domain as readonly [number, number], range);
    case "band":
      return createBandScale(domain as readonly string[], range);
    case "time":
      return createTimeScale(domain as readonly [Date | number, Date | number], range);
    case "linear":
    default:
      return createLinearScale(domain as readonly [number, number], range);
  }
}
