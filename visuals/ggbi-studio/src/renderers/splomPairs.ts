import { createLinearScale, type GGDataRow } from "@ggbi/core";
import { computeSplomPairs, type SplomPairStat, type SplomTidyRow } from "@ggbi/analytics";
import {
  attachMarkInteractivity,
  buildLinePath,
  elSvg,
  formatNum,
  formatPbiValue,
  formatPEquation,
  getHighContrastSeriesColor,
  safeNum,
  truncateLabel
} from "./svgHelpers";
import type { PanelRenderContext, PanelRenderResult } from "./types";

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

function mixColors(base: string, target: string, t: number): string {
  const c = Math.max(0, Math.min(1, t));
  const a = parseColorRgb(base) ?? [255, 255, 255];
  const b = parseColorRgb(target) ?? [37, 99, 235];
  return `rgb(${Math.round(a[0] + (b[0] - a[0]) * c)}, ${Math.round(a[1] + (b[1] - a[1]) * c)}, ${Math.round(a[2] + (b[2] - a[2]) * c)})`;
}

function pickContrastText(bg: string, fallback: string): string {
  const rgb = parseColorRgb(bg);
  if (!rgb) return fallback;
  const toLin = (ch: number): number => {
    const s = Math.max(0, Math.min(255, ch)) / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  };
  const lum = 0.2126 * toLin(rgb[0]) + 0.7152 * toLin(rgb[1]) + 0.0722 * toLin(rgb[2]);
  return lum > 0.42 ? "#0F172A" : "#F8FAFC";
}

