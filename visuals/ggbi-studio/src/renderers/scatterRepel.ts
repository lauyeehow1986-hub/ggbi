import { createLinearScale, type GGDataRow } from "@ggbi/core";
import type { RepelObstacle } from "@ggbi/repel";
import { computeLoess, computeOls } from "@ggbi/stats";
import { attachBrushLasso } from "./brushLasso";
import {
  attachCanvasPointHitOverlay,
  drawCanvasPoints,
  type CanvasPointItem
} from "./canvasLayer";
import { renderRepelLabels, type RepelTextRequest } from "./repelOverlay";
import {
  attachLegendSelection,
  attachMarkInteractivity,
  buildAreaPath,
  buildColorScaleFn,
  buildLinePath,
  buildNumericTicks,
  buildRowTooltip,
  createStyledYScale,
  drawAxesAndGrid,
  drawCustomReferenceLines,
  drawValueDataLabels,
  elSvg,
  estimateTextWidth,
  extentOf,
  formatNum,
  formatPEquation,
  safeNum,
  toNumericX,
  truncateLabel
} from "./svgHelpers";
import type { PanelRenderContext, PanelRenderResult } from "./types";

interface ScatterPoint<TSelectionId> {
  row: GGDataRow<TSelectionId>;
  xVal: number;
  yVal: number;
  px: number;
  py: number;
  r: number;
  fill: string;
}

