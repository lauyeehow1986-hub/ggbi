import { computeDensityGrid2D, extractNumericPoints, type Point2D } from "@ggbi/analytics";
import { createLinearScale, getContinuousColor } from "@ggbi/core";
import { contours } from "d3-contour";
import { Delaunay } from "d3-delaunay";
import { hexbin } from "d3-hexbin";
import { attachBrushLasso } from "./brushLasso";
import {
  buildNumericTicks,
  drawAxesAndGrid,
  elSvg,
  formatNum,
  getEventPoint,
  safeNum
} from "./svgHelpers";
import type { PanelRenderContext, PanelRenderResult } from "./types";

function buildContourPath(
  coordinates: number[][][][],
  gridW: number,
  gridH: number,
  panelX: number,
  panelY: number,
  panelW: number,
  panelH: number
): string {
  const parts: string[] = [];
  for (const polygon of coordinates) {
    for (const ring of polygon) {
      if (ring.length === 0) continue;
      for (let i = 0; i < ring.length; i++) {
        const gx = ring[i][0];
        const gy = ring[i][1];
        const px = panelX + (gx / gridW) * panelW;
        // Invert Y so higher grid Y values sit at the top of the panel
        const py = panelY + (1 - gy / gridH) * panelH;
        parts.push(`${i === 0 ? "M" : "L"}${safeNum(px).toFixed(2)},${safeNum(py).toFixed(2)}`);
      }
      parts.push("Z");
    }
  }
  return parts.join(" ");
}

