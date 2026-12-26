export function generateCapabilitiesJson(preset: string, windowCount = 10000) {
  return {
    privileges: [],
    dataRoles: [
      { displayName: "X / Category / Time", name: "x", kind: "GroupingOrMeasure" },
      { displayName: "Y / Value / Numerator", name: "y", kind: "Measure" },
      { displayName: "Y2 / Denominator / Event", name: "y2", kind: "Measure" },
      { displayName: "Color / Group / Strata", name: "color", kind: "GroupingOrMeasure" },
      { displayName: "Size / Weight", name: "size", kind: "Measure" },
      { displayName: "Repel Label", name: "label", kind: "Grouping" },
      { displayName: "Label Priority", name: "labelPriority", kind: "Measure" },
      { displayName: "Facet Row", name: "facetRow", kind: "Grouping" },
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
                { value: "scatter_repel", displayName: "Scatter / Volcano (ggrepel)" },
                { value: "funnel_spiegelhalter", displayName: "Statistical Funnel (Spiegelhalter)" },
                { value: "funnel_conversion", displayName: "Conversion Funnel (ggplot)" },
                { value: "heatmap_clustered", displayName: "Clustered Heatmap" },
                { value: "raincloud", displayName: "Raincloud Plot" },
                { value: "ridgeline", displayName: "Ridgeline Plot (ggridges)" },
                { value: "violin_beeswarm", displayName: "Violin + Beeswarm" },
                { value: "kaplan_meier", displayName: "Kaplan-Meier Survival" },
                { value: "forest_plot", displayName: "Forest Plot" },
                { value: "bland_altman", displayName: "Bland-Altman / Slopegraph" }
              ]
            }
          },
          theme: {
            type: {
              enumeration: [
                { value: "minimal", displayName: "theme_minimal()" },
                { value: "bw", displayName: "theme_bw()" },
                { value: "classic", displayName: "theme_classic()" },
                { value: "light", displayName: "theme_light()" },
                { value: "dark", displayName: "theme_dark()" },
                { value: "pubr", displayName: "theme_pubr()" }
              ]
            }
          },
          palette: {
            type: {
              enumeration: [
                { value: "viridis", displayName: "Viridis (Colorblind Safe)" },
                { value: "cividis", displayName: "Cividis (Accessible Default)" },
                { value: "inferno", displayName: "Inferno" },
                { value: "plasma", displayName: "Plasma" },
                { value: "okabe_ito", displayName: "Okabe-Ito Discrete" },
                { value: "rdbu", displayName: "ColorBrewer RdBu Diverging" }
              ]
            }
          },
          coordFlip: { type: { bool: true } }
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
                { value: "y", displayName: "Vertical Only (Slope/Line)" },
                { value: "x", displayName: "Horizontal Only" }
              ]
            }
          }
        }
      },
      statsConfig: {
        properties: {
          smoothMethod: {
            type: {
              enumeration: [
                { value: "none", displayName: "None" },
                { value: "ols", displayName: "OLS Linear + 95% CI" },
                { value: "loess", displayName: "LOESS Smoother" }
              ]
            }
          },
          overdispersion: { type: { bool: true } },
          clusterMethod: {
            type: {
              enumeration: [
                { value: "ward", displayName: "Ward.D2" },
                { value: "complete", displayName: "Complete" },
                { value: "average", displayName: "Average (UPGMA)" },
                { value: "none", displayName: "No Clustering" }
              ]
            }
          },
          showRiskTable: { type: { bool: true } }
        }
      }
    },
    supportsHighlight: true,
    supportsKeyboardFocus: true,
    supportsLandingPage: true,
    tooltips: {
      supportedTypes: { default: true, canvas: true },
      roles: ["tooltips"],
      supportEnhancedTooltips: true
    },
    _metaGeneratedForPreset: preset
  };
}
