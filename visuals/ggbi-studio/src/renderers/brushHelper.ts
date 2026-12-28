import type { GGPanelRect } from "@ggbi/core";
import { brushX, type D3BrushEvent } from "d3-brush";
import { select } from "d3-selection";
import { elSvg, getEventPoint, safeNum } from "./svgHelpers";
import type { RenderChartCallbacks } from "./types";

export interface HorizontalBrushItem<TSelectionId> {
  x: number;
  selectionId: TSelectionId;
}

/**
 * Attach a CSP-safe horizontal d3-brush (brushX) overlay for time-series and genomic tracks.
 * Only activates when interactions are permitted.
 */
export function attachHorizontalBrush<TSelectionId>(
  parentGroup: SVGGElement,
  panelRect: GGPanelRect,
  items: ReadonlyArray<HorizontalBrushItem<TSelectionId>>,
  callbacks: RenderChartCallbacks<TSelectionId>,
  enabled = true
): SVGGElement {
  const x0 = safeNum(panelRect.x);
  const y0 = safeNum(panelRect.y);
  const x1 = x0 + Math.max(1, safeNum(panelRect.width));
  const y1 = y0 + Math.max(1, safeNum(panelRect.height));

  const isActive = enabled && callbacks.allowInteractions !== false;
  const brushGroup = elSvg("g", {
    class: "ggbi-brush-x",
    "data-brush-active": isActive ? "true" : "false"
  });
  if (!isActive) {
    parentGroup.appendChild(brushGroup);
    return brushGroup;
  }

  brushGroup.addEventListener("click", (evt: Event) => {
    evt.stopPropagation();
  });
  parentGroup.appendChild(brushGroup);

  const brushBehavior = brushX<unknown>()
    .extent([
      [x0, y0],
      [x1, y1]
    ])
    .on("end", (event: D3BrushEvent<unknown>) => {
      const sourceEvt = event.sourceEvent as MouseEvent | KeyboardEvent | null | undefined;
      const multi = Boolean(
        sourceEvt && (sourceEvt.ctrlKey || sourceEvt.metaKey || sourceEvt.shiftKey)
      );
      const selection = event.selection as [number, number] | null;

      if (!selection) {
        if (sourceEvt && !multi) {
          callbacks.onClearSelection();
        }
        return;
      }

      const [bx0, bx1] = selection;
      const minX = Math.min(bx0, bx1);
      const maxX = Math.max(bx0, bx1);

      const enclosed: TSelectionId[] = [];
      const seen = new Set<TSelectionId>();
      for (let i = 0; i < items.length; i++) {
        const it = items[i];
        if (
          Number.isFinite(it.x) &&
          it.x >= minX &&
          it.x <= maxX &&
          !seen.has(it.selectionId)
        ) {
          seen.add(it.selectionId);
          enclosed.push(it.selectionId);
        }
      }

      if (enclosed.length === 0) {
        if (!multi) {
          callbacks.onClearSelection();
        }
        return;
      }

      if (callbacks.onSelectMany) {
        callbacks.onSelectMany(enclosed, multi);
      } else {
        callbacks.onSelect(enclosed[0], multi);
      }
    });

  select<SVGGElement, unknown>(brushGroup).call(brushBehavior);

  const selRect = brushGroup.querySelector(".selection");
  if (selRect) {
    selRect.setAttribute("fill", "#0072B2");
    selRect.setAttribute("fill-opacity", "0.14");
    selRect.setAttribute("stroke", "#0072B2");
    selRect.setAttribute("stroke-width", "1.2");
    selRect.setAttribute("stroke-dasharray", "4,2");
  }

  const overlayEl = brushGroup.querySelector(".overlay");
  if (overlayEl) {
    overlayEl.addEventListener("contextmenu", (evt: Event) => {
      evt.preventDefault();
      evt.stopPropagation();
      callbacks.onContextMenu(null, getEventPoint(evt));
    });
  }

  return brushGroup;
}
