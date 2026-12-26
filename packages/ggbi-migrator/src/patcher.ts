/**
 * Microsoft PBIR visualContainer/2.0.0 schema-compliant migration patch generator & validator
 * targeting ggBI Studio (ggBIStudioA1B2C3D4E5F64789ABCD1234567890EF).
 */
import type { MigratorPreset } from "./analyzer.js";
import type { DetectedScriptVisual } from "./scanner.js";

export const GGBI_VISUAL_TYPE = "ggBIStudioA1B2C3D4E5F64789ABCD1234567890EF";
export const PBIR_VISUAL_CONTAINER_SCHEMA =
  "https://developer.microsoft.com/json-schemas/fabric/item/report/definition/visualContainer/2.0.0/schema.json";

export interface PbirLiteralExpr {
  expr: {
    Literal: {
      Value: string;
    };
  };
}

export interface PbirGgbiVisualPatch {
  $schema: string;
  name: string;
  visual: {
    visualType: string;
    query: {
      queryState: Record<string, { projections: Array<{ queryRef: string }> }>;
    };
    objects: Record<string, Array<{ properties: Record<string, PbirLiteralExpr> }>>;
  };
}

export interface PbirPatchValidationResult {
  valid: boolean;
  errors: string[];
}

const ROLE_ORDER_BY_PRESET: Readonly<Partial<Record<MigratorPreset, readonly string[]>>> = {
  scatter_repel: ["x", "y", "label", "color", "size"],
  roc_delong: ["y", "y2", "color", "label"],
  spc_control_suite: ["x", "y", "y2", "facetRow", "label"],
  kaplan_meier: ["x", "y2", "color", "tooltips"],
  heatmap_clustered: ["x", "color", "y", "facetRow"],
  shap_beeswarm: ["x", "y", "size", "label"],
  oncology_waterfall_swimmer: ["label", "y", "y2", "color"],
  significance_brackets: ["x", "y", "facetRow"],
  upset_plot: ["label", "x"],
  forest_plot: ["label", "y", "y2", "size"],
  funnel_spiegelhalter: ["y", "y2", "label", "color"],
  bland_altman: ["y", "y2", "label"],
  corrplot_clustered: ["x", "label", "y"],
  pca_umap_biplot: ["x", "label", "y", "color"],
  alluvial_mosaic: ["x", "color", "y"],
  hexbin_contour: ["x", "y"]
};

