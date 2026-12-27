"""
Workstream C — Power BI Translytical Task Flow User Data Function (UDF) Skeleton.
Allows report users clicking an SPC violation or clinical outlier in ggBI Studio
to log a root-cause annotation or phase-rebase approval directly into Fabric SQL.
"""
from datetime import datetime, timezone


def log_spc_root_cause_annotation(
    metric_id: str,
    observation_date: str,
    rule_violated: str,
    root_cause_note: str,
    reviewer_upn: str,
    approve_phase_rebase: bool = False,
) -> dict:
    """Validated write-back payload handler for Fabric User Data Functions."""
    if not metric_id.strip() or not root_cause_note.strip():
        raise ValueError("metric_id and root_cause_note are required.")

    record = {
        "metric_id": metric_id.strip(),
        "observation_date": observation_date.strip(),
        "rule_violated": rule_violated.strip(),
        "root_cause_note": root_cause_note.strip()[:500],
        "reviewer_upn": reviewer_upn.strip(),
        "approve_phase_rebase": bool(approve_phase_rebase),
        "logged_utc": datetime.now(timezone.utc).isoformat(),
    }
    # In Microsoft Fabric UDF, execute parameterized INSERT into Fabric SQL Database / Warehouse here.
    return {"status": "RECORDED", "record": record}
