import { describe, expect, it } from "vitest";
import {
  computeAlluvialFlow,
  computeCorrelationMatrix,
  computeDensityGrid2D,
  computeMosaicResiduals,
  computePcaBiplot,
  computeSeededUmap,
  extractNumericPoints,
  parseGrammarJsonOverlay,
  prepareShapData,
  regularizedIncompleteBeta,
  type CategoricalInputRow,
  type CorrInputRow,
  type ProjectionInputRow,
  type ShapInputRow
} from "../src/index.js";

function makeTidyCorrRows(): CorrInputRow<string>[] {
  const rows: CorrInputRow<string>[] = [];
  let idx = 0;
  for (let s = 0; s < 20; s++) {
    const baseA = s * 1.2 + Math.sin(s * 0.7) * 0.3;
    const baseB = baseA * 2.1 + Math.cos(s * 0.5) * 0.4;
    const baseC = -baseA * 1.5 + Math.sin(s * 0.3) * 0.2;
    const baseD = Math.sin(s * 1.9) * 3.0;
    const sid = `S${s + 1}`;
    for (const [v, val] of [
      ["VarA", baseA],
      ["VarB", baseB],
      ["VarC", baseC],
      ["VarD", baseD]
    ] as const) {
      rows.push({ rowIndex: idx, x: v, label: sid, y: val, selectionId: `sel-${idx}` });
      idx++;
    }
  }
  return rows;
}

function makeProjectionRows(nSamples: number): ProjectionInputRow<string>[] {
  const rows: ProjectionInputRow<string>[] = [];
  let idx = 0;
  const groups = ["Control", "Treated", "Relapse"];
  for (let i = 0; i < nSamples; i++) {
    const gIdx = i % 3;
    const shift = gIdx === 0 ? -4 : gIdx === 1 ? 0 : 5;
    const w = Math.sin(i * 1.37) * 0.8;
    const z = Math.cos(i * 0.91) * 0.8;
    const sampleId = `Sample_${i + 1}`;
    const features: Array<[string, number]> = [
      ["F1", shift + w],
      ["F2", shift * 0.7 + z],
      ["F3", -shift * 0.5 + w * 0.9],
      ["F4", (gIdx === 1 ? 3 : -1) + z * 0.6]
    ];
    for (const [fname, val] of features) {
      rows.push({
        rowIndex: idx,
        x: fname,
        label: sampleId,
        y: val,
        color: groups[gIdx],
        selectionId: `s-${i}`
      });
      idx++;
    }
  }
  return rows;
}

