import type { GGDataRow, GGPreset } from "@ggbi/core";
import powerbi from "powerbi-visuals-api";
import { formatPbiValue } from "./renderers/svgHelpers";
import type { GGColumnFormats, GGColumnLabels } from "./renderers/types";

import DataView = powerbi.DataView;
import DataViewMetadataColumn = powerbi.DataViewMetadataColumn;
import DataViewTable = powerbi.DataViewTable;
import DataViewTableRow = powerbi.DataViewTableRow;
import ISelectionId = powerbi.extensibility.ISelectionId;
import IVisualHost = powerbi.extensibility.visual.IVisualHost;

export type { GGColumnFormats, GGColumnLabels };

export interface MappedDataView {
  rows: GGDataRow<ISelectionId>[];
  columnLabels: GGColumnLabels;
  columnFormats: GGColumnFormats;
  isSegmented: boolean;
  totalRows: number;
  wideSource?: boolean;
}

export interface FilterTargetSpec {
  table: string;
  column: string;
  role: "label" | "x" | "color";
}

export interface DataCache {
  rows: GGDataRow<ISelectionId>[];
  lastMergeIndex: number;
  columnLabels: GGColumnLabels;
  columnFormats: GGColumnFormats;
  columnSignature: string;
  filterTarget?: FilterTargetSpec | null;
}

export interface MapDataViewResult extends MappedDataView {
  cache: DataCache;
}

interface RoleColumnIndices {
  x: number;
  y: number;
  y2: number;
  color: number;
  size: number;
  label: number;
  labelPriority: number;
  facetRow: number;
  facetCol: number;
  tooltips: number[];
  features: number[];
}

interface SegmentWithMergeIndex {
  lastMergeIndex?: number;
}

function getLastMergeIndex(dataView: DataView): number | undefined {
  const segment = dataView.metadata?.segment as SegmentWithMergeIndex | undefined;
  if (!segment || typeof segment !== "object") {
    return undefined;
  }
  const idx = segment.lastMergeIndex;
  if (typeof idx === "number" && Number.isFinite(idx) && idx >= 0) {
    return Math.floor(idx);
  }
  return undefined;
}

function buildColumnSignature(columns: DataViewMetadataColumn[], preset?: GGPreset): string {
  const hasFeatures = columns.some((col) => Boolean(col.roles?.["features"]));
  const base = columns
    .map((col) => {
      const roles = col.roles
        ? Object.keys(col.roles)
            .filter((k) => col.roles?.[k])
            .sort()
            .join(",")
        : "";
      return `${col.queryName ?? col.displayName ?? ""}:${roles}`;
    })
    .join("|");
  return hasFeatures && preset ? `${base}#wide:${preset}` : base;
}

function indexColumns(columns: DataViewMetadataColumn[]): {
  indices: RoleColumnIndices;
  labels: GGColumnLabels;
  formats: GGColumnFormats;
} {
  const indices: RoleColumnIndices = {
    x: -1,
    y: -1,
    y2: -1,
    color: -1,
    size: -1,
    label: -1,
    labelPriority: -1,
    facetRow: -1,
    facetCol: -1,
    tooltips: [],
    features: []
  };
  const labels: GGColumnLabels = {};
  const formats: GGColumnFormats = {};

  for (let i = 0; i < columns.length; i++) {
    const col = columns[i];
    const roles = col?.roles;
    if (!roles) {
      continue;
    }
    const displayName = col.displayName ?? col.queryName ?? `Column ${i + 1}`;
    const fmt = typeof col.format === "string" && col.format.trim().length > 0 ? col.format.trim() : undefined;
    if (roles["x"] && indices.x === -1) {
      indices.x = i;
      labels.x = displayName;
      if (fmt) formats.x = fmt;
    }
    if (roles["y"] && indices.y === -1) {
      indices.y = i;
      labels.y = displayName;
      if (fmt) formats.y = fmt;
    }
    if (roles["y2"] && indices.y2 === -1) {
      indices.y2 = i;
      labels.y2 = displayName;
      if (fmt) formats.y2 = fmt;
    }
    if (roles["color"] && indices.color === -1) {
      indices.color = i;
      labels.color = displayName;
      if (fmt) formats.color = fmt;
    }
    if (roles["size"] && indices.size === -1) {
      indices.size = i;
      labels.size = displayName;
      if (fmt) formats.size = fmt;
    }
    if (roles["label"] && indices.label === -1) {
      indices.label = i;
      labels.label = displayName;
      if (fmt) formats.label = fmt;
    }
    if (roles["labelPriority"] && indices.labelPriority === -1) {
      indices.labelPriority = i;
    }
    if (roles["facetRow"] && indices.facetRow === -1) {
      indices.facetRow = i;
      labels.facetRow = displayName;
    }
    if (roles["facetCol"] && indices.facetCol === -1) {
      indices.facetCol = i;
      labels.facetCol = displayName;
    }
    if (roles["tooltips"]) {
      indices.tooltips.push(i);
    }
    if (roles["features"]) {
      indices.features.push(i);
    }
  }

  return { indices, labels, formats };
}

