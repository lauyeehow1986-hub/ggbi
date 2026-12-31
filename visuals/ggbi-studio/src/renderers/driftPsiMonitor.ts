import {
  DEFAULT_GG_MLOPS_V6_CONFIG,
  createBandScale,
  createLinearScale,
  type GGDataRow
} from "@ggbi/core";
import {
  computeDriftPsi,
  computeFeatureDriftSummary,
  type DriftStatus,
  type FeatureDriftRow
} from "@ggbi/mlops";
import {
  attachMarkInteractivity,
  buildNumericTicks,
  drawAxesAndGrid,
  drawCustomReferenceLines,
  drawValueDataLabels,
  elSvg,
  formatNum,
  formatPValue,
  getStatusPalette,
  safeNum,
  sortCategoryEntries,
  truncateLabel,
  type AxisTick
} from "./svgHelpers";
import type { PanelRenderContext, PanelRenderResult } from "./types";

function parseSplit(raw: unknown): "ref" | "cur" | null {
  if (raw === null || raw === undefined) {
    return null;
  }
  const s = String(raw).trim().toLowerCase();
  if (s === "ref" || s === "baseline" || s === "reference" || s === "train" || s === "training") {
    return "ref";
  }
  if (s === "cur" || s === "current" || s === "prod" || s === "production" || s === "live" || s === "test" || s === "eval") {
    return "cur";
  }
  return null;
}

function statusGlyph(status: DriftStatus): string {
  switch (status) {
    case "stable":
      return "✓";
    case "warn":
      return "⚠";
    case "alert":
      return "✖";
  }
}

