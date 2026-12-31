import { createLinearScale } from "@ggbi/core";
import { computeBumpRankings, type BumpInputRow } from "@ggbi/survey-econ";
import {
  attachLegendSelection,
  attachMarkInteractivity,
  drawAxesAndGrid,
  drawCustomReferenceLines,
  drawValueDataLabels,
  elSvg,
  formatNum,
  getHighContrastSeriesColor,
  safeNum,
  truncateLabel
} from "./svgHelpers";
import type { PanelRenderContext, PanelRenderResult } from "./types";

export function renderBumpRankChart<TSelectionId>(
  ctx: PanelRenderContext<TSelectionId>
): PanelRenderResult {
  const { panelGroup, panelRect, rows, spec, theme, columnLabels, highContrast, callbacks } = ctx;
  const isCompact = panelRect.width < 320 || panelRect.height < 200;

  const input: BumpInputRow[] = [];
  for (const r of rows) {
    const entity = r.color !== null && r.color !== undefined
      ? String(r.color).trim()
      : r.label ? String(r.label).trim() : "";
    const period = r.x;
    const val = typeof r.y === "number" && Number.isFinite(r.y) ? r.y : null;
    if (!entity || period === null || period === undefined || val === null) continue;
    input.push({
      entity,
      period: period instanceof Date ? period.toISOString().slice(0, 10) : period,
      value: val
    });
  }

  const res = computeBumpRankings(input);
  if (res.series.length === 0 || res.periods.length === 0) {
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
        "Bind X (Period), Y (Metric), Color/Label (Entity)"
      )
    );
    return { renderMode: "svg", markCount: 0, visibleLabelCount: 0 };
  }

  const rightPad = isCompact ? 12 : 130;
  const leftPad = isCompact ? 8 : 26;
  const plotRect = {
    x: panelRect.x + leftPad,
    y: panelRect.y + 8,
    width: Math.max(60, panelRect.width - leftPad - rightPad),
    height: Math.max(50, panelRect.height - 16)
  };

  const xScale = createLinearScale(
    [0, Math.max(1, res.periods.length - 1)],
    [plotRect.x, plotRect.x + plotRect.width]
  );
  // Rank #1 at top
  const yScale = createLinearScale(
    [1, Math.max(2, res.maxRank)],
    [plotRect.y + 12, plotRect.y + plotRect.height - 12]
  );

  const yTicks = Array.from({ length: res.maxRank }, (_, i) => ({
    pos: yScale.scale(i + 1),
    label: `#${i + 1}`
  }));
  const xTicks = res.periods.map((p, idx) => ({
    pos: xScale.scale(idx),
    label: truncateLabel(p, 10)
  }));

  drawAxesAndGrid(panelGroup, plotRect, theme, {
    xTicks,
    yTicks,
    xTitle: ctx.panelCount === 1 ? (columnLabels.x ?? "Period") : undefined,
    showYGrid: true,
    showXGrid: false
  });

  let marks = 0;
  let labels = 0;
  const totalSeries = res.series.length;
  const dataLabelItems: Array<{ x: number; y: number; value: number }> = [];

  res.series.forEach((s, idx) => {
    const color = highContrast?.isHighContrast
      ? (idx === 0 ? (highContrast.hyperlink ?? highContrast.foreground) : highContrast.foreground)
      : getHighContrastSeriesColor(spec.palette, idx, totalSeries, theme.isDark);

    // Smooth cubic Bezier path between successive periods
    const coords = s.points.map((pt) => ({
      x: xScale.scale(pt.periodIndex),
      y: yScale.scale(pt.rank),
      pt
    }));

    if (coords.length >= 2) {
      let d = `M${safeNum(coords[0].x).toFixed(2)},${safeNum(coords[0].y).toFixed(2)}`;
      for (let i = 1; i < coords.length; i++) {
        const prev = coords[i - 1];
        const curr = coords[i];
        const cx = (prev.x + curr.x) * 0.5;
        d += ` C${cx.toFixed(2)},${prev.y.toFixed(2)} ${cx.toFixed(2)},${curr.y.toFixed(2)} ${curr.x.toFixed(2)},${curr.y.toFixed(2)}`;
      }
      panelGroup.appendChild(
        elSvg("path", {
          class: "ggbi-bump-ribbon",
          d,
          fill: "none",
          stroke: color,
          "stroke-width": isCompact ? 2 : 3.2,
          "stroke-opacity": 0.85,
          "stroke-linecap": "round"
        })
      );
    }

    coords.forEach((c) => {
      const matchRow = rows.find(
        (r) =>
          String(r.color ?? r.label ?? "").trim() === s.entity &&
          String(r.x instanceof Date ? r.x.toISOString().slice(0, 10) : r.x ?? "").trim() === c.pt.period
      );
      const circle = elSvg("circle", {
        class: "ggbi-bump-dot",
        cx: safeNum(c.x),
        cy: safeNum(c.y),
        r: isCompact ? 3.5 : 5,
        fill: color,
        stroke: theme.panelBackground,
        "stroke-width": 1.4
      });
      attachMarkInteractivity(circle, {
        rowIndex: matchRow?.rowIndex ?? marks,
        ariaLabel: `${s.entity} (${c.pt.period}): Rank #${c.pt.rank}`,
        selectionId: matchRow?.selectionId ?? rows[0].selectionId,
        tooltip: {
          items: [
            { displayName: "Entity", value: s.entity },
            { displayName: "Period", value: c.pt.period },
            { displayName: "Rank", value: `#${c.pt.rank}` },
            { displayName: columnLabels.y ?? "Value", value: formatNum(c.pt.value, 2) },
            {
              displayName: "Δ Rank",
              value: s.rankDelta > 0 ? `▲ +${s.rankDelta}` : s.rankDelta < 0 ? `▼ ${s.rankDelta}` : "— 0"
            }
          ],
          selectionId: matchRow?.selectionId ?? rows[0].selectionId
        },
        callbacks,
        theme,
        highContrast,
        baseOpacity: 1
      });
      panelGroup.appendChild(circle);
      dataLabelItems.push({ x: c.x, y: c.y, value: c.pt.value });
      marks++;
    });

    if (!isCompact) {
      const last = coords[coords.length - 1];
      const deltaStr = s.rankDelta > 0 ? ` ▲${s.rankDelta}` : s.rankDelta < 0 ? ` ▼${Math.abs(s.rankDelta)}` : "";
      const labelEl = elSvg(
        "text",
        {
          class: "ggbi-bump-label",
          x: safeNum(last.x + 10),
          y: safeNum(last.y + 3.5),
          fill: theme.textPrimary,
          "font-family": theme.fontFamily,
          "font-size": 10.5,
          "font-weight": "600"
        },
        `${truncateLabel(s.entity, 14)}${deltaStr}`
      );
      const matchingIds = rows
        .filter((r) => String(r.color ?? r.label ?? "").trim() === s.entity)
        .map((r) => r.selectionId);
      attachLegendSelection(labelEl, s.entity, matchingIds, callbacks);
      panelGroup.appendChild(labelEl);
      labels++;
    }
  });

  drawValueDataLabels(panelGroup, dataLabelItems, plotRect, theme, spec.styling, highContrast);
  drawCustomReferenceLines(
    panelGroup,
    plotRect,
    theme,
    spec.styling,
    { xScale: (v) => xScale.scale(v), yScale: (v) => yScale.scale(v) },
    highContrast
  );

  return { renderMode: "svg", markCount: marks, visibleLabelCount: labels };
}
