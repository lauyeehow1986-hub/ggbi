import { computeMarimekko } from "@ggbi/network";
import type { GGDataRow } from "@ggbi/core";
import {
  buildColorScaleFn,
  attachMarkInteractivity,
  elSvg,
  formatNum,
  safeNum,
  sortCategoryEntries,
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
  return lum > 0.42 ? "#111827" : "#FFFFFF";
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

export function renderMarimekkoMekko<TSelectionId>(
  ctx: PanelRenderContext<TSelectionId>
): PanelRenderResult {
  const { panelGroup, panelRect, rows, spec, theme, highContrast, callbacks, columnLabels } = ctx;
  const isHC = Boolean(highContrast?.isHighContrast);

  const records: Array<{ column: string; segment: string; value: number }> = [];
  const rowLookup = new Map<string, GGDataRow<TSelectionId>>();

  for (let i = 0; i < rows.length; i++) {
    const row = rows[i];
    const column = toTrimmedString(row.x);
    const segRaw = toTrimmedString(row.color);
    const segment = segRaw || toTrimmedString(row.label) || "Total";
    if (!column || typeof row.y !== "number" || !Number.isFinite(row.y) || row.y <= 0) {
      continue;
    }
    records.push({ column, segment, value: row.y });
    const key = `${column}\u0000${segment}`;
    if (!rowLookup.has(key)) rowLookup.set(key, row);
  }

  const mekko = computeMarimekko(records, {
    sortColumns: "total-desc",
    sortSegments: "total-desc"
  });

  if (mekko.columns.length === 0 || mekko.grandTotal <= 0) {
    return drawEmptyState(
      panelGroup,
      panelRect,
      theme,
      "Bind Column (X), Segment (Color), and positive Value (Y)"
    );
  }

  let orderedColumns = mekko.columns;
  if (spec.styling?.categorySort && spec.styling.categorySort !== "data") {
    const sorted = sortCategoryEntries(
      mekko.columns,
      (c) => c.column,
      (c) => c.total,
      spec.styling.categorySort
    );
    let cursor = 0;
    orderedColumns = sorted.map((c) => {
      const x0 = cursor;
      const x1 = cursor + c.widthShare;
      cursor = x1;
      return { ...c, x0, x1 };
    });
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

  const isCompact = panelRect.width < 320 || panelRect.height < 210;
  const leftPad = isCompact ? 28 : 42;
  const rightPad = 10;
  const topPad = isCompact ? 22 : 34;
  const legendH = !isCompact && mekko.segments.length <= 10 && panelRect.height >= 240 ? 22 : 0;
  const bottomPad = (isCompact ? 20 : 28) + legendH;

  const mx = panelRect.x + leftPad;
  const my = panelRect.y + topPad;
  const mw = Math.max(20, panelRect.width - leftPad - rightPad);
  const mh = Math.max(20, panelRect.height - topPad - bottomPad);

  const colorScale = buildColorScaleFn(spec.palette, mekko.segments, theme, highContrast);

  // Y-axis percentage ticks
  const yTickVals = isCompact ? [0, 0.5, 1] : [0, 0.25, 0.5, 0.75, 1];
  const axisG = elSvg("g", { class: "ggbi-mekko-axes" });
  const tickFontSize = isCompact ? 8.5 : Math.max(9, theme.fontSizeAxisTick - 0.5);
  for (const t of yTickVals) {
    const py = safeNum(my + (1 - t) * mh);
    axisG.appendChild(
      elSvg("line", {
        x1: mx - 4,
        y1: py,
        x2: mx,
        y2: py,
        stroke: theme.axisTick,
        "stroke-width": 1
      })
    );
    axisG.appendChild(
      elSvg(
        "text",
        {
          x: mx - 6,
          y: py + tickFontSize * 0.34,
          fill: theme.textSecondary,
          "font-family": theme.fontFamily,
          "font-size": tickFontSize,
          "text-anchor": "end"
        },
        `${Math.round(t * 100)}%`
      )
    );
  }
  panelGroup.appendChild(axisG);

  const rectG = elSvg("g", { class: "ggbi-mekko-rects" });
  const headerG = elSvg("g", { class: "ggbi-mekko-headers" });
  let markCount = 0;
  let visibleLabelCount = 0;

  for (let c = 0; c < orderedColumns.length; c++) {
    const col = orderedColumns[c];
    const cx = safeNum(mx + col.x0 * mw);
    const cw = safeNum(Math.max(0, (col.x1 - col.x0) * mw));
    if (cw < 0.5) continue;

    // Stacked segments bottom-to-top
    for (let s = 0; s < col.segments.length; s++) {
      const seg = col.segments[s];
      const sh = safeNum(Math.max(0, (seg.y1 - seg.y0) * mh));
      const sy = safeNum(my + (1 - seg.y1) * mh);
      if (sh < 0.5) continue;

      const fill = colorScale.getColor(seg.segment);
      const rectEl = elSvg("rect", {
        class: "ggbi-mekko-rect",
        x: cx.toFixed(2),
        y: sy.toFixed(2),
        width: cw.toFixed(2),
        height: sh.toFixed(2),
        fill,
        stroke: isHC ? (highContrast?.background ?? "#000000") : theme.panelBackground,
        "stroke-width": isHC ? 1.5 : 1.1,
        "data-column": col.column,
        "data-segment": seg.segment
      });

      const row = rowLookup.get(`${col.column}\u0000${seg.segment}`);
      const hPct = seg.heightShare * 100;
      const wPct = col.widthShare * 100;
      const areaPct = seg.areaShare * 100;
      if (row) {
        attachMarkInteractivity(rectEl, {
          rowIndex: row.rowIndex,
          ariaLabel: `${col.column}, ${seg.segment}: ${formatNum(seg.value, 2)} (${hPct.toFixed(1)}% of column, ${areaPct.toFixed(1)}% total)`,
          selectionId: row.selectionId,
          tooltip: {
            items: [
              { displayName: columnLabels.x ?? "Column", value: `${col.column} (${wPct.toFixed(1)}%)` },
              { displayName: columnLabels.color ?? "Segment", value: seg.segment },
              { displayName: columnLabels.y ?? "Value", value: formatNum(seg.value, 2) },
              { displayName: "Within Column", value: `${hPct.toFixed(1)}%` },
              { displayName: "Total Area Share", value: `${areaPct.toFixed(1)}%` }
            ],
            selectionId: row.selectionId
          },
          callbacks,
          theme,
          highContrast,
          baseOpacity: 0.94
        });
      }
      rectG.appendChild(rectEl);
      markCount += 1;

      // Inner segment label when tile fits
      if (cw >= 32 && sh >= 16) {
        const textFill = isHC ? (highContrast?.background ?? "#000000") : getContrastText(fill);
        const fs = isCompact ? 8 : Math.min(10.5, Math.max(8.5, sh * 0.34));
        const pctLabel = `${hPct >= 10 ? Math.round(hPct) : hPct.toFixed(1)}%`;
        const showSegName = cw >= 62 && sh >= 30;
        if (showSegName) {
          const maxChars = Math.max(4, Math.floor((cw - 8) / (fs * 0.56)));
          rectG.appendChild(
            elSvg(
              "text",
              {
                class: "ggbi-mekko-seg-label",
                x: safeNum(cx + cw * 0.5),
                y: safeNum(sy + sh * 0.5 - 2),
                fill: textFill,
                "font-family": theme.fontFamily,
                "font-size": fs,
                "font-weight": "600",
                "text-anchor": "middle",
                "pointer-events": "none"
              },
              truncateLabel(seg.segment, maxChars)
            )
          );
          rectG.appendChild(
            elSvg(
              "text",
              {
                class: "ggbi-mekko-seg-label",
                x: safeNum(cx + cw * 0.5),
                y: safeNum(sy + sh * 0.5 + fs),
                fill: textFill,
                "font-family": theme.fontFamily,
                "font-size": Math.max(7.5, fs - 1),
                "text-anchor": "middle",
                "pointer-events": "none"
              },
              pctLabel
            )
          );
        } else {
          rectG.appendChild(
            elSvg(
              "text",
              {
                class: "ggbi-mekko-seg-label",
                x: safeNum(cx + cw * 0.5),
                y: safeNum(sy + sh * 0.5 + fs * 0.35),
                fill: textFill,
                "font-family": theme.fontFamily,
                "font-size": fs,
                "font-weight": "600",
                "text-anchor": "middle",
                "pointer-events": "none"
              },
              pctLabel
            )
          );
        }
        visibleLabelCount += 1;
      }
    }

    // Top column total / % header
    if (cw >= (isCompact ? 30 : 28)) {
      const colMid = cx + cw * 0.5;
      const pctText = `${Math.round(col.widthShare * 100)}%`;
      const hdrFont = isCompact ? 8 : 9.5;
      if (!isCompact && cw >= 48) {
        headerG.appendChild(
          elSvg(
            "text",
            {
              class: "ggbi-mekko-col-header",
              x: safeNum(colMid),
              y: safeNum(my - 14),
              fill: theme.textPrimary,
              "font-family": theme.fontFamily,
              "font-size": hdrFont,
              "font-weight": "700",
              "text-anchor": "middle"
            },
            formatNum(col.total, 1)
          )
        );
      }
      headerG.appendChild(
        elSvg(
          "text",
          {
            class: "ggbi-mekko-col-header",
            x: safeNum(colMid),
            y: safeNum(my - 4),
            fill: theme.textSecondary,
            "font-family": theme.fontFamily,
            "font-size": Math.max(7.5, hdrFont - 0.5),
            "text-anchor": "middle"
          },
          pctText
        )
      );
      visibleLabelCount += 1;
    }

    // Bottom column label
    if (cw >= (isCompact ? 26 : 24)) {
      const lblFont = isCompact ? 8.5 : Math.min(10.5, theme.fontSizeAxisTick);
      const maxChars = Math.max(3, Math.floor((cw - 4) / (lblFont * 0.55)));
      headerG.appendChild(
        elSvg(
          "text",
          {
            class: "ggbi-mekko-col-label",
            x: safeNum(cx + cw * 0.5),
            y: safeNum(my + mh + lblFont + 5),
            fill: theme.textPrimary,
            "font-family": theme.fontFamily,
            "font-size": lblFont,
            "font-weight": "600",
            "text-anchor": "middle"
          },
          truncateLabel(col.column, maxChars)
        )
      );
      visibleLabelCount += 1;
    }
  }

  panelGroup.appendChild(rectG);
  panelGroup.appendChild(headerG);

  // Segment legend
  if (legendH > 0) {
    const legG = elSvg("g", { class: "ggbi-mekko-legend" });
    const legY = panelRect.y + panelRect.height - legendH * 0.5 + 1;
    let cursorX = mx;
    for (let i = 0; i < mekko.segments.length; i++) {
      const seg = mekko.segments[i];
      const lbl = truncateLabel(seg, 18);
      const itemW = lbl.length * 5.8 + 22;
      if (cursorX + itemW > panelRect.x + panelRect.width - 6) break;
      legG.appendChild(
        elSvg("rect", {
          x: cursorX,
          y: legY - 5,
          width: 10,
          height: 10,
          rx: 2,
          fill: colorScale.getColor(seg),
          stroke: isHC ? (highContrast?.foreground ?? "#FFFFFF") : "none",
          "stroke-width": isHC ? 0.8 : 0
        })
      );
      legG.appendChild(
        elSvg(
          "text",
          {
            x: cursorX + 14,
            y: legY + 3,
            fill: theme.textSecondary,
            "font-family": theme.fontFamily,
            "font-size": 9.5
          },
          lbl
        )
      );
      cursorX += itemW;
    }
    panelGroup.appendChild(legG);
  }

  return { renderMode: "svg", markCount, visibleLabelCount };
}
