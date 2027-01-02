export type GGPreset =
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
  | "hexbin_contour"
  | "competing_risks_rmst"
  | "calibration_dca"
  | "dose_response_4pl"
  | "process_capability"
  | "multivariate_spc"
  | "gage_rr_anova"
  | "efficient_frontier"
  | "drawdown_var"
  | "loss_triangle"
  | "ibcs_variance_bridge"
  | "yield_curve_nss"
  | "manhattan_qq"
  | "oncoprint_matrix"
  | "gsea_ma_plot"
  | "chord_circos"
  | "weibull_reliability"
  | "lorenz_pareto"
  | "ternary_diagram"
  | "gantt_cpm"
  | "polar_wind_rose"
  | "network_graph"
  | "causal_dag"
  | "marimekko_mekko"
  | "stl_acf_timeseries"
  | "cohort_retention"
  | "hex_tile_cartogram"
  | "confusion_lift_gain"
  | "pdp_ice_plot"
  | "drift_psi_monitor"
  | "ab_sequential_test"
  | "consort_flowchart"
  | "pkpd_vpc_spider"
  | "heor_ce_plane_ceac"
  | "candlestick_bollinger"
  | "bullet_vintage_credit"
  | "process_mining_dfg"
  | "ishikawa_oee_rul"
  | "phylo_tree_ggtree"
  | "scrna_dotplot"
  | "calendar_horizon_pyramid"
  | "likert_diverging"
  | "bump_rank_chart"
  | "event_study_did"
  | "coef_multi_model"
  | "mmm_saturation_curve"
  | "parallel_coords"
  | "method_comparison_pb"
  | "bivariate_hex_map"
  | "taylor_diagram"
  | "regression_diagnostics"
  | "macc_abatement"
  | "energy_sankey_balance"
  | "load_duration_carpet"
  | "hr_nine_box"
  | "pay_equity_band"
  | "abc_xyz_matrix"
  | "edish_hys_law"
  | "epi_curve_rt"
  | "splom_pairs"
  | "bode_nyquist_freq"
  | "multi_axis_strip"
  | "smith_chart"
  | "od_flow_map"
  | "doe_effects_rsm";

export type GGThemeName = "minimal" | "bw" | "classic" | "light" | "dark" | "pubr";
export type GGPaletteName =
  | "viridis"
  | "cividis"
  | "inferno"
  | "plasma"
  | "okabe_ito"
  | "rdbu"
  | "npg"
  | "lancet"
  | "nejm"
  | "jama"
  | "jco"
  | "powerbi_theme";
export type GGScaleType = "linear" | "log10" | "sqrt" | "band" | "time";

export interface GGClinicalConfig {
  comparisonTest: "wilcoxon" | "welch_t" | "kruskal";
  pAdjustMethod: "BH" | "holm" | "bonferroni" | "none";
  pAdjustScope: "panel" | "facet";
  showRecistLines: boolean;
  showYoudenLabel: boolean;
  rocCurveMode: "roc" | "pr";
  showBracketsOnDistributions: boolean;
}

export interface GGFacetConfig {
  mode: "none" | "wrap" | "grid";
  ncol?: number;
  scales?: "fixed" | "free" | "free_x" | "free_y";
}

export interface GGDataRow<TSelectionId = unknown> {
  rowIndex: number;
  x?: string | number | Date | null;
  y?: number | null;
  y2?: number | null;
  y2Label?: string | null;
  color?: string | number | null;
  size?: number | null;
  label?: string | null;
  labelPriority?: number | null;
  facetRow?: string | null;
  facetCol?: string | null;
  tooltipExtras: Array<{ displayName: string; value: string }>;
  selectionId: TSelectionId;
  isHighlighted?: boolean | null;
}

export interface GGRepelOptions {
  enabled: boolean;
  force: number;
  forcePull: number;
  boxPadding: number;
  pointPadding: number;
  maxOverlaps: number;
  minSegmentLength: number;
  direction: "both" | "x" | "y";
  maxIter: number;
  maxTimeMs: number;
  seed: number;
}

export type GGSpcChartType =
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

