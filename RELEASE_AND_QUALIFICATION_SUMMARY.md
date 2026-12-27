# `ggBI Studio v4.0.0` — Release & Qualification Summary

**Status:** **CERTIFIED-READY & QUALIFICATION PACKAGE GENERATED** (`privileges: []`, zero R, zero Python, zero WebAssembly, zero network calls)

## 1. Release Artifacts & Fingerprints
| Artifact | Details |
|---|---|
| Power BI Custom Visual | `visuals/ggbi-studio/dist/ggBIStudioA1B2C3D4E5F64789ABCD1234567890EF.4.0.0.0.pbiviz` (**171,302 bytes**) |
| `.pbiviz` SHA-256 | `6274FE3D9B1AE9610851CDC8652F0EB98200D6B738199B4DC812C4C8CD8FDDE6` |
| GxP / CSA Traceability Manifest | `gxp-csa-dossier/TRACEABILITY_MANIFEST.json` (`59` files, aggregate SHA-256 `4933ecd1c35379fc894d51b455e2aed104e9b064353f2c1537f3e4622075b53a`) |
| MCP GxP Report (`v4.0.0`) | `generate_gxp_csa_traceability_report` (`58` files, aggregate SHA-256 `4527b59d3b4269c249d9f8ddf33d6105c4747ba5ef37e0ff394a458b50add509`) |
| Live Power BI Verification | **`29 / 29` pages verified** (`datasets/ggBI_StressTest.pbix`, `27` tables, `1,223,597` bytes; 5 live v4 visual polish fixes re-imported & inspected) |
| Official `pbiviz` Audit | `pbiviz package --certification-audit` → **PASS** (*"No external requests found in the visual."*; `Localizations` warning cleared with 6 locales) |
| Static Security Audit | `audit_powerbi_certification` → **PASS** (`38` files, `0` blocking findings, `0` findings) |
| Security / Lint / Types | `npm audit --audit-level=moderate` = **0 vulns**, `eslint src --max-warnings=0` = **0 errors/0 warnings**, `tsc --noEmit` (8 workspaces) = **0 errors** |

## 2. 26-Preset Catalog Summary
- **Core (1–10):** `scatter_repel`, `funnel_spiegelhalter`, `funnel_conversion`, `heatmap_clustered`, `raincloud`, `ridgeline`, `violin_beeswarm`, `kaplan_meier`, `forest_plot`, `bland_altman`
- **Clinical v3 (11–14):** `significance_brackets`, `oncology_waterfall_swimmer`, `roc_delong`, `upset_plot`
- **SPC v3 (15):** `spc_control_suite` (XmR, Xbar-R, Xbar-S, p, np, c, u, Laney p'/u', EWMA, CUSUM + 8 Nelson / Western Electric / Anhøj / NHS MDC)
- **Analytics v3 (16–20):** `corrplot_clustered`, `pca_umap_biplot`, `shap_beeswarm` (smooth KDE + Hybrid Canvas2D), `alluvial_mosaic`, `hexbin_contour`
- **Clinical v4 Regulated (21–23):** `competing_risks_rmst` (Aalen–Johansen CIF + RMST), `calibration_dca` (TRIPOD+AI Calibration + Vickers DCA), `dose_response_4pl` (4PL/5PL Hill LM) + **CDISC ADaM** auto-mapper (`ADSL`, `ADTTE`, `ADTR`, `ADRS`)
- **Manufacturing Quality v4 (24–26):** `process_capability` (Normal + Box–Cox + Clements percentile + stability guard), `multivariate_spc` (Hotelling T² + MYT decomposition + 2D covariance ellipse + MEWMA), `gage_rr_anova` (Crossed Two-Way ANOVA MSA 6-pack + AIAG `ndc`)

