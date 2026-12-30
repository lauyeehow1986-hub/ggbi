import {
  DEFAULT_GG_SPC_CONFIG,
  createLinearScale,
  type GGPanelRect,
  type GGThemeTokens,
  type HighContrastPalette
} from "@ggbi/core";
import { solveRepelLabels, type LabelNodeInput } from "@ggbi/repel";
import {
  computeSpcSuite,
  type NhsMdcIcons,
  type SpcInputRow,
  type SpcPlottedPoint,
  type SpcSuiteResult,
  type SpcViolationGlyph
} from "@ggbi/spc";
import {
  buildAreaPath,
  buildLinePath,
  buildNumericTicks,
  createStyledYScale,
  drawAxesAndGrid,
  elSvg,
  estimateTextWidth,
  formatNum,
  getEventPoint,
  safeNum,
  truncateLabel,
  type AxisTick
} from "./svgHelpers";
import type { PanelRenderContext, PanelRenderResult, TooltipPayload } from "./types";

interface SpcColors {
  seriesLine: string;
  pointFill: string;
  clLine: string;
  limitLine: string;
  targetLine: string;
  phaseSplit: string;
  sigma1Band: string;
  sigma2Band: string;
  improving: string;
  concern: string;
  neither: string;
  neutral: string;
  cusumPlus: string;
  cusumMinus: string;
}

function resolveSpcColors(theme: GGThemeTokens, highContrast?: HighContrastPalette): SpcColors {
  if (highContrast?.isHighContrast) {
    const fg = highContrast.foreground;
    const secondary = highContrast.foregroundNeutralSecondary ?? fg;
    const link = highContrast.hyperlink ?? fg;
    const good = highContrast.good ?? link;
    const bad = highContrast.bad ?? fg;
    return {
      seriesLine: fg,
      pointFill: fg,
      clLine: fg,
      limitLine: secondary,
      targetLine: link,
      phaseSplit: secondary,
      sigma1Band: "transparent",
      sigma2Band: "transparent",
      improving: good,
      concern: bad,
      neither: link,
      neutral: fg,
      cusumPlus: good,
      cusumMinus: bad
    };
  }
  return {
    seriesLine: "#334155",
    pointFill: "#1E293B",
    clLine: "#0F766E",
    limitLine: "#64748B",
    targetLine: "#0072B2",
    phaseSplit: "#475569",
    sigma1Band: theme.isDark ? "#38BDF8" : "#CBD5E1",
    sigma2Band: theme.isDark ? "#1E293B" : "#E2E8F0",
    improving: "#0072B2",
    concern: "#D55E00",
    neither: "#7A3E9D",
    neutral: "#64748B",
    cusumPlus: "#0072B2",
    cusumMinus: "#D55E00"
  };
}

function resolveViolationColor(
  value: number,
  cl: number,
  direction: "neutral" | "increase" | "decrease",
  colors: SpcColors
): string {
  if (direction === "neutral") {
    return colors.concern;
  }
  const isHigh = value >= cl;
  const isImproving =
    (direction === "increase" && isHigh) || (direction === "decrease" && !isHigh);
  return isImproving ? colors.improving : colors.concern;
}

function createViolationGlyph(
  glyph: SpcViolationGlyph,
  cx: number,
  cy: number,
  size: number,
  fill: string,
  stroke: string,
  className: string,
  ariaLabel: string
): SVGElement {
  const x = safeNum(cx);
  const y = safeNum(cy);
  const s = safeNum(size, 5);
  const common = {
    class: className,
    role: "graphics-symbol",
    "aria-label": ariaLabel,
    "data-glyph": glyph
  };

  switch (glyph) {
    case "diamond":
      return elSvg("polygon", {
        ...common,
        points: `${x.toFixed(2)},${(y - s * 1.15).toFixed(2)} ${(x + s * 1.15).toFixed(2)},${y.toFixed(2)} ${x.toFixed(2)},${(y + s * 1.15).toFixed(2)} ${(x - s * 1.15).toFixed(2)},${y.toFixed(2)}`,
        fill,
        stroke,
        "stroke-width": 1.1
      });
    case "triangle_up":
      return elSvg("polygon", {
        ...common,
        points: `${x.toFixed(2)},${(y - s * 1.15).toFixed(2)} ${(x + s * 1.05).toFixed(2)},${(y + s * 0.9).toFixed(2)} ${(x - s * 1.05).toFixed(2)},${(y + s * 0.9).toFixed(2)}`,
        fill,
        stroke,
        "stroke-width": 1.1
      });
    case "triangle_down":
      return elSvg("polygon", {
        ...common,
        points: `${(x - s * 1.05).toFixed(2)},${(y - s * 0.9).toFixed(2)} ${(x + s * 1.05).toFixed(2)},${(y - s * 0.9).toFixed(2)} ${x.toFixed(2)},${(y + s * 1.15).toFixed(2)}`,
        fill,
        stroke,
        "stroke-width": 1.1
      });
    case "square":
      return elSvg("rect", {
        ...common,
        x: (x - s * 0.9).toFixed(2),
        y: (y - s * 0.9).toFixed(2),
        width: (s * 1.8).toFixed(2),
        height: (s * 1.8).toFixed(2),
        rx: 1,
        fill,
        stroke,
        "stroke-width": 1.1
      });
    case "cross": {
      const k = s * 0.95;
      const d = `M${(x - k).toFixed(2)},${(y - k).toFixed(2)} L${(x + k).toFixed(2)},${(y + k).toFixed(2)} M${(x + k).toFixed(2)},${(y - k).toFixed(2)} L${(x - k).toFixed(2)},${(y + k).toFixed(2)}`;
      return elSvg("path", {
        ...common,
        d,
        fill: "none",
        stroke: fill,
        "stroke-width": 2.4,
        "stroke-linecap": "round"
      });
    }
  }
}

