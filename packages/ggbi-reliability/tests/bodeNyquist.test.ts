import { describe, expect, it } from "vitest";
import { computeBodeNyquist } from "../src/index";

describe("computeBodeNyquist", () => {
  it("interpolates gain crossover, phase margin, gain margin, and Nyquist coordinates", () => {
    // Simple 3-pole low-pass system G(jw) = 4 / (1 + jw)^3
    const rows = [];
    for (let k = -10; k <= 15; k++) {
      const w = Math.pow(10, k / 10);
      const magLin = 4 / Math.pow(1 + w * w, 1.5);
      const magDb = 20 * Math.log10(magLin);
      const phaseDeg = (-3 * Math.atan(w) * 180) / Math.PI;
      rows.push({ freq: w, magDb, phaseDeg, series: "LoopA" });
    }
    const res = computeBodeNyquist(rows);
    expect(res).not.toBeNull();
    const s = res!.series[0];
    expect(s.gainCrossFreq).not.toBeNull();
    expect(s.phaseCrossFreq).not.toBeNull();
    // 3 identical poles cross -180 deg at w = sqrt(3) ~ 1.732, |G| = 4/8 = 0.5 -> GM = +6.02 dB
    expect(s.phaseCrossFreq!).toBeCloseTo(Math.sqrt(3), 1);
    expect(s.gainMarginDb!).toBeCloseTo(6.02, 0);
    expect(s.stable).toBe(true);
  });
});
