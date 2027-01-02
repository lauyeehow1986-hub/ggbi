import { reAdjustFacetBrackets, type GroupSignificanceSummary } from "@ggbi/clinical";
import {
  clearActivePaletteContext,
  computeFacetLayout,
  resolveTheme,
  setActivePaletteContext,
  type GGSpec
} from "@ggbi/core";
import { renderAbSequentialTest } from "./abSequentialTest";
import { renderAbcXyzMatrix } from "./abcXyzMatrix";
import { renderAlluvialMosaic } from "./alluvialMosaic";
import { renderBivariateHexMap } from "./bivariateHexMap";
import { renderBlandAltman } from "./blandAltman";
import { renderBodeNyquistFreq } from "./bodeNyquistFreq";
import { renderBulletVintageCredit } from "./bulletVintageCredit";
import { renderMultiAxisStrip } from "./multiAxisStrip";
import { renderSmithChart } from "./smithChart";
import { renderOdFlowMap } from "./odFlowMap";
import { renderDoeEffectsRsm } from "./doeEffectsRsm";
import { renderBumpRankChart } from "./bumpRankChart";
import { renderCalendarHorizonPyramid } from "./calendarHorizonPyramid";
import { renderCalibrationDca } from "./calibrationDca";
import { renderCandlestickBollinger } from "./candlestickBollinger";
import { mountCanvasLayer } from "./canvasLayer";
import { renderCausalDag } from "./causalDag";
import { renderChordCircos } from "./chordCircos";
import { renderCoefMultiModel } from "./coefMultiModel";
import { renderCohortRetention } from "./cohortRetention";
import { renderCompetingRisksRmst } from "./competingRisksRmst";
import { renderConfusionLiftGain } from "./confusionLiftGain";
import { renderConsortFlowchart } from "./consortFlowchart";
import { renderCorrplotClustered } from "./corrplotClustered";
import { renderDoseResponse4pl } from "./doseResponse4pl";
import { renderDrawdownVar } from "./drawdownVar";
import { renderDriftPsiMonitor } from "./driftPsiMonitor";
import { renderEdishHysLaw } from "./edishHysLaw";
import { renderEfficientFrontier } from "./efficientFrontier";
import { renderEnergySankeyBalance } from "./energySankeyBalance";
import { renderEpiCurveRt } from "./epiCurveRt";
import { renderEventStudyDid } from "./eventStudyDid";
import { renderForestPlot } from "./forestPlot";
import { renderFunnelConversion } from "./funnelConversion";
import { renderFunnelSpiegelhalter } from "./funnelSpiegelhalter";
import { renderGageRrAnova } from "./gageRrAnova";
import { renderGanttCpm } from "./ganttCpm";
import { renderGseaMaPlot } from "./gseaMaPlot";
import { renderHeatmapClustered } from "./heatmapClustered";
import { renderHeorCePlaneCeac } from "./heorCePlaneCeac";
import { renderHexbinContour } from "./hexbinContour";
import { renderHexTileCartogram } from "./hexTileCartogram";
import { renderHrNineBox } from "./hrNineBox";
import { renderIbcsVarianceBridge } from "./ibcsVarianceBridge";
import { renderIshikawaOeeRul } from "./ishikawaOeeRul";
import { renderKaplanMeier } from "./kaplanMeier";
import { renderLikertDiverging } from "./likertDiverging";
import { renderLoadDurationCarpet } from "./loadDurationCarpet";
import { renderLorenzPareto } from "./lorenzPareto";
import { renderLossTriangle } from "./lossTriangle";
import { renderMaccAbatement } from "./maccAbatement";
import { renderManhattanQq } from "./manhattanQq";
import { renderMarimekkoMekko } from "./marimekkoMekko";
import { renderMethodComparisonPb } from "./methodComparisonPb";
import { renderMmmSaturationCurve } from "./mmmSaturationCurve";
import { renderMultivariateSpc } from "./multivariateSpc";
import { renderNetworkGraph } from "./networkGraph";
import { renderOncologyWaterfallSwimmer } from "./oncologyWaterfallSwimmer";
import { renderOncoprintMatrix } from "./oncoprintMatrix";
import { renderParallelCoords } from "./parallelCoords";
import { renderPayEquityBand } from "./payEquityBand";
import { renderPcaUmapBiplot } from "./pcaUmapBiplot";
import { renderPdpIcePlot } from "./pdpIcePlot";
import { renderPhyloTreeGgtree } from "./phyloTreeGgtree";
import { renderPkpdVpcSpider } from "./pkpdVpcSpider";
import { renderPolarWindRose } from "./polarWindRose";
import { renderProcessCapability } from "./processCapability";
import { renderProcessMiningDfg } from "./processMiningDfg";
import { renderRaincloud } from "./raincloud";
import { renderRegressionDiagnostics } from "./regressionDiagnostics";
import { renderRidgeline } from "./ridgeline";
import { renderRocDelong } from "./rocDelong";
import { renderScatterRepel } from "./scatterRepel";
import { renderScrnaDotplot } from "./scrnaDotplot";
import { renderShapBeeswarm } from "./shapBeeswarm";
import {
  buildGroupSummaryFromRows,
  renderSignificanceBrackets
} from "./significanceBrackets";
import { renderSpcControlSuite } from "./spcControlSuite";
import { renderSplomPairs } from "./splomPairs";
import { renderStlAcfTimeseries } from "./stlAcfTimeseries";
import {
  clearActiveColumnFormats,
  elSvg,
  safeNum,
  setActiveColumnFormats,
  truncateLabel
} from "./svgHelpers";
import { renderTaylorDiagram } from "./taylorDiagram";
import { renderTernaryDiagram } from "./ternaryDiagram";
import type {
  GGColumnFormats,
  GGColumnLabels,
  PanelRenderContext,
  PanelRenderResult,
  RenderChartCallbacks,
  RenderChartInput,
  RenderChartResult,
  TooltipItem,
  TooltipPayload
} from "./types";
import { renderUpSetPlot } from "./upsetPlot";
import { renderViolinBeeswarm } from "./violinBeeswarm";
import { renderWeibullReliability } from "./weibullReliability";
import { renderYieldCurveNss } from "./yieldCurveNss";