export type GGSpcRuleSet = "nelson_8" | "western_electric" | "anhoj" | "nhs_mdc";
export type GGSpcImprovementDirection = "neutral" | "increase" | "decrease";

export interface GGSpcConfig {
  spcChartType: GGSpcChartType;
  ruleSet: GGSpcRuleSet;
  improvementDirection: GGSpcImprovementDirection;
  targetValue: number | null;
  showMdcIcons: boolean;
  showSecondaryPanel: boolean;
  ewmaLambda: number;
  ewmaL: number;
  cusumK: number;
  cusumH: number;
}

export const DEFAULT_GG_SPC_CONFIG: GGSpcConfig = {
  spcChartType: "xmr",
  ruleSet: "nelson_8",
  improvementDirection: "neutral",
  targetValue: null,
  showMdcIcons: true,
  showSecondaryPanel: true,
  ewmaLambda: 0.2,
  ewmaL: 3.0,
  cusumK: 0.5,
  cusumH: 4.0
};

export interface GGAnalyticsConfig {
  correlationMethod: "pearson" | "spearman";
  correlationLayout: "full" | "upper" | "lower";
  projectionMethod: "pca" | "umap";
  showConfidenceEllipses: boolean;
  shapMode: "beeswarm" | "waterfall";
  categoricalMode: "alluvial" | "mosaic";
  densityMode: "hexbin" | "contour" | "both";
  enableBrushLasso: boolean;
}

export const DEFAULT_GG_ANALYTICS_CONFIG: GGAnalyticsConfig = {
  correlationMethod: "pearson",
  correlationLayout: "full",
  projectionMethod: "pca",
  showConfidenceEllipses: true,
  shapMode: "beeswarm",
  categoricalMode: "alluvial",
  densityMode: "hexbin",
  enableBrushLasso: true
};

export interface GGClinicalV4Config {
  competingRiskMode: "cif" | "rmst";
  causeOfInterest: number;
  rmstTau: number | null;
  calibrationDcaMode: "calibration" | "dca" | "both";
  calibrationBins: number;
  doseResponseModel: "4pl" | "5pl";
  doseMolarScale: number;
  pkpdMode?: "vpc" | "spider";
  heorMode?: "ce_plane" | "ceac";
  heorWtp?: number;
}

export const DEFAULT_GG_CLINICAL_V4_CONFIG: GGClinicalV4Config = {
  competingRiskMode: "cif",
  causeOfInterest: 1,
  rmstTau: null,
  calibrationDcaMode: "both",
  calibrationBins: 10,
  doseResponseModel: "4pl",
  doseMolarScale: 1e-6,
  pkpdMode: "vpc",
  heorMode: "ce_plane",
  heorWtp: 50000
};

export interface GGQualityV4Config {
  capabilityMode: "normal" | "non_normal";
  specLsl: number | null;
  specUsl: number | null;
  specTarget: number | null;
  mspcMode: "hotelling_t2" | "mewma";
  mspcPhase1Count: number | null;
  mspcAlpha: number;
  mewmaR: number;
  gageRrAlphaInt: number;
  gageRrTolerance: number | null;
}

export const DEFAULT_GG_QUALITY_V4_CONFIG: GGQualityV4Config = {
  capabilityMode: "normal",
  specLsl: null,
  specUsl: null,
  specTarget: null,
  mspcMode: "hotelling_t2",
  mspcPhase1Count: null,
  mspcAlpha: 0.05,
  mewmaR: 0.2,
  gageRrAlphaInt: 0.25,
  gageRrTolerance: null
};

export interface GGFinanceV5Config {
  riskFreeRate: number;
  varConfidence: number;
  bridgeShowPct: boolean;
  nssMode: "curve" | "spread";
  bollingerWindow?: number;
  bollingerK?: number;
  bulletVintageMode?: "bullet" | "vintage";
}

export const DEFAULT_GG_FINANCE_V5_CONFIG: GGFinanceV5Config = {
  riskFreeRate: 0.03,
  varConfidence: 0.95,
  bridgeShowPct: true,
  nssMode: "curve",
  bollingerWindow: 20,
  bollingerK: 2,
  bulletVintageMode: "bullet"
};

