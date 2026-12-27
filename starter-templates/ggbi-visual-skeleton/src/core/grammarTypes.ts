import powerbi from "powerbi-visuals-api";
import ISelectionId = powerbi.visuals.ISelectionId;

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
  | "gage_rr_anova";

export type GGThemeName = "minimal" | "bw" | "classic" | "pubr" | "tufte" | "dark";
export type GGPaletteName =
  | "cividis"
  | "viridis"
  | "okabe_ito"
  | "rdbu"
  | "npg"
  | "lancet"
  | "nejm"
  | "jama"
  | "jco";

export interface GGDataRow {
  rowIndex: number;
  x?: string | number | Date | null;
  y?: number | null;
  y2?: number | null;
  color?: string | number | null;
  size?: number | null;
  label?: string | null;
  labelPriority?: number | null;
  facetRow?: string | null;
  facetCol?: string | null;
  tooltipExtras: Array<{ displayName: string; value: string }>;
  selectionId: ISelectionId;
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

export interface GGSpec {
  preset: GGPreset;
  theme: GGThemeName;
  palette: GGPaletteName;
  coordFlip: boolean;
  showAccessibleTable: boolean;
  grammarSpecJson: string;
  repel: GGRepelOptions;
  lsl?: number;
  usl?: number;
  target?: number;
  nonNormalMode: "normal" | "box_cox" | "clements";
}
