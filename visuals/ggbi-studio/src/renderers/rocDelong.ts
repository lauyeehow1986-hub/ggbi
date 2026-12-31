import {
  computeFastDeLongRoc,
  computePrCurve,
  computeRocCurve
} from "@ggbi/clinical";
import {
  createLinearScale,
  getContinuousColor,
  getDiscreteColor,
  type GGDataRow
} from "@ggbi/core";
import { renderRepelLabels, type RepelTextRequest } from "./repelOverlay";
import {
  attachLegendSelection,
  attachMarkInteractivity,
  buildLinePath,
  buildNumericTicks,
  drawAxesAndGrid,
  elSvg,
  formatNum,
  formatPEquation,
  safeNum,
  toNumericX,
  truncateLabel
} from "./svgHelpers";
import type { PanelRenderContext, PanelRenderResult } from "./types";

const MODEL_DASHES: readonly string[] = ["", "7,4", "2,3", "9,3,2,3", "5,2,1,2"];

function parseBinaryLabel(raw: unknown): 0 | 1 | null {
  if (raw === null || raw === undefined) {
    return null;
  }
  if (typeof raw === "boolean") {
    return raw ? 1 : 0;
  }
  if (typeof raw === "number") {
    if (!Number.isFinite(raw)) {
      return null;
    }
    if (raw === 1 || raw === 0) {
      return raw;
    }
    return raw > 0 ? 1 : 0;
  }
  if (typeof raw === "string") {
    const norm = raw.trim().toLowerCase();
    if (norm === "1" || norm === "true" || norm === "case" || norm === "pos" || norm === "positive" || norm === "yes") {
      return 1;
    }
    if (norm === "0" || norm === "false" || norm === "control" || norm === "neg" || norm === "negative" || norm === "no") {
      return 0;
    }
  }
  return null;
}

function parseScore<TSelectionId>(row: GGDataRow<TSelectionId>): number | null {
  if (typeof row.y === "number" && Number.isFinite(row.y)) {
    return row.y;
  }
  return toNumericX(row.x);
}

function labelsMatch(a: Array<0 | 1>, b: Array<0 | 1>): boolean {
  if (a.length !== b.length) {
    return false;
  }
  for (let i = 0; i < a.length; i++) {
    if (a[i] !== b[i]) {
      return false;
    }
  }
  return true;
}

interface ModelGroup<TSelectionId> {
  name: string;
  labels: Array<0 | 1>;
  scores: number[];
  rows: GGDataRow<TSelectionId>[];
  hasBothClasses: boolean;
}

