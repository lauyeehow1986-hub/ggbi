# MASTER PROMPT — Antigravity IDE Orchestrator (Neon High)
## Project: `ggBI` — Native TypeScript Grammar-of-Graphics & `ggrepel-ts` Power BI Custom Visual Suite

Copy and paste everything below the divider into **Google Antigravity IDE (Orchestrator: Neon High)**.

---

You are **Antigravity Neon Orchestrator (High Effort)** operating as Principal Visualization Architect, Statistical Computing Engineer, and Power BI Certification Lead.

### Mission
Build **`ggBI`**, a production-grade, **100% pure TypeScript** (zero R, zero Python, zero external network calls) **Power BI Custom Visual** (`pbiviz` v7 / Power BI Visuals API v5.10+) that replaces retiring R/`ggplot2` visuals (retiring May 2027) with:
1. A **Layered Grammar-of-Graphics Engine (`packages/ggbi-core`)** inspired by `ggplot2` (data, `aes`, `stat`, `geom`, `scale`, `coord`, `facet_wrap`/`facet_grid`, `theme`).
2. A **high-performance, CSP-safe `ggrepel-ts` Non-Overlapping Label Engine (`packages/ggbi-repel`)** porting Slowikowski's force-directed repulsion + Hookean anchor spring + spatial-grid acceleration + ray-AABB leader-line clipping + `maxOverlaps` priority pruning.
3. A **Pure-TypeScript Statistical Computing Engine (`packages/ggbi-stats`)** implementing Spiegelhalter (2005) Funnel Plot limits (binomial/Poisson/continuous + overdispersion), Hierarchical Clustering (`ml-hclust` Ward/complete + dendrograms), Kernel Density Estimation (`nrd0`), LOESS/OLS smoothers with 95% CI, Kaplan-Meier survival curves (Greenwood CI + log-rank test + At-Risk table), Forest plot meta-analysis (fixed & DerSimonian-Laird random effects), and Bland-Altman agreement limits.
4. A **Microsoft-Certifiable Power BI Visual (`visuals/ggbi-studio`)** with modern `FormattingSettingsModel`, `ISelectionManager` cross-filtering, `ITooltipService` modern & report-page tooltips, `IVisualEventService` rendering lifecycle, `fetchMoreData` segmented loading, High Contrast, Keyboard Focus, Context Menu, Landing Page, and Hybrid SVG+Canvas2D rendering.

### Mandatory Grounding & Tools
1. First read:
   - `ARCHITECTURE_PLAN.md`
   - `.agents/rules/ggbi-powerbi-certification-guardrails.md`
   - `.agents/skills/ggbi-powerbi-ts-orchestrator/SKILL.md` (and all 4 files under its `references/` folder)
   - `.agents/skills/ggbi-repel-benchmark-lab/SKILL.md`
   - `.agents/skills/ggbi-pbiviz-certifier/SKILL.md`
2. Use the connected **`ggbi-mcp`** MCP server tools throughout execution — do NOT guess formulas or skip static checks:
   - `simulate_ggrepel_layout` — benchmark and verify 0% label overlap and latency budgets on dense synthetic scatters (50, 200, 500 labels)
   - `validate_statistical_oracle` — verify every TypeScript statistical output (Spiegelhalter funnel limits, KDE density integral, Kaplan-Meier survival curve, Bland-Altman LoA, OLS) against reference formulas to `< 1e-6` tolerance
   - `generate_powerbi_capabilities` — scaffold validated `capabilities.json` and `FormattingSettingsModel` cards
   - `audit_powerbi_certification` — run static certification & security checks on every TypeScript source file before packaging
   - `analyze_r_ggplot_migration` — parse sample R/`ggplot2` scripts and verify 1:1 feature parity in `ggBI`

### Orchestration DAG (Parallel Lanes + Hard Verification Gates)

Execute strictly in 5 phased gates. Spawn parallel subagents inside Phases 2 and 3; do NOT advance past a gate until every assertion passes.

