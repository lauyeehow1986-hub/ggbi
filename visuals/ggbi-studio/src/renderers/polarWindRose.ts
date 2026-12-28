import { DEFAULT_GG_RELIABILITY_V5_CONFIG, type GGDataRow } from "@ggbi/core";
import { computePolarRose, type PolarRoseSample } from "@ggbi/reliability";
import {
  attachMarkInteractivity,
  buildColorScaleFn,
  buildRowTooltip,
  elSvg,
  formatNum,
  formatPEquation,
  safeNum,
  toNumericX,
  truncateLabel
} from "./svgHelpers";
import type { PanelRenderContext, PanelRenderResult } from "./types";

function compassToRad(angleDeg: number): number {
  return ((angleDeg - 90) * Math.PI) / 180;
}

function buildWedgePath(
  cx: number,
  cy: number,
  rInner: number,
  rOuter: number,
  startDeg: number,
  endDeg: number
): string {
  const sweepDeg = endDeg - startDeg;
  if (!Number.isFinite(rInner) || !Number.isFinite(rOuter) || rOuter <= rInner || sweepDeg <= 0) {
    return "";
  }
  const safeSweep = Math.min(359.8, sweepDeg);
  const sRad = compassToRad(startDeg);
  const eRad = compassToRad(startDeg + safeSweep);
  const largeArc = safeSweep > 180 ? 1 : 0;

  const ox1 = safeNum(cx + rOuter * Math.cos(sRad));
  const oy1 = safeNum(cy + rOuter * Math.sin(sRad));
  const ox2 = safeNum(cx + rOuter * Math.cos(eRad));
  const oy2 = safeNum(cy + rOuter * Math.sin(eRad));

  if (rInner <= 0.5) {
    return [
      `M${cx.toFixed(2)},${cy.toFixed(2)}`,
      `L${ox1.toFixed(2)},${oy1.toFixed(2)}`,
      `A${rOuter.toFixed(2)},${rOuter.toFixed(2)} 0 ${largeArc} 1 ${ox2.toFixed(2)},${oy2.toFixed(2)}`,
      "Z"
    ].join(" ");
  }

  const ix1 = safeNum(cx + rInner * Math.cos(sRad));
  const iy1 = safeNum(cy + rInner * Math.sin(sRad));
  const ix2 = safeNum(cx + rInner * Math.cos(eRad));
  const iy2 = safeNum(cy + rInner * Math.sin(eRad));

  return [
    `M${ox1.toFixed(2)},${oy1.toFixed(2)}`,
    `A${rOuter.toFixed(2)},${rOuter.toFixed(2)} 0 ${largeArc} 1 ${ox2.toFixed(2)},${oy2.toFixed(2)}`,
    `L${ix2.toFixed(2)},${iy2.toFixed(2)}`,
    `A${rInner.toFixed(2)},${rInner.toFixed(2)} 0 ${largeArc} 0 ${ix1.toFixed(2)},${iy1.toFixed(2)}`,
    "Z"
  ].join(" ");
}

