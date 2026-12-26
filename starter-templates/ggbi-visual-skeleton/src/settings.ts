import { formattingSettings } from "powerbi-visuals-utils-formattingmodel";

import FormattingSettingsCard = formattingSettings.SimpleCard;
import FormattingSettingsSlice = formattingSettings.Slice;
import FormattingSettingsModel = formattingSettings.Model;

export class ChartConfigCard extends FormattingSettingsCard {
  preset = new formattingSettings.ItemDropdown({
    name: "preset",
    displayName: "ggplot Chart Preset",
    items: [
      { value: "scatter_repel", displayName: "Scatter / Volcano (ggrepel)" },
      { value: "funnel_spiegelhalter", displayName: "Statistical Funnel (Spiegelhalter)" },
      { value: "funnel_conversion", displayName: "Conversion Funnel (ggplot)" },
      { value: "heatmap_clustered", displayName: "Clustered Heatmap" },
      { value: "raincloud", displayName: "Raincloud Plot" },
      { value: "ridgeline", displayName: "Ridgeline Plot (ggridges)" },
      { value: "violin_beeswarm", displayName: "Violin + Beeswarm" },
      { value: "kaplan_meier", displayName: "Kaplan-Meier Survival" },
      { value: "forest_plot", displayName: "Forest Plot" },
      { value: "bland_altman", displayName: "Bland-Altman / Slopegraph" }
    ],
    value: { value: "scatter_repel", displayName: "Scatter / Volcano (ggrepel)" }
  });

  theme = new formattingSettings.ItemDropdown({
    name: "theme",
    displayName: "ggplot Theme",
    items: [
      { value: "minimal", displayName: "theme_minimal()" },
      { value: "bw", displayName: "theme_bw()" },
      { value: "classic", displayName: "theme_classic()" },
      { value: "light", displayName: "theme_light()" },
      { value: "dark", displayName: "theme_dark()" },
      { value: "pubr", displayName: "theme_pubr()" }
    ],
    value: { value: "minimal", displayName: "theme_minimal()" }
  });

  palette = new formattingSettings.ItemDropdown({
    name: "palette",
    displayName: "Perceptual Color Palette",
    items: [
      { value: "viridis", displayName: "Viridis" },
      { value: "cividis", displayName: "Cividis" },
      { value: "inferno", displayName: "Inferno" },
      { value: "plasma", displayName: "Plasma" },
      { value: "okabe_ito", displayName: "Okabe-Ito" },
      { value: "rdbu", displayName: "RdBu Diverging" }
    ],
    value: { value: "viridis", displayName: "Viridis" }
  });

  coordFlip = new formattingSettings.ToggleSwitch({
    name: "coordFlip",
    displayName: "coord_flip()",
    value: false
  });

  name = "chartConfig";
  displayName = "Grammar & Theme";
  slices: Array<FormattingSettingsSlice> = [this.preset, this.theme, this.palette, this.coordFlip];
}

export class RepelConfigCard extends FormattingSettingsCard {
  enabled = new formattingSettings.ToggleSwitch({ name: "enabled", displayName: "Enable ggrepel-ts", value: true });
  force = new formattingSettings.NumUpDown({ name: "force", displayName: "Repulsion Force", value: 1.0 });
  forcePull = new formattingSettings.NumUpDown({ name: "forcePull", displayName: "Spring Pull (force_pull)", value: 1.0 });
  boxPadding = new formattingSettings.NumUpDown({ name: "boxPadding", displayName: "Box Padding (px)", value: 4 });
  pointPadding = new formattingSettings.NumUpDown({ name: "pointPadding", displayName: "Point Padding (px)", value: 4 });
  maxOverlaps = new formattingSettings.NumUpDown({ name: "maxOverlaps", displayName: "Max Overlaps", value: 10 });
  minSegmentLength = new formattingSettings.NumUpDown({ name: "minSegmentLength", displayName: "Min Leader Line (px)", value: 6 });

  name = "repelConfig";
  displayName = "ggrepel-ts Label Engine";
  slices: Array<FormattingSettingsSlice> = [
    this.enabled,
    this.force,
    this.forcePull,
    this.boxPadding,
    this.pointPadding,
    this.maxOverlaps,
    this.minSegmentLength
  ];
}

export class StatsConfigCard extends FormattingSettingsCard {
  overdispersion = new formattingSettings.ToggleSwitch({
    name: "overdispersion",
    displayName: "Funnel Overdispersion (phi)",
    value: false
  });
  showRiskTable = new formattingSettings.ToggleSwitch({
    name: "showRiskTable",
    displayName: "KM Number-at-Risk Table",
    value: true
  });

  name = "statsConfig";
  displayName = "Statistical Transforms";
  slices: Array<FormattingSettingsSlice> = [this.overdispersion, this.showRiskTable];
}

export class VisualFormattingSettingsModel extends FormattingSettingsModel {
  chartConfigCard = new ChartConfigCard();
  repelConfigCard = new RepelConfigCard();
  statsConfigCard = new StatsConfigCard();

  cards = [this.chartConfigCard, this.repelConfigCard, this.statsConfigCard];
}
