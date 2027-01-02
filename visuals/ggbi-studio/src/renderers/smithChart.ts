import type { GGDataRow } from "@ggbi/core";
import { computeSmithChart, type SmithInputRow } from "@ggbi/reliability";
import { solveRepelWithMetrics, type LabelNodeInput } from "@ggbi/repel";
import {
  attachLegendSelection,
  attachMarkInteractivity,
  buildLinePath,
  elSvg,
  estimateTextWidth,
  formatNum,
  getHighContrastSeriesColor,
  safeNum,
  truncateLabel
} from "./svgHelpers";
import type { PanelRenderContext, PanelRenderResult } from "./types";

let smithClipSeq = 0;

export function renderSmithChart<TSelectionId>(
  ctx: PanelRenderContext<TSelectionId>
): PanelRenderResult {
  const { panelGroup, defs, panelRect, rows, spec, theme, highContrast, callbacks } = ctx;
  const z0 = Math.max(1, spec.engV9?.smithZ0 ?? 50);
  const showVswr = spec.engV9?.smithShowVswr !== false;
  const isCompact = panelRect.width < 300 || panelRect.height < 220;

  const inputs: SmithInputRow[] = [];
  const rowByIdx = new Map<number, GGDataRow<TSelectionId>>();

  // Smart 1-click heuristic: when Label is unbound and Y2 has fewer distinct text groups
  // than Color (e.g. Power BI auto-assigned Sweep -> Y2 and 19 frequency Labels -> Color),
  // swap so Y2 acts as series and Color acts as point label.
  const hasExplicitLabel = rows.some((r) => r.label !== null && r.label !== undefined && String(r.label).trim() !== "");
  const y2Labels = new Set<string>();
  const colorLabels = new Set<string>();
  if (!hasExplicitLabel) {
    for (const r of rows) {
      if (r.y2 === null && r.y2Label && r.y2Label.trim() !== "") y2Labels.add(r.y2Label.trim());
      if (r.color !== null && r.color !== undefined && String(r.color).trim() !== "") colorLabels.add(String(r.color).trim());
    }
  }
  const swapY2AsSeries = !hasExplicitLabel && y2Labels.size > 0 && colorLabels.size > y2Labels.size;

  for (let i = 0; i < rows.length; i++) {
    const r = rows[i];
    const rVal = typeof r.x === "number" ? r.x : Number(String(r.x ?? "").trim());
    const xVal = r.y;
    if (!Number.isFinite(rVal) || typeof xVal !== "number" || !Number.isFinite(xVal)) {
      continue;
    }
    const rawColor = r.color !== null && r.color !== undefined ? String(r.color).trim() : "";
    const rawY2Label = r.y2 === null && r.y2Label ? r.y2Label.trim() : "";
    const seriesName = swapY2AsSeries
      ? rawY2Label || "Sweep 1"
      : rawColor || rawY2Label || "Sweep 1";
    const pointLabel = swapY2AsSeries
      ? (rawColor || null)
      : (r.label ?? rawY2Label ?? null);
    inputs.push({
      r: rVal,
      x: xVal,
      freq: typeof r.size === "number" && Number.isFinite(r.size) ? r.size : null,
      series: seriesName,
      label: pointLabel || null,
      rowIndex: i
    });
    rowByIdx.set(i, r);
  }

  if (inputs.length === 0) {
    panelGroup.appendChild(
      elSvg(
        "text",
        {
          x: panelRect.x + panelRect.width * 0.5,
          y: panelRect.y + panelRect.height * 0.5,
          fill: theme.textMuted,
          "font-family": theme.fontFamily,
          "font-size": theme.fontSizeLabel,
          "text-anchor": "middle"
        },
        "Bind Resistance R (X), Reactance X (Y), optional Sweep (Color) & Label."
      )
    );
    return { renderMode: "svg", markCount: 0, visibleLabelCount: 0 };
  }

  const res = computeSmithChart(inputs, {
    z0,
    normalize: "auto",
    vswrCircles: showVswr ? [1.5, 2.0, 3.0] : []
  });

  const cx = panelRect.x + panelRect.width * 0.5;
  const cy = panelRect.y + panelRect.height * 0.52;
  const radius = Math.max(40, Math.min(panelRect.width, panelRect.height) * (isCompact ? 0.41 : 0.42));
  const sx = (gr: number): number => cx + gr * radius;
  const sy = (gi: number): number => cy - gi * radius;

  const diskClipId = `ggbi-smith-clip-${++smithClipSeq}`;
  const diskClip = elSvg("clipPath", { id: diskClipId });
  diskClip.appendChild(elSvg("circle", { cx: safeNum(cx), cy: safeNum(cy), r: safeNum(radius + 1) }));
  defs.appendChild(diskClip);

  // Outer unit circle background
  panelGroup.appendChild(
    elSvg("circle", {
      class: "ggbi-panel-bg",
      cx: safeNum(cx),
      cy: safeNum(cy),
      r: safeNum(radius),
      fill: theme.panelBackground,
      stroke: theme.textPrimary,
      "stroke-width": 1.6
    })
  );

  const gridG = elSvg("g", { class: "ggbi-smith-grid", "clip-path": `url(#${diskClipId})` });

  // Horizontal real axis (x = 0)
  gridG.appendChild(
    elSvg("line", {
      x1: safeNum(cx - radius),
      y1: safeNum(cy),
      x2: safeNum(cx + radius),
      y2: safeNum(cy),
      stroke: theme.gridMajor,
      "stroke-width": 1.1
    })
  );

  // Constant-resistance circles
  for (const rc of res.resistanceCircles) {
    if (rc.r === 0) continue;
    gridG.appendChild(
      elSvg("circle", {
        cx: safeNum(sx(rc.cx)),
        cy: safeNum(sy(rc.cy)),
        r: safeNum(rc.radius * radius),
        fill: "none",
        stroke: rc.r === 1 ? theme.textSecondary : theme.gridMajor,
        "stroke-width": rc.r === 1 ? 1.15 : 0.75
      })
    );
  }

  // Constant-reactance arcs
  for (const xa of res.reactanceArcs) {
    gridG.appendChild(
      elSvg("circle", {
        cx: safeNum(sx(xa.cx)),
        cy: safeNum(sy(xa.cy)),
        r: safeNum(xa.radius * radius),
        fill: "none",
        stroke: Math.abs(xa.x) === 1 ? theme.textSecondary : theme.gridMinor,
        "stroke-width": Math.abs(xa.x) === 1 ? 1.0 : 0.65
      })
    );
  }

  // Optional VSWR rings
  if (showVswr) {
    const vswrColor = highContrast?.isHighContrast
      ? (highContrast.hyperlink ?? highContrast.foreground)
      : "#D97706";
    for (const vr of res.vswrRings) {
      gridG.appendChild(
        elSvg("circle", {
          cx: safeNum(cx),
          cy: safeNum(cy),
          r: safeNum(vr.radius * radius),
          fill: "none",
          stroke: vswrColor,
          "stroke-width": 1,
          "stroke-dasharray": "4,3",
          opacity: 0.75
        })
      );
      if (!isCompact) {
        const vLbl = elSvg(
          "text",
          {
            class: "ggbi-smith-vswr-label",
            x: safeNum(cx),
            y: safeNum(cy + vr.radius * radius - 3),
            fill: vswrColor,
            stroke: theme.panelBackground,
            "stroke-width": 2.5,
            "font-family": theme.fontFamily,
            "font-size": 8.5,
            "font-weight": "700",
            "text-anchor": "middle"
          },
          `VSWR ${vr.vswr}`
        );
        vLbl.style.paintOrder = "stroke fill";
        gridG.appendChild(vLbl);
      }
    }
  }
  panelGroup.appendChild(gridG);

  // Axis numeric tick labels
  const labelFont = Math.max(7.5, Math.min(10, theme.fontSizeAxisTick - 0.5));
  if (!isCompact) {
    for (const rTick of [0.2, 0.5, 1, 2, 5]) {
      const gx = (rTick - 1) / (rTick + 1);
      panelGroup.appendChild(
        elSvg(
          "text",
          {
            x: safeNum(sx(gx) + 2),
            y: safeNum(cy + labelFont + 1),
            fill: theme.textMuted,
            "font-family": theme.fontFamily,
            "font-size": labelFont
          },
          String(rTick)
        )
      );
    }
    for (const xTick of [0.5, 1, 2]) {
      const denom = 1 + xTick * xTick;
      const gx = (xTick * xTick - 1) / denom;
      const gi = (2 * xTick) / denom;
      panelGroup.appendChild(
        elSvg(
          "text",
          {
            x: safeNum(sx(gx * 1.09)),
            y: safeNum(sy(gi * 1.09) + 3),
            fill: theme.textMuted,
            "font-family": theme.fontFamily,
            "font-size": labelFont,
            "text-anchor": "middle"
          },
          `+j${xTick}`
        )
      );
      panelGroup.appendChild(
        elSvg(
          "text",
          {
            x: safeNum(sx(gx * 1.09)),
            y: safeNum(sy(-gi * 1.09) + 3),
            fill: theme.textMuted,
            "font-family": theme.fontFamily,
            "font-size": labelFont,
            "text-anchor": "middle"
          },
          `-j${xTick}`
        )
      );
    }
    panelGroup.appendChild(
      elSvg(
        "text",
        {
          x: safeNum(cx - radius - 6),
          y: safeNum(cy + 3),
          fill: theme.textSecondary,
          "font-family": theme.fontFamily,
          "font-size": labelFont,
          "font-weight": "600",
          "text-anchor": "end"
        },
        "0Ω"
      )
    );
    panelGroup.appendChild(
      elSvg(
        "text",
        {
          x: safeNum(cx + radius + 6),
          y: safeNum(cy + 3),
          fill: theme.textSecondary,
          "font-family": theme.fontFamily,
          "font-size": labelFont,
          "font-weight": "600",
          "text-anchor": "start"
        },
        "∞"
      )
    );
  }

  // Draw trajectories & markers
  const seriesIdsMap = new Map<string, TSelectionId[]>();
  const labelCandidates: Array<{ id: string; text: string; ax: number; ay: number; color: string }> = [];
  let markCount = 0;

  res.series.forEach((ser, sIdx) => {
    const color = highContrast?.isHighContrast
      ? [highContrast.foreground, highContrast.hyperlink ?? highContrast.foreground][sIdx % 2]
      : getHighContrastSeriesColor(spec.palette, sIdx, res.series.length, theme.isDark);
    const ids: TSelectionId[] = [];
    const pts = ser.points.map((p) => ({ x: sx(p.gammaR), y: sy(p.gammaI) }));
    if (pts.length > 1) {
      panelGroup.appendChild(
        elSvg("path", {
          class: "ggbi-smith-trace",
          d: buildLinePath(pts),
          fill: "none",
          stroke: color,
          "stroke-width": 2,
          "stroke-linejoin": "round",
          opacity: 0.9
        })
      );
    }

    ser.points.forEach((p, idx) => {
      const orig = rowByIdx.get(p.rowIndex);
      if (!orig) return;
      ids.push(orig.selectionId);
      const px = sx(p.gammaR);
      const py = sy(p.gammaI);
      const dot = elSvg("circle", {
        cx: safeNum(px),
        cy: safeNum(py),
        r: isCompact ? 3.2 : 4.2,
        fill: color,
        stroke: theme.panelBackground,
        "stroke-width": 1.1
      });
      attachMarkInteractivity(dot, {
        rowIndex: orig.rowIndex,
        ariaLabel: `${ser.name} ${p.label ?? ""}: R=${formatNum(p.r, 1)} X=${formatNum(p.x, 1)} VSWR=${formatNum(p.vswr, 2)}`,
        selectionId: orig.selectionId,
        tooltip: {
          items: [
            { displayName: "Sweep", value: ser.name },
            ...(p.label ? [{ displayName: "Point", value: p.label }] : []),
            { displayName: "Impedance (Z)", value: `${formatNum(p.r, 2)} ${p.x >= 0 ? "+" : ""}${formatNum(p.x, 2)}j Ω` },
            { displayName: "Normalized (z)", value: `${formatNum(p.rn, 3)} ${p.xn >= 0 ? "+" : ""}${formatNum(p.xn, 3)}j` },
            { displayName: "|Γ| ∠°", value: `${formatNum(p.gammaMag, 3)} ∠${formatNum(p.gammaPhaseDeg, 1)}°` },
            { displayName: "VSWR", value: formatNum(p.vswr, 2) },
            { displayName: "Return Loss", value: `${formatNum(p.returnLossDb, 1)} dB` }
          ],
          selectionId: orig.selectionId
        },
        callbacks,
        theme,
        highContrast,
        baseOpacity: 0.94
      });
      panelGroup.appendChild(dot);
      markCount++;

      if (spec.repel.enabled && p.label && labelCandidates.length < 36) {
        if (idx === 0 || idx === ser.points.length - 1 || idx % Math.max(1, Math.ceil(ser.points.length / 8)) === 0) {
          labelCandidates.push({
            id: `sm-${sIdx}-${idx}`,
            text: truncateLabel(p.label, 14),
            ax: px,
            ay: py,
            color
          });
        }
      }
    });
    seriesIdsMap.set(ser.name, ids);
  });

  // Repelled labels
  let visibleLabelCount = 0;
  if (labelCandidates.length > 0 && !isCompact) {
    const lf = Math.max(8, Math.min(10, theme.fontSizeLabel - 1));
    const nodes: LabelNodeInput[] = labelCandidates.map((c, i) => ({
      id: c.id,
      anchorX: c.ax,
      anchorY: c.ay,
      width: estimateTextWidth(c.text, lf),
      height: lf + 4,
      pointRadius: 5,
      priority: labelCandidates.length - i
    }));
    const placed = solveRepelWithMetrics(
      nodes,
      { left: panelRect.x + 4, top: panelRect.y + 4, right: panelRect.x + panelRect.width - 4, bottom: panelRect.y + panelRect.height - 4 },
      { boxPadding: 4, pointPadding: 5, force: 1.1, forcePull: 0.8, maxIter: 400, maxTimeMs: 40, maxOverlaps: 10, minSegmentLength: 5, direction: "both", seed: 902 },
      labelCandidates.map((c) => ({ x: c.ax, y: c.ay, radius: 5 }))
    );
    labelCandidates.forEach((c) => {
      const pl = placed.labels.find((l) => l.id === c.id);
      if (!pl || !pl.visible) return;
      if (pl.segment) {
        panelGroup.appendChild(
          elSvg("line", {
            x1: safeNum(pl.segment.x1),
            y1: safeNum(pl.segment.y1),
            x2: safeNum(pl.segment.x2),
            y2: safeNum(pl.segment.y2),
            stroke: c.color,
            "stroke-width": 0.9,
            opacity: 0.8
          })
        );
      }
      const txt = elSvg(
        "text",
        {
          class: "ggbi-repel-text",
          x: safeNum(pl.x),
          y: safeNum(pl.y + lf * 0.34),
          fill: theme.textPrimary,
          stroke: theme.panelBackground,
          "stroke-width": 2.5,
          "font-family": theme.fontFamily,
          "font-size": lf,
          "font-weight": "600",
          "text-anchor": "middle"
        },
        c.text
      );
      txt.style.paintOrder = "stroke fill";
      panelGroup.appendChild(txt);
      visibleLabelCount++;
    });
  }

  // Top-left KPI pill
  const kpiX = panelRect.x + 6;
  const kpiY = panelRect.y + 12;
  panelGroup.appendChild(
    elSvg(
      "text",
      {
        class: "ggbi-smith-kpi",
        x: kpiX,
        y: kpiY,
        fill: theme.textPrimary,
        "font-family": theme.fontFamily,
        "font-size": isCompact ? 8.5 : 10,
        "font-weight": "700"
      },
      `Z₀ = ${formatNum(res.z0, 0)}Ω${res.normalized ? " (norm)" : ""} · Min VSWR = ${res.minVswr !== null ? formatNum(res.minVswr, 2) : "—"} · Best RL = ${res.bestReturnLossDb !== null ? formatNum(res.bestReturnLossDb, 1) : "—"} dB`
    )
  );

  // Top-right clickable series legend (capped at 10 items with generous width)
  const MAX_SMITH_LEGEND = 10;
  let ly = panelRect.y + 12;
  const shownSeries = res.series.slice(0, MAX_SMITH_LEGEND);
  shownSeries.forEach((ser, sIdx) => {
    const color = highContrast?.isHighContrast
      ? [highContrast.foreground, highContrast.hyperlink ?? highContrast.foreground][sIdx % 2]
      : getHighContrastSeriesColor(spec.palette, sIdx, res.series.length, theme.isDark);
    const leg = elSvg("g", { class: "ggbi-smith-legend-item" });
    const tx = panelRect.x + panelRect.width - 8;
    leg.appendChild(elSvg("circle", { cx: tx - 108, cy: ly - 3, r: 4, fill: color }));
    leg.appendChild(
      elSvg(
        "text",
        {
          x: tx - 100,
          y: ly,
          fill: theme.textPrimary,
          "font-family": theme.fontFamily,
          "font-size": 9,
          "font-weight": "600"
        },
        truncateLabel(ser.name, 14)
      )
    );
    attachLegendSelection(leg, ser.name, seriesIdsMap.get(ser.name) ?? [], callbacks);
    panelGroup.appendChild(leg);
    ly += 14;
  });
  if (res.series.length > MAX_SMITH_LEGEND) {
    panelGroup.appendChild(
      elSvg(
        "text",
        {
          x: panelRect.x + panelRect.width - 108,
          y: ly,
          fill: theme.textMuted,
          "font-family": theme.fontFamily,
          "font-size": 8.5,
          "font-style": "italic"
        },
        `+${res.series.length - MAX_SMITH_LEGEND} more`
      )
    );
  }

  return { renderMode: "svg", markCount, visibleLabelCount };
}
