export interface GrammarOverlayResult<TSpec> {
  spec: TSpec;
  applied: boolean;
  error: string | null;
}

const VALID_PRESETS = new Set([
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
  "hexbin_contour"
]);

const VALID_THEMES = new Set(["minimal", "bw", "classic", "light", "dark", "pubr"]);
const VALID_PALETTES = new Set([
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
  "jco"
]);
const VALID_SMOOTH = new Set(["none", "ols", "loess"]);
const VALID_CLUSTER = new Set(["ward", "complete", "average", "none"]);

const FORBIDDEN_KEYS = new Set(["__proto__", "constructor", "prototype"]);

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function ownVal(obj: Record<string, unknown>, key: string): unknown {
  if (FORBIDDEN_KEYS.has(key)) return undefined;
  return Object.prototype.hasOwnProperty.call(obj, key) ? obj[key] : undefined;
}

function copyIfBool(
  src: Record<string, unknown>,
  dst: Record<string, unknown>,
  key: string
): boolean {
  const val = ownVal(src, key);
  if (typeof val === "boolean") {
    dst[key] = val;
    return true;
  }
  return false;
}

function copyIfFiniteNum(
  src: Record<string, unknown>,
  dst: Record<string, unknown>,
  key: string
): boolean {
  const val = ownVal(src, key);
  if (typeof val === "number" && Number.isFinite(val)) {
    dst[key] = val;
    return true;
  }
  return false;
}

function copyIfEnum(
  src: Record<string, unknown>,
  dst: Record<string, unknown>,
  key: string,
  allowed: Set<string>
): boolean {
  const val = ownVal(src, key);
  if (typeof val === "string" && allowed.has(val)) {
    dst[key] = val;
    return true;
  }
  return false;
}

function mergeSection(
  baseSection: unknown,
  overlaySection: unknown,
  merger: (src: Record<string, unknown>, dst: Record<string, unknown>) => boolean
): { merged: Record<string, unknown>; changed: boolean } | null {
  if (!isPlainObject(overlaySection)) return null;
  const dst: Record<string, unknown> = isPlainObject(baseSection) ? { ...baseSection } : {};
  const changed = merger(overlaySection, dst);
  return { merged: dst, changed };
}

