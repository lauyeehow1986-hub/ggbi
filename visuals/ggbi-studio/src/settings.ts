import { parseGrammarJsonOverlay } from "@ggbi/analytics";
import {
  DEFAULT_GG_ACCESSIBILITY_CONFIG,
  DEFAULT_GG_ANALYTICS_CONFIG,
  DEFAULT_GG_CLINICAL_CONFIG,
  DEFAULT_GG_CLINICAL_V4_CONFIG,
  DEFAULT_GG_ENG_V9_CONFIG,
  DEFAULT_GG_ESG_OPS_V8_CONFIG,
  DEFAULT_GG_FINANCE_V5_CONFIG,
  DEFAULT_GG_MLOPS_V6_CONFIG,
  DEFAULT_GG_NETWORK_V5_CONFIG,
  DEFAULT_GG_OMICS_V5_CONFIG,
  DEFAULT_GG_QUALITY_V4_CONFIG,
  DEFAULT_GG_RELIABILITY_V5_CONFIG,
  DEFAULT_GG_SPC_CONFIG,
  DEFAULT_GG_SPEC,
  DEFAULT_GG_STYLING_CONFIG,
  DEFAULT_GG_SURVEY_ECON_V7_CONFIG,
  type GGAnalyticsConfig,
  type GGCategorySort,
  type GGClinicalConfig,
  type GGClinicalV4Config,
  type GGEngV9Config,
  type GGEsgOpsV8Config,
  type GGFacetConfig,
  type GGFinanceV5Config,
  type GGLegendPosition,
  type GGMlopsV6Config,
  type GGNetworkV5Config,
  type GGOmicsV5Config,
  type GGPaletteName,
  type GGPreset,
  type GGQualityV4Config,
  type GGReliabilityV5Config,
  type GGSpcChartType,
  type GGSpcImprovementDirection,
  type GGSpcRuleSet,
  type GGSpec,
  type GGStylingConfig,
  type GGSurveyEconV7Config,
  type GGThemeName,
  type GGYScaleType
} from "@ggbi/core";
import { formattingSettings } from "powerbi-visuals-utils-formattingmodel";
import powerbi from "powerbi-visuals-api";
import { resolveLocalizedLabel } from "./accessibility";

import ILocalizationManager = powerbi.extensibility.ILocalizationManager;

import FormattingSettingsCard = formattingSettings.SimpleCard;
import FormattingSettingsSlice = formattingSettings.Slice;
import FormattingSettingsModel = formattingSettings.Model;

const VALID_PRESETS: ReadonlySet<GGPreset> = new Set<GGPreset>([
  "scatter_repel",
  "funnel_spiegelhalter",
  "funnel_conversion",
  "heatmap_clustered",
  "raincloud",
  "ridgeline",
  "violin_beeswarm",
  "kaplan_meier",
  "forest_plot",
  "bland_altman",
  "significance_brackets",
  "oncology_waterfall_swimmer",
  "roc_delong",
  "upset_plot",
  "spc_control_suite",
  "corrplot_clustered",
  "pca_umap_biplot",
  "shap_beeswarm",
  "alluvial_mosaic",
  "hexbin_contour",
  "competing_risks_rmst",
  "calibration_dca",
  "dose_response_4pl",
  "process_capability",
  "multivariate_spc",
  "gage_rr_anova",
  "efficient_frontier",
  "drawdown_var",
  "loss_triangle",
  "ibcs_variance_bridge",
  "yield_curve_nss",
  "manhattan_qq",
  "oncoprint_matrix",
  "gsea_ma_plot",
  "chord_circos",
  "weibull_reliability",
  "lorenz_pareto",
  "ternary_diagram",
  "gantt_cpm",
  "polar_wind_rose",
  "network_graph",
  "causal_dag",
  "marimekko_mekko",
  "stl_acf_timeseries",
  "cohort_retention",
  "hex_tile_cartogram",
  "confusion_lift_gain",
  "pdp_ice_plot",
  "drift_psi_monitor",
  "ab_sequential_test",
  "consort_flowchart",
  "pkpd_vpc_spider",
  "heor_ce_plane_ceac",
  "candlestick_bollinger",
  "bullet_vintage_credit",
  "process_mining_dfg",
  "ishikawa_oee_rul",
  "phylo_tree_ggtree",
  "scrna_dotplot",
  "calendar_horizon_pyramid",
  "likert_diverging",
  "bump_rank_chart",
  "event_study_did",
  "coef_multi_model",
  "mmm_saturation_curve",
  "parallel_coords",
  "method_comparison_pb",
  "bivariate_hex_map",
  "taylor_diagram",
  "regression_diagnostics",
  "macc_abatement",
  "energy_sankey_balance",
  "load_duration_carpet",
  "hr_nine_box",
  "pay_equity_band",
  "abc_xyz_matrix",
  "edish_hys_law",
  "epi_curve_rt",
  "splom_pairs",
  "bode_nyquist_freq",
  "multi_axis_strip",
  "smith_chart",
  "od_flow_map",
  "doe_effects_rsm"
]);

const VALID_OD_REGIONS: ReadonlySet<GGEngV9Config["odRegion"]> = new Set([
  "world",
  "us",
  "europe",
  "apac"
]);
const VALID_DOE_MODES: ReadonlySet<GGEngV9Config["doeMode"]> = new Set([
  "half_normal",
  "rsm_contour"
]);

const VALID_LOAD_MODES: ReadonlySet<GGEsgOpsV8Config["loadMode"]> = new Set([
  "carpet",
  "duration"
]);
const VALID_FREQ_MODES: ReadonlySet<GGEsgOpsV8Config["freqMode"]> = new Set([
  "bode",
  "nyquist"
]);

const VALID_PB_METHODS: ReadonlySet<GGSurveyEconV7Config["pbMethod"]> = new Set([
  "passing_bablok",
  "deming"
]);
const VALID_BIV_PALETTES: ReadonlySet<GGSurveyEconV7Config["bivariatePalette"]> = new Set([
  "teal_plum",
  "blue_orange",
  "green_magenta"
]);

const VALID_NSS_MODES: ReadonlySet<GGFinanceV5Config["nssMode"]> = new Set(["curve", "spread"]);
const VALID_GSEA_MODES: ReadonlySet<GGOmicsV5Config["gseaMode"]> = new Set(["gsea", "ma"]);
const VALID_PARETO_MODES: ReadonlySet<GGReliabilityV5Config["paretoMode"]> = new Set([
  "pareto",
  "lorenz"
]);
const VALID_NETWORK_LAYOUTS: ReadonlySet<GGNetworkV5Config["networkLayout"]> = new Set([
  "force",
  "circular"
]);
const VALID_STL_MODES: ReadonlySet<GGNetworkV5Config["stlMode"]> = new Set(["stl", "acf_pacf"]);
const VALID_HEX_PRESETS: ReadonlySet<GGNetworkV5Config["hexMapPreset"]> = new Set([
  "auto",
  "us_states",
  "sg_areas",
  "eu_27",
  "uk_regions",
  "asean_10",
  "world_iso",
  "world_regions"
]);

const VALID_LEGEND_POSITIONS: ReadonlySet<GGLegendPosition> = new Set<GGLegendPosition>([
  "auto",
  "top",
  "right",
  "bottom",
  "hidden"
]);

const VALID_Y_SCALE_TYPES: ReadonlySet<GGYScaleType> = new Set<GGYScaleType>([
  "linear",
  "log10",
  "sqrt"
]);

const VALID_CATEGORY_SORTS: ReadonlySet<GGCategorySort> = new Set<GGCategorySort>([
  "data",
  "alpha_asc",
  "alpha_desc",
  "value_desc",
  "value_asc"
]);

const VALID_PKPD_MODES: ReadonlySet<NonNullable<GGClinicalV4Config["pkpdMode"]>> = new Set([
  "vpc",
  "spider"
]);
const VALID_HEOR_MODES: ReadonlySet<NonNullable<GGClinicalV4Config["heorMode"]>> = new Set([
  "ce_plane",
  "ceac"
]);
const VALID_BULLET_VINTAGE_MODES: ReadonlySet<NonNullable<GGFinanceV5Config["bulletVintageMode"]>> = new Set([
  "bullet",
  "vintage"
]);
const VALID_PHYLO_LAYOUTS: ReadonlySet<NonNullable<GGOmicsV5Config["phyloLayout"]>> = new Set([
  "rectangular",
  "radial"
]);
const VALID_ISHIKAWA_RUL_MODES: ReadonlySet<NonNullable<GGReliabilityV5Config["ishikawaRulMode"]>> = new Set([
  "ishikawa",
  "oee",
  "rul"
]);
const VALID_POLICY_MODES: ReadonlySet<NonNullable<GGNetworkV5Config["policyMode"]>> = new Set([
  "calendar",
  "horizon",
  "pyramid"
]);
const VALID_MLOPS_EVAL_MODES: ReadonlySet<GGMlopsV6Config["evalMode"]> = new Set([
  "confusion",
  "lift",
  "gain"
]);

const VALID_COMPETING_MODES: ReadonlySet<GGClinicalV4Config["competingRiskMode"]> = new Set([
  "cif",
  "rmst"
]);
const VALID_CAL_DCA_MODES: ReadonlySet<GGClinicalV4Config["calibrationDcaMode"]> = new Set([
  "both",
  "calibration",
  "dca"
]);
const VALID_DOSE_MODELS: ReadonlySet<GGClinicalV4Config["doseResponseModel"]> = new Set([
  "4pl",
  "5pl"
]);
const VALID_CAP_MODES: ReadonlySet<GGQualityV4Config["capabilityMode"]> = new Set([
  "normal",
  "non_normal"
]);
const VALID_MSPC_MODES: ReadonlySet<GGQualityV4Config["mspcMode"]> = new Set([
  "hotelling_t2",
  "mewma"
]);

const VALID_THEMES: ReadonlySet<GGThemeName> = new Set<GGThemeName>([
  "minimal",
  "bw",
  "classic",
  "light",
  "dark",
  "pubr"
]);

const VALID_PALETTES: ReadonlySet<GGPaletteName> = new Set<GGPaletteName>([
  "viridis",
  "cividis",
  "inferno",
  "plasma",
  "okabe_ito",
  "rdbu",
  "npg",
  "lancet",
  "nejm",
  "jama",
  "jco",
  "powerbi_theme"
]);

const VALID_COMPARISON_TESTS: ReadonlySet<GGClinicalConfig["comparisonTest"]> = new Set([
  "wilcoxon",
  "welch_t",
  "kruskal"
]);
const VALID_P_ADJUST_METHODS: ReadonlySet<GGClinicalConfig["pAdjustMethod"]> = new Set([
  "BH",
  "holm",
  "bonferroni",
  "none"
]);
const VALID_P_ADJUST_SCOPES: ReadonlySet<GGClinicalConfig["pAdjustScope"]> = new Set([
  "panel",
  "facet"
]);
const VALID_ROC_MODES: ReadonlySet<GGClinicalConfig["rocCurveMode"]> = new Set([
  "roc",
  "pr"
]);
const VALID_SPC_CHART_TYPES: ReadonlySet<GGSpcChartType> = new Set<GGSpcChartType>([
  "xmr",
  "xbar_r",
  "xbar_s",
  "p",
  "np",
  "c",
  "u",
  "laney_p",
  "laney_u",
  "ewma",
  "cusum"
]);
const VALID_SPC_RULE_SETS: ReadonlySet<GGSpcRuleSet> = new Set<GGSpcRuleSet>([
  "nelson_8",
  "western_electric",
  "anhoj",
  "nhs_mdc"
]);
const VALID_SPC_DIRECTIONS: ReadonlySet<GGSpcImprovementDirection> =
  new Set<GGSpcImprovementDirection>(["neutral", "increase", "decrease"]);
const VALID_CORR_METHODS: ReadonlySet<GGAnalyticsConfig["correlationMethod"]> = new Set([
  "pearson",
  "spearman"
]);
const VALID_CORR_LAYOUTS: ReadonlySet<GGAnalyticsConfig["correlationLayout"]> = new Set([
  "full",
  "upper",
  "lower"
]);
const VALID_PROJECTION_METHODS: ReadonlySet<GGAnalyticsConfig["projectionMethod"]> = new Set([
  "pca",
  "umap"
]);
const VALID_SHAP_MODES: ReadonlySet<GGAnalyticsConfig["shapMode"]> = new Set([
  "beeswarm",
  "waterfall"
]);
const VALID_CATEGORICAL_MODES: ReadonlySet<GGAnalyticsConfig["categoricalMode"]> = new Set([
  "alluvial",
  "mosaic"
]);
const VALID_DENSITY_MODES: ReadonlySet<GGAnalyticsConfig["densityMode"]> = new Set([
  "hexbin",
  "contour",
  "both"
]);

