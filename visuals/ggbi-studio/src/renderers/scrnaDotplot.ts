import { getContinuousColor, type GGDataRow } from "@ggbi/core";
import { computeScrnaDotplot, type ScrnaDotplotRowInput } from "@ggbi/omics";
import {
  attachMarkInteractivity,
  drawCustomReferenceLines,
  elSvg,
  formatNum,
  safeNum,
  truncateLabel
} from "./svgHelpers";
import type { PanelRenderContext, PanelRenderResult } from "./types";

function toTrimmed(value: GGDataRow["x"] | GGDataRow["label"] | GGDataRow["color"]): string {
  if (value === null || value === undefined) return "";
  if (value instanceof Date) return value.toISOString().slice(0, 10);
  return String(value).trim();
}

function sanitizeId(raw: string): string {
  return raw.replace(/[^a-zA-Z0-9_-]/g, "_");
}

function getHcShade(t: number, isLightBg: boolean): string {
  const clamped = Math.max(0, Math.min(1, t));
  const v = isLightBg
    ? Math.round(230 - clamped * 205)
    : Math.round(40 + clamped * 210);
  const hex = v.toString(16).padStart(2, "0");
  return `#${hex}${hex}${hex}`;
}

function drawPanelBg<TSelectionId>(ctx: PanelRenderContext<TSelectionId>): void {
  const { panelGroup, panelRect, theme } = ctx;
  panelGroup.appendChild(
    elSvg("rect", {
      class: "ggbi-panel-bg",
      x: safeNum(panelRect.x),
      y: safeNum(panelRect.y),
      width: Math.max(0, safeNum(panelRect.width)),
      height: Math.max(0, safeNum(panelRect.height)),
      fill: theme.panelBackground,
      stroke: theme.panelBorderWidth > 0 ? theme.panelBorder : "none",
      "stroke-width": theme.panelBorderWidth > 0 ? theme.panelBorderWidth : 0
    })
  );
}

function drawEmptyState<TSelectionId>(
  ctx: PanelRenderContext<TSelectionId>,
  message: string
): PanelRenderResult {
  drawPanelBg(ctx);
  const { panelGroup, panelRect, theme } = ctx;
  panelGroup.appendChild(
    elSvg(
      "text",
      {
        class: "ggbi-empty-state",
        x: safeNum(panelRect.x + panelRect.width * 0.5),
        y: safeNum(panelRect.y + panelRect.height * 0.5),
        fill: theme.textMuted,
        "font-family": theme.fontFamily,
        "font-size": panelRect.width < 320 ? 10 : Math.max(10, Math.min(12, theme.fontSizeLabel + 1)),
        "text-anchor": "middle",
        "dominant-baseline": "middle"
      },
      message
    )
  );
  return { renderMode: "svg", markCount: 0, visibleLabelCount: 0 };
}

