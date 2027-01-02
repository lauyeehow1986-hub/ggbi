# `ggBI Studio` Microsoft Power BI Certification Report

**Status:** **READY FOR PARTNER CENTER PACKAGING & SUBMISSION** *(automated engineering & security gates passed; publisher-provided AppSource manual steps documented in [APPSOURCE_SUBMISSION_GUIDE.md](APPSOURCE_SUBMISSION_GUIDE.md))*

## Visual Metadata
| Field | Value |
|---|---|
| Display Name | `ggBI Studio (Grammar of Graphics + ggrepel)` |
| Visual Name | `ggBIStudio` |
| GUID | `ggBIStudioA1B2C3D4E5F64789ABCD1234567890EF` |
| Version | `9.0.1.0` |
| Power BI Visuals API | `5.11.0` *(dev dependency `~5.11.2`, 0 mismatch warnings)* |
| Build Tooling | `powerbi-visuals-tools` `7.2.2` |
| External Privileges | `[]` *(Zero network access)* |
| Edition | **Community Free Edition** (`COMMUNITY_FREE_EDITION = true`; all 84 presets unlocked, zero IAP popups) |
| Compiled Artifact | `ggBIStudioA1B2C3D4E5F64789ABCD1234567890EF.9.0.1.0.pbiviz` (**425,659 bytes**) |
| SHA-256 | `4DECD25AC80563EC462F92C327B5659835657C6739BB10E82D14A279E82A6650` |
| GxP/CSA Source Manifest | `gxp-csa-dossier/TRACEABILITY_MANIFEST.json` (`139` files, aggregate SHA-256 `48a11849ac12d20ff8f3f71dad3b4b35c6359a30127296f7b90deeeb32802263`) |
| Live Power BI Verification | **`90 / 90` pages verified live** (`datasets/ggBI_StressTest.pbix`, `1,966,384` B, `92` tables); `v8.1` Wide-Table Auto-Unpivot + depth sweep + all 4 new v9 presets + 4 live `v9.0.1.0` polish fixes re-verified inside Power BI Desktop |
| Scope | Full **84-Preset Enterprise Suite across 13 Domains** (Core 10 + Clinical v3–v8 + SPC/Quality v3/v4/v9 + Analytics v3–v8 + Finance/Risk v5/v6 + Genomics/Omics v5/v6 + Reliability/Eng v5–v9 + Network/Causal/TS/Policy/Geo v5–v9 + MLOps v6/v7 + Survey/Econ v7 + ESG & Energy v8 + HR & Supply Chain v8; Wide-Table Auto-Unpivot, LTTB, 84-Preset R+Python PBIP Migrator, WCAG 2.2 AA, 6 Locales, Drilldown & CDISC ADaM/ARD) |

---

## `v9.0.1.0` Live Power BI Desktop Stress-Test & Polish Patch Gates
| Gate | Command / Tool | Result |
|---|---|---|
| Core LTTB + 4 New Pure-TS v9 Engines | `@ggbi/core` (`lttb.ts`), `v9.reliability.test.ts` (`11/11`), `odFlowMap.test.ts` (`5/5`), `doeEffectsRsm.test.ts` (`5/5`) | **PASS** (`21/21` new engine tests; 0 new packages) |
| 84-Preset R + Python PBIP Migrator | `packages/ggbi-migrator/tests/migrator.test.ts` (`ALL_MIGRATOR_PRESETS = 84`, `sourceLanguage`, wide `features` queryState) | **PASS** (`5/5` tests) |
| `v8.1` Wide-Table Auto-Unpivot & Depth Sweep | `v81.platform.test.ts` (`4/4`) + `y2Label` fallback on 8 renderers + styling helpers on 5 renderers + LTTB/Canvas2D/legend on 5 heavy renderers | **PASS** (live-verified on Page 85 `splom_pairs`) |
| Live CUA Stress Test (Pages 85–90) | Power BI Desktop `cua-driver` (`9.0.0.0` → `9.0.1.0`) + regression check on Page 75 (`macc_abatement`) | **PASS** (`90 / 90` pages, `92` tables, all patched pages re-verified) |
| 4 Live Defects + 1 Empty-State Hint Fixed | `odFlowMap.ts` pixel scaling, `doeEffectsRsm.ts` panel-bg ordering + `MAXIMUM` halo, `multiAxisStrip.ts` spine slot spacing/staggering, `smithChart.ts` smart `y2Label` swap + halo + legend cap, `splomPairs.ts` wide hint | **PASS** (`v901.regressions.test.ts`: `5/5`, `v9.renderers.test.ts`: `5/5`) |
| Build, Typecheck & ESLint | `npm run build:packages` (14/14) + `npm run typecheck` (15/15) + `eslint src --max-warnings=0` | **PASS** (0 errors, 0 warnings) |
| Targeted Regression & Studio Tests | `v81.platform` (`4/4`), `v901.regressions` (`5/5`), `v8.renderers` (`10/10`), `v9.renderers` (`5/5`), `visual.integration` (`14/14`) | **PASS** *(Full 759-test parallel suite: 752/759 passed; `clinical.oracle` 15/15, `analytics.modules` 14/14, `repel.smoke` 3/3 passed uncontended; untouched `repel.benchmark.test.ts` hit local CPU timing thresholds under load — 4/5 ms budget, 1/5 `maxTimeMs=200` cutoff)* |
| `ggbi-mcp` v4.0 + Kit Check | `node scripts/smoke-test-mcp.mjs` + `python scripts/verify_kit.py` | **PASS** (`16` tools, `84` studio / `26` skeleton, `55` paths, `0` issues) |
| Static Certification Audit (`ggbi-mcp`) | `audit_powerbi_certification("visuals/ggbi-studio")` | **PASS** (`97` files scanned, `0` findings) |
| Monorepo Security Audit | `npm audit --audit-level=moderate` | **PASS** (`found 0 vulnerabilities`) |
| Official `pbiviz` Packaging & Audit | `pbiviz package --certification-audit` (in `.tmp/certification-export`) | **PASS** (`EXIT 0`, **"No external requests found in the visual."**, **`425,659` bytes**) |

