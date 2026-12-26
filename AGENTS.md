# ggBI Project Instructions

This repository contains the **`ggBI`** Antigravity kit for building a 100% pure TypeScript Grammar-of-Graphics & `ggrepel-ts` Power BI Custom Visual suite (`pbiviz` v7 / Power BI Visuals API v5.10+) replacing retiring R/`ggplot2` visuals (May 2027).

## Mandatory Guardrails (Summary)
Full rules live in [ggbi-powerbi-certification-guardrails.md](.agents/rules/ggbi-powerbi-certification-guardrails.md).

- **Zero Network / Zero Exfiltration (`privileges: []`)**: Never call `fetch`, `XMLHttpRequest`, `WebSocket`, `navigator.sendBeacon`, `EventSource`, or load external CDNs/fonts inside `packages/` or `visuals/`.
- **Strict CSP & Safe Execution**: Never use `eval()`, `new Function()`, string timers, or libraries that generate functions from strings.
- **Safe DOM Only**: Never assign `.innerHTML`, `.outerHTML`, `.insertAdjacentHTML`, or `document.write()`. Use `d3-selection` or `document.createElementNS()` + `textContent`.
- **Rendering Events Lifecycle**: Every `IVisual.update(options)` must call `renderingStarted(options)` and finish every branch with `renderingFinished(options)` or `renderingFailed(options, String(err))`.
- **Deterministic PRNG**: Never use `Math.random()` in `ggrepel-ts` or jitter transforms; always use seeded Mulberry32.
- **Certification Tooling & Hygiene**: Include `typescript`, `eslint`, and `eslint-plugin-powerbi-visuals`; exclude `node_modules/`, `.tmp/`, and `dist/` in `.gitignore`; pass `npm audit --audit-level=moderate` and `pbiviz package --certification-audit` before completion.
- **Single-Visual Certification Branch**: Keep only one Power BI visual in any Microsoft AppSource `certification` branch (lowercase).

## Key Docs & Skills
- Architecture: [ARCHITECTURE_PLAN.md](ARCHITECTURE_PLAN.md)
- Master Prompt: [MASTER_PROMPT_ANTIGRAVITY_NEON_HIGH.md](MASTER_PROMPT_ANTIGRAVITY_NEON_HIGH.md)
- Rollout Strategy: [STRATEGY_RECOMMENDATION.md](STRATEGY_RECOMMENDATION.md)
- Workspace Skills: `.agents/skills/ggbi-powerbi-ts-orchestrator/`, `.agents/skills/ggbi-repel-benchmark-lab/`, `.agents/skills/ggbi-pbiviz-certifier/`
- MCP Server: `ggbi-mcp` (configured via `.agents/plugins/ggbi/mcp_config.json` and `antigravity.mcp.json`)