export function renderPolarWindRose<TSelectionId>(
  ctx: PanelRenderContext<TSelectionId>
): PanelRenderResult {
  const { defs, panelGroup, panelRect, rows, spec, theme, columnLabels, highContrast, callbacks, clipId } = ctx;
  const relCfg = spec.reliabilityV5 ?? DEFAULT_GG_RELIABILITY_V5_CONFIG;
  const numBins = Number.isFinite(relCfg.polarBins)
    ? Math.max(4, Math.min(72, Math.round(relCfg.polarBins)))
    : 12;
  const isCompact = panelRect.width < 320 || panelRect.height < 180;

  const pad = isCompact ? 22 : 34;
  const outerR = Math.max(18, safeNum(Math.min(panelRect.width, panelRect.height) * 0.5 - pad, 40));
  const cx = safeNum(panelRect.x + panelRect.width * 0.5);
  const cy = safeNum(panelRect.y + panelRect.height * 0.5);
  const hc = highContrast?.isHighContrast;

  // Draw base polar frame regardless of data presence
  const gridGroup = elSvg("g", { class: "ggbi-polar-grid" });
  const rings = isCompact ? [0.5, 1] : [0.25, 0.5, 0.75, 1];
  for (const frac of rings) {
    gridGroup.appendChild(
      elSvg("circle", {
        class: "ggbi-polar-ring",
        cx,
        cy,
        r: safeNum(outerR * frac),
        fill: frac === 1 ? theme.panelBackground : "none",
        stroke: hc ? (highContrast.foregroundNeutralSecondary ?? highContrast.foreground) : theme.gridMajor,
        "stroke-width": frac === 1 ? 1.2 : 0.8,
        "stroke-dasharray": frac === 1 ? undefined : "3,3"
      })
    );
  }

  // Cardinal and intercardinal spokes
  const spokeAngles = isCompact ? [0, 90, 180, 270] : [0, 45, 90, 135, 180, 225, 270, 315];
  for (const deg of spokeAngles) {
    const rad = compassToRad(deg);
    gridGroup.appendChild(
      elSvg("line", {
        class: "ggbi-polar-spoke",
        x1: cx,
        y1: cy,
        x2: safeNum(cx + outerR * Math.cos(rad)),
        y2: safeNum(cy + outerR * Math.sin(rad)),
        stroke: hc ? (highContrast.foregroundNeutralSecondary ?? highContrast.foreground) : theme.gridMajor,
        "stroke-width": deg % 90 === 0 ? 0.9 : 0.55,
        opacity: deg % 90 === 0 ? 0.8 : 0.45
      })
    );
  }

  // Cardinal labels: N 0°, E 90°, S 180°, W 270°
  const cardinals: Array<{ deg: number; label: string; anchor: string; dx: number; dy: number }> = [
    { deg: 0, label: "N 0°", anchor: "middle", dx: 0, dy: -6 },
    { deg: 90, label: "E 90°", anchor: "start", dx: 6, dy: 3.5 },
    { deg: 180, label: "S 180°", anchor: "middle", dx: 0, dy: isCompact ? 11 : 13 },
    { deg: 270, label: "W 270°", anchor: "end", dx: -6, dy: 3.5 }
  ];
  for (const c of cardinals) {
    const rad = compassToRad(c.deg);
    gridGroup.appendChild(
      elSvg(
        "text",
        {
          class: "ggbi-polar-cardinal",
          x: safeNum(cx + outerR * Math.cos(rad) + c.dx),
          y: safeNum(cy + outerR * Math.sin(rad) + c.dy),
          fill: theme.textPrimary,
          "font-family": theme.fontFamily,
          "font-size": isCompact ? 8.5 : 10,
          "font-weight": "600",
          "text-anchor": c.anchor
        },
        c.label
      )
    );
  }

  panelGroup.appendChild(gridGroup);

  const samples: PolarRoseSample[] = [];
  const repRowByBinGroup = new Map<string, GGDataRow<TSelectionId>>();
  const binWidthDeg = 360 / numBins;

  for (let i = 0; i < rows.length; i++) {
    const row = rows[i];
    const angle = toNumericX(row.x);
    if (angle === null || !Number.isFinite(angle)) {
      continue;
    }
    const rawVal = row.y;
    let weight = 1;
    if (typeof rawVal === "number" && Number.isFinite(rawVal)) {
      if (rawVal <= 0) continue;
      weight = rawVal;
    }
    const group =
      row.color !== null && row.color !== undefined && String(row.color).trim() !== ""
        ? String(row.color).trim()
        : undefined;
    samples.push({ angleDeg: angle, value: weight, ...(group !== undefined ? { group } : {}) });

    const normDeg = ((angle % 360) + 360) % 360;
    const binIdx = Math.min(numBins - 1, Math.floor(normDeg / binWidthDeg));
    const key = `${binIdx}::${group ?? "default"}`;
    if (!repRowByBinGroup.has(key)) {
      repRowByBinGroup.set(key, row);
    }
  }

  if (samples.length === 0) {
    panelGroup.appendChild(
      elSvg(
        "text",
        {
          class: "ggbi-empty-state",
          x: cx,
          y: safeNum(cy + 4),
          fill: theme.textMuted,
          "font-family": theme.fontFamily,
          "font-size": isCompact ? 8.5 : theme.fontSizeLabel,
          "text-anchor": "middle"
        },
        "Bind Angle 0–360° (X), optional Magnitude (Y)"
      )
    );
    return { renderMode: "svg", markCount: 0, visibleLabelCount: 0 };
  }

  const rose = computePolarRose(samples, { numBins });
  if (rose.totalCount === 0 || rose.maxBinTotal <= 0) {
    panelGroup.appendChild(
      elSvg(
        "text",
        {
          class: "ggbi-empty-state",
          x: cx,
          y: safeNum(cy + 4),
          fill: theme.textMuted,
          "font-family": theme.fontFamily,
          "font-size": isCompact ? 8.5 : theme.fontSizeLabel,
          "text-anchor": "middle"
        },
        "No positive directional samples"
      )
    );
    return { renderMode: "svg", markCount: 0, visibleLabelCount: 0 };
  }

  // Ring numeric scale labels along NE (45°) radial when space permits
  if (!isCompact && outerR >= 65) {
    for (const frac of [0.5, 1]) {
      const rad = compassToRad(45);
      panelGroup.appendChild(
        elSvg(
          "text",
          {
            class: "ggbi-polar-ring-label",
            x: safeNum(cx + outerR * frac * Math.cos(rad) + 3),
            y: safeNum(cy + outerR * frac * Math.sin(rad) - 2),
            fill: theme.textMuted,
            "font-family": theme.fontFamily,
            "font-size": 8.5
          },
          formatNum(rose.maxBinTotal * frac, 1)
        )
      );
    }
  }

  const colorScale = buildColorScaleFn(spec.palette, rose.groups, theme, highContrast);
  const gapDeg = rose.binWidthDeg >= 8 ? 0.6 : 0;

  const wedgesGroup = elSvg("g", { class: "ggbi-marks" });
  let markCount = 0;

  for (let i = 0; i < rose.bins.length; i++) {
    const bin = rose.bins[i];
    if (bin.total <= 0) continue;
    const startDeg = bin.startDeg + gapDeg * 0.5;
    const endDeg = bin.endDeg - gapDeg * 0.5;

    for (let s = 0; s < bin.stacks.length; s++) {
      const st = bin.stacks[s];
      const rInner = safeNum((st.startValue / rose.maxBinTotal) * outerR);
      const rOuter = safeNum((st.endValue / rose.maxBinTotal) * outerR);
      const d = buildWedgePath(cx, cy, rInner, rOuter, startDeg, endDeg);
      if (!d) continue;

      const repRow = repRowByBinGroup.get(`${bin.index}::${st.group}`) ?? rows[0];
      const wedge = elSvg("path", {
        class: "ggbi-polar-wedge",
        d,
        fill: colorScale.getColor(st.group),
        "fill-opacity": hc ? 0.85 : 0.82,
        stroke: hc ? highContrast.background : theme.panelBackground,
        "stroke-width": 1
      });
      attachMarkInteractivity(wedge, {
        rowIndex: repRow.rowIndex,
        ariaLabel: `${formatNum(bin.startDeg, 0)}°–${formatNum(bin.endDeg, 0)}° ${st.group}: ${formatNum(st.value, 2)} (${formatNum(bin.sharePct, 1)}%)`,
        selectionId: repRow.selectionId,
        tooltip: buildRowTooltip(repRow, columnLabels, [
          { displayName: "Direction Bin", value: `${formatNum(bin.startDeg, 0)}° – ${formatNum(bin.endDeg, 0)}°` },
          { displayName: columnLabels.color ?? "Group", value: st.group },
          { displayName: "Stack Value", value: formatNum(st.value, 2) },
          { displayName: "Sample Count", value: String(st.count) },
          { displayName: "Bin Share", value: `${formatNum(bin.sharePct, 1)}%` }
        ]),
        callbacks,
        theme,
        highContrast,
        baseOpacity: 0.86,
        applyOpacity: false
      });
      wedgesGroup.appendChild(wedge);
      markCount++;
    }
  }

  panelGroup.appendChild(wedgesGroup);

  // Mean angle vector arrow (length proportional to Rayleigh meanResultantR)
  const arrowLen = Math.max(8, safeNum(rose.meanResultantR * outerR));
  const meanRad = compassToRad(rose.meanAngleDeg);
  const ax = safeNum(cx + arrowLen * Math.cos(meanRad));
  const ay = safeNum(cy + arrowLen * Math.sin(meanRad));
  const arrowColor = hc ? (highContrast.bad ?? highContrast.foreground) : "#D55E00";
  const arrowId = `${clipId}-polar-mean-arrow`;
  const marker = elSvg("marker", {
    id: arrowId,
    viewBox: "0 0 8 8",
    refX: 6.5,
    refY: 4,
    markerWidth: 6,
    markerHeight: 6,
    orient: "auto"
  });
  marker.appendChild(elSvg("path", { d: "M0,1 L7,4 L0,7 Z", fill: arrowColor }));
  defs.appendChild(marker);

  // Halo line for legibility over dark or colored wedges
  panelGroup.appendChild(
    elSvg("line", {
      x1: cx,
      y1: cy,
      x2: ax,
      y2: ay,
      stroke: theme.panelBackground,
      "stroke-width": isCompact ? 3.5 : 4.5,
      "stroke-linecap": "round",
      opacity: 0.85
    })
  );
  panelGroup.appendChild(
    elSvg("line", {
      class: "ggbi-polar-mean-arrow",
      x1: cx,
      y1: cy,
      x2: ax,
      y2: ay,
      stroke: arrowColor,
      "stroke-width": isCompact ? 2 : 2.5,
      "stroke-linecap": "round",
      "marker-end": `url(#${arrowId})`
    })
  );
  panelGroup.appendChild(
    elSvg("circle", {
      cx,
      cy,
      r: isCompact ? 2.5 : 3.2,
      fill: arrowColor,
      stroke: theme.panelBackground,
      "stroke-width": 1
    })
  );

  // Rayleigh R̄ / p uniformity readout badge
  const isUniform = rose.rayleighPValue >= 0.05;
  const badgeFontSize = isCompact ? 8 : 9.5;
  const lines = isCompact
    ? [`R̄=${formatNum(rose.meanResultantR, 2)} ${formatPEquation(rose.rayleighPValue)}`]
    : [
        `Mean θ̄ = ${formatNum(rose.meanAngleDeg, 1)}°   R̄ = ${formatNum(rose.meanResultantR, 3)}`,
        `Rayleigh ${formatPEquation(rose.rayleighPValue)}  (${isUniform ? "Uniform" : "Directional"})`,
        `n = ${rose.totalCount}   ${rose.numBins} bins`
      ];
  const maxLen = Math.max(...lines.map((l) => l.length));
  const bw = Math.min(panelRect.width - 8, Math.max(isCompact ? 96 : 158, maxLen * badgeFontSize * 0.55 + 14));
  const lineH = badgeFontSize + 3.5;
  const bh = lines.length * lineH + 9;
  const bx = safeNum(panelRect.x + 6);
  const by = safeNum(panelRect.y + 6);

  const badge = elSvg("g", { class: "ggbi-polar-rayleigh-badge" });
  badge.appendChild(
    elSvg("rect", {
      x: bx,
      y: by,
      width: Math.max(0, bw),
      height: Math.max(0, bh),
      rx: 4,
      fill: theme.panelBackground,
      "fill-opacity": hc ? 1 : 0.9,
      stroke: hc ? highContrast.foreground : theme.panelBorder,
      "stroke-width": hc ? 1.5 : 1
    })
  );
  lines.forEach((line, idx) => {
    badge.appendChild(
      elSvg(
        "text",
        {
          x: safeNum(bx + 7),
          y: safeNum(by + 5 + (idx + 1) * lineH - 2.5),
          fill: idx === 0 ? theme.textPrimary : theme.textSecondary,
          "font-family": theme.fontFamily,
          "font-size": badgeFontSize,
          "font-weight": idx === 0 ? "600" : "400"
        },
        line
      )
    );
  });
  panelGroup.appendChild(badge);

  // Discrete group legend (top-right when multiple groups or non-default)
  const hasNamedGroups = rose.groups.length > 1 || (rose.groups.length === 1 && rose.groups[0] !== "default");
  if (!isCompact && hasNamedGroups && rose.groups.length <= 8) {
    const leg = elSvg("g", { class: "ggbi-polar-legend" });
    const maxGroupLen = Math.max(...rose.groups.map((g) => g.length));
    const legW = Math.min(panelRect.width * 0.35, Math.max(118, Math.min(24, maxGroupLen) * 5.6 + 22));
    const legX = safeNum(panelRect.x + panelRect.width - legW);
    const legY0 = safeNum(panelRect.y + 12);
    rose.groups.forEach((g, idx) => {
      const ly = safeNum(legY0 + idx * 14);
      leg.appendChild(
        elSvg("rect", {
          x: legX,
          y: ly - 7,
          width: 9,
          height: 9,
          rx: 1.5,
          fill: colorScale.getColor(g),
          stroke: hc ? highContrast.foreground : theme.panelBackground,
          "stroke-width": 0.8
        })
      );
      leg.appendChild(
        elSvg(
          "text",
          {
            x: legX + 13,
            y: ly + 1,
            fill: theme.textSecondary,
            "font-family": theme.fontFamily,
            "font-size": 9
          },
          truncateLabel(g, 24)
        )
      );
    });
    panelGroup.appendChild(leg);
  }

  return {
    renderMode: "svg",
    markCount,
    visibleLabelCount: lines.length
  };
}
