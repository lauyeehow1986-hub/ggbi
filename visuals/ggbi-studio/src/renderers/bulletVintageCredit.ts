import {
  DEFAULT_GG_FINANCE_V5_CONFIG,
  createLinearScale,
  type GGDataRow,
  type GGPanelRect
} from "@ggbi/core";
import {
  computeBulletMetrics,
  computeVintageDelinquency,
  type BulletInputRow,
  type VintageInputRow
} from "@ggbi/finance";
import {
  attachMarkInteractivity,
  buildLinePath,
  buildNumericTicks,
  createStyledYScale,
  drawAxesAndGrid,
  drawCustomReferenceLines,
  drawValueDataLabels,
  elSvg,
  extentOf,
  formatNum,
  getHighContrastSeriesColor,
  getStatusPalette,
  safeNum,
  sortCategoryEntries,
  toNumericX,
  truncateLabel,
  type AxisTick
} from "./svgHelpers";
import type { PanelRenderContext, PanelRenderResult } from "./types";

function drawEmpty(
  ctx: PanelRenderContext<unknown>,
  xTitle: string,
  yTitle: string,
  message: string
): PanelRenderResult {
  const { panelGroup, panelRect, theme } = ctx;
  const isCompact = panelRect.width < 320 || panelRect.height < 160;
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

function appendClipPath(defs: SVGDefsElement, id: string, rect: GGPanelRect): void {
  const cp = elSvg("clipPath", { id });
  cp.appendChild(
    elSvg("rect", {
      x: safeNum(rect.x),
      y: safeNum(rect.y),
      width: Math.max(0, safeNum(rect.width)),
      height: Math.max(0, safeNum(rect.height))
    })
  );
  defs.appendChild(cp);
}

function extractNumericExtra(row: GGDataRow<unknown>, pattern: RegExp): number | undefined {
  for (let i = 0; i < row.tooltipExtras.length; i++) {
    const extra = row.tooltipExtras[i];
    if (pattern.test(extra.displayName)) {
      const parsed = Number(extra.value.replace(/[,$\s%]/g, ""));
      if (Number.isFinite(parsed)) {
        return parsed;
      }
    }
  }
  return undefined;
}

function renderBulletMode<TSelectionId>(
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
    callbacks
  } = ctx;

  const isCompact = panelRect.width < 320 || panelRect.height < 160;
  const hc = Boolean(highContrast?.isHighContrast);
  const statusPalette = getStatusPalette(theme, highContrast);

  const validRows: GGDataRow<TSelectionId>[] = [];
  const inputs: BulletInputRow[] = [];

  for (let i = 0; i < rows.length; i++) {
    const row = rows[i];
    if (typeof row.y !== "number" || !Number.isFinite(row.y)) {
      continue;
    }
    const category =
      row.label !== null && row.label !== undefined && String(row.label).trim() !== ""
        ? String(row.label).trim()
        : row.x !== null && row.x !== undefined && String(row.x).trim() !== ""
          ? String(row.x).trim()
          : `KPI ${i + 1}`;
    const target =
      typeof row.y2 === "number" && Number.isFinite(row.y2)
        ? row.y2
        : extractNumericExtra(row as GGDataRow<unknown>, /^target$/i);
    const poor = extractNumericExtra(row as GGDataRow<unknown>, /^poor$/i);
    const satisfactory = extractNumericExtra(row as GGDataRow<unknown>, /^sat(isfactory)?$/i);
    const good = extractNumericExtra(row as GGDataRow<unknown>, /^good$/i);

    validRows.push(row);
    inputs.push({ category, actual: row.y, target, poor, satisfactory, good });
  }

  if (inputs.length === 0) {
    return drawEmpty(
      ctx as PanelRenderContext<unknown>,
      "Value",
      "KPI",
      "Bind Category (X/Label), Actual (Y), optional Target (Y2)"
    );
  }

  const paired = sortCategoryEntries(
    inputs.map((input, idx) => ({ input, row: validRows[idx] })),
    (p) => p.input.category,
    (p) => p.input.actual,
    spec.styling?.categorySort
  );
  const sortedInputs = paired.map((p) => p.input);
  const sortedRows = paired.map((p) => p.row);

  const result = computeBulletMetrics(sortedInputs);
  const items = result.items;
  const n = items.length;

  const badgeH = isCompact ? 14 : 18;
  const labelW = isCompact ? Math.min(58, panelRect.width * 0.28) : Math.min(110, panelRect.width * 0.2);
  const rightBadgeW = isCompact ? Math.min(64, panelRect.width * 0.3) : Math.min(130, panelRect.width * 0.24);
  const chartW = Math.max(36, panelRect.width - labelW - rightBadgeW);
  const chartRect: GGPanelRect = {
    x: panelRect.x + labelW,
    y: panelRect.y + badgeH,
    width: chartW,
    height: Math.max(24, panelRect.height - badgeH)
  };

  const domainMax = result.maxValue > 0 ? result.maxValue * 1.05 : 1;
  const xScale = createLinearScale([0, domainMax], [chartRect.x, chartRect.x + chartRect.width]);

  drawAxesAndGrid(panelGroup, chartRect, theme, {
    xTicks: buildNumericTicks(xScale, chartRect.width, 1),
    yTicks: [],
    xTitle: isCompact ? undefined : (columnLabels.y ?? "Value"),
    showXAxis: true,
    showYAxis: false,
    showXGrid: true,
    showYGrid: false
  });

  // Qualitative background band colors (neutral grayscale, High Contrast safe)
  const bandGoodFill = hc
    ? (highContrast?.background ?? "#000000")
    : theme.isDark
      ? "rgba(148, 163, 184, 0.16)"
      : "#E2E8F0";
  const bandSatFill = hc
    ? (highContrast?.background ?? "#000000")
    : theme.isDark
      ? "rgba(148, 163, 184, 0.28)"
      : "#CBD5E1";
  const bandPoorFill = hc
    ? (highContrast?.background ?? "#000000")
    : theme.isDark
      ? "rgba(148, 163, 184, 0.42)"
      : "#94A3B8";
  const bandStroke = hc ? (highContrast?.foregroundNeutralSecondary ?? highContrast?.foreground ?? "#FFFFFF") : "none";

  const slotH = chartRect.height / Math.max(1, n);
  const bandH = Math.max(6, Math.min(34, slotH * 0.68));
  const barH = Math.max(3, Math.min(16, bandH * 0.46));
  const fontSize = isCompact ? 8 : Math.min(10.5, theme.fontSizeLabel);

  const dataLabelItems: Array<{ x: number; y: number; value: number; offsetY?: number }> = [];
  let markCount = 0;
  let visibleLabelCount = 0;

  for (let i = 0; i < n; i++) {
    const item = items[i];
    const row = sortedRows[i];
    const cy = chartRect.y + slotH * (i + 0.5);
    const bandY = safeNum(cy - bandH * 0.5);
    const barY = safeNum(cy - barH * 0.5);

    const x0 = safeNum(xScale.scale(0));
    const xPoor = safeNum(xScale.scale(Math.max(0, item.poor)));
    const xSat = safeNum(xScale.scale(Math.max(0, item.satisfactory)));
    const xGood = safeNum(xScale.scale(Math.max(0, item.good)));
    const xActual = safeNum(xScale.scale(Math.max(0, item.actual)));
    const xTarget = safeNum(xScale.scale(Math.max(0, item.target)));
    dataLabelItems.push({ x: xActual, y: barY, value: item.actual, offsetY: -4 });

    // Qualitative bands (good -> satisfactory -> poor)
    const bandLayers: Array<{ xEnd: number; fill: string; cls: string }> = [
      { xEnd: xGood, fill: bandGoodFill, cls: "ggbi-bullet-band-good" },
      { xEnd: xSat, fill: bandSatFill, cls: "ggbi-bullet-band-sat" },
      { xEnd: xPoor, fill: bandPoorFill, cls: "ggbi-bullet-band-poor" }
    ];
    for (let bIdx = 0; bIdx < bandLayers.length; bIdx++) {
      const layer = bandLayers[bIdx];
      const w = Math.max(0, layer.xEnd - x0);
      panelGroup.appendChild(
        elSvg("rect", {
          class: layer.cls,
          x: x0,
          y: bandY,
          width: safeNum(w),
          height: safeNum(bandH),
          fill: layer.fill,
          stroke: bandStroke,
          "stroke-width": hc ? 0.8 : 0
        })
      );
    }

    const statusColor =
      item.status === "good"
        ? statusPalette.ok
        : item.status === "satisfactory"
          ? statusPalette.warning
          : statusPalette.alarm;
    const statusGlyph = item.status === "good" ? "▲" : item.status === "satisfactory" ? "●" : "▼";

    // Actual bar (interactive)
    const actualBar = elSvg("rect", {
      class: `ggbi-bullet-actual ggbi-bullet-status-${item.status}`,
      x: x0,
      y: barY,
      width: Math.max(1, safeNum(xActual - x0)),
      height: safeNum(barH),
      fill: hc ? (highContrast?.foreground ?? "#FFFFFF") : theme.textPrimary,
      stroke: hc ? (highContrast?.foreground ?? "#FFFFFF") : "none",
      "stroke-width": hc ? 1 : 0
    });

    const varStr = `${item.variance >= 0 ? "+" : ""}${formatNum(item.variance, 1)}`;
    const pctStr = item.pctOfTarget === null ? "—" : `${formatNum(item.pctOfTarget, 1)}%`;

    attachMarkInteractivity(actualBar, {
      rowIndex: i,
      ariaLabel: `${item.category}: Actual ${formatNum(item.actual, 2)}, Target ${formatNum(item.target, 2)}, ${pctStr} (${item.status})`,
      selectionId: row.selectionId,
      tooltip: {
        items: [
          { displayName: columnLabels.x ?? "KPI", value: item.category },
          { displayName: "Actual", value: formatNum(item.actual, 2) },
          { displayName: "Target", value: formatNum(item.target, 2) },
          { displayName: "Variance", value: varStr },
          { displayName: "% of Target", value: pctStr },
          { displayName: "Status", value: `${statusGlyph} ${item.status}` }
        ],
        selectionId: row.selectionId
      },
      callbacks,
      theme,
      highContrast,
      baseOpacity: 0.96
    });
    panelGroup.appendChild(actualBar);
    markCount++;

    // Target marker (perpendicular tick)
    panelGroup.appendChild(
      elSvg("line", {
        class: "ggbi-bullet-target",
        x1: xTarget,
        y1: safeNum(cy - bandH * 0.48),
        x2: xTarget,
        y2: safeNum(cy + bandH * 0.48),
        stroke: hc ? (highContrast?.hyperlink ?? highContrast?.foreground ?? "#FFFF00") : statusColor,
        "stroke-width": 2.4
      })
    );

    // Category label on left
    const maxCatChars = Math.max(4, Math.floor((labelW - 8) / (fontSize * 0.56)));
    panelGroup.appendChild(
      elSvg(
        "text",
        {
          class: "ggbi-bullet-label",
          x: safeNum(chartRect.x - 6),
          y: safeNum(cy + fontSize * 0.34),
          fill: theme.textPrimary,
          "font-family": theme.fontFamily,
          "font-size": fontSize,
          "font-weight": "600",
          "text-anchor": "end"
        },
        truncateLabel(item.category, maxCatChars)
      )
    );
    visibleLabelCount++;

    // Variance & % of target badge (dual-encoded shape/symbol status)
    const badgeText = isCompact
      ? `${statusGlyph} ${pctStr}`
      : `${statusGlyph} ${varStr} (${pctStr})`;
    panelGroup.appendChild(
      elSvg(
        "text",
        {
          class: "ggbi-bullet-variance-badge",
          x: safeNum(chartRect.x + chartRect.width + 6),
          y: safeNum(cy + fontSize * 0.34),
          fill: hc ? (highContrast?.foreground ?? "#FFFFFF") : statusColor,
          "font-family": theme.fontFamily,
          "font-size": Math.max(7.5, fontSize - 0.5),
          "font-weight": "600",
          "text-anchor": "start"
        },
        truncateLabel(badgeText, Math.max(6, Math.floor((rightBadgeW - 8) / (fontSize * 0.54))))
      )
    );
    visibleLabelCount++;
  }

  // Custom reference lines
  drawCustomReferenceLines(
    panelGroup,
    chartRect,
    theme,
    spec.styling,
    { xScale: (v) => xScale.scale(v) },
    highContrast
  );

  visibleLabelCount += drawValueDataLabels(
    panelGroup,
    dataLabelItems,
    chartRect,
    theme,
    spec.styling,
    highContrast
  );

  // Header summary badge
  const summaryText = isCompact
    ? `▲${result.counts.good} ●${result.counts.satisfactory} ▼${result.counts.poor}`
    : `KPIs: ${n}  ·  ▲ Good ${result.counts.good}  ·  ● Sat ${result.counts.satisfactory}  ·  ▼ Poor ${result.counts.poor}`;
  panelGroup.appendChild(
    elSvg(
      "text",
      {
        class: "ggbi-summary-badge",
        x: safeNum(panelRect.x + panelRect.width),
        y: safeNum(panelRect.y + (isCompact ? 9 : 11)),
        fill: theme.textPrimary,
        "font-family": theme.fontFamily,
        "font-size": isCompact ? 8 : Math.min(10.5, theme.fontSizeLabel),
        "font-weight": "600",
        "text-anchor": "end"
      },
      summaryText
    )
  );
  visibleLabelCount++;

  return { renderMode: "svg", markCount, visibleLabelCount };
}

