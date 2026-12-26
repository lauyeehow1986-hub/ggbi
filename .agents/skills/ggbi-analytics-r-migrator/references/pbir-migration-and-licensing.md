# PBIR R-Visual Migration & Power BI Licensing API Reference (Track 3)

## 1. Anatomy of a Retiring Power BI R Visual in PBIR (`visual.json`)
In Power BI Enhanced Report Format (PBIR, default since 2026), each visual lives at:
`ReportName.Report/definition/pages/<pageId>/visuals/<visualId>/visual.json`

A built-in R visual has:
- `"visual": { "visualType": "scriptVisual", ... }` (or `"pythonVisual"` for Python)
- Embedded script stored under `visual.objects.script[0].properties.source.expr.Literal.Value` (single-quoted escaped string) and `provider` = `'R'` or `'Python'`.
- Bound semantic model columns/measures listed under `visual.query.queryState.Values.projections[]`.

### Automated Migration Pipeline (`ggbi-migrator`)
1. Walk PBIP directory for `visual.json` and legacy `report.json`.
2. Extract `pageDisplayName` (from sibling `page.json`), `visualId`, `visualType`, bound `Values` fields, and unescaped R script text.
3. Run `analyze_r_ggplot_migration` AST/regex analyzer to detect `ggplot2`, `ggrepel`, `qicharts2`, `NHSRplotthedots`, `pROC`, `ggpubr`, `ggsignif`, `survminer`, `ComplexHeatmap`, `ComplexUpset`, `ggcorrplot`, `shapviz`, `FunnelPlotR`, `ggridges`.
4. Emit a clean PBIR replacement patch targeting `visualType: "ggBIStudioA1B2C3D4E5F64789ABCD1234567890EF"` with mapped `queryState` roles (`x`, `y`, `y2`, `color`, `label`, `facetRow`) and `objects.chartConfig` / `repelConfig` / `spcConfig` / `clinicalConfig` settings.

## 2. Power BI Licensing API (`IVisualLicenseManager`, API v4.7+)
```ts
const result = await host.licenseManager.getAvailableServicePlans();
// Valid states: Active (1) or Warning (2) grace period
// Always allow Core 10 Community presets even when unlicensed or offline.
// Gate Track 1-3 Pro presets (11-20 + Grammar JSON) behind Pro spIdentifier,
// using Microsoft's predefined host.licenseManager.notifyFeatureBlocked(tooltip)
// instead of custom third-party paywall dialogs.
```
- Partner Center Offer Strategy: Configure a **public plan** (with optional 1-month free trial) alongside any **private Entra Tenant ID plans** — Microsoft does not allow a certification badge on private-plan-only offers.
