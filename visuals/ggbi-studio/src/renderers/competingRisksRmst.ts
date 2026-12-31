import {
  computeAalenJohansenCif,
  computeRmstComparison,
  type CompetingRiskRecord,
  type SurvivalArmRecord
} from "@ggbi/clinical";
import {
  DEFAULT_GG_CLINICAL_V4_CONFIG,
  createLinearScale,
  type GGDataRow
} from "@ggbi/core";
import {
  attachLegendSelection,
  attachMarkInteractivity,
  buildNumericTicks,
  buildRowTooltip,
  drawAxesAndGrid,
  elSvg,
  formatNum,
  formatPEquation,
  getHighContrastSeriesColor,
  safeNum,
  toNumericX,
  truncateLabel
} from "./svgHelpers";
import type { PanelRenderContext, PanelRenderResult } from "./types";

function buildStepPath(pts: ReadonlyArray<{ x: number; y: number }>): string {
  if (pts.length === 0) {
    return "";
  }
  const parts = [`M${safeNum(pts[0].x).toFixed(2)},${safeNum(pts[0].y).toFixed(2)}`];
  for (let i = 1; i < pts.length; i++) {
    parts.push(`L${safeNum(pts[i].x).toFixed(2)},${safeNum(pts[i - 1].y).toFixed(2)}`);
    parts.push(`L${safeNum(pts[i].x).toFixed(2)},${safeNum(pts[i].y).toFixed(2)}`);
  }
  return parts.join(" ");
}

function buildStepAreaToBaseline(
  pts: ReadonlyArray<{ x: number; y: number }>,
  baseY: number
): string {
  if (pts.length < 2) {
    return "";
  }
  const parts = [`M${safeNum(pts[0].x).toFixed(2)},${safeNum(baseY).toFixed(2)}`];
  parts.push(`L${safeNum(pts[0].x).toFixed(2)},${safeNum(pts[0].y).toFixed(2)}`);
  for (let i = 1; i < pts.length; i++) {
    parts.push(`L${safeNum(pts[i].x).toFixed(2)},${safeNum(pts[i - 1].y).toFixed(2)}`);
    parts.push(`L${safeNum(pts[i].x).toFixed(2)},${safeNum(pts[i].y).toFixed(2)}`);
  }
  parts.push(`L${safeNum(pts[pts.length - 1].x).toFixed(2)},${safeNum(baseY).toFixed(2)}`);
  parts.push("Z");
  return parts.join(" ");
}

function computeArmSurvivalCurve(
  records: ReadonlyArray<SurvivalArmRecord>,
  maxTime: number
): Array<{ time: number; survival: number }> {
  const sorted = [...records].sort((a, b) => a.time - b.time);
  const eventTimes = Array.from(
    new Set(sorted.filter((r) => r.event === 1).map((r) => r.time))
  ).sort((a, b) => a - b);

  const pts: Array<{ time: number; survival: number }> = [{ time: 0, survival: 1 }];
  let s = 1;
  for (const t of eventTimes) {
    const nRisk = sorted.filter((r) => r.time >= t).length;
    const d = sorted.filter((r) => r.time === t && r.event === 1).length;
    if (nRisk <= 0) {
      break;
    }
    s *= 1 - d / nRisk;
    pts.push({ time: t, survival: s });
  }
  if (pts[pts.length - 1].time < maxTime) {
    pts.push({ time: maxTime, survival: s });
  }
  return pts;
}

function clipCurveToTau(
  pts: ReadonlyArray<{ time: number; survival: number }>,
  tau: number
): Array<{ time: number; survival: number }> {
  const out: Array<{ time: number; survival: number }> = [];
  let lastSurv = 1;
  for (const pt of pts) {
    if (pt.time <= tau) {
      out.push(pt);
      lastSurv = pt.survival;
    } else {
      break;
    }
  }
  if (out.length === 0) {
    out.push({ time: 0, survival: 1 });
  }
  if (out[out.length - 1].time < tau) {
    out.push({ time: tau, survival: lastSurv });
  }
  return out;
}

