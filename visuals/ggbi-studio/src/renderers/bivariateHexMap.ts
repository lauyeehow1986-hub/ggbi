import { computeBivariateHexCartogram, type BivariateHexRecord } from "@ggbi/network";
import {
  attachMarkInteractivity,
  elSvg,
  formatNum,
  safeNum,
  truncateLabel
} from "./svgHelpers";
import type { PanelRenderContext, PanelRenderResult } from "./types";

export function renderBivariateHexMap<TSelectionId>(
  ctx: PanelRenderContext<TSelectionId>
): PanelRenderResult {
  const { panelGroup, panelRect, rows, spec, theme, columnLabels, highContrast, callbacks } = ctx;
  const preset = spec.networkV5?.hexMapPreset ?? "auto";
  const palette = spec.surveyEconV7?.bivariatePalette ?? "teal_plum";
  const isCompact = panelRect.width < 320 || panelRect.height < 220;

  const records: BivariateHexRecord[] = [];
  for (const r of rows) {
    const region =
      r.x !== null && r.x !== undefined
        ? String(r.x).trim()
        : r.label ? String(r.label).trim() : "";
    const vx = typeof r.y === "number" && Number.isFinite(r.y) ? r.y : null;
    const vy = typeof r.y2 === "number" && Number.isFinite(r.y2) ? r.y2 : null;
    if (!region || vx === null || vy === null) continue;
    records.push({ region, valueX: vx, valueY: vy });
  }

  const res = computeBivariateHexCartogram(records, { preset, palette });
  if (res.tiles.length === 0 || res.matchedCount === 0) {
    panelGroup.appendChild(
      elSvg(
        "text",
        {
          x: safeNum(panelRect.x + panelRect.width * 0.5),
          y: safeNum(panelRect.y + panelRect.height * 0.5),
          fill: theme.textSecondary,
          "font-family": theme.fontFamily,
          "font-size": theme.fontSizeLabel,
          "text-anchor": "middle"
        },
        "Bind X/Label (Region), Y (Metric X), Y2 (Metric Y)"
      )
    );
    return { renderMode: "svg", markCount: 0, visibleLabelCount: 0 };
  }

  const isWide = panelRect.width >= 700;
  const legReserve = isCompact ? 0 : isWide ? 168 : 114;
  const mapW = Math.max(80, panelRect.width - legReserve);
  const mapH = Math.max(80, panelRect.height);

  // Compute bounding box of hex vertices
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  for (const t of res.tiles) {
    for (const v of t.vertices) {
      if (v.x < minX) minX = v.x;
      if (v.x > maxX) maxX = v.x;
      if (v.y < minY) minY = v.y;
      if (v.y > maxY) maxY = v.y;
    }
  }
  const spanX = Math.max(1e-6, maxX - minX);
  const spanY = Math.max(1e-6, maxY - minY);
  const scale = Math.min((mapW - 12) / spanX, (mapH - 12) / spanY);
  const offsetX = panelRect.x + (mapW - spanX * scale) * 0.5 - minX * scale;
  const offsetY = panelRect.y + (mapH - spanY * scale) * 0.5 - minY * scale;

  let marks = 0;
  let labels = 0;

  res.tiles.forEach((tile) => {
    const ptsAttr = tile.vertices
      .map((v) => `${(offsetX + v.x * scale).toFixed(1)},${(offsetY + v.y * scale).toFixed(1)}`)
      .join(" ");
    const fill = highContrast?.isHighContrast
      ? (tile.hasData ? highContrast.foreground : highContrast.background)
      : (tile.color ?? (theme.isDark ? "#334155" : "#e2e8f0"));

    const poly = elSvg("polygon", {
      class: tile.hasData ? "ggbi-biv-hex is-data" : "ggbi-biv-hex",
      points: ptsAttr,
      fill,
      stroke: theme.panelBackground,
      "stroke-width": Math.max(1, Math.min(2, res.hexRadius * scale * 0.08))
    });

    if (tile.hasData && tile.matchedRegion) {
      const matchRow = rows.find(
        (r) => String(r.x ?? r.label ?? "").trim().toLowerCase() === tile.matchedRegion!.toLowerCase()
      );
      attachMarkInteractivity(poly, {
        rowIndex: matchRow?.rowIndex ?? marks,
        ariaLabel: `${tile.name}: ${columnLabels.y ?? "X"}=${formatNum(tile.valueX, 1)}, ${columnLabels.y2 ?? "Y"}=${formatNum(tile.valueY, 1)}`,
        selectionId: matchRow?.selectionId ?? rows[0].selectionId,
        tooltip: {
          items: [
            { displayName: "Region", value: `${tile.name} (${tile.code})` },
            { displayName: columnLabels.y ?? "Metric X", value: formatNum(tile.valueX, 2) },
            { displayName: columnLabels.y2 ?? "Metric Y", value: formatNum(tile.valueY, 2) },
            { displayName: "3×3 Class", value: `X:${(tile.binX ?? 0) + 1}/3 · Y:${(tile.binY ?? 0) + 1}/3` }
          ],
          selectionId: matchRow?.selectionId ?? rows[0].selectionId
        },
        callbacks,
        theme,
        highContrast,
        baseOpacity: 0.96
      });
      marks++;
    }
    panelGroup.appendChild(poly);

    const cx = offsetX + tile.cx * scale;
    const cy = offsetY + tile.cy * scale;
    const rPx = res.hexRadius * scale;
    if (rPx >= 11) {
      const isDarkTile = tile.binX === 2 || tile.binY === 2 || (tile.binX === 1 && tile.binY === 1);
      panelGroup.appendChild(
        elSvg(
          "text",
          {
            x: safeNum(cx),
            y: safeNum(cy + 3),
            fill: highContrast?.isHighContrast
              ? (tile.hasData ? highContrast.background : highContrast.foreground)
              : isDarkTile ? "#ffffff" : "#0f172a",
            "font-family": theme.fontFamily,
            "font-size": Math.max(7.5, Math.min(11, rPx * 0.45)),
            "font-weight": "700",
            "text-anchor": "middle",
            "pointer-events": "none"
          },
          tile.code
        )
      );
      labels++;
    }
  });

  // Compact 3x3 bivariate legend
  if (!isCompact) {
    const cell = isWide ? 32 : 20;
    const legFont = isWide ? 10.5 : 9;
    const lx = panelRect.x + mapW + (isWide ? 34 : 22);
    const ly = panelRect.y + Math.max(16, (mapH - cell * 3) * 0.5);
    const leg = elSvg("g", { class: "ggbi-biv-legend" });
    for (let by = 0; by < 3; by++) {
      for (let bx = 0; bx < 3; bx++) {
        const yPos = ly + (2 - by) * cell;
        const xPos = lx + bx * cell;
        leg.appendChild(
          elSvg("rect", {
            x: safeNum(xPos),
            y: safeNum(yPos),
            width: cell,
            height: cell,
            fill: highContrast?.isHighContrast ? highContrast.foreground : res.matrix[by][bx],
            stroke: theme.panelBackground,
            "stroke-width": 1
          })
        );
        const cnt = res.cellCounts[by][bx];
        if (cnt > 0) {
          leg.appendChild(
            elSvg(
              "text",
              {
                x: safeNum(xPos + cell * 0.5),
                y: safeNum(yPos + cell * 0.5 + 3.5),
                fill: bx + by >= 3 ? "#ffffff" : "#0f172a",
                "font-family": theme.fontFamily,
                "font-size": isWide ? 10 : 8.5,
                "font-weight": "700",
                "text-anchor": "middle"
              },
              String(cnt)
            )
          );
        }
      }
    }
    leg.appendChild(
      elSvg(
        "text",
        {
          x: safeNum(lx + cell * 1.5),
          y: safeNum(ly + cell * 3 + 16),
          fill: theme.textPrimary,
          "font-family": theme.fontFamily,
          "font-size": legFont,
          "font-weight": "600",
          "text-anchor": "middle"
        },
        `${truncateLabel(columnLabels.y ?? "X", 18)} →`
      )
    );
    const ytX = lx - 10;
    const ytY = ly + cell * 1.5;
    leg.appendChild(
      elSvg(
        "text",
        {
          x: safeNum(ytX),
          y: safeNum(ytY),
          fill: theme.textPrimary,
          "font-family": theme.fontFamily,
          "font-size": legFont,
          "font-weight": "600",
          "text-anchor": "middle",
          transform: `rotate(-90 ${ytX.toFixed(1)} ${ytY.toFixed(1)})`
        },
        `${truncateLabel(columnLabels.y2 ?? "Y", 18)} →`
      )
    );
    panelGroup.appendChild(leg);
  }

  return { renderMode: "svg", markCount: marks, visibleLabelCount: labels };
}
