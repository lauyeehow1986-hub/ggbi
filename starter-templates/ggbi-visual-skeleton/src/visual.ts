/*
 *  ggBI Studio v5 — Certified Pure-TypeScript Grammar-of-Graphics Power BI Custom Visual
 *  MIT License
 */
"use strict";

import powerbi from "powerbi-visuals-api";
import { FormattingSettingsService } from "powerbi-visuals-utils-formattingmodel";
import "./../style/visual.less";

import VisualConstructorOptions = powerbi.extensibility.visual.VisualConstructorOptions;
import VisualUpdateOptions = powerbi.extensibility.visual.VisualUpdateOptions;
import IVisual = powerbi.extensibility.visual.IVisual;
import IVisualHost = powerbi.extensibility.visual.IVisualHost;
import IVisualEventService = powerbi.extensibility.IVisualEventService;
import ISelectionManager = powerbi.extensibility.ISelectionManager;
import ISelectionId = powerbi.visuals.ISelectionId;

import { VisualFormattingSettingsModel } from "./settings";
import { GGSpec, GGPreset, GGThemeName, GGPaletteName } from "./core/grammarTypes";
import { mapDataViewToRows } from "./dataMapper";
import { renderGgbiPreset } from "./renderers/anchorPresetRouter";

export class Visual implements IVisual {
  private readonly target: HTMLElement;
  private readonly host: IVisualHost;
  private readonly events: IVisualEventService;
  private readonly selectionManager: ISelectionManager;
  private readonly formattingSettingsService: FormattingSettingsService;
  private formattingSettings: VisualFormattingSettingsModel;
  private selectedIds: ISelectionId[] = [];
  private lastOptions: VisualUpdateOptions | null = null;

  constructor(options: VisualConstructorOptions) {
    this.target = options.element;
    this.host = options.host;
    this.events = options.host.eventService;
    this.selectionManager = options.host.createSelectionManager();
    const localizationManager = options.host.createLocalizationManager();
    this.formattingSettingsService = new FormattingSettingsService(localizationManager);
    this.formattingSettings = new VisualFormattingSettingsModel();

    this.selectionManager.registerOnSelectCallback((ids: ISelectionId[]) => {
      this.selectedIds = ids ?? [];
      if (this.lastOptions) {
        this.renderFromOptions(this.lastOptions);
      }
    });
  }

  public update(options: VisualUpdateOptions): void {
    this.events.renderingStarted(options);
    try {
      this.lastOptions = options;
      const dataView = options.dataViews?.[0];
      this.formattingSettings = this.formattingSettingsService.populateFormattingSettingsModel(
        VisualFormattingSettingsModel,
        dataView
      );

      // Segmented fetch for large semantic models (respects Power BI 100 MB cap)
      if (dataView?.metadata?.segment) {
        this.host.fetchMoreData(true);
      }

      this.renderFromOptions(options);
      this.events.renderingFinished(options);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      this.events.renderingFailed(options, msg);
    }
  }

  private renderFromOptions(options: VisualUpdateOptions): void {
    const dataView = options.dataViews?.[0];
    const width = Math.max(200, Math.floor(options.viewport.width));
    const height = Math.max(150, Math.floor(options.viewport.height));

    if (!dataView?.table?.rows?.length) {
      this.renderLandingPage(width, height);
      return;
    }

    const dataset = mapDataViewToRows(dataView, this.host);
    const chartCard = this.formattingSettings.chartConfigCard;
    const repelCard = this.formattingSettings.repelConfigCard;
    const capCard = this.formattingSettings.capabilityConfigCard;

    const spec: GGSpec = {
      preset: String(chartCard.preset.value?.value ?? "scatter_repel") as GGPreset,
      theme: String(chartCard.theme.value?.value ?? "minimal") as GGThemeName,
      palette: String(chartCard.palette.value?.value ?? "cividis") as GGPaletteName,
      coordFlip: Boolean(chartCard.coordFlip.value),
      showAccessibleTable: Boolean(chartCard.showAccessibleTable.value),
      grammarSpecJson: String(chartCard.grammarSpecJson.value ?? ""),
      repel: {
        enabled: Boolean(repelCard.enabled.value),
        force: Number(repelCard.force.value ?? 1.0),
        forcePull: Number(repelCard.forcePull.value ?? 1.0),
        boxPadding: Number(repelCard.boxPadding.value ?? 4),
        pointPadding: Number(repelCard.pointPadding.value ?? 4),
        maxOverlaps: Number(repelCard.maxOverlaps.value ?? 10),
        minSegmentLength: Number(repelCard.minSegmentLength.value ?? 6),
        direction: "both",
        maxIter: 1500,
        maxTimeMs: 180,
        seed: 42
      },
      lsl: Number(capCard.lsl.value ?? 0),
      usl: Number(capCard.usl.value ?? 100),
      target: Number(capCard.target.value ?? 50),
      nonNormalMode: String(capCard.nonNormalMode.value?.value ?? "normal") as "normal" | "box_cox" | "clements"
    };

    renderGgbiPreset({
      container: this.target,
      width,
      height,
      dataset,
      spec,
      host: this.host,
      selectionManager: this.selectionManager,
      selectedIds: this.selectedIds
    });
  }

  private renderLandingPage(width: number, height: number): void {
    while (this.target.firstChild) {
      this.target.removeChild(this.target.firstChild);
    }
    const card = document.createElement("div");
    card.className = "ggbi-landing-page";
    card.style.width = `${width}px`;
    card.style.height = `${height}px`;

    const h1 = document.createElement("h2");
    h1.textContent = "ggBI Studio v5 (Grammar of Graphics + ggrepel-ts)";
    const p = document.createElement("p");
    p.textContent = "Bind X, Y, Y2, Color, and Repel Label fields to render interactive ggplot2, Clinical/Biostats, and SPC visuals without R or Python.";
    card.appendChild(h1);
    card.appendChild(p);
    this.target.appendChild(card);
  }

  public getFormattingModel(): powerbi.visuals.FormattingModel {
    return this.formattingSettingsService.buildFormattingModel(this.formattingSettings);
  }

  public destroy(): void {
    while (this.target.firstChild) {
      this.target.removeChild(this.target.firstChild);
    }
  }
}
