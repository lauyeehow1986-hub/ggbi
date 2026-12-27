/**
 * @ggbi/clinical — CDISC ADaM (ADSL / ADTTE / ADTR / ADRS) & ARD (cards / cardx)
 * Column Auto-Binder & Pure-TS ARD Pivot Helper.
 * Zero-dependency, CSP-safe, pure TypeScript (ES2022).
 */

export interface CdiscDetectionResult {
  detectedDomain: "ADTTE" | "ADTR_ADRS" | "ADSL" | "ARD" | "UNKNOWN";
  suggestedPreset: string;
  matchedColumns: Record<string, string>;
  cnsrInvertedConventionNote?: string;
}

export interface CdiscArdInputRow {
  context?: string;
  variable?: string;
  variableLevel?: string;
  group1?: string;
  group1Level?: string;
  statName: string;
  stat: number | string | null | undefined;
}

export interface CdiscArdPivotedRow {
  key: string;
  context?: string;
  variable?: string;
  variableLevel?: string;
  group1?: string;
  group1Level?: string;
  stats: Record<string, number | string>;
  estimate?: number;
  ciLower?: number;
  ciUpper?: number;
  pValue?: number;
}

const ARD_ESTIMATE_KEYS = ["estimate", "est", "mean", "median", "diff", "hr", "or", "rr"];
const ARD_CI_LOW_KEYS = ["conf.low", "ci_low", "ci_lower", "lcl", "lower"];
const ARD_CI_HIGH_KEYS = ["conf.high", "ci_high", "ci_upper", "ucl", "upper"];
const ARD_P_KEYS = ["p.value", "pvalue", "p_value", "p.adj", "padj", "q.value"];

function pickNumericStat(stats: Record<string, number | string>, keys: string[]): number | undefined {
  for (const key of keys) {
    const val = stats[key];
    if (typeof val === "number" && Number.isFinite(val)) return val;
  }
  return undefined;
}

/**
 * Pivot long-format CDISC Analysis Results Data (ARD / cards / cardx) rows
 * into wide rows keyed by (context, variable, variableLevel, group1, group1Level)
 * with normalized estimate, CI bounds, and p-value shortcuts when present.
 */
export function pivotCdiscArdRows(rows: CdiscArdInputRow[]): CdiscArdPivotedRow[] {
  const byKey = new Map<string, CdiscArdPivotedRow>();

  for (const row of rows) {
    const statName = String(row.statName ?? "").trim().toLowerCase();
    if (!statName) continue;

    const key = JSON.stringify([
      row.context ?? "",
      row.variable ?? "",
      row.variableLevel ?? "",
      row.group1 ?? "",
      row.group1Level ?? ""
    ]);

    let entry = byKey.get(key);
    if (!entry) {
      entry = {
        key,
        context: row.context,
        variable: row.variable,
        variableLevel: row.variableLevel,
        group1: row.group1,
        group1Level: row.group1Level,
        stats: {}
      };
      byKey.set(key, entry);
    }

    if (row.stat === null || row.stat === undefined || row.stat === "") continue;
    const asNum = typeof row.stat === "number" ? row.stat : Number(row.stat);
    entry.stats[statName] = Number.isFinite(asNum) ? asNum : String(row.stat);
  }

  const out: CdiscArdPivotedRow[] = [];
  for (const entry of byKey.values()) {
    const estimate = pickNumericStat(entry.stats, ARD_ESTIMATE_KEYS);
    const ciLower = pickNumericStat(entry.stats, ARD_CI_LOW_KEYS);
    const ciUpper = pickNumericStat(entry.stats, ARD_CI_HIGH_KEYS);
    const pValue = pickNumericStat(entry.stats, ARD_P_KEYS);
    if (estimate !== undefined) entry.estimate = estimate;
    if (ciLower !== undefined) entry.ciLower = ciLower;
    if (ciUpper !== undefined) entry.ciUpper = ciUpper;
    if (pValue !== undefined) entry.pValue = pValue;
    out.push(entry);
  }

  return out;
}

