import { getContinuousColor, type GGDataRow } from "@ggbi/core";
import { computeChainLadder, type LossTriangleCell } from "@ggbi/finance";
import {
  attachMarkInteractivity,
  drawAxesAndGrid,
  elSvg,
  formatNum,
  formatPbiValue,
  safeNum,
  truncateLabel
} from "./svgHelpers";
import type { PanelRenderContext, PanelRenderResult } from "./types";

function hexLuminance(hex: string): number {
  const m = /^#([0-9a-fA-F]{6})$/.exec(hex.trim());
  if (!m) return 0.5;
  const r = parseInt(m[1].slice(0, 2), 16) / 255;
  const g = parseInt(m[1].slice(2, 4), 16) / 255;
  const b = parseInt(m[1].slice(4, 6), 16) / 255;
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function drawEmpty(
  ctx: PanelRenderContext<unknown>,
  message: string
): PanelRenderResult {
  const { panelGroup, panelRect, theme } = ctx;
  const isCompact = panelRect.width < 320 || panelRect.height < 160;
  drawAxesAndGrid(panelGroup, panelRect, theme, {
    xTitle: "Development Lag",
    yTitle: "Origin Year"
  });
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
      message
    )
  );
  return { renderMode: "svg", markCount: 0, visibleLabelCount: 0 };
}

