import { computeParallelCoordinates, type ParallelCoordsInputRow } from "@ggbi/analytics";
import { createLinearScale } from "@ggbi/core";
import {
  attachLegendSelection,
  attachMarkInteractivity,
  buildLinePath,
  elSvg,
  formatNum,
  getHighContrastSeriesColor,
  safeNum,
  truncateLabel
} from "./svgHelpers";
import type { PanelRenderContext, PanelRenderResult } from "./types";

export function renderParallelCoords<TSelectionId>(
  ctx: PanelRenderContext<TSelectionId>
): PanelRenderResult {
  const { panelGroup, panelRect, rows, spec, theme, highContrast, callbacks, clipId } = ctx;
  const isCompact = panelRect.width < 320 || panelRect.height < 200;

  const resolveObsId = (r: (typeof rows)[number]): string => {
    if (r.label !== null && r.label !== undefined && String(r.label).trim() !== "") {
      return String(r.label).trim();
    }
    if (
      (r.y2 === null || r.y2 === undefined) &&
      r.y2Label !== null &&
      r.y2Label !== undefined &&
      String(r.y2Label).trim() !== ""
    ) {
      return String(r.y2Label).trim();
    }
    return String(r.rowIndex);
  };

  const input: ParallelCoordsInputRow[] = [];
  for (const r of rows) {
    const dim = r.x !== null && r.x !== undefined ? String(r.x).trim() : "";
    const val = typeof r.y === "number" && Number.isFinite(r.y) ? r.y : null;
    const obsId = resolveObsId(r);
    if (!dim || val === null) continue;
    input.push({
      obsId,
      dimension: dim,
      value: val,
      group: r.color !== null && r.color !== undefined ? String(r.color) : "All"
    });
  }

  const res = computeParallelCoordinates(input);
  if (res.axes.length < 2 || res.lines.length === 0) {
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
        "Bind X (Dimension), Y (Value), Label (Obs ID), optional Color (Group)"
      )
    );
    return { renderMode: "svg", markCount: 0, visibleLabelCount: 0 };
  }

  const legendH = isCompact ? 0 : 22;
  const topPad = legendH + 22;
  const bottomPad = 18;
  const sidePad = isCompact ? 24 : 44;
  const plotRect = {
    x: panelRect.x + sidePad,
    y: panelRect.y + topPad,
    width: Math.max(60, panelRect.width - sidePad * 2),
    height: Math.max(40, panelRect.height - topPad - bottomPad)
  };

  const xScale = createLinearScale(
    [0, Math.max(1, res.axes.length - 1)],
    [plotRect.x, plotRect.x + plotRect.width]
  );

  // Legend
  if (!isCompact && res.groups.length > 0) {
    const leg = elSvg("g", { class: "ggbi-pcoord-legend" });
    let lx = plotRect.x;
    const ly = panelRect.y + 10;
    res.groups.forEach((g, idx) => {
      const color = highContrast?.isHighContrast
        ? highContrast.foreground
        : getHighContrastSeriesColor(spec.palette, idx, res.groups.length, theme.isDark);
      const itemG = elSvg("g", { class: "ggbi-legend-item" });
      itemG.appendChild(elSvg("line", { x1: safeNum(lx), y1: safeNum(ly - 2), x2: safeNum(lx + 14), y2: safeNum(ly - 2), stroke: color, "stroke-width": 2.5 }));
      const lbl = truncateLabel(g, 16);
      itemG.appendChild(elSvg("text", { x: safeNum(lx + 18), y: safeNum(ly + 1), fill: theme.textPrimary, "font-family": theme.fontFamily, "font-size": 9.5, "font-weight": "600" }, lbl));
      const matchingIds = rows.filter((r) => String(r.color ?? "All").trim() === g).map((r) => r.selectionId);
      attachLegendSelection(itemG, g, matchingIds, callbacks);
      leg.appendChild(itemG);
      lx += lbl.length * 5.8 + 32;
    });
    panelGroup.appendChild(leg);
  }

  // Hybrid Canvas2D fallback when observation point count exceeds threshold
  const totalPts = res.lines.reduce((acc, l) => acc + l.normalizedValues.length, 0);
  const useCanvas = totalPts > ctx.canvasThreshold || rows.length > ctx.canvasThreshold;
  let renderMode: "svg" | "hybrid_canvas" = "svg";
  const clipped = elSvg("g", { class: "ggbi-pcoord-lines", "clip-path": `url(#${clipId})` });

  let drewCanvas = false;
  if (useCanvas) {
    const c2d = ctx.ensureCanvas(totalPts);
    if (c2d) {
      drewCanvas = true;
      renderMode = "hybrid_canvas";
      c2d.save();
      c2d.beginPath();
      c2d.rect(plotRect.x, plotRect.y, plotRect.width, plotRect.height);
      c2d.clip();
      c2d.lineWidth = 1;
      c2d.globalAlpha = highContrast?.isHighContrast ? 0.5 : 0.28;
      res.lines.forEach((line) => {
        const gIdx = res.groups.indexOf(line.group);
        c2d.strokeStyle = highContrast?.isHighContrast
          ? highContrast.foreground
          : getHighContrastSeriesColor(spec.palette, gIdx, res.groups.length, theme.isDark);
        c2d.beginPath();
        let started = false;
        line.normalizedValues.forEach((nv, i) => {
          if (nv === null) return;
          const px = xScale.scale(i);
          const py = plotRect.y + plotRect.height * (1 - nv);
          if (!started) {
            c2d.moveTo(px, py);
            started = true;
          } else {
            c2d.lineTo(px, py);
          }
        });
        c2d.stroke();
      });
      c2d.restore();
    }
  }
  if (!drewCanvas) {
    const lineOpacity = res.lines.length > 80 ? 0.28 : 0.48;
    res.lines.forEach((line, lIdx) => {
      const gIdx = res.groups.indexOf(line.group);
      const color = highContrast?.isHighContrast
        ? highContrast.foreground
        : getHighContrastSeriesColor(spec.palette, gIdx, res.groups.length, theme.isDark);
      const pts: Array<{ x: number; y: number }> = [];
      line.normalizedValues.forEach((nv, i) => {
        if (nv === null) return;
        pts.push({
          x: xScale.scale(i),
          y: plotRect.y + plotRect.height * (1 - nv)
        });
      });
      if (pts.length < 2) return;
      const path = elSvg("path", {
        class: "ggbi-pcoord-line",
        d: buildLinePath(pts),
        fill: "none",
        stroke: color,
        "stroke-width": 1.35
      });
      const matchRow = rows.find((r) => resolveObsId(r) === line.obsId);
      attachMarkInteractivity(path, {
        rowIndex: matchRow?.rowIndex ?? lIdx,
        ariaLabel: `${line.obsId} (${line.group})`,
        selectionId: matchRow?.selectionId ?? rows[0].selectionId,
        tooltip: {
          items: [
            { displayName: "Observation", value: line.obsId },
            { displayName: "Group", value: line.group },
            ...res.axes.map((ax, i) => ({
              displayName: ax.dimension,
              value: line.rawValues[i] !== null ? formatNum(line.rawValues[i], 2) : "—"
            }))
          ],
          selectionId: matchRow?.selectionId ?? rows[0].selectionId
        },
        callbacks,
        theme,
        highContrast,
        baseOpacity: lineOpacity
      });
      clipped.appendChild(path);
    });
  }

  // Group median bold polylines
  res.groupMedians.forEach((gm, gIdx) => {
    const color = highContrast?.isHighContrast
      ? highContrast.foreground
      : getHighContrastSeriesColor(spec.palette, gIdx, res.groups.length, theme.isDark);
    const pts: Array<{ x: number; y: number }> = [];
    gm.normalizedMedians.forEach((nv, i) => {
      if (nv === null) return;
      pts.push({ x: xScale.scale(i), y: plotRect.y + plotRect.height * (1 - nv) });
    });
    if (pts.length >= 2) {
      clipped.appendChild(
        elSvg("path", {
          class: "ggbi-pcoord-median",
          d: buildLinePath(pts),
          fill: "none",
          stroke: color,
          "stroke-width": 2.8,
          "stroke-opacity": 0.96,
          "pointer-events": "none"
        })
      );
    }
  });

  panelGroup.appendChild(clipped);

  // Vertical normalized axes + min/max tick labels
  res.axes.forEach((ax, i) => {
    const px = xScale.scale(i);
    panelGroup.appendChild(
      elSvg("line", {
        x1: safeNum(px),
        y1: safeNum(plotRect.y),
        x2: safeNum(px),
        y2: safeNum(plotRect.y + plotRect.height),
        stroke: theme.textPrimary,
        "stroke-width": 1.3
      })
    );
    panelGroup.appendChild(
      elSvg(
        "text",
        {
          x: safeNum(px),
          y: safeNum(plotRect.y - 8),
          fill: theme.textPrimary,
          "font-family": theme.fontFamily,
          "font-size": isCompact ? 8.5 : 10,
          "font-weight": "700",
          "text-anchor": "middle"
        },
        truncateLabel(ax.dimension, isCompact ? 10 : 18)
      )
    );
    panelGroup.appendChild(
      elSvg(
        "text",
        {
          x: safeNum(px + 4),
          y: safeNum(plotRect.y + 8),
          fill: theme.textSecondary,
          stroke: theme.panelBackground,
          "stroke-width": 2.6,
          "paint-order": "stroke",
          "font-family": theme.fontFamily,
          "font-size": 9,
          "font-weight": "600"
        },
        formatNum(ax.max, 1)
      )
    );
    panelGroup.appendChild(
      elSvg(
        "text",
        {
          x: safeNum(px + 4),
          y: safeNum(plotRect.y + plotRect.height - 2),
          fill: theme.textSecondary,
          stroke: theme.panelBackground,
          "stroke-width": 2.6,
          "paint-order": "stroke",
          "font-family": theme.fontFamily,
          "font-size": 9,
          "font-weight": "600"
        },
        formatNum(ax.min, 1)
      )
    );
  });

  return { renderMode, markCount: res.lines.length, visibleLabelCount: res.axes.length };
}
