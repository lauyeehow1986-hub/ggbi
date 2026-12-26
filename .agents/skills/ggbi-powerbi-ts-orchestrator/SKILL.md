---
name: ggbi-powerbi-ts-orchestrator
description: Architect, build, statistically validate, and certify native TypeScript Grammar-of-Graphics and ggrepel-ts Power BI Custom Visuals (pbiviz v7 / API v5.10+) replacing retiring R/Python visuals. Use when building ggplot2-equivalent charts (ggrepel scatter/volcano, Spiegelhalter funnel, clustered heatmap, raincloud, ridgeline, violin/beeswarm, Kaplan-Meier survival, forest, Bland-Altman) in Power BI without R or Python.
---

# ggBI Power BI TypeScript Orchestrator Skill

## When to Invoke
- Designing or implementing native TypeScript Power BI custom visuals (`pbiviz`) as replacements for retiring R/Python visuals (May 2027 deadline).
- Implementing `ggrepel-ts` non-overlapping text/label placement with leader-line clipping.
- Building publication-grade `ggplot2`-equivalent statistical charts with full Power BI interactivity (cross-filtering, modern tooltips, high contrast, `fetchMoreData`, PDF/PPTX export).
- Preparing a visual for Microsoft AppSource **PBI Certified** review.

## Core Architecture Rules
1. **Layered Grammar IR (`GGSpec`)**: Separate `data` → `aes` → `stat` → `geom` → `scale` → `coord` → `facet` → `theme`. Never tangle D3 DOM code directly with statistical computations or Power BI `DataView` parsing.
2. **CSP-Safe `ggrepel-ts`**: Run force-directed box-box repulsion + box-point repulsion + Hookean anchor spring inside a deterministic seeded spatial grid with a hard time cap (`maxTimeMs <= 250ms`) so Power BI never approaches its 30-second render timeout.
3. **Hybrid Rendering**: Render SVG for crisp exportable vector graphics up to `2,500` marks; automatically switch the base mark layer to HTML5 `<canvas>` above `2,500` marks while keeping SVG axes, `ggrepel-ts` labels, and Voronoi/quadtree interactive hover/click layers.
4. **Native Power BI Citizenship**: Every mark carries an `ISelectionId` from `host.createSelectionIdBuilder()`. Wire `selectionManager.select(id, multiSelect)`, `selectionManager.showContextMenu(id, {x, y})`, and `ITooltipService` modern tooltips.

## Required Reference Manuals (Read Before Coding)
- `references/powerbi-api-v5-patterns.md` — Exact `IVisual`, `FormattingSettingsModel`, `fetchMoreData`, `ISelectionManager`, `ITooltipService`, `IVisualEventService`, High Contrast, and Keyboard patterns.
- `references/ggrepel-ts-physics-spec.md` — Exact equations, spatial grid, Mulberry32 PRNG, `maxOverlaps` pruning, and ray-AABB segment clipping for `ggrepel-ts`.
- `references/ggplot-geoms-stats-catalog.md` — Exact mathematical formulas for Spiegelhalter Funnel Plots, AGNES Clustered Heatmaps, Silverman `nrd0` KDE, Cleveland LOESS, Kaplan-Meier + Greenwood CI + Log-Rank, Forest Meta-Analysis, and Bland-Altman LoA.
- `references/certification-audit-checklist.md` — Complete Microsoft Partner Center / AppSource certification requirements.

## MCP Server Tool Workflow (`ggbi-mcp`)
1. Call `generate_powerbi_capabilities` to generate/verify `capabilities.json` and `FormattingSettingsModel` stubs.
2. Call `validate_statistical_oracle` after implementing each module in `packages/ggbi-stats/` to confirm numerical accuracy within `1e-6`.
3. Call `simulate_ggrepel_layout` to stress-test `ggrepel-ts` convergence, overlap count, and millisecond latency.
4. Call `audit_powerbi_certification` before running `pbiviz package --certification-audit`.
5. Call `analyze_r_ggplot_migration` when converting existing R/`ggplot2` scripts from `.pbip`/`.pbir` reports into `ggBI` visual configurations.

## Definition of Done
- [ ] All 10 chart presets implemented and verified across `300x200`, `800x500`, and `1600x900` viewports.
- [ ] `ggrepel-ts` achieves `0` label-label and label-point overlaps on standard 100-label benchmark in `< 80ms`.
- [ ] Every statistical module verified against MCP oracle within `1e-6`.
- [ ] `npm run lint` (`eslint-plugin-powerbi-visuals`) passes with 0 errors.
- [ ] `npm audit --audit-level=moderate` passes with 0 findings.
- [ ] `pbiviz package --certification-audit` succeeds and produces `.pbiviz`.
