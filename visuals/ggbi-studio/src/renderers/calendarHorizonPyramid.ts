import { getContinuousColor, type GGDataRow } from "@ggbi/core";
import {
  computeCalendarHeatmap,
  computeHorizonChart,
  computePopulationPyramid,
  type CalendarHeatmapInput,
  type HorizonRowInput,
  type PopulationPyramidInput
} from "@ggbi/network";
import {
  attachMarkInteractivity,
  drawCustomReferenceLines,
  elSvg,
  formatNum,
  getHighContrastSeriesColor,
  safeNum,
  truncateLabel
} from "./svgHelpers";
import type { PanelRenderContext, PanelRenderResult } from "./types";

const MONTH_NAMES = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"] as const;
const WEEKDAY_NAMES = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"] as const;

function toTrimmed(value: GGDataRow["x"] | GGDataRow["label"] | GGDataRow["color"]): string {
  if (value === null || value === undefined) return "";
  if (value instanceof Date) return value.toISOString().slice(0, 10);
  return String(value).trim();
}

function isDarkColor(hex: string): boolean {
  const m = /^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/.exec(hex.trim());
  if (!m) return false;
  const raw = m[1];
  const full = raw.length === 3 ? raw[0] + raw[0] + raw[1] + raw[1] + raw[2] + raw[2] : raw;
  const r = parseInt(full.slice(0, 2), 16);
  const g = parseInt(full.slice(2, 4), 16);
  const b = parseInt(full.slice(4, 6), 16);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b < 110;
}

function sanitizeId(raw: string): string {
  return raw.replace(/[^a-zA-Z0-9_-]/g, "_");
}

function getHcShade(t: number, isLightBg: boolean): string {
  const clamped = Math.max(0, Math.min(1, t));
  const v = isLightBg
    ? Math.round(230 - clamped * 205)
    : Math.round(42 + clamped * 208);
  const hex = v.toString(16).padStart(2, "0");
  return `#${hex}${hex}${hex}`;
}

function drawPanelBg<TSelectionId>(ctx: PanelRenderContext<TSelectionId>): void {
  const { panelGroup, panelRect, theme } = ctx;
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
}

function drawEmptyState<TSelectionId>(
  ctx: PanelRenderContext<TSelectionId>,
  message: string
): PanelRenderResult {
  drawPanelBg(ctx);
  const { panelGroup, panelRect, theme } = ctx;
  panelGroup.appendChild(
    elSvg(
      "text",
      {
        class: "ggbi-empty-state",
        x: safeNum(panelRect.x + panelRect.width * 0.5),
        y: safeNum(panelRect.y + panelRect.height * 0.5),
        fill: theme.textMuted,
        "font-family": theme.fontFamily,
        "font-size": panelRect.width < 320 ? 10 : Math.max(10, Math.min(12, theme.fontSizeLabel + 1)),
        "text-anchor": "middle",
        "dominant-baseline": "middle"
      },
      message
    )
  );
  return { renderMode: "svg", markCount: 0, visibleLabelCount: 0 };
}

function drawBadge<TSelectionId>(
  ctx: PanelRenderContext<TSelectionId>,
  className: string,
  text: string,
  x: number,
  y: number,
  maxWidth: number
): number {
  const { panelGroup, theme, highContrast, panelRect } = ctx;
  const isHC = Boolean(highContrast?.isHighContrast);
  const isCompact = panelRect.width < 340 || panelRect.height < 210;
  const fontSize = isCompact ? 8.5 : 10;
  const h = isCompact ? 16 : 20;
  const w = Math.min(Math.max(40, maxWidth), Math.max(76, text.length * fontSize * 0.56 + 16));

  const g = elSvg("g", { class: className });
  g.appendChild(
    elSvg("rect", {
      x: safeNum(x),
      y: safeNum(y),
      width: safeNum(w),
      height: safeNum(h),
      rx: 4,
      fill: isHC ? (highContrast?.background ?? "#000000") : theme.panelBackground,
      stroke: isHC ? (highContrast?.foreground ?? "#FFFFFF") : theme.panelBorder || theme.gridMajor,
      "stroke-width": 1
    })
  );
  g.appendChild(
    elSvg(
      "text",
      {
        x: safeNum(x + 7),
        y: safeNum(y + h * 0.5 + fontSize * 0.34),
        fill: theme.textPrimary,
        "font-family": theme.fontFamily,
        "font-size": fontSize,
        "font-weight": "600"
      },
      truncateLabel(text, Math.max(8, Math.floor((w - 12) / (fontSize * 0.55))))
    )
  );
  panelGroup.appendChild(g);
  return h;
}

// ---------------------------------------------------------------------------
// 1. Calendar Heatmap
// ---------------------------------------------------------------------------

