import { createBandScale, createLinearScale } from "@ggbi/core";
import { computeMultiModelCoefs, type CoefInputRow } from "@ggbi/survey-econ";
import {
  attachLegendSelection,
  attachMarkInteractivity,
  buildNumericTicks,
  drawAxesAndGrid,
  drawCustomReferenceLines,
  elSvg,
  extentOf,
  formatRoleValue,
  getHighContrastSeriesColor,
  safeNum,
  truncateLabel
} from "./svgHelpers";
import type { PanelRenderContext, PanelRenderResult } from "./types";

export function renderCoefMultiModel<TSelectionId>(
  ctx: PanelRenderContext<TSelectionId>
): PanelRenderResult {
  const { panelGroup, panelRect, rows, spec, theme, columnLabels, columnFormats, highContrast, callbacks, clipId } = ctx;
  const nullValue = spec.surveyEconV7?.coefNullValue ?? 0;
  const isCompact = panelRect.width < 320 || panelRect.height < 200;

  const input: CoefInputRow[] = [];
  for (const r of rows) {
    const term = r.x !== null && r.x !== undefined ? String(r.x).trim() : r.label ? String(r.label).trim() : "";
    const est = typeof r.y === "number" && Number.isFinite(r.y) ? r.y : null;
    const se =
      typeof r.y2 === "number" && Number.isFinite(r.y2) && r.y2 >= 0
        ? r.y2
        : typeof r.size === "number" && Number.isFinite(r.size) && r.size >= 0
          ? r.size
          : null;
    if (!term || est === null || se === null) continue;
    input.push({
      term,
      estimate: est,
      se,
      model: r.color !== null && r.color !== undefined ? String(r.color) : "Model 1"
    });
  }

  const res = computeMultiModelCoefs(input, { nullValue });
  if (res.points.length === 0) {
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
        "Bind X/Label (Term), Y (Estimate), Y2 (SE), Color (Model)"
      )
    );
    return { renderMode: "svg", markCount: 0, visibleLabelCount: 0 };
  }

  const leftPad = isCompact ? 58 : Math.min(155, Math.max(88, Math.floor(panelRect.width * 0.18)));
  const legendH = isCompact ? 0 : 22;
  const plotRect = {
    x: panelRect.x + leftPad,
    y: panelRect.y + legendH,
    width: Math.max(60, panelRect.width - leftPad - 16),
    height: Math.max(50, panelRect.height - legendH - 8)
  };

  const xScale = createLinearScale(
    extentOf([res.minX, res.maxX, nullValue], 0.1),
    [plotRect.x, plotRect.x + plotRect.width]
  );
  const yScale = createBandScale(res.terms, [plotRect.y, plotRect.y + plotRect.height], 0.25);

  drawAxesAndGrid(panelGroup, plotRect, theme, {
    xTicks: buildNumericTicks(xScale, plotRect.width, 2, columnFormats?.y),
    yTicks: res.terms.map((t) => ({
      pos: yScale.center(t),
      label: truncateLabel(t, isCompact ? 10 : 20)
    })),
    xTitle: ctx.panelCount === 1 ? `${columnLabels.y ?? "Coefficient"} (90% thick / 95% thin CI)` : undefined
  });

  // Legend
  if (!isCompact && res.models.length > 0) {
    const leg = elSvg("g", { class: "ggbi-coef-legend" });
    let lx = plotRect.x;
    const ly = panelRect.y + 10;
    res.models.forEach((m, idx) => {
      const color = highContrast?.isHighContrast
        ? highContrast.foreground
        : getHighContrastSeriesColor(spec.palette, idx, res.models.length, theme.isDark);
      const itemG = elSvg("g", { class: "ggbi-legend-item" });
      itemG.appendChild(elSvg("circle", { cx: safeNum(lx + 4), cy: safeNum(ly - 2), r: 4, fill: color }));
      const lbl = truncateLabel(m, 18);
      itemG.appendChild(elSvg("text", { x: safeNum(lx + 12), y: safeNum(ly + 1), fill: theme.textPrimary, "font-family": theme.fontFamily, "font-size": 9.5, "font-weight": "600" }, lbl));
      const matchingIds = rows.filter((r) => String(r.color ?? "Model 1").trim() === m).map((r) => r.selectionId);
      attachLegendSelection(itemG, m, matchingIds, callbacks);
      leg.appendChild(itemG);
      lx += lbl.length * 5.8 + 28;
    });
    panelGroup.appendChild(leg);
  }

  const clipped = elSvg("g", { class: "ggbi-coef-layer", "clip-path": `url(#${clipId})` });
  const nullX = xScale.scale(nullValue);
  clipped.appendChild(
    elSvg("line", {
      x1: safeNum(nullX),
      y1: safeNum(plotRect.y),
      x2: safeNum(nullX),
      y2: safeNum(plotRect.y + plotRect.height),
      stroke: highContrast?.isHighContrast ? highContrast.foreground : theme.textPrimary,
      "stroke-width": 1.3,
      "stroke-dasharray": "5,3"
    })
  );

  const stepPx = yScale.step();
  let marks = 0;

  res.points.forEach((pt) => {
    const mIdx = res.models.indexOf(pt.model);
    const color = highContrast?.isHighContrast
      ? highContrast.foreground
      : getHighContrastSeriesColor(spec.palette, mIdx, res.models.length, theme.isDark);
    const cy = yScale.center(pt.term) + pt.dodgeOffset * stepPx;
    const cx = xScale.scale(pt.estimate);

    // 95% thin CI
    clipped.appendChild(
      elSvg("line", {
        x1: safeNum(xScale.scale(pt.ci95Lower)),
        y1: safeNum(cy),
        x2: safeNum(xScale.scale(pt.ci95Upper)),
        y2: safeNum(cy),
        stroke: color,
        "stroke-width": 1.4
      })
    );
    // 90% thick CI
    clipped.appendChild(
      elSvg("line", {
        x1: safeNum(xScale.scale(pt.ci90Lower)),
        y1: safeNum(cy),
        x2: safeNum(xScale.scale(pt.ci90Upper)),
        y2: safeNum(cy),
        stroke: color,
        "stroke-width": 3.4,
        "stroke-linecap": "round"
      })
    );

    const marker = elSvg("circle", {
      class: "ggbi-coef-pt",
      cx: safeNum(cx),
      cy: safeNum(cy),
      r: pt.significant ? 4.8 : 4,
      fill: pt.significant ? color : theme.panelBackground,
      stroke: color,
      "stroke-width": 1.8
    });
    const matchRow = rows.find(
      (r) => String(r.x ?? r.label ?? "").trim() === pt.term && String(r.color ?? "Model 1").trim() === pt.model
    );
    attachMarkInteractivity(marker, {
      rowIndex: matchRow?.rowIndex ?? marks,
      ariaLabel: `${pt.term} (${pt.model}): ${formatRoleValue("y", pt.estimate, 3, columnFormats?.y)} [${formatRoleValue("y", pt.ci95Lower, 3, columnFormats?.y)}, ${formatRoleValue("y", pt.ci95Upper, 3, columnFormats?.y)}]`,
      selectionId: matchRow?.selectionId ?? rows[0].selectionId,
      tooltip: {
        items: [
          { displayName: "Term", value: pt.term },
          { displayName: "Model", value: pt.model },
          { displayName: "Estimate", value: formatRoleValue("y", pt.estimate, 3, columnFormats?.y) },
          { displayName: "SE", value: formatRoleValue("y", pt.se, 3, columnFormats?.y) },
          { displayName: "95% CI", value: `[${formatRoleValue("y", pt.ci95Lower, 3, columnFormats?.y)}, ${formatRoleValue("y", pt.ci95Upper, 3, columnFormats?.y)}]` },
          { displayName: `vs Null (${nullValue})`, value: pt.significant ? "Significant *" : "Not Sig." }
        ],
        selectionId: matchRow?.selectionId ?? rows[0].selectionId
      },
      callbacks,
      theme,
      highContrast,
      baseOpacity: 1
    });
    clipped.appendChild(marker);
    marks++;
  });

  panelGroup.appendChild(clipped);
  drawCustomReferenceLines(
    panelGroup,
    plotRect,
    theme,
    spec.styling,
    { xScale: (v) => xScale.scale(v) },
    highContrast
  );
  return { renderMode: "svg", markCount: marks, visibleLabelCount: res.terms.length };
}