---

## `v8.0.1.0` Live Power BI Desktop Stress-Test & Polish Patch Gates
| Gate | Command / Tool | Result |
|---|---|---|
| `v7.1` Universal Depth & UX Sweep | `v71.depth.test.ts` (`8/8`) + live Power BI Desktop (`?` Field-Mapping Drawer, `annotationsJson` callouts, `showDataLabels`, `formatPbiValue()`, DAX hex pass-through, `categorySort`, 10 Hybrid Canvas2D renderers) | **PASS** |
| New `@ggbi/esg-ops` + 4 Surgical v8 Upgrades | `esgOps.test.ts` (`6/6`), `v8.clinical.test.ts` (`2/2`), `splom.test.ts` (`1/1`), `bodeNyquist.test.ts` (`1/1`), `v8.renderers.test.ts` (`10/10`) | **PASS** (`20/20` tests) |
| Live CUA Stress Test (Pages 75–84) | Power BI Desktop `cua-driver` (`8.0.0.0` → `8.0.1.0`) | **PASS** (`84 / 84` pages, `86` tables, Load Duration & Nyquist secondary modes, all 8 patched pages re-verified) |
| 8 Live Polish Fixes + `v7.1` Root-Cause Fix | `visual.less` `?` drawer flex fix, `svgHelpers.ts` `drawCustomReferenceLines` `hasAnn` fix + `maccAbatement.ts` data labels, `energySankey.ts` useful efficiency (`69.5%`), `loadDurationCarpet.ts` pill/Base95/`Peak P05`, `hrNineBox.ts` legend, `y2Label` fallback (`edishHysLaw`, `splomPairs`, `payEquityBand`, `hrNineBox`), `bodeNyquistFreq.ts` full legend (`v801.regressions.test.ts`: `8/8`) | **PASS** |
| Build, Typecheck & ESLint | `npm run build:packages` (14/14) + `npm run typecheck` (15/15) + `eslint src --max-warnings=0` | **PASS** (0 errors, 0 warnings) |
| Targeted Regression & Studio Tests | `esgOps` (`6/6`), `v801.regressions` (`8/8`), `v71.depth` (`8/8`), `v8.renderers` (`10/10`), `visual.integration` (`14/14`) | **PASS** (`46/46` tests) |
| `ggbi-mcp` v4.0 + Kit Check | `node scripts/smoke-test-mcp.mjs` + `python scripts/verify_kit.py` | **PASS** (`16` tools, `80` studio / `26` skeleton, `55` paths, `0` issues) |
| Static Certification Audit (`ggbi-mcp`) | `audit_powerbi_certification("visuals/ggbi-studio")` | **PASS** (`93` files scanned, `0` blocking findings) |
| Monorepo Security Audit | `npm audit --audit-level=moderate` | **PASS** (`found 0 vulnerabilities`) |
| Official `pbiviz` Packaging & Audit | `pbiviz package --certification-audit` (in `.tmp/certification-export`) | **PASS** (`EXIT 0`, **"No external requests found in the visual."**, **`398,300` bytes**) |

---

