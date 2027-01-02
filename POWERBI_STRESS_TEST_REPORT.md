# `ggBI Studio` — Live Power BI Desktop Stress-Test Report

**Date:** 2026-12-27  
**Overall Result:** **PASS (23/23 pages, 21/21 open-source datasets, 20/20 presets, 0 crashes, 0 visual error icons, smooth KDE SHAP + Hybrid Canvas2D Violin verified live on `v2.0.2.0`)**

---

## 1. Test Environment & Artifacts

| Item | Detail |
|---|---|
| Host Application | Microsoft Power BI Desktop `v2.157.1354.0` (`cvSandboxPack.html` CSP sandbox, `privileges: []`) |
| Automation Driver | `cua-driver` Computer Use MCP (live UIA + foreground pixel verification) |
| Custom Visual Binary | `ggBIStudioA1B2C3D4E5F64789ABCD1234567890EF.2.0.2.0.pbiviz` (**141,118 bytes**, SHA-256 `DC4A196E88311B3E7DD879DF3EAAEEC99B7447AE98E51DCA397EAF0EB4A15A6F`, **Release `v2.0.2`** — [Download from GitHub Releases](https://github.com/lauyeehow1986-hub/ggbi/releases/tag/v2.0.2)) |
| Saved Stress-Test Workbook | `ggBI_StressTest.pbix` (`v2.0.2.0`, 23 report pages, 21 tables loaded via TMDL — [Download from GitHub Releases](https://github.com/lauyeehow1986-hub/ggbi/releases/tag/v2.0.2)) |
| Certification & Audit Status | `pbiviz package --certification-audit` = **0 errors** (*"No external requests found in the visual."*), `eslint` = **0 errors / 0 warnings**, `tsc` = **0 errors** (8 workspaces), `npm audit --audit-level=moderate` = **0 vulnerabilities**, `ggbi-mcp` static audit = **0 findings** (see [CERTIFICATION_REPORT.md](CERTIFICATION_REPORT.md)) |

---

## 2. Full 23-Page / 21-Dataset / 20-Preset Verification Matrix

| Page | Dataset (Source Rows) | `ggBI Studio` Preset & Settings | Field Wells Bound | Engine / Mode | Status | Evidence Screenshot |
|---|---|---|---|---|---|---|
| **Page 1** | `penguins` (`344` rows) | Landing Page + `scatter_repel` (`viridis` / `okabe_ito` / OLS + 95% CI) + `ridgeline` + `raincloud` (vertical & `coord_flip`) + `violin_beeswarm` + compact tile (~210×200) + native Slicer cross-filter (`species = Adelie`) | `X=bill_length_mm` / `species`, `Y=bill_depth_mm` / `bill_length_mm`, `Color=species` | SVG | **PASS** | [ridgeline_penguins.png](docs/assets/screenshots/ridgeline_penguins.png), [raincloud_penguins.png](docs/assets/screenshots/raincloud_penguins.png), [violin_crossfilter.png](docs/assets/screenshots/violin_crossfilter.png) |
| **Page 2** | `diamonds` (`53,940` rows) | `scatter_repel` (`viridis`) — high-volume stress test + `cut` discrete legend | `X=carat`, `Y=price`, `Color=cut` | Hybrid **Canvas2D** (`>2,500` marks, `10,000` window cap) | **PASS** | [diamonds_54k_canvas2d.png](docs/assets/screenshots/diamonds_54k_canvas2d.png) |
| **Page 3** | `volcano_deg` (`3,000` genes) | `scatter_repel`, `Smoother = LOESS (span=0.75)` + 95% CI, `ggrepel-ts = On`, `regulation` legend | `X=log2FC`, `Y=negLog10P`, `Color=regulation`, `Size=baseMean`, `Repel Label=gene`, `Label Priority=priority` | Hybrid **Canvas2D** points + **SVG** `ggrepel-ts` (40 gene labels, 0 overlaps) | **PASS** | [volcano_repel.png](docs/assets/screenshots/volcano_repel.png) |
| **Page 4** | `hospital_funnel` (`54` hospitals) | `funnel_spiegelhalter`, `Overdispersion (phi) = On` (`Binomial \| target=0.343 \| φ=1.34 (adj)`) | `Y=deaths`, `Y2=admissions`, `Color=type`, `Repel Label=hospital` | SVG + `ggrepel-ts` (54 labels, 0 overlaps, amber warning outliers) | **PASS** | [spiegelhalter_funnel.png](docs/assets/screenshots/spiegelhalter_funnel.png) |
| **Page 5** | `conversion_funnel` (`6` stages) | `funnel_conversion` (`100,000 → 1,490`, step % & cumulative %) | `X=stage`, `Y=users`, `Color=channel` | SVG | **PASS** | [conversion_funnel.png](docs/assets/screenshots/conversion_funnel.png) |
| **Page 6** | `mtcars_heatmap` (`352` cells, 32×11) | `heatmap_clustered`, `Ward.D2`, `ColorBrewer RdBu Diverging` + right-side row labels | `X=metric`, `Y=value`, `Color=car` | SVG cells + SVG dendrograms | **PASS** | [mtcars_heatmap.png](docs/assets/screenshots/mtcars_heatmap.png) |
| **Page 7** | `heatmap_3600` (`3,600` cells, 60×60) | `heatmap_clustered`, `Ward.D2`, `ColorBrewer RdBu Diverging` | `X=sample`, `Y=zscore`, `Color=gene` | Hybrid **Canvas2D** cells (`>2,500` threshold) + **SVG** dendrograms (all 3 planted 20×20 blocks recovered) | **PASS** | [heatmap_3600_canvas2d.png](docs/assets/screenshots/heatmap_3600_canvas2d.png) |
| **Page 8** | `lung_survival` (`228` patients; `211` unique `(time,event,sex)`) | `kaplan_meier`, `Okabe-Ito Discrete`, `KM Number-at-Risk Table = On` (`Log-rank χ² = 7.23, p = 0.0072`) | `X=time`, `Y=event`, `Color=sex` | SVG + 95% Greenwood CI ribbons + aligned At-Risk table | **PASS** | [kaplan_meier.png](docs/assets/screenshots/kaplan_meier.png) |
| **Page 9** | `bcg_forest` (`13` trials) | `forest_plot` (Fixed `-0.44 [-0.52, -0.35]`, Random DL `-0.75 [-1.12, -0.37]`, `I² = 92.6%, Q = 163.16 (p < 0.0001), τ² = 0.366`) | `X=study`, `Y=effect`, `Y2=se` | SVG | **PASS** | [forest_plot.png](docs/assets/screenshots/forest_plot.png) |
| **Page 10** | `bland_altman_pefr` (`17` subjects) | `bland_altman` (`Bias -2.12`, `+1.96 SD 73.86`, `-1.96 SD -78.1`, exact *t*-based 95% CI ribbons, outlier `S15` amber) | `Y=wright_pefr`, `Y2=mini_wright_pefr`, `Repel Label=subject` *(`X` empty)* | SVG + `ggrepel-ts` (17 labels, 0 overlaps) | **PASS** | [bland_altman.png](docs/assets/screenshots/bland_altman.png) |
| **Page 11** | `slopegraph_gapminder` (`20` countries) | `bland_altman` (Dumbbell/Slopegraph mode triggered by categorical `X`) | `X=country`, `Y=lifeExp_1952`, `Y2=lifeExp_2007`, `Color=continent` | SVG + `ggrepel-ts` delta labels & leader lines | **PASS** | [slopegraph_gapminder.png](docs/assets/screenshots/slopegraph_gapminder.png) |
| **Page 12** | `toothgrowth_clinical` (`60` obs) | `significance_brackets` (`Wilcoxon`, `Welch's t-test`, `Per Panel` & `Across All Facets` BH FDR, `Lancet` palette, `OJ`/`VC`) | `X=dose`, `Y=len`, `Color=dose`, `Facet Column=supp` | SVG | **PASS** | [significance_brackets.png](docs/assets/screenshots/significance_brackets.png) |
| **Page 13** | `oncology_recist` (`40` patients) | `oncology_waterfall_swimmer` (unified 1-panel, `-30% PR` / `+20% PD` haloed lines, event glyphs, hover tooltip verified) | `Y=best_pct_change`, `Y2=duration_weeks`, `Color=best_response`, `Repel Label=patient_id`, `Facet Column=event_status` | SVG | **PASS (`v2.0.1.0`)** | [oncology_waterfall_swimmer.png](docs/assets/screenshots/oncology_waterfall_swimmer.png) |
| **Page 14** | `pima_roc_models` (2 correlated models) | `roc_delong` (`ROC Curve` & `PR Curve`, Sun & Xu 2014 Fast DeLong 95% CI, high-contrast teal/emerald 2nd curve, Youden `J`) | `X=score`, `Y=outcome`, `Color=model`, `Tooltips=patient_id` | SVG + `ggrepel-ts` | **PASS (`v2.0.1.0`)** | [roc_delong.png](docs/assets/screenshots/roc_delong.png) |
| **Page 15** | `movies_upset` (`6` genres + companion native Table) | `upset_plot` (filter `Comedy` → 30 exact movies, dim unselected bars `0.3`, click-whitespace clear, double-click toggle-off, `"90"` left padding) | `X=genre`, `Y=member`, `Color=row_id`, `Repel Label=movie_id` | SVG + `IBasicFilter` | **PASS (`v2.0.1.0`)** | [upset_crossfilter.png](docs/assets/screenshots/upset_crossfilter.png) |
| **Page 16** | `nhs_ae_spc` | `spc_control_suite` (`XmR`, `Laney p'` w/ `σz=2.52`, Target `0.05`, phase split, `EWMA`, `CUSUM`, NHS MDC `VAR-L`/`MDC:?` badges) | `X=period`, `Y=breaches`, `Y2=attendances`, `Facet Column=phase` | SVG | **PASS** | [spc_laney_p.png](docs/assets/screenshots/spc_laney_p.png) |
| **Page 17** | `spc_subgroups_xbar` | `spc_control_suite` (`Xbar-R`, `Xbar-S`, Phase 1 → Phase 2 re-basing, `S10` out-of-control diamond) | `X=subgroup`, `Y=measurement`, `Facet Column=phase` | SVG | **PASS** | [spc_xbar_r.png](docs/assets/screenshots/spc_xbar_r.png) |
| **Page 18** | `mtcars_corr_tidy` (`32×11`) | `corrplot_clustered` (`Pearson`/`Spearman`, `Full`/`Upper Triangle`, Ward clustering, `hc.rect`, stars, tooltip) | `X=variable`, `Y=value`, `Color=car` | SVG | **PASS** | [corrplot_clustered.png](docs/assets/screenshots/corrplot_clustered.png) |
| **Page 19** | `iris_pca_tidy` (`150` flowers + companion native Table) | `pca_umap_biplot` (`PCA` & seeded `UMAP`, legend pill above `setosa`, `d3-brush` lasso cross-filter + click-canvas clear) | `X=feature`, `Y=value`, `Color=species`, `Repel Label=flower_id` | SVG + `d3-brush` + `IBasicFilter` | **PASS (`v2.0.1.0`)** | [umap_biplot_lasso.png](docs/assets/screenshots/umap_biplot_lasso.png) |
| **Page 20** | `housing_shap` (`4,800` pts; 600×8) | `shap_beeswarm` (`Waterfall` & `Beeswarm`, smooth Gaussian-KDE + Golden-Ratio quasi-random spread, zero chevron banding, plasma colorbar) | `X=feature`, `Y=shap_value`, `Color=feature_value`, `Repel Label=sample_id` | Hybrid **Canvas2D** (`>2,500` pts) | **PASS (`v2.0.2.0`)** | [shap_beeswarm.png](docs/assets/screenshots/shap_beeswarm.png) |
| **Page 21** | `titanic_alluvial` (`2,207` passengers) | `alluvial_mosaic` (`Mosaic Plot` faceted by sex w/ Pearson residuals + unified 3-stage `Alluvial / Sankey` `class → survived → sex`) | `X=class`, `Y=passengers`, `Color=survived`, `Facet Column=sex` | SVG | **PASS (`v2.0.1.0`)** | [alluvial_titanic.png](docs/assets/screenshots/alluvial_titanic.png) |
| **Page 22** | `diamonds` (`53,940` rows) | `hexbin_contour` (`Hexbin`, `Hexbin + Contour`, tooltips, Grammar JSON valid & malformed graceful handling, compact resize, native right-click context menu) | `X=carat`, `Y=price`, `Y2=cut` | SVG + `d3-hexbin` + `d3-contour` | **PASS (`v2.0.1.0`)** | [hexbin_contour.png](docs/assets/screenshots/hexbin_contour.png) |
| **Page 23** | `diamonds` (`53,940` rows) | `violin_beeswarm` (full-canvas `1840×1000`, `Okabe-Ito`, `Max Rows = 40,000`, all 5 cuts `Fair → Very Good`, `$326–$18,823`) | `X=cut`, `Y=price` | Hybrid **Canvas2D** points + **SVG** violins / IQR / medians | **PASS (`v2.0.2.0`)** | [violin_diamonds.png](docs/assets/screenshots/violin_diamonds.png) |

---

## 3. Real Bugs & Power BI Host Behaviors Caught

### Fixed & Re-Verified Live
1. **`capabilities.json` `"kind": "Measure"` Auto-Aggregation Bug:**
   - Power BI auto-wrapped unaggregated numeric columns (e.g., `bill_depth_mm`) as `"Count of bill_depth_mm"` even when TMDL `summarizeBy: none` was set.
   - **Fix:** Changed `y`, `y2`, `size`, `labelPriority`, and `tooltips` in [capabilities.json](visuals/ggbi-studio/capabilities.json) from `"Measure"` to `"GroupingOrMeasure"`.
   - **Verification:** Re-ran `typecheck`, `lint`, `auditPowerBiVisualDirectory`, `npm audit --audit-level=moderate`, and `pbiviz package --certification-audit` (0 errors), re-imported into Power BI Desktop (`Update` → `Import successful`), and verified unaggregated rendering across all 11 pages.

### Fixed in Documentation
2. **3 Field-Well Documentation Mismatches (Updated in [R_TO_GGBI_MIGRATION_GUIDE.md](R_TO_GGBI_MIGRATION_GUIDE.md)):**
   - `ridgeline`: Renderer uses `X` (Group), `Y` (Value), `Color` (Group).
   - `kaplan_meier`: Renderer uses `X` (Time), `Y` (Event `0/1`), `Color` (Strata).
   - `bland_altman`: Bland-Altman mode uses `Y` (Method A), `Y2` (Method B), `Repel Label` with `X` **empty**; binding a categorical string `X` switches cleanly to Dumbbell/Slopegraph mode.

### Observed Power BI `table` DataView Behaviors (By Design / Guidance Added)
3. **`diamonds` (53,940 rows) Window Cap & Tuple Deduplication:**
   - `capabilities.json` sets `dataReductionAlgorithm.window.count = 10000` and `settings.ts` sets `DATA_REDUCTION_DEFAULTS.maxRows = 10000` (configurable up to `100,000`).
   - Direct CSV verification: `diamonds.csv` has **53,940** rows (`29,220` rows with `carat <= 0.72`; `23,938` rows with `carat <= 0.58`). Power BI's `table` DataView deduplicates identical tuples before applying the first `10,000`-row window — so binding 2 columns (`carat`, `price`) returned distinct tuples up to `carat = 0.72`, and adding `cut` (3 columns) returned distinct tuples up to `carat = 0.58`. Rendering remained instantaneous via Canvas2D.
4. **`lung_survival` (228 rows) Tied Clinical Time Deduplication:**
   - Direct CSV verification: `lung_survival.csv` has **228** patients, of which **`211`** are unique `(time, event, sex)` tuples (**87 Female, 124 Male**).
   - Because `patient_id` was not bound to `Tooltips`, Power BI's `table` DataView passed exactly those `211` unique rows (`No. at risk` at `t=0`: `Female=87, Male=124`).
   - **Guidance added to migration guide:** Bind a unique row/patient ID (e.g., `patient_id`) to the `Tooltips` well whenever accurate event/at-risk weighting of tied observations is required.

---

## 4. `v1.1.0.0` Visual Polish Fixes — All 8/8 Fixed & Live-Verified

Every visual polish item logged during the initial `v1.0.0.0` pass was fixed in `visuals/ggbi-studio/src/renderers/`, regression-tested (`renderers.test.ts`: **19/19**, studio total: **30/30**), rebuilt & audited (`0` errors / `0` warnings / `0` vulnerabilities / *"No external requests found in the visual."*), updated live inside Power BI Desktop (`1.0.0.0 → 1.1.0.0`), and visually verified:

| # | Item | Fix Implemented | Status | `v1.1.0.0` Evidence |
|---|---|---|---|---|
| 1 | `ridgeline` top peak clipping | Dynamic top headroom (`overlapScale = 1.55`) in `ridgeline.ts` + regression test asserting `minY >= panelY` | **FIXED & TESTED** | [renderers.test.ts](visuals/ggbi-studio/tests/renderers.test.ts) |
| 2 | Horizontal left-margin label truncation | Dynamic left margin in `index.ts` for categorical Y-axis labels (non-compact `ridgeline`, flipped `raincloud`/`violin_beeswarm`, categorical `bland_altman` slopegraph) | **FIXED & VERIFIED** | [slopegraph_gapminder.png](docs/assets/screenshots/slopegraph_gapminder.png) (`Australia`, `Bangladesh`, `Korea, Rep.`, `Singapore`, `South Africa`, `United Kingdom`, `United States`) |
| 3 | `"p = < 0.0001"` double operator | Added `formatPEquation()` in `svgHelpers.ts`; updated `scatterRepel.ts`, `kaplanMeier.ts`, `forestPlot.ts` | **FIXED & VERIFIED** | [forest_plot.png](docs/assets/screenshots/forest_plot.png) (`p < 0.0001`) |
| 4 | Scatter discrete legend & yellow dot contrast | Subtle dark stroke on SVG scatter circles (`rgba(15, 23, 42, 0.28)`) + top-right rounded `.ggbi-legend` card with `RepelObstacle` reservation in `scatterRepel.ts` | **FIXED & VERIFIED** | [volcano_repel.png](docs/assets/screenshots/volcano_repel.png) (`regulation`: Down/NS/Up), [diamonds_54k_canvas2d.png](docs/assets/screenshots/diamonds_54k_canvas2d.png) (`cut`: 5 categories) |
| 5 | Labels lightly touching Target / Bias lines | Lightweight horizontal-line obstacle beads along Target (`funnelSpiegelhalter.ts`) and Bias / LoA lines (`blandAltman.ts`) | **FIXED & VERIFIED** | [spiegelhalter_funnel.png](docs/assets/screenshots/spiegelhalter_funnel.png) (`Hosp_030013` clear), [bland_altman.png](docs/assets/screenshots/bland_altman.png) (`S03`/`S13` clear) |
| 6 | Heatmap row labels when `rows <= 40` | Right-side `.ggbi-heatmap-row-label` rendering alongside top + left dendrograms in `heatmapClustered.ts` | **FIXED & VERIFIED** | [mtcars_heatmap.png](docs/assets/screenshots/mtcars_heatmap.png) (all 32 car names + dendrograms + active cell selection) |
| 7 | Kaplan-Meier trailing censored plateau | Extended step curve and Greenwood 95% CI ribbon horizontally through `maxCensor` in `kaplanMeier.ts` | **FIXED & VERIFIED** | [kaplan_meier.png](docs/assets/screenshots/kaplan_meier.png) (both strata extended cleanly to final `+` marks) |
| 8 | Forest Plot footer overlap & study sort | Natural numeric sort for lexicographically sorted numbered studies + dedicated bottom margin (`44`) & footer `y` below X-axis title in `forestPlot.ts` & `index.ts` | **FIXED & VERIFIED** | [forest_plot.png](docs/assets/screenshots/forest_plot.png) (`Study 1..13`, clean footer below `-3` tick & title) |

---

## 5. `v2.0.1.0` Live Stress-Test Fixes (Pages 12–22) — All 8/8 Fixed & Live-Verified

Every defect caught during autonomous live testing of Presets 11–20 on `v2.0.0.0` was fixed, covered by regression tests (`v201.regressions.test.ts`: **7/7**, `analytics.modules.test.ts`: **13/13**), rebuilt & audited (`0` errors / `0` warnings / `0` vulnerabilities / *"No external requests found in the visual."*), re-imported live into Power BI Desktop (`2.0.0.0 → 2.0.1.0`), and visually re-verified:

| # | Page / Preset | Live Defect Found | Root-Cause Fix (`v2.0.1.0`) | Live Verification |
|---|---|---|---|---|
| 1 | Page 13 (`oncology_waterfall_swimmer`) | Auto-facet split when `event_status` bound to `Facet Column`; `+20% PD` label hidden behind yellow bar & overlapping top caveat | Suppressed auto-facet in `renderers/index.ts`; moved RECIST labels after bars with `paint-order: stroke` halo in `oncologyWaterfallSwimmer.ts` | **PASS** (`v201_p13_oncology.png`) |
| 2 | Page 14 (`roc_delong`) | Unreadable neon yellow `#fde725` 2nd curve on white theme; clipped 95% CI legend | Used `getContinuousColor(palette, 0.14 / 0.62)` on light themes, widened legend box (`310px`), adjusted Youden label offsets in `rocDelong.ts` | **PASS** (`v201_p14_roc.png`) |
| 3 | Page 15 & Page 19 (Cross-filtering) | `withTable(table, rowIndex)` alone did not cross-filter companion native Power BI Tables | Added `FilterTargetSpec` (`label` → `x` → `color`, excluding measures/expressions) in `dataMapper.ts` and plain CSP-safe JSON `IBasicFilter` (`https://powerbi.com/product/schema#basic`, numeric `FilterAction` `0`/`1`) via `host.applyJsonFilter()` in `interactivity.ts` | **PASS** (Page 15 `M002..M171`; Page 19 `F051..F112`) |
| 4 | Page 15 (`upset_plot`) | Left `"90"` Set Size count cramped near edge; unselected bars did not dim on click | Added `leftCountReserve` (`14`/`22px`), `opacity: 0.3` dim for unselected bars and `strokeWidth: 1.5` highlight for selected bar in `upsetPlot.ts` | **PASS** (`v201_p15_final_filtered.png`) |
| 5 | Page 15 (`upset_plot` Clear & Toggle-Off) | Clicking empty UpSet whitespace did not clear selection; double-clicking selected bar cleared companion Table but left bars dimmed | Moved `click`/`contextmenu` listeners from `bgRect` to root `svg` in `renderers/index.ts`; called `selectionManager.clear()` on toggle-off in `interactivity.ts`; stopped `click` bubbling on `brushGroup` in `brushLasso.ts` so `d3-brush` lassos aren't cleared by synthetic clicks | **PASS** (filter, click-whitespace clear, toggle-off, and Page 19 lasso regression all verified) |
| 6 | Page 19 (`pca_umap_biplot`) | Top-left legend overlapped top of `setosa` 95% confidence ellipse in UMAP | Added `+10%` top Y headroom and rounded semi-opaque pill behind legend in `pcaUmapBiplot.ts` | **PASS** (`v201_p19_umap_fixed.png`) |
| 7 | Page 20 (`shap_beeswarm`) | Uniform magenta dots when numeric `feature_value` was bound to `Color` instead of `Size` | Updated `prepareShapData()` in `packages/ggbi-analytics/src/shap.ts` to fall back to numeric `color` when `size` is null/non-finite | **PASS** (`v201_p20_shap_beeswarm.png`) |
| 8 | Page 21 (`alluvial_mosaic`) & Page 22 (`hexbin_contour`) | Alluvial split into `Female`/`Male` panels when `Facet Column=sex`; right-click context menu blocked on hexbin cells & brush overlay | Suppressed auto-facet for non-mosaic `alluvial_mosaic` in `renderers/index.ts`; added `contextmenu` handlers on `.ggbi-hexbin-cell` (`hexbinContour.ts`) and `.overlay` (`brushLasso.ts`) | **PASS** (`v201_p21_alluvial_3stage.png`, `v201_p22_context_menu.png`) |

*(Note: `capabilities.json` and `settings.ts` also normalized Presets 11–14 display names to `"11. [Clinical] ..."`–`"14. [Clinical] ..."`, and `forestPlot.ts` truncates heterogeneity footers cleanly at compact widths.)*

---

## 6. `v2.0.2.0` Smooth KDE SHAP Beeswarm & Large-N Violin Canvas2D Upgrades
- **SHAP Beeswarm (`packages/ggbi-analytics/src/shap.ts` & `visuals/ggbi-studio/src/renderers/shapBeeswarm.ts`):** Replaced the 28-bin sorted-by-X chevron jitter with a 120-bin Gaussian-smoothed KDE envelope + Golden-Ratio quasi-random spread (isolated tail outliers stay centered at `jitterY = 0`) and added Hybrid Canvas2D acceleration above `canvasThreshold`. Live-verified on **4,800 continuous California Housing points (600×8)** with zero chevron banding.
- **Violin + Beeswarm (`visuals/ggbi-studio/src/renderers/violinBeeswarm.ts`):** Added Hybrid Canvas2D acceleration above `canvasThreshold` while keeping crisp vector SVG violin paths, IQR bars, median rings, and significance brackets. Resized **Page 1 (`penguins`)** from a `280×280` corner tile to `1460×950` beside the native `species` slicer, and added **Page 23 (`diamonds`, 53,940 source rows, `Max Rows = 40,000`)** showing all 5 diamond cuts (`Fair`, `Good`, `Ideal`, `Premium`, `Very Good`) across `$326`–`$18,823`.

---

## 7. `v4.0.0.0` Regulated Clinical, Manufacturing Quality/MSA & WCAG 2.2 AA Live Verification (Pages 24–29)

Imported **`ggBIStudioA1B2C3D4E5F64789ABCD1234567890EF.4.0.0.0.pbiviz`** (`171,302` bytes, SHA-256 `6274FE3D9B1AE9610851CDC8652F0EB98200D6B738199B4DC812C4C8CD8FDDE6`) cleanly into `datasets/ggBI_StressTest.pbix` (`29` pages, `27` tables, `1,223,597` bytes; saved cleanly via Power BI Desktop), verified **Page 23 (`diamonds`, all 5 cuts)** remained intact, and live-tested **all 6 new v4 presets + WCAG 2.2 AA Accessible Table Toggle**:

| Page | Preset | Dataset (Non-PHI) | Field Bindings Verified | Live Result & Checks |
|---|---|---|---|---|
| **24** | `21. [Clinical v4] Competing Risks (CIF) & RMST` | `competing_risks_adtte` (120 rows, 28.3% competing) | `X=time_months`, `Y=status`, `Color=arm` | **PASS** — CIF (`Cause 1 n=42`, `Competing n=34`, `▲ Competing risks 29.1% — use CIF, not KM`), RMST (`ΔRMST = 10.55 [5.36 to 15.74], p < 0.0001`), and WCAG 2.2 AA semantic HTML data table toggle all verified |
| **25** | `22. [Clinical v4] Calibration & Decision Curve (DCA)` | `calibration_dca_clinical` (300 rows, 44% prev.) | `X=pred_prob`, `Y=outcome`, `Y2=obs_id` | **PASS** — Dual-panel Calibration (`Intercept -0.069, Slope 1.035, Brier 0.175, ICI 0.047` + 95% Wilson CIs) & Vickers DCA Net Benefit vs. Treat All / Treat None |
| **26** | `23. [Clinical v4] 4PL / 5PL Dose-Response` | `dose_response_ic50` (54 rows, 2 compounds) | `X=dose_uM`, `Y=inhibition_pct`, `Color=compound` | **PASS** — Dual 4PL Hill LM curves on log10 axis (`Compound_A: EC50=0.33, pIC50=6.48, h=-1.52, R²=0.995`; `Compound_B: EC50=3.81, pIC50=5.42, h=-1.19, R²=0.994`) with haloed callouts |
| **27** | `24. [Quality v4] Process Capability (ISO 7870)` | `process_capability_bolts` (200 rows) | `X=obs_id`, `Y=diameter_mm` (`LSL=9.85, USL=10.15, T=10`) | **PASS** — Normal (`Cp=1.66, Pp=1.67, Cpk=1.65, Ppk=1.65, Cpm=1.66, PPM=1`) and Non-Normal Box-Cox/Clements (`λ=-3, Cnp=2.1, Cnpk=1.74, Cnpm=2.09, BC Cpk=1.65`) both verified |
| **28** | `25. [Quality v4] Multivariate SPC (Hotelling T2 / MEWMA)` | `mspc_reactor_tidy` (105 rows, 35×3 tidy) | `X=variable`, `Y=value`, `Repel Label=obs_id` | **PASS** — Natural numeric Phase I→II ordering, **3/3 injected Phase II faults detected** (`Obs_29, Obs_32, Obs_34`), tilted 2D covariance ellipse, MYT decomposition (`Obs_29: Σ=174.87, Temp=173.99`), and MEWMA mode toggle |
| **29** | `26. [Quality v4] Crossed Gage R&R (MSA 6-Pack)` | `gage_rr_msa` (90 balanced rows, 10×3×3) | `X=part`, `Y=measurement`, `Y2=rep_id`, `Color=operator` | **PASS** — All 6 panels + `✓ ACCEPTABLE | ndc = 28 | %SV = 5% | Unpooled (p=0.152)` banner + all 10 part ticks (`P01..P10`) |

### 5 Live Visual Polish Fixes Applied & Re-Verified in `v4.0.0.0`
1. **WCAG 2.2 AA Toggle Placement (`accessibility.ts`):** Moved `.ggbi-a11y-container` from `top: 6px; right: 6px;` to `bottom: 4px; right: 12px;` (`flexDirection: "column-reverse"` + subtle box shadow) so it no longer overlaps top-right badges, legends, KPI scorecards, or `τ` horizon labels across Presets 21–26.
2. **High-Contrast Series Colors on Light Backgrounds (`svgHelpers.ts`):** Added `getHighContrastSeriesColor()` replacing washed-out bright yellow (`#fde725`) stops from 2–3-stop `viridis` on light themes with high-contrast colorblind-safe Okabe-Ito stops (`#0072B2`, `#D55E00`, `#009E73`, `#CC79A7`, `#3B528B`, `#B45309`) across `competingRisksRmst.ts`, `calibrationDca.ts`, `doseResponse4pl.ts`, and `gageRrAnova.ts`.
3. **Process Capability `xTitle` & Stability Badge Offset (`processCapability.ts`):** Tracked `usedFallbackX` so the X-axis title reflects the actual numeric measurement column (`diameter_mm`) and shifted the warning badge down (`panelRect.y + 18`) clear of the `LSL` label. *(Also documented binding `X=obs_id` in time order and `Y=diameter_mm` so Power BI does not sort rows monotonically by measurement and collapse `MR̄/d₂`.)*
4. **Multivariate SPC Natural Order & MYT Bar Layout (`multivariateSpc.ts`):** Added natural numeric sorting on long-tidy `obsOrder` (`Obs_01..Obs_35`) so Phase I→II ordering is preserved regardless of DataView sorting, capped MYT bar heights with extra top/vertical padding, and moved value labels cleanly outside or bold-white inside wide bars.
5. **Gage R&R Part Ticks (`gageRrAnova.ts`):** Updated Panels 4 & 6 to display all part ticks when `parts.length <= 12` (showing `P01..P10` instead of slicing at 8).

*(All 5 fixes passed `build:packages`, `typecheck`, `eslint src --max-warnings=0`, `59/59` `ggbi-studio` Vitest tests, MCP `audit_powerbi_certification` `0` findings, `pbiviz package --certification-audit` `0` errors / `"No external requests found in the visual."`, and visual re-inspection across Pages 23–29 in Power BI Desktop.)*

---

## `v5.0.0 → v5.0.1` Live Power BI Desktop Stress Test (Pages 30–49 — 20 New Presets + 3 Secondary Modes)

All **20 new `ggBI Studio v5.0.0` presets (Presets 27–46)** across **4 new domains** (`Finance & Risk`, `Genomics & Omics`, `Reliability & Operations`, `Network / Causal / TS / Geo`) were loaded via `datasets/load_v5_tables.tmdl` (`Tables (47)` total) and live-tested inside Power BI Desktop using `cua-driver`, followed by **10 real-world bug/polish fixes** released in **`v5.0.1.0`** (`254,018` B, SHA-256 `A4C123A9D0E9F9FD298F016B25CDF120F3D3F4FF7E59EB2056B5F4C1C2EC9615`).

### 20-Preset Live Verification Matrix
| Page | # | Preset | Dataset | Field Wells | Result (`v5.0.1.0`) |
|---|---|---|---|---|---|
| 30 | 27 | `efficient_frontier` | `v5_efficient_frontier` (360 rows) | `X=month_idx`, `Y=monthly_return`, `Color=asset` | **PASS** *(fixed `%` ticks & monthly `Rf (mo): 0.3%`, upward CAL, `Max Sharpe: 0.21`)* |
| 31 | 28 | `drawdown_var` | `v5_drawdown_var` (252 rows) | `X=day_idx`, `Y=daily_return` | **PASS** *(fixed white halo on `Max DD -26.2%`; `VaR -2.1%`, `CVaR -2.9%`, `Sortino: 0.59`, `Calmar: 0.38`)* |
| 32 | 29 | `loss_triangle` | `v5_loss_triangle` (21 rows) | `X=dev_lag`, `Y=cum_paid`, `Color=origin_year` | **PASS** *(fixed P0 integer zero-stripping: `680` & `710`; extra legend gap; Total `5,526 / 1,240 / 108`)* |
| 33 | 30 | `ibcs_variance_bridge` | `v5_ibcs_bridge` (8 rows) | `X=step_label`, `Y=amount`, `Color=step_kind` | **PASS** *(fixed canonical auto-reorder & `-7.1e-15` tick; `120 → 141.5 → 130`, `✓ Reconciled`)* |
| 34 | 31 | `yield_curve_nss` | `v5_yield_curve_nss` (11 tenors) | `X=tenor`, `Y=yield_pct` | **PASS** *(`⚠ INVERTED`, `NSS R²=0.9941`, `RMSE=0.034`; `spread` mode verified: `10Y-2Y -38bp`)* |
| 35 | 32 | `manhattan_qq` | `v5_manhattan_qq` (3,235 SNPs) | `X=pos`, `Y=p_value`, `Color=chr`, `Repel=snp_id` | **PASS** *(Hybrid Canvas2D > 2,500, Q-Q inset `λGC=1.078`, `APOE`/`TCF7L2`/`BRCA2` zero overlap)* |
| 36 | 33 | `oncoprint_matrix` | `v5_oncoprint_matrix` (10×28) | `X=sample_id`, `Color=alteration`, `Repel=gene` | **PASS** *(fixed `"7"` top burden axis clipping; multi-alteration split cells `TP53 70%..MYC 19%`)* |
| 37 | 34 | `gsea_ma_plot` | `v5_gsea_ranked` (120 genes) | `X=gene`, `Y=rank_metric`, `Color=is_hit` | **PASS** *(`ES: +0.836 • Hits: 29/120 • LE: 21`, barcode + rank metric)* |
| 38 | 35 | `chord_circos` | `v5_chord_circos` (18 flows) | `X=source_region`, `Y=flow_value`, `Color=target_region` | **PASS** *(6 crisp arcs, translucent directional ribbons, zero overlap)* |
| 39 | 36 | `weibull_reliability` | `v5_weibull_reliability` (45 units) | `X=hours_to_fail`, `Y2=failed_flag`, `Repel=unit_id` | **PASS** *(`β=2.7 η=1,165.5 Wear-Out`, `B10=506.2`, `B50=1,017.4`, `n=39/45`, 6 censored ticks)* |
| 40 | 37 | `lorenz_pareto` | `v5_lorenz_pareto` (12 categories) | `X=defect_category`, `Y=defect_count` | **PASS** *(dual-encoded A/B/C Pareto 80%; `lorenz` mode verified: `Gini=0.602`, `Area B=0.199`)* |
| 41 | 38 | `ternary_diagram` | `v5_ternary_phase` (40 samples) | `X=sand_pct`, `Y=silt_pct`, `Y2=clay_pct`, `Color=soil_class` | **PASS** *(3 distinct clusters Clay/Loam/Sandy on equilateral simplex)* |
| 42 | 39 | `gantt_cpm` | `v5_gantt_cpm` (10 tasks) | `X=task_id`, `Y=duration_days`, `Color=workstream`, `Tooltips=depends_on` | **PASS** *(fixed haloed critical bar labels `5*..12*`; `Total: 36 • Critical: 6`, Launch milestone)* |
| 43 | 40 | `polar_wind_rose` | `v5_polar_wind_rose` (180 obs) | `X=angle_deg`, `Y=wind_knots`, `Color=speed_band`, `Repel=obs_id` | **PASS** *(fixed legend truncation; `Mean θ̄=44.2° R̄=0.524`, `Rayleigh p<0.0001`)* |
| 44 | 41 | `network_graph` | `v5_network_graph` (32 edges) | `X=source_node`, `Y=edge_weight`, `Color=target_node` | **PASS** *(fixed badge truncation: full `Force · 5 Communities · Density 0.10 · 26 Nodes`)* |
| 45 | 42 | `causal_dag` | `v5_causal_dag` (10 paths) | `X=from_node`, `Y=path_coef`, `Color=to_node` | **PASS** *(dual-encoded `[E]/[C]/[K]/[O]` shapes & borders, haloed path coefficients)* |
| 46 | 43 | `marimekko_mekko` | `v5_marimekko` (4×4) | `X=region`, `Y=revenue_m`, `Color=segment` | **PASS** *(variable-width regions, auto-contrast labels)* |
| 47 | 44 | `stl_acf_timeseries` | `v5_stl_acf` (48 months) | `X=month_label`, `Y=demand_idx` | **PASS** *(`Period=12 • Trend=99% • Seasonal=97%`; `acf_pacf` mode verified: lag-12 spike highlighted)* |
| 48 | 45 | `cohort_retention` | `v5_cohort_retention` (6 cohorts) | `X=rel_month`, `Y=active_users`, `Color=cohort_month` | **PASS** *(viridis triangle, weighted `Avg (n=7,310)` row)* |
| 49 | 46 | `hex_tile_cartogram` | `v5_hex_sg` (28 areas) | `X=area_name`, `Y=index_score` | **PASS** *(`Singapore Areas • 28/28 matched`; click `ORC` + tooltip `Orchard (ORC): 91.4` verified)* |

### 10 Real Defects Caught Live & Verified Fixed in `v5.0.1.0`
1. **P0 — `svgHelpers.ts` `formatNum` integer zero-stripping**: `value.toFixed(maxDecimals).replace(/\.?0+$/, "")` stripped trailing zeros from integers when `maxDecimals === 0` (`680 → 68`, `710 → 71` in `loss_triangle`). Fixed to strip trailing zeros only when `maxDecimals > 0`.
2. **P1 — `svgHelpers.ts` `formatNum` zero-epsilon ticks**: `-7.1e-15` rendered on zero baselines. Fixed with `abs < 1e-10 → "0"`.
3. **P1 — `efficientFrontier.ts` format string & monthly Rf**: Raw non-`%` Power BI numeric format strings bypassed `%` formatting (showing `-1.7e-1...`), and default annual `Rf=3%` exceeded monthly returns (~`0.8%/mo`). Fixed to delegate to `formatPbiValue` only when the format contains `%`, and auto-scale annual Rf to monthly (`Rf (mo): 0.3%`) on monthly series.
4. **P1 — `ibcsVarianceBridge.ts` Power BI alphabetical sort**: Text `step_label` columns arrive sorted alphabetically, scrambling bridge order. Fixed with canonical reordering + exact subset-sum matching for `start → deltas → subtotal → deltas → end` while preserving already-ordered inputs.
5. **Polish — `drawdownVar.ts`**: Added crisp white stroke halo around `Max DD -26.2%` label.
6. **Polish — `lossTriangle.ts`**: Added extra vertical breathing room below `Observed / Projected (CL)` legend.
7. **Polish — `oncoprintMatrix.ts`**: Added top headroom so max sample-load tick `"7"` does not clip.
8. **Polish — `ganttCpm.ts`**: Added crisp white stroke halo + bold dark text on hatched critical bars (`5*`, `8*`, `12*`, `6*`, `5*`).
9. **Polish — `networkGraph.ts`**: Fixed floating-point badge width rounding that truncated `"26 Nodes"` to `"26 Nod..."`.
10. **Polish — `polarWindRose.ts`**: Widened top-right legend (`truncateLabel(g, 24)`) so `Light (<8kt)`, `Moderate (8-15kt)`, and `Strong (>15kt)` render in full.

*(Regression tests added in `visuals/ggbi-studio/tests/v501.regressions.test.ts`; all 8 patched pages re-imported via `5.0.1.0.pbiviz` and re-verified live inside Power BI Desktop.)*

---

## `v6.0.0 → v6.0.1` Live Power BI Desktop Stress Test (Pages 50–64 — 14 New v6 Presets + EU-27 Auto-Detect + Step 1 UX Upgrades)

All **14 new `ggBI Studio v6.0.0` presets (Presets 47–60)** across **6 domains** (`MLOps & Experimentation`, `Clinical v6`, `Finance v6`, `Ops & Process Mining v6`, `Omics v6`, `Policy v6`), plus **EU-27 hex cartogram auto-detect**, **structured landing guide card**, and **Step 1 `Axis & Reference Lines` card**, were loaded via `datasets/load_v6_tables.tmdl` (`Tables (66)` total) and live-tested inside Power BI Desktop using `cua-driver`, followed by **8 live polish/UX fixes** shipped in **`v6.0.1.0`** (`329,114` B, SHA-256 `9CD2B9EBE6145BA0EE297EF5BAEBD2CA22102ED934A58BA7439D3A1601924947`, saved `datasets/ggBI_StressTest.pbix` **`1,709,694` B**, **64 pages**).

### 15-Page Live Verification Matrix (`v6.0.1.0`)
| Page | # | Preset | Dataset | Field Wells / Modes Verified | Result (`v6.0.1.0`) | Evidence Screenshot |
|---|---|---|---|---|---|---|
| — | — | Structured Landing Guide Card | *(unbound)* | `[MLOPS] Confusion Matrix, Gain & Lift` Required/Optional chips | **PASS** *(compact `< 300px` media rules added)* | [v6_landing_card.png](docs/assets/screenshots/v6_landing_card.png) |
| **50** | 47 | `confusion_lift_gain` | `v6_confusion_lift` | `X=actual`, `Y=prob_score`, `Color=predicted` (`Confusion Matrix` + `Cumulative Gain & KS`) | **PASS** *(38px badge clearance, large cell text `104/81%`, `KS=63.8% @ D4`, `AUC=0.905`)* | [v6_p50_confusion_lift_gain.png](docs/assets/screenshots/v6_p50_confusion_lift_gain.png), [v6_p50_gain.png](docs/assets/screenshots/v6_p50_gain.png) |
| **51** | 48 | `pdp_ice_plot` | `v6_pdp_ice` | `X=feature_val`, `Y=predicted_y`, `Color=instance_id` (`Raw ICE` + `Centered c-ICE`) | **PASS** *(12 curves, PDP ±1 SD ribbon, c-ICE pinned cleanly at `y=0`)* | [v6_p51_pdp_ice.png](docs/assets/screenshots/v6_p51_pdp_ice.png), [v6_p51_cice.png](docs/assets/screenshots/v6_p51_cice.png) |
| **52** | 49 | `drift_psi_monitor` | `v6_drift_psi` | `X=feature`, `Y=val`, `Color=split` (+ live click-select on `Utilization`) | **PASS** *(full names `TenureMonths`/`Utilization`/`CreditScore`, staggered `Warn 0.1`/`Alert 0.25`, top-right KPI badge clear of WCAG button)* | [v6_p52_drift_psi.png](docs/assets/screenshots/v6_p52_drift_psi.png) |
| **53** | 50 | `ab_sequential_test` | `v6_ab_sequential` | `X=day_step`, `Y=conversions`, `Y2=visitors`, `Color=variant` | **PASS** *(OBF alpha-spending bounds, `✓ WINNER B @ 5 / p < 0.0001 Lift +26% α = 0.05`)* | [v6_p53_ab_sequential.png](docs/assets/screenshots/v6_p53_ab_sequential.png) |
| **54** | 51 | `consort_flowchart` | `v6_consort_flow` | `X=stage_order`, `Y=count`, `Color=stage_type`, `Repel Label=stage_label` | **PASS** *(horizontally centered, conservation warning caught misbind & vanished on fix; `1,240 → 850`, `68.5%`)* | [v6_p54_consort_flowchart.png](docs/assets/screenshots/v6_p54_consort_flowchart.png) |
| **55** | 52 | `pkpd_vpc_spider` | `v6_pkpd_vpc` | `X=time_hr`, `Y=obs_conc`, `Y2=sim_conc` + **Step 1 `Axis & Reference Lines` card** (`Time post-dose (hr)`, `Plasma conc. (ng/mL)`, `Y=20` `"EC50 Target"`, `Font Scale 1.2`) | **PASS** *(`Cmax: 35 \| Tmax: 2 \| AUC: 414.4`, p5–p95 band + dashed ref line live)* | [v6_p55_pkpd_vpc.png](docs/assets/screenshots/v6_p55_pkpd_vpc.png) |
| **56** | 53 | `heor_ce_plane_ceac` | `v6_heor_ceac` | `X=delta_qaly`, `Y=delta_cost`, `Color=strategy` (`CE Plane` + `CEAC Curve`) | **PASS** *(95% ellipse, `ICER: $44k \| NMB: $2.2k`, `P(CE): 62.5% @ $50k`, haloed quadrant labels)* | [v6_p56_heor_ceac.png](docs/assets/screenshots/v6_p56_heor_ceac.png), [v6_p56_ceac_curve.png](docs/assets/screenshots/v6_p56_ceac_curve.png) |
| **57** | 54 | `candlestick_bollinger` | `v6_candlestick_bb` | `X=bar_idx`, `Y=close_price`, `Y2=open_price` | **PASS** *(candlesticks + BB(20, 2) + RSI-14 sub-panel; badge unclipped `Close: 166.82 · RSI: 54.8 · Return: +14.1% · BB(20, 2)`)* | [v6_p57_candlestick_bollinger.png](docs/assets/screenshots/v6_p57_candlestick_bollinger.png) |
| **58** | 55 | `bullet_vintage_kpi` | `v6_bullet_kpi` | `X=kpi_name`, `Y=actual_val`, `Y2=target_val` | **PASS** *(3-band qualitative ranges, target ticks, dual-encoded variance pills `KPIs: 6 · ▲ Good 5 · ● Sat 1 · ▼ Poor 0`)* | [v6_p58_bullet_vintage.png](docs/assets/screenshots/v6_p58_bullet_vintage.png) |
| **59** | 56 | `process_mining_dfg` | `v6_process_dfg` | `X=case_id`, `Y=ts_hours`, `Color=activity` | **PASS** *(`Variants: 3 · Happy Path: 58% · 8N / 8E`, thick blue happy path + dashed rework loop)* | [v6_p59_process_mining_dfg.png](docs/assets/screenshots/v6_p59_process_mining_dfg.png) |
| **60** | 57 | `ishikawa_oee_rul` | `v6_oee_waterfall` | `X=metric`, `Y=pct` | **PASS** *(OEE Waterfall `100% → -8.5% → -10.8% → -2.9% → 77.8%`, dashed `85%` target)* | [v6_p60_ishikawa_oee_rul.png](docs/assets/screenshots/v6_p60_ishikawa_oee_rul.png) |
| **61** | 58 | `phylo_tree_ggtree` | `v6_phylo_tree` | `X=parent`, `Y=branch_len`, `Color=clade`, `Repel Label=child` (`Rectangular` + `Radial`) | **PASS** *(`Leaves: 8 · Branch Depth: 1 · Hops: 4 · Layout: radial`, all 8 species untruncated)* | [v6_p61_phylo_tree.png](docs/assets/screenshots/v6_p61_phylo_tree.png), [v6_p61_phylo_radial.png](docs/assets/screenshots/v6_p61_phylo_radial.png) |
| **62** | 59 | `scrna_dotplot` | `v6_scrna_dotplot` | `X=cluster`, `Y=mean_expr`, `Y2=pct_expr`, `Color=gene` (+ live click-select on `MS4A1 / B Cells`) | **PASS** *(canonical marker diagonal, Z-score colorbar, `% Expr` legend, click ring + dimming verified)* | [v6_p62_scrna_dotplot.png](docs/assets/screenshots/v6_p62_scrna_dotplot.png), [v6_p62_scrna_tooltip.png](docs/assets/screenshots/v6_p62_scrna_tooltip.png) |
| **63** | 60 | `calendar_policy_suite` | `v6_calendar_policy` | `X=iso_date`, `Y=daily_index` | **PASS** *(`2025 · Active Days: 365 · Total: 15,715.9`, 53×7 viridis heatmap with weekend dips)* | [v6_p63_calendar_policy.png](docs/assets/screenshots/v6_p63_calendar_policy.png) |
| **64** | 46 | `hex_tile_cartogram` | `v6_hex_eu27` | `X=country_code`, `Y=score` (`Auto-Detect`) | **PASS** *(`EU-27 Member States · 27/27 matched` zero-click auto-detect)* | [v6_p64_hex_eu27.png](docs/assets/screenshots/v6_p64_hex_eu27.png) |

### 8 Live Defects & Polish Items Fixed and Re-Verified in `v6.0.1.0`
1. **`confusionLiftGain.ts` (Page 50):** Added `38px` top header clearance above heatmap cells so the summary badge never overlaps cell borders; scaled cell font size for wide canvases (`up to 26px`); added string `row.y2` fallback when `color`/`label` are unset.
2. **`visual.less` (Landing Card):** Added `@media (max-height: 300px)` compact padding and font-size rules so Power BI's initial `280×280` drop tile stays clean and uncluttered.
3. **`driftPsiMonitor.ts` (Page 52):** Added dynamic left margin so long feature names (`TenureMonths`, `Utilization`, `CreditScore`) render untruncated; staggered `Warn 0.1` / `Alert 0.25` threshold labels vertically when closer than `58px`; placed summary KPI badge top-right clear of the WCAG 2.2 button. *(Verified `driftPsi.ts` keeps contracted `eps = 1e-6` per JSDoc.)*
4. **`abSequentialTest.ts` (Page 53):** Switched decision badge to `formatPEquation()` so extreme p-values render as **`p < 0.0001`** instead of `"p = < 0.0001"`.
5. **`consortFlowchart.ts` (Page 54):** Horizontally centered the main spine + exclusion callout block across wide canvases.
6. **`heorCePlaneCeac.ts` (Page 56):** Added `paint-order="stroke"` background halo to all 4 quadrant corner labels (`NW`, `NE`, `SE`, `SW`).
7. **`candlestickBollinger.ts` (Page 57):** Inset top-right summary badge `x` by `10px` so the closing `)` in `BB(20, 2)` never clips the right border.
8. **`phyloTreeGgtree.ts` (Page 61):** Clarified header badge as `Branch Depth: <n> · Hops: <h>` and relaxed radial `labelMargin` cap on wide viewports so all 8 taxon names (`M_tuberculosis`, `S_solfataricus`, `D_melanogaster`) render untruncated.

*(Regression tests added in `visuals/ggbi-studio/tests/v601.regressions.test.ts` (`7/7` green); `v6.mlops.renderers.test.ts` updated (`44/44` green); `6.0.1.0.pbiviz` re-imported live via `Update` and all patched pages visually re-verified inside Power BI Desktop.)*

---

## `v6.1 / v7.0.0 → v7.0.1` Live Power BI Desktop Stress Test (Pages 65–74 — Option 1 UX + 10 New v7 Presets)

All **Option 1 (`v6.1`) Platform & UX Multiplier** features (in-canvas searchable **`Quick Preset Browser (70)`** with 1-click `host.persistProperties` switching, **`powerbi_theme`** report theme palette + dynamic `Data Colors (Series Overrides)`, `yScaleType` `linear`/`log10`/`sqrt`, `reverseY`, `showDataLabels`, legend click-to-highlight, and Silent Tuple-Deduplication Detector pill) and all **10 new `ggBI Studio v7.0` presets (Presets 61–70)** across **11 domains** (`@ggbi/survey-econ` + 5 existing-domain upgrades) were loaded via `datasets/load_v7_tables.tmdl` (`Tables (76)` total) and live-tested inside Power BI Desktop using `cua-driver`, followed by **8 live polish fixes** shipped in **`v7.0.1.0`** (`357,668` B, SHA-256 `7DBA25528EF66B74EEFA0247C0535F8604743A8CB826638DB4F025B0C0A9CCBE`, saved `datasets/ggBI_StressTest.pbix` **`1,794,237` B**, **`74` pages**).

### Live Verification Matrix (`v7.0.1.0`)
| Page | # | Preset / UX Feature | Dataset | Field Wells / Modes Verified | Result (`v7.0.1.0`) | Evidence Screenshot |
|---|---|---|---|---|---|---|
| — | UX | `Quick Preset Browser (70)` | *(unbound)* | Search box, 12 domain pills (`Survey` filter), 1-click `host.persistProperties` switch to `likert_diverging` | **PASS** *(`safe center` + `overflow-y: auto` for compact drop tiles)* | [v7_p00_landing_picker.png](docs/assets/screenshots/v7_p00_landing_picker.png) |
| — | UX | `powerbi_theme` + `Data Colors` | `v7_bump_langs` | `Palette = Power BI Report Theme`, dynamic `series1..series8` overrides (`TypeScript`, `Python`, `JavaScript`, `Rust`, `SQL`, `R`) | **PASS** | [v7_ux_theme_colors.png](docs/assets/screenshots/v7_ux_theme_colors.png) |
| **65** | 61 | `likert_diverging` | `v7_likert_survey` | `X=item`, `Y=resp_count`, `Color=response` | **PASS** *(untruncated `"Strongly Disagree"` & all 8 Y-axis survey items, `+75%..+28%` Net)* | [v7_p65_likert.png](docs/assets/screenshots/v7_p65_likert.png) |
| **66** | 62 | `bump_rank_chart` | `v7_bump_langs` | `X=period`, `Y=rank`, `Color=series` | **PASS** *(6 smooth splines + bold endpoint badges)* | [v7_p66_bump.png](docs/assets/screenshots/v7_p66_bump.png) |
| **67** | 63 | `event_study_did` | `v7_event_study_did` | `X=rel_time`, `Y=estimate`, `Y2=se` | **PASS** *(`Pre-trend Wald: p = 0.9805 (Parallel ✓)`, `Post ATT: 0.785 (p < 0.0001)`)* | [v7_p67_event_study_did.png](docs/assets/screenshots/v7_p67_event_study_did.png) |
| **68** | 64 | `coef_multi_model` | `v7_coef_models` | `X=term`, `Y=estimate`, `Y2=se`, `Color=model` | **PASS** *(dodged 90%/95% CIs, filled vs hollow significance)* | [v7_p68_coef_multimodel.png](docs/assets/screenshots/v7_p68_coef_multimodel.png) |
| **69** | 65 | `mmm_saturation_curve` | `v7_mmm_saturation` | `X=spend_k`, `Y=incremental_rev_k`, `Color=channel` | **PASS** *(4 Hill curves, wider legible legend `R²=0.99–1, mROI=0.15–0.73`)* | [v7_p69_mmm_saturation.png](docs/assets/screenshots/v7_p69_mmm_saturation.png) |
| **70** | 66 | `parallel_coords` | `v7_parallel_penguins` | `X=dimension`, `Y=measure_val`, `Color=species`, `Label=penguin_id` | **PASS** *(4D Palmer Penguins, bold medians, crisp white halos on min/max ticks)* | [v7_p70_parallel_coords.png](docs/assets/screenshots/v7_p70_parallel_coords.png) |
| **71** | 67 | `method_comparison_pb` | `v7_method_comp_pb` | `X=ref_method`, `Y=test_method` (`Passing-Bablok` + `Deming λ=1`) | **PASS** *(`PaBa: y = 1.071x - 0.236`, Cusum `p = 0.5860`; `Deming: y = 1.06x - 0.142`, Cusum `p = 0.6938`)* | [v7_p71_passing_bablok.png](docs/assets/screenshots/v7_p71_passing_bablok.png), [v7_p71_deming.png](docs/assets/screenshots/v7_p71_deming.png) |
| **72** | 68 | `bivariate_hex_map` | `v7_bivariate_us` | `X=state`, `Y=median_income_k`, `Y2=renewable_pct` | **PASS** *(51 US states `teal_plum` 3×3 matrix, enlarged `cell=32` legend)* | [v7_p72_bivariate_hex.png](docs/assets/screenshots/v7_p72_bivariate_hex.png) |
| **73** | 69 | `taylor_diagram` | `v7_taylor_cmip6` | `X=observed_anom`, `Y=predicted_anom`, `Label=model` | **PASS** *(6 CMIP6 models, RMSD arcs, ★ ref, extra bottom clearance under `"Standard Deviation"`)* | [v7_p73_taylor_diagram.png](docs/assets/screenshots/v7_p73_taylor_diagram.png) |
| **74** | 70 | `regression_diagnostics` | `v7_lm_diagnostics_mtcars` | `X=wt_1000lbs`, `Y=mpg`, `Label=car_model` | **PASS** *(4-panel `plot(lm)`, clean `gapY=68` separation, 2-decimal `Leverage (h)` ticks, `ggrepel-ts` zero-overlap influential labels across all 4 panels incl. Normal Q-Q)* | [v7_p74_lm_diagnostics.png](docs/assets/screenshots/v7_p74_lm_diagnostics.png) |

### 8 Live Polish Fixes Re-Verified in `v7.0.1.0`
1. **`visual.less` (Landing Browser):** Switched `.ggbi-landing` to `justify-content: safe center; overflow-y: auto;` to prevent top-clipping inside tiny `280×280` drop tiles.
2. **`likertDiverging.ts` (Page 65):** Widened `labelPadLeft` (`180 → 220`), scaled `maxItemChars`, expanded legend truncation (`16 → 24`), font (`9.5 → 10`), and spacing (`130 → 175`) so `"Strongly Disagree"` and all 8 survey item names render untruncated.
3. **`mmmSaturationCurve.ts` (Page 69):** Expanded legend truncation (`14 → 16`), font (`9 → 10`), and spacing (`230 → 280`).
4. **`parallelCoords.ts` (Page 70):** Added background stroke halo (`stroke-width: 2.6, paint-order: stroke`) behind vertical axis min/max labels.
5. **`bivariateHexMap.ts` (Page 72):** Scaled up wide-viewport 3×3 bivariate legend (`cell = 32`, `legReserve = 168`, `legFont = 10.5`, axis truncation `18` chars).
6. **`taylorDiagram.ts` (Page 73):** Increased `padBottom` (`26 → 34`) and shifted `"Standard Deviation"` x-label down (`originY + 23 → originY + 29`).
7. **`regressionDiagnostics.ts` (Page 74 — spacing & precision):** Increased `gapY` (`44 → 68`), `gapX` (`46 → 50`), adjusted `cellH`, and set `xDecimals = 2` on `Leverage (h)` ticks (`0.05`, `0.1`, `0.15`, `0.2`).

---

## `v7.1 / v8.0.0 → v8.0.1` Live Power BI Desktop Stress Test (Pages 75–84 — Universal Depth UX + 10 New v8 Presets)

All **`v7.1` Universal Depth & UX Sweep** features (universal `formatPbiValue()` tooltips & ticks, DAX hex conditional color pass-through, `categorySort`, data-bound `ggrepel-ts` `annotationsJson` callouts, bound `?` Field-Mapping & Quick-Switch Drawer, Hybrid Canvas2D expansion to 10 renderers) and all **10 new `ggBI Studio v8.0` presets (Presets 71–80)** across **13 domains** (`@ggbi/esg-ops` + 4 surgical existing-domain upgrades) were loaded via `datasets/load_v8_tables.tmdl` (`Tables (86)` total) and live-tested inside Power BI Desktop using `cua-driver`, followed by **8 real live polish fixes** (plus the `drawCustomReferenceLines` early-return root-cause fix unlocking `annotationsJson` across all 35+ presets!) shipped in **`v8.0.1.0`** (`398,300` B, SHA-256 `E0D576B6A82ED5B2BFF9536D25A2D8F8B067A2D10C0B652567A0CE0F44E69C8D`, saved `datasets/ggBI_StressTest.pbix` **`1,899,590` B**, **`84` pages**).

### Live Verification Matrix (`v8.0.1.0`)
| Page | # | Preset / UX Feature | Dataset | Field Wells / Modes Verified | Result (`v8.0.1.0`) | Evidence Screenshot |
|---|---|---|---|---|---|---|
| **74** | UX | `?` Field-Mapping & Quick-Switch Drawer | `v7_lm_diagnostics_mtcars` | Toggle `?`, inspect bound role checkmarks + searchable 80-preset list | **PASS** *(fixed `.ggbi-landing-search` vertical flex stretch hiding buttons)* | [v8_ux_guide_drawer.png](docs/assets/screenshots/v8_ux_guide_drawer.png) |
| **75** | UX | `annotationsJson` + `Show Data Labels` | `v8_macc_decarb` | `Show Data Labels = On`, `[{"x":150,"y":8,"text":"Net-Zero Tipping Point","color":"#D55E00"}]` | **PASS** *(fixed `drawCustomReferenceLines` early return + wired `drawValueDataLabels`)* | [v8_ux_annotations_sort.png](docs/assets/screenshots/v8_ux_annotations_sort.png) |
| **75** | 71 | `macc_abatement` | `v8_macc_decarb` | `X=measure`, `Y=abatement_kt`, `Y2=cost_usd_per_t`, `Color=category` | **PASS** *(`Total: 574 kt \| Savings: 165 kt \| ≤$50: 431 kt`, dashed `$50/t` line)* | [v8_p75_macc.png](docs/assets/screenshots/v8_p75_macc.png) |
| **76** | 72 | `energy_sankey_balance` | `v8_energy_sankey` | `X=source_node`, `Y=mwh_flow`, `Color=target_node` | **PASS** *(fixed useful efficiency: `In: 1,000 \| Out: 1,000 \| Loss: 305 \| Eff: 69.5%`)* | [v8_p76_energy_sankey.png](docs/assets/screenshots/v8_p76_energy_sankey.png) |
| **77** | 73 | `load_duration_carpet` | `v8_grid_load_hourly` | `X=day_label`, `Y=load_mw`, `Y2=hour_of_day` (`Carpet` + `Load Duration Curve`) | **PASS** *(KPI pill clear of colorbar tick, `Base95: 265.3`, right-aligned `Peak P05: 540.6`)* | [v8_p77_load_carpet.png](docs/assets/screenshots/v8_p77_load_carpet.png), [v8_p77_load_duration.png](docs/assets/screenshots/v8_p77_load_duration.png) |
| **78** | 74 | `hr_nine_box` | `v8_hr_nine_box` | `X=perf_score`, `Y=potential_score`, `Color=department`, `Y2=employee_id` | **PASS** *(`n=60 \| Top Talent: 10%`, top-left `department` legend pill added)* | [v8_p78_hr_nine_box.png](docs/assets/screenshots/v8_p78_hr_nine_box.png) |
| **79** | 75 | `pay_equity_band` | `v8_pay_equity` | `X=job_grade`, `Y=annual_pay_usd`, `Color=cohort`, `Y2=staff_id` | **PASS** *(`R²=0.86 \| Max Gap: 7% (p<0.001) \| Out-of-band: 6`)* | [v8_p79_pay_equity.png](docs/assets/screenshots/v8_p79_pay_equity.png) |
| **80** | 76 | `abc_xyz_matrix` | `v8_supply_abc_xyz` | `X=sku_id`, `Y=annual_value_usd`, `Y2=demand_cv`, `Color=category` | **PASS** *(`SKUs: 40 \| AX: 42.6% \| AZ: 1`, red-bordered `AZ` alert cell)* | [v8_p80_abc_xyz.png](docs/assets/screenshots/v8_p80_abc_xyz.png) |
| **81** | 77 | `edish_hys_law` | `v8_edish_dili` | `X=alt_x_uln`, `Y=tbl_x_uln`, `Color=treatment_arm`, `Y2=subject_id` | **PASS** *(`Hy's Law: 2 (2.2%)`, auto-repelled `SUBJ-004`/`011` & Temple IDs via `y2Label`)* | [v8_p81_edish_hys_law.png](docs/assets/screenshots/v8_p81_edish_hys_law.png) |
| **82** | 78 | `epi_curve_rt` | `v8_epi_curve_rt` | `X=epi_date`, `Y=daily_cases` | **PASS** *(`Total: 1,703 \| Peak: 118 \| Latest Rt: 0.51 [0.34–0.7]`, Cori 95% CrI)* | [v8_p82_epi_curve_rt.png](docs/assets/screenshots/v8_p82_epi_curve_rt.png) |
| **83** | 79 | `splom_pairs` | `v8_splom_iris` | `X=feature_name`, `Y=feature_val`, `Color=species`, `Y2=flower_id` | **PASS** *(1-click `y2Label` binding renders full 4×4 Iris KDE/OLS/corr matrix)* | [v8_p83_splom_pairs.png](docs/assets/screenshots/v8_p83_splom_pairs.png) |
| **84** | 80 | `bode_nyquist_freq` | `v8_bode_rlc_filter` | `X=freq_rad_s`, `Y=mag_db`, `Y2=phase_deg`, `Color=controller` (`Bode` + `Nyquist`) | **PASS** *(`PM: 27.3° \| GM: 6.1 dB \| STABLE`, full untruncated controller legend)* | [v8_p84_bode.png](docs/assets/screenshots/v8_p84_bode.png), [v8_p84_nyquist.png](docs/assets/screenshots/v8_p84_nyquist.png) |

### 8 Live Polish Fixes & Root-Cause Fixes Re-Verified in `v8.0.1.0`
1. **`style/visual.less` (`?` Drawer):** Added `.ggbi-guide-switch .ggbi-landing-search { flex: 0 0 auto; width: 100%; max-width: none; }` so the 200px flex-basis stops stretching vertically and pushing quick-switch buttons out of view.
2. **`svgHelpers.ts` + `maccAbatement.ts` (`annotationsJson` & Data Labels):** Fixed `drawCustomReferenceLines()` returning early before `renderDataAnnotations()` whenever `refLineX`/`refLineY` weren't set (unlocks `Callout Annotations JSON` across all 35+ presets!), and wired `drawValueDataLabels()` inside `maccAbatement.ts`.
3. **`packages/ggbi-esg-ops/src/energySankey.ts` (`Eff` KPI):** Changed `conservationPct` to useful output `((totalOutput - totalLoss) / totalInput) * 100` when explicit loss sinks exist (`Eff: 69.5%` instead of `100%` on `v8_energy_sankey`).
4. **`loadDurationCarpet.ts` (Page 77):** Aligned Carpet KPI pill to `gridRect.x + gridRect.width` clear of the `584.1` colorbar top tick, clarified `P95` → `Base95`, and right-aligned Load Duration `Peak P05: 540.6` (`text-anchor="end"`).
5. **`hrNineBox.ts` (Page 78):** Added compact top-left `department` legend pill when `color` has `2..8` groups + `y2Label` fallback.
6. **`edishHysLaw.ts` (Page 81):** Added `y2Label` fallback for automatic `ggrepel-ts` subject IDs (`SUBJ-004`, `SUBJ-011`, Temple's Corollary) and nudged `2× ULN`/`3× ULN` labels off axis ticks.
7. **`packages/ggbi-core/src/types.ts` + `dataMapper.ts` + `splomPairs.ts` + `payEquityBand.ts` (Page 83):** Added optional `y2Label?: string | null` preserving string text auto-assigned by Power BI into `Y2`; unlocked 1-click checkbox binding on `splom_pairs` (full 4×4 Iris matrix rendered instantly!).
8. **`bodeNyquistFreq.ts` (Page 84):** Widened controller legend truncation (`16 → 30` chars on non-compact viewports) so full `Loop K=4 (Stable)` and `Loop K=6.5 (Tight PM)` labels display without ellipsis.

*(Regression tests added in `visuals/ggbi-studio/tests/v801.regressions.test.ts` (`8/8` green) and `packages/ggbi-esg-ops/tests/esgOps.test.ts` (`6/6` green); `8.0.1.0.pbiviz` re-imported live via `Update` → `OK` and all 8 patched pages visually re-verified inside Power BI Desktop.)*

---

## `v8.1 / v9.0.0 → v9.0.1` Live Power BI Desktop Stress Test (Pages 85–90 — Wide-Table Auto-Unpivot, Depth Sweep & 4 New v9 Presets)

All **`v8.1` Universal Platform Depth** upgrades (optional multi-column **`Features / Values (Wide)`** role with zero-Power-Query auto-unpivot, `y2Label` fallback across 8 multi-role renderers, styling/format helper wiring on 5 renderers, and LTTB + Hybrid Canvas2D + clickable legend/`formatRoleValue` on 5 heavy renderers), the **84-Preset R + Python PBIP Auto-Migrator**, and the **4 new `ggBI Studio v9.0` presets (Presets 81–84)** inside existing zero-dep packages (`@ggbi/core`, `@ggbi/reliability`, `@ggbi/network`, `@ggbi/spc`) were loaded via `datasets/load_v9_tables.tmdl` (`Tables (92)` total) and live-tested inside Power BI Desktop using `cua-driver`, followed by **4 live defects + 1 empty-state hint** patched in **`v9.0.1.0`** (`425,659` B, SHA-256 `4DECD25AC80563EC462F92C327B5659835657C6739BB10E82D14A279E82A6650`, saved `datasets/ggBI_StressTest.pbix` **`1,966,384` B**, **`90` pages**). Existing **Page 75 (`macc_abatement`)** was also regression-verified on `9.0.0.0` before adding Pages 85–90.

### Live Verification Matrix (`v9.0.1.0`)
| Page | # | Preset / UX Feature | Dataset | Field Wells / Modes Verified | Result (`v9.0.1.0`) | Evidence Screenshot |
|---|---|---|---|---|---|---|
| **85** | UX | Wide-Table Auto-Unpivot (`splom_pairs`) | `v9_wide_sensors` | `Features (Wide)=PetalLength, SepalWidth`, `Color=Species` | **PASS** *(2×2 SPLOM `r = -0.54***, n = 90`, bimodal & Gaussian KDEs, OLS — zero Power Query unpivot)* | [v9_ux_wide_unpivot.png](docs/assets/screenshots/v9_ux_wide_unpivot.png) |
| **86** | 81 | `multi_axis_strip` | `v9_wide_sensors` | `X=Time_Idx`, `Features (Wide)=Flow_Lpm, Pressure_Bar, Speed_RPM, Temp_C` | **PASS** *(4 staggered color-coded independent Y-axes, zero overlap)* | [v9_p85_multi_axis_strip.png](docs/assets/screenshots/v9_p85_multi_axis_strip.png) |
| **87** | 82 | `smith_chart` | `v9_rf_smith` | `X=R_ohm`, `Y=X_ohm`, `Y2/Color=Sweep`, `Label=Freq_GHz` | **PASS** *(2 clean sweeps `Patch_Antenna`/`PI_Matched`, haloed VSWR 1.5/2/3 rings, `ggrepel-ts` freq labels, `Z₀ = 50Ω (norm) · Min VSWR = 1 · Best RL = 120 dB`)* | [v9_p86_smith_chart.png](docs/assets/screenshots/v9_p86_smith_chart.png) |
| **88** | 83 | `od_flow_map` | `v9_od_flows` | `X=Origin`, `Y=Volume`, `Color=Dest`, `Size=Hub_Weight`, `Y2=Mode` | **PASS** *(full-canvas offline world continents, 22 curved bidirectional Air/Sea arcs, 21 hubs, collision-free IATA labels, `10,440` total)* | [v9_p87_od_flow_map.png](docs/assets/screenshots/v9_p87_od_flow_map.png) |
| **89** | 84 | `doe_effects_rsm` (Half-Normal) | `v9_doe_effects` | `X=Effect_Label`, `Y=Effect_Estimate` | **PASS** *(`PSE=1.05 · ME=2.7 · SME=5.48 · Active=4/15`, red diamonds, zero label overlap)* | [v9_p88_doe_half_normal.png](docs/assets/screenshots/v9_p88_doe_half_normal.png) |
| **90** | 84 | `doe_effects_rsm` (RSM Contour) | `v9_doe_rsm` | `X=Temp_C`, `Y=Yield_Pct`, `Y2=Pressure_Bar` | **PASS** *(filled viridis surface `47→92.3`, CCD points, haloed `MAXIMUM (92.3)` at `(173.4, 2.4)`, `R² = 0.997 · RMSE = 0.32`)* | [v9_p88_doe_rsm_contour.png](docs/assets/screenshots/v9_p88_doe_rsm_contour.png) |

### 4 Live Defects & 1 Empty-State Hint Fixed and Re-Verified in `v9.0.1.0`
1. **`odFlowMap.ts` (Page 88):** Normalized `[0, 1]` world-outline coordinates were drawn directly as pixel values → scaled all polygons, arcs, Bezier control points, and hubs by `mapW` and `mapH`.
2. **`doeEffectsRsm.ts` (Page 90):** `drawAxesAndGrid()` painted an opaque `.ggbi-panel-bg` rectangle over `ggbi-rsm-grid` → moved `drawAxesAndGrid()` before `gridG`, added `paintOrder: "stroke fill"` halo on `MAXIMUM (92.3)`, and adjusted colorbar label spacing.
3. **`multiAxisStrip.ts` (Page 86):** Adjacent top Y-axis spine titles touched → widened `axisSlotW` (`50 → 66`), added `+12` right margin, staggered outer spine titles (`plotY - 15` vs `plotY - 5`), and nudged legend start right.
4. **`smithChart.ts` (Page 87):** 1-click checkboxes assigned `Sweep → Y2` and `Label → Color` → added smart `y2Label` swap when `Label` is unbound and `y2Label` has fewer distinct groups than `Color`, haloed `VSWR` labels, and capped legend at 10 items (`+N more`) with `tx - 108`.
5. **`splomPairs.ts` (Empty-State Hint):** Updated empty-state prompt to mention `"Features / Values (Wide)"`.

*(Regression tests added in `visuals/ggbi-studio/tests/v901.regressions.test.ts` (`5/5` green), `v81.platform.test.ts` (`4/4` green), and `v9.renderers.test.ts` (`5/5` green); `9.0.1.0.pbiviz` re-imported live via `Update` → `Import successful` and all patched pages visually re-verified inside Power BI Desktop.)*
