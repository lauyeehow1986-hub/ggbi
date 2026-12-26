import type { GGPanelRect, GGViewport } from "@ggbi/core";
import { elHtml, elSvg, getEventPoint } from "./svgHelpers";
import type { RenderChartCallbacks, TooltipPayload } from "./types";

export interface CanvasPointItem<TSelectionId = unknown> {
  x: number;
  y: number;
  r: number;
  fill: string;
  stroke?: string;
  opacity?: number;
  rowIndex: number;
  selectionId: TSelectionId;
  tooltip: TooltipPayload<TSelectionId>;
}

export interface CanvasRectItem<TSelectionId = unknown> {
  x: number;
  y: number;
  width: number;
  height: number;
  fill: string;
  rowIndex: number;
  selectionId: TSelectionId;
  tooltip: TooltipPayload<TSelectionId>;
}

export function mountCanvasLayer(
  container: HTMLElement,
  viewport: GGViewport,
  markCount: number
): HTMLCanvasElement {
  const width = Math.max(1, Math.round(viewport.width));
  const height = Math.max(1, Math.round(viewport.height));
  const dpr = typeof window !== "undefined" && Number.isFinite(window.devicePixelRatio)
    ? Math.max(1, Math.min(2, window.devicePixelRatio))
    : 1;

  const canvas = elHtml("canvas", {
    class: "ggbi-canvas",
    "data-render-mode": "canvas2d",
    "data-mark-count": String(markCount),
    width: String(Math.round(width * dpr)),
    height: String(Math.round(height * dpr))
  });
  canvas.style.position = "absolute";
  canvas.style.top = "0";
  canvas.style.left = "0";
  canvas.style.width = `${width}px`;
  canvas.style.height = `${height}px`;
  canvas.style.pointerEvents = "none";
  canvas.setAttribute("aria-hidden", "true");

  const ctx = canvas.getContext?.("2d") ?? null;
  if (ctx) {
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  // Place canvas behind the interactive SVG overlay
  if (container.firstChild) {
    container.insertBefore(canvas, container.firstChild);
  } else {
    container.appendChild(canvas);
  }
  return canvas;
}

export function drawCanvasPoints<TSelectionId>(
  ctx: CanvasRenderingContext2D | null,
  points: ReadonlyArray<CanvasPointItem<TSelectionId>>
): void {
  if (!ctx) {
    return;
  }
  for (let i = 0; i < points.length; i++) {
    const pt = points[i];
    if (!Number.isFinite(pt.x) || !Number.isFinite(pt.y) || !Number.isFinite(pt.r)) {
      continue;
    }
    ctx.save();
    ctx.globalAlpha = pt.opacity ?? 0.78;
    ctx.fillStyle = pt.fill;
    ctx.beginPath();
    ctx.arc(pt.x, pt.y, Math.max(1, pt.r), 0, Math.PI * 2);
    ctx.fill();
    if (pt.stroke) {
      ctx.strokeStyle = pt.stroke;
      ctx.lineWidth = 0.75;
      ctx.stroke();
    }
    ctx.restore();
  }
}

export function drawCanvasRects<TSelectionId>(
  ctx: CanvasRenderingContext2D | null,
  rects: ReadonlyArray<CanvasRectItem<TSelectionId>>
): void {
  if (!ctx) {
    return;
  }
  for (let i = 0; i < rects.length; i++) {
    const cell = rects[i];
    if (
      !Number.isFinite(cell.x) ||
      !Number.isFinite(cell.y) ||
      !Number.isFinite(cell.width) ||
      !Number.isFinite(cell.height)
    ) {
      continue;
    }
    ctx.fillStyle = cell.fill;
    ctx.fillRect(cell.x, cell.y, cell.width, cell.height);
  }
}

function getLocalSvgCoords(event: Event, overlay: SVGRectElement, rect: GGPanelRect): { x: number; y: number } {
  const me = event as MouseEvent | PointerEvent;
  const bounds = overlay.getBoundingClientRect?.();
  if (bounds && bounds.width > 0 && bounds.height > 0) {
    return {
      x: rect.x + ((me.clientX - bounds.left) / bounds.width) * rect.width,
      y: rect.y + ((me.clientY - bounds.top) / bounds.height) * rect.height
    };
  }
  return { x: rect.x + rect.width * 0.5, y: rect.y + rect.height * 0.5 };
}

export function attachCanvasPointHitOverlay<TSelectionId>(
  parent: SVGGElement,
  rect: GGPanelRect,
  points: ReadonlyArray<CanvasPointItem<TSelectionId>>,
  callbacks: RenderChartCallbacks<TSelectionId>,
  maxDistPx = 12
): void {
  const overlay = elSvg("rect", {
    class: "ggbi-canvas-hit-overlay",
    x: rect.x,
    y: rect.y,
    width: Math.max(0, rect.width),
    height: Math.max(0, rect.height),
    fill: "transparent"
  });

  const findNearest = (lx: number, ly: number): CanvasPointItem<TSelectionId> | null => {
    let best: CanvasPointItem<TSelectionId> | null = null;
    let bestDistSq = maxDistPx * maxDistPx;
    for (let i = 0; i < points.length; i++) {
      const p = points[i];
      const dx = p.x - lx;
      const dy = p.y - ly;
      const dSq = dx * dx + dy * dy;
      if (dSq <= bestDistSq) {
        bestDistSq = dSq;
        best = p;
      }
    }
    return best;
  };

  overlay.addEventListener("pointermove", (evt: Event) => {
    const local = getLocalSvgCoords(evt, overlay, rect);
    const hit = findNearest(local.x, local.y);
    if (hit) {
      callbacks.onTooltipMove(hit.tooltip, getEventPoint(evt));
    } else {
      callbacks.onTooltipHide();
    }
  });

  overlay.addEventListener("pointerleave", () => {
    callbacks.onTooltipHide();
  });

  overlay.addEventListener("click", (evt: Event) => {
    const local = getLocalSvgCoords(evt, overlay, rect);
    const hit = findNearest(local.x, local.y);
    if (hit) {
      evt.stopPropagation();
      const me = evt as MouseEvent;
      callbacks.onSelect(hit.selectionId, Boolean(me.ctrlKey || me.metaKey || me.shiftKey));
    }
  });

  overlay.addEventListener("contextmenu", (evt: Event) => {
    const local = getLocalSvgCoords(evt, overlay, rect);
    const hit = findNearest(local.x, local.y);
    if (hit) {
      evt.preventDefault();
      evt.stopPropagation();
      callbacks.onContextMenu(hit.selectionId, getEventPoint(evt));
    }
  });

  parent.appendChild(overlay);
}

export function attachCanvasRectHitOverlay<TSelectionId>(
  parent: SVGGElement,
  rect: GGPanelRect,
  cells: ReadonlyArray<CanvasRectItem<TSelectionId>>,
  callbacks: RenderChartCallbacks<TSelectionId>
): void {
  const overlay = elSvg("rect", {
    class: "ggbi-canvas-hit-overlay",
    x: rect.x,
    y: rect.y,
    width: Math.max(0, rect.width),
    height: Math.max(0, rect.height),
    fill: "transparent"
  });

  const findCell = (lx: number, ly: number): CanvasRectItem<TSelectionId> | null => {
    for (let i = 0; i < cells.length; i++) {
      const c = cells[i];
      if (lx >= c.x && lx <= c.x + c.width && ly >= c.y && ly <= c.y + c.height) {
        return c;
      }
    }
    return null;
  };

  overlay.addEventListener("pointermove", (evt: Event) => {
    const local = getLocalSvgCoords(evt, overlay, rect);
    const hit = findCell(local.x, local.y);
    if (hit) {
      callbacks.onTooltipMove(hit.tooltip, getEventPoint(evt));
    } else {
      callbacks.onTooltipHide();
    }
  });

  overlay.addEventListener("pointerleave", () => {
    callbacks.onTooltipHide();
  });

  overlay.addEventListener("click", (evt: Event) => {
    const local = getLocalSvgCoords(evt, overlay, rect);
    const hit = findCell(local.x, local.y);
    if (hit) {
      evt.stopPropagation();
      const me = evt as MouseEvent;
      callbacks.onSelect(hit.selectionId, Boolean(me.ctrlKey || me.metaKey || me.shiftKey));
    }
  });

  overlay.addEventListener("contextmenu", (evt: Event) => {
    const local = getLocalSvgCoords(evt, overlay, rect);
    const hit = findCell(local.x, local.y);
    if (hit) {
      evt.preventDefault();
      evt.stopPropagation();
      callbacks.onContextMenu(hit.selectionId, getEventPoint(evt));
    }
  });

  parent.appendChild(overlay);
}