function renderVintageMode<TSelectionId>(
  ctx: PanelRenderContext<TSelectionId>
): PanelRenderResult {
  const {
    panelGroup,
    panelRect,
    defs,
    rows,
    spec,
    theme,
    columnLabels,
    highContrast,
    callbacks,
    clipId
  } = ctx;

  const isCompact = panelRect.width < 320 || panelRect.height < 160;
  const hc = Boolean(highContrast?.isHighContrast);

  const inputs: VintageInputRow[] = [];
  const rowLookup = new Map<string, GGDataRow<TSelectionId>>();
  const ageFallbackByCohort = new Map<string, number>();

  for (let i = 0; i < rows.length; i++) {
    const row = rows[i];
    if (typeof row.y !== "number" || !Number.isFinite(row.y)) {
      continue;
    }
    const vintage =
      row.color !== null && row.color !== undefined && String(row.color).trim() !== ""
        ? String(row.color).trim()
        : row.label !== null && row.label !== undefined && String(row.label).trim() !== ""
          ? String(row.label).trim()
          : "Cohort 1";
    const parsedAge = toNumericX(row.x);
    const prevCount = ageFallbackByCohort.get(vintage) ?? 0;
    const age = parsedAge !== null ? parsedAge : prevCount + 1;
    ageFallbackByCohort.set(vintage, prevCount + 1);
    const balance =
      typeof row.size === "number" && Number.isFinite(row.size) && row.size > 0
        ? row.size
        : undefined;

    inputs.push({ vintage, age, value: row.y, balance });
    rowLookup.set(`${vintage}::${age}`, row);
  }

  if (inputs.length === 0) {
    return drawEmpty(
      ctx as PanelRenderContext<unknown>,
      "Seasoning Age",
      "Cumulative Value",
      "Bind Age (X), Value/Loss (Y), Cohort Vintage (Color/Label)"
    );
  }

  const result = computeVintageDelinquency(inputs);
  if (result.curves.length === 0 || result.ages.length === 0) {
    return drawEmpty(
      ctx as PanelRenderContext<unknown>,
      "Seasoning Age",
      "Cumulative Value",
      "Insufficient vintage cohort observations"
    );
  }

  const badgeH = isCompact ? 14 : 18;
  const legendW = !isCompact && result.curves.length > 1 ? Math.min(108, panelRect.width * 0.2) : 0;
  const chartRect: GGPanelRect = {
    x: panelRect.x,
    y: panelRect.y + badgeH,
    width: Math.max(30, panelRect.width - legendW),
    height: Math.max(24, panelRect.height - badgeH)
  };

  const vClipId = `${clipId}-vintage`;
  appendClipPath(defs, vClipId, chartRect);

  const [xMin, xMax] = extentOf(result.ages, 0.04);
  const allY: number[] = [0];
  for (let c = 0; c < result.curves.length; c++) {
    for (let p = 0; p < result.curves[c].points.length; p++) {
      allY.push(result.curves[c].points[p].cumulative);
    }
  }
  for (let a = 0; a < result.averageCurve.length; a++) {
    allY.push(result.averageCurve[a].cumulative);
  }
  const [yMinRaw, yMax] = extentOf(allY, 0.08);
  const yMin = Math.min(0, yMinRaw);

  const xScale = createLinearScale([xMin, xMax], [chartRect.x, chartRect.x + chartRect.width]);
  const yScale = createStyledYScale([yMin, yMax], chartRect.y + chartRect.height, chartRect.y, spec.styling);

  const xTicks: AxisTick[] = buildNumericTicks(xScale, chartRect.width, 0);
  drawAxesAndGrid(panelGroup, chartRect, theme, {
    xTicks,
    yTicks: buildNumericTicks(yScale, chartRect.height, 2),
    xTitle: columnLabels.x ?? "Seasoning Age (Mo)",
    yTitle: isCompact ? undefined : (columnLabels.y ?? "Cumulative Loss / Value"),
    showXGrid: true,
    showYGrid: true
  });

  const plotLayer = elSvg("g", {
    class: "ggbi-vintage-plot-layer",
    "clip-path": `url(#${vClipId})`
  });

  const vintageDataLabels: Array<{ x: number; y: number; value: number; offsetY?: number }> = [];
  let markCount = 0;
  let visibleLabelCount = 0;

  // Vintage curves
  for (let ci = 0; ci < result.curves.length; ci++) {
    const curve = result.curves[ci];
    const isPeak = result.peakVintage !== null && curve.vintage === result.peakVintage;
    const seriesColor = hc
      ? isPeak
        ? (highContrast?.hyperlink ?? highContrast?.foreground ?? "#FFFF00")
        : (highContrast?.foreground ?? "#FFFFFF")
      : getHighContrastSeriesColor(spec.palette, ci, result.curves.length, theme.isDark);

    const pts = curve.points.map((pt) => ({
      x: safeNum(xScale.scale(pt.age)),
      y: safeNum(yScale.scale(pt.cumulative))
    }));

    if (pts.length >= 2) {
      plotLayer.appendChild(
        elSvg("path", {
          class: `ggbi-vintage-curve${isPeak ? " ggbi-vintage-peak" : ""}`,
          d: buildLinePath(pts),
          fill: "none",
          stroke: seriesColor,
          "stroke-width": isPeak ? 2.4 : 1.5,
          opacity: isPeak ? 1 : 0.78
        })
      );
    }

    for (let pi = 0; pi < curve.points.length; pi++) {
      const pt = curve.points[pi];
      const matchedRow = rowLookup.get(`${curve.vintage}::${pt.age}`) ?? rows[0];
      const cx = safeNum(xScale.scale(pt.age));
      const cy = safeNum(yScale.scale(pt.cumulative));
      if (pi === curve.points.length - 1 || isPeak) {
        vintageDataLabels.push({ x: cx, y: cy, value: pt.cumulative, offsetY: -7 });
      }
      const dot = elSvg("circle", {
        class: "ggbi-vintage-point",
        cx,
        cy,
        r: isPeak ? 3.4 : 2.6,
        fill: seriesColor,
        stroke: theme.panelBackground,
        "stroke-width": 0.9
      });

      attachMarkInteractivity(dot, {
        rowIndex: markCount,
        ariaLabel: `${curve.vintage}, Age ${formatNum(pt.age, 0)}: Cumulative ${formatNum(pt.cumulative, 2)}`,
        selectionId: matchedRow.selectionId,
        tooltip: {
          items: [
            { displayName: columnLabels.color ?? "Vintage", value: curve.vintage },
            { displayName: columnLabels.x ?? "Age", value: formatNum(pt.age, 0) },
            { displayName: "Period Value", value: formatNum(pt.value, 2) },
            { displayName: "Cumulative", value: formatNum(pt.cumulative, 2) }
          ],
          selectionId: matchedRow.selectionId
        },
        callbacks,
        theme,
        highContrast,
        baseOpacity: isPeak ? 1 : 0.85
      });
      plotLayer.appendChild(dot);
      markCount++;
    }
  }

  // Average curve across active vintages (dashed)
  if (result.averageCurve.length >= 2) {
    const avgPts = result.averageCurve.map((pt) => ({
      x: safeNum(xScale.scale(pt.age)),
      y: safeNum(yScale.scale(pt.cumulative))
    }));
    plotLayer.appendChild(
      elSvg("path", {
        class: "ggbi-vintage-average",
        d: buildLinePath(avgPts),
        fill: "none",
        stroke: hc ? (highContrast?.good ?? highContrast?.foreground ?? "#00FF00") : theme.textPrimary,
        "stroke-width": 2,
        "stroke-dasharray": "6,3"
      })
    );
  }

  panelGroup.appendChild(plotLayer);

  // Custom reference lines
  drawCustomReferenceLines(
    panelGroup,
    chartRect,
    theme,
    spec.styling,
    { xScale: (v) => xScale.scale(v), yScale: (v) => yScale.scale(v) },
    highContrast
  );

  visibleLabelCount += drawValueDataLabels(
    panelGroup,
    vintageDataLabels,
    chartRect,
    theme,
    spec.styling,
    highContrast
  );

  // Compact legend (right side)
  if (legendW > 0) {
    const lx = chartRect.x + chartRect.width + 10;
    const maxItems = Math.min(result.curves.length, Math.max(2, Math.floor(chartRect.height / 15) - 1));
    for (let ci = 0; ci < maxItems; ci++) {
      const curve = result.curves[ci];
      const ly = chartRect.y + 8 + ci * 14;
      const isPeak = result.peakVintage !== null && curve.vintage === result.peakVintage;
      const col = hc
        ? isPeak
          ? (highContrast?.hyperlink ?? highContrast?.foreground ?? "#FFFF00")
          : (highContrast?.foreground ?? "#FFFFFF")
        : getHighContrastSeriesColor(spec.palette, ci, result.curves.length, theme.isDark);
      panelGroup.appendChild(
        elSvg("line", {
          x1: safeNum(lx),
          y1: safeNum(ly),
          x2: safeNum(lx + 12),
          y2: safeNum(ly),
          stroke: col,
          "stroke-width": isPeak ? 2.4 : 1.6
        })
      );
      panelGroup.appendChild(
        elSvg(
          "text",
          {
            class: "ggbi-vintage-legend-label",
            x: safeNum(lx + 16),
            y: safeNum(ly + 3),
            fill: theme.textSecondary,
            "font-family": theme.fontFamily,
            "font-size": 8.5,
            "font-weight": isPeak ? "700" : "400"
          },
          truncateLabel(curve.vintage, 12)
        )
      );
      visibleLabelCount++;
    }
    if (result.averageCurve.length >= 2) {
      const ly = chartRect.y + 8 + maxItems * 14;
      panelGroup.appendChild(
        elSvg("line", {
          x1: safeNum(lx),
          y1: safeNum(ly),
          x2: safeNum(lx + 12),
          y2: safeNum(ly),
          stroke: hc ? (highContrast?.good ?? highContrast?.foreground ?? "#00FF00") : theme.textPrimary,
          "stroke-width": 1.8,
          "stroke-dasharray": "4,2"
        })
      );
      panelGroup.appendChild(
        elSvg(
          "text",
          {
            x: safeNum(lx + 16),
            y: safeNum(ly + 3),
            fill: theme.textPrimary,
            "font-family": theme.fontFamily,
            "font-size": 8.5,
            "font-weight": "600"
          },
          "Avg"
        )
      );
      visibleLabelCount++;
    }
  }

  // Peak vintage summary badge
  const peakText = isCompact
    ? `Peak: ${truncateLabel(result.peakVintage ?? "—", 10)}`
    : `Peak Vintage: ${result.peakVintage ?? "—"} (${formatNum(result.peakValue, 2)} @ age ${formatNum(result.peakAge, 0)})  ·  Cohorts: ${result.vintages.length}`;
  panelGroup.appendChild(
    elSvg(
      "text",
      {
        class: "ggbi-summary-badge",
        x: safeNum(panelRect.x + panelRect.width),
        y: safeNum(panelRect.y + (isCompact ? 9 : 11)),
        fill: theme.textPrimary,
        "font-family": theme.fontFamily,
        "font-size": isCompact ? 8 : Math.min(10.5, theme.fontSizeLabel),
        "font-weight": "600",
        "text-anchor": "end"
      },
      truncateLabel(peakText, isCompact ? 28 : 72)
    )
  );
  visibleLabelCount++;

  return { renderMode: "svg", markCount, visibleLabelCount };
}

export function renderBulletVintageCredit<TSelectionId>(
  ctx: PanelRenderContext<TSelectionId>
): PanelRenderResult {
  const finCfg = ctx.spec.financeV5 ?? DEFAULT_GG_FINANCE_V5_CONFIG;
  const mode = finCfg.bulletVintageMode ?? "bullet";
  if (mode === "vintage") {
    return renderVintageMode(ctx);
  }
  return renderBulletMode(ctx);
}
