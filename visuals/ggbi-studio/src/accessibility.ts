import { resolveTheme, type GGThemeName, type GGThemeTokens, type HighContrastPalette } from "@ggbi/core";
import powerbi from "powerbi-visuals-api";
import type { GGColumnLabels } from "./dataMapper";

import ILocalizationManager = powerbi.extensibility.ILocalizationManager;

export interface AccessibleRowLike {
  rowIndex: number;
  x?: string | number | Date | null;
  y?: number | null;
  y2?: number | null;
  color?: string | number | null;
  size?: number | null;
  label?: string | null;
  facetRow?: string | null;
  facetCol?: string | null;
}

export interface AccessibleTableToggleOptions {
  showLabel?: string;
  hideLabel?: string;
  maxRows?: number;
  regionLabel?: string;
}

export interface AccessibleTableToggleResult {
  wrapper: HTMLDivElement;
  button: HTMLButtonElement;
  tableWrap: HTMLDivElement;
  table: HTMLTableElement;
}

export const DEFAULT_SHOW_TABLE_LABEL = "Show WCAG 2.2 Accessible Data Table";
export const DEFAULT_HIDE_TABLE_LABEL = "Hide WCAG 2.2 Accessible Data Table";
export const DEFAULT_MAX_ACCESSIBLE_ROWS = 200;

let tableIdCounter = 0;

/**
 * Safely resolve a localized display name via Power BI's ILocalizationManager.
 * Falls back cleanly when unavailable, blank, or throwing.
 */
export function resolveLocalizedLabel(
  localizationManager: ILocalizationManager | undefined,
  key: string,
  fallback: string
): string {
  if (!localizationManager || typeof localizationManager.getDisplayName !== "function") {
    return fallback;
  }
  try {
    const value = localizationManager.getDisplayName(key);
    return typeof value === "string" && value.trim().length > 0 ? value : fallback;
  } catch {
    return fallback;
  }
}

function parseHexRgb(color: string): [number, number, number] | null {
  const match = /^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/.exec(color.trim());
  if (!match) {
    return null;
  }
  const raw = match[1];
  const full = raw.length === 3 ? raw[0] + raw[0] + raw[1] + raw[1] + raw[2] + raw[2] : raw;
  return [
    parseInt(full.slice(0, 2), 16),
    parseInt(full.slice(2, 4), 16),
    parseInt(full.slice(4, 6), 16)
  ];
}

function relativeLuminance(hex: string): number | null {
  const rgb = parseHexRgb(hex);
  if (!rgb) {
    return null;
  }
  const toLinear = (channel: number): number => {
    const s = channel / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  };
  return 0.2126 * toLinear(rgb[0]) + 0.7152 * toLinear(rgb[1]) + 0.0722 * toLinear(rgb[2]);
}

function contrastRatio(fg: string, bg: string): number | null {
  const l1 = relativeLuminance(fg);
  const l2 = relativeLuminance(bg);
  if (l1 === null || l2 === null) {
    return null;
  }
  const lighter = Math.max(l1, l2);
  const darker = Math.min(l1, l2);
  return (lighter + 0.05) / (darker + 0.05);
}

interface AccessibleColors {
  bg: string;
  fg: string;
  border: string;
  headerBg: string;
  focusOutline: string;
}

function resolveAccessibleColors(
  themeTokens: GGThemeTokens,
  highContrast?: HighContrastPalette
): AccessibleColors {
  if (highContrast?.isHighContrast) {
    const border = highContrast.hyperlink ?? highContrast.foreground;
    return {
      bg: highContrast.background,
      fg: highContrast.foreground,
      border,
      headerBg: highContrast.background,
      focusOutline: border
    };
  }

  const candidateBg = themeTokens.panelBackground || (themeTokens.isDark ? "#0f172a" : "#ffffff");
  const candidateFg = themeTokens.textPrimary || (themeTokens.isDark ? "#f8fafc" : "#0f172a");
  const ratio = contrastRatio(candidateFg, candidateBg);
  const fg =
    ratio !== null && ratio >= 4.5
      ? candidateFg
      : themeTokens.isDark
        ? "#f8fafc"
        : "#0f172a";
  const bg =
    ratio !== null && ratio >= 4.5
      ? candidateBg
      : themeTokens.isDark
        ? "#0f172a"
        : "#ffffff";
  const headerBg = themeTokens.isDark ? "#1e293b" : "#f1f5f9";
  const headerRatio = contrastRatio(fg, headerBg);
  const safeHeaderBg = headerRatio !== null && headerRatio >= 4.5 ? headerBg : bg;
  const border = themeTokens.isDark ? "#475569" : "#64748b";
  const focusOutline = themeTokens.isDark ? "#38bdf8" : "#0369a1";

  return { bg, fg, border, headerBg: safeHeaderBg, focusOutline };
}

