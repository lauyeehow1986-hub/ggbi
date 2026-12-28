export interface MarimekkoRecord {
  column: string;
  segment: string;
  value: number;
}

export interface MarimekkoOptions {
  sortColumns?: "total-desc" | "alpha" | "none";
  sortSegments?: "total-desc" | "alpha" | "none";
}

export interface MarimekkoSegment {
  column: string;
  segment: string;
  value: number;
  y0: number;
  y1: number;
  heightShare: number;
  areaShare: number;
}

export interface MarimekkoColumn {
  column: string;
  total: number;
  x0: number;
  x1: number;
  widthShare: number;
  segments: MarimekkoSegment[];
}

export interface MarimekkoResult {
  columns: MarimekkoColumn[];
  segments: string[];
  grandTotal: number;
  totalArea: number;
  filteredOutCount: number;
}

function compareStrings(a: string, b: string): number {
  if (a < b) return -1;
  if (a > b) return 1;
  return 0;
}

export function computeMarimekko(
  records: readonly MarimekkoRecord[],
  opts: MarimekkoOptions = {}
): MarimekkoResult {
  const sortColumns = opts.sortColumns ?? "total-desc";
  const sortSegments = opts.sortSegments ?? "total-desc";

  const columnOrder: string[] = [];
  const columnTotals = new Map<string, number>();
  const columnSegments = new Map<string, Map<string, number>>();
  const segmentOrder: string[] = [];
  const segmentTotals = new Map<string, number>();

  let filteredOutCount = 0;
  let grandTotal = 0;

  for (let i = 0; i < records.length; i++) {
    const rec = records[i];
    const column = rec.column.trim();
    const segment = rec.segment.trim();
    if (!column || !segment || !Number.isFinite(rec.value) || rec.value <= 0) {
      filteredOutCount += 1;
      continue;
    }

    grandTotal += rec.value;

    if (!columnTotals.has(column)) {
      columnOrder.push(column);
      columnTotals.set(column, 0);
      columnSegments.set(column, new Map<string, number>());
    }
    columnTotals.set(column, (columnTotals.get(column) as number) + rec.value);

    const segMap = columnSegments.get(column) as Map<string, number>;
    segMap.set(segment, (segMap.get(segment) ?? 0) + rec.value);

    if (!segmentTotals.has(segment)) {
      segmentOrder.push(segment);
      segmentTotals.set(segment, 0);
    }
    segmentTotals.set(segment, (segmentTotals.get(segment) as number) + rec.value);
  }

  if (columnOrder.length === 0 || grandTotal <= 0) {
    return {
      columns: [],
      segments: [],
      grandTotal: 0,
      totalArea: 0,
      filteredOutCount
    };
  }

  if (sortColumns === "total-desc") {
    columnOrder.sort((a, b) => {
      const diff = (columnTotals.get(b) as number) - (columnTotals.get(a) as number);
      return diff !== 0 ? diff : compareStrings(a, b);
    });
  } else if (sortColumns === "alpha") {
    columnOrder.sort(compareStrings);
  }

  if (sortSegments === "total-desc") {
    segmentOrder.sort((a, b) => {
      const diff = (segmentTotals.get(b) as number) - (segmentTotals.get(a) as number);
      return diff !== 0 ? diff : compareStrings(a, b);
    });
  } else if (sortSegments === "alpha") {
    segmentOrder.sort(compareStrings);
  }

  const columns: MarimekkoColumn[] = [];
  let xCursor = 0;
  let totalArea = 0;

  for (let c = 0; c < columnOrder.length; c++) {
    const colName = columnOrder[c];
    const colTotal = columnTotals.get(colName) as number;
    const x0 = xCursor;
    const x1 = c === columnOrder.length - 1 ? 1 : x0 + colTotal / grandTotal;
    const widthShare = x1 - x0;
    xCursor = x1;

    const segMap = columnSegments.get(colName) as Map<string, number>;
    const presentSegments = segmentOrder.filter((s) => (segMap.get(s) ?? 0) > 0);
    const segments: MarimekkoSegment[] = [];
    let yCursor = 0;

    for (let s = 0; s < presentSegments.length; s++) {
      const segName = presentSegments[s];
      const val = segMap.get(segName) as number;
      const y0 = yCursor;
      const y1 = s === presentSegments.length - 1 ? 1 : y0 + val / colTotal;
      const heightShare = y1 - y0;
      const areaShare = widthShare * heightShare;
      yCursor = y1;
      totalArea += areaShare;

      segments.push({
        column: colName,
        segment: segName,
        value: val,
        y0,
        y1,
        heightShare,
        areaShare
      });
    }

    columns.push({
      column: colName,
      total: colTotal,
      x0,
      x1,
      widthShare,
      segments
    });
  }

  return {
    columns,
    segments: segmentOrder,
    grandTotal,
    totalArea,
    filteredOutCount
  };
}
