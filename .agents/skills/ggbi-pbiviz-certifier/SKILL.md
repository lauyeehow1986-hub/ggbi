---
name: ggbi-pbiviz-certifier
description: Run automated Microsoft Power BI Custom Visual certification audits (eslint-plugin-powerbi-visuals, npm audit, static AST/security scan via ggbi-mcp, pbiviz package --certification-audit, and single-visual certification branch packaging).
---

# ggBI `pbiviz` Certification Auditor Skill

## Automated 6-Gate Certification Pipeline
Execute in exact order; fix any failure immediately before proceeding:

1. **Static Security Audit (MCP)**:
   - Call `audit_powerbi_certification` on `visuals/ggbi-studio`.
   - Must report `0` critical/high findings (`eval`, `new Function`, `fetch`, `XMLHttpRequest`, `innerHTML`, missing `renderingStarted`/`renderingFinished`, non-empty `privileges`).
2. **ESLint Microsoft Rules**:
   - Run `npm run lint` using `eslint-plugin-powerbi-visuals`. Must pass with 0 errors.
3. **Dependency Vulnerability Gate**:
   - Run `npm audit --audit-level=moderate`. Resolve or override any moderate/high/critical advisory.
4. **Unit & Visual DOM Tests**:
   - Run `npm test` (Vitest + Karma/Jasmine `TestDataViewBuilder`). Verify rendering events, cross-filter selection, tooltips, High Contrast, and empty-data landing page.
5. **Official CLI Certification Audit & Build**:
   - Run `pbiviz package --certification-audit`. Confirm `.pbiviz` output in `dist/`.
6. **Single-Visual `certification` Branch Export**:
   - Export a clean repository snapshot containing ONLY the target visual, zero `node_modules`/`.tmp`/`dist`, verified `package-lock.json`, and updated `CERTIFICATION_REPORT.md`.
