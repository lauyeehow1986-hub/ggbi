---
name: ggbi-v5-build-to-ship
description: Execute the ggBI v5 Feature-Freeze & Build-to-Ship vertical slice: repair schema/import defects, compile and run the first live .pbiviz via pbiviz start in Power BI Service Developer Visual, cross-validate all statistical engines against independent CRAN R & NIST golden fixtures (<1e-6), enforce Vitest coverage ratchets + Karma/Jasmine + Linux Docker Playwright CI, add CDISC ARD ingestion, and complete AppSource + PBI Certification ahead of May 2027.
---

# ggBI v5 Build-to-Ship & Pre-May 2027 Certification Skill

## Core Directive
**Freeze the preset catalog at 26.** No new chart types beyond Preset 26 until `ggBI Studio` compiles cleanly, passes independent CRAN/NIST golden tests, runs live via `pbiviz start` in Power BI Service Developer Visual, and clears Microsoft AppSource + PBI Certification.

## Mandatory Reference Manual
Read `references/cran-golden-parity-and-ci.md` before modifying tests, CI workflows, or AppSource submission checklists.

## Vertical-Slice Execution Order
1. **Phase 5.0 (Integrity Gate)**: Run MCP `validate_v5_visual_integrity` -> 0 issues (all 26 presets synced across `capabilities.json`, `settings.ts`, `grammarTypes.ts`; valid 20×20 `assets/icon.png`; zero broken `./clinicalOracle` imports; `PRO_PRESETS` covers 11–26).
2. **Phase 5.1 (First Live `.pbiviz` — 5 Anchor Presets)**: Run `pbiviz start` and test `scatter_repel`, `funnel_spiegelhalter`, `spc_control_suite`, `roc_delong`, and `kaplan_meier` live in Power BI Service Developer Visual + Performance Analyzer (1 row, 2 rows, 10,000 rows, nulls/infinities/negatives).
3. **Phase 5.2 (Independent Ground-Truth Parity & CI)**: Freeze CRAN/NIST reference vectors (`tests/golden-r-parity/generate_cran_golden_fixtures.R`), enforce Vitest coverage ratchet (`ci/coverage-threshold.json`), Karma/Jasmine `VisualBuilderBase` tests, `@modelcontextprotocol/inspector` CLI smoke tests, and Linux Docker Playwright `toHaveScreenshot()`.
4. **Phase 5.3 (Remaining 21 Presets + CDISC ARD)**: Complete Wave 2 & Wave 3 presets, Retina Canvas2D (>3,000 marks), and CDISC Analysis Results Dataset (ARD / `cards`+`cardx`) ingestion.
5. **Phase 5.4 (Two-Step AppSource + Certification Launch)**: Publish to AppSource first with offline `.pbix` + test plans, then submit the clean single-visual lowercase `certification` branch for up-to-4-week Microsoft PBI Certification before May 2027.
