import { computeAlluvialFlow, computeMosaicResiduals } from "@ggbi/analytics";
import { getContinuousColor } from "@ggbi/core";
import {
  buildColorScaleFn,
  elSvg,
  formatNum,
  formatPEquation,
  getEventPoint,
  safeNum,
  truncateLabel
} from "./svgHelpers";
import type { PanelRenderContext, PanelRenderResult } from "./types";

function bindMultiSelect<TSelectionId>(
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

export function renderAlluvialMosaic<TSelectionId>(
  ctx: PanelRenderContext<TSelectionId>
): PanelRenderResult {
  const { panelGroup, panelRect, rows, spec, theme, highContrast } = ctx;
  const mode = spec.analytics?.categoricalMode ?? "alluvial";
  const isHC = Boolean(highContrast?.isHighContrast);
  const isCompact = panelRect.width < 280 || panelRect.height < 180;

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

  if (mode === "mosaic") {
    const mosaic = computeMosaicResiduals(rows);
    if (mosaic.tiles.length === 0 || mosaic.total <= 0) {
      return { renderMode: "svg", markCount: 0, visibleLabelCount: 0 };
    }

    const leftPad = isCompact ? 16 : 36;
    const rightPad = 8;
    const topPad = isCompact ? 14 : 20;
    const bottomPad = isCompact ? 18 : 26;
    const mx = panelRect.x + leftPad;
    const my = panelRect.y + topPad;
    const mw = Math.max(20, panelRect.width - leftPad - rightPad);
    const mh = Math.max(20, panelRect.height - topPad - bottomPad);

    const tileG = elSvg("g", { class: "ggbi-mosaic-tiles" });
    let visibleLabelCount = 0;

    for (const tile of mosaic.tiles) {
      const x = mx + tile.x0 * mw;
      const w = Math.max(0, (tile.x1 - tile.x0) * mw);
      const y = my + tile.y0 * mh;
      const h = Math.max(0, (tile.y1 - tile.y0) * mh);
      if (w < 0.5 || h < 0.5) continue;

      const t = Math.max(0, Math.min(1, (tile.residual + 4) / 8));
      const fill = isHC
        ? Math.abs(tile.residual) >= 2
          ? (highContrast?.foreground ?? "#ffffff")
          : (highContrast?.background ?? "#000000")
        : getContinuousColor("rdbu", t);

      const rect = elSvg("rect", {
        class: "ggbi-mosaic-tile ggbi-mark",
        x: safeNum(x),
        y: safeNum(y),
        width: safeNum(w),
        height: safeNum(h),
        fill,
        stroke: isHC ? (highContrast?.foreground ?? theme.textPrimary) : theme.panelBackground,
        "stroke-width": isHC ? 1.2 : 1.5,
        "data-residual": tile.residual.toFixed(3)
      });

      const aria = `${tile.rowCat} × ${tile.colCat}: obs ${formatNum(tile.observed, 1)}, residual ${formatNum(tile.residual, 2)}`;
      bindMultiSelect(
        rect,
        aria,
        tile.selectionIds,
        [
          { displayName: "Cell", value: `${tile.rowCat} × ${tile.colCat}` },
          { displayName: "Observed", value: formatNum(tile.observed, 2) },
          { displayName: "Expected", value: formatNum(tile.expected, 2) },
          { displayName: "Pearson Resid.", value: formatNum(tile.residual, 2) }
        ],
        ctx
      );
      tileG.appendChild(rect);

      if (w >= 32 && h >= 20) {
        const textFill = isHC
          ? Math.abs(tile.residual) >= 2
            ? (highContrast?.background ?? "#000000")
            : (highContrast?.foreground ?? "#ffffff")
          : Math.abs(tile.residual) > 2.2
            ? "#ffffff"
            : "#1f2937";
        tileG.appendChild(
          elSvg(
            "text",
            {
              class: "ggbi-mosaic-residual",
              x: safeNum(x + w * 0.5),
              y: safeNum(y + h * 0.5 + 3.5),
              fill: textFill,
              "font-family": theme.fontFamily,
              "font-size": 9.5,
              "font-weight": "600",
              "text-anchor": "middle",
              "pointer-events": "none"
            },
            `r=${tile.residual.toFixed(1)}`
          )
        );
        visibleLabelCount++;
      }
    }
    panelGroup.appendChild(tileG);

    // Column labels along bottom
    for (const colCat of mosaic.colCats) {
      const colTiles = mosaic.tiles.filter((t) => t.colCat === colCat);
      if (colTiles.length === 0) continue;
      const cx = mx + ((colTiles[0].x0 + colTiles[0].x1) * 0.5) * mw;
      const cw = (colTiles[0].x1 - colTiles[0].x0) * mw;
      if (cw >= 24) {
        panelGroup.appendChild(
          elSvg(
            "text",
            {
              class: "ggbi-mosaic-col-label",
              x: safeNum(cx),
              y: safeNum(my + mh + 13),
              fill: theme.textSecondary,
              "font-family": theme.fontFamily,
              "font-size": 9.5,
              "text-anchor": "middle"
            },
            truncateLabel(colCat, Math.max(4, Math.floor(cw / 6)))
          )
        );
        visibleLabelCount++;
      }
    }

    // Row labels from first column
    const firstCol = mosaic.colCats[0];
    if (firstCol && !isCompact) {
      for (const tile of mosaic.tiles) {
        if (tile.colCat !== firstCol) continue;
        const rh = (tile.y1 - tile.y0) * mh;
        if (rh >= 14) {
          panelGroup.appendChild(
            elSvg(
              "text",
              {
                class: "ggbi-mosaic-row-label",
                x: safeNum(mx - 5),
                y: safeNum(my + ((tile.y0 + tile.y1) * 0.5) * mh + 3),
                fill: theme.textSecondary,
                "font-family": theme.fontFamily,
                "font-size": 9,
                "text-anchor": "end"
              },
              truncateLabel(tile.rowCat, 8)
            )
          );
          visibleLabelCount++;
        }
      }
    }

    // Chi-square caption
    panelGroup.appendChild(
      elSvg(
        "text",
        {
          class: "ggbi-mosaic-stats",
          x: safeNum(mx + mw),
          y: safeNum(my - 5),
          fill: theme.textSecondary,
          "font-family": theme.fontFamily,
          "font-size": 9.5,
          "font-weight": "600",
          "text-anchor": "end"
        },
        `χ² = ${formatNum(mosaic.chiSquare, 2)}, df = ${mosaic.df}, ${formatPEquation(mosaic.pValue)}`
      )
    );

    return { renderMode: "svg", markCount: mosaic.tiles.length, visibleLabelCount };
  }

  // Alluvial mode
  const alluvial = computeAlluvialFlow(rows);
  if (alluvial.stages.length < 2 || alluvial.totalFlow <= 0) {
    return { renderMode: "svg", markCount: 0, visibleLabelCount: 0 };
  }

  const nStages = alluvial.stages.length;
  const nodeW = isCompact ? 10 : 16;
  const padX = isCompact ? 12 : 28;
  const padY = isCompact ? 10 : 16;
  const innerW = Math.max(40, panelRect.width - padX * 2 - nodeW);
  const innerH = Math.max(30, panelRect.height - padY * 2);
  const stageX = Array.from({ length: nStages }, (_, s) =>
    panelRect.x + padX + (nStages === 1 ? 0 : (s / (nStages - 1)) * innerW)
  );

  const allNodeNames = Array.from(new Set(alluvial.nodes.map((n) => n.name)));
  const colorScale = buildColorScaleFn(spec.palette, allNodeNames, theme, highContrast);

  // Ribbons
  const ribbonG = elSvg("g", { class: "ggbi-alluvial-ribbons" });
  for (const link of alluvial.links) {
    const x0 = stageX[link.stageFrom] + nodeW;
    const x1 = stageX[link.stageFrom + 1];
    const mx = (x0 + x1) * 0.5;
    const sy0 = panelRect.y + padY + link.sY0 * innerH;
    const sy1 = panelRect.y + padY + link.sY1 * innerH;
    const ty0 = panelRect.y + padY + link.tY0 * innerH;
    const ty1 = panelRect.y + padY + link.tY1 * innerH;

    const d = [
      `M ${safeNum(x0).toFixed(2)},${safeNum(sy0).toFixed(2)}`,
      `C ${safeNum(mx).toFixed(2)},${safeNum(sy0).toFixed(2)} ${safeNum(mx).toFixed(2)},${safeNum(ty0).toFixed(2)} ${safeNum(x1).toFixed(2)},${safeNum(ty0).toFixed(2)}`,
      `L ${safeNum(x1).toFixed(2)},${safeNum(ty1).toFixed(2)}`,
      `C ${safeNum(mx).toFixed(2)},${safeNum(ty1).toFixed(2)} ${safeNum(mx).toFixed(2)},${safeNum(sy1).toFixed(2)} ${safeNum(x0).toFixed(2)},${safeNum(sy1).toFixed(2)}`,
      "Z"
    ].join(" ");

    const fill = isHC ? (highContrast?.foreground ?? "#ffffff") : colorScale.getColor(link.source);
    const path = elSvg("path", {
      class: "ggbi-alluvial-ribbon ggbi-mark",
      d,
      fill,
      "fill-opacity": isHC ? 0.25 : 0.45,
      stroke: isHC ? (highContrast?.foreground ?? "#ffffff") : fill,
      "stroke-width": isHC ? 0.8 : 0.4
    });

    bindMultiSelect(
      path,
      `${link.source} → ${link.target}: ${formatNum(link.value, 1)}`,
      link.selectionIds,
      [
        { displayName: "Flow", value: `${link.source} → ${link.target}` },
        { displayName: "Value", value: formatNum(link.value, 2) },
        { displayName: "Share", value: `${((link.value / alluvial.totalFlow) * 100).toFixed(1)}%` }
      ],
      ctx
    );
    ribbonG.appendChild(path);
  }
  panelGroup.appendChild(ribbonG);

  // Stage node bars & labels
  const nodesG = elSvg("g", { class: "ggbi-alluvial-nodes" });
  let visibleLabelCount = 0;

  for (const node of alluvial.nodes) {
    const nx = stageX[node.stage];
    const ny = panelRect.y + padY + node.y0 * innerH;
    const nh = Math.max(1, (node.y1 - node.y0) * innerH);
    const fill = isHC ? (highContrast?.foreground ?? "#ffffff") : colorScale.getColor(node.name);

    nodesG.appendChild(
      elSvg("rect", {
        class: "ggbi-alluvial-node",
        x: safeNum(nx),
        y: safeNum(ny),
        width: safeNum(nodeW),
        height: safeNum(nh),
        fill,
        stroke: isHC ? (highContrast?.background ?? "#000000") : theme.panelBackground,
        "stroke-width": 1
      })
    );

    if (nh >= 13) {
      const isLast = node.stage === nStages - 1;
      const lx = isLast ? nx - 5 : nx + nodeW + 5;
      const anchor = isLast ? "end" : "start";
      const lbl = isCompact
        ? truncateLabel(node.name, 8)
        : `${truncateLabel(node.name, 14)} (${formatNum(node.value, 0)})`;
      nodesG.appendChild(
        elSvg(
          "text",
          {
            class: "ggbi-alluvial-label",
            x: safeNum(lx),
            y: safeNum(ny + nh * 0.5 + 3.5),
            fill: theme.textPrimary,
            "font-family": theme.fontFamily,
            "font-size": isCompact ? 8.5 : 9.5,
            "font-weight": "600",
            "text-anchor": anchor,
            "pointer-events": "none"
          },
          lbl
        )
      );
      visibleLabelCount++;
    }
  }
  panelGroup.appendChild(nodesG);

  return {
    renderMode: "svg",
    markCount: alluvial.links.length,
    visibleLabelCount
  };
}