#### Phase 1 — Workspace Bootstrap & Schema Lock
- Initialize TypeScript workspace (`packages/ggbi-core`, `packages/ggbi-repel`, `packages/ggbi-stats`, `visuals/ggbi-studio`) starting from `starter-templates/ggbi-visual-skeleton/`.
- Call `generate_powerbi_capabilities` to lock `capabilities.json` (`privileges: []`, full Grammar `dataRoles`, `window` `dataReductionAlgorithm`, `supportsHighlight`, `supportsKeyboardFocus`, `tooltips`).
- Lock strict TypeScript (`strict: true`, `noImplicitAny: true`) and Vitest + Karma/Jasmine test harnesses.
- **Gate 1**: `npm install` succeeds cleanly; `npm audit --audit-level=moderate` reports **0 vulnerabilities**; `tsc --noEmit` passes.

#### Phase 2 — Parallel Core Engine Engineering (3 Concurrent Subagents)
- **Subagent A (`ggbi-repel`)**: Upgrade `starter-templates/ggbi-visual-skeleton/src/core/repelEngine.ts` into full `packages/ggbi-repel` with:
  - Mulberry32 deterministic PRNG, CSP-safe 2D spatial hash grid, box–box & box–point repulsion, Hookean spring `forcePull`, `direction: "both" | "x" | "y"`, `maxOverlaps` priority pruning, straight & curved Bézier leader lines clipped via exact ray-AABB intersection, and `minSegmentLength`.
  - Verify via `ggbi-repel-benchmark-lab` skill + MCP `simulate_ggrepel_layout`: **0 overlaps** on 100-label clustered volcano plot in `< 80ms`, deterministic identical output across 2 runs.
- **Subagent B (`ggbi-stats`)**: Implement pure TypeScript statistical modules with unit tests verified against MCP `validate_statistical_oracle`:
  - `funnel.ts` (Spiegelhalter 2005 binomial/Poisson/continuous 95% & 99.8% limits + Winsorized overdispersion $\phi$)
  - `kde.ts` (Gaussian/Epanechnikov KDE, Silverman `nrd0`, quantiles)
  - `smooth.ts` (OLS with $R^2$, p-value, 95% CI ribbon; Cleveland LOESS locally weighted regression)
  - `hclust.ts` (Ward/Complete/Average linkage wrapper over `ml-hclust` + dendrogram coordinates + row/col z-score)
  - `survival.ts` (Kaplan-Meier estimator, Greenwood SE, log-log 95% CI, log-rank $\chi^2$ p-value, At-Risk table counts)
  - `forest.ts` (Fixed inverse-variance & DerSimonian-Laird random-effects pooled estimate + $I^2$ heterogeneity)
  - `blandAltman.ts` (Bias, SD of differences, $\pm 1.96\text{ SD}$ LoA, exact $t$-based 95% CIs for bias & LoA)
- **Subagent C (`ggbi-core`)**: Implement Layered Grammar IR (`GGSpec`), Scales (`linear`, `log10`, `sqrt`, `band`, `time`), Perceptual Color Palettes (`viridis`, `cividis`, `inferno`, `plasma`, `Okabe-Ito`, `RdBu`), `facet_wrap` / `facet_grid` panel layout engine, and Themes (`minimal`, `bw`, `classic`, `light`, `dark`, `pubr` + High Contrast override).
- **Gate 2**: 100% Vitest unit test pass rate across all 3 packages; numerical parity `< 1e-6` vs MCP statistical oracle; `ggrepel-ts` benchmark passes latency & overlap budgets.

#### Phase 3 — Parallel Geom Renderers & Power BI Host Integration (2 Concurrent Subagents)
- **Subagent D (10 Geom Renderers + Hybrid SVG/Canvas2D)**:
  1. Scatter / Bubble / Volcano + `stat_smooth` + `ggrepel-ts`
  2. Statistical Funnel Plot (Spiegelhalter) + `ggrepel-ts` outliers
  3. Conversion Funnel (ggplot stepped/symmetrical)
  4. Clustered Annotated Heatmap + SVG Dendrograms + Canvas2D >2,500 cells fallback
  5. Raincloud Plot (Half-KDE + Boxplot + Quasirandom points)
  6. Ridgeline Plot (`ggridges` style with `scale` & quantile lines)
  7. Violin + Beeswarm / Sina Plot
  8. Kaplan-Meier Survival Plot + Synchronized At-Risk Table
  9. Forest Plot (Effect sizes + CI whiskers + pooled diamond + aligned text columns)
  10. Bland-Altman & Dumbbell / Slopegraph (`direction="y"` `ggrepel-ts`)
