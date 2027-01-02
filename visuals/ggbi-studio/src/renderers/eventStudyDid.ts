import { createLinearScale } from "@ggbi/core";
import { computeEventStudyDid, type EventStudyInputRow } from "@ggbi/survey-econ";
import { renderRepelLabels, type RepelTextRequest } from "./repelOverlay";
import {
  attachMarkInteractivity,
  buildNumericTicks,
  createStyledYScale,
  drawAxesAndGrid,
  drawCustomReferenceLines,
  drawValueDataLabels,
  elSvg,
  extentOf,
  formatPEquation,
  formatRoleValue,
  getHighContrastSeriesColor,
  safeNum,
  toNumericX
} from "./svgHelpers";
import type { PanelRenderContext, PanelRenderResult } from "./types";

export function renderEventStudyDid<TSelectionId>(
  ctx: PanelRenderContext<TSelectionId>
): PanelRenderResult {
  const { panelGroup, panelRect, rows, spec, theme, columnLabels, columnFormats, highContrast, callbacks, clipId } = ctx;
  const refPeriod = spec.surveyEconV7?.didRefPeriod ?? -1;

  const input: EventStudyInputRow[] = [];
  for (const r of rows) {
    const t = toNumericX(r.x);
    const est = typeof r.y === "number" && Number.isFinite(r.y) ? r.y : null;
    if (t === null || est === null) continue;
    const se = typeof r.y2 === "number" && Number.isFinite(r.y2) && r.y2 >= 0 ? r.y2 : null;
    input.push({
      t,
      estimate: est,
      se,
      group: r.color !== null && r.color !== undefined ? String(r.color) : null
    });
  }

  const res = computeEventStudyDid(input, { refPeriod });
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
        "Bind X (Relative Time t), Y (Estimate), optional Y2 (SE)"
      )
    );
    return { renderMode: "svg", markCount: 0, visibleLabelCount: 0 };
  }

  const allT = res.points.map((p) => p.t);
  const allY = [0, ...res.points.flatMap((p) => [p.ciLower, p.ciUpper])];
  const xScale = createLinearScale(extentOf(allT, 0.06), [panelRect.x, panelRect.x + panelRect.width]);
  const yScale = createStyledYScale(extentOf(allY, 0.14), panelRect.y + panelRect.height, panelRect.y, spec.styling);

  drawAxesAndGrid(panelGroup, panelRect, theme, {
    xTicks: buildNumericTicks(xScale, panelRect.width, 0),
    yTicks: buildNumericTicks(yScale, panelRect.height, 2, columnFormats?.y),
    xTitle: ctx.panelCount === 1 ? (columnLabels.x ?? "Relative Time (t)") : undefined,
    yTitle: ctx.panelCount === 1 ? (columnLabels.y ?? "Event-Study Estimate (95% CI)") : undefined
  });

  const clipped = elSvg("g", { class: "ggbi-did-layer", "clip-path": `url(#${clipId})` });

  // Shaded post-treatment zone (t >= 0)
  const postStartX = Math.max(panelRect.x, xScale.scale(-0.5));
  if (postStartX < panelRect.x + panelRect.width) {
    clipped.appendChild(
      elSvg("rect", {
        x: safeNum(postStartX),
        y: safeNum(panelRect.y),
        width: safeNum(panelRect.x + panelRect.width - postStartX),
        height: safeNum(panelRect.height),
        fill: theme.isDark ? "rgba(56, 189, 248, 0.08)" : "rgba(2, 132, 199, 0.06)"
      })
    );
    clipped.appendChild(
      elSvg("line", {
        x1: safeNum(postStartX),
        y1: safeNum(panelRect.y),
        x2: safeNum(postStartX),
        y2: safeNum(panelRect.y + panelRect.height),
        stroke: highContrast?.isHighContrast ? highContrast.hyperlink ?? highContrast.foreground : "#0284c7",
        "stroke-width": 1.2,
        "stroke-dasharray": "5,3"
      })
    );
  }

  // Zero null horizontal line
  const zeroY = yScale.scale(0);
  clipped.appendChild(
    elSvg("line", {
      x1: safeNum(panelRect.x),
      y1: safeNum(zeroY),
      x2: safeNum(panelRect.x + panelRect.width),
      y2: safeNum(zeroY),
      stroke: highContrast?.isHighContrast ? highContrast.foreground : theme.textPrimary,
      "stroke-width": 1.1
    })
  );

  const groups = Array.from(new Set(res.points.map((p) => p.group)));
  let marks = 0;
  const dataLabelItems: Array<{ x: number; y: number; value: number }> = [];
  const labelRequests: RepelTextRequest[] = [];

  groups.forEach((g, gIdx) => {
    const gPts = res.points.filter((p) => p.group === g);
    const color = highContrast?.isHighContrast
      ? highContrast.foreground
      : getHighContrastSeriesColor(spec.palette, gIdx, groups.length, theme.isDark);
    const offsetPx = groups.length > 1 ? (gIdx - (groups.length - 1) * 0.5) * 6 : 0;

    gPts.forEach((pt) => {
      const px = xScale.scale(pt.t) + offsetPx;
      const py = yScale.scale(pt.estimate);
      const yLo = yScale.scale(pt.ciLower);
      const yHi = yScale.scale(pt.ciUpper);

      if (pt.se > 0) {
        clipped.appendChild(
          elSvg("line", {
            x1: safeNum(px),
            y1: safeNum(yLo),
            x2: safeNum(px),
            y2: safeNum(yHi),
            stroke: color,
            "stroke-width": pt.significant ? 2.2 : 1.5
          })
        );
        clipped.appendChild(
          elSvg("line", { x1: safeNum(px - 4), y1: safeNum(yLo), x2: safeNum(px + 4), y2: safeNum(yLo), stroke: color, "stroke-width": 1.5 })
        );
        clipped.appendChild(
          elSvg("line", { x1: safeNum(px - 4), y1: safeNum(yHi), x2: safeNum(px + 4), y2: safeNum(yHi), stroke: color, "stroke-width": 1.5 })
        );
      }

      const shape = pt.isReference
        ? elSvg("rect", {
            class: "ggbi-did-ref",
            x: safeNum(px - 4.5),
            y: safeNum(py - 4.5),
            width: 9,
            height: 9,
            fill: theme.panelBackground,
            stroke: color,
            "stroke-width": 2
          })
        : elSvg("circle", {
            class: "ggbi-did-pt",
            cx: safeNum(px),
            cy: safeNum(py),
            r: pt.significant ? 5 : 4,
            fill: pt.significant ? color : theme.panelBackground,
            stroke: color,
            "stroke-width": 1.8
          });

      const matchRow = rows.find((r) => toNumericX(r.x) === pt.t);
      attachMarkInteractivity(shape, {
        rowIndex: matchRow?.rowIndex ?? marks,
        ariaLabel: `t=${pt.t}: ${formatRoleValue("y", pt.estimate, 3, columnFormats?.y)} [${formatRoleValue("y", pt.ciLower, 3, columnFormats?.y)}, ${formatRoleValue("y", pt.ciUpper, 3, columnFormats?.y)}]`,
        selectionId: matchRow?.selectionId ?? rows[0].selectionId,
        tooltip: {
          items: [
            { displayName: "Relative Time", value: String(pt.t) },
            { displayName: "Estimate", value: formatRoleValue("y", pt.estimate, 3, columnFormats?.y) },
            { displayName: "SE", value: formatRoleValue("y", pt.se, 3, columnFormats?.y) },
            { displayName: "95% CI", value: `[${formatRoleValue("y", pt.ciLower, 3, columnFormats?.y)}, ${formatRoleValue("y", pt.ciUpper, 3, columnFormats?.y)}]` },
            { displayName: "Phase", value: pt.isReference ? "Reference (base)" : pt.isPost ? "Post-Treatment" : "Pre-Trend" }
          ],
          selectionId: matchRow?.selectionId ?? rows[0].selectionId
        },
        callbacks,
        theme,
        highContrast,
        baseOpacity: 1
      });
      clipped.appendChild(shape);
      dataLabelItems.push({ x: px, y: py, value: pt.estimate });
      const rawLbl = matchRow?.label !== null && matchRow?.label !== undefined ? String(matchRow.label).trim() : "";
      if (rawLbl !== "") {
        labelRequests.push({
          id: `did-${gIdx}-${pt.t}-${marks}`,
          text: rawLbl,
          anchorX: px,
          anchorY: py,
          pointRadius: pt.significant ? 5 : 4,
          priority: Math.abs(pt.estimate) + (pt.significant ? 10 : 0),
          color
        });
      }
      marks++;
    });
  });

  panelGroup.appendChild(clipped);

  const visibleLabelCount =
    labelRequests.length > 0
      ? renderRepelLabels(
          panelGroup,
          labelRequests,
          {
            left: panelRect.x + 2,
            top: panelRect.y + 2,
            right: panelRect.x + panelRect.width - 2,
            bottom: panelRect.y + panelRect.height - 2
          },
          spec,
          theme,
          labelRequests.map((lr) => ({ x: lr.anchorX, y: lr.anchorY, radius: lr.pointRadius ?? 4 })),
          { maxLabels: 40 }
        )
      : 0;

  drawValueDataLabels(panelGroup, dataLabelItems, panelRect, theme, spec.styling, highContrast);
  drawCustomReferenceLines(panelGroup, panelRect, theme, spec.styling, {
    xScale: (v) => xScale.scale(v),
    yScale: (v) => yScale.scale(v)
  }, highContrast);

  // Summary badge: Pre-trend Wald test & Post-ATT
  if (panelRect.width >= 260) {
    const preTxt = res.preTrendDf > 0
      ? `Pre-trend Wald: ${formatPEquation(res.preTrendPValue)} (${res.preTrendPass ? "Parallel ✓" : "Violation ⚠"})`
      : "Pre-trend: n/a";
    const attTxt = `Post ATT: ${formatRoleValue("y", res.postAtt, 3, columnFormats?.y)} (${formatPEquation(res.postAttPValue)})`;
    const badgeW = Math.min(panelRect.width - 16, 290);
    const bx = panelRect.x + 10;
    const by = panelRect.y + 8;
    const badge = elSvg("g", { class: "ggbi-did-badge" });
    badge.appendChild(
      elSvg("rect", {
        x: safeNum(bx),
        y: safeNum(by),
        width: safeNum(badgeW),
        height: 32,
        rx: 5,
        fill: theme.panelBackground,
        "fill-opacity": 0.92,
        stroke: res.preTrendPass ? "#009E73" : "#D55E00",
        "stroke-width": 1.2
      })
    );
    badge.appendChild(
      elSvg("text", { x: safeNum(bx + 8), y: safeNum(by + 13), fill: res.preTrendPass ? "#009E73" : "#D55E00", "font-family": theme.fontFamily, "font-size": 9.5, "font-weight": "700" }, preTxt)
    );
    badge.appendChild(
      elSvg("text", { x: safeNum(bx + 8), y: safeNum(by + 25), fill: theme.textPrimary, "font-family": theme.fontFamily, "font-size": 9.5, "font-weight": "600" }, attTxt)
    );
    panelGroup.appendChild(badge);
  }

  return { renderMode: "svg", markCount: marks, visibleLabelCount };
}
