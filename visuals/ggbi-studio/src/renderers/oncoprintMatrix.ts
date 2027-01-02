import {
  type GGDataRow,
  type GGThemeTokens,
  type HighContrastPalette
} from "@ggbi/core";
import { computeOncoPrint, type OncoPrintRecord } from "@ggbi/omics";
import {
  attachMarkInteractivity,
  buildRowTooltip,
  elSvg,
  estimateTextWidth,
  getHighContrastSeriesColor,
  safeNum,
  truncateLabel
} from "./svgHelpers";
import type { PanelRenderContext, PanelRenderResult } from "./types";

function isDarkBg(hex: string): boolean {
  const m = /^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/.exec(hex.trim());
  if (!m) return false;
  const raw = m[1];
  const full = raw.length === 3 ? raw[0] + raw[0] + raw[1] + raw[1] + raw[2] + raw[2] : raw;
  const r = parseInt(full.slice(0, 2), 16);
  const g = parseInt(full.slice(2, 4), 16);
  const b = parseInt(full.slice(4, 6), 16);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b < 110;
}

function resolveAlterationColor(
  altType: string,
  index: number,
  total: number,
  palette: PanelRenderContext["spec"]["palette"],
  isDark: boolean,
  highContrast?: HighContrastPalette
): string {
  if (highContrast?.isHighContrast) {
    const hcCycle = [
      highContrast.foreground,
      highContrast.hyperlink ?? highContrast.foreground,
      highContrast.good ?? highContrast.foreground,
      highContrast.bad ?? highContrast.foreground,
      highContrast.tableAccent ?? highContrast.foreground
    ];
    return hcCycle[Math.abs(index) % hcCycle.length];
  }

  const key = altType.trim().toLowerCase();
  if (/amp|gain|dup/.test(key)) return isDark ? "#fb7185" : "#D55E00";
  if (/del|loss|homdel|cnv-/.test(key)) return isDark ? "#60a5fa" : "#0072B2";
  if (/missense|snv|subst/.test(key)) return isDark ? "#34d399" : "#009E73";
  if (/trunc|nonsense|frameshift|splice|indel/.test(key)) return isDark ? "#e2e8f0" : "#1f2937";
  if (/fusion|sv|rearrang|transloc/.test(key)) return isDark ? "#e879f9" : "#CC79A7";
  if (/methyl|promot|epigen/.test(key)) return isDark ? "#fbbf24" : "#E69F00";
  return getHighContrastSeriesColor(palette, index, Math.max(2, total), isDark);
}

function drawEmptyHint<TSelectionId>(
  ctx: PanelRenderContext<TSelectionId>,
  message: string
): PanelRenderResult {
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
        "font-size": Math.max(10, Math.min(12, theme.fontSizeLabel + 1)),
        "text-anchor": "middle"
      },
      message
    )
  );
  return { renderMode: "svg", markCount: 0, visibleLabelCount: 0 };
}

function drawLegendStrip(
  parent: SVGGElement,
  alterationTypes: readonly string[],
  colorMap: ReadonlyMap<string, string>,
  x: number,
  y: number,
  maxWidth: number,
  theme: GGThemeTokens,
  highContrast?: HighContrastPalette
): void {
  if (alterationTypes.length === 0 || maxWidth < 80) {
    return;
  }
  const legendGroup = elSvg("g", { class: "ggbi-oncoprint-legend" });
  const fontSize = 9;
  let cursorX = x;
  const maxX = x + maxWidth;
  const strokeCol = highContrast?.isHighContrast ? highContrast.background : "rgba(15,23,42,0.22)";

  for (let i = 0; i < alterationTypes.length; i++) {
    const labelRaw = alterationTypes[i];
    const display = truncateLabel(labelRaw, 14);
    const itemW = 14 + estimateTextWidth(display, fontSize) + 6;
    if (cursorX + itemW > maxX && i > 0) {
      break;
    }
    legendGroup.appendChild(
      elSvg("rect", {
        x: safeNum(cursorX),
        y: safeNum(y + 2),
        width: 9,
        height: 9,
        rx: 1.5,
        fill: colorMap.get(labelRaw) ?? theme.accent,
        stroke: strokeCol,
        "stroke-width": 0.6
      })
    );
    legendGroup.appendChild(
      elSvg(
        "text",
        {
          x: safeNum(cursorX + 13),
          y: safeNum(y + 9.5),
          fill: theme.textSecondary,
          "font-family": theme.fontFamily,
          "font-size": fontSize
        },
        display
      )
    );
    cursorX += itemW;
  }
  parent.appendChild(legendGroup);
}