function pbiStr(value: string): PbirLiteralExpr {
  const escaped = value.replace(/'/g, "''");
  return { expr: { Literal: { Value: `'${escaped}'` } } };
}

function pbiBool(value: boolean): PbirLiteralExpr {
  return { expr: { Literal: { Value: value ? "true" : "false" } } };
}

export function mapBoundFieldsToRoles(
  boundFields: readonly string[],
  preset: MigratorPreset
): Record<string, { projections: Array<{ queryRef: string }> }> {
  const roles = ROLE_ORDER_BY_PRESET[preset] ?? ["x", "y", "color", "label"];
  const queryState: Record<string, { projections: Array<{ queryRef: string }> }> = {};
  for (let i = 0; i < boundFields.length && i < roles.length; i++) {
    const role = roles[i];
    const queryRef = boundFields[i];
    queryState[role] = { projections: [{ queryRef }] };
  }
  return queryState;
}

export function generatePbirMigrationPatch(
  detected: DetectedScriptVisual,
  options?: { theme?: string; palette?: string }
): PbirGgbiVisualPatch {
  const { analysis } = detected;
  const theme = options?.theme ?? "minimal";
  const palette = options?.palette ?? analysis.palette ?? "viridis";

  const objects: Record<string, Array<{ properties: Record<string, PbirLiteralExpr> }>> = {
    chartConfig: [
      {
        properties: {
          preset: pbiStr(analysis.targetPreset),
          theme: pbiStr(theme),
          palette: pbiStr(palette)
        }
      }
    ],
    repelConfig: [
      {
        properties: {
          enabled: pbiBool(analysis.hasRepel || analysis.targetPreset === "scatter_repel" || analysis.targetPreset === "roc_delong")
        }
      }
    ]
  };

  if (analysis.smoothMethod !== "none") {
    objects.statsConfig = [
      { properties: { smoothMethod: pbiStr(analysis.smoothMethod) } }
    ];
  } else if (analysis.targetPreset === "kaplan_meier" && analysis.showRiskTable) {
    objects.statsConfig = [
      { properties: { showRiskTable: pbiBool(true) } }
    ];
  } else if (analysis.targetPreset === "heatmap_clustered") {
    objects.statsConfig = [
      { properties: { clusterMethod: pbiStr("ward") } }
    ];
  }

  if (analysis.targetPreset === "spc_control_suite") {
    objects.spcConfig = [
      {
        properties: {
          spcChartType: pbiStr(analysis.spcChartType ?? "xmr"),
          ruleSet: pbiStr("nelson_8"),
          showMdcIcons: pbiBool(true),
          showSecondaryPanel: pbiBool(true)
        }
      }
    ];
  }

  if (
    analysis.targetPreset === "roc_delong" ||
    analysis.targetPreset === "significance_brackets" ||
    analysis.targetPreset === "oncology_waterfall_swimmer"
  ) {
    objects.clinicalConfig = [
      {
        properties: {
          showYoudenLabel: pbiBool(analysis.targetPreset === "roc_delong"),
          showRecistLines: pbiBool(analysis.targetPreset === "oncology_waterfall_swimmer"),
          pAdjustMethod: pbiStr("BH")
        }
      }
    ];
  }

  if (
    analysis.targetPreset === "corrplot_clustered" ||
    analysis.targetPreset === "pca_umap_biplot" ||
    analysis.targetPreset === "shap_beeswarm" ||
    analysis.targetPreset === "alluvial_mosaic" ||
    analysis.targetPreset === "hexbin_contour"
  ) {
    objects.analyticsConfig = [
      {
        properties: {
          enableBrushLasso: pbiBool(true)
        }
      }
    ];
  }

  return {
    $schema: PBIR_VISUAL_CONTAINER_SCHEMA,
    name: detected.visualName,
    visual: {
      visualType: GGBI_VISUAL_TYPE,
      query: {
        queryState: mapBoundFieldsToRoles(detected.boundFields, analysis.targetPreset)
      },
      objects
    }
  };
}

export function validatePbirPatch(patch: unknown): PbirPatchValidationResult {
  const errors: string[] = [];
  if (!patch || typeof patch !== "object") {
    return { valid: false, errors: ["Patch must be an object."] };
  }
  const obj = patch as Partial<PbirGgbiVisualPatch>;
  if (obj.$schema !== PBIR_VISUAL_CONTAINER_SCHEMA) {
    errors.push(`Expected $schema to be ${PBIR_VISUAL_CONTAINER_SCHEMA}.`);
  }
  if (!obj.name || typeof obj.name !== "string") {
    errors.push("Missing or invalid visual container name.");
  }
  if (!obj.visual || typeof obj.visual !== "object") {
    errors.push("Missing visual object.");
    return { valid: false, errors };
  }
  if (obj.visual.visualType !== GGBI_VISUAL_TYPE) {
    errors.push(`Expected visualType ${GGBI_VISUAL_TYPE}.`);
  }
  if (!obj.visual.query || typeof obj.visual.query.queryState !== "object") {
    errors.push("Missing visual.query.queryState object.");
  }
  const chartConfig = obj.visual.objects?.chartConfig?.[0]?.properties;
  if (!chartConfig?.preset?.expr?.Literal?.Value) {
    errors.push("Missing objects.chartConfig[0].properties.preset literal.");
  }
  return { valid: errors.length === 0, errors };
}
