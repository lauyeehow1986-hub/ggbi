# Recommended Rollout Strategy: Unified `ggBI Studio` First, Split AppSource Visuals Second

## Verdict: Start with ONE Unified Certified Visual (`ggBI Studio`)

### Why Phase 1 = Single Unified Visual (`ggBI Studio`)
1. **Single Certification Cycle**: Microsoft requires one dedicated repository per certified visual (lowercase `certification` branch, 0 `npm audit` moderate/high advisories, `eslint-plugin-powerbi-visuals`, `pbiviz package --certification-audit`, sample offline `.pbix`, 300x300 logo, 1366x768 screenshots). Shipping one flagship visual cuts Partner Center overhead by 80-90%.
2. **Proven Industry Blueprint (Deneb Pattern)**: Deneb ships a single Microsoft-certified `.pbiviz` powered by a shared TypeScript monorepo that renders dozens of Vega-Lite chart families while staying fast and certifiable.
3. **Instant Chart Switching**: Report authors coming from R/`ggplot2` can toggle between Scatter+ggrepel, Spiegelhalter Funnel, Raincloud, Violin+Beeswarm, and Clustered Heatmap without re-creating visuals.
4. **Zero Private-Submodule Friction**: Keeping all shared engines (`ggbi-core`, `ggbi-repel`, `ggbi-stats`) bundled inside the single `certification` branch avoids extra private npm/git-submodule reviewer credential setup for `pbicvsupport`.

### When to Execute Phase 2 = Standalone Single-Purpose AppSource Visuals
Spin out dedicated single-visual repositories ONLY if you plan to monetize or maximize public AppSource SEO:
- `ggBI Repel Scatter & Volcano` (tailored field wells: X, Y, Label, Priority, Size, Color)
- `ggBI Statistical Funnel` (tailored field wells: Numerator, Denominator/N, Institution, Group)
- `ggBI Clustered Heatmap` (tailored field wells: Row, Column, Value, Row Annotation)
Use `scripts/export-certification-branch.mjs` (generated in Phase 4) to emit clean, single-visual repos that satisfy Microsoft's strict "code for only one Power BI visual" rule.
