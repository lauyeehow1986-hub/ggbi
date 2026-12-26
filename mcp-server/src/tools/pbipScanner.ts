/**
 * Track 3 — Enterprise PBIP / PBIR R & Python Visual Scanner & Patch Generator
 * Detects retiring scriptVisual (R) and pythonVisual definitions in PBIR visual.json
 * and legacy report.json files ahead of the May 2027 Microsoft Power BI retirement.
 */

import fs from "node:fs";
import path from "node:path";
import { analyzeRggplotMigration } from "./migrationPlanner.js";

export interface DetectedScriptVisual {
  file: string;
  pageName: string;
  visualName: string;
  visualType: "scriptVisual" | "pythonVisual";
  provider: string;
  boundFields: string[];
  scriptPreview: string;
  migrationPlan: ReturnType<typeof analyzeRggplotMigration>;
}

function walkFiles(dir: string, out: string[] = []): string[] {
  if (!fs.existsSync(dir)) return out;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (["node_modules", ".git", "dist", ".tmp"].includes(entry.name)) continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walkFiles(full, out);
    else if (entry.name === "visual.json" || entry.name === "report.json") out.push(full);
  }
  return out;
}

function unescapePbiLiteral(raw: string): string {
  const trimmed = raw.trim();
  const inner = trimmed.startsWith("'") && trimmed.endsWith("'") ? trimmed.slice(1, -1) : trimmed;
  return inner.replace(/\\n/g, "\n").replace(/\\t/g, "\t").replace(/''/g, "'");
}

export function scanPbipDirectory(pbipRoot: string) {
  const baseDir = process.env.GGBI_WORKSPACE_ROOT || process.cwd();
  const resolved = path.isAbsolute(pbipRoot)
    ? path.resolve(pbipRoot)
    : path.resolve(baseDir, pbipRoot);
  if (!fs.existsSync(resolved)) {
    return { ok: false, error: `Directory not found: ${resolved}`, detected: [] };
  }

  const files = walkFiles(resolved);
  const detected: DetectedScriptVisual[] = [];

  for (const file of files) {
    try {
      const content = fs.readFileSync(file, "utf8");
      if (!content.includes("scriptVisual") && !content.includes("pythonVisual")) continue;

      if (path.basename(file) === "visual.json") {
        const json = JSON.parse(content);
        const vType = json?.visual?.visualType;
        if (vType !== "scriptVisual" && vType !== "pythonVisual") continue;

        const pageDir = path.resolve(path.dirname(file), "..", "..");
        let pageName = path.basename(pageDir);
        const pageJsonPath = path.join(pageDir, "page.json");
        if (fs.existsSync(pageJsonPath)) {
          try {
            const pJson = JSON.parse(fs.readFileSync(pageJsonPath, "utf8"));
            if (pJson?.displayName) pageName = pJson.displayName;
          } catch {
            // fallback to folder name
          }
        }

        const scriptObj = json?.visual?.objects?.script?.[0]?.properties;
        const rawSource = scriptObj?.source?.expr?.Literal?.Value ?? "";
        const rawProvider = scriptObj?.provider?.expr?.Literal?.Value ?? (vType === "scriptVisual" ? "'R'" : "'Python'");
        const script = unescapePbiLiteral(String(rawSource));
        const provider = unescapePbiLiteral(String(rawProvider));

        const projections = json?.visual?.query?.queryState?.Values?.projections ?? [];
        const boundFields: string[] = projections.map(
          (p: Record<string, unknown>) => String(p?.queryRef ?? p?.nativeQueryRef ?? "UnknownField")
        );

        detected.push({
          file: path.relative(resolved, file),
          pageName,
          visualName: String(json?.name ?? path.basename(path.dirname(file))),
          visualType: vType,
          provider,
          boundFields,
          scriptPreview: script.slice(0, 400),
          migrationPlan: analyzeRggplotMigration(script)
        });
      } else {
        // Legacy report.json scan
        const matches = content.match(/(scriptVisual|pythonVisual)/g) ?? [];
        if (matches.length > 0) {
          detected.push({
            file: path.relative(resolved, file),
            pageName: "Legacy report.json (convert to PBIR first)",
            visualName: `${matches.length} script visual(s) detected`,
            visualType: matches[0] as "scriptVisual" | "pythonVisual",
            provider: matches[0] === "scriptVisual" ? "R" : "Python",
            boundFields: [],
            scriptPreview: "Legacy PBIR-Legacy report.json detected. Save as PBIP/PBIR in Power BI Desktop to inspect individual visual.json files.",
            migrationPlan: analyzeRggplotMigration(content)
          });
        }
      }
    } catch {
      // ignore malformed JSON
    }
  }

  return {
    ok: true,
    scannedFiles: files.length,
    detectedCount: detected.length,
    retirementDeadline: "May 2027 (Microsoft Power BI R & Python Visuals Retirement)",
    detected
  };
}

export function generatePbirGgbiPatch(
  visualName: string,
  targetPreset: string,
  roleBindings: Record<string, string>,
  theme = "minimal",
  palette = "cividis"
) {
  const queryState: Record<string, { projections: Array<{ queryRef: string }> }> = {};
  for (const [role, queryRef] of Object.entries(roleBindings)) {
    queryState[role] = { projections: [{ queryRef }] };
  }

  return {
    $schema: "https://developer.microsoft.com/json-schemas/fabric/item/report/definition/visualContainer/2.0.0/schema.json",
    name: visualName,
    visual: {
      visualType: "ggBIStudioA1B2C3D4E5F64789ABCD1234567890EF",
      query: { queryState },
      objects: {
        chartConfig: [
          {
            properties: {
              preset: { expr: { Literal: { Value: `'${targetPreset}'` } } },
              theme: { expr: { Literal: { Value: `'${theme}'` } } },
              palette: { expr: { Literal: { Value: `'${palette}'` } } }
            }
          }
        ],
        repelConfig: [
          {
            properties: {
              enabled: { expr: { Literal: { Value: "true" } } }
            }
          }
        ]
      }
    }
  };
}