export function renderRocDelong<TSelectionId>(
  ctx: PanelRenderContext<TSelectionId>
): PanelRenderResult {
  const { panelGroup, panelRect, rows, spec, theme, columnLabels, highContrast, callbacks, clipId } = ctx;
  const clinical = spec.clinical;
  const isPrMode = clinical?.rocCurveMode === "pr";
  const showYouden = clinical?.showYoudenLabel !== false;
  const isCompact = panelRect.width < 260 || panelRect.height < 160;

  const grouped = new Map<string, { labels: Array<0 | 1>; scores: number[]; rows: GGDataRow<TSelectionId>[] }>();
  for (const row of rows) {
    const label = parseBinaryLabel(row.y2);
    const score = parseScore(row);
    if (label === null || score === null) {
      continue;
    }
    const modelName =
      row.color !== null && row.color !== undefined && String(row.color).trim() !== ""
        ? String(row.color).trim()
        : "Model 1";
    let bucket = grouped.get(modelName);
    if (!bucket) {
      bucket = { labels: [], scores: [], rows: [] };
      grouped.set(modelName, bucket);
    }
    bucket.labels.push(label);
    bucket.scores.push(score);
    bucket.rows.push(row);
  }

  const models: ModelGroup<TSelectionId>[] = [];
  grouped.forEach((bucket, name) => {
    let hasPos = false;
    let hasNeg = false;
    for (const lbl of bucket.labels) {
      if (lbl === 1) hasPos = true;
      else hasNeg = true;
      if (hasPos && hasNeg) break;
    }
    models.push({
      name,
      labels: bucket.labels,
      scores: bucket.scores,
      rows: bucket.rows,
      hasBothClasses: hasPos && hasNeg
    });
  });

  const validModels = models.filter((m) => m.hasBothClasses);
  const xScale = createLinearScale([0, 1], [panelRect.x, panelRect.x + panelRect.width]);
  const yScale = createLinearScale([0, 1], [panelRect.y + panelRect.height, panelRect.y]);

  const xTitle = isPrMode ? "Recall (Sensitivity)" : "1 - Specificity (FPR)";
  const yTitle = isPrMode ? "Precision (PPV)" : "Sensitivity (TPR)";

  drawAxesAndGrid(panelGroup, panelRect, theme, {
    xTicks: buildNumericTicks(xScale, panelRect.width, 2),
    yTicks: buildNumericTicks(yScale, panelRect.height, 2),
    xTitle: ctx.panelCount === 1 ? xTitle : undefined,
    yTitle: ctx.panelCount === 1 ? yTitle : undefined
  });

  if (validModels.length === 0) {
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
        "Bind binary outcome (Y2) and numeric score (Y)"
      )
    );
    return { renderMode: "svg", markCount: 0, visibleLabelCount: 0 };
  }

  const clipped = elSvg("g", { class: "ggbi-marks", "clip-path": `url(#${clipId})` });
  let markCount = 0;

  // Baseline reference line: diagonal chance (ROC) or horizontal prevalence (PR)
  if (!isPrMode) {
    clipped.appendChild(
      elSvg("line", {
        class: "ggbi-roc-chance",
        x1: xScale.scale(0),
        y1: yScale.scale(0),
        x2: xScale.scale(1),
        y2: yScale.scale(1),
        stroke: highContrast?.isHighContrast ? highContrast.foreground : theme.textMuted,
        "stroke-width": 1.1,
        "stroke-dasharray": "5,4",
        opacity: 0.75
      })
    );
  } else {
    const firstPr = computePrCurve(validModels[0].labels, validModels[0].scores);
    const baseline = Number.isFinite(firstPr.baseline) ? firstPr.baseline : 0;
    clipped.appendChild(
      elSvg("line", {
        class: "ggbi-pr-baseline",
        x1: xScale.scale(0),
        y1: yScale.scale(baseline),
        x2: xScale.scale(1),
        y2: yScale.scale(baseline),
        stroke: highContrast?.isHighContrast ? highContrast.foreground : theme.textMuted,
        "stroke-width": 1.1,
        "stroke-dasharray": "5,4",
        opacity: 0.75
      })
    );
  }

  // Compute correlated two-model DeLong comparison when leading 2 models share label vector
  const canCompare =
    validModels.length >= 2 && labelsMatch(validModels[0].labels, validModels[1].labels);
  const pairedComparison = canCompare
    ? computeFastDeLongRoc(validModels[0].labels, validModels[0].scores, validModels[1].scores)
    : null;

  const repelRequests: RepelTextRequest[] = [];
  const legendEntries: Array<{ name: string; color: string; dash: string; metricText: string; matchingIds: TSelectionId[] }> = [];

  validModels.forEach((model, idx) => {
    const hcPalette = highContrast?.isHighContrast
      ? [
          highContrast.foreground,
          highContrast.hyperlink ?? highContrast.foreground,
          highContrast.good ?? highContrast.foreground,
          highContrast.bad ?? highContrast.foreground
        ]
      : null;
    const isSequentialPalette =
      spec.palette === "viridis" ||
      spec.palette === "cividis" ||
      spec.palette === "inferno" ||
      spec.palette === "plasma";
    const strokeColor = hcPalette
      ? hcPalette[idx % hcPalette.length]
      : validModels.length === 2 && theme.name !== "dark" && isSequentialPalette
        ? getContinuousColor(spec.palette, idx === 0 ? 0.14 : 0.62)
        : getDiscreteColor(spec.palette, idx, Math.max(validModels.length, 2));
    const dash = MODEL_DASHES[idx % MODEL_DASHES.length];

    const deLong =
      pairedComparison && idx === 0
        ? pairedComparison.modelA
        : pairedComparison && idx === 1 && pairedComparison.modelB
          ? pairedComparison.modelB
          : computeFastDeLongRoc(model.labels, model.scores).modelA;

    if (isPrMode) {
      const pr = computePrCurve(model.labels, model.scores);
      const pts = pr.points.map((p) => ({
        x: xScale.scale(p.recall),
        y: yScale.scale(p.precision)
      }));
      const pathD = buildLinePath(pts);
      const prPath = elSvg("path", {
        class: "ggbi-pr-curve",
        d: pathD,
        fill: "none",
        stroke: strokeColor,
        "stroke-width": 2.1,
        "stroke-dasharray": dash || undefined,
        "data-model": model.name
      });
      if (model.rows[0]) {
        attachMarkInteractivity(prPath, {
          rowIndex: model.rows[0].rowIndex,
          ariaLabel: `${model.name} PR-AUC ${formatNum(pr.prAuc, 3)}`,
          selectionId: model.rows[0].selectionId,
          tooltip: {
            items: [
              { displayName: columnLabels.color ?? "Model", value: model.name },
              { displayName: "PR-AUC", value: formatNum(pr.prAuc, 3) },
              { displayName: "Baseline", value: formatNum(pr.baseline, 3) },
              { displayName: "Samples", value: String(model.labels.length) }
            ],
            selectionId: model.rows[0].selectionId
          },
          callbacks,
          theme,
          highContrast,
          baseOpacity: 0.95
        });
      }
      clipped.appendChild(prPath);
      markCount++;

      legendEntries.push({
        name: model.name,
        color: strokeColor,
        dash,
        metricText: `PR-AUC ${formatNum(pr.prAuc, 3)}`,
        matchingIds: model.rows.map((r) => r.selectionId)
      });
    } else {
      const roc = computeRocCurve(model.labels, model.scores);
      const pts = roc.points.map((p) => ({
        x: xScale.scale(p.fpr),
        y: yScale.scale(p.tpr)
      }));
      const pathD = buildLinePath(pts);
      const rocPath = elSvg("path", {
        class: "ggbi-roc-curve",
        d: pathD,
        fill: "none",
        stroke: strokeColor,
        "stroke-width": 2.1,
        "stroke-dasharray": dash || undefined,
        "data-model": model.name
      });
      if (model.rows[0]) {
        attachMarkInteractivity(rocPath, {
          rowIndex: model.rows[0].rowIndex,
          ariaLabel: `${model.name} AUC ${formatNum(deLong.auc, 3)} (95% CI ${formatNum(deLong.ciLower95, 3)}–${formatNum(deLong.ciUpper95, 3)})`,
          selectionId: model.rows[0].selectionId,
          tooltip: {
            items: [
              { displayName: columnLabels.color ?? "Model", value: model.name },
              { displayName: "AUC", value: formatNum(deLong.auc, 3) },
              { displayName: "95% CI", value: `${formatNum(deLong.ciLower95, 3)} – ${formatNum(deLong.ciUpper95, 3)}` },
              { displayName: "Youden J", value: formatNum(deLong.youdenOptimal.youdenJ, 3) },
              { displayName: "Optimal Threshold", value: formatNum(deLong.youdenOptimal.threshold, 3) }
            ],
            selectionId: model.rows[0].selectionId
          },
          callbacks,
          theme,
          highContrast,
          baseOpacity: 0.95
        });
      }
      clipped.appendChild(rocPath);
      markCount++;

      // Youden optimal diamond marker + ggrepel-ts callout
      if (showYouden && deLong.youdenOptimal) {
        const yFpr = Math.max(0, Math.min(1, 1 - deLong.youdenOptimal.specificity));
        const yTpr = Math.max(0, Math.min(1, deLong.youdenOptimal.sensitivity));
        const cx = xScale.scale(yFpr);
        const cy = yScale.scale(yTpr);
        const r = isCompact ? 3.5 : 4.8;
        const diamond = elSvg("polygon", {
          class: "ggbi-youden-marker",
          points: `${safeNum(cx).toFixed(2)},${safeNum(cy - r).toFixed(2)} ${safeNum(cx + r).toFixed(2)},${safeNum(cy).toFixed(2)} ${safeNum(cx).toFixed(2)},${safeNum(cy + r).toFixed(2)} ${safeNum(cx - r).toFixed(2)},${safeNum(cy).toFixed(2)}`,
          fill: theme.panelBackground,
          stroke: strokeColor,
          "stroke-width": 1.8
        });
        if (model.rows[0]) {
          attachMarkInteractivity(diamond, {
            rowIndex: model.rows[0].rowIndex,
            ariaLabel: `${model.name} Youden optimal threshold ${formatNum(deLong.youdenOptimal.threshold, 2)}, J ${formatNum(deLong.youdenOptimal.youdenJ, 2)}`,
            selectionId: model.rows[0].selectionId,
            tooltip: {
              items: [
                { displayName: "Youden Optimal", value: model.name },
                { displayName: "Threshold", value: formatNum(deLong.youdenOptimal.threshold, 3) },
                { displayName: "Youden J", value: formatNum(deLong.youdenOptimal.youdenJ, 3) },
                { displayName: "Sensitivity", value: formatNum(deLong.youdenOptimal.sensitivity, 3) },
                { displayName: "Specificity", value: formatNum(deLong.youdenOptimal.specificity, 3) }
              ],
              selectionId: model.rows[0].selectionId
            },
            callbacks,
            theme,
            highContrast,
            baseOpacity: 1
          });
        }
        clipped.appendChild(diamond);
        markCount++;

        repelRequests.push({
          id: `youden-${idx}-${model.name}`,
          text: `${truncateLabel(model.name, 10)}: thr=${formatNum(deLong.youdenOptimal.threshold, 2)}, J=${formatNum(deLong.youdenOptimal.youdenJ, 2)}`,
          anchorX: cx,
          anchorY: cy,
          pointRadius: r + 8,
          priority: 10 - idx,
          color: strokeColor,
          nudgeX: isCompact ? 16 : 30,
          nudgeY: isCompact ? 10 : 20
        });
      }

      legendEntries.push({
        name: model.name,
        color: strokeColor,
        dash,
        metricText: `AUC ${formatNum(deLong.auc, 3)} (${formatNum(deLong.ciLower95, 2)}–${formatNum(deLong.ciUpper95, 2)})`,
        matchingIds: model.rows.map((r) => r.selectionId)
      });
    }
  });

  panelGroup.appendChild(clipped);

  // Place Youden callouts via ggrepel-ts
  let visibleLabels = 0;
  if (!isPrMode && showYouden && repelRequests.length > 0 && panelRect.width >= 180 && panelRect.height >= 120) {
    visibleLabels = renderRepelLabels(
      panelGroup,
      repelRequests,
      {
        left: panelRect.x + 6,
        top: panelRect.y + 6,
        right: panelRect.x + panelRect.width - 6,
        bottom: panelRect.y + panelRect.height - 6
      },
      spec,
      theme,
      [],
      { fontSize: isCompact ? 8 : Math.max(9, theme.fontSizeLabel - 1), maxChars: isCompact ? 22 : 34 }
    );
  }

  // Legend positioned bottom-right (ROC) or top-right (PR)
  const legendFontSize = isCompact ? 8 : 9.5;
  const rowH = isCompact ? 12 : 14;
  const hasComparison = !isPrMode && Boolean(pairedComparison?.comparison);
  const totalLines = legendEntries.length + (hasComparison ? 1 : 0);
  const maxLegendW = Math.min(panelRect.width - 12, isCompact ? 185 : 310);
  const boxH = totalLines * rowH + 10;
  const lx = panelRect.x + panelRect.width - maxLegendW - 6;
  const ly = isPrMode ? panelRect.y + 6 : panelRect.y + panelRect.height - boxH - 6;

  if (panelRect.width >= 160 && panelRect.height >= 110) {
    const legendGroup = elSvg("g", { class: "ggbi-roc-legend" });
    legendGroup.appendChild(
      elSvg("rect", {
        x: lx,
        y: ly,
        width: maxLegendW,
        height: boxH,
        rx: 3,
        ry: 3,
        fill: theme.panelBackground,
        stroke: highContrast?.isHighContrast ? highContrast.foreground : theme.panelBorder,
        "stroke-width": 0.9,
        opacity: 0.92
      })
    );

    legendEntries.forEach((entry, idx) => {
      const cy = ly + 10 + idx * rowH;
      const itemG = elSvg("g", { class: "ggbi-roc-legend-item" });
      itemG.appendChild(
        elSvg("line", {
          x1: lx + 8,
          y1: cy,
          x2: lx + 24,
          y2: cy,
          stroke: entry.color,
          "stroke-width": 2,
          "stroke-dasharray": entry.dash || undefined
        })
      );
      const label = truncateLabel(`${entry.name}: ${entry.metricText}`, isCompact ? 30 : 48);
      itemG.appendChild(
        elSvg(
          "text",
          {
            x: lx + 29,
            y: cy + legendFontSize * 0.34,
            fill: highContrast?.isHighContrast ? highContrast.foreground : theme.textPrimary,
            "font-family": theme.fontFamily,
            "font-size": legendFontSize
          },
          label
        )
      );
      attachLegendSelection(itemG, entry.name, entry.matchingIds, callbacks);
      legendGroup.appendChild(itemG);
    });

    if (hasComparison && pairedComparison?.comparison) {
      const cmp = pairedComparison.comparison;
      const cmpY = ly + 10 + legendEntries.length * rowH;
      const cmpText = `DeLong ΔAUC = ${formatNum(cmp.aucDiff, 3)}, ${formatPEquation(cmp.twoSidedPValue)}`;
      legendGroup.appendChild(
        elSvg(
          "text",
          {
            class: "ggbi-delong-pvalue",
            x: lx + 8,
            y: cmpY + legendFontSize * 0.34,
            fill: highContrast?.isHighContrast
              ? (highContrast.hyperlink ?? highContrast.foreground)
              : theme.textSecondary,
            "font-family": theme.fontFamily,
            "font-size": legendFontSize,
            "font-weight": "600"
          },
          truncateLabel(cmpText, isCompact ? 32 : 52)
        )
      );
    }

    panelGroup.appendChild(legendGroup);
  }

  return { renderMode: "svg", markCount, visibleLabelCount: visibleLabels };
}
