import { formattingSettings } from "powerbi-visuals-utils-formattingmodel";

import FormattingSettingsCard = formattingSettings.SimpleCard;
import FormattingSettingsSlice = formattingSettings.Slice;
import FormattingSettingsModel = formattingSettings.Model;

const PRESET_ITEMS: powerbi.IEnumMember[] = [
  { value: "scatter_repel", displayName: "1. Scatter / Volcano (ggrepel)" },
  { value: "funnel_spiegelhalter", displayName: "2. Statistical Funnel (Spiegelhalter)" },
  { value: "funnel_conversion", displayName: "3. Conversion Funnel (ggplot)" },
  { value: "heatmap_clustered", displayName: "4. Clustered Heatmap" },
  { value: "raincloud", displayName: "5. Raincloud Plot" },
  { value: "ridgeline", displayName: "6. Ridgeline Plot (ggridges)" },
  { value: "violin_beeswarm", displayName: "7. Violin + Beeswarm" },
  { value: "kaplan_meier", displayName: "8. Kaplan-Meier Survival" },
  { value: "forest_plot", displayName: "9. Forest Plot (Meta-Analysis)" },
  { value: "bland_altman", displayName: "10. Bland-Altman / Slopegraph" },
  { value: "significance_brackets", displayName: "11. [Clinical] Significance Brackets (ggsignif)" },
  { value: "oncology_waterfall_swimmer", displayName: "12. [Clinical] Oncology Waterfall + Swimmer" },
  { value: "roc_delong", displayName: "13. [Clinical] ROC / PR (Fast DeLong)" },
  { value: "upset_plot", displayName: "14. [Clinical] UpSet Intersection Plot" },
  { value: "spc_control_suite", displayName: "15. [SPC] Control Chart Suite" },
  { value: "corrplot_clustered", displayName: "16. [Analytics] Clustered Correlation Matrix" },
  { value: "pca_umap_biplot", displayName: "17. [Analytics] PCA / UMAP Biplot" },
  { value: "shap_beeswarm", displayName: "18. [Analytics] SHAP Beeswarm / Waterfall" },
  { value: "alluvial_mosaic", displayName: "19. [Analytics] Alluvial & Mosaic Plot" },
  { value: "hexbin_contour", displayName: "20. [Analytics] Hexbin & 2D Contour" },
  { value: "competing_risks_rmst", displayName: "21. [Clinical v4] Competing Risks & RMST" },
  { value: "calibration_dca", displayName: "22. [Clinical v4] Calibration & Decision Curve (DCA)" },
  { value: "dose_response_4pl", displayName: "23. [Clinical v4] 4PL / 5PL Dose-Response" },
  { value: "process_capability", displayName: "24. [Quality v4] Process Capability (Normal/Box-Cox/Clements)" },
  { value: "multivariate_spc", displayName: "25. [Quality v4] Multivariate SPC (Hotelling T2/MEWMA)" },
  { value: "gage_rr_anova", displayName: "26. [Quality v4] Crossed Gage R&R (ANOVA MSA 6-Pack)" }
];

const THEME_ITEMS: powerbi.IEnumMember[] = [
  { value: "minimal", displayName: "theme_minimal()" },
  { value: "bw", displayName: "theme_bw()" },
  { value: "classic", displayName: "theme_classic()" },
  { value: "pubr", displayName: "theme_pubr()" },
  { value: "tufte", displayName: "theme_tufte()" },
  { value: "dark", displayName: "theme_dark()" }
];

const PALETTE_ITEMS: powerbi.IEnumMember[] = [
  { value: "cividis", displayName: "Cividis" },
  { value: "viridis", displayName: "Viridis" },
  { value: "okabe_ito", displayName: "Okabe-Ito" },
  { value: "rdbu", displayName: "RdBu Diverging" },
  { value: "npg", displayName: "ggsci: Nature (NPG)" },
  { value: "lancet", displayName: "ggsci: Lancet" },
  { value: "nejm", displayName: "ggsci: NEJM" },
  { value: "jama", displayName: "ggsci: JAMA" },
  { value: "jco", displayName: "ggsci: JCO" }
];