export function renderHexbinContour<TSelectionId>(
  ctx: PanelRenderContext<TSelectionId>
): PanelRenderResult {
  const { panelGroup, panelRect, rows, spec, theme, columnLabels, highContrast, callbacks, clipId } = ctx;
  const mode = spec.analytics?.densityMode ?? "hexbin";
  const enableBrush = spec.analytics?.enableBrushLasso !== false;
  const isHC = Boolean(highContrast?.isHighContrast);

  const points = extractNumericPoints(rows);
  if (points.length === 0) {
    drawAxesAndGrid(panelGroup, panelRect, theme, { xTicks: [], yTicks: [] });
    return { renderMode: "svg", markCount: 0, visibleLabelCount: 0 };
  }

  const gridW = 36;
  const gridH = 36;
  const density = computeDensityGrid2D(points, gridW, gridH);
  const xScale = createLinearScale(density.xDomain, [panelRect.x, panelRect.x + panelRect.width]);
  const yScale = createLinearScale(density.yDomain, [panelRect.y + panelRect.height, panelRect.y]);

  drawAxesAndGrid(panelGroup, panelRect, theme, {
    xTicks: buildNumericTicks(xScale, panelRect.width),
    yTicks: buildNumericTicks(yScale, panelRect.height),
    xTitle: ctx.panelCount === 1 ? (columnLabels.x ?? "X") : undefined,
    yTitle: ctx.panelCount === 1 ? (columnLabels.y ?? "Y") : undefined
  });

  const pxPoints: Array<{ px: number; py: number; pt: Point2D<TSelectionId> }> = points.map((pt) => ({
    px: xScale.scale(pt.x),
    py: yScale.scale(pt.y),
    pt
  }));

  // Optional brush lasso placed behind interactive marks
  if (enableBrush) {
    attachBrushLasso(
      panelGroup,
      panelRect,
      pxPoints.map((p) => ({ x: p.px, y: p.py, selectionId: p.pt.selectionId })),
      callbacks
    );
  }

  const clipped = elSvg("g", { class: "ggbi-density-layer", "clip-path": `url(#${clipId})` });
  let markCount = 0;

  // Hexbin layer
  if (mode === "hexbin" || mode === "both") {
    const radius = Math.max(8, Math.min(26, Math.min(panelRect.width, panelRect.height) / 16));
    const hb = hexbin<{ px: number; py: number; pt: Point2D<TSelectionId> }>()
      .x((d) => d.px)
      .y((d) => d.py)
      .radius(radius)
      .extent([
        [panelRect.x, panelRect.y],
        [panelRect.x + panelRect.width, panelRect.y + panelRect.height]
      ]);

    const bins = hb(pxPoints);
    const maxCount = bins.reduce((m, b) => Math.max(m, b.length), 1);
    const hexPath = hb.hexagon();
    const hexG = elSvg("g", { class: "ggbi-hexbin-cells" });

    for (const bin of bins) {
      const t = maxCount > 1 ? (bin.length - 1) / (maxCount - 1) : 1;
      const fill = isHC
        ? (highContrast?.foreground ?? "#ffffff")
        : getContinuousColor(spec.palette, Math.max(0.08, t));
      const binIds = bin.map((d) => d.pt.selectionId);
      const uniqueIds: TSelectionId[] = [];
      const seen = new Set<TSelectionId>();
      for (const id of binIds) {
        if (!seen.has(id)) {
          seen.add(id);
          uniqueIds.push(id);
        }
      }

      const path = elSvg("path", {
        class: "ggbi-hexbin-cell ggbi-mark",
        d: hexPath,
        transform: `translate(${safeNum(bin.x).toFixed(2)},${safeNum(bin.y).toFixed(2)})`,
        fill,
        "fill-opacity": mode === "both" ? 0.72 : isHC ? Math.max(0.25, t) : 0.9,
        stroke: isHC ? (highContrast?.background ?? "#000000") : theme.panelBackground,
        "stroke-width": 0.9,
        tabindex: "0",
        role: "graphics-symbol",
        "aria-label": `Hex bin: ${bin.length} points`
      });
      path.style.cursor = "pointer";

      const meanX = bin.reduce((s, d) => s + d.pt.x, 0) / bin.length;
      const meanY = bin.reduce((s, d) => s + d.pt.y, 0) / bin.length;
      const payload = {
        selectionId: uniqueIds[0],
        items: [
          { displayName: "Count", value: String(bin.length) },
          { displayName: "Share", value: `${((bin.length / points.length) * 100).toFixed(1)}%` },
          { displayName: columnLabels.x ?? "Mean X", value: formatNum(meanX, 2) },
          { displayName: columnLabels.y ?? "Mean Y", value: formatNum(meanY, 2) }
        ]
      };

      path.addEventListener("click", (evt: Event) => {
        evt.stopPropagation();
        const me = evt as MouseEvent;
        const multi = Boolean(me.ctrlKey || me.metaKey || me.shiftKey);
        if (callbacks.onSelectMany) {
          callbacks.onSelectMany(uniqueIds, multi);
        } else if (uniqueIds[0] !== undefined) {
          callbacks.onSelect(uniqueIds[0], multi);
        }
      });
      path.addEventListener("contextmenu", (evt: Event) => {
        evt.preventDefault();
        evt.stopPropagation();
        callbacks.onContextMenu(uniqueIds[0] ?? null, getEventPoint(evt));
      });
      path.addEventListener("pointerenter", (evt: Event) => {
        callbacks.onTooltipShow(payload, getEventPoint(evt));
      });
      path.addEventListener("pointermove", (evt: Event) => {
        callbacks.onTooltipMove(payload, getEventPoint(evt));
      });
      path.addEventListener("pointerleave", () => {
        callbacks.onTooltipHide();
      });

      hexG.appendChild(path);
      markCount++;
    }
    clipped.appendChild(hexG);
  }

  // 2D KDE contour layer
  if ((mode === "contour" || mode === "both") && density.maxDensity > 0) {
    const levels = 7;
    const thresholds: number[] = [];
    for (let i = 1; i <= levels; i++) {
      thresholds.push((i / (levels + 1)) * density.maxDensity);
    }
    const contourData = contours()
      .size([density.width, density.height])
      .thresholds(thresholds)(density.values);

    const contourG = elSvg("g", {
      class: "ggbi-contour-rings",
      "pointer-events": "none"
    });

    contourData.forEach((c, idx) => {
      const d = buildContourPath(
        c.coordinates,
        density.width,
        density.height,
        panelRect.x,
        panelRect.y,
        panelRect.width,
        panelRect.height
      );
      if (!d) return;
      const t = (idx + 1) / Math.max(1, contourData.length);
      const color = isHC
        ? (highContrast?.foreground ?? "#ffffff")
        : mode === "both"
          ? theme.textPrimary
          : getContinuousColor(spec.palette, t);

      contourG.appendChild(
        elSvg("path", {
          class: "ggbi-contour-ring",
          d,
          fill: mode === "contour" && !isHC ? color : "none",
          "fill-opacity": mode === "contour" && !isHC ? 0.16 : 0,
          stroke: color,
          "stroke-width": mode === "both" ? 1.15 : 1.35,
          "stroke-opacity": mode === "both" ? 0.78 : 0.9
        })
      );
      markCount++;
    });
    clipped.appendChild(contourG);
  }

  panelGroup.appendChild(clipped);

  // Delaunay nearest-point hover hit-testing
  if (pxPoints.length > 0 && (mode === "contour" || mode === "both")) {
    const delaunay = Delaunay.from(
      pxPoints,
      (d) => d.px,
      (d) => d.py
    );
    const handleHover = (evt: Event): void => {
      const me = evt as MouseEvent;
      const rect = panelGroup.ownerSVGElement?.getBoundingClientRect?.();
      const lx = rect ? me.clientX - rect.left : me.clientX;
      const ly = rect ? me.clientY - rect.top : me.clientY;
      const idx = delaunay.find(lx, ly);
      const hit = pxPoints[idx];
      if (!hit) return;
      callbacks.onTooltipMove(
        {
          selectionId: hit.pt.selectionId,
          items: [
            { displayName: "Nearest Point", value: hit.pt.label },
            { displayName: columnLabels.x ?? "X", value: formatNum(hit.pt.x, 3) },
            { displayName: columnLabels.y ?? "Y", value: formatNum(hit.pt.y, 3) }
          ]
        },
        getEventPoint(evt)
      );
    };

    const brushOverlay = panelGroup.querySelector(".ggbi-brush-lasso .overlay");
    if (brushOverlay) {
      brushOverlay.addEventListener("pointermove", handleHover);
      brushOverlay.addEventListener("pointerleave", () => {
        callbacks.onTooltipHide();
      });
    } else if (mode === "contour") {
      const overlay = elSvg("rect", {
        class: "ggbi-delaunay-overlay",
        x: safeNum(panelRect.x),
        y: safeNum(panelRect.y),
        width: Math.max(0, safeNum(panelRect.width)),
        height: Math.max(0, safeNum(panelRect.height)),
        fill: "transparent",
        "pointer-events": "all"
      });
      overlay.addEventListener("pointermove", handleHover);
      overlay.addEventListener("pointerleave", () => {
        callbacks.onTooltipHide();
      });
      panelGroup.appendChild(overlay);
    }
  }

  return { renderMode: "svg", markCount, visibleLabelCount: 0 };
}
