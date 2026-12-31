import { computeAcfPacf, computeStlDecomposition } from "@ggbi/network";
import type { GGDataRow } from "@ggbi/core";
import { attachHorizontalBrush } from "./brushHelper";
import {
  attachMarkInteractivity,
  buildLinePath,
  buildNumericTicks,
  createStyledYScale,
  drawCustomReferenceLines,
  elSvg,
  extentOf,
  formatNum,
  getStatusPalette,
  safeNum,
  truncateLabel
} from "./svgHelpers";
import type { PanelRenderContext, PanelRenderResult } from "./types";

function formatXLabel(value: GGDataRow["x"], fallback: string): string {
  if (value === null || value === undefined) return fallback;
  if (value instanceof Date) return value.toISOString().slice(0, 10);
  const str = String(value).trim();
  return str.length > 0 ? str : fallback;
}

function drawEmptyState(
  panelGroup: SVGGElement,
  panelRect: PanelRenderContext["panelRect"],
  theme: PanelRenderContext["theme"],
  message: string
): PanelRenderResult {
  panelGroup.appendChild(
    elSvg("rect", {
      class: "ggbi-panel-bg",
      x: safeNum(panelRect.x),
      y: safeNum(panelRect.y),
      width: Math.max(0, safeNum(panelRect.width)),
      height: Math.max(0, safeNum(panelRect.height)),
      fill: theme.panelBackground,
      stroke: theme.panelBorderWidth > 0 ? theme.panelBorder : "none",
      "stroke-width": theme.panelBorderWidth
    })
  );
  panelGroup.appendChild(
    elSvg(
      "text",
      {
        class: "ggbi-empty-state",
        x: safeNum(panelRect.x + panelRect.width * 0.5),
        y: safeNum(panelRect.y + panelRect.height * 0.5),
        fill: theme.textSecondary,
        "font-family": theme.fontFamily,
        "font-size": panelRect.width < 320 ? 10 : 12,
        "text-anchor": "middle",
        "dominant-baseline": "middle"
      },
      message
    )
  );
  return { renderMode: "svg", markCount: 0, visibleLabelCount: 0 };
}

