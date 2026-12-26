#!/usr/bin/env python3
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
REQUIRED = [
    "README.md",
    "ARCHITECTURE_PLAN.md",
    "MASTER_PROMPT_ANTIGRAVITY_NEON_HIGH.md",
    "antigravity.mcp.json",
    ".agents/rules/ggbi-powerbi-certification-guardrails.md",
    ".agents/skills/ggbi-powerbi-ts-orchestrator/SKILL.md",
    ".agents/skills/ggbi-repel-benchmark-lab/SKILL.md",
    ".agents/skills/ggbi-pbiviz-certifier/SKILL.md",
    "mcp-server/package.json",
    "mcp-server/src/index.ts",
    "starter-templates/ggbi-visual-skeleton/capabilities.json",
    "starter-templates/ggbi-visual-skeleton/pbiviz.json",
    "starter-templates/ggbi-visual-skeleton/src/core/repelEngine.ts",
]

errors = []
for rel in REQUIRED:
    p = ROOT / rel
    if not p.exists():
        errors.append(f"MISSING: {rel}")
    elif p.suffix == ".json":
        try:
            json.loads(p.read_text(encoding="utf-8"))
        except Exception as exc:
            errors.append(f"INVALID JSON ({rel}): {exc}")

if errors:
    print("KIT VERIFICATION FAILED:")
    for e in errors:
        print(" -", e)
    raise SystemExit(1)

print(f"OK: Verified {len(REQUIRED)} required files and all JSON manifests in {ROOT.name}.")
