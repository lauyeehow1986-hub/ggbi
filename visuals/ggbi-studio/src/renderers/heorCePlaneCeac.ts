import {
  computeHeorCeac,
  type HeorCeacInputRow
} from "@ggbi/clinical";
import {
  createLinearScale,
  type GGDataRow,
  type GGPanelRect,
  type HighContrastPalette
} from "@ggbi/core";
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
  buildRowTooltip,
  drawAxesAndGrid,
  drawCustomReferenceLines,
  elSvg,
  extentOf,
  formatNum,
  formatRoleValue,
  safeNum,
  toNumericX,
  truncateLabel
} from "./svgHelpers";
import type { PanelRenderContext, PanelRenderResult } from "./types";

function resolvePlotRect(panelRect: GGPanelRect, isCompact: boolean): GGPanelRect {
  if (panelRect.x >= 28) {
    return panelRect;
  }
  const padL = isCompact ? 46 : 64;
  const padR = isCompact ? 12 : 22;
  const padT = isCompact ? 16 : 24;
  const padB = isCompact ? 34 : 46;
  return {
    x: panelRect.x + padL,
    y: panelRect.y + padT,
    width: Math.max(20, panelRect.width - padL - padR),
    height: Math.max(20, panelRect.height - padT - padB)
  };
}

function formatCurrencyCompact(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(value)) {
    return "—";
  }
  const sign = value < 0 ? "-" : "";
  const abs = Math.abs(value);
  if (abs >= 1e6) {
    return `${sign}$${formatNum(abs / 1e6, 2)}M`;
  }
  if (abs >= 1000) {
    return `${sign}$${formatNum(abs / 1000, abs >= 10000 ? 0 : 1)}k`;
  }
  return `${sign}$${formatNum(abs, 0)}`;
}

function formatCurrencyFull(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(value)) {
    return "—";
  }
  const sign = value < 0 ? "-" : "";
  const abs = Math.abs(value);
  return `${sign}$${abs.toLocaleString("en-US", { maximumFractionDigits: 0 })}`;
}

function renderEmpty(
  ctx: PanelRenderContext<unknown>,
  plotRect: GGPanelRect,
  xTitle: string,
  yTitle: string,
  message: string
): PanelRenderResult {
  const { panelGroup, theme } = ctx;
  const isCompact = plotRect.width < 260 || plotRect.height < 140;
  drawAxesAndGrid(panelGroup, plotRect, theme, { xTitle, yTitle });
  panelGroup.appendChild(
    elSvg(
      "text",
      {
        class: "ggbi-empty-state",
        x: safeNum(plotRect.x + plotRect.width * 0.5),
        y: safeNum(plotRect.y + plotRect.height * 0.5),
        fill: theme.textMuted,
        "font-family": theme.fontFamily,
        "font-size": isCompact ? 9 : theme.fontSizeLabel,
        "text-anchor": "middle"
      },
      truncateLabel(message, Math.max(16, Math.floor(plotRect.width / 7)))
    )
  );
  return { renderMode: "svg", markCount: 0, visibleLabelCount: 0 };
}

