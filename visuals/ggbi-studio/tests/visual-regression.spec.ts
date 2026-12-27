import { test, expect } from "@playwright/test";

test.describe("ggBI Studio v4 Visual Regression Baselines", () => {
  const presets = [
    "scatter_repel",
    "funnel_spiegelhalter",
    "roc_delong",
    "spc_control_suite",
    "competing_risks_rmst",
    "calibration_dca",
    "dose_response_4pl",
    "process_capability",
    "multivariate_spc",
    "gage_rr_anova"
  ];

  for (const preset of presets) {
    test(`renders ${preset} cleanly at 800x500`, async ({ page }) => {
      await page.setViewportSize({ width: 800, height: 500 });
      await page.goto(`http://localhost:4173/harness.html?preset=${preset}`);
      await page.waitForSelector("[data-ggbi-rendered='true']");
      await page.mouse.move(-1, -1);
      await expect(page.locator("#ggbi-root")).toHaveScreenshot(`${preset}-800x500.png`, {
        maxDiffPixelRatio: 0.005
      });
    });
  }
});