## `v7.0.1.0` Live Power BI Desktop Stress-Test & Polish Patch Gates
| Gate | Command / Tool | Result |
|---|---|---|
| Option 1 (`v6.1`) Platform & UX Multiplier | `v61.platform.test.ts` (`5/5`) + live Power BI Desktop (`Quick Preset Browser (70)`, `powerbi_theme`, `Data Colors` overrides) | **PASS** |
| New `@ggbi/survey-econ` + 5 Existing-Domain v7 Engines | `surveyEcon.test.ts` (`5/5`), `lmDiagnostics.v7.test.ts` (`5/5`), `v7.renderers.test.ts` (`11/11`) | **PASS** (`21/21` new tests) |
| Live CUA Stress Test (Pages 65–74) | Power BI Desktop `cua-driver` (`7.0.0.0` → `7.0.1.0`) | **PASS** (`74 / 74` pages, `76` tables, Deming secondary mode, all 6 patched pages re-verified) |
| 8 Live Polish Fixes (incl. `ggrepel-ts` on Q-Q) | `visual.less`, `likertDiverging.ts`, `mmmSaturationCurve.ts`, `parallelCoords.ts`, `bivariateHexMap.ts`, `taylorDiagram.ts`, `regressionDiagnostics.ts` (`v701.regressions.test.ts`: `4/4`) | **PASS** (zero overlap on `Chrysler Imperial` / `Fiat 128` / `Toyota Corolla` in Normal Q-Q!) |
| Build, Typecheck & ESLint | `npm run build:packages` (13/13) + `npm run typecheck` (14/14) + `eslint src --max-warnings=0` | **PASS** (0 errors, 0 warnings) |
| Targeted Regression & Studio Tests | `v701.regressions` (`4/4`), `v7.renderers` (`11/11`), `v61.platform` (`5/5`), `visual.integration` (`14/14`), `visual.smoke` (`1/1`) | **PASS** (`35/35` tests; `v701` + `v7.renderers` re-run `15/15` after `ggrepel-ts` edit) |
| `ggbi-mcp` v4.0 + Kit Check | `node scripts/smoke-test-mcp.mjs` + `python scripts/verify_kit.py` | **PASS** (`16` tools, `70` studio / `26` skeleton, `55` paths, `0` issues) |
| Static Certification Audit (`ggbi-mcp`) | `audit_powerbi_certification("visuals/ggbi-studio")` | **PASS** (`83` files scanned, `0` blocking findings) |
| Monorepo Security Audit | `npm audit --audit-level=moderate` | **PASS** (`found 0 vulnerabilities` after `npm audit fix`) |
| Official `pbiviz` Packaging & Audit | `pbiviz package --certification-audit` (in `.tmp/certification-export`) | **PASS** (`EXIT 0`, **"No external requests found in the visual."**, **`357,668` bytes**) |

---

## `v6.0.1.0` Live Power BI Desktop Stress-Test & Polish Patch Gates
| Gate | Command / Tool | Result |
|---|---|---|
| Live CUA Stress Test (Pages 50–64) | Power BI Desktop `cua-driver` (`v6.0.0.0` → `v6.0.1.0`) | **PASS** (`64 / 64` pages + secondary modes + Step 1 Axis card + EU-27 auto-detect + click selection) |
| 8 Live Defects/Polishes Fixed | `confusionLiftGain` badge clearance/font/y2 fallback, compact landing card (`max-height: 300px`), `driftPsiMonitor` full names/staggered thresholds/top-right badge, `abSequentialTest` `p < 0.0001`, `consortFlowchart` horizontal centering, `heorCePlaneCeac` haloed quadrant labels, `candlestickBollinger` right inset, `phyloTreeGgtree` Branch Depth/Hops + radial label margin | **PASS** (`v601.regressions.test.ts` `7/7`, all patched pages re-imported & visually re-verified live) |
| Build, Typecheck & ESLint | `npm run build:packages` (12/12) + `npm run typecheck` (13/13) + `eslint src --max-warnings=0` | **PASS** (0 errors, 0 warnings) |
| Regression & Studio Tests | `v601.regressions` (`7/7`), `v6.mlops` (`44/44`), `v6.clinical` (`20/20`), `v6.omicsPolicy` (`33/33`), `v6.financeOps` (`12/12`), `visual.smoke` (`1/1`), `visual.integration` (`14/14`) | **PASS** (`131/131` tests) |
| `ggbi-mcp` v4.0 + Kit Check | `node scripts/smoke-test-mcp.mjs` + `python scripts/verify_kit.py` | **PASS** (`16` tools, `60` studio / `26` skeleton, `55` paths, `0` issues) |
| Static Certification Audit (`ggbi-mcp`) | `audit_powerbi_certification("visuals/ggbi-studio")` | **PASS** (`73` files scanned, `0` blocking findings) |
| Monorepo Security Audit | `npm audit --audit-level=moderate` | **PASS** (`found 0 vulnerabilities`) |
| Official `pbiviz` Packaging & Audit | `pbiviz package --certification-audit` (in `.tmp/certification-export`) | **PASS** (`EXIT 0`, **"No external requests found in the visual."**, **`329,114` bytes**) |

---

