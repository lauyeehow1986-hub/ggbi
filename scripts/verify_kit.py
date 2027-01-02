#!/usr/bin/env python3
import json
import py_compile
import struct
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
REQUIRED = [
    "README.md",
    "ARCHITECTURE_PLAN.md",
    "STRATEGY_RECOMMENDATION.md",
    "ROADMAP_NEXT_PHASE_V3.md",
    "ROADMAP_V4_ENTERPRISE_REGULATED.md",
    "ROADMAP_V5_BUILD_TO_SHIP.md",
    "MASTER_PROMPT_ANTIGRAVITY_NEON_HIGH_V4.md",
    "MASTER_PROMPT_ANTIGRAVITY_NEON_HIGH_V5.md",
    "antigravity.mcp.json",
    "ci/coverage-threshold.json",
    "tests/golden-r-parity/generate_cran_golden_fixtures.R",
    "tests/golden-r-parity/cran_golden_fixtures.json",
    "scripts/smoke-test-mcp.mjs",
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
    ".agents/skills/ggbi-v5-build-to-ship/SKILL.md",
    ".agents/skills/ggbi-v5-build-to-ship/references/cran-golden-parity-and-ci.md",
    "mcp-server/package.json",
    "mcp-server/src/index.ts",
    "mcp-server/src/tools/clinicalV4Oracle.ts",
    "mcp-server/src/tools/capabilityOracle.ts",
    "mcp-server/src/tools/mspcOracle.ts",
    "mcp-server/src/tools/gageRrOracle.ts",
    "mcp-server/src/tools/gxpValidator.ts",
    "mcp-server/src/tools/v5IntegrityChecker.ts",
    "visuals/ggbi-studio/capabilities.json",
    "visuals/ggbi-studio/assets/icon.png",
    "starter-templates/ggbi-visual-skeleton/capabilities.json",
    "starter-templates/ggbi-visual-skeleton/assets/icon.png",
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

# Verify 20x20 PNG icon dimensions on both visual & starter skeleton
for icon_rel in [
    "visuals/ggbi-studio/assets/icon.png",
    "starter-templates/ggbi-visual-skeleton/assets/icon.png",
]:
    icon_path = ROOT / icon_rel
    if icon_path.exists():
        raw = icon_path.read_bytes()
        if len(raw) < 24 or raw[:8] != b"\x89PNG\r\n\x1a\n" or raw[12:16] != b"IHDR":
            errors.append(f"INVALID PNG HEADER: {icon_rel}")
        else:
            w, h = struct.unpack(">II", raw[16:24])
            if (w, h) != (20, 20):
                errors.append(f"ICON SIZE MISMATCH ({icon_rel}): expected 20x20, got {w}x{h}")

# Verify preset count in both capabilities.json manifests (studio=84, starter skeleton=26)
for cap_rel, expected_presets in [
    ("visuals/ggbi-studio/capabilities.json", 84),
    ("starter-templates/ggbi-visual-skeleton/capabilities.json", 26),
]:
    cap_path = ROOT / cap_rel
    if cap_path.exists():
        cap = json.loads(cap_path.read_text(encoding="utf-8"))
        enum_vals = (
            cap.get("objects", {})
            .get("chartConfig", {})
            .get("properties", {})
            .get("preset", {})
            .get("type", {})
            .get("enumeration", [])
        )
        if len(enum_vals) != expected_presets:
            errors.append(
                f"PRESET COUNT MISMATCH ({cap_rel}): expected {expected_presets}, got {len(enum_vals)}"
            )

# Verify zero ./clinicalOracle imports inside visual source trees
for src_rel in ["visuals/ggbi-studio/src", "starter-templates/ggbi-visual-skeleton/src"]:
    src_dir = ROOT / src_rel
    if src_dir.exists():
        for ts_file in src_dir.rglob("*.ts"):
            txt = ts_file.read_text(encoding="utf-8", errors="replace")
            if "./clinicalOracle" in txt:
                errors.append(f"FORBIDDEN ./clinicalOracle IMPORT: {ts_file.relative_to(ROOT)}")

if errors:
    print("KIT V5 VERIFICATION FAILED:")
    for e in errors:
        print(" -", e)
    raise SystemExit(1)

print(f"OK: Verified {len(REQUIRED)} required paths, 10 skills, 20x20 PNG icons, 84-preset studio / 26-preset skeleton sync, JSON/resjson manifests, and Python companion scripts in {ROOT.name}.")
