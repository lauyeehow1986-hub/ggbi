// @vitest-environment jsdom
import {
  DEFAULT_GG_MLOPS_V6_CONFIG,
  DEFAULT_GG_SPEC,
  resolveTheme,
  type GGDataRow,
  type GGSpec,
  type GGViewport
} from "@ggbi/core";
import { afterEach, describe, expect, it, vi } from "vitest";
import { renderAbSequentialTest } from "../src/renderers/abSequentialTest";
import { renderCandlestickBollinger } from "../src/renderers/candlestickBollinger";
import { renderConfusionLiftGain } from "../src/renderers/confusionLiftGain";
import { renderConsortFlowchart } from "../src/renderers/consortFlowchart";
import { renderDriftPsiMonitor } from "../src/renderers/driftPsiMonitor";
import { renderHeorCePlaneCeac } from "../src/renderers/heorCePlaneCeac";
import { renderPhyloTreeGgtree } from "../src/renderers/phyloTreeGgtree";
import type { PanelRenderContext, RenderChartCallbacks } from "../src/renderers/types";

function makeCallbacks(): RenderChartCallbacks<string> {
  return {
    onSelect: vi.fn(),
    onSelectMany: vi.fn(),
    onClearSelection: vi.fn(),
    onContextMenu: vi.fn(),
    onTooltipShow: vi.fn(),
    onTooltipMove: vi.fn(),
    onTooltipHide: vi.fn(),
    isSelected: () => false,
    hasActiveSelection: () => false,
    allowInteractions: true
  };
}

function makeCtx(
  rows: GGDataRow<string>[],
  specOverrides: Partial<GGSpec> = {},
  viewport: GGViewport = { width: 1600, height: 900 },
  panelRect = { x: 56, y: 24, width: viewport.width - 80, height: viewport.height - 80 }
): { ctx: PanelRenderContext<string>; svg: SVGSVGElement } {
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  const defs = document.createElementNS("http://www.w3.org/2000/svg", "defs");
  const panelGroup = document.createElementNS("http://www.w3.org/2000/svg", "g");
  svg.appendChild(defs);
  svg.appendChild(panelGroup);
  document.body.appendChild(svg);

  const spec: GGSpec = {
    ...DEFAULT_GG_SPEC,
    ...specOverrides
  };
  const ctx: PanelRenderContext<string> = {
    svg,
    defs,
    panelGroup,
    panelId: "p-test",
    clipId: "clip-test",
    panelRect,
    panelIndex: 0,
    panelCount: 1,
    facetRowValue: null,
    facetColValue: null,
    rows,
    spec,
    theme: resolveTheme(spec.theme),
    columnLabels: { x: "X", y: "Y", y2: "Y2", color: "Color", label: "Label" },
    callbacks: makeCallbacks(),
    viewport
  };
  return { ctx, svg };
}

function row(
  rowIndex: number,
  overrides: Partial<GGDataRow<string>>
): GGDataRow<string> {
  return {
    rowIndex,
    x: null,
    y: null,
    y2: null,
    color: null,
    size: null,
    label: null,
    labelPriority: null,
    facetRow: null,
    facetCol: null,
    selectionId: `sel-${rowIndex}`,
    tooltipExtras: [],
    ...overrides
  };
}

afterEach(() => {
  document.body.innerHTML = "";
});

