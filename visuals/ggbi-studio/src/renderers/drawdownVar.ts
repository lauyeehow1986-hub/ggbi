import {
  DEFAULT_GG_FINANCE_V5_CONFIG,
  createLinearScale,
  type GGDataRow,
  type GGPanelRect
} from "@ggbi/core";
import { computeDrawdownAndVar, type DrawdownInputPoint } from "@ggbi/finance";
import { attachHorizontalBrush } from "./brushHelper";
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
  formatPbiValue,
  getStatusPalette,
  safeNum,
  toNumericX,
  truncateLabel
} from "./svgHelpers";
import type { PanelRenderContext, PanelRenderResult } from "./types";

function drawEmpty(
  ctx: PanelRenderContext<unknown>,
  message: string
): PanelRenderResult {
  const { panelGroup, panelRect, theme } = ctx;
  const isCompact = panelRect.width < 320 || panelRect.height < 160;
  drawAxesAndGrid(panelGroup, panelRect, theme, {
    xTitle: "Return / Period",
    yTitle: "Frequency / Drawdown"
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

export function renderDrawdownVar<TSelectionId>(
  ctx: PanelRenderContext<TSelectionId>
): PanelRenderResult {
  const {
    panelGroup,
    panelRect,
    defs,
    rows,
    spec,
    theme,
    columnFormats,
    highContrast,
    callbacks,
    clipId
  } = ctx;

  const financeCfg = spec.financeV5 ?? DEFAULT_GG_FINANCE_V5_CONFIG;
  const confidence = Number.isFinite(financeCfg.varConfidence) ? financeCfg.varConfidence : 0.95;
  const riskFreeRate = Number.isFinite(financeCfg.riskFreeRate) ? financeCfg.riskFreeRate : 0.03;
  const isCompact = panelRect.width < 320 || panelRect.height < 160;
  const hc = Boolean(highContrast?.isHighContrast);
  const status = getStatusPalette(theme, highContrast);

  const validEntries: Array<{
    xOrder: number | null;
    label: string;
    value: number;
    row: GGDataRow<TSelectionId>;
  }> = [];

  for (let i = 0; i < rows.length; i++) {
    const row = rows[i];
    if (typeof row.y !== "number" || !Number.isFinite(row.y)) {
      continue;
    }
    const label =
      row.label !== null && row.label !== undefined && String(row.label).trim() !== ""
        ? String(row.label)
        : row.x instanceof Date
          ? row.x.toISOString().slice(0, 10)
          : row.x !== null && row.x !== undefined
            ? String(row.x)
            : String(i + 1);
    validEntries.push({
      xOrder: toNumericX(row.x),
      label,
      value: row.y,
      row
    });
  }

  const allHaveX = validEntries.length > 0 && validEntries.every((e) => e.xOrder !== null);
  const ordered = allHaveX
    ? validEntries.slice().sort((a, b) => (a.xOrder ?? 0) - (b.xOrder ?? 0))
    : validEntries;

  if (ordered.length < 3) {
    return drawEmpty(
      ctx as PanelRenderContext<unknown>,
      "Bind ≥ 3 return or equity observations (Y) over time (X)"
    );
  }

  const points: DrawdownInputPoint[] = ordered.map((e) => ({ label: e.label, value: e.value }));
  const result = computeDrawdownAndVar(points, {
    confidence,
    riskFreeRate,
    inputMode: "auto"
  });

  if (result.series.length < 2 || result.nReturns < 2) {
    return drawEmpty(
      ctx as PanelRenderContext<unknown>,
      "Insufficient observations for drawdown and VaR calculation"
    );
  }

  const hasCustomFormat = Boolean(columnFormats?.y && columnFormats.y.trim() !== "");
  const formatPct = (v: number): string =>
    hasCustomFormat ? formatPbiValue(v, columnFormats?.y) : `${formatNum(v * 100, 1)}%`;

  // Dual-panel vertical split
  const headerH = isCompact ? 16 : 22;
  const gap = isCompact ? 22 : 34;
  const availH = Math.max(40, panelRect.height - headerH - gap);
  const topH = Math.max(20, Math.round(availH * 0.56));
  const botH = Math.max(20, availH - topH);

  const topRect: GGPanelRect = {
    x: panelRect.x,
    y: panelRect.y + headerH,
    width: Math.max(10, panelRect.width),
    height: topH
  };
  const botRect: GGPanelRect = {
    x: panelRect.x,
    y: topRect.y + topRect.height + gap,
    width: Math.max(10, panelRect.width),
    height: botH
  };

  const topClipId = `${clipId}-ddvar-top`;
  const botClipId = `${clipId}-ddvar-bot`;
  appendClipPath(defs, topClipId, topRect);
  appendClipPath(defs, botClipId, botRect);

  // Header badge with Sortino / Calmar / Sharpe
  const badgeText = isCompact
    ? `VaR ${Math.round(result.confidence * 100)}% • Srt ${formatNum(result.sortinoRatio, 2)} • Cal ${formatNum(result.calmarRatio, 2)}`
    : `VaR ${Math.round(result.confidence * 100)}%: ${formatPct(result.varHistorical)}  •  CVaR: ${formatPct(result.cvarHistorical)}  •  Sortino: ${formatNum(result.sortinoRatio, 2)}  •  Calmar: ${formatNum(result.calmarRatio, 2)}`;
  const hdrFont = isCompact ? 8 : 9.5;
  panelGroup.appendChild(
    elSvg(
      "text",
      {
        class: "ggbi-var-badge",
        x: safeNum(panelRect.x + 2),
        y: safeNum(panelRect.y + headerH - 5),
        fill: theme.textPrimary,
        "font-family": theme.fontFamily,
        "font-size": hdrFont,
        "font-weight": "600"
      },
      truncateLabel(badgeText, Math.max(14, Math.floor(panelRect.width / (hdrFont * 0.56))))
    )
  );

  // --- TOP PANEL: Return distribution histogram + VaR / CVaR / Cornish-Fisher ---
  const returnSlice =
    result.detectedMode === "prices" ? result.series.slice(1) : result.series;
  const returns = returnSlice.map((s) => s.periodReturn).filter((v) => Number.isFinite(v));

  const retDomainRaw = extentOf(
    [...returns, result.varHistorical, result.cvarHistorical, result.varCornishFisher],
    0.08
  );
  const binMin = Math.min(...returns);
  const binMax = Math.max(...returns);
  const binSpan = binMax - binMin > 1e-12 ? binMax - binMin : 0.02;
  const binCount = Math.max(6, Math.min(isCompact ? 14 : 26, Math.ceil(Math.log2(returns.length) + 2) * 2));
  const binWidth = binSpan / binCount;

  const bins = Array.from({ length: binCount }, (_, idx) => {
    const lo = binMin + idx * binWidth;
    const hi = lo + binWidth;
    return { lo, hi, mid: (lo + hi) * 0.5, count: 0, repIndex: -1 };
  });

  for (let i = 0; i < returnSlice.length; i++) {
    const r = returnSlice[i].periodReturn;
    if (!Number.isFinite(r)) continue;
    const rawIdx = Math.floor((r - binMin) / binWidth);
    const bi = Math.max(0, Math.min(binCount - 1, rawIdx));
    bins[bi].count++;
    if (bins[bi].repIndex < 0) {
      bins[bi].repIndex = returnSlice[i].index;
    }
  }

  const maxCount = Math.max(1, ...bins.map((b) => b.count));
  const hxScale = createLinearScale(retDomainRaw, [topRect.x, topRect.x + topRect.width]);
  const hyScale = createLinearScale([0, maxCount * 1.18], [topRect.y + topRect.height, topRect.y]);

  const hxTicks = buildNumericTicks(hxScale, topRect.width).map((t) => ({
    pos: t.pos,
    label: formatPct(hxScale.invert(t.pos))
  }));
  const hyTicks = buildNumericTicks(hyScale, topRect.height, 0);

  drawAxesAndGrid(panelGroup, topRect, theme, {
    xTicks: hxTicks,
    yTicks: hyTicks,
    yTitle: isCompact ? undefined : "Freq"
  });

  const topClipped = elSvg("g", { class: "ggbi-var-hist", "clip-path": `url(#${topClipId})` });
  let markCount = 0;

  for (let i = 0; i < bins.length; i++) {
    const b = bins[i];
    if (b.count === 0) continue;
    const x0 = hxScale.scale(b.lo);
    const x1 = hxScale.scale(b.hi);
    const yTop = hyScale.scale(b.count);
    const yBot = hyScale.scale(0);
    const isTail = b.mid <= result.varHistorical;
    const row = ordered[Math.max(0, Math.min(ordered.length - 1, b.repIndex))]?.row ?? ordered[0].row;

    const fill = isTail
      ? (hc ? (highContrast?.bad ?? highContrast?.foreground ?? status.alarm) : status.alarm)
      : (hc ? (highContrast?.foreground ?? status.ok) : status.ok);

    const rect = elSvg("rect", {
      class: isTail ? "ggbi-var-bar ggbi-var-tail" : "ggbi-var-bar",
      x: safeNum(Math.min(x0, x1) + 0.5),
      y: safeNum(Math.min(yTop, yBot)),
      width: Math.max(1, safeNum(Math.abs(x1 - x0) - 1)),
      height: Math.max(1, safeNum(Math.abs(yBot - yTop))),
      fill,
      stroke: isTail ? (hc ? (highContrast?.foreground ?? theme.textPrimary) : status.alarm) : theme.panelBackground,
      "stroke-width": isTail ? 1.1 : 0.6,
      "stroke-dasharray": isTail ? "3,2" : undefined
    });

    const pctFreq = (b.count / returns.length) * 100;
    attachMarkInteractivity(rect, {
      rowIndex: row.rowIndex,
      ariaLabel: `Return bin ${formatPct(b.lo)} to ${formatPct(b.hi)}: ${b.count} periods`,
      selectionId: row.selectionId,
      tooltip: {
        items: [
          { displayName: "Return Range", value: `${formatPct(b.lo)} to ${formatPct(b.hi)}` },
          { displayName: "Count", value: `${b.count} (${formatNum(pctFreq, 1)}%)` },
          { displayName: "Tail Zone", value: isTail ? "≤ VaR" : "Body" }
        ],
        selectionId: row.selectionId
      },
      callbacks,
      theme,
      highContrast,
      baseOpacity: isTail ? 0.78 : 0.62
    });
    topClipped.appendChild(rect);
    markCount++;
  }

  // VaR, CVaR, and Cornish-Fisher lines
  const varLines: Array<{
    val: number;
    label: string;
    color: string;
    dash: string | undefined;
    cls: string;
    width: number;
  }> = [
    {
      val: result.varHistorical,
      label: isCompact ? "VaR" : `VaR ${formatPct(result.varHistorical)}`,
      color: hc ? (highContrast?.hyperlink ?? highContrast?.foreground ?? status.warning) : status.warning,
      dash: "5,3",
      cls: "ggbi-var-line",
      width: 1.8
    },
    {
      val: result.cvarHistorical,
      label: isCompact ? "CVaR" : `CVaR ${formatPct(result.cvarHistorical)}`,
      color: hc ? (highContrast?.bad ?? highContrast?.foreground ?? status.alarm) : status.alarm,
      dash: undefined,
      cls: "ggbi-cvar-line",
      width: 2.1
    },
    {
      val: result.varCornishFisher,
      label: isCompact ? "CF" : `CF VaR ${formatPct(result.varCornishFisher)}`,
      color: hc ? (highContrast?.foreground ?? theme.textSecondary) : theme.textSecondary,
      dash: "2,2",
      cls: "ggbi-cf-var-line",
      width: 1.5
    }
  ];

  for (let li = 0; li < varLines.length; li++) {
    const vl = varLines[li];
    if (!Number.isFinite(vl.val)) continue;
    const vx = hxScale.scale(vl.val);
    topClipped.appendChild(
      elSvg("line", {
        class: vl.cls,
        x1: safeNum(vx),
        y1: safeNum(topRect.y),
        x2: safeNum(vx),
        y2: safeNum(topRect.y + topRect.height),
        stroke: vl.color,
        "stroke-width": vl.width,
        "stroke-dasharray": vl.dash
      })
    );
    // Cornish-Fisher diamond marker at top of panel
    if (vl.cls === "ggbi-cf-var-line") {
      const my = topRect.y + 6;
      topClipped.appendChild(
        elSvg("polygon", {
          class: "ggbi-cf-marker",
          points: `${safeNum(vx).toFixed(2)},${safeNum(my - 4).toFixed(2)} ${safeNum(vx + 4).toFixed(2)},${safeNum(my).toFixed(2)} ${safeNum(vx).toFixed(2)},${safeNum(my + 4).toFixed(2)} ${safeNum(vx - 4).toFixed(2)},${safeNum(my).toFixed(2)}`,
          fill: vl.color
        })
      );
    }
    const labelY = topRect.y + (isCompact ? 10 : 12) + li * (isCompact ? 9 : 11);
    const alignRight = vx > topRect.x + topRect.width * 0.65;
    topClipped.appendChild(
      elSvg(
        "text",
        {
          x: safeNum(alignRight ? vx - 4 : vx + 4),
          y: safeNum(labelY),
          fill: vl.color,
          "font-family": theme.fontFamily,
          "font-size": isCompact ? 7.5 : 8.5,
          "font-weight": "700",
          "text-anchor": alignRight ? "end" : "start"
        },
        vl.label
      )
    );
  }

  panelGroup.appendChild(topClipped);

  // --- BOTTOM PANEL: Underwater Drawdown Area (<= 0) ---
  const ddMin = Math.min(-0.01, result.maxDrawdown * 1.15);
  const dxScale = createLinearScale(
    [0, Math.max(1, result.series.length - 1)],
    [botRect.x, botRect.x + botRect.width]
  );
  const dyScale = createStyledYScale([ddMin, 0], botRect.y + botRect.height, botRect.y, spec.styling);

  const dxTickCount = Math.max(2, Math.min(6, Math.floor(botRect.width / 80)));
  const dxTicks: Array<{ pos: number; label: string }> = [];
  for (let i = 0; i < dxTickCount; i++) {
    const idx = Math.round((i / Math.max(1, dxTickCount - 1)) * (result.series.length - 1));
    dxTicks.push({
      pos: dxScale.scale(idx),
      label: truncateLabel(result.series[idx]?.label ?? String(idx + 1), 10)
    });
  }
  const dyTicks = buildNumericTicks(dyScale, botRect.height).map((t) => ({
    pos: t.pos,
    label: formatPct(dyScale.invert(t.pos))
  }));

  drawAxesAndGrid(panelGroup, botRect, theme, {
    xTicks: dxTicks,
    yTicks: dyTicks,
    yTitle: isCompact ? undefined : "Drawdown",
    showXGrid: false
  });

  const botClipped = elSvg("g", { class: "ggbi-dd-layer", "clip-path": `url(#${botClipId})` });

  // Zero baseline
  const zeroY = dyScale.scale(0);
  botClipped.appendChild(
    elSvg("line", {
      class: "ggbi-dd-zero",
      x1: safeNum(botRect.x),
      y1: safeNum(zeroY),
      x2: safeNum(botRect.x + botRect.width),
      y2: safeNum(zeroY),
      stroke: theme.axisLine,
      "stroke-width": 1.1
    })
  );

  const upperPts = result.series.map((s) => ({ x: dxScale.scale(s.index), y: zeroY }));
  const lowerPts = result.series.map((s) => ({ x: dxScale.scale(s.index), y: dyScale.scale(Math.min(0, s.drawdown)) }));

  const areaPath = buildAreaPath(upperPts, lowerPts);
  const ddColor = hc ? (highContrast?.bad ?? highContrast?.foreground ?? status.alarm) : status.alarm;
  if (areaPath) {
    botClipped.appendChild(
      elSvg("path", {
        class: "ggbi-dd-area",
        d: areaPath,
        fill: ddColor,
        opacity: hc ? 0.25 : 0.22
      })
    );
  }
  const linePath = buildLinePath(lowerPts);
  if (linePath) {
    botClipped.appendChild(
      elSvg("path", {
        class: "ggbi-dd-line",
        d: linePath,
        fill: "none",
        stroke: ddColor,
        "stroke-width": 1.7
      })
    );
  }

  // Interactive drawdown markers (sampled up to ~50 + always trough)
  const stride = Math.max(1, Math.ceil(result.series.length / 45));
  for (let i = 0; i < result.series.length; i++) {
    const isTrough = i === result.troughIndex;
    if (i % stride !== 0 && i !== result.series.length - 1 && !isTrough) {
      continue;
    }
    const pt = result.series[i];
    const row = ordered[Math.max(0, Math.min(ordered.length - 1, pt.index))]?.row ?? ordered[0].row;
    const px = dxScale.scale(pt.index);
    const py = dyScale.scale(Math.min(0, pt.drawdown));

    const dot = elSvg("circle", {
      class: isTrough ? "ggbi-dd-max-marker" : "ggbi-dd-point",
      cx: safeNum(px),
      cy: safeNum(py),
      r: isTrough ? 4.8 : 2.8,
      fill: ddColor,
      stroke: theme.panelBackground,
      "stroke-width": isTrough ? 1.2 : 0.6
    });
    attachMarkInteractivity(dot, {
      rowIndex: row.rowIndex,
      ariaLabel: `${pt.label}: Drawdown ${formatPct(pt.drawdown)}`,
      selectionId: row.selectionId,
      tooltip: {
        items: [
          { displayName: "Period", value: pt.label },
          { displayName: "Drawdown", value: formatPct(pt.drawdown) },
          { displayName: "Period Return", value: formatPct(pt.periodReturn) },
          { displayName: "Wealth Index", value: formatNum(pt.wealthIndex, 3) },
          ...(isTrough
            ? [{ displayName: "Peak → Trough", value: `${result.maxDrawdownDuration} periods` }]
            : [])
        ],
        selectionId: row.selectionId
      },
      callbacks,
      theme,
      highContrast,
      baseOpacity: isTrough ? 1 : 0.72
    });
    botClipped.appendChild(dot);
    markCount++;
  }

  // Max drawdown callout label
  const troughPt = result.series[result.troughIndex];
  if (troughPt) {
    const tx = dxScale.scale(troughPt.index);
    const ty = dyScale.scale(Math.min(0, troughPt.drawdown));
    const alignRight = tx > botRect.x + botRect.width * 0.65;
    botClipped.appendChild(
      elSvg(
        "text",
        {
          class: "ggbi-dd-max-label",
          x: safeNum(alignRight ? tx - 8 : tx + 8),
          y: safeNum(Math.min(botRect.y + botRect.height - 4, ty + 3)),
          fill: ddColor,
          stroke: theme.panelBackground,
          "stroke-width": 3,
          "stroke-linejoin": "round",
          "paint-order": "stroke",
          "font-family": theme.fontFamily,
          "font-size": isCompact ? 8 : 9,
          "font-weight": "700",
          "text-anchor": alignRight ? "end" : "start"
        },
        `Max DD ${formatPct(result.maxDrawdown)}`
      )
    );
  }

  panelGroup.appendChild(botClipped);

  drawCustomReferenceLines(
    panelGroup,
    botRect,
    theme,
    spec.styling,
    {
      yScale: (v) => dyScale.scale(v),
      xScale: (v) => dxScale.scale(v)
    },
    highContrast
  );

  attachHorizontalBrush(
    panelGroup,
    botRect,
    result.series.map((pt) => ({
      x: dxScale.scale(pt.index),
      selectionId: (ordered[Math.max(0, Math.min(ordered.length - 1, pt.index))]?.row ?? ordered[0].row).selectionId
    })),
    callbacks,
    spec.analytics?.enableBrushLasso !== false
  );

  return { renderMode: "svg", markCount, visibleLabelCount: troughPt ? 1 : 0 };
}
