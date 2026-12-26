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
  computeXmRChart,
  computeLaneyPrimeChart,
  computeEwmaChart,
  computeTabularCusum,
  computeAnhojRules
} from "./tools/spcOracle.js";
import { generateCapabilitiesJson } from "./tools/capabilitiesGenerator.js";
import { auditPowerBiVisualDirectory } from "./tools/certAuditor.js";
import { analyzeRggplotMigration } from "./tools/migrationPlanner.js";
import { scanPbipDirectory, generatePbirGgbiPatch } from "./tools/pbipScanner.js";

const server = new McpServer({
  name: "ggbi-mcp-server",
  version: "2.0.0"
});

// Tool 1: ggrepel-ts live simulator & benchmark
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
  async (args) => {
    const result = runGgrepelSimulation(args.labels, args);
    return { content: [{ type: "text", text: JSON.stringify(result, null, 2) }] };
  }
);

// Tool 2: Core statistical oracle (Funnel, KM, Bland-Altman, KDE)
server.tool(
  "validate_statistical_oracle",
  "Compute reference statistical outputs for Core 10 presets: Spiegelhalter funnel limits, Kaplan-Meier survival + Greenwood CI, Bland-Altman LoA, or Gaussian KDE nrd0.",
  {
    method: z.enum(["spiegelhalter_funnel", "kaplan_meier", "bland_altman", "kde_nrd0"]),
    payloadJson: z.string()
  },
  async ({ method, payloadJson }) => {
    const payload = JSON.parse(payloadJson);
    let output: unknown;
    if (method === "spiegelhalter_funnel") {
      output = computeSpiegelhalterFunnel(payload.points, payload.mode ?? "binomial", Boolean(payload.adjustOverdispersion));
    } else if (method === "kaplan_meier") {
      output = computeKaplanMeier(payload.records);
    } else if (method === "bland_altman") {
      output = computeBlandAltman(payload.methodA, payload.methodB);
    } else {
      output = computeKdeNrd0(payload.values, payload.gridSize ?? 64);
    }
    return { content: [{ type: "text", text: JSON.stringify(output, null, 2) }] };
  }
);

// Tool 3: Track 1 Clinical & Biostatistics Oracle
server.tool(
  "validate_clinical_biostats_oracle",
  "Compute exact Track 1 clinical/biostatistics reference outputs: Sun & Xu (2014) Fast DeLong ROC AUC + 95% CI + correlated two-model p-value + Youden J, Welch t-test, tie-corrected Mann-Whitney U, Kruskal-Wallis H + epsilon-squared, or BH FDR / Holm p-value adjustment.",
  {
    method: z.enum(["delong_roc", "welch_t", "mann_whitney", "kruskal_wallis", "p_adjust"]),
    payloadJson: z.string()
  },
  async ({ method, payloadJson }) => {
    const p = JSON.parse(payloadJson);
    let output: unknown;
    if (method === "delong_roc") {
      output = computeFastDeLongRoc(p.labels, p.scoresA, p.scoresB);
    } else if (method === "welch_t") {
      output = computeWelchTTest(p.groupA, p.groupB);
    } else if (method === "mann_whitney") {
      output = computeMannWhitneyU(p.groupA, p.groupB, p.continuityCorrection ?? true);
    } else if (method === "kruskal_wallis") {
      output = computeKruskalWallis(p.groups);
    } else {
      output = {
        method: p.adjustMethod ?? "BH",
        raw: p.pValues,
        adjusted: adjustPValues(p.pValues, p.adjustMethod ?? "BH")
      };
    }
    return { content: [{ type: "text", text: JSON.stringify(output, null, 2) }] };
  }
);

