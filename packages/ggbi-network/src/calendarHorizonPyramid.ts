/**
 * Calendar heatmap, horizon chart, and population pyramid engines.
 * Zero-dependency, pure TypeScript, CSP-safe, deterministic.
 */

function compareStrings(a: string, b: string): number {
  if (a < b) return -1;
  if (a > b) return 1;
  return 0;
}

function pad2(n: number): string {
  return n < 10 ? `0${n}` : String(n);
}

function pad4(n: number): string {
  return String(n).padStart(4, "0");
}

function median(values: readonly number[]): number {
  if (values.length === 0) return 0;
  const sorted = values.slice().sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1
    ? sorted[mid]
    : (sorted[mid - 1] + sorted[mid]) / 2;
}

// ---------------------------------------------------------------------------
// 1. Calendar Heatmap
// ---------------------------------------------------------------------------

export interface CalendarHeatmapInput {
  date: string | Date;
  value: number;
}

export interface CalendarHeatmapCell {
  date: string;
  year: number;
  month: number;
  day: number;
  /** 0 = Sunday .. 6 = Saturday. */
  weekday: number;
  /** 0-based Sunday-anchored week column index within the year. */
  weekIndex: number;
  /** 0-based day index within the year. */
  dayOfYear: number;
  value: number;
  count: number;
}

export interface CalendarYearSummary {
  year: number;
  totalValue: number;
  meanValue: number;
  minValue: number;
  maxValue: number;
  activeDays: number;
  maxWeekIndex: number;
}

export interface CalendarHeatmapResult {
  cells: CalendarHeatmapCell[];
  minValue: number;
  maxValue: number;
  yearSummaries: CalendarYearSummary[];
}

interface ParsedIsoDate {
  key: string;
  year: number;
  month: number;
  day: number;
  weekday: number;
  dayOfYear: number;
  weekIndex: number;
}

const MS_PER_DAY = 86_400_000;
const ISO_DATE_RE = /^(\d{4})-(\d{2})-(\d{2})(?:[T\s].*)?$/;

function parseIsoDateSafe(input: string | Date): ParsedIsoDate | null {
  let year: number;
  let month: number;
  let day: number;

  if (input instanceof Date) {
    if (Number.isNaN(input.getTime())) return null;
    year = input.getUTCFullYear();
    month = input.getUTCMonth() + 1;
    day = input.getUTCDate();
  } else {
    const trimmed = String(input ?? "").trim();
    if (!trimmed) return null;
    const match = ISO_DATE_RE.exec(trimmed);
    if (match) {
      year = Number(match[1]);
      month = Number(match[2]);
      day = Number(match[3]);
      if (month < 1 || month > 12 || day < 1 || day > 31) return null;
      const check = new Date(Date.UTC(year, month - 1, day));
      if (
        check.getUTCFullYear() !== year ||
        check.getUTCMonth() + 1 !== month ||
        check.getUTCDate() !== day
      ) {
        return null;
      }
    } else {
      const parsed = Date.parse(trimmed);
      if (!Number.isFinite(parsed)) return null;
      const dt = new Date(parsed);
      year = dt.getUTCFullYear();
      month = dt.getUTCMonth() + 1;
      day = dt.getUTCDate();
    }
  }

  const utcMs = Date.UTC(year, month - 1, day);
  const dt = new Date(utcMs);
  const weekday = dt.getUTCDay();
  const jan1Ms = Date.UTC(year, 0, 1);
  const jan1Weekday = new Date(jan1Ms).getUTCDay();
  const dayOfYear = Math.floor((utcMs - jan1Ms) / MS_PER_DAY);
  const weekIndex = Math.floor((dayOfYear + jan1Weekday) / 7);

  return {
    key: `${pad4(year)}-${pad2(month)}-${pad2(day)}`,
    year,
    month,
    day,
    weekday,
    dayOfYear,
    weekIndex
  };
}

/**
 * Aggregate daily observations into a Sunday-aligned calendar heatmap grid
 * with per-year summaries. Safe against invalid dates and timezone drift.
 */
