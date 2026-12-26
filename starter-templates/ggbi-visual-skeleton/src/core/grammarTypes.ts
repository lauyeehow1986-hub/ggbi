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
  | "bland_altman";

export type GGThemeName = "minimal" | "bw" | "classic" | "light" | "dark" | "pubr";
export type GGPaletteName = "viridis" | "cividis" | "inferno" | "plasma" | "okabe_ito" | "rdbu";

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
  repel: GGRepelOptions;
  smoothMethod: "none" | "ols" | "loess";
  overdispersion: boolean;
  clusterMethod: "ward" | "complete" | "average" | "none";
  showRiskTable: boolean;
}