function renderCalendarMode<TSelectionId>(
  ctx: PanelRenderContext<TSelectionId>
): PanelRenderResult {
  const {
    panelGroup,
    defs,
    panelRect,
    panelId,
    rows,
    spec,
    theme,
    columnLabels,
    highContrast,
    callbacks
  } = ctx;

  const inputs: CalendarHeatmapInput[] = [];
  const rowLookup = new Map<string, GGDataRow<TSelectionId>>();

  for (let i = 0; i < rows.length; i++) {
    const r = rows[i];
    if (typeof r.y !== "number" || !Number.isFinite(r.y)) continue;
    const rawDate =
      r.x instanceof Date
        ? r.x
        : toTrimmed(r.x) || toTrimmed(r.label);
    if (!rawDate) continue;
    inputs.push({ date: rawDate, value: r.y });
    const isoKey =
      rawDate instanceof Date
        ? rawDate.toISOString().slice(0, 10)
        : rawDate.slice(0, 10);
    if (!rowLookup.has(isoKey)) {
      rowLookup.set(isoKey, r);
    }
  }

  if (inputs.length === 0) {
    return drawEmptyState(ctx, "Bind Date (X) and Metric (Y) for Calendar Heatmap.");
  }

  const cal = computeCalendarHeatmap(inputs);
  if (cal.cells.length === 0 || cal.yearSummaries.length === 0) {
    return drawEmptyState(ctx, "No valid dates found for Calendar Heatmap.");
  }

  drawPanelBg(ctx);

  const isHC = Boolean(highContrast?.isHighContrast);
  const hcBgIsLight = highContrast?.background?.toLowerCase() === "#ffffff";
  const isCompact = panelRect.width < 340 || panelRect.height < 210;

  const totalSum = cal.yearSummaries.reduce((acc, s) => acc + s.totalValue, 0);
  const totalDays = cal.yearSummaries.reduce((acc, s) => acc + s.activeDays, 0);
  const firstYear = cal.yearSummaries[0].year;
  const lastYear = cal.yearSummaries[cal.yearSummaries.length - 1].year;
  const yearRange = firstYear === lastYear ? String(firstYear) : `${firstYear}–${lastYear}`;
  const badgeText = isCompact
    ? `${yearRange} · ${totalDays}d · ${formatNum(totalSum, 1)}`
    : `${yearRange} · Active Days: ${totalDays} · Total: ${formatNum(totalSum, 1)}`;
  const badgeH = drawBadge(ctx, "ggbi-calendar-summary", badgeText, panelRect.x + 8, panelRect.y + 4, panelRect.width - 16);

  const legendH = isCompact ? 18 : 26;
  const topOffset = badgeH + 10;
  const leftLabelW = isCompact ? 24 : 34;
  const rightPad = isCompact ? 8 : 14;
  const nYears = cal.yearSummaries.length;
  const yearGap = nYears > 1 ? (isCompact ? 10 : 18) : 0;
  const availH = Math.max(28, panelRect.height - topOffset - legendH - 6 - yearGap * (nYears - 1));
  const perYearH = availH / nYears;
  const availW = Math.max(40, panelRect.width - leftLabelW - rightPad);

  const minV = cal.minValue;
  const maxV = cal.maxValue;
  const spanV = maxV - minV;
  const getColor = (val: number): string => {
    const t = spanV <= 1e-12 ? 0.5 : Math.max(0, Math.min(1, (val - minV) / spanV));
    return isHC ? getHcShade(t, hcBgIsLight) : getContinuousColor(spec.palette, t);
  };

  let markCount = 0;
  let visibleLabelCount = 0;
  let refGridRect: { x: number; y: number; width: number; height: number } | null = null;
  let refMaxWeek = 52;

  for (let yi = 0; yi < nYears; yi++) {
    const summary = cal.yearSummaries[yi];
    const yearCells = cal.cells.filter((c) => c.year === summary.year);
    const maxWeek = Math.max(1, summary.maxWeekIndex);
    const monthLabelH = isCompact ? 10 : 14;
    const gridTop = safeNum(panelRect.y + topOffset + yi * (perYearH + yearGap) + monthLabelH);
    const gridH = Math.max(14, safeNum(perYearH - monthLabelH));
    const nWeeks = maxWeek + 1;

    const cellW = Math.max(1.5, availW / nWeeks);
    const cellH = Math.max(1.5, gridH / 7);
    const gap = Math.min(1.5, Math.min(cellW, cellH) * 0.14);
    const gridX = safeNum(panelRect.x + leftLabelW);

    if (yi === 0) {
      refGridRect = { x: gridX, y: gridTop, width: availW, height: cellH * 7 };
      refMaxWeek = nWeeks;
    }

    const yearG = elSvg("g", { class: "ggbi-calendar-year", "data-year": String(summary.year) });

    // Month labels
    const seenMonths = new Set<number>();
    const monthFont = isCompact ? 7 : 8.5;
    for (let i = 0; i < yearCells.length; i++) {
      const c = yearCells[i];
      if (!seenMonths.has(c.month)) {
        seenMonths.add(c.month);
        if (!isCompact || c.month % 2 === 1) {
          yearG.appendChild(
            elSvg(
              "text",
              {
                class: "ggbi-calendar-month-label",
                x: safeNum(gridX + c.weekIndex * cellW).toFixed(2),
                y: safeNum(gridTop - 3).toFixed(2),
                fill: theme.textSecondary,
                "font-family": theme.fontFamily,
                "font-size": monthFont
              },
              MONTH_NAMES[c.month - 1]
            )
          );
          visibleLabelCount += 1;
        }
      }
    }

    // Weekday labels (Sun-Sat)
    const wkFont = isCompact ? 7 : 8.5;
    const wkIndices = isCompact || cellH < 10 ? [1, 3, 5] : [0, 1, 2, 3, 4, 5, 6];
    for (const d of wkIndices) {
      yearG.appendChild(
        elSvg(
          "text",
          {
            class: "ggbi-calendar-weekday-label",
            x: safeNum(gridX - 4).toFixed(2),
            y: safeNum(gridTop + (d + 0.5) * cellH + wkFont * 0.34).toFixed(2),
            fill: theme.textSecondary,
            "font-family": theme.fontFamily,
            "font-size": wkFont,
            "text-anchor": "end"
          },
          WEEKDAY_NAMES[d]
        )
      );
      visibleLabelCount += 1;
    }

    // Cells
    for (let i = 0; i < yearCells.length; i++) {
      const c = yearCells[i];
      const cx = safeNum(gridX + c.weekIndex * cellW + gap * 0.5);
      const cy = safeNum(gridTop + c.weekday * cellH + gap * 0.5);
      const cw = Math.max(1, safeNum(cellW - gap));
      const ch = Math.max(1, safeNum(cellH - gap));
      const fill = getColor(c.value);

      const rectEl = elSvg("rect", {
        class: "ggbi-calendar-cell",
        x: cx.toFixed(2),
        y: cy.toFixed(2),
        width: cw.toFixed(2),
        height: ch.toFixed(2),
        rx: cw > 5 && ch > 5 ? 1.5 : 0.5,
        fill,
        stroke: isHC ? (highContrast?.foreground ?? "#FFFFFF") : theme.panelBackground,
        "stroke-width": isHC ? 0.8 : 0.4,
        "data-date": c.date,
        "data-value": String(c.value)
      });

      const refRow = rowLookup.get(c.date) ?? rows[0];
      attachMarkInteractivity(rectEl, {
        rowIndex: refRow.rowIndex,
        ariaLabel: `${c.date} (${WEEKDAY_NAMES[c.weekday]}): ${formatNum(c.value, 2)}`,
        selectionId: refRow.selectionId,
        tooltip: {
          items: [
            { displayName: columnLabels.x ?? "Date", value: c.date },
            { displayName: "Weekday", value: WEEKDAY_NAMES[c.weekday] },
            { displayName: columnLabels.y ?? "Value", value: formatNum(c.value, 3) },
            { displayName: "Records", value: String(c.count) }
          ],
          selectionId: refRow.selectionId
        },
        callbacks,
        theme,
        highContrast,
        baseOpacity: 0.96
      });

      yearG.appendChild(rectEl);
      markCount += 1;
    }

    panelGroup.appendChild(yearG);
  }

  // Continuous legend bar
  const gradId = `ggbi-cal-grad-${sanitizeId(panelId)}`;
  const grad = elSvg("linearGradient", { id: gradId, x1: "0%", y1: "0%", x2: "100%", y2: "0%" });
  for (let s = 0; s <= 4; s++) {
    const frac = s / 4;
    grad.appendChild(
      elSvg("stop", {
        offset: `${Math.round(frac * 100)}%`,
        "stop-color": getColor(minV + frac * spanV)
      })
    );
  }
  defs.appendChild(grad);

  const barW = Math.min(180, Math.max(64, panelRect.width * 0.28));
  const barH = isCompact ? 6 : 8;
  const bx = safeNum(panelRect.x + panelRect.width - barW - rightPad);
  const by = safeNum(panelRect.y + panelRect.height - legendH + 4);
  const legFont = isCompact ? 7 : 8.5;
  const legG = elSvg("g", { class: "ggbi-calendar-legend" });
  legG.appendChild(
    elSvg("text", { x: safeNum(bx - 4), y: safeNum(by + barH - 0.5), fill: theme.textSecondary, "font-family": theme.fontFamily, "font-size": legFont, "text-anchor": "end" }, formatNum(minV, 1))
  );
  legG.appendChild(
    elSvg("rect", {
      x: bx,
      y: by,
      width: barW,
      height: barH,
      rx: 2,
      fill: `url(#${gradId})`,
      stroke: isHC ? (highContrast?.foreground ?? "#FFFFFF") : theme.gridMajor,
      "stroke-width": 0.6
    })
  );
  legG.appendChild(
    elSvg("text", { x: safeNum(bx + barW + 4), y: safeNum(by + barH - 0.5), fill: theme.textSecondary, "font-family": theme.fontFamily, "font-size": legFont, "text-anchor": "start" }, formatNum(maxV, 1))
  );
  panelGroup.appendChild(legG);

  if (refGridRect) {
    drawCustomReferenceLines(
      panelGroup,
      refGridRect,
      theme,
      spec.styling,
      {
        xScale: (val) => safeNum(refGridRect.x + (val / Math.max(1, refMaxWeek)) * refGridRect.width),
        yScale: (val) => safeNum(refGridRect.y + (val / 7) * refGridRect.height)
      },
      highContrast
    );
  }

  return { renderMode: "svg", markCount, visibleLabelCount };
}

