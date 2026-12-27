import type { GGSpec, GGViewport, HighContrastPalette } from "@ggbi/core";
import powerbi from "powerbi-visuals-api";
import { FormattingSettingsService } from "powerbi-visuals-utils-formattingmodel";
import {
  DEFAULT_HIDE_TABLE_LABEL,
  DEFAULT_SHOW_TABLE_LABEL,
  mountAccessibleTableToggle,
  resolveLocalizedLabel
} from "./accessibility";
import {
  createEmptyDataCache,
  mapDataViewToRows,
  type DataCache
} from "./dataMapper";
import { InteractivityController } from "./interactivity";
import {
  checkGgbiProLicense,
  notifyProFeatureBlocked,
  PRO_PRESETS,
  type LicenseStatus
} from "./licensing";
import { renderChart } from "./renderers/index";
import {
  getDataReductionSettings,
  toGGSpec,
  VisualFormattingSettingsModel
} from "./settings";
import "../style/visual.less";

import IVisual = powerbi.extensibility.visual.IVisual;
import VisualConstructorOptions = powerbi.extensibility.visual.VisualConstructorOptions;
import VisualUpdateOptions = powerbi.extensibility.visual.VisualUpdateOptions;
import IVisualHost = powerbi.extensibility.visual.IVisualHost;
import IVisualEventService = powerbi.extensibility.IVisualEventService;
import ILocalizationManager = powerbi.extensibility.ILocalizationManager;

export class Visual implements IVisual {
  private readonly target: HTMLElement;
  private readonly host: IVisualHost;
  private readonly events: IVisualEventService;
  private readonly localizationManager?: ILocalizationManager;
  private readonly interactivity: InteractivityController;
  private readonly formattingSettingsService: FormattingSettingsService;
  private formattingSettings: VisualFormattingSettingsModel;
  private readonly root: HTMLDivElement;
  private readonly cleanupKeyboardNav: () => void;

  private dataCache: DataCache = createEmptyDataCache();
  private lastViewport: GGViewport = { width: 0, height: 0 };
  private lastSpec: GGSpec | null = null;
  private lastCanvasThreshold = 2500;
  private lastMaxRows = 10000;
  private lastFetchRequestedAtRowCount = -1;
  private fetchExhausted = false;
  private isDestroyed = false;
  private licenseStatus: LicenseStatus | null = null;

  constructor(options?: VisualConstructorOptions) {
    if (!options) {
      throw new Error("VisualConstructorOptions is required.");
    }
    this.target = options.element;
    this.host = options.host;
    this.events = options.host.eventService;
    this.localizationManager =
      typeof options.host.createLocalizationManager === "function"
        ? options.host.createLocalizationManager()
        : undefined;
    this.interactivity = new InteractivityController(
      options.host.createSelectionManager(),
      options.host.tooltipService,
      options.host
    );
    this.interactivity.setCrossFilterResolver((selectedIds) => {
      const target = this.dataCache.filterTarget;
      if (!target || selectedIds.length === 0 || this.dataCache.rows.length === 0) {
        return null;
      }
      const values: Array<string | number> = [];
      const seen = new Set<string>();
      for (let i = 0; i < this.dataCache.rows.length; i++) {
        const row = this.dataCache.rows[i];
        if (!this.interactivity.isSelected(row.selectionId)) {
          continue;
        }
        const rawVal =
          target.role === "label"
            ? row.label
            : target.role === "x"
              ? row.x
              : row.color;
        if (rawVal === null || rawVal === undefined) {
          continue;
        }
        const normalized: string | number =
          rawVal instanceof Date
            ? rawVal.toISOString()
            : typeof rawVal === "number" || typeof rawVal === "string"
              ? rawVal
              : String(rawVal);
        const dedupeKey = `${typeof normalized}:${String(normalized)}`;
        if (!seen.has(dedupeKey)) {
          seen.add(dedupeKey);
          values.push(normalized);
        }
      }
      if (values.length === 0) {
        return null;
      }
      return {
        target: { table: target.table, column: target.column },
        values
      };
    });
    this.interactivity.registerSelectionRestoreCallback(() => {
      this.renderCurrentState();
    });
    void checkGgbiProLicense(this.host).then(
      (status) => {
        if (!this.isDestroyed) {
          this.licenseStatus = status;
        }
      },
      () => undefined
    );
    this.formattingSettingsService = new FormattingSettingsService();
    this.formattingSettings = new VisualFormattingSettingsModel();

    this.root = document.createElement("div");
    this.root.className = "ggbi-root";
    this.root.setAttribute("data-ggbi-rendered", "false");
    this.cleanupKeyboardNav = this.interactivity.attachKeyboardNavigation(this.root);
    this.target.appendChild(this.root);
  }

