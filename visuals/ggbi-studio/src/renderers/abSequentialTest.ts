import {
  DEFAULT_GG_MLOPS_V6_CONFIG,
  createLinearScale,
  type GGDataRow
} from "@ggbi/core";
import {
  computeAbSequentialTest,
  type AbSequentialDecision,
  type AbSequentialRow
} from "@ggbi/mlops";
import {
  attachMarkInteractivity,
  buildAreaPath,
  buildLinePath,
  buildNumericTicks,
  createStyledYScale,
  drawAxesAndGrid,
  drawCustomReferenceLines,
  drawValueDataLabels,
  elSvg,
  formatNum,
  formatPEquation,
  formatPValue,
  getHighContrastSeriesColor,
  getStatusPalette,
  safeNum,
  truncateLabel,
  type AxisTick
} from "./svgHelpers";
import type { PanelRenderContext, PanelRenderResult } from "./types";

function formatDecisionLabel(decision: AbSequentialDecision): { label: string; glyph: string } {
  switch (decision) {
    case "winner_a":
      return { label: "WINNER A", glyph: "✓" };
    case "winner_b":
      return { label: "WINNER B", glyph: "✓" };
    case "futility":
      return { label: "FUTILITY", glyph: "⊘" };
    case "continue":
    default:
      return { label: "CONTINUE", glyph: "…" };
  }
}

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