describe("@ggbi/analytics — correlation", () => {
  it("computes exact Pearson and Spearman correlation on tidy observation matrices", () => {
    const rows = makeTidyCorrRows();
    const pearson = computeCorrelationMatrix(rows, { method: "pearson", maxClusters: 2 });
    const spearman = computeCorrelationMatrix(rows, { method: "spearman", maxClusters: 2 });

    expect(pearson.variables).toHaveLength(4);
    expect(pearson.cells).toHaveLength(16);
    expect(pearson.hcRects.length).toBeGreaterThanOrEqual(1);
    expect(pearson.method).toBe("pearson");
    expect(spearman.method).toBe("spearman");

    const cellAB = pearson.cells.find((c) => c.rowVar === "VarA" && c.colVar === "VarB");
    const cellAC = pearson.cells.find((c) => c.rowVar === "VarA" && c.colVar === "VarC");
    expect(cellAB).toBeDefined();
    expect(cellAC).toBeDefined();
    expect(cellAB!.r).toBeGreaterThan(0.95);
    expect(cellAB!.pValue).toBeLessThan(0.001);
    expect(cellAB!.stars).toBe("***");
    expect(cellAC!.r).toBeLessThan(-0.95);
    expect(cellAB!.n).toBe(20);

    // Diagonal is exactly 1
    for (const v of pearson.variables) {
      const diag = pearson.cells.find((c) => c.rowVar === v && c.colVar === v);
      expect(diag?.r).toBeCloseTo(1, 10);
    }

    // hcRects cover all indices 0..m-1 without overlap
    const covered = new Set<number>();
    for (const rc of pearson.hcRects) {
      for (let i = rc.start; i <= rc.end; i++) {
        expect(covered.has(i)).toBe(false);
        covered.add(i);
      }
    }
    expect(covered.size).toBe(4);
  });

  it("supports precomputed pair tables", () => {
    const rows: CorrInputRow<string>[] = [
      { rowIndex: 0, x: "M1", color: "M1", y: 1.0, selectionId: "p0" },
      { rowIndex: 1, x: "M1", color: "M2", y: 0.85, selectionId: "p1" },
      { rowIndex: 2, x: "M1", color: "M3", y: -0.6, selectionId: "p2" },
      { rowIndex: 3, x: "M2", color: "M3", y: -0.5, selectionId: "p3" },
      { rowIndex: 4, x: "M2", color: "M2", y: 1.0, selectionId: "p4" },
      { rowIndex: 5, x: "M3", color: "M3", y: 1.0, selectionId: "p5" }
    ];
    const res = computeCorrelationMatrix(rows, { method: "pearson", maxClusters: 2 });
    expect(res.variables).toHaveLength(3);
    const c12 = res.cells.find((c) => c.rowVar === "M1" && c.colVar === "M2");
    expect(c12?.r).toBeCloseTo(0.85, 6);
    const c21 = res.cells.find((c) => c.rowVar === "M2" && c.colVar === "M1");
    expect(c21?.r).toBeCloseTo(0.85, 6);
  });

  it("handles empty inputs and incomplete beta symmetry", () => {
    expect(computeCorrelationMatrix([]).cells).toHaveLength(0);
    expect(regularizedIncompleteBeta(0.5, 2, 2)).toBeCloseTo(0.5, 6);
    expect(regularizedIncompleteBeta(0, 2, 2)).toBe(0);
    expect(regularizedIncompleteBeta(1, 2, 2)).toBe(1);
  });
});

describe("@ggbi/analytics — PCA & seeded UMAP", () => {
  it("computes deterministic Jacobi PCA with loadings and 95% ellipses", () => {
    const rows = makeProjectionRows(30);
    const a = computePcaBiplot(rows, { scale: true });
    const b = computePcaBiplot(rows, { scale: true });

    expect(a.method).toBe("pca");
    expect(a.samples).toHaveLength(30);
    expect(a.loadings).toHaveLength(4);
    expect(a.varianceExplained[0]).toBeGreaterThan(0.4);
    expect(a.varianceExplained[0] + a.varianceExplained[1]).toBeLessThanOrEqual(1.0001);
    expect(a.ellipses).toHaveLength(3);
    for (const ell of a.ellipses) {
      expect(ell.count).toBe(10);
      expect(ell.rx).toBeGreaterThan(0);
      expect(Number.isFinite(ell.angleRad)).toBe(true);
    }
    expect(a.samples.map((s) => [s.pc1, s.pc2])).toEqual(b.samples.map((s) => [s.pc1, s.pc2]));
  });

  it("supports direct numeric rows for PCA", () => {
    const rows: ProjectionInputRow<string>[] = Array.from({ length: 18 }, (_, i) => ({
      rowIndex: i,
      x: i * 1.1,
      y: i * 2.0 + Math.sin(i),
      y2: -i * 0.5,
      color: i % 2 === 0 ? "A" : "B",
      label: `P${i}`,
      selectionId: `p-${i}`
    }));
    const res = computePcaBiplot(rows);
    expect(res.samples).toHaveLength(18);
    expect(res.loadings).toHaveLength(3);
    expect(res.ellipses).toHaveLength(2);
  });

  it("computes bitwise-identical seeded UMAP under 150ms on 150 samples", () => {
    const rows = makeProjectionRows(150);
    const t0 = performance.now();
    const run1 = computeSeededUmap(rows, { seed: 12345, nNeighbors: 12, epochs: 60 });
    const elapsedMs = performance.now() - t0;
    const run2 = computeSeededUmap(rows, { seed: 12345, nNeighbors: 12, epochs: 60 });

    expect(run1.method).toBe("umap");
    expect(run1.samples).toHaveLength(150);
    expect(run1.ellipses).toHaveLength(3);
    const budgetMs = 150 * (process.env.CI ? 5 : 1);
    expect(elapsedMs).toBeLessThan(budgetMs);
    for (let i = 0; i < 150; i++) {
      expect(run1.samples[i].pc1).toBe(run2.samples[i].pc1);
      expect(run1.samples[i].pc2).toBe(run2.samples[i].pc2);
      expect(Number.isFinite(run1.samples[i].pc1)).toBe(true);
      expect(Number.isFinite(run1.samples[i].pc2)).toBe(true);
    }
  });
});

