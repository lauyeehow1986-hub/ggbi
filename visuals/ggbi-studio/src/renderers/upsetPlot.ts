import { computeUpSetIntersections } from "@ggbi/clinical";
import { createBandScale, createLinearScale, getDiscreteColor } from "@ggbi/core";
import {
  buildNumericTicks,
  elSvg,
  formatNum,
  getEventPoint,
  safeNum,
  truncateLabel
} from "./svgHelpers";
import type { PanelRenderContext, PanelRenderResult } from "./types";

export function renderUpSetPlot<TSelectionId>(
  ctx: PanelRenderContext<TSelectionId>
): PanelRenderResult {
  const { panelGroup, panelRect, rows, spec, theme, highContrast, callbacks } = ctx;
  const isCompact = panelRect.width < 280 || panelRect.height < 180;
  const isHc = Boolean(highContrast?.isHighContrast);
  const strokeMain = isHc ? (highContrast?.foreground ?? "#ffffff") : theme.textPrimary;
  const mutedCol = isHc ? (highContrast?.foregroundNeutralLight ?? "#555555") : theme.gridMajor;
  const barColor = isHc ? (highContrast?.hyperlink ?? strokeMain) : getDiscreteColor(spec.palette, 0, 4);
  const setBarColor = isHc ? strokeMain : getDiscreteColor(spec.palette, 1, 4);

  const normalizedRows = rows.map((row) => {
    const hasLabel = row.label !== null && row.label !== undefined && String(row.label).trim() !== "";
    const y2Fallback =
      (row.y2 === null || row.y2 === undefined) &&
      row.y2Label !== null &&
      row.y2Label !== undefined &&
      String(row.y2Label).trim() !== ""
        ? String(row.y2Label).trim()
        : null;
    return !hasLabel && y2Fallback ? { ...row, label: y2Fallback } : row;
  });

  const result = computeUpSetIntersections(normalizedRows, {
    maxSets: isCompact ? 6 : 10,
    maxIntersections: isCompact ? 10 : 20
  });

  if (result.sets.length === 0 || result.intersections.length === 0) {
    panelGroup.appendChild(
      elSvg("rect", {
        class: "ggbi-panel-bg",
        x: panelRect.x,
        y: panelRect.y,
        width: panelRect.width,
        height: panelRect.height,
        fill: theme.panelBackground
      })
    );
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
        "Bind delimited sets (X) or long subject (Label) + set (X)"
      )
    );
    return { renderMode: "svg", markCount: 0, visibleLabelCount: 0 };
  }

  // Outer panel background for clean hybrid/theme consistency
  panelGroup.appendChild(
    elSvg("rect", {
      class: "ggbi-panel-bg",
      x: panelRect.x,
      y: panelRect.y,
      width: panelRect.width,
      height: panelRect.height,
      fill: theme.panelBackground
    })
  );

  // 3-region Lex (2014) UpSet geometry (with left count label reserve so "90" never clips)
  const leftCountReserve = isCompact ? 14 : 22;
  const labelReserve = isCompact ? 42 : Math.min(90, Math.max(54, panelRect.width * 0.14));
  const setBarMaxW = isCompact
    ? Math.max(24, Math.floor(panelRect.width * 0.16))
    : Math.max(48, Math.floor(panelRect.width * 0.18));
  const regionGap = isCompact ? 8 : 14;
  const leftW = leftCountReserve + setBarMaxW + labelReserve;
  const matrixX = panelRect.x + leftW + regionGap;
  const matrixW = Math.max(40, panelRect.width - leftW - regionGap);

  const topPad = isCompact ? 12 : 18;
  const topH = Math.max(36, Math.floor((panelRect.height - regionGap - topPad) * 0.56));
  const matrixY = panelRect.y + topPad + topH + regionGap;
  const matrixH = Math.max(36, panelRect.height - topPad - topH - regionGap);

  const maxInterSize = Math.max(1, ...result.intersections.map((i) => i.size));
  const maxSetSize = Math.max(1, ...result.sets.map((s) => s.size));

  const interKeys = result.intersections.map((_i, idx) => String(idx));
  const setKeys = result.sets.map((s) => String(s.index));

  const xScale = createBandScale(interKeys, [matrixX, matrixX + matrixW], 0.28, 0.12);
  const yBarScale = createLinearScale([0, maxInterSize * 1.12], [panelRect.y + topPad + topH, panelRect.y + topPad]);
  const ySetScale = createBandScale(setKeys, [matrixY, matrixY + matrixH], 0.18, 0.1);
  const setBarXScale = createLinearScale([0, maxSetSize], [0, setBarMaxW]);

  const barW = Math.max(3, Math.min(isCompact ? 18 : 34, xScale.bandwidth()));
  const setBarH = Math.max(4, Math.min(isCompact ? 10 : 18, ySetScale.bandwidth()));
  const dotR = Math.max(2.6, Math.min(isCompact ? 3.5 : 5.8, Math.min(xScale.bandwidth(), ySetScale.bandwidth()) * 0.36));
  const fontSize = isCompact ? 8 : Math.max(9, theme.fontSizeAxisTick - 0.5);

  // Subtle horizontal grid + Y ticks for top-right intersection bar chart
  const yTicks = buildNumericTicks(yBarScale, topH, 0);
  for (const t of yTicks) {
    panelGroup.appendChild(
      elSvg("line", {
        class: "ggbi-grid-major",
        x1: matrixX,
        y1: t.pos,
        x2: matrixX + matrixW,
        y2: t.pos,
        stroke: theme.gridMajor,
        "stroke-width": Math.max(0.5, theme.gridMajorWidth)
      })
    );
    panelGroup.appendChild(
      elSvg(
        "text",
        {
          class: "ggbi-tick-label",
          x: matrixX - 5,
          y: t.pos + fontSize * 0.34,
          fill: theme.textSecondary,
          "font-family": theme.fontFamily,
          "font-size": fontSize,
          "text-anchor": "end"
        },
        t.label
      )
    );
  }
  panelGroup.appendChild(
    elSvg("line", {
      class: "ggbi-axis-line",
      x1: matrixX,
      y1: panelRect.y + topPad + topH,
      x2: matrixX + matrixW,
      y2: panelRect.y + topPad + topH,
      stroke: strokeMain,
      "stroke-width": 1
    })
  );

  // Region title for intersection size
  if (!isCompact) {
    panelGroup.appendChild(
      elSvg(
        "text",
        {
          class: "ggbi-axis-title",
          x: matrixX - 28,
          y: panelRect.y + topPad + topH * 0.5,
          fill: strokeMain,
          "font-family": theme.fontFamily,
          "font-size": fontSize + 1,
          "font-weight": "600",
          "text-anchor": "middle",
          transform: `rotate(-90 ${(matrixX - 28).toFixed(1)} ${(panelRect.y + topPad + topH * 0.5).toFixed(1)})`
        },
        "Intersection Size"
      )
    );
  }

  let markCount = 0;

  // Alternating horizontal bands across dot matrix
  result.sets.forEach((s, rowIdx) => {
    const cy = ySetScale.center(String(s.index));
    const bandTop = ySetScale.scale(String(s.index));
    if (rowIdx % 2 === 1) {
      panelGroup.appendChild(
        elSvg("rect", {
          class: "ggbi-upset-row-band",
          x: matrixX,
          y: bandTop,
          width: matrixW,
          height: ySetScale.bandwidth(),
          fill: isHc ? (highContrast?.background ?? "#000000") : theme.gridMinor,
          opacity: isHc ? 1 : 0.45
        })
      );
    }

    // Bottom-left: horizontal set-size bar (grows right-to-left toward labels)
    const sw = Math.max(1, setBarXScale.scale(s.size));
    const setBarRight = panelRect.x + leftCountReserve + setBarMaxW;
    const setBar = elSvg("rect", {
      class: "ggbi-upset-setbar",
      "data-set": s.name,
      x: safeNum(setBarRight - sw),
      y: safeNum(cy - setBarH * 0.5),
      width: safeNum(sw),
      height: safeNum(setBarH),
      fill: setBarColor,
      stroke: isHc ? strokeMain : "none",
      "stroke-width": isHc ? 0.8 : 0
    });
    panelGroup.appendChild(setBar);
    markCount++;

    // Set size numeric label beside bar
    if (!isCompact || setBarMaxW >= 30) {
      panelGroup.appendChild(
        elSvg(
          "text",
          {
            class: "ggbi-upset-set-count",
            x: safeNum(Math.max(panelRect.x + 2, setBarRight - sw - 3)),
            y: safeNum(cy + fontSize * 0.34),
            fill: strokeMain,
            "font-family": theme.fontFamily,
            "font-size": fontSize - 0.5,
            "text-anchor": "end"
          },
          formatNum(s.size, 0)
        )
      );
    }

    // Right-aligned set name label
    const maxChars = Math.max(5, Math.floor(labelReserve / (fontSize * 0.58)));
    panelGroup.appendChild(
      elSvg(
        "text",
        {
          class: "ggbi-upset-set-label",
          x: safeNum(panelRect.x + leftW - 2),
          y: safeNum(cy + fontSize * 0.34),
          fill: strokeMain,
          "font-family": theme.fontFamily,
          "font-size": fontSize,
          "font-weight": "600",
          "text-anchor": "end"
        },
        truncateLabel(s.name, maxChars)
      )
    );
  });

  if (!isCompact) {
    panelGroup.appendChild(
      elSvg(
        "text",
        {
          class: "ggbi-axis-title",
          x: panelRect.x + leftCountReserve + setBarMaxW * 0.5,
          y: matrixY + matrixH + 12,
          fill: strokeMain,
          "font-family": theme.fontFamily,
          "font-size": fontSize,
          "font-weight": "600",
          "text-anchor": "middle"
        },
        "Set Size"
      )
    );
  }

  // Intersection columns: top-right bar + bottom-right dot matrix & connector spine
  const barBaseY = panelRect.y + topPad + topH;
  const triggerSelectMany = (selectionIds: TSelectionId[], multi: boolean): void => {
    if (callbacks.onSelectMany) {
      callbacks.onSelectMany(selectionIds, multi);
    } else if (selectionIds.length > 0) {
      callbacks.onSelect(selectionIds[0], multi);
    }
  };

  const hasSelection = Boolean(callbacks.hasActiveSelection?.());

  result.intersections.forEach((inter, colIdx) => {
    const cx = xScale.center(String(colIdx));
    const yTop = yBarScale.scale(inter.size);
    const h = Math.max(1.5, barBaseY - yTop);
    const pct = result.totalSubjects > 0 ? (inter.size / result.totalSubjects) * 100 : 0;
    const comboLabel = inter.setNames.join(" ∩ ");
    const isBarSelected =
      hasSelection &&
      inter.selectionIds.some((id) => Boolean(callbacks.isSelected?.(id)));

    const tooltip = {
      items: [
        { displayName: "Intersection", value: comboLabel },
        { displayName: "Count", value: formatNum(inter.size, 0) },
        { displayName: "% of Total", value: `${formatNum(pct, 1)}%` },
        { displayName: "Degree", value: String(inter.degree) }
      ],
      selectionId: inter.selectionIds[0]
    };

    // Vertical intersection cardinality bar
    const bar = elSvg("rect", {
      class: "ggbi-upset-bar ggbi-mark",
      "data-intersection-key": inter.key,
      "data-size": String(inter.size),
      "data-selected": isBarSelected ? "true" : "false",
      tabindex: "0",
      role: "graphics-symbol",
      "aria-label": `${comboLabel}: ${formatNum(inter.size, 0)} (${formatNum(pct, 1)}%)`,
      x: safeNum(cx - barW * 0.5),
      y: safeNum(yTop),
      width: safeNum(barW),
      height: safeNum(h),
      fill: barColor,
      opacity: hasSelection ? (isBarSelected ? 1 : 0.3) : 0.92,
      stroke: isHc || isBarSelected ? strokeMain : "none",
      "stroke-width": isHc || isBarSelected ? 1.5 : 0
    });
    bar.style.cursor = "pointer";

    bar.addEventListener("click", (evt: Event) => {
      evt.stopPropagation();
      const me = evt as MouseEvent;
      const multi = Boolean(me.ctrlKey || me.metaKey || me.shiftKey);
      triggerSelectMany(inter.selectionIds, multi);
    });
    bar.addEventListener("keydown", (evt: Event) => {
      const ke = evt as KeyboardEvent;
      if (ke.key === "Enter" || ke.key === " ") {
        ke.preventDefault();
        ke.stopPropagation();
        const multi = Boolean(ke.ctrlKey || ke.metaKey || ke.shiftKey);
        triggerSelectMany(inter.selectionIds, multi);
      }
    });
    bar.addEventListener("contextmenu", (evt: Event) => {
      evt.preventDefault();
      evt.stopPropagation();
      callbacks.onContextMenu(inter.selectionIds[0] ?? null, getEventPoint(evt));
    });
    bar.addEventListener("pointerenter", (evt: Event) => {
      callbacks.onTooltipShow(tooltip, getEventPoint(evt));
    });
    bar.addEventListener("pointermove", (evt: Event) => {
      callbacks.onTooltipMove(tooltip, getEventPoint(evt));
    });
    bar.addEventListener("pointerleave", () => {
      callbacks.onTooltipHide();
    });

    panelGroup.appendChild(bar);
    markCount++;

    // Numeric count label on top of bar
    panelGroup.appendChild(
      elSvg(
        "text",
        {
          class: "ggbi-upset-bar-label",
          x: safeNum(cx),
          y: safeNum(yTop - 3),
          fill: strokeMain,
          "font-family": theme.fontFamily,
          "font-size": fontSize,
          "font-weight": "600",
          "text-anchor": "middle"
        },
        formatNum(inter.size, 0)
      )
    );

    // Connector spine between min and max active set indices
    const activeSet = new Set<number>(inter.setIndices);
    const activeYs: number[] = [];
    for (const s of result.sets) {
      if (activeSet.has(s.index)) {
        activeYs.push(ySetScale.center(String(s.index)));
      }
    }
    if (activeYs.length >= 2) {
      const minY = Math.min(...activeYs);
      const maxY = Math.max(...activeYs);
      panelGroup.appendChild(
        elSvg("line", {
          class: "ggbi-upset-spine",
          x1: safeNum(cx),
          y1: safeNum(minY),
          x2: safeNum(cx),
          y2: safeNum(maxY),
          stroke: strokeMain,
          "stroke-width": isCompact ? 1.5 : 2.2
        })
      );
      markCount++;
    }

    // Matrix dots
    for (const s of result.sets) {
      const cy = ySetScale.center(String(s.index));
      const isMember = activeSet.has(s.index);
      panelGroup.appendChild(
        elSvg("circle", {
          class: isMember ? "ggbi-upset-dot ggbi-upset-dot-active" : "ggbi-upset-dot ggbi-upset-dot-inactive",
          cx: safeNum(cx),
          cy: safeNum(cy),
          r: safeNum(isMember ? dotR : dotR * 0.78),
          fill: isMember ? strokeMain : mutedCol,
          opacity: isMember ? 1 : 0.45
        })
      );
    }
  });

  return { renderMode: "svg", markCount, visibleLabelCount: 0 };
}