// ---------------------------------------------------------------------------
// 2. Horizon Chart
// ---------------------------------------------------------------------------

function renderHorizonMode<TSelectionId>(
  ctx: PanelRenderContext<TSelectionId>
): PanelRenderResult {
  const { panelGroup, panelRect, rows, spec, theme, columnLabels, highContrast, callbacks } = ctx;
  const bandCountOpt = spec.networkV5?.horizonBands ?? 3;

  const inputs: HorizonRowInput[] = [];
  const seriesRowMap = new Map<string, GGDataRow<TSelectionId>>();

  for (let i = 0; i < rows.length; i++) {
    const r = rows[i];
    if (typeof r.y !== "number" || !Number.isFinite(r.y)) continue;
    const xVal: string | number | null =
      typeof r.x === "number" && Number.isFinite(r.x)
        ? r.x
        : r.x instanceof Date
          ? r.x.toISOString().slice(0, 10)
          : toTrimmed(r.x) || null;
    if (xVal === null) continue;
    const series = toTrimmed(r.color) || toTrimmed(r.label) || "Series";
    inputs.push({ x: xVal, value: r.y, series });
    if (!seriesRowMap.has(series)) {
      seriesRowMap.set(series, r);
    }
  }

  if (inputs.length === 0) {
    return drawEmptyState(ctx, "Bind Time/X (X), Value (Y), and optional Series (Color/Label) for Horizon Chart.");
  }

  const horizon = computeHorizonChart(inputs, { bands: bandCountOpt, baseline: "zero" });
  if (horizon.series.length === 0) {
    return drawEmptyState(ctx, "No valid series found for Horizon Chart.");
  }

  drawPanelBg(ctx);

  const isHC = Boolean(highContrast?.isHighContrast);
  const isCompact = panelRect.width < 340 || panelRect.height < 210;

  const badgeText = isCompact
    ? `Bands: ${horizon.bandCount} · Max |Δ|: ${formatNum(horizon.maxAbs, 1)}`
    : `Horizon Bands: ${horizon.bandCount} · Series: ${horizon.series.length} · Max |Δ|: ${formatNum(horizon.maxAbs, 2)}`;
  const badgeH = drawBadge(ctx, "ggbi-horizon-badge", badgeText, panelRect.x + 8, panelRect.y + 4, panelRect.width - 16);

  const topY = badgeH + 10;
  const bottomAxisH = isCompact ? 18 : 24;
  const labelFont = isCompact ? 8.5 : Math.max(9, Math.min(11, theme.fontSizeLabel));
  const maxNameLen = horizon.series.reduce((acc, s) => Math.max(acc, s.series.length), 4);
  const leftW = Math.min(panelRect.width * 0.28, Math.max(46, maxNameLen * labelFont * 0.56 + 12));
  const rightPad = isCompact ? 8 : 14;

  const plotX = safeNum(panelRect.x + leftW);
  const plotW = Math.max(24, safeNum(panelRect.width - leftW - rightPad));
  const totalStackH = Math.max(24, safeNum(panelRect.height - topY - bottomAxisH));
  const nSeries = horizon.series.length;
  const stripGap = nSeries > 1 ? (isCompact ? 3 : 5) : 0;
  const stripH = Math.max(10, (totalStackH - stripGap * (nSeries - 1)) / nSeries);

  const getBandColor = (sign: 1 | -1, bandIdx: number, count: number): string => {
    const frac = count > 1 ? bandIdx / (count - 1) : 1;
    if (isHC) {
      return sign === 1
        ? (highContrast?.good ?? highContrast?.foreground ?? "#FFFFFF")
        : (highContrast?.bad ?? highContrast?.hyperlink ?? highContrast?.foreground ?? "#FFFFFF");
    }
    if (sign === 1) {
      const blues = ["#93C5FD", "#3B82F6", "#1D4ED8", "#1E3A8A"];
      const i = Math.min(blues.length - 1, Math.round(frac * (blues.length - 1)));
      return blues[i];
    }
    const reds = ["#FDBA74", "#F97316", "#DC2626", "#7F1D1D"];
    const i = Math.min(reds.length - 1, Math.round(frac * (reds.length - 1)));
    return reds[i];
  };

  let markCount = 0;
  let visibleLabelCount = 0;

  const stackG = elSvg("g", { class: "ggbi-horizon-strips" });
  const labelsG = elSvg("g", { class: "ggbi-horizon-labels" });

  for (let si = 0; si < nSeries; si++) {
    const s = horizon.series[si];
    const stripY = safeNum(panelRect.y + topY + si * (stripH + stripGap));
    const baselineY = safeNum(stripY + stripH);
    const nPts = s.xValues.length;
    const xPos = (i: number): number =>
      safeNum(plotX + (nPts > 1 ? (i / (nPts - 1)) * plotW : plotW * 0.5));

    const stripGroup = elSvg("g", { class: "ggbi-horizon-strip", "data-series": s.series });
    stripGroup.appendChild(
      elSvg("rect", {
        x: plotX,
        y: stripY,
        width: plotW,
        height: safeNum(stripH),
        fill: isHC ? (highContrast?.background ?? "#000000") : (theme.isDark ? "rgba(255,255,255,0.03)" : "rgba(15,23,42,0.025)"),
        stroke: isHC ? (highContrast?.foreground ?? "#FFFFFF") : theme.gridMinor,
        "stroke-width": 0.6
      })
    );

    const bandScale = s.bandSize > 0 ? stripH / s.bandSize : 0;
    const refRow = seriesRowMap.get(s.series) ?? rows[0];

    for (let bi = 0; bi < s.bands.length; bi++) {
      const band = s.bands[bi];
      if (band.maxValue <= 0 || nPts === 0) continue;

      const pts: string[] = [];
      for (let i = 0; i < nPts; i++) {
        const px = xPos(i);
        const py = safeNum(baselineY - Math.min(stripH, band.values[i] * bandScale));
        pts.push(`${i === 0 ? "M" : "L"}${px.toFixed(2)},${py.toFixed(2)}`);
      }
      pts.push(`L${xPos(nPts - 1).toFixed(2)},${baselineY.toFixed(2)}`);
      pts.push(`L${xPos(0).toFixed(2)},${baselineY.toFixed(2)}`);
      pts.push("Z");

      const poly = elSvg("path", {
        class: "ggbi-horizon-band",
        d: pts.join(" "),
        fill: getBandColor(band.sign, band.bandIndex, horizon.bandCount),
        opacity: isHC ? 0.35 + 0.2 * band.bandIndex : 0.72 + 0.08 * band.bandIndex,
        "data-series": s.series,
        "data-sign": band.sign === 1 ? "pos" : "neg",
        "data-band-index": String(band.bandIndex)
      });

      attachMarkInteractivity(poly, {
        rowIndex: refRow.rowIndex,
        ariaLabel: `${s.series} ${band.sign === 1 ? "positive" : "negative"} band ${band.bandIndex + 1}, max ${formatNum(band.maxValue, 2)}`,
        selectionId: refRow.selectionId,
        tooltip: {
          items: [
            { displayName: columnLabels.color ?? "Series", value: s.series },
            { displayName: "Direction", value: band.sign === 1 ? "Positive (+)" : "Negative (−)" },
            { displayName: "Band", value: `${band.bandIndex + 1} / ${horizon.bandCount}` },
            { displayName: "Baseline", value: formatNum(s.baseline, 2) },
            { displayName: "Band Peak", value: formatNum(band.maxValue, 2) }
          ],
          selectionId: refRow.selectionId
        },
        callbacks,
        theme,
        highContrast,
        baseOpacity: isHC ? 0.4 + 0.2 * band.bandIndex : 0.85,
        applyOpacity: false
      });

      stripGroup.appendChild(poly);
      markCount += 1;
    }

    // Baseline rule
    stripGroup.appendChild(
      elSvg("line", {
        class: "ggbi-horizon-baseline",
        x1: plotX,
        y1: baselineY,
        x2: safeNum(plotX + plotW),
        y2: baselineY,
        stroke: isHC ? (highContrast?.foreground ?? "#FFFFFF") : theme.axisLine,
        "stroke-width": 1
      })
    );

    stackG.appendChild(stripGroup);

    // Series label
    labelsG.appendChild(
      elSvg(
        "text",
        {
          class: "ggbi-horizon-label",
          x: safeNum(plotX - 6).toFixed(2),
          y: safeNum(stripY + stripH * 0.5 + labelFont * 0.34).toFixed(2),
          fill: theme.textPrimary,
          "font-family": theme.fontFamily,
          "font-size": labelFont,
          "font-weight": "600",
          "text-anchor": "end"
        },
        truncateLabel(s.series, Math.max(4, Math.floor((leftW - 10) / (labelFont * 0.56))))
      )
    );
    visibleLabelCount += 1;
  }

  panelGroup.appendChild(stackG);
  panelGroup.appendChild(labelsG);

  // Shared X axis ticks
  const xTickCount = Math.min(horizon.xValues.length, Math.max(2, Math.floor(plotW / 80)));
  const axisY = safeNum(panelRect.y + topY + totalStackH + (isCompact ? 11 : 14));
  const xAxisG = elSvg("g", { class: "ggbi-horizon-xaxis" });
  for (let t = 0; t < xTickCount; t++) {
    const idx =
      xTickCount === 1
        ? 0
        : Math.round((t / (xTickCount - 1)) * (horizon.xValues.length - 1));
    const tx = safeNum(
      plotX +
        (horizon.xValues.length > 1
          ? (idx / (horizon.xValues.length - 1)) * plotW
          : plotW * 0.5)
    );
    xAxisG.appendChild(
      elSvg(
        "text",
        {
          x: tx.toFixed(2),
          y: axisY.toFixed(2),
          fill: theme.textSecondary,
          "font-family": theme.fontFamily,
          "font-size": isCompact ? 7.5 : 8.5,
          "text-anchor": t === 0 ? "start" : t === xTickCount - 1 ? "end" : "middle"
        },
        truncateLabel(String(horizon.xValues[idx]), 12)
      )
    );
  }
  panelGroup.appendChild(xAxisG);

  const stackRect = { x: plotX, y: panelRect.y + topY, width: plotW, height: totalStackH };
  const maxAbs = horizon.maxAbs > 0 ? horizon.maxAbs : 1;
  drawCustomReferenceLines(
    panelGroup,
    stackRect,
    theme,
    spec.styling,
    {
      xScale: (val) => safeNum(plotX + (val / Math.max(1, horizon.xValues.length - 1)) * plotW),
      yScale: (val) => safeNum(stackRect.y + stackRect.height - (Math.max(0, val) / maxAbs) * stackRect.height)
    },
    highContrast
  );

  return { renderMode: "svg", markCount, visibleLabelCount };
}

