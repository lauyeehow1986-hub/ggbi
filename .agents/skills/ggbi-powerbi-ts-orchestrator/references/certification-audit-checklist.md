# Microsoft Power BI Custom Visual Certification Checklist

Based on official Microsoft Learn Power BI Visual Certification Requirements (2025/2026):

## Repository Requirements
- [ ] Code for **only ONE Power BI visual** in the submitted repo (no unrelated projects).
- [ ] Dedicated lowercase branch named `certification` matching the compiled `.pbiviz` byte-for-byte.
- [ ] `.gitignore` excludes `node_modules/`, `.tmp/`, and `dist/`.
- [ ] Root includes: `capabilities.json`, `pbiviz.json`, `package.json`, `package-lock.json`, `tsconfig.json`.

## Build & Dependency Requirements
- [ ] Built with latest `powerbi-visuals-tools` (`v6.1.0+` / `v7.x`).
- [ ] `package.json` includes `typescript`, `eslint`, and `eslint-plugin-powerbi-visuals`.
- [ ] `npm install` completes cleanly with 0 errors.
- [ ] `npm run lint` passes with 0 errors.
- [ ] `npm audit` returns **0 moderate, high, or critical** vulnerabilities.
- [ ] `pbiviz package --certification-audit` completes with 0 unsafe call flags (`fetch`, `XMLHttpRequest`, `eval`).

## Runtime & Security Requirements
- [ ] Not an R-visual (`privileges: []` — no external services or network requests).
- [ ] Uses only public, reviewable OSS JS/TS libraries.
- [ ] Supports `IVisualEventService` (`renderingStarted`, `renderingFinished`, `renderingFailed`) on every `update()` path.
- [ ] All DOM mutations sanitized (no `.innerHTML` / `outerHTML` / `document.write`).
- [ ] Supports empty/null data gracefully (shows Landing Page or clean empty state).
- [ ] Responsive and readable down to `300×200` pixels; supports High Contrast & Keyboard Focus.
- [ ] Includes a `.pbix` sample report with representative data covering all visual features.
