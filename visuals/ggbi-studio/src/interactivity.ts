import type { HighContrastPalette } from "@ggbi/core";
import powerbi from "powerbi-visuals-api";

import ISelectionId = powerbi.extensibility.ISelectionId;
import ISelectionManager = powerbi.extensibility.ISelectionManager;
import ITooltipService = powerbi.extensibility.ITooltipService;
import IVisualHost = powerbi.extensibility.visual.IVisualHost;

const FILTER_ACTION_MERGE = 0 as powerbi.FilterAction;
const FILTER_ACTION_REMOVE = 1 as powerbi.FilterAction;

export interface CrossFilterPayload {
  target: { table: string; column: string };
  values: Array<string | number>;
}

export type CrossFilterResolver = (selectedIds: ISelectionId[]) => CrossFilterPayload | null;

export interface TooltipItem {
  displayName: string;
  value: string;
}

export interface TooltipPayload<TSelectionId = unknown> {
  items: TooltipItem[];
  selectionId?: TSelectionId;
}

export interface RenderChartCallbacks<TSelectionId = unknown> {
  onSelect: (selectionId: TSelectionId, multiSelect: boolean) => void;
  onSelectMany?: (selectionIds: TSelectionId[], multiSelect: boolean) => void;
  onClearSelection: () => void;
  onContextMenu: (selectionId: TSelectionId | null, point: { x: number; y: number }) => void;
  onTooltipShow: (payload: TooltipPayload<TSelectionId>, point: { x: number; y: number }) => void;
  onTooltipMove: (payload: TooltipPayload<TSelectionId>, point: { x: number; y: number }) => void;
  onTooltipHide: () => void;
  isSelected?: (selectionId: TSelectionId) => boolean;
  hasActiveSelection?: () => boolean;
}

function getSelectionKey(selectionId: ISelectionId): string | null {
  const candidate = selectionId as { getKey?: () => string };
  if (candidate && typeof candidate.getKey === "function") {
    const key = candidate.getKey();
    if (typeof key === "string" && key.length > 0) {
      return key;
    }
  }
  return null;
}

function selectionIdsEqual(a: ISelectionId, b: ISelectionId): boolean {
  if (a === b) {
    return true;
  }
  const keyA = getSelectionKey(a);
  const keyB = getSelectionKey(b);
  if (keyA !== null && keyB !== null) {
    return keyA === keyB;
  }
  const candidateA = a as { equals?: (other: ISelectionId) => boolean };
  if (candidateA && typeof candidateA.equals === "function") {
    return candidateA.equals(b);
  }
  return false;
}

export class InteractivityController {
  private readonly selectionManager: ISelectionManager;
  private readonly tooltipService?: ITooltipService;
  private readonly host?: IVisualHost;
  private crossFilterResolver?: CrossFilterResolver;
  private hasAppliedJsonFilter = false;
  private selectedIds: ISelectionId[] = [];
  private selectedKeys: Set<string> = new Set<string>();
  private selectionVersion = 0;

  constructor(
    selectionManager: ISelectionManager,
    tooltipService?: ITooltipService,
    host?: IVisualHost
  ) {
    this.selectionManager = selectionManager;
    this.tooltipService = tooltipService;
    this.host = host;
  }

  public setCrossFilterResolver(resolver: CrossFilterResolver): void {
    this.crossFilterResolver = resolver;
  }

