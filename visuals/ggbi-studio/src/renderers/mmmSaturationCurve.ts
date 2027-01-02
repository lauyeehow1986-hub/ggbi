import { createLinearScale } from "@ggbi/core";
import { computeMmmSaturation, type MmmInputRow } from "@ggbi/survey-econ";
import {
  attachLegendSelection,
  attachMarkInteractivity,
  buildLinePath,
  buildNumericTicks,
  createStyledYScale,
  drawAxesAndGrid,
  drawCustomReferenceLines,
  drawValueDataLabels,
  elSvg,
  formatNum,
  formatRoleValue,
  getHighContrastSeriesColor,
  safeNum,
  toNumericX,
  truncateLabel
} from "./svgHelpers";
import type { PanelRenderContext, PanelRenderResult } from "./types";

export function renderMmmSaturationCurve<TSelectionId>(
  ctx: PanelRenderContext<TSelectionId>
): PanelRenderResult {
  const { panelGroup, panelRect, rows, spec, theme, columnLabels, highContrast, callbacks, clipId } = ctx;
  const isCompact = panelRect.width < 320 || panelRect.height < 200;

  const input: MmmInputRow[] = [];
  for (const r of rows) {
    const spend = toNumericX(r.x);
    const resp = typeof r.y === "number" && Number.isFinite(r.y) ? r.y : null;
    if (spend === null || spend < 0 || resp === null || resp < 0) continue;
    input.push({
      spend,
      response: resp,
      channel: r.color !== null && r.color !== undefined ? String(r.color) : "Overall"
    });
  }

  const res = computeMmmSaturation(input);
  if (res.channels.length === 0) {
    panelGroup.appendChild(
      elSvg(
        "text",
        {
          x: safeNum(panelRect.x + panelRect.width * 0.5),
          y: safeNum(panelRect.y + panelRect.height * 0.5),
          fill: theme.textSecondary,
          "font-family": theme.fontFamily,
          "font-size": theme.fontSizeLabel,
          "text-anchor": "middle"
        },
        "Bind X (Spend >= 0), Y (Response >= 0), optional Color (Channel)"
      )
    );
    return { renderMode: "svg", markCount: 0, visibleLabelCount: 0 };
  }

  const legendH = isCompact ? 0 : 20;
  const plotRect = {
    x: panelRect.x,
    y: panelRect.y + legendH,
    width: panelRect.width,
    height: Math.max(50, panelRect.height - legendH)
  };

  const xScale = createLinearScale([0, res.maxSpend * 1.04], [plotRect.x, plotRect.x + plotRect.width]);
  const yScale = createStyledYScale([0, res.maxResponse * 1.08], plotRect.y + plotRect.height, plotRect.y, spec.styling);

  drawAxesAndGrid(panelGroup, plotRect, theme, {
    xTicks: buildNumericTicks(xScale, plotRect.width, 0, ctx.columnFormats?.x),
    yTicks: buildNumericTicks(yScale, plotRect.height, 0, ctx.columnFormats?.y),
    xTitle: ctx.panelCount === 1 ? (columnLabels.x ?? "Channel Spend") : undefined,
    yTitle: ctx.panelCount === 1 ? (columnLabels.y ?? "Incremental Response") : undefined
  });

  if (!isCompact) {
    const leg = elSvg("g", { class: "ggbi-mmm-legend" });
    let lx = plotRect.x;
    const ly = panelRect.y + 9;
    res.channels.forEach((ch, idx) => {
      const color = highContrast?.isHighContrast
        ? highContrast.foreground
        : getHighContrastSeriesColor(spec.palette, idx, res.channels.length, theme.isDark);
      const itemG = elSvg("g", { class: "ggbi-legend-item" });
      itemG.appendChild(elSvg("line", { x1: safeNum(lx), y1: safeNum(ly - 2), x2: safeNum(lx + 14), y2: safeNum(ly - 2), stroke: color, "stroke-width": 2.5 }));
      const txt = `${truncateLabel(ch.channel, 16)} (R²=${formatNum(ch.r2, 2)}, mROI=${formatNum(ch.currentMarginalRoi, 2)})`;
      itemG.appendChild(elSvg("text", { x: safeNum(lx + 18), y: safeNum(ly + 1), fill: theme.textPrimary, "font-family": theme.fontFamily, "font-size": 10 }, txt));
      const matchingIds = rows.filter((r) => String(r.color ?? "Overall").trim() === ch.channel).map((r) => r.selectionId);
      attachLegendSelection(itemG, ch.channel, matchingIds, callbacks);
      leg.appendChild(itemG);
      lx += Math.min(280, txt.length * 5.6 + 34);
    });
    panelGroup.appendChild(leg);
  }

  const clipped = elSvg("g", { class: "ggbi-mmm-layer", "clip-path": `url(#${clipId})` });
  let marks = 0;
  const dataLabelItems: Array<{ x: number; y: number; value: number | string }> = [];

  res.channels.forEach((ch, idx) => {
    const color = highContrast?.isHighContrast
      ? highContrast.foreground
      : getHighContrastSeriesColor(spec.palette, idx, res.channels.length, theme.isDark);

    const pathD = buildLinePath(ch.curve.map((c) => ({ x: xScale.scale(c.spend), y: yScale.scale(c.response) })));
    clipped.appendChild(
      elSvg("path", {
        class: "ggbi-mmm-curve",
        d: pathD,
        fill: "none",
        stroke: color,
        "stroke-width": 2.4
      })
    );

    ch.points.forEach((pt) => {
      const dot = elSvg("circle", {
        class: "ggbi-mmm-pt",
        cx: safeNum(xScale.scale(pt.spend)),
        cy: safeNum(yScale.scale(pt.response)),
        r: 3.2,
        fill: color,
        "fill-opacity": 0.65
      });
      const matchRow = rows.find((r) => toNumericX(r.x) === pt.spend && String(r.color ?? "Overall").trim() === ch.channel);
      attachMarkInteractivity(dot, {
        rowIndex: matchRow?.rowIndex ?? marks,
        ariaLabel: `${ch.channel}: spend ${formatRoleValue("x", pt.spend, 0, ctx.columnFormats?.x)}, response ${formatRoleValue("y", pt.response, 0, ctx.columnFormats?.y)}`,
        selectionId: matchRow?.selectionId ?? rows[0].selectionId,
        tooltip: {
          items: [
            { displayName: "Channel", value: ch.channel },
            { displayName: "Spend", value: formatRoleValue("x", pt.spend, 1, ctx.columnFormats?.x) },
            { displayName: "Response", value: formatRoleValue("y", pt.response, 1, ctx.columnFormats?.y) },
            { displayName: "Saturation S", value: formatRoleValue("y", ch.S, 1, ctx.columnFormats?.y) },
            { displayName: "Half-Sat K", value: formatRoleValue("x", ch.K, 1, ctx.columnFormats?.x) },
            { displayName: "Hill α", value: formatNum(ch.alpha, 2) },
            { displayName: "mROI (cur)", value: formatNum(ch.currentMarginalRoi, 2) },
            { displayName: "Avg ROI", value: formatNum(ch.currentAvgRoi, 2) }
          ],
          selectionId: matchRow?.selectionId ?? rows[0].selectionId
        },
        callbacks,
        theme,
        highContrast,
        baseOpacity: 0.75
      });
      clipped.appendChild(dot);
      marks++;
    });

    // Current spend diamond marker
    const curX = xScale.scale(ch.currentSpend);
    const curY = yScale.scale(ch.currentResponse);
    dataLabelItems.push({
      x: curX,
      y: curY,
      value: formatRoleValue("y", ch.currentResponse, 2, ctx.columnFormats?.y)
    });
    clipped.appendChild(
      elSvg("polygon", {
        class: "ggbi-mmm-current",
        points: `${curX},${curY - 6} ${curX + 6},${curY} ${curX},${curY + 6} ${curX - 6},${curY}`,
        fill: color,
        stroke: theme.panelBackground,
        "stroke-width": 1.5
      })
    );
  });

  panelGroup.appendChild(clipped);
  drawValueDataLabels(panelGroup, dataLabelItems, plotRect, theme, spec.styling, highContrast);
  drawCustomReferenceLines(
    panelGroup,
    plotRect,
    theme,
    spec.styling,
    { xScale: (v) => xScale.scale(v), yScale: (v) => yScale.scale(v) },
    highContrast
  );
  return { renderMode: "svg", markCount: marks, visibleLabelCount: res.channels.length };
}
