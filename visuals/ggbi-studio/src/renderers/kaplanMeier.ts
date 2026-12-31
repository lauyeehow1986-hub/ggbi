import { createLinearScale, getDiscreteColor, type GGDataRow } from "@ggbi/core";
import { computeStratifiedKaplanMeier, type SurvivalRecord } from "@ggbi/stats";
import {
  attachLegendSelection,
  attachMarkInteractivity,
  buildNumericTicks,
  buildRowTooltip,
  createStyledYScale,
  drawAxesAndGrid,
  elSvg,
  formatNum,
  formatPEquation,
  safeNum,
  toNumericX,
  truncateLabel
} from "./svgHelpers";
import type { PanelRenderContext, PanelRenderResult } from "./types";

function buildStepPath(pts: ReadonlyArray<{ x: number; y: number }>): string {
  if (pts.length === 0) {
    return "";
  }
  const parts = [`M${safeNum(pts[0].x).toFixed(2)},${safeNum(pts[0].y).toFixed(2)}`];
  for (let i = 1; i < pts.length; i++) {
    parts.push(`L${safeNum(pts[i].x).toFixed(2)},${safeNum(pts[i - 1].y).toFixed(2)}`);
    parts.push(`L${safeNum(pts[i].x).toFixed(2)},${safeNum(pts[i].y).toFixed(2)}`);
  }
  return parts.join(" ");
}

function buildStepAreaPath(
  upper: ReadonlyArray<{ x: number; y: number }>,
  lower: ReadonlyArray<{ x: number; y: number }>
): string {
  if (upper.length === 0 || lower.length === 0) {
    return "";
  }
  const parts = [`M${safeNum(upper[0].x).toFixed(2)},${safeNum(upper[0].y).toFixed(2)}`];
  for (let i = 1; i < upper.length; i++) {
    parts.push(`L${safeNum(upper[i].x).toFixed(2)},${safeNum(upper[i - 1].y).toFixed(2)}`);
    parts.push(`L${safeNum(upper[i].x).toFixed(2)},${safeNum(upper[i].y).toFixed(2)}`);
  }
  for (let i = lower.length - 1; i >= 0; i--) {
    if (i < lower.length - 1) {
      parts.push(`L${safeNum(lower[i + 1].x).toFixed(2)},${safeNum(lower[i].y).toFixed(2)}`);
    }
    parts.push(`L${safeNum(lower[i].x).toFixed(2)},${safeNum(lower[i].y).toFixed(2)}`);
  }
  parts.push("Z");
  return parts.join(" ");
}

