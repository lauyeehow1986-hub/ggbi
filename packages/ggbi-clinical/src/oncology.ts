/**
 * @ggbi/clinical — Combined Oncology RECIST Waterfall + Swimmer plot data preparation.
 * Zero-dependency, CSP-safe, pure TypeScript (ES2022).
 */

export type OncologyResponse = "CR" | "PR" | "SD" | "PD" | "NE" | string;
export type OncologyEventGlyph = "cr" | "pr" | "pd" | "death" | "ongoing" | "none";

export interface OncologyInputRow<TSelectionId = unknown> {
  rowIndex: number;
  x?: string | number | Date | null;
  y?: number | null;
  y2?: number | null;
  color?: string | number | null;
  size?: number | null;
  label?: string | null;
  facetCol?: string | null;
  tooltipExtras?: Array<{ displayName: string; value: string }>;
  selectionId: TSelectionId;
}

export interface OncologySubject<TSelectionId = unknown> {
  patientId: string;
  bestPctChange: number;
  response: OncologyResponse;
  duration: number | null;
  eventGlyph: OncologyEventGlyph;
  rowIndex: number;
  selectionId: TSelectionId;
  tooltipExtras: Array<{ displayName: string; value: string }>;
}

export interface OncologyDataset<TSelectionId = unknown> {
  subjects: OncologySubject<TSelectionId>[];
  hasSwimmerData: boolean;
  minPctChange: number;
  maxPctChange: number;
  maxDuration: number;
  responses: string[];
}

const CANONICAL_RESPONSE_ORDER = ["CR", "PR", "SD", "PD", "NE"];

function toTrimmedString(value: string | number | Date | null | undefined): string {
  if (value === null || value === undefined) return "";
  if (value instanceof Date) return value.toISOString();
  return String(value).trim();
}

function normalizeResponse(
  rawColor: string | number | null | undefined,
  bestPctChange: number
): OncologyResponse {
  const raw = toTrimmedString(rawColor);
  if (raw.length > 0) {
    const lower = raw.toLowerCase();
    if (lower === "cr" || lower === "complete response") return "CR";
    if (lower === "pr" || lower === "partial response") return "PR";
    if (lower === "sd" || lower === "stable disease") return "SD";
    if (lower === "pd" || lower === "progressive disease") return "PD";
    if (lower === "ne" || lower === "not evaluable") return "NE";
    return raw;
  }
  if (bestPctChange <= -30) return "PR";
  if (bestPctChange >= 20) return "PD";
  return "SD";
}

function classifyGlyphText(text: string): OncologyEventGlyph | null {
  const lower = text.trim().toLowerCase();
  if (!lower) return null;
  if (/\b(death|dead|expired|deceased)\b/.test(lower)) return "death";
  if (/\b(ongoing|active|censored)\b/.test(lower)) return "ongoing";
  if (/\b(cr|complete response)\b/.test(lower)) return "cr";
  if (/\b(pr|partial response)\b/.test(lower)) return "pr";
  if (/\b(pd|progressive disease|progression)\b/.test(lower)) return "pd";
  return null;
}

function inferEventGlyph(
  tooltipExtras: Array<{ displayName: string; value: string }>,
  facetCol: string | null | undefined,
  response: OncologyResponse
): OncologyEventGlyph {
  for (const extra of tooltipExtras) {
    const key = extra.displayName.toLowerCase();
    if (key.includes("event") || key.includes("status") || key.includes("outcome")) {
      const fromExtra = classifyGlyphText(extra.value);
      if (fromExtra) return fromExtra;
    }
  }
  if (facetCol) {
    const fromFacet = classifyGlyphText(facetCol);
    if (fromFacet) return fromFacet;
  }
  const fromResp = classifyGlyphText(response);
  return fromResp ?? "none";
}

/**
 * Prepare and deterministically sort RECIST Waterfall + Swimmer subject records.
 */
export function prepareOncologyData<TSelectionId = unknown>(
  rows: OncologyInputRow<TSelectionId>[]
): OncologyDataset<TSelectionId> {
  const subjects: OncologySubject<TSelectionId>[] = [];
  let hasSwimmerData = false;
  let minPctChange = Number.POSITIVE_INFINITY;
  let maxPctChange = Number.NEGATIVE_INFINITY;
  let maxDuration = 0;
  const responseSet = new Set<string>();

  for (const row of rows) {
    if (typeof row.y !== "number" || !Number.isFinite(row.y)) {
      continue;
    }
    const bestPctChange = row.y;
    const fromLabel = toTrimmedString(row.label);
    const fromX = toTrimmedString(row.x);
    const patientId = fromLabel || fromX || `Pt-${row.rowIndex + 1}`;
    const response = normalizeResponse(row.color, bestPctChange);
    const duration =
      typeof row.y2 === "number" && Number.isFinite(row.y2) && row.y2 >= 0 ? row.y2 : null;
    const tooltipExtras = row.tooltipExtras ? row.tooltipExtras.map((e) => ({ ...e })) : [];
    const eventGlyph = inferEventGlyph(tooltipExtras, row.facetCol, response);

    if (duration !== null) {
      hasSwimmerData = true;
      if (duration > maxDuration) maxDuration = duration;
    }
    if (bestPctChange < minPctChange) minPctChange = bestPctChange;
    if (bestPctChange > maxPctChange) maxPctChange = bestPctChange;
    responseSet.add(response);

    subjects.push({
      patientId,
      bestPctChange,
      response,
      duration,
      eventGlyph,
      rowIndex: row.rowIndex,
      selectionId: row.selectionId,
      tooltipExtras
    });
  }

  subjects.sort((a, b) => {
    if (a.bestPctChange !== b.bestPctChange) return a.bestPctChange - b.bestPctChange;
    const cmp = a.patientId.localeCompare(b.patientId);
    if (cmp !== 0) return cmp;
    return a.rowIndex - b.rowIndex;
  });

  const responses = Array.from(responseSet).sort((a, b) => {
    const idxA = CANONICAL_RESPONSE_ORDER.indexOf(a);
    const idxB = CANONICAL_RESPONSE_ORDER.indexOf(b);
    if (idxA !== -1 && idxB !== -1) return idxA - idxB;
    if (idxA !== -1) return -1;
    if (idxB !== -1) return 1;
    return a.localeCompare(b);
  });

  return {
    subjects,
    hasSwimmerData,
    minPctChange: subjects.length > 0 ? minPctChange : 0,
    maxPctChange: subjects.length > 0 ? maxPctChange : 0,
    maxDuration,
    responses
  };
}
