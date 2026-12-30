/**
 * Bump / Rank Trajectory engine.
 * Deterministic rankings per period with tie averaging/stable ordering and rank deltas.
 */

export interface BumpInputRow {
  entity: string;
  period: string | number;
  value: number;
}

export interface BumpPoint {
  entity: string;
  period: string;
  periodIndex: number;
  value: number;
  rank: number; // 1 = highest value
}

export interface BumpSeries {
  entity: string;
  points: BumpPoint[];
  startRank: number;
  endRank: number;
  rankDelta: number; // startRank - endRank (positive = moved UP toward #1)
}

export interface BumpResult {
  periods: string[];
  series: BumpSeries[];
  maxRank: number;
}

function comparePeriods(a: string | number, b: string | number): number {
  const na = typeof a === "number" ? a : Number(a);
  const nb = typeof b === "number" ? b : Number(b);
  if (Number.isFinite(na) && Number.isFinite(nb)) {
    return na - nb;
  }
  const da = Date.parse(String(a));
  const db = Date.parse(String(b));
  if (Number.isFinite(da) && Number.isFinite(db)) {
    return da - db;
  }
  return String(a).localeCompare(String(b));
}

export function computeBumpRankings(
  rows: readonly BumpInputRow[],
  options: { ascendingIsBetter?: boolean } = {}
): BumpResult {
  const asc = Boolean(options.ascendingIsBetter);
  const clean = rows.filter(
    (r) =>
      String(r.entity ?? "").trim() !== "" &&
      String(r.period ?? "").trim() !== "" &&
      Number.isFinite(r.value)
  );
  if (clean.length === 0) {
    return { periods: [], series: [], maxRank: 0 };
  }

  // Unique periods sorted chronologically/numerically
  const periodMap = new Map<string, string | number>();
  for (const r of clean) {
    const key = String(r.period).trim();
    if (!periodMap.has(key)) {
      periodMap.set(key, r.period);
    }
  }
  const periods = Array.from(periodMap.keys()).sort((ka, kb) =>
    comparePeriods(periodMap.get(ka)!, periodMap.get(kb)!)
  );
  const periodIndexMap = new Map<string, number>();
  periods.forEach((p, idx) => periodIndexMap.set(p, idx));

  // Aggregate duplicate (entity, period) by mean
  const cellSum = new Map<string, { sum: number; count: number; entity: string; period: string }>();
  for (const r of clean) {
    const entity = String(r.entity).trim();
    const period = String(r.period).trim();
    const k = `${entity}\u0000${period}`;
    const prev = cellSum.get(k);
    if (prev) {
      prev.sum += r.value;
      prev.count += 1;
    } else {
      cellSum.set(k, { sum: r.value, count: 1, entity, period });
    }
  }

  const byPeriod = new Map<string, Array<{ entity: string; value: number }>>();
  for (const entry of cellSum.values()) {
    const list = byPeriod.get(entry.period) ?? [];
    list.push({ entity: entry.entity, value: entry.sum / entry.count });
    byPeriod.set(entry.period, list);
  }

  const byEntity = new Map<string, BumpPoint[]>();
  let maxRank = 0;

  for (const period of periods) {
    const pIdx = periodIndexMap.get(period)!;
    const list = byPeriod.get(period) ?? [];
    list.sort((a, b) => {
      const diff = asc ? a.value - b.value : b.value - a.value;
      return diff !== 0 ? diff : a.entity.localeCompare(b.entity);
    });
    list.forEach((item, idx) => {
      const rank = idx + 1;
      if (rank > maxRank) maxRank = rank;
      const pts = byEntity.get(item.entity) ?? [];
      pts.push({
        entity: item.entity,
        period,
        periodIndex: pIdx,
        value: item.value,
        rank
      });
      byEntity.set(item.entity, pts);
    });
  }

  const series: BumpSeries[] = Array.from(byEntity.entries()).map(([entity, pts]) => {
    pts.sort((a, b) => a.periodIndex - b.periodIndex);
    const startRank = pts[0].rank;
    const endRank = pts[pts.length - 1].rank;
    return {
      entity,
      points: pts,
      startRank,
      endRank,
      rankDelta: startRank - endRank
    };
  });

  series.sort((a, b) => a.endRank - b.endRank || a.entity.localeCompare(b.entity));
  return { periods, series, maxRank };
}