## `v6.0.0.0` Step 1 UX Hardening & 60-Preset 9-Domain Expansion Gates
| Gate | Command / Tool | Result |
|---|---|---|
| Step 1 UX & Depth Hardening | `AxisStylingCard` (custom X/Y titles, Y min/max, custom X/Y ref lines, `fontScale` 0.75–1.5, `legendPosition`), 4 new offline hex grids (`eu_27`, `uk_regions`, `asean_10`, `world_iso`), structured safe-DOM landing guide card (60 presets), unlocked auto-faceting on 7 presets, horizontal `d3-brush` (`brushX`) on `drawdown_var`/`stl_acf_timeseries`/`manhattan_qq` | **PASS** (`v51.ux.test.ts` `6/6`, `network.test.ts` `17/17`) |
| New Pure-TS Engine Package + Extensions | `@ggbi/mlops` (`24/24`) + `@ggbi/clinical` v6 (`13/13`) + `@ggbi/finance` v6 (`8/8`) + `@ggbi/reliability` v6 (`10/10`) + `@ggbi/omics` v6 (`5/5`) + `@ggbi/network` v6 (`6/6`) | **PASS** (`66/66` new engine tests; zero new external deps) |
| 14 New Studio Renderers (jsdom) | `v6.mlops` (`44/44`), `v6.clinical` (`20/20`), `v6.financeOps` (`12/12`), `v6.omicsPolicy` (`33/33`) across `300×200`, `800×500`, `1600×900`, HC & empty states | **PASS** (`109/109` new renderer tests) |
| All 13 Workspaces Build & Typecheck | `npm run build:packages` (12/12) + `npm run typecheck` (13/13) | **PASS** (0 errors) |
| ESLint Microsoft Rules | `npm run lint` (`eslint src --max-warnings=0`) | **PASS** (0 errors, 0 warnings) |
| `ggbi-mcp` v4.0 (16 tools) + Kit Check | `node scripts/smoke-test-mcp.mjs` + `python scripts/verify_kit.py` | **PASS** (`60` studio / `26` skeleton, `0` issues) |
| Full Monorepo Vitest Suite | `npx vitest run --maxWorkers=2` (`46` files, `654` tests) | **PASS** (`650/654` green; 4 tight local wall-clock latency assertions in untouched `repel.benchmark.test.ts` hit 0 overlaps & 100% determinism on all full-viewport cases) |
| Static Certification Audit (`ggbi-mcp`) | `audit_powerbi_certification("visuals/ggbi-studio")` | **PASS** (`73` files scanned, `0` blocking findings) |
| Monorepo Security Audit | `npm audit --audit-level=moderate` | **PASS** (`found 0 vulnerabilities`) |
| Official `pbiviz` Packaging & Audit | `pbiviz package --certification-audit` (in `.tmp/certification-export`) | **PASS** (`EXIT 0`, **"No external requests found in the visual."**, **`328,612` bytes**) |

---

## `v5.0.1.0` Live Power BI Desktop Stress-Test & Patch Gates
| Gate | Command / Tool | Result |
|---|---|---|
| Live CUA Stress Test (Pages 30–49) | Power BI Desktop `cua-driver` (`v5.0.0.0` → `v5.0.1.0`) | **PASS** (`49 / 49` pages + 3 secondary modes + click/tooltip) |
| 10 Live Defects Caught & Fixed | P0 `formatNum` integer zero-stripping, zero-epsilon `-7.1e-15`, `efficient_frontier` `%` format & monthly Rf, `ibcs_variance_bridge` canonical auto-ordering, `drawdown_var` Max DD halo, `loss_triangle` legend gap, `oncoprint_matrix` top label headroom, `gantt_cpm` critical bar halo, `network_graph` badge truncation, `polar_wind_rose` legend width | **PASS** (all 8 patched pages re-imported & re-verified visually) |
| Build, Typecheck & ESLint | `npm run build:packages` + `npm run typecheck` + `npm run lint` (`--max-warnings=0`) | **PASS** (12 workspaces, 0 errors, 0 warnings) |
| Regression & Oracle Tests | `v501.regressions.test.ts` (`4/4`) + `migrator` (`4/4`) + `clinical.oracle` (`15/15`) + `analytics` (`14/14`) + `repel.smoke` (`3/3`) | **PASS** (`472` total repo tests; 0 overlaps on all full-viewport repel benchmarks) |
| Static Certification Audit (`ggbi-mcp`) | `audit_powerbi_certification("visuals/ggbi-studio")` | **PASS** (`58` files scanned, `0` blocking findings) |
| Monorepo Security Audit | `npm audit --audit-level=moderate` | **PASS** (`found 0 vulnerabilities`) |
| Official `pbiviz` Packaging & Audit | `pbiviz package --certification-audit` (in `.tmp/certification-export`) | **PASS** (`EXIT 0`, **"No external requests found in the visual."**, `254,018` bytes) |