export interface GGOmicsV5Config {
  gwasGenomeWideP: number;
  gwasSuggestiveP: number;
  showQqInset: boolean;
  gseaMode: "gsea" | "ma";
  phyloLayout?: "rectangular" | "radial";
}

export const DEFAULT_GG_OMICS_V5_CONFIG: GGOmicsV5Config = {
  gwasGenomeWideP: 5e-8,
  gwasSuggestiveP: 1e-5,
  showQqInset: true,
  gseaMode: "gsea",
  phyloLayout: "rectangular"
};

export interface GGReliabilityV5Config {
  paretoMode: "pareto" | "lorenz";
  paretoThresholdPct: number;
  weibullConfidence: number;
  polarBins: number;
  ishikawaRulMode?: "ishikawa" | "oee" | "rul";
  rulThreshold?: number | null;
}

export const DEFAULT_GG_RELIABILITY_V5_CONFIG: GGReliabilityV5Config = {
  paretoMode: "pareto",
  paretoThresholdPct: 80,
  weibullConfidence: 0.95,
  polarBins: 12,
  ishikawaRulMode: "oee",
  rulThreshold: null
};

export interface GGNetworkV5Config {
  networkLayout: "force" | "circular";
  stlMode: "stl" | "acf_pacf";
  stlPeriod: number;
  hexMapPreset:
    | "auto"
    | "us_states"
    | "sg_areas"
    | "eu_27"
    | "uk_regions"
    | "asean_10"
    | "world_iso"
    | "world_regions";
  policyMode?: "calendar" | "horizon" | "pyramid";
  horizonBands?: number;
}

export const DEFAULT_GG_NETWORK_V5_CONFIG: GGNetworkV5Config = {
  networkLayout: "force",
  stlMode: "stl",
  stlPeriod: 12,
  hexMapPreset: "auto",
  policyMode: "calendar",
  horizonBands: 3
};

export interface GGMlopsV6Config {
  evalMode: "confusion" | "lift" | "gain";
  iceCentered: boolean;
  psiWarnThreshold: number;
  psiAlertThreshold: number;
  abAlpha: number;
}

export const DEFAULT_GG_MLOPS_V6_CONFIG: GGMlopsV6Config = {
  evalMode: "confusion",
  iceCentered: false,
  psiWarnThreshold: 0.1,
  psiAlertThreshold: 0.25,
  abAlpha: 0.05
};

export type GGLegendPosition = "auto" | "top" | "right" | "bottom" | "hidden";
export type GGYScaleType = "linear" | "log10" | "sqrt";
export type GGCategorySort = "data" | "alpha_asc" | "alpha_desc" | "value_desc" | "value_asc";

export interface GGStylingConfig {
  customXTitle: string;
  customYTitle: string;
  yMin: number | null;
  yMax: number | null;
  refLineY: number | null;
  refLineYLabel: string;
  refLineX: number | null;
  refLineXLabel: string;
  fontScale: number;
  legendPosition: GGLegendPosition;
  yScaleType?: GGYScaleType;
  reverseY?: boolean;
  showDataLabels?: boolean;
  categorySort?: GGCategorySort;
  annotationsJson?: string;
  seriesColors?: readonly (string | null)[];
  reportThemeColors?: readonly string[];
}

export const DEFAULT_GG_STYLING_CONFIG: GGStylingConfig = {
  customXTitle: "",
  customYTitle: "",
  yMin: null,
  yMax: null,
  refLineY: null,
  refLineYLabel: "",
  refLineX: null,
  refLineXLabel: "",
  fontScale: 1,
  legendPosition: "auto",
  yScaleType: "linear",
  reverseY: false,
  showDataLabels: false,
  categorySort: "data",
  annotationsJson: ""
};

export interface GGSurveyEconV7Config {
  likertNeutralSplit: boolean;
  didRefPeriod: number;
  coefNullValue: number;
  pbMethod: "passing_bablok" | "deming";
  demingLambda: number;
  bivariatePalette: "teal_plum" | "blue_orange" | "green_magenta";
  taylorShowNegativeR: boolean;
}

