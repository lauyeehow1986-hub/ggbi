import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";
import { runGgrepelSimulation } from "./tools/repelSimulator.js";
import {
  computeSpiegelhalterFunnel,
  computeKaplanMeier,
  computeBlandAltman,
  computeKdeNrd0
} from "./tools/statsValidator.js";
import {
  computeFastDeLongRoc,
  computeWelchTTest,
  computeMannWhitneyU,
  computeKruskalWallis,
  adjustPValues
} from "./tools/clinicalOracle.js";
import {
  computeAalenJohansenCif,
  computeRmstComparison,
  computeCalibrationAndDca,
  fitDoseResponse4PL
} from "./tools/clinicalV4Oracle.js";
import {
  computeXmRChart,
  computeLaneyPrimeChart,
  computeEwmaChart,
  computeTabularCusum,
  computeAnhojRules
} from "./tools/spcOracle.js";
import {
  computeNormalCapability,
  computeNonNormalCapability
} from "./tools/capabilityOracle.js";
import {
  computeHotellingT2,
  computeMewmaChart
} from "./tools/mspcOracle.js";
import { computeCrossedGageRR } from "./tools/gageRrOracle.js";
import { generateGxpCsaTraceabilityReport } from "./tools/gxpValidator.js";
import { generateCapabilitiesJson } from "./tools/capabilitiesGenerator.js";
import { auditPowerBiVisualDirectory } from "./tools/certAuditor.js";
import { analyzeRggplotMigration } from "./tools/migrationPlanner.js";
import { scanPbipDirectory, generatePbirGgbiPatch } from "./tools/pbipScanner.js";
import { validateV5VisualIntegrity } from "./tools/v5IntegrityChecker.js";

const server = new McpServer({
  name: "ggbi-mcp-server",
  version: "4.0.0"
});

// 1. ggrepel-ts simulator
server.tool(
  "simulate_ggrepel_layout",
  "Execute the CSP-safe TypeScript ggrepel-ts physics solver to verify zero-overlap convergence, clipped leader lines, and millisecond latency.",
  {
    panelWidth: z.number().min(200).max(4000).default(800),
    panelHeight: z.number().min(150).max(3000).default(500),
    boxPadding: z.number().min(0).max(40).default(4),
    pointPadding: z.number().min(0).max(40).default(4),
    force: z.number().min(0.05).max(20).default(1.0),
    forcePull: z.number().min(0).max(20).default(1.0),
    maxIter: z.number().int().min(10).max(10000).default(1500),
    maxTimeMs: z.number().min(10).max(2000).default(200),
    maxOverlaps: z.number().min(0).default(10),
    direction: z.enum(["both", "x", "y"]).default("both"),
    seed: z.number().int().default(42),
    labels: z.array(
      z.object({
        id: z.string(),
        x: z.number(),
        y: z.number(),
        width: z.number().positive(),
        height: z.number().positive(),
        pointRadius: z.number().optional(),
        priority: z.number().optional()
      })
    ).min(1)
  },
  async (args) => ({ content: [{ type: "text", text: JSON.stringify(runGgrepelSimulation(args.labels, args), null, 2) }] })
);

// 2. Core statistical oracle
server.tool(
  "validate_statistical_oracle",
  "Core 10 oracle: Spiegelhalter funnel, Kaplan-Meier + Greenwood CI, Bland-Altman LoA, Gaussian KDE nrd0.",
  {
    method: z.enum(["spiegelhalter_funnel", "kaplan_meier", "bland_altman", "kde_nrd0"]),
    payloadJson: z.string()
  },
  async ({ method, payloadJson }) => {
    const p = JSON.parse(payloadJson);
    const out =
      method === "spiegelhalter_funnel" ? computeSpiegelhalterFunnel(p.points, p.mode ?? "binomial", Boolean(p.adjustOverdispersion))
      : method === "kaplan_meier" ? computeKaplanMeier(p.records)
      : method === "bland_altman" ? computeBlandAltman(p.methodA, p.methodB)
      : computeKdeNrd0(p.values, p.gridSize ?? 64);
    return { content: [{ type: "text", text: JSON.stringify(out, null, 2) }] };
  }
);

