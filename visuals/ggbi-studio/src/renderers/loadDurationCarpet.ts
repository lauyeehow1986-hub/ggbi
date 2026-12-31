import { computeLoadDurationCarpet, type LoadInputRow } from "@ggbi/esg-ops";
import {
  createBandScale,
  createLinearScale,
  getContinuousColor,
  type GGDataRow,
  type GGPanelRect,
  type GGThemeTokens,
  type HighContrastPalette
} from "@ggbi/core";
import {
  attachMarkInteractivity,
  buildAreaPath,
  buildLinePath,
  buildNumericTicks,
  createStyledYScale,
  drawAxesAndGrid,
  drawCustomReferenceLines,
  elSvg,
  formatNum,
  formatPbiValue,
  getHighContrastSeriesColor,
  safeNum,
  truncateLabel,
  type AxisTick
} from "./svgHelpers";
import type { PanelRenderContext, PanelRenderResult } from "./types";

function drawKpiPill(
  parent: SVGGElement,
  rect: GGPanelRect,
  text: string,
  theme: GGThemeTokens,
  highContrast?: HighContrastPalette,
  rightEdge?: number
): void {
  const isCompact = rect.width < 320 || rect.height < 180;
  const fontSize = isCompact ? 8.5 : Math.min(10.5, theme.fontSizeLabel);
  const availRight = rightEdge !== undefined ? Math.min(rect.x + rect.width - 4, rightEdge) : rect.x + rect.width - 4;
  const availW = Math.max(80, availRight - rect.x);
  const maxChars = Math.max(16, Math.floor((availW - 10) / (fontSize * 0.56)));
  const display = truncateLabel(text, maxChars);
  const pillW = Math.min(availW, Math.max(76, display.length * fontSize * 0.56 + 16));
  const pillH = isCompact ? 17 : 21;
  const px = availRight - pillW;
  const py = rect.y + 1;
  const isHC = Boolean(highContrast?.isHighContrast);

  const g = elSvg("g", { class: "ggbi-load-kpi", "pointer-events": "none" });
  g.appendChild(
    elSvg("rect", {
      x: safeNum(px),
      y: safeNum(py),
      width: Math.max(1, safeNum(pillW)),
      height: Math.max(1, safeNum(pillH)),
      rx: 4,
      fill: isHC
        ? (highContrast?.background ?? "#000000")
        : theme.isDark
          ? "rgba(15, 23, 42, 0.88)"
          : "rgba(255, 255, 255, 0.92)",
      stroke: isHC ? (highContrast?.foreground ?? "#FFFFFF") : theme.gridMajor,
      "stroke-width": isHC ? 1.4 : 1
    })
  );
  g.appendChild(
    elSvg(
      "text",
      {
        x: safeNum(px + pillW * 0.5),
        y: safeNum(py + pillH * 0.5 + fontSize * 0.34),
        fill: isHC ? (highContrast?.foreground ?? "#FFFFFF") : theme.textPrimary,
        "font-family": theme.fontFamily,
        "font-size": fontSize,
        "font-weight": "600",
        "text-anchor": "middle"
      },
      display
    )
  );
  parent.appendChild(g);
}

function renderEmptyState<TSelectionId>(
  ctx: PanelRenderContext<TSelectionId>,
  xTitle: string,
  yTitle: string,
  message: string
): PanelRenderResult {
  const { panelGroup, panelRect, theme } = ctx;
  const isCompact = panelRect.width < 280 || panelRect.height < 160;
  drawAxesAndGrid(panelGroup, panelRect, theme, { xTitle, yTitle });
  panelGroup.appendChild(
    elSvg(
      "text",
      {
        class: "ggbi-empty-state",
        x: safeNum(panelRect.x + panelRect.width * 0.5),
        y: safeNum(panelRect.y + panelRect.height * 0.5),
        fill: theme.textMuted,
        "font-family": theme.fontFamily,
        "font-size": isCompact ? 9 : theme.fontSizeLabel,
        "text-anchor": "middle"
      },
      truncateLabel(message, Math.max(18, Math.floor(panelRect.width / 6.8)))
    )
  );
  return { renderMode: "svg", markCount: 0, visibleLabelCount: 0 };
}

