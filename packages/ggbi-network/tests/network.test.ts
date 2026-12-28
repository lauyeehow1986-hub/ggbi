import { describe, expect, it } from "vitest";
import {
  ASEAN_10_HEX,
  EU_27_HEX,
  NETWORK_MODULE_VERSION,
  SG_AREAS_HEX,
  UK_REGIONS_HEX,
  US_STATES_HEX,
  WORLD_ISO_HEX,
  WORLD_REGIONS_HEX,
  computeAcfPacf,
  computeCausalDag,
  computeCohortRetention,
  computeHexCartogram,
  computeMarimekko,
  computeNetworkGraph,
  computeStlDecomposition
} from "../src/index.js";

function seededNoise(seed: number, count: number): number[] {
  let state = seed >>> 0;
  const next = () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  // Box-Muller transform for standard normal samples (deterministic)
  const out: number[] = [];
  while (out.length < count) {
    const u1 = Math.max(1e-12, next());
    const u2 = next();
    const z = Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2);
    out.push(z);
  }
  return out;
}

describe("@ggbi/network module version", () => {
  it("exports NETWORK_MODULE_VERSION", () => {
    expect(NETWORK_MODULE_VERSION).toBe("0.1.0");
  });
});

describe("computeNetworkGraph", () => {
  it("produces identical coordinates and communities across repeated force-layout runs", () => {
    const edges = [
      { source: "A", target: "B", weight: 2, sourceGroup: "G1", targetGroup: "G1" },
      { source: "B", target: "C", weight: 1 },
      { source: "C", target: "A", weight: 3 },
      { source: "C", target: "D", weight: 0.5 },
      { source: "D", target: "E", weight: 2 },
      { source: "E", target: "F", weight: 2 },
      { source: "F", target: "D", weight: 2 }
    ];

    const run1 = computeNetworkGraph(edges, { layout: "force", seed: 12345, iterations: 120 });
    const run2 = computeNetworkGraph(edges, { layout: "force", seed: 12345, iterations: 120 });

    expect(run1.nodes.length).toBe(6);
    expect(run1.nodes.map((n) => [n.id, n.x, n.y, n.community, n.betweenness])).toEqual(
      run2.nodes.map((n) => [n.id, n.x, n.y, n.community, n.betweenness])
    );

    for (const node of run1.nodes) {
      expect(node.x).toBeGreaterThanOrEqual(0);
      expect(node.x).toBeLessThanOrEqual(1);
      expect(node.y).toBeGreaterThanOrEqual(0);
      expect(node.y).toBeLessThanOrEqual(1);
    }
  });

  it("computes Brandes betweenness centrality on a star graph (center > leaves)", () => {
    const starEdges = [
      { source: "Center", target: "L1", weight: 1 },
      { source: "Center", target: "L2", weight: 1 },
      { source: "Center", target: "L3", weight: 1 },
      { source: "Center", target: "L4", weight: 1 },
      { source: "Center", target: "L5", weight: 1 }
    ];

    const result = computeNetworkGraph(starEdges, { layout: "circular" });
    const center = result.nodes.find((n) => n.id === "Center");
    const leaves = result.nodes.filter((n) => n.id !== "Center");

    expect(center).toBeDefined();
    expect(center!.degree).toBe(5);
    expect(center!.weightedDegree).toBe(5);
    expect(center!.betweenness).toBeCloseTo(1.0, 10);

    for (const leaf of leaves) {
      expect(leaf.degree).toBe(1);
      expect(leaf.betweenness).toBeCloseTo(0.0, 10);
      expect(center!.betweenness).toBeGreaterThan(leaf.betweenness);
      expect(leaf.x).toBeGreaterThanOrEqual(0);
      expect(leaf.x).toBeLessThanOrEqual(1);
      expect(leaf.y).toBeGreaterThanOrEqual(0);
      expect(leaf.y).toBeLessThanOrEqual(1);
    }
  });

  it("detects communities on two weakly linked cliques", () => {
    const edges = [
      { source: "A1", target: "A2", weight: 5 },
      { source: "A2", target: "A3", weight: 5 },
      { source: "A3", target: "A1", weight: 5 },
      { source: "A1", target: "A4", weight: 5 },
      { source: "A2", target: "A4", weight: 5 },
      { source: "A3", target: "A4", weight: 5 },
      { source: "B1", target: "B2", weight: 5 },
      { source: "B2", target: "B3", weight: 5 },
      { source: "B3", target: "B1", weight: 5 },
      { source: "B1", target: "B4", weight: 5 },
      { source: "B2", target: "B4", weight: 5 },
      { source: "B3", target: "B4", weight: 5 },
      { source: "A4", target: "B1", weight: 0.2 }
    ];

    const res = computeNetworkGraph(edges, { seed: 7 });
    const byId = new Map(res.nodes.map((n) => [n.id, n]));
    expect(res.communityCount).toBe(2);
    expect(byId.get("A1")!.community).toBe(byId.get("A2")!.community);
    expect(byId.get("A2")!.community).toBe(byId.get("A3")!.community);
    expect(byId.get("B1")!.community).toBe(byId.get("B2")!.community);
    expect(byId.get("B2")!.community).toBe(byId.get("B3")!.community);
    expect(byId.get("A1")!.community).not.toBe(byId.get("B1")!.community);
  });

  it("handles empty inputs and filters invalid weights cleanly", () => {
    const empty = computeNetworkGraph([]);
    expect(empty.nodes).toEqual([]);
    expect(empty.edges).toEqual([]);
    expect(empty.density).toBe(0);

    const filtered = computeNetworkGraph([
      { source: "A", target: "B", weight: Number.NaN },
      { source: "A", target: "C", weight: -2 },
      { source: "A", target: "D", weight: 0 }
    ]);
    expect(filtered.nodes).toEqual([]);
  });
});