// 3. Clinical v3 oracle
server.tool(
  "validate_clinical_biostats_oracle",
  "Track 1 clinical oracle: Sun & Xu Fast DeLong ROC + Youden J, Welch t-test, tie-corrected Mann-Whitney U, Kruskal-Wallis H, BH/Holm p.adjust.",
  {
    method: z.enum(["delong_roc", "welch_t", "mann_whitney", "kruskal_wallis", "p_adjust"]),
    payloadJson: z.string()
  },
  async ({ method, payloadJson }) => {
    const p = JSON.parse(payloadJson);
    const out =
      method === "delong_roc" ? computeFastDeLongRoc(p.labels, p.scoresA, p.scoresB)
      : method === "welch_t" ? computeWelchTTest(p.groupA, p.groupB)
      : method === "mann_whitney" ? computeMannWhitneyU(p.groupA, p.groupB, p.continuityCorrection ?? true)
      : method === "kruskal_wallis" ? computeKruskalWallis(p.groups)
      : { method: p.adjustMethod ?? "BH", raw: p.pValues, adjusted: adjustPValues(p.pValues, p.adjustMethod ?? "BH") };
    return { content: [{ type: "text", text: JSON.stringify(out, null, 2) }] };
  }
);

// 4. NEW Clinical v4 oracle
server.tool(
  "validate_clinical_v4_oracle",
  "Workstream A Clinical v4 oracle: Aalen-Johansen Competing Risks CIF, Restricted Mean Survival Time (RMST) + 2-arm contrast, TRIPOD+AI Calibration & Vickers Decision Curve Analysis (DCA), or 4PL Hill Dose-Response Levenberg-Marquardt fit.",
  {
    method: z.enum(["aalen_johansen_cif", "rmst", "calibration_dca", "dose_response_4pl"]),
    payloadJson: z.string()
  },
  async ({ method, payloadJson }) => {
    const p = JSON.parse(payloadJson);
    const out =
      method === "aalen_johansen_cif" ? computeAalenJohansenCif(p.records, p.causeOfInterest ?? 1)
      : method === "rmst" ? computeRmstComparison(p.arm0, p.arm1, p.tau)
      : method === "calibration_dca" ? computeCalibrationAndDca(p.outcomes, p.probs, p.bins ?? 10, p.thresholds)
      : fitDoseResponse4PL(p.concentrations, p.responses, p.molarUnitScale ?? 1e-6);
    return { content: [{ type: "text", text: JSON.stringify(out, null, 2) }] };
  }
);

// 5. Track 2 SPC oracle
server.tool(
  "validate_spc_engine_oracle",
  "Track 2 SPC oracle: XmR (8 Nelson Rules, Anhøj Rules & NHS MDC icons), Laney p'/u', EWMA, Tabular CUSUM (strict > h), or Anhøj run-chart test.",
  {
    method: z.enum(["xmr", "laney_p", "laney_u", "ewma", "cusum", "anhoj"]),
    payloadJson: z.string()
  },
  async ({ method, payloadJson }) => {
    const p = JSON.parse(payloadJson);
    const out =
      method === "xmr" ? computeXmRChart(p.values, p.improvementDirection ?? "neutral", p.targetValue)
      : (method === "laney_p" || method === "laney_u") ? computeLaneyPrimeChart(p.numerators, p.denominators, method)
      : method === "ewma" ? computeEwmaChart(p.values, p.lambda ?? 0.2, p.L ?? 3.0, p.target, p.sigmaOverride)
      : method === "cusum" ? computeTabularCusum(p.values, p.k ?? 0.5, p.h ?? 4.0, p.target, p.sigmaOverride)
      : computeAnhojRules(p.values);
    return { content: [{ type: "text", text: JSON.stringify(out, null, 2) }] };
  }
);

