import { computeCalibrationAndDca } from "@ggbi/clinical";
import {
  DEFAULT_GG_CLINICAL_V4_CONFIG,
  createLinearScale,
  type GGDataRow,
  type GGPanelRect
} from "@ggbi/core";
import {
  attachMarkInteractivity,
  buildLinePath,
  buildNumericTicks,
  drawAxesAndGrid,
  elSvg,
  formatNum,
  getHighContrastSeriesColor,
  safeNum,
  toNumericX,
  truncateLabel
} from "./svgHelpers";
import type { PanelRenderContext, PanelRenderResult } from "./types";

function parseOutcome01(raw: unknown): 0 | 1 | null {
  if (typeof raw === "number" && Number.isFinite(raw)) {
    return raw >= 0.5 ? 1 : 0;
  }
  if (typeof raw === "boolean") {
    return raw ? 1 : 0;
  }
  if (typeof raw === "string") {
    const s = raw.trim().toLowerCase();
    if (s === "1" || s === "true" || s === "yes" || s === "event" || s === "pos") {
      return 1;
    }
    if (s === "0" || s === "false" || s === "no" || s === "none" || s === "neg") {
      return 0;
    }
  }
  return null;
}

function wilsonCi(k: number, n: number): [number, number] {
  if (n <= 0) {
    return [0, 0];
  }
  const z = 1.959963984540054;
  const p = k / n;
  const denom = 1 + (z * z) / n;
  const center = (p + (z * z) / (2 * n)) / denom;
  const half = (z * Math.sqrt((p * (1 - p) + (z * z) / (4 * n)) / n)) / denom;
  return [Math.max(0, center - half), Math.min(1, center + half)];
}

