import { createLog10Scale, type GGDataRow } from "@ggbi/core";
import { computeEdishHysLaw, type EdishInputRow, type EdishQuadrant } from "@ggbi/clinical";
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
  buildNumericTicks,
  drawAxesAndGrid,
  drawCustomReferenceLines,
  elSvg,
  formatNum,
  formatPbiValue,
  formatRoleValue,
  getHighContrastSeriesColor,
  safeNum,
  toNumericX,
  truncateLabel,
  type AxisTick
} from "./svgHelpers";
import type { PanelRenderContext, PanelRenderResult } from "./types";

const LOG_CANDIDATES: readonly number[] = [
  0.05, 0.1, 0.2, 0.5, 1, 2, 3, 5, 10, 20, 50, 100, 200, 500, 1000
];

function quadrantDisplayName(q: EdishQuadrant): string {
  switch (q) {
    case "hys_law":
      return "Hy's Law Range";
    case "temples_corollary":
      return "Temple's Corollary";
    case "cholestasis":
      return "Cholestasis";
    case "normal":
    default:
      return "Normal";
  }
}

function buildCleanLogTicks(
  scale: { scale(v: number): number; ticks(count?: number): number[] },
  minVal: number,
  maxVal: number,
  spanPx: number,
  formatString?: string
): AxisTick[] {
  const chosen = LOG_CANDIDATES.filter((v) => v >= minVal * 0.999 && v <= maxVal * 1.001);
  if (chosen.length >= 2) {
    const minSpacing = 34;
    const kept: AxisTick[] = [];
    for (const v of chosen) {
      const pos = scale.scale(v);
      if (!Number.isFinite(pos)) continue;
      // Always prioritize FDA thresholds 2 and 3 when space is tight
      if (kept.length > 0 && Math.abs(pos - kept[kept.length - 1].pos) < minSpacing) {
        const isCurrentCritical = v === 2 || v === 3;
        const prevVal = Number(kept[kept.length - 1].label);
        const isPrevCritical = prevVal === 2 || prevVal === 3;
        if (isCurrentCritical && !isPrevCritical) {
          kept[kept.length - 1] = {
            pos,
            label: formatString ? formatPbiValue(v, formatString, 1) : formatNum(v, 1)
          };
        }
        continue;
      }
      kept.push({
        pos,
        label: formatString ? formatPbiValue(v, formatString, 1) : formatNum(v, 1)
      });
    }
    if (kept.length >= 2) {
      return kept;
    }
  }
  return buildNumericTicks(scale, spanPx, 1, formatString);
}

function renderEmpty(
  ctx: PanelRenderContext<unknown>,
  xTitle: string,
  yTitle: string,
  message: string
): PanelRenderResult {
  const { panelGroup, panelRect, theme } = ctx;
  const isCompact = panelRect.width < 260 || panelRect.height < 140;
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
      message
    )
  );
  return { renderMode: "svg", markCount: 0, visibleLabelCount: 0 };
}

