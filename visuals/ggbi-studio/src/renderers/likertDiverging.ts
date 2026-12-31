import { createBandScale, createLinearScale } from "@ggbi/core";
import { computeLikertDiverging, type LikertInputRow } from "@ggbi/survey-econ";
import {
  attachLegendSelection,
  attachMarkInteractivity,
  buildNumericTicks,
  drawAxesAndGrid,
  elSvg,
  formatNum,
  safeNum,
  sortCategoryEntries,
  truncateLabel
} from "./svgHelpers";
import type { PanelRenderContext, PanelRenderResult } from "./types";

const DIVERGING_5 = ["#b2182b", "#ef8a62", "#cbd5e1", "#67a9cf", "#2166ac"];
const DIVERGING_7 = ["#b2182b", "#d6604d", "#f4a582", "#cbd5e1", "#92c5de", "#4393c3", "#2166ac"];

function getLikertColor(levelIndex: number, scaleSize: number, polarity: string, isDark: boolean): string {
  if (polarity === "neutral") {
    return isDark ? "#64748b" : "#cbd5e1";
  }
  if (scaleSize === 5) return DIVERGING_5[levelIndex] ?? "#64748b";
  if (scaleSize === 7) return DIVERGING_7[levelIndex] ?? "#64748b";
  if (scaleSize === 3) return [DIVERGING_5[0], DIVERGING_5[2], DIVERGING_5[4]][levelIndex] ?? "#64748b";
  const t = scaleSize > 1 ? levelIndex / (scaleSize - 1) : 0.5;
  if (t < 0.5) return DIVERGING_5[t < 0.25 ? 0 : 1];
  return DIVERGING_5[t > 0.75 ? 4 : 3];
}

