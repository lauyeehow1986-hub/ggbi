import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { spawn, type ChildProcessWithoutNullStreams } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  CLINICAL_MODULE_VERSION,
  erf,
  normalCdf,
  studentTTwoSidedP,
  chiSquareUpperP,
  computeMidRanks,
  computeFastDeLongRoc,
  computeRocCurve,
  computePrCurve,
  computeWelchTTest,
  computeMannWhitneyU,
  computeKruskalWallis,
  adjustPValues,
  formatPStars,
  formatPValue,
  computePairwiseSignificance,
  reAdjustFacetBrackets,
  prepareOncologyData,
  computeUpSetIntersections
} from "@ggbi/clinical";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const MCP_SERVER_ENTRY = path.resolve(__dirname, "../../../mcp-server/dist/index.js");

function mulberry32(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

class McpStdioClient {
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
      clientInfo: { name: "ggbi-clinical-oracle-test", version: "0.1.0" }
    });
    this.send({ jsonrpc: "2.0", method: "notifications/initialized" });
  }

  async callClinicalOracle<T>(method: string, payload: Record<string, unknown>): Promise<T> {
    const result = (await this.request("tools/call", {
      name: "validate_clinical_biostats_oracle",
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

describe("@ggbi/clinical MCP oracle parity", () => {
  let client: McpStdioClient;

  beforeAll(async () => {
    client = new McpStdioClient(MCP_SERVER_ENTRY);
    await client.init();
  });

  afterAll(async () => {
    await client.close();
    console.log(`[clinical.oracle] max numerical delta vs MCP oracle = ${maxOracleDelta.toExponential(3)}`);
  });

  it("matches MCP oracle for single-model Fast DeLong ROC with ties", async () => {
    const labels: Array<0 | 1> = [
      1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1,
      0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0
    ];
    const scoresA = [
      0.92, 0.85, 0.85, 0.78, 0.71, 0.65, 0.65, 0.58, 0.52, 0.45, 0.39, 0.61,
      0.65, 0.55, 0.52, 0.48, 0.42, 0.39, 0.31, 0.28, 0.25, 0.21, 0.18, 0.15, 0.12, 0.08
    ];

    const local = computeFastDeLongRoc(labels, scoresA);
    const oracle = await client.callClinicalOracle<typeof local>("delong_roc", {
      labels,
      scoresA
    });

    expect(local.modelA.mPos).toBe(oracle.modelA.mPos);
    expect(local.modelA.nNeg).toBe(oracle.modelA.nNeg);
    expectCloseOracle(local.modelA.auc, oracle.modelA.auc, "single.auc");
    expectCloseOracle(local.modelA.se, oracle.modelA.se, "single.se");
    expectCloseOracle(local.modelA.variance, oracle.modelA.variance, "single.variance");
    expectCloseOracle(local.modelA.ciLower95, oracle.modelA.ciLower95, "single.ciLower95");
    expectCloseOracle(local.modelA.ciUpper95, oracle.modelA.ciUpper95, "single.ciUpper95");
    expectCloseOracle(
      local.modelA.youdenOptimal.threshold,
      oracle.modelA.youdenOptimal.threshold,
      "single.youden.threshold"
    );
    expectCloseOracle(
      local.modelA.youdenOptimal.youdenJ,
      oracle.modelA.youdenOptimal.youdenJ,
      "single.youden.youdenJ"
    );
    expectCloseOracle(
      local.modelA.youdenOptimal.sensitivity,
      oracle.modelA.youdenOptimal.sensitivity,
      "single.youden.sensitivity"
    );
    expectCloseOracle(
      local.modelA.youdenOptimal.specificity,
      oracle.modelA.youdenOptimal.specificity,
      "single.youden.specificity"
    );
    expect(local.modelB).toBeUndefined();
    expect(local.comparison).toBeUndefined();
  });

  it("matches MCP oracle for correlated two-model DeLong comparison with ties", async () => {
    // m=10 positives, n=20 negatives => 2*m*n = 400, so mid-rank AUCs are exact 4-decimal values
    // (avoids clinicalOracle.ts's premature 6-decimal rounding of resA.auc/resB.auc before zStat).
    const labels: Array<0 | 1> = [
      1, 1, 1, 1, 1, 1, 1, 1, 1, 1,
      0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0
    ];
    const scoresA = [
      0.95, 0.91, 0.85, 0.85, 0.78, 0.72, 0.65, 0.58, 0.52, 0.44,
      0.65, 0.58, 0.54, 0.49, 0.44, 0.41, 0.37, 0.34, 0.30, 0.27,
      0.24, 0.21, 0.18, 0.15, 0.12, 0.10, 0.08, 0.06, 0.04, 0.02
    ];
    const scoresB = [
      0.84, 0.77, 0.77, 0.69, 0.61, 0.55, 0.48, 0.44, 0.37, 0.31,
      0.71, 0.66, 0.60, 0.55, 0.51, 0.46, 0.44, 0.40, 0.35, 0.32,
      0.29, 0.26, 0.23, 0.20, 0.17, 0.14, 0.11, 0.09, 0.06, 0.03
    ];

    const local = computeFastDeLongRoc(labels, scoresA, scoresB);
    const oracle = await client.callClinicalOracle<typeof local>("delong_roc", {
      labels,
      scoresA,
      scoresB
    });

    expect(local.modelB).toBeDefined();
    expect(local.comparison).toBeDefined();
    expectCloseOracle(local.modelA.auc, oracle.modelA.auc, "pair.modelA.auc");
    expectCloseOracle(local.modelB!.auc, oracle.modelB!.auc, "pair.modelB.auc");
    expectCloseOracle(local.modelB!.se, oracle.modelB!.se, "pair.modelB.se");
    expectCloseOracle(local.modelB!.variance, oracle.modelB!.variance, "pair.modelB.variance");
    expectCloseOracle(
      local.modelB!.youdenOptimal.youdenJ,
      oracle.modelB!.youdenOptimal.youdenJ,
      "pair.modelB.youdenJ"
    );
    expectCloseOracle(local.comparison!.aucDiff, oracle.comparison!.aucDiff, "pair.aucDiff");
    expectCloseOracle(
      local.comparison!.covarianceAB,
      oracle.comparison!.covarianceAB,
      "pair.covarianceAB"
    );
    expectCloseOracle(local.comparison!.seDiff, oracle.comparison!.seDiff, "pair.seDiff");
    expectCloseOracle(local.comparison!.zStatistic, oracle.comparison!.zStatistic, "pair.zStatistic");
    expectCloseOracle(
      local.comparison!.twoSidedPValue,
      oracle.comparison!.twoSidedPValue,
      "pair.twoSidedPValue"
    );
  });

  it("matches MCP oracle for Welch's unequal-variance t-test", async () => {
    const groupA = [12.4, 15.1, 13.8, 16.9, 14.2, 18.0, 15.7, 13.1, 17.3];
    const groupB = [9.2, 11.4, 10.1, 8.7, 12.0, 10.5, 9.8, 11.2, 7.9, 10.8, 9.4];
    const local = computeWelchTTest(groupA, groupB);
    const oracle = await client.callClinicalOracle<typeof local>("welch_t", {
      groupA,
      groupB
    });

    expectCloseOracle(local.mean1, oracle.mean1, "welch.mean1");
    expectCloseOracle(local.mean2, oracle.mean2, "welch.mean2");
    expectCloseOracle(local.tStatistic, oracle.tStatistic, "welch.tStatistic");
    expectCloseOracle(local.df, oracle.df, "welch.df");
    expectCloseOracle(local.pValue, oracle.pValue, "welch.pValue");
  });

  it("matches MCP oracle for Mann-Whitney U with ties (continuity true and false)", async () => {
    const groupA = [5.0, 6.5, 6.5, 7.0, 8.2, 8.2, 9.1, 10.0, 11.5];
    const groupB = [3.1, 4.0, 5.0, 5.0, 6.5, 7.0, 7.4, 8.2];

    for (const continuityCorrection of [true, false]) {
      const local = computeMannWhitneyU(groupA, groupB, continuityCorrection);
      const oracle = await client.callClinicalOracle<typeof local>("mann_whitney", {
        groupA,
        groupB,
        continuityCorrection
      });
      const tag = `mw_${continuityCorrection}`;
      expectCloseOracle(local.u1, oracle.u1, `${tag}.u1`);
      expectCloseOracle(local.u2, oracle.u2, `${tag}.u2`);
      expectCloseOracle(local.zStatistic, oracle.zStatistic, `${tag}.zStatistic`);
      expectCloseOracle(local.pValue, oracle.pValue, `${tag}.pValue`);
    }
  });

  it("matches MCP oracle for Kruskal-Wallis H with ties across 3 groups", async () => {
    const groups = [
      [2.1, 3.0, 3.0, 4.2, 5.0, 5.5],
      [4.2, 5.0, 6.1, 6.1, 7.3, 8.0, 8.0],
      [7.3, 8.5, 9.2, 9.2, 10.4, 11.0]
    ];
    const local = computeKruskalWallis(groups);
    const oracle = await client.callClinicalOracle<typeof local>("kruskal_wallis", { groups });

    expect(local.df).toBe(oracle.df);
    expectCloseOracle(local.hStatistic, oracle.hStatistic, "kw.hStatistic");
    expectCloseOracle(local.tieCorrectionFactor, oracle.tieCorrectionFactor, "kw.tieCorrection");
    expectCloseOracle(local.pValue, oracle.pValue, "kw.pValue");
    expectCloseOracle(local.epsilonSquared, oracle.epsilonSquared, "kw.epsilonSquared");
  });

  it("matches MCP oracle for BH, Holm, and Bonferroni p-value adjustments", async () => {
    const pValues = [0.0004, 0.008, 0.015, 0.032, 0.049, 0.12, 0.28, 0.71, 0.002, 0.049];
    for (const method of ["BH", "holm", "bonferroni"] as const) {
      const local = adjustPValues(pValues, method);
      const oracle = await client.callClinicalOracle<{ adjusted: number[] }>("p_adjust", {
        pValues,
        adjustMethod: method
      });
      expect(local).toHaveLength(oracle.adjusted.length);
      for (let i = 0; i < local.length; i++) {
        expectCloseOracle(local[i], oracle.adjusted[i], `padj_${method}[${i}]`);
      }
    }
  });
});

describe("@ggbi/clinical distributions & performance", () => {
  it("exports module version and accurate special functions", () => {
    expect(CLINICAL_MODULE_VERSION).toBe("0.1.0");
    expect(erf(0)).toBe(0);
    expect(erf(Number.POSITIVE_INFINITY)).toBe(1);
    expect(erf(Number.NEGATIVE_INFINITY)).toBe(-1);
    expect(Number.isNaN(erf(Number.NaN))).toBe(true);
    expect(normalCdf(0)).toBeCloseTo(0.5, 10);
    expect(studentTTwoSidedP(0, 10)).toBe(1);
    expect(studentTTwoSidedP(2.2621571628, 9)).toBeCloseTo(0.05, 6);
    expect(chiSquareUpperP(0, 2)).toBe(1);
    expect(chiSquareUpperP(5.9914645471, 2)).toBeCloseTo(0.05, 6);

    const { ranks, tieSizes } = computeMidRanks([30, 10, 20, 10, 20, 20]);
    expect(ranks).toEqual([6, 1.5, 4, 1.5, 4, 4]);
    expect(tieSizes).toEqual([2, 3]);
  });

  it("runs 10,000-patient Fast DeLong ROC well under latency budget", () => {
    const rng = mulberry32(20261226);
    const nTotal = 10000;
    const labels: Array<0 | 1> = new Array(nTotal);
    const scoresA: number[] = new Array(nTotal);
    const scoresB: number[] = new Array(nTotal);

    for (let i = 0; i < nTotal; i++) {
      const y: 0 | 1 = rng() < 0.35 ? 1 : 0;
      labels[i] = y;
      // Box-Muller-like sum of uniforms for deterministic scores
      const u1 = rng() + rng() + rng() - 1.5;
      const u2 = rng() + rng() + rng() - 1.5;
      scoresA[i] = Number((y * 0.9 + u1).toFixed(4));
      scoresB[i] = Number((y * 0.55 + u2).toFixed(4));
    }

    const budgetMs = 100 * (process.env.CI ? 5 : 1);
    const t0 = performance.now();
    const res = computeFastDeLongRoc(labels, scoresA, scoresB);
    const elapsedMs = performance.now() - t0;

    console.log(`[clinical.benchmark] 10,000-patient Fast DeLong (2 models) elapsed = ${elapsedMs.toFixed(2)} ms`);
    expect(elapsedMs).toBeLessThan(budgetMs);
    expect(res.modelA.auc).toBeGreaterThan(res.modelB!.auc);
    expect(res.comparison!.twoSidedPValue).toBeLessThan(0.001);
  });

  it("computes monotonic ROC and PR curves with accurate bounds and baseline", () => {
    const labels: Array<0 | 1> = [1, 1, 0, 1, 0, 0, 1, 0, 0, 0];
    const scores = [0.95, 0.8, 0.8, 0.65, 0.5, 0.4, 0.35, 0.3, 0.2, 0.1];

    const roc = computeRocCurve(labels, scores);
    const delong = computeFastDeLongRoc(labels, scores);
    expect(roc.points[0]).toEqual({ fpr: 0, tpr: 0, threshold: Number.POSITIVE_INFINITY });
    expect(roc.points[roc.points.length - 1].fpr).toBe(1);
    expect(roc.points[roc.points.length - 1].tpr).toBe(1);
    for (let i = 1; i < roc.points.length; i++) {
      expect(roc.points[i].fpr).toBeGreaterThanOrEqual(roc.points[i - 1].fpr);
      expect(roc.points[i].tpr).toBeGreaterThanOrEqual(roc.points[i - 1].tpr);
      expect(roc.points[i].fpr).toBeLessThanOrEqual(1);
      expect(roc.points[i].tpr).toBeLessThanOrEqual(1);
    }
    expect(Math.abs(roc.auc - delong.modelA.auc)).toBeLessThan(1e-6);

    const pr = computePrCurve(labels, scores);
    expect(pr.baseline).toBeCloseTo(0.4, 6);
    expect(pr.points[0]).toEqual({ recall: 0, precision: 1, threshold: Number.POSITIVE_INFINITY });
    expect(pr.points[pr.points.length - 1].recall).toBe(1);
    expect(pr.points[pr.points.length - 1].precision).toBeCloseTo(0.4, 6);
    expect(pr.prAuc).toBeGreaterThan(0);
    expect(pr.prAuc).toBeLessThanOrEqual(1);
    for (let i = 1; i < pr.points.length; i++) {
      expect(pr.points[i].recall).toBeGreaterThanOrEqual(pr.points[i - 1].recall);
      expect(pr.points[i].precision).toBeGreaterThanOrEqual(0);
      expect(pr.points[i].precision).toBeLessThanOrEqual(1);
    }

    // Empty / degenerate guards
    expect(computeRocCurve([], [])).toEqual({ points: [], auc: 0 });
    expect(computePrCurve([0, 0, 0], [0.1, 0.2, 0.3])).toEqual({
      points: [],
      prAuc: 0,
      baseline: 0
    });
  });
});

describe("@ggbi/clinical significance brackets & facet re-adjustment", () => {
  it("formats p-value stars, text, and none adjustment accurately", () => {
    expect(formatPStars(0.00005)).toBe("****");
    expect(formatPStars(0.0005)).toBe("***");
    expect(formatPStars(0.005)).toBe("**");
    expect(formatPStars(0.04)).toBe("*");
    expect(formatPStars(0.2)).toBe("ns");
    expect(formatPValue(0.00002)).toBe("p < 0.0001");
    expect(formatPValue(0.0234)).toBe("p = 0.0234");
    expect(formatPValue(0.05)).toBe("p = 0.05");
    expect(formatPValue(1)).toBe("p = 1");

    const raw = [0.01234567, 0.5, 0.99];
    const noneAdj = adjustPValues(raw, "none");
    expect(noneAdj).toEqual(raw);
    expect(noneAdj).not.toBe(raw);
  });

  it("assigns non-overlapping greedy tiers and includes Kruskal-Wallis for 3+ groups", () => {
    const groups = [
      { name: "Ctrl", values: [1, 2, 2.5, 3, 2.2] },
      { name: "Low", values: [3.5, 4.1, 4.8, 5.0, 4.3] },
      { name: "Mid", values: [6.2, 6.8, 7.1, 7.5, 6.9] },
      { name: "High", values: [9.0, 9.5, 10.1, 10.4, 9.8] }
    ];
    const summary = computePairwiseSignificance(groups, {
      comparisonTest: "kruskal",
      pAdjustMethod: "BH",
      includeAllPairs: true
    });

    expect(summary.kruskalWallis).toBeDefined();
    expect(summary.kruskalWallis!.df).toBe(3);
    expect(summary.brackets).toHaveLength(6);

    // Verify no two brackets on the same tier overlap
    const byTier = new Map<number, Array<[number, number]>>();
    for (const br of summary.brackets) {
      const list = byTier.get(br.tier) ?? [];
      const s = Math.min(br.indexA, br.indexB);
      const e = Math.max(br.indexA, br.indexB);
      for (const [os, oe] of list) {
        expect(s <= oe && e >= os).toBe(false);
      }
      list.push([s, e]);
      byTier.set(br.tier, list);
    }

    // Degenerate zero-variance / tiny group safety (zero NaNs)
    const degen = computePairwiseSignificance(
      [
        { name: "ConstA", values: [5, 5, 5] },
        { name: "ConstB", values: [5, 5, 5] },
        { name: "Tiny", values: [1] }
      ],
      { comparisonTest: "welch_t", pAdjustMethod: "holm" }
    );
    for (const br of degen.brackets) {
      expect(Number.isNaN(br.statistic)).toBe(false);
      expect(Number.isNaN(br.pRaw)).toBe(false);
      expect(Number.isNaN(br.pAdjusted)).toBe(false);
      expect(br.pRaw).toBe(1);
    }
  });

  it("pools pRaw across facet panels in reAdjustFacetBrackets without mutating input", () => {
    const p1 = computePairwiseSignificance(
      [
        { name: "A", values: [1, 2, 3, 4] },
        { name: "B", values: [5, 6, 7, 8] }
      ],
      { comparisonTest: "welch_t", pAdjustMethod: "none" }
    );
    const p2 = computePairwiseSignificance(
      [
        { name: "A", values: [10, 12, 11, 13] },
        { name: "B", values: [11, 12, 10, 12] }
      ],
      { comparisonTest: "welch_t", pAdjustMethod: "none" }
    );

    const origP1 = p1.brackets[0].pAdjusted;
    const adjustedPanels = reAdjustFacetBrackets([p1, p2], "bonferroni");

    expect(p1.pAdjustMethod).toBe("none");
    expect(p1.brackets[0].pAdjusted).toBe(origP1);
    expect(adjustedPanels[0].pAdjustMethod).toBe("bonferroni");
    const pooled = adjustPValues([p1.brackets[0].pRaw, p2.brackets[0].pRaw], "bonferroni");
    expect(adjustedPanels[0].brackets[0].pAdjusted).toBe(pooled[0]);
    expect(adjustedPanels[1].brackets[0].pAdjusted).toBe(pooled[1]);
    expect(adjustedPanels[0].brackets[0].formattedP).toBe(formatPValue(pooled[0]));
    expect(adjustedPanels[0].brackets[0].stars).toBe(formatPStars(pooled[0]));
  });
});

describe("@ggbi/clinical oncology waterfall + swimmer", () => {
  it("sorts deterministically, normalizes RECIST responses, and infers event glyphs", () => {
    const data = prepareOncologyData([
      { rowIndex: 0, label: "Pt-B", y: -35, y2: 14, color: "partial response", selectionId: "s0" },
      { rowIndex: 1, label: "Pt-A", y: -35, y2: 18, color: "PR", tooltipExtras: [{ displayName: "Status", value: "Ongoing" }], selectionId: "s1" },
      { rowIndex: 2, label: "Pt-C", y: -100, y2: 24, color: "complete response", selectionId: "s2" },
      { rowIndex: 3, x: "Pt-D", y: 25, y2: 4, color: null, tooltipExtras: [{ displayName: "Event", value: "Expired" }], selectionId: "s3" },
      { rowIndex: 4, x: "Pt-E", y: 5, y2: -2, color: null, selectionId: "s4" },
      { rowIndex: 5, label: "Pt-Skip", y: null, y2: 10, selectionId: "s5" },
      { rowIndex: 6, y: 12, color: "not evaluable", selectionId: "s6" }
    ]);

    expect(data.subjects).toHaveLength(6);
    expect(data.hasSwimmerData).toBe(true);
    expect(data.minPctChange).toBe(-100);
    expect(data.maxPctChange).toBe(25);
    expect(data.maxDuration).toBe(24);
    expect(data.responses).toEqual(["CR", "PR", "SD", "PD", "NE"]);

    // Ascending bestPctChange, then patientId tie-break
    expect(data.subjects.map((s) => s.patientId)).toEqual([
      "Pt-C",
      "Pt-A",
      "Pt-B",
      "Pt-E",
      "Pt-7",
      "Pt-D"
    ]);
    expect(data.subjects[0].response).toBe("CR");
    expect(data.subjects[0].eventGlyph).toBe("cr");
    expect(data.subjects[1].eventGlyph).toBe("ongoing");
    expect(data.subjects[2].eventGlyph).toBe("pr");
    expect(data.subjects[3].response).toBe("SD");
    expect(data.subjects[3].duration).toBeNull();
    expect(data.subjects[5].response).toBe("PD");
    expect(data.subjects[5].eventGlyph).toBe("death");
  });
});

describe("@ggbi/clinical UpSet intersections", () => {
  it("computes long-format intersections and aggregates unique selectionIds", () => {
    const res = computeUpSetIntersections([
      { rowIndex: 0, label: "S1", x: "MutA", y: 1, selectionId: "sel-0" },
      { rowIndex: 1, label: "S1", x: "MutB", y: 1, selectionId: "sel-1" },
      { rowIndex: 2, label: "S2", x: "MutA", y: null, selectionId: "sel-2" },
      { rowIndex: 3, label: "S2", x: "MutB", y: 0, selectionId: "sel-3" },
      { rowIndex: 4, label: "S3", x: "MutA", y: 1, selectionId: "sel-4" },
      { rowIndex: 5, label: "S3", x: "MutB", y: 1, selectionId: "sel-5" },
      { rowIndex: 6, label: "S4", x: "MutC", selectionId: "sel-6" }
    ]);

    expect(res.totalSubjects).toBe(4);
    expect(res.sets.map((s) => [s.name, s.size])).toEqual([
      ["MutA", 3],
      ["MutB", 2],
      ["MutC", 1]
    ]);
    expect(res.intersections[0].key).toBe("MutA|MutB");
    expect(res.intersections[0].size).toBe(2);
    expect(res.intersections[0].degree).toBe(2);
    expect(res.intersections[0].memberIds).toEqual(["S1", "S3"]);
    expect(res.intersections[0].selectionIds).toEqual(["sel-0", "sel-1", "sel-4", "sel-5"]);
    // MutA alone (S2) and MutC alone (S4) both have size 1, degree 1, sorted by key
    expect(res.intersections[1].key).toBe("MutA");
    expect(res.intersections[2].key).toBe("MutC");
  });

  it("computes delimited-format intersections with weighting and max caps", () => {
    const res = computeUpSetIntersections(
      [
        { rowIndex: 0, label: "P1", x: "TP53|KRAS", selectionId: "id1" },
        { rowIndex: 1, label: "P2", x: "KRAS, TP53", selectionId: "id2" },
        { rowIndex: 2, label: "P3", x: "EGFR;BRAF", y: 3, selectionId: "id3" },
        { rowIndex: 3, label: "P4", x: "TP53", selectionId: "id4" },
        { rowIndex: 4, label: "P5", x: "PIK3CA", y: 0, selectionId: "id5" }
      ],
      { maxSets: 3, maxIntersections: 2 }
    );

    expect(res.totalSubjects).toBe(6);
    expect(res.sets).toHaveLength(3);
    expect(res.sets.map((s) => s.name)).toEqual(["BRAF", "EGFR", "TP53"]);
    expect(res.intersections).toHaveLength(2);
    // TP53 (size 3, degree 1, KRAS dropped by maxSets=3) sorts before BRAF|EGFR (size 3, degree 2)
    expect(res.intersections[0].key).toBe("TP53");
    expect(res.intersections[0].size).toBe(3);
    expect(res.intersections[0].degree).toBe(1);
    expect(res.intersections[0].selectionIds).toEqual(["id1", "id2", "id4"]);
    expect(res.intersections[1].key).toBe("BRAF|EGFR");
    expect(res.intersections[1].size).toBe(3);
    expect(res.intersections[1].degree).toBe(2);
    expect(res.intersections[1].selectionIds).toEqual(["id3"]);

    // Without maxSets cap, KRAS|TP53 stays intact with aggregated selectionIds
    const uncapped = computeUpSetIntersections([
      { rowIndex: 0, label: "P1", x: "TP53|KRAS", selectionId: "id1" },
      { rowIndex: 1, label: "P2", x: "KRAS, TP53", selectionId: "id2" },
      { rowIndex: 2, label: "P3", x: "EGFR;BRAF", y: 3, selectionId: "id3" },
      { rowIndex: 3, label: "P4", x: "TP53", selectionId: "id4" }
    ]);
    expect(uncapped.sets).toHaveLength(4);
    expect(uncapped.intersections[1].key).toBe("KRAS|TP53");
    expect(uncapped.intersections[1].size).toBe(2);
    expect(uncapped.intersections[1].selectionIds).toEqual(["id1", "id2"]);
  });
});
