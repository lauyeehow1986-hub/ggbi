import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { spawn, type ChildProcessWithoutNullStreams } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  computeAalenJohansenCif,
  computeRmstComparison,
  computeCalibrationAndDca,
  fitDoseResponse4PL,
  fitDoseResponse5PL,
  detectCdiscAdamColumns,
  invertCnsrToEvent,
  pivotCdiscArdRows,
  type CompetingRiskRecord,
  type SurvivalArmRecord,
  type AalenJohansenCifResult,
  type RmstComparisonResult,
  type CalibrationDcaResult,
  type DoseResponseFitResult
} from "@ggbi/clinical";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const MCP_SERVER_ENTRY = path.resolve(__dirname, "../../../mcp-server/dist/index.js");

class McpV4StdioClient {
  private proc: ChildProcessWithoutNullStreams;
  private buffer = "";
  private nextId = 1;
  private pending = new Map<
    number,
    { resolve: (value: unknown) => void; reject: (err: Error) => void }
  >();

  constructor(entryPath: string) {
    this.proc = spawn(process.execPath, [entryPath], {
      stdio: ["pipe", "pipe", "pipe"]
    });
    this.proc.stdout.setEncoding("utf8");
    this.proc.stdout.on("data", (chunk: string) => {
      this.buffer += chunk;
      let nlIdx = this.buffer.indexOf("\n");
      while (nlIdx !== -1) {
        const line = this.buffer.slice(0, nlIdx).trim();
        this.buffer = this.buffer.slice(nlIdx + 1);
        nlIdx = this.buffer.indexOf("\n");
        if (!line) continue;
        try {
          const msg = JSON.parse(line) as {
            id?: number;
            result?: unknown;
            error?: { message?: string };
          };
          if (typeof msg.id === "number" && this.pending.has(msg.id)) {
            const entry = this.pending.get(msg.id)!;
            this.pending.delete(msg.id);
            if (msg.error) {
              entry.reject(new Error(msg.error.message ?? "MCP error"));
            } else {
              entry.resolve(msg.result);
            }
          }
        } catch {
          // Ignore non-JSON diagnostic lines
        }
      }
    });
    this.proc.on("error", (err) => {
      for (const entry of this.pending.values()) entry.reject(err);
      this.pending.clear();
    });
  }

  private send(payload: Record<string, unknown>): void {
    this.proc.stdin.write(`${JSON.stringify(payload)}\n`);
  }

  private request(method: string, params?: Record<string, unknown>): Promise<unknown> {
    const id = this.nextId++;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        if (this.pending.has(id)) {
          this.pending.delete(id);
          reject(new Error(`MCP request timed out: ${method}`));
        }
      }, 15000);
      this.pending.set(id, {
        resolve: (val) => {
          clearTimeout(timer);
          resolve(val);
        },
        reject: (err) => {
          clearTimeout(timer);
          reject(err);
        }
      });
      this.send({ jsonrpc: "2.0", id, method, params: params ?? {} });
    });
  }

  async init(): Promise<void> {
    await this.request("initialize", {
      protocolVersion: "2024-11-05",
      capabilities: {},
      clientInfo: { name: "ggbi-clinical-v4-test", version: "0.1.0" }
    });
    this.send({ jsonrpc: "2.0", method: "notifications/initialized" });
  }

  async callClinicalV4Oracle<T>(method: string, payload: Record<string, unknown>): Promise<T> {
    const result = (await this.request("tools/call", {
      name: "validate_clinical_v4_oracle",
      arguments: {
        method,
        payloadJson: JSON.stringify(payload)
      }
    })) as { content?: Array<{ type: string; text?: string }>; isError?: boolean };
    if (result.isError) {
      throw new Error(`MCP tool error for ${method}: ${JSON.stringify(result)}`);
    }
    const text = result.content?.[0]?.text;
    if (!text) {
      throw new Error(`Empty MCP response for ${method}`);
    }
    return JSON.parse(text) as T;
  }

  async close(): Promise<void> {
    this.proc.stdin.end();
    await new Promise<void>((resolve) => {
      const timer = setTimeout(() => {
        this.proc.kill();
        resolve();
      }, 1000);
      this.proc.once("exit", () => {
        clearTimeout(timer);
        resolve();
      });
    });
  }
}

