import { describe, expect, it } from "vitest";
import {
  computeCalendarHeatmap,
  computeHorizonChart,
  computePopulationPyramid
} from "../src/index.js";

describe("@ggbi/network v6.0.0 engines", () => {
  describe("computeCalendarHeatmap", () => {
    it("parses ISO dates safely with Sunday-aligned weekday and week index", () => {
      // 2025-01-01 is Wednesday (weekday 3) -> weekIndex 0
      // 2025-01-04 is Saturday (weekday 6) -> weekIndex 0
      // 2025-01-05 is Sunday (weekday 0) -> weekIndex 1
      // 2026-01-01 is Thursday (weekday 4) -> weekIndex 0
      const res = computeCalendarHeatmap([
        { date: "2025-01-01", value: 10 },
        { date: "2025-01-01T15:30:00Z", value: 5 }, // aggregated into 2025-01-01
        { date: "2025-01-04", value: 2 },
        { date: new Date("2025-01-05T00:00:00Z"), value: 8 },
        { date: "2026-01-01", value: 20 },
        { date: "2025-02-30", value: 999 }, // invalid calendar date ignored
        { date: "not-a-date", value: 999 }
      ]);

      expect(res.cells).toHaveLength(4);
      expect(res.minValue).toBe(2);
      expect(res.maxValue).toBe(20);

      const c0 = res.cells[0];
      expect(c0.date).toBe("2025-01-01");
      expect(c0.weekday).toBe(3);
      expect(c0.weekIndex).toBe(0);
      expect(c0.value).toBe(15);
      expect(c0.count).toBe(2);

      const c1 = res.cells[1];
      expect(c1.date).toBe("2025-01-04");
      expect(c1.weekday).toBe(6);
      expect(c1.weekIndex).toBe(0);

      const c2 = res.cells[2];
      expect(c2.date).toBe("2025-01-05");
      expect(c2.weekday).toBe(0);
      expect(c2.weekIndex).toBe(1);

      const c3 = res.cells[3];
      expect(c3.date).toBe("2026-01-01");
      expect(c3.weekday).toBe(4);
      expect(c3.weekIndex).toBe(0);

      expect(res.yearSummaries).toHaveLength(2);
      expect(res.yearSummaries[0]).toMatchObject({
        year: 2025,
        totalValue: 25,
        minValue: 2,
        maxValue: 15,
        activeDays: 3,
        maxWeekIndex: 1
      });
      expect(res.yearSummaries[1]).toMatchObject({
        year: 2026,
        totalValue: 20,
        activeDays: 1,
        maxWeekIndex: 0
      });
    });

    it("handles empty input", () => {
      expect(computeCalendarHeatmap([])).toEqual({
        cells: [],
        minValue: 0,
        maxValue: 0,
        yearSummaries: []
      });
    });
  });

  describe("computeHorizonChart", () => {
    it("emits positive/negative layered bands clamped strictly to [0, bandSize]", () => {
      const res = computeHorizonChart(
        [
          { x: 1, value: -10, series: "S1" },
          { x: 2, value: -4, series: "S1" },
          { x: 3, value: 0, series: "S1" },
          { x: 4, value: 3, series: "S1" },
          { x: 5, value: 8, series: "S1" }
        ],
        { bands: 4, baseline: "zero" }
      );

      expect(res.bandCount).toBe(4);
      expect(res.maxAbs).toBe(10);
      expect(res.bandSize).toBeCloseTo(2.5, 10);
      expect(res.series).toHaveLength(1);
      // 4 positive + 4 negative bands
      expect(res.bands).toHaveLength(8);

      const s1 = res.series[0];
      for (const band of s1.bands) {
        expect(band.values).toHaveLength(5);
        for (const v of band.values) {
          expect(v).toBeGreaterThanOrEqual(0);
          expect(v).toBeLessThanOrEqual(s1.bandSize + 1e-12);
        }
      }

      // Reconstruction check: sum of positive band layers equals max(0, deviation)
      for (let i = 0; i < s1.deviations.length; i++) {
        const d = s1.deviations[i];
        const posSum = s1.bands
          .filter((b) => b.sign === 1)
          .reduce((acc, b) => acc + b.values[i], 0);
        const negSum = s1.bands
          .filter((b) => b.sign === -1)
          .reduce((acc, b) => acc + b.values[i], 0);
        expect(posSum).toBeCloseTo(Math.max(0, d), 10);
        expect(negSum).toBeCloseTo(Math.max(0, -d), 10);
      }
    });

    it("supports median baseline and multi-series inputs", () => {
      const res = computeHorizonChart(
        [
          { x: "T1", value: 10, series: "A" },
          { x: "T2", value: 20, series: "A" },
          { x: "T3", value: 30, series: "A" },
          { x: "T1", value: 100, series: "B" },
          { x: "T2", value: 100, series: "B" }
        ],
        { bands: 2, baseline: "median" }
      );

      expect(res.series.map((s) => s.series)).toEqual(["A", "B"]);
      expect(res.series[0].baseline).toBe(20);
      expect(res.series[0].maxAbs).toBe(10);
      expect(res.series[0].bandSize).toBe(5);
      expect(res.series[1].baseline).toBe(100);
      expect(res.series[1].maxAbs).toBe(0);
      expect(res.bands).toHaveLength(8);
    });
  });

  describe("computePopulationPyramid", () => {
    it("aligns first two cohorts symmetrically with totals, % shares, and ratios", () => {
      const res = computePopulationPyramid([
        { ageGroup: "10-14", group: "Male", value: 30 },
        { ageGroup: "0-4", group: "Male", value: 50 },
        { ageGroup: "5-9", group: "Male", value: 20 },
        { ageGroup: "0-4", group: "Female", value: 40 },
        { ageGroup: "5-9", group: "Female", value: 60 },
        { ageGroup: "10-14", group: "Female", value: 100 },
        { ageGroup: "0-4", group: "Other", value: 999 } // ignored (beyond first 2 cohorts)
      ]);

      expect(res.leftGroup).toBe("Male");
      expect(res.rightGroup).toBe("Female");
      expect(res.bands.map((b) => b.ageGroup)).toEqual(["0-4", "5-9", "10-14"]);
      expect(res.totalLeft).toBe(100);
      expect(res.totalRight).toBe(200);
      expect(res.grandTotal).toBe(300);
      expect(res.maxAbsValue).toBe(100);
      expect(res.maxAbsPct).toBeCloseTo(50, 10);
      expect(res.overallRatio).toBeCloseTo(0.5, 10);

      // Symmetry of signed values
      for (const band of res.bands) {
        expect(band.leftSigned).toBe(-band.leftValue);
        expect(band.rightSigned).toBe(band.rightValue);
        expect(band.leftPctSigned).toBe(-band.leftPct);
        expect(band.rightPctSigned).toBe(band.rightPct);
      }

      const leftPctSum = res.bands.reduce((acc, b) => acc + b.leftPct, 0);
      const rightPctSum = res.bands.reduce((acc, b) => acc + b.rightPct, 0);
      expect(leftPctSum).toBeCloseTo(100, 10);
      expect(rightPctSum).toBeCloseTo(100, 10);
      expect(res.bands[0].ratio).toBeCloseTo(50 / 40, 10);
    });

    it("handles empty input and zero right cohort safely", () => {
      const empty = computePopulationPyramid([]);
      expect(empty.leftGroup).toBeNull();
      expect(empty.bands).toEqual([]);
      expect(empty.overallRatio).toBeNull();

      const single = computePopulationPyramid([{ ageGroup: "0-4", group: "Male", value: 10 }]);
      expect(single.leftGroup).toBe("Male");
      expect(single.rightGroup).toBeNull();
      expect(single.totalLeft).toBe(10);
      expect(single.totalRight).toBe(0);
      expect(single.overallRatio).toBeNull();
      expect(single.bands[0].ratio).toBeNull();
    });
  });
});
