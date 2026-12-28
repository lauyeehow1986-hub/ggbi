import { describe, expect, it } from "vitest";
import {
  computeBulletMetrics,
  computeCandlestickBollinger,
  computeVintageDelinquency,
  type BulletInputRow,
  type OhlcInputRow,
  type VintageInputRow
} from "../src/index.js";

describe("@ggbi/finance v6 — candlestickBollinger", () => {
  it("produces zero bandwidth, sd=0, and RSI=50 on a constant close-only series", () => {
    const rows: OhlcInputRow[] = Array.from({ length: 25 }, (_, i) => ({
      label: `D${i + 1}`,
      close: 100
    }));
    const res = computeCandlestickBollinger(rows, { window: 5, k: 2 });

    expect(res.bars).toHaveLength(25);
    expect(res.window).toBe(5);
    expect(res.k).toBe(2);

    // Pre-window bars have null Bollinger fields
    for (let i = 0; i < 4; i++) {
      expect(res.bars[i].sma).toBeNull();
      expect(res.bars[i].upper).toBeNull();
      expect(res.bars[i].lower).toBeNull();
      expect(res.bars[i].bandwidth).toBeNull();
    }

    // Active window bars have exact constant bands and bandwidth=0
    for (let i = 4; i < 25; i++) {
      const b = res.bars[i];
      expect(b.open).toBe(100);
      expect(b.high).toBe(100);
      expect(b.low).toBe(100);
      expect(b.close).toBe(100);
      expect(b.direction).toBe("doji");
      expect(b.sma).toBeCloseTo(100, 12);
      expect(b.sdPop).toBeCloseTo(0, 12);
      expect(b.sdSample).toBeCloseTo(0, 12);
      expect(b.upper).toBeCloseTo(100, 12);
      expect(b.lower).toBeCloseTo(100, 12);
      expect(b.bandwidth).toBeCloseTo(0, 12);
      expect(b.percentB).toBeCloseTo(0.5, 12);
    }

    // Flat series RSI-14 is neutral 50 once 14 changes exist
    expect(res.bars[13].rsi14).toBeNull();
    expect(res.bars[14].rsi14).toBeCloseTo(50, 12);
    expect(res.summary.minPrice).toBe(100);
    expect(res.summary.maxPrice).toBe(100);
    expect(res.summary.maxVolume).toBe(0);
    expect(res.summary.lastClose).toBe(100);
    expect(res.summary.lastRsi).toBeCloseTo(50, 12);
    expect(res.summary.periodReturnPct).toBeCloseTo(0, 12);
  });

  it("yields RSI-14 = 100 on a strictly monotonic increasing series", () => {
    const rows: OhlcInputRow[] = Array.from({ length: 20 }, (_, i) => ({
      label: `U${i}`,
      close: 10 + i * 2,
      volume: 100 + i * 10
    }));
    const res = computeCandlestickBollinger(rows, { window: 5, k: 2 });

    expect(res.bars[0].direction).toBe("doji");
    for (let i = 1; i < rows.length; i++) {
      expect(res.bars[i].open).toBe(rows[i - 1].close);
      expect(res.bars[i].high).toBe(rows[i].close);
      expect(res.bars[i].low).toBe(rows[i - 1].close);
      expect(res.bars[i].direction).toBe("bullish");
      expect(res.bars[i].isBullish).toBe(true);
    }

    // Bars 14..19 all have RSI = 100
    for (let i = 14; i < rows.length; i++) {
      expect(res.bars[i].rsi14).toBeCloseTo(100, 12);
    }

    // Check exact Bollinger math on index 4: closes [10, 12, 14, 16, 18]
    // mean = 14, popVar = (16+4+0+4+16)/5 = 8, popSD = sqrt(8), sampSD = sqrt(10)
    const b4 = res.bars[4];
    expect(b4.sma).toBeCloseTo(14, 12);
    expect(b4.sdPop).toBeCloseTo(Math.sqrt(8), 12);
    expect(b4.sdSample).toBeCloseTo(Math.sqrt(10), 12);
    expect(b4.upper).toBeCloseTo(14 + 2 * Math.sqrt(8), 12);
    expect(b4.lower).toBeCloseTo(14 - 2 * Math.sqrt(8), 12);
    expect(b4.bandwidth).toBeCloseTo((4 * Math.sqrt(8)) / 14, 12);

    expect(res.summary.minPrice).toBe(10);
    expect(res.summary.maxPrice).toBe(48);
    expect(res.summary.maxVolume).toBe(290);
    expect(res.summary.lastClose).toBe(48);
    expect(res.summary.lastRsi).toBeCloseTo(100, 12);
    expect(res.summary.periodReturnPct).toBeCloseTo(380, 12);
  });

  it("yields RSI-14 = 0 on a strictly monotonic decreasing series and respects explicit OHLC", () => {
    const rows: OhlcInputRow[] = Array.from({ length: 20 }, (_, i) => ({
      label: `D${i}`,
      open: 100 - i,
      high: 102 - i,
      low: 97 - i,
      close: 99 - i
    }));
    const res = computeCandlestickBollinger(rows, { window: 5, k: 2, sdMode: "sample" });

    for (let i = 0; i < rows.length; i++) {
      expect(res.bars[i].direction).toBe("bearish");
      expect(res.bars[i].isBullish).toBe(false);
    }
    for (let i = 14; i < rows.length; i++) {
      expect(res.bars[i].rsi14).toBeCloseTo(0, 12);
    }
    // Sample SD used because sdMode === "sample"
    expect(res.bars[4].sd).toBeCloseTo(res.bars[4].sdSample!, 12);
    expect(res.bars[4].upper).toBeCloseTo(res.bars[4].sma! + 2 * res.bars[4].sdSample!, 12);
  });

  it("handles empty and NaN inputs gracefully", () => {
    const empty = computeCandlestickBollinger([]);
    expect(empty.bars).toHaveLength(0);
    expect(empty.summary.lastClose).toBeNull();
    expect(empty.summary.lastRsi).toBeNull();
    expect(empty.summary.periodReturnPct).toBeNull();
    expect(empty.warnings.length).toBeGreaterThan(0);

    const mixed = computeCandlestickBollinger([
      { label: "A", close: 50 },
      { label: "Bad", close: Number.NaN },
      { label: "B", close: 55 }
    ]);
    expect(mixed.bars).toHaveLength(2);
    expect(mixed.summary.periodReturnPct).toBeCloseTo(10, 12);
    expect(mixed.warnings.some((w) => w.includes("Ignored 1"))).toBe(true);
  });
});