describe("computeCausalDag", () => {
  it("detects confounder, exposure, and outcome in a triangle DAG", () => {
    const res = computeCausalDag(
      [
        { source: "Age", target: "Treatment" },
        { source: "Age", target: "Recovery" },
        { source: "Treatment", target: "Recovery" }
      ],
      { exposure: "Treatment", outcome: "Recovery" }
    );

    const byId = new Map(res.nodes.map((n) => [n.id, n]));
    expect(res.hasCycle).toBe(false);
    expect(byId.get("Age")!.role).toBe("confounder");
    expect(byId.get("Treatment")!.role).toBe("exposure");
    expect(byId.get("Recovery")!.role).toBe("outcome");
    expect(byId.get("Age")!.layer).toBe(0);
    expect(byId.get("Treatment")!.layer).toBe(1);
    expect(byId.get("Recovery")!.layer).toBe(2);
  });

  it("auto-infers confounder, mediator, and unshielded collider without explicit options", () => {
    // Mediator chain
    const chain = computeCausalDag([
      { source: "X", target: "M" },
      { source: "M", target: "Y" }
    ]);
    const chainRoles = new Map(chain.nodes.map((n) => [n.id, n.role]));
    expect(chainRoles.get("X")).toBe("exposure");
    expect(chainRoles.get("M")).toBe("mediator");
    expect(chainRoles.get("Y")).toBe("outcome");

    // Unshielded collider V-structure
    const collider = computeCausalDag([
      { source: "Gene", target: "Hospital" },
      { source: "Smoking", target: "Hospital" }
    ]);
    const colRoles = new Map(collider.nodes.map((n) => [n.id, n.role]));
    expect(colRoles.get("Hospital")).toBe("collider");

    // Triangle confounder without opts: Recovery has linked parents so it stays outcome
    const tri = computeCausalDag([
      { source: "Z", target: "X" },
      { source: "Z", target: "Y" },
      { source: "X", target: "Y" }
    ]);
    const triRoles = new Map(tri.nodes.map((n) => [n.id, n.role]));
    expect(triRoles.get("Z")).toBe("confounder");
    expect(triRoles.get("Y")).toBe("outcome");
  });

  it("detects cycles safely without hanging and returns valid normalized coordinates", () => {
    const cyclic = computeCausalDag([
      { source: "A", target: "B" },
      { source: "B", target: "C" },
      { source: "C", target: "A" },
      { source: "C", target: "D" }
    ]);

    expect(cyclic.hasCycle).toBe(true);
    expect(cyclic.edges.some((e) => e.isBackEdge)).toBe(true);
    expect(cyclic.topologicalOrder.length).toBe(4);
    for (const node of cyclic.nodes) {
      expect(node.x).toBeGreaterThanOrEqual(0);
      expect(node.x).toBeLessThanOrEqual(1);
      expect(node.y).toBeGreaterThanOrEqual(0);
      expect(node.y).toBeLessThanOrEqual(1);
    }
  });
});

