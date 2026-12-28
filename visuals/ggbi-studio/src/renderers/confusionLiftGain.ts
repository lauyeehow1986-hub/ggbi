import {
  DEFAULT_GG_MLOPS_V6_CONFIG,
  createBandScale,
  createLinearScale,
  getContinuousColor,
  type GGDataRow
} from "@ggbi/core";
import { computeConfusionLiftGain, type ConfusionInputRow } from "@ggbi/mlops";
import {
  attachMarkInteractivity,
  buildLinePath,
  drawAxesAndGrid,
  drawCustomReferenceLines,
  elSvg,
  formatNum,
  getHighContrastSeriesColor,
  getStatusPalette,
  safeNum,
  truncateLabel,
  type AxisTick
} from "./svgHelpers";
import type { PanelRenderContext, PanelRenderResult } from "./types";

function parseHexLuminance(color: string): number | null {
  const m = /^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/.exec(color.trim());
  if (!m) {
    return null;
  }
  const raw = m[1];
  const full =
    raw.length === 3
      ? raw[0] + raw[0] + raw[1] + raw[1] + raw[2] + raw[2]
      : raw;
  const toLinear = (ch: number): number => {
    const s = ch / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  };
  const r = toLinear(parseInt(full.slice(0, 2), 16));
  const g = toLinear(parseInt(full.slice(2, 4), 16));
  const b = toLinear(parseInt(full.slice(4, 6), 16));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function pickCellTextColor(fillHex: string, fallback: string): string {
  const lum = parseHexLuminance(fillHex);
  if (lum === null) {
    return fallback;
  }
  return lum > 0.42 ? "#111827" : "#F9FAFB";
}

function renderEmpty(
  ctx: PanelRenderContext<unknown>,
  xTitle: string,
  yTitle: string,
  message: string
): PanelRenderResult {
  const { panelGroup, panelRect, theme } = ctx;
  const isCompact = panelRect.width < 260 || panelRect.height < 140;
  drawAxesAndGrid(panelGroup, panelRect, theme, { xTitle, yTitle });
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

function drawBadge(
  parent: SVGGElement,
  className: string,
  x: number,
  y: number,
  lines: readonly string[],
  maxWidth: number,
  isCompact: boolean,
  theme: PanelRenderContext<unknown>["theme"],
  highContrast: PanelRenderContext<unknown>["highContrast"],
  alignRight = false
): number {
  const hc = Boolean(highContrast?.isHighContrast);
  const fontSize = isCompact ? 8 : 9.5;
  const maxLen = Math.max(1, ...lines.map((l) => l.length));
  const width = Math.min(
    Math.max(40, maxWidth),
    Math.max(isCompact ? 84 : 138, maxLen * fontSize * 0.56 + 14)
  );
  const lineH = fontSize + 4;
  const height = lines.length * lineH + 8;
  const bx = safeNum(alignRight ? x - width : x);
  const by = safeNum(y);

  const g = elSvg("g", { class: `ggbi-mlops-badge ${className}`.trim() });
  g.appendChild(
    elSvg("rect", {
      x: bx,
      y: by,
      width: Math.max(0, safeNum(width)),
      height: Math.max(0, safeNum(height)),
      rx: 4,
      fill: hc ? (highContrast?.background ?? "#000000") : theme.panelBackground,
      "fill-opacity": hc ? 1 : 0.92,
      stroke: hc ? (highContrast?.foreground ?? "#FFFFFF") : theme.panelBorder,
      "stroke-width": hc ? 1.4 : 1
    })
  );
  const maxChars = Math.max(8, Math.floor((width - 12) / (fontSize * 0.55)));
  lines.forEach((line, idx) => {
    g.appendChild(
      elSvg(
        "text",
        {
          x: safeNum(bx + 7),
          y: safeNum(by + 5 + (idx + 1) * lineH - 3),
          fill: idx === 0 ? theme.textPrimary : theme.textSecondary,
          "font-family": theme.fontFamily,
          "font-size": fontSize,
          "font-weight": idx === 0 ? "600" : "400"
        },
        truncateLabel(line, maxChars)
      )
    );
  });
  parent.appendChild(g);
  return lines.length;
}

export function renderConfusionLiftGain<TSelectionId>(
  ctx: PanelRenderContext<TSelectionId>
): PanelRenderResult {
  const {
    panelGroup,
    panelRect,
    rows,
    spec,
    theme,
    columnLabels,
    highContrast,
    callbacks,
    clipId
  } = ctx;
  const cfg = spec.mlopsV6 ?? DEFAULT_GG_MLOPS_V6_CONFIG;
  const mode = cfg.evalMode ?? "confusion";
  const isCompact = panelRect.width < 320 || panelRect.height < 180;
  const hc = Boolean(highContrast?.isHighContrast);
  const safeW = Math.max(10, safeNum(panelRect.width, 100));
  const safeH = Math.max(10, safeNum(panelRect.height, 100));
  const safeRect = { x: safeNum(panelRect.x), y: safeNum(panelRect.y), width: safeW, height: safeH };

  const actualTitle = columnLabels.x ?? "Actual";
  const predTitle = columnLabels.color ?? columnLabels.label ?? "Predicted";

  interface ParsedEntry {
    row: GGDataRow<TSelectionId>;
    input: ConfusionInputRow;
    actualStr: string;
    predStr: string;
  }

  const parsed: ParsedEntry[] = [];
  for (let i = 0; i < rows.length; i++) {
    const row = rows[i];
    if (row.x === null || row.x === undefined || String(row.x).trim() === "") {
      continue;
    }
    const rawY2: unknown = row.y2;
    const rawPred =
      row.color !== null && row.color !== undefined && String(row.color).trim() !== ""
        ? row.color
        : row.label !== null && row.label !== undefined && String(row.label).trim() !== ""
          ? row.label
          : typeof rawY2 === "string" && rawY2.trim() !== ""
            ? rawY2
            : null;
    if (rawPred === null || rawPred === undefined || String(rawPred).trim() === "") {
      continue;
    }
    const score =
      typeof row.y === "number" && Number.isFinite(row.y)
        ? row.y
        : typeof row.y2 === "number" && Number.isFinite(row.y2)
          ? row.y2
          : undefined;
    const actualStr = row.x instanceof Date ? row.x.toISOString().slice(0, 10) : String(row.x);
    const predStr = String(rawPred);
    parsed.push({
      row,
      actualStr,
      predStr,
      input: {
        actual: actualStr,
        predicted: predStr,
        score
      }
    });
  }

  if (parsed.length === 0) {
    return renderEmpty(
      ctx as PanelRenderContext<unknown>,
      mode === "confusion" ? actualTitle : "Population %",
      mode === "confusion" ? predTitle : mode === "gain" ? "Cumulative Gain (%)" : "Lift (×)",
      "Bind Actual (X), Predicted (Color/Label), and optional Score (Y)"
    );
  }

  const result = computeConfusionLiftGain(
    parsed.map((p) => p.input),
    { numDeciles: 10 }
  );

  if (result.labels.length === 0) {
    return renderEmpty(
      ctx as PanelRenderContext<unknown>,
      actualTitle,
      predTitle,
      "No valid classification records"
    );
  }

  const status = getStatusPalette(theme, highContrast);

  if (mode === "confusion") {
    const labels = result.labels;
    const headerReserve = isCompact ? 20 : 38;
    const matrixRect = {
      x: safeRect.x,
      y: safeRect.y + headerReserve,
      width: safeW,
      height: Math.max(20, safeH - headerReserve)
    };
    const xScale = createBandScale(labels, [matrixRect.x, matrixRect.x + matrixRect.width], 0.06, 0.04);
    const yScale = createBandScale(labels, [matrixRect.y, matrixRect.y + matrixRect.height], 0.06, 0.04);

    const xTicks: AxisTick[] = labels.map((lbl) => ({
      pos: safeNum(xScale.center(lbl)),
      label: lbl
    }));
    const yTicks: AxisTick[] = labels.map((lbl) => ({
      pos: safeNum(yScale.center(lbl)),
      label: lbl
    }));

    drawAxesAndGrid(panelGroup, matrixRect, theme, {
      xTicks,
      yTicks,
      xTitle: ctx.panelCount === 1 && !isCompact ? actualTitle : undefined,
      yTitle: ctx.panelCount === 1 && !isCompact ? predTitle : undefined,
      showXGrid: false,
      showYGrid: false,
      rotateXLabels: labels.length > 5
    });

    // Map each (actual, predicted) cell to a representative source row
    const cellRowMap = new Map<string, GGDataRow<TSelectionId>>();
    for (let i = 0; i < parsed.length; i++) {
      const key = `${parsed[i].actualStr}\u0000${parsed[i].predStr}`;
      if (!cellRowMap.has(key)) {
        cellRowMap.set(key, parsed[i].row);
      }
    }

    const clipped = elSvg("g", { class: "ggbi-marks", "clip-path": `url(#${clipId})` });
    const bw = Math.max(1, safeNum(xScale.bandwidth()));
    const bh = Math.max(1, safeNum(yScale.bandwidth()));
    let markCount = 0;
    let visibleLabelCount = 0;
    const fallbackRow = parsed[0].row;

    for (let r = 0; r < labels.length; r++) {
      for (let c = 0; c < labels.length; c++) {
        const actualLabel = labels[r];
        const predLabel = labels[c];
        const count = result.matrix[r][c];
        const norm = safeNum(result.rowNormalized[r][c], 0);
        const isDiag = r === c;

        const cx = safeNum(xScale.scale(actualLabel));
        const cy = safeNum(yScale.scale(predLabel));
        const fillColor = hc
          ? isDiag
            ? (highContrast?.tableAccent ?? highContrast?.foreground ?? "#FFFFFF")
            : (highContrast?.background ?? "#000000")
          : getContinuousColor(spec.palette, norm);
        const strokeColor = hc
          ? isDiag
            ? (highContrast?.hyperlink ?? highContrast?.foreground ?? "#FFFFFF")
            : (highContrast?.foreground ?? "#FFFFFF")
          : isDiag
            ? theme.textPrimary
            : theme.panelBackground;

        const cellRect = elSvg("rect", {
          class: isDiag ? "ggbi-confusion-cell ggbi-confusion-diag" : "ggbi-confusion-cell",
          x: cx,
          y: cy,
          width: bw,
          height: bh,
          rx: 2,
          fill: fillColor,
          stroke: strokeColor,
          "stroke-width": isDiag ? (hc ? 2.4 : 2) : 1
        });

        const repRow = cellRowMap.get(`${actualLabel}\u0000${predLabel}`) ?? fallbackRow;
        const pc = result.perClass[r];
        attachMarkInteractivity(cellRect, {
          rowIndex: repRow.rowIndex,
          ariaLabel: `Actual ${actualLabel}, Predicted ${predLabel}: count ${count} (${formatNum(norm * 100, 1)}% row-normalized)`,
          selectionId: repRow.selectionId,
          tooltip: {
            items: [
              { displayName: actualTitle, value: actualLabel },
              { displayName: predTitle, value: predLabel },
              { displayName: "Count", value: String(count) },
              { displayName: "Row %", value: `${formatNum(norm * 100, 1)}%` },
              { displayName: isDiag ? "Match" : "Type", value: isDiag ? "Diagonal (Correct)" : "Misclassified" },
              { displayName: `${actualLabel} Precision / Recall`, value: `${formatNum(pc.precision * 100, 1)}% / ${formatNum(pc.recall * 100, 1)}%` }
            ],
            selectionId: repRow.selectionId
          },
          callbacks,
          theme,
          highContrast,
          baseOpacity: 0.94
        });
        clipped.appendChild(cellRect);
        markCount++;

        if (bw >= 22 && bh >= 16) {
          const textColor = hc
            ? isDiag
              ? (highContrast?.background ?? "#000000")
              : (highContrast?.foreground ?? "#FFFFFF")
            : pickCellTextColor(fillColor, theme.textPrimary);
          const maxCountFont = isCompact ? 9 : Math.min(26, Math.max(12, Math.min(bw, bh) * 0.22));
          const fontSize = Math.max(7.5, Math.min(maxCountFont, Math.min(bw, bh) * 0.28));
          const showPct = bw >= 42 && bh >= 32;
          clipped.appendChild(
            elSvg(
              "text",
              {
                class: "ggbi-confusion-value",
                x: safeNum(cx + bw * 0.5),
                y: safeNum(cy + bh * 0.5 + (showPct ? -fontSize * 0.12 : fontSize * 0.34)),
                fill: textColor,
                "font-family": theme.fontFamily,
                "font-size": safeNum(fontSize),
                "font-weight": isDiag ? "700" : "500",
                "text-anchor": "middle",
                "pointer-events": "none"
              },
              String(count)
            )
          );
          visibleLabelCount++;
          if (showPct) {
            clipped.appendChild(
              elSvg(
                "text",
                {
                  class: "ggbi-confusion-pct",
                  x: safeNum(cx + bw * 0.5),
                  y: safeNum(cy + bh * 0.5 + fontSize * 1.05),
                  fill: textColor,
                  "font-family": theme.fontFamily,
                  "font-size": safeNum(Math.max(7, fontSize - 2)),
                  "text-anchor": "middle",
                  opacity: 0.9,
                  "pointer-events": "none"
                },
                `${formatNum(norm * 100, 0)}%`
              )
            );
            visibleLabelCount++;
          }
        }
      }
    }

    panelGroup.appendChild(clipped);

    const allNumericLabels = labels.every((l) => l.trim() !== "" && Number.isFinite(Number(l)));
    if (allNumericLabels) {
      drawCustomReferenceLines(
        panelGroup,
        matrixRect,
        theme,
        spec.styling,
        {
          xScale: (v) => {
            const idx = labels.findIndex((l) => Number(l) === v);
            return idx >= 0 ? xScale.center(labels[idx]) : Number.NaN;
          },
          yScale: (v) => {
            const idx = labels.findIndex((l) => Number(l) === v);
            return idx >= 0 ? yScale.center(labels[idx]) : Number.NaN;
          }
        },
        highContrast
      );
    } else {
      drawCustomReferenceLines(panelGroup, matrixRect, theme, spec.styling, {}, highContrast);
    }

    const badgeLines = isCompact
      ? [`Acc ${formatNum(result.accuracy * 100, 1)}% · F1 ${formatNum(result.macroF1, 2)} · κ ${formatNum(result.cohenKappa, 2)}`]
      : [
          `Accuracy ${formatNum(result.accuracy * 100, 1)}%   n=${result.total}`,
          `Macro F1 ${formatNum(result.macroF1, 3)}   Cohen κ ${formatNum(result.cohenKappa, 3)}`
        ];
    visibleLabelCount += drawBadge(
      panelGroup,
      "ggbi-confusion-badge",
      safeRect.x + safeW - 6,
      safeRect.y + 2,
      badgeLines,
      safeW - 12,
      isCompact,
      theme,
      highContrast,
      true
    );

    return { renderMode: "svg", markCount, visibleLabelCount };
  }

  // Score-based modes ("gain" or "lift")
  if (!result.hasScoreMetrics || result.deciles.length === 0) {
    return renderEmpty(
      ctx as PanelRenderContext<unknown>,
      mode === "gain" ? "Population (%)" : "Decile",
      mode === "gain" ? "Cumulative Gain (%)" : "Lift (×)",
      "Bind binary Actual (X) and numeric Score (Y) for Gain/Lift"
    );
  }

  // Map scored rows sorted descending to decile representative rows
  const scoredRows = parsed
    .filter((p) => typeof p.input.score === "number" && Number.isFinite(p.input.score))
    .map((p, idx) => ({ p, idx }))
    .sort((a, b) =>
      (b.p.input.score ?? 0) !== (a.p.input.score ?? 0)
        ? (b.p.input.score ?? 0) - (a.p.input.score ?? 0)
        : a.idx - b.idx
    );
  const numBins = result.deciles.length;
  const decileRepRow = result.deciles.map((_, d) => {
    const start = Math.floor((d * scoredRows.length) / numBins);
    return scoredRows[Math.min(start, scoredRows.length - 1)]?.p.row ?? parsed[0].row;
  });

  if (mode === "gain") {
    const xScale = createLinearScale([0, 100], [safeRect.x, safeRect.x + safeW]);
    const yScale = createLinearScale([0, 100], [safeRect.y + safeH, safeRect.y]);

    const xTicks: AxisTick[] = [0, 20, 40, 60, 80, 100].map((v) => ({
      pos: safeNum(xScale.scale(v)),
      label: `${v}%`
    }));
    const yTicks: AxisTick[] = [0, 20, 40, 60, 80, 100].map((v) => ({
      pos: safeNum(yScale.scale(v)),
      label: `${v}%`
    }));

    drawAxesAndGrid(panelGroup, safeRect, theme, {
      xTicks,
      yTicks,
      xTitle: ctx.panelCount === 1 && !isCompact ? "Cumulative Population (%)" : undefined,
      yTitle: ctx.panelCount === 1 && !isCompact ? "Cumulative Gain (%)" : undefined
    });

    const clipped = elSvg("g", { class: "ggbi-marks", "clip-path": `url(#${clipId})` });
    let markCount = 0;

    // Random diagonal baseline
    clipped.appendChild(
      elSvg("line", {
        class: "ggbi-gain-baseline",
        x1: safeNum(xScale.scale(0)),
        y1: safeNum(yScale.scale(0)),
        x2: safeNum(xScale.scale(100)),
        y2: safeNum(yScale.scale(100)),
        stroke: theme.textMuted,
        "stroke-width": 1.3,
        "stroke-dasharray": "5,4"
      })
    );

    const posColor = hc
      ? (highContrast?.foreground ?? "#FFFFFF")
      : getHighContrastSeriesColor(spec.palette, 0, 3, theme.isDark);
    const negColor = hc
      ? (highContrast?.foregroundNeutralSecondary ?? highContrast?.foreground ?? "#CCCCCC")
      : theme.textSecondary;
    const ksColor = hc ? (highContrast?.hyperlink ?? highContrast?.foreground ?? "#FFFF00") : status.alarm;

    const gainPts: Array<{ x: number; y: number }> = [
      { x: safeNum(xScale.scale(0)), y: safeNum(yScale.scale(0)) }
    ];
    const negPts: Array<{ x: number; y: number }> = [
      { x: safeNum(xScale.scale(0)), y: safeNum(yScale.scale(0)) }
    ];
    for (const d of result.deciles) {
      gainPts.push({
        x: safeNum(xScale.scale(d.cumulativePctTotal)),
        y: safeNum(yScale.scale(d.gainPct))
      });
      negPts.push({
        x: safeNum(xScale.scale(d.cumulativePctTotal)),
        y: safeNum(yScale.scale(d.cumulativePctNegatives))
      });
    }

    // Subtle cumulative negative curve so the KS vertical gap connects exact endpoints
    const negPathD = buildLinePath(negPts);
    if (negPathD) {
      clipped.appendChild(
        elSvg("path", {
          class: "ggbi-gain-neg-curve",
          d: negPathD,
          fill: "none",
          stroke: negColor,
          "stroke-width": 1.4,
          "stroke-dasharray": "3,3",
          opacity: hc ? 0.9 : 0.65
        })
      );
    }

    // Cumulative Gain (positive %) curve
    const gainPathD = buildLinePath(gainPts);
    if (gainPathD) {
      clipped.appendChild(
        elSvg("path", {
          class: "ggbi-gain-curve",
          d: gainPathD,
          fill: "none",
          stroke: posColor,
          "stroke-width": isCompact ? 2 : 2.6
        })
      );
    }

    // KS max vertical gap marker
    const maxKsItem = result.deciles.find((d) => d.decile === result.maxKsDecile);
    if (maxKsItem) {
      const kx = safeNum(xScale.scale(maxKsItem.cumulativePctTotal));
      const kyPos = safeNum(yScale.scale(maxKsItem.cumulativePctPositives));
      const kyNeg = safeNum(yScale.scale(maxKsItem.cumulativePctNegatives));
      clipped.appendChild(
        elSvg("line", {
          class: "ggbi-gain-ks-marker",
          x1: kx,
          y1: kyPos,
          x2: kx,
          y2: kyNeg,
          stroke: ksColor,
          "stroke-width": 2,
          "stroke-dasharray": "4,2"
        })
      );
      if (!isCompact) {
        clipped.appendChild(
          elSvg(
            "text",
            {
              class: "ggbi-gain-ks-label",
              x: safeNum(Math.min(safeRect.x + safeW - 6, kx + 6)),
              y: safeNum((kyPos + kyNeg) * 0.5),
              fill: ksColor,
              stroke: theme.panelBackground,
              "stroke-width": 2.5,
              "paint-order": "stroke",
              "font-family": theme.fontFamily,
              "font-size": 9.5,
              "font-weight": "700"
            },
            `KS=${formatNum(result.maxKs, 1)}%`
          )
        );
      }
    }

    // Interactive decile points
    for (let i = 0; i < result.deciles.length; i++) {
      const d = result.deciles[i];
      const repRow = decileRepRow[i];
      const px = safeNum(xScale.scale(d.cumulativePctTotal));
      const py = safeNum(yScale.scale(d.gainPct));
      const isKs = d.decile === result.maxKsDecile;

      const dot = elSvg("circle", {
        class: isKs ? "ggbi-gain-point ggbi-gain-ks-point" : "ggbi-gain-point",
        cx: px,
        cy: py,
        r: isKs ? (isCompact ? 4 : 5.2) : isCompact ? 3 : 4,
        fill: isKs ? ksColor : posColor,
        stroke: theme.panelBackground,
        "stroke-width": 1.2
      });
      attachMarkInteractivity(dot, {
        rowIndex: repRow.rowIndex,
        ariaLabel: `Decile ${d.decile}: ${formatNum(d.cumulativePctTotal, 0)}% pop, Gain ${formatNum(d.gainPct, 1)}%, Lift ${formatNum(d.lift, 2)}x, KS ${formatNum(d.ksDiff, 1)}%`,
        selectionId: repRow.selectionId,
        tooltip: {
          items: [
            { displayName: "Decile", value: `D${d.decile}` },
            { displayName: "Population %", value: `${formatNum(d.cumulativePctTotal, 1)}%` },
            { displayName: "Gain (Pos %)", value: `${formatNum(d.gainPct, 1)}%` },
            { displayName: "Negatives %", value: `${formatNum(d.cumulativePctNegatives, 1)}%` },
            { displayName: "KS Diff", value: `${formatNum(d.ksDiff, 1)}%` },
            { displayName: "Lift", value: `${formatNum(d.lift, 2)}×` },
            { displayName: "Score Range", value: `[${formatNum(d.minScore, 3)}, ${formatNum(d.maxScore, 3)}]` }
          ],
          selectionId: repRow.selectionId
        },
        callbacks,
        theme,
        highContrast,
        baseOpacity: 0.96
      });
      clipped.appendChild(dot);
      markCount++;
    }

    panelGroup.appendChild(clipped);

    drawCustomReferenceLines(
      panelGroup,
      safeRect,
      theme,
      spec.styling,
      {
        xScale: (v) => xScale.scale(v),
        yScale: (v) => yScale.scale(v)
      },
      highContrast
    );

    const badgeLines = isCompact
      ? [`KS ${formatNum(result.maxKs, 1)}% (D${result.maxKsDecile ?? "—"}) · AUC ${formatNum(result.aucApprox, 2)}`]
      : [
          `KS = ${formatNum(result.maxKs, 1)}%  @ D${result.maxKsDecile ?? "—"}`,
          `AUC = ${formatNum(result.aucApprox, 3)}   Pos: ${result.positiveClass ?? "—"}`
        ];
    const badgeLabels = drawBadge(
      panelGroup,
      "ggbi-gain-badge",
      safeRect.x + safeW - 6,
      safeRect.y + safeH - (isCompact ? 26 : 44),
      badgeLines,
      safeW - 12,
      isCompact,
      theme,
      highContrast,
      true
    );

    return { renderMode: "svg", markCount, visibleLabelCount: badgeLabels };
  }

  // Lift mode
  const decileLabels = result.deciles.map((d) => `D${d.decile}`);
  const maxLift = Math.max(1.2, ...result.deciles.map((d) => d.lift));
  const xScale = createBandScale(decileLabels, [safeRect.x, safeRect.x + safeW], 0.2, 0.08);
  const yScale = createLinearScale([0, maxLift * 1.15], [safeRect.y + safeH, safeRect.y]);

  const xTicks: AxisTick[] = result.deciles.map((d) => ({
    pos: safeNum(xScale.center(`D${d.decile}`)),
    label: `D${d.decile}`
  }));
  const yRawTicks = yScale.ticks(isCompact ? 3 : 6);
  const yTicks: AxisTick[] = yRawTicks
    .map((v) => ({ pos: safeNum(yScale.scale(v)), label: `${formatNum(v, 1)}×` }))
    .filter((t) => Number.isFinite(t.pos));

  drawAxesAndGrid(panelGroup, safeRect, theme, {
    xTicks,
    yTicks,
    xTitle: ctx.panelCount === 1 && !isCompact ? "Score Decile (High → Low)" : undefined,
    yTitle: ctx.panelCount === 1 && !isCompact ? "Cumulative Lift (×)" : undefined,
    showXGrid: false
  });

  const clipped = elSvg("g", { class: "ggbi-marks", "clip-path": `url(#${clipId})` });
  const bw = Math.max(1, safeNum(xScale.bandwidth()));
  const yZero = safeNum(yScale.scale(0));
  let markCount = 0;
  let visibleLabelCount = 0;

  for (let i = 0; i < result.deciles.length; i++) {
    const d = result.deciles[i];
    const repRow = decileRepRow[i];
    const label = `D${d.decile}`;
    const bx = safeNum(xScale.scale(label));
    const by = safeNum(yScale.scale(d.lift));
    const bh = Math.max(0, safeNum(yZero - by));
    const aboveBaseline = d.lift >= 1;
    const fill = hc
      ? aboveBaseline
        ? (highContrast?.tableAccent ?? highContrast?.foreground ?? "#FFFFFF")
        : (highContrast?.foregroundNeutralSecondary ?? highContrast?.foreground ?? "#CCCCCC")
      : aboveBaseline
        ? status.ok
        : theme.textMuted;

    const bar = elSvg("rect", {
      class: aboveBaseline ? "ggbi-lift-bar ggbi-lift-above" : "ggbi-lift-bar ggbi-lift-below",
      x: bx,
      y: by,
      width: bw,
      height: bh,
      rx: 2,
      fill,
      stroke: hc ? (highContrast?.foreground ?? "#FFFFFF") : theme.panelBackground,
      "stroke-width": hc ? 1 : 0.6
    });
    attachMarkInteractivity(bar, {
      rowIndex: repRow.rowIndex,
      ariaLabel: `Decile ${d.decile}: Lift ${formatNum(d.lift, 2)}x, Gain ${formatNum(d.gainPct, 1)}%`,
      selectionId: repRow.selectionId,
      tooltip: {
        items: [
          { displayName: "Decile", value: label },
          { displayName: "Lift", value: `${formatNum(d.lift, 2)}×` },
          { displayName: "Gain (Pos %)", value: `${formatNum(d.gainPct, 1)}%` },
          { displayName: "Count (Pos / Neg)", value: `${d.count} (${d.positives} / ${d.negatives})` },
          { displayName: "Score Range", value: `[${formatNum(d.minScore, 3)}, ${formatNum(d.maxScore, 3)}]` }
        ],
        selectionId: repRow.selectionId
      },
      callbacks,
      theme,
      highContrast,
      baseOpacity: 0.9
    });
    clipped.appendChild(bar);
    markCount++;

    if (!isCompact && bw >= 26 && bh >= 10) {
      clipped.appendChild(
        elSvg(
          "text",
          {
            class: "ggbi-lift-value",
            x: safeNum(bx + bw * 0.5),
            y: safeNum(Math.max(safeRect.y + 10, by - 4)),
            fill: theme.textPrimary,
            "font-family": theme.fontFamily,
            "font-size": 9,
            "font-weight": "600",
            "text-anchor": "middle",
            "pointer-events": "none"
          },
          `${formatNum(d.lift, 2)}×`
        )
      );
      visibleLabelCount++;
    }
  }

  // Dashed 1.0x baseline reference line
  const yBaseline = safeNum(yScale.scale(1));
  if (yBaseline >= safeRect.y && yBaseline <= safeRect.y + safeH) {
    clipped.appendChild(
      elSvg("line", {
        class: "ggbi-lift-baseline",
        x1: safeRect.x,
        y1: yBaseline,
        x2: safeRect.x + safeW,
        y2: yBaseline,
        stroke: hc ? (highContrast?.hyperlink ?? highContrast?.foreground ?? "#FFFF00") : status.alarm,
        "stroke-width": 1.6,
        "stroke-dasharray": "6,4"
      })
    );
    clipped.appendChild(
      elSvg(
        "text",
        {
          class: "ggbi-lift-baseline-label",
          x: safeNum(safeRect.x + safeW - 4),
          y: safeNum(yBaseline - 4 < safeRect.y + 10 ? yBaseline + 11 : yBaseline - 4),
          fill: hc ? (highContrast?.hyperlink ?? highContrast?.foreground ?? "#FFFF00") : status.alarm,
          stroke: theme.panelBackground,
          "stroke-width": 2.4,
          "paint-order": "stroke",
          "font-family": theme.fontFamily,
          "font-size": isCompact ? 8 : 9,
          "font-weight": "600",
          "text-anchor": "end"
        },
        "1.0× Baseline"
      )
    );
  }

  panelGroup.appendChild(clipped);

  drawCustomReferenceLines(
    panelGroup,
    safeRect,
    theme,
    spec.styling,
    {
      yScale: (v) => yScale.scale(v)
    },
    highContrast
  );

  const d1Lift = result.deciles[0]?.lift ?? 0;
  const badgeLines = isCompact
    ? [`D1 ${formatNum(d1Lift, 2)}× · AUC ${formatNum(result.aucApprox, 2)}`]
    : [
        `Top Decile Lift: ${formatNum(d1Lift, 2)}×`,
        `AUC ${formatNum(result.aucApprox, 3)}   KS ${formatNum(result.maxKs, 1)}%`
      ];
  visibleLabelCount += drawBadge(
    panelGroup,
    "ggbi-lift-badge",
    safeRect.x + safeW - 6,
    safeRect.y + 6,
    badgeLines,
    safeW - 12,
    isCompact,
    theme,
    highContrast,
    true
  );

  return { renderMode: "svg", markCount, visibleLabelCount };
}
