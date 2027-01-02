/**
 * Priority-ordered R / Python script analyzer covering all 84 ggBI Studio v9.0 presets
 * across 13 domains for retiring Power BI scriptVisual/pythonVisual definitions ahead
 * of the May 2027 Microsoft Power BI retirement.
 */

export type MigratorPreset =
  | "scatter_repel"
  | "funnel_spiegelhalter"
  | "funnel_conversion"
  | "heatmap_clustered"
  | "raincloud"
  | "ridgeline"
  | "violin_beeswarm"
  | "kaplan_meier"
  | "forest_plot"
  | "bland_altman"
  | "significance_brackets"
  | "oncology_waterfall_swimmer"
  | "roc_delong"
  | "upset_plot"
  | "spc_control_suite"
  | "corrplot_clustered"
  | "pca_umap_biplot"
  | "shap_beeswarm"
  | "alluvial_mosaic"
  | "hexbin_contour"
  | "competing_risks_rmst"
  | "calibration_dca"
  | "dose_response_4pl"
  | "process_capability"
  | "multivariate_spc"
  | "gage_rr_anova"
  | "efficient_frontier"
  | "drawdown_var"
  | "loss_triangle"
  | "ibcs_variance_bridge"
  | "yield_curve_nss"
  | "manhattan_qq"
  | "oncoprint_matrix"
  | "gsea_ma_plot"
  | "chord_circos"
  | "weibull_reliability"
  | "lorenz_pareto"
  | "ternary_diagram"
  | "gantt_cpm"
  | "polar_wind_rose"
  | "network_graph"
  | "causal_dag"
  | "marimekko_mekko"
  | "stl_acf_timeseries"
  | "cohort_retention"
  | "hex_tile_cartogram"
  | "confusion_lift_gain"
  | "pdp_ice_plot"
  | "drift_psi_monitor"
  | "ab_sequential_test"
  | "consort_flowchart"
  | "pkpd_vpc_spider"
  | "heor_ce_plane_ceac"
  | "candlestick_bollinger"
  | "bullet_vintage_credit"
  | "process_mining_dfg"
  | "ishikawa_oee_rul"
  | "phylo_tree_ggtree"
  | "scrna_dotplot"
  | "calendar_horizon_pyramid"
  | "likert_diverging"
  | "bump_rank_chart"
  | "event_study_did"
  | "coef_multi_model"
  | "mmm_saturation_curve"
  | "parallel_coords"
  | "method_comparison_pb"
  | "bivariate_hex_map"
  | "taylor_diagram"
  | "regression_diagnostics"
  | "macc_abatement"
  | "energy_sankey_balance"
  | "load_duration_carpet"
  | "hr_nine_box"
  | "pay_equity_band"
  | "abc_xyz_matrix"
  | "edish_hys_law"
  | "epi_curve_rt"
  | "splom_pairs"
  | "bode_nyquist_freq"
  | "multi_axis_strip"
  | "smith_chart"
  | "od_flow_map"
  | "doe_effects_rsm";

export const ALL_MIGRATOR_PRESETS: readonly MigratorPreset[] = [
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
  "hexbin_contour",
  "competing_risks_rmst",
  "calibration_dca",
  "dose_response_4pl",
  "process_capability",
  "multivariate_spc",
  "gage_rr_anova",
  "efficient_frontier",
  "drawdown_var",
  "loss_triangle",
  "ibcs_variance_bridge",
  "yield_curve_nss",
  "manhattan_qq",
  "oncoprint_matrix",
  "gsea_ma_plot",
  "chord_circos",
  "weibull_reliability",
  "lorenz_pareto",
  "ternary_diagram",
  "gantt_cpm",
  "polar_wind_rose",
  "network_graph",
  "causal_dag",
  "marimekko_mekko",
  "stl_acf_timeseries",
  "cohort_retention",
  "hex_tile_cartogram",
  "confusion_lift_gain",
  "pdp_ice_plot",
  "drift_psi_monitor",
  "ab_sequential_test",
  "consort_flowchart",
  "pkpd_vpc_spider",
  "heor_ce_plane_ceac",
  "candlestick_bollinger",
  "bullet_vintage_credit",
  "process_mining_dfg",
  "ishikawa_oee_rul",
  "phylo_tree_ggtree",
  "scrna_dotplot",
  "calendar_horizon_pyramid",
  "likert_diverging",
  "bump_rank_chart",
  "event_study_did",
  "coef_multi_model",
  "mmm_saturation_curve",
  "parallel_coords",
  "method_comparison_pb",
  "bivariate_hex_map",
  "taylor_diagram",
  "regression_diagnostics",
  "macc_abatement",
  "energy_sankey_balance",
  "load_duration_carpet",
  "hr_nine_box",
  "pay_equity_band",
  "abc_xyz_matrix",
  "edish_hys_law",
  "epi_curve_rt",
  "splom_pairs",
  "bode_nyquist_freq",
  "multi_axis_strip",
  "smith_chart",
  "od_flow_map",
  "doe_effects_rsm"
];

