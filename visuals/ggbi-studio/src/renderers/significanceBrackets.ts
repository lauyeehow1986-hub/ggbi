import {
  computePairwiseSignificance,
  type GroupSignificanceSummary
} from "@ggbi/clinical";
import {
  createBandScale,
  getDiscreteColor,
  type GGDataRow,
  type GGPanelRect,
  type GGThemeTokens,
  type HighContrastPalette
} from "@ggbi/core";
import { mulberry32 } from "@ggbi/repel";
import { computeBoxplotStats } from "@ggbi/stats";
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
  toNumericX,
  truncateLabel
} from "./svgHelpers";
import type { PanelRenderContext, PanelRenderResult } from "./types";

export interface DrawSignificanceBracketsOptions {
  groups: readonly string[];
  bandCenter: (groupName: string) => number;
  baseY: number;
  tierStepPx: number;
  panelRect: GGPanelRect;
  theme: GGThemeTokens;
  highContrast?: HighContrastPalette;
  showGlobalKw?: boolean;
}

export function estimateBracketTopMarginPx(
  summary: GroupSignificanceSummary | undefined,
  groupCount: number,
  isCompact: boolean
): number {
  if (!summary) {
    return 0;
  }
  const maxTier = summary.brackets.reduce((m, b) => (b.tier > m ? b.tier : m), -1);
  const tierCount = maxTier >= 0 ? maxTier + 1 : 0;
  const kwSpace = summary.kruskalWallis && groupCount >= 3 ? (isCompact ? 14 : 18) : 0;
  if (tierCount === 0 && kwSpace === 0) {
    return 0;
  }
  const step = isCompact ? 16 : 22;
  return kwSpace + tierCount * step + (isCompact ? 6 : 10);
}

/**
 * Shared reusable helper that renders ggsignif-style stacked brackets,
 * star + p-value labels, and optional global Kruskal-Wallis caption.
 */
export function drawSignificanceBrackets(
  parent: SVGGElement,
  summary: GroupSignificanceSummary,
  options: DrawSignificanceBracketsOptions
): number {
  const { groups, bandCenter, baseY, tierStepPx, panelRect, theme, highContrast, showGlobalKw = true } = options;
  const isHc = Boolean(highContrast?.isHighContrast);
  const strokeColor = isHc ? (highContrast?.foreground ?? "#ffffff") : theme.textPrimary;
  const mutedColor = isHc ? (highContrast?.foreground ?? "#ffffff") : theme.textSecondary;
  const isCompact = panelRect.width < 260 || panelRect.height < 160;
  const fontSize = isCompact ? 8 : Math.max(9, theme.fontSizeLabel - 1);

  const groupEl = elSvg("g", { class: "ggbi-sig-layer" });
  let drawn = 0;

  if (showGlobalKw && summary.kruskalWallis && groups.length >= 3) {
    const kw = summary.kruskalWallis;
    const pStr = kw.pValue < 0.0001 ? "p < 0.0001" : `p = ${kw.pValue.toFixed(4)}`;
    const kwText = `KW H = ${formatNum(kw.hStatistic, 2)}, ${pStr}, ε² = ${formatNum(kw.epsilonSquared, 3)}`;
    groupEl.appendChild(
      elSvg(
        "text",
        {
          class: "ggbi-kw-summary",
          x: panelRect.x + 6,
          y: panelRect.y + (isCompact ? 10 : 13),
          fill: mutedColor,
          "font-family": theme.fontFamily,
          "font-size": isCompact ? 8 : Math.max(9, theme.fontSizeLabel - 1),
          "font-weight": "600",
          "text-anchor": "start"
        },
        truncateLabel(kwText, Math.max(18, Math.floor((panelRect.width - 12) / 5.2)))
      )
    );
  }

  const tickDrop = Math.max(4, Math.min(7, tierStepPx * 0.28));
  for (const bracket of summary.brackets) {
    const nameA = groups[bracket.indexA] ?? bracket.groupA;
    const nameB = groups[bracket.indexB] ?? bracket.groupB;
    const xA = bandCenter(nameA);
    const xB = bandCenter(nameB);
    if (!Number.isFinite(xA) || !Number.isFinite(xB)) {
      continue;
    }
    const leftX = Math.min(xA, xB);
    const rightX = Math.max(xA, xB);
    const yTop = Math.max(panelRect.y + (summary.kruskalWallis && groups.length >= 3 ? (isCompact ? 16 : 22) : 6), baseY - bracket.tier * tierStepPx);
    const yDrop = yTop + tickDrop;

    const pathD = `M${safeNum(leftX).toFixed(2)},${safeNum(yDrop).toFixed(2)} L${safeNum(leftX).toFixed(2)},${safeNum(yTop).toFixed(2)} L${safeNum(rightX).toFixed(2)},${safeNum(yTop).toFixed(2)} L${safeNum(rightX).toFixed(2)},${safeNum(yDrop).toFixed(2)}`;
    const bracketPath = elSvg("path", {
      class: "ggbi-sig-bracket",
      d: pathD,
      fill: "none",
      stroke: strokeColor,
      "stroke-width": 1.15,
      role: "graphics-symbol",
      "aria-label": `${bracket.groupA} vs ${bracket.groupB}: ${bracket.stars}, ${bracket.formattedP}`
    });
    groupEl.appendChild(bracketPath);

    const labelStr = bracket.stars
      ? `${bracket.stars} (${bracket.formattedP})`
      : bracket.formattedP;
    const labelText = elSvg(
      "text",
      {
        class: "ggbi-sig-label",
        x: safeNum((leftX + rightX) * 0.5),
        y: safeNum(yTop - 3),
        fill: strokeColor,
        "font-family": theme.fontFamily,
        "font-size": fontSize,
        "font-weight": bracket.stars !== "ns" ? "700" : "500",
        "text-anchor": "middle"
      },
      isCompact ? bracket.stars || bracket.formattedP : labelStr
    );
    groupEl.appendChild(labelText);
    drawn++;
  }

  parent.appendChild(groupEl);
  return drawn;
}

