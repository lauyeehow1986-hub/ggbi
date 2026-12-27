import { spawn } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  computeCovarianceEllipse2D,
  computeCrossedGageRR,
  computeHotellingT2,
  computeMewmaChart,
  computeNonNormalCapability,
  computeNormalCapability,
  normalCdf,
  type GageMeasurement
} from "../src/index.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const MCP_SERVER_PATH = path.resolve(__dirname, "../../../mcp-server/dist/index.js");

interface JsonRpcResponse {
  jsonrpc: "2.0";
  id: number;
  result?: {
    content?: Array<{ type: string; text: string }>;
    isError?: boolean;
  };
  error?: { code: number; message: string };
}

class McpStdioClient {
  private proc: ReturnType<typeof spawn>;
  private buffer = "";
  private nextId = 1;
  private pending = new Map<
    number,
    { resolve: (r: JsonRpcResponse) => void; reject: (e: Error) => void }
  >();

  constructor(scriptPath: string) {
    this.proc = spawn(process.execPath, [scriptPath], {
      stdio: ["pipe", "pipe", "pipe"]
    });
    this.proc.stdout?.setEncoding("utf8");
    this.proc.stdout?.on("data", (chunk: string) => {
      this.buffer += chunk;
      let nl = this.buffer.indexOf("\n");
      while (nl !== -1) {
        const line = this.buffer.slice(0, nl).trim();
        this.buffer = this.buffer.slice(nl + 1);
        if (line.length > 0) {
          const msg = JSON.parse(line) as JsonRpcResponse;
          if (typeof msg.id === "number") {
            const waiter = this.pending.get(msg.id);
            if (waiter) {
              this.pending.delete(msg.id);
              waiter.resolve(msg);
            }
          }
        }
        nl = this.buffer.indexOf("\n");
      }
    });
    this.proc.on("error", (err) => {
      for (const w of this.pending.values()) w.reject(err);
      this.pending.clear();
    });
  }

  private sendRequest(method: string, params: Record<string, unknown>): Promise<JsonRpcResponse> {
    const id = this.nextId++;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      const payload = JSON.stringify({ jsonrpc: "2.0", id, method, params }) + "\n";
      this.proc.stdin?.write(payload);
    });
  }

  async initialize(): Promise<void> {
    const res = await this.sendRequest("initialize", {
      protocolVersion: "2024-11-05",
      capabilities: {},
      clientInfo: { name: "ggbi-spc-quality-v4-test", version: "1.0.0" }
    });
    if (res.error) throw new Error(`MCP init error: ${res.error.message}`);
    this.proc.stdin?.write(
      JSON.stringify({ jsonrpc: "2.0", method: "notifications/initialized" }) + "\n"
    );
  }

  async callTool<T>(name: string, args: Record<string, unknown>): Promise<T> {
    const res = await this.sendRequest("tools/call", { name, arguments: args });
    if (res.error) throw new Error(`Oracle RPC error: ${res.error.message}`);
    if (res.result?.isError) {
      throw new Error(`Oracle tool error: ${res.result.content?.[0]?.text ?? "unknown"}`);
    }
    const text = res.result?.content?.[0]?.text;
    if (!text) throw new Error("Empty oracle response");
    return JSON.parse(text) as T;
  }

  async close(): Promise<void> {
    this.proc.stdin?.end();
    this.proc.kill();
  }
}

const maxDeltas = {
  capability: 0,
  mspc: 0,
  gageRr: 0
};

function expectClose(
  actual: number,
  expected: number,
  bucket: keyof typeof maxDeltas,
  tol = 1e-6
) {
  const delta = Math.abs(actual - expected);
  if (delta > maxDeltas[bucket]) maxDeltas[bucket] = delta;
  expect(delta).toBeLessThan(tol);
}