const VALID_DIRECTIONS: ReadonlySet<"both" | "x" | "y"> = new Set(["both", "x", "y"]);
const VALID_SMOOTH: ReadonlySet<"none" | "ols" | "loess"> = new Set(["none", "ols", "loess"]);
const VALID_CLUSTER: ReadonlySet<"ward" | "complete" | "average" | "none"> = new Set([
  "ward",
  "complete",
  "average",
  "none"
]);
const VALID_FACET_MODES: ReadonlySet<GGFacetConfig["mode"]> = new Set(["none", "wrap", "grid"]);
const VALID_FACET_SCALES: ReadonlySet<NonNullable<GGFacetConfig["scales"]>> = new Set([
  "fixed",
  "free",
  "free_x",
  "free_y"
]);

export const DATA_REDUCTION_DEFAULTS = {
  maxRows: 10000,
  minMaxRows: 100,
  maxMaxRows: 100000,
  canvasThreshold: 2500,
  minCanvasThreshold: 100,
  maxCanvasThreshold: 50000
} as const;

export interface DataReductionSettings {
  maxRows: number;
  canvasThreshold: number;
}

function clampNumber(value: unknown, fallback: number, min: number, max: number): number {
  const num = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(num)) {
    return fallback;
  }
  return Math.min(max, Math.max(min, num));
}

function clampInt(value: unknown, fallback: number, min: number, max: number): number {
  return Math.round(clampNumber(value, fallback, min, max));
}

function asEnum<T extends string>(value: unknown, allowed: ReadonlySet<T>, fallback: T): T {
  if (typeof value === "string" && allowed.has(value as T)) {
    return value as T;
  }
  return fallback;
}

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
      { value: "bland_altman", displayName: "Bland-Altman / Slopegraph" },
      { value: "significance_brackets", displayName: "11. [Clinical] Significance Brackets (ggsignif)" },
      { value: "oncology_waterfall_swimmer", displayName: "12. [Clinical] Oncology Waterfall + Swimmer" },
      { value: "roc_delong", displayName: "13. [Clinical] ROC / PR Curve (DeLong)" },
      { value: "upset_plot", displayName: "14. [Clinical] UpSet Plot (Set Intersections)" },
      { value: "spc_control_suite", displayName: "15. [SPC] Control Chart Suite" },
      { value: "corrplot_clustered", displayName: "16. [Analytics] Clustered Correlation Matrix" },
      { value: "pca_umap_biplot", displayName: "17. [Analytics] PCA / UMAP Biplot" },
      { value: "shap_beeswarm", displayName: "18. [Analytics] SHAP Beeswarm / Waterfall" },
      { value: "alluvial_mosaic", displayName: "19. [Analytics] Alluvial & Mosaic Plot" },
      { value: "hexbin_contour", displayName: "20. [Analytics] Hexbin & 2D Contour" },
      { value: "competing_risks_rmst", displayName: "21. [Clinical v4] Competing Risks (CIF) & RMST" },
      { value: "calibration_dca", displayName: "22. [Clinical v4] Calibration & Decision Curve (DCA)" },
      { value: "dose_response_4pl", displayName: "23. [Clinical v4] 4PL / 5PL Dose-Response" },
      { value: "process_capability", displayName: "24. [Quality v4] Process Capability (ISO 7870)" },
      { value: "multivariate_spc", displayName: "25. [Quality v4] Multivariate SPC (Hotelling T2 / MEWMA)" },
      { value: "gage_rr_anova", displayName: "26. [Quality v4] Crossed Gage R&R (MSA 6-Pack)" },
      { value: "efficient_frontier", displayName: "27. [Finance v5] Efficient Frontier & Sharpe CAL" },
      { value: "drawdown_var", displayName: "28. [Finance v5] Drawdown Underwater & VaR / CVaR" },
      { value: "loss_triangle", displayName: "29. [Finance v5] Actuarial Loss Triangle (Chain-Ladder)" },
      { value: "ibcs_variance_bridge", displayName: "30. [Finance v5] IBCS Variance Bridge" },
      { value: "yield_curve_nss", displayName: "31. [Finance v5] Yield Curve (Nelson-Siegel-Svensson)" },
      { value: "manhattan_qq", displayName: "32. [Omics v5] GWAS Manhattan & Q-Q Plot" },
      { value: "oncoprint_matrix", displayName: "33. [Omics v5] OncoPrint Mutation Matrix" },
      { value: "gsea_ma_plot", displayName: "34. [Omics v5] GSEA Running-Score & MA Plot" },
      { value: "chord_circos", displayName: "35. [Omics v5] Offline Chord / Circos Diagram" },
      { value: "weibull_reliability", displayName: "36. [Reliability v5] Weibull Reliability & B10/B50" },
      { value: "lorenz_pareto", displayName: "37. [Reliability v5] Lorenz/Gini & Pareto 80/20" },
      { value: "ternary_diagram", displayName: "38. [Reliability v5] Ternary Phase Diagram" },
      { value: "gantt_cpm", displayName: "39. [Reliability v5] Critical-Path Gantt (CPM)" },
      { value: "polar_wind_rose", displayName: "40. [Reliability v5] Polar / Wind Rose (Rayleigh)" },
      { value: "network_graph", displayName: "41. [Network v5] Force-Directed Network Graph" },
      { value: "causal_dag", displayName: "42. [Network v5] Causal DAG (Sugiyama Layout)" },
      { value: "marimekko_mekko", displayName: "43. [Network v5] Marimekko (Variable-Width Mekko)" },
      { value: "stl_acf_timeseries", displayName: "44. [Time Series v5] STL Decomposition & ACF/PACF" },
      { value: "cohort_retention", displayName: "45. [Time Series v5] Cohort Retention Matrix" },
      { value: "hex_tile_cartogram", displayName: "46. [Geo v5] Offline Hex-Tile Cartogram" },
      { value: "confusion_lift_gain", displayName: "47. [MLOps v6] Confusion Matrix, Gain & Lift / KS" },
      { value: "pdp_ice_plot", displayName: "48. [MLOps v6] Partial Dependence (PDP) & ICE" },
      { value: "drift_psi_monitor", displayName: "49. [MLOps v6] Data Drift (PSI & KS Monitor)" },
      { value: "ab_sequential_test", displayName: "50. [MLOps v6] Sequential A/B Test (Alpha-Spending)" },
      { value: "consort_flowchart", displayName: "51. [Clinical v6] CONSORT Trial Flow Diagram" },
      { value: "pkpd_vpc_spider", displayName: "52. [Clinical v6] PK/PD VPC & Oncology Spider" },
      { value: "heor_ce_plane_ceac", displayName: "53. [Clinical v6] HEOR CE Plane & CEAC" },
      { value: "candlestick_bollinger", displayName: "54. [Finance v6] Candlestick, Bollinger & RSI" },
      { value: "bullet_vintage_credit", displayName: "55. [Finance v6] Bullet Chart & Credit Vintage" },
      { value: "process_mining_dfg", displayName: "56. [Ops v6] Process Mining DFG (Variants)" },
      { value: "ishikawa_oee_rul", displayName: "57. [Ops v6] Ishikawa 6M, OEE & RUL" },
      { value: "phylo_tree_ggtree", displayName: "58. [Omics v6] Phylogenetic Tree (ggtree)" },
      { value: "scrna_dotplot", displayName: "59. [Omics v6] scRNA-seq Marker DotPlot" },
      { value: "calendar_horizon_pyramid", displayName: "60. [Policy v6] Calendar, Horizon & Pyramid" },
      { value: "likert_diverging", displayName: "61. [Survey v7] Likert Diverging Stacked Bar" },
      { value: "bump_rank_chart", displayName: "62. [Survey v7] Bump / Rank Trajectory Chart" },
      { value: "event_study_did", displayName: "63. [Econ v7] Event Study / Diff-in-Diff (DiD)" },
      { value: "coef_multi_model", displayName: "64. [Econ v7] Multi-Model Coefficient Plot" },
      { value: "mmm_saturation_curve", displayName: "65. [Econ v7] MMM / Hill Saturation Curve" },
      { value: "parallel_coords", displayName: "66. [Analytics v7] Parallel Coordinates Plot" },
      { value: "method_comparison_pb", displayName: "67. [Clinical v7] Passing-Bablok & Deming" },
      { value: "bivariate_hex_map", displayName: "68. [Geo v7] Bivariate Hex-Tile Cartogram (3x3)" },
      { value: "taylor_diagram", displayName: "69. [MLOps v7] Taylor Diagram (Model Skill)" },
      { value: "regression_diagnostics", displayName: "70. [Stats v7] Regression Diagnostics 4-Pack" },
      { value: "macc_abatement", displayName: "71. [ESG v8] Marginal Abatement Cost Curve (MACC)" },
      { value: "energy_sankey_balance", displayName: "72. [ESG v8] Multi-Level Energy / Carbon Sankey" },
      { value: "load_duration_carpet", displayName: "73. [ESG v8] Load Duration & Diurnal Carpet" },
      { value: "hr_nine_box", displayName: "74. [HR v8] 9-Box Talent Grid (Perf × Potential)" },
      { value: "pay_equity_band", displayName: "75. [HR v8] Pay-Equity & Compa-Ratio Band" },
      { value: "abc_xyz_matrix", displayName: "76. [Supply Chain v8] ABC-XYZ Inventory Matrix" },
      { value: "edish_hys_law", displayName: "77. [Clinical v8] FDA eDISH / Hy's Law (DILI)" },
      { value: "epi_curve_rt", displayName: "78. [Clinical v8] Epi Curve + Instantaneous Rt" },
      { value: "splom_pairs", displayName: "79. [Analytics v8] Scatterplot Matrix (SPLOM)" },
      { value: "bode_nyquist_freq", displayName: "80. [Engineering v8] Bode & Nyquist Response" },
      { value: "multi_axis_strip", displayName: "81. [Engineering v9] Multi-Y-Axis Telemetry Strip" },
      { value: "smith_chart", displayName: "82. [Engineering v9] RF Impedance Smith Chart" },
      { value: "od_flow_map", displayName: "83. [Geo v9] Offline OD Flow Arc Map" },
      { value: "doe_effects_rsm", displayName: "84. [SPC v9] DOE Half-Normal & RSM Contour" }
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
      { value: "viridis", displayName: "Viridis (Colorblind Safe)" },
      { value: "cividis", displayName: "Cividis (Accessible Default)" },
      { value: "inferno", displayName: "Inferno" },
      { value: "plasma", displayName: "Plasma" },
      { value: "okabe_ito", displayName: "Okabe-Ito Discrete" },
      { value: "rdbu", displayName: "ColorBrewer RdBu Diverging" },
      { value: "npg", displayName: "Nature (NPG)" },
      { value: "lancet", displayName: "Lancet" },
      { value: "nejm", displayName: "NEJM" },
      { value: "jama", displayName: "JAMA" },
      { value: "jco", displayName: "JCO" },
      { value: "powerbi_theme", displayName: "Power BI Report Theme" }
    ],
    value: { value: "viridis", displayName: "Viridis (Colorblind Safe)" }
  });

  coordFlip = new formattingSettings.ToggleSwitch({
    name: "coordFlip",
    displayName: "coord_flip()",
    value: false
  });

  grammarSpecJson = new formattingSettings.TextInput({
    name: "grammarSpecJson",
    displayName: "Grammar JSON Override",
    value: "",
    placeholder: "{\"preset\":\"pca_umap_biplot\"}"
  });

  name = "chartConfig";
  displayName = "Grammar & Theme";
  slices: Array<FormattingSettingsSlice> = [
    this.preset,
    this.theme,
    this.palette,
    this.coordFlip,
    this.grammarSpecJson
  ];
}

export class RepelConfigCard extends FormattingSettingsCard {
  enabled = new formattingSettings.ToggleSwitch({
    name: "enabled",
    displayName: "Enable ggrepel-ts",
    value: true
  });
  force = new formattingSettings.NumUpDown({
    name: "force",
    displayName: "Repulsion Force",
    value: 1.0
  });
  forcePull = new formattingSettings.NumUpDown({
    name: "forcePull",
    displayName: "Spring Pull (force_pull)",
    value: 1.0
  });
  boxPadding = new formattingSettings.NumUpDown({
    name: "boxPadding",
    displayName: "Box Padding (px)",
    value: 4
  });
  pointPadding = new formattingSettings.NumUpDown({
    name: "pointPadding",
    displayName: "Point Padding (px)",
    value: 4
  });
  maxOverlaps = new formattingSettings.NumUpDown({
    name: "maxOverlaps",
    displayName: "Max Overlaps",
    value: 10
  });
  minSegmentLength = new formattingSettings.NumUpDown({
    name: "minSegmentLength",
    displayName: "Min Leader Line (px)",
    value: 6
  });
  direction = new formattingSettings.ItemDropdown({
    name: "direction",
    displayName: "Repel Direction",
    items: [
      { value: "both", displayName: "Both Axes" },
      { value: "y", displayName: "Vertical Only (Slope/Line)" },
      { value: "x", displayName: "Horizontal Only" }
    ],
    value: { value: "both", displayName: "Both Axes" }
  });

  name = "repelConfig";
  displayName = "ggrepel-ts Label Engine";
  slices: Array<FormattingSettingsSlice> = [
    this.enabled,
    this.force,
    this.forcePull,
    this.boxPadding,
    this.pointPadding,
    this.maxOverlaps,
    this.minSegmentLength,
    this.direction
  ];
}