export function renderLoadDurationCarpet<TSelectionId>(
  ctx: PanelRenderContext<TSelectionId>
): PanelRenderResult {
  const {
    panelGroup,
    defs,
    panelRect,
    rows,
    spec,
    theme,
    columnLabels,
    columnFormats,
    highContrast,
    callbacks,
    clipId
  } = ctx;

  const isHC = Boolean(highContrast?.isHighContrast);
  const mode = spec.esgOpsV8?.loadMode === "duration" ? "duration" : "carpet";
  const loadLabel = columnLabels.y ?? "Load (MW)";
  const fmtLoad = (v: number): string =>
    columnFormats?.y ? formatPbiValue(v, columnFormats.y, 1) : formatNum(v, 1);

  const inputs: LoadInputRow[] = [];
  const rowByCell = new Map<string, GGDataRow<TSelectionId>>();

  for (const row of rows) {
    const dayStr =
      row.x instanceof Date
        ? row.x.toISOString().slice(0, 10)
        : row.x !== null && row.x !== undefined
          ? String(row.x).trim()
          : "";
    const loadVal = typeof row.y === "number" && Number.isFinite(row.y) ? row.y : null;
    const hourVal = typeof row.y2 === "number" && Number.isFinite(row.y2) ? row.y2 : null;
    if (!dayStr || loadVal === null || hourVal === null) {
      continue;
    }
    const clampedHour = Math.max(0, Math.min(23, Math.round(hourVal)));
    inputs.push({ day: dayStr, hour: clampedHour, load: loadVal });
    const key = `${dayStr}\u0000${clampedHour}`;
    if (!rowByCell.has(key)) {
      rowByCell.set(key, row);
    }
  }

  const result = computeLoadDurationCarpet(inputs);
  if (!result || result.cells.length === 0) {
    return renderEmptyState(
      ctx,
      mode === "duration" ? "% Time Exceeded" : (columnLabels.x ?? "Day"),
      mode === "duration" ? loadLabel : (columnLabels.y2 ?? "Hour"),
      "Bind X (Day), Y (Load MW), and Y2 (Hour 0–23)"
    );
  }

  const kpiText = `Peak: ${fmtLoad(result.maxLoad)} | Mean: ${fmtLoad(result.meanLoad)} | Base95: ${fmtLoad(result.baseloadP95)} | LF: ${formatNum(result.loadFactor * 100, 1)}%`;

  if (mode === "duration") {
    const xScale = createLinearScale(
      [0, 100],
      [panelRect.x, panelRect.x + panelRect.width]
    );
    const span = Math.max(1e-6, result.maxLoad - result.minLoad);
    const yLo = Math.max(0, result.minLoad - span * 0.08);
    const yHi = result.maxLoad + span * 0.14;
    const yScale = createStyledYScale(
      [yLo, yHi],
      panelRect.y + panelRect.height,
      panelRect.y,
      spec.styling
    );

    const xTicks = buildNumericTicks(xScale, panelRect.width, 0).map((t) => ({
      pos: t.pos,
      label: `${t.label}%`
    }));
    const yTicks = buildNumericTicks(yScale, panelRect.height, 1, columnFormats?.y);

    drawAxesAndGrid(panelGroup, panelRect, theme, {
      xTicks,
      yTicks,
      xTitle: "% Time Exceeded",
      yTitle: loadLabel,
      showXGrid: true,
      showYGrid: true
    });

    const contentG = elSvg("g", {
      class: "ggbi-ldc-content",
      "clip-path": `url(#${clipId})`
    });

    const lineColor = isHC
      ? (highContrast?.foreground ?? "#FFFFFF")
      : getHighContrastSeriesColor(spec.palette, 0, 3, theme.isDark);
    const curvePts = result.durationCurve.map((pt) => ({
      x: xScale.scale(pt.pctExceedance),
      y: yScale.scale(pt.load)
    }));
    const baseLineY = panelRect.y + panelRect.height;
    const lowerPts = curvePts.map((p) => ({ x: p.x, y: baseLineY }));

    const areaPath = buildAreaPath(curvePts, lowerPts);
    if (areaPath) {
      contentG.appendChild(
        elSvg("path", {
          class: "ggbi-ldc-area",
          d: areaPath,
          fill: lineColor,
          "fill-opacity": isHC ? 0.18 : 0.2,
          stroke: "none"
        })
      );
    }

    const linePath = buildLinePath(curvePts);
    if (linePath) {
      contentG.appendChild(
        elSvg("path", {
          class: "ggbi-ldc-line",
          d: linePath,
          fill: "none",
          stroke: lineColor,
          "stroke-width": 2.2,
          "stroke-linejoin": "round",
          "stroke-linecap": "round"
        })
      );
    }

    // Dashed Peak P05 and Baseload P95 reference lines
    const refSpecs = [
      {
        label: `Peak P05: ${fmtLoad(result.peakP05)}`,
        value: result.peakP05,
        color: isHC ? (highContrast?.bad ?? highContrast?.foreground ?? "#FFFFFF") : "#D55E00",
        cls: "ggbi-ldc-p05",
        alignEnd: true
      },
      {
        label: `Baseload P95: ${fmtLoad(result.baseloadP95)}`,
        value: result.baseloadP95,
        color: isHC ? (highContrast?.good ?? highContrast?.foreground ?? "#FFFFFF") : "#009E73",
        cls: "ggbi-ldc-p95",
        alignEnd: false
      }
    ];
    const refFontSize = panelRect.width < 320 ? 8.5 : Math.min(10, theme.fontSizeLabel);
    for (const ref of refSpecs) {
      const py = yScale.scale(ref.value);
      if (!Number.isFinite(py) || py < panelRect.y - 1 || py > panelRect.y + panelRect.height + 1) {
        continue;
      }
      contentG.appendChild(
        elSvg("line", {
          class: `${ref.cls}-line`,
          x1: safeNum(panelRect.x),
          y1: safeNum(py),
          x2: safeNum(panelRect.x + panelRect.width),
          y2: safeNum(py),
          stroke: ref.color,
          "stroke-width": 1.4,
          "stroke-dasharray": "6,4"
        })
      );
      const labelY = py - 4 < panelRect.y + refFontSize + 22 ? py + refFontSize + 3 : py - 4;
      const txt = elSvg(
        "text",
        {
          class: `${ref.cls}-label`,
          x: safeNum(ref.alignEnd ? panelRect.x + panelRect.width - 6 : panelRect.x + 6),
          y: safeNum(labelY),
          fill: ref.color,
          stroke: theme.panelBackground,
          "stroke-width": 3,
          "stroke-linejoin": "round",
          "font-family": theme.fontFamily,
          "font-size": refFontSize,
          "font-weight": "600",
          "text-anchor": ref.alignEnd ? "end" : "start"
        },
        ref.label
      );
      txt.style.paintOrder = "stroke fill";
      contentG.appendChild(txt);
    }

    // Interactive probe points along duration curve
    const sampleStep = Math.max(1, Math.floor(result.durationCurve.length / 25));
    const firstRow = rows[0];
    let markCount = 1;
    for (let i = 0; i < result.durationCurve.length; i += sampleStep) {
      const pt = result.durationCurve[i];
      const cx = xScale.scale(pt.pctExceedance);
      const cy = yScale.scale(pt.load);
      const dot = elSvg("circle", {
        class: "ggbi-ldc-point",
        cx: safeNum(cx),
        cy: safeNum(cy),
        r: 3.5,
        fill: lineColor,
        stroke: theme.panelBackground,
        "stroke-width": 1
      });
      if (firstRow) {
        attachMarkInteractivity(dot, {
          rowIndex: i,
          ariaLabel: `Exceedance ${formatNum(pt.pctExceedance, 1)}%: ${fmtLoad(pt.load)}`,
          selectionId: firstRow.selectionId,
          tooltip: {
            items: [
              { displayName: "% Time Exceeded", value: `${formatNum(pt.pctExceedance, 1)}%` },
              { displayName: loadLabel, value: fmtLoad(pt.load) },
              { displayName: "Load Factor", value: `${formatNum(result.loadFactor * 100, 1)}%` }
            ],
            selectionId: firstRow.selectionId
          },
          callbacks,
          theme,
          highContrast,
          baseOpacity: 0.72
        });
      }
      contentG.appendChild(dot);
      markCount++;
    }

    panelGroup.appendChild(contentG);

    drawCustomReferenceLines(
      panelGroup,
      panelRect,
      theme,
      spec.styling,
      { xScale: xScale.scale, yScale: yScale.scale },
      highContrast
    );

    drawKpiPill(panelGroup, panelRect, kpiText, theme, highContrast);
    return { renderMode: "svg", markCount, visibleLabelCount: 0 };
  }

  // Default: "carpet" Day x Hour heatmap grid with vertical colorbar
  const showColorbar = panelRect.width >= 200;
  const cbW = showColorbar ? Math.max(9, Math.min(13, panelRect.width * 0.028)) : 0;
  const cbGap = showColorbar ? 10 : 0;
  const cbLabelW = showColorbar ? (panelRect.width < 320 ? 32 : 44) : 0;
  const headerReserve = panelRect.height >= 160 ? 26 : 20;

  const gridRect: GGPanelRect = {
    x: panelRect.x,
    y: panelRect.y + headerReserve,
    width: Math.max(30, panelRect.width - cbW - cbGap - cbLabelW),
    height: Math.max(30, panelRect.height - headerReserve)
  };

  const hourLabels = result.hours.map((h) => `${String(h).padStart(2, "0")}:00`);
  const xScale = createBandScale(result.days, [gridRect.x, gridRect.x + gridRect.width], 0.02, 0);
  const yScale = createBandScale(hourLabels, [gridRect.y + gridRect.height, gridRect.y], 0.02, 0);

  // Smart tick thinning for dense day/hour axes
  const maxXTicks = Math.max(2, Math.floor(gridRect.width / (panelRect.width < 340 ? 52 : 66)));
  const xStep = Math.max(1, Math.ceil(result.days.length / maxXTicks));
  const xTicks: AxisTick[] = [];
  for (let i = 0; i < result.days.length; i += xStep) {
    const d = result.days[i];
    xTicks.push({ pos: xScale.center(d), label: d });
  }

  const maxYTicks = Math.max(2, Math.floor(gridRect.height / 24));
  const yStep = Math.max(1, Math.ceil(hourLabels.length / maxYTicks));
  const yTicks: AxisTick[] = [];
  for (let i = 0; i < hourLabels.length; i += yStep) {
    const h = hourLabels[i];
    yTicks.push({ pos: yScale.center(h), label: h });
  }

  drawAxesAndGrid(panelGroup, gridRect, theme, {
    xTicks,
    yTicks,
    xTitle: columnLabels.x ?? "Day",
    yTitle: columnLabels.y2 ?? "Hour",
    showXGrid: false,
    showYGrid: false,
    rotateXLabels: result.days.length > 8
  });

  const loadSpan = Math.max(1e-9, result.maxLoad - result.minLoad);
  const cellW = Math.max(1, xScale.bandwidth());
  const cellH = Math.max(1, yScale.bandwidth());
  const cellsG = elSvg("g", { class: "ggbi-carpet-cells" });

  let markCount = 0;
  for (const cell of result.cells) {
    const hLabel = `${String(cell.hour).padStart(2, "0")}:00`;
    const cx = xScale.scale(cell.day);
    const cy = yScale.scale(hLabel);
    const t = Math.max(0, Math.min(1, (cell.load - result.minLoad) / loadSpan));

    const fill = isHC
      ? t >= 0.66
        ? (highContrast?.foreground ?? "#FFFFFF")
        : t >= 0.33
          ? (highContrast?.hyperlink ?? highContrast?.foreground ?? "#FFFFFF")
          : (highContrast?.background ?? "#000000")
      : getContinuousColor(spec.palette, t);

    const rectEl = elSvg("rect", {
      class: "ggbi-carpet-cell",
      x: safeNum(cx),
      y: safeNum(cy),
      width: safeNum(cellW),
      height: safeNum(cellH),
      fill,
      stroke: isHC ? (highContrast?.foreground ?? "#FFFFFF") : "none",
      "stroke-width": isHC ? 0.5 : 0
    });

    const row = rowByCell.get(`${cell.day}\u0000${cell.hour}`);
    if (row) {
      attachMarkInteractivity(rectEl, {
        rowIndex: row.rowIndex,
        ariaLabel: `${cell.day} ${hLabel}: ${fmtLoad(cell.load)}`,
        selectionId: row.selectionId,
        tooltip: {
          items: [
            { displayName: columnLabels.x ?? "Day", value: cell.day },
            { displayName: columnLabels.y2 ?? "Hour", value: hLabel },
            { displayName: loadLabel, value: fmtLoad(cell.load) }
          ],
          selectionId: row.selectionId
        },
        callbacks,
        theme,
        highContrast,
        baseOpacity: 1,
        applyOpacity: false
      });
    }

    cellsG.appendChild(rectEl);
    markCount++;
  }
  panelGroup.appendChild(cellsG);

  // Vertical continuous colorbar
  if (showColorbar) {
    const gradId = `ggbi-load-cb-${clipId}`;
    const grad = elSvg("linearGradient", {
      id: gradId,
      x1: "0%",
      y1: "100%",
      x2: "0%",
      y2: "0%"
    });
    const stops = 10;
    for (let s = 0; s <= stops; s++) {
      const frac = s / stops;
      const stopColor = isHC
        ? frac >= 0.66
          ? (highContrast?.foreground ?? "#FFFFFF")
          : frac >= 0.33
            ? (highContrast?.hyperlink ?? highContrast?.foreground ?? "#FFFFFF")
            : (highContrast?.background ?? "#000000")
        : getContinuousColor(spec.palette, frac);
      grad.appendChild(
        elSvg("stop", {
          offset: `${Math.round(frac * 100)}%`,
          "stop-color": stopColor
        })
      );
    }
    defs.appendChild(grad);

    const cbX = gridRect.x + gridRect.width + cbGap;
    const cbY = gridRect.y;
    const cbH = gridRect.height;
    const cbG = elSvg("g", { class: "ggbi-carpet-colorbar", "pointer-events": "none" });
    cbG.appendChild(
      elSvg("rect", {
        x: safeNum(cbX),
        y: safeNum(cbY),
        width: safeNum(cbW),
        height: safeNum(cbH),
        rx: 2,
        fill: `url(#${gradId})`,
        stroke: isHC ? (highContrast?.foreground ?? "#FFFFFF") : theme.gridMajor,
        "stroke-width": isHC ? 1.2 : 0.8
      })
    );

    const cbFontSize = panelRect.width < 320 ? 8 : Math.min(9.5, theme.fontSizeAxisTick);
    const midVal = (result.minLoad + result.maxLoad) * 0.5;
    const cbTicks = [
      { y: cbY + cbFontSize * 0.5, label: fmtLoad(result.maxLoad) },
      { y: cbY + cbH * 0.5 + cbFontSize * 0.32, label: fmtLoad(midVal) },
      { y: cbY + cbH - 1, label: fmtLoad(result.minLoad) }
    ];
    for (const ct of cbTicks) {
      cbG.appendChild(
        elSvg(
          "text",
          {
            x: safeNum(cbX + cbW + 4),
            y: safeNum(ct.y),
            fill: isHC ? (highContrast?.foreground ?? "#FFFFFF") : theme.textSecondary,
            "font-family": theme.fontFamily,
            "font-size": cbFontSize
          },
          truncateLabel(ct.label, 8)
        )
      );
    }
    panelGroup.appendChild(cbG);
  }

  // Top-right KPI pill aligned to heatmap grid right edge so it never overlaps the colorbar top tick
  drawKpiPill(panelGroup, panelRect, kpiText, theme, highContrast, gridRect.x + gridRect.width);

  return {
    renderMode: "svg",
    markCount,
    visibleLabelCount: 0
  };
}
