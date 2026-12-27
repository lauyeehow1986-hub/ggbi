#!/usr/bin/env python3
import json
import py_compile
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
REQUIRED = [
    "README.md",
    "ARCHITECTURE_PLAN.md",
    "STRATEGY_RECOMMENDATION.md",
    "ROADMAP_NEXT_PHASE_V3.md",
    "ROADMAP_V4_ENTERPRISE_REGULATED.md",
    "MASTER_PROMPT_ANTIGRAVITY_NEON_HIGH_V4.md",
    "antigravity.mcp.json",
    ".agents/rules/ggbi-powerbi-certification-guardrails.md",
    ".agents/skills/ggbi-powerbi-ts-orchestrator/SKILL.md",
    ".agents/skills/ggbi-clinical-biostats-pack/SKILL.md",
    ".agents/skills/ggbi-clinical-v4-regulatory/SKILL.md",
    ".agents/skills/ggbi-clinical-v4-regulatory/references/competing-risks-dca-4pl-formulas.md",
    ".agents/skills/ggbi-spc-quality-engine/SKILL.md",
    ".agents/skills/ggbi-manufacturing-capability-mspc-msa/SKILL.md",
    ".agents/skills/ggbi-manufacturing-capability-mspc-msa/references/capability-mspc-gage-rr-formulas.md",
    ".agents/skills/ggbi-analytics-r-migrator/SKILL.md",
    ".agents/skills/ggbi-fabric-enterprise-hardening/SKILL.md",
    ".agents/skills/ggbi-fabric-enterprise-hardening/references/fabric-sempy-translytical-wcag.md",
    ".agents/skills/ggbi-repel-benchmark-lab/SKILL.md",
    ".agents/skills/ggbi-pbiviz-certifier/SKILL.md",
    "mcp-server/package.json",
    "mcp-server/src/index.ts",
    "mcp-server/src/tools/clinicalV4Oracle.ts",
    "mcp-server/src/tools/capabilityOracle.ts",
    "mcp-server/src/tools/mspcOracle.ts",
    "mcp-server/src/tools/gageRrOracle.ts",
    "mcp-server/src/tools/gxpValidator.ts",
    "starter-templates/ggbi-visual-skeleton/capabilities.json",
    "starter-templates/ggbi-visual-skeleton/src/clinical/clinicalV4Stats.ts",
    "starter-templates/ggbi-visual-skeleton/src/clinical/cdiscAdamMapper.ts",
    "starter-templates/ggbi-visual-skeleton/src/spc/capabilityEngine.ts",
    "starter-templates/ggbi-visual-skeleton/src/spc/mspcEngine.ts",
    "starter-templates/ggbi-visual-skeleton/src/spc/gageRrEngine.ts",
    "starter-templates/ggbi-visual-skeleton/stringResources/en-US/resources.resjson",
    "starter-templates/ggbi-visual-skeleton/stringResources/de-DE/resources.resjson",
    "starter-templates/ggbi-visual-skeleton/tests/visual-regression.spec.ts",
    "gxp-csa-dossier/QUALIFICATION_AND_VALIDATION_TEMPLATE.md",
    "gxp-csa-dossier/generate_traceability_manifest.py",
    "gxp-csa-dossier/TRACEABILITY_MANIFEST.json",
    "fabric-companions/sempy_upstream_model_template.py",
    "fabric-companions/translytical_spc_writeback_udf.py",
    "fabric-companions/ggbi_adsl_adtte_measures.tmdl",
    "sample-fixtures/sample-pbip-report/RetiringRDemo.Report/definition/pages/PageClinical01/page.json",
]

errors = []
for rel in REQUIRED:
    p = ROOT / rel
    if not p.exists():
        errors.append(f"MISSING: {rel}")
    elif p.suffix in {".json", ".resjson"}:
        try:
            json.loads(p.read_text(encoding="utf-8"))
        except Exception as exc:
            errors.append(f"INVALID JSON ({rel}): {exc}")
    elif p.suffix == ".py":
        try:
            py_compile.compile(str(p), doraise=True)
        except Exception as exc:
            errors.append(f"PYTHON SYNTAX ERROR ({rel}): {exc}")

if errors:
    print("KIT V4 VERIFICATION FAILED:")
    for e in errors:
        print(" -", e)
    raise SystemExit(1)

print(f"OK: Verified {len(REQUIRED)} required paths, all JSON/resjson manifests, and all Python companion scripts in {ROOT.name}.")
