import { computePairwiseSignificance } from "@ggbi/clinical";
import { createBandScale, createLinearScale, getDiscreteColor, type GGDataRow } from "@ggbi/core";
import { mulberry32 } from "@ggbi/repel";
import { computeBoxplotStats, computeKde } from "@ggbi/stats";
import {
  attachCanvasPointHitOverlay,
  drawCanvasPoints,
  type CanvasPointItem
} from "./canvasLayer";
import {
  drawSignificanceBrackets,
  estimateBracketTopMarginPx
} from "./significanceBrackets";
import {
  attachMarkInteractivity,
  buildNumericTicks,
  buildRowTooltip,
  createStyledYScale,
  drawAxesAndGrid,
  drawCustomReferenceLines,
  elSvg,
  extentOf,
  formatNum,
  safeNum,
  sortCategoryEntries,
  toNumericX
} from "./svgHelpers";
import type { PanelRenderContext, PanelRenderResult } from "./types";

export function renderRaincloud<TSelectionId>(
  ctx: PanelRenderContext<TSelectionId>
): PanelRenderResult {
  const { panelGroup, panelRect, rows, spec, theme, columnLabels, columnFormats, highContrast, callbacks, clipId } = ctx;
  const flip = spec.coordFlip;

  const grouped = new Map<string, GGDataRow<TSelectionId>[]>();
  const allVals: number[] = [];

  for (const r of rows) {
    const val = typeof r.y === "number" && Number.isFinite(r.y) ? r.y : toNumericX(r.y);
    if (val === null) {
      continue;
    }
    const key = r.x !== null && r.x !== undefined ? String(r.x) : "All";
    let list = grouped.get(key);
    if (!list) {
      list = [];
      grouped.set(key, list);
    }
    list.push(r);
    allVals.push(val);
  }

  const groups = sortCategoryEntries(
    Array.from(grouped.keys()),
    (g) => g,
    (g) => {
      const list = grouped.get(g) ?? [];
      if (list.length === 0) return 0;
      let sum = 0;
      for (const r of list) {
        sum += typeof r.y === "number" && Number.isFinite(r.y) ? r.y : 0;
      }
      return sum / list.length;
    },
    spec.styling?.categorySort
  );
  if (groups.length === 0 || allVals.length === 0) {
    drawAxesAndGrid(panelGroup, panelRect, theme, {
      xTitle: columnLabels.x ?? "Group",
      yTitle: columnLabels.y ?? "Value"
    });
    return { renderMode: "svg", markCount: 0, visibleLabelCount: 0 };
  }

  const showBrackets =
    !flip && Boolean(spec.clinical?.showBracketsOnDistributions) && groups.length >= 2;
  const sigSummary = showBrackets
    ? (ctx.precomputedSignificance ??
      computePairwiseSignificance(
        groups.map((name) => ({
          name,
          values: (grouped.get(name) ?? []).map((r) =>
            typeof r.y === "number" && Number.isFinite(r.y) ? r.y : 0
          )
        })),
        {
          comparisonTest: spec.clinical?.comparisonTest ?? "wilcoxon",
          pAdjustMethod: spec.clinical?.pAdjustMethod ?? "BH"
        }
      ))
    : undefined;
  const isCompact = panelRect.width < 260 || panelRect.height < 160;
  const reservedTop = showBrackets
    ? Math.min(panelRect.height * 0.45, estimateBracketTopMarginPx(sigSummary, groups.length, isCompact))
    : 0;
  const plotTopY = panelRect.y + reservedTop;

  const valExtent = extentOf(allVals, 0.1);
  const bandScale = flip
    ? createBandScale(groups, [panelRect.y, panelRect.y + panelRect.height], 0.18, 0.1)
    : createBandScale(groups, [panelRect.x, panelRect.x + panelRect.width], 0.18, 0.1);
  const valScale = flip
    ? createLinearScale(valExtent, [panelRect.x, panelRect.x + panelRect.width])
    : createStyledYScale(valExtent, panelRect.y + panelRect.height, plotTopY, spec.styling);

  const xTicks = flip
    ? buildNumericTicks(valScale, panelRect.width, 2, columnFormats?.y)
    : groups.map((g) => ({ pos: bandScale.center(g), label: g }));
  const yTicks = flip
    ? groups.map((g) => ({ pos: bandScale.center(g), label: g }))
    : buildNumericTicks(valScale, Math.max(40, panelRect.height - reservedTop), 2, columnFormats?.y);

  drawAxesAndGrid(panelGroup, panelRect, theme, {
    xTicks,
    yTicks,
    xTitle: ctx.panelCount === 1 ? (flip ? (columnLabels.y ?? "Value") : (columnLabels.x ?? "Group")) : undefined,
    yTitle: ctx.panelCount === 1 ? (flip ? (columnLabels.x ?? "Group") : (columnLabels.y ?? "Value")) : undefined,
    showXGrid: flip,
    showYGrid: !flip
  });

  const clipped = elSvg("g", { class: "ggbi-marks", "clip-path": `url(#${clipId})` });
  const rng = mulberry32(spec.repel.seed);
  const bw = bandScale.bandwidth();
  const useCanvas = rows.length > ctx.canvasThreshold;
  const canvasItems: CanvasPointItem<TSelectionId>[] = [];
  const canvasR = rows.length > 5000 ? 1.7 : 2.1;
  let markCount = 0;

  groups.forEach((groupName, gIdx) => {
    const groupRows = grouped.get(groupName) ?? [];
    const values = groupRows
      .map((r) => (typeof r.y === "number" && Number.isFinite(r.y) ? r.y : 0));
    const center = bandScale.center(groupName);
    const fill = highContrast?.isHighContrast
      ? highContrast.foreground
      : getDiscreteColor(spec.palette, gIdx, Math.max(groups.length, 2));

    // Half-KDE cloud
    if (values.length >= 2) {
      const kde = computeKde(values, { gridSize: 48 });
      const maxD = Math.max(1e-9, kde.maxDensity);
      const cloudAmp = Math.max(8, bw * 0.42);
      const parts: string[] = [];

      for (let i = 0; i < kde.points.length; i++) {
        const pt = kde.points[i];
        const vPx = valScale.scale(pt.x);
        const dPx = (pt.density / maxD) * cloudAmp;
        const xPx = flip ? vPx : center - 2 + dPx;
        const yPx = flip ? center - 2 - dPx : vPx;
        parts.push(`${i === 0 ? "M" : "L"}${safeNum(xPx).toFixed(2)},${safeNum(yPx).toFixed(2)}`);
      }
      if (kde.points.length > 0) {
        const lastPx = valScale.scale(kde.points[kde.points.length - 1].x);
        const firstPx = valScale.scale(kde.points[0].x);
        if (flip) {
          parts.push(`L${safeNum(lastPx).toFixed(2)},${safeNum(center - 2).toFixed(2)}`);
          parts.push(`L${safeNum(firstPx).toFixed(2)},${safeNum(center - 2).toFixed(2)} Z`);
        } else {
          parts.push(`L${safeNum(center - 2).toFixed(2)},${safeNum(lastPx).toFixed(2)}`);
          parts.push(`L${safeNum(center - 2).toFixed(2)},${safeNum(firstPx).toFixed(2)} Z`);
        }
        clipped.appendChild(
          elSvg("path", {
            class: "ggbi-raincloud-density",
            d: parts.join(" "),
            fill,
            stroke: fill,
            "stroke-width": 1.1,
            opacity: 0.42
          })
        );
        markCount++;
      }
    }

    // Miniature boxplot + mean ± SE marker
    const stats = computeBoxplotStats(values);
    const boxHalf = Math.max(3, Math.min(8, bw * 0.09));
    const q25Px = valScale.scale(stats.q25);
    const medPx = valScale.scale(stats.median);
    const q75Px = valScale.scale(stats.q75);
    const wLoPx = valScale.scale(stats.whiskerLow);
    const wHiPx = valScale.scale(stats.whiskerHigh);
    const strokeCol = highContrast?.isHighContrast ? highContrast.foreground : theme.textPrimary;

    if (flip) {
      clipped.appendChild(
        elSvg("line", { x1: wLoPx, y1: center, x2: wHiPx, y2: center, stroke: strokeCol, "stroke-width": 1.2 })
      );
      clipped.appendChild(
        elSvg("rect", {
          class: "ggbi-boxplot-iqr",
          x: Math.min(q25Px, q75Px),
          y: center - boxHalf,
          width: Math.max(1, Math.abs(q75Px - q25Px)),
          height: boxHalf * 2,
          fill: theme.panelBackground,
          stroke: strokeCol,
          "stroke-width": 1.2
        })
      );
      clipped.appendChild(
        elSvg("line", { x1: medPx, y1: center - boxHalf, x2: medPx, y2: center + boxHalf, stroke: strokeCol, "stroke-width": 2 })
      );
      // Mean ± SE
      const mPx = valScale.scale(stats.mean);
      const seLo = valScale.scale(stats.mean - stats.se);
      const seHi = valScale.scale(stats.mean + stats.se);
      clipped.appendChild(
        elSvg("line", { x1: seLo, y1: center + boxHalf + 5, x2: seHi, y2: center + boxHalf + 5, stroke: fill, "stroke-width": 1.8 })
      );
      clipped.appendChild(
        elSvg("circle", { cx: mPx, cy: center + boxHalf + 5, r: 2.6, fill: strokeCol })
      );
    } else {
      clipped.appendChild(
        elSvg("line", { x1: center - 4, y1: wLoPx, x2: center - 4, y2: wHiPx, stroke: strokeCol, "stroke-width": 1.2 })
      );
      clipped.appendChild(
        elSvg("rect", {
          class: "ggbi-boxplot-iqr",
          x: center - 4 - boxHalf,
          y: Math.min(q25Px, q75Px),
          width: boxHalf * 2,
          height: Math.max(1, Math.abs(q75Px - q25Px)),
          fill: theme.panelBackground,
          stroke: strokeCol,
          "stroke-width": 1.2
        })
      );
      clipped.appendChild(
        elSvg("line", { x1: center - 4 - boxHalf, y1: medPx, x2: center - 4 + boxHalf, y2: medPx, stroke: strokeCol, "stroke-width": 2 })
      );
      const mPx = valScale.scale(stats.mean);
      const seLo = valScale.scale(stats.mean - stats.se);
      const seHi = valScale.scale(stats.mean + stats.se);
      clipped.appendChild(
        elSvg("line", { x1: center - 4 - boxHalf - 5, y1: seLo, x2: center - 4 - boxHalf - 5, y2: seHi, stroke: fill, "stroke-width": 1.8 })
      );
      clipped.appendChild(
        elSvg("circle", { cx: center - 4 - boxHalf - 5, cy: mPx, r: 2.6, fill: strokeCol })
      );
    }

    // Deterministic quasirandom raindrop raw points (mulberry32)
    const jitterSpan = Math.max(6, bw * 0.28);
    for (const r of groupRows) {
      const val = typeof r.y === "number" && Number.isFinite(r.y) ? r.y : 0;
      const offset = 8 + rng() * jitterSpan;
      const px = flip ? valScale.scale(val) : center - offset;
      const py = flip ? center + offset : valScale.scale(val);

      if (useCanvas) {
        canvasItems.push({
          x: safeNum(px),
          y: safeNum(py),
          r: canvasR,
          fill,
          opacity: 0.45,
          rowIndex: r.rowIndex,
          selectionId: r.selectionId,
          tooltip: buildRowTooltip(r, columnLabels, [
            { displayName: "Median (IQR)", value: `${formatNum(stats.median, 2)} (${formatNum(stats.iqr, 2)})` }
          ])
        });
      } else {
        const dot = elSvg("circle", {
          class: "ggbi-raindrop",
          cx: safeNum(px),
          cy: safeNum(py),
          r: 2.8,
          fill
        });
        attachMarkInteractivity(dot, {
          rowIndex: r.rowIndex,
          ariaLabel: `${groupName}: ${formatNum(val, 2)}`,
          selectionId: r.selectionId,
          tooltip: buildRowTooltip(r, columnLabels, [
            { displayName: "Median (IQR)", value: `${formatNum(stats.median, 2)} (${formatNum(stats.iqr, 2)})` }
          ]),
          callbacks,
          theme,
          highContrast,
          baseOpacity: 0.72
        });
        clipped.appendChild(dot);
      }
      markCount++;
    }
  });

  if (useCanvas && canvasItems.length > 0) {
    const c2d = ctx.ensureCanvas(canvasItems.length);
    drawCanvasPoints(c2d, canvasItems);
    attachCanvasPointHitOverlay(panelGroup, panelRect, canvasItems, callbacks);
  }
  panelGroup.appendChild(clipped);
  drawCustomReferenceLines(
    panelGroup,
    panelRect,
    theme,
    spec.styling,
    flip ? { xScale: (v) => valScale.scale(v) } : { yScale: (v) => valScale.scale(v) },
    highContrast
  );
  let visibleLabelCount = 0;
  if (showBrackets && sigSummary && reservedTop > 0) {
    visibleLabelCount = drawSignificanceBrackets(panelGroup, sigSummary, {
      groups,
      bandCenter: (g) => bandScale.center(g),
      baseY: plotTopY - (isCompact ? 6 : 8),
      tierStepPx: isCompact ? 16 : 22,
      panelRect,
      theme,
      highContrast,
      showGlobalKw: true
    });
  }
  return { renderMode: useCanvas ? "hybrid_canvas" : "svg", markCount, visibleLabelCount };
}