describe("@ggbi/finance v6 — bulletMetrics", () => {
  it("derives default 0.6 / 0.85 / 1.2 bands, variance, % of target, and status classification", () => {
    const rows: BulletInputRow[] = [
      { category: "Revenue", actual: 95, target: 100 },
      { category: "Margin", actual: 75, target: 100 },
      { category: "NPS", actual: 50, target: 100 },
      { category: "Custom", actual: 82, target: 100, poor: 40, satisfactory: 80, good: 110 }
    ];
    const res = computeBulletMetrics(rows);

    expect(res.items).toHaveLength(4);
    expect(res.counts).toEqual({ poor: 1, satisfactory: 1, good: 2 });

    const rev = res.items[0];
    expect(rev.poor).toBeCloseTo(60, 12);
    expect(rev.satisfactory).toBeCloseTo(85, 12);
    expect(rev.good).toBeCloseTo(120, 12);
    expect(rev.variance).toBeCloseTo(-5, 12);
    expect(rev.pctOfTarget).toBeCloseTo(95, 12);
    expect(rev.status).toBe("good");
    expect(rev.bandsDerived).toBe(true);
    expect(rev.targetDerived).toBe(false);

    expect(res.items[1].status).toBe("satisfactory");
    expect(res.items[1].variance).toBeCloseTo(-25, 12);

    expect(res.items[2].status).toBe("poor");
    expect(res.items[2].variance).toBeCloseTo(-50, 12);

    const custom = res.items[3];
    expect(custom.poor).toBe(40);
    expect(custom.satisfactory).toBe(80);
    expect(custom.good).toBe(110);
    expect(custom.status).toBe("good");
    expect(custom.bandsDerived).toBe(false);
    expect(res.maxValue).toBeCloseTo(120, 12);
  });

  it("handles missing target, zero target, and empty input safely", () => {
    const empty = computeBulletMetrics([]);
    expect(empty.items).toHaveLength(0);
    expect(empty.maxValue).toBe(0);
    expect(empty.warnings.length).toBeGreaterThan(0);

    const edge = computeBulletMetrics([
      { category: "NoTarget", actual: 50 },
      { category: "ZeroTarget", actual: 10, target: 0 }
    ]);
    expect(edge.items[0].target).toBe(50);
    expect(edge.items[0].targetDerived).toBe(true);
    expect(edge.items[0].variance).toBe(0);
    expect(edge.items[0].pctOfTarget).toBeCloseTo(100, 12);
    expect(edge.items[1].pctOfTarget).toBeNull();
  });
});