export function renderScatterRepel<TSelectionId>(
  ctx: PanelRenderContext<TSelectionId>
): PanelRenderResult {
  const { panelGroup, panelRect, rows, spec, theme, columnLabels, highContrast, callbacks, clipId } = ctx;
  const flip = spec.coordFlip;

  const valid = rows
    .map((row) => {
      const xv = toNumericX(row.x);
      const yv = typeof row.y === "number" && Number.isFinite(row.y) ? row.y : null;
      if (xv === null || yv === null) {
        return null;
      }
      return { row, xVal: xv, yVal: yv };
    })
    .filter((d): d is { row: GGDataRow<TSelectionId>; xVal: number; yVal: number } => d !== null);

  const xValues = valid.map((d) => (flip ? d.yVal : d.xVal));
  const yValues = valid.map((d) => (flip ? d.xVal : d.yVal));

  const xDomain = extentOf(xValues, 0.06);
  const autoYDomain = extentOf(yValues, 0.06);
  const yDomain: [number, number] = [
    typeof spec.styling?.yMin === "number" && Number.isFinite(spec.styling.yMin)
      ? spec.styling.yMin
      : autoYDomain[0],
    typeof spec.styling?.yMax === "number" && Number.isFinite(spec.styling.yMax)
      ? spec.styling.yMax
      : autoYDomain[1]
  ];
  if (yDomain[1] <= yDomain[0]) {
    yDomain[0] = autoYDomain[0];
    yDomain[1] = autoYDomain[1];
  }
  const xScale = createLinearScale(xDomain, [panelRect.x, panelRect.x + panelRect.width]);
  const yScale = createStyledYScale(autoYDomain, panelRect.y + panelRect.height, panelRect.y, spec.styling);

  const xTitle = flip ? (columnLabels.y ?? "Y") : (columnLabels.x ?? "X");
  const yTitle = flip ? (columnLabels.x ?? "X") : (columnLabels.y ?? "Y");
  drawAxesAndGrid(panelGroup, panelRect, theme, {
    xTicks: buildNumericTicks(xScale, panelRect.width, 2, flip ? ctx.columnFormats?.y : ctx.columnFormats?.x),
    yTicks: buildNumericTicks(yScale, panelRect.height, 2, flip ? ctx.columnFormats?.x : ctx.columnFormats?.y),
    xTitle: ctx.panelCount === 1 ? xTitle : undefined,
    yTitle: ctx.panelCount === 1 ? yTitle : undefined
  });

  if (valid.length === 0) {
    return { renderMode: "svg", markCount: 0, visibleLabelCount: 0 };
  }

  const colorScale = buildColorScaleFn(
    spec.palette,
    valid.map((d) => d.row.color),
    theme,
    highContrast
  );

  // Size scale
  const sizes = valid
    .map((d) => (typeof d.row.size === "number" && Number.isFinite(d.row.size) ? Math.max(0, d.row.size) : null))
    .filter((s): s is number => s !== null);
  const sizeMin = sizes.length > 0 ? Math.min(...sizes) : 1;
  const sizeMax = sizes.length > 0 ? Math.max(...sizes) : 1;
  const computeRadius = (s: number | null | undefined): number => {
    if (typeof s !== "number" || !Number.isFinite(s) || sizes.length === 0) {
      return panelRect.width < 260 ? 3.2 : 4.2;
    }
    if (sizeMax <= sizeMin) {
      return 5;
    }
    const t = Math.max(0, Math.min(1, (Math.max(0, s) - sizeMin) / (sizeMax - sizeMin)));
    return 3 + Math.sqrt(t) * 9;
  };

  const clipped = elSvg("g", { class: "ggbi-marks", "clip-path": `url(#${clipId})` });

  // Optional OLS / LOESS trend curve
  const rawPts2D = valid.map((d) => ({ x: d.xVal, y: d.yVal }));
  let annotationText = "";
  if (spec.smoothMethod === "ols" && rawPts2D.length >= 3) {
    try {
      const ols = computeOls(rawPts2D, { curvePoints: 60 });
      const upper = ols.curve.map((p) => ({
        x: xScale.scale(flip ? p.ciUpper95 : p.x),
        y: yScale.scale(flip ? p.x : p.ciUpper95)
      }));
      const lower = ols.curve.map((p) => ({
        x: xScale.scale(flip ? p.ciLower95 : p.x),
        y: yScale.scale(flip ? p.x : p.ciLower95)
      }));
      const linePts = ols.curve.map((p) => ({
        x: xScale.scale(flip ? p.y : p.x),
        y: yScale.scale(flip ? p.x : p.y)
      }));
      const areaD = buildAreaPath(upper, lower);
      if (areaD) {
        clipped.appendChild(
          elSvg("path", {
            class: "ggbi-smooth-ci",
            d: areaD,
            fill: theme.accent,
            opacity: 0.14
          })
        );
      }
      const lineD = buildLinePath(linePts);
      if (lineD) {
        clipped.appendChild(
          elSvg("path", {
            class: "ggbi-smooth-line",
            d: lineD,
            fill: "none",
            stroke: highContrast?.isHighContrast ? highContrast.foreground : theme.accent,
            "stroke-width": 2
          })
        );
      }
      annotationText = `OLS: R² = ${formatNum(ols.rSquared, 3)}, ${formatPEquation(ols.pValue)}`;
    } catch {
      // Degenerate x variance; skip smooth line gracefully
    }
  } else if (spec.smoothMethod === "loess" && rawPts2D.length >= 5) {
    try {
      const loess = computeLoess(rawPts2D, { curvePoints: 60 });
      const upper = loess.curve.map((p) => ({
        x: xScale.scale(flip ? p.ciUpper95 : p.x),
        y: yScale.scale(flip ? p.x : p.ciUpper95)
      }));
      const lower = loess.curve.map((p) => ({
        x: xScale.scale(flip ? p.ciLower95 : p.x),
        y: yScale.scale(flip ? p.x : p.ciLower95)
      }));
      const linePts = loess.curve.map((p) => ({
        x: xScale.scale(flip ? p.y : p.x),
        y: yScale.scale(flip ? p.x : p.y)
      }));
      const areaD = buildAreaPath(upper, lower);
      if (areaD) {
        clipped.appendChild(
          elSvg("path", {
            class: "ggbi-smooth-ci",
            d: areaD,
            fill: theme.accent,
            opacity: 0.14
          })
        );
      }
      const lineD = buildLinePath(linePts);
      if (lineD) {
        clipped.appendChild(
          elSvg("path", {
            class: "ggbi-smooth-line",
            d: lineD,
            fill: "none",
            stroke: highContrast?.isHighContrast ? highContrast.foreground : theme.accent,
            "stroke-width": 2
          })
        );
      }
      annotationText = `LOESS (span=${formatNum(loess.span, 2)})`;
    } catch {
      // Skip smooth curve on degenerate input
    }
  }

  const plotted: ScatterPoint<TSelectionId>[] = valid.map((d) => ({
    row: d.row,
    xVal: d.xVal,
    yVal: d.yVal,
    px: xScale.scale(flip ? d.yVal : d.xVal),
    py: yScale.scale(flip ? d.xVal : d.yVal),
    r: computeRadius(d.row.size),
    fill: colorScale.getColor(d.row.color)
  }));

  const useCanvas = plotted.length > ctx.canvasThreshold;
  let renderMode: "svg" | "hybrid_canvas" = "svg";

  if (useCanvas) {
    renderMode = "hybrid_canvas";
    const c2d = ctx.ensureCanvas(plotted.length);
    const canvasItems: CanvasPointItem<TSelectionId>[] = plotted.map((p) => ({
      x: p.px,
      y: p.py,
      r: Math.max(2, Math.min(4.5, p.r * 0.72)),
      fill: p.fill,
      opacity: 0.72,
      rowIndex: p.row.rowIndex,
      selectionId: p.row.selectionId,
      tooltip: buildRowTooltip(p.row, columnLabels)
    }));
    drawCanvasPoints(c2d, canvasItems);
    attachCanvasPointHitOverlay(panelGroup, panelRect, canvasItems, callbacks);
  } else {
    const strokeColor = highContrast?.isHighContrast ? highContrast.background : "rgba(15, 23, 42, 0.28)";
    for (const p of plotted) {
      const circle = elSvg("circle", {
        class: "ggbi-point",
        cx: safeNum(p.px),
        cy: safeNum(p.py),
        r: safeNum(p.r, 4),
        fill: p.fill,
        stroke: strokeColor,
        "stroke-width": 0.75
      });
      const labelText = p.row.label ? `${p.row.label}: ` : "";
      attachMarkInteractivity(circle, {
        rowIndex: p.row.rowIndex,
        ariaLabel: `${labelText}${formatNum(p.xVal, 2)}, ${formatNum(p.yVal, 2)}`,
        selectionId: p.row.selectionId,
        tooltip: buildRowTooltip(p.row, columnLabels),
        callbacks,
        theme,
        highContrast,
        baseOpacity: 0.86
      });
      clipped.appendChild(circle);
    }
  }

  if (!useCanvas && spec.analytics?.enableBrushLasso !== false) {
    attachBrushLasso(
      panelGroup,
      panelRect,
      plotted.map((p) => ({
        x: p.px,
        y: p.py,
        selectionId: p.row.selectionId
      })),
      callbacks
    );
  }

  panelGroup.appendChild(clipped);

  if (!useCanvas && spec.styling?.showDataLabels) {
    drawValueDataLabels(
      panelGroup,
      plotted.map((p) => ({
        x: p.px,
        y: p.py,
        value: flip ? p.xVal : p.yVal,
        offsetY: -(p.r + 3)
      })),
      panelRect,
      theme,
      spec.styling,
      highContrast
    );
  }

  drawCustomReferenceLines(
    panelGroup,
    panelRect,
    theme,
    spec.styling,
    {
      xScale: (v) => xScale.scale(v),
      yScale: (v) => yScale.scale(v)
    },
    highContrast
  );

  if (annotationText && panelRect.width >= 140) {
    panelGroup.appendChild(
      elSvg(
        "text",
        {
          class: "ggbi-annotation",
          x: panelRect.x + 8,
          y: panelRect.y + 14,
          fill: theme.textSecondary,
          "font-family": theme.fontFamily,
          "font-size": Math.max(9, theme.fontSizeLabel - 0.5),
          "font-weight": "600"
        },
        annotationText
      )
    );
  }

  // ggrepel-ts labels with all plotted points passed as extraObstacles
  const labelRequests: RepelTextRequest[] = [];
  for (const p of plotted) {
    const txt = p.row.label ? String(p.row.label).trim() : "";
    if (!txt) {
      continue;
    }
    labelRequests.push({
      id: `pt-${p.row.rowIndex}`,
      text: txt,
      anchorX: p.px,
      anchorY: p.py,
      pointRadius: p.r,
      priority: typeof p.row.labelPriority === "number" && Number.isFinite(p.row.labelPriority)
        ? p.row.labelPriority
        : 1,
      color: highContrast?.isHighContrast ? highContrast.foreground : theme.textPrimary
    });
  }

  const obstacles: RepelObstacle[] = plotted.slice(0, 600).map((p) => ({
    x: p.px,
    y: p.py,
    radius: p.r
  }));

  // Discrete color legend respecting spec.styling.legendPosition
  const legendPos = spec.styling?.legendPosition ?? "auto";
  if (
    legendPos !== "hidden" &&
    !colorScale.isContinuous &&
    colorScale.categories.length >= 2 &&
    colorScale.categories.length <= 10 &&
    panelRect.width >= 200 &&
    panelRect.height >= 120
  ) {
    const legFontSize = Math.max(8.5, Math.min(theme.fontSizeLabel, 10));
    const hasTitle = Boolean(columnLabels.color && columnLabels.color.trim() !== "");
    const titleDisplay = hasTitle ? truncateLabel(columnLabels.color!.trim(), 16) : "";
    const catDisplays = colorScale.categories.map((cat) => ({
      raw: cat,
      display: truncateLabel(cat, 14)
    }));
    const maxItemW = Math.max(
      hasTitle ? estimateTextWidth(titleDisplay, legFontSize) : 0,
      ...catDisplays.map((c) => 16 + estimateTextWidth(c.display, legFontSize))
    );
    const padX = 8;
    const padY = 6;
    const rowH = 14;
    const titleH = hasTitle ? 14 : 0;
    const legW = Math.min(panelRect.width * 0.4, maxItemW + padX * 2);
    const legH = padY * 2 + titleH + catDisplays.length * rowH;
    const legX =
      legendPos === "top"
        ? panelRect.x + 6
        : panelRect.x + panelRect.width - legW - 6;
    const legY =
      legendPos === "bottom"
        ? Math.max(panelRect.y + 6, panelRect.y + panelRect.height - legH - 6)
        : panelRect.y + 6;

    const legGroup = elSvg("g", { class: "ggbi-legend" });
    legGroup.appendChild(
      elSvg("rect", {
        x: safeNum(legX),
        y: safeNum(legY),
        width: safeNum(legW),
        height: safeNum(legH),
        rx: 4,
        fill: theme.panelBackground,
        "fill-opacity": 0.88,
        stroke: theme.gridMajor,
        "stroke-width": 1
      })
    );

    if (hasTitle) {
      legGroup.appendChild(
        elSvg(
          "text",
          {
            x: safeNum(legX + padX),
            y: safeNum(legY + padY + 9),
            fill: theme.textPrimary,
            "font-family": theme.fontFamily,
            "font-size": legFontSize,
            "font-weight": "700"
          },
          titleDisplay
        )
      );
    }

    const swatchStroke = highContrast?.isHighContrast ? highContrast.background : "rgba(15, 23, 42, 0.25)";
    catDisplays.forEach((item, idx) => {
      const cy = legY + padY + titleH + idx * rowH + 7;
      const itemGroup = elSvg("g", { class: "ggbi-legend-item" });
      itemGroup.appendChild(
        elSvg("circle", {
          cx: safeNum(legX + padX + 4),
          cy: safeNum(cy - 1),
          r: 3.5,
          fill: colorScale.getColor(item.raw),
          stroke: swatchStroke,
          "stroke-width": 0.6
        })
      );
      itemGroup.appendChild(
        elSvg(
          "text",
          {
            x: safeNum(legX + padX + 13),
            y: safeNum(cy + legFontSize * 0.28),
            fill: theme.textPrimary,
            "font-family": theme.fontFamily,
            "font-size": legFontSize
          },
          item.display
        )
      );
      const matchingIds = plotted
        .filter((p) => p.row.color !== null && p.row.color !== undefined && String(p.row.color) === item.raw)
        .map((p) => p.row.selectionId);
      attachLegendSelection(itemGroup, item.raw, matchingIds, callbacks);
      legGroup.appendChild(itemGroup);
    });

    panelGroup.appendChild(legGroup);

    // Reserve legend box as obstacles so ggrepel-ts labels stay clear of it
    const obsR = 10;
    for (let oy = legY + obsR; oy <= legY + legH; oy += 18) {
      for (let ox = legX + obsR; ox <= legX + legW; ox += 18) {
        obstacles.push({ x: ox, y: oy, radius: obsR });
      }
    }
  }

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
    obstacles
  );

  return { renderMode, markCount: plotted.length, visibleLabelCount };
}
