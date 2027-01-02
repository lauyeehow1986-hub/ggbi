import {
  computeOncologySpider,
  computePkpdVpc,
  type PkpdVpcInputRow,
  type SpiderInputRow,
  type SpiderResponse
} from "@ggbi/clinical";
import {
  createLinearScale,
  lttbDownsample,
  type GGDataRow,
  type GGPanelRect,
  type HighContrastPalette
} from "@ggbi/core";
import {
  attachCanvasPointHitOverlay,
  drawCanvasPoints,
  type CanvasPointItem
} from "./canvasLayer";
import {
  attachLegendSelection,
  attachMarkInteractivity,
  buildAreaPath,
  buildLinePath,
  buildNumericTicks,
  buildRowTooltip,
  createStyledYScale,
  drawAxesAndGrid,
  drawCustomReferenceLines,
  drawValueDataLabels,
  elSvg,
  extentOf,
  formatNum,
  formatRoleValue,
  getHighContrastSeriesColor,
  safeNum,
  toNumericX,
  truncateLabel
} from "./svgHelpers";
import type { PanelRenderContext, PanelRenderResult } from "./types";

function resolvePlotRect(panelRect: GGPanelRect, isCompact: boolean): GGPanelRect {
  if (panelRect.x >= 28) {
    return panelRect;
  }
  const padL = isCompact ? 42 : 58;
  const padR = isCompact ? 12 : 22;
  const padT = isCompact ? 16 : 24;
  const padB = isCompact ? 34 : 46;
  return {
    x: panelRect.x + padL,
    y: panelRect.y + padT,
    width: Math.max(20, panelRect.width - padL - padR),
    height: Math.max(20, panelRect.height - padT - padB)
  };
}

function renderEmpty(
  ctx: PanelRenderContext<unknown>,
  plotRect: GGPanelRect,
  xTitle: string,
  yTitle: string,
  message: string
): PanelRenderResult {
  const { panelGroup, theme } = ctx;
  const isCompact = plotRect.width < 260 || plotRect.height < 140;
  drawAxesAndGrid(panelGroup, plotRect, theme, { xTitle, yTitle });
  panelGroup.appendChild(
    elSvg(
      "text",
      {
        class: "ggbi-empty-state",
        x: safeNum(plotRect.x + plotRect.width * 0.5),
        y: safeNum(plotRect.y + plotRect.height * 0.5),
        fill: theme.textMuted,
        "font-family": theme.fontFamily,
        "font-size": isCompact ? 9 : theme.fontSizeLabel,
        "text-anchor": "middle"
      },
      truncateLabel(message, Math.max(16, Math.floor(plotRect.width / 7)))
    )
  );
  return { renderMode: "svg", markCount: 0, visibleLabelCount: 0 };
}

function drawSummaryBadge(
  parent: SVGGElement,
  plotRect: GGPanelRect,
  text: string,
  className: string,
  theme: PanelRenderContext["theme"],
  highContrast?: HighContrastPalette
): void {
  const isCompact = plotRect.width < 280 || plotRect.height < 150;
  const fontSize = isCompact ? 8 : Math.min(10.5, theme.fontSizeLabel);
  const maxChars = Math.max(14, Math.floor((plotRect.width - 14) / (fontSize * 0.56)));
  const display = truncateLabel(text, maxChars);
  const badgeW = Math.min(plotRect.width - 8, Math.max(60, display.length * fontSize * 0.56 + 14));
  const badgeH = isCompact ? 16 : 20;
  const bx = plotRect.x + plotRect.width - badgeW - 4;
  const by = plotRect.y + 4;
  const isHC = Boolean(highContrast?.isHighContrast);

  const badge = elSvg("g", { class: className });
  badge.appendChild(
    elSvg("rect", {
      x: safeNum(bx),
      y: safeNum(by),
      width: Math.max(1, safeNum(badgeW)),
      height: Math.max(1, safeNum(badgeH)),
      rx: 4,
      fill: isHC
        ? (highContrast?.background ?? "#000000")
        : theme.isDark
          ? "rgba(15, 23, 42, 0.88)"
          : "rgba(255, 255, 255, 0.92)",
      stroke: isHC ? (highContrast?.foreground ?? "#FFFFFF") : theme.gridMajor,
      "stroke-width": isHC ? 1.4 : 1
    })
  );
  badge.appendChild(
    elSvg(
      "text",
      {
        x: safeNum(bx + badgeW * 0.5),
        y: safeNum(by + badgeH * 0.5 + fontSize * 0.34),
        fill: isHC ? (highContrast?.foreground ?? "#FFFFFF") : theme.textPrimary,
        "font-family": theme.fontFamily,
        "font-size": fontSize,
        "font-weight": "600",
        "text-anchor": "middle"
      },
      display
    )
  );
  parent.appendChild(badge);
}

