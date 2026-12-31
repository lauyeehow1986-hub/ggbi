import {
  DEFAULT_GG_OMICS_V5_CONFIG,
  createLinearScale,
  type GGDataRow
} from "@ggbi/core";
import {
  computeGseaRunningScore,
  computeMaPlotStats,
  type GseaRankedItem,
  type MaPointInput
} from "@ggbi/omics";
import {
  attachCanvasPointHitOverlay,
  drawCanvasPoints,
  type CanvasPointItem
} from "./canvasLayer";
import { renderRepelLabels, type RepelTextRequest } from "./repelOverlay";
import {
  attachMarkInteractivity,
  buildAreaPath,
  buildLinePath,
  buildNumericTicks,
  buildRowTooltip,
  createStyledYScale,
  drawAxesAndGrid,
  drawCustomReferenceLines,
  elSvg,
  extentOf,
  formatNum,
  formatPValue,
  safeNum,
  toNumericX
} from "./svgHelpers";
import type { PanelRenderContext, PanelRenderResult } from "./types";

function isDarkBg(hex: string): boolean {
  const m = /^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/.exec(hex.trim());
  if (!m) return false;
  const raw = m[1];
  const full = raw.length === 3 ? raw[0] + raw[0] + raw[1] + raw[1] + raw[2] + raw[2] : raw;
  const r = parseInt(full.slice(0, 2), 16);
  const g = parseInt(full.slice(2, 4), 16);
  const b = parseInt(full.slice(4, 6), 16);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b < 110;
}

function drawEmptyHint<TSelectionId>(
  ctx: PanelRenderContext<TSelectionId>,
  message: string
): PanelRenderResult {
  const { panelGroup, panelRect, theme } = ctx;
  panelGroup.appendChild(
    elSvg(
      "text",
      {
        class: "ggbi-empty-state",
        x: safeNum(panelRect.x + panelRect.width * 0.5),
        y: safeNum(panelRect.y + panelRect.height * 0.5),
        fill: theme.textMuted,
        "font-family": theme.fontFamily,
        "font-size": Math.max(10, Math.min(12, theme.fontSizeLabel + 1)),
        "text-anchor": "middle"
      },
      message
    )
  );
  return { renderMode: "svg", markCount: 0, visibleLabelCount: 0 };
}

function parseIsHit<TSelectionId>(row: GGDataRow<TSelectionId>): boolean {
  if (row.color !== null && row.color !== undefined) {
    if (typeof row.color === "number") {
      return row.color > 0;
    }
    const token = String(row.color).trim().toLowerCase();
    if (
      token === "" ||
      token === "0" ||
      token === "false" ||
      token === "no" ||
      token === "n" ||
      token === "miss" ||
      token === "bg" ||
      token === "background" ||
      token === "other" ||
      token === "none"
    ) {
      return false;
    }
    return true;
  }
  if (typeof row.y2 === "number" && Number.isFinite(row.y2)) {
    return row.y2 > 0;
  }
  return false;
}