export function renderKaplanMeier<TSelectionId>(
  ctx: PanelRenderContext<TSelectionId>
): PanelRenderResult {
  const { panelGroup, panelRect, rows, spec, theme, columnLabels, highContrast, callbacks, clipId } = ctx;

  const valid: Array<{ row: GGDataRow<TSelectionId>; record: SurvivalRecord }> = [];
  for (const row of rows) {
    const time = toNumericX(row.x);
    const evRaw = typeof row.y === "number" && Number.isFinite(row.y) ? row.y : null;
    if (time === null || time < 0 || evRaw === null) {
      continue;
    }
    const event: 0 | 1 = evRaw >= 0.5 ? 1 : 0;
    const stratum = row.color !== null && row.color !== undefined ? String(row.color) : "All";
    valid.push({ row, record: { time, event, stratum } });
  }

  if (valid.length === 0) {
    drawAxesAndGrid(panelGroup, panelRect, theme, {
      xTitle: columnLabels.x ?? "Time",
      yTitle: "Survival Probability"
    });
    return { renderMode: "svg", markCount: 0, visibleLabelCount: 0 };
  }

  const maxTime = Math.max(1, ...valid.map((v) => v.record.time));
  const strataNames = Array.from(new Set(valid.map((v) => v.record.stratum ?? "All")));
  const showTable = spec.showRiskTable && panelRect.height >= 135;
  const riskTableH = showTable ? Math.min(72, 20 + strataNames.length * 14) : 0;
  const plotRect = {
    x: panelRect.x,
    y: panelRect.y,
    width: panelRect.width,
    height: Math.max(40, panelRect.height - riskTableH - (showTable ? 18 : 0))
  };

  const xScale = createLinearScale([0, maxTime], [plotRect.x, plotRect.x + plotRect.width]);
  const yScale = createStyledYScale([0, 1.02], plotRect.y + plotRect.height, plotRect.y, spec.styling);
  const riskTicks = xScale.ticks(Math.max(3, Math.min(6, Math.floor(plotRect.width / 70))));

  const km = computeStratifiedKaplanMeier(
    valid.map((v) => v.record),
    riskTicks
  );

  drawAxesAndGrid(panelGroup, plotRect, theme, {
    xTicks: riskTicks.map((t) => ({ pos: xScale.scale(t), label: formatNum(t, 1) })),
    yTicks: buildNumericTicks(yScale, plotRect.height, 2).filter((t) => t.label !== "1.02"),
    xTitle: ctx.panelCount === 1 && !showTable ? (columnLabels.x ?? "Time") : undefined,
    yTitle: ctx.panelCount === 1 ? "Survival Probability" : undefined
  });

  const clipped = elSvg("g", { class: "ggbi-marks", "clip-path": `url(#${clipId})` });
  let markCount = 0;
  let visibleLabelCount = 0;

  const stratumKeys = Object.keys(km.strata);
  stratumKeys.forEach((stratum, sIdx) => {
    const res = km.strata[stratum];
    const stroke = highContrast?.isHighContrast
      ? (sIdx % 2 === 0 ? highContrast.foreground : (highContrast.hyperlink ?? highContrast.foreground))
      : getDiscreteColor(spec.palette, sIdx, Math.max(stratumKeys.length, 2));

    // Anchor curve at t=0, S=1
    const basePts = [{ x: xScale.scale(0), y: yScale.scale(1) }];
    const upperPts = [{ x: xScale.scale(0), y: yScale.scale(1) }];
    const lowerPts = [{ x: xScale.scale(0), y: yScale.scale(1) }];

    for (const pt of res.curve) {
      basePts.push({ x: xScale.scale(pt.time), y: yScale.scale(pt.survival) });
      upperPts.push({ x: xScale.scale(pt.time), y: yScale.scale(pt.ciUpper95) });
      lowerPts.push({ x: xScale.scale(pt.time), y: yScale.scale(pt.ciLower95) });
    }

    // Extend horizontal survival plateau through the latest censored observation
    const maxCensor = res.censoredTimes.length > 0 ? Math.max(...res.censoredTimes) : 0;
    if (res.curve.length > 0) {
      const lastPt = res.curve[res.curve.length - 1];
      if (maxCensor > lastPt.time) {
        basePts.push({ x: xScale.scale(maxCensor), y: yScale.scale(lastPt.survival) });
        upperPts.push({ x: xScale.scale(maxCensor), y: yScale.scale(lastPt.ciUpper95) });
        lowerPts.push({ x: xScale.scale(maxCensor), y: yScale.scale(lastPt.ciLower95) });
      }
    } else if (maxCensor > 0) {
      basePts.push({ x: xScale.scale(maxCensor), y: yScale.scale(1) });
      upperPts.push({ x: xScale.scale(maxCensor), y: yScale.scale(1) });
      lowerPts.push({ x: xScale.scale(maxCensor), y: yScale.scale(1) });
    }

    // 95% Greenwood CI ribbon
    const ciD = buildStepAreaPath(upperPts, lowerPts);
    if (ciD) {
      clipped.appendChild(
        elSvg("path", {
          class: "ggbi-km-ci",
          d: ciD,
          fill: stroke,
          opacity: highContrast?.isHighContrast ? 0.1 : 0.16
        })
      );
    }

    // Step survival curve
    const stepD = buildStepPath(basePts);
    const curveEl = elSvg("path", {
      class: "ggbi-km-curve",
      d: stepD,
      fill: "none",
      stroke,
      "stroke-width": 2.1
    });
    const repRow = valid.find((v) => (v.record.stratum ?? "All") === stratum)?.row ?? valid[0].row;
    attachMarkInteractivity(curveEl, {
      rowIndex: repRow.rowIndex,
      ariaLabel: `${stratum} KM curve (n=${res.nTotal}, events=${res.totalEvents})`,
      selectionId: repRow.selectionId,
      tooltip: buildRowTooltip(repRow, columnLabels, [
        { displayName: "Stratum", value: stratum },
        { displayName: "n", value: String(res.nTotal) },
        { displayName: "Events", value: String(res.totalEvents) },
        { displayName: "Median Survival", value: res.medianSurvival !== null ? formatNum(res.medianSurvival, 2) : "NR" }
      ]),
      callbacks,
      theme,
      highContrast,
      baseOpacity: 0.95
    });
    clipped.appendChild(curveEl);
    markCount++;

    // '+' censoring ticks
    for (const cTime of res.censoredTimes) {
      // Find last survival value at or before cTime
      let surv = 1;
      for (const pt of res.curve) {
        if (pt.time <= cTime) {
          surv = pt.survival;
        }
      }
      const cx = xScale.scale(cTime);
      const cy = yScale.scale(surv);
      clipped.appendChild(
        elSvg("line", { class: "ggbi-km-censor", x1: cx - 3, y1: cy, x2: cx + 3, y2: cy, stroke, "stroke-width": 1.3 })
      );
      clipped.appendChild(
        elSvg("line", { class: "ggbi-km-censor", x1: cx, y1: cy - 3, x2: cx, y2: cy + 3, stroke, "stroke-width": 1.3 })
      );
    }

    // Legend chip inside top-right
    if (stratumKeys.length > 1 && plotRect.width >= 160) {
      const ly = plotRect.y + 12 + sIdx * 13;
      const lx = plotRect.x + plotRect.width - 96;
      const itemG = elSvg("g", { class: "ggbi-km-legend-item" });
      itemG.appendChild(
        elSvg("line", { x1: lx, y1: ly - 3, x2: lx + 12, y2: ly - 3, stroke, "stroke-width": 2.2 })
      );
      itemG.appendChild(
        elSvg(
          "text",
          {
            x: lx + 16,
            y: ly,
            fill: theme.textPrimary,
            "font-family": theme.fontFamily,
            "font-size": 9.5
          },
          truncateLabel(stratum, 12)
        )
      );
      const matchingIds = valid
        .filter((v) => (v.record.stratum ?? "All") === stratum)
        .map((v) => v.row.selectionId);
      attachLegendSelection(itemG, stratum, matchingIds, callbacks);
      panelGroup.appendChild(itemG);
      visibleLabelCount++;
    }
  });

  panelGroup.appendChild(clipped);

  // Log-rank test annotation
  if (km.logRank && plotRect.width >= 150) {
    panelGroup.appendChild(
      elSvg(
        "text",
        {
          class: "ggbi-annotation ggbi-km-logrank",
          x: plotRect.x + 8,
          y: plotRect.y + plotRect.height - 8,
          fill: theme.textPrimary,
          "font-family": theme.fontFamily,
          "font-size": Math.max(9, theme.fontSizeLabel - 0.5),
          "font-weight": "600"
        },
        `Log-rank χ² = ${formatNum(km.logRank.chiSquare, 2)}, ${formatPEquation(km.logRank.pValue)}`
      )
    );
    visibleLabelCount++;
  }

  // Synchronized aligned Number-at-Risk table
  if (showTable) {
    const tblTop = plotRect.y + plotRect.height + 24;
    const tblGroup = elSvg("g", { class: "ggbi-risk-table" });
    tblGroup.appendChild(
      elSvg(
        "text",
        {
          x: Math.max(4, plotRect.x - 46),
          y: tblTop,
          fill: theme.textPrimary,
          "font-family": theme.fontFamily,
          "font-size": 9,
          "font-weight": "700"
        },
        "No. at risk"
      )
    );

    km.atRiskTable.forEach((row, rIdx) => {
      const ry = tblTop + 13 + rIdx * 13;
      const stroke = highContrast?.isHighContrast
        ? highContrast.foreground
        : getDiscreteColor(spec.palette, rIdx, Math.max(km.atRiskTable.length, 2));
      tblGroup.appendChild(
        elSvg(
          "text",
          {
            x: Math.max(4, plotRect.x - 46),
            y: ry,
            fill: stroke,
            "font-family": theme.fontFamily,
            "font-size": 8.5,
            "font-weight": "600"
          },
          truncateLabel(row.stratum, 10)
        )
      );
      for (let ti = 0; ti < km.riskTicks.length; ti++) {
        tblGroup.appendChild(
          elSvg(
            "text",
            {
              x: safeNum(xScale.scale(km.riskTicks[ti])),
              y: ry,
              fill: theme.textSecondary,
              "font-family": theme.fontFamily,
              "font-size": 8.5,
              "text-anchor": "middle"
            },
            String(row.counts[ti] ?? 0)
          )
        );
      }
    });
    panelGroup.appendChild(tblGroup);
  }

  return { renderMode: "svg", markCount, visibleLabelCount };
}
