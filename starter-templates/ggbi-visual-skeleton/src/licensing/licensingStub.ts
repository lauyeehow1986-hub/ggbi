/**
 * Microsoft Power BI Transactable Licensing API (IVisualLicenseManager, API v4.7+)
 * Core 1-10 Community presets remain permanently unlocked; Pro presets (11-26)
 * enforce Active/Warning plan state with graceful fallback in offline/export environments.
 */
import powerbi from "powerbi-visuals-api";
import IVisualHost = powerbi.extensibility.visual.IVisualHost;

export const PRO_PRESETS = new Set<string>([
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
  const manager = host.licenseManager;
  if (!manager || typeof manager.getAvailableServicePlans !== "function") {
    return { hasProLicense: true, isUnsupportedEnv: true, isLicenseInfoAvailable: false };
  }
  try {
    const info = await manager.getAvailableServicePlans();
    if (info.isLicenseUnsupportedEnv || !info.isLicenseInfoAvailable) {
      return {
        hasProLicense: false,
        isUnsupportedEnv: Boolean(info.isLicenseUnsupportedEnv),
        isLicenseInfoAvailable: Boolean(info.isLicenseInfoAvailable)
      };
    }
    const active = (info.plans ?? []).some(
      (p) =>
        p.spIdentifier === proPlanIdentifier &&
        (p.state === powerbi.ServicePlanState.Active || p.state === powerbi.ServicePlanState.Warning)
    );
    return {
      hasProLicense: active,
      isUnsupportedEnv: false,
      isLicenseInfoAvailable: true
    };
  } catch {
    return { hasProLicense: false, isUnsupportedEnv: false, isLicenseInfoAvailable: false };
  }
}