function getSpiderResponseStyle(
  response: SpiderResponse,
  isDark: boolean,
  hc?: HighContrastPalette
): { color: string; dash: string; width: number } {
  if (hc?.isHighContrast) {
    switch (response) {
      case "CR":
        return { color: hc.good ?? hc.foreground, dash: "", width: 2.3 };
      case "PR":
        return { color: hc.good ?? hc.foreground, dash: "8,3", width: 2.0 };
      case "SD":
        return { color: hc.hyperlink ?? hc.foreground, dash: "4,3", width: 1.7 };
      case "PD":
        return { color: hc.bad ?? hc.foreground, dash: "", width: 2.1 };
    }
  }
  switch (response) {
    case "CR":
      return { color: isDark ? "#38BDF8" : "#0072B2", dash: "", width: 2.2 };
    case "PR":
      return { color: isDark ? "#34D399" : "#009E73", dash: "", width: 1.9 };
    case "SD":
      return { color: isDark ? "#94A3B8" : "#64748B", dash: "4,2", width: 1.5 };
    case "PD":
      return { color: isDark ? "#FB923C" : "#D55E00", dash: "", width: 1.9 };
  }
}

const LTTB_THRESHOLD = 600;

function parseDashArray(dash: string): number[] {
  if (!dash) return [];
  return dash
    .split(",")
    .map((s) => Number(s.trim()))
    .filter((n) => Number.isFinite(n) && n > 0);
}