export type MigratorSpcType =
  | "xmr"
  | "xbar_r"
  | "xbar_s"
  | "p"
  | "np"
  | "c"
  | "u"
  | "laney_p"
  | "laney_u"
  | "ewma"
  | "cusum";

export interface MigrationConstruct {
  pattern: string;
  ggbiEquivalent: string;
  track: string;
  powerBiAction: string;
}

export interface ScriptAnalysisResult {
  provider: string;
  sourceLanguage: "R" | "Python" | "Unknown";
  targetPreset: MigratorPreset;
  track: string;
  palette: string;
  hasRepel: boolean;
  smoothMethod: "none" | "ols" | "loess";
  spcChartType?: MigratorSpcType;
  showRiskTable?: boolean;
  detectedConstructs: MigrationConstruct[];
  retirementRisk: string;
}

interface PresetRule {
  regex: RegExp;
  label: string;
  preset: MigratorPreset;
  track: string;
  action: string;
}

// Specialized presets ordered strictly before generic scatter / geom_point -> scatter_repel.
const PRESET_RULES: readonly PresetRule[] = [
  // v9.0 Engineering / RF / Geo / DOE
  {
    regex: /skrf|scikit-rf|smith_chart|plot_s_smith|rf\.smith|smithchart|vswr\s*circle/i,
    label: "RF Smith Chart (skrf / smith)",
    preset: "smith_chart",
    track: "Engineering v9",
    action: "Bind Resistance (R) to x, Reactance (X) to y, Sweep to color, Frequency/Label to label"
  },
  {
    regex: /LenthPlot|BsMD|half[_.-]?normal|FrF2|rsm::contour|pyDOE|response[_.-]?surface|doe_effects/i,
    label: "DOE Half-Normal / RSM Contour (FrF2 / rsm / BsMD / pyDOE)",
    preset: "doe_effects_rsm",
    track: "SPC v9",
    action: "Bind Factor/X1 to x, Effect/Y to y, X2 to y2 (RSM mode); toggle engV9.doeMode"
  },
  {
    regex: /od[_.-]?flow|flow[_.-]?map|origin[_.-]?destination|gcIntermediate|geom_curve.*lon|great[_.-]?circle/i,
    label: "Origin-Destination Flow Map",
    preset: "od_flow_map",
    track: "Geo v9",
    action: "Bind Origin to x, Destination to y2, Flow Volume to y, Mode/Category to color"
  },
  {
    regex: /twinx\(|multi[_.-]?axis|strip[_.-]?chart|make_subplots.*secondary_y|sec_axis/i,
    label: "Multi-Y-Axis Synchronized Strip Chart",
    preset: "multi_axis_strip",
    track: "Engineering v9",
    action: "Bind Timestamp/X to x and up to 4 measures to Features / Values (Wide) or tidy y + color"
  },
  // v8.0 ESG / HR / Supply Chain / Clinical / Analytics / Engineering
  {
    regex: /control::bode|bodeplot|scipy\.signal\.bode|nyquist|bode\(|control\.nyquist/i,
    label: "Bode / Nyquist Frequency Response",
    preset: "bode_nyquist_freq",
    track: "Engineering v8",
    action: "Bind Frequency (>0) to x, Magnitude (dB) to y, Phase (deg) to y2, Loop to color"
  },
  {
    regex: /ggpairs|GGally|sns\.pairplot|seaborn\.pairplot|scatter_matrix|splom/i,
    label: "Scatterplot Matrix (GGally::ggpairs / sns.pairplot)",
    preset: "splom_pairs",
    track: "Analytics v8",
    action: "Drop wide numeric columns into Features / Values (Wide) + Group into color (no unpivot needed)"
  },
  {
    regex: /EpiEstim|estimate_R|epicurve|incidence2|epi[_.-]?curve/i,
    label: "Epi Curve + Instantaneous Rt (EpiEstim)",
    preset: "epi_curve_rt",
    track: "Clinical v8",
    action: "Bind Date to x, Case Count to y; adjust Rt window in ESG/HR/Eng v8 card"
  },
  {
    regex: /eDISH|hy['’]?s\s*law|ALT.*ULN|TBL.*ULN|hepatotox|DILI/i,
    label: "FDA eDISH / Hy's Law (DILI)",
    preset: "edish_hys_law",
    track: "Clinical v8",
    action: "Bind ALT/ULN to x, TBL/ULN to y, Treatment Arm to color, Subject ID to label"
  },
  {
    regex: /abc[_.-]?xyz|inventory[_.-]?matrix|demand[_.-]?cv/i,
    label: "Supply Chain ABC-XYZ Inventory Matrix",
    preset: "abc_xyz_matrix",
    track: "Supply Chain v8",
    action: "Bind SKU to x, Annual Value to y, Demand CV to y2, Category to color"
  },
  {
    regex: /compa[_.-]?ratio|pay[_.-]?equity|salary[_.-]?band/i,
    label: "Pay-Equity & Compa-Ratio Regression Band",
    preset: "pay_equity_band",
    track: "HR v8",
    action: "Bind Grade/Tenure to x, Compensation to y, Cohort to color, Employee ID to label"
  },
  {
    regex: /nine[_.-]?box|9[_.-]?box|talent[_.-]?grid/i,
    label: "HR 9-Box Talent Grid",
    preset: "hr_nine_box",
    track: "HR v8",
    action: "Bind Performance to x, Potential to y, Department to color, Employee to label"
  },
  {
    regex: /macc\b|marginal[_.-]?abatement|abatement[_.-]?cost/i,
    label: "Marginal Abatement Cost Curve (MACC)",
    preset: "macc_abatement",
    track: "ESG v8",
    action: "Bind Measure to x, Abatement (ktCO2e) to y, Cost ($/tCO2e) to y2, Category to color"
  },
  {
    regex: /energy[_.-]?sankey|carbon[_.-]?balance|sankeymatic|plotly.*Sankey/i,
    label: "Energy / Carbon Balance Sankey",
    preset: "energy_sankey_balance",
    track: "ESG v8",
    action: "Bind Source to x, Target to color/label, Flow to y, Type to facetCol"
  },
  {
    regex: /load[_.-]?duration|diurnal[_.-]?carpet|carpet[_.-]?plot/i,
    label: "Load Duration & Diurnal Carpet",
    preset: "load_duration_carpet",
    track: "ESG v8",
    action: "Bind Day to x, Load (MW) to y, Hour (0-23) to y2"
  },
  // v7.0 Survey / Econ / Analytics / Clinical / Geo / MLOps / Stats
  {
    regex: /HH::likert|likert\(|diverging[_.-]?bar|likert[_.-]?plot/i,
    label: "Likert Diverging Stacked Bar (HH::likert)",
    preset: "likert_diverging",
    track: "Survey v7",
    action: "Bind Item to x, Response Level to color, Count/Weight to y"
  },
  {
    regex: /ggbump|geom_bump|bump[_.-]?chart|rank[_.-]?trajectory/i,
    label: "Bump / Rank Trajectory Chart (ggbump)",
    preset: "bump_rank_chart",
    track: "Survey v7",
    action: "Bind Period to x, Metric to y, Entity to color/label"
  },
  {
    regex: /fixest::iplot|iplot\(|did::ggdid|event[_.-]?study|diff[_.-]?in[_.-]?diff/i,
    label: "Event Study / Diff-in-Diff (fixest::iplot / did)",
    preset: "event_study_did",
    track: "Econ v7",
    action: "Bind Relative Time t to x, Estimate to y, SE to y2, Group to color"
  },
  {
    regex: /modelsummary|modelplot|dwplot|coefplot|dotwhisker/i,
    label: "Multi-Model Coefficient Plot (modelsummary / dwplot)",
    preset: "coef_multi_model",
    track: "Econ v7",
    action: "Bind Term to x/label, Estimate to y, SE to y2, Model to color"
  },
  {
    regex: /Robyn|mmm[_.-]?saturation|hill[_.-]?saturation|adstock/i,
    label: "MMM / Hill Saturation Response Curve (Robyn)",
    preset: "mmm_saturation_curve",
    track: "Econ v7",
    action: "Bind Spend (>=0) to x, Response (>=0) to y, Channel to color"
  },
  {
    regex: /ggparcoord|parallel_coordinates|px\.parallel_coordinates|parcoords/i,
    label: "Parallel Coordinates (GGally / pandas / plotly)",
    preset: "parallel_coords",
    track: "Analytics v7",
    action: "Drop wide numeric columns into Features / Values (Wide) + Group into color"
  },
  {
    regex: /mcr::mcreg|\bmcreg\(|passing[_.-]?bablok|deming[_.-]?regression|clsi\s*ep09/i,
    label: "Passing-Bablok / Deming Regression (mcr::mcreg)",
    preset: "method_comparison_pb",
    track: "Clinical v7",
    action: "Bind Reference Method to x, New Method to y, Sample ID to label"
  },
  {
    regex: /biscale|bivariate[_.-]?map|bivariate[_.-]?hex/i,
    label: "Bivariate Hex-Tile Cartogram (biscale)",
    preset: "bivariate_hex_map",
    track: "Geo v7",
    action: "Bind Region to x/label, Metric X to y, Metric Y to y2"
  },
  {
    regex: /taylor\.diagram|plotrix.*taylor|taylor[_.-]?diagram|skill_metrics/i,
    label: "Taylor Diagram (plotrix / skill_metrics)",
    preset: "taylor_diagram",
    track: "MLOps v7",
    action: "Bind Obs/r to x, Pred/SD to y, Ref SD to y2, Model to color/label"
  },
  {
    regex: /plot\.lm|autoplot\(|ggfortify|regression[_.-]?diagnostic|cooks\.distance|residplot/i,
    label: "Regression Diagnostics 4-Pack (plot.lm / ggfortify)",
    preset: "regression_diagnostics",
    track: "Stats v7",
    action: "Bind Predictor to x, Outcome to y, Observation ID to label"
  },
  // v6.0 MLOps / Clinical / Finance / Ops / Omics / Policy
  {
    regex: /confusion_matrix|ConfusionMatrixDisplay|caret::confusionMatrix|cumulative[_.-]?gain|lift[_.-]?chart/i,
    label: "Confusion Matrix / Gain / Lift (sklearn / caret)",
    preset: "confusion_lift_gain",
    track: "MLOps v6",
    action: "Bind Actual to x, Predicted to color/label, Probability Score to y"
  },
  {
    regex: /PartialDependenceDisplay|plot_partial_dependence|pdpbox|pdp::partial|\bICE\b.*plot/i,
    label: "PDP & ICE Curves (sklearn / pdp)",
    preset: "pdp_ice_plot",
    track: "MLOps v6",
    action: "Bind Feature Value to x, Prediction to y, Instance ID to color"
  },
  {
    regex: /evidently|ks_2samp|\bPSI\b|population[_.-]?stability|data[_.-]?drift/i,
    label: "Data Drift Monitor (PSI / KS)",
    preset: "drift_psi_monitor",
    track: "MLOps v6",
    action: "Bind Feature to x, Value to y, Ref/Current flag to color"
  },
  {
    regex: /gsDesign|obrien[_.-]?fleming|alpha[_.-]?spending|sequential[_.-]?ab|ab[_.-]?test/i,
    label: "Sequential A/B Test (gsDesign / Alpha-Spending)",
    preset: "ab_sequential_test",
    track: "MLOps v6",
    action: "Bind Step to x, Conversions to y, Visitors to y2, Variant to color"
  },
  {
    regex: /consort_plot|consort::|CONSORT|trial[_.-]?flowchart/i,
    label: "CONSORT Trial Flow Diagram (consort)",
    preset: "consort_flowchart",
    track: "Clinical v6",
    action: "Bind Stage to x/label, Count to y, Stage Type to color, Reason to facetCol"
  },
  {
    regex: /vpc::vpc|nlmixr|pkpd|spider[_.-]?plot/i,
    label: "PK/PD VPC & Oncology Spider (vpc)",
    preset: "pkpd_vpc_spider",
    track: "Clinical v6",
    action: "Bind Time to x, Value to y, Simulated to y2, Arm/Subject to color"
  },
  {
    regex: /heemod|BCEA|ceac|ce[_.-]?plane|cost[_.-]?effectiveness/i,
    label: "HEOR CE Plane & CEAC (BCEA / heemod)",
    preset: "heor_ce_plane_ceac",
    track: "Clinical v6",
    action: "Bind ΔQALY to x, ΔCost to y, Strategy to color, Label to label"
  },
  {
    regex: /quantmod|chartSeries|mplfinance|candlestick|bollinger/i,
    label: "Candlestick / Bollinger / RSI (quantmod / mplfinance)",
    preset: "candlestick_bollinger",
    track: "Finance v6",
    action: "Bind Date to x, Close to y, Open/HL to y2, Volume to size"
  },
  {
    regex: /bullet[_.-]?chart|credit[_.-]?vintage|vintage[_.-]?curve/i,
    label: "IBCS Bullet Chart & Credit Vintage",
    preset: "bullet_vintage_credit",
    track: "Finance v6",
    action: "Bind Category/Age to x, Actual/Loss% to y, Target to y2, Vintage to color"
  },
  {
    regex: /bupaR|process_map|pm4py|directly[_.-]?follows|\bDFG\b/i,
    label: "Process Mining DFG (bupaR / pm4py)",
    preset: "process_mining_dfg",
    track: "Ops v6",
    action: "Bind Case/Source to x, Activity/Target to color/label, Timestamp/Count to y"
  },
  {
    regex: /ishikawa|fishbone|ss\.ceDiag|\bOEE\b|remaining[_.-]?useful[_.-]?life|\bRUL\b/i,
    label: "Ishikawa 6M / OEE / RUL (SixSigma)",
    preset: "ishikawa_oee_rul",
    track: "Ops v6",
    action: "Bind Category/Time to x, Weight/Health to y, Cause/Asset to color/label"
  },
  {
    regex: /ggtree|ape::plot\.phylo|Bio\.Phylo|phylo[_.-]?tree/i,
    label: "Phylogenetic Tree (ggtree / Bio.Phylo)",
    preset: "phylo_tree_ggtree",
    track: "Omics v6",
    action: "Bind Parent to x, Child to color/label, Branch Length to y"
  },
  {
    regex: /Seurat::DotPlot|DotPlot\(|scanpy\.pl\.dotplot|sc\.pl\.dotplot/i,
    label: "scRNA-seq Marker DotPlot (Seurat / scanpy)",
    preset: "scrna_dotplot",
    track: "Omics v6",
    action: "Bind Cluster to x, Gene to label, Mean Expr to y, % Expressing to y2"
  },
  {
    regex: /calendar[_.-]?heatmap|calmap|horizon[_.-]?chart|population[_.-]?pyramid/i,
    label: "Calendar Heatmap / Horizon / Pyramid",
    preset: "calendar_horizon_pyramid",
    track: "Policy v6",
    action: "Bind Date/Age/Time to x, Value to y, Series/Cohort to color"
  },
  // v5.0 Finance / Omics / Reliability / Network / Time Series / Geo
  {
    regex: /PortfolioAnalytics|efficient[_.-]?frontier|markowitz|pypfopt|PyPortfolioOpt/i,
    label: "Markowitz Efficient Frontier (PortfolioAnalytics / PyPortfolioOpt)",
    preset: "efficient_frontier",
    track: "Finance v5",
    action: "Bind Time to x, Return to y, Asset to color/label"
  },
  {
    regex: /PerformanceAnalytics|chart\.Drawdown|underwater.*plot|cornish[_.-]?fisher|\bcvar\b/i,
    label: "Drawdown Underwater & VaR/CVaR (PerformanceAnalytics)",
    preset: "drawdown_var",
    track: "Finance v5",
    action: "Bind Time to x, Return/Price to y"
  },
  {
    regex: /ChainLadder|MackChainLadder|loss[_.-]?triangle|chainladder/i,
    label: "Actuarial Loss Triangle (ChainLadder)",
    preset: "loss_triangle",
    track: "Finance v5",
    action: "Bind Dev Lag to x, Cumulative Loss to y, Origin Year to color/label"
  },
  {
    regex: /ibcs|variance[_.-]?bridge|waterfalls::waterfall/i,
    label: "IBCS Variance Bridge / Waterfall",
    preset: "ibcs_variance_bridge",
    track: "Finance v5",
    action: "Bind Step to x/label, Value to y, Type (start/delta/end) to color"
  },
  {
    regex: /YieldCurve|Nelson\.Siegel|Svensson|yield[_.-]?curve|nss_fit/i,
    label: "Nelson-Siegel-Svensson Yield Curve",
    preset: "yield_curve_nss",
    track: "Finance v5",
    action: "Bind Tenor (3M/2Y/10Y/30Y) to x/label, Yield (%) to y"
  },
  {
    regex: /qqman|manhattan\(|gwas.*qq|qqplot.*gwas/i,
    label: "GWAS Manhattan & Q-Q Plot (qqman)",
    preset: "manhattan_qq",
    track: "Omics v5",
    action: "Bind Position to x, p-value to y, Chromosome to color, SNP to label"
  },
  {
    regex: /oncoPrint|oncoprint|maftools::oncoplot/i,
    label: "OncoPrint Mutation Matrix (ComplexHeatmap / maftools)",
    preset: "oncoprint_matrix",
    track: "Omics v5",
    action: "Bind Sample to x, Gene to label, Alteration to color"
  },
  {
    regex: /fgsea|gseaplot|clusterProfiler|DESeq2.*plotMA|plotMA\(/i,
    label: "GSEA Running-Score / MA Plot (fgsea / DESeq2)",
    preset: "gsea_ma_plot",
    track: "Omics v5",
    action: "Bind Gene/baseMean to x, Rank/log2FC to y, Hit to color, p-value to y2"
  },
  {
    regex: /circlize|chordDiagram|pycirclize|circos/i,
    label: "Chord / Circos Diagram (circlize / pycirclize)",
    preset: "chord_circos",
    track: "Omics v5",
    action: "Bind Source to x, Target to color/label, Weight to y"
  },
  {
    regex: /WeibullR|reliability\.Fitters|weibull[_.-]?plot|probplot.*weibull/i,
    label: "Weibull Reliability Plot (WeibullR / reliability)",
    preset: "weibull_reliability",
    track: "Reliability v5",
    action: "Bind Time-to-Failure (>0) to x/y, Event (0/1) to y2"
  },
  {
    regex: /qcc::pareto\.chart|pareto\.chart|lorenz|ineq::Lc|gini/i,
    label: "Pareto 80/20 & Lorenz/Gini (qcc / ineq)",
    preset: "lorenz_pareto",
    track: "Reliability v5",
    action: "Bind Category to x, Count/Value to y"
  },
  {
    regex: /ggtern|ternary|mpltern/i,
    label: "Ternary Phase Diagram (ggtern / mpltern)",
    preset: "ternary_diagram",
    track: "Reliability v5",
    action: "Bind A to x, B to y, C to y2, Group to color, Label to label"
  },
  {
    regex: /gantt|critical[_.-]?path|\bcpm\b/i,
    label: "Critical-Path Gantt (CPM)",
    preset: "gantt_cpm",
    track: "Reliability v5",
    action: "Bind Task to x/label, Duration to y, Group to color, Dependencies to facetCol"
  },
  {
    regex: /windRose|openair|polar[_.-]?rose|windrose/i,
    label: "Polar / Wind Rose (openair / windrose)",
    preset: "polar_wind_rose",
    track: "Reliability v5",
    action: "Bind Angle (0-360°) to x, Magnitude to y, Group to color"
  },
  {
    regex: /ggraph|igraph|networkx|nx\.draw/i,
    label: "Force-Directed Network Graph (ggraph / igraph / networkx)",
    preset: "network_graph",
    track: "Network v5",
    action: "Bind Source to x, Target to color/label, Weight to y"
  },
  {
    regex: /dagitty|ggdag|dowhy|causal[_.-]?dag/i,
    label: "Causal DAG (dagitty / ggdag / dowhy)",
    preset: "causal_dag",
    track: "Network v5",
    action: "Bind Source to x, Target to color/label, Path Coef to y"
  },
  {
    regex: /marimekko|mekko/i,
    label: "Marimekko (Variable-Width Mekko)",
    preset: "marimekko_mekko",
    track: "Network v5",
    action: "Bind Column to x, Segment to color, Value to y"
  },
  {
    regex: /feasts::STL|\bSTL\b|seasonal_decompose|plot_acf|plot_pacf|\bacf\(|\bpacf\(/i,
    label: "STL Decomposition / ACF / PACF (feasts / statsmodels)",
    preset: "stl_acf_timeseries",
    track: "Time Series v5",
    action: "Bind Time to x, Value to y"
  },
  {
    regex: /cohort[_.-]?retention|retention[_.-]?curve|retention[_.-]?heatmap/i,
    label: "Cohort Retention Matrix",
    preset: "cohort_retention",
    track: "Time Series v5",
    action: "Bind Period to x, Cohort to color/label, Retention Value to y"
  },
  {
    regex: /hex[_.-]?tile|cartogram|geofacet|statebins/i,
    label: "Offline Hex-Tile Cartogram (geofacet / statebins)",
    preset: "hex_tile_cartogram",
    track: "Geo v5",
    action: "Bind Region (US/SG/EU/UK/ASEAN/ISO) to x/label, Metric to y"
  },
  // v4.0 Clinical & Quality
  {
    regex: /cmprsk|cuminc|tidycmprsk|aalen[_.-]?johansen|\brmst\b|survRM2/i,
    label: "Competing Risks CIF / RMST (cmprsk / survRM2)",
    preset: "competing_risks_rmst",
    track: "Clinical v4",
    action: "Bind Time to x, Status(0/1/2) to y, Arm to color"
  },
  {
    regex: /calibration_curve|CalibrationDisplay|dcurves|rmda|decision[_.-]?curve|tripod/i,
    label: "Calibration Curve & Decision Curve Analysis (dcurves / sklearn)",
    preset: "calibration_dca",
    track: "Clinical v4",
    action: "Bind Predicted Prob to x, Outcome (0/1) to y, Model to color"
  },
  {
    regex: /\bdrc\b|drm\(.*LL\.4|LL\.5|dose[_.-]?response|ic50|ec50|curve_fit.*hill/i,
    label: "4PL / 5PL Hill Dose-Response (drc / scipy)",
    preset: "dose_response_4pl",
    track: "Clinical v4",
    action: "Bind Dose (>0) to x, Response to y, Compound to color"
  },
  {
    regex: /SixSigma::ss\.rr|ss\.rr\(|gage[_.-]?r&?r|gage[_.-]?rr/i,
    label: "Crossed Gage R&R ANOVA (SixSigma::ss.rr)",
    preset: "gage_rr_anova",
    track: "Quality v4",
    action: "Bind Part to x, Measurement to y, Operator to color"
  },
  {
    regex: /hotelling|MSQC|mqcc|mewma|multivariate[_.-]?spc/i,
    label: "Multivariate SPC (Hotelling T2 / MEWMA)",
    preset: "multivariate_spc",
    track: "Quality v4",
    action: "Bind Observation to x, Value to y, Variable to color"
  },
  {
    regex: /ss\.study\.ca|process[_.-]?capability|\bcpk\b|\bppk\b|box[_.-]?cox.*cap|clements/i,
    label: "Process Capability ISO 7870 (Cp/Cpk/Box-Cox/Clements)",
    preset: "process_capability",
    track: "Quality v4",
    action: "Bind Measurement to y; set LSL/USL/Target in Quality v4 card"
  },
  // v3.0 / Core 20 Presets
  {
    regex: /pROC|ggroc|ci\.auc|roc\.test|delong|sklearn\.metrics\.roc_curve|RocCurveDisplay|precision_recall_curve/i,
    label: "pROC / DeLong ROC / PR (sklearn / pROC)",
    preset: "roc_delong",
    track: "Track 1 (Clinical)",
    action: "Bind Binary Label to y2, Score to y, Model to color; enable Youden label"
  },
  {
    regex: /qicharts2|qic\(|NHSRplotthedots|ptd_spc|qcc\(|ewma|cusum|laney/i,
    label: "qicharts2 / NHSRplotthedots / qcc SPC",
    preset: "spc_control_suite",
    track: "Track 2 (SPC)",
    action: "Bind Period to x, Value/Numerator to y, Denominator to y2, Phase to facetRow"
  },
  {
    regex: /ggsurvplot|survfit|geom_km|lifelines\.KaplanMeierFitter|KaplanMeierFitter/i,
    label: "survminer::ggsurvplot() / lifelines Kaplan-Meier",
    preset: "kaplan_meier",
    track: "Core",
    action: "Bind Time to x, Event(0/1) to y2, Strata to color; enable Number-at-Risk table"
  },
  {
    regex: /ComplexHeatmap|pheatmap|Heatmap\(|seaborn\.clustermap|sns\.clustermap/i,
    label: "ComplexHeatmap / pheatmap / sns.clustermap",
    preset: "heatmap_clustered",
    track: "Core",
    action: "Bind Column to x, Value to y, Row to color/label; select Ward.D2 clustering"
  },
  {
    regex: /shapviz|sv_importance|shap\.summary_plot|shap\.plots\.beeswarm|shap\.plots\.waterfall/i,
    label: "shapviz / Python shap",
    preset: "shap_beeswarm",
    track: "Track 3 (Analytics)",
    action: "Bind Feature to x, SHAP Value to y, Feature Value to size/color"
  },
  {
    regex: /waterfall|swimmer|RECIST/i,
    label: "Oncology Waterfall + Swimmer",
    preset: "oncology_waterfall_swimmer",
    track: "Track 1 (Clinical)",
    action: "Bind Patient ID to label/x, Best % Change to y, Duration to y2, Response to color"
  },
  {
    regex: /upset\(|ComplexUpset|UpSetR|upsetplot/i,
    label: "ComplexUpset / UpSetR / upsetplot",
    preset: "upset_plot",
    track: "Track 1 (Clinical)",
    action: "Bind Set Name/Combo to x, Subject ID to label"
  },
  {
    regex: /stat_compare_means|geom_signif|ggpubr|rstatix|statannotations/i,
    label: "ggsignif / ggpubr / rstatix / statannotations",
    preset: "significance_brackets",
    track: "Track 1 (Clinical)",
    action: "Bind Group to x, Value to y; choose Wilcoxon/Welch/Kruskal + BH FDR"
  },
  {
    regex: /ggcorrplot|corrplot|\.corr\(\)|sns\.heatmap.*corr/i,
    label: "ggcorrplot / Correlation Matrix (seaborn)",
    preset: "corrplot_clustered",
    track: "Track 3 (Analytics)",
    action: "Drop wide numeric columns into Features / Values (Wide) or bind Variable/Obs ID/Value"
  },
  {
    regex: /prcomp|ggbiplot|umap|UMAP\(|PCA\(/i,
    label: "PCA / UMAP Biplot (sklearn / umap-learn / prcomp)",
    preset: "pca_umap_biplot",
    track: "Track 3 (Analytics)",
    action: "Drop wide numeric columns into Features / Values (Wide) + Group into color"
  },
  {
    regex: /ggalluvial|geom_alluvium|ggmosaic|statsmodels\.graphics\.mosaicplot/i,
    label: "ggalluvial / ggmosaic2 / statsmodels mosaicplot",
    preset: "alluvial_mosaic",
    track: "Track 3 (Analytics)",
    action: "Bind Stage 1 to x, Stage 2 to color, Count to y"
  },
  {
    regex: /geom_hex|stat_density_2d|hexbin|plt\.hexbin|sns\.kdeplot/i,
    label: "Hexbin / 2D Contour (matplotlib / seaborn / ggplot2)",
    preset: "hexbin_contour",
    track: "Track 3 (Analytics)",
    action: "Bind X and Y numeric measures; toggle hexbin / contour / both"
  },
  {
    regex: /FunnelPlotR|funnel_plot|spiegelhalter/i,
    label: "FunnelPlotR / Spiegelhalter Funnel",
    preset: "funnel_spiegelhalter",
    track: "Core",
    action: "Bind Numerator to y, Denominator to y2, Entity to label"
  },
  {
    regex: /funnel[_.-]?conversion|conversion[_.-]?funnel|go\.Funnel/i,
    label: "Conversion Funnel (plotly go.Funnel / ggplot)",
    preset: "funnel_conversion",
    track: "Core",
    action: "Bind Stage to x, Count to y, Segment to color"
  },
  {
    regex: /ggforest|forestplot|metafor/i,
    label: "Forest Plot (metafor / forestplot)",
    preset: "forest_plot",
    track: "Core",
    action: "Bind Study to x/label, Effect to y, SE to y2"
  },
  {
    regex: /bland\.altman|blandr|mean_diff_plot/i,
    label: "Bland-Altman Agreement (blandr / statsmodels)",
    preset: "bland_altman",
    track: "Core",
    action: "Bind Method A to y, Method B to y2"
  },
  {
    regex: /geom_density_ridges|ggridges|joypy/i,
    label: "ggridges / joypy Ridgeline",
    preset: "ridgeline",
    track: "Core",
    action: "Bind Group to x/color, Value to y"
  },
  {
    regex: /stat_halfeye|raincloud|ggdist|ptitprince/i,
    label: "ggdist / ptitprince Raincloud",
    preset: "raincloud",
    track: "Core",
    action: "Bind Group to x, Value to y"
  },
  {
    regex: /geom_violin|geom_quasirandom|geom_sina|ggbeeswarm|sns\.violinplot|sns\.swarmplot/i,
    label: "geom_violin / ggbeeswarm / sns.violinplot",
    preset: "violin_beeswarm",
    track: "Core",
    action: "Bind Group to x, Value to y"
  },
  {
    regex: /geom_point|plt\.scatter|sns\.scatterplot|px\.scatter/i,
    label: "Scatter / Volcano (ggplot2 / matplotlib / seaborn / plotly)",
    preset: "scatter_repel",
    track: "Core",
    action: "Bind X, Y, Color, Size, and Repel Label wells"
  }
];

function detectSourceLanguage(script: string, provider: string): "R" | "Python" | "Unknown" {
  const p = provider.trim().toLowerCase();
  if (p === "python" || p === "py") return "Python";
  if (p === "r") return "R";
  if (/\b(import\s+\w+|from\s+\w+\s+import|plt\.|sns\.|pd\.|np\.|sklearn|lifelines|statsmodels|shap\.)/.test(script)) {
    return "Python";
  }
  if (/\b(library\(|ggplot\(|geom_|<-|%>%|tidyverse|dplyr::)/.test(script)) {
    return "R";
  }
  return "Unknown";
}

function detectPalette(script: string): string {
  if (/scale_.*_npg|palette\s*=\s*["']npg["']/i.test(script)) return "npg";
  if (/scale_.*_lancet|palette\s*=\s*["']lancet["']/i.test(script)) return "lancet";
  if (/scale_.*_nejm|palette\s*=\s*["']nejm["']/i.test(script)) return "nejm";
  if (/scale_.*_jama|palette\s*=\s*["']jama["']/i.test(script)) return "jama";
  if (/scale_.*_jco|palette\s*=\s*["']jco["']/i.test(script)) return "jco";
  if (/cividis/i.test(script)) return "cividis";
  if (/inferno/i.test(script)) return "inferno";
  if (/plasma/i.test(script)) return "plasma";
  if (/RdBu/i.test(script)) return "rdbu";
  if (/okabe/i.test(script)) return "okabe_ito";
  return "viridis";
}

function detectSpcType(script: string): MigratorSpcType {
  if (/laney[_\s]*p|p['"]|pp\b/i.test(script)) return "laney_p";
  if (/laney[_\s]*u|u['"]|up\b/i.test(script)) return "laney_u";
  if (/ewma/i.test(script)) return "ewma";
  if (/cusum/i.test(script)) return "cusum";
  if (/xbar[._-]?s/i.test(script)) return "xbar_s";
  if (/xbar[._-]?r/i.test(script)) return "xbar_r";
  if (/chart\s*=\s*["']p["']/i.test(script)) return "p";
  if (/chart\s*=\s*["']u["']/i.test(script)) return "u";
  if (/chart\s*=\s*["']c["']/i.test(script)) return "c";
  if (/chart\s*=\s*["']np["']/i.test(script)) return "np";
  return "xmr";
}

export function analyzeScriptForGgbi(script: string, provider = "R"): ScriptAnalysisResult {
  const detectedConstructs: MigrationConstruct[] = [];
  let chosenRule: PresetRule | null = null;

  for (const rule of PRESET_RULES) {
    if (rule.regex.test(script)) {
      if (!chosenRule) {
        chosenRule = rule;
      }
      detectedConstructs.push({
        pattern: rule.label,
        ggbiEquivalent: `preset: ${rule.preset}`,
        track: rule.track,
        powerBiAction: rule.action
      });
    }
  }

  const hasRepel = /geom_(text|label)_repel|ggrepel|adjust_text|adjustText/i.test(script);
  if (hasRepel) {
    detectedConstructs.push({
      pattern: "ggrepel / adjustText (repelled labels)",
      ggbiEquivalent: "ggBI repelEngine (@ggbi/repel)",
      track: "Core",
      powerBiAction: "Bind label column to 'Repel Label' well; enable ggrepel-ts card"
    });
  }

  const smoothMethod: "none" | "ols" | "loess" = /geom_smooth.*loess|method\s*=\s*["']loess["']|lowess\(/i.test(script)
    ? "loess"
    : /geom_smooth.*lm|method\s*=\s*["']lm["']|sns\.regplot|sns\.lmplot/i.test(script)
      ? "ols"
      : "none";
  if (smoothMethod !== "none") {
    detectedConstructs.push({
      pattern: `Regression smooth (${smoothMethod})`,
      ggbiEquivalent: `statsConfig.smoothMethod = "${smoothMethod}"`,
      track: "Core",
      powerBiAction: `Select ${smoothMethod.toUpperCase()} smoother in Statistical Transforms card`
    });
  }

  const targetPreset: MigratorPreset = chosenRule?.preset ?? "scatter_repel";
  const track = chosenRule?.track ?? "Core";
  const palette = detectPalette(script);
  const sourceLanguage = detectSourceLanguage(script, provider);

  const result: ScriptAnalysisResult = {
    provider,
    sourceLanguage,
    targetPreset,
    track,
    palette,
    hasRepel,
    smoothMethod,
    detectedConstructs,
    retirementRisk: "HIGH — Microsoft retires Power BI R & Python visuals in May 2027"
  };

  if (targetPreset === "spc_control_suite") {
    result.spcChartType = detectSpcType(script);
  }
  if (targetPreset === "kaplan_meier") {
    result.showRiskTable = /risk\.table\s*=\s*TRUE|add_risktable|add_at_risk_counts/i.test(script) || true;
  }
  return result;
}