export class ChartConfigCard extends FormattingSettingsCard {
  preset = new formattingSettings.ItemDropdown({
    name: "preset",
    displayName: "Chart Preset (26 ggplot/Clinical/SPC)",
    displayNameKey: "Visual_Preset_Label",
    items: PRESET_ITEMS,
    value: PRESET_ITEMS[0]
  });

  theme = new formattingSettings.ItemDropdown({
    name: "theme",
    displayName: "ggplot Theme",
    items: THEME_ITEMS,
    value: THEME_ITEMS[0]
  });

  palette = new formattingSettings.ItemDropdown({
    name: "palette",
    displayName: "Color Palette",
    items: PALETTE_ITEMS,
    value: PALETTE_ITEMS[0]
  });

  coordFlip = new formattingSettings.ToggleSwitch({
    name: "coordFlip",
    displayName: "coord_flip()",
    value: false
  });

  showAccessibleTable = new formattingSettings.ToggleSwitch({
    name: "showAccessibleTable",
    displayName: "WCAG 2.2 Accessible Data Table",
    displayNameKey: "Visual_Accessible_Table_Toggle",
    value: false
  });

  grammarSpecJson = new formattingSettings.TextInput({
    name: "grammarSpecJson",
    displayName: "Grammar JSON Override (Optional)",
    placeholder: "{\"layers\":[]}",
    value: ""
  });

  name = "chartConfig";
  displayName = "Grammar & Theme";
  displayNameKey = "Visual_Grammar_Theme";
  slices: Array<FormattingSettingsSlice> = [
    this.preset,
    this.theme,
    this.palette,
    this.coordFlip,
    this.showAccessibleTable,
    this.grammarSpecJson
  ];
}

export class RepelConfigCard extends FormattingSettingsCard {
  enabled = new formattingSettings.ToggleSwitch({ name: "enabled", displayName: "Enable ggrepel-ts", value: true });
  force = new formattingSettings.NumUpDown({ name: "force", displayName: "Repulsion Force", value: 1.0 });
  forcePull = new formattingSettings.NumUpDown({ name: "forcePull", displayName: "Spring Pull", value: 1.0 });
  boxPadding = new formattingSettings.NumUpDown({ name: "boxPadding", displayName: "Box Padding (px)", value: 4 });
  pointPadding = new formattingSettings.NumUpDown({ name: "pointPadding", displayName: "Point Padding (px)", value: 4 });
  maxOverlaps = new formattingSettings.NumUpDown({ name: "maxOverlaps", displayName: "Max Overlaps", value: 10 });
  minSegmentLength = new formattingSettings.NumUpDown({ name: "minSegmentLength", displayName: "Min Leader Line (px)", value: 6 });

  name = "repelConfig";
  displayName = "ggrepel-ts Label Engine";
  displayNameKey = "Visual_Repel_Engine";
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

export class CapabilityConfigCard extends FormattingSettingsCard {
  lsl = new formattingSettings.NumUpDown({ name: "lsl", displayName: "Lower Spec Limit (LSL)", value: 0 });
  usl = new formattingSettings.NumUpDown({ name: "usl", displayName: "Upper Spec Limit (USL)", value: 100 });
  target = new formattingSettings.NumUpDown({ name: "target", displayName: "Target", value: 50 });
  nonNormalMode = new formattingSettings.ItemDropdown({
    name: "nonNormalMode",
    displayName: "Capability Method",
    items: [
      { value: "normal", displayName: "Normal" },
      { value: "box_cox", displayName: "Box-Cox" },
      { value: "clements", displayName: "Clements Percentile" }
    ],
    value: { value: "normal", displayName: "Normal" }
  });

  name = "capabilityConfig";
  displayName = "Process Capability (ISO 7870)";
  displayNameKey = "Visual_Capability_Suite";
  slices: Array<FormattingSettingsSlice> = [this.lsl, this.usl, this.target, this.nonNormalMode];
}

export class VisualFormattingSettingsModel extends FormattingSettingsModel {
  chartConfigCard = new ChartConfigCard();
  repelConfigCard = new RepelConfigCard();
  capabilityConfigCard = new CapabilityConfigCard();

  cards = [this.chartConfigCard, this.repelConfigCard, this.capabilityConfigCard];
}