function renderMaMode<TSelectionId>(
  ctx: PanelRenderContext<TSelectionId>
): PanelRenderResult {
  const { panelGroup, panelRect, rows, spec, theme, columnLabels, highContrast, callbacks, clipId } = ctx;
  const isDark = isDarkBg(theme.panelBackground);

  const validRows: GGDataRow<TSelectionId>[] = [];
  const inputs: MaPointInput[] = [];

  for (let i = 0; i < rows.length; i++) {
    const r = rows[i];
    const baseMean = toNumericX(r.x);
    const log2Fc = typeof r.y === "number" && Number.isFinite(r.y) ? r.y : null;
    if (baseMean === null || log2Fc === null) {
      continue;
    }
    const pValue =
      typeof r.y2 === "number" && Number.isFinite(r.y2) && r.y2 >= 0 ? r.y2 : undefined;
    const label = r.label !== null && r.label !== undefined && String(r.label).trim() !== ""
      ? String(r.label).trim()
      : undefined;
    validRows.push(r);
    inputs.push({ label, baseMean, log2Fc, pValue });
  }

  if (inputs.length === 0) {
    return drawEmptyHint(
      ctx,
      "Bind BaseMean (X), log2FC (Y), and optional P-value (Y2) for MA plot."
    );
  }

  const ma = computeMaPlotStats(inputs, {
    logScale: "auto",
    fcThreshold: 1,
    pThreshold: 0.05
  });

  if (ma.points.length === 0) {
    return drawEmptyHint(ctx, "No valid points for MA plot.");
  }

  const xDomain = extentOf(ma.points.map((p) => p.a), 0.05);
  const yExt = extentOf(
    [...ma.points.map((p) => p.m), ma.fcThreshold, -ma.fcThreshold, 0],
    0.08
  );
  const xScale = createLinearScale(xDomain, [panelRect.x, panelRect.x + panelRect.width]);
  const yScale = createStyledYScale(yExt, panelRect.y + panelRect.height, panelRect.y, spec.styling);

  const xTitle = columnLabels.x
    ? `${columnLabels.x}${ma.resolvedLogScale === "raw" ? " (log2)" : ""}`
    : "A (log2 mean)";
  const yTitle = columnLabels.y ?? "M (log2 fold change)";

  drawAxesAndGrid(panelGroup, panelRect, theme, {
    xTicks: buildNumericTicks(xScale, panelRect.width, 1),
    yTicks: buildNumericTicks(yScale, panelRect.height, 1, ctx.columnFormats?.y),
    xTitle: ctx.panelCount === 1 ? xTitle : undefined,
    yTitle: ctx.panelCount === 1 ? yTitle : undefined
  });

  const colors = highContrast?.isHighContrast
    ? {
        up: highContrast.bad ?? highContrast.foreground,
        down: highContrast.hyperlink ?? highContrast.foreground,
        ns: highContrast.foregroundNeutralSecondary ?? highContrast.foreground
      }
    : {
        up: isDark ? "#fb7185" : "#D55E00",
        down: isDark ? "#60a5fa" : "#0072B2",
        ns: isDark ? "#64748b" : "#94a3b8"
      };

  // Horizontal threshold lines (M = 0, ±fcThreshold)
  const refs = elSvg("g", { class: "ggbi-ma-thresholds" });
  const zeroY = safeNum(yScale.scale(0));
  if (zeroY >= panelRect.y && zeroY <= panelRect.y + panelRect.height) {
    refs.appendChild(
      elSvg("line", {
        class: "ggbi-ma-zero-line",
        x1: safeNum(panelRect.x),
        y1: zeroY,
        x2: safeNum(panelRect.x + panelRect.width),
        y2: zeroY,
        stroke: theme.axisLine,
        "stroke-width": 1.1,
        opacity: 0.75
      })
    );
  }
  for (const thr of [ma.fcThreshold, -ma.fcThreshold]) {
    const ty = safeNum(yScale.scale(thr));
    if (ty >= panelRect.y && ty <= panelRect.y + panelRect.height) {
      refs.appendChild(
        elSvg("line", {
          class: "ggbi-ma-threshold",
          x1: safeNum(panelRect.x),
          y1: ty,
          x2: safeNum(panelRect.x + panelRect.width),
          y2: ty,
          stroke: thr > 0 ? colors.up : colors.down,
          "stroke-width": 1,
          "stroke-dasharray": "4,3",
          opacity: 0.8
        })
      );
    }
  }
  panelGroup.appendChild(refs);

  const plotted = ma.points.map((pt, i) => ({
    pt,
    row: validRows[i],
    px: safeNum(xScale.scale(pt.a)),
    py: safeNum(yScale.scale(pt.m)),
    fill: pt.status === "up" ? colors.up : pt.status === "down" ? colors.down : colors.ns,
    r: pt.status === "ns" ? (panelRect.width < 280 ? 2.1 : 2.6) : (panelRect.width < 280 ? 3.0 : 3.7)
  }));

  const buildMaTooltip = (item: (typeof plotted)[number]) =>
    buildRowTooltip(item.row, columnLabels, [
      { displayName: "A (log2 mean)", value: formatNum(item.pt.a, 2) },
      { displayName: "M (log2FC)", value: formatNum(item.pt.m, 3) },
      ...(item.pt.pValue !== undefined
        ? [{ displayName: "P-value", value: formatPValue(item.pt.pValue) }]
        : []),
      { displayName: "DE Status", value: item.pt.status.toUpperCase() }
    ]);

  const marksGroup = elSvg("g", { class: "ggbi-marks", "clip-path": `url(#${clipId})` });
  const useCanvas = plotted.length > ctx.canvasThreshold;
  let renderMode: "svg" | "hybrid_canvas" = "svg";

  if (useCanvas) {
    renderMode = "hybrid_canvas";
    const c2d = ctx.ensureCanvas(plotted.length);
    const canvasItems: CanvasPointItem<TSelectionId>[] = plotted.map((item) => ({
      x: item.px,
      y: item.py,
      r: item.r * 0.85,
      fill: item.fill,
      opacity: item.pt.status === "ns" ? 0.55 : 0.9,
      rowIndex: item.row.rowIndex,
      selectionId: item.row.selectionId,
      tooltip: buildMaTooltip(item)
    }));
    drawCanvasPoints(c2d, canvasItems);
    attachCanvasPointHitOverlay(panelGroup, panelRect, canvasItems, callbacks);
  } else {
    const strokeCol = highContrast?.isHighContrast ? highContrast.background : theme.panelBackground;
    for (const item of plotted) {
      const isDe = item.pt.status !== "ns";
      const circle = elSvg("circle", {
        class: isDe ? "ggbi-ma-de-point" : "ggbi-ma-point",
        cx: item.px,
        cy: item.py,
        r: item.r,
        fill: item.fill,
        stroke: isDe ? strokeCol : "none",
        "stroke-width": isDe ? 0.7 : 0
      });
      attachMarkInteractivity(circle, {
        rowIndex: item.row.rowIndex,
        ariaLabel: `${item.pt.label ? `${item.pt.label}: ` : ""}M=${formatNum(item.pt.m, 2)} (${item.pt.status})`,
        selectionId: item.row.selectionId,
        tooltip: buildMaTooltip(item),
        callbacks,
        theme,
        highContrast,
        baseOpacity: isDe ? 0.92 : 0.65
      });
      marksGroup.appendChild(circle);
    }
  }
  panelGroup.appendChild(marksGroup);

  drawCustomReferenceLines(
    panelGroup,
    panelRect,
    theme,
    spec.styling,
    { xScale: (v) => xScale.scale(v), yScale: (v) => yScale.scale(v) },
    highContrast
  );

  // Summary badge
  if (panelRect.width >= 200) {
    panelGroup.appendChild(
      elSvg(
        "text",
        {
          class: "ggbi-ma-summary",
          x: safeNum(panelRect.x + panelRect.width - 6),
          y: safeNum(panelRect.y + 13),
          fill: theme.textSecondary,
          "font-family": theme.fontFamily,
          "font-size": 9,
          "font-weight": "600",
          "text-anchor": "end"
        },
        `Up: ${ma.upCount} · Down: ${ma.downCount} · NS: ${ma.nsCount}`
      )
    );
  }

  // Repel labels for top DE / labeled genes
  const labelCandidates = plotted
    .filter((item) => item.pt.label && (item.pt.status !== "ns" || plotted.length <= 30))
    .slice()
    .sort((a, b) => Math.abs(b.pt.m) - Math.abs(a.pt.m))
    .slice(0, 18);

  const labelRequests: RepelTextRequest[] = labelCandidates.map((item, idx) => ({
    id: `ma-${idx}-${item.row.rowIndex}`,
    text: item.pt.label!,
    anchorX: item.px,
    anchorY: item.py,
    pointRadius: item.r,
    priority: Math.abs(item.pt.m),
    color: item.pt.status === "ns" ? theme.textSecondary : item.fill
  }));

  const visibleLabelCount = renderRepelLabels(
    panelGroup,
    labelRequests,
    {
      left: panelRect.x,
      top: panelRect.y,
      right: panelRect.x + panelRect.width,
      bottom: panelRect.y + panelRect.height
    },
    spec,
    theme,
    labelCandidates.map((item) => ({ x: item.px, y: item.py, radius: item.r })),
    { maxLabels: 18 }
  );

  return { renderMode, markCount: plotted.length, visibleLabelCount };
}

