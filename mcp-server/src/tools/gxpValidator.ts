/**
 * Workstream A — GxP / FDA CSA (Feb 2026, 21 CFR Part 820) / EMA GCP Rev.1 Traceability Generator
 */
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";

function sha256File(filePath: string): string {
  const hash = crypto.createHash("sha256");
  hash.update(fs.readFileSync(filePath));
  return hash.digest("hex");
}

function collectFiles(dir: string, out: string[] = []): string[] {
  if (!fs.existsSync(dir)) return out;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (["node_modules", ".git", "dist", ".tmp"].includes(entry.name)) continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) collectFiles(full, out);
    else if (/\.(ts|json|resjson)$/.test(entry.name)) out.push(full);
  }
  return out;
}

export function generateGxpCsaTraceabilityReport(visualDir: string, versionLabel = "4.0.0") {
  const resolved = path.resolve(visualDir);
  if (!fs.existsSync(resolved)) {
    return { ok: false, error: `Visual directory not found: ${resolved}` };
  }

  const files = collectFiles(resolved).sort();
  const manifest = files.map((f) => ({
    file: path.relative(resolved, f),
    sha256: sha256File(f),
    bytes: fs.statSync(f).size
  }));

  const aggregateHash = crypto
    .createHash("sha256")
    .update(manifest.map((m) => `${m.file}:${m.sha256}`).join("\n"))
    .digest("hex");

  return {
    ok: true,
    generatedUtc: new Date().toISOString(),
    product: "ggBI Studio Power BI Custom Visual",
    version: versionLabel,
    regulatoryAlignment: [
      "ICH E9 / E9(R1) Statistical Principles for Clinical Trials",
      "FDA Final Guidance: Computer Software Assurance (CSA, Feb 2026, 21 CFR Part 820)",
      "EMA Notice to Sponsors on Validation & Qualification of Computerised Systems (Oct 2026, Rev.1)",
      "ISPE GAMP 5 (2nd Edition) Risk-Based Supplier Qualification"
    ],
    gamp5Category: "Category 4/5 (Configured/Custom Analytical Visual — Supplier Qualified)",
    aggregateSourceSha256: aggregateHash,
    hashedFileCount: manifest.length,
    manifest
  };
}
