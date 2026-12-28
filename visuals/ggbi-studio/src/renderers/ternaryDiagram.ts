import { type GGDataRow } from "@ggbi/core";
import { TERNARY_HEIGHT, computeTernaryDataset, type TernaryPointInput } from "@ggbi/reliability";
import {
  attachMarkInteractivity,
  buildColorScaleFn,
  buildRowTooltip,
  elSvg,
  estimateTextWidth,
  formatNum,
  safeNum,
  toNumericX,
  truncateLabel
} from "./svgHelpers";
import type { PanelRenderContext, PanelRenderResult } from "./types";

export function renderTernaryDiagram<TSelectionId>(
  ctx: PanelRenderContext<TSelectionId>
): PanelRenderResult {
  const { panelGroup, panelRect, rows, spec, theme, columnLabels, highContrast, callbacks, clipId } = ctx;
  const isCompact = panelRect.width < 320 || panelRect.height < 180;

  const labelA = columnLabels.x ?? "A";
  const labelB = columnLabels.y ?? "B";
  const labelC = columnLabels.y2 ?? "C";

  // Triangle layout preserving exact equilateral geometry inside panelRect
  const padX = isCompact ? 26 : 48;
  const padTop = isCompact ? 20 : 28;
  const padBottom = isCompact ? 22 : 30;
  const safeW = Math.max(40, safeNum(panelRect.width - padX * 2, 120));
  const safeH = Math.max(36, safeNum(panelRect.height - padTop - padBottom, 100));
  const side = Math.max(24, Math.min(safeW, safeH / TERNARY_HEIGHT));
  const triH = side * TERNARY_HEIGHT;
  const originX = safeNum(panelRect.x + (panelRect.width - side) * 0.5);
  const originY = safeNum(panelRect.y + padTop + Math.max(0, (safeH - triH) * 0.5));

  const tx = (nx: number): number => safeNum(originX + nx * side);
  const ty = (ny: number): number => safeNum(originY + (TERNARY_HEIGHT - ny) * side);

  interface ValidEntry {
    row: GGDataRow<TSelectionId>;
    input: TernaryPointInput;
  }

  const valid: ValidEntry[] = [];
  for (let i = 0; i < rows.length; i++) {
    const row = rows[i];
    const a = toNumericX(row.x);
    const b = typeof row.y === "number" && Number.isFinite(row.y) ? row.y : null;
    const c = typeof row.y2 === "number" && Number.isFinite(row.y2) ? row.y2 : null;
    if (a === null || b === null || c === null || a < 0 || b < 0 || c < 0 || a + b + c <= 0) {
      continue;
    }
    valid.push({
      row,
      input: {
        a,
        b,
        c,
        ...(row.label !== null && row.label !== undefined ? { label: String(row.label) } : {}),
        ...(row.color !== null && row.color !== undefined ? { group: String(row.color) } : {}),
        ...(typeof row.size === "number" && Number.isFinite(row.size) ? { size: row.size } : {})
      }
    });
  }

  const dataset = computeTernaryDataset(
    valid.map((v) => v.input),
    {
      vertexLabels: { a: labelA, b: labelB, c: labelC },
      gridLevels: [0.2, 0.4, 0.6, 0.8]
    }
  );

  const vA = { x: tx(dataset.vertices.a.x), y: ty(dataset.vertices.a.y) };
  const vB = { x: tx(dataset.vertices.b.x), y: ty(dataset.vertices.b.y) };
  const vC = { x: tx(dataset.vertices.c.x), y: ty(dataset.vertices.c.y) };

  const hc = highContrast?.isHighContrast;

  // Background frame triangle
  const frameGroup = elSvg("g", { class: "ggbi-ternary-frame-group" });
  frameGroup.appendChild(
    elSvg("polygon", {
      class: "ggbi-ternary-frame",
      points: `${vA.x.toFixed(2)},${vA.y.toFixed(2)} ${vB.x.toFixed(2)},${vB.y.toFixed(2)} ${vC.x.toFixed(2)},${vC.y.toFixed(2)}`,
      fill: theme.panelBackground,
      stroke: hc ? highContrast.foreground : theme.axisLine,
      "stroke-width": hc ? 2 : 1.5
    })
  );

  // 20/40/60/80% barycentric gridlines
  for (const gl of dataset.gridlines) {
    frameGroup.appendChild(
      elSvg("line", {
        class: `ggbi-ternary-grid ggbi-ternary-grid-${gl.axis}`,
        x1: tx(gl.x1),
        y1: ty(gl.y1),
        x2: tx(gl.x2),
        y2: ty(gl.y2),
        stroke: hc ? (highContrast.foregroundNeutralSecondary ?? highContrast.foreground) : theme.gridMajor,
        "stroke-width": theme.gridMajorWidth > 0 ? theme.gridMajorWidth : 0.8,
        "stroke-dasharray": "3,3"
      })
    );
  }

  // Edge tick labels (20/40/60/80%) when viewport has room
  if (!isCompact && side >= 140) {
    const tickFont = 8.5;
    for (const lvl of [0.2, 0.4, 0.6, 0.8]) {
      const pctText = `${Math.round(lvl * 100)}%`;
      // Constant C ticks along left edge A->C (1-lvl, 0, lvl)
      const leftPt = { x: tx(0.5 * lvl) - 8, y: ty(TERNARY_HEIGHT * lvl) + 3 };
      frameGroup.appendChild(
        elSvg(
          "text",
          {
            class: "ggbi-ternary-tick",
            x: leftPt.x,
            y: leftPt.y,
            fill: theme.textMuted,
            "font-family": theme.fontFamily,
            "font-size": tickFont,
            "text-anchor": "end"
          },
          pctText
        )
      );
      // Constant B ticks along bottom edge A->B (1-lvl, lvl, 0)
      const botPt = { x: tx(lvl), y: ty(0) + 12 };
      frameGroup.appendChild(
        elSvg(
          "text",
          {
            class: "ggbi-ternary-tick",
            x: botPt.x,
            y: botPt.y,
            fill: theme.textMuted,
            "font-family": theme.fontFamily,
            "font-size": tickFont,
            "text-anchor": "middle"
          },
          pctText
        )
      );
      // Constant A ticks along right edge B->C (lvl, 1-lvl, 0 -> wait, A=lvl on right edge is (lvl, 0, 1-lvl)? No, right edge is B->C where A=0! Actually A ticks run on bottom or left.)
      // Keep right edge showing (1 - lvl)% C moving down or omit duplicate edge ticks for crispness.
    }
  }

  // Vertex axis labels
  const vFont = isCompact ? 9.5 : Math.max(10.5, theme.fontSizeAxisTitle);
  const maxVertChars = isCompact ? 10 : 18;
  frameGroup.appendChild(
    elSvg(
      "text",
      {
        class: "ggbi-ternary-vertex-label",
        x: safeNum(vA.x - 6),
        y: safeNum(vA.y + vFont + 4),
        fill: theme.textPrimary,
        "font-family": theme.fontFamily,
        "font-size": vFont,
        "font-weight": "600",
        "text-anchor": "end"
      },
      truncateLabel(labelA, maxVertChars)
    )
  );
  frameGroup.appendChild(
    elSvg(
      "text",
      {
        class: "ggbi-ternary-vertex-label",
        x: safeNum(vB.x + 6),
        y: safeNum(vB.y + vFont + 4),
        fill: theme.textPrimary,
        "font-family": theme.fontFamily,
        "font-size": vFont,
        "font-weight": "600",
        "text-anchor": "start"
      },
      truncateLabel(labelB, maxVertChars)
    )
  );
  frameGroup.appendChild(
    elSvg(
      "text",
      {
        class: "ggbi-ternary-vertex-label",
        x: safeNum(vC.x),
        y: safeNum(vC.y - 8),
        fill: theme.textPrimary,
        "font-family": theme.fontFamily,
        "font-size": vFont,
        "font-weight": "600",
        "text-anchor": "middle"
      },
      truncateLabel(labelC, maxVertChars)
    )
  );

  panelGroup.appendChild(frameGroup);

  if (dataset.points.length === 0) {
    panelGroup.appendChild(
      elSvg(
        "text",
        {
          class: "ggbi-empty-state",
          x: safeNum(tx(0.5)),
          y: safeNum(ty(TERNARY_HEIGHT / 3)),
          fill: theme.textMuted,
          "font-family": theme.fontFamily,
          "font-size": isCompact ? 8.5 : theme.fontSizeLabel,
          "text-anchor": "middle"
        },
        "Bind A (X), B (Y), C (Y2) ≥ 0"
      )
    );
    return { renderMode: "svg", markCount: 0, visibleLabelCount: 0 };
  }

  // Color and size scales
  const colorScale = buildColorScaleFn(
    spec.palette,
    valid.map((v) => v.row.color),
    theme,
    highContrast
  );
  const sizes = valid
    .map((v) => v.input.size)
    .filter((s): s is number => typeof s === "number" && Number.isFinite(s) && s >= 0);
  const minSize = sizes.length > 0 ? Math.min(...sizes) : 0;
  const maxSize = sizes.length > 0 ? Math.max(...sizes) : 1;
  const sizeSpan = maxSize - minSize;

  const getRadius = (s: number | undefined): number => {
    const base = isCompact ? 3.2 : 4.5;
    if (s === undefined || !Number.isFinite(s) || sizes.length === 0 || sizeSpan <= 0) {
      return base;
    }
    const frac = (s - minSize) / sizeSpan;
    return isCompact ? 2.5 + frac * 3.5 : 3.2 + frac * 6.8;
  };

  // Interactive projected points
  const ptsGroup = elSvg("g", { class: "ggbi-marks", "clip-path": `url(#${clipId})` });
  let markCount = 0;
  let visibleLabelCount = 0;
  const labelBoxes: Array<{ x1: number; y1: number; x2: number; y2: number }> = [];

  for (let i = 0; i < dataset.points.length; i++) {
    const pt = dataset.points[i];
    const row = valid[i].row;
    const cx = tx(pt.x);
    const cy = ty(pt.y);
    const r = safeNum(getRadius(pt.size), 4);
    const fill = colorScale.getColor(row.color);

    const circle = elSvg("circle", {
      class: "ggbi-ternary-point",
      cx,
      cy,
      r,
      fill,
      stroke: hc ? highContrast.background : theme.panelBackground,
      "stroke-width": hc ? 1.5 : 1.1
    });
    attachMarkInteractivity(circle, {
      rowIndex: row.rowIndex,
      ariaLabel: `${pt.label ?? `Point ${i + 1}`}: ${labelA} ${formatNum(pt.a * 100, 1)}%, ${labelB} ${formatNum(pt.b * 100, 1)}%, ${labelC} ${formatNum(pt.c * 100, 1)}%`,
      selectionId: row.selectionId,
      tooltip: buildRowTooltip(row, columnLabels, [
        { displayName: `${labelA} (%)`, value: `${formatNum(pt.a * 100, 1)}% (raw: ${formatNum(pt.rawA, 2)})` },
        { displayName: `${labelB} (%)`, value: `${formatNum(pt.b * 100, 1)}% (raw: ${formatNum(pt.rawB, 2)})` },
        { displayName: `${labelC} (%)`, value: `${formatNum(pt.c * 100, 1)}% (raw: ${formatNum(pt.rawC, 2)})` }
      ]),
      callbacks,
      theme,
      highContrast,
      baseOpacity: 0.9
    });
    ptsGroup.appendChild(circle);
    markCount++;

    if (!isCompact && pt.label && pt.label.trim() !== "" && visibleLabelCount < 24) {
      const text = truncateLabel(pt.label.trim(), 14);
      const fontSize = 9;
      const w = estimateTextWidth(text, fontSize);
      const lx = cx;
      const ly = cy - r - 3;
      const box = { x1: lx - w * 0.5, y1: ly - fontSize, x2: lx + w * 0.5, y2: ly + 2 };
      const collides = labelBoxes.some(
        (b) => !(box.x2 < b.x1 || box.x1 > b.x2 || box.y2 < b.y1 || box.y1 > b.y2)
      );
      if (!collides) {
        labelBoxes.push(box);
        ptsGroup.appendChild(
          elSvg(
            "text",
            {
              class: "ggbi-ternary-point-label",
              x: safeNum(lx),
              y: safeNum(ly),
              fill: theme.textPrimary,
              "font-family": theme.fontFamily,
              "font-size": fontSize,
              "text-anchor": "middle",
              "pointer-events": "none"
            },
            text
          )
        );
        visibleLabelCount++;
      }
    }
  }

  panelGroup.appendChild(ptsGroup);

  // Compact discrete color legend in top-right if multiple groups
  if (!isCompact && !colorScale.isContinuous && colorScale.categories.length > 1 && colorScale.categories.length <= 8) {
    const legGroup = elSvg("g", { class: "ggbi-ternary-legend" });
    const legX = safeNum(panelRect.x + panelRect.width - 108);
    const legYStart = safeNum(panelRect.y + 10);
    colorScale.categories.forEach((cat, idx) => {
      const ly = safeNum(legYStart + idx * 14);
      legGroup.appendChild(
        elSvg("circle", {
          cx: legX + 4,
          cy: ly,
          r: 3.5,
          fill: colorScale.getColor(cat),
          stroke: hc ? highContrast.foreground : theme.panelBackground,
          "stroke-width": 0.8
        })
      );
      legGroup.appendChild(
        elSvg(
          "text",
          {
            x: legX + 12,
            y: ly + 3,
            fill: theme.textSecondary,
            "font-family": theme.fontFamily,
            "font-size": 9
          },
          truncateLabel(cat, 14)
        )
      );
    });
    panelGroup.appendChild(legGroup);
  }

  return {
    renderMode: "svg",
    markCount,
    visibleLabelCount
  };
}