function statusColor(
  status: DriftStatus,
  palette: ReturnType<typeof getStatusPalette>
): string {
  switch (status) {
    case "stable":
      return palette.ok;
    case "warn":
      return palette.warning;
    case "alert":
      return palette.alarm;
  }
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

export function renderDriftPsiMonitor<TSelectionId>(
  ctx: PanelRenderContext<TSelectionId>
): PanelRenderResult {
  const {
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

  const cfg = spec.mlopsV6 ?? DEFAULT_GG_MLOPS_V6_CONFIG;
  const warnThreshold =
    Number.isFinite(cfg.psiWarnThreshold) && cfg.psiWarnThreshold > 0
      ? cfg.psiWarnThreshold
      : 0.1;
  const alertThreshold =
    Number.isFinite(cfg.psiAlertThreshold) && cfg.psiAlertThreshold > warnThreshold
      ? cfg.psiAlertThreshold
      : Math.max(0.25, warnThreshold + 0.05);

  const isCompact = panelRect.width < 320 || panelRect.height < 180;
  const hc = Boolean(highContrast?.isHighContrast);
  const safeW = Math.max(10, safeNum(panelRect.width, 100));
  const safeH = Math.max(10, safeNum(panelRect.height, 100));
  const safeRect = { x: safeNum(panelRect.x), y: safeNum(panelRect.y), width: safeW, height: safeH };
  const palette = getStatusPalette(theme, highContrast);

  const defaultFeatureName = columnLabels.y ?? "Feature";
  const featureRows: FeatureDriftRow[] = [];
  const featureRepRow = new Map<string, GGDataRow<TSelectionId>>();

  for (let i = 0; i < rows.length; i++) {
    const row = rows[i];
    const featRaw =
      row.x !== null && row.x !== undefined && String(row.x).trim() !== ""
        ? row.x instanceof Date
          ? row.x.toISOString().slice(0, 10)
          : String(row.x)
        : defaultFeatureName;
    const split = parseSplit(row.color) ?? parseSplit(row.label);
    const hasY = typeof row.y === "number" && Number.isFinite(row.y);
    const hasY2 = typeof row.y2 === "number" && Number.isFinite(row.y2);

    if (split !== null && (hasY || hasY2)) {
      const value = hasY ? (row.y as number) : (row.y2 as number);
      featureRows.push({ feature: featRaw, split, value });
      if (!featureRepRow.has(featRaw)) {
        featureRepRow.set(featRaw, row);
      }
    } else if (split === null && hasY && hasY2) {
      // Paired wide binding: Y = reference, Y2 = current
      featureRows.push({ feature: featRaw, split: "ref", value: row.y as number });
      featureRows.push({ feature: featRaw, split: "cur", value: row.y2 as number });
      if (!featureRepRow.has(featRaw)) {
        featureRepRow.set(featRaw, row);
      }
    }
  }

  if (featureRows.length === 0) {
    return renderEmpty(
      ctx as PanelRenderContext<unknown>,
      columnLabels.x ?? "Feature / Bin",
      "PSI / Density",
      "Bind Feature (X), Value (Y), and Split ref/cur (Color/Label)"
    );
  }

  const uniqueFeatures = Array.from(new Set(featureRows.map((r) => r.feature)));

  if (uniqueFeatures.length > 1) {
    // Multi-feature horizontal PSI bar chart sorted descending
    const summary = computeFeatureDriftSummary(featureRows, {
      warnThreshold,
      alertThreshold
    }).filter((s) => s.refCount > 0 && s.curCount > 0);

    if (summary.length === 0) {
      return renderEmpty(
        ctx as PanelRenderContext<unknown>,
        "PSI",
        columnLabels.x ?? "Feature",
        "Each feature needs both ref and cur observations"
      );
    }

    const orderedSummary =
      spec.styling?.categorySort && spec.styling.categorySort !== "data"
        ? sortCategoryEntries(summary, (s) => s.feature, (s) => s.psi, spec.styling.categorySort)
        : summary;
    const orderedFeatures = orderedSummary.map((s) => s.feature);
    const maxFeatChars = orderedFeatures.reduce((acc, f) => Math.max(acc, f.length), 6);
    const desiredLeftMargin = isCompact
      ? safeRect.x
      : Math.min(safeRect.x + Math.floor(safeW * 0.25), Math.max(safeRect.x, Math.round(maxFeatChars * 6.2 + 34)));
    const extraLeft = Math.max(0, desiredLeftMargin - safeRect.x);
    const barRect = {
      x: safeRect.x + extraLeft,
      y: safeRect.y,
      width: Math.max(20, safeW - extraLeft),
      height: safeH
    };
    const maxPsi = Math.max(alertThreshold * 1.2, ...summary.map((s) => s.psi), 0.3);
    const xScale = createLinearScale([0, maxPsi * 1.16], [barRect.x, barRect.x + barRect.width]);
    const yScale = createBandScale(orderedFeatures, [barRect.y, barRect.y + barRect.height], 0.22, 0.08);

    const yTicks: AxisTick[] = orderedFeatures.map((f) => ({
      pos: safeNum(yScale.center(f)),
      label: f
    }));

    drawAxesAndGrid(panelGroup, barRect, theme, {
      xTicks: buildNumericTicks(xScale, barRect.width, 2),
      yTicks,
      xTitle: ctx.panelCount === 1 && !isCompact ? "Population Stability Index (PSI)" : undefined,
      yTitle: ctx.panelCount === 1 && !isCompact ? (columnLabels.x ?? "Feature") : undefined,
      showYGrid: false
    });

    const clipped = elSvg("g", { class: "ggbi-marks", "clip-path": `url(#${clipId})` });
    const bh = Math.max(2, safeNum(yScale.bandwidth()));
    let markCount = 0;
    let visibleLabelCount = 0;

    // Warn and Alert vertical threshold lines (stagger labels when close in pixel space)
    const thresholds: Array<{ value: number; label: string; color: string; cls: string }> = [
      { value: warnThreshold, label: `Warn ${formatNum(warnThreshold, 2)}`, color: palette.warning, cls: "ggbi-drift-warn-line" },
      { value: alertThreshold, label: `Alert ${formatNum(alertThreshold, 2)}`, color: palette.alarm, cls: "ggbi-drift-alert-line" }
    ];
    let prevLabelX = -Infinity;
    let prevLabelRow = 0;
    for (const th of thresholds) {
      const tx = safeNum(xScale.scale(th.value));
      if (tx >= barRect.x && tx <= barRect.x + barRect.width) {
        clipped.appendChild(
          elSvg("line", {
            class: th.cls,
            x1: tx,
            y1: barRect.y,
            x2: tx,
            y2: barRect.y + barRect.height,
            stroke: th.color,
            "stroke-width": 1.5,
            "stroke-dasharray": "5,3"
          })
        );
        if (!isCompact) {
          const tooClose = Math.abs(tx - prevLabelX) < 58;
          const labelRow = tooClose ? (prevLabelRow + 1) % 2 : 0;
          prevLabelX = tx;
          prevLabelRow = labelRow;
          clipped.appendChild(
            elSvg(
              "text",
              {
                class: `${th.cls}-label`,
                x: safeNum(tx + 3),
                y: safeNum(barRect.y + 10 + labelRow * 12),
                fill: th.color,
                stroke: theme.panelBackground,
                "stroke-width": 2.4,
                "paint-order": "stroke",
                "font-family": theme.fontFamily,
                "font-size": 8.5,
                "font-weight": "600"
              },
              th.label
            )
          );
        }
      }
    }

    const fallbackRow = rows[0];
    const barDataLabels: Array<{ x: number; y: number; value: number }> = [];
    for (let i = 0; i < orderedSummary.length; i++) {
      const item = orderedSummary[i];
      const by = safeNum(yScale.scale(item.feature));
      const bx0 = safeNum(xScale.scale(0));
      const bx1 = safeNum(xScale.scale(item.psi));
      const bw = Math.max(2, safeNum(bx1 - bx0));
      const fill = statusColor(item.status, palette);
      const glyph = statusGlyph(item.status);
      const repRow = featureRepRow.get(item.feature) ?? fallbackRow;
      barDataLabels.push({ x: bx1, y: by + bh * 0.5, value: item.psi });

      const bar = elSvg("rect", {
        class: `ggbi-drift-bar ggbi-drift-${item.status}`,
        x: bx0,
        y: by,
        width: bw,
        height: bh,
        rx: 2,
        fill,
        stroke: hc ? (highContrast?.foreground ?? "#FFFFFF") : theme.panelBackground,
        "stroke-width": hc ? 1.2 : 0.6
      });
      attachMarkInteractivity(bar, {
        rowIndex: repRow.rowIndex,
        ariaLabel: `${item.feature}: PSI ${formatNum(item.psi, 3)} (${item.status}), KS ${formatNum(item.ksStat, 3)}, p ${formatPValue(item.ksApproxP)}`,
        selectionId: repRow.selectionId,
        tooltip: {
          items: [
            { displayName: "Feature", value: item.feature },
            { displayName: "Status", value: `${glyph} ${item.status.toUpperCase()}` },
            { displayName: "PSI", value: formatNum(item.psi, 4) },
            { displayName: "KS Statistic", value: formatNum(item.ksStat, 3) },
            { displayName: "KS p-value", value: formatPValue(item.ksApproxP) },
            { displayName: "Ref / Cur n", value: `${item.refCount} / ${item.curCount}` }
          ],
          selectionId: repRow.selectionId
        },
        callbacks,
        theme,
        highContrast,
        baseOpacity: 0.9
      });
      clipped.appendChild(bar);
      markCount++;

      // Dual-encoded status glyph + PSI numeric readout
      const labelText = isCompact
        ? `${glyph} ${formatNum(item.psi, 2)}`
        : `${glyph} ${formatNum(item.psi, 3)}`;
      const inside = bx1 + (isCompact ? 38 : 48) > barRect.x + barRect.width;
      clipped.appendChild(
        elSvg(
          "text",
          {
            class: "ggbi-drift-status-glyph",
            x: safeNum(inside ? Math.max(bx0 + 4, bx1 - 4) : bx1 + 5),
            y: safeNum(by + bh * 0.5 + 3.2),
            fill: inside ? theme.panelBackground : theme.textPrimary,
            "font-family": theme.fontFamily,
            "font-size": isCompact ? 8 : 9.5,
            "font-weight": "700",
            "text-anchor": inside ? "end" : "start",
            "pointer-events": "none"
          },
          labelText
        )
      );
      visibleLabelCount++;
    }

    panelGroup.appendChild(clipped);

    drawValueDataLabels(panelGroup, barDataLabels, barRect, theme, spec.styling, highContrast);
    drawCustomReferenceLines(
      panelGroup,
      barRect,
      theme,
      spec.styling,
      {
        xScale: (v) => xScale.scale(v)
      },
      highContrast
    );

    const worst = summary[0];
    const alertCnt = summary.filter((s) => s.status === "alert").length;
    const warnCnt = summary.filter((s) => s.status === "warn").length;
    const maxKsItem = summary.reduce((best, cur) => (cur.ksStat > best.ksStat ? cur : best), summary[0]);
    const badgeLines = isCompact
      ? [`Max KS ${formatNum(maxKsItem.ksStat, 2)} · ✖${alertCnt} ⚠${warnCnt}`]
      : [
          `Top Drift: ${worst.feature} (PSI ${formatNum(worst.psi, 3)})`,
          `Max KS ${formatNum(maxKsItem.ksStat, 3)} (${maxKsItem.feature}) · ✖${alertCnt} ⚠${warnCnt}`
        ];
    const badgeFontSize = isCompact ? 8 : 9.5;
    const maxLen = Math.max(...badgeLines.map((l) => l.length));
    const badgeW = Math.min(barRect.width - 10, Math.max(isCompact ? 105 : 175, maxLen * badgeFontSize * 0.56 + 14));
    const lineH = badgeFontSize + 4;
    const badgeH = badgeLines.length * lineH + 8;
    const bx = safeNum(barRect.x + barRect.width - badgeW - 6);
    const by = safeNum(barRect.y + (isCompact ? barRect.height - badgeH - 6 : 6));

    const badge = elSvg("g", { class: "ggbi-mlops-badge ggbi-drift-badge" });
    badge.appendChild(
      elSvg("rect", {
        x: bx,
        y: by,
        width: Math.max(0, safeNum(badgeW)),
        height: Math.max(0, safeNum(badgeH)),
        rx: 4,
        fill: hc ? (highContrast?.background ?? "#000000") : theme.panelBackground,
        "fill-opacity": hc ? 1 : 0.92,
        stroke: hc ? (highContrast?.foreground ?? "#FFFFFF") : theme.panelBorder,
        "stroke-width": hc ? 1.4 : 1
      })
    );
    const maxChars = Math.max(8, Math.floor((badgeW - 12) / (badgeFontSize * 0.55)));
    badgeLines.forEach((line, idx) => {
      badge.appendChild(
        elSvg(
          "text",
          {
            x: safeNum(bx + 7),
            y: safeNum(by + 5 + (idx + 1) * lineH - 3),
            fill: idx === 0 ? theme.textPrimary : theme.textSecondary,
            "font-family": theme.fontFamily,
            "font-size": badgeFontSize,
            "font-weight": idx === 0 ? "600" : "400"
          },
          truncateLabel(line, maxChars)
        )
      );
    });
    panelGroup.appendChild(badge);

    return { renderMode: "svg", markCount, visibleLabelCount: visibleLabelCount + badgeLines.length };
  }

  // Single-feature mode: overlaid reference vs current quantile density bars
  const featureName = uniqueFeatures[0];
  const refVals = featureRows.filter((r) => r.split === "ref").map((r) => r.value);
  const curVals = featureRows.filter((r) => r.split === "cur").map((r) => r.value);

  if (refVals.length === 0 || curVals.length === 0) {
    return renderEmpty(
      ctx as PanelRenderContext<unknown>,
      featureName,
      "Density (%)",
      "Need both Reference (ref) and Current (cur) samples"
    );
  }

  const res = computeDriftPsi(refVals, curVals, { warnThreshold, alertThreshold });
  if (res.bins.length === 0) {
    return renderEmpty(
      ctx as PanelRenderContext<unknown>,
      featureName,
      "Density (%)",
      "No valid quantile bins computed"
    );
  }

  const binLabels = res.bins.map((b) =>
    isCompact
      ? `B${b.binIndex + 1}`
      : Number.isFinite(b.lower) && Number.isFinite(b.upper)
        ? `${formatNum(b.lower, 1)}–${formatNum(b.upper, 1)}`
        : `B${b.binIndex + 1}`
  );
  const maxPct = Math.max(
    0.1,
    ...res.bins.map((b) => Math.max(b.refPct, b.curPct))
  );
  const xScale = createBandScale(binLabels, [safeRect.x, safeRect.x + safeW], 0.14, 0.05);
  const yScale = createLinearScale([0, maxPct * 1.25 * 100], [safeRect.y + safeH, safeRect.y]);

  const xTicks: AxisTick[] = binLabels.map((lbl) => ({
    pos: safeNum(xScale.center(lbl)),
    label: lbl
  }));
  const yTicks: AxisTick[] = yScale
    .ticks(isCompact ? 3 : 5)
    .map((v) => ({ pos: safeNum(yScale.scale(v)), label: `${formatNum(v, 0)}%` }))
    .filter((t) => Number.isFinite(t.pos));

  drawAxesAndGrid(panelGroup, safeRect, theme, {
    xTicks,
    yTicks,
    xTitle: ctx.panelCount === 1 && !isCompact ? `${featureName} Quantile Bins` : undefined,
    yTitle: ctx.panelCount === 1 && !isCompact ? "Share of Observations (%)" : undefined,
    showXGrid: false,
    rotateXLabels: true
  });

  const clipped = elSvg("g", { class: "ggbi-marks", "clip-path": `url(#${clipId})` });
  const bw = Math.max(2, safeNum(xScale.bandwidth()));
  const yZero = safeNum(yScale.scale(0));
  const refColor = hc ? (highContrast?.foregroundNeutralSecondary ?? highContrast?.foreground ?? "#CCCCCC") : palette.ok;
  const curColor = statusColor(res.status, palette);
  const repRow = featureRepRow.get(featureName) ?? rows[0];
  let markCount = 0;
  const densityLabels: Array<{ x: number; y: number; value: string }> = [];

  for (let i = 0; i < res.bins.length; i++) {
    const b = res.bins[i];
    const lbl = binLabels[i];
    const bx = safeNum(xScale.scale(lbl));

    const refPct100 = b.refPct * 100;
    const curPct100 = b.curPct * 100;
    const refY = safeNum(yScale.scale(refPct100));
    const curY = safeNum(yScale.scale(curPct100));
    densityLabels.push({ x: bx + bw * 0.5, y: curY, value: `${formatNum(curPct100, 1)}%` });

    const refBar = elSvg("rect", {
      class: "ggbi-drift-ref-bar",
      x: bx,
      y: refY,
      width: bw,
      height: Math.max(0, safeNum(yZero - refY)),
      fill: refColor,
      "fill-opacity": hc ? 0.25 : 0.42,
      stroke: refColor,
      "stroke-width": 1.2
    });
    const tooltipPayload = {
      items: [
        { displayName: "Feature", value: featureName },
        { displayName: "Bin", value: `B${b.binIndex + 1} [${formatNum(b.lower, 2)}, ${formatNum(b.upper, 2)}]` },
        { displayName: "Reference", value: `${formatNum(refPct100, 1)}% (${b.refCount})` },
        { displayName: "Current", value: `${formatNum(curPct100, 1)}% (${b.curCount})` },
        { displayName: "PSI Contribution", value: formatNum(b.psiContribution, 4) }
      ],
      selectionId: repRow.selectionId
    };
    attachMarkInteractivity(refBar, {
      rowIndex: repRow.rowIndex,
      ariaLabel: `${featureName} bin ${b.binIndex + 1}: Ref ${formatNum(refPct100, 1)}%, Cur ${formatNum(curPct100, 1)}%, PSI contrib ${formatNum(b.psiContribution, 4)}`,
      selectionId: repRow.selectionId,
      tooltip: tooltipPayload,
      callbacks,
      theme,
      highContrast,
      baseOpacity: 0.85,
      applyOpacity: false
    });
    clipped.appendChild(refBar);
    markCount++;

    const curW = Math.max(2, bw * 0.62);
    const curBar = elSvg("rect", {
      class: `ggbi-drift-cur-bar ggbi-drift-${res.status}`,
      x: safeNum(bx + (bw - curW) * 0.5),
      y: curY,
      width: safeNum(curW),
      height: Math.max(0, safeNum(yZero - curY)),
      fill: curColor,
      "fill-opacity": hc ? 0.6 : 0.72,
      stroke: hc ? (highContrast?.foreground ?? "#FFFFFF") : curColor,
      "stroke-width": hc ? 1.4 : 1,
      "stroke-dasharray": hc ? "3,2" : undefined
    });
    attachMarkInteractivity(curBar, {
      rowIndex: repRow.rowIndex,
      ariaLabel: `${featureName} bin ${b.binIndex + 1} Current: ${formatNum(curPct100, 1)}% vs Ref ${formatNum(refPct100, 1)}%`,
      selectionId: repRow.selectionId,
      tooltip: tooltipPayload,
      callbacks,
      theme,
      highContrast,
      baseOpacity: 0.9,
      applyOpacity: false
    });
    clipped.appendChild(curBar);
    markCount++;
  }

  panelGroup.appendChild(clipped);

  drawValueDataLabels(panelGroup, densityLabels, safeRect, theme, spec.styling, highContrast);
  drawCustomReferenceLines(
    panelGroup,
    safeRect,
    theme,
    spec.styling,
    {
      yScale: (v) => yScale.scale(v)
    },
    highContrast
  );

  const glyph = statusGlyph(res.status);
  const badgeLines = isCompact
    ? [`${glyph} PSI ${formatNum(res.psi, 3)} · KS ${formatNum(res.ksStat, 2)}`]
    : [
        `${glyph} ${featureName}  (${res.status.toUpperCase()})`,
        `PSI = ${formatNum(res.psi, 4)}   KS = ${formatNum(res.ksStat, 3)}   p = ${formatPValue(res.ksApproxP)}`
      ];
  const badgeFontSize = isCompact ? 8 : 9.5;
  const maxLen = Math.max(...badgeLines.map((l) => l.length));
  const badgeW = Math.min(safeW - 10, Math.max(isCompact ? 112 : 185, maxLen * badgeFontSize * 0.56 + 14));
  const lineH = badgeFontSize + 4;
  const badgeH = badgeLines.length * lineH + 8;
  const bx = safeNum(safeRect.x + safeW - badgeW - 6);
  const by = safeNum(safeRect.y + 6);

  const badge = elSvg("g", { class: "ggbi-mlops-badge ggbi-drift-badge" });
  badge.appendChild(
    elSvg("rect", {
      x: bx,
      y: by,
      width: Math.max(0, safeNum(badgeW)),
      height: Math.max(0, safeNum(badgeH)),
      rx: 4,
      fill: hc ? (highContrast?.background ?? "#000000") : theme.panelBackground,
      "fill-opacity": hc ? 1 : 0.92,
      stroke: curColor,
      "stroke-width": hc ? 1.6 : 1.2
    })
  );
  const maxChars = Math.max(8, Math.floor((badgeW - 12) / (badgeFontSize * 0.55)));
  badgeLines.forEach((line, idx) => {
    badge.appendChild(
      elSvg(
        "text",
        {
          x: safeNum(bx + 7),
          y: safeNum(by + 5 + (idx + 1) * lineH - 3),
          fill: idx === 0 ? theme.textPrimary : theme.textSecondary,
          "font-family": theme.fontFamily,
          "font-size": badgeFontSize,
          "font-weight": idx === 0 ? "600" : "400"
        },
        truncateLabel(line, maxChars)
      )
    );
  });
  panelGroup.appendChild(badge);

  return { renderMode: "svg", markCount, visibleLabelCount: badgeLines.length };
}
