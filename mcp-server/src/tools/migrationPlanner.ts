export function analyzeRggplotMigration(rScript: string) {
  const mappings: Array<{ rPattern: string; ggbiEquivalent: string; track: string; powerBiAction: string }> = [];

  const rules: Array<[RegExp, string, string, string, string]> = [
    [/geom_(text|label)_repel/, "geom_text_repel / geom_label_repel", "ggBI repelEngine (ggbi-repel)", "Core", "Bind label column to 'Repel Label' well; enable Repel card"],
    [/geom_point/, "geom_point()", "preset: scatter_repel", "Core", "Bind X, Y, Color, Size wells"],
    [/geom_smooth/, "geom_smooth()", "statsConfig.smoothMethod (ols | loess)", "Core", "Select OLS or LOESS + 95% CI ribbon in Stats card"],
    [/geom_tile|pheatmap|ComplexHeatmap|Heatmap\(/, "geom_tile / ComplexHeatmap", "preset: heatmap_clustered", "Core", "Bind X (Col), Y (Row), Color (Value); choose Ward.D2 clustering"],
    [/geom_violin|geom_quasirandom|geom_sina/, "geom_violin / ggbeeswarm", "preset: violin_beeswarm", "Core", "Bind Category to X, Value to Y; toggle Beeswarm/Sina overlay"],
    [/geom_density_ridges|ggridges/, "ggridges::geom_density_ridges()", "preset: ridgeline", "Core", "Bind Value to X, Group to Y; adjust overlap scale"],
    [/stat_halfeye|raincloud|ggdist/, "ggdist / raincloud", "preset: raincloud", "Core", "Select Raincloud preset (Half-KDE + Box + Quasirandom)"],
    [/ggsurvplot|survfit|geom_km/, "survminer::ggsurvplot()", "preset: kaplan_meier", "Core", "Bind Time to X, Status(0/1) to Y2, Strata to Color; enable Risk Table"],
    [/ggforest|forestplot|metafor/, "Forest Plot", "preset: forest_plot", "Core", "Bind Study to X, Estimate to Y, SE to Y2; toggle DerSimonian-Laird"],
    [/funnel|FunnelPlotR/, "Funnel Plot (Spiegelhalter)", "preset: funnel_spiegelhalter", "Core", "Bind Numerator to Y, Denominator/N to Y2, Entity to Repel Label"],
    [/bland\.altman|blandr/, "Bland-Altman Plot", "preset: bland_altman", "Core", "Bind Method 1 to X, Method 2 to Y2"],
    [/stat_compare_means|geom_signif|ggpubr|rstatix/, "ggsignif / ggpubr / rstatix", "preset: significance_brackets (Track 1)", "Track 1 (Clinical)", "Enable Clinical Brackets card; choose Wilcoxon/Welch/Kruskal + BH FDR"],
    [/pROC|ggroc|ci\.auc|delong/i, "pROC / DeLong ROC", "preset: roc_delong (Track 1)", "Track 1 (Clinical)", "Bind Binary Label to Y2, Score to Y, Model to Color; enable Youden label"],
    [/waterfall|swimmer|RECIST/i, "Oncology Waterfall + Swimmer", "preset: oncology_waterfall_swimmer (Track 1)", "Track 1 (Clinical)", "Bind Patient to X, Best % Change to Y, Duration to Y2, Event to Color"],
    [/upset\(|ComplexUpset|UpSetR/, "ComplexUpset / UpSetR", "preset: upset_plot (Track 1)", "Track 1 (Clinical)", "Bind Element ID to X, Set Membership flags to Color/Facet"],
    [/qicharts2|qic\(|NHSRplotthedots|ptd_spc|qcc\(|ewma|cusum/i, "qicharts2 / NHSRplotthedots / qcc SPC", "preset: spc_control_suite (Track 2)", "Track 2 (SPC)", "Select SPC Chart Type (XmR/Laney p'/u'/EWMA/CUSUM), Nelson/Anhøj rules & NHS MDC icons"],
    [/ggcorrplot|corrplot/, "ggcorrplot / Correlation Matrix", "preset: corrplot_clustered (Track 3)", "Track 3 (Analytics)", "Bind Row/Col/Value; enable Ward clustering & p-value stars"],
    [/prcomp|umap|ggbiplot/i, "PCA / UMAP Biplot", "preset: pca_umap_biplot (Track 3)", "Track 3 (Analytics)", "Bind Features; toggle PCA/UMAP, 95% confidence ellipses & ggrepel loadings"],
    [/shapviz|sv_importance|shap/i, "shapviz SHAP Beeswarm", "preset: shap_beeswarm (Track 3)", "Track 3 (Analytics)", "Bind Feature to Y, SHAP Value to X, Feature Value to Color"],
    [/ggalluvial|geom_alluvium|ggmosaic/, "ggalluvial / ggmosaic2", "preset: alluvial_mosaic (Track 3)", "Track 3 (Analytics)", "Bind Stage columns & Count measure"],
    [/geom_hex|stat_density_2d/, "Hexbin / 2D Contour", "preset: hexbin_contour (Track 3)", "Track 3 (Analytics)", "Bind X & Y measures; enable fetchMoreData up to 100k rows"],
    [/facet_wrap|facet_grid/, "facet_wrap / facet_grid", "ggBI Faceting Engine", "Core", "Drag discrete grouping columns into 'Facet Row' / 'Facet Column'"],
    [/scale_.*(npg|lancet|nejm|jama|jco)|ggsci/, "ggsci Scientific Journal Palette", "palette: npg / lancet / nejm / jama / jco", "Track 1 (Clinical)", "Select matching journal palette in Grammar & Theme card"]
  ];

  for (const [regex, rPat, ggbiEq, track, action] of rules) {
    if (regex.test(rScript)) {
      mappings.push({ rPattern: rPat, ggbiEquivalent: ggbiEq, track, powerBiAction: action });
    }
  }

  return {
    detectedConstructs: mappings.length,
    retirementRisk: "HIGH — Microsoft retires Power BI R & Python visuals in May 2027",
    recommendedTarget: mappings.length > 0 ? mappings[0].ggbiEquivalent : "ggBI Studio (scatter_repel)",
    mappings
  };
}