describe("computeMarimekko", () => {
  it("filters non-positive/NaN values and guarantees total area === 1.0", () => {
    const res = computeMarimekko([
      { column: "APAC", segment: "Enterprise", value: 120 },
      { column: "APAC", segment: "SMB", value: 80 },
      { column: "EMEA", segment: "Enterprise", value: 150 },
      { column: "EMEA", segment: "SMB", value: 50 },
      { column: "AMER", segment: "Enterprise", value: 200 },
      { column: "AMER", segment: "Consumer", value: 100 },
      { column: "AMER", segment: "SMB", value: 0 },
      { column: "EMEA", segment: "Consumer", value: -15 },
      { column: "APAC", segment: "Consumer", value: Number.NaN }
    ]);

    expect(res.filteredOutCount).toBe(3);
    expect(res.grandTotal).toBe(700);
    expect(Math.abs(res.totalArea - 1.0)).toBeLessThan(1e-10);
    expect(res.columns[0].x0).toBe(0);
    expect(res.columns[res.columns.length - 1].x1).toBe(1);

    let areaCheck = 0;
    for (const col of res.columns) {
      expect(col.segments[0].y0).toBe(0);
      expect(col.segments[col.segments.length - 1].y1).toBe(1);
      for (const seg of col.segments) {
        areaCheck += seg.areaShare;
      }
    }
    expect(Math.abs(areaCheck - 1.0)).toBeLessThan(1e-10);
  });
});

describe("computeStlDecomposition and computeAcfPacf", () => {
  it("satisfies exact additive identity observed = trend + seasonal + remainder (< 1e-10)", () => {
    const n = 48;
    const period = 12;
    const seasonalPattern = [10, 6, 2, -2, -6, -10, -8, -4, 0, 4, 6, 2];
    const series = Array.from({ length: n }, (_, i) => ({
      label: `M${i + 1}`,
      value: 100 + 1.5 * i + seasonalPattern[i % period] + (i % 5 === 0 ? 0.8 : -0.2)
    }));

    const res = computeStlDecomposition(series, { period });
    expect(res.seasonalApplied).toBe(true);
    expect(res.effectivePeriod).toBe(12);
    expect(res.maxIdentityError).toBeLessThan(1e-10);
    expect(res.seasonalStrength).toBeGreaterThan(0.8);
    expect(res.trendStrength).toBeGreaterThan(0.9);

    for (const pt of res.points) {
      const recon = pt.trend + pt.seasonal + pt.remainder;
      expect(Math.abs(pt.observed - recon)).toBeLessThan(1e-10);
    }

    // Seasonal component should be zero-mean over one full period
    const cycleSum = res.points
      .slice(0, period)
      .reduce((acc, p) => acc + p.seasonal, 0);
    expect(Math.abs(cycleSum)).toBeLessThan(1e-10);
  });

  it("auto-clamps period safely for short series", () => {
    const short = [
      { value: 10 },
      { value: 12 },
      { value: 11 },
      { value: 15 },
      { value: 14 },
      { value: 16 }
    ];
    const res = computeStlDecomposition(short, { period: 12 });
    expect(res.effectivePeriod).toBeLessThanOrEqual(3);
    expect(res.maxIdentityError).toBeLessThan(1e-10);
  });

  it("computes ACF[0] === 1, white-noise significance band, and AR(1) PACF spike at lag 1", () => {
    // White noise
    const wn = seededNoise(99, 200);
    const wnRes = computeAcfPacf(wn, 12);
    expect(wnRes.acf[0]).toBe(1);
    expect(wnRes.pacf[0]).toBe(1);
    expect(wnRes.sigBand).toBeCloseTo(1.959963984540054 / Math.sqrt(200), 12);
    const significantWhiteNoise = wnRes.acf
      .slice(1)
      .filter((v) => Math.abs(v) > wnRes.sigBand);
    expect(significantWhiteNoise.length).toBeLessThanOrEqual(2);

    // AR(1) with phi = 0.8
    const eps = seededNoise(2025, 400);
    const ar1 = new Array<number>(400).fill(0);
    ar1[0] = eps[0];
    for (let t = 1; t < 400; t++) {
      ar1[t] = 0.8 * ar1[t - 1] + eps[t];
    }
    const arRes = computeAcfPacf(ar1, 10);
    expect(arRes.acf[0]).toBe(1);
    expect(arRes.pacf[1]).toBeGreaterThan(0.65);
    expect(arRes.pacf[1]).toBeLessThan(0.95);
    // Higher-lag PACF values should collapse near 0 (within ~2 * sigBand)
    for (let k = 2; k <= 8; k++) {
      expect(Math.abs(arRes.pacf[k])).toBeLessThan(arRes.sigBand * 1.5);
    }
  });
});