function formatCellValue(value: unknown): string {
  if (value === null || value === undefined) {
    return "";
  }
  if (value instanceof Date) {
    return Number.isNaN(value.getTime()) ? "" : value.toISOString();
  }
  if (typeof value === "number") {
    if (!Number.isFinite(value)) {
      return "";
    }
    return Number.isInteger(value) ? String(value) : value.toFixed(4).replace(/\.?0+$/, "");
  }
  return String(value);
}

type ColumnKey = keyof AccessibleRowLike;

interface TableColumnSpec {
  key: ColumnKey;
  label: string;
}

function buildColumns(
  rows: readonly AccessibleRowLike[],
  columnLabels: GGColumnLabels
): TableColumnSpec[] {
  const candidates: Array<{ key: ColumnKey; fallback: string; explicit?: string }> = [
    { key: "label", fallback: "Label", explicit: columnLabels.label },
    { key: "x", fallback: "X", explicit: columnLabels.x },
    { key: "y", fallback: "Y", explicit: columnLabels.y },
    { key: "y2", fallback: "Y2", explicit: columnLabels.y2 },
    { key: "color", fallback: "Color", explicit: columnLabels.color },
    { key: "size", fallback: "Size", explicit: columnLabels.size },
    { key: "facetRow", fallback: "Facet Row", explicit: columnLabels.facetRow },
    { key: "facetCol", fallback: "Facet Column", explicit: columnLabels.facetCol }
  ];

  const cols: TableColumnSpec[] = [];
  for (const candidate of candidates) {
    const hasValue = rows.some((row) => {
      const val = row[candidate.key];
      return val !== null && val !== undefined && val !== "";
    });
    if (candidate.explicit || hasValue) {
      cols.push({
        key: candidate.key,
        label: candidate.explicit && candidate.explicit.trim().length > 0
          ? candidate.explicit
          : candidate.fallback
      });
    }
  }

  if (cols.length === 0) {
    cols.push({ key: "rowIndex", label: "Row" });
  }
  return cols;
}

/**
 * Mounts a keyboard-accessible WCAG 2.2 AA data table toggle button and hidden
 * semantic HTML table region using safe DOM APIs only.
 */
