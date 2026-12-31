/**
 * FDA eDISH / Hy's Law Hepatotoxicity Plot (Drug-Induced Liver Injury) engine.
 * Maps peak ALT/ULN (X, log10) vs peak Total Bilirubin/ULN (Y, log10) against
 * FDA thresholds: ALT >= 3x ULN, TBL >= 2x ULN.
 */

export type EdishQuadrant = "normal" | "temples_corollary" | "cholestasis" | "hys_law";

export interface EdishInputRow {
  altUln: number;
  tblUln: number;
  arm?: string;
  subjectId?: string;
  rowIndex?: number;
}

export interface EdishPoint {
  altUln: number;
  tblUln: number;
  arm: string;
  subjectId: string;
  quadrant: EdishQuadrant;
  rowIndex: number;
}

export interface EdishCounts {
  normal: number;
  temples_corollary: number;
  cholestasis: number;
  hys_law: number;
}

export interface EdishResult {
  points: EdishPoint[];
  counts: EdishCounts;
  armCounts: Record<string, EdishCounts>;
  hysLawPct: number;
  minAlt: number;
  maxAlt: number;
  minTbl: number;
  maxTbl: number;
}

export function classifyEdishQuadrant(altUln: number, tblUln: number): EdishQuadrant {
  if (altUln >= 3 && tblUln >= 2) return "hys_law";
  if (altUln >= 3 && tblUln < 2) return "temples_corollary";
  if (altUln < 3 && tblUln >= 2) return "cholestasis";
  return "normal";
}

export function computeEdishHysLaw(rows: readonly EdishInputRow[]): EdishResult | null {
  const valid = rows.filter(
    (r) =>
      Number.isFinite(r.altUln) &&
      r.altUln > 0 &&
      Number.isFinite(r.tblUln) &&
      r.tblUln > 0
  );
  if (valid.length === 0) {
    return null;
  }

  const counts: EdishCounts = {
    normal: 0,
    temples_corollary: 0,
    cholestasis: 0,
    hys_law: 0
  };
  const armCounts: Record<string, EdishCounts> = {};
  let minAlt = Infinity;
  let maxAlt = -Infinity;
  let minTbl = Infinity;
  let maxTbl = -Infinity;

  const points: EdishPoint[] = valid.map((r, i) => {
    const q = classifyEdishQuadrant(r.altUln, r.tblUln);
    const arm = (r.arm ?? "All").trim() || "All";
    counts[q] += 1;
    if (!armCounts[arm]) {
      armCounts[arm] = { normal: 0, temples_corollary: 0, cholestasis: 0, hys_law: 0 };
    }
    armCounts[arm][q] += 1;
    if (r.altUln < minAlt) minAlt = r.altUln;
    if (r.altUln > maxAlt) maxAlt = r.altUln;
    if (r.tblUln < minTbl) minTbl = r.tblUln;
    if (r.tblUln > maxTbl) maxTbl = r.tblUln;
    return {
      altUln: r.altUln,
      tblUln: r.tblUln,
      arm,
      subjectId: (r.subjectId ?? `SUBJ-${i + 1}`).trim() || `SUBJ-${i + 1}`,
      quadrant: q,
      rowIndex: r.rowIndex ?? i
    };
  });

  return {
    points,
    counts,
    armCounts,
    hysLawPct: (counts.hys_law / points.length) * 100,
    minAlt,
    maxAlt,
    minTbl,
    maxTbl
  };
}