describe("computeCohortRetention", () => {
  it("builds triangular matrix with base normalization and sample-weighted average curve", () => {
    const res = computeCohortRetention([
      { cohort: "2025-01", period: "M0", value: 100 },
      { cohort: "2025-01", period: "M1", value: 60 },
      { cohort: "2025-01", period: "M2", value: 40 },
      { cohort: "2025-02", period: "M0", value: 300 },
      { cohort: "2025-02", period: "M1", value: 120 },
      { cohort: "2025-03", period: "M0", value: 200 }
    ]);

    expect(res.cohorts).toEqual(["2025-01", "2025-02", "2025-03"]);
    expect(res.periods).toEqual([0, 1, 2]);
    expect(res.overallBaseSize).toBe(600);

    // Triangular nulls
    expect(res.matrix[1][2]).toBeNull();
    expect(res.matrix[2][1]).toBeNull();
    expect(res.matrix[2][2]).toBeNull();

    // Base normalization
    expect(res.matrix[0][0]!.retentionPct).toBeCloseTo(100, 10);
    expect(res.matrix[0][1]!.retentionPct).toBeCloseTo(60, 10);
    expect(res.matrix[1][1]!.retentionPct).toBeCloseTo(40, 10);

    // Sample-weighted M1: (60 + 120) / (100 + 300) * 100 = 45% (NOT simple avg 50%)
    expect(res.averageCurve[0].weightedRetentionPct).toBeCloseTo(100, 10);
    expect(res.averageCurve[1].weightedRetentionPct).toBeCloseTo(45, 10);
    expect(res.averageCurve[2].weightedRetentionPct).toBeCloseTo(40, 10);
    expect(res.averageCurve[2].cohortCount).toBe(1);
  });
});