export function mountAccessibleTableToggle(
  container: HTMLElement,
  rows: readonly AccessibleRowLike[],
  columnLabels: GGColumnLabels,
  theme: GGThemeName | GGThemeTokens,
  highContrast?: HighContrastPalette,
  options?: AccessibleTableToggleOptions
): AccessibleTableToggleResult {
  const existing = container.querySelector(".ggbi-a11y-container");
  if (existing && existing.parentElement === container) {
    container.removeChild(existing);
  }

  const themeTokens = typeof theme === "string" ? resolveTheme(theme, highContrast) : theme;
  const colors = resolveAccessibleColors(themeTokens, highContrast);
  const showLabel = options?.showLabel ?? DEFAULT_SHOW_TABLE_LABEL;
  const hideLabel = options?.hideLabel ?? DEFAULT_HIDE_TABLE_LABEL;
  const maxRows =
    typeof options?.maxRows === "number" && options.maxRows > 0
      ? Math.floor(options.maxRows)
      : DEFAULT_MAX_ACCESSIBLE_ROWS;
  const regionLabel = options?.regionLabel ?? "Accessible chart data table";

  const regionId = `ggbi-a11y-table-${++tableIdCounter}`;

  const wrapper = document.createElement("div");
  wrapper.className = "ggbi-a11y-container";
  wrapper.style.position = "absolute";
  wrapper.style.bottom = "4px";
  wrapper.style.right = "12px";
  wrapper.style.zIndex = "20";
  wrapper.style.maxWidth = "calc(100% - 24px)";
  wrapper.style.display = "flex";
  wrapper.style.flexDirection = "column-reverse";
  wrapper.style.alignItems = "flex-end";
  wrapper.style.gap = "4px";
  wrapper.style.pointerEvents = "none";

  const button = document.createElement("button");
  button.type = "button";
  button.className = "ggbi-a11y-toggle";
  button.setAttribute("aria-expanded", "false");
  button.setAttribute("aria-controls", regionId);
  button.textContent = showLabel;
  button.style.pointerEvents = "auto";
  button.style.cursor = "pointer";
  button.style.fontFamily = themeTokens.fontFamily;
  button.style.fontSize = "11px";
  button.style.fontWeight = "600";
  button.style.lineHeight = "1.2";
  button.style.padding = "4px 8px";
  button.style.borderRadius = "4px";
  button.style.border = `1px solid ${colors.border}`;
  button.style.backgroundColor = colors.bg;
  button.style.color = colors.fg;
  button.style.outlineColor = colors.focusOutline;
  if (!highContrast?.isHighContrast) {
    button.style.boxShadow = "0 1px 4px rgba(15,23,42,0.14)";
  }

  const tableWrap = document.createElement("div");
  tableWrap.id = regionId;
  tableWrap.className = "ggbi-a11y-table-wrap";
  tableWrap.setAttribute("role", "region");
  tableWrap.setAttribute("aria-label", regionLabel);
  tableWrap.hidden = true;
  tableWrap.style.display = "none";
  tableWrap.style.pointerEvents = "auto";
  tableWrap.style.maxWidth = "100%";
  tableWrap.style.maxHeight = "220px";
  tableWrap.style.overflow = "auto";
  tableWrap.style.backgroundColor = colors.bg;
  tableWrap.style.color = colors.fg;
  tableWrap.style.border = `1px solid ${colors.border}`;
  tableWrap.style.borderRadius = "4px";
  tableWrap.style.padding = "6px";
  tableWrap.style.boxSizing = "border-box";
  if (!highContrast?.isHighContrast) {
    tableWrap.style.boxShadow = "0 4px 12px rgba(15,23,42,0.18)";
  }

  const visibleRows = rows.length > maxRows ? rows.slice(0, maxRows) : rows;
  const columns = buildColumns(visibleRows, columnLabels);

  const table = document.createElement("table");
  table.setAttribute("role", "table");
  table.style.borderCollapse = "collapse";
  table.style.fontFamily = themeTokens.fontFamily;
  table.style.fontSize = "11px";
  table.style.fontVariantNumeric = "tabular-nums";
  table.style.color = colors.fg;
  table.style.backgroundColor = colors.bg;

  const thead = document.createElement("thead");
  const headRow = document.createElement("tr");
  for (const col of columns) {
    const th = document.createElement("th");
    th.scope = "col";
    th.textContent = col.label;
    th.style.textAlign = "left";
    th.style.padding = "4px 6px";
    th.style.borderBottom = `1px solid ${colors.border}`;
    th.style.backgroundColor = colors.headerBg;
    th.style.color = colors.fg;
    th.style.whiteSpace = "nowrap";
    headRow.appendChild(th);
  }
  thead.appendChild(headRow);
  table.appendChild(thead);

  const tbody = document.createElement("tbody");
  for (let i = 0; i < visibleRows.length; i++) {
    const row = visibleRows[i];
    const tr = document.createElement("tr");
    for (const col of columns) {
      const td = document.createElement("td");
      td.textContent = formatCellValue(row[col.key]);
      td.style.padding = "3px 6px";
      td.style.borderBottom = `1px solid ${colors.border}`;
      td.style.color = colors.fg;
      td.style.whiteSpace = "nowrap";
      tr.appendChild(td);
    }
    tbody.appendChild(tr);
  }
  table.appendChild(tbody);
  tableWrap.appendChild(table);

  if (rows.length > maxRows) {
    const note = document.createElement("p");
    note.className = "ggbi-a11y-table-note";
    note.setAttribute("role", "note");
    note.textContent = `Showing first ${visibleRows.length} of ${rows.length} rows.`;
    note.style.margin = "6px 0 0 0";
    note.style.fontFamily = themeTokens.fontFamily;
    note.style.fontSize = "11px";
    note.style.color = colors.fg;
    tableWrap.appendChild(note);
  }

  let expanded = false;
  const setExpanded = (next: boolean): void => {
    expanded = next;
    button.setAttribute("aria-expanded", String(expanded));
    button.textContent = expanded ? hideLabel : showLabel;
    tableWrap.hidden = !expanded;
    tableWrap.style.display = expanded ? "block" : "none";
  };

  button.addEventListener("click", () => {
    setExpanded(!expanded);
  });

  button.addEventListener("keydown", (event: KeyboardEvent) => {
    if (event.key === "Enter" || event.key === " " || event.key === "Spacebar") {
      event.preventDefault();
      setExpanded(!expanded);
    }
  });

  wrapper.appendChild(button);
  wrapper.appendChild(tableWrap);
  container.appendChild(wrapper);

  return { wrapper, button, tableWrap, table };
}