export class StatsConfigCard extends FormattingSettingsCard {
  smoothMethod = new formattingSettings.ItemDropdown({
    name: "smoothMethod",
    displayName: "Smoother (stat_smooth)",
    items: [
      { value: "none", displayName: "None" },
      { value: "ols", displayName: "OLS Linear + 95% CI" },
      { value: "loess", displayName: "LOESS Smoother" }
    ],
    value: { value: "none", displayName: "None" }
  });
  overdispersion = new formattingSettings.ToggleSwitch({
    name: "overdispersion",
    displayName: "Funnel Overdispersion (phi)",
    value: false
  });
  clusterMethod = new formattingSettings.ItemDropdown({
    name: "clusterMethod",
    displayName: "Cluster Method (hclust)",
    items: [
      { value: "ward", displayName: "Ward.D2" },
      { value: "complete", displayName: "Complete" },
      { value: "average", displayName: "Average (UPGMA)" },
      { value: "none", displayName: "No Clustering" }
    ],
    value: { value: "ward", displayName: "Ward.D2" }
  });
  showRiskTable = new formattingSettings.ToggleSwitch({
    name: "showRiskTable",
    displayName: "KM Number-at-Risk Table",
    value: true
  });

  name = "statsConfig";
  displayName = "Statistical Transforms";
  slices: Array<FormattingSettingsSlice> = [
    this.smoothMethod,
    this.overdispersion,
    this.clusterMethod,
    this.showRiskTable
  ];
}

export class FacetConfigCard extends FormattingSettingsCard {
  mode = new formattingSettings.ItemDropdown({
    name: "mode",
    displayName: "Facet Mode",
    items: [
      { value: "none", displayName: "None" },
      { value: "wrap", displayName: "Facet Wrap" },
      { value: "grid", displayName: "Facet Grid" }
    ],
    value: { value: "none", displayName: "None" }
  });
  ncol = new formattingSettings.NumUpDown({
    name: "ncol",
    displayName: "Facet Columns (ncol)",
    value: 2
  });
  scales = new formattingSettings.ItemDropdown({
    name: "scales",
    displayName: "Panel Scales",
    items: [
      { value: "fixed", displayName: "Fixed Scales" },
      { value: "free", displayName: "Free X & Y" },
      { value: "free_x", displayName: "Free X" },
      { value: "free_y", displayName: "Free Y" }
    ],
    value: { value: "fixed", displayName: "Fixed Scales" }
  });

  name = "facetConfig";
  displayName = "Facet Layout";
  slices: Array<FormattingSettingsSlice> = [this.mode, this.ncol, this.scales];
}

export class DataReductionCard extends FormattingSettingsCard {
  maxRows = new formattingSettings.NumUpDown({
    name: "maxRows",
    displayName: "Max Rows (Pagination Cap)",
    value: DATA_REDUCTION_DEFAULTS.maxRows
  });
  canvasThreshold = new formattingSettings.NumUpDown({
    name: "canvasThreshold",
    displayName: "Hybrid Canvas Threshold",
    value: DATA_REDUCTION_DEFAULTS.canvasThreshold
  });

  name = "dataReductionConfig";
  displayName = "Data & Rendering";
  slices: Array<FormattingSettingsSlice> = [this.maxRows, this.canvasThreshold];
}

export class ClinicalConfigCard extends FormattingSettingsCard {
  comparisonTest = new formattingSettings.ItemDropdown({
    name: "comparisonTest",
    displayName: "Comparison Test",
    items: [
      { value: "wilcoxon", displayName: "Wilcoxon Rank-Sum" },
      { value: "welch_t", displayName: "Welch's t-test" },
      { value: "kruskal", displayName: "Kruskal-Wallis" }
    ],
    value: { value: "wilcoxon", displayName: "Wilcoxon Rank-Sum" }
  });

  pAdjustMethod = new formattingSettings.ItemDropdown({
    name: "pAdjustMethod",
    displayName: "P-Value Adjustment",
    items: [
      { value: "BH", displayName: "Benjamini-Hochberg (FDR)" },
      { value: "holm", displayName: "Holm-Bonferroni" },
      { value: "bonferroni", displayName: "Bonferroni" },
      { value: "none", displayName: "None (Unadjusted)" }
    ],
    value: { value: "BH", displayName: "Benjamini-Hochberg (FDR)" }
  });

  pAdjustScope = new formattingSettings.ItemDropdown({
    name: "pAdjustScope",
    displayName: "Adjustment Scope",
    items: [
      { value: "panel", displayName: "Per Panel" },
      { value: "facet", displayName: "Across All Facets" }
    ],
    value: { value: "panel", displayName: "Per Panel" }
  });

  showRecistLines = new formattingSettings.ToggleSwitch({
    name: "showRecistLines",
    displayName: "Show RECIST Lines (-30%/+20%)",
    value: true
  });

  showYoudenLabel = new formattingSettings.ToggleSwitch({
    name: "showYoudenLabel",
    displayName: "Show Youden Optimal Label",
    value: true
  });

  rocCurveMode = new formattingSettings.ItemDropdown({
    name: "rocCurveMode",
    displayName: "ROC / PR Mode",
    items: [
      { value: "roc", displayName: "ROC Curve" },
      { value: "pr", displayName: "Precision-Recall Curve" }
    ],
    value: { value: "roc", displayName: "ROC Curve" }
  });

  showBracketsOnDistributions = new formattingSettings.ToggleSwitch({
    name: "showBracketsOnDistributions",
    displayName: "Brackets on Violin / Raincloud",
    value: false
  });

  name = "clinicalConfig";
  displayName = "Clinical & Biostats";
  slices: Array<FormattingSettingsSlice> = [
    this.comparisonTest,
    this.pAdjustMethod,
    this.pAdjustScope,
    this.showRecistLines,
    this.showYoudenLabel,
    this.rocCurveMode,
    this.showBracketsOnDistributions
  ];
}

export class SpcConfigCard extends FormattingSettingsCard {
  spcChartType = new formattingSettings.ItemDropdown({
    name: "spcChartType",
    displayName: "SPC Chart Type",
    items: [
      { value: "xmr", displayName: "XmR (Individuals & Moving Range)" },
      { value: "xbar_r", displayName: "Xbar-R (Mean & Range)" },
      { value: "xbar_s", displayName: "Xbar-S (Mean & Std Dev)" },
      { value: "p", displayName: "p-Chart (Proportions)" },
      { value: "np", displayName: "np-Chart (Defective Counts)" },
      { value: "c", displayName: "c-Chart (Incident Counts)" },
      { value: "u", displayName: "u-Chart (Rates per Unit)" },
      { value: "laney_p", displayName: "Laney p'-Chart (Overdispersed)" },
      { value: "laney_u", displayName: "Laney u'-Chart (Overdispersed)" },
      { value: "ewma", displayName: "EWMA (Exponentially Weighted)" },
      { value: "cusum", displayName: "CUSUM (Tabular Cumulative Sum)" }
    ],
    value: { value: "xmr", displayName: "XmR (Individuals & Moving Range)" }
  });

  ruleSet = new formattingSettings.ItemDropdown({
    name: "ruleSet",
    displayName: "Special-Cause Rule Set",
    items: [
      { value: "nelson_8", displayName: "Nelson Rules (1-8)" },
      { value: "western_electric", displayName: "Western Electric Rules" },
      { value: "anhoj", displayName: "Anhøj Run Rules (qicharts2)" },
      { value: "nhs_mdc", displayName: "NHS Making Data Count" }
    ],
    value: { value: "nelson_8", displayName: "Nelson Rules (1-8)" }
  });

  improvementDirection = new formattingSettings.ItemDropdown({
    name: "improvementDirection",
    displayName: "Improvement Direction",
    items: [
      { value: "neutral", displayName: "Neutral (No Polarity)" },
      { value: "increase", displayName: "Higher Is Better" },
      { value: "decrease", displayName: "Lower Is Better" }
    ],
    value: { value: "neutral", displayName: "Neutral (No Polarity)" }
  });

  targetValue = new formattingSettings.NumUpDown({
    name: "targetValue",
    displayName: "Target Value (Optional)",
    value: undefined as unknown as number
  });

  showMdcIcons = new formattingSettings.ToggleSwitch({
    name: "showMdcIcons",
    displayName: "Show NHS MDC Badges",
    value: true
  });

  showSecondaryPanel = new formattingSettings.ToggleSwitch({
    name: "showSecondaryPanel",
    displayName: "Show Secondary Panel (MR/R/S/CUSUM)",
    value: true
  });

  ewmaLambda = new formattingSettings.NumUpDown({
    name: "ewmaLambda",
    displayName: "EWMA Lambda (0.05-1.0)",
    value: DEFAULT_GG_SPC_CONFIG.ewmaLambda
  });

  ewmaL = new formattingSettings.NumUpDown({
    name: "ewmaL",
    displayName: "EWMA Width L (1.0-5.0)",
    value: DEFAULT_GG_SPC_CONFIG.ewmaL
  });

  cusumK = new formattingSettings.NumUpDown({
    name: "cusumK",
    displayName: "CUSUM Allowance k (0.1-3.0)",
    value: DEFAULT_GG_SPC_CONFIG.cusumK
  });

  cusumH = new formattingSettings.NumUpDown({
    name: "cusumH",
    displayName: "CUSUM Decision h (1.0-15.0)",
    value: DEFAULT_GG_SPC_CONFIG.cusumH
  });

  name = "spcConfig";
  displayName = "SPC & Quality Control";
  slices: Array<FormattingSettingsSlice> = [
    this.spcChartType,
    this.ruleSet,
    this.improvementDirection,
    this.targetValue,
    this.showMdcIcons,
    this.showSecondaryPanel,
    this.ewmaLambda,
    this.ewmaL,
    this.cusumK,
    this.cusumH
  ];
}

export class AnalyticsConfigCard extends FormattingSettingsCard {
  correlationMethod = new formattingSettings.ItemDropdown({
    name: "correlationMethod",
    displayName: "Correlation Method",
    items: [
      { value: "pearson", displayName: "Pearson (Linear)" },
      { value: "spearman", displayName: "Spearman (Rank)" }
    ],
    value: { value: "pearson", displayName: "Pearson (Linear)" }
  });

  correlationLayout = new formattingSettings.ItemDropdown({
    name: "correlationLayout",
    displayName: "Correlation Layout",
    items: [
      { value: "full", displayName: "Full Matrix" },
      { value: "upper", displayName: "Upper Triangle" },
      { value: "lower", displayName: "Lower Triangle" }
    ],
    value: { value: "full", displayName: "Full Matrix" }
  });

  projectionMethod = new formattingSettings.ItemDropdown({
    name: "projectionMethod",
    displayName: "Projection Method",
    items: [
      { value: "pca", displayName: "PCA" },
      { value: "umap", displayName: "UMAP" }
    ],
    value: { value: "pca", displayName: "PCA" }
  });

  showConfidenceEllipses = new formattingSettings.ToggleSwitch({
    name: "showConfidenceEllipses",
    displayName: "Show Confidence Ellipses",
    value: DEFAULT_GG_ANALYTICS_CONFIG.showConfidenceEllipses
  });

  shapMode = new formattingSettings.ItemDropdown({
    name: "shapMode",
    displayName: "SHAP Mode",
    items: [
      { value: "beeswarm", displayName: "Beeswarm" },
      { value: "waterfall", displayName: "Waterfall" }
    ],
    value: { value: "beeswarm", displayName: "Beeswarm" }
  });

  categoricalMode = new formattingSettings.ItemDropdown({
    name: "categoricalMode",
    displayName: "Categorical Mode",
    items: [
      { value: "alluvial", displayName: "Alluvial / Sankey" },
      { value: "mosaic", displayName: "Mosaic Plot" }
    ],
    value: { value: "alluvial", displayName: "Alluvial / Sankey" }
  });

  densityMode = new formattingSettings.ItemDropdown({
    name: "densityMode",
    displayName: "Density Mode",
    items: [
      { value: "hexbin", displayName: "Hexbin" },
      { value: "contour", displayName: "2D Contour" },
      { value: "both", displayName: "Hexbin + Contour" }
    ],
    value: { value: "hexbin", displayName: "Hexbin" }
  });

  enableBrushLasso = new formattingSettings.ToggleSwitch({
    name: "enableBrushLasso",
    displayName: "Enable Brush Lasso",
    value: DEFAULT_GG_ANALYTICS_CONFIG.enableBrushLasso
  });

  name = "analyticsConfig";
  displayName = "Analytics & Interactivity";
  slices: Array<FormattingSettingsSlice> = [
    this.correlationMethod,
    this.correlationLayout,
    this.projectionMethod,
    this.showConfidenceEllipses,
    this.shapMode,
    this.categoricalMode,
    this.densityMode,
    this.enableBrushLasso
  ];
}

export class ClinicalV4ConfigCard extends FormattingSettingsCard {
  competingRiskMode = new formattingSettings.ItemDropdown({
    name: "competingRiskMode",
    displayName: "Competing Risks Mode",
    items: [
      { value: "cif", displayName: "Aalen-Johansen CIF" },
      { value: "rmst", displayName: "RMST Comparison" }
    ],
    value: { value: "cif", displayName: "Aalen-Johansen CIF" }
  });