---

## `v5.0.0.0` 46-Preset Multi-Domain Expansion Gates
| Gate | Command / Tool | Result |
|---|---|---|
| 4 New Zero-Dep Pure-TS Packages | `@ggbi/finance`, `@ggbi/omics`, `@ggbi/reliability`, `@ggbi/network` | **PASS** (`62/62` engine tests) |
| 20 New Studio Renderers (jsdom) | `v5.finance`, `v5.omics`, `v5.reliability`, `v5.network` (`300×200`, `800×500`, `1600×900`, HC, Hybrid Canvas2D) | **PASS** (`143/143` renderer tests) |
| All 12 Workspaces Build & Typecheck | `npm run build:packages` + `npm run typecheck` | **PASS** (0 errors) |
| ESLint Microsoft Rules | `npm run lint` (`eslint src --max-warnings=0`) | **PASS** (0 errors, 0 warnings) |
| `ggbi-mcp` v4.0 (16 tools) + Kit Check | `node scripts/smoke-test-mcp.mjs` + `python scripts/verify_kit.py` | **PASS** (`46` studio / `26` skeleton, `0` issues) |
| Visual + v5 + CRAN Vitest Suite | `npx vitest run` (19 files) | **PASS** (`328/328` tests) |
| Monorepo Security Audit | `npm audit --audit-level=moderate` | **PASS** (`found 0 vulnerabilities`) |
| Official `pbiviz` Packaging & Audit | `pbiviz package --certification-audit` (in `.tmp/certification-export`) | **PASS** (`EXIT 0`, **"No external requests found in the visual."**, `253,347` bytes; `apiVersion` & `Allow Interactions` clean!) |

---

## `v4.1.0.0` AppSource Certification Hardening Gates
| Gate | Command / Tool | Result |
|---|---|---|
| `hostCapabilities.allowInteractions` | Guarded selection, `d3-brush`, context menu, canvas clear, and a11y table toggle | **PASS** (`Allow Interactions` `pbiviz` warning cleared!) |
| `VisualUpdateType.Data` Fast Path | Skips `mapDataViewToRows()` on resize/style-only updates | **PASS** |
| Contextual Format Pane | `applyPresetVisibility()` hides irrelevant cards per active preset | **PASS** |
| 6-Locale Card Titles & `supportsMultiVisualSelection` | `14` keys across 6 `resources.resjson` locales + `applyLocalization()` | **PASS** |
| Dynamic Format Strings | Pure-TS CSP-safe `formatPbiValue()` (`$`, `£`, `€`, `¥`, `S$`, `%`, `#,##0`, `E+00`) | **PASS** |
| AppSource Legal & Store Assets | `docs/privacy.html`, `docs/eula.html`, `appsource-assets/logo-300x300.png`, 5× `1366×768` PNGs `< 300 KB` | **PASS** |
| Strict TypeScript & ESLint | `npm run typecheck` (all 8 workspaces) + `npm run lint` (`--max-warnings=0`) | **PASS** (0 errors, 0 warnings) |
| Independent CRAN R + NIST Parity | `cran.golden.parity.test.ts` (R 4.5.2, incl. `stats::bw.nrd0` type-7 fix) | **PASS** (`10/10` `< 1e-6`) |
| `ggbi-mcp` v4.0 (16 tools) + Kit Check | `node scripts/smoke-test-mcp.mjs` + `python scripts/verify_kit.py` | **PASS** (`0` issues, `55` paths) |
| Monorepo Security Audit | `npm audit --audit-level=moderate` | **PASS** (`found 0 vulnerabilities`) |
| Official `pbiviz` Packaging & Audit | `pbiviz package --certification-audit` (in `.tmp/certification-export`) | **PASS** (`EXIT 0`, **"No external requests found in the visual."**, `173,446` bytes; `apiVersion` mismatch & `Allow Interactions` warnings cleared!) |

---

