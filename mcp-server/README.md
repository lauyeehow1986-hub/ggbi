# `ggbi-mcp-server` (TypeScript Stdio MCP Server)

Provides deterministic engineering tools, statistical oracles, `ggrepel-ts` physics benchmarks, Power BI `capabilities.json` generators, R-to-ggBI migration analyzers, and Microsoft Certification static auditors directly to **Antigravity IDE (Neon Orchestrator High)**.

## Setup
```bash
npm install
npm run build
```

## Tools Exposed
1. `simulate_ggrepel_layout` — Runs the real CSP-safe TypeScript `ggrepel-ts` solver on custom or synthetic datasets and returns final coordinates, clipped leader lines, elapsed ms, and remaining overlaps.
2. `validate_statistical_oracle` — Computes reference numerical outputs for Spiegelhalter Funnel limits, Gaussian KDE (`nrd0`), Kaplan-Meier survival + Greenwood CI, Bland-Altman LoA, or OLS regression.
3. `generate_powerbi_capabilities` — Generates validated Power BI `capabilities.json` (API v5.10+) for any `ggBI` chart preset or unified studio.
4. `audit_powerbi_certification` — Scans a local TypeScript Power BI visual directory for Microsoft AppSource certification blockers (`eval`, `new Function`, `fetch`, `XHR`, `innerHTML`, missing `renderingStarted`/`renderingFinished`, `privileges`, `eslint-plugin-powerbi-visuals`).
5. `analyze_r_ggplot_migration` — Parses an R/`ggplot2` script and produces a structured 1:1 migration map to `ggBI` presets, Power BI field wells, and Format Pane settings.
6. `list_ggbi_presets` — Returns the full catalog of all 10 supported `ggplot2`-equivalent TypeScript chart presets and their required Power BI data roles.

## Test Locally with MCP Inspector
```bash
npm run inspect
```
