import {
  DEFAULT_GG_QUALITY_V4_CONFIG,
  createBandScale,
  createLinearScale,
  type GGPanelRect
} from "@ggbi/core";
import { computeCrossedGageRR, getSubgroupConstants, type GageMeasurement } from "@ggbi/spc";
import {
  buildLinePath,
  buildNumericTicks,
  drawAxesAndGrid,
  elSvg,
  extentOf,
  formatNum,
  getHighContrastSeriesColor,
  safeNum,
  truncateLabel
} from "./svgHelpers";
import type { PanelRenderContext, PanelRenderResult } from "./types";

const OP_DASHES: readonly string[] = ["", "5,3", "2,2", "8,2,2,2"];

export function renderGageRrAnova<TSelectionId>(
  ctx: PanelRenderContext<TSelectionId>
): PanelRenderResult {
  const { panelGroup, panelRect, rows, spec, theme, highContrast } = ctx;
  const q4 = spec.qualityV4 ?? DEFAULT_GG_QUALITY_V4_CONFIG;
  const alphaInt =
    Number.isFinite(q4.gageRrAlphaInt) && q4.gageRrAlphaInt > 0 && q4.gageRrAlphaInt < 1
      ? q4.gageRrAlphaInt
      : 0.25;
  const tolerance =
    q4.gageRrTolerance !== null && Number.isFinite(q4.gageRrTolerance) && q4.gageRrTolerance > 0
      ? q4.gageRrTolerance
      : undefined;
  const isCompact = panelRect.width < 360 || panelRect.height < 210;

  const records: GageMeasurement[] = [];
  for (const row of rows) {
    const partRaw = row.label !== null && row.label !== undefined && String(row.label).trim() !== ""
      ? String(row.label).trim()
      : row.x !== null && row.x !== undefined && String(row.x).trim() !== ""
        ? String(row.x).trim()
        : "";
    const opRaw = row.color !== null && row.color !== undefined && String(row.color).trim() !== ""
      ? String(row.color).trim()
      : "";
    const val = typeof row.y === "number" && Number.isFinite(row.y) ? row.y : null;
    if (!partRaw || !opRaw || val === null) {
      continue;
    }
    records.push({ part: partRaw, operator: opRaw, value: val });
  }

  let res;
  try {
    res = computeCrossedGageRR(records, alphaInt, tolerance);
  } catch (err) {
    drawAxesAndGrid(panelGroup, panelRect, theme, { xTitle: "Part", yTitle: "Measurement" });
    panelGroup.appendChild(
      elSvg(
        "text",
        {
          class: "ggbi-empty-state",
          x: panelRect.x + panelRect.width * 0.5,
          y: panelRect.y + panelRect.height * 0.5,
          fill: theme.textMuted,
          "font-family": theme.fontFamily,
          "font-size": isCompact ? 8 : theme.fontSizeLabel,
          "text-anchor": "middle"
        },
        truncateLabel(
          err instanceof Error ? err.message : "Bind Part (Label/X), Operator (Color), Value (Y)",
          isCompact ? 38 : 70
        )
      )
    );
    return { renderMode: "svg", markCount: 0, visibleLabelCount: 0 };
  }

  const hc = highContrast?.isHighContrast;
  const verdict = res.metrics.aiagVerdict;
  const verdictIcon = verdict === "ACCEPTABLE" ? "✓" : verdict === "MARGINAL" ? "▲" : "✕";
  const verdictColor = hc
    ? highContrast.foreground
    : verdict === "ACCEPTABLE"
      ? "#047857"
      : verdict === "MARGINAL"
        ? "#B45309"
        : "#B91C1C";
  const verdictBg = hc
    ? highContrast.background
    : verdict === "ACCEPTABLE"
      ? "#ECFDF5"
      : verdict === "MARGINAL"
        ? "#FFFBEB"
        : "#FEF2F2";

  // Header verdict badge bar
  const badgeH = isCompact ? 16 : 20;
  const badgeText = isCompact
    ? `${verdictIcon} ${verdict} | ndc=${res.metrics.ndc} | %SV=${formatNum(res.metrics.pctStudyVarGrr, 1)}%`
    : `${verdictIcon} ${verdict}  |  ndc = ${res.metrics.ndc}  |  %SV = ${formatNum(res.metrics.pctStudyVarGrr, 1)}%  |  ${res.anova.pooledInteraction ? "Pooled" : "Unpooled"} (p=${formatNum(res.anova.pInteraction, 3)})`;

  panelGroup.appendChild(
    elSvg("rect", {
      class: "ggbi-grr-verdict-badge",
      x: panelRect.x,
      y: panelRect.y,
      width: panelRect.width,
      height: badgeH,
      rx: 3,
      fill: verdictBg,
      stroke: verdictColor,
      "stroke-width": 1.2
    })
  );
  panelGroup.appendChild(
    elSvg(
      "text",
      {
        class: "ggbi-grr-verdict-text",
        x: panelRect.x + panelRect.width * 0.5,
        y: panelRect.y + badgeH * 0.5 + (isCompact ? 2.6 : 3.2),
        fill: verdictColor,
        "font-family": theme.fontFamily,
        "font-size": isCompact ? 7.2 : 9.2,
        "font-weight": "700",
        "text-anchor": "middle"
      },
      truncateLabel(badgeText, isCompact ? 42 : 84)
    )
  );

  // 6-pack grid geometry
  const topOffset = badgeH + (isCompact ? 14 : 18);
  const availH = Math.max(60, panelRect.height - topOffset);
  const cols = panelRect.width >= 360 ? 3 : 2;
  const gridRows = cols === 3 ? 2 : 3;
  const gapX = isCompact ? 22 : 34;
  const gapY = isCompact ? 18 : 26;
  const cellW = Math.max(30, (panelRect.width - gapX * (cols - 1)) / cols);
  const cellH = Math.max(22, (availH - gapY * (gridRows - 1)) / gridRows);

  const subRect = (idx: number): GGPanelRect => {
    const col = idx % cols;
    const row = Math.floor(idx / cols);
    return {
      x: panelRect.x + col * (cellW + gapX),
      y: panelRect.y + topOffset + row * (cellH + gapY),
      width: cellW,
      height: cellH
    };
  };

  const parts = Array.from(new Set(records.map((r) => r.part))).sort();
  const operators = Array.from(new Set(records.map((r) => r.operator))).sort();
  const subTitleSize = isCompact ? 6.8 : 8.5;
  let markCount = 0;

  const drawSubTitle = (rect: GGPanelRect, title: string): void => {
    panelGroup.appendChild(
      elSvg(
        "text",
        {
          class: "ggbi-grr-subpanel-title",
          x: rect.x + rect.width * 0.5,
          y: rect.y - 3,
          fill: theme.textPrimary,
          "font-family": theme.fontFamily,
          "font-size": subTitleSize,
          "font-weight": "700",
          "text-anchor": "middle"
        },
        title
      )
    );
  };

  const cellKey = (op: string, part: string): string => `${op}||${part}`;
  const cellStats = new Map<string, { mean: number; range: number; vals: number[] }>();
  for (const op of operators) {
    for (const part of parts) {
      const vals = records.filter((r) => r.operator === op && r.part === part).map((r) => r.value);
      const mean = vals.reduce((a, b) => a + b, 0) / Math.max(1, vals.length);
      const range = vals.length > 0 ? Math.max(...vals) - Math.min(...vals) : 0;
      cellStats.set(cellKey(op, part), { mean, range, vals });
    }
  }

  const grandMean = records.reduce((s, r) => s + r.value, 0) / records.length;
  const allRanges = Array.from(cellStats.values()).map((c) => c.range);
  const allMeans = Array.from(cellStats.values()).map((c) => c.mean);
  const rBar = allRanges.reduce((a, b) => a + b, 0) / Math.max(1, allRanges.length);
  const sgConst = getSubgroupConstants(res.design.replicates);
  const uclR = sgConst.D4 * rBar;
  const uclX = grandMean + sgConst.A2 * rBar;
  const lclX = grandMean - sgConst.A2 * rBar;

  const opColor = (i: number): string =>
    hc
      ? (i % 2 === 0 ? highContrast.foreground : (highContrast.hyperlink ?? highContrast.foreground))
      : getHighContrastSeriesColor(spec.palette, i, Math.max(operators.length, 2), theme.isDark);
  const pickPartTicks = (allParts: readonly string[]): string[] => {
    const maxTicks = isCompact ? 5 : 12;
    if (allParts.length <= maxTicks) {
      return [...allParts];
    }
    const stride = Math.ceil(allParts.length / maxTicks);
    return allParts.filter((_, idx) => idx % stride === 0 || idx === allParts.length - 1);
  };
  const alarmColor = hc ? (highContrast.bad ?? highContrast.foreground) : "#B91C1C";
  const limitColor = hc ? (highContrast.hyperlink ?? highContrast.foreground) : "#B91C1C";

  // --- PANEL 1: % Components of Variation ---
  {
    const r = subRect(0);
    const vc = res.varianceComponents;
    const totalVar = Math.max(vc.totalVariation, 1e-12);
    const sdTotal = Math.max(res.metrics.sdTotal, 1e-12);
    const cats = ["G&R", "Repeat", "Reprod", "Part"];
    const pctContrib = [
      (vc.totalGageRR / totalVar) * 100,
      (vc.repeatability / totalVar) * 100,
      (vc.reproducibility / totalVar) * 100,
      (vc.partToPart / totalVar) * 100
    ];
    const pctSv = [
      (res.metrics.sdGageRR / sdTotal) * 100,
      (res.metrics.sdRepeatability / sdTotal) * 100,
      (res.metrics.sdReproducibility / sdTotal) * 100,
      (res.metrics.sdPart / sdTotal) * 100
    ];
    const pctTol = tolerance
      ? [
          ((6 * res.metrics.sdGageRR) / tolerance) * 100,
          ((6 * res.metrics.sdRepeatability) / tolerance) * 100,
          ((6 * res.metrics.sdReproducibility) / tolerance) * 100,
          ((6 * res.metrics.sdPart) / tolerance) * 100
        ]
      : null;

    const maxPct = Math.max(100, ...(pctTol ?? []), ...pctSv);
    const xB = createBandScale(cats, [r.x, r.x + r.width], 0.22, 0.1);
    const yB = createLinearScale([0, maxPct], [r.y + r.height, r.y]);
    drawAxesAndGrid(panelGroup, r, theme, {
      xTicks: cats.map((c) => ({ pos: xB.center(c), label: c })),
      yTicks: buildNumericTicks(yB, r.height, 0),
      showXGrid: false
    });
    drawSubTitle(r, "1. % Components of Variation");

    const nSeries = pctTol ? 3 : 2;
    const subW = Math.max(2, (xB.bandwidth() - 2) / nSeries);
    const seriesColors = [
      opColor(0),
      opColor(1),
      hc ? highContrast.foreground : "#0F766E"
    ];
    const baseY = yB.scale(0);

    cats.forEach((cat, ci) => {
      const startX = xB.scale(cat);
      const vals = pctTol ? [pctContrib[ci], pctSv[ci], pctTol[ci]] : [pctContrib[ci], pctSv[ci]];
      vals.forEach((v, si) => {
        const y = yB.scale(Math.min(maxPct, Math.max(0, v)));
        panelGroup.appendChild(
          elSvg("rect", {
            class: "ggbi-grr-var-bar",
            x: safeNum(startX + si * subW),
            y: safeNum(y),
            width: Math.max(1, subW - 0.8),
            height: Math.max(0, baseY - y),
            fill: seriesColors[si],
            "fill-opacity": hc ? (0.25 + si * 0.3) : 0.85,
            stroke: hc ? highContrast.foreground : "none",
            "stroke-width": hc ? 0.8 : 0
          })
        );
        markCount++;
      });
    });
  }

  // --- PANEL 2: R Chart by Operator ---
  {
    const r = subRect(1);
    const yMax = Math.max(uclR * 1.15, ...allRanges, 1e-6);
    const xR = createLinearScale([0, Math.max(1, operators.length * parts.length - 1)], [r.x, r.x + r.width]);
    const yR = createLinearScale([0, yMax], [r.y + r.height, r.y]);
    drawAxesAndGrid(panelGroup, r, theme, {
      xTicks: [],
      yTicks: buildNumericTicks(yR, r.height, 2),
      showXGrid: false
    });
    drawSubTitle(r, "2. R Chart by Operator");

    panelGroup.appendChild(
      elSvg("line", { x1: r.x, y1: yR.scale(rBar), x2: r.x + r.width, y2: yR.scale(rBar), stroke: theme.textSecondary, "stroke-width": 1 })
    );
    panelGroup.appendChild(
      elSvg("line", { x1: r.x, y1: yR.scale(uclR), x2: r.x + r.width, y2: yR.scale(uclR), stroke: limitColor, "stroke-width": 1.1, "stroke-dasharray": "4,3" })
    );

    let gIdx = 0;
    operators.forEach((op, oi) => {
      const pts: Array<{ x: number; y: number; ooc: boolean }> = [];
      parts.forEach((part) => {
        const val = cellStats.get(cellKey(op, part))!.range;
        pts.push({ x: xR.scale(gIdx), y: yR.scale(val), ooc: val > uclR });
        gIdx++;
      });
      panelGroup.appendChild(
        elSvg("path", { d: buildLinePath(pts), fill: "none", stroke: opColor(oi), "stroke-width": 1.3 })
      );
      pts.forEach((pt) => {
        panelGroup.appendChild(
          pt.ooc
            ? elSvg("polygon", {
                points: `${pt.x},${pt.y - 3.5} ${pt.x + 3.5},${pt.y} ${pt.x},${pt.y + 3.5} ${pt.x - 3.5},${pt.y}`,
                fill: alarmColor
              })
            : elSvg("circle", { cx: pt.x, cy: pt.y, r: isCompact ? 1.8 : 2.3, fill: opColor(oi) })
        );
        markCount++;
      });
    });
  }

  // --- PANEL 3: Xbar Chart by Operator ---
  {
    const r = subRect(2);
    const yDom = extentOf([...allMeans, uclX, lclX], 0.1);
    const xM = createLinearScale([0, Math.max(1, operators.length * parts.length - 1)], [r.x, r.x + r.width]);
    const yM = createLinearScale(yDom, [r.y + r.height, r.y]);
    drawAxesAndGrid(panelGroup, r, theme, {
      xTicks: [],
      yTicks: buildNumericTicks(yM, r.height, 2),
      showXGrid: false
    });
    drawSubTitle(r, "3. X̄ Chart by Operator");

    panelGroup.appendChild(
      elSvg("line", { x1: r.x, y1: yM.scale(grandMean), x2: r.x + r.width, y2: yM.scale(grandMean), stroke: theme.textSecondary, "stroke-width": 1 })
    );
    [uclX, lclX].forEach((lim) => {
      panelGroup.appendChild(
        elSvg("line", { x1: r.x, y1: yM.scale(lim), x2: r.x + r.width, y2: yM.scale(lim), stroke: limitColor, "stroke-width": 1.1, "stroke-dasharray": "4,3" })
      );
    });

    let gIdx = 0;
    operators.forEach((op, oi) => {
      const pts: Array<{ x: number; y: number; ooc: boolean }> = [];
      parts.forEach((part) => {
        const val = cellStats.get(cellKey(op, part))!.mean;
        pts.push({ x: xM.scale(gIdx), y: yM.scale(val), ooc: val > uclX || val < lclX });
        gIdx++;
      });
      panelGroup.appendChild(
        elSvg("path", { d: buildLinePath(pts), fill: "none", stroke: opColor(oi), "stroke-width": 1.3 })
      );
      pts.forEach((pt) => {
        panelGroup.appendChild(
          pt.ooc
            ? elSvg("polygon", {
                points: `${pt.x},${pt.y - 3.2} ${pt.x + 3.2},${pt.y} ${pt.x},${pt.y + 3.2} ${pt.x - 3.2},${pt.y}`,
                fill: alarmColor
              })
            : elSvg("circle", { cx: pt.x, cy: pt.y, r: isCompact ? 1.8 : 2.3, fill: opColor(oi) })
        );
        markCount++;
      });
    });
  }

  const allVals = records.map((rec) => rec.value);
  const valDom = extentOf(allVals, 0.08);

  // --- PANEL 4: Measurement by Part ---
  {
    const r = subRect(3);
    const xP = createBandScale(parts, [r.x, r.x + r.width], 0.2, 0.1);
    const yP = createLinearScale(valDom, [r.y + r.height, r.y]);
    drawAxesAndGrid(panelGroup, r, theme, {
      xTicks: pickPartTicks(parts).map((p) => ({ pos: xP.center(p), label: truncateLabel(p, 4) })),
      yTicks: buildNumericTicks(yP, r.height, 2),
      showXGrid: false
    });
    drawSubTitle(r, "4. By Part");

    const meanLine = parts.map((p) => {
      const vals = records.filter((rec) => rec.part === p).map((rec) => rec.value);
      const m = vals.reduce((a, b) => a + b, 0) / vals.length;
      vals.forEach((v) => {
        panelGroup.appendChild(
          elSvg("circle", { cx: xP.center(p), cy: yP.scale(v), r: isCompact ? 1.4 : 2.0, fill: theme.textMuted, opacity: 0.7 })
        );
        markCount++;
      });
      return { x: xP.center(p), y: yP.scale(m) };
    });
    panelGroup.appendChild(
      elSvg("path", { d: buildLinePath(meanLine), fill: "none", stroke: opColor(0), "stroke-width": 1.6 })
    );
  }

  // --- PANEL 5: Measurement by Operator ---
  {
    const r = subRect(4);
    const xO = createBandScale(operators, [r.x, r.x + r.width], 0.25, 0.15);
    const yO = createLinearScale(valDom, [r.y + r.height, r.y]);
    drawAxesAndGrid(panelGroup, r, theme, {
      xTicks: operators.map((o) => ({ pos: xO.center(o), label: truncateLabel(o, 6) })),
      yTicks: buildNumericTicks(yO, r.height, 2),
      showXGrid: false
    });
    drawSubTitle(r, "5. By Operator");

    const opLine = operators.map((op, oi) => {
      const vals = records.filter((rec) => rec.operator === op).map((rec) => rec.value);
      const m = vals.reduce((a, b) => a + b, 0) / vals.length;
      vals.forEach((v) => {
        panelGroup.appendChild(
          elSvg("circle", { cx: xO.center(op), cy: yO.scale(v), r: isCompact ? 1.4 : 2.0, fill: opColor(oi), opacity: 0.65 })
        );
        markCount++;
      });
      return { x: xO.center(op), y: yO.scale(m) };
    });
    panelGroup.appendChild(
      elSvg("path", { d: buildLinePath(opLine), fill: "none", stroke: hc ? highContrast.foreground : "#0F172A", "stroke-width": 1.6 })
    );
  }

  // --- PANEL 6: Part × Operator Interaction ---
  {
    const r = subRect(5);
    const xI = createBandScale(parts, [r.x, r.x + r.width], 0.2, 0.1);
    const yI = createLinearScale(extentOf(allMeans, 0.1), [r.y + r.height, r.y]);
    drawAxesAndGrid(panelGroup, r, theme, {
      xTicks: pickPartTicks(parts).map((p) => ({ pos: xI.center(p), label: truncateLabel(p, 4) })),
      yTicks: buildNumericTicks(yI, r.height, 2),
      showXGrid: false
    });
    drawSubTitle(r, "6. Part × Operator Interaction");

    operators.forEach((op, oi) => {
      const pts = parts.map((p) => ({
        x: xI.center(p),
        y: yI.scale(cellStats.get(cellKey(op, p))!.mean)
      }));
      panelGroup.appendChild(
        elSvg("path", {
          class: "ggbi-grr-interaction-line",
          d: buildLinePath(pts),
          fill: "none",
          stroke: opColor(oi),
          "stroke-width": 1.6,
          "stroke-dasharray": OP_DASHES[oi % OP_DASHES.length] || undefined
        })
      );
      pts.forEach((pt) => {
        panelGroup.appendChild(
          elSvg("circle", { cx: pt.x, cy: pt.y, r: isCompact ? 1.8 : 2.5, fill: opColor(oi) })
        );
        markCount++;
      });
    });
  }

  return { renderMode: "svg", markCount, visibleLabelCount: 0 };
}
