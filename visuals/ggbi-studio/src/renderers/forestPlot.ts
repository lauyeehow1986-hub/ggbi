import { createLinearScale, type GGDataRow } from "@ggbi/core";
import { computeForestMeta, type ForestStudyInput } from "@ggbi/stats";
import {
  attachMarkInteractivity,
  buildNumericTicks,
  buildRowTooltip,
  drawAxesAndGrid,
  elSvg,
  extentOf,
  formatNum,
  formatPEquation,
  formatPValue,
  getStatusPalette,
  safeNum,
  sortCategoryEntries,
  truncateLabel
} from "./svgHelpers";
import type { PanelRenderContext, PanelRenderResult } from "./types";

export function renderForestPlot<TSelectionId>(
  ctx: PanelRenderContext<TSelectionId>
): PanelRenderResult {
  const { panelGroup, panelRect, rows, spec, theme, columnLabels, highContrast, callbacks } = ctx;

  const valid: Array<{ row: GGDataRow<TSelectionId>; input: ForestStudyInput }> = [];
  for (const row of rows) {
    const effect = typeof row.y === "number" && Number.isFinite(row.y) ? row.y : null;
    const se = typeof row.y2 === "number" && Number.isFinite(row.y2) && row.y2 > 0 ? row.y2 : null;
    if (effect === null || se === null) {
      continue;
    }
    const label = row.label
      ? String(row.label)
      : row.x !== null && row.x !== undefined
        ? String(row.x)
        : `Study ${row.rowIndex + 1}`;
    valid.push({
      row,
      input: {
        id: String(row.rowIndex),
        label,
        effect,
        se
      }
    });
  }

  if (valid.length === 0) {
    drawAxesAndGrid(panelGroup, panelRect, theme, { xTitle: "Effect Size (95% CI)" });
    return { renderMode: "svg", markCount: 0, visibleLabelCount: 0 };
  }

  // Explicit user category sort takes precedence; otherwise upgrade lex-sorted labels to natural order
  if (spec.styling?.categorySort && spec.styling.categorySort !== "data") {
    const sorted = sortCategoryEntries(
      valid,
      (v) => v.input.label ?? "",
      (v) => v.input.effect,
      spec.styling.categorySort
    );
    valid.length = 0;
    for (const item of sorted) {
      valid.push(item);
    }
  } else if (valid.length >= 2) {
    let isLexSorted = true;
    let differsFromNatural = false;
    for (let i = 1; i < valid.length; i++) {
      const prev = valid[i - 1].input.label ?? "";
      const curr = valid[i].input.label ?? "";
      if (prev.localeCompare(curr) > 0) {
        isLexSorted = false;
        break;
      }
      if (prev.localeCompare(curr, undefined, { numeric: true, sensitivity: "base" }) > 0) {
        differsFromNatural = true;
      }
    }
    if (isLexSorted && differsFromNatural) {
      valid.sort((a, b) =>
        (a.input.label ?? "").localeCompare(b.input.label ?? "", undefined, {
          numeric: true,
          sensitivity: "base"
        })
      );
    }
  }

  const meta = computeForestMeta(valid.map((v) => v.input));
  const palette = getStatusPalette(theme, highContrast);

  const showCols = panelRect.width >= 300;
  const leftColW = showCols ? Math.min(130, panelRect.width * 0.28) : 0;
  const rightColW = showCols ? Math.min(125, panelRect.width * 0.26) : 0;
  const forestRect = {
    x: panelRect.x + leftColW,
    y: panelRect.y + 18,
    width: Math.max(40, panelRect.width - leftColW - rightColW),
    height: Math.max(40, panelRect.height - 52)
  };

  const allX = [
    0,
    ...meta.studies.flatMap((s) => [s.ciLower95, s.ciUpper95]),
    meta.fixed.ciLower95,
    meta.fixed.ciUpper95,
    meta.random.ciLower95,
    meta.random.ciUpper95
  ];
  const xScale = createLinearScale(extentOf(allX, 0.08), [forestRect.x, forestRect.x + forestRect.width]);

  const totalRows = meta.studies.length + 2; // + Fixed + Random
  const rowH = forestRect.height / Math.max(1, totalRows);
  const yAt = (idx: number): number => forestRect.y + (idx + 0.5) * rowH;

  drawAxesAndGrid(panelGroup, forestRect, theme, {
    xTicks: buildNumericTicks(xScale, forestRect.width, 2),
    yTicks: [],
    xTitle: ctx.panelCount === 1 ? "Effect Size (95% CI)" : undefined,
    showYAxis: false,
    showYGrid: false
  });

  // Column headers
  if (showCols) {
    panelGroup.appendChild(
      elSvg(
        "text",
        { x: panelRect.x + 4, y: panelRect.y + 12, fill: theme.textPrimary, "font-family": theme.fontFamily, "font-size": 10, "font-weight": "700" },
        columnLabels.label ?? columnLabels.x ?? "Study"
      )
    );
    panelGroup.appendChild(
      elSvg(
        "text",
        { x: forestRect.x + forestRect.width + 8, y: panelRect.y + 12, fill: theme.textPrimary, "font-family": theme.fontFamily, "font-size": 10, "font-weight": "700" },
        "Estimate [95% CI]"
      )
    );
  }

  // Null effect vertical reference line (x = 0)
  const nullX = xScale.scale(0);
  if (nullX >= forestRect.x && nullX <= forestRect.x + forestRect.width) {
    panelGroup.appendChild(
      elSvg("line", {
        class: "ggbi-forest-null",
        x1: nullX,
        y1: forestRect.y,
        x2: nullX,
        y2: forestRect.y + forestRect.height,
        stroke: highContrast?.isHighContrast ? highContrast.foreground : theme.textMuted,
        "stroke-width": 1.2,
        "stroke-dasharray": "4,3"
      })
    );
  }

  let visibleLabelCount = 0;
  const maxWeight = Math.max(1e-6, ...meta.studies.map((s) => s.fixedWeightPct));
  const fontSize = Math.max(8, Math.min(theme.fontSizeLabel, rowH * 0.65, 10.5));

  // Individual study rows
  meta.studies.forEach((study, idx) => {
    const cy = yAt(idx);
    const xLo = xScale.scale(study.ciLower95);
    const xHi = xScale.scale(study.ciUpper95);
    const xEst = xScale.scale(study.effect);
    const boxSize = Math.max(5, Math.min(13, 4 + Math.sqrt(study.fixedWeightPct / maxWeight) * 9));

    panelGroup.appendChild(
      elSvg("line", {
        class: "ggbi-forest-whisker",
        x1: safeNum(xLo),
        y1: cy,
        x2: safeNum(xHi),
        y2: cy,
        stroke: highContrast?.isHighContrast ? highContrast.foreground : theme.textPrimary,
        "stroke-width": 1.4
      })
    );

    const sq = elSvg("rect", {
      class: "ggbi-forest-square",
      x: safeNum(xEst - boxSize * 0.5),
      y: safeNum(cy - boxSize * 0.5),
      width: boxSize,
      height: boxSize,
      fill: palette.ok
    });
    const srcRow = valid[idx].row;
    attachMarkInteractivity(sq, {
      rowIndex: srcRow.rowIndex,
      ariaLabel: `${study.label}: ${formatNum(study.effect, 2)} [${formatNum(study.ciLower95, 2)}, ${formatNum(study.ciUpper95, 2)}]`,
      selectionId: srcRow.selectionId,
      tooltip: buildRowTooltip(srcRow, columnLabels, [
        { displayName: "95% CI", value: `[${formatNum(study.ciLower95, 3)}, ${formatNum(study.ciUpper95, 3)}]` },
        { displayName: "Weight (FE)", value: `${formatNum(study.fixedWeightPct, 1)}%` },
        { displayName: "p-value", value: formatPValue(study.pValue) }
      ]),
      callbacks,
      theme,
      highContrast,
      baseOpacity: 0.92
    });
    panelGroup.appendChild(sq);

    if (showCols && rowH >= 10) {
      panelGroup.appendChild(
        elSvg(
          "text",
          {
            class: "ggbi-forest-study-label",
            x: panelRect.x + 4,
            y: cy + fontSize * 0.34,
            fill: theme.textPrimary,
            "font-family": theme.fontFamily,
            "font-size": fontSize
          },
          truncateLabel(study.label, 18)
        )
      );
      panelGroup.appendChild(
        elSvg(
          "text",
          {
            class: "ggbi-forest-ci-label",
            x: forestRect.x + forestRect.width + 8,
            y: cy + fontSize * 0.34,
            fill: theme.textSecondary,
            "font-family": theme.fontFamily,
            "font-size": fontSize
          },
          `${formatNum(study.effect, 2)} [${formatNum(study.ciLower95, 2)}, ${formatNum(study.ciUpper95, 2)}]`
        )
      );
      visibleLabelCount += 2;
    }
  });

  // Draw pooled diamonds (Fixed and DerSimonian-Laird Random Effects)
  const drawDiamond = (
    idx: number,
    label: string,
    est: { estimate: number; ciLower95: number; ciUpper95: number },
    fill: string,
    cls: string
  ): void => {
    const cy = yAt(idx);
    const xLo = xScale.scale(est.ciLower95);
    const xEst = xScale.scale(est.estimate);
    const xHi = xScale.scale(est.ciUpper95);
    const halfH = Math.max(4, Math.min(8, rowH * 0.34));
    const pts = [
      `${safeNum(xLo).toFixed(2)},${cy.toFixed(2)}`,
      `${safeNum(xEst).toFixed(2)},${(cy - halfH).toFixed(2)}`,
      `${safeNum(xHi).toFixed(2)},${cy.toFixed(2)}`,
      `${safeNum(xEst).toFixed(2)},${(cy + halfH).toFixed(2)}`
    ].join(" ");
    panelGroup.appendChild(elSvg("polygon", { class: cls, points: pts, fill, stroke: theme.textPrimary, "stroke-width": 0.9 }));

    if (showCols && rowH >= 10) {
      panelGroup.appendChild(
        elSvg(
          "text",
          { x: panelRect.x + 4, y: cy + fontSize * 0.34, fill: theme.textPrimary, "font-family": theme.fontFamily, "font-size": fontSize, "font-weight": "700" },
          label
        )
      );
      panelGroup.appendChild(
        elSvg(
          "text",
          { x: forestRect.x + forestRect.width + 8, y: cy + fontSize * 0.34, fill: theme.textPrimary, "font-family": theme.fontFamily, "font-size": fontSize, "font-weight": "700" },
          `${formatNum(est.estimate, 2)} [${formatNum(est.ciLower95, 2)}, ${formatNum(est.ciUpper95, 2)}]`
        )
      );
      visibleLabelCount += 2;
    }
  };

  drawDiamond(meta.studies.length, "Fixed Effect", meta.fixed, palette.warning, "ggbi-forest-diamond-fixed");
  drawDiamond(meta.studies.length + 1, "Random (DL)", meta.random, palette.alarm, "ggbi-forest-diamond-random");

  // Heterogeneity footer placed cleanly below X-axis ticks and title
  const h = meta.heterogeneity;
  const fullHetText = `Heterogeneity: I² = ${formatNum(h.iSquared, 1)}%, Q = ${formatNum(h.q, 2)} (${formatPEquation(h.qPValue)}), τ² = ${formatNum(h.tauSquared, 3)}`;
  const maxHetChars = Math.max(24, Math.floor((panelRect.width - 8) / 4.8));
  panelGroup.appendChild(
    elSvg(
      "text",
      {
        class: "ggbi-annotation ggbi-forest-heterogeneity",
        x: panelRect.x + 4,
        y: forestRect.y + forestRect.height + 42,
        fill: theme.textSecondary,
        "font-family": theme.fontFamily,
        "font-size": Math.max(8, Math.min(theme.fontSizeLabel - 0.5, panelRect.width < 260 ? 8 : 10)),
        "font-weight": "600"
      },
      truncateLabel(fullHetText, maxHetChars)
    )
  );
  visibleLabelCount++;

  return { renderMode: "svg", markCount: meta.studies.length + 2, visibleLabelCount };
}
