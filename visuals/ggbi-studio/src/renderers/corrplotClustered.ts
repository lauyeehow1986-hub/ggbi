import { computeCorrelationMatrix } from "@ggbi/analytics";
import { getContinuousColor } from "@ggbi/core";
import {
  elSvg,
  formatNum,
  formatPValue,
  getEventPoint,
  safeNum,
  truncateLabel
} from "./svgHelpers";
import type { PanelRenderContext, PanelRenderResult } from "./types";

function bindGroupInteractivity<TSelectionId>(
  el: SVGElement,
  ariaLabel: string,
  selectionIds: TSelectionId[],
  tooltipItems: Array<{ displayName: string; value: string }>,
  ctx: PanelRenderContext<TSelectionId>
): void {
  const { callbacks } = ctx;
  const primaryId = selectionIds[0];
  const payload = { items: tooltipItems, selectionId: primaryId };

  el.setAttribute("tabindex", "0");
  el.setAttribute("role", "graphics-symbol");
  el.setAttribute("aria-label", ariaLabel);
  el.style.cursor = selectionIds.length > 0 ? "pointer" : "default";

  const triggerSelect = (multi: boolean): void => {
    if (selectionIds.length === 0) return;
    if (callbacks.onSelectMany) {
      callbacks.onSelectMany(selectionIds, multi);
    } else {
      callbacks.onSelect(selectionIds[0], multi);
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
    callbacks.onContextMenu(primaryId ?? null, getEventPoint(evt));
  });

  el.addEventListener("pointerenter", (evt: Event) => {
    callbacks.onTooltipShow(payload, getEventPoint(evt));
  });

  el.addEventListener("pointermove", (evt: Event) => {
    callbacks.onTooltipMove(payload, getEventPoint(evt));
  });

  el.addEventListener("pointerleave", () => {
    callbacks.onTooltipHide();
  });
}

