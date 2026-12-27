# Fabric Integration, WCAG 2.2 AA, Localization & Marketplace Reference

## 1. Hybrid `SemPy` Upstream Pattern
Heavy statistical jobs (`mmrm`, Cox PH, 500k-row UMAP/SHAP) run in a Fabric Notebook via `sempy.fabric.FabricDataFrame`, writing compact analytical tables back to the Lakehouse/Semantic Model for instant `< 50ms` certified rendering in `ggBI Studio`.

## 2. Translytical Task Flows Write-Back
Pair `ggBI Studio` selection state with a Power BI Translytical Task Flow button invoking a Fabric User Data Function (`fabric-companions/translytical_spc_writeback_udf.py`) that writes SPC root-cause annotations or phase-rebase approvals directly into a Fabric SQL database or Lakehouse.

## 3. Localization (`ILocalizationManager`)
```ts
this.localizationManager = options.host.createLocalizationManager();
const label = this.localizationManager.getDisplayName("Visual_Preset_SPC");
```
Place locale files at `stringResources/en-US/resources.resjson`, `de-DE`, `fr-FR`, `ja-JP`, `zh-CN`, `es-ES`.

## 4. Playwright Visual Regression (`@playwright/test`)
Move pointer off-canvas (`await page.mouse.move(-1, -1)`) before `await expect(page).toHaveScreenshot("spc-xmr-nelson.png")` inside a consistent Linux container.