describe("@ggbi/analytics — SHAP", () => {
  it("ranks features by mean |SHAP|, normalizes values, and conserves waterfall sum", () => {
    const rows: ShapInputRow<string>[] = [];
    let idx = 0;
    for (let s = 0; s < 10; s++) {
      const sid = `Patient_${s + 1}`;
      rows.push({ rowIndex: idx, x: "Age", y: 0.4 + s * 0.05, size: 30 + s * 5, label: sid, selectionId: `id-${idx++}` });
      rows.push({ rowIndex: idx, x: "BMI", y: -0.2 + s * 0.01, size: 20 + s, label: sid, selectionId: `id-${idx++}` });
      rows.push({ rowIndex: idx, x: "Marker", y: 0.05 - s * 0.005, y2: s * 10, label: sid, selectionId: `id-${idx++}` });
    }
    const res = prepareShapData(rows, { baseValue: 0.35 });
    expect(res.features.map((f) => f.name)).toEqual(["Age", "BMI", "Marker"]);
    expect(res.points).toHaveLength(30);
    for (const pt of res.points) {
      expect(pt.normalizedValue).toBeGreaterThanOrEqual(0);
      expect(pt.normalizedValue).toBeLessThanOrEqual(1);
      expect(Math.abs(pt.jitterY)).toBeLessThanOrEqual(0.42);
    }

    const sumShap = res.waterfallSteps.reduce((acc, st) => acc + st.shapValue, 0);
    expect(res.baseValue + sumShap).toBeCloseTo(res.finalPrediction, 10);
    expect(res.waterfallSteps).toHaveLength(3);

    // Deterministic across runs
    const res2 = prepareShapData(rows, { baseValue: 0.35 });
    expect(res2.points.map((p) => p.jitterY)).toEqual(res.points.map((p) => p.jitterY));
  });

  it("falls back to numeric color when size is null for feature value encoding", () => {
    const rows: ShapInputRow<string>[] = [
      { rowIndex: 0, x: "MedInc", y: 0.25, color: 1.5, label: "S1", selectionId: "c-0" },
      { rowIndex: 1, x: "MedInc", y: -0.1, color: 8.5, label: "S2", selectionId: "c-1" },
      { rowIndex: 2, x: "MedInc", y: 0.05, color: "5.0", label: "S3", selectionId: "c-2" }
    ];
    const res = prepareShapData(rows);
    expect(res.points.map((p) => p.featureValue)).toEqual([1.5, 8.5, 5.0]);
    expect(res.points.map((p) => p.normalizedValue)).toEqual([0, 1, 0.5]);
  });

  it("produces smooth, deterministic KDE-envelope beeswarm spread without chevron banding", () => {
    const rows: ShapInputRow<string>[] = [];
    // Deterministic Box-Muller style spread of 399 continuous points + 1 isolated tail outlier
    for (let i = 0; i < 399; i++) {
      const u1 = ((i * 7919 + 17) % 1000 + 1) / 1002;
      const u2 = ((i * 104729 + 31) % 1000 + 1) / 1002;
      const z = Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2);
      rows.push({
        rowIndex: i,
        x: "MedInc",
        y: z * 0.25,
        color: u1 * 10,
        label: `H_${i}`,
        selectionId: `s-${i}`
      });
    }
    rows.push({
      rowIndex: 399,
      x: "MedInc",
      y: 2.5,
      color: 10,
      label: "H_OUTLIER",
      selectionId: "s-out"
    });

    const r1 = prepareShapData(rows);
    const r2 = prepareShapData(rows);
    expect(r1.points.map((p) => p.jitterY)).toEqual(r2.points.map((p) => p.jitterY));

    for (const pt of r1.points) {
      expect(Math.abs(pt.jitterY)).toBeLessThanOrEqual(0.42);
    }
    const outlier = r1.points.find((p) => p.sampleLabel === "H_OUTLIER");
    expect(outlier?.jitterY).toBe(0);

    // Dense center slice should show quasi-random sign mixing (no monotonic chevron |y| ramp)
    const center = r1.points
      .filter((p) => Math.abs(p.shapValue) < 0.08)
      .sort((a, b) => a.shapValue - b.shapValue);
    expect(center.length).toBeGreaterThan(20);
    let signChanges = 0;
    for (let i = 1; i < center.length; i++) {
      if (Math.sign(center[i].jitterY) !== Math.sign(center[i - 1].jitterY)) {
        signChanges++;
      }
    }
    expect(signChanges).toBeGreaterThan(center.length * 0.3);
  });
});

