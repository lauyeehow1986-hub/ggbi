import { createLinearScale, type GGDataRow } from "@ggbi/core";
import { computeEpiCurveRt, type EpiInputRow, type EpiRtPoint } from "@ggbi/clinical";
import {
  attachMarkInteractivity,
  buildAreaPath,
  buildLinePath,
  buildNumericTicks,
  createStyledYScale,
  drawAxesAndGrid,
  drawCustomReferenceLines,
  elSvg,
  formatNum,
  formatPbiValue,
  safeNum,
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

export function renderEpiCurveRt<TSelectionId>(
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

  const xTitle = columnLabels.x ?? "Date / Day";
  const yTitle = columnLabels.y ?? "Daily Cases";

  const inputs: EpiInputRow[] = [];
  const repRowByDay = new Map<string, { row: GGDataRow<TSelectionId>; rowIndex: number }>();

  for (let i = 0; i < rows.length; i++) {
    const row = rows[i];
    if (row.x === null || row.x === undefined) continue;
    const dayLabel =
      row.x instanceof Date ? row.x.toISOString().slice(0, 10) : String(row.x).trim();
    const cases = typeof row.y === "number" ? row.y : Number(row.y);
    if (!dayLabel || !Number.isFinite(cases) || cases < 0) continue;
    inputs.push({ dayLabel, cases });
    if (!repRowByDay.has(dayLabel)) {
      repRowByDay.set(dayLabel, { row, rowIndex: i });
    }
  }

  const rtWindowDays = spec.esgOpsV8?.rtWindowDays ?? 7;
  const result = computeEpiCurveRt(inputs, rtWindowDays);
  if (!result || result.points.length === 0) {
    return renderEmpty(
      ctx as PanelRenderContext<unknown>,
      xTitle,
      yTitle,
      "Bind X (date/day label) and Y (case count ≥ 0)"
    );
  }

  const hc = Boolean(highContrast?.isHighContrast);
  const isCompact = panelRect.width < 320 || panelRect.height < 210;
  const headerH = isCompact ? 18 : 22;
  const availH = Math.max(60, panelRect.height - headerH);
  const topH = Math.max(26, availH * 0.52);
  const gapH = Math.max(10, Math.min(20, availH * 0.1));
  const botH = Math.max(24, availH - topH - gapH);

  const topRect = {
    x: safeNum(panelRect.x),
    y: safeNum(panelRect.y + headerH),
    width: Math.max(40, safeNum(panelRect.width)),
    height: safeNum(topH)
  };
  const botRect = {
    x: safeNum(panelRect.x),
    y: safeNum(panelRect.y + headerH + topH + gapH),
    width: Math.max(40, safeNum(panelRect.width)),
    height: safeNum(botH)
  };

  // Top header badge
  const latestRtStr =
    result.latestRt !== null
      ? `${formatNum(result.latestRt, 2)} [${formatNum(result.latestRtLower, 2)}–${formatNum(result.latestRtUpper, 2)}]`
      : "—";
  const badgeText = isCompact
    ? `Total: ${formatNum(result.totalCases, 0)} | Rt: ${result.latestRt !== null ? formatNum(result.latestRt, 2) : "—"}`
    : `Total: ${formatNum(result.totalCases, 0)} | Peak: ${formatNum(result.peakCases, 0)} | Latest Rt: ${latestRtStr}`;
  const badgeFont = isCompact ? 8 : 9.5;
  const badgeW = Math.min(panelRect.width - 4, Math.max(110, badgeText.length * badgeFont * 0.56 + 16));
  const badgeH = isCompact ? 14 : 18;
  const badgeX = panelRect.x + panelRect.width - badgeW;
  const badgeY = panelRect.y + 1;

  const rtAboveOne = result.latestRt !== null && result.latestRt > 1;
  panelGroup.appendChild(
    elSvg("rect", {
      class: "ggbi-epi-badge-bg",
      x: safeNum(badgeX),
      y: safeNum(badgeY),
      width: safeNum(badgeW),
      height: safeNum(badgeH),
      rx: 9,
      fill: hc
        ? (highContrast?.background ?? theme.panelBackground)
        : rtAboveOne
          ? (theme.isDark ? "rgba(234, 88, 12, 0.28)" : "#FFEDD5")
          : (theme.isDark ? "#1E293B" : "#F1F5F9"),
      stroke: hc
        ? (highContrast?.foreground ?? theme.axisLine)
        : rtAboveOne
          ? "#EA580C"
          : theme.panelBorder,
      "stroke-width": 1
    })
  );
  panelGroup.appendChild(
    elSvg(
      "text",
      {
        class: "ggbi-epi-badge-text",
        x: safeNum(badgeX + badgeW * 0.5),
        y: safeNum(badgeY + badgeH * 0.72),
        fill: hc
          ? (highContrast?.foreground ?? theme.textPrimary)
          : rtAboveOne
            ? (theme.isDark ? "#FDBA74" : "#9A3412")
            : theme.textPrimary,
        "font-family": theme.fontFamily,
        "font-size": badgeFont,
        "font-weight": "600",
        "text-anchor": "middle"
      },
      badgeText
    )
  );

  if (panelRect.width >= 380 && badgeX - panelRect.x > 110) {
    panelGroup.appendChild(
      elSvg(
        "text",
        {
          class: "ggbi-epi-panel-label",
          x: safeNum(panelRect.x),
          y: safeNum(badgeY + badgeH * 0.72),
          fill: theme.textSecondary,
          "font-family": theme.fontFamily,
          "font-size": 9.5,
          "font-weight": "600"
        },
        `Incidence & Cori Rₜ (${result.windowDays}d window)`
      )
    );
  }

  // Synchronized X scale across bar centers
  const n = result.points.length;
  const xStep = topRect.width / Math.max(1, n);
  const centerX = (idx: number): number => topRect.x + (idx + 0.5) * xStep;

  // Smart X tick thinning shared across both panels
  const maxXTicks = Math.max(2, Math.min(8, Math.floor(topRect.width / 66)));
  const tickStep = Math.max(1, Math.ceil(n / maxXTicks));
  const xTicks: AxisTick[] = [];
  for (let i = 0; i < n; i += tickStep) {
    xTicks.push({
      pos: centerX(i),
      label: truncateLabel(result.points[i].dayLabel, 12)
    });
  }
  if (n > 1 && (n - 1) % tickStep !== 0) {
    const lastPos = centerX(n - 1);
    if (xTicks.length === 0 || lastPos - xTicks[xTicks.length - 1].pos >= 42) {
      xTicks.push({
        pos: lastPos,
        label: truncateLabel(result.points[n - 1].dayLabel, 12)
      });
    }
  }

  // TOP PANEL: Daily Incidence bars
  const maxCases = Math.max(1, result.peakCases);
  const yScaleTop = createStyledYScale(
    [0, maxCases * 1.12],
    topRect.y + topRect.height,
    topRect.y,
    spec.styling
  );
  const yTicksTop = buildNumericTicks(yScaleTop, topRect.height, 0, columnFormats?.y);

  drawAxesAndGrid(panelGroup, topRect, theme, {
    xTicks: [],
    yTicks: yTicksTop,
    yTitle: isCompact ? "" : yTitle,
    showXAxis: true,
    showXGrid: false,
    showYGrid: true
  });

  // Synchronized vertical gridlines in top panel
  for (const tk of xTicks) {
    panelGroup.appendChild(
      elSvg("line", {
        class: "ggbi-grid-major",
        x1: safeNum(tk.pos),
        y1: safeNum(topRect.y),
        x2: safeNum(tk.pos),
        y2: safeNum(topRect.y + topRect.height),
        stroke: theme.gridMajor,
        "stroke-width": theme.gridMajorWidth
      })
    );
  }

  const barColor = hc
    ? (highContrast?.foreground ?? theme.accent)
    : theme.isDark
      ? "#38BDF8"
      : "#0284C7";
  const peakColor = hc
    ? (highContrast?.hyperlink ?? highContrast?.foreground ?? theme.accent)
    : theme.isDark
      ? "#60A5FA"
      : "#0369A1";
  const barW = Math.max(1.5, xStep * (n > 90 ? 0.88 : 0.72));
  const baselineY = topRect.y + topRect.height;

  const fmtCases = (v: number): string =>
    columnFormats?.y ? formatPbiValue(v, columnFormats.y, 0) : formatNum(v, 0);

  const barGroup = elSvg("g", { class: "ggbi-epi-bars" });
  let markCount = 0;

  for (let i = 0; i < n; i++) {
    const pt = result.points[i];
    const topY = Math.max(topRect.y, Math.min(baselineY, yScaleTop.scale(pt.cases)));
    const barH = Math.max(pt.cases > 0 ? 1 : 0, baselineY - topY);
    const bx = centerX(i) - barW * 0.5;
    const isPeak = pt.dayLabel === result.peakDay && pt.cases > 0;

    const rectEl = elSvg("rect", {
      class: "ggbi-epi-bar",
      x: safeNum(bx),
      y: safeNum(topY),
      width: safeNum(barW),
      height: safeNum(barH),
      rx: barW >= 6 ? 1.5 : 0,
      fill: isPeak ? peakColor : barColor
    });

    const rep = repRowByDay.get(pt.dayLabel);
    if (rep) {
      const tooltipItems = [
        { displayName: columnLabels.x ?? "Day", value: pt.dayLabel },
        { displayName: columnLabels.y ?? "Cases", value: fmtCases(pt.cases) }
      ];
      if (pt.rtMean !== null) {
        tooltipItems.push({
          displayName: "Instantaneous Rₜ",
          value: `${formatNum(pt.rtMean, 2)} (95% CrI: ${formatNum(pt.rtLower, 2)}–${formatNum(pt.rtUpper, 2)})`
        });
      }
      attachMarkInteractivity(rectEl, {
        rowIndex: rep.rowIndex,
        ariaLabel: `${pt.dayLabel}: ${fmtCases(pt.cases)} cases${pt.rtMean !== null ? `, Rt ${formatNum(pt.rtMean, 2)}` : ""}`,
        selectionId: rep.row.selectionId,
        tooltip: { items: tooltipItems, selectionId: rep.row.selectionId },
        callbacks,
        theme,
        highContrast,
        baseOpacity: isPeak ? 0.98 : 0.85
      });
    }

    barGroup.appendChild(rectEl);
    markCount++;
  }
  panelGroup.appendChild(barGroup);

  // BOTTOM PANEL: Instantaneous Rt (Cori 2013) + 95% CrI ribbon
  let maxMean = 1.5;
  let maxUpper = 1.8;
  for (const pt of result.points) {
    if (pt.rtMean !== null && Number.isFinite(pt.rtMean) && pt.rtMean > maxMean) {
      maxMean = pt.rtMean;
    }
    if (pt.rtUpper !== null && Number.isFinite(pt.rtUpper) && pt.rtUpper > maxUpper) {
      maxUpper = pt.rtUpper;
    }
  }
  // Guard against extreme early CrI spikes flattening the curve
  const autoYMax = Math.max(2.0, Math.min(maxUpper * 1.08, Math.max(3.5, maxMean * 2.2)));
  const yScaleBot = createLinearScale([0, autoYMax], [botRect.y + botRect.height, botRect.y]);
  const yTicksBot = buildNumericTicks(yScaleBot, botRect.height, 2);

  drawAxesAndGrid(panelGroup, botRect, theme, {
    xTicks,
    yTicks: yTicksBot,
    xTitle,
    yTitle: isCompact ? "Rₜ" : "Instant. Rₜ",
    showXGrid: true,
    showYGrid: true,
    rotateXLabels: true
  });

  // Partition valid Rt points into contiguous segments
  const segments: EpiRtPoint[][] = [];
  let currentSeg: EpiRtPoint[] = [];
  for (const pt of result.points) {
    if (pt.rtMean !== null && pt.rtLower !== null && pt.rtUpper !== null) {
      currentSeg.push(pt);
    } else if (currentSeg.length > 0) {
      segments.push(currentSeg);
      currentSeg = [];
    }
  }
  if (currentSeg.length > 0) {
    segments.push(currentSeg);
  }

  const rtLineColor = hc
    ? (highContrast?.foreground ?? theme.textPrimary)
    : theme.isDark
      ? "#A78BFA"
      : "#6D28D9";
  const rtThreshColor = hc
    ? (highContrast?.bad ?? highContrast?.foreground ?? theme.axisLine)
    : "#EA580C";

  const clampRtY = (v: number): number =>
    Math.max(botRect.y, Math.min(botRect.y + botRect.height, yScaleBot.scale(v)));

  const rtGroup = elSvg("g", { class: "ggbi-epi-rt-layer" });

  // Translucent 95% CrI ribbon
  for (const seg of segments) {
    if (seg.length < 2) continue;
    const upperPts = seg.map((p) => ({ x: centerX(p.index), y: clampRtY(p.rtUpper as number) }));
    const lowerPts = seg.map((p) => ({ x: centerX(p.index), y: clampRtY(p.rtLower as number) }));
    const areaD = buildAreaPath(upperPts, lowerPts);
    if (areaD) {
      rtGroup.appendChild(
        elSvg("path", {
          class: "ggbi-epi-cri-ribbon",
          d: areaD,
          fill: rtLineColor,
          opacity: hc ? 0.12 : 0.2,
          stroke: "none"
        })
      );
    }
  }

  // Dashed orange horizontal threshold line at Rt = 1.0
  const oneY = yScaleBot.scale(1.0);
  if (oneY >= botRect.y && oneY <= botRect.y + botRect.height) {
    rtGroup.appendChild(
      elSvg("line", {
        class: "ggbi-epi-rt-threshold",
        x1: safeNum(botRect.x),
        y1: safeNum(oneY),
        x2: safeNum(botRect.x + botRect.width),
        y2: safeNum(oneY),
        stroke: rtThreshColor,
        "stroke-width": 1.5,
        "stroke-dasharray": "5,3"
      })
    );
    const threshLbl = elSvg(
      "text",
      {
        class: "ggbi-epi-rt-threshold-label",
        x: safeNum(botRect.x + botRect.width - 4),
        y: safeNum(oneY - 4 < botRect.y + 9 ? oneY + 10 : oneY - 3),
        fill: rtThreshColor,
        stroke: theme.panelBackground,
        "stroke-width": 2.4,
        "font-family": theme.fontFamily,
        "font-size": isCompact ? 7.5 : 8.5,
        "font-weight": "700",
        "text-anchor": "end"
      },
      "Threshold (Rₜ = 1.0)"
    );
    threshLbl.style.paintOrder = "stroke fill";
    rtGroup.appendChild(threshLbl);
  }

  // Solid Rt mean line
  for (const seg of segments) {
    if (seg.length === 0) continue;
    if (seg.length >= 2) {
      const lineD = buildLinePath(
        seg.map((p) => ({ x: centerX(p.index), y: clampRtY(p.rtMean as number) }))
      );
      if (lineD) {
        rtGroup.appendChild(
          elSvg("path", {
            class: "ggbi-epi-rt-line",
            d: lineD,
            fill: "none",
            stroke: rtLineColor,
            "stroke-width": 2.1,
            "stroke-linejoin": "round",
            "stroke-linecap": "round"
          })
        );
      }
    }
  }

  // Interactive Rt dots (compact when dense)
  const showVisibleDots = n <= 65;
  for (const pt of result.points) {
    if (pt.rtMean === null) continue;
    const cx = centerX(pt.index);
    const cy = clampRtY(pt.rtMean);
    const dot = elSvg("circle", {
      class: "ggbi-epi-rt-dot",
      cx: safeNum(cx),
      cy: safeNum(cy),
      r: showVisibleDots ? 2.6 : 4,
      fill: showVisibleDots ? rtLineColor : "transparent",
      stroke: showVisibleDots ? theme.panelBackground : "none",
      "stroke-width": showVisibleDots ? 0.9 : 0
    });
    const rep = repRowByDay.get(pt.dayLabel);
    if (rep) {
      attachMarkInteractivity(dot, {
        rowIndex: rep.rowIndex,
        ariaLabel: `${pt.dayLabel}: Rt ${formatNum(pt.rtMean, 2)} [95% CrI ${formatNum(pt.rtLower, 2)}–${formatNum(pt.rtUpper, 2)}]`,
        selectionId: rep.row.selectionId,
        tooltip: {
          items: [
            { displayName: columnLabels.x ?? "Day", value: pt.dayLabel },
            { displayName: "Instantaneous Rₜ", value: formatNum(pt.rtMean, 2) },
            {
              displayName: "95% CrI",
              value: `${formatNum(pt.rtLower, 2)} – ${formatNum(pt.rtUpper, 2)}`
            },
            { displayName: columnLabels.y ?? "Cases", value: fmtCases(pt.cases) }
          ],
          selectionId: rep.row.selectionId
        },
        callbacks,
        theme,
        highContrast,
        baseOpacity: showVisibleDots ? 0.95 : 1,
        applyOpacity: showVisibleDots
      });
    }
    rtGroup.appendChild(dot);
    markCount++;
  }

  // User-configured reference lines on bottom panel
  drawCustomReferenceLines(
    rtGroup,
    botRect,
    theme,
    spec.styling,
    { yScale: (v) => yScaleBot.scale(v) },
    highContrast
  );

  panelGroup.appendChild(rtGroup);

  return {
    renderMode: "svg",
    markCount,
    visibleLabelCount: 0
  };
}