  private syncCrossFilter(): void {
    if (!this.host || typeof this.host.applyJsonFilter !== "function") {
      return;
    }
    if (this.selectedIds.length === 0) {
      if (this.hasAppliedJsonFilter) {
        this.hasAppliedJsonFilter = false;
        this.host.applyJsonFilter(
          null as unknown as powerbi.IFilter,
          "general",
          "filter",
          FILTER_ACTION_REMOVE
        );
      }
      return;
    }
    const payload = this.crossFilterResolver?.(this.selectedIds);
    if (!payload || payload.values.length === 0) {
      if (this.hasAppliedJsonFilter) {
        this.hasAppliedJsonFilter = false;
        this.host.applyJsonFilter(
          null as unknown as powerbi.IFilter,
          "general",
          "filter",
          FILTER_ACTION_REMOVE
        );
      }
      return;
    }
    // Plain JSON IBasicFilter (zero extra runtime dependency, 100% CSP-safe).
    const basicFilter = {
      $schema: "https://powerbi.com/product/schema#basic",
      target: {
        table: payload.target.table,
        column: payload.target.column
      },
      operator: "In",
      values: payload.values.slice(0, 500),
      filterType: 1
    } as unknown as powerbi.IFilter;
    this.hasAppliedJsonFilter = true;
    this.host.applyJsonFilter(basicFilter, "general", "filter", FILTER_ACTION_MERGE);
  }

  public registerSelectionRestoreCallback(onSelectionChanged: () => void): void {
    if (typeof this.selectionManager.registerOnSelectCallback !== "function") {
      return;
    }
    this.selectionManager.registerOnSelectCallback((ids: ISelectionId[]) => {
      this.selectionVersion++;
      this.selectedIds = Array.isArray(ids) ? ids.slice() : [];
      this.rebuildKeyIndex();
      onSelectionChanged();
    });
  }

  public isSelected(selectionId: ISelectionId): boolean {
    if (this.selectedIds.length === 0) {
      return false;
    }
    const key = getSelectionKey(selectionId);
    if (key !== null && this.selectedKeys.has(key)) {
      return true;
    }
    for (let i = 0; i < this.selectedIds.length; i++) {
      if (selectionIdsEqual(this.selectedIds[i], selectionId)) {
        return true;
      }
    }
    return false;
  }

  public hasActiveSelection(): boolean {
    if (this.selectedIds.length > 0) {
      return true;
    }
    if (typeof this.selectionManager.hasSelection === "function") {
      return Boolean(this.selectionManager.hasSelection());
    }
    return false;
  }

  public select(
    selectionId: ISelectionId,
    multiSelect: boolean,
    onSelectionChanged: () => void
  ): void {
    const version = ++this.selectionVersion;
    // Optimistically update local selection state for crisp UI feedback.
    if (multiSelect) {
      if (this.isSelected(selectionId)) {
        this.selectedIds = this.selectedIds.filter((id) => !selectionIdsEqual(id, selectionId));
      } else {
        this.selectedIds = [...this.selectedIds, selectionId];
      }
    } else if (this.selectedIds.length === 1 && this.isSelected(selectionId)) {
      this.selectedIds = [];
    } else {
      this.selectedIds = [selectionId];
    }
    this.rebuildKeyIndex();
    this.syncCrossFilter();

    const promise =
      this.selectedIds.length === 0
        ? this.selectionManager.clear()
        : this.selectionManager.select(selectionId, multiSelect);
    if (promise && typeof promise.then === "function") {
      promise.then(
        (ids) => {
          if (version !== this.selectionVersion) {
            return;
          }
          if (Array.isArray(ids)) {
            this.selectedIds = ids.slice();
            this.rebuildKeyIndex();
          }
          onSelectionChanged();
        },
        () => {
          if (version !== this.selectionVersion) {
            return;
          }
          onSelectionChanged();
        }
      );
    } else {
      onSelectionChanged();
    }
  }

