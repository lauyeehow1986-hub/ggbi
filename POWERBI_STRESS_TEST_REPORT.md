# `ggBI Studio` — Live Power BI Desktop Stress-Test Report

**Date:** 2026-12-26  
**Overall Result:** **PASS (11/11 pages, 11/11 open-source datasets, 10/10 presets, 0 crashes, 0 visual error icons)**

---

## 1. Test Environment & Artifacts

| Item | Detail |
|---|---|
| Host Application | Microsoft Power BI Desktop `v2.157.1354.0` (`cvSandboxPack.html` CSP sandbox, `privileges: []`) |
| Automation Driver | `cua-driver` Computer Use MCP (live UIA + foreground pixel verification) |
| Custom Visual Binary | `ggBIStudioA1B2C3D4E5F64789ABCD1234567890EF.1.1.0.0.pbiviz` (**Release `v1.1.0`** — [Download from GitHub Releases](https://github.com/lauyeehow1986-hub/ggbi/releases/tag/v1.1.0)) |
| Saved Stress-Test Workbook | `ggBI_StressTest.pbix` (`v1.1.0.0`, 11 report pages, all 11 tables loaded via TMDL `summarizeBy: none` — [Download from GitHub Releases](https://github.com/lauyeehow1986-hub/ggbi/releases/tag/v1.1.0)) |
| Certification & Audit Status | `pbiviz package --certification-audit` = **0 errors** (*"No external requests found in the visual."*), `eslint` = **0 errors / 0 warnings**, `tsc` = **0 errors**, `npm audit --audit-level=moderate` = **0 vulnerabilities** (see [CERTIFICATION_REPORT.md](CERTIFICATION_REPORT.md)) |

---

## 2. Full 11-Page / 11-Dataset / 10-Preset Verification Matrix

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