export function renderLikertDiverging<TSelectionId>(
  ctx: PanelRenderContext<TSelectionId>
): PanelRenderResult {
  const { panelGroup, panelRect, rows, spec, theme, highContrast, callbacks, clipId } = ctx;
  const neutralSplit = spec.surveyEconV7?.likertNeutralSplit ?? true;
  const isCompact = panelRect.width < 320 || panelRect.height < 200;

  const input: LikertInputRow[] = [];
  for (const r of rows) {
    const item = r.x !== null && r.x !== undefined ? String(r.x).trim() : r.label ? String(r.label).trim() : "";
    const response = r.color !== null && r.color !== undefined ? r.color : "";
    if (!item || String(response).trim() === "") continue;
    const w = typeof r.y === "number" && Number.isFinite(r.y) && r.y >= 0 ? r.y : 1;
    input.push({ item, response: response as string | number, weight: w });
  }

  const result = computeLikertDiverging(input, { neutralSplit, sortByNet: true });
  if (result.items.length === 0) {
    panelGroup.appendChild(
      elSvg(
        "text",
        {
          x: safeNum(panelRect.x + panelRect.width * 0.5),
          y: safeNum(panelRect.y + panelRect.height * 0.5),
          fill: theme.textSecondary,
          "font-family": theme.fontFamily,
          "font-size": theme.fontSizeLabel,
          "text-anchor": "middle"
        },
        "Bind X (Item), Color (Response), optional Y (Count/Weight)"
      )
    );
    return { renderMode: "svg", markCount: 0, visibleLabelCount: 0 };
  }

  const labelPadLeft = isCompact ? 62 : Math.min(220, Math.max(110, Math.floor(panelRect.width * 0.22)));
  const netColW = isCompact ? 0 : 62;
  const legendH = isCompact ? 0 : 24;
  const maxItemChars = isCompact ? 10 : Math.max(24, Math.floor((labelPadLeft - 14) / 5.4));

  const plotRect = {
    x: panelRect.x + labelPadLeft,
    y: panelRect.y + legendH,
    width: Math.max(60, panelRect.width - labelPadLeft - netColW - 8),
    height: Math.max(50, panelRect.height - legendH - 6)
  };

  const sortedItems =
    spec.styling?.categorySort && spec.styling.categorySort !== "data"
      ? sortCategoryEntries(result.items, (it) => it.item, (it) => it.netAgreement, spec.styling.categorySort)
      : result.items;

  const xScale = createLinearScale(
    [result.minDiverging, result.maxDiverging],
    [plotRect.x, plotRect.x + plotRect.width]
  );
  const yScale = createBandScale(
    sortedItems.map((it) => it.item),
    [plotRect.y, plotRect.y + plotRect.height],
    0.26
  );

  const xTicks = buildNumericTicks(xScale, plotRect.width, 0).map((t) => ({
    ...t,
    label: `${t.label}%`
  }));
  drawAxesAndGrid(panelGroup, plotRect, theme, {
    xTicks,
    yTicks: sortedItems.map((it) => ({
      pos: yScale.center(it.item),
      label: truncateLabel(it.item, maxItemChars)
    })),
    xTitle: ctx.panelCount === 1 ? "% Respondents (Diverging from 0%)" : undefined
  });

  // Zero centerline
  const zeroX = xScale.scale(0);
  panelGroup.appendChild(
    elSvg("line", {
      x1: safeNum(zeroX),
      y1: safeNum(plotRect.y),
      x2: safeNum(zeroX),
      y2: safeNum(plotRect.y + plotRect.height),
      stroke: highContrast?.isHighContrast ? highContrast.foreground : theme.textPrimary,
      "stroke-width": 1.25,
      "stroke-dasharray": "4,2"
    })
  );

  // Legend row at top
  if (!isCompact) {
    const legGroup = elSvg("g", { class: "ggbi-likert-legend" });
    let lx = plotRect.x;
    const ly = panelRect.y + 10;
    result.levels.forEach((lvl, idx) => {
      const isOdd = result.scaleSize % 2 === 1 && result.scaleSize >= 3;
      const midIdx = Math.floor(result.scaleSize / 2);
      const polarity = isOdd && idx === midIdx ? "neutral" : idx < midIdx ? "negative" : "positive";
      const fill = highContrast?.isHighContrast
        ? (idx % 2 === 0 ? highContrast.foreground : highContrast.hyperlink ?? highContrast.foreground)
        : getLikertColor(idx, result.scaleSize, polarity, theme.isDark);
      const itemG = elSvg("g", { class: "ggbi-legend-item" });
      itemG.appendChild(
        elSvg("rect", {
          x: safeNum(lx),
          y: safeNum(ly - 8),
          width: 10,
          height: 10,
          rx: 2,
          fill,
          stroke: theme.gridMajor,
          "stroke-width": 0.5
        })
      );
      const lblTxt = truncateLabel(lvl, 24);
      itemG.appendChild(
        elSvg(
          "text",
          {
            x: safeNum(lx + 14),
            y: safeNum(ly + 1),
            fill: theme.textPrimary,
            "font-family": theme.fontFamily,
            "font-size": 10
          },
          lblTxt
        )
      );
      const matchingIds = rows
        .filter((r) => String(r.color ?? "").trim() === lvl)
        .map((r) => r.selectionId);
      attachLegendSelection(itemG, lvl, matchingIds, callbacks);
      legGroup.appendChild(itemG);
      lx += Math.min(175, lblTxt.length * 5.8 + 30);
    });
    panelGroup.appendChild(legGroup);
  }

  const clipped = elSvg("g", { class: "ggbi-likert-bars", "clip-path": `url(#${clipId})` });
  const bw = Math.max(4, yScale.bandwidth());
  let marks = 0;

  sortedItems.forEach((it) => {
    const by = yScale.scale(it.item);
    it.segments.forEach((seg) => {
      const px0 = xScale.scale(seg.x0);
      const px1 = xScale.scale(seg.x1);
      const rectW = Math.max(0.5, Math.abs(px1 - px0));
      const rectX = Math.min(px0, px1);
      const fill = highContrast?.isHighContrast
        ? (seg.polarity === "neutral" ? highContrast.background : seg.polarity === "positive" ? (highContrast.hyperlink ?? highContrast.foreground) : highContrast.foreground)
        : getLikertColor(seg.levelIndex, result.scaleSize, seg.polarity, theme.isDark);

      const bar = elSvg("rect", {
        class: "ggbi-likert-seg",
        x: safeNum(rectX),
        y: safeNum(by),
        width: safeNum(rectW),
        height: safeNum(bw),
        fill,
        stroke: theme.panelBackground,
        "stroke-width": 0.75
      });

      const matchRow = rows.find(
        (r) =>
          (String(r.x ?? r.label ?? "").trim() === it.item) &&
          String(r.color ?? "").trim() === seg.label
      );
      attachMarkInteractivity(bar, {
        rowIndex: matchRow?.rowIndex ?? marks,
        ariaLabel: `${it.item} - ${seg.label}: ${formatNum(seg.pct, 1)}%`,
        selectionId: (matchRow?.selectionId ?? rows[0].selectionId),
        tooltip: {
          items: [
            { displayName: "Item", value: it.item },
            { displayName: "Response", value: seg.label },
            { displayName: "Share", value: `${formatNum(seg.pct, 1)}%` },
            { displayName: "Count", value: formatNum(seg.count, 0) },
            { displayName: "Net Agree", value: `${it.netAgreement >= 0 ? "+" : ""}${formatNum(it.netAgreement, 1)}%` },
            { displayName: "Mean Score", value: formatNum(it.meanScore, 2) }
          ],
          selectionId: matchRow?.selectionId ?? rows[0].selectionId
        },
        callbacks,
        theme,
        highContrast,
        baseOpacity: 0.94
      });
      clipped.appendChild(bar);

      if (rectW >= 26 && bw >= 12) {
        const textFill =
          seg.polarity === "neutral" && !theme.isDark
            ? "#0f172a"
            : seg.levelIndex === 1 || seg.levelIndex === result.scaleSize - 2
              ? "#0f172a"
              : "#ffffff";
        clipped.appendChild(
          elSvg(
            "text",
            {
              x: safeNum(rectX + rectW * 0.5),
              y: safeNum(by + bw * 0.5 + 3.5),
              fill: highContrast?.isHighContrast ? highContrast.background : textFill,
              "font-family": theme.fontFamily,
              "font-size": 9,
              "font-weight": "600",
              "text-anchor": "middle",
              "pointer-events": "none"
            },
            `${Math.round(seg.pct)}%`
          )
        );
      }
      marks++;
    });

    if (!isCompact) {
      const netStr = `${it.netAgreement >= 0 ? "+" : ""}${Math.round(it.netAgreement)}%`;
      panelGroup.appendChild(
        elSvg(
          "text",
          {
            class: "ggbi-likert-net",
            x: safeNum(plotRect.x + plotRect.width + 10),
            y: safeNum(by + bw * 0.5 + 3.5),
            fill: it.netAgreement >= 0 ? "#0072B2" : "#B2182B",
            "font-family": theme.fontFamily,
            "font-size": 10,
            "font-weight": "700",
            "text-anchor": "start"
          },
          netStr
        )
      );
    }
  });

  if (!isCompact) {
    panelGroup.appendChild(
      elSvg(
        "text",
        {
          x: safeNum(plotRect.x + plotRect.width + 10),
          y: safeNum(plotRect.y - 6),
          fill: theme.textSecondary,
          "font-family": theme.fontFamily,
          "font-size": 9,
          "font-weight": "700"
        },
        "Net"
      )
    );
  }

  panelGroup.appendChild(clipped);
  return { renderMode: "svg", markCount: marks, visibleLabelCount: result.items.length };
}