export const DEFAULT_GG_SURVEY_ECON_V7_CONFIG: GGSurveyEconV7Config = {
  likertNeutralSplit: true,
  didRefPeriod: -1,
  coefNullValue: 0,
  pbMethod: "passing_bablok",
  demingLambda: 1.0,
  bivariatePalette: "teal_plum",
  taylorShowNegativeR: false
};

export interface GGEsgOpsV8Config {
  carbonPrice: number;
  loadMode: "carpet" | "duration";
  freqMode: "bode" | "nyquist";
  rtWindowDays: number;
}

export const DEFAULT_GG_ESG_OPS_V8_CONFIG: GGEsgOpsV8Config = {
  carbonPrice: 50,
  loadMode: "carpet",
  freqMode: "bode",
  rtWindowDays: 7
};

export interface GGEngV9Config {
  smithZ0: number;
  smithShowVswr: boolean;
  odRegion: "world" | "us" | "europe" | "apac";
  odTopN: number;
  doeMode: "half_normal" | "rsm_contour";
  doeAlpha: number;
  stripMaxAxes: number;
}

export const DEFAULT_GG_ENG_V9_CONFIG: GGEngV9Config = {
  smithZ0: 50,
  smithShowVswr: true,
  odRegion: "world",
  odTopN: 40,
  doeMode: "half_normal",
  doeAlpha: 0.05,
  stripMaxAxes: 4
};

export interface GGAccessibilityConfig {
  showAccessibleTableToggle: boolean;
  locale: string;
}

export const DEFAULT_GG_ACCESSIBILITY_CONFIG: GGAccessibilityConfig = {
  showAccessibleTableToggle: true,
  locale: "en-US"
};

export interface GGSpec {
  preset: GGPreset;
  theme: GGThemeName;
  palette: GGPaletteName;
  coordFlip: boolean;
  repel: GGRepelOptions;
  smoothMethod: "none" | "ols" | "loess";
  overdispersion: boolean;
  clusterMethod: "ward" | "complete" | "average" | "none";
  showRiskTable: boolean;
  grammarSpecJson?: string;
  facet?: GGFacetConfig;
  clinical?: GGClinicalConfig;
  clinicalV4?: GGClinicalV4Config;
  spc?: GGSpcConfig;
  qualityV4?: GGQualityV4Config;
  analytics?: GGAnalyticsConfig;
  financeV5?: GGFinanceV5Config;
  omicsV5?: GGOmicsV5Config;
  reliabilityV5?: GGReliabilityV5Config;
  networkV5?: GGNetworkV5Config;
  mlopsV6?: GGMlopsV6Config;
  surveyEconV7?: GGSurveyEconV7Config;
  esgOpsV8?: GGEsgOpsV8Config;
  engV9?: GGEngV9Config;
  styling?: GGStylingConfig;
  accessibility?: GGAccessibilityConfig;
}

export const DEFAULT_GG_CLINICAL_CONFIG: GGClinicalConfig = {
  comparisonTest: "wilcoxon",
  pAdjustMethod: "BH",
  pAdjustScope: "panel",
  showRecistLines: true,
  showYoudenLabel: true,
  rocCurveMode: "roc",
  showBracketsOnDistributions: false
};