export function buildGroupSummaryFromRows<TSelectionId>(
  rows: ReadonlyArray<GGDataRow<TSelectionId>>,
  comparisonTest: "wilcoxon" | "welch_t" | "kruskal",
  pAdjustMethod: "BH" | "holm" | "bonferroni" | "none"
): GroupSignificanceSummary | null {
  const grouped = new Map<string, number[]>();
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
    list.push(val);
  }
  if (grouped.size < 2) {
    return null;
  }
  const groupInputs = Array.from(grouped.entries()).map(([name, values]) => ({ name, values }));
  return computePairwiseSignificance(groupInputs, {
    comparisonTest,
    pAdjustMethod
  });
}

export function renderSignificanceBrackets<TSelectionId>(
  ctx: PanelRenderContext<TSelectionId>
): PanelRenderResult {
  const { panelGroup, panelRect, rows, spec, theme, columnLabels, columnFormats, highContrast, callbacks, clipId } = ctx;
  const isCompact = panelRect.width < 260 || panelRect.height < 160;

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

  const comparisonTest = spec.clinical?.comparisonTest ?? "wilcoxon";
  const pAdjustMethod = spec.clinical?.pAdjustMethod ?? "BH";

  const summary =
    ctx.precomputedSignificance ??
    (groups.length >= 2
      ? computePairwiseSignificance(
          groups.map((name) => ({
            name,
            values: (grouped.get(name) ?? []).map((r) =>
              typeof r.y === "number" && Number.isFinite(r.y) ? r.y : 0
            )
          })),
          { comparisonTest, pAdjustMethod }
        )
      : undefined);

  const reservedTop = Math.min(
    panelRect.height * 0.48,
    estimateBracketTopMarginPx(summary, groups.length, isCompact)
  );
  const valExtent = extentOf(allVals, 0.08);
  const bandScale = createBandScale(groups, [panelRect.x, panelRect.x + panelRect.width], 0.24, 0.12);
  const plotTopY = panelRect.y + reservedTop;
  const valScale = createStyledYScale(valExtent, panelRect.y + panelRect.height, plotTopY, spec.styling);

  drawAxesAndGrid(panelGroup, panelRect, theme, {
    xTicks: groups.map((g) => ({ pos: bandScale.center(g), label: g })),
    yTicks: buildNumericTicks(valScale, Math.max(40, panelRect.height - reservedTop), 2, columnFormats?.y),
    xTitle: ctx.panelCount === 1 ? (columnLabels.x ?? "Group") : undefined,
    yTitle: ctx.panelCount === 1 ? (columnLabels.y ?? "Value") : undefined,
    showXGrid: false,
    showYGrid: true,
    rotateXLabels: true
  });

  const clipped = elSvg("g", { class: "ggbi-marks", "clip-path": `url(#${clipId})` });
  const rng = mulberry32(spec.repel.seed + 29);
  const bw = bandScale.bandwidth();
  const boxHalf = Math.max(6, Math.min(26, bw * 0.34));
  const strokeCol = highContrast?.isHighContrast ? highContrast.foreground : theme.textPrimary;
  let markCount = 0;

  groups.forEach((groupName, gIdx) => {
    const groupRows = grouped.get(groupName) ?? [];
    const values = groupRows.map((r) => (typeof r.y === "number" && Number.isFinite(r.y) ? r.y : 0));
    const center = bandScale.center(groupName);
    const fill = highContrast?.isHighContrast
      ? highContrast.foreground
      : getDiscreteColor(spec.palette, gIdx, Math.max(groups.length, 2));

    const stats = computeBoxplotStats(values);
    const q25Px = valScale.scale(stats.q25);
    const medPx = valScale.scale(stats.median);
    const q75Px = valScale.scale(stats.q75);
    const wLoPx = valScale.scale(stats.whiskerLow);
    const wHiPx = valScale.scale(stats.whiskerHigh);

    // Whisker line + caps
    clipped.appendChild(
      elSvg("line", {
        class: "ggbi-sig-whisker",
        x1: center,
        y1: wLoPx,
        x2: center,
        y2: wHiPx,
        stroke: strokeCol,
        "stroke-width": 1.2
      })
    );
    clipped.appendChild(
      elSvg("line", {
        x1: center - boxHalf * 0.5,
        y1: wLoPx,
        x2: center + boxHalf * 0.5,
        y2: wLoPx,
        stroke: strokeCol,
        "stroke-width": 1.1
      })
    );
    clipped.appendChild(
      elSvg("line", {
        x1: center - boxHalf * 0.5,
        y1: wHiPx,
        x2: center + boxHalf * 0.5,
        y2: wHiPx,
        stroke: strokeCol,
        "stroke-width": 1.1
      })
    );

    // IQR box
    const boxRect = elSvg("rect", {
      class: "ggbi-sig-box",
      x: center - boxHalf,
      y: Math.min(q25Px, q75Px),
      width: boxHalf * 2,
      height: Math.max(1.5, Math.abs(q75Px - q25Px)),
      fill,
      "fill-opacity": highContrast?.isHighContrast ? 0.18 : 0.3,
      stroke: strokeCol,
      "stroke-width": 1.2
    });
    clipped.appendChild(boxRect);

    // Median bar
    clipped.appendChild(
      elSvg("line", {
        class: "ggbi-sig-median",
        x1: center - boxHalf,
        y1: medPx,
        x2: center + boxHalf,
        y2: medPx,
        stroke: strokeCol,
        "stroke-width": 2.2
      })
    );
    markCount++;

    // Deterministic jittered data points (mulberry32)
    const jitterSpan = boxHalf * 0.85;
    for (const r of groupRows) {
      const val = typeof r.y === "number" && Number.isFinite(r.y) ? r.y : 0;
      const dx = (rng() * 2 - 1) * jitterSpan;
      const dot = elSvg("circle", {
        class: "ggbi-sig-point",
        cx: safeNum(center + dx),
        cy: safeNum(valScale.scale(val)),
        r: isCompact ? 2.1 : 2.8,
        fill,
        stroke: theme.panelBackground,
        "stroke-width": 0.45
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
        baseOpacity: 0.8
      });
      clipped.appendChild(dot);
      markCount++;
    }
  });

  panelGroup.appendChild(clipped);

  drawCustomReferenceLines(
    panelGroup,
    panelRect,
    theme,
    spec.styling,
    { yScale: (v) => valScale.scale(v) },
    highContrast
  );

  let labelCount = 0;
  if (summary && reservedTop > 0) {
    const tierStep = isCompact ? 16 : 22;
    const baseY = plotTopY - (isCompact ? 6 : 8);
    labelCount = drawSignificanceBrackets(panelGroup, summary, {
      groups,
      bandCenter: (g) => bandScale.center(g),
      baseY,
      tierStepPx: tierStep,
      panelRect,
      theme,
      highContrast,
      showGlobalKw: true
    });
  }

  return { renderMode: "svg", markCount, visibleLabelCount: labelCount };
}
