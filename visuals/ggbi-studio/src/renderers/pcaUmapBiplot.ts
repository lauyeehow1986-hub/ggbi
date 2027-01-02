import { computePcaBiplot, computeSeededUmap } from "@ggbi/analytics";
import { createLinearScale } from "@ggbi/core";
import { attachBrushLasso } from "./brushLasso";
import {
  attachCanvasPointHitOverlay,
  drawCanvasPoints,
  type CanvasPointItem
} from "./canvasLayer";
import { renderRepelLabels, type RepelTextRequest } from "./repelOverlay";
import {
  attachLegendSelection,
  attachMarkInteractivity,
  buildColorScaleFn,
  buildNumericTicks,
  drawAxesAndGrid,
  drawCustomReferenceLines,
  elSvg,
  extentOf,
  formatNum,
  safeNum,
  truncateLabel
} from "./svgHelpers";
import type { PanelRenderContext, PanelRenderResult } from "./types";

const GROUP_SHAPES = ["circle", "triangle", "square", "diamond", "inv-triangle"] as const;
type ShapeKind = (typeof GROUP_SHAPES)[number];

function createShapeElement(
  shape: ShapeKind,
  cx: number,
  cy: number,
  r: number,
  attrs: Record<string, string | number | boolean | null | undefined>
): SVGElement {
  switch (shape) {
    case "square":
      return elSvg("rect", {
        ...attrs,
        x: safeNum(cx - r),
        y: safeNum(cy - r),
        width: safeNum(r * 2),
        height: safeNum(r * 2)
      });
    case "triangle": {
      const h = r * 1.15;
      return elSvg("polygon", {
        ...attrs,
        points: `${safeNum(cx).toFixed(2)},${safeNum(cy - h).toFixed(2)} ${safeNum(cx - h).toFixed(2)},${safeNum(cy + h * 0.8).toFixed(2)} ${safeNum(cx + h).toFixed(2)},${safeNum(cy + h * 0.8).toFixed(2)}`
      });
    }
    case "inv-triangle": {
      const h = r * 1.15;
      return elSvg("polygon", {
        ...attrs,
        points: `${safeNum(cx).toFixed(2)},${safeNum(cy + h).toFixed(2)} ${safeNum(cx - h).toFixed(2)},${safeNum(cy - h * 0.8).toFixed(2)} ${safeNum(cx + h).toFixed(2)},${safeNum(cy - h * 0.8).toFixed(2)}`
      });
    }
    case "diamond": {
      const d = r * 1.25;
      return elSvg("polygon", {
        ...attrs,
        points: `${safeNum(cx).toFixed(2)},${safeNum(cy - d).toFixed(2)} ${safeNum(cx + d).toFixed(2)},${safeNum(cy).toFixed(2)} ${safeNum(cx).toFixed(2)},${safeNum(cy + d).toFixed(2)} ${safeNum(cx - d).toFixed(2)},${safeNum(cy).toFixed(2)}`
      });
    }
    case "circle":
    default:
      return elSvg("circle", {
        ...attrs,
        cx: safeNum(cx),
        cy: safeNum(cy),
        r: safeNum(r)
      });
  }
}

