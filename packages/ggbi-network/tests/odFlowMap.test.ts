import { describe, expect, it } from "vitest";
import {
  OFFLINE_HUB_COORDS,
  OFFLINE_REGION_POLYGONS,
  computeOdFlowMap
} from "../src/index.js";

describe("odFlowMap (Preset 83)", () => {
  it("resolves offline city, IATA hub codes, and aliases case-insensitively", () => {
    expect(Object.keys(OFFLINE_HUB_COORDS).length).toBeGreaterThanOrEqual(100);
    expect(Object.keys(OFFLINE_REGION_POLYGONS).length).toBeGreaterThanOrEqual(4);

    const res = computeOdFlowMap([
      { origin: "  SIN ", destination: "nyc", flow: 120 },
      { origin: "UK", destination: "SG", flow: 80 },
      { origin: "USA", destination: "HKG", flow: 60 },
      { origin: "FRA", destination: "NRT", flow: 40 }
    ]);

    expect(res.unresolvedHubCount).toBe(0);
    expect(res.arcs).toHaveLength(4);
    expect(res.totalFlow).toBe(300);
    expect(res.polygons.length).toBeGreaterThan(5);

    const sin = res.hubs.find((h) => h.id === "sin")!;
    expect(sin.resolved).toBe(true);
    expect(sin.inBounds).toBe(true);
    expect(sin.lat).toBeCloseTo(1.3644, 3);
    expect(sin.lon).toBeCloseTo(103.9915, 3);
    expect(sin.outflow).toBe(120);

    const nyc = res.hubs.find((h) => h.id === "nyc")!;
    expect(nyc.resolved).toBe(true);
    expect(nyc.lat).toBeCloseTo(40.7128, 3);
    expect(nyc.lon).toBeCloseTo(-74.006, 3);
    expect(nyc.inflow).toBe(120);
    expect(nyc.netFlow).toBe(120);

    const uk = res.hubs.find((h) => h.id === "uk")!;
    expect(uk.resolved).toBe(true);
    expect(uk.lat).toBeCloseTo(55.3781, 3);
  });

  it("separates bidirectional arcs A -> B and B -> A onto opposite sides of the chord", () => {
    const res = computeOdFlowMap(
      [
        { origin: "LHR", destination: "JFK", flow: 500 },
        { origin: "JFK", destination: "LHR", flow: 350 }
      ],
      { width: 900, height: 500 }
    );

    expect(res.arcs).toHaveLength(2);
    const ab = res.arcs.find((a) => a.originId === "lhr")!;
    const ba = res.arcs.find((a) => a.originId === "jfk")!;

    const mx = 0.5 * (ab.x1 + ab.x2);
    const my = 0.5 * (ab.y1 + ab.y2);

    // Control points must be symmetric across the midpoint on opposite sides
    expect(ab.cx - mx).toBeCloseTo(-(ba.cx - mx), 8);
    expect(ab.cy - my).toBeCloseTo(-(ba.cy - my), 8);
    expect(Math.hypot(ab.cx - ba.cx, ab.cy - ba.cy)).toBeGreaterThan(0.05);
  });

  it("places unknown hubs deterministically inside region bounds without collisions", () => {
    const input = [
      { origin: "XyloHubAlpha", destination: "ZetaDepotBeta", flow: 10 },
      { origin: "ZetaDepotBeta", destination: "OmegaNodeGamma", flow: 20 }
    ];
    const r1 = computeOdFlowMap(input, { region: "europe" });
    const r2 = computeOdFlowMap(input, { region: "europe" });

    expect(r1.unresolvedHubCount).toBe(3);
    expect(r1.hubs.every((h) => !h.resolved)).toBe(true);
    expect(r1.hubs.every((h) => h.x >= 0 && h.x <= 1 && h.y >= 0 && h.y <= 1)).toBe(true);

    // Identical across repeated calls (zero Math.random())
    expect(r1.hubs.map((h) => [h.id, h.x, h.y])).toEqual(r2.hubs.map((h) => [h.id, h.x, h.y]));
  });

  it("respects explicit lat/lon overrides and region projection bounds", () => {
    const res = computeOdFlowMap(
      [
        {
          origin: "CustomPortA",
          destination: "CustomPortB",
          flow: 42,
          originLat: 37.7749,
          originLon: -122.4194,
          destLat: 40.7128,
          destLon: -74.006
        }
      ],
      { region: "us" }
    );

    expect(res.unresolvedHubCount).toBe(0);
    for (const hub of res.hubs) {
      expect(hub.inBounds).toBe(true);
      expect(hub.x).toBeGreaterThanOrEqual(0);
      expect(hub.x).toBeLessThanOrEqual(1);
      expect(hub.y).toBeGreaterThanOrEqual(0);
      expect(hub.y).toBeLessThanOrEqual(1);
    }

    const sf = res.hubs.find((h) => h.id === "customporta")!;
    const ny = res.hubs.find((h) => h.id === "customportb")!;
    // SF is west of NY (smaller x) and south of NY (larger SVG y)
    expect(sf.x).toBeLessThan(ny.x);
    expect(sf.y).toBeGreaterThan(ny.y);
  });

  it("aggregates by (origin, destination, category), filters invalid/self-loop rows, and enforces topN", () => {
    const res = computeOdFlowMap(
      [
        { origin: "SIN", destination: "HKG", category: "Air", flow: 10 },
        { origin: "SIN", destination: "HKG", category: "Air", flow: 15 },
        { origin: "SIN", destination: "HKG", category: "Sea", flow: 20 },
        { origin: "SIN", destination: "SIN", flow: 99 }, // self-loop
        { origin: "SIN", destination: "NRT", flow: 50 },
        { origin: "NRT", destination: "ICN", flow: 30 },
        { origin: "ICN", destination: "PVG", flow: 0 }, // zero
        { origin: "ICN", destination: "DXB", flow: -5 }, // negative
        { origin: "ICN", destination: "FRA", flow: Number.NaN } // non-finite
      ],
      { region: "apac", topN: 3 }
    );

    expect(res.skippedRowCount).toBe(3);
    expect(res.selfLoopFlow).toBe(99);
    expect(res.totalArcsBeforeTopN).toBe(4);
    expect(res.totalFlow).toBe(125); // 25 + 20 + 50 + 30
    expect(res.arcs).toHaveLength(3);
    expect(res.displayedFlow).toBe(105); // 50 + 30 + 25
    expect(res.arcs.map((a) => a.flow)).toEqual([50, 30, 25]);
    expect(res.arcs.map((a) => a.rank)).toEqual([1, 2, 3]);
    expect(res.arcs[2].category).toBe("Air");
    expect(res.arcs[2].share).toBeCloseTo(25 / 125, 10);

    const sin = res.hubs.find((h) => h.id === "sin")!;
    expect(sin.selfVolume).toBe(99);
  });
});
