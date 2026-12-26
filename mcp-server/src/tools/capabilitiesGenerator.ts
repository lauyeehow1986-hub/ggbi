export function generateCapabilitiesJson(preset = "ggbi_studio_v3", windowCount = 10000) {
  return {
    privileges: [],
    dataRoles: [
      { displayName: "X / Category / Time / Study", name: "x", kind: "GroupingOrMeasure" },
      { displayName: "Y / Value / Numerator / Score", name: "y", kind: "Measure" },
      { displayName: "Y2 / Denominator / Event / Duration", name: "y2", kind: "Measure" },
      { displayName: "Color / Group / Strata / Model", name: "color", kind: "GroupingOrMeasure" },
      { displayName: "Size / Weight / Feature Value", name: "size", kind: "Measure" },
      { displayName: "Repel Label / Subject ID", name: "label", kind: "Grouping" },
      { displayName: "Label Priority", name: "labelPriority", kind: "Measure" },
      { displayName: "Facet Row / Phase Split", name: "facetRow", kind: "Grouping" },
      { displayName: "Facet Column", name: "facetCol", kind: "Grouping" },
      { displayName: "Tooltips", name: "tooltips", kind: "Measure" }
    ],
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
            dataReductionAlgorithm: {
              window: { count: windowCount }
            }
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
                { value: "hexbin_contour", displayName: "20. [Analytics] High-Density Hexbin & 2D Contour" }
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
          grammarSpecJson: { type: { text: true } }
        }
      },
      repelConfig: {
        properties: {
          enabled: { type: { bool: true } },
          force: { type: { numeric: true } },
          forcePull: { type: { numeric: true } },
          boxPadding: { type: { numeric: true } },
          pointPadding: { type: { numeric: true } },
          maxOverlaps: { type: { numeric: true } },
          minSegmentLength: { type: { numeric: true } },
          direction: {
            type: {
              enumeration: [
                { value: "both", displayName: "Both Axes" },
                { value: "y", displayName: "Vertical Only" },
                { value: "x", displayName: "Horizontal Only" }
              ]
            }
          }
        }
      },
      clinicalConfig: {
        properties: {
          comparisonTest: {
            type: {
              enumeration: [
                { value: "wilcoxon", displayName: "Mann-Whitney / Wilcoxon" },
                { value: "welch_t", displayName: "Welch's t-test" },
                { value: "kruskal", displayName: "Kruskal-Wallis (3+ groups)" }
              ]
            }
          },
          pAdjustMethod: {
            type: {
              enumeration: [
                { value: "BH", displayName: "Benjamini-Hochberg (FDR)" },
                { value: "holm", displayName: "Holm-Bonferroni" },
                { value: "bonferroni", displayName: "Bonferroni" },
                { value: "none", displayName: "None" }
              ]
            }
          },
          showRecistLines: { type: { bool: true } },
          showYoudenLabel: { type: { bool: true } }
        }
      },
      spcConfig: {
        properties: {
          spcChartType: {
            type: {
              enumeration: [
                { value: "xmr", displayName: "XmR (Individuals & Moving Range)" },
                { value: "xbar_r", displayName: "Xbar-R" },
                { value: "xbar_s", displayName: "Xbar-S" },
                { value: "p", displayName: "p Chart (Proportions)" },
                { value: "u", displayName: "u Chart (Rates)" },
                { value: "laney_p", displayName: "Laney p' (Overdispersion)" },
                { value: "laney_u", displayName: "Laney u' (Overdispersion)" },
                { value: "ewma", displayName: "EWMA (Small Shifts)" },
                { value: "cusum", displayName: "Tabular CUSUM (Small Shifts)" }
              ]
            }
          },
          ruleSet: {
            type: {
              enumeration: [
                { value: "nelson_8", displayName: "All 8 Nelson Rules" },
                { value: "western_electric", displayName: "Western Electric (4 Rules)" },
                { value: "anhoj", displayName: "Anhøj Run Rules (qicharts2)" },
                { value: "nhs_mdc", displayName: "NHS Making Data Count" }
              ]
            }
          },
          improvementDirection: {
            type: {
              enumeration: [
                { value: "neutral", displayName: "Neutral" },
                { value: "increase", displayName: "Higher is Better" },
                { value: "decrease", displayName: "Lower is Better" }
              ]
            }
          },
          targetValue: { type: { numeric: true } },
          showMdcIcons: { type: { bool: true } }
        }
      },
      general: {
        properties: {
          filter: { type: { filter: {} } }
        }
      },
      dataReductionCustomization: {
        properties: {
          rowCount: { type: { numeric: true } }
        }
      }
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
