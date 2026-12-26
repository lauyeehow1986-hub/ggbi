export function analyzeRggplotMigration(rScript: string) {
  const mappings: Array<{ rPattern: string; ggbiEquivalent: string; powerBiAction: string }> = [];

  const rules: Array<[RegExp, string, string, string]> = [
    [/geom_(text|label)_repel/, "geom_text_repel / geom_label_repel", "ggBI repelEngine (ggbi-repel)", "Bind label column to 'Repel Label' well; enable Repel card in Format Pane"],
    [/geom_point/, "geom_point()", "preset: scatter_repel", "Bind X, Y, Color, Size wells"],
    [/geom_smooth/, "geom_smooth()", "statsConfig.smoothMethod (ols | loess)", "Select OLS or LOESS + 95% CI ribbon in Stats card"],
    [/geom_tile|pheatmap|ComplexHeatmap|Heatmap\(/, "geom_tile / ComplexHeatmap", "preset: heatmap_clustered", "Bind X (Col), Y (Row), Color (Value); choose Ward.D2 clustering"],
    [/geom_violin|geom_quasirandom|geom_sina/, "geom_violin / ggbeeswarm", "preset: violin_beeswarm", "Bind Category to X, Value to Y; toggle Beeswarm/Sina overlay"],
    [/geom_density_ridges|ggridges/, "ggridges::geom_density_ridges()", "preset: ridgeline", "Bind Value to X, Group to Y; adjust overlap scale & quantile lines"],
    [/stat_halfeye|raincloud/, "ggdist / raincloud", "preset: raincloud", "Select Raincloud preset (Half-KDE + Boxplot + Quasirandom points)"],
    [/ggsurvplot|survfit|geom_km/, "survminer::ggsurvplot()", "preset: kaplan_meier", "Bind Time to X, Status(0/1) to Y2, Strata to Color; enable Risk Table"],
    [/ggforest|forestplot|metafor/, "Forest Plot", "preset: forest_plot", "Bind Study to X, Estimate to Y, SE/CI to Y2/Size; toggle DerSimonian-Laird pooled diamond"],
    [/funnel|FunnelPlotR/, "Funnel Plot (Spiegelhalter)", "preset: funnel_spiegelhalter", "Bind Numerator to Y, Denominator/N to Y2, Entity to Repel Label"],
    [/bland\.altman|blandr/, "Bland-Altman Plot", "preset: bland_altman", "Bind Method 1 to X, Method 2 to Y2"],
    [/facet_wrap|facet_grid/, "facet_wrap / facet_grid", "ggBI Faceting Engine", "Drag discrete grouping columns into 'Facet Row' and/or 'Facet Column' wells"],
    [/scale_.*viridis|viridis/, "scale_color_viridis_*", "palette: viridis / cividis", "Select Viridis or Cividis in Chart Config card"],
    [/coord_flip/, "coord_flip()", "chartConfig.coordFlip = true", "Toggle 'Flip Coordinates' switch in Chart Config card"]
  ];

  for (const [regex, rPat, ggbiEq, action] of rules) {
    if (regex.test(rScript)) {
      mappings.push({ rPattern: rPat, ggbiEquivalent: ggbiEq, powerBiAction: action });
    }
  }

  return {
    detectedConstructs: mappings.length,
    retirementRisk: "HIGH — Microsoft retires Power BI R & Python visuals in May 2027",
    recommendedTarget: mappings.length > 0 ? mappings[0].ggbiEquivalent : "ggBI Studio (scatter_repel)",
    mappings
  };
}
