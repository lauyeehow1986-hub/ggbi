import {
  DEFAULT_GG_MLOPS_V6_CONFIG,
  createLinearScale,
  type GGDataRow
} from "@ggbi/core";
import { computePdpIce, type PdpIceInputRow } from "@ggbi/mlops";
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
  getHighContrastSeriesColor,
  safeNum,
  toNumericX,
  truncateLabel
} from "./svgHelpers";
import type { PanelRenderContext, PanelRenderResult } from "./types";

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

export function renderPdpIcePlot<TSelectionId>(
  ctx: PanelRenderContext<TSelectionId>
): PanelRenderResult {
  const {
    panelGroup,
    panelRect,
    rows,
    spec,
    theme,
    columnLabels,
    highContrast,
    callbacks,
    clipId
  } = ctx;

  const cfg = spec.mlopsV6 ?? DEFAULT_GG_MLOPS_V6_CONFIG;
  const centered = Boolean(cfg.iceCentered);
  const isCompact = panelRect.width < 320 || panelRect.height < 180;
  const hc = Boolean(highContrast?.isHighContrast);
  const safeW = Math.max(10, safeNum(panelRect.width, 100));
  const safeH = Math.max(10, safeNum(panelRect.height, 100));
  const safeRect = { x: safeNum(panelRect.x), y: safeNum(panelRect.y), width: safeW, height: safeH };

  const xTitle = columnLabels.x ?? "Feature Value";
  const yTitle = centered
    ? `Δ ${columnLabels.y ?? "Prediction"} (Centered)`
    : (columnLabels.y ?? "Prediction");

  interface ParsedEntry {
    row: GGDataRow<TSelectionId>;
    input: PdpIceInputRow;
    groupKey: string | null;
  }

  const parsed: ParsedEntry[] = [];
  for (let i = 0; i < rows.length; i++) {
    const row = rows[i];
    const xVal = toNumericX(row.x);
    const yVal = typeof row.y === "number" && Number.isFinite(row.y) ? row.y : null;
    if (xVal === null || yVal === null) {
      continue;
    }
    const rawGroup =
      row.color !== null && row.color !== undefined && String(row.color).trim() !== ""
        ? String(row.color)
        : row.label !== null && row.label !== undefined && String(row.label).trim() !== ""
          ? String(row.label)
          : null;
    parsed.push({
      row,
      groupKey: rawGroup,
      input: {
        x: xVal,
        y: yVal,
        group: rawGroup
      }
    });
  }

  if (parsed.length === 0) {
    return renderEmpty(
      ctx as PanelRenderContext<unknown>,
      xTitle,
      yTitle,
      "Bind numeric Feature (X), Prediction (Y), and optional Instance (Color/Label)"
    );
  }

  const result = computePdpIce(
    parsed.map((p) => p.input),
    { centered }
  );

  if (result.pdp.length === 0 || result.xGrid.length === 0) {
    return renderEmpty(
      ctx as PanelRenderContext<unknown>,
      xTitle,
      yTitle,
      "Insufficient valid points for PDP/ICE plot"
    );
  }

  let xMin = Math.min(...result.xGrid);
  let xMax = Math.max(...result.xGrid);
  if (xMin === xMax) {
    const pad = xMin === 0 ? 1 : Math.abs(xMin) * 0.1;
    xMin -= pad;
    xMax += pad;
  }

  const yVals: number[] = [];
  if (centered) {
    yVals.push(0);
  }
  for (const pt of result.pdp) {
    if (Number.isFinite(pt.lower)) yVals.push(pt.lower);
    if (Number.isFinite(pt.upper)) yVals.push(pt.upper);
    if (Number.isFinite(pt.mean)) yVals.push(pt.mean);
  }
  for (const curve of result.iceCurves) {
    for (const pt of curve.points) {
      if (pt.y !== null && Number.isFinite(pt.y)) {
        yVals.push(pt.y);
      }
    }
  }
  const rawYMin = Math.min(...yVals);
  const rawYMax = Math.max(...yVals);
  const ySpan = rawYMax - rawYMin > 1e-9 ? rawYMax - rawYMin : 1;

  const xScale = createLinearScale([xMin, xMax], [safeRect.x, safeRect.x + safeW]);
  const yScale = createStyledYScale(
    [rawYMin - ySpan * 0.08, rawYMax + ySpan * 0.1],
    safeRect.y + safeH,
    safeRect.y,
    spec.styling
  );

  drawAxesAndGrid(panelGroup, safeRect, theme, {
    xTicks: buildNumericTicks(xScale, safeW, 2),
    yTicks: buildNumericTicks(yScale, safeH, 2, ctx.columnFormats?.y),
    xTitle: ctx.panelCount === 1 && !isCompact ? xTitle : undefined,
    yTitle: ctx.panelCount === 1 && !isCompact ? yTitle : undefined
  });

  const pdpColor = hc
    ? (highContrast?.foreground ?? "#FFFFFF")
    : getHighContrastSeriesColor(spec.palette, 0, 3, theme.isDark);
  const bandColor = hc ? (highContrast?.hyperlink ?? highContrast?.foreground ?? "#FFFF00") : pdpColor;
  const iceColor = hc
    ? (highContrast?.foregroundNeutralSecondary ?? highContrast?.foreground ?? "#CCCCCC")
    : getHighContrastSeriesColor(spec.palette, 1, 3, theme.isDark);

  const groupRowMap = new Map<string, GGDataRow<TSelectionId>>();
  for (let i = 0; i < parsed.length; i++) {
    const g = parsed[i].groupKey;
    if (g !== null && !groupRowMap.has(g)) {
      groupRowMap.set(g, parsed[i].row);
    }
  }
  const fallbackRow = parsed[0].row;

  const findNearestRow = (xTarget: number): GGDataRow<TSelectionId> => {
    let best = fallbackRow;
    let bestDist = Infinity;
    for (let i = 0; i < parsed.length; i++) {
      const dist = Math.abs(parsed[i].input.x - xTarget);
      if (dist < bestDist) {
        bestDist = dist;
        best = parsed[i].row;
      }
    }
    return best;
  };

  const clipped = elSvg("g", { class: "ggbi-marks", "clip-path": `url(#${clipId})` });
  let markCount = 0;

  // Baseline y=0 line in centered ICE mode
  if (centered) {
    const yZero = safeNum(yScale.scale(0));
    if (yZero >= safeRect.y && yZero <= safeRect.y + safeH) {
      clipped.appendChild(
        elSvg("line", {
          class: "ggbi-pdp-zero-line",
          x1: safeRect.x,
          y1: yZero,
          x2: safeRect.x + safeW,
          y2: yZero,
          stroke: theme.textMuted,
          "stroke-width": 1.2,
          "stroke-dasharray": "4,4"
        })
      );
    }
  }

  // ±1 SD shaded ribbon around PDP mean
  const upperBand = result.pdp.map((pt) => ({
    x: safeNum(xScale.scale(pt.x)),
    y: safeNum(yScale.scale(pt.upper))
  }));
  const lowerBand = result.pdp.map((pt) => ({
    x: safeNum(xScale.scale(pt.x)),
    y: safeNum(yScale.scale(pt.lower))
  }));
  const bandD = buildAreaPath(upperBand, lowerBand);
  if (bandD) {
    clipped.appendChild(
      elSvg("path", {
        class: "ggbi-pdp-sd-band",
        d: bandD,
        fill: bandColor,
        "fill-opacity": hc ? 0.14 : 0.18,
        stroke: hc ? bandColor : "none",
        "stroke-width": hc ? 0.8 : 0,
        "stroke-dasharray": hc ? "3,3" : undefined
      })
    );
  }

  // Subtle individual ICE curves (Hybrid Canvas2D when point volume exceeds canvasThreshold)
  const totalIcePoints = result.iceCurves.reduce((acc, c) => acc + c.points.length, 0);
  let renderMode: "svg" | "hybrid_canvas" = "svg";
  const c2d = totalIcePoints > ctx.canvasThreshold ? ctx.ensureCanvas(result.iceCurves.length) : null;

  if (c2d) {
    renderMode = "hybrid_canvas";
    c2d.save();
    c2d.beginPath();
    c2d.rect(safeRect.x, safeRect.y, safeW, safeH);
    c2d.clip();
    c2d.strokeStyle = iceColor;
    c2d.lineWidth = isCompact ? 0.9 : 1.15;
    c2d.globalAlpha = hc ? 0.55 : 0.3;
    if (hc) {
      c2d.setLineDash([4, 3]);
    }
    for (let ci = 0; ci < result.iceCurves.length; ci++) {
      const curve = result.iceCurves[ci];
      c2d.beginPath();
      let started = false;
      for (let pi = 0; pi < curve.points.length; pi++) {
        const pt = curve.points[pi];
        if (pt.y === null || !Number.isFinite(pt.y)) continue;
        const px = safeNum(xScale.scale(pt.x));
        const py = safeNum(yScale.scale(pt.y));
        if (!started) {
          c2d.moveTo(px, py);
          started = true;
        } else {
          c2d.lineTo(px, py);
        }
      }
      if (started) {
        c2d.stroke();
        markCount++;
      }
    }
    c2d.restore();
  } else {
    for (let ci = 0; ci < result.iceCurves.length; ci++) {
      const curve = result.iceCurves[ci];
      const pts = curve.points
        .filter((pt): pt is { x: number; y: number; rawY: number } => pt.y !== null && Number.isFinite(pt.y))
        .map((pt) => ({
          x: safeNum(xScale.scale(pt.x)),
          y: safeNum(yScale.scale(pt.y))
        }));
      const d = buildLinePath(pts);
      if (!d) {
        continue;
      }
      const repRow = groupRowMap.get(curve.group) ?? fallbackRow;
      const icePath = elSvg("path", {
        class: "ggbi-ice-curve",
        d,
        fill: "none",
        stroke: iceColor,
        "stroke-width": isCompact ? 0.9 : 1.15,
        "stroke-dasharray": hc ? "4,3" : undefined,
        opacity: hc ? 0.55 : 0.3
      });
      attachMarkInteractivity(icePath, {
        rowIndex: repRow.rowIndex,
        ariaLabel: `ICE curve ${curve.group}, ${pts.length} points`,
        selectionId: repRow.selectionId,
        tooltip: {
          items: [
            { displayName: "ICE Curve", value: curve.group },
            { displayName: "Mode", value: centered ? "Centered (Δ from baseline)" : "Raw" },
            { displayName: "Baseline Y", value: formatNum(curve.baselineY, 3) },
            { displayName: "Grid Points", value: String(pts.length) }
          ],
          selectionId: repRow.selectionId
        },
        callbacks,
        theme,
        highContrast,
        baseOpacity: hc ? 0.55 : 0.3,
        applyOpacity: false
      });
      clipped.appendChild(icePath);
      markCount++;
    }
  }

  // Bold PDP mean curve
  const pdpPts = result.pdp.map((pt) => ({
    x: safeNum(xScale.scale(pt.x)),
    y: safeNum(yScale.scale(pt.mean))
  }));
  const pdpD = buildLinePath(pdpPts);
  if (pdpD) {
    clipped.appendChild(
      elSvg("path", {
        class: "ggbi-pdp-curve",
        d: pdpD,
        fill: "none",
        stroke: pdpColor,
        "stroke-width": isCompact ? 2.1 : 2.8,
        "stroke-linecap": "round",
        "stroke-linejoin": "round"
      })
    );
  }

  // Interactive point markers along the PDP curve
  const stepSkip = result.pdp.length > 24 ? Math.ceil(result.pdp.length / 24) : 1;
  for (let i = 0; i < result.pdp.length; i++) {
    if (i % stepSkip !== 0 && i !== result.pdp.length - 1) {
      continue;
    }
    const pt = result.pdp[i];
    const repRow = findNearestRow(pt.x);
    const dot = elSvg("circle", {
      class: "ggbi-pdp-point",
      cx: safeNum(xScale.scale(pt.x)),
      cy: safeNum(yScale.scale(pt.mean)),
      r: isCompact ? 2.8 : 3.8,
      fill: pdpColor,
      stroke: theme.panelBackground,
      "stroke-width": 1.2
    });
    const tooltipItems = [
      { displayName: xTitle, value: formatNum(pt.x, 3) },
      { displayName: centered ? "PDP Δ Mean" : "PDP Mean", value: formatNum(pt.mean, 3) },
      { displayName: "±1 SD", value: `${formatNum(pt.lower, 3)} to ${formatNum(pt.upper, 3)}` },
      { displayName: "SD", value: formatNum(pt.sd, 3) },
      { displayName: "Curves", value: String(pt.count) }
    ];
    if (centered) {
      tooltipItems.splice(2, 0, { displayName: "Raw Mean", value: formatNum(pt.rawMean, 3) });
    }
    attachMarkInteractivity(dot, {
      rowIndex: repRow.rowIndex,
      ariaLabel: `PDP at ${formatNum(pt.x, 2)}: mean ${formatNum(pt.mean, 3)}, SD ${formatNum(pt.sd, 3)}`,
      selectionId: repRow.selectionId,
      tooltip: { items: tooltipItems, selectionId: repRow.selectionId },
      callbacks,
      theme,
      highContrast,
      baseOpacity: 0.96
    });
    clipped.appendChild(dot);
    markCount++;
  }

  panelGroup.appendChild(clipped);

  drawCustomReferenceLines(
    panelGroup,
    safeRect,
    theme,
    spec.styling,
    {
      xScale: (v) => xScale.scale(v),
      yScale: (v) => yScale.scale(v)
    },
    highContrast
  );

  // Summary badge
  const badgeFontSize = isCompact ? 8 : 9.5;
  const badgeLines = isCompact
    ? [`${centered ? "c-ICE" : "ICE"} (${result.iceCurves.length}) · PDP ±1 SD`]
    : [
        `${centered ? "Centered ICE (Δ)" : "Raw ICE"} · ${result.iceCurves.length} curves`,
        `PDP ±1 SD · ${result.pdp.length} grid pts (${result.groupingMode})`
      ];
  const maxLen = Math.max(...badgeLines.map((l) => l.length));
  const badgeW = Math.min(safeW - 10, Math.max(isCompact ? 96 : 155, maxLen * badgeFontSize * 0.56 + 14));
  const lineH = badgeFontSize + 4;
  const badgeH = badgeLines.length * lineH + 8;
  const bx = safeNum(safeRect.x + 6);
  const by = safeNum(safeRect.y + 6);

  const badge = elSvg("g", { class: "ggbi-mlops-badge ggbi-pdp-badge" });
  badge.appendChild(
    elSvg("rect", {
      x: bx,
      y: by,
      width: Math.max(0, safeNum(badgeW)),
      height: Math.max(0, safeNum(badgeH)),
      rx: 4,
      fill: hc ? (highContrast?.background ?? "#000000") : theme.panelBackground,
      "fill-opacity": hc ? 1 : 0.92,
      stroke: hc ? (highContrast?.foreground ?? "#FFFFFF") : theme.panelBorder,
      "stroke-width": hc ? 1.4 : 1
    })
  );
  const maxChars = Math.max(8, Math.floor((badgeW - 12) / (badgeFontSize * 0.55)));
  badgeLines.forEach((line, idx) => {
    badge.appendChild(
      elSvg(
        "text",
        {
          x: safeNum(bx + 7),
          y: safeNum(by + 5 + (idx + 1) * lineH - 3),
          fill: idx === 0 ? theme.textPrimary : theme.textSecondary,
          "font-family": theme.fontFamily,
          "font-size": badgeFontSize,
          "font-weight": idx === 0 ? "600" : "400"
        },
        truncateLabel(line, maxChars)
      )
    );
  });
  panelGroup.appendChild(badge);

  // Interactive legend chips for ICE curves when a small number of groups exist
  if (!isCompact && safeW >= 360 && result.iceCurves.length >= 2 && result.iceCurves.length <= 6) {
    const legG = elSvg("g", { class: "ggbi-pdp-legend" });
    let cursorRight = safeRect.x + safeW - 6;
    const ly = safeRect.y + 15;
    for (let i = result.iceCurves.length - 1; i >= 0; i--) {
      const grp = result.iceCurves[i].group;
      const lbl = truncateLabel(grp, 10);
      const chipW = lbl.length * 5.2 + 18;
      if (cursorRight - chipW < bx + badgeW + 8) {
        break;
      }
      const x0 = cursorRight - chipW;
      const itemG = elSvg("g", { class: "ggbi-legend-item" });
      itemG.appendChild(
        elSvg("rect", {
          x: safeNum(x0),
          y: safeNum(safeRect.y + 6),
          width: safeNum(chipW),
          height: 16,
          rx: 3,
          fill: theme.panelBackground,
          "fill-opacity": 0.9,
          stroke: theme.panelBorder,
          "stroke-width": 0.8
        })
      );
      itemG.appendChild(
        elSvg("line", {
          x1: safeNum(x0 + 4),
          y1: safeNum(ly - 1),
          x2: safeNum(x0 + 11),
          y2: safeNum(ly - 1),
          stroke: iceColor,
          "stroke-width": 1.6
        })
      );
      itemG.appendChild(
        elSvg(
          "text",
          {
            x: safeNum(x0 + 14),
            y: safeNum(ly + 2),
            fill: theme.textSecondary,
            "font-family": theme.fontFamily,
            "font-size": 8.5
          },
          lbl
        )
      );
      const matchingIds = parsed
        .filter((p) => p.groupKey === grp)
        .map((p) => p.row.selectionId);
      attachLegendSelection(itemG, grp, matchingIds, callbacks);
      legG.appendChild(itemG);
      cursorRight = x0 - 4;
    }
    panelGroup.appendChild(legG);
  }

  return {
    renderMode,
    markCount,
    visibleLabelCount: badgeLines.length
  };
}
