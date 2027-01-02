import { prepareShapData } from "@ggbi/analytics";
import { createLinearScale, getContinuousColor } from "@ggbi/core";
import {
  attachCanvasPointHitOverlay,
  drawCanvasPoints,
  type CanvasPointItem
} from "./canvasLayer";
import {
  attachMarkInteractivity,
  buildNumericTicks,
  drawAxesAndGrid,
  elSvg,
  extentOf,
  formatNum,
  safeNum,
  truncateLabel
} from "./svgHelpers";
import type { PanelRenderContext, PanelRenderResult } from "./types";

export function renderShapBeeswarm<TSelectionId>(
  ctx: PanelRenderContext<TSelectionId>
): PanelRenderResult {
  const { panelGroup, panelRect, rows, spec, theme, highContrast, callbacks, defs, panelId } = ctx;
  const mode = spec.analytics?.shapMode ?? "beeswarm";
  const isHC = Boolean(highContrast?.isHighContrast);
  const normalizedRows = rows.map((row) => {
    const hasLabel = row.label !== null && row.label !== undefined && String(row.label).trim() !== "";
    const y2Fallback =
      (row.y2 === null || row.y2 === undefined) &&
      row.y2Label !== null &&
      row.y2Label !== undefined &&
      String(row.y2Label).trim() !== ""
        ? String(row.y2Label).trim()
        : null;
    return !hasLabel && y2Fallback ? { ...row, label: y2Fallback } : row;
  });
  const shap = prepareShapData(normalizedRows, { maxFeatures: 14, baseValue: 0 });

  if (shap.features.length === 0) {
    drawAxesAndGrid(panelGroup, panelRect, theme, { xTicks: [], yTicks: [] });
    return { renderMode: "svg", markCount: 0, visibleLabelCount: 0 };
  }

  const isCompact = panelRect.width < 280 || panelRect.height < 180;
  const labelW = isCompact ? 42 : Math.min(96, Math.max(58, panelRect.width * 0.16));
  const chartRect = {
    x: panelRect.x + Math.max(0, labelW - 36),
    y: panelRect.y + (isCompact ? 4 : 10),
    width: Math.max(24, panelRect.width - Math.max(0, labelW - 36) - (mode === "beeswarm" && !isCompact ? 26 : 8)),
    height: Math.max(24, panelRect.height - (isCompact ? 8 : 16))
  };

  if (mode === "waterfall") {
    const steps = shap.waterfallSteps;
    if (steps.length === 0) {
      drawAxesAndGrid(panelGroup, panelRect, theme, { xTicks: [], yTicks: [] });
      return { renderMode: "svg", markCount: 0, visibleLabelCount: 0 };
    }

    const vals = [shap.baseValue, shap.finalPrediction];
    for (const s of steps) {
      vals.push(s.start, s.end);
    }
    const xDomain = extentOf(vals, 0.12);
    const xScale = createLinearScale(xDomain, [chartRect.x, chartRect.x + chartRect.width]);
    const rowH = chartRect.height / steps.length;
    const barH = Math.max(6, Math.min(26, rowH * 0.62));

    const yTicks = steps.map((st, idx) => ({
      pos: chartRect.y + (idx + 0.5) * rowH,
      label: truncateLabel(st.feature, isCompact ? 10 : 16)
    }));

    drawAxesAndGrid(panelGroup, chartRect, theme, {
      xTicks: buildNumericTicks(xScale, chartRect.width),
      yTicks,
      xTitle: ctx.panelCount === 1 ? "Cumulative SHAP Value" : undefined,
      showYGrid: false
    });

    // Base value vertical dashed line
    const basePx = xScale.scale(shap.baseValue);
    panelGroup.appendChild(
      elSvg("line", {
        class: "ggbi-shap-base-line",
        x1: safeNum(basePx),
        y1: safeNum(chartRect.y),
        x2: safeNum(basePx),
        y2: safeNum(chartRect.y + chartRect.height),
        stroke: theme.textMuted,
        "stroke-width": 1.2,
        "stroke-dasharray": "4,3"
      })
    );

    const posColor = isHC ? (highContrast?.foreground ?? "#ffffff") : "#d73027";
    const negColor = isHC ? (highContrast?.hyperlink ?? highContrast?.foreground ?? "#ffffff") : "#4575b4";

    const barGroup = elSvg("g", { class: "ggbi-shap-waterfall" });
    let visibleLabelCount = yTicks.length;

    steps.forEach((step, idx) => {
      const cy = chartRect.y + (idx + 0.5) * rowH;
      const xStart = xScale.scale(step.start);
      const xEnd = xScale.scale(step.end);
      const bx = Math.min(xStart, xEnd);
      const bw = Math.max(2, Math.abs(xEnd - xStart));
      const isPos = step.shapValue >= 0;

      // Connector to next bar
      if (idx < steps.length - 1) {
        const nextCy = chartRect.y + (idx + 1.5) * rowH;
        barGroup.appendChild(
          elSvg("line", {
            class: "ggbi-shap-connector",
            x1: safeNum(xEnd),
            y1: safeNum(cy + barH * 0.5),
            x2: safeNum(xEnd),
            y2: safeNum(nextCy - barH * 0.5),
            stroke: theme.textMuted,
            "stroke-width": 0.9,
            "stroke-dasharray": "2,2"
          })
        );
      }

      const rect = elSvg("rect", {
        class: "ggbi-shap-waterfall-bar",
        x: safeNum(bx),
        y: safeNum(cy - barH * 0.5),
        width: safeNum(bw),
        height: safeNum(barH),
        fill: isPos ? posColor : negColor,
        stroke: isHC ? (highContrast?.background ?? "#000000") : "none",
        "stroke-width": isHC ? 1 : 0,
        rx: 2
      });
      attachMarkInteractivity(rect, {
        rowIndex: idx,
        ariaLabel: `${step.feature}: ${isPos ? "+" : ""}${formatNum(step.shapValue, 3)}`,
        selectionId: step.selectionId,
        tooltip: {
          selectionId: step.selectionId,
          items: [
            { displayName: "Feature", value: step.feature },
            { displayName: "SHAP Δ", value: `${isPos ? "+" : ""}${formatNum(step.shapValue, 3)}` },
            { displayName: "From → To", value: `${formatNum(step.start, 2)} → ${formatNum(step.end, 2)}` },
            ...(step.featureValue !== null
              ? [{ displayName: "Feature Value", value: formatNum(step.featureValue, 3) }]
              : [])
          ]
        },
        callbacks,
        theme,
        highContrast,
        baseOpacity: 0.92
      });
      barGroup.appendChild(rect);

      if (!isCompact && rowH >= 15) {
        const deltaStr = `${isPos ? "+" : ""}${formatNum(step.shapValue, 2)}`;
        const placeRight = xEnd + 46 < chartRect.x + chartRect.width;
        barGroup.appendChild(
          elSvg(
            "text",
            {
              class: "ggbi-shap-delta",
              x: safeNum(placeRight ? Math.max(xStart, xEnd) + 4 : Math.min(xStart, xEnd) - 4),
              y: safeNum(cy + 3.5),
              fill: theme.textPrimary,
              "font-family": theme.fontFamily,
              "font-size": 9,
              "font-weight": "600",
              "text-anchor": placeRight ? "start" : "end",
              "pointer-events": "none"
            },
            deltaStr
          )
        );
        visibleLabelCount++;
      }
    });
    panelGroup.appendChild(barGroup);

    // Final prediction annotation
    const predPx = xScale.scale(shap.finalPrediction);
    panelGroup.appendChild(
      elSvg("line", {
        class: "ggbi-shap-final-line",
        x1: safeNum(predPx),
        y1: safeNum(chartRect.y),
        x2: safeNum(predPx),
        y2: safeNum(chartRect.y + chartRect.height),
        stroke: isHC ? (highContrast?.foreground ?? theme.textPrimary) : theme.textPrimary,
        "stroke-width": 1.3
      })
    );
    if (!isCompact) {
      panelGroup.appendChild(
        elSvg(
          "text",
          {
            class: "ggbi-shap-summary",
            x: safeNum(chartRect.x + chartRect.width - 4),
            y: safeNum(chartRect.y - 2),
            fill: theme.textSecondary,
            "font-family": theme.fontFamily,
            "font-size": 9,
            "text-anchor": "end"
          },
          `E[f(x)] = ${formatNum(shap.baseValue, 2)} → f(x) = ${formatNum(shap.finalPrediction, 2)}`
        )
      );
    }

    return { renderMode: "svg", markCount: steps.length, visibleLabelCount };
  }

  // Beeswarm mode
  const xDomain = extentOf([shap.minShap, shap.maxShap, 0], 0.08);
  const xScale = createLinearScale(xDomain, [chartRect.x, chartRect.x + chartRect.width]);
  const nFeat = shap.features.length;
  const rowH = chartRect.height / nFeat;

  const yTicks = shap.features.map((f, idx) => ({
    pos: chartRect.y + (idx + 0.5) * rowH,
    label: truncateLabel(f.name, isCompact ? 10 : 16)
  }));

  drawAxesAndGrid(panelGroup, chartRect, theme, {
    xTicks: buildNumericTicks(xScale, chartRect.width),
    yTicks,
    xTitle: ctx.panelCount === 1 ? "SHAP Value (impact on output)" : undefined,
    showYGrid: false
  });

  // Subtle horizontal feature guide lines
  for (let i = 0; i < nFeat; i++) {
    const cy = chartRect.y + (i + 0.5) * rowH;
    panelGroup.appendChild(
      elSvg("line", {
        class: "ggbi-shap-track",
        x1: safeNum(chartRect.x),
        y1: safeNum(cy),
        x2: safeNum(chartRect.x + chartRect.width),
        y2: safeNum(cy),
        stroke: theme.gridMinor,
        "stroke-width": 0.8
      })
    );
  }

  // Zero reference line
  const zeroX = xScale.scale(0);
  if (zeroX >= chartRect.x && zeroX <= chartRect.x + chartRect.width) {
    panelGroup.appendChild(
      elSvg("line", {
        class: "ggbi-shap-zero-line",
        x1: safeNum(zeroX),
        y1: safeNum(chartRect.y),
        x2: safeNum(zeroX),
        y2: safeNum(chartRect.y + chartRect.height),
        stroke: theme.axisLine,
        "stroke-width": 1.3
      })
    );
  }

  const gradPalette = spec.palette === "rdbu" ? "rdbu" : "plasma";
  const useCanvas = shap.points.length > ctx.canvasThreshold;
  const dotR = isCompact ? 2.4 : Math.max(2.1, Math.min(3.8, rowH * 0.12));

  if (useCanvas) {
    const c2d = ctx.ensureCanvas(shap.points.length);
    const canvasR = shap.points.length > 2500 ? 2.1 : 2.5;
    const canvasItems: CanvasPointItem<TSelectionId>[] = shap.points.map((pt, idx) => {
      const fill = isHC
        ? pt.normalizedValue >= 0.5
          ? (highContrast?.foreground ?? "#ffffff")
          : (highContrast?.background ?? "#000000")
        : getContinuousColor(gradPalette, pt.normalizedValue);
      return {
        x: safeNum(xScale.scale(pt.shapValue)),
        y: safeNum(chartRect.y + (pt.featureIndex + 0.5 + pt.jitterY) * rowH),
        r: canvasR,
        fill,
        stroke: isHC ? (highContrast?.foreground ?? "#ffffff") : undefined,
        opacity: isHC ? 0.9 : 0.78,
        rowIndex: idx,
        selectionId: pt.selectionId,
        tooltip: {
          selectionId: pt.selectionId,
          items: [
            { displayName: "Feature", value: pt.feature },
            { displayName: "Sample", value: pt.sampleLabel },
            { displayName: "SHAP Value", value: formatNum(pt.shapValue, 3) },
            {
              displayName: "Feature Value",
              value: pt.featureValue !== null ? formatNum(pt.featureValue, 3) : "—"
            }
          ]
        }
      };
    });
    drawCanvasPoints(c2d, canvasItems);
    attachCanvasPointHitOverlay(panelGroup, chartRect, canvasItems, callbacks);
  } else {
    const dotsG = elSvg("g", { class: "ggbi-shap-dots" });

    shap.points.forEach((pt, idx) => {
      const px = xScale.scale(pt.shapValue);
      const py = chartRect.y + (pt.featureIndex + 0.5 + pt.jitterY) * rowH;
      const fill = isHC
        ? pt.normalizedValue >= 0.5
          ? (highContrast?.foreground ?? "#ffffff")
          : (highContrast?.background ?? "#000000")
        : getContinuousColor(gradPalette, pt.normalizedValue);

      const circle = elSvg("circle", {
        class: "ggbi-shap-dot",
        cx: safeNum(px),
        cy: safeNum(py),
        r: safeNum(dotR),
        fill,
        stroke: isHC ? (highContrast?.foreground ?? "#ffffff") : theme.panelBackground,
        "stroke-width": isHC ? 1 : 0.4
      });
      attachMarkInteractivity(circle, {
        rowIndex: idx,
        ariaLabel: `${pt.feature} (${pt.sampleLabel}): SHAP ${formatNum(pt.shapValue, 3)}`,
        selectionId: pt.selectionId,
        tooltip: {
          selectionId: pt.selectionId,
          items: [
            { displayName: "Feature", value: pt.feature },
            { displayName: "Sample", value: pt.sampleLabel },
            { displayName: "SHAP Value", value: formatNum(pt.shapValue, 3) },
            {
              displayName: "Feature Value",
              value: pt.featureValue !== null ? formatNum(pt.featureValue, 3) : "—"
            }
          ]
        },
        callbacks,
        theme,
        highContrast,
        baseOpacity: 0.86
      });
      dotsG.appendChild(circle);
    });
    panelGroup.appendChild(dotsG);
  }

  // Continuous feature-value colorbar on right
  if (!isCompact && !isHC) {
    const gradId = `ggbi-shap-grad-${panelId.replace(/[^a-zA-Z0-9_-]/g, "_")}`;
    const grad = elSvg("linearGradient", {
      id: gradId,
      x1: "0%",
      y1: "100%",
      x2: "0%",
      y2: "0%"
    });
    for (let s = 0; s <= 10; s++) {
      const t = s / 10;
      grad.appendChild(
        elSvg("stop", {
          offset: `${Math.round(t * 100)}%`,
          "stop-color": getContinuousColor(gradPalette, t)
        })
      );
    }
    defs.appendChild(grad);

    const lx = chartRect.x + chartRect.width + 8;
    const lh = Math.max(40, Math.min(chartRect.height * 0.7, 140));
    const ly = chartRect.y + (chartRect.height - lh) * 0.5;
    panelGroup.appendChild(
      elSvg("rect", {
        class: "ggbi-shap-legend-bar",
        x: safeNum(lx),
        y: safeNum(ly),
        width: 8,
        height: safeNum(lh),
        fill: `url(#${gradId})`,
        stroke: theme.axisLine,
        "stroke-width": 0.4
      })
    );
    panelGroup.appendChild(
      elSvg(
        "text",
        {
          x: safeNum(lx + 4),
          y: safeNum(ly - 4),
          fill: theme.textSecondary,
          "font-family": theme.fontFamily,
          "font-size": 8,
          "text-anchor": "middle"
        },
        "High"
      )
    );
    panelGroup.appendChild(
      elSvg(
        "text",
        {
          x: safeNum(lx + 4),
          y: safeNum(ly + lh + 9),
          fill: theme.textSecondary,
          "font-family": theme.fontFamily,
          "font-size": 8,
          "text-anchor": "middle"
        },
        "Low"
      )
    );
  }

  return {
    renderMode: useCanvas ? "hybrid_canvas" : "svg",
    markCount: shap.points.length,
    visibleLabelCount: yTicks.length
  };
}