export type {
  GGColumnFormats,
  GGColumnLabels,
  PanelRenderContext,
  PanelRenderResult,
  RenderChartCallbacks,
  RenderChartInput,
  RenderChartResult,
  TooltipItem,
  TooltipPayload
};

let clipCounter = 0;

const ROW_LEVEL_SENSITIVE_PRESETS: ReadonlySet<GGSpec["preset"]> = new Set([
  "kaplan_meier",
  "roc_delong",
  "confusion_lift_gain",
  "drift_psi_monitor",
  "competing_risks_rmst",
  "calibration_dca",
  "process_capability",
  "weibull_reliability",
  "ab_sequential_test"
]);

function shouldShowDedupHint<TSelectionId>(
  spec: GGSpec,
  rows: ReadonlyArray<{ label?: string | null; tooltipExtras: Array<{ displayName: string; value: string }> }>,
  viewport: { width: number; height: number }
): boolean {
  if (!ROW_LEVEL_SENSITIVE_PRESETS.has(spec.preset)) {
    return false;
  }
  if (viewport.width < 360 || viewport.height < 240) {
    return false;
  }
  if (rows.length === 0 || rows.length >= 30) {
    return false;
  }
  const hasTooltips = rows.some((r) => r.tooltipExtras && r.tooltipExtras.length > 0);
  if (hasTooltips) {
    return false;
  }
  const labelSet = new Set<string>();
  for (let i = 0; i < rows.length; i++) {
    const lbl = rows[i].label;
    if (lbl !== null && lbl !== undefined && String(lbl).trim() !== "") {
      labelSet.add(String(lbl).trim());
    }
  }
  // If user bound a unique label/ID column matching every row, suppress hint.
  if (labelSet.size === rows.length && rows.length > 1) {
    return false;
  }
  return true;
}

