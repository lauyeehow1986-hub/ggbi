import type {
  GGCategorySort,
  GGDataRow,
  GGPaletteName,
  GGPanelRect,
  GGStylingConfig,
  GGThemeTokens,
  HighContrastPalette
} from "@ggbi/core";
import {
  createLinearScale,
  createLog10Scale,
  createSqrtScale,
  getContinuousColor,
  getDiscreteColor,
  resolveCategoryColors,
  type ContinuousScale
} from "@ggbi/core";
import { solveRepelWithMetrics, type LabelNodeInput } from "@ggbi/repel";
import type {
  GGColumnFormats,
  GGColumnLabels,
  RenderChartCallbacks,
  TooltipItem,
  TooltipPayload
} from "./types";

let activeColumnFormats: GGColumnFormats | undefined;

export function setActiveColumnFormats(formats?: GGColumnFormats): void {
  activeColumnFormats = formats;
}

export function clearActiveColumnFormats(): void {
  activeColumnFormats = undefined;
}

export function getActiveColumnFormats(): GGColumnFormats | undefined {
  return activeColumnFormats;
}

export function formatRoleValue(
  role: keyof GGColumnFormats,
  value: number | null | undefined,
  maxDecimals = 2,
  explicitFormat?: string
): string {
  const fmt = explicitFormat ?? activeColumnFormats?.[role];
  return fmt ? formatPbiValue(value, fmt, maxDecimals) : formatNum(value, maxDecimals);
}

const HEX_COLOR_RE = /^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/;

export function isHexColor(value: unknown): value is string {
  return typeof value === "string" && HEX_COLOR_RE.test(value.trim());
}

/**
 * Deterministic category sorter shared across bar, distribution, and matrix renderers.
 * Respects `GGCategorySort` from the Axis & Reference Lines card.
 */
export function sortCategoryEntries<T>(
  items: readonly T[],
  getLabel: (item: T) => string,
  getValue: (item: T) => number,
  sortMode?: GGCategorySort
): T[] {
  const copy = items.slice();
  if (!sortMode || sortMode === "data") {
    return copy;
  }
  if (sortMode === "alpha_asc") {
    return copy.sort((a, b) =>
      getLabel(a).localeCompare(getLabel(b), undefined, { numeric: true, sensitivity: "base" })
    );
  }
  if (sortMode === "alpha_desc") {
    return copy.sort((a, b) =>
      getLabel(b).localeCompare(getLabel(a), undefined, { numeric: true, sensitivity: "base" })
    );
  }
  if (sortMode === "value_desc") {
    return copy.sort((a, b) => {
      const va = Number.isFinite(getValue(a)) ? getValue(a) : -Infinity;
      const vb = Number.isFinite(getValue(b)) ? getValue(b) : -Infinity;
      return vb - va;
    });
  }
  return copy.sort((a, b) => {
    const va = Number.isFinite(getValue(a)) ? getValue(a) : Infinity;
    const vb = Number.isFinite(getValue(b)) ? getValue(b) : Infinity;
    return va - vb;
  });
}

export interface DataAnnotationSpec {
  x: number;
  y: number;
  text: string;
  color?: string;
}

/**
 * Strictly parses CSP-safe JSON annotation specs capped at 25 callouts.
 * Malformed JSON or invalid items silently return an empty array.
 */
export function parseAnnotationsJson(raw?: string): DataAnnotationSpec[] {
  if (typeof raw !== "string") {
    return [];
  }
  const trimmed = raw.trim();
  if (trimmed.length < 2 || !trimmed.startsWith("[")) {
    return [];
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(trimmed);
  } catch {
    return [];
  }
  if (!Array.isArray(parsed)) {
    return [];
  }
  const out: DataAnnotationSpec[] = [];
  for (let i = 0; i < parsed.length && out.length < 25; i++) {
    const item = parsed[i] as Record<string, unknown> | null;
    if (!item || typeof item !== "object") {
      continue;
    }
    const x = typeof item.x === "number" ? item.x : Number(item.x);
    const y = typeof item.y === "number" ? item.y : Number(item.y);
    const text = typeof item.text === "string" ? item.text.trim() : "";
    if (!Number.isFinite(x) || !Number.isFinite(y) || text.length === 0) {
      continue;
    }
    const color = isHexColor(item.color) ? item.color.trim() : undefined;
    out.push({ x, y, text: text.slice(0, 60), color });
  }
  return out;
}

export const SVG_NS = "http://www.w3.org/2000/svg";

export type AttrValue = string | number | boolean | null | undefined;

export function elSvg<K extends keyof SVGElementTagNameMap>(
  tag: K,
  attrs?: Record<string, AttrValue>,
  text?: string
): SVGElementTagNameMap[K] {
  const node = document.createElementNS(SVG_NS, tag);
  if (attrs) {
    for (const key of Object.keys(attrs)) {
      const value = attrs[key];
      if (value === null || value === undefined || value === false) {
        continue;
      }
      node.setAttribute(key, String(value));
    }
  }
  if (text !== undefined) {
    node.textContent = text;
  }
  return node;
}

export function elHtml<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  attrs?: Record<string, AttrValue>,
  text?: string
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (attrs) {
    for (const key of Object.keys(attrs)) {
      const value = attrs[key];
      if (value === null || value === undefined || value === false) {
        continue;
      }
      node.setAttribute(key, String(value));
    }
  }
  if (text !== undefined) {
    node.textContent = text;
  }
  return node;
}

export function safeNum(value: number, fallback = 0): number {
  return Number.isFinite(value) ? value : fallback;
}

