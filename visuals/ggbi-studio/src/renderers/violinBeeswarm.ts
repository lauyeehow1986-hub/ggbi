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

export function renderViolinBeeswarm<TSelectionId>(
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
    ? createBandScale(groups, [panelRect.y, panelRect.y + panelRect.height], 0.2, 0.1)
    : createBandScale(groups, [panelRect.x, panelRect.x + panelRect.width], 0.2, 0.1);
  const valScale = flip
    ? createLinearScale(valExtent, [panelRect.x, panelRect.x + panelRect.width])
    : createStyledYScale(valExtent, panelRect.y + panelRect.height, plotTopY, spec.styling);

  drawAxesAndGrid(panelGroup, panelRect, theme, {
    xTicks: flip
      ? buildNumericTicks(valScale, panelRect.width, 2, columnFormats?.y)
      : groups.map((g) => ({ pos: bandScale.center(g), label: g })),
    yTicks: flip
      ? groups.map((g) => ({ pos: bandScale.center(g), label: g }))
      : buildNumericTicks(valScale, Math.max(40, panelRect.height - reservedTop), 2, columnFormats?.y),
    xTitle: ctx.panelCount === 1 ? (flip ? (columnLabels.y ?? "Value") : (columnLabels.x ?? "Group")) : undefined,
    yTitle: ctx.panelCount === 1 ? (flip ? (columnLabels.x ?? "Group") : (columnLabels.y ?? "Value")) : undefined,
    showXGrid: flip,
    showYGrid: !flip
  });

  const clipped = elSvg("g", { class: "ggbi-marks", "clip-path": `url(#${clipId})` });
  const rng = mulberry32(spec.repel.seed + 13);
  const halfWidth = Math.max(8, bandScale.bandwidth() * 0.44);
  const useCanvas = allVals.length > ctx.canvasThreshold;
  const canvasItems: CanvasPointItem<TSelectionId>[] = [];
  const canvasR = allVals.length > 5000 ? 1.7 : 2.0;
  let markCount = 0;

  groups.forEach((groupName, gIdx) => {
    const groupRows = grouped.get(groupName) ?? [];
    const values = groupRows.map((r) => (typeof r.y === "number" && Number.isFinite(r.y) ? r.y : 0));
    const center = bandScale.center(groupName);
    const fill = highContrast?.isHighContrast
      ? highContrast.foreground
      : getDiscreteColor(spec.palette, gIdx, Math.max(groups.length, 2));
    const stroke = highContrast?.isHighContrast ? highContrast.foreground : theme.textPrimary;

    let kdePoints: Array<{ x: number; density: number }> = [];
    let maxD = 1;

    if (values.length >= 2) {
      const kde = computeKde(values, { gridSize: 48 });
      kdePoints = kde.points;
      maxD = Math.max(1e-9, kde.maxDensity);
      if (kdePoints.length > 0) {
        const parts: string[] = [];
        for (let i = 0; i < kdePoints.length; i++) {
          const pt = kdePoints[i];
          const vPx = valScale.scale(pt.x);
          const amp = (pt.density / maxD) * halfWidth;
          const xPx = flip ? vPx : center + amp;
          const yPx = flip ? center - amp : vPx;
          parts.push(`${i === 0 ? "M" : "L"}${safeNum(xPx).toFixed(2)},${safeNum(yPx).toFixed(2)}`);
        }
        for (let i = kdePoints.length - 1; i >= 0; i--) {
          const pt = kdePoints[i];
          const vPx = valScale.scale(pt.x);
          const amp = (pt.density / maxD) * halfWidth;
          const xPx = flip ? vPx : center - amp;
          const yPx = flip ? center + amp : vPx;
          parts.push(`L${safeNum(xPx).toFixed(2)},${safeNum(yPx).toFixed(2)}`);
        }
        parts.push("Z");
        clipped.appendChild(
          elSvg("path", {
            class: "ggbi-violin-path",
            d: parts.join(" "),
            fill,
            stroke: fill,
            "stroke-width": 1.15,
            opacity: highContrast?.isHighContrast ? 0.25 : useCanvas ? 0.28 : 0.34
          })
        );
        markCount++;
      }
    }

    // Lookup local density envelope for sina/beeswarm offset
    const localDensity = (val: number): number => {
      if (kdePoints.length === 0) {
        return 0.5;
      }
      let best = kdePoints[0].density;
      let bestDist = Infinity;
      for (const pt of kdePoints) {
        const d = Math.abs(pt.x - val);
        if (d < bestDist) {
          bestDist = d;
          best = pt.density;
        }
      }
      return Math.max(0.15, best / maxD);
    };

    // Sina / beeswarm points inside density envelope (deterministic mulberry32)
    for (const r of groupRows) {
      const val = typeof r.y === "number" && Number.isFinite(r.y) ? r.y : 0;
      const env = localDensity(val) * halfWidth * 0.78;
      const offset = (rng() * 2 - 1) * env;
      const px = flip ? valScale.scale(val) : center + offset;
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
          tooltip: buildRowTooltip(r, columnLabels)
        });
      } else {
        const dot = elSvg("circle", {
          class: "ggbi-beeswarm-point",
          cx: safeNum(px),
          cy: safeNum(py),
          r: 2.6,
          fill,
          stroke: theme.panelBackground,
          "stroke-width": 0.4
        });
        attachMarkInteractivity(dot, {
          rowIndex: r.rowIndex,
          ariaLabel: `${groupName}: ${formatNum(val, 2)}`,
          selectionId: r.selectionId,
          tooltip: buildRowTooltip(r, columnLabels),
          callbacks,
          theme,
          highContrast,
          baseOpacity: 0.78
        });
        clipped.appendChild(dot);
      }
      markCount++;
    }

    // Median & IQR bar
    const stats = computeBoxplotStats(values);
    const q25Px = valScale.scale(stats.q25);
    const medPx = valScale.scale(stats.median);
    const q75Px = valScale.scale(stats.q75);
    if (flip) {
      clipped.appendChild(
        elSvg("line", { class: "ggbi-violin-iqr", x1: q25Px, y1: center, x2: q75Px, y2: center, stroke, "stroke-width": 4, "stroke-linecap": "round" })
      );
      clipped.appendChild(
        elSvg("circle", { class: "ggbi-violin-median", cx: medPx, cy: center, r: 3.2, fill: theme.panelBackground, stroke, "stroke-width": 1.6 })
      );
    } else {
      clipped.appendChild(
        elSvg("line", { class: "ggbi-violin-iqr", x1: center, y1: q25Px, x2: center, y2: q75Px, stroke, "stroke-width": 4, "stroke-linecap": "round" })
      );
      clipped.appendChild(
        elSvg("circle", { class: "ggbi-violin-median", cx: center, cy: medPx, r: 3.2, fill: theme.panelBackground, stroke, "stroke-width": 1.6 })
      );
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