function attachPointInteractivity<TSelectionId>(
  el: SVGElement,
  point: SpcPlottedPoint<TSelectionId>,
  ariaLabel: string,
  tooltip: TooltipPayload<TSelectionId>,
  ctx: PanelRenderContext<TSelectionId>
): void {
  const { callbacks, theme, highContrast } = ctx;
  const ids = point.selectionIds;
  const hasSelection = callbacks.hasActiveSelection ? callbacks.hasActiveSelection() : false;
  const isSelected = callbacks.isSelected ? ids.some((id) => callbacks.isSelected!(id)) : false;

  el.setAttribute("tabindex", "0");
  el.setAttribute("role", "graphics-symbol");
  el.setAttribute("aria-label", ariaLabel);
  el.setAttribute("data-point-index", String(point.index));
  el.style.cursor = "pointer";

  if (hasSelection) {
    el.setAttribute("opacity", isSelected ? "1" : "0.28");
  }
  if (isSelected) {
    el.setAttribute("data-selected", "true");
    el.setAttribute(
      "stroke",
      highContrast?.isHighContrast
        ? (highContrast.selection ?? highContrast.foreground)
        : theme.textPrimary
    );
    el.setAttribute("stroke-width", "2.2");
  }

  const triggerSelect = (multi: boolean) => {
    if (ids.length === 0) {
      return;
    }
    if (ids.length > 1 && callbacks.onSelectMany) {
      callbacks.onSelectMany(ids, multi);
    } else {
      callbacks.onSelect(ids[0], multi);
    }
  };

  el.addEventListener("click", (evt: Event) => {
    evt.stopPropagation();
    const me = evt as MouseEvent;
    triggerSelect(Boolean(me.ctrlKey || me.metaKey || me.shiftKey));
  });

  el.addEventListener("keydown", (evt: Event) => {
    const ke = evt as KeyboardEvent;
    if (ke.key === "Enter" || ke.key === " ") {
      ke.preventDefault();
      ke.stopPropagation();
      triggerSelect(Boolean(ke.ctrlKey || ke.metaKey || ke.shiftKey));
    }
  });

  el.addEventListener("contextmenu", (evt: Event) => {
    evt.preventDefault();
    evt.stopPropagation();
    callbacks.onContextMenu(ids[0] ?? null, getEventPoint(evt));
  });

  el.addEventListener("pointerenter", (evt: Event) => {
    callbacks.onTooltipShow(tooltip, getEventPoint(evt));
  });

  el.addEventListener("pointermove", (evt: Event) => {
    callbacks.onTooltipMove(tooltip, getEventPoint(evt));
  });

  el.addEventListener("pointerleave", () => {
    callbacks.onTooltipHide();
  });
}

function buildXCoordFn(
  count: number,
  rect: GGPanelRect,
  padPx: number
): (idx: number) => number {
  const innerW = Math.max(1, rect.width - padPx * 2);
  if (count <= 1) {
    return () => rect.x + rect.width * 0.5;
  }
  return (idx: number) => rect.x + padPx + (idx / (count - 1)) * innerW;
}

function buildSteppedPath(
  values: ReadonlyArray<{ idx: number; y: number; phaseIndex: number }>,
  xAt: (idx: number) => number,
  rect: GGPanelRect,
  targetPhase?: number
): string {
  const parts: string[] = [];
  for (let i = 0; i < values.length; i++) {
    const cur = values[i];
    if (targetPhase !== undefined && cur.phaseIndex !== targetPhase) {
      continue;
    }
    if (!Number.isFinite(cur.y)) {
      continue;
    }
    const prev = i > 0 && values[i - 1].phaseIndex === cur.phaseIndex ? values[i - 1] : null;
    const next = i < values.length - 1 && values[i + 1].phaseIndex === cur.phaseIndex ? values[i + 1] : null;
    const cx = xAt(cur.idx);
    const xLeft = prev ? (xAt(prev.idx) + cx) * 0.5 : Math.max(rect.x, cx - (next ? (xAt(next.idx) - cx) * 0.5 : 8));
    const xRight = next ? (cx + xAt(next.idx)) * 0.5 : Math.min(rect.x + rect.width, cx + (prev ? (cx - xAt(prev.idx)) * 0.5 : 8));
    if (parts.length === 0) {
      parts.push(`M${safeNum(xLeft).toFixed(2)},${safeNum(cur.y).toFixed(2)}`);
    } else {
      parts.push(`L${safeNum(xLeft).toFixed(2)},${safeNum(cur.y).toFixed(2)}`);
    }
    parts.push(`L${safeNum(xRight).toFixed(2)},${safeNum(cur.y).toFixed(2)}`);
  }
  return parts.join(" ");
}

function buildCategoryXTicks<TSelectionId>(
  points: SpcPlottedPoint<TSelectionId>[],
  xAt: (idx: number) => number,
  width: number
): AxisTick[] {
  const n = points.length;
  if (n === 0) {
    return [];
  }
  const maxTicks = Math.max(2, Math.min(10, Math.floor(width / 64)));
  const step = Math.max(1, Math.ceil(n / maxTicks));
  const ticks: AxisTick[] = [];
  for (let i = 0; i < n; i += step) {
    ticks.push({
      pos: xAt(i),
      label: truncateLabel(points[i].xLabel || String(i + 1), 12)
    });
  }
  if (n > 1 && (n - 1) % step !== 0 && width - (xAt(n - 1) - xAt(0)) < width) {
    const lastPos = xAt(n - 1);
    const prevTick = ticks[ticks.length - 1];
    if (!prevTick || lastPos - prevTick.pos >= 38) {
      ticks.push({
        pos: lastPos,
        label: truncateLabel(points[n - 1].xLabel || String(n), 12)
      });
    }
  }
  return ticks;
}

interface RightLimitLabelSpec {
  id: string;
  text: string;
  anchorY: number;
  color: string;
  priority: number;
}

