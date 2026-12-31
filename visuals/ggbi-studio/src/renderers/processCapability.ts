import {
  DEFAULT_GG_QUALITY_V4_CONFIG,
  createLinearScale,
  getDiscreteColor,
  type GGDataRow
} from "@ggbi/core";
import { computeNonNormalCapability, computeNormalCapability } from "@ggbi/spc";
import {
  attachMarkInteractivity,
  buildLinePath,
  buildNumericTicks,
  drawAxesAndGrid,
  drawCustomReferenceLines,
  elSvg,
  formatNum,
  safeNum,
  toNumericX,
  truncateLabel
} from "./svgHelpers";
import type { PanelRenderContext, PanelRenderResult } from "./types";

function gaussianPdf(x: number, mean: number, sd: number): number {
  const s = Math.max(sd, 1e-12);
  const z = (x - mean) / s;
  return (1 / (s * Math.sqrt(2 * Math.PI))) * Math.exp(-0.5 * z * z);
}

function kdeEstimate(x: number, values: ReadonlyArray<number>, bandwidth: number): number {
  const bw = Math.max(bandwidth, 1e-9);
  const invN = 1 / values.length;
  let sum = 0;
  for (let i = 0; i < values.length; i++) {
    const u = (x - values[i]) / bw;
    sum += Math.exp(-0.5 * u * u) / Math.sqrt(2 * Math.PI);
  }
  return (sum * invN) / bw;
}

