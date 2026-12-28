import { computeHexCartogram, type HexPreset } from "@ggbi/network";
import { getContinuousColor, type GGDataRow } from "@ggbi/core";
import {
  attachMarkInteractivity,
  elSvg,
  formatNum,
  safeNum,
  truncateLabel
} from "./svgHelpers";
import type { PanelRenderContext, PanelRenderResult } from "./types";

const PRESET_DISPLAY_NAMES: Record<HexPreset, string> = {
  us_states: "US States",
  sg_areas: "Singapore Areas",
  eu_27: "EU-27 Member States",
  uk_regions: "UK ITL1 Regions",
  asean_10: "ASEAN-10 Countries",
  world_iso: "World ISO-2/3",
  world_regions: "World Regions",
  custom: "Custom Grid"
};

function toTrimmedString(value: GGDataRow["x"] | GGDataRow["label"]): string {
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
    ? Math.round(235 - clamped * 210)
    : Math.round(36 + clamped * 210);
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

export function renderHexTileCartogram<TSelectionId>(
  ctx: PanelRenderContext<TSelectionId>
): PanelRenderResult {
  const { panelGroup, defs, panelRect, panelId, rows, spec, theme, highContrast, callbacks, columnLabels } = ctx;
  const isHC = Boolean(highContrast?.isHighContrast);
  const hcBgIsLight = highContrast?.background?.toLowerCase() === "#ffffff";
  const hexMapPreset = spec.networkV5?.hexMapPreset ?? "auto";

  const records: Array<{ region: string; value: number; label?: string }> = [];
  const rowLookup = new Map<string, GGDataRow<TSelectionId>>();

  for (let i = 0; i < rows.length; i++) {
    const row = rows[i];
    if (typeof row.y !== "number" || !Number.isFinite(row.y)) continue;
    const xStr = toTrimmedString(row.x);
    const lblStr = toTrimmedString(row.label);
    const region = xStr || lblStr;
    if (!region) continue;

    records.push({ region, value: row.y, label: lblStr || undefined });
    const norm = region.toLowerCase().replace(/\s+/g, " ");
    if (!rowLookup.has(norm)) rowLookup.set(norm, row);
    if (lblStr) {
      const lblNorm = lblStr.toLowerCase().replace(/\s+/g, " ");
      if (!rowLookup.has(lblNorm)) rowLookup.set(lblNorm, row);
    }
  }

  if (records.length === 0) {
    return drawEmptyState(
      panelGroup,
      panelRect,
      theme,
      "Bind Region Code/Name (X/Label) and Metric (Y)"
    );
  }

  const carto = computeHexCartogram(records, { preset: hexMapPreset, padding: 0.04 });
  if (carto.tiles.length === 0) {
    return drawEmptyState(
      panelGroup,
      panelRect,
      theme,
      "No valid regions found for hex tile cartogram"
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

  const isCompact = panelRect.width < 320 || panelRect.height < 210;
  const headerH = isCompact ? 20 : 28;
  const hasRange = carto.minValue !== null && carto.maxValue !== null;
  const legendH = hasRange ? (isCompact ? 22 : 30) : 6;
  const padX = isCompact ? 8 : 16;
  const padY = 4;

  const availW = Math.max(24, panelRect.width - padX * 2);
  const availH = Math.max(24, panelRect.height - headerH - legendH - padY * 2);
  const squareSize = Math.min(availW, availH);
  const mapX = panelRect.x + (panelRect.width - squareSize) * 0.5;
  const mapY = panelRect.y + headerH + padY + (availH - squareSize) * 0.5;

  // Preset badge
  const presetName = PRESET_DISPLAY_NAMES[carto.preset];
  const badgeText = isCompact
    ? presetName
    : `${presetName} · ${carto.matchedCount}/${carto.tiles.length} matched`;
  const badgeFont = isCompact ? 9 : 10.5;
  const badgeW = Math.min(panelRect.width - 16, Math.max(82, badgeText.length * badgeFont * 0.58 + 16));
  const badgeG = elSvg("g", { class: "ggbi-hex-preset-badge" });
  badgeG.appendChild(
    elSvg("rect", {
      x: safeNum(panelRect.x + 8),
      y: safeNum(panelRect.y + 4),
      width: badgeW,
      height: isCompact ? 15 : 20,
      rx: 4,
      fill: isHC ? (highContrast?.background ?? "#000000") : theme.panelBackground,
      stroke: isHC ? (highContrast?.foreground ?? "#FFFFFF") : theme.panelBorder || theme.gridMajor,
      "stroke-width": 1
    })
  );
  badgeG.appendChild(
    elSvg(
      "text",
      {
        x: safeNum(panelRect.x + 16),
        y: safeNum(panelRect.y + (isCompact ? 14.5 : 17)),
        fill: theme.textPrimary,
        "font-family": theme.fontFamily,
        "font-size": badgeFont,
        "font-weight": "700"
      },
      badgeText
    )
  );
  panelGroup.appendChild(badgeG);

  const minV = carto.minValue ?? 0;
  const maxV = carto.maxValue ?? 1;
  const spanV = maxV - minV;

  const getValueColor = (val: number): string => {
    const t = spanV <= 1e-12 ? 0.5 : Math.max(0, Math.min(1, (val - minV) / spanV));
    if (isHC) {
      return getHcShade(t, hcBgIsLight);
    }
    return getContinuousColor(spec.palette, t);
  };

  const hexRadiusPx = carto.hexRadius * squareSize;
  const tileG = elSvg("g", { class: "ggbi-hex-tiles" });
  let markCount = 0;
  let visibleLabelCount = 0;

  for (let i = 0; i < carto.tiles.length; i++) {
    const tile = carto.tiles[i];
    const pts = tile.vertices
      .map((v) => `${safeNum(mapX + v.x * squareSize).toFixed(2)},${safeNum(mapY + v.y * squareSize).toFixed(2)}`)
      .join(" ");
    const cx = safeNum(mapX + tile.cx * squareSize);
    const cy = safeNum(mapY + tile.cy * squareSize);

    const fill =
      tile.hasData && tile.value !== null
        ? getValueColor(tile.value)
        : isHC
          ? (highContrast?.background ?? "#000000")
          : theme.isDark
            ? "#1f2937"
            : "#eef2f6";

    const stroke = isHC
      ? (highContrast?.foreground ?? "#FFFFFF")
      : tile.hasData
        ? theme.panelBackground
        : theme.gridMajor;

    const poly = elSvg("polygon", {
      class: tile.hasData ? "ggbi-hex-tile ggbi-hex-tile-data" : "ggbi-hex-tile ggbi-hex-tile-empty",
      points: pts,
      fill,
      stroke,
      "stroke-width": tile.hasData ? (isHC ? 1.5 : 1.1) : 0.7,
      "data-code": tile.code,
      "data-has-data": tile.hasData ? "true" : "false"
    });

    const refRow =
      (tile.matchedRegion ? rowLookup.get(tile.matchedRegion.toLowerCase().replace(/\s+/g, " ")) : undefined) ??
      rowLookup.get(tile.code.toLowerCase()) ??
      rowLookup.get(tile.name.toLowerCase());

    if (tile.hasData && tile.value !== null && refRow) {
      attachMarkInteractivity(poly, {
        rowIndex: refRow.rowIndex,
        ariaLabel: `${tile.name} (${tile.code}): ${formatNum(tile.value, 2)}`,
        selectionId: refRow.selectionId,
        tooltip: {
          items: [
            { displayName: columnLabels.x ?? "Region", value: `${tile.name} (${tile.code})` },
            { displayName: columnLabels.y ?? "Value", value: formatNum(tile.value, 3) },
            { displayName: "Preset", value: presetName }
          ],
          selectionId: refRow.selectionId
        },
        callbacks,
        theme,
        highContrast,
        baseOpacity: 0.96
      });
    } else {
      const emptyTooltip = {
        items: [
          { displayName: columnLabels.x ?? "Region", value: `${tile.name} (${tile.code})` },
          { displayName: columnLabels.y ?? "Value", value: "No data" }
        ]
      };
      poly.addEventListener("pointerenter", (evt: Event) => {
        const pe = evt as PointerEvent;
        callbacks.onTooltipShow(emptyTooltip, { x: safeNum(pe.clientX), y: safeNum(pe.clientY) });
      });
      poly.addEventListener("pointerleave", () => {
        callbacks.onTooltipHide();
      });
    }

    tileG.appendChild(poly);
    markCount += 1;

    if (hexRadiusPx >= 8.5) {
      const labelFill = tile.hasData
        ? getContrastText(fill)
        : isHC
          ? (highContrast?.foreground ?? "#FFFFFF")
          : theme.textMuted;
      const codeFont = Math.max(6.5, Math.min(12, hexRadiusPx * 0.44));
      const shortCode = truncateLabel(tile.code, Math.max(2, Math.min(5, Math.floor((hexRadiusPx * 1.4) / (codeFont * 0.6)))));
      const showVal = tile.hasData && tile.value !== null && hexRadiusPx >= 24;

      tileG.appendChild(
        elSvg(
          "text",
          {
            class: "ggbi-hex-label",
            x: cx.toFixed(2),
            y: (showVal ? cy - codeFont * 0.2 : cy + codeFont * 0.34).toFixed(2),
            fill: labelFill,
            "font-family": theme.fontFamily,
            "font-size": codeFont.toFixed(1),
            "font-weight": tile.hasData ? "700" : "500",
            "text-anchor": "middle",
            "pointer-events": "none"
          },
          shortCode
        )
      );
      if (showVal && tile.value !== null) {
        tileG.appendChild(
          elSvg(
            "text",
            {
              class: "ggbi-hex-value-label",
              x: cx.toFixed(2),
              y: (cy + codeFont * 0.85).toFixed(2),
              fill: labelFill,
              "font-family": theme.fontFamily,
              "font-size": Math.max(6.5, codeFont * 0.78).toFixed(1),
              "text-anchor": "middle",
              "pointer-events": "none"
            },
            formatNum(tile.value, 1)
          )
        );
      }
      visibleLabelCount += 1;
    }
  }
  panelGroup.appendChild(tileG);

  // Value legend colorbar
  if (hasRange) {
    const gradId = `ggbi-hex-grad-${sanitizeId(panelId)}`;
    const grad = elSvg("linearGradient", { id: gradId, x1: "0%", y1: "0%", x2: "100%", y2: "0%" });
    for (let s = 0; s <= 4; s++) {
      const frac = s / 4;
      const sampleVal = minV + frac * spanV;
      grad.appendChild(
        elSvg("stop", {
          offset: `${Math.round(frac * 100)}%`,
          "stop-color": getValueColor(sampleVal)
        })
      );
    }
    defs.appendChild(grad);

    const barW = Math.min(240, Math.max(96, panelRect.width * 0.36));
    const barH = isCompact ? 6 : 9;
    const bx = panelRect.x + (panelRect.width - barW) * 0.5;
    const by = panelRect.y + panelRect.height - legendH + 3;
    const legG = elSvg("g", { class: "ggbi-hex-legend" });
    legG.appendChild(
      elSvg("rect", {
        x: safeNum(bx),
        y: safeNum(by),
        width: barW,
        height: barH,
        rx: 2,
        fill: `url(#${gradId})`,
        stroke: isHC ? (highContrast?.foreground ?? "#FFFFFF") : theme.gridMajor,
        "stroke-width": 0.7
      })
    );
    const lblFont = isCompact ? 7.5 : 9;
    legG.appendChild(
      elSvg(
        "text",
        {
          x: safeNum(bx),
          y: safeNum(by + barH + lblFont + 2),
          fill: theme.textSecondary,
          "font-family": theme.fontFamily,
          "font-size": lblFont,
          "text-anchor": "start"
        },
        formatNum(minV, 2)
      )
    );
    if (!isCompact && spanV > 1e-12) {
      legG.appendChild(
        elSvg(
          "text",
          {
            x: safeNum(bx + barW * 0.5),
            y: safeNum(by + barH + lblFont + 2),
            fill: theme.textSecondary,
            "font-family": theme.fontFamily,
            "font-size": lblFont,
            "text-anchor": "middle"
          },
          formatNum(minV + spanV * 0.5, 2)
        )
      );
    }
    legG.appendChild(
      elSvg(
        "text",
        {
          x: safeNum(bx + barW),
          y: safeNum(by + barH + lblFont + 2),
          fill: theme.textSecondary,
          "font-family": theme.fontFamily,
          "font-size": lblFont,
          "text-anchor": "end"
        },
        formatNum(maxV, 2)
      )
    );
    panelGroup.appendChild(legG);
  }

  return { renderMode: "svg", markCount, visibleLabelCount };
}