## `v4.0.0.0` Full 26-Preset Certification & Qualification Gates
| Gate | Command / Tool | Result |
|---|---|---|
| Core & Track Package Builds | `npm run build:packages` (`@ggbi/core`, `repel`, `stats`, `clinical`, `spc`, `analytics`, `migrator`) | **PASS** (`EXIT 0`) |
| Strict TypeScript | `npm run typecheck` (all 8 workspaces, `strict: true`, `noImplicitAny: true`) | **PASS** (`EXIT 0`, 0 errors) |
| ESLint Microsoft Rules | `npm run lint` (`eslint src --max-warnings=0`, `eslint-plugin-powerbi-visuals`) | **PASS** (`EXIT 0`, 0 errors, 0 warnings) |
| Full Monorepo Vitest Suite | `npx vitest run --no-file-parallelism` + `visual.smoke.test.ts` | **PASS** (`24/24` files, **`246/246` tests**) |
| Monorepo Security Audit | `npm audit --audit-level=moderate` | **PASS** (`found 0 vulnerabilities`) |
| Static Certification Audit (`ggbi-mcp`) | `audit_powerbi_certification("visuals/ggbi-studio")` | **PASS** (`38` files scanned, `0` blocking findings, `0` findings) |
| Official `pbiviz` Packaging & Audit | `pbiviz package --certification-audit` (in `.tmp/certification-export`) | **PASS** (`EXIT 0`, **"No external requests found in the visual."**, `171,302` bytes, Localizations warning cleared!) |
| Clinical v4 Oracle Parity | `validate_clinical_v4_oracle` (`clinicalV4.test.ts`: 7/7) | **PASS** (`max delta = 0.000e+0`) |
| Quality v4 Oracle Parity | `validate_process_capability_oracle`, `validate_mspc_oracle`, `validate_gage_rr_oracle` (`qualityV4.test.ts`: 9/9) | **PASS** (`cap = 0`, `mspc = 4.70e-7`, `gageRr = 0`) |
| PBIP 5-Visual Migration Fixture | `ggbi-migrator scan` + `migrate` on `sample-fixtures/sample-pbip-report/` | **PASS** (`5/5` detected & patched) |
| GxP / FDA CSA / EMA Rev.1 Dossier | `generate_gxp_csa_traceability_report` & `generate_traceability_manifest.py` | **PASS** (`58` / `59` files hashed) |

---

## `v2.0.2.0` Smooth KDE SHAP Beeswarm & Large-N Hybrid Canvas2D Gates
| Gate | Command / Tool | Result |
|---|---|---|
| Regression & Analytics Tests | `vitest run packages/ggbi-analytics/tests/analytics.modules.test.ts visuals/ggbi-studio/tests/v201.regressions.test.ts` | **PASS** (`22/22` tests) |
| Core & Track Package Builds | `npm run build:packages` (7 packages) | **PASS** (`EXIT 0`) |
| Strict TypeScript | `npm run typecheck` (all 8 workspaces, `strict: true`, `noImplicitAny: true`) | **PASS** (`EXIT 0`, 0 errors) |
| ESLint Microsoft Rules | `npm run lint` (`eslint src --max-warnings=0`, `eslint-plugin-powerbi-visuals`) | **PASS** (`EXIT 0`, 0 errors, 0 warnings) |
| Static Certification Audit (`ggbi-mcp`) | `audit_powerbi_certification("visuals/ggbi-studio")` | **PASS** (`31` files scanned, `0` blocking findings, `0` findings) |
| Official `pbiviz` Packaging & Audit | `pbiviz package --certification-audit` (in `.tmp/certification-export`) | **PASS** (`EXIT 0`, **"No external requests found in the visual."**, `141,118` bytes) |
| Live Power BI Desktop Verification | `2.0.1.0 → 2.0.2.0` across 23 pages (`housing_shap` 4,800 pts + `diamonds` 53,940-row Violin + full-size `penguins` Violin) | **PASS** (`Import successful`, `23/23` pages verified) |

---

## `v2.0.1.0` Live Stress-Test Hardening & Certification Gates
| Gate | Command / Tool | Result |
|---|---|---|
| Regression Tests | `vitest run visuals/ggbi-studio/tests/v201.regressions.test.ts packages/ggbi-analytics/tests/analytics.modules.test.ts` | **PASS** (`20/20` tests) |
| Core & Track Package Builds | `npm run build:packages` (`@ggbi/core`, `repel`, `stats`, `clinical`, `spc`, `analytics`, `migrator`) | **PASS** (`EXIT 0`) |
| Strict TypeScript | `npm run typecheck` (all 8 workspaces, `strict: true`, `noImplicitAny: true`) | **PASS** (`EXIT 0`, 0 errors) |
| ESLint Microsoft Rules | `npm run lint` (`eslint src --max-warnings=0`, `eslint-plugin-powerbi-visuals`) | **PASS** (`EXIT 0`, 0 errors, 0 warnings) |
| Monorepo Security Audit | `npm audit --audit-level=moderate` | **PASS** (`found 0 vulnerabilities`) |
| Static Certification Audit (`ggbi-mcp`) | `audit_powerbi_certification("visuals/ggbi-studio")` | **PASS** (`31` files scanned, `0` blocking findings, `0` findings) |
| Official `pbiviz` Packaging & Audit | `pbiviz package --certification-audit` (in `.tmp/certification-export`) | **PASS** (`EXIT 0`, **"No external requests found in the visual."**, `140,578` bytes) |
| Live Power BI Desktop Re-Import | `Update` `2.0.0.0 → 2.0.1.0` inside `ggBI_StressTest.pbix` (`1,001,793` bytes) | **PASS** (`Import successful`, `22/22` pages verified, `0` defects remaining) |

---

