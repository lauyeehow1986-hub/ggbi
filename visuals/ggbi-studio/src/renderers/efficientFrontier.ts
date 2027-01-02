import {
  DEFAULT_GG_FINANCE_V5_CONFIG,
  createLinearScale,
  type GGDataRow
} from "@ggbi/core";
import { computeEfficientFrontier, type AssetInput } from "@ggbi/finance";
import type { RepelObstacle } from "@ggbi/repel";
import { renderRepelLabels, type RepelTextRequest } from "./repelOverlay";
import {
  attachLegendSelection,
  attachMarkInteractivity,
  buildLinePath,
  buildNumericTicks,
  createStyledYScale,
  drawAxesAndGrid,
  drawCustomReferenceLines,
  elSvg,
  extentOf,
  formatNum,
  formatPbiValue,
  getHighContrastSeriesColor,
  getStatusPalette,
  safeNum,
  toNumericX,
  truncateLabel
} from "./svgHelpers";
import type { PanelRenderContext, PanelRenderResult, TooltipItem } from "./types";

function starPoints(cx: number, cy: number, outerR: number, innerR: number): string {
  const pts: string[] = [];
  for (let i = 0; i < 10; i++) {
    const angle = -Math.PI / 2 + (i * Math.PI) / 5;
    const r = i % 2 === 0 ? outerR : innerR;
    pts.push(`${safeNum(cx + r * Math.cos(angle)).toFixed(2)},${safeNum(cy + r * Math.sin(angle)).toFixed(2)}`);
  }
  return pts.join(" ");
}

function diamondPoints(cx: number, cy: number, r: number): string {
  return [
    `${safeNum(cx).toFixed(2)},${safeNum(cy - r).toFixed(2)}`,
    `${safeNum(cx + r).toFixed(2)},${safeNum(cy).toFixed(2)}`,
    `${safeNum(cx).toFixed(2)},${safeNum(cy + r).toFixed(2)}`,
    `${safeNum(cx - r).toFixed(2)},${safeNum(cy).toFixed(2)}`
  ].join(" ");
}

function formatWeights(assets: ReadonlyArray<{ name: string }>, weights: ReadonlyArray<number>): string {
  const pairs: Array<{ name: string; w: number }> = [];
  for (let i = 0; i < assets.length; i++) {
    const w = weights[i] ?? 0;
    if (w >= 0.005) {
      pairs.push({ name: assets[i].name, w });
    }
  }
  pairs.sort((a, b) => b.w - a.w);
  return pairs
    .slice(0, 6)
    .map((p) => `${p.name} ${(p.w * 100).toFixed(1)}%`)
    .join(", ");
}