export function renderOncoprintMatrix<TSelectionId>(
  ctx: PanelRenderContext<TSelectionId>
): PanelRenderResult {
  const { panelGroup, panelRect, rows, spec, theme, columnLabels, highContrast, callbacks } = ctx;

  const records: OncoPrintRecord[] = [];
  const rowLookup = new Map<string, GGDataRow<TSelectionId>>();

  for (let i = 0; i < rows.length; i++) {
    const r = rows[i];
    const geneRaw =
      r.label !== null && r.label !== undefined && String(r.label).trim() !== ""
        ? r.label
        : (r.y2 === null || r.y2 === undefined) &&
            r.y2Label !== null &&
            r.y2Label !== undefined &&
            String(r.y2Label).trim() !== ""
          ? r.y2Label
          : r.facetRow ?? "";
    const gene = String(geneRaw).trim();
    const sample = r.x !== null && r.x !== undefined ? String(r.x).trim() : "";
    const alteration = r.color !== null && r.color !== undefined ? String(r.color).trim() : "";
    if (!gene || !sample) {
      continue;
    }
    records.push({ gene, sample, alteration });
    const key = `${gene}\u0000${sample}`;
    if (!rowLookup.has(key)) {
      rowLookup.set(key, r);
    }
  }

  if (records.length === 0) {
    return drawEmptyHint(
      ctx,
      "Bind Sample (X), Gene (Label/Facet), and Alteration (Color) for OncoPrint."
    );
  }

  const result = computeOncoPrint(records);
  if (result.totalGenes === 0 || result.totalSamples === 0) {
    return drawEmptyHint(ctx, "No valid gene × sample records for OncoPrint matrix.");
  }

  const isDark = isDarkBg(theme.panelBackground);
  const altColorMap = new Map<string, string>();
  result.alterationTypes.forEach((alt, idx) => {
    altColorMap.set(
      alt,
      resolveAlterationColor(alt, idx, result.alterationTypes.length, spec.palette, isDark, highContrast)
    );
  });

  // Panel layout regions
  const compact = panelRect.width < 360 || panelRect.height < 210;
  const leftLabelW = Math.min(compact ? 56 : 96, Math.max(38, panelRect.width * 0.16));
  const rightPctW = compact ? 32 : 42;
  const rightBarW = compact ? Math.min(28, panelRect.width * 0.08) : Math.min(72, panelRect.width * 0.14);
  const showLegend = result.alterationTypes.length > 0 && panelRect.height >= 120;
  const legendH = showLegend ? 20 : 0;
  const topBurdenH = panelRect.height < 140 ? 22 : Math.min(58, Math.max(28, panelRect.height * 0.19));
  const topGap = 6;
  const bottomSampleLabelH = compact ? 4 : 18;

  const matrixX = panelRect.x + leftLabelW;
  const matrixY = panelRect.y + topBurdenH + topGap;
  const matrixW = Math.max(24, panelRect.width - leftLabelW - rightPctW - rightBarW - 10);
  const matrixH = Math.max(24, panelRect.height - topBurdenH - topGap - legendH - bottomSampleLabelH);

  const cellW = matrixW / result.totalSamples;
  const cellH = matrixH / result.totalGenes;
  const padX = cellW > 5 ? Math.min(1.6, cellW * 0.1) : 0.3;
  const padY = cellH > 5 ? Math.min(1.8, cellH * 0.12) : 0.3;

  // Panel background frame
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

  // 1) Top sample mutation burden stacked barplot
  const burdenGroup = elSvg("g", { class: "ggbi-oncoprint-burden" });
  const maxBurden = Math.max(
    1,
    ...result.sampleStats.map((s) => s.totalAlterationCount)
  );
  const burdenBaseY = panelRect.y + topBurdenH;

  // Subtle baseline + axis label
  burdenGroup.appendChild(
    elSvg("line", {
      x1: safeNum(matrixX),
      y1: safeNum(burdenBaseY),
      x2: safeNum(matrixX + matrixW),
      y2: safeNum(burdenBaseY),
      stroke: theme.axisLine,
      "stroke-width": 0.9
    })
  );
  if (leftLabelW >= 38 && topBurdenH >= 24) {
    burdenGroup.appendChild(
      elSvg(
        "text",
        {
          x: safeNum(matrixX - 6),
          y: safeNum(panelRect.y + 11),
          fill: theme.textMuted,
          "font-family": theme.fontFamily,
          "font-size": 8,
          "text-anchor": "end"
        },
        String(maxBurden)
      )
    );
    burdenGroup.appendChild(
      elSvg(
        "text",
        {
          x: safeNum(matrixX - 6),
          y: safeNum(burdenBaseY - 2),
          fill: theme.textMuted,
          "font-family": theme.fontFamily,
          "font-size": 8,
          "text-anchor": "end"
        },
        "0"
      )
    );
  }

  for (let s = 0; s < result.totalSamples; s++) {
    const stat = result.sampleStats[s];
    if (stat.totalAlterationCount <= 0) {
      continue;
    }
    const bx = matrixX + s * cellW + padX;
    const bw = Math.max(1, cellW - padX * 2);
    let yCursor = burdenBaseY;
    for (let a = 0; a < result.alterationTypes.length; a++) {
      const alt = result.alterationTypes[a];
      const count = stat.alterationCounts[alt] ?? 0;
      if (count <= 0) continue;
      const segH = (count / maxBurden) * Math.max(4, topBurdenH - 4);
      yCursor -= segH;
      burdenGroup.appendChild(
        elSvg("rect", {
          class: "ggbi-oncoprint-burden-bar",
          x: safeNum(bx),
          y: safeNum(yCursor),
          width: safeNum(bw),
          height: Math.max(0.5, safeNum(segH)),
          fill: altColorMap.get(alt) ?? theme.accent
        })
      );
    }
  }
  panelGroup.appendChild(burdenGroup);

  // 2) Matrix background cells (empty slots)
  const bgCellFill = highContrast?.isHighContrast
    ? highContrast.background
    : isDark
      ? "#1e293b"
      : "#f1f5f9";
  const bgStroke = highContrast?.isHighContrast ? (highContrast.foregroundNeutralSecondary ?? highContrast.foreground) : "none";
  const bgGroup = elSvg("g", { class: "ggbi-oncoprint-grid" });
  for (let g = 0; g < result.totalGenes; g++) {
    const cy = matrixY + g * cellH + padY;
    const ch = Math.max(1, cellH - padY * 2);
    for (let s = 0; s < result.totalSamples; s++) {
      const cx = matrixX + s * cellW + padX;
      const cw = Math.max(1, cellW - padX * 2);
      bgGroup.appendChild(
        elSvg("rect", {
          class: "ggbi-oncoprint-bg-cell",
          x: safeNum(cx),
          y: safeNum(cy),
          width: safeNum(cw),
          height: safeNum(ch),
          fill: bgCellFill,
          stroke: bgStroke,
          "stroke-width": highContrast?.isHighContrast ? 0.35 : 0
        })
      );
    }
  }
  panelGroup.appendChild(bgGroup);

  // 3) Altered cells with stacked multi-alteration glyph bars
  const cellsGroup = elSvg("g", { class: "ggbi-oncoprint-cells" });
  let markCount = 0;
  for (let i = 0; i < result.cells.length; i++) {
    const cell = result.cells[i];
    const cx = matrixX + cell.sampleIndex * cellW + padX;
    const cy = matrixY + cell.geneIndex * cellH + padY;
    const cw = Math.max(1, cellW - padX * 2);
    const ch = Math.max(1, cellH - padY * 2);

    const cellGroup = elSvg("g", { class: "ggbi-oncoprint-cell" });
    const k = cell.alterations.length;
    if (k === 1) {
      const fill = altColorMap.get(cell.alterations[0]) ?? theme.accent;
      cellGroup.appendChild(
        elSvg("rect", {
          class: "ggbi-oncoprint-glyph",
          x: safeNum(cx),
          y: safeNum(cy),
          width: safeNum(cw),
          height: safeNum(ch),
          fill
        })
      );
    } else {
      const innerGap = ch > 6 ? 0.8 : 0.2;
      const subH = Math.max(0.8, (ch - innerGap * (k - 1)) / k);
      for (let j = 0; j < k; j++) {
        const fill = altColorMap.get(cell.alterations[j]) ?? theme.accent;
        cellGroup.appendChild(
          elSvg("rect", {
            class: "ggbi-oncoprint-glyph",
            x: safeNum(cx),
            y: safeNum(cy + j * (subH + innerGap)),
            width: safeNum(cw),
            height: safeNum(subH),
            fill
          })
        );
      }
    }

    const row = rowLookup.get(`${cell.gene}\u0000${cell.sample}`) ?? rows[0];
    const geneStat = result.geneStats[cell.geneIndex];
    const tooltip = buildRowTooltip(row, columnLabels, [
      { displayName: "Gene", value: cell.gene },
      { displayName: "Sample", value: cell.sample },
      { displayName: "Alterations", value: cell.alterations.join(", ") },
      { displayName: "Gene Freq", value: `${geneStat.alteredPct.toFixed(1)}%` }
    ]);

    attachMarkInteractivity(cellGroup, {
      rowIndex: row.rowIndex,
      ariaLabel: `${cell.gene} in ${cell.sample}: ${cell.alterations.join(", ")}`,
      selectionId: row.selectionId,
      tooltip,
      callbacks,
      theme,
      highContrast,
      baseOpacity: 0.95
    });

    cellsGroup.appendChild(cellGroup);
    markCount++;
  }
  panelGroup.appendChild(cellsGroup);

  // 4) Left gene labels & Right % alteration bars
  const sideGroup = elSvg("g", { class: "ggbi-oncoprint-sides" });
  const geneFontSize = Math.max(7.5, Math.min(10.5, cellH * 0.72, compact ? 8.5 : 10));
  const maxGeneChars = Math.max(4, Math.floor((leftLabelW - 8) / (geneFontSize * 0.56)));
  const maxPct = Math.max(1, ...result.geneStats.map((g) => g.alteredPct));
  const pctX = matrixX + matrixW + 5;
  const barX = pctX + rightPctW;
  let visibleLabelCount = 0;

  for (let g = 0; g < result.totalGenes; g++) {
    const stat = result.geneStats[g];
    const midY = matrixY + g * cellH + cellH * 0.5;
    const bh = Math.max(1, cellH - padY * 2);

    if (cellH >= 7) {
      sideGroup.appendChild(
        elSvg(
          "text",
          {
            class: "ggbi-oncoprint-gene-label",
            x: safeNum(matrixX - 6),
            y: safeNum(midY + geneFontSize * 0.34),
            fill: theme.textPrimary,
            "font-family": theme.fontFamily,
            "font-size": geneFontSize,
            "font-weight": "600",
            "text-anchor": "end"
          },
          truncateLabel(stat.gene, maxGeneChars)
        )
      );
      visibleLabelCount++;

      sideGroup.appendChild(
        elSvg(
          "text",
          {
            class: "ggbi-oncoprint-pct-label",
            x: safeNum(pctX + rightPctW - 3),
            y: safeNum(midY + geneFontSize * 0.34),
            fill: theme.textSecondary,
            "font-family": theme.fontFamily,
            "font-size": Math.max(7.5, geneFontSize - 0.5),
            "text-anchor": "end"
          },
          `${Math.round(stat.alteredPct)}%`
        )
      );
    }

    // Stacked right % alteration bar
    if (rightBarW >= 8) {
      let xCursor = barX;
      const denom = Math.max(1, stat.alteredCount);
      const totalBarW = (stat.alteredPct / maxPct) * rightBarW;
      for (let a = 0; a < result.alterationTypes.length; a++) {
        const alt = result.alterationTypes[a];
        const count = stat.alterationCounts[alt] ?? 0;
        if (count <= 0) continue;
        const segW = (count / denom) * totalBarW;
        sideGroup.appendChild(
          elSvg("rect", {
            class: "ggbi-oncoprint-pct-bar",
            x: safeNum(xCursor),
            y: safeNum(matrixY + g * cellH + padY),
            width: Math.max(0.5, safeNum(segW)),
            height: safeNum(bh),
            fill: altColorMap.get(alt) ?? theme.accent
          })
        );
        xCursor += segW;
      }
    }
  }
  panelGroup.appendChild(sideGroup);

  // 5) Optional sample labels along bottom when wide enough
  if (!compact && cellW >= 18) {
    const sFont = Math.max(7.5, Math.min(9, cellW * 0.45));
    const sampleLabels = elSvg("g", { class: "ggbi-oncoprint-sample-labels" });
    for (let s = 0; s < result.totalSamples; s++) {
      const sx = matrixX + s * cellW + cellW * 0.5;
      const sy = matrixY + matrixH + sFont + 3;
      sampleLabels.appendChild(
        elSvg(
          "text",
          {
            x: safeNum(sx),
            y: safeNum(sy),
            fill: theme.textMuted,
            "font-family": theme.fontFamily,
            "font-size": sFont,
            "text-anchor": "middle"
          },
          truncateLabel(result.samples[s], Math.max(3, Math.floor(cellW / (sFont * 0.6))))
        )
      );
    }
    panelGroup.appendChild(sampleLabels);
  }

  // 6) Legend strip at bottom
  if (showLegend) {
    const legendY = panelRect.y + panelRect.height - legendH + 4;
    drawLegendStrip(
      panelGroup,
      result.alterationTypes,
      altColorMap,
      matrixX,
      legendY,
      panelRect.width - leftLabelW,
      theme,
      highContrast
    );
  }

  return {
    renderMode: "svg",
    markCount,
    visibleLabelCount
  };
}