// 6. NEW Process Capability oracle
server.tool(
  "validate_process_capability_oracle",
  "Workstream B Capability oracle: normal within/overall Cp, Cpk, Cpm, Pp, Ppk + PPM + stability check, or non-normal Box-Cox (with negative-lambda swap guard) & Clements percentile indices.",
  {
    method: z.enum(["normal_capability", "non_normal_capability"]),
    payloadJson: z.string()
  },
  async ({ method, payloadJson }) => {
    const p = JSON.parse(payloadJson);
    const out =
      method === "normal_capability"
        ? computeNormalCapability(p.values, p.lsl, p.usl, p.target)
        : computeNonNormalCapability(p.values, p.lsl, p.usl, p.target);
    return { content: [{ type: "text", text: JSON.stringify(out, null, 2) }] };
  }
);

// 7. NEW Multivariate SPC oracle
server.tool(
  "validate_mspc_oracle",
  "Workstream B Multivariate SPC oracle: Hotelling's T^2 (Phase I Beta UCL, Phase II F UCL, exact Mason-Tracy-Young variable decomposition) or Lowry (1992) MEWMA.",
  {
    method: z.enum(["hotelling_t2", "mewma"]),
    payloadJson: z.string()
  },
  async ({ method, payloadJson }) => {
    const p = JSON.parse(payloadJson);
    const out =
      method === "hotelling_t2"
        ? computeHotellingT2(p.rows, p.phase1Count, p.alpha ?? 0.05, p.variableNames)
        : computeMewmaChart(p.rows, p.phase1Count, p.r ?? 0.2, p.hLimit ?? 10.97);
    return { content: [{ type: "text", text: JSON.stringify(out, null, 2) }] };
  }
);

// 8. NEW Crossed Gage R&R ANOVA oracle
server.tool(
  "validate_gage_rr_oracle",
  "Workstream B MSA oracle: Crossed Two-Way ANOVA Gage R&R with interaction pooling, %Contribution, %StudyVar, %Tolerance, and AIAG ndc >= 5 verdict.",
  { payloadJson: z.string() },
  async ({ payloadJson }) => {
    const p = JSON.parse(payloadJson);
    const out = computeCrossedGageRR(p.records, p.alphaInteraction ?? 0.25, p.tolerance, p.sigmaMultiplier ?? 6.0);
    return { content: [{ type: "text", text: JSON.stringify(out, null, 2) }] };
  }
);

// 9. Power BI 26-preset capabilities generator
server.tool(
  "generate_powerbi_capabilities",
  "Generate a Microsoft-certification-compliant 26-preset Power BI capabilities.json (API v5.10+, privileges: [], drilldown, filterState, dataReductionCustomization).",
  {
    preset: z.string().default("ggbi_studio_v4"),
    windowCount: z.number().int().min(100).max(30000).default(10000)
  },
  async ({ preset, windowCount }) => ({ content: [{ type: "text", text: JSON.stringify(generateCapabilitiesJson(preset, windowCount), null, 2) }] })
);

// 10. Certification static security auditor
server.tool(
  "audit_powerbi_certification",
  "Statically audit a Power BI custom visual folder for Microsoft PBI Certification blockers.",
  { visualDir: z.string() },
  async ({ visualDir }) => ({ content: [{ type: "text", text: JSON.stringify(auditPowerBiVisualDirectory(visualDir), null, 2) }] })
);

// 11. R/ggplot2 -> ggBI migration analyzer
server.tool(
  "analyze_r_ggplot_migration",
  "Analyze an R script and map every ggplot2/clinical/SPC/analytics construct to ggBI v4.",
  { rScript: z.string().min(5) },
  async ({ rScript }) => ({ content: [{ type: "text", text: JSON.stringify(analyzeRggplotMigration(rScript), null, 2) }] })
);

// 12. PBIP / PBIR R & Python Visual Scanner
server.tool(
  "scan_pbip_r_visuals",
  "Recursively scan a local Power BI Project (.pbip/PBIR or legacy report.json) directory for retiring scriptVisual (R) and pythonVisual definitions.",
  { pbipDir: z.string() },
  async ({ pbipDir }) => ({ content: [{ type: "text", text: JSON.stringify(scanPbipDirectory(pbipDir), null, 2) }] })
);

