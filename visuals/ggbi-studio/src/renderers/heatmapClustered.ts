import { getContinuousColor, type GGDataRow } from "@ggbi/core";
import { computeClusteredHeatmap, type LinkageMethod } from "@ggbi/stats";
import {
  attachCanvasRectHitOverlay,
  drawCanvasRects,
  type CanvasRectItem
} from "./canvasLayer";
import {
  attachMarkInteractivity,
  buildRowTooltip,
  elSvg,
  formatNum,
  safeNum,
  truncateLabel
} from "./svgHelpers";
import type { PanelRenderContext, PanelRenderResult } from "./types";

export function renderHeatmapClustered<TSelectionId>(
  ctx: PanelRenderContext<TSelectionId>
): PanelRenderResult {
  const { panelGroup, panelRect, rows, spec, theme, columnLabels, highContrast, callbacks } = ctx;

  panelGroup.appendChild(
    elSvg("rect", {
      class: "ggbi-panel-bg",
      x: panelRect.x,
      y: panelRect.y,
      width: Math.max(0, panelRect.width),
      height: Math.max(0, panelRect.height),
      fill: theme.panelBackground,
      stroke: theme.panelBorderWidth > 0 ? theme.panelBorder : "none",
      "stroke-width": theme.panelBorderWidth
    })
  );

  // Build rectangular matrix from (x = col, label/color = row, y = value)
  const rowKeyOrder: string[] = [];
  const colKeyOrder: string[] = [];
  const rowSet = new Set<string>();
  const colSet = new Set<string>();
  const cellLookup = new Map<string, { value: number; row: GGDataRow<TSelectionId> }>();

  for (const r of rows) {
    const val = typeof r.y === "number" && Number.isFinite(r.y) ? r.y : null;
    if (val === null) {
      continue;
    }
    const colKey = r.x !== null && r.x !== undefined ? String(r.x) : `C${r.rowIndex + 1}`;
    const rowKey =
      r.label !== null && r.label !== undefined && String(r.label).trim() !== ""
        ? String(r.label)
        : r.color !== null && r.color !== undefined
          ? String(r.color)
          : `R${r.rowIndex + 1}`;

    if (!rowSet.has(rowKey)) {
      rowSet.add(rowKey);
      rowKeyOrder.push(rowKey);
    }
    if (!colSet.has(colKey)) {
      colSet.add(colKey);
      colKeyOrder.push(colKey);
    }
    cellLookup.set(`${rowKey}\0${colKey}`, { value: val, row: r });
  }

  const nRows = rowKeyOrder.length;
  const nCols = colKeyOrder.length;
  if (nRows === 0 || nCols === 0) {
    return { renderMode: "svg", markCount: 0, visibleLabelCount: 0 };
  }

  const matrix: number[][] = Array.from({ length: nRows }, (_, ri) =>
    Array.from({ length: nCols }, (_, ci) => {
      const hit = cellLookup.get(`${rowKeyOrder[ri]}\0${colKeyOrder[ci]}`);
      return hit ? hit.value : 0;
    })
  );

  const shouldCluster = spec.clusterMethod !== "none";
  const linkage: LinkageMethod =
    spec.clusterMethod === "ward" || spec.clusterMethod === "complete" || spec.clusterMethod === "average"
      ? spec.clusterMethod
      : "ward";

  const clustered = computeClusteredHeatmap(matrix, {
    metric: "euclidean",
    linkage,
    normalization: "none",
    clusterRows: shouldCluster && nRows >= 2,
    clusterCols: shouldCluster && nCols >= 2
  });

  const rowOrder = clustered.rows.leafOrder.length === nRows
    ? clustered.rows.leafOrder
    : Array.from({ length: nRows }, (_, i) => i);
  const colOrder = clustered.cols.leafOrder.length === nCols
    ? clustered.cols.leafOrder
    : Array.from({ length: nCols }, (_, i) => i);

  // Reserve space for dendrograms and labels
  const showDendroTop = shouldCluster && nCols >= 2 && clustered.cols.segments.length > 0 && panelRect.height >= 120;
  const showDendroLeft = shouldCluster && nRows >= 2 && clustered.rows.segments.length > 0 && panelRect.width >= 160;
  const dendroTopH = showDendroTop ? Math.min(34, panelRect.height * 0.16) : 0;
  const dendroLeftW = showDendroLeft ? Math.min(38, panelRect.width * 0.12) : 0;

  const estCellH = (panelRect.height - dendroTopH) / Math.max(1, nRows);
  const showRowLabelsRight = nRows <= 40 && panelRect.width >= 260 && estCellH >= 8;
  let maxRowLen = 0;
  if (showRowLabelsRight) {
    for (const rk of rowKeyOrder) {
      if (rk.length > maxRowLen) {
        maxRowLen = rk.length;
      }
    }
  }
  const rowLabelRightW = showRowLabelsRight
    ? Math.min(115, panelRect.width * 0.22, Math.max(48, Math.ceil(Math.min(18, maxRowLen) * 5.6 + 10)))
    : 0;

  const gridX = panelRect.x + dendroLeftW;
  const gridY = panelRect.y + dendroTopH;
  const gridW = Math.max(12, panelRect.width - dendroLeftW - rowLabelRightW);
  const gridH = Math.max(12, panelRect.height - dendroTopH);
  const cellW = gridW / nCols;
  const cellH = gridH / nRows;

  // Color extent
  let vMin = Infinity;
  let vMax = -Infinity;
  for (let ri = 0; ri < nRows; ri++) {
    for (let ci = 0; ci < nCols; ci++) {
      const v = clustered.normalizedMatrix[ri][ci];
      if (Number.isFinite(v)) {
        if (v < vMin) vMin = v;
        if (v > vMax) vMax = v;
      }
    }
  }
  const vSpan = Number.isFinite(vMin) && Number.isFinite(vMax) && vMax > vMin ? vMax - vMin : 1;
  const mapFill = (val: number): string => {
    const t = Number.isFinite(val) ? Math.max(0, Math.min(1, (val - vMin) / vSpan)) : 0.5;
    if (highContrast?.isHighContrast) {
      return t >= 0.5 ? highContrast.foreground : highContrast.background;
    }
    return getContinuousColor(spec.palette, t);
  };

  // Top dendrogram (columns)
  if (showDendroTop) {
    const maxH = Math.max(1e-9, clustered.cols.maxHeight);
    const dg = elSvg("g", { class: "ggbi-dendrogram ggbi-dendrogram-top" });
    for (const seg of clustered.cols.segments) {
      dg.appendChild(
        elSvg("line", {
          x1: safeNum(gridX + seg.x1 * cellW),
          y1: safeNum(gridY - (seg.y1 / maxH) * (dendroTopH - 4) - 2),
          x2: safeNum(gridX + seg.x2 * cellW),
          y2: safeNum(gridY - (seg.y2 / maxH) * (dendroTopH - 4) - 2),
          stroke: highContrast?.isHighContrast ? highContrast.foreground : theme.textMuted,
          "stroke-width": 1
        })
      );
    }
    panelGroup.appendChild(dg);
  }

  // Left dendrogram (rows)
  if (showDendroLeft) {
    const maxH = Math.max(1e-9, clustered.rows.maxHeight);
    const dg = elSvg("g", { class: "ggbi-dendrogram ggbi-dendrogram-left" });
    for (const seg of clustered.rows.segments) {
      dg.appendChild(
        elSvg("line", {
          x1: safeNum(gridX - (seg.y1 / maxH) * (dendroLeftW - 4) - 2),
          y1: safeNum(gridY + seg.x1 * cellH),
          x2: safeNum(gridX - (seg.y2 / maxH) * (dendroLeftW - 4) - 2),
          y2: safeNum(gridY + seg.x2 * cellH),
          stroke: highContrast?.isHighContrast ? highContrast.foreground : theme.textMuted,
          "stroke-width": 1
        })
      );
    }
    panelGroup.appendChild(dg);
  }

  const totalCells = nRows * nCols;
  const useCanvas = totalCells > ctx.canvasThreshold;
  let renderMode: "svg" | "hybrid_canvas" = "svg";

  if (useCanvas) {
    renderMode = "hybrid_canvas";
    const c2d = ctx.ensureCanvas(totalCells);
    const canvasCells: CanvasRectItem<TSelectionId>[] = [];
    for (let rPos = 0; rPos < nRows; rPos++) {
      const ri = rowOrder[rPos];
      for (let cPos = 0; cPos < nCols; cPos++) {
        const ci = colOrder[cPos];
        const hit = cellLookup.get(`${rowKeyOrder[ri]}\0${colKeyOrder[ci]}`);
        const val = clustered.normalizedMatrix[ri][ci];
        if (!hit) {
          continue;
        }
        canvasCells.push({
          x: gridX + cPos * cellW,
          y: gridY + rPos * cellH,
          width: Math.max(0.5, cellW),
          height: Math.max(0.5, cellH),
          fill: mapFill(val),
          rowIndex: hit.row.rowIndex,
          selectionId: hit.row.selectionId,
          tooltip: buildRowTooltip(hit.row, columnLabels, [
            { displayName: "Row", value: rowKeyOrder[ri] },
            { displayName: "Column", value: colKeyOrder[ci] },
            { displayName: "Value", value: formatNum(val, 3) }
          ])
        });
      }
    }
    drawCanvasRects(c2d, canvasCells);
    attachCanvasRectHitOverlay(panelGroup, { x: gridX, y: gridY, width: gridW, height: gridH }, canvasCells, callbacks);
  } else {
    const cellsG = elSvg("g", { class: "ggbi-heatmap-cells" });
    const stroke = highContrast?.isHighContrast ? highContrast.background : theme.panelBackground;
    for (let rPos = 0; rPos < nRows; rPos++) {
      const ri = rowOrder[rPos];
      for (let cPos = 0; cPos < nCols; cPos++) {
        const ci = colOrder[cPos];
        const val = clustered.normalizedMatrix[ri][ci];
        const hit = cellLookup.get(`${rowKeyOrder[ri]}\0${colKeyOrder[ci]}`);
        const rect = elSvg("rect", {
          class: "ggbi-heatmap-cell",
          x: safeNum(gridX + cPos * cellW),
          y: safeNum(gridY + rPos * cellH),
          width: Math.max(0.5, safeNum(cellW)),
          height: Math.max(0.5, safeNum(cellH)),
          fill: mapFill(val),
          stroke: nRows <= 40 && nCols <= 40 ? stroke : "none",
          "stroke-width": nRows <= 40 && nCols <= 40 ? 0.6 : 0
        });
        if (hit) {
          attachMarkInteractivity(rect, {
            rowIndex: hit.row.rowIndex,
            ariaLabel: `${rowKeyOrder[ri]}, ${colKeyOrder[ci]}: ${formatNum(val, 2)}`,
            selectionId: hit.row.selectionId,
            tooltip: buildRowTooltip(hit.row, columnLabels, [
              { displayName: "Row", value: rowKeyOrder[ri] },
              { displayName: "Column", value: colKeyOrder[ci] },
              { displayName: "Value", value: formatNum(val, 3) }
            ]),
            callbacks,
            theme,
            highContrast,
            baseOpacity: 1
          });
        }
        cellsG.appendChild(rect);
      }
    }
    panelGroup.appendChild(cellsG);
  }

  // Axis labels (columns at bottom, rows at left when space permits)
  let visibleLabelCount = 0;
  const fontSize = Math.max(7.5, Math.min(theme.fontSizeAxisTick, 10));
  if (cellW >= 18 && nCols <= 32) {
    const rotate = cellW < 42;
    for (let cPos = 0; cPos < nCols; cPos++) {
      const ci = colOrder[cPos];
      const cx = gridX + (cPos + 0.5) * cellW;
      const cy = gridY + gridH + fontSize + 4;
      panelGroup.appendChild(
        elSvg(
          "text",
          {
            class: "ggbi-heatmap-col-label",
            x: cx,
            y: cy,
            fill: theme.textSecondary,
            "font-family": theme.fontFamily,
            "font-size": fontSize,
            "text-anchor": rotate ? "end" : "middle",
            transform: rotate ? `rotate(-30 ${cx.toFixed(1)} ${cy.toFixed(1)})` : undefined
          },
          truncateLabel(colKeyOrder[ci], 10)
        )
      );
      visibleLabelCount++;
    }
  }
  if (showRowLabelsRight) {
    const rowFontSize = Math.max(7, Math.min(fontSize, cellH * 0.78));
    for (let rPos = 0; rPos < nRows; rPos++) {
      const ri = rowOrder[rPos];
      panelGroup.appendChild(
        elSvg(
          "text",
          {
            class: "ggbi-heatmap-row-label",
            x: gridX + gridW + 5,
            y: gridY + (rPos + 0.5) * cellH + rowFontSize * 0.34,
            fill: theme.textSecondary,
            "font-family": theme.fontFamily,
            "font-size": rowFontSize,
            "text-anchor": "start"
          },
          truncateLabel(rowKeyOrder[ri], 18)
        )
      );
      visibleLabelCount++;
    }
  } else if (cellH >= 11 && nRows <= 30 && panelRect.x >= 28 && !showDendroLeft) {
    for (let rPos = 0; rPos < nRows; rPos++) {
      const ri = rowOrder[rPos];
      panelGroup.appendChild(
        elSvg(
          "text",
          {
            class: "ggbi-heatmap-row-label",
            x: gridX - 5,
            y: gridY + (rPos + 0.5) * cellH + fontSize * 0.34,
            fill: theme.textSecondary,
            "font-family": theme.fontFamily,
            "font-size": fontSize,
            "text-anchor": "end"
          },
          truncateLabel(rowKeyOrder[ri], 10)
        )
      );
      visibleLabelCount++;
    }
  }

  return { renderMode, markCount: totalCells, visibleLabelCount };
}
