import { createBandScale, createLinearScale, type GGDataRow } from "@ggbi/core";
import type { RepelObstacle } from "@ggbi/repel";
import { computeBlandAltman, computeLoess } from "@ggbi/stats";
import { renderRepelLabels, type RepelTextRequest } from "./repelOverlay";
import {
  attachMarkInteractivity,
  buildLinePath,
  buildNumericTicks,
  buildRowTooltip,
  drawAxesAndGrid,
  drawCustomReferenceLines,
  elSvg,
  extentOf,
  formatNum,
  getStatusPalette,
  safeNum,
  toNumericX
} from "./svgHelpers";
import type { PanelRenderContext, PanelRenderResult } from "./types";

export function renderBlandAltman<TSelectionId>(
  ctx: PanelRenderContext<TSelectionId>
): PanelRenderResult {
  const { panelGroup, panelRect, rows, spec, theme, columnLabels, columnFormats, highContrast, callbacks, clipId } = ctx;
  const palette = getStatusPalette(theme, highContrast);

  const validPairs = rows
    .map((row) => {
      const y1 = typeof row.y === "number" && Number.isFinite(row.y) ? row.y : null;
      const y2 = typeof row.y2 === "number" && Number.isFinite(row.y2) ? row.y2 : null;
      if (y1 === null || y2 === null) {
        return null;
      }
      return { row, y1, y2, isNumericX: toNumericX(row.x) !== null };
    })
    .filter((d): d is { row: GGDataRow<TSelectionId>; y1: number; y2: number; isNumericX: boolean } => d !== null);

  if (validPairs.length === 0) {
    drawAxesAndGrid(panelGroup, panelRect, theme, {
      xTitle: columnLabels.x ?? "Mean / Category",
      yTitle: "Difference / Value"
    });
    return { renderMode: "svg", markCount: 0, visibleLabelCount: 0 };
  }

  // Decide between Dumbbell/Slopegraph (categorical string x) vs Bland-Altman (numeric/missing x)
  const hasStringX = rows.some((r) => typeof r.x === "string" && r.x.trim() !== "" && toNumericX(r.x) === null);

  if (hasStringX) {
    return renderDumbbellSlopegraph(ctx, validPairs, palette);
  }

  const ba = computeBlandAltman(
    validPairs.map((p) => p.y1),
    validPairs.map((p) => p.y2)
  );

  const allX = ba.points.map((p) => p.mean);
  const allY = [
    ...ba.points.map((p) => p.diff),
    ba.lowerLoACI95[0],
    ba.upperLoACI95[1],
    ba.biasCI95[0],
    ba.biasCI95[1]
  ];

  const xScale = createLinearScale(extentOf(allX, 0.08), [panelRect.x, panelRect.x + panelRect.width]);
  const yScale = createLinearScale(extentOf(allY, 0.1), [panelRect.y + panelRect.height, panelRect.y]);

  drawAxesAndGrid(panelGroup, panelRect, theme, {
    xTicks: buildNumericTicks(xScale, panelRect.width, 2, columnFormats?.x),
    yTicks: buildNumericTicks(yScale, panelRect.height, 2, columnFormats?.y),
    xTitle: ctx.panelCount === 1 ? `Mean of ${columnLabels.y ?? "A"} & ${columnLabels.y2 ?? "B"}` : undefined,
    yTitle: ctx.panelCount === 1 ? `Diff (${columnLabels.y ?? "A"} − ${columnLabels.y2 ?? "B"})` : undefined
  });

  const clipped = elSvg("g", { class: "ggbi-marks", "clip-path": `url(#${clipId})` });

  // Shaded 95% CI bands for Bias, Upper LoA, and Lower LoA
  const drawBand = (lo: number, hi: number, color: string, cls: string): void => {
    const yTop = yScale.scale(hi);
    const yBot = yScale.scale(lo);
    clipped.appendChild(
      elSvg("rect", {
        class: cls,
        x: panelRect.x,
        y: Math.min(yTop, yBot),
        width: panelRect.width,
        height: Math.max(1, Math.abs(yBot - yTop)),
        fill: color,
        opacity: highContrast?.isHighContrast ? 0.08 : 0.12
      })
    );
  };

  drawBand(ba.biasCI95[0], ba.biasCI95[1], palette.ok, "ggbi-ba-bias-band");
  drawBand(ba.upperLoACI95[0], ba.upperLoACI95[1], palette.alarm, "ggbi-ba-loa-band");
  drawBand(ba.lowerLoACI95[0], ba.lowerLoACI95[1], palette.alarm, "ggbi-ba-loa-band");

  // Horizontal Bias & ±1.96 SD LoA lines
  const refLines = [
    { val: ba.bias, color: palette.ok, dash: undefined, label: `Bias ${formatNum(ba.bias, 2)}`, cls: "ggbi-ba-bias" },
    { val: ba.upperLoA, color: palette.alarm, dash: "5,3", label: `+1.96 SD (${formatNum(ba.upperLoA, 2)})`, cls: "ggbi-ba-loa-upper" },
    { val: ba.lowerLoA, color: palette.alarm, dash: "5,3", label: `-1.96 SD (${formatNum(ba.lowerLoA, 2)})`, cls: "ggbi-ba-loa-lower" }
  ];

  for (const rl of refLines) {
    const py = yScale.scale(rl.val);
    clipped.appendChild(
      elSvg("line", {
        class: rl.cls,
        x1: panelRect.x,
        y1: safeNum(py),
        x2: panelRect.x + panelRect.width,
        y2: safeNum(py),
        stroke: rl.color,
        "stroke-width": 1.5,
        "stroke-dasharray": rl.dash
      })
    );
    if (panelRect.width >= 200) {
      panelGroup.appendChild(
        elSvg(
          "text",
          {
            x: panelRect.x + panelRect.width - 4,
            y: safeNum(py - 4),
            fill: rl.color,
            "font-family": theme.fontFamily,
            "font-size": 8.5,
            "font-weight": "600",
            "text-anchor": "end"
          },
          rl.label
        )
      );
    }
  }

  // Optional LOESS trend line on mean vs diff
  if (spec.smoothMethod === "loess" && ba.points.length >= 5) {
    try {
      const loess = computeLoess(
        ba.points.map((p) => ({ x: p.mean, y: p.diff })),
        { curvePoints: 48 }
      );
      const d = buildLinePath(loess.curve.map((c) => ({ x: xScale.scale(c.x), y: yScale.scale(c.y) })));
      if (d) {
        clipped.appendChild(
          elSvg("path", { class: "ggbi-ba-loess", d, fill: "none", stroke: palette.warning, "stroke-width": 1.8 })
        );
      }
    } catch {
      // Skip LOESS if degenerate
    }
  }

  const labelRequests: RepelTextRequest[] = [];
  const obstacles: RepelObstacle[] = [];

  for (let i = 0; i < validPairs.length; i++) {
    const pair = validPairs[i];
    const pt = ba.points[i];
    const px = xScale.scale(pt.mean);
    const py = yScale.scale(pt.diff);
    const outside = pt.diff > ba.upperLoA || pt.diff < ba.lowerLoA;

    const circle = elSvg("circle", {
      class: "ggbi-point ggbi-ba-point",
      cx: safeNum(px),
      cy: safeNum(py),
      r: outside ? 4.8 : 4,
      fill: outside ? palette.alarm : palette.ok,
      stroke: theme.panelBackground,
      "stroke-width": 0.9
    });
    attachMarkInteractivity(circle, {
      rowIndex: pair.row.rowIndex,
      ariaLabel: `Mean ${formatNum(pt.mean, 2)}, Diff ${formatNum(pt.diff, 2)}`,
      selectionId: pair.row.selectionId,
      tooltip: buildRowTooltip(pair.row, columnLabels, [
        { displayName: "Mean", value: formatNum(pt.mean, 3) },
        { displayName: "Diff", value: formatNum(pt.diff, 3) }
      ]),
      callbacks,
      theme,
      highContrast,
      baseOpacity: 0.88
    });
    clipped.appendChild(circle);
    obstacles.push({ x: px, y: py, radius: 5 });

    if (pair.row.label && String(pair.row.label).trim() !== "") {
      labelRequests.push({
        id: `ba-${pair.row.rowIndex}`,
        text: String(pair.row.label),
        anchorX: px,
        anchorY: py,
        pointRadius: 5,
        priority: outside ? 5 : 1,
        color: outside ? palette.alarm : theme.textPrimary
      });
    }
  }

  panelGroup.appendChild(clipped);

  drawCustomReferenceLines(
    panelGroup,
    panelRect,
    theme,
    spec.styling,
    { xScale: (v) => xScale.scale(v), yScale: (v) => yScale.scale(v) },
    highContrast
  );

  // Add lightweight obstacle beads along horizontal Bias and LoA lines
  if (panelRect.width >= 60) {
    const beadCount = Math.min(36, Math.max(2, Math.floor(panelRect.width / 32)));
    const beadStep = panelRect.width / beadCount;
    const refYs = [yScale.scale(ba.bias), yScale.scale(ba.upperLoA), yScale.scale(ba.lowerLoA)];
    for (const ry of refYs) {
      if (!Number.isFinite(ry)) {
        continue;
      }
      for (let bi = 0; bi <= beadCount; bi++) {
        obstacles.push({ x: panelRect.x + bi * beadStep, y: ry, radius: 4 });
      }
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

  return { renderMode: "svg", markCount: validPairs.length, visibleLabelCount };
}

function renderDumbbellSlopegraph<TSelectionId>(
  ctx: PanelRenderContext<TSelectionId>,
  validPairs: Array<{ row: GGDataRow<TSelectionId>; y1: number; y2: number }>,
  palette: { ok: string; warning: string; alarm: string; accent: string; secondary: string }
): PanelRenderResult {
  const { panelGroup, panelRect, spec, theme, columnLabels, columnFormats, highContrast, callbacks, clipId } = ctx;

  const categories = Array.from(
    new Set(validPairs.map((p) => (p.row.x !== null && p.row.x !== undefined ? String(p.row.x) : `Item ${p.row.rowIndex + 1}`)))
  );
  const allVals = validPairs.flatMap((p) => [p.y1, p.y2]);

  const yBand = createBandScale(categories, [panelRect.y + 8, panelRect.y + panelRect.height - 8], 0.25, 0.12);
  const xScale = createLinearScale(extentOf(allVals, 0.12), [panelRect.x, panelRect.x + panelRect.width]);

  drawAxesAndGrid(panelGroup, panelRect, theme, {
    xTicks: buildNumericTicks(xScale, panelRect.width, 2, columnFormats?.y),
    yTicks: categories.map((c) => ({ pos: yBand.center(c), label: c })),
    xTitle: ctx.panelCount === 1 ? `${columnLabels.y ?? "A"} → ${columnLabels.y2 ?? "B"}` : undefined,
    showYGrid: false
  });

  const clipped = elSvg("g", { class: "ggbi-marks", "clip-path": `url(#${clipId})` });
  const labelRequests: RepelTextRequest[] = [];
  const obstacles: RepelObstacle[] = [];

  for (const pair of validPairs) {
    const cat = pair.row.x !== null && pair.row.x !== undefined ? String(pair.row.x) : `Item ${pair.row.rowIndex + 1}`;
    const py = yBand.center(cat);
    const x1 = xScale.scale(pair.y1);
    const x2 = xScale.scale(pair.y2);

    const seg = elSvg("line", {
      class: "ggbi-dumbbell-segment",
      x1: safeNum(x1),
      y1: safeNum(py),
      x2: safeNum(x2),
      y2: safeNum(py),
      stroke: highContrast?.isHighContrast ? highContrast.foreground : theme.textMuted,
      "stroke-width": 2.2
    });
    clipped.appendChild(seg);

    const dotA = elSvg("circle", {
      class: "ggbi-dumbbell-dot",
      cx: safeNum(x1),
      cy: safeNum(py),
      r: 4.5,
      fill: palette.ok
    });
    const dotB = elSvg("circle", {
      class: "ggbi-dumbbell-dot",
      cx: safeNum(x2),
      cy: safeNum(py),
      r: 4.5,
      fill: palette.alarm
    });
    const tooltip = buildRowTooltip(pair.row, columnLabels, [
      { displayName: "Delta (Y2 − Y1)", value: formatNum(pair.y2 - pair.y1, 3) }
    ]);
    attachMarkInteractivity(dotA, {
      rowIndex: pair.row.rowIndex,
      ariaLabel: `${cat} start: ${formatNum(pair.y1, 2)}`,
      selectionId: pair.row.selectionId,
      tooltip,
      callbacks,
      theme,
      highContrast
    });
    attachMarkInteractivity(dotB, {
      rowIndex: pair.row.rowIndex,
      ariaLabel: `${cat} end: ${formatNum(pair.y2, 2)}`,
      selectionId: pair.row.selectionId,
      tooltip,
      callbacks,
      theme,
      highContrast
    });
    clipped.appendChild(dotA);
    clipped.appendChild(dotB);

    obstacles.push({ x: x1, y: py, radius: 5 }, { x: x2, y: py, radius: 5 });

    const labelText = pair.row.label ? String(pair.row.label) : `${formatNum(pair.y2 - pair.y1, 1)}`;
    labelRequests.push({
      id: `db-${pair.row.rowIndex}`,
      text: labelText,
      anchorX: Math.max(x1, x2),
      anchorY: py,
      pointRadius: 6,
      priority: 1,
      nudgeX: 18,
      color: theme.textPrimary
    });
  }

  panelGroup.appendChild(clipped);

  drawCustomReferenceLines(
    panelGroup,
    panelRect,
    theme,
    spec.styling,
    { xScale: (v) => xScale.scale(v) },
    highContrast
  );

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
    obstacles,
    { direction: "y" }
  );

  return { renderMode: "svg", markCount: validPairs.length, visibleLabelCount };
}
