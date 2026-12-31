import {
  DEFAULT_GG_FINANCE_V5_CONFIG,
  createLinearScale,
  type GGDataRow,
  type GGPanelRect
} from "@ggbi/core";
import { computeCandlestickBollinger, type OhlcInputRow } from "@ggbi/finance";
import {
  attachMarkInteractivity,
  buildAreaPath,
  buildLinePath,
  buildNumericTicks,
  createStyledYScale,
  drawAxesAndGrid,
  drawCustomReferenceLines,
  elSvg,
  extentOf,
  formatNum,
  getStatusPalette,
  safeNum,
  truncateLabel,
  type AxisTick
} from "./svgHelpers";
import type { PanelRenderContext, PanelRenderResult } from "./types";

function drawEmpty(
  ctx: PanelRenderContext<unknown>,
  message: string
): PanelRenderResult {
  const { panelGroup, panelRect, theme } = ctx;
  const isCompact = panelRect.width < 320 || panelRect.height < 160;
  drawAxesAndGrid(panelGroup, panelRect, theme, {
    xTitle: "Period",
    yTitle: "Price"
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

function formatRowLabel(row: GGDataRow<unknown>, idx: number): string {
  if (row.x instanceof Date && Number.isFinite(row.x.getTime())) {
    return row.x.toISOString().slice(0, 10);
  }
  if (row.x !== null && row.x !== undefined && String(row.x).trim() !== "") {
    return String(row.x).trim();
  }
  if (row.label !== null && row.label !== undefined && String(row.label).trim() !== "") {
    return String(row.label).trim();
  }
  return String(idx + 1);
}

export function renderCandlestickBollinger<TSelectionId>(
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

  const finCfg = spec.financeV5 ?? DEFAULT_GG_FINANCE_V5_CONFIG;
  const bollingerWindow =
    typeof finCfg.bollingerWindow === "number" && Number.isFinite(finCfg.bollingerWindow)
      ? Math.max(2, Math.floor(finCfg.bollingerWindow))
      : 20;
  const bollingerK =
    typeof finCfg.bollingerK === "number" && Number.isFinite(finCfg.bollingerK) && finCfg.bollingerK >= 0
      ? finCfg.bollingerK
      : 2;

  const isCompact = panelRect.width < 320 || panelRect.height < 160;
  const hc = Boolean(highContrast?.isHighContrast);
  const status = getStatusPalette(theme, highContrast);

  const validRows: GGDataRow<TSelectionId>[] = [];
  const ohlcInputs: OhlcInputRow[] = [];

  for (let i = 0; i < rows.length; i++) {
    const row = rows[i];
    if (typeof row.y !== "number" || !Number.isFinite(row.y)) {
      continue;
    }
    const open =
      typeof row.y2 === "number" && Number.isFinite(row.y2)
        ? row.y2
        : extractNumericExtra(row as GGDataRow<unknown>, /^open$/i);
    const high = extractNumericExtra(row as GGDataRow<unknown>, /^high$/i);
    const low = extractNumericExtra(row as GGDataRow<unknown>, /^low$/i);
    const volume =
      typeof row.size === "number" && Number.isFinite(row.size) && row.size >= 0
        ? row.size
        : extractNumericExtra(row as GGDataRow<unknown>, /^vol(ume)?$/i);

    validRows.push(row);
    ohlcInputs.push({
      label: formatRowLabel(row as GGDataRow<unknown>, i),
      open,
      high,
      low,
      close: row.y,
      volume
    });
  }

  if (ohlcInputs.length === 0) {
    return drawEmpty(
      ctx as PanelRenderContext<unknown>,
      "Bind Period (X), Close (Y), optional Open (Y2), Volume (Size)"
    );
  }

  const result = computeCandlestickBollinger(ohlcInputs, {
    window: bollingerWindow,
    k: bollingerK,
    rsiPeriod: 14
  });
  const bars = result.bars;
  const n = bars.length;

  // Dual-panel split: Price (top ~70%) + RSI-14 (bottom ~25%)
  const showRsiPanel = panelRect.height >= 110;
  const gap = showRsiPanel ? (isCompact ? 10 : 18) : 0;
  const badgeH = isCompact ? 14 : 18;
  const innerTop = panelRect.y + badgeH;
  const usableH = Math.max(40, panelRect.height - badgeH);
  const priceH = showRsiPanel ? Math.max(28, Math.floor((usableH - gap) * 0.72)) : usableH;
  const rsiH = showRsiPanel ? Math.max(20, usableH - gap - priceH) : 0;

  const priceRect: GGPanelRect = {
    x: panelRect.x,
    y: innerTop,
    width: Math.max(20, panelRect.width),
    height: priceH
  };
  const rsiRect: GGPanelRect = {
    x: panelRect.x,
    y: innerTop + priceH + gap,
    width: Math.max(20, panelRect.width),
    height: rsiH
  };

  const priceClipId = `${clipId}-cb-price`;
  const rsiClipId = `${clipId}-cb-rsi`;
  appendClipPath(defs, priceClipId, priceRect);
  if (showRsiPanel) {
    appendClipPath(defs, rsiClipId, rsiRect);
  }

  // Price domain covers OHLC + Bollinger Bands
  const priceValues: number[] = [];
  let hasVolume = false;
  for (let i = 0; i < n; i++) {
    const b = bars[i];
    priceValues.push(b.low, b.high);
    if (b.upper !== null) priceValues.push(b.upper);
    if (b.lower !== null) priceValues.push(b.lower);
    if (b.volume !== null && b.volume > 0) hasVolume = true;
  }
  const [pMinRaw, pMaxRaw] = extentOf(priceValues, 0.08);
  const pSpan = Math.max(1e-9, pMaxRaw - pMinRaw);
  const pMin = hasVolume ? pMinRaw - pSpan * 0.18 : pMinRaw;
  const pMax = pMaxRaw;

  const xPad = Math.max(0.6, n === 1 ? 0.5 : 0.6);
  const xScale = createLinearScale([-xPad, Math.max(0.6, n - 1 + xPad)], [
    priceRect.x,
    priceRect.x + priceRect.width
  ]);
  const priceYScale = createStyledYScale([pMin, pMax], priceRect.y + priceRect.height, priceRect.y, spec.styling);

  const maxTicks = isCompact ? 3 : Math.max(3, Math.min(8, Math.floor(priceRect.width / 82)));
  const xStep = Math.max(1, Math.ceil(n / maxTicks));
  const xTicks: AxisTick[] = [];
  for (let i = 0; i < n; i += xStep) {
    const px = safeNum(xScale.scale(i));
    xTicks.push({ pos: px, label: bars[i].label });
  }
  if (n > 1 && xTicks.length > 0 && xTicks[xTicks.length - 1].label !== bars[n - 1].label) {
    const lastPos = safeNum(xScale.scale(n - 1));
    if (lastPos - xTicks[xTicks.length - 1].pos >= (isCompact ? 36 : 52)) {
      xTicks.push({ pos: lastPos, label: bars[n - 1].label });
    }
  }

  // Draw axes for Price panel
  drawAxesAndGrid(panelGroup, priceRect, theme, {
    xTicks: showRsiPanel ? [] : xTicks,
    yTicks: buildNumericTicks(priceYScale, priceRect.height, 2, ctx.columnFormats?.y),
    xTitle: showRsiPanel ? undefined : (columnLabels.x ?? "Period"),
    yTitle: isCompact ? undefined : (columnLabels.y ?? "Price"),
    showXAxis: !showRsiPanel,
    showXGrid: true,
    showYGrid: true
  });

  // Colors (High Contrast & Okabe-Ito colorblind-safe)
  const bullColor = hc
    ? (highContrast?.good ?? highContrast?.foreground ?? "#FFFFFF")
    : "#009E73";
  const bearColor = hc
    ? (highContrast?.bad ?? highContrast?.foreground ?? "#FFFFFF")
    : "#D55E00";
  const dojiColor = hc ? (highContrast?.foreground ?? "#FFFFFF") : theme.textSecondary;
  const smaColor = hc ? (highContrast?.foreground ?? "#FFFFFF") : status.accent;
  const bandStroke = hc
    ? (highContrast?.foregroundNeutralSecondary ?? highContrast?.foreground ?? "#FFFFFF")
    : theme.isDark
      ? "#60A5FA"
      : "#2563EB";
  const bandFill = hc ? "none" : theme.isDark ? "rgba(96, 165, 250, 0.14)" : "rgba(37, 99, 235, 0.11)";
  const volColor = hc
    ? (highContrast?.foregroundNeutralSecondary ?? highContrast?.foreground ?? "#CCCCCC")
    : theme.isDark
      ? "rgba(148, 163, 184, 0.28)"
      : "rgba(100, 116, 139, 0.24)";

  const pricePlot = elSvg("g", {
    class: "ggbi-candlestick-price-layer",
    "clip-path": `url(#${priceClipId})`
  });

  const barSpacing = n > 1 ? priceRect.width / (n + xPad * 2) : Math.min(28, priceRect.width * 0.35);
  const candleW = Math.max(2, Math.min(22, barSpacing * 0.68));

  // 1. Optional Volume Bars at bottom of price panel
  if (hasVolume && result.summary.maxVolume > 0) {
    const volMaxH = priceRect.height * 0.2;
    const volScale = createLinearScale([0, result.summary.maxVolume], [0, volMaxH]);
    const baseVolY = priceRect.y + priceRect.height;
    const volGroup = elSvg("g", { class: "ggbi-volume-bars" });
    for (let i = 0; i < n; i++) {
      const b = bars[i];
      if (b.volume === null || b.volume <= 0) continue;
      const cx = safeNum(xScale.scale(i));
      const h = Math.max(1, safeNum(volScale.scale(b.volume)));
      volGroup.appendChild(
        elSvg("rect", {
          class: "ggbi-volume-bar",
          x: safeNum(cx - candleW * 0.5),
          y: safeNum(baseVolY - h),
          width: safeNum(candleW),
          height: safeNum(h),
          fill: volColor
        })
      );
    }
    pricePlot.appendChild(volGroup);
  }

  // 2. Shaded Bollinger Band ribbon + upper/lower/SMA lines
  const upperPts: Array<{ x: number; y: number }> = [];
  const lowerPts: Array<{ x: number; y: number }> = [];
  const smaPts: Array<{ x: number; y: number }> = [];

  for (let i = 0; i < n; i++) {
    const b = bars[i];
    const px = safeNum(xScale.scale(i));
    if (b.upper !== null && b.lower !== null && b.sma !== null) {
      upperPts.push({ x: px, y: safeNum(priceYScale.scale(b.upper)) });
      lowerPts.push({ x: px, y: safeNum(priceYScale.scale(b.lower)) });
      smaPts.push({ x: px, y: safeNum(priceYScale.scale(b.sma)) });
    }
  }

  if (upperPts.length >= 2) {
    const ribbonD = buildAreaPath(upperPts, lowerPts);
    if (ribbonD) {
      pricePlot.appendChild(
        elSvg("path", {
          class: "ggbi-bollinger-ribbon",
          d: ribbonD,
          fill: bandFill,
          stroke: "none"
        })
      );
    }
    pricePlot.appendChild(
      elSvg("path", {
        class: "ggbi-bollinger-upper",
        d: buildLinePath(upperPts),
        fill: "none",
        stroke: bandStroke,
        "stroke-width": 1,
        "stroke-dasharray": hc ? "4,2" : "3,2",
        opacity: 0.78
      })
    );
    pricePlot.appendChild(
      elSvg("path", {
        class: "ggbi-bollinger-lower",
        d: buildLinePath(lowerPts),
        fill: "none",
        stroke: bandStroke,
        "stroke-width": 1,
        "stroke-dasharray": hc ? "4,2" : "3,2",
        opacity: 0.78
      })
    );
    pricePlot.appendChild(
      elSvg("path", {
        class: "ggbi-bollinger-sma",
        d: buildLinePath(smaPts),
        fill: "none",
        stroke: smaColor,
        "stroke-width": isCompact ? 1.3 : 1.7
      })
    );
  }

  // 3. Candlesticks (wicks + bodies)
  let markCount = 0;
  for (let i = 0; i < n; i++) {
    const b = bars[i];
    const row = validRows[i];
    const cx = safeNum(xScale.scale(i));
    const yHigh = safeNum(priceYScale.scale(b.high));
    const yLow = safeNum(priceYScale.scale(b.low));
    const yOpen = safeNum(priceYScale.scale(b.open));
    const yClose = safeNum(priceYScale.scale(b.close));

    const bodyTop = Math.min(yOpen, yClose);
    const bodyHeight = Math.max(1.5, Math.abs(yClose - yOpen));
    const color =
      b.direction === "bullish" ? bullColor : b.direction === "bearish" ? bearColor : dojiColor;

    // High-low wick
    pricePlot.appendChild(
      elSvg("line", {
        class: "ggbi-candle-wick",
        x1: cx,
        y1: yHigh,
        x2: cx,
        y2: yLow,
        stroke: color,
        "stroke-width": Math.max(1, Math.min(2, candleW * 0.16))
      })
    );

    // Body rect (interactive mark)
    const body = elSvg("rect", {
      class: `ggbi-candle-body ggbi-candle-${b.direction}`,
      x: safeNum(cx - candleW * 0.5),
      y: safeNum(bodyTop),
      width: safeNum(candleW),
      height: safeNum(bodyHeight),
      rx: 1,
      fill: b.direction === "bullish" && hc ? "none" : color,
      stroke: color,
      "stroke-width": b.direction === "doji" ? 1.5 : 1
    });

    const tooltipItems = [
      { displayName: columnLabels.x ?? "Period", value: b.label },
      { displayName: "Open", value: formatNum(b.open, 2) },
      { displayName: "High", value: formatNum(b.high, 2) },
      { displayName: "Low", value: formatNum(b.low, 2) },
      { displayName: "Close", value: formatNum(b.close, 2) },
      { displayName: "Direction", value: b.direction }
    ];
    if (b.volume !== null) {
      tooltipItems.push({ displayName: "Volume", value: formatNum(b.volume, 0) });
    }
    if (b.sma !== null) {
      tooltipItems.push({ displayName: `SMA(${result.window})`, value: formatNum(b.sma, 2) });
      tooltipItems.push({ displayName: "Upper BB", value: formatNum(b.upper, 2) });
      tooltipItems.push({ displayName: "Lower BB", value: formatNum(b.lower, 2) });
    }
    if (b.rsi14 !== null) {
      tooltipItems.push({ displayName: "RSI-14", value: formatNum(b.rsi14, 1) });
    }

    attachMarkInteractivity(body, {
      rowIndex: i,
      ariaLabel: `${b.label}: Open ${formatNum(b.open, 2)}, Close ${formatNum(b.close, 2)}, ${b.direction}`,
      selectionId: row.selectionId,
      tooltip: { items: tooltipItems, selectionId: row.selectionId },
      callbacks,
      theme,
      highContrast,
      baseOpacity: 0.92
    });
    pricePlot.appendChild(body);
    markCount++;
  }

  panelGroup.appendChild(pricePlot);

  // Custom reference lines on main price panel
  drawCustomReferenceLines(
    panelGroup,
    priceRect,
    theme,
    spec.styling,
    { xScale: (v) => xScale.scale(v), yScale: (v) => priceYScale.scale(v) },
    highContrast
  );

  // 4. Bottom RSI-14 Sub-panel
  let visibleLabelCount = 0;
  if (showRsiPanel) {
    const rsiYScale = createLinearScale([0, 100], [rsiRect.y + rsiRect.height, rsiRect.y]);
    const rsiTicks: AxisTick[] = isCompact
      ? [
          { pos: safeNum(rsiYScale.scale(30)), label: "30" },
          { pos: safeNum(rsiYScale.scale(70)), label: "70" }
        ]
      : [
          { pos: safeNum(rsiYScale.scale(0)), label: "0" },
          { pos: safeNum(rsiYScale.scale(30)), label: "30" },
          { pos: safeNum(rsiYScale.scale(70)), label: "70" },
          { pos: safeNum(rsiYScale.scale(100)), label: "100" }
        ];

    drawAxesAndGrid(panelGroup, rsiRect, theme, {
      xTicks,
      yTicks: rsiTicks,
      xTitle: columnLabels.x ?? "Period",
      yTitle: isCompact ? undefined : "RSI-14",
      showXAxis: true,
      showYAxis: true,
      showXGrid: false,
      showYGrid: false
    });

    const rsiPlot = elSvg("g", {
      class: "ggbi-rsi-layer",
      "clip-path": `url(#${rsiClipId})`
    });

    const y70 = safeNum(rsiYScale.scale(70));
    const y50 = safeNum(rsiYScale.scale(50));
    const y30 = safeNum(rsiYScale.scale(30));

    // Overbought / Oversold shaded zone & dashed lines
    if (!hc) {
      rsiPlot.appendChild(
        elSvg("rect", {
          class: "ggbi-rsi-zone",
          x: safeNum(rsiRect.x),
          y: safeNum(y70),
          width: safeNum(rsiRect.width),
          height: Math.max(0, safeNum(y30 - y70)),
          fill: theme.isDark ? "rgba(148,163,184,0.08)" : "rgba(100,116,139,0.07)"
        })
      );
    }

    const overboughtColor = hc ? (highContrast?.bad ?? highContrast?.foreground ?? "#FFFFFF") : bearColor;
    const oversoldColor = hc ? (highContrast?.good ?? highContrast?.foreground ?? "#FFFFFF") : bullColor;

    rsiPlot.appendChild(
      elSvg("line", {
        class: "ggbi-rsi-overbought",
        x1: safeNum(rsiRect.x),
        y1: y70,
        x2: safeNum(rsiRect.x + rsiRect.width),
        y2: y70,
        stroke: overboughtColor,
        "stroke-width": 1,
        "stroke-dasharray": "4,3"
      })
    );
    rsiPlot.appendChild(
      elSvg("line", {
        class: "ggbi-rsi-midline",
        x1: safeNum(rsiRect.x),
        y1: y50,
        x2: safeNum(rsiRect.x + rsiRect.width),
        y2: y50,
        stroke: theme.textMuted,
        "stroke-width": 0.7,
        "stroke-dasharray": "2,3",
        opacity: 0.55
      })
    );
    rsiPlot.appendChild(
      elSvg("line", {
        class: "ggbi-rsi-oversold",
        x1: safeNum(rsiRect.x),
        y1: y30,
        x2: safeNum(rsiRect.x + rsiRect.width),
        y2: y30,
        stroke: oversoldColor,
        "stroke-width": 1,
        "stroke-dasharray": "4,3"
      })
    );

    const rsiPts: Array<{ x: number; y: number }> = [];
    for (let i = 0; i < n; i++) {
      const b = bars[i];
      if (b.rsi14 !== null) {
        rsiPts.push({
          x: safeNum(xScale.scale(i)),
          y: safeNum(rsiYScale.scale(b.rsi14))
        });
      }
    }
    const rsiColor = hc ? (highContrast?.hyperlink ?? highContrast?.foreground ?? "#FFFF00") : "#CC79A7";
    if (rsiPts.length >= 2) {
      rsiPlot.appendChild(
        elSvg("path", {
          class: "ggbi-rsi-line",
          d: buildLinePath(rsiPts),
          fill: "none",
          stroke: rsiColor,
          "stroke-width": isCompact ? 1.2 : 1.6
        })
      );
    } else if (rsiPts.length === 1) {
      rsiPlot.appendChild(
        elSvg("circle", {
          class: "ggbi-rsi-point",
          cx: rsiPts[0].x,
          cy: rsiPts[0].y,
          r: 2.5,
          fill: rsiColor
        })
      );
    } else if (!isCompact) {
      rsiPlot.appendChild(
        elSvg(
          "text",
          {
            class: "ggbi-rsi-empty",
            x: safeNum(rsiRect.x + rsiRect.width * 0.5),
            y: safeNum(rsiRect.y + rsiRect.height * 0.5 + 3),
            fill: theme.textMuted,
            "font-family": theme.fontFamily,
            "font-size": 8.5,
            "text-anchor": "middle"
          },
          "RSI-14 requires ≥15 bars"
        )
      );
    }

    if (!isCompact) {
      panelGroup.appendChild(
        elSvg(
          "text",
          {
            class: "ggbi-rsi-label",
            x: safeNum(rsiRect.x + 6),
            y: safeNum(rsiRect.y + 10),
            fill: theme.textSecondary,
            "font-family": theme.fontFamily,
            "font-size": 8.5,
            "font-weight": "600"
          },
          "RSI(14)"
        )
      );
      visibleLabelCount++;
    }

    panelGroup.appendChild(rsiPlot);
  }

  // 5. Summary Badge (Close, RSI, Return %)
  const ret = result.summary.periodReturnPct;
  const retStr = ret === null ? "—" : `${ret >= 0 ? "+" : ""}${formatNum(ret, 1)}%`;
  const rsiStr = result.summary.lastRsi === null ? "—" : formatNum(result.summary.lastRsi, 1);
  const badgeText = isCompact
    ? `Close ${formatNum(result.summary.lastClose, 1)} | ${retStr}`
    : `Close: ${formatNum(result.summary.lastClose, 2)}  ·  RSI: ${rsiStr}  ·  Return: ${retStr}  ·  BB(${result.window}, ${formatNum(result.k, 1)})`;

  panelGroup.appendChild(
    elSvg(
      "text",
      {
        class: "ggbi-summary-badge",
        x: safeNum(panelRect.x + panelRect.width - 10),
        y: safeNum(panelRect.y + (isCompact ? 9 : 11)),
        fill: theme.textPrimary,
        "font-family": theme.fontFamily,
        "font-size": isCompact ? 8 : Math.min(10.5, theme.fontSizeLabel),
        "font-weight": "600",
        "text-anchor": "end"
      },
      truncateLabel(badgeText, isCompact ? 34 : 84)
    )
  );
  visibleLabelCount++;

  return {
    renderMode: "svg",
    markCount,
    visibleLabelCount
  };
}
