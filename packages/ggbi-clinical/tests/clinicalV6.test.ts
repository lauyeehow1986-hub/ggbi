import { describe, it, expect } from "vitest";
import {
  computeConsortFlow,
  computePkpdVpc,
  computeOncologySpider,
  computeHeorCeac,
  computeNmb,
  classifyHeorQuadrant,
  HEOR_CHI2_2DF_95,
  type ConsortStageInput
} from "@ggbi/clinical";

describe("CONSORT Flow Engine (computeConsortFlow)", () => {
  it("handles empty input cleanly", () => {
    const res = computeConsortFlow([]);
    expect(res.nodes).toEqual([]);
    expect(res.edges).toEqual([]);
    expect(res.totalScreened).toBe(0);
    expect(res.totalAnalyzed).toBe(0);
    expect(res.overallRetentionPct).toBe(0);
    expect(res.excludedTotal).toBe(0);
    expect(res.warnings).toEqual([]);
  });

  it("computes exact retention, attrition, and zero warnings for a conserved trial", () => {
    const stages: ConsortStageInput[] = [
      { id: "screen", label: "Assessed for eligibility", count: 500, stageType: "screen" },
      { id: "excl1", label: "Excluded", count: 80, stageType: "exclude", parentId: "screen", reason: "Did not meet criteria" },
      { id: "excl2", label: "Declined", count: 20, stageType: "exclude", parentId: "screen", reason: "Withdrew consent" },
      { id: "enroll", label: "Randomized", count: 400, stageType: "enroll", parentId: "screen" },
      { id: "allocate", label: "Allocated", count: 400, stageType: "allocate", parentId: "enroll" },
      { id: "lost", label: "Lost to follow-up", count: 25, stageType: "exclude", parentId: "allocate", reason: "Lost contact" },
      { id: "followup", label: "Completed follow-up", count: 375, stageType: "followup", parentId: "allocate" },
      { id: "excl_ana", label: "Protocol deviation", count: 15, stageType: "exclude", parentId: "followup", reason: "Major deviation" },
      { id: "analyze", label: "Analyzed", count: 360, stageType: "analyze", parentId: "followup" }
    ];

    const res = computeConsortFlow(stages);
    expect(res.warnings).toEqual([]);
    expect(res.totalScreened).toBe(500);
    expect(res.totalAnalyzed).toBe(360);
    expect(res.excludedTotal).toBe(140);
    expect(res.overallRetentionPct).toBeCloseTo(72, 10);

    const enrollNode = res.nodes.find((n) => n.id === "enroll")!;
    expect(enrollNode.retentionPct).toBeCloseTo(80, 10);
    expect(enrollNode.stepRetentionPct).toBeCloseTo(80, 10);
    expect(enrollNode.attritionFromParent).toBe(100);

    const screenToEnroll = res.edges.find(
      (e) => e.fromId === "screen" && e.toId === "enroll"
    )!;
    expect(screenToEnroll.edgeType).toBe("retain");
    expect(screenToEnroll.attritionCount).toBe(100);
    expect(screenToEnroll.exclusionReasons).toEqual([
      "Did not meet criteria",
      "Withdrew consent"
    ]);
    expect(screenToEnroll.retentionPct).toBeCloseTo(80, 10);

    const exclEdge = res.edges.find(
      (e) => e.fromId === "screen" && e.toId === "excl1"
    )!;
    expect(exclEdge.edgeType).toBe("exclude");
    expect(exclEdge.count).toBe(80);
  });

  it("supports sequential flows with implicit exclude parents and branching arms", () => {
    const stages: ConsortStageInput[] = [
      { id: "screen", label: "Screened", count: 200, stageType: "screen" },
      { id: "excl_s", label: "Screen fail", count: 40, stageType: "exclude", reason: "Ineligible" },
      { id: "rand", label: "Randomized", count: 160, stageType: "enroll" },
      { id: "arm_a", label: "Arm A", count: 80, stageType: "analyze", parentId: "rand" },
      { id: "arm_b", label: "Arm B", count: 80, stageType: "analyze", parentId: "rand" }
    ];

    const res = computeConsortFlow(stages);
    expect(res.warnings).toEqual([]);
    expect(res.totalScreened).toBe(200);
    expect(res.totalAnalyzed).toBe(160);
    expect(res.excludedTotal).toBe(40);
    expect(res.overallRetentionPct).toBeCloseTo(80, 10);
  });

  it("detects conservation mismatches, negative counts, duplicate IDs, and orphan parentIds", () => {
    const stages: ConsortStageInput[] = [
      { id: "screen", label: "Screened", count: 100, stageType: "screen" },
      { id: "excl", label: "Excluded", count: 15, stageType: "exclude", parentId: "screen" },
      { id: "enroll", label: "Enrolled", count: 80, stageType: "enroll", parentId: "screen" },
      { id: "enroll", label: "Duplicate", count: -5, stageType: "exclude", parentId: "missing" },
      { id: "analyze", label: "Analyzed", count: 70, stageType: "analyze", parentId: "enroll" }
    ];

    const res = computeConsortFlow(stages);
    expect(res.warnings.some((w) => w.includes('Conservation mismatch at "screen"'))).toBe(true);
    expect(res.warnings.some((w) => w.includes('Conservation mismatch at "enroll"'))).toBe(true);
    expect(res.warnings.some((w) => w.includes("Duplicate stage id"))).toBe(true);
    expect(res.warnings.some((w) => w.includes("negative count"))).toBe(true);
    expect(res.warnings.some((w) => w.includes('missing or invalid parentId "missing"'))).toBe(true);
  });
});