  public selectMany(
    selectionIds: ISelectionId[],
    multiSelect: boolean,
    onSelectionChanged: () => void
  ): void {
    const version = ++this.selectionVersion;
    if (selectionIds.length === 0) {
      this.clear(onSelectionChanged);
      return;
    }

    if (multiSelect) {
      const next = this.selectedIds.slice();
      for (const candidate of selectionIds) {
        const existsIdx = next.findIndex((existing) => selectionIdsEqual(existing, candidate));
        if (existsIdx >= 0) {
          next.splice(existsIdx, 1);
        } else {
          next.push(candidate);
        }
      }
      this.selectedIds = next;
    } else {
      const allAlreadySelected =
        this.selectedIds.length === selectionIds.length &&
        selectionIds.every((id) => this.isSelected(id));
      this.selectedIds = allAlreadySelected ? [] : selectionIds.slice();
    }
    this.rebuildKeyIndex();
    this.syncCrossFilter();

    const promise =
      this.selectedIds.length === 0
        ? this.selectionManager.clear()
        : this.selectionManager.select(selectionIds, multiSelect);
    if (promise && typeof promise.then === "function") {
      promise.then(
        (ids) => {
          if (version !== this.selectionVersion) {
            return;
          }
          if (Array.isArray(ids)) {
            this.selectedIds = ids.slice();
            this.rebuildKeyIndex();
          }
          onSelectionChanged();
        },
        () => {
          if (version !== this.selectionVersion) {
            return;
          }
          onSelectionChanged();
        }
      );
    } else {
      onSelectionChanged();
    }
  }

  public clear(onSelectionChanged: () => void): void {
    const version = ++this.selectionVersion;
    this.selectedIds = [];
    this.selectedKeys.clear();
    this.syncCrossFilter();
    const promise = this.selectionManager.clear();
    if (promise && typeof promise.then === "function") {
      promise.then(
        () => {
          if (version !== this.selectionVersion) {
            return;
          }
          onSelectionChanged();
        },
        () => {
          if (version !== this.selectionVersion) {
            return;
          }
          onSelectionChanged();
        }
      );
    } else {
      onSelectionChanged();
    }
  }

  public showContextMenu(
    selectionId: ISelectionId | null,
    point: { x: number; y: number }
  ): void {
    if (typeof this.selectionManager.showContextMenu !== "function") {
      return;
    }
    const targetId = (selectionId ?? {}) as ISelectionId;
    const promise = this.selectionManager.showContextMenu(targetId, {
      x: point.x,
      y: point.y
    });
    if (promise && typeof promise.then === "function") {
      promise.then(
        () => undefined,
        () => undefined
      );
    }
  }

  public showTooltip(
    payload: TooltipPayload<ISelectionId>,
    point: { x: number; y: number }
  ): void {
    if (!this.tooltipService) {
      return;
    }
    if (typeof this.tooltipService.enabled === "function" && !this.tooltipService.enabled()) {
      return;
    }
    this.tooltipService.show({
      coordinates: [point.x, point.y],
      isTouchEvent: false,
      dataItems: payload.items.map((item) => ({
        displayName: item.displayName,
        value: item.value
      })),
      identities: payload.selectionId ? [payload.selectionId] : []
    });
  }

  public moveTooltip(
    payload: TooltipPayload<ISelectionId>,
    point: { x: number; y: number }
  ): void {
    if (!this.tooltipService) {
      return;
    }
    if (typeof this.tooltipService.enabled === "function" && !this.tooltipService.enabled()) {
      return;
    }
    this.tooltipService.move({
      coordinates: [point.x, point.y],
      isTouchEvent: false,
      dataItems: payload.items.map((item) => ({
        displayName: item.displayName,
        value: item.value
      })),
      identities: payload.selectionId ? [payload.selectionId] : []
    });
  }

  public hideTooltip(): void {
    if (!this.tooltipService) {
      return;
    }
    this.tooltipService.hide({
      isTouchEvent: false,
      immediately: true
    });
  }

  /**
   * Attach keyboard navigation handlers to the visual root:
   * - Escape dismisses active tooltips (WCAG SC 1.4.13)
   * - Arrow keys move focus across focusable `.ggbi-mark` elements (WCAG SC 2.1.1)
   */
  public attachKeyboardNavigation(root: HTMLElement): () => void {
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key === "Escape") {
        this.hideTooltip();
        return;
      }

      const isForward = event.key === "ArrowRight" || event.key === "ArrowDown";
      const isBackward = event.key === "ArrowLeft" || event.key === "ArrowUp";
      if (!isForward && !isBackward) {
        return;
      }