  public update(options: VisualUpdateOptions): void {
    this.events.renderingStarted(options);
    try {
      if (this.isDestroyed) {
        this.events.renderingFinished(options);
        return;
      }

      const dataView = options.dataViews?.[0];
      const rawRows = dataView?.table?.rows;
      if (!dataView || !rawRows || (rawRows.length === 0 && !dataView.metadata?.segment)) {
        this.dataCache = createEmptyDataCache();
        this.lastFetchRequestedAtRowCount = -1;
        this.fetchExhausted = false;
        this.root.setAttribute("data-ggbi-rendered", "false");
        this.interactivity.renderLandingPage(this.root, this.getHighContrastPalette());
        this.events.renderingFinished(options);
        return;
      }

      this.formattingSettings = this.formattingSettingsService.populateFormattingSettingsModel(
        VisualFormattingSettingsModel,
        dataView
      );
      const spec = toGGSpec(this.formattingSettings);
      const { maxRows, canvasThreshold } = getDataReductionSettings(this.formattingSettings);

      const prevSignature = this.dataCache.columnSignature;
      const mapped = mapDataViewToRows(dataView, this.host, this.dataCache);
      if (!mapped.isSegmented || mapped.cache.columnSignature !== prevSignature) {
        this.lastFetchRequestedAtRowCount = -1;
        this.fetchExhausted = false;
      }
      this.dataCache = mapped.cache;

      if (this.dataCache.rows.length === 0) {
        this.root.setAttribute("data-ggbi-rendered", "false");
        this.interactivity.renderLandingPage(this.root, this.getHighContrastPalette());
        this.events.renderingFinished(options);
        return;
      }

      // Request additional segments from Power BI until budget is filled or exhausted.
      if (
        mapped.isSegmented &&
        !this.fetchExhausted &&
        this.dataCache.rows.length < maxRows &&
        this.lastFetchRequestedAtRowCount !== this.dataCache.rows.length &&
        typeof this.host.fetchMoreData === "function"
      ) {
        this.lastFetchRequestedAtRowCount = this.dataCache.rows.length;
        const requested = this.host.fetchMoreData(true);
        if (!requested) {
          this.fetchExhausted = true;
        }
      }

      this.lastViewport = {
        width: Math.max(1, Math.floor(options.viewport?.width ?? 0)),
        height: Math.max(1, Math.floor(options.viewport?.height ?? 0))
      };
      this.lastSpec = spec;
      this.lastCanvasThreshold = canvasThreshold;
      this.lastMaxRows = maxRows;

      this.renderCurrentState();
      this.events.renderingFinished(options);
    } catch (err) {
      this.events.renderingFailed(options, err instanceof Error ? err.message : String(err));
    }
  }

  public getFormattingModel(): powerbi.visuals.FormattingModel {
    return this.formattingSettingsService.buildFormattingModel(this.formattingSettings);
  }

  public destroy(): void {
    this.isDestroyed = true;
    this.cleanupKeyboardNav();
    this.interactivity.hideTooltip();
    while (this.root.firstChild) {
      this.root.removeChild(this.root.firstChild);
    }
    if (this.root.parentElement === this.target) {
      this.target.removeChild(this.root);
    }
    this.dataCache = createEmptyDataCache();
    this.lastSpec = null;
  }

  private renderCurrentState(): void {
    if (this.isDestroyed || !this.lastSpec || this.dataCache.rows.length === 0) {
      return;
    }

    if (
      this.licenseStatus &&
      this.licenseStatus.isLicenseInfoAvailable &&
      !this.licenseStatus.isUnsupportedEnv &&
      !this.licenseStatus.hasProLicense &&
      PRO_PRESETS.has(this.lastSpec.preset)
    ) {
      notifyProFeatureBlocked(this.host, this.lastSpec.preset);
    }

    const rowsToRender =
      this.dataCache.rows.length > this.lastMaxRows
        ? this.dataCache.rows.slice(0, this.lastMaxRows)
        : this.dataCache.rows;

    const callbacks = this.interactivity.createRenderCallbacks(() => {
      this.renderCurrentState();
    });

    const highContrast = this.getHighContrastPalette();
    this.root.setAttribute("data-ggbi-rendered", "false");

    renderChart({
      container: this.root,
      viewport: this.lastViewport,
      rows: rowsToRender,
      spec: this.lastSpec,
      columnLabels: this.dataCache.columnLabels,
      highContrast,
      canvasThreshold: this.lastCanvasThreshold,
      callbacks
    });

    if (this.lastSpec.accessibility?.showAccessibleTableToggle !== false) {
      mountAccessibleTableToggle(
        this.root,
        rowsToRender,
        this.dataCache.columnLabels,
        this.lastSpec.theme,
        highContrast,
        {
          showLabel: resolveLocalizedLabel(
            this.localizationManager,
            "Visual_Accessible_Table_Toggle",
            DEFAULT_SHOW_TABLE_LABEL
          ),
          hideLabel: resolveLocalizedLabel(
            this.localizationManager,
            "Visual_Hide_Accessible_Table",
            DEFAULT_HIDE_TABLE_LABEL
          )
        }
      );
    }

    this.root.setAttribute("data-ggbi-rendered", "true");
  }

  private getHighContrastPalette(): HighContrastPalette {
    const p = this.host.colorPalette;
    return {
      isHighContrast: Boolean(p?.isHighContrast),
      background: p?.background?.value ?? "#000000",
      foreground: p?.foreground?.value ?? "#ffffff",
      foregroundNeutralSecondary: p?.foregroundNeutralSecondary?.value,
      foregroundNeutralLight: p?.foregroundNeutralLight?.value,
      hyperlink: p?.hyperlink?.value,
      selection: p?.foregroundSelected?.value ?? p?.selection?.value,
      axis: p?.foreground?.value,
      grid: p?.foregroundNeutralLight?.value ?? p?.foreground?.value,
      muted: p?.foregroundNeutralSecondary?.value ?? p?.foreground?.value
    };
  }
}
