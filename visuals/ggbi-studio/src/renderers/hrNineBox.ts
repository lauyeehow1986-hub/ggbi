import { computeNineBoxGrid, type NineBoxInputRow } from "@ggbi/esg-ops";
import type { GGDataRow, GGPanelRect, GGThemeTokens, HighContrastPalette } from "@ggbi/core";
import type { RepelObstacle } from "@ggbi/repel";
import { renderRepelLabels, type RepelTextRequest } from "./repelOverlay";
import {
  attachMarkInteractivity,
  elSvg,
  formatNum,
  formatPbiValue,
  getHighContrastSeriesColor,
  safeNum,
  toNumericX,
  truncateLabel
} from "./svgHelpers";
import type { PanelRenderContext, PanelRenderResult } from "./types";

const TIER_LEVELS = ["Low", "Moderate", "High"] as const;

function getCellFill(
  perfBin: 0 | 1 | 2,
  potBin: 0 | 1 | 2,
  theme: GGThemeTokens,
  highContrast?: HighContrastPalette
): string {
  if (highContrast?.isHighContrast) {
    return highContrast.background ?? "#000000";
  }
  const dark = theme.isDark;
  const sum = perfBin + potBin;
  // Top Talent (2,2) strongest positive tint
  if (perfBin === 2 && potBin === 2) {
    return dark ? "rgba(0, 158, 115, 0.28)" : "rgba(0, 158, 115, 0.18)";
  }
  // High tier (1,2) / (2,1)
  if (sum === 3) {
    return dark ? "rgba(0, 114, 178, 0.20)" : "rgba(0, 114, 178, 0.11)";
  }
  // Underperformer (0,0) amber/muted tint
  if (perfBin === 0 && potBin === 0) {
    return dark ? "rgba(213, 94, 0, 0.26)" : "rgba(213, 94, 0, 0.15)";
  }
  // Lower tier (0,1) / (1,0)
  if (sum === 1) {
    return dark ? "rgba(230, 159, 0, 0.16)" : "rgba(230, 159, 0, 0.09)";
  }
  // Middle diagonal (0,2), (1,1), (2,0)
  return dark ? "rgba(148, 163, 184, 0.11)" : "rgba(148, 163, 184, 0.08)";
}