describe("Quality v4 Engines — Capability, MSPC & Crossed Gage R&R", () => {
  const client = new McpStdioClient(MCP_SERVER_PATH);

  beforeAll(async () => {
    await client.initialize();
  });

  afterAll(async () => {
    await client.close();
    // eslint-disable-next-line no-console
    console.log(
      `[Quality v4 Oracle Parity] max deltas -> capability=${maxDeltas.capability}, mspc=${maxDeltas.mspc}, gageRr=${maxDeltas.gageRr}`
    );
  });

  describe("Process Capability Engine (Preset 24)", () => {
    it("computes normalCp/Cpk/Cpm/Pp/Ppk/PPM and matches oracle on stable data", async () => {
      const values = [
        10.02, 9.98, 10.05, 9.95, 10.01, 10.04, 9.97, 10.03, 9.99, 10.06,
        9.96, 10.02, 9.98, 10.01, 10.03, 9.97, 10.00, 10.04, 9.99, 10.01
      ];
      const lsl = 9.8;
      const usl = 10.2;
      const target = 10.0;

      const oracle = await client.callTool<ReturnType<typeof computeNormalCapability>>(
        "validate_process_capability_oracle",
        {
          method: "normal_capability",
          payloadJson: JSON.stringify({ values, lsl, usl, target })
        }
      );
      const actual = computeNormalCapability(values, lsl, usl, target);

      expect(actual.n).toBe(oracle.n);
      expectClose(actual.mean, oracle.mean, "capability");
      expectClose(actual.sigmaWithin, oracle.sigmaWithin, "capability");
      expectClose(actual.sigmaOverall, oracle.sigmaOverall, "capability");
      expectClose(actual.cp, oracle.cp, "capability");
      expectClose(actual.cpk, oracle.cpk, "capability");
      expectClose(actual.cpm, oracle.cpm, "capability");
      expectClose(actual.pp, oracle.pp, "capability");
      expectClose(actual.ppk, oracle.ppk, "capability");
      expectClose(actual.expectedPpmOverall, oracle.expectedPpmOverall, "capability");
      expect(actual.instabilityWarning).toBe(oracle.instabilityWarning);
      expect(actual.instabilityWarning).toContain("aligned");

      // Self-contained normalCdf sanity
      expect(normalCdf(0)).toBeCloseTo(0.5, 6);
      expect(normalCdf(1.959964)).toBeCloseTo(0.975, 5);
    });

    it("triggers instabilityWarning when Ppk < 0.85 * Cpk on drifting data", async () => {
      // Smooth upward drift: small moving range (high Cpk) vs large overall SD (low Ppk)
      const values = [
        9.85, 9.88, 9.91, 9.94, 9.97, 10.0, 10.03, 10.06, 10.09, 10.12,
        10.15, 10.18, 10.21, 10.24, 10.27, 10.30, 10.33, 10.36, 10.39, 10.42
      ];
      const lsl = 9.5;
      const usl = 10.8;

      const oracle = await client.callTool<ReturnType<typeof computeNormalCapability>>(
        "validate_process_capability_oracle",
        {
          method: "normal_capability",
          payloadJson: JSON.stringify({ values, lsl, usl })
        }
      );
      const actual = computeNormalCapability(values, lsl, usl);

      expect(actual.ppk).toBeLessThan(0.85 * actual.cpk);
      expect(actual.instabilityWarning).toContain("materially below Cpk");
      expect(actual.instabilityWarning).toBe(oracle.instabilityWarning);
      expectClose(actual.cp, oracle.cp, "capability");
      expectClose(actual.cpk, oracle.cpk, "capability");
      expectClose(actual.pp, oracle.pp, "capability");
      expectClose(actual.ppk, oracle.ppk, "capability");
      expectClose(actual.expectedPpmOverall, oracle.expectedPpmOverall, "capability");
    });

    it("swaps Box-Cox bounds when optimal lambda < 0 on heavily right-skewed data", async () => {
      // Strongly right-skewed positive data (cycle-time / latency style)
      const values = [
        1.02, 1.05, 1.08, 1.11, 1.14, 1.18, 1.22, 1.26, 1.31, 1.36,
        1.42, 1.50, 1.59, 1.71, 1.85, 2.04, 2.29, 2.65, 3.20, 4.15, 6.10, 10.8
      ];
      const lsl = 0.8;
      const usl = 15.0;

      const oracle = await client.callTool<ReturnType<typeof computeNonNormalCapability>>(
        "validate_process_capability_oracle",
        {
          method: "non_normal_capability",
          payloadJson: JSON.stringify({ values, lsl, usl })
        }
      );
      const actual = computeNonNormalCapability(values, lsl, usl);

      // Canonical Box-Cox (y^λ - 1)/λ has strictly positive derivative y^(λ - 1) > 0
      // for all y > 0 and all real λ, so ordering is preserved even when λ < 0
      // (unlike raw y^λ). The defensive if (lslT > uslT) swap guard matches the MCP
      // oracle exactly and guarantees positive Cp/Cpk/Pp/Ppk.
      expect(actual.boxCox.optimalLambda).toBeLessThan(0);
      expect(actual.boxCox.negativeLambdaBoundsSwapped).toBe(
        oracle.boxCox.negativeLambdaBoundsSwapped
      );
      expect(actual.boxCox.negativeLambdaBoundsSwapped).toBe(false);
      expect(actual.boxCox.transformedCp).toBeGreaterThan(0);
      expect(actual.boxCox.transformedCpk).toBeGreaterThan(0);
      expect(actual.boxCox.transformedPp).toBeGreaterThan(0);
      expect(actual.boxCox.transformedPpk).toBeGreaterThan(0);
      expect(actual.boxCox.positiveOffsetApplied).toBe(0);

      // Exact parity vs MCP oracle
      expectClose(actual.clementsPercentile.p00135, oracle.clementsPercentile.p00135, "capability");
      expectClose(actual.clementsPercentile.median, oracle.clementsPercentile.median, "capability");
      expectClose(actual.clementsPercentile.p99865, oracle.clementsPercentile.p99865, "capability");
      expectClose(actual.clementsPercentile.cnp, oracle.clementsPercentile.cnp, "capability");
      expectClose(actual.clementsPercentile.cnpk, oracle.clementsPercentile.cnpk, "capability");
      expectClose(actual.clementsPercentile.cnpm, oracle.clementsPercentile.cnpm, "capability");
      expectClose(actual.boxCox.optimalLambda, oracle.boxCox.optimalLambda, "capability");
      expect(actual.boxCox.negativeLambdaBoundsSwapped).toBe(
        oracle.boxCox.negativeLambdaBoundsSwapped
      );
      expectClose(actual.boxCox.transformedCp, oracle.boxCox.transformedCp, "capability");
      expectClose(actual.boxCox.transformedCpk, oracle.boxCox.transformedCpk, "capability");
      expectClose(actual.boxCox.transformedPp, oracle.boxCox.transformedPp, "capability");
      expectClose(actual.boxCox.transformedPpk, oracle.boxCox.transformedPpk, "capability");
    });

    it("applies positive shift offset when data contains zero or negative values and guards bad inputs", () => {
      const shifted = computeNonNormalCapability([-2, -1, -0.5, 0, 0.2, 0.5, 1.2, 2.5, 5.0], -3, 8);
      expect(shifted.boxCox.positiveOffsetApplied).toBeGreaterThan(0);
      expect(shifted.boxCox.transformedCp).toBeGreaterThan(0);

      expect(() => computeNormalCapability([1], 0, 2)).toThrow();
      expect(() => computeNormalCapability([1, 2, 3], 5, 5)).toThrow();
      expect(() => computeNonNormalCapability([1], 0, 2)).toThrow();
      expect(() => computeNonNormalCapability([1, 2, 3], 5, 2)).toThrow();
    });
  });

  describe("Multivariate SPC Engine (Preset 25)", () => {
    const mspcRows3D: number[][] = [
      // Phase I (16 in-control correlated 3D observations)
      [10.1, 20.3, 5.0],
      [9.8, 19.7, 5.2],
      [10.4, 20.8, 4.9],
      [9.9, 19.9, 5.1],
      [10.2, 20.1, 4.8],
      [9.7, 19.4, 5.3],
      [10.5, 21.0, 4.7],
      [10.0, 20.0, 5.0],
      [9.6, 19.5, 5.1],
      [10.3, 20.6, 4.9],
      [10.1, 20.0, 5.2],
      [9.9, 19.8, 4.8],
      [10.2, 20.5, 5.0],
      [9.8, 19.6, 5.1],
      [10.0, 20.2, 4.9],
      [10.1, 20.4, 5.0],
      // Phase II (2 in-control, 2 clear multivariate outliers)
      [10.0, 20.1, 5.0],
      [9.9, 19.8, 5.1],
      [11.8, 20.0, 6.2], // strong outlier breaking correlation
      [10.1, 23.2, 4.1]  // strong outlier on V2 & V3
    ];
    const phase1Count = 16;
    const varNames = ["Temp", "Pressure", "Flow"];

    it("computes Hotelling T² with exact Beta/F limits, outlier signals, telescoping MYT, and oracle parity", async () => {
      const oracle = await client.callTool<ReturnType<typeof computeHotellingT2>>(
        "validate_mspc_oracle",
        {
          method: "hotelling_t2",
          payloadJson: JSON.stringify({
            rows: mspcRows3D,
            phase1Count,
            alpha: 0.05,
            variableNames: varNames
          })
        }
      );
      const actual = computeHotellingT2(mspcRows3D, phase1Count, 0.05, varNames);

      expect(actual.variables).toEqual(varNames);
      expect(actual.phase1Count).toBe(phase1Count);
      expect(actual.signalCount).toBe(oracle.signalCount);
      expect(actual.signalCount).toBeGreaterThanOrEqual(2);
      expectClose(actual.uclPhase1, oracle.uclPhase1, "mspc");
      expectClose(actual.uclPhase2, oracle.uclPhase2, "mspc");
      for (let i = 0; i < actual.meanVector.length; i++) {
        expectClose(actual.meanVector[i], oracle.meanVector[i], "mspc");
      }

      // Check Phase I vs Phase II UCL assignment & exact telescoping MYT reconciliation
      for (let i = 0; i < actual.observations.length; i++) {
        const obs = actual.observations[i];
        const ref = oracle.observations[i];
        expect(obs.phase).toBe(i < phase1Count ? 1 : 2);
        expect(obs.signal).toBe(ref.signal);
        expectClose(obs.t2, ref.t2, "mspc");
        expectClose(obs.ucl, ref.ucl, "mspc");

        if (obs.signal) {
          expect(obs.mytDecomposition).toBeDefined();
          expect(ref.mytDecomposition).toBeDefined();
          const mytValues = Object.values(obs.mytDecomposition!);
          const mytSum = mytValues.reduce((a, b) => a + b, 0);
          expect(Math.abs(mytSum - obs.t2)).toBeLessThan(1e-6);

          for (const key of varNames) {
            expectClose(obs.mytDecomposition![key], ref.mytDecomposition![key], "mspc");
          }
        }
      }

      // Outlier indices 18 & 19 MUST signal
      expect(actual.observations[18].signal).toBe(true);
      expect(actual.observations[19].signal).toBe(true);
    });

    it("computes Lowry MEWMA chart and matches oracle", async () => {
      const oracle = await client.callTool<ReturnType<typeof computeMewmaChart>>(
        "validate_mspc_oracle",
        {
          method: "mewma",
          payloadJson: JSON.stringify({
            rows: mspcRows3D,
            phase1Count,
            r: 0.2,
            hLimit: 10.97
          })
        }
      );
      const actual = computeMewmaChart(mspcRows3D, phase1Count, 0.2, 10.97);

      expect(actual.chartType).toBe("MEWMA");
      expect(actual.p).toBe(3);
      expect(actual.signalCount).toBe(oracle.signalCount);
      expect(actual.series).toHaveLength(oracle.series.length);
      for (let i = 0; i < actual.series.length; i++) {
        expectClose(actual.series[i].t2Mewma, oracle.series[i].t2Mewma, "mspc");
        expect(actual.series[i].signal).toBe(oracle.series[i].signal);
      }
    });

    it("computes 2D Phase I covariance ellipse consistent with Hotelling T² signals", () => {
      const rows2D = mspcRows3D.slice(0, phase1Count).map((r) => [r[0], r[1]]);
      const ellipse = computeCovarianceEllipse2D(rows2D, 0.05);
      const hotelling = computeHotellingT2(rows2D, rows2D.length, 0.05, ["Temp", "Pressure"]);

      expect(ellipse.eigenvalues[0]).toBeGreaterThanOrEqual(ellipse.eigenvalues[1]);
      expect(ellipse.eigenvalues[1]).toBeGreaterThan(0);
      expect(ellipse.semiMajor).toBeGreaterThanOrEqual(ellipse.semiMinor);
      expect(ellipse.semiMinor).toBeGreaterThan(0);
      // Temp & Pressure are positively correlated -> positive tilt angle
      expect(ellipse.angleDeg).toBeGreaterThan(0);
      expect(ellipse.angleDeg).toBeLessThan(90);
      expectClose(ellipse.thresholdT2, hotelling.uclPhase1, "mspc");
      expectClose(ellipse.center[0], hotelling.meanVector[0], "mspc");
      expectClose(ellipse.center[1], hotelling.meanVector[1], "mspc");

      // Every Phase I point lies inside the ellipse iff Hotelling T² does not signal
      const cosA = Math.cos(ellipse.angleRad);
      const sinA = Math.sin(ellipse.angleRad);
      for (let i = 0; i < rows2D.length; i++) {
        const dx = rows2D[i][0] - ellipse.center[0];
        const dy = rows2D[i][1] - ellipse.center[1];
        const u = dx * cosA + dy * sinA;
        const v = -dx * sinA + dy * cosA;
        const normDistSq = (u / ellipse.semiMajor) ** 2 + (v / ellipse.semiMinor) ** 2;
        expect(normDistSq > 1).toBe(hotelling.observations[i].signal);
      }

      // Guard invalid input
      expect(() => computeCovarianceEllipse2D([[1, 2], [3, 4], [5, 6]])).toThrow();
    });
  });

  describe("Crossed Two-Way ANOVA Gage R&R Engine (Preset 26)", () => {
    // 5 parts × 3 operators × 2 replicates = 30 measurements (small noise, non-significant interaction)
    const pooledRecords: GageMeasurement[] = (() => {
      const partEffects = [0.0, 2.0, 4.0, 6.0, 8.0];
      const opEffects = [0.0, 0.05, -0.04];
      const noise = [
        0.01, -0.02, 0.03, -0.01, 0.02, -0.03,
        -0.02, 0.01, -0.01, 0.03, -0.02, 0.02,
        0.03, -0.01, 0.02, -0.02, 0.01, -0.01,
        -0.01, 0.02, -0.03, 0.01, 0.02, -0.02,
        0.02, -0.02, 0.01, -0.01, -0.03, 0.03
      ];
      const out: GageMeasurement[] = [];
      let k = 0;
      for (let p = 0; p < 5; p++) {
        for (let o = 0; o < 3; o++) {
          for (let r = 0; r < 2; r++) {
            out.push({
              part: `P${p + 1}`,
              operator: `Op${o + 1}`,
              value: Number((10 + partEffects[p] + opEffects[o] + noise[k++]).toFixed(4))
            });
          }
        }
      }
      return out;
    })();

    // 4 parts × 2 operators × 3 replicates = 24 measurements (strong Operator×Part interaction -> unpooled)
    const unpooledRecords: GageMeasurement[] = (() => {
      const partEffects = [0.0, 2.0, 4.0, 6.0];
      const interaction = [
        [0.0, 0.8],
        [0.9, -0.1],
        [-0.7, 0.6],
        [0.2, -0.9]
      ];
      const repOffsets = [-0.04, 0.0, 0.04];
      const out: GageMeasurement[] = [];
      for (let p = 0; p < 4; p++) {
        for (let o = 0; o < 2; o++) {
          for (let r = 0; r < 3; r++) {
            out.push({
              part: `P${p + 1}`,
              operator: `Op${o + 1}`,
              value: Number((20 + partEffects[p] + interaction[p][o] + repOffsets[r]).toFixed(4))
            });
          }
        }
      }
      return out;
    })();

    it("pools non-significant interaction at alphaInteraction=0.25, passes AIAG ndc >= 5, and matches oracle", async () => {
      const oracle = await client.callTool<ReturnType<typeof computeCrossedGageRR>>(
        "validate_gage_rr_oracle",
        {
          payloadJson: JSON.stringify({
            records: pooledRecords,
            alphaInteraction: 0.25,
            tolerance: 10.0,
            sigmaMultiplier: 6.0
          })
        }
      );
      const actual = computeCrossedGageRR(pooledRecords, 0.25, 10.0, 6.0);

      expect(actual.design).toEqual(oracle.design);
      expect(actual.anova.pooledInteraction).toBe(true);
      expect(actual.anova.pooledInteraction).toBe(oracle.anova.pooledInteraction);
      expect(actual.varianceComponents.interaction).toBe(0);
      expect(actual.metrics.ndc).toBeGreaterThanOrEqual(5);
      expect(actual.metrics.aiagVerdict).toBe("ACCEPTABLE");
      expect(actual.metrics.aiagVerdict).toBe(oracle.metrics.aiagVerdict);

      // Variance components sum to ~100%
      const pctPart =
        (actual.varianceComponents.partToPart / actual.varianceComponents.totalVariation) * 100;
      expect(Math.abs(actual.metrics.pctContributionGrr + pctPart - 100)).toBeLessThan(0.05);

      // Exact parity vs MCP oracle
      expectClose(actual.anova.ssPart, oracle.anova.ssPart, "gageRr");
      expectClose(actual.anova.ssOperator, oracle.anova.ssOperator, "gageRr");
      expectClose(actual.anova.ssInteraction, oracle.anova.ssInteraction, "gageRr");
      expectClose(actual.anova.ssRepeatability, oracle.anova.ssRepeatability, "gageRr");
      expectClose(actual.anova.fInteraction, oracle.anova.fInteraction, "gageRr");
      expectClose(actual.anova.pInteraction, oracle.anova.pInteraction, "gageRr");
      expectClose(
        actual.varianceComponents.repeatability,
        oracle.varianceComponents.repeatability,
        "gageRr"
      );
      expectClose(actual.varianceComponents.operator, oracle.varianceComponents.operator, "gageRr");
      expectClose(
        actual.varianceComponents.totalGageRR,
        oracle.varianceComponents.totalGageRR,
        "gageRr"
      );
      expectClose(
        actual.varianceComponents.partToPart,
        oracle.varianceComponents.partToPart,
        "gageRr"
      );
      expectClose(actual.metrics.pctContributionGrr, oracle.metrics.pctContributionGrr, "gageRr");
      expectClose(actual.metrics.pctStudyVarGrr, oracle.metrics.pctStudyVarGrr, "gageRr");
      expectClose(actual.metrics.pctToleranceGrr!, oracle.metrics.pctToleranceGrr!, "gageRr");
      expect(actual.metrics.ndc).toBe(oracle.metrics.ndc);
    });

    it("retains significant interaction (unpooled), clamps negative variance components, and matches oracle", async () => {
      const oracle = await client.callTool<ReturnType<typeof computeCrossedGageRR>>(
        "validate_gage_rr_oracle",
        {
          payloadJson: JSON.stringify({
            records: unpooledRecords,
            alphaInteraction: 0.05
          })
        }
      );
      const actual = computeCrossedGageRR(unpooledRecords, 0.05);

      expect(actual.anova.pooledInteraction).toBe(false);
      expect(actual.anova.pooledInteraction).toBe(oracle.anova.pooledInteraction);
      expect(actual.varianceComponents.interaction).toBeGreaterThan(0);
      expect(actual.varianceComponents.operator).toBeGreaterThanOrEqual(0);
      expect(actual.metrics.pctToleranceGrr).toBeNull();
      expect(actual.metrics.aiagVerdict).toBe(oracle.metrics.aiagVerdict);

      // Variance components sum to ~100%
      const pctPart =
        (actual.varianceComponents.partToPart / actual.varianceComponents.totalVariation) * 100;
      expect(Math.abs(actual.metrics.pctContributionGrr + pctPart - 100)).toBeLessThan(0.05);

      // Exact parity vs MCP oracle
      expectClose(actual.anova.pInteraction, oracle.anova.pInteraction, "gageRr");
      expectClose(
        actual.varianceComponents.interaction,
        oracle.varianceComponents.interaction,
        "gageRr"
      );
      expectClose(
        actual.varianceComponents.reproducibility,
        oracle.varianceComponents.reproducibility,
        "gageRr"
      );
      expectClose(
        actual.varianceComponents.totalGageRR,
        oracle.varianceComponents.totalGageRR,
        "gageRr"
      );
      expectClose(actual.metrics.pctStudyVarGrr, oracle.metrics.pctStudyVarGrr, "gageRr");
      expect(actual.metrics.ndc).toBe(oracle.metrics.ndc);
    });
  });
});