describe("v6.0.1.0 live Power BI Desktop regression fixes", () => {
  it("confusionLiftGain reserves header clearance above cells and supports string y2 fallback", () => {
    const rows: GGDataRow<string>[] = [
      row(0, { x: "Pos", y: 0.9, y2: "Pos" as unknown as number }),
      row(1, { x: "Pos", y: 0.7, y2: "Neg" as unknown as number }),
      row(2, { x: "Neg", y: 0.2, y2: "Neg" as unknown as number }),
      row(3, { x: "Neg", y: 0.6, y2: "Pos" as unknown as number })
    ];
    const { ctx, svg } = makeCtx(rows, {
      preset: "confusion_lift_gain",
      mlopsV6: { ...DEFAULT_GG_MLOPS_V6_CONFIG, evalMode: "confusion" }
    });
    const res = renderConfusionLiftGain(ctx);
    expect(res.markCount).toBe(4);

    const cells = Array.from(svg.querySelectorAll("rect.ggbi-confusion-cell"));
    expect(cells.length).toBe(4);
    const minCellY = Math.min(...cells.map((el) => Number(el.getAttribute("y"))));
    expect(minCellY).toBeGreaterThanOrEqual(ctx.panelRect.y + 38);

    const badgeRect = svg.querySelector("g.ggbi-confusion-badge rect");
    expect(badgeRect).not.toBeNull();
    const badgeBottom =
      Number(badgeRect!.getAttribute("y")) + Number(badgeRect!.getAttribute("height"));
    expect(minCellY).toBeGreaterThanOrEqual(badgeBottom);
  });

  it("driftPsiMonitor staggers close threshold labels, expands left margin for feature names, and places badge top-right", () => {
    const rows: GGDataRow<string>[] = [];
    let idx = 0;
    const features = [
      { name: "TenureMonths", shift: 120 },
      { name: "Utilization", shift: 90 },
      { name: "CreditScore", shift: 60 }
    ];
    for (const f of features) {
      for (let i = 0; i < 20; i++) {
        rows.push(row(idx++, { x: f.name, y: i, color: "ref" }));
        rows.push(row(idx++, { x: f.name, y: i + f.shift, color: "cur" }));
      }
    }
    const { ctx, svg } = makeCtx(rows, {
      preset: "drift_psi_monitor",
      mlopsV6: { ...DEFAULT_GG_MLOPS_V6_CONFIG, psiWarnThreshold: 0.1, psiAlertThreshold: 0.25 }
    });
    renderDriftPsiMonitor(ctx);

    const warnLbl = svg.querySelector("text.ggbi-drift-warn-line-label");
    const alertLbl = svg.querySelector("text.ggbi-drift-alert-line-label");
    expect(warnLbl).not.toBeNull();
    expect(alertLbl).not.toBeNull();
    expect(Number(alertLbl!.getAttribute("y"))).not.toBe(Number(warnLbl!.getAttribute("y")));

    const tickTexts = Array.from(svg.querySelectorAll("text.ggbi-tick-label")).map(
      (t) => t.textContent ?? ""
    );
    expect(tickTexts).toContain("TenureMonths");
    expect(tickTexts).toContain("Utilization");
    expect(tickTexts).toContain("CreditScore");

    const badgeRect = svg.querySelector("g.ggbi-drift-badge rect");
    expect(badgeRect).not.toBeNull();
    expect(Number(badgeRect!.getAttribute("y"))).toBeLessThan(ctx.panelRect.y + 40);
  });

  it("abSequentialTest formats extreme p-values as 'p < 0.0001' without '= <'", () => {
    const rows: GGDataRow<string>[] = [
      row(0, { x: 1, y: 20, y2: 1000, color: "A" }),
      row(1, { x: 1, y: 80, y2: 1000, color: "B" }),
      row(2, { x: 2, y: 40, y2: 2000, color: "A" }),
      row(3, { x: 2, y: 180, y2: 2000, color: "B" })
    ];
    const { ctx, svg } = makeCtx(rows, { preset: "ab_sequential_test" });
    renderAbSequentialTest(ctx);

    const badgeText = svg.querySelector("g.ggbi-ab-decision-badge")?.textContent ?? "";
    expect(badgeText).toContain("p < 0.0001");
    expect(badgeText).not.toContain("p = <");
  });

  it("consortFlowchart horizontally centers main + exclusion blocks on wide canvases", () => {
    const rows: GGDataRow<string>[] = [
      row(0, { x: 1, label: "Screened", y: 1000, color: "screen" }),
      row(1, { x: 2, label: "Excluded", y: 200, color: "exclude" }),
      row(2, { x: 3, label: "Analyzed", y: 800, color: "analyze" })
    ];
    const { ctx, svg } = makeCtx(
      rows,
      { preset: "consort_flowchart" },
      { width: 1840, height: 1000 },
      { x: 0, y: 0, width: 1840, height: 1000 }
    );
    renderConsortFlowchart(ctx);

    const nodeRects = Array.from(svg.querySelectorAll("g.ggbi-consort-node > rect:first-child"));
    expect(nodeRects.length).toBeGreaterThanOrEqual(3);
    const minX = Math.min(...nodeRects.map((r) => Number(r.getAttribute("x"))));
    const maxX = Math.max(
      ...nodeRects.map((r) => Number(r.getAttribute("x")) + Number(r.getAttribute("width")))
    );
    const leftGap = minX;
    const rightGap = 1840 - maxX;
    expect(Math.abs(leftGap - rightGap)).toBeLessThan(2);
  });

  it("heorCePlaneCeac applies stroke halo paint-order on quadrant corner labels", () => {
    const rows: GGDataRow<string>[] = [
      row(0, { x: 0.2, y: 10000, color: "New" }),
      row(1, { x: 0.4, y: 15000, color: "New" }),
      row(2, { x: 0.1, y: 18000, color: "New" }),
      row(3, { x: 0.35, y: 12000, color: "New" })
    ];
    const { ctx, svg } = makeCtx(rows, { preset: "heor_ce_plane_ceac" });
    renderHeorCePlaneCeac(ctx);

    const labels = Array.from(svg.querySelectorAll("text.ggbi-heor-quadrant-label"));
    expect(labels.length).toBe(4);
    for (const lbl of labels) {
      expect(lbl.getAttribute("paint-order")).toBe("stroke");
    }
  });

  it("candlestickBollinger insets right-aligned summary badge away from right edge", () => {
    const rows: GGDataRow<string>[] = Array.from({ length: 25 }, (_, i) =>
      row(i, { x: i + 1, y: 100 + i * 0.5, y2: 99 + i * 0.5 })
    );
    const { ctx, svg } = makeCtx(rows, { preset: "candlestick_bollinger" });
    renderCandlestickBollinger(ctx);

    const badge = svg.querySelector("text.ggbi-summary-badge");
    expect(badge).not.toBeNull();
    expect(Number(badge!.getAttribute("x"))).toBeLessThanOrEqual(
      ctx.panelRect.x + ctx.panelRect.width - 10
    );
  });

  it("phyloTreeGgtree displays Branch Depth + Hops and keeps full radial taxon names on wide viewports", () => {
    const rows: GGDataRow<string>[] = [
      row(0, { x: "Root", label: "Bacteria", y: 0.2 }),
      row(1, { x: "Bacteria", label: "Firmicutes", y: 0.3 }),
      row(2, { x: "Firmicutes", label: "M_tuberculosis", y: 0.5 }),
      row(3, { x: "Root", label: "Eukarya", y: 0.25 }),
      row(4, { x: "Eukarya", label: "H_sapiens", y: 0.75 })
    ];
    const { ctx, svg } = makeCtx(
      rows,
      {
        preset: "phylo_tree_ggtree",
        omicsV5: {
          ...DEFAULT_GG_SPEC.omicsV5!,
          phyloLayout: "radial"
        }
      },
      { width: 1600, height: 900 },
      { x: 0, y: 0, width: 1600, height: 900 }
    );
    renderPhyloTreeGgtree(ctx);

    const badgeText = svg.querySelector("g.ggbi-phylo-badge")?.textContent ?? "";
    expect(badgeText).toContain("Branch Depth: 1");
    expect(badgeText).toContain("Hops: 3");

    const tipLabels = Array.from(svg.querySelectorAll("text.ggbi-phylo-label")).map(
      (t) => t.textContent ?? ""
    );
    expect(tipLabels).toContain("M_tuberculosis");
  });
});
