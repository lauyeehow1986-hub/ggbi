import {
  prepareOncologyData,
  type OncologyEventGlyph
} from "@ggbi/clinical";
import { createBandScale, createLinearScale, getDiscreteColor } from "@ggbi/core";
import {
  attachMarkInteractivity,
  buildNumericTicks,
  drawAxesAndGrid,
  drawCustomReferenceLines,
  elSvg,
  formatNum,
  safeNum,
  truncateLabel
} from "./svgHelpers";
import type { PanelRenderContext, PanelRenderResult } from "./types";

function glyphLabel(glyph: OncologyEventGlyph): string {
  switch (glyph) {
    case "cr":
      return "CR";
    case "pr":
      return "PR";
    case "pd":
      return "PD";
    case "death":
      return "Death";
    case "ongoing":
      return "Ongoing";
    default:
      return "None";
  }
}

function createStarPath(cx: number, cy: number, outerR: number, innerR: number): string {
  const parts: string[] = [];
  for (let i = 0; i < 10; i++) {
    const angle = (Math.PI / 5) * i - Math.PI / 2;
    const r = i % 2 === 0 ? outerR : innerR;
    const x = cx + Math.cos(angle) * r;
    const y = cy + Math.sin(angle) * r;
    parts.push(`${i === 0 ? "M" : "L"}${safeNum(x).toFixed(2)},${safeNum(y).toFixed(2)}`);
  }
  parts.push("Z");
  return parts.join(" ");
}

function createEventGlyph(
  glyph: OncologyEventGlyph,
  cx: number,
  cy: number,
  size: number,
  color: string,
  bgColor: string,
  ariaLabel: string
): SVGElement | null {
  if (glyph === "none") {
    return null;
  }
  const common = {
    class: `ggbi-onco-glyph ggbi-onco-glyph-${glyph}`,
    role: "graphics-symbol",
    "aria-label": ariaLabel,
    "data-event-glyph": glyph
  };

  switch (glyph) {
    case "cr":
      return elSvg("path", {
        ...common,
        d: createStarPath(cx, cy, size * 1.15, size * 0.48),
        fill: color,
        stroke: bgColor,
        "stroke-width": 0.7
      });
    case "pr":
      return elSvg("polygon", {
        ...common,
        points: `${safeNum(cx).toFixed(2)},${safeNum(cy - size).toFixed(2)} ${safeNum(cx + size * 0.95).toFixed(2)},${safeNum(cy + size * 0.85).toFixed(2)} ${safeNum(cx - size * 0.95).toFixed(2)},${safeNum(cy + size * 0.85).toFixed(2)}`,
        fill: color,
        stroke: bgColor,
        "stroke-width": 0.7
      });
    case "pd":
      return elSvg("polygon", {
        ...common,
        points: `${safeNum(cx).toFixed(2)},${safeNum(cy - size).toFixed(2)} ${safeNum(cx + size).toFixed(2)},${safeNum(cy).toFixed(2)} ${safeNum(cx).toFixed(2)},${safeNum(cy + size).toFixed(2)} ${safeNum(cx - size).toFixed(2)},${safeNum(cy).toFixed(2)}`,
        fill: color,
        stroke: bgColor,
        "stroke-width": 0.7
      });
    case "death": {
      const s = size * 0.85;
      const d = `M${safeNum(cx - s).toFixed(2)},${safeNum(cy - s).toFixed(2)} L${safeNum(cx + s).toFixed(2)},${safeNum(cy + s).toFixed(2)} M${safeNum(cx + s).toFixed(2)},${safeNum(cy - s).toFixed(2)} L${safeNum(cx - s).toFixed(2)},${safeNum(cy + s).toFixed(2)}`;
      return elSvg("path", {
        ...common,
        d,
        fill: "none",
        stroke: color,
        "stroke-width": 2,
        "stroke-linecap": "round"
      });
    }
    case "ongoing": {
      const s = size * 0.9;
      const d = `M${safeNum(cx - s * 0.8).toFixed(2)},${safeNum(cy - s * 0.35).toFixed(2)} L${safeNum(cx).toFixed(2)},${safeNum(cy + s * 0.75).toFixed(2)} L${safeNum(cx + s * 0.8).toFixed(2)},${safeNum(cy - s * 0.35).toFixed(2)}`;
      return elSvg("path", {
        ...common,
        d,
        fill: "none",
        stroke: color,
        "stroke-width": 1.8,
        "stroke-linecap": "round",
        "stroke-linejoin": "round"
      });
    }
    default:
      return null;
  }
}

