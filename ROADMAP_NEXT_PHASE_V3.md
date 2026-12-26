# ggBI Next-Phase Roadmap (v3): Clinical/Biostats -> SPC -> General Analytics & R Migration

This roadmap sequences post-MVP development strictly in order of **technical differentiation, regulatory/enterprise urgency before May 2027, and AppSource certification safety**.

---

## Sequenced Execution Tracks (20 Total Presets + Enterprise Migration Suite)

### Baseline Foundation (Presets 1–10 — Community Free Core)
1. Scatter / Bubble / Volcano + `ggrepel-ts` + OLS/LOESS
2. Statistical Funnel Plot (Spiegelhalter 2005 binomial/Poisson + Winsorized overdispersion $\phi$)
3. Conversion Funnel (`ggplot` stepped/symmetrical)
4. Clustered Annotated Heatmap (`ml-hclust` Ward/Complete/Average + SVG dendrograms + Canvas2D >2,500 cells)
5. Raincloud Plot (Half-KDE `nrd0` + Boxplot + Quasirandom raw points)
6. Ridgeline Plot (`ggridges` style with `scale` & `rel_min_height`)
7. Violin + Beeswarm / Sina Plot
8. Kaplan-Meier Survival Curve (`survminer` style + Greenwood/log-log CI + At-Risk table)
9. Forest Plot (Fixed inverse-variance & DerSimonian-Laird random effects + $I^2$)
10. Bland-Altman Agreement & Slopegraph (`direction="y"` `ggrepel-ts`)

---

### Track 1 (Next Phase A): Clinical & Biostatistics Pack (Presets 11–14 + Brackets + Journal Palettes)
**Target Users**: Pharma, oncology trials, academic medical centers, biostatisticians migrating off `pROC`, `ggpubr`, `ggsignif`, `survminer`, `ComplexUpset`, and PharmaSUG R scripts.

| Deliverable | Pure-TS Implementation | Verification Oracle (`ggbi-mcp`) |
|---|---|---|
| **Preset 11: Significance Brackets Overlay** (`ggsignif`/`ggpubr`/`rstatix`) | Exact Welch $t$-test (Welch-Satterthwaite df), Mann-Whitney/Wilcoxon rank-sum (tie-corrected normal approx), Kruskal-Wallis $H$ (tie factor $C$ + $\epsilon^2$), plus **Benjamini-Hochberg FDR** & **Holm** `p.adjust`; facet-safe layer positioning | `validate_clinical_biostats_oracle` (`pairwise_compare`, `kruskal_wallis`) within `< 1e-6` |
| **Preset 12: Combined Oncology Waterfall + Swimmer** | RECIST `-30%` (PR) & `+20%` (PD) reference lines, deterministic tie-breaking sort, aligned treatment-duration swimmer bars with clinical event glyphs (CR, PR, PD, Death, Ongoing arrow) | Deterministic sort + SVG alignment check across 10–150 subjects |
| **Preset 13: Multi-Model ROC & Precision-Recall (Fast DeLong)** | **Sun & Xu (2014) $O(N \log N)$ mid-rank DeLong** AUC variance & correlated two-model covariance/p-value, exact 95% CI, optimal **Youden $J = \text{Sens} + \text{Spec} - 1$** threshold annotated via `ggrepel-ts` | `validate_clinical_biostats_oracle` (`delong_roc`) verified against R `pROC::ci.auc(..., method="delong")` |
| **Preset 14: UpSet Set-Intersection Plot** (`ComplexUpset` / Lex 2014) | Bitmask intersection aggregation, sorted cardinality bars, connected set-membership dot matrix, left set-size bars, click-to-cross-filter any intersection | Cardinality sum conservation & cross-filter `ISelectionId[]` binding |
| **Scientific Journal Themes & Palettes** (`ggsci` / `ggthemes`) | Offline palettes for Nature (NPG), Lancet, NEJM, JAMA, JCO + `theme_pubr()` + `theme_tufte()`, respecting Power BI High Contrast override | WCAG 4.5:1 text contrast check |

---

### Track 2 (Next Phase B): Statistical Process Control (SPC) & Quality Engine (Preset 15 — Full Suite)
**Target Users**: Hospital QI teams (NHS *Making Data Count*, `NHSRplotthedots`, `qicharts2`), pharma GMP trending, manufacturing Six Sigma engineers losing R `qicharts2`/`qcc` visuals in May 2027.

