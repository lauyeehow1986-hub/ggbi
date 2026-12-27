import powerbi from "powerbi-visuals-api";
import DataView = powerbi.DataView;
import IVisualHost = powerbi.extensibility.visual.IVisualHost;
import { GGDataRow } from "./core/grammarTypes";

export interface MappedDataset {
  rows: GGDataRow[];
  columnNames: string[];
  xDisplayName: string;
  yDisplayName: string;
  y2DisplayName: string;
  colorDisplayName: string;
  labelDisplayName: string;
  hasMoreSegments: boolean;
}

function toFiniteNumber(val: unknown): number | null {
  if (val === null || val === undefined || val === "") return null;
  const num = Number(val);
  return Number.isFinite(num) ? num : null;
}

function toLabelString(val: unknown): string | null {
  if (val === null || val === undefined) return null;
  const s = String(val).trim();
  return s.length > 0 ? s : null;
}

/**
 * Maps Power BI DataViewTable into typed GGDataRow[] with native ISelectionId per row.
 * Supports fetchMoreData segment detection cleanly without mutating Power BI host state.
 */
export function mapDataViewToRows(dataView: DataView | undefined, host: IVisualHost): MappedDataset {
  const empty: MappedDataset = {
    rows: [],
    columnNames: [],
    xDisplayName: "X",
    yDisplayName: "Y",
    y2DisplayName: "Y2",
    colorDisplayName: "Group",
    labelDisplayName: "Label",
    hasMoreSegments: false
  };

  const table = dataView?.table;
  if (!table || !table.columns?.length || !table.rows?.length) {
    return empty;
  }

  const cols = table.columns;
  const findRoleIdx = (role: string): number =>
    cols.findIndex((c) => Boolean(c.roles && c.roles[role]));

  const xIdx = findRoleIdx("x");
  const yIdx = findRoleIdx("y");
  const y2Idx = findRoleIdx("y2");
  const colorIdx = findRoleIdx("color");
  const sizeIdx = findRoleIdx("size");
  const labelIdx = findRoleIdx("label");
  const priorityIdx = findRoleIdx("labelPriority");
  const facetRowIdx = findRoleIdx("facetRow");
  const facetColIdx = findRoleIdx("facetCol");
  const tooltipIdxs = cols
    .map((c, i) => (c.roles && c.roles["tooltips"] ? i : -1))
    .filter((i) => i >= 0);

  const rows: GGDataRow[] = [];
  for (let r = 0; r < table.rows.length; r++) {
    const raw = table.rows[r];
    const selectionId = host
      .createSelectionIdBuilder()
      .withTable(table, r)
      .createSelectionId();

    const tooltipExtras: Array<{ displayName: string; value: string }> = [];
    for (const ti of tooltipIdxs) {
      const v = raw[ti];
      if (v !== null && v !== undefined) {
        tooltipExtras.push({
          displayName: cols[ti].displayName ?? `Field ${ti}`,
          value: String(v)
        });
      }
    }

    const rawX = xIdx >= 0 ? raw[xIdx] : r + 1;
    rows.push({
      rowIndex: r,
      x: rawX instanceof Date ? rawX : typeof rawX === "number" ? (Number.isFinite(rawX) ? rawX : null) : toLabelString(rawX),
      y: yIdx >= 0 ? toFiniteNumber(raw[yIdx]) : null,
      y2: y2Idx >= 0 ? toFiniteNumber(raw[y2Idx]) : null,
      color: colorIdx >= 0 ? (typeof raw[colorIdx] === "number" ? toFiniteNumber(raw[colorIdx]) : toLabelString(raw[colorIdx])) : null,
      size: sizeIdx >= 0 ? toFiniteNumber(raw[sizeIdx]) : null,
      label: labelIdx >= 0 ? toLabelString(raw[labelIdx]) : null,
      labelPriority: priorityIdx >= 0 ? toFiniteNumber(raw[priorityIdx]) : null,
      facetRow: facetRowIdx >= 0 ? toLabelString(raw[facetRowIdx]) : null,
      facetCol: facetColIdx >= 0 ? toLabelString(raw[facetColIdx]) : null,
      tooltipExtras,
      selectionId
    });
  }

  return {
    rows,
    columnNames: cols.map((c) => c.displayName ?? c.queryName ?? ""),
    xDisplayName: xIdx >= 0 ? cols[xIdx].displayName : "X",
    yDisplayName: yIdx >= 0 ? cols[yIdx].displayName : "Y",
    y2DisplayName: y2Idx >= 0 ? cols[y2Idx].displayName : "Y2",
    colorDisplayName: colorIdx >= 0 ? cols[colorIdx].displayName : "Group",
    labelDisplayName: labelIdx >= 0 ? cols[labelIdx].displayName : "Label",
    hasMoreSegments: Boolean(dataView?.metadata?.segment)
  };
}