describe("@ggbi/finance v6 — vintageDelinquency", () => {
  it("constructs cohort x age matrix, cumulative curves, active average curve, peak, and maxAge", () => {
    const rows: VintageInputRow[] = [
      { vintage: "2024-02", age: 2, value: 2.0 },
      { vintage: "2024-01", age: 1, value: 0.5 },
      { vintage: "2024-01", age: 3, value: 2.5 },
      { vintage: "2024-02", age: 1, value: 1.0 },
      { vintage: "2024-01", age: 2, value: 1.2 },
      { vintage: "2024-03", age: 1, value: 0.6 }
    ];
    const res = computeVintageDelinquency(rows);

    expect(res.vintages).toEqual(["2024-01", "2024-02", "2024-03"]);
    expect(res.ages).toEqual([1, 2, 3]);
    expect(res.maxAge).toBe(3);

    expect(res.matrix).toEqual([
      [0.5, 1.2, 2.5],
      [1.0, 2.0, null],
      [0.6, null, null]
    ]);
    expect(res.cumulativeMatrix[0][0]).toBeCloseTo(0.5, 12);
    expect(res.cumulativeMatrix[0][1]).toBeCloseTo(1.7, 12);
    expect(res.cumulativeMatrix[0][2]).toBeCloseTo(4.2, 12);
    expect(res.cumulativeMatrix[1][1]).toBeCloseTo(3.0, 12);
    expect(res.cumulativeMatrix[1][2]).toBeNull();

    expect(res.peakVintage).toBe("2024-01");
    expect(res.peakAge).toBe(3);
    expect(res.peakValue).toBeCloseTo(2.5, 12);

    expect(res.averageCurve).toHaveLength(3);
    expect(res.averageCurve[0].age).toBe(1);
    expect(res.averageCurve[0].activeVintages).toBe(3);
    expect(res.averageCurve[0].value).toBeCloseTo((0.5 + 1.0 + 0.6) / 3, 12);
    expect(res.averageCurve[1].activeVintages).toBe(2);
    expect(res.averageCurve[1].value).toBeCloseTo(1.6, 12);
    expect(res.averageCurve[1].cumulative).toBeCloseTo(2.35, 12);
    expect(res.averageCurve[2].activeVintages).toBe(1);
    expect(res.averageCurve[2].value).toBeCloseTo(2.5, 12);
    expect(res.averageCurve[2].cumulative).toBeCloseTo(4.2, 12);
  });

  it("balance-weights duplicate cohort-age cells and handles empty input", () => {
    const empty = computeVintageDelinquency([]);
    expect(empty.vintages).toHaveLength(0);
    expect(empty.ages).toHaveLength(0);
    expect(empty.peakVintage).toBeNull();
    expect(empty.maxAge).toBe(0);

    const dup = computeVintageDelinquency([
      { vintage: "2024-Q1", age: 1, value: 1.0, balance: 100 },
      { vintage: "2024-Q1", age: 1, value: 3.0, balance: 300 }
    ]);
    // Weighted mean: (1*100 + 3*300) / 400 = 2.5
    expect(dup.matrix[0][0]).toBeCloseTo(2.5, 12);
    expect(dup.curves[0].points[0].balance).toBe(400);
  });
});