// 13. PBIR visual.json Migration Patch Generator
server.tool(
  "generate_pbir_ggbi_migration_patch",
  "Generate a schema-compliant PBIR visual.json patch replacing a retiring R/Python visual with ggBI Studio.",
  {
    visualName: z.string(),
    targetPreset: z.string(),
    roleBindingsJson: z.string(),
    theme: z.string().default("minimal"),
    palette: z.string().default("cividis")
  },
  async ({ visualName, targetPreset, roleBindingsJson, theme, palette }) => {
    const patch = generatePbirGgbiPatch(visualName, targetPreset, JSON.parse(roleBindingsJson), theme, palette);
    return { content: [{ type: "text", text: JSON.stringify(patch, null, 2) }] };
  }
);

// 14. NEW GxP / FDA CSA / EMA GCP Rev.1 Traceability Report Generator
server.tool(
  "generate_gxp_csa_traceability_report",
  "Generate a SHA-256 build fingerprint & GxP / FDA CSA (21 CFR Part 820) / EMA GCP Rev.1 traceability manifest for a ggBI visual directory.",
  {
    visualDir: z.string(),
    versionLabel: z.string().default("4.0.0")
  },
  async ({ visualDir, versionLabel }) => ({ content: [{ type: "text", text: JSON.stringify(generateGxpCsaTraceabilityReport(visualDir, versionLabel), null, 2) }] })
);

