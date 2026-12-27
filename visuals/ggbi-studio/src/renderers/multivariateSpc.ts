import { DEFAULT_GG_QUALITY_V4_CONFIG, createLinearScale, getDiscreteColor } from "@ggbi/core";
import {
  computeCovarianceEllipse2D,
  computeHotellingT2,
  computeMewmaChart,
  type HotellingT2Result
} from "@ggbi/spc";
import {
  attachMarkInteractivity,
  buildLinePath,
  buildNumericTicks,
  drawAxesAndGrid,
  elSvg,
  extentOf,
  formatNum,
  safeNum,
  toNumericX,
  truncateLabel
} from "./svgHelpers";
import type { PanelRenderContext, PanelRenderResult } from "./types";

interface MatrixData<TSelectionId> {
  variableNames: string[];
  matrix: number[][];
  obsIds: string[];
  selectionIds: TSelectionId[];
  rowIndices: number[];
}

function parseMultivariateRows<TSelectionId>(
  ctx: PanelRenderContext<TSelectionId>
): MatrixData<TSelectionId> | null {
  const { rows, columnLabels } = ctx;
  if (rows.length === 0) {
    return null;
  }

  // Detect long tidy format: x is non-numeric string, label is observation ID, y is numeric
  let nonNumericXCount = 0;
  let hasLabelCount = 0;
  for (const r of rows) {
    if (r.x !== null && r.x !== undefined && toNumericX(r.x) === null && String(r.x).trim() !== "") {
      nonNumericXCount++;
    }
    if (r.label !== null && r.label !== undefined && String(r.label).trim() !== "") {
      hasLabelCount++;
    }
  }
  const isLong = nonNumericXCount >= rows.length * 0.6 && hasLabelCount >= rows.length * 0.6;

  if (isLong) {
    const varSet = new Set<string>();
    const obsOrder: string[] = [];
    const obsMap = new Map<string, { vals: Map<string, number>; sel: TSelectionId; rowIndex: number }>();
    for (const r of rows) {
      const obsId = String(r.label ?? "").trim();
      const varName = String(r.x ?? "").trim();
      const val = typeof r.y === "number" && Number.isFinite(r.y) ? r.y : null;
      if (!obsId || !varName || val === null) {
        continue;
      }
      varSet.add(varName);
      let entry = obsMap.get(obsId);
      if (!entry) {
        entry = { vals: new Map<string, number>(), sel: r.selectionId, rowIndex: r.rowIndex };
        obsMap.set(obsId, entry);
        obsOrder.push(obsId);
      }
      entry.vals.set(varName, val);
    }
    const variableNames = Array.from(varSet);
    if (variableNames.length < 2) {
      return null;
    }
    obsOrder.sort((a, b) => a.localeCompare(b, undefined, { numeric: true, sensitivity: "base" }));
    const matrix: number[][] = [];
    const obsIds: string[] = [];
    const selectionIds: TSelectionId[] = [];
    const rowIndices: number[] = [];
    for (const id of obsOrder) {
      const entry = obsMap.get(id)!;
      if (variableNames.every((v) => entry.vals.has(v))) {
        matrix.push(variableNames.map((v) => entry.vals.get(v)!));
        obsIds.push(id);
        selectionIds.push(entry.sel);
        rowIndices.push(entry.rowIndex);
      }
    }
    return matrix.length >= 4 ? { variableNames, matrix, obsIds, selectionIds, rowIndices } : null;
  }

  // Wide format: x, y, y2, size, plus numeric tooltipExtras
  const hasX = rows.filter((r) => toNumericX(r.x) !== null).length >= rows.length * 0.8;
  const hasY = rows.filter((r) => typeof r.y === "number" && Number.isFinite(r.y)).length >= rows.length * 0.8;
  const hasY2 = rows.filter((r) => typeof r.y2 === "number" && Number.isFinite(r.y2)).length >= rows.length * 0.8;
  const hasSize = rows.filter((r) => typeof r.size === "number" && Number.isFinite(r.size)).length >= rows.length * 0.8;

  const extraNames: string[] = [];
  const candidateExtras = new Set<string>();
  for (const r of rows) {
    for (const ex of r.tooltipExtras) {
      if (ex.value.trim() !== "" && Number.isFinite(Number(ex.value))) {
        candidateExtras.add(ex.displayName);
      }
    }
  }
  for (const name of candidateExtras) {
    let validCount = 0;
    for (const r of rows) {
      const hit = r.tooltipExtras.find((e) => e.displayName === name);
      if (hit && hit.value.trim() !== "" && Number.isFinite(Number(hit.value))) {
        validCount++;
      }
    }
    if (validCount >= rows.length * 0.8) {
      extraNames.push(name);
    }
  }

  const variableNames: string[] = [];
  if (hasX) variableNames.push(columnLabels.x ?? "X");
  if (hasY) variableNames.push(columnLabels.y ?? "Y");
  if (hasY2) variableNames.push(columnLabels.y2 ?? "Y2");
  if (hasSize) variableNames.push(columnLabels.size ?? "Size");
  for (const en of extraNames) {
    if (!variableNames.includes(en)) {
      variableNames.push(en);
    }
  }

  if (variableNames.length < 2) {
    return null;
  }

  const matrix: number[][] = [];
  const obsIds: string[] = [];
  const selectionIds: TSelectionId[] = [];
  const rowIndices: number[] = [];

  for (const r of rows) {
    const vec: number[] = [];
    let ok = true;
    if (hasX) {
      const v = toNumericX(r.x);
      if (v === null) ok = false;
      else vec.push(v);
    }
    if (hasY) {
      if (typeof r.y === "number" && Number.isFinite(r.y)) vec.push(r.y);
      else ok = false;
    }
    if (hasY2) {
      if (typeof r.y2 === "number" && Number.isFinite(r.y2)) vec.push(r.y2);
      else ok = false;
    }
    if (hasSize) {
      if (typeof r.size === "number" && Number.isFinite(r.size)) vec.push(r.size);
      else ok = false;
    }
    for (const en of extraNames) {
      const hit = r.tooltipExtras.find((e) => e.displayName === en);
      const val = hit ? Number(hit.value) : Number.NaN;
      if (Number.isFinite(val)) vec.push(val);
      else ok = false;
    }
    if (ok && vec.length === variableNames.length) {
      matrix.push(vec);
      obsIds.push(r.label && String(r.label).trim() !== "" ? String(r.label).trim() : `#${r.rowIndex + 1}`);
      selectionIds.push(r.selectionId);
      rowIndices.push(r.rowIndex);
    }
  }

  return matrix.length >= 4 ? { variableNames, matrix, obsIds, selectionIds, rowIndices } : null;
}

