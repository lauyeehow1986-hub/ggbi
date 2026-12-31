import {
  DEFAULT_GG_RELIABILITY_V5_CONFIG,
  createLinearScale,
  type GGDataRow,
  type GGPanelRect
} from "@ggbi/core";
import {
  computeIshikawaDiagram,
  computeOeeBreakdown,
  computeRulTrajectory,
  type IshikawaCauseInput,
  type OeeClassification,
  type OeeRowInput,
  type RulRowInput
} from "@ggbi/reliability";
import {
  attachMarkInteractivity,
  buildAreaPath,
  buildLinePath,
  buildNumericTicks,
  createStyledYScale,
  drawAxesAndGrid,
  drawCustomReferenceLines,
  elSvg,
  extentOf,
  formatNum,
  getHighContrastSeriesColor,
  getStatusPalette,
  safeNum,
  toNumericX,
  truncateLabel,
  type AxisTick
} from "./svgHelpers";
import type { PanelRenderContext, PanelRenderResult } from "./types";

function drawEmpty(
  ctx: PanelRenderContext<unknown>,
  message: string,
  withAxes = false
): PanelRenderResult {
  const { panelGroup, panelRect, theme } = ctx;
  const isCompact = panelRect.width < 320 || panelRect.height < 160;
  if (withAxes) {
    drawAxesAndGrid(panelGroup, panelRect, theme, { xTitle: "", yTitle: "" });
  } else {
    panelGroup.appendChild(
      elSvg("rect", {
        class: "ggbi-panel-bg",
        x: safeNum(panelRect.x),
        y: safeNum(panelRect.y),
        width: Math.max(0, safeNum(panelRect.width)),
        height: Math.max(0, safeNum(panelRect.height)),
        fill: theme.panelBackground,
        stroke: theme.panelBorderWidth > 0 ? theme.panelBorder : "none",
        "stroke-width": theme.panelBorderWidth
      })
    );
  }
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

function appendClipPath(defs: SVGDefsElement, id: string, rect: GGPanelRect): void {
  const cp = elSvg("clipPath", { id });
  cp.appendChild(
    elSvg("rect", {
      x: safeNum(rect.x),
      y: safeNum(rect.y),
      width: Math.max(0, safeNum(rect.width)),
      height: Math.max(0, safeNum(rect.height))
    })
  );
  defs.appendChild(cp);
}

function extractNumericExtra(row: GGDataRow<unknown>, pattern: RegExp): number | undefined {
  for (let i = 0; i < row.tooltipExtras.length; i++) {
    const extra = row.tooltipExtras[i];
    if (pattern.test(extra.displayName)) {
      const parsed = Number(extra.value.replace(/[,$\s%]/g, ""));
      if (Number.isFinite(parsed)) {
        return parsed;
      }
    }
  }
  return undefined;
}

function strOf(v: unknown): string {
  if (v === null || v === undefined) return "";
  if (v instanceof Date && Number.isFinite(v.getTime())) {
    return v.toISOString().slice(0, 10);
  }
  return String(v).trim();
}

function formatOeeTier(cls: OeeClassification): { label: string; glyph: string } {
  if (cls === "world_class") return { label: "World-Class", glyph: "▲" };
  if (cls === "good") return { label: "Good", glyph: "●" };
  return { label: "Needs Improvement", glyph: "▼" };
}

function renderOeeMode<TSelectionId>(
  ctx: PanelRenderContext<TSelectionId>
): PanelRenderResult {
  const { panelGroup, panelRect, rows, spec, theme, highContrast, callbacks } = ctx;
  const isCompact = panelRect.width < 320 || panelRect.height < 160;
  const hc = Boolean(highContrast?.isHighContrast);
  const status = getStatusPalette(theme, highContrast);

  const oeeInputs: OeeRowInput[] = [];
  const validRows: GGDataRow<TSelectionId>[] = [];

  // Support component rows (x="Availability"/"Performance"/"Quality", y=value) OR per-line rows
  let componentMode = false;
  for (let i = 0; i < rows.length; i++) {
    const key = (strOf(rows[i].x) || strOf(rows[i].label)).toLowerCase();
    if (/^(availability|performance|quality|oee)$/.test(key)) {
      componentMode = true;
      break;
    }
  }

  if (componentMode) {
    let availability: number | undefined;
    let performance: number | undefined;
    let quality: number | undefined;
    let oee: number | undefined;
    for (let i = 0; i < rows.length; i++) {
      const r = rows[i];
      if (typeof r.y !== "number" || !Number.isFinite(r.y)) continue;
      const key = (strOf(r.x) || strOf(r.label)).toLowerCase();
      if (/^avail/.test(key)) availability = r.y;
      else if (/^perf/.test(key)) performance = r.y;
      else if (/^qual/.test(key)) quality = r.y;
      else if (/^oee/.test(key)) oee = r.y;
      validRows.push(r);
    }
    if (validRows.length > 0) {
      oeeInputs.push({
        label: "Line",
        availability,
        performance,
        quality,
        oee
      });
    }
  } else {
    for (let i = 0; i < rows.length; i++) {
      const r = rows[i];
      const lbl = strOf(r.label) || strOf(r.x) || `Line ${i + 1}`;
      const avail =
        extractNumericExtra(r as GGDataRow<unknown>, /avail/i) ??
        (typeof r.y === "number" && Number.isFinite(r.y) ? r.y : undefined);
      const perf =
        extractNumericExtra(r as GGDataRow<unknown>, /perf/i) ??
        (typeof r.y2 === "number" && Number.isFinite(r.y2) ? r.y2 : undefined);
      const qual =
        extractNumericExtra(r as GGDataRow<unknown>, /qual/i) ??
        (typeof r.size === "number" && Number.isFinite(r.size) ? r.size : undefined);
      const oeeVal = extractNumericExtra(r as GGDataRow<unknown>, /^oee$/i);
      if (avail === undefined && perf === undefined && qual === undefined && oeeVal === undefined) {
        continue;
      }
      oeeInputs.push({
        label: lbl,
        availability: avail,
        performance: perf,
        quality: qual,
        oee: oeeVal
      });
      validRows.push(r);
    }
  }

  if (oeeInputs.length === 0) {
    return drawEmpty(
      ctx as PanelRenderContext<unknown>,
      "Bind Availability (Y), Performance (Y2), Quality (Size) or component rows",
      true
    );
  }

  const result = computeOeeBreakdown(oeeInputs);
  const s = result.summary;

  const badgeH = isCompact ? 15 : 20;
  const chartRect: GGPanelRect = {
    x: panelRect.x,
    y: panelRect.y + badgeH,
    width: Math.max(30, panelRect.width),
    height: Math.max(24, panelRect.height - badgeH)
  };

  interface StepDef {
    label: string;
    shortLabel: string;
    start: number;
    end: number;
    kind: "total" | "loss";
    value: number;
  }

  const afterA = 100 - s.availabilityLossPct;
  const afterP = afterA - s.performanceLossPct;
  const afterQ = afterP - s.qualityLossPct;

  const steps: StepDef[] = [
    { label: "100% Ideal", shortLabel: "Ideal", start: 0, end: 100, kind: "total", value: 100 },
    {
      label: "-Availability",
      shortLabel: "-Avail",
      start: afterA,
      end: 100,
      kind: "loss",
      value: -s.availabilityLossPct
    },
    {
      label: "-Performance",
      shortLabel: "-Perf",
      start: afterP,
      end: afterA,
      kind: "loss",
      value: -s.performanceLossPct
    },
    {
      label: "-Quality",
      shortLabel: "-Qual",
      start: afterQ,
      end: afterP,
      kind: "loss",
      value: -s.qualityLossPct
    }
  ];
  if (Math.abs(s.residualLossPct) > 0.1) {
    steps.push({
      label: "-Residual",
      shortLabel: "-Res",
      start: s.oeePct,
      end: afterQ,
      kind: "loss",
      value: -s.residualLossPct
    });
  }
  steps.push({ label: "OEE", shortLabel: "OEE", start: 0, end: s.oeePct, kind: "total", value: s.oeePct });

  const yScale = createStyledYScale([0, 108], chartRect.y + chartRect.height, chartRect.y, spec.styling);
  const slotW = chartRect.width / steps.length;
  const barW = Math.max(10, Math.min(82, slotW * 0.62));
  const xTicks: AxisTick[] = steps.map((st, idx) => ({
    pos: safeNum(chartRect.x + slotW * (idx + 0.5)),
    label: isCompact ? st.shortLabel : st.label
  }));

  drawAxesAndGrid(panelGroup, chartRect, theme, {
    xTicks,
    yTicks: buildNumericTicks(yScale, chartRect.height, 0, ctx.columnFormats?.y),
    xTitle: undefined,
    yTitle: isCompact ? undefined : "% of Ideal Time",
    showXGrid: false,
    showYGrid: true
  });

  // World-class 85% reference line
  const y85 = safeNum(yScale.scale(85));
  panelGroup.appendChild(
    elSvg("line", {
      class: "ggbi-oee-world-class-line",
      x1: safeNum(chartRect.x),
      y1: y85,
      x2: safeNum(chartRect.x + chartRect.width),
      y2: y85,
      stroke: hc ? (highContrast?.good ?? highContrast?.foreground ?? "#00FF00") : status.ok,
      "stroke-width": 1.1,
      "stroke-dasharray": "4,3",
      opacity: 0.8
    })
  );

  const tier = formatOeeTier(s.classification);
  const oeeColor =
    s.classification === "world_class"
      ? status.ok
      : s.classification === "good"
        ? status.warning
        : status.alarm;
  const idealColor = hc ? (highContrast?.foreground ?? "#FFFFFF") : status.accent;
  const lossColor = hc ? (highContrast?.bad ?? highContrast?.foreground ?? "#FF00FF") : "#D55E00";

  let markCount = 0;
  let visibleLabelCount = 0;

  for (let i = 0; i < steps.length; i++) {
    const st = steps[i];
    const cx = chartRect.x + slotW * (i + 0.5);
    const yTop = safeNum(yScale.scale(Math.max(st.start, st.end)));
    const yBot = safeNum(yScale.scale(Math.min(st.start, st.end)));
    const h = Math.max(1.5, yBot - yTop);
    const fill =
      st.kind === "loss"
        ? lossColor
        : i === 0
          ? idealColor
          : hc
            ? (highContrast?.hyperlink ?? highContrast?.foreground ?? "#FFFF00")
            : oeeColor;

    // Connector line from previous step
    if (i > 0) {
      const prev = steps[i - 1];
      const connLevel = i === steps.length - 1 ? st.end : prev.kind === "total" ? prev.end : prev.start;
      const cyConn = safeNum(yScale.scale(connLevel));
      panelGroup.appendChild(
        elSvg("line", {
          class: "ggbi-oee-connector",
          x1: safeNum(chartRect.x + slotW * (i - 0.5) + barW * 0.5),
          y1: cyConn,
          x2: safeNum(cx - barW * 0.5),
          y2: cyConn,
          stroke: theme.textMuted,
          "stroke-width": 1,
          "stroke-dasharray": "2,2"
        })
      );
    }

    const rect = elSvg("rect", {
      class: `ggbi-oee-bar ggbi-oee-${st.kind}`,
      x: safeNum(cx - barW * 0.5),
      y: yTop,
      width: safeNum(barW),
      height: safeNum(h),
      rx: 2,
      fill,
      stroke: hc ? (highContrast?.foreground ?? "#FFFFFF") : "none",
      "stroke-width": hc ? 1 : 0
    });

    const repRow = validRows[Math.min(i, validRows.length - 1)];
    attachMarkInteractivity(rect, {
      rowIndex: i,
      ariaLabel: `${st.label}: ${formatNum(st.value, 1)}%`,
      selectionId: repRow.selectionId,
      tooltip: {
        items: [
          { displayName: "Step", value: st.label },
          { displayName: "Impact", value: `${formatNum(st.value, 1)}%` },
          { displayName: "Overall OEE", value: `${formatNum(s.oeePct, 1)}% (${tier.label})` }
        ],
        selectionId: repRow.selectionId
      },
      callbacks,
      theme,
      highContrast,
      baseOpacity: 0.92
    });
    panelGroup.appendChild(rect);
    markCount++;

    // Value label
    const valStr = `${formatNum(st.value, 1)}%`;
    panelGroup.appendChild(
      elSvg(
        "text",
        {
          class: "ggbi-oee-value-label",
          x: safeNum(cx),
          y: safeNum(Math.max(chartRect.y + 9, yTop - 4)),
          fill: theme.textPrimary,
          "font-family": theme.fontFamily,
          "font-size": isCompact ? 7.5 : 9,
          "font-weight": "600",
          "text-anchor": "middle"
        },
        valStr
      )
    );
    visibleLabelCount++;
  }

  drawCustomReferenceLines(
    panelGroup,
    chartRect,
    theme,
    spec.styling,
    { yScale: (v) => yScale.scale(v) },
    highContrast
  );

  // Tier badge
  const badgeText = isCompact
    ? `${tier.glyph} ${formatNum(s.oeePct, 1)}%`
    : `${tier.glyph} ${tier.label}  ·  OEE: ${formatNum(s.oeePct, 1)}%  (A:${formatNum(s.availabilityPct, 1)}% · P:${formatNum(s.performancePct, 1)}% · Q:${formatNum(s.qualityPct, 1)}%)`;
  panelGroup.appendChild(
    elSvg(
      "text",
      {
        class: "ggbi-summary-badge",
        x: safeNum(panelRect.x + panelRect.width),
        y: safeNum(panelRect.y + (isCompact ? 9 : 12)),
        fill: hc ? (highContrast?.foreground ?? "#FFFFFF") : oeeColor,
        "font-family": theme.fontFamily,
        "font-size": isCompact ? 8 : Math.min(10.5, theme.fontSizeLabel),
        "font-weight": "700",
        "text-anchor": "end"
      },
      truncateLabel(badgeText, isCompact ? 24 : 84)
    )
  );
  visibleLabelCount++;

  return { renderMode: "svg", markCount, visibleLabelCount };
}

function renderIshikawaMode<TSelectionId>(
  ctx: PanelRenderContext<TSelectionId>
): PanelRenderResult {
  const { panelGroup, panelRect, rows, spec, theme, columnLabels, highContrast, callbacks } = ctx;
  const isCompact = panelRect.width < 320 || panelRect.height < 160;
  const hc = Boolean(highContrast?.isHighContrast);
  const status = getStatusPalette(theme, highContrast);

  const inputs: IshikawaCauseInput[] = [];
  const rowByCause = new Map<string, GGDataRow<TSelectionId>>();

  for (let i = 0; i < rows.length; i++) {
    const r = rows[i];
    const category = strOf(r.color) || strOf(r.x);
    const cause = strOf(r.label) || (strOf(r.color) ? strOf(r.x) : "");
    if (!category || !cause) continue;
    const weight =
      typeof r.y === "number" && Number.isFinite(r.y)
        ? r.y
        : typeof r.size === "number" && Number.isFinite(r.size)
          ? r.size
          : 1;
    inputs.push({ category, cause, weight });
    if (!rowByCause.has(cause)) {
      rowByCause.set(cause, r);
    }
  }

  if (inputs.length === 0) {
    return drawEmpty(
      ctx as PanelRenderContext<unknown>,
      "Bind Category 6M (Color/X), Cause (Label), Weight (Y/Size)",
      false
    );
  }

  const diagram = computeIshikawaDiagram(inputs);
  if (diagram.ribs.length === 0) {
    return drawEmpty(ctx as PanelRenderContext<unknown>, "No valid Ishikawa causes", false);
  }

  panelGroup.appendChild(
    elSvg("rect", {
      class: "ggbi-panel-bg",
      x: safeNum(panelRect.x),
      y: safeNum(panelRect.y),
      width: Math.max(0, safeNum(panelRect.width)),
      height: Math.max(0, safeNum(panelRect.height)),
      fill: theme.panelBackground,
      stroke: theme.panelBorderWidth > 0 ? theme.panelBorder : "none",
      "stroke-width": theme.panelBorderWidth
    })
  );

  const badgeH = isCompact ? 14 : 20;
  const effectW = isCompact ? 56 : Math.min(116, panelRect.width * 0.16);
  const effectH = isCompact ? 28 : 42;
  const spineStartX = panelRect.x + (isCompact ? 14 : 28);
  const spineEndX = panelRect.x + panelRect.width - effectW - 10;
  const spineY = panelRect.y + badgeH + (panelRect.height - badgeH) * 0.5;
  const ribSpanX = Math.max(40, spineEndX - spineStartX - (isCompact ? 16 : 36));
  const ribH = Math.max(24, (panelRect.height - badgeH) * 0.38);
  const slantDx = Math.max(16, Math.min(44, ribSpanX * 0.14));

  const spineColor = hc ? (highContrast?.foreground ?? "#FFFFFF") : theme.textPrimary;

  // Main horizontal fishbone spine
  panelGroup.appendChild(
    elSvg("line", {
      class: "ggbi-ishikawa-spine",
      x1: safeNum(spineStartX),
      y1: safeNum(spineY),
      x2: safeNum(spineEndX),
      y2: safeNum(spineY),
      stroke: spineColor,
      "stroke-width": isCompact ? 2 : 2.8
    })
  );
  // Spine arrowhead into Effect box
  panelGroup.appendChild(
    elSvg("path", {
      d: `M${safeNum(spineEndX - 8)},${safeNum(spineY - 5)} L${safeNum(spineEndX)},${safeNum(spineY)} L${safeNum(spineEndX - 8)},${safeNum(spineY + 5)} Z`,
      fill: spineColor
    })
  );

  // Effect box (fish head)
  const effectLabel = spec.styling?.customYTitle?.trim() || columnLabels.y || "Effect";
  panelGroup.appendChild(
    elSvg("rect", {
      class: "ggbi-ishikawa-effect-box",
      x: safeNum(spineEndX + 2),
      y: safeNum(spineY - effectH * 0.5),
      width: safeNum(effectW),
      height: safeNum(effectH),
      rx: 6,
      fill: hc ? (highContrast?.background ?? "#000000") : status.accent,
      stroke: hc ? (highContrast?.hyperlink ?? highContrast?.foreground ?? "#FFFF00") : "none",
      "stroke-width": hc ? 2 : 0
    })
  );
  panelGroup.appendChild(
    elSvg(
      "text",
      {
        class: "ggbi-ishikawa-effect-label",
        x: safeNum(spineEndX + 2 + effectW * 0.5),
        y: safeNum(spineY + 3.5),
        fill: hc ? (highContrast?.foreground ?? "#FFFFFF") : "#FFFFFF",
        "font-family": theme.fontFamily,
        "font-size": isCompact ? 8 : Math.min(10.5, theme.fontSizeLabel),
        "font-weight": "700",
        "text-anchor": "middle"
      },
      truncateLabel(effectLabel, isCompact ? 8 : 15)
    )
  );

  let markCount = 0;
  let visibleLabelCount = 1;
  const maxCausesPerRib = isCompact ? 2 : Math.max(2, Math.min(5, Math.floor(ribH / 16)));
  const fontSize = isCompact ? 7 : Math.min(9.5, theme.fontSizeLabel);

  for (let ri = 0; ri < diagram.ribs.length; ri++) {
    const rib = diagram.ribs[ri];
    const baseX = safeNum(spineStartX + 18 + rib.spineX * ribSpanX);
    const tipX = safeNum(Math.max(panelRect.x + 12, baseX - slantDx));
    const isTop = rib.side === "top";
    const tipY = safeNum(isTop ? spineY - ribH : spineY + ribH);
    const ribColor = hc
      ? (highContrast?.foreground ?? "#FFFFFF")
      : getHighContrastSeriesColor(spec.palette, ri, diagram.ribs.length, theme.isDark);

    // Diagonal rib line
    panelGroup.appendChild(
      elSvg("line", {
        class: `ggbi-ishikawa-rib ggbi-ishikawa-${rib.side}`,
        x1: baseX,
        y1: safeNum(spineY),
        x2: tipX,
        y2: tipY,
        stroke: ribColor,
        "stroke-width": isCompact ? 1.5 : 2
      })
    );

    // Category pill header
    const pillW = Math.max(40, Math.min(96, rib.category.length * (fontSize * 0.62) + 14));
    const pillH = isCompact ? 13 : 17;
    const pillY = safeNum(isTop ? tipY - pillH - 1 : tipY + 1);
    const pillX = safeNum(Math.max(panelRect.x + 2, Math.min(spineEndX - pillW, tipX - pillW * 0.5)));

    panelGroup.appendChild(
      elSvg("rect", {
        class: "ggbi-ishikawa-category-box",
        x: pillX,
        y: pillY,
        width: safeNum(pillW),
        height: safeNum(pillH),
        rx: 3,
        fill: hc ? (highContrast?.background ?? "#000000") : ribColor,
        stroke: hc ? ribColor : "none",
        "stroke-width": hc ? 1.2 : 0
      })
    );
    panelGroup.appendChild(
      elSvg(
        "text",
        {
          class: "ggbi-ishikawa-category-label",
          x: safeNum(pillX + pillW * 0.5),
          y: safeNum(pillY + pillH * 0.5 + (isCompact ? 2.5 : 3.2)),
          fill: hc ? (highContrast?.foreground ?? "#FFFFFF") : "#FFFFFF",
          "font-family": theme.fontFamily,
          "font-size": isCompact ? 7 : 8.5,
          "font-weight": "700",
          "text-anchor": "middle"
        },
        truncateLabel(rib.category, isCompact ? 10 : 14)
      )
    );
    visibleLabelCount++;

    // Horizontal cause sub-branches (weighted & sorted desc by computeIshikawaDiagram)
    const shownCount = Math.min(rib.causes.length, maxCausesPerRib);
    for (let ci = 0; ci < shownCount; ci++) {
      const cause = rib.causes[ci];
      const frac = (ci + 0.65) / (shownCount + 0.4);
      const anchorX = safeNum(tipX + (baseX - tipX) * frac);
      const anchorY = safeNum(tipY + (spineY - tipY) * frac);
      const twigLen = isCompact ? 12 : 24;
      const twigX1 = safeNum(Math.max(panelRect.x + 2, anchorX - twigLen));

      const twig = elSvg("line", {
        class: "ggbi-ishikawa-cause-twig",
        x1: twigX1,
        y1: anchorY,
        x2: anchorX,
        y2: anchorY,
        stroke: ribColor,
        "stroke-width": 1.1
      });
      const causeRow = rowByCause.get(cause.cause) ?? rows[0];
      attachMarkInteractivity(twig, {
        rowIndex: markCount,
        ariaLabel: `${rib.category} — ${cause.cause}: weight ${formatNum(cause.weight, 1)}`,
        selectionId: causeRow.selectionId,
        tooltip: {
          items: [
            { displayName: "Category (6M)", value: rib.category },
            { displayName: "Cause", value: cause.cause },
            { displayName: "Weight", value: formatNum(cause.weight, 1) },
            { displayName: "Share", value: `${formatNum(cause.share * 100, 1)}%` }
          ],
          selectionId: causeRow.selectionId
        },
        callbacks,
        theme,
        highContrast,
        baseOpacity: 0.92
      });
      panelGroup.appendChild(twig);

      const labelEl = elSvg(
        "text",
        {
          class: "ggbi-ishikawa-cause-label",
          x: safeNum(twigX1 - 3),
          y: safeNum(anchorY + fontSize * 0.34),
          fill: theme.textPrimary,
          stroke: theme.panelBackground,
          "stroke-width": 2,
          "paint-order": "stroke",
          "font-family": theme.fontFamily,
          "font-size": fontSize,
          "text-anchor": "end"
        },
        truncateLabel(cause.cause, isCompact ? 8 : 16)
      );
      attachMarkInteractivity(labelEl, {
        rowIndex: markCount,
        ariaLabel: `${rib.category} — ${cause.cause}: weight ${formatNum(cause.weight, 1)}`,
        selectionId: causeRow.selectionId,
        tooltip: {
          items: [
            { displayName: "Category (6M)", value: rib.category },
            { displayName: "Cause", value: cause.cause },
            { displayName: "Weight", value: formatNum(cause.weight, 1) },
            { displayName: "Share", value: `${formatNum(cause.share * 100, 1)}%` }
          ],
          selectionId: causeRow.selectionId
        },
        callbacks,
        theme,
        highContrast,
        baseOpacity: 0.96
      });
      panelGroup.appendChild(labelEl);
      markCount++;
      visibleLabelCount++;
    }
  }

  // Summary badge
  const badgeText = isCompact
    ? `${diagram.ribs.length}M | ${diagram.totalCauses} causes`
    : `Categories: ${diagram.ribs.length}  ·  Causes: ${diagram.totalCauses}  ·  Total Weight: ${formatNum(diagram.totalWeight, 1)}`;
  panelGroup.appendChild(
    elSvg(
      "text",
      {
        class: "ggbi-summary-badge",
        x: safeNum(panelRect.x + panelRect.width - 4),
        y: safeNum(panelRect.y + (isCompact ? 10 : 12)),
        fill: theme.textPrimary,
        "font-family": theme.fontFamily,
        "font-size": isCompact ? 8 : Math.min(10.5, theme.fontSizeLabel),
        "font-weight": "600",
        "text-anchor": "end"
      },
      badgeText
    )
  );
  visibleLabelCount++;

  return { renderMode: "svg", markCount, visibleLabelCount };
}

function renderRulMode<TSelectionId>(
  ctx: PanelRenderContext<TSelectionId>
): PanelRenderResult {
  const {
    defs,
    panelGroup,
    panelRect,
    rows,
    spec,
    theme,
    columnLabels,
    highContrast,
    callbacks,
    clipId
  } = ctx;

  const relCfg = spec.reliabilityV5 ?? DEFAULT_GG_RELIABILITY_V5_CONFIG;
  const isCompact = panelRect.width < 320 || panelRect.height < 160;
  const hc = Boolean(highContrast?.isHighContrast);
  const statusPalette = getStatusPalette(theme, highContrast);

  const rulInputs: RulRowInput[] = [];
  const rowLookup = new Map<string, GGDataRow<TSelectionId>>();

  for (let i = 0; i < rows.length; i++) {
    const r = rows[i];
    if (typeof r.y !== "number" || !Number.isFinite(r.y)) continue;
    const t = toNumericX(r.x);
    const time = t !== null ? t : i;
    const asset = strOf(r.color) || "Asset";
    rulInputs.push({ time, health: r.y, asset });
    rowLookup.set(`${asset}::${time}`, r);
  }

  if (rulInputs.length === 0) {
    return drawEmpty(
      ctx as PanelRenderContext<unknown>,
      "Bind Time/Cycles (X), Health Index (Y), optional Asset (Color)",
      true
    );
  }

  const threshold =
    typeof relCfg.rulThreshold === "number" && Number.isFinite(relCfg.rulThreshold)
      ? relCfg.rulThreshold
      : 0;
  const result = computeRulTrajectory(rulInputs, { failureThreshold: threshold, confidenceLevel: 0.95 });
  if (result.assets.length === 0) {
    return drawEmpty(ctx as PanelRenderContext<unknown>, "No valid health trajectory data", true);
  }

  const badgeH = isCompact ? 15 : 20;
  const chartRect: GGPanelRect = {
    x: panelRect.x,
    y: panelRect.y + badgeH,
    width: Math.max(30, panelRect.width),
    height: Math.max(24, panelRect.height - badgeH)
  };
  const rulClipId = `${clipId}-rul`;
  appendClipPath(defs, rulClipId, chartRect);

  const allX: number[] = [];
  const allY: number[] = [result.failureThreshold];
  for (let ai = 0; ai < result.assets.length; ai++) {
    const asset = result.assets[ai];
    const firstT = asset.points[0].time;
    const elapsed = Math.max(1, asset.currentTime - firstT);
    for (let pi = 0; pi < asset.points.length; pi++) {
      const pt = asset.points[pi];
      allX.push(pt.time);
      allY.push(pt.health, pt.lower, pt.upper);
    }
    if (
      asset.estimatedFailureTime !== null &&
      Number.isFinite(asset.estimatedFailureTime) &&
      asset.estimatedFailureTime <= asset.currentTime + elapsed * 2.5
    ) {
      allX.push(Math.max(firstT, asset.estimatedFailureTime));
    }
  }

  const [xMin, xMax] = extentOf(allX, 0.05);
  const [yMin, yMax] = extentOf(allY, 0.08);
  const xScale = createLinearScale([xMin, xMax], [chartRect.x, chartRect.x + chartRect.width]);
  const yScale = createStyledYScale([yMin, yMax], chartRect.y + chartRect.height, chartRect.y, spec.styling);

  drawAxesAndGrid(panelGroup, chartRect, theme, {
    xTicks: buildNumericTicks(xScale, chartRect.width, 1),
    yTicks: buildNumericTicks(yScale, chartRect.height, 1, ctx.columnFormats?.y),
    xTitle: columnLabels.x ?? "Time / Cycles",
    yTitle: isCompact ? undefined : (columnLabels.y ?? "Health Index"),
    showXGrid: true,
    showYGrid: true
  });

  const plotLayer = elSvg("g", {
    class: "ggbi-rul-plot-layer",
    "clip-path": `url(#${rulClipId})`
  });

  // Failure threshold horizontal dashed line
  const yThresh = safeNum(yScale.scale(result.failureThreshold));
  const threshColor = hc ? (highContrast?.bad ?? highContrast?.foreground ?? "#FF00FF") : "#D55E00";
  plotLayer.appendChild(
    elSvg("line", {
      class: "ggbi-rul-threshold",
      x1: safeNum(chartRect.x),
      y1: yThresh,
      x2: safeNum(chartRect.x + chartRect.width),
      y2: yThresh,
      stroke: threshColor,
      "stroke-width": 1.6,
      "stroke-dasharray": "6,3"
    })
  );

  let markCount = 0;
  let visibleLabelCount = 0;

  for (let ai = 0; ai < result.assets.length; ai++) {
    const asset = result.assets[ai];
    const color = hc
      ? ai === 0
        ? (highContrast?.foreground ?? "#FFFFFF")
        : (highContrast?.hyperlink ?? highContrast?.foreground ?? "#FFFF00")
      : getHighContrastSeriesColor(spec.palette, ai, result.assets.length, theme.isDark);

    // Shaded 95% residual band
    const upperPts = asset.points.map((p) => ({
      x: safeNum(xScale.scale(p.time)),
      y: safeNum(yScale.scale(p.upper))
    }));
    const lowerPts = asset.points.map((p) => ({
      x: safeNum(xScale.scale(p.time)),
      y: safeNum(yScale.scale(p.lower))
    }));
    if (upperPts.length >= 2) {
      const bandD = buildAreaPath(upperPts, lowerPts);
      if (bandD) {
        plotLayer.appendChild(
          elSvg("path", {
            class: "ggbi-rul-band",
            d: bandD,
            fill: hc ? "none" : color,
            "fill-opacity": hc ? 0 : 0.14,
            stroke: hc ? color : "none",
            "stroke-dasharray": hc ? "2,2" : undefined,
            "stroke-width": hc ? 0.7 : 0
          })
        );
      }
    }

    // Linear OLS trendline (observed + projected crossing)
    const fitPts = asset.points.map((p) => ({
      x: safeNum(xScale.scale(p.time)),
      y: safeNum(yScale.scale(p.fitted))
    }));
    if (fitPts.length >= 2) {
      plotLayer.appendChild(
        elSvg("path", {
          class: "ggbi-rul-trendline",
          d: buildLinePath(fitPts),
          fill: "none",
          stroke: color,
          "stroke-width": 2
        })
      );
    }

    // Projected dashed extension to failure threshold crossing
    if (asset.estimatedFailureTime !== null && Number.isFinite(asset.estimatedFailureTime)) {
      const lastPt = asset.points[asset.points.length - 1];
      const cxLast = safeNum(xScale.scale(lastPt.time));
      const cyLast = safeNum(yScale.scale(lastPt.fitted));
      const cxFail = safeNum(xScale.scale(asset.estimatedFailureTime));
      const cyFail = safeNum(yScale.scale(result.failureThreshold));
      if (asset.estimatedFailureTime >= lastPt.time && asset.estimatedFailureTime <= xMax + 1e-6) {
        plotLayer.appendChild(
          elSvg("line", {
            class: "ggbi-rul-projection",
            x1: cxLast,
            y1: cyLast,
            x2: cxFail,
            y2: cyFail,
            stroke: color,
            "stroke-width": 1.6,
            "stroke-dasharray": "4,3"
          })
        );
        // Crossing marker diamond
        plotLayer.appendChild(
          elSvg("path", {
            class: "ggbi-rul-crossing-marker",
            d: `M${cxFail},${cyFail - 5} L${cxFail + 5},${cyFail} L${cxFail},${cyFail + 5} L${cxFail - 5},${cyFail} Z`,
            fill: threshColor,
            stroke: theme.panelBackground,
            "stroke-width": 1
          })
        );
      }
    }

    // Health degradation scatter points
    for (let pi = 0; pi < asset.points.length; pi++) {
      const pt = asset.points[pi];
      const row = rowLookup.get(`${asset.asset}::${pt.time}`) ?? rows[0];
      const circle = elSvg("circle", {
        class: "ggbi-rul-point",
        cx: safeNum(xScale.scale(pt.time)),
        cy: safeNum(yScale.scale(pt.health)),
        r: isCompact ? 2.6 : 3.5,
        fill: color,
        stroke: theme.panelBackground,
        "stroke-width": 0.9
      });
      attachMarkInteractivity(circle, {
        rowIndex: markCount,
        ariaLabel: `${asset.asset}, t=${formatNum(pt.time, 1)}: health ${formatNum(pt.health, 2)}`,
        selectionId: row.selectionId,
        tooltip: {
          items: [
            { displayName: "Asset", value: asset.asset },
            { displayName: columnLabels.x ?? "Time", value: formatNum(pt.time, 2) },
            { displayName: "Health", value: formatNum(pt.health, 2) },
            { displayName: "Fitted", value: formatNum(pt.fitted, 2) },
            { displayName: "RUL", value: asset.rul === null ? "—" : formatNum(asset.rul, 1) }
          ],
          selectionId: row.selectionId
        },
        callbacks,
        theme,
        highContrast,
        baseOpacity: 0.92
      });
      plotLayer.appendChild(circle);
      markCount++;
    }
  }

  panelGroup.appendChild(plotLayer);

  // Threshold label
  if (!isCompact) {
    panelGroup.appendChild(
      elSvg(
        "text",
        {
          class: "ggbi-rul-threshold-label",
          x: safeNum(chartRect.x + 6),
          y: safeNum(Math.max(chartRect.y + 10, yThresh - 4)),
          fill: threshColor,
          stroke: theme.panelBackground,
          "stroke-width": 2.4,
          "paint-order": "stroke",
          "font-family": theme.fontFamily,
          "font-size": 8.5,
          "font-weight": "600"
        },
        `Failure Threshold = ${formatNum(result.failureThreshold, 1)}`
      )
    );
    visibleLabelCount++;
  }

  drawCustomReferenceLines(
    panelGroup,
    chartRect,
    theme,
    spec.styling,
    { xScale: (v) => xScale.scale(v), yScale: (v) => yScale.scale(v) },
    highContrast
  );

  // Status badge (CRITICAL / WARNING / HEALTHY)
  const primary =
    result.assets.find((a) => a.status === "critical") ??
    result.assets.find((a) => a.status === "warning") ??
    result.assets[0];
  const badgeColor =
    primary.status === "critical"
      ? statusPalette.alarm
      : primary.status === "warning"
        ? statusPalette.warning
        : statusPalette.ok;
  const statusLabel = primary.status.toUpperCase();
  const rulStr = primary.rul === null ? "Stable" : `RUL ${formatNum(primary.rul, 1)}`;
  const badgeText = isCompact
    ? `${statusLabel} | ${rulStr}`
    : `${statusLabel}  ·  ${rulStr}  ·  R²=${formatNum(primary.rSquared, 2)}  ·  Fail@${primary.estimatedFailureTime === null ? "—" : formatNum(primary.estimatedFailureTime, 1)}`;

  panelGroup.appendChild(
    elSvg(
      "text",
      {
        class: "ggbi-summary-badge",
        x: safeNum(panelRect.x + panelRect.width),
        y: safeNum(panelRect.y + (isCompact ? 9 : 12)),
        fill: hc ? (highContrast?.foreground ?? "#FFFFFF") : badgeColor,
        "font-family": theme.fontFamily,
        "font-size": isCompact ? 8 : Math.min(10.5, theme.fontSizeLabel),
        "font-weight": "700",
        "text-anchor": "end"
      },
      truncateLabel(badgeText, isCompact ? 26 : 80)
    )
  );
  visibleLabelCount++;

  return { renderMode: "svg", markCount, visibleLabelCount };
}

export function renderIshikawaOeeRul<TSelectionId>(
  ctx: PanelRenderContext<TSelectionId>
): PanelRenderResult {
  const relCfg = ctx.spec.reliabilityV5 ?? DEFAULT_GG_RELIABILITY_V5_CONFIG;
  const mode = relCfg.ishikawaRulMode ?? "oee";
  if (mode === "ishikawa") {
    return renderIshikawaMode(ctx);
  }
  if (mode === "rul") {
    return renderRulMode(ctx);
  }
  return renderOeeMode(ctx);
}