describe("computeHexCartogram", () => {
  it("contains unique axial coordinates and exact counts for all built-in presets", () => {
    expect(US_STATES_HEX.length).toBe(51);
    expect(SG_AREAS_HEX.length).toBe(28);
    expect(EU_27_HEX.length).toBe(27);
    expect(UK_REGIONS_HEX.length).toBe(12);
    expect(ASEAN_10_HEX.length).toBe(10);
    expect(WORLD_ISO_HEX.length).toBe(45);
    expect(WORLD_REGIONS_HEX.length).toBe(30);

    for (const grid of [
      US_STATES_HEX,
      SG_AREAS_HEX,
      EU_27_HEX,
      UK_REGIONS_HEX,
      ASEAN_10_HEX,
      WORLD_ISO_HEX,
      WORLD_REGIONS_HEX
    ]) {
      const codes = new Set(grid.map((t) => t.code));
      const names = new Set(grid.map((t) => t.name.toLowerCase()));
      const coords = new Set(grid.map((t) => `${t.q},${t.r}`));
      expect(codes.size).toBe(grid.length);
      expect(names.size).toBe(grid.length);
      expect(coords.size).toBe(grid.length);
    }
  });

  it("auto-detects EU-27, UK ITL1, ASEAN-10, and World ISO-2/ISO-3 presets", () => {
    const eu = computeHexCartogram([
      { region: "DE", value: 83 },
      { region: "FR", value: 68 },
      { region: "IT", value: 59 },
      { region: "ES", value: 48 },
      { region: "PL", value: 38 }
    ]);
    expect(eu.preset).toBe("eu_27");
    expect(eu.matchedCount).toBe(5);
    expect(eu.tiles.length).toBe(27);

    const uk = computeHexCartogram([
      { region: "LDN", value: 9.0 },
      { region: "Scotland", value: 5.5 },
      { region: "Wales", value: 3.1 },
      { region: "NW", value: 7.4 }
    ]);
    expect(uk.preset).toBe("uk_regions");
    expect(uk.matchedCount).toBe(4);
    expect(uk.tiles.length).toBe(12);

    const asean = computeHexCartogram([
      { region: "SG", value: 5.9 },
      { region: "MY", value: 34 },
      { region: "ID", value: 277 },
      { region: "TH", value: 71 },
      { region: "VN", value: 99 }
    ]);
    expect(asean.preset).toBe("asean_10");
    expect(asean.matchedCount).toBe(5);
    expect(asean.tiles.length).toBe(10);

    const worldIso = computeHexCartogram(
      [
        { region: "US", value: 335 },
        { region: "GBR", value: 68 },
        { region: "Japan", value: 124 },
        { region: "BR", value: 216 },
        { region: "AU", value: 26 },
        { region: "UAE", value: 9.5 }
      ],
      { preset: "world_iso" }
    );
    expect(worldIso.preset).toBe("world_iso");
    expect(worldIso.matchedCount).toBe(6);
    expect(worldIso.tiles.length).toBe(45);

    const worldIsoAuto = computeHexCartogram([
      { region: "US", value: 335 },
      { region: "BR", value: 216 },
      { region: "JP", value: 124 },
      { region: "ZA", value: 60 },
      { region: "NZ", value: 5 }
    ]);
    expect(worldIsoAuto.preset).toBe("world_iso");
    expect(worldIsoAuto.matchedCount).toBe(5);

    for (const res of [eu, uk, asean, worldIso]) {
      for (const tile of res.tiles) {
        for (const v of tile.vertices) {
          expect(v.x).toBeGreaterThanOrEqual(0);
          expect(v.x).toBeLessThanOrEqual(1);
          expect(v.y).toBeGreaterThanOrEqual(0);
          expect(v.y).toBeLessThanOrEqual(1);
        }
      }
    }
  });

  it("auto-detects US States, SG Planning Areas, and World Regions case-insensitively", () => {
    const us = computeHexCartogram([
      { region: "ca", value: 39 },
      { region: "Texas", value: 30 },
      { region: "ny", value: 19 },
      { region: "dc", value: 0.7 }
    ]);
    expect(us.preset).toBe("us_states");
    expect(us.matchedCount).toBe(4);
    expect(us.tiles.length).toBe(51);
    expect(us.vertexOffsets.length).toBe(6);

    const sg = computeHexCartogram([
      { region: "tampines", value: 260 },
      { region: "Bedok", value: 280 },
      { region: "Jurong West", value: 262 },
      { region: "Punggol", value: 185 }
    ]);
    expect(sg.preset).toBe("sg_areas");
    expect(sg.matchedCount).toBe(4);
    expect(sg.tiles.length).toBe(28);

    const world = computeHexCartogram([
      { region: "sgp", value: 92 },
      { region: "usa", value: 85 },
      { region: "JPN", value: 88 },
      { region: "deu", value: 84 }
    ]);
    expect(world.preset).toBe("world_regions");
    expect(world.matchedCount).toBe(4);
    expect(world.tiles.length).toBe(30);

    // Every tile vertex must stay within [0, 1] x [0, 1]
    for (const res of [us, sg, world]) {
      for (const tile of res.tiles) {
        for (const v of tile.vertices) {
          expect(v.x).toBeGreaterThanOrEqual(0);
          expect(v.x).toBeLessThanOrEqual(1);
          expect(v.y).toBeGreaterThanOrEqual(0);
          expect(v.y).toBeLessThanOrEqual(1);
        }
      }
    }
  });

  it("falls back gracefully to a custom axial hex grid for unknown region labels", () => {
    const custom = computeHexCartogram([
      { region: "District Alpha", value: 10 },
      { region: "District Beta", value: 20 },
      { region: "District Gamma", value: 30 },
      { region: "District Delta", value: 40 },
      { region: "District Epsilon", value: 50 }
    ]);

    expect(custom.preset).toBe("custom");
    expect(custom.matchedCount).toBe(5);
    expect(custom.tiles.length).toBe(5);
    expect(custom.unmatchedRegions).toEqual([]);
  });
});