export function renderProcessCapability<TSelectionId>(
  ctx: PanelRenderContext<TSelectionId>
): PanelRenderResult {
  const { panelGroup, panelRect, rows, spec, theme, columnLabels, columnFormats, highContrast, callbacks, clipId } = ctx;
  const q4 = spec.qualityV4 ?? DEFAULT_GG_QUALITY_V4_CONFIG;
  const isNonNormal = q4.capabilityMode === "non_normal";
  const isCompact = panelRect.width < 280 || panelRect.height < 160;

  const observations: number[] = [];
  const obsRows: GGDataRow<TSelectionId>[] = [];
  let usedFallbackX = false;
  for (const row of rows) {
    if (typeof row.y === "number" && Number.isFinite(row.y)) {
      observations.push(row.y);
      obsRows.push(row);
    }
  }
  if (observations.length < 2) {
    usedFallbackX = true;
    observations.length = 0;
    obsRows.length = 0;
    for (const row of rows) {
      const x = toNumericX(row.x);
      if (x !== null) {
        observations.push(x);
        obsRows.push(row);
      }
    }
  }
  const measureLabel = usedFallbackX
    ? (columnLabels.x ?? "Measurement")
    : (columnLabels.y ?? "Measurement");

  if (observations.length < 2) {
    drawAxesAndGrid(panelGroup, panelRect, theme, {
      xTitle: measureLabel,
      yTitle: "Count"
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
        "Need ≥ 2 numeric observations for Process Capability"
      )
    );
    return { renderMode: "svg", markCount: 0, visibleLabelCount: 0 };
  }

  const n = observations.length;
  const mean = observations.reduce((a, b) => a + b, 0) / n;
  const sd = Math.sqrt(observations.reduce((acc, v) => acc + (v - mean) ** 2, 0) / Math.max(1, n - 1));
  const minVal = Math.min(...observations);
  const maxVal = Math.max(...observations);

  const hasValidSpec =
    q4.specLsl !== null &&
    q4.specUsl !== null &&
    Number.isFinite(q4.specLsl) &&
    Number.isFinite(q4.specUsl) &&
    q4.specUsl > q4.specLsl;

  const autoLimits = !hasValidSpec;
  const spread = sd > 1e-12 ? sd : Math.max(Math.abs(mean) * 0.05, 1);
  const lsl = hasValidSpec ? (q4.specLsl as number) : mean - 3.5 * spread;
  const usl = hasValidSpec ? (q4.specUsl as number) : mean + 3.5 * spread;
  const target =
    q4.specTarget !== null && Number.isFinite(q4.specTarget)
      ? q4.specTarget
      : (lsl + usl) * 0.5;

  const normalCap = computeNormalCapability(observations, lsl, usl, target);
  const nonNormalCap = isNonNormal ? computeNonNormalCapability(observations, lsl, usl, target) : null;

  const domMin = Math.min(minVal, lsl);
  const domMax = Math.max(maxVal, usl);
  const pad = Math.max((domMax - domMin) * 0.08, 1e-6);
  const xDomain: [number, number] = [domMin - pad, domMax + pad];

  // Histogram bins
  const binCount = Math.max(5, Math.min(20, Math.round(1 + 3.322 * Math.log10(n)) + 2));
  const dataSpan = Math.max(maxVal - minVal, spread);
  const binStart = Math.min(minVal, domMin);
  const binEnd = Math.max(maxVal, domMax);
  const binW = Math.max((binEnd - binStart) / binCount, dataSpan / binCount);
  const bins = Array.from({ length: binCount }, (_, i) => ({
    x0: binStart + i * binW,
    x1: binStart + (i + 1) * binW,
    count: 0
  }));
  for (const v of observations) {
    const idx = Math.max(0, Math.min(binCount - 1, Math.floor((v - binStart) / binW)));
    bins[idx].count++;
  }

  const maxBinCount = Math.max(1, ...bins.map((b) => b.count));
  const kdeBw = Math.max(1.06 * spread * Math.pow(n, -0.2), binW * 0.35);

  const curveSamples = 64;
  const overallPtsVal: Array<{ x: number; y: number }> = [];
  const withinPtsVal: Array<{ x: number; y: number }> = [];
  let maxCurveY = maxBinCount;

  for (let i = 0; i <= curveSamples; i++) {
    const xv = xDomain[0] + (i / curveSamples) * (xDomain[1] - xDomain[0]);
    const scaleFactor = n * binW;
    if (isNonNormal) {
      const yKde = kdeEstimate(xv, observations, kdeBw) * scaleFactor;
      overallPtsVal.push({ x: xv, y: yKde });
      if (yKde > maxCurveY) {
        maxCurveY = yKde;
      }
    } else {
      const yOv = gaussianPdf(xv, normalCap.mean, normalCap.sigmaOverall) * scaleFactor;
      const yWi = gaussianPdf(xv, normalCap.mean, normalCap.sigmaWithin) * scaleFactor;
      overallPtsVal.push({ x: xv, y: yOv });
      withinPtsVal.push({ x: xv, y: yWi });
      if (yOv > maxCurveY) {
        maxCurveY = yOv;
      }
      if (yWi > maxCurveY) {
        maxCurveY = yWi;
      }
    }
  }

  const xScale = createLinearScale(xDomain, [panelRect.x, panelRect.x + panelRect.width]);
  const yScale = createLinearScale([0, maxCurveY * 1.18], [panelRect.y + panelRect.height, panelRect.y]);

  drawAxesAndGrid(panelGroup, panelRect, theme, {
    xTicks: buildNumericTicks(xScale, panelRect.width, 2, columnFormats?.y),
    yTicks: buildNumericTicks(yScale, panelRect.height, 0),
    xTitle: ctx.panelCount === 1 ? measureLabel : undefined,
    yTitle: ctx.panelCount === 1 ? "Count" : undefined
  });

  const hc = highContrast?.isHighContrast;
  const barFill = hc ? highContrast.background : getDiscreteColor(spec.palette, 0, 2);
  const barStroke = hc ? highContrast.foreground : theme.panelBackground;
  const curveOverallColor = hc ? highContrast.foreground : "#0F172A";
  const curveWithinColor = hc ? (highContrast.hyperlink ?? highContrast.foreground) : "#0072B2";
  const specColor = hc ? (highContrast.bad ?? highContrast.foreground) : "#B91C1C";
  const targetColor = hc ? highContrast.foreground : "#0F766E";
  const warnBg = hc ? highContrast.background : "#FFF7ED";
  const warnStroke = hc ? highContrast.foreground : "#9A3412";
  const warnText = hc ? highContrast.foreground : "#7C2D12";

  const clipped = elSvg("g", { class: "ggbi-marks", "clip-path": `url(#${clipId})` });
  let markCount = 0;

  // Histogram bars
  const baseY = yScale.scale(0);
  bins.forEach((b, idx) => {
    const x0 = xScale.scale(b.x0);
    const x1 = xScale.scale(b.x1);
    const y = yScale.scale(b.count);
    const bar = elSvg("rect", {
      class: "ggbi-cap-bar",
      x: safeNum(x0 + 0.5),
      y: safeNum(y),
      width: Math.max(1, safeNum(x1 - x0 - 1)),
      height: Math.max(0, safeNum(baseY - y)),
      fill: barFill,
      "fill-opacity": hc ? 0.25 : 0.62,
      stroke: barStroke,
      "stroke-width": hc ? 1.1 : 0.8
    });
    const sampleRow = obsRows[Math.min(idx, obsRows.length - 1)];
    attachMarkInteractivity(bar, {
      rowIndex: sampleRow.rowIndex,
      ariaLabel: `Bin ${formatNum(b.x0, 2)}–${formatNum(b.x1, 2)}: count ${b.count}`,
      selectionId: sampleRow.selectionId,
      tooltip: {
        items: [
          { displayName: "Range", value: `${formatNum(b.x0, 3)} – ${formatNum(b.x1, 3)}` },
          { displayName: "Count", value: String(b.count) },
          { displayName: "% Total", value: `${formatNum((b.count / n) * 100, 1)}%` }
        ],
        selectionId: sampleRow.selectionId
      },
      callbacks,
      theme,
      highContrast,
      baseOpacity: 0.9,
      applyOpacity: false
    });
    clipped.appendChild(bar);
    markCount++;
  });

  // Fitted density curve(s)
  clipped.appendChild(
    elSvg("path", {
      class: "ggbi-cap-curve-overall",
      d: buildLinePath(overallPtsVal.map((p) => ({ x: xScale.scale(p.x), y: yScale.scale(p.y) }))),
      fill: "none",
      stroke: curveOverallColor,
      "stroke-width": 2.1
    })
  );
  markCount++;

  if (!isNonNormal && withinPtsVal.length > 0) {
    clipped.appendChild(
      elSvg("path", {
        class: "ggbi-cap-curve-within",
        d: buildLinePath(withinPtsVal.map((p) => ({ x: xScale.scale(p.x), y: yScale.scale(p.y) }))),
        fill: "none",
        stroke: curveWithinColor,
        "stroke-width": 1.8,
        "stroke-dasharray": "5,4"
      })
    );
    markCount++;
  }

  // LSL, Target, USL vertical lines
  const specLines: Array<{ val: number; label: string; color: string; dash: string }> = [
    { val: lsl, label: autoLimits ? `LSL ${formatNum(lsl, 2)} (auto)` : `LSL ${formatNum(lsl, 2)}`, color: specColor, dash: "6,4" },
    { val: target, label: `T ${formatNum(target, 2)}`, color: targetColor, dash: "2,3" },
    { val: usl, label: autoLimits ? `USL ${formatNum(usl, 2)} (auto)` : `USL ${formatNum(usl, 2)}`, color: specColor, dash: "6,4" }
  ];
  specLines.forEach((sl) => {
    const px = xScale.scale(sl.val);
    clipped.appendChild(
      elSvg("line", {
        class: "ggbi-cap-spec-line",
        x1: px,
        y1: panelRect.y,
        x2: px,
        y2: panelRect.y + panelRect.height,
        stroke: sl.color,
        "stroke-width": 1.5,
        "stroke-dasharray": sl.dash
      })
    );
  });

  panelGroup.appendChild(clipped);

  drawCustomReferenceLines(
    panelGroup,
    panelRect,
    theme,
    spec.styling,
    {
      xScale: (v) => xScale.scale(v),
      yScale: (v) => yScale.scale(v)
    },
    highContrast
  );

  // Spec line top labels
  specLines.forEach((sl, idx) => {
    const px = xScale.scale(sl.val);
    const anchor = idx === 0 ? "start" : idx === 2 ? "end" : "middle";
    const xOff = idx === 0 ? 3 : idx === 2 ? -3 : 0;
    panelGroup.appendChild(
      elSvg(
        "text",
        {
          class: "ggbi-cap-spec-label",
          x: safeNum(px + xOff),
          y: panelRect.y - 4,
          fill: sl.color,
          "font-family": theme.fontFamily,
          "font-size": isCompact ? 7 : 8.5,
          "font-weight": "700",
          "text-anchor": anchor
        },
        truncateLabel(sl.label, isCompact ? 11 : 18)
      )
    );
  });

  // Scorecard box (top-right inside panel)
  const scFont = isCompact ? 7 : 8.5;
  const scLineH = isCompact ? 9.5 : 12;
  const scLines = isNonNormal && nonNormalCap
    ? [
        `Box-Cox λ=${formatNum(nonNormalCap.boxCox.optimalLambda, 2)}${nonNormalCap.boxCox.negativeLambdaBoundsSwapped ? " (swap)" : ""}`,
        `Cnp = ${formatNum(nonNormalCap.clementsPercentile.cnp, 2)}`,
        `Cnpk = ${formatNum(nonNormalCap.clementsPercentile.cnpk, 2)}`,
        `Cnpm = ${formatNum(nonNormalCap.clementsPercentile.cnpm, 2)}`,
        `BC Cpk=${formatNum(nonNormalCap.boxCox.transformedCpk, 2)}`
      ]
    : [
        `Cp = ${formatNum(normalCap.cp, 2)}  Pp = ${formatNum(normalCap.pp, 2)}`,
        `Cpk = ${formatNum(normalCap.cpk, 2)}  Ppk = ${formatNum(normalCap.ppk, 2)}`,
        `Cpm = ${formatNum(normalCap.cpm, 2)}`,
        `PPM = ${formatNum(normalCap.expectedPpmOverall, 0)}`
      ];

  const scW = Math.min(panelRect.width - 10, isCompact ? 112 : 148);
  const scH = scLines.length * scLineH + 8;
  const scX = panelRect.x + panelRect.width - scW - 5;
  const scY = panelRect.y + 6;
  const card = elSvg("g", { class: "ggbi-cap-scorecard" });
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
      opacity: 0.94
    })
  );
  scLines.forEach((line, idx) => {
    card.appendChild(
      elSvg(
        "text",
        {
          x: scX + 6,
          y: scY + 10 + idx * scLineH,
          fill: theme.textPrimary,
          "font-family": theme.fontFamily,
          "font-size": scFont,
          "font-weight": idx === 1 ? "700" : "400"
        },
        truncateLabel(line, isCompact ? 20 : 26)
      )
    );
  });
  panelGroup.appendChild(card);

  // Non-color-only stability / stratification warning badge
  const isUnstable = isNonNormal && nonNormalCap
    ? nonNormalCap.boxCox.transformedPpk < 0.85 * nonNormalCap.boxCox.transformedCpk
    : normalCap.ppk < 0.85 * normalCap.cpk;
  if (isUnstable) {
    const bw = Math.min(panelRect.width - scW - 14, isCompact ? 110 : 196);
    if (bw >= 72) {
      const bh = isCompact ? 16 : 20;
      const bx = panelRect.x + 5;
      const by = panelRect.y + 18;
      const txt = isCompact ? "▲ Ppk<0.85×Cpk" : "▲ Ppk < 0.85×Cpk: Inspect SPC";
      const badge = elSvg("g", { class: "ggbi-cap-warning-badge", role: "note", "aria-label": txt });
      badge.appendChild(
        elSvg("rect", {
          x: bx,
          y: by,
          width: bw,
          height: bh,
          rx: 3,
          fill: warnBg,
          stroke: warnStroke,
          "stroke-width": 1.1
        })
      );
      badge.appendChild(
        elSvg(
          "text",
          {
            x: bx + bw * 0.5,
            y: by + bh * 0.5 + (isCompact ? 2.6 : 3.2),
            fill: warnText,
            "font-family": theme.fontFamily,
            "font-size": isCompact ? 7 : 8.5,
            "font-weight": "700",
            "text-anchor": "middle"
          },
          truncateLabel(txt, isCompact ? 16 : 30)
        )
      );
      panelGroup.appendChild(badge);
    }
  }

  return { renderMode: "svg", markCount, visibleLabelCount: 0 };
}