function parseStatusValue(raw: unknown): number | null {
  if (typeof raw === "number" && Number.isFinite(raw)) {
    return Math.max(0, Math.round(raw));
  }
  if (typeof raw === "string") {
    const trimmed = raw.trim();
    if (trimmed === "") {
      return null;
    }
    const num = Number(trimmed);
    if (Number.isFinite(num)) {
      return Math.max(0, Math.round(num));
    }
  }
  return null;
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
        x: panelRect.x + panelRect.width * 0.5,
        y: panelRect.y + panelRect.height * 0.5,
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

export function renderCompetingRisksRmst<TSelectionId>(
  ctx: PanelRenderContext<TSelectionId>
): PanelRenderResult {
  const { panelGroup, panelRect, rows, spec, theme, columnLabels, highContrast, callbacks, clipId } = ctx;
  const v4 = spec.clinicalV4 ?? DEFAULT_GG_CLINICAL_V4_CONFIG;
  const mode = v4.competingRiskMode === "rmst" ? "rmst" : "cif";
  const causeOfInterest = Number.isFinite(v4.causeOfInterest) && v4.causeOfInterest > 0
    ? Math.round(v4.causeOfInterest)
    : 1;
  const isCompact = panelRect.width < 280 || panelRect.height < 160;

  interface ParsedRow {
    row: GGDataRow<TSelectionId>;
    time: number;
    status: number;
    arm: string;
  }

  const parsed: ParsedRow[] = [];
  for (const row of rows) {
    const time = toNumericX(row.x);
    if (time === null || time < 0) {
      continue;
    }
    let status = parseStatusValue(row.y);
    if (status === null) {
      status = parseStatusValue(row.y2);
    }
    if (status === null) {
      continue;
    }
    const arm =
      row.color !== null && row.color !== undefined && String(row.color).trim() !== ""
        ? String(row.color).trim()
        : "Arm 0";
    parsed.push({ row, time, status, arm });
  }

  if (parsed.length === 0) {
    return renderEmpty(
      ctx as PanelRenderContext<unknown>,
      columnLabels.x ?? "Time",
      mode === "cif" ? "Cumulative Incidence" : "Survival Probability",
      "Bind Time (X) and Status 0/1/2+ (Y or Y2)"
    );
  }

  const maxTime = Math.max(1, ...parsed.map((p) => p.time));
  const xScale = createLinearScale([0, maxTime], [panelRect.x, panelRect.x + panelRect.width]);
  const yScale = createLinearScale([0, 1.02], [panelRect.y + panelRect.height, panelRect.y]);

  const hc = highContrast?.isHighContrast;
  const colorPrimary = hc
    ? highContrast.foreground
    : getHighContrastSeriesColor(spec.palette, 0, 2, theme.isDark);
  const colorSecondary = hc
    ? (highContrast.hyperlink ?? highContrast.foreground)
    : getHighContrastSeriesColor(spec.palette, 1, 2, theme.isDark);
  const warnStroke = hc ? highContrast.foreground : "#9A3412";
  const warnBg = hc ? highContrast.background : "#FFF7ED";
  const warnText = hc ? highContrast.foreground : "#7C2D12";

  if (mode === "cif") {
    const records: CompetingRiskRecord[] = parsed.map((p) => ({
      time: p.time,
      status: p.status
    }));
    const cif = computeAalenJohansenCif(records, causeOfInterest);

    drawAxesAndGrid(panelGroup, panelRect, theme, {
      xTicks: buildNumericTicks(xScale, panelRect.width, 1),
      yTicks: buildNumericTicks(yScale, panelRect.height, 2).filter((t) => t.label !== "1.02"),
      xTitle: ctx.panelCount === 1 ? (columnLabels.x ?? "Time") : undefined,
      yTitle: ctx.panelCount === 1 ? "Cumulative Incidence (CIF)" : undefined
    });

    const clipped = elSvg("g", { class: "ggbi-marks", "clip-path": `url(#${clipId})` });
    let markCount = 0;

    const causePts = cif.curve.map((pt) => ({
      x: xScale.scale(pt.time),
      y: yScale.scale(pt.cifCause)
    }));
    const compPts = cif.curve.map((pt) => ({
      x: xScale.scale(pt.time),
      y: yScale.scale(pt.cifCompeting)
    }));

    // Ensure curve extends cleanly to maxTime
    const lastCurve = cif.curve[cif.curve.length - 1];
    if (lastCurve && lastCurve.time < maxTime) {
      causePts.push({ x: xScale.scale(maxTime), y: yScale.scale(lastCurve.cifCause) });
      compPts.push({ x: xScale.scale(maxTime), y: yScale.scale(lastCurve.cifCompeting) });
    }

    const causePath = elSvg("path", {
      class: "ggbi-cif-cause",
      d: buildStepPath(causePts),
      fill: "none",
      stroke: colorPrimary,
      "stroke-width": 2.3
    });
    attachMarkInteractivity(causePath, {
      rowIndex: parsed[0].row.rowIndex,
      ariaLabel: `Cause ${causeOfInterest} CIF: ${cif.totalEventsInterest} events`,
      selectionId: parsed[0].row.selectionId,
      tooltip: {
        items: [
          { displayName: "Curve", value: `Cause ${causeOfInterest} CIF` },
          { displayName: "Events", value: String(cif.totalEventsInterest) },
          { displayName: "Final CIF", value: formatNum(lastCurve?.cifCause ?? 0, 3) },
          { displayName: "Total N", value: String(cif.nTotal) }
        ],
        selectionId: parsed[0].row.selectionId
      },
      callbacks,
      theme,
      highContrast,
      baseOpacity: 0.96,
      applyOpacity: false
    });
    clipped.appendChild(causePath);
    markCount++;

    const compPath = elSvg("path", {
      class: "ggbi-cif-competing",
      d: buildStepPath(compPts),
      fill: "none",
      stroke: colorSecondary,
      "stroke-width": 2.0,
      "stroke-dasharray": "6,4"
    });
    attachMarkInteractivity(compPath, {
      rowIndex: parsed[0].row.rowIndex,
      ariaLabel: `Competing events CIF: ${cif.totalCompeting} events`,
      selectionId: parsed[0].row.selectionId,
      tooltip: {
        items: [
          { displayName: "Curve", value: "Competing Events CIF" },
          { displayName: "Events", value: String(cif.totalCompeting) },
          { displayName: "Final CIF", value: formatNum(lastCurve?.cifCompeting ?? 0, 3) },
          { displayName: "Competing %", value: `${formatNum(cif.competingProportion * 100, 1)}%` }
        ],
        selectionId: parsed[0].row.selectionId
      },
      callbacks,
      theme,
      highContrast,
      baseOpacity: 0.96,
      applyOpacity: false
    });
    clipped.appendChild(compPath);
    markCount++;

    // Event markers (circles for cause of interest, triangles for competing events)
    const maxMarkers = isCompact ? 16 : 36;
    const stride = Math.max(1, Math.ceil(cif.curve.length / maxMarkers));
    cif.curve.forEach((pt, idx) => {
      if (idx === 0 || (idx % stride !== 0 && idx !== cif.curve.length - 1)) {
        return;
      }
      const x = xScale.scale(pt.time);
      if (pt.dCause > 0) {
        const cy = yScale.scale(pt.cifCause);
        const dot = elSvg("circle", {
          class: "ggbi-cif-event-cause",
          cx: x,
          cy,
          r: isCompact ? 2.5 : 3.2,
          fill: colorPrimary,
          stroke: theme.panelBackground,
          "stroke-width": 0.9
        });
        attachMarkInteractivity(dot, {
          rowIndex: parsed[0].row.rowIndex,
          ariaLabel: `t=${formatNum(pt.time, 2)}, Cause CIF=${formatNum(pt.cifCause, 3)}`,
          selectionId: parsed[0].row.selectionId,
          tooltip: {
            items: [
              { displayName: "Time", value: formatNum(pt.time, 2) },
              { displayName: `Cause ${causeOfInterest} CIF`, value: formatNum(pt.cifCause, 3) },
              { displayName: "Competing CIF", value: formatNum(pt.cifCompeting, 3) },
              { displayName: "At Risk", value: String(pt.nRisk) }
            ],
            selectionId: parsed[0].row.selectionId
          },
          callbacks,
          theme,
          highContrast,
          baseOpacity: 0.95
        });
        clipped.appendChild(dot);
        markCount++;
      }
      if (pt.dCompeting > 0) {
        const cy = yScale.scale(pt.cifCompeting);
        const s = isCompact ? 2.8 : 3.6;
        const tri = elSvg("polygon", {
          class: "ggbi-cif-event-competing",
          points: `${safeNum(x).toFixed(2)},${safeNum(cy - s).toFixed(2)} ${safeNum(x + s).toFixed(2)},${safeNum(cy + s).toFixed(2)} ${safeNum(x - s).toFixed(2)},${safeNum(cy + s).toFixed(2)}`,
          fill: colorSecondary,
          stroke: theme.panelBackground,
          "stroke-width": 0.8
        });
        attachMarkInteractivity(tri, {
          rowIndex: parsed[0].row.rowIndex,
          ariaLabel: `t=${formatNum(pt.time, 2)}, Competing CIF=${formatNum(pt.cifCompeting, 3)}`,
          selectionId: parsed[0].row.selectionId,
          tooltip: {
            items: [
              { displayName: "Time", value: formatNum(pt.time, 2) },
              { displayName: "Competing CIF", value: formatNum(pt.cifCompeting, 3) },
              { displayName: `Cause ${causeOfInterest} CIF`, value: formatNum(pt.cifCause, 3) },
              { displayName: "At Risk", value: String(pt.nRisk) }
            ],
            selectionId: parsed[0].row.selectionId
          },
          callbacks,
          theme,
          highContrast,
          baseOpacity: 0.95
        });
        clipped.appendChild(tri);
        markCount++;
      }
    });

    panelGroup.appendChild(clipped);

    // Legend box (top-left)
    const legendFont = isCompact ? 8 : 9.5;
    const legendW = Math.min(panelRect.width - 12, isCompact ? 155 : 220);
    const legendH = isCompact ? 34 : 40;
    const lx = panelRect.x + 6;
    const ly = panelRect.y + 6;
    const legend = elSvg("g", { class: "ggbi-cif-legend" });
    legend.appendChild(
      elSvg("rect", {
        x: lx,
        y: ly,
        width: legendW,
        height: legendH,
        rx: 3,
        fill: theme.panelBackground,
        stroke: hc ? highContrast.foreground : theme.panelBorder,
        "stroke-width": 0.9,
        opacity: 0.92
      })
    );

    const row1Y = ly + (isCompact ? 12 : 14);
    const row2Y = ly + (isCompact ? 25 : 29);
    const causeIds = parsed
      .filter((p) => p.status === causeOfInterest)
      .map((p) => p.row.selectionId);
    const compIds = parsed
      .filter((p) => p.status > 0 && p.status !== causeOfInterest)
      .map((p) => p.row.selectionId);

    const causeLegItem = elSvg("g", { class: "ggbi-cif-legend-item" });
    causeLegItem.appendChild(
      elSvg("line", { x1: lx + 8, y1: row1Y, x2: lx + 24, y2: row1Y, stroke: colorPrimary, "stroke-width": 2.2 })
    );
    causeLegItem.appendChild(
      elSvg("circle", { cx: lx + 16, cy: row1Y, r: 2.8, fill: colorPrimary })
    );
    causeLegItem.appendChild(
      elSvg(
        "text",
        {
          x: lx + 30,
          y: row1Y + legendFont * 0.34,
          fill: theme.textPrimary,
          "font-family": theme.fontFamily,
          "font-size": legendFont
        },
        truncateLabel(`Cause ${causeOfInterest} CIF (n=${cif.totalEventsInterest})`, isCompact ? 22 : 30)
      )
    );
    attachLegendSelection(causeLegItem, `Cause ${causeOfInterest} CIF`, causeIds, callbacks);
    legend.appendChild(causeLegItem);

    const compLegItem = elSvg("g", { class: "ggbi-cif-legend-item" });
    compLegItem.appendChild(
      elSvg("line", {
        x1: lx + 8,
        y1: row2Y,
        x2: lx + 24,
        y2: row2Y,
        stroke: colorSecondary,
        "stroke-width": 2.0,
        "stroke-dasharray": "5,3"
      })
    );
    compLegItem.appendChild(
      elSvg("polygon", {
        points: `${lx + 16},${row2Y - 3} ${lx + 19},${row2Y + 3} ${lx + 13},${row2Y + 3}`,
        fill: colorSecondary
      })
    );
    compLegItem.appendChild(
      elSvg(
        "text",
        {
          x: lx + 30,
          y: row2Y + legendFont * 0.34,
          fill: theme.textPrimary,
          "font-family": theme.fontFamily,
          "font-size": legendFont
        },
        truncateLabel(`Competing CIF (n=${cif.totalCompeting})`, isCompact ? 22 : 30)
      )
    );
    attachLegendSelection(compLegItem, "Competing CIF", compIds, callbacks);
    legend.appendChild(compLegItem);
    panelGroup.appendChild(legend);

    // Non-color-only warning badge if competing risks >= 10%
    if (cif.recommendCompetingRisksOverKm && panelRect.width >= 150) {
      const badgeText = isCompact
        ? `▲ CIF ${formatNum(cif.competingProportion * 100, 0)}% comp.`
        : `▲ Competing risks ${formatNum(cif.competingProportion * 100, 1)}% — use CIF, not KM`;
      const bw = Math.min(panelRect.width - 12, isCompact ? 102 : 246);
      const bh = isCompact ? 16 : 20;
      const bx = panelRect.x + panelRect.width - bw - 6;
      const by = panelRect.y + 6;
      const badge = elSvg("g", { class: "ggbi-cif-warning-badge", role: "note", "aria-label": badgeText });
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
            y: by + bh * 0.5 + (isCompact ? 2.8 : 3.2),
            fill: warnText,
            "font-family": theme.fontFamily,
            "font-size": isCompact ? 7.5 : 9,
            "font-weight": "600",
            "text-anchor": "middle"
          },
          truncateLabel(badgeText, isCompact ? 18 : 42)
        )
      );
      panelGroup.appendChild(badge);
    }

    return { renderMode: "svg", markCount, visibleLabelCount: 0 };
  }

  // RMST mode
  const armNames = Array.from(new Set(parsed.map((p) => p.arm))).sort();
  const arm0Name = armNames[0] ?? "Arm 0";
  const arm1Name = armNames.length >= 2 ? armNames[1] : undefined;

  const arm0Rows = parsed.filter((p) => p.arm === arm0Name);
  const arm1Rows = arm1Name ? parsed.filter((p) => p.arm === arm1Name) : [];

  const toSurv = (list: ParsedRow[]): SurvivalArmRecord[] =>
    list.map((p) => ({
      time: p.time,
      event: p.status === causeOfInterest || (p.status > 0 && p.status !== causeOfInterest) ? 1 : 0
    }));

  const arm0Records = toSurv(arm0Rows);
  const arm1Records = arm1Rows.length > 0 ? toSurv(arm1Rows) : undefined;
  const requestedTau =
    v4.rmstTau !== null && v4.rmstTau !== undefined && Number.isFinite(v4.rmstTau) && v4.rmstTau > 0
      ? v4.rmstTau
      : undefined;

  const rmst = computeRmstComparison(arm0Records, arm1Records, requestedTau);
  const tauClamped = Math.max(0.01, Math.min(maxTime, rmst.tau));

  drawAxesAndGrid(panelGroup, panelRect, theme, {
    xTicks: buildNumericTicks(xScale, panelRect.width, 1),
    yTicks: buildNumericTicks(yScale, panelRect.height, 2).filter((t) => t.label !== "1.02"),
    xTitle: ctx.panelCount === 1 ? (columnLabels.x ?? "Time") : undefined,
    yTitle: ctx.panelCount === 1 ? "Survival Probability (RMST)" : undefined
  });

  const clipped = elSvg("g", { class: "ggbi-marks", "clip-path": `url(#${clipId})` });
  let markCount = 0;

  const baseY = yScale.scale(0);
  const curve0 = computeArmSurvivalCurve(arm0Records, maxTime);
  const auc0 = clipCurveToTau(curve0, tauClamped).map((p) => ({
    x: xScale.scale(p.time),
    y: yScale.scale(p.survival)
  }));
  const px0 = curve0.map((p) => ({ x: xScale.scale(p.time), y: yScale.scale(p.survival) }));

  if (!hc) {
    clipped.appendChild(
      elSvg("path", {
        class: "ggbi-rmst-auc",
        d: buildStepAreaToBaseline(auc0, baseY),
        fill: colorPrimary,
        opacity: 0.16
      })
    );
  }
  const path0 = elSvg("path", {
    class: "ggbi-rmst-curve",
    d: buildStepPath(px0),
    fill: "none",
    stroke: colorPrimary,
    "stroke-width": 2.2
  });
  attachMarkInteractivity(path0, {
    rowIndex: arm0Rows[0].row.rowIndex,
    ariaLabel: `${arm0Name} RMST=${formatNum(rmst.arm0.rmst, 2)}`,
    selectionId: arm0Rows[0].row.selectionId,
    tooltip: buildRowTooltip(arm0Rows[0].row, columnLabels, [
      { displayName: "Arm", value: arm0Name },
      { displayName: `RMST (τ=${formatNum(rmst.tau, 2)})`, value: formatNum(rmst.arm0.rmst, 3) },
      {
        displayName: "95% CI",
        value: `${formatNum(rmst.arm0.ciLower95, 2)} – ${formatNum(rmst.arm0.ciUpper95, 2)}`
      }
    ]),
    callbacks,
    theme,
    highContrast,
    baseOpacity: 0.96,
    applyOpacity: false
  });
  clipped.appendChild(path0);
  markCount++;

  if (arm1Records && rmst.arm1 && arm1Name) {
    const curve1 = computeArmSurvivalCurve(arm1Records, maxTime);
    const auc1 = clipCurveToTau(curve1, tauClamped).map((p) => ({
      x: xScale.scale(p.time),
      y: yScale.scale(p.survival)
    }));
    const px1 = curve1.map((p) => ({ x: xScale.scale(p.time), y: yScale.scale(p.survival) }));

    if (!hc) {
      clipped.appendChild(
        elSvg("path", {
          class: "ggbi-rmst-auc",
          d: buildStepAreaToBaseline(auc1, baseY),
          fill: colorSecondary,
          opacity: 0.14
        })
      );
    }
    const path1 = elSvg("path", {
      class: "ggbi-rmst-curve",
      d: buildStepPath(px1),
      fill: "none",
      stroke: colorSecondary,
      "stroke-width": 2.1,
      "stroke-dasharray": "6,4"
    });
    attachMarkInteractivity(path1, {
      rowIndex: arm1Rows[0].row.rowIndex,
      ariaLabel: `${arm1Name} RMST=${formatNum(rmst.arm1.rmst, 2)}`,
      selectionId: arm1Rows[0].row.selectionId,
      tooltip: buildRowTooltip(arm1Rows[0].row, columnLabels, [
        { displayName: "Arm", value: arm1Name },
        { displayName: `RMST (τ=${formatNum(rmst.tau, 2)})`, value: formatNum(rmst.arm1.rmst, 3) },
        {
          displayName: "95% CI",
          value: `${formatNum(rmst.arm1.ciLower95, 2)} – ${formatNum(rmst.arm1.ciUpper95, 2)}`
        }
      ]),
      callbacks,
      theme,
      highContrast,
      baseOpacity: 0.96,
      applyOpacity: false
    });
    clipped.appendChild(path1);
    markCount++;
  }

  // Vertical dashed tau marker line
  const tauX = xScale.scale(tauClamped);
  clipped.appendChild(
    elSvg("line", {
      class: "ggbi-rmst-tau-line",
      x1: tauX,
      y1: panelRect.y,
      x2: tauX,
      y2: panelRect.y + panelRect.height,
      stroke: hc ? highContrast.foreground : theme.textPrimary,
      "stroke-width": 1.3,
      "stroke-dasharray": "4,3"
    })
  );
  clipped.appendChild(
    elSvg(
      "text",
      {
        class: "ggbi-rmst-tau-label",
        x: Math.min(panelRect.x + panelRect.width - 4, tauX - 4),
        y: panelRect.y + (isCompact ? 11 : 13),
        fill: theme.textPrimary,
        "font-family": theme.fontFamily,
        "font-size": isCompact ? 8 : 9.5,
        "font-weight": "600",
        "text-anchor": tauX > panelRect.x + panelRect.width * 0.85 ? "end" : "end"
      },
      `τ = ${formatNum(rmst.tau, 1)}`
    )
  );

  panelGroup.appendChild(clipped);

  // Annotation card (bottom-left)
  const cardFont = isCompact ? 7.5 : 9.5;
  const lineH = isCompact ? 11 : 14;
  const lines: Array<{ text: string; color: string; dash?: string; bold?: boolean; armLabel?: string; matchingIds?: TSelectionId[] }> = [
    {
      text: `${truncateLabel(arm0Name, 10)}: RMST ${formatNum(rmst.arm0.rmst, 2)}`,
      color: colorPrimary,
      armLabel: arm0Name,
      matchingIds: arm0Rows.map((p) => p.row.selectionId)
    }
  ];
  if (rmst.arm1 && arm1Name) {
    lines.push({
      text: `${truncateLabel(arm1Name, 10)}: RMST ${formatNum(rmst.arm1.rmst, 2)}`,
      color: colorSecondary,
      dash: "4,2",
      armLabel: arm1Name,
      matchingIds: arm1Rows.map((p) => p.row.selectionId)
    });
  }
  if (rmst.contrast) {
    const c = rmst.contrast;
    lines.push({
      text: isCompact
        ? `Δ=${formatNum(c.rmstDiffArm1MinusArm0, 2)}, ${formatPEquation(c.twoSidedPValue)}`
        : `ΔRMST = ${formatNum(c.rmstDiffArm1MinusArm0, 2)} (${formatNum(c.ciLower95, 2)} to ${formatNum(c.ciUpper95, 2)}), ${formatPEquation(c.twoSidedPValue)}`,
      color: theme.textPrimary,
      bold: true
    });
  }

  const cardW = Math.min(panelRect.width - 12, isCompact ? 168 : 300);
  const cardH = lines.length * lineH + 10;
  const cx = panelRect.x + 6;
  const cy = panelRect.y + panelRect.height - cardH - 6;
  const card = elSvg("g", { class: "ggbi-rmst-card" });
  card.appendChild(
    elSvg("rect", {
      x: cx,
      y: cy,
      width: cardW,
      height: cardH,
      rx: 3,
      fill: theme.panelBackground,
      stroke: hc ? highContrast.foreground : theme.panelBorder,
      "stroke-width": 0.9,
      opacity: 0.93
    })
  );
  lines.forEach((ln, idx) => {
    const ly = cy + 10 + idx * lineH;
    const isContrastLine = Boolean(ln.bold);
    const targetG = !isContrastLine ? elSvg("g", { class: "ggbi-rmst-legend-item" }) : card;
    if (!isContrastLine) {
      targetG.appendChild(
        elSvg("line", {
          x1: cx + 7,
          y1: ly,
          x2: cx + 20,
          y2: ly,
          stroke: ln.color,
          "stroke-width": 2,
          "stroke-dasharray": ln.dash
        })
      );
    }
    targetG.appendChild(
      elSvg(
        "text",
        {
          x: isContrastLine ? cx + 7 : cx + 24,
          y: ly + cardFont * 0.34,
          fill: theme.textPrimary,
          "font-family": theme.fontFamily,
          "font-size": cardFont,
          "font-weight": ln.bold ? "700" : "400"
        },
        truncateLabel(ln.text, isCompact ? 28 : 48)
      )
    );
    if (!isContrastLine && ln.armLabel && ln.matchingIds) {
      attachLegendSelection(targetG, ln.armLabel, ln.matchingIds, callbacks);
      card.appendChild(targetG);
    }
  });
  panelGroup.appendChild(card);

  return { renderMode: "svg", markCount, visibleLabelCount: 0 };
}