describe("PK/PD VPC & Oncology Spider Engine", () => {
  it("computes linear-interpolated observed/simulated percentiles, Cmax, Tmax, and trapezoidal AUC_last", () => {
    const rows = [
      // Group A: medians at t=0 -> 0, t=2 -> 10, t=4 -> 20, t=8 -> 10
      { group: "Dose100", time: 0, value: 0, simulated: 1 },
      { group: "Dose100", time: 0, value: 0, simulated: 3 },
      { group: "Dose100", time: 2, value: 8, simulated: 9 },
      { group: "Dose100", time: 2, value: 12, simulated: 11 },
      { group: "Dose100", time: 4, value: 10, simulated: 15 },
      { group: "Dose100", time: 4, value: 20, simulated: 20 },
      { group: "Dose100", time: 4, value: 30, simulated: 25 },
      { group: "Dose100", time: 8, value: 6, simulated: 8 },
      { group: "Dose100", time: 8, value: 14, simulated: 12 },
      // Group B: no simulated values -> fallback envelope matches observed
      { group: "Dose50", time: 0, value: 0 },
      { group: "Dose50", time: 2, value: 4 },
      { group: "Dose50", time: 2, value: 6 },
      { group: "Dose50", time: 6, value: 2 }
    ];

    const vpc = computePkpdVpc(rows);
    expect(vpc.hasSimulated).toBe(true);
    expect(vpc.groups.map((g) => g.group)).toEqual(["Dose100", "Dose50"]);

    // Verify linear interpolation at t=4 for [10, 20, 30]
    const bin4 = vpc.bins.find((b) => b.group === "Dose100" && b.time === 4)!;
    expect(bin4.obsP5).toBeCloseTo(11, 10);
    expect(bin4.obsP50).toBeCloseTo(20, 10);
    expect(bin4.obsP95).toBeCloseTo(29, 10);
    expect(bin4.simP5).toBeCloseTo(15.5, 10);
    expect(bin4.simP50).toBeCloseTo(20, 10);
    expect(bin4.simP95).toBeCloseTo(24.5, 10);
    expect(bin4.hasSimulated).toBe(true);

    // Exact trapezoidal AUC for Dose100 median:
    // [0->2]: 0.5*(0+10)*2 = 10
    // [2->4]: 0.5*(10+20)*2 = 30
    // [4->8]: 0.5*(20+10)*4 = 60
    // Total = 100
    const g100 = vpc.groups.find((g) => g.group === "Dose100")!;
    expect(g100.cmax).toBeCloseTo(20, 10);
    expect(g100.tmax).toBeCloseTo(4, 10);
    expect(g100.aucLast).toBeCloseTo(100, 10);
    expect(g100.hasSimulated).toBe(true);

    // Dose50 fallback envelope equals observed
    const g50 = vpc.groups.find((g) => g.group === "Dose50")!;
    expect(g50.hasSimulated).toBe(false);
    expect(g50.cmax).toBeCloseTo(5, 10);
    expect(g50.tmax).toBeCloseTo(2, 10);
    // [0->2]: 0.5*(0+5)*2 = 5; [2->6]: 0.5*(5+2)*4 = 14 -> 19
    expect(g50.aucLast).toBeCloseTo(19, 10);
    const bin50_2 = vpc.bins.find((b) => b.group === "Dose50" && b.time === 2)!;
    expect(bin50_2.simP5).toBeCloseTo(bin50_2.obsP5, 10);
    expect(bin50_2.simP50).toBeCloseTo(bin50_2.obsP50, 10);
    expect(bin50_2.simP95).toBeCloseTo(bin50_2.obsP95, 10);
    expect(bin50_2.hasSimulated).toBe(false);
  });

  it("handles empty VPC input", () => {
    const vpc = computePkpdVpc([]);
    expect(vpc).toEqual({ bins: [], groups: [], hasSimulated: false });
  });

  it("anchors spider trajectories at (0,0) when absent and classifies CR/PR/SD/PD accurately", () => {
    const res = computeOncologySpider([
      // S1: CR (missing baseline -> auto-anchored)
      { subject: "S1", time: 8, pctChange: -100, group: "Tx" },
      { subject: "S1", time: 4, pctChange: -50, group: "Tx" },
      // S2: PR (already has baseline)
      { subject: "S2", time: 0, pctChange: 0, group: "Tx" },
      { subject: "S2", time: 4, pctChange: -30, group: "Tx" },
      { subject: "S2", time: 8, pctChange: 25, group: "Tx" },
      // S3: PD (missing baseline -> auto-anchored, crosses >= 20)
      { subject: "S3", time: 4, pctChange: 22, group: "Ctrl" },
      { subject: "S3", time: 8, pctChange: 35, group: "Ctrl" },
      // S4: SD
      { subject: "S4", time: 4, pctChange: -10, group: "Ctrl" },
      { subject: "S4", time: 8, pctChange: 15, group: "Ctrl" }
    ]);

    expect(res.summary.nSubjects).toBe(4);
    expect(res.summary.orrPct).toBeCloseTo(50, 10); // CR + PR = 2/4
    expect(res.summary.pdPct).toBeCloseTo(25, 10);  // PD = 1/4
    expect(res.summary.responseCounts).toEqual({ CR: 1, PR: 1, SD: 1, PD: 1 });

    const s1 = res.trajectories.find((t) => t.subject === "S1")!;
    expect(s1.anchoredBaseline).toBe(true);
    expect(s1.points[0]).toEqual({ time: 0, pctChange: 0 });
    expect(s1.points[1]).toEqual({ time: 4, pctChange: -50 });
    expect(s1.points[2]).toEqual({ time: 8, pctChange: -100 });
    expect(s1.response).toBe("CR");

    const s2 = res.trajectories.find((t) => t.subject === "S2")!;
    expect(s2.anchoredBaseline).toBe(false);
    expect(s2.points.filter((p) => p.time === 0)).toHaveLength(1);
    expect(s2.response).toBe("PR");

    const s3 = res.trajectories.find((t) => t.subject === "S3")!;
    expect(s3.anchoredBaseline).toBe(true);
    expect(s3.response).toBe("PD");

    const s4 = res.trajectories.find((t) => t.subject === "S4")!;
    expect(s4.response).toBe("SD");
  });

  it("handles empty spider input", () => {
    const res = computeOncologySpider([]);
    expect(res.trajectories).toEqual([]);
    expect(res.summary).toEqual({
      nSubjects: 0,
      orrPct: 0,
      pdPct: 0,
      responseCounts: { CR: 0, PR: 0, SD: 0, PD: 0 }
    });
  });
});