  causeOfInterest = new formattingSettings.NumUpDown({
    name: "causeOfInterest",
    displayName: "Cause of Interest Code",
    value: DEFAULT_GG_CLINICAL_V4_CONFIG.causeOfInterest
  });

  rmstTau = new formattingSettings.NumUpDown({
    name: "rmstTau",
    displayName: "RMST Horizon (τ, blank = auto)",
    value: undefined as unknown as number
  });

  calibrationDcaMode = new formattingSettings.ItemDropdown({
    name: "calibrationDcaMode",
    displayName: "Calibration / DCA Mode",
    items: [
      { value: "both", displayName: "Calibration + DCA" },
      { value: "calibration", displayName: "Calibration Curve" },
      { value: "dca", displayName: "Decision Curve (DCA)" }
    ],
    value: { value: "both", displayName: "Calibration + DCA" }
  });

  calibrationBins = new formattingSettings.NumUpDown({
    name: "calibrationBins",
    displayName: "Calibration Bins",
    value: DEFAULT_GG_CLINICAL_V4_CONFIG.calibrationBins
  });

  doseResponseModel = new formattingSettings.ItemDropdown({
    name: "doseResponseModel",
    displayName: "Dose-Response Model",
    items: [
      { value: "4pl", displayName: "4PL Hill" },
      { value: "5pl", displayName: "5PL Asymmetric Hill" }
    ],
    value: { value: "4pl", displayName: "4PL Hill" }
  });

  doseMolarScale = new formattingSettings.NumUpDown({
    name: "doseMolarScale",
    displayName: "Dose Molar Scale (e.g. 1e-6 = µM)",
    value: DEFAULT_GG_CLINICAL_V4_CONFIG.doseMolarScale
  });

  pkpdMode = new formattingSettings.ItemDropdown({
    name: "pkpdMode",
    displayName: "PK/PD & Spider Mode",
    items: [
      { value: "vpc", displayName: "PK/PD VPC (p5/p50/p95)" },
      { value: "spider", displayName: "Oncology Spider (RECIST)" }
    ],
    value: { value: "vpc", displayName: "PK/PD VPC (p5/p50/p95)" }
  });

  heorMode = new formattingSettings.ItemDropdown({
    name: "heorMode",
    displayName: "HEOR Mode",
    items: [
      { value: "ce_plane", displayName: "Cost-Effectiveness Plane" },
      { value: "ceac", displayName: "CEAC Acceptability Curve" }
    ],
    value: { value: "ce_plane", displayName: "Cost-Effectiveness Plane" }
  });

  heorWtp = new formattingSettings.NumUpDown({
    name: "heorWtp",
    displayName: "HEOR WTP Threshold",
    value: DEFAULT_GG_CLINICAL_V4_CONFIG.heorWtp ?? 50000
  });

  name = "clinicalV4";
  displayName = "Clinical v4 & Regulated";
  slices: Array<FormattingSettingsSlice> = [
    this.competingRiskMode,
    this.causeOfInterest,
    this.rmstTau,
    this.calibrationDcaMode,
    this.calibrationBins,
    this.doseResponseModel,
    this.doseMolarScale,
    this.pkpdMode,
    this.heorMode,
    this.heorWtp
  ];
}

export class QualityV4ConfigCard extends FormattingSettingsCard {
  capabilityMode = new formattingSettings.ItemDropdown({
    name: "capabilityMode",
    displayName: "Capability Mode",
    items: [
      { value: "normal", displayName: "Normal (Cp/Cpk/Pp/Ppk)" },
      { value: "non_normal", displayName: "Non-Normal (Box-Cox + Clements)" }
    ],
    value: { value: "normal", displayName: "Normal (Cp/Cpk/Pp/Ppk)" }
  });

  specLsl = new formattingSettings.NumUpDown({
    name: "specLsl",
    displayName: "Lower Spec Limit (LSL)",
    value: undefined as unknown as number
  });

  specUsl = new formattingSettings.NumUpDown({
    name: "specUsl",
    displayName: "Upper Spec Limit (USL)",
    value: undefined as unknown as number
  });

  specTarget = new formattingSettings.NumUpDown({
    name: "specTarget",
    displayName: "Spec Target (T)",
    value: undefined as unknown as number
  });

  mspcMode = new formattingSettings.ItemDropdown({
    name: "mspcMode",
    displayName: "Multivariate SPC Mode",
    items: [
      { value: "hotelling_t2", displayName: "Hotelling T2 + MYT" },
      { value: "mewma", displayName: "MEWMA (Lowry 1992)" }
    ],
    value: { value: "hotelling_t2", displayName: "Hotelling T2 + MYT" }
  });

  mspcPhase1Count = new formattingSettings.NumUpDown({
    name: "mspcPhase1Count",
    displayName: "MSPC Phase I Baseline Count",
    value: undefined as unknown as number
  });

  mspcAlpha = new formattingSettings.NumUpDown({
    name: "mspcAlpha",
    displayName: "MSPC Alpha (False Alarm)",
    value: DEFAULT_GG_QUALITY_V4_CONFIG.mspcAlpha
  });

  mewmaR = new formattingSettings.NumUpDown({
    name: "mewmaR",
    displayName: "MEWMA Smoothing (r)",
    value: DEFAULT_GG_QUALITY_V4_CONFIG.mewmaR
  });

  gageRrAlphaInt = new formattingSettings.NumUpDown({
    name: "gageRrAlphaInt",
    displayName: "Gage R&R Pooling Alpha",
    value: DEFAULT_GG_QUALITY_V4_CONFIG.gageRrAlphaInt
  });

  gageRrTolerance = new formattingSettings.NumUpDown({
    name: "gageRrTolerance",
    displayName: "Gage R&R Tolerance (USL-LSL)",
    value: undefined as unknown as number
  });

  name = "qualityV4";
  displayName = "Quality v4 (Capability/MSPC/MSA)";
  slices: Array<FormattingSettingsSlice> = [
    this.capabilityMode,
    this.specLsl,
    this.specUsl,
    this.specTarget,
    this.mspcMode,
    this.mspcPhase1Count,
    this.mspcAlpha,
    this.mewmaR,
    this.gageRrAlphaInt,
    this.gageRrTolerance
  ];
}

export class AccessibilityConfigCard extends FormattingSettingsCard {
  showAccessibleTableToggle = new formattingSettings.ToggleSwitch({
    name: "showAccessibleTableToggle",
    displayName: "WCAG 2.2 Accessible Table Toggle",
    value: DEFAULT_GG_ACCESSIBILITY_CONFIG.showAccessibleTableToggle
  });

  name = "accessibility";
  displayName = "Accessibility (WCAG 2.2 AA)";
  slices: Array<FormattingSettingsSlice> = [this.showAccessibleTableToggle];
}

export class FinanceV5ConfigCard extends FormattingSettingsCard {
  riskFreeRate = new formattingSettings.NumUpDown({
    name: "riskFreeRate",
    displayName: "Risk-Free Rate",
    value: DEFAULT_GG_FINANCE_V5_CONFIG.riskFreeRate
  });
  varConfidence = new formattingSettings.NumUpDown({
    name: "varConfidence",
    displayName: "VaR / CVaR Confidence",
    value: DEFAULT_GG_FINANCE_V5_CONFIG.varConfidence
  });
  bridgeShowPct = new formattingSettings.ToggleSwitch({
    name: "bridgeShowPct",
    displayName: "Show % Variance on Bridge",
    value: DEFAULT_GG_FINANCE_V5_CONFIG.bridgeShowPct
  });
  nssMode = new formattingSettings.ItemDropdown({
    name: "nssMode",
    displayName: "Yield Curve Mode",
    items: [
      { value: "curve", displayName: "Yield Curve (NSS Fit)" },
      { value: "spread", displayName: "Term Spreads (bp)" }
    ],
    value: { value: "curve", displayName: "Yield Curve (NSS Fit)" }
  });
  bollingerWindow = new formattingSettings.NumUpDown({
    name: "bollingerWindow",
    displayName: "Bollinger Window",
    value: DEFAULT_GG_FINANCE_V5_CONFIG.bollingerWindow ?? 20
  });
  bollingerK = new formattingSettings.NumUpDown({
    name: "bollingerK",
    displayName: "Bollinger Std Dev (k)",
    value: DEFAULT_GG_FINANCE_V5_CONFIG.bollingerK ?? 2
  });
  bulletVintageMode = new formattingSettings.ItemDropdown({
    name: "bulletVintageMode",
    displayName: "Bullet / Vintage Mode",
    items: [
      { value: "bullet", displayName: "IBCS Bullet Chart" },
      { value: "vintage", displayName: "Credit Vintage Curves" }
    ],
    value: { value: "bullet", displayName: "IBCS Bullet Chart" }
  });

  name = "financeV5";
  displayName = "Finance & Risk (v5)";
  slices: Array<FormattingSettingsSlice> = [
    this.riskFreeRate,
    this.varConfidence,
    this.bridgeShowPct,
    this.nssMode,
    this.bollingerWindow,
    this.bollingerK,
    this.bulletVintageMode
  ];
}

export class OmicsV5ConfigCard extends FormattingSettingsCard {
  gwasGenomeWideP = new formattingSettings.NumUpDown({
    name: "gwasGenomeWideP",
    displayName: "Genome-Wide p Threshold",
    value: DEFAULT_GG_OMICS_V5_CONFIG.gwasGenomeWideP
  });
  gwasSuggestiveP = new formattingSettings.NumUpDown({
    name: "gwasSuggestiveP",
    displayName: "Suggestive p Threshold",
    value: DEFAULT_GG_OMICS_V5_CONFIG.gwasSuggestiveP
  });
  showQqInset = new formattingSettings.ToggleSwitch({
    name: "showQqInset",
    displayName: "Show Q-Q Inset (λGC)",
    value: DEFAULT_GG_OMICS_V5_CONFIG.showQqInset
  });
  gseaMode = new formattingSettings.ItemDropdown({
    name: "gseaMode",
    displayName: "GSEA / MA Mode",
    items: [
      { value: "gsea", displayName: "GSEA Running ES" },
      { value: "ma", displayName: "MA Plot (log2FC vs A)" }
    ],
    value: { value: "gsea", displayName: "GSEA Running ES" }
  });
  phyloLayout = new formattingSettings.ItemDropdown({
    name: "phyloLayout",
    displayName: "Phylogenetic Tree Layout",
    items: [
      { value: "rectangular", displayName: "Rectangular Cladogram" },
      { value: "radial", displayName: "Radial / Circular Tree" }
    ],
    value: { value: "rectangular", displayName: "Rectangular Cladogram" }
  });

  name = "omicsV5";
  displayName = "Genomics & Omics (v5)";
  slices: Array<FormattingSettingsSlice> = [
    this.gwasGenomeWideP,
    this.gwasSuggestiveP,
    this.showQqInset,
    this.gseaMode,
    this.phyloLayout
  ];
}

export class ReliabilityV5ConfigCard extends FormattingSettingsCard {
  paretoMode = new formattingSettings.ItemDropdown({
    name: "paretoMode",
    displayName: "Pareto / Lorenz Mode",
    items: [
      { value: "pareto", displayName: "Pareto 80/20 (ABC)" },
      { value: "lorenz", displayName: "Lorenz Curve & Gini" }
    ],
    value: { value: "pareto", displayName: "Pareto 80/20 (ABC)" }
  });
  paretoThresholdPct = new formattingSettings.NumUpDown({
    name: "paretoThresholdPct",
    displayName: "Vital-Few Cutoff (%)",
    value: DEFAULT_GG_RELIABILITY_V5_CONFIG.paretoThresholdPct
  });
  weibullConfidence = new formattingSettings.NumUpDown({
    name: "weibullConfidence",
    displayName: "Weibull Confidence",
    value: DEFAULT_GG_RELIABILITY_V5_CONFIG.weibullConfidence
  });
  polarBins = new formattingSettings.NumUpDown({
    name: "polarBins",
    displayName: "Polar Rose Bins",
    value: DEFAULT_GG_RELIABILITY_V5_CONFIG.polarBins
  });
  ishikawaRulMode = new formattingSettings.ItemDropdown({
    name: "ishikawaRulMode",
    displayName: "Ishikawa / OEE / RUL Mode",
    items: [
      { value: "oee", displayName: "OEE Loss Waterfall" },
      { value: "ishikawa", displayName: "Ishikawa 6M Fishbone" },
      { value: "rul", displayName: "Remaining Useful Life (RUL)" }
    ],
    value: { value: "oee", displayName: "OEE Loss Waterfall" }
  });
  rulThreshold = new formattingSettings.NumUpDown({
    name: "rulThreshold",
    displayName: "RUL Failure Threshold",
    value: undefined as unknown as number
  });

  name = "reliabilityV5";
  displayName = "Reliability & Operations (v5)";
  slices: Array<FormattingSettingsSlice> = [
    this.paretoMode,
    this.paretoThresholdPct,
    this.weibullConfidence,
    this.polarBins,
    this.ishikawaRulMode,
    this.rulThreshold
  ];
}

