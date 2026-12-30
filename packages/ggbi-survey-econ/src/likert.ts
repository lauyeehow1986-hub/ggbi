/**
 * Diverging Stacked Likert Scale engine (3-, 5-, or 7-point).
 * Supports raw respondent rows or pre-aggregated counts.
 * Zero network, zero DOM, zero Math.random().
 */

export interface LikertInputRow {
  item: string;
  response: string | number;
  weight?: number | null;
}

export interface LikertOptions {
  neutralSplit?: boolean;
  sortByNet?: boolean;
  scaleLevels?: readonly string[];
}

export interface LikertSegment {
  levelIndex: number;
  label: string;
  count: number;
  pct: number;
  x0: number; // diverging percent coordinate (centered at 0)
  x1: number;
  polarity: "negative" | "neutral" | "positive";
}

export interface LikertItemSummary {
  item: string;
  total: number;
  negativePct: number;
  neutralPct: number;
  positivePct: number;
  netAgreement: number; // positivePct - negativePct
  meanScore: number; // 1..K weighted mean
  segments: LikertSegment[];
}

export interface LikertResult {
  scaleSize: number;
  levels: string[];
  items: LikertItemSummary[];
  minDiverging: number;
  maxDiverging: number;
  neutralSplit: boolean;
}

const CANONICAL_LIKERT_SCORES: ReadonlyArray<[RegExp, number]> = [
  [/^(strongly\s+disagree|completely\s+disagree|totally\s+disagree|very\s+dissatisfied|very\s+unlikely|very\s+poor|never|sd)$/i, -3],
  [/^(disagree|moderately\s+disagree|somewhat\s+disagree|dissatisfied|unlikely|poor|rarely|d)$/i, -2],
  [/^(slightly\s+disagree|mildly\s+disagree|somewhat\s+dissatisfied)$/i, -1],
  [/^(neutral|neither.*|undecided|unsure|average|moderate|sometimes|ok|okay|n)$/i, 0],
  [/^(slightly\s+agree|mildly\s+agree|somewhat\s+satisfied)$/i, 1],
  [/^(agree|moderately\s+agree|somewhat\s+agree|satisfied|likely|good|often|a)$/i, 2],
  [/^(strongly\s+agree|completely\s+agree|totally\s+agree|very\s+satisfied|very\s+likely|excellent|always|sa)$/i, 3]
];

function scoreLabel(raw: string | number): number | null {
  if (typeof raw === "number" && Number.isFinite(raw)) {
    return raw;
  }
  const s = String(raw).trim();
  if (s === "") {
    return null;
  }
  const numeric = Number(s);
  if (Number.isFinite(numeric)) {
    return numeric;
  }
  // Handle leading number labels like "1 - Strongly Disagree"
  const leadNum = /^(-?\d+)\s*[-:.]/.exec(s);
  if (leadNum) {
    return Number(leadNum[1]);
  }
  for (const [rx, score] of CANONICAL_LIKERT_SCORES) {
    if (rx.test(s)) {
      return score;
    }
  }
  return null;
}

function inferOrderedLevels(
  rows: readonly LikertInputRow[],
  explicitLevels?: readonly string[]
): string[] {
  if (explicitLevels && explicitLevels.length >= 2) {
    return explicitLevels.map((l) => String(l).trim()).filter((l) => l.length > 0);
  }
  const uniqueMap = new Map<string, { label: string; score: number | null; firstSeen: number }>();
  for (let i = 0; i < rows.length; i++) {
    const label = String(rows[i].response).trim();
    if (!label) continue;
    if (!uniqueMap.has(label)) {
      uniqueMap.set(label, { label, score: scoreLabel(rows[i].response), firstSeen: i });
    }
  }
  const entries = Array.from(uniqueMap.values());
  const allScored = entries.length > 0 && entries.every((e) => e.score !== null);
  entries.sort((a, b) => {
    if (allScored) {
      return (a.score as number) - (b.score as number);
    }
    if (a.score !== null && b.score !== null && a.score !== b.score) {
      return a.score - b.score;
    }
    return a.firstSeen - b.firstSeen;
  });
  return entries.map((e) => e.label);
}

