import { describe, expect, it } from "vitest";
import {
  computeAbcXyzMatrix,
  computeEnergySankey,
  computeLoadDurationCarpet,
  computeMaccAbatement,
  computeNineBoxGrid,
  computePayEquityBand
} from "../src/index";

describe("@ggbi/esg-ops engines", () => {
  it("computeMaccAbatement sorts ascending and accumulates negative-cost savings", () => {
    const res = computeMaccAbatement(
      [
        { measure: "CCS", abatementVolume: 50, marginalCost: 120 },
        { measure: "LED", abatementVolume: 20, marginalCost: -40 },
        { measure: "Solar", abatementVolume: 30, marginalCost: 15 }
      ],
      50
    );
    expect(res).not.toBeNull();
    expect(res!.bars.map((b) => b.measure)).toEqual(["LED", "Solar", "CCS"]);
    expect(res!.totalAbatement).toBeCloseTo(100, 6);
    expect(res!.negativeCostAbatement).toBeCloseTo(20, 6);
    expect(res!.profitableAbatement).toBeCloseTo(50, 6);
    expect(res!.bars[1].x0).toBeCloseTo(20, 6);
    expect(res!.bars[1].x1).toBeCloseTo(50, 6);
  });

  it("computeEnergySankey layers multi-stage DAG and flags loss branches", () => {
    const res = computeEnergySankey([
      { source: "Grid", target: "Plant", value: 100 },
      { source: "Solar", target: "Plant", value: 40 },
      { source: "Plant", target: "Product", value: 105 },
      { source: "Plant", target: "Heat Loss", value: 35 }
    ]);
    expect(res).not.toBeNull();
    expect(res!.layerCount).toBe(3);
    expect(res!.totalInput).toBeCloseTo(140, 6);
    expect(res!.totalLoss).toBeCloseTo(35, 6);
    expect(res!.conservationPct).toBeCloseTo(75, 4);
    expect(res!.hasCycles).toBe(false);
  });

  it("computeLoadDurationCarpet computes peak, baseload P95, and load factor", () => {
    const res = computeLoadDurationCarpet([
      { day: "2026-01-01", hour: 0, load: 50 },
      { day: "2026-01-01", hour: 12, load: 100 },
      { day: "2026-01-02", hour: 0, load: 60 },
      { day: "2026-01-02", hour: 12, load: 90 }
    ]);
    expect(res).not.toBeNull();
    expect(res!.maxLoad).toBe(100);
    expect(res!.meanLoad).toBeCloseTo(75, 6);
    expect(res!.loadFactor).toBeCloseTo(0.75, 6);
  });

  it("computeNineBoxGrid bins 1-3 scores deterministically", () => {
    const a = computeNineBoxGrid([
      { employee: "E1", performance: 3, potential: 3 },
      { employee: "E2", performance: 1, potential: 1 },
      { employee: "E3", performance: 2, potential: 2 }
    ]);
    const b = computeNineBoxGrid([
      { employee: "E1", performance: 3, potential: 3 },
      { employee: "E2", performance: 1, potential: 1 },
      { employee: "E3", performance: 2, potential: 2 }
    ]);
    expect(a).toEqual(b);
    expect(a!.topTalentPct).toBeCloseTo(33.333, 2);
  });

  it("computePayEquityBand detects OLS slope and group residual gap", () => {
    const res = computePayEquityBand([
      { x: 1, pay: 60000, group: "A" },
      { x: 2, pay: 75000, group: "A" },
      { x: 3, pay: 90000, group: "A" },
      { x: 1, pay: 52000, group: "B" },
      { x: 2, pay: 67000, group: "B" },
      { x: 3, pay: 82000, group: "B" }
    ]);
    expect(res).not.toBeNull();
    expect(res!.slope).toBeCloseTo(15000, 1);
    expect(res!.maxGapPct).toBeGreaterThan(8);
  });

  it("computeAbcXyzMatrix classifies AX and CZ items cleanly", () => {
    const res = computeAbcXyzMatrix([
      { sku: "S1", annualValue: 850, cv: 0.2 },
      { sku: "S2", annualValue: 110, cv: 0.7 },
      { sku: "S3", annualValue: 40, cv: 1.5 }
    ]);
    expect(res).not.toBeNull();
    expect(res!.items.find((i) => i.sku === "S1")?.cell).toBe("AX");
    expect(res!.items.find((i) => i.sku === "S3")?.cell).toBe("CZ");
  });
});
