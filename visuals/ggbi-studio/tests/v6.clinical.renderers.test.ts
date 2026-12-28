// @vitest-environment jsdom
import {
  DEFAULT_GG_CLINICAL_V4_CONFIG,
  DEFAULT_GG_SPEC,
  resolveTheme,
  type GGDataRow,
  type GGSpec,
  type HighContrastPalette
} from "@ggbi/core";
import { describe, expect, it, vi } from "vitest";
import { renderConsortFlowchart } from "../src/renderers/consortFlowchart";
import { renderHeorCePlaneCeac } from "../src/renderers/heorCePlaneCeac";
import { renderPkpdVpcSpider } from "../src/renderers/pkpdVpcSpider";
import { elSvg } from "../src/renderers/svgHelpers";
import type { PanelRenderContext, PanelRenderResult, RenderChartCallbacks } from "../src/renderers/types";

const VIEWPORTS: ReadonlyArray<readonly [number, number]> = [
  [300, 200],
  [800, 500],
  [1600, 900]
];

const HC_PALETTE: HighContrastPalette = {
  isHighContrast: true,
  background: "#000000",
  foreground: "#FFFFFF",
  foregroundNeutralSecondary: "#CCCCCC",
  hyperlink: "#FFFF00",
  good: "#00FF00",
  bad: "#FF00FF"
};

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

function runRenderer(
  renderer: (ctx: PanelRenderContext<string>) => PanelRenderResult,
  opts: {
    width: number;
    height: number;
    rows: GGDataRow<string>[];
    spec?: Partial<GGSpec>;
    highContrast?: HighContrastPalette;
    callbacks?: RenderChartCallbacks<string>;
    panelRect?: PanelRenderContext<string>["panelRect"];
  }
): { svg: SVGSVGElement; panelGroup: SVGGElement; result: PanelRenderResult; callbacks: RenderChartCallbacks<string> } {
  const container = document.createElement("div");
  const svg = elSvg("svg", { width: opts.width, height: opts.height });
  const defs = elSvg("defs");
  const clipId = `v6-clip-${opts.width}x${opts.height}`;
  const panelRect = opts.panelRect ?? {
    x: 0,
    y: 0,
    width: opts.width,
    height: opts.height
  };
  const clipPath = elSvg("clipPath", { id: clipId });
  clipPath.appendChild(
    elSvg("rect", {
      x: panelRect.x,
      y: panelRect.y,
      width: panelRect.width,
      height: panelRect.height
    })
  );
  defs.appendChild(clipPath);
  const panelGroup = elSvg("g", { class: "ggbi-panel" });
  svg.appendChild(defs);
  svg.appendChild(panelGroup);
  container.appendChild(svg);

  const spec: GGSpec = {
    ...DEFAULT_GG_SPEC,
    ...opts.spec,
    clinicalV4: {
      ...DEFAULT_GG_CLINICAL_V4_CONFIG,
      ...(opts.spec?.clinicalV4 ?? {})
    }
  };
  const callbacks = opts.callbacks ?? makeCallbacks();
  const ctx: PanelRenderContext<string> = {
    svg,
    panelGroup,
    defs,
    container,
    viewport: { width: opts.width, height: opts.height },
    panelRect,
    panelId: "p0",
    panelIndex: 0,
    panelCount: 1,
    rows: opts.rows,
    spec,
    theme: resolveTheme(spec.theme, opts.highContrast),
    columnLabels: { x: "X", y: "Y", y2: "Sim", color: "Group", label: "Label" },
    highContrast: opts.highContrast,
    canvasThreshold: 2500,
    canvasCtx: null,
    ensureCanvas: () => null,
    xDomain: [0, 1],
    yDomain: [0, 1],
    callbacks,
    clipId
  };

  const result = renderer(ctx);
  return { svg, panelGroup, result, callbacks };
}

function assertNoNaNAttrs(svg: SVGSVGElement): void {
  const all = [svg, ...Array.from(svg.querySelectorAll("*"))];
  for (const el of all) {
    for (const attr of Array.from(el.attributes)) {
      expect(
        attr.value,
        `Invalid NaN/Infinity attribute <${el.tagName} ${attr.name}="${attr.value}">`
      ).not.toMatch(/\b(NaN|Infinity|-Infinity)\b/);
    }
  }
}