export function renderEdishHysLaw<TSelectionId>(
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

  const xTitle = columnLabels.x ?? "Peak ALT / ULN (log₁₀)";
  const yTitle = columnLabels.y ?? "Peak TBL / ULN (log₁₀)";

  const inputs: EdishInputRow[] = [];
  const rowByIndex = new Map<number, GGDataRow<TSelectionId>>();
  const idsByArm = new Map<string, TSelectionId[]>();
  let hasLabelBinding = false;

  for (let i = 0; i < rows.length; i++) {
    const row = rows[i];
    const altUln = toNumericX(row.x);
    const tblUln = typeof row.y === "number" ? row.y : Number(row.y);
    if (altUln === null || !Number.isFinite(altUln) || altUln <= 0 || !Number.isFinite(tblUln) || tblUln <= 0) {
      continue;
    }
    const arm =
      row.color !== null && row.color !== undefined && String(row.color).trim() !== ""
        ? String(row.color).trim()
        : undefined;
    const armKey = arm ?? "All";
    const armList = idsByArm.get(armKey);
    if (armList) {
      armList.push(row.selectionId);
    } else {
      idsByArm.set(armKey, [row.selectionId]);
    }
    const rawLbl =
      row.label !== null && row.label !== undefined && String(row.label).trim() !== ""
        ? String(row.label).trim()
        : row.y2Label !== null && row.y2Label !== undefined && String(row.y2Label).trim() !== ""
          ? String(row.y2Label).trim()
          : undefined;
    if (rawLbl) {
      hasLabelBinding = true;
    }
    inputs.push({
      altUln,
      tblUln,
      arm,
      subjectId: rawLbl,
      rowIndex: i
    });
    rowByIndex.set(i, row);
  }

  const result = computeEdishHysLaw(inputs);
  if (!result || result.points.length === 0) {
    return renderEmpty(
      ctx as PanelRenderContext<unknown>,
      xTitle,
      yTitle,
      "Bind X (peak ALT/ULN > 0) and Y (peak TBL/ULN > 0)"
    );
  }

  const hc = Boolean(highContrast?.isHighContrast);
  const isCompact = panelRect.width < 320 || panelRect.height < 200;
  const headerH = isCompact ? 18 : 22;

  const plotRect = {
    x: safeNum(panelRect.x),
    y: safeNum(panelRect.y + headerH),
    width: Math.max(40, safeNum(panelRect.width)),
    height: Math.max(40, safeNum(panelRect.height - headerH))
  };

  // Domains always frame FDA thresholds ALT=3, TBL=2 comfortably
  const xMin = Math.max(0.05, Math.min(0.2, result.minAlt * 0.78));
  const xMax = Math.max(10, result.maxAlt * 1.3);
  const yMin = Math.max(0.05, Math.min(0.2, result.minTbl * 0.78));
  const yMax = Math.max(5, result.maxTbl * 1.3);

  const xScale = createLog10Scale([xMin, xMax], [plotRect.x, plotRect.x + plotRect.width]);
  const yScale = createLog10Scale([yMin, yMax], [plotRect.y + plotRect.height, plotRect.y]);

  const xTicks = buildCleanLogTicks(xScale, xMin, xMax, plotRect.width, columnFormats?.x);
  const yTicks = buildCleanLogTicks(yScale, yMin, yMax, plotRect.height, columnFormats?.y);

  drawAxesAndGrid(panelGroup, plotRect, theme, {
    xTicks,
    yTicks,
    xTitle,
    yTitle
  });

  // Top header strip: inline arm legend (left) + summary pill (right)
  const arms = Object.keys(result.armCounts).sort();
  const armColors = new Map<string, string>();
  const hcColors = [
    highContrast?.foreground ?? theme.textPrimary,
    highContrast?.hyperlink ?? theme.accent,
    highContrast?.good ?? theme.textPrimary,
    highContrast?.bad ?? theme.textPrimary
  ];
  arms.forEach((arm, idx) => {
    armColors.set(
      arm,
      hc
        ? hcColors[idx % hcColors.length]
        : getHighContrastSeriesColor(spec.palette, idx, Math.max(1, arms.length), theme.isDark)
    );
  });

  const pillText = `Hy's Law: ${result.counts.hys_law} (${formatNum(result.hysLawPct, 1)}%)`;
  const pillFont = isCompact ? 8.5 : 10;
  const pillW = Math.min(plotRect.width - 4, Math.max(106, pillText.length * pillFont * 0.58 + 16));
  const pillH = isCompact ? 14 : 18;
  const pillX = plotRect.x + plotRect.width - pillW;
  const pillY = panelRect.y + 1;
  const hasHysAlert = result.counts.hys_law > 0;

  panelGroup.appendChild(
    elSvg("rect", {
      class: "ggbi-edish-pill-bg",
      x: safeNum(pillX),
      y: safeNum(pillY),
      width: safeNum(pillW),
      height: safeNum(pillH),
      rx: 9,
      fill: hc
        ? (highContrast?.background ?? theme.panelBackground)
        : hasHysAlert
          ? (theme.isDark ? "rgba(220, 38, 38, 0.28)" : "#FEE2E2")
          : (theme.isDark ? "#1E293B" : "#F1F5F9"),
      stroke: hc
        ? (highContrast?.foreground ?? theme.axisLine)
        : hasHysAlert
          ? "#DC2626"
          : theme.panelBorder,
      "stroke-width": hasHysAlert ? 1.3 : 1
    })
  );
  panelGroup.appendChild(
    elSvg(
      "text",
      {
        class: "ggbi-edish-pill-text",
        x: safeNum(pillX + pillW * 0.5),
        y: safeNum(pillY + pillH * 0.72),
        fill: hc
          ? (highContrast?.foreground ?? theme.textPrimary)
          : hasHysAlert
            ? (theme.isDark ? "#FCA5A5" : "#991B1B")
            : theme.textPrimary,
        "font-family": theme.fontFamily,
        "font-size": pillFont,
        "font-weight": "700",
        "text-anchor": "middle"
      },
      pillText
    )
  );

  // Compact arm legend along top-left when space permits (clickable for cross-filtering)
  if (arms.length > 1 || (arms.length === 1 && arms[0] !== "All")) {
    let lx = plotRect.x;
    const maxLx = pillX - 8;
    const ly = pillY + pillH * 0.5;
    const lgFont = isCompact ? 8 : 9.5;
    for (const arm of arms) {
      const label = truncateLabel(arm, 14);
      const itemW = label.length * lgFont * 0.56 + 18;
      if (lx + itemW > maxLx) break;
      const col = armColors.get(arm) ?? theme.accent;
      const itemG = elSvg("g", { class: "ggbi-legend-item" });
      itemG.appendChild(
        elSvg("circle", {
          cx: safeNum(lx + 4),
          cy: safeNum(ly),
          r: 3.5,
          fill: col
        })
      );
      itemG.appendChild(
        elSvg(
          "text",
          {
            class: "ggbi-legend-text",
            x: safeNum(lx + 11),
            y: safeNum(ly + lgFont * 0.34),
            fill: theme.textSecondary,
            "font-family": theme.fontFamily,
            "font-size": lgFont,
            "font-weight": "500"
          },
          label
        )
      );
      attachLegendSelection(itemG, arm, idsByArm.get(arm) ?? [], callbacks);
      panelGroup.appendChild(itemG);
      lx += itemW;
    }
  }

  // Clipped data layer
  const clipped = elSvg("g", {
    class: "ggbi-edish-plot",
    "clip-path": `url(#${clipId})`
  });

  const altThreshX = xScale.scale(3);
  const tblThreshY = yScale.scale(2);

  // Soft red tint in upper-right Hy's Law Range (ALT >= 3, TBL >= 2)
  if (altThreshX < plotRect.x + plotRect.width && tblThreshY > plotRect.y) {
    const hx = Math.max(plotRect.x, altThreshX);
    const hw = plotRect.x + plotRect.width - hx;
    const hh = Math.min(plotRect.y + plotRect.height, tblThreshY) - plotRect.y;
    if (hw > 0 && hh > 0) {
      clipped.appendChild(
        elSvg("rect", {
          class: "ggbi-edish-hys-zone",
          x: safeNum(hx),
          y: safeNum(plotRect.y),
          width: safeNum(hw),
          height: safeNum(hh),
          fill: hc ? "none" : theme.isDark ? "#DC2626" : "#EF4444",
          opacity: hc ? 1 : theme.isDark ? 0.16 : 0.09,
          stroke: hc ? (highContrast?.bad ?? highContrast?.foreground ?? theme.axisLine) : "none",
          "stroke-width": hc ? 1.5 : 0,
          "stroke-dasharray": hc ? "4,2" : undefined
        })
      );
    }
  }

  const threshColor = hc
    ? (highContrast?.bad ?? highContrast?.foreground ?? theme.axisLine)
    : theme.isDark
      ? "#F87171"
      : "#DC2626";

  // Dashed FDA threshold lines
  clipped.appendChild(
    elSvg("line", {
      class: "ggbi-edish-thresh-alt",
      x1: safeNum(altThreshX),
      y1: safeNum(plotRect.y),
      x2: safeNum(altThreshX),
      y2: safeNum(plotRect.y + plotRect.height),
      stroke: threshColor,
      "stroke-width": 1.4,
      "stroke-dasharray": "6,3"
    })
  );
  clipped.appendChild(
    elSvg("line", {
      class: "ggbi-edish-thresh-tbl",
      x1: safeNum(plotRect.x),
      y1: safeNum(tblThreshY),
      x2: safeNum(plotRect.x + plotRect.width),
      y2: safeNum(tblThreshY),
      stroke: threshColor,
      "stroke-width": 1.4,
      "stroke-dasharray": "6,3"
    })
  );

  // Small threshold annotations near lines
  if (!isCompact) {
    const tLabel = elSvg(
      "text",
      {
        x: safeNum(altThreshX + 6),
        y: safeNum(plotRect.y + plotRect.height - 10),
        fill: threshColor,
        stroke: theme.panelBackground,
        "stroke-width": 2.5,
        "font-family": theme.fontFamily,
        "font-size": 8.5,
        "font-weight": "600"
      },
      "3× ULN"
    );
    tLabel.style.paintOrder = "stroke fill";
    clipped.appendChild(tLabel);

    const yThreshLabel = elSvg(
      "text",
      {
        x: safeNum(plotRect.x + 10),
        y: safeNum(tblThreshY - 6),
        fill: threshColor,
        stroke: theme.panelBackground,
        "stroke-width": 2.5,
        "font-family": theme.fontFamily,
        "font-size": 8.5,
        "font-weight": "600"
      },
      "2× ULN"
    );
    yThreshLabel.style.paintOrder = "stroke fill";
    clipped.appendChild(yThreshLabel);
  }

  // Optional user-configured reference lines
  drawCustomReferenceLines(
    clipped,
    plotRect,
    theme,
    spec.styling,
    { xScale: (v) => xScale.scale(v), yScale: (v) => yScale.scale(v) },
    highContrast
  );

  // Scatter points
  const obstacles: RepelObstacle[] = [];
  const labelRequests: RepelTextRequest[] = [];
  let markCount = 0;
  const baseRadius = result.points.length > 400 ? 2.8 : result.points.length > 150 ? 3.6 : 4.6;

  // Draw normal points first, elevated quadrant points last so Hy's Law points sit on top
  const ordered = result.points.slice().sort((a, b) => {
    const rank = (q: EdishQuadrant): number =>
      q === "hys_law" ? 3 : q === "temples_corollary" ? 2 : q === "cholestasis" ? 1 : 0;
    return rank(a.quadrant) - rank(b.quadrant);
  });

  const fmtAlt = (v: number): string =>
    columnFormats?.x ? formatRoleValue("x", v, 2, columnFormats.x) : `${formatNum(v, 2)}× ULN`;
  const fmtTbl = (v: number): string =>
    columnFormats?.y ? formatRoleValue("y", v, 2, columnFormats.y) : `${formatNum(v, 2)}× ULN`;

  const useCanvas = ordered.length > ctx.canvasThreshold;
  let renderMode: "svg" | "hybrid_canvas" = "svg";
  const canvasItems: CanvasPointItem<TSelectionId>[] = [];

  for (const pt of ordered) {
    const px = xScale.scale(pt.altUln);
    const py = yScale.scale(pt.tblUln);
    if (!Number.isFinite(px) || !Number.isFinite(py)) continue;

    const isHys = pt.quadrant === "hys_law";
    const isTemple = pt.quadrant === "temples_corollary";
    const r = isHys ? baseRadius + 1.4 : isTemple ? baseRadius + 0.5 : baseRadius;
    const fill = armColors.get(pt.arm) ?? theme.accent;
    const stroke = hc
      ? (highContrast?.background ?? theme.panelBackground)
      : isHys
        ? (theme.isDark ? "#FFFFFF" : "#7F1D1D")
        : theme.panelBackground;

    const row = rowByIndex.get(pt.rowIndex);
    const items = row
      ? [
          { displayName: columnLabels.label ?? "Subject", value: pt.subjectId },
          { displayName: columnLabels.color ?? "Treatment Arm", value: pt.arm },
          { displayName: columnLabels.x ?? "Peak ALT/ULN", value: fmtAlt(pt.altUln) },
          { displayName: columnLabels.y ?? "Peak TBL/ULN", value: fmtTbl(pt.tblUln) },
          { displayName: "Quadrant", value: quadrantDisplayName(pt.quadrant) },
          ...row.tooltipExtras.map((e) => ({ displayName: e.displayName, value: e.value }))
        ]
      : [];

    if (useCanvas) {
      if (row) {
        canvasItems.push({
          x: safeNum(px),
          y: safeNum(py),
          r: Math.max(1.8, Math.min(5, r * 0.78)),
          fill,
          stroke,
          opacity: isHys ? 0.96 : 0.74,
          rowIndex: pt.rowIndex,
          selectionId: row.selectionId,
          tooltip: { items, selectionId: row.selectionId }
        });
      }
    } else {
      const circle = elSvg("circle", {
        class: `ggbi-edish-point ggbi-edish-q-${pt.quadrant}`,
        cx: safeNum(px),
        cy: safeNum(py),
        r,
        fill,
        stroke,
        "stroke-width": isHys ? 1.6 : 0.9
      });

      if (row) {
        attachMarkInteractivity(circle, {
          rowIndex: pt.rowIndex,
          ariaLabel: `${pt.subjectId} (${pt.arm}): ALT ${formatNum(pt.altUln, 2)}× ULN, TBL ${formatNum(pt.tblUln, 2)}× ULN — ${quadrantDisplayName(pt.quadrant)}`,
          selectionId: row.selectionId,
          tooltip: { items, selectionId: row.selectionId },
          callbacks,
          theme,
          highContrast,
          baseOpacity: isHys ? 0.98 : 0.8
        });
      }

      clipped.appendChild(circle);
    }
    markCount++;

    if (obstacles.length < 250) {
      obstacles.push({ x: px, y: py, radius: r });
    }

    if (hasLabelBinding && (isHys || isTemple)) {
      labelRequests.push({
        id: `edish-${pt.rowIndex}`,
        text: pt.subjectId,
        anchorX: px,
        anchorY: py,
        pointRadius: r,
        priority: isHys ? 100 + pt.altUln + pt.tblUln : 10 + pt.altUln,
        color: hc ? undefined : isHys ? (theme.isDark ? "#FCA5A5" : "#991B1B") : theme.textPrimary
      });
    }
  }

  panelGroup.appendChild(clipped);

  if (useCanvas) {
    renderMode = "hybrid_canvas";
    const c2d = ctx.ensureCanvas(canvasItems.length);
    if (c2d) {
      c2d.save();
      c2d.beginPath();
      c2d.rect(plotRect.x, plotRect.y, plotRect.width, plotRect.height);
      c2d.clip();
      drawCanvasPoints(c2d, canvasItems);
      c2d.restore();
    }
    attachCanvasPointHitOverlay(panelGroup, plotRect, canvasItems, callbacks);
  }

  // Haloed corner quadrant labels with counts
  const qFont = isCompact ? 8 : 9.5;
  const drawCornerLabel = (
    text: string,
    x: number,
    y: number,
    anchor: "start" | "end",
    color: string
  ): void => {
    const node = elSvg(
      "text",
      {
        class: "ggbi-edish-quadrant-label",
        x: safeNum(x),
        y: safeNum(y),
        fill: color,
        stroke: theme.panelBackground,
        "stroke-width": 3.2,
        "stroke-linejoin": "round",
        "font-family": theme.fontFamily,
        "font-size": qFont,
        "font-weight": "700",
        "text-anchor": anchor,
        "pointer-events": "none"
      },
      text
    );
    node.style.paintOrder = "stroke fill";
    panelGroup.appendChild(node);
  };

  const pad = 6;
  const normalCol = hc ? (highContrast?.foreground ?? theme.textSecondary) : theme.textSecondary;
  const warnCol = hc ? (highContrast?.foreground ?? theme.textPrimary) : theme.isDark ? "#FCD34D" : "#B45309";
  const hysCol = hc ? (highContrast?.bad ?? highContrast?.foreground ?? theme.textPrimary) : theme.isDark ? "#FCA5A5" : "#B91C1C";

  drawCornerLabel(`Cholestasis (${result.counts.cholestasis})`, plotRect.x + pad, plotRect.y + qFont + pad - 2, "start", warnCol);
  drawCornerLabel(`Hy's Law Range (${result.counts.hys_law})`, plotRect.x + plotRect.width - pad, plotRect.y + qFont + pad - 2, "end", hysCol);
  drawCornerLabel(`Normal (${result.counts.normal})`, plotRect.x + pad, plotRect.y + plotRect.height - pad, "start", normalCol);
  drawCornerLabel(`Temple's Corollary (${result.counts.temples_corollary})`, plotRect.x + plotRect.width - pad, plotRect.y + plotRect.height - pad, "end", warnCol);

  // Repelled labels for Hy's Law & Temple's Corollary points (max 25)
  let visibleLabelCount = 0;
  if (hasLabelBinding && labelRequests.length > 0 && plotRect.width >= 160 && plotRect.height >= 120) {
    const labelLayer = elSvg("g", { class: "ggbi-edish-labels", "clip-path": `url(#${clipId})` });
    visibleLabelCount = renderRepelLabels(
      labelLayer,
      labelRequests,
      {
        left: plotRect.x + 4,
        top: plotRect.y + 18,
        right: plotRect.x + plotRect.width - 4,
        bottom: plotRect.y + plotRect.height - 16
      },
      spec,
      theme,
      obstacles,
      { maxLabels: 25, maxChars: 16, fontSize: isCompact ? 8 : 9.5 }
    );
    panelGroup.appendChild(labelLayer);
  }

  return {
    renderMode,
    markCount,
    visibleLabelCount
  };
}