| Deliverable | Pure-TS Implementation | Verification Oracle (`ggbi-mcp`) |
|---|---|---|
| **Variables Charts** | **XmR (I-MR)** ($\bar{X} \pm 2.66\,\overline{\text{MR}}$, $d_2 = 1.128$, $\text{UCL}_{MR} = 3.267\,\overline{\text{MR}}$), **$\bar{X}\text{-}R$**, **$\bar{X}\text{-}S$** with exact NIST/Montgomery subgroup constants ($A_2, D_3, D_4, A_3, B_3, B_4, c_4, d_2$) | `validate_spc_engine_oracle` (`xmr`, `xbar_r`) within `< 1e-6` |
| **Attributes & Overdispersion Charts** | Classic **$p$**, **$np$**, **$c$**, **$u$** charts + **Laney $p'$** and **Laney $u'$** ($\sigma_z = \overline{\text{MR}}_z / 1.128$) preventing false alarms on high-volume hospital/manufacturing denominators | `validate_spc_engine_oracle` (`laney_p`, `laney_u`) |
| **Small-Shift Detection Charts** | **EWMA** ($z_i = \lambda x_i + (1-\lambda)z_{i-1}$, exact time-varying limits) & **Tabular CUSUM** ($C_t^+, C_t^-$ with strict $> h$ threshold signaling, GMP baseline locking) | `validate_spc_engine_oracle` (`ewma`, `cusum`) |
| **Special-Cause Rule Engines & NHS MDC Icons** | Selectable rule packs: **8 Nelson Rules**, **Western Electric 4 Rules**, **Anhøj Run-Chart Rules** (shift length + too-few crossings from `qicharts2`); phase **re-basing / split points**; **NHS Making Data Count (MDC)** Variation & Assurance SVG icons; dual-encoded color + shape markers | Verified violation indices on synthetic shift/trend/oscillation/stratification traces |

---

### Track 3 (Next Phase C): General Analytics, Interactive Grammar & Enterprise R-Migration (Presets 16–20 + CLI + Licensing)
**Target Users**: Enterprise BI teams migrating hundreds of Power BI `.pbip`/`.pbir` reports before May 2027, data scientists, and Power BI Pro/Fabric report authors.

| Deliverable | Pure-TS Implementation | Key Ecosystem Integration |
|---|---|---|
| **Preset 16: Clustered Correlation Matrix** (`ggcorrplot`) | Pearson/Spearman $r$ matrix + p-value matrix, hierarchical cluster reordering (`ml-hclust`), cluster rectangles (`hc.rect`), upper/lower mixed mode, significance stars (`***`/`**`/`*`) | Click any cell to cross-filter paired variable subset |
| **Preset 17: PCA / UMAP Biplot + 95% Ellipses** | Client-side `ml-pca` linear biplot with `ggrepel-ts` loading vectors & variance-explained axes; seeded `umap-js` nonlinear projection; 95% bivariate confidence ellipses | Deterministic seed; respects 200ms–500ms frame budget |
| **Preset 18: SHAP Beeswarm & Waterfall** (`shapviz`) | Pre-computed SHAP value columns plotted as ranked feature beeswarms colored by feature value (perceptual Viridis/RdBu) + single-row SHAP waterfall view | Zero runtime ML training required — works directly on Fabric Notebook / Lakehouse SHAP tables |
| **Preset 19: Alluvial & Mosaic Plots** (`ggalluvial` / `ggmosaic2`) | Multi-stage categorical ribbons + proportional mosaic tiles shaded by Pearson residuals $(O - E)/\sqrt{E}$ from independence model | Click flows or tiles to cross-filter cohort |
| **Preset 20: High-Density Hexbin & 2D Contour** | `d3-hexbin` + `d3-contour` marching squares + `d3-delaunay` Voronoi hover hit-testing for 30,000–100,000+ rows via `fetchMoreData` | Smooth 60fps interaction on dense enterprise tables |
| **Interactive Upgrades** | `d3-brush` 2D rectangular lasso cross-filter, Bookmark `filterState` + `registerOnSelectCallback`, Power BI **Visual Calculations** (`ROWPAGES`/`RUNNINGSUM`) compatibility, Dual-Mode **No-Code Pane <-> Grammar JSON** | Compatible with **PBIR** Git diffs & **Skills for Fabric** |
| **Enterprise PBIP/PBIR R-Migration Scanner** | MCP tools `scan_pbip_r_visuals` + `generate_pbir_ggbi_migration_patch` scan local PBIP folders for `scriptVisual`/`pythonVisual` in `definition/pages/*/visuals/*/visual.json` and `report.json`, parse R scripts, and emit valid PBIR `visual.json` migration patches | Directly solves the May 2027 migration wave |
| **AppSource Monetization (`IVisualLicenseManager`)** | Freemium **Community (Core 10)** vs **Pro (Clinical + SPC + Advanced Analytics + Grammar JSON)** via Microsoft Partner Center Visual Plans (`Active`/`Warning` grace handling, offline fallback, public + private Entra Tenant ID plans) | Zero custom billing backend; preserves PBI Certified badge |

---

## Quality & Certification Gates Across Every Track
- **Strict CSP Compliance**: Pure TypeScript (`Float64Array`), zero `eval`, zero `new Function`, zero WebAssembly (avoiding `'wasm-unsafe-eval'` CSP failures), zero `fetch`/`XHR` (`privileges: []`).
- **Automated Numerical Parity**: Every new statistical module verified against `ggbi-mcp` oracles (`< 1e-6` tolerance) before merging.
- **Accessibility**: Every status/violation/significance state uses both color and shape/text; 4.5:1 contrast; `colorPalette.isHighContrast` override; `supportsKeyboardFocus: true`.
- **Certification Audit**: Every track ends with `npm run lint` (`eslint-plugin-powerbi-visuals`), `npm audit --audit-level=moderate`, Vitest + Karma-Jasmine suites, and `pbiviz package --certification-audit`.