function renderRightLimitLabels(
  parent: SVGGElement,
  specs: RightLimitLabelSpec[],
  rect: GGPanelRect,
  viewportRight: number,
  theme: GGThemeTokens,
  fontSize: number
): number {
  if (specs.length === 0) {
    return 0;
  }
  const availW = viewportRight - (rect.x + rect.width + 4);
  if (availW < 28) {
    return 0;
  }
  const anchorX = rect.x + rect.width + 5;
  const maxChars = Math.max(6, Math.floor(availW / (fontSize * 0.56)));
  const labelMap = new Map<string, { text: string; color: string; anchorY: number }>();

  const nodes: LabelNodeInput[] = specs
    .filter((s) => Number.isFinite(s.anchorY))
    .map((s) => {
      const display = truncateLabel(s.text, maxChars);
      labelMap.set(s.id, { text: display, color: s.color, anchorY: s.anchorY });
      return {
        id: s.id,
        anchorX: anchorX + estimateTextWidth(display, fontSize) * 0.5,
        anchorY: s.anchorY,
        width: estimateTextWidth(display, fontSize),
        height: fontSize + 3,
        pointRadius: 0,
        priority: s.priority
      };
    });

  if (nodes.length === 0) {
    return 0;
  }

  const placed = solveRepelLabels(
    nodes,
    {
      left: anchorX - 2,
      top: Math.max(4, rect.y - 6),
      right: Math.max(anchorX + 36, viewportRight - 2),
      bottom: rect.y + rect.height + 6
    },
    {
      boxPadding: 1,
      pointPadding: 0,
      force: 0.9,
      forcePull: 1.2,
      maxIter: 200,
      maxTimeMs: 25,
      maxOverlaps: 20,
      minSegmentLength: 0,
      direction: "y",
      seed: 42
    }
  );

  const g = elSvg("g", { class: "ggbi-spc-limit-labels" });
  let count = 0;
  for (const p of placed) {
    const info = labelMap.get(p.id);
    if (!info || !Number.isFinite(p.y)) {
      continue;
    }
    const clampedY = Math.max(rect.y + 4, Math.min(rect.y + rect.height - 2, p.y));
    g.appendChild(
      elSvg(
        "text",
        {
          class: "ggbi-spc-limit-label",
          x: anchorX,
          y: safeNum(clampedY + fontSize * 0.34),
          fill: info.color,
          "font-family": theme.fontFamily,
          "font-size": fontSize,
          "font-weight": "600",
          "text-anchor": "start"
        },
        info.text
      )
    );
    count++;
  }
  parent.appendChild(g);
  return count;
}

function getVariationLetter(variation: NhsMdcIcons["variation"]): string {
  switch (variation) {
    case "common_cause":
      return "C";
    case "special_improving_high":
    case "special_concern_high":
      return "H";
    case "special_improving_low":
    case "special_concern_low":
      return "L";
    case "special_neither":
      return "S";
  }
}

function getAssuranceLetter(assurance: NhsMdcIcons["assurance"]): string {
  switch (assurance) {
    case "pass":
      return "P";
    case "fail":
      return "F";
    case "hit_or_miss":
      return "?";
    case "none":
      return "";
  }
}

function renderMdcBadges<TSelectionId>(
  parent: SVGGElement,
  suite: SpcSuiteResult<TSelectionId>,
  rect: GGPanelRect,
  headerH: number,
  showMdcIcons: boolean,
  colors: SpcColors,
  theme: GGThemeTokens,
  highContrast?: HighContrastPalette
): void {
  const isHc = Boolean(highContrast?.isHighContrast);
  const badgeGroup = elSvg("g", { class: "ggbi-spc-header" });
  const centerY = rect.y + Math.min(12, headerH * 0.45);
  const fontSize = rect.width < 280 ? 8.5 : 9.5;
  let rightCursor = rect.x + rect.width;

  const drawPill = (
    text: string,
    fill: string,
    stroke: string,
    textColor: string,
    ariaLabel: string,
    className: string,
    dash?: string
  ) => {
    const pillW = Math.max(20, estimateTextWidth(text, fontSize) + 2);
    const pillH = Math.min(18, Math.max(14, headerH - 8));
    const px = rightCursor - pillW;
    if (px < rect.x + 2) {
      return;
    }
    const g = elSvg("g", {
      class: className,
      role: "img",
      "aria-label": ariaLabel
    });
    g.appendChild(
      elSvg("rect", {
        x: safeNum(px),
        y: safeNum(centerY - pillH * 0.5),
        width: safeNum(pillW),
        height: safeNum(pillH),
        rx: 9,
        ry: 9,
        fill,
        stroke,
        "stroke-width": isHc ? 1.5 : 1.1,
        "stroke-dasharray": dash
      })
    );
    g.appendChild(
      elSvg(
        "text",
        {
          x: safeNum(px + pillW * 0.5),
          y: safeNum(centerY + fontSize * 0.34),
          fill: textColor,
          "font-family": theme.fontFamily,
          "font-size": fontSize,
          "font-weight": "700",
          "text-anchor": "middle"
        },
        text
      )
    );
    badgeGroup.appendChild(g);
    rightCursor = px - 5;
  };

  if (showMdcIcons) {
    const { variation, assurance, variationLabel, assuranceLabel } = suite.nhsMdcIcons;

    if (assurance !== "none") {
      const aLetter = getAssuranceLetter(assurance);
      const aColor =
        assurance === "pass"
          ? colors.improving
          : assurance === "fail"
            ? colors.concern
            : colors.neutral;
      const aDash = isHc
        ? assurance === "fail"
          ? "3,2"
          : assurance === "hit_or_miss"
            ? "1.5,2"
            : undefined
        : undefined;
      drawPill(
        `MDC:${aLetter}`,
        isHc ? (highContrast?.background ?? "#000000") : aColor,
        isHc ? aColor : aColor,
        isHc ? (highContrast?.foreground ?? "#ffffff") : "#FFFFFF",
        assuranceLabel,
        `ggbi-mdc-badge ggbi-mdc-assurance ggbi-mdc-${assurance}`,
        aDash
      );
    }

    const vLetter = getVariationLetter(variation);
    const vColor =
      variation === "special_improving_high" || variation === "special_improving_low"
        ? colors.improving
        : variation === "special_concern_high" || variation === "special_concern_low"
          ? colors.concern
          : variation === "special_neither"
            ? colors.neither
            : colors.neutral;
    const vDash = isHc
      ? variation.includes("concern")
        ? "3,2"
        : variation === "common_cause"
          ? "1.5,2"
          : undefined
      : undefined;
    drawPill(
      `VAR:${vLetter}`,
      isHc ? (highContrast?.background ?? "#000000") : vColor,
      vColor,
      isHc ? (highContrast?.foreground ?? "#ffffff") : "#FFFFFF",
      variationLabel,
      `ggbi-mdc-badge ggbi-mdc-variation ggbi-mdc-${variation}`,
      vDash
    );
  }

  if (suite.sigmaZ !== undefined && Number.isFinite(suite.sigmaZ)) {
    drawPill(
      `σz=${suite.sigmaZ.toFixed(2)}`,
      isHc ? (highContrast?.background ?? "#000000") : theme.panelBackground,
      isHc ? (highContrast?.foreground ?? "#ffffff") : theme.panelBorder,
      isHc ? (highContrast?.foreground ?? "#ffffff") : theme.textPrimary,
      `Laney dispersion factor sigma z = ${suite.sigmaZ.toFixed(3)}`,
      "ggbi-spc-sigmaz"
    );
  }

  if (
    (suite.ruleSet === "anhoj" || suite.anhoj.shiftSignal || suite.anhoj.crossingsSignal) &&
    rightCursor - rect.x >= 120
  ) {
    const shiftTag = suite.anhoj.shiftSignal ? "!" : "";
    const crossTag = suite.anhoj.crossingsSignal ? "!" : "";
    drawPill(
      `Run ${suite.anhoj.longestRun}/${suite.anhoj.longestRunMax}${shiftTag} · X ${suite.anhoj.crossings}/${suite.anhoj.crossingsMin}${crossTag}`,
      isHc ? (highContrast?.background ?? "#000000") : theme.panelBackground,
      isHc ? (highContrast?.foreground ?? "#ffffff") : theme.panelBorder,
      isHc ? (highContrast?.foreground ?? "#ffffff") : theme.textSecondary,
      `Anhøj rules: longest run ${suite.anhoj.longestRun} (max ${suite.anhoj.longestRunMax}), crossings ${suite.anhoj.crossings} (min ${suite.anhoj.crossingsMin})`,
      "ggbi-spc-anhoj"
    );
  }

  // Left-aligned primary chart title in header strip
  if (rightCursor - rect.x >= 72) {
    badgeGroup.appendChild(
      elSvg(
        "text",
        {
          class: "ggbi-spc-title",
          x: rect.x,
          y: safeNum(centerY + fontSize * 0.34),
          fill: isHc ? (highContrast?.foreground ?? "#ffffff") : theme.textPrimary,
          "font-family": theme.fontFamily,
          "font-size": rect.width < 280 ? 9 : 10.5,
          "font-weight": "700"
        },
        truncateLabel(suite.primaryTitle, Math.max(10, Math.floor((rightCursor - rect.x) / 6.2)))
      )
    );
  }

  parent.appendChild(badgeGroup);
}