function makeConsortRows(mismatch = false): GGDataRow<string>[] {
  const items: Array<{ label: string; count: number; type: string; reason?: string }> = [
    { label: "Assessed for eligibility", count: 500, type: "screen" },
    { label: "Excluded", count: 120, type: "exclude", reason: "Ineligible criteria" },
    { label: "Randomized", count: mismatch ? 350 : 380, type: "enroll" },
    { label: "Allocated to intervention", count: mismatch ? 350 : 380, type: "allocate" },
    { label: "Lost to follow-up", count: 30, type: "exclude", reason: "Withdrew consent" },
    { label: "Analyzed", count: mismatch ? 320 : 350, type: "analyze" }
  ];
  return items.map((it, i) => ({
    rowIndex: i,
    x: it.label,
    label: it.label,
    y: it.count,
    color: it.type,
    facetCol: it.reason ?? null,
    tooltipExtras: [],
    selectionId: `consort-${i}`
  }));
}

function makeVpcRows(): GGDataRow<string>[] {
  const times = [0, 1, 2, 4, 8, 12, 24];
  const rows: GGDataRow<string>[] = [];
  let idx = 0;
  for (const t of times) {
    const base = 100 * Math.exp(-0.12 * t) * (t === 0 ? 0.15 : 1);
    for (let rep = 0; rep < 4; rep++) {
      const obs = base * (0.82 + rep * 0.12);
      const sim = base * (0.78 + rep * 0.15);
      rows.push({
        rowIndex: idx,
        x: t,
        y: Number(obs.toFixed(2)),
        y2: Number(sim.toFixed(2)),
        color: "Dose 100mg",
        tooltipExtras: [],
        selectionId: `vpc-${idx}`
      });
      idx++;
    }
  }
  return rows;
}

function makeSpiderRows(): GGDataRow<string>[] {
  const subjects: Array<{ id: string; vals: Array<[number, number]> }> = [
    { id: "S01", vals: [[4, -40], [8, -100], [12, -100]] }, // CR
    { id: "S02", vals: [[4, -20], [8, -45], [12, -38]] },   // PR
    { id: "S03", vals: [[4, 5], [8, -10], [12, 8]] },       // SD
    { id: "S04", vals: [[4, 15], [8, 28], [12, 44]] }       // PD
  ];
  const rows: GGDataRow<string>[] = [];
  let idx = 0;
  for (const s of subjects) {
    for (const [t, pct] of s.vals) {
      rows.push({
        rowIndex: idx,
        label: s.id,
        x: t,
        y: pct,
        color: s.id,
        tooltipExtras: [],
        selectionId: `sp-${idx}`
      });
      idx++;
    }
  }
  return rows;
}

function makeHeorRows(): GGDataRow<string>[] {
  const rows: GGDataRow<string>[] = [];
  for (let i = 0; i < 30; i++) {
    const q = 0.25 + ((i * 7) % 11 - 5) * 0.08;
    const c = 12000 + ((i * 13) % 9 - 4) * 3500 + q * 18000;
    rows.push({
      rowIndex: i,
      x: Number(q.toFixed(3)),
      y: Math.round(c),
      label: `Sim-${i + 1}`,
      color: i % 2 === 0 ? "Arm A" : "Arm B",
      tooltipExtras: [],
      selectionId: `heor-${i}`
    });
  }
  return rows;
}

