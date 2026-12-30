/**
 * Taylor Diagram (Model Skill) engine.
 * Supports BOTH:
 *   1. Raw paired series: observed (X), predicted (Y), model (color/label)
 *   2. Pre-aggregated stats: correlation r in [-1, 1] (X), model SD (Y), ref SD (Y2)
 *
 * Satisfies exact Law of Cosines:
 *   crmsd^2 = sigmaModel^2 + sigmaRef^2 - 2 * sigmaModel * sigmaRef * r
 */

export interface TaylorInputRow {
  x: number; // observed value OR correlation r (in pre-aggregated mode)
  y: number; // predicted value OR model SD
  y2?: number | null; // optional ref SD (pre-aggregated mode)
  model?: string | null;
}

export interface TaylorModelPoint {
  model: string;
  stdDev: number;
  refStdDev: number;
  normStdDev: number;
  correlation: number;
  crmsd: number;
  bias: number;
  skillScore: number; // Taylor (2001) Skill Score in [0, 1]
  // Cartesian coordinates in SD space (r = cos(theta), x = sd*r, y = sd*sin(theta))
  coordX: number;
  coordY: number;
}

export interface TaylorDiagramResult {
  mode: "paired_series" | "summary_stats";
  refStdDev: number;
  maxStdDev: number;
  hasNegativeCorrelation: boolean;
  models: TaylorModelPoint[];
}

function sampleStats(vals: readonly number[]): { mean: number; sd: number } {
  const n = vals.length;
  if (n === 0) return { mean: 0, sd: 0 };
  const mean = vals.reduce((a, b) => a + b, 0) / n;
  const denom = n > 1 ? n - 1 : 1;
  const variance = vals.reduce((a, b) => a + (b - mean) * (b - mean), 0) / denom;
  return { mean, sd: Math.sqrt(Math.max(0, variance)) };
}

function taylorSkillScore(r: number, normSd: number): number {
  if (!Number.isFinite(r) || !Number.isFinite(normSd) || normSd <= 0) return 0;
  const r0 = 1.0;
  const num = 4 * Math.pow(1 + r, 4);
  const ratio = normSd + 1 / normSd;
  const denom = ratio * ratio * Math.pow(1 + r0, 4);
  return denom > 0 ? Math.max(0, Math.min(1, num / denom)) : 0;
}

export function computeTaylorDiagram(
  rows: readonly TaylorInputRow[],
  options: { showNegativeR?: boolean } = {}
): TaylorDiagramResult {
  const clean = rows.filter((r) => Number.isFinite(r.x) && Number.isFinite(r.y));
  if (clean.length === 0) {
    return {
      mode: "paired_series",
      refStdDev: 1,
      maxStdDev: 1.5,
      hasNegativeCorrelation: Boolean(options.showNegativeR),
      models: []
    };
  }

  // Detect pre-aggregated summary input: explicit positive y2 (ref SD) on every row & x in [-1, 1] & y > 0
  const isSummary =
    clean.length <= 40 &&
    clean.every(
      (r) =>
        typeof r.y2 === "number" &&
        Number.isFinite(r.y2) &&
        r.y2 > 0 &&
        r.x >= -1 &&
        r.x <= 1 &&
        r.y >= 0
    );

  const models: TaylorModelPoint[] = [];
  let refStdDev = 0;

  if (isSummary) {
    refStdDev = clean.reduce((a, b) => a + (b.y2 as number), 0) / clean.length;
    clean.forEach((r, idx) => {
      const refSd = r.y2 as number;
      const sd = Math.max(0, r.y);
      const corr = Math.max(-1, Math.min(1, r.x));
      const crmsdSq = Math.max(0, sd * sd + refSd * refSd - 2 * sd * refSd * corr);
      const crmsd = Math.sqrt(crmsdSq);
      const normSd = refSd > 0 ? sd / refSd : 0;
      const sinT = Math.sqrt(Math.max(0, 1 - corr * corr));
      models.push({
        model: String(r.model ?? `Model ${idx + 1}`).trim() || `Model ${idx + 1}`,
        stdDev: sd,
        refStdDev: refSd,
        normStdDev: normSd,
        correlation: corr,
        crmsd,
        bias: 0,
        skillScore: taylorSkillScore(corr, normSd),
        coordX: sd * corr,
        coordY: sd * sinT
      });
    });
  } else {
    const byModel = new Map<string, Array<{ obs: number; pred: number }>>();
    for (const r of clean) {
      const m = String(r.model ?? "Model 1").trim() || "Model 1";
      const list = byModel.get(m) ?? [];
      list.push({ obs: r.x, pred: r.y });
      byModel.set(m, list);
    }

    const refSds: number[] = [];
    for (const [model, pts] of byModel.entries()) {
      if (pts.length < 2) continue;
      const obsArr = pts.map((p) => p.obs);
      const predArr = pts.map((p) => p.pred);
      const obsStats = sampleStats(obsArr);
      const predStats = sampleStats(predArr);
      const refSd = obsStats.sd;
      const sd = predStats.sd;
      refSds.push(refSd);

      let covSum = 0;
      for (let i = 0; i < pts.length; i++) {
        covSum += (obsArr[i] - obsStats.mean) * (predArr[i] - predStats.mean);
      }
      const denom = (pts.length - 1) * refSd * sd;
      const corr = denom > 0 ? Math.max(-1, Math.min(1, covSum / denom)) : 0;
      const crmsdSq = Math.max(0, sd * sd + refSd * refSd - 2 * sd * refSd * corr);
      const crmsd = Math.sqrt(crmsdSq);
      const normSd = refSd > 0 ? sd / refSd : 0;
      const sinT = Math.sqrt(Math.max(0, 1 - corr * corr));

      models.push({
        model,
        stdDev: sd,
        refStdDev: refSd,
        normStdDev: normSd,
        correlation: corr,
        crmsd,
        bias: predStats.mean - obsStats.mean,
        skillScore: taylorSkillScore(corr, normSd),
        coordX: sd * corr,
        coordY: sd * sinT
      });
    }
    refStdDev = refSds.length > 0 ? refSds.reduce((a, b) => a + b, 0) / refSds.length : 1;
  }

  models.sort((a, b) => b.skillScore - a.skillScore || a.model.localeCompare(b.model));
  const rawMax = Math.max(refStdDev * 1.25, ...models.map((m) => m.stdDev * 1.12), 0.1);
  const hasNeg = Boolean(options.showNegativeR) || models.some((m) => m.correlation < 0);

  return {
    mode: isSummary ? "summary_stats" : "paired_series",
    refStdDev: refStdDev > 0 ? refStdDev : 1,
    maxStdDev: rawMax,
    hasNegativeCorrelation: hasNeg,
    models
  };
}
