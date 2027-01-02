(function () {
  "use strict";

  const CHARTS = [
    {
      id: "volcano_repel",
      title: "Volcano + LOESS + ggrepel-ts",
      dataset: "volcano_deg · 3,000 genes",
      img: "assets/screenshots/volcano_repel.png",
      categories: ["statistical", "canvas2d", "repel"],
      tags: ["Canvas2D", "LOESS", "ggrepel-ts", "Legend"],
      desc: "3,000 genes plotted via hybrid Canvas2D with a LOESS (span=0.75) curve, rounded top-right regulation legend, and 40 non-overlapping gene labels.",
      wells: "X=log2FC · Y=negLog10P · Color=regulation · Size=baseMean · Repel Label=gene · Label Priority=priority",
      rcode: "ggplot(deg, aes(log2FC, negLog10P, color = regulation, label = gene)) +\n  geom_point() + geom_smooth(method = 'loess') +\n  ggrepel::geom_text_repel()"
    },
    {
      id: "spiegelhalter_funnel",
      title: "Spiegelhalter Funnel Plot",
      dataset: "hospital_funnel · 54 hospitals",
      img: "assets/screenshots/spiegelhalter_funnel.png",
      categories: ["statistical", "repel"],
      tags: ["Spiegelhalter", "Overdispersion φ", "ggrepel-ts"],
      desc: "Binomial institutional funnel with Winsorized overdispersion (target=0.343, φ=1.34 adj), 95% & 99.8% control limits, amber warning outliers, and 54 clean labels.",
      wells: "Y=deaths · Y2=admissions · Color=type · Repel Label=hospital",
      rcode: "FunnelPlotR::funnel_plot(\n  numerator = deaths, denominator = admissions,\n  group = hospital, data_type = 'PR', overdispersion = TRUE\n)"
    },
    {
      id: "mtcars_heatmap",
      title: "Clustered Heatmap (SVG + Row Labels)",
      dataset: "mtcars_heatmap · 352 cells",
      img: "assets/screenshots/mtcars_heatmap.png",
      categories: ["statistical"],
      tags: ["Ward.D2", "RdBu", "SVG Dendrograms", "Row Labels"],
      desc: "32×11 z-scored matrix clustered with Ward.D2 linkage in ColorBrewer RdBu Diverging, showing top & left dendrograms, all 32 right-side row labels, and active cell selection.",
      wells: "X=metric · Y=value · Color=car",
      rcode: "ComplexHeatmap::Heatmap(\n  mat, clustering_method_rows = 'ward.D2',\n  clustering_method_columns = 'ward.D2'\n)"
    },
    {
      id: "heatmap_3600_canvas2d",
      title: "Clustered Heatmap (3,600 Cells Canvas2D)",
      dataset: "heatmap_3600 · 60×60 matrix",
      img: "assets/screenshots/heatmap_3600_canvas2d.png",
      categories: ["statistical", "canvas2d"],
      tags: ["Canvas2D", "Ward.D2", "3,600 Cells"],
      desc: "Auto-switches cell grid to Canvas2D above 2,500 cells while keeping vector SVG dendrograms crisp — recovering all 3 planted 20×20 diagonal blocks.",
      wells: "X=sample · Y=zscore · Color=gene",
      rcode: "pheatmap::pheatmap(mat_60x60, clustering_method = 'ward.D2')"
    },
    {
      id: "kaplan_meier",
      title: "Kaplan-Meier Survival + At-Risk Table",
      dataset: "lung_survival · 228 patients",
      img: "assets/screenshots/kaplan_meier.png",
      categories: ["statistical"],
      tags: ["Greenwood CI", "Log-Rank", "At-Risk Table"],
      desc: "Okabe-Ito survival step curves extending cleanly through final censored '+' marks, 95% log-log Greenwood CI ribbons, Mantel-Haenszel log-rank test, and synchronized At-Risk table.",
      wells: "X=time · Y=event · Color=sex (bind patient_id to Tooltips to keep tied times distinct)",
      rcode: "fit <- survfit(Surv(time, event) ~ sex, data = lung)\nsurvminer::ggsurvplot(fit, conf.int = TRUE, risk.table = TRUE, pval = TRUE)"
    },
    {
      id: "forest_plot",
      title: "Meta-Analysis Forest Plot",
      dataset: "bcg_forest · 13 trials",
      img: "assets/screenshots/forest_plot.png",
      categories: ["statistical"],
      tags: ["Fixed + Random (DL)", "I²", "Natural Sort"],
      desc: "Naturally sorted Study 1..13 with inverse-variance squares, 95% CI whiskers, Fixed (-0.44) & DerSimonian-Laird Random (-0.75) diamonds, and clean I²/Q/τ² footer.",
      wells: "X=study · Y=effect · Y2=se",
      rcode: "metafor::forest(metafor::rma(yi = effect, sei = se, slab = study, data = bcg))"
    },
    {
      id: "bland_altman",
      title: "Bland-Altman Agreement Plot",
      dataset: "bland_altman_pefr · 17 subjects",
      img: "assets/screenshots/bland_altman.png",
      categories: ["statistical", "repel"],
      tags: ["t-based 95% CI", "ggrepel-ts", "LoA Beads"],
      desc: "Mean vs. difference with Bias (-2.12), ±1.96 SD Limits of Agreement (73.86 / -78.1), exact t-based 95% CI bands, amber outlier S15, and labels repelled clear of reference lines.",
      wells: "Y=wright_pefr · Y2=mini_wright_pefr · Repel Label=subject (leave X empty)",
      rcode: "blandr::blandr.draw(wright_pefr, mini_wright_pefr)"
    },
    {
      id: "slopegraph_gapminder",
      title: "Dumbbell / Slopegraph",
      dataset: "slopegraph_gapminder · 20 countries",
      img: "assets/screenshots/slopegraph_gapminder.png",
      categories: ["repel"],
      tags: ["Dynamic Margin", "ggrepel-ts", "Delta Labels"],
      desc: "Categorical X switches bland_altman into Dumbbell/Slopegraph mode with full unambiguous country names (United Kingdom vs. United States) and repelled delta labels.",
      wells: "X=country · Y=lifeExp_1952 · Y2=lifeExp_2007 · Color=continent",
      rcode: "ggplot(gap, aes(y = country)) +\n  geom_segment(aes(x = lifeExp_1952, xend = lifeExp_2007, yend = country))"
    },
    {
      id: "diamonds_54k_canvas2d",
      title: "High-Density Scatter (54k Source Rows)",
      dataset: "diamonds · 53,940 CSV rows",
      img: "assets/screenshots/diamonds_54k_canvas2d.png",
      categories: ["canvas2d"],
      tags: ["Canvas2D", "window: 10,000", "Legend"],
      desc: "Stress test against ggplot2::diamonds demonstrating automatic Canvas2D rendering, Power BI segmented window capping, and discrete cut legend with zero UI freeze.",
      wells: "X=carat · Y=price · Color=cut",
      rcode: "ggplot(diamonds, aes(carat, price, color = cut)) +\n  geom_point(alpha = 0.6)"
    },
    {
      id: "conversion_funnel",
      title: "Conversion Funnel",
      dataset: "conversion_funnel · 6 stages",
      img: "assets/screenshots/conversion_funnel.png",
      categories: ["statistical"],
      tags: ["Step %", "Cumulative %", "SVG"],
      desc: "Stepped symmetrical trapezoid funnel showing stage counts (100,000 → 1,490) with aligned step-over-step and cumulative conversion percentages.",
      wells: "X=stage · Y=users · Color=channel",
      rcode: "ggplot(stages, aes(stage, users, fill = stage)) + geom_col()"
    },
    {
      id: "raincloud_penguins",
      title: "Raincloud Plot (coord_flip)",
      dataset: "penguins · 344 rows",
      img: "assets/screenshots/raincloud_penguins.png",
      categories: ["distributions"],
      tags: ["Half-KDE", "Boxplot", "coord_flip"],
      desc: "Combines half-violin Gaussian KDE (Silverman nrd0), boxplot IQR, mean ± SE marker, and deterministic Mulberry32 raindrops.",
      wells: "X=species · Y=bill_length_mm · Color=species (coord_flip = On)",
      rcode: "ggplot(penguins, aes(species, bill_length_mm, fill = species)) +\n  ggdist::stat_halfeye() + geom_boxplot() + coord_flip()"
    },
    {
      id: "ridgeline_penguins",
      title: "Ridgeline Plot (ggridges)",
      dataset: "penguins · 344 rows",
      img: "assets/screenshots/ridgeline_penguins.png",
      categories: ["distributions"],
      tags: ["KDE", "Quantiles", "Okabe-Ito"],
      desc: "Overlapping kernel density ridges with Q25 / Q50 / Q75 quantile ticks per group (v1.1.0 adds dynamic top headroom to eliminate peak clipping).",
      wells: "X=species · Y=bill_length_mm · Color=species",
      rcode: "ggplot(penguins, aes(bill_length_mm, species, fill = species)) +\n  ggridges::geom_density_ridges(quantile_lines = TRUE)"
    },
    {
      id: "violin_crossfilter",
      title: "Violin + Native Slicer (Full Size)",
      dataset: "penguins · 344 rows",
      img: "assets/screenshots/violin_crossfilter.png",
      categories: ["distributions"],
      tags: ["Cross-Filter", "Okabe-Ito", "SVG"],
      desc: "Full-size 3-species Penguins Violin + Sina/Beeswarm plot (Adelie, Chinstrap, Gentoo) beside a native Power BI Slicer with crisp IQR bars and median markers.",
      wells: "X=species · Y=bill_length_mm · Color=species",
      rcode: "ggplot(penguins, aes(species, bill_length_mm, fill = species)) +\n  geom_violin() + ggbeeswarm::geom_sina()"
    },
    {
      id: "violin_diamonds",
      title: "Violin + Beeswarm (54k Diamonds)",
      dataset: "diamonds · 53,940 CSV rows",
      img: "assets/screenshots/violin_diamonds.png",
      categories: ["distributions", "canvas2d"],
      tags: ["Canvas2D", "fetchMoreData", "Okabe-Ito"],
      desc: "High-density Violin + Sina/Beeswarm across all 5 diamond cuts (Fair → Very Good, $326–$18,823) powered by segmented fetchMoreData loading (Max Rows 40,000) and Hybrid Canvas2D.",
      wells: "X=cut · Y=price (Data & Rendering → Max Rows = 40000)",
      rcode: "ggplot(diamonds, aes(cut, price, fill = cut)) +\n  geom_violin() + geom_jitter(alpha = 0.25, size = 0.6)"
    },
    {
      id: "significance_brackets",
      title: "Faceted Significance Brackets",
      dataset: "toothgrowth_clinical · n=60",
      img: "assets/screenshots/significance_brackets.png",
      categories: ["clinical", "distributions", "statistical"],
      tags: ["Welch / Wilcoxon", "BH FDR / Holm", "Lancet"],
      desc: "Automated pairwise significance brackets across faceted panels (OJ / VC) with Per-Panel or Across-All-Facets BH FDR & Holm adjustment in Lancet palette.",
      wells: "X=dose · Y=len · Color=dose · Facet Column=supp",
      rcode: "ggpubr::ggboxplot(ToothGrowth, 'dose', 'len', facet.by = 'supp') +\n  ggpubr::stat_compare_means(method = 'wilcox.test', p.adjust.method = 'BH')"
    },
    {
      id: "oncology_waterfall_swimmer",
      title: "Oncology RECIST Waterfall + Swimmer",
      dataset: "oncology_recist · 40 patients",
      img: "assets/screenshots/oncology_waterfall_swimmer.png",
      categories: ["clinical"],
      tags: ["RECIST -30%/+20%", "Event Glyphs", "Unified Panel"],
      desc: "Combined Waterfall (% change with haloed -30% PR / +20% PD RECIST thresholds) and synchronized Swimmer duration bars with clinical event glyphs.",
      wells: "Y=best_pct_change · Y2=duration_weeks · Color=best_response · Repel Label=patient_id · Facet Column=event_status",
      rcode: "ggplot(recist, aes(patient_id, best_pct_change, fill = best_response)) +\n  geom_col() + geom_hline(yintercept = c(-30, 20), linetype = 'dashed')"
    },
    {
      id: "roc_delong",
      title: "Multi-Model ROC + Fast DeLong",
      dataset: "pima_roc_models · 2 models",
      img: "assets/screenshots/roc_delong.png",
      categories: ["clinical", "statistical", "repel"],
      tags: ["Sun & Xu 2014", "95% DeLong CI", "Youden J"],
      desc: "Correlated multi-model ROC curves (LogReg AUC 0.856 [0.79–0.92] vs. GBM AUC 0.945 [0.91–0.98], DeLong ΔAUC = 0.089, p < 0.0001) with Youden J thresholds and PR toggle.",
      wells: "X=score · Y=outcome · Color=model · Tooltips=patient_id",
      rcode: "r1 <- pROC::roc(outcome, score_logreg)\nr2 <- pROC::roc(outcome, score_gbm)\npROC::roc.test(r1, r2, method = 'delong')"
    },
    {
      id: "upset_crossfilter",
      title: "Interactive UpSet + Cross-Filter",
      dataset: "movies_upset · 6 genres",
      img: "assets/screenshots/upset_crossfilter.png",
      categories: ["clinical", "analytics"],
      tags: ["Lex 2014", "IBasicFilter", "Toggle-Off"],
      desc: "Exact multi-set intersections with live Power BI companion Table cross-filtering (Comedy clicked -> 30 exact movies), dim/highlight states, click-whitespace clear, and toggle-off.",
      wells: "X=genre · Y=member · Color=row_id · Repel Label=movie_id",
      rcode: "ComplexUpset::upset(movies, intersect = genres)"
    },
    {
      id: "spc_laney_p",
      title: "SPC Laney p' + NHS MDC Badges",
      dataset: "nhs_ae_spc · 4-hour breaches",
      img: "assets/screenshots/spc_laney_p.png",
      categories: ["spc", "statistical"],
      tags: ["Laney p'", "σz = 2.52", "NHS MDC"],
      desc: "Overdispersion-adjusted Laney p' control chart with phase re-basing split, target line, 8 Nelson & Anhøj rules, dual-encoded violation shapes, and NHS MDC Variation/Assurance icons.",
      wells: "X=period · Y=breaches · Y2=attendances · Facet Column=phase",
      rcode: "NHSRplotthedots::ptd_spc(ae, value_field = rate, date_field = period, rebase = phase)"
    },
    {
      id: "spc_xbar_r",
      title: "SPC Xbar-R Subgroup Chart",
      dataset: "spc_subgroups_xbar · Phase 1 → 2",
      img: "assets/screenshots/spc_xbar_r.png",
      categories: ["spc", "statistical"],
      tags: ["Xbar-R / Xbar-S", "Phase Split", "Nelson Rules"],
      desc: "Dual-panel subgroup Shewhart control chart (Xbar mean + Range R) with Phase 1 → Phase 2 re-basing and out-of-control diamond marker on S10.",
      wells: "X=subgroup · Y=measurement · Facet Column=phase",
      rcode: "qcc::qcc(subgroups, type = 'xbar')"
    },
    {
      id: "corrplot_clustered",
      title: "Clustered Correlation Matrix",
      dataset: "mtcars_corr_tidy · 11 vars",
      img: "assets/screenshots/corrplot_clustered.png",
      categories: ["analytics", "statistical"],
      tags: ["Ward.D2", "Pearson/Spearman", "hc.rect"],
      desc: "Hierarchical-clustered correlation heatmap with p-value significance stars, hc.rect cluster outlines, Pearson/Spearman toggle, and Full/Upper Triangle layouts.",
      wells: "X=variable · Y=value · Color=car",
      rcode: "ggcorrplot::ggcorrplot(cor(mtcars), hc.order = TRUE, type = 'full', p.mat = pmat)"
    },
    {
      id: "umap_biplot_lasso",
      title: "Seeded UMAP + d3-brush Lasso",
      dataset: "iris_pca_tidy · 150 flowers",
      img: "assets/screenshots/umap_biplot_lasso.png",
      categories: ["analytics", "repel"],
      tags: ["PCA / UMAP", "d3-brush", "95% Ellipses"],
      desc: "Deterministic seeded UMAP projection with 95% confidence ellipses, collision-free legend pill, and live 2D d3-brush lasso cross-filtering the companion Table to exact selected rows.",
      wells: "X=feature · Y=value · Color=species · Repel Label=flower_id",
      rcode: "umap::umap(iris[,1:4]) # + ggplot2::stat_ellipse(level = 0.95)"
    },
    {
      id: "shap_beeswarm",
      title: "SHAP Beeswarm (4,800 Points) & Waterfall",
      dataset: "housing_shap · 4,800 points (600×8)",
      img: "assets/screenshots/shap_beeswarm.png",
      categories: ["analytics", "distributions", "canvas2d"],
      tags: ["shapviz", "Canvas2D", "KDE Envelope"],
      desc: "Smooth Gaussian-KDE envelope + Golden-Ratio quasi-random beeswarm rendered via Hybrid Canvas2D across 4,800 California Housing points (zero chevron banding) with continuous plasma colorbar.",
      wells: "X=feature · Y=shap_value · Color/Size=feature_value · Repel Label=sample_id",
      rcode: "shapviz::sv_importance(shp, kind = 'beeswarm')"
    },
    {
      id: "alluvial_titanic",
      title: "3-Stage Alluvial & Mosaic Plot",
      dataset: "titanic_alluvial · 2,207 passengers",
      img: "assets/screenshots/alluvial_titanic.png",
      categories: ["analytics"],
      tags: ["ggalluvial", "ggmosaic", "3-Stage Flow"],
      desc: "Unified 3-stage Titanic passenger flow (class → survived → sex) with Mosaic Plot toggle shading Pearson residuals and displaying χ² / df / p-value.",
      wells: "X=class · Y=passengers · Color=survived · Facet Column=sex",
      rcode: "ggplot(titanic, aes(axis1 = class, axis2 = survived, axis3 = sex, y = passengers)) +\n  ggalluvial::geom_alluvium(aes(fill = survived)) + ggalluvial::geom_stratum()"
    },
    {
      id: "hexbin_contour",
      title: "Hexbin + 2D KDE Contour (54k Rows)",
      dataset: "diamonds · 53,940 CSV rows",
      img: "assets/screenshots/hexbin_contour.png",
      categories: ["analytics", "canvas2d"],
      tags: ["d3-hexbin", "d3-contour", "Context Menu"],
      desc: "High-density hexagonal binning overlaid with 2D kernel density contours, viridis count ramp, interactive tooltips, and native Power BI right-click context menu support.",
      wells: "X=carat · Y=price · Y2=cut",
      rcode: "ggplot(diamonds, aes(carat, price)) + geom_hex() + geom_density_2d()"
    },
    {
      id: "competing_risks_cif",
      title: "Competing Risks CIF & RMST (Aalen-Johansen)",
      dataset: "competing_risks_adtte · 120 subjects",
      img: "assets/screenshots/competing_risks_cif.png",
      categories: ["clinical", "statistical"],
      tags: ["Aalen-Johansen", "RMST", "WCAG 2.2 AA"],
      desc: "Non-parametric Aalen-Johansen Cumulative Incidence Functions with competing-risk prevalence warning (29.1% — use CIF, not KM), RMST comparison toggle, high-contrast colorblind-safe curves, and synchronized accessible data table.",
      wells: "X=time_months · Y=status (0/1/2) · Color=arm (bind obs_id to Tooltips for exact tie counts)",
      rcode: "cmprsk::cuminc(ftime = time_months, fstatus = status, group = arm)\n# RMST mode: survRM2::rmst2(time_months, status == 1, arm)"
    },
    {
      id: "calibration_dca",
      title: "TRIPOD+AI Calibration & Vickers DCA",
      dataset: "calibration_dca_clinical · 300 patients",
      img: "assets/screenshots/calibration_dca.png",
      categories: ["clinical", "statistical"],
      tags: ["TRIPOD+AI", "Brier / ICI", "Net Benefit"],
      desc: "Dual-panel clinical prediction validation pairing quantile Calibration with 95% Wilson CIs (Intercept -0.069, Slope 1.035, Brier 0.175, ICI 0.047) alongside Decision Curve Analysis vs. Treat All & Treat None.",
      wells: "X=pred_prob · Y=outcome (0/1) · Y2=obs_id",
      rcode: "dcurves::dca(outcome ~ pred_prob, data = cohort, thresholds = seq(0.05, 0.95, 0.05))"
    },
    {
      id: "dose_response_4pl",
      title: "4PL / 5PL Dose-Response (Hill EC50)",
      dataset: "dose_response_ic50 · 2 compounds",
      img: "assets/screenshots/dose_response_4pl.png",
      categories: ["clinical", "statistical", "repel"],
      tags: ["Levenberg-Marquardt", "EC50 / pIC50", "ggrepel-ts"],
      desc: "Pure TypeScript Levenberg-Marquardt 4PL/5PL Hill curve fits on log10 concentration with EC50 crosshairs, haloed pIC50/Hill/R² callouts (Compound_A EC50=0.33, R²=0.995 vs. Compound_B EC50=3.81, R²=0.994), and high-contrast curves.",
      wells: "X=dose_uM (>0) · Y=inhibition_pct · Color=compound",
      rcode: "drc::drm(inhibition_pct ~ dose_uM, curveid = compound, fct = LL.4(), data = assay)"
    },
    {
      id: "process_capability",
      title: "Process Capability (ISO 7870 / Box-Cox)",
      dataset: "process_capability_bolts · 200 parts",
      img: "assets/screenshots/process_capability.png",
      categories: ["spc", "statistical", "distributions"],
      tags: ["Cp/Cpk/Pp/Ppk", "Box-Cox", "Clements"],
      desc: "Supports Normal (Cp=1.66, Cpk=1.65, Ppk=1.65, PPM=1) and Non-Normal Box-Cox / Clements percentile capability (λ=-3, Cnp=2.10, Cnpk=1.74, BC Cpk=1.65) with LSL/Target/USL markers and stability warning guard.",
      wells: "X=obs_id (time order) · Y=diameter_mm (Quality v4: LSL=9.85, USL=10.15, T=10)",
      rcode: "SixSigma::ss.study.ca(xST = diameter_mm, LSL = 9.85, USL = 10.15, Target = 10)"
    },
    {
      id: "multivariate_spc",
      title: "Multivariate SPC (Hotelling T² / MEWMA)",
      dataset: "mspc_reactor_tidy · 35 obs × 3 vars",
      img: "assets/screenshots/multivariate_spc.png",
      categories: ["spc", "statistical"],
      tags: ["Hotelling T²", "MYT Decomp", "MEWMA"],
      desc: "3-panel multivariate monitoring with natural sequential Phase I→II sorting, detecting all 3 injected faults (Obs_29/32/34), tilted 2D covariance ellipse, and exact MYT decomposition (Obs_29 Σ=174.87: Temp=173.99).",
      wells: "X=variable · Y=value · Repel Label=obs_id (long tidy format)",
      rcode: "MSQC::mult.chart(x = reactor_mat, type = 't2', phase = 1, alpha = 0.05)"
    },
    {
      id: "gage_rr_msa",
      title: "Crossed Gage R&R Two-Way ANOVA (MSA)",
      dataset: "gage_rr_msa · 10×3×3 balanced",
      img: "assets/screenshots/gage_rr_msa.png",
      categories: ["spc", "statistical"],
      tags: ["AIAG ndc=28", "Two-Way ANOVA", "6-Pack MSA"],
      desc: "Full 6-pack measurement system analysis (%Components of Variation, R Chart, X̄ Chart, By Part P01–P10, By Operator OpA–OpC, Part×Operator Interaction) with AIAG verdict banner (✓ ACCEPTABLE | ndc=28 | %SV=5%).",
      wells: "X=part · Y=measurement · Y2=rep_id · Color=operator",
      rcode: "SixSigma::ss.rr(var = measurement, part = part, appr = operator, data = gage_rr)"
    },
    {
      id: "v5_efficient_frontier",
      title: "Efficient Frontier & Sharpe CAL",
      dataset: "v5_efficient_frontier · 6 assets × 60m",
      img: "assets/screenshots/v5_p30_efficient_frontier.png",
      categories: ["finance", "statistical", "repel"],
      tags: ["Markowitz", "Tangency CAL", "Auto Rf (mo)"],
      desc: "Pure TypeScript Markowitz portfolio frontier with MinVar diamond, Tangency star (Max Sharpe 0.21), upward Capital Allocation Line, auto-scaled monthly risk-free rate (Rf (mo): 0.3%), and ggrepel-ts asset labels.",
      wells: "X=month_idx · Y=monthly_return · Color=asset",
      rcode: "PortfolioAnalytics::create.EfficientFrontier(returns, match.col = 'StdDev')"
    },
    {
      id: "v5_drawdown_var",
      title: "Drawdown Underwater & VaR / CVaR",
      dataset: "v5_drawdown_var · 252 trading days",
      img: "assets/screenshots/v5_p31_drawdown_var.png",
      categories: ["finance", "statistical", "distributions"],
      tags: ["Historical VaR", "Cornish-Fisher", "CVaR / Sortino"],
      desc: "Dual-panel market risk view combining return histogram with orange CVaR tail, VaR 95% (-2.1%), Cornish-Fisher VaR, CVaR (-2.9%), Sortino (0.59), Calmar (0.38), and haloed Max DD (-26.2%) underwater curve.",
      wells: "X=day_idx · Y=daily_return",
      rcode: "PerformanceAnalytics::chart.Drawdown(R); PerformanceAnalytics::VaR(R, method = 'historical')"
    },
    {
      id: "v5_loss_triangle",
      title: "Actuarial Loss Triangle (Chain-Ladder)",
      dataset: "v5_loss_triangle · 6 origin years",
      img: "assets/screenshots/v5_p32_loss_triangle.png",
      categories: ["finance", "statistical"],
      tags: ["Chain-Ladder", "IBNR", "Mack SE"],
      desc: "Completed viridis actuarial claims triangle distinguishing solid Observed cells from dashed italic Projected (CL) cells with link ratios, Ultimate, IBNR (1,240), Mack SE (108), and Total row (5,526).",
      wells: "X=dev_lag · Y=cum_paid · Color=origin_year",
      rcode: "ChainLadder::MackChainLadder(triangle)"
    },
    {
      id: "v5_ibcs_variance_bridge",
      title: "IBCS Variance Bridge",
      dataset: "v5_ibcs_bridge · 8 P&L steps",
      img: "assets/screenshots/v5_p33_ibcs_variance_bridge.png",
      categories: ["finance"],
      tags: ["IBCS", "Auto Bridge Order", "Reconciled"],
      desc: "Automatically restores canonical start → deltas → subtotal → end ordering even when Power BI sorts text labels alphabetically: FY25 Revenue (120) → FY26 Gross (141.5) → OpEx (-11.5) → FY26 Net (130), ✓ Reconciled.",
      wells: "X=step_label · Y=amount · Color=step_kind",
      rcode: "waterfalls::waterfall(values = amount, labels = step_label)"
    },
    {
      id: "v5_yield_curve_nss",
      title: "Yield Curve (Nelson-Siegel-Svensson)",
      dataset: "v5_yield_curve_nss · 1M–30Y curve",
      img: "assets/screenshots/v5_p34_yield_curve_nss.png",
      categories: ["finance", "statistical"],
      tags: ["NSS Fit", "Inversion Alert", "Spread Toggle"],
      desc: "Pure TypeScript Nelson-Siegel-Svensson term-structure fit (R²=0.9941, RMSE=0.034) with automatic tenor sorting, 2Y/10Y vertical markers, ⚠ INVERTED badge, and Term Spreads (bp) toggle.",
      wells: "X=tenor · Y=yield_pct",
      rcode: "YieldCurve::Svensson(rate = yield_pct, maturity = tenor_yrs)"
    },
    {
      id: "v5_manhattan_qq",
      title: "GWAS Manhattan & Q-Q Plot (Canvas2D)",
      dataset: "v5_manhattan_qq · 3,235 SNPs",
      img: "assets/screenshots/v5_p35_manhattan_qq.png",
      categories: ["omics", "canvas2d", "repel", "statistical"],
      tags: ["Canvas2D", "Q-Q λGC=1.078", "ggrepel-ts"],
      desc: "3,235 SNPs across chr1–22 & chrX rendered via Hybrid Canvas2D with alternating chromosome stripes, GW (5e-8) & Sug (1e-5) thresholds, Q-Q inset (λGC=1.078), and zero-overlap APOE, TCF7L2 & BRCA2 labels.",
      wells: "X=pos · Y=p_value · Color=chr · Repel Label=snp_id",
      rcode: "qqman::manhattan(gwas, chr = 'CHR', bp = 'BP', p = 'P', snp = 'SNP')"
    },
    {
      id: "v5_oncoprint_matrix",
      title: "OncoPrint Mutation Matrix",
      dataset: "v5_oncoprint_matrix · 10 genes × 28 samples",
      img: "assets/screenshots/v5_p36_oncoprint_matrix.png",
      categories: ["omics"],
      tags: ["Multi-Alteration", "Burden Barplot", "Frequency Sort"],
      desc: "Somatic alteration matrix sorted by frequency (TP53 70%..MYC 19%) supporting semicolon-delimited multi-alteration split tiles, top sample-load stacked barplot, right gene-frequency bars, and crisp legend.",
      wells: "X=sample_id · Color=alteration · Repel Label=gene",
      rcode: "ComplexHeatmap::oncoPrint(mat)"
    },
    {
      id: "v5_gsea_ma_plot",
      title: "GSEA Running-Score & Barcode",
      dataset: "v5_gsea_ranked · 120 ranked genes",
      img: "assets/screenshots/v5_p37_gsea_ma_plot.png",
      categories: ["omics", "statistical"],
      tags: ["ES +0.836", "Leading Edge", "Barcode Strip"],
      desc: "Subramanian Gene Set Enrichment Analysis running-score curve (ES: +0.836, Hits: 29/120, LE: 21) with shaded leading-edge region, hit barcode strip, and ranked metric area plot below.",
      wells: "X=gene · Y=rank_metric · Color=is_hit",
      rcode: "enrichplot::gseaplot2(gsea_res, geneSetID = 1)"
    },
    {
      id: "v5_chord_circos",
      title: "Offline Chord / Circos Diagram",
      dataset: "v5_chord_circos · 18 directed flows",
      img: "assets/screenshots/v5_p38_chord_circos.png",
      categories: ["omics", "network"],
      tags: ["Circos Ribbons", "6 Regions", "Zero Overlap"],
      desc: "Zero-dependency circular flow diagram pairing outer arcs (ANZ, APAC, EMEA, LATAM, MEA, NA) with smooth translucent cubic-Bézier ribbons and crisp non-overlapping labels.",
      wells: "X=source_region · Y=flow_value · Color=target_region",
      rcode: "circlize::chordDiagram(flows_df)"
    },
    {
      id: "v5_weibull_reliability",
      title: "Weibull Reliability & B10 / B50",
      dataset: "v5_weibull_reliability · 45 units (6 censored)",
      img: "assets/screenshots/v5_p39_weibull_reliability.png",
      categories: ["reliability", "statistical"],
      tags: ["β=2.7 Wear-Out", "Right-Censored", "95% CI"],
      desc: "Weibull probability plot on ln-ln axes fitting β=2.7, η=1,165.5 (Wear-Out, R²=0.951), B10=506.2, B50=1,017.4, MTTF=1,036.4, n=39/45 failures with 6 right-censored bottom tick marks and 95% confidence band.",
      wells: "X=hours_to_fail · Y2=failed_flag (0/1) · Repel Label=unit_id",
      rcode: "WeibullR::wblr.fit(x = fail_times, s = censored_times)"
    },
    {
      id: "v5_lorenz_pareto",
      title: "Pareto 80/20 & Lorenz / Gini",
      dataset: "v5_lorenz_pareto · 12 defect types",
      img: "assets/screenshots/v5_p40_lorenz_pareto.png",
      categories: ["reliability", "spc"],
      tags: ["ABC Dual-Encoded", "80% Cutoff", "Gini Toggle"],
      desc: "Accessible Pareto 80/20 chart dual-encoding Class A (solid ≤80%), B (hatched 80–95%), and C (dotted >95%) with cumulative % curve and Format Pane toggle for Lorenz Curve & Gini (0.602).",
      wells: "X=defect_category · Y=defect_count",
      rcode: "qcc::pareto.chart(defect_counts); ineq::Lc(defect_counts)"
    },
    {
      id: "v5_ternary_diagram",
      title: "Ternary Phase Diagram",
      dataset: "v5_ternary_phase · 40 soil samples",
      img: "assets/screenshots/v5_p41_ternary_diagram.png",
      categories: ["reliability", "statistical"],
      tags: ["Simplex Grid", "3 Components", "Soil Texture"],
      desc: "Equilateral 3-component simplex plot (sand_pct, silt_pct, clay_pct) with internal percentage gridlines clearly separating Clay, Loam, and Sandy clusters.",
      wells: "X=sand_pct · Y=silt_pct · Y2=clay_pct · Color=soil_class · Repel Label=sample_id",
      rcode: "ggtern::ggtern(soil, aes(sand_pct, clay_pct, silt_pct, color = soil_class)) + geom_point()"
    },
    {
      id: "v5_gantt_cpm",
      title: "Critical-Path Gantt (CPM)",
      dataset: "v5_gantt_cpm · 10 tasks (6 critical)",
      img: "assets/screenshots/v5_p42_gantt_cpm.png",
      categories: ["reliability"],
      tags: ["CPM Path", "Slack Whiskers", "Milestone"],
      desc: "Forward/backward-pass Critical Path Method scheduler (Total: 36 · Critical: 6) highlighting hatched orange critical bars with haloed duration tags, dependency connectors, slack whiskers, and diamond Launch milestone.",
      wells: "X=task_id · Y=duration_days · Color=workstream · Tooltips=depends_on",
      rcode: "projmgr::gantt(tasks_with_dependencies)"
    },
    {
      id: "v5_polar_wind_rose",
      title: "Polar / Wind Rose (Rayleigh)",
      dataset: "v5_polar_wind_rose · 180 directional obs",
      img: "assets/screenshots/v5_p43_polar_wind_rose.png",
      categories: ["reliability", "distributions", "statistical"],
      tags: ["Rayleigh Test", "Mean Vector θ̄", "3 Speed Bands"],
      desc: "12-bin directional wind rose stacked across Light (<8kt), Moderate (8–15kt), and Strong (>15kt) bands with Rayleigh uniformity test (p<0.0001, Directional) and resultant mean vector (θ̄=44.2°, R̄=0.524).",
      wells: "X=angle_deg · Y=wind_knots · Color=speed_band · Repel Label=obs_id",
      rcode: "openair::windRose(met, ws = 'wind_knots', wd = 'angle_deg')"
    },
    {
      id: "v5_network_graph",
      title: "Force-Directed Network Graph",
      dataset: "v5_network_graph · 26 nodes · 32 edges",
      img: "assets/screenshots/v5_p44_network_graph.png",
      categories: ["network"],
      tags: ["Louvain 5C", "Shape+Color", "Betweenness"],
      desc: "Seeded deterministic force-directed graph detecting 5 Louvain communities (Density 0.10, 26 Nodes) dual-encoded by both shape and color with centrality-scaled hubs (API, Auth, Orders, Fraud, Gateway).",
      wells: "X=source_node · Y=edge_weight · Color=target_node",
      rcode: "ggraph::ggraph(igraph_net, layout = 'fr') + geom_edge_link() + geom_node_point()"
    },
    {
      id: "v5_causal_dag",
      title: "Causal DAG (Sugiyama Layout)",
      dataset: "v5_causal_dag · 10 signed paths",
      img: "assets/screenshots/v5_p45_causal_dag.png",
      categories: ["network", "statistical"],
      tags: ["[E]/[C]/[K]/[O]", "Path Coefs", "Layered DAG"],
      desc: "Directed acyclic causal graph using layered Sugiyama layout with dual-encoded shapes/borders for Exposure [E], Confounder [C] (dashed), Collider [K] (hexagon), and Outcome [O] plus haloed signed path coefficients.",
      wells: "X=from_node · Y=path_coef · Color=to_node",
      rcode: "ggdag::ggdag(dagitty_model) + ggdag::theme_dag()"
    },
    {
      id: "v5_marimekko_mekko",
      title: "Marimekko (Variable-Width Mekko)",
      dataset: "v5_marimekko · 4 regions × 4 segments",
      img: "assets/screenshots/v5_p46_marimekko_mekko.png",
      categories: ["network", "analytics"],
      tags: ["2D Mosaic", "Auto-Contrast", "Share Labels"],
      desc: "Variable-width Mekko chart encoding total regional size by column width (North America 34%, APAC 29%, EMEA 27%, LATAM 10%) and segment mix by stacked height with WCAG auto-contrast labels.",
      wells: "X=region · Y=revenue_m · Color=segment",
      rcode: "ggmosaic::ggplot(df) + geom_mosaic(aes(x = product(segment, region), weight = revenue_m))"
    },
    {
      id: "v5_stl_acf_timeseries",
      title: "STL Decomposition & ACF / PACF",
      dataset: "v5_stl_acf · 48 monthly obs",
      img: "assets/screenshots/v5_p47_stl_acf_timeseries.png",
      categories: ["network", "statistical"],
      tags: ["STL Period=12", "Trend 99%", "ACF/PACF Toggle"],
      desc: "4-panel LOESS seasonal-trend decomposition (Observed, Trend=99%, Seasonal=97%, Remainder) over 2023-01 to 2026-12 with Format Pane toggle to Levinson-Durbin ACF & PACF highlighting the lag-12 spike.",
      wells: "X=month_label · Y=demand_idx",
      rcode: "feasts::STL(demand_idx ~ season(window = 'periodic'))"
    },
    {
      id: "v5_cohort_retention",
      title: "Cohort Retention Matrix",
      dataset: "v5_cohort_retention · 6 cohorts (n=7,310)",
      img: "assets/screenshots/v5_p48_cohort_retention.png",
      categories: ["network", "analytics"],
      tags: ["Retention %", "Weighted Avg", "Auto-Contrast"],
      desc: "Triangular viridis cohort retention heatmap (2026-01 to 2026-06) with automatic foreground contrast switching, colorbar, and weighted Avg summary row (100% | 77.1% | 62.5% | 52.6% | 46.1% | 41.0%).",
      wells: "X=rel_month · Y=active_users · Color=cohort_month",
      rcode: "ggplot(cohorts, aes(rel_month, cohort_month, fill = retention_pct)) + geom_tile()"
    },
    {
      id: "v5_hex_tile_cartogram",
      title: "Offline Hex-Tile Cartogram (Singapore)",
      dataset: "v5_hex_sg · 28/28 planning areas",
      img: "assets/screenshots/v5_p49_hex_tile_cartogram.png",
      categories: ["network", "analytics"],
      tags: ["Zero Map API", "SG 28/28", "Interactive"],
      desc: "100% offline hex-tile cartogram auto-matching all 28 Singapore URA Planning Areas (zero network/Bing/Azure Maps) with viridis fill, auto-contrast labels, live tooltips, and click-to-cross-filter selection.",
      wells: "X=area_name · Y=index_score",
      rcode: "geofacet::facet_geo(~area_name) # offline pure-TS equivalent"
    },
    {
      id: "v6_landing_card",
      title: "Structured Landing Guide Card (v6)",
      dataset: "Unbound · 60 presets",
      img: "assets/screenshots/v6_landing_card.png",
      categories: ["mlops", "analytics"],
      tags: ["UX Hardening", "Required/Optional", "Safe DOM"],
      desc: "Preset-aware safe-DOM landing card showing domain badge, Required/Optional field-well chips, and quick tip (with compact rules under 300px height).",
      wells: "Unbound visual",
      rcode: "# Interactive Power BI onboarding card"
    },
    {
      id: "v6_confusion_matrix",
      title: "Confusion Matrix (MLOps v6)",
      dataset: "v6_confusion_lift · n=225",
      img: "assets/screenshots/v6_p50_confusion_lift_gain.png",
      categories: ["mlops", "statistical"],
      tags: ["Macro F1", "Cohen κ", "v6.0.1 Polish"],
      desc: "Normalized classification confusion matrix with clear top-right Accuracy / Macro F1 / Cohen κ summary band (80.9%, F1=0.806, κ=0.613) and responsive cell typography.",
      wells: "X=actual · Y=prob_score · Color=predicted",
      rcode: "caret::confusionMatrix(predicted, actual)"
    },
    {
      id: "v6_cumulative_gain_ks",
      title: "Cumulative Gain & KS Curve",
      dataset: "v6_confusion_lift · AUC=0.905",
      img: "assets/screenshots/v6_p50_gain.png",
      categories: ["mlops", "statistical"],
      tags: ["KS=63.8%", "AUC=0.905", "Decile Lift"],
      desc: "Binary ranking evaluation plotting cumulative gain vs. negative curve, max KS vertical separation marker (KS=63.8% @ D4), and AUC summary badge.",
      wells: "X=actual · Y=prob_score · Color=predicted (Mode: Cumulative Gain & KS)",
      rcode: "ROCR::performance(pred, 'tpr', 'rpp')"
    },
    {
      id: "v6_pdp_raw",
      title: "Partial Dependence (PDP) & Raw ICE",
      dataset: "v6_pdp_ice · 12 curves",
      img: "assets/screenshots/v6_p51_pdp_ice.png",
      categories: ["mlops", "analytics"],
      tags: ["PDP ±1 SD", "12 ICE Curves", "MLOps"],
      desc: "Individual Conditional Expectation (ICE) trajectories overlaid with the Partial Dependence mean curve and ±1 SD ribbon across 15 grid points.",
      wells: "X=feature_val · Y=predicted_y · Color=instance_id",
      rcode: "pdp::partial(model, pred.var = 'x', ice = TRUE)"
    },
    {
      id: "v6_pdp_cice",
      title: "Centered ICE (c-ICE) Plot",
      dataset: "v6_pdp_ice · Δ centered at 0",
      img: "assets/screenshots/v6_p51_cice.png",
      categories: ["mlops", "analytics"],
      tags: ["c-ICE", "Heterogeneity", "PDP ±1 SD"],
      desc: "Centered ICE curves pinned cleanly at y=0 to expose heterogeneous feature effects across individual observations.",
      wells: "X=feature_val · Y=predicted_y · Color=instance_id (Centered ICE = On)",
      rcode: "pdp::partial(model, pred.var = 'x', ice = TRUE, center = TRUE)"
    },
    {
      id: "v6_drift_psi",
      title: "Data Drift Monitor (PSI & KS)",
      dataset: "v6_drift_psi · 5 features",
      img: "assets/screenshots/v6_p52_drift_psi.png",
      categories: ["mlops", "statistical"],
      tags: ["PSI", "2-Sample KS", "Staggered Thresholds"],
      desc: "Population Stability Index horizontal bars sorted descending with staggered Warn 0.1 / Alert 0.25 dashed lines, full untruncated feature labels, top-right KPI badge, and live click-selection.",
      wells: "X=feature · Y=val · Color=split",
      rcode: "scorecard::perf_psi(score = list(train = ref, test = cur))"
    },
    {
      id: "v6_ab_sequential",
      title: "Sequential A/B Test (Alpha-Spending)",
      dataset: "v6_ab_sequential · 15 steps",
      img: "assets/screenshots/v6_p53_ab_sequential.png",
      categories: ["mlops", "statistical"],
      tags: ["O'Brien-Fleming", "α=0.05", "Winner B @ 5"],
      desc: "O'Brien-Fleming alpha-spending sequential z-statistic trajectory crossing the upper rejection boundary at step 5 (WINNER B @ 5, p < 0.0001, Lift +26%).",
      wells: "X=day_step · Y=conversions · Y2=visitors · Color=variant",
      rcode: "gsDesign::gsDesign(k = 15, test.type = 2, alpha = 0.05, sfu = 'OF')"
    },
    {
      id: "v6_consort_flowchart",
      title: "CONSORT Trial Flow Diagram",
      dataset: "v6_consort_flow · 1,240 → 850",
      img: "assets/screenshots/v6_p54_consort_flowchart.png",
      categories: ["clinical"],
      tags: ["Conservation Audit", "Centered Layout", "SVG"],
      desc: "Publication-grade CONSORT diagram horizontally centered with orthogonal retention/exclusion arrows, retention pill badges, and live count-conservation validation.",
      wells: "X=stage_order · Y=count · Color=stage_type · Repel Label=stage_label",
      rcode: "consort::consort_plot(data, orders = ...)"
    },
    {
      id: "v6_pkpd_vpc",
      title: "PK/PD VPC + Axis & Ref Lines Card",
      dataset: "v6_pkpd_vpc · Cmax 35, AUC 414.4",
      img: "assets/screenshots/v6_p55_pkpd_vpc.png",
      categories: ["clinical", "statistical"],
      tags: ["VPC p5–p95", "Custom Titles", "Ref Line Y=20"],
      desc: "Visual Predictive Check showing observed median + scatter vs. simulated p5–p95 band, live-configured via the new Step 1 Axis & Reference Lines card (custom titles, EC50 Target line, Font Scale 1.2).",
      wells: "X=time_hr · Y=obs_conc · Y2=sim_conc",
      rcode: "vpc::vpc(sim = sim_df, obs = obs_df)"
    },
    {
      id: "v6_heor_ce_plane",
      title: "HEOR Cost-Effectiveness Plane",
      dataset: "v6_heor_ceac · ICER $44k",
      img: "assets/screenshots/v6_p56_heor_ceac.png",
      categories: ["clinical", "statistical"],
      tags: ["95% Ellipse", "WTP $50k", "NMB $2.2k"],
      desc: "Four-quadrant incremental ΔQALY vs. ΔCost scatter with 95% confidence ellipse, dashed WTP threshold slope, haloed quadrant labels, centroid diamond, and ICER/NMB summary badge.",
      wells: "X=delta_qaly · Y=delta_cost · Color=strategy",
      rcode: "BCEA::ceplane.plot(bcea_obj, wtp = 50000)"
    },
    {
      id: "v6_heor_ceac",
      title: "HEOR CEAC Acceptability Curve",
      dataset: "v6_heor_ceac · P(CE)=62.5%",
      img: "assets/screenshots/v6_p56_ceac_curve.png",
      categories: ["clinical", "statistical"],
      tags: ["CEAC", "WTP $50k", "n=200"],
      desc: "Cost-Effectiveness Acceptability Curve computing probability of cost-effectiveness across WTP thresholds with active $50k marker (P(CE) = 62.5%, n=200).",
      wells: "X=delta_qaly · Y=delta_cost · Color=strategy (Mode: CEAC)",
      rcode: "BCEA::ceac.plot(bcea_obj)"
    },
    {
      id: "v6_candlestick_bollinger",
      title: "Candlestick, Bollinger & RSI-14",
      dataset: "v6_candlestick_bb · 60 bars",
      img: "assets/screenshots/v6_p57_candlestick_bollinger.png",
      categories: ["finance"],
      tags: ["BB(20, 2)", "RSI-14", "Dual-Panel"],
      desc: "Financial OHLC candlestick chart with shaded Bollinger Bands (20, 2), SMA, RSI-14 sub-panel (30/70 bounds), and unclipped summary readout (+14.1%).",
      wells: "X=bar_idx · Y=close_price · Y2=open_price",
      rcode: "quantmod::chartSeries(x, TA = 'addBBands();addRSI()')"
    },
    {
      id: "v6_bullet_kpi",
      title: "Stephen Few Bullet Chart",
      dataset: "v6_bullet_kpi · 6 KPIs",
      img: "assets/screenshots/v6_p58_bullet_vintage.png",
      categories: ["finance", "analytics"],
      tags: ["3-Band Ranges", "Target Ticks", "Dual-Encoded"],
      desc: "Executive bullet chart with 3-band qualitative backgrounds, vertical target markers, and dual-encoded shape + color variance pills (▲ Good 5 · ● Sat 1 · ▼ Poor 0).",
      wells: "X=kpi_name · Y=actual_val · Y2=target_val",
      rcode: "plotly::plot_ly(type = 'indicator', mode = 'number+gauge+delta')"
    },
    {
      id: "v6_process_mining_dfg",
      title: "Process Mining DFG (Variants)",
      dataset: "v6_process_dfg · 3 variants",
      img: "assets/screenshots/v6_p59_process_mining_dfg.png",
      categories: ["reliability", "network"],
      tags: ["Happy Path 58%", "Rework Loop", "8N / 8E"],
      desc: "Directly-Follows Graph auto-discovering process variants from event logs, highlighting the dominant happy path (58%) and dashed rework loop back to Validate.",
      wells: "X=case_id · Y=ts_hours · Color=activity",
      rcode: "bupaR::process_map(eventlog)"
    },
    {
      id: "v6_oee_waterfall",
      title: "OEE Loss Waterfall (85% Target)",
      dataset: "v6_oee_waterfall · OEE 77.8%",
      img: "assets/screenshots/v6_p60_ishikawa_oee_rul.png",
      categories: ["reliability"],
      tags: ["Availability", "Performance", "Quality"],
      desc: "Six Sigma Overall Equipment Effectiveness bridge decomposing 100% Ideal into Availability (-8.5%), Performance (-10.8%), Quality (-2.9%) → OEE 77.8% vs. 85% benchmark.",
      wells: "X=metric · Y=pct",
      rcode: "ggplot(oee, aes(metric, pct)) + geom_rect()"
    },
    {
      id: "v6_phylo_rect",
      title: "Phylogenetic Tree (Rectangular)",
      dataset: "v6_phylo_tree · 8 leaves",
      img: "assets/screenshots/v6_p61_phylo_tree.png",
      categories: ["omics"],
      tags: ["ggtree", "Scale Bar 0.2", "Branch Lengths"],
      desc: "Rectangular phylogram with exact branch-length geometry and 0.2 substitution scale bar across Archaea, Bacteria, and Eukarya.",
      wells: "X=parent · Y=branch_len · Color=clade · Repel Label=child",
      rcode: "ggtree::ggtree(tree) + ggtree::geom_tiplab()"
    },
    {
      id: "v6_phylo_radial",
      title: "Phylogenetic Tree (Radial / Circular)",
      dataset: "v6_phylo_tree · Branch Depth 1, Hops 4",
      img: "assets/screenshots/v6_p61_phylo_radial.png",
      categories: ["omics"],
      tags: ["Circular Tree", "Full Taxa", "ggtree"],
      desc: "360° circular phylogram with Branch Depth / Hops header badge and untruncated rotated taxon names around the outer perimeter.",
      wells: "X=parent · Y=branch_len · Color=clade · Repel Label=child (Radial)",
      rcode: "ggtree::ggtree(tree, layout = 'circular') + ggtree::geom_tiplab()"
    },
    {
      id: "v6_scrna_dotplot",
      title: "scRNA-seq Marker DotPlot",
      dataset: "v6_scrna_dotplot · 8 genes × 6 clusters",
      img: "assets/screenshots/v6_p62_scrna_dotplot.png",
      categories: ["omics", "clinical"],
      tags: ["Seurat / Scanpy", "Z-Score Viridis", "% Expr Size"],
      desc: "Canonical immune marker dotplot mapping expression Z-score to viridis color and % expressing cells to dot area (MS4A1, IL7R, CD8A, FCER1A, LYZ, GNLY/NKG7).",
      wells: "X=cluster · Y=mean_expr · Y2=pct_expr · Color=gene",
      rcode: "Seurat::DotPlot(pbmc, features = markers)"
    },
    {
      id: "v6_scrna_selected",
      title: "scRNA-seq DotPlot (Click Selection)",
      dataset: "v6_scrna_dotplot · MS4A1 / B Cells",
      img: "assets/screenshots/v6_p62_scrna_tooltip.png",
      categories: ["omics", "clinical"],
      tags: ["Interactive", "Cross-Filter", "Highlight Ring"],
      desc: "Live Power BI click-selection highlight on MS4A1 in B Cells showing crisp active ring stroke and automatic dimming of non-selected gene/cluster marks.",
      wells: "X=cluster · Y=mean_expr · Y2=pct_expr · Color=gene",
      rcode: "# Interactive Power BI selection state"
    },
    {
      id: "v6_calendar_policy",
      title: "Calendar Heatmap (Policy v6)",
      dataset: "v6_calendar_policy · 365 days",
      img: "assets/screenshots/v6_p63_calendar_policy.png",
      categories: ["network", "analytics"],
      tags: ["53×7 Grid", "Viridis", "Seasonality"],
      desc: "Full-year 2025 daily calendar heatmap (Active Days: 365 · Total: 15,715.9) revealing weekend dips and summer peak with zero network calls.",
      wells: "X=iso_date · Y=daily_index",
      rcode: "ggplot(cal, aes(week, wday, fill = daily_index)) + geom_tile()"
    },
    {
      id: "v6_hex_eu27",
      title: "Offline Hex-Tile Cartogram (EU-27)",
      dataset: "v6_hex_eu27 · 27/27 matched",
      img: "assets/screenshots/v6_p64_hex_eu27.png",
      categories: ["network", "analytics"],
      tags: ["Auto-Detect", "EU-27 27/27", "Zero Map API"],
      desc: "Zero-click auto-detection switching to EU-27 Member States hex cartogram (27/27 matched, IE → CY/MT) with viridis fill and auto-contrast country labels.",
      wells: "X=country_code · Y=score (Map Preset: Auto-Detect)",
      rcode: "geofacet::facet_geo(~country_code, grid = 'eu_grid1')"
    },
    {
      id: "v7_p00_landing_picker",
      title: "Quick Preset Browser (70)",
      dataset: "unbound · in-canvas UX",
      img: "assets/screenshots/v7_p00_landing_picker.png",
      categories: ["analytics"],
      tags: ["v6.1 UX", "Search", "1-Click Switch"],
      desc: "Safe-DOM in-canvas preset browser across all 70 presets and 11 domains with instant search, domain filter pills, and 1-click host.persistProperties switching.",
      wells: "Empty visual Drop Zone (click any preset tile to apply)",
      rcode: "# Native Power BI visual switcher (no R script required)"
    },
    {
      id: "v7_ux_theme_colors",
      title: "Report Theme + Dynamic Data Colors",
      dataset: "v7_bump_langs · v6.1 UX",
      img: "assets/screenshots/v7_ux_theme_colors.png",
      categories: ["analytics", "survey_econ"],
      tags: ["powerbi_theme", "Series Overrides", "v6.1 UX"],
      desc: "Live powerbi_theme palette pulled from host.colorPalette with dynamic Data Colors (Series Overrides) per distinct bound category.",
      wells: "Palette = Power BI Report Theme · Data Colors (Series 1..8)",
      rcode: "theme_powerbi() + scale_color_manual(values = theme_colors)"
    },
    {
      id: "v7_p65_likert",
      title: "Likert Diverging Stacked Bar",
      dataset: "v7_likert_survey · 8 items",
      img: "assets/screenshots/v7_p65_likert.png",
      categories: ["survey_econ", "analytics"],
      tags: ["Survey", "Diverging", "Net Score"],
      desc: "Centered diverging stacked Likert bar chart splitting Neutral across 0% with full untruncated response legend, full survey item labels, and Net (+75%..+28%) column.",
      wells: "X=item · Y=resp_count · Color=response",
      rcode: "HH::likert(item ~ ., data = survey, positive.order = TRUE)"
    },
    {
      id: "v7_p66_bump",
      title: "Bump Rank Chart",
      dataset: "v7_bump_langs · 6 series",
      img: "assets/screenshots/v7_p66_bump.png",
      categories: ["survey_econ", "analytics"],
      tags: ["Rank Trajectory", "ggbump", "Series"],
      desc: "Smooth spline rank trajectory chart with bold endpoint badges and live cross-filtering across 6 programming language rankings.",
      wells: "X=period · Y=rank · Color=series",
      rcode: "ggplot(df, aes(period, rank, color = series)) + ggbump::geom_bump()"
    },
    {
      id: "v7_p67_event_study_did",
      title: "Event Study / Difference-in-Differences",
      dataset: "v7_event_study_did",
      img: "assets/screenshots/v7_p67_event_study_did.png",
      categories: ["survey_econ", "statistical"],
      tags: ["DiD", "Pre-Trend Wald", "ATT"],
      desc: "Dynamic DiD event study plot relative to treatment period t=0 with 95% CIs, Pre-trend Wald test badge (p = 0.9805 Parallel ✓), and Post ATT estimate.",
      wells: "X=rel_time · Y=estimate · Y2=se",
      rcode: "fixest::iplot(feols(y ~ i(rel_time, ref = -1) | id + t, data = df))"
    },
    {
      id: "v7_p68_coef_multimodel",
      title: "Multi-Model Coefficient Plot",
      dataset: "v7_coef_models",
      img: "assets/screenshots/v7_p68_coef_multimodel.png",
      categories: ["survey_econ", "statistical"],
      tags: ["dwplot", "90%/95% CI", "Multi-Model"],
      desc: "Dodged dot-whisker comparison across regression specifications with dual 90%/95% CI bars and filled vs. hollow significance encoding.",
      wells: "X=term · Y=estimate · Y2=se · Color=model",
      rcode: "modelsummary::modelplot(list(M1 = m1, M2 = m2, M3 = m3))"
    },
    {
      id: "v7_p69_mmm_saturation",
      title: "MMM Hill Saturation Curves",
      dataset: "v7_mmm_saturation · 4 channels",
      img: "assets/screenshots/v7_p69_mmm_saturation.png",
      categories: ["survey_econ", "finance"],
      tags: ["Hill Curve", "mROI", "Adstock"],
      desc: "Marketing Mix Modeling diminishing-returns Hill saturation curves fitted per channel with R², marginal ROI (mROI) legend, and current-spend diamond markers.",
      wells: "X=spend_k · Y=incremental_rev_k · Color=channel",
      rcode: "Robyn::robyn_outputs(InputCollect, OutputCollect) # Response Curves"
    },
    {
      id: "v7_p70_parallel_coords",
      title: "Parallel Coordinates",
      dataset: "v7_parallel_penguins · 4D",
      img: "assets/screenshots/v7_p70_parallel_coords.png",
      categories: ["analytics", "distributions"],
      tags: ["Multivariate", "Median Lines", "Halos"],
      desc: "4-dimensional Palmer Penguins parallel coordinates with species-colored polylines, bold group medians, and haloed min/max tick labels for effortless legibility.",
      wells: "X=dimension · Y=measure_val · Color=species · Label=penguin_id",
      rcode: "GGally::ggparcoord(penguins, columns = 3:6, groupColumn = 'species')"
    },
    {
      id: "v7_p71_passing_bablok",
      title: "Passing-Bablok Method Comparison",
      dataset: "v7_method_comp_pb",
      img: "assets/screenshots/v7_p71_passing_bablok.png",
      categories: ["clinical", "statistical"],
      tags: ["Non-Parametric", "Cusum Test", "IVD / Lab"],
      desc: "Non-parametric Passing-Bablok regression (y = 1.071x - 0.236) with 95% CI slope/intercept ribbon, identity line, and Cusum linearity p = 0.5860.",
      wells: "X=ref_method · Y=test_method",
      rcode: "mcr::mcreg(ref, test, method.reg = 'PaBa')"
    },
    {
      id: "v7_p71_deming",
      title: "Deming Orthogonal Regression",
      dataset: "v7_method_comp_pb · λ=1",
      img: "assets/screenshots/v7_p71_deming.png",
      categories: ["clinical", "statistical"],
      tags: ["Deming λ=1", "Orthogonal", "IVD / Lab"],
      desc: "Secondary mode toggling method_comparison_pb to orthogonal Deming regression (y = 1.06x - 0.142, Cusum p = 0.6938) accounting for error in both assays.",
      wells: "X=ref_method · Y=test_method (Method: Deming Regression)",
      rcode: "mcr::mcreg(ref, test, method.reg = 'Deming', error.ratio = 1)"
    },
    {
      id: "v7_p72_bivariate_hex",
      title: "Bivariate Choropleth Hex Map",
      dataset: "v7_bivariate_us · 51 states",
      img: "assets/screenshots/v7_p72_bivariate_hex.png",
      categories: ["network", "analytics"],
      tags: ["3×3 Matrix", "US Hex", "Zero Map API"],
      desc: "Offline 51-state US hex grid shaded by a 3×3 teal-plum bivariate tertile matrix with enlarged, legible cell-count legend.",
      wells: "X=state · Y=median_income_k · Y2=renewable_pct",
      rcode: "biscale::bi_class(df, x = income, y = renewable, style = 'quantile')"
    },
    {
      id: "v7_p73_taylor_diagram",
      title: "Taylor Skill Diagram",
      dataset: "v7_taylor_cmip6 · 6 models",
      img: "assets/screenshots/v7_p73_taylor_diagram.png",
      categories: ["mlops", "statistical"],
      tags: ["CMIP6", "RMSD Arcs", "ggrepel-ts"],
      desc: "Polar Taylor diagram evaluating 6 CMIP6 climate models via correlation, centered RMSD arcs, standard deviation, ★ reference marker, and repelled labels.",
      wells: "X=observed_anom · Y=predicted_anom · Label=model",
      rcode: "plotrix::taylor.diagram(ref, model)"
    },
    {
      id: "v7_p74_lm_diagnostics",
      title: "4-Panel Linear Regression Diagnostics",
      dataset: "v7_lm_diagnostics_mtcars",
      img: "assets/screenshots/v7_p74_lm_diagnostics.png",
      categories: ["statistical", "repel"],
      tags: ["plot(lm)", "Cook's D", "ggrepel-ts"],
      desc: "Classic R 2×2 diagnostic suite (Residuals vs Fitted, Normal Q-Q, Scale-Location, Residuals vs Leverage + Cook's D) with 2-decimal ticks and ggrepel-ts influential labels.",
      wells: "X=wt_1000lbs · Y=mpg · Label=car_model",
      rcode: "par(mfrow = c(2, 2)); plot(lm(mpg ~ wt, data = mtcars))"
    },
    {
      id: "v8_ux_guide_drawer",
      title: "? Field-Mapping & Quick-Switch Drawer",
      dataset: "v7_lm_diagnostics_mtcars · v7.1 UX",
      img: "assets/screenshots/v8_ux_guide_drawer.png",
      categories: ["analytics"],
      tags: ["v7.1 UX", "Field Guide", "Quick Switch"],
      desc: "In-canvas ? drawer on bound visuals showing live role checkmarks (✓ X, ✓ Y, ✓ Label), preset tips, and a searchable 80-preset quick switcher (fixed flex sizing in v8.0.1).",
      wells: "Available on any bound visual >= 360×240 px",
      rcode: "# Native Power BI in-canvas helper (zero R code)"
    },
    {
      id: "v8_ux_annotations_sort",
      title: "Data-Bound Callout Annotations & Data Labels",
      dataset: "v8_macc_decarb · v7.1 UX",
      img: "assets/screenshots/v8_ux_annotations_sort.png",
      categories: ["esg_hr", "repel"],
      tags: ["v7.1 UX", "annotationsJson", "ggrepel-ts"],
      desc: "Collision-free ggrepel-ts callout annotation ('Net-Zero Tipping Point') plus bar cost data labels via annotationsJson — works without requiring refLineX/refLineY (fixed in v8.0.1).",
      wells: "Axis & Reference Lines → Show Data Labels + Callout Annotations JSON",
      rcode: "annotate('text', x = 150, y = 8, label = 'Net-Zero Tipping Point')"
    },
    {
      id: "v8_p75_macc",
      title: "Marginal Abatement Cost Curve (MACC)",
      dataset: "v8_macc_decarb · 9 levers",
      img: "assets/screenshots/v8_p75_macc.png",
      categories: ["esg_hr", "repel"],
      tags: ["ESG & Energy", "Decarbonization", "Carbon Price"],
      desc: "Variable-width decarbonization abatement curve sorted by $/tCO₂e with negative-cost savings, dashed $50/t carbon price breakeven, repelled labels, and summary KPI pill.",
      wells: "X=measure · Y=abatement_kt · Y2=cost_usd_per_t · Color=category",
      rcode: "ggplot(macc, aes(xmin=x0, xmax=x1, ymin=0, ymax=cost, fill=cat)) + geom_rect()"
    },
    {
      id: "v8_p76_energy_sankey",
      title: "Energy / Carbon Sankey Balance",
      dataset: "v8_energy_sankey · 4 stages",
      img: "assets/screenshots/v8_p76_energy_sankey.png",
      categories: ["esg_hr", "network"],
      tags: ["ESG & Energy", "Loss Tracking", "Eff: 69.5%"],
      desc: "Multi-stage topological Sankey flow balance separating useful customer output (695 MWh) from dashed orange Heat Loss (305 MWh) for true useful efficiency (Eff: 69.5%).",
      wells: "X=source_node · Y=mwh_flow · Color=target_node",
      rcode: "networkD3::sankeyNetwork(Links = links, Nodes = nodes)"
    },
    {
      id: "v8_p77_load_carpet",
      title: "Diurnal Grid Load Carpet Heatmap",
      dataset: "v8_grid_load_hourly · 28×24",
      img: "assets/screenshots/v8_p77_load_carpet.png",
      categories: ["esg_hr", "analytics"],
      tags: ["ESG & Energy", "Day × Hour", "Viridis"],
      desc: "Day × Hour electricity demand carpet heatmap (Peak: 584.1 MW · Mean: 385 · Base95: 265.3 · LF: 65.9%) with grid-aligned KPI pill clear of the colorbar top tick.",
      wells: "X=day_label · Y=load_mw · Y2=hour_of_day",
      rcode: "ggplot(load, aes(day, hour, fill = mw)) + geom_tile() + scale_fill_viridis_c()"
    },
    {
      id: "v8_p77_load_duration",
      title: "Load Duration Curve (Secondary Mode)",
      dataset: "v8_grid_load_hourly · LDC",
      img: "assets/screenshots/v8_p77_load_duration.png",
      categories: ["esg_hr", "statistical"],
      tags: ["ESG & Energy", "Peak P05", "Baseload P95"],
      desc: "Sorted % exceedance load duration curve with shaded demand area, right-aligned Peak P05 (540.6 MW), and Baseload P95 (265.3 MW) reference thresholds.",
      wells: "X=day_label · Y=load_mw · Y2=hour_of_day (Mode: Load Duration Curve)",
      rcode: "ggplot(ldc, aes(pct_exceed, load_mw)) + geom_area() + geom_line()"
    },
    {
      id: "v8_p78_hr_nine_box",
      title: "HR 9-Box Talent Grid",
      dataset: "v8_hr_nine_box · 60 staff",
      img: "assets/screenshots/v8_p78_hr_nine_box.png",
      categories: ["esg_hr", "analytics"],
      tags: ["HR", "9-Box Grid", "Legend Pill"],
      desc: "3×3 Performance × Potential talent matrix with seeded non-overlapping jitter, department legend pill, highlighted Top Talent cell (6, 10%), and cell headcounts.",
      wells: "X=perf_score · Y=potential_score · Color=department · Y2/Label=employee_id",
      rcode: "ggplot(hr, aes(perf, pot, color = dept)) + geom_jitter()"
    },
    {
      id: "v8_p79_pay_equity",
      title: "Pay-Equity & Compa-Ratio Band",
      dataset: "v8_pay_equity · 2 cohorts",
      img: "assets/screenshots/v8_p79_pay_equity.png",
      categories: ["esg_hr", "statistical"],
      tags: ["HR", "OLS Band", "Gap Test"],
      desc: "OLS market trend with shaded 85%–115% compa-ratio band, 6 highlighted out-of-band outliers, and cohort gap significance (R²=0.86 | Max Gap: 7% p<0.001).",
      wells: "X=job_grade · Y=annual_pay_usd · Color=cohort · Y2/Label=staff_id",
      rcode: "lm(pay ~ grade + cohort, data = hr) + geom_ribbon(±15%)"
    },
    {
      id: "v8_p80_abc_xyz",
      title: "Supply Chain ABC-XYZ Matrix",
      dataset: "v8_supply_abc_xyz · 40 SKUs",
      img: "assets/screenshots/v8_p80_abc_xyz.png",
      categories: ["esg_hr", "reliability"],
      tags: ["Supply Chain", "Pareto × CV", "Policy Matrix"],
      desc: "3×3 value-Pareto (ABC) × demand-volatility CV (XYZ) SKU segmentation grid highlighting high-review AZ alerts, revenue shares, and stocking policy tips.",
      wells: "X=sku_id · Y=annual_value_usd · Y2=demand_cv · Color=category",
      rcode: "# ABC cumulative share × CV demand variability matrix"
    },
    {
      id: "v8_p81_edish_hys_law",
      title: "FDA eDISH / Hy's Law (DILI Safety)",
      dataset: "v8_edish_dili · 90 subjects",
      img: "assets/screenshots/v8_p81_edish_hys_law.png",
      categories: ["clinical", "repel"],
      tags: ["FDA Safety", "Log-Log", "ggrepel-ts"],
      desc: "Log-log peak ALT/ULN vs TBL/ULN drug-induced liver injury screen with 3×/2× ULN thresholds, Hy's Law quadrant alert (2, 2.2%), and auto-repelled subject IDs via y2Label.",
      wells: "X=alt_x_uln · Y=tbl_x_uln · Color=treatment_arm · Y2/Label=subject_id",
      rcode: "ggplot(dili, aes(alt_uln, tbl_uln, color=arm)) + scale_x_log10() + scale_y_log10()"
    },
    {
      id: "v8_p82_epi_curve_rt",
      title: "Epi Curve + Instantaneous Rt (Cori 2013)",
      dataset: "v8_epi_curve_rt · 45 days",
      img: "assets/screenshots/v8_p82_epi_curve_rt.png",
      categories: ["clinical", "statistical"],
      tags: ["EpiEstim", "95% CrI", "Dual-Panel"],
      desc: "Dual-panel outbreak surveillance pairing daily incidence bars (Peak: 118) with Cori (2013) 7-day sliding-window Rt & 95% Bayesian CrI ribbon against Rt = 1.0.",
      wells: "X=epi_date · Y=daily_cases",
      rcode: "EpiEstim::estimate_R(incid, method = 'parametric_si')"
    },
    {
      id: "v8_p83_splom_pairs",
      title: "Scatterplot Matrix (SPLOM / ggpairs)",
      dataset: "v8_splom_iris · 4×4 matrix",
      img: "assets/screenshots/v8_p83_splom_pairs.png",
      categories: ["analytics", "statistical"],
      tags: ["ggpairs", "Diag KDE", "Corr Stars"],
      desc: "Full 4×4 Iris pairs matrix with diagonal per-species KDE curves, upper signed Pearson r tiles with significance stars, lower scatter + OLS, and 1-click y2Label binding.",
      wells: "X=feature_name · Y=feature_val · Color=species · Y2/Label=flower_id",
      rcode: "GGally::ggpairs(iris, columns = 1:4, aes(color = Species))"
    },
    {
      id: "v8_p84_bode",
      title: "Bode Frequency Response Plot",
      dataset: "v8_bode_rlc_filter · 2 loops",
      img: "assets/screenshots/v8_p84_bode.png",
      categories: ["reliability", "statistical"],
      tags: ["Control Systems", "PM / GM", "Log Freq"],
      desc: "Stacked log-frequency Magnitude (dB) and Phase (°) Bode plot with 0 dB / -180° crossover dots, full controller legend names, and PM: 27.3° | GM: 6.1 dB | STABLE badge.",
      wells: "X=freq_rad_s · Y=mag_db · Y2=phase_deg · Color=controller",
      rcode: "control::bode(sys) # Magnitude (dB) & Phase (deg)"
    },
    {
      id: "v8_p84_nyquist",
      title: "Nyquist Complex Plane (Secondary Mode)",
      dataset: "v8_bode_rlc_filter · Nyquist",
      img: "assets/screenshots/v8_p84_nyquist.png",
      categories: ["reliability", "statistical"],
      tags: ["Control Systems", "Unit Circle", "(-1, 0j)"],
      desc: "Equal-aspect complex-plane Nyquist contour with dashed unit circle, red (-1, 0j) critical point marker, multi-controller curves, and stability margin pill.",
      wells: "X=freq_rad_s · Y=mag_db · Y2=phase_deg · Color=controller (Mode: Nyquist)",
      rcode: "control::nyquist(sys) # Equal-aspect Re(G) vs Im(G)"
    },
    {
      id: "v9_ux_wide_unpivot",
      title: "Wide-Table Auto-Unpivot (SPLOM)",
      dataset: "v9_wide_sensors · 90 rows",
      img: "assets/screenshots/v9_ux_wide_unpivot.png",
      categories: ["analytics", "statistical"],
      tags: ["Wide-Table UX", "Zero Unpivot", "ggpairs"],
      desc: "Drop multiple raw numeric columns directly into the new Features / Values (Wide) role — zero Power Query unpivot required — to render a live 2×2 SPLOM (r = -0.54***, n = 90) with bimodal & Gaussian KDEs.",
      wells: "Features (Wide)=PetalLength, SepalWidth · Color=Species",
      rcode: "GGally::ggpairs(iris, columns = c('Petal.Length','Sepal.Width'))"
    },
    {
      id: "v9_p85_multi_axis_strip",
      title: "Multi-Axis Telemetry Strip Chart",
      dataset: "v9_wide_sensors · 4 sensors",
      img: "assets/screenshots/v9_p85_multi_axis_strip.png",
      categories: ["reliability", "canvas2d"],
      tags: ["Engineering", "LTTB", "Wide-Table"],
      desc: "Four raw wide SCADA/sensor columns stacked on a shared time axis with staggered color-coded independent Y-axes, zero label overlap, and LTTB downsampling support.",
      wells: "X=Time_Idx · Features (Wide)=Flow_Lpm, Pressure_Bar, Speed_RPM, Temp_C",
      rcode: "ggplot(sensors) + facet_grid(sensor ~ ., scales = 'free_y') + geom_line()"
    },
    {
      id: "v9_p86_smith_chart",
      title: "RF Smith Chart (Z₀ = 50Ω)",
      dataset: "v9_rf_smith · 2 sweeps",
      img: "assets/screenshots/v9_p86_smith_chart.png",
      categories: ["reliability", "repel"],
      tags: ["RF / Microwave", "VSWR Rings", "ggrepel-ts"],
      desc: "Normalized impedance Smith Chart with haloed VSWR 1.5/2/3 circles, 2 sweeps (Patch_Antenna, PI_Matched) via smart 1-click y2Label swap, ggrepel-ts frequency labels, and Min VSWR = 1 / Best RL = 120 dB badge.",
      wells: "X=R_ohm · Y=X_ohm · Y2/Color=Sweep · Label=Freq_GHz",
      rcode: "# Complex Γ = (Z - Z0) / (Z + Z0) mapped onto unit circle"
    },
    {
      id: "v9_p87_od_flow_map",
      title: "Origin–Destination Flow Map (Offline)",
      dataset: "v9_od_flows · 22 routes",
      img: "assets/screenshots/v9_p87_od_flow_map.png",
      categories: ["network", "esg_hr"],
      tags: ["Geo / Logistics", "Zero Network", "Air & Sea"],
      desc: "100% offline world continent outlines with 22 curved bidirectional Air/Sea arcs, directional arrowheads, 21 volume-sized hubs, collision-free IATA labels, and 10,440 total flow.",
      wells: "X=Origin · Y=Volume · Color=Dest · Size=Hub_Weight · Y2=Mode",
      rcode: "# Great-circle / quadratic Bezier OD flow arcs over Natural Earth"
    },
    {
      id: "v9_p88_doe_half_normal",
      title: "DOE Half-Normal Effects (Lenth PSE)",
      dataset: "v9_doe_effects · 15 effects",
      img: "assets/screenshots/v9_p88_doe_half_normal.png",
      categories: ["spc", "repel"],
      tags: ["DOE / Six Sigma", "Lenth ME/SME", "ggrepel-ts"],
      desc: "Fractional factorial Half-Normal effects plot with Lenth PSE = 1.05, ME = 2.7, SME = 5.48 thresholds, active red diamond markers (4/15 active), and zero-overlap repelled effect labels.",
      wells: "X=Effect_Label · Y=Effect_Estimate",
      rcode: "BsMD::LenthPlot(fit) # PSE, ME, and SME active-effect lines"
    },
    {
      id: "v9_p88_doe_rsm_contour",
      title: "RSM Response Surface Contour",
      dataset: "v9_doe_rsm · CCD grid",
      img: "assets/screenshots/v9_p88_doe_rsm_contour.png",
      categories: ["spc", "statistical"],
      tags: ["RSM / CCD", "Viridis Surface", "Optimum"],
      desc: "Filled viridis quadratic response surface contour (47 → 92.3) fitted over Central Composite Design points with haloed MAXIMUM (92.3) at (173.4, 2.4), R² = 0.997, and RMSE = 0.32.",
      wells: "X=Temp_C · Y=Yield_Pct · Y2=Pressure_Bar",
      rcode: "rsm::contour.lm(rsm_fit, ~ x1 + x2, image = TRUE)"
    }
  ];

  const grid = document.getElementById("gallery-grid");
  const filterBtns = Array.from(document.querySelectorAll(".filter-btn"));
  const lightbox = document.getElementById("lightbox");
  const lbImg = document.getElementById("lb-img");
  const lbTitle = document.getElementById("lb-title");
  const lbDataset = document.getElementById("lb-dataset");
  const lbDesc = document.getElementById("lb-desc");
  const lbWells = document.getElementById("lb-wells");
  const lbRcode = document.getElementById("lb-rcode");
  const themeToggle = document.getElementById("theme-toggle");

  function openLightbox(item) {
    lbImg.src = item.img;
    lbImg.alt = item.title;
    lbTitle.textContent = item.title;
    lbDataset.textContent = item.dataset;
    lbDesc.textContent = item.desc;
    lbWells.textContent = item.wells;
    lbRcode.textContent = item.rcode;
    lightbox.hidden = false;
    document.body.style.overflow = "hidden";
  }

  function closeLightbox() {
    lightbox.hidden = true;
    document.body.style.overflow = "";
  }

  function renderGallery(filter) {
    while (grid.firstChild) {
      grid.removeChild(grid.firstChild);
    }
    const items = filter === "all"
      ? CHARTS
      : CHARTS.filter((c) => c.categories.includes(filter));

    for (const item of items) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "chart-card";
      btn.setAttribute("aria-label", `Inspect ${item.title}`);

      const img = document.createElement("img");
      img.className = "chart-thumb";
      img.src = item.img;
      img.alt = item.title;
      img.loading = "lazy";

      const body = document.createElement("div");
      body.className = "chart-body";

      const head = document.createElement("div");
      head.className = "chart-head";

      const h3 = document.createElement("h3");
      h3.textContent = item.title;

      const badge = document.createElement("span");
      badge.className = "badge";
      badge.textContent = item.dataset.split(" · ")[0];

      head.appendChild(h3);
      head.appendChild(badge);

      const desc = document.createElement("p");
      desc.textContent = item.desc;

      const tags = document.createElement("div");
      tags.className = "chart-tags";
      for (const t of item.tags) {
        const span = document.createElement("span");
        span.className = "tag";
        span.textContent = t;
        tags.appendChild(span);
      }

      body.appendChild(head);
      body.appendChild(desc);
      body.appendChild(tags);
      btn.appendChild(img);
      btn.appendChild(body);
      btn.addEventListener("click", () => openLightbox(item));
      grid.appendChild(btn);
    }
  }

  for (const btn of filterBtns) {
    btn.addEventListener("click", () => {
      for (const b of filterBtns) b.classList.remove("active");
      btn.classList.add("active");
      renderGallery(btn.dataset.filter || "all");
    });
  }

  lightbox.addEventListener("click", (evt) => {
    const target = evt.target;
    if (target instanceof HTMLElement && target.dataset.close === "true") {
      closeLightbox();
    }
  });

  document.addEventListener("keydown", (evt) => {
    if (evt.key === "Escape" && !lightbox.hidden) {
      closeLightbox();
    }
  });

  const savedTheme = localStorage.getItem("ggbi-theme");
  if (savedTheme === "dark" || savedTheme === "light") {
    document.documentElement.setAttribute("data-theme", savedTheme);
  }
  themeToggle.addEventListener("click", () => {
    const current = document.documentElement.getAttribute("data-theme");
    const next = current === "dark" ? "light" : "dark";
    document.documentElement.setAttribute("data-theme", next);
    localStorage.setItem("ggbi-theme", next);
  });

  renderGallery("all");
})();
