/**
 * Priority-ordered R / Python script analyzer for retiring Power BI scriptVisual/pythonVisual
 * definitions ahead of the May 2027 Microsoft Power BI retirement.
 */

export type MigratorPreset =
  | "scatter_repel"
  | "funnel_spiegelhalter"
  | "funnel_conversion"
  | "heatmap_clustered"
  | "raincloud"
  | "ridgeline"
  | "violin_beeswarm"
  | "kaplan_meier"
  | "forest_plot"
  | "bland_altman"
  | "significance_brackets"
  | "oncology_waterfall_swimmer"
  | "roc_delong"
  | "upset_plot"
  | "spc_control_suite"
  | "corrplot_clustered"
  | "pca_umap_biplot"
  | "shap_beeswarm"
  | "alluvial_mosaic"
  | "hexbin_contour";

export type MigratorSpcType =
  | "xmr"
  | "xbar_r"
  | "xbar_s"
  | "p"
  | "np"
  | "c"
  | "u"
  | "laney_p"
  | "laney_u"
  | "ewma"
  | "cusum";

export interface MigrationConstruct {
  pattern: string;
  ggbiEquivalent: string;
  track: string;
  powerBiAction: string;
}

export interface ScriptAnalysisResult {
  provider: string;
  targetPreset: MigratorPreset;
  track: string;
  palette: string;
  hasRepel: boolean;
  smoothMethod: "none" | "ols" | "loess";
  spcChartType?: MigratorSpcType;
  showRiskTable?: boolean;
  detectedConstructs: MigrationConstruct[];
  retirementRisk: string;
}

interface PresetRule {
  regex: RegExp;
  label: string;
  preset: MigratorPreset;
  track: string;
  action: string;
}