function drawSummaryBadge(
  parent: SVGGElement,
  plotRect: GGPanelRect,
  text: string,
  className: string,
  theme: PanelRenderContext["theme"],
  highContrast?: HighContrastPalette
): void {
  const isCompact = plotRect.width < 280 || plotRect.height < 150;
  const fontSize = isCompact ? 8 : Math.min(10.5, theme.fontSizeLabel);
  const maxChars = Math.max(14, Math.floor((plotRect.width - 14) / (fontSize * 0.56)));
  const display = truncateLabel(text, maxChars);
  const badgeW = Math.min(plotRect.width - 8, Math.max(60, display.length * fontSize * 0.56 + 14));
  const badgeH = isCompact ? 16 : 20;
  const bx = plotRect.x + plotRect.width - badgeW - 4;
  const by = plotRect.y + 4;
  const isHC = Boolean(highContrast?.isHighContrast);

  const badge = elSvg("g", { class: className });
  badge.appendChild(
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
  badge.appendChild(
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
  parent.appendChild(badge);
}

function buildEllipsePath(
  centerX: number,
  centerY: number,
  semiMajor: number,
  semiMinor: number,
  angleRad: number,
  xScale: (v: number) => number,
  yScale: (v: number) => number,
  steps = 72
): string {
  const cosA = Math.cos(angleRad);
  const sinA = Math.sin(angleRad);
  const parts: string[] = [];
  for (let i = 0; i <= steps; i++) {
    const theta = (2 * Math.PI * i) / steps;
    const u = semiMajor * Math.cos(theta);
    const v = semiMinor * Math.sin(theta);
    const dx = centerX + u * cosA - v * sinA;
    const dy = centerY + u * sinA + v * cosA;
    const px = safeNum(xScale(dx));
    const py = safeNum(yScale(dy));
    parts.push(`${i === 0 ? "M" : "L"}${px.toFixed(2)},${py.toFixed(2)}`);
  }
  parts.push("Z");
  return parts.join(" ");
}

function clipLineThroughOrigin(
  slope: number,
  xMin: number,
  xMax: number,
  yMin: number,
  yMax: number
): [{ x: number; y: number }, { x: number; y: number }] | null {
  if (!Number.isFinite(slope)) {
    return null;
  }
  const candidates: Array<{ x: number; y: number }> = [];
  const yAtXMin = slope * xMin;
  if (yAtXMin >= yMin - 1e-9 && yAtXMin <= yMax + 1e-9) {
    candidates.push({ x: xMin, y: yAtXMin });
  }
  const yAtXMax = slope * xMax;
  if (yAtXMax >= yMin - 1e-9 && yAtXMax <= yMax + 1e-9) {
    candidates.push({ x: xMax, y: yAtXMax });
  }
  if (Math.abs(slope) > 1e-12) {
    const xAtYMin = yMin / slope;
    if (xAtYMin >= xMin - 1e-9 && xAtYMin <= xMax + 1e-9) {
      candidates.push({ x: xAtYMin, y: yMin });
    }
    const xAtYMax = yMax / slope;
    if (xAtYMax >= xMin - 1e-9 && xAtYMax <= xMax + 1e-9) {
      candidates.push({ x: xAtYMax, y: yMax });
    }
  }
  if (candidates.length < 2) {
    return null;
  }
  // Pick the two most distant points
  let bestA = candidates[0];
  let bestB = candidates[1];
  let bestDist = -1;
  for (let i = 0; i < candidates.length; i++) {
    for (let j = i + 1; j < candidates.length; j++) {
      const dx = candidates[i].x - candidates[j].x;
      const dy = candidates[i].y - candidates[j].y;
      const dist = dx * dx + dy * dy;
      if (dist > bestDist) {
        bestDist = dist;
        bestA = candidates[i];
        bestB = candidates[j];
      }
    }
  }
  return [bestA, bestB];
}

function renderCePlaneMode<TSelectionId>(
  ctx: PanelRenderContext<TSelectionId>,
  plotRect: GGPanelRect,
  parsed: Array<{ row: GGDataRow<TSelectionId>; deltaQaly: number; deltaCost: number; label: string | null; group: string | null }>,
  wtp: number
): PanelRenderResult {
  const { panelGroup, spec, theme, columnLabels, columnFormats, highContrast, callbacks, clipId } = ctx;
  const isCompact = plotRect.width < 280 || plotRect.height < 160;
  const isHC = Boolean(highContrast?.isHighContrast);

  const heorInputs: HeorCeacInputRow[] = parsed.map((p) => ({
    deltaQaly: p.deltaQaly,
    deltaCost: p.deltaCost,
    label: p.label,
    group: p.group
  }));
  const heor = computeHeorCeac(heorInputs, { wtp });

  // Build symmetric/origin-including domains covering scatter points + confidence ellipse bounds
  const xs: number[] = [0, ...parsed.map((p) => p.deltaQaly)];
  const ys: number[] = [0, ...parsed.map((p) => p.deltaCost)];
  if (heor.ellipse) {
    const e = heor.ellipse;
    const cosA = Math.cos(e.angleRad);
    const sinA = Math.sin(e.angleRad);
    const ex = Math.hypot(e.semiMajor * cosA, e.semiMinor * sinA);
    const ey = Math.hypot(e.semiMajor * sinA, e.semiMinor * cosA);
    xs.push(e.centerX - ex, e.centerX + ex);
    ys.push(e.centerY - ey, e.centerY + ey);
  }

  const xDomain = extentOf(xs, 0.12);
  const yDomain = extentOf(ys, 0.12);
  const xScale = createLinearScale(xDomain, [plotRect.x, plotRect.x + plotRect.width]);
  const yScale = createLinearScale(yDomain, [plotRect.y + plotRect.height, plotRect.y]);

  const fmtQaly = (v: number): string =>
    columnFormats?.x ? formatRoleValue("x", v, 3, columnFormats.x) : formatNum(v, 3);
  const fmtCost = (v: number): string =>
    columnFormats?.y ? formatRoleValue("y", v, 0, columnFormats.y) : formatCurrencyFull(v);

  drawAxesAndGrid(panelGroup, plotRect, theme, {
    xTicks: buildNumericTicks(xScale, plotRect.width, 2, columnFormats?.x),
    yTicks: buildNumericTicks(yScale, plotRect.height, 0, columnFormats?.y).map((t) =>
      columnFormats?.y
        ? t
        : {
            pos: t.pos,
            label: formatCurrencyCompact(Number(t.label.replace(/,/g, "")))
          }
    ),
    xTitle: ctx.panelCount === 1 ? (columnLabels.x ?? "ΔQALY (Effectiveness)") : undefined,
    yTitle: ctx.panelCount === 1 ? (columnLabels.y ?? "ΔCost") : undefined
  });

  // 4-quadrant zero crosshairs
  const x0 = safeNum(xScale.scale(0));
  const y0 = safeNum(yScale.scale(0));
  const crossGroup = elSvg("g", { class: "ggbi-heor-quadrants" });
  const axisZeroColor = isHC ? (highContrast?.foreground ?? "#FFFFFF") : theme.textSecondary;
  crossGroup.appendChild(
    elSvg("line", {
      class: "ggbi-heor-axis-zero",
      x1: x0,
      y1: safeNum(plotRect.y),
      x2: x0,
      y2: safeNum(plotRect.y + plotRect.height),
      stroke: axisZeroColor,
      "stroke-width": 1.2,
      opacity: 0.7
    })
  );
  crossGroup.appendChild(
    elSvg("line", {
      class: "ggbi-heor-axis-zero",
      x1: safeNum(plotRect.x),
      y1: y0,
      x2: safeNum(plotRect.x + plotRect.width),
      y2: y0,
      stroke: axisZeroColor,
      "stroke-width": 1.2,
      opacity: 0.7
    })
  );

  // Corner quadrant labels (NE / NW / SE / SW)
  const qFont = isCompact ? 8 : 9.5;
  const qColor = isHC ? (highContrast?.foreground ?? "#FFFFFF") : theme.textMuted;
  const showHints = plotRect.width >= 480 && plotRect.height >= 260;
  const padQ = isCompact ? 6 : 10;
  const qLabels: Array<{ x: number; y: number; anchor: string; text: string }> = [
    { x: plotRect.x + plotRect.width - padQ, y: plotRect.y + qFont + (isCompact ? 20 : 26), anchor: "end", text: showHints ? "NE (More Cost/Eff)" : "NE" },
    { x: plotRect.x + padQ, y: plotRect.y + qFont + (isCompact ? 20 : 26), anchor: "start", text: showHints ? "NW (Dominated)" : "NW" },
    { x: plotRect.x + plotRect.width - padQ, y: plotRect.y + plotRect.height - padQ, anchor: "end", text: showHints ? "SE (Dominant)" : "SE" },
    { x: plotRect.x + padQ, y: plotRect.y + plotRect.height - padQ, anchor: "start", text: showHints ? "SW (Less Cost/Eff)" : "SW" }
  ];
  for (const ql of qLabels) {
    crossGroup.appendChild(
      elSvg(
        "text",
        {
          class: "ggbi-heor-quadrant-label",
          x: safeNum(ql.x),
          y: safeNum(ql.y),
          fill: qColor,
          stroke: isHC ? (highContrast?.background ?? "#000000") : theme.panelBackground,
          "stroke-width": 3,
          "paint-order": "stroke",
          "font-family": theme.fontFamily,
          "font-size": qFont,
          "font-weight": "600",
          "text-anchor": ql.anchor
        },
        ql.text
      )
    );
  }
  panelGroup.appendChild(crossGroup);

  const marksGroup = elSvg("g", {
    class: "ggbi-marks ggbi-heor-marks",
    "clip-path": `url(#${clipId})`
  });
  let markCount = 0;

  // Dashed WTP threshold slope line through origin (y = wtp * x)
  const wtpSeg = clipLineThroughOrigin(wtp, xDomain[0], xDomain[1], yDomain[0], yDomain[1]);
  const wtpColor = isHC ? (highContrast?.hyperlink ?? highContrast?.foreground ?? "#FFFFFF") : "#D97706";
  if (wtpSeg) {
    marksGroup.appendChild(
      elSvg("line", {
        class: "ggbi-heor-wtp-line",
        x1: safeNum(xScale.scale(wtpSeg[0].x)),
        y1: safeNum(yScale.scale(wtpSeg[0].y)),
        x2: safeNum(xScale.scale(wtpSeg[1].x)),
        y2: safeNum(yScale.scale(wtpSeg[1].y)),
        stroke: wtpColor,
        "stroke-width": 1.6,
        "stroke-dasharray": "6,4"
      })
    );
    markCount++;
  }

  // 95% confidence ellipse path
  const ellipseColor = isHC ? (highContrast?.foreground ?? "#FFFFFF") : "#0072B2";
  if (heor.ellipse) {
    const ellipsePath = buildEllipsePath(
      heor.ellipse.centerX,
      heor.ellipse.centerY,
      heor.ellipse.semiMajor,
      heor.ellipse.semiMinor,
      heor.ellipse.angleRad,
      (v) => xScale.scale(v),
      (v) => yScale.scale(v)
    );
    marksGroup.appendChild(
      elSvg("path", {
        class: "ggbi-heor-ellipse",
        d: ellipsePath,
        fill: isHC ? "none" : ellipseColor,
        "fill-opacity": isHC ? 0 : 0.14,
        stroke: ellipseColor,
        "stroke-width": isHC ? 1.8 : 1.5,
        "stroke-dasharray": isHC ? "4,2" : undefined
      })
    );
    markCount++;
  }

  // Scatter points colored by cost-effectiveness at active WTP
  const ceColor = isHC ? (highContrast?.good ?? highContrast?.foreground ?? "#FFFFFF") : "#009E73";
  const nonCeColor = isHC ? (highContrast?.bad ?? highContrast?.foreground ?? "#FFFFFF") : "#D55E00";
  const dotR = isCompact ? 2.6 : 3.4;
  const ceIds: TSelectionId[] = [];
  const nonCeIds: TSelectionId[] = [];
  const labelRequests: RepelTextRequest[] = [];

  const useCanvas = heor.points.length > ctx.canvasThreshold;
  let renderMode: "svg" | "hybrid_canvas" = "svg";
  const canvasItems: CanvasPointItem<TSelectionId>[] = [];
  const ptStroke = isHC ? (highContrast?.background ?? "#000000") : theme.panelBackground;

  for (let i = 0; i < heor.points.length; i++) {
    const pt = heor.points[i];
    const parsedItem = parsed[i];
    const row = parsedItem?.row;
    if (!row) {
      continue;
    }
    const px = safeNum(xScale.scale(pt.deltaQaly));
    const py = safeNum(yScale.scale(pt.deltaCost));
    if (pt.costEffective) {
      ceIds.push(row.selectionId);
    } else {
      nonCeIds.push(row.selectionId);
    }
    const fill = pt.costEffective ? ceColor : nonCeColor;
    const tooltip = buildRowTooltip(row, columnLabels, [
      { displayName: "ΔQALY", value: fmtQaly(pt.deltaQaly) },
      { displayName: "ΔCost", value: fmtCost(pt.deltaCost) },
      { displayName: "Quadrant", value: pt.quadrant },
      { displayName: "NMB", value: formatCurrencyFull(pt.nmb) },
      { displayName: "Cost-Effective", value: pt.costEffective ? "Yes" : "No" }
    ]);

    if (useCanvas) {
      canvasItems.push({
        x: px,
        y: py,
        r: Math.max(1.8, Math.min(4.2, dotR * 0.8)),
        fill,
        stroke: ptStroke,
        opacity: 0.72,
        rowIndex: row.rowIndex,
        selectionId: row.selectionId,
        tooltip
      });
    } else {
      const dot = elSvg("circle", {
        class: "ggbi-heor-point",
        "data-quadrant": pt.quadrant,
        "data-cost-effective": String(pt.costEffective),
        cx: px,
        cy: py,
        r: dotR,
        fill,
        stroke: ptStroke,
        "stroke-width": 0.7
      });
      attachMarkInteractivity(dot, {
        rowIndex: row.rowIndex,
        ariaLabel: `ΔQALY=${fmtQaly(pt.deltaQaly)}, ΔCost=${fmtCost(pt.deltaCost)} (${pt.quadrant})`,
        selectionId: row.selectionId,
        tooltip,
        callbacks,
        theme,
        highContrast,
        baseOpacity: 0.8
      });
      marksGroup.appendChild(dot);
    }
    markCount++;

    if (parsedItem.label) {
      labelRequests.push({
        id: `heor-${row.rowIndex}`,
        text: parsedItem.label,
        anchorX: px,
        anchorY: py,
        pointRadius: dotR + 2,
        priority: pt.costEffective ? 2 : 3,
        color: fill
      });
    }
  }

  // Centroid diamond
  const cx = safeNum(xScale.scale(heor.meanDeltaQaly));
  const cy = safeNum(yScale.scale(heor.meanDeltaCost));
  const dr = isCompact ? 5.5 : 7.5;
  const centroid = elSvg("polygon", {
    class: "ggbi-heor-centroid",
    points: `${cx.toFixed(2)},${(cy - dr).toFixed(2)} ${(cx + dr).toFixed(2)},${cy.toFixed(2)} ${cx.toFixed(2)},${(cy + dr).toFixed(2)} ${(cx - dr).toFixed(2)},${cy.toFixed(2)}`,
    fill: isHC ? (highContrast?.hyperlink ?? highContrast?.foreground ?? "#FFFFFF") : "#1D4ED8",
    stroke: isHC ? (highContrast?.background ?? "#000000") : "#FFFFFF",
    "stroke-width": 1.6
  });
  const firstRow = parsed[0]?.row;
  if (firstRow) {
    attachMarkInteractivity(centroid, {
      rowIndex: firstRow.rowIndex,
      ariaLabel: `Centroid ICER=${formatCurrencyFull(heor.icer)}, NMB=${formatCurrencyFull(heor.nmb)}`,
      selectionId: firstRow.selectionId,
      tooltip: {
        items: [
          { displayName: "Summary", value: `Centroid (n=${heor.n})` },
          { displayName: "Mean ΔQALY", value: fmtQaly(heor.meanDeltaQaly) },
          { displayName: "Mean ΔCost", value: fmtCost(heor.meanDeltaCost) },
          { displayName: "ICER", value: heor.icer === null ? "—" : `${formatCurrencyFull(heor.icer)}/QALY` },
          { displayName: "NMB", value: formatCurrencyFull(heor.nmb) },
          { displayName: "Quadrant", value: heor.quadrant }
        ],
        selectionId: firstRow.selectionId
      },
      callbacks,
      theme,
      highContrast,
      baseOpacity: 1
    });
  }
  marksGroup.appendChild(centroid);
  markCount++;

  panelGroup.appendChild(marksGroup);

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

  let repelLabelCount = 0;
  if (labelRequests.length > 0 && plotRect.width >= 160 && plotRect.height >= 100) {
    repelLabelCount = renderRepelLabels(
      panelGroup,
      labelRequests,
      {
        left: plotRect.x + 4,
        top: plotRect.y + 4,
        right: plotRect.x + plotRect.width - 4,
        bottom: plotRect.y + plotRect.height - 4
      },
      spec,
      theme,
      [],
      { maxLabels: 25 }
    );
  }

  // Clickable CE / Non-CE legend chips (top-left) for cross-filtering
  if (!isCompact && plotRect.width >= 240 && (ceIds.length > 0 || nonCeIds.length > 0)) {
    const leg = elSvg("g", { class: "ggbi-heor-legend" });
    const entries: Array<{ label: string; color: string; ids: TSelectionId[] }> = [];
    if (ceIds.length > 0) entries.push({ label: `CE (${ceIds.length})`, color: ceColor, ids: ceIds });
    if (nonCeIds.length > 0) entries.push({ label: `Non-CE (${nonCeIds.length})`, color: nonCeColor, ids: nonCeIds });
    let lx = plotRect.x + 8;
    const ly = plotRect.y + 12;
    entries.forEach((entry) => {
      const itemG = elSvg("g", { class: "ggbi-heor-legend-item" });
      itemG.appendChild(elSvg("circle", { cx: safeNum(lx + 4), cy: safeNum(ly - 2.5), r: 3.2, fill: entry.color }));
      itemG.appendChild(
        elSvg(
          "text",
          {
            x: safeNum(lx + 10),
            y: safeNum(ly + 0.5),
            fill: theme.textPrimary,
            "font-family": theme.fontFamily,
            "font-size": 8.5,
            "font-weight": "600"
          },
          entry.label
        )
      );
      attachLegendSelection(itemG, entry.label, entry.ids, callbacks);
      leg.appendChild(itemG);
      lx += 18 + entry.label.length * 5.2;
    });
    panelGroup.appendChild(leg);
  }

  // ICER / NMB badge
  const icerStr = heor.icer === null ? "—" : formatCurrencyCompact(heor.icer);
  const badgeText = `ICER: ${icerStr} | NMB: ${formatCurrencyCompact(heor.nmb)} | WTP: ${formatCurrencyCompact(wtp)}`;
  drawSummaryBadge(panelGroup, plotRect, badgeText, "ggbi-heor-summary-badge", theme, highContrast);

  drawCustomReferenceLines(
    panelGroup,
    plotRect,
    theme,
    spec.styling,
    { xScale: (v) => xScale.scale(v), yScale: (v) => yScale.scale(v) },
    highContrast
  );

  return { renderMode, markCount, visibleLabelCount: 4 + repelLabelCount };
}

function renderCeacMode<TSelectionId>(
  ctx: PanelRenderContext<TSelectionId>,
  plotRect: GGPanelRect,
  parsed: Array<{ row: GGDataRow<TSelectionId>; deltaQaly: number; deltaCost: number; label: string | null; group: string | null }>,
  wtp: number
): PanelRenderResult {
  const { panelGroup, spec, theme, highContrast, callbacks, clipId } = ctx;
  const isCompact = plotRect.width < 280 || plotRect.height < 160;
  const isHC = Boolean(highContrast?.isHighContrast);

  const heorInputs: HeorCeacInputRow[] = parsed.map((p) => ({
    deltaQaly: p.deltaQaly,
    deltaCost: p.deltaCost,
    label: p.label,
    group: p.group
  }));
  const heor = computeHeorCeac(heorInputs, { wtp });
  const ceac = heor.ceac;
  const maxWtp = ceac.length > 0 ? Math.max(1, ceac[ceac.length - 1].wtp) : Math.max(1, wtp * 2);

  const xScale = createLinearScale([0, maxWtp], [plotRect.x, plotRect.x + plotRect.width]);
  const yScale = createLinearScale([0, 100], [plotRect.y + plotRect.height, plotRect.y]);

  drawAxesAndGrid(panelGroup, plotRect, theme, {
    xTicks: buildNumericTicks(xScale, plotRect.width, 0).map((t) => ({
      pos: t.pos,
      label: formatCurrencyCompact(Number(t.label.replace(/,/g, "")))
    })),
    yTicks: [0, 25, 50, 75, 100].map((v) => ({
      pos: yScale.scale(v),
      label: `${v}%`
    })),
    xTitle: ctx.panelCount === 1 ? "Willingness-to-Pay (WTP)" : undefined,
    yTitle: ctx.panelCount === 1 ? "Prob. Cost-Effective (%)" : undefined
  });

  const marksGroup = elSvg("g", {
    class: "ggbi-marks ggbi-ceac-marks",
    "clip-path": `url(#${clipId})`
  });
  let markCount = 0;

  // 50% horizontal guide line
  const y50 = safeNum(yScale.scale(50));
  const guideColor = isHC ? (highContrast?.foreground ?? "#FFFFFF") : theme.textMuted;
  marksGroup.appendChild(
    elSvg("line", {
      class: "ggbi-ceac-guide-50",
      x1: safeNum(plotRect.x),
      y1: y50,
      x2: safeNum(plotRect.x + plotRect.width),
      y2: y50,
      stroke: guideColor,
      "stroke-width": 1.1,
      "stroke-dasharray": "4,4",
      opacity: 0.75
    })
  );
  panelGroup.appendChild(
    elSvg(
      "text",
      {
        class: "ggbi-ceac-guide-label",
        x: safeNum(plotRect.x + 6),
        y: safeNum(y50 - 4),
        fill: guideColor,
        "font-family": theme.fontFamily,
        "font-size": isCompact ? 7.5 : 9
      },
      "50%"
    )
  );

  // Shaded area and main curve
  const lineColor = isHC ? (highContrast?.foreground ?? "#FFFFFF") : "#0072B2";
  const curvePts = ceac.map((pt) => ({
    x: xScale.scale(pt.wtp),
    y: yScale.scale(pt.probCostEffective * 100)
  }));
  const basePts = ceac.map((pt) => ({
    x: xScale.scale(pt.wtp),
    y: yScale.scale(0)
  }));

  if (curvePts.length >= 2) {
    marksGroup.appendChild(
      elSvg("path", {
        class: "ggbi-ceac-area",
        d: buildAreaPath(curvePts, basePts),
        fill: isHC ? "none" : lineColor,
        "fill-opacity": isHC ? 0 : 0.14
      })
    );
    marksGroup.appendChild(
      elSvg("path", {
        class: "ggbi-ceac-curve",
        d: buildLinePath(curvePts),
        fill: "none",
        stroke: lineColor,
        "stroke-width": 2.4
      })
    );
    markCount++;
  }

  // Active WTP vertical dashed marker
  const wtpMarkerColor = isHC ? (highContrast?.hyperlink ?? highContrast?.foreground ?? "#FFFFFF") : "#D97706";
  const xWtp = safeNum(xScale.scale(wtp));
  marksGroup.appendChild(
    elSvg("line", {
      class: "ggbi-ceac-wtp-marker",
      x1: xWtp,
      y1: safeNum(plotRect.y),
      x2: xWtp,
      y2: safeNum(plotRect.y + plotRect.height),
      stroke: wtpMarkerColor,
      "stroke-width": 1.6,
      "stroke-dasharray": "6,4"
    })
  );

  // Compute P(CE) at active WTP
  const ceAtWtpCount = heor.points.filter((pt) => pt.costEffective).length;
  const probAtWtpPct = heor.n > 0 ? (ceAtWtpCount / heor.n) * 100 : 0;

  // Interactive marker points sampled along curve
  const firstRow = parsed[0]?.row;
  if (firstRow) {
    const stride = Math.max(1, Math.floor(ceac.length / 15));
    for (let i = 0; i < ceac.length; i += stride) {
      const pt = ceac[i];
      const dot = elSvg("circle", {
        class: "ggbi-ceac-sample-dot",
        cx: safeNum(xScale.scale(pt.wtp)),
        cy: safeNum(yScale.scale(pt.probCostEffective * 100)),
        r: isCompact ? 2.2 : 2.8,
        fill: lineColor,
        stroke: isHC ? (highContrast?.background ?? "#000000") : theme.panelBackground,
        "stroke-width": 0.7
      });
      attachMarkInteractivity(dot, {
        rowIndex: firstRow.rowIndex,
        ariaLabel: `WTP ${formatCurrencyFull(pt.wtp)}: ${formatNum(pt.probCostEffective * 100, 1)}% cost-effective`,
        selectionId: firstRow.selectionId,
        tooltip: {
          items: [
            { displayName: "WTP Threshold", value: formatCurrencyFull(pt.wtp) },
            { displayName: "P(Cost-Effective)", value: `${formatNum(pt.probCostEffective * 100, 1)}%` },
            { displayName: "Sample Size", value: String(heor.n) }
          ],
          selectionId: firstRow.selectionId
        },
        callbacks,
        theme,
        highContrast,
        baseOpacity: 0.75
      });
      marksGroup.appendChild(dot);
      markCount++;
    }

    // Active WTP highlighted dot
    const activeDot = elSvg("circle", {
      class: "ggbi-ceac-active-point",
      cx: xWtp,
      cy: safeNum(yScale.scale(probAtWtpPct)),
      r: isCompact ? 4 : 5,
      fill: wtpMarkerColor,
      stroke: isHC ? (highContrast?.background ?? "#000000") : "#FFFFFF",
      "stroke-width": 1.4
    });
    attachMarkInteractivity(activeDot, {
      rowIndex: firstRow.rowIndex,
      ariaLabel: `Active WTP ${formatCurrencyFull(wtp)}: ${formatNum(probAtWtpPct, 1)}% cost-effective`,
      selectionId: firstRow.selectionId,
      tooltip: {
        items: [
          { displayName: "Active WTP", value: formatCurrencyFull(wtp) },
          { displayName: "P(Cost-Effective)", value: `${formatNum(probAtWtpPct, 1)}%` },
          { displayName: "NMB", value: formatCurrencyFull(heor.nmb) }
        ],
        selectionId: firstRow.selectionId
      },
      callbacks,
      theme,
      highContrast,
      baseOpacity: 1
    });
    marksGroup.appendChild(activeDot);
    markCount++;
  }

  panelGroup.appendChild(marksGroup);

  const badgeText = `WTP: ${formatCurrencyCompact(wtp)} | P(CE): ${formatNum(probAtWtpPct, 1)}% | n=${heor.n}`;
  drawSummaryBadge(panelGroup, plotRect, badgeText, "ggbi-ceac-summary-badge", theme, highContrast);

  drawCustomReferenceLines(
    panelGroup,
    plotRect,
    theme,
    spec.styling,
    { xScale: (v) => xScale.scale(v), yScale: (v) => yScale.scale(v) },
    highContrast
  );

  return { renderMode: "svg", markCount, visibleLabelCount: 2 };
}

export function renderHeorCePlaneCeac<TSelectionId>(
  ctx: PanelRenderContext<TSelectionId>
): PanelRenderResult {
  const isCompact = ctx.panelRect.width < 320 || ctx.panelRect.height < 210;
  const plotRect = resolvePlotRect(ctx.panelRect, isCompact);
  const mode = ctx.spec.clinicalV4?.heorMode ?? "ce_plane";
  const wtp =
    typeof ctx.spec.clinicalV4?.heorWtp === "number" && Number.isFinite(ctx.spec.clinicalV4.heorWtp)
      ? ctx.spec.clinicalV4.heorWtp
      : 50000;

  const parsed: Array<{
    row: GGDataRow<TSelectionId>;
    deltaQaly: number;
    deltaCost: number;
    label: string | null;
    group: string | null;
  }> = [];

  for (const row of ctx.rows) {
    const deltaQaly = toNumericX(row.x);
    if (deltaQaly === null || typeof row.y !== "number" || !Number.isFinite(row.y)) {
      continue;
    }
    const label =
      row.label !== null && row.label !== undefined && String(row.label).trim() !== ""
        ? String(row.label).trim()
        : null;
    const group =
      row.color !== null && row.color !== undefined && String(row.color).trim() !== ""
        ? String(row.color).trim()
        : null;
    parsed.push({ row, deltaQaly, deltaCost: row.y, label, group });
  }

  if (parsed.length === 0) {
    return renderEmpty(
      ctx as PanelRenderContext<unknown>,
      plotRect,
      mode === "ceac" ? "Willingness-to-Pay (WTP)" : (ctx.columnLabels.x ?? "ΔQALY"),
      mode === "ceac" ? "Prob. Cost-Effective (%)" : (ctx.columnLabels.y ?? "ΔCost"),
      "Bind ΔQALY (X) and ΔCost (Y) for HEOR analysis"
    );
  }

  if (mode === "ceac") {
    return renderCeacMode(ctx, plotRect, parsed, wtp);
  }
  return renderCePlaneMode(ctx, plotRect, parsed, wtp);
}
