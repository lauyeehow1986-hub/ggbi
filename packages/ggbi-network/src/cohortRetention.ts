export interface CohortRetentionRecord {
  cohort: string;
  period: string | number;
  value: number;
}

export interface CohortCell {
  cohort: string;
  period: number;
  periodLabel: string;
  value: number;
  retentionPct: number;
}

export interface CohortRow {
  cohort: string;
  baseSize: number;
  basePeriod: number;
  cells: CohortCell[];
}

export interface AverageRetentionPoint {
  period: number;
  periodLabel: string;
  weightedRetentionPct: number;
  totalValue: number;
  totalBaseSize: number;
  cohortCount: number;
}

export interface CohortRetentionResult {
  cohorts: string[];
  periods: number[];
  periodLabels: string[];
  rows: CohortRow[];
  matrix: Array<Array<CohortCell | null>>;
  averageCurve: AverageRetentionPoint[];
  overallBaseSize: number;
}

function compareStrings(a: string, b: string): number {
  if (a < b) return -1;
  if (a > b) return 1;
  return 0;
}

function parsePeriodOrder(
  period: string | number,
  fallbackMap: Map<string, number>
): { order: number; label: string } {
  if (typeof period === "number") {
    return { order: period, label: String(period) };
  }
  const trimmed = period.trim();
  const match = /[-+]?\d+(?:\.\d+)?/.exec(trimmed);
  if (match) {
    const parsed = Number(match[0]);
    if (Number.isFinite(parsed)) {
      return { order: parsed, label: trimmed };
    }
  }
  let assigned = fallbackMap.get(trimmed);
  if (assigned === undefined) {
    assigned = fallbackMap.size;
    fallbackMap.set(trimmed, assigned);
  }
  return { order: assigned, label: trimmed };
}

export function computeCohortRetention(
  records: readonly CohortRetentionRecord[]
): CohortRetentionResult {
  const cohortSet = new Set<string>();
  const periodLabelByNum = new Map<number, string>();
  const cohortPeriodValues = new Map<string, Map<number, number>>();
  const fallbackOrderMap = new Map<string, number>();

  for (let i = 0; i < records.length; i++) {
    const rec = records[i];
    const cohort = rec.cohort.trim();
    if (!cohort || !Number.isFinite(rec.value) || rec.value < 0) continue;
    if (typeof rec.period === "number" && !Number.isFinite(rec.period)) continue;
    if (typeof rec.period === "string" && !rec.period.trim()) continue;

    const { order, label } = parsePeriodOrder(rec.period, fallbackOrderMap);
    cohortSet.add(cohort);
    if (!periodLabelByNum.has(order)) {
      periodLabelByNum.set(order, label);
    }

    let periodMap = cohortPeriodValues.get(cohort);
    if (!periodMap) {
      periodMap = new Map<number, number>();
      cohortPeriodValues.set(cohort, periodMap);
    }
    periodMap.set(order, (periodMap.get(order) ?? 0) + rec.value);
  }

  const cohorts = Array.from(cohortSet).sort(compareStrings);
  const periods = Array.from(periodLabelByNum.keys()).sort((a, b) => a - b);
  const periodLabels = periods.map((p) => periodLabelByNum.get(p) as string);

  if (cohorts.length === 0 || periods.length === 0) {
    return {
      cohorts: [],
      periods: [],
      periodLabels: [],
      rows: [],
      matrix: [],
      averageCurve: [],
      overallBaseSize: 0
    };
  }

  const rows: CohortRow[] = [];
  const matrix: Array<Array<CohortCell | null>> = [];
  let overallBaseSize = 0;

  for (let c = 0; c < cohorts.length; c++) {
    const cohort = cohorts[c];
    const pMap = cohortPeriodValues.get(cohort) as Map<number, number>;
    const presentPeriods = Array.from(pMap.keys()).sort((a, b) => a - b);

    // Base size is period 0 when present, otherwise minimum period for this cohort
    const basePeriod = pMap.has(0) ? 0 : presentPeriods[0];
    const baseSize = pMap.get(basePeriod) ?? 0;
    overallBaseSize += baseSize;

    const cells: CohortCell[] = [];
    const matrixRow: Array<CohortCell | null> = new Array(periods.length).fill(null);

    for (let p = 0; p < periods.length; p++) {
      const period = periods[p];
      const value = pMap.get(period);
      if (value === undefined) continue;

      const retentionPct = baseSize > 0 ? (value / baseSize) * 100 : 0;
      const cell: CohortCell = {
        cohort,
        period,
        periodLabel: periodLabels[p],
        value,
        retentionPct
      };
      cells.push(cell);
      matrixRow[p] = cell;
    }

    rows.push({
      cohort,
      baseSize,
      basePeriod,
      cells
    });
    matrix.push(matrixRow);
  }

  const averageCurve: AverageRetentionPoint[] = [];
  for (let p = 0; p < periods.length; p++) {
    let totalValue = 0;
    let totalBaseSize = 0;
    let cohortCount = 0;

    for (let c = 0; c < rows.length; c++) {
      const cell = matrix[c][p];
      const baseSize = rows[c].baseSize;
      if (cell !== null && baseSize > 0) {
        totalValue += cell.value;
        totalBaseSize += baseSize;
        cohortCount += 1;
      }
    }

    averageCurve.push({
      period: periods[p],
      periodLabel: periodLabels[p],
      weightedRetentionPct:
        totalBaseSize > 0 ? (totalValue / totalBaseSize) * 100 : 0,
      totalValue,
      totalBaseSize,
      cohortCount
    });
  }

  return {
    cohorts,
    periods,
    periodLabels,
    rows,
    matrix,
    averageCurve,
    overallBaseSize
  };
}
