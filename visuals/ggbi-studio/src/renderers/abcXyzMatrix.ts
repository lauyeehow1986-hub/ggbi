import { createLinearScale, getContinuousColor, type GGDataRow } from "@ggbi/core";
import {
  computeAbcXyzMatrix,
  type AbcXyzCellSummary,
  type AbcXyzItem,
  type AbcXyzSkuInput
} from "@ggbi/esg-ops";
import {
  attachMarkInteractivity,
  elSvg,
  formatNum,
  formatPbiValue,
  getHighContrastSeriesColor,
  safeNum,
  toNumericX,
  truncateLabel
} from "./svgHelpers";
import type { PanelRenderContext, PanelRenderResult, TooltipItem } from "./types";

const ABC_ROWS: ReadonlyArray<{ key: "A" | "B" | "C"; desc: string }> = [
  { key: "A", desc: "Top 80% val" },
  { key: "B", desc: "Next 15% val" },
  { key: "C", desc: "Bottom 5% val" }
];

const XYZ_COLS: ReadonlyArray<{ key: "X" | "Y" | "Z"; desc: string }> = [
  { key: "X", desc: "CV ≤ 0.5" },
  { key: "Y", desc: "0.5 < CV ≤ 1" },
  { key: "Z", desc: "CV > 1.0" }
];

function parseColorRgb(color: string): [number, number, number] | null {
  const hex = /^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/.exec(color.trim());
  if (hex) {
    const raw = hex[1];
    const full = raw.length === 3 ? raw[0] + raw[0] + raw[1] + raw[1] + raw[2] + raw[2] : raw;
    return [
      parseInt(full.slice(0, 2), 16),
      parseInt(full.slice(2, 4), 16),
      parseInt(full.slice(4, 6), 16)
    ];
  }
  const rgb = /^rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/i.exec(color.trim());
  if (rgb) {
    return [Number(rgb[1]), Number(rgb[2]), Number(rgb[3])];
  }
  return null;
}

function relativeLuminance(rgb: [number, number, number]): number {
  const toLin = (ch: number): number => {
    const s = Math.max(0, Math.min(255, ch)) / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  };
  return 0.2126 * toLin(rgb[0]) + 0.7152 * toLin(rgb[1]) + 0.0722 * toLin(rgb[2]);
}

function pickContrastText(bg: string, fallback: string): string {
  const rgb = parseColorRgb(bg);
  if (!rgb) return fallback;
  return relativeLuminance(rgb) > 0.42 ? "#0F172A" : "#F8FAFC";
}

function mixHex(baseHex: string, targetHex: string, t: number): string {
  const clamped = Math.max(0, Math.min(1, t));
  const a = parseColorRgb(baseHex) ?? [255, 255, 255];
  const b = parseColorRgb(targetHex) ?? [14, 116, 144];
  const r = Math.round(a[0] + (b[0] - a[0]) * clamped);
  const g = Math.round(a[1] + (b[1] - a[1]) * clamped);
  const bl = Math.round(a[2] + (b[2] - a[2]) * clamped);
  return `rgb(${r}, ${g}, ${bl})`;
}

function renderEmpty(
  ctx: PanelRenderContext<unknown>,
  message: string
): PanelRenderResult {
  const { panelGroup, panelRect, theme } = ctx;
  const isCompact = panelRect.width < 260 || panelRect.height < 140;
  panelGroup.appendChild(
    elSvg("rect", {
      class: "ggbi-panel-bg",
      x: safeNum(panelRect.x),
      y: safeNum(panelRect.y),
      width: Math.max(0, safeNum(panelRect.width)),
      height: Math.max(0, safeNum(panelRect.height)),
      fill: theme.panelBackground,
      stroke: theme.panelBorderWidth > 0 ? theme.panelBorder : "none",
      "stroke-width": theme.panelBorderWidth > 0 ? theme.panelBorderWidth : 0
    })
  );
  panelGroup.appendChild(
    elSvg(
      "text",
      {
        class: "ggbi-empty-state",
        x: safeNum(panelRect.x + panelRect.width * 0.5),
        y: safeNum(panelRect.y + panelRect.height * 0.5),
        fill: theme.textMuted,
        "font-family": theme.fontFamily,
        "font-size": isCompact ? 9 : theme.fontSizeLabel,
        "text-anchor": "middle"
      },
      message
    )
  );
  return { renderMode: "svg", markCount: 0, visibleLabelCount: 0 };
}

