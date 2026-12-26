/**
 * PBIP / PBIR directory scanner detecting retiring scriptVisual (R) and pythonVisual (Python)
 * items in modern definition/pages/<pageId>/visuals/<visualId>/visual.json and legacy report.json.
 */
import fs from "node:fs";
import path from "node:path";
import { analyzeScriptForGgbi, type ScriptAnalysisResult } from "./analyzer.js";

export interface DetectedScriptVisual {
  file: string;
  pageId: string;
  pageName: string;
  visualName: string;
  visualType: "scriptVisual" | "pythonVisual";
  provider: string;
  boundFields: string[];
  script: string;
  scriptPreview: string;
  analysis: ScriptAnalysisResult;
}

export interface PbipScanReport {
  ok: boolean;
  rootDir: string;
  scannedFiles: number;
  detectedCount: number;
  retirementDeadline: string;
  detected: DetectedScriptVisual[];
  error?: string;
}

const SKIP_DIRS = new Set(["node_modules", ".git", "dist", ".tmp"]);

function walkReportFiles(dir: string, out: string[] = []): string[] {
  if (!fs.existsSync(dir)) return out;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (SKIP_DIRS.has(entry.name)) continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      walkReportFiles(full, out);
    } else if (entry.name === "visual.json" || entry.name === "report.json") {
      out.push(full);
    }
  }
  return out;
}

function unescapePbiLiteral(raw: string): string {
  const trimmed = raw.trim();
  const inner = trimmed.startsWith("'") && trimmed.endsWith("'") ? trimmed.slice(1, -1) : trimmed;
  return inner.replace(/\\n/g, "\n").replace(/\\t/g, "\t").replace(/''/g, "'");
}

export function scanPbipProject(pbipRoot: string): PbipScanReport {
  const resolved = path.resolve(pbipRoot);
  if (!fs.existsSync(resolved)) {
    return {
      ok: false,
      rootDir: resolved,
      scannedFiles: 0,
      detectedCount: 0,
      retirementDeadline: "May 2027 (Microsoft Power BI R & Python Visuals Retirement)",
      detected: [],
      error: `Directory not found: ${resolved}`
    };
  }

  const files = walkReportFiles(resolved).sort();
  const detected: DetectedScriptVisual[] = [];

  for (const file of files) {
    try {
      const content = fs.readFileSync(file, "utf8");
      if (!content.includes("scriptVisual") && !content.includes("pythonVisual")) {
        continue;
      }

      if (path.basename(file) === "visual.json") {
        const json = JSON.parse(content) as Record<string, unknown>;
        const visual = (json.visual ?? {}) as Record<string, unknown>;
        const vType = visual.visualType;
        if (vType !== "scriptVisual" && vType !== "pythonVisual") continue;

        const pageDir = path.resolve(path.dirname(file), "..", "..");
        const pageId = path.basename(pageDir);
        let pageName = pageId;
        const pageJsonPath = path.join(pageDir, "page.json");
        if (fs.existsSync(pageJsonPath)) {
          try {
            const pJson = JSON.parse(fs.readFileSync(pageJsonPath, "utf8")) as Record<string, unknown>;
            if (typeof pJson.displayName === "string" && pJson.displayName.trim()) {
              pageName = pJson.displayName.trim();
            }
          } catch {
            // keep pageId fallback
          }
        }

        const objects = (visual.objects ?? {}) as Record<string, unknown>;
        const scriptArr = Array.isArray(objects.script) ? (objects.script as Array<Record<string, unknown>>) : [];
        const props = (scriptArr[0]?.properties ?? {}) as Record<string, Record<string, Record<string, Record<string, unknown>>>>;
        const rawSource = props.source?.expr?.Literal?.Value ?? "";
        const rawProvider =
          props.provider?.expr?.Literal?.Value ?? (vType === "scriptVisual" ? "'R'" : "'Python'");
        const script = unescapePbiLiteral(String(rawSource));
        const provider = unescapePbiLiteral(String(rawProvider));

        const query = (visual.query ?? {}) as Record<string, unknown>;
        const queryState = (query.queryState ?? {}) as Record<string, Record<string, unknown>>;
        const valuesState = queryState.Values ?? {};
        const projections = Array.isArray(valuesState.projections)
          ? (valuesState.projections as Array<Record<string, unknown>>)
          : [];
        const boundFields = projections.map((p) =>
          String(p.queryRef ?? p.nativeQueryRef ?? "UnknownField")
        );

        detected.push({
          file: path.relative(resolved, file).replace(/\\/g, "/"),
          pageId,
          pageName,
          visualName: String(json.name ?? path.basename(path.dirname(file))),
          visualType: vType,
          provider,
          boundFields,
          script,
          scriptPreview: script.slice(0, 400),
          analysis: analyzeScriptForGgbi(script, provider)
        });
      } else {
        const matches = content.match(/(scriptVisual|pythonVisual)/g) ?? [];
        if (matches.length > 0) {
          const firstType = matches[0] as "scriptVisual" | "pythonVisual";
          const provider = firstType === "scriptVisual" ? "R" : "Python";
          detected.push({
            file: path.relative(resolved, file).replace(/\\/g, "/"),
            pageId: "legacy_report",
            pageName: "Legacy report.json (convert to PBIR first)",
            visualName: `${matches.length}_script_visuals`,
            visualType: firstType,
            provider,
            boundFields: [],
            script: content.slice(0, 2000),
            scriptPreview: "Legacy PBIR-Legacy report.json detected. Save as PBIP/PBIR in Power BI Desktop for per-visual migration patches.",
            analysis: analyzeScriptForGgbi(content, provider)
          });
        }
      }
    } catch {
      // skip malformed JSON files
    }
  }

  return {
    ok: true,
    rootDir: resolved,
    scannedFiles: files.length,
    detectedCount: detected.length,
    retirementDeadline: "May 2027 (Microsoft Power BI R & Python Visuals Retirement)",
    detected
  };
}
