/**
 * Marginal Abatement Cost Curve (MACC) pure TypeScript engine.
 * Sorts decarbonization levers ascending by marginal cost ($/tCO2e) and stacks
 * cumulative abatement width along the X-axis.
 */

export interface MaccInputRow {
  measure: string;
  abatementVolume: number; // tCO2e / yr (must be > 0)
  marginalCost: number; // $/tCO2e (negative = net savings)
  category?: string;
  rowIndex?: number;
}

export interface MaccBar {
  measure: string;
  category: string;
  abatementVolume: number;
  marginalCost: number;
  x0: number;
  x1: number;
  xMid: number;
  totalCost: number; // abatementVolume * marginalCost
  profitableAtCarbonPrice: boolean;
  isNetSavings: boolean;
  rowIndex: number;
}

export interface MaccResult {
  bars: MaccBar[];
  totalAbatement: number;
  negativeCostAbatement: number;
  profitableAbatement: number;
  weightedAvgCost: number;
  minCost: number;
  maxCost: number;
  carbonPrice: number;
  netSavingsTotal: number;
}

export function computeMaccAbatement(
  rows: readonly MaccInputRow[],
  carbonPrice = 0
): MaccResult | null {
  const valid = rows
    .filter(
      (r) =>
        r.measure.trim().length > 0 &&
        Number.isFinite(r.abatementVolume) &&
        r.abatementVolume > 0 &&
        Number.isFinite(r.marginalCost)
    )
    .map((r, i) => ({
      measure: r.measure.trim(),
      category: (r.category ?? "General").trim() || "General",
      abatementVolume: r.abatementVolume,
      marginalCost: r.marginalCost,
      rowIndex: r.rowIndex ?? i
    }));

  if (valid.length === 0) {
    return null;
  }

  valid.sort((a, b) => a.marginalCost - b.marginalCost || b.abatementVolume - a.abatementVolume);

  let cumX = 0;
  let totalCost = 0;
  let negativeCostAbatement = 0;
  let profitableAbatement = 0;
  let netSavingsTotal = 0;
  let minCost = Infinity;
  let maxCost = -Infinity;

  const bars: MaccBar[] = valid.map((item) => {
    const x0 = cumX;
    const x1 = cumX + item.abatementVolume;
    cumX = x1;
    const costSum = item.abatementVolume * item.marginalCost;
    totalCost += costSum;
    if (item.marginalCost < 0) {
      negativeCostAbatement += item.abatementVolume;
      netSavingsTotal += Math.abs(costSum);
    }
    const profitable = item.marginalCost <= carbonPrice;
    if (profitable) {
      profitableAbatement += item.abatementVolume;
    }
    if (item.marginalCost < minCost) minCost = item.marginalCost;
    if (item.marginalCost > maxCost) maxCost = item.marginalCost;
    return {
      measure: item.measure,
      category: item.category,
      abatementVolume: item.abatementVolume,
      marginalCost: item.marginalCost,
      x0,
      x1,
      xMid: (x0 + x1) * 0.5,
      totalCost: costSum,
      profitableAtCarbonPrice: profitable,
      isNetSavings: item.marginalCost < 0,
      rowIndex: item.rowIndex
    };
  });

  return {
    bars,
    totalAbatement: cumX,
    negativeCostAbatement,
    profitableAbatement,
    weightedAvgCost: cumX > 0 ? totalCost / cumX : 0,
    minCost,
    maxCost,
    carbonPrice: Number.isFinite(carbonPrice) ? carbonPrice : 0,
    netSavingsTotal
  };
}
