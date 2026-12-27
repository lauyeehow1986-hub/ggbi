/**
 * @ggbi/clinical — CDISC ADaM (ADSL / ADTTE / ADTR / ADRS) Column Auto-Binder.
 * Zero-dependency, CSP-safe, pure TypeScript (ES2022).
 */

export interface CdiscDetectionResult {
  detectedDomain: "ADTTE" | "ADTR_ADRS" | "ADSL" | "UNKNOWN";
  suggestedPreset: string;
  matchedColumns: Record<string, string>;
  cnsrInvertedConventionNote?: string;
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
    const clean = col.includes(".") ? col.split(".").pop()! : col;
    upperMap.set(clean.trim().toUpperCase(), col);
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