export class NetworkV5ConfigCard extends FormattingSettingsCard {
  networkLayout = new formattingSettings.ItemDropdown({
    name: "networkLayout",
    displayName: "Network Layout",
    items: [
      { value: "force", displayName: "Force-Directed (Mulberry32)" },
      { value: "circular", displayName: "Circular Layout" }
    ],
    value: { value: "force", displayName: "Force-Directed (Mulberry32)" }
  });
  stlMode = new formattingSettings.ItemDropdown({
    name: "stlMode",
    displayName: "Time-Series Mode",
    items: [
      { value: "stl", displayName: "STL Decomposition" },
      { value: "acf_pacf", displayName: "ACF & PACF" }
    ],
    value: { value: "stl", displayName: "STL Decomposition" }
  });
  stlPeriod = new formattingSettings.NumUpDown({
    name: "stlPeriod",
    displayName: "Seasonal Period",
    value: DEFAULT_GG_NETWORK_V5_CONFIG.stlPeriod
  });
  hexMapPreset = new formattingSettings.ItemDropdown({
    name: "hexMapPreset",
    displayName: "Offline Hex Map",
    items: [
      { value: "auto", displayName: "Auto-Detect" },
      { value: "us_states", displayName: "US States (51)" },
      { value: "sg_areas", displayName: "Singapore Planning Areas (28)" },
      { value: "eu_27", displayName: "EU-27 Member States (27)" },
      { value: "uk_regions", displayName: "UK ITL1 Regions (12)" },
      { value: "asean_10", displayName: "ASEAN-10 Countries (10)" },
      { value: "world_iso", displayName: "World ISO-2/3 (45)" },
      { value: "world_regions", displayName: "World Regions (30)" }
    ],
    value: { value: "auto", displayName: "Auto-Detect" }
  });
  policyMode = new formattingSettings.ItemDropdown({
    name: "policyMode",
    displayName: "Calendar / Horizon / Pyramid",
    items: [
      { value: "calendar", displayName: "Calendar Heatmap" },
      { value: "horizon", displayName: "Horizon Band Chart" },
      { value: "pyramid", displayName: "Population Pyramid" }
    ],
    value: { value: "calendar", displayName: "Calendar Heatmap" }
  });
  horizonBands = new formattingSettings.NumUpDown({
    name: "horizonBands",
    displayName: "Horizon Bands",
    value: DEFAULT_GG_NETWORK_V5_CONFIG.horizonBands ?? 3
  });

  name = "networkV5";
  displayName = "Network, Causal & TS (v5)";
  slices: Array<FormattingSettingsSlice> = [
    this.networkLayout,
    this.stlMode,
    this.stlPeriod,
    this.hexMapPreset,
    this.policyMode,
    this.horizonBands
  ];
}

export class MlopsV6ConfigCard extends FormattingSettingsCard {
  evalMode = new formattingSettings.ItemDropdown({
    name: "evalMode",
    displayName: "Evaluation Mode",
    items: [
      { value: "confusion", displayName: "Confusion Matrix" },
      { value: "gain", displayName: "Cumulative Gain & KS" },
      { value: "lift", displayName: "Decile Lift Chart" }
    ],
    value: { value: "confusion", displayName: "Confusion Matrix" }
  });
  iceCentered = new formattingSettings.ToggleSwitch({
    name: "iceCentered",
    displayName: "Centered ICE (c-ICE)",
    value: DEFAULT_GG_MLOPS_V6_CONFIG.iceCentered
  });
  psiWarnThreshold = new formattingSettings.NumUpDown({
    name: "psiWarnThreshold",
    displayName: "PSI Warning Threshold",
    value: DEFAULT_GG_MLOPS_V6_CONFIG.psiWarnThreshold
  });
  psiAlertThreshold = new formattingSettings.NumUpDown({
    name: "psiAlertThreshold",
    displayName: "PSI Alert Threshold",
    value: DEFAULT_GG_MLOPS_V6_CONFIG.psiAlertThreshold
  });
  abAlpha = new formattingSettings.NumUpDown({
    name: "abAlpha",
    displayName: "Sequential Alpha (α)",
    value: DEFAULT_GG_MLOPS_V6_CONFIG.abAlpha
  });

  name = "mlopsV6";
  displayName = "MLOps & Experimentation (v6)";
  slices: Array<FormattingSettingsSlice> = [
    this.evalMode,
    this.iceCentered,
    this.psiWarnThreshold,
    this.psiAlertThreshold,
    this.abAlpha
  ];
}

export class AxisStylingCard extends FormattingSettingsCard {
  customXTitle = new formattingSettings.TextInput({
    name: "customXTitle",
    displayName: "Custom X Axis Title",
    placeholder: "Use column name",
    value: DEFAULT_GG_STYLING_CONFIG.customXTitle
  });
  customYTitle = new formattingSettings.TextInput({
    name: "customYTitle",
    displayName: "Custom Y Axis Title",
    placeholder: "Use column name",
    value: DEFAULT_GG_STYLING_CONFIG.customYTitle
  });
  yMin = new formattingSettings.NumUpDown({
    name: "yMin",
    displayName: "Y Axis Min (optional)",
    value: DEFAULT_GG_STYLING_CONFIG.yMin as unknown as number
  });
  yMax = new formattingSettings.NumUpDown({
    name: "yMax",
    displayName: "Y Axis Max (optional)",
    value: DEFAULT_GG_STYLING_CONFIG.yMax as unknown as number
  });
  refLineY = new formattingSettings.NumUpDown({
    name: "refLineY",
    displayName: "Horizontal Ref Line (Y)",
    value: DEFAULT_GG_STYLING_CONFIG.refLineY as unknown as number
  });
  refLineYLabel = new formattingSettings.TextInput({
    name: "refLineYLabel",
    displayName: "Ref Line Y Label",
    placeholder: "e.g. Target",
    value: DEFAULT_GG_STYLING_CONFIG.refLineYLabel
  });
  refLineX = new formattingSettings.NumUpDown({
    name: "refLineX",
    displayName: "Vertical Ref Line (X)",
    value: DEFAULT_GG_STYLING_CONFIG.refLineX as unknown as number
  });
  refLineXLabel = new formattingSettings.TextInput({
    name: "refLineXLabel",
    displayName: "Ref Line X Label",
    placeholder: "e.g. Launch",
    value: DEFAULT_GG_STYLING_CONFIG.refLineXLabel
  });
  fontScale = new formattingSettings.NumUpDown({
    name: "fontScale",
    displayName: "Font Scale (0.75–1.5)",
    value: DEFAULT_GG_STYLING_CONFIG.fontScale
  });
  legendPosition = new formattingSettings.ItemDropdown({
    name: "legendPosition",
    displayName: "Legend Position",
    items: [
      { value: "auto", displayName: "Auto" },
      { value: "top", displayName: "Top" },
      { value: "right", displayName: "Right" },
      { value: "bottom", displayName: "Bottom" },
      { value: "hidden", displayName: "Hidden" }
    ],
    value: { value: "auto", displayName: "Auto" }
  });
  yScaleType = new formattingSettings.ItemDropdown({
    name: "yScaleType",
    displayName: "Y-Axis Scale",
    items: [
      { value: "linear", displayName: "Linear" },
      { value: "log10", displayName: "Log10 (positive values)" },
      { value: "sqrt", displayName: "Square Root" }
    ],
    value: { value: "linear", displayName: "Linear" }
  });
  reverseY = new formattingSettings.ToggleSwitch({
    name: "reverseY",
    displayName: "Reverse Y-Axis",
    value: DEFAULT_GG_STYLING_CONFIG.reverseY ?? false
  });
  showDataLabels = new formattingSettings.ToggleSwitch({
    name: "showDataLabels",
    displayName: "Show Data Labels",
    value: DEFAULT_GG_STYLING_CONFIG.showDataLabels ?? false
  });
  categorySort = new formattingSettings.ItemDropdown({
    name: "categorySort",
    displayName: "Category Sort Order",
    items: [
      { value: "data", displayName: "Data Order" },
      { value: "alpha_asc", displayName: "Label A → Z" },
      { value: "alpha_desc", displayName: "Label Z → A" },
      { value: "value_desc", displayName: "Value Descending" },
      { value: "value_asc", displayName: "Value Ascending" }
    ],
    value: { value: "data", displayName: "Data Order" }
  });
  annotationsJson = new formattingSettings.TextInput({
    name: "annotationsJson",
    displayName: "Callout Annotations JSON",
    placeholder: "[{\"x\":0,\"y\":0,\"text\":\"Note\"}]",
    value: DEFAULT_GG_STYLING_CONFIG.annotationsJson ?? ""
  });

  name = "axisStyling";
  displayName = "Axis & Reference Lines";
  slices: Array<FormattingSettingsSlice> = [
    this.customXTitle,
    this.customYTitle,
    this.yMin,
    this.yMax,
    this.yScaleType,
    this.reverseY,
    this.showDataLabels,
    this.categorySort,
    this.refLineY,
    this.refLineYLabel,
    this.refLineX,
    this.refLineXLabel,
    this.annotationsJson,
    this.fontScale,
    this.legendPosition
  ];
}

export class DataColorsCard extends FormattingSettingsCard {
  series1 = new formattingSettings.ColorPicker({ name: "series1", displayName: "Series 1", value: { value: "" } });
  series2 = new formattingSettings.ColorPicker({ name: "series2", displayName: "Series 2", value: { value: "" } });
  series3 = new formattingSettings.ColorPicker({ name: "series3", displayName: "Series 3", value: { value: "" } });
  series4 = new formattingSettings.ColorPicker({ name: "series4", displayName: "Series 4", value: { value: "" } });
  series5 = new formattingSettings.ColorPicker({ name: "series5", displayName: "Series 5", value: { value: "" } });
  series6 = new formattingSettings.ColorPicker({ name: "series6", displayName: "Series 6", value: { value: "" } });
  series7 = new formattingSettings.ColorPicker({ name: "series7", displayName: "Series 7", value: { value: "" } });
  series8 = new formattingSettings.ColorPicker({ name: "series8", displayName: "Series 8", value: { value: "" } });

  name = "dataColors";
  displayName = "Data Colors (Series Overrides)";
  slices: Array<FormattingSettingsSlice> = [
    this.series1,
    this.series2,
    this.series3,
    this.series4,
    this.series5,
    this.series6,
    this.series7,
    this.series8
  ];

  public applyCategoryLabels(categories: readonly string[]): void {
    const pickers = [
      this.series1,
      this.series2,
      this.series3,
      this.series4,
      this.series5,
      this.series6,
      this.series7,
      this.series8
    ];
    const visibleCount = Math.min(pickers.length, Math.max(3, categories.length));
    for (let i = 0; i < pickers.length; i++) {
      const cat = categories[i];
      pickers[i].displayName = cat && cat.trim().length > 0 ? cat : `Series ${i + 1}`;
      pickers[i].visible = i < visibleCount;
    }
  }
}

export class SurveyEconV7ConfigCard extends FormattingSettingsCard {
  likertNeutralSplit = new formattingSettings.ToggleSwitch({
    name: "likertNeutralSplit",
    displayName: "Split Neutral 50/50",
    value: DEFAULT_GG_SURVEY_ECON_V7_CONFIG.likertNeutralSplit
  });
  didRefPeriod = new formattingSettings.NumUpDown({
    name: "didRefPeriod",
    displayName: "DiD Reference Period (t)",
    value: DEFAULT_GG_SURVEY_ECON_V7_CONFIG.didRefPeriod
  });
  coefNullValue = new formattingSettings.NumUpDown({
    name: "coefNullValue",
    displayName: "Null Reference Value (0 or 1)",
    value: DEFAULT_GG_SURVEY_ECON_V7_CONFIG.coefNullValue
  });
  pbMethod = new formattingSettings.ItemDropdown({
    name: "pbMethod",
    displayName: "Regression Method",
    items: [
      { value: "passing_bablok", displayName: "Passing-Bablok (Non-Parametric)" },
      { value: "deming", displayName: "Deming Regression (Orthogonal)" }
    ],
    value: { value: "passing_bablok", displayName: "Passing-Bablok (Non-Parametric)" }
  });
  demingLambda = new formattingSettings.NumUpDown({
    name: "demingLambda",
    displayName: "Deming Variance Ratio (λ)",
    value: DEFAULT_GG_SURVEY_ECON_V7_CONFIG.demingLambda
  });
  bivariatePalette = new formattingSettings.ItemDropdown({
    name: "bivariatePalette",
    displayName: "3×3 Bivariate Palette",
    items: [
      { value: "teal_plum", displayName: "Teal / Plum" },
      { value: "blue_orange", displayName: "Blue / Orange" },
      { value: "green_magenta", displayName: "Green / Magenta" }
    ],
    value: { value: "teal_plum", displayName: "Teal / Plum" }
  });
  taylorShowNegativeR = new formattingSettings.ToggleSwitch({
    name: "taylorShowNegativeR",
    displayName: "Taylor Show Negative r",
    value: DEFAULT_GG_SURVEY_ECON_V7_CONFIG.taylorShowNegativeR
  });

  name = "surveyEconV7";
  displayName = "Survey, Econ & v7 Options";
  slices: Array<FormattingSettingsSlice> = [
    this.likertNeutralSplit,
    this.didRefPeriod,
    this.coefNullValue,
    this.pbMethod,
    this.demingLambda,
    this.bivariatePalette,
    this.taylorShowNegativeR
  ];
}

