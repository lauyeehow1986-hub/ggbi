import { spawn } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  D2_2,
  D4_2,
  classifyNhsMdcIcons,
  computeAnhojRules,
  computeCChart,
  computeEwmaChart,
  computeLaneyPrimeChart,
  computeNpChart,
  computePChart,
  computeSpcSuite,
  computeTabularCusum,
  computeUChart,
  computeXbarRChart,
  computeXbarSChart,
  computeXmRChart,
  detectNelsonRules,
  detectNhsMdcRules,
  detectViolationsByRuleSet,
  detectWesternElectricRules,
  getSubgroupConstants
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
      clientInfo: { name: "ggbi-spc-test", version: "1.0.0" }
    });
    if (res.error) throw new Error(`MCP init error: ${res.error.message}`);
    this.proc.stdin?.write(
      JSON.stringify({ jsonrpc: "2.0", method: "notifications/initialized" }) + "\n"
    );
  }

  async callSpcOracle<T>(method: string, payload: Record<string, unknown>): Promise<T> {
    const res = await this.sendRequest("tools/call", {
      name: "validate_spc_engine_oracle",
      arguments: {
        method,
        payloadJson: JSON.stringify(payload)
      }
    });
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

let maxObservedDelta = 0;
function expectClose(actual: number, expected: number, tol = 1e-6) {
  const delta = Math.abs(actual - expected);
  if (delta > maxObservedDelta) maxObservedDelta = delta;
  expect(delta).toBeLessThan(tol);
}

describe("MCP SPC Oracle Parity (validate_spc_engine_oracle)", () => {
  const client = new McpStdioClient(MCP_SERVER_PATH);

  beforeAll(async () => {
    await client.initialize();
  });

  afterAll(async () => {
    await client.close();
    // eslint-disable-next-line no-console
    console.log(`[SPC Oracle] Max numerical delta observed: ${maxObservedDelta}`);
  });

  it("matches XmR limits, Nelson violations, Anhøj rules, and NHS MDC icons", async () => {
    const values = [
      10.2, 9.8, 10.1, 10.4, 9.9, 10.0, 10.3, 9.7, 10.2, 10.1,
      10.0, 9.6, 10.5, 10.2, 9.9, 10.1, 10.3, 10.0, 9.8, 12.6
    ];
    const oracle = await client.callSpcOracle<Record<string, unknown>>("xmr", {
      values,
      improvementDirection: "increase",
      targetValue: 9.0
    });
    const actual = computeXmRChart(values, "increase", 9.0);

    expect(actual.chartType).toBe(oracle.chartType);
    expectClose(actual.cl, oracle.cl as number);
    expectClose(actual.mrBar, oracle.mrBar as number);
    expectClose(actual.sigma, oracle.sigma as number);
    expectClose(actual.ucl, oracle.ucl as number);
    expectClose(actual.lcl, oracle.lcl as number);
    expectClose(actual.mrUcl, oracle.mrUcl as number);
    expect(actual.mrCl).toBe(actual.mrBar);
    expect(actual.mrLcl).toBe(0);
    expect(actual.mrValues[0]).toBeNull();
    expect(actual.mrValues).toHaveLength(values.length);
    expect(actual.nelsonViolations).toEqual(oracle.nelsonViolations);
    expect(actual.anhoj).toEqual(oracle.anhoj);

    const oracleIcons = oracle.nhsMdcIcons as { variation: string; assurance: string };
    expect(actual.nhsMdcIcons.variation).toBe(oracleIcons.variation);
    expect(actual.nhsMdcIcons.assurance).toBe(oracleIcons.assurance);
  });

  it("matches Laney p' on high-volume overdispersed denominators", async () => {
    const numerators = [142, 198, 165, 240, 110, 285, 175, 210, 155, 230, 190, 260];
    const denominators = [
      10000, 12000, 11500, 13000, 9500, 14000, 11000, 12500, 10800, 13200, 11800, 12900
    ];
    const oracle = await client.callSpcOracle<{
      chartType: string;
      cl: number;
      mrZBar: number;
      sigmaZ: number;
      points: Array<{
        index: number;
        rate: number;
        zScore: number;
        lcl: number;
        ucl: number;
        outOfControl: boolean;
      }>;
    }>("laney_p", { numerators, denominators });
    const actual = computeLaneyPrimeChart(numerators, denominators, "laney_p");

    expect(actual.chartType).toBe("laney_p");
    expectClose(actual.cl, oracle.cl);
    expectClose(actual.mrZBar, oracle.mrZBar);
    expectClose(actual.sigmaZ, oracle.sigmaZ);
    expect(actual.sigmaZ).toBeGreaterThan(1);
    expect(actual.sigmas).toHaveLength(numerators.length);
    expect(actual.points).toHaveLength(oracle.points.length);
    for (let i = 0; i < actual.points.length; i++) {
      expectClose(actual.points[i].rate, oracle.points[i].rate);
      expectClose(actual.points[i].zScore, oracle.points[i].zScore);
      expectClose(actual.points[i].lcl, oracle.points[i].lcl);
      expectClose(actual.points[i].ucl, oracle.points[i].ucl);
      expect(actual.points[i].lcl).toBeGreaterThanOrEqual(0);
      expect(actual.points[i].ucl).toBeLessThanOrEqual(1);
      expect(actual.points[i].outOfControl).toBe(oracle.points[i].outOfControl);
    }
  });

  it("matches Laney u' on overdispersed count rates", async () => {
    const numerators = [38, 62, 41, 79, 29, 85, 44, 58, 35, 72, 51, 66];
    const denominators = [12, 14, 11, 15, 10, 16, 12, 13, 11, 14, 13, 15];
    const oracle = await client.callSpcOracle<{
      chartType: string;
      cl: number;
      mrZBar: number;
      sigmaZ: number;
      points: Array<{
        index: number;
        rate: number;
        zScore: number;
        lcl: number;
        ucl: number;
        outOfControl: boolean;
      }>;
    }>("laney_u", { numerators, denominators });
    const actual = computeLaneyPrimeChart(numerators, denominators, "laney_u");

    expect(actual.chartType).toBe("laney_u");
    expectClose(actual.cl, oracle.cl);
    expectClose(actual.mrZBar, oracle.mrZBar);
    expectClose(actual.sigmaZ, oracle.sigmaZ);
    for (let i = 0; i < actual.points.length; i++) {
      expectClose(actual.points[i].rate, oracle.points[i].rate);
      expectClose(actual.points[i].zScore, oracle.points[i].zScore);
      expectClose(actual.points[i].lcl, oracle.points[i].lcl);
      expectClose(actual.points[i].ucl, oracle.points[i].ucl);
      expect(actual.points[i].lcl).toBeGreaterThanOrEqual(0);
      expect(actual.points[i].outOfControl).toBe(oracle.points[i].outOfControl);
    }
  });

  it("matches EWMA exact time-varying control limits", async () => {
    const values = [10, 10.2, 9.9, 10.5, 10.8, 11.1, 11.4, 11.7, 12.0, 12.2, 12.5, 12.8];
    const oracle = await client.callSpcOracle<{
      chartType: string;
      target: number;
      sigma: number;
      lambda: number;
      L: number;
      series: Array<{
        index: number;
        value: number;
        ewma: number;
        lcl: number;
        ucl: number;
        signal: boolean;
      }>;
    }>("ewma", { values, lambda: 0.2, L: 2.8, target: 10.0, sigmaOverride: 0.5 });
    const actual = computeEwmaChart(values, 0.2, 2.8, 10.0, 0.5);

    expectClose(actual.target, oracle.target);
    expectClose(actual.sigma, oracle.sigma);
    expect(actual.series).toHaveLength(oracle.series.length);
    for (let i = 0; i < actual.series.length; i++) {
      expectClose(actual.series[i].ewma, oracle.series[i].ewma);
      expectClose(actual.series[i].lcl, oracle.series[i].lcl);
      expectClose(actual.series[i].ucl, oracle.series[i].ucl);
      expect(actual.series[i].signal).toBe(oracle.series[i].signal);
    }
  });

  it("matches Tabular CUSUM and enforces strict > h boundary (equality does NOT signal)", async () => {
    // target=0, sigma=1, k=0.5, h=4.0
    // step 0: x=2.5 -> z=2.5, cPlus = 2.0 (no signal)
    // step 1: x=2.5 -> z=2.5, cPlus = 4.0 === h (MUST NOT signal!)
    // step 2: x=0.51 -> z=0.51, cPlus = 4.01 > h (MUST signal!)
    const values = [2.5, 2.5, 0.51, 0.0, -3.5, -2.5];
    const oracle = await client.callSpcOracle<{
      chartType: string;
      mu0: number;
      sigma: number;
      k: number;
      h: number;
      series: Array<{
        index: number;
        z: number;
        cPlus: number;
        cMinus: number;
        upperSignal: boolean;
        lowerSignal: boolean;
      }>;
    }>("cusum", { values, k: 0.5, h: 4.0, target: 0, sigmaOverride: 1.0 });
    const actual = computeTabularCusum(values, 0.5, 4.0, 0, 1.0);

    expectClose(actual.mu0, oracle.mu0);
    expectClose(actual.sigma, oracle.sigma);
    for (let i = 0; i < actual.series.length; i++) {
      expectClose(actual.series[i].z, oracle.series[i].z);
      expectClose(actual.series[i].cPlus, oracle.series[i].cPlus);
      expectClose(actual.series[i].cMinus, oracle.series[i].cMinus);
      expect(actual.series[i].upperSignal).toBe(oracle.series[i].upperSignal);
      expect(actual.series[i].lowerSignal).toBe(oracle.series[i].lowerSignal);
    }

    // Explicit strict boundary assertions
    expect(actual.series[1].cPlus).toBe(4.0);
    expect(actual.series[1].upperSignal).toBe(false);
    expect(actual.series[2].cPlus).toBe(4.01);
    expect(actual.series[2].upperSignal).toBe(true);
  });

  it("matches Anhøj run-chart shift and crossings signals", async () => {
    const values = [
      1, 2, 1.5, 2.2, 1.8, 2.1, 1.9, 2.0, 2.3, 1.7,
      10, 11, 10.5, 11.2, 10.8, 11.1, 10.9, 11.0, 11.3, 10.7
    ];
    const oracle = await client.callSpcOracle<ReturnType<typeof computeAnhojRules>>("anhoj", {
      values
    });
    const actual = computeAnhojRules(values);
    expect(actual).toEqual(oracle);
    expect(actual.shiftSignal).toBe(true);
    expect(actual.crossingsSignal).toBe(true);
  });
});

describe("All 8 Nelson Rules, Western Electric, NHS MDC & Glyph Mapping", () => {
  it("triggers Nelson Rule 1 (beyond ±3σ)", () => {
    const v = [0, 0, 3.1, -3.5, 0];
    const res = detectNelsonRules(v, 0, 1);
    expect(res.find((r) => r.index === 2)?.rules).toContain(1);
    expect(res.find((r) => r.index === 3)?.rules).toContain(1);
    const det = detectViolationsByRuleSet(v, 0, 1, "nelson_8");
    expect(det.find((d) => d.index === 2)?.glyph).toBe("diamond");
  });

  it("triggers Nelson Rule 2 (9 consecutive same side of CL)", () => {
    const v = [-0.5, 0.2, 0.3, 0.1, 0.4, 0.2, 0.3, 0.1, 0.2, 0.4];
    const res = detectNelsonRules(v, 0, 1);
    expect(res.find((r) => r.index === 9)?.rules).toContain(2);
    const det = detectViolationsByRuleSet(v, 0, 1, "nelson_8");
    expect(det.find((d) => d.index === 9)?.glyph).toBe("square");
  });

  it("triggers Nelson Rule 3 (6 consecutive strictly increasing/decreasing)", () => {
    const inc = [0.1, 0.2, 0.3, 0.4, 0.5, 0.6];
    const dec = [0.6, 0.5, 0.4, 0.3, 0.2, 0.1];
    expect(detectNelsonRules(inc, 0, 1).find((r) => r.index === 5)?.rules).toContain(3);
    expect(detectNelsonRules(dec, 0, 1).find((r) => r.index === 5)?.rules).toContain(3);
    expect(detectViolationsByRuleSet(inc, 0, 1, "nelson_8").find((d) => d.index === 5)?.glyph).toBe(
      "triangle_up"
    );
    expect(detectViolationsByRuleSet(dec, 0, 1, "nelson_8").find((d) => d.index === 5)?.glyph).toBe(
      "triangle_down"
    );
  });

  it("triggers Nelson Rule 4 (14 consecutive alternating up/down)", () => {
    const v = [0.2, -0.2, 0.3, -0.3, 0.2, -0.2, 0.3, -0.3, 0.2, -0.2, 0.3, -0.3, 0.2, -0.2];
    const res = detectNelsonRules(v, 0, 1);
    expect(res.find((r) => r.index === 13)?.rules).toContain(4);
    expect(detectViolationsByRuleSet(v, 0, 1, "nelson_8").find((d) => d.index === 13)?.glyph).toBe(
      "cross"
    );
  });

  it("triggers Nelson Rule 5 (2 of 3 beyond ±2σ same side)", () => {
    const v = [0, 2.2, 0.5, 2.4, 0];
    const res = detectNelsonRules(v, 0, 1);
    expect(res.find((r) => r.index === 3)?.rules).toContain(5);
    expect(detectViolationsByRuleSet(v, 0, 1, "nelson_8").find((d) => d.index === 3)?.glyph).toBe(
      "cross"
    );
  });

  it("triggers Nelson Rule 6 (4 of 5 beyond ±1σ same side)", () => {
    const v = [1.2, 1.3, 0.5, 1.1, 1.4];
    const res = detectNelsonRules(v, 0, 1);
    expect(res.find((r) => r.index === 4)?.rules).toContain(6);
  });

  it("triggers Nelson Rule 7 (15 consecutive within ±1σ)", () => {
    const v = [0.2, -0.3, 0.4, -0.1, 0.5, -0.4, 0.1, -0.2, 0.3, -0.5, 0.2, -0.1, 0.4, -0.3, 0.1];
    const res = detectNelsonRules(v, 0, 1);
    expect(res.find((r) => r.index === 14)?.rules).toContain(7);
  });

  it("triggers Nelson Rule 8 (8 consecutive outside ±1σ either side)", () => {
    const v = [1.5, -1.5, 1.2, -1.3, 1.6, -1.4, 1.3, -1.2];
    const res = detectNelsonRules(v, 0, 1);
    expect(res.find((r) => r.index === 7)?.rules).toContain(8);
  });

  it("triggers all 4 Western Electric rules", () => {
    expect(detectWesternElectricRules([0, 3.2], 0, 1).find((r) => r.index === 1)?.rules).toContain(1);
    expect(detectWesternElectricRules([2.1, 0, 2.2], 0, 1).find((r) => r.index === 2)?.rules).toContain(2);
    expect(detectWesternElectricRules([1.2, 1.3, 0, 1.1, 1.4], 0, 1).find((r) => r.index === 4)?.rules).toContain(3);
    const weRun = [0.1, 0.2, 0.1, 0.3, 0.2, 0.1, 0.4, 0.2];
    expect(detectWesternElectricRules(weRun, 0, 1).find((r) => r.index === 7)?.rules).toContain(4);
    expect(detectViolationsByRuleSet(weRun, 0, 1, "western_electric").find((d) => d.index === 7)?.glyph).toBe("square");
  });

  it("triggers all 4 NHS MDC rules and classifies icons", () => {
    expect(detectNhsMdcRules([0, -3.5], 0, 1).find((r) => r.index === 1)?.rules).toContain(1);
    const run7 = [0.2, 0.3, 0.1, 0.4, 0.2, 0.1, 0.3];
    expect(detectNhsMdcRules(run7, 0, 1).find((r) => r.index === 6)?.rules).toContain(2);
    expect(detectNhsMdcRules([1, 2, 3, 4, 5, 6], 0, 10).find((r) => r.index === 5)?.rules).toContain(3);
    expect(detectNhsMdcRules([-2.1, 0, -2.5], 0, 1).find((r) => r.index === 2)?.rules).toContain(4);

    const improvingLow = classifyNhsMdcIcons([10, 9, 5], 10, 14, 6, [{ index: 2, rules: [1] }], "decrease", 15);
    expect(improvingLow.variation).toBe("special_improving_low");
    expect(improvingLow.assurance).toBe("pass");

    const concernHigh = classifyNhsMdcIcons([10, 11, 16], 10, 14, 6, [{ index: 2, rules: [1] }], "decrease", 5);
    expect(concernHigh.variation).toBe("special_concern_high");
    expect(concernHigh.assurance).toBe("fail");

    const hitOrMiss = classifyNhsMdcIcons([10, 11, 10.5], 10, 14, 6, [], "increase", 10);
    expect(hitOrMiss.variation).toBe("common_cause");
    expect(hitOrMiss.assurance).toBe("hit_or_miss");
  });

  it("flags Anhøj shift run indices in detectViolationsByRuleSet", () => {
    const values = [
      1, 2, 1.5, 2.2, 1.8, 2.1, 1.9, 2.0, 2.3, 1.7,
      10, 11, 10.5, 11.2, 10.8, 11.1, 10.9, 11.0, 11.3, 10.7
    ];
    const det = detectViolationsByRuleSet(values, 6, 4, "anhoj");
    expect(det.length).toBeGreaterThanOrEqual(10);
    expect(det[0].glyph).toBe("square");
    expect(det[0].labels).toEqual(["Anhøj Shift (Long Run)"]);
  });
});

describe("Constants, Variable Charts, Attribute Charts & Multi-Phase Suite", () => {
  it("provides exact NIST constants for n=2..25 and continuous asymptotic fallback for n>25", () => {
    expect(D2_2).toBeCloseTo(1.1283791670955126, 12);
    expect(D4_2).toBeCloseTo(3.2665, 6);

    const c2 = getSubgroupConstants(2);
    expect(c2.A2).toBe(1.88);
    expect(c2.D3).toBe(0);
    expect(c2.D4).toBe(3.267);

    const c5 = getSubgroupConstants(5);
    expect(c5.A2).toBe(0.577);
    expect(c5.A3).toBe(1.427);
    expect(c5.B3).toBe(0);
    expect(c5.B4).toBe(2.089);
    expect(c5.c4).toBe(0.94);
    expect(c5.d2).toBe(2.326);

    const c25 = getSubgroupConstants(25);
    const c26 = getSubgroupConstants(26);
    expect(c26.c4).toBeGreaterThan(c25.c4);
    expect(c26.d2).toBeGreaterThan(c25.d2);
    expect(c26.A2).toBeLessThan(c25.A2);
    expect(c26.A3).toBeLessThan(c25.A3);
    expect(c26.B3).toBeGreaterThan(c25.B3);
    expect(c26.B4).toBeLessThan(c25.B4);
  });

  it("computes Xbar-R and Xbar-S charts with floored R/S lower limits", () => {
    const subgroups = [
      [10.1, 10.3, 9.9, 10.0, 10.2],
      [9.8, 10.1, 10.0, 9.9, 10.2],
      [10.2, 10.4, 10.1, 10.3, 10.0],
      [10.0, 9.7, 10.1, 9.9, 10.1],
      [10.3, 10.2, 10.5, 10.1, 10.4]
    ];
    const xr = computeXbarRChart(subgroups);
    expect(xr.chartType).toBe("Xbar_R");
    expect(xr.subgroupSize).toBe(5);
    expect(xr.rLcl).toBeGreaterThanOrEqual(0);
    expect(xr.ucl).toBeGreaterThan(xr.cl);
    expect(xr.lcl).toBeLessThan(xr.cl);

    const xs = computeXbarSChart(subgroups);
    expect(xs.chartType).toBe("Xbar_S");
    expect(xs.subgroupSize).toBe(5);
    expect(xs.sLcl).toBeGreaterThanOrEqual(0);
    expect(xs.ucl).toBeGreaterThan(xs.cl);
    expect(xs.lcl).toBeLessThan(xs.cl);
  });

  it("enforces non-negative LCL and upper caps on p, np, c, and u charts", () => {
    const p = computePChart([1, 0, 2, 19, 1], [20, 20, 20, 20, 20]);
    for (const pt of p.points) {
      expect(pt.lcl).toBeGreaterThanOrEqual(0);
      expect(pt.ucl).toBeLessThanOrEqual(1);
    }

    const pHigh = computePChart([98, 99, 97, 100], [100, 100, 100, 100]);
    for (const pt of pHigh.points) {
      expect(pt.ucl).toBeLessThanOrEqual(1);
      expect(pt.lcl).toBeGreaterThanOrEqual(0);
    }

    const np = computeNpChart([18, 19, 17, 20], [20, 20, 20, 20]);
    for (const pt of np.points) {
      expect(pt.lcl).toBeGreaterThanOrEqual(0);
      expect(pt.ucl).toBeLessThanOrEqual(pt.denominator);
    }

    const c = computeCChart([0, 1, 2, 0, 1, 3]);
    expect(c.lcl).toBeGreaterThanOrEqual(0);
    expect(c.ucl).toBeGreaterThan(c.cl);

    const u = computeUChart([0, 1, 2, 0, 1], [10, 8, 12, 5, 10]);
    for (const pt of u.points) {
      expect(pt.lcl).toBeGreaterThanOrEqual(0);
      expect(pt.ucl).toBeGreaterThan(pt.cl);
    }
  });

  it("handles multi-phase fixed-baseline re-basing, grouping, and empty inputs in computeSpcSuite", () => {
    const empty = computeSpcSuite([], {
      spcChartType: "xmr",
      ruleSet: "nelson_8",
      improvementDirection: "neutral"
    });
    expect(empty.points).toHaveLength(0);
    expect(empty.phases).toHaveLength(0);
    expect(empty.nhsMdcIcons.variation).toBe("common_cause");
    expect(empty.hasSecondaryPanel).toBe(true);
    expect(empty.secondaryTitle).toBe("Moving Range (MR)");

    // Multi-phase via phase label transition + explicit rebaseIndices
    const rows = [
      { rowIndex: 0, x: "W1", y: 10, phase: "Pre", selectionId: "id0" },
      { rowIndex: 1, x: "W2", y: 11, phase: "Pre", selectionId: "id1" },
      { rowIndex: 2, x: "W3", y: 9, phase: "Pre", selectionId: "id2" },
      { rowIndex: 3, x: "W4", y: 10, phase: "Pre", selectionId: "id3" },
      { rowIndex: 4, x: "W5", y: 20, phase: "Post", selectionId: "id4" },
      { rowIndex: 5, x: "W6", y: 21, phase: "Post", selectionId: "id5" },
      { rowIndex: 6, x: "W7", y: 19, phase: "Post", selectionId: "id6" },
      { rowIndex: 7, x: "W8", y: 20, phase: "Post", selectionId: "id7" },
      { rowIndex: 8, x: "W9", y: 30, phase: "Post", selectionId: "id8" },
      { rowIndex: 9, x: "W10", y: 31, phase: "Post", selectionId: "id9" },
      { rowIndex: 10, x: "W11", y: 29, phase: "Post", selectionId: "id10" }
    ];

    const suite = computeSpcSuite(rows, {
      spcChartType: "xmr",
      ruleSet: "nelson_8",
      improvementDirection: "increase",
      targetValue: 15,
      rebaseIndices: [8]
    });

    expect(suite.phases).toHaveLength(3);
    expect(suite.phases[0].cl).toBeCloseTo(10, 6);
    expect(suite.phases[1].cl).toBeCloseTo(20, 6);
    expect(suite.phases[2].cl).toBeCloseTo(30, 6);

    // Fixed baseline inside phase 0: all 4 points share identical CL/UCL/LCL
    const p0Cl = suite.points[0].cl;
    for (let i = 0; i < 4; i++) {
      expect(suite.points[i].cl).toBe(p0Cl);
      expect(suite.points[i].ucl).toBe(suite.points[0].ucl);
      expect(suite.points[i].lcl).toBe(suite.points[0].lcl);
    }

    // Xbar-R grouping preserves selectionIds and handles singleton fallback with zero NaN
    const singletonRows = [
      { rowIndex: 0, x: "D1", y: 10, selectionId: "s0" },
      { rowIndex: 1, x: "D2", y: 12, selectionId: "s1" },
      { rowIndex: 2, x: "D3", y: 11, selectionId: "s2" },
      { rowIndex: 3, x: "D4", y: 13, selectionId: "s3" }
    ];
    const xbarSuite = computeSpcSuite(singletonRows, {
      spcChartType: "xbar_r",
      ruleSet: "western_electric",
      improvementDirection: "neutral"
    });
    expect(xbarSuite.hasSecondaryPanel).toBe(true);
    expect(xbarSuite.secondaryTitle).toBe("Range (R)");
    expect(xbarSuite.points).toHaveLength(2);
    expect(xbarSuite.points[0].selectionIds).toEqual(["s0", "s1"]);
    expect(Number.isFinite(xbarSuite.points[0].ucl)).toBe(true);

    // CUSUM suite secondary panel
    const cusumSuite = computeSpcSuite(rows.slice(0, 8), {
      spcChartType: "cusum",
      ruleSet: "nelson_8",
      improvementDirection: "increase",
      cusumK: 0.5,
      cusumH: 4.0
    });
    expect(cusumSuite.hasSecondaryPanel).toBe(true);
    expect(cusumSuite.secondaryTitle).toBe("Tabular CUSUM (C+ / C-)");
    expect(typeof cusumSuite.points[0].cusumPlus).toBe("number");
    expect(typeof cusumSuite.points[0].cusumMinus).toBe("number");
  });
});