// Tool 4: Track 2 SPC & Quality Improvement Oracle
server.tool(
  "validate_spc_engine_oracle",
  "Compute exact Track 2 SPC reference outputs: XmR (with 8 Nelson Rules, Anhøj Rules & NHS Making Data Count icons), Laney p'/u' overdispersion charts, EWMA (time-varying limits), Tabular CUSUM (strict > h), or standalone Anhøj run-chart test.",
  {
    method: z.enum(["xmr", "laney_p", "laney_u", "ewma", "cusum", "anhoj"]),
    payloadJson: z.string()
  },
  async ({ method, payloadJson }) => {
    const p = JSON.parse(payloadJson);
    let output: unknown;
    if (method === "xmr") {
      output = computeXmRChart(p.values, p.improvementDirection ?? "neutral", p.targetValue);
    } else if (method === "laney_p" || method === "laney_u") {
      output = computeLaneyPrimeChart(p.numerators, p.denominators, method);
    } else if (method === "ewma") {
      output = computeEwmaChart(p.values, p.lambda ?? 0.2, p.L ?? 3.0, p.target, p.sigmaOverride);
    } else if (method === "cusum") {
      output = computeTabularCusum(p.values, p.k ?? 0.5, p.h ?? 4.0, p.target, p.sigmaOverride);
    } else {
      output = computeAnhojRules(p.values);
    }
    return { content: [{ type: "text", text: JSON.stringify(output, null, 2) }] };
  }
);

// Tool 5: Power BI 20-preset capabilities.json generator
server.tool(
  "generate_powerbi_capabilities",
  "Generate a Microsoft-certification-compliant 20-preset Power BI capabilities.json (API v5.10+, privileges: [], filterState, dataReductionCustomization, clinicalConfig, spcConfig).",
  {
    preset: z.string().default("ggbi_studio_v3"),
    windowCount: z.number().int().min(100).max(30000).default(10000)
  },
  async ({ preset, windowCount }) => {
    return { content: [{ type: "text", text: JSON.stringify(generateCapabilitiesJson(preset, windowCount), null, 2) }] };
  }
);

// Tool 6: Certification static security auditor
server.tool(
  "audit_powerbi_certification",
  "Statically audit a Power BI custom visual folder for Microsoft PBI Certification blockers.",
  { visualDir: z.string() },
  async ({ visualDir }) => {
    return { content: [{ type: "text", text: JSON.stringify(auditPowerBiVisualDirectory(visualDir), null, 2) }] };
  }
);

// Tool 7: R/ggplot2 -> ggBI migration analyzer
server.tool(
  "analyze_r_ggplot_migration",
  "Analyze an R script (ggplot2, ggrepel, qicharts2, NHSRplotthedots, pROC, ggpubr, survminer, ComplexHeatmap, ComplexUpset, ggcorrplot, shapviz) and map every construct to ggBI v3.",
  { rScript: z.string().min(5) },
  async ({ rScript }) => {
    return { content: [{ type: "text", text: JSON.stringify(analyzeRggplotMigration(rScript), null, 2) }] };
  }
);

// Tool 8: Track 3 Enterprise PBIP / PBIR R & Python Visual Scanner
server.tool(
  "scan_pbip_r_visuals",
  "Recursively scan a local Power BI Project (.pbip/PBIR or legacy report.json) folder for retiring scriptVisual (R) and pythonVisual definitions and emit migration plans.",
  { pbipDir: z.string().describe("Path to the Power BI Project (.pbip) folder") },
  async ({ pbipDir }) => {
    return { content: [{ type: "text", text: JSON.stringify(scanPbipDirectory(pbipDir), null, 2) }] };
  }
);

// Tool 9: Track 3 PBIR visual.json Migration Patch Generator
server.tool(
  "generate_pbir_ggbi_migration_patch",
  "Generate a schema-compliant PBIR visual.json patch replacing a retiring R/Python visual with ggBI Studio.",
  {
    visualName: z.string(),
    targetPreset: z.string(),
    roleBindingsJson: z.string().describe("JSON object mapping ggBI roles (x, y, y2, color, label) to PBIR queryRef strings"),
    theme: z.string().default("minimal"),
    palette: z.string().default("cividis")
  },
  async ({ visualName, targetPreset, roleBindingsJson, theme, palette }) => {
    const bindings = JSON.parse(roleBindingsJson);
    const patch = generatePbirGgbiPatch(visualName, targetPreset, bindings, theme, palette);
    return { content: [{ type: "text", text: JSON.stringify(patch, null, 2) }] };
  }
);