let maxOracleDelta = 0;

function expectCloseOracle(actual: number, expected: number, label: string, tol = 1e-6): void {
  const delta = Math.abs(actual - expected);
  if (delta > maxOracleDelta) maxOracleDelta = delta;
  expect(delta, `${label}: actual=${actual}, expected=${expected}, delta=${delta}`).toBeLessThan(
    tol
  );
}

describe("@ggbi/clinical v4 MCP oracle parity", () => {
  let client: McpV4StdioClient;

  beforeAll(async () => {
    client = new McpV4StdioClient(MCP_SERVER_ENTRY);
    await client.init();
  });

  afterAll(async () => {
    await client.close();
    console.log(
      `[clinicalV4.oracle] max numerical delta vs validate_clinical_v4_oracle = ${maxOracleDelta.toExponential(3)}`
    );
  });

  it("matches oracle for Aalen-Johansen Competing Risks CIF and preserves CIF sum <= 1", async () => {
    const records: CompetingRiskRecord[] = [
      { time: 1.5, status: 1 },
      { time: 2.0, status: 2 },
      { time: 3.0, status: 0 },
      { time: 4.0, status: 1 },
      { time: 4.0, status: 2 },
      { time: 5.5, status: 1 },
      { time: 6.0, status: 2 },
      { time: 7.0, status: 0 },
      { time: 8.0, status: 1 },
      { time: 9.0, status: 2 },
      { time: 10.0, status: 1 },
      { time: 11.0, status: 0 },
      { time: 12.0, status: 1 },
      { time: 14.0, status: 0 },
      { time: 16.0, status: 2 }
    ];

    const local = computeAalenJohansenCif(records, 1);
    const oracle = await client.callClinicalV4Oracle<AalenJohansenCifResult>(
      "aalen_johansen_cif",
      { records, causeOfInterest: 1 }
    );

    expect(local.nTotal).toBe(oracle.nTotal);
    expect(local.totalEventsInterest).toBe(oracle.totalEventsInterest);
    expect(local.totalCompeting).toBe(oracle.totalCompeting);
    expect(local.competingProportion).toBeGreaterThan(0.1);
    expect(local.recommendCompetingRisksOverKm).toBe(true);
    expect(local.recommendCompetingRisksOverKm).toBe(oracle.recommendCompetingRisksOverKm);
    expectCloseOracle(local.competingProportion, oracle.competingProportion, "cif.prop");
    expect(local.curve).toHaveLength(oracle.curve.length);

    for (let i = 0; i < local.curve.length; i++) {
      const lp = local.curve[i];
      const op = oracle.curve[i];
      expect(lp.time).toBe(op.time);
      expect(lp.nRisk).toBe(op.nRisk);
      expect(lp.dCause).toBe(op.dCause);
      expect(lp.dCompeting).toBe(op.dCompeting);
      expectCloseOracle(lp.overallSurvival, op.overallSurvival, `cif[${i}].os`);
      expectCloseOracle(lp.cifCause, op.cifCause, `cif[${i}].cifCause`);
      expectCloseOracle(lp.cifCompeting, op.cifCompeting, `cif[${i}].cifCompeting`);
      expect(lp.cifCause + lp.cifCompeting).toBeLessThanOrEqual(1 + 1e-6);
      expect(lp.overallSurvival + lp.cifCause + lp.cifCompeting).toBeCloseTo(1, 5);
    }

    // Low competing risk (< 10% and fewer than interest events)
    const lowCompeting: CompetingRiskRecord[] = Array.from({ length: 20 }, (_, i) => ({
      time: i + 1,
      status: i === 5 ? 2 : i < 12 ? 1 : 0
    }));
    const lowRes = computeAalenJohansenCif(lowCompeting, 1);
    expect(lowRes.competingProportion).toBeCloseTo(0.05, 4);
    expect(lowRes.recommendCompetingRisksOverKm).toBe(false);
  });

  it("matches oracle for RMST single-arm and two-arm contrast with exact tau", async () => {
    const arm0: SurvivalArmRecord[] = [
      { time: 2, event: 1 },
      { time: 4, event: 1 },
      { time: 5, event: 0 },
      { time: 7, event: 1 },
      { time: 9, event: 1 },
      { time: 11, event: 0 },
      { time: 14, event: 1 },
      { time: 18, event: 0 },
      { time: 20, event: 1 },
      { time: 24, event: 0 }
    ];
    const arm1: SurvivalArmRecord[] = [
      { time: 5, event: 1 },
      { time: 8, event: 0 },
      { time: 10, event: 1 },
      { time: 13, event: 0 },
      { time: 15, event: 1 },
      { time: 17, event: 0 },
      { time: 19, event: 0 },
      { time: 21, event: 1 },
      { time: 22, event: 0 },
      { time: 22, event: 0 }
    ];

    // Two-arm default tau = min(24, 22) = 22
    const local2 = computeRmstComparison(arm0, arm1);
    const oracle2 = await client.callClinicalV4Oracle<RmstComparisonResult>("rmst", {
      arm0,
      arm1
    });

    expect(local2.tau).toBe(22);
    expect(local2.tau).toBe(oracle2.tau);
    expectCloseOracle(local2.arm0.rmst, oracle2.arm0.rmst, "rmst2.arm0.rmst");
    expectCloseOracle(local2.arm0.rmtl, oracle2.arm0.rmtl, "rmst2.arm0.rmtl");
    expectCloseOracle(local2.arm0.se, oracle2.arm0.se, "rmst2.arm0.se");
    expectCloseOracle(local2.arm0.variance, oracle2.arm0.variance, "rmst2.arm0.var");
    expectCloseOracle(local2.arm0.ciLower95, oracle2.arm0.ciLower95, "rmst2.arm0.ciL");
    expectCloseOracle(local2.arm0.ciUpper95, oracle2.arm0.ciUpper95, "rmst2.arm0.ciU");
    expectCloseOracle(local2.arm1!.rmst, oracle2.arm1!.rmst, "rmst2.arm1.rmst");
    expectCloseOracle(local2.arm1!.se, oracle2.arm1!.se, "rmst2.arm1.se");
    expectCloseOracle(
      local2.contrast!.rmstDiffArm1MinusArm0,
      oracle2.contrast!.rmstDiffArm1MinusArm0,
      "rmst2.diff"
    );
    expectCloseOracle(local2.contrast!.seDiff, oracle2.contrast!.seDiff, "rmst2.seDiff");
    expectCloseOracle(local2.contrast!.ciLower95, oracle2.contrast!.ciLower95, "rmst2.ciL");
    expectCloseOracle(local2.contrast!.ciUpper95, oracle2.contrast!.ciUpper95, "rmst2.ciU");
    expectCloseOracle(local2.contrast!.zStatistic, oracle2.contrast!.zStatistic, "rmst2.z");
    expectCloseOracle(
      local2.contrast!.twoSidedPValue,
      oracle2.contrast!.twoSidedPValue,
      "rmst2.p"
    );
    expect(local2.arm0.rmst + local2.arm0.rmtl).toBeCloseTo(22, 5);

    // Explicit tau & single-arm
    const local1 = computeRmstComparison(arm0, undefined, 15);
    const oracle1 = await client.callClinicalV4Oracle<RmstComparisonResult>("rmst", {
      arm0,
      tau: 15
    });
    expect(local1.tau).toBe(15);
    expect(local1.arm1).toBeUndefined();
    expect(local1.contrast).toBeUndefined();
    expectCloseOracle(local1.arm0.rmst, oracle1.arm0.rmst, "rmst1.rmst");
    expectCloseOracle(local1.arm0.se, oracle1.arm0.se, "rmst1.se");

    expect(() => computeRmstComparison([])).toThrow();
  });

  it("matches oracle for TRIPOD+AI Calibration & Vickers DCA", async () => {
    const outcomes: Array<0 | 1> = [
      0, 0, 0, 1, 0, 0, 0, 0, 1, 0,
      0, 1, 0, 0, 1, 0, 1, 1, 0, 1,
      0, 1, 1, 1, 0, 1, 1, 1, 1, 1
    ];
    const probs = [
      0.04, 0.07, 0.11, 0.14, 0.16, 0.18, 0.21, 0.24, 0.28, 0.31,
      0.33, 0.37, 0.41, 0.44, 0.48, 0.51, 0.55, 0.58, 0.62, 0.65,
      0.68, 0.72, 0.75, 0.79, 0.81, 0.84, 0.88, 0.91, 0.94, 0.97
    ];
    const thresholds = [0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7];

    const local = computeCalibrationAndDca(outcomes, probs, 6, thresholds);
    const oracle = await client.callClinicalV4Oracle<CalibrationDcaResult>(
      "calibration_dca",
      { outcomes, probs, bins: 6, thresholds }
    );

    expect(local.n).toBe(oracle.n);
    expectCloseOracle(local.prevalence, oracle.prevalence, "cal.prevalence");
    expectCloseOracle(local.brierScore, oracle.brierScore, "cal.brier");
    expectCloseOracle(local.calibrationInTheLarge, oracle.calibrationInTheLarge, "cal.citl");
    expectCloseOracle(local.calibrationIntercept, oracle.calibrationIntercept, "cal.intercept");
    expectCloseOracle(local.calibrationSlope, oracle.calibrationSlope, "cal.slope");
    expectCloseOracle(local.ici, oracle.ici, "cal.ici");
    expectCloseOracle(local.eMax, oracle.eMax, "cal.eMax");

    expect(local.calibrationBins).toHaveLength(oracle.calibrationBins.length);
    for (let i = 0; i < local.calibrationBins.length; i++) {
      expectCloseOracle(
        local.calibrationBins[i].meanPred,
        oracle.calibrationBins[i].meanPred,
        `cal.bin[${i}].meanPred`
      );
      expectCloseOracle(
        local.calibrationBins[i].obsRate,
        oracle.calibrationBins[i].obsRate,
        `cal.bin[${i}].obsRate`
      );
    }

    expect(local.dcaCurve).toHaveLength(oracle.dcaCurve.length);
    for (let i = 0; i < local.dcaCurve.length; i++) {
      expect(local.dcaCurve[i].netBenefitTreatNone).toBe(0);
      expectCloseOracle(
        local.dcaCurve[i].netBenefitModel,
        oracle.dcaCurve[i].netBenefitModel,
        `dca[${i}].model`
      );
      expectCloseOracle(
        local.dcaCurve[i].netBenefitTreatAll,
        oracle.dcaCurve[i].netBenefitTreatAll,
        `dca[${i}].all`
      );
      expectCloseOracle(
        local.dcaCurve[i].netInterventionsAvoidedPer100,
        oracle.dcaCurve[i].netInterventionsAvoidedPer100,
        `dca[${i}].avoided`
      );
    }
    // Model should beat both treat-all and treat-none around pt=0.5
    const mid = local.dcaCurve.find((d) => d.thresholdPt === 0.5)!;
    expect(mid.netBenefitModel).toBeGreaterThan(mid.netBenefitTreatAll);
    expect(mid.netBenefitModel).toBeGreaterThan(mid.netBenefitTreatNone);
  });

  it("matches oracle for 4PL Hill Dose-Response and recovers synthetic parameters", async () => {
    const trueBottom = 5;
    const trueTop = 98;
    const trueEc50 = 1.25; // uM
    const trueHill = 1.4;
    const concentrations = [0.001, 0.01, 0.03, 0.1, 0.3, 1.0, 3.0, 10.0, 30.0, 100.0];
    const responses = concentrations.map(
      (c) => trueBottom + (trueTop - trueBottom) / (1 + Math.pow(c / trueEc50, trueHill))
    );

    const local = fitDoseResponse4PL(concentrations, responses, 1e-6);
    const oracle = await client.callClinicalV4Oracle<DoseResponseFitResult>(
      "dose_response_4pl",
      { concentrations, responses, molarUnitScale: 1e-6 }
    );

    expect(local.model).toBe("4PL_Hill_LevenbergMarquardt");
    expect(local.rSquared).toBeGreaterThan(0.9999);
    expect(Math.abs(local.bottom - trueBottom)).toBeLessThan(1e-4);
    expect(Math.abs(local.top - trueTop)).toBeLessThan(1e-4);
    expect(Math.abs(local.ec50 - trueEc50)).toBeLessThan(1e-4);
    expect(Math.abs(local.hillSlope - trueHill)).toBeLessThan(1e-4);
    expect(Math.abs(local.pIC50 - -Math.log10(trueEc50 * 1e-6))).toBeLessThan(1e-3);

    expectCloseOracle(local.bottom, oracle.bottom, "4pl.oracle.bottom");
    expectCloseOracle(local.top, oracle.top, "4pl.oracle.top");
    expectCloseOracle(local.log10EC50, oracle.log10EC50, "4pl.oracle.log10EC50");
    expectCloseOracle(local.ec50, oracle.ec50, "4pl.oracle.ec50");
    expectCloseOracle(local.pIC50, oracle.pIC50, "4pl.oracle.pIC50");
    expectCloseOracle(local.hillSlope, oracle.hillSlope, "4pl.oracle.hillSlope");
    expectCloseOracle(local.ic10, oracle.ic10, "4pl.oracle.ic10");
    expectCloseOracle(local.ic90, oracle.ic90, "4pl.oracle.ic90");
    expectCloseOracle(local.rSquared, oracle.rSquared, "4pl.oracle.rSquared");
    expectCloseOracle(local.sse, oracle.sse, "4pl.oracle.sse");

    expect(() => fitDoseResponse4PL([1, 2, 3], [90, 50, 10])).toThrow();
  });
});