// Specialized presets ordered strictly before generic geom_point -> scatter_repel.
const PRESET_RULES: readonly PresetRule[] = [
  {
    regex: /pROC|ggroc|ci\.auc|roc\.test|delong|sklearn\.metrics\.roc_curve/i,
    label: "pROC / DeLong ROC",
    preset: "roc_delong",
    track: "Track 1 (Clinical)",
    action: "Bind Binary Label to y2, Score to y, Model to color; enable Youden label"
  },
  {
    regex: /qicharts2|qic\(|NHSRplotthedots|ptd_spc|qcc\(|ewma|cusum|laney/i,
    label: "qicharts2 / NHSRplotthedots / qcc SPC",
    preset: "spc_control_suite",
    track: "Track 2 (SPC)",
    action: "Bind Period to x, Value/Numerator to y, Denominator to y2, Phase to facetRow"
  },
  {
    regex: /ggsurvplot|survfit|geom_km|lifelines\.KaplanMeierFitter/i,
    label: "survminer::ggsurvplot() / Kaplan-Meier",
    preset: "kaplan_meier",
    track: "Core",
    action: "Bind Time to x, Event(0/1) to y2, Strata to color; enable Number-at-Risk table"
  },
  {
    regex: /ComplexHeatmap|pheatmap|Heatmap\(|seaborn\.clustermap|sns\.clustermap/i,
    label: "ComplexHeatmap / pheatmap / clustermap",
    preset: "heatmap_clustered",
    track: "Core",
    action: "Bind Column to x, Value to y, Row to color/label; select Ward.D2 clustering"
  },
  {
    regex: /shapviz|sv_importance|shap\.summary_plot|shap\.plots\.beeswarm|shap\.plots\.waterfall/i,
    label: "shapviz / Python shap",
    preset: "shap_beeswarm",
    track: "Track 3 (Analytics)",
    action: "Bind Feature to x, SHAP Value to y, Feature Value to size/color"
  },
  {
    regex: /waterfall|swimmer|RECIST/i,
    label: "Oncology Waterfall + Swimmer",
    preset: "oncology_waterfall_swimmer",
    track: "Track 1 (Clinical)",
    action: "Bind Patient ID to label/x, Best % Change to y, Duration to y2, Response to color"
  },
  {
    regex: /upset\(|ComplexUpset|UpSetR|upsetplot/i,
    label: "ComplexUpset / UpSetR",
    preset: "upset_plot",
    track: "Track 1 (Clinical)",
    action: "Bind Set Name/Combo to x, Subject ID to label"
  },
  {
    regex: /stat_compare_means|geom_signif|ggpubr|rstatix/i,
    label: "ggsignif / ggpubr / rstatix",
    preset: "significance_brackets",
    track: "Track 1 (Clinical)",
    action: "Bind Group to x, Value to y; choose Wilcoxon/Welch/Kruskal + BH FDR"
  },
  {
    regex: /ggcorrplot|corrplot/i,
    label: "ggcorrplot / Correlation Matrix",
    preset: "corrplot_clustered",
    track: "Track 3 (Analytics)",
    action: "Bind Variable to x, Obs ID to label, Value to y; enable hc.rect clustering"
  },
  {
    regex: /prcomp|ggbiplot|umap|UMAP\(|PCA\(/i,
    label: "PCA / UMAP Biplot",
    preset: "pca_umap_biplot",
    track: "Track 3 (Analytics)",
    action: "Bind Features to x/label/y, Group to color; toggle PCA or seeded UMAP"
  },
  {
    regex: /ggalluvial|geom_alluvium|ggmosaic/i,
    label: "ggalluvial / ggmosaic2",
    preset: "alluvial_mosaic",
    track: "Track 3 (Analytics)",
    action: "Bind Stage 1 to x, Stage 2 to color, Count to y"
  },
  {
    regex: /geom_hex|stat_density_2d|hexbin/i,
    label: "Hexbin / 2D Contour",
    preset: "hexbin_contour",
    track: "Track 3 (Analytics)",
    action: "Bind X and Y numeric measures; toggle hexbin / contour / both"
  },
  {
    regex: /FunnelPlotR|funnel_plot|spiegelhalter/i,
    label: "FunnelPlotR / Spiegelhalter Funnel",
    preset: "funnel_spiegelhalter",
    track: "Core",
    action: "Bind Numerator to y, Denominator to y2, Entity to label"
  },
  {
    regex: /ggforest|forestplot|metafor/i,
    label: "Forest Plot (metafor)",
    preset: "forest_plot",
    track: "Core",
    action: "Bind Study to x/label, Effect to y, SE to y2"
  },
  {
    regex: /bland\.altman|blandr/i,
    label: "Bland-Altman Agreement",
    preset: "bland_altman",
    track: "Core",
    action: "Bind Method A to y, Method B to y2"
  },
  {
    regex: /geom_density_ridges|ggridges/i,
    label: "ggridges::geom_density_ridges()",
    preset: "ridgeline",
    track: "Core",
    action: "Bind Group to x/color, Value to y"
  },
  {
    regex: /stat_halfeye|raincloud|ggdist/i,
    label: "ggdist / Raincloud",
    preset: "raincloud",
    track: "Core",
    action: "Bind Group to x, Value to y"
  },
  {
    regex: /geom_violin|geom_quasirandom|geom_sina|ggbeeswarm/i,
    label: "geom_violin / ggbeeswarm",
    preset: "violin_beeswarm",
    track: "Core",
    action: "Bind Group to x, Value to y"
  },
  {
    regex: /geom_point|plt\.scatter|sns\.scatterplot/i,
    label: "Scatter / Volcano",
    preset: "scatter_repel",
    track: "Core",
    action: "Bind X, Y, Color, Size, and Repel Label wells"
  }
];

function detectPalette(script: string): string {
  if (/scale_.*_npg|palette\s*=\s*["']npg["']/i.test(script)) return "npg";
  if (/scale_.*_lancet|palette\s*=\s*["']lancet["']/i.test(script)) return "lancet";
  if (/scale_.*_nejm|palette\s*=\s*["']nejm["']/i.test(script)) return "nejm";
  if (/scale_.*_jama|palette\s*=\s*["']jama["']/i.test(script)) return "jama";
  if (/scale_.*_jco|palette\s*=\s*["']jco["']/i.test(script)) return "jco";
  if (/cividis/i.test(script)) return "cividis";
  if (/inferno/i.test(script)) return "inferno";
  if (/plasma/i.test(script)) return "plasma";
  if (/RdBu/i.test(script)) return "rdbu";
  if (/okabe/i.test(script)) return "okabe_ito";
  return "viridis";
}

function detectSpcType(script: string): MigratorSpcType {
  if (/laney[_\s]*p|p['"]|pp\b/i.test(script)) return "laney_p";
  if (/laney[_\s]*u|u['"]|up\b/i.test(script)) return "laney_u";
  if (/ewma/i.test(script)) return "ewma";
  if (/cusum/i.test(script)) return "cusum";
  if (/xbar[._-]?s/i.test(script)) return "xbar_s";
  if (/xbar[._-]?r/i.test(script)) return "xbar_r";
  if (/chart\s*=\s*["']p["']/i.test(script)) return "p";
  if (/chart\s*=\s*["']u["']/i.test(script)) return "u";
  if (/chart\s*=\s*["']c["']/i.test(script)) return "c";
  if (/chart\s*=\s*["']np["']/i.test(script)) return "np";
  return "xmr";
}

export function analyzeScriptForGgbi(script: string, provider = "R"): ScriptAnalysisResult {
  const detectedConstructs: MigrationConstruct[] = [];
  let chosenRule: PresetRule | null = null;

  for (const rule of PRESET_RULES) {
    if (rule.regex.test(script)) {
      if (!chosenRule) {
        chosenRule = rule;
      }
      detectedConstructs.push({
        pattern: rule.label,
        ggbiEquivalent: `preset: ${rule.preset}`,
        track: rule.track,
        powerBiAction: rule.action
      });
    }
  }

  const hasRepel = /geom_(text|label)_repel|ggrepel/i.test(script);
  if (hasRepel) {
    detectedConstructs.push({
      pattern: "ggrepel (geom_text_repel / geom_label_repel)",
      ggbiEquivalent: "ggBI repelEngine (@ggbi/repel)",
      track: "Core",
      powerBiAction: "Bind label column to 'Repel Label' well; enable ggrepel-ts card"
    });
  }

  const smoothMethod: "none" | "ols" | "loess" = /geom_smooth.*loess|method\s*=\s*["']loess["']/i.test(script)
    ? "loess"
    : /geom_smooth.*lm|method\s*=\s*["']lm["']/i.test(script)
      ? "ols"
      : "none";
  if (smoothMethod !== "none") {
    detectedConstructs.push({
      pattern: `geom_smooth(method="${smoothMethod}")`,
      ggbiEquivalent: `statsConfig.smoothMethod = "${smoothMethod}"`,
      track: "Core",
      powerBiAction: `Select ${smoothMethod.toUpperCase()} smoother in Statistical Transforms card`
    });
  }

  const targetPreset: MigratorPreset = chosenRule?.preset ?? "scatter_repel";
  const track = chosenRule?.track ?? "Core";
  const palette = detectPalette(script);
  const result: ScriptAnalysisResult = {
    provider,
    targetPreset,
    track,
    palette,
    hasRepel,
    smoothMethod,
    detectedConstructs,
    retirementRisk: "HIGH — Microsoft retires Power BI R & Python visuals in May 2027"
  };

  if (targetPreset === "spc_control_suite") {
    result.spcChartType = detectSpcType(script);
  }
  if (targetPreset === "kaplan_meier") {
    result.showRiskTable = /risk\.table\s*=\s*TRUE|add_risktable/i.test(script) || true;
  }
  return result;
}
