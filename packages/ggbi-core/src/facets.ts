import type {
  GGDataRow,
  GGFacetConfig,
  GGMargins,
  GGPanelRect,
  GGScaleType,
  GGViewport
} from "./types.js";

export interface FacetLayoutOptions extends GGFacetConfig {
  margins?: Partial<GGMargins>;
  panelGapX?: number;
  panelGapY?: number;
  stripHeight?: number;
  rowOrder?: readonly string[];
  colOrder?: readonly string[];
  xScaleType?: GGScaleType;
  yScaleType?: "linear" | "log10" | "sqrt";
  padXRatio?: number;
  padYRatio?: number;
}

export interface FacetPanel<T = unknown> {
  id: string;
  rowIndex: number;
  colIndex: number;
  rowLabel: string | null;
  colLabel: string | null;
  stripLabel: string | null;
  rect: GGPanelRect;
  stripRect: GGPanelRect | null;
  rows: GGDataRow<T>[];
  xDomain: readonly [number, number] | readonly string[];
  yDomain: readonly [number, number];
  xScaleType: GGScaleType;
  yScaleType: "linear" | "log10" | "sqrt";
}

export interface FacetLayoutResult<T = unknown> {
  mode: "none" | "wrap" | "grid";
  scales: "fixed" | "free" | "free_x" | "free_y";
  nrow: number;
  ncol: number;
  margins: GGMargins;
  innerRect: GGPanelRect;
  panels: FacetPanel<T>[];
  globalXDomain: readonly [number, number] | readonly string[];
  globalYDomain: readonly [number, number];
}

const DEFAULT_MARGINS: GGMargins = {
  top: 24,
  right: 20,
  bottom: 42,
  left: 52
};

const ALL_KEY = "(all)";

function sanitizeNonNegative(value: number | undefined, fallback: number): number {
  if (value === undefined || !Number.isFinite(value)) {
    return fallback;
  }
  return Math.max(0, value);
}

function clampMargins(
  requested: Partial<GGMargins> | undefined,
  vpW: number,
  vpH: number
): GGMargins {
  let top = sanitizeNonNegative(requested?.top, DEFAULT_MARGINS.top);
  let right = sanitizeNonNegative(requested?.right, DEFAULT_MARGINS.right);
  let bottom = sanitizeNonNegative(requested?.bottom, DEFAULT_MARGINS.bottom);
  let left = sanitizeNonNegative(requested?.left, DEFAULT_MARGINS.left);

  // Prevent margins from consuming more than 45% of width/height on compact viewports
  const maxHoriz = vpW * 0.45;
  const horizSum = left + right;
  if (horizSum > maxHoriz && horizSum > 0) {
    const ratio = maxHoriz / horizSum;
    left *= ratio;
    right *= ratio;
  }

  const maxVert = vpH * 0.45;
  const vertSum = top + bottom;
  if (vertSum > maxVert && vertSum > 0) {
    const ratio = maxVert / vertSum;
    top *= ratio;
    bottom *= ratio;
  }

  return { top, right, bottom, left };
}

function orderedUniqueKeys(
  values: Iterable<string>,
  preferredOrder?: readonly string[]
): string[] {
  const present = new Set<string>(values);
  const out: string[] = [];
  const used = new Set<string>();

  if (preferredOrder) {
    for (const key of preferredOrder) {
      if (present.has(key) && !used.has(key)) {
        out.push(key);
        used.add(key);
      }
    }
  }

  const remaining: string[] = [];
  for (const key of present) {
    if (!used.has(key)) {
      remaining.push(key);
    }
  }
  remaining.sort((a, b) => a.localeCompare(b));
  return out.concat(remaining);
}

function inferXScaleType<T>(rows: readonly GGDataRow<T>[]): GGScaleType {
  let sawDate = false;
  let sawString = false;
  let sawNumber = false;

  for (const row of rows) {
    const x = row.x;
    if (x === null || x === undefined) {
      continue;
    }
    if (x instanceof Date) {
      sawDate = true;
    } else if (typeof x === "string") {
      sawString = true;
    } else if (typeof x === "number" && Number.isFinite(x)) {
      sawNumber = true;
    }
  }

  if (sawString) {
    return "band";
  }
  if (sawDate && !sawNumber) {
    return "time";
  }
  return "linear";
}