function mountDedupDetectorPill(container: HTMLElement, isDark: boolean): void {
  const pill = document.createElement("div");
  pill.className = isDark ? "ggbi-dedup-pill ggbi-dedup-pill-dark" : "ggbi-dedup-pill";
  pill.setAttribute("role", "note");
  pill.setAttribute("data-ggbi-dedup-hint", "true");

  const text = document.createElement("span");
  text.textContent =
    "Tip: Bind a unique Row ID to Tooltips if duplicate rows were collapsed by Power BI.";
  pill.appendChild(text);

  const dismiss = document.createElement("button");
  dismiss.type = "button";
  dismiss.className = "ggbi-dedup-dismiss";
  dismiss.setAttribute("aria-label", "Dismiss row ID tip");
  dismiss.textContent = "×";
  dismiss.addEventListener("click", (evt) => {
    evt.stopPropagation();
    if (pill.parentElement) {
      pill.parentElement.removeChild(pill);
    }
  });
  pill.appendChild(dismiss);

  container.appendChild(pill);
}

function dispatchPreset<TSelectionId>(
  preset: GGSpec["preset"],
  ctx: PanelRenderContext<TSelectionId>
): PanelRenderResult {
  switch (preset) {
    case "scatter_repel":
      return renderScatterRepel(ctx);
    case "funnel_spiegelhalter":
      return renderFunnelSpiegelhalter(ctx);
    case "funnel_conversion":
      return renderFunnelConversion(ctx);
    case "heatmap_clustered":
      return renderHeatmapClustered(ctx);
    case "raincloud":
      return renderRaincloud(ctx);
    case "ridgeline":
      return renderRidgeline(ctx);
    case "violin_beeswarm":
      return renderViolinBeeswarm(ctx);
    case "kaplan_meier":
      return renderKaplanMeier(ctx);
    case "forest_plot":
      return renderForestPlot(ctx);
    case "bland_altman":
      return renderBlandAltman(ctx);
    case "significance_brackets":
      return renderSignificanceBrackets(ctx);
    case "oncology_waterfall_swimmer":
      return renderOncologyWaterfallSwimmer(ctx);
    case "roc_delong":
      return renderRocDelong(ctx);
    case "upset_plot":
      return renderUpSetPlot(ctx);
    case "spc_control_suite":
      return renderSpcControlSuite(ctx);
    case "corrplot_clustered":
      return renderCorrplotClustered(ctx);
    case "pca_umap_biplot":
      return renderPcaUmapBiplot(ctx);
    case "shap_beeswarm":
      return renderShapBeeswarm(ctx);
    case "alluvial_mosaic":
      return renderAlluvialMosaic(ctx);
    case "hexbin_contour":
      return renderHexbinContour(ctx);
    case "competing_risks_rmst":
      return renderCompetingRisksRmst(ctx);
    case "calibration_dca":
      return renderCalibrationDca(ctx);
    case "dose_response_4pl":
      return renderDoseResponse4pl(ctx);
    case "process_capability":
      return renderProcessCapability(ctx);
    case "multivariate_spc":
      return renderMultivariateSpc(ctx);
    case "gage_rr_anova":
      return renderGageRrAnova(ctx);
    case "efficient_frontier":
      return renderEfficientFrontier(ctx);
    case "drawdown_var":
      return renderDrawdownVar(ctx);
    case "loss_triangle":
      return renderLossTriangle(ctx);
    case "ibcs_variance_bridge":
      return renderIbcsVarianceBridge(ctx);
    case "yield_curve_nss":
      return renderYieldCurveNss(ctx);
    case "manhattan_qq":
      return renderManhattanQq(ctx);
    case "oncoprint_matrix":
      return renderOncoprintMatrix(ctx);
    case "gsea_ma_plot":
      return renderGseaMaPlot(ctx);
    case "chord_circos":
      return renderChordCircos(ctx);
    case "weibull_reliability":
      return renderWeibullReliability(ctx);
    case "lorenz_pareto":
      return renderLorenzPareto(ctx);
    case "ternary_diagram":
      return renderTernaryDiagram(ctx);
    case "gantt_cpm":
      return renderGanttCpm(ctx);
    case "polar_wind_rose":
      return renderPolarWindRose(ctx);
    case "network_graph":
      return renderNetworkGraph(ctx);
    case "causal_dag":
      return renderCausalDag(ctx);
    case "marimekko_mekko":
      return renderMarimekkoMekko(ctx);
    case "stl_acf_timeseries":
      return renderStlAcfTimeseries(ctx);
    case "cohort_retention":
      return renderCohortRetention(ctx);
    case "hex_tile_cartogram":
      return renderHexTileCartogram(ctx);
    case "confusion_lift_gain":
      return renderConfusionLiftGain(ctx);
    case "pdp_ice_plot":
      return renderPdpIcePlot(ctx);
    case "drift_psi_monitor":
      return renderDriftPsiMonitor(ctx);
    case "ab_sequential_test":
      return renderAbSequentialTest(ctx);
    case "consort_flowchart":
      return renderConsortFlowchart(ctx);
    case "pkpd_vpc_spider":
      return renderPkpdVpcSpider(ctx);
    case "heor_ce_plane_ceac":
      return renderHeorCePlaneCeac(ctx);
    case "candlestick_bollinger":
      return renderCandlestickBollinger(ctx);
    case "bullet_vintage_credit":
      return renderBulletVintageCredit(ctx);
    case "process_mining_dfg":
      return renderProcessMiningDfg(ctx);
    case "ishikawa_oee_rul":
      return renderIshikawaOeeRul(ctx);
    case "phylo_tree_ggtree":
      return renderPhyloTreeGgtree(ctx);
    case "scrna_dotplot":
      return renderScrnaDotplot(ctx);
    case "calendar_horizon_pyramid":
      return renderCalendarHorizonPyramid(ctx);
    case "likert_diverging":
      return renderLikertDiverging(ctx);
    case "bump_rank_chart":
      return renderBumpRankChart(ctx);
    case "event_study_did":
      return renderEventStudyDid(ctx);
    case "coef_multi_model":
      return renderCoefMultiModel(ctx);
    case "mmm_saturation_curve":
      return renderMmmSaturationCurve(ctx);
    case "parallel_coords":
      return renderParallelCoords(ctx);
    case "method_comparison_pb":
      return renderMethodComparisonPb(ctx);
    case "bivariate_hex_map":
      return renderBivariateHexMap(ctx);
    case "taylor_diagram":
      return renderTaylorDiagram(ctx);
    case "regression_diagnostics":
      return renderRegressionDiagnostics(ctx);
    case "macc_abatement":
      return renderMaccAbatement(ctx);
    case "energy_sankey_balance":
      return renderEnergySankeyBalance(ctx);
    case "load_duration_carpet":
      return renderLoadDurationCarpet(ctx);
    case "hr_nine_box":
      return renderHrNineBox(ctx);
    case "pay_equity_band":
      return renderPayEquityBand(ctx);
    case "abc_xyz_matrix":
      return renderAbcXyzMatrix(ctx);
    case "edish_hys_law":
      return renderEdishHysLaw(ctx);
    case "epi_curve_rt":
      return renderEpiCurveRt(ctx);
    case "splom_pairs":
      return renderSplomPairs(ctx);
    case "bode_nyquist_freq":
      return renderBodeNyquistFreq(ctx);
    case "multi_axis_strip":
      return renderMultiAxisStrip(ctx);
    case "smith_chart":
      return renderSmithChart(ctx);
    case "od_flow_map":
      return renderOdFlowMap(ctx);
    case "doe_effects_rsm":
      return renderDoeEffectsRsm(ctx);
  }
}

