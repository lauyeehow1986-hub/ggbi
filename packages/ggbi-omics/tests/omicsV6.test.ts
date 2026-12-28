import { describe, expect, it } from "vitest";
import { computePhyloTree, computeScrnaDotplot } from "../src/index.js";

describe("@ggbi/omics v6.0.0 engines", () => {
  describe("computePhyloTree", () => {
    it("computes rectangular coordinates, branch distances, and internal y averages", () => {
      const res = computePhyloTree(
        [
          { parent: "root", child: "A", length: 2, group: "clade1" },
          { parent: "root", child: "B", length: 1, group: "clade2" },
          { parent: "B", child: "B1", length: 3, group: "clade2" },
          { parent: "B", child: "B2", length: 1, group: "clade2" }
        ],
        { layout: "rectangular" }
      );

      expect(res.layout).toBe("rectangular");
      expect(res.nLeaves).toBe(3);
      expect(res.maxDepth).toBe(4);

      const byId = new Map(res.nodes.map((n) => [n.id, n]));
      expect(byId.get("root")?.isRoot).toBe(true);
      expect(byId.get("root")?.branchDistance).toBe(0);
      expect(byId.get("root")?.x).toBe(0);

      // Leaves sorted lexicographically: A (0), B1 (1), B2 (2)
      expect(byId.get("A")?.leafOrder).toBe(0);
      expect(byId.get("B1")?.leafOrder).toBe(1);
      expect(byId.get("B2")?.leafOrder).toBe(2);
      expect(byId.get("B")?.leafOrder).toBeCloseTo(1.5, 10);
      expect(byId.get("root")?.leafOrder).toBeCloseTo(0.75, 10);

      expect(byId.get("A")?.x).toBeCloseTo(0.5, 10);
      expect(byId.get("B1")?.x).toBeCloseTo(1, 10);
      expect(byId.get("B2")?.x).toBeCloseTo(0.5, 10);
      expect(byId.get("B")?.y).toBeCloseTo(
        (byId.get("B1")!.y + byId.get("B2")!.y) / 2,
        10
      );

      for (const n of res.nodes) {
        expect(n.x).toBeGreaterThanOrEqual(0);
        expect(n.x).toBeLessThanOrEqual(1);
        expect(n.y).toBeGreaterThanOrEqual(0);
        expect(n.y).toBeLessThanOrEqual(1);
        expect(n.inCycle).toBe(false);
      }
      expect(res.links.every((l) => !l.isBackEdge)).toBe(true);
    });

    it("computes normalized radial coordinates within [0, 1]", () => {
      const res = computePhyloTree(
        [
          { parent: "R", child: "T1", length: 1 },
          { parent: "R", child: "T2", length: 1 },
          { parent: "R", child: "T3", length: 1 },
          { parent: "R", child: "T4", length: 1 }
        ],
        { layout: "radial" }
      );

      expect(res.layout).toBe("radial");
      expect(res.nLeaves).toBe(4);
      const byId = new Map(res.nodes.map((n) => [n.id, n]));
      expect(byId.get("R")?.radius).toBe(0);
      expect(byId.get("R")?.rx).toBeCloseTo(0.5, 10);
      expect(byId.get("R")?.ry).toBeCloseTo(0.5, 10);

      // 4 leaves at angles 0, PI/2, PI, 3*PI/2 with radius 1
      expect(byId.get("T1")?.angle).toBeCloseTo(0, 10);
      expect(byId.get("T1")?.rx).toBeCloseTo(1, 10);
      expect(byId.get("T1")?.ry).toBeCloseTo(0.5, 10);

      expect(byId.get("T2")?.angle).toBeCloseTo(Math.PI / 2, 10);
      expect(byId.get("T2")?.rx).toBeCloseTo(0.5, 10);
      expect(byId.get("T2")?.ry).toBeCloseTo(1, 10);

      expect(byId.get("T3")?.angle).toBeCloseTo(Math.PI, 10);
      expect(byId.get("T3")?.rx).toBeCloseTo(0, 10);
      expect(byId.get("T3")?.ry).toBeCloseTo(0.5, 10);

      expect(byId.get("T4")?.angle).toBeCloseTo((3 * Math.PI) / 2, 10);
      expect(byId.get("T4")?.rx).toBeCloseTo(0.5, 10);
      expect(byId.get("T4")?.ry).toBeCloseTo(0, 10);

      for (const n of res.nodes) {
        expect(n.radius).toBeGreaterThanOrEqual(0);
        expect(n.radius).toBeLessThanOrEqual(1);
        expect(n.rx).toBeGreaterThanOrEqual(0);
        expect(n.rx).toBeLessThanOrEqual(1);
        expect(n.ry).toBeGreaterThanOrEqual(0);
        expect(n.ry).toBeLessThanOrEqual(1);
      }
    });

    it("handles pure cycles, self-loops, and empty inputs safely", () => {
      const empty = computePhyloTree([]);
      expect(empty).toEqual({
        nodes: [],
        links: [],
        nLeaves: 0,
        maxDepth: 0,
        layout: "rectangular"
      });

      const cyclic = computePhyloTree([
        { parent: "A", child: "B", length: 1 },
        { parent: "B", child: "C", length: 1 },
        { parent: "C", child: "A", length: 1 },
        { parent: "B", child: "B", length: 1 }
      ]);

      expect(cyclic.nodes).toHaveLength(3);
      expect(cyclic.nLeaves).toBe(1);
      expect(cyclic.links.filter((l) => l.isBackEdge)).toHaveLength(2);
      expect(cyclic.nodes.every((n) => n.inCycle)).toBe(true);
      for (const n of cyclic.nodes) {
        expect(Number.isFinite(n.x)).toBe(true);
        expect(Number.isFinite(n.y)).toBe(true);
        expect(Number.isFinite(n.rx)).toBe(true);
        expect(Number.isFinite(n.ry)).toBe(true);
      }
    });
  });

  describe("computeScrnaDotplot", () => {
    it("computes % expressing from >0 counts when omitted and z-score mean 0 per gene", () => {
      const res = computeScrnaDotplot([
        // Gene TP53 across 3 clusters
        { gene: "TP53", cluster: "C2", expression: 0 },
        { gene: "TP53", cluster: "C2", expression: 2 },
        { gene: "TP53", cluster: "C2", expression: 4 },
        { gene: "TP53", cluster: "C2", expression: 6 },
        { gene: "TP53", cluster: "C1", expression: 0 },
        { gene: "TP53", cluster: "C1", expression: 0 },
        { gene: "TP53", cluster: "C3", expression: 8 },
        { gene: "TP53", cluster: "C3", expression: 10 },
        // Gene CD3D with explicit pctExpressing
        { gene: "CD3D", cluster: "C1", expression: 5, pctExpressing: 80 },
        { gene: "CD3D", cluster: "C2", expression: 1, pctExpressing: 20 },
        { gene: "CD3D", cluster: "C3", expression: 1, pctExpressing: 10 }
      ]);

      expect(res.genes).toEqual(["CD3D", "TP53"]);
      expect(res.clusters).toEqual(["C1", "C2", "C3"]);
      expect(res.minExpr).toBe(0);
      expect(res.maxExpr).toBe(9);
      expect(res.maxPct).toBe(100);

      const tp53C1 = res.cells.find((c) => c.gene === "TP53" && c.cluster === "C1")!;
      const tp53C2 = res.cells.find((c) => c.gene === "TP53" && c.cluster === "C2")!;
      const tp53C3 = res.cells.find((c) => c.gene === "TP53" && c.cluster === "C3")!;
      expect(tp53C1.pctExpressing).toBeCloseTo(0, 10);
      expect(tp53C2.pctExpressing).toBeCloseTo(75, 10); // 3 of 4 > 0
      expect(tp53C2.meanExpr).toBeCloseTo(3, 10);
      expect(tp53C3.pctExpressing).toBeCloseTo(100, 10);

      const cd3dC1 = res.cells.find((c) => c.gene === "CD3D" && c.cluster === "C1")!;
      expect(cd3dC1.pctExpressing).toBeCloseTo(80, 10);

      // Z-score mean per gene must be 0
      for (const gene of res.genes) {
        const gCells = res.cells.filter((c) => c.gene === gene);
        const zMean = gCells.reduce((acc, c) => acc + c.zScore, 0) / gCells.length;
        expect(Math.abs(zMean)).toBeLessThan(1e-10);
      }
    });

    it("handles constant expression and empty inputs", () => {
      expect(computeScrnaDotplot([])).toEqual({
        genes: [],
        clusters: [],
        cells: [],
        minExpr: 0,
        maxExpr: 0,
        maxPct: 0
      });

      const constant = computeScrnaDotplot([
        { gene: "ACTB", cluster: "A", expression: 3 },
        { gene: "ACTB", cluster: "B", expression: 3 }
      ]);
      expect(constant.cells.every((c) => c.zScore === 0)).toBe(true);
      expect(constant.cells.every((c) => c.pctExpressing === 100)).toBe(true);
    });
  });
});
