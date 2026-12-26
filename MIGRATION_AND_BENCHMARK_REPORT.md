# `ggBI Studio` v2.0.0 — Migration, Oracle Parity & Benchmark Report

**Release:** `v2.0.0` (`ggBIStudioA1B2C3D4E5F64789ABCD1234567890EF.2.0.0.0.pbiviz`)  
**Artifact Size:** `139,289 bytes` (~136 KB compressed, all 20 presets + Core + Clinical + SPC + Analytics + D3 micro-modules)  
**SHA-256:** `84fbf1ec9a11a5e7866ea6ea09eddc30a540fbab0b033720d89194a7ef4ed7fe`  
**Privileges:** `[]` (Zero external network requests)  
**Compliance Target:** Microsoft Power BI R & Python Visuals Retirement (**May 2027**)

---

## 1. Test Suite & Workspace Summary

| Workspace | Role | Unit/Integration Tests | Build & Typecheck |
|---|---|---:|---|
| `@ggbi/core` | Layered Grammar IR, scales, 11 palettes (incl. 5 `ggsci`), facets, themes | `30 / 30` | PASS |
| `@ggbi/repel` | CSP-safe `ggrepel-ts` force-directed layout + spatial hash grid + Mulberry32 | `12` (`repel.smoke` `3/3` + `repel.benchmark` `9`) | PASS |
| `@ggbi/stats` | Spiegelhalter funnel, KDE `nrd0`, OLS/LOESS, `ml-hclust`, KM, Forest, Bland-Altman | `27 / 27` | PASS |
| `@ggbi/clinical` | Sun & Xu (2014) Fast DeLong ROC/PR, Welch `t`, Mann-Whitney, Kruskal-Wallis, BH/Holm, Oncology, UpSet | `15 / 15` | PASS |
| `@ggbi/spc` | XmR, Xbar-R/S, `p`/`np`/`c`/`u`, Laney `p'`/`u'`, EWMA, Tabular CUSUM, 8 Nelson, WE, Anhøj, NHS MDC | `21 / 21` | PASS |
| `@ggbi/analytics` | Clustered Correlation, Jacobi PCA, seeded UMAP, SHAP, Alluvial/Mosaic, 2D KDE, Grammar JSON | `12 / 12` | PASS |
| `@ggbi/migrator` | Enterprise PBIP/PBIR `scriptVisual`/`pythonVisual` scanner, patcher & validator CLI | `4 / 4` | PASS |
| `ggbi-studio-visual` | Power BI `IVisual`, 20 preset renderers, `d3-brush` lasso, bookmarks, licensing | `55 / 55` | PASS |
| **Total** | **8 workspaces, 20 presets, 10 MCP tools, 6 skills** | **176 tests across 19 files** | **ALL PASS** |

*(Note: Under heavy 19-suite parallel CPU contention on Windows with Power BI Desktop open, local wall-clock `elapsedMs` caps in `repel.benchmark.test.ts` can trip early; GitHub Actions `CI` sets `CI=true` with `CI_BUDGET_MULTIPLIER = 5` and passes every workflow cleanly.)*

---

## 2. Numerical Oracle Parity (`ggbi-mcp` v2.0)

| Domain | Oracle Tool | Tested Methods | Observed Max Delta | Tolerance Gate |
|---|---|---|---:|---:|
| Track 1 Clinical & Biostats | `validate_clinical_biostats_oracle` | `delong_roc` (single & correlated 2-model w/ ties), `welch_t`, `mann_whitney` (w/ ties, `correct=true/false`), `kruskal_wallis` (w/ ties), `p_adjust` (`BH`, `holm`, `bonferroni`) | **`1.000e-8`** | `< 1e-6` |
| Track 2 SPC & Quality | `validate_spc_engine_oracle` | `xmr`, `laney_p`, `laney_u`, `ewma`, `cusum` (strict `> h` boundary), `anhoj` | **`0`** (exact) | `< 1e-6` |
| Rule Engines | `detectNelsonRules` / WE / NHS MDC / Anhøj | All 8 Nelson Rules, 4 Western Electric Rules, 4 NHS MDC Rules, Anhøj shift runs, NHS MDC Variation & Assurance icons | **100% exact index match** | 100% |

### Key Engine Latency Benchmarks
| Benchmark | Input | Elapsed Time | Notes |
|---|---|---:|---|
| Sun & Xu (2014) Fast DeLong ROC (2 models + covariance + Youden `J`) | 10,000 patients | **`57.90–62.71 ms`** | Pure TS `O(N log N)` tie-grouped sweep |
| Seeded UMAP (`packages/ggbi-analytics`, `seed: 42`) | `n = 100` samples | **`86.93 ms`** | Bitwise identical across runs (first call incl. JIT) |
| Seeded UMAP (`packages/ggbi-analytics`, `seed: 42`) | `n = 150` samples | **`50.05 ms`** | Bitwise identical across runs |
| Seeded UMAP (`packages/ggbi-analytics`, `seed: 42`) | `n = 300` samples | **`139.10 ms`** | Bitwise identical across runs |

---

## 3. Live `ggrepel-ts` Benchmarks (`simulate_ggrepel_layout` MCP)

Measured directly against `node mcp-server/dist/index.js` (`seed: 42`, `boxPadding: 2`, `pointPadding: 2`, `maxOverlaps: 10`, zero parallel test load):