// 15. List all 84 ggBI v9 presets
server.tool(
  "list_ggbi_presets",
  "Return the full 84-preset catalog of ggBI v9 across 13 domains: Core (1-10, 70), Clinical v3/v4/v6/v7/v8 (11-14, 21-23, 51-53, 67, 77-78), SPC/Quality v3/v4/v9 (15, 24-26, 84), Analytics v3/v7/v8 (16-20, 66, 79), Finance/Risk v5/v6 (27-31, 54-55), Genomics/Omics v5/v6 (32-35, 58-59), Reliability/Eng v5/v6/v8/v9 (36-40, 56-57, 80-82), Network/Causal/TS/Policy/Geo v5/v6/v7/v9 (41-46, 60, 68, 83), MLOps v6/v7 (47-50, 69), Survey & HR v7/v8 (61-62, 74-75), Econometrics & MMM v7 (63-65), ESG & Energy v8 (71-73), and Supply Chain v8 (76).",
  {},
  async () => {
    const catalog = [
      { num: 1, track: "Core", id: "scatter_repel", name: "Scatter / Bubble / Volcano + ggrepel-ts" },
      { num: 2, track: "Core", id: "funnel_spiegelhalter", name: "Statistical Funnel Plot (Spiegelhalter 2005)" },
      { num: 3, track: "Core", id: "funnel_conversion", name: "Conversion Funnel (ggplot)" },
      { num: 4, track: "Core", id: "heatmap_clustered", name: "Clustered Annotated Heatmap" },
      { num: 5, track: "Core", id: "raincloud", name: "Raincloud Plot" },
      { num: 6, track: "Core", id: "ridgeline", name: "Ridgeline Density Plot (ggridges)" },
      { num: 7, track: "Core", id: "violin_beeswarm", name: "Violin + Beeswarm / Sina Plot" },
      { num: 8, track: "Core", id: "kaplan_meier", name: "Kaplan-Meier Survival + At-Risk Table" },
      { num: 9, track: "Core", id: "forest_plot", name: "Forest Plot (Fixed & DerSimonian-Laird)" },
      { num: 10, track: "Core", id: "bland_altman", name: "Bland-Altman & Slopegraph" },
      { num: 11, track: "Clinical v3", id: "significance_brackets", name: "Significance Brackets (Welch/Wilcoxon/Kruskal + BH FDR)" },
      { num: 12, track: "Clinical v3", id: "oncology_waterfall_swimmer", name: "Combined Oncology RECIST Waterfall + Swimmer" },
      { num: 13, track: "Clinical v3", id: "roc_delong", name: "Multi-Model ROC / PR (Fast DeLong + Youden)" },
      { num: 14, track: "Clinical v3", id: "upset_plot", name: "UpSet Set-Intersection Plot" },
      { num: 15, track: "SPC v3", id: "spc_control_suite", name: "SPC Suite (XmR/Xbar/Laney p'/u'/EWMA/CUSUM + Nelson/Anhøj/NHS MDC)" },
      { num: 16, track: "Analytics v3", id: "corrplot_clustered", name: "Clustered Correlation Matrix" },
      { num: 17, track: "Analytics v3", id: "pca_umap_biplot", name: "PCA / UMAP Biplot + 95% Confidence Ellipses" },
      { num: 18, track: "Analytics v3", id: "shap_beeswarm", name: "SHAP Beeswarm & Individual Waterfall" },
      { num: 19, track: "Analytics v3", id: "alluvial_mosaic", name: "Alluvial Flow & Residual-Shaded Mosaic Plot" },
      { num: 20, track: "Analytics v3", id: "hexbin_contour", name: "High-Density Hexbin & 2D KDE Contour" },
      { num: 21, track: "Clinical v4", id: "competing_risks_rmst", name: "Competing Risks (Aalen-Johansen CIF) & RMST" },
      { num: 22, track: "Clinical v4", id: "calibration_dca", name: "Calibration Curve (TRIPOD+AI) & Decision Curve Analysis (DCA)" },
      { num: 23, track: "Clinical v4", id: "dose_response_4pl", name: "4PL / 5PL Hill Dose-Response Curve (EC50/IC50)" },
      { num: 24, track: "Quality v4", id: "process_capability", name: "Process Capability (Normal + Box-Cox + Clements Percentile)" },
      { num: 25, track: "Quality v4", id: "multivariate_spc", name: "Multivariate SPC (Hotelling T2 + MYT + MEWMA)" },
      { num: 26, track: "Quality v4", id: "gage_rr_anova", name: "Crossed Gage R&R Two-Way ANOVA (MSA 6-Pack + AIAG ndc)" },
      { num: 27, track: "Finance v5", id: "efficient_frontier", name: "Markowitz Efficient Frontier & Sharpe CAL" },
      { num: 28, track: "Finance v5", id: "drawdown_var", name: "Drawdown Underwater & VaR / CVaR (Historical + Cornish-Fisher)" },
      { num: 29, track: "Finance v5", id: "loss_triangle", name: "Actuarial Loss Development Triangle (Chain-Ladder + Mack SE)" },
      { num: 30, track: "Finance v5", id: "ibcs_variance_bridge", name: "IBCS Variance Bridge / Waterfall" },
      { num: 31, track: "Finance v5", id: "yield_curve_nss", name: "Yield Curve (Nelson-Siegel-Svensson) & Term Spreads" },
      { num: 32, track: "Omics v5", id: "manhattan_qq", name: "GWAS Manhattan & Q-Q Plot (λGC, Canvas2D)" },
      { num: 33, track: "Omics v5", id: "oncoprint_matrix", name: "OncoPrint Mutation Matrix (Memo-Sort)" },
      { num: 34, track: "Omics v5", id: "gsea_ma_plot", name: "GSEA Running-Score & MA Plot" },
      { num: 35, track: "Omics v5", id: "chord_circos", name: "Offline Chord / Circos Flow Diagram" },
      { num: 36, track: "Reliability v5", id: "weibull_reliability", name: "Weibull Reliability Probability Plot (MLE, B10/B50/MTTF)" },
      { num: 37, track: "Reliability v5", id: "lorenz_pareto", name: "Lorenz Curve / Gini & Automated Pareto 80/20 (ABC)" },
      { num: 38, track: "Reliability v5", id: "ternary_diagram", name: "Ternary Composition / Phase Diagram" },
      { num: 39, track: "Reliability v5", id: "gantt_cpm", name: "Critical-Path Gantt Timeline (CPM + Slack)" },
      { num: 40, track: "Reliability v5", id: "polar_wind_rose", name: "Polar / Wind Rose (Circular Stats & Rayleigh Test)" },
      { num: 41, track: "Network v5", id: "network_graph", name: "Force-Directed Network Graph (Brandes + Communities)" },
      { num: 42, track: "Network v5", id: "causal_dag", name: "Causal DAG (Sugiyama Layout & Role Inference)" },
      { num: 43, track: "Network v5", id: "marimekko_mekko", name: "Marimekko (Variable-Width Mekko)" },
      { num: 44, track: "Time Series v5", id: "stl_acf_timeseries", name: "STL Decomposition & ACF / PACF" },
      { num: 45, track: "Time Series v5", id: "cohort_retention", name: "Cohort Retention Matrix & Weighted Curve" },
      { num: 46, track: "Geo v5", id: "hex_tile_cartogram", name: "Offline Hex-Tile Cartogram (US / SG / EU-27 / UK / ASEAN-10 / World ISO)" },
      { num: 47, track: "MLOps v6", id: "confusion_lift_gain", name: "Confusion Matrix, Cumulative Gain/KS & Decile Lift" },
      { num: 48, track: "MLOps v6", id: "pdp_ice_plot", name: "Partial Dependence (PDP) & ICE Curves" },
      { num: 49, track: "MLOps v6", id: "drift_psi_monitor", name: "Data Drift Monitor (PSI & Two-Sample KS)" },
      { num: 50, track: "MLOps v6", id: "ab_sequential_test", name: "Sequential A/B Test (Alpha-Spending Boundaries)" },
      { num: 51, track: "Clinical v6", id: "consort_flowchart", name: "CONSORT Clinical Trial Flow Diagram" },
      { num: 52, track: "Clinical v6", id: "pkpd_vpc_spider", name: "PK/PD VPC (p5/p50/p95 + AUC) & Oncology Spider" },
      { num: 53, track: "Clinical v6", id: "heor_ce_plane_ceac", name: "HEOR Cost-Effectiveness Plane & CEAC" },
      { num: 54, track: "Finance v6", id: "candlestick_bollinger", name: "Candlestick, Bollinger Bands, Volume & RSI-14" },
      { num: 55, track: "Finance v6", id: "bullet_vintage_credit", name: "IBCS Bullet Chart & Credit Vintage Seasoning" },
      { num: 56, track: "Ops v6", id: "process_mining_dfg", name: "Process Mining Directly-Follows Graph (DFG)" },
      { num: 57, track: "Ops v6", id: "ishikawa_oee_rul", name: "Ishikawa 6M Fishbone, OEE Waterfall & RUL" },
      { num: 58, track: "Omics v6", id: "phylo_tree_ggtree", name: "Phylogenetic Tree (Rectangular / Radial ggtree)" },
      { num: 59, track: "Omics v6", id: "scrna_dotplot", name: "scRNA-seq Marker Gene DotPlot" },
      { num: 60, track: "Policy v6", id: "calendar_horizon_pyramid", name: "Calendar Heatmap, Horizon Band & Population Pyramid" },
      { num: 61, track: "Survey v7", id: "likert_diverging", name: "Likert Diverging Stacked Bar" },
      { num: 62, track: "Survey v7", id: "bump_rank_chart", name: "Bump / Rank Trajectory Chart" },
      { num: 63, track: "Econ v7", id: "event_study_did", name: "Event Study / Diff-in-Diff (DiD)" },
      { num: 64, track: "Econ v7", id: "coef_multi_model", name: "Multi-Model Coefficient Plot (dwplot)" },
      { num: 65, track: "Econ v7", id: "mmm_saturation_curve", name: "MMM / Hill Saturation Response Curve" },
      { num: 66, track: "Analytics v7", id: "parallel_coords", name: "Parallel Coordinates Plot" },
      { num: 67, track: "Clinical v7", id: "method_comparison_pb", name: "Passing-Bablok & Deming Regression (CLSI EP09)" },
      { num: 68, track: "Geo v7", id: "bivariate_hex_map", name: "Bivariate Hex-Tile Cartogram (3x3)" },
      { num: 69, track: "MLOps v7", id: "taylor_diagram", name: "Taylor Diagram (Model Skill)" },
      { num: 70, track: "Stats v7", id: "regression_diagnostics", name: "Regression Diagnostics 4-Pack (plot.lm)" },
      { num: 71, track: "ESG v8", id: "macc_abatement", name: "Marginal Abatement Cost Curve (MACC)" },
      { num: 72, track: "ESG v8", id: "energy_sankey_balance", name: "Multi-Level Energy / Carbon Sankey" },
      { num: 73, track: "ESG v8", id: "load_duration_carpet", name: "Load Duration & Diurnal Carpet" },
      { num: 74, track: "HR v8", id: "hr_nine_box", name: "HR 9-Box Talent Grid (Perf x Potential)" },
      { num: 75, track: "HR v8", id: "pay_equity_band", name: "Pay-Equity & Compa-Ratio Regression Band" },
      { num: 76, track: "Supply Chain v8", id: "abc_xyz_matrix", name: "Supply Chain ABC-XYZ Inventory Matrix" },
      { num: 77, track: "Clinical v8", id: "edish_hys_law", name: "FDA eDISH / Hy's Law Hepatotoxicity (DILI)" },
      { num: 78, track: "Clinical v8", id: "epi_curve_rt", name: "Epidemic Curve + Instantaneous Rt (Cori 2013)" },
      { num: 79, track: "Analytics v8", id: "splom_pairs", name: "Scatterplot Matrix (SPLOM / ggpairs)" },
      { num: 80, track: "Engineering v8", id: "bode_nyquist_freq", name: "Bode & Nyquist Frequency Response" },
      { num: 81, track: "Engineering v9", id: "multi_axis_strip", name: "Multi-Y-Axis Synchronized Telemetry Strip (LTTB)" },
      { num: 82, track: "Engineering v9", id: "smith_chart", name: "RF Impedance Smith Chart (Γ, VSWR, Return Loss)" },
      { num: 83, track: "Geo v9", id: "od_flow_map", name: "Offline Origin-Destination (OD) Flow Arc Map" },
      { num: 84, track: "SPC v9", id: "doe_effects_rsm", name: "Six Sigma DOE Half-Normal (Lenth) & RSM Contour" }
    ];
    return { content: [{ type: "text", text: JSON.stringify(catalog, null, 2) }] };
  }
);

