# ggBI v5 Verification, Debugging & Enterprise Governance Manual

## 1. Live Power BI Service Debugging Workflow
Power BI Desktop does not expose browser DevTools. Always debug live via Power BI Service:
1. Run `pbiviz --install-cert` (one-time HTTPS dev certificate).
2. Run `pbiviz start` inside `starter-templates/ggbi-visual-skeleton/`.
3. Open `https://app.powerbi.com` -> Enable **Developer Visual** -> Drop Developer Visual on a report -> Inspect console, network (must be 0 external calls), and DOM in Edge/Chrome DevTools.

## 2. Independent Ground-Truth Validation (Anti-Circularity Rule)
Never validate a TypeScript statistical module solely against a copy of itself. Generate frozen JSON fixtures via `Rscript tests/golden-r-parity/generate_cran_golden_fixtures.R` (`pROC`, `survRM2`, `tidycmprsk`, `dcurves`, `drc`, `qicharts2`, `SixSigma`) and NIST Section 6 datasets, and assert `< 1e-6` tolerance in Vitest.

## 3. Enterprise Governance Pre-Flight (4 Admin Checks)
- Tenant setting: **Allow visuals created using the Power BI SDK** (disabled by default).
- Tenant setting: **Add and use certified visuals only** (blocks uncertified `.pbiviz` in Service until AppSource certification completes).
- Desktop Group Policy alignment: `EnableCustomVisuals` & `EnableUncertifiedVisuals`.
- PBIP AI-edit reload rule: After AI/CLI modifies PBIR files on disk, **Close -> Do Not Save -> Reopen** in Power BI Desktop to reload from disk cleanly.