function renderVpcMode<TSelectionId>(
  ctx: PanelRenderContext<TSelectionId>,
  plotRect: GGPanelRect
): PanelRenderResult {
  const { panelGroup, rows, spec, theme, columnLabels, columnFormats, highContrast, callbacks, clipId } = ctx;
  const isCompact = plotRect.width < 280 || plotRect.height < 160;
  const isHC = Boolean(highContrast?.isHighContrast);

  interface ParsedVpcRow {
    row: GGDataRow<TSelectionId>;
    time: number;
    value: number;
    simulated: number | null;
    group: string;
  }

  const parsed: ParsedVpcRow[] = [];
  const idsByGroup = new Map<string, TSelectionId[]>();
  for (const row of rows) {
    const time = toNumericX(row.x);
    if (time === null || typeof row.y !== "number" || !Number.isFinite(row.y)) {
      continue;
    }
    const simulated = typeof row.y2 === "number" && Number.isFinite(row.y2) ? row.y2 : null;
    const group =
      row.color !== null && row.color !== undefined && String(row.color).trim() !== ""
        ? String(row.color).trim()
        : "All";
    const gIds = idsByGroup.get(group);
    if (gIds) {
      gIds.push(row.selectionId);
    } else {
      idsByGroup.set(group, [row.selectionId]);
    }
    parsed.push({ row, time, value: row.y, simulated, group });
  }

  if (parsed.length === 0) {
    return renderEmpty(
      ctx as PanelRenderContext<unknown>,
      plotRect,
      columnLabels.x ?? "Time",
      columnLabels.y ?? "Concentration",
      "Bind Time (X) and Concentration (Y) for PK/PD VPC"
    );
  }

  const vpcInputs: PkpdVpcInputRow[] = parsed.map((p) => ({
    time: p.time,
    value: p.value,
    simulated: p.simulated,
    group: p.group
  }));
  const vpc = computePkpdVpc(vpcInputs);

  const allTimes = parsed.map((p) => p.time);
  const allVals: number[] = [];
  for (const p of parsed) {
    allVals.push(p.value);
    if (p.simulated !== null) {
      allVals.push(p.simulated);
    }
  }
  for (const b of vpc.bins) {
    allVals.push(b.obsP5, b.obsP50, b.obsP95);
    if (b.hasSimulated) {
      allVals.push(b.simP5, b.simP50, b.simP95);
    }
  }

  const xDomain = extentOf(allTimes, 0.04);
  const rawYDomain = extentOf(allVals, 0.08);
  const yDomain: [number, number] = [rawYDomain[0], rawYDomain[1] + (rawYDomain[1] - rawYDomain[0]) * 0.1];

  const xScale = createLinearScale(xDomain, [plotRect.x, plotRect.x + plotRect.width]);
  const yScale = createStyledYScale(yDomain, plotRect.y + plotRect.height, plotRect.y, spec.styling);

  const fmtTime = (v: number): string => formatRoleValue("x", v, 2, columnFormats?.x);
  const fmtConc = (v: number): string => formatRoleValue("y", v, 3, columnFormats?.y);
  const fmtSim = (v: number): string => formatRoleValue("y2", v, 3, columnFormats?.y2);

  drawAxesAndGrid(panelGroup, plotRect, theme, {
    xTicks: buildNumericTicks(xScale, plotRect.width, 1, columnFormats?.x),
    yTicks: buildNumericTicks(yScale, plotRect.height, 2, columnFormats?.y),
    xTitle: ctx.panelCount === 1 ? (columnLabels.x ?? "Time") : undefined,
    yTitle: ctx.panelCount === 1 ? (columnLabels.y ?? "Observed / Simulated") : undefined
  });

  const marksGroup = elSvg("g", {
    class: "ggbi-marks ggbi-vpc-marks",
    "clip-path": `url(#${clipId})`
  });

  const groupNames = vpc.groups.map((g) => g.group);
  const colorByGroup = new Map<string, string>();
  groupNames.forEach((grp, idx) => {
    const col = isHC
      ? (idx === 0
          ? (highContrast?.foreground ?? "#FFFFFF")
          : (highContrast?.hyperlink ?? highContrast?.foreground ?? "#FFFFFF"))
      : getHighContrastSeriesColor(spec.palette, idx, Math.max(1, groupNames.length), theme.isDark);
    colorByGroup.set(grp, col);
  });

  let markCount = 0;

  // Simulated bands, simulated median, observed p5/p95 error ticks, and observed median
  for (const grpSummary of vpc.groups) {
    const grpColor = colorByGroup.get(grpSummary.group) ?? theme.accent;
    const grpBins = vpc.bins.filter((b) => b.group === grpSummary.group);
    const simBinsRaw = grpBins.filter((b) => b.hasSimulated);
    const simBins =
      simBinsRaw.length > LTTB_THRESHOLD
        ? lttbDownsample(simBinsRaw, (b) => b.time, (b) => b.simP50, LTTB_THRESHOLD)
        : simBinsRaw;

    if (simBins.length >= 2) {
      const upper = simBins.map((b) => ({ x: xScale.scale(b.time), y: yScale.scale(b.simP95) }));
      const lower = simBins.map((b) => ({ x: xScale.scale(b.time), y: yScale.scale(b.simP5) }));
      marksGroup.appendChild(
        elSvg("path", {
          class: "ggbi-vpc-sim-band",
          d: buildAreaPath(upper, lower),
          fill: isHC ? "none" : grpColor,
          "fill-opacity": isHC ? 0 : 0.16,
          stroke: isHC ? grpColor : "none",
          "stroke-width": isHC ? 1 : 0,
          "stroke-dasharray": isHC ? "2,2" : undefined
        })
      );
      markCount++;

      const simMedPts = simBins.map((b) => ({ x: xScale.scale(b.time), y: yScale.scale(b.simP50) }));
      marksGroup.appendChild(
        elSvg("path", {
          class: "ggbi-vpc-sim-p50",
          d: buildLinePath(simMedPts),
          fill: "none",
          stroke: isHC ? (highContrast?.hyperlink ?? grpColor) : grpColor,
          "stroke-width": 1.6,
          "stroke-dasharray": "6,4",
          opacity: 0.9
        })
      );
      markCount++;
    }

    // Observed p5/p95 error whiskers/caps at each bin
    const capHalf = isCompact ? 2.5 : 4;
    for (const b of grpBins) {
      if (b.n < 2) {
        continue;
      }
      const px = safeNum(xScale.scale(b.time));
      const py5 = safeNum(yScale.scale(b.obsP5));
      const py95 = safeNum(yScale.scale(b.obsP95));
      marksGroup.appendChild(
        elSvg("line", {
          class: "ggbi-vpc-obs-ci",
          x1: px,
          y1: py5,
          x2: px,
          y2: py95,
          stroke: grpColor,
          "stroke-width": 1.1,
          opacity: 0.65
        })
      );
      marksGroup.appendChild(
        elSvg("line", {
          class: "ggbi-vpc-obs-ci-cap",
          x1: safeNum(px - capHalf),
          y1: py5,
          x2: safeNum(px + capHalf),
          y2: py5,
          stroke: grpColor,
          "stroke-width": 1.1,
          opacity: 0.65
        })
      );
      marksGroup.appendChild(
        elSvg("line", {
          class: "ggbi-vpc-obs-ci-cap",
          x1: safeNum(px - capHalf),
          y1: py95,
          x2: safeNum(px + capHalf),
          y2: py95,
          stroke: grpColor,
          "stroke-width": 1.1,
          opacity: 0.65
        })
      );
    }

    // Solid observed p50 median line (LTTB-downsampled when series > 600 points)
    const obsLineBins =
      grpBins.length > LTTB_THRESHOLD
        ? lttbDownsample(grpBins, (b) => b.time, (b) => b.obsP50, LTTB_THRESHOLD)
        : grpBins;
    if (obsLineBins.length >= 2) {
      const obsMedPts = obsLineBins.map((b) => ({ x: xScale.scale(b.time), y: yScale.scale(b.obsP50) }));
      marksGroup.appendChild(
        elSvg("path", {
          class: "ggbi-vpc-obs-p50",
          d: buildLinePath(obsMedPts),
          fill: "none",
          stroke: grpColor,
          "stroke-width": 2.2
        })
      );
      markCount++;
    }
  }

  // Raw observed scatter dots (Hybrid Canvas2D when exceeding canvasThreshold)
  const dotR = isCompact ? 2.4 : 3.2;
  const useCanvas = parsed.length > ctx.canvasThreshold;
  let renderMode: "svg" | "hybrid_canvas" = "svg";
  const canvasItems: CanvasPointItem<TSelectionId>[] = [];
  const dotStroke = isHC ? (highContrast?.background ?? "#000000") : theme.panelBackground;

  for (const p of parsed) {
    const grpColor = colorByGroup.get(p.group) ?? theme.accent;
    const px = safeNum(xScale.scale(p.time));
    const py = safeNum(yScale.scale(p.value));
    const extras = [
      { displayName: columnLabels.x ?? "Time", value: fmtTime(p.time) },
      { displayName: columnLabels.y ?? "Observed", value: fmtConc(p.value) }
    ];
    if (p.simulated !== null) {
      extras.push({ displayName: columnLabels.y2 ?? "Simulated", value: fmtSim(p.simulated) });
    }
    const tooltip = buildRowTooltip(p.row, columnLabels, extras);

    if (useCanvas) {
      canvasItems.push({
        x: px,
        y: py,
        r: Math.max(1.8, Math.min(4.2, dotR * 0.78)),
        fill: grpColor,
        stroke: dotStroke,
        opacity: 0.72,
        rowIndex: p.row.rowIndex,
        selectionId: p.row.selectionId,
        tooltip
      });
    } else {
      const dot = elSvg("circle", {
        class: "ggbi-vpc-dot",
        cx: px,
        cy: py,
        r: dotR,
        fill: grpColor,
        stroke: dotStroke,
        "stroke-width": 0.7
      });
      attachMarkInteractivity(dot, {
        rowIndex: p.row.rowIndex,
        ariaLabel: `${p.group} t=${fmtTime(p.time)} obs=${fmtConc(p.value)}`,
        selectionId: p.row.selectionId,
        tooltip,
        callbacks,
        theme,
        highContrast,
        baseOpacity: 0.78
      });
      marksGroup.appendChild(dot);
    }
    markCount++;
  }

  panelGroup.appendChild(marksGroup);

  if (useCanvas) {
    renderMode = "hybrid_canvas";
    const c2d = ctx.ensureCanvas(canvasItems.length);
    if (c2d) {
      c2d.save();
      c2d.beginPath();
      c2d.rect(plotRect.x, plotRect.y, plotRect.width, plotRect.height);
      c2d.clip();
      drawCanvasPoints(c2d, canvasItems);
      c2d.restore();
    }
    attachCanvasPointHitOverlay(panelGroup, plotRect, canvasItems, callbacks);
  }

  drawValueDataLabels(
    panelGroup,
    vpc.bins.map((b) => ({
      x: safeNum(xScale.scale(b.time)),
      y: safeNum(yScale.scale(b.obsP50)),
      value: b.obsP50
    })),
    plotRect,
    theme,
    spec.styling,
    highContrast
  );

  // Summary badge: Cmax / Tmax / AUC
  const primary = vpc.groups[0];
  if (primary) {
    const prefix = vpc.groups.length > 1 ? `${primary.group} · ` : "";
    const summaryText = `${prefix}Cmax: ${formatNum(primary.cmax, 2)} | Tmax: ${formatNum(primary.tmax, 2)} | AUC: ${formatNum(primary.aucLast, 1)}`;
    drawSummaryBadge(panelGroup, plotRect, summaryText, "ggbi-vpc-summary-badge", theme, highContrast);
  }

  // Compact legend (left-top) for sim vs obs + clickable groups when multiple exist
  if (!isCompact && plotRect.width >= 320) {
    const lg = elSvg("g", { class: "ggbi-vpc-legend" });
    const lx = plotRect.x + 8;
    const ly = plotRect.y + 12;
    const baseCol = colorByGroup.get(groupNames[0] ?? "All") ?? theme.accent;
    lg.appendChild(
      elSvg("line", {
        x1: safeNum(lx),
        y1: safeNum(ly),
        x2: safeNum(lx + 18),
        y2: safeNum(ly),
        stroke: baseCol,
        "stroke-width": 2.2
      })
    );
    lg.appendChild(
      elSvg(
        "text",
        {
          x: safeNum(lx + 22),
          y: safeNum(ly + 3.5),
          fill: theme.textSecondary,
          "font-family": theme.fontFamily,
          "font-size": 9.5
        },
        "Obs p50 (p5–p95)"
      )
    );
    let nextLy = ly + 14;
    if (vpc.hasSimulated) {
      lg.appendChild(
        elSvg("line", {
          x1: safeNum(lx),
          y1: safeNum(nextLy),
          x2: safeNum(lx + 18),
          y2: safeNum(nextLy),
          stroke: isHC ? (highContrast?.hyperlink ?? baseCol) : baseCol,
          "stroke-width": 1.6,
          "stroke-dasharray": "5,3"
        })
      );
      lg.appendChild(
        elSvg(
          "text",
          {
            x: safeNum(lx + 22),
            y: safeNum(nextLy + 3.5),
            fill: theme.textSecondary,
            "font-family": theme.fontFamily,
            "font-size": 9.5
          },
          "Sim p50 (p5–p95 band)"
        )
      );
      nextLy += 14;
    }
    if (groupNames.length > 1) {
      let gx = lx;
      for (const grp of groupNames.slice(0, 4)) {
        const gLabel = truncateLabel(grp, 12);
        const itemW = gLabel.length * 5.4 + 18;
        if (gx + itemW > plotRect.x + plotRect.width * 0.65 && gx > lx) break;
        const itemG = elSvg("g", { class: "ggbi-legend-item" });
        itemG.appendChild(
          elSvg("circle", {
            cx: safeNum(gx + 4),
            cy: safeNum(nextLy),
            r: 3.2,
            fill: colorByGroup.get(grp) ?? theme.accent
          })
        );
        itemG.appendChild(
          elSvg(
            "text",
            {
              x: safeNum(gx + 10),
              y: safeNum(nextLy + 3.2),
              fill: theme.textSecondary,
              "font-family": theme.fontFamily,
              "font-size": 9
            },
            gLabel
          )
        );
        attachLegendSelection(itemG, grp, idsByGroup.get(grp) ?? [], callbacks);
        lg.appendChild(itemG);
        gx += itemW;
      }
    }
    panelGroup.appendChild(lg);
  }

  drawCustomReferenceLines(
    panelGroup,
    plotRect,
    theme,
    spec.styling,
    { xScale: (v) => xScale.scale(v), yScale: (v) => yScale.scale(v) },
    highContrast
  );

  return { renderMode, markCount, visibleLabelCount: 1 };
}