// ---------------------------------------------------------------------------
// 3. Population Pyramid
// ---------------------------------------------------------------------------

function renderPyramidMode<TSelectionId>(
  ctx: PanelRenderContext<TSelectionId>
): PanelRenderResult {
  const { panelGroup, panelRect, rows, spec, theme, columnLabels, highContrast, callbacks } = ctx;

  const inputs: PopulationPyramidInput[] = [];
  const rowLookup = new Map<string, GGDataRow<TSelectionId>>();

  for (let i = 0; i < rows.length; i++) {
    const r = rows[i];
    if (typeof r.y !== "number" || !Number.isFinite(r.y) || r.y < 0) continue;
    const xStr = toTrimmed(r.x);
    const lblStr = toTrimmed(r.label);
    const colStr = toTrimmed(r.color);
    const ageGroup = xStr || lblStr;
    const group = colStr || (xStr && lblStr && lblStr !== xStr ? lblStr : "");
    if (!ageGroup || !group) continue;
    inputs.push({ ageGroup, group, value: r.y });
    const key = `${ageGroup}\u0000${group}`;
    if (!rowLookup.has(key)) {
      rowLookup.set(key, r);
    }
  }

  if (inputs.length === 0) {
    return drawEmptyState(ctx, "Bind Age Band (X), Cohort (Color), and Population (Y) for Population Pyramid.");
  }

  const pyr = computePopulationPyramid(inputs);
  if (pyr.bands.length === 0 || !pyr.leftGroup) {
    return drawEmptyState(ctx, "No valid cohorts found for Population Pyramid.");
  }

  drawPanelBg(ctx);

  const isHC = Boolean(highContrast?.isHighContrast);
  const isDark = isDarkColor(theme.panelBackground);
  const isCompact = panelRect.width < 360 || panelRect.height < 210;

  const leftName = pyr.leftGroup;
  const rightName = pyr.rightGroup ?? "—";
  const ratioText = pyr.overallRatio !== null ? formatNum(pyr.overallRatio, 2) : "—";
  const badgeText = isCompact
    ? `Ratio: ${ratioText} · N=${formatNum(pyr.grandTotal, 0)}`
    : `Ratio (${leftName}/${rightName}): ${ratioText} · Total: ${formatNum(pyr.grandTotal, 0)}`;
  const badgeH = drawBadge(ctx, "ggbi-pyramid-badge", badgeText, panelRect.x + 8, panelRect.y + 4, panelRect.width - 16);

  const useCenterLabels = !isCompact && panelRect.width >= 380;
  const labelFont = isCompact ? 8.5 : Math.max(9, Math.min(11, theme.fontSizeLabel));
  const maxBandLen = pyr.bands.reduce((acc, b) => Math.max(acc, b.ageGroup.length), 4);
  const centerGapW = useCenterLabels
    ? Math.min(76, Math.max(44, maxBandLen * labelFont * 0.6 + 14))
    : 2;
  const leftAxisW = useCenterLabels
    ? (isCompact ? 10 : 16)
    : Math.min(panelRect.width * 0.24, Math.max(40, maxBandLen * labelFont * 0.56 + 10));
  const rightPad = isCompact ? 10 : 16;

  const headerY = panelRect.y + badgeH + 14;
  const plotTop = headerY + (isCompact ? 10 : 12);
  const bottomAxisH = isCompact ? 20 : 26;
  const plotX = safeNum(panelRect.x + leftAxisW);
  const plotW = Math.max(32, safeNum(panelRect.width - leftAxisW - rightPad));
  const plotH = Math.max(24, safeNum(panelRect.y + panelRect.height - plotTop - bottomAxisH));

  const halfW = Math.max(12, (plotW - centerGapW) * 0.5);
  const leftEnd = safeNum(plotX + halfW);
  const rightStart = safeNum(leftEnd + centerGapW);
  const maxAbs = pyr.maxAbsValue > 0 ? pyr.maxAbsValue : 1;

  const leftColor = isHC
    ? (highContrast?.foreground ?? "#FFFFFF")
    : getHighContrastSeriesColor(spec.palette, 0, 2, isDark);
  const rightColor = isHC
    ? (highContrast?.hyperlink ?? highContrast?.foreground ?? "#FFFFFF")
    : getHighContrastSeriesColor(spec.palette, 1, 2, isDark);

  // Cohort headers
  const headersG = elSvg("g", { class: "ggbi-pyramid-headers" });
  headersG.appendChild(
    elSvg(
      "text",
      {
        x: safeNum(leftEnd - 4).toFixed(2),
        y: safeNum(headerY).toFixed(2),
        fill: leftColor,
        "font-family": theme.fontFamily,
        "font-size": labelFont + 0.5,
        "font-weight": "700",
        "text-anchor": "end"
      },
      `${leftName} (${formatNum(pyr.totalLeft, 0)})`
    )
  );
  if (pyr.rightGroup) {
    headersG.appendChild(
      elSvg(
        "text",
        {
          x: safeNum(rightStart + 4).toFixed(2),
          y: safeNum(headerY).toFixed(2),
          fill: rightColor,
          "font-family": theme.fontFamily,
          "font-size": labelFont + 0.5,
          "font-weight": "700",
          "text-anchor": "start"
        },
        `${rightName} (${formatNum(pyr.totalRight, 0)})`
      )
    );
  }
  panelGroup.appendChild(headersG);

  // Center dividers
  panelGroup.appendChild(
    elSvg("line", {
      class: "ggbi-pyramid-axis",
      x1: leftEnd,
      y1: plotTop,
      x2: leftEnd,
      y2: safeNum(plotTop + plotH),
      stroke: isHC ? (highContrast?.foreground ?? "#FFFFFF") : theme.axisLine,
      "stroke-width": 1
    })
  );
  if (useCenterLabels) {
    panelGroup.appendChild(
      elSvg("line", {
        class: "ggbi-pyramid-axis",
        x1: rightStart,
        y1: plotTop,
        x2: rightStart,
        y2: safeNum(plotTop + plotH),
        stroke: isHC ? (highContrast?.foreground ?? "#FFFFFF") : theme.axisLine,
        "stroke-width": 1
      })
    );
  }

  const nBands = pyr.bands.length;
  const bandStep = plotH / nBands;
  const barH = Math.max(2, bandStep * 0.78);
  const barPad = (bandStep - barH) * 0.5;
  const barG = elSvg("g", { class: "ggbi-pyramid-bars" });
  const lblG = elSvg("g", { class: "ggbi-pyramid-labels" });

  let markCount = 0;
  let visibleLabelCount = 0;
  const labelEvery = Math.max(1, Math.ceil((labelFont + 2) / Math.max(1, bandStep)));

  // Order youngest at bottom, oldest at top
  for (let i = 0; i < nBands; i++) {
    const band = pyr.bands[i];
    const rowIdxFromTop = nBands - 1 - i;
    const by = safeNum(plotTop + rowIdxFromTop * bandStep + barPad);
    const cy = safeNum(by + barH * 0.5);

    const lw = safeNum((band.leftValue / maxAbs) * halfW);
    const lx = safeNum(leftEnd - lw);
    const leftRect = elSvg("rect", {
      class: "ggbi-pyramid-bar-left",
      x: lx.toFixed(2),
      y: by.toFixed(2),
      width: Math.max(0, lw).toFixed(2),
      height: barH.toFixed(2),
      rx: barH >= 6 ? 1.5 : 0,
      fill: leftColor,
      stroke: isHC ? (highContrast?.background ?? "#000000") : "none",
      "stroke-width": isHC ? 0.8 : 0,
      "data-age-group": band.ageGroup,
      "data-cohort": leftName
    });
    const leftRow = rowLookup.get(`${band.ageGroup}\u0000${leftName}`) ?? rows[0];
    attachMarkInteractivity(leftRect, {
      rowIndex: leftRow.rowIndex,
      ariaLabel: `${band.ageGroup} ${leftName}: ${formatNum(band.leftValue, 0)} (${band.leftPct.toFixed(1)}%)`,
      selectionId: leftRow.selectionId,
      tooltip: {
        items: [
          { displayName: columnLabels.x ?? "Age Band", value: band.ageGroup },
          { displayName: columnLabels.color ?? "Cohort", value: leftName },
          { displayName: columnLabels.y ?? "Value", value: formatNum(band.leftValue, 1) },
          { displayName: "Cohort Share", value: `${band.leftPct.toFixed(1)}%` },
          ...(band.ratio !== null ? [{ displayName: "L/R Ratio", value: formatNum(band.ratio, 2) }] : [])
        ],
        selectionId: leftRow.selectionId
      },
      callbacks,
      theme,
      highContrast,
      baseOpacity: 0.92
    });
    barG.appendChild(leftRect);
    markCount += 1;

    if (pyr.rightGroup) {
      const rw = safeNum((band.rightValue / maxAbs) * halfW);
      const rightRect = elSvg("rect", {
        class: "ggbi-pyramid-bar-right",
        x: rightStart.toFixed(2),
        y: by.toFixed(2),
        width: Math.max(0, rw).toFixed(2),
        height: barH.toFixed(2),
        rx: barH >= 6 ? 1.5 : 0,
        fill: rightColor,
        stroke: isHC ? (highContrast?.background ?? "#000000") : "none",
        "stroke-width": isHC ? 0.8 : 0,
        "data-age-group": band.ageGroup,
        "data-cohort": rightName
      });
      const rightRow = rowLookup.get(`${band.ageGroup}\u0000${rightName}`) ?? rows[0];
      attachMarkInteractivity(rightRect, {
        rowIndex: rightRow.rowIndex,
        ariaLabel: `${band.ageGroup} ${rightName}: ${formatNum(band.rightValue, 0)} (${band.rightPct.toFixed(1)}%)`,
        selectionId: rightRow.selectionId,
        tooltip: {
          items: [
            { displayName: columnLabels.x ?? "Age Band", value: band.ageGroup },
            { displayName: columnLabels.color ?? "Cohort", value: rightName },
            { displayName: columnLabels.y ?? "Value", value: formatNum(band.rightValue, 1) },
            { displayName: "Cohort Share", value: `${band.rightPct.toFixed(1)}%` },
            ...(band.ratio !== null ? [{ displayName: "L/R Ratio", value: formatNum(band.ratio, 2) }] : [])
          ],
          selectionId: rightRow.selectionId
        },
        callbacks,
        theme,
        highContrast,
        baseOpacity: 0.92
      });
      barG.appendChild(rightRect);
      markCount += 1;

      if (!isCompact && barH >= 10 && rw >= 34) {
        lblG.appendChild(
          elSvg(
            "text",
            {
              class: "ggbi-pyramid-share",
              x: safeNum(rightStart + rw + 4).toFixed(2),
              y: safeNum(cy + 3).toFixed(2),
              fill: theme.textSecondary,
              "font-family": theme.fontFamily,
              "font-size": 8,
              "text-anchor": "start"
            },
            `${band.rightPct.toFixed(1)}%`
          )
        );
      }
    }

    if (!isCompact && barH >= 10 && lw >= 34) {
      lblG.appendChild(
        elSvg(
          "text",
          {
            class: "ggbi-pyramid-share",
            x: safeNum(lx - 4).toFixed(2),
            y: safeNum(cy + 3).toFixed(2),
            fill: theme.textSecondary,
            "font-family": theme.fontFamily,
            "font-size": 8,
            "text-anchor": "end"
          },
          `${band.leftPct.toFixed(1)}%`
        )
      );
    }

    // Age band label
    if (i % labelEvery === 0) {
      lblG.appendChild(
        elSvg(
          "text",
          {
            class: "ggbi-pyramid-age-label",
            x: useCenterLabels
              ? safeNum(leftEnd + centerGapW * 0.5).toFixed(2)
              : safeNum(plotX - 5).toFixed(2),
            y: safeNum(cy + labelFont * 0.34).toFixed(2),
            fill: theme.textPrimary,
            "font-family": theme.fontFamily,
            "font-size": labelFont,
            "font-weight": "600",
            "text-anchor": useCenterLabels ? "middle" : "end"
          },
          truncateLabel(band.ageGroup, useCenterLabels ? 10 : Math.max(4, Math.floor((leftAxisW - 8) / (labelFont * 0.56))))
        )
      );
      visibleLabelCount += 1;
    }
  }

  panelGroup.appendChild(barG);
  panelGroup.appendChild(lblG);

  // Bottom symmetric magnitude ticks
  const tickY = safeNum(plotTop + plotH + (isCompact ? 12 : 15));
  const ticksG = elSvg("g", { class: "ggbi-pyramid-xticks" });
  const tickFracs = isCompact ? [1] : [0.5, 1];
  for (const frac of tickFracs) {
    const val = maxAbs * frac;
    const lx = safeNum(leftEnd - frac * halfW);
    const rx = safeNum(rightStart + frac * halfW);
    ticksG.appendChild(
      elSvg("text", { x: lx.toFixed(2), y: tickY.toFixed(2), fill: theme.textSecondary, "font-family": theme.fontFamily, "font-size": isCompact ? 7.5 : 8.5, "text-anchor": "middle" }, formatNum(val, 0))
    );
    ticksG.appendChild(
      elSvg("text", { x: rx.toFixed(2), y: tickY.toFixed(2), fill: theme.textSecondary, "font-family": theme.fontFamily, "font-size": isCompact ? 7.5 : 8.5, "text-anchor": "middle" }, formatNum(val, 0))
    );
  }
  panelGroup.appendChild(ticksG);

  // Custom reference lines on symmetric diverging X and band index Y
  drawCustomReferenceLines(
    panelGroup,
    { x: plotX, y: plotTop, width: plotW, height: plotH },
    theme,
    spec.styling,
    {
      xScale: (val) =>
        val < 0
          ? safeNum(leftEnd + (val / maxAbs) * halfW)
          : safeNum(rightStart + (val / maxAbs) * halfW),
      yScale: (val) =>
        safeNum(plotTop + (nBands - 1 - val + 0.5) * bandStep)
    },
    highContrast
  );

  return { renderMode: "svg", markCount, visibleLabelCount };
}

export function renderCalendarHorizonPyramid<TSelectionId>(
  ctx: PanelRenderContext<TSelectionId>
): PanelRenderResult {
  const mode = ctx.spec.networkV5?.policyMode ?? "calendar";
  if (mode === "horizon") {
    return renderHorizonMode(ctx);
  }
  if (mode === "pyramid") {
    return renderPyramidMode(ctx);
  }
  return renderCalendarMode(ctx);
}