export function renderCorrplotClustered<TSelectionId>(
  ctx: PanelRenderContext<TSelectionId>
): PanelRenderResult {
  const { panelGroup, panelRect, rows, spec, theme, highContrast, defs, panelId } = ctx;
  const method = spec.analytics?.correlationMethod ?? "pearson";
  const layout = spec.analytics?.correlationLayout ?? "full";
  const isHC = Boolean(highContrast?.isHighContrast);

  panelGroup.appendChild(
    elSvg("rect", {
      class: "ggbi-panel-bg",
      x: safeNum(panelRect.x),
      y: safeNum(panelRect.y),
      width: Math.max(0, safeNum(panelRect.width)),
      height: Math.max(0, safeNum(panelRect.height)),
      fill: theme.panelBackground,
      stroke: theme.panelBorderWidth > 0 ? theme.panelBorder : "none",
      "stroke-width": theme.panelBorderWidth
    })
  );

  const corr = computeCorrelationMatrix(rows, { method });
  const m = corr.variables.length;
  if (m === 0) {
    return { renderMode: "svg", markCount: 0, visibleLabelCount: 0 };
  }

  const isCompact = panelRect.width < 260 || panelRect.height < 180;
  const showLegend = !isCompact && panelRect.width >= 300;
  const legendW = showLegend ? 12 : 0;
  const legendGap = showLegend ? 28 : 0;
  const labelLeftPad = isCompact ? 34 : Math.min(82, Math.max(46, panelRect.width * 0.16));
  const labelBottomPad = isCompact ? 22 : Math.min(64, Math.max(34, panelRect.height * 0.16));

  const availW = Math.max(20, panelRect.width - labelLeftPad - legendW - legendGap);
  const availH = Math.max(20, panelRect.height - labelBottomPad - 8);
  const gridSize = Math.min(availW, availH);
  const cellSize = gridSize / m;
  const originX = panelRect.x + labelLeftPad + (availW - gridSize) * 0.5;
  const originY = panelRect.y + (availH - gridSize) * 0.5;

  const mapCorrColor = (r: number): string => {
    if (isHC && highContrast) {
      return Math.abs(r) >= 0.5 ? highContrast.foreground : highContrast.background;
    }
    // RdBu stops: 0 = deep red (-1), 0.5 = neutral (0), 1 = deep blue (+1)
    return getContinuousColor("rdbu", (Math.max(-1, Math.min(1, r)) + 1) * 0.5);
  };

  const tilesGroup = elSvg("g", { class: "ggbi-corr-tiles" });
  let markCount = 0;
  let visibleLabelCount = 0;
  const showCellText = cellSize >= (isCompact ? 22 : 24);
  const cellFontSize = Math.max(7.5, Math.min(11, cellSize * 0.28));

  for (const cell of corr.cells) {
    if (layout === "upper" && cell.col < cell.row) continue;
    if (layout === "lower" && cell.col > cell.row) continue;

    const tx = originX + cell.col * cellSize;
    const ty = originY + cell.row * cellSize;
    const fill = mapCorrColor(cell.r);
    const stroke = isHC
      ? (highContrast?.foreground ?? theme.textPrimary)
      : theme.panelBackground;

    const tile = elSvg("rect", {
      class: "ggbi-corr-tile ggbi-mark",
      x: safeNum(tx),
      y: safeNum(ty),
      width: Math.max(1, safeNum(cellSize)),
      height: Math.max(1, safeNum(cellSize)),
      fill,
      stroke,
      "stroke-width": isHC ? 1 : 0.8,
      "data-row": cell.row,
      "data-col": cell.col,
      "data-r": cell.r.toFixed(4)
    });

    const sigText = cell.stars ? `${cell.stars}` : "ns";
    const aria = `${cell.rowVar} vs ${cell.colVar}: r = ${cell.r.toFixed(2)}${cell.stars ? ` (${cell.stars})` : ""}`;
    bindGroupInteractivity(
      tile,
      aria,
      cell.selectionIds,
      [
        { displayName: "Variables", value: `${cell.rowVar} × ${cell.colVar}` },
        { displayName: method === "spearman" ? "Spearman ρ" : "Pearson r", value: formatNum(cell.r, 3) },
        { displayName: "p-value", value: cell.row === cell.col ? "—" : formatPValue(cell.pValue) },
        { displayName: "Significance", value: cell.row === cell.col ? "diag" : sigText },
        { displayName: "n", value: cell.n > 0 ? String(cell.n) : "precomputed" }
      ],
      ctx
    );
    tilesGroup.appendChild(tile);
    markCount++;

    if (showCellText) {
      const textFill = isHC
        ? Math.abs(cell.r) >= 0.5
          ? (highContrast?.background ?? "#000000")
          : (highContrast?.foreground ?? "#ffffff")
        : Math.abs(cell.r) > 0.55
          ? "#ffffff"
          : "#1f2937";
      const valText = cell.r.toFixed(2);
      const txt = elSvg(
        "text",
        {
          class: "ggbi-corr-value",
          x: safeNum(tx + cellSize * 0.5),
          y: safeNum(ty + cellSize * 0.5 + (cell.stars ? -cellFontSize * 0.1 : cellFontSize * 0.34)),
          fill: textFill,
          "font-family": theme.fontFamily,
          "font-size": cellFontSize,
          "font-weight": "600",
          "text-anchor": "middle",
          "pointer-events": "none"
        },
        valText
      );
      tilesGroup.appendChild(txt);
      visibleLabelCount++;

      if (cell.stars && cellSize >= 28) {
        tilesGroup.appendChild(
          elSvg(
            "text",
            {
              class: "ggbi-corr-stars",
              x: safeNum(tx + cellSize * 0.5),
              y: safeNum(ty + cellSize * 0.5 + cellFontSize * 0.92),
              fill: textFill,
              "font-family": theme.fontFamily,
              "font-size": Math.max(7, cellFontSize * 0.9),
              "font-weight": "700",
              "text-anchor": "middle",
              "pointer-events": "none"
            },
            cell.stars
          )
        );
      }
    }
  }
  panelGroup.appendChild(tilesGroup);

  // Hierarchical cluster bounding rectangles
  if (corr.hcRects.length > 0 && m >= 2) {
    const hcGroup = elSvg("g", { class: "ggbi-corr-hc-rects" });
    const hcStroke = isHC ? (highContrast?.foreground ?? theme.textPrimary) : theme.textPrimary;
    for (const rc of corr.hcRects) {
      const span = rc.end - rc.start + 1;
      if (span <= 0) continue;
      hcGroup.appendChild(
        elSvg("rect", {
          class: "ggbi-corr-hc-rect",
          x: safeNum(originX + rc.start * cellSize),
          y: safeNum(originY + rc.start * cellSize),
          width: Math.max(1, safeNum(span * cellSize)),
          height: Math.max(1, safeNum(span * cellSize)),
          fill: "none",
          stroke: hcStroke,
          "stroke-width": isHC ? 2.2 : 1.8,
          "pointer-events": "none",
          "data-cluster-id": rc.clusterId
        })
      );
    }
    panelGroup.appendChild(hcGroup);
  }

  // Row and column variable labels
  const labelFont = Math.max(7.5, Math.min(theme.fontSizeAxisTick, cellSize * 0.52, 11));
  if (cellSize >= 12) {
    const maxChars = Math.max(4, Math.floor(labelLeftPad / (labelFont * 0.58)));
    for (let i = 0; i < m; i++) {
      const name = truncateLabel(corr.variables[i], maxChars);
      panelGroup.appendChild(
        elSvg(
          "text",
          {
            class: "ggbi-corr-row-label",
            x: safeNum(originX - 6),
            y: safeNum(originY + (i + 0.5) * cellSize + labelFont * 0.34),
            fill: theme.textSecondary,
            "font-family": theme.fontFamily,
            "font-size": labelFont,
            "text-anchor": "end"
          },
          name
        )
      );
      const cx = originX + (i + 0.5) * cellSize;
      const cy = originY + gridSize + labelFont + 4;
      const rotate = cellSize < 44;
      panelGroup.appendChild(
        elSvg(
          "text",
          {
            class: "ggbi-corr-col-label",
            x: safeNum(cx),
            y: safeNum(cy),
            fill: theme.textSecondary,
            "font-family": theme.fontFamily,
            "font-size": labelFont,
            "text-anchor": rotate ? "end" : "middle",
            transform: rotate ? `rotate(-30 ${cx.toFixed(1)} ${cy.toFixed(1)})` : undefined
          },
          name
        )
      );
      visibleLabelCount += 2;
    }
  }

  // Diverging color legend (-1 .. 0 .. +1)
  if (showLegend && !isHC) {
    const gradId = `ggbi-corr-grad-${panelId.replace(/[^a-zA-Z0-9_-]/g, "_")}`;
    const grad = elSvg("linearGradient", {
      id: gradId,
      x1: "0%",
      y1: "100%",
      x2: "0%",
      y2: "0%"
    });
    for (let s = 0; s <= 10; s++) {
      const t = s / 10;
      grad.appendChild(
        elSvg("stop", {
          offset: `${Math.round(t * 100)}%`,
          "stop-color": getContinuousColor("rdbu", t)
        })
      );
    }
    defs.appendChild(grad);

    const lx = originX + gridSize + 12;
    const lh = Math.max(40, Math.min(gridSize, 160));
    const ly = originY + (gridSize - lh) * 0.5;
    panelGroup.appendChild(
      elSvg("rect", {
        class: "ggbi-corr-legend-bar",
        x: safeNum(lx),
        y: safeNum(ly),
        width: legendW,
        height: safeNum(lh),
        fill: `url(#${gradId})`,
        stroke: theme.axisLine,
        "stroke-width": 0.6
      })
    );
    const ticks: Array<{ label: string; y: number }> = [
      { label: "+1", y: ly + 4 },
      { label: "0", y: ly + lh * 0.5 + 3 },
      { label: "-1", y: ly + lh }
    ];
    for (const tk of ticks) {
      panelGroup.appendChild(
        elSvg(
          "text",
          {
            class: "ggbi-corr-legend-label",
            x: safeNum(lx + legendW + 4),
            y: safeNum(tk.y),
            fill: theme.textSecondary,
            "font-family": theme.fontFamily,
            "font-size": 8.5,
            "text-anchor": "start"
          },
          tk.label
        )
      );
    }
  }

  return { renderMode: "svg", markCount, visibleLabelCount };
}