function computeNumericExtent(
  values: readonly number[],
  scaleType: "linear" | "log10" | "sqrt" | "time",
  padRatio: number
): readonly [number, number] {
  const filtered =
    scaleType === "log10"
      ? values.filter((v) => Number.isFinite(v) && v > 0)
      : scaleType === "sqrt"
        ? values.filter((v) => Number.isFinite(v) && v >= 0)
        : values.filter((v) => Number.isFinite(v));

  if (filtered.length === 0) {
    return scaleType === "log10" ? [1, 10] : [0, 1];
  }

  let min = filtered[0];
  let max = filtered[0];
  for (let i = 1; i < filtered.length; i++) {
    const v = filtered[i];
    if (v < min) min = v;
    if (v > max) max = v;
  }

  if (min === max) {
    if (scaleType === "log10") {
      return [Math.max(1e-12, min * 0.5), min * 2];
    }
    const delta = min === 0 ? 1 : Math.abs(min) * 0.1;
    const lo = scaleType === "sqrt" ? Math.max(0, min - delta) : min - delta;
    return [lo, max + delta];
  }

  if (padRatio > 0 && scaleType !== "log10") {
    const pad = (max - min) * padRatio;
    const lo = scaleType === "sqrt" ? Math.max(0, min - pad) : min - pad;
    return [lo, max + pad];
  }

  return [min, max];
}

function computeXDomain<T>(
  rows: readonly GGDataRow<T>[],
  scaleType: GGScaleType,
  padRatio: number
): readonly [number, number] | readonly string[] {
  if (scaleType === "band") {
    const cats: string[] = [];
    const seen = new Set<string>();
    for (const row of rows) {
      if (row.x === null || row.x === undefined) {
        continue;
      }
      const key = String(row.x);
      if (!seen.has(key)) {
        seen.add(key);
        cats.push(key);
      }
    }
    return cats;
  }

  const nums: number[] = [];
  for (const row of rows) {
    if (row.x === null || row.x === undefined) {
      continue;
    }
    if (row.x instanceof Date) {
      const ms = row.x.getTime();
      if (Number.isFinite(ms)) nums.push(ms);
    } else if (typeof row.x === "number" && Number.isFinite(row.x)) {
      nums.push(row.x);
    }
  }
  return computeNumericExtent(nums, scaleType, padRatio);
}

function computeYDomain<T>(
  rows: readonly GGDataRow<T>[],
  scaleType: "linear" | "log10" | "sqrt",
  padRatio: number
): readonly [number, number] {
  const nums: number[] = [];
  for (const row of rows) {
    if (typeof row.y === "number" && Number.isFinite(row.y)) {
      nums.push(row.y);
    }
    if (typeof row.y2 === "number" && Number.isFinite(row.y2)) {
      nums.push(row.y2);
    }
  }
  return computeNumericExtent(nums, scaleType, padRatio);
}

function hasUsableXValues<T>(rows: readonly GGDataRow<T>[], scaleType: GGScaleType): boolean {
  for (const row of rows) {
    if (row.x === null || row.x === undefined) {
      continue;
    }
    if (scaleType === "band") {
      return true;
    }
    if (row.x instanceof Date && Number.isFinite(row.x.getTime())) {
      return true;
    }
    if (typeof row.x === "number" && Number.isFinite(row.x)) {
      if (scaleType === "log10" && row.x <= 0) continue;
      if (scaleType === "sqrt" && row.x < 0) continue;
      return true;
    }
  }
  return false;
}

function hasUsableYValues<T>(
  rows: readonly GGDataRow<T>[],
  scaleType: "linear" | "log10" | "sqrt"
): boolean {
  for (const row of rows) {
    for (const v of [row.y, row.y2]) {
      if (typeof v === "number" && Number.isFinite(v)) {
        if (scaleType === "log10" && v <= 0) continue;
        if (scaleType === "sqrt" && v < 0) continue;
        return true;
      }
    }
  }
  return false;
}