// Tool 10: List all 20 ggBI presets across Core + Tracks 1-3
server.tool(
  "list_ggbi_presets",
  "Return the full 20-preset catalog of ggBI v3 organized by Core (1-10), Track 1 Clinical/Biostats (11-14), Track 2 SPC (15), and Track 3 General Analytics (16-20).",
  {},
  async () => {
    const catalog = [
      { num: 1, track: "Core", id: "scatter_repel", name: "Scatter / Bubble / Volcano + ggrepel-ts" },
      { num: 2, track: "Core", id: "funnel_spiegelhalter", name: "Statistical Funnel Plot (Spiegelhalter 2005)" },
      { num: 3, track: "Core", id: "funnel_conversion", name: "Conversion Funnel (ggplot)" },
      { num: 4, track: "Core", id: "heatmap_clustered", name: "Clustered Annotated Heatmap (ComplexHeatmap)" },
      { num: 5, track: "Core", id: "raincloud", name: "Raincloud Plot (Half-KDE + Box + Quasirandom)" },
      { num: 6, track: "Core", id: "ridgeline", name: "Ridgeline Density Plot (ggridges)" },
      { num: 7, track: "Core", id: "violin_beeswarm", name: "Violin + Beeswarm / Sina Plot" },
      { num: 8, track: "Core", id: "kaplan_meier", name: "Kaplan-Meier Survival + At-Risk Table" },
      { num: 9, track: "Core", id: "forest_plot", name: "Forest Plot (Fixed & DerSimonian-Laird)" },
      { num: 10, track: "Core", id: "bland_altman", name: "Bland-Altman & Slopegraph" },
      { num: 11, track: "Track 1: Clinical", id: "significance_brackets", name: "Significance Brackets (Welch/Wilcoxon/Kruskal + BH FDR)" },
      { num: 12, track: "Track 1: Clinical", id: "oncology_waterfall_swimmer", name: "Combined Oncology RECIST Waterfall + Swimmer" },
      { num: 13, track: "Track 1: Clinical", id: "roc_delong", name: "Multi-Model ROC / PR (Fast DeLong + Youden)" },
      { num: 14, track: "Track 1: Clinical", id: "upset_plot", name: "UpSet Set-Intersection Plot (ComplexUpset)" },
      { num: 15, track: "Track 2: SPC", id: "spc_control_suite", name: "SPC Suite (XmR/Xbar/Laney p'/u'/EWMA/CUSUM + Nelson/Anhøj/NHS MDC)" },
      { num: 16, track: "Track 3: Analytics", id: "corrplot_clustered", name: "Clustered Correlation Matrix (ggcorrplot)" },
      { num: 17, track: "Track 3: Analytics", id: "pca_umap_biplot", name: "PCA / UMAP Biplot + 95% Confidence Ellipses" },
      { num: 18, track: "Track 3: Analytics", id: "shap_beeswarm", name: "SHAP Beeswarm & Individual Waterfall (shapviz)" },
      { num: 19, track: "Track 3: Analytics", id: "alluvial_mosaic", name: "Alluvial Flow & Residual-Shaded Mosaic Plot" },
      { num: 20, track: "Track 3: Analytics", id: "hexbin_contour", name: "High-Density Hexbin & 2D KDE Contour" }
    ];
    return { content: [{ type: "text", text: JSON.stringify(catalog, null, 2) }] };
  }
);

server.resource(
  "ggbi-v3-roadmap",
  "ggbi://docs/roadmap-v3",
  async (uri) => ({
    contents: [{
      uri: uri.href,
      mimeType: "text/markdown",
      text: "# ggBI v3 Roadmap\nCore 10 -> Track 1 Clinical/Biostats (11-14) -> Track 2 SPC Quality Engine (15) -> Track 3 General Analytics (16-20) + PBIP/PBIR R-Migration CLI + Power BI Licensing API."
    }]
  })
);

server.prompt(
  "build_ggbi_v3_all_tracks",
  "Launch Antigravity Neon High orchestration across Core 10 + Track 1 Clinical + Track 2 SPC + Track 3 Analytics & PBIP R-Migration.",
  { focusTrack: z.string().default("clinical_spc_analytics_migration") },
  ({ focusTrack }) => ({
    messages: [{
      role: "user",
      content: {
        type: "text",
        text: `Orchestrate ggBI v3 (${focusTrack}) following MASTER_PROMPT_ANTIGRAVITY_NEON_HIGH_V3.md and ROADMAP_NEXT_PHASE_V3.md. Validate Clinical/SPC modules with validate_clinical_biostats_oracle and validate_spc_engine_oracle, benchmark labels with simulate_ggrepel_layout, test PBIP R-migration via scan_pbip_r_visuals, and pass audit_powerbi_certification + pbiviz package --certification-audit.`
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
