/**
 * Scatterplot Matrix (SPLOM / GGally::ggpairs) pure TypeScript engine.
 * Pivots tidy long (variable, value, obsId, group) into aligned numeric vectors,
 * computes pairwise Pearson r + approximate p-value stars, OLS lines, and per-group KDEs.
 */

export interface SplomTidyRow {
  variable: string;
  value: number;
  obsId: string;
  group?: string;
}

export interface SplomPairStat {
  rowVar: number;
  colVar: number;
  r: number;
  pValue: number;
  stars: string;
  slope: number;
  intercept: number;
  n: number;
}

export interface SplomKdeCurve {
  group: string;
  points: Array<{ x: number; d: number }>;
}

export interface SplomResult {
  variables: string[];
  groups: string[];
  matrix: Array<{ obsId: string; group: string; values: Array<number | null> }>;
  extents: Array<[number, number]>;
  pairStats: SplomPairStat[];
  diagKdes: SplomKdeCurve[][];
}

function erfApprox(z: number): number {
  const sign = z < 0 ? -1 : 1;
  const x = Math.abs(z) / Math.SQRT2;
  const t = 1 / (1 + 0.3275911 * x);
  const y = 1 - (((((1.061405429 * t - 1.453152027) * t) + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-x * x);
  return sign * y;
}

function corrPValue(r: number, n: number): number {
  if (n < 4) return 1;
  const clamped = Math.max(-0.999999, Math.min(0.999999, r));
  const t = Math.abs(clamped) * Math.sqrt((n - 2) / (1 - clamped * clamped));
  return Math.max(0, Math.min(1, 1 - erfApprox(t)));
}

function pStars(p: number): string {
  if (p < 0.001) return "***";
  if (p < 0.01) return "**";
  if (p < 0.05) return "*";
  return "";
}

function kdeCurve(values: number[], min: number, max: number, steps = 28): Array<{ x: number; d: number }> {
  const n = values.length;
  if (n < 2 || max <= min) return [];
  const mean = values.reduce((a, v) => a + v, 0) / n;
  const sd = Math.sqrt(values.reduce((a, v) => a + (v - mean) ** 2, 0) / (n - 1));
  const bw = Math.max((max - min) * 0.06, 1.06 * (sd > 0 ? sd : (max - min) * 0.2) * Math.pow(n, -0.2));
  const out: Array<{ x: number; d: number }> = [];
  const norm = 1 / (n * bw * Math.sqrt(2 * Math.PI));
  for (let i = 0; i < steps; i++) {
    const x = min + ((max - min) * i) / (steps - 1);
    let sum = 0;
    for (let j = 0; j < n; j++) {
      const u = (x - values[j]) / bw;
      sum += Math.exp(-0.5 * u * u);
    }
    out.push({ x, d: sum * norm });
  }
  return out;
}

export function computeSplomPairs(rows: readonly SplomTidyRow[], maxVars = 6): SplomResult | null {
  const varSet = new Set<string>();
  const obsMap = new Map<string, { group: string; vals: Map<string, number> }>();
  const groupSet = new Set<string>();

  for (const r of rows) {
    const vName = r.variable.trim();
    const obsId = r.obsId.trim();
    if (!vName || !obsId || !Number.isFinite(r.value)) continue;
    varSet.add(vName);
    const grp = (r.group ?? "All").trim() || "All";
    groupSet.add(grp);
    if (!obsMap.has(obsId)) obsMap.set(obsId, { group: grp, vals: new Map() });
    obsMap.get(obsId)!.vals.set(vName, r.value);
  }

  const variables = Array.from(varSet).slice(0, Math.max(2, maxVars));
  if (variables.length < 2 || obsMap.size < 3) {
    return null;
  }

  const groups = Array.from(groupSet).sort();
  const matrix = Array.from(obsMap.entries()).map(([obsId, rec]) => ({
    obsId,
    group: rec.group,
    values: variables.map((v) => rec.vals.get(v) ?? null)
  }));

  const extents: Array<[number, number]> = variables.map((_, vi) => {
    let mn = Infinity;
    let mx = -Infinity;
    for (const row of matrix) {
      const val = row.values[vi];
      if (val !== null) {
        if (val < mn) mn = val;
        if (val > mx) mx = val;
      }
    }
    if (!Number.isFinite(mn) || !Number.isFinite(mx)) return [0, 1];
    if (mn === mx) return [mn - 1, mx + 1];
    const pad = (mx - mn) * 0.06;
    return [mn - pad, mx + pad];
  });

  const pairStats: SplomPairStat[] = [];
  for (let i = 0; i < variables.length; i++) {
    for (let j = i + 1; j < variables.length; j++) {
      const xs: number[] = [];
      const ys: number[] = [];
      for (const row of matrix) {
        const vx = row.values[j];
        const vy = row.values[i];
        if (vx !== null && vy !== null) {
          xs.push(vx);
          ys.push(vy);
        }
      }
      const n = xs.length;
      if (n < 3) {
        pairStats.push({ rowVar: i, colVar: j, r: 0, pValue: 1, stars: "", slope: 0, intercept: 0, n });
        continue;
      }
      const mx = xs.reduce((a, v) => a + v, 0) / n;
      const my = ys.reduce((a, v) => a + v, 0) / n;
      let sxx = 0;
      let syy = 0;
      let sxy = 0;
      for (let k = 0; k < n; k++) {
        const dx = xs[k] - mx;
        const dy = ys[k] - my;
        sxx += dx * dx;
        syy += dy * dy;
        sxy += dx * dy;
      }
      const r = sxx > 0 && syy > 0 ? sxy / Math.sqrt(sxx * syy) : 0;
      const slope = sxx > 0 ? sxy / sxx : 0;
      const intercept = my - slope * mx;
      const pValue = corrPValue(r, n);
      pairStats.push({ rowVar: i, colVar: j, r, pValue, stars: pStars(pValue), slope, intercept, n });
    }
  }

  const diagKdes: SplomKdeCurve[][] = variables.map((_, vi) => {
    const [mn, mx] = extents[vi];
    return groups.map((g) => {
      const vals = matrix
        .filter((row) => row.group === g && row.values[vi] !== null)
        .map((row) => row.values[vi] as number);
      return { group: g, points: kdeCurve(vals, mn, mx) };
    });
  });

  return { variables, groups, matrix, extents, pairStats, diagKdes };
}