function renderEmpty(
  ctx: PanelRenderContext<unknown>,
  message: string
): PanelRenderResult {
  const { panelGroup, panelRect, theme } = ctx;
  const isCompact = panelRect.width < 280 || panelRect.height < 160;
  drawAxesAndGrid(panelGroup, panelRect, theme, { xTitle: "Observation", yTitle: "T²" });
  panelGroup.appendChild(
    elSvg(
      "text",
      {
        class: "ggbi-empty-state",
        x: panelRect.x + panelRect.width * 0.5,
        y: panelRect.y + panelRect.height * 0.5,
        fill: theme.textMuted,
        "font-family": theme.fontFamily,
        "font-size": isCompact ? 8.5 : theme.fontSizeLabel,
        "text-anchor": "middle"
      },
      message
    )
  );
  return { renderMode: "svg", markCount: 0, visibleLabelCount: 0 };
}

export function renderMultivariateSpc<TSelectionId>(
  ctx: PanelRenderContext<TSelectionId>
): PanelRenderResult {
  const { panelGroup, panelRect, spec, theme, highContrast, callbacks, defs } = ctx;
  const q4 = spec.qualityV4 ?? DEFAULT_GG_QUALITY_V4_CONFIG;
  const isMewma = q4.mspcMode === "mewma";
  const alpha =
    Number.isFinite(q4.mspcAlpha) && q4.mspcAlpha > 0 && q4.mspcAlpha < 0.5 ? q4.mspcAlpha : 0.05;
  const mewmaR = Number.isFinite(q4.mewmaR) && q4.mewmaR > 0 && q4.mewmaR <= 1 ? q4.mewmaR : 0.2;
  const isCompact = panelRect.width < 320 || panelRect.height < 180;

  const parsed = parseMultivariateRows(ctx);
  if (!parsed) {
    return renderEmpty(
      ctx as PanelRenderContext<unknown>,
      "Need ≥ 4 observations & ≥ 2 numeric variables (wide or tidy)"
    );
  }

  const n = parsed.matrix.length;
  const p = parsed.variableNames.length;
  const minPhase1 = p + 2;
  const phase1Count =
    q4.mspcPhase1Count !== null && Number.isFinite(q4.mspcPhase1Count)
      ? Math.max(minPhase1, Math.min(n, Math.round(q4.mspcPhase1Count)))
      : Math.max(minPhase1, Math.min(n, Math.floor(n * 0.7)));

  if (n < minPhase1) {
    return renderEmpty(
      ctx as PanelRenderContext<unknown>,
      `Need ≥ ${minPhase1} observations for ${p} variables`
    );
  }

  let t2Res: HotellingT2Result;
  let mewmaRes: ReturnType<typeof computeMewmaChart> | null = null;
  let ellipse: ReturnType<typeof computeCovarianceEllipse2D> | null = null;

  try {
    t2Res = computeHotellingT2(parsed.matrix, phase1Count, alpha, parsed.variableNames);
    if (isMewma) {
      mewmaRes = computeMewmaChart(parsed.matrix, phase1Count, mewmaR);
    }
    ellipse = computeCovarianceEllipse2D(parsed.matrix.slice(0, phase1Count), alpha);
  } catch (err) {
    return renderEmpty(
      ctx as PanelRenderContext<unknown>,
      err instanceof Error ? truncateLabel(err.message, 52) : "Covariance matrix error"
    );
  }

  const hc = highContrast?.isHighContrast;
  const primaryColor = hc ? highContrast.foreground : getDiscreteColor(spec.palette, 0, 2);
  const alarmColor = hc ? (highContrast.bad ?? highContrast.foreground) : "#D55E00";
  const limitColor = hc ? (highContrast.hyperlink ?? highContrast.foreground) : "#B91C1C";
  const ellipseColor = hc ? highContrast.foreground : "#0F766E";
  const okBg = hc ? highContrast.background : "#ECFDF5";
  const okStroke = hc ? highContrast.foreground : "#047857";
  const alarmBg = hc ? highContrast.background : "#FFF7ED";

  // Layout: Top time-series panel (~52%) + Bottom row (left: 2D ellipse, right: MYT bars)
  const vGap = isCompact ? 20 : 32;
  const hGap = isCompact ? 22 : 36;
  const topH = Math.max(40, (panelRect.height - vGap) * 0.52);
  const botH = Math.max(36, panelRect.height - topH - vGap);
  const topRect = { x: panelRect.x, y: panelRect.y, width: panelRect.width, height: topH };
  const botW = Math.max(36, (panelRect.width - hGap) * 0.5);
  const leftRect = { x: panelRect.x, y: panelRect.y + topH + vGap, width: botW, height: botH };
  const rightRect = {
    x: panelRect.x + botW + hGap,
    y: panelRect.y + topH + vGap,
    width: botW,
    height: botH
  };

  let markCount = 0;

  // --- TOP PANEL: Hotelling T² or MEWMA chart ---
  const seriesVals = isMewma && mewmaRes
    ? mewmaRes.series.map((s) => s.t2Mewma)
    : t2Res.observations.map((o) => o.t2);
  const signalFlags = isMewma && mewmaRes
    ? mewmaRes.series.map((s) => s.signal)
    : t2Res.observations.map((o) => o.signal);
  const signalCount = signalFlags.filter(Boolean).length;
  const maxStat = Math.max(
    ...seriesVals,
    isMewma && mewmaRes ? mewmaRes.hLimit : Math.max(t2Res.uclPhase1, t2Res.uclPhase2)
  );

  const xTop = createLinearScale([0, Math.max(1, n - 1)], [topRect.x, topRect.x + topRect.width]);
  const yTop = createLinearScale([0, maxStat * 1.15], [topRect.y + topRect.height, topRect.y]);

  const topClipId = `${ctx.clipId}-mspc-top`;
  const topClip = elSvg("clipPath", { id: topClipId });
  topClip.appendChild(
    elSvg("rect", {
      x: Math.max(0, topRect.x - 2),
      y: Math.max(0, topRect.y - 2),
      width: topRect.width + 4,
      height: topRect.height + 4
    })
  );
  defs.appendChild(topClip);

  drawAxesAndGrid(panelGroup, topRect, theme, {
    xTicks: buildNumericTicks(xTop, topRect.width, 0),
    yTicks: buildNumericTicks(yTop, topRect.height, 1),
    xTitle: undefined,
    yTitle: isMewma ? "MEWMA" : "Hotelling T²"
  });

  const topG = elSvg("g", { class: "ggbi-mspc-top", "clip-path": `url(#${topClipId})` });

  // Phase split divider
  if (phase1Count < n) {
    const px = (xTop.scale(phase1Count - 1) + xTop.scale(phase1Count)) * 0.5;
    topG.appendChild(
      elSvg("line", {
        class: "ggbi-mspc-phase-split",
        x1: px,
        y1: topRect.y,
        x2: px,
        y2: topRect.y + topRect.height,
        stroke: theme.textMuted,
        "stroke-width": 1.1,
        "stroke-dasharray": "3,3"
      })
    );
  }

  // UCL line(s)
  if (isMewma && mewmaRes) {
    const uclY = yTop.scale(mewmaRes.hLimit);
    topG.appendChild(
      elSvg("line", {
        class: "ggbi-mspc-ucl",
        x1: topRect.x,
        y1: uclY,
        x2: topRect.x + topRect.width,
        y2: uclY,
        stroke: limitColor,
        "stroke-width": 1.4,
        "stroke-dasharray": "6,3"
      })
    );
  } else {
    const splitX = phase1Count < n
      ? (xTop.scale(phase1Count - 1) + xTop.scale(phase1Count)) * 0.5
      : topRect.x + topRect.width;
    topG.appendChild(
      elSvg("line", {
        class: "ggbi-mspc-ucl",
        x1: topRect.x,
        y1: yTop.scale(t2Res.uclPhase1),
        x2: splitX,
        y2: yTop.scale(t2Res.uclPhase1),
        stroke: limitColor,
        "stroke-width": 1.4,
        "stroke-dasharray": "6,3"
      })
    );
    if (phase1Count < n) {
      topG.appendChild(
        elSvg("line", {
          class: "ggbi-mspc-ucl",
          x1: splitX,
          y1: yTop.scale(t2Res.uclPhase2),
          x2: topRect.x + topRect.width,
          y2: yTop.scale(t2Res.uclPhase2),
          stroke: limitColor,
          "stroke-width": 1.4,
          "stroke-dasharray": "3,2"
        })
      );
    }
  }

  // Series line
  const linePts = seriesVals.map((v, i) => ({ x: xTop.scale(i), y: yTop.scale(v) }));
  topG.appendChild(
    elSvg("path", {
      class: "ggbi-mspc-line",
      d: buildLinePath(linePts),
      fill: "none",
      stroke: primaryColor,
      "stroke-width": 1.7
    })
  );
  markCount++;

  // Points (circle for in-control, diamond for signal)
  seriesVals.forEach((v, i) => {
    const cx = xTop.scale(i);
    const cy = yTop.scale(v);
    const isSig = signalFlags[i];
    const r = isCompact ? (isSig ? 3.5 : 2.0) : (isSig ? 4.8 : 2.8);
    const mark = isSig
      ? elSvg("polygon", {
          class: "ggbi-mspc-signal",
          points: `${safeNum(cx).toFixed(2)},${safeNum(cy - r).toFixed(2)} ${safeNum(cx + r).toFixed(2)},${safeNum(cy).toFixed(2)} ${safeNum(cx).toFixed(2)},${safeNum(cy + r).toFixed(2)} ${safeNum(cx - r).toFixed(2)},${safeNum(cy).toFixed(2)}`,
          fill: alarmColor,
          stroke: theme.panelBackground,
          "stroke-width": 1.0
        })
      : elSvg("circle", {
          class: "ggbi-mspc-point",
          cx,
          cy,
          r,
          fill: primaryColor
        });

    attachMarkInteractivity(mark, {
      rowIndex: parsed.rowIndices[i],
      ariaLabel: `${parsed.obsIds[i]}: ${isMewma ? "MEWMA" : "T²"}=${formatNum(v, 2)}${isSig ? " (SIGNAL)" : ""}`,
      selectionId: parsed.selectionIds[i],
      tooltip: {
        items: [
          { displayName: "Observation", value: parsed.obsIds[i] },
          { displayName: "Phase", value: i < phase1Count ? "Phase I" : "Phase II" },
          { displayName: isMewma ? "MEWMA" : "Hotelling T²", value: formatNum(v, 3) },
          {
            displayName: "Status",
            value: isSig ? "▲ OUT OF CONTROL" : "✓ In Control"
          }
        ],
        selectionId: parsed.selectionIds[i]
      },
      callbacks,
      theme,
      highContrast,
      baseOpacity: 0.96
    });
    topG.appendChild(mark);
    markCount++;
  });
  panelGroup.appendChild(topG);

  // Header status badge
  const statusText = signalCount > 0
    ? `▲ ${signalCount} Signal${signalCount === 1 ? "" : "s"}`
    : "✓ In Control";
  const bw = isCompact ? 68 : 96;
  const bh = isCompact ? 13 : 16;
  panelGroup.appendChild(
    elSvg("rect", {
      class: "ggbi-mspc-badge-bg",
      x: topRect.x + topRect.width - bw,
      y: topRect.y - bh - 1,
      width: bw,
      height: bh,
      rx: 3,
      fill: signalCount > 0 ? alarmBg : okBg,
      stroke: signalCount > 0 ? alarmColor : okStroke,
      "stroke-width": 1.0
    })
  );
  panelGroup.appendChild(
    elSvg(
      "text",
      {
        class: "ggbi-mspc-badge-text",
        x: topRect.x + topRect.width - bw * 0.5,
        y: topRect.y - bh * 0.5 + (isCompact ? 2.2 : 2.8),
        fill: hc ? highContrast.foreground : (signalCount > 0 ? alarmColor : okStroke),
        "font-family": theme.fontFamily,
        "font-size": isCompact ? 7 : 8.5,
        "font-weight": "700",
        "text-anchor": "middle"
      },
      statusText
    )
  );

  // --- BOTTOM-LEFT: 2D Scatter + Tilted Phase I Covariance Ellipse ---
  if (ellipse) {
    const v1Vals = parsed.matrix.map((r) => r[0]);
    const v2Vals = parsed.matrix.map((r) => r[1]);
    const eXMin = Math.min(ellipse.center[0] - ellipse.semiMajor, ...v1Vals);
    const eXMax = Math.max(ellipse.center[0] + ellipse.semiMajor, ...v1Vals);
    const eYMin = Math.min(ellipse.center[1] - ellipse.semiMajor, ...v2Vals);
    const eYMax = Math.max(ellipse.center[1] + ellipse.semiMajor, ...v2Vals);
    const x2Scale = createLinearScale(extentOf([eXMin, eXMax], 0.08), [leftRect.x, leftRect.x + leftRect.width]);
    const y2Scale = createLinearScale(extentOf([eYMin, eYMax], 0.08), [leftRect.y + leftRect.height, leftRect.y]);

    const leftClipId = `${ctx.clipId}-mspc-ell`;
    const leftClip = elSvg("clipPath", { id: leftClipId });
    leftClip.appendChild(
      elSvg("rect", {
        x: Math.max(0, leftRect.x - 2),
        y: Math.max(0, leftRect.y - 2),
        width: leftRect.width + 4,
        height: leftRect.height + 4
      })
    );
    defs.appendChild(leftClip);

    drawAxesAndGrid(panelGroup, leftRect, theme, {
      xTicks: buildNumericTicks(x2Scale, leftRect.width, 1),
      yTicks: buildNumericTicks(y2Scale, leftRect.height, 1),
      xTitle: undefined,
      yTitle: undefined
    });
    panelGroup.appendChild(
      elSvg(
        "text",
        {
          class: "ggbi-subpanel-title",
          x: leftRect.x + leftRect.width * 0.5,
          y: leftRect.y - 4,
          fill: theme.textPrimary,
          "font-family": theme.fontFamily,
          "font-size": isCompact ? 7 : 9,
          "font-weight": "700",
          "text-anchor": "middle"
        },
        truncateLabel(`${parsed.variableNames[0]} vs ${parsed.variableNames[1]} (Ellipse)`, 30)
      )
    );

    const ellG = elSvg("g", { class: "ggbi-mspc-ellipse-group", "clip-path": `url(#${leftClipId})` });

    // Draw ellipse as transformed SVG polygon so unequal X/Y pixel scales stay mathematically exact
    const polyPts: Array<{ x: number; y: number }> = [];
    const cosA = Math.cos(ellipse.angleRad);
    const sinA = Math.sin(ellipse.angleRad);
    const steps = 64;
    for (let k = 0; k <= steps; k++) {
      const th = (k / steps) * Math.PI * 2;
      const ex = ellipse.semiMajor * Math.cos(th);
      const ey = ellipse.semiMinor * Math.sin(th);
      const dx = ellipse.center[0] + ex * cosA - ey * sinA;
      const dy = ellipse.center[1] + ex * sinA + ey * cosA;
      polyPts.push({ x: x2Scale.scale(dx), y: y2Scale.scale(dy) });
    }
    ellG.appendChild(
      elSvg("path", {
        class: "ggbi-mspc-ellipse",
        d: `${buildLinePath(polyPts)} Z`,
        fill: ellipseColor,
        "fill-opacity": hc ? 0.05 : 0.12,
        stroke: ellipseColor,
        "stroke-width": 1.6,
        "stroke-dasharray": "5,3"
      })
    );
    markCount++;

    // Scatter points
    parsed.matrix.forEach((vec, i) => {
      const isSig = signalFlags[i];
      const cx = x2Scale.scale(vec[0]);
      const cy = y2Scale.scale(vec[1]);
      const r = isCompact ? 2.1 : (isSig ? 4.0 : 2.5);
      const dot = isSig
        ? elSvg("polygon", {
            points: `${safeNum(cx).toFixed(2)},${safeNum(cy - r).toFixed(2)} ${safeNum(cx + r).toFixed(2)},${safeNum(cy).toFixed(2)} ${safeNum(cx).toFixed(2)},${safeNum(cy + r).toFixed(2)} ${safeNum(cx - r).toFixed(2)},${safeNum(cy).toFixed(2)}`,
            fill: alarmColor,
            stroke: theme.panelBackground,
            "stroke-width": 0.7
          })
        : elSvg("circle", { cx, cy, r, fill: primaryColor, opacity: 0.85 });
      ellG.appendChild(dot);
      markCount++;
    });

    panelGroup.appendChild(ellG);
  }

  // --- BOTTOM-RIGHT: MYT Decomposition for highest T² / signal observation ---
  let targetObs = t2Res.observations[0];
  for (const obs of t2Res.observations) {
    if (obs.t2 > targetObs.t2) {
      targetObs = obs;
    }
  }
  const mytEntries: Array<{ name: string; value: number }> = [];
  if (targetObs.mytDecomposition) {
    for (const [k, v] of Object.entries(targetObs.mytDecomposition)) {
      mytEntries.push({ name: k, value: v });
    }
  } else {
    // No signal exceeded UCL; display absolute standardized contributions as proxy note
    const total = Math.max(targetObs.t2, 1e-12);
    const mean = t2Res.meanVector;
    const rawVec = parsed.matrix[targetObs.index];
    const sqDiffs = rawVec.map((val, j) => (val - mean[j]) ** 2);
    const sqSum = Math.max(sqDiffs.reduce((a, b) => a + b, 0), 1e-12);
    parsed.variableNames.forEach((name, j) => {
      mytEntries.push({ name, value: (sqDiffs[j] / sqSum) * total });
    });
  }
  const mytSum = mytEntries.reduce((a, b) => a + b.value, 0);
  const maxMyt = Math.max(1e-6, ...mytEntries.map((m) => Math.abs(m.value)));

  const xMyt = createLinearScale([0, maxMyt * 1.28], [rightRect.x, rightRect.x + rightRect.width]);
  const topPad = 10;
  const barGap = 8;
  const barH = Math.max(
    8,
    Math.min(26, (rightRect.height - topPad - (mytEntries.length + 1) * barGap) / Math.max(1, mytEntries.length))
  );

  drawAxesAndGrid(panelGroup, rightRect, theme, {
    xTicks: buildNumericTicks(xMyt, rightRect.width, 1),
    yTicks: [],
    xTitle: undefined,
    yTitle: undefined,
    showYAxis: true,
    showYGrid: false
  });
  panelGroup.appendChild(
    elSvg(
      "text",
      {
        class: "ggbi-subpanel-title",
        x: rightRect.x + rightRect.width * 0.5,
        y: rightRect.y - 4,
        fill: theme.textPrimary,
        "font-family": theme.fontFamily,
        "font-size": isCompact ? 7 : 8.5,
        "font-weight": "700",
        "text-anchor": "middle"
      },
      truncateLabel(
        `MYT ${parsed.obsIds[targetObs.index]}: Σ=${formatNum(mytSum, 2)} (T²=${formatNum(targetObs.t2, 2)})`,
        isCompact ? 26 : 38
      )
    )
  );

  mytEntries.forEach((entry, idx) => {
    const y = rightRect.y + topPad + idx * (barH + barGap);
    const w = Math.max(1, xMyt.scale(Math.max(0, entry.value)) - rightRect.x);
    const labelInside = w > rightRect.width * 0.72;
    panelGroup.appendChild(
      elSvg("rect", {
        class: "ggbi-mspc-myt-bar",
        x: rightRect.x + 1,
        y,
        width: w,
        height: barH,
        fill: targetObs.signal ? alarmColor : primaryColor,
        "fill-opacity": hc ? 0.35 : 0.85,
        stroke: hc ? highContrast.foreground : "none",
        "stroke-width": hc ? 1 : 0
      })
    );
    panelGroup.appendChild(
      elSvg(
        "text",
        {
          x: labelInside ? rightRect.x + w - 6 : rightRect.x + w + 6,
          y: y + barH * 0.5 + (isCompact ? 2.4 : 3.2),
          fill: labelInside && !hc ? "#FFFFFF" : theme.textPrimary,
          "font-family": theme.fontFamily,
          "font-size": isCompact ? 6.5 : 8.5,
          "font-weight": labelInside ? "700" : "500",
          "text-anchor": labelInside ? "end" : "start"
        },
        truncateLabel(`${entry.name}: ${formatNum(entry.value, 2)}`, 18)
      )
    );
    markCount++;
  });

  return { renderMode: "svg", markCount, visibleLabelCount: 0 };
}