export function renderAbSequentialTest<TSelectionId>(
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
    callbacks,
    clipId
  } = ctx;

  const cfg = spec.mlopsV6 ?? DEFAULT_GG_MLOPS_V6_CONFIG;
  const alpha =
    Number.isFinite(cfg.abAlpha) && cfg.abAlpha > 0 && cfg.abAlpha < 0.5
      ? cfg.abAlpha
      : 0.05;

  const isCompact = panelRect.width < 320 || panelRect.height < 180;
  const hc = Boolean(highContrast?.isHighContrast);
  const safeW = Math.max(10, safeNum(panelRect.width, 100));
  const safeH = Math.max(10, safeNum(panelRect.height, 100));
  const safeRect = { x: safeNum(panelRect.x), y: safeNum(panelRect.y), width: safeW, height: safeH };
  const palette = getStatusPalette(theme, highContrast);

  const xTitle = columnLabels.x ?? "Sequential Step";
  const yTitle = "Pooled z-statistic (OBF Bounds)";

  const abRows: AbSequentialRow[] = [];
  const stepRepRow = new Map<string, GGDataRow<TSelectionId>>();

  for (let i = 0; i < rows.length; i++) {
    const row = rows[i];
    if (row.x === null || row.x === undefined || String(row.x).trim() === "") {
      continue;
    }
    const rawVariant =
      row.color !== null && row.color !== undefined && String(row.color).trim() !== ""
        ? row.color
        : row.label;
    if (rawVariant === null || rawVariant === undefined || String(rawVariant).trim() === "") {
      continue;
    }
    if (typeof row.y !== "number" || !Number.isFinite(row.y)) {
      continue;
    }
    if (typeof row.y2 !== "number" || !Number.isFinite(row.y2)) {
      continue;
    }
    const stepVal =
      row.x instanceof Date ? row.x.toISOString().slice(0, 10) : row.x;
    const stepKey = String(stepVal);
    abRows.push({
      step: stepVal,
      variant: String(rawVariant),
      conversions: row.y,
      visitors: row.y2
    });
    if (!stepRepRow.has(stepKey)) {
      stepRepRow.set(stepKey, row);
    }
  }

  if (abRows.length === 0) {
    return renderEmpty(
      ctx as PanelRenderContext<unknown>,
      xTitle,
      yTitle,
      "Bind Step (X), Variant (Color/Label), Conversions (Y), Visitors (Y2)"
    );
  }

  const result = computeAbSequentialTest(abRows, { alpha });
  if (result.steps.length === 0) {
    return renderEmpty(
      ctx as PanelRenderContext<unknown>,
      xTitle,
      yTitle,
      "Need two distinct variants across sequential steps"
    );
  }

  const steps = result.steps;
  const xMin = steps.length === 1 ? -0.5 : 0;
  const xMax = steps.length === 1 ? 0.5 : steps.length - 1;

  let maxAbsZ = 2.5;
  for (const s of steps) {
    if (Number.isFinite(s.zStat)) maxAbsZ = Math.max(maxAbsZ, Math.abs(s.zStat));
    if (Number.isFinite(s.zBound)) maxAbsZ = Math.max(maxAbsZ, Math.abs(s.zBound));
  }
  const yMax = Math.min(9, maxAbsZ * 1.12);
  const yMin = -yMax;

  const xScale = createLinearScale([xMin, xMax], [safeRect.x, safeRect.x + safeW]);
  const yScale = createStyledYScale([yMin, yMax], safeRect.y + safeH, safeRect.y, spec.styling);

  const maxXTicks = isCompact ? 4 : Math.min(8, steps.length);
  const tickStride = Math.max(1, Math.ceil(steps.length / maxXTicks));
  const xTicks: AxisTick[] = [];
  for (let i = 0; i < steps.length; i++) {
    if (i % tickStride === 0 || i === steps.length - 1) {
      xTicks.push({
        pos: safeNum(xScale.scale(steps.length === 1 ? 0 : i)),
        label: steps[i].step
      });
    }
  }

  drawAxesAndGrid(panelGroup, safeRect, theme, {
    xTicks,
    yTicks: buildNumericTicks(yScale, safeH, 1),
    xTitle: ctx.panelCount === 1 && !isCompact ? xTitle : undefined,
    yTitle: ctx.panelCount === 1 && !isCompact ? yTitle : undefined,
    rotateXLabels: xTicks.length > 5
  });

  const zColor = hc
    ? (highContrast?.foreground ?? "#FFFFFF")
    : getHighContrastSeriesColor(spec.palette, 0, 3, theme.isDark);
  const boundColor = hc
    ? (highContrast?.hyperlink ?? highContrast?.foreground ?? "#FFFF00")
    : palette.alarm;

  const clipped = elSvg("g", { class: "ggbi-marks", "clip-path": `url(#${clipId})` });
  let markCount = 0;

  const stepX = (idx: number): number =>
    safeNum(xScale.scale(steps.length === 1 ? 0 : idx));

  const upperPts = steps.map((s, i) => ({ x: stepX(i), y: safeNum(yScale.scale(s.zBound)) }));
  const lowerPts = steps.map((s, i) => ({ x: stepX(i), y: safeNum(yScale.scale(-s.zBound)) }));
  const topEdge = steps.map((_, i) => ({ x: stepX(i), y: safeNum(yScale.scale(yMax)) }));
  const botEdge = steps.map((_, i) => ({ x: stepX(i), y: safeNum(yScale.scale(yMin)) }));

  // Shaded significance zones outside ±zBound
  const upperZoneD = buildAreaPath(topEdge, upperPts);
  if (upperZoneD) {
    clipped.appendChild(
      elSvg("path", {
        class: "ggbi-ab-sig-zone ggbi-ab-sig-zone-upper",
        d: upperZoneD,
        fill: boundColor,
        "fill-opacity": hc ? 0.14 : 0.12
      })
    );
  }
  const lowerZoneD = buildAreaPath(lowerPts, botEdge);
  if (lowerZoneD) {
    clipped.appendChild(
      elSvg("path", {
        class: "ggbi-ab-sig-zone ggbi-ab-sig-zone-lower",
        d: lowerZoneD,
        fill: boundColor,
        "fill-opacity": hc ? 0.14 : 0.12
      })
    );
  }

  // Zero baseline
  const yZero = safeNum(yScale.scale(0));
  clipped.appendChild(
    elSvg("line", {
      class: "ggbi-ab-zero-line",
      x1: safeRect.x,
      y1: yZero,
      x2: safeRect.x + safeW,
      y2: yZero,
      stroke: theme.textMuted,
      "stroke-width": 1.2,
      "stroke-dasharray": "4,4"
    })
  );

  // Upper & lower O'Brien-Fleming boundary curves
  const upperLineD = buildLinePath(upperPts);
  if (upperLineD) {
    clipped.appendChild(
      elSvg("path", {
        class: "ggbi-ab-bound-upper",
        d: upperLineD,
        fill: "none",
        stroke: boundColor,
        "stroke-width": 1.7,
        "stroke-dasharray": "6,3"
      })
    );
  }
  const lowerLineD = buildLinePath(lowerPts);
  if (lowerLineD) {
    clipped.appendChild(
      elSvg("path", {
        class: "ggbi-ab-bound-lower",
        d: lowerLineD,
        fill: "none",
        stroke: boundColor,
        "stroke-width": 1.7,
        "stroke-dasharray": "6,3"
      })
    );
  }

  // Running z-statistic trajectory
  const zPts = steps.map((s, i) => ({
    x: stepX(i),
    y: safeNum(yScale.scale(s.zStat))
  }));
  const zLineD = buildLinePath(zPts);
  if (zLineD) {
    clipped.appendChild(
      elSvg("path", {
        class: "ggbi-ab-z-line",
        d: zLineD,
        fill: "none",
        stroke: zColor,
        "stroke-width": isCompact ? 2 : 2.6,
        "stroke-linecap": "round",
        "stroke-linejoin": "round"
      })
    );
  }

  // Interactive step markers
  const fallbackRow = rows[0];
  for (let i = 0; i < steps.length; i++) {
    const s = steps[i];
    const isStopped = result.stoppedAtStep === s.step;
    const isCrossed = s.crossed !== "none";
    const repRow = stepRepRow.get(s.step) ?? fallbackRow;
    const cx = stepX(i);
    const cy = safeNum(yScale.scale(s.zStat));
    const liftStr =
      s.relativeLiftPct !== null && Number.isFinite(s.relativeLiftPct)
        ? `${s.relativeLiftPct >= 0 ? "+" : ""}${formatNum(s.relativeLiftPct, 2)}%`
        : "—";

    const dot = elSvg("circle", {
      class: isStopped
        ? "ggbi-ab-step-point ggbi-ab-stopped-point"
        : isCrossed
          ? "ggbi-ab-step-point ggbi-ab-crossed-point"
          : "ggbi-ab-step-point",
      cx,
      cy,
      r: isStopped ? (isCompact ? 4.4 : 5.8) : isCompact ? 2.8 : 3.9,
      fill: isCrossed ? boundColor : zColor,
      stroke: theme.panelBackground,
      "stroke-width": isStopped ? 1.8 : 1.2
    });
    attachMarkInteractivity(dot, {
      rowIndex: repRow.rowIndex,
      ariaLabel: `Step ${s.step}: z=${formatNum(s.zStat, 2)}, OBF bound ±${formatNum(s.zBound, 2)}, p=${formatPValue(s.pValue)}, lift ${liftStr}`,
      selectionId: repRow.selectionId,
      tooltip: {
        items: [
          { displayName: xTitle, value: s.step },
          { displayName: "Info Fraction", value: `${formatNum(s.infoFraction * 100, 0)}%` },
          { displayName: `${result.variantA ?? "A"} Rate`, value: `${formatNum(s.rateA * 100, 2)}% (${s.conversionsA}/${s.visitorsA})` },
          { displayName: `${result.variantB ?? "B"} Rate`, value: `${formatNum(s.rateB * 100, 2)}% (${s.conversionsB}/${s.visitorsB})` },
          { displayName: "Relative Lift", value: liftStr },
          { displayName: "z-stat / ±Bound", value: `${formatNum(s.zStat, 3)} / ±${formatNum(s.zBound, 3)}` },
          { displayName: "Two-sided p", value: formatPValue(s.pValue) },
          { displayName: "Boundary", value: s.crossed === "none" ? "Inside" : s.crossed.toUpperCase() }
        ],
        selectionId: repRow.selectionId
      },
      callbacks,
      theme,
      highContrast,
      baseOpacity: 0.96
    });
    clipped.appendChild(dot);
    markCount++;
  }

  panelGroup.appendChild(clipped);

  drawValueDataLabels(
    panelGroup,
    zPts.map((p, i) => ({ x: p.x, y: p.y, value: steps[i].zStat })),
    safeRect,
    theme,
    spec.styling,
    highContrast
  );
  drawCustomReferenceLines(
    panelGroup,
    safeRect,
    theme,
    spec.styling,
    {
      xScale: (v) => xScale.scale(v),
      yScale: (v) => yScale.scale(v)
    },
    highContrast
  );

  // Decision badge
  const { label: decisionLabel, glyph } = formatDecisionLabel(result.decision);
  const latest = result.finalStep;
  const liftStr =
    latest && latest.relativeLiftPct !== null && Number.isFinite(latest.relativeLiftPct)
      ? `${latest.relativeLiftPct >= 0 ? "+" : ""}${formatNum(latest.relativeLiftPct, 1)}%`
      : "—";
  const badgeBorderColor =
    result.decision === "winner_a" || result.decision === "winner_b"
      ? palette.ok
      : result.decision === "futility"
        ? palette.warning
        : theme.panelBorder;
  const badgeFontSize = isCompact ? 8 : 9.5;
  const badgeLines = isCompact
    ? [`${glyph} ${decisionLabel} · ${formatPEquation(latest?.pValue)} · ${liftStr}`]
    : [
        `${glyph} ${decisionLabel}${result.stoppedAtStep ? ` @ ${result.stoppedAtStep}` : ""}`,
        `${formatPEquation(latest?.pValue)}   Lift ${liftStr}   α = ${formatNum(result.alpha, 3)}`
      ];
  const maxLen = Math.max(...badgeLines.map((l) => l.length));
  const badgeW = Math.min(safeW - 10, Math.max(isCompact ? 120 : 182, maxLen * badgeFontSize * 0.56 + 14));
  const lineH = badgeFontSize + 4;
  const badgeH = badgeLines.length * lineH + 8;
  const bx = safeNum(safeRect.x + 6);
  const by = safeNum(safeRect.y + 6);

  const badge = elSvg("g", { class: "ggbi-mlops-badge ggbi-ab-decision-badge" });
  badge.appendChild(
    elSvg("rect", {
      x: bx,
      y: by,
      width: Math.max(0, safeNum(badgeW)),
      height: Math.max(0, safeNum(badgeH)),
      rx: 4,
      fill: hc ? (highContrast?.background ?? "#000000") : theme.panelBackground,
      "fill-opacity": hc ? 1 : 0.94,
      stroke: hc ? (highContrast?.foreground ?? "#FFFFFF") : badgeBorderColor,
      "stroke-width": hc ? 1.6 : 1.3
    })
  );
  const maxChars = Math.max(8, Math.floor((badgeW - 12) / (badgeFontSize * 0.55)));
  badgeLines.forEach((line, idx) => {
    badge.appendChild(
      elSvg(
        "text",
        {
          x: safeNum(bx + 7),
          y: safeNum(by + 5 + (idx + 1) * lineH - 3),
          fill: idx === 0 ? theme.textPrimary : theme.textSecondary,
          "font-family": theme.fontFamily,
          "font-size": badgeFontSize,
          "font-weight": idx === 0 ? "700" : "400"
        },
        truncateLabel(line, maxChars)
      )
    );
  });
  panelGroup.appendChild(badge);

  return {
    renderMode: "svg",
    markCount,
    visibleLabelCount: badgeLines.length
  };
}
