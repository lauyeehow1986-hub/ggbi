#!/usr/bin/env python3
"""Generate SHA-256 GxP / FDA CSA / EMA GCP Rev.1 traceability manifest for ggBI Studio."""
import hashlib
import json
from datetime import datetime, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
TARGET = ROOT / "visuals" / "ggbi-studio"
OUT = Path(__file__).resolve().parent / "TRACEABILITY_MANIFEST.json"

entries = []
excluded = {"node_modules", ".tmp", "dist"}
for p in sorted(TARGET.rglob("*")):
    if any(part in excluded for part in p.parts):
        continue
    if p.is_file() and p.suffix in {".ts", ".json", ".resjson", ".mjs"}:
        h = hashlib.sha256(p.read_bytes()).hexdigest()
        entries.append({"file": str(p.relative_to(TARGET)), "sha256": h, "bytes": p.stat().st_size})

agg = hashlib.sha256("\n".join(f"{e['file']}:{e['sha256']}" for e in entries).encode("utf-8")).hexdigest()
manifest = {
    "generatedUtc": datetime.now(timezone.utc).isoformat(),
    "product": "ggBI Studio v4",
    "aggregateSourceSha256": agg,
    "fileCount": len(entries),
    "files": entries,
}
OUT.write_text(json.dumps(manifest, indent=2) + "\n", encoding="utf-8")
print(f"Wrote {OUT.name} ({len(entries)} files, aggregate SHA-256: {agg[:16]}...)")