describe("@ggbi/clinical 5PL dose-response & CDISC ADaM auto-binder", () => {
  it("fits asymmetric 5PL Hill curve and improves SSE over 4PL", () => {
    const trueBottom = 2;
    const trueTop = 100;
    const trueC = 0.8;
    const trueHill = 1.1;
    const trueS = 2.4;
    const concentrations = [0.001, 0.005, 0.02, 0.05, 0.1, 0.3, 0.8, 2.0, 5.0, 15.0, 50.0, 200.0];
    const responses = concentrations.map(
      (x) =>
        trueBottom +
        (trueTop - trueBottom) / Math.pow(1 + Math.pow(x / trueC, trueHill), trueS)
    );

    const fit4 = fitDoseResponse4PL(concentrations, responses, 1e-6);
    const fit5 = fitDoseResponse5PL(concentrations, responses, 1e-6);

    const trueEc50 = trueC * Math.pow(Math.pow(2, 1 / trueS) - 1, 1 / trueHill);
    expect(fit5.model).toBe("5PL_Hill_LevenbergMarquardt");
    expect(fit5.fellBackTo4PL).toBe(false);
    expect(fit5.rSquared).toBeGreaterThan(0.9999);
    expect(fit5.sse).toBeLessThanOrEqual(fit4.sse);
    expect(fit5.asymmetry).toBeCloseTo(trueS, 2);
    expect(fit5.ec50).toBeCloseTo(trueEc50, 2);
    expect(fit5.ic10).toBeLessThan(fit5.ec50);
    expect(fit5.ec50).toBeLessThan(fit5.ic90);
  });

  it("falls back cleanly from 5PL to 4PL when fewer than 5 points are supplied", () => {
    const concs = [0.1, 1, 10, 100];
    const resps = [92, 55, 18, 4];
    const fit4 = fitDoseResponse4PL(concs, resps);
    const fit5 = fitDoseResponse5PL(concs, resps);

    expect(fit5.fellBackTo4PL).toBe(true);
    expect(fit5.asymmetry).toBe(1);
    expect(fit5.model).toBe("4PL_Hill_LevenbergMarquardt");
    expect(fit5.ec50).toBe(fit4.ec50);
  });

  it("detects CDISC ADaM domains and inverts CNSR indicator accurately", () => {
    const adtte = detectCdiscAdamColumns([
      "ADTTE.USUBJID",
      "ADTTE.PARAMCD",
      "ADTTE.AVAL",
      "ADTTE.CNSR",
      "ADTTE.TRT01A"
    ]);
    expect(adtte.detectedDomain).toBe("ADTTE");
    expect(adtte.suggestedPreset).toBe("kaplan_meier");
    expect(adtte.matchedColumns).toEqual({
      x: "ADTTE.AVAL",
      y2: "ADTTE.CNSR",
      color: "ADTTE.TRT01A",
      facetRow: "ADTTE.PARAMCD"
    });
    expect(adtte.cnsrInvertedConventionNote).toBeDefined();

    const adtr = detectCdiscAdamColumns(["USUBJID", "PCHG", "AVALC", "TRTDURD"]);
    expect(adtr.detectedDomain).toBe("ADTR_ADRS");
    expect(adtr.suggestedPreset).toBe("oncology_waterfall_swimmer");
    expect(adtr.matchedColumns).toEqual({
      x: "USUBJID",
      y: "PCHG",
      color: "AVALC",
      y2: "TRTDURD"
    });

    const adsl = detectCdiscAdamColumns(["USUBJID", "TRT01P", "AGE"]);
    expect(adsl.detectedDomain).toBe("ADSL");
    expect(adsl.suggestedPreset).toBe("significance_brackets");
    expect(adsl.matchedColumns).toEqual({ label: "USUBJID", color: "TRT01P" });

    const unknown = detectCdiscAdamColumns(["FOO", "BAR"]);
    expect(unknown.detectedDomain).toBe("UNKNOWN");
    expect(unknown.suggestedPreset).toBe("scatter_repel");
    expect(unknown.matchedColumns).toEqual({});

    expect(invertCnsrToEvent(0)).toBe(1);
    expect(invertCnsrToEvent(1)).toBe(0);
    expect(invertCnsrToEvent(2)).toBe(0);
  });

  it("detects CDISC ARD (cards/cardx) columns and pivots long-format stats", () => {
    const ardForest = detectCdiscAdamColumns([
      "ARD.CONTEXT",
      "ARD.VARIABLE",
      "ARD.GROUP1",
      "ARD.GROUP1_LEVEL",
      "ARD.STAT_NAME",
      "ARD.STAT",
      "ARD.CONF.LOW"
    ]);
    expect(ardForest.detectedDomain).toBe("ARD");
    expect(ardForest.suggestedPreset).toBe("forest_plot");
    expect(ardForest.matchedColumns).toEqual({
      x: "ARD.VARIABLE",
      y: "ARD.STAT",
      label: "ARD.STAT_NAME",
      color: "ARD.GROUP1_LEVEL",
      facetRow: "ARD.CONTEXT"
    });

    const ardBasic = detectCdiscAdamColumns(["STAT_NAME", "STAT", "VARIABLE"]);
    expect(ardBasic.detectedDomain).toBe("ARD");
    expect(ardBasic.suggestedPreset).toBe("scatter_repel");
    expect(ardBasic.matchedColumns).toEqual({
      x: "VARIABLE",
      y: "STAT",
      label: "STAT_NAME"
    });

    const pivoted = pivotCdiscArdRows([
      { context: "regression", variable: "TRT01A", group1: "ARM", group1Level: "Active", statName: "estimate", stat: -0.42 },
      { context: "regression", variable: "TRT01A", group1: "ARM", group1Level: "Active", statName: "conf.low", stat: "-0.71" },
      { context: "regression", variable: "TRT01A", group1: "ARM", group1Level: "Active", statName: "conf.high", stat: -0.13 },
      { context: "regression", variable: "TRT01A", group1: "ARM", group1Level: "Active", statName: "p.value", stat: 0.0045 },
      { context: "regression", variable: "TRT01A", group1: "ARM", group1Level: "Active", statName: "label", stat: "Active vs Placebo" },
      { context: "regression", variable: "AGE", group1: "ARM", group1Level: "Active", statName: "mean", stat: 61.3 },
      { context: "regression", variable: "AGE", group1: "ARM", group1Level: "Active", statName: "empty", stat: null }
    ]);

    expect(pivoted).toHaveLength(2);
    expect(pivoted[0].estimate).toBe(-0.42);
    expect(pivoted[0].ciLower).toBe(-0.71);
    expect(pivoted[0].ciUpper).toBe(-0.13);
    expect(pivoted[0].pValue).toBe(0.0045);
    expect(pivoted[0].stats["label"]).toBe("Active vs Placebo");
    expect(pivoted[1].estimate).toBe(61.3);
    expect(pivoted[1].stats["empty"]).toBeUndefined();
  });
});