export function renderCalibrationDca<TSelectionId>(
  ctx: PanelRenderContext<TSelectionId>
): PanelRenderResult {
  const { panelGroup, panelRect, rows, spec, theme, highContrast, callbacks, defs } = ctx;
  const v4 = spec.clinicalV4 ?? DEFAULT_GG_CLINICAL_V4_CONFIG;
  const mode = v4.calibrationDcaMode ?? "both";
  const bins = Number.isFinite(v4.calibrationBins) ? Math.max(2, Math.round(v4.calibrationBins)) : 10;
  const isCompact = panelRect.width < 320 || panelRect.height < 160;

  const outcomes: Array<0 | 1> = [];
  const probs: number[] = [];
  const validRows: GGDataRow<TSelectionId>[] = [];

  for (const row of rows) {
    const p = toNumericX(row.x);
    const y = parseOutcome01(row.y);
    if (p === null || y === null || p < 0 || p > 1) {
      continue;
    }
    outcomes.push(y);
    probs.push(p);
    validRows.push(row);
  }

  const hasPos = outcomes.some((v) => v === 1);
  const hasNeg = outcomes.some((v) => v === 0);

  if (validRows.length < 4 || !hasPos || !hasNeg) {
    drawAxesAndGrid(panelGroup, panelRect, theme, {
      xTitle: "Predicted Probability",
      yTitle: "Observed Rate"
    });
    panelGroup.appendChild(
      elSvg(
        "text",
        {
          class: "ggbi-empty-state",
          x: panelRect.x + panelRect.width * 0.5,
          y: panelRect.y + panelRect.height * 0.5,
          fill: theme.textMuted,
          "font-family": theme.fontFamily,
          "font-size": isCompact ? 9 : theme.fontSizeLabel,
          "text-anchor": "middle"
        },
        "Bind probability [0,1] (X) and binary 0/1 outcome (Y)"
      )
    );
    return { renderMode: "svg", markCount: 0, visibleLabelCount: 0 };
  }

  const result = computeCalibrationAndDca(outcomes, probs, bins);
  const hc = highContrast?.isHighContrast;
  const colorModel = hc
    ? highContrast.foreground
    : getHighContrastSeriesColor(spec.palette, 0, 2, theme.isDark);
  const colorAll = hc
    ? (highContrast.hyperlink ?? highContrast.foreground)
    : getHighContrastSeriesColor(spec.palette, 1, 2, theme.isDark);
  const colorRef = hc ? highContrast.foreground : theme.textMuted;

  const gap = isCompact ? 28 : 44;
  let calRect: GGPanelRect | null = null;
  let dcaRect: GGPanelRect | null = null;

  if (mode === "calibration") {
    calRect = panelRect;
  } else if (mode === "dca") {
    dcaRect = panelRect;
  } else if (panelRect.width >= 300) {
    const w = Math.max(40, (panelRect.width - gap) * 0.5);
    calRect = { x: panelRect.x, y: panelRect.y, width: w, height: panelRect.height };
    dcaRect = { x: panelRect.x + w + gap, y: panelRect.y, width: w, height: panelRect.height };
  } else {
    const h = Math.max(36, (panelRect.height - gap) * 0.5);
    calRect = { x: panelRect.x, y: panelRect.y, width: panelRect.width, height: h };
    dcaRect = { x: panelRect.x, y: panelRect.y + h + gap, width: panelRect.width, height: h };
  }

  let markCount = 0;

  if (calRect) {
    const cCompact = calRect.width < 200 || calRect.height < 130;
    const xScale = createLinearScale([0, 1], [calRect.x, calRect.x + calRect.width]);
    const yScale = createLinearScale([0, 1], [calRect.y + calRect.height, calRect.y]);

    const calClipId = `${ctx.clipId}-cal`;
    const calClip = elSvg("clipPath", { id: calClipId });
    calClip.appendChild(
      elSvg("rect", {
        x: Math.max(0, calRect.x - 2),
        y: Math.max(0, calRect.y - 2),
        width: calRect.width + 4,
        height: calRect.height + 4
      })
    );
    defs.appendChild(calClip);

    drawAxesAndGrid(panelGroup, calRect, theme, {
      xTicks: buildNumericTicks(xScale, calRect.width, 1),
      yTicks: buildNumericTicks(yScale, calRect.height, 1),
      xTitle: cCompact ? undefined : "Predicted Probability",
      yTitle: cCompact ? undefined : "Observed Event Rate"
    });

    // Sub-panel header
    panelGroup.appendChild(
      elSvg(
        "text",
        {
          class: "ggbi-subpanel-title",
          x: calRect.x + calRect.width * 0.5,
          y: calRect.y - 4,
          fill: theme.textPrimary,
          "font-family": theme.fontFamily,
          "font-size": cCompact ? 8 : 10,
          "font-weight": "700",
          "text-anchor": "middle"
        },
        "Calibration (TRIPOD+AI)"
      )
    );

    const g = elSvg("g", { class: "ggbi-cal-marks", "clip-path": `url(#${calClipId})` });

    // Ideal 45-degree diagonal
    g.appendChild(
      elSvg("line", {
        class: "ggbi-cal-ideal",
        x1: xScale.scale(0),
        y1: yScale.scale(0),
        x2: xScale.scale(1),
        y2: yScale.scale(1),
        stroke: colorRef,
        "stroke-width": 1.2,
        "stroke-dasharray": "5,4"
      })
    );

    // Binned polyline
    const binPts = result.calibrationBins.map((b) => ({
      x: xScale.scale(b.meanPred),
      y: yScale.scale(b.obsRate)
    }));
    if (binPts.length > 1) {
      g.appendChild(
        elSvg("path", {
          class: "ggbi-cal-line",
          d: buildLinePath(binPts),
          fill: "none",
          stroke: colorModel,
          "stroke-width": 2.0
        })
      );
      markCount++;
    }

    // CI whiskers + bin markers
    result.calibrationBins.forEach((b, idx) => {
      const k = Math.round(b.obsRate * b.count);
      const [lo, hi] = wilsonCi(k, b.count);
      const cx = xScale.scale(b.meanPred);
      const cy = yScale.scale(b.obsRate);
      const yLo = yScale.scale(lo);
      const yHi = yScale.scale(hi);

      g.appendChild(
        elSvg("line", {
          class: "ggbi-cal-ci",
          x1: cx,
          y1: yLo,
          x2: cx,
          y2: yHi,
          stroke: colorModel,
          "stroke-width": 1.2,
          opacity: 0.85
        })
      );
      // Whisker caps
      g.appendChild(
        elSvg("line", { x1: cx - 3, y1: yLo, x2: cx + 3, y2: yLo, stroke: colorModel, "stroke-width": 1.1 })
      );
      g.appendChild(
        elSvg("line", { x1: cx - 3, y1: yHi, x2: cx + 3, y2: yHi, stroke: colorModel, "stroke-width": 1.1 })
      );

      const dot = elSvg("circle", {
        class: "ggbi-cal-point",
        cx,
        cy,
        r: cCompact ? 2.8 : 4.0,
        fill: colorModel,
        stroke: theme.panelBackground,
        "stroke-width": 1.0
      });
      const sampleRow = validRows[Math.min(idx, validRows.length - 1)];
      attachMarkInteractivity(dot, {
        rowIndex: sampleRow.rowIndex,
        ariaLabel: `Bin ${b.bin}: pred ${formatNum(b.meanPred, 2)}, obs ${formatNum(b.obsRate, 2)}`,
        selectionId: sampleRow.selectionId,
        tooltip: {
          items: [
            { displayName: "Calibration Bin", value: `${b.bin} (n=${b.count})` },
            { displayName: "Mean Predicted", value: formatNum(b.meanPred, 3) },
            { displayName: "Observed Rate", value: formatNum(b.obsRate, 3) },
            { displayName: "95% Wilson CI", value: `${formatNum(lo, 3)} – ${formatNum(hi, 3)}` }
          ],
          selectionId: sampleRow.selectionId
        },
        callbacks,
        theme,
        highContrast,
        baseOpacity: 0.96
      });
      g.appendChild(dot);
      markCount++;
    });

    panelGroup.appendChild(g);

    // Scorecard (top-left inside calibration panel)
    const scFont = cCompact ? 7 : 8.5;
    const scLineH = cCompact ? 9.5 : 11.5;
    const scLines = cCompact
      ? [
          `Int=${formatNum(result.calibrationIntercept, 2)} Slp=${formatNum(result.calibrationSlope, 2)}`,
          `Brier=${formatNum(result.brierScore, 3)} ICI=${formatNum(result.ici, 3)}`
        ]
      : [
          `Intercept: ${formatNum(result.calibrationIntercept, 3)}`,
          `Slope: ${formatNum(result.calibrationSlope, 3)}`,
          `Brier: ${formatNum(result.brierScore, 3)}`,
          `ICI: ${formatNum(result.ici, 3)}`
        ];
    const scW = Math.min(calRect.width - 10, cCompact ? 116 : 112);
    const scH = scLines.length * scLineH + 7;
    const scX = calRect.x + 5;
    const scY = calRect.y + 5;
    const card = elSvg("g", { class: "ggbi-cal-scorecard" });
    card.appendChild(
      elSvg("rect", {
        x: scX,
        y: scY,
        width: scW,
        height: scH,
        rx: 3,
        fill: theme.panelBackground,
        stroke: hc ? highContrast.foreground : theme.panelBorder,
        "stroke-width": 0.9,
        opacity: 0.93
      })
    );
    scLines.forEach((line, idx) => {
      card.appendChild(
        elSvg(
          "text",
          {
            x: scX + 5,
            y: scY + 9 + idx * scLineH,
            fill: theme.textPrimary,
            "font-family": theme.fontFamily,
            "font-size": scFont,
            "font-weight": idx === 0 ? "600" : "400"
          },
          truncateLabel(line, cCompact ? 24 : 22)
        )
      );
    });
    panelGroup.appendChild(card);
  }

  if (dcaRect) {
    const dCompact = dcaRect.width < 200 || dcaRect.height < 130;
    const dcaPts = result.dcaCurve;
    const maxPt = Math.max(0.5, ...dcaPts.map((d) => d.thresholdPt));
    const maxNb = Math.max(
      result.prevalence,
      ...dcaPts.map((d) => d.netBenefitModel)
    );
    const minNb = Math.min(
      -0.05,
      Math.max(-0.25, Math.min(...dcaPts.map((d) => d.netBenefitModel)))
    );

    const xScale = createLinearScale([0, maxPt], [dcaRect.x, dcaRect.x + dcaRect.width]);
    const yScale = createLinearScale(
      [minNb, Math.max(0.1, maxNb * 1.15)],
      [dcaRect.y + dcaRect.height, dcaRect.y]
    );

    const dcaClipId = `${ctx.clipId}-dca`;
    const dcaClip = elSvg("clipPath", { id: dcaClipId });
    dcaClip.appendChild(
      elSvg("rect", {
        x: Math.max(0, dcaRect.x - 2),
        y: Math.max(0, dcaRect.y - 2),
        width: dcaRect.width + 4,
        height: dcaRect.height + 4
      })
    );
    defs.appendChild(dcaClip);

    drawAxesAndGrid(panelGroup, dcaRect, theme, {
      xTicks: buildNumericTicks(xScale, dcaRect.width, 2),
      yTicks: buildNumericTicks(yScale, dcaRect.height, 2),
      xTitle: dCompact ? undefined : "Threshold Probability (pt)",
      yTitle: dCompact ? undefined : "Net Benefit"
    });

    panelGroup.appendChild(
      elSvg(
        "text",
        {
          class: "ggbi-subpanel-title",
          x: dcaRect.x + dcaRect.width * 0.5,
          y: dcaRect.y - 4,
          fill: theme.textPrimary,
          "font-family": theme.fontFamily,
          "font-size": dCompact ? 8 : 10,
          "font-weight": "700",
          "text-anchor": "middle"
        },
        "Decision Curve Analysis"
      )
    );

    const g = elSvg("g", { class: "ggbi-dca-marks", "clip-path": `url(#${dcaClipId})` });

    // Treat None (dotted y = 0)
    g.appendChild(
      elSvg("line", {
        class: "ggbi-dca-treat-none",
        x1: xScale.scale(0),
        y1: yScale.scale(0),
        x2: xScale.scale(maxPt),
        y2: yScale.scale(0),
        stroke: colorRef,
        "stroke-width": 1.4,
        "stroke-dasharray": "2,3"
      })
    );
    markCount++;

    // Treat All (dashed)
    const allPts = dcaPts.map((d) => ({
      x: xScale.scale(d.thresholdPt),
      y: yScale.scale(d.netBenefitTreatAll)
    }));
    g.appendChild(
      elSvg("path", {
        class: "ggbi-dca-treat-all",
        d: buildLinePath(allPts),
        fill: "none",
        stroke: colorAll,
        "stroke-width": 1.7,
        "stroke-dasharray": "6,4"
      })
    );
    markCount++;

    // Model (solid)
    const modelPts = dcaPts.map((d) => ({
      x: xScale.scale(d.thresholdPt),
      y: yScale.scale(d.netBenefitModel)
    }));
    g.appendChild(
      elSvg("path", {
        class: "ggbi-dca-model",
        d: buildLinePath(modelPts),
        fill: "none",
        stroke: colorModel,
        "stroke-width": 2.3
      })
    );
    markCount++;

    // Interactive hover points along Model curve
    dcaPts.forEach((d, idx) => {
      if (dCompact && idx % 3 !== 0) {
        return;
      }
      const pt = elSvg("circle", {
        class: "ggbi-dca-point",
        cx: safeNum(xScale.scale(d.thresholdPt)),
        cy: safeNum(yScale.scale(d.netBenefitModel)),
        r: dCompact ? 2.2 : 3.2,
        fill: colorModel,
        stroke: theme.panelBackground,
        "stroke-width": 0.7
      });
      const sampleRow = validRows[Math.min(idx, validRows.length - 1)];
      attachMarkInteractivity(pt, {
        rowIndex: sampleRow.rowIndex,
        ariaLabel: `pt=${formatNum(d.thresholdPt, 2)}, NB=${formatNum(d.netBenefitModel, 3)}`,
        selectionId: sampleRow.selectionId,
        tooltip: {
          items: [
            { displayName: "Threshold pt", value: formatNum(d.thresholdPt, 2) },
            { displayName: "NB Model", value: formatNum(d.netBenefitModel, 3) },
            { displayName: "NB Treat All", value: formatNum(d.netBenefitTreatAll, 3) },
            { displayName: "Avoided / 100", value: formatNum(d.netInterventionsAvoidedPer100, 1) }
          ],
          selectionId: sampleRow.selectionId
        },
        callbacks,
        theme,
        highContrast,
        baseOpacity: 0.92
      });
      g.appendChild(pt);
      markCount++;
    });

    panelGroup.appendChild(g);

    // DCA legend (top-right)
    const legFont = dCompact ? 7 : 8.5;
    const legRowH = dCompact ? 10 : 12;
    const legW = Math.min(dcaRect.width - 10, dCompact ? 80 : 96);
    const legH = legRowH * 3 + 7;
    const lx = dcaRect.x + dcaRect.width - legW - 5;
    const ly = dcaRect.y + 5;
    const leg = elSvg("g", { class: "ggbi-dca-legend" });
    leg.appendChild(
      elSvg("rect", {
        x: lx,
        y: ly,
        width: legW,
        height: legH,
        rx: 3,
        fill: theme.panelBackground,
        stroke: hc ? highContrast.foreground : theme.panelBorder,
        "stroke-width": 0.9,
        opacity: 0.93
      })
    );

    const items = [
      { label: "Model", color: colorModel, dash: "" },
      { label: "Treat All", color: colorAll, dash: "5,3" },
      { label: "Treat None", color: colorRef, dash: "2,2" }
    ];
    items.forEach((it, idx) => {
      const y = ly + 9 + idx * legRowH;
      leg.appendChild(
        elSvg("line", {
          x1: lx + 6,
          y1: y,
          x2: lx + 20,
          y2: y,
          stroke: it.color,
          "stroke-width": 1.8,
          "stroke-dasharray": it.dash || undefined
        })
      );
      leg.appendChild(
        elSvg(
          "text",
          {
            x: lx + 24,
            y: y + legFont * 0.34,
            fill: theme.textPrimary,
            "font-family": theme.fontFamily,
            "font-size": legFont
          },
          it.label
        )
      );
    });
    panelGroup.appendChild(leg);
  }

  return { renderMode: "svg", markCount, visibleLabelCount: 0 };
}
