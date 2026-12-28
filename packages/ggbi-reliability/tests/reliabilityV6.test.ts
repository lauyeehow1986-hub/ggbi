import { describe, expect, it } from "vitest";
import {
  ISHIKAWA_CANONICAL_6M,
  computeIshikawaDiagram,
  computeOeeBreakdown,
  computeProcessMiningDfg,
  computeProcessMiningDfgFromEdges,
  computeRulTrajectory,
  type EventLogRow
} from "@ggbi/reliability";

describe("@ggbi/reliability v6.0.0 engines", () => {
  describe("processMiningDfg", () => {
    it("returns an empty DFG for empty or invalid event logs", () => {
      const empty = computeProcessMiningDfg([]);
      expect(empty.nodes).toEqual([]);
      expect(empty.edges).toEqual([]);
      expect(empty.startActivities).toEqual([]);
      expect(empty.endActivities).toEqual([]);
      expect(empty.variants).toEqual([]);
      expect(empty.happyPath).toBeNull();
      expect(empty.variantCount).toBe(0);
      expect(empty.caseCount).toBe(0);
      expect(empty.eventCount).toBe(0);
      expect(empty.totalTransitions).toBe(0);
      expect(empty.maxLayer).toBe(0);

      const invalid = computeProcessMiningDfg([
        { caseId: "", activity: "Start", timestamp: 0 },
        { caseId: "c1", activity: "  ", timestamp: 10 },
        { caseId: "c1", activity: "Start", timestamp: Number.NaN }
      ]);
      expect(invalid.eventCount).toBe(0);
      expect(invalid.nodes).toEqual([]);
    });

    it("sorts events per case, computes edge counts, mean/median durations, variants, and happy path", () => {
      const events: EventLogRow[] = [
        // Case 1 (intentionally out of timestamp order): Receive -> Review -> Approve -> Close
        { caseId: "C1", activity: "Approve", timestamp: 50, resource: "Alice" },
        { caseId: "C1", activity: "Receive", timestamp: 0, resource: "Intake" },
        { caseId: "C1", activity: "Close", timestamp: 60, resource: "Bot" },
        { caseId: "C1", activity: "Review", timestamp: 10, resource: "Bob" },

        // Case 2 (happy path again, skewed Review->Approve duration = 100)
        { caseId: "C2", activity: "Receive", timestamp: 0, resource: "Intake" },
        { caseId: "C2", activity: "Review", timestamp: 20, resource: "Carol" },
        { caseId: "C2", activity: "Approve", timestamp: 120, resource: "Alice" },
        { caseId: "C2", activity: "Close", timestamp: 130, resource: "Bot" },

        // Case 3 (happy path again, Review->Approve duration = 20)
        { caseId: "C3", activity: "Receive", timestamp: 0, resource: "Intake" },
        { caseId: "C3", activity: "Review", timestamp: 30, resource: "Bob" },
        { caseId: "C3", activity: "Approve", timestamp: 50, resource: "Alice" },
        { caseId: "C3", activity: "Close", timestamp: 80, resource: "Bot" },

        // Case 4 (rework variant): Receive -> Review -> Rework -> Review -> Approve -> Close
        { caseId: "C4", activity: "Receive", timestamp: 0, resource: "Intake" },
        { caseId: "C4", activity: "Review", timestamp: 10, resource: "Bob" },
        { caseId: "C4", activity: "Rework", timestamp: 25, resource: "Dan" },
        { caseId: "C4", activity: "Review", timestamp: 45, resource: "Bob" },
        { caseId: "C4", activity: "Approve", timestamp: 65, resource: "Alice" },
        { caseId: "C4", activity: "Close", timestamp: 75, resource: "Bot" },

        // Case 5 (rejected variant): Receive -> Review -> Reject
        { caseId: "C5", activity: "Receive", timestamp: 0, resource: "Intake" },
        { caseId: "C5", activity: "Review", timestamp: 10, resource: "Carol" },
        { caseId: "C5", activity: "Reject", timestamp: 15, resource: "Eve" }
      ];

      const dfg = computeProcessMiningDfg(events);

      expect(dfg.caseCount).toBe(5);
      expect(dfg.eventCount).toBe(21);
      expect(dfg.totalTransitions).toBe(16);
      expect(dfg.variantCount).toBe(3);

      // Happy path is Receive -> Review -> Approve -> Close (3 of 5 cases)
      expect(dfg.happyPath).not.toBeNull();
      expect(dfg.happyPath?.activities).toEqual(["Receive", "Review", "Approve", "Close"]);
      expect(dfg.happyPath?.count).toBe(3);
      expect(dfg.happyPath?.share).toBeCloseTo(0.6, 10);

      // Check start / end activities
      expect(dfg.startActivities).toEqual([{ activity: "Receive", count: 5 }]);
      expect(dfg.endActivities).toEqual([
        { activity: "Close", count: 4 },
        { activity: "Reject", count: 1 }
      ]);

      // Review -> Approve durations: [40, 100, 20, 20] => mean 45, median 30
      const reviewToApprove = dfg.edges.find((e) => e.source === "Review" && e.target === "Approve");
      expect(reviewToApprove).toBeDefined();
      expect(reviewToApprove?.count).toBe(4);
      expect(reviewToApprove?.meanDuration).toBeCloseTo(45, 10);
      expect(reviewToApprove?.medianDuration).toBeCloseTo(30, 10);
      expect(reviewToApprove?.minDuration).toBe(20);
      expect(reviewToApprove?.maxDuration).toBe(100);
      expect(reviewToApprove?.isHappyPath).toBe(true);
      expect(reviewToApprove?.isBackEdge).toBe(false);

      // Receive -> Review durations: [10, 20, 30, 10, 10] => mean 16, median 10
      const recvToRev = dfg.edges.find((e) => e.source === "Receive" && e.target === "Review");
      expect(recvToRev?.count).toBe(5);
      expect(recvToRev?.meanDuration).toBeCloseTo(16, 10);
      expect(recvToRev?.medianDuration).toBeCloseTo(10, 10);

      // Rework -> Review is detected as a back-edge
      const reworkToRev = dfg.edges.find((e) => e.source === "Rework" && e.target === "Review");
      expect(reworkToRev?.isBackEdge).toBe(true);
      expect(reworkToRev?.isHappyPath).toBe(false);

      // Layered horizontal rank assertions
      const nodeById = new Map(dfg.nodes.map((n) => [n.id, n]));
      expect(nodeById.get("Receive")?.layer).toBe(0);
      expect(nodeById.get("Review")?.layer).toBe(1);
      expect(nodeById.get("Approve")?.layer).toBe(2);
      expect(nodeById.get("Rework")?.layer).toBe(2);
      expect(nodeById.get("Reject")?.layer).toBe(2);
      expect(nodeById.get("Close")?.layer).toBe(3);
      expect(dfg.maxLayer).toBe(3);

      for (const n of dfg.nodes) {
        expect(n.nx).toBeGreaterThanOrEqual(0);
        expect(n.nx).toBeLessThanOrEqual(1);
        expect(n.ny).toBeGreaterThanOrEqual(0);
        expect(n.ny).toBeLessThanOrEqual(1);
      }

      expect(nodeById.get("Receive")?.nx).toBeCloseTo(0, 10);
      expect(nodeById.get("Close")?.nx).toBeCloseTo(1, 10);
      expect(nodeById.get("Review")?.count).toBe(6);
      expect(nodeById.get("Review")?.caseCount).toBe(5);
      expect(nodeById.get("Review")?.resources).toEqual(["Bob", "Carol"]);

      // Strict determinism check
      expect(computeProcessMiningDfg(events)).toEqual(dfg);
    });

    it("handles self-loops and builds DFGs from pre-aggregated edges", () => {
      const selfLoopDfg = computeProcessMiningDfg([
        { caseId: "c1", activity: "Retry", timestamp: 0 },
        { caseId: "c1", activity: "Retry", timestamp: 5 },
        { caseId: "c1", activity: "Done", timestamp: 15 }
      ]);
      const loopEdge = selfLoopDfg.edges.find((e) => e.source === "Retry" && e.target === "Retry");
      expect(loopEdge?.isSelfLoop).toBe(true);
      expect(loopEdge?.meanDuration).toBe(5);
      expect(loopEdge?.medianDuration).toBe(5);

      const fromEdges = computeProcessMiningDfgFromEdges([
        { source: "Start", target: "Check", count: 10, avgDuration: 2 },
        { source: "Start", target: "Check", count: 10, avgDuration: 4 },
        { source: "Check", target: "Approve", count: 15, avgDuration: 5 },
        { source: "Check", target: "Reject", count: 5, avgDuration: 3 },
        { source: "Approve", target: "End", count: 15, avgDuration: 1 },
        { source: "Invalid", target: "End", count: 0, avgDuration: 1 }
      ]);

      expect(fromEdges.totalTransitions).toBe(55);
      expect(fromEdges.variants).toEqual([]);
      expect(fromEdges.variantCount).toBe(0);
      expect(fromEdges.startActivities).toEqual([{ activity: "Start", count: 20 }]);
      expect(fromEdges.endActivities.map((e) => e.activity)).toEqual(["End", "Reject"]);
      expect(fromEdges.happyPath?.activities).toEqual(["Start", "Check", "Approve", "End"]);
      expect(fromEdges.happyPath?.count).toBe(15);
      expect(fromEdges.happyPath?.avgCaseDuration).toBeCloseTo(9, 10);

      const mergedEdge = fromEdges.edges.find((e) => e.source === "Start" && e.target === "Check");
      expect(mergedEdge?.count).toBe(20);
      expect(mergedEdge?.meanDuration).toBeCloseTo(3, 10);
      expect(mergedEdge?.medianDuration).toBeCloseTo(3, 10);
      expect(mergedEdge?.hasDuration).toBe(true);

      const nodeById = new Map(fromEdges.nodes.map((n) => [n.id, n]));
      expect(nodeById.get("Start")?.layer).toBe(0);
      expect(nodeById.get("Check")?.layer).toBe(1);
      expect(nodeById.get("Approve")?.layer).toBe(2);
      expect(nodeById.get("Reject")?.layer).toBe(2);
      expect(nodeById.get("End")?.layer).toBe(3);

      // Pure cycle fallback
      const cycleDfg = computeProcessMiningDfgFromEdges([
        { source: "A", target: "B", count: 3 },
        { source: "B", target: "A", count: 2 }
      ]);
      expect(cycleDfg.nodes).toHaveLength(2);
      expect(cycleDfg.startActivities).toHaveLength(1);
      expect(cycleDfg.endActivities).toHaveLength(1);
      expect(cycleDfg.edges.some((e) => e.isBackEdge)).toBe(true);
    });
  });

  describe("ishikawaDiagram", () => {
    it("groups causes into canonical 6M ribs with balanced top/bottom placement and sorted weights", () => {
      const result = computeIshikawaDiagram([
        { category: "People", cause: "Training gap", weight: 3 },
        { category: "Man", cause: "Fatigue", weight: 7 },
        { category: "Man", cause: "Training gap", weight: 2 }, // merges with above -> 5
        { category: "Equipment", cause: "Spindle wear", weight: 9 },
        { category: "Method", cause: "Outdated SOP", weight: 4 },
        { category: "Material", cause: "Alloy variance", weight: 6 },
        { category: "Measurement", cause: "Gauge drift", weight: 8 },
        { category: "Environment", cause: "Humidity spike", weight: 2 }
      ]);

      expect(result.ribs.map((r) => r.category)).toEqual(ISHIKAWA_CANONICAL_6M);
      expect(result.topCount).toBe(3);
      expect(result.bottomCount).toBe(3);
      expect(result.isBalanced).toBe(true);
      expect(result.totalWeight).toBe(41);
      expect(result.totalCauses).toBe(7);

      // Alternating top / bottom ribs deterministically
      expect(result.ribs.map((r) => r.side)).toEqual([
        "top",
        "bottom",
        "top",
        "bottom",
        "top",
        "bottom"
      ]);

      // Man rib merges duplicate cause and sorts descending by weight
      const manRib = result.ribs[0];
      expect(manRib.category).toBe("Man");
      expect(manRib.causes.map((c) => c.cause)).toEqual(["Fatigue", "Training gap"]);
      expect(manRib.causes.map((c) => c.weight)).toEqual([7, 5]);
      expect(manRib.causes.map((c) => c.rank)).toEqual([1, 2]);
      expect(manRib.totalWeight).toBe(12);
      expect(manRib.share).toBeCloseTo(12 / 41, 10);

      // Rib coordinates stay inside [0, 1]
      for (const rib of result.ribs) {
        expect(rib.spineX).toBeGreaterThanOrEqual(0);
        expect(rib.spineX).toBeLessThanOrEqual(1);
      }
    });

    it("preserves custom categories and maintains balance on partial rib sets", () => {
      const custom = computeIshikawaDiagram([
        { category: "Network", cause: "Packet loss", weight: 4 },
        { category: "Software", cause: "Race condition", weight: 10 },
        { category: "Config", cause: "Timeout too low" } // default weight 1
      ]);

      expect(custom.ribs.map((r) => r.category)).toEqual(["Software", "Network", "Config"]);
      expect(custom.ribs.every((r) => !r.isCanonical6M)).toBe(true);
      expect(custom.topCount).toBe(2);
      expect(custom.bottomCount).toBe(1);
      expect(custom.isBalanced).toBe(true);
      expect(custom.totalWeight).toBe(15);

      const empty = computeIshikawaDiagram([]);
      expect(empty.ribs).toEqual([]);
      expect(empty.isBalanced).toBe(true);
      expect(empty.totalWeight).toBe(0);
    });
  });

  describe("oeeBreakdown", () => {
    it("normalizes 0-1 and 0-100 scales, multiplies A*P*Q, classifies tiers, and sums waterfall to 100%", () => {
      const res = computeOeeBreakdown([
        { label: "Line A", availability: 0.95, performance: 0.96, quality: 0.98 }, // 89.376% -> world_class
        { label: "Line B", availability: 90, performance: 85, quality: 92 }, // 70.38% -> good
        { label: "Line C", availability: 70, performance: 80, quality: 90 } // 50.4% -> needs_improvement
      ]);

      expect(res.items).toHaveLength(3);

      const [lineA, lineB, lineC] = res.items;
      expect(lineA.oee).toBeCloseTo(0.95 * 0.96 * 0.98, 10);
      expect(lineA.classification).toBe("world_class");

      expect(lineB.availability).toBeCloseTo(0.9, 10);
      expect(lineB.performance).toBeCloseTo(0.85, 10);
      expect(lineB.quality).toBeCloseTo(0.92, 10);
      expect(lineB.oee).toBeCloseTo(0.9 * 0.85 * 0.92, 10);
      expect(lineB.oeePct).toBeCloseTo(70.38, 8);
      expect(lineB.classification).toBe("good");

      expect(lineC.oee).toBeCloseTo(0.504, 10);
      expect(lineC.classification).toBe("needs_improvement");

      // Waterfall loss shares + OEE must sum to 1 (100%) exactly for every line
      for (const item of res.items) {
        const sumFrac =
          item.oee + item.availabilityLoss + item.performanceLoss + item.qualityLoss;
        const sumPct =
          item.oeePct + item.availabilityLossPct + item.performanceLossPct + item.qualityLossPct;
        expect(sumFrac).toBeCloseTo(1, 12);
        expect(sumPct).toBeCloseTo(100, 10);
        expect(item.residualLoss).toBeCloseTo(0, 12);
      }

      // Summary counts and waterfall conservation
      expect(res.summary.count).toBe(3);
      expect(res.summary.worldClassCount).toBe(1);
      expect(res.summary.goodCount).toBe(1);
      expect(res.summary.needsImprovementCount).toBe(1);
      expect(
        res.summary.oeePct +
          res.summary.availabilityLossPct +
          res.summary.performanceLossPct +
          res.summary.qualityLossPct
      ).toBeCloseTo(100, 10);
    });

    it("honors explicit OEE boundary thresholds and handles empty input", () => {
      const boundaries = computeOeeBreakdown([
        { label: "Exact 85", availability: 100, performance: 100, quality: 85 },
        { label: "Exact 65", availability: 1, performance: 0.65, quality: 1 },
        { label: "Supplied OEE", availability: 0.9, performance: 0.9, quality: 0.9, oee: 70 }
      ]);

      expect(boundaries.items[0].classification).toBe("world_class");
      expect(boundaries.items[1].classification).toBe("good");
      expect(boundaries.items[2].oee).toBeCloseTo(0.7, 10);
      expect(boundaries.items[2].computedOee).toBeCloseTo(0.729, 10);
      expect(boundaries.items[2].residualLoss).toBeCloseTo(0.029, 10);

      const empty = computeOeeBreakdown([]);
      expect(empty.items).toEqual([]);
      expect(empty.summary.count).toBe(0);
      expect(empty.summary.classification).toBe("needs_improvement");
    });
  });

  describe("rulTrajectory", () => {
    it("computes exact OLS slope, failure threshold crossing, and RUL on noiseless linear data", () => {
      // health(t) = 100 - 4*t, threshold = 20 => failure at t = 20
      const res = computeRulTrajectory(
        [
          { asset: "Pump-1", time: 10, health: 60 },
          { asset: "Pump-1", time: 0, health: 100 },
          { asset: "Pump-1", time: 5, health: 80 }
        ],
        { failureThreshold: 20 }
      );

      expect(res.failureThreshold).toBe(20);
      expect(res.assets).toHaveLength(1);
      const pump = res.assets[0];
      expect(pump.asset).toBe("Pump-1");
      expect(pump.slope).toBeCloseTo(-4, 10);
      expect(pump.intercept).toBeCloseTo(100, 10);
      expect(pump.rSquared).toBeCloseTo(1, 10);
      expect(pump.residualStd).toBeCloseTo(0, 10);
      expect(pump.bandHalfWidth).toBeCloseTo(0, 10);
      expect(pump.trend).toBe("degrading");
      expect(pump.estimatedFailureTime).toBeCloseTo(20, 10);
      expect(pump.failureTimeLower).toBeCloseTo(20, 10);
      expect(pump.failureTimeUpper).toBeCloseTo(20, 10);
      expect(pump.rul).toBeCloseTo(10, 10);
      expect(pump.status).toBe("healthy");
      expect(pump.points.map((p) => p.time)).toEqual([0, 5, 10]);
    });

    it("computes 95% residual bands and flags critical, warning, and healthy assets", () => {
      const res = computeRulTrajectory(
        [
          // Critical: remaining fraction = 1/10 = 10%
          { asset: "A-Critical", time: 0, health: 100 },
          { asset: "A-Critical", time: 5, health: 50 },
          { asset: "A-Critical", time: 9, health: 10 },

          // Warning: remaining fraction = 3/10 = 30%, with symmetric noise around 100 - 10t
          { asset: "B-Warning", time: 0, health: 102 },
          { asset: "B-Warning", time: 2, health: 78 },
          { asset: "B-Warning", time: 4, health: 62 },
          { asset: "B-Warning", time: 7, health: 28 },

          // Already failed
          { asset: "C-Failed", time: 0, health: 50 },
          { asset: "C-Failed", time: 6, health: -10 },

          // Stable (non-degrading)
          { asset: "D-Stable", time: 0, health: 85 },
          { asset: "D-Stable", time: 5, health: 85 },
          { asset: "D-Stable", time: 10, health: 85 }
        ],
        { failureThreshold: 0 }
      );

      expect(res.criticalCount).toBe(2);
      expect(res.warningCount).toBe(1);
      expect(res.healthyCount).toBe(1);

      const byName = new Map(res.assets.map((a) => [a.asset, a]));
      expect(byName.get("A-Critical")?.status).toBe("critical");
      expect(byName.get("A-Critical")?.rul).toBeCloseTo(1, 10);

      const warn = byName.get("B-Warning")!;
      expect(warn.status).toBe("warning");
      expect(warn.residualStd).toBeGreaterThan(0);
      expect(warn.bandHalfWidth).toBeGreaterThan(0);
      expect(warn.failureTimeLower!).toBeLessThan(warn.estimatedFailureTime!);
      expect(warn.failureTimeUpper!).toBeGreaterThan(warn.estimatedFailureTime!);
      for (const p of warn.points) {
        expect(p.lower).toBeLessThan(p.fitted);
        expect(p.upper).toBeGreaterThan(p.fitted);
      }

      const failed = byName.get("C-Failed")!;
      expect(failed.status).toBe("critical");
      expect(failed.estimatedFailureTime).toBeCloseTo(5, 10);
      expect(failed.rul).toBe(0);

      const stable = byName.get("D-Stable")!;
      expect(stable.status).toBe("healthy");
      expect(stable.trend).toBe("stable");
      expect(stable.estimatedFailureTime).toBeNull();
      expect(stable.rul).toBeNull();
    });

    it("handles empty and single-point assets safely", () => {
      expect(computeRulTrajectory([]).assets).toEqual([]);

      const single = computeRulTrajectory([{ time: 4, health: 75 }]);
      expect(single.assets).toHaveLength(1);
      expect(single.assets[0].asset).toBe("default");
      expect(single.assets[0].trend).toBe("stable");
      expect(single.assets[0].estimatedFailureTime).toBeNull();
      expect(single.assets[0].rul).toBeNull();
      expect(single.assets[0].status).toBe("healthy");
    });
  });
});