export function computeCalendarHeatmap(
  rows: readonly CalendarHeatmapInput[]
): CalendarHeatmapResult {
  const map = new Map<string, CalendarHeatmapCell>();

  for (let i = 0; i < rows.length; i++) {
    const raw = rows[i];
    if (!Number.isFinite(raw.value)) continue;
    const parsed = parseIsoDateSafe(raw.date);
    if (!parsed) continue;

    const existing = map.get(parsed.key);
    if (existing) {
      existing.value += raw.value;
      existing.count += 1;
    } else {
      map.set(parsed.key, {
        date: parsed.key,
        year: parsed.year,
        month: parsed.month,
        day: parsed.day,
        weekday: parsed.weekday,
        weekIndex: parsed.weekIndex,
        dayOfYear: parsed.dayOfYear,
        value: raw.value,
        count: 1
      });
    }
  }

  const cells = Array.from(map.values()).sort((a, b) => compareStrings(a.date, b.date));
  if (cells.length === 0) {
    return {
      cells: [],
      minValue: 0,
      maxValue: 0,
      yearSummaries: []
    };
  }

  let minValue = Number.POSITIVE_INFINITY;
  let maxValue = Number.NEGATIVE_INFINITY;
  const yearMap = new Map<number, CalendarYearSummary>();

  for (let i = 0; i < cells.length; i++) {
    const cell = cells[i];
    if (cell.value < minValue) minValue = cell.value;
    if (cell.value > maxValue) maxValue = cell.value;

    let summary = yearMap.get(cell.year);
    if (!summary) {
      summary = {
        year: cell.year,
        totalValue: cell.value,
        meanValue: cell.value,
        minValue: cell.value,
        maxValue: cell.value,
        activeDays: 1,
        maxWeekIndex: cell.weekIndex
      };
      yearMap.set(cell.year, summary);
    } else {
      summary.totalValue += cell.value;
      summary.activeDays += 1;
      if (cell.value < summary.minValue) summary.minValue = cell.value;
      if (cell.value > summary.maxValue) summary.maxValue = cell.value;
      if (cell.weekIndex > summary.maxWeekIndex) summary.maxWeekIndex = cell.weekIndex;
    }
  }

  const yearSummaries = Array.from(yearMap.values()).sort((a, b) => a.year - b.year);
  for (let i = 0; i < yearSummaries.length; i++) {
    const s = yearSummaries[i];
    s.meanValue = s.activeDays > 0 ? s.totalValue / s.activeDays : 0;
  }

  return {
    cells,
    minValue,
    maxValue,
    yearSummaries
  };
}

// ---------------------------------------------------------------------------
// 2. Horizon Chart
// ---------------------------------------------------------------------------

export interface HorizonRowInput {
  x: string | number;
  value: number;
  series?: string | null;
}

export interface HorizonChartOptions {
  /** Number of positive/negative layered bands per side (clamped to 1..8, default 4). */
  bands?: number;
  /** Baseline strategy: "zero" (default), "median", or explicit numeric baseline. */
  baseline?: "zero" | "median" | number;
}

export interface HorizonBand {
  series: string;
  bandIndex: number;
  sign: 1 | -1;
  /** Layered magnitudes clamped strictly to [0, bandSize]. */
  values: number[];
  maxValue: number;
}

export interface HorizonSeries {
  series: string;
  baseline: number;
  maxAbs: number;
  bandSize: number;
  xValues: Array<string | number>;
  rawValues: number[];
  deviations: number[];
  bands: HorizonBand[];
}

export interface HorizonChartResult {
  series: HorizonSeries[];
  bands: HorizonBand[];
  bandCount: number;
  maxAbs: number;
  bandSize: number;
  xValues: Array<string | number>;
}

function sortXValues(values: Array<string | number>): Array<string | number> {
  const allNumeric = values.every((v) => typeof v === "number" && Number.isFinite(v));
  if (allNumeric) {
    return (values as number[]).slice().sort((a, b) => a - b);
  }
  return values.slice().sort((a, b) => compareStrings(String(a), String(b)));
}

/**
 * Split one or more time series around a baseline (0, median, or constant)
 * and fold positive and negative deviations into clamped layered horizon bands.
 */
