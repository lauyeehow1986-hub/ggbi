#!/usr/bin/env python3
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
REQUIRED = [
    "README.md",
    "ARCHITECTURE_PLAN.md",
    "STRATEGY_RECOMMENDATION.md",
    "ROADMAP_NEXT_PHASE_V3.md",
    "MASTER_PROMPT_ANTIGRAVITY_NEON_HIGH.md",
    "MASTER_PROMPT_ANTIGRAVITY_NEON_HIGH_V3.md",
    "antigravity.mcp.json",
    ".agents/rules/ggbi-powerbi-certification-guardrails.md",
    ".agents/skills/ggbi-powerbi-ts-orchestrator/SKILL.md",
    ".agents/skills/ggbi-clinical-biostats-pack/SKILL.md",
    ".agents/skills/ggbi-clinical-biostats-pack/references/clinical-biostats-formulas.md",
    ".agents/skills/ggbi-spc-quality-engine/SKILL.md",
    ".agents/skills/ggbi-spc-quality-engine/references/spc-formulas-and-rules.md",
    ".agents/skills/ggbi-analytics-r-migrator/SKILL.md",
    ".agents/skills/ggbi-analytics-r-migrator/references/pbir-migration-and-licensing.md",
    ".agents/skills/ggbi-repel-benchmark-lab/SKILL.md",
    ".agents/skills/ggbi-pbiviz-certifier/SKILL.md",
    "mcp-server/package.json",
    "mcp-server/src/index.ts",
    "mcp-server/src/tools/clinicalOracle.ts",
    "mcp-server/src/tools/spcOracle.ts",
    "mcp-server/src/tools/pbipScanner.ts",
    "starter-templates/ggbi-visual-skeleton/capabilities.json",
    "starter-templates/ggbi-visual-skeleton/pbiviz.json",
    "starter-templates/ggbi-visual-skeleton/src/core/repelEngine.ts",
    "starter-templates/ggbi-visual-skeleton/src/clinical/clinicalStats.ts",
    "starter-templates/ggbi-visual-skeleton/src/spc/spcEngine.ts",
    "starter-templates/ggbi-visual-skeleton/src/licensing/licensingStub.ts",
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
    print("KIT V3 VERIFICATION FAILED:")
    for e in errors:
        print(" -", e)
    raise SystemExit(1)

print(f"OK: Verified {len(REQUIRED)} required files and all JSON manifests in {ROOT.name}.")