export function renderLossTriangle<TSelectionId>(
  ctx: PanelRenderContext<TSelectionId>
): PanelRenderResult {
  const {
    panelGroup,
    panelRect,
    rows,
    spec,
    theme,
    columnFormats,
    highContrast,
    callbacks
  } = ctx;

  const isCompact = panelRect.width < 320 || panelRect.height < 160;
  const hc = Boolean(highContrast?.isHighContrast);

  const cells: LossTriangleCell[] = [];
  const rowLookup = new Map<string, GGDataRow<TSelectionId>>();
  let fallbackRow: GGDataRow<TSelectionId> | null = null;

  for (const row of rows) {
    if (typeof row.y !== "number" || !Number.isFinite(row.y)) {
      continue;
    }
    const rawOrigin = row.color ?? row.label;
    const rawDev = row.x;
    if (rawOrigin === null || rawOrigin === undefined || rawDev === null || rawDev === undefined) {
      continue;
    }
    const origin = String(rawOrigin).trim();
    const dev = String(rawDev).trim();
    if (origin === "" || dev === "") {
      continue;
    }
    cells.push({ origin, dev, value: row.y });
    rowLookup.set(`${origin}\0${dev}`, row);
    if (!fallbackRow) {
      fallbackRow = row;
    }
  }

  if (cells.length < 3 || !fallbackRow) {
    return drawEmpty(
      ctx as PanelRenderContext<unknown>,
      "Bind Origin (Color/Label), Development Lag (X), and Cumulative Loss (Y)"
    );
  }

  const result = computeChainLadder(cells, { inputType: "cumulative" });
  const nOrig = result.origins.length;
  const nDev = result.developments.length;

  if (nOrig < 2 || nDev < 2) {
    return drawEmpty(
      ctx as PanelRenderContext<unknown>,
      "Need ≥ 2 origin periods and ≥ 2 development lags"
    );
  }

  const hasCustomFmt = Boolean(columnFormats?.y && columnFormats.y.trim() !== "");
  const formatLoss = (v: number): string =>
    hasCustomFmt ? formatPbiValue(v, columnFormats?.y) : formatNum(v, 0);

  // Panel background
  panelGroup.appendChild(
    elSvg("rect", {
      class: "ggbi-panel-bg",
      x: safeNum(panelRect.x),
      y: safeNum(panelRect.y),
      width: Math.max(0, safeNum(panelRect.width)),
      height: Math.max(0, safeNum(panelRect.height)),
      fill: theme.panelBackground,
      stroke: theme.panelBorderWidth > 0 ? theme.panelBorder : "none",
      "stroke-width": theme.panelBorderWidth > 0 ? theme.panelBorderWidth : 0
    })
  );

  // Layout geometry inside panelRect
  const originColW = isCompact ? 34 : Math.min(64, Math.max(40, panelRect.width * 0.1));
  const showSummary = panelRect.width >= 180;
  const summaryColCount = showSummary ? (isCompact ? 2 : 3) : 0; // Ultimate, IBNR, (Mack SE)
  const summaryColW = showSummary
    ? Math.max(36, Math.min(92, (panelRect.width - originColW) * (isCompact ? 0.18 : 0.12)))
    : 0;
  const summaryGap = showSummary ? (isCompact ? 4 : 10) : 0;
  const totalSummaryW = showSummary ? summaryColCount * summaryColW + summaryGap : 0;

  const matrixX = panelRect.x + originColW;
  const matrixW = Math.max(24, panelRect.width - originColW - totalSummaryW);
  const cellW = matrixW / nDev;

  const legendH = isCompact ? 14 : 24;
  const headerH = isCompact ? 15 : 22;
  const showTotalRow = panelRect.height >= 90;
  const showLinkRow = !isCompact && panelRect.height >= 180;
  const footerRows = (showTotalRow ? 1 : 0) + (showLinkRow ? 1 : 0);
  const bodyH = Math.max(20, panelRect.height - legendH - headerH);
  const cellH = bodyH / (nOrig + footerRows);
  const matrixY = panelRect.y + legendH + headerH;

  const fontSize = Math.max(7.5, Math.min(10.5, Math.min(cellH * 0.44, cellW * 0.19)));
  const headerFont = Math.max(7.5, Math.min(10, fontSize));

  // Color normalization across completed matrix
  let minVal = Infinity;
  let maxVal = -Infinity;
  for (let r = 0; r < nOrig; r++) {
    for (let c = 0; c < nDev; c++) {
      const v = result.completedMatrix[r]?.[c];
      if (typeof v === "number" && Number.isFinite(v)) {
        if (v < minVal) minVal = v;
        if (v > maxVal) maxVal = v;
      }
    }
  }
  if (!Number.isFinite(minVal) || !Number.isFinite(maxVal)) {
    minVal = 0;
    maxVal = 1;
  }
  const valSpan = Math.max(1e-9, maxVal - minVal);

  // Legend row (Observed solid vs Projected dashed italic)
  const legY = panelRect.y + legendH * 0.72;
  const legGroup = elSvg("g", { class: "ggbi-lt-legend" });
  legGroup.appendChild(
    elSvg("rect", {
      x: safeNum(matrixX),
      y: safeNum(legY - 7),
      width: 9,
      height: 8,
      fill: hc ? (highContrast?.background ?? theme.panelBackground) : getContinuousColor(spec.palette, 0.45),
      stroke: hc ? (highContrast?.foreground ?? theme.textPrimary) : theme.axisLine,
      "stroke-width": 1
    })
  );
  legGroup.appendChild(
    elSvg(
      "text",
      {
        x: safeNum(matrixX + 12),
        y: safeNum(legY),
        fill: theme.textSecondary,
        "font-family": theme.fontFamily,
        "font-size": isCompact ? 7.5 : 8.5
      },
      "Observed"
    )
  );
  const projLegX = matrixX + (isCompact ? 56 : 72);
  legGroup.appendChild(
    elSvg("rect", {
      x: safeNum(projLegX),
      y: safeNum(legY - 7),
      width: 9,
      height: 8,
      fill: hc ? (highContrast?.background ?? theme.panelBackground) : getContinuousColor(spec.palette, 0.75),
      "fill-opacity": 0.65,
      stroke: hc ? (highContrast?.hyperlink ?? highContrast?.foreground ?? theme.textPrimary) : theme.textPrimary,
      "stroke-width": 1,
      "stroke-dasharray": "2,1.5"
    })
  );
  legGroup.appendChild(
    elSvg(
      "text",
      {
        x: safeNum(projLegX + 12),
        y: safeNum(legY),
        fill: theme.textSecondary,
        "font-family": theme.fontFamily,
        "font-size": isCompact ? 7.5 : 8.5,
        "font-style": "italic"
      },
      "Projected (CL)"
    )
  );
  panelGroup.appendChild(legGroup);

  // Column headers: Origin + Development Lags
  panelGroup.appendChild(
    elSvg(
      "text",
      {
        x: safeNum(panelRect.x + originColW - 4),
        y: safeNum(matrixY - 5),
        fill: theme.textPrimary,
        "font-family": theme.fontFamily,
        "font-size": headerFont,
        "font-weight": "700",
        "text-anchor": "end"
      },
      truncateLabel("Origin", 8)
    )
  );
  for (let c = 0; c < nDev; c++) {
    panelGroup.appendChild(
      elSvg(
        "text",
        {
          x: safeNum(matrixX + c * cellW + cellW * 0.5),
          y: safeNum(matrixY - 5),
          fill: theme.textPrimary,
          "font-family": theme.fontFamily,
          "font-size": headerFont,
          "font-weight": "700",
          "text-anchor": "middle"
        },
        truncateLabel(result.developments[c], Math.max(3, Math.floor(cellW / (headerFont * 0.6))))
      )
    );
  }

  // Summary column headers
  const summaryX = matrixX + matrixW + summaryGap;
  const summaryHeaders = summaryColCount === 3 ? ["Ultimate", "IBNR", "Mack SE"] : ["Ultimate", "IBNR"];
  for (let si = 0; si < summaryHeaders.length; si++) {
    panelGroup.appendChild(
      elSvg(
        "text",
        {
          x: safeNum(summaryX + si * summaryColW + summaryColW - 4),
          y: safeNum(matrixY - 5),
          fill: theme.textPrimary,
          "font-family": theme.fontFamily,
          "font-size": headerFont,
          "font-weight": "700",
          "text-anchor": "end"
        },
        truncateLabel(summaryHeaders[si], Math.max(4, Math.floor(summaryColW / (headerFont * 0.58))))
      )
    );
  }

  let markCount = 0;
  let visibleLabelCount = 0;
  const showCellText = cellW >= 24 && cellH >= 11;

  // Render rows (origins)
  for (let r = 0; r < nOrig; r++) {
    const origin = result.origins[r];
    const ry = matrixY + r * cellH;

    // Origin label
    panelGroup.appendChild(
      elSvg(
        "text",
        {
          x: safeNum(panelRect.x + originColW - 5),
          y: safeNum(ry + cellH * 0.5 + headerFont * 0.34),
          fill: theme.textPrimary,
          "font-family": theme.fontFamily,
          "font-size": headerFont,
          "font-weight": "600",
          "text-anchor": "end"
        },
        truncateLabel(origin, Math.max(4, Math.floor((originColW - 6) / (headerFont * 0.58))))
      )
    );

    for (let c = 0; c < nDev; c++) {
      const val = result.completedMatrix[r]?.[c];
      if (val === null || val === undefined || !Number.isFinite(val)) {
        continue;
      }
      const isProj = Boolean(result.isProjected[r]?.[c]);
      const t = Math.max(0, Math.min(1, (val - minVal) / valSpan));
      const fill = hc
        ? (highContrast?.background ?? theme.panelBackground)
        : getContinuousColor(spec.palette, t);
      const textFill = hc
        ? (isProj ? (highContrast?.hyperlink ?? highContrast?.foreground ?? theme.textPrimary) : (highContrast?.foreground ?? theme.textPrimary))
        : hexLuminance(fill) > 0.52
          ? "#111827"
          : "#F9FAFB";

      const rx = matrixX + c * cellW;
      const cellRect = elSvg("rect", {
        class: isProj ? "ggbi-lt-cell ggbi-lt-projected" : "ggbi-lt-cell ggbi-lt-observed",
        x: safeNum(rx + 0.5),
        y: safeNum(ry + 0.5),
        width: Math.max(1, safeNum(cellW - 1)),
        height: Math.max(1, safeNum(cellH - 1)),
        fill,
        stroke: isProj
          ? (hc ? (highContrast?.hyperlink ?? highContrast?.foreground ?? theme.textPrimary) : theme.textPrimary)
          : theme.panelBackground,
        "stroke-width": isProj ? 1.1 : 0.7,
        "stroke-dasharray": isProj ? "3,2" : undefined
      });

      const dev = result.developments[c];
      const matchedRow = rowLookup.get(`${origin}\0${dev}`) ?? fallbackRow;
      attachMarkInteractivity(cellRect, {
        rowIndex: matchedRow.rowIndex,
        ariaLabel: `Origin ${origin}, Lag ${dev}: ${formatLoss(val)} (${isProj ? "Projected" : "Observed"})`,
        selectionId: matchedRow.selectionId,
        tooltip: {
          items: [
            { displayName: "Origin", value: origin },
            { displayName: "Development Lag", value: dev },
            { displayName: "Cumulative Loss", value: formatLoss(val) },
            { displayName: "Status", value: isProj ? "Projected (Chain-Ladder)" : "Observed" }
          ],
          selectionId: matchedRow.selectionId
        },
        callbacks,
        theme,
        highContrast,
        baseOpacity: isProj ? 0.68 : 0.94
      });
      panelGroup.appendChild(cellRect);
      markCount++;

      if (showCellText) {
        const display = truncateLabel(formatLoss(val), Math.max(3, Math.floor((cellW - 4) / (fontSize * 0.56))));
        panelGroup.appendChild(
          elSvg(
            "text",
            {
              x: safeNum(rx + cellW * 0.5),
              y: safeNum(ry + cellH * 0.5 + fontSize * 0.34),
              fill: textFill,
              "font-family": theme.fontFamily,
              "font-size": fontSize,
              "font-weight": isProj ? "400" : "600",
              "font-style": isProj ? "italic" : undefined,
              "text-anchor": "middle",
              "pointer-events": "none"
            },
            display
          )
        );
        visibleLabelCount++;
      }
    }

    // Right-side summary columns per origin
    if (showSummary) {
      const sum = result.originSummaries[r];
      const values =
        summaryColCount === 3
          ? [sum.ultimate, sum.ibnr, sum.mackStdError]
          : [sum.ultimate, sum.ibnr];
      for (let si = 0; si < values.length; si++) {
        const sx = summaryX + si * summaryColW;
        panelGroup.appendChild(
          elSvg("rect", {
            class: "ggbi-lt-summary-cell",
            x: safeNum(sx + 0.5),
            y: safeNum(ry + 0.5),
            width: Math.max(1, safeNum(summaryColW - 1)),
            height: Math.max(1, safeNum(cellH - 1)),
            fill: theme.isDark ? "#1F2937" : "#F3F4F6",
            stroke: theme.panelBorder,
            "stroke-width": 0.4
          })
        );
        if (cellH >= 10) {
          panelGroup.appendChild(
            elSvg(
              "text",
              {
                x: safeNum(sx + summaryColW - 4),
                y: safeNum(ry + cellH * 0.5 + fontSize * 0.34),
                fill: si === 1 && sum.ibnr > 0 ? (hc ? (highContrast?.hyperlink ?? theme.textPrimary) : theme.textPrimary) : theme.textPrimary,
                "font-family": theme.fontFamily,
                "font-size": fontSize,
                "font-weight": si === 0 ? "600" : "400",
                "text-anchor": "end"
              },
              truncateLabel(formatLoss(values[si]), Math.max(3, Math.floor((summaryColW - 6) / (fontSize * 0.56))))
            )
          );
        }
      }
    }
  }

  // Footer row: Link ratios f_j
  let nextFooterY = matrixY + nOrig * cellH;
  if (showLinkRow) {
    panelGroup.appendChild(
      elSvg(
        "text",
        {
          x: safeNum(panelRect.x + originColW - 5),
          y: safeNum(nextFooterY + cellH * 0.5 + headerFont * 0.34),
          fill: theme.textSecondary,
          "font-family": theme.fontFamily,
          "font-size": headerFont * 0.92,
          "font-style": "italic",
          "text-anchor": "end"
        },
        "Link f"
      )
    );
    for (let c = 0; c < result.linkRatios.length; c++) {
      const f = result.linkRatios[c];
      if (!Number.isFinite(f)) continue;
      panelGroup.appendChild(
        elSvg(
          "text",
          {
            x: safeNum(matrixX + (c + 0.5) * cellW),
            y: safeNum(nextFooterY + cellH * 0.5 + fontSize * 0.32),
            fill: theme.textSecondary,
            "font-family": theme.fontFamily,
            "font-size": Math.max(7.5, fontSize * 0.92),
            "font-style": "italic",
            "text-anchor": "middle"
          },
          formatNum(f, 2)
        )
      );
    }
    nextFooterY += cellH;
  }

  // Footer row: Totals
  if (showTotalRow) {
    panelGroup.appendChild(
      elSvg("line", {
        x1: safeNum(panelRect.x),
        y1: safeNum(nextFooterY),
        x2: safeNum(panelRect.x + panelRect.width),
        y2: safeNum(nextFooterY),
        stroke: theme.axisLine,
        "stroke-width": 1.2
      })
    );
    panelGroup.appendChild(
      elSvg(
        "text",
        {
          x: safeNum(panelRect.x + originColW - 5),
          y: safeNum(nextFooterY + cellH * 0.5 + headerFont * 0.34),
          fill: theme.textPrimary,
          "font-family": theme.fontFamily,
          "font-size": headerFont,
          "font-weight": "700",
          "text-anchor": "end"
        },
        "Total"
      )
    );
    if (showSummary) {
      const totals =
        summaryColCount === 3
          ? [result.totalUltimate, result.totalIbnr, result.totalMackStdError]
          : [result.totalUltimate, result.totalIbnr];
      for (let si = 0; si < totals.length; si++) {
        const sx = summaryX + si * summaryColW;
        panelGroup.appendChild(
          elSvg(
            "text",
            {
              class: "ggbi-lt-total",
              x: safeNum(sx + summaryColW - 4),
              y: safeNum(nextFooterY + cellH * 0.5 + fontSize * 0.34),
              fill: theme.textPrimary,
              "font-family": theme.fontFamily,
              "font-size": fontSize,
              "font-weight": "700",
              "text-anchor": "end"
            },
            truncateLabel(formatLoss(totals[si]), Math.max(3, Math.floor((summaryColW - 6) / (fontSize * 0.56))))
          )
        );
      }
    }
  }

  return { renderMode: "svg", markCount, visibleLabelCount };
}