export function computeHorizonChart(
  rows: readonly HorizonRowInput[],
  opts: HorizonChartOptions = {}
): HorizonChartResult {
  const rawBandCount = opts.bands ?? 4;
  const bandCount = Math.max(
    1,
    Math.min(8, Number.isFinite(rawBandCount) ? Math.floor(rawBandCount) : 4)
  );
  const baselineOpt = opts.baseline ?? "zero";

  const seriesMap = new Map<string, Map<string, { x: string | number; value: number }>>();
  const globalXMap = new Map<string, string | number>();

  for (let i = 0; i < rows.length; i++) {
    const raw = rows[i];
    if (!Number.isFinite(raw.value)) continue;
    const seriesTrim =
      raw.series !== null && raw.series !== undefined ? String(raw.series).trim() : "";
    const seriesName = seriesTrim.length > 0 ? seriesTrim : "default";

    const xKey = typeof raw.x === "number" ? `n:${raw.x}` : `s:${String(raw.x)}`;
    if (typeof raw.x === "number" && !Number.isFinite(raw.x)) continue;

    globalXMap.set(xKey, raw.x);

    let xMap = seriesMap.get(seriesName);
    if (!xMap) {
      xMap = new Map<string, { x: string | number; value: number }>();
      seriesMap.set(seriesName, xMap);
    }

    const existing = xMap.get(xKey);
    if (existing) {
      existing.value += raw.value;
    } else {
      xMap.set(xKey, { x: raw.x, value: raw.value });
    }
  }

  const seriesNames = Array.from(seriesMap.keys()).sort(compareStrings);
  if (seriesNames.length === 0) {
    return {
      series: [],
      bands: [],
      bandCount,
      maxAbs: 0,
      bandSize: 0,
      xValues: []
    };
  }

  const xValues = sortXValues(Array.from(globalXMap.values()));
  const allBands: HorizonBand[] = [];
  const seriesResults: HorizonSeries[] = [];
  let globalMaxAbs = 0;

  for (let s = 0; s < seriesNames.length; s++) {
    const name = seriesNames[s];
    const xMap = seriesMap.get(name)!;
    const entries = Array.from(xMap.values());
    const seriesX = sortXValues(entries.map((e) => e.x));
    const rawValues = seriesX.map((x) => {
      const k = typeof x === "number" ? `n:${x}` : `s:${String(x)}`;
      return xMap.get(k)!.value;
    });

    const baseline =
      typeof baselineOpt === "number" && Number.isFinite(baselineOpt)
        ? baselineOpt
        : baselineOpt === "median"
          ? median(rawValues)
          : 0;

    const deviations = rawValues.map((v) => v - baseline);
    let seriesMaxAbs = 0;
    for (let i = 0; i < deviations.length; i++) {
      const a = Math.abs(deviations[i]);
      if (a > seriesMaxAbs) seriesMaxAbs = a;
    }
    if (seriesMaxAbs > globalMaxAbs) globalMaxAbs = seriesMaxAbs;

    const bandSize = seriesMaxAbs > 0 ? seriesMaxAbs / bandCount : 0;
    const seriesBands: HorizonBand[] = [];

    for (const sign of [1, -1] as const) {
      for (let b = 0; b < bandCount; b++) {
        const lo = b * bandSize;
        let maxValue = 0;
        const values = deviations.map((d) => {
          const mag = sign === 1 ? Math.max(0, d) : Math.max(0, -d);
          const clipped = bandSize > 0 ? Math.min(bandSize, Math.max(0, mag - lo)) : 0;
          if (clipped > maxValue) maxValue = clipped;
          return clipped;
        });

        const band: HorizonBand = {
          series: name,
          bandIndex: b,
          sign,
          values,
          maxValue
        };
        seriesBands.push(band);
        allBands.push(band);
      }
    }

    seriesResults.push({
      series: name,
      baseline,
      maxAbs: seriesMaxAbs,
      bandSize,
      xValues: seriesX,
      rawValues,
      deviations,
      bands: seriesBands
    });
  }

  return {
    series: seriesResults,
    bands: allBands,
    bandCount,
    maxAbs: globalMaxAbs,
    bandSize: globalMaxAbs > 0 ? globalMaxAbs / bandCount : 0,
    xValues
  };
}

// ---------------------------------------------------------------------------
// 3. Population Pyramid
// ---------------------------------------------------------------------------

export interface PopulationPyramidInput {
  ageGroup: string;
  group: string;
  value: number;
}

export interface PopulationPyramidBand {
  ageGroup: string;
  leftValue: number;
  rightValue: number;
  /** Negative value for left-side diverging bar rendering. */
  leftSigned: number;
  /** Positive value for right-side diverging bar rendering. */
  rightSigned: number;
  leftPct: number;
  rightPct: number;
  leftPctSigned: number;
  rightPctSigned: number;
  totalValue: number;
  /** Left / Right ratio, or null when rightValue === 0. */
  ratio: number | null;
}

