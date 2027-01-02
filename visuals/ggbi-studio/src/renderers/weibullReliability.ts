import {
  DEFAULT_GG_RELIABILITY_V5_CONFIG,
  createLinearScale,
  type GGDataRow
} from "@ggbi/core";
import { computeWeibullAnalysis, type WeibullRecord, type WeibullRegime } from "@ggbi/reliability";
import {
  attachMarkInteractivity,
  buildAreaPath,
  buildLinePath,
  buildRowTooltip,
  drawAxesAndGrid,
  drawCustomReferenceLines,
  elSvg,
  formatNum,
  formatRoleValue,
  getHighContrastSeriesColor,
  safeNum,
  toNumericX,
  type AxisTick
} from "./svgHelpers";
import type { PanelRenderContext, PanelRenderResult } from "./types";

const PROB_TICKS_PCT: readonly number[] = [1, 5, 10, 50, 90, 99];

function probToWeibullY(prob: number): number {
  const p = Math.min(1 - 1e-6, Math.max(1e-6, prob));
  return Math.log(-Math.log(1 - p));
}

function survivalToWeibullY(survival: number): number {
  const s = Math.min(1 - 1e-6, Math.max(1e-6, survival));
  return Math.log(-Math.log(s));
}

function formatRegimeLabel(regime: WeibullRegime): string {
  switch (regime) {
    case "infant_mortality":
      return "Infant Mortality (β < 0.9)";
    case "random":
      return "Random Failures (0.9 ≤ β ≤ 1.1)";
    case "wear_out":
      return "Wear-Out (β > 1.1)";
  }
}

function formatRegimeShort(regime: WeibullRegime): string {
  switch (regime) {
    case "infant_mortality":
      return "Infant";
    case "random":
      return "Random";
    case "wear_out":
      return "Wear-Out";
  }
}