export function renderSpcControlSuite<TSelectionId>(
  ctx: PanelRenderContext<TSelectionId>
): PanelRenderResult {
  const { panelGroup, panelRect, rows, spec, theme, highContrast, viewport } = ctx;
  const spcCfg = spec.spc ?? DEFAULT_GG_SPC_CONFIG;
  const colors = resolveSpcColors(theme, highContrast);
  const isCompact = panelRect.width < 320 || panelRect.height < 200;
  const isHc = Boolean(highContrast?.isHighContrast);

  const spcRows: SpcInputRow<TSelectionId>[] = rows
    .filter((r) => typeof r.y === "number" && Number.isFinite(r.y))
    .map((r) => ({
      rowIndex: r.rowIndex,
      x: r.x,
      y: r.y,
      y2: r.y2,
      phase: r.facetRow,
      label: r.label,
      selectionId: r.selectionId
    }));

  const suite =
    spcRows.length === 0
      ? null
      : computeSpcSuite(spcRows, {
          spcChartType: spcCfg.spcChartType,
          ruleSet: spcCfg.ruleSet,
          improvementDirection: spcCfg.improvementDirection,
          targetValue: spcCfg.targetValue,
          ewmaLambda: spcCfg.ewmaLambda,
          ewmaL: spcCfg.ewmaL,
          cusumK: spcCfg.cusumK,
          cusumH: spcCfg.cusumH
        });

  if (!suite || suite.points.length === 0) {
    drawAxesAndGrid(panelGroup, panelRect, theme, {
      xTitle: ctx.columnLabels.x ?? "Sequence",
      yTitle: ctx.columnLabels.y ?? "Value"
    });
    panelGroup.appendChild(
      elSvg(
        "text",
        {
          class: "ggbi-empty-state",
          x: panelRect.x + panelRect.width * 0.5,
          y: panelRect.y + panelRect.height * 0.5,
          fill: theme.textMuted,
          "font-family": theme.fontFamily,
          "font-size": isCompact ? 9 : theme.fontSizeLabel,
          "text-anchor": "middle"
        },
        "Bind numeric Y (and optional X / Y2 denominator / Facet Row phase)"
      )
    );
    return { renderMode: "svg", markCount: 0, visibleLabelCount: 0 };
  }

  // Reserve header strip for NHS MDC badges & σz / Anhøj status chip
  const hasHeader =
    viewport.height >= 160 &&
    (spcCfg.showMdcIcons || suite.sigmaZ !== undefined || spcCfg.ruleSet === "anhoj");
  const headerH = hasHeader ? (isCompact ? 22 : 28) : 0;
  const bodyTop = panelRect.y + headerH;
  const bodyH = Math.max(40, panelRect.height - headerH);

  // Split dual panel for XmR / Xbar-R / Xbar-S / CUSUM when tall enough
  const splitDual =
    suite.hasSecondaryPanel &&
    spcCfg.showSecondaryPanel &&
    panelRect.height >= 220 &&
    bodyH >= 130;

  let primaryRect: GGPanelRect;
  let secondaryRect: GGPanelRect | null = null;
  if (splitDual) {
    const gap = Math.max(14, Math.round(bodyH * 0.08));
    const primaryH = Math.max(60, Math.round((bodyH - gap) * 0.64));
    const secondaryH = Math.max(40, bodyH - gap - primaryH);
    primaryRect = { x: panelRect.x, y: bodyTop, width: panelRect.width, height: primaryH };
    secondaryRect = {
      x: panelRect.x,
      y: bodyTop + primaryH + gap,
      width: panelRect.width,
      height: secondaryH
    };
  } else {
    primaryRect = { x: panelRect.x, y: bodyTop, width: panelRect.width, height: bodyH };
  }

  if (hasHeader) {
    renderMdcBadges(
      panelGroup,
      suite,
      panelRect,
      headerH,
      spcCfg.showMdcIcons,
      colors,
      theme,
      highContrast
    );
  }

  const pts = suite.points;
  const xPad = Math.min(18, Math.max(8, primaryRect.width * 0.03));
  const xAt = buildXCoordFn(pts.length, primaryRect, xPad);

  // --- Primary Y scale ---
  let yMin = Infinity;
  let yMax = -Infinity;
  const includeVal = (v: number | null | undefined) => {
    if (typeof v === "number" && Number.isFinite(v)) {
      if (v < yMin) yMin = v;
      if (v > yMax) yMax = v;
    }
  };
  for (const pt of pts) {
    includeVal(pt.value);
    includeVal(pt.cl);
    includeVal(pt.ucl);
    includeVal(pt.lcl);
  }
  includeVal(suite.targetValue);
  if (!Number.isFinite(yMin) || !Number.isFinite(yMax)) {
    yMin = 0;
    yMax = 1;
  }
  if (yMin === yMax) {
    const pad = yMin === 0 ? 1 : Math.abs(yMin) * 0.15;
    yMin -= pad;
    yMax += pad;
  } else {
    const pad = (yMax - yMin) * 0.08;
    const isNonNegAttribute =
      suite.chartType === "p" ||
      suite.chartType === "np" ||
      suite.chartType === "c" ||
      suite.chartType === "u" ||
      suite.chartType === "laney_p" ||
      suite.chartType === "laney_u";
    yMin = isNonNegAttribute && yMin >= 0 ? Math.max(0, yMin - pad) : yMin - pad;
    yMax =
      (suite.chartType === "p" || suite.chartType === "laney_p") && yMax <= 1
        ? Math.min(1, yMax + pad)
        : yMax + pad;
  }

  const yScale = createStyledYScale(
    [yMin, yMax],
    primaryRect.y + primaryRect.height,
    primaryRect.y,
    spec.styling
  );

  const primaryXTicks = splitDual ? [] : buildCategoryXTicks(pts, xAt, primaryRect.width);
  drawAxesAndGrid(panelGroup, primaryRect, theme, {
    xTicks: primaryXTicks,
    yTicks: buildNumericTicks(yScale, primaryRect.height, 2),
    xTitle: !splitDual && ctx.panelCount === 1 ? ctx.columnLabels.x : undefined,
    yTitle: ctx.panelCount === 1 && !splitDual ? suite.primaryTitle : undefined,
    showXGrid: true,
    showYGrid: true,
    rotateXLabels: !splitDual
  });

  const primaryMarks = elSvg("g", { class: "ggbi-spc-primary-marks" });
  let markCount = 0;
  let visibleLabelCount = 0;

  // ±1σ and ±2σ zone bands per phase (skip solid fills in High Contrast mode)
  if (!isHc) {
    for (const phase of suite.phases) {
      const phasePts = pts.filter((p) => p.phaseIndex === phase.phaseIndex);
      if (phasePts.length < 2) {
        continue;
      }
      const s2Upper = phasePts
        .filter((p) => p.sigma2Upper !== null && Number.isFinite(p.sigma2Upper))
        .map((p) => ({ x: xAt(p.index), y: yScale.scale(p.sigma2Upper!) }));
      const s2Lower = phasePts
        .filter((p) => p.sigma2Lower !== null && Number.isFinite(p.sigma2Lower))
        .map((p) => ({ x: xAt(p.index), y: yScale.scale(p.sigma2Lower!) }));
      if (s2Upper.length >= 2 && s2Lower.length >= 2) {
        primaryMarks.appendChild(
          elSvg("path", {
            class: "ggbi-spc-zone-2sigma",
            d: buildAreaPath(s2Upper, s2Lower),
            fill: colors.sigma2Band,
            opacity: 0.28,
            stroke: "none"
          })
        );
      }

      const s1Upper = phasePts
        .filter((p) => p.sigma1Upper !== null && Number.isFinite(p.sigma1Upper))
        .map((p) => ({ x: xAt(p.index), y: yScale.scale(p.sigma1Upper!) }));
      const s1Lower = phasePts
        .filter((p) => p.sigma1Lower !== null && Number.isFinite(p.sigma1Lower))
        .map((p) => ({ x: xAt(p.index), y: yScale.scale(p.sigma1Lower!) }));
      if (s1Upper.length >= 2 && s1Lower.length >= 2) {
        primaryMarks.appendChild(
          elSvg("path", {
            class: "ggbi-spc-zone-1sigma",
            d: buildAreaPath(s1Upper, s1Lower),
            fill: colors.sigma1Band,
            opacity: 0.28,
            stroke: "none"
          })
        );
      }
    }
  }

  // Stepped per-phase UCL, CL, LCL lines
  for (const phase of suite.phases) {
    const uclPath = buildSteppedPath(
      pts.map((p) => ({ idx: p.index, y: yScale.scale(p.ucl), phaseIndex: p.phaseIndex })),
      xAt,
      primaryRect,
      phase.phaseIndex
    );
    const lclPath = buildSteppedPath(
      pts.map((p) => ({ idx: p.index, y: yScale.scale(p.lcl), phaseIndex: p.phaseIndex })),
      xAt,
      primaryRect,
      phase.phaseIndex
    );
    const clPath = buildSteppedPath(
      pts.map((p) => ({ idx: p.index, y: yScale.scale(p.cl), phaseIndex: p.phaseIndex })),
      xAt,
      primaryRect,
      phase.phaseIndex
    );

    if (uclPath) {
      primaryMarks.appendChild(
        elSvg("path", {
          class: "ggbi-spc-ucl",
          d: uclPath,
          fill: "none",
          stroke: colors.limitLine,
          "stroke-width": 1.3,
          "stroke-dasharray": "5,3"
        })
      );
    }
    if (lclPath) {
      primaryMarks.appendChild(
        elSvg("path", {
          class: "ggbi-spc-lcl",
          d: lclPath,
          fill: "none",
          stroke: colors.limitLine,
          "stroke-width": 1.3,
          "stroke-dasharray": "5,3"
        })
      );
    }
    if (clPath) {
      primaryMarks.appendChild(
        elSvg("path", {
          class: "ggbi-spc-cl",
          d: clPath,
          fill: "none",
          stroke: colors.clLine,
          "stroke-width": 1.6
        })
      );
    }

    // Compact phase label when multi-phase
    if (suite.phases.length > 1) {
      const startX = xAt(phase.startIndex);
      const endX = xAt(phase.endIndex);
      const span = endX - startX;
      if (span >= 34) {
        primaryMarks.appendChild(
          elSvg(
            "text",
            {
              class: "ggbi-spc-phase-label",
              x: safeNum((startX + endX) * 0.5),
              y: safeNum(primaryRect.y + 10),
              fill: isHc ? (highContrast?.foreground ?? "#ffffff") : theme.textSecondary,
              "font-family": theme.fontFamily,
              "font-size": 8.5,
              "font-weight": "600",
              "text-anchor": "middle"
            },
            truncateLabel(phase.phaseName, Math.max(6, Math.floor(span / 6)))
          )
        );
      }
    }
  }

  // Phase split vertical dashed dividers
  for (let i = 1; i < suite.phases.length; i++) {
    const prev = suite.phases[i - 1];
    const cur = suite.phases[i];
    const splitX = (xAt(prev.endIndex) + xAt(cur.startIndex)) * 0.5;
    primaryMarks.appendChild(
      elSvg("line", {
        class: "ggbi-spc-phase-split",
        x1: safeNum(splitX),
        y1: safeNum(primaryRect.y),
        x2: safeNum(splitX),
        y2: safeNum(primaryRect.y + primaryRect.height),
        stroke: colors.phaseSplit,
        "stroke-width": 1.2,
        "stroke-dasharray": "4,3"
      })
    );
    if (secondaryRect) {
      primaryMarks.appendChild(
        elSvg("line", {
          class: "ggbi-spc-phase-split-secondary",
          x1: safeNum(splitX),
          y1: safeNum(secondaryRect.y),
          x2: safeNum(splitX),
          y2: safeNum(secondaryRect.y + secondaryRect.height),
          stroke: colors.phaseSplit,
          "stroke-width": 1.1,
          "stroke-dasharray": "4,3"
        })
      );
    }
  }

  // Optional target line
  if (suite.targetValue !== null && Number.isFinite(suite.targetValue)) {
    const ty = yScale.scale(suite.targetValue);
    primaryMarks.appendChild(
      elSvg("line", {
        class: "ggbi-spc-target-line",
        x1: safeNum(primaryRect.x),
        y1: safeNum(ty),
        x2: safeNum(primaryRect.x + primaryRect.width),
        y2: safeNum(ty),
        stroke: colors.targetLine,
        "stroke-width": 1.4,
        "stroke-dasharray": "2,3"
      })
    );
  }

  // Series connecting line
  const seriesCoords = pts.map((p) => ({ x: xAt(p.index), y: yScale.scale(p.value) }));
  if (seriesCoords.length >= 2) {
    primaryMarks.appendChild(
      elSvg("path", {
        class: "ggbi-spc-series",
        d: buildLinePath(seriesCoords),
        fill: "none",
        stroke: colors.seriesLine,
        "stroke-width": 1.5
      })
    );
  }

  // Data points & dual-encoded special-cause violation glyphs
  const dotR = isCompact ? 3 : 3.8;
  const glyphSize = isCompact ? 4.5 : 5.5;
  for (const pt of pts) {
    const cx = xAt(pt.index);
    const cy = yScale.scale(pt.value);
    const tooltipItems = [
      { displayName: ctx.columnLabels.x ?? "Point", value: pt.xLabel || String(pt.index + 1) },
      { displayName: suite.primaryTitle, value: formatNum(pt.value, 4) },
      { displayName: "CL", value: formatNum(pt.cl, 4) },
      { displayName: "UCL", value: formatNum(pt.ucl, 4) },
      { displayName: "LCL", value: formatNum(pt.lcl, 4) }
    ];
    if (pt.denominator !== undefined && Number.isFinite(pt.denominator)) {
      tooltipItems.push({ displayName: ctx.columnLabels.y2 ?? "Denominator", value: formatNum(pt.denominator, 2) });
    }
    if (suite.phases.length > 1) {
      tooltipItems.push({ displayName: "Phase", value: pt.phaseName });
    }

    if (pt.violation) {
      const ruleText = pt.violation.labels.join("; ");
      tooltipItems.push({ displayName: "Violation", value: ruleText });
      const vColor = resolveViolationColor(pt.value, pt.cl, spcCfg.improvementDirection, colors);
      const aria = `${pt.xLabel}: ${formatNum(pt.value, 3)} — Special cause (${ruleText})`;
      const glyphEl = createViolationGlyph(
        pt.violation.glyph,
        cx,
        cy,
        glyphSize,
        vColor,
        theme.panelBackground,
        "ggbi-spc-violation ggbi-mark",
        aria
      );
      attachPointInteractivity(
        glyphEl,
        pt,
        aria,
        { items: tooltipItems, selectionId: pt.selectionIds[0] },
        ctx
      );
      primaryMarks.appendChild(glyphEl);
    } else {
      const aria = `${pt.xLabel}: ${formatNum(pt.value, 3)} — Common cause`;
      const circle = elSvg("circle", {
        class: "ggbi-spc-point ggbi-mark",
        cx: safeNum(cx),
        cy: safeNum(cy),
        r: dotR,
        fill: colors.pointFill,
        stroke: theme.panelBackground,
        "stroke-width": 0.9
      });
      attachPointInteractivity(
        circle,
        pt,
        aria,
        { items: tooltipItems, selectionId: pt.selectionIds[0] },
        ctx
      );
      primaryMarks.appendChild(circle);
    }
    markCount++;
  }

  panelGroup.appendChild(primaryMarks);

  // Right-edge repelled limit labels for primary panel
  const lastPt = pts[pts.length - 1];
  const labelFontSize = isCompact ? 8 : 9;
  const primaryLimitLabels: RightLimitLabelSpec[] = [
    {
      id: "primary-ucl",
      text: `UCL ${formatNum(lastPt.ucl, 2)}`,
      anchorY: yScale.scale(lastPt.ucl),
      color: colors.limitLine,
      priority: 10
    },
    {
      id: "primary-cl",
      text: `CL ${formatNum(lastPt.cl, 2)}`,
      anchorY: yScale.scale(lastPt.cl),
      color: colors.clLine,
      priority: 12
    },
    {
      id: "primary-lcl",
      text: `LCL ${formatNum(lastPt.lcl, 2)}`,
      anchorY: yScale.scale(lastPt.lcl),
      color: colors.limitLine,
      priority: 10
    }
  ];
  if (suite.targetValue !== null && Number.isFinite(suite.targetValue)) {
    primaryLimitLabels.push({
      id: "primary-target",
      text: `Tgt ${formatNum(suite.targetValue, 2)}`,
      anchorY: yScale.scale(suite.targetValue),
      color: colors.targetLine,
      priority: 9
    });
  }
  visibleLabelCount += renderRightLimitLabels(
    panelGroup,
    primaryLimitLabels,
    primaryRect,
    viewport.width,
    theme,
    labelFontSize
  );

  // --- Secondary Panel (MR / R / S / CUSUM) ---
  if (secondaryRect) {
    const secMarks = elSvg("g", { class: "ggbi-spc-secondary-marks" });
    panelGroup.appendChild(
      elSvg(
        "text",
        {
          class: "ggbi-spc-secondary-title",
          x: secondaryRect.x,
          y: safeNum(secondaryRect.y - 4),
          fill: isHc ? (highContrast?.foreground ?? "#ffffff") : theme.textSecondary,
          "font-family": theme.fontFamily,
          "font-size": isCompact ? 8 : 9,
          "font-weight": "600"
        },
        suite.secondaryTitle
      )
    );

    if (suite.chartType === "cusum") {
      let cMax = spcCfg.cusumH;
      for (const p of pts) {
        if (typeof p.cusumPlus === "number" && Number.isFinite(p.cusumPlus) && p.cusumPlus > cMax) {
          cMax = p.cusumPlus;
        }
        if (typeof p.cusumMinus === "number" && Number.isFinite(p.cusumMinus) && p.cusumMinus > cMax) {
          cMax = p.cusumMinus;
        }
        if (typeof p.cusumH === "number" && Number.isFinite(p.cusumH) && p.cusumH > cMax) {
          cMax = p.cusumH;
        }
      }
      const cScale = createLinearScale(
        [0, Math.max(1, cMax * 1.12)],
        [secondaryRect.y + secondaryRect.height, secondaryRect.y]
      );

      drawAxesAndGrid(panelGroup, secondaryRect, theme, {
        xTicks: buildCategoryXTicks(pts, xAt, secondaryRect.width),
        yTicks: buildNumericTicks(cScale, secondaryRect.height, 1),
        xTitle: ctx.panelCount === 1 ? ctx.columnLabels.x : undefined,
        rotateXLabels: true
      });

      const hVal = pts[pts.length - 1].cusumH ?? spcCfg.cusumH;
      const hY = cScale.scale(hVal);
      secMarks.appendChild(
        elSvg("line", {
          class: "ggbi-spc-cusum-h",
          x1: safeNum(secondaryRect.x),
          y1: safeNum(hY),
          x2: safeNum(secondaryRect.x + secondaryRect.width),
          y2: safeNum(hY),
          stroke: colors.concern,
          "stroke-width": 1.3,
          "stroke-dasharray": "5,3"
        })
      );

      const plusPath = buildLinePath(
        pts
          .filter((p) => typeof p.cusumPlus === "number" && Number.isFinite(p.cusumPlus))
          .map((p) => ({ x: xAt(p.index), y: cScale.scale(p.cusumPlus!) }))
      );
      const minusPath = buildLinePath(
        pts
          .filter((p) => typeof p.cusumMinus === "number" && Number.isFinite(p.cusumMinus))
          .map((p) => ({ x: xAt(p.index), y: cScale.scale(p.cusumMinus!) }))
      );

      if (plusPath) {
        secMarks.appendChild(
          elSvg("path", {
            class: "ggbi-spc-cusum-plus",
            d: plusPath,
            fill: "none",
            stroke: colors.cusumPlus,
            "stroke-width": 1.6
          })
        );
      }
      if (minusPath) {
        secMarks.appendChild(
          elSvg("path", {
            class: "ggbi-spc-cusum-minus",
            d: minusPath,
            fill: "none",
            stroke: colors.cusumMinus,
            "stroke-width": 1.5,
            "stroke-dasharray": "4,3"
          })
        );
      }

      for (const p of pts) {
        if (p.cusumUpperSignal && typeof p.cusumPlus === "number" && Number.isFinite(p.cusumPlus)) {
          const aria = `${p.xLabel}: CUSUM C+ ${formatNum(p.cusumPlus, 2)} > h (${formatNum(hVal, 2)})`;
          const marker = createViolationGlyph(
            "triangle_up",
            xAt(p.index),
            cScale.scale(p.cusumPlus),
            4.6,
            colors.cusumPlus,
            theme.panelBackground,
            "ggbi-spc-violation ggbi-spc-cusum-signal ggbi-mark",
            aria
          );
          attachPointInteractivity(
            marker,
            p,
            aria,
            {
              items: [
                { displayName: ctx.columnLabels.x ?? "Point", value: p.xLabel },
                { displayName: "C+", value: formatNum(p.cusumPlus, 3) },
                { displayName: "h", value: formatNum(hVal, 2) }
              ],
              selectionId: p.selectionIds[0]
            },
            ctx
          );
          secMarks.appendChild(marker);
          markCount++;
        }
        if (p.cusumLowerSignal && typeof p.cusumMinus === "number" && Number.isFinite(p.cusumMinus)) {
          const aria = `${p.xLabel}: CUSUM C- ${formatNum(p.cusumMinus, 2)} > h (${formatNum(hVal, 2)})`;
          const marker = createViolationGlyph(
            "triangle_down",
            xAt(p.index),
            cScale.scale(p.cusumMinus),
            4.6,
            colors.cusumMinus,
            theme.panelBackground,
            "ggbi-spc-violation ggbi-spc-cusum-signal ggbi-mark",
            aria
          );
          attachPointInteractivity(
            marker,
            p,
            aria,
            {
              items: [
                { displayName: ctx.columnLabels.x ?? "Point", value: p.xLabel },
                { displayName: "C-", value: formatNum(p.cusumMinus, 3) },
                { displayName: "h", value: formatNum(hVal, 2) }
              ],
              selectionId: p.selectionIds[0]
            },
            ctx
          );
          secMarks.appendChild(marker);
          markCount++;
        }
      }

      visibleLabelCount += renderRightLimitLabels(
        panelGroup,
        [
          {
            id: "cusum-h",
            text: `h = ${formatNum(hVal, 2)}`,
            anchorY: hY,
            color: colors.concern,
            priority: 10
          },
          {
            id: "cusum-plus",
            text: "C+ (solid)",
            anchorY: cScale.scale(lastPt.cusumPlus ?? 0),
            color: colors.cusumPlus,
            priority: 8
          },
          {
            id: "cusum-minus",
            text: "C- (dash)",
            anchorY: cScale.scale(lastPt.cusumMinus ?? 0),
            color: colors.cusumMinus,
            priority: 8
          }
        ],
        secondaryRect,
        viewport.width,
        theme,
        labelFontSize
      );
    } else {
      // MR / R / S secondary panel
      let sMax = 0;
      for (const p of pts) {
        if (typeof p.secondaryValue === "number" && Number.isFinite(p.secondaryValue) && p.secondaryValue > sMax) {
          sMax = p.secondaryValue;
        }
        if (typeof p.secondaryUcl === "number" && Number.isFinite(p.secondaryUcl) && p.secondaryUcl > sMax) {
          sMax = p.secondaryUcl;
        }
        if (typeof p.secondaryCl === "number" && Number.isFinite(p.secondaryCl) && p.secondaryCl > sMax) {
          sMax = p.secondaryCl;
        }
      }
      const sScale = createLinearScale(
        [0, Math.max(1e-6, sMax * 1.12)],
        [secondaryRect.y + secondaryRect.height, secondaryRect.y]
      );

      drawAxesAndGrid(panelGroup, secondaryRect, theme, {
        xTicks: buildCategoryXTicks(pts, xAt, secondaryRect.width),
        yTicks: buildNumericTicks(sScale, secondaryRect.height, 2),
        xTitle: ctx.panelCount === 1 ? ctx.columnLabels.x : undefined,
        rotateXLabels: true
      });

      const secValid = pts.filter(
        (p) => typeof p.secondaryValue === "number" && Number.isFinite(p.secondaryValue)
      );
      for (const phase of suite.phases) {
        const sUclPath = buildSteppedPath(
          pts
            .filter((p) => typeof p.secondaryUcl === "number" && Number.isFinite(p.secondaryUcl))
            .map((p) => ({ idx: p.index, y: sScale.scale(p.secondaryUcl!), phaseIndex: p.phaseIndex })),
          xAt,
          secondaryRect,
          phase.phaseIndex
        );
        const sClPath = buildSteppedPath(
          pts
            .filter((p) => typeof p.secondaryCl === "number" && Number.isFinite(p.secondaryCl))
            .map((p) => ({ idx: p.index, y: sScale.scale(p.secondaryCl!), phaseIndex: p.phaseIndex })),
          xAt,
          secondaryRect,
          phase.phaseIndex
        );
        if (sUclPath) {
          secMarks.appendChild(
            elSvg("path", {
              class: "ggbi-spc-secondary-ucl",
              d: sUclPath,
              fill: "none",
              stroke: colors.limitLine,
              "stroke-width": 1.2,
              "stroke-dasharray": "5,3"
            })
          );
        }
        if (sClPath) {
          secMarks.appendChild(
            elSvg("path", {
              class: "ggbi-spc-secondary-cl",
              d: sClPath,
              fill: "none",
              stroke: colors.clLine,
              "stroke-width": 1.4
            })
          );
        }
      }

      if (secValid.length >= 2) {
        secMarks.appendChild(
          elSvg("path", {
            class: "ggbi-spc-secondary-series",
            d: buildLinePath(secValid.map((p) => ({ x: xAt(p.index), y: sScale.scale(p.secondaryValue!) }))),
            fill: "none",
            stroke: colors.seriesLine,
            "stroke-width": 1.35
          })
        );
      }

      for (const p of secValid) {
        const val = p.secondaryValue!;
        const overUcl = typeof p.secondaryUcl === "number" && val > p.secondaryUcl;
        if (overUcl) {
          const aria = `${p.xLabel}: ${suite.secondaryTitle} ${formatNum(val, 3)} beyond UCL`;
          const marker = createViolationGlyph(
            "diamond",
            xAt(p.index),
            sScale.scale(val),
            4.2,
            colors.concern,
            theme.panelBackground,
            "ggbi-spc-violation ggbi-mark",
            aria
          );
          attachPointInteractivity(
            marker,
            p,
            aria,
            {
              items: [
                { displayName: ctx.columnLabels.x ?? "Point", value: p.xLabel },
                { displayName: suite.secondaryTitle, value: formatNum(val, 4) },
                { displayName: "UCL", value: formatNum(p.secondaryUcl, 4) }
              ],
              selectionId: p.selectionIds[0]
            },
            ctx
          );
          secMarks.appendChild(marker);
        } else {
          const aria = `${p.xLabel}: ${suite.secondaryTitle} ${formatNum(val, 3)}`;
          const dot = elSvg("circle", {
            class: "ggbi-spc-secondary-point ggbi-mark",
            cx: safeNum(xAt(p.index)),
            cy: safeNum(sScale.scale(val)),
            r: 2.6,
            fill: colors.pointFill,
            stroke: theme.panelBackground,
            "stroke-width": 0.7
          });
          attachPointInteractivity(
            dot,
            p,
            aria,
            {
              items: [
                { displayName: ctx.columnLabels.x ?? "Point", value: p.xLabel },
                { displayName: suite.secondaryTitle, value: formatNum(val, 4) },
                { displayName: "CL", value: formatNum(p.secondaryCl, 4) }
              ],
              selectionId: p.selectionIds[0]
            },
            ctx
          );
          secMarks.appendChild(dot);
        }
        markCount++;
      }

      const sLabels: RightLimitLabelSpec[] = [];
      if (typeof lastPt.secondaryUcl === "number" && Number.isFinite(lastPt.secondaryUcl)) {
        sLabels.push({
          id: "sec-ucl",
          text: `UCL ${formatNum(lastPt.secondaryUcl, 2)}`,
          anchorY: sScale.scale(lastPt.secondaryUcl),
          color: colors.limitLine,
          priority: 10
        });
      }
      if (typeof lastPt.secondaryCl === "number" && Number.isFinite(lastPt.secondaryCl)) {
        sLabels.push({
          id: "sec-cl",
          text: `CL ${formatNum(lastPt.secondaryCl, 2)}`,
          anchorY: sScale.scale(lastPt.secondaryCl),
          color: colors.clLine,
          priority: 11
        });
      }
      visibleLabelCount += renderRightLimitLabels(
        panelGroup,
        sLabels,
        secondaryRect,
        viewport.width,
        theme,
        labelFontSize
      );
    }

    panelGroup.appendChild(secMarks);
  }

  return { renderMode: "svg", markCount, visibleLabelCount };
}
