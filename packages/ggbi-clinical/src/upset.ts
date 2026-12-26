/**
 * @ggbi/clinical — UpSet set-intersection computation (ComplexUpset equivalent).
 * Supports both delimited-string format ("SetA|SetB") and long format (subject + set name).
 * Zero-dependency, CSP-safe, pure TypeScript (ES2022).
 */

export interface UpSetInputRow<TSelectionId = unknown> {
  rowIndex: number;
  x?: string | number | Date | null;
  y?: number | null;
  label?: string | null;
  selectionId: TSelectionId;
}

export interface UpSetSetInfo {
  name: string;
  size: number;
  index: number;
}

export interface UpSetIntersection<TSelectionId = unknown> {
  key: string;
  setNames: string[];
  setIndices: number[];
  degree: number;
  size: number;
  memberIds: string[];
  selectionIds: TSelectionId[];
}

export interface UpSetResult<TSelectionId = unknown> {
  sets: UpSetSetInfo[];
  intersections: UpSetIntersection<TSelectionId>[];
  totalSubjects: number;
}

const DELIMITER_RE = /[|,;]/;

function toTrimmedString(value: string | number | Date | null | undefined): string {
  if (value === null || value === undefined) return "";
  if (value instanceof Date) return value.toISOString();
  return String(value).trim();
}

interface SubjectRecord<TSelectionId> {
  id: string;
  sets: Set<string>;
  selectionIds: Set<TSelectionId>;
  weight: number;
}

/**
 * Compute UpSet set sizes and intersections from delimited or long-format input rows.
 * Aggregates unique selectionIds per intersection for Power BI cross-filtering.
 */
export function computeUpSetIntersections<TSelectionId = unknown>(
  rows: UpSetInputRow<TSelectionId>[],
  options?: { maxSets?: number; maxIntersections?: number }
): UpSetResult<TSelectionId> {
  const maxSets = options?.maxSets ?? 10;
  const maxIntersections = options?.maxIntersections ?? 20;

  if (rows.length === 0) {
    return { sets: [], intersections: [], totalSubjects: 0 };
  }

  let isDelimited = false;
  for (const row of rows) {
    const rawX = toTrimmedString(row.x);
    if (DELIMITER_RE.test(rawX)) {
      isDelimited = true;
      break;
    }
  }

  const subjects = new Map<string, SubjectRecord<TSelectionId>>();

  if (isDelimited) {
    for (const row of rows) {
      const rawX = toTrimmedString(row.x);
      if (!rawX) continue;
      if (typeof row.y === "number" && (!Number.isFinite(row.y) || row.y <= 0)) {
        continue;
      }
      const weight = typeof row.y === "number" && Number.isFinite(row.y) && row.y > 0 ? row.y : 1;
      const setNames = rawX
        .split(DELIMITER_RE)
        .map((s) => s.trim())
        .filter((s) => s.length > 0);
      if (setNames.length === 0) continue;

      const labelStr = toTrimmedString(row.label);
      const subjectId = labelStr || `row-${row.rowIndex}`;

      let rec = subjects.get(subjectId);
      if (!rec) {
        rec = {
          id: subjectId,
          sets: new Set<string>(),
          selectionIds: new Set<TSelectionId>(),
          weight
        };
        subjects.set(subjectId, rec);
      } else if (weight > rec.weight) {
        rec.weight = weight;
      }
      for (const name of setNames) {
        rec.sets.add(name);
      }
      rec.selectionIds.add(row.selectionId);
    }
  } else {
    for (const row of rows) {
      const setName = toTrimmedString(row.x);
      if (!setName) continue;
      const isMember =
        row.y === undefined || row.y === null || (Number.isFinite(row.y) && row.y > 0);
      if (!isMember) continue;

      const labelStr = toTrimmedString(row.label);
      const subjectId = labelStr || `row-${row.rowIndex}`;

      let rec = subjects.get(subjectId);
      if (!rec) {
        rec = {
          id: subjectId,
          sets: new Set<string>(),
          selectionIds: new Set<TSelectionId>(),
          weight: 1
        };
        subjects.set(subjectId, rec);
      }
      rec.sets.add(setName);
      rec.selectionIds.add(row.selectionId);
    }
  }

  if (subjects.size === 0) {
    return { sets: [], intersections: [], totalSubjects: 0 };
  }

  // Count total size per set across all subjects
  const setSizeMap = new Map<string, number>();
  let totalSubjects = 0;
  for (const rec of subjects.values()) {
    if (rec.sets.size === 0) continue;
    totalSubjects += rec.weight;
    for (const name of rec.sets) {
      setSizeMap.set(name, (setSizeMap.get(name) ?? 0) + rec.weight);
    }
  }

  const allSets = Array.from(setSizeMap.entries())
    .sort((a, b) => {
      if (b[1] !== a[1]) return b[1] - a[1];
      return a[0].localeCompare(b[0]);
    })
    .slice(0, Math.max(0, maxSets));

  const setIndexMap = new Map<string, number>();
  const sets: UpSetSetInfo[] = allSets.map(([name, size], index) => {
    setIndexMap.set(name, index);
    return { name, size, index };
  });

  // Group subjects by their intersection across the retained sets
  const intersectionMap = new Map<
    string,
    {
      key: string;
      setNames: string[];
      setIndices: number[];
      size: number;
      memberIds: string[];
      selectionIds: Set<TSelectionId>;
    }
  >();

  for (const rec of subjects.values()) {
    const active: Array<{ name: string; index: number }> = [];
    for (const name of rec.sets) {
      const idx = setIndexMap.get(name);
      if (idx !== undefined) {
        active.push({ name, index: idx });
      }
    }
    if (active.length === 0) continue;
    active.sort((a, b) => a.index - b.index);
    const key = active
      .map((a) => a.name)
      .sort((a, b) => a.localeCompare(b))
      .join("|");

    let inter = intersectionMap.get(key);
    if (!inter) {
      inter = {
        key,
        setNames: active.map((a) => a.name),
        setIndices: active.map((a) => a.index),
        size: 0,
        memberIds: [],
        selectionIds: new Set<TSelectionId>()
      };
      intersectionMap.set(key, inter);
    }
    inter.size += rec.weight;
    inter.memberIds.push(rec.id);
    for (const sid of rec.selectionIds) {
      inter.selectionIds.add(sid);
    }
  }

  const intersections: UpSetIntersection<TSelectionId>[] = Array.from(intersectionMap.values())
    .map((inter) => ({
      key: inter.key,
      setNames: inter.setNames,
      setIndices: inter.setIndices,
      degree: inter.setNames.length,
      size: inter.size,
      memberIds: inter.memberIds.sort((a, b) => a.localeCompare(b)),
      selectionIds: Array.from(inter.selectionIds)
    }))
    .sort((a, b) => {
      if (b.size !== a.size) return b.size - a.size;
      if (a.degree !== b.degree) return a.degree - b.degree;
      return a.key.localeCompare(b.key);
    })
    .slice(0, Math.max(0, maxIntersections));

  return {
    sets,
    intersections,
    totalSubjects
  };
}