server.tool(
  "validate_v5_visual_integrity",
  "Verify v5 visual runtime integrity (20x20 PNG icon, zero broken ./clinicalOracle imports, and 26-preset sync across capabilities.json, settings.ts, and GGPreset types) on either monorepo or standalone visual directories.",
  {
    visualDir: z.string().min(1)
  },
  async ({ visualDir }) => {
    const result = validateV5VisualIntegrity(visualDir);
    return { content: [{ type: "text", text: JSON.stringify(result, null, 2) }] };
  }
);

server.resource(
  "ggbi-v4-roadmap",
  "ggbi://docs/roadmap-v4",
  async (uri) => ({
    contents: [{
      uri: uri.href,
      mimeType: "text/markdown",
      text: "# ggBI v4 Enterprise Roadmap\n26 presets across Core, Regulated Clinical/Biostats (+GxP/CSA), Manufacturing SPC/Capability/MSPC/MSA, Fabric SemPy/Translytical/TMDL, and Enterprise PBIP R-Migration."
    }]
  })
);

server.resource(
  "ggbi-v5-roadmap",
  "ggbi://docs/roadmap-v5",
  async (uri) => ({
    contents: [{
      uri: uri.href,
      mimeType: "text/markdown",
      text: "# ggBI v5 Build-to-Ship Roadmap\nFeature freeze at 26 presets, independent CRAN/NIST golden parity (< 1e-6), CDISC ARD ingestion, CI smoke gates, and pre-May 2027 AppSource + PBI Certification."
    }]
  })
);

server.prompt(
  "build_ggbi_v4_enterprise",
  "Launch Antigravity Neon High orchestration across all 10 phases of ggBI v4.",
  { focusWorkstream: z.string().default("all_26_presets_gxp_fabric") },
  ({ focusWorkstream }) => ({
    messages: [{
      role: "user",
      content: {
        type: "text",
        text: `Orchestrate ggBI v4 (${focusWorkstream}) following MASTER_PROMPT_ANTIGRAVITY_NEON_HIGH_V4.md and ROADMAP_V4_ENTERPRISE_REGULATED.md. Verify all 26 presets against the 15 ggbi-mcp tools, scan sample-fixtures/sample-pbip-report/, emit GxP/CSA traceability manifest, and pass audit_powerbi_certification + pbiviz package --certification-audit.`
      }
    }]
  })
);

async function main() {
  const transport = new StdioServerTransport();
  await server.connect(transport);
}

main().catch((err) => {
  console.error("ggbi-mcp-server fatal error:", err);
  process.exit(1);
});
