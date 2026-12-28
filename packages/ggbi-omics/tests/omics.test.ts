import { describe, expect, it } from "vitest";
import {
  CHI_SQ_1_MEDIAN,
  MIN_P_VALUE,
  OMICS_MODULE_VERSION,
  computeChordLayout,
  computeGseaRunningScore,
  computeMaPlotStats,
  computeManhattanAndQq,
  computeOncoPrint,
  normalizeChromosome,
  probit
} from "../src/index.js";

describe("@ggbi/omics", () => {
  it("exports version", () => {
    expect(OMICS_MODULE_VERSION).toBe("0.1.0");
  });

  describe("normalizeChromosome & probit", () => {
    it("normalizes canonical human chromosomes and ranks 1..25", () => {
      expect(normalizeChromosome("chr1")).toEqual({ label: "1", rank: 1 });
      expect(normalizeChromosome("1")).toEqual({ label: "1", rank: 1 });
      expect(normalizeChromosome("CHR22")).toEqual({ label: "22", rank: 22 });
      expect(normalizeChromosome(10)).toEqual({ label: "10", rank: 10 });
      expect(normalizeChromosome("02")).toEqual({ label: "2", rank: 2 });
      expect(normalizeChromosome("X")).toEqual({ label: "X", rank: 23 });
      expect(normalizeChromosome("chrx")).toEqual({ label: "X", rank: 23 });
      expect(normalizeChromosome("Y")).toEqual({ label: "Y", rank: 24 });
      expect(normalizeChromosome("chrY")).toEqual({ label: "Y", rank: 24 });
      expect(normalizeChromosome("MT")).toEqual({ label: "MT", rank: 25 });
      expect(normalizeChromosome("M")).toEqual({ label: "MT", rank: 25 });
      expect(normalizeChromosome("chrM")).toEqual({ label: "MT", rank: 25 });
      expect(normalizeChromosome("chrUn").rank).toBe(26);
    });

    it("computes accurate inverse normal quantiles via probit", () => {
      expect(probit(0.5)).toBeCloseTo(0, 10);
      expect(probit(0.75)).toBeCloseTo(Math.sqrt(CHI_SQ_1_MEDIAN), 8);
      expect(probit(0.25)).toBeCloseTo(-Math.sqrt(CHI_SQ_1_MEDIAN), 8);
      expect(probit(0.975)).toBeCloseTo(1.959963984540054, 7);
      expect(probit(0.025)).toBeCloseTo(-1.959963984540054, 7);
      expect(probit(1e-300)).toBeLessThan(-35);
      expect(Number.isNaN(probit(Number.NaN))).toBe(true);
    });
  });

  describe("computeManhattanAndQq", () => {
    it("orders chromosomes canonically with exact cumulative offsets and hit classes", () => {
      const res = computeManhattanAndQq(
        [
          { chr: "MT", pos: 100, pValue: 0.5, label: "mt1" },
          { chr: "chr2", pos: 200, pValue: 1e-6, label: "sugg" },
          { chr: "chr10", pos: 50, pValue: 1e-9, label: "gws" },
          { chr: "1", pos: 300, pValue: 0.1 },
          { chr: "chr1", pos: 100, pValue: 0.2 },
          { chr: "X", pos: 400, pValue: 5e-8, label: "edgeGws" },
          { chr: "chrY", pos: 150, pValue: 1e-5, label: "edgeSugg" }
        ],
        { chrGap: 100 }
      );

      expect(res.chromosomes.map((c) => c.chr)).toEqual(["1", "2", "10", "X", "Y", "MT"]);
      expect(res.chromosomes.map((c) => c.bandIndex)).toEqual([0, 1, 0, 1, 0, 1]);

      // Exact cumulative spans:
      // chr1: start=0, end=300, mid=150
      // chr2: start=400, end=600, mid=500
      // chr10: start=700, end=750, mid=725
      // X: start=850, end=1250, mid=1050
      // Y: start=1350, end=1500, mid=1425
      // MT: start=1600, end=1700, mid=1650
      expect(res.chromosomes[0]).toMatchObject({ start: 0, end: 300, midpoint: 150, count: 2 });
      expect(res.chromosomes[1]).toMatchObject({ start: 400, end: 600, midpoint: 500, count: 1 });
      expect(res.chromosomes[2]).toMatchObject({ start: 700, end: 750, midpoint: 725, count: 1 });
      expect(res.chromosomes[3]).toMatchObject({ start: 850, end: 1250, midpoint: 1050, count: 1 });
      expect(res.chromosomes[4]).toMatchObject({ start: 1350, end: 1500, midpoint: 1425, count: 1 });
      expect(res.chromosomes[5]).toMatchObject({ start: 1600, end: 1700, midpoint: 1650, count: 1 });
      expect(res.totalLength).toBe(1700);

      const byLabel = new Map(res.points.filter((p) => p.label).map((p) => [p.label!, p]));
      expect(byLabel.get("gws")?.cumulativePos).toBe(750);
      expect(byLabel.get("gws")?.hitClass).toBe("genome_wide");
      expect(byLabel.get("edgeGws")?.hitClass).toBe("genome_wide");
      expect(byLabel.get("sugg")?.hitClass).toBe("suggestive");
      expect(byLabel.get("edgeSugg")?.hitClass).toBe("suggestive");
      expect(byLabel.get("mt1")?.hitClass).toBe("ns");
      expect(res.genomeWideCount).toBe(2);
      expect(res.suggestiveCount).toBe(2);
    });

    it("computes lambdaGC ~ 1.0 for uniform p-values and > 1.0 for inflated p-values", () => {
      const n = 1000;
      const uniform = Array.from({ length: n }, (_, i) => ({
        chr: (i % 22) + 1,
        pos: (i + 1) * 10,
        pValue: (i + 0.5) / n
      }));
      const uRes = computeManhattanAndQq(uniform);
      expect(uRes.lambdaGC).toBeCloseTo(1.0, 2);

      // Inflated p-values (systematically smaller than uniform via p^2).
      const inflated = Array.from({ length: n }, (_, i) => {
        const u = (i + 0.5) / n;
        return {
          chr: (i % 22) + 1,
          pos: (i + 1) * 10,
          pValue: u * u
        };
      });
      const iRes = computeManhattanAndQq(inflated);
      expect(iRes.lambdaGC).toBeGreaterThan(2.0);
    });

    it("caps Q-Q output deterministically above 2000 points while retaining top hits", () => {
      const n = 3500;
      const variants = Array.from({ length: n }, (_, i) => ({
        chr: (i % 22) + 1,
        pos: i * 100,
        pValue: i === 0 ? 1e-12 : (i + 0.5) / n,
        label: i === 0 ? "topHit" : undefined
      }));
      const r1 = computeManhattanAndQq(variants);
      const r2 = computeManhattanAndQq(variants);

      expect(r1.totalVariants).toBe(n);
      expect(r1.qq.length).toBe(2000);
      expect(r1.qq[0].label).toBe("topHit");
      expect(r1.qq[0].observedNegLog10).toBeCloseTo(12, 8);
      expect(r1.qq).toEqual(r2.qq);
      expect(r1.lambdaGC).toBeCloseTo(1.0, 2);
    });

    it("handles empty, single-row, and extreme p=0/p=1/NaN edge cases", () => {
      const empty = computeManhattanAndQq([]);
      expect(empty.points).toEqual([]);
      expect(empty.chromosomes).toEqual([]);
      expect(empty.qq).toEqual([]);
      expect(Number.isNaN(empty.lambdaGC)).toBe(true);

      const single = computeManhattanAndQq([{ chr: "chr1", pos: 100, pValue: 0, label: "zero" }]);
      expect(single.points).toHaveLength(1);
      expect(single.points[0].clampedPValue).toBe(MIN_P_VALUE);
      expect(single.points[0].negLog10P).toBeCloseTo(300, 8);
      expect(single.points[0].hitClass).toBe("genome_wide");
      expect(Number.isFinite(single.lambdaGC)).toBe(true);

      const extreme = computeManhattanAndQq([
        { chr: "1", pos: 1, pValue: 0 },
        { chr: "1", pos: 2, pValue: 1 },
        { chr: "1", pos: 3, pValue: Number.NaN },
        { chr: "1", pos: Number.POSITIVE_INFINITY, pValue: 0.5 }
      ]);
      expect(extreme.totalVariants).toBe(2);
      expect(extreme.points[0].negLog10P).toBeCloseTo(300, 8);
      expect(extreme.points[1].negLog10P).toBeCloseTo(0, 8);
    });
  });

  describe("computeOncoPrint", () => {
    it("performs mutual-exclusivity memo-sort staircase ordering and splits multi-alterations", () => {
      const res = computeOncoPrint([
        { gene: "TP53", sample: "S3", alteration: "MUT; DEL" },
        { gene: "TP53", sample: "S1", alteration: "MUT,AMP;MUT" },
        { gene: "TP53", sample: "S2", alteration: "MUT" },
        { gene: "KRAS", sample: "S2", alteration: "MUT" },
        { gene: "KRAS", sample: "S4", alteration: "AMP" },
        { gene: "EGFR", sample: "S5", alteration: "AMP" },
        { gene: "EGFR", sample: "S6", alteration: "" } // unaltered sample registered
      ]);

      // Frequencies across 6 samples: TP53=3 (50%), KRAS=2 (33.33%), EGFR=1 (16.67%)
      expect(res.genes).toEqual(["TP53", "KRAS", "EGFR"]);
      expect(res.geneStats[0].alteredCount).toBe(3);
      expect(res.geneStats[0].alteredPct).toBeCloseTo(50, 6);
      expect(res.geneStats[0].alterationCounts).toEqual({ MUT: 3, DEL: 1, AMP: 1 });

      // Memo-sort binary profiles across [TP53, KRAS, EGFR]:
      // S2: [1,1,0], S1: [1,0,0], S3: [1,0,0], S4: [0,1,0], S5: [0,0,1], S6: [0,0,0]
      expect(res.samples).toEqual(["S2", "S1", "S3", "S4", "S5", "S6"]);

      const sampleById = new Map(res.sampleStats.map((s) => [s.sample, s]));
      expect(sampleById.get("S1")).toMatchObject({
        alteredGeneCount: 1,
        totalAlterationCount: 2,
        alterationCounts: { MUT: 1, AMP: 1 }
      });
      expect(sampleById.get("S2")).toMatchObject({
        alteredGeneCount: 2,
        totalAlterationCount: 2
      });
      expect(sampleById.get("S6")).toMatchObject({
        alteredGeneCount: 0,
        totalAlterationCount: 0
      });
      expect(res.alterationTypes).toEqual(["AMP", "DEL", "MUT"]);
      // Check cell deduplication on TP53/S1.
      const cell = res.cells.find((c) => c.gene === "TP53" && c.sample === "S1");
      expect(cell?.alterations).toEqual(["MUT", "AMP"]);
    });

    it("handles empty and single-row OncoPrint inputs", () => {
      const empty = computeOncoPrint([]);
      expect(empty.genes).toEqual([]);
      expect(empty.samples).toEqual([]);
      expect(empty.cells).toEqual([]);
      expect(empty.matrix).toEqual([]);

      const single = computeOncoPrint([{ gene: "BRAF", sample: "P1", alteration: "MUT" }]);
      expect(single.totalGenes).toBe(1);
      expect(single.totalSamples).toBe(1);
      expect(single.geneStats[0].alteredPct).toBe(100);
    });
  });

  describe("computeGseaRunningScore", () => {
    it("starts at 0, ends at 0 (< 1e-10), and identifies positive leading edge", () => {
      // Deliberately unsorted input to verify descending sort.
      const ranked = [
        { label: "m1", metric: -3, isHit: false },
        { label: "h2", metric: 4, isHit: true },
        { label: "h1", metric: 6, isHit: true },
        { label: "m2", metric: 1, isHit: false },
        { label: "m3", metric: 0, isHit: false },
        { label: "m4", metric: -1, isHit: false },
        { label: "h3", metric: -2, isHit: true },
        { label: "m5", metric: -4, isHit: false }
      ];

      const res = computeGseaRunningScore(ranked, { weightExp: 1 });
      expect(res.curve.length).toBe(ranked.length + 1);
      expect(res.curve[0].es).toBe(0);
      expect(Math.abs(res.curve[res.curve.length - 1].es)).toBeLessThan(1e-10);
      expect(res.enrichmentScore).toBeGreaterThan(0);
      expect(res.maxIndex).toBe(1); // h1 (idx 0), h2 (idx 1) peak before misses
      expect(res.leadingEdge.map((x) => x.label)).toEqual(["h1", "h2"]);
      expect(res.hitIndices).toEqual([0, 1, 5]);
      expect(res.esRatio).toBeGreaterThan(0);
      expect(res.esRatio).toBeLessThanOrEqual(1);
    });

    it("identifies negative enrichment score and trailing leading edge", () => {
      const ranked = [
        { label: "m1", metric: 5, isHit: false },
        { label: "m2", metric: 3, isHit: false },
        { label: "m3", metric: 1, isHit: false },
        { label: "h1", metric: -2, isHit: true },
        { label: "h2", metric: -5, isHit: true }
      ];

      const res = computeGseaRunningScore(ranked, { weightExp: 2 });
      expect(res.curve[0].es).toBe(0);
      expect(Math.abs(res.curve[res.curve.length - 1].es)).toBeLessThan(1e-10);
      expect(res.enrichmentScore).toBeLessThan(0);
      expect(res.leadingEdge.map((x) => x.label)).toEqual(["h1", "h2"]);
      expect(res.esRatio).toBeLessThan(0);
    });

    it("handles empty, all-hits, no-hits, and zero-metric hits cleanly", () => {
      expect(computeGseaRunningScore([]).enrichmentScore).toBe(0);
      expect(
        computeGseaRunningScore([{ label: "a", metric: 1, isHit: true }]).enrichmentScore
      ).toBe(0);
      expect(
        computeGseaRunningScore([{ label: "a", metric: 1, isHit: false }]).enrichmentScore
      ).toBe(0);

      const zeroMetric = computeGseaRunningScore([
        { label: "a", metric: 0, isHit: true },
        { label: "b", metric: 0, isHit: false }
      ]);
      expect(zeroMetric.curve[0].es).toBe(0);
      expect(Math.abs(zeroMetric.curve[zeroMetric.curve.length - 1].es)).toBeLessThan(1e-10);
    });
  });

  describe("computeMaPlotStats", () => {
    it("classifies up, down, ns points and handles raw vs log2 scales", () => {
      const raw = computeMaPlotStats(
        [
          { label: "upGene", baseMean: 16, log2Fc: 2, pValue: 0.01 },
          { label: "downGene", baseMean: 64, log2Fc: -1.5, pValue: 0.05 },
          { label: "highP", baseMean: 16, log2Fc: 3, pValue: 0.2 },
          { label: "lowFc", baseMean: 16, log2Fc: 0.5, pValue: 0.001 },
          { label: "zeroMean", baseMean: 0, log2Fc: 1.2 } // no pValue => FC only
        ],
        { logScale: "auto", fcThreshold: 1, pThreshold: 0.05 }
      );

      expect(raw.resolvedLogScale).toBe("raw");
      expect(raw.points[0].a).toBeCloseTo(4, 8);
      expect(raw.points[0].status).toBe("up");
      expect(raw.points[1].a).toBeCloseTo(6, 8);
      expect(raw.points[1].status).toBe("down");
      expect(raw.points[2].status).toBe("ns");
      expect(raw.points[3].status).toBe("ns");
      expect(raw.points[4].a).toBeCloseTo(Math.log2(1e-6), 8);
      expect(raw.points[4].status).toBe("up");
      expect(raw.upCount).toBe(2);
      expect(raw.downCount).toBe(1);
      expect(raw.nsCount).toBe(2);

      // Auto-detects log2 when negative values appear.
      const autoLog2 = computeMaPlotStats([
        { baseMean: -2, log2Fc: 1.1 },
        { baseMean: 5, log2Fc: 0 }
      ]);
      expect(autoLog2.resolvedLogScale).toBe("log2");
      expect(autoLog2.points[0].a).toBe(-2);
      expect(autoLog2.points[1].a).toBe(5);
    });

    it("handles empty input", () => {
      const res = computeMaPlotStats([]);
      expect(res.points).toEqual([]);
      expect(res.totalCount).toBe(0);
    });
  });

  describe("computeChordLayout", () => {
    it("computes outer arcs summing cleanly to 2*PI and matching chord spans", () => {
      const res = computeChordLayout(
        [
          { source: "A", target: "B", value: 10 },
          { source: "B", target: "C", value: 5 },
          { source: "C", target: "A", value: 15 },
          { source: "A", target: "B", value: 5 }, // duplicate aggregated => 15
          { source: "A", target: "A", value: 5 }, // self-loop
          { source: "B", target: "C", value: 0 }, // filtered
          { source: "B", target: "C", value: -3 } // filtered
        ],
        { padAngle: 0.05 }
      );

      expect(res.nodes.map((n) => n.id)).toEqual(["A", "B", "C"]);
      const totalArcWithPad = res.nodes.reduce(
        (acc, node) => acc + (node.endAngle - node.startAngle) + res.padAngle,
        0
      );
      expect(totalArcWithPad).toBeCloseTo(2 * Math.PI, 10);

      // Verify chord ribbons have exact matching source/target widths and no gap inside each node.
      const usedPerNode = new Map<string, number>();
      for (const c of res.chords) {
        const sSpan = c.sEnd - c.sStart;
        const tSpan = c.tEnd - c.tStart;
        expect(sSpan).toBeCloseTo(tSpan, 10);
        if (c.isSelfLoop) {
          expect(c.sStart).toBeCloseTo(c.tStart, 10);
          usedPerNode.set(c.source, (usedPerNode.get(c.source) ?? 0) + sSpan);
        } else {
          usedPerNode.set(c.source, (usedPerNode.get(c.source) ?? 0) + sSpan);
          usedPerNode.set(c.target, (usedPerNode.get(c.target) ?? 0) + tSpan);
        }
      }
      for (const node of res.nodes) {
        expect(usedPerNode.get(node.id)).toBeCloseTo(node.endAngle - node.startAngle, 10);
      }

      // Duplicate A->B link should be summed to 15.
      const ab = res.chords.find((c) => c.source === "A" && c.target === "B");
      expect(ab?.value).toBe(15);
    });

    it("handles empty, all-filtered, and single self-loop edge cases", () => {
      expect(computeChordLayout([])).toEqual({
        nodes: [],
        chords: [],
        totalWeight: 0,
        padAngle: 0
      });
      expect(
        computeChordLayout([
          { source: "A", target: "B", value: 0 },
          { source: "A", target: "B", value: -1 }
        ]).nodes
      ).toEqual([]);

      const single = computeChordLayout([{ source: "A", target: "A", value: 42 }]);
      expect(single.nodes).toHaveLength(1);
      expect(single.padAngle).toBe(0);
      expect(single.nodes[0].endAngle - single.nodes[0].startAngle).toBeCloseTo(2 * Math.PI, 10);
      expect(single.chords[0].isSelfLoop).toBe(true);
    });
  });
});
