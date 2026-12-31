/**
 * Diurnal Load Carpet Heatmap (Day x Hour) & Sorted Load Duration Curve engine.
 */

export interface LoadInputRow {
  day: string;
  hour: number;
  load: number;
}

export interface LoadCarpetCell {
  day: string;
  dayIndex: number;
  hour: number;
  load: number;
}

export interface LoadDurationPoint {
  pctExceedance: number; // 0..100
  load: number;
}

export interface LoadDurationResult {
  cells: LoadCarpetCell[];
  days: string[];
  hours: number[];
  durationCurve: LoadDurationPoint[];
  minLoad: number;
  maxLoad: number;
  meanLoad: number;
  baseloadP95: number; // exceeded 95% of the time (5th percentile)
  peakP05: number; // exceeded 5% of the time (95th percentile)
  loadFactor: number; // mean / max
}

export function computeLoadDurationCarpet(rows: readonly LoadInputRow[]): LoadDurationResult | null {
  const valid = rows.filter(
    (r) =>
      r.day.trim().length > 0 &&
      Number.isFinite(r.hour) &&
      Number.isFinite(r.load)
  );
  if (valid.length === 0) {
    return null;
  }

  const daySet = new Set<string>();
  const hourSet = new Set<number>();
  const agg = new Map<string, { sum: number; count: number }>();
  const loads: number[] = [];

  for (const r of valid) {
    const day = r.day.trim();
    const hour = Math.max(0, Math.min(23, Math.round(r.hour)));
    daySet.add(day);
    hourSet.add(hour);
    const key = `${day}\u0000${hour}`;
    const cur = agg.get(key);
    if (cur) {
      cur.sum += r.load;
      cur.count += 1;
    } else {
      agg.set(key, { sum: r.load, count: 1 });
    }
    loads.push(r.load);
  }

  const days = Array.from(daySet).sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
  const hours = Array.from(hourSet).sort((a, b) => a - b);
  const dayIdx = new Map(days.map((d, i) => [d, i]));

  const cells: LoadCarpetCell[] = [];
  for (const [k, v] of agg.entries()) {
    const [day, hStr] = k.split("\u0000");
    cells.push({
      day,
      dayIndex: dayIdx.get(day) ?? 0,
      hour: Number(hStr),
      load: v.sum / v.count
    });
  }

  const sortedDesc = loads.slice().sort((a, b) => b - a);
  const n = sortedDesc.length;
  const maxLoad = sortedDesc[0];
  const minLoad = sortedDesc[n - 1];
  const meanLoad = loads.reduce((acc, v) => acc + v, 0) / n;

  const pctAt = (p: number): number => {
    const idx = Math.max(0, Math.min(n - 1, Math.floor((p / 100) * (n - 1))));
    return sortedDesc[idx];
  };

  // Sample up to 200 points cleanly along the duration curve
  const steps = Math.min(n, 200);
  const durationCurve: LoadDurationPoint[] = [];
  for (let i = 0; i < steps; i++) {
    const frac = steps === 1 ? 0 : i / (steps - 1);
    const idx = Math.min(n - 1, Math.round(frac * (n - 1)));
    durationCurve.push({
      pctExceedance: frac * 100,
      load: sortedDesc[idx]
    });
  }

  return {
    cells,
    days,
    hours,
    durationCurve,
    minLoad,
    maxLoad,
    meanLoad,
    baseloadP95: pctAt(95),
    peakP05: pctAt(5),
    loadFactor: maxLoad > 0 ? meanLoad / maxLoad : 0
  };
}