## 3. Verification & Oracle Parity (`< 1e-6` Tolerance)
| Test Suite | Result | Max Delta vs Live `ggbi-mcp` v3.0 Oracle |
|---|---|---|
| Full Monorepo Vitest (`24` files) | **246 / 246 PASS** | — |
| `@ggbi/clinical` v3 (`clinical.oracle.test.ts`, 15 tests) | **PASS** | `1.000e-8` (10k-patient Fast DeLong: `14.67 ms`) |
| `@ggbi/clinical` v4 (`clinicalV4.test.ts`, 7 tests) | **PASS** | **`0.000e+0`** |
| `@ggbi/spc` v3 (`spc.oracle.test.ts`, 21 tests) | **PASS** | **`0`** |
| `@ggbi/spc` v4 (`qualityV4.test.ts`, 9 tests) | **PASS** | capability=`0`, mspc=`4.70e-7`, gageRr=`0` |
| `ggbi-studio` v4 renderers (`v4.renderers.test.ts`, 29 tests) | **PASS** | `300×200`, `800×500`, High Contrast, empty data |
| `ggbi-studio` enterprise (`v4.enterprise.test.ts`, 15 tests) | **PASS** | WCAG 2.2 AA table, Escape/Arrow nav, 6 locales |

## 4. `ggrepel-ts` Benchmark Results (Latest Local Run)
| Benchmark | Visible / Total | Overlaps | Iterations | Elapsed (ms) | Deterministic |
|---|---|---|---|---|---|
| Sparse Scatter (50 pts, 30 labels) | `30 / 30` | `0` | `88` | `6.61 ms` | Yes |
| Dense Volcano (500 obstacles, 100 labels) | `100 / 100` | `0` | `324` | `22.24 ms` | Yes |
| Extreme Coincident Cluster (200 pts, 60 labels) | `60 / 60` | `0` | `871` | `32.90 ms` | Yes |
| Slopegraph (`direction="y"`, 25 labels) | `25 / 25` | `0` | `1` | `0.23 ms` | Yes |
| Small Viewport (`300×200`, 40 labels) | `40 / 40` | `63` (budgeted) | `1,650` | `38.59 ms` | Yes |

## 5. Enterprise Hardening, PBIP Migration & Fabric Companions
- **WCAG 2.2 AA (`accessibility.ts`, `interactivity.ts`):** Safe-DOM synchronized accessible HTML `<table role="table">` toggle (`SC 1.1.1`), Escape-dismissible tooltips (`SC 1.4.13`), Arrow-key focus cycling across `.ggbi-mark` elements (`SC 2.1.1`), High Contrast support, and `data-ggbi-rendered="true"` marker for Playwright CI.
- **6 Locales (`stringResources/`):** `en-US`, `de-DE`, `fr-FR`, `ja-JP`, `zh-CN`, `es-ES` wired via `host.createLocalizationManager?.()` and copied by `scripts/export-certification-branch.mjs`.
- **Playwright Spec:** `visuals/ggbi-studio/tests/visual-regression.spec.ts` (10 baseline presets at `800×500`).
- **PBIP / PBIR R-Visual Migration (`packages/ggbi-migrator`):** Verified **5 / 5** retiring R visuals detected and patched cleanly in `sample-fixtures/sample-pbip-report/` (`vis_01_volcano_repel`, `vis_02_spc_qicharts2`, `vis_03_roc_proc`, `vis_04_complex_heatmap`, `vis_05_km_survminer`).
- **Fabric Companions (`fabric-companions/`):** `sempy_upstream_model_template.py` and `translytical_spc_writeback_udf.py` passed `python -m py_compile`; `ggbi_adsl_adtte_measures.tmdl` validated (`816` bytes).
- **Note on Box–Cox `boundsSwapped`:** Canonical Box–Cox `(y^λ − 1) / λ` has strictly positive derivative `y^(λ − 1) > 0` for all `y > 0` and all real `λ` (including `λ < 0`), so `lslT < uslT` holds even when `optimalLambda < 0` on right-skewed data. Exact formula parity with the MCP oracle is preserved with the defensive `if (lslT > uslT)` swap guard intact.

## 6. Microsoft Marketplace & Power BI Desktop Deployment
1. **Desktop Test Import:** Visualizations pane `...` → *Import a visual from a file* → select `visuals/ggbi-studio/dist/ggBIStudioA1B2C3D4E5F64789ABCD1234567890EF.4.0.0.0.pbiviz`.
2. **Certification Branch Export:** Run `node scripts/export-certification-branch.mjs` to produce a standalone single-visual repository snapshot ready for a lowercase `certification` branch in Partner Center.
3. **Marketplace Licensing:** Keep at least one **public** plan active alongside any CSV Entra Tenant ID **private** plans (up to 20,000 tenants) to preserve the public **PBI Certified** badge.
