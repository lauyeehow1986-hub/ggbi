import { describe, expect, it } from "vitest";
import {
  computeDoeHalfNormal,
  computeRsmContour
} from "../src/index.js";

describe("doeEffectsRsm (Preset 84)", () => {
  describe("computeDoeHalfNormal — Lenth (1989)", () => {
    it("matches classic Box-Hunter-Hunter / Lenth (1989) 2^4 filtration example", () => {
      // Classic 15-effect 2^4 factorial (Box, Hunter & Hunter 1978, p. 327; Lenth 1989)
      const effects = [
        { factor: "A", effect: 21.625 },
        { factor: "B", effect: 3.125 },
        { factor: "C", effect: 9.875 },
        { factor: "D", effect: 14.625 },
        { factor: "AB", effect: 0.125 },
        { factor: "AC", effect: -18.125 },
        { factor: "AD", effect: 16.625 },
        { factor: "BC", effect: 2.375 },
        { factor: "BD", effect: -0.375 },
        { factor: "CD", effect: -1.125 },
        { factor: "ABC", effect: 1.875 },
        { factor: "ABD", effect: 4.125 },
        { factor: "ACD", effect: -1.625 },
        { factor: "BCD", effect: -2.625 },
        { factor: "ABCD", effect: 1.375 }
      ];

      const res = computeDoeHalfNormal(effects, { alpha: 0.05 });

      expect(res.m).toBe(15);
      expect(res.df).toBeCloseTo(5, 10);

      // Sorted abs effects: [0.125, 0.375, 1.125, 1.375, 1.625, 1.875, 2.375, 2.625, 3.125, 4.125, 9.875, 14.625, 16.625, 18.125, 21.625]
      // median = 2.625 -> s0 = 1.5 * 2.625 = 3.9375
      expect(res.s0).toBeCloseTo(3.9375, 10);

      // 2.5 * s0 = 9.84375 -> trimmed = first 10 values (<= 4.125)
      // median of 10 values = (1.625 + 1.875) / 2 = 1.75 -> PSE = 1.5 * 1.75 = 2.625
      expect(res.trimmedCount).toBe(10);
      expect(res.pse).toBeCloseTo(2.625, 10);

      // t_{0.975, 5} = 2.5705818356
      expect(res.tMe).toBeCloseTo(2.5705818, 5);
      expect(res.me).toBeCloseTo(2.5705818 * 2.625, 4);

      // gamma = 0.5 * (1 + 0.95^(1/15)) = 0.99829397...
      // t_{gamma, 5} ≈ 5.2188 (Minitab/Lenth 1989)
      expect(res.gamma).toBeCloseTo(0.5 * (1 + Math.pow(0.95, 1 / 15)), 10);
      expect(res.tSme).toBeCloseTo(5.2188, 2);
      expect(res.sme).toBeCloseTo(res.tSme * res.pse, 6);

      // Active effects: A (21.625), AC (-18.125), AD (16.625), D (14.625) exceed both ME and SME;
      // C (9.875) exceeds ME (~6.75) but not SME (~13.70)
      const byName = new Map(res.points.map((p) => [p.factor, p]));
      expect(byName.get("A")!.isSignificantSme).toBe(true);
      expect(byName.get("AC")!.isSignificantSme).toBe(true);
      expect(byName.get("AD")!.isSignificantSme).toBe(true);
      expect(byName.get("D")!.isSignificantSme).toBe(true);
      expect(byName.get("C")!.isSignificantMe).toBe(true);
      expect(byName.get("C")!.isSignificantSme).toBe(false);
      expect(byName.get("AB")!.isSignificantMe).toBe(false);
      expect(res.significantMeCount).toBe(5);
      expect(res.significantSmeCount).toBe(4);

      // Half-normal quantiles strictly increasing and positive
      for (let i = 0; i < res.points.length; i++) {
        expect(res.points[i].rank).toBe(i + 1);
        expect(res.points[i].halfNormalQuantile).toBeGreaterThan(0);
        if (i > 0) {
          expect(res.points[i].halfNormalQuantile).toBeGreaterThan(
            res.points[i - 1].halfNormalQuantile
          );
        }
      }
    });

    it("handles empty and zero-effect inputs gracefully", () => {
      const empty = computeDoeHalfNormal([]);
      expect(empty.m).toBe(0);
      expect(empty.points).toEqual([]);

      const zeros = computeDoeHalfNormal([
        { factor: "A", effect: 0 },
        { factor: "B", effect: 0 },
        { factor: "C", effect: 0 }
      ]);
      expect(zeros.s0).toBe(0);
      expect(zeros.pse).toBe(0);
      expect(zeros.significantMeCount).toBe(0);
      expect(zeros.significantSmeCount).toBe(0);
    });
  });

  describe("computeRsmContour — Quadratic Response Surface", () => {
    const buildCcdPoints = (fn: (x1: number, x2: number) => number) => {
      const alpha = Math.SQRT2;
      const design: [number, number][] = [
        [-1, -1],
        [1, -1],
        [-1, 1],
        [1, 1],
        [-alpha, 0],
        [alpha, 0],
        [0, -alpha],
        [0, alpha],
        [0, 0],
        [0, 0]
      ];
      return design.map(([x1, x2], i) => ({
        x1,
        x2,
        y: fn(x1, x2),
        runType: i < 4 ? "factorial" : i < 8 ? "axial" : "center"
      }));
    };

    it("recovers exact maximum paraboloid with R^2 = 1 and exact stationary point", () => {
      // y = 100 - 2*(x1 - 0.5)^2 - 3*(x2 + 0.25)^2 + 1.2*(x1 - 0.5)*(x2 + 0.25)
      const fn = (x1: number, x2: number) =>
        100 - 2 * (x1 - 0.5) ** 2 - 3 * (x2 + 0.25) ** 2 + 1.2 * (x1 - 0.5) * (x2 + 0.25);

      // Shift to non-coded engineering units (Temp: 150..210, Time: 20..60)
      const pts = buildCcdPoints(fn).map((p) => {
        const temp = 180 + 20 * p.x1;
        const time = 40 + 10 * p.x2;
        return { x1: temp, x2: time, y: p.y, runType: p.runType };
      });

      const res = computeRsmContour(pts, { gridSize: 25, numLevels: 8 });

      expect(res.rSquared).toBeCloseTo(1, 10);
      expect(res.rmse).toBeCloseTo(0, 10);
      expect(res.stationaryType).toBe("maximum");
      expect(res.stationaryPoint).not.toBeNull();
      expect(res.stationaryPoint!.x1).toBeCloseTo(180 + 20 * 0.5, 6);
      expect(res.stationaryPoint!.x2).toBeCloseTo(40 + 10 * -0.25, 6);
      expect(res.stationaryPoint!.y).toBeCloseTo(100, 6);
      expect(res.eigenvalues[0]).toBeLessThan(0);
      expect(res.eigenvalues[1]).toBeLessThan(0);
      expect(res.zGrid).toHaveLength(25);
      expect(res.zGrid[0]).toHaveLength(25);
      expect(res.levels).toHaveLength(8);
    });

    it("classifies minimum and saddle surfaces accurately", () => {
      const minRes = computeRsmContour(
        buildCcdPoints((x1, x2) => 12 + 4 * (x1 + 0.2) ** 2 + 1.5 * (x2 - 0.3) ** 2)
      );
      expect(minRes.rSquared).toBeCloseTo(1, 10);
      expect(minRes.stationaryType).toBe("minimum");
      expect(minRes.stationaryPoint!.x1).toBeCloseTo(-0.2, 6);
      expect(minRes.stationaryPoint!.x2).toBeCloseTo(0.3, 6);
      expect(minRes.stationaryPoint!.y).toBeCloseTo(12, 6);

      const saddleRes = computeRsmContour(
        buildCcdPoints((x1, x2) => 50 + 2 * (x1 - 0.1) ** 2 - 3 * (x2 + 0.4) ** 2)
      );
      expect(saddleRes.rSquared).toBeCloseTo(1, 10);
      expect(saddleRes.stationaryType).toBe("saddle");
      expect(saddleRes.stationaryPoint!.x1).toBeCloseTo(0.1, 6);
      expect(saddleRes.stationaryPoint!.x2).toBeCloseTo(-0.4, 6);
      expect(saddleRes.stationaryPoint!.y).toBeCloseTo(50, 6);
    });

    it("throws when fewer than 6 valid points are supplied", () => {
      expect(() =>
        computeRsmContour([
          { x1: 0, x2: 0, y: 1 },
          { x1: 1, x2: 0, y: 2 },
          { x1: 0, x2: 1, y: 3 }
        ])
      ).toThrow(/at least 6/);
    });
  });
});
