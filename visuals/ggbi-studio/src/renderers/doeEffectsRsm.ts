import { createLinearScale, getContinuousColor, type GGDataRow } from "@ggbi/core";
import { solveRepelWithMetrics, type LabelNodeInput } from "@ggbi/repel";
import {
  computeDoeHalfNormal,
  computeRsmContour,
  type DoeEffectInput,
  type RsmPointInput
} from "@ggbi/spc";
import {
  attachMarkInteractivity,
  buildNumericTicks,
  drawAxesAndGrid,
  drawCustomReferenceLines,
  elSvg,
  estimateTextWidth,
  formatNum,
  formatRoleValue,
  safeNum,
  truncateLabel
} from "./svgHelpers";
import type { PanelRenderContext, PanelRenderResult } from "./types";

function renderDoeHalfNormal<TSelectionId>(
  ctx: PanelRenderContext<TSelectionId>
): PanelRenderResult {
  const { panelGroup, panelRect, rows, spec, theme, highContrast, callbacks } = ctx;
  const alpha = Math.max(0.001, Math.min(0.25, spec.engV9?.doeAlpha ?? 0.05));
  const isCompact = panelRect.width < 300 || panelRect.height < 200;

  const inputs: DoeEffectInput[] = [];
  const rowByIdx = new Map<number, GGDataRow<TSelectionId>>();
  for (let i = 0; i < rows.length; i++) {
    const r = rows[i];
    const factor =
      (r.label && r.label.trim() !== "" ? r.label.trim() : "") ||
      (r.x !== null && r.x !== undefined ? String(r.x).trim() : "");
    const eff = r.y;
    if (!factor || typeof eff !== "number" || !Number.isFinite(eff)) continue;
    inputs.push({
      factor,
      effect: eff,
      category: r.color !== null && r.color !== undefined ? String(r.color) : null,
      rowIndex: i
    });
    rowByIdx.set(i, r);
  }

  if (inputs.length < 3) {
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
        "Bind ≥3 DOE Factors (X or Label) and signed Effects (Y)."
      )
    );
    return { renderMode: "svg", markCount: 0, visibleLabelCount: 0 };
  }

  const res = computeDoeHalfNormal(inputs, { alpha });
  const maxZ = Math.max(1.5, ...res.points.map((p) => p.halfNormalQuantile)) * 1.1;
  const maxEff = Math.max(res.sme * 1.15, ...res.points.map((p) => p.absEffect)) * 1.08;
  const topPad = isCompact ? 16 : 22;
  const plotRect = {
    x: panelRect.x,
    y: panelRect.y + topPad,
    width: panelRect.width,
    height: Math.max(50, panelRect.height - topPad)
  };
  const xScale = createLinearScale([0, maxZ], [plotRect.x, plotRect.x + plotRect.width]);
  const yScale = createLinearScale([0, maxEff], [plotRect.y + plotRect.height, plotRect.y]);

  panelGroup.appendChild(
    elSvg("rect", {
      class: "ggbi-panel-bg",
      x: plotRect.x,
      y: plotRect.y,
      width: plotRect.width,
      height: plotRect.height,
      fill: theme.panelBackground
    })
  );

  drawAxesAndGrid(panelGroup, plotRect, theme, {
    xTicks: buildNumericTicks(xScale, plotRect.width, 1),
    yTicks: buildNumericTicks(yScale, plotRect.height, 1, ctx.columnFormats?.y),
    xTitle: "Half-Normal Quantile (|z|)",
    yTitle: "|Effect|"
  });

  // Reference diagonal through origin with slope = PSE
  const diagZEnd = Math.min(maxZ, maxEff / Math.max(1e-9, res.pse));
  panelGroup.appendChild(
    elSvg("line", {
      x1: safeNum(xScale.scale(0)),
      y1: safeNum(yScale.scale(0)),
      x2: safeNum(xScale.scale(diagZEnd)),
      y2: safeNum(yScale.scale(diagZEnd * res.pse)),
      stroke: theme.textMuted,
      "stroke-width": 1.1,
      "stroke-dasharray": "4,3"
    })
  );

  // Horizontal Lenth ME & SME threshold lines
  const meColor = highContrast?.isHighContrast ? highContrast.foreground : "#D97706";
  const smeColor = highContrast?.isHighContrast ? (highContrast.bad ?? highContrast.foreground) : "#DC2626";
  for (const [val, lbl, col, dash] of [
    [res.me, `ME = ${formatNum(res.me, 2)}`, meColor, "6,3"],
    [res.sme, `SME = ${formatNum(res.sme, 2)}`, smeColor, "3,2"]
  ] as const) {
    if (!Number.isFinite(val) || val > maxEff) continue;
    const py = yScale.scale(val);
    panelGroup.appendChild(
      elSvg("line", {
        x1: plotRect.x,
        y1: safeNum(py),
        x2: plotRect.x + plotRect.width,
        y2: safeNum(py),
        stroke: col,
        "stroke-width": 1.35,
        "stroke-dasharray": dash
      })
    );
    panelGroup.appendChild(
      elSvg(
        "text",
        {
          x: plotRect.x + 6,
          y: safeNum(py - 4),
          fill: col,
          "font-family": theme.fontFamily,
          "font-size": 8.5,
          "font-weight": "700"
        },
        lbl
      )
    );
  }

  // Dual-encoded markers (circle = inactive, triangle = >ME, diamond = >SME)
  const inactiveColor = highContrast?.isHighContrast ? highContrast.foreground : "#0072B2";
  const labelCandidates: Array<{ id: string; text: string; ax: number; ay: number; color: string; priority: number }> = [];
  let markCount = 0;

  for (const p of res.points) {
    const orig = rowByIdx.get(p.rowIndex ?? -1);
    if (!orig) continue;
    const px = xScale.scale(p.halfNormalQuantile);
    const py = yScale.scale(p.absEffect);
    const col = p.isSignificantSme ? smeColor : p.isSignificantMe ? meColor : inactiveColor;
    let marker: SVGElement;
    if (p.isSignificantSme) {
      marker = elSvg("polygon", {
        points: `${px},${py - 6} ${px + 6},${py} ${px},${py + 6} ${px - 6},${py}`,
        fill: col,
        stroke: theme.panelBackground,
        "stroke-width": 1.2
      });
    } else if (p.isSignificantMe) {
      marker = elSvg("polygon", {
        points: `${px},${py - 5.5} ${px + 5.5},${py + 4.5} ${px - 5.5},${py + 4.5}`,
        fill: col,
        stroke: theme.panelBackground,
        "stroke-width": 1.1
      });
    } else {
      marker = elSvg("circle", {
        cx: safeNum(px),
        cy: safeNum(py),
        r: 4,
        fill: col,
        stroke: theme.panelBackground,
        "stroke-width": 1
      });
    }
    const status = p.isSignificantSme ? "Active (> SME)" : p.isSignificantMe ? "Marginal (> ME)" : "Inactive";
    attachMarkInteractivity(marker, {
      rowIndex: orig.rowIndex,
      ariaLabel: `${p.factor}: effect=${formatNum(p.effect, 2)} (${status})`,
      selectionId: orig.selectionId,
      tooltip: {
        items: [
          { displayName: "Factor", value: p.factor },
          { displayName: "Signed Effect", value: formatRoleValue("y", p.effect, 3) },
          { displayName: "|Effect|", value: formatRoleValue("y", p.absEffect, 3) },
          { displayName: "Half-Normal |z|", value: formatNum(p.halfNormalQuantile, 3) },
          { displayName: "Lenth Verdict", value: status }
        ],
        selectionId: orig.selectionId
      },
      callbacks,
      theme,
      highContrast,
      baseOpacity: 0.94
    });
    panelGroup.appendChild(marker);
    markCount++;

    if (!isCompact && (p.isSignificantMe || p.isSignificantSme || p.rank >= res.m - 5)) {
      labelCandidates.push({
        id: `doe-${p.rank}`,
        text: `${p.factor} (${p.effect >= 0 ? "+" : ""}${formatNum(p.effect, 1)})`,
        ax: px,
        ay: py,
        color: col,
        priority: p.isSignificantSme ? 100 + p.rank : p.isSignificantMe ? 50 + p.rank : p.rank
      });
    }
  }

  let visibleLabelCount = 0;
  if (labelCandidates.length > 0 && spec.repel.enabled) {
    const lf = Math.max(8, Math.min(10, theme.fontSizeLabel - 1));
    const nodes: LabelNodeInput[] = labelCandidates.map((c) => ({
      id: c.id,
      anchorX: c.ax,
      anchorY: c.ay,
      width: estimateTextWidth(c.text, lf),
      height: lf + 4,
      pointRadius: 6,
      priority: c.priority
    }));
    const placed = solveRepelWithMetrics(
      nodes,
      { left: plotRect.x + 4, top: plotRect.y + 4, right: plotRect.x + plotRect.width - 4, bottom: plotRect.y + plotRect.height - 4 },
      { boxPadding: 4, pointPadding: 5, force: 1.1, forcePull: 0.85, maxIter: 400, maxTimeMs: 40, maxOverlaps: 10, minSegmentLength: 5, direction: "both", seed: 84 },
      labelCandidates.map((c) => ({ x: c.ax, y: c.ay, radius: 6 }))
    );
    for (const c of labelCandidates) {
      const pl = placed.labels.find((l) => l.id === c.id);
      if (!pl || !pl.visible) continue;
      if (pl.segment) {
        panelGroup.appendChild(
          elSvg("line", {
            x1: safeNum(pl.segment.x1),
            y1: safeNum(pl.segment.y1),
            x2: safeNum(pl.segment.x2),
            y2: safeNum(pl.segment.y2),
            stroke: c.color,
            "stroke-width": 0.9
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
          "stroke-width": 2.4,
          "font-family": theme.fontFamily,
          "font-size": lf,
          "font-weight": "700",
          "text-anchor": "middle"
        },
        c.text
      );
      txt.style.paintOrder = "stroke fill";
      panelGroup.appendChild(txt);
      visibleLabelCount++;
    }
  }

  panelGroup.appendChild(
    elSvg(
      "text",
      {
        class: "ggbi-doe-kpi",
        x: plotRect.x + 2,
        y: panelRect.y + 12,
        fill: theme.textPrimary,
        "font-family": theme.fontFamily,
        "font-size": isCompact ? 8.5 : 10,
        "font-weight": "700"
      },
      `Lenth (α=${alpha}) · PSE=${formatNum(res.pse, 2)} · ME=${formatNum(res.me, 2)} · SME=${formatNum(res.sme, 2)} · Active=${res.significantMeCount}/${res.m}`
    )
  );

  drawCustomReferenceLines(
    panelGroup,
    plotRect,
    theme,
    spec.styling,
    { xScale: (v) => xScale.scale(v), yScale: (v) => yScale.scale(v) },
    highContrast
  );
  return { renderMode: "svg", markCount, visibleLabelCount };
}

function renderRsmContour<TSelectionId>(
  ctx: PanelRenderContext<TSelectionId>
): PanelRenderResult {
  const { panelGroup, panelRect, rows, spec, theme, columnLabels, highContrast, callbacks } = ctx;
  const isCompact = panelRect.width < 300 || panelRect.height < 200;

  const inputs: RsmPointInput[] = [];
  const rowByIdx = new Map<number, GGDataRow<TSelectionId>>();
  for (let i = 0; i < rows.length; i++) {
    const r = rows[i];
    const x1 = typeof r.x === "number" ? r.x : Number(String(r.x ?? "").trim());
    const x2 = r.y2;
    const y = r.y;
    if (!Number.isFinite(x1) || typeof x2 !== "number" || !Number.isFinite(x2) || typeof y !== "number" || !Number.isFinite(y)) {
      continue;
    }
    inputs.push({ x1, x2, y, runType: r.color !== null && r.color !== undefined ? String(r.color) : null, label: r.label ?? null, rowIndex: i });
    rowByIdx.set(i, r);
  }

  if (inputs.length < 6) {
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
        "RSM Contour requires ≥6 rows: X1 (X), Response (Y), X2 (Y2)."
      )
    );
    return { renderMode: "svg", markCount: 0, visibleLabelCount: 0 };
  }

  const res = computeRsmContour(inputs, { gridSize: 28, numLevels: 8 });
  const topPad = isCompact ? 16 : 22;
  const cbarW = isCompact ? 10 : 14;
  const plotRect = {
    x: panelRect.x,
    y: panelRect.y + topPad,
    width: Math.max(60, panelRect.width - cbarW - 36),
    height: Math.max(50, panelRect.height - topPad)
  };
  const xScale = createLinearScale(res.x1Domain, [plotRect.x, plotRect.x + plotRect.width]);
  const yScale = createLinearScale(res.x2Domain, [plotRect.y + plotRect.height, plotRect.y]);

  const gRows = res.zGrid.length;
  const gCols = res.zGrid[0]?.length ?? 0;
  const cellW = plotRect.width / Math.max(1, gCols);
  const cellH = plotRect.height / Math.max(1, gRows);
  const span = Math.max(1e-9, res.zMax - res.zMin);

  // Draw axes first so opaque .ggbi-panel-bg sits behind filled contour cells
  drawAxesAndGrid(panelGroup, plotRect, theme, {
    xTicks: buildNumericTicks(xScale, plotRect.width, 1),
    yTicks: buildNumericTicks(yScale, plotRect.height, 1),
    xTitle: columnLabels.x ?? "Factor X1",
    yTitle: columnLabels.y2 ?? "Factor X2",
    showXGrid: false,
    showYGrid: false
  });

  const gridG = elSvg("g", { class: "ggbi-rsm-grid" });
  for (let ri = 0; ri < gRows; ri++) {
    for (let ci = 0; ci < gCols; ci++) {
      const z = res.zGrid[ri][ci];
      const t = Math.max(0, Math.min(1, (z - res.zMin) / span));
      const band = Math.round(t * 10) / 10;
      const fill = highContrast?.isHighContrast
        ? (t > 0.5 ? highContrast.foreground : highContrast.background)
        : getContinuousColor(spec.palette === "okabe_ito" ? "viridis" : spec.palette, band);
      gridG.appendChild(
        elSvg("rect", {
          x: safeNum(plotRect.x + ci * cellW),
          y: safeNum(plotRect.y + (gRows - 1 - ri) * cellH),
          width: safeNum(cellW + 0.6),
          height: safeNum(cellH + 0.6),
          fill,
          opacity: 0.94
        })
      );
    }
  }
  panelGroup.appendChild(gridG);

  // Design points overlay
  let markCount = 0;
  for (const p of res.points) {
    const orig = rowByIdx.get(p.rowIndex ?? -1);
    if (!orig) continue;
    const dot = elSvg("circle", {
      cx: safeNum(xScale.scale(p.x1)),
      cy: safeNum(yScale.scale(p.x2)),
      r: 3.8,
      fill: "#FFFFFF",
      stroke: "#0F172A",
      "stroke-width": 1.3
    });
    attachMarkInteractivity(dot, {
      rowIndex: orig.rowIndex,
      ariaLabel: `X1=${formatNum(p.x1, 1)}, X2=${formatNum(p.x2, 1)}, Y=${formatNum(p.y, 2)}`,
      selectionId: orig.selectionId,
      tooltip: {
        items: [
          { displayName: columnLabels.x ?? "X1", value: formatNum(p.x1, 2) },
          { displayName: columnLabels.y2 ?? "X2", value: formatNum(p.x2, 2) },
          { displayName: "Observed Y", value: formatRoleValue("y", p.y, 3) },
          { displayName: "Predicted Ŷ", value: formatRoleValue("y", p.yHat, 3) },
          { displayName: "Residual", value: formatNum(p.residual, 3) }
        ],
        selectionId: orig.selectionId
      },
      callbacks,
      theme,
      highContrast,
      baseOpacity: 0.95
    });
    panelGroup.appendChild(dot);
    markCount++;
  }

  // Stationary / optimum star marker
  if (
    res.stationaryPoint &&
    res.stationaryPoint.x1 >= res.x1Domain[0] &&
    res.stationaryPoint.x1 <= res.x1Domain[1] &&
    res.stationaryPoint.x2 >= res.x2Domain[0] &&
    res.stationaryPoint.x2 <= res.x2Domain[1]
  ) {
    const sx = xScale.scale(res.stationaryPoint.x1);
    const sy = yScale.scale(res.stationaryPoint.x2);
    panelGroup.appendChild(
      elSvg("polygon", {
        points: `${sx},${sy - 8} ${sx + 8},${sy} ${sx},${sy + 8} ${sx - 8},${sy}`,
        fill: "#FACC15",
        stroke: "#0F172A",
        "stroke-width": 1.6
      })
    );
    const optLabel = elSvg(
      "text",
      {
        class: "ggbi-rsm-opt-label",
        x: safeNum(sx + 10),
        y: safeNum(sy + 4),
        fill: "#0F172A",
        stroke: "#FFFFFF",
        "stroke-width": 3,
        "font-family": theme.fontFamily,
        "font-size": 9.5,
        "font-weight": "700"
      },
      `${res.stationaryType.toUpperCase()} (${formatNum(res.stationaryPoint.y, 1)})`
    );
    optLabel.style.paintOrder = "stroke fill";
    panelGroup.appendChild(optLabel);
  }

  // Discrete colorbar
  const cbX = plotRect.x + plotRect.width + 10;
  for (let b = 0; b < 20; b++) {
    const t = 1 - b / 19;
    panelGroup.appendChild(
      elSvg("rect", {
        x: cbX,
        y: plotRect.y + (plotRect.height * b) / 20,
        width: cbarW,
        height: plotRect.height / 20 + 0.5,
        fill: highContrast?.isHighContrast
          ? highContrast.foreground
          : getContinuousColor(spec.palette === "okabe_ito" ? "viridis" : spec.palette, t)
      })
    );
  }
  panelGroup.appendChild(elSvg("text", { x: cbX + cbarW + 4, y: plotRect.y + 10, fill: theme.textSecondary, "font-family": theme.fontFamily, "font-size": 9, "font-weight": "600" }, formatNum(res.zMax, 1)));
  panelGroup.appendChild(elSvg("text", { x: cbX + cbarW + 4, y: plotRect.y + plotRect.height - 2, fill: theme.textSecondary, "font-family": theme.fontFamily, "font-size": 9, "font-weight": "600" }, formatNum(res.zMin, 1)));

  panelGroup.appendChild(
    elSvg(
      "text",
      {
        class: "ggbi-rsm-kpi",
        x: plotRect.x + 2,
        y: panelRect.y + 12,
        fill: theme.textPrimary,
        "font-family": theme.fontFamily,
        "font-size": isCompact ? 8.5 : 10,
        "font-weight": "700"
      },
      `RSM Quadratic · R²=${formatNum(res.rSquared, 3)} · RMSE=${formatNum(res.rmse, 2)} · ${res.stationaryType.toUpperCase()}${res.stationaryPoint ? ` at (${formatNum(res.stationaryPoint.x1, 1)}, ${formatNum(res.stationaryPoint.x2, 1)})` : ""}`
    )
  );

  drawCustomReferenceLines(
    panelGroup,
    plotRect,
    theme,
    spec.styling,
    { xScale: (v) => xScale.scale(v), yScale: (v) => yScale.scale(v) },
    highContrast
  );
  return { renderMode: "svg", markCount, visibleLabelCount: res.stationaryPoint ? 1 : 0 };
}

export function renderDoeEffectsRsm<TSelectionId>(
  ctx: PanelRenderContext<TSelectionId>
): PanelRenderResult {
  const mode = ctx.spec.engV9?.doeMode ?? "half_normal";
  if (mode === "rsm_contour") {
    return renderRsmContour(ctx);
  }
  return renderDoeHalfNormal(ctx);
}
