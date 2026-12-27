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
