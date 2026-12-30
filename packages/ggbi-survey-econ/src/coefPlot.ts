/**
 * Multi-Model Coefficient Plot (dwplot / dot-and-whisker) engine.
 * Computes 90% and 95% confidence intervals, null-hypothesis significance, and vertical dodge offsets.
 */

export interface CoefInputRow {
  term: string;
  estimate: number;
  se: number;
  model?: string | null;
}

export interface CoefPoint {
  term: string;
  model: string;
  estimate: number;
  se: number;
  ci90Lower: number;
  ci90Upper: number;
  ci95Lower: number;
  ci95Upper: number;
  significant: boolean;
  dodgeOffset: number; // centered in [-0.32, +0.32]
}

export interface CoefPlotResult {
  terms: string[];
  models: string[];
  points: CoefPoint[];
  nullValue: number;
  minX: number;
  maxX: number;
}

const Z_90 = 1.6448536269514722;
const Z_95 = 1.959963984540054;

export function computeMultiModelCoefs(
  rows: readonly CoefInputRow[],
  options: { nullValue?: number } = {}
): CoefPlotResult {
  const nullValue = Number.isFinite(options.nullValue) ? (options.nullValue as number) : 0;
  const clean = rows.filter(
    (r) =>
      String(r.term ?? "").trim() !== "" &&
      Number.isFinite(r.estimate) &&
      Number.isFinite(r.se) &&
      r.se >= 0
  );

  if (clean.length === 0) {
    return {
      terms: [],
      models: [],
      points: [],
      nullValue,
      minX: nullValue - 1,
      maxX: nullValue + 1
    };
  }

  const terms: string[] = [];
  const termSet = new Set<string>();
  const models: string[] = [];
  const modelSet = new Set<string>();

  for (const r of clean) {
    const t = String(r.term).trim();
    const m = String(r.model ?? "Model 1").trim() || "Model 1";
    if (!termSet.has(t)) {
      termSet.add(t);
      terms.push(t);
    }
    if (!modelSet.has(m)) {
      modelSet.add(m);
      models.push(m);
    }
  }

  const modelIdx = new Map<string, number>();
  models.forEach((m, i) => modelIdx.set(m, i));
  const mCount = models.length;
  const spread = mCount > 1 ? Math.min(0.64, (mCount - 1) * 0.22) : 0;

  let minX = nullValue;
  let maxX = nullValue;

  const points: CoefPoint[] = clean.map((r) => {
    const term = String(r.term).trim();
    const model = String(r.model ?? "Model 1").trim() || "Model 1";
    const ci90Lower = r.estimate - Z_90 * r.se;
    const ci90Upper = r.estimate + Z_90 * r.se;
    const ci95Lower = r.estimate - Z_95 * r.se;
    const ci95Upper = r.estimate + Z_95 * r.se;
    const significant = ci95Lower > nullValue || ci95Upper < nullValue;
    const idx = modelIdx.get(model) ?? 0;
    const dodgeOffset = mCount > 1 ? -spread * 0.5 + (idx / (mCount - 1)) * spread : 0;

    if (ci95Lower < minX) minX = ci95Lower;
    if (ci95Upper > maxX) maxX = ci95Upper;

    return {
      term,
      model,
      estimate: r.estimate,
      se: r.se,
      ci90Lower,
      ci90Upper,
      ci95Lower,
      ci95Upper,
      significant,
      dodgeOffset
    };
  });

  return {
    terms,
    models,
    points,
    nullValue,
    minX,
    maxX
  };
}
