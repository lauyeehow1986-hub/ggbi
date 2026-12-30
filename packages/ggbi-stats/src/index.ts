export const STATS_MODULE_VERSION = "0.1.0";

export interface NumericSeries {
  values: number[];
}

export interface ConfidenceInterval {
  estimate: number;
  lower95: number;
  upper95: number;
}

export * from "./distributions.js";
export * from "./funnel.js";
export * from "./kde.js";
export * from "./smooth.js";
export * from "./hclust.js";
export * from "./survival.js";
export * from "./forest.js";
export * from "./blandAltman.js";
export * from "./lmDiagnostics.js";
