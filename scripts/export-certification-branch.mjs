#!/usr/bin/env node
/**
 * Export a standalone single-visual snapshot of `ggBI Studio` suitable for
 * a Microsoft AppSource `certification` branch (lowercase).
 *
 * Vendors @ggbi/core, @ggbi/repel, and @ggbi/stats source trees under
 * `src/vendor/` and rewrites workspace imports so the exported folder has
 * zero monorepo dependencies, zero node_modules/.tmp/dist, and passes
 * `pbiviz package --certification-audit` cleanly on its own.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, "..");

const args = process.argv.slice(2);
function getArg(flag, fallback) {
  const idx = args.indexOf(flag);
  return idx >= 0 && args[idx + 1] ? args[idx + 1] : fallback;
}
const wantGitHelp = args.includes("--git-branch");
const preserveNodeModules = args.includes("--preserve-node-modules");
const outDir = path.resolve(REPO_ROOT, getArg("--out", ".tmp/certification-export"));

const visualSrc = path.join(REPO_ROOT, "visuals", "ggbi-studio");
const vendorMap = [
  { pkg: "@ggbi/core", srcDir: path.join(REPO_ROOT, "packages", "ggbi-core", "src"), targetRel: "src/vendor/ggbi-core" },
  { pkg: "@ggbi/repel", srcDir: path.join(REPO_ROOT, "packages", "ggbi-repel", "src"), targetRel: "src/vendor/ggbi-repel" },
  { pkg: "@ggbi/stats", srcDir: path.join(REPO_ROOT, "packages", "ggbi-stats", "src"), targetRel: "src/vendor/ggbi-stats" },
  { pkg: "@ggbi/clinical", srcDir: path.join(REPO_ROOT, "packages", "ggbi-clinical", "src"), targetRel: "src/vendor/ggbi-clinical" },
  { pkg: "@ggbi/spc", srcDir: path.join(REPO_ROOT, "packages", "ggbi-spc", "src"), targetRel: "src/vendor/ggbi-spc" },
  { pkg: "@ggbi/analytics", srcDir: path.join(REPO_ROOT, "packages", "ggbi-analytics", "src"), targetRel: "src/vendor/ggbi-analytics" },
  { pkg: "@ggbi/finance", srcDir: path.join(REPO_ROOT, "packages", "ggbi-finance", "src"), targetRel: "src/vendor/ggbi-finance" },
  { pkg: "@ggbi/omics", srcDir: path.join(REPO_ROOT, "packages", "ggbi-omics", "src"), targetRel: "src/vendor/ggbi-omics" },
  { pkg: "@ggbi/reliability", srcDir: path.join(REPO_ROOT, "packages", "ggbi-reliability", "src"), targetRel: "src/vendor/ggbi-reliability" },
  { pkg: "@ggbi/network", srcDir: path.join(REPO_ROOT, "packages", "ggbi-network", "src"), targetRel: "src/vendor/ggbi-network" },
  { pkg: "@ggbi/mlops", srcDir: path.join(REPO_ROOT, "packages", "ggbi-mlops", "src"), targetRel: "src/vendor/ggbi-mlops" },
  { pkg: "@ggbi/survey-econ", srcDir: path.join(REPO_ROOT, "packages", "ggbi-survey-econ", "src"), targetRel: "src/vendor/ggbi-survey-econ" },
  { pkg: "@ggbi/esg-ops", srcDir: path.join(REPO_ROOT, "packages", "ggbi-esg-ops", "src"), targetRel: "src/vendor/ggbi-esg-ops" }
];

const EXCLUDED_DIRS = new Set(["node_modules", ".tmp", "dist", ".git", ".vscode"]);

function copyRecursive(src, dst) {
  if (!fs.existsSync(src)) return;
  const stat = fs.statSync(src);
  if (stat.isDirectory()) {
    fs.mkdirSync(dst, { recursive: true });
    for (const entry of fs.readdirSync(src, { withFileTypes: true })) {
      if (EXCLUDED_DIRS.has(entry.name)) continue;
      copyRecursive(path.join(src, entry.name), path.join(dst, entry.name));
    }
  } else {
    fs.mkdirSync(path.dirname(dst), { recursive: true });
    fs.copyFileSync(src, dst);
  }
}

function toPosixRelative(fromFile, toFile) {
  let rel = path.relative(path.dirname(fromFile), toFile).replace(/\\/g, "/");
  if (!rel.startsWith(".")) rel = "./" + rel;
  return rel;
}

function rewriteImportsInDir(dir, isVendorDir = false) {
  if (!fs.existsSync(dir)) return;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      rewriteImportsInDir(full, isVendorDir);
      continue;
    }
    if (!/\.(ts|tsx|js|mjs)$/.test(entry.name)) continue;

    let content = fs.readFileSync(full, "utf8");
    const original = content;

    // Rewrite @ggbi/* imports to vendored relative paths
    for (const v of vendorMap) {
      const targetIndex = path.join(outDir, v.targetRel, "index");
      const rel = toPosixRelative(full, targetIndex);
      const rx = new RegExp(`(["'])${v.pkg.replace("/", "\\/")}\\1`, "g");
      content = content.replace(rx, `$1${rel}$1`);
    }

    // Strip `.js` suffix from relative imports inside vendored TS for tsconfig moduleResolution: "node"
    if (isVendorDir) {
      content = content.replace(/(from\s+["']\.[^"']+)\.js(["'])/g, "$1$2");
      content = content.replace(/(export\s+(?:\*|\{[^}]*\})\s+from\s+["']\.[^"']+)\.js(["'])/g, "$1$2");
    }

    if (content !== original) {
      fs.writeFileSync(full, content, "utf8");
    }
  }
}

// 1. Clean output dir (optionally preserve node_modules/package-lock.json for fast re-export)
if (fs.existsSync(outDir)) {
  if (preserveNodeModules) {
    for (const entry of fs.readdirSync(outDir)) {
      if (entry === "node_modules" || entry === "package-lock.json") continue;
      fs.rmSync(path.join(outDir, entry), { recursive: true, force: true });
    }
  } else {
    fs.rmSync(outDir, { recursive: true, force: true });
  }
}
fs.mkdirSync(outDir, { recursive: true });

// 2. Copy single-visual files & directories
for (const file of ["capabilities.json", "pbiviz.json", "tsconfig.json", "eslint.config.mjs"]) {
  const src = path.join(visualSrc, file);
  if (fs.existsSync(src)) fs.copyFileSync(src, path.join(outDir, file));
}
for (const dir of ["assets", "style", "src", "tests", "stringResources"]) {
  copyRecursive(path.join(visualSrc, dir), path.join(outDir, dir));
}

// 3. Vendor @ggbi/* source trees into src/vendor/
for (const v of vendorMap) {
  copyRecursive(v.srcDir, path.join(outDir, v.targetRel));
}

// 4. Rewrite workspace imports to relative vendor paths
rewriteImportsInDir(path.join(outDir, "src"), false);
rewriteImportsInDir(path.join(outDir, "tests"), false);
for (const v of vendorMap) {
  rewriteImportsInDir(path.join(outDir, v.targetRel), true);
}

// 5. Generate standalone package.json (no workspace "*" deps)
const rootPkg = JSON.parse(fs.readFileSync(path.join(REPO_ROOT, "package.json"), "utf8"));
const visualPkg = JSON.parse(fs.readFileSync(path.join(visualSrc, "package.json"), "utf8"));
const standaloneDeps = {};
for (const [k, v] of Object.entries(visualPkg.dependencies ?? {})) {
  if (k.startsWith("@ggbi/")) continue;
  standaloneDeps[k] = v;
}
standaloneDeps["ml-hclust"] = "^4.0.0";
standaloneDeps["simple-statistics"] = "^8.0.1";

const standalonePkg = {
  name: visualPkg.name,
  version: visualPkg.version,
  description: visualPkg.description,
  scripts: {
    ...visualPkg.scripts,
    test: "vitest run"
  },
  dependencies: standaloneDeps,
  devDependencies: {
    ...visualPkg.devDependencies,
    jsdom: rootPkg.devDependencies?.jsdom ?? "^29.1.1",
    vitest: rootPkg.devDependencies?.vitest ?? "^4.1.12"
  },
  overrides: rootPkg.overrides ?? {
    uuid: "^11.1.1",
    "websocket-driver": "^0.8.3"
  }
};
fs.writeFileSync(path.join(outDir, "package.json"), JSON.stringify(standalonePkg, null, 2) + "\n", "utf8");

// 6. Write standalone .gitignore & copy CERTIFICATION_REPORT.md if present
fs.writeFileSync(
  path.join(outDir, ".gitignore"),
  "node_modules/\n.tmp/\ndist/\n*.pbiviz\n.DS_Store\nThumbs.db\n",
  "utf8"
);
const certReport = path.join(REPO_ROOT, "CERTIFICATION_REPORT.md");
if (fs.existsSync(certReport)) {
  fs.copyFileSync(certReport, path.join(outDir, "CERTIFICATION_REPORT.md"));
}

// 7. Write standalone vitest.config.mjs (zero workspace aliases needed)
fs.writeFileSync(
  path.join(outDir, "vitest.config.mjs"),
  `import { defineConfig } from "vitest/config";\nexport default defineConfig({ test: { include: ["tests/**/*.test.ts"] } });\n`,
  "utf8"
);