describe("@ggbi/analytics — Alluvial & Mosaic", () => {
  it("computes 2-stage and 3-stage normalized alluvial flows", () => {
    const twoStage: CategoricalInputRow<string>[] = [
      { rowIndex: 0, x: "A", color: "X", y: 30, selectionId: "r0" },
      { rowIndex: 1, x: "A", color: "Y", y: 20, selectionId: "r1" },
      { rowIndex: 2, x: "B", color: "X", y: 10, selectionId: "r2" },
      { rowIndex: 3, x: "B", color: "Y", y: 40, selectionId: "r3" }
    ];
    const r2 = computeAlluvialFlow(twoStage);
    expect(r2.stages).toHaveLength(2);
    expect(r2.totalFlow).toBe(100);
    expect(r2.links).toHaveLength(4);
    for (const node of r2.nodes) {
      expect(node.y0).toBeGreaterThanOrEqual(0);
      expect(node.y1).toBeLessThanOrEqual(1.0001);
      expect(node.y1).toBeGreaterThan(node.y0);
    }

    const threeStage: CategoricalInputRow<string>[] = [
      { rowIndex: 0, x: "Dx1", color: "TxA", facetCol: "Cured", y: 25, selectionId: "t0" },
      { rowIndex: 1, x: "Dx1", color: "TxB", facetCol: "Stable", y: 15, selectionId: "t1" },
      { rowIndex: 2, x: "Dx2", color: "TxA", facetCol: "Cured", y: 20, selectionId: "t2" },
      { rowIndex: 3, x: "Dx2", color: "TxB", facetCol: "Relapse", y: 40, selectionId: "t3" }
    ];
    const r3 = computeAlluvialFlow(threeStage);
    expect(r3.stages).toHaveLength(3);
    expect(r3.totalFlow).toBe(100);
    expect(r3.links.length).toBeGreaterThanOrEqual(6);
  });

  it("computes mosaic Pearson residuals and exact chi-square p-value", () => {
    const depRows: CategoricalInputRow<string>[] = [
      { rowIndex: 0, x: "Pass", color: "Treatment", y: 45, selectionId: "m0" },
      { rowIndex: 1, x: "Fail", color: "Treatment", y: 5, selectionId: "m1" },
      { rowIndex: 2, x: "Pass", color: "Placebo", y: 10, selectionId: "m2" },
      { rowIndex: 3, x: "Fail", color: "Placebo", y: 40, selectionId: "m3" }
    ];
    const dep = computeMosaicResiduals(depRows);
    expect(dep.total).toBe(100);
    expect(dep.df).toBe(1);
    expect(dep.chiSquare).toBeGreaterThan(40);
    expect(dep.pValue).toBeLessThan(0.0001);
    expect(dep.tiles).toHaveLength(4);

    const indepRows: CategoricalInputRow<string>[] = [
      { rowIndex: 0, x: "Pass", color: "Treatment", y: 25, selectionId: "i0" },
      { rowIndex: 1, x: "Fail", color: "Treatment", y: 25, selectionId: "i1" },
      { rowIndex: 2, x: "Pass", color: "Placebo", y: 25, selectionId: "i2" },
      { rowIndex: 3, x: "Fail", color: "Placebo", y: 25, selectionId: "i3" }
    ];
    const indep = computeMosaicResiduals(indepRows);
    expect(indep.chiSquare).toBeCloseTo(0, 10);
    expect(indep.pValue).toBeCloseTo(1, 6);
  });
});