describe("HEOR Cost-Effectiveness & CEAC Engine (computeHeorCeac)", () => {
  it("computes mean deltaCost, mean deltaQaly, ICER, NMB, and quadrant counts", () => {
    const rows = [
      { deltaQaly: 1.0, deltaCost: 30000, label: "Sim1" },  // NE
      { deltaQaly: 2.0, deltaCost: 60000, label: "Sim2" },  // NE
      { deltaQaly: 1.0, deltaCost: -10000, label: "Sim3" }, // SE (dominant)
      { deltaQaly: -0.5, deltaCost: 20000, label: "Sim4" }  // NW (dominated)
    ];

    const res = computeHeorCeac(rows, { wtp: 50000, wtpSteps: 10, maxWtp: 100000 });
    expect(res.n).toBe(4);
    expect(res.meanDeltaQaly).toBeCloseTo(0.875, 10);
    expect(res.meanDeltaCost).toBeCloseTo(25000, 10);
    expect(res.icer).toBeCloseTo(25000 / 0.875, 10);
    expect(res.nmb).toBeCloseTo(computeNmb(25000, 0.875, 50000), 10);
    expect(res.nmb).toBeCloseTo(0.875 * 50000 - 25000, 10);
    expect(res.quadrant).toBe("NE");
    expect(res.quadrantCounts).toEqual({ NE: 2, NW: 1, SE: 1, SW: 0 });
    expect(classifyHeorQuadrant(-100, -0.5)).toBe("SW");
    expect(res.ceac).toHaveLength(11);
    expect(res.ceac[0].wtp).toBe(0);
    expect(res.ceac[10].wtp).toBe(100000);
    // At wtp = 0, only Sim3 (deltaCost = -10000) is cost-effective => 1/4
    expect(res.ceac[0].probCostEffective).toBeCloseTo(0.25, 10);
    // At wtp = 50000, Sim1, Sim2, Sim3 are cost-effective => 3/4
    expect(res.ceac[5].probCostEffective).toBeCloseTo(0.75, 10);
  });

  it("returns null ICER when |meanDeltaQaly| < 1e-12", () => {
    const res = computeHeorCeac([
      { deltaQaly: 0.5, deltaCost: 1000 },
      { deltaQaly: -0.5, deltaCost: 3000 }
    ]);
    expect(res.meanDeltaQaly).toBeCloseTo(0, 12);
    expect(res.icer).toBeNull();
  });

  it("produces a monotonically non-decreasing CEAC when all deltaQaly >= 0", () => {
    const rows = [
      { deltaQaly: 0.2, deltaCost: 5000 },
      { deltaQaly: 0.5, deltaCost: 20000 },
      { deltaQaly: 1.0, deltaCost: 60000 },
      { deltaQaly: 1.5, deltaCost: 120000 },
      { deltaQaly: 0.8, deltaCost: 0 }
    ];
    const res = computeHeorCeac(rows, { wtpSteps: 40, maxWtp: 160000 });
    for (let i = 1; i < res.ceac.length; i++) {
      expect(res.ceac[i].probCostEffective).toBeGreaterThanOrEqual(
        res.ceac[i - 1].probCostEffective - 1e-12
      );
    }
    expect(res.ceac[res.ceac.length - 1].probCostEffective).toBeCloseTo(1, 10);
  });

  it("computes exact 2D covariance eigenvalues and 95% confidence ellipse parameters", () => {
    // Perfectly correlated diagonal points along y = 2x
    const rows = [
      { deltaQaly: 0, deltaCost: 0 },
      { deltaQaly: 1, deltaCost: 2 },
      { deltaQaly: 2, deltaCost: 4 },
      { deltaQaly: 3, deltaCost: 6 }
    ];
    // varQaly = 5/3, varCost = 20/3, cov = 10/3
    // trace = 25/3, det = 0 => eigenvalues [25/3, 0]
    const res = computeHeorCeac(rows);
    expect(res.ellipse).not.toBeNull();
    const el = res.ellipse!;
    expect(el.centerX).toBeCloseTo(1.5, 10);
    expect(el.centerY).toBeCloseTo(3.0, 10);
    expect(el.covariance.varQaly).toBeCloseTo(5 / 3, 10);
    expect(el.covariance.varCost).toBeCloseTo(20 / 3, 10);
    expect(el.covariance.cov).toBeCloseTo(10 / 3, 10);
    expect(el.eigenvalues[0]).toBeCloseTo(25 / 3, 10);
    expect(el.eigenvalues[1]).toBeCloseTo(0, 10);
    expect(el.semiMajor).toBeCloseTo(Math.sqrt((25 / 3) * HEOR_CHI2_2DF_95), 10);
    expect(el.semiMinor).toBeCloseTo(0, 10);
    expect(Math.tan(el.angleRad)).toBeCloseTo(2, 10);

    // Non-degenerate case: trace = sum(lambda), det = prod(lambda)
    const generalRows = [
      { deltaQaly: 0.4, deltaCost: 12 },
      { deltaQaly: 1.1, deltaCost: 19 },
      { deltaQaly: 0.8, deltaCost: 25 },
      { deltaQaly: 1.7, deltaCost: 30 },
      { deltaQaly: 1.3, deltaCost: 14 }
    ];
    const g = computeHeorCeac(generalRows);
    const ge = g.ellipse!;
    const trace = ge.covariance.varQaly + ge.covariance.varCost;
    const det = ge.covariance.varQaly * ge.covariance.varCost - ge.covariance.cov ** 2;
    expect(ge.eigenvalues[0] + ge.eigenvalues[1]).toBeCloseTo(trace, 10);
    expect(ge.eigenvalues[0] * ge.eigenvalues[1]).toBeCloseTo(det, 10);
    expect(ge.eigenvalues[0]).toBeGreaterThanOrEqual(ge.eigenvalues[1]);
    expect(ge.semiMajor).toBeGreaterThanOrEqual(ge.semiMinor);
  });

  it("handles empty and single-row HEOR inputs gracefully", () => {
    const empty = computeHeorCeac([], { wtpSteps: 5, maxWtp: 50000 });
    expect(empty.n).toBe(0);
    expect(empty.icer).toBeNull();
    expect(empty.ellipse).toBeNull();
    expect(empty.ceac).toHaveLength(6);

    const single = computeHeorCeac([{ deltaQaly: 1, deltaCost: 10000 }]);
    expect(single.n).toBe(1);
    expect(single.ellipse).toBeNull();
    expect(single.icer).toBeCloseTo(10000, 10);
  });
});
