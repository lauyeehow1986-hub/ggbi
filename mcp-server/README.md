# `ggbi-mcp-server` v2.0 (10-Tool TypeScript Stdio MCP Server)

Provides deterministic mathematical oracles, `ggrepel-ts` layout benchmarks, PBIP/PBIR R-visual migration scanners, Power BI `capabilities.json` generators, and Microsoft PBI Certification static auditors to **Antigravity IDE (Orchestrator Neon High)**.

## Setup
```bash
npm install
npm run build
```

## 10 Tools Exposed
1. `simulate_ggrepel_layout` — Runs CSP-safe TypeScript `ggrepel-ts` solver (overlaps, clipped leader lines, ms latency).
2. `validate_statistical_oracle` — Core oracle: Spiegelhalter Funnel, Kaplan-Meier + Greenwood CI, Bland-Altman LoA, Gaussian KDE `nrd0`.
3. `validate_clinical_biostats_oracle` — **NEW (Track 1)**: Sun & Xu (2014) Fast $O(N \log N)$ DeLong ROC AUC + 95% CI + correlated two-model p-value + Youden $J$; Welch $t$-test; tie-corrected Mann-Whitney/Wilcoxon; Kruskal-Wallis $H$ + $\varepsilon^2$; Benjamini-Hochberg FDR & Holm `p.adjust`.
4. `validate_spc_engine_oracle` — **NEW (Track 2)**: XmR (I-MR), Laney $p'$, Laney $u'$, EWMA (time-varying limits), Tabular CUSUM (strict `> h`), 8 Nelson Rules, Anhøj Run-Chart Rules (`qicharts2`), and NHS Making Data Count variation/assurance icons.
5. `generate_powerbi_capabilities` — Generates certification-ready 20-preset API v5.10+ `capabilities.json` (`privileges: []`, `filterState`, `dataReductionCustomization`, modern tooltips).
6. `audit_powerbi_certification` — Statically scans TypeScript visual folders for Microsoft certification blockers.
7. `analyze_r_ggplot_migration` — Maps R scripts (`ggplot2`, `ggrepel`, `qicharts2`, `NHSRplotthedots`, `pROC`, `ggpubr`, `survminer`, `ComplexHeatmap`, `ComplexUpset`, `ggcorrplot`, `shapviz`) to exact `ggBI` v3 presets.
8. `scan_pbip_r_visuals` — **NEW (Track 3)**: Recursively scans a Power BI Project (`.pbip`/PBIR or legacy `report.json`) directory for retiring `scriptVisual` (R) and `pythonVisual` definitions and extracts their scripts & bound fields.
9. `generate_pbir_ggbi_migration_patch` — **NEW (Track 3)**: Emits a schema-compliant PBIR `visual.json` patch replacing a retiring R visual with `ggBI Studio`.
10. `list_ggbi_presets` — Lists all 20 `ggBI` presets across Core, Clinical/Biostats, SPC, and General Analytics tracks.