export interface PopulationPyramidResult {
  leftGroup: string | null;
  rightGroup: string | null;
  bands: PopulationPyramidBand[];
  totalLeft: number;
  totalRight: number;
  grandTotal: number;
  maxAbsValue: number;
  maxAbsPct: number;
  /** Overall Left / Right ratio, or null when totalRight === 0. */
  overallRatio: number | null;
}

function compareAgeGroups(a: string, b: string): number {
  const ma = /^(\d+)/.exec(a.trim());
  const mb = /^(\d+)/.exec(b.trim());
  if (ma && mb) {
    const na = Number(ma[1]);
    const nb = Number(mb[1]);
    if (na !== nb) return na - nb;
  }
  return compareStrings(a, b);
}

/**
 * Align the first two distinct cohorts into a symmetric left/right population
 * pyramid with totals, within-cohort percentage shares, maxima, and ratios.
 */
export function computePopulationPyramid(
  rows: readonly PopulationPyramidInput[]
): PopulationPyramidResult {
  const groups: string[] = [];
  const groupSet = new Set<string>();
  const bandMap = new Map<string, { left: number; right: number }>();

  for (let i = 0; i < rows.length; i++) {
    const raw = rows[i];
    const ageGroup = String(raw.ageGroup ?? "").trim();
    const group = String(raw.group ?? "").trim();
    if (!ageGroup || !group || !Number.isFinite(raw.value) || raw.value < 0) continue;

    if (!groupSet.has(group)) {
      if (groups.length < 2) {
        groups.push(group);
        groupSet.add(group);
      } else {
        continue;
      }
    }

    let bucket = bandMap.get(ageGroup);
    if (!bucket) {
      bucket = { left: 0, right: 0 };
      bandMap.set(ageGroup, bucket);
    }

    if (group === groups[0]) {
      bucket.left += raw.value;
    } else if (group === groups[1]) {
      bucket.right += raw.value;
    }
  }

  const leftGroup = groups[0] ?? null;
  const rightGroup = groups[1] ?? null;
  const ageGroups = Array.from(bandMap.keys()).sort(compareAgeGroups);

  if (ageGroups.length === 0 || !leftGroup) {
    return {
      leftGroup: null,
      rightGroup: null,
      bands: [],
      totalLeft: 0,
      totalRight: 0,
      grandTotal: 0,
      maxAbsValue: 0,
      maxAbsPct: 0,
      overallRatio: null
    };
  }

  let totalLeft = 0;
  let totalRight = 0;
  for (let i = 0; i < ageGroups.length; i++) {
    const bucket = bandMap.get(ageGroups[i])!;
    totalLeft += bucket.left;
    totalRight += bucket.right;
  }

  let maxAbsValue = 0;
  let maxAbsPct = 0;

  const bands: PopulationPyramidBand[] = ageGroups.map((ageGroup) => {
    const bucket = bandMap.get(ageGroup)!;
    const leftValue = bucket.left;
    const rightValue = bucket.right;
    const leftPct = totalLeft > 0 ? (leftValue / totalLeft) * 100 : 0;
    const rightPct = totalRight > 0 ? (rightValue / totalRight) * 100 : 0;

    if (leftValue > maxAbsValue) maxAbsValue = leftValue;
    if (rightValue > maxAbsValue) maxAbsValue = rightValue;
    if (leftPct > maxAbsPct) maxAbsPct = leftPct;
    if (rightPct > maxAbsPct) maxAbsPct = rightPct;

    return {
      ageGroup,
      leftValue,
      rightValue,
      leftSigned: -leftValue,
      rightSigned: rightValue,
      leftPct,
      rightPct,
      leftPctSigned: -leftPct,
      rightPctSigned: rightPct,
      totalValue: leftValue + rightValue,
      ratio: rightValue > 0 ? leftValue / rightValue : null
    };
  });

  const grandTotal = totalLeft + totalRight;
  const overallRatio = totalRight > 0 ? totalLeft / totalRight : null;

  return {
    leftGroup,
    rightGroup,
    bands,
    totalLeft,
    totalRight,
    grandTotal,
    maxAbsValue,
    maxAbsPct,
    overallRatio
  };
}
