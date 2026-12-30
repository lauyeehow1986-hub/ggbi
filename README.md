# ggBI Studio

**Pure TypeScript Grammar-of-Graphics & `ggrepel-ts` Power BI Custom Visual Suite**  
Built for the **May 2027 Microsoft Power BI R & Python Visuals Retirement** — zero R, zero Python, zero network calls (`privileges: []`).

[![Release](https://img.shields.io/github/v/release/lauyeehow1986-hub/ggbi?color=0072B2)](https://github.com/lauyeehow1986-hub/ggbi/releases/tag/v7.0.1)
[![License: MIT](https://img.shields.io/badge/License-MIT-009E73.svg)](LICENSE)
[![Power BI API](https://img.shields.io/badge/Power%20BI%20API-v5.11-F2C811?logo=powerbi&logoColor=000)](visuals/ggbi-studio/pbiviz.json)
[![Privileges](https://img.shields.io/badge/privileges-%5B%5D%20Zero%20Network-10b981)](CERTIFICATION_REPORT.md)
[![npm audit](https://img.shields.io/badge/npm%20audit-0%20vulnerabilities-10b981)](CERTIFICATION_REPORT.md)
[![Live Showcase](https://img.shields.io/badge/GitHub%20Pages-Live%20Showcase-0f172a)](https://lauyeehow1986-hub.github.io/ggbi/)

---

## Downloads (Release `v7.0.1` — 70-Preset Suite Across 11 Domains, Live-Verified 74/74 Pages)

- **Interactive Showcase & Gallery:** [https://lauyeehow1986-hub.github.io/ggbi/](https://lauyeehow1986-hub.github.io/ggbi/) *(85 live Power BI Desktop screenshots · [Privacy Policy](https://lauyeehow1986-hub.github.io/ggbi/privacy.html) · [EULA](https://lauyeehow1986-hub.github.io/ggbi/eula.html))*
- **Power BI Custom Visual (`.pbiviz` v7.0.1.0):** [Download `ggBIStudio...7.0.1.0.pbiviz`](https://github.com/lauyeehow1986-hub/ggbi/releases/tag/v7.0.1) *(357,668 B — SHA-256 `7DBA25528EF66B74EEFA0247C0535F8604743A8CB826638DB4F025B0C0A9CCBE`; 100% Free MIT Community Edition; **70 presets across 11 domains** adding `@ggbi/survey-econ`, Parallel Coords, Passing-Bablok/Deming, Bivariate Hex Map, Taylor Diagram, and 4-Panel `plot(lm)` Diagnostics w/ `ggrepel-ts`; Option 1 UX Multiplier with searchable `Quick Preset Browser (70)`, `powerbi_theme` + dynamic `Data Colors`, `log10`/`sqrt`/`reverseY`/data labels, legend highlight, and dedup pill; **8 live `v7.0.1.0` polish fixes**; `apiVersion: 5.11.0`; 6 locales; audited with `pbiviz package --certification-audit`: **0 errors**, `"No external requests found in the visual."`)*
- **74-Page Demo & Stress-Test Workbook (`.pbix`):** [Download `ggBI_StressTest.pbix`](https://github.com/lauyeehow1986-hub/ggbi/releases/tag/v7.0.1) *(76 open-source/synthetic non-PHI tables preloaded, `1,794,237` B)*
- **AppSource Submission Guide:** [APPSOURCE_SUBMISSION_GUIDE.md](APPSOURCE_SUBMISSION_GUIDE.md) *(with `appsource-assets/logo-300x300.png` & 5× `1366×768` PNG screenshots)*

---

## Why `ggBI Studio`?

Microsoft announced on **November 9, 2026** that built-in Power BI R and Python visuals (and R-powered AppSource visuals) retire in **May 2027**. `ggBI Studio` replaces static 72-DPI R/`ggplot2` PNGs with a **100% pure TypeScript** Power BI visual (`pbiviz` v7 / API v5.10+):

- **Full Power BI Interactivity:** Cross-filtering (`ISelectionManager`), modern & report-page tooltips (`ITooltipService`), context menus, bookmarks, High Contrast mode, and keyboard navigation (`Tab`/`Enter`/`Space`).
- **CSP-Safe `ggrepel-ts` Label Engine:** Port of Slowikowski's force-directed repulsion + Hookean anchor spring + spatial hash grid + ray-AABB leader-line clipping + `maxOverlaps` pruning + deterministic Mulberry32 PRNG.
- **Hybrid SVG + Canvas2D Rendering:** Vector SVG for crisp PDF/PPTX exports; auto-switches to Canvas2D above `2,500` marks/cells with segmented `fetchMoreData` loading (default `10,000`, configurable up to `100,000`).
- **AppSource Certification Ready:** `privileges: []`, zero `eval`/`new Function`, zero `.innerHTML`/`.outerHTML`/`document.write()`, zero `Math.random()`, `IVisualEventService` rendering lifecycle, `eslint-plugin-powerbi-visuals` (0 errors / 0 warnings), and `0` npm vulnerabilities.

---

## Live Power BI Desktop Showcase (`v1.1.0`)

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

*Explore all 13 live screenshots (including `diamonds` 53,940-row Canvas2D, Conversion Funnel, Raincloud `coord_flip`, Ridgeline, and Violin + Slicer Cross-Filter) on the [GitHub Pages Gallery →](https://lauyeehow1986-hub.github.io/ggbi/)*

---

## 10 Presets (`ggplot2` → `ggBI Studio`)

| # | R / `ggplot2` Equivalent | Preset (`chartConfig.preset`) | Recommended Field Wells |
|---|---|---|---|
| 1 | `geom_point` + `geom_smooth` + `ggrepel` | `scatter_repel` | `X`, `Y`, `Color`, `Size`, `Repel Label`, `Label Priority` |
| 2 | `FunnelPlotR::funnel_plot` (Spiegelhalter 2005) | `funnel_spiegelhalter` | `Y` (Numerator), `Y2` (Denominator / Expected), `Color`, `Repel Label` |
| 3 | `ggplot2` stepped funnel | `funnel_conversion` | `X` (Stage), `Y` (Count), `Color` |
| 4 | `ComplexHeatmap::Heatmap` / `pheatmap` | `heatmap_clustered` | `X` (Column), `Y` (Value), `Color` / `Repel Label` (Row) |
| 5 | `ggdist::stat_halfeye` + boxplot + raindrops | `raincloud` | `X` (Group), `Y` (Value), `Color` |
| 6 | `ggridges::geom_density_ridges` | `ridgeline` | `X` (Group), `Y` (Value), `Color` (Group) |
| 7 | `geom_violin` + `ggbeeswarm::geom_sina` | `violin_beeswarm` | `X` (Group), `Y` (Value), `Color` |
| 8 | `survival::survfit` + `survminer::ggsurvplot` | `kaplan_meier` | `X` (Time), `Y` (Event `0/1`), `Color` (Strata) *(bind ID to `Tooltips`)* |
| 9 | `metafor` / `forestplot` / `ggforest` | `forest_plot` | `X` / `Repel Label` (Study), `Y` (Effect), `Y2` (SE) |
| 10 | `blandr` / Bland-Altman & slopegraph | `bland_altman` | Bland-Altman: `Y`, `Y2`, `Repel Label` *(leave `X` empty)* · Dumbbell: `X` (Category), `Y`, `Y2`, `Color` |

Full side-by-side R migration recipes live in [R_TO_GGBI_MIGRATION_GUIDE.md](R_TO_GGBI_MIGRATION_GUIDE.md).

---

## 5-Step Install in Power BI Desktop

1. Download `ggBIStudioA1B2C3D4E5F64789ABCD1234567890EF.7.0.1.0.pbiviz` from the [v7.0.1 Release](https://github.com/lauyeehow1986-hub/ggbi/releases/tag/v7.0.1).
2. Open **Power BI Desktop**.
3. In the **Visualizations** pane, select **`...`** → **Import a visual from a file** → confirm **Import**.
4. Drag fields into `X`, `Y`, `Y2`, `Color`, `Size`, `Repel Label`, `Label Priority`, `Facet Row`, `Facet Column`, and `Tooltips`.
5. Pick your chart preset, theme (`minimal`, `bw`, `classic`, `light`, `dark`, `pubr`), and colorblind-safe palette (`viridis`, `cividis`, `inferno`, `plasma`, `Okabe-Ito`, `RdBu`) under **Format visual → Grammar & Theme**.

---

## Monorepo Architecture

| Path | Description |
|---|---|
| `packages/ggbi-core/` | Layered Grammar IR (`GGSpec`), scales (`linear`, `log10`, `sqrt`, `band`, `time`), perceptual palettes, `facet_wrap`/`facet_grid`, and themes + High Contrast override |
| `packages/ggbi-repel/` | CSP-safe `ggrepel-ts` physics engine: Mulberry32 PRNG, 2D spatial hash grid, box–box/box–point repulsion, Hookean spring, `maxOverlaps`, ray-AABB leader lines |
| `packages/ggbi-stats/` | Pure TypeScript stats: Spiegelhalter (2005) funnel + overdispersion, Gaussian/Epanechnikov KDE (`nrd0`), OLS & LOESS, `ml-hclust` Ward/complete/average dendrograms, Kaplan-Meier (Greenwood CI + log-rank + At-Risk table), Fixed/DerSimonian-Laird Forest meta-analysis, Bland-Altman (`t`-based 95% CIs) |
| `packages/ggbi-clinical/` | Track 1 Clinical & Biostatistics: Sun & Xu (2014) Fast DeLong ROC/PR, Welch `t`, tie-corrected Mann-Whitney, Kruskal-Wallis, BH/Holm, RECIST Oncology Waterfall+Swimmer, UpSet |
| `packages/ggbi-spc/` | Track 2 SPC & Quality Improvement: XmR, Xbar-R/S, `p`/`np`/`c`/`u`, Laney `p'`/`u'`, EWMA, Tabular CUSUM, 8 Nelson/WE/Anhøj/NHS MDC rules, phase re-basing |
| `packages/ggbi-analytics/` | Track 3 General Analytics: Clustered Correlation, Jacobi PCA, seeded UMAP, SHAP beeswarm/waterfall, Alluvial & Mosaic residuals, 2D KDE grid, safe Grammar JSON overlay |
| `packages/ggbi-migrator/` | Enterprise Node CLI scanning `.pbip`/`PBIR` for retiring `scriptVisual`/`pythonVisual` and emitting schema-valid `visualContainer/2.0.0` `ggBI` migration patches |
| `visuals/ggbi-studio/` | Power BI `IVisual` (API `v5.10`), all **20 preset renderers**, `d3-brush` lasso, Hybrid SVG+Canvas2D, Bookmarks, Visual Calculations, `IVisualLicenseManager` |
| `scripts/export-certification-branch.mjs` | Exports a standalone single-visual `certification` snapshot (vendoring `@ggbi/*` under `src/vendor/`) ready for Microsoft Partner Center submission |
| `mcp-server/` | Companion TypeScript MCP server (`ggbi-mcp`) with tools for `ggrepel-ts` benchmarking, statistical oracle validation, capabilities scaffolding, certification auditing, and R script migration analysis |
| `docs/` | Self-contained GitHub Pages showcase site + curated live Power BI screenshots |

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

## Roadmap v3 — Implemented (`v2.0.0`)

All 3 expansion tracks and the enterprise PBIP/PBIR migrator CLI are now shipped on `main` and certified-ready in `v2.0.0`:

- **Track 1 — Clinical & Biostatistics Pack (Presets 11–14):** Significance brackets (`ggsignif`/`rstatix`), combined Oncology Waterfall + Swimmer (RECIST `-30%`/`+20%`), Multi-Model ROC/PR (**Sun & Xu 2014 Fast DeLong**, max delta `1.000e-8`), interactive UpSet plot, and 5 `ggsci` palettes (NPG, Lancet, NEJM, JAMA, JCO).
- **Track 2 — SPC & Quality Improvement Engine (Preset 15):** XmR, $\bar{X}$-R, $\bar{X}$-S, p/np/c/u, **Laney p'/u'**, EWMA, Tabular CUSUM, **8 Nelson Rules**, Western Electric 4 Rules, **Anhøj Run-Chart Rules**, phase re-basing, and **NHS Making Data Count** icons (max delta `0` vs oracle).
- **Track 3 — General Analytics, Interactivity & Licensing (Presets 16–20):** Clustered Correlation Matrix, PCA/seeded UMAP Biplot + 95% ellipses, SHAP Beeswarm/Waterfall, Alluvial & Mosaic, Hexbin/2D Contour, `d3-brush` lasso, Bookmark `registerOnSelectCallback`, Dual-Mode Grammar JSON, and `IVisualLicenseManager` freemium stub.
- **Enterprise Migrator CLI (`packages/ggbi-migrator`):** Verified 6/6 detection & schema-valid PBIR patching across R & Python fixtures.

See [MIGRATION_AND_BENCHMARK_REPORT.md](MIGRATION_AND_BENCHMARK_REPORT.md), [ROADMAP_NEXT_PHASE_V3.md](ROADMAP_NEXT_PHASE_V3.md), and [CERTIFICATION_REPORT.md](CERTIFICATION_REPORT.md) for full results and CLI usage.

---

## Reports & Documentation

- [POWERBI_STRESS_TEST_REPORT.md](POWERBI_STRESS_TEST_REPORT.md) — 11-page live Power BI Desktop stress test + `v1.1.0.0` visual polish verification
- [CERTIFICATION_REPORT.md](CERTIFICATION_REPORT.md) — Microsoft certification audit gates, `npm audit`, and `pbiviz --certification-audit` status
- [R_TO_GGBI_MIGRATION_GUIDE.md](R_TO_GGBI_MIGRATION_GUIDE.md) — 5 R/`ggplot2` script migrations with exact Power BI drag-and-drop field mappings
- [ARCHITECTURE_PLAN.md](ARCHITECTURE_PLAN.md) — Full architecture specification for the Grammar IR, `ggrepel-ts` physics, and 10 geoms
- [STRATEGY_RECOMMENDATION.md](STRATEGY_RECOMMENDATION.md) — Unified Studio vs. Single-Visual AppSource certification rollout strategy

## License

[MIT](LICENSE) © 2026 [lauyeehow1986-hub](https://github.com/lauyeehow1986-hub)