export function renderStlAcfTimeseries<TSelectionId>(
  ctx: PanelRenderContext<TSelectionId>
): PanelRenderResult {
  const { panelGroup, panelRect, rows, spec, theme, highContrast, callbacks, columnLabels } = ctx;
  const isHC = Boolean(highContrast?.isHighContrast);
  const status = getStatusPalette(theme, highContrast);
  const stlMode = spec.networkV5?.stlMode ?? "stl";
  const stlPeriod = Math.max(2, Math.floor(spec.networkV5?.stlPeriod ?? 12));

  const validRows: Array<{ label: string; value: number; row: GGDataRow<TSelectionId> }> = [];
  for (let i = 0; i < rows.length; i++) {
    const row = rows[i];
    if (typeof row.y !== "number" || !Number.isFinite(row.y)) continue;
    const label = formatXLabel(row.x, row.label ? String(row.label) : String(i + 1));
    validRows.push({ label, value: row.y, row });
  }

  if (validRows.length < 2) {
    return drawEmptyState(
      panelGroup,
      panelRect,
      theme,
      "Bind ordered Time (X) and ≥2 numeric Values (Y)"
    );
  }

  panelGroup.appendChild(
    elSvg("rect", {
      class: "ggbi-panel-bg",
      x: safeNum(panelRect.x),
      y: safeNum(panelRect.y),
      width: Math.max(0, safeNum(panelRect.width)),
      height: Math.max(0, safeNum(panelRect.height)),
      fill: theme.panelBackground,
      stroke: theme.panelBorderWidth > 0 ? theme.panelBorder : "none",
      "stroke-width": theme.panelBorderWidth
    })
  );

  const isCompact = panelRect.width < 320 || panelRect.height < 210;
  const leftPad = isCompact ? 34 : 52;
  const rightPad = isCompact ? 10 : 16;
  const topPad = isCompact ? 16 : 22;
  const bottomPad = isCompact ? 20 : 28;
  const chartX = panelRect.x + leftPad;
  const chartW = Math.max(20, panelRect.width - leftPad - rightPad);

  if (stlMode === "acf_pacf") {
    const values = validRows.map((r) => r.value);
    const acfResult = computeAcfPacf(values);
    const lagCount = Math.max(1, acfResult.lags.length);
    const gap = isCompact ? 14 : 22;
    const availH = Math.max(40, panelRect.height - topPad - bottomPad - gap);
    const subH = availH * 0.5;
    const panels: Array<{ title: string; series: number[]; cssClass: string; color: string }> = [
      {
        title: isCompact
          ? `ACF (N=${acfResult.n})`
          : `ACF · N=${acfResult.n} · ±1.96/√N = ±${acfResult.sigBand.toFixed(3)}`,
        series: acfResult.acf,
        cssClass: "ggbi-acf-bar",
        color: isHC ? (highContrast?.foreground ?? "#FFFFFF") : status.ok
      },
      {
        title: isCompact
          ? `PACF (±${acfResult.sigBand.toFixed(2)})`
          : `PACF · Partial Autocorrelation (Levinson-Durbin)`,
        series: acfResult.pacf,
        cssClass: "ggbi-pacf-bar",
        color: isHC ? (highContrast?.hyperlink ?? highContrast?.foreground ?? "#FFFF00") : status.accent
      }
    ];

    let markCount = 0;
    let visibleLabelCount = 0;
    const barSlotW = chartW / lagCount;
    const barW = Math.max(1.5, Math.min(18, barSlotW * 0.62));
    const sigColor = isHC ? (highContrast?.hyperlink ?? "#FFFF00") : status.alarm;
    const tickFont = isCompact ? 8 : 9.5;

    for (let p = 0; p < panels.length; p++) {
      const cfg = panels[p];
      const py0 = panelRect.y + topPad + p * (subH + gap);
      const yMin = -1.05;
      const yMax = 1.05;
      const scaleY = (v: number): number => safeNum(py0 + (1 - (v - yMin) / (yMax - yMin)) * subH, py0 + subH * 0.5);
      const zeroY = scaleY(0);

      const subG = elSvg("g", { class: `ggbi-acf-panel ggbi-acf-panel-${p}` });
      subG.appendChild(
        elSvg("rect", {
          x: chartX,
          y: py0,
          width: chartW,
          height: subH,
          fill: "none",
          stroke: isHC ? (highContrast?.foreground ?? "#FFFFFF") : theme.gridMajor,
          "stroke-width": 0.9
        })
      );

      // Panel title
      subG.appendChild(
        elSvg(
          "text",
          {
            class: "ggbi-stl-panel-title",
            x: chartX + 4,
            y: py0 - 4,
            fill: theme.textPrimary,
            "font-family": theme.fontFamily,
            "font-size": isCompact ? 8.5 : 10,
            "font-weight": "700"
          },
          cfg.title
        )
      );
      visibleLabelCount += 1;

      // Y ticks: -1, 0, +1
      for (const tv of [-1, 0, 1]) {
        const ty = scaleY(tv);
        subG.appendChild(
          elSvg(
            "text",
            {
              x: chartX - 5,
              y: ty + tickFont * 0.34,
              fill: theme.textSecondary,
              "font-family": theme.fontFamily,
              "font-size": tickFont,
              "text-anchor": "end"
            },
            tv === 0 ? "0" : tv > 0 ? "+1" : "-1"
          )
        );
      }

      // Zero baseline
      subG.appendChild(
        elSvg("line", {
          x1: chartX,
          y1: zeroY,
          x2: chartX + chartW,
          y2: zeroY,
          stroke: theme.axisLine,
          "stroke-width": 1
        })
      );

      // ±1.96/√N significance bands
      for (const sgn of [1, -1]) {
        const sy = scaleY(sgn * Math.min(1, acfResult.sigBand));
        subG.appendChild(
          elSvg("line", {
            class: "ggbi-acf-sig-band",
            x1: chartX,
            y1: sy.toFixed(2),
            x2: chartX + chartW,
            y2: sy.toFixed(2),
            stroke: sigColor,
            "stroke-width": 1.1,
            "stroke-dasharray": "4,3"
          })
        );
      }

      // Bars for each lag
      for (let i = 0; i < acfResult.lags.length; i++) {
        const lag = acfResult.lags[i];
        const val = Number.isFinite(cfg.series[i]) ? cfg.series[i] : 0;
        const clampedVal = Math.max(-1, Math.min(1, val));
        const bx = safeNum(chartX + (i + 0.5) * barSlotW - barW * 0.5);
        const valY = scaleY(clampedVal);
        const by = Math.min(zeroY, valY);
        const bh = Math.max(1, Math.abs(valY - zeroY));
        const isSig = lag > 0 && Math.abs(val) > acfResult.sigBand;
        const fill = isSig ? sigColor : cfg.color;

        const barEl = elSvg("rect", {
          class: isSig ? `${cfg.cssClass} ggbi-acf-significant` : cfg.cssClass,
          x: bx.toFixed(2),
          y: by.toFixed(2),
          width: barW.toFixed(2),
          height: bh.toFixed(2),
          rx: 1,
          fill,
          "data-lag": String(lag)
        });

        const refRow = validRows[Math.min(i, validRows.length - 1)].row;
        attachMarkInteractivity(barEl, {
          rowIndex: refRow.rowIndex,
          ariaLabel: `${p === 0 ? "ACF" : "PACF"} lag ${lag}: ${val.toFixed(3)}${isSig ? ", significant" : ""}`,
          selectionId: refRow.selectionId,
          tooltip: {
            items: [
              { displayName: "Series", value: p === 0 ? "ACF" : "PACF" },
              { displayName: "Lag", value: String(lag) },
              { displayName: "Correlation", value: formatNum(val, 4) },
              { displayName: "±1.96/√N Band", value: `±${acfResult.sigBand.toFixed(4)}` },
              { displayName: "Significant", value: lag === 0 ? "Reference (lag 0)" : isSig ? "Yes" : "No" }
            ],
            selectionId: refRow.selectionId
          },
          callbacks,
          theme,
          highContrast,
          baseOpacity: isSig ? 1 : 0.85
        });
        subG.appendChild(barEl);
        markCount += 1;
      }

      // X-axis lag ticks on bottom panel
      if (p === 1) {
        const tickStep = Math.max(1, Math.ceil(lagCount / (isCompact ? 5 : 10)));
        for (let i = 0; i < acfResult.lags.length; i += tickStep) {
          const lx = chartX + (i + 0.5) * barSlotW;
          subG.appendChild(
            elSvg(
              "text",
              {
                x: lx.toFixed(2),
                y: py0 + subH + tickFont + 4,
                fill: theme.textSecondary,
                "font-family": theme.fontFamily,
                "font-size": tickFont,
                "text-anchor": "middle"
              },
              String(acfResult.lags[i])
            )
          );
        }
        if (!isCompact) {
          subG.appendChild(
            elSvg(
              "text",
              {
                x: chartX + chartW * 0.5,
                y: py0 + subH + tickFont + 16,
                fill: theme.textPrimary,
                "font-family": theme.fontFamily,
                "font-size": 10,
                "font-weight": "600",
                "text-anchor": "middle"
              },
              "Lag"
            )
          );
        }
      }

      panelGroup.appendChild(subG);
    }

    return { renderMode: "svg", markCount, visibleLabelCount };
  }

  // STL 4-panel decomposition mode
  const stl = computeStlDecomposition(
    validRows.map((r) => ({ label: r.label, value: r.value })),
    { period: stlPeriod }
  );

  const n = stl.points.length;
  const gap = isCompact ? 7 : 12;
  const headerH = isCompact ? 14 : 20;
  const availH = Math.max(60, panelRect.height - headerH - bottomPad - gap * 3);
  const subH = availH / 4;

  // Header metadata line
  const hdrText = isCompact
    ? `STL (p=${stl.effectivePeriod})`
    : `STL Decomposition · Period=${stl.effectivePeriod}${stl.seasonalApplied ? "" : " (auto-flat)"} · Trend=${(stl.trendStrength * 100).toFixed(0)}% · Seasonal=${(stl.seasonalStrength * 100).toFixed(0)}%`;
  panelGroup.appendChild(
    elSvg(
      "text",
      {
        class: "ggbi-stl-header",
        x: chartX,
        y: panelRect.y + (isCompact ? 11 : 14),
        fill: theme.textPrimary,
        "font-family": theme.fontFamily,
        "font-size": isCompact ? 8.5 : 10,
        "font-weight": "700"
      },
      hdrText
    )
  );

  const comps: Array<{
    name: string;
    key: "observed" | "trend" | "seasonal" | "remainder";
    color: string;
    zeroLine: boolean;
    bars?: boolean;
  }> = [
    {
      name: "Observed",
      key: "observed",
      color: isHC ? (highContrast?.foreground ?? "#FFFFFF") : theme.textPrimary,
      zeroLine: false
    },
    {
      name: "Trend",
      key: "trend",
      color: isHC ? (highContrast?.hyperlink ?? highContrast?.foreground ?? "#FFFF00") : status.ok,
      zeroLine: false
    },
    {
      name: "Seasonal",
      key: "seasonal",
      color: isHC ? (highContrast?.good ?? highContrast?.foreground ?? "#00FF00") : "#009E73",
      zeroLine: true
    },
    {
      name: "Remainder",
      key: "remainder",
      color: isHC ? (highContrast?.bad ?? highContrast?.foreground ?? "#FF00FF") : status.alarm,
      zeroLine: true,
      bars: true
    }
  ];

  const scaleX = (idx: number): number =>
    n <= 1 ? chartX + chartW * 0.5 : safeNum(chartX + (idx / (n - 1)) * chartW, chartX);

  let markCount = 0;
  let visibleLabelCount = 1;
  const tickFont = isCompact ? 7.5 : 9;
  const showPointDots = n <= 60;

  for (let c = 0; c < comps.length; c++) {
    const comp = comps[c];
    const py0 = panelRect.y + headerH + c * (subH + gap);
    const vals = stl.points.map((pt) => pt[comp.key]);
    if (comp.zeroLine) vals.push(0);
    const [yMin, yMax] = extentOf(vals, 0.1);
    const obsYScale =
      comp.key === "observed"
        ? createStyledYScale([yMin, yMax], py0 + subH, py0, spec.styling)
        : null;
    const spanY = Math.max(1e-9, yMax - yMin);
    const scaleY = (v: number): number =>
      obsYScale
        ? safeNum(obsYScale.scale(v), py0 + subH * 0.5)
        : safeNum(py0 + (1 - (v - yMin) / spanY) * subH, py0 + subH * 0.5);

    const subG = elSvg("g", { class: `ggbi-stl-panel ggbi-stl-${comp.key}` });
    subG.appendChild(
      elSvg("rect", {
        x: chartX,
        y: py0,
        width: chartW,
        height: subH,
        fill: "none",
        stroke: isHC ? (highContrast?.foreground ?? "#FFFFFF") : theme.gridMajor,
        "stroke-width": 0.8
      })
    );

    // Strip label inside top-left
    subG.appendChild(
      elSvg(
        "text",
        {
          class: "ggbi-stl-panel-title",
          x: chartX + 4,
          y: py0 + (isCompact ? 8.5 : 10.5),
          fill: comp.color,
          "font-family": theme.fontFamily,
          "font-size": isCompact ? 7.5 : 9,
          "font-weight": "700"
        },
        comp.name
      )
    );
    visibleLabelCount += 1;

    // Compact Y ticks (formatted with columnFormats?.y on Observed panel)
    if (obsYScale) {
      const obsTicks = buildNumericTicks(obsYScale, subH, 1, ctx.columnFormats?.y);
      for (const t of obsTicks) {
        subG.appendChild(
          elSvg(
            "text",
            {
              x: chartX - 4,
              y: safeNum(Math.max(py0 + tickFont, Math.min(py0 + subH - 1, t.pos + tickFont * 0.34))),
              fill: theme.textSecondary,
              "font-family": theme.fontFamily,
              "font-size": tickFont,
              "text-anchor": "end"
            },
            t.label
          )
        );
      }
    } else {
      subG.appendChild(
        elSvg(
          "text",
          {
            x: chartX - 4,
            y: py0 + tickFont,
            fill: theme.textSecondary,
            "font-family": theme.fontFamily,
            "font-size": tickFont,
            "text-anchor": "end"
          },
          formatNum(yMax, 1)
        )
      );
      subG.appendChild(
        elSvg(
          "text",
          {
            x: chartX - 4,
            y: py0 + subH - 1,
            fill: theme.textSecondary,
            "font-family": theme.fontFamily,
            "font-size": tickFont,
            "text-anchor": "end"
          },
          formatNum(yMin, 1)
        )
      );
    }

    if (comp.zeroLine) {
      const zy = scaleY(0);
      subG.appendChild(
        elSvg("line", {
          class: "ggbi-stl-zero-line",
          x1: chartX,
          y1: zy.toFixed(2),
          x2: chartX + chartW,
          y2: zy.toFixed(2),
          stroke: theme.textMuted,
          "stroke-width": 0.9,
          "stroke-dasharray": "3,3"
        })
      );
    }

    if (comp.bars) {
      const zy = scaleY(0);
      for (let i = 0; i < n; i++) {
        const pt = stl.points[i];
        const px = scaleX(i);
        const py = scaleY(pt.remainder);
        const stem = elSvg("line", {
          class: "ggbi-stl-remainder-stem",
          x1: px.toFixed(2),
          y1: zy.toFixed(2),
          x2: px.toFixed(2),
          y2: py.toFixed(2),
          stroke: comp.color,
          "stroke-width": Math.max(1.2, Math.min(3.5, (chartW / n) * 0.35)),
          "stroke-linecap": "round"
        });
        const refRow = validRows[i].row;
        attachMarkInteractivity(stem, {
          rowIndex: refRow.rowIndex,
          ariaLabel: `Remainder at ${pt.label}: ${formatNum(pt.remainder, 3)}`,
          selectionId: refRow.selectionId,
          tooltip: {
            items: [
              { displayName: columnLabels.x ?? "Time", value: pt.label },
              { displayName: "Observed", value: formatNum(pt.observed, 3) },
              { displayName: "Trend", value: formatNum(pt.trend, 3) },
              { displayName: "Seasonal", value: formatNum(pt.seasonal, 3) },
              { displayName: "Remainder", value: formatNum(pt.remainder, 3) }
            ],
            selectionId: refRow.selectionId
          },
          callbacks,
          theme,
          highContrast,
          baseOpacity: 0.9
        });
        subG.appendChild(stem);
        markCount += 1;
      }
    } else {
      const pathPts = stl.points.map((pt, i) => ({ x: scaleX(i), y: scaleY(pt[comp.key]) }));
      subG.appendChild(
        elSvg("path", {
          class: `ggbi-stl-line ggbi-stl-line-${comp.key}`,
          d: buildLinePath(pathPts),
          fill: "none",
          stroke: comp.color,
          "stroke-width": isCompact ? 1.4 : 1.9,
          "stroke-linejoin": "round",
          "stroke-linecap": "round"
        })
      );
      markCount += 1;

      if (showPointDots) {
        for (let i = 0; i < n; i++) {
          const pt = stl.points[i];
          const refRow = validRows[i].row;
          const dot = elSvg("circle", {
            class: "ggbi-stl-point",
            cx: pathPts[i].x.toFixed(2),
            cy: pathPts[i].y.toFixed(2),
            r: isCompact ? 1.6 : 2.3,
            fill: comp.color
          });
          attachMarkInteractivity(dot, {
            rowIndex: refRow.rowIndex,
            ariaLabel: `${comp.name} at ${pt.label}: ${formatNum(pt[comp.key], 3)}`,
            selectionId: refRow.selectionId,
            tooltip: {
              items: [
                { displayName: columnLabels.x ?? "Time", value: pt.label },
                { displayName: comp.name, value: formatNum(pt[comp.key], 3) },
                { displayName: "Observed", value: formatNum(pt.observed, 3) },
                { displayName: "Trend", value: formatNum(pt.trend, 3) },
                { displayName: "Seasonal", value: formatNum(pt.seasonal, 3) },
                { displayName: "Remainder", value: formatNum(pt.remainder, 3) }
              ],
              selectionId: refRow.selectionId
            },
            callbacks,
            theme,
            highContrast,
            baseOpacity: 0.78
          });
          subG.appendChild(dot);
          markCount += 1;
        }
      }
    }

    // Shared X-axis labels on bottom panel
    if (c === comps.length - 1) {
      const tickCount = Math.min(n, isCompact ? 4 : 8);
      const step = tickCount <= 1 ? 1 : (n - 1) / (tickCount - 1);
      const seenIdx = new Set<number>();
      for (let t = 0; t < tickCount; t++) {
        const idx = Math.min(n - 1, Math.round(t * step));
        if (seenIdx.has(idx)) continue;
        seenIdx.add(idx);
        const lx = scaleX(idx);
        subG.appendChild(
          elSvg(
            "text",
            {
              x: lx.toFixed(2),
              y: py0 + subH + tickFont + 6,
              fill: theme.textSecondary,
              "font-family": theme.fontFamily,
              "font-size": tickFont,
              "text-anchor": t === 0 ? "start" : t === tickCount - 1 ? "end" : "middle"
            },
            truncateLabel(stl.points[idx].label, isCompact ? 8 : 12)
          )
        );
      }
    }

    panelGroup.appendChild(subG);
  }

  // Custom reference lines on the Observed (top) sub-panel
  const obsVals = stl.points.map((pt) => pt.observed);
  const [obsMin, obsMax] = extentOf(obsVals, 0.1);
  const obsRect = { x: chartX, y: panelRect.y + headerH, width: chartW, height: subH };
  const obsRefScale = createStyledYScale([obsMin, obsMax], obsRect.y + obsRect.height, obsRect.y, spec.styling);
  drawCustomReferenceLines(
    panelGroup,
    obsRect,
    theme,
    spec.styling,
    {
      xScale: (v) => scaleX(v),
      yScale: (v) => obsRefScale.scale(v)
    },
    highContrast
  );

  // Horizontal brush over observed time window
  attachHorizontalBrush(
    panelGroup,
    obsRect,
    stl.points.map((_, i) => ({ x: scaleX(i), selectionId: validRows[i].row.selectionId })),
    callbacks,
    spec.analytics?.enableBrushLasso !== false
  );

  return { renderMode: "svg", markCount, visibleLabelCount };
}
