import { createLinearScale, type GGDataRow } from "@ggbi/core";
import type { RepelObstacle } from "@ggbi/repel";
import { computeSpiegelhalterFunnel, type FunnelPointInput } from "@ggbi/stats";
import { renderRepelLabels, type RepelTextRequest } from "./repelOverlay";
import {
  attachMarkInteractivity,
  buildLinePath,
  buildNumericTicks,
  buildRowTooltip,
  createStyledYScale,
  drawAxesAndGrid,
  elSvg,
  extentOf,
  formatNum,
  getStatusPalette,
  safeNum,
  toNumericX
} from "./svgHelpers";
import type { PanelRenderContext, PanelRenderResult } from "./types";

export function renderFunnelSpiegelhalter<TSelectionId>(
  ctx: PanelRenderContext<TSelectionId>
): PanelRenderResult {
  const { panelGroup, panelRect, rows, spec, theme, columnLabels, highContrast, callbacks, clipId } = ctx;

  const valid = rows
    .map((row) => {
      const y = typeof row.y === "number" && Number.isFinite(row.y) ? row.y : null;
      const y2 = typeof row.y2 === "number" && Number.isFinite(row.y2) ? row.y2 : null;
      if (y === null || y2 === null || y2 <= 0) {
        return null;
      }
      return { row, numerator: y, denominator: y2 };
    })
    .filter((d): d is { row: GGDataRow<TSelectionId>; numerator: number; denominator: number } => d !== null);

  if (valid.length === 0) {
    drawAxesAndGrid(panelGroup, panelRect, theme, {
      xTitle: columnLabels.y2 ?? "Denominator (n)",
      yTitle: columnLabels.y ?? "Rate"
    });
    return { renderMode: "svg", markCount: 0, visibleLabelCount: 0 };
  }

  // Use binomial when every row satisfies 0 <= y <= y2 && y2 > 0, else poisson_smr
  const isBinomial = valid.every((d) => d.numerator >= 0 && d.numerator <= d.denominator && d.denominator > 0);
  const mode = isBinomial ? "binomial" : "poisson_smr";

  const inputs: FunnelPointInput[] = valid.map((d) => ({
    id: String(d.row.rowIndex),
    numerator: d.numerator,
    denominator: d.denominator,
    group: d.row.color !== null && d.row.color !== undefined ? String(d.row.color) : undefined
  }));

  const funnel = computeSpiegelhalterFunnel(inputs, {
    mode,
    adjustOverdispersion: spec.overdispersion,
    curveSamples: 72
  });

  const allX = [
    ...funnel.points.map((p) => p.denominator),
    ...funnel.limitsCurve.map((c) => c.denominator)
  ];
  const allY = [
    funnel.target,
    ...funnel.points.map((p) => p.rate),
    ...funnel.limitsCurve.flatMap((c) => [c.lower998, c.upper998])
  ];

  const xScale = createLinearScale(extentOf(allX, 0.04), [panelRect.x, panelRect.x + panelRect.width]);
  const yScale = createStyledYScale(extentOf(allY, 0.08), panelRect.y + panelRect.height, panelRect.y, spec.styling);

  drawAxesAndGrid(panelGroup, panelRect, theme, {
    xTicks: buildNumericTicks(xScale, panelRect.width),
    yTicks: buildNumericTicks(yScale, panelRect.height, 3),
    xTitle: ctx.panelCount === 1 ? (columnLabels.y2 ?? "Volume / Expected") : undefined,
    yTitle: ctx.panelCount === 1 ? (mode === "binomial" ? "Rate" : "SMR") : undefined
  });

  const palette = getStatusPalette(theme, highContrast);
  const clipped = elSvg("g", { class: "ggbi-marks", "clip-path": `url(#${clipId})` });

  // Target horizontal reference line
  const targetY = yScale.scale(funnel.target);
  clipped.appendChild(
    elSvg("line", {
      class: "ggbi-funnel-target",
      x1: panelRect.x,
      y1: safeNum(targetY),
      x2: panelRect.x + panelRect.width,
      y2: safeNum(targetY),
      stroke: palette.ok,
      "stroke-width": 1.6
    })
  );

  // 95% and 99.8% control limit curves
  const curveLines: Array<{
    pts: Array<{ x: number; y: number }>;
    dash: string;
    color: string;
    cls: string;
  }> = [
    {
      pts: funnel.limitsCurve.map((c) => ({ x: xScale.scale(c.denominator), y: yScale.scale(c.upper95) })),
      dash: "4,3",
      color: palette.warning,
      cls: "ggbi-funnel-limit-95"
    },
    {
      pts: funnel.limitsCurve.map((c) => ({ x: xScale.scale(c.denominator), y: yScale.scale(c.lower95) })),
      dash: "4,3",
      color: palette.warning,
      cls: "ggbi-funnel-limit-95"
    },
    {
      pts: funnel.limitsCurve.map((c) => ({ x: xScale.scale(c.denominator), y: yScale.scale(c.upper998) })),
      dash: "7,3",
      color: palette.alarm,
      cls: "ggbi-funnel-limit-998"
    },
    {
      pts: funnel.limitsCurve.map((c) => ({ x: xScale.scale(c.denominator), y: yScale.scale(c.lower998) })),
      dash: "7,3",
      color: palette.alarm,
      cls: "ggbi-funnel-limit-998"
    }
  ];

  for (const cl of curveLines) {
    const d = buildLinePath(cl.pts);
    if (d) {
      clipped.appendChild(
        elSvg("path", {
          class: cl.cls,
          d,
          fill: "none",
          stroke: cl.color,
          "stroke-width": 1.25,
          "stroke-dasharray": cl.dash,
          opacity: 0.9
        })
      );
    }
  }

  // Points
  const labelRequests: RepelTextRequest[] = [];
  const obstacles: RepelObstacle[] = [];

  for (let i = 0; i < valid.length; i++) {
    const { row } = valid[i];
    const res = funnel.points[i];
    const px = xScale.scale(res.denominator);
    const py = yScale.scale(res.rate);
    const r = res.status === "alarm-99.8" ? 5.5 : res.status === "warning-95" ? 4.8 : 4.1;
    const fill =
      res.status === "alarm-99.8"
        ? palette.alarm
        : res.status === "warning-95"
          ? palette.warning
          : palette.ok;

    const circle = elSvg("circle", {
      class: `ggbi-point ggbi-funnel-${res.status}`,
      cx: safeNum(px),
      cy: safeNum(py),
      r,
      fill,
      stroke: highContrast?.isHighContrast ? highContrast.background : theme.panelBackground,
      "stroke-width": 1
    });

    const entityLabel = row.label
      ? String(row.label)
      : row.x !== null && row.x !== undefined
        ? String(row.x)
        : `Unit ${row.rowIndex + 1}`;
    const tooltip = buildRowTooltip(row, columnLabels, [
      { displayName: mode === "binomial" ? "Rate" : "SMR", value: formatNum(res.rate, 4) },
      { displayName: "Z-score", value: formatNum(res.zScore, 2) },
      { displayName: "Control Status", value: res.status }
    ]);

    attachMarkInteractivity(circle, {
      rowIndex: row.rowIndex,
      ariaLabel: `${entityLabel}: ${formatNum(res.rate, 3)} (${res.status})`,
      selectionId: row.selectionId,
      tooltip,
      callbacks,
      theme,
      highContrast,
      baseOpacity: 0.9
    });
    clipped.appendChild(circle);

    obstacles.push({ x: px, y: py, radius: r });

    const hasExplicitLabel = Boolean(row.label && String(row.label).trim() !== "");
    if (res.status !== "in-control" || hasExplicitLabel) {
      const labelText = hasExplicitLabel
        ? String(row.label)
        : (toNumericX(row.x) === null && row.x ? String(row.x) : entityLabel);
      labelRequests.push({
        id: `fn-${row.rowIndex}`,
        text: labelText,
        anchorX: px,
        anchorY: py,
        pointRadius: r,
        priority: res.status === "alarm-99.8" ? 10 : res.status === "warning-95" ? 5 : (row.labelPriority ?? 1),
        color: res.status === "alarm-99.8" ? palette.alarm : theme.textPrimary
      });
    }
  }

  panelGroup.appendChild(clipped);

  // Annotation badge for mode & overdispersion phi
  if (panelRect.width >= 150) {
    const phiNote = funnel.adjusted ? ` | φ=${formatNum(funnel.overdispersionPhi, 2)} (adj)` : "";
    panelGroup.appendChild(
      elSvg(
        "text",
        {
          class: "ggbi-annotation",
          x: panelRect.x + panelRect.width - 8,
          y: panelRect.y + 14,
          fill: theme.textSecondary,
          "font-family": theme.fontFamily,
          "font-size": Math.max(9, theme.fontSizeLabel - 0.5),
          "font-weight": "600",
          "text-anchor": "end"
        },
        `${mode === "binomial" ? "Binomial" : "Poisson SMR"} | target=${formatNum(funnel.target, 3)}${phiNote}`
      )
    );
  }

  // Add lightweight obstacle beads along horizontal target line so labels stay clear
  if (panelRect.width >= 60 && Number.isFinite(targetY)) {
    const beadCount = Math.min(36, Math.max(2, Math.floor(panelRect.width / 32)));
    const beadStep = panelRect.width / beadCount;
    for (let bi = 0; bi <= beadCount; bi++) {
      obstacles.push({ x: panelRect.x + bi * beadStep, y: targetY, radius: 4 });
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

  return { renderMode: "svg", markCount: valid.length, visibleLabelCount };
}
