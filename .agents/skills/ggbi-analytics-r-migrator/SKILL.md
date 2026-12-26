---
name: ggbi-analytics-r-migrator
description: Build Track 3 General Analytics presets (ggcorrplot, PCA/UMAP biplot, SHAP beeswarm, Alluvial/Mosaic, Hexbin/2D Contour), deep Power BI interactivity (d3-brush lasso, Bookmark filterState, Visual Calculations ROWPAGES, Dual-Mode Grammar JSON, IVisualLicenseManager), and the Enterprise PBIP/PBIR R & Python visual scanner and auto-migrator for the May 2027 retirement.
---

# ggBI General Analytics & Enterprise R-Migration Skill (Track 3)

## Scope
Completes `ggBI Studio` (Presets 16–20), unlocks deep interactive Power BI workflows, and provides an automated `.pbip` / `PBIR` migration bridge for enterprises retiring Power BI R & Python visuals before May 2027.

## Mandatory Reference Manual
Read `references/pbir-migration-and-licensing.md` before building the PBIR migrator or `IVisualLicenseManager` integration.

## Engineering Rules
1. **PBIR-First Discovery**: Scan both modern PBIR (`definition/pages/*/visuals/*/visual.json`) and legacy (`report.json`) files for `"visualType": "scriptVisual"` (R) and `"pythonVisual"` (Python), plus inspect `customVisuals` lists for R-powered AppSource visuals.
2. **Schema-Safe PBIR Patching**: Never emit unvalidated ad-hoc PBIR JSON. Emit patches conforming to Microsoft's public `visualContainer` PBIR JSON schema so Power BI Desktop validates cleanly on open.
3. **Interactive Brushing & Bookmarks**:
   - Wire `d3-brush` on scatter, volcano, PCA/UMAP, and hexbin views to collect enclosed `ISelectionId[]` and invoke `selectionManager.select(ids, multiSelect)`.
   - Register `selectionManager.registerOnSelectCallback(...)` and persist custom view filters in `filterState` so Power BI Report Bookmarks restore exact selections and zoom windows.
4. **Visual Calculations & Fabric Skills Ready**: Keep `capabilities.json` `objects` flat, cleanly named, and self-describing so Microsoft's **Skills for Fabric (Power BI Report skill)** and **Visual Calculations** (`ROWPAGES` / `RUNNINGSUM` / `MOVINGAVERAGE`) bind without errors.
5. **Licensing API Graceful Degradation**: Use `host.licenseManager.getAvailableServicePlans()`. Treat `Active` and `Warning` as licensed; never fail hard when `isLicenseUnsupportedEnv === true` (e.g., PDF/PPT REST export, Publish to web) or `isLicenseInfoAvailable === false` (offline Desktop) — always keep Core 10 Community presets unlocked.
