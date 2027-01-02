import { execFileSync, spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import {
  ALL_MIGRATOR_PRESETS,
  GGBI_VISUAL_TYPE,
  PBIR_VISUAL_CONTAINER_SCHEMA,
  analyzeScriptForGgbi,
  generatePbirMigrationPatch,
  scanPbipProject,
  validatePbirPatch
} from "@ggbi/migrator";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, "../../..");
const FIXTURE_DIR = path.resolve(__dirname, "fixtures/sample-pbip");
const CLI_PATH = path.resolve(__dirname, "../dist/cli.js");
const MCP_PATH = path.resolve(REPO_ROOT, "mcp-server/dist/index.js");

function callMcpTool(toolName: string, args: Record<string, unknown>): Promise<string> {
  return new Promise((resolve, reject) => {
    const proc = spawn(process.execPath, [MCP_PATH], { stdio: ["pipe", "pipe", "pipe"] });
    let buf = "";
    let stderr = "";
    let done = false;
    const timer = setTimeout(() => {
      if (!done) {
        done = true;
        proc.kill();
        reject(new Error(`MCP timeout calling ${toolName}`));
      }
    }, 8000);

    proc.stdout.on("data", (d) => {
      buf += d.toString("utf8");
      const lines = buf.split("\n");
      buf = lines.pop() ?? "";
      for (const line of lines) {
        const trimmed = line.trim();
        if (!trimmed) continue;
        try {
          const msg = JSON.parse(trimmed) as { id?: number; result?: { content?: Array<{ text?: string }>; isError?: boolean } };
          if (msg.id === 2) {
            done = true;
            clearTimeout(timer);
            proc.kill();
            if (msg.result?.isError) {
              reject(new Error(msg.result.content?.[0]?.text ?? "MCP error"));
            } else {
              resolve(msg.result?.content?.[0]?.text ?? "{}");
            }
          }
        } catch {
          // ignore partial lines
        }
      }
    });
    proc.stderr.on("data", (d) => { stderr += d.toString("utf8"); });
    proc.on("error", reject);
    proc.on("close", () => {
      clearTimeout(timer);
      if (!done) reject(new Error(`MCP closed early: ${stderr}`));
    });

    const send = (obj: unknown) => proc.stdin.write(JSON.stringify(obj) + "\n");
    send({
      jsonrpc: "2.0",
      id: 1,
      method: "initialize",
      params: { protocolVersion: "2024-11-05", capabilities: {}, clientInfo: { name: "migrator-test", version: "1.0" } }
    });
    send({ jsonrpc: "2.0", method: "notifications/initialized" });
    send({ jsonrpc: "2.0", id: 2, method: "tools/call", params: { name: toolName, arguments: args } });
  });
}

