/**
 * HR Pay-Equity & Compa-Ratio Regression Band engine.
 * Fits OLS pay curve against tenure/grade, computes ±15% target band and
 * per-group residual pay gap (%) with normal-approx Welch t-test p-value.
 */

export interface PayEquityInputRow {
  x: number; // Grade / Tenure / Level
  pay: number; // Compensation
  group?: string;
  label?: string;
  rowIndex?: number;
}

export interface PayEquityPoint {
  x: number;
  pay: number;
  expectedPay: number;
  compaRatio: number;
  residualPct: number;
  group: string;
  label: string;
  status: "under" | "in_band" | "over";
  rowIndex: number;
}

export interface PayEquityGroupGap {
  group: string;
  count: number;
  meanResidualPct: number;
  sdResidualPct: number;
  meanCompaRatio: number;
}

export interface PayEquityResult {
  points: PayEquityPoint[];
  slope: number;
  intercept: number;
  r2: number;
  curve: Array<{ x: number; mid: number; low: number; high: number }>;
  groupGaps: PayEquityGroupGap[];
  maxGapPct: number;
  gapPValue: number | null;
  underCount: number;
  overCount: number;
}

function erfApprox(z: number): number {
  const sign = z < 0 ? -1 : 1;
  const x = Math.abs(z) / Math.SQRT2;
  const t = 1 / (1 + 0.3275911 * x);
  const y = 1 - (((((1.061405429 * t - 1.453152027) * t) + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-x * x);
  return sign * y;
}

export function computePayEquityBand(rows: readonly PayEquityInputRow[]): PayEquityResult | null {
  const valid = rows.filter(
    (r) => Number.isFinite(r.x) && Number.isFinite(r.pay) && r.pay > 0
  );
  if (valid.length < 3) {
    return null;
  }

  const n = valid.length;
  const mx = valid.reduce((a, r) => a + r.x, 0) / n;
  const my = valid.reduce((a, r) => a + r.pay, 0) / n;

  let sxx = 0;
  let sxy = 0;
  let syy = 0;
  for (const r of valid) {
    const dx = r.x - mx;
    const dy = r.pay - my;
    sxx += dx * dx;
    sxy += dx * dy;
    syy += dy * dy;
  }
  const slope = sxx > 0 ? sxy / sxx : 0;
  const intercept = my - slope * mx;
  const r2 = sxx > 0 && syy > 0 ? (sxy * sxy) / (sxx * syy) : 0;

  let underCount = 0;
  let overCount = 0;
  const byGroup = new Map<string, number[]>();

  const points: PayEquityPoint[] = valid.map((r, i) => {
    const expected = Math.max(1e-6, intercept + slope * r.x);
    const compa = r.pay / expected;
    const resPct = (compa - 1) * 100;
    const status: "under" | "in_band" | "over" =
      compa < 0.85 ? "under" : compa > 1.15 ? "over" : "in_band";
    if (status === "under") underCount++;
    if (status === "over") overCount++;
    const grp = (r.group ?? "All").trim() || "All";
    if (!byGroup.has(grp)) byGroup.set(grp, []);
    byGroup.get(grp)!.push(resPct);
    return {
      x: r.x,
      pay: r.pay,
      expectedPay: expected,
      compaRatio: compa,
      residualPct: resPct,
      group: grp,
      label: (r.label ?? `#${i + 1}`).trim() || `#${i + 1}`,
      status,
      rowIndex: r.rowIndex ?? i
    };
  });

  const groupGaps: PayEquityGroupGap[] = [];
  for (const [grp, vals] of byGroup.entries()) {
    const m = vals.reduce((a, v) => a + v, 0) / vals.length;
    const variance =
      vals.length > 1
        ? vals.reduce((a, v) => a + (v - m) * (v - m), 0) / (vals.length - 1)
        : 0;
    groupGaps.push({
      group: grp,
      count: vals.length,
      meanResidualPct: m,
      sdResidualPct: Math.sqrt(variance),
      meanCompaRatio: 1 + m / 100
    });
  }
  groupGaps.sort((a, b) => b.meanResidualPct - a.meanResidualPct);

  let maxGapPct = 0;
  let gapPValue: number | null = null;
  if (groupGaps.length >= 2) {
    const hi = groupGaps[0];
    const lo = groupGaps[groupGaps.length - 1];
    maxGapPct = hi.meanResidualPct - lo.meanResidualPct;
    const se = Math.sqrt(
      (hi.sdResidualPct * hi.sdResidualPct) / Math.max(1, hi.count) +
        (lo.sdResidualPct * lo.sdResidualPct) / Math.max(1, lo.count)
    );
    if (se > 1e-9) {
      const z = Math.abs(maxGapPct) / se;
      gapPValue = Math.max(0, Math.min(1, 1 - erfApprox(z)));
    }
  }

  const xs = valid.map((r) => r.x);
  const minX = Math.min(...xs);
  const maxX = Math.max(...xs);
  const curve: PayEquityResult["curve"] = [];
  for (let i = 0; i <= 20; i++) {
    const x = minX + ((maxX - minX) * i) / 20;
    const mid = Math.max(0, intercept + slope * x);
    curve.push({ x, mid, low: mid * 0.85, high: mid * 1.15 });
  }

  return {
    points,
    slope,
    intercept,
    r2,
    curve,
    groupGaps,
    maxGapPct,
    gapPValue,
    underCount,
    overCount
  };
}