export class EsgOpsV8ConfigCard extends FormattingSettingsCard {
  carbonPrice = new formattingSettings.NumUpDown({
    name: "carbonPrice",
    displayName: "Carbon Price ($/tCO₂e)",
    value: DEFAULT_GG_ESG_OPS_V8_CONFIG.carbonPrice
  });
  loadMode = new formattingSettings.ItemDropdown({
    name: "loadMode",
    displayName: "Load Chart Mode",
    items: [
      { value: "carpet", displayName: "Diurnal Carpet Heatmap" },
      { value: "duration", displayName: "Load Duration Curve" }
    ],
    value: { value: "carpet", displayName: "Diurnal Carpet Heatmap" }
  });
  freqMode = new formattingSettings.ItemDropdown({
    name: "freqMode",
    displayName: "Frequency Plot Mode",
    items: [
      { value: "bode", displayName: "Bode (Mag dB + Phase)" },
      { value: "nyquist", displayName: "Nyquist Complex Plane" }
    ],
    value: { value: "bode", displayName: "Bode (Mag dB + Phase)" }
  });
  rtWindowDays = new formattingSettings.NumUpDown({
    name: "rtWindowDays",
    displayName: "Rt Sliding Window (days)",
    value: DEFAULT_GG_ESG_OPS_V8_CONFIG.rtWindowDays
  });

  name = "esgOpsV8";
  displayName = "ESG, HR & Engineering (v8)";
  slices: Array<FormattingSettingsSlice> = [
    this.carbonPrice,
    this.loadMode,
    this.freqMode,
    this.rtWindowDays
  ];
}

export class EngV9ConfigCard extends FormattingSettingsCard {
  smithZ0 = new formattingSettings.NumUpDown({
    name: "smithZ0",
    displayName: "Smith Characteristic Z₀ (Ω)",
    value: DEFAULT_GG_ENG_V9_CONFIG.smithZ0
  });
  smithShowVswr = new formattingSettings.ToggleSwitch({
    name: "smithShowVswr",
    displayName: "Show VSWR Circles (1.5/2/3)",
    value: DEFAULT_GG_ENG_V9_CONFIG.smithShowVswr
  });
  odRegion = new formattingSettings.ItemDropdown({
    name: "odRegion",
    displayName: "OD Flow Region",
    items: [
      { value: "world", displayName: "World" },
      { value: "us", displayName: "United States" },
      { value: "europe", displayName: "Europe" },
      { value: "apac", displayName: "Asia-Pacific" }
    ],
    value: { value: "world", displayName: "World" }
  });
  odTopN = new formattingSettings.NumUpDown({
    name: "odTopN",
    displayName: "OD Top N Corridors",
    value: DEFAULT_GG_ENG_V9_CONFIG.odTopN
  });
  doeMode = new formattingSettings.ItemDropdown({
    name: "doeMode",
    displayName: "DOE / RSM Mode",
    items: [
      { value: "half_normal", displayName: "Half-Normal Effects (Lenth)" },
      { value: "rsm_contour", displayName: "RSM Quadratic Contour" }
    ],
    value: { value: "half_normal", displayName: "Half-Normal Effects (Lenth)" }
  });
  doeAlpha = new formattingSettings.NumUpDown({
    name: "doeAlpha",
    displayName: "Lenth Significance (α)",
    value: DEFAULT_GG_ENG_V9_CONFIG.doeAlpha
  });
  stripMaxAxes = new formattingSettings.NumUpDown({
    name: "stripMaxAxes",
    displayName: "Strip Max Y-Axes (2–4)",
    value: DEFAULT_GG_ENG_V9_CONFIG.stripMaxAxes
  });

  name = "engV9";
  displayName = "Engineering, Geo & DOE (v9)";
  slices: Array<FormattingSettingsSlice> = [
    this.smithZ0,
    this.smithShowVswr,
    this.odRegion,
    this.odTopN,
    this.doeMode,
    this.doeAlpha,
    this.stripMaxAxes
  ];
}

export class VisualFormattingSettingsModel extends FormattingSettingsModel {
  chartConfigCard = new ChartConfigCard();
  axisStylingCard = new AxisStylingCard();
  dataColorsCard = new DataColorsCard();
  repelConfigCard = new RepelConfigCard();
  statsConfigCard = new StatsConfigCard();
  facetConfigCard = new FacetConfigCard();
  clinicalConfigCard = new ClinicalConfigCard();
  clinicalV4ConfigCard = new ClinicalV4ConfigCard();
  spcConfigCard = new SpcConfigCard();
  qualityV4ConfigCard = new QualityV4ConfigCard();
  analyticsConfigCard = new AnalyticsConfigCard();
  financeV5ConfigCard = new FinanceV5ConfigCard();
  omicsV5ConfigCard = new OmicsV5ConfigCard();
  reliabilityV5ConfigCard = new ReliabilityV5ConfigCard();
  networkV5ConfigCard = new NetworkV5ConfigCard();
  mlopsV6ConfigCard = new MlopsV6ConfigCard();
  surveyEconV7ConfigCard = new SurveyEconV7ConfigCard();
  esgOpsV8ConfigCard = new EsgOpsV8ConfigCard();
  engV9ConfigCard = new EngV9ConfigCard();
  accessibilityConfigCard = new AccessibilityConfigCard();
  dataReductionCard = new DataReductionCard();

  cards = [
    this.chartConfigCard,
    this.axisStylingCard,
    this.dataColorsCard,
    this.repelConfigCard,
    this.statsConfigCard,
    this.facetConfigCard,
    this.clinicalConfigCard,
    this.clinicalV4ConfigCard,
    this.spcConfigCard,
    this.qualityV4ConfigCard,
    this.analyticsConfigCard,
    this.financeV5ConfigCard,
    this.omicsV5ConfigCard,
    this.reliabilityV5ConfigCard,
    this.networkV5ConfigCard,
    this.mlopsV6ConfigCard,
    this.surveyEconV7ConfigCard,
    this.esgOpsV8ConfigCard,
    this.engV9ConfigCard,
    this.accessibilityConfigCard,
    this.dataReductionCard
  ];

  /**
   * Show only Format Pane cards relevant to the active preset to minimize cognitive load.
   * Always keeps Grammar & Theme, Facet Layout, Accessibility, and Data & Rendering visible.
   */
  public applyPresetVisibility(preset: GGPreset): void {
    const repelPresets = new Set<GGPreset>([
      "scatter_repel",
      "funnel_spiegelhalter",
      "bland_altman",
      "roc_delong",
      "spc_control_suite",
      "pca_umap_biplot",
      "forest_plot",
      "dose_response_4pl"
    ]);
    const statsPresets = new Set<GGPreset>([
      "scatter_repel",
      "funnel_spiegelhalter",
      "heatmap_clustered",
      "raincloud",
      "ridgeline",
      "violin_beeswarm",
      "kaplan_meier",
      "forest_plot",
      "bland_altman"
    ]);
    const clinicalPresets = new Set<GGPreset>([
      "significance_brackets",
      "oncology_waterfall_swimmer",
      "roc_delong",
      "upset_plot",
      "violin_beeswarm",
      "raincloud"
    ]);
    const clinicalV4Presets = new Set<GGPreset>([
      "competing_risks_rmst",
      "calibration_dca",
      "dose_response_4pl",
      "consort_flowchart",
      "pkpd_vpc_spider",
      "heor_ce_plane_ceac"
    ]);
    const spcPresets = new Set<GGPreset>(["spc_control_suite"]);
    const qualityV4Presets = new Set<GGPreset>([
      "process_capability",
      "multivariate_spc",
      "gage_rr_anova"
    ]);
    const analyticsPresets = new Set<GGPreset>([
      "corrplot_clustered",
      "pca_umap_biplot",
      "shap_beeswarm",
      "alluvial_mosaic",
      "hexbin_contour",
      "scatter_repel"
    ]);
    const financeV5Presets = new Set<GGPreset>([
      "efficient_frontier",
      "drawdown_var",
      "loss_triangle",
      "ibcs_variance_bridge",
      "yield_curve_nss",
      "candlestick_bollinger",
      "bullet_vintage_credit"
    ]);
    const omicsV5Presets = new Set<GGPreset>([
      "manhattan_qq",
      "oncoprint_matrix",
      "gsea_ma_plot",
      "chord_circos",
      "phylo_tree_ggtree",
      "scrna_dotplot"
    ]);
    const reliabilityV5Presets = new Set<GGPreset>([
      "weibull_reliability",
      "lorenz_pareto",
      "ternary_diagram",
      "gantt_cpm",
      "polar_wind_rose",
      "process_mining_dfg",
      "ishikawa_oee_rul"
    ]);
    const networkV5Presets = new Set<GGPreset>([
      "network_graph",
      "causal_dag",
      "marimekko_mekko",
      "stl_acf_timeseries",
      "cohort_retention",
      "hex_tile_cartogram",
      "calendar_horizon_pyramid"
    ]);
    const mlopsV6Presets = new Set<GGPreset>([
      "confusion_lift_gain",
      "pdp_ice_plot",
      "drift_psi_monitor",
      "ab_sequential_test"
    ]);
    const surveyEconV7Presets = new Set<GGPreset>([
      "likert_diverging",
      "bump_rank_chart",
      "event_study_did",
      "coef_multi_model",
      "mmm_saturation_curve",
      "method_comparison_pb",
      "bivariate_hex_map",
      "taylor_diagram"
    ]);

    const esgOpsV8Presets = new Set<GGPreset>([
      "macc_abatement",
      "energy_sankey_balance",
      "load_duration_carpet",
      "hr_nine_box",
      "pay_equity_band",
      "abc_xyz_matrix",
      "edish_hys_law",
      "epi_curve_rt",
      "splom_pairs",
      "bode_nyquist_freq"
    ]);
    const engV9Presets = new Set<GGPreset>([
      "multi_axis_strip",
      "smith_chart",
      "od_flow_map",
      "doe_effects_rsm"
    ]);

    this.chartConfigCard.visible = true;
    this.axisStylingCard.visible = true;
    this.dataColorsCard.visible = true;
    this.facetConfigCard.visible = true;
    this.accessibilityConfigCard.visible = true;
    this.dataReductionCard.visible = true;

    this.repelConfigCard.visible = repelPresets.has(preset);
    this.statsConfigCard.visible = statsPresets.has(preset);
    this.clinicalConfigCard.visible = clinicalPresets.has(preset);
    this.clinicalV4ConfigCard.visible = clinicalV4Presets.has(preset);
    this.spcConfigCard.visible = spcPresets.has(preset);
    this.qualityV4ConfigCard.visible = qualityV4Presets.has(preset);
    this.analyticsConfigCard.visible = analyticsPresets.has(preset);
    this.financeV5ConfigCard.visible = financeV5Presets.has(preset);
    this.omicsV5ConfigCard.visible = omicsV5Presets.has(preset);
    this.reliabilityV5ConfigCard.visible = reliabilityV5Presets.has(preset);
    this.networkV5ConfigCard.visible = networkV5Presets.has(preset);
    this.mlopsV6ConfigCard.visible = mlopsV6Presets.has(preset);
    this.surveyEconV7ConfigCard.visible = surveyEconV7Presets.has(preset);
    this.esgOpsV8ConfigCard.visible = esgOpsV8Presets.has(preset);
    this.engV9ConfigCard.visible = engV9Presets.has(preset);
  }