export function renderAbcXyzMatrix<TSelectionId>(
  ctx: PanelRenderContext<TSelectionId>
): PanelRenderResult {
  const {
    panelGroup,
    panelRect,
    rows,
    spec,
    theme,
    columnLabels,
    columnFormats,
    highContrast,
    callbacks
  } = ctx;

  const inputs: AbcXyzSkuInput[] = [];
  const rowByIndex = new Map<number, GGDataRow<TSelectionId>>();

  for (let i = 0; i < rows.length; i++) {
    const row = rows[i];
    const skuRaw = row.x !== null && row.x !== undefined ? String(row.x).trim() : "";
    const annualValue = typeof row.y === "number" ? row.y : Number(row.y);
    const cv =
      typeof row.y2 === "number" && Number.isFinite(row.y2)
        ? row.y2
        : toNumericX(row.y2 as unknown as GGDataRow["x"]);
    if (!skuRaw || !Number.isFinite(annualValue) || annualValue <= 0 || cv === null || !Number.isFinite(cv) || cv < 0) {
      continue;
    }
    const category =
      row.color !== null && row.color !== undefined && String(row.color).trim() !== ""
        ? String(row.color).trim()
        : undefined;
    inputs.push({ sku: skuRaw, annualValue, cv, category, rowIndex: i });
    rowByIndex.set(i, row);
  }

  const result = computeAbcXyzMatrix(inputs);
  if (!result || result.totalSkus === 0) {
    return renderEmpty(
      ctx as PanelRenderContext<unknown>,
      "Bind X (SKU ID), Y (annual value > 0), and Y2 (demand CV ≥ 0)"
    );
  }

  const hc = Boolean(highContrast?.isHighContrast);
  const isCompact = panelRect.width < 340 || panelRect.height < 210;
  const isTiny = panelRect.width < 260 || panelRect.height < 165;

  // Panel background
  panelGroup.appendChild(
    elSvg("rect", {
      class: "ggbi-panel-bg",
      x: safeNum(panelRect.x),
      y: safeNum(panelRect.y),
      width: Math.max(0, safeNum(panelRect.width)),
      height: Math.max(0, safeNum(panelRect.height)),
      fill: theme.panelBackground
    })
  );

  const headerH = isTiny ? 18 : 24;
  const leftAxisW = isTiny ? 24 : isCompact ? 34 : 62;
  const bottomAxisH = isTiny ? 18 : isCompact ? 24 : 34;
  const padRight = 6;
  const padBottom = 4;
  const gap = isTiny ? 2 : isCompact ? 4 : 6;

  // Top KPI pill bar
  const kpiText = `SKUs: ${formatNum(result.totalSkus, 0)} | AX: ${formatNum(result.axValuePct, 1)}% | AZ: ${result.azCount}`;
  const kpiFont = isTiny ? 8 : isCompact ? 9 : 10;
  const kpiW = Math.min(panelRect.width - 8, Math.max(118, kpiText.length * kpiFont * 0.57 + 16));
  const kpiH = isTiny ? 14 : 18;
  const kpiX = panelRect.x + panelRect.width - kpiW - 2;
  const kpiY = panelRect.y + 1;

  if (panelRect.width >= 320) {
    panelGroup.appendChild(
      elSvg(
        "text",
        {
          class: "ggbi-abcxyz-subtitle",
          x: safeNum(panelRect.x + leftAxisW),
          y: safeNum(kpiY + kpiH * 0.72),
          fill: theme.textSecondary,
          "font-family": theme.fontFamily,
          "font-size": isCompact ? 8.5 : 10,
          "font-weight": "600"
        },
        truncateLabel("ABC (Value) × XYZ (Demand Variability)", Math.floor((panelRect.width - leftAxisW - kpiW - 12) / 5.6))
      )
    );
  }

  panelGroup.appendChild(
    elSvg("rect", {
      class: "ggbi-kpi-pill-bg",
      x: safeNum(kpiX),
      y: safeNum(kpiY),
      width: safeNum(kpiW),
      height: safeNum(kpiH),
      rx: 9,
      fill: hc ? (highContrast?.background ?? theme.panelBackground) : theme.isDark ? "#1E293B" : "#F1F5F9",
      stroke: hc ? (highContrast?.foreground ?? theme.axisLine) : theme.panelBorder,
      "stroke-width": 1
    })
  );
  panelGroup.appendChild(
    elSvg(
      "text",
      {
        class: "ggbi-kpi-pill-text",
        x: safeNum(kpiX + kpiW * 0.5),
        y: safeNum(kpiY + kpiH * 0.72),
        fill: hc ? (highContrast?.foreground ?? theme.textPrimary) : theme.textPrimary,
        "font-family": theme.fontFamily,
        "font-size": kpiFont,
        "font-weight": "600",
        "text-anchor": "middle"
      },
      kpiText
    )
  );

  const gridX = panelRect.x + leftAxisW;
  const gridY = panelRect.y + headerH;
  const gridW = Math.max(30, panelRect.width - leftAxisW - padRight);
  const gridH = Math.max(30, panelRect.height - headerH - bottomAxisH - padBottom);
  const tileW = Math.max(8, (gridW - gap * 2) / 3);
  const tileH = Math.max(8, (gridH - gap * 2) / 3);

  // Group items by cell for tooltips and optional mini bubbles
  const itemsByCell = new Map<string, AbcXyzItem[]>();
  const categoriesSet = new Set<string>();
  for (const item of result.items) {
    const arr = itemsByCell.get(item.cell) ?? [];
    arr.push(item);
    itemsByCell.set(item.cell, arr);
    categoriesSet.add(item.category);
  }
  const categories = Array.from(categoriesSet).sort();
  const cellMap = new Map<string, AbcXyzCellSummary>();
  let maxCellPct = 0;
  for (const c of result.cells) {
    cellMap.set(c.cell, c);
    if (c.valuePct > maxCellPct) maxCellPct = c.valuePct;
  }

  const intensityScale = createLinearScale([0, Math.max(1, maxCellPct)], [0.12, 0.92]);
  const gridGroup = elSvg("g", { class: "ggbi-abcxyz-grid" });
  let markCount = 0;

  // Row axis labels (A top, B middle, C bottom)
  for (let r = 0; r < ABC_ROWS.length; r++) {
    const rowDef = ABC_ROWS[r];
    const cy = gridY + r * (tileH + gap) + tileH * 0.5;
    gridGroup.appendChild(
      elSvg(
        "text",
        {
          class: "ggbi-abcxyz-row-label",
          x: safeNum(gridX - 8),
          y: safeNum(isCompact ? cy + 4 : cy - 2),
          fill: theme.textPrimary,
          "font-family": theme.fontFamily,
          "font-size": isTiny ? 10 : isCompact ? 12 : 14,
          "font-weight": "700",
          "text-anchor": "end"
        },
        rowDef.key
      )
    );
    if (!isCompact && leftAxisW >= 54) {
      gridGroup.appendChild(
        elSvg(
          "text",
          {
            class: "ggbi-abcxyz-row-sub",
            x: safeNum(gridX - 8),
            y: safeNum(cy + 11),
            fill: theme.textMuted,
            "font-family": theme.fontFamily,
            "font-size": 8.5,
            "text-anchor": "end"
          },
          rowDef.desc
        )
      );
    }
  }

  // Column axis labels (X left, Y middle, Z right)
  for (let c = 0; c < XYZ_COLS.length; c++) {
    const colDef = XYZ_COLS[c];
    const cx = gridX + c * (tileW + gap) + tileW * 0.5;
    const baseY = gridY + gridH + (isTiny ? 12 : 14);
    gridGroup.appendChild(
      elSvg(
        "text",
        {
          class: "ggbi-abcxyz-col-label",
          x: safeNum(cx),
          y: safeNum(baseY),
          fill: theme.textPrimary,
          "font-family": theme.fontFamily,
          "font-size": isTiny ? 10 : isCompact ? 12 : 14,
          "font-weight": "700",
          "text-anchor": "middle"
        },
        colDef.key
      )
    );
    if (!isCompact) {
      gridGroup.appendChild(
        elSvg(
          "text",
          {
            class: "ggbi-abcxyz-col-sub",
            x: safeNum(cx),
            y: safeNum(baseY + 11),
            fill: theme.textMuted,
            "font-family": theme.fontFamily,
            "font-size": 8.5,
            "text-anchor": "middle"
          },
          colDef.desc
        )
      );
    }
  }

  const fmtValue = (v: number): string =>
    columnFormats?.y ? formatPbiValue(v, columnFormats.y, 1) : formatNum(v, 1);

  for (let r = 0; r < 3; r++) {
    for (let c = 0; c < 3; c++) {
      const cellId = `${ABC_ROWS[r].key}${XYZ_COLS[c].key}`;
      const cell = cellMap.get(cellId);
      if (!cell) continue;
      const cellItems = itemsByCell.get(cellId) ?? [];
      const x = gridX + c * (tileW + gap);
      const y = gridY + r * (tileH + gap);
      const isEmpty = cell.skuCount === 0;

      let fill: string;
      let stroke: string;
      let strokeWidth = 1;
      let strokeDash: string | undefined;
      let textColor: string;
      let subTextColor: string;

      if (hc) {
        fill = highContrast?.background ?? theme.panelBackground;
        stroke = highContrast?.foreground ?? theme.axisLine;
        strokeWidth = isEmpty ? 0.8 : 1 + Math.min(3, (cell.valuePct / Math.max(1, maxCellPct)) * 3);
        strokeDash = isEmpty ? "3,3" : undefined;
        textColor = highContrast?.foreground ?? theme.textPrimary;
        subTextColor = highContrast?.foregroundNeutralSecondary ?? textColor;
      } else if (isEmpty) {
        fill = theme.isDark ? "#0F172A" : "#F8FAFC";
        stroke = theme.panelBorder;
        strokeDash = "3,3";
        textColor = theme.textMuted;
        subTextColor = theme.textMuted;
      } else {
        const t = intensityScale.scale(cell.valuePct);
        const sampled = getContinuousColor(spec.palette, t);
        // Gently blend toward panel background on low-share tiles for crisp readability
        fill = t < 0.28 ? mixHex(theme.panelBackground, sampled, 0.45 + t) : sampled;
        stroke = cellId === "AZ" ? "#DC2626" : theme.panelBorder;
        strokeWidth = cellId === "AZ" ? 1.8 : 1;
        textColor = pickContrastText(fill, theme.textPrimary);
        subTextColor = textColor === "#F8FAFC" ? "#E2E8F0" : "#334155";
      }

      const tileGroup = elSvg("g", { class: "ggbi-abcxyz-cell", "data-cell": cellId });
      const tileRect = elSvg("rect", {
        class: "ggbi-abcxyz-tile",
        x: safeNum(x),
        y: safeNum(y),
        width: safeNum(tileW),
        height: safeNum(tileH),
        rx: isTiny ? 3 : 6,
        fill,
        stroke,
        "stroke-width": strokeWidth,
        "stroke-dasharray": strokeDash
      });

      const repRow =
        cellItems.length > 0
          ? rowByIndex.get(cellItems[0].rowIndex) ?? rows[0]
          : rows[0];

      const tooltipItems: TooltipItem[] = [
        { displayName: "Matrix Cell", value: cell.cell },
        { displayName: "Replenishment Policy", value: cell.policy },
        { displayName: "SKU Count", value: String(cell.skuCount) },
        { displayName: columnLabels.y ? `Total ${columnLabels.y}` : "Annual Value", value: fmtValue(cell.valueSum) },
        { displayName: "% of Total Value", value: `${formatNum(cell.valuePct, 1)}%` }
      ];
      if (cellItems.length > 0) {
        const preview = cellItems
          .slice(0, 3)
          .map((it) => `${it.sku} (${fmtValue(it.annualValue)})`)
          .join(", ");
        tooltipItems.push({ displayName: "Top SKUs", value: preview });
      }

      if (repRow) {
        attachMarkInteractivity(tileRect, {
          rowIndex: cellItems[0]?.rowIndex ?? 0,
          ariaLabel: `Cell ${cell.cell}: ${cell.skuCount} SKUs, ${formatNum(cell.valuePct, 1)}% of value, policy ${cell.policy}`,
          selectionId: repRow.selectionId,
          tooltip: { items: tooltipItems, selectionId: repRow.selectionId },
          callbacks,
          theme,
          highContrast,
          baseOpacity: 0.96,
          applyOpacity: !isEmpty
        });
      }

      tileGroup.appendChild(tileRect);
      markCount++;

      // Cell inner typography scaled smoothly by tile height
      const cx = x + tileW * 0.5;
      const cellCodeFont = Math.max(10, Math.min(22, Math.floor(Math.min(tileW * 0.22, tileH * 0.3))));
      const statFont = Math.max(8, Math.min(12.5, Math.floor(tileH * 0.145)));
      const policyFont = Math.max(7.5, Math.min(10.5, Math.floor(tileH * 0.12)));

      if (tileH >= 48) {
        tileGroup.appendChild(
          elSvg(
            "text",
            {
              class: "ggbi-abcxyz-code",
              x: safeNum(x + 8),
              y: safeNum(y + cellCodeFont + 5),
              fill: textColor,
              "font-family": theme.fontFamily,
              "font-size": cellCodeFont,
              "font-weight": "800",
              "pointer-events": "none"
            },
            cell.cell
          )
        );
        tileGroup.appendChild(
          elSvg(
            "text",
            {
              class: "ggbi-abcxyz-pct",
              x: safeNum(x + tileW - 8),
              y: safeNum(y + cellCodeFont + 4),
              fill: textColor,
              "font-family": theme.fontFamily,
              "font-size": Math.max(9, Math.min(15, Math.floor(tileH * 0.2))),
              "font-weight": "700",
              "text-anchor": "end",
              "pointer-events": "none"
            },
            `${formatNum(cell.valuePct, 1)}%`
          )
        );

        const countY = y + Math.max(cellCodeFont + statFont + 10, tileH * 0.54);
        tileGroup.appendChild(
          elSvg(
            "text",
            {
              class: "ggbi-abcxyz-count",
              x: safeNum(cx),
              y: safeNum(countY),
              fill: subTextColor,
              "font-family": theme.fontFamily,
              "font-size": statFont,
              "font-weight": "600",
              "text-anchor": "middle",
              "pointer-events": "none"
            },
            `${cell.skuCount} ${cell.skuCount === 1 ? "SKU" : "SKUs"}`
          )
        );

        if (tileH >= 68 && tileW >= 72) {
          const maxPolicyChars = Math.max(8, Math.floor((tileW - 14) / (policyFont * 0.55)));
          tileGroup.appendChild(
            elSvg(
              "text",
              {
                class: "ggbi-abcxyz-policy",
                x: safeNum(cx),
                y: safeNum(countY + policyFont + 5),
                fill: subTextColor,
                "font-family": theme.fontFamily,
                "font-size": policyFont,
                "font-weight": "500",
                "text-anchor": "middle",
                opacity: 0.92,
                "pointer-events": "none"
              },
              truncateLabel(cell.policy, maxPolicyChars)
            )
          );
        }

        // Spacious tiles display up to 8 mini SKU bubbles colored by category
        if (!isEmpty && tileH >= 96 && tileW >= 100) {
          const maxDots = Math.min(8, cellItems.length);
          const dotR = Math.max(3, Math.min(5, tileW * 0.032));
          const dotGap = dotR * 2 + 4;
          const totalDotsW = maxDots * dotGap - 4;
          const startDotX = cx - totalDotsW * 0.5 + dotR;
          const dotY = y + tileH - dotR - 8;

          for (let d = 0; d < maxDots; d++) {
            const it = cellItems[d];
            const catIdx = Math.max(0, categories.indexOf(it.category));
            const dotFill = hc
              ? (highContrast?.foreground ?? theme.textPrimary)
              : getHighContrastSeriesColor(spec.palette, catIdx, Math.max(1, categories.length), theme.isDark);
            const dotEl = elSvg("circle", {
              class: "ggbi-abcxyz-sku-dot",
              cx: safeNum(startDotX + d * dotGap),
              cy: safeNum(dotY),
              r: dotR,
              fill: dotFill,
              stroke: textColor === "#F8FAFC" ? "#0F172A" : "#FFFFFF",
              "stroke-width": 1
            });
            const skuRow = rowByIndex.get(it.rowIndex);
            if (skuRow) {
              attachMarkInteractivity(dotEl, {
                rowIndex: it.rowIndex,
                ariaLabel: `SKU ${it.sku}: ${fmtValue(it.annualValue)}, CV ${formatNum(it.cv, 2)}`,
                selectionId: skuRow.selectionId,
                tooltip: {
                  items: [
                    { displayName: columnLabels.x ?? "SKU", value: it.sku },
                    { displayName: "Cell", value: it.cell },
                    { displayName: columnLabels.y ?? "Annual Value", value: fmtValue(it.annualValue) },
                    { displayName: columnLabels.y2 ?? "Demand CV", value: formatNum(it.cv, 2) },
                    { displayName: "Share", value: `${formatNum(it.sharePct, 2)}%` },
                    { displayName: columnLabels.color ?? "Category", value: it.category }
                  ],
                  selectionId: skuRow.selectionId
                },
                callbacks,
                theme,
                highContrast,
                baseOpacity: 0.95
              });
            }
            tileGroup.appendChild(dotEl);
            markCount++;
          }
        }
      } else {
        // Ultra-compact fallback text centered
        tileGroup.appendChild(
          elSvg(
            "text",
            {
              class: "ggbi-abcxyz-code",
              x: safeNum(cx),
              y: safeNum(y + tileH * 0.45),
              fill: textColor,
              "font-family": theme.fontFamily,
              "font-size": 10,
              "font-weight": "700",
              "text-anchor": "middle",
              "pointer-events": "none"
            },
            cell.cell
          )
        );
        tileGroup.appendChild(
          elSvg(
            "text",
            {
              class: "ggbi-abcxyz-pct",
              x: safeNum(cx),
              y: safeNum(y + tileH * 0.78),
              fill: subTextColor,
              "font-family": theme.fontFamily,
              "font-size": 8,
              "font-weight": "600",
              "text-anchor": "middle",
              "pointer-events": "none"
            },
            `${cell.skuCount} (${formatNum(cell.valuePct, 0)}%)`
          )
        );
      }

      gridGroup.appendChild(tileGroup);
    }
  }

  panelGroup.appendChild(gridGroup);

  return {
    renderMode: "svg",
    markCount,
    visibleLabelCount: 0
  };
}
