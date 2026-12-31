import { describe, expect, it } from "vitest";
import { computeSplomPairs } from "../src/index";

describe("computeSplomPairs", () => {
  it("computes pairwise correlations, KDE diagonals, and caps at maxVars", () => {
    const rows = [];
    for (let i = 1; i <= 12; i++) {
      rows.push({ variable: "X", value: i, obsId: `S${i}`, group: i <= 6 ? "A" : "B" });
      rows.push({ variable: "Y", value: i * 2 + (i % 2), obsId: `S${i}`, group: i <= 6 ? "A" : "B" });
      rows.push({ variable: "Z", value: 20 - i, obsId: `S${i}`, group: i <= 6 ? "A" : "B" });
    }
    const res = computeSplomPairs(rows, 4);
    expect(res).not.toBeNull();
    expect(res!.variables).toEqual(["X", "Y", "Z"]);
    expect(res!.pairStats).toHaveLength(3);
    const xy = res!.pairStats.find((s) => s.rowVar === 0 && s.colVar === 1)!;
    const xz = res!.pairStats.find((s) => s.rowVar === 0 && s.colVar === 2)!;
    expect(xy.r).toBeGreaterThan(0.95);
    expect(xz.r).toBeCloseTo(-1, 4);
    expect(res!.diagKdes[0]).toHaveLength(2);
  });
});