export function renderOncologyWaterfallSwimmer<TSelectionId>(
  ctx: PanelRenderContext<TSelectionId>
): PanelRenderResult {
  const { panelGroup, panelRect, rows, spec, theme, columnFormats, highContrast, callbacks, clipId } = ctx;
  const normalizedRows = rows.map((row) => {
    const hasLabel = row.label !== null && row.label !== undefined && String(row.label).trim() !== "";
    const hasX = row.x !== null && row.x !== undefined && String(row.x).trim() !== "";
    const y2Fallback =
      (row.y2 === null || row.y2 === undefined) &&
      row.y2Label !== null &&
      row.y2Label !== undefined &&
      String(row.y2Label).trim() !== ""
        ? String(row.y2Label).trim()
        : null;
    return !hasLabel && !hasX && y2Fallback ? { ...row, label: y2Fallback } : row;
  });
  const dataset = prepareOncologyData(normalizedRows);
  const isCompact = panelRect.width < 260 || panelRect.height < 160;
  const showRecist = spec.clinical?.showRecistLines !== false;

  if (dataset.subjects.length === 0) {
    drawAxesAndGrid(panelGroup, panelRect, theme, {
      xTitle: "Patient",
      yTitle: "% Change from Baseline"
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
        "Bind patient ID (X) and % change (Y)"
      )
    );
    return { renderMode: "svg", markCount: 0, visibleLabelCount: 0 };
  }

  const hasSwimmer = dataset.hasSwimmerData && panelRect.height >= 120;
  const gap = hasSwimmer ? (isCompact ? 16 : 24) : 0;
  const waterfallH = hasSwimmer
    ? Math.max(48, Math.floor((panelRect.height - gap) * 0.58))
    : panelRect.height;
  const swimmerY = panelRect.y + waterfallH + gap;
  const swimmerH = hasSwimmer ? Math.max(36, panelRect.height - waterfallH - gap) : 0;

  const waterfallRect = {
    x: panelRect.x,
    y: panelRect.y,
    width: panelRect.width,
    height: waterfallH
  };
  const swimmerRect = {
    x: panelRect.x,
    y: swimmerY,
    width: panelRect.width,
    height: swimmerH
  };

  // Use unique slot keys so duplicate patient IDs never collapse columns
  const slotKeys = dataset.subjects.map((_s, idx) => String(idx));
  const xScale = createBandScale(slotKeys, [panelRect.x, panelRect.x + panelRect.width], 0.14, 0.08);
  const bw = Math.max(2, xScale.bandwidth());

  const yMinRaw = Math.min(dataset.minPctChange, showRecist ? -35 : 0, 0);
  const yMaxRaw = Math.max(dataset.maxPctChange, showRecist ? 25 : 0, 10);
  const yPad = Math.max(5, (yMaxRaw - yMinRaw) * 0.08);
  const wfYScale = createLinearScale(
    [yMinRaw - yPad, yMaxRaw + yPad],
    [waterfallRect.y + waterfallRect.height, waterfallRect.y]
  );

  // Sparse X labels only if few subjects
  const showXTickLabels = dataset.subjects.length <= (isCompact ? 8 : 20);
  const xTicks = showXTickLabels
    ? dataset.subjects.map((s, idx) => ({
        pos: xScale.center(String(idx)),
        label: truncateLabel(s.patientId, isCompact ? 5 : 9)
      }))
    : [];

  drawAxesAndGrid(panelGroup, waterfallRect, theme, {
    xTicks: hasSwimmer ? [] : xTicks,
    yTicks: buildNumericTicks(wfYScale, waterfallRect.height, 0, columnFormats?.y),
    xTitle: !hasSwimmer && ctx.panelCount === 1 ? "Patients (sorted by best % change)" : undefined,
    yTitle: ctx.panelCount === 1 ? "% Change" : undefined,
    showXGrid: false,
    showYGrid: true,
    rotateXLabels: true
  });

  const wfZeroY = wfYScale.scale(0);
  const isHc = Boolean(highContrast?.isHighContrast);
  const strokeMain = isHc ? (highContrast?.foreground ?? "#ffffff") : theme.textPrimary;

  // Color map for response classes
  const responseColor = (resp: string): string => {
    const idx = Math.max(0, dataset.responses.indexOf(resp));
    if (isHc) {
      const hc = [
        highContrast?.foreground ?? "#ffffff",
        highContrast?.hyperlink ?? highContrast?.foreground ?? "#00ffff",
        highContrast?.good ?? highContrast?.foreground ?? "#00ff00",
        highContrast?.bad ?? highContrast?.foreground ?? "#ff0000"
      ];
      return hc[idx % hc.length];
    }
    return getDiscreteColor(spec.palette, idx, Math.max(dataset.responses.length, 2));
  };

  const clipped = elSvg("g", { class: "ggbi-marks", "clip-path": `url(#${clipId})` });

  // Zero baseline
  clipped.appendChild(
    elSvg("line", {
      class: "ggbi-waterfall-baseline",
      x1: waterfallRect.x,
      y1: wfZeroY,
      x2: waterfallRect.x + waterfallRect.width,
      y2: wfZeroY,
      stroke: strokeMain,
      "stroke-width": 1.1
    })
  );

  // Dashed RECIST landmark lines at -30% and +20% (drawn behind bars; labels drawn above bars below)
  const recistColor = isHc ? (highContrast?.hyperlink ?? strokeMain) : theme.textSecondary;
  const recistLabelEntries: Array<{ threshold: number; ty: number }> = [];
  if (showRecist) {
    for (const threshold of [-30, 20]) {
      const ty = wfYScale.scale(threshold);
      if (ty >= waterfallRect.y && ty <= waterfallRect.y + waterfallRect.height) {
        clipped.appendChild(
          elSvg("line", {
            class: "ggbi-recist-line",
            "data-recist": String(threshold),
            x1: waterfallRect.x,
            y1: ty,
            x2: waterfallRect.x + waterfallRect.width,
            y2: ty,
            stroke: recistColor,
            "stroke-width": 1.2,
            "stroke-dasharray": "5,4",
            opacity: 0.85
          })
        );
        if (!isCompact) {
          recistLabelEntries.push({ threshold, ty });
        }
      }
    }
  }

  let markCount = 0;

  // Waterfall bars
  dataset.subjects.forEach((subj, idx) => {
    const xPos = xScale.scale(String(idx));
    const yValPx = wfYScale.scale(subj.bestPctChange);
    const barY = Math.min(wfZeroY, yValPx);
    const barH = Math.max(1, Math.abs(wfZeroY - yValPx));
    const fill = responseColor(subj.response);

    const tooltipItems = [
      { displayName: "Patient", value: subj.patientId },
      { displayName: "% Change", value: `${formatNum(subj.bestPctChange, 1)}%` },
      { displayName: "Response", value: subj.response },
      ...(subj.duration !== null ? [{ displayName: "Duration", value: formatNum(subj.duration, 1) }] : []),
      { displayName: "Event", value: glyphLabel(subj.eventGlyph) },
      ...subj.tooltipExtras
    ];

    const bar = elSvg("rect", {
      class: "ggbi-waterfall-bar",
      "data-patient": subj.patientId,
      "data-response": subj.response,
      x: safeNum(xPos),
      y: safeNum(barY),
      width: safeNum(bw),
      height: safeNum(barH),
      fill,
      stroke: isHc ? strokeMain : theme.panelBackground,
      "stroke-width": isHc ? 1 : 0.4
    });

    attachMarkInteractivity(bar, {
      rowIndex: subj.rowIndex,
      ariaLabel: `Patient ${subj.patientId}: ${formatNum(subj.bestPctChange, 1)}%, ${subj.response}${subj.duration !== null ? `, duration ${formatNum(subj.duration, 1)}` : ""}`,
      selectionId: subj.selectionId,
      tooltip: { items: tooltipItems, selectionId: subj.selectionId },
      callbacks,
      theme,
      highContrast,
      baseOpacity: 0.9
    });
    clipped.appendChild(bar);
    markCount++;
  });

  // Aligned bottom Swimmer bars + event glyphs
  if (hasSwimmer) {
    const maxDur = Math.max(1, dataset.maxDuration);
    const swYScale = createLinearScale(
      [0, maxDur * 1.16],
      [swimmerRect.y, swimmerRect.y + swimmerRect.height]
    );
    drawAxesAndGrid(panelGroup, swimmerRect, theme, {
      xTicks,
      yTicks: buildNumericTicks(swYScale, swimmerRect.height, 0),
      xTitle: ctx.panelCount === 1 ? "Patients" : undefined,
      yTitle: ctx.panelCount === 1 ? "Duration" : undefined,
      showXGrid: false,
      showYGrid: true,
      rotateXLabels: true
    });

    dataset.subjects.forEach((subj, idx) => {
      if (subj.duration === null || !Number.isFinite(subj.duration)) {
        return;
      }
      const centerX = xScale.center(String(idx));
      const swimW = Math.max(2, bw * 0.62);
      const yEnd = swYScale.scale(Math.max(0, subj.duration));
      const fill = responseColor(subj.response);

      const tooltipItems = [
        { displayName: "Patient", value: subj.patientId },
        { displayName: "% Change", value: `${formatNum(subj.bestPctChange, 1)}%` },
        { displayName: "Response", value: subj.response },
        { displayName: "Duration", value: formatNum(subj.duration, 1) },
        { displayName: "Event", value: glyphLabel(subj.eventGlyph) }
      ];

      const swimBar = elSvg("rect", {
        class: "ggbi-swimmer-bar",
        "data-patient": subj.patientId,
        x: safeNum(centerX - swimW * 0.5),
        y: safeNum(swimmerRect.y),
        width: safeNum(swimW),
        height: safeNum(Math.max(1.5, yEnd - swimmerRect.y)),
        fill,
        "fill-opacity": 0.68,
        stroke: isHc ? strokeMain : fill,
        "stroke-width": 0.7
      });
      attachMarkInteractivity(swimBar, {
        rowIndex: subj.rowIndex,
        ariaLabel: `Patient ${subj.patientId} duration ${formatNum(subj.duration, 1)}, ${glyphLabel(subj.eventGlyph)}`,
        selectionId: subj.selectionId,
        tooltip: { items: tooltipItems, selectionId: subj.selectionId },
        callbacks,
        theme,
        highContrast,
        baseOpacity: 0.85
      });
      clipped.appendChild(swimBar);
      markCount++;

      const glyphSize = isCompact ? 3.2 : Math.min(5.2, Math.max(3.4, bw * 0.34));
      const glyphEl = createEventGlyph(
        subj.eventGlyph,
        centerX,
        Math.min(swimmerRect.y + swimmerRect.height - glyphSize - 1, yEnd),
        glyphSize,
        isHc ? strokeMain : theme.textPrimary,
        theme.panelBackground,
        `Patient ${subj.patientId} event: ${glyphLabel(subj.eventGlyph)}`
      );
      if (glyphEl) {
        clipped.appendChild(glyphEl);
        markCount++;
      }
    });
  }

  panelGroup.appendChild(clipped);

  drawCustomReferenceLines(
    panelGroup,
    waterfallRect,
    theme,
    spec.styling,
    { yScale: (v) => wfYScale.scale(v) },
    highContrast
  );

  // RECIST threshold labels drawn AFTER bars with halo stroke so they remain crisp over yellow PD bars
  // and shift below the line if placing above would collide with the top-right legend caveat.
  if (recistLabelEntries.length > 0) {
    const labelGroup = elSvg("g", { class: "ggbi-recist-labels", "pointer-events": "none" });
    for (const { threshold, ty } of recistLabelEntries) {
      const nearTopCaveat = threshold > 0 && ty - 14 < waterfallRect.y + 20;
      const labelY =
        threshold < 0
          ? Math.min(waterfallRect.y + waterfallRect.height - 3, ty + 11)
          : nearTopCaveat
            ? Math.min(waterfallRect.y + waterfallRect.height - 3, ty + 11)
            : ty - 4;
      labelGroup.appendChild(
        elSvg(
          "text",
          {
            class: "ggbi-recist-label",
            x: waterfallRect.x + waterfallRect.width - 4,
            y: labelY,
            fill: isHc ? strokeMain : theme.textPrimary,
            stroke: theme.panelBackground,
            "stroke-width": 3,
            "stroke-linejoin": "round",
            "paint-order": "stroke",
            "font-family": theme.fontFamily,
            "font-size": 8.5,
            "font-weight": "700",
            "text-anchor": "end"
          },
          threshold > 0 ? `+${threshold}% PD` : `${threshold}% PR`
        )
      );
    }
    panelGroup.appendChild(labelGroup);
  }

  // Response legend + RECIST reference caveat
  if (!isCompact && waterfallRect.width >= 200) {
    const legendGroup = elSvg("g", { class: "ggbi-onco-legend" });
    let lx = waterfallRect.x + 8;
    const ly = waterfallRect.y + 11;
    dataset.responses.slice(0, 6).forEach((resp) => {
      const col = responseColor(resp);
      legendGroup.appendChild(
        elSvg("rect", {
          x: lx,
          y: ly - 7,
          width: 9,
          height: 9,
          fill: col,
          stroke: isHc ? strokeMain : theme.panelBackground,
          "stroke-width": 0.6
        })
      );
      legendGroup.appendChild(
        elSvg(
          "text",
          {
            x: lx + 12,
            y: ly + 1,
            fill: strokeMain,
            "font-family": theme.fontFamily,
            "font-size": 9,
            "font-weight": "600"
          },
          truncateLabel(resp, 8)
        )
      );
      lx += 20 + Math.min(8, resp.length) * 5.8;
    });

    if (showRecist && waterfallRect.width >= 320) {
      legendGroup.appendChild(
        elSvg(
          "text",
          {
            class: "ggbi-recist-caveat",
            x: waterfallRect.x + waterfallRect.width - 4,
            y: ly + 1,
            fill: isHc ? strokeMain : theme.textMuted,
            "font-family": theme.fontFamily,
            "font-size": 8.5,
            "text-anchor": "end"
          },
          "RECIST ref. lines (-30%/+20%)"
        )
      );
    }

    panelGroup.appendChild(legendGroup);
  }

  return { renderMode: "svg", markCount, visibleLabelCount: 0 };
}