describe("@ggbi/migrator PBIP/PBIR scanner & patcher", () => {
  it("detects all 6 retiring R/Python visuals with exact target presets", () => {
    const report = scanPbipProject(FIXTURE_DIR);
    expect(report.ok).toBe(true);
    expect(report.detectedCount).toBe(6);

    const byName = new Map(report.detected.map((d) => [d.visualName, d]));

    const volcano = byName.get("volcano_r_01")!;
    expect(volcano.pageName).toBe("Volcano Overview");
    expect(volcano.analysis.targetPreset).toBe("scatter_repel");
    expect(volcano.analysis.hasRepel).toBe(true);
    expect(volcano.analysis.smoothMethod).toBe("loess");

    const spc = byName.get("spc_r_02")!;
    expect(spc.analysis.targetPreset).toBe("spc_control_suite");
    expect(spc.analysis.spcChartType).toBe("laney_p");

    const roc = byName.get("roc_r_03")!;
    expect(roc.analysis.targetPreset).toBe("roc_delong");
    expect(roc.analysis.palette).toBe("nejm");

    const heatmap = byName.get("heatmap_r_04")!;
    expect(heatmap.analysis.targetPreset).toBe("heatmap_clustered");

    const km = byName.get("km_r_05")!;
    expect(km.analysis.targetPreset).toBe("kaplan_meier");
    expect(km.analysis.showRiskTable).toBe(true);

    const shap = byName.get("shap_py_06")!;
    expect(shap.visualType).toBe("pythonVisual");
    expect(shap.analysis.targetPreset).toBe("shap_beeswarm");
  });

  it("emits schema-valid PBIR visualContainer/2.0.0 patches for all 6 visuals", () => {
    const report = scanPbipProject(FIXTURE_DIR);
    for (const item of report.detected) {
      const patch = generatePbirMigrationPatch(item);
      const val = validatePbirPatch(patch);
      expect(val.valid).toBe(true);
      expect(val.errors).toEqual([]);
      expect(patch.$schema).toBe(PBIR_VISUAL_CONTAINER_SCHEMA);
      expect(patch.visual.visualType).toBe(GGBI_VISUAL_TYPE);
    }

    const rocPatch = generatePbirMigrationPatch(report.detected.find((d) => d.visualName === "roc_r_03")!);
    expect(rocPatch.visual.objects.chartConfig[0].properties.preset.expr.Literal.Value).toBe("'roc_delong'");
    expect(rocPatch.visual.objects.chartConfig[0].properties.palette.expr.Literal.Value).toBe("'nejm'");
    expect(rocPatch.visual.query.queryState.y.projections[0].queryRef).toBe("Model.Score");
    expect(rocPatch.visual.query.queryState.y2.projections[0].queryRef).toBe("Model.Outcome");
  });

  it("runs CLI scan --json and migrate --out end-to-end without mutating fixtures", () => {
    const scanOut = execFileSync(process.execPath, [CLI_PATH, "scan", FIXTURE_DIR, "--json"], { encoding: "utf8" });
    const parsed = JSON.parse(scanOut) as { detectedCount: number };
    expect(parsed.detectedCount).toBe(6);

    const tmpOut = fs.mkdtempSync(path.join(os.tmpdir(), "ggbi-migrator-out-"));
    try {
      execFileSync(process.execPath, [CLI_PATH, "migrate", FIXTURE_DIR, "--out", tmpOut], { encoding: "utf8" });
      const manifestPath = path.join(tmpOut, "migration-manifest.json");
      expect(fs.existsSync(manifestPath)).toBe(true);
      const manifest = JSON.parse(fs.readFileSync(manifestPath, "utf8")) as {
        migratedCount: number;
        patches: Array<{ patchFile: string; valid: boolean }>;
      };
      expect(manifest.migratedCount).toBe(6);
      for (const entry of manifest.patches) {
        expect(entry.valid).toBe(true);
        const patchJson = JSON.parse(fs.readFileSync(path.join(tmpOut, entry.patchFile), "utf8")) as unknown;
        expect(validatePbirPatch(patchJson).valid).toBe(true);
      }
    } finally {
      fs.rmSync(tmpOut, { recursive: true, force: true });
    }
  });

  it("cross-checks the same fixture via ggbi-mcp scan_pbip_r_visuals & generate_pbir_ggbi_migration_patch", async () => {
    const scanText = await callMcpTool("scan_pbip_r_visuals", { pbipDir: FIXTURE_DIR });
    const scanRes = JSON.parse(scanText) as { ok: boolean; detectedCount: number };
    expect(scanRes.ok).toBe(true);
    expect(scanRes.detectedCount).toBe(6);

    const patchText = await callMcpTool("generate_pbir_ggbi_migration_patch", {
      visualName: "roc_r_03",
      targetPreset: "roc_delong",
      roleBindingsJson: JSON.stringify({ y: "Model.Score", y2: "Model.Outcome", color: "Model.Name" }),
      theme: "minimal",
      palette: "nejm"
    });
    const mcpPatch = JSON.parse(patchText) as unknown;
    expect(validatePbirPatch(mcpPatch).valid).toBe(true);
  }, 15000);

  it("covers all 84 ggBI Studio v9 presets across R and Python scripts", () => {
    expect(ALL_MIGRATOR_PRESETS).toHaveLength(84);
    expect(new Set(ALL_MIGRATOR_PRESETS).size).toBe(84);

    const cases: Array<[string, string, string, "R" | "Python"]> = [
      ["library(skrf); smith_chart(z)", "R", "smith_chart", "R"],
      ["import skrf as rf; ntw.plot_s_smith()", "Python", "smith_chart", "Python"],
      ["library(BsMD); LenthPlot(lm_fit)", "R", "doe_effects_rsm", "R"],
      ["import pyDOE; response_surface_plot()", "Python", "doe_effects_rsm", "Python"],
      ["ggplot() + geom_curve(aes(x=lon1, y=lat1)) # od_flow", "R", "od_flow_map", "R"],
      ["ax2 = ax.twinx(); ax2.plot(t, temp)", "Python", "multi_axis_strip", "Python"],
      ["library(GGally); ggpairs(iris)", "R", "splom_pairs", "R"],
      ["import seaborn as sns; sns.pairplot(df)", "Python", "splom_pairs", "Python"],
      ["library(control); bode(sys)", "R", "bode_nyquist_freq", "R"],
      ["from scipy import signal; signal.bode(sys)", "Python", "bode_nyquist_freq", "Python"],
      ["library(EpiEstim); estimate_R(cases)", "R", "epi_curve_rt", "R"],
      ["plot_edish(alt_uln, tbl_uln)", "R", "edish_hys_law", "R"],
      ["library(PortfolioAnalytics); efficient_frontier(r)", "R", "efficient_frontier", "R"],
      ["from pypfopt import EfficientFrontier; markowitz()", "Python", "efficient_frontier", "Python"],
      ["library(ChainLadder); MackChainLadder(tri)", "R", "loss_triangle", "R"],
      ["library(qqman); manhattan(gwas)", "R", "manhattan_qq", "R"],
      ["library(WeibullR); weibull_plot(ttf)", "R", "weibull_reliability", "R"],
      ["import networkx as nx; nx.draw(G)", "Python", "network_graph", "Python"],
      ["from statsmodels.tsa.seasonal import seasonal_decompose", "Python", "stl_acf_timeseries", "Python"],
      ["library(Seurat); DotPlot(obj)", "R", "scrna_dotplot", "R"],
      ["library(fixest); iplot(model)", "R", "event_study_did", "R"],
      ["library(HH); likert(survey)", "R", "likert_diverging", "R"],
      ["library(mcr); mcreg(ref, test)", "R", "method_comparison_pb", "R"],
      ["library(ggfortify); autoplot(lm(y~x))", "R", "regression_diagnostics", "R"],
      ["from sklearn.metrics import ConfusionMatrixDisplay", "Python", "confusion_lift_gain", "Python"],
      ["library(cmprsk); cuminc(time, status)", "R", "competing_risks_rmst", "R"],
      ["library(SixSigma); ss.rr(part, op, val)", "R", "gage_rr_anova", "R"]
    ];

    for (const [script, provider, expectedPreset, expectedLang] of cases) {
      const analysis = analyzeScriptForGgbi(script, provider);
      expect(analysis.targetPreset, `${provider}: ${script}`).toBe(expectedPreset);
      expect(analysis.sourceLanguage, `${provider}: ${script}`).toBe(expectedLang);

      const patch = generatePbirMigrationPatch({
        file: "test/visual.json",
        pageId: "p1",
        pageName: "Test",
        visualName: "v1",
        visualType: expectedLang === "Python" ? "pythonVisual" : "scriptVisual",
        provider,
        boundFields: ["T.A", "T.B", "T.C"],
        script,
        scriptPreview: script,
        analysis
      });
      expect(validatePbirPatch(patch).valid).toBe(true);
    }

    // Wide presets emit `features` multi-column queryState
    const splomPatch = generatePbirMigrationPatch({
      file: "test/visual.json",
      pageId: "p1",
      pageName: "Test",
      visualName: "v_splom",
      visualType: "pythonVisual",
      provider: "Python",
      boundFields: ["Iris.SepalL", "Iris.SepalW", "Iris.PetalL"],
      script: "sns.pairplot(df)",
      scriptPreview: "sns.pairplot(df)",
      analysis: analyzeScriptForGgbi("sns.pairplot(df)", "Python")
    });
    expect(splomPatch.visual.query.queryState.features?.projections).toHaveLength(3);

    const stripPatch = generatePbirMigrationPatch({
      file: "test/visual.json",
      pageId: "p1",
      pageName: "Test",
      visualName: "v_strip",
      visualType: "pythonVisual",
      provider: "Python",
      boundFields: ["Tel.Time", "Tel.Press", "Tel.Temp", "Tel.Flow"],
      script: "ax2 = ax.twinx()",
      scriptPreview: "ax2 = ax.twinx()",
      analysis: analyzeScriptForGgbi("ax2 = ax.twinx()", "Python")
    });
    expect(stripPatch.visual.query.queryState.x?.projections).toHaveLength(1);
    expect(stripPatch.visual.query.queryState.features?.projections).toHaveLength(3);
  });
});
