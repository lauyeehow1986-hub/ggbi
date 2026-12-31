import {
  fitDoseResponse4PL,
  fitDoseResponse5PL,
  type DoseResponseFitResult
} from "@ggbi/clinical";
import {
  DEFAULT_GG_CLINICAL_V4_CONFIG,
  createLinearScale,
  createLog10Scale,
  type GGDataRow
} from "@ggbi/core";
import { renderRepelLabels, type RepelTextRequest } from "./repelOverlay";
import {
  attachLegendSelection,
  attachMarkInteractivity,
  buildLinePath,
  buildNumericTicks,
  buildRowTooltip,
  drawAxesAndGrid,
  drawCustomReferenceLines,
  elSvg,
  extentOf,
  formatNum,
  getHighContrastSeriesColor,
  safeNum,
  toNumericX,
  truncateLabel
} from "./svgHelpers";
import type { PanelRenderContext, PanelRenderResult } from "./types";

const GROUP_DASHES: readonly string[] = ["", "6,4", "2,3", "9,3,2,3"];

function drawGroupMarker(
  groupIdx: number,
  cx: number,
  cy: number,
  r: number,
  fill: string,
  stroke: string
): SVGElement {
  const shape = groupIdx % 4;
  if (shape === 1) {
    // Diamond
    return elSvg("polygon", {
      points: `${safeNum(cx).toFixed(2)},${safeNum(cy - r).toFixed(2)} ${safeNum(cx + r).toFixed(2)},${safeNum(cy).toFixed(2)} ${safeNum(cx).toFixed(2)},${safeNum(cy + r).toFixed(2)} ${safeNum(cx - r).toFixed(2)},${safeNum(cy).toFixed(2)}`,
      fill,
      stroke,
      "stroke-width": 0.9
    });
  }
  if (shape === 2) {
    // Square
    return elSvg("rect", {
      x: cx - r * 0.85,
      y: cy - r * 0.85,
      width: r * 1.7,
      height: r * 1.7,
      fill,
      stroke,
      "stroke-width": 0.9
    });
  }
  if (shape === 3) {
    // Triangle
    return elSvg("polygon", {
      points: `${safeNum(cx).toFixed(2)},${safeNum(cy - r).toFixed(2)} ${safeNum(cx + r).toFixed(2)},${safeNum(cy + r).toFixed(2)} ${safeNum(cx - r).toFixed(2)},${safeNum(cy + r).toFixed(2)}`,
      fill,
      stroke,
      "stroke-width": 0.9
    });
  }
  return elSvg("circle", { cx, cy, r, fill, stroke, "stroke-width": 0.9 });
}

function evalHillCurve(fit: DoseResponseFitResult, log10X: number): number {
  const expTerm = (log10X - fit.log10EC50) * fit.hillSlope;
  if (fit.model === "5PL_Hill_LevenbergMarquardt" && fit.asymmetry && fit.asymmetry > 0) {
    // Convert EC50 back to inflection parameter C where 1 / (1 + 10^((x-C)*h))^s = 0.5
    const logC = fit.log10EC50 - Math.log10(Math.pow(2, 1 / fit.asymmetry) - 1) / fit.hillSlope;
    const e5 = (log10X - logC) * fit.hillSlope;
    if (e5 > 200) {
      return fit.bottom;
    }
    const denom = Math.pow(1 + Math.pow(10, e5), fit.asymmetry);
    return Number.isFinite(denom) && denom > 0 ? fit.bottom + (fit.top - fit.bottom) / denom : fit.bottom;
  }
  if (expTerm > 200) {
    return fit.bottom;
  }
  return fit.bottom + (fit.top - fit.bottom) / (1 + Math.pow(10, expTerm));
}