// 8. Ensure exported tsconfig resolves ml-hclust v4 types under moduleResolution: "node"
const exportedTsconfigPath = path.join(outDir, "tsconfig.json");
const exportedTsconfig = JSON.parse(fs.readFileSync(exportedTsconfigPath, "utf8"));
exportedTsconfig.compilerOptions = {
  ...exportedTsconfig.compilerOptions,
  skipLibCheck: true,
  baseUrl: ".",
  paths: {
    "ml-hclust": ["./node_modules/ml-hclust/lib/index.d.ts"]
  }
};
fs.writeFileSync(exportedTsconfigPath, JSON.stringify(exportedTsconfig, null, 2) + "\n", "utf8");

console.log(`Exported standalone single-visual certification snapshot to: ${outDir}`);
if (wantGitHelp) {
  console.log([
    "",
    "To publish this snapshot to a clean orphan `certification` branch (Microsoft Partner Center rule):",
    `  cd "${outDir}"`,
    "  git init",
    "  git checkout -b certification",
    "  npm install",
    "  npm run lint",
    "  npm audit --audit-level=moderate",
    "  npm run package:audit",
    "  git add .gitignore package.json package-lock.json capabilities.json pbiviz.json tsconfig.json eslint.config.mjs vitest.config.mjs CERTIFICATION_REPORT.md assets style src tests stringResources",
    '  git commit -m "chore: single-visual ggBI Studio certification snapshot"'
  ].join("\n"));
}
