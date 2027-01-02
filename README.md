# ggBI Studio

**Pure TypeScript Grammar-of-Graphics & `ggrepel-ts` Power BI Custom Visual Suite**  
Built for the **May 2027 Microsoft Power BI R & Python Visuals Retirement** — zero R, zero Python, zero network calls (`privileges: []`).

[![Release](https://img.shields.io/github/v/release/lauyeehow1986-hub/ggbi?color=0072B2)](https://github.com/lauyeehow1986-hub/ggbi/releases/tag/v9.0.1)
[![License: MIT](https://img.shields.io/badge/License-MIT-009E73.svg)](LICENSE)
[![Power BI API](https://img.shields.io/badge/Power%20BI%20API-v5.11-F2C811?logo=powerbi&logoColor=000)](visuals/ggbi-studio/pbiviz.json)
[![Privileges](https://img.shields.io/badge/privileges-%5B%5D%20Zero%20Network-10b981)](CERTIFICATION_REPORT.md)
[![npm audit](https://img.shields.io/badge/npm%20audit-0%20vulnerabilities-10b981)](CERTIFICATION_REPORT.md)
[![Live Showcase](https://img.shields.io/badge/GitHub%20Pages-Live%20Showcase-0f172a)](https://lauyeehow1986-hub.github.io/ggbi/)

---

## Downloads (Release `v9.0.1` — 84-Preset Suite Across 13 Domains, Live-Verified 90/90 Pages)

- **Interactive Showcase & Gallery:** [https://lauyeehow1986-hub.github.io/ggbi/](https://lauyeehow1986-hub.github.io/ggbi/) *(105 live Power BI Desktop screenshots · [Privacy Policy](https://lauyeehow1986-hub.github.io/ggbi/privacy.html) · [EULA](https://lauyeehow1986-hub.github.io/ggbi/eula.html))*
- **Power BI Custom Visual (`.pbiviz` v9.0.1.0):** [Download `ggBIStudio...9.0.1.0.pbiviz`](https://github.com/lauyeehow1986-hub/ggbi/releases/tag/v9.0.1) *(425,659 B — SHA-256 `4DECD25AC80563EC462F92C327B5659835657C6739BB10E82D14A279E82A6650`; 100% Free MIT Community Edition; **84 presets across 13 domains** adding Multi-Axis Telemetry Strip, RF Smith Chart, Offline OD Flow Map, and DOE Half-Normal/RSM Contour; **Wide-Table Auto-Unpivot** via `Features / Values (Wide)`; **LTTB + Hybrid Canvas2D**; **84-preset R + Python PBIP Auto-Migrator**; **4 live `v9.0.1.0` polish fixes**; `apiVersion: 5.11.0`; 6 locales; audited with `pbiviz package --certification-audit`: **0 errors**, `"No external requests found in the visual."`)*
- **90-Page Demo & Stress-Test Workbook (`.pbix`):** [Download `ggBI_StressTest.pbix`](https://github.com/lauyeehow1986-hub/ggbi/releases/tag/v9.0.1) *(92 open-source/synthetic non-PHI tables preloaded, `1,966,384` B)*
- **AppSource Submission Guide:** [APPSOURCE_SUBMISSION_GUIDE.md](APPSOURCE_SUBMISSION_GUIDE.md) *(with `appsource-assets/logo-300x300.png` & 5× `1366×768` PNG screenshots)*

---

## Why `ggBI Studio`?

Microsoft announced on **November 9, 2026** that built-in Power BI R and Python visuals (and R-powered AppSource visuals) retire in **May 2027**. `ggBI Studio` replaces static 72-DPI R/`ggplot2` PNGs with a **100% pure TypeScript** Power BI visual (`pbiviz` v7 / API v5.10+):

- **Full Power BI Interactivity:** Cross-filtering (`ISelectionManager`), modern & report-page tooltips (`ITooltipService`), context menus, bookmarks, High Contrast mode, and keyboard navigation (`Tab`/`Enter`/`Space`).
- **CSP-Safe `ggrepel-ts` Label Engine:** Port of Slowikowski's force-directed repulsion + Hookean anchor spring + spatial hash grid + ray-AABB leader-line clipping + `maxOverlaps` pruning + deterministic Mulberry32 PRNG.
- **Hybrid SVG + Canvas2D Rendering:** Vector SVG for crisp PDF/PPTX exports; auto-switches to Canvas2D above `2,500` marks/cells with segmented `fetchMoreData` loading (default `10,000`, configurable up to `100,000`).
- **AppSource Certification Ready:** `privileges: []`, zero `eval`/`new Function`, zero `.innerHTML`/`.outerHTML`/`document.write()`, zero `Math.random()`, `IVisualEventService` rendering lifecycle, `eslint-plugin-powerbi-visuals` (0 errors / 0 warnings), and `0` npm vulnerabilities.

---

## Live Power BI Desktop Showcase (`v9.0.1`)

Every screenshot below was captured live inside **Power BI Desktop `v2.157.1354.0`** executing inside its CSP sandbox (`cvSandboxPack.html`):

| Volcano + LOESS + `ggrepel-ts` (3,000 genes) | Spiegelhalter Funnel (`φ=1.34 adj`) |
| :---: | :---: |
| ![Volcano plot with LOESS and 40 non-overlapping ggrepel-ts labels](docs/assets/screenshots/volcano_repel.png) | ![Spiegelhalter funnel plot with 95% and 99.8% limits and 54 repelled labels](docs/assets/screenshots/spiegelhalter_funnel.png) |

| Clustered Heatmap (`mtcars` SVG + Row Labels) | Clustered Heatmap (3,600 Cells Canvas2D) |
| :---: | :---: |
| ![mtcars Ward.D2 clustered heatmap with top and left dendrograms and right row labels](docs/assets/screenshots/mtcars_heatmap.png) | ![3600-cell block-structured Canvas2D heatmap with SVG dendrograms](docs/assets/screenshots/heatmap_3600_canvas2d.png) |

| Kaplan-Meier Survival + At-Risk Table | Forest Plot Meta-Analysis (Fixed & DL Random) |
| :---: | :---: |
| ![Kaplan-Meier survival curve with Greenwood CI ribbons, log-rank test, and At-Risk table](docs/assets/screenshots/kaplan_meier.png) | ![BCG meta-analysis forest plot with fixed and DerSimonian-Laird diamonds](docs/assets/screenshots/forest_plot.png) |

| Bland-Altman Agreement (`t`-based 95% CIs) | Slopegraph / Dumbbell (Gapminder 1952 → 2007) |
| :---: | :---: |
| ![Bland-Altman plot with bias and limits of agreement CI bands](docs/assets/screenshots/bland_altman.png) | ![Gapminder 20-country dumbbell slopegraph with full country names and delta labels](docs/assets/screenshots/slopegraph_gapminder.png) |

*Explore all **105 live screenshots** (covering all 84 presets across 13 domains, Wide-Table Auto-Unpivot, `v7.1` UX features, Canvas2D large-N benchmarks, and secondary modes) on the [GitHub Pages Gallery →](https://lauyeehow1986-hub.github.io/ggbi/)*

---

## All 84 Presets Across 13 Domains (`ggplot2` → `ggBI Studio`)

| # | Domain / Track | R / `ggplot2` Equivalent | Preset (`chartConfig.preset`) | Recommended Field Wells |
|---|---|---|---|---|
| 1 | Core | `geom_point` + `geom_smooth` + `ggrepel` | `scatter_repel` | `X`, `Y`, `Color`, `Size`, `Repel Label`, `Label Priority` |
| 2 | Core | `FunnelPlotR::funnel_plot` (Spiegelhalter 2005) | `funnel_spiegelhalter` | `Y` (Numerator), `Y2` (Denominator / Expected), `Color`, `Repel Label` |
| 3 | Core | `ggplot2` stepped conversion funnel | `funnel_conversion` | `X` (Stage), `Y` (Count), `Color` |
| 4 | Core | `ComplexHeatmap::Heatmap` / `pheatmap` | `heatmap_clustered` | `X` (Column), `Y` (Value), `Color` / `Repel Label` (Row) |
| 5 | Core | `ggdist::stat_halfeye` + boxplot + raindrops | `raincloud` | `X` (Group), `Y` (Value), `Color` |
| 6 | Core | `ggridges::geom_density_ridges` | `ridgeline` | `X` (Group), `Y` (Value), `Color` (Group) |
| 7 | Core | `geom_violin` + `ggbeeswarm::geom_sina` | `violin_beeswarm` | `X` (Group), `Y` (Value), `Color` |
| 8 | Core | `survival::survfit` + `survminer::ggsurvplot` | `kaplan_meier` | `X` (Time), `Y` (Event `0/1`), `Color` (Strata) *(bind ID to `Tooltips`)* |
| 9 | Core | `metafor` / `forestplot` / `ggforest` | `forest_plot` | `X` / `Repel Label` (Study), `Y` (Effect), `Y2` (SE) |
| 10 | Core | `blandr` / Bland-Altman & slopegraph | `bland_altman` | BA: `Y`, `Y2`, `Repel Label` *(leave `X` empty)* · Dumbbell: `X`, `Y`, `Y2`, `Color` |
| 11 | Clinical v3 | `ggpubr` / `ggsignif` / `rstatix` | `significance_brackets` | `X` (Group), `Y` (Value), `Color`, `Facet Column` |
| 12 | Clinical v3 | Oncology RECIST waterfall + swimmer | `oncology_waterfall_swimmer` | `Y` (% Change), `Y2` (Duration), `Color` (RECIST), `Repel Label` (ID), `Facet Column` (Event) |
| 13 | Clinical v3 | `pROC` / Fast DeLong ROC & PR | `roc_delong` | `X` (Score), `Y` (Outcome `0/1`), `Color` (Model) *(bind ID to `Tooltips`)* |
| 14 | Clinical v3 | `ComplexUpset` / Lex (2014) | `upset_plot` | `X` (Set), `Y` (Member `0/1`), `Repel Label` (Subject ID) |
| 15 | SPC v3 | `qicharts2` / `NHSRplotthedots` | `spc_control_suite` | `X` (Period), `Y` (Value/Num), `Y2` (Denom), `Facet Column` (Phase) |
| 16 | Analytics v3 | `ggcorrplot` clustered correlation | `corrplot_clustered` | `X` (Variable), `Y` (Value), `Color` (Obs ID) |
| 17 | Analytics v3 | `ml-pca` / `umap-js` Biplot + 95% ellipses | `pca_umap_biplot` | `X` (Feature), `Y` (Value), `Color` (Class), `Repel Label` (Sample ID) |
| 18 | Analytics v3 | `shapviz` SHAP Beeswarm & Waterfall | `shap_beeswarm` | `X` (Feature), `Y` (SHAP), `Color`/`Size` (Feature value), `Repel Label` (ID) |
| 19 | Analytics v3 | `ggalluvial` / `ggmosaic` | `alluvial_mosaic` | `X` (Stage 1), `Y` (Count), `Color` (Stage 2), `Facet Column` (Stage 3) |
| 20 | Analytics v3 | `d3-hexbin` / `d3-contour` | `hexbin_contour` | `X`, `Y`, `Y2` (optional tooltip group) |
| 21 | Clinical v4 | `cmprsk::cuminc` / `survRM2::rmst2` | `competing_risks_rmst` | `X` (Time), `Y` (Status `0/1/2`), `Color` (Arm) *(bind ID to `Tooltips`)* |
| 22 | Clinical v4 | `dcurves::dca` / TRIPOD+AI Calibration | `calibration_dca` | `X` (Pred prob `[0,1]`), `Y` (Outcome `0/1`), `Y2` (Row ID) |
| 23 | Clinical v4 | `drc::drm` 4PL / 5PL Dose-Response | `dose_response_4pl` | `X` (Conc `> 0`), `Y` (Response), `Color` (Compound) |
| 24 | Quality v4 | `SixSigma::ss.study.ca` / ISO 7870 | `process_capability` | `X` (Obs ID / Order), `Y` (Measurement) |
| 25 | Quality v4 | `MSQC::mult.chart` Hotelling T² & MEWMA | `multivariate_spc` | `X` (Variable), `Y` (Value), `Repel Label` (Obs ID) |
| 26 | Quality v4 | `SixSigma::ss.rr` Crossed Gage R&R ANOVA | `gage_rr_anova` | `X` (Part), `Y` (Measurement), `Y2` (Rep ID), `Color` (Operator) |
| 27 | Finance v5 | `PortfolioAnalytics` Efficient Frontier | `efficient_frontier` | `X` (Period), `Y` (Return), `Color` (Asset) |
| 28 | Finance v5 | `PerformanceAnalytics` Drawdown / VaR / CVaR | `drawdown_var` | `X` (Day / Date), `Y` (Return) |
| 29 | Finance v5 | `ChainLadder::MackChainLadder` | `loss_triangle` | `X` (Dev Lag), `Y` (Cum Paid), `Color` (Origin Year) |
| 30 | Finance v5 | `waterfalls::waterfall` IBCS Bridge | `ibcs_variance_bridge` | `X` (Step Label), `Y` (Amount), `Color` (Step Kind) |
| 31 | Finance v5 | `YieldCurve::Svensson` NSS Yield Curve | `yield_curve_nss` | `X` (Tenor), `Y` (Yield %) |
| 32 | Omics v5 | `qqman::manhattan` (Canvas2D + Q-Q) | `manhattan_qq` | `X` (Position), `Y` (p-value), `Color` (Chr), `Repel Label` (SNP ID) |
| 33 | Omics v5 | `ComplexHeatmap::oncoPrint` | `oncoprint_matrix` | `X` (Sample ID), `Color` (Alteration), `Repel Label` (Gene) |
| 34 | Omics v5 | `enrichplot::gseaplot2` GSEA & MA | `gsea_ma_plot` | `X` (Gene), `Y` (Rank Metric), `Color` (Hit flag) |
| 35 | Omics v5 | `circlize::chordDiagram` | `chord_circos` | `X` (Source), `Y` (Flow Value), `Color` (Target) |
| 36 | Reliability v5 | `WeibullR::wblr.fit` (B10/B50/MTTF) | `weibull_reliability` | `X` (Time to Fail), `Y2` (Failed `0/1`), `Repel Label` (Unit ID) |
| 37 | Reliability v5 | `qcc::pareto.chart` / `ineq::Lc` | `lorenz_pareto` | `X` (Category), `Y` (Count / Value) |
| 38 | Reliability v5 | `ggtern` Ternary Phase Diagram | `ternary_diagram` | `X` (Comp A), `Y` (Comp B), `Y2` (Comp C), `Color` (Class) |
| 39 | Reliability v5 | `projmgr::gantt` Critical-Path CPM | `gantt_cpm` | `X` (Task ID), `Y` (Duration), `Color` (Workstream), `Tooltips` (Depends On) |
| 40 | Reliability v5 | `openair::windRose` (Rayleigh Test) | `polar_wind_rose` | `X` (Angle °), `Y` (Magnitude), `Color` (Band), `Repel Label` (Obs ID) |
| 41 | Network v5 | `ggraph` / `igraph` Force Graph | `network_graph` | `X` (Source Node), `Y` (Edge Weight), `Color` (Target Node) |
| 42 | Network v5 | `ggdag` Causal DAG (Sugiyama) | `causal_dag` | `X` (From Node), `Y` (Path Coef), `Color` (To Node) |
| 43 | Network v5 | `ggmosaic` Marimekko (Mekko) | `marimekko_mekko` | `X` (Column Group), `Y` (Value), `Color` (Segment) |
| 44 | Time Series v5 | `feasts::STL` & ACF / PACF | `stl_acf_timeseries` | `X` (Period / Date), `Y` (Value) |
| 45 | Time Series v5 | Cohort Retention Triangle | `cohort_retention` | `X` (Rel. Period), `Y` (Active Users), `Color` (Cohort) |
| 46 | Geo v5 | `geofacet` Hex Cartogram (US/SG/EU-27/UK/ASEAN/World) | `hex_tile_cartogram` | `X` (Region / Code), `Y` (Metric) *(Auto-Detect grid)* |
| 47 | MLOps v6 | `caret::confusionMatrix` / `ROCR` | `confusion_lift_gain` | `X` (Actual), `Y` (Score / Prob), `Color` (Predicted) |
| 48 | MLOps v6 | `pdp::partial` PDP & ICE / c-ICE | `pdp_ice_plot` | `X` (Feature Val), `Y` (Predicted Y), `Color` (Instance ID) |
| 49 | MLOps v6 | `scorecard::perf_psi` PSI & 2-Sample KS | `drift_psi_monitor` | `X` (Feature), `Y` (Value), `Color` (Ref / Cur Split) |
| 50 | MLOps v6 | `gsDesign` Sequential A/B Test | `ab_sequential_test` | `X` (Step), `Y` (Conversions), `Y2` (Visitors), `Color` (Variant) |
| 51 | Clinical v6 | `consort::consort_plot` | `consort_flowchart` | `X` (Stage Order), `Y` (Count), `Color` (Stage Type), `Repel Label` (Label) |
| 52 | Clinical v6 | `vpc::vpc` PK/PD VPC & Spider | `pkpd_vpc_spider` | `X` (Time), `Y` (Observed Conc), `Y2` (Simulated Conc) |
| 53 | Clinical v6 | `BCEA` HEOR CE Plane & CEAC | `heor_ce_plane_ceac` | `X` (ΔQALY), `Y` (ΔCost), `Color` (Strategy) |
| 54 | Finance v6 | `quantmod::chartSeries` Candlestick/BB/RSI | `candlestick_bollinger` | `X` (Bar Index / Date), `Y` (Close), `Y2` (Open) |
| 55 | Finance v6 | IBCS Bullet & Credit Vintage | `bullet_vintage_credit` | `X` (KPI / Vintage), `Y` (Actual), `Y2` (Target) |
| 56 | Ops v6 | `bupaR::process_map` DFG | `process_mining_dfg` | `X` (Case ID), `Y` (Timestamp hrs), `Color` (Activity) |
| 57 | Ops v6 | Ishikawa 6M, OEE Waterfall & RUL | `ishikawa_oee_rul` | `X` (Metric / Cause), `Y` (Pct / Impact) |
| 58 | Omics v6 | `ggtree` Rectangular / Radial Tree | `phylo_tree_ggtree` | `X` (Parent), `Y` (Branch Len), `Color` (Clade), `Repel Label` (Taxon) |
| 59 | Omics v6 | `Seurat::DotPlot` scRNA-seq | `scrna_dotplot` | `X` (Cluster), `Y` (Mean Expr), `Y2` (% Expr), `Color` (Gene) |
| 60 | Policy v6 | Calendar Heatmap, Horizon & Pyramid | `calendar_horizon_pyramid` | `X` (ISO Date / Age), `Y` (Value), `Color` (Optional group) |
| 61 | Survey v7 | `HH::likert` Diverging Stacked Bar | `likert_diverging` | `X` (Item), `Y` (Count), `Color` (Response) |
| 62 | Survey v7 | `ggbump::geom_bump` Rank Trajectory | `bump_rank_chart` | `X` (Period), `Y` (Rank), `Color` (Series) |
| 63 | Econ v7 | `fixest::iplot` Event Study / DiD | `event_study_did` | `X` (Rel. Time), `Y` (Estimate), `Y2` (SE) |
| 64 | Econ v7 | `modelsummary::modelplot` (dwplot) | `coef_multi_model` | `X` (Term), `Y` (Estimate), `Y2` (SE), `Color` (Model) |
| 65 | Econ v7 | `Robyn` MMM Hill Saturation Curve | `mmm_saturation_curve` | `X` (Spend), `Y` (Incremental Rev), `Color` (Channel) |
| 66 | Analytics v7 | `GGally::ggparcoord` Parallel Coords | `parallel_coords` | `X` (Dimension), `Y` (Value), `Color` (Group), `Repel Label` (ID) |
| 67 | Clinical v7 | `mcr::mcreg` Passing-Bablok & Deming | `method_comparison_pb` | `X` (Ref Method), `Y` (Test Method) |
| 68 | Geo v7 | `biscale` Bivariate 3×3 Hex Map | `bivariate_hex_map` | `X` (State / Area), `Y` (Metric X), `Y2` (Metric Y) |
| 69 | MLOps v7 | `plotrix::taylor.diagram` Skill Plot | `taylor_diagram` | `X` (Observed), `Y` (Predicted), `Repel Label` (Model) |
| 70 | Stats v7 | `plot(lm(...))` 4-Panel Diagnostics | `regression_diagnostics` | `X` (Predictor), `Y` (Outcome), `Repel Label` (Obs ID) |
| 71 | ESG v8 | Decarbonization MACC | `macc_abatement` | `X` (Measure), `Y` (Abatement kt), `Y2` ($/tCO₂e), `Color` (Category) |
| 72 | ESG v8 | `networkD3::sankeyNetwork` Balance | `energy_sankey_balance` | `X` (Source), `Y` (Flow MWh), `Color` (Target) |
| 73 | ESG v8 | Grid Load Carpet & Duration Curve | `load_duration_carpet` | `X` (Day), `Y` (Load MW), `Y2` (Hour 0–23) |
| 74 | HR v8 | HR 9-Box Talent Grid | `hr_nine_box` | `X` (Perf), `Y` (Potential), `Color` (Dept), `Y2`/`Label` (ID) |
| 75 | HR v8 | Pay-Equity & Compa-Ratio Band | `pay_equity_band` | `X` (Grade), `Y` (Annual Pay), `Color` (Cohort), `Y2`/`Label` (ID) |
| 76 | Supply v8 | Supply Chain ABC-XYZ Matrix | `abc_xyz_matrix` | `X` (SKU), `Y` (Annual Value), `Y2` (Demand CV), `Color` (Category) |
| 77 | Clinical v8 | FDA eDISH / Hy's Law (DILI) | `edish_hys_law` | `X` (ALT/ULN), `Y` (TBL/ULN), `Color` (Arm), `Y2`/`Label` (Subject ID) |
| 78 | Clinical v8 | `EpiEstim::estimate_R` Epi Curve + `Rt` | `epi_curve_rt` | `X` (Date), `Y` (Daily Cases) |
| 79 | Analytics v8 | `GGally::ggpairs` SPLOM Matrix | `splom_pairs` | `X` (Variable), `Y` (Value), `Color` (Group), `Y2`/`Label` (Obs ID) |
| 80 | Eng v8 | `control::bode` / `nyquist` | `bode_nyquist_freq` | `X` (Freq rad/s), `Y` (Mag dB), `Y2` (Phase °), `Color` (Loop) |
| 81 | Eng v9 | Multi-Axis Telemetry Strip Chart | `multi_axis_strip` | `X` (Time / Index), `Features (Wide)` (multi-column sensors) |
| 82 | Eng v9 | RF Smith Chart (`Z₀ = 50Ω`, VSWR) | `smith_chart` | `X` (R Ω), `Y` (X Ω), `Y2`/`Color` (Sweep), `Label` (Freq) |
| 83 | Geo/Ops v9 | Offline OD Flow Map (Air/Sea) | `od_flow_map` | `X` (Origin), `Y` (Volume), `Color` (Dest), `Size` (Weight), `Y2` (Mode) |
| 84 | SPC/DOE v9 | `BsMD::LenthPlot` / `rsm::contour` | `doe_effects_rsm` | Effects: `X` (Effect), `Y` (Est) · RSM: `X` (F1), `Y` (Resp), `Y2` (F2) |

Full side-by-side R migration recipes live in [R_TO_GGBI_MIGRATION_GUIDE.md](R_TO_GGBI_MIGRATION_GUIDE.md).

---

## 5-Step Install in Power BI Desktop

1. Download `ggBIStudioA1B2C3D4E5F64789ABCD1234567890EF.9.0.1.0.pbiviz` from the [v9.0.1 Release](https://github.com/lauyeehow1986-hub/ggbi/releases/tag/v9.0.1).
2. Open **Power BI Desktop**.
3. In the **Visualizations** pane, select **`...`** → **Import a visual from a file** → confirm **Import**.
4. Drag fields into `X`, `Y`, `Y2`, `Features / Values (Wide)`, `Color`, `Size`, `Repel Label`, `Label Priority`, `Facet Row`, `Facet Column`, and `Tooltips`.
5. Pick your chart preset, theme (`minimal`, `bw`, `classic`, `light`, `dark`, `pubr`), and colorblind-safe palette (`viridis`, `cividis`, `inferno`, `plasma`, `Okabe-Ito`, `RdBu`) under **Format visual → Grammar & Theme**.

---

## Monorepo Architecture

| Path | Description |
|---|---|
| `packages/ggbi-core/` | Layered Grammar IR (`GGSpec`), **LTTB downsampling** (`lttb.ts`), scales (`linear`, `log10`, `sqrt`, `band`, `time`), perceptual + `powerbi_theme` palettes, dynamic series overrides, `facet_wrap`/`facet_grid`, and 6 themes + High Contrast override |
| `packages/ggbi-repel/` | CSP-safe `ggrepel-ts` physics engine: Mulberry32 PRNG, 2D spatial hash grid, box–box/box–point repulsion, Hookean spring, `maxOverlaps`, ray-AABB leader lines |
| `packages/ggbi-stats/` | Core stats: Spiegelhalter (2005) funnel + overdispersion, Gaussian/Epanechnikov KDE (`nrd0`), OLS & LOESS, `ml-hclust` dendrograms, Kaplan-Meier (Greenwood CI + log-rank + At-Risk table), Fixed/DL Forest, Bland-Altman, and 4-panel `plot(lm)` diagnostics |
| `packages/ggbi-clinical/` | Clinical v3/v4/v6/v7: Fast DeLong ROC/PR, Welch `t`, Mann-Whitney, Kruskal-Wallis, BH/Holm, RECIST Waterfall+Swimmer, UpSet, Aalen-Johansen CIF/RMST, Calibration+DCA, 4PL/5PL Hill, CONSORT, PK/PD VPC/Spider, HEOR CE/CEAC, and Passing-Bablok/Deming |
| `packages/ggbi-spc/` | SPC & Manufacturing Quality v3/v4/v9: XmR, Xbar-R/S, `p`/`np`/`c`/`u`, Laney `p'`/`u'`, EWMA, Tabular CUSUM, 8 Nelson/WE/Anhøj/NHS MDC rules, ISO 7870 Capability (Box-Cox/Clements), Hotelling `T²`/MYT/MEWMA, Crossed Gage R&R ANOVA, and **DOE Lenth Half-Normal + RSM Quadratic Contour** (`doeEffectsRsm.ts`) |
| `packages/ggbi-analytics/` | General Analytics v3/v7: Clustered Correlation, Jacobi PCA, seeded UMAP, SHAP beeswarm/waterfall, Alluvial & Mosaic residuals, 2D KDE grid, Parallel Coordinates, and safe Grammar JSON overlay |
| `packages/ggbi-finance/` | Finance & Risk v5/v6: Markowitz Efficient Frontier, Drawdown/VaR/CVaR, Chain-Ladder + Mack SE, IBCS Variance Bridge, Nelson-Siegel-Svensson Yield Curve, Candlestick/Bollinger/RSI-14, and IBCS Bullet / Credit Vintage |
| `packages/ggbi-omics/` | Genomics & Omics v5/v6: GWAS Manhattan/Q-Q (`λGC`), OncoPrint memo-sort, GSEA running-score & MA, Offline Chord/Circos, Phylogenetic Tree (`ggtree`), and scRNA-seq Marker DotPlot |
| `packages/ggbi-reliability/` | Reliability & Ops v5/v6/v9: Weibull MLE (B10/B50/MTTF), Pareto 80/20 & Lorenz/Gini, Ternary Phase Diagram, Critical-Path Gantt (CPM), Polar Wind Rose (Rayleigh), Process Mining DFG, Ishikawa 6M / OEE / RUL, **Multi-Axis Telemetry Strip**, and **RF Smith Chart** |
| `packages/ggbi-network/` | Network, Causal, TS, Policy & Geo v5/v6/v7/v9: Louvain Force Graph, Causal DAG (Sugiyama), Marimekko, STL/ACF/PACF, Cohort Retention, 7 offline hex + 3×3 bivariate cartograms, Calendar/Horizon/Pyramid, and **Offline Origin–Destination Flow Map** |
| `packages/ggbi-mlops/` | MLOps & Experimentation v6/v7: Confusion/Gain/Lift/KS, PDP & ICE/c-ICE, Data Drift (PSI & 2-sample KS), Sequential A/B (O'Brien-Fleming), and Taylor Skill Diagram |
| `packages/ggbi-survey-econ/` | Survey & Econometrics v7: Likert Diverging Stacked Bar, Bump Rank Chart, Event Study / DiD (Wald pre-trend + ATT), Multi-Model Coef Plot (90%/95% CI), and MMM Hill Saturation Response Curves |
| `packages/ggbi-esg-ops/` | ESG, Energy, HR & Supply Chain v8: variable-width MACC, Energy/Carbon Sankey balance (true useful efficiency), Load Duration & diurnal carpet, HR 9-Box talent grid, Pay-Equity compa-ratio OLS band, and ABC-XYZ Pareto × CV matrix |
| `packages/ggbi-migrator/` | Enterprise **84-preset R + Python** Node CLI scanning `.pbip`/`PBIR` for retiring `scriptVisual`/`pythonVisual` and emitting schema-valid `visualContainer/2.0.0` `ggBI` migration patches (incl. wide `features` queryState) |
| `visuals/ggbi-studio/` | Power BI `IVisual` (API `v5.11`), all **84 preset renderers across 13 domains**, **Wide-Table Auto-Unpivot** (`Features / Values (Wide)`), `Quick Preset Browser (84)` + bound `?` Field-Mapping Drawer, universal `formatPbiValue()`, `annotationsJson` callouts, DAX hex conditional colors, `powerbi_theme` + dynamic `Data Colors`, `yScaleType`/`reverseY`/`showDataLabels`, `d3-brush` lasso, LTTB + Hybrid SVG+Canvas2D, WCAG 2.2 AA table, 6 locales, Bookmarks, Visual Calculations, and `IVisualLicenseManager` |
| `scripts/export-certification-branch.mjs` | Exports a standalone single-visual `certification` snapshot (vendoring `@ggbi/*` under `src/vendor/`) ready for Microsoft Partner Center submission |
| `mcp-server/` | Companion TypeScript MCP server (`ggbi-mcp` v4.0, `16` tools, `84` presets) for `ggrepel-ts` benchmarking, statistical oracle validation, capabilities scaffolding, certification auditing, and R+Python migration analysis |
| `gxp-csa-dossier/` | GxP / FDA CSA / EMA GCP Rev.1 Qualification Dossier and SHA-256 `TRACEABILITY_MANIFEST.json` generator (`139` files) |
| `docs/` | Self-contained GitHub Pages showcase site + **105** curated live Power BI Desktop screenshots |

---

## Build, Test & Package Locally

```bash
# Requires Node.js 20+ (LTS)
npm ci
npm run build:packages
npm run typecheck
npm run lint
npm test

# Export standalone certification snapshot & build audited .pbiviz
node scripts/export-certification-branch.mjs --out .tmp/certification-export
cd .tmp/certification-export
npm ci
npx pbiviz package --certification-audit
```

---

## Release History Highlights (`v2.0` → `v9.0.1`)

- **`v9.0.1` (Current — 84 Presets, 13 Domains, 14 Packages, 90/90 Live Pages):** Core LTTB + 4 new zero-dep engines (`multi_axis_strip`, `smith_chart`, `od_flow_map`, `doe_effects_rsm`), **84-preset R + Python PBIP Auto-Migrator**, **Wide-Table Auto-Unpivot** (`Features / Values (Wide)`), `v8.1` depth sweep (`y2Label` fallback on 8 renderers, styling helpers on 5, LTTB+Canvas2D on 5), and 4 live polish fixes (incl. `odFlowMap` scaling, `doeEffectsRsm` panel-bg order & `MAXIMUM` halo, `multiAxisStrip` spine spacing, `smithChart` smart `y2Label` swap).
- **`v8.0.1` (80 Presets, 13 Domains, 14 Packages, 84/84 Live Pages):** `v7.1` Universal Depth & UX Sweep (`?` Field-Mapping Drawer, `annotationsJson` callouts, `formatPbiValue()`, DAX hex colors, `categorySort`, 10 Hybrid Canvas2D renderers), `@ggbi/esg-ops` (Presets 71–76), FDA eDISH / Epi Curve + `Rt` / SPLOM / Bode & Nyquist (Presets 77–80), and 8 live polish fixes (incl. `drawCustomReferenceLines` early-return fix & `y2Label` 1-click binding).
- **`v7.0.1` (70 Presets, 11 Domains, 74/74 Live Pages):** Option 1 (`v6.1`) Platform & UX Multiplier (`Quick Preset Browser (70)`, `powerbi_theme` + dynamic `Data Colors`, `log10`/`sqrt`/`reverseY`/data labels, legend highlight, dedup pill), `@ggbi/survey-econ` (Presets 61–65), 5 existing-domain upgrades (Presets 66–70), and 8 live polish fixes (incl. `ggrepel-ts` on `regression_diagnostics`).
- **`v6.0.1` (60 Presets, 9 Domains, 64/64 Live Pages):** Added `@ggbi/mlops`, Clinical/Finance/Ops/Omics/Policy v6 presets, `Axis & Reference Lines` card, 4 new offline hex grids (incl. EU-27 auto-detect), and 8 live polish fixes.
- **`v5.0.1` (46 Presets, 49/49 Live Pages):** Added `@ggbi/finance`, `@ggbi/omics`, `@ggbi/reliability`, and `@ggbi/network` (Presets 27–46) plus 10 live polish fixes.
- **`v4.0.0`–`v4.1.0` (26 Presets):** Regulated Clinical v4 (CIF/RMST, Calibration+DCA, 4PL/5PL), Quality v4 (Capability, Hotelling `T²`/MEWMA, Gage R&R), WCAG 2.2 AA, 6 locales, CDISC ADaM & ARD, GxP/CSA dossier, and AppSource hardening.
- **`v2.0.0`–`v2.0.2` (20 Presets):** Track 1 Clinical v3 (Fast DeLong ROC, RECIST Waterfall+Swimmer, UpSet), Track 2 SPC (Laney `p'`/`u'`, EWMA, CUSUM, 8 Nelson/Anhøj/NHS MDC), Track 3 Analytics (`ggcorrplot`, PCA/UMAP, SHAP, Alluvial/Mosaic, Hexbin/Contour), and `packages/ggbi-migrator`.

See [MIGRATION_AND_BENCHMARK_REPORT.md](MIGRATION_AND_BENCHMARK_REPORT.md), [ROADMAP_NEXT_PHASE_V3.md](ROADMAP_NEXT_PHASE_V3.md), and [CERTIFICATION_REPORT.md](CERTIFICATION_REPORT.md) for full results and CLI usage.

---

## Reports & Documentation

- [POWERBI_STRESS_TEST_REPORT.md](POWERBI_STRESS_TEST_REPORT.md) — 90-page live Power BI Desktop stress test covering all 84 presets, Wide-Table Auto-Unpivot, `v7.1` UX, and live polish patches (`v1.1` → `v9.0.1`)
- [CERTIFICATION_REPORT.md](CERTIFICATION_REPORT.md) — Microsoft certification audit gates, `npm audit`, and `pbiviz --certification-audit` status
- [R_TO_GGBI_MIGRATION_GUIDE.md](R_TO_GGBI_MIGRATION_GUIDE.md) — 5 R/`ggplot2` script migrations with exact Power BI drag-and-drop field mappings
- [ARCHITECTURE_PLAN.md](ARCHITECTURE_PLAN.md) — Full architecture specification for the Grammar IR, `ggrepel-ts` physics, and 10 geoms
- [STRATEGY_RECOMMENDATION.md](STRATEGY_RECOMMENDATION.md) — Unified Studio vs. Single-Visual AppSource certification rollout strategy

## License

[MIT](LICENSE) © 2026 [lauyeehow1986-hub](https://github.com/lauyeehow1986-hub)