export function renderScrnaDotplot<TSelectionId>(
  ctx: PanelRenderContext<TSelectionId>
): PanelRenderResult {
  const {
    panelGroup,
    defs,
    panelRect,
    panelId,
    rows,
    spec,
    theme,
    columnLabels,
    highContrast,
    callbacks
  } = ctx;

  const dotRows: ScrnaDotplotRowInput[] = [];
  const rowLookup = new Map<string, GGDataRow<TSelectionId>>();

  for (let i = 0; i < rows.length; i++) {
    const r = rows[i];
    const cluster = toTrimmed(r.x);
    const labelStr = toTrimmed(r.label);
    const colorStr = toTrimmed(r.color);
    const gene = labelStr || colorStr;
    const expression = typeof r.y === "number" && Number.isFinite(r.y) ? r.y : null;
    if (!cluster || !gene || expression === null) {
      continue;
    }
    const pctExpressing =
      typeof r.y2 === "number" && Number.isFinite(r.y2) ? r.y2 : undefined;

    dotRows.push({ gene, cluster, expression, pctExpressing });
    const key = `${gene}\u0000${cluster}`;
    if (!rowLookup.has(key)) {
      rowLookup.set(key, r);
    }
  }

  if (dotRows.length === 0) {
    return drawEmptyState(
      ctx,
      "Bind Cluster (X), Gene (Label/Color), Expression (Y), and optional % Expressing (Y2)."
    );
  }

  const result = computeScrnaDotplot(dotRows);
  if (result.genes.length === 0 || result.clusters.length === 0 || result.cells.length === 0) {
    return drawEmptyState(ctx, "No valid gene-cluster observations for scRNA-seq Dotplot.");
  }

  drawPanelBg(ctx);

  const isHC = Boolean(highContrast?.isHighContrast);
  const hcBgIsLight = highContrast?.background?.toLowerCase() === "#ffffff";
  const isCompact = panelRect.width < 340 || panelRect.height < 210;

  const labelFont = isCompact ? 8.5 : Math.max(9, Math.min(11, theme.fontSizeLabel));
  const maxGeneLen = result.genes.reduce((acc, g) => Math.max(acc, g.length), 3);
  const leftMargin = Math.min(
    panelRect.width * 0.28,
    Math.max(40, maxGeneLen * labelFont * 0.58 + 14)
  );
  const legendW = isCompact ? 58 : Math.min(108, Math.max(82, panelRect.width * 0.14));
  const topPad = isCompact ? 10 : 16;

  const estPlotW = Math.max(32, panelRect.width - leftMargin - legendW - 12);
  const colStepEst = estPlotW / Math.max(1, result.clusters.length);
  const maxClusterLen = result.clusters.reduce((acc, c) => Math.max(acc, c.length), 2);
  const shouldRotateX = colStepEst < maxClusterLen * labelFont * 0.58 + 8;
  const bottomMargin = shouldRotateX
    ? (isCompact ? 36 : Math.min(68, Math.max(42, maxClusterLen * labelFont * 0.45 + 16)))
    : (isCompact ? 22 : 30);

  const plotX = safeNum(panelRect.x + leftMargin);
  const plotY = safeNum(panelRect.y + topPad);
  const plotW = Math.max(24, safeNum(panelRect.width - leftMargin - legendW - 12));
  const plotH = Math.max(24, safeNum(panelRect.height - topPad - bottomMargin));

  const nCols = result.clusters.length;
  const nRows = result.genes.length;
  const colStep = plotW / nCols;
  const rowStep = plotH / nRows;
  const maxR = Math.max(2, Math.min(colStep, rowStep) * 0.43);

  // Symmetric z-score range around 0
  let maxAbsZ = 0;
  for (let i = 0; i < result.cells.length; i++) {
    const absZ = Math.abs(result.cells[i].zScore);
    if (absZ > maxAbsZ) maxAbsZ = absZ;
  }
  const zBound = maxAbsZ > 1e-6 ? maxAbsZ : 1;

  const getZColor = (z: number): string => {
    const t = Math.max(0, Math.min(1, (z + zBound) / (2 * zBound)));
    return isHC ? getHcShade(t, hcBgIsLight) : getContinuousColor(spec.palette, t);
  };

  const getDotRadius = (pct: number): number => {
    const clamped = Math.max(0, Math.min(100, pct));
    if (clamped <= 0) return 0;
    return Math.max(1.4, Math.sqrt(clamped / 100) * maxR);
  };

  // Grid background & border
  const gridG = elSvg("g", { class: "ggbi-scrna-grid" });
  gridG.appendChild(
    elSvg("rect", {
      x: plotX,
      y: plotY,
      width: plotW,
      height: plotH,
      fill: "none",
      stroke: isHC ? (highContrast?.foreground ?? "#FFFFFF") : theme.gridMajor,
      "stroke-width": 0.9
    })
  );

  for (let c = 0; c < nCols; c++) {
    const cx = safeNum(plotX + (c + 0.5) * colStep);
    gridG.appendChild(
      elSvg("line", {
        x1: cx,
        y1: plotY,
        x2: cx,
        y2: safeNum(plotY + plotH),
        stroke: isHC ? (highContrast?.foreground ?? "#FFFFFF") : theme.gridMinor,
        "stroke-width": 0.5,
        opacity: isHC ? 0.35 : 0.65
      })
    );
  }
  for (let g = 0; g < nRows; g++) {
    const cy = safeNum(plotY + (g + 0.5) * rowStep);
    gridG.appendChild(
      elSvg("line", {
        x1: plotX,
        y1: cy,
        x2: safeNum(plotX + plotW),
        y2: cy,
        stroke: isHC ? (highContrast?.foreground ?? "#FFFFFF") : theme.gridMinor,
        "stroke-width": 0.5,
        opacity: isHC ? 0.35 : 0.65
      })
    );
  }
  panelGroup.appendChild(gridG);

  // Dots
  const dotsG = elSvg("g", { class: "ggbi-scrna-dots" });
  let markCount = 0;
  for (let i = 0; i < result.cells.length; i++) {
    const cell = result.cells[i];
    const cx = safeNum(plotX + (cell.clusterIndex + 0.5) * colStep);
    const cy = safeNum(plotY + (cell.geneIndex + 0.5) * rowStep);
    const r = safeNum(getDotRadius(cell.pctExpressing));
    const fill = getZColor(cell.zScore);
    const stroke = isHC ? (highContrast?.foreground ?? "#FFFFFF") : theme.panelBackground;

    const circle = elSvg("circle", {
      class: "ggbi-scrna-dot",
      cx: cx.toFixed(2),
      cy: cy.toFixed(2),
      r: r.toFixed(2),
      fill,
      stroke,
      "stroke-width": isHC ? 1.1 : 0.75,
      "data-gene": cell.gene,
      "data-cluster": cell.cluster
    });

    const refRow = rowLookup.get(`${cell.gene}\u0000${cell.cluster}`) ?? rows[0];
    attachMarkInteractivity(circle, {
      rowIndex: refRow.rowIndex,
      ariaLabel: `${cell.gene} in ${cell.cluster}: mean ${formatNum(cell.meanExpr, 2)}, z ${formatNum(cell.zScore, 2)}, ${formatNum(cell.pctExpressing, 1)}% expressing`,
      selectionId: refRow.selectionId,
      tooltip: {
        items: [
          { displayName: columnLabels.label ?? "Gene", value: cell.gene },
          { displayName: columnLabels.x ?? "Cluster", value: cell.cluster },
          { displayName: `Mean ${columnLabels.y ?? "Expression"}`, value: formatNum(cell.meanExpr, 3) },
          { displayName: "Z-Score", value: formatNum(cell.zScore, 2) },
          { displayName: columnLabels.y2 ?? "% Expressing", value: `${formatNum(cell.pctExpressing, 1)}%` },
          { displayName: "Observations", value: String(cell.count) }
        ],
        selectionId: refRow.selectionId
      },
      callbacks,
      theme,
      highContrast,
      baseOpacity: 0.96
    });

    dotsG.appendChild(circle);
    markCount += 1;
  }
  panelGroup.appendChild(dotsG);

  // Y gene labels
  const labelsG = elSvg("g", { class: "ggbi-scrna-labels" });
  const geneEvery = Math.max(1, Math.ceil((labelFont + 2) / Math.max(1, rowStep)));
  const maxGeneChars = Math.max(3, Math.floor((leftMargin - 10) / (labelFont * 0.56)));
  let visibleLabelCount = 0;

  for (let g = 0; g < nRows; g++) {
    if (g % geneEvery !== 0) continue;
    const cy = safeNum(plotY + (g + 0.5) * rowStep + labelFont * 0.34);
    labelsG.appendChild(
      elSvg(
        "text",
        {
          class: "ggbi-scrna-gene-label",
          x: safeNum(plotX - 7).toFixed(2),
          y: cy.toFixed(2),
          fill: theme.textPrimary,
          "font-family": theme.fontFamily,
          "font-size": labelFont,
          "font-style": "italic",
          "text-anchor": "end"
        },
        truncateLabel(result.genes[g], maxGeneChars)
      )
    );
    visibleLabelCount += 1;
  }

  // X cluster labels (rotated when crowded)
  const clusterEvery = Math.max(
    1,
    Math.ceil((shouldRotateX ? labelFont + 3 : 24) / Math.max(1, colStep))
  );
  const maxClusterChars = Math.max(3, shouldRotateX ? 12 : Math.floor(colStep / (labelFont * 0.56)));
  for (let c = 0; c < nCols; c++) {
    if (c % clusterEvery !== 0) continue;
    const cx = safeNum(plotX + (c + 0.5) * colStep);
    const ty = safeNum(plotY + plotH + labelFont + 5);
    labelsG.appendChild(
      elSvg(
        "text",
        {
          class: "ggbi-scrna-cluster-label",
          x: cx.toFixed(2),
          y: ty.toFixed(2),
          fill: theme.textPrimary,
          "font-family": theme.fontFamily,
          "font-size": labelFont,
          "text-anchor": shouldRotateX ? "end" : "middle",
          transform: shouldRotateX
            ? `rotate(-35 ${cx.toFixed(1)} ${ty.toFixed(1)})`
            : undefined
        },
        truncateLabel(result.clusters[c], maxClusterChars)
      )
    );
    visibleLabelCount += 1;
  }
  panelGroup.appendChild(labelsG);

  // Dual legends on right: (1) Color z-score bar + (2) Dot size % key
  const legX = safeNum(plotX + plotW + (isCompact ? 8 : 14));
  const legFont = isCompact ? 7.5 : 8.5;
  const legG = elSvg("g", { class: "ggbi-scrna-legend" });

  // Color z-score bar
  const gradId = `ggbi-scrna-zgrad-${sanitizeId(panelId)}`;
  const grad = elSvg("linearGradient", { id: gradId, x1: "0%", y1: "100%", x2: "0%", y2: "0%" });
  for (let s = 0; s <= 4; s++) {
    const frac = s / 4;
    const zVal = -zBound + frac * 2 * zBound;
    grad.appendChild(
      elSvg("stop", {
        offset: `${Math.round(frac * 100)}%`,
        "stop-color": getZColor(zVal)
      })
    );
  }
  defs.appendChild(grad);

  const barW = isCompact ? 8 : 11;
  const barH = Math.max(26, Math.min(72, plotH * 0.42));
  const barY = safeNum(plotY + legFont + 5);

  legG.appendChild(
    elSvg(
      "text",
      {
        x: legX,
        y: safeNum(plotY + legFont),
        fill: theme.textSecondary,
        "font-family": theme.fontFamily,
        "font-size": legFont,
        "font-weight": "600"
      },
      "Z-score"
    )
  );
  legG.appendChild(
    elSvg("rect", {
      class: "ggbi-scrna-colorbar",
      x: legX,
      y: barY,
      width: barW,
      height: barH,
      rx: 2,
      fill: `url(#${gradId})`,
      stroke: isHC ? (highContrast?.foreground ?? "#FFFFFF") : theme.gridMajor,
      "stroke-width": 0.7
    })
  );
  legG.appendChild(
    elSvg(
      "text",
      { x: safeNum(legX + barW + 4), y: safeNum(barY + legFont * 0.8), fill: theme.textSecondary, "font-family": theme.fontFamily, "font-size": legFont },
      `+${formatNum(zBound, 1)}`
    )
  );
  if (barH >= 38) {
    legG.appendChild(
      elSvg(
        "text",
        { x: safeNum(legX + barW + 4), y: safeNum(barY + barH * 0.5 + legFont * 0.3), fill: theme.textSecondary, "font-family": theme.fontFamily, "font-size": legFont },
        "0"
      )
    );
  }
  legG.appendChild(
    elSvg(
      "text",
      { x: safeNum(legX + barW + 4), y: safeNum(barY + barH), fill: theme.textSecondary, "font-family": theme.fontFamily, "font-size": legFont },
      `-${formatNum(zBound, 1)}`
    )
  );

  // Dot size % key
  const sizeTopY = safeNum(barY + barH + (isCompact ? 14 : 20));
  if (sizeTopY + 34 <= panelRect.y + panelRect.height) {
    legG.appendChild(
      elSvg(
        "text",
        {
          x: legX,
          y: sizeTopY,
          fill: theme.textSecondary,
          "font-family": theme.fontFamily,
          "font-size": legFont,
          "font-weight": "600"
        },
        "% Expr"
      )
    );
    const pctStops = isCompact ? [50, 100] : [25, 50, 100];
    let cyCursor = sizeTopY + Math.max(8, maxR * 0.65) + 4;
    for (let s = 0; s < pctStops.length; s++) {
      const pct = pctStops[s];
      const sr = Math.min(8, safeNum(getDotRadius(pct)));
      if (cyCursor + sr > panelRect.y + panelRect.height - 2) break;
      legG.appendChild(
        elSvg("circle", {
          class: "ggbi-scrna-size-key",
          cx: safeNum(legX + 8).toFixed(2),
          cy: safeNum(cyCursor).toFixed(2),
          r: sr.toFixed(2),
          fill: isHC ? (highContrast?.foreground ?? "#FFFFFF") : theme.textSecondary,
          opacity: 0.78
        })
      );
      legG.appendChild(
        elSvg(
          "text",
          {
            x: safeNum(legX + 20).toFixed(2),
            y: safeNum(cyCursor + legFont * 0.34).toFixed(2),
            fill: theme.textSecondary,
            "font-family": theme.fontFamily,
            "font-size": legFont
          },
          `${pct}%`
        )
      );
      cyCursor += Math.max(12, sr * 2 + 5);
    }
  }
  panelGroup.appendChild(legG);

  drawCustomReferenceLines(
    panelGroup,
    { x: plotX, y: plotY, width: plotW, height: plotH },
    theme,
    spec.styling,
    {
      xScale: (val) => safeNum(plotX + (val + 0.5) * colStep),
      yScale: (val) => safeNum(plotY + (val + 0.5) * rowStep)
    },
    highContrast
  );

  return {
    renderMode: "svg",
    markCount,
    visibleLabelCount
  };
}
