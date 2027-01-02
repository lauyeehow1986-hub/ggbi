import { computePayEquityBand, type PayEquityInputRow } from "@ggbi/esg-ops";
import {
  createLinearScale,
  type GGDataRow,
  type GGPanelRect,
  type GGThemeTokens,
  type HighContrastPalette
} from "@ggbi/core";
import type { RepelObstacle } from "@ggbi/repel";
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
  buildLinePath,
  buildNumericTicks,
  createStyledYScale,
  drawAxesAndGrid,
  drawCustomReferenceLines,
  elSvg,
  formatNum,
  formatRoleValue,
  getHighContrastSeriesColor,
  safeNum,
  toNumericX,
  truncateLabel
} from "./svgHelpers";
import type { PanelRenderContext, PanelRenderResult } from "./types";

function drawKpiBadge(
  parent: SVGGElement,
  rect: GGPanelRect,
  text: string,
  theme: GGThemeTokens,
  highContrast?: HighContrastPalette
): void {
  const isCompact = rect.width < 320 || rect.height < 180;
  const fontSize = isCompact ? 8.5 : Math.min(10.5, theme.fontSizeLabel);
  const maxChars = Math.max(16, Math.floor((rect.width - 14) / (fontSize * 0.56)));
  const display = truncateLabel(text, maxChars);
  const badgeW = Math.min(rect.width - 8, Math.max(76, display.length * fontSize * 0.56 + 16));
  const badgeH = isCompact ? 17 : 21;
  const bx = rect.x + rect.width - badgeW - 4;
  const by = rect.y + 4;
  const isHC = Boolean(highContrast?.isHighContrast);

  const g = elSvg("g", { class: "ggbi-payequity-kpi", "pointer-events": "none" });
  g.appendChild(
    elSvg("rect", {
      x: safeNum(bx),
      y: safeNum(by),
      width: Math.max(1, safeNum(badgeW)),
      height: Math.max(1, safeNum(badgeH)),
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
        x: safeNum(bx + badgeW * 0.5),
        y: safeNum(by + badgeH * 0.5 + fontSize * 0.34),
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

export function renderPayEquityBand<TSelectionId>(
  ctx: PanelRenderContext<TSelectionId>
): PanelRenderResult {
  const {
    panelGroup,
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
  const xTitle = columnLabels.x ?? "Grade / Tenure";
  const yTitle = columnLabels.y ?? "Compensation";

  const inputs: PayEquityInputRow[] = [];
  const rowByIndex = new Map<number, GGDataRow<TSelectionId>>();
  const idsByGroup = new Map<string, TSelectionId[]>();
  let hasLabelBound = false;

  for (const row of rows) {
    const xv = toNumericX(row.x);
    const pay = typeof row.y === "number" && Number.isFinite(row.y) ? row.y : null;
    if (xv === null || pay === null || pay <= 0) {
      continue;
    }
    const labelStr =
      row.label !== null && row.label !== undefined && String(row.label).trim() !== ""
        ? String(row.label).trim()
        : row.y2Label !== null && row.y2Label !== undefined
          ? String(row.y2Label).trim()
          : "";
    if (labelStr.length > 0) {
      hasLabelBound = true;
    }
    const grpStr =
      row.color !== null && row.color !== undefined && String(row.color).trim() !== ""
        ? String(row.color).trim()
        : "All";
    const grpIds = idsByGroup.get(grpStr);
    if (grpIds) {
      grpIds.push(row.selectionId);
    } else {
      idsByGroup.set(grpStr, [row.selectionId]);
    }
    inputs.push({
      x: xv,
      pay,
      group: grpStr,
      label: labelStr || `#${row.rowIndex + 1}`,
      rowIndex: row.rowIndex
    });
    rowByIndex.set(row.rowIndex, row);
  }

  const result = computePayEquityBand(inputs);
  if (!result || result.points.length < 3) {
    return renderEmptyState(
      ctx,
      xTitle,
      yTitle,
      "Bind ≥3 rows with numeric X (Grade/Tenure) and Y (Pay > 0)"
    );
  }

  // Domain extents covering both observed pay and ±15% regression band
  let xMin = Infinity;
  let xMax = -Infinity;
  let yMin = Infinity;
  let yMax = -Infinity;
  for (const c of result.curve) {
    if (c.x < xMin) xMin = c.x;
    if (c.x > xMax) xMax = c.x;
    if (c.low < yMin) yMin = c.low;
    if (c.high > yMax) yMax = c.high;
  }
  for (const p of result.points) {
    if (p.pay < yMin) yMin = p.pay;
    if (p.pay > yMax) yMax = p.pay;
  }
  const xSpan = Math.max(1e-6, xMax - xMin);
  const ySpan = Math.max(1e-6, yMax - yMin);

  const xScale = createLinearScale(
    [xMin - xSpan * 0.06, xMax + xSpan * 0.06],
    [panelRect.x, panelRect.x + panelRect.width]
  );
  const yScale = createStyledYScale(
    [Math.max(0, yMin - ySpan * 0.08), yMax + ySpan * 0.14],
    panelRect.y + panelRect.height,
    panelRect.y,
    spec.styling
  );

  const xTicks = buildNumericTicks(xScale, panelRect.width, 1, columnFormats?.x);
  const yTicks = buildNumericTicks(yScale, panelRect.height, 0, columnFormats?.y);

  drawAxesAndGrid(panelGroup, panelRect, theme, {
    xTicks,
    yTicks,
    xTitle,
    yTitle,
    showXGrid: true,
    showYGrid: true
  });

  const contentG = elSvg("g", {
    class: "ggbi-payequity-content",
    "clip-path": `url(#${clipId})`
  });

  // ±15% target compensation band + OLS regression line
  const upperPts = result.curve.map((c) => ({ x: xScale.scale(c.x), y: yScale.scale(c.high) }));
  const lowerPts = result.curve.map((c) => ({ x: xScale.scale(c.x), y: yScale.scale(c.low) }));
  const midPts = result.curve.map((c) => ({ x: xScale.scale(c.x), y: yScale.scale(c.mid) }));

  const bandColor = isHC
    ? (highContrast?.foreground ?? "#FFFFFF")
    : theme.isDark
      ? "#38BDF8"
      : "#0072B2";
  const bandPath = buildAreaPath(upperPts, lowerPts);
  if (bandPath) {
    contentG.appendChild(
      elSvg("path", {
        class: "ggbi-payequity-band",
        d: bandPath,
        fill: bandColor,
        "fill-opacity": isHC ? 0.12 : theme.isDark ? 0.18 : 0.13,
        stroke: "none"
      })
    );
  }
  const upperLine = buildLinePath(upperPts);
  const lowerLine = buildLinePath(lowerPts);
  if (upperLine) {
    contentG.appendChild(
      elSvg("path", {
        class: "ggbi-payequity-band-upper",
        d: upperLine,
        fill: "none",
        stroke: bandColor,
        "stroke-width": 1,
        "stroke-dasharray": "4,3",
        "stroke-opacity": 0.65
      })
    );
  }
  if (lowerLine) {
    contentG.appendChild(
      elSvg("path", {
        class: "ggbi-payequity-band-lower",
        d: lowerLine,
        fill: "none",
        stroke: bandColor,
        "stroke-width": 1,
        "stroke-dasharray": "4,3",
        "stroke-opacity": 0.65
      })
    );
  }
  const midLine = buildLinePath(midPts);
  if (midLine) {
    contentG.appendChild(
      elSvg("path", {
        class: "ggbi-payequity-ols",
        d: midLine,
        fill: "none",
        stroke: isHC ? (highContrast?.foreground ?? "#FFFFFF") : theme.textPrimary,
        "stroke-width": 2,
        "stroke-opacity": 0.9
      })
    );
  }

  // Cohort color mapping
  const groups = result.groupGaps.map((g) => g.group);
  const groupColorMap = new Map<string, string>();
  groups.forEach((grp, idx) => {
    if (isHC) {
      const hcColors = [
        highContrast?.foreground ?? "#FFFFFF",
        highContrast?.hyperlink ?? highContrast?.foreground ?? "#FFFFFF",
        highContrast?.good ?? highContrast?.foreground ?? "#FFFFFF",
        highContrast?.tableAccent ?? highContrast?.foreground ?? "#FFFFFF"
      ];
      groupColorMap.set(grp, hcColors[idx % hcColors.length]);
    } else {
      groupColorMap.set(grp, getHighContrastSeriesColor(spec.palette, idx, groups.length, theme.isDark));
    }
  });

  const alertColor = isHC ? (highContrast?.bad ?? highContrast?.foreground ?? "#FFFFFF") : "#D55E00";
  const fmtPay = (v: number): string => formatRoleValue("y", v, 0, columnFormats?.y);
  const fmtX = (v: number): string => formatRoleValue("x", v, 1, columnFormats?.x);

  const ptsG = elSvg("g", { class: "ggbi-payequity-points" });
  const pointR = panelRect.width < 320 ? 3.5 : result.points.length > 150 ? 3.2 : 4.5;
  const obstacles: RepelObstacle[] = [];
  const outlierCandidates: Array<{ pt: (typeof result.points)[number]; px: number; py: number }> = [];

  const useCanvas = result.points.length > ctx.canvasThreshold;
  let renderMode: "svg" | "hybrid_canvas" = "svg";
  const canvasItems: CanvasPointItem<TSelectionId>[] = [];

  let markCount = 0;
  for (const pt of result.points) {
    const px = xScale.scale(pt.x);
    const py = yScale.scale(pt.pay);
    if (!Number.isFinite(px) || !Number.isFinite(py)) continue;

    const fill = groupColorMap.get(pt.group) ?? theme.accent;
    const isOutlier = pt.status !== "in_band";
    const stroke = isOutlier
      ? alertColor
      : isHC
        ? (highContrast?.background ?? "#000000")
        : theme.panelBackground;

    if (isOutlier) {
      outlierCandidates.push({ pt, px, py });
      if (!useCanvas) {
        ptsG.appendChild(
          elSvg("circle", {
            class: "ggbi-payequity-outlier-ring",
            cx: safeNum(px),
            cy: safeNum(py),
            r: safeNum(pointR + 2.8),
            fill: "none",
            stroke: alertColor,
            "stroke-width": 1.8,
            "pointer-events": "none"
          })
        );
      }
    }

    const row = rowByIndex.get(pt.rowIndex);
    const statusLabel =
      pt.status === "under"
        ? "Below Band (<85%)"
        : pt.status === "over"
          ? "Above Band (>115%)"
          : "In Band (±15%)";
    const items = row
      ? [
          { displayName: columnLabels.label ?? "Staff ID", value: pt.label },
          { displayName: columnLabels.color ?? "Cohort", value: pt.group },
          { displayName: xTitle, value: fmtX(pt.x) },
          { displayName: yTitle, value: fmtPay(pt.pay) },
          { displayName: "Expected Pay", value: fmtPay(pt.expectedPay) },
          { displayName: "Compa-Ratio", value: `${formatNum(pt.compaRatio * 100, 1)}%` },
          { displayName: "Residual", value: `${pt.residualPct >= 0 ? "+" : ""}${formatNum(pt.residualPct, 1)}%` },
          { displayName: "Status", value: statusLabel },
          ...row.tooltipExtras.map((extra) => ({ displayName: extra.displayName, value: extra.value }))
        ]
      : [];

    if (useCanvas) {
      if (row) {
        canvasItems.push({
          x: safeNum(px),
          y: safeNum(py),
          r: Math.max(1.8, Math.min(4.8, isOutlier ? pointR * 0.95 : pointR * 0.72)),
          fill,
          stroke,
          opacity: isHC ? 1 : isOutlier ? 0.94 : 0.72,
          rowIndex: row.rowIndex,
          selectionId: row.selectionId,
          tooltip: { items, selectionId: row.selectionId }
        });
      }
    } else {
      const circle = elSvg("circle", {
        class: isOutlier ? "ggbi-payequity-point ggbi-payequity-outlier" : "ggbi-payequity-point",
        cx: safeNum(px),
        cy: safeNum(py),
        r: safeNum(pointR),
        fill,
        stroke,
        "stroke-width": isOutlier ? 1.5 : 1
      });

      if (row) {
        attachMarkInteractivity(circle, {
          rowIndex: row.rowIndex,
          ariaLabel: `${pt.label} (${pt.group}): ${fmtPay(pt.pay)}, compa-ratio ${formatNum(pt.compaRatio * 100, 1)}% (${statusLabel})`,
          selectionId: row.selectionId,
          tooltip: { items, selectionId: row.selectionId },
          callbacks,
          theme,
          highContrast,
          baseOpacity: isHC ? 1 : isOutlier ? 0.95 : 0.78
        });
      }

      ptsG.appendChild(circle);
    }
    markCount++;
    if (obstacles.length < 250) {
      obstacles.push({ x: px, y: py, radius: isOutlier ? pointR + 3 : pointR + 1 });
    }
  }
  contentG.appendChild(ptsG);
  panelGroup.appendChild(contentG);

  if (useCanvas) {
    renderMode = "hybrid_canvas";
    const c2d = ctx.ensureCanvas(canvasItems.length);
    if (c2d) {
      c2d.save();
      c2d.beginPath();
      c2d.rect(panelRect.x, panelRect.y, panelRect.width, panelRect.height);
      c2d.clip();
      // Draw outlier rings underneath Canvas2D scatter points
      for (const out of outlierCandidates) {
        c2d.beginPath();
        c2d.arc(safeNum(out.px), safeNum(out.py), Math.max(2.8, Math.min(6.6, pointR * 0.95 + 1.8)), 0, Math.PI * 2);
        c2d.strokeStyle = alertColor;
        c2d.lineWidth = 1.4;
        c2d.stroke();
      }
      drawCanvasPoints(c2d, canvasItems);
      c2d.restore();
    }
    attachCanvasPointHitOverlay(panelGroup, panelRect, canvasItems, callbacks);
  }

  // Custom reference lines & annotations
  drawCustomReferenceLines(
    panelGroup,
    panelRect,
    theme,
    spec.styling,
    { xScale: xScale.scale, yScale: yScale.scale },
    highContrast
  );

  // Outlier repel labels (max 20) when label role is bound
  let visibleLabelCount = 0;
  if (hasLabelBound && outlierCandidates.length > 0) {
    outlierCandidates.sort((a, b) => Math.abs(b.pt.residualPct) - Math.abs(a.pt.residualPct));
    const topOutliers = outlierCandidates.slice(0, 20);
    const labelRequests: RepelTextRequest[] = topOutliers.map((item, idx) => ({
      id: `pe-${idx}`,
      text: item.pt.label,
      anchorX: item.px,
      anchorY: item.py,
      pointRadius: pointR + 3,
      priority: Math.abs(item.pt.residualPct),
      color: isHC ? (highContrast?.foreground ?? "#FFFFFF") : alertColor
    }));
    visibleLabelCount = renderRepelLabels(
      panelGroup,
      labelRequests,
      {
        left: panelRect.x + 2,
        top: panelRect.y + 26,
        right: panelRect.x + panelRect.width - 2,
        bottom: panelRect.y + panelRect.height - 2
      },
      spec,
      theme,
      obstacles,
      {
        direction: "both",
        maxLabels: 20,
        maxChars: panelRect.width < 360 ? 12 : 18
      }
    );
  }

  // Compact top-left cohort legend when multiple cohorts exist (clickable for cross-filtering)
  if (groups.length > 1 && panelRect.width >= 340 && panelRect.height >= 200) {
    const legG = elSvg("g", { class: "ggbi-payequity-legend" });
    const legFont = Math.min(9.5, theme.fontSizeLabel);
    let lx = panelRect.x + 8;
    const ly = panelRect.y + 14;
    const maxRight = panelRect.x + panelRect.width * 0.48;
    for (const grp of groups.slice(0, 4)) {
      const label = truncateLabel(grp, 12);
      const itemW = label.length * legFont * 0.58 + 18;
      if (lx + itemW > maxRight && lx > panelRect.x + 8) {
        break;
      }
      const itemG = elSvg("g", { class: "ggbi-legend-item" });
      itemG.appendChild(
        elSvg("circle", {
          cx: safeNum(lx + 4),
          cy: safeNum(ly - 3),
          r: 3.5,
          fill: groupColorMap.get(grp) ?? theme.accent,
          stroke: isHC ? (highContrast?.foreground ?? "#FFFFFF") : "none",
          "stroke-width": isHC ? 0.8 : 0
        })
      );
      const txt = elSvg(
        "text",
        {
          x: safeNum(lx + 11),
          y: safeNum(ly),
          fill: isHC ? (highContrast?.foreground ?? "#FFFFFF") : theme.textSecondary,
          stroke: theme.panelBackground,
          "stroke-width": 2.5,
          "stroke-linejoin": "round",
          "font-family": theme.fontFamily,
          "font-size": legFont,
          "font-weight": "500"
        },
        label
      );
      txt.style.paintOrder = "stroke fill";
      itemG.appendChild(txt);
      attachLegendSelection(itemG, grp, idsByGroup.get(grp) ?? [], callbacks);
      legG.appendChild(itemG);
      lx += itemW;
    }
    panelGroup.appendChild(legG);
  }

  // Top-right KPI badge
  const outCount = result.underCount + result.overCount;
  const pPart =
    result.gapPValue === null
      ? ""
      : result.gapPValue < 0.001
        ? " (p<0.001)"
        : ` (p=${result.gapPValue.toFixed(3)})`;
  const badgeText = `R²=${formatNum(result.r2, 2)} | Max Gap: ${formatNum(result.maxGapPct, 1)}%${pPart} | Out-of-band: ${outCount}`;
  drawKpiBadge(panelGroup, panelRect, badgeText, theme, highContrast);

  return {
    renderMode,
    markCount,
    visibleLabelCount
  };
}