function toFiniteNumber(value: unknown): number | null {
  if (value === null || value === undefined || typeof value === "boolean") {
    return null;
  }
  if (typeof value === "number") {
    return Number.isFinite(value) ? value : null;
  }
  if (typeof value === "string") {
    const trimmed = value.trim();
    if (trimmed.length === 0) {
      return null;
    }
    const parsed = Number(trimmed);
    return Number.isFinite(parsed) ? parsed : null;
  }
  return null;
}

function toXValue(value: unknown): string | number | Date | null {
  if (value === null || value === undefined) {
    return null;
  }
  if (value instanceof Date) {
    return Number.isFinite(value.getTime()) ? value : null;
  }
  if (typeof value === "number") {
    return Number.isFinite(value) ? value : null;
  }
  if (typeof value === "string") {
    return value;
  }
  if (typeof value === "boolean") {
    return String(value);
  }
  return String(value);
}

function toColorValue(value: unknown): string | number | null {
  if (value === null || value === undefined) {
    return null;
  }
  if (typeof value === "number") {
    return Number.isFinite(value) ? value : null;
  }
  if (value instanceof Date) {
    return Number.isFinite(value.getTime()) ? value.toISOString().slice(0, 10) : null;
  }
  return String(value);
}

function toStringOrNull(value: unknown): string | null {
  if (value === null || value === undefined) {
    return null;
  }
  if (value instanceof Date) {
    return Number.isFinite(value.getTime()) ? value.toISOString().slice(0, 10) : null;
  }
  if (typeof value === "number" && !Number.isFinite(value)) {
    return null;
  }
  return String(value);
}

function formatTooltipValue(value: unknown, formatString?: string): string {
  if (value === null || value === undefined) {
    return "—";
  }
  if (value instanceof Date) {
    return Number.isFinite(value.getTime()) ? value.toISOString().slice(0, 10) : "—";
  }
  if (typeof value === "number") {
    if (!Number.isFinite(value)) {
      return "—";
    }
    if (formatString && formatString.trim().length > 0) {
      return formatPbiValue(value, formatString);
    }
    return Number.isInteger(value) ? String(value) : String(Number(value.toPrecision(6)));
  }
  return String(value);
}

function buildSelectionId(
  host: IVisualHost,
  table: DataViewTable,
  localRowIndex: number
): ISelectionId {
  return host.createSelectionIdBuilder().withTable(table, localRowIndex).createSelectionId();
}

function mapSingleRow(
  rawRow: DataViewTableRow,
  columns: DataViewMetadataColumn[],
  indices: RoleColumnIndices,
  table: DataViewTable,
  host: IVisualHost,
  localRowIndex: number,
  globalRowIndex: number
): GGDataRow<ISelectionId> {
  const tooltipExtras: Array<{ displayName: string; value: string }> = [];
  for (let t = 0; t < indices.tooltips.length; t++) {
    const colIdx = indices.tooltips[t];
    const col = columns[colIdx];
    const displayName = col?.displayName ?? col?.queryName ?? `Tooltip ${t + 1}`;
    tooltipExtras.push({
      displayName,
      value: formatTooltipValue(rawRow[colIdx], col?.format)
    });
  }

  return {
    rowIndex: globalRowIndex,
    x: indices.x >= 0 ? toXValue(rawRow[indices.x]) : null,
    y: indices.y >= 0 ? toFiniteNumber(rawRow[indices.y]) : null,
    y2: indices.y2 >= 0 ? toFiniteNumber(rawRow[indices.y2]) : null,
    y2Label: indices.y2 >= 0 ? toStringOrNull(rawRow[indices.y2]) : null,
    color: indices.color >= 0 ? toColorValue(rawRow[indices.color]) : null,
    size: indices.size >= 0 ? toFiniteNumber(rawRow[indices.size]) : null,
    label: indices.label >= 0 ? toStringOrNull(rawRow[indices.label]) : null,
    labelPriority: indices.labelPriority >= 0 ? toFiniteNumber(rawRow[indices.labelPriority]) : null,
    facetRow: indices.facetRow >= 0 ? toStringOrNull(rawRow[indices.facetRow]) : null,
    facetCol: indices.facetCol >= 0 ? toStringOrNull(rawRow[indices.facetCol]) : null,
    tooltipExtras,
    selectionId: buildSelectionId(host, table, localRowIndex)
  };
}