function computeOls(xs: readonly number[], ys: readonly number[]): { slope: number; intercept: number } | null {
  const n = xs.length;
  if (n < 3) return null;
  let sx = 0;
  let sy = 0;
  for (let i = 0; i < n; i++) {
    sx += xs[i];
    sy += ys[i];
  }
  const mx = sx / n;
  const my = sy / n;
  let sxx = 0;
  let sxy = 0;
  for (let i = 0; i < n; i++) {
    const dx = xs[i] - mx;
    sxx += dx * dx;
    sxy += dx * (ys[i] - my);
  }
  if (sxx <= 1e-12) return null;
  const slope = sxy / sxx;
  return { slope, intercept: my - slope * mx };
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

export function renderSplomPairs<TSelectionId>(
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

  const tidy: SplomTidyRow[] = [];
  const repRowByObs = new Map<string, { row: GGDataRow<TSelectionId>; rowIndex: number }>();

  for (let i = 0; i < rows.length; i++) {
    const row = rows[i];
    const variable = row.x !== null && row.x !== undefined ? String(row.x).trim() : "";
    const value = typeof row.y === "number" ? row.y : Number(row.y);
    const obsId =
      row.label !== null && row.label !== undefined && String(row.label).trim() !== ""
        ? String(row.label).trim()
        : row.y2Label !== null && row.y2Label !== undefined
          ? String(row.y2Label).trim()
          : "";
    if (!variable || !obsId || !Number.isFinite(value)) continue;
    const group =
      row.color !== null && row.color !== undefined && String(row.color).trim() !== ""
        ? String(row.color).trim()
        : undefined;
    tidy.push({ variable, value, obsId, group });
    if (!repRowByObs.has(obsId)) {
      repRowByObs.set(obsId, { row, rowIndex: i });
    }
  }

  const result = computeSplomPairs(tidy, 6);
  if (!result || result.variables.length < 2) {
    return renderEmpty(
      ctx as PanelRenderContext<unknown>,
      "Bind tidy X/Y/Label or drop 2+ columns into Features / Values (Wide)"
    );
  }

  const hc = Boolean(highContrast?.isHighContrast);
  const k = result.variables.length;
  const isCompact = panelRect.width < 340 || panelRect.height < 230;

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

  // Assign deterministic group colors
  const groupColors = new Map<string, string>();
  const hcColors = [
    highContrast?.foreground ?? theme.textPrimary,
    highContrast?.hyperlink ?? theme.accent,
    highContrast?.good ?? theme.textPrimary,
    highContrast?.bad ?? theme.textPrimary
  ];
  result.groups.forEach((g, idx) => {
    groupColors.set(
      g,
      hc
        ? hcColors[idx % hcColors.length]
        : getHighContrastSeriesColor(spec.palette, idx, Math.max(1, result.groups.length), theme.isDark)
    );
  });

  const showLegend = result.groups.length > 1 || (result.groups.length === 1 && result.groups[0] !== "All");
  const topLegendH = showLegend ? (isCompact ? 16 : 20) : 4;
  const leftLabelW = isCompact ? 14 : 18;
  const bottomLabelH = isCompact ? 14 : 18;
  const gap = isCompact ? 2 : 4;

  if (showLegend) {
    let lx = panelRect.x + leftLabelW;
    const ly = panelRect.y + topLegendH * 0.5;
    const lgFont = isCompact ? 8 : 9.5;
    for (const g of result.groups) {
      const lbl = truncateLabel(g, 14);
      const iw = lbl.length * lgFont * 0.56 + 18;
      if (lx + iw > panelRect.x + panelRect.width - 4) break;
      panelGroup.appendChild(
        elSvg("circle", {
          cx: safeNum(lx + 4),
          cy: safeNum(ly),
          r: 3.3,
          fill: groupColors.get(g) ?? theme.accent
        })
      );
      panelGroup.appendChild(
        elSvg(
          "text",
          {
            class: "ggbi-legend-text",
            x: safeNum(lx + 11),
            y: safeNum(ly + lgFont * 0.34),
            fill: theme.textSecondary,
            "font-family": theme.fontFamily,
            "font-size": lgFont,
            "font-weight": "500"
          },
          lbl
        )
      );
      lx += iw;
    }
  }

  const gridX = panelRect.x + leftLabelW;
  const gridY = panelRect.y + topLegendH;
  const gridW = Math.max(40, panelRect.width - leftLabelW - 4);
  const gridH = Math.max(40, panelRect.height - topLegendH - bottomLabelH - 2);
  const cellW = Math.max(12, (gridW - gap * (k - 1)) / k);
  const cellH = Math.max(12, (gridH - gap * (k - 1)) / k);

  // Pair lookup map
  const statMap = new Map<string, SplomPairStat>();
  for (const s of result.pairStats) {
    statMap.set(`${s.rowVar}:${s.colVar}`, s);
  }

  const fmtVal = (v: number): string =>
    columnFormats?.y ? formatPbiValue(v, columnFormats.y, 2) : formatNum(v, 2);

  // Outer variable labels (left row headers + bottom column headers)
  const axisFont = Math.max(7.5, Math.min(10, Math.floor(Math.min(cellW, cellH) * 0.16)));
  for (let i = 0; i < k; i++) {
    const varLabel = truncateLabel(result.variables[i], Math.max(5, Math.floor(Math.min(cellW, cellH) / (axisFont * 0.56))));
    const ry = gridY + i * (cellH + gap) + cellH * 0.5;
    panelGroup.appendChild(
      elSvg(
        "text",
        {
          class: "ggbi-splom-row-label",
          x: safeNum(panelRect.x + 10),
          y: safeNum(ry),
          fill: theme.textSecondary,
          "font-family": theme.fontFamily,
          "font-size": axisFont,
          "font-weight": "600",
          "text-anchor": "middle",
          transform: `rotate(-90 ${(panelRect.x + 10).toFixed(1)} ${ry.toFixed(1)})`
        },
        varLabel
      )
    );
    const cx = gridX + i * (cellW + gap) + cellW * 0.5;
    panelGroup.appendChild(
      elSvg(
        "text",
        {
          class: "ggbi-splom-col-label",
          x: safeNum(cx),
          y: safeNum(gridY + gridH + axisFont + 4),
          fill: theme.textSecondary,
          "font-family": theme.fontFamily,
          "font-size": axisFont,
          "font-weight": "600",
          "text-anchor": "middle"
        },
        varLabel
      )
    );
  }

  const maxInteractiveDotsTotal = 1800;
  const pairCellCount = (k * (k - 1)) / 2;
  const dotRadius =
    cellW < 55 || result.matrix.length > 180 ? 1.8 : result.matrix.length > 70 ? 2.2 : 2.8;
  let interactiveDotsUsed = 0;
  let markCount = 0;
  const posTintTarget = theme.isDark ? "#EF4444" : "#DC2626";
  const negTintTarget = theme.isDark ? "#3B82F6" : "#2563EB";
  const rootGroup = elSvg("g", { class: "ggbi-splom-matrix" });

  for (let r = 0; r < k; r++) {
    for (let c = 0; c < k; c++) {
      const cx = gridX + c * (cellW + gap);
      const cy = gridY + r * (cellH + gap);
      const cellGroup = elSvg("g", { class: "ggbi-splom-cell", "data-row": r, "data-col": c });

      if (r === c) {
        // DIAGONAL: variable header + per-group normalized KDE curves
        cellGroup.appendChild(
          elSvg("rect", {
            x: safeNum(cx),
            y: safeNum(cy),
            width: safeNum(cellW),
            height: safeNum(cellH),
            rx: 3,
            fill: hc
              ? (highContrast?.background ?? theme.panelBackground)
              : theme.isDark
                ? "#1E293B"
                : "#F8FAFC",
            stroke: hc ? (highContrast?.foreground ?? theme.axisLine) : theme.panelBorder,
            "stroke-width": 1
          })
        );

        const hdrFont = Math.max(8, Math.min(11.5, Math.floor(Math.min(cellW * 0.14, cellH * 0.19))));
        const hdrChars = Math.max(5, Math.floor((cellW - 8) / (hdrFont * 0.56)));
        cellGroup.appendChild(
          elSvg(
            "text",
            {
              class: "ggbi-splom-diag-title",
              x: safeNum(cx + cellW * 0.5),
              y: safeNum(cy + hdrFont + 4),
              fill: theme.textPrimary,
              "font-family": theme.fontFamily,
              "font-size": hdrFont,
              "font-weight": "700",
              "text-anchor": "middle"
            },
            truncateLabel(result.variables[r], hdrChars)
          )
        );

        const kdes = result.diagKdes[r] ?? [];
        let maxD = 0;
        for (const kd of kdes) {
          for (const p of kd.points) {
            if (p.d > maxD) maxD = p.d;
          }
        }

        const kdeTop = cy + hdrFont + 8;
        const kdeBot = cy + cellH - 4;
        if (maxD > 0 && kdeBot > kdeTop + 8) {
          const [extMin, extMax] = result.extents[r];
          const kx = createLinearScale([extMin, extMax], [cx + 3, cx + cellW - 3]);
          const ky = createLinearScale([0, maxD * 1.08], [kdeBot, kdeTop]);

          for (const kd of kdes) {
            if (kd.points.length < 2) continue;
            const col = groupColors.get(kd.group) ?? theme.accent;
            const linePts = kd.points.map((p) => ({ x: kx.scale(p.x), y: ky.scale(p.d) }));
            const lineD = buildLinePath(linePts);
            if (!lineD) continue;
            const fillD = `${lineD} L${kx.scale(kd.points[kd.points.length - 1].x).toFixed(2)},${kdeBot.toFixed(2)} L${kx.scale(kd.points[0].x).toFixed(2)},${kdeBot.toFixed(2)} Z`;
            cellGroup.appendChild(
              elSvg("path", {
                class: "ggbi-splom-kde-fill",
                d: fillD,
                fill: col,
                opacity: hc ? 0.1 : 0.18,
                stroke: "none"
              })
            );
            cellGroup.appendChild(
              elSvg("path", {
                class: "ggbi-splom-kde-line",
                d: lineD,
                fill: "none",
                stroke: col,
                "stroke-width": 1.4
              })
            );
          }
        }
      } else if (r < c) {
        // UPPER TRIANGLE: Pearson r + stars with signed tint & auto-contrast text
        const stat = statMap.get(`${r}:${c}`);
        const rv = stat?.r ?? 0;
        const absR = Math.abs(rv);
        const bg = hc
          ? (highContrast?.background ?? theme.panelBackground)
          : mixColors(theme.panelBackground, rv >= 0 ? posTintTarget : negTintTarget, absR * (theme.isDark ? 0.65 : 0.52));
        const txtCol = hc ? (highContrast?.foreground ?? theme.textPrimary) : pickContrastText(bg, theme.textPrimary);
        const subCol = txtCol === "#F8FAFC" ? "#E2E8F0" : theme.textSecondary;

        const tile = elSvg("rect", {
          class: "ggbi-splom-corr-tile",
          x: safeNum(cx),
          y: safeNum(cy),
          width: safeNum(cellW),
          height: safeNum(cellH),
          rx: 3,
          fill: bg,
          stroke: hc ? (highContrast?.foreground ?? theme.axisLine) : theme.panelBorder,
          "stroke-width": hc ? 0.8 + absR * 2.4 : 1
        });

        const firstRow = rows[0];
        if (stat && firstRow) {
          attachMarkInteractivity(tile, {
            rowIndex: 0,
            ariaLabel: `Correlation ${result.variables[r]} vs ${result.variables[c]}: r = ${formatNum(stat.r, 2)}${stat.stars}, n = ${stat.n}`,
            selectionId: firstRow.selectionId,
            tooltip: {
              items: [
                { displayName: "Pair", value: `${result.variables[r]} vs ${result.variables[c]}` },
                { displayName: "Pearson r", value: `${formatNum(stat.r, 3)}${stat.stars ? ` ${stat.stars}` : ""}` },
                { displayName: "Significance", value: formatPEquation(stat.pValue) },
                { displayName: "Observations (n)", value: String(stat.n) }
              ],
              selectionId: firstRow.selectionId
            },
            callbacks,
            theme,
            highContrast,
            baseOpacity: 0.98
          });
        }
        cellGroup.appendChild(tile);
        markCount++;

        const rFont = Math.max(8, Math.min(15, Math.floor(Math.min(cellW * 0.16, cellH * 0.25))));
        const rText = stat ? `${cellW >= 62 ? "r = " : ""}${formatNum(stat.r, 2)}${stat.stars}` : "—";
        cellGroup.appendChild(
          elSvg(
            "text",
            {
              class: "ggbi-splom-corr-text",
              x: safeNum(cx + cellW * 0.5),
              y: safeNum(cy + cellH * 0.5 + (cellH >= 48 ? -1 : rFont * 0.34)),
              fill: txtCol,
              "font-family": theme.fontFamily,
              "font-size": rFont,
              "font-weight": "700",
              "text-anchor": "middle",
              "pointer-events": "none"
            },
            rText
          )
        );
        if (stat && cellH >= 48 && cellW >= 46) {
          cellGroup.appendChild(
            elSvg(
              "text",
              {
                class: "ggbi-splom-corr-n",
                x: safeNum(cx + cellW * 0.5),
                y: safeNum(cy + cellH * 0.5 + rFont + 1),
                fill: subCol,
                "font-family": theme.fontFamily,
                "font-size": Math.max(7.5, Math.min(9.5, rFont * 0.72)),
                "font-weight": "500",
                "text-anchor": "middle",
                "pointer-events": "none"
              },
              `n = ${stat.n}`
            )
          );
        }
      } else {
        // LOWER TRIANGLE: scatter dots colored by group + OLS trend line
        cellGroup.appendChild(
          elSvg("rect", {
            x: safeNum(cx),
            y: safeNum(cy),
            width: safeNum(cellW),
            height: safeNum(cellH),
            rx: 3,
            fill: theme.panelBackground,
            stroke: hc ? (highContrast?.foreground ?? theme.axisLine) : theme.panelBorder,
            "stroke-width": 1
          })
        );

        const pad = 4;
        const [xMin, xMax] = result.extents[c];
        const [yMin, yMax] = result.extents[r];
        const sx = createLinearScale([xMin, xMax], [cx + pad, cx + cellW - pad]);
        const sy = createLinearScale([yMin, yMax], [cy + cellH - pad, cy + pad]);

        const xs: number[] = [];
        const ys: number[] = [];
        const attachPerDot =
          interactiveDotsUsed + result.matrix.length <= maxInteractiveDotsTotal ||
          pairCellCount <= 3;

        for (const obs of result.matrix) {
          const vx = obs.values[c];
          const vy = obs.values[r];
          if (vx === null || vy === null) continue;
          xs.push(vx);
          ys.push(vy);
          const px = sx.scale(vx);
          const py = sy.scale(vy);
          const dotCol = groupColors.get(obs.group) ?? theme.accent;
          const dot = elSvg("circle", {
            class: "ggbi-splom-dot",
            cx: safeNum(px),
            cy: safeNum(py),
            r: dotRadius,
            fill: dotCol,
            opacity: hc ? 0.95 : 0.78
          });

          if (attachPerDot) {
            const rep = repRowByObs.get(obs.obsId);
            if (rep) {
              attachMarkInteractivity(dot, {
                rowIndex: rep.rowIndex,
                ariaLabel: `${obs.obsId} (${obs.group}): ${result.variables[c]} ${fmtVal(vx)}, ${result.variables[r]} ${fmtVal(vy)}`,
                selectionId: rep.row.selectionId,
                tooltip: {
                  items: [
                    { displayName: columnLabels.label ?? "Observation", value: obs.obsId },
                    { displayName: columnLabels.color ?? "Group", value: obs.group },
                    { displayName: result.variables[c], value: fmtVal(vx) },
                    { displayName: result.variables[r], value: fmtVal(vy) }
                  ],
                  selectionId: rep.row.selectionId
                },
                callbacks,
                theme,
                highContrast,
                baseOpacity: 0.78
              });
              interactiveDotsUsed++;
            }
          }
          cellGroup.appendChild(dot);
          markCount++;
        }

        // OLS trend line clamped inside cell box
        const ols = computeOls(xs, ys);
        if (ols) {
          const clampY = (v: number): number =>
            Math.max(cy + pad, Math.min(cy + cellH - pad, sy.scale(v)));
          cellGroup.appendChild(
            elSvg("line", {
              class: "ggbi-splom-ols",
              x1: safeNum(sx.scale(xMin)),
              y1: safeNum(clampY(ols.slope * xMin + ols.intercept)),
              x2: safeNum(sx.scale(xMax)),
              y2: safeNum(clampY(ols.slope * xMax + ols.intercept)),
              stroke: hc ? (highContrast?.hyperlink ?? highContrast?.foreground ?? theme.textPrimary) : theme.textPrimary,
              "stroke-width": 1.35,
              opacity: 0.75,
              "pointer-events": "none"
            })
          );
        }
      }

      rootGroup.appendChild(cellGroup);
    }
  }

  panelGroup.appendChild(rootGroup);

  return {
    renderMode: "svg",
    markCount,
    visibleLabelCount: 0
  };
}
