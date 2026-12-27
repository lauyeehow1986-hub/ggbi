import type { GGPreset } from "@ggbi/core";
import powerbi from "powerbi-visuals-api";

import IVisualHost = powerbi.extensibility.visual.IVisualHost;

// Public AppSource v4.1.0 ships 100% Free MIT with all 26 presets unlocked and zero IAP banners.
// Keep checkGgbiProLicense / notifyProFeatureBlocked exported for optional future commercial plans.
export const COMMUNITY_FREE_EDITION = true;

// Numeric equivalents of powerbi.ServicePlanState const enum for bundler/test runtime safety.
const SERVICE_PLAN_ACTIVE: powerbi.ServicePlanState = 1;
const SERVICE_PLAN_WARNING: powerbi.ServicePlanState = 2;

export const PRO_PRESETS: ReadonlySet<GGPreset> = new Set<GGPreset>([
  "significance_brackets",
  "oncology_waterfall_swimmer",
  "roc_delong",
  "upset_plot",
  "spc_control_suite",
  "corrplot_clustered",
  "pca_umap_biplot",
  "shap_beeswarm",
  "alluvial_mosaic",
  "hexbin_contour",
  "competing_risks_rmst",
  "calibration_dca",
  "dose_response_4pl",
  "process_capability",
  "multivariate_spc",
  "gage_rr_anova"
]);

export interface LicenseStatus {
  hasProLicense: boolean;
  isUnsupportedEnv: boolean;
  isLicenseInfoAvailable: boolean;
}

export async function checkGgbiProLicense(
  host: IVisualHost,
  proPlanIdentifier = "ggbi_pro_monthly"
): Promise<LicenseStatus> {
  const manager = host?.licenseManager;
  if (!manager || typeof manager.getAvailableServicePlans !== "function") {
    return {
      hasProLicense: true,
      isUnsupportedEnv: true,
      isLicenseInfoAvailable: false
    };
  }

  try {
    const result = await manager.getAvailableServicePlans();
    if (!result || result.isLicenseUnsupportedEnv) {
      return {
        hasProLicense: true,
        isUnsupportedEnv: true,
        isLicenseInfoAvailable: Boolean(result?.isLicenseInfoAvailable)
      };
    }

    if (!result.isLicenseInfoAvailable) {
      return {
        hasProLicense: false,
        isUnsupportedEnv: false,
        isLicenseInfoAvailable: false
      };
    }

    const plans = Array.isArray(result.plans) ? result.plans : [];
    const hasProLicense = plans.some(
      (plan) =>
        plan &&
        plan.spIdentifier === proPlanIdentifier &&
        (plan.state === SERVICE_PLAN_ACTIVE || plan.state === SERVICE_PLAN_WARNING)
    );

    return {
      hasProLicense,
      isUnsupportedEnv: false,
      isLicenseInfoAvailable: true
    };
  } catch {
    return {
      hasProLicense: false,
      isUnsupportedEnv: false,
      isLicenseInfoAvailable: false
    };
  }
}

export function notifyProFeatureBlocked(host: IVisualHost, preset: string): void {
  const notify = host?.licenseManager?.notifyFeatureBlocked;
  if (typeof notify !== "function") {
    return;
  }
  try {
    const promise = notify.call(
      host.licenseManager,
      `ggBI Pro license required for preset "${preset}". Core 10 presets remain free.`
    );
    if (promise && typeof promise.then === "function") {
      promise.then(
        () => undefined,
        () => undefined
      );
    }
  } catch {
    // Gracefully ignore host licensing notification failures.
  }
}