function clampRectToViewport(rect: GGPanelRect, vpW: number, vpH: number): GGPanelRect {
  const x = Math.max(0, Math.min(vpW, rect.x));
  const y = Math.max(0, Math.min(vpH, rect.y));
  const width = Math.max(0, Math.min(vpW - x, rect.width));
  const height = Math.max(0, Math.min(vpH - y, rect.height));
  return { x, y, width, height };
}

interface RawPanelBucket<T> {
  id: string;
  rowIndex: number;
  colIndex: number;
  rowLabel: string | null;
  colLabel: string | null;
  stripLabel: string | null;
  rows: GGDataRow<T>[];
}

/**
 * Compute non-overlapping facet panel rectangles, strip header rectangles, and
 * fixed/free x/y domains strictly contained within `[0, viewport.width] × [0, viewport.height]`.
 */
export function computeFacetLayout<T = unknown>(
  rows: readonly GGDataRow<T>[],
  viewport: GGViewport,
  config: FacetLayoutOptions
): FacetLayoutResult<T> {
  const vpW = sanitizeNonNegative(viewport.width, 0);
  const vpH = sanitizeNonNegative(viewport.height, 0);
  const mode = config.mode ?? "none";
  const scales = config.scales ?? "fixed";
  const margins = clampMargins(config.margins, vpW, vpH);
  const xScaleType = config.xScaleType ?? inferXScaleType(rows);
  const yScaleType = config.yScaleType ?? "linear";
  const padXRatio = sanitizeNonNegative(config.padXRatio, 0);
  const padYRatio = sanitizeNonNegative(config.padYRatio, 0);

  const innerRect = clampRectToViewport(
    {
      x: margins.left,
      y: margins.top,
      width: Math.max(0, vpW - margins.left - margins.right),
      height: Math.max(0, vpH - margins.top - margins.bottom)
    },
    vpW,
    vpH
  );

  const globalXDomain = computeXDomain(rows, xScaleType, padXRatio);
  const globalYDomain = computeYDomain(rows, yScaleType, padYRatio);

  const buckets: RawPanelBucket<T>[] = [];
  let nrow = 1;
  let ncol = 1;

  if (mode === "none" || rows.length === 0) {
    buckets.push({
      id: "panel-0-0",
      rowIndex: 0,
      colIndex: 0,
      rowLabel: null,
      colLabel: null,
      stripLabel: null,
      rows: [...rows]
    });
  } else if (mode === "wrap") {
    const grouped = new Map<string, GGDataRow<T>[]>();
    for (const row of rows) {
      const key = row.facetCol ?? row.facetRow ?? ALL_KEY;
      const list = grouped.get(key);
      if (list) {
        list.push(row);
      } else {
        grouped.set(key, [row]);
      }
    }
    const keys = orderedUniqueKeys(grouped.keys(), config.colOrder ?? config.rowOrder);
    const total = Math.max(1, keys.length);
    const requestedCols =
      config.ncol !== undefined && Number.isFinite(config.ncol) && Math.trunc(config.ncol) >= 1
        ? Math.trunc(config.ncol)
        : Math.ceil(Math.sqrt(total));
    ncol = Math.max(1, Math.min(total, requestedCols));
    nrow = Math.ceil(total / ncol);

    for (let i = 0; i < keys.length; i++) {
      const key = keys[i];
      const rIdx = Math.floor(i / ncol);
      const cIdx = i % ncol;
      buckets.push({
        id: `panel-${rIdx}-${cIdx}`,
        rowIndex: rIdx,
        colIndex: cIdx,
        rowLabel: null,
        colLabel: key,
        stripLabel: key,
        rows: grouped.get(key) ?? []
      });
    }
  } else {
    // mode === "grid"
    const rowKeySet = new Set<string>();
    const colKeySet = new Set<string>();
    const cellMap = new Map<string, GGDataRow<T>[]>();

    for (const row of rows) {
      const rKey = row.facetRow ?? ALL_KEY;
      const cKey = row.facetCol ?? ALL_KEY;
      rowKeySet.add(rKey);
      colKeySet.add(cKey);
      const composite = `${rKey}\u0000${cKey}`;
      const list = cellMap.get(composite);
      if (list) {
        list.push(row);
      } else {
        cellMap.set(composite, [row]);
      }
    }

    const rowKeys = orderedUniqueKeys(rowKeySet, config.rowOrder);
    const colKeys = orderedUniqueKeys(colKeySet, config.colOrder);
    nrow = Math.max(1, rowKeys.length);
    ncol = Math.max(1, colKeys.length);

    for (let rIdx = 0; rIdx < rowKeys.length; rIdx++) {
      for (let cIdx = 0; cIdx < colKeys.length; cIdx++) {
        const rKey = rowKeys[rIdx];
        const cKey = colKeys[cIdx];
        const composite = `${rKey}\u0000${cKey}`;
        const label =
          rowKeys.length === 1 && rKey === ALL_KEY
            ? cKey
            : colKeys.length === 1 && cKey === ALL_KEY
              ? rKey
              : `${rKey} | ${cKey}`;
        buckets.push({
          id: `panel-${rIdx}-${cIdx}`,
          rowIndex: rIdx,
          colIndex: cIdx,
          rowLabel: rKey,
          colLabel: cKey,
          stripLabel: label,
          rows: cellMap.get(composite) ?? []
        });
      }
    }
  }

  const rawGapX = sanitizeNonNegative(config.panelGapX, ncol > 1 ? 12 : 0);
  const rawGapY = sanitizeNonNegative(config.panelGapY, nrow > 1 ? 12 : 0);

  const maxTotalGapX = innerRect.width * 0.35;
  const maxTotalGapY = innerRect.height * 0.35;
  const gapX = ncol > 1 ? Math.min(rawGapX, maxTotalGapX / (ncol - 1)) : 0;
  const gapY = nrow > 1 ? Math.min(rawGapY, maxTotalGapY / (nrow - 1)) : 0;

  const cellW = Math.max(0, (innerRect.width - gapX * (ncol - 1)) / ncol);
  const cellH = Math.max(0, (innerRect.height - gapY * (nrow - 1)) / nrow);

  const showStrip = mode !== "none" && buckets.some((b) => b.stripLabel !== null);
  const requestedStripH = sanitizeNonNegative(config.stripHeight, 20);
  const stripH = showStrip ? Math.min(requestedStripH, cellH * 0.35) : 0;

  const freeX = scales === "free" || scales === "free_x";
  const freeY = scales === "free" || scales === "free_y";

  const panels: FacetPanel<T>[] = buckets.map((bucket) => {
    const cellX = innerRect.x + bucket.colIndex * (cellW + gapX);
    const cellY = innerRect.y + bucket.rowIndex * (cellH + gapY);

    const stripRect =
      showStrip && bucket.stripLabel !== null
        ? clampRectToViewport(
            {
              x: cellX,
              y: cellY,
              width: cellW,
              height: stripH
            },
            vpW,
            vpH
          )
        : null;

    const plotRect = clampRectToViewport(
      {
        x: cellX,
        y: cellY + (stripRect ? stripRect.height : 0),
        width: cellW,
        height: Math.max(0, cellH - (stripRect ? stripRect.height : 0))
      },
      vpW,
      vpH
    );

    const xDomain =
      freeX && hasUsableXValues(bucket.rows, xScaleType)
        ? computeXDomain(bucket.rows, xScaleType, padXRatio)
        : globalXDomain;

    const yDomain =
      freeY && hasUsableYValues(bucket.rows, yScaleType)
        ? computeYDomain(bucket.rows, yScaleType, padYRatio)
        : globalYDomain;

    return {
      id: bucket.id,
      rowIndex: bucket.rowIndex,
      colIndex: bucket.colIndex,
      rowLabel: bucket.rowLabel,
      colLabel: bucket.colLabel,
      stripLabel: bucket.stripLabel,
      rect: plotRect,
      stripRect,
      rows: bucket.rows,
      xDomain,
      yDomain,
      xScaleType,
      yScaleType
    };
  });

  return {
    mode,
    scales,
    nrow,
    ncol,
    margins,
    innerRect,
    panels,
    globalXDomain,
    globalYDomain
  };
}