export function renderChart<TSelectionId = unknown>(
  input: RenderChartInput<TSelectionId>
): RenderChartResult {
  const {
    container,
    rows,
    spec,
    columnLabels,
    columnFormats,
    highContrast,
    callbacks
  } = input;

  const viewport = {
    width: Math.max(120, safeNum(input.viewport.width, 600)),
    height: Math.max(100, safeNum(input.viewport.height, 400))
  };
  const canvasThreshold = input.canvasThreshold ?? 2500;
  const theme = resolveTheme(spec.theme, highContrast, spec.styling?.fontScale ?? 1);
  const resolvedColumnLabels: GGColumnLabels = {
    ...columnLabels,
    x:
      spec.styling?.customXTitle && spec.styling.customXTitle.trim() !== ""
        ? spec.styling.customXTitle.trim()
        : columnLabels.x,
    y:
      spec.styling?.customYTitle && spec.styling.customYTitle.trim() !== ""
        ? spec.styling.customYTitle.trim()
        : columnLabels.y
  };

  // Safe DOM clear (never innerHTML)
  while (container.firstChild) {
    container.removeChild(container.firstChild);
  }
  container.style.position = container.style.position || "relative";

  // Auto-detect facet mode when facetRow or facetCol are bound
  const hasFacetRow = rows.some((r) => r.facetRow !== null && r.facetRow !== undefined && String(r.facetRow).trim() !== "");
  const hasFacetCol = rows.some((r) => r.facetCol !== null && r.facetCol !== undefined && String(r.facetCol).trim() !== "");
  const requestedMode = spec.facet?.mode;
  const suppressAutoFacet =
    spec.preset === "spc_control_suite" ||
    spec.preset === "oncology_waterfall_swimmer" ||
    (spec.preset === "alluvial_mosaic" && spec.analytics?.categoricalMode !== "mosaic") ||
    spec.preset === "competing_risks_rmst" ||
    spec.preset === "calibration_dca" ||
    spec.preset === "multivariate_spc" ||
    spec.preset === "gage_rr_anova" ||
    spec.preset === "efficient_frontier" ||
    spec.preset === "loss_triangle" ||
    spec.preset === "manhattan_qq" ||
    spec.preset === "oncoprint_matrix" ||
    spec.preset === "gsea_ma_plot" ||
    spec.preset === "chord_circos" ||
    spec.preset === "gantt_cpm" ||
    spec.preset === "network_graph" ||
    spec.preset === "causal_dag" ||
    spec.preset === "cohort_retention" ||
    spec.preset === "hex_tile_cartogram" ||
    spec.preset === "consort_flowchart" ||
    spec.preset === "process_mining_dfg" ||
    spec.preset === "phylo_tree_ggtree" ||
    spec.preset === "scrna_dotplot" ||
    spec.preset === "confusion_lift_gain" ||
    spec.preset === "likert_diverging" ||
    spec.preset === "parallel_coords" ||
    spec.preset === "bivariate_hex_map" ||
    spec.preset === "taylor_diagram" ||
    spec.preset === "regression_diagnostics" ||
    spec.preset === "smith_chart" ||
    spec.preset === "od_flow_map";
  const facetMode: "none" | "wrap" | "grid" =
    requestedMode && requestedMode !== "none"
      ? requestedMode
      : suppressAutoFacet
        ? "none"
        : hasFacetRow && hasFacetCol
          ? "grid"
          : hasFacetRow || hasFacetCol
            ? "wrap"
            : "none";

  const isCompact = viewport.width < 360 || viewport.height < 240;
  const hasCategoricalYLabels =
    spec.preset === "ridgeline" ||
    spec.preset === "corrplot_clustered" ||
    spec.preset === "shap_beeswarm" ||
    ((spec.preset === "raincloud" || spec.preset === "violin_beeswarm") && spec.coordFlip) ||
    (spec.preset === "bland_altman" &&
      rows.some(
        (r) => typeof r.x === "string" && r.x.trim() !== "" && Number.isNaN(Number(r.x.trim()))
      ));
  let dynamicLeftMargin = isCompact ? 38 : 56;
  if (hasCategoricalYLabels && !isCompact) {
    let maxCatLen = 0;
    for (const r of rows) {
      if (r.x !== null && r.x !== undefined) {
        const len = String(r.x).trim().length;
        if (len > maxCatLen) {
          maxCatLen = len;
        }
      }
    }
    const cappedLen = Math.min(20, maxCatLen);
    dynamicLeftMargin = Math.min(
      Math.floor(viewport.width * 0.24),
      Math.max(56, Math.ceil(cappedLen * 6.4 + 22))
    );
  }
  const margins =
    spec.preset === "forest_plot"
      ? { top: 14, right: 14, bottom: 44, left: 16 }
      : spec.preset === "funnel_conversion"
        ? { top: 12, right: 12, bottom: 12, left: 12 }
        : spec.preset === "upset_plot"
          ? { top: isCompact ? 10 : 16, right: isCompact ? 10 : 18, bottom: isCompact ? 14 : 24, left: isCompact ? 10 : 16 }
          : spec.preset === "gage_rr_anova"
            ? { top: isCompact ? 8 : 12, right: isCompact ? 10 : 16, bottom: isCompact ? 16 : 24, left: isCompact ? 28 : 40 }
            : spec.preset === "heatmap_clustered"
            ? { top: 16, right: 14, bottom: isCompact ? 28 : 44, left: isCompact ? 28 : 54 }
            : spec.preset === "spc_control_suite"
              ? {
                  top: isCompact ? 14 : 20,
                  right: isCompact ? 54 : 76,
                  bottom: isCompact ? 30 : 44,
                  left: isCompact ? 40 : 56
                }
              : {
                  top: isCompact ? 14 : 20,
                  right: isCompact ? 12 : 20,
                  bottom: isCompact ? 30 : 44,
                  left: dynamicLeftMargin
                };

  const facetLayout = computeFacetLayout(rows, viewport, {
    mode: facetMode,
    ncol: spec.facet?.ncol,
    scales: spec.facet?.scales ?? "fixed",
    margins,
    panelGapX: isCompact ? 8 : 14,
    panelGapY: isCompact ? 10 : 18,
    stripHeight: isCompact ? 16 : 22
  });

  const svg = elSvg("svg", {
    class: "ggbi-svg",
    width: viewport.width,
    height: viewport.height,
    viewBox: `0 0 ${viewport.width} ${viewport.height}`,
    role: "img",
    "aria-label": `ggBI ${spec.preset} chart`
  });
  svg.style.display = "block";
  svg.style.position = "relative";
  svg.style.zIndex = "1";

  const defs = elSvg("defs");
  svg.appendChild(defs);

  // Outer background click/contextmenu clears selection across empty panel whitespace too
  if (callbacks.allowInteractions !== false) {
    svg.addEventListener("click", () => {
      callbacks.onClearSelection();
    });
    svg.addEventListener("contextmenu", (evt: Event) => {
      evt.preventDefault();
      const me = evt as MouseEvent;
      callbacks.onContextMenu(null, { x: safeNum(me.clientX), y: safeNum(me.clientY) });
    });
  }

  const bgRect = elSvg("rect", {
    class: "ggbi-chart-bg",
    x: 0,
    y: 0,
    width: viewport.width,
    height: viewport.height,
    fill: theme.background
  });
  svg.appendChild(bgRect);

  container.appendChild(svg);

  // Lazy Canvas2D layer (mounted behind SVG only when a panel exceeds canvasThreshold)
  let sharedCanvasCtx: CanvasRenderingContext2D | null = null;
  let canvasMounted = false;
  const ensureCanvas = (markCount: number): CanvasRenderingContext2D | null => {
    if (!canvasMounted) {
      const canvas = mountCanvasLayer(container, viewport, markCount);
      sharedCanvasCtx = canvas.getContext?.("2d") ?? null;
      canvasMounted = true;
      // Make outer SVG background transparent so canvas shows through cleanly
      bgRect.setAttribute("fill", "transparent");
      container.style.backgroundColor = theme.background;
    }
    return sharedCanvasCtx;
  };

  // Facet-wide p-value re-adjustment when pAdjustScope === "facet"
  const needsFacetSignificance =
    (spec.preset === "significance_brackets" ||
      ((spec.preset === "violin_beeswarm" || spec.preset === "raincloud") &&
        Boolean(spec.clinical?.showBracketsOnDistributions) &&
        !spec.coordFlip)) &&
    spec.clinical?.pAdjustScope === "facet" &&
    facetLayout.panels.length > 1;

  const adjustedFacetSummaries = new Map<number, GroupSignificanceSummary>();
  if (needsFacetSignificance) {
    const rawEntries: Array<{ panelIndex: number; summary: GroupSignificanceSummary }> = [];
    const comparisonTest = spec.clinical?.comparisonTest ?? "wilcoxon";
    const pAdjustMethod = spec.clinical?.pAdjustMethod ?? "BH";
    facetLayout.panels.forEach((panel, panelIndex) => {
      const summary = buildGroupSummaryFromRows(panel.rows, comparisonTest, pAdjustMethod);
      if (summary) {
        rawEntries.push({ panelIndex, summary });
      }
    });
    if (rawEntries.length > 0) {
      const adjusted = reAdjustFacetBrackets(
        rawEntries.map((e) => e.summary),
        pAdjustMethod
      );
      rawEntries.forEach((entry, idx) => {
        const res = adjusted[idx];
        if (res) {
          adjustedFacetSummaries.set(entry.panelIndex, res);
        }
      });
    }
  }

  let hasHybridCanvas = false;
  let totalMarks = 0;
  let totalLabels = 0;

  setActivePaletteContext(spec.styling?.reportThemeColors, spec.styling?.seriesColors);
  setActiveColumnFormats(columnFormats);
  try {
    facetLayout.panels.forEach((panel, panelIndex) => {
      const clipId = `ggbi-clip-${++clipCounter}`;
      const clipPath = elSvg("clipPath", { id: clipId });
      clipPath.appendChild(
        elSvg("rect", {
          x: Math.max(0, panel.rect.x - 2),
          y: Math.max(0, panel.rect.y - 2),
          width: Math.max(0, panel.rect.width + 4),
          height: Math.max(0, panel.rect.height + 4)
        })
      );
      defs.appendChild(clipPath);

      // Facet strip header
      if (panel.stripRect && panel.stripLabel) {
        const sr = panel.stripRect;
        svg.appendChild(
          elSvg("rect", {
            class: "ggbi-facet-strip",
            x: sr.x,
            y: sr.y,
            width: Math.max(0, sr.width),
            height: Math.max(0, sr.height),
            fill: theme.stripBackground,
            stroke: theme.stripBorder,
            "stroke-width": 1
          })
        );
        svg.appendChild(
          elSvg(
            "text",
            {
              class: "ggbi-facet-strip-label",
              x: sr.x + sr.width * 0.5,
              y: sr.y + sr.height * 0.5 + (isCompact ? 3 : 3.5),
              fill: theme.stripText,
              "font-family": theme.fontFamily,
              "font-size": isCompact ? 9 : theme.fontSizeStrip,
              "font-weight": "600",
              "text-anchor": "middle"
            },
            truncateLabel(panel.stripLabel, Math.max(8, Math.floor(sr.width / 6.5)))
          )
        );
      }

      const panelGroup = elSvg("g", {
        class: "ggbi-panel",
        "data-panel-id": panel.id
      });
      svg.appendChild(panelGroup);

      const ctx: PanelRenderContext<TSelectionId> = {
        svg,
        panelGroup,
        defs,
        container,
        viewport,
        panelRect: panel.rect,
        panelId: panel.id,
        panelIndex,
        panelCount: facetLayout.panels.length,
        rows: panel.rows,
        spec,
        theme,
        columnLabels: resolvedColumnLabels,
        columnFormats,
        highContrast,
        canvasThreshold,
        canvasCtx: sharedCanvasCtx,
        ensureCanvas,
        xDomain: panel.xDomain,
        yDomain: panel.yDomain,
        callbacks,
        clipId,
        precomputedSignificance: adjustedFacetSummaries.get(panelIndex)
      };

      const res = dispatchPreset(spec.preset, ctx);
      if (res.renderMode === "hybrid_canvas") {
        hasHybridCanvas = true;
      }
      totalMarks += res.markCount;
      totalLabels += res.visibleLabelCount;
    });
  } finally {
    clearActiveColumnFormats();
    clearActivePaletteContext();
  }

  const overallMode: "svg" | "hybrid_canvas" = hasHybridCanvas ? "hybrid_canvas" : "svg";

  // In hybrid canvas mode, make panel backgrounds transparent so canvas marks are visible
  if (hasHybridCanvas) {
    const panelBgs = svg.querySelectorAll(".ggbi-panel-bg");
    for (let i = 0; i < panelBgs.length; i++) {
      panelBgs[i].setAttribute("fill", "transparent");
    }
  }

  if (shouldShowDedupHint(spec, rows, viewport)) {
    mountDedupDetectorPill(container, theme.isDark);
  }

  return {
    preset: spec.preset,
    renderMode: overallMode,
    panelCount: facetLayout.panels.length,
    markCount: totalMarks,
    visibleLabelCount: totalLabels
  };
}