      const target = event.target as HTMLElement | null;
      if (target && typeof target.closest === "function" && target.closest(".ggbi-a11y-table-wrap")) {
        return;
      }

      const marks = Array.from(root.querySelectorAll<HTMLElement | SVGElement>(".ggbi-mark")).filter(
        (el) => el.getAttribute("tabindex") !== "-1" && el.getAttribute("aria-disabled") !== "true"
      );
      if (marks.length === 0) {
        return;
      }

      const active = document.activeElement;
      const currentIndex = active
        ? marks.findIndex((el) => el === active)
        : -1;

      let nextIndex: number;
      if (currentIndex === -1) {
        nextIndex = isForward ? 0 : marks.length - 1;
      } else if (isForward) {
        nextIndex = (currentIndex + 1) % marks.length;
      } else {
        nextIndex = (currentIndex - 1 + marks.length) % marks.length;
      }

      event.preventDefault();
      const next = marks[nextIndex];
      if (next && typeof next.focus === "function") {
        next.focus();
      }
    };

    root.addEventListener("keydown", onKeyDown);
    return () => {
      root.removeEventListener("keydown", onKeyDown);
    };
  }

  public createRenderCallbacks(onSelectionChanged: () => void): RenderChartCallbacks<ISelectionId> {
    return {
      onSelect: (selectionId: ISelectionId, multiSelect: boolean) => {
        this.select(selectionId, multiSelect, onSelectionChanged);
      },
      onSelectMany: (selectionIds: ISelectionId[], multiSelect: boolean) => {
        this.selectMany(selectionIds, multiSelect, onSelectionChanged);
      },
      onClearSelection: () => {
        this.clear(onSelectionChanged);
      },
      onContextMenu: (selectionId: ISelectionId | null, point: { x: number; y: number }) => {
        this.showContextMenu(selectionId, point);
      },
      onTooltipShow: (payload: TooltipPayload<ISelectionId>, point: { x: number; y: number }) => {
        this.showTooltip(payload, point);
      },
      onTooltipMove: (payload: TooltipPayload<ISelectionId>, point: { x: number; y: number }) => {
        this.moveTooltip(payload, point);
      },
      onTooltipHide: () => {
        this.hideTooltip();
      },
      isSelected: (selectionId: ISelectionId) => this.isSelected(selectionId),
      hasActiveSelection: () => this.hasActiveSelection()
    };
  }

  public renderLandingPage(container: HTMLElement, highContrast?: HighContrastPalette): void {
    while (container.firstChild) {
      container.removeChild(container.firstChild);
    }

    const isHc = Boolean(highContrast?.isHighContrast);
    const panel = document.createElement("div");
    panel.className = "ggbi-landing";
    panel.setAttribute("role", "status");
    if (isHc && highContrast) {
      panel.style.backgroundColor = highContrast.background;
      panel.style.color = highContrast.foreground;
    }

    const title = document.createElement("h2");
    title.className = "ggbi-landing-title";
    title.textContent = "ggBI Studio";
    if (isHc && highContrast) {
      title.style.color = highContrast.hyperlink ?? highContrast.foreground;
    }

    const body = document.createElement("p");
    body.className = "ggbi-landing-body";
    body.textContent =
      "Drag fields into X, Y, Color, Size, or Repel Label to render pure-TypeScript Grammar-of-Graphics charts with ggrepel-ts labels.";
    if (isHc && highContrast) {
      body.style.color = highContrast.foreground;
    }

    panel.appendChild(title);
    panel.appendChild(body);
    container.appendChild(panel);
  }

  private rebuildKeyIndex(): void {
    this.selectedKeys.clear();
    for (let i = 0; i < this.selectedIds.length; i++) {
      const key = getSelectionKey(this.selectedIds[i]);
      if (key !== null) {
        this.selectedKeys.add(key);
      }
    }
  }
}
