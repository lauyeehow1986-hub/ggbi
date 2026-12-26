---
trigger: always_on
description: Mandatory Microsoft Power BI Custom Visual Certification & Security Guardrails for ggBI
---

# ggBI Power BI Certification & Security Guardrails

Apply these non-negotiable constraints to every file created or modified under `packages/` or `visuals/`:

1. **Zero Network / Zero Exfiltration (`privileges: []`)**:
   - NEVER call `fetch`, `XMLHttpRequest`, `WebSocket`, `navigator.sendBeacon`, `EventSource`, or load external Google Fonts/CDNs.
   - Keep `"privileges": []` in `capabilities.json` unless explicitly building an uncertified variant.
2. **Strict CSP & Safe Execution**:
   - NEVER use `eval()`, `new Function()`, `setTimeout(string)`, `setInterval(string)`, or third-party libraries that internally generate functions from strings (e.g., avoid old `rbush` string-accessor constructors; use static accessors or our CSP-safe spatial grid).
3. **Safe DOM Manipulation Only**:
   - NEVER assign `.innerHTML`, `.outerHTML`, `.insertAdjacentHTML`, or `document.write()`.
   - Build all SVG and HTML elements using `d3-selection` (`.append()`, `.attr()`, `.text()`) or `document.createElementNS()` + `textContent`.
4. **Mandatory Rendering Events Lifecycle**:
   - Every `IVisual.update(options)` MUST begin with `this.events.renderingStarted(options)` and conclude every execution branch (including early returns for empty data) with `this.events.renderingFinished(options)` or `this.events.renderingFailed(options, String(err))`.
5. **Deterministic Rendering**:
   - All stochastic layouts (`ggrepel-ts` coincidence breaking, jitter/raincloud points) MUST use a deterministic seeded PRNG (Mulberry32) so PDF/PowerPoint exports and visual tests are 100% reproducible.
6. **Mandatory Certification Tooling**:
   - `package.json` MUST include `typescript`, `eslint`, `eslint-plugin-powerbi-visuals`, and `"lint": "npx eslint . --ext .js,.jsx,.ts,.tsx"` (or flat config equivalent).
   - `.gitignore` MUST exclude `node_modules/`, `.tmp/`, and `dist/`.
   - Always pass `pbiviz package --certification-audit` and `npm audit --audit-level=moderate` before declaring a task complete.
7. **Single-Visual Certification Repo Rule**:
   - When preparing a Microsoft AppSource certification branch (`certification`, lowercase), ensure ONLY ONE Power BI visual exists in the submitted repository with zero unrelated code.