| Label Count | Canvas | Visible / Hidden | Iterations | Elapsed (ms) | Remaining Overlaps |
|---:|---|---:|---:|---:|---:|
| **50** | `800×500` | `50 / 0` | `732` | `151.28 ms` | **`0`** |
| **100** | `960×600` | `100 / 0` | `749` | `238.31 ms` | **`0`** |
| **250** | `1280×800` | `250 / 0` | `909` | `801.13 ms` | **`0`** |

*(All runs are 100% deterministic via Mulberry32 PRNG — zero `Math.random()`.)*

---

## 4. Enterprise PBIP / PBIR R & Python Migration Fixture Results

Tested `packages/ggbi-migrator` CLI (`scan` & `migrate`) and cross-checked with `ggbi-mcp` (`scan_pbip_r_visuals` + `generate_pbir_ggbi_migration_patch`) against the 6-visual synthetic PBIP project under `packages/ggbi-migrator/tests/fixtures/sample-pbip/`:

| Page | Visual Name | Source Type | Detected R / Python Libraries | Target `ggBI` Preset | Extra Config Mapped | Schema Valid |
|---|---|---|---|---|---|---|
| Volcano Overview | `volcano_r_01` | `scriptVisual` (R) | `ggplot2`, `ggrepel`, `geom_smooth(loess)` | `scatter_repel` | `repelConfig.enabled=true`, `statsConfig.smoothMethod='loess'` | **PASS** |
| QI SPC Monitor | `spc_r_02` | `scriptVisual` (R) | `qicharts2`, `NHSRplotthedots`, Laney `p'` | `spc_control_suite` | `spcConfig.spcChartType='laney_p'`, `nelson_8`, `showMdcIcons=true` | **PASS** |
| Diagnostic ROC | `roc_r_03` | `scriptVisual` (R) | `pROC`, `roc.test(delong)`, `scale_color_nejm()` | `roc_delong` | `palette='nejm'`, `showYoudenLabel=true` | **PASS** |
| Clustered Heatmap | `heatmap_r_04` | `scriptVisual` (R) | `ComplexHeatmap`, `ward.D2` | `heatmap_clustered` | `statsConfig.clusterMethod='ward'` | **PASS** |
| Survival Analysis | `km_r_05` | `scriptVisual` (R) | `survival`, `survminer::ggsurvplot(risk.table=TRUE)` | `kaplan_meier` | `statsConfig.showRiskTable=true` | **PASS** |
| Model Explainability | `shap_py_06` | `pythonVisual` (Python) | `shap.summary_plot` | `shap_beeswarm` | `analyticsConfig.enableBrushLasso=true` | **PASS** |

Detection rate: **6 / 6 (100%)** · Valid PBIR `visualContainer/2.0.0` patches: **6 / 6 (100%)**

---

## 5. Certification Audit Status (`v2.0.0.0`)

| Gate | Result |
|---|---|
| `npm run lint` (`eslint@10.17.0` + `eslint-plugin-powerbi-visuals` + `prefer-const`) | **0 errors, 0 warnings** |
| `npm audit --audit-level=moderate` (root, `mcp-server`, standalone export) | **0 vulnerabilities** in all 3 |
| MCP `audit_powerbi_certification` (`visuals/ggbi-studio`) | **`passed: true`** (`31` files, `0` blocking) |
| MCP `audit_powerbi_certification` (`.tmp/certification-export`) | **`passed: true`** (`71` files, `0` blocking) |
| Official `pbiviz package --certification-audit` | **PASS** (`"No external requests found in the visual."`, **`Package created!`**) |
| CSP Guardrails (`eval`, `new Function`, `WebAssembly`, `fetch`, `XHR`, `innerHTML`, `Math.random`) | **0 matches** |

---

## 6. Quick Start

### Install `ggBI Studio v2.0.0` in Power BI Desktop
1. Download `ggBIStudioA1B2C3D4E5F64789ABCD1234567890EF.2.0.0.0.pbiviz` from the [`v2.0.0` GitHub Release](https://github.com/lauyeehow1986-hub/ggbi/releases/tag/v2.0.0).
2. In Power BI Desktop, open **Visualizations → `...` → Import a visual from a file → Import**.
3. Bind fields into the Grammar wells (`X`, `Y`, `Y2`, `Color`, `Size`, `Repel Label`, `Label Priority`, `Facet Row / Phase Split`, `Facet Column`, `Tooltips`).
4. Select any of the **20 presets** under **Format visual → Grammar & Theme** (or paste a Grammar JSON override directly).

### Run the Enterprise PBIP / PBIR R-Visual Migration CLI
```bash
# Build all packages including @ggbi/migrator
npm run build:packages

# Scan a PBIP/PBIR project folder for retiring R & Python visuals
node packages/ggbi-migrator/dist/cli.js scan ./path/to/MyReport.pbip-dir --json

# Dry-run validate all PBIR replacement patches
node packages/ggbi-migrator/dist/cli.js migrate ./path/to/MyReport.pbip-dir --dry-run

# Emit validated PBIR visual.json patches + migration-manifest.json (non-destructive)
node packages/ggbi-migrator/dist/cli.js migrate ./path/to/MyReport.pbip-dir --out ./ggbi-patches
```