function renderGseaMode<TSelectionId>(
  ctx: PanelRenderContext<TSelectionId>
): PanelRenderResult {
  const { panelGroup, panelRect, rows, theme, columnLabels, highContrast, callbacks } = ctx;
  const isDark = isDarkBg(theme.panelBackground);

  const entries: Array<{ row: GGDataRow<TSelectionId>; item: GseaRankedItem; originalIndex: number }> = [];
  for (let i = 0; i < rows.length; i++) {
    const r = rows[i];
    const metric = typeof r.y === "number" && Number.isFinite(r.y) ? r.y : null;
    if (metric === null) continue;
    const isHit = parseIsHit(r);
    const label = r.label !== null && r.label !== undefined && String(r.label).trim() !== ""
      ? String(r.label).trim()
      : undefined;
    entries.push({ row: r, item: { label, metric, isHit }, originalIndex: i });
  }

  if (entries.length === 0) {
    return drawEmptyHint(
      ctx,
      "Bind Ranked Metric (Y) and Hit indicator (Color / Y2) for GSEA plot."
    );
  }

  const gsea = computeGseaRunningScore(
    entries.map((e) => e.item),
    { weightExp: 1 }
  );

  if (gsea.curve.length === 0) {
    const reason =
      gsea.nHits === 0
        ? "GSEA requires at least 1 gene-set hit (Color = hit/1/true or Y2 > 0)."
        : "GSEA requires both hit and non-hit ranked items.";
    return drawEmptyHint(ctx, reason);
  }

  // Replicate sort to align rows with sorted ranks
  const sortedRows = entries
    .slice()
    .sort((a, b) => {
      if (b.item.metric !== a.item.metric) return b.item.metric - a.item.metric;
      return a.originalIndex - b.originalIndex;
    })
    .map((e) => e.row);

  const gap = panelRect.height < 180 ? 5 : 8;
  const usableH = Math.max(48, panelRect.height - gap * 2);
  const topH = Math.max(24, usableH * 0.54);
  const midH = Math.max(10, usableH * 0.17);
  const botH = Math.max(14, usableH - topH - midH);

  const topRect = { x: panelRect.x, y: panelRect.y, width: panelRect.width, height: topH };
  const midRect = { x: panelRect.x, y: panelRect.y + topH + gap, width: panelRect.width, height: midH };
  const botRect = {
    x: panelRect.x,
    y: panelRect.y + topH + gap + midH + gap,
    width: panelRect.width,
    height: botH
  };

  const xScale = createLinearScale([0, gsea.nTotal], [panelRect.x, panelRect.x + panelRect.width]);

  const positive = gsea.enrichmentScore >= 0;
  const colors = highContrast?.isHighContrast
    ? {
        esLine: positive ? (highContrast.good ?? highContrast.foreground) : (highContrast.bad ?? highContrast.foreground),
        hit: highContrast.foreground,
        peak: highContrast.hyperlink ?? highContrast.foreground,
        metric: highContrast.foregroundNeutralSecondary ?? highContrast.foreground,
        leBg: highContrast.hyperlink ?? highContrast.foreground
      }
    : {
        esLine: positive ? (isDark ? "#34d399" : "#009E73") : (isDark ? "#fb7185" : "#D55E00"),
        hit: isDark ? "#e2e8f0" : "#0f172a",
        peak: isDark ? "#fbbf24" : "#b45309",
        metric: isDark ? "#60a5fa" : "#64748b",
        leBg: positive ? "#009E73" : "#D55E00"
      };

  // --- Strip 1: Running Enrichment Score curve ---
  let minEs = 0;
  let maxEs = 0;
  for (let i = 0; i < gsea.curve.length; i++) {
    const es = gsea.curve[i].es;
    if (es < minEs) minEs = es;
    if (es > maxEs) maxEs = es;
  }
  const esPad = Math.max(0.05, (maxEs - minEs) * 0.12);
  const esYScale = createStyledYScale([minEs - esPad, maxEs + esPad], topRect.y + topRect.height, topRect.y, ctx.spec.styling);

  drawAxesAndGrid(panelGroup, topRect, theme, {
    xTicks: [],
    yTicks: buildNumericTicks(esYScale, topRect.height, 2),
    yTitle: ctx.panelCount === 1 ? "ES" : undefined,
    showXAxis: false,
    showXGrid: false
  });

  // Leading-edge shaded region
  if (gsea.maxIndex >= 0) {
    const leX0 = positive ? xScale.scale(0) : xScale.scale(gsea.maxIndex + 1);
    const leX1 = positive ? xScale.scale(gsea.maxIndex + 1) : xScale.scale(gsea.nTotal);
    panelGroup.appendChild(
      elSvg("rect", {
        class: "ggbi-gsea-leading-edge",
        x: safeNum(Math.min(leX0, leX1)),
        y: safeNum(topRect.y),
        width: Math.max(0, safeNum(Math.abs(leX1 - leX0))),
        height: Math.max(0, safeNum(topRect.height)),
        fill: colors.leBg,
        opacity: highContrast?.isHighContrast ? 0.16 : 0.08
      })
    );
  }

  // Zero line
  const esZeroY = safeNum(esYScale.scale(0));
  panelGroup.appendChild(
    elSvg("line", {
      x1: safeNum(topRect.x),
      y1: esZeroY,
      x2: safeNum(topRect.x + topRect.width),
      y2: esZeroY,
      stroke: theme.axisLine,
      "stroke-width": 0.9,
      "stroke-dasharray": "3,3",
      opacity: 0.7
    })
  );

  const curvePts = gsea.curve.map((pt) => ({
    x: safeNum(xScale.scale(pt.step)),
    y: safeNum(esYScale.scale(pt.es))
  }));
  const basePts = gsea.curve.map((pt) => ({
    x: safeNum(xScale.scale(pt.step)),
    y: esZeroY
  }));

  const esAreaD = buildAreaPath(curvePts, basePts);
  if (esAreaD) {
    panelGroup.appendChild(
      elSvg("path", {
        class: "ggbi-gsea-es-area",
        d: esAreaD,
        fill: colors.esLine,
        opacity: highContrast?.isHighContrast ? 0.15 : 0.14
      })
    );
  }

  const esLineD = buildLinePath(curvePts);
  if (esLineD) {
    panelGroup.appendChild(
      elSvg("path", {
        class: "ggbi-gsea-curve",
        d: esLineD,
        fill: "none",
        stroke: colors.esLine,
        "stroke-width": 2.0
      })
    );
  }

  let markCount = 0;
  // Peak ES vertical marker & interactive dot
  if (gsea.maxIndex >= 0) {
    const peakStep = gsea.maxIndex + 1;
    const peakX = safeNum(xScale.scale(peakStep));
    const peakY = safeNum(esYScale.scale(gsea.enrichmentScore));
    const peakRow = sortedRows[gsea.maxIndex] ?? rows[0];

    panelGroup.appendChild(
      elSvg("line", {
        class: "ggbi-gsea-peak-line",
        x1: peakX,
        y1: safeNum(topRect.y),
        x2: peakX,
        y2: safeNum(botRect.y + botRect.height),
        stroke: colors.peak,
        "stroke-width": 1.15,
        "stroke-dasharray": "4,3",
        opacity: 0.85
      })
    );

    const peakDot = elSvg("circle", {
      class: "ggbi-gsea-peak",
      cx: peakX,
      cy: peakY,
      r: 4.5,
      fill: colors.peak,
      stroke: theme.panelBackground,
      "stroke-width": 1.2
    });
    attachMarkInteractivity(peakDot, {
      rowIndex: peakRow.rowIndex,
      ariaLabel: `Peak ES ${formatNum(gsea.enrichmentScore, 3)} at rank ${peakStep}`,
      selectionId: peakRow.selectionId,
      tooltip: buildRowTooltip(peakRow, columnLabels, [
        { displayName: "Peak ES", value: formatNum(gsea.enrichmentScore, 4) },
        { displayName: "Peak Rank", value: `${peakStep} / ${gsea.nTotal}` },
        { displayName: "Leading Edge", value: `${gsea.leadingEdge.length} hits` }
      ]),
      callbacks,
      theme,
      highContrast,
      baseOpacity: 1
    });
    panelGroup.appendChild(peakDot);
    markCount++;
  }

  drawCustomReferenceLines(
    panelGroup,
    topRect,
    theme,
    ctx.spec.styling,
    { xScale: (v) => xScale.scale(v), yScale: (v) => esYScale.scale(v) },
    highContrast
  );

  // Summary badge
  if (topRect.width >= 180) {
    const sign = gsea.enrichmentScore >= 0 ? "+" : "";
    panelGroup.appendChild(
      elSvg(
        "text",
        {
          class: "ggbi-gsea-badge",
          x: safeNum(topRect.x + topRect.width - 6),
          y: safeNum(topRect.y + 13),
          fill: theme.textPrimary,
          "font-family": theme.fontFamily,
          "font-size": 9,
          "font-weight": "700",
          "text-anchor": "end"
        },
        `ES: ${sign}${gsea.enrichmentScore.toFixed(3)} · Hits: ${gsea.nHits}/${gsea.nTotal} · LE: ${gsea.leadingEdge.length}`
      )
    );
  }

  // --- Strip 2: Barcode hit rug ---
  const midGroup = elSvg("g", { class: "ggbi-gsea-barcode-strip" });
  midGroup.appendChild(
    elSvg("rect", {
      x: safeNum(midRect.x),
      y: safeNum(midRect.y),
      width: Math.max(0, safeNum(midRect.width)),
      height: Math.max(0, safeNum(midRect.height)),
      fill: theme.panelBackground,
      stroke: theme.gridMajor,
      "stroke-width": 0.9
    })
  );

  const hitStride = gsea.hitIndices.length > 400 ? Math.ceil(gsea.hitIndices.length / 400) : 1;
  for (let i = 0; i < gsea.hitIndices.length; i += hitStride) {
    const rankIdx = gsea.hitIndices[i];
    const hx = safeNum(xScale.scale(rankIdx + 0.5));
    const isLeading = positive ? rankIdx <= gsea.maxIndex : rankIdx >= gsea.maxIndex;
    const hitRow = sortedRows[rankIdx] ?? rows[0];
    const tick = elSvg("line", {
      class: isLeading ? "ggbi-gsea-hit-tick ggbi-gsea-hit-le" : "ggbi-gsea-hit-tick",
      x1: hx,
      y1: safeNum(midRect.y + 1),
      x2: hx,
      y2: safeNum(midRect.y + midRect.height - 1),
      stroke: isLeading ? colors.esLine : colors.hit,
      "stroke-width": isLeading ? 1.5 : 1.0
    });
    attachMarkInteractivity(tick, {
      rowIndex: hitRow.rowIndex,
      ariaLabel: `${hitRow.label ? `${hitRow.label} ` : ""}hit at rank ${rankIdx + 1}`,
      selectionId: hitRow.selectionId,
      tooltip: buildRowTooltip(hitRow, columnLabels, [
        { displayName: "Rank", value: `${rankIdx + 1} / ${gsea.nTotal}` },
        { displayName: "Leading Edge", value: isLeading ? "Yes" : "No" }
      ]),
      callbacks,
      theme,
      highContrast,
      baseOpacity: isLeading ? 0.95 : 0.72
    });
    midGroup.appendChild(tick);
    markCount++;
  }
  panelGroup.appendChild(midGroup);

  // --- Strip 3: Ranked metric area ---
  const metrics = gsea.curve.slice(1).map((p) => p.metric);
  const mMin = Math.min(0, ...metrics);
  const mMax = Math.max(0, ...metrics);
  const mPad = Math.max(1e-6, (mMax - mMin) * 0.08);
  const mYScale = createLinearScale([mMin - mPad, mMax + mPad], [botRect.y + botRect.height, botRect.y]);

  drawAxesAndGrid(panelGroup, botRect, theme, {
    xTicks: buildNumericTicks(xScale, botRect.width, 0),
    yTicks: buildNumericTicks(mYScale, botRect.height, 2, ctx.columnFormats?.y),
    xTitle: ctx.panelCount === 1 ? "Rank in ordered list" : undefined,
    yTitle: ctx.panelCount === 1 && botRect.height >= 40 ? "Metric" : undefined,
    showXGrid: false
  });

  const mZeroY = safeNum(mYScale.scale(0));
  const metricStep = Math.max(1, Math.floor(metrics.length / 240));
  const metricPts: Array<{ x: number; y: number }> = [];
  const metricBase: Array<{ x: number; y: number }> = [];
  for (let i = 0; i < metrics.length; i += metricStep) {
    const px = safeNum(xScale.scale(i + 0.5));
    metricPts.push({ x: px, y: safeNum(mYScale.scale(metrics[i])) });
    metricBase.push({ x: px, y: mZeroY });
  }
  if (metrics.length > 0 && (metrics.length - 1) % metricStep !== 0) {
    const last = metrics.length - 1;
    const px = safeNum(xScale.scale(last + 0.5));
    metricPts.push({ x: px, y: safeNum(mYScale.scale(metrics[last])) });
    metricBase.push({ x: px, y: mZeroY });
  }

  const mAreaD = buildAreaPath(metricPts, metricBase);
  if (mAreaD) {
    panelGroup.appendChild(
      elSvg("path", {
        class: "ggbi-gsea-metric-area",
        d: mAreaD,
        fill: colors.metric,
        opacity: highContrast?.isHighContrast ? 0.35 : 0.42
      })
    );
  }
  const mLineD = buildLinePath(metricPts);
  if (mLineD) {
    panelGroup.appendChild(
      elSvg("path", {
        class: "ggbi-gsea-metric-line",
        d: mLineD,
        fill: "none",
        stroke: colors.metric,
        "stroke-width": 1.1
      })
    );
  }

  return {
    renderMode: "svg",
    markCount,
    visibleLabelCount: gsea.maxIndex >= 0 ? 1 : 0
  };
}

export function renderGseaMaPlot<TSelectionId>(
  ctx: PanelRenderContext<TSelectionId>
): PanelRenderResult {
  const mode = ctx.spec.omicsV5?.gseaMode ?? DEFAULT_GG_OMICS_V5_CONFIG.gseaMode;
  return mode === "ma" ? renderMaMode(ctx) : renderGseaMode(ctx);
}