function parseEventFlag(raw: unknown): 0 | 1 {
  if (raw === null || raw === undefined) {
    return 1;
  }
  if (typeof raw === "number" && Number.isFinite(raw)) {
    return raw === 0 ? 0 : 1;
  }
  if (typeof raw === "string") {
    const trimmed = raw.trim().toLowerCase();
    if (trimmed === "" || trimmed === "1" || trimmed === "true" || trimmed === "fail" || trimmed === "failure") {
      return 1;
    }
    if (trimmed === "0" || trimmed === "false" || trimmed === "censored" || trimmed === "right-censored") {
      return 0;
    }
    const parsed = Number(trimmed);
    if (Number.isFinite(parsed)) {
      return parsed === 0 ? 0 : 1;
    }
  }
  return 1;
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

export function renderWeibullReliability<TSelectionId>(
  ctx: PanelRenderContext<TSelectionId>
): PanelRenderResult {
  const { panelGroup, panelRect, rows, spec, theme, columnLabels, columnFormats, highContrast, callbacks, clipId } = ctx;
  const relCfg = spec.reliabilityV5 ?? DEFAULT_GG_RELIABILITY_V5_CONFIG;
  const confidence = Number.isFinite(relCfg.weibullConfidence)
    ? Math.min(0.9999, Math.max(0.5, relCfg.weibullConfidence))
    : 0.95;

  const isCompact = panelRect.width < 320 || panelRect.height < 180;
  const xLabelTitle = columnLabels.x ?? columnLabels.y ?? "Time (ln scale)";
  const yLabelTitle = "Cumulative Failure (%)";

  interface ParsedEntry {
    row: GGDataRow<TSelectionId>;
    time: number;
    event: 0 | 1;
  }

  const parsed: ParsedEntry[] = [];
  let hasPositiveX = false;
  for (let i = 0; i < rows.length; i++) {
    const row = rows[i];
    const xNum = toNumericX(row.x);
    const yNum = typeof row.y === "number" && Number.isFinite(row.y) ? row.y : null;
    if (xNum !== null && xNum > 0) {
      hasPositiveX = true;
    }
    const time =
      xNum !== null && xNum > 0
        ? xNum
        : yNum !== null && yNum > 0
          ? yNum
          : null;
    if (time === null || !Number.isFinite(time) || time <= 0) {
      continue;
    }
    const event = parseEventFlag(row.y2);
    parsed.push({ row, time, event });
  }
  const timeRole: "x" | "y" = hasPositiveX ? "x" : "y";
  const fmtTime = (value: number, maxDecimals: number): string =>
    formatRoleValue(timeRole, value, maxDecimals, columnFormats?.[timeRole]);

  // Sort identically to computeWeibullAnalysis so plotPoints match source rows 1:1.
  parsed.sort((a, b) => (a.time !== b.time ? a.time - b.time : b.event - a.event));
  const failureEntries = parsed.filter((p) => p.event === 1);
  const censoredEntries = parsed.filter((p) => p.event === 0);

  if (failureEntries.length === 0) {
    return renderEmpty(
      ctx as PanelRenderContext<unknown>,
      xLabelTitle,
      yLabelTitle,
      "Bind positive Time (X or Y) and optional Event 0/1 (Y2)"
    );
  }

  const records: WeibullRecord[] = parsed.map((p) => ({ time: p.time, event: p.event }));
  let result;
  try {
    result = computeWeibullAnalysis(records, { confidence, curvePoints: 64 });
  } catch {
    return renderEmpty(
      ctx as PanelRenderContext<unknown>,
      xLabelTitle,
      yLabelTitle,
      "Unable to fit Weibull model (need ≥1 valid failure)"
    );
  }

  const lnTimes: number[] = [];
  for (const pt of result.plotPoints) {
    if (Number.isFinite(pt.lnTime)) lnTimes.push(pt.lnTime);
  }
  for (const fp of result.fittedLine) {
    if (Number.isFinite(fp.lnTime)) lnTimes.push(fp.lnTime);
  }
  for (const ce of censoredEntries) {
    const lt = Math.log(ce.time);
    if (Number.isFinite(lt)) lnTimes.push(lt);
  }

  const minLn = Math.min(...lnTimes);
  const maxLn = Math.max(...lnTimes);
  const xSpan = maxLn - minLn > 1e-6 ? maxLn - minLn : 1;
  const xMin = minLn - xSpan * 0.08;
  const xMax = maxLn + xSpan * 0.08;

  const yValues: number[] = [];
  for (const pt of result.plotPoints) {
    if (Number.isFinite(pt.lnNegLnSurvival)) yValues.push(pt.lnNegLnSurvival);
  }
  for (const fp of result.fittedLine) {
    if (Number.isFinite(fp.lnNegLnSurvival)) yValues.push(fp.lnNegLnSurvival);
  }
  // Anchor y domain to cover readable probability ticks without blowing up on extreme CI tails.
  const yMinCore = Math.min(probToWeibullY(0.01), ...yValues) - 0.35;
  const yMaxCore = Math.max(probToWeibullY(0.95), ...yValues) + 0.35;
  const yMin = Math.max(-7.5, yMinCore);
  const yMax = Math.min(2.6, yMaxCore > yMin + 0.5 ? yMaxCore : yMin + 2);

  const safeW = Math.max(10, safeNum(panelRect.width, 100));
  const safeH = Math.max(10, safeNum(panelRect.height, 100));
  const xScale = createLinearScale([xMin, xMax], [panelRect.x, panelRect.x + safeW]);
  const yScale = createLinearScale([yMin, yMax], [panelRect.y + safeH, panelRect.y]);

  const xRawTicks = xScale.ticks(isCompact ? 3 : 6);
  const xTicks: AxisTick[] = xRawTicks
    .map((lt) => ({
      pos: safeNum(xScale.scale(lt)),
      label: fmtTime(Math.exp(lt), Math.exp(lt) >= 100 ? 0 : 1)
    }))
    .filter((t) => Number.isFinite(t.pos));

  const yTicks: AxisTick[] = PROB_TICKS_PCT
    .map((pct) => ({
      pos: safeNum(yScale.scale(probToWeibullY(pct / 100))),
      label: `${pct}%`
    }))
    .filter((t) => Number.isFinite(t.pos) && t.pos >= panelRect.y - 1 && t.pos <= panelRect.y + safeH + 1);

  drawAxesAndGrid(panelGroup, panelRect, theme, {
    xTicks,
    yTicks,
    xTitle: ctx.panelCount === 1 && !isCompact ? xLabelTitle : undefined,
    yTitle: ctx.panelCount === 1 && !isCompact ? yLabelTitle : undefined
  });

  const hc = highContrast?.isHighContrast;
  const lineColor = hc
    ? highContrast.foreground
    : getHighContrastSeriesColor(spec.palette, 0, 3, theme.isDark);
  const dotColor = hc
    ? (highContrast.hyperlink ?? highContrast.foreground)
    : getHighContrastSeriesColor(spec.palette, 1, 3, theme.isDark);
  const bandColor = hc ? highContrast.foreground : lineColor;

  const clipped = elSvg("g", { class: "ggbi-marks", "clip-path": `url(#${clipId})` });
  let markCount = 0;

  // Reference horizontal dashed guide lines at B10 (10%) and B50 (50%)
  const refLines: Array<{ pct: number; label: string; value: number }> = [
    { pct: 10, label: "B10", value: result.b10 },
    { pct: 50, label: "B50", value: result.b50 }
  ];
  for (const ref of refLines) {
    const ry = safeNum(yScale.scale(probToWeibullY(ref.pct / 100)));
    if (ry >= panelRect.y && ry <= panelRect.y + safeH) {
      clipped.appendChild(
        elSvg("line", {
          class: "ggbi-weibull-ref",
          x1: safeNum(panelRect.x),
          y1: ry,
          x2: safeNum(panelRect.x + safeW),
          y2: ry,
          stroke: theme.axisTick,
          "stroke-width": 1,
          "stroke-dasharray": "4,4",
          opacity: hc ? 0.8 : 0.45
        })
      );
      if (!isCompact && Number.isFinite(ref.value) && ref.value > 0) {
        const rx = safeNum(xScale.scale(Math.log(ref.value)));
        if (rx >= panelRect.x + 8 && rx <= panelRect.x + safeW - 8) {
          clipped.appendChild(
            elSvg("line", {
              class: "ggbi-weibull-b-drop",
              x1: rx,
              y1: ry,
              x2: rx,
              y2: safeNum(panelRect.y + safeH),
              stroke: lineColor,
              "stroke-width": 1,
              "stroke-dasharray": "3,3",
              opacity: hc ? 0.8 : 0.45
            })
          );
          clipped.appendChild(
            elSvg(
              "text",
              {
                class: "ggbi-weibull-b-label",
                x: safeNum(Math.min(panelRect.x + safeW - 4, rx + 4)),
                y: safeNum(panelRect.y + safeH - 6),
                fill: theme.textSecondary,
                "font-family": theme.fontFamily,
                "font-size": 9
              },
              `${ref.label}=${fmtTime(ref.value, 1)}`
            )
          );
        }
      }
    }
  }

  // Fisher CI shaded band from curvePoints survivalLower/survivalUpper
  const upperBand: Array<{ x: number; y: number }> = [];
  const lowerBand: Array<{ x: number; y: number }> = [];
  for (const cp of result.curvePoints) {
    if (!Number.isFinite(cp.lnTime)) continue;
    const x = safeNum(xScale.scale(cp.lnTime));
    const wUpper = survivalToWeibullY(cp.survivalLower);
    const wLower = survivalToWeibullY(cp.survivalUpper);
    const yUp = safeNum(yScale.scale(Math.min(yMax + 0.5, Math.max(yMin - 0.5, wUpper))));
    const yLo = safeNum(yScale.scale(Math.min(yMax + 0.5, Math.max(yMin - 0.5, wLower))));
    upperBand.push({ x, y: Math.min(yUp, yLo) });
    lowerBand.push({ x, y: Math.max(yUp, yLo) });
  }
  const bandD = buildAreaPath(upperBand, lowerBand);
  if (bandD) {
    clipped.appendChild(
      elSvg("path", {
        class: "ggbi-weibull-ci-band",
        d: bandD,
        fill: bandColor,
        "fill-opacity": hc ? 0.14 : 0.16,
        stroke: hc ? bandColor : "none",
        "stroke-width": hc ? 0.8 : 0,
        "stroke-dasharray": hc ? "3,3" : undefined
      })
    );
  }

  // Fitted MLE straight line
  const linePts = result.fittedLine
    .filter((fp) => Number.isFinite(fp.lnTime) && Number.isFinite(fp.lnNegLnSurvival))
    .map((fp) => ({
      x: safeNum(xScale.scale(fp.lnTime)),
      y: safeNum(yScale.scale(fp.lnNegLnSurvival))
    }));
  const fitD = buildLinePath(linePts);
  if (fitD) {
    const fitPath = elSvg("path", {
      class: "ggbi-weibull-fit",
      d: fitD,
      fill: "none",
      stroke: lineColor,
      "stroke-width": isCompact ? 1.8 : 2.3
    });
    attachMarkInteractivity(fitPath, {
      rowIndex: failureEntries[0].row.rowIndex,
      ariaLabel: `Weibull MLE fit: beta ${formatNum(result.beta, 2)}, eta ${formatNum(result.eta, 2)}, ${formatRegimeLabel(result.regime)}`,
      selectionId: failureEntries[0].row.selectionId,
      tooltip: {
        items: [
          { displayName: "Model", value: "2-Parameter Weibull MLE" },
          { displayName: "β (Shape)", value: `${formatNum(result.beta, 3)} [${formatNum(result.betaCI.lower, 2)}, ${formatNum(result.betaCI.upper, 2)}]` },
          { displayName: "η (Scale)", value: `${fmtTime(result.eta, 2)} [${fmtTime(result.etaCI.lower, 2)}, ${fmtTime(result.etaCI.upper, 2)}]` },
          { displayName: "B10", value: fmtTime(result.b10, 2) },
          { displayName: "B50", value: fmtTime(result.b50, 2) },
          { displayName: "MTTF", value: fmtTime(result.mttf, 2) },
          { displayName: "Regime", value: formatRegimeLabel(result.regime) },
          { displayName: "R² (rank)", value: formatNum(result.rSquared, 3) },
          { displayName: "CI Level", value: `${formatNum(result.confidence * 100, 0)}%` },
          { displayName: "Failures / Censored", value: `${result.nFailures} / ${result.nCensored}` }
        ],
        selectionId: failureEntries[0].row.selectionId
      },
      callbacks,
      theme,
      highContrast,
      baseOpacity: 1,
      applyOpacity: false
    });
    clipped.appendChild(fitPath);
    markCount++;
  }

  // Right-censored tick marks along bottom edge
  for (let i = 0; i < censoredEntries.length; i++) {
    const ce = censoredEntries[i];
    const cx = safeNum(xScale.scale(Math.log(ce.time)));
    const cyBottom = safeNum(panelRect.y + safeH);
    const tickEl = elSvg("line", {
      class: "ggbi-weibull-censored",
      x1: cx,
      y1: cyBottom - 7,
      x2: cx,
      y2: cyBottom - 1,
      stroke: theme.textMuted,
      "stroke-width": 1.6
    });
    attachMarkInteractivity(tickEl, {
      rowIndex: ce.row.rowIndex,
      ariaLabel: `Right-censored observation at time ${fmtTime(ce.time, 2)}`,
      selectionId: ce.row.selectionId,
      tooltip: buildRowTooltip(ce.row, columnLabels, [
        { displayName: "Status", value: "Right-censored (0)" },
        { displayName: "Time", value: fmtTime(ce.time, 3) }
      ]),
      callbacks,
      theme,
      highContrast,
      baseOpacity: 0.85
    });
    clipped.appendChild(tickEl);
    markCount++;
  }

  // Bernard median-rank scatter dots
  const dotRadius = isCompact ? 3.2 : 4.2;
  for (let i = 0; i < result.plotPoints.length; i++) {
    const pt = result.plotPoints[i];
    const entry = failureEntries[i];
    if (!entry || !Number.isFinite(pt.lnTime) || !Number.isFinite(pt.lnNegLnSurvival)) {
      continue;
    }
    const cx = safeNum(xScale.scale(pt.lnTime));
    const cy = safeNum(yScale.scale(pt.lnNegLnSurvival));
    const dot = elSvg("circle", {
      class: "ggbi-weibull-point",
      cx,
      cy,
      r: dotRadius,
      fill: dotColor,
      stroke: theme.panelBackground,
      "stroke-width": 1.2
    });
    attachMarkInteractivity(dot, {
      rowIndex: entry.row.rowIndex,
      ariaLabel: `Failure at time ${fmtTime(pt.time, 2)}, median rank ${formatNum(pt.medianRank * 100, 1)}%`,
      selectionId: entry.row.selectionId,
      tooltip: buildRowTooltip(entry.row, columnLabels, [
        { displayName: "Time", value: fmtTime(pt.time, 3) },
        { displayName: "Event", value: "Failure (1)" },
        { displayName: "Bernard Rank", value: `${formatNum(pt.medianRank * 100, 2)}%` },
        { displayName: "ln(t)", value: formatNum(pt.lnTime, 3) },
        { displayName: "ln(-ln(1-F))", value: formatNum(pt.lnNegLnSurvival, 3) }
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
    { x: panelRect.x, y: panelRect.y, width: safeW, height: safeH },
    theme,
    spec.styling,
    {
      xScale: (v) => (v > 0 ? xScale.scale(Math.log(v)) : Number.NaN),
      yScale: (v) => yScale.scale(v)
    },
    highContrast
  );

  // KPI Badge (adaptive full vs compact)
  const badgeFontSize = isCompact ? 8.5 : 10;
  const badgeLines = isCompact
    ? [`β=${formatNum(result.beta, 2)} η=${fmtTime(result.eta, 1)} | ${formatRegimeShort(result.regime)}`]
    : [
        `β = ${formatNum(result.beta, 2)}   η = ${fmtTime(result.eta, 1)}   ${formatRegimeShort(result.regime)}`,
        `B10 = ${fmtTime(result.b10, 1)}   B50 = ${fmtTime(result.b50, 1)}   MTTF = ${fmtTime(result.mttf, 1)}`,
        `n = ${result.nFailures}/${result.nTotal} fail · ${formatNum(result.confidence * 100, 0)}% CI · R² = ${formatNum(result.rSquared, 3)}`
      ];

  const maxLineLen = Math.max(...badgeLines.map((l) => l.length));
  const badgeW = Math.min(safeW - 8, Math.max(isCompact ? 110 : 178, maxLineLen * badgeFontSize * 0.56 + 16));
  const lineH = badgeFontSize + 4;
  const badgeH = badgeLines.length * lineH + 10;
  const badgeX = safeNum(panelRect.x + 6);
  const badgeY = safeNum(panelRect.y + 6);

  const badgeGroup = elSvg("g", { class: "ggbi-weibull-kpi-badge" });
  badgeGroup.appendChild(
    elSvg("rect", {
      x: badgeX,
      y: badgeY,
      width: Math.max(0, badgeW),
      height: Math.max(0, badgeH),
      rx: 4,
      fill: theme.panelBackground,
      "fill-opacity": hc ? 1 : 0.92,
      stroke: hc ? highContrast.foreground : theme.panelBorder,
      "stroke-width": hc ? 1.5 : 1
    })
  );
  badgeLines.forEach((line, idx) => {
    badgeGroup.appendChild(
      elSvg(
        "text",
        {
          x: safeNum(badgeX + 8),
          y: safeNum(badgeY + 6 + (idx + 1) * lineH - 3),
          fill: idx === 0 ? theme.textPrimary : theme.textSecondary,
          "font-family": theme.fontFamily,
          "font-size": badgeFontSize,
          "font-weight": idx === 0 ? "600" : "400"
        },
        line
      )
    );
  });
  panelGroup.appendChild(badgeGroup);

  return {
    renderMode: "svg",
    markCount,
    visibleLabelCount: badgeLines.length
  };
}