describe("@ggbi/analytics — 2D KDE Density", () => {
  it("extracts numeric points and evaluates Gaussian KDE grid", () => {
    const raw = Array.from({ length: 40 }, (_, i) => ({
      rowIndex: i,
      x: 5 + Math.cos(i * 0.6) * 0.8,
      y: 10 + Math.sin(i * 0.6) * 0.8,
      label: `Pt${i}`,
      selectionId: `d-${i}`
    }));
    const pts = extractNumericPoints(raw);
    expect(pts).toHaveLength(40);
    const grid = computeDensityGrid2D(pts, 24, 24);
    expect(grid.width).toBe(24);
    expect(grid.height).toBe(24);
    expect(grid.values).toHaveLength(24 * 24);
    expect(grid.maxDensity).toBeGreaterThan(0);
    expect(grid.values.every((v) => Number.isFinite(v) && v >= 0)).toBe(true);
  });
});

describe("@ggbi/analytics — Grammar JSON Overlay", () => {
  const baseSpec = {
    preset: "scatter_repel",
    theme: "minimal",
    palette: "viridis",
    coordFlip: false,
    smoothMethod: "none",
    overdispersion: false,
    clusterMethod: "ward",
    showRiskTable: true,
    repel: { enabled: true, force: 1.0, direction: "both", seed: 42 },
    analytics: {
      correlationMethod: "pearson",
      correlationLayout: "full",
      projectionMethod: "pca",
      showConfidenceEllipses: true,
      shapMode: "beeswarm",
      categoricalMode: "alluvial",
      densityMode: "hexbin",
      enableBrushLasso: true
    }
  };

  it("applies valid allowlisted overrides without mutating baseSpec", () => {
    const raw = JSON.stringify({
      preset: "pca_umap_biplot",
      theme: "dark",
      repel: { enabled: false, seed: 99 },
      analytics: { projectionMethod: "umap", enableBrushLasso: false }
    });
    const res = parseGrammarJsonOverlay(raw, baseSpec);
    expect(res.applied).toBe(true);
    expect(res.error).toBeNull();
    expect(res.spec.preset).toBe("pca_umap_biplot");
    expect(res.spec.theme).toBe("dark");
    expect(res.spec.repel.enabled).toBe(false);
    expect(res.spec.repel.seed).toBe(99);
    expect(res.spec.analytics.projectionMethod).toBe("umap");
    expect(baseSpec.preset).toBe("scatter_repel");
    expect(baseSpec.analytics.projectionMethod).toBe("pca");
  });

  it("rejects prototype pollution, unknown keys, and invalid JSON safely", () => {
    const badJson = parseGrammarJsonOverlay("{bad json", baseSpec);
    expect(badJson.applied).toBe(false);
    expect(badJson.error).toBeTruthy();
    expect(badJson.spec).toBe(baseSpec);

    const protoPayload = '{"__proto__":{"polluted":true},"constructor":{"bad":1},"unknownKey":"x"}';
    const protoRes = parseGrammarJsonOverlay(protoPayload, baseSpec);
    expect(protoRes.applied).toBe(false);
    expect(protoRes.error).toBeNull();
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();

    const badEnum = parseGrammarJsonOverlay('{"preset":"nonexistent","theme":"invalid"}', baseSpec);
    expect(badEnum.applied).toBe(false);
    expect(badEnum.spec.preset).toBe("scatter_repel");

    const arrRoot = parseGrammarJsonOverlay("[1,2,3]", baseSpec);
    expect(arrRoot.applied).toBe(false);
    expect(arrRoot.error).toBeTruthy();
  });
});