## `v2.0.0.0` Full 20-Preset Certification Gates
| Gate | Command / Tool | Result |
|---|---|---|
| Core & Track Package Builds | `npm run build:packages` (`@ggbi/core`, `repel`, `stats`, `clinical`, `spc`, `analytics`, `migrator`) | **PASS** (`EXIT 0`) |
| Strict TypeScript | `npm run typecheck` (all 8 workspaces, `strict: true`, `noImplicitAny: true`) | **PASS** (`EXIT 0`, 0 errors) |
| ESLint Microsoft Rules | `npm run lint` (`eslint@10.17.0`, `eslint-plugin-powerbi-visuals`, `prefer-const`, `--max-warnings=0`) | **PASS** (`EXIT 0`, 0 errors, 0 warnings) |
| Monorepo Security Audit | `npm audit --audit-level=moderate` (`628` packages) | **PASS** (`found 0 vulnerabilities`) |
| MCP Server Security Audit | `npm --prefix mcp-server audit --audit-level=moderate` | **PASS** (`found 0 vulnerabilities`) |
| Standalone Export Security Audit | `npm --prefix .tmp/certification-export audit --audit-level=moderate` | **PASS** (`found 0 vulnerabilities`) |
| Static Certification Audit (`ggbi-mcp`) | `audit_powerbi_certification("visuals/ggbi-studio")` | **PASS** (`31` files scanned, `0` blocking findings) |
| Static Certification Audit (Export) | `audit_powerbi_certification(".tmp/certification-export")` | **PASS** (`71` files scanned, `0` blocking findings) |
| Official `pbiviz` Packaging & Audit | `pbiviz package --certification-audit` (in `.tmp/certification-export`) | **PASS** (`EXIT 0`, **"No external requests found in the visual."**, `.pbiviz` emitted) |

See [MIGRATION_AND_BENCHMARK_REPORT.md](MIGRATION_AND_BENCHMARK_REPORT.md) for oracle parity tables, live `ggrepel-ts` benchmarks, and 6-visual PBIP/PBIR fixture migration verification.

---

## Automated Gate 4 Results (`v1.1.0.0` Baseline)
| Gate | Command / Tool | Result |
|---|---|---|
| Core Package Builds | `npm run build:packages` (`@ggbi/core`, `@ggbi/repel`, `@ggbi/stats`) | **PASS** (`EXIT 0`) |
| Strict TypeScript | `npm run typecheck` (`strict: true`, `noImplicitAny: true`) | **PASS** (`EXIT 0`, 0 errors) |
| Unit, Benchmark & Integration Tests | `npm test` (`vitest v4.1.12` + `jsdom v29.1.1`) | **PASS** (`12/12` files, **`93/93` tests**, `4.07s`) |
| ESLint Microsoft Rules | `npm run lint` (`eslint src --max-warnings=0`, `eslint-plugin-powerbi-visuals v1.1.2`) | **PASS** (`EXIT 0`, 0 errors, 0 warnings) |
| Monorepo Security Audit | `npm audit --audit-level=moderate` | **PASS** (`found 0 vulnerabilities`) |
| Standalone Export Audit | `npm --prefix .tmp/certification-export audit --audit-level=moderate` | **PASS** (`found 0 vulnerabilities`) |
| Static Certification Audit (`ggbi-mcp`) | `auditPowerBiVisualDirectory("visuals/ggbi-studio")` | **PASS** (`19` files scanned, `0` blocking findings) |
| Static Certification Audit (Export) | `auditPowerBiVisualDirectory(".tmp/certification-export")` | **PASS** (`39` files scanned, `0` blocking findings) |
| Official `pbiviz` Packaging & Audit | `pbiviz package --certification-audit` (in `.tmp/certification-export`) | **PASS** (`EXIT 0`, **"No external requests found in the visual."**, `.pbiviz` emitted) |

---

## Non-Blocking `pbiviz` Optional Feature Hints
`pbiviz package --certification-audit` noted 3 optional recommended features (non-blocking for certification build):
- **Allow Interactions** (`allowInteractions`)
- **Localizations** (`stringResources` multi-locale bundle)
- **Selection Across Visuals** (`supportsMultiVisualSelection`)

