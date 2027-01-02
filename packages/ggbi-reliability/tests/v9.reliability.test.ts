import { describe, expect, it } from "vitest";
import {
  computeMultiAxisStrip,
  computeSmithChart,
  type MultiAxisStripInputRow
} from "../src/index";

describe("computeMultiAxisStrip", () => {
  it("handles empty input and filters non-finite rows", () => {
    const empty = computeMultiAxisStrip([]);
    expect(empty.series).toEqual([]);
    expect(empty.xDomain).toEqual([0, 1]);
    expect(empty.totalInputPoints).toBe(0);
    expect(empty.totalPlottedPoints).toBe(0);
    expect(empty.droppedSeriesCount).toBe(0);

    const invalid = computeMultiAxisStrip([
      { x: Number.NaN, y: 1, series: "Bad" },
      { x: 1, y: Number.POSITIVE_INFINITY, series: "Bad" }
    ]);
    expect(invalid.series).toEqual([]);
    expect(invalid.totalInputPoints).toBe(0);
  });

  it("handles a single point and pads degenerate domains", () => {
    const res = computeMultiAxisStrip([{ x: 10, y: 42, label: "only" }]);
    expect(res.series).toHaveLength(1);
    const s = res.series[0];
    expect(s.name).toBe("Series 1");
    expect(s.inputCount).toBe(1);
    expect(s.plottedCount).toBe(1);
    expect(s.min).toBe(42);
    expect(s.max).toBe(42);
    expect(s.mean).toBe(42);
    expect(s.latest).toBe(42);
    expect(s.domain[0]).toBeLessThan(42);
    expect(s.domain[1]).toBeGreaterThan(42);
    expect(res.xDomain[0]).toBeLessThan(10);
    expect(res.xDomain[1]).toBeGreaterThan(10);
    expect(s.downsampled).toBe(false);
    expect(s.points[0].label).toBe("only");
  });

  it("pads domain for a flat constant series including zero", () => {
    const res = computeMultiAxisStrip([
      { x: 0, y: 0, series: "ZeroFlat" },
      { x: 5, y: 0, series: "ZeroFlat" },
      { x: 10, y: 0, series: "ZeroFlat" }
    ]);
    const s = res.series[0];
    expect(s.min).toBe(0);
    expect(s.max).toBe(0);
    expect(s.mean).toBe(0);
    expect(s.latest).toBe(0);
    expect(s.domain).toEqual([-1, 1]);
    expect(res.xDomain).toEqual([0, 10]);
  });

  it("keeps 4 series with independent Y domains sorted ascending by x", () => {
    const rows: MultiAxisStripInputRow[] = [
      { x: 2, y: 100, series: "Voltage" },
      { x: 1, y: 90, series: "Voltage" },
      { x: 1, y: 0.2, series: "Current" },
      { x: 2, y: 0.8, series: "Current" },
      { x: 1, y: 25, series: "Temp" },
      { x: 2, y: 35, series: "Temp" },
      { x: 1, y: 1000, series: "RPM" },
      { x: 2, y: 3000, series: "RPM" }
    ];

    const res = computeMultiAxisStrip(rows);
    expect(res.series).toHaveLength(4);
    expect(res.droppedSeriesCount).toBe(0);
    expect(res.series.map((s) => s.name)).toEqual([
      "Voltage",
      "Current",
      "Temp",
      "RPM"
    ]);
    expect(res.series[0].points.map((p) => p.x)).toEqual([1, 2]);
    expect(res.series[0].domain).toEqual([90, 100]);
    expect(res.series[0].latest).toBe(100);
    expect(res.series[1].domain).toEqual([0.2, 0.8]);
    expect(res.series[2].domain).toEqual([25, 35]);
    expect(res.series[3].domain).toEqual([1000, 3000]);
    expect(res.xDomain).toEqual([1, 2]);
    expect(res.totalInputPoints).toBe(8);
    expect(res.totalPlottedPoints).toBe(8);
  });

  it("caps series count to maxAxes (default 4, clamped 2..4) retaining highest variance", () => {
    const rows: MultiAxisStripInputRow[] = [
      { x: 0, y: 10, series: "Flat" },
      { x: 1, y: 10, series: "Flat" },
      { x: 0, y: 0, series: "HighA" },
      { x: 1, y: 100, series: "HighA" },
      { x: 0, y: 1, series: "Tiny" },
      { x: 1, y: 2, series: "Tiny" },
      { x: 0, y: 0, series: "HighB" },
      { x: 1, y: 80, series: "HighB" },
      { x: 0, y: 0, series: "MedA" },
      { x: 1, y: 40, series: "MedA" },
      { x: 0, y: 0, series: "MedB" },
      { x: 1, y: 20, series: "MedB" }
    ];

    const res4 = computeMultiAxisStrip(rows);
    expect(res4.series).toHaveLength(4);
    expect(res4.droppedSeriesCount).toBe(2);
    expect(res4.series.map((s) => s.name)).toEqual([
      "HighA",
      "HighB",
      "MedA",
      "MedB"
    ]);
    expect(res4.totalInputPoints).toBe(8);

    const resClampedLow = computeMultiAxisStrip(rows, { maxAxes: 1 });
    expect(resClampedLow.series).toHaveLength(2);
    expect(resClampedLow.droppedSeriesCount).toBe(4);
    expect(resClampedLow.series.map((s) => s.name)).toEqual(["HighA", "HighB"]);

    const resClampedHigh = computeMultiAxisStrip(rows, { maxAxes: 9 });
    expect(resClampedHigh.series).toHaveLength(4);
    expect(resClampedHigh.droppedSeriesCount).toBe(2);
  });

  it("downsamples 2,000 points to 200 via LTTB preserving first, last, and peaks", () => {
    const rows: MultiAxisStripInputRow[] = [];
    for (let i = 0; i < 2000; i++) {
      let y = Math.sin(i * 0.01);
      if (i === 500) y = 25; // strong positive spike
      if (i === 1500) y = -22; // strong negative spike
      rows.push({ x: i, y, series: "Sensor" });
    }

    const res = computeMultiAxisStrip(rows, { downsampleThreshold: 200 });
    expect(res.series).toHaveLength(1);
    const s = res.series[0];
    expect(s.inputCount).toBe(2000);
    expect(s.plottedCount).toBe(200);
    expect(s.downsampled).toBe(true);
    expect(s.points).toHaveLength(200);
    expect(s.points[0].x).toBe(0);
    expect(s.points[199].x).toBe(1999);
    expect(s.min).toBe(-22);
    expect(s.max).toBe(25);
    expect(s.points.some((p) => p.x === 500 && p.y === 25)).toBe(true);
    expect(s.points.some((p) => p.x === 1500 && p.y === -22)).toBe(true);
    expect(res.totalInputPoints).toBe(2000);
    expect(res.totalPlottedPoints).toBe(200);
  });
});