export function parseGrammarJsonOverlay<TSpec extends Record<string, unknown>>(
  rawJson: string | undefined | null,
  baseSpec: TSpec
): GrammarOverlayResult<TSpec> {
  if (rawJson === undefined || rawJson === null) {
    return { spec: baseSpec, applied: false, error: null };
  }
  if (typeof rawJson !== "string") {
    return { spec: baseSpec, applied: false, error: "Grammar JSON must be a string." };
  }
  const trimmed = rawJson.trim();
  if (trimmed === "") {
    return { spec: baseSpec, applied: false, error: null };
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(trimmed);
  } catch (err) {
    return {
      spec: baseSpec,
      applied: false,
      error: err instanceof Error ? err.message : "Invalid JSON syntax."
    };
  }

  if (!isPlainObject(parsed)) {
    return {
      spec: baseSpec,
      applied: false,
      error: "Grammar JSON root must be a plain JSON object."
    };
  }

  const next: Record<string, unknown> = { ...baseSpec };
  let applied = false;

  applied = copyIfEnum(parsed, next, "preset", VALID_PRESETS) || applied;
  applied = copyIfEnum(parsed, next, "theme", VALID_THEMES) || applied;
  applied = copyIfEnum(parsed, next, "palette", VALID_PALETTES) || applied;
  applied = copyIfBool(parsed, next, "coordFlip") || applied;
  applied = copyIfEnum(parsed, next, "smoothMethod", VALID_SMOOTH) || applied;
  applied = copyIfBool(parsed, next, "overdispersion") || applied;
  applied = copyIfEnum(parsed, next, "clusterMethod", VALID_CLUSTER) || applied;
  applied = copyIfBool(parsed, next, "showRiskTable") || applied;

  const repelRes = mergeSection(ownVal(baseSpec, "repel"), ownVal(parsed, "repel"), (src, dst) => {
    let ch = false;
    ch = copyIfBool(src, dst, "enabled") || ch;
    ch = copyIfFiniteNum(src, dst, "force") || ch;
    ch = copyIfFiniteNum(src, dst, "forcePull") || ch;
    ch = copyIfFiniteNum(src, dst, "boxPadding") || ch;
    ch = copyIfFiniteNum(src, dst, "pointPadding") || ch;
    ch = copyIfFiniteNum(src, dst, "maxOverlaps") || ch;
    ch = copyIfFiniteNum(src, dst, "minSegmentLength") || ch;
    ch = copyIfEnum(src, dst, "direction", new Set(["both", "x", "y"])) || ch;
    ch = copyIfFiniteNum(src, dst, "maxIter") || ch;
    ch = copyIfFiniteNum(src, dst, "maxTimeMs") || ch;
    ch = copyIfFiniteNum(src, dst, "seed") || ch;
    return ch;
  });
  if (repelRes?.changed) {
    next.repel = repelRes.merged;
    applied = true;
  }

  const facetRes = mergeSection(ownVal(baseSpec, "facet"), ownVal(parsed, "facet"), (src, dst) => {
    let ch = false;
    ch = copyIfEnum(src, dst, "mode", new Set(["none", "wrap", "grid"])) || ch;
    ch = copyIfFiniteNum(src, dst, "ncol") || ch;
    ch = copyIfEnum(src, dst, "scales", new Set(["fixed", "free", "free_x", "free_y"])) || ch;
    return ch;
  });
  if (facetRes?.changed) {
    next.facet = facetRes.merged;
    applied = true;
  }

  const clinicalRes = mergeSection(
    ownVal(baseSpec, "clinical"),
    ownVal(parsed, "clinical"),
    (src, dst) => {
      let ch = false;
      ch = copyIfEnum(src, dst, "comparisonTest", new Set(["wilcoxon", "welch_t", "kruskal"])) || ch;
      ch = copyIfEnum(src, dst, "pAdjustMethod", new Set(["BH", "holm", "bonferroni", "none"])) || ch;
      ch = copyIfEnum(src, dst, "pAdjustScope", new Set(["panel", "facet"])) || ch;
      ch = copyIfBool(src, dst, "showRecistLines") || ch;
      ch = copyIfBool(src, dst, "showYoudenLabel") || ch;
      ch = copyIfEnum(src, dst, "rocCurveMode", new Set(["roc", "pr"])) || ch;
      ch = copyIfBool(src, dst, "showBracketsOnDistributions") || ch;
      return ch;
    }
  );
  if (clinicalRes?.changed) {
    next.clinical = clinicalRes.merged;
    applied = true;
  }

  const spcRes = mergeSection(ownVal(baseSpec, "spc"), ownVal(parsed, "spc"), (src, dst) => {
    let ch = false;
    ch =
      copyIfEnum(
        src,
        dst,
        "spcChartType",
        new Set(["xmr", "xbar_r", "xbar_s", "p", "np", "c", "u", "laney_p", "laney_u", "ewma", "cusum"])
      ) || ch;
    ch =
      copyIfEnum(src, dst, "ruleSet", new Set(["nelson_8", "western_electric", "anhoj", "nhs_mdc"])) ||
      ch;
    ch =
      copyIfEnum(src, dst, "improvementDirection", new Set(["neutral", "increase", "decrease"])) || ch;
    const tv = ownVal(src, "targetValue");
    if (tv === null || (typeof tv === "number" && Number.isFinite(tv))) {
      dst.targetValue = tv;
      ch = true;
    }
    ch = copyIfBool(src, dst, "showMdcIcons") || ch;
    ch = copyIfBool(src, dst, "showSecondaryPanel") || ch;
    ch = copyIfFiniteNum(src, dst, "ewmaLambda") || ch;
    ch = copyIfFiniteNum(src, dst, "ewmaL") || ch;
    ch = copyIfFiniteNum(src, dst, "cusumK") || ch;
    ch = copyIfFiniteNum(src, dst, "cusumH") || ch;
    return ch;
  });
  if (spcRes?.changed) {
    next.spc = spcRes.merged;
    applied = true;
  }

  const analyticsRes = mergeSection(
    ownVal(baseSpec, "analytics"),
    ownVal(parsed, "analytics"),
    (src, dst) => {
      let ch = false;
      ch = copyIfEnum(src, dst, "correlationMethod", new Set(["pearson", "spearman"])) || ch;
      ch = copyIfEnum(src, dst, "correlationLayout", new Set(["full", "upper", "lower"])) || ch;
      ch = copyIfEnum(src, dst, "projectionMethod", new Set(["pca", "umap"])) || ch;
      ch = copyIfBool(src, dst, "showConfidenceEllipses") || ch;
      ch = copyIfEnum(src, dst, "shapMode", new Set(["beeswarm", "waterfall"])) || ch;
      ch = copyIfEnum(src, dst, "categoricalMode", new Set(["alluvial", "mosaic"])) || ch;
      ch = copyIfEnum(src, dst, "densityMode", new Set(["hexbin", "contour", "both"])) || ch;
      ch = copyIfBool(src, dst, "enableBrushLasso") || ch;
      return ch;
    }
  );
  if (analyticsRes?.changed) {
    next.analytics = analyticsRes.merged;
    applied = true;
  }

  return {
    spec: applied ? (next as TSpec) : baseSpec,
    applied,
    error: null
  };
}
