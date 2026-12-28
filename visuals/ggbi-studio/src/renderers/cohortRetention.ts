import { computeCohortRetention } from "@ggbi/network";
import { getContinuousColor, type GGDataRow } from "@ggbi/core";
import {
  attachMarkInteractivity,
  elSvg,
  formatNum,
  safeNum,
  truncateLabel
} from "./svgHelpers";
import type { PanelRenderContext, PanelRenderResult } from "./types";

function toTrimmedString(value: GGDataRow["x"] | GGDataRow["color"] | GGDataRow["label"]): string {
  if (value === null || value === undefined) return "";
  if (value instanceof Date) return value.toISOString().slice(0, 10);
  return String(value).trim();
}

function getContrastText(hexColor: string): string {
  const m = /^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/.exec(hexColor.trim());
  if (!m) return "#FFFFFF";
  const raw = m[1];
  const full = raw.length === 3 ? raw[0] + raw[0] + raw[1] + raw[1] + raw[2] + raw[2] : raw;
  const toLinear = (ch: number): number => {
    const s = ch / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  };
  const lum =
    0.2126 * toLinear(parseInt(full.slice(0, 2), 16)) +
    0.7152 * toLinear(parseInt(full.slice(2, 4), 16)) +
    0.0722 * toLinear(parseInt(full.slice(4, 6), 16));
  return lum > 0.4 ? "#111827" : "#FFFFFF";
}

function getHcShade(t: number, isLightBg: boolean): string {
  const clamped = Math.max(0, Math.min(1, t));
  const v = isLightBg
    ? Math.round(240 - clamped * 215)
    : Math.round(30 + clamped * 215);
  const hex = v.toString(16).padStart(2, "0");
  return `#${hex}${hex}${hex}`;
}

function sanitizeId(raw: string): string {
  return raw.replace(/[^a-zA-Z0-9_-]/g, "_");
}

function drawEmptyState(
  panelGroup: SVGGElement,
  panelRect: PanelRenderContext["panelRect"],
  theme: PanelRenderContext["theme"],
  message: string
): PanelRenderResult {
  panelGroup.appendChild(
    elSvg("rect", {
      class: "ggbi-panel-bg",
      x: safeNum(panelRect.x),
      y: safeNum(panelRect.y),
      width: Math.max(0, safeNum(panelRect.width)),
      height: Math.max(0, safeNum(panelRect.height)),
      fill: theme.panelBackground,
      stroke: theme.panelBorderWidth > 0 ? theme.panelBorder : "none",
      "stroke-width": theme.panelBorderWidth
    })
  );
  panelGroup.appendChild(
    elSvg(
      "text",
      {
        class: "ggbi-empty-state",
        x: safeNum(panelRect.x + panelRect.width * 0.5),
        y: safeNum(panelRect.y + panelRect.height * 0.5),
        fill: theme.textSecondary,
        "font-family": theme.fontFamily,
        "font-size": panelRect.width < 320 ? 10 : 12,
        "text-anchor": "middle",
        "dominant-baseline": "middle"
      },
      message
    )
  );
  return { renderMode: "svg", markCount: 0, visibleLabelCount: 0 };
}

