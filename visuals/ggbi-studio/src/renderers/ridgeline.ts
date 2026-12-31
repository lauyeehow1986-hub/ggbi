import { createBandScale, createLinearScale, getDiscreteColor, type GGDataRow } from "@ggbi/core";
import { computeKde, computeQuantiles } from "@ggbi/stats";
import {
  attachMarkInteractivity,
  buildNumericTicks,
  buildRowTooltip,
  drawAxesAndGrid,
  drawCustomReferenceLines,
  elSvg,
  extentOf,
  safeNum,
  sortCategoryEntries,
  toNumericX
} from "./svgHelpers";
import type { PanelRenderContext, PanelRenderResult } from "./types";

export function renderRidgeline<TSelectionId>(
  ctx: PanelRenderContext<TSelectionId>
): PanelRenderResult {
  const { panelGroup, panelRect, rows, spec, theme, columnLabels, columnFormats, highContrast, callbacks, clipId } = ctx;

  const grouped = new Map<string, GGDataRow<TSelectionId>[]>();
  const allVals: number[] = [];

  for (const r of rows) {
    const val = typeof r.y === "number" && Number.isFinite(r.y) ? r.y : toNumericX(r.y);
    if (val === null) {
      continue;
    }
    const key = r.x !== null && r.x !== undefined ? String(r.x) : "All";
    let list = grouped.get(key);
    if (!list) {
      list = [];
      grouped.set(key, list);
    }
    list.push(r);
    allVals.push(val);
  }

  const groups = sortCategoryEntries(
    Array.from(grouped.keys()),
    (g) => g,
    (g) => {
      const list = grouped.get(g) ?? [];
      if (list.length === 0) return 0;
      let sum = 0;
      for (const r of list) {
        sum += typeof r.y === "number" && Number.isFinite(r.y) ? r.y : 0;
      }
      return sum / list.length;
    },
    spec.styling?.categorySort
  );
  if (groups.length === 0 || allVals.length === 0) {
    drawAxesAndGrid(panelGroup, panelRect, theme, {
      xTitle: columnLabels.y ?? "Value",
      yTitle: columnLabels.x ?? "Group"
    });
    return { renderMode: "svg", markCount: 0, visibleLabelCount: 0 };
  }

  const overlapScale = 1.55;
  const estStep = (panelRect.height - 8) / Math.max(1, groups.length + overlapScale - 1);
  const topHeadroom = Math.min(panelRect.height * 0.42, Math.max(12, estStep * (overlapScale - 1) + 6));
  const xScale = createLinearScale(extentOf(allVals, 0.08), [panelRect.x, panelRect.x + panelRect.width]);
  const bandScale = createBandScale(groups, [panelRect.y + topHeadroom, panelRect.y + panelRect.height - 2], 0.08, 0.04);

  drawAxesAndGrid(panelGroup, panelRect, theme, {
    xTicks: buildNumericTicks(xScale, panelRect.width, 2, columnFormats?.x),
    yTicks: groups.map((g) => ({ pos: bandScale.scale(g) + bandScale.bandwidth(), label: g })),
    xTitle: ctx.panelCount === 1 ? (columnLabels.y ?? "Value") : undefined,
    yTitle: undefined,
    showYGrid: false
  });

  const clipped = elSvg("g", { class: "ggbi-marks", "clip-path": `url(#${clipId})` });
  const topBaselineY = bandScale.scale(groups[0]) + bandScale.bandwidth();
  const maxRidgeH = Math.max(12, Math.min(bandScale.step() * overlapScale, topBaselineY - (panelRect.y + 4)));
  let markCount = 0;

  // Draw from top to bottom so foreground ridges overlap naturally
  for (let gIdx = 0; gIdx < groups.length; gIdx++) {
    const groupName = groups[gIdx];
    const groupRows = grouped.get(groupName) ?? [];
    const values = groupRows.map((r) => (typeof r.y === "number" && Number.isFinite(r.y) ? r.y : 0));
    const baselineY = bandScale.scale(groupName) + bandScale.bandwidth();
    const fill = highContrast?.isHighContrast
      ? highContrast.background
      : getDiscreteColor(spec.palette, gIdx, Math.max(groups.length, 2));
    const stroke = highContrast?.isHighContrast ? highContrast.foreground : theme.textPrimary;

    if (values.length >= 2) {
      const kde = computeKde(values, { relMinHeight: 0.01, gridSize: 64 });
      const maxD = Math.max(1e-9, kde.maxDensity);
      if (kde.points.length > 0) {
        const parts: string[] = [];
        for (let i = 0; i < kde.points.length; i++) {
          const pt = kde.points[i];
          const px = xScale.scale(pt.x);
          const py = baselineY - (pt.density / maxD) * maxRidgeH;
          parts.push(`${i === 0 ? "M" : "L"}${safeNum(px).toFixed(2)},${safeNum(py).toFixed(2)}`);
        }
        const lastX = xScale.scale(kde.points[kde.points.length - 1].x);
        const firstX = xScale.scale(kde.points[0].x);
        parts.push(`L${safeNum(lastX).toFixed(2)},${safeNum(baselineY).toFixed(2)}`);
        parts.push(`L${safeNum(firstX).toFixed(2)},${safeNum(baselineY).toFixed(2)} Z`);

        const pathEl = elSvg("path", {
          class: "ggbi-ridge-area",
          d: parts.join(" "),
          fill,
          stroke,
          "stroke-width": 1.15
        });

        const firstRow = groupRows[0];
        attachMarkInteractivity(pathEl, {
          rowIndex: firstRow.rowIndex,
          ariaLabel: `${groupName} density (n=${values.length})`,
          selectionId: firstRow.selectionId,
          tooltip: buildRowTooltip(firstRow, columnLabels, [
            { displayName: "Group", value: groupName },
            { displayName: "n", value: String(values.length) }
          ]),
          callbacks,
          theme,
          highContrast,
          baseOpacity: highContrast?.isHighContrast ? 1 : 0.78
        });
        clipped.appendChild(pathEl);
        markCount++;

        // Q25 / Q50 / Q75 quantile ticks clipped to local density height
        const [q25, q50, q75] = computeQuantiles(values, [0.25, 0.5, 0.75]);
        const qs = [q25, q50, q75];
        for (let qi = 0; qi < qs.length; qi++) {
          const qv = qs[qi];
          const qx = xScale.scale(qv);
          // Find nearest KDE point for tick height
          let bestD = 0;
          let bestDist = Infinity;
          for (const pt of kde.points) {
            const dist = Math.abs(pt.x - qv);
            if (dist < bestDist) {
              bestDist = dist;
              bestD = pt.density;
            }
          }
          const qTop = baselineY - Math.max(4, (bestD / maxD) * maxRidgeH);
          clipped.appendChild(
            elSvg("line", {
              class: qi === 1 ? "ggbi-ridge-median" : "ggbi-ridge-quantile",
              x1: safeNum(qx),
              y1: safeNum(baselineY),
              x2: safeNum(qx),
              y2: safeNum(qTop),
              stroke,
              "stroke-width": qi === 1 ? 1.9 : 1,
              "stroke-dasharray": qi === 1 ? undefined : "2,2"
            })
          );
        }
      }
    } else if (values.length === 1) {
      const cx = xScale.scale(values[0]);
      const dot = elSvg("circle", {
        class: "ggbi-point",
        cx: safeNum(cx),
        cy: safeNum(baselineY - 4),
        r: 4,
        fill,
        stroke,
        "stroke-width": 1
      });
      attachMarkInteractivity(dot, {
        rowIndex: groupRows[0].rowIndex,
        ariaLabel: `${groupName}: ${values[0]}`,
        selectionId: groupRows[0].selectionId,
        tooltip: buildRowTooltip(groupRows[0], columnLabels),
        callbacks,
        theme,
        highContrast
      });
      clipped.appendChild(dot);
      markCount++;
    }
  }

  panelGroup.appendChild(clipped);
  drawCustomReferenceLines(
    panelGroup,
    panelRect,
    theme,
    spec.styling,
    { xScale: (v) => xScale.scale(v) },
    highContrast
  );
  return { renderMode: "svg", markCount, visibleLabelCount: 0 };
}
