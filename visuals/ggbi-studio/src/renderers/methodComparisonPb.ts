import { computeMethodComparison } from "@ggbi/clinical";
import { createLinearScale } from "@ggbi/core";
import { renderRepelLabels, type RepelTextRequest } from "./repelOverlay";
import {
  attachMarkInteractivity,
  buildAreaPath,
  buildNumericTicks,
  buildRowTooltip,
  createStyledYScale,
  drawAxesAndGrid,
  drawCustomReferenceLines,
  elSvg,
  extentOf,
  formatNum,
  formatPEquation,
  safeNum,
  toNumericX
} from "./svgHelpers";
import type { PanelRenderContext, PanelRenderResult } from "./types";

export function renderMethodComparisonPb<TSelectionId>(
  ctx: PanelRenderContext<TSelectionId>
): PanelRenderResult {
  const { panelGroup, panelRect, rows, spec, theme, columnLabels, highContrast, callbacks, clipId } = ctx;
  const method = spec.surveyEconV7?.pbMethod ?? "passing_bablok";
  const lambda = spec.surveyEconV7?.demingLambda ?? 1.0;

  const valid = rows
    .map((row) => {
      const xv = toNumericX(row.x);
      const yv = typeof row.y === "number" && Number.isFinite(row.y) ? row.y : null;
      if (xv === null || yv === null) return null;
      return { row, x: xv, y: yv };
    })
    .filter((d): d is { row: typeof rows[number]; x: number; y: number } => d !== null);

  const fit = computeMethodComparison(
    valid.map((d) => d.x),
    valid.map((d) => d.y),
    { method, demingLambda: lambda }
  );

  if (!fit) {
    panelGroup.appendChild(
      elSvg(
        "text",
        {
          x: safeNum(panelRect.x + panelRect.width * 0.5),
          y: safeNum(panelRect.y + panelRect.height * 0.5),
          fill: theme.textSecondary,
          "font-family": theme.fontFamily,
          "font-size": theme.fontSizeLabel,
          "text-anchor": "middle"
        },
        "Bind >= 3 paired numeric rows: X (Reference), Y (New Method)"
      )
    );
    return { renderMode: "svg", markCount: 0, visibleLabelCount: 0 };
  }

  const allVals = [...valid.map((d) => d.x), ...valid.map((d) => d.y)];
  const [domMin, domMax] = extentOf(allVals, 0.08);
  const xScale = createLinearScale([domMin, domMax], [panelRect.x, panelRect.x + panelRect.width]);
  const yScale = createStyledYScale([domMin, domMax], panelRect.y + panelRect.height, panelRect.y, spec.styling);

  drawAxesAndGrid(panelGroup, panelRect, theme, {
    xTicks: buildNumericTicks(xScale, panelRect.width, 2),
    yTicks: buildNumericTicks(yScale, panelRect.height, 2),
    xTitle: ctx.panelCount === 1 ? (columnLabels.x ?? "Reference Method") : undefined,
    yTitle: ctx.panelCount === 1 ? (columnLabels.y ?? "New Method") : undefined
  });

  const clipped = elSvg("g", { class: "ggbi-pb-layer", "clip-path": `url(#${clipId})` });
  const regColor = highContrast?.isHighContrast ? (highContrast.hyperlink ?? highContrast.foreground) : "#0072B2";
  const idColor = highContrast?.isHighContrast ? highContrast.foreground : theme.textSecondary;

  // 95% CI ribbon across domain
  const sampleXs = [domMin, (domMin + domMax) * 0.5, domMax];
  const upper = sampleXs.map((x) => ({
    x: xScale.scale(x),
    y: yScale.scale(Math.max(fit.slopeCiLower * x + fit.interceptCiLower, fit.slopeCiUpper * x + fit.interceptCiUpper))
  }));
  const lower = sampleXs.map((x) => ({
    x: xScale.scale(x),
    y: yScale.scale(Math.min(fit.slopeCiLower * x + fit.interceptCiLower, fit.slopeCiUpper * x + fit.interceptCiUpper))
  }));
  clipped.appendChild(
    elSvg("path", {
      class: "ggbi-pb-ci",
      d: buildAreaPath(upper, lower),
      fill: regColor,
      "fill-opacity": 0.14,
      stroke: "none"
    })
  );

  // Identity line y = x
  clipped.appendChild(
    elSvg("line", {
      class: "ggbi-pb-identity",
      x1: safeNum(xScale.scale(domMin)),
      y1: safeNum(yScale.scale(domMin)),
      x2: safeNum(xScale.scale(domMax)),
      y2: safeNum(yScale.scale(domMax)),
      stroke: idColor,
      "stroke-width": 1.2,
      "stroke-dasharray": "5,3"
    })
  );

  // Regression line
  clipped.appendChild(
    elSvg("line", {
      class: "ggbi-pb-line",
      x1: safeNum(xScale.scale(domMin)),
      y1: safeNum(yScale.scale(fit.slope * domMin + fit.intercept)),
      x2: safeNum(xScale.scale(domMax)),
      y2: safeNum(yScale.scale(fit.slope * domMax + fit.intercept)),
      stroke: regColor,
      "stroke-width": 2.2
    })
  );

  const labelRequests: RepelTextRequest[] = [];
  valid.forEach((d, idx) => {
    const px = safeNum(xScale.scale(d.x));
    const py = safeNum(yScale.scale(d.y));
    const circle = elSvg("circle", {
      class: "ggbi-pb-point",
      cx: px,
      cy: py,
      r: 4,
      fill: highContrast?.isHighContrast ? highContrast.foreground : "#009E73",
      stroke: theme.panelBackground,
      "stroke-width": 0.9
    });
    attachMarkInteractivity(circle, {
      rowIndex: d.row.rowIndex ?? idx,
      ariaLabel: `${formatNum(d.x, 2)} vs ${formatNum(d.y, 2)}`,
      selectionId: d.row.selectionId,
      tooltip: buildRowTooltip(d.row, columnLabels),
      callbacks,
      theme,
      highContrast,
      baseOpacity: 0.88
    });
    clipped.appendChild(circle);

    if (d.row.label !== null && d.row.label !== undefined && String(d.row.label).trim() !== "") {
      const residual = Math.abs(d.y - (fit.slope * d.x + fit.intercept));
      labelRequests.push({
        id: `pb-${d.row.rowIndex ?? idx}`,
        text: String(d.row.label),
        anchorX: px,
        anchorY: py,
        pointRadius: 5,
        priority: residual,
        color: theme.textPrimary
      });
    }
  });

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

  let visibleLabelCount = 0;
  if (labelRequests.length > 0 && panelRect.width >= 160 && panelRect.height >= 100) {
    visibleLabelCount = renderRepelLabels(
      panelGroup,
      labelRequests,
      {
        left: panelRect.x + 4,
        top: panelRect.y + 4,
        right: panelRect.x + panelRect.width - 4,
        bottom: panelRect.y + panelRect.height - 4
      },
      spec,
      theme,
      [],
      { maxLabels: 25 }
    );
  }

  // Equation, CIs & bias summary card
  if (panelRect.width >= 260) {
    const title = fit.method === "deming" ? `Deming (λ=${formatNum(fit.lambda, 2)})` : "Passing-Bablok";
    const eq = `y = ${formatNum(fit.slope, 3)}x ${fit.intercept >= 0 ? "+" : "-"} ${formatNum(Math.abs(fit.intercept), 3)}`;
    const slopeCi = `Slope 95% CI: [${formatNum(fit.slopeCiLower, 3)}, ${formatNum(fit.slopeCiUpper, 3)}]${fit.proportionalBias ? " (Prop. bias)" : ""}`;
    const intCi = `Int 95% CI: [${formatNum(fit.interceptCiLower, 3)}, ${formatNum(fit.interceptCiUpper, 3)}]${fit.constantBias ? " (Const. bias)" : ""}`;
    const lin = `r = ${formatNum(fit.r, 4)} | Cusum ${formatPEquation(fit.cusumPValue)} (${fit.isLinear ? "Linear ✓" : "Non-linear ⚠"})`;

    const bx = panelRect.x + 10;
    const by = panelRect.y + 8;
    const bw = Math.min(panelRect.width - 20, 325);
    const badge = elSvg("g", { class: "ggbi-pb-badge" });
    badge.appendChild(
      elSvg("rect", {
        x: safeNum(bx),
        y: safeNum(by),
        width: safeNum(bw),
        height: 60,
        rx: 5,
        fill: theme.panelBackground,
        "fill-opacity": 0.92,
        stroke: fit.isLinear ? theme.gridMajor : "#D55E00",
        "stroke-width": 1.1
      })
    );
    badge.appendChild(elSvg("text", { x: safeNum(bx + 8), y: safeNum(by + 13), fill: theme.textPrimary, "font-family": theme.fontFamily, "font-size": 10, "font-weight": "700" }, `${title}: ${eq}`));
    badge.appendChild(elSvg("text", { x: safeNum(bx + 8), y: safeNum(by + 27), fill: theme.textSecondary, "font-family": theme.fontFamily, "font-size": 9 }, slopeCi));
    badge.appendChild(elSvg("text", { x: safeNum(bx + 8), y: safeNum(by + 40), fill: theme.textSecondary, "font-family": theme.fontFamily, "font-size": 9 }, intCi));
    badge.appendChild(elSvg("text", { x: safeNum(bx + 8), y: safeNum(by + 53), fill: fit.isLinear ? "#009E73" : "#D55E00", "font-family": theme.fontFamily, "font-size": 9, "font-weight": "600" }, lin));
    panelGroup.appendChild(badge);
  }

  return { renderMode: "svg", markCount: valid.length, visibleLabelCount };
}
