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
import { generateCapabilitiesJson } from "./tools/capabilitiesGenerator.js";
import { auditPowerBiVisualDirectory } from "./tools/certAuditor.js";
import { analyzeRggplotMigration } from "./tools/migrationPlanner.js";

const server = new McpServer({
  name: "ggbi-mcp-server",
  version: "1.0.0"
});

// Tool 1: ggrepel-ts live simulator & benchmark
server.tool(
  "simulate_ggrepel_layout",
  "Execute the CSP-safe TypeScript ggrepel-ts physics solver on a set of points/labels to verify zero-overlap convergence, clipped leader lines, and millisecond latency.",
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
    const result = runGgrepelSimulation(args.labels, {
      panelWidth: args.panelWidth,
      panelHeight: args.panelHeight,
      boxPadding: args.boxPadding,
      pointPadding: args.pointPadding,
      force: args.force,
      forcePull: args.forcePull,
      maxIter: args.maxIter,
      maxTimeMs: args.maxTimeMs,
      maxOverlaps: args.maxOverlaps,
      direction: args.direction,
      seed: args.seed
    });
    return {
      content: [{ type: "text", text: JSON.stringify(result, null, 2) }]
    };
  }
);

// Tool 2: Statistical validation oracle
server.tool(
  "validate_statistical_oracle",
  "Compute exact reference statistical outputs (Spiegelhalter funnel limits, Kaplan-Meier survival + Greenwood CI, Bland-Altman LoA, or Gaussian KDE nrd0) to unit-test packages/ggbi-stats.",
  {
    method: z.enum(["spiegelhalter_funnel", "kaplan_meier", "bland_altman", "kde_nrd0"]),
    payloadJson: z.string().describe("JSON string matching the chosen statistical method inputs")
  },
  async ({ method, payloadJson }) => {
    const payload = JSON.parse(payloadJson);
    let output: unknown;
    if (method === "spiegelhalter_funnel") {
      output = computeSpiegelhalterFunnel(
        payload.points,
        payload.mode ?? "binomial",
        Boolean(payload.adjustOverdispersion)
      );
    } else if (method === "kaplan_meier") {
      output = computeKaplanMeier(payload.records);
    } else if (method === "bland_altman") {
      output = computeBlandAltman(payload.methodA, payload.methodB);
    } else {
      output = computeKdeNrd0(payload.values, payload.gridSize ?? 64);
    }
    return {
      content: [{ type: "text", text: JSON.stringify(output, null, 2) }]
    };
  }
);

// Tool 3: Power BI capabilities.json generator
server.tool(
  "generate_powerbi_capabilities",
  "Generate a Microsoft-certification-compliant Power BI capabilities.json (API v5.10+, privileges: [], Grammar dataRoles, window dataReductionAlgorithm, modern tooltips).",
  {
    preset: z.string().default("ggbi_studio"),
    windowCount: z.number().int().min(100).max(30000).default(10000)
  },
  async ({ preset, windowCount }) => {
    const cap = generateCapabilitiesJson(preset, windowCount);
    return {
      content: [{ type: "text", text: JSON.stringify(cap, null, 2) }]
    };
  }
);

// Tool 4: Certification static security auditor
server.tool(
  "audit_powerbi_certification",
  "Statically audit a Power BI custom visual folder for Microsoft PBI Certification blockers (eval, new Function, fetch, XHR, innerHTML, Math.random, non-empty privileges, missing rendering events, eslint-plugin-powerbi-visuals).",
  {
    visualDir: z.string().describe("Relative or absolute path to the Power BI custom visual directory")
  },
  async ({ visualDir }) => {
    const report = auditPowerBiVisualDirectory(visualDir);
    return {
      content: [{ type: "text", text: JSON.stringify(report, null, 2) }]
    };
  }
);

// Tool 5: R / ggplot2 -> ggBI migration analyzer
server.tool(
  "analyze_r_ggplot_migration",
  "Analyze an R/ggplot2 script from a retiring Power BI R Visual (May 2027 deadline) and map every geom/stat/scale/facet to native ggBI TypeScript equivalents.",
  {
    rScript: z.string().min(5)
  },
  async ({ rScript }) => {
    const plan = analyzeRggplotMigration(rScript);
    return {
      content: [{ type: "text", text: JSON.stringify(plan, null, 2) }]
    };
  }
);

// Tool 6: List all 10 ggBI presets
server.tool(
  "list_ggbi_presets",
  "Return the catalog of all 10 ggplot2-equivalent TypeScript chart presets in ggBI with their required Power BI data roles.",
  {},
  async () => {
    const catalog = [
      { id: "scatter_repel", name: "Scatter / Bubble / Volcano + ggrepel", roles: ["x", "y", "color", "size", "label", "labelPriority"] },
      { id: "funnel_spiegelhalter", name: "Statistical Funnel Plot (Spiegelhalter 2005)", roles: ["y (Numerator)", "y2 (Denominator/N)", "label", "color"] },
      { id: "funnel_conversion", name: "Conversion Funnel (ggplot style)", roles: ["x (Stage)", "y (Count/Value)", "color"] },
      { id: "heatmap_clustered", name: "Clustered Annotated Heatmap (ComplexHeatmap)", roles: ["x (Column)", "y (Value)", "color (Row)", "facetRow"] },
      { id: "raincloud", name: "Raincloud Plot (Half-KDE + Box + Quasirandom)", roles: ["x (Group)", "y (Value)", "color"] },
      { id: "ridgeline", name: "Ridgeline Density Plot (ggridges)", roles: ["x (Value)", "color (Group)"] },
      { id: "violin_beeswarm", name: "Violin + Beeswarm / Sina Plot", roles: ["x (Group)", "y (Value)", "color"] },
      { id: "kaplan_meier", name: "Kaplan-Meier Survival Curve + At-Risk Table", roles: ["x (Time)", "y2 (Event 0/1)", "color (Strata)"] },
      { id: "forest_plot", name: "Forest Plot (Fixed & DerSimonian-Laird Pooled)", roles: ["x (Study)", "y (Effect)", "y2 (SE)", "size (Weight)"] },
      { id: "bland_altman", name: "Bland-Altman Agreement & Slopegraph", roles: ["x (Method A)", "y2 (Method B)", "label"] }
    ];
    return {
      content: [{ type: "text", text: JSON.stringify(catalog, null, 2) }]
    };
  }
);

// Resource: Architecture overview
server.resource(
  "ggbi-architecture",
  "ggbi://docs/architecture",
  async (uri) => ({
    contents: [{
      uri: uri.href,
      mimeType: "text/markdown",
      text: "# ggBI Architecture\nPure TypeScript Grammar-of-Graphics + ggrepel-ts engine for Microsoft-certifiable Power BI custom visuals (replacing R/Python visuals retiring May 2027)."
    }]
  })
);

// Prompt: Full visual build workflow
server.prompt(
  "build_ggbi_visual",
  "Kick off an Antigravity Neon High build for a ggBI Power BI custom visual.",
  { targetPreset: z.string().default("all_10_studio") },
  ({ targetPreset }) => ({
    messages: [{
      role: "user",
      content: {
        type: "text",
        text: `Orchestrate building ggBI (${targetPreset}) following MASTER_PROMPT_ANTIGRAVITY_NEON_HIGH.md. Validate stats with validate_statistical_oracle, benchmark labels with simulate_ggrepel_layout, and pass audit_powerbi_certification + pbiviz package --certification-audit.`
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
