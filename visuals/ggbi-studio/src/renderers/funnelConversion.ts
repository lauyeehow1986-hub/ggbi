import { getDiscreteColor, type GGDataRow } from "@ggbi/core";
import {
  attachMarkInteractivity,
  buildRowTooltip,
  drawValueDataLabels,
  elSvg,
  formatNum,
  formatPbiValue,
  safeNum,
  sortCategoryEntries,
  truncateLabel
} from "./svgHelpers";
import type { PanelRenderContext, PanelRenderResult } from "./types";

interface StageItem<TSelectionId> {
  row: GGDataRow<TSelectionId>;
  stage: string;
  value: number;
}

export function renderFunnelConversion<TSelectionId>(
  ctx: PanelRenderContext<TSelectionId>
): PanelRenderResult {
  const { panelGroup, panelRect, rows, spec, theme, columnLabels, columnFormats, highContrast, callbacks, clipId } = ctx;

  // Panel background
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

  const rawStages: StageItem<TSelectionId>[] = rows
    .map((row) => {
      const value = typeof row.y === "number" && Number.isFinite(row.y) ? Math.max(0, row.y) : null;
      if (value === null) {
        return null;
      }
      const stage =
        row.x !== null && row.x !== undefined
          ? String(row.x)
          : row.label
            ? String(row.label)
            : `Stage ${row.rowIndex + 1}`;
      return { row, stage, value };
    })
    .filter((d): d is StageItem<TSelectionId> => d !== null);

  if (rawStages.length === 0) {
    return { renderMode: "svg", markCount: 0, visibleLabelCount: 0 };
  }

  const stages = sortCategoryEntries(
    rawStages,
    (s) => s.stage,
    (s) => s.value,
    spec.styling?.categorySort
  );
  const formatStageValue = (v: number): string =>
    columnFormats?.y ? formatPbiValue(v, columnFormats.y, 0) : formatNum(v, 0);

  const maxVal = Math.max(1e-9, ...stages.map((s) => s.value));
  const firstVal = Math.max(1e-9, stages[0].value);
  const gap = Math.min(8, panelRect.height * 0.03);
  const totalGaps = gap * Math.max(0, stages.length - 1);
  const usableH = Math.max(12, panelRect.height - totalGaps - 8);
  const usableW = Math.max(24, panelRect.width - 16);
  const stageH = usableH / stages.length;
  const centerX = panelRect.x + panelRect.width * 0.5;
  const rightColReserve = panelRect.width >= 260 ? Math.min(92, panelRect.width * 0.24) : 0;
  const maxBarW = Math.max(24, usableW - rightColReserve * 1.15);
  const funnelCenterX = rightColReserve > 0 ? panelRect.x + (panelRect.width - rightColReserve) * 0.5 : centerX;

  const clipped = elSvg("g", { class: "ggbi-marks", "clip-path": `url(#${clipId})` });
  const fontSize = panelRect.width < 260 ? Math.max(8, theme.fontSizeLabel - 1.5) : theme.fontSizeLabel;
  const dataLabelItems: Array<{ x: number; y: number; value: string; offsetY?: number }> = [];
  let visibleLabelCount = 0;

  for (let i = 0; i < stages.length; i++) {
    const s = stages[i];
    const next = i < stages.length - 1 ? stages[i + 1] : null;
    const prev = i > 0 ? stages[i - 1] : null;

    const topRatio = Math.max(0.08, s.value / maxVal);
    const botRatio = next ? Math.max(0.08, next.value / maxVal) : Math.max(0.08, topRatio * 0.85);
    const topW = maxBarW * topRatio;
    const botW = maxBarW * botRatio;
    const y0 = panelRect.y + 4 + i * (stageH + gap);
    const y1 = y0 + stageH;

    const points = [
      `${safeNum(funnelCenterX - topW * 0.5).toFixed(2)},${safeNum(y0).toFixed(2)}`,
      `${safeNum(funnelCenterX + topW * 0.5).toFixed(2)},${safeNum(y0).toFixed(2)}`,
      `${safeNum(funnelCenterX + botW * 0.5).toFixed(2)},${safeNum(y1).toFixed(2)}`,
      `${safeNum(funnelCenterX - botW * 0.5).toFixed(2)},${safeNum(y1).toFixed(2)}`
    ].join(" ");

    const fill = highContrast?.isHighContrast
      ? (i % 2 === 0 ? highContrast.foreground : (highContrast.hyperlink ?? highContrast.foreground))
      : getDiscreteColor(spec.palette, i, Math.max(stages.length, 2));

    const stagePct = prev && prev.value > 0 ? (s.value / prev.value) * 100 : 100;
    const overallPct = (s.value / firstVal) * 100;

    const poly = elSvg("polygon", {
      class: "ggbi-funnel-stage",
      points,
      fill,
      stroke: highContrast?.isHighContrast ? highContrast.background : theme.panelBackground,
      "stroke-width": 1.2
    });

    const tooltip = buildRowTooltip(s.row, columnLabels, [
      { displayName: "Stage-to-Stage", value: `${formatNum(stagePct, 1)}%` },
      { displayName: "Overall Conversion", value: `${formatNum(overallPct, 1)}%` }
    ]);

    attachMarkInteractivity(poly, {
      rowIndex: s.row.rowIndex,
      ariaLabel: `${s.stage}: ${formatStageValue(s.value)} (${formatNum(overallPct, 1)}% overall)`,
      selectionId: s.row.selectionId,
      tooltip,
      callbacks,
      theme,
      highContrast,
      baseOpacity: 0.92
    });
    clipped.appendChild(poly);

    // Centered stage name and value
    const midY = (y0 + y1) * 0.5;
    dataLabelItems.push({
      x: funnelCenterX,
      y: y0,
      value: `${formatStageValue(s.value)}`,
      offsetY: -2
    });
    if (stageH >= 14) {
      const labelStr = stageH >= 28 && panelRect.width >= 200
        ? `${truncateLabel(s.stage, 20)}: ${formatStageValue(s.value)}`
        : `${truncateLabel(s.stage, 12)} (${formatStageValue(s.value)})`;
      const txt = elSvg(
        "text",
        {
          class: "ggbi-funnel-stage-label",
          x: safeNum(funnelCenterX),
          y: safeNum(midY + fontSize * 0.34),
          fill: highContrast?.isHighContrast ? highContrast.background : "#FFFFFF",
          stroke: highContrast?.isHighContrast ? highContrast.foreground : "rgba(0,0,0,0.45)",
          "stroke-width": 2.5,
          "font-family": theme.fontFamily,
          "font-size": fontSize,
          "font-weight": "600",
          "text-anchor": "middle"
        },
        labelStr
      );
      txt.style.paintOrder = "stroke fill";
      txt.style.pointerEvents = "none";
      clipped.appendChild(txt);
      visibleLabelCount++;
    }

    // Side callouts for stage-to-stage and overall conversion %
    if (rightColReserve > 0 && stageH >= 14) {
      const calloutX = panelRect.x + panelRect.width - rightColReserve + 10;
      const calloutText = i === 0
        ? "100% base"
        : `${formatNum(stagePct, 1)}% step | ${formatNum(overallPct, 1)}%`;
      clipped.appendChild(
        elSvg(
          "text",
          {
            class: "ggbi-funnel-conversion-label",
            x: safeNum(calloutX),
            y: safeNum(midY + fontSize * 0.32),
            fill: theme.textSecondary,
            "font-family": theme.fontFamily,
            "font-size": Math.max(8, fontSize - 0.5),
            "font-weight": "500"
          },
          calloutText
        )
      );
      visibleLabelCount++;
    }
  }

  panelGroup.appendChild(clipped);
  if (spec.styling?.showDataLabels) {
    visibleLabelCount += drawValueDataLabels(
      panelGroup,
      dataLabelItems,
      panelRect,
      theme,
      spec.styling,
      highContrast
    );
  }
  return { renderMode: "svg", markCount: stages.length, visibleLabelCount };
}