function drawEmpty(
  ctx: PanelRenderContext<unknown>,
  message: string
): PanelRenderResult {
  const { panelGroup, panelRect, theme } = ctx;
  const isCompact = panelRect.width < 320 || panelRect.height < 160;
  drawAxesAndGrid(panelGroup, panelRect, theme, {
    xTitle: "Volatility (σ)",
    yTitle: "Expected Return (μ)"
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

export function renderEfficientFrontier<TSelectionId>(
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
    callbacks,
    clipId
  } = ctx;

  const financeCfg = spec.financeV5 ?? DEFAULT_GG_FINANCE_V5_CONFIG;
  const riskFreeRate = Number.isFinite(financeCfg.riskFreeRate) ? financeCfg.riskFreeRate : 0.03;
  const isCompact = panelRect.width < 320 || panelRect.height < 160;
  const hc = Boolean(highContrast?.isHighContrast);
  const status = getStatusPalette(theme, highContrast);

  const grouped = new Map<
    string,
    Array<{ xOrder: number | null; y: number; size: number | null; row: GGDataRow<TSelectionId> }>
  >();

  for (const row of rows) {
    if (typeof row.y !== "number" || !Number.isFinite(row.y)) {
      continue;
    }
    const rawName = row.color ?? row.label;
    if (rawName === null || rawName === undefined || String(rawName).trim() === "") {
      continue;
    }
    const name = String(rawName).trim();
    const entry = {
      xOrder: toNumericX(row.x),
      y: row.y,
      size: typeof row.size === "number" && Number.isFinite(row.size) && row.size > 0 ? row.size : null,
      row
    };
    const bucket = grouped.get(name);
    if (bucket) {
      bucket.push(entry);
    } else {
      grouped.set(name, [entry]);
    }
  }

  const assetInputs: AssetInput[] = [];
  const assetRepRows = new Map<string, GGDataRow<TSelectionId>>();

  for (const [name, entries] of grouped.entries()) {
    const allHaveX = entries.every((e) => e.xOrder !== null);
    const ordered = allHaveX
      ? entries.slice().sort((a, b) => (a.xOrder ?? 0) - (b.xOrder ?? 0))
      : entries;

    if (ordered.length >= 2) {
      assetInputs.push({ name, returns: ordered.map((e) => e.y) });
      assetRepRows.set(name, ordered[0].row);
    } else if (ordered.length === 1 && ordered[0].size !== null) {
      assetInputs.push({
        name,
        meanReturn: ordered[0].y,
        volatility: ordered[0].size
      });
      assetRepRows.set(name, ordered[0].row);
    }
  }

  if (assetInputs.length < 2) {
    return drawEmpty(
      ctx as PanelRenderContext<unknown>,
      "Bind ≥ 2 assets (Color/Label) with return series (Y) and time (X)"
    );
  }

  const hasReturnSeries = assetInputs.some((a) => Array.isArray(a.returns) && a.returns.length >= 2);
  let maxAbsMeanReturn = 0;
  if (hasReturnSeries) {
    for (const a of assetInputs) {
      if (Array.isArray(a.returns) && a.returns.length >= 2) {
        const mean = a.returns.reduce((acc, v) => acc + v, 0) / a.returns.length;
        if (Math.abs(mean) > maxAbsMeanReturn) {
          maxAbsMeanReturn = Math.abs(mean);
        }
      }
    }
  }
  const autoScaledMonthlyRf =
    hasReturnSeries && maxAbsMeanReturn < 0.025 && riskFreeRate >= 0.02 && riskFreeRate <= 0.15;
  const effectiveRiskFreeRate = autoScaledMonthlyRf ? riskFreeRate / 12 : riskFreeRate;
  const rfShortLabel = autoScaledMonthlyRf ? "Rf (mo)" : "Rf";

  let result;
  try {
    result = computeEfficientFrontier(assetInputs, {
      riskFreeRate: effectiveRiskFreeRate,
      nPoints: 36
    });
  } catch {
    return drawEmpty(
      ctx as PanelRenderContext<unknown>,
      "Unable to compute efficient frontier from provided returns"
    );
  }

  if (result.assets.length < 2 || result.frontier.length === 0) {
    return drawEmpty(
      ctx as PanelRenderContext<unknown>,
      "Insufficient return variance to plot efficient frontier"
    );
  }

  const hasPercentYFormat = Boolean(columnFormats?.y && columnFormats.y.includes("%"));
  const formatRate = (v: number): string =>
    hasPercentYFormat ? formatPbiValue(v, columnFormats?.y) : `${formatNum(v * 100, 1)}%`;

  const allVols: number[] = [
    ...result.assets.map((a) => a.volatility),
    ...result.frontier.map((p) => p.volatility),
    ...result.cal.map((c) => c.volatility),
    result.minVariancePortfolio.volatility,
    result.maxSharpePortfolio.volatility
  ].filter((v) => Number.isFinite(v));

  const allRets: number[] = [
    ...result.assets.map((a) => a.meanReturn),
    ...result.frontier.map((p) => p.expectedReturn),
    ...result.cal.map((c) => c.expectedReturn),
    result.minVariancePortfolio.expectedReturn,
    result.maxSharpePortfolio.expectedReturn,
    result.riskFreeRate
  ].filter((v) => Number.isFinite(v));

  const volExtent = extentOf([0, ...allVols], 0.08);
  const xMin = Math.max(0, volExtent[0]);
  const xMax = Math.max(xMin + 1e-4, volExtent[1]);
  const yExtent = extentOf(allRets, 0.12);

  const xScale = createLinearScale([xMin, xMax], [panelRect.x, panelRect.x + panelRect.width]);
  const yScale = createStyledYScale(yExtent, panelRect.y + panelRect.height, panelRect.y, spec.styling);

  const xTicks = buildNumericTicks(xScale, panelRect.width).map((t) => ({
    pos: t.pos,
    label: formatRate(xScale.invert(t.pos))
  }));
  const yTicks = buildNumericTicks(yScale, panelRect.height).map((t) => ({
    pos: t.pos,
    label: formatRate(yScale.invert(t.pos))
  }));

  drawAxesAndGrid(panelGroup, panelRect, theme, {
    xTicks,
    yTicks,
    xTitle: ctx.panelCount === 1 ? "Volatility (σ)" : undefined,
    yTitle: ctx.panelCount === 1 ? `Expected ${columnLabels.y ?? "Return"} (μ)` : undefined
  });

  const clipped = elSvg("g", { class: "ggbi-marks", "clip-path": `url(#${clipId})` });

  // Capital Allocation Line (dashed)
  if (result.cal.length >= 2) {
    const calPath = buildLinePath(
      result.cal.map((pt) => ({ x: xScale.scale(pt.volatility), y: yScale.scale(pt.expectedReturn) }))
    );
    if (calPath) {
      clipped.appendChild(
        elSvg("path", {
          class: "ggbi-ef-cal",
          d: calPath,
          fill: "none",
          stroke: hc ? (highContrast?.hyperlink ?? highContrast?.foreground ?? theme.textPrimary) : status.warning,
          "stroke-width": 1.6,
          "stroke-dasharray": "6,4"
        })
      );
    }
  }

  // Risk-free rate anchor dot at sigma = 0
  const rfX = xScale.scale(0);
  const rfY = yScale.scale(result.riskFreeRate);
  if (Number.isFinite(rfX) && Number.isFinite(rfY)) {
    clipped.appendChild(
      elSvg("circle", {
        class: "ggbi-ef-rf",
        cx: safeNum(rfX),
        cy: safeNum(rfY),
        r: 3.5,
        fill: theme.panelBackground,
        stroke: hc ? (highContrast?.foreground ?? theme.textPrimary) : status.warning,
        "stroke-width": 1.5
      })
    );
  }

  // Efficient frontier curve (solid)
  const frontierPath = buildLinePath(
    result.frontier.map((pt) => ({ x: xScale.scale(pt.volatility), y: yScale.scale(pt.expectedReturn) }))
  );
  if (frontierPath) {
    clipped.appendChild(
      elSvg("path", {
        class: "ggbi-ef-curve",
        d: frontierPath,
        fill: "none",
        stroke: hc ? (highContrast?.foreground ?? theme.textPrimary) : status.ok,
        "stroke-width": 2.4
      })
    );
  }

  const labelRequests: RepelTextRequest[] = [];
  const obstacles: RepelObstacle[] = [];
  let markCount = 0;

  // Individual asset points
  for (let i = 0; i < result.assets.length; i++) {
    const asset = result.assets[i];
    const row = assetRepRows.get(asset.name);
    if (!row) continue;
    const px = xScale.scale(asset.volatility);
    const py = yScale.scale(asset.meanReturn);
    if (!Number.isFinite(px) || !Number.isFinite(py)) continue;

    const color = hc
      ? (highContrast?.foreground ?? theme.textPrimary)
      : getHighContrastSeriesColor(spec.palette, i, result.assets.length, theme.isDark);

    const circle = elSvg("circle", {
      class: "ggbi-ef-asset",
      cx: safeNum(px),
      cy: safeNum(py),
      r: isCompact ? 3.8 : 4.8,
      fill: color,
      stroke: theme.panelBackground,
      "stroke-width": 1.1
    });

    const items: TooltipItem[] = [
      { displayName: "Asset", value: asset.name },
      { displayName: "Expected Return", value: formatRate(asset.meanReturn) },
      { displayName: "Volatility", value: formatRate(asset.volatility) },
      { displayName: "Sharpe", value: formatNum(asset.sharpe, 2) },
      { displayName: "Observations", value: String(asset.nObservations) }
    ];

    attachMarkInteractivity(circle, {
      rowIndex: row.rowIndex,
      ariaLabel: `${asset.name}: Return ${formatRate(asset.meanReturn)}, Vol ${formatRate(asset.volatility)}`,
      selectionId: row.selectionId,
      tooltip: { items, selectionId: row.selectionId },
      callbacks,
      theme,
      highContrast,
      baseOpacity: 0.9
    });

    clipped.appendChild(circle);
    markCount++;
    obstacles.push({ x: px, y: py, radius: 6 });

    labelRequests.push({
      id: `ef-asset-${i}`,
      text: truncateLabel(asset.name, isCompact ? 10 : 18),
      anchorX: px,
      anchorY: py,
      pointRadius: 5,
      priority: 1,
      color: theme.textPrimary
    });
  }

  // Min-Variance portfolio (diamond)
  const minVar = result.minVariancePortfolio;
  const mvX = xScale.scale(minVar.volatility);
  const mvY = yScale.scale(minVar.expectedReturn);
  const fallbackRow = assetRepRows.get(result.assets[0].name);
  if (Number.isFinite(mvX) && Number.isFinite(mvY) && fallbackRow) {
    const mvColor = hc ? (highContrast?.good ?? highContrast?.foreground ?? theme.textPrimary) : "#009E73";
    const diamond = elSvg("polygon", {
      class: "ggbi-ef-minvar",
      points: diamondPoints(mvX, mvY, isCompact ? 6 : 7.5),
      fill: mvColor,
      stroke: theme.panelBackground,
      "stroke-width": 1.3
    });
    attachMarkInteractivity(diamond, {
      rowIndex: fallbackRow.rowIndex,
      ariaLabel: `Min Variance: Return ${formatRate(minVar.expectedReturn)}, Vol ${formatRate(minVar.volatility)}`,
      selectionId: fallbackRow.selectionId,
      tooltip: {
        items: [
          { displayName: "Portfolio", value: "Minimum Variance" },
          { displayName: "Expected Return", value: formatRate(minVar.expectedReturn) },
          { displayName: "Volatility", value: formatRate(minVar.volatility) },
          { displayName: "Sharpe", value: formatNum(minVar.sharpe, 2) },
          { displayName: "Top Weights", value: formatWeights(result.assets, minVar.weights) || "—" }
        ],
        selectionId: fallbackRow.selectionId
      },
      callbacks,
      theme,
      highContrast,
      baseOpacity: 1
    });
    clipped.appendChild(diamond);
    markCount++;
    obstacles.push({ x: mvX, y: mvY, radius: 9 });
    labelRequests.push({
      id: "ef-minvar",
      text: isCompact ? "MinVar" : "Min Var",
      anchorX: mvX,
      anchorY: mvY,
      pointRadius: 8,
      priority: 8,
      color: mvColor
    });
  }

  // Max-Sharpe portfolio (5-point star)
  const maxS = result.maxSharpePortfolio;
  const msX = xScale.scale(maxS.volatility);
  const msY = yScale.scale(maxS.expectedReturn);
  if (Number.isFinite(msX) && Number.isFinite(msY) && fallbackRow) {
    const msColor = hc ? (highContrast?.bad ?? highContrast?.foreground ?? theme.textPrimary) : status.alarm;
    const star = elSvg("polygon", {
      class: "ggbi-ef-maxsharpe",
      points: starPoints(msX, msY, isCompact ? 7.5 : 9.5, isCompact ? 3.5 : 4.2),
      fill: msColor,
      stroke: theme.panelBackground,
      "stroke-width": 1.2
    });
    attachMarkInteractivity(star, {
      rowIndex: fallbackRow.rowIndex,
      ariaLabel: `Max Sharpe: Sharpe ${formatNum(maxS.sharpe, 2)}, Return ${formatRate(maxS.expectedReturn)}`,
      selectionId: fallbackRow.selectionId,
      tooltip: {
        items: [
          { displayName: "Portfolio", value: "Max Sharpe (Tangency)" },
          { displayName: "Sharpe Ratio", value: formatNum(maxS.sharpe, 3) },
          { displayName: "Expected Return", value: formatRate(maxS.expectedReturn) },
          { displayName: "Volatility", value: formatRate(maxS.volatility) },
          { displayName: "Risk-Free Rate", value: formatRate(result.riskFreeRate) },
          { displayName: "Top Weights", value: formatWeights(result.assets, maxS.weights) || "—" }
        ],
        selectionId: fallbackRow.selectionId
      },
      callbacks,
      theme,
      highContrast,
      baseOpacity: 1
    });
    clipped.appendChild(star);
    markCount++;
    obstacles.push({ x: msX, y: msY, radius: 11 });
    labelRequests.push({
      id: "ef-maxsharpe",
      text: isCompact ? "MaxSR" : "Max Sharpe",
      anchorX: msX,
      anchorY: msY,
      pointRadius: 10,
      priority: 10,
      color: msColor
    });
  }

  panelGroup.appendChild(clipped);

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

  // Add frontier line beads as repel obstacles
  const step = Math.max(1, Math.floor(result.frontier.length / 18));
  for (let i = 0; i < result.frontier.length; i += step) {
    const pt = result.frontier[i];
    const px = xScale.scale(pt.volatility);
    const py = yScale.scale(pt.expectedReturn);
    if (Number.isFinite(px) && Number.isFinite(py)) {
      obstacles.push({ x: px, y: py, radius: 4 });
    }
  }

  const visibleLabelCount = renderRepelLabels(
    panelGroup,
    labelRequests,
    {
      left: panelRect.x,
      top: panelRect.y,
      right: panelRect.x + panelRect.width,
      bottom: panelRect.y + panelRect.height
    },
    spec,
    theme,
    obstacles
  );

  // Summary badge (Sharpe & Rf)
  const badgeText = isCompact
    ? `SR ${formatNum(maxS.sharpe, 2)} | ${rfShortLabel} ${formatRate(result.riskFreeRate)}`
    : `Max Sharpe: ${formatNum(maxS.sharpe, 2)}  •  ${rfShortLabel}: ${formatRate(result.riskFreeRate)}  •  ◆ MinVar  ★ Tangency  ┄ CAL`;
  const badgeFontSize = isCompact ? 8 : 9.5;
  const maxBadgeW = Math.max(80, panelRect.width - 12);
  const fullBadgeW = badgeText.length * badgeFontSize * 0.56 + 18;
  const badgeW = Math.min(maxBadgeW, fullBadgeW);
  const renderedBadge =
    fullBadgeW <= maxBadgeW
      ? badgeText
      : truncateLabel(badgeText, Math.max(10, Math.floor((badgeW - 14) / (badgeFontSize * 0.56))));
  const badgeH = isCompact ? 16 : 19;
  const badgeX = safeNum(panelRect.x + 6);
  const badgeY = safeNum(panelRect.y + 6);

  const badgeGroup = elSvg("g", { class: "ggbi-ef-badge" });
  badgeGroup.appendChild(
    elSvg("rect", {
      x: badgeX,
      y: badgeY,
      width: Math.max(0, safeNum(badgeW)),
      height: badgeH,
      rx: 3,
      fill: theme.panelBackground,
      stroke: hc ? (highContrast?.foreground ?? theme.panelBorder) : theme.axisLine,
      "stroke-width": 0.9,
      opacity: 0.92
    })
  );
  badgeGroup.appendChild(
    elSvg(
      "text",
      {
        x: safeNum(badgeX + 7),
        y: safeNum(badgeY + badgeH * 0.68),
        fill: theme.textPrimary,
        "font-family": theme.fontFamily,
        "font-size": badgeFontSize,
        "font-weight": "600"
      },
      renderedBadge
    )
  );
  panelGroup.appendChild(badgeGroup);

  // Compact interactive asset legend (bottom-right) for cross-filtering by asset
  if (!isCompact && panelRect.width >= 360 && result.assets.length >= 2 && result.assets.length <= 8) {
    const lf = 8.5;
    const lh = 12;
    const legW = Math.min(126, panelRect.width * 0.28);
    const legH = result.assets.length * lh + 8;
    const lx = panelRect.x + panelRect.width - legW - 6;
    const ly = panelRect.y + panelRect.height - legH - 6;
    if (ly > badgeY + badgeH + 6) {
      const leg = elSvg("g", { class: "ggbi-ef-legend" });
      leg.appendChild(
        elSvg("rect", {
          x: safeNum(lx),
          y: safeNum(ly),
          width: safeNum(legW),
          height: safeNum(legH),
          rx: 3,
          fill: theme.panelBackground,
          stroke: hc ? (highContrast?.foreground ?? theme.panelBorder) : theme.panelBorder,
          "stroke-width": 0.8,
          opacity: 0.9
        })
      );
      result.assets.forEach((asset, i) => {
        const iy = ly + 9 + i * lh;
        const color = hc
          ? (highContrast?.foreground ?? theme.textPrimary)
          : getHighContrastSeriesColor(spec.palette, i, result.assets.length, theme.isDark);
        const itemG = elSvg("g", { class: "ggbi-ef-legend-item" });
        itemG.appendChild(
          elSvg("circle", {
            cx: safeNum(lx + 9),
            cy: safeNum(iy - 2.5),
            r: 3,
            fill: color
          })
        );
        itemG.appendChild(
          elSvg(
            "text",
            {
              x: safeNum(lx + 16),
              y: safeNum(iy + 0.5),
              fill: theme.textPrimary,
              "font-family": theme.fontFamily,
              "font-size": lf
            },
            truncateLabel(asset.name, Math.max(8, Math.floor((legW - 22) / (lf * 0.56))))
          )
        );
        const matchingIds = (grouped.get(asset.name) ?? []).map((e) => e.row.selectionId);
        attachLegendSelection(itemG, asset.name, matchingIds, callbacks);
        leg.appendChild(itemG);
      });
      panelGroup.appendChild(leg);
    }
  }

  return { renderMode: "svg", markCount, visibleLabelCount };
}