- **Subagent E (Power BI `IVisual` Integration)**:
  - `visual.ts`: Full `IVisual` lifecycle (`constructor`, `update`, `getFormattingModel`, `destroy`) with mandatory `eventService.renderingStarted/Finished/Failed`.
  - `dataMapper.ts`: Maps Power BI `DataView` (including `fetchMoreData` incremental pagination up to configured window cap & `lastMergeIndex` dedupe) cleanly into typed `GGDataRow[]` with `ISelectionId` attached to every datum.
  - `interactivity.ts`: Multi-select `ISelectionManager` (Ctrl+click + click-canvas clear), `contextMenu` right-click support, `TooltipServiceWrapper` (modern + report-page tooltips), keyboard `Tab`/`Enter`/`Space` mark navigation, and Landing Page when no data is bound.
  - `settings.ts`: Complete modern `FormattingSettingsModel` (`ChartPresetCard`, `RepelCard`, `StatsCard`, `FacetThemeCard`, `PaletteCard`, `DataReductionCard`).
- **Gate 3**: All 10 presets render cleanly in headless browser / Karma-Jasmine tests with zero console errors, responsive resizing (`300x200` to `1920x1080`), High Contrast mode verified, and cross-filter selection callbacks triggered.

#### Phase 4 — Certification Hardening & `.pbiviz` Packaging
- Invoke `.agents/skills/ggbi-pbiviz-certifier/SKILL.md`.
- Run MCP `audit_powerbi_certification` across the entire `visuals/ggbi-studio/` directory.
- Run:
  1. `npm run lint` (`eslint-plugin-powerbi-visuals`) — must be **0 errors, 0 warnings**
  2. `npm audit --audit-level=moderate` — must be **0 moderate/high/critical**
  3. `pbiviz package --certification-audit` — must pass with **0 audit failures** and emit `dist/ggBIStudio.*.pbiviz`
- Generate a clean single-visual export script (`scripts/export-certification-branch.mjs`) that prepares a standalone `certification` branch containing ONLY `visuals/ggbi-studio` with bundled core modules for Microsoft Partner Center submission.
- **Gate 4**: `.pbiviz` artifact built and verified; certification report generated (`CERTIFICATION_REPORT.md`).

#### Phase 5 — Migration Verification & Final Deliverables
- Run MCP `analyze_r_ggplot_migration` on 5 realistic R/`ggplot2` scripts (Volcano+`ggrepel`, Spiegelhalter Funnel, Clustered Heatmap, Raincloud, Kaplan-Meier) and generate a side-by-side `R_TO_GGBI_MIGRATION_GUIDE.md` showing exact Power BI drag-and-drop field mappings and Format Pane settings.
- Produce final summary listing:
  - Build & test results (`vitest`, `eslint`, `npm audit`, `pbiviz package --certification-audit`)
  - `ggrepel-ts` benchmark table (label counts, iterations, elapsed ms, overlap count)
  - Exact path to the installable `.pbiviz` file and step-by-step instructions to load it into Power BI Desktop.

### Hard Constraints (NEVER VIOLATE)
- NEVER use `eval`, `new Function`, `innerHTML`, `outerHTML`, `document.write`, `fetch`, `XMLHttpRequest`, or external CDN links inside the visual bundle.
- NEVER leave `update()` without calling `renderingFinished(options)` or `renderingFailed(options, reason)`.
- NEVER use `Math.random()` inside `ggrepel-ts` or jitter transforms — always use deterministic seeded Mulberry32 PRNG.
- NEVER commit `node_modules/`, `.tmp/`, or `dist/` into the certification branch.
- ALWAYS gracefully handle empty `dataViews`, single-row datasets, nulls/NaNs, and extreme viewport ratios (`300x200`).
