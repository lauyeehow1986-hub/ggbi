export function generateCapabilitiesJson(preset = "ggbi_studio_v4", windowCount = 10000) {
  return {
    privileges: [],
    dataRoles: [
      { displayName: "X / Category / Time / Dose", name: "x", kind: "GroupingOrMeasure" },
      { displayName: "Y / Value / Numerator / Score", name: "y", kind: "Measure" },
      { displayName: "Y2 / Denominator / Event / Duration", name: "y2", kind: "Measure" },
      { displayName: "Color / Group / Operator / Model", name: "color", kind: "GroupingOrMeasure" },
      { displayName: "Size / Weight / Replicate", name: "size", kind: "Measure" },
      { displayName: "Repel Label / Subject / Part ID", name: "label", kind: "Grouping" },
      { displayName: "Label Priority", name: "labelPriority", kind: "Measure" },
      { displayName: "Facet Row / Phase Split", name: "facetRow", kind: "Grouping" },
      { displayName: "Facet Column", name: "facetCol", kind: "Grouping" },
      { displayName: "Tooltips / Multivariate Extra Vars", name: "tooltips", kind: "Measure" }
    ],
    drilldown: { roles: ["x"] },
    dataViewMappings: [
      {
        table: {
          rows: {
            select: [
              { for: { in: "x" } },
              { for: { in: "y" } },
              { for: { in: "y2" } },
              { for: { in: "color" } },
              { for: { in: "size" } },
              { for: { in: "label" } },
              { for: { in: "labelPriority" } },
              { for: { in: "facetRow" } },
              { for: { in: "facetCol" } },
              { for: { in: "tooltips" } }
            ],
            dataReductionAlgorithm: { window: { count: windowCount } }
          }
        }
      }
    ],
    objects: {
      chartConfig: {
        properties: {
          preset: {
            type: {
              enumeration: [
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
                { value: "spc_control_suite", displayName: "15. [SPC] Control Chart Suite (XmR/Laney/EWMA/CUSUM)" },
                { value: "corrplot_clustered", displayName: "16. [Analytics] Clustered Correlation Matrix" },
                { value: "pca_umap_biplot", displayName: "17. [Analytics] PCA / UMAP Biplot + Ellipses" },
                { value: "shap_beeswarm", displayName: "18. [Analytics] SHAP Beeswarm / Waterfall" },
                { value: "alluvial_mosaic", displayName: "19. [Analytics] Alluvial & Mosaic Plot" },
                { value: "hexbin_contour", displayName: "20. [Analytics] Hexbin & 2D Contour" },
                { value: "competing_risks_rmst", displayName: "21. [Clinical v4] Competing Risks (Aalen-Johansen) & RMST" },
                { value: "calibration_dca", displayName: "22. [Clinical v4] Calibration Curve & Decision Curve (DCA)" },
                { value: "dose_response_4pl", displayName: "23. [Clinical v4] 4PL / 5PL Dose-Response (EC50/IC50)" },
                { value: "process_capability", displayName: "24. [Quality v4] Process Capability (Normal / Box-Cox / Clements)" },
                { value: "multivariate_spc", displayName: "25. [Quality v4] Multivariate SPC (Hotelling T2 / MEWMA)" },
                { value: "gage_rr_anova", displayName: "26. [Quality v4] Crossed Gage R&R (ANOVA MSA 6-Pack)" }
              ]
            }
          },
          theme: {
            type: {
              enumeration: [
                { value: "minimal", displayName: "theme_minimal()" },
                { value: "bw", displayName: "theme_bw()" },
                { value: "classic", displayName: "theme_classic()" },
                { value: "pubr", displayName: "theme_pubr()" },
                { value: "tufte", displayName: "theme_tufte()" },
                { value: "dark", displayName: "theme_dark()" }
              ]
            }
          },
          palette: {
            type: {
              enumeration: [
                { value: "cividis", displayName: "Cividis (Accessible Default)" },
                { value: "viridis", displayName: "Viridis" },
                { value: "okabe_ito", displayName: "Okabe-Ito Discrete" },
                { value: "rdbu", displayName: "RdBu Diverging" },
                { value: "npg", displayName: "ggsci: Nature (NPG)" },
                { value: "lancet", displayName: "ggsci: Lancet" },
                { value: "nejm", displayName: "ggsci: NEJM" },
                { value: "jama", displayName: "ggsci: JAMA" },
                { value: "jco", displayName: "ggsci: JCO" }
              ]
            }
          },
          coordFlip: { type: { bool: true } },
          showAccessibleTable: { type: { bool: true } },
          grammarSpecJson: { type: { text: true } }
        }
      },
      capabilityConfig: {
        properties: {
          lsl: { type: { numeric: true } },
          usl: { type: { numeric: true } },
          target: { type: { numeric: true } },
          nonNormalMode: {
            type: {
              enumeration: [
                { value: "normal", displayName: "Normal (Cp/Cpk/Pp/Ppk)" },
                { value: "box_cox", displayName: "Box-Cox Transformed" },
                { value: "clements", displayName: "Clements Percentile (Non-Parametric)" }
              ]
            }
          }
        }
      },
      general: { properties: { filter: { type: { filter: {} } } } },
      dataReductionCustomization: { properties: { rowCount: { type: { numeric: true } } } }
    },
    supportsHighlight: true,
    supportsKeyboardFocus: true,
    supportsLandingPage: true,
    supportsEmptyDataView: true,
    tooltips: {
      supportedTypes: { default: true, canvas: true },
      roles: ["tooltips"],
      supportEnhancedTooltips: true
    },
    _metaGeneratedForPreset: preset
  };
}