export function renderPcaUmapBiplot<TSelectionId>(
  ctx: PanelRenderContext<TSelectionId>
): PanelRenderResult {
  const { panelGroup, panelRect, rows, spec, theme, highContrast, callbacks, defs, clipId, panelId } = ctx;
  const method = spec.analytics?.projectionMethod ?? "pca";
  const showEllipses = spec.analytics?.showConfidenceEllipses !== false;
  const enableBrush = spec.analytics?.enableBrushLasso !== false;
  const isHC = Boolean(highContrast?.isHighContrast);

  const normalizedRows = rows.map((row) => {
    const hasLabel = row.label !== null && row.label !== undefined && String(row.label).trim() !== "";
    const y2Fallback =
      (row.y2 === null || row.y2 === undefined) &&
      row.y2Label !== null &&
      row.y2Label !== undefined &&
      String(row.y2Label).trim() !== ""
        ? String(row.y2Label).trim()
        : null;
    return !hasLabel && y2Fallback ? { ...row, label: y2Fallback } : row;
  });

  const proj =
    method === "umap"
      ? computeSeededUmap(normalizedRows, { seed: spec.repel.seed ?? 42 })
      : computePcaBiplot(normalizedRows, { scale: true });

  const xs = proj.samples.map((s) => s.pc1);
  const ys = proj.samples.map((s) => s.pc2);
  // Expand domain slightly to fit 95% confidence ellipses when shown
  if (showEllipses && proj.ellipses.length > 0) {
    for (const e of proj.ellipses) {
      xs.push(e.cx - e.rx * 0.6, e.cx + e.rx * 0.6);
      ys.push(e.cy - e.ry * 0.6, e.cy + e.ry * 0.6);
    }
  }

  const xDomain = extentOf(xs, 0.08);
  const rawYDomain = extentOf(ys, 0.08);
  const ySpan = Math.max(1e-6, rawYDomain[1] - rawYDomain[0]);
  const yDomain: [number, number] = [rawYDomain[0], rawYDomain[1] + ySpan * 0.1];
  const xScale = createLinearScale(xDomain, [panelRect.x, panelRect.x + panelRect.width]);
  const yScale = createLinearScale(yDomain, [panelRect.y + panelRect.height, panelRect.y]);

  const xTitle =
    method === "umap"
      ? "UMAP 1"
      : `PC1 (${(proj.varianceExplained[0] * 100).toFixed(1)}%)`;
  const yTitle =
    method === "umap"
      ? "UMAP 2"
      : `PC2 (${(proj.varianceExplained[1] * 100).toFixed(1)}%)`;

  drawAxesAndGrid(panelGroup, panelRect, theme, {
    xTicks: buildNumericTicks(xScale, panelRect.width),
    yTicks: buildNumericTicks(yScale, panelRect.height),
    xTitle: ctx.panelCount === 1 ? xTitle : undefined,
    yTitle: ctx.panelCount === 1 ? yTitle : undefined
  });

  if (proj.samples.length === 0) {
    return { renderMode: "svg", markCount: 0, visibleLabelCount: 0 };
  }

  // Zero reference lines
  const zx = xScale.scale(0);
  const zy = yScale.scale(0);
  if (zx >= panelRect.x && zx <= panelRect.x + panelRect.width) {
    panelGroup.appendChild(
      elSvg("line", {
        class: "ggbi-ref-zero",
        x1: safeNum(zx),
        y1: safeNum(panelRect.y),
        x2: safeNum(zx),
        y2: safeNum(panelRect.y + panelRect.height),
        stroke: theme.gridMajor,
        "stroke-width": 1,
        "stroke-dasharray": "3,3"
      })
    );
  }
  if (zy >= panelRect.y && zy <= panelRect.y + panelRect.height) {
    panelGroup.appendChild(
      elSvg("line", {
        class: "ggbi-ref-zero",
        x1: safeNum(panelRect.x),
        y1: safeNum(zy),
        x2: safeNum(panelRect.x + panelRect.width),
        y2: safeNum(zy),
        stroke: theme.gridMajor,
        "stroke-width": 1,
        "stroke-dasharray": "3,3"
      })
    );
  }

  const groupNames = Array.from(new Set(proj.samples.map((s) => s.group)));
  const colorScale = buildColorScaleFn(spec.palette, groupNames, theme, highContrast);
  const shapeByGroup = new Map<string, ShapeKind>();
  groupNames.forEach((g, idx) => {
    shapeByGroup.set(g, GROUP_SHAPES[idx % GROUP_SHAPES.length]);
  });

  const pxSamples = proj.samples.map((s, idx) => ({
    sample: s,
    rowIndex: idx,
    px: xScale.scale(s.pc1),
    py: yScale.scale(s.pc2),
    fill: colorScale.getColor(s.group),
    shape: shapeByGroup.get(s.group) ?? "circle"
  }));

  // 95% confidence ellipses behind brush & points
  if (showEllipses && proj.ellipses.length > 0) {
    const ellipseGroup = elSvg("g", {
      class: "ggbi-confidence-ellipses",
      "clip-path": `url(#${clipId})`,
      "pointer-events": "none"
    });
    const xPerUnit = Math.abs(panelRect.width / Math.max(1e-9, xDomain[1] - xDomain[0]));
    const yPerUnit = Math.abs(panelRect.height / Math.max(1e-9, yDomain[1] - yDomain[0]));

    for (const ell of proj.ellipses) {
      const ecx = xScale.scale(ell.cx);
      const ecy = yScale.scale(ell.cy);
      const rxPx = Math.max(2, ell.rx * xPerUnit);
      const ryPx = Math.max(2, ell.ry * yPerUnit);
      const angleDeg = -ell.angleRad * (180 / Math.PI);
      const stroke = isHC ? (highContrast?.foreground ?? theme.textPrimary) : colorScale.getColor(ell.group);

      ellipseGroup.appendChild(
        elSvg("ellipse", {
          class: "ggbi-confidence-ellipse",
          cx: safeNum(ecx),
          cy: safeNum(ecy),
          rx: safeNum(rxPx),
          ry: safeNum(ryPx),
          fill: isHC ? "none" : stroke,
          "fill-opacity": isHC ? 0 : 0.09,
          stroke,
          "stroke-width": isHC ? 1.6 : 1.4,
          "stroke-dasharray": isHC ? "5,3" : undefined,
          transform: `rotate(${safeNum(angleDeg).toFixed(2)} ${safeNum(ecx).toFixed(2)} ${safeNum(ecy).toFixed(2)})`,
          "data-group": ell.group
        })
      );
    }
    panelGroup.appendChild(ellipseGroup);
  }

  // Attach d3-brush lasso before foreground points
  if (enableBrush) {
    attachBrushLasso(
      panelGroup,
      panelRect,
      pxSamples.map((s) => ({ x: s.px, y: s.py, selectionId: s.sample.selectionId })),
      callbacks
    );
  }

  // Sample points (Hybrid Canvas2D when exceeding canvasThreshold)
  const marksGroup = elSvg("g", { class: "ggbi-marks", "clip-path": `url(#${clipId})` });
  const r = panelRect.width < 260 ? 3.5 : 4.5;
  const stroke = isHC ? (highContrast?.background ?? "#000") : theme.panelBackground;
  let renderMode: "svg" | "hybrid_canvas" = "svg";
  const c2d = pxSamples.length > ctx.canvasThreshold ? ctx.ensureCanvas(pxSamples.length) : null;

  if (c2d) {
    renderMode = "hybrid_canvas";
    const canvasItems: CanvasPointItem<TSelectionId>[] = pxSamples.map((item) => ({
      x: item.px,
      y: item.py,
      r: Math.max(1.8, r * 0.78),
      fill: item.fill,
      stroke,
      opacity: 0.78,
      rowIndex: item.rowIndex,
      selectionId: item.sample.selectionId,
      tooltip: {
        selectionId: item.sample.selectionId,
        items: [
          { displayName: "Sample", value: item.sample.label },
          { displayName: "Group", value: item.sample.group },
          { displayName: method === "umap" ? "UMAP 1" : "PC1", value: formatNum(item.sample.pc1, 3) },
          { displayName: method === "umap" ? "UMAP 2" : "PC2", value: formatNum(item.sample.pc2, 3) }
        ]
      }
    }));
    c2d.save();
    c2d.beginPath();
    c2d.rect(panelRect.x, panelRect.y, panelRect.width, panelRect.height);
    c2d.clip();
    drawCanvasPoints(c2d, canvasItems);
    c2d.restore();
    attachCanvasPointHitOverlay(marksGroup, panelRect, canvasItems, callbacks);
  } else {
    for (const item of pxSamples) {
      const shapeEl = createShapeElement(item.shape, item.px, item.py, r, {
        class: "ggbi-proj-point",
        fill: item.fill,
        stroke,
        "stroke-width": isHC ? 1.2 : 0.8
      });
      attachMarkInteractivity(shapeEl, {
        rowIndex: item.rowIndex,
        ariaLabel: `${item.sample.label} (${item.sample.group}): ${formatNum(item.sample.pc1, 2)}, ${formatNum(item.sample.pc2, 2)}`,
        selectionId: item.sample.selectionId,
        tooltip: {
          selectionId: item.sample.selectionId,
          items: [
            { displayName: "Sample", value: item.sample.label },
            { displayName: "Group", value: item.sample.group },
            { displayName: method === "umap" ? "UMAP 1" : "PC1", value: formatNum(item.sample.pc1, 3) },
            { displayName: method === "umap" ? "UMAP 2" : "PC2", value: formatNum(item.sample.pc2, 3) }
          ]
        },
        callbacks,
        theme,
        highContrast,
        baseOpacity: 0.9
      });
      marksGroup.appendChild(shapeEl);
    }
  }
  panelGroup.appendChild(marksGroup);

  drawCustomReferenceLines(
    panelGroup,
    panelRect,
    theme,
    spec.styling,
    { xScale: (v) => xScale.scale(v), yScale: (v) => yScale.scale(v) },
    highContrast
  );

  // PCA loading arrows + ggrepel-ts labels
  let visibleLabelCount = 0;
  if (method === "pca" && proj.loadings.length > 0 && panelRect.width >= 180) {
    const arrowColor = isHC ? (highContrast?.hyperlink ?? highContrast?.foreground ?? theme.textPrimary) : theme.textPrimary;
    const markerId = `ggbi-arrow-${panelId.replace(/[^a-zA-Z0-9_-]/g, "_")}`;
    const marker = elSvg("marker", {
      id: markerId,
      viewBox: "0 0 10 10",
      refX: 8,
      refY: 5,
      markerWidth: 6,
      markerHeight: 6,
      orient: "auto-start-reverse"
    });
    marker.appendChild(
      elSvg("path", {
        d: "M 0 1 L 10 5 L 0 9 z",
        fill: arrowColor
      })
    );
    defs.appendChild(marker);

    // Scale loadings to ~38% of plot half-span
    let maxLoad = 1e-6;
    for (const l of proj.loadings) {
      const m = Math.hypot(l.pc1, l.pc2);
      if (m > maxLoad) maxLoad = m;
    }
    const maxDataX = Math.max(Math.abs(xDomain[0]), Math.abs(xDomain[1]));
    const maxDataY = Math.max(Math.abs(yDomain[0]), Math.abs(yDomain[1]));
    const scaleL = (0.62 * Math.min(maxDataX, maxDataY)) / maxLoad;
    const ox = xScale.scale(0);
    const oy = yScale.scale(0);

    const arrowGroup = elSvg("g", { class: "ggbi-pca-loadings", "pointer-events": "none" });
    const labelRequests: RepelTextRequest[] = [];

    proj.loadings.slice(0, 14).forEach((l, idx) => {
      const tx = xScale.scale(l.pc1 * scaleL);
      const ty = yScale.scale(l.pc2 * scaleL);
      arrowGroup.appendChild(
        elSvg("line", {
          class: "ggbi-pca-loading-arrow",
          x1: safeNum(ox),
          y1: safeNum(oy),
          x2: safeNum(tx),
          y2: safeNum(ty),
          stroke: arrowColor,
          "stroke-width": 1.3,
          "marker-end": `url(#${markerId})`,
          opacity: 0.85
        })
      );
      labelRequests.push({
        id: `load-${idx}`,
        text: truncateLabel(l.name, 14),
        anchorX: tx,
        anchorY: ty,
        pointRadius: 4,
        priority: 2 + Math.hypot(l.pc1, l.pc2),
        color: arrowColor
      });
    });
    panelGroup.appendChild(arrowGroup);

    visibleLabelCount += renderRepelLabels(
      panelGroup,
      labelRequests,
      {
        left: panelRect.x + 2,
        top: panelRect.y + 2,
        right: panelRect.x + panelRect.width - 2,
        bottom: panelRect.y + panelRect.height - 2
      },
      spec,
      theme
    );
  }

  // Compact group legend (color + shape) inside semi-opaque pill so ellipses never bleed through
  if (groupNames.length > 1 && groupNames.length <= 6 && panelRect.width >= 300) {
    const legG = elSvg("g", { class: "ggbi-proj-legend" });
    const entries: Array<{ name: string; txt: string; fill: string; shape: ShapeKind; width: number }> = [];
    let totalW = 10;
    for (const g of groupNames) {
      const fill = colorScale.getColor(g);
      const shape = shapeByGroup.get(g) ?? "circle";
      const txt = truncateLabel(g, 12);
      const w = 18 + txt.length * 5.6;
      if (totalW + w > panelRect.width - 16) break;
      entries.push({ name: g, txt, fill, shape, width: w });
      totalW += w;
    }
    if (entries.length > 0) {
      legG.appendChild(
        elSvg("rect", {
          x: safeNum(panelRect.x + 6),
          y: safeNum(panelRect.y + 4),
          width: safeNum(totalW),
          height: 18,
          rx: 4,
          ry: 4,
          fill: theme.panelBackground,
          "fill-opacity": 0.9,
          stroke: isHC ? (highContrast?.foreground ?? "#ffffff") : theme.panelBorder,
          "stroke-width": 0.8
        })
      );
      let lx = panelRect.x + 15;
      const ly = panelRect.y + 16;
      for (const e of entries) {
        const itemG = elSvg("g", { class: "ggbi-legend-item" });
        itemG.appendChild(
          createShapeElement(e.shape, lx, ly - 3, 4, {
            fill: e.fill,
            stroke: theme.panelBackground,
            "stroke-width": 0.6
          })
        );
        itemG.appendChild(
          elSvg(
            "text",
            {
              x: safeNum(lx + 8),
              y: safeNum(ly),
              fill: theme.textPrimary,
              "font-family": theme.fontFamily,
              "font-size": 9.5
            },
            e.txt
          )
        );
        const matchingIds = proj.samples
          .filter((s) => s.group === e.name)
          .map((s) => s.selectionId);
        attachLegendSelection(itemG, e.name, matchingIds, callbacks);
        legG.appendChild(itemG);
        lx += e.width;
      }
      panelGroup.appendChild(legG);
    }
  }

  return {
    renderMode,
    markCount: pxSamples.length,
    visibleLabelCount
  };
}