  /**
   * Localize Format Pane card titles using Power BI's ILocalizationManager with English fallbacks.
   */
  public applyLocalization(localizationManager?: ILocalizationManager): void {
    this.chartConfigCard.displayName = resolveLocalizedLabel(
      localizationManager,
      "Visual_Grammar_Theme",
      "Grammar & Theme"
    );
    this.axisStylingCard.displayName = resolveLocalizedLabel(
      localizationManager,
      "Visual_Axis_Styling",
      "Axis & Reference Lines"
    );
    this.dataColorsCard.displayName = resolveLocalizedLabel(
      localizationManager,
      "Visual_Data_Colors",
      "Data Colors (Series Overrides)"
    );
    this.repelConfigCard.displayName = resolveLocalizedLabel(
      localizationManager,
      "Visual_Repel_Engine",
      "ggrepel-ts Label Engine"
    );
    this.statsConfigCard.displayName = resolveLocalizedLabel(
      localizationManager,
      "Visual_Stats_Transforms",
      "Statistical Transforms"
    );
    this.facetConfigCard.displayName = resolveLocalizedLabel(
      localizationManager,
      "Visual_Facet_Layout",
      "Facet Layout"
    );
    this.clinicalConfigCard.displayName = resolveLocalizedLabel(
      localizationManager,
      "Visual_Clinical_Brackets",
      "Clinical & Biostats"
    );
    this.clinicalV4ConfigCard.displayName = resolveLocalizedLabel(
      localizationManager,
      "Visual_Clinical_V4",
      "Clinical v4 & Regulated"
    );
    this.spcConfigCard.displayName = resolveLocalizedLabel(
      localizationManager,
      "Visual_SPC_Suite",
      "SPC & Quality Control"
    );
    this.qualityV4ConfigCard.displayName = resolveLocalizedLabel(
      localizationManager,
      "Visual_Capability_Suite",
      "Quality v4 (Capability/MSPC/MSA)"
    );
    this.analyticsConfigCard.displayName = resolveLocalizedLabel(
      localizationManager,
      "Visual_Analytics_Interactivity",
      "Analytics & Interactivity"
    );
    this.financeV5ConfigCard.displayName = resolveLocalizedLabel(
      localizationManager,
      "Visual_Finance_V5",
      "Finance & Risk (v5)"
    );
    this.omicsV5ConfigCard.displayName = resolveLocalizedLabel(
      localizationManager,
      "Visual_Omics_V5",
      "Genomics & Omics (v5)"
    );
    this.reliabilityV5ConfigCard.displayName = resolveLocalizedLabel(
      localizationManager,
      "Visual_Reliability_V5",
      "Reliability & Operations (v5)"
    );
    this.networkV5ConfigCard.displayName = resolveLocalizedLabel(
      localizationManager,
      "Visual_Network_V5",
      "Network, Causal & TS (v5)"
    );
    this.mlopsV6ConfigCard.displayName = resolveLocalizedLabel(
      localizationManager,
      "Visual_Mlops_V6",
      "MLOps & Experimentation (v6)"
    );
    this.surveyEconV7ConfigCard.displayName = resolveLocalizedLabel(
      localizationManager,
      "Visual_Survey_Econ_V7",
      "Survey, Econ & v7 Options"
    );
    this.esgOpsV8ConfigCard.displayName = resolveLocalizedLabel(
      localizationManager,
      "Visual_Esg_Ops_V8",
      "ESG, HR & Engineering (v8)"
    );
    this.engV9ConfigCard.displayName = resolveLocalizedLabel(
      localizationManager,
      "Visual_Eng_V9",
      "Engineering, Geo & DOE (v9)"
    );
    this.accessibilityConfigCard.displayName = resolveLocalizedLabel(
      localizationManager,
      "Visual_Accessibility",
      "Accessibility (WCAG 2.2 AA)"
    );
    this.dataReductionCard.displayName = resolveLocalizedLabel(
      localizationManager,
      "Visual_Data_Reduction",
      "Data & Rendering"
    );
  }
}

