/**
 * v5 Visual Integrity Checker (Tool #16)
 * Validates BOTH:
 *  - Standalone skeleton / certification export layout (src/core/grammarTypes.ts, scatterRepelRenderer.ts)
 *  - Live monorepo visual layout (visuals/ggbi-studio -> src/renderers/scatterRepel.ts + @ggbi/core types)
 */
import fs from "node:fs";
import path from "node:path";

export interface V5IntegrityResult {
  passed: boolean;
  layoutDetected: "monorepo" | "standalone" | "unknown";
  issueCount: number;
  checkedPresetCount: number;
  issues: string[];
}

function walkTsFiles(dir: string, acc: string[] = []): string[] {
  if (!fs.existsSync(dir)) return acc;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walkTsFiles(full, acc);
    else if (entry.name.endsWith(".ts")) acc.push(full);
  }
  return acc;
}

export function validateV5VisualIntegrity(visualDir: string): V5IntegrityResult {
  const resolved = path.resolve(visualDir);
  const issues: string[] = [];

  // 1. Check required core runtime files common to all layouts
  for (const rel of [
    "src/visual.ts",
    "src/dataMapper.ts",
    "src/settings.ts",
    "style/visual.less",
    "assets/icon.png",
    "capabilities.json"
  ]) {
    if (!fs.existsSync(path.join(resolved, rel))) {
      issues.push(`MISSING_RUNTIME_FILE: ${rel}`);
    }
  }

  // 2. Check scatter renderer (monorepo scatterRepel.ts OR skeleton scatterRepelRenderer.ts)
  const monorepoRenderer = path.join(resolved, "src/renderers/scatterRepel.ts");
  const skeletonRenderer = path.join(resolved, "src/renderers/scatterRepelRenderer.ts");
  const hasMonorepoRenderer = fs.existsSync(monorepoRenderer);
  const hasSkeletonRenderer = fs.existsSync(skeletonRenderer);
  if (!hasMonorepoRenderer && !hasSkeletonRenderer) {
    issues.push("MISSING_RUNTIME_FILE: src/renderers/scatterRepel.ts or src/renderers/scatterRepelRenderer.ts");
  }

  // 3. Resolve preset types source (standalone grammarTypes, vendored ggbi-core, or monorepo package)
  const candidateTypes: Array<{ file: string; layout: "standalone" | "monorepo" }> = [
    { file: path.join(resolved, "src/core/grammarTypes.ts"), layout: "standalone" },
    { file: path.join(resolved, "src/vendor/ggbi-core/types.ts"), layout: "standalone" },
    { file: path.resolve(resolved, "../../packages/ggbi-core/src/types.ts"), layout: "monorepo" }
  ];
  const resolvedTypes = candidateTypes.find((c) => fs.existsSync(c.file)) ?? null;
  if (!resolvedTypes) {
    issues.push("MISSING_PRESET_TYPES: src/core/grammarTypes.ts, src/vendor/ggbi-core/types.ts, or ../../packages/ggbi-core/src/types.ts");
  }

  // 4. Validate PNG signature and exact 20x20 IHDR dimensions
  const iconPath = path.join(resolved, "assets/icon.png");
  if (fs.existsSync(iconPath)) {
    const buf = fs.readFileSync(iconPath);
    if (buf.length < 24 || buf.toString("hex", 0, 8) !== "89504e470d0a1a0a") {
      issues.push("INVALID_PNG_HEADER: assets/icon.png");
    } else {
      const w = buf.readUInt32BE(16);
      const h = buf.readUInt32BE(20);
      if (w !== 20 || h !== 20) {
        issues.push(`INVALID_ICON_DIMENSIONS: expected 20x20, got ${w}x${h}`);
      }
    }
  }

  // 5. Verify zero broken ./clinicalOracle imports inside src/
  for (const tsFile of walkTsFiles(path.join(resolved, "src"))) {
    const txt = fs.readFileSync(tsFile, "utf8");
    if (txt.includes("./clinicalOracle")) {
      issues.push(`BROKEN_IMPORT: ${path.relative(resolved, tsFile)} references ./clinicalOracle`);
    }
  }

  // 6. Verify all capabilities.json presets appear in settings.ts and resolved types file
  let checkedPresetCount = 0;
  const capPath = path.join(resolved, "capabilities.json");
  const settingsPath = path.join(resolved, "src/settings.ts");
  if (fs.existsSync(capPath) && fs.existsSync(settingsPath) && resolvedTypes) {
    const cap = JSON.parse(fs.readFileSync(capPath, "utf8")) as {
      objects?: { chartConfig?: { properties?: { preset?: { type?: { enumeration?: Array<{ value: string }> } } } } };
    };
    const enumItems = cap.objects?.chartConfig?.properties?.preset?.type?.enumeration ?? [];
    checkedPresetCount = enumItems.length;
    const settingsTxt = fs.readFileSync(settingsPath, "utf8");
    const typesTxt = fs.readFileSync(resolvedTypes.file, "utf8");
    for (const item of enumItems) {
      if (!settingsTxt.includes(`"${item.value}"`)) {
        issues.push(`SETTINGS_MISSING_PRESET: ${item.value}`);
      }
      if (!typesTxt.includes(`"${item.value}"`)) {
        issues.push(`TYPES_MISSING_PRESET: ${item.value}`);
      }
    }
  }

  return {
    passed: issues.length === 0,
    layoutDetected: resolvedTypes?.layout ?? (hasMonorepoRenderer ? "monorepo" : hasSkeletonRenderer ? "standalone" : "unknown"),
    issueCount: issues.length,
    checkedPresetCount,
    issues
  };
}
