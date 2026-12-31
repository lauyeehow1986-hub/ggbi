import {
  DEFAULT_GG_RELIABILITY_V5_CONFIG,
  createLinearScale,
  type GGDataRow
} from "@ggbi/core";
import { computeLorenzGini, computeParetoAnalysis, type ParetoTier } from "@ggbi/reliability";
import {
  attachMarkInteractivity,
  buildAreaPath,
  buildLinePath,
  buildNumericTicks,
  buildRowTooltip,
  drawAxesAndGrid,
  drawCustomReferenceLines,
  drawValueDataLabels,
  elSvg,
  formatNum,
  getHighContrastSeriesColor,
  safeNum,
  sortCategoryEntries,
  toNumericX,
  truncateLabel,
  type AxisTick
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

function giniLabel(gini: number): string {
  if (gini < 0.25) return "Low concentration";
  if (gini < 0.5) return "Moderate concentration";
  return "High concentration";
}

function renderLorenzMode<TSelectionId>(
  ctx: PanelRenderContext<TSelectionId>
): PanelRenderResult {
  const { panelGroup, panelRect, rows, spec, theme, columnLabels, highContrast, callbacks, clipId } = ctx;
  const isCompact = panelRect.width < 320 || panelRect.height < 180;

  interface LorenzEntry {
    row: GGDataRow<TSelectionId>;
    value: number;
  }

  const entries: LorenzEntry[] = [];
  for (let i = 0; i < rows.length; i++) {
    const row = rows[i];
    const yNum = typeof row.y === "number" && Number.isFinite(row.y) && row.y >= 0 ? row.y : null;
    const xNum = toNumericX(row.x);
    const val = yNum !== null ? yNum : xNum !== null && xNum >= 0 ? xNum : null;
    if (val === null || !Number.isFinite(val) || val < 0) {
      continue;
    }
    entries.push({ row, value: val });
  }

  if (entries.length === 0) {
    return renderEmpty(
      ctx as PanelRenderContext<unknown>,
      "Population Share (%)",
      "Value Share (%)",
      "Bind non-negative values (Y) for Lorenz curve"
    );
  }

  entries.sort((a, b) => a.value - b.value);
  const result = computeLorenzGini(entries.map((e) => e.value));

  const safeW = Math.max(10, safeNum(panelRect.width, 100));
  const safeH = Math.max(10, safeNum(panelRect.height, 100));
  const xScale = createLinearScale([0, 100], [panelRect.x, panelRect.x + safeW]);
  const yScale = createLinearScale([0, 100], [panelRect.y + safeH, panelRect.y]);

  const pctSteps = isCompact ? [0, 50, 100] : [0, 20, 40, 60, 80, 100];
  const xTicks: AxisTick[] = pctSteps.map((p) => ({ pos: safeNum(xScale.scale(p)), label: `${p}%` }));
  const yTicks: AxisTick[] = pctSteps.map((p) => ({ pos: safeNum(yScale.scale(p)), label: `${p}%` }));

  drawAxesAndGrid(panelGroup, panelRect, theme, {
    xTicks,
    yTicks,
    xTitle: ctx.panelCount === 1 && !isCompact ? "Cumulative Population Share (%)" : undefined,
    yTitle: ctx.panelCount === 1 && !isCompact ? "Cumulative Value Share (%)" : undefined
  });

  const hc = highContrast?.isHighContrast;
  const curveColor = hc
    ? highContrast.foreground
    : getHighContrastSeriesColor(spec.palette, 0, 2, theme.isDark);
  const eqColor = hc ? (highContrast.hyperlink ?? highContrast.foreground) : theme.textSecondary;

  const clipped = elSvg("g", { class: "ggbi-marks", "clip-path": `url(#${clipId})` });
  let markCount = 0;

  const diagPts = result.points.map((p) => ({
    x: safeNum(xScale.scale(p.populationShare * 100)),
    y: safeNum(yScale.scale(p.populationShare * 100))
  }));
  const lorenzPts = result.points.map((p) => ({
    x: safeNum(xScale.scale(p.populationShare * 100)),
    y: safeNum(yScale.scale(p.valueShare * 100))
  }));

  // Shaded Gini area between equality diagonal and Lorenz curve
  const areaD = buildAreaPath(diagPts, lorenzPts);
  if (areaD) {
    clipped.appendChild(
      elSvg("path", {
        class: "ggbi-lorenz-gini-area",
        d: areaD,
        fill: curveColor,
        "fill-opacity": hc ? 0.16 : 0.2,
        stroke: "none"
      })
    );
  }

  // Equality diagonal
  clipped.appendChild(
    elSvg("line", {
      class: "ggbi-lorenz-equality",
      x1: safeNum(xScale.scale(0)),
      y1: safeNum(yScale.scale(0)),
      x2: safeNum(xScale.scale(100)),
      y2: safeNum(yScale.scale(100)),
      stroke: eqColor,
      "stroke-width": 1.6,
      "stroke-dasharray": "6,4"
    })
  );

  // Lorenz curve path
  const curveD = buildLinePath(lorenzPts);
  if (curveD) {
    const curveEl = elSvg("path", {
      class: "ggbi-lorenz-curve",
      d: curveD,
      fill: "none",
      stroke: curveColor,
      "stroke-width": isCompact ? 2 : 2.5
    });
    attachMarkInteractivity(curveEl, {
      rowIndex: entries[0].row.rowIndex,
      ariaLabel: `Lorenz curve, Gini coefficient ${formatNum(result.gini, 3)}, ${giniLabel(result.gini)}`,
      selectionId: entries[0].row.selectionId,
      tooltip: {
        items: [
          { displayName: "Metric", value: "Lorenz Curve" },
          { displayName: "Gini Coefficient", value: formatNum(result.gini, 4) },
          { displayName: "Area Under Lorenz (B)", value: formatNum(result.areaUnderLorenz, 4) },
          { displayName: "Count (n)", value: String(result.count) },
          { displayName: "Total", value: formatNum(result.total, 2) },
          { displayName: "Mean", value: formatNum(result.mean, 2) },
          { displayName: "Concentration", value: giniLabel(result.gini) }
        ],
        selectionId: entries[0].row.selectionId
      },
      callbacks,
      theme,
      highContrast,
      baseOpacity: 1,
      applyOpacity: false
    });
    clipped.appendChild(curveEl);
    markCount++;
  }

  // Interactive sample dots along the curve (stride-capped)
  const maxDots = isCompact ? 16 : 64;
  const stride = Math.max(1, Math.ceil(entries.length / maxDots));
  for (let i = 0; i < entries.length; i++) {
    if (i % stride !== 0 && i !== entries.length - 1) {
      continue;
    }
    const pt = result.points[i + 1];
    const entry = entries[i];
    if (!pt || !entry) continue;
    const dot = elSvg("circle", {
      class: "ggbi-lorenz-point",
      cx: safeNum(xScale.scale(pt.populationShare * 100)),
      cy: safeNum(yScale.scale(pt.valueShare * 100)),
      r: isCompact ? 2.6 : 3.5,
      fill: curveColor,
      stroke: theme.panelBackground,
      "stroke-width": 1.1
    });
    attachMarkInteractivity(dot, {
      rowIndex: entry.row.rowIndex,
      ariaLabel: `Population ${formatNum(pt.populationShare * 100, 1)}%, cumulative value ${formatNum(pt.valueShare * 100, 1)}%`,
      selectionId: entry.row.selectionId,
      tooltip: buildRowTooltip(entry.row, columnLabels, [
        { displayName: "Population Share", value: `${formatNum(pt.populationShare * 100, 1)}%` },
        { displayName: "Value Share", value: `${formatNum(pt.valueShare * 100, 1)}%` },
        { displayName: "Value", value: formatNum(entry.value, 2) }
      ]),
      callbacks,
      theme,
      highContrast,
      baseOpacity: 0.92
    });
    clipped.appendChild(dot);
    markCount++;
  }

  panelGroup.appendChild(clipped);

  drawCustomReferenceLines(
    panelGroup,
    panelRect,
    theme,
    spec.styling,
    { xScale: (v) => xScale.scale(v), yScale: (v) => yScale.scale(v) },
    highContrast
  );

  // Gini summary badge
  const badgeFontSize = isCompact ? 8.5 : 10;
  const lines = isCompact
    ? [`Gini = ${formatNum(result.gini, 3)} (n=${result.count})`]
    : [
        `Gini = ${formatNum(result.gini, 3)}  ·  ${giniLabel(result.gini)}`,
        `Area B = ${formatNum(result.areaUnderLorenz, 3)}   n = ${result.count}   Total = ${formatNum(result.total, 1)}`
      ];
  const maxLen = Math.max(...lines.map((l) => l.length));
  const bw = Math.min(safeW - 8, Math.max(isCompact ? 110 : 170, maxLen * badgeFontSize * 0.56 + 16));
  const lineH = badgeFontSize + 4;
  const bh = lines.length * lineH + 10;
  const bx = safeNum(panelRect.x + 8);
  const by = safeNum(panelRect.y + 8);

  const badge = elSvg("g", { class: "ggbi-lorenz-gini-badge" });
  badge.appendChild(
    elSvg("rect", {
      x: bx,
      y: by,
      width: Math.max(0, bw),
      height: Math.max(0, bh),
      rx: 4,
      fill: theme.panelBackground,
      "fill-opacity": hc ? 1 : 0.92,
      stroke: hc ? highContrast.foreground : theme.panelBorder,
      "stroke-width": hc ? 1.5 : 1
    })
  );
  lines.forEach((line, idx) => {
    badge.appendChild(
      elSvg(
        "text",
        {
          x: safeNum(bx + 8),
          y: safeNum(by + 6 + (idx + 1) * lineH - 3),
          fill: idx === 0 ? theme.textPrimary : theme.textSecondary,
          "font-family": theme.fontFamily,
          "font-size": badgeFontSize,
          "font-weight": idx === 0 ? "600" : "400"
        },
        line
      )
    );
  });
  panelGroup.appendChild(badge);

  return {
    renderMode: "svg",
    markCount,
    visibleLabelCount: lines.length
  };
}

function renderParetoMode<TSelectionId>(
  ctx: PanelRenderContext<TSelectionId>
): PanelRenderResult {
  const { defs, panelGroup, panelRect, rows, spec, theme, columnLabels, highContrast, callbacks, clipId } = ctx;
  const relCfg = spec.reliabilityV5 ?? DEFAULT_GG_RELIABILITY_V5_CONFIG;
  const thresholdPct = Number.isFinite(relCfg.paretoThresholdPct)
    ? Math.max(0, Math.min(100, relCfg.paretoThresholdPct))
    : 80;
  const isCompact = panelRect.width < 320 || panelRect.height < 180;

  const repRowByLabel = new Map<string, GGDataRow<TSelectionId>>();
  const items: Array<{ label: string; value: number }> = [];

  for (let i = 0; i < rows.length; i++) {
    const row = rows[i];
    const value = typeof row.y === "number" && Number.isFinite(row.y) && row.y >= 0 ? row.y : null;
    if (value === null) continue;
    const label =
      row.x !== null && row.x !== undefined && String(row.x).trim() !== ""
        ? String(row.x).trim()
        : row.label !== null && row.label !== undefined && String(row.label).trim() !== ""
          ? String(row.label).trim()
          : `Item ${i + 1}`;
    items.push({ label, value });
    if (!repRowByLabel.has(label)) {
      repRowByLabel.set(label, row);
    }
  }

  const pareto = computeParetoAnalysis(items, { thresholdPct });
  if (pareto.items.length === 0 || pareto.total <= 0) {
    return renderEmpty(
      ctx as PanelRenderContext<unknown>,
      columnLabels.x ?? "Category",
      columnLabels.y ?? "Value",
      "Bind Category (X) and non-negative Value (Y) for Pareto"
    );
  }

  const orderedItems =
    spec.styling?.categorySort && spec.styling.categorySort !== "data"
      ? sortCategoryEntries(pareto.items, (it) => it.label, (it) => it.value, spec.styling.categorySort)
      : pareto.items;

  // Reserve inner right margin for secondary cumulative % axis so ticks never clip
  const rightAxisInset = isCompact ? 28 : 42;
  const plotW = Math.max(24, safeNum(panelRect.width - rightAxisInset, 60));
  const plotH = Math.max(20, safeNum(panelRect.height, 80));
  const plotRect = {
    x: panelRect.x,
    y: panelRect.y,
    width: plotW,
    height: plotH
  };

  const maxVal = Math.max(1e-6, ...orderedItems.map((it) => it.value));
  const yScaleVal = createLinearScale([0, maxVal * 1.12], [plotRect.y + plotH, plotRect.y]);
  const yScalePct = createLinearScale([0, 100], [plotRect.y + plotH, plotRect.y]);

  const n = orderedItems.length;
  const slotW = plotW / n;
  const barW = Math.max(2, slotW * 0.72);
  const labelStride = Math.max(1, Math.ceil(n / (isCompact ? 5 : Math.max(4, Math.floor(plotW / 54)))));

  const xTicks: AxisTick[] = [];
  for (let i = 0; i < n; i++) {
    if (i % labelStride === 0 || n <= 8) {
      xTicks.push({
        pos: safeNum(plotRect.x + (i + 0.5) * slotW),
        label: orderedItems[i].label
      });
    }
  }

  drawAxesAndGrid(panelGroup, plotRect, theme, {
    xTicks,
    yTicks: buildNumericTicks(yScaleVal, plotH, 1),
    xTitle: ctx.panelCount === 1 && !isCompact ? (columnLabels.x ?? "Category") : undefined,
    yTitle: ctx.panelCount === 1 && !isCompact ? (columnLabels.y ?? "Value") : undefined,
    showXGrid: false,
    rotateXLabels: n > 5
  });

  // Secondary right Y-axis for cumulative %
  const rightAxisX = safeNum(plotRect.x + plotW);
  const pctTicks = isCompact ? [0, 50, 100] : [0, 20, 40, 60, 80, 100];
  panelGroup.appendChild(
    elSvg("line", {
      class: "ggbi-pareto-axis-right",
      x1: rightAxisX,
      y1: safeNum(plotRect.y),
      x2: rightAxisX,
      y2: safeNum(plotRect.y + plotH),
      stroke: theme.axisLine,
      "stroke-width": theme.axisLineWidth > 0 ? theme.axisLineWidth : 1
    })
  );
  for (const pct of pctTicks) {
    const py = safeNum(yScalePct.scale(pct));
    panelGroup.appendChild(
      elSvg("line", {
        x1: rightAxisX,
        y1: py,
        x2: rightAxisX + 4,
        y2: py,
        stroke: theme.axisTick,
        "stroke-width": 1
      })
    );
    panelGroup.appendChild(
      elSvg(
        "text",
        {
          class: "ggbi-tick-label",
          x: rightAxisX + 6,
          y: py + (isCompact ? 2.5 : 3.2),
          fill: theme.textSecondary,
          "font-family": theme.fontFamily,
          "font-size": isCompact ? 8 : Math.max(8, theme.fontSizeAxisTick - 0.5)
        },
        `${pct}%`
      )
    );
  }

  const hc = highContrast?.isHighContrast;
  const colorA = hc ? highContrast.foreground : getHighContrastSeriesColor(spec.palette, 0, 3, theme.isDark);
  const colorB = hc ? (highContrast.hyperlink ?? highContrast.foreground) : getHighContrastSeriesColor(spec.palette, 1, 3, theme.isDark);
  const colorC = hc ? (highContrast.foregroundNeutralSecondary ?? highContrast.foreground) : theme.textMuted;
  const lineColor = hc ? (highContrast.hyperlink ?? highContrast.foreground) : "#D55E00";
  const cutoffColor = hc ? highContrast.foreground : "#9A3412";

  // SVG pattern for Tier B so ABC encoding never relies on color alone
  const patBId = `${clipId}-pareto-b-hatch`;
  const patB = elSvg("pattern", {
    id: patBId,
    width: 6,
    height: 6,
    patternUnits: "userSpaceOnUse",
    patternTransform: "rotate(45)"
  });
  patB.appendChild(elSvg("rect", { width: 6, height: 6, fill: colorB, "fill-opacity": hc ? 0.2 : 0.26 }));
  patB.appendChild(elSvg("line", { x1: 0, y1: 0, x2: 0, y2: 6, stroke: colorB, "stroke-width": 2 }));
  defs.appendChild(patB);

  const tierFill = (tier: ParetoTier): string => {
    if (tier === "A") return colorA;
    if (tier === "B") return `url(#${patBId})`;
    return colorC;
  };
  const tierStroke = (tier: ParetoTier): string => {
    if (tier === "A") return colorA;
    if (tier === "B") return colorB;
    return hc ? highContrast.foreground : theme.textSecondary;
  };
  const tierDash = (tier: ParetoTier): string | undefined => {
    if (tier === "B") return "4,2";
    if (tier === "C") return "2,2";
    return undefined;
  };

  const clipped = elSvg("g", { class: "ggbi-marks", "clip-path": `url(#${clipId})` });
  let markCount = 0;

  // Bars ordered by Pareto descending (or styling.categorySort override)
  const baseY = safeNum(plotRect.y + plotH);
  const cumPoints: Array<{ x: number; y: number }> = [];
  const dataLabelItems: Array<{ x: number; y: number; value: number }> = [];

  for (let i = 0; i < orderedItems.length; i++) {
    const it = orderedItems[i];
    const row = repRowByLabel.get(it.label) ?? rows[0];
    const cx = safeNum(plotRect.x + (i + 0.5) * slotW);
    const x = safeNum(cx - barW * 0.5);
    const topY = safeNum(yScaleVal.scale(it.value));
    const h = Math.max(0, baseY - topY);
    dataLabelItems.push({ x: cx, y: topY, value: it.value });

    const bar = elSvg("rect", {
      class: `ggbi-pareto-bar ggbi-pareto-tier-${it.tier.toLowerCase()}`,
      x,
      y: topY,
      width: Math.max(1, barW),
      height: h,
      fill: tierFill(it.tier),
      "fill-opacity": it.tier === "C" ? 0.45 : 0.9,
      stroke: tierStroke(it.tier),
      "stroke-width": it.tier === "A" ? 1.4 : 1.2,
      "stroke-dasharray": tierDash(it.tier)
    });
    attachMarkInteractivity(bar, {
      rowIndex: row.rowIndex,
      ariaLabel: `${it.label}: ${formatNum(it.value, 2)} (${formatNum(it.sharePct, 1)}%), cumulative ${formatNum(it.cumPct, 1)}%, Tier ${it.tier}`,
      selectionId: row.selectionId,
      tooltip: buildRowTooltip(row, columnLabels, [
        { displayName: "Rank", value: String(it.rank) },
        { displayName: "Category", value: it.label },
        { displayName: "Value", value: formatNum(it.value, 2) },
        { displayName: "Share", value: `${formatNum(it.sharePct, 1)}%` },
        { displayName: "Cumulative", value: `${formatNum(it.cumPct, 1)}%` },
        { displayName: "ABC Tier", value: `Tier ${it.tier}${it.isVitalFew ? " (Vital Few)" : ""}` }
      ]),
      callbacks,
      theme,
      highContrast,
      baseOpacity: it.tier === "C" ? 0.65 : 0.92,
      applyOpacity: false
    });
    clipped.appendChild(bar);
    markCount++;

    // Tier letter tag above/inside bar when room permits
    if (!isCompact && barW >= 18 && h >= 14) {
      clipped.appendChild(
        elSvg(
          "text",
          {
            class: "ggbi-pareto-tier-tag",
            x: cx,
            y: safeNum(Math.min(baseY - 4, topY + 11)),
            fill: it.tier === "A" ? theme.panelBackground : theme.textPrimary,
            "font-family": theme.fontFamily,
            "font-size": 8.5,
            "font-weight": "700",
            "text-anchor": "middle",
            "pointer-events": "none"
          },
          it.tier
        )
      );
    }

    cumPoints.push({
      x: cx,
      y: safeNum(yScalePct.scale(it.cumPct))
    });
  }

  // Dashed cutoff line at paretoThresholdPct (default 80%)
  const cutoffY = safeNum(yScalePct.scale(thresholdPct));
  clipped.appendChild(
    elSvg("line", {
      class: "ggbi-pareto-cutoff",
      x1: safeNum(plotRect.x),
      y1: cutoffY,
      x2: safeNum(plotRect.x + plotW),
      y2: cutoffY,
      stroke: cutoffColor,
      "stroke-width": 1.5,
      "stroke-dasharray": "6,4"
    })
  );

  // Vertical divider after last vital-few bar
  if (pareto.vitalFewCount > 0 && pareto.vitalFewCount < pareto.items.length) {
    const divX = safeNum(plotRect.x + pareto.vitalFewCount * slotW);
    clipped.appendChild(
      elSvg("line", {
        class: "ggbi-pareto-vital-divider",
        x1: divX,
        y1: safeNum(plotRect.y),
        x2: divX,
        y2: baseY,
        stroke: cutoffColor,
        "stroke-width": 1.2,
        "stroke-dasharray": "3,3",
        opacity: 0.75
      })
    );
  }

  // Cumulative % polyline
  const cumD = buildLinePath(cumPoints);
  if (cumD) {
    clipped.appendChild(
      elSvg("path", {
        class: "ggbi-pareto-cum-line",
        d: cumD,
        fill: "none",
        stroke: lineColor,
        "stroke-width": isCompact ? 1.8 : 2.3
      })
    );
  }

  // Cumulative % vertex dots
  for (let i = 0; i < orderedItems.length; i++) {
    const it = orderedItems[i];
    const pt = cumPoints[i];
    const row = repRowByLabel.get(it.label) ?? rows[0];
    const dot = elSvg("circle", {
      class: "ggbi-pareto-cum-point",
      cx: pt.x,
      cy: pt.y,
      r: isCompact ? 2.4 : 3.2,
      fill: theme.panelBackground,
      stroke: lineColor,
      "stroke-width": 1.6
    });
    attachMarkInteractivity(dot, {
      rowIndex: row.rowIndex,
      ariaLabel: `${it.label} cumulative ${formatNum(it.cumPct, 1)}%`,
      selectionId: row.selectionId,
      tooltip: {
        items: [
          { displayName: "Category", value: it.label },
          { displayName: "Cumulative %", value: `${formatNum(it.cumPct, 1)}%` },
          { displayName: "ABC Tier", value: `Tier ${it.tier}` }
        ],
        selectionId: row.selectionId
      },
      callbacks,
      theme,
      highContrast,
      baseOpacity: 1,
      applyOpacity: false
    });
    clipped.appendChild(dot);
    markCount++;
  }

  panelGroup.appendChild(clipped);

  drawValueDataLabels(panelGroup, dataLabelItems, plotRect, theme, spec.styling, highContrast);
  drawCustomReferenceLines(
    panelGroup,
    plotRect,
    theme,
    spec.styling,
    { yScale: (v) => yScaleVal.scale(v) },
    highContrast
  );

  // Cutoff text label
  panelGroup.appendChild(
    elSvg(
      "text",
      {
        class: "ggbi-pareto-cutoff-label",
        x: safeNum(plotRect.x + plotW - 4),
        y: safeNum(Math.max(plotRect.y + 10, cutoffY - 4)),
        fill: cutoffColor,
        "font-family": theme.fontFamily,
        "font-size": isCompact ? 8 : 9,
        "font-weight": "600",
        "text-anchor": "end"
      },
      `${formatNum(thresholdPct, 0)}% cutoff`
    )
  );

  // Compact ABC legend strip inside top-left
  if (!isCompact) {
    const legGroup = elSvg("g", { class: "ggbi-pareto-legend" });
    const legItems: Array<{ label: string; fill: string; stroke: string; dash?: string }> = [
      { label: `A (≤${formatNum(thresholdPct, 0)}%)`, fill: colorA, stroke: colorA },
      { label: "B (80–95%)", fill: `url(#${patBId})`, stroke: colorB, dash: "3,2" },
      { label: "C (>95%)", fill: colorC, stroke: theme.textSecondary, dash: "2,2" }
    ];
    let lx = safeNum(plotRect.x + 8);
    const ly = safeNum(plotRect.y + 10);
    for (const li of legItems) {
      legGroup.appendChild(
        elSvg("rect", {
          x: lx,
          y: ly - 7,
          width: 10,
          height: 8,
          fill: li.fill,
          stroke: li.stroke,
          "stroke-width": 1,
          "stroke-dasharray": li.dash
        })
      );
      legGroup.appendChild(
        elSvg(
          "text",
          {
            x: lx + 13,
            y: ly,
            fill: theme.textSecondary,
            "font-family": theme.fontFamily,
            "font-size": 9
          },
          truncateLabel(li.label, 14)
        )
      );
      lx += 13 + li.label.length * 5.2 + 10;
    }
    panelGroup.appendChild(legGroup);
  }

  return {
    renderMode: "svg",
    markCount,
    visibleLabelCount: Math.min(n, xTicks.length)
  };
}

export function renderLorenzPareto<TSelectionId>(
  ctx: PanelRenderContext<TSelectionId>
): PanelRenderResult {
  const mode = ctx.spec.reliabilityV5?.paretoMode ?? DEFAULT_GG_RELIABILITY_V5_CONFIG.paretoMode;
  if (mode === "lorenz") {
    return renderLorenzMode(ctx);
  }
  return renderParetoMode(ctx);
}
