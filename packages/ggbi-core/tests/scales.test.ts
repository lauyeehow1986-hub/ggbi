import { describe, it, expect } from "vitest";
import {
  createLinearScale,
  createLog10Scale,
  createSqrtScale,
  createBandScale,
  createTimeScale,
  createScale
} from "@ggbi/core";

describe("@ggbi/core scales", () => {
  describe("linear scale", () => {
    it("maps and inverts round-trip accurately", () => {
      const s = createLinearScale([0, 100], [50, 450]);
      expect(s.scale(0)).toBeCloseTo(50);
      expect(s.scale(25)).toBeCloseTo(150);
      expect(s.scale(100)).toBeCloseTo(450);

      for (const v of [0, 12.5, 50, 73.2, 100]) {
        expect(s.invert(s.scale(v))).toBeCloseTo(v, 8);
      }

      const ticks = s.ticks(5);
      expect(ticks).toEqual([0, 20, 40, 60, 80, 100]);
    });

    it("handles inverted ranges and degenerate/NaN domains without NaN", () => {
      const inv = createLinearScale([0, 10], [200, 0]);
      expect(inv.scale(0)).toBeCloseTo(200);
      expect(inv.scale(10)).toBeCloseTo(0);
      expect(inv.invert(inv.scale(3.7))).toBeCloseTo(3.7, 8);

      const degen = createLinearScale([5, 5], [10, 90]);
      expect(degen.scale(5)).toBe(50);
      expect(degen.scale(999)).toBe(50);
      expect(degen.invert(70)).toBe(5);
      expect(degen.ticks()).toEqual([5]);

      const nanScale = createLinearScale([Number.NaN, Number.NaN], [0, 100]);
      expect(Number.isFinite(nanScale.scale(10))).toBe(true);
      expect(Number.isFinite(nanScale.scale(Number.NaN))).toBe(true);
      expect(Number.isFinite(nanScale.invert(Number.NaN))).toBe(true);
    });
  });

  describe("log10 scale", () => {
    it("maps powers of 10 linearly and round-trips invert", () => {
      const s = createLog10Scale([1, 1000], [0, 300]);
      expect(s.scale(1)).toBeCloseTo(0);
      expect(s.scale(10)).toBeCloseTo(100);
      expect(s.scale(100)).toBeCloseTo(200);
      expect(s.scale(1000)).toBeCloseTo(300);

      for (const v of [1, 3.5, 10, 42, 500, 1000]) {
        expect(s.invert(s.scale(v))).toBeCloseTo(v, 6);
      }

      expect(s.ticks()).toEqual([1, 10, 100, 1000]);
    });

    it("handles non-positive domains and values without NaN", () => {
      const s = createLog10Scale([0, 100], [0, 200]);
      expect(s.domain[0]).toBeGreaterThan(0);
      expect(Number.isFinite(s.scale(0))).toBe(true);
      expect(Number.isFinite(s.scale(-50))).toBe(true);
      expect(Number.isFinite(s.scale(Number.NaN))).toBe(true);
      expect(Number.isFinite(s.invert(100))).toBe(true);

      const neg = createLog10Scale([-10, -1], [0, 100]);
      expect(neg.domain[0]).toBeGreaterThan(0);
      expect(neg.domain[1]).toBeGreaterThan(neg.domain[0]);
      expect(Number.isFinite(neg.scale(-5))).toBe(true);
      expect(neg.ticks().every((t) => Number.isFinite(t) && t > 0)).toBe(true);
    });

    it("provides subdivided ticks for narrow sub-decade domains", () => {
      const narrow = createLog10Scale([1, 10], [0, 100]);
      expect(narrow.ticks(5)).toEqual([1, 2, 5, 10]);
    });
  });

  describe("sqrt scale", () => {
    it("maps and inverts non-negative values accurately", () => {
      const s = createSqrtScale([0, 100], [0, 200]);
      expect(s.scale(0)).toBeCloseTo(0);
      expect(s.scale(25)).toBeCloseTo(100);
      expect(s.scale(100)).toBeCloseTo(200);

      for (const v of [0, 4, 16, 49, 100]) {
        expect(s.invert(s.scale(v))).toBeCloseTo(v, 8);
      }
      expect(s.ticks(5).every((t) => t >= 0)).toBe(true);
    });

    it("clamps negative domain bounds and inputs to zero", () => {
      const s = createSqrtScale([-16, 16], [0, 100]);
      expect(s.domain).toEqual([0, 16]);
      expect(s.scale(-9)).toBeCloseTo(0);
      expect(Number.isFinite(s.scale(Number.NaN))).toBe(true);
      expect(s.invert(-50)).toBe(0);
    });
  });

  describe("band scale", () => {
    it("computes bandwidth, step, center, and deduplicates categories", () => {
      const s = createBandScale(["A", "B", "A", "C"], [0, 300], 0.2, 0.1);
      expect(s.domain).toEqual(["A", "B", "C"]);
      expect(s.ticks()).toEqual(["A", "B", "C"]);
      expect(s.bandwidth()).toBeGreaterThan(0);
      expect(s.step()).toBeGreaterThan(s.bandwidth());
      expect(s.center("A")).toBeCloseTo(s.scale("A") + s.bandwidth() / 2);
      expect(s.scale("B") - s.scale("A")).toBeCloseTo(s.step());
      expect(s.scale("C") + s.bandwidth()).toBeLessThanOrEqual(300);
      expect(s.scale("missing")).toBe(150);
    });

    it("handles empty domain and reversed ranges cleanly", () => {
      const empty = createBandScale([], [20, 180]);
      expect(empty.bandwidth()).toBe(0);
      expect(empty.step()).toBe(0);
      expect(empty.scale("A")).toBe(100);
      expect(empty.center("A")).toBe(100);
      expect(empty.ticks()).toEqual([]);

      const rev = createBandScale(["X", "Y"], [200, 0]);
      expect(rev.bandwidth()).toBeGreaterThan(0);
      expect(rev.scale("X")).toBeGreaterThan(rev.scale("Y"));
      expect(rev.scale("Y")).toBeGreaterThanOrEqual(0);
      expect(rev.scale("X") + rev.bandwidth()).toBeLessThanOrEqual(200);
    });
  });

  describe("time scale", () => {
    it("maps Dates and epoch-ms numbers and inverts round-trip", () => {
      const t0 = Date.UTC(2025, 0, 1);
      const t1 = Date.UTC(2025, 0, 11);
      const s = createTimeScale([new Date(t0), new Date(t1)], [0, 500]);

      expect(s.scale(t0)).toBeCloseTo(0);
      expect(s.scale(new Date(t0 + 5 * 86_400_000))).toBeCloseTo(250);
      expect(s.invert(250).getTime()).toBeCloseTo(t0 + 5 * 86_400_000, 0);

      const ticks = s.ticks(5);
      expect(ticks.length).toBeGreaterThan(0);
      expect(ticks.every((d) => d instanceof Date && Number.isFinite(d.getTime()))).toBe(true);
    });

    it("handles invalid and degenerate dates safely", () => {
      const invalid = createTimeScale([new Date("invalid"), new Date("invalid")], [0, 100]);
      expect(invalid.scale(new Date("invalid"))).toBe(50);
      expect(Number.isFinite(invalid.invert(25).getTime())).toBe(true);

      const same = new Date(Date.UTC(2025, 5, 1));
      const degen = createTimeScale([same, same], [10, 90]);
      expect(degen.scale(same)).toBe(50);
      expect(degen.ticks()).toHaveLength(1);
    });
  });

  it("dispatches all scale types via createScale", () => {
    expect(createScale("linear", [0, 10], [0, 100]).type).toBe("linear");
    expect(createScale("log10", [1, 100], [0, 100]).type).toBe("log10");
    expect(createScale("sqrt", [0, 16], [0, 100]).type).toBe("sqrt");
    expect(createScale("band", ["A", "B"], [0, 100]).type).toBe("band");
    expect(createScale("time", [0, 1000], [0, 100]).type).toBe("time");
  });
});
