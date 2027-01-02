import {
  createLinearScale,
  createLog10Scale,
  lttbDownsample,
  type GGDataRow
} from "@ggbi/core";
import { computeBodeNyquist, type BodeInputRow, type BodeSeriesResult } from "@ggbi/reliability";
import {
  attachLegendSelection,
  attachMarkInteractivity,
  buildLinePath,
  buildNumericTicks,
  drawAxesAndGrid,
  drawCustomReferenceLines,
  elSvg,
  formatNum,
  formatRoleValue,
  getHighContrastSeriesColor,
  safeNum,
  toNumericX,
  truncateLabel,
  type AxisTick
} from "./svgHelpers";
import type { PanelRenderContext, PanelRenderResult } from "./types";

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

const LTTB_THRESHOLD = 600;

function buildDecadeTicks(
  scale: { scale(v: number): number; ticks(count?: number): number[] },
  minFreq: number,
  maxFreq: number,
  spanPx: number,
  formatString?: string
): AxisTick[] {
  const minExp = Math.floor(Math.log10(Math.max(1e-9, minFreq)));
  const maxExp = Math.ceil(Math.log10(Math.max(1e-9, maxFreq)));
  const vals: number[] = [];
  const decadeSpan = maxExp - minExp;
  for (let e = minExp; e <= maxExp; e++) {
    const base = Math.pow(10, e);
    if (base >= minFreq * 0.99 && base <= maxFreq * 1.01) {
      vals.push(base);
    }
    if (decadeSpan <= 3) {
      for (const m of [2, 5]) {
        const sub = base * m;
        if (sub >= minFreq * 0.99 && sub <= maxFreq * 1.01) {
          vals.push(sub);
        }
      }
    }
  }
  vals.sort((a, b) => a - b);
  const minSpacing = 38;
  const ticks: AxisTick[] = [];
  for (const v of vals) {
    const pos = scale.scale(v);
    if (!Number.isFinite(pos)) continue;
    if (ticks.length > 0 && Math.abs(pos - ticks[ticks.length - 1].pos) < minSpacing) continue;
    ticks.push({ pos, label: formatRoleValue("x", v, 2, formatString) });
  }
  return ticks.length >= 2 ? ticks : buildNumericTicks(scale, spanPx, 2, formatString);
}

function formatStabilityBadge(primary: BodeSeriesResult): { text: string; status: "stable" | "unstable" | "na" } {
  const pmStr = primary.phaseMarginDeg !== null ? `${formatNum(primary.phaseMarginDeg, 1)}°` : "∞";
  const gmStr = primary.gainMarginDb !== null ? `${formatNum(primary.gainMarginDb, 1)} dB` : "∞";
  if (primary.stable === true) {
    return { text: `PM: ${pmStr} | GM: ${gmStr} | STABLE`, status: "stable" };
  }
  if (primary.stable === false) {
    return { text: `PM: ${pmStr} | GM: ${gmStr} | UNSTABLE`, status: "unstable" };
  }
  return { text: `PM: ${pmStr} | GM: ${gmStr} | N/A`, status: "na" };
}

