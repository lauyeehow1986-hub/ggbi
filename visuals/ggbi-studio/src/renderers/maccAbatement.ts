import { computeMaccAbatement, type MaccInputRow } from "@ggbi/esg-ops";
import {
  createLinearScale,
  type GGDataRow,
  type GGPanelRect,
  type GGThemeTokens,
  type HighContrastPalette
} from "@ggbi/core";
import type { RepelObstacle } from "@ggbi/repel";
import { renderRepelLabels, type RepelTextRequest } from "./repelOverlay";
import {
  attachMarkInteractivity,
  buildNumericTicks,
  createStyledYScale,
  drawAxesAndGrid,
  drawCustomReferenceLines,
  drawValueDataLabels,
  elSvg,
  formatNum,
  formatPbiValue,
  getHighContrastSeriesColor,
  safeNum,
  truncateLabel
} from "./svgHelpers";
import type { PanelRenderContext, PanelRenderResult } from "./types";

function formatVolumeKt(value: number, scaleToKt: boolean): string {
  const scaled = scaleToKt ? value / 1000 : value;
  return `${formatNum(scaled, Math.abs(scaled) >= 100 ? 0 : 1)} kt`;
}

function drawKpiPill(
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
  const pillW = Math.min(rect.width - 8, Math.max(76, display.length * fontSize * 0.56 + 16));
  const pillH = isCompact ? 17 : 21;
  const px = rect.x + rect.width - pillW - 4;
  const py = rect.y + 4;
  const isHC = Boolean(highContrast?.isHighContrast);

  const g = elSvg("g", { class: "ggbi-macc-kpi", "pointer-events": "none" });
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

export function renderMaccAbatement<TSelectionId>(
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
  const xTitle = columnLabels.y ? `Cumulative ${columnLabels.y}` : "Cumulative Abatement (tCO₂e/yr)";
  const yTitle = columnLabels.y2 ?? "Marginal Cost ($/tCO₂e)";

  const inputs: MaccInputRow[] = [];
  const rowByIndex = new Map<number, GGDataRow<TSelectionId>>();

  for (const row of rows) {
    const vol = typeof row.y === "number" && Number.isFinite(row.y) ? row.y : null;
    const cost = typeof row.y2 === "number" && Number.isFinite(row.y2) ? row.y2 : null;
    const rawMeasure =
      row.x !== null && row.x !== undefined && String(row.x).trim() !== ""
        ? String(row.x).trim()
        : row.label !== null && row.label !== undefined && String(row.label).trim() !== ""
          ? String(row.label).trim()
          : "";
    if (vol === null || vol <= 0 || cost === null || !rawMeasure) {
      continue;
    }
    const category =
      row.color !== null && row.color !== undefined && String(row.color).trim() !== ""
        ? String(row.color).trim()
        : "General";
    inputs.push({
      measure: rawMeasure,
      abatementVolume: vol,
      marginalCost: cost,
      category,
      rowIndex: row.rowIndex
    });
    rowByIndex.set(row.rowIndex, row);
  }

  const carbonPrice = spec.esgOpsV8?.carbonPrice ?? 50;
  const result = computeMaccAbatement(inputs, carbonPrice);
  if (!result || result.bars.length === 0) {
    return renderEmptyState(
      ctx,
      xTitle,
      yTitle,
      "Bind X (Measure), Y (Abatement > 0), and Y2 (Marginal Cost)"
    );
  }

  const rawYMin = Math.min(0, result.minCost, result.carbonPrice);
  const rawYMax = Math.max(0, result.maxCost, result.carbonPrice);
  const rawSpan = Math.max(1e-6, rawYMax - rawYMin);
  const padTop = rawSpan * 0.16;
  const padBottom = rawYMin < 0 ? rawSpan * 0.14 : rawSpan * 0.06;

  const xScale = createLinearScale(
    [0, result.totalAbatement],
    [panelRect.x, panelRect.x + panelRect.width]
  );
  const yScale = createStyledYScale(
    [rawYMin - padBottom, rawYMax + padTop],
    panelRect.y + panelRect.height,
    panelRect.y,
    spec.styling
  );

  const xTicks = buildNumericTicks(xScale, panelRect.width, 1, columnFormats?.y);
  const yTicks = buildNumericTicks(yScale, panelRect.height, 1, columnFormats?.y2);

  drawAxesAndGrid(panelGroup, panelRect, theme, {
    xTicks,
    yTicks,
    xTitle,
    yTitle,
    showXGrid: false,
    showYGrid: true
  });

  const contentG = elSvg("g", {
    class: "ggbi-macc-content",
    "clip-path": `url(#${clipId})`
  });

  // Zero baseline
  const yZeroRaw = yScale.scale(0);
  const yZero = Math.max(panelRect.y, Math.min(panelRect.y + panelRect.height, yZeroRaw));
  contentG.appendChild(
    elSvg("line", {
      class: "ggbi-macc-zero-line",
      x1: safeNum(panelRect.x),
      y1: safeNum(yZero),
      x2: safeNum(panelRect.x + panelRect.width),
      y2: safeNum(yZero),
      stroke: isHC ? (highContrast?.foreground ?? "#FFFFFF") : theme.textPrimary,
      "stroke-width": 1.3
    })
  );

  // Category color map
  const categories = Array.from(new Set(result.bars.map((b) => b.category)));
  const catColorMap = new Map<string, string>();
  categories.forEach((cat, idx) => {
    if (isHC) {
      const hcColors = [
        highContrast?.foreground ?? "#FFFFFF",
        highContrast?.hyperlink ?? highContrast?.foreground ?? "#FFFFFF",
        highContrast?.good ?? highContrast?.foreground ?? "#FFFFFF",
        highContrast?.bad ?? highContrast?.foreground ?? "#FFFFFF"
      ];
      catColorMap.set(cat, hcColors[idx % hcColors.length]);
    } else {
      catColorMap.set(cat, getHighContrastSeriesColor(spec.palette, idx, categories.length, theme.isDark));
    }
  });

  const barsG = elSvg("g", { class: "ggbi-macc-bars" });
  const labelRequests: RepelTextRequest[] = [];
  const obstacles: RepelObstacle[] = [];
  const dataLabelItems: Array<{ x: number; y: number; value: string; offsetY?: number }> = [];
  const hasExplicitColor = categories.length > 1 || (categories.length === 1 && categories[0] !== "General");

  const costFmt = columnFormats?.y2;
  const volFmt = columnFormats?.y;

  let markCount = 0;
  for (let i = 0; i < result.bars.length; i++) {
    const bar = result.bars[i];
    const row = rowByIndex.get(bar.rowIndex);
    const px0 = xScale.scale(bar.x0);
    const px1 = xScale.scale(bar.x1);
    const barW = Math.max(1, px1 - px0);
    const pyVal = yScale.scale(bar.marginalCost);
    const topY = Math.min(yZeroRaw, pyVal);
    const barH = Math.max(1.5, Math.abs(pyVal - yZeroRaw));

    const fill = isHC
      ? bar.isNetSavings
        ? (highContrast?.good ?? highContrast?.foreground ?? "#FFFFFF")
        : bar.profitableAtCarbonPrice
          ? (highContrast?.foreground ?? "#FFFFFF")
          : (highContrast?.background ?? "#000000")
      : hasExplicitColor
        ? (catColorMap.get(bar.category) ?? theme.accent)
        : bar.isNetSavings
          ? "#009E73"
          : bar.profitableAtCarbonPrice
            ? "#0072B2"
            : "#D55E00";

    const stroke = isHC
      ? (highContrast?.foreground ?? "#FFFFFF")
      : theme.panelBackground;

    const rectEl = elSvg("rect", {
      class: "ggbi-macc-bar",
      x: safeNum(px0),
      y: safeNum(topY),
      width: safeNum(barW),
      height: safeNum(barH),
      fill,
      stroke,
      "stroke-width": isHC ? 1.4 : 0.8,
      "stroke-dasharray": isHC && !bar.profitableAtCarbonPrice ? "3,2" : undefined
    });

    const formattedVol = volFmt ? formatPbiValue(bar.abatementVolume, volFmt, 2) : formatNum(bar.abatementVolume, 2);
    const formattedCost = costFmt ? formatPbiValue(bar.marginalCost, costFmt, 2) : `$${formatNum(bar.marginalCost, 2)}`;
    const formattedTotal = `$${formatNum(bar.totalCost, 0)}`;
    const statusText = bar.isNetSavings
      ? "Net Savings"
      : bar.profitableAtCarbonPrice
        ? "≤ Carbon Price"
        : "Above Carbon Price";

    if (row) {
      const items = [
        { displayName: columnLabels.x ?? "Measure", value: bar.measure },
        { displayName: columnLabels.color ?? "Category", value: bar.category },
        { displayName: columnLabels.y ?? "Abatement", value: formattedVol },
        { displayName: columnLabels.y2 ?? "Marginal Cost", value: formattedCost },
        { displayName: "Total Cost", value: formattedTotal },
        { displayName: "Status", value: statusText }
      ];
      for (const extra of row.tooltipExtras) {
        items.push({ displayName: extra.displayName, value: extra.value });
      }
      attachMarkInteractivity(rectEl, {
        rowIndex: row.rowIndex,
        ariaLabel: `${bar.measure}: abatement ${formattedVol}, marginal cost ${formattedCost}, ${statusText}`,
        selectionId: row.selectionId,
        tooltip: { items, selectionId: row.selectionId },
        callbacks,
        theme,
        highContrast,
        baseOpacity: isHC ? 1 : bar.profitableAtCarbonPrice ? 0.9 : 0.62
      });
    }

    barsG.appendChild(rectEl);
    markCount++;

    const anchorX = px0 + barW * 0.5;
    const anchorY = bar.marginalCost < 0 ? topY + barH : topY;
    dataLabelItems.push({
      x: anchorX,
      y: anchorY,
      value: costFmt ? formatPbiValue(bar.marginalCost, costFmt, 0) : `$${formatNum(bar.marginalCost, 0)}`,
      offsetY: bar.marginalCost < 0 ? 11 : -6
    });
    obstacles.push({
      x: anchorX,
      y: topY + barH * 0.5,
      radius: Math.max(4, Math.min(18, Math.min(barW, barH) * 0.35))
    });

    if (panelRect.width >= 300) {
      labelRequests.push({
        id: `macc-${i}`,
        text: bar.measure,
        anchorX,
        anchorY,
        pointRadius: 2,
        priority: bar.abatementVolume,
        color: isHC ? (highContrast?.foreground ?? "#FFFFFF") : theme.textPrimary,
        nudgeY: bar.marginalCost < 0 ? 12 : -12
      });
    }
  }
  contentG.appendChild(barsG);

  // Dashed carbon price breakeven horizontal line
  const pyCp = yScale.scale(result.carbonPrice);
  if (Number.isFinite(pyCp) && pyCp >= panelRect.y - 1 && pyCp <= panelRect.y + panelRect.height + 1) {
    const cpColor = isHC
      ? (highContrast?.hyperlink ?? highContrast?.foreground ?? "#FFFFFF")
      : theme.isDark
        ? "#FBBF24"
        : "#B45309";
    contentG.appendChild(
      elSvg("line", {
        class: "ggbi-macc-cp-line",
        x1: safeNum(panelRect.x),
        y1: safeNum(pyCp),
        x2: safeNum(panelRect.x + panelRect.width),
        y2: safeNum(pyCp),
        stroke: cpColor,
        "stroke-width": 1.6,
        "stroke-dasharray": "6,4"
      })
    );
    const cpLabelStr = costFmt
      ? `Carbon Price: ${formatPbiValue(result.carbonPrice, costFmt, 0)}`
      : `Carbon Price: $${formatNum(result.carbonPrice, 0)}/t`;
    const cpFontSize = panelRect.width < 320 ? 8.5 : Math.min(10, theme.fontSizeLabel);
    const cpLabelY = pyCp - 5 < panelRect.y + cpFontSize + 24 ? pyCp + cpFontSize + 3 : pyCp - 5;
    const cpTxt = elSvg(
      "text",
      {
        class: "ggbi-macc-cp-label",
        x: safeNum(panelRect.x + 6),
        y: safeNum(cpLabelY),
        fill: cpColor,
        stroke: theme.panelBackground,
        "stroke-width": 3,
        "stroke-linejoin": "round",
        "font-family": theme.fontFamily,
        "font-size": cpFontSize,
        "font-weight": "700",
        "text-anchor": "start"
      },
      cpLabelStr
    );
    cpTxt.style.paintOrder = "stroke fill";
    contentG.appendChild(cpTxt);
  }

  panelGroup.appendChild(contentG);

  // Optional numeric value labels above/below bars
  drawValueDataLabels(panelGroup, dataLabelItems, panelRect, theme, spec.styling, highContrast);

  // Custom reference lines & annotations
  drawCustomReferenceLines(
    panelGroup,
    panelRect,
    theme,
    spec.styling,
    { xScale: xScale.scale, yScale: yScale.scale },
    highContrast
  );

  // ggrepel-ts labels only when width >= 300
  let visibleLabelCount = 0;
  if (panelRect.width >= 300 && labelRequests.length > 0) {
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
        maxLabels: 40,
        maxChars: panelRect.width < 480 ? 14 : 22
      }
    );
  }

  // Top-right KPI pill
  const scaleToKt = result.totalAbatement >= 1000;
  const cpLabel = `$${formatNum(result.carbonPrice, 0)}`;
  const kpiText = `Total: ${formatVolumeKt(result.totalAbatement, scaleToKt)} | Savings: ${formatVolumeKt(result.negativeCostAbatement, scaleToKt)} | ≤${cpLabel}: ${formatVolumeKt(result.profitableAbatement, scaleToKt)}`;
  drawKpiPill(panelGroup, panelRect, kpiText, theme, highContrast);

  return {
    renderMode: "svg",
    markCount,
    visibleLabelCount
  };
}