export function formatNum(value: number | null | undefined, maxDecimals = 2): string {
  if (value === null || value === undefined || !Number.isFinite(value)) {
    return "—";
  }
  const abs = Math.abs(value);
  if (abs === 0 || abs < 1e-10) {
    return "0";
  }
  if (abs >= 1e6 || (abs > 0 && abs < 1e-3)) {
    return value.toExponential(Math.min(2, maxDecimals));
  }
  if (abs >= 1000) {
    return value.toLocaleString("en-US", { maximumFractionDigits: Math.min(1, maxDecimals) });
  }
  if (Number.isInteger(value)) {
    return String(value);
  }
  const fixed = value.toFixed(maxDecimals);
  return maxDecimals > 0 ? fixed.replace(/\.?0+$/, "") : fixed;
}

/**
 * Pure TypeScript, CSP-safe formatter for common Power BI semantic-model format strings.
 * Handles currency symbols ($, £, €, ¥, S$), percentages (%), thousands grouping (#,##0),
 * explicit decimal precision (0.00), and scientific notation (E+00).
 */
export function formatPbiValue(
  value: number | null | undefined,
  formatString?: string,
  maxDecimals = 2
): string {
  if (value === null || value === undefined || !Number.isFinite(value)) {
    return "—";
  }
  const fmt = typeof formatString === "string" ? formatString.trim() : "";
  if (fmt.length === 0) {
    return formatNum(value, maxDecimals);
  }
  // Use the positive section of multi-section Power BI format strings (pos;neg;zero)
  const primary = fmt.split(";")[0] ?? fmt;
  // Strip quoted literal segments only for pattern analysis while detecting currency
  const isPercent = /%/.test(primary);
  const isScientific = /[eE][+-]?0+/.test(primary);
  const useGrouping = /#,#|0,0|#,##0/.test(primary);
  const decMatch = /\.([0#]+)/.exec(primary);
  const decimals = decMatch ? Math.min(8, decMatch[1].length) : 0;

  let prefix = "";
  let suffix = "";
  if (/S\$/.test(primary)) {
    prefix = "S$";
  } else if (/\$/.test(primary)) {
    prefix = "$";
  } else if (/£/.test(primary)) {
    prefix = "£";
  } else if (/€/.test(primary)) {
    prefix = "€";
  } else if (/¥/.test(primary)) {
    prefix = "¥";
  }
  if (isPercent) {
    suffix = "%";
  }

  const scaled = isPercent ? value * 100 : value;
  const sign = scaled < 0 ? "-" : "";
  const absScaled = Math.abs(scaled);

  if (isScientific) {
    return `${sign}${prefix}${absScaled.toExponential(Math.max(1, decimals))}${suffix}`;
  }

  const numStr = useGrouping
    ? absScaled.toLocaleString("en-US", {
        minimumFractionDigits: decimals,
        maximumFractionDigits: decimals
      })
    : absScaled.toFixed(decimals);

  return `${sign}${prefix}${numStr}${suffix}`;
}

export function formatPValue(p: number | null | undefined): string {
  if (p === null || p === undefined || !Number.isFinite(p)) {
    return "—";
  }
  if (p < 0.0001) {
    return "< 0.0001";
  }
  return p.toFixed(4);
}

export function formatPEquation(p: number | null | undefined): string {
  if (p === null || p === undefined || !Number.isFinite(p)) {
    return "p = —";
  }
  if (p < 0.0001) {
    return "p < 0.0001";
  }
  return `p = ${p.toFixed(4)}`;
}

export function toNumericX(x: GGDataRow["x"]): number | null {
  if (x === null || x === undefined) {
    return null;
  }
  if (x instanceof Date) {
    const ms = x.getTime();
    return Number.isFinite(ms) ? ms : null;
  }
  if (typeof x === "number") {
    return Number.isFinite(x) ? x : null;
  }
  const trimmed = x.trim();
  if (trimmed === "") {
    return null;
  }
  const parsed = Number(trimmed);
  return Number.isFinite(parsed) ? parsed : null;
}

export function extentOf(values: readonly number[], padRatio = 0.05): [number, number] {
  let min = Infinity;
  let max = -Infinity;
  for (let i = 0; i < values.length; i++) {
    const v = values[i];
    if (Number.isFinite(v)) {
      if (v < min) min = v;
      if (v > max) max = v;
    }
  }
  if (!Number.isFinite(min) || !Number.isFinite(max)) {
    return [0, 1];
  }
  if (min === max) {
    const delta = min === 0 ? 1 : Math.abs(min) * 0.1;
    return [min - delta, max + delta];
  }
  const pad = (max - min) * padRatio;
  return [min - pad, max + pad];
}

export function estimateTextWidth(text: string, fontSize: number): number {
  return Math.max(12, text.length * fontSize * 0.58 + 8);
}

export function truncateLabel(text: string, maxChars: number): string {
  if (maxChars <= 1) {
    return text.slice(0, 1);
  }
  if (text.length <= maxChars) {
    return text;
  }
  return `${text.slice(0, maxChars - 1)}…`;
}

export function buildLinePath(points: ReadonlyArray<{ x: number; y: number }>): string {
  const parts: string[] = [];
  for (let i = 0; i < points.length; i++) {
    const p = points[i];
    if (!Number.isFinite(p.x) || !Number.isFinite(p.y)) {
      continue;
    }
    const cmd = parts.length === 0 ? "M" : "L";
    parts.push(`${cmd}${p.x.toFixed(2)},${p.y.toFixed(2)}`);
  }
  return parts.join(" ");
}

export function buildAreaPath(
  upper: ReadonlyArray<{ x: number; y: number }>,
  lower: ReadonlyArray<{ x: number; y: number }>
): string {
  const validUpper = upper.filter((p) => Number.isFinite(p.x) && Number.isFinite(p.y));
  const validLower = lower.filter((p) => Number.isFinite(p.x) && Number.isFinite(p.y));
  if (validUpper.length === 0 || validLower.length === 0) {
    return "";
  }
  const parts: string[] = [];
  for (let i = 0; i < validUpper.length; i++) {
    const p = validUpper[i];
    parts.push(`${i === 0 ? "M" : "L"}${p.x.toFixed(2)},${p.y.toFixed(2)}`);
  }
  for (let i = validLower.length - 1; i >= 0; i--) {
    const p = validLower[i];
    parts.push(`L${p.x.toFixed(2)},${p.y.toFixed(2)}`);
  }
  parts.push("Z");
  return parts.join(" ");
}

export function buildRowTooltip<TSelectionId>(
  row: GGDataRow<TSelectionId>,
  columnLabels: GGColumnLabels,
  extras?: TooltipItem[]
): TooltipPayload<TSelectionId> {
  const items: TooltipItem[] = [];
  if (row.label !== null && row.label !== undefined && String(row.label).trim() !== "") {
    items.push({ displayName: columnLabels.label ?? "Label", value: String(row.label) });
  }
  if (row.x !== null && row.x !== undefined) {
    const xVal =
      row.x instanceof Date
        ? row.x.toISOString().slice(0, 10)
        : typeof row.x === "number"
          ? formatRoleValue("x", row.x, 3)
          : String(row.x);
    items.push({ displayName: columnLabels.x ?? "X", value: xVal });
  }
  if (typeof row.y === "number" && Number.isFinite(row.y)) {
    items.push({ displayName: columnLabels.y ?? "Y", value: formatRoleValue("y", row.y, 4) });
  }
  if (typeof row.y2 === "number" && Number.isFinite(row.y2)) {
    items.push({ displayName: columnLabels.y2 ?? "Y2", value: formatRoleValue("y2", row.y2, 4) });
  }
  if (row.color !== null && row.color !== undefined) {
    const cVal = typeof row.color === "number" ? formatRoleValue("color", row.color, 3) : String(row.color);
    items.push({ displayName: columnLabels.color ?? "Group", value: cVal });
  }
  if (typeof row.size === "number" && Number.isFinite(row.size)) {
    items.push({ displayName: columnLabels.size ?? "Size", value: formatRoleValue("size", row.size, 2) });
  }
  if (row.tooltipExtras.length > 0) {
    for (const extra of row.tooltipExtras) {
      items.push({ displayName: extra.displayName, value: extra.value });
    }
  }
  if (extras && extras.length > 0) {
    for (const extra of extras) {
      items.push(extra);
    }
  }
  return { items, selectionId: row.selectionId };
}

export function isRowSelected<TSelectionId>(
  callbacks: RenderChartCallbacks<TSelectionId>,
  selectionId: TSelectionId
): boolean {
  return callbacks.isSelected ? callbacks.isSelected(selectionId) : false;
}

export function computeMarkOpacity<TSelectionId>(
  callbacks: RenderChartCallbacks<TSelectionId>,
  selectionId: TSelectionId,
  baseOpacity = 0.88
): number {
  const hasSelection = callbacks.hasActiveSelection ? callbacks.hasActiveSelection() : false;
  if (!hasSelection) {
    return baseOpacity;
  }
  return isRowSelected(callbacks, selectionId) ? Math.min(1, baseOpacity + 0.12) : 0.25;
}

export function getEventPoint(event: Event): { x: number; y: number } {
  if ("clientX" in event && "clientY" in event) {
    const pe = event as MouseEvent | PointerEvent;
    return { x: safeNum(pe.clientX), y: safeNum(pe.clientY) };
  }
  return { x: 0, y: 0 };
}

export interface MarkInteractivityOptions<TSelectionId> {
  rowIndex: number;
  ariaLabel: string;
  selectionId: TSelectionId;
  tooltip: TooltipPayload<TSelectionId>;
  callbacks: RenderChartCallbacks<TSelectionId>;
  theme: GGThemeTokens;
  highContrast?: HighContrastPalette;
  baseOpacity?: number;
  applyOpacity?: boolean;
}

export function attachMarkInteractivity<TSelectionId>(
  el: SVGElement,
  options: MarkInteractivityOptions<TSelectionId>
): void {
  const {
    rowIndex,
    ariaLabel,
    selectionId,
    tooltip,
    callbacks,
    theme,
    highContrast,
    baseOpacity = 0.88,
    applyOpacity = true
  } = options;

  const allowInteractions = callbacks.allowInteractions !== false;
  el.setAttribute("role", "graphics-symbol");
  el.setAttribute("aria-label", ariaLabel);
  el.setAttribute("data-row-index", String(rowIndex));
  el.setAttribute("class", `${el.getAttribute("class") ?? ""} ggbi-mark`.trim());

  const selected = isRowSelected(callbacks, selectionId);
  if (applyOpacity) {
    el.setAttribute("opacity", String(computeMarkOpacity(callbacks, selectionId, baseOpacity)));
  }
  if (selected) {
    el.setAttribute("data-selected", "true");
    el.setAttribute(
      "stroke",
      highContrast?.isHighContrast
        ? (highContrast.selection ?? highContrast.foreground)
        : theme.textPrimary
    );
    const prevWidth = Number(el.getAttribute("stroke-width") ?? "1");
    el.setAttribute("stroke-width", String(Math.max(2, Number.isFinite(prevWidth) ? prevWidth + 1 : 2)));
  }

  if (allowInteractions) {
    el.setAttribute("tabindex", "0");
    el.style.cursor = "pointer";

    el.addEventListener("click", (evt: Event) => {
      evt.stopPropagation();
      const me = evt as MouseEvent;
      const multi = Boolean(me.ctrlKey || me.metaKey || me.shiftKey);
      callbacks.onSelect(selectionId, multi);
    });

    el.addEventListener("keydown", (evt: Event) => {
      const ke = evt as KeyboardEvent;
      if (ke.key === "Enter" || ke.key === " ") {
        ke.preventDefault();
        ke.stopPropagation();
        const multi = Boolean(ke.ctrlKey || ke.metaKey || ke.shiftKey);
        callbacks.onSelect(selectionId, multi);
      }
    });

    el.addEventListener("contextmenu", (evt: Event) => {
      evt.preventDefault();
      evt.stopPropagation();
      callbacks.onContextMenu(selectionId, getEventPoint(evt));
    });
  }

  el.addEventListener("pointerenter", (evt: Event) => {
    callbacks.onTooltipShow(tooltip, getEventPoint(evt));
  });

  el.addEventListener("pointermove", (evt: Event) => {
    callbacks.onTooltipMove(tooltip, getEventPoint(evt));
  });

  el.addEventListener("pointerleave", () => {
    callbacks.onTooltipHide();
  });
}

export interface AxisTick {
  pos: number;
  label: string;
}

export interface AxesAndGridOptions {
  xTicks?: AxisTick[];
  yTicks?: AxisTick[];
  xTitle?: string;
  yTitle?: string;
  showXAxis?: boolean;
  showYAxis?: boolean;
  showXGrid?: boolean;
  showYGrid?: boolean;
  rotateXLabels?: boolean;
}

export function compactTickCount(spanPx: number, targetPx = 68, maxTicks = 7): number {
  if (!Number.isFinite(spanPx) || spanPx <= 0) {
    return 2;
  }
  return Math.max(2, Math.min(maxTicks, Math.floor(spanPx / targetPx)));
}

export function buildNumericTicks(
  scale: { scale(v: number): number; ticks(count?: number): number[] },
  spanPx: number,
  maxDecimals = 2,
  formatString?: string
): AxisTick[] {
  const count = compactTickCount(spanPx);
  const raw = scale.ticks(count);
  return raw
    .map((v) => ({
      pos: scale.scale(v),
      label: formatString ? formatPbiValue(v, formatString, maxDecimals) : formatNum(v, maxDecimals)
    }))
    .filter((t) => Number.isFinite(t.pos));
}

export function drawAxesAndGrid(
  parent: SVGGElement,
  rect: GGPanelRect,
  theme: GGThemeTokens,
  opts: AxesAndGridOptions
): SVGGElement {
  const group = elSvg("g", { class: "ggbi-axes-grid" });
  const xTicks = opts.xTicks ?? [];
  const yTicks = opts.yTicks ?? [];
  const showXAxis = opts.showXAxis ?? true;
  const showYAxis = opts.showYAxis ?? true;
  const showXGrid = opts.showXGrid ?? true;
  const showYGrid = opts.showYGrid ?? true;

  // Panel background and optional border
  group.appendChild(
    elSvg("rect", {
      class: "ggbi-panel-bg",
      x: safeNum(rect.x),
      y: safeNum(rect.y),
      width: Math.max(0, safeNum(rect.width)),
      height: Math.max(0, safeNum(rect.height)),
      fill: theme.panelBackground,
      stroke: theme.panelBorderWidth > 0 ? theme.panelBorder : "none",
      "stroke-width": theme.panelBorderWidth > 0 ? theme.panelBorderWidth : 0
    })
  );

  // Minor gridlines (midpoints between major ticks)
  if (theme.showGridMinor && theme.gridMinorWidth > 0) {
    if (showXGrid && xTicks.length > 1) {
      for (let i = 0; i < xTicks.length - 1; i++) {
        const mid = (xTicks[i].pos + xTicks[i + 1].pos) * 0.5;
        if (mid > rect.x && mid < rect.x + rect.width) {
          group.appendChild(
            elSvg("line", {
              class: "ggbi-grid-minor",
              x1: mid,
              y1: rect.y,
              x2: mid,
              y2: rect.y + rect.height,
              stroke: theme.gridMinor,
              "stroke-width": theme.gridMinorWidth
            })
          );
        }
      }
    }
    if (showYGrid && yTicks.length > 1) {
      for (let i = 0; i < yTicks.length - 1; i++) {
        const mid = (yTicks[i].pos + yTicks[i + 1].pos) * 0.5;
        if (mid > rect.y && mid < rect.y + rect.height) {
          group.appendChild(
            elSvg("line", {
              class: "ggbi-grid-minor",
              x1: rect.x,
              y1: mid,
              x2: rect.x + rect.width,
              y2: mid,
              stroke: theme.gridMinor,
              "stroke-width": theme.gridMinorWidth
            })
          );
        }
      }
    }
  }

  // Major gridlines
  if (theme.gridMajorWidth > 0) {
    if (showXGrid) {
      for (const tick of xTicks) {
        if (tick.pos >= rect.x - 0.5 && tick.pos <= rect.x + rect.width + 0.5) {
          group.appendChild(
            elSvg("line", {
              class: "ggbi-grid-major",
              x1: tick.pos,
              y1: rect.y,
              x2: tick.pos,
              y2: rect.y + rect.height,
              stroke: theme.gridMajor,
              "stroke-width": theme.gridMajorWidth
            })
          );
        }
      }
    }
    if (showYGrid) {
      for (const tick of yTicks) {
        if (tick.pos >= rect.y - 0.5 && tick.pos <= rect.y + rect.height + 0.5) {
          group.appendChild(
            elSvg("line", {
              class: "ggbi-grid-major",
              x1: rect.x,
              y1: tick.pos,
              x2: rect.x + rect.width,
              y2: tick.pos,
              stroke: theme.gridMajor,
              "stroke-width": theme.gridMajorWidth
            })
          );
        }
      }
    }
  }

  const fontSize = rect.width < 260 || rect.height < 140
    ? Math.max(8, theme.fontSizeAxisTick - 1.5)
    : theme.fontSizeAxisTick;

  // Axis lines
  if (theme.showAxisLines && theme.axisLineWidth > 0) {
    if (showXAxis) {
      group.appendChild(
        elSvg("line", {
          class: "ggbi-axis-line",
          x1: rect.x,
          y1: rect.y + rect.height,
          x2: rect.x + rect.width,
          y2: rect.y + rect.height,
          stroke: theme.axisLine,
          "stroke-width": theme.axisLineWidth
        })
      );
    }
    if (showYAxis) {
      group.appendChild(
        elSvg("line", {
          class: "ggbi-axis-line",
          x1: rect.x,
          y1: rect.y,
          x2: rect.x,
          y2: rect.y + rect.height,
          stroke: theme.axisLine,
          "stroke-width": theme.axisLineWidth
        })
      );
    }
  }

  // X tick marks & labels
  if (showXAxis && xTicks.length > 0) {
    const maxChars = Math.max(5, Math.floor((rect.width / Math.max(1, xTicks.length)) / (fontSize * 0.55)));
    const rotate = Boolean(opts.rotateXLabels) && rect.width < xTicks.length * 56;
    for (const tick of xTicks) {
      if (tick.pos < rect.x - 1 || tick.pos > rect.x + rect.width + 1) {
        continue;
      }
      group.appendChild(
        elSvg("line", {
          class: "ggbi-tick",
          x1: tick.pos,
          y1: rect.y + rect.height,
          x2: tick.pos,
          y2: rect.y + rect.height + 4,
          stroke: theme.axisTick,
          "stroke-width": 1
        })
      );
      const label = truncateLabel(tick.label, rotate ? 12 : maxChars);
      const txt = elSvg(
        "text",
        {
          class: "ggbi-tick-label",
          x: tick.pos,
          y: rect.y + rect.height + fontSize + 5,
          fill: theme.textSecondary,
          "font-family": theme.fontFamily,
          "font-size": fontSize,
          "text-anchor": rotate ? "end" : "middle",
          transform: rotate
            ? `rotate(-30 ${tick.pos.toFixed(1)} ${(rect.y + rect.height + fontSize + 5).toFixed(1)})`
            : undefined
        },
        label
      );
      group.appendChild(txt);
    }
  }

  // Y tick marks & labels
  if (showYAxis && yTicks.length > 0) {
    const maxChars = Math.max(4, Math.floor((rect.x - 8) / (fontSize * 0.55)));
    for (const tick of yTicks) {
      if (tick.pos < rect.y - 1 || tick.pos > rect.y + rect.height + 1) {
        continue;
      }
      group.appendChild(
        elSvg("line", {
          class: "ggbi-tick",
          x1: rect.x - 4,
          y1: tick.pos,
          x2: rect.x,
          y2: tick.pos,
          stroke: theme.axisTick,
          "stroke-width": 1
        })
      );
      group.appendChild(
        elSvg(
          "text",
          {
            class: "ggbi-tick-label",
            x: rect.x - 7,
            y: tick.pos + fontSize * 0.34,
            fill: theme.textSecondary,
            "font-family": theme.fontFamily,
            "font-size": fontSize,
            "text-anchor": "end"
          },
          truncateLabel(tick.label, maxChars)
        )
      );
    }
  }

  // Axis titles
  const titleSize = rect.width < 260 ? Math.max(9, theme.fontSizeAxisTitle - 1) : theme.fontSizeAxisTitle;
  if (opts.xTitle && showXAxis && rect.height >= 80) {
    group.appendChild(
      elSvg(
        "text",
        {
          class: "ggbi-axis-title",
          x: rect.x + rect.width * 0.5,
          y: rect.y + rect.height + fontSize + titleSize + 12,
          fill: theme.textPrimary,
          "font-family": theme.fontFamily,
          "font-size": titleSize,
          "font-weight": "600",
          "text-anchor": "middle"
        },
        opts.xTitle
      )
    );
  }
  if (opts.yTitle && showYAxis && rect.x >= 28 && rect.height >= 60) {
    const tx = Math.max(11, rect.x - Math.min(44, rect.x - 10));
    const ty = rect.y + rect.height * 0.5;
    group.appendChild(
      elSvg(
        "text",
        {
          class: "ggbi-axis-title",
          x: tx,
          y: ty,
          fill: theme.textPrimary,
          "font-family": theme.fontFamily,
          "font-size": titleSize,
          "font-weight": "600",
          "text-anchor": "middle",
          transform: `rotate(-90 ${tx.toFixed(1)} ${ty.toFixed(1)})`
        },
        opts.yTitle
      )
    );
  }

  parent.appendChild(group);
  return group;
}

export function buildColorScaleFn(
  palette: GGPaletteName,
  values: ReadonlyArray<string | number | null | undefined>,
  theme: GGThemeTokens,
  highContrast?: HighContrastPalette
): { getColor: (v: string | number | null | undefined) => string; isContinuous: boolean; categories: string[] } {
  if (highContrast?.isHighContrast) {
    const hcPalette = [
      highContrast.foreground,
      highContrast.hyperlink ?? highContrast.foreground,
      highContrast.good ?? highContrast.foreground,
      highContrast.bad ?? highContrast.foreground
    ];
    const cats = Array.from(new Set(values.filter((v): v is string | number => v !== null && v !== undefined).map(String)));
    return {
      isContinuous: false,
      categories: cats,
      getColor: (v) => {
        if (v === null || v === undefined) return highContrast.foreground;
        const idx = cats.indexOf(String(v));
        return hcPalette[Math.max(0, idx) % hcPalette.length];
      }
    };
  }

  const nonNull = values.filter((v): v is string | number => v !== null && v !== undefined);
  if (nonNull.length === 0) {
    return {
      isContinuous: false,
      categories: [],
      getColor: () => theme.accent || getDiscreteColor(palette, 0)
    };
  }

  const allNumeric = nonNull.every((v) => typeof v === "number" && Number.isFinite(v));
  const uniqueStrings = Array.from(new Set(nonNull.map(String)));

  // DAX SWITCH / conditional-format hex color pass-through (>= 80% valid CSS hex)
  const hexCount = nonNull.filter((v) => isHexColor(v)).length;
  if (hexCount > 0 && hexCount / nonNull.length >= 0.8) {
    return {
      isContinuous: false,
      categories: [],
      getColor: (v) => (isHexColor(v) ? v.trim() : theme.textMuted)
    };
  }

  if (allNumeric && uniqueStrings.length > 8) {
    const nums = nonNull as number[];
    const min = Math.min(...nums);
    const max = Math.max(...nums);
    const span = max - min;
    return {
      isContinuous: true,
      categories: [],
      getColor: (v) => {
        if (typeof v !== "number" || !Number.isFinite(v)) {
          return theme.textMuted;
        }
        const t = span <= 0 ? 0.5 : (v - min) / span;
        return getContinuousColor(palette, t);
      }
    };
  }

  const colorMap = resolveCategoryColors(palette, uniqueStrings);
  return {
    isContinuous: false,
    categories: uniqueStrings,
    getColor: (v) => {
      if (v === null || v === undefined) {
        return theme.textMuted;
      }
      return Object.prototype.hasOwnProperty.call(colorMap, String(v))
        ? colorMap[String(v)]
        : getDiscreteColor(palette, 0);
    }
  };
}

export function getStatusPalette(
  theme: GGThemeTokens,
  highContrast?: HighContrastPalette
): { ok: string; warning: string; alarm: string; accent: string; secondary: string } {
  if (highContrast?.isHighContrast) {
    return {
      ok: highContrast.foreground,
      warning: highContrast.hyperlink ?? highContrast.foreground,
      alarm: highContrast.bad ?? highContrast.foreground,
      accent: highContrast.tableAccent ?? highContrast.foreground,
      secondary: highContrast.foregroundNeutralSecondary ?? highContrast.foreground
    };
  }
  return {
    ok: "#0072B2",
    warning: "#E69F00",
    alarm: "#D55E00",
    accent: theme.accent || "#0072B2",
    secondary: theme.textSecondary
  };
}

const HIGH_CONTRAST_LIGHT_BG_SERIES = [
  "#0072B2",
  "#D55E00",
  "#009E73",
  "#CC79A7",
  "#3B528B",
  "#B45309"
] as const;

function hexRelativeLuminance(color: string): number | null {
  const m = /^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/.exec(color.trim());
  if (!m) {
    return null;
  }
  const raw = m[1];
  const full = raw.length === 3 ? raw[0] + raw[0] + raw[1] + raw[1] + raw[2] + raw[2] : raw;
  const toLinear = (ch: number): number => {
    const s = ch / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  };
  const r = toLinear(parseInt(full.slice(0, 2), 16));
  const g = toLinear(parseInt(full.slice(2, 4), 16));
  const b = toLinear(parseInt(full.slice(4, 6), 16));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/**
 * Returns a discrete series color that avoids washed-out high-luminance stops
 * (such as viridis/plasma yellow #fde725) when rendered on light backgrounds.
 */
export function getHighContrastSeriesColor(
  palette: GGPaletteName,
  index: number,
  total: number,
  isDark: boolean
): string {
  const raw = getDiscreteColor(palette, index, total);
  if (!isDark) {
    const lum = hexRelativeLuminance(raw);
    if (lum !== null && lum > 0.58) {
      return HIGH_CONTRAST_LIGHT_BG_SERIES[Math.abs(index) % HIGH_CONTRAST_LIGHT_BG_SERIES.length];
    }
  }
  return raw;
}

export interface CustomRefLineScales {
  xScale?: (value: number) => number;
  yScale?: (value: number) => number;
  yMin?: number;
  yMax?: number;
  xMin?: number;
  xMax?: number;
}

/**
 * Draw optional user-configured horizontal (refLineY) and/or vertical (refLineX)
 * reference lines with optional text labels inside a panel.
 * Respects High Contrast mode and stays 100% CSP-safe.
 */
export function drawCustomReferenceLines(
  parent: SVGGElement,
  rect: GGPanelRect,
  theme: GGThemeTokens,
  styling: GGStylingConfig | undefined,
  scales: CustomRefLineScales,
  highContrast?: HighContrastPalette
): number {
  if (!styling) {
    return 0;
  }
  const hasY = typeof styling.refLineY === "number" && Number.isFinite(styling.refLineY) && typeof scales.yScale === "function";
  const hasX = typeof styling.refLineX === "number" && Number.isFinite(styling.refLineX) && typeof scales.xScale === "function";
  const hasAnn = Boolean(styling.annotationsJson && styling.annotationsJson.trim().length > 0);
  if (!hasY && !hasX && !hasAnn) {
    return 0;
  }

  const lineColor = highContrast?.isHighContrast
    ? (highContrast.hyperlink ?? highContrast.foreground)
    : theme.isDark
      ? "#FBBF24"
      : "#B45309";
  const fontSize = Math.max(8, Math.min(11, theme.fontSizeLabel));
  const group = elSvg("g", { class: "ggbi-custom-ref-lines" });
  let count = 0;

  if (hasY && scales.yScale) {
    const yVal = styling.refLineY as number;
    const py = scales.yScale(yVal);
    if (Number.isFinite(py) && py >= rect.y - 1 && py <= rect.y + rect.height + 1) {
      group.appendChild(
        elSvg("line", {
          class: "ggbi-custom-ref-y",
          x1: safeNum(rect.x),
          y1: safeNum(py),
          x2: safeNum(rect.x + rect.width),
          y2: safeNum(py),
          stroke: lineColor,
          "stroke-width": 1.4,
          "stroke-dasharray": "6,3"
        })
      );
      const labelText = styling.refLineYLabel?.trim() || `Y = ${formatNum(yVal, 2)}`;
      const ly = py - 4 < rect.y + fontSize ? py + fontSize + 2 : py - 4;
      group.appendChild(
        elSvg(
          "text",
          {
            class: "ggbi-custom-ref-y-label",
            x: safeNum(rect.x + rect.width - 4),
            y: safeNum(ly),
            fill: lineColor,
            stroke: theme.panelBackground,
            "stroke-width": 2.5,
            "paint-order": "stroke",
            "font-family": theme.fontFamily,
            "font-size": fontSize,
            "font-weight": "600",
            "text-anchor": "end"
          },
          truncateLabel(labelText, Math.max(8, Math.floor((rect.width * 0.6) / (fontSize * 0.56))))
        )
      );
      count++;
    }
  }

  if (hasX && scales.xScale) {
    const xVal = styling.refLineX as number;
    const px = scales.xScale(xVal);
    if (Number.isFinite(px) && px >= rect.x - 1 && px <= rect.x + rect.width + 1) {
      group.appendChild(
        elSvg("line", {
          class: "ggbi-custom-ref-x",
          x1: safeNum(px),
          y1: safeNum(rect.y),
          x2: safeNum(px),
          y2: safeNum(rect.y + rect.height),
          stroke: lineColor,
          "stroke-width": 1.4,
          "stroke-dasharray": "6,3"
        })
      );
      const labelText = styling.refLineXLabel?.trim() || `X = ${formatNum(xVal, 2)}`;
      const alignEnd = px > rect.x + rect.width * 0.72;
      group.appendChild(
        elSvg(
          "text",
          {
            class: "ggbi-custom-ref-x-label",
            x: safeNum(alignEnd ? px - 4 : px + 4),
            y: safeNum(rect.y + fontSize + 3),
            fill: lineColor,
            stroke: theme.panelBackground,
            "stroke-width": 2.5,
            "paint-order": "stroke",
            "font-family": theme.fontFamily,
            "font-size": fontSize,
            "font-weight": "600",
            "text-anchor": alignEnd ? "end" : "start"
          },
          truncateLabel(labelText, Math.max(8, Math.floor((rect.width * 0.5) / (fontSize * 0.56))))
        )
      );
      count++;
    }
  }

  if (count > 0) {
    parent.appendChild(group);
  }
  count += renderDataAnnotations(parent, rect, theme, styling, scales, highContrast);
  return count;
}

/**
 * Renders data-bound callout annotations (`styling.annotationsJson`) anchored to
 * `(xScale(x), yScale(y))` and positioned collision-free using `@ggbi/repel`.
 */
export function renderDataAnnotations(
  parent: SVGGElement,
  rect: GGPanelRect,
  theme: GGThemeTokens,
  styling: GGStylingConfig | undefined,
  scales: CustomRefLineScales,
  highContrast?: HighContrastPalette
): number {
  if (!styling?.annotationsJson || !scales.xScale || !scales.yScale) {
    return 0;
  }
  const specs = parseAnnotationsJson(styling.annotationsJson);
  if (specs.length === 0) {
    return 0;
  }
  const fontSize = Math.max(8.5, Math.min(11, theme.fontSizeLabel));
  const defaultColor = highContrast?.isHighContrast
    ? (highContrast.hyperlink ?? highContrast.foreground)
    : theme.isDark
      ? "#FBBF24"
      : "#0F172A";

  const valid: Array<{ spec: DataAnnotationSpec; ax: number; ay: number; display: string }> = [];
  for (const spec of specs) {
    const ax = scales.xScale(spec.x);
    const ay = scales.yScale(spec.y);
    if (!Number.isFinite(ax) || !Number.isFinite(ay)) {
      continue;
    }
    if (ax < rect.x - 2 || ax > rect.x + rect.width + 2 || ay < rect.y - 2 || ay > rect.y + rect.height + 2) {
      continue;
    }
    valid.push({ spec, ax, ay, display: truncateLabel(spec.text, 28) });
  }
  if (valid.length === 0) {
    return 0;
  }

  const nodes: LabelNodeInput[] = valid.map((v, idx) => ({
    id: `ann-${idx}`,
    anchorX: v.ax,
    anchorY: v.ay,
    width: estimateTextWidth(v.display, fontSize),
    height: fontSize + 5,
    pointRadius: 5,
    priority: valid.length - idx
  }));

  const metrics = solveRepelWithMetrics(
    nodes,
    {
      left: rect.x + 2,
      top: rect.y + 2,
      right: rect.x + rect.width - 2,
      bottom: rect.y + rect.height - 2
    },
    {
      boxPadding: 5,
      pointPadding: 6,
      force: 1.2,
      forcePull: 0.9,
      maxIter: 400,
      maxTimeMs: 40,
      maxOverlaps: 25,
      minSegmentLength: 4,
      direction: "both",
      seed: 1337
    },
    valid.map((v) => ({ x: v.ax, y: v.ay, radius: 5 }))
  );

  const annGroup = elSvg("g", { class: "ggbi-data-annotations" });
  valid.forEach((v, idx) => {
    const placed = metrics.labels.find((l) => l.id === `ann-${idx}`);
    const col = highContrast?.isHighContrast ? defaultColor : (v.spec.color ?? defaultColor);
    annGroup.appendChild(
      elSvg("circle", {
        class: "ggbi-annotation-anchor",
        cx: safeNum(v.ax),
        cy: safeNum(v.ay),
        r: 3.2,
        fill: col,
        stroke: theme.panelBackground,
        "stroke-width": 1.2
      })
    );
    if (!placed || !placed.visible || !Number.isFinite(placed.x) || !Number.isFinite(placed.y)) {
      return;
    }
    if (placed.segment) {
      annGroup.appendChild(
        elSvg("line", {
          class: "ggbi-annotation-leader",
          x1: safeNum(placed.segment.x1),
          y1: safeNum(placed.segment.y1),
          x2: safeNum(placed.segment.x2),
          y2: safeNum(placed.segment.y2),
          stroke: col,
          "stroke-width": 1.1,
          "stroke-dasharray": "2,2"
        })
      );
    }
    const label = elSvg(
      "text",
      {
        class: "ggbi-repel-text ggbi-annotation-text",
        x: safeNum(placed.x),
        y: safeNum(placed.y + fontSize * 0.34),
        fill: col,
        stroke: theme.panelBackground,
        "stroke-width": 3,
        "font-family": theme.fontFamily,
        "font-size": fontSize,
        "font-weight": "700",
        "text-anchor": "middle"
      },
      v.display
    );
    label.style.paintOrder = "stroke fill";
    annGroup.appendChild(label);
  });

  parent.appendChild(annGroup);
  return valid.length;
}

/**
 * Create a continuous Y scale honoring Axis & Reference Lines styling:
 * `yMin` / `yMax` overrides, `yScaleType` (`linear` | `log10` | `sqrt`), and `reverseY`.
 */
export function createStyledYScale(
  autoDomain: readonly [number, number],
  rangeBottom: number,
  rangeTop: number,
  styling?: GGStylingConfig
): ContinuousScale {
  let d0 =
    typeof styling?.yMin === "number" && Number.isFinite(styling.yMin)
      ? styling.yMin
      : autoDomain[0];
  let d1 =
    typeof styling?.yMax === "number" && Number.isFinite(styling.yMax)
      ? styling.yMax
      : autoDomain[1];
  if (!Number.isFinite(d0) || !Number.isFinite(d1) || d1 <= d0) {
    d0 = autoDomain[0];
    d1 = autoDomain[1];
  }

  const effectiveRange: readonly [number, number] = styling?.reverseY
    ? [rangeTop, rangeBottom]
    : [rangeBottom, rangeTop];

  const mode = styling?.yScaleType ?? "linear";
  if (mode === "log10") {
    const posMin = d0 > 0 ? d0 : d1 > 0 ? Math.min(d1 * 0.01, 1) : 1;
    const posMax = d1 > posMin ? d1 : posMin * 10;
    return createLog10Scale([posMin, posMax], effectiveRange);
  }
  if (mode === "sqrt") {
    const sqMin = d0 >= 0 ? d0 : 0;
    const sqMax = d1 > sqMin ? d1 : sqMin + 1;
    return createSqrtScale([sqMin, sqMax], effectiveRange);
  }
  return createLinearScale([d0, d1], effectiveRange);
}

/**
 * Draw concise numeric value labels above plotted marks when `styling.showDataLabels` is enabled.
 * Automatically caps at 120 labels and hides on ultra-compact tiles to stay readable.
 */
export function drawValueDataLabels(
  parent: SVGGElement,
  items: ReadonlyArray<{ x: number; y: number; value: number | string; offsetY?: number }>,
  rect: GGPanelRect,
  theme: GGThemeTokens,
  styling?: GGStylingConfig,
  highContrast?: HighContrastPalette
): number {
  if (!styling?.showDataLabels || rect.width < 120 || rect.height < 80 || items.length === 0) {
    return 0;
  }
  const group = elSvg("g", { class: "ggbi-data-labels", "pointer-events": "none" });
  const fontSize = Math.max(7.5, Math.min(10, theme.fontSizeLabel - 1));
  const fill = highContrast?.isHighContrast ? highContrast.foreground : theme.textPrimary;
  const maxCount = Math.min(items.length, 120);
  const step = Math.max(1, Math.ceil(items.length / maxCount));
  let drawn = 0;

  for (let i = 0; i < items.length; i += step) {
    const it = items[i];
    if (!Number.isFinite(it.x) || !Number.isFinite(it.y)) {
      continue;
    }
    const text = typeof it.value === "number" ? formatNum(it.value, 2) : it.value;
    if (!text || text === "—") {
      continue;
    }
    const dy = it.offsetY ?? -6;
    const ly = Math.max(rect.y + fontSize + 1, Math.min(rect.y + rect.height - 2, it.y + dy));
    group.appendChild(
      elSvg(
        "text",
        {
          class: "ggbi-data-label",
          x: safeNum(it.x),
          y: safeNum(ly),
          fill,
          stroke: theme.panelBackground,
          "stroke-width": 2.2,
          "paint-order": "stroke",
          "font-family": theme.fontFamily,
          "font-size": fontSize,
          "font-weight": "600",
          "text-anchor": "middle"
        },
        truncateLabel(text, 10)
      )
    );
    drawn++;
  }

  if (drawn > 0) {
    parent.appendChild(group);
  }
  return drawn;
}

/**
 * Make a discrete legend entry clickable to cross-filter / highlight all rows in that category.
 */
export function attachLegendSelection<TSelectionId>(
  node: Element,
  categoryLabel: string,
  matchingIds: readonly TSelectionId[],
  callbacks: RenderChartCallbacks<TSelectionId>
): void {
  if (
    callbacks.allowInteractions === false ||
    matchingIds.length === 0 ||
    typeof callbacks.onSelectMany !== "function"
  ) {
    return;
  }
  node.setAttribute("role", "button");
  node.setAttribute("tabindex", "0");
  node.setAttribute("aria-label", `Filter by ${categoryLabel} (${matchingIds.length} rows)`);
  node.setAttribute("data-legend-category", categoryLabel);
  if (node instanceof SVGElement || node instanceof HTMLElement) {
    node.style.cursor = "pointer";
  }

  const allSelected =
    typeof callbacks.isSelected === "function" &&
    matchingIds.every((id) => callbacks.isSelected!(id));
  const anyActive = typeof callbacks.hasActiveSelection === "function" && callbacks.hasActiveSelection();
  if (anyActive && !allSelected) {
    node.setAttribute("opacity", "0.45");
  }

  const trigger = (evt: Event, multiSelect: boolean): void => {
    evt.stopPropagation();
    callbacks.onSelectMany?.(matchingIds.slice(), multiSelect);
  };
  node.addEventListener("click", (evt: Event) => {
    const me = evt as MouseEvent;
    trigger(evt, Boolean(me.ctrlKey || me.metaKey));
  });
  node.addEventListener("keydown", (evt: Event) => {
    const ke = evt as KeyboardEvent;
    if (ke.key === "Enter" || ke.key === " ") {
      ke.preventDefault();
      trigger(evt, Boolean(ke.ctrlKey || ke.metaKey));
    }
  });
}