export function computeLikertDiverging(
  rows: readonly LikertInputRow[],
  options: LikertOptions = {}
): LikertResult {
  const neutralSplit = options.neutralSplit ?? true;
  const sortByNet = options.sortByNet ?? true;

  const cleanRows = rows.filter((r) => {
    const item = String(r.item ?? "").trim();
    const resp = String(r.response ?? "").trim();
    if (!item || !resp) return false;
    const w = r.weight === undefined || r.weight === null ? 1 : r.weight;
    return Number.isFinite(w) && w >= 0;
  });

  if (cleanRows.length === 0) {
    return {
      scaleSize: 0,
      levels: [],
      items: [],
      minDiverging: -50,
      maxDiverging: 50,
      neutralSplit
    };
  }

  const levels = inferOrderedLevels(cleanRows, options.scaleLevels);
  const scaleSize = levels.length;
  const levelIndexMap = new Map<string, number>();
  levels.forEach((l, idx) => levelIndexMap.set(l, idx));

  const isOdd = scaleSize % 2 === 1 && scaleSize >= 3;
  const midIdx = Math.floor(scaleSize / 2);

  const itemCounts = new Map<string, number[]>();
  for (const r of cleanRows) {
    const item = String(r.item).trim();
    const resp = String(r.response).trim();
    const idx = levelIndexMap.get(resp);
    if (idx === undefined) continue;
    const w = r.weight === undefined || r.weight === null ? 1 : r.weight;
    let counts = itemCounts.get(item);
    if (!counts) {
      counts = new Array<number>(scaleSize).fill(0);
      itemCounts.set(item, counts);
    }
    counts[idx] += w;
  }

  let globalMin = 0;
  let globalMax = 0;
  const items: LikertItemSummary[] = [];

  for (const [item, counts] of itemCounts.entries()) {
    const total = counts.reduce((acc, v) => acc + v, 0);
    if (total <= 0) continue;

    let negativePct = 0;
    let neutralPct = 0;
    let positivePct = 0;
    let weightedSum = 0;

    for (let i = 0; i < scaleSize; i++) {
      const pct = (counts[i] / total) * 100;
      weightedSum += (i + 1) * counts[i];
      if (isOdd && i === midIdx) {
        neutralPct += pct;
      } else if (i < midIdx) {
        negativePct += pct;
      } else {
        positivePct += pct;
      }
    }

    const segments: LikertSegment[] = [];
    const negStart = neutralSplit ? -(negativePct + neutralPct * 0.5) : -negativePct;
    let cursor = negStart;

    for (let i = 0; i < scaleSize; i++) {
      const pct = (counts[i] / total) * 100;
      const polarity: LikertSegment["polarity"] =
        isOdd && i === midIdx ? "neutral" : i < midIdx ? "negative" : "positive";

      if (polarity === "neutral" && !neutralSplit) {
        // Place unsplit neutral bar to the right of positive segment starting at positivePct + gap (handled cleanly inside [0, pos+neut])
        continue;
      }

      const x0 = cursor;
      const x1 = cursor + pct;
      segments.push({
        levelIndex: i,
        label: levels[i],
        count: counts[i],
        pct,
        x0,
        x1,
        polarity
      });
      cursor = x1;
    }

    if (isOdd && !neutralSplit) {
      const neutPct = (counts[midIdx] / total) * 100;
      const x0 = positivePct;
      const x1 = positivePct + neutPct;
      segments.push({
        levelIndex: midIdx,
        label: levels[midIdx],
        count: counts[midIdx],
        pct: neutPct,
        x0,
        x1,
        polarity: "neutral"
      });
      cursor = Math.max(cursor, x1);
    }

    if (negStart < globalMin) globalMin = negStart;
    if (cursor > globalMax) globalMax = cursor;

    items.push({
      item,
      total,
      negativePct,
      neutralPct,
      positivePct,
      netAgreement: positivePct - negativePct,
      meanScore: weightedSum / total,
      segments
    });
  }

  if (sortByNet) {
    items.sort((a, b) => b.netAgreement - a.netAgreement || a.item.localeCompare(b.item));
  }

  const bound = Math.max(20, Math.ceil(Math.max(Math.abs(globalMin), Math.abs(globalMax)) / 10) * 10);
  return {
    scaleSize,
    levels,
    items,
    minDiverging: -bound,
    maxDiverging: bound,
    neutralSplit
  };
}
