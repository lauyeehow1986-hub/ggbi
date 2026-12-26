import fs from "node:fs";
import path from "node:path";

export interface AuditFinding {
  severity: "CRITICAL" | "HIGH" | "MEDIUM" | "PASS";
  rule: string;
  file: string;
  detail: string;
}

const FORBIDDEN_PATTERNS: Array<{ rule: string; regex: RegExp; severity: "CRITICAL" | "HIGH" }> = [
  { rule: "NO_EVAL", regex: /\beval\s*\(/, severity: "CRITICAL" },
  { rule: "NO_NEW_FUNCTION", regex: /\bnew\s+Function\s*\(/, severity: "CRITICAL" },
  { rule: "NO_FETCH", regex: /\bfetch\s*\(/, severity: "CRITICAL" },
  { rule: "NO_XHR", regex: /\bXMLHttpRequest\b/, severity: "CRITICAL" },
  { rule: "NO_INNER_HTML", regex: /\.innerHTML\s*=/, severity: "HIGH" },
  { rule: "NO_OUTER_HTML", regex: /\.outerHTML\s*=/, severity: "HIGH" },
  { rule: "NO_DOCUMENT_WRITE", regex: /document\.write\s*\(/, severity: "HIGH" },
  { rule: "NO_MATH_RANDOM", regex: /Math\.random\s*\(/, severity: "HIGH" },
  { rule: "NO_WASM", regex: /\bWebAssembly\b/, severity: "CRITICAL" }
];

function stripComments(source: string): string {
  let out = "";
  let i = 0;
  const len = source.length;
  while (i < len) {
    const ch = source[i];
    const next = source[i + 1];
    // Preserve string literals
    if (ch === '"' || ch === "'" || ch === "`") {
      const quote = ch;
      out += ch;
      i++;
      while (i < len) {
        const sc = source[i];
        out += sc;
        if (sc === "\\" && i + 1 < len) {
          i++;
          out += source[i];
        } else if (sc === quote) {
          i++;
          break;
        }
        i++;
      }
      continue;
    }
    // Strip single-line comment
    if (ch === "/" && next === "/") {
      i += 2;
      while (i < len && source[i] !== "\n") {
        out += " ";
        i++;
      }
      continue;
    }
    // Strip block comment
    if (ch === "/" && next === "*") {
      i += 2;
      out += "  ";
      while (i < len && !(source[i] === "*" && source[i + 1] === "/")) {
        out += source[i] === "\n" ? "\n" : " ";
        i++;
      }
      if (i < len) {
        out += "  ";
        i += 2;
      }
      continue;
    }
    out += ch;
    i++;
  }
  return out;
}

function walkTsFiles(dir: string, out: string[] = []): string[] {
  if (!fs.existsSync(dir)) return out;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (["node_modules", "dist", ".tmp", ".git"].includes(entry.name)) continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walkTsFiles(full, out);
    else if (/\.(ts|tsx|js|mjs)$/.test(entry.name)) out.push(full);
  }
  return out;
}

export function auditPowerBiVisualDirectory(targetDir: string) {
  const findings: AuditFinding[] = [];
  const baseDir = process.env.GGBI_WORKSPACE_ROOT || process.cwd();
  const resolved = path.isAbsolute(targetDir)
    ? path.resolve(targetDir)
    : path.resolve(baseDir, targetDir);

  if (!fs.existsSync(resolved)) {
    return {
      passed: false,
      targetDir: resolved,
      findings: [{ severity: "CRITICAL", rule: "DIR_EXISTS", file: resolved, detail: "Target visual directory does not exist." }]
    };
  }

  // Check required certification root files
  for (const reqFile of ["capabilities.json", "pbiviz.json", "package.json", "tsconfig.json"]) {
    if (!fs.existsSync(path.join(resolved, reqFile))) {
      findings.push({ severity: "HIGH", rule: "REQUIRED_FILE", file: reqFile, detail: `Missing required Power BI certification file: ${reqFile}` });
    }
  }

  // Check capabilities.json privileges
  const capPath = path.join(resolved, "capabilities.json");
  if (fs.existsSync(capPath)) {
    try {
      const cap = JSON.parse(fs.readFileSync(capPath, "utf8"));
      if (Array.isArray(cap.privileges) && cap.privileges.length > 0) {
        findings.push({
          severity: "CRITICAL",
          rule: "ZERO_PRIVILEGES",
          file: "capabilities.json",
          detail: `Certified visuals must not declare external privileges; found ${JSON.stringify(cap.privileges)}`
        });
      }
    } catch (e) {
      findings.push({ severity: "CRITICAL", rule: "VALID_JSON", file: "capabilities.json", detail: String(e) });
    }
  }

  // Check package.json for eslint-plugin-powerbi-visuals
  const pkgPath = path.join(resolved, "package.json");
  if (fs.existsSync(pkgPath)) {
    try {
      const pkg = JSON.parse(fs.readFileSync(pkgPath, "utf8"));
      const allDeps = { ...(pkg.dependencies ?? {}), ...(pkg.devDependencies ?? {}) };
      if (!allDeps["eslint-plugin-powerbi-visuals"]) {
        findings.push({
          severity: "HIGH",
          rule: "ESLINT_PBI_PLUGIN",
          file: "package.json",
          detail: "Missing required devDependency: eslint-plugin-powerbi-visuals"
        });
      }
    } catch (e) {
      findings.push({ severity: "CRITICAL", rule: "VALID_JSON", file: "package.json", detail: String(e) });
    }
  }

  // Scan TS/JS sources
  const srcFiles = walkTsFiles(path.join(resolved, "src"));
  let foundRenderingStarted = false;
  let foundRenderingFinished = false;

  for (const file of srcFiles) {
    const content = stripComments(fs.readFileSync(file, "utf8"));
    const rel = path.relative(resolved, file);
    if (content.includes("renderingStarted")) foundRenderingStarted = true;
    if (content.includes("renderingFinished")) foundRenderingFinished = true;

    for (const pat of FORBIDDEN_PATTERNS) {
      if (pat.regex.test(content)) {
        findings.push({
          severity: pat.severity,
          rule: pat.rule,
          file: rel,
          detail: `Forbidden pattern detected matching ${pat.regex.toString()}`
        });
      }
    }
  }

  if (srcFiles.length > 0 && (!foundRenderingStarted || !foundRenderingFinished)) {
    findings.push({
      severity: "HIGH",
      rule: "RENDERING_EVENTS_API",
      file: "src/visual.ts",
      detail: "Certification requires host.eventService.renderingStarted() and renderingFinished() calls."
    });
  }

  const blocking = findings.filter((f) => f.severity === "CRITICAL" || f.severity === "HIGH");
  return {
    passed: blocking.length === 0,
    scannedFiles: srcFiles.length,
    blockingCount: blocking.length,
    findings
  };
}