describe("Clinical v6 renderers", () => {
  describe("renderConsortFlowchart", () => {
    it.each(VIEWPORTS)("renders across %ix%i with zero NaN attrs", (width, height) => {
      const { svg, result } = runRenderer(renderConsortFlowchart, {
        width,
        height,
        rows: makeConsortRows(false)
      });
      expect(result.renderMode).toBe("svg");
      expect(result.markCount).toBe(6);
      expect(svg.querySelectorAll(".ggbi-consort-node-main").length).toBe(4);
      expect(svg.querySelectorAll(".ggbi-consort-node-exclude").length).toBe(2);
      expect(svg.querySelectorAll(".ggbi-consort-edge").length).toBeGreaterThanOrEqual(4);
      expect(svg.querySelector("marker")).not.toBeNull();
      expect(svg.querySelector(".ggbi-consort-warning")).toBeNull();
      assertNoNaNAttrs(svg);
    });

    it("renders conservation warning banner when counts mismatch", () => {
      const { svg } = runRenderer(renderConsortFlowchart, {
        width: 800,
        height: 500,
        rows: makeConsortRows(true)
      });
      expect(svg.querySelector(".ggbi-consort-warning")).not.toBeNull();
      assertNoNaNAttrs(svg);
    });

    it("supports High Contrast mode and interactive mark clicks", () => {
      const { svg, callbacks } = runRenderer(renderConsortFlowchart, {
        width: 800,
        height: 500,
        rows: makeConsortRows(false),
        highContrast: HC_PALETTE
      });
      const marks = svg.querySelectorAll(".ggbi-mark");
      expect(marks.length).toBe(6);
      marks[0].dispatchEvent(new MouseEvent("click", { bubbles: true }));
      expect(callbacks.onSelect).toHaveBeenCalledWith("consort-0", false);
      assertNoNaNAttrs(svg);
    });

    it("renders graceful empty state", () => {
      const { svg, result } = runRenderer(renderConsortFlowchart, {
        width: 800,
        height: 500,
        rows: []
      });
      expect(result.markCount).toBe(0);
      expect(svg.querySelector(".ggbi-empty-state")).not.toBeNull();
      assertNoNaNAttrs(svg);
    });
  });

  describe("renderPkpdVpcSpider", () => {
    it.each(VIEWPORTS)("renders VPC mode across %ix%i with zero NaN attrs", (width, height) => {
      const { svg, result } = runRenderer(renderPkpdVpcSpider, {
        width,
        height,
        rows: makeVpcRows(),
        spec: {
          clinicalV4: { ...DEFAULT_GG_CLINICAL_V4_CONFIG, pkpdMode: "vpc" },
          styling: { ...DEFAULT_GG_SPEC.styling, refLineY: 50, refLineYLabel: "Target" }
        }
      });
      expect(result.markCount).toBeGreaterThan(20);
      expect(svg.querySelector(".ggbi-vpc-sim-band")).not.toBeNull();
      expect(svg.querySelector(".ggbi-vpc-sim-p50")).not.toBeNull();
      expect(svg.querySelector(".ggbi-vpc-obs-p50")).not.toBeNull();
      expect(svg.querySelector(".ggbi-vpc-summary-badge")).not.toBeNull();
      expect(svg.querySelectorAll(".ggbi-vpc-dot").length).toBe(28);
      assertNoNaNAttrs(svg);
    });

    it.each(VIEWPORTS)("renders Spider mode across %ix%i with RECIST lines and badges", (width, height) => {
      const { svg, result, callbacks } = runRenderer(renderPkpdVpcSpider, {
        width,
        height,
        rows: makeSpiderRows(),
        spec: {
          clinicalV4: { ...DEFAULT_GG_CLINICAL_V4_CONFIG, pkpdMode: "spider" }
        }
      });
      expect(result.markCount).toBeGreaterThan(10);
      expect(svg.querySelectorAll(".ggbi-spider-trajectory").length).toBe(4);
      expect(svg.querySelector(".ggbi-spider-ref-pr")).not.toBeNull();
      expect(svg.querySelector(".ggbi-spider-ref-pd")).not.toBeNull();
      const badge = svg.querySelector(".ggbi-spider-summary-badge");
      expect(badge?.textContent).toContain("ORR:");
      expect(badge?.textContent).toContain("PD:");

      const responses = Array.from(svg.querySelectorAll(".ggbi-spider-trajectory")).map((el) =>
        el.getAttribute("data-response")
      );
      expect(responses).toContain("CR");
      expect(responses).toContain("PR");
      expect(responses).toContain("SD");
      expect(responses).toContain("PD");

      const firstMark = svg.querySelector(".ggbi-mark");
      firstMark?.dispatchEvent(new MouseEvent("click", { bubbles: true }));
      expect(callbacks.onSelect).toHaveBeenCalledTimes(1);
      assertNoNaNAttrs(svg);
    });

    it("supports High Contrast mode and empty data fallback in both modes", () => {
      const hc = runRenderer(renderPkpdVpcSpider, {
        width: 800,
        height: 500,
        rows: makeVpcRows(),
        highContrast: HC_PALETTE,
        spec: { clinicalV4: { ...DEFAULT_GG_CLINICAL_V4_CONFIG, pkpdMode: "vpc" } }
      });
      assertNoNaNAttrs(hc.svg);

      const emptyVpc = runRenderer(renderPkpdVpcSpider, {
        width: 800,
        height: 500,
        rows: [],
        spec: { clinicalV4: { ...DEFAULT_GG_CLINICAL_V4_CONFIG, pkpdMode: "vpc" } }
      });
      expect(emptyVpc.result.markCount).toBe(0);
      expect(emptyVpc.svg.querySelector(".ggbi-empty-state")).not.toBeNull();

      const emptySpider = runRenderer(renderPkpdVpcSpider, {
        width: 800,
        height: 500,
        rows: [],
        spec: { clinicalV4: { ...DEFAULT_GG_CLINICAL_V4_CONFIG, pkpdMode: "spider" } }
      });
      expect(emptySpider.result.markCount).toBe(0);
      expect(emptySpider.svg.querySelector(".ggbi-empty-state")).not.toBeNull();
    });
  });

  describe("renderHeorCePlaneCeac", () => {
    it.each(VIEWPORTS)("renders CE Plane mode across %ix%i with ellipse, WTP line, and centroid", (width, height) => {
      const { svg, result, callbacks } = runRenderer(renderHeorCePlaneCeac, {
        width,
        height,
        rows: makeHeorRows(),
        spec: {
          clinicalV4: { ...DEFAULT_GG_CLINICAL_V4_CONFIG, heorMode: "ce_plane", heorWtp: 50000 },
          styling: { ...DEFAULT_GG_SPEC.styling, refLineY: 20000 }
        }
      });
      expect(result.markCount).toBeGreaterThan(30);
      expect(svg.querySelector(".ggbi-heor-ellipse")).not.toBeNull();
      expect(svg.querySelector(".ggbi-heor-wtp-line")).not.toBeNull();
      expect(svg.querySelector(".ggbi-heor-centroid")).not.toBeNull();
      expect(svg.querySelectorAll(".ggbi-heor-quadrant-label").length).toBe(4);
      expect(svg.querySelector(".ggbi-heor-summary-badge")?.textContent).toContain("ICER:");

      const pt = svg.querySelector(".ggbi-heor-point");
      pt?.dispatchEvent(new MouseEvent("click", { bubbles: true }));
      expect(callbacks.onSelect).toHaveBeenCalledTimes(1);
      assertNoNaNAttrs(svg);
    });

    it.each(VIEWPORTS)("renders CEAC mode across %ix%i with WTP marker and 50% guide", (width, height) => {
      const { svg, result } = runRenderer(renderHeorCePlaneCeac, {
        width,
        height,
        rows: makeHeorRows(),
        spec: {
          clinicalV4: { ...DEFAULT_GG_CLINICAL_V4_CONFIG, heorMode: "ceac", heorWtp: 75000 }
        }
      });
      expect(result.markCount).toBeGreaterThan(5);
      expect(svg.querySelector(".ggbi-ceac-curve")).not.toBeNull();
      expect(svg.querySelector(".ggbi-ceac-wtp-marker")).not.toBeNull();
      expect(svg.querySelector(".ggbi-ceac-guide-50")).not.toBeNull();
      expect(svg.querySelector(".ggbi-ceac-summary-badge")?.textContent).toContain("P(CE):");
      assertNoNaNAttrs(svg);
    });

    it("supports High Contrast mode and empty data fallback in both modes", () => {
      const hc = runRenderer(renderHeorCePlaneCeac, {
        width: 800,
        height: 500,
        rows: makeHeorRows(),
        highContrast: HC_PALETTE,
        spec: { clinicalV4: { ...DEFAULT_GG_CLINICAL_V4_CONFIG, heorMode: "ce_plane", heorWtp: 50000 } }
      });
      assertNoNaNAttrs(hc.svg);

      const emptyPlane = runRenderer(renderHeorCePlaneCeac, {
        width: 800,
        height: 500,
        rows: [],
        spec: { clinicalV4: { ...DEFAULT_GG_CLINICAL_V4_CONFIG, heorMode: "ce_plane" } }
      });
      expect(emptyPlane.result.markCount).toBe(0);
      expect(emptyPlane.svg.querySelector(".ggbi-empty-state")).not.toBeNull();

      const emptyCeac = runRenderer(renderHeorCePlaneCeac, {
        width: 800,
        height: 500,
        rows: [],
        spec: { clinicalV4: { ...DEFAULT_GG_CLINICAL_V4_CONFIG, heorMode: "ceac" } }
      });
      expect(emptyCeac.result.markCount).toBe(0);
      expect(emptyCeac.svg.querySelector(".ggbi-empty-state")).not.toBeNull();
    });
  });
});
