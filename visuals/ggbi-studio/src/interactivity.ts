import type { GGPreset, HighContrastPalette } from "@ggbi/core";
import powerbi from "powerbi-visuals-api";

import ISelectionId = powerbi.extensibility.ISelectionId;
import ISelectionManager = powerbi.extensibility.ISelectionManager;
import ITooltipService = powerbi.extensibility.ITooltipService;
import IVisualHost = powerbi.extensibility.visual.IVisualHost;

const FILTER_ACTION_MERGE = 0 as powerbi.FilterAction;
const FILTER_ACTION_REMOVE = 1 as powerbi.FilterAction;

const PRESET_FIELD_HINTS: Record<GGPreset, string> = {
  scatter_repel: "X (numeric), Y (numeric), optional Color, Size, Repel Label, Label Priority.",
  funnel_spiegelhalter: "Y (numerator / events), Y2 (denominator / expected), optional Repel Label.",
  funnel_conversion: "X (stage), Y (count), optional Color.",
  heatmap_clustered: "X (column), Y (numeric value), Color or Repel Label (row).",
  raincloud: "X (group), Y (numeric value), optional Color.",
  ridgeline: "X (group), Y (numeric value), optional Color.",
  violin_beeswarm: "X (group), Y (numeric value), optional Color.",
  kaplan_meier: "X (time), Y (event 0/1), optional Color (stratum).",
  forest_plot: "X or Repel Label (study), Y (effect size), Y2 (standard error).",
  bland_altman: "Y (method A), Y2 (method B), optional X (category for dumbbell / slopegraph).",
  significance_brackets: "X (group), Y (numeric value), optional Color, Facet Row/Col.",
  oncology_waterfall_swimmer: "X (subject), Y (% change), optional Y2 (duration), Color (response).",
  roc_delong: "X (score A), Y (binary outcome 0/1), optional Y2 (score B), Color (model).",
  upset_plot: "X or Repel Label (item), Color (set name).",
  spc_control_suite: "X (time / subgroup), Y (value / numerator), optional Y2 (denominator / subgroup size).",
  corrplot_clustered: "X (variable), Y (numeric value), Repel Label (observation ID).",
  pca_umap_biplot: "X (PC1 / UMAP1), Y (PC2 / UMAP2), optional Color (group), Repel Label.",
  shap_beeswarm: "X (feature), Y (SHAP value), optional Color (feature value), Repel Label (row ID).",
  alluvial_mosaic: "X (source / axis 1), Y (weight), Color (target / axis 2).",
  hexbin_contour: "X (numeric), Y (numeric).",
  competing_risks_rmst: "X (time), Y (status 0/1/2), optional Color (arm).",
  calibration_dca: "X (predicted probability), Y (observed outcome 0/1), optional Color (model).",
  dose_response_4pl: "X (dose / concentration), Y (response), optional Color (compound).",
  process_capability: "Y (measurement), optional X (order / subgroup), configure LSL/USL in Format Pane.",
  multivariate_spc: "X (observation / time), Y (value), Color (variable name).",
  gage_rr_anova: "X (part), Y (measurement), Color (operator).",
  efficient_frontier: "X (time), Y (return), Color or Repel Label (asset name).",
  drawdown_var: "X (date / order), Y (return or equity price).",
  loss_triangle: "X (development lag), Y (cumulative loss), Color or Repel Label (origin year).",
  ibcs_variance_bridge: "X or Repel Label (step), Y (value), optional Color (start/delta/subtotal/end).",
  yield_curve_nss: "X or Repel Label (tenor e.g. 3M, 2Y, 10Y, 30Y), Y (yield %).",
  manhattan_qq: "X (position or chr:pos), Y (p-value), Color (chromosome), optional Repel Label (SNP/gene).",
  oncoprint_matrix: "X (sample ID), Repel Label (gene), Color (alteration type(s) ; or , separated).",
  gsea_ma_plot: "GSEA: X (gene), Y (ranking metric), Color (hit flag). MA: X (baseMean), Y (log2FC), Y2 (p-value).",
  chord_circos: "X (source), Color or Repel Label (target), Y (weight).",
  weibull_reliability: "X or Y (time to failure), Y2 (event 0/1, default 1).",
  lorenz_pareto: "X (category / item), Y (value / count).",
  ternary_diagram: "X (component A), Y (component B), Y2 (component C), optional Color / Label.",
  gantt_cpm: "X or Repel Label (task ID), Y (duration), optional Color (group), Facet Col (dependsOn).",
  polar_wind_rose: "X (angle in degrees 0..360), optional Y (magnitude), Color (group).",
  network_graph: "X (source node), Color or Repel Label (target node), optional Y (weight).",
  causal_dag: "X (source node), Color or Repel Label (target node), optional Y (path coefficient).",
  marimekko_mekko: "X (column category), Color (segment), Y (value).",
  stl_acf_timeseries: "X (time order / label), Y (numeric value).",
  cohort_retention: "X (period), Color or Repel Label (cohort), Y (value).",
  hex_tile_cartogram: "X or Repel Label (US state, SG area, ISO-3 country), Y (metric)."
};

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
  allowInteractions?: boolean;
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
  private allowInteractions = true;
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

  public setAllowInteractions(allowed: boolean): void {
    this.allowInteractions = Boolean(allowed);
  }

  public isInteractionAllowed(): boolean {
    return this.allowInteractions;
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
    if (!this.allowInteractions) {
      return;
    }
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
    if (!this.allowInteractions) {
      return;
    }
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
    if (!this.allowInteractions) {
      return;
    }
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
    if (!this.allowInteractions) {
      return;
    }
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
      hasActiveSelection: () => this.hasActiveSelection(),
      allowInteractions: this.allowInteractions
    };
  }

  public renderLandingPage(
    container: HTMLElement,
    highContrast?: HighContrastPalette,
    activePreset?: GGPreset
  ): void {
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

    const hintText = activePreset ? PRESET_FIELD_HINTS[activePreset] : undefined;
    if (activePreset && hintText) {
      const hint = document.createElement("p");
      hint.className = "ggbi-landing-hint";
      hint.textContent = `Preset "${activePreset}" fields: ${hintText}`;
      if (isHc && highContrast) {
        hint.style.color = highContrast.foregroundNeutralSecondary ?? highContrast.foreground;
      }
      panel.appendChild(hint);
    }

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