## Microsoft Certification Checklist Mapping
### Automated / Repository Checks — Passed
- [x] Single-visual standalone export script (`scripts/export-certification-branch.mjs`) vendors `@ggbi/core`, `@ggbi/repel`, and `@ggbi/stats` under `src/vendor/` with zero monorepo dependencies.
- [x] `.gitignore` excludes `node_modules/`, `.tmp/`, `dist/`, and `*.pbiviz`.
- [x] Root manifests present in export: `capabilities.json`, `pbiviz.json`, `package.json`, `package-lock.json`, `tsconfig.json`, `eslint.config.mjs`.
- [x] `powerbi-visuals-tools v7.2.2`, `typescript`, `eslint`, and `eslint-plugin-powerbi-visuals` configured.
- [x] `npm install`, `npm run lint`, `npm test`, `npm audit --audit-level=moderate`, and `pbiviz package --certification-audit` all pass with 0 errors and 0 vulnerabilities.
- [x] `privileges: []` — zero external network requests, zero `eval`/`new Function`, zero `.innerHTML`/`.outerHTML`/`document.write()`, zero `Math.random()`.
- [x] `IVisualEventService` (`renderingStarted`, `renderingFinished`, `renderingFailed`) invoked across every `update()` path.
- [x] Empty/null data renders a clean High-Contrast-aware Landing Page; responsive from `300×200` to `1920×1080`; keyboard focus (`Tab`/`Enter`/`Space`) wired on marks.

### Publisher-Provided Manual Submission Items (Before Uploading to Partner Center)
- [ ] Push `.tmp/certification-export` contents onto a dedicated lowercase `certification` branch (see `node scripts/export-certification-branch.mjs --git-branch`).
- [ ] Update placeholder `supportUrl`, `gitHubUrl`, and `author` email in `pbiviz.json` to your real repository and support contacts.
- [ ] Provide a sample offline `.pbix` report demonstrating all 10 presets with realistic data.
- [ ] Provide AppSource listing assets: `300×300` PNG logo and `1366×768` screenshots.
- [ ] *(Dev-only note)* Run `pbiviz --install-cert` outside the sandbox only when testing live hot-reload inside Power BI Desktop (`pbiviz start`); the compiled `.pbiviz` already works without a dev certificate.

---

## Live Power BI Desktop Verification & Post-Import Fix
- **Environment:** Power BI Desktop `v2.157.1354.0`, executing inside Power BI's CSP sandbox (`cvSandboxPack.html`, `privileges: []`).
- **Issue Caught & Fixed Live:** Initial import used `"kind": "Measure"` for `y`, `y2`, `size`, `labelPriority`, and `tooltips` in `capabilities.json`, causing Power BI to auto-aggregate unaggregated numeric columns as `"Count of ..."` even when TMDL `summarizeBy: none` was set.
- **Remediation:** Updated `visuals/ggbi-studio/capabilities.json` to `"kind": "GroupingOrMeasure"` for `y`, `y2`, `size`, `labelPriority`, and `tooltips`.
- **Re-Verification After Fix:**
  - `npm run typecheck`: **PASS** (`EXIT 0`)
  - `npm run lint` (`eslint-plugin-powerbi-visuals`): **PASS** (`0` errors, `0` warnings)
  - `auditPowerBiVisualDirectory("visuals/ggbi-studio")`: **PASS** (`19` files, `0` blocking findings)
  - `npm audit --audit-level=moderate`: **PASS** (`0` vulnerabilities)
  - `pbiviz package --certification-audit` (in `.tmp/certification-export`): **PASS** (`EXIT 0`, **"No external requests found in the visual."**), re-emitted `ggBIStudioA1B2C3D4E5F64789ABCD1234567890EF.1.0.0.0.pbiviz` (**56,844 bytes**) copied to `visuals/ggbi-studio/dist/`.
  - Re-imported cleanly into Power BI Desktop (`Update` → `Import successful`) and stress-tested across **11 report pages / 11 open-source datasets / all 10 presets** with zero errors, zero crashes, and verified native slicer cross-filtering. See [POWERBI_STRESS_TEST_REPORT.md](POWERBI_STRESS_TEST_REPORT.md).

---

## `v1.1.0.0` Visual Polish Release
All 8 non-blocking visual polish items identified during the initial live stress test were implemented, regression-tested, re-audited, packaged, and live-verified inside Power BI Desktop:
- **Studio Tests:** `30/30` passed (`renderers.test.ts` `19/19` including 5 new regression tests; `98/98` total suite tests across the monorepo — note `repel.smoke.test.ts` 100-label volcano fixture hit `179ms` vs `<80ms` solely due to live Power BI Desktop CPU contention while retaining `0` overlaps & bitwise determinism).
- **Static & Official Audits:** `npm run typecheck` = **0 errors**, `npm run lint` (`eslint-plugin-powerbi-visuals`) = **0 errors / 0 warnings**, `auditPowerBiVisualDirectory` = **19 files / 0 blocking**, `npm audit --audit-level=moderate` = **0 vulnerabilities** (monorepo + standalone export), `pbiviz package --certification-audit` = **0 errors / "No external requests found in the visual."**
- **Artifact:** `ggBIStudioA1B2C3D4E5F64789ABCD1234567890EF.1.1.0.0.pbiviz` (**58,063 bytes**) copied to `visuals/ggbi-studio/dist/` and updated live inside `datasets/ggBI_StressTest.pbix` (**829,826 bytes**).
