import {
  DEFAULT_GG_FINANCE_V5_CONFIG,
  createBandScale,
  createLinearScale,
  type GGDataRow
} from "@ggbi/core";
import {
  fitNelsonSiegelSvensson,
  parseTenorYears,
  type YieldPointInput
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
  formatPbiValue,
  getStatusPalette,
  safeNum,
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
    xTitle: "Tenor (Years)",
    yTitle: "Yield (%)"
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

export function renderYieldCurveNss<TSelectionId>(
  ctx: PanelRenderContext<TSelectionId>
): PanelRenderResult {
  const {
    panelGroup,
    panelRect,
    rows,
    spec,
    theme,
    columnFormats,
    highContrast,
    callbacks,
    clipId
  } = ctx;

  const financeCfg = spec.financeV5 ?? DEFAULT_GG_FINANCE_V5_CONFIG;
  const mode = financeCfg.nssMode === "spread" ? "spread" : "curve";
  const isCompact = panelRect.width < 320 || panelRect.height < 160;
  const hc = Boolean(highContrast?.isHighContrast);
  const status = getStatusPalette(theme, highContrast);

  const inputs: YieldPointInput[] = [];
  const validRows: GGDataRow<TSelectionId>[] = [];

  for (const row of rows) {
    if (typeof row.y !== "number" || !Number.isFinite(row.y)) {
      continue;
    }
    const rawTenor = row.x ?? row.label;
    if (rawTenor === null || rawTenor === undefined) {
      continue;
    }
    const tenorStr = String(rawTenor).trim();
    if (tenorStr === "") continue;
    const yrs = parseTenorYears(tenorStr);
    if (yrs === null || !Number.isFinite(yrs)) continue;
    inputs.push({ tenor: tenorStr, yield: row.y });
    validRows.push(row);
  }

  if (inputs.length < 2) {
    return drawEmpty(
      ctx as PanelRenderContext<unknown>,
      "Bind ≥ 2 tenors (e.g. 3M, 2Y, 10Y) on X/Label and Yield on Y"
    );
  }

  const result = fitNelsonSiegelSvensson(inputs, {
    model: "auto",
    curvePoints: 64
  });

  if (result.observed.length < 2) {
    return drawEmpty(ctx as PanelRenderContext<unknown>, "Insufficient valid tenor points");
  }

  const formatYield = (v: number): string =>
    columnFormats?.y ? formatPbiValue(v, columnFormats.y) : `${formatNum(v, 2)}%`;

  // Inversion status badge + R²/RMSE readout helper
  const drawStatusBadges = (): void => {
    const inverted = result.isInverted;
    const badgeColor = inverted
      ? (hc ? (highContrast?.bad ?? highContrast?.foreground ?? status.alarm) : status.alarm)
      : (hc ? (highContrast?.good ?? highContrast?.foreground ?? status.ok) : "#009E73");
    const statusLabel = inverted ? "⚠ INVERTED" : "✓ NORMAL";
    const statusFont = isCompact ? 8 : 9.5;
    const statusW = Math.max(58, statusLabel.length * statusFont * 0.62 + 12);
    const badgeH = isCompact ? 15 : 19;

    const statusGroup = elSvg("g", { class: "ggbi-nss-status-badge" });
    statusGroup.appendChild(
      elSvg("rect", {
        x: safeNum(panelRect.x + 6),
        y: safeNum(panelRect.y + 6),
        width: safeNum(statusW),
        height: badgeH,
        rx: 3,
        fill: theme.panelBackground,
        stroke: badgeColor,
        "stroke-width": 1.3,
        "stroke-dasharray": inverted ? "3,1.5" : undefined
      })
    );
    statusGroup.appendChild(
      elSvg(
        "text",
        {
          x: safeNum(panelRect.x + 6 + statusW * 0.5),
          y: safeNum(panelRect.y + 6 + badgeH * 0.68),
          fill: badgeColor,
          "font-family": theme.fontFamily,
          "font-size": statusFont,
          "font-weight": "700",
          "text-anchor": "middle"
        },
        statusLabel
      )
    );
    panelGroup.appendChild(statusGroup);

    const metricsText = isCompact
      ? `R² ${formatNum(result.rSquared, 3)}`
      : `${result.model.toUpperCase()}  •  R² = ${formatNum(result.rSquared, 4)}  •  RMSE = ${formatNum(result.rmse, 3)}`;
    const mFont = isCompact ? 7.5 : 9;
    const mW = Math.min(panelRect.width - statusW - 18, metricsText.length * mFont * 0.56 + 12);
    if (mW >= 46) {
      const mx = panelRect.x + panelRect.width - mW - 6;
      const mGroup = elSvg("g", { class: "ggbi-nss-metrics-badge" });
      mGroup.appendChild(
        elSvg("rect", {
          x: safeNum(mx),
          y: safeNum(panelRect.y + 6),
          width: safeNum(mW),
          height: badgeH,
          rx: 3,
          fill: theme.panelBackground,
          stroke: theme.axisLine,
          "stroke-width": 0.9,
          opacity: 0.92
        })
      );
      mGroup.appendChild(
        elSvg(
          "text",
          {
            x: safeNum(mx + mW - 6),
            y: safeNum(panelRect.y + 6 + badgeH * 0.68),
            fill: theme.textPrimary,
            "font-family": theme.fontFamily,
            "font-size": mFont,
            "font-weight": "600",
            "text-anchor": "end"
          },
          truncateLabel(metricsText, Math.max(8, Math.floor((mW - 8) / (mFont * 0.56))))
        )
      );
      panelGroup.appendChild(mGroup);
    }
  };

  if (mode === "spread") {
    const spreads: Array<{ label: string; value: number }> = [];
    if (result.spread10y2y !== null && Number.isFinite(result.spread10y2y)) {
      spreads.push({ label: "10Y − 2Y", value: result.spread10y2y });
    }
    if (result.spread10y3m !== null && Number.isFinite(result.spread10y3m)) {
      spreads.push({ label: "10Y − 3M", value: result.spread10y3m });
    }
    if (result.yield2y !== null && result.yield3m !== null && Number.isFinite(result.yield2y - result.yield3m)) {
      spreads.push({ label: "2Y − 3M", value: result.yield2y - result.yield3m });
    }

    if (spreads.length === 0) {
      return drawEmpty(ctx as PanelRenderContext<unknown>, "Unable to compute term spreads");
    }

    const xBand = createBandScale(
      spreads.map((s) => s.label),
      [panelRect.x + 12, panelRect.x + panelRect.width - 12],
      0.34,
      0.18
    );
    const [yMin, yMax] = extentOf([0, ...spreads.map((s) => s.value)], 0.25);
    const yScale = createStyledYScale([yMin, yMax], panelRect.y + panelRect.height, panelRect.y + 24, spec.styling);

    drawAxesAndGrid(panelGroup, panelRect, theme, {
      xTicks: spreads.map((s) => ({ pos: xBand.center(s.label), label: s.label })),
      yTicks: buildNumericTicks(yScale, Math.max(40, panelRect.height - 24)).map((t) => ({
        pos: t.pos,
        label: formatYield(yScale.invert(t.pos))
      })),
      xTitle: ctx.panelCount === 1 ? "Term Spread" : undefined,
      yTitle: ctx.panelCount === 1 ? "Spread (pct pts)" : undefined,
      showXGrid: false
    });

    const clipped = elSvg("g", { class: "ggbi-marks", "clip-path": `url(#${clipId})` });
    const zeroY = yScale.scale(0);
    clipped.appendChild(
      elSvg("line", {
        class: "ggbi-nss-zero",
        x1: safeNum(panelRect.x),
        y1: safeNum(zeroY),
        x2: safeNum(panelRect.x + panelRect.width),
        y2: safeNum(zeroY),
        stroke: theme.textPrimary,
        "stroke-width": 1.3
      })
    );

    const bw = Math.max(10, xBand.bandwidth());
    let markCount = 0;
    let visibleLabelCount = 0;

    for (let i = 0; i < spreads.length; i++) {
      const sp = spreads[i];
      const bx = xBand.scale(sp.label);
      const valY = yScale.scale(sp.value);
      const isNeg = sp.value < 0;
      const color = isNeg
        ? (hc ? (highContrast?.bad ?? highContrast?.foreground ?? status.alarm) : status.alarm)
        : (hc ? (highContrast?.good ?? highContrast?.foreground ?? status.ok) : "#009E73");
      const barTop = Math.min(zeroY, valY);
      const barH = Math.max(2, Math.abs(valY - zeroY));
      const row = validRows[Math.min(i, validRows.length - 1)];

      const rect = elSvg("rect", {
        class: isNeg ? "ggbi-nss-spread-bar ggbi-nss-spread-inverted" : "ggbi-nss-spread-bar",
        x: safeNum(bx),
        y: safeNum(barTop),
        width: safeNum(bw),
        height: safeNum(barH),
        fill: color,
        stroke: isNeg ? (hc ? (highContrast?.foreground ?? theme.textPrimary) : "#9A3412") : theme.panelBackground,
        "stroke-width": isNeg ? 1.4 : 0.8,
        "stroke-dasharray": isNeg ? "4,2" : undefined
      });
      const bpStr = `${sp.value >= 0 ? "+" : ""}${formatNum(sp.value * 100, 0)} bp`;
      attachMarkInteractivity(rect, {
        rowIndex: row.rowIndex,
        ariaLabel: `${sp.label}: ${bpStr} (${isNeg ? "Inverted" : "Normal"})`,
        selectionId: row.selectionId,
        tooltip: {
          items: [
            { displayName: "Spread", value: sp.label },
            { displayName: "Value", value: `${sp.value >= 0 ? "+" : ""}${formatYield(sp.value)} (${bpStr})` },
            { displayName: "Signal", value: isNeg ? "Inverted" : "Normal" }
          ],
          selectionId: row.selectionId
        },
        callbacks,
        theme,
        highContrast,
        baseOpacity: 0.9
      });
      clipped.appendChild(rect);
      markCount++;

      const labelY = isNeg
        ? Math.min(panelRect.y + panelRect.height - 4, barTop + barH + 11)
        : Math.max(panelRect.y + 32, barTop - 4);
      panelGroup.appendChild(
        elSvg(
          "text",
          {
            class: "ggbi-nss-spread-label",
            x: safeNum(bx + bw * 0.5),
            y: safeNum(labelY),
            fill: color,
            "font-family": theme.fontFamily,
            "font-size": isCompact ? 8 : 9.5,
            "font-weight": "700",
            "text-anchor": "middle"
          },
          bpStr
        )
      );
      visibleLabelCount++;
    }

    panelGroup.appendChild(clipped);
    drawCustomReferenceLines(
      panelGroup,
      panelRect,
      theme,
      spec.styling,
      { yScale: (v) => yScale.scale(v) },
      highContrast
    );
    drawStatusBadges();
    return { renderMode: "svg", markCount, visibleLabelCount };
  }

  // --- CURVE MODE: Observed yields + fitted NSS/NS smooth curve ---
  const allTenors = [
    ...result.observed.map((o) => o.tenorYears),
    ...result.curve.map((c) => c.tenorYears)
  ];
  const allYields = [
    ...result.observed.map((o) => o.observed),
    ...result.curve.map((c) => c.yield)
  ];

  const xDomain = extentOf(allTenors, 0.05);
  const yDomain = extentOf(allYields, 0.14);

  const xScale = createLinearScale(
    [Math.max(0, xDomain[0]), Math.max(0.1, xDomain[1])],
    [panelRect.x, panelRect.x + panelRect.width]
  );
  const yScale = createStyledYScale(yDomain, panelRect.y + panelRect.height, panelRect.y, spec.styling);

  const xTicks = buildNumericTicks(xScale, panelRect.width).map((t) => ({
    pos: t.pos,
    label: `${formatNum(xScale.invert(t.pos), 1)}Y`
  }));
  const yTicks = buildNumericTicks(yScale, panelRect.height).map((t) => ({
    pos: t.pos,
    label: formatYield(yScale.invert(t.pos))
  }));

  drawAxesAndGrid(panelGroup, panelRect, theme, {
    xTicks,
    yTicks,
    xTitle: ctx.panelCount === 1 ? "Tenor (Years)" : undefined,
    yTitle: ctx.panelCount === 1 ? "Yield" : undefined
  });

  const clipped = elSvg("g", { class: "ggbi-marks", "clip-path": `url(#${clipId})` });

  // Reference vertical lines for 2Y & 10Y if within domain
  for (const refT of [2, 10]) {
    if (refT >= xScale.domain[0] && refT <= xScale.domain[1]) {
      const rx = xScale.scale(refT);
      clipped.appendChild(
        elSvg("line", {
          class: `ggbi-nss-ref-${refT}y`,
          x1: safeNum(rx),
          y1: safeNum(panelRect.y),
          x2: safeNum(rx),
          y2: safeNum(panelRect.y + panelRect.height),
          stroke: theme.textMuted,
          "stroke-width": 0.9,
          "stroke-dasharray": "3,3",
          opacity: 0.55
        })
      );
    }
  }

  // Fitted NSS/NS smooth curve
  const curvePath = buildLinePath(
    result.curve.map((c) => ({ x: xScale.scale(c.tenorYears), y: yScale.scale(c.yield) }))
  );
  const curveColor = hc ? (highContrast?.foreground ?? status.ok) : status.ok;
  if (curvePath) {
    clipped.appendChild(
      elSvg("path", {
        class: "ggbi-nss-curve",
        d: curvePath,
        fill: "none",
        stroke: curveColor,
        "stroke-width": 2.2
      })
    );
  }

  // Residual stems + observed dots
  const dotColor = hc ? (highContrast?.hyperlink ?? highContrast?.foreground ?? status.alarm) : status.warning;
  const dataLabelItems: Array<{ x: number; y: number; value: string; offsetY?: number }> = [];
  let markCount = 0;

  for (let i = 0; i < result.observed.length; i++) {
    const obs = result.observed[i];
    const row = validRows[i] ?? validRows[0];
    const px = xScale.scale(obs.tenorYears);
    const pyObs = yScale.scale(obs.observed);
    const pyFit = yScale.scale(obs.fitted);
    if (!Number.isFinite(px) || !Number.isFinite(pyObs)) continue;
    dataLabelItems.push({ x: px, y: pyObs, value: formatYield(obs.observed), offsetY: -8 });

    if (Number.isFinite(pyFit) && Math.abs(pyObs - pyFit) > 1.5) {
      clipped.appendChild(
        elSvg("line", {
          class: "ggbi-nss-residual",
          x1: safeNum(px),
          y1: safeNum(pyObs),
          x2: safeNum(px),
          y2: safeNum(pyFit),
          stroke: theme.textMuted,
          "stroke-width": 0.9,
          "stroke-dasharray": "2,2"
        })
      );
    }

    const dot = elSvg("circle", {
      class: "ggbi-nss-dot",
      cx: safeNum(px),
      cy: safeNum(pyObs),
      r: isCompact ? 3.8 : 4.8,
      fill: dotColor,
      stroke: theme.panelBackground,
      "stroke-width": 1.1
    });

    attachMarkInteractivity(dot, {
      rowIndex: row.rowIndex,
      ariaLabel: `${obs.label}: Observed ${formatYield(obs.observed)}, Fitted ${formatYield(obs.fitted)}`,
      selectionId: row.selectionId,
      tooltip: {
        items: [
          { displayName: "Tenor", value: `${obs.label} (${formatNum(obs.tenorYears, 2)}Y)` },
          { displayName: "Observed Yield", value: formatYield(obs.observed) },
          { displayName: "Fitted Yield", value: formatYield(obs.fitted) },
          { displayName: "Residual", value: `${obs.residual >= 0 ? "+" : ""}${formatNum(obs.residual * 100, 1)} bp` }
        ],
        selectionId: row.selectionId
      },
      callbacks,
      theme,
      highContrast,
      baseOpacity: 0.94
    });

    clipped.appendChild(dot);
    markCount++;
  }

  panelGroup.appendChild(clipped);
  const labelDrawn = drawValueDataLabels(
    panelGroup,
    dataLabelItems,
    panelRect,
    theme,
    spec.styling,
    highContrast
  );
  drawCustomReferenceLines(
    panelGroup,
    panelRect,
    theme,
    spec.styling,
    {
      xScale: (v) => xScale.scale(v),
      yScale: (v) => yScale.scale(v)
    },
    highContrast
  );
  drawStatusBadges();

  return { renderMode: "svg", markCount, visibleLabelCount: 2 + labelDrawn };
}