function renderSpiderMode<TSelectionId>(
  ctx: PanelRenderContext<TSelectionId>,
  plotRect: GGPanelRect
): PanelRenderResult {
  const { panelGroup, rows, spec, theme, columnLabels, columnFormats, highContrast, callbacks, clipId } = ctx;
  const isCompact = plotRect.width < 280 || plotRect.height < 160;
  const isHC = Boolean(highContrast?.isHighContrast);

  interface ParsedSpiderRow {
    row: GGDataRow<TSelectionId>;
    subject: string;
    time: number;
    pctChange: number;
    group: string | null;
  }

  const parsed: ParsedSpiderRow[] = [];
  const repRowBySubject = new Map<string, GGDataRow<TSelectionId>>();

  for (const row of rows) {
    const time = toNumericX(row.x);
    if (time === null || typeof row.y !== "number" || !Number.isFinite(row.y)) {
      continue;
    }
    const rawSubj =
      row.label !== null && row.label !== undefined && String(row.label).trim() !== ""
        ? String(row.label).trim()
        : row.facetCol !== null && row.facetCol !== undefined && String(row.facetCol).trim() !== ""
          ? String(row.facetCol).trim()
          : row.color !== null && row.color !== undefined && String(row.color).trim() !== ""
            ? String(row.color).trim()
            : `Subject-${row.rowIndex}`;
    const group =
      row.color !== null && row.color !== undefined && String(row.color).trim() !== ""
        ? String(row.color).trim()
        : null;
    parsed.push({ row, subject: rawSubj, time, pctChange: row.y, group });
    if (!repRowBySubject.has(rawSubj)) {
      repRowBySubject.set(rawSubj, row);
    }
  }

  if (parsed.length === 0) {
    return renderEmpty(
      ctx as PanelRenderContext<unknown>,
      plotRect,
      columnLabels.x ?? "Time",
      columnLabels.y ?? "% Change from Baseline",
      "Bind Time (X), % Change (Y), and Subject (Label)"
    );
  }

  const spiderInputs: SpiderInputRow[] = parsed.map((p) => ({
    subject: p.subject,
    time: p.time,
    pctChange: p.pctChange,
    group: p.group
  }));
  const spider = computeOncologySpider(spiderInputs);

  const allTimes = [0];
  const allPct = [-35, 25];
  for (const traj of spider.trajectories) {
    for (const pt of traj.points) {
      allTimes.push(pt.time);
      allPct.push(pt.pctChange);
    }
  }

  const xDomain = extentOf(allTimes, 0.04);
  const rawYDomain = extentOf(allPct, 0.08);
  const yDomain: [number, number] = [rawYDomain[0], rawYDomain[1] + (rawYDomain[1] - rawYDomain[0]) * 0.1];

  const xScale = createLinearScale(xDomain, [plotRect.x, plotRect.x + plotRect.width]);
  const yScale = createStyledYScale(yDomain, plotRect.y + plotRect.height, plotRect.y, spec.styling);

  const fmtTime = (v: number): string => formatRoleValue("x", v, 1, columnFormats?.x);
  const fmtPct = (v: number): string =>
    columnFormats?.y ? formatRoleValue("y", v, 1, columnFormats.y) : `${formatNum(v, 1)}%`;

  drawAxesAndGrid(panelGroup, plotRect, theme, {
    xTicks: buildNumericTicks(xScale, plotRect.width, 1, columnFormats?.x),
    yTicks: buildNumericTicks(yScale, plotRect.height, 0, columnFormats?.y),
    xTitle: ctx.panelCount === 1 ? (columnLabels.x ?? "Time") : undefined,
    yTitle: ctx.panelCount === 1 ? (columnLabels.y ?? "% Change from Baseline") : undefined
  });

  // Baseline 0% + RECIST -30% (PR) & +20% (PD) reference lines
  const refGroup = elSvg("g", { class: "ggbi-spider-ref-lines" });
  const yZero = safeNum(yScale.scale(0));
  refGroup.appendChild(
    elSvg("line", {
      class: "ggbi-spider-ref-zero",
      x1: safeNum(plotRect.x),
      y1: yZero,
      x2: safeNum(plotRect.x + plotRect.width),
      y2: yZero,
      stroke: isHC ? (highContrast?.foreground ?? "#FFFFFF") : theme.axisLine,
      "stroke-width": 1,
      opacity: 0.55
    })
  );

  const prColor = isHC ? (highContrast?.good ?? highContrast?.foreground ?? "#FFFFFF") : "#009E73";
  const pdColor = isHC ? (highContrast?.bad ?? highContrast?.foreground ?? "#FFFFFF") : "#D55E00";
  const yPr = safeNum(yScale.scale(-30));
  const yPd = safeNum(yScale.scale(20));

  refGroup.appendChild(
    elSvg("line", {
      class: "ggbi-spider-ref-pr",
      x1: safeNum(plotRect.x),
      y1: yPr,
      x2: safeNum(plotRect.x + plotRect.width),
      y2: yPr,
      stroke: prColor,
      "stroke-width": 1.3,
      "stroke-dasharray": "6,4"
    })
  );
  refGroup.appendChild(
    elSvg(
      "text",
      {
        class: "ggbi-spider-ref-label",
        x: safeNum(plotRect.x + plotRect.width - 4),
        y: safeNum(yPr + 10),
        fill: prColor,
        "font-family": theme.fontFamily,
        "font-size": isCompact ? 7.5 : 9,
        "font-weight": "600",
        "text-anchor": "end"
      },
      "PR -30%"
    )
  );

  refGroup.appendChild(
    elSvg("line", {
      class: "ggbi-spider-ref-pd",
      x1: safeNum(plotRect.x),
      y1: yPd,
      x2: safeNum(plotRect.x + plotRect.width),
      y2: yPd,
      stroke: pdColor,
      "stroke-width": 1.3,
      "stroke-dasharray": "6,4"
    })
  );
  refGroup.appendChild(
    elSvg(
      "text",
      {
        class: "ggbi-spider-ref-label",
        x: safeNum(plotRect.x + plotRect.width - 4),
        y: safeNum(yPd - 4),
        fill: pdColor,
        "font-family": theme.fontFamily,
        "font-size": isCompact ? 7.5 : 9,
        "font-weight": "600",
        "text-anchor": "end"
      },
      "PD +20%"
    )
  );
  panelGroup.appendChild(refGroup);

  const marksGroup = elSvg("g", {
    class: "ggbi-marks ggbi-spider-marks",
    "clip-path": `url(#${clipId})`
  });

  const respBySubject = new Map<string, SpiderResponse>();
  const idsByResponse = new Map<SpiderResponse, TSelectionId[]>();
  const useCanvas = parsed.length > ctx.canvasThreshold || spider.trajectories.length > ctx.canvasThreshold;
  let renderMode: "svg" | "hybrid_canvas" = "svg";
  const c2d = useCanvas ? ctx.ensureCanvas(parsed.length + spider.trajectories.length) : null;
  let markCount = 0;

  if (useCanvas) {
    renderMode = "hybrid_canvas";
  }

  if (c2d) {
    c2d.save();
    c2d.beginPath();
    c2d.rect(plotRect.x, plotRect.y, plotRect.width, plotRect.height);
    c2d.clip();
    c2d.lineJoin = "round";
    c2d.lineCap = "round";
    c2d.globalAlpha = isHC ? 0.95 : 0.72;
  }

  for (const traj of spider.trajectories) {
    respBySubject.set(traj.subject, traj.response);
    const style = getSpiderResponseStyle(traj.response, theme.isDark, highContrast);
    const sampled =
      traj.points.length > LTTB_THRESHOLD
        ? lttbDownsample(traj.points, (pt) => pt.time, (pt) => pt.pctChange, LTTB_THRESHOLD)
        : traj.points;
    const pts = sampled.map((pt) => ({
      x: xScale.scale(pt.time),
      y: yScale.scale(pt.pctChange)
    }));

    if (useCanvas) {
      if (c2d && pts.length >= 2) {
        c2d.strokeStyle = style.color;
        c2d.lineWidth = style.width;
        c2d.setLineDash(parseDashArray(style.dash));
        c2d.beginPath();
        c2d.moveTo(safeNum(pts[0].x), safeNum(pts[0].y));
        for (let i = 1; i < pts.length; i++) {
          c2d.lineTo(safeNum(pts[i].x), safeNum(pts[i].y));
        }
        c2d.stroke();
      }
    } else {
      const pathEl = elSvg("path", {
        class: "ggbi-spider-trajectory",
        "data-response": traj.response,
        "data-subject": traj.subject,
        d: buildLinePath(pts),
        fill: "none",
        stroke: style.color,
        "stroke-width": style.width,
        "stroke-dasharray": style.dash || undefined,
        "stroke-linejoin": "round",
        "stroke-linecap": "round"
      });
      const repRow = repRowBySubject.get(traj.subject);
      if (repRow) {
        attachMarkInteractivity(pathEl, {
          rowIndex: repRow.rowIndex,
          ariaLabel: `${traj.subject} (${traj.response}): best ${formatNum(traj.bestPctChange, 1)}%`,
          selectionId: repRow.selectionId,
          tooltip: {
            items: [
              { displayName: "Subject", value: traj.subject },
              { displayName: "Best Response", value: traj.response },
              { displayName: "Best % Change", value: fmtPct(traj.bestPctChange) },
              { displayName: "Last % Change", value: fmtPct(traj.lastPctChange) }
            ],
            selectionId: repRow.selectionId
          },
          callbacks,
          theme,
          highContrast,
          baseOpacity: 0.85
        });
      }
      marksGroup.appendChild(pathEl);
    }
    markCount++;
  }

  // Interactive observation dots
  const dotR = isCompact ? 2.2 : 3.0;
  const dotStroke = isHC ? (highContrast?.background ?? "#000000") : theme.panelBackground;
  const canvasItems: CanvasPointItem<TSelectionId>[] = [];
  for (const p of parsed) {
    const resp = respBySubject.get(p.subject) ?? "SD";
    const respIds = idsByResponse.get(resp);
    if (respIds) {
      respIds.push(p.row.selectionId);
    } else {
      idsByResponse.set(resp, [p.row.selectionId]);
    }
    const style = getSpiderResponseStyle(resp, theme.isDark, highContrast);
    const px = safeNum(xScale.scale(p.time));
    const py = safeNum(yScale.scale(p.pctChange));
    const tooltip = buildRowTooltip(p.row, columnLabels, [
      { displayName: "Subject", value: p.subject },
      { displayName: "Best Response", value: resp },
      { displayName: columnLabels.x ?? "Time", value: fmtTime(p.time) },
      { displayName: columnLabels.y ?? "% Change", value: fmtPct(p.pctChange) }
    ]);

    if (useCanvas) {
      canvasItems.push({
        x: px,
        y: py,
        r: Math.max(1.6, Math.min(3.8, dotR * 0.78)),
        fill: style.color,
        stroke: dotStroke,
        opacity: 0.82,
        rowIndex: p.row.rowIndex,
        selectionId: p.row.selectionId,
        tooltip
      });
    } else {
      const dot = elSvg("circle", {
        class: "ggbi-spider-point",
        "data-response": resp,
        cx: px,
        cy: py,
        r: dotR,
        fill: style.color,
        stroke: dotStroke,
        "stroke-width": 0.7
      });
      attachMarkInteractivity(dot, {
        rowIndex: p.row.rowIndex,
        ariaLabel: `${p.subject} t=${fmtTime(p.time)} ${fmtPct(p.pctChange)} (${resp})`,
        selectionId: p.row.selectionId,
        tooltip,
        callbacks,
        theme,
        highContrast,
        baseOpacity: 0.9
      });
      marksGroup.appendChild(dot);
    }
    markCount++;
  }

  panelGroup.appendChild(marksGroup);

  if (useCanvas) {
    if (c2d) {
      c2d.setLineDash([]);
      drawCanvasPoints(c2d, canvasItems);
      c2d.restore();
    }
    attachCanvasPointHitOverlay(panelGroup, plotRect, canvasItems, callbacks);
  }

  drawValueDataLabels(
    panelGroup,
    spider.trajectories
      .filter((t) => t.points.length > 0)
      .map((t) => {
        const last = t.points[t.points.length - 1];
        return {
          x: safeNum(xScale.scale(last.time)),
          y: safeNum(yScale.scale(last.pctChange)),
          value: `${formatNum(last.pctChange, 0)}%`
        };
      }),
    plotRect,
    theme,
    spec.styling,
    highContrast
  );

  // ORR% & PD% badge
  const summaryText = `n=${spider.summary.nSubjects} | ORR: ${formatNum(spider.summary.orrPct, 1)}% | PD: ${formatNum(spider.summary.pdPct, 1)}%`;
  drawSummaryBadge(panelGroup, plotRect, summaryText, "ggbi-spider-summary-badge", theme, highContrast);

  // Compact clickable CR/PR/SD/PD legend
  if (!isCompact && plotRect.width >= 320) {
    const items: SpiderResponse[] = ["CR", "PR", "SD", "PD"];
    const lg = elSvg("g", { class: "ggbi-spider-legend" });
    let lx = plotRect.x + 8;
    const ly = plotRect.y + 12;
    for (const r of items) {
      const st = getSpiderResponseStyle(r, theme.isDark, highContrast);
      const itemG = elSvg("g", { class: "ggbi-legend-item" });
      itemG.appendChild(
        elSvg("line", {
          x1: safeNum(lx),
          y1: safeNum(ly),
          x2: safeNum(lx + 14),
          y2: safeNum(ly),
          stroke: st.color,
          "stroke-width": st.width,
          "stroke-dasharray": st.dash || undefined
        })
      );
      const count = spider.summary.responseCounts[r];
      itemG.appendChild(
        elSvg(
          "text",
          {
            x: safeNum(lx + 18),
            y: safeNum(ly + 3.2),
            fill: theme.textSecondary,
            "font-family": theme.fontFamily,
            "font-size": 9
          },
          `${r}(${count})`
        )
      );
      attachLegendSelection(itemG, r, idsByResponse.get(r) ?? [], callbacks);
      lg.appendChild(itemG);
      lx += 48;
    }
    panelGroup.appendChild(lg);
  }

  drawCustomReferenceLines(
    panelGroup,
    plotRect,
    theme,
    spec.styling,
    { xScale: (v) => xScale.scale(v), yScale: (v) => yScale.scale(v) },
    highContrast
  );

  return { renderMode, markCount, visibleLabelCount: 1 };
}

export function renderPkpdVpcSpider<TSelectionId>(
  ctx: PanelRenderContext<TSelectionId>
): PanelRenderResult {
  const isCompact = ctx.panelRect.width < 320 || ctx.panelRect.height < 210;
  const plotRect = resolvePlotRect(ctx.panelRect, isCompact);
  const mode = ctx.spec.clinicalV4?.pkpdMode ?? "vpc";
  if (mode === "spider") {
    return renderSpiderMode(ctx, plotRect);
  }
  return renderVpcMode(ctx, plotRect);
}
