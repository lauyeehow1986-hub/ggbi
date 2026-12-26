#!/usr/bin/env node
/**
 * ggbi-migrator CLI
 * Usage:
 *   node packages/ggbi-migrator/dist/cli.js scan <pbipDir> [--json]
 *   node packages/ggbi-migrator/dist/cli.js migrate <pbipDir> [--out <patchDir>] [--dry-run]
 */
import fs from "node:fs";
import path from "node:path";
import { generatePbirMigrationPatch, validatePbirPatch } from "./patcher.js";
import { scanPbipProject } from "./scanner.js";

function sanitizeFileSegment(raw: string): string {
  return raw.replace(/[^a-zA-Z0-9_-]+/g, "_").replace(/^_+|_+$/g, "") || "visual";
}

function getFlagValue(args: string[], flag: string): string | undefined {
  const idx = args.indexOf(flag);
  return idx >= 0 && args[idx + 1] ? args[idx + 1] : undefined;
}

function main(): void {
  const args = process.argv.slice(2);
  const cmd = args[0];
  const targetDir = args[1];

  if (!cmd || !targetDir || (cmd !== "scan" && cmd !== "migrate")) {
    console.error("Usage:");
    console.error("  ggbi-migrator scan <pbipDir> [--json]");
    console.error("  ggbi-migrator migrate <pbipDir> [--out <patchDir>] [--dry-run]");
    process.exit(1);
  }

  const report = scanPbipProject(targetDir);
  if (!report.ok) {
    console.error(`Error: ${report.error ?? "Scan failed"}`);
    process.exit(1);
  }

  if (cmd === "scan") {
    if (args.includes("--json")) {
      console.log(JSON.stringify(report, null, 2));
      return;
    }
    console.log(`Scanned ${report.scannedFiles} file(s) in ${report.rootDir}`);
    console.log(`Detected ${report.detectedCount} retiring script visual(s) (${report.retirementDeadline}):`);
    for (const item of report.detected) {
      console.log(
        `  - [${item.provider}] ${item.pageName} / ${item.visualName} -> preset=${item.analysis.targetPreset} (palette=${item.analysis.palette}, fields=${item.boundFields.length})`
      );
    }
    return;
  }

  const outDir = path.resolve(getFlagValue(args, "--out") ?? path.join(report.rootDir, ".ggbi-migration-patches"));
  const dryRun = args.includes("--dry-run");
  const manifestEntries: Array<{
    sourceFile: string;
    pageName: string;
    visualName: string;
    provider: string;
    targetPreset: string;
    palette: string;
    patchFile: string;
    valid: boolean;
  }> = [];

  if (!dryRun) {
    fs.mkdirSync(outDir, { recursive: true });
  }

  for (const item of report.detected) {
    const patch = generatePbirMigrationPatch(item);
    const validation = validatePbirPatch(patch);
    if (!validation.valid) {
      console.error(`Invalid patch for ${item.visualName}: ${validation.errors.join("; ")}`);
      process.exit(1);
    }
    const patchFileName = `${sanitizeFileSegment(item.pageId)}__${sanitizeFileSegment(item.visualName)}.ggbi.visual.json`;
    const patchPath = path.join(outDir, patchFileName);
    if (!dryRun) {
      fs.writeFileSync(patchPath, JSON.stringify(patch, null, 2) + "\n", "utf8");
    }
    manifestEntries.push({
      sourceFile: item.file,
      pageName: item.pageName,
      visualName: item.visualName,
      provider: item.provider,
      targetPreset: item.analysis.targetPreset,
      palette: item.analysis.palette,
      patchFile: patchFileName,
      valid: validation.valid
    });
  }

  if (!dryRun) {
    fs.writeFileSync(
      path.join(outDir, "migration-manifest.json"),
      JSON.stringify(
        {
          generatedAt: new Date().toISOString(),
          sourceDir: report.rootDir,
          scannedFiles: report.scannedFiles,
          migratedCount: manifestEntries.length,
          patches: manifestEntries
        },
        null,
        2
      ) + "\n",
      "utf8"
    );
  }

  console.log(
    dryRun
      ? `[dry-run] Validated ${manifestEntries.length} PBIR migration patch(es) for ${report.rootDir}`
      : `Wrote ${manifestEntries.length} PBIR migration patch(es) and migration-manifest.json to ${outDir}`
  );
}

main();
