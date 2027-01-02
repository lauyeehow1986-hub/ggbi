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
    [/geom_hex|stat_density_2d|plt\.hexbin/, "Hexbin / 2D Contour", "preset: hexbin_contour (Track 3)", "Track 3 (Analytics)", "Bind X & Y measures; enable fetchMoreData up to 100k rows"],
    [/skrf|smith_chart|smithchart/i, "RF Impedance Smith Chart", "preset: smith_chart (Engineering v9)", "Engineering v9", "Bind R to x, X to y, Sweep to color"],
    [/LenthPlot|BsMD|FrF2|rsm::contour|pyDOE/i, "DOE Half-Normal / RSM Contour", "preset: doe_effects_rsm (SPC v9)", "SPC v9", "Bind Factor/X1 to x, Effect/Y to y, X2 to y2"],
    [/od[_.-]?flow|flow[_.-]?map|origin[_.-]?destination/i, "Offline OD Flow Arc Map", "preset: od_flow_map (Geo v9)", "Geo v9", "Bind Origin to x, Destination to y2, Volume to y"],
    [/twinx\(|multi[_.-]?axis|strip[_.-]?chart/i, "Multi-Y-Axis Telemetry Strip", "preset: multi_axis_strip (Engineering v9)", "Engineering v9", "Bind Time to x and 2-4 measures to Features (Wide)"],
    [/control::bode|scipy\.signal\.bode|nyquist/i, "Bode / Nyquist Response", "preset: bode_nyquist_freq (Engineering v8)", "Engineering v8", "Bind Freq to x, Mag dB to y, Phase to y2"],
    [/ggpairs|GGally|sns\.pairplot|scatter_matrix/i, "SPLOM / Pairplot", "preset: splom_pairs (Analytics v8)", "Analytics v8", "Drop wide columns into Features (Wide) + Group to color"],
    [/EpiEstim|estimate_R|epicurve/i, "Epi Curve + Instantaneous Rt", "preset: epi_curve_rt (Clinical v8)", "Clinical v8", "Bind Date to x, Cases to y"],
    [/eDISH|hy['’]?s\s*law|DILI/i, "FDA eDISH / Hy's Law", "preset: edish_hys_law (Clinical v8)", "Clinical v8", "Bind ALT/ULN to x, TBL/ULN to y"],
    [/PortfolioAnalytics|pypfopt|efficient[_.-]?frontier/i, "Markowitz Efficient Frontier", "preset: efficient_frontier (Finance v5)", "Finance v5", "Bind Time to x, Return to y, Asset to color"],
    [/ChainLadder|loss[_.-]?triangle/i, "Actuarial Loss Triangle", "preset: loss_triangle (Finance v5)", "Finance v5", "Bind Dev Lag to x, Loss to y, Origin to color"],
    [/qqman|manhattan\(/i, "GWAS Manhattan & Q-Q", "preset: manhattan_qq (Omics v5)", "Omics v5", "Bind Position to x, p-value to y, Chr to color"],
    [/WeibullR|reliability\.Fitters|weibull/i, "Weibull Reliability Plot", "preset: weibull_reliability (Reliability v5)", "Reliability v5", "Bind TTF to x/y, Event to y2"],
    [/ggraph|igraph|networkx/i, "Force-Directed Network Graph", "preset: network_graph (Network v5)", "Network v5", "Bind Source to x, Target to color/label, Weight to y"],
    [/feasts::STL|seasonal_decompose|plot_acf/i, "STL / ACF / PACF", "preset: stl_acf_timeseries (TS v5)", "TS v5", "Bind Time to x, Value to y"],
    [/Seurat::DotPlot|scanpy\.pl\.dotplot/i, "scRNA-seq DotPlot", "preset: scrna_dotplot (Omics v6)", "Omics v6", "Bind Cluster to x, Gene to label, Expr to y"],
    [/fixest::iplot|did::ggdid|event[_.-]?study/i, "Event Study / DiD", "preset: event_study_did (Econ v7)", "Econ v7", "Bind t to x, Estimate to y, SE to y2"],
    [/HH::likert|likert\(/i, "Likert Diverging Bar", "preset: likert_diverging (Survey v7)", "Survey v7", "Bind Item to x, Response to color, Count to y"],
    [/mcr::mcreg|\bmcreg\(|passing[_.-]?bablok|deming/i, "Passing-Bablok / Deming", "preset: method_comparison_pb (Clinical v7)", "Clinical v7", "Bind Reference to x, New Method to y"],
    [/plot\.lm|ggfortify|regression[_.-]?diagnostic/i, "Regression Diagnostics 4-Pack", "preset: regression_diagnostics (Stats v7)", "Stats v7", "Bind Predictor to x, Outcome to y"],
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