/**
 * Inverts a CDISC ADTTE censoring indicator (CNSR) into a standard survival event flag.
 * Per CDISC ADaM conventions: CNSR = 0 denotes an Event (returns 1);
 * CNSR != 0 (typically 1) denotes Censored (returns 0).
 */
export function invertCnsrToEvent(cnsr: number): 0 | 1 {
  return cnsr === 0 ? 1 : 0;
}

export function detectCdiscAdamColumns(columnNames: string[]): CdiscDetectionResult {
  const upperMap = new Map<string, string>();
  for (const col of columnNames) {
    const trimmed = col.trim();
    const parts = trimmed.split(".");
    // Full name first, then table-prefix-stripped (preserves dotted names like ARD.CONF.LOW),
    // then leaf segment if not already registered.
    upperMap.set(trimmed.toUpperCase(), col);
    if (parts.length >= 2) {
      const withoutPrefix = parts.slice(1).join(".").trim().toUpperCase();
      if (!upperMap.has(withoutPrefix)) upperMap.set(withoutPrefix, col);
      const leaf = parts[parts.length - 1].trim().toUpperCase();
      if (!upperMap.has(leaf)) upperMap.set(leaf, col);
    }
  }

  const has = (k: string): boolean => upperMap.has(k);
  const get = (k: string): string => upperMap.get(k)!;

  if (has("AVAL") && has("CNSR")) {
    const matched: Record<string, string> = { x: get("AVAL"), y2: get("CNSR") };
    if (has("TRT01A")) matched.color = get("TRT01A");
    else if (has("TRTA")) matched.color = get("TRTA");
    if (has("PARAMCD")) matched.facetRow = get("PARAMCD");
    return {
      detectedDomain: "ADTTE",
      suggestedPreset: "kaplan_meier",
      matchedColumns: matched,
      cnsrInvertedConventionNote:
        "CDISC ADTTE uses CNSR = 0 for Event and CNSR = 1 for Censored; invert CNSR before Kaplan-Meier / RMST computation."
    };
  }

  if (has("PCHG") && (has("USUBJID") || has("SUBJID"))) {
    const matched: Record<string, string> = {
      x: has("USUBJID") ? get("USUBJID") : get("SUBJID"),
      y: get("PCHG")
    };
    if (has("AVALC")) matched.color = get("AVALC");
    if (has("TRTDURD")) matched.y2 = get("TRTDURD");
    return {
      detectedDomain: "ADTR_ADRS",
      suggestedPreset: "oncology_waterfall_swimmer",
      matchedColumns: matched
    };
  }

  if (
    has("STAT_NAME") &&
    has("STAT") &&
    (has("VARIABLE") || has("GROUP1") || has("CONTEXT"))
  ) {
    const matched: Record<string, string> = {
      y: get("STAT"),
      label: get("STAT_NAME")
    };
    if (has("VARIABLE")) matched.x = get("VARIABLE");
    else if (has("GROUP1")) matched.x = get("GROUP1");
    else if (has("CONTEXT")) matched.x = get("CONTEXT");

    if (has("GROUP1_LEVEL")) matched.color = get("GROUP1_LEVEL");
    else if (has("GROUP1")) matched.color = get("GROUP1");
    else if (has("VARIABLE_LEVEL")) matched.color = get("VARIABLE_LEVEL");

    if (has("CONTEXT")) matched.facetRow = get("CONTEXT");

    const hasCiLike = has("CONF.LOW") || has("CONF_LOW") || has("CI_LOWER") || has("LCL");
    const hasEstimateLike = has("ESTIMATE") || has("HR") || has("OR");
    const suggestedPreset = hasCiLike || hasEstimateLike ? "forest_plot" : "scatter_repel";

    return {
      detectedDomain: "ARD",
      suggestedPreset,
      matchedColumns: matched
    };
  }

  if (has("USUBJID") && (has("TRT01A") || has("TRT01P"))) {
    return {
      detectedDomain: "ADSL",
      suggestedPreset: "significance_brackets",
      matchedColumns: {
        label: get("USUBJID"),
        color: has("TRT01A") ? get("TRT01A") : get("TRT01P")
      }
    };
  }

  return { detectedDomain: "UNKNOWN", suggestedPreset: "scatter_repel", matchedColumns: {} };
}