function drawBadge(
  parent: SVGGElement,
  rect: GGPanelRect,
  text: string,
  theme: GGThemeTokens,
  highContrast?: HighContrastPalette
): void {
  const isCompact = rect.width < 320 || rect.height < 180;
  const fontSize = isCompact ? 8.5 : Math.min(10.5, theme.fontSizeLabel);
  const display = truncateLabel(text, Math.max(14, Math.floor((rect.width - 14) / (fontSize * 0.56))));
  const badgeW = Math.min(rect.width - 8, Math.max(72, display.length * fontSize * 0.56 + 16));
  const badgeH = isCompact ? 17 : 21;
  const bx = rect.x + rect.width - badgeW - 4;
  const by = rect.y + 4;
  const isHC = Boolean(highContrast?.isHighContrast);

  const g = elSvg("g", { class: "ggbi-ninebox-kpi", "pointer-events": "none" });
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

export function renderHrNineBox<TSelectionId>(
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
    callbacks
  } = ctx;

  const isHC = Boolean(highContrast?.isHighContrast);
  const isCompact = panelRect.width < 320 || panelRect.height < 210;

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

  const inputs: NineBoxInputRow[] = [];
  const rowByIndex = new Map<number, GGDataRow<TSelectionId>>();
  let hasLabelBound = false;

  for (const row of rows) {
    const perf = toNumericX(row.x);
    const pot = typeof row.y === "number" && Number.isFinite(row.y) ? row.y : null;
    if (perf === null || pot === null) {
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
    const groupStr =
      row.color !== null && row.color !== undefined && String(row.color).trim() !== ""
        ? String(row.color).trim()
        : "All";
    inputs.push({
      employee: labelStr || `Emp ${row.rowIndex + 1}`,
      performance: perf,
      potential: pot,
      group: groupStr,
      rowIndex: row.rowIndex
    });
    rowByIndex.set(row.rowIndex, row);
  }

  const seed = spec.repel?.seed ?? 42;
  const result = computeNineBoxGrid(inputs, seed);
  if (!result || result.points.length === 0) {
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
        truncateLabel(
          "Bind X (Performance) and Y (Potential)",
          Math.max(18, Math.floor(panelRect.width / 6.8))
        )
      )
    );
    return { renderMode: "svg", markCount: 0, visibleLabelCount: 0 };
  }

  const topReserve = isCompact ? 24 : 28;
  const leftReserve = panelRect.x >= 44 ? 0 : isCompact ? 34 : 44;
  const bottomReserve = isCompact ? 22 : 28;

  const gridX = panelRect.x + leftReserve;
  const gridY = panelRect.y + topReserve;
  const gridW = Math.max(45, panelRect.width - leftReserve);
  const gridH = Math.max(45, panelRect.height - topReserve - bottomReserve);
  const cellW = gridW / 3;
  const cellH = gridH / 3;

  const gridG = elSvg("g", { class: "ggbi-ninebox-grid" });
  const cellFontSize = isCompact ? 8 : Math.min(10, theme.fontSizeLabel);
  const countFontSize = isCompact ? 7.5 : Math.max(8, cellFontSize - 0.5);

  for (const cell of result.cells) {
    const cx = gridX + cell.perfBin * cellW;
    // potBin=2 (High Potential) at top row, potBin=0 at bottom row
    const cy = gridY + (2 - cell.potBin) * cellH;
    const isTopTalent = cell.perfBin === 2 && cell.potBin === 2;
    const isUnderperf = cell.perfBin === 0 && cell.potBin === 0;

    gridG.appendChild(
      elSvg("rect", {
        class: isTopTalent
          ? "ggbi-ninebox-cell ggbi-ninebox-top"
          : isUnderperf
            ? "ggbi-ninebox-cell ggbi-ninebox-under"
            : "ggbi-ninebox-cell",
        x: safeNum(cx),
        y: safeNum(cy),
        width: safeNum(cellW),
        height: safeNum(cellH),
        fill: getCellFill(cell.perfBin, cell.potBin, theme, highContrast),
        stroke: isHC
          ? (highContrast?.foreground ?? "#FFFFFF")
          : isTopTalent
            ? "#009E73"
            : isUnderperf
              ? "#D55E00"
              : theme.gridMajor,
        "stroke-width": isHC ? (isTopTalent ? 2.4 : 1.3) : isTopTalent ? 1.8 : 1
      })
    );

    if (cellW >= 54 && cellH >= 36) {
      const maxTitleChars = Math.max(6, Math.floor((cellW - 10) / (cellFontSize * 0.56)));
      gridG.appendChild(
        elSvg(
          "text",
          {
            class: "ggbi-ninebox-cell-title",
            x: safeNum(cx + 6),
            y: safeNum(cy + cellFontSize + 4),
            fill: isHC
              ? (highContrast?.foreground ?? "#FFFFFF")
              : isTopTalent
                ? theme.isDark ? "#5EEAD4" : "#065F46"
                : isUnderperf
                  ? theme.isDark ? "#FDBA74" : "#9A3412"
                  : theme.textPrimary,
            "font-family": theme.fontFamily,
            "font-size": cellFontSize,
            "font-weight": "700",
            "text-anchor": "start"
          },
          truncateLabel(cell.label, maxTitleChars)
        )
      );
      gridG.appendChild(
        elSvg(
          "text",
          {
            class: "ggbi-ninebox-cell-count",
            x: safeNum(cx + 6),
            y: safeNum(cy + cellFontSize + countFontSize + 7),
            fill: isHC ? (highContrast?.foreground ?? "#FFFFFF") : theme.textSecondary,
            "font-family": theme.fontFamily,
            "font-size": countFontSize,
            "font-weight": "500",
            "text-anchor": "start"
          },
          `${cell.count} (${formatNum(cell.pct, 0)}%)`
        )
      );
    } else if (cellW >= 24 && cellH >= 20) {
      gridG.appendChild(
        elSvg(
          "text",
          {
            class: "ggbi-ninebox-cell-count",
            x: safeNum(cx + cellW * 0.5),
            y: safeNum(cy + cellH * 0.5 + countFontSize * 0.34),
            fill: isHC ? (highContrast?.foreground ?? "#FFFFFF") : theme.textSecondary,
            "font-family": theme.fontFamily,
            "font-size": countFontSize,
            "font-weight": "600",
            "text-anchor": "middle"
          },
          `${cell.count}`
        )
      );
    }
  }
  panelGroup.appendChild(gridG);

  // Low / Moderate / High axis labels
  const axisFontSize = isCompact ? 8.5 : Math.min(10, theme.fontSizeAxisTick);
  const titleFontSize = isCompact ? 9 : Math.min(11, theme.fontSizeAxisTitle);
  const axisG = elSvg("g", { class: "ggbi-ninebox-axes", "pointer-events": "none" });

  for (let i = 0; i < 3; i++) {
    const label = isCompact && i === 1 ? "Mod" : TIER_LEVELS[i];
    // X-axis Performance
    axisG.appendChild(
      elSvg(
        "text",
        {
          x: safeNum(gridX + (i + 0.5) * cellW),
          y: safeNum(gridY + gridH + axisFontSize + 4),
          fill: isHC ? (highContrast?.foreground ?? "#FFFFFF") : theme.textSecondary,
          "font-family": theme.fontFamily,
          "font-size": axisFontSize,
          "font-weight": "500",
          "text-anchor": "middle"
        },
        label
      )
    );
    // Y-axis Potential (bottom=Low, top=High)
    const yIdx = 2 - i;
    axisG.appendChild(
      elSvg(
        "text",
        {
          x: safeNum(gridX - 6),
          y: safeNum(gridY + (i + 0.5) * cellH + axisFontSize * 0.34),
          fill: isHC ? (highContrast?.foreground ?? "#FFFFFF") : theme.textSecondary,
          "font-family": theme.fontFamily,
          "font-size": axisFontSize,
          "font-weight": "500",
          "text-anchor": "end"
        },
        isCompact && yIdx === 1 ? "Mod" : TIER_LEVELS[yIdx]
      )
    );
  }

  // Axis titles
  axisG.appendChild(
    elSvg(
      "text",
      {
        x: safeNum(gridX + gridW * 0.5),
        y: safeNum(gridY + gridH + axisFontSize + titleFontSize + 8),
        fill: isHC ? (highContrast?.foreground ?? "#FFFFFF") : theme.textPrimary,
        "font-family": theme.fontFamily,
        "font-size": titleFontSize,
        "font-weight": "600",
        "text-anchor": "middle"
      },
      columnLabels.x ?? "Performance"
    )
  );
  if (gridX >= 42) {
    const ty = gridY + gridH * 0.5;
    const tx = Math.max(11, gridX - (isCompact ? 32 : 46));
    axisG.appendChild(
      elSvg(
        "text",
        {
          x: safeNum(tx),
          y: safeNum(ty),
          fill: isHC ? (highContrast?.foreground ?? "#FFFFFF") : theme.textPrimary,
          "font-family": theme.fontFamily,
          "font-size": titleFontSize,
          "font-weight": "600",
          "text-anchor": "middle",
          transform: `rotate(-90 ${tx.toFixed(1)} ${ty.toFixed(1)})`
        },
        columnLabels.y ?? "Potential"
      )
    );
  }
  panelGroup.appendChild(axisG);

  // Employee group color map
  const groups = Array.from(new Set(result.points.map((p) => p.group)));
  const groupColorMap = new Map<string, string>();
  groups.forEach((grp, idx) => {
    if (isHC) {
      const hcColors = [
        highContrast?.foreground ?? "#FFFFFF",
        highContrast?.hyperlink ?? highContrast?.foreground ?? "#FFFFFF",
        highContrast?.good ?? highContrast?.foreground ?? "#FFFFFF",
        highContrast?.bad ?? highContrast?.foreground ?? "#FFFFFF"
      ];
      groupColorMap.set(grp, hcColors[idx % hcColors.length]);
    } else {
      groupColorMap.set(grp, getHighContrastSeriesColor(spec.palette, idx, groups.length, theme.isDark));
    }
  });

  // Jittered employee points
  const ptsG = elSvg("g", { class: "ggbi-ninebox-points" });
  const pointR = isCompact ? 3.5 : result.points.length > 80 ? 3.5 : 4.8;
  const labelRequests: RepelTextRequest[] = [];
  const obstacles: RepelObstacle[] = [];
  const showLabels = hasLabelBound && rows.length <= 40;

  let markCount = 0;
  for (let i = 0; i < result.points.length; i++) {
    const pt = result.points[i];
    const row = rowByIndex.get(pt.rowIndex);
    const cellX = gridX + pt.perfBin * cellW;
    const cellY = gridY + (2 - pt.potBin) * cellH;
    // Leave top room inside cell for header text
    const headerInset = cellH >= 42 ? 22 : 4;
    const px = cellX + pt.jx * cellW;
    const py = cellY + headerInset + (1 - pt.jy) * Math.max(8, cellH - headerInset - 6);
    const fill = groupColorMap.get(pt.group) ?? theme.accent;

    const circle = elSvg("circle", {
      class: "ggbi-ninebox-point",
      cx: safeNum(px),
      cy: safeNum(py),
      r: safeNum(pointR),
      fill,
      stroke: isHC ? (highContrast?.background ?? "#000000") : theme.panelBackground,
      "stroke-width": 1.2
    });

    if (row) {
      const perfStr = columnFormats?.x
        ? formatPbiValue(pt.performanceRaw, columnFormats.x, 2)
        : formatNum(pt.performanceRaw, 2);
      const potStr = columnFormats?.y
        ? formatPbiValue(pt.potentialRaw, columnFormats.y, 2)
        : formatNum(pt.potentialRaw, 2);
      const items = [
        { displayName: columnLabels.label ?? "Employee", value: pt.employee },
        { displayName: "Tier", value: pt.cellLabel },
        { displayName: columnLabels.color ?? "Group", value: pt.group },
        { displayName: columnLabels.x ?? "Performance", value: perfStr },
        { displayName: columnLabels.y ?? "Potential", value: potStr }
      ];
      for (const extra of row.tooltipExtras) {
        items.push({ displayName: extra.displayName, value: extra.value });
      }
      attachMarkInteractivity(circle, {
        rowIndex: row.rowIndex,
        ariaLabel: `${pt.employee} (${pt.cellLabel}): perf ${perfStr}, pot ${potStr}`,
        selectionId: row.selectionId,
        tooltip: { items, selectionId: row.selectionId },
        callbacks,
        theme,
        highContrast,
        baseOpacity: isHC ? 1 : 0.88
      });
    }

    ptsG.appendChild(circle);
    markCount++;

    if (showLabels) {
      obstacles.push({ x: px, y: py, radius: pointR + 1 });
      labelRequests.push({
        id: `nb-${i}`,
        text: pt.employee,
        anchorX: px,
        anchorY: py,
        pointRadius: pointR,
        priority: pt.perfBin + pt.potBin + 1,
        color: isHC ? (highContrast?.foreground ?? "#FFFFFF") : theme.textPrimary
      });
    }
  }
  panelGroup.appendChild(ptsG);

  let visibleLabelCount = 0;
  if (showLabels && labelRequests.length > 0) {
    visibleLabelCount = renderRepelLabels(
      panelGroup,
      labelRequests,
      {
        left: gridX + 2,
        top: gridY + 2,
        right: gridX + gridW - 2,
        bottom: gridY + gridH - 2
      },
      spec,
      theme,
      obstacles,
      {
        direction: "both",
        maxLabels: 40,
        maxChars: isCompact ? 12 : 18
      }
    );
  }

  // Compact top-left group legend when color groups exist (<= 8)
  if (groups.length > 1 && groups.length <= 8 && panelRect.width >= 300) {
    const legG = elSvg("g", { class: "ggbi-ninebox-legend", "pointer-events": "none" });
    const legFont = isCompact ? 8 : Math.min(9.5, theme.fontSizeLabel);
    let lx = gridX + 2;
    const ly = panelRect.y + 15;
    const maxRight = panelRect.x + panelRect.width - 140;
    for (const grp of groups) {
      const label = truncateLabel(grp, 14);
      const itemW = label.length * legFont * 0.56 + 18;
      if (lx + itemW > maxRight && lx > gridX + 2) {
        break;
      }
      legG.appendChild(
        elSvg("circle", {
          cx: safeNum(lx + 4),
          cy: safeNum(ly - 3),
          r: 3.4,
          fill: groupColorMap.get(grp) ?? theme.accent,
          stroke: isHC ? (highContrast?.foreground ?? "#FFFFFF") : "none",
          "stroke-width": isHC ? 0.8 : 0
        })
      );
      legG.appendChild(
        elSvg(
          "text",
          {
            class: "ggbi-legend-text",
            x: safeNum(lx + 11),
            y: safeNum(ly),
            fill: isHC ? (highContrast?.foreground ?? "#FFFFFF") : theme.textSecondary,
            "font-family": theme.fontFamily,
            "font-size": legFont,
            "font-weight": "500"
          },
          label
        )
      );
      lx += itemW;
    }
    panelGroup.appendChild(legG);
  }

  // Top-right KPI badge
  const badgeText = `n=${result.totalEmployees} | Top Talent: ${formatNum(result.topTalentPct, 1)}%`;
  drawBadge(panelGroup, panelRect, badgeText, theme, highContrast);

  return {
    renderMode: "svg",
    markCount,
    visibleLabelCount
  };
}