export function renderBodeNyquistFreq<TSelectionId>(
  ctx: PanelRenderContext<TSelectionId>
): PanelRenderResult {
  const {
    panelGroup,
    panelRect,
    rows,
    spec,
    theme,
    columnLabels,
    columnFormats,
    highContrast,
    callbacks,
    clipId
  } = ctx;

  const isNyquist = spec.esgOpsV8?.freqMode === "nyquist";
  const inputs: BodeInputRow[] = [];
  const repRowBySeries = new Map<string, { row: GGDataRow<TSelectionId>; rowIndex: number }>();
  const idsBySeries = new Map<string, TSelectionId[]>();

  for (let i = 0; i < rows.length; i++) {
    const row = rows[i];
    const freq = toNumericX(row.x);
    const magDb = typeof row.y === "number" ? row.y : Number(row.y);
    const phaseDeg =
      typeof row.y2 === "number" && Number.isFinite(row.y2)
        ? row.y2
        : toNumericX(row.y2 as unknown as GGDataRow["x"]);
    if (
      freq === null ||
      !Number.isFinite(freq) ||
      freq <= 0 ||
      !Number.isFinite(magDb) ||
      phaseDeg === null ||
      !Number.isFinite(phaseDeg)
    ) {
      continue;
    }
    const series =
      row.color !== null && row.color !== undefined && String(row.color).trim() !== ""
        ? String(row.color).trim()
        : undefined;
    inputs.push({ freq, magDb, phaseDeg, series });
    const key = series ?? "System";
    const sIds = idsBySeries.get(key);
    if (sIds) {
      sIds.push(row.selectionId);
    } else {
      idsBySeries.set(key, [row.selectionId]);
    }
    if (!repRowBySeries.has(key)) {
      repRowBySeries.set(key, { row, rowIndex: i });
    }
  }

  const result = computeBodeNyquist(inputs);
  if (!result || result.series.length === 0) {
    return renderEmpty(
      ctx as PanelRenderContext<unknown>,
      isNyquist ? "Real Re(G)" : (columnLabels.x ?? "Frequency (log₁₀)"),
      isNyquist ? "Imag Im(G)" : "Magnitude (dB)",
      "Bind X (frequency > 0), Y (magnitude dB), and Y2 (phase deg)"
    );
  }

  const hc = Boolean(highContrast?.isHighContrast);
  const isCompact = panelRect.width < 320 || panelRect.height < 210;
  const headerH = isCompact ? 18 : 22;

  const seriesColors = new Map<string, string>();
  const hcColors = [
    highContrast?.foreground ?? theme.textPrimary,
    highContrast?.hyperlink ?? theme.accent,
    highContrast?.good ?? theme.textPrimary,
    highContrast?.bad ?? theme.textPrimary
  ];
  result.series.forEach((s, idx) => {
    seriesColors.set(
      s.name,
      hc
        ? hcColors[idx % hcColors.length]
        : getHighContrastSeriesColor(spec.palette, idx, Math.max(1, result.series.length), theme.isDark)
    );
  });

  // Top header bar: series legend (left) + stability badge (right)
  const primary = result.series[0];
  const badge = formatStabilityBadge(primary);
  const badgeFont = isCompact ? 8 : 9.5;
  const badgeText = isCompact
    ? `${badge.status === "stable" ? "STABLE" : badge.status === "unstable" ? "UNSTABLE" : "N/A"} | PM ${primary.phaseMarginDeg !== null ? `${formatNum(primary.phaseMarginDeg, 0)}°` : "∞"}`
    : badge.text;
  const badgeW = Math.min(panelRect.width - 4, Math.max(110, badgeText.length * badgeFont * 0.56 + 16));
  const badgeH = isCompact ? 14 : 18;
  const badgeX = panelRect.x + panelRect.width - badgeW;
  const badgeY = panelRect.y + 1;

  const badgeFill = hc
    ? (highContrast?.background ?? theme.panelBackground)
    : badge.status === "stable"
      ? (theme.isDark ? "rgba(5, 150, 105, 0.28)" : "#DCFCE7")
      : badge.status === "unstable"
        ? (theme.isDark ? "rgba(220, 38, 38, 0.28)" : "#FEE2E2")
        : (theme.isDark ? "#1E293B" : "#F1F5F9");
  const badgeStroke = hc
    ? (highContrast?.foreground ?? theme.axisLine)
    : badge.status === "stable"
      ? "#059669"
      : badge.status === "unstable"
        ? "#DC2626"
        : theme.panelBorder;
  const badgeTextCol = hc
    ? (highContrast?.foreground ?? theme.textPrimary)
    : badge.status === "stable"
      ? (theme.isDark ? "#6EE7B7" : "#065F46")
      : badge.status === "unstable"
        ? (theme.isDark ? "#FCA5A5" : "#991B1B")
        : theme.textPrimary;

  panelGroup.appendChild(
    elSvg("rect", {
      class: "ggbi-bode-badge-bg",
      x: safeNum(badgeX),
      y: safeNum(badgeY),
      width: safeNum(badgeW),
      height: safeNum(badgeH),
      rx: 9,
      fill: badgeFill,
      stroke: badgeStroke,
      "stroke-width": 1.1
    })
  );
  panelGroup.appendChild(
    elSvg(
      "text",
      {
        class: "ggbi-bode-badge-text",
        x: safeNum(badgeX + badgeW * 0.5),
        y: safeNum(badgeY + badgeH * 0.72),
        fill: badgeTextCol,
        "font-family": theme.fontFamily,
        "font-size": badgeFont,
        "font-weight": "700",
        "text-anchor": "middle"
      },
      badgeText
    )
  );

  // Clickable legend along left side of header
  let lx = panelRect.x;
  const ly = badgeY + badgeH * 0.5;
  const lgFont = isCompact ? 8 : 9.5;
  for (const s of result.series) {
    const lbl = truncateLabel(s.name, isCompact ? 16 : 30);
    const iw = lbl.length * lgFont * 0.56 + 22;
    if (lx + iw > badgeX - 8) break;
    const col = seriesColors.get(s.name) ?? theme.accent;
    const itemG = elSvg("g", { class: "ggbi-legend-item" });
    itemG.appendChild(
      elSvg("line", {
        x1: safeNum(lx),
        y1: safeNum(ly),
        x2: safeNum(lx + 11),
        y2: safeNum(ly),
        stroke: col,
        "stroke-width": 2.2
      })
    );
    itemG.appendChild(
      elSvg(
        "text",
        {
          class: "ggbi-legend-text",
          x: safeNum(lx + 15),
          y: safeNum(ly + lgFont * 0.34),
          fill: theme.textSecondary,
          "font-family": theme.fontFamily,
          "font-size": lgFont,
          "font-weight": "600"
        },
        lbl
      )
    );
    attachLegendSelection(itemG, s.name, idsBySeries.get(s.name) ?? [], callbacks);
    panelGroup.appendChild(itemG);
    lx += iw;
  }

  const fmtFreq = (v: number): string => formatRoleValue("x", v, 3, columnFormats?.x);
  const fmtMag = (v: number): string =>
    columnFormats?.y ? formatRoleValue("y", v, 2, columnFormats.y) : `${formatNum(v, 2)} dB`;
  const fmtPhase = (v: number): string =>
    columnFormats?.y2 ? formatRoleValue("y2", v, 1, columnFormats.y2) : `${formatNum(v, 1)}°`;

  const totalPoints = result.series.reduce((acc, s) => acc + s.points.length, 0);
  const useCanvas = totalPoints > ctx.canvasThreshold;
  let renderMode: "svg" | "hybrid_canvas" = "svg";
  const c2d = useCanvas ? ctx.ensureCanvas(totalPoints) : null;
  if (useCanvas) {
    renderMode = "hybrid_canvas";
  }

  let markCount = 0;

  if (isNyquist) {
    const plotRect = {
      x: safeNum(panelRect.x),
      y: safeNum(panelRect.y + headerH),
      width: Math.max(40, safeNum(panelRect.width)),
      height: Math.max(40, safeNum(panelRect.height - headerH))
    };

    // Equal-aspect complex plane centered to show unit circle + (-1, 0j)
    let rawMaxR = 1.35;
    for (const s of result.series) {
      for (const p of s.points) {
        const r = Math.max(Math.abs(p.nyquistRe), Math.abs(p.nyquistIm));
        if (Number.isFinite(r) && r > rawMaxR) rawMaxR = r;
      }
    }
    const halfSpan = Math.min(12, Math.max(1.4, rawMaxR * 1.15));
    const minDim = Math.min(plotRect.width, plotRect.height);
    const pxPerUnit = minDim / (2 * halfSpan);
    const cx0 = plotRect.x + plotRect.width * 0.5;
    const cy0 = plotRect.y + plotRect.height * 0.5;

    const xDomHalf = (plotRect.width * 0.5) / pxPerUnit;
    const yDomHalf = (plotRect.height * 0.5) / pxPerUnit;
    const xScale = createLinearScale([-xDomHalf, xDomHalf], [plotRect.x, plotRect.x + plotRect.width]);
    const yScale = createLinearScale([-yDomHalf, yDomHalf], [plotRect.y + plotRect.height, plotRect.y]);

    drawAxesAndGrid(panelGroup, plotRect, theme, {
      xTicks: buildNumericTicks(xScale, plotRect.width, 1),
      yTicks: buildNumericTicks(yScale, plotRect.height, 1),
      xTitle: "Real Re(G(jω))",
      yTitle: "Imag Im(G(jω))"
    });

    const clipped = elSvg("g", { class: "ggbi-nyquist-layer", "clip-path": `url(#${clipId})` });

    // Crosshair axes at Re=0, Im=0
    const axX = xScale.scale(0);
    const axY = yScale.scale(0);
    clipped.appendChild(
      elSvg("line", {
        x1: safeNum(plotRect.x),
        y1: safeNum(axY),
        x2: safeNum(plotRect.x + plotRect.width),
        y2: safeNum(axY),
        stroke: theme.axisLine,
        "stroke-width": 1.1,
        opacity: 0.7
      })
    );
    clipped.appendChild(
      elSvg("line", {
        x1: safeNum(axX),
        y1: safeNum(plotRect.y),
        x2: safeNum(axX),
        y2: safeNum(plotRect.y + plotRect.height),
        stroke: theme.axisLine,
        "stroke-width": 1.1,
        opacity: 0.7
      })
    );

    // Dashed unit circle centered at (0, 0)
    clipped.appendChild(
      elSvg("circle", {
        class: "ggbi-nyquist-unit-circle",
        cx: safeNum(cx0),
        cy: safeNum(cy0),
        r: safeNum(pxPerUnit),
        fill: "none",
        stroke: theme.textMuted,
        "stroke-width": 1.1,
        "stroke-dasharray": "4,3",
        opacity: 0.75
      })
    );

    // Parametric Nyquist curves (LTTB-downsampled > 600 pts; Canvas2D > canvasThreshold)
    if (c2d) {
      c2d.save();
      c2d.beginPath();
      c2d.rect(plotRect.x, plotRect.y, plotRect.width, plotRect.height);
      c2d.clip();
      c2d.lineJoin = "round";
      c2d.lineCap = "round";
    }
    for (const s of result.series) {
      const col = seriesColors.get(s.name) ?? theme.accent;
      const curvePts =
        s.points.length > LTTB_THRESHOLD
          ? lttbDownsample(
              s.points,
              (p) => Math.log10(Math.max(1e-12, p.freq)),
              (p) => Math.hypot(p.nyquistRe, p.nyquistIm),
              LTTB_THRESHOLD
            )
          : s.points;
      const pts = curvePts.map((p) => ({
        x: xScale.scale(p.nyquistRe),
        y: yScale.scale(p.nyquistIm)
      }));
      if (useCanvas) {
        if (c2d && pts.length >= 2) {
          c2d.strokeStyle = col;
          c2d.lineWidth = 2.1;
          c2d.beginPath();
          c2d.moveTo(safeNum(pts[0].x), safeNum(pts[0].y));
          for (let i = 1; i < pts.length; i++) {
            c2d.lineTo(safeNum(pts[i].x), safeNum(pts[i].y));
          }
          c2d.stroke();
        }
      } else {
        const pathD = buildLinePath(pts);
        if (pathD) {
          clipped.appendChild(
            elSvg("path", {
              class: "ggbi-nyquist-curve",
              d: pathD,
              fill: "none",
              stroke: col,
              "stroke-width": 2.1,
              "stroke-linejoin": "round",
              "stroke-linecap": "round"
            })
          );
        }
      }

      // Interactive hover points (thinned when dense)
      const step = Math.max(1, Math.ceil(curvePts.length / 45));
      const rep = repRowBySeries.get(s.name);
      for (let i = 0; i < curvePts.length; i += step) {
        const p = curvePts[i];
        const dot = elSvg("circle", {
          class: "ggbi-nyquist-dot",
          cx: safeNum(xScale.scale(p.nyquistRe)),
          cy: safeNum(yScale.scale(p.nyquistIm)),
          r: curvePts.length <= 45 ? 2.5 : 3.5,
          fill: curvePts.length <= 45 ? col : "transparent",
          stroke: curvePts.length <= 45 ? theme.panelBackground : "none",
          "stroke-width": 0.9
        });
        if (rep) {
          attachMarkInteractivity(dot, {
            rowIndex: rep.rowIndex,
            ariaLabel: `${s.name} ω=${fmtFreq(p.freq)}: Re ${formatNum(p.nyquistRe, 2)}, Im ${formatNum(p.nyquistIm, 2)}`,
            selectionId: rep.row.selectionId,
            tooltip: {
              items: [
                { displayName: "Series", value: s.name },
                { displayName: columnLabels.x ?? "Frequency", value: fmtFreq(p.freq) },
                { displayName: "Re(G)", value: formatNum(p.nyquistRe, 3) },
                { displayName: "Im(G)", value: formatNum(p.nyquistIm, 3) },
                { displayName: "Magnitude", value: fmtMag(p.magDb) },
                { displayName: "Phase", value: fmtPhase(p.phaseDeg) }
              ],
              selectionId: rep.row.selectionId
            },
            callbacks,
            theme,
            highContrast,
            baseOpacity: 0.9,
            applyOpacity: curvePts.length <= 45
          });
        }
        clipped.appendChild(dot);
        markCount++;
      }
    }
    if (c2d) {
      c2d.restore();
    }

    // Critical point (-1, 0j) highlighted as red X
    const critX = xScale.scale(-1);
    const critY = yScale.scale(0);
    const critCol = hc ? (highContrast?.bad ?? highContrast?.foreground ?? theme.textPrimary) : "#DC2626";
    const arm = 5.5;
    clipped.appendChild(
      elSvg("line", {
        class: "ggbi-nyquist-critical",
        x1: safeNum(critX - arm),
        y1: safeNum(critY - arm),
        x2: safeNum(critX + arm),
        y2: safeNum(critY + arm),
        stroke: critCol,
        "stroke-width": 2.4,
        "stroke-linecap": "round"
      })
    );
    clipped.appendChild(
      elSvg("line", {
        class: "ggbi-nyquist-critical",
        x1: safeNum(critX - arm),
        y1: safeNum(critY + arm),
        x2: safeNum(critX + arm),
        y2: safeNum(critY - arm),
        stroke: critCol,
        "stroke-width": 2.4,
        "stroke-linecap": "round"
      })
    );
    const critLbl = elSvg(
      "text",
      {
        x: safeNum(critX - 6),
        y: safeNum(critY - 8),
        fill: critCol,
        stroke: theme.panelBackground,
        "stroke-width": 2.6,
        "font-family": theme.fontFamily,
        "font-size": 9,
        "font-weight": "700",
        "text-anchor": "end"
      },
      "(-1, 0j)"
    );
    critLbl.style.paintOrder = "stroke fill";
    clipped.appendChild(critLbl);

    drawCustomReferenceLines(
      clipped,
      plotRect,
      theme,
      spec.styling,
      { xScale: (v) => xScale.scale(v), yScale: (v) => yScale.scale(v) },
      highContrast
    );

    panelGroup.appendChild(clipped);
    return { renderMode, markCount, visibleLabelCount: 0 };
  }

  // BODE MODE (default): Dual stacked log10-frequency panels
  const availH = Math.max(60, panelRect.height - headerH);
  const topH = Math.max(26, availH * 0.5);
  const gapH = Math.max(10, Math.min(18, availH * 0.09));
  const botH = Math.max(24, availH - topH - gapH);

  const topRect = {
    x: safeNum(panelRect.x),
    y: safeNum(panelRect.y + headerH),
    width: Math.max(40, safeNum(panelRect.width)),
    height: safeNum(topH)
  };
  const botRect = {
    x: safeNum(panelRect.x),
    y: safeNum(panelRect.y + headerH + topH + gapH),
    width: Math.max(40, safeNum(panelRect.width)),
    height: safeNum(botH)
  };

  const xScale = createLog10Scale(
    [result.minFreq, result.maxFreq],
    [topRect.x, topRect.x + topRect.width]
  );
  const xTicks = buildDecadeTicks(xScale, result.minFreq, result.maxFreq, topRect.width, columnFormats?.x);

  // Magnitude domain comfortably includes 0 dB
  const magMin = Math.min(-6, result.minMag);
  const magMax = Math.max(6, result.maxMag);
  const magPad = (magMax - magMin) * 0.08;
  const yScaleMag = createLinearScale(
    [magMin - magPad, magMax + magPad],
    [topRect.y + topRect.height, topRect.y]
  );

  // Phase domain comfortably includes -180 deg
  const phMin = Math.min(-195, result.minPhase);
  const phMax = Math.max(-10, result.maxPhase);
  const phPad = (phMax - phMin) * 0.08;
  const yScalePh = createLinearScale(
    [phMin - phPad, phMax + phPad],
    [botRect.y + botRect.height, botRect.y]
  );

  drawAxesAndGrid(panelGroup, topRect, theme, {
    xTicks,
    yTicks: buildNumericTicks(yScaleMag, topRect.height, 1, columnFormats?.y),
    yTitle: isCompact ? "dB" : "Magnitude (dB)",
    showXAxis: false,
    showXGrid: true,
    showYGrid: true
  });
  drawAxesAndGrid(panelGroup, botRect, theme, {
    xTicks,
    yTicks: buildNumericTicks(yScalePh, botRect.height, 0, columnFormats?.y2),
    xTitle: columnLabels.x ?? "Frequency (rad/s or Hz, log₁₀)",
    yTitle: isCompact ? "Deg" : "Phase (°)",
    showXGrid: true,
    showYGrid: true
  });

  const refCol = hc
    ? (highContrast?.bad ?? highContrast?.foreground ?? theme.axisLine)
    : theme.isDark
      ? "#F59E0B"
      : "#B45309";

  // Dashed 0 dB reference line (top panel)
  const zeroDbY = yScaleMag.scale(0);
  if (zeroDbY >= topRect.y && zeroDbY <= topRect.y + topRect.height) {
    panelGroup.appendChild(
      elSvg("line", {
        class: "ggbi-bode-0db",
        x1: safeNum(topRect.x),
        y1: safeNum(zeroDbY),
        x2: safeNum(topRect.x + topRect.width),
        y2: safeNum(zeroDbY),
        stroke: refCol,
        "stroke-width": 1.3,
        "stroke-dasharray": "5,3"
      })
    );
    panelGroup.appendChild(
      elSvg(
        "text",
        {
          x: safeNum(topRect.x + topRect.width - 4),
          y: safeNum(zeroDbY - 3 < topRect.y + 9 ? zeroDbY + 10 : zeroDbY - 3),
          fill: refCol,
          "font-family": theme.fontFamily,
          "font-size": 8.5,
          "font-weight": "700",
          "text-anchor": "end"
        },
        "0 dB"
      )
    );
  }

  // Dashed -180 deg reference line (bottom panel)
  const neg180Y = yScalePh.scale(-180);
  if (neg180Y >= botRect.y && neg180Y <= botRect.y + botRect.height) {
    panelGroup.appendChild(
      elSvg("line", {
        class: "ggbi-bode-neg180",
        x1: safeNum(botRect.x),
        y1: safeNum(neg180Y),
        x2: safeNum(botRect.x + botRect.width),
        y2: safeNum(neg180Y),
        stroke: refCol,
        "stroke-width": 1.3,
        "stroke-dasharray": "5,3"
      })
    );
    panelGroup.appendChild(
      elSvg(
        "text",
        {
          x: safeNum(botRect.x + botRect.width - 4),
          y: safeNum(neg180Y - 3 < botRect.y + 9 ? neg180Y + 10 : neg180Y - 3),
          fill: refCol,
          "font-family": theme.fontFamily,
          "font-size": 8.5,
          "font-weight": "700",
          "text-anchor": "end"
        },
        "-180°"
      )
    );
  }

  const curvesGroup = elSvg("g", { class: "ggbi-bode-curves" });

  for (const s of result.series) {
    const col = seriesColors.get(s.name) ?? theme.accent;
    const rep = repRowBySeries.get(s.name);

    const magSeries =
      s.points.length > LTTB_THRESHOLD
        ? lttbDownsample(
            s.points,
            (p) => Math.log10(Math.max(1e-12, p.freq)),
            (p) => p.magDb,
            LTTB_THRESHOLD
          )
        : s.points;
    const phSeries =
      s.points.length > LTTB_THRESHOLD
        ? lttbDownsample(
            s.points,
            (p) => Math.log10(Math.max(1e-12, p.freq)),
            (p) => p.phaseDeg,
            LTTB_THRESHOLD
          )
        : s.points;

    const magPts = magSeries.map((p) => ({ x: xScale.scale(p.freq), y: yScaleMag.scale(p.magDb) }));
    const phPts = phSeries.map((p) => ({ x: xScale.scale(p.freq), y: yScalePh.scale(p.phaseDeg) }));

    if (useCanvas) {
      if (c2d && magPts.length >= 2) {
        c2d.save();
        c2d.beginPath();
        c2d.rect(topRect.x, topRect.y, topRect.width, topRect.height);
        c2d.clip();
        c2d.strokeStyle = col;
        c2d.lineWidth = 2.1;
        c2d.lineJoin = "round";
        c2d.lineCap = "round";
        c2d.beginPath();
        c2d.moveTo(safeNum(magPts[0].x), safeNum(magPts[0].y));
        for (let i = 1; i < magPts.length; i++) {
          c2d.lineTo(safeNum(magPts[i].x), safeNum(magPts[i].y));
        }
        c2d.stroke();
        c2d.restore();
      }
      if (c2d && phPts.length >= 2) {
        c2d.save();
        c2d.beginPath();
        c2d.rect(botRect.x, botRect.y, botRect.width, botRect.height);
        c2d.clip();
        c2d.strokeStyle = col;
        c2d.lineWidth = 2.1;
        c2d.lineJoin = "round";
        c2d.lineCap = "round";
        c2d.beginPath();
        c2d.moveTo(safeNum(phPts[0].x), safeNum(phPts[0].y));
        for (let i = 1; i < phPts.length; i++) {
          c2d.lineTo(safeNum(phPts[i].x), safeNum(phPts[i].y));
        }
        c2d.stroke();
        c2d.restore();
      }
    } else {
      const magD = buildLinePath(magPts);
      if (magD) {
        curvesGroup.appendChild(
          elSvg("path", {
            class: "ggbi-bode-mag-line",
            d: magD,
            fill: "none",
            stroke: col,
            "stroke-width": 2.1,
            "stroke-linejoin": "round",
            "stroke-linecap": "round"
          })
        );
      }

      const phD = buildLinePath(phPts);
      if (phD) {
        curvesGroup.appendChild(
          elSvg("path", {
            class: "ggbi-bode-phase-line",
            d: phD,
            fill: "none",
            stroke: col,
            "stroke-width": 2.1,
            "stroke-linejoin": "round",
            "stroke-linecap": "round"
          })
        );
      }
    }

    // Gain crossover dot (0 dB) + subtle guide line
    if (s.gainCrossFreq !== null) {
      const gx = xScale.scale(s.gainCrossFreq);
      const gcDot = elSvg("circle", {
        class: "ggbi-bode-gc-dot",
        cx: safeNum(gx),
        cy: safeNum(zeroDbY),
        r: 4.5,
        fill: col,
        stroke: theme.panelBackground,
        "stroke-width": 1.6
      });
      if (rep) {
        attachMarkInteractivity(gcDot, {
          rowIndex: rep.rowIndex,
          ariaLabel: `${s.name} gain crossover at ${formatNum(s.gainCrossFreq, 2)}, Phase Margin ${formatNum(s.phaseMarginDeg, 1)}°`,
          selectionId: rep.row.selectionId,
          tooltip: {
            items: [
              { displayName: "Series", value: s.name },
              { displayName: "Gain Crossover (0 dB)", value: formatNum(s.gainCrossFreq, 3) },
              { displayName: "Phase Margin", value: `${formatNum(s.phaseMarginDeg, 1)}°` }
            ],
            selectionId: rep.row.selectionId
          },
          callbacks,
          theme,
          highContrast,
          baseOpacity: 1
        });
      }
      curvesGroup.appendChild(gcDot);
      markCount++;
    }

    // Phase crossover dot (-180°)
    if (s.phaseCrossFreq !== null) {
      const px = xScale.scale(s.phaseCrossFreq);
      const pcDot = elSvg("circle", {
        class: "ggbi-bode-pc-dot",
        cx: safeNum(px),
        cy: safeNum(neg180Y),
        r: 4.5,
        fill: col,
        stroke: theme.panelBackground,
        "stroke-width": 1.6
      });
      if (rep) {
        attachMarkInteractivity(pcDot, {
          rowIndex: rep.rowIndex,
          ariaLabel: `${s.name} phase crossover at ${formatNum(s.phaseCrossFreq, 2)}, Gain Margin ${formatNum(s.gainMarginDb, 1)} dB`,
          selectionId: rep.row.selectionId,
          tooltip: {
            items: [
              { displayName: "Series", value: s.name },
              { displayName: "Phase Crossover (-180°)", value: formatNum(s.phaseCrossFreq, 3) },
              { displayName: "Gain Margin", value: `${formatNum(s.gainMarginDb, 1)} dB` }
            ],
            selectionId: rep.row.selectionId
          },
          callbacks,
          theme,
          highContrast,
          baseOpacity: 1
        });
      }
      curvesGroup.appendChild(pcDot);
      markCount++;
    }

    // Interactive curve hover targets (thinned for dense sweeps)
    const step = Math.max(1, Math.ceil(magSeries.length / 40));
    for (let i = 0; i < magSeries.length; i += step) {
      const p = magSeries[i];
      const dot = elSvg("circle", {
        class: "ggbi-bode-hover-dot",
        cx: safeNum(xScale.scale(p.freq)),
        cy: safeNum(yScaleMag.scale(p.magDb)),
        r: magSeries.length <= 40 ? 2.2 : 3.5,
        fill: magSeries.length <= 40 ? col : "transparent"
      });
      if (rep) {
        attachMarkInteractivity(dot, {
          rowIndex: rep.rowIndex,
          ariaLabel: `${s.name} freq ${fmtFreq(p.freq)}: ${fmtMag(p.magDb)}, ${fmtPhase(p.phaseDeg)}`,
          selectionId: rep.row.selectionId,
          tooltip: {
            items: [
              { displayName: "Series", value: s.name },
              { displayName: columnLabels.x ?? "Frequency", value: fmtFreq(p.freq) },
              { displayName: columnLabels.y ?? "Magnitude", value: fmtMag(p.magDb) },
              { displayName: columnLabels.y2 ?? "Phase", value: fmtPhase(p.phaseDeg) }
            ],
            selectionId: rep.row.selectionId
          },
          callbacks,
          theme,
          highContrast,
          baseOpacity: 0.9,
          applyOpacity: magSeries.length <= 40
        });
      }
      curvesGroup.appendChild(dot);
      markCount++;
    }
  }

  drawCustomReferenceLines(
    curvesGroup,
    topRect,
    theme,
    spec.styling,
    { xScale: (v) => xScale.scale(v), yScale: (v) => yScaleMag.scale(v) },
    highContrast
  );

  panelGroup.appendChild(curvesGroup);

  return {
    renderMode,
    markCount,
    visibleLabelCount: 0
  };
}
