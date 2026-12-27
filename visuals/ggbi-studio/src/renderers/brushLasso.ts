import type { GGPanelRect } from "@ggbi/core";
import { brush, type D3BrushEvent } from "d3-brush";
import { select } from "d3-selection";
import { elSvg, getEventPoint, safeNum } from "./svgHelpers";
import type { RenderChartCallbacks } from "./types";

export interface BrushableItem<TSelectionId> {
  x: number;
  y: number;
  selectionId: TSelectionId;
}

/**
 * Attach a CSP-safe d3-brush rectangular lasso overlay to a panel.
 * Appends the brush group before foreground marks so direct point clicks
 * remain responsive while drags across empty panel space select enclosed items.
 */
export function attachBrushLasso<TSelectionId>(
  parentGroup: SVGGElement,
  panelRect: GGPanelRect,
  items: ReadonlyArray<BrushableItem<TSelectionId>>,
  callbacks: RenderChartCallbacks<TSelectionId>
): SVGGElement {
  const x0 = safeNum(panelRect.x);
  const y0 = safeNum(panelRect.y);
  const x1 = x0 + Math.max(1, safeNum(panelRect.width));
  const y1 = y0 + Math.max(1, safeNum(panelRect.height));

  const brushGroup = elSvg("g", {
    class: "ggbi-brush-lasso",
    "data-brush-active": callbacks.allowInteractions === false ? "false" : "true"
  });
  if (callbacks.allowInteractions === false) {
    parentGroup.appendChild(brushGroup);
    return brushGroup;
  }
  // d3-brush's own "end" handler calls onClearSelection() when !selection;
  // stop synthetic clicks from bubbling to root svg and clearing a fresh lasso.
  brushGroup.addEventListener("click", (evt: Event) => {
    evt.stopPropagation();
  });
  parentGroup.appendChild(brushGroup);

  const brushBehavior = brush<unknown>()
    .extent([
      [x0, y0],
      [x1, y1]
    ])
    .on("end", (event: D3BrushEvent<unknown>) => {
      const sourceEvt = event.sourceEvent as MouseEvent | KeyboardEvent | null | undefined;
      const multi = Boolean(
        sourceEvt && (sourceEvt.ctrlKey || sourceEvt.metaKey || sourceEvt.shiftKey)
      );
      const selection = event.selection as [[number, number], [number, number]] | null;

      if (!selection) {
        if (sourceEvt && !multi) {
          callbacks.onClearSelection();
        }
        return;
      }

      const [[bx0, by0], [bx1, by1]] = selection;
      const minX = Math.min(bx0, bx1);
      const maxX = Math.max(bx0, bx1);
      const minY = Math.min(by0, by1);
      const maxY = Math.max(by0, by1);

      const enclosed: TSelectionId[] = [];
      const seen = new Set<TSelectionId>();
      for (let i = 0; i < items.length; i++) {
        const it = items[i];
        if (
          Number.isFinite(it.x) &&
          Number.isFinite(it.y) &&
          it.x >= minX &&
          it.x <= maxX &&
          it.y >= minY &&
          it.y <= maxY &&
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
      } else if (enclosed.length === 1) {
        callbacks.onSelect(enclosed[0], multi);
      } else {
        callbacks.onSelect(enclosed[0], multi);
      }
    });

  select<SVGGElement, unknown>(brushGroup).call(brushBehavior);

  // Subtle styling on d3-brush selection rect without overriding high contrast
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