export function toGGSpec(model: VisualFormattingSettingsModel): GGSpec {
  const chart = model.chartConfigCard;
  const repel = model.repelConfigCard;
  const stats = model.statsConfigCard;
  const facet = model.facetConfigCard;
  const clinical = model.clinicalConfigCard;
  const clinicalV4 = model.clinicalV4ConfigCard;
  const spc = model.spcConfigCard;
  const qualityV4 = model.qualityV4ConfigCard;
  const analytics = model.analyticsConfigCard;
  const financeV5 = model.financeV5ConfigCard;
  const omicsV5 = model.omicsV5ConfigCard;
  const reliabilityV5 = model.reliabilityV5ConfigCard;
  const networkV5 = model.networkV5ConfigCard;
  const mlopsV6 = model.mlopsV6ConfigCard;
  const surveyEconV7 = model.surveyEconV7ConfigCard;
  const esgOpsV8 = model.esgOpsV8ConfigCard;
  const engV9 = model.engV9ConfigCard;
  const axisStyling = model.axisStylingCard;
  const dataColors = model.dataColorsCard;
  const a11y = model.accessibilityConfigCard;
  const optColor = (v: unknown): string | null => {
    if (typeof v !== "string") return null;
    const trimmed = v.trim();
    return /^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/.test(trimmed) ? trimmed : null;
  };
  const seriesColors: Array<string | null> = [
    optColor(dataColors.series1.value?.value),
    optColor(dataColors.series2.value?.value),
    optColor(dataColors.series3.value?.value),
    optColor(dataColors.series4.value?.value),
    optColor(dataColors.series5.value?.value),
    optColor(dataColors.series6.value?.value),
    optColor(dataColors.series7.value?.value),
    optColor(dataColors.series8.value?.value)
  ];
  const optNum = (v: unknown): number | null =>
    typeof v === "number" && Number.isFinite(v) ? v : null;
  const optStr = (v: unknown): string =>
    typeof v === "string" ? v.trim() : "";
  const rawTarget = spc.targetValue.value;
  const targetValue =
    typeof rawTarget === "number" && Number.isFinite(rawTarget) ? rawTarget : null;
  const rawGrammarJson =
    typeof chart.grammarSpecJson.value === "string" ? chart.grammarSpecJson.value : "";

  const baseSpec: GGSpec = {
    preset: asEnum(chart.preset.value?.value, VALID_PRESETS, DEFAULT_GG_SPEC.preset),
    theme: asEnum(chart.theme.value?.value, VALID_THEMES, DEFAULT_GG_SPEC.theme),
    palette: asEnum(chart.palette.value?.value, VALID_PALETTES, DEFAULT_GG_SPEC.palette),
    coordFlip: Boolean(chart.coordFlip.value),
    grammarSpecJson: rawGrammarJson,
    repel: {
      enabled: Boolean(repel.enabled.value),
      force: clampNumber(repel.force.value, DEFAULT_GG_SPEC.repel.force, 0, 50),
      forcePull: clampNumber(repel.forcePull.value, DEFAULT_GG_SPEC.repel.forcePull, 0, 50),
      boxPadding: clampNumber(repel.boxPadding.value, DEFAULT_GG_SPEC.repel.boxPadding, 0, 64),
      pointPadding: clampNumber(repel.pointPadding.value, DEFAULT_GG_SPEC.repel.pointPadding, 0, 64),
      maxOverlaps: clampInt(repel.maxOverlaps.value, DEFAULT_GG_SPEC.repel.maxOverlaps, 0, 500),
      minSegmentLength: clampNumber(
        repel.minSegmentLength.value,
        DEFAULT_GG_SPEC.repel.minSegmentLength,
        0,
        200
      ),
      direction: asEnum(
        repel.direction.value?.value,
        VALID_DIRECTIONS,
        DEFAULT_GG_SPEC.repel.direction
      ),
      maxIter: DEFAULT_GG_SPEC.repel.maxIter,
      maxTimeMs: DEFAULT_GG_SPEC.repel.maxTimeMs,
      seed: DEFAULT_GG_SPEC.repel.seed
    },
    smoothMethod: asEnum(stats.smoothMethod.value?.value, VALID_SMOOTH, DEFAULT_GG_SPEC.smoothMethod),
    overdispersion: Boolean(stats.overdispersion.value),
    clusterMethod: asEnum(
      stats.clusterMethod.value?.value,
      VALID_CLUSTER,
      DEFAULT_GG_SPEC.clusterMethod
    ),
    showRiskTable: Boolean(stats.showRiskTable.value),
    facet: {
      mode: asEnum(facet.mode.value?.value, VALID_FACET_MODES, "none"),
      ncol: clampInt(facet.ncol.value, 2, 1, 12),
      scales: asEnum(facet.scales.value?.value, VALID_FACET_SCALES, "fixed")
    },
    clinical: {
      comparisonTest: asEnum(
        clinical.comparisonTest.value?.value,
        VALID_COMPARISON_TESTS,
        DEFAULT_GG_CLINICAL_CONFIG.comparisonTest
      ),
      pAdjustMethod: asEnum(
        clinical.pAdjustMethod.value?.value,
        VALID_P_ADJUST_METHODS,
        DEFAULT_GG_CLINICAL_CONFIG.pAdjustMethod
      ),
      pAdjustScope: asEnum(
        clinical.pAdjustScope.value?.value,
        VALID_P_ADJUST_SCOPES,
        DEFAULT_GG_CLINICAL_CONFIG.pAdjustScope
      ),
      showRecistLines: Boolean(clinical.showRecistLines.value),
      showYoudenLabel: Boolean(clinical.showYoudenLabel.value),
      rocCurveMode: asEnum(
        clinical.rocCurveMode.value?.value,
        VALID_ROC_MODES,
        DEFAULT_GG_CLINICAL_CONFIG.rocCurveMode
      ),
      showBracketsOnDistributions: Boolean(clinical.showBracketsOnDistributions.value)
    },
    clinicalV4: {
      competingRiskMode: asEnum(
        clinicalV4.competingRiskMode.value?.value,
        VALID_COMPETING_MODES,
        DEFAULT_GG_CLINICAL_V4_CONFIG.competingRiskMode
      ),
      causeOfInterest: clampInt(
        clinicalV4.causeOfInterest.value,
        DEFAULT_GG_CLINICAL_V4_CONFIG.causeOfInterest,
        1,
        10
      ),
      rmstTau: optNum(clinicalV4.rmstTau.value),
      calibrationDcaMode: asEnum(
        clinicalV4.calibrationDcaMode.value?.value,
        VALID_CAL_DCA_MODES,
        DEFAULT_GG_CLINICAL_V4_CONFIG.calibrationDcaMode
      ),
      calibrationBins: clampInt(
        clinicalV4.calibrationBins.value,
        DEFAULT_GG_CLINICAL_V4_CONFIG.calibrationBins,
        3,
        30
      ),
      doseResponseModel: asEnum(
        clinicalV4.doseResponseModel.value?.value,
        VALID_DOSE_MODELS,
        DEFAULT_GG_CLINICAL_V4_CONFIG.doseResponseModel
      ),
      doseMolarScale: clampNumber(
        clinicalV4.doseMolarScale.value,
        DEFAULT_GG_CLINICAL_V4_CONFIG.doseMolarScale,
        1e-12,
        1
      ),
      pkpdMode: asEnum(
        clinicalV4.pkpdMode.value?.value,
        VALID_PKPD_MODES,
        DEFAULT_GG_CLINICAL_V4_CONFIG.pkpdMode ?? "vpc"
      ),
      heorMode: asEnum(
        clinicalV4.heorMode.value?.value,
        VALID_HEOR_MODES,
        DEFAULT_GG_CLINICAL_V4_CONFIG.heorMode ?? "ce_plane"
      ),
      heorWtp: clampNumber(
        clinicalV4.heorWtp.value,
        DEFAULT_GG_CLINICAL_V4_CONFIG.heorWtp ?? 50000,
        0,
        10_000_000
      )
    },
    spc: {
      spcChartType: asEnum(
        spc.spcChartType.value?.value,
        VALID_SPC_CHART_TYPES,
        DEFAULT_GG_SPC_CONFIG.spcChartType
      ),
      ruleSet: asEnum(
        spc.ruleSet.value?.value,
        VALID_SPC_RULE_SETS,
        DEFAULT_GG_SPC_CONFIG.ruleSet
      ),
      improvementDirection: asEnum(
        spc.improvementDirection.value?.value,
        VALID_SPC_DIRECTIONS,
        DEFAULT_GG_SPC_CONFIG.improvementDirection
      ),
      targetValue,
      showMdcIcons: Boolean(spc.showMdcIcons.value),
      showSecondaryPanel: Boolean(spc.showSecondaryPanel.value),
      ewmaLambda: clampNumber(
        spc.ewmaLambda.value,
        DEFAULT_GG_SPC_CONFIG.ewmaLambda,
        0.05,
        1.0
      ),
      ewmaL: clampNumber(spc.ewmaL.value, DEFAULT_GG_SPC_CONFIG.ewmaL, 1.0, 5.0),
      cusumK: clampNumber(spc.cusumK.value, DEFAULT_GG_SPC_CONFIG.cusumK, 0.1, 3.0),
      cusumH: clampNumber(spc.cusumH.value, DEFAULT_GG_SPC_CONFIG.cusumH, 1.0, 15.0)
    },
    qualityV4: {
      capabilityMode: asEnum(
        qualityV4.capabilityMode.value?.value,
        VALID_CAP_MODES,
        DEFAULT_GG_QUALITY_V4_CONFIG.capabilityMode
      ),
      specLsl: optNum(qualityV4.specLsl.value),
      specUsl: optNum(qualityV4.specUsl.value),
      specTarget: optNum(qualityV4.specTarget.value),
      mspcMode: asEnum(
        qualityV4.mspcMode.value?.value,
        VALID_MSPC_MODES,
        DEFAULT_GG_QUALITY_V4_CONFIG.mspcMode
      ),
      mspcPhase1Count: optNum(qualityV4.mspcPhase1Count.value),
      mspcAlpha: clampNumber(
        qualityV4.mspcAlpha.value,
        DEFAULT_GG_QUALITY_V4_CONFIG.mspcAlpha,
        0.001,
        0.2
      ),
      mewmaR: clampNumber(
        qualityV4.mewmaR.value,
        DEFAULT_GG_QUALITY_V4_CONFIG.mewmaR,
        0.05,
        1.0
      ),
      gageRrAlphaInt: clampNumber(
        qualityV4.gageRrAlphaInt.value,
        DEFAULT_GG_QUALITY_V4_CONFIG.gageRrAlphaInt,
        0.01,
        0.5
      ),
      gageRrTolerance: optNum(qualityV4.gageRrTolerance.value)
    },
    analytics: {
      correlationMethod: asEnum(
        analytics.correlationMethod.value?.value,
        VALID_CORR_METHODS,
        DEFAULT_GG_ANALYTICS_CONFIG.correlationMethod
      ),
      correlationLayout: asEnum(
        analytics.correlationLayout.value?.value,
        VALID_CORR_LAYOUTS,
        DEFAULT_GG_ANALYTICS_CONFIG.correlationLayout
      ),
      projectionMethod: asEnum(
        analytics.projectionMethod.value?.value,
        VALID_PROJECTION_METHODS,
        DEFAULT_GG_ANALYTICS_CONFIG.projectionMethod
      ),
      showConfidenceEllipses: Boolean(analytics.showConfidenceEllipses.value),
      shapMode: asEnum(
        analytics.shapMode.value?.value,
        VALID_SHAP_MODES,
        DEFAULT_GG_ANALYTICS_CONFIG.shapMode
      ),
      categoricalMode: asEnum(
        analytics.categoricalMode.value?.value,
        VALID_CATEGORICAL_MODES,
        DEFAULT_GG_ANALYTICS_CONFIG.categoricalMode
      ),
      densityMode: asEnum(
        analytics.densityMode.value?.value,
        VALID_DENSITY_MODES,
        DEFAULT_GG_ANALYTICS_CONFIG.densityMode
      ),
      enableBrushLasso: Boolean(analytics.enableBrushLasso.value)
    },
    financeV5: {
      riskFreeRate: clampNumber(
        financeV5.riskFreeRate.value,
        DEFAULT_GG_FINANCE_V5_CONFIG.riskFreeRate,
        -0.5,
        0.5
      ),
      varConfidence: clampNumber(
        financeV5.varConfidence.value,
        DEFAULT_GG_FINANCE_V5_CONFIG.varConfidence,
        0.5,
        0.999
      ),
      bridgeShowPct: Boolean(financeV5.bridgeShowPct.value),
      nssMode: asEnum(
        financeV5.nssMode.value?.value,
        VALID_NSS_MODES,
        DEFAULT_GG_FINANCE_V5_CONFIG.nssMode
      ),
      bollingerWindow: clampInt(
        financeV5.bollingerWindow.value,
        DEFAULT_GG_FINANCE_V5_CONFIG.bollingerWindow ?? 20,
        2,
        120
      ),
      bollingerK: clampNumber(
        financeV5.bollingerK.value,
        DEFAULT_GG_FINANCE_V5_CONFIG.bollingerK ?? 2,
        0.5,
        5
      ),
      bulletVintageMode: asEnum(
        financeV5.bulletVintageMode.value?.value,
        VALID_BULLET_VINTAGE_MODES,
        DEFAULT_GG_FINANCE_V5_CONFIG.bulletVintageMode ?? "bullet"
      )
    },
    omicsV5: {
      gwasGenomeWideP: clampNumber(
        omicsV5.gwasGenomeWideP.value,
        DEFAULT_GG_OMICS_V5_CONFIG.gwasGenomeWideP,
        1e-20,
        0.05
      ),
      gwasSuggestiveP: clampNumber(
        omicsV5.gwasSuggestiveP.value,
        DEFAULT_GG_OMICS_V5_CONFIG.gwasSuggestiveP,
        1e-12,
        0.5
      ),
      showQqInset: Boolean(omicsV5.showQqInset.value),
      gseaMode: asEnum(
        omicsV5.gseaMode.value?.value,
        VALID_GSEA_MODES,
        DEFAULT_GG_OMICS_V5_CONFIG.gseaMode
      ),
      phyloLayout: asEnum(
        omicsV5.phyloLayout.value?.value,
        VALID_PHYLO_LAYOUTS,
        DEFAULT_GG_OMICS_V5_CONFIG.phyloLayout ?? "rectangular"
      )
    },
    reliabilityV5: {
      paretoMode: asEnum(
        reliabilityV5.paretoMode.value?.value,
        VALID_PARETO_MODES,
        DEFAULT_GG_RELIABILITY_V5_CONFIG.paretoMode
      ),
      paretoThresholdPct: clampNumber(
        reliabilityV5.paretoThresholdPct.value,
        DEFAULT_GG_RELIABILITY_V5_CONFIG.paretoThresholdPct,
        10,
        99
      ),
      weibullConfidence: clampNumber(
        reliabilityV5.weibullConfidence.value,
        DEFAULT_GG_RELIABILITY_V5_CONFIG.weibullConfidence,
        0.5,
        0.999
      ),
      polarBins: clampInt(
        reliabilityV5.polarBins.value,
        DEFAULT_GG_RELIABILITY_V5_CONFIG.polarBins,
        4,
        36
      ),
      ishikawaRulMode: asEnum(
        reliabilityV5.ishikawaRulMode.value?.value,
        VALID_ISHIKAWA_RUL_MODES,
        DEFAULT_GG_RELIABILITY_V5_CONFIG.ishikawaRulMode ?? "oee"
      ),
      rulThreshold: optNum(reliabilityV5.rulThreshold.value)
    },
    networkV5: {
      networkLayout: asEnum(
        networkV5.networkLayout.value?.value,
        VALID_NETWORK_LAYOUTS,
        DEFAULT_GG_NETWORK_V5_CONFIG.networkLayout
      ),
      stlMode: asEnum(
        networkV5.stlMode.value?.value,
        VALID_STL_MODES,
        DEFAULT_GG_NETWORK_V5_CONFIG.stlMode
      ),
      stlPeriod: clampInt(
        networkV5.stlPeriod.value,
        DEFAULT_GG_NETWORK_V5_CONFIG.stlPeriod,
        2,
        366
      ),
      hexMapPreset: asEnum(
        networkV5.hexMapPreset.value?.value,
        VALID_HEX_PRESETS,
        DEFAULT_GG_NETWORK_V5_CONFIG.hexMapPreset
      ),
      policyMode: asEnum(
        networkV5.policyMode.value?.value,
        VALID_POLICY_MODES,
        DEFAULT_GG_NETWORK_V5_CONFIG.policyMode ?? "calendar"
      ),
      horizonBands: clampInt(
        networkV5.horizonBands.value,
        DEFAULT_GG_NETWORK_V5_CONFIG.horizonBands ?? 3,
        1,
        6
      )
    },
    mlopsV6: {
      evalMode: asEnum(
        mlopsV6.evalMode.value?.value,
        VALID_MLOPS_EVAL_MODES,
        DEFAULT_GG_MLOPS_V6_CONFIG.evalMode
      ),
      iceCentered: Boolean(mlopsV6.iceCentered.value),
      psiWarnThreshold: clampNumber(
        mlopsV6.psiWarnThreshold.value,
        DEFAULT_GG_MLOPS_V6_CONFIG.psiWarnThreshold,
        0.01,
        1.0
      ),
      psiAlertThreshold: clampNumber(
        mlopsV6.psiAlertThreshold.value,
        DEFAULT_GG_MLOPS_V6_CONFIG.psiAlertThreshold,
        0.05,
        2.0
      ),
      abAlpha: clampNumber(
        mlopsV6.abAlpha.value,
        DEFAULT_GG_MLOPS_V6_CONFIG.abAlpha,
        0.001,
        0.2
      )
    },
    surveyEconV7: {
      likertNeutralSplit: Boolean(surveyEconV7.likertNeutralSplit.value),
      didRefPeriod: clampInt(
        surveyEconV7.didRefPeriod.value,
        DEFAULT_GG_SURVEY_ECON_V7_CONFIG.didRefPeriod,
        -50,
        50
      ),
      coefNullValue: clampNumber(
        surveyEconV7.coefNullValue.value,
        DEFAULT_GG_SURVEY_ECON_V7_CONFIG.coefNullValue,
        -1000,
        1000
      ),
      pbMethod: asEnum(
        surveyEconV7.pbMethod.value?.value,
        VALID_PB_METHODS,
        DEFAULT_GG_SURVEY_ECON_V7_CONFIG.pbMethod
      ),
      demingLambda: clampNumber(
        surveyEconV7.demingLambda.value,
        DEFAULT_GG_SURVEY_ECON_V7_CONFIG.demingLambda,
        0.01,
        100
      ),
      bivariatePalette: asEnum(
        surveyEconV7.bivariatePalette.value?.value,
        VALID_BIV_PALETTES,
        DEFAULT_GG_SURVEY_ECON_V7_CONFIG.bivariatePalette
      ),
      taylorShowNegativeR: Boolean(surveyEconV7.taylorShowNegativeR.value)
    },
    esgOpsV8: {
      carbonPrice: clampNumber(
        esgOpsV8.carbonPrice.value,
        DEFAULT_GG_ESG_OPS_V8_CONFIG.carbonPrice,
        -200,
        2000
      ),
      loadMode: asEnum(
        esgOpsV8.loadMode.value?.value,
        VALID_LOAD_MODES,
        DEFAULT_GG_ESG_OPS_V8_CONFIG.loadMode
      ),
      freqMode: asEnum(
        esgOpsV8.freqMode.value?.value,
        VALID_FREQ_MODES,
        DEFAULT_GG_ESG_OPS_V8_CONFIG.freqMode
      ),
      rtWindowDays: Math.round(
        clampNumber(
          esgOpsV8.rtWindowDays.value,
          DEFAULT_GG_ESG_OPS_V8_CONFIG.rtWindowDays,
          3,
          21
        )
      )
    },
    engV9: {
      smithZ0: clampNumber(
        engV9.smithZ0.value,
        DEFAULT_GG_ENG_V9_CONFIG.smithZ0,
        1,
        1000
      ),
      smithShowVswr: Boolean(engV9.smithShowVswr.value),
      odRegion: asEnum(
        engV9.odRegion.value?.value,
        VALID_OD_REGIONS,
        DEFAULT_GG_ENG_V9_CONFIG.odRegion
      ),
      odTopN: clampInt(
        engV9.odTopN.value,
        DEFAULT_GG_ENG_V9_CONFIG.odTopN,
        5,
        200
      ),
      doeMode: asEnum(
        engV9.doeMode.value?.value,
        VALID_DOE_MODES,
        DEFAULT_GG_ENG_V9_CONFIG.doeMode
      ),
      doeAlpha: clampNumber(
        engV9.doeAlpha.value,
        DEFAULT_GG_ENG_V9_CONFIG.doeAlpha,
        0.001,
        0.25
      ),
      stripMaxAxes: clampInt(
        engV9.stripMaxAxes.value,
        DEFAULT_GG_ENG_V9_CONFIG.stripMaxAxes,
        2,
        4
      )
    },
    styling: {
      customXTitle: optStr(axisStyling.customXTitle.value),
      customYTitle: optStr(axisStyling.customYTitle.value),
      yMin: optNum(axisStyling.yMin.value),
      yMax: optNum(axisStyling.yMax.value),
      refLineY: optNum(axisStyling.refLineY.value),
      refLineYLabel: optStr(axisStyling.refLineYLabel.value),
      refLineX: optNum(axisStyling.refLineX.value),
      refLineXLabel: optStr(axisStyling.refLineXLabel.value),
      fontScale: clampNumber(
        axisStyling.fontScale.value,
        DEFAULT_GG_STYLING_CONFIG.fontScale,
        0.75,
        1.5
      ),
      legendPosition: asEnum(
        axisStyling.legendPosition.value?.value,
        VALID_LEGEND_POSITIONS,
        DEFAULT_GG_STYLING_CONFIG.legendPosition
      ),
      yScaleType: asEnum(
        axisStyling.yScaleType.value?.value,
        VALID_Y_SCALE_TYPES,
        DEFAULT_GG_STYLING_CONFIG.yScaleType ?? "linear"
      ),
      reverseY: Boolean(axisStyling.reverseY.value),
      showDataLabels: Boolean(axisStyling.showDataLabels.value),
      categorySort: asEnum(
        axisStyling.categorySort.value?.value,
        VALID_CATEGORY_SORTS,
        DEFAULT_GG_STYLING_CONFIG.categorySort ?? "data"
      ),
      annotationsJson: optStr(axisStyling.annotationsJson.value),
      seriesColors
    } satisfies GGStylingConfig,
    accessibility: {
      showAccessibleTableToggle: Boolean(a11y.showAccessibleTableToggle.value),
      locale: DEFAULT_GG_ACCESSIBILITY_CONFIG.locale
    }
  };

  const overlay = parseGrammarJsonOverlay(
    rawGrammarJson,
    baseSpec as unknown as Record<string, unknown>
  );
  return overlay.spec as unknown as GGSpec;
}

export function getDataReductionSettings(
  model: VisualFormattingSettingsModel
): DataReductionSettings {
  const card = model.dataReductionCard;
  return {
    maxRows: clampInt(
      card.maxRows.value,
      DATA_REDUCTION_DEFAULTS.maxRows,
      DATA_REDUCTION_DEFAULTS.minMaxRows,
      DATA_REDUCTION_DEFAULTS.maxMaxRows
    ),
    canvasThreshold: clampInt(
      card.canvasThreshold.value,
      DATA_REDUCTION_DEFAULTS.canvasThreshold,
      DATA_REDUCTION_DEFAULTS.minCanvasThreshold,
      DATA_REDUCTION_DEFAULTS.maxCanvasThreshold
    )
  };
}