export function renderCohortRetention<TSelectionId>(
  ctx: PanelRenderContext<TSelectionId>
): PanelRenderResult {
  const { panelGroup, defs, panelRect, panelId, rows, spec, theme, highContrast, callbacks, columnLabels } = ctx;
  const isHC = Boolean(highContrast?.isHighContrast);
  const hcBgIsLight = highContrast?.background?.toLowerCase() === "#ffffff";

  const records: Array<{ cohort: string; period: string | number; value: number }> = [];
  const rowLookup = new Map<string, GGDataRow<TSelectionId>>();

  for (let i = 0; i < rows.length; i++) {
    const row = rows[i];
    if (typeof row.y !== "number" || !Number.isFinite(row.y) || row.y < 0) continue;
    const cohort = toTrimmedString(row.color) || toTrimmedString(row.label) || "Cohort";
    const period: string | number | null =
      typeof row.x === "number" && Number.isFinite(row.x)
        ? row.x
        : toTrimmedString(row.x) || null;
    if (period === null) continue;

    records.push({ cohort, period, value: row.y });
    const key = `${cohort}\u0000${String(period)}`;
    if (!rowLookup.has(key)) rowLookup.set(key, row);
  }

  const cohortData = computeCohortRetention(records);
  if (cohortData.rows.length === 0 || cohortData.periods.length === 0) {
    return drawEmptyState(
      panelGroup,
      panelRect,
      theme,
      "Bind Period (X), Cohort (Color/Label), and Active Count (Y)"
    );
  }

  panelGroup.appendChild(
    elSvg("rect", {
      class: "ggbi-panel-bg",
      x: safeNum(panelRect.x),
      y: safeNum(panelRect.y),
      width: Math.max(0, safeNum(panelRect.width)),
      height: Math.max(0, safeNum(panelRect.height)),
      fill: theme.panelBackground,
      stroke: theme.panelBorderWidth > 0 ? theme.panelBorder : "none",
      "stroke-width": theme.panelBorderWidth
    })
  );

  const isCompact = panelRect.width < 340 || panelRect.height < 210;
  const colCount = cohortData.periods.length;
  const rowCount = cohortData.rows.length;
  const totalGridRows = rowCount + 1; // +1 for weighted average row

  const leftPad = isCompact ? 56 : Math.min(138, Math.max(82, panelRect.width * 0.18));
  const rightPad = isCompact ? 8 : panelRect.width >= 420 ? 52 : 12;
  const topPad = isCompact ? 22 : 30;
  const bottomPad = isCompact ? 10 : 16;

  const gx = panelRect.x + leftPad;
  const gy = panelRect.y + topPad;
  const gw = Math.max(24, panelRect.width - leftPad - rightPad);
  const gh = Math.max(24, panelRect.height - topPad - bottomPad);

  const cellW = gw / colCount;
  const avgGap = isCompact ? 3 : 6;
  const cellH = Math.max(8, (gh - avgGap) / totalGridRows);

  const getCellFill = (pct: number): string => {
    const t = Math.max(0, Math.min(1, pct / 100));
    if (isHC) {
      return getHcShade(t, hcBgIsLight);
    }
    return getContinuousColor(spec.palette, t);
  };

  // Top period headers
  const headerFont = isCompact ? 8 : Math.min(10.5, Math.max(8.5, cellW * 0.24));
  const headerG = elSvg("g", { class: "ggbi-cohort-headers" });
  let visibleLabelCount = 0;

  for (let p = 0; p < colCount; p++) {
    const lbl = cohortData.periodLabels[p];
    const maxChars = Math.max(2, Math.floor(cellW / (headerFont * 0.56)));
    headerG.appendChild(
      elSvg(
        "text",
        {
          class: "ggbi-cohort-period-header",
          x: safeNum(gx + (p + 0.5) * cellW),
          y: safeNum(gy - 7),
          fill: theme.textPrimary,
          "font-family": theme.fontFamily,
          "font-size": headerFont,
          "font-weight": "700",
          "text-anchor": "middle"
        },
        truncateLabel(lbl, maxChars)
      )
    );
    visibleLabelCount += 1;
  }
  panelGroup.appendChild(headerG);

  // Cohort rows + triangular cells
  const cellsG = elSvg("g", { class: "ggbi-cohort-cells" });
  const rowFont = isCompact ? 8 : Math.min(10.5, Math.max(8.5, cellH * 0.45));
  const cellFont = isCompact ? 7.5 : Math.min(10.5, Math.max(8, Math.min(cellW * 0.24, cellH * 0.42)));
  let markCount = 0;

  for (let r = 0; r < rowCount; r++) {
    const cRow = cohortData.rows[r];
    const ry = gy + r * cellH;
    const labelText = isCompact
      ? truncateLabel(cRow.cohort, 9)
      : `${truncateLabel(cRow.cohort, 14)} (n=${formatNum(cRow.baseSize, 0)})`;

    cellsG.appendChild(
      elSvg(
        "text",
        {
          class: "ggbi-cohort-row-label",
          x: safeNum(gx - 7),
          y: safeNum(ry + cellH * 0.5 + rowFont * 0.34),
          fill: theme.textPrimary,
          "font-family": theme.fontFamily,
          "font-size": rowFont,
          "font-weight": "600",
          "text-anchor": "end"
        },
        labelText
      )
    );
    visibleLabelCount += 1;

    for (let p = 0; p < colCount; p++) {
      const cell = cohortData.matrix[r][p];
      const cx = gx + p * cellW;
      if (cell === null) {
        cellsG.appendChild(
          elSvg("rect", {
            class: "ggbi-cohort-cell-empty",
            x: safeNum(cx + 0.75),
            y: safeNum(ry + 0.75),
            width: Math.max(0, cellW - 1.5),
            height: Math.max(0, cellH - 1.5),
            fill: "none",
            stroke: isHC ? (highContrast?.foreground ?? "#FFFFFF") : theme.gridMinor,
            "stroke-width": 0.4,
            opacity: 0.35
          })
        );
        continue;
      }

      const fill = getCellFill(cell.retentionPct);
      const textFill = getContrastText(fill);
      const rectEl = elSvg("rect", {
        class: "ggbi-cohort-cell",
        x: safeNum(cx + 0.75),
        y: safeNum(ry + 0.75),
        width: Math.max(0, cellW - 1.5),
        height: Math.max(0, cellH - 1.5),
        rx: Math.min(2.5, cellW * 0.08, cellH * 0.12),
        fill,
        stroke: isHC ? (highContrast?.background ?? "#000000") : theme.panelBackground,
        "stroke-width": isHC ? 1 : 0.8,
        "data-cohort": cell.cohort,
        "data-period": cell.periodLabel
      });

      const refRow =
        rowLookup.get(`${cell.cohort}\u0000${cell.periodLabel}`) ??
        rowLookup.get(`${cell.cohort}\u0000${String(cell.period)}`);
      if (refRow) {
        attachMarkInteractivity(rectEl, {
          rowIndex: refRow.rowIndex,
          ariaLabel: `${cell.cohort}, ${cell.periodLabel}: ${cell.retentionPct.toFixed(1)}% (${formatNum(cell.value, 0)} of ${formatNum(cRow.baseSize, 0)})`,
          selectionId: refRow.selectionId,
          tooltip: {
            items: [
              { displayName: columnLabels.color ?? "Cohort", value: cell.cohort },
              { displayName: columnLabels.x ?? "Period", value: cell.periodLabel },
              { displayName: "Retention", value: `${cell.retentionPct.toFixed(1)}%` },
              { displayName: columnLabels.y ?? "Retained", value: formatNum(cell.value, 0) },
              { displayName: "Base Size (n)", value: formatNum(cRow.baseSize, 0) }
            ],
            selectionId: refRow.selectionId
          },
          callbacks,
          theme,
          highContrast,
          baseOpacity: 0.96
        });
      }
      cellsG.appendChild(rectEl);
      markCount += 1;

      if (cellW >= 24 && cellH >= 13) {
        const pctStr =
          cellW < 36 || cell.retentionPct === 100
            ? `${Math.round(cell.retentionPct)}%`
            : `${cell.retentionPct.toFixed(1)}%`;
        cellsG.appendChild(
          elSvg(
            "text",
            {
              class: "ggbi-cohort-cell-label",
              x: safeNum(cx + cellW * 0.5),
              y: safeNum(ry + cellH * 0.5 + cellFont * 0.34),
              fill: textFill,
              "font-family": theme.fontFamily,
              "font-size": cellFont,
              "font-weight": "600",
              "text-anchor": "middle",
              "pointer-events": "none"
            },
            pctStr
          )
        );
        visibleLabelCount += 1;
      }
    }
  }

  // Separator line & bottom weighted-average row
  const avgY = gy + rowCount * cellH + avgGap;
  cellsG.appendChild(
    elSvg("line", {
      class: "ggbi-cohort-avg-divider",
      x1: safeNum(panelRect.x + 8),
      y1: safeNum(avgY - avgGap * 0.5),
      x2: safeNum(gx + gw),
      y2: safeNum(avgY - avgGap * 0.5),
      stroke: theme.axisLine,
      "stroke-width": 1.2
    })
  );

  cellsG.appendChild(
    elSvg(
      "text",
      {
        class: "ggbi-cohort-avg-label",
        x: safeNum(gx - 7),
        y: safeNum(avgY + cellH * 0.5 + rowFont * 0.34),
        fill: theme.textPrimary,
        "font-family": theme.fontFamily,
        "font-size": rowFont,
        "font-weight": "700",
        "text-anchor": "end"
      },
      isCompact ? "Avg" : `Avg (n=${formatNum(cohortData.overallBaseSize, 0)})`
    )
  );
  visibleLabelCount += 1;

  for (let p = 0; p < colCount; p++) {
    const avg = cohortData.averageCurve[p];
    const cx = gx + p * cellW;
    const fill = getCellFill(avg.weightedRetentionPct);
    const textFill = getContrastText(fill);

    const avgEl = elSvg("rect", {
      class: "ggbi-cohort-avg-cell",
      x: safeNum(cx + 0.75),
      y: safeNum(avgY + 0.75),
      width: Math.max(0, cellW - 1.5),
      height: Math.max(0, cellH - 1.5),
      rx: Math.min(2.5, cellW * 0.08, cellH * 0.12),
      fill,
      stroke: isHC ? (highContrast?.foreground ?? "#FFFFFF") : theme.textPrimary,
      "stroke-width": 1
    });

    if (rows[0]) {
      attachMarkInteractivity(avgEl, {
        rowIndex: rows[0].rowIndex,
        ariaLabel: `Weighted average at ${avg.periodLabel}: ${avg.weightedRetentionPct.toFixed(1)}% across ${avg.cohortCount} cohorts`,
        selectionId: rows[0].selectionId,
        tooltip: {
          items: [
            { displayName: "Row", value: "Weighted Average" },
            { displayName: columnLabels.x ?? "Period", value: avg.periodLabel },
            { displayName: "Retention", value: `${avg.weightedRetentionPct.toFixed(1)}%` },
            { displayName: "Total Retained", value: formatNum(avg.totalValue, 0) },
            { displayName: "Cohorts Included", value: String(avg.cohortCount) }
          ],
          selectionId: rows[0].selectionId
        },
        callbacks,
        theme,
        highContrast,
        baseOpacity: 0.96
      });
    }
    cellsG.appendChild(avgEl);
    markCount += 1;

    if (cellW >= 24 && cellH >= 13) {
      const pctStr =
        cellW < 36 || avg.weightedRetentionPct === 100
          ? `${Math.round(avg.weightedRetentionPct)}%`
          : `${avg.weightedRetentionPct.toFixed(1)}%`;
      cellsG.appendChild(
        elSvg(
          "text",
          {
            class: "ggbi-cohort-avg-cell-label",
            x: safeNum(cx + cellW * 0.5),
            y: safeNum(avgY + cellH * 0.5 + cellFont * 0.34),
            fill: textFill,
            "font-family": theme.fontFamily,
            "font-size": cellFont,
            "font-weight": "700",
            "text-anchor": "middle",
            "pointer-events": "none"
          },
          pctStr
        )
      );
      visibleLabelCount += 1;
    }
  }

  panelGroup.appendChild(cellsG);

  // Continuous colorbar legend on wider viewports
  if (!isCompact && panelRect.width >= 420) {
    const gradId = `ggbi-cohort-grad-${sanitizeId(panelId)}`;
    const grad = elSvg("linearGradient", { id: gradId, x1: "0%", y1: "100%", x2: "0%", y2: "0%" });
    for (let s = 0; s <= 4; s++) {
      const frac = s / 4;
      grad.appendChild(
        elSvg("stop", {
          offset: `${Math.round(frac * 100)}%`,
          "stop-color": getCellFill(frac * 100)
        })
      );
    }
    defs.appendChild(grad);

    const lx = gx + gw + 10;
    const ly = gy;
    const lw = 10;
    const lh = Math.max(40, Math.min(180, gh));
    const legG = elSvg("g", { class: "ggbi-cohort-legend" });
    legG.appendChild(
      elSvg("rect", {
        x: lx,
        y: ly,
        width: lw,
        height: lh,
        rx: 2,
        fill: `url(#${gradId})`,
        stroke: isHC ? (highContrast?.foreground ?? "#FFFFFF") : theme.gridMajor,
        "stroke-width": 0.7
      })
    );
    legG.appendChild(
      elSvg(
        "text",
        {
          x: lx + lw + 4,
          y: ly + 8,
          fill: theme.textSecondary,
          "font-family": theme.fontFamily,
          "font-size": 8.5
        },
        "100%"
      )
    );
    legG.appendChild(
      elSvg(
        "text",
        {
          x: lx + lw + 4,
          y: ly + lh,
          fill: theme.textSecondary,
          "font-family": theme.fontFamily,
          "font-size": 8.5
        },
        "0%"
      )
    );
    panelGroup.appendChild(legG);
  }

  return { renderMode: "svg", markCount, visibleLabelCount };
}
