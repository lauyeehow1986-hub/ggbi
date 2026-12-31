/**
 * Supply Chain ABC-XYZ Inventory Matrix pure TypeScript engine.
 * Supports SKU-level input (sku, annualValue, cv) OR tidy period-level demand.
 * Classifies ABC by cumulative value (<=80% A, <=95% B, >95% C) and
 * XYZ by demand coefficient of variation (<=0.5 X, <=1.0 Y, >1.0 Z).
 */

export interface AbcXyzSkuInput {
  sku: string;
  annualValue: number;
  cv: number;
  category?: string;
  rowIndex?: number;
}

export interface AbcXyzItem {
  sku: string;
  annualValue: number;
  sharePct: number;
  cumSharePct: number;
  cv: number;
  abc: "A" | "B" | "C";
  xyz: "X" | "Y" | "Z";
  cell: string;
  category: string;
  rowIndex: number;
}

export interface AbcXyzCellSummary {
  abc: "A" | "B" | "C";
  xyz: "X" | "Y" | "Z";
  cell: string;
  skuCount: number;
  valueSum: number;
  valuePct: number;
  policy: string;
}

export interface AbcXyzResult {
  items: AbcXyzItem[];
  cells: AbcXyzCellSummary[];
  totalSkus: number;
  totalValue: number;
  axValuePct: number;
  azCount: number;
}

const POLICIES: Record<string, string> = {
  AX: "JIT / Auto-replenish",
  AY: "Tight safety stock",
  AZ: "High review + buffer",
  BX: "Periodic reorder",
  BY: "Balanced ROP",
  BZ: "Monitor volatility",
  CX: "Bulk order low cost",
  CY: "Order-as-needed",
  CZ: "MTO / Phase-out"
};

export function computeAbcXyzMatrix(rows: readonly AbcXyzSkuInput[]): AbcXyzResult | null {
  const valid = rows.filter(
    (r) =>
      r.sku.trim().length > 0 &&
      Number.isFinite(r.annualValue) &&
      r.annualValue > 0 &&
      Number.isFinite(r.cv) &&
      r.cv >= 0
  );
  if (valid.length === 0) {
    return null;
  }

  const sorted = valid.slice().sort((a, b) => b.annualValue - a.annualValue);
  const totalValue = sorted.reduce((acc, r) => acc + r.annualValue, 0);

  let cumVal = 0;
  const cellAgg = new Map<string, { count: number; valueSum: number }>();

  const items: AbcXyzItem[] = sorted.map((r, i) => {
    cumVal += r.annualValue;
    const sharePct = (r.annualValue / totalValue) * 100;
    const cumSharePct = (cumVal / totalValue) * 100;
    const prevCumPct = ((cumVal - r.annualValue) / totalValue) * 100;
    const abc: "A" | "B" | "C" = prevCumPct < 80 ? "A" : prevCumPct < 95 ? "B" : "C";
    const xyz: "X" | "Y" | "Z" = r.cv <= 0.5 ? "X" : r.cv <= 1.0 ? "Y" : "Z";
    const cell = `${abc}${xyz}`;
    const cur = cellAgg.get(cell) ?? { count: 0, valueSum: 0 };
    cur.count += 1;
    cur.valueSum += r.annualValue;
    cellAgg.set(cell, cur);
    return {
      sku: r.sku.trim(),
      annualValue: r.annualValue,
      sharePct,
      cumSharePct,
      cv: r.cv,
      abc,
      xyz,
      cell,
      category: (r.category ?? "General").trim() || "General",
      rowIndex: r.rowIndex ?? i
    };
  });

  const cells: AbcXyzCellSummary[] = [];
  for (const abc of ["A", "B", "C"] as const) {
    for (const xyz of ["X", "Y", "Z"] as const) {
      const cell = `${abc}${xyz}`;
      const agg = cellAgg.get(cell) ?? { count: 0, valueSum: 0 };
      cells.push({
        abc,
        xyz,
        cell,
        skuCount: agg.count,
        valueSum: agg.valueSum,
        valuePct: totalValue > 0 ? (agg.valueSum / totalValue) * 100 : 0,
        policy: POLICIES[cell]
      });
    }
  }

  const ax = cells.find((c) => c.cell === "AX");
  const az = cells.find((c) => c.cell === "AZ");

  return {
    items,
    cells,
    totalSkus: items.length,
    totalValue,
    axValuePct: ax?.valuePct ?? 0,
    azCount: az?.skuCount ?? 0
  };
}