function parseColumnTarget(
  col: DataViewMetadataColumn | undefined
): { table: string; column: string } | null {
  if (!col || col.isMeasure) {
    return null;
  }
  const expr = col.expr as
    | { source?: { entity?: string }; ref?: string }
    | undefined;
  if (
    expr &&
    typeof expr.source?.entity === "string" &&
    expr.source.entity.trim().length > 0 &&
    typeof expr.ref === "string" &&
    expr.ref.trim().length > 0
  ) {
    return { table: expr.source.entity.trim(), column: expr.ref.trim() };
  }
  const qn = typeof col.queryName === "string" ? col.queryName.trim() : "";
  const dotIdx = qn.lastIndexOf(".");
  if (dotIdx > 0 && dotIdx < qn.length - 1) {
    const rawTable = qn.slice(0, dotIdx).replace(/^['"]|['"]$/g, "").trim();
    const rawCol = qn.slice(dotIdx + 1).replace(/^\[|\]$/g, "").trim();
    if (
      rawTable.length > 0 &&
      rawCol.length > 0 &&
      !rawTable.includes("(") &&
      !rawTable.includes(")") &&
      !rawCol.includes("(") &&
      !rawCol.includes(")")
    ) {
      return { table: rawTable, column: rawCol };
    }
  }
  return null;
}

function resolveFilterTarget(
  columns: DataViewMetadataColumn[],
  indices: RoleColumnIndices
): FilterTargetSpec | null {
  const candidates: Array<{ idx: number; role: "label" | "x" | "color" }> = [
    { idx: indices.label, role: "label" },
    { idx: indices.x, role: "x" },
    { idx: indices.color, role: "color" }
  ];
  for (const c of candidates) {
    if (c.idx >= 0) {
      const target = parseColumnTarget(columns[c.idx]);
      if (target) {
        return { ...target, role: c.role };
      }
    }
  }
  return null;
}

export function createEmptyDataCache(): DataCache {
  return {
    rows: [],
    lastMergeIndex: -1,
    columnLabels: {},
    columnFormats: {},
    columnSignature: "",
    filterTarget: null
  };
}

function unpivotWideRow(
  rawRow: DataViewTableRow,
  columns: DataViewMetadataColumn[],
  indices: RoleColumnIndices,
  baseRow: GGDataRow<ISelectionId>,
  globalRowStart: number,
  preset?: GGPreset
): GGDataRow<ISelectionId>[] {
  const out: GGDataRow<ISelectionId>[] = [];
  const isTimeSeriesWide = preset === "multi_axis_strip";
  const obsLabel =
    baseRow.label ??
    (baseRow.y2Label && baseRow.y2Label.trim() !== "" ? baseRow.y2Label : null) ??
    (baseRow.x !== null && baseRow.x !== undefined && String(baseRow.x).trim() !== ""
      ? String(baseRow.x)
      : `Row ${baseRow.rowIndex + 1}`);

  for (let f = 0; f < indices.features.length; f++) {
    const colIdx = indices.features[f];
    const col = columns[colIdx];
    const colName = col?.displayName ?? col?.queryName ?? `Feature ${f + 1}`;
    const yVal = toFiniteNumber(rawRow[colIdx]);
    if (yVal === null) {
      continue;
    }
    const fmt = typeof col?.format === "string" && col.format.trim().length > 0 ? col.format : undefined;
    const extras = baseRow.tooltipExtras.slice();
    extras.push({ displayName: colName, value: formatTooltipValue(rawRow[colIdx], fmt) });

    if (isTimeSeriesWide) {
      out.push({
        ...baseRow,
        rowIndex: globalRowStart + out.length,
        color: colName,
        y: yVal,
        label: baseRow.label ?? colName,
        tooltipExtras: extras
      });
    } else {
      out.push({
        ...baseRow,
        rowIndex: globalRowStart + out.length,
        x: colName,
        y: yVal,
        label: obsLabel,
        tooltipExtras: extras
      });
    }
  }
  return out;
}

function shouldUnpivotWide(indices: RoleColumnIndices): boolean {
  return indices.features.length >= 2 || (indices.features.length >= 1 && indices.y === -1);
}

export function mapDataViewToRows(
  dataView: DataView,
  host: IVisualHost,
  prevCache?: DataCache,
  preset?: GGPreset
): MapDataViewResult {
  const table = dataView?.table;
  const columns = table?.columns ?? [];
  const rawRows = table?.rows ?? [];
  const isSegmented = Boolean(dataView?.metadata?.segment);
  const rawLastMergeIndex = getLastMergeIndex(dataView);
  const columnSignature = buildColumnSignature(columns, preset);
  const { indices, labels, formats } = indexColumns(columns);
  const wideActive = shouldUnpivotWide(indices);
  if (wideActive) {
    if (preset === "multi_axis_strip") {
      labels.color = labels.color ?? "Series";
      labels.y = labels.y ?? "Value";
    } else {
      labels.x = labels.x ?? "Feature";
      labels.y = labels.y ?? "Value";
      labels.label = labels.label ?? "Observation";
    }
  }

  const pushMappedRow = (
    target: GGDataRow<ISelectionId>[],
    rawRow: DataViewTableRow,
    localIdx: number,
    baseGlobalIdx: number
  ): void => {
    const baseRow = mapSingleRow(rawRow, columns, indices, table!, host, localIdx, baseGlobalIdx);
    if (wideActive) {
      const expanded = unpivotWideRow(rawRow, columns, indices, baseRow, target.length, preset);
      for (let e = 0; e < expanded.length; e++) {
        target.push(expanded[e]);
      }
    } else {
      target.push(baseRow);
    }
  };

  const canContinueCache =
    Boolean(prevCache) &&
    prevCache!.rows.length > 0 &&
    prevCache!.columnSignature === columnSignature &&
    rawLastMergeIndex !== undefined;

  let mergedRows: GGDataRow<ISelectionId>[];
  let nextLastMergeIndex: number;

  if (canContinueCache && prevCache && rawLastMergeIndex !== undefined) {
    mergedRows = prevCache.rows.slice();
    const isAggregatedBatch = rawRows.length > rawLastMergeIndex + 1;

    if (isAggregatedBatch) {
      // Power BI aggregateSegments=true sends rows [0..N-1] with lastMergeIndex marking the prior tail.
      const startIndex = Math.min(rawRows.length, rawLastMergeIndex + 1);
      for (let i = startIndex; i < rawRows.length; i++) {
        const rawRow = rawRows[i];
        if (!Array.isArray(rawRow)) {
          continue;
        }
        pushMappedRow(mergedRows, rawRow, i, i);
      }
      nextLastMergeIndex = rawRows.length - 1;
    } else if (rawLastMergeIndex > prevCache.lastMergeIndex) {
      // Delta segment batch containing only newly fetched rows.
      for (let i = 0; i < rawRows.length; i++) {
        const rawRow = rawRows[i];
        if (!Array.isArray(rawRow)) {
          continue;
        }
        pushMappedRow(mergedRows, rawRow, i, mergedRows.length);
      }
      nextLastMergeIndex = Math.max(rawLastMergeIndex, mergedRows.length - 1);
    } else {
      // Duplicate segment notification with no new rows.
      nextLastMergeIndex = prevCache.lastMergeIndex;
    }
  } else {
    mergedRows = [];
    if (table) {
      for (let i = 0; i < rawRows.length; i++) {
        const rawRow = rawRows[i];
        if (!Array.isArray(rawRow)) {
          continue;
        }
        pushMappedRow(mergedRows, rawRow, i, i);
      }
    }
    nextLastMergeIndex =
      rawLastMergeIndex !== undefined && rawRows.length <= rawLastMergeIndex + 1
        ? rawLastMergeIndex
        : mergedRows.length - 1;
  }

  const cache: DataCache = {
    rows: mergedRows,
    lastMergeIndex: nextLastMergeIndex,
    columnLabels: labels,
    columnFormats: formats,
    columnSignature,
    filterTarget: resolveFilterTarget(columns, indices)
  };

  return {
    rows: mergedRows,
    columnLabels: labels,
    columnFormats: formats,
    isSegmented,
    totalRows: mergedRows.length,
    wideSource: wideActive,
    cache
  };
}
