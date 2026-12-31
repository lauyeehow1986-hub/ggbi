/**
 * HR 9-Box Talent Grid (Performance x Potential) pure TypeScript engine.
 * Auto-detects discrete 1-3 scores or continuous metrics binned into terciles,
 * with deterministic Mulberry32 jitter inside each box.
 */

export interface NineBoxInputRow {
  employee: string;
  performance: number;
  potential: number;
  group?: string;
  rowIndex?: number;
}

export interface NineBoxPoint {
  employee: string;
  group: string;
  performanceRaw: number;
  potentialRaw: number;
  perfBin: 0 | 1 | 2; // Low, Moderate, High
  potBin: 0 | 1 | 2; // Low, Moderate, High
  cellLabel: string;
  jx: number; // 0.12..0.88 inside cell
  jy: number; // 0.12..0.88 inside cell
  rowIndex: number;
}

export interface NineBoxCellSummary {
  perfBin: 0 | 1 | 2;
  potBin: 0 | 1 | 2;
  label: string;
  count: number;
  pct: number;
}

export interface NineBoxResult {
  points: NineBoxPoint[];
  cells: NineBoxCellSummary[];
  totalEmployees: number;
  topTalentPct: number; // cell (2, 2)
  flightRiskCount: number; // cell (2, 1) + (2, 2)
}

const CELL_LABELS: readonly (readonly [string, string, string])[] = [
  ["Underperformer", "Effective", "Trusted Pro"],       // Low Potential (row 0)
  ["Inconsistent", "Core Player", "High Performer"],    // Mod Potential (row 1)
  ["Enigma / Rough", "Future Leader", "Top Talent"]     // High Potential (row 2)
];

function mulberry32(seed: number): () => number {
  let t = seed >>> 0;
  return () => {
    t += 0x6d2b79f5;
    let r = Math.imul(t ^ (t >>> 15), 1 | t);
    r ^= r + Math.imul(r ^ (r >>> 7), 61 | r);
    return ((r ^ (r >>> 14)) >>> 0) / 4294967296;
  };
}

function binToTercile(values: readonly number[], v: number): 0 | 1 | 2 {
  const unique = Array.from(new Set(values));
  const all123 = unique.length <= 3 && unique.every((u) => u === 1 || u === 2 || u === 3);
  if (all123) {
    return (Math.max(1, Math.min(3, Math.round(v))) - 1) as 0 | 1 | 2;
  }
  const sorted = values.slice().sort((a, b) => a - b);
  const q33 = sorted[Math.floor((sorted.length - 1) / 3)];
  const q67 = sorted[Math.floor(((sorted.length - 1) * 2) / 3)];
  if (v <= q33) return 0;
  if (v <= q67) return 1;
  return 2;
}

export function computeNineBoxGrid(
  rows: readonly NineBoxInputRow[],
  seed = 42
): NineBoxResult | null {
  const valid = rows.filter(
    (r) =>
      Number.isFinite(r.performance) &&
      Number.isFinite(r.potential)
  );
  if (valid.length === 0) {
    return null;
  }

  const perfs = valid.map((r) => r.performance);
  const pots = valid.map((r) => r.potential);
  const rng = mulberry32(seed);
  const counts = new Int32Array(9);

  const points: NineBoxPoint[] = valid.map((r, i) => {
    const perfBin = binToTercile(perfs, r.performance);
    const potBin = binToTercile(pots, r.potential);
    counts[potBin * 3 + perfBin] += 1;
    return {
      employee: r.employee.trim() || `Emp ${i + 1}`,
      group: (r.group ?? "All").trim() || "All",
      performanceRaw: r.performance,
      potentialRaw: r.potential,
      perfBin,
      potBin,
      cellLabel: CELL_LABELS[potBin][perfBin],
      jx: 0.14 + rng() * 0.72,
      jy: 0.16 + rng() * 0.68,
      rowIndex: r.rowIndex ?? i
    };
  });

  const total = points.length;
  const cells: NineBoxCellSummary[] = [];
  for (let pot = 0 as 0 | 1 | 2; pot <= 2; pot = (pot + 1) as 0 | 1 | 2) {
    for (let perf = 0 as 0 | 1 | 2; perf <= 2; perf = (perf + 1) as 0 | 1 | 2) {
      const c = counts[pot * 3 + perf];
      cells.push({
        perfBin: perf,
        potBin: pot,
        label: CELL_LABELS[pot][perf],
        count: c,
        pct: total > 0 ? (c / total) * 100 : 0
      });
    }
  }

  return {
    points,
    cells,
    totalEmployees: total,
    topTalentPct: total > 0 ? (counts[8] / total) * 100 : 0,
    flightRiskCount: counts[5] + counts[8]
  };
}
