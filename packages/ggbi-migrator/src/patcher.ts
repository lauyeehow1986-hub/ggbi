/**
 * Microsoft PBIR visualContainer/2.0.0 schema-compliant migration patch generator & validator
 * targeting ggBI Studio (ggBIStudioA1B2C3D4E5F64789ABCD1234567890EF) across all 84 presets.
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

const ROLE_ORDER_BY_PRESET: Readonly<Record<MigratorPreset, readonly string[]>> = {
  scatter_repel: ["x", "y", "label", "color", "size"],
  funnel_spiegelhalter: ["y", "y2", "label", "color"],
  funnel_conversion: ["x", "y", "color"],
  heatmap_clustered: ["x", "color", "y", "facetRow"],
  raincloud: ["x", "y", "color", "facetRow"],
  ridgeline: ["x", "y", "color", "facetRow"],
  violin_beeswarm: ["x", "y", "color", "facetRow"],
  kaplan_meier: ["x", "y2", "color", "tooltips"],
  forest_plot: ["label", "y", "y2", "size"],
  bland_altman: ["y", "y2", "label"],
  significance_brackets: ["x", "y", "facetRow"],
  oncology_waterfall_swimmer: ["label", "y", "y2", "color"],
  roc_delong: ["y", "y2", "color", "label"],
  upset_plot: ["label", "x"],
  spc_control_suite: ["x", "y", "y2", "facetRow", "label"],
  corrplot_clustered: ["x", "label", "y"],
  pca_umap_biplot: ["x", "label", "y", "color"],
  shap_beeswarm: ["x", "y", "size", "label"],
  alluvial_mosaic: ["x", "color", "y"],
  hexbin_contour: ["x", "y"],
  competing_risks_rmst: ["x", "y", "color"],
  calibration_dca: ["x", "y", "color"],
  dose_response_4pl: ["x", "y", "color"],
  process_capability: ["y", "x", "facetRow"],
  multivariate_spc: ["x", "y", "color"],
  gage_rr_anova: ["x", "y", "color"],
  efficient_frontier: ["x", "y", "color", "label"],
  drawdown_var: ["x", "y"],
  loss_triangle: ["x", "y", "color"],
  ibcs_variance_bridge: ["x", "y", "color"],
  yield_curve_nss: ["x", "y", "facetRow"],
  manhattan_qq: ["x", "y", "color", "label"],
  oncoprint_matrix: ["x", "label", "color"],
  gsea_ma_plot: ["x", "y", "color", "y2"],
  chord_circos: ["x", "color", "y"],
  weibull_reliability: ["x", "y2", "facetRow"],
  lorenz_pareto: ["x", "y"],
  ternary_diagram: ["x", "y", "y2", "color", "label"],
  gantt_cpm: ["x", "y", "color", "facetCol"],
  polar_wind_rose: ["x", "y", "color"],
  network_graph: ["x", "color", "y"],
  causal_dag: ["x", "color", "y"],
  marimekko_mekko: ["x", "color", "y"],
  stl_acf_timeseries: ["x", "y", "facetRow"],
  cohort_retention: ["x", "color", "y"],
  hex_tile_cartogram: ["x", "y"],
  confusion_lift_gain: ["x", "color", "y"],
  pdp_ice_plot: ["x", "y", "color"],
  drift_psi_monitor: ["x", "y", "color"],
  ab_sequential_test: ["x", "y", "y2", "color"],
  consort_flowchart: ["x", "y", "color", "facetCol"],
  pkpd_vpc_spider: ["x", "y", "y2", "color"],
  heor_ce_plane_ceac: ["x", "y", "color", "label"],
  candlestick_bollinger: ["x", "y", "y2", "size"],
  bullet_vintage_credit: ["x", "y", "y2", "color"],
  process_mining_dfg: ["x", "color", "y"],
  ishikawa_oee_rul: ["x", "y", "color"],
  phylo_tree_ggtree: ["x", "color", "y"],
  scrna_dotplot: ["x", "label", "y", "y2"],
  calendar_horizon_pyramid: ["x", "y", "color"],
  likert_diverging: ["x", "color", "y"],
  bump_rank_chart: ["x", "y", "color"],
  event_study_did: ["x", "y", "y2", "color"],
  coef_multi_model: ["x", "y", "y2", "color"],
  mmm_saturation_curve: ["x", "y", "color"],
  parallel_coords: ["x", "y", "label", "color"],
  method_comparison_pb: ["x", "y", "label"],
  bivariate_hex_map: ["x", "y", "y2"],
  taylor_diagram: ["x", "y", "y2", "color"],
  regression_diagnostics: ["x", "y", "label"],
  macc_abatement: ["x", "y", "y2", "color"],
  energy_sankey_balance: ["x", "color", "y", "facetCol"],
  load_duration_carpet: ["x", "y", "y2"],
  hr_nine_box: ["x", "y", "color", "label"],
  pay_equity_band: ["x", "y", "color", "label"],
  abc_xyz_matrix: ["x", "y", "y2", "color"],
  edish_hys_law: ["x", "y", "color", "label"],
  epi_curve_rt: ["x", "y"],
  splom_pairs: ["features", "color"],
  bode_nyquist_freq: ["x", "y", "y2", "color"],
  multi_axis_strip: ["x", "features"],
  smith_chart: ["x", "y", "color", "label"],
  od_flow_map: ["x", "y2", "y", "color"],
  doe_effects_rsm: ["x", "y", "y2", "color"]
};

const WIDE_PRESETS: ReadonlySet<MigratorPreset> = new Set([
  "splom_pairs",
  "multi_axis_strip"
]);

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

  if (WIDE_PRESETS.has(preset) && boundFields.length >= 2) {
    if (preset === "multi_axis_strip") {
      queryState.x = { projections: [{ queryRef: boundFields[0] }] };
      queryState.features = {
        projections: boundFields.slice(1).map((queryRef) => ({ queryRef }))
      };
    } else {
      queryState.features = {
        projections: boundFields.map((queryRef) => ({ queryRef }))
      };
    }
    return queryState;
  }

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
          enabled: pbiBool(
            analysis.hasRepel ||
              analysis.targetPreset === "scatter_repel" ||
              analysis.targetPreset === "roc_delong" ||
              analysis.targetPreset === "smith_chart" ||
              analysis.targetPreset === "od_flow_map" ||
              analysis.targetPreset === "doe_effects_rsm"
          )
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
    analysis.targetPreset === "hexbin_contour" ||
    analysis.targetPreset === "splom_pairs" ||
    analysis.targetPreset === "parallel_coords"
  ) {
    objects.analyticsConfig = [
      {
        properties: {
          enableBrushLasso: pbiBool(true)
        }
      }
    ];
  }

  if (analysis.targetPreset === "bode_nyquist_freq") {
    objects.esgOpsV8 = [
      {
        properties: {
          freqMode: pbiStr(/nyquist/i.test(detected.script) ? "nyquist" : "bode")
        }
      }
    ];
  } else if (analysis.targetPreset === "load_duration_carpet") {
    objects.esgOpsV8 = [
      {
        properties: {
          loadMode: pbiStr(/duration/i.test(detected.script) ? "duration" : "carpet")
        }
      }
    ];
  }

  if (analysis.targetPreset === "doe_effects_rsm") {
    objects.engV9 = [
      {
        properties: {
          doeMode: pbiStr(/rsm|contour|surface/i.test(detected.script) ? "rsm_contour" : "half_normal")
        }
      }
    ];
  } else if (analysis.targetPreset === "smith_chart") {
    objects.engV9 = [
      {
        properties: {
          smithShowVswr: pbiBool(true)
        }
      }
    ];
  } else if (analysis.targetPreset === "od_flow_map") {
    objects.engV9 = [
      {
        properties: {
          odRegion: pbiStr("world")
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
