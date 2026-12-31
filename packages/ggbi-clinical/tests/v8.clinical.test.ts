import { describe, expect, it } from "vitest";
import { classifyEdishQuadrant, computeEdishHysLaw, computeEpiCurveRt } from "../src/index";

describe("v8 clinical safety & epidemiology engines", () => {
  it("classifyEdishQuadrant and computeEdishHysLaw classify FDA DILI quadrants accurately", () => {
    expect(classifyEdishQuadrant(1.2, 0.8)).toBe("normal");
    expect(classifyEdishQuadrant(4.5, 1.0)).toBe("temples_corollary");
    expect(classifyEdishQuadrant(1.5, 3.0)).toBe("cholestasis");
    expect(classifyEdishQuadrant(5.0, 2.8)).toBe("hys_law");

    const res = computeEdishHysLaw([
      { altUln: 1.1, tblUln: 0.7, arm: "Placebo", subjectId: "P1" },
      { altUln: 4.0, tblUln: 1.2, arm: "Drug", subjectId: "D1" },
      { altUln: 2.0, tblUln: 2.5, arm: "Drug", subjectId: "D2" },
      { altUln: 6.2, tblUln: 3.1, arm: "Drug", subjectId: "D3" }
    ]);
    expect(res).not.toBeNull();
    expect(res!.counts).toEqual({
      normal: 1,
      temples_corollary: 1,
      cholestasis: 1,
      hys_law: 1
    });
    expect(res!.hysLawPct).toBeCloseTo(25, 4);
  });

  it("computeEpiCurveRt tracks epidemic growth (Rt > 1) and decline (Rt < 1)", () => {
    const cases = [
      2, 3, 4, 6, 8, 12, 16, 22, 30, 40,
      45, 42, 36, 28, 22, 16, 12, 9, 6, 4
    ];
    const rows = cases.map((c, i) => ({
      dayLabel: `D${String(i + 1).padStart(2, "0")}`,
      cases: c
    }));
    const res = computeEpiCurveRt(rows, 5);
    expect(res).not.toBeNull();
    expect(res!.peakCases).toBe(45);
    expect(res!.peakDay).toBe("D11");
    expect(res!.points[9].rtMean).toBeGreaterThan(1.1);
    expect(res!.latestRt).toBeLessThan(0.95);
    expect(res!.latestRtLower!).toBeLessThan(res!.latestRt!);
    expect(res!.latestRtUpper!).toBeGreaterThan(res!.latestRt!);
  });
});