export function renderDoseResponse4pl<TSelectionId>(
  ctx: PanelRenderContext<TSelectionId>
): PanelRenderResult {
  const { panelGroup, panelRect, rows, spec, theme, columnLabels, columnFormats, highContrast, callbacks, clipId } = ctx;
  const v4 = spec.clinicalV4 ?? DEFAULT_GG_CLINICAL_V4_CONFIG;
  const use5pl = v4.doseResponseModel === "5pl";
  const molarScale =
    Number.isFinite(v4.doseMolarScale) && v4.doseMolarScale > 0 ? v4.doseMolarScale : 1e-6;
  const isCompact = panelRect.width < 280 || panelRect.height < 160;

  interface DosePoint {
    row: GGDataRow<TSelectionId>;
    conc: number;
    resp: number;
    group: string;
  }

  const valid: DosePoint[] = [];
  for (const row of rows) {
    const conc = toNumericX(row.x);
    const resp = typeof row.y === "number" && Number.isFinite(row.y) ? row.y : null;
    if (conc === null || conc <= 0 || resp === null) {
      continue;
    }
    const group =
      row.color !== null && row.color !== undefined && String(row.color).trim() !== ""
        ? String(row.color).trim()
        : "Compound";
    valid.push({ row, conc, resp, group });
  }

  if (valid.length < 4) {
    drawAxesAndGrid(panelGroup, panelRect, theme, {
      xTitle: columnLabels.x ?? "Concentration (log10)",
      yTitle: columnLabels.y ?? "Response"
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
        "Need ≥ 4 positive concentration points (X > 0, Y)"
      )
    );
    return { renderMode: "svg", markCount: 0, visibleLabelCount: 0 };
  }

  const minC = Math.min(...valid.map((v) => v.conc));
  const maxC = Math.max(...valid.map((v) => v.conc));
  const logMin = Math.log10(minC) - 0.25;
  const logMax = Math.log10(maxC) + 0.25;
  const xDomain: [number, number] = [Math.pow(10, logMin), Math.pow(10, logMax)];
  const yDomain = extentOf(valid.map((v) => v.resp), 0.1);

  const xScale = createLog10Scale(xDomain, [panelRect.x, panelRect.x + panelRect.width]);
  const yScale = createLinearScale(yDomain, [panelRect.y + panelRect.height, panelRect.y]);

  drawAxesAndGrid(panelGroup, panelRect, theme, {
    xTicks: buildNumericTicks(xScale, panelRect.width, 2, columnFormats?.x),
    yTicks: buildNumericTicks(yScale, panelRect.height, 1, columnFormats?.y),
    xTitle: ctx.panelCount === 1 ? `${columnLabels.x ?? "Concentration"} (log₁₀)` : undefined,
    yTitle: ctx.panelCount === 1 ? (columnLabels.y ?? "Response") : undefined
  });

  const groupNames = Array.from(new Set(valid.map((v) => v.group)));
  const hc = highContrast?.isHighContrast;
  const clipped = elSvg("g", { class: "ggbi-marks", "clip-path": `url(#${clipId})` });
  let markCount = 0;

  const repelRequests: RepelTextRequest[] = [];
  const fits: Array<{ group: string; color: string; dash: string; fit: DoseResponseFitResult }> = [];

  groupNames.forEach((group, gIdx) => {
    const pts = valid.filter((v) => v.group === group);
    const color = hc
      ? (gIdx % 2 === 0 ? highContrast.foreground : (highContrast.hyperlink ?? highContrast.foreground))
      : getHighContrastSeriesColor(spec.palette, gIdx, Math.max(groupNames.length, 2), theme.isDark);
    const dash = GROUP_DASHES[gIdx % GROUP_DASHES.length];

    let fit: DoseResponseFitResult | null = null;
    if (pts.length >= 4) {
      const concs = pts.map((p) => p.conc);
      const resps = pts.map((p) => p.resp);
      try {
        fit = use5pl
          ? fitDoseResponse5PL(concs, resps, molarScale)
          : fitDoseResponse4PL(concs, resps, molarScale);
      } catch {
        fit = null;
      }
    }

    if (fit && Number.isFinite(fit.ec50) && fit.ec50 > 0) {
      fits.push({ group, color, dash, fit });
      const samples = 80;
      const curvePts: Array<{ x: number; y: number }> = [];
      for (let i = 0; i <= samples; i++) {
        const lx = logMin + (i / samples) * (logMax - logMin);
        const y = evalHillCurve(fit, lx);
        if (Number.isFinite(y)) {
          curvePts.push({ x: xScale.scale(Math.pow(10, lx)), y: yScale.scale(y) });
        }
      }
      clipped.appendChild(
        elSvg("path", {
          class: "ggbi-dose-curve",
          d: buildLinePath(curvePts),
          fill: "none",
          stroke: color,
          "stroke-width": 2.2,
          "stroke-dasharray": dash || undefined,
          "data-group": group
        })
      );
      markCount++;

      // EC50 crosshair lines + midpoint marker
      const midY = (fit.bottom + fit.top) * 0.5;
      const ecX = xScale.scale(fit.ec50);
      const ecY = yScale.scale(midY);
      if (ecX >= panelRect.x && ecX <= panelRect.x + panelRect.width) {
        clipped.appendChild(
          elSvg("line", {
            class: "ggbi-ec50-crosshair",
            x1: ecX,
            y1: ecY,
            x2: ecX,
            y2: panelRect.y + panelRect.height,
            stroke: color,
            "stroke-width": 1.1,
            "stroke-dasharray": "4,3",
            opacity: 0.78
          })
        );
        clipped.appendChild(
          elSvg("line", {
            class: "ggbi-ec50-crosshair",
            x1: panelRect.x,
            y1: ecY,
            x2: ecX,
            y2: ecY,
            stroke: color,
            "stroke-width": 1.1,
            "stroke-dasharray": "4,3",
            opacity: 0.78
          })
        );
        const ecDiamond = elSvg("polygon", {
          class: "ggbi-ec50-marker",
          points: `${safeNum(ecX).toFixed(2)},${safeNum(ecY - 5).toFixed(2)} ${safeNum(ecX + 5).toFixed(2)},${safeNum(ecY).toFixed(2)} ${safeNum(ecX).toFixed(2)},${safeNum(ecY + 5).toFixed(2)} ${safeNum(ecX - 5).toFixed(2)},${safeNum(ecY).toFixed(2)}`,
          fill: theme.panelBackground,
          stroke: color,
          "stroke-width": 1.9
        });
        attachMarkInteractivity(ecDiamond, {
          rowIndex: pts[0].row.rowIndex,
          ariaLabel: `${group} EC50=${formatNum(fit.ec50, 3)}, pIC50=${formatNum(fit.pIC50, 2)}, R²=${formatNum(fit.rSquared, 3)}`,
          selectionId: pts[0].row.selectionId,
          tooltip: {
            items: [
              { displayName: columnLabels.color ?? "Group", value: group },
              { displayName: "Model", value: fit.fellBackTo4PL ? "5PL → 4PL fallback" : (use5pl ? "5PL Hill" : "4PL Hill") },
              { displayName: "EC50 / IC50", value: formatNum(fit.ec50, 4) },
              { displayName: "pIC50", value: formatNum(fit.pIC50, 2) },
              { displayName: "Hill Slope", value: formatNum(fit.hillSlope, 2) },
              { displayName: "R²", value: formatNum(fit.rSquared, 4) }
            ],
            selectionId: pts[0].row.selectionId
          },
          callbacks,
          theme,
          highContrast,
          baseOpacity: 1
        });
        clipped.appendChild(ecDiamond);
        markCount++;

        const calloutText = isCompact
          ? `${truncateLabel(group, 7)} EC50=${formatNum(fit.ec50, 2)}`
          : `${truncateLabel(group, 10)}: EC50=${formatNum(fit.ec50, 2)}, pIC50=${formatNum(fit.pIC50, 2)}, h=${formatNum(fit.hillSlope, 2)}, R²=${formatNum(fit.rSquared, 3)}`;
        repelRequests.push({
          id: `ec50-${gIdx}-${group}`,
          text: calloutText,
          anchorX: ecX,
          anchorY: ecY,
          pointRadius: 8,
          priority: 10 - gIdx,
          color,
          nudgeX: isCompact ? 16 : 36,
          nudgeY: gIdx % 2 === 0 ? -24 : 24
        });
      }
    }

    // Raw scatter points
    pts.forEach((pt) => {
      const cx = xScale.scale(pt.conc);
      const cy = yScale.scale(pt.resp);
      const mark = drawGroupMarker(gIdx, cx, cy, isCompact ? 2.8 : 3.8, color, theme.panelBackground);
      mark.setAttribute("class", "ggbi-dose-point");
      attachMarkInteractivity(mark, {
        rowIndex: pt.row.rowIndex,
        ariaLabel: `${group}: Conc=${formatNum(pt.conc, 3)}, Response=${formatNum(pt.resp, 2)}`,
        selectionId: pt.row.selectionId,
        tooltip: buildRowTooltip(pt.row, columnLabels, fit ? [
          { displayName: "EC50", value: formatNum(fit.ec50, 3) },
          { displayName: "pIC50", value: formatNum(fit.pIC50, 2) }
        ] : undefined),
        callbacks,
        theme,
        highContrast,
        baseOpacity: 0.9
      });
      clipped.appendChild(mark);
      markCount++;
    });
  });

  panelGroup.appendChild(clipped);

  drawCustomReferenceLines(
    panelGroup,
    panelRect,
    theme,
    spec.styling,
    {
      xScale: (v) => (v > 0 ? xScale.scale(v) : Number.NaN),
      yScale: (v) => yScale.scale(v)
    },
    highContrast
  );

  let visibleLabelCount = 0;
  if (repelRequests.length > 0 && panelRect.width >= 180 && panelRect.height >= 120) {
    visibleLabelCount = renderRepelLabels(
      panelGroup,
      repelRequests,
      {
        left: panelRect.x + 6,
        top: panelRect.y + 6,
        right: panelRect.x + panelRect.width - 6,
        bottom: panelRect.y + panelRect.height - 6
      },
      spec,
      theme,
      [],
      { fontSize: isCompact ? 7.5 : 9, maxChars: isCompact ? 24 : 58 }
    );
  }

  // Fallback compact legend if no repel labels rendered
  if (visibleLabelCount === 0 && fits.length > 0 && panelRect.width >= 130) {
    const lf = isCompact ? 7.5 : 9;
    const lh = isCompact ? 11 : 13;
    const lw = Math.min(panelRect.width - 10, 175);
    const lx = panelRect.x + panelRect.width - lw - 5;
    const ly = panelRect.y + 5;
    const leg = elSvg("g", { class: "ggbi-dose-legend" });
    leg.appendChild(
      elSvg("rect", {
        x: lx,
        y: ly,
        width: lw,
        height: fits.length * lh + 8,
        rx: 3,
        fill: theme.panelBackground,
        stroke: hc ? highContrast.foreground : theme.panelBorder,
        "stroke-width": 0.9,
        opacity: 0.93
      })
    );
    fits.forEach((f, idx) => {
      const y = ly + 10 + idx * lh;
      const itemG = elSvg("g", { class: "ggbi-dose-legend-item" });
      itemG.appendChild(
        elSvg("line", {
          x1: lx + 6,
          y1: y,
          x2: lx + 18,
          y2: y,
          stroke: f.color,
          "stroke-width": 2,
          "stroke-dasharray": f.dash || undefined
        })
      );
      itemG.appendChild(
        elSvg(
          "text",
          { x: lx + 22, y: y + lf * 0.34, fill: theme.textPrimary, "font-family": theme.fontFamily, "font-size": lf },
          truncateLabel(`${f.group}: EC50=${formatNum(f.fit.ec50, 2)}`, 28)
        )
      );
      const matchingIds = valid
        .filter((v) => v.group === f.group)
        .map((v) => v.row.selectionId);
      attachLegendSelection(itemG, f.group, matchingIds, callbacks);
      leg.appendChild(itemG);
    });
    panelGroup.appendChild(leg);
  }

  return { renderMode: "svg", markCount, visibleLabelCount };
}