export const DEFAULT_GG_SPEC: GGSpec = {
  preset: "scatter_repel",
  theme: "minimal",
  palette: "viridis",
  coordFlip: false,
  repel: {
    enabled: true,
    force: 1.0,
    forcePull: 1.0,
    boxPadding: 4,
    pointPadding: 4,
    maxOverlaps: 10,
    minSegmentLength: 6,
    direction: "both",
    maxIter: 1500,
    maxTimeMs: 200,
    seed: 42
  },
  smoothMethod: "none",
  overdispersion: false,
  clusterMethod: "ward",
  showRiskTable: true,
  grammarSpecJson: "",
  facet: {
    mode: "none",
    scales: "fixed"
  },
  clinical: DEFAULT_GG_CLINICAL_CONFIG,
  clinicalV4: DEFAULT_GG_CLINICAL_V4_CONFIG,
  spc: DEFAULT_GG_SPC_CONFIG,
  qualityV4: DEFAULT_GG_QUALITY_V4_CONFIG,
  analytics: DEFAULT_GG_ANALYTICS_CONFIG,
  financeV5: DEFAULT_GG_FINANCE_V5_CONFIG,
  omicsV5: DEFAULT_GG_OMICS_V5_CONFIG,
  reliabilityV5: DEFAULT_GG_RELIABILITY_V5_CONFIG,
  networkV5: DEFAULT_GG_NETWORK_V5_CONFIG,
  mlopsV6: DEFAULT_GG_MLOPS_V6_CONFIG,
  surveyEconV7: DEFAULT_GG_SURVEY_ECON_V7_CONFIG,
  esgOpsV8: DEFAULT_GG_ESG_OPS_V8_CONFIG,
  engV9: DEFAULT_GG_ENG_V9_CONFIG,
  styling: DEFAULT_GG_STYLING_CONFIG,
  accessibility: DEFAULT_GG_ACCESSIBILITY_CONFIG
};

export interface GGAesMapping {
  x?: string;
  y?: string;
  y2?: string;
  ymin?: string;
  ymax?: string;
  xend?: string;
  yend?: string;
  color?: string;
  fill?: string;
  size?: string;
  shape?: string;
  alpha?: string;
  label?: string;
  labelPriority?: string;
  group?: string;
  facetRow?: string;
  facetCol?: string;
}

export type GGStatType =
  | "identity"
  | "bin"
  | "density"
  | "boxplot"
  | "smooth"
  | "summary"
  | "km"
  | "funnel"
  | "cluster"
  | "bland_altman"
  | "count";

export interface GGStatSpec {
  type: GGStatType;
  params?: Readonly<Record<string, string | number | boolean | null>>;
}

export type GGGeomType =
  | "point"
  | "line"
  | "path"
  | "area"
  | "ribbon"
  | "bar"
  | "col"
  | "tile"
  | "rect"
  | "segment"
  | "text"
  | "text_repel"
  | "label_repel"
  | "violin"
  | "boxplot"
  | "density_ridge"
  | "step"
  | "error_bar"
  | "hline"
  | "vline"
  | "abline"
  | "rug";

export interface GGGeomLayer {
  id?: string;
  geom: GGGeomType;
  aes?: Partial<GGAesMapping>;
  stat?: GGStatSpec;
  position?: "identity" | "jitter" | "dodge" | "stack" | "fill";
  params?: Readonly<Record<string, string | number | boolean | null>>;
  visible?: boolean;
  zIndex?: number;
  seed?: number;
}

export interface GGCoordSpec {
  type: "cartesian" | "flip" | "fixed";
  xlim?: readonly [number, number];
  ylim?: readonly [number, number];
  clip?: boolean;
  aspectRatio?: number;
}

export interface GGViewport {
  width: number;
  height: number;
}

export interface GGMargins {
  top: number;
  right: number;
  bottom: number;
  left: number;
}

export interface GGPanelRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface GGLayeredSpec {
  preset?: GGPreset;
  aes: GGAesMapping;
  layers: readonly GGGeomLayer[];
  scales?: {
    x?: GGScaleType;
    y?: Exclude<GGScaleType, "time">;
    color?: GGPaletteName;
    sizeRange?: readonly [number, number];
  };
  coord: GGCoordSpec;
  facet: GGFacetConfig;
  theme: GGThemeName;
  palette: GGPaletteName;
  repel?: Partial<GGRepelOptions>;
  title?: string;
  subtitle?: string;
  caption?: string;
  xLabel?: string;
  yLabel?: string;
}

export interface HighContrastPalette {
  isHighContrast: boolean;
  background: string;
  foreground: string;
  foregroundNeutralSecondary?: string;
  foregroundNeutralLight?: string;
  hyperlink?: string;
  tableAccent?: string;
  good?: string;
  neutral?: string;
  bad?: string;
  grid?: string;
  axis?: string;
  selection?: string;
  muted?: string;
}
