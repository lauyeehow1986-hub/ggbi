// @vitest-environment jsdom
import { DEFAULT_GG_SPEC, resolveTheme, type GGDataRow, type GGSpec } from "@ggbi/core";
import { describe, expect, it, vi } from "vitest";
import { renderEfficientFrontier } from "../src/renderers/efficientFrontier";
import { renderIbcsVarianceBridge } from "../src/renderers/ibcsVarianceBridge";
import { renderNetworkGraph } from "../src/renderers/networkGraph";
import { elSvg, formatNum } from "../src/renderers/svgHelpers";
import type { PanelRenderContext, PanelRenderResult, RenderChartCallbacks } from "../src/renderers/types";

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

function runPanel(
  renderer: (ctx: PanelRenderContext<string>) => PanelRenderResult,
  rows: GGDataRow<string>[],
  spec: GGSpec,
  opts?: { width?: number; height?: number; columnFormats?: PanelRenderContext<string>["columnFormats"] }
): SVGSVGElement {
  const width = opts?.width ?? 1000;
  const height = opts?.height ?? 600;
  const container = document.createElement("div");
  const svg = elSvg("svg", { width, height });
  const defs = elSvg("defs");
  const clipId = "reg-clip";
  const panelRect = { x: 60, y: 24, width: width - 84, height: height - 70 };
  const clipPath = elSvg("clipPath", { id: clipId });
  clipPath.appendChild(elSvg("rect", { x: panelRect.x, y: panelRect.y, width: panelRect.width, height: panelRect.height }));
  defs.appendChild(clipPath);
  const panelGroup = elSvg("g", { class: "ggbi-panel" });
  svg.appendChild(defs);
  svg.appendChild(panelGroup);
  container.appendChild(svg);

  renderer({
    svg,
    panelGroup,
    defs,
    container,
    viewport: { width, height },
    panelRect,
    panelId: "p0",
    panelIndex: 0,
    panelCount: 1,
    rows,
    spec,
    theme: resolveTheme(spec.theme),
    columnLabels: { x: "X", y: "Y", color: "Group", label: "Label" },
    columnFormats: opts?.columnFormats,
    canvasThreshold: 2500,
    canvasCtx: null,
    ensureCanvas: () => null,
    xDomain: [0, 1],
    yDomain: [0, 1],
    callbacks: makeCallbacks(),
    clipId
  });
  return svg;
}

describe("v5.0.1 live Power BI stress-test regressions", () => {
  it("formatNum never strips trailing zeros from integers and snaps zero epsilon", () => {
    expect(formatNum(680, 0)).toBe("680");
    expect(formatNum(710, 0)).toBe("710");
    expect(formatNum(100, 0)).toBe("100");
    expect(formatNum(1.10, 2)).toBe("1.1");
    expect(formatNum(1.25, 2)).toBe("1.25");
    expect(formatNum(-7.1e-15, 2)).toBe("0");
    expect(formatNum(1e-12, 1)).toBe("0");
  });

  it("ibcs_variance_bridge reorders alphabetically shuffled start/delta/subtotal/end steps", () => {
    const raw: Array<[string, number, string]> = [
      ["Churn", -5.8, "delta"],
      ["FX Headwind", -8.2, "delta"],
      ["FY25 Revenue", 120.0, "start"],
      ["FY26 Gross", 141.5, "subtotal"],
      ["FY26 Net", 130.0, "end"],
      ["OpEx Growth", -11.5, "delta"],
      ["Price/Mix", 14.5, "delta"],
      ["Volume APAC", 21.0, "delta"]
    ];
    const rows: GGDataRow<string>[] = raw.map(([x, y, color], i) => ({
      rowIndex: i,
      x,
      y,
      y2: null,
      color,
      size: null,
      label: null,
      labelPriority: null,
      facetRow: null,
      facetCol: null,
      tooltipExtras: [],
      selectionId: `s${i}`
    }));

    const svg = runPanel(renderIbcsVarianceBridge, rows, {
      ...DEFAULT_GG_SPEC,
      preset: "ibcs_variance_bridge"
    });
    const xTicks = Array.from(svg.querySelectorAll(".ggbi-tick-label"))
      .filter((n) => Number(n.getAttribute("y")) > 530)
      .map((n) => n.textContent ?? "");
    expect(xTicks[0]).toBe("FY25 Revenue");
    expect(xTicks[xTicks.length - 1]).toBe("FY26 Net");
    const subIdx = xTicks.indexOf("FY26 Gross");
    const opexIdx = xTicks.indexOf("OpEx Growth");
    expect(subIdx).toBeGreaterThan(0);
    expect(opexIdx).toBeGreaterThan(subIdx);
    expect(svg.textContent).not.toContain("-7.1e-15");
  });

  it("efficient_frontier formats percentage ticks cleanly and scales annual Rf to monthly returns", () => {
    const monthlySeries: Record<string, number[]> = {
      Bonds: [0.002, 0.003, 0.004, 0.002, 0.005, 0.003, 0.004, 0.003],
      Equities: [0.015, -0.004, 0.022, 0.008, -0.002, 0.018, 0.009, 0.012],
      REITs: [0.008, 0.001, 0.012, 0.004, 0.006, 0.010, 0.003, 0.007]
    };
    const rows: GGDataRow<string>[] = [];
    let idx = 0;
    for (const [asset, rets] of Object.entries(monthlySeries)) {
      rets.forEach((r, m) => {
        rows.push({
          rowIndex: idx++,
          x: m + 1,
          y: r,
          y2: null,
          color: asset,
          size: null,
          label: null,
          labelPriority: null,
          facetRow: null,
          facetCol: null,
          tooltipExtras: [],
          selectionId: `r${idx}`
        });
      });
    }

    const svg = runPanel(
      renderEfficientFrontier,
      rows,
      { ...DEFAULT_GG_SPEC, preset: "efficient_frontier" },
      { columnFormats: { y: "0.00" } }
    );
    const badge = svg.querySelector(".ggbi-ef-badge text")?.textContent ?? "";
    expect(badge).toContain("Rf (mo): 0.3%");
    expect(badge).not.toContain("Max Sharpe: -");
    expect(svg.textContent).not.toMatch(/e-1\d/);
  });

  it("network_graph summary badge does not truncate 'Nodes' on wide viewports", () => {
    const edges: Array<[string, string, number]> = [
      ["API", "Auth", 10],
      ["Auth", "Vault", 5],
      ["API", "Orders", 12],
      ["Orders", "Payments", 9],
      ["Orders", "Fraud", 8],
      ["Fraud", "Model", 6]
    ];
    const rows: GGDataRow<string>[] = edges.map(([x, color, y], i) => ({
      rowIndex: i,
      x,
      y,
      y2: null,
      color,
      size: null,
      label: null,
      labelPriority: null,
      facetRow: null,
      facetCol: null,
      tooltipExtras: [],
      selectionId: `e${i}`
    }));

    const svg = runPanel(renderNetworkGraph, rows, {
      ...DEFAULT_GG_SPEC,
      preset: "network_graph"
    });
    const summary = svg.querySelector(".ggbi-network-summary text")?.textContent ?? "";
    expect(summary).toContain("Nodes");
    expect(summary).not.toContain("...");
  });
});
