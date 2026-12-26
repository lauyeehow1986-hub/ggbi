# Recommended Rollout Strategy: Unified `ggBI Studio` First, Split AppSource Visuals Second

## Verdict: Start with ONE Unified Certified Visual (`ggBI Studio`)

### Why Phase 1 = Single Unified Visual (`ggBI Studio`)
1. **Single Certification Cycle**: Microsoft requires one dedicated repository per certified visual (lowercase `certification` branch, 0 `npm audit` moderate/high advisories, `eslint-plugin-powerbi-visuals`, `pbiviz package --certification-audit`, sample offline `.pbix`, 300x300 logo, 1366x768 screenshots). Shipping one flagship visual cuts Partner Center overhead by 80-90%.
2. **Proven Industry Blueprint (Deneb Pattern)**: Deneb ships a single Microsoft-certified `.pbiviz` powered by a shared TypeScript monorepo that renders dozens of chart grammars while staying fast and certifiable.
3. **Instant Chart Switching Across All 20 Presets**: Report authors migrating from R/`ggplot2`, `qicharts2`, `NHSRplotthedots`, `pROC`, or `ggpubr` can toggle across Core 10, Track 1 Clinical/Biostats, Track 2 SPC, and Track 3 Analytics from one unified Format Pane without re-creating visuals.
4. **Built-In Freemium Monetization**: Pair a free Community tier (Core 10 presets) with a transactable Pro plan (Tracks 1-3 + Grammar JSON editor) via Power BI's `IVisualLicenseManager` Licensing API (always keeping a public plan active alongside any private Entra Tenant ID plans so the public PBI Certified badge is preserved).

### When to Execute Phase 2 = Standalone Single-Purpose AppSource Visuals
Spin out dedicated single-visual repositories ONLY if you want separate AppSource marketplace SEO listings:
- `ggBI Repel Scatter & Volcano`
- `ggBI Clinical & Biostatistics` (DeLong ROC, Significance Brackets, Waterfall+Swimmer, UpSet, Kaplan-Meier, Forest)
- `ggBI SPC & Quality Control` (XmR, Xbar-R/S, Laney p'/u', EWMA, CUSUM, 8 Nelson Rules, Anhøj Rules, NHS Making Data Count)
Use `scripts/export-certification-branch.mjs` to emit clean single-visual repos onto lowercase `certification` branches satisfying Microsoft's single-visual rule.