describe("computeSmithChart", () => {
  it("handles empty input cleanly", () => {
    const res = computeSmithChart([]);
    expect(res.series).toEqual([]);
    expect(res.pointCount).toBe(0);
    expect(res.minVswr).toBeNull();
    expect(res.bestReturnLossDb).toBeNull();
    expect(res.z0).toBe(50);
    expect(res.normalized).toBe(false);
    expect(res.resistanceCircles).toHaveLength(6);
    expect(res.reactanceArcs).toHaveLength(10);
    expect(res.vswrRings).toHaveLength(3);
  });

  it("computes exact analytical reflection coefficients for canonical normalized loads", () => {
    const res = computeSmithChart(
      [
        { r: 1, x: 0, label: "matched", freq: 1 },
        { r: 0, x: 0, label: "short", freq: 2 },
        { r: 0, x: 1, label: "inductive", freq: 3 },
        { r: 0, x: -1, label: "capacitive", freq: 4 }
      ],
      { normalize: false }
    );

    expect(res.normalized).toBe(false);
    expect(res.pointCount).toBe(4);
    const pts = res.series[0].points;

    // Matched load z = 1 + 0j -> Gamma = 0, VSWR = 1, RL = 120 dB
    expect(pts[0].gammaR).toBeCloseTo(0, 10);
    expect(pts[0].gammaI).toBeCloseTo(0, 10);
    expect(pts[0].gammaMag).toBeCloseTo(0, 10);
    expect(pts[0].vswr).toBeCloseTo(1, 10);
    expect(pts[0].returnLossDb).toBeCloseTo(120, 10);

    // Short z = 0 -> Gamma = -1 + 0j
    expect(pts[1].gammaR).toBeCloseTo(-1, 10);
    expect(pts[1].gammaI).toBeCloseTo(0, 10);
    expect(pts[1].gammaMag).toBeCloseTo(1, 10);
    expect(pts[1].vswr).toBe(999);
    expect(pts[1].returnLossDb).toBeCloseTo(0, 10);

    // Pure inductive z = 1j -> Gamma = 0 + 1j (+90 deg)
    expect(pts[2].gammaR).toBeCloseTo(0, 10);
    expect(pts[2].gammaI).toBeCloseTo(1, 10);
    expect(pts[2].gammaMag).toBeCloseTo(1, 10);
    expect(pts[2].gammaPhaseDeg).toBeCloseTo(90, 10);

    // Pure capacitive z = -1j -> Gamma = 0 - 1j (-90 deg)
    expect(pts[3].gammaR).toBeCloseTo(0, 10);
    expect(pts[3].gammaI).toBeCloseTo(-1, 10);
    expect(pts[3].gammaPhaseDeg).toBeCloseTo(-90, 10);

    expect(res.minVswr).toBeCloseTo(1, 10);
    expect(res.bestReturnLossDb).toBeCloseTo(120, 10);
  });

  it("handles open-circuit z = 1e6 -> Gamma ≈ 1", () => {
    const res = computeSmithChart([{ r: 1e6, x: 0 }], { normalize: false });
    const p = res.series[0].points[0];
    expect(p.gammaR).toBeCloseTo(1, 4);
    expect(p.gammaI).toBeCloseTo(0, 10);
    expect(p.gammaMag).toBeCloseTo(1, 4);
    expect(p.vswr).toBeCloseTo(1e6, 0);
  });

  it("auto-normalizes 50-ohm impedances and handles negative resistance defensively", () => {
    const res = computeSmithChart([
      { r: 50, x: 0, label: "50-ohm match" },
      { r: 100, x: 50, label: "2+1j" }
    ]);
    expect(res.normalized).toBe(true);
    expect(res.z0).toBe(50);

    const p0 = res.series[0].points[0];
    expect(p0.rn).toBeCloseTo(1, 10);
    expect(p0.xn).toBeCloseTo(0, 10);
    expect(p0.gammaR).toBeCloseTo(0, 10);
    expect(p0.gammaI).toBeCloseTo(0, 10);
    expect(p0.vswr).toBeCloseTo(1, 10);
    expect(p0.returnLossDb).toBeCloseTo(120, 10);

    const p1 = res.series[0].points[1];
    // z = 2 + 1j -> (z-1)/(z+1) = (1+1j)/(3+1j) = (4 + 2j)/10 = 0.4 + 0.2j
    expect(p1.gammaR).toBeCloseTo(0.4, 10);
    expect(p1.gammaI).toBeCloseTo(0.2, 10);

    // Defensive clamp for r = -1 normalized
    const neg = computeSmithChart([{ r: -1, x: 0 }], { normalize: false });
    const pn = neg.series[0].points[0];
    expect(pn.rn).toBe(-0.99);
    expect(Number.isFinite(pn.gammaR)).toBe(true);
    expect(Number.isFinite(pn.gammaI)).toBe(true);
    expect(Number.isFinite(pn.vswr)).toBe(true);
  });

  it("emits exact resistance circles, reactance arcs, and VSWR ring radii", () => {
    const res = computeSmithChart([], { vswrCircles: [1.5, 2.0, 3.0] });

    const r1 = res.resistanceCircles.find((c) => c.r === 1)!;
    expect(r1).toEqual({ r: 1, cx: 0.5, cy: 0, radius: 0.5 });

    const r0 = res.resistanceCircles.find((c) => c.r === 0)!;
    expect(r0).toEqual({ r: 0, cx: 0, cy: 0, radius: 1 });

    const r2 = res.resistanceCircles.find((c) => c.r === 2)!;
    expect(r2.cx).toBeCloseTo(2 / 3, 10);
    expect(r2.radius).toBeCloseTo(1 / 3, 10);

    const xPos1 = res.reactanceArcs.find((a) => a.x === 1)!;
    expect(xPos1).toEqual({ x: 1, cx: 1, cy: 1, radius: 1 });

    const xNeg2 = res.reactanceArcs.find((a) => a.x === -2)!;
    expect(xNeg2).toEqual({ x: -2, cx: 1, cy: -0.5, radius: 0.5 });

    expect(res.vswrRings).toHaveLength(3);
    expect(res.vswrRings[0].vswr).toBe(1.5);
    expect(res.vswrRings[0].radius).toBeCloseTo(0.5 / 2.5, 10);
    expect(res.vswrRings[1].vswr).toBe(2.0);
    expect(res.vswrRings[1].radius).toBeCloseTo(1 / 3, 10);
    expect(res.vswrRings[2].vswr).toBe(3.0);
    expect(res.vswrRings[2].radius).toBeCloseTo(0.5, 10);
  });
});
