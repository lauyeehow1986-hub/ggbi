import { createLinearScale, type GGDataRow } from "@ggbi/core";
import { computeMultiAxisStrip, type MultiAxisStripInputRow } from "@ggbi/reliability";
import {
  attachLegendSelection,
  attachMarkInteractivity,
  buildLinePath,
  drawCustomReferenceLines,
  elSvg,
  formatNum,
  formatRoleValue,
  getHighContrastSeriesColor,
  safeNum,
  toNumericX,
  truncateLabel
} from "./svgHelpers";
import type { PanelRenderContext, PanelRenderResult } from "./types";

function renderEmptyPanel(
  panelGroup: SVGGElement,
  rect: { x: number; y: number; width: number; height: number },
  theme: { textMuted: string; fontFamily: string; fontSizeLabel: number },
  msg: string
): PanelRenderResult {
  panelGroup.appendChild(
    elSvg(
      "text",
      {
        x: rect.x + rect.width * 0.5,
        y: rect.y + rect.height * 0.5,
        fill: theme.textMuted,
        "font-family": theme.fontFamily,
        "font-size": theme.fontSizeLabel,
        "text-anchor": "middle"
      },
      msg
    )
  );
  return { renderMode: "svg", markCount: 0, visibleLabelCount: 0 };
}

export function renderMultiAxisStrip<TSelectionId>(
  ctx: PanelRenderContext<TSelectionId>
): PanelRenderResult {
  const { panelGroup, panelRect, rows, spec, theme, columnLabels, highContrast, callbacks, clipId } = ctx;
  const maxAxes = Math.max(2, Math.min(4, Math.round(spec.engV9?.stripMaxAxes ?? 4)));
  const isCompact = panelRect.width < 320 || panelRect.height < 180;

  // Map tidy or auto-unpivoted wide rows into numeric (x, y, series)
  const inputs: MultiAxisStripInputRow[] = [];
  const rowByIdx = new Map<number, GGDataRow<TSelectionId>>();
  let isDateX = false;

  for (let i = 0; i < rows.length; i++) {
    const r = rows[i];
    if (r.x instanceof Date) isDateX = true;
    const xVal = toNumericX(r.x);
    const yVal = r.y;
    if (xVal === null || typeof yVal !== "number" || !Number.isFinite(yVal)) {
      continue;
    }
    const seriesName =
      r.color !== null && r.color !== undefined && String(r.color).trim() !== ""
        ? String(r.color).trim()
        : (columnLabels.y ?? "Series 1");
    inputs.push({
      x: xVal,
      y: yVal,
      series: seriesName,
      label: r.label ?? null,
      rowIndex: i
    });
    rowByIdx.set(i, r);
  }

  if (inputs.length < 2) {
    return renderEmptyPanel(
      panelGroup,
      panelRect,
      theme,
      "Bind X (time/order) and 2–4 numeric series in Features (Wide) or tidy Y + Color."
    );
  }

  const result = computeMultiAxisStrip(inputs, { maxAxes, downsampleThreshold: 600 });
  if (result.series.length === 0) {
    return renderEmptyPanel(panelGroup, panelRect, theme, "No finite numeric series found.");
  }

  const seriesCount = result.series.length;
  // Allocate horizontal margins inside panelRect for stacked left/right independent Y-axes
  const leftAxisCount = Math.ceil(seriesCount / 2);
  const rightAxisCount = Math.floor(seriesCount / 2);
  const axisSlotW = isCompact ? 38 : 66;
  const legendH = isCompact ? 18 : 26;
  const topPad = legendH + 14;
  const bottomPad = isCompact ? 4 : 8;
  const leftInset = Math.max(0, (leftAxisCount - 1) * axisSlotW);
  const rightInset = Math.max(0, rightAxisCount * axisSlotW + (rightAxisCount > 0 ? 12 : 0));

  const plotX = panelRect.x + leftInset;
  const plotW = Math.max(60, panelRect.width - leftInset - rightInset);
  const plotY = panelRect.y + topPad;
  const plotH = Math.max(50, panelRect.height - topPad - bottomPad);

  const xScale = createLinearScale(result.xDomain, [plotX, plotX + plotW]);
  const fontSize = Math.max(8, Math.min(11, theme.fontSizeAxisTick));

  // Panel background & horizontal gridlines
  panelGroup.appendChild(
    elSvg("rect", {
      class: "ggbi-panel-bg",
      x: plotX,
      y: plotY,
      width: plotW,
      height: plotH,
      fill: theme.panelBackground,
      stroke: theme.axisLine,
      "stroke-width": 0.8
    })
  );

  for (let g = 0; g <= 4; g++) {
    const gy = plotY + (plotH * g) / 4;
    panelGroup.appendChild(
      elSvg("line", {
        x1: plotX,
        y1: gy,
        x2: plotX + plotW,
        y2: gy,
        stroke: theme.gridMajor,
        "stroke-width": 0.6,
        "stroke-dasharray": g === 4 ? undefined : "2,3"
      })
    );
  }

  // Shared X-axis ticks & title
  const xTickCount = isCompact ? 4 : Math.min(7, Math.max(3, Math.floor(plotW / 90)));
  for (let t = 0; t <= xTickCount; t++) {
    const frac = t / xTickCount;
    const xVal = result.xDomain[0] + (result.xDomain[1] - result.xDomain[0]) * frac;
    const px = xScale.scale(xVal);
    panelGroup.appendChild(
      elSvg("line", {
        x1: safeNum(px),
        y1: plotY + plotH,
        x2: safeNum(px),
        y2: plotY + plotH + 4,
        stroke: theme.axisLine,
        "stroke-width": 0.8
      })
    );
    const labelStr = isDateX
      ? new Date(xVal).toISOString().slice(0, 10)
      : formatRoleValue("x", xVal, 1);
    panelGroup.appendChild(
      elSvg(
        "text",
        {
          x: safeNum(px),
          y: plotY + plotH + fontSize + 6,
          fill: theme.textSecondary,
          "font-family": theme.fontFamily,
          "font-size": fontSize,
          "text-anchor": t === 0 ? "start" : t === xTickCount ? "end" : "middle"
        },
        labelStr
      )
    );
  }

  if (!isCompact && columnLabels.x) {
    panelGroup.appendChild(
      elSvg(
        "text",
        {
          x: plotX + plotW * 0.5,
          y: plotY + plotH + fontSize + 20,
          fill: theme.textPrimary,
          "font-family": theme.fontFamily,
          "font-size": theme.fontSizeAxisTitle,
          "font-weight": "600",
          "text-anchor": "middle"
        },
        columnLabels.x
      )
    );
  }

  const seriesIdsMap = new Map<string, TSelectionId[]>();
  inputs.forEach((inp) => {
    const r = rowByIdx.get(inp.rowIndex ?? -1);
    if (!r) return;
    const sKey = inp.series ?? "Series 1";
    const arr = seriesIdsMap.get(sKey) ?? [];
    arr.push(r.selectionId);
    seriesIdsMap.set(sKey, arr);
  });

  const useCanvas = rows.length > ctx.canvasThreshold;
  let canvasCtx: CanvasRenderingContext2D | null = null;
  if (useCanvas) {
    canvasCtx = ctx.ensureCanvas(result.totalPlottedPoints);
  }

  const linesGroup = elSvg("g", { "clip-path": `url(#${clipId})` });
  let firstYScale: ((v: number) => number) | null = null;
  let markCount = 0;

  // Assign axes: idx 0 -> left inner, idx 1 -> right inner, idx 2 -> left outer, idx 3 -> right outer
  let leftSlot = 0;
  let rightSlot = 0;

  result.series.forEach((ser, sIdx) => {
    const color = highContrast?.isHighContrast
      ? [
          highContrast.foreground,
          highContrast.hyperlink ?? highContrast.foreground,
          highContrast.good ?? highContrast.foreground,
          highContrast.bad ?? highContrast.foreground
        ][sIdx % 4]
      : getHighContrastSeriesColor(spec.palette, sIdx, seriesCount, theme.isDark);
    const yScale = createLinearScale(ser.domain, [plotY + plotH, plotY]);
    if (sIdx === 0) firstYScale = (v: number) => yScale.scale(v);

    const onRight = sIdx % 2 === 1;
    const slotOffset = onRight ? rightSlot++ : leftSlot++;
    const axisX = onRight
      ? plotX + plotW + slotOffset * axisSlotW
      : plotX - slotOffset * axisSlotW;

    // Independent Y-axis spine + ticks
    linesGroup.appendChild(
      elSvg("line", {
        x1: safeNum(axisX),
        y1: plotY,
        x2: safeNum(axisX),
        y2: plotY + plotH,
        stroke: color,
        "stroke-width": 1.3
      })
    );
    const yTicks = isCompact ? 3 : 4;
    for (let t = 0; t <= yTicks; t++) {
      const yVal = ser.domain[0] + (ser.domain[1] - ser.domain[0]) * (t / yTicks);
      const py = yScale.scale(yVal);
      panelGroup.appendChild(
        elSvg("line", {
          x1: safeNum(axisX),
          y1: safeNum(py),
          x2: safeNum(onRight ? axisX + 4 : axisX - 4),
          y2: safeNum(py),
          stroke: color,
          "stroke-width": 1
        })
      );
      panelGroup.appendChild(
        elSvg(
          "text",
          {
            x: safeNum(onRight ? axisX + 6 : axisX - 6),
            y: safeNum(py + fontSize * 0.34),
            fill: color,
            "font-family": theme.fontFamily,
            "font-size": Math.max(7.5, fontSize - 0.5),
            "font-weight": "600",
            "text-anchor": onRight ? "start" : "end"
          },
          formatNum(yVal, Math.abs(yVal) >= 100 ? 0 : 1)
        )
      );
    }

    // Series label tag staggered vertically at top of axis spine so adjacent labels never touch
    panelGroup.appendChild(
      elSvg(
        "text",
        {
          class: "ggbi-strip-axis-title",
          x: safeNum(onRight ? axisX + 4 : axisX - 4),
          y: plotY - (slotOffset > 0 ? 15 : 5),
          fill: color,
          "font-family": theme.fontFamily,
          "font-size": Math.max(7.5, fontSize - 0.5),
          "font-weight": "700",
          "text-anchor": onRight ? "start" : "end"
        },
        truncateLabel(ser.name, isCompact ? 8 : 11)
      )
    );

    const pts = ser.points.map((p) => ({ x: xScale.scale(p.x), y: yScale.scale(p.y) }));
    if (canvasCtx && typeof canvasCtx.beginPath === "function") {
      canvasCtx.save();
      canvasCtx.strokeStyle = color;
      canvasCtx.lineWidth = 1.6;
      canvasCtx.beginPath();
      pts.forEach((p, idx) => {
        if (idx === 0) canvasCtx!.moveTo(p.x, p.y);
        else canvasCtx!.lineTo(p.x, p.y);
      });
      canvasCtx.stroke();
      canvasCtx.restore();
    } else {
      linesGroup.appendChild(
        elSvg("path", {
          class: "ggbi-strip-line",
          d: buildLinePath(pts),
          fill: "none",
          stroke: color,
          "stroke-width": highContrast?.isHighContrast ? 2 : 1.7,
          "stroke-dasharray": sIdx === 2 ? "6,3" : sIdx === 3 ? "2,2" : undefined,
          "stroke-linejoin": "round",
          "stroke-linecap": "round"
        })
      );
    }

    // Interactive markers (sampled max 40 per series for crisp DOM & tooltips)
    const step = Math.max(1, Math.ceil(ser.points.length / 40));
    for (let i = 0; i < ser.points.length; i += step) {
      const p = ser.points[i];
      const origRow = rowByIdx.get(p.rowIndex);
      if (!origRow) continue;
      const dot = elSvg("circle", {
        cx: safeNum(xScale.scale(p.x)),
        cy: safeNum(yScale.scale(p.y)),
        r: isCompact ? 2.2 : 2.8,
        fill: color,
        stroke: theme.panelBackground,
        "stroke-width": 0.9
      });
      attachMarkInteractivity(dot, {
        rowIndex: origRow.rowIndex,
        ariaLabel: `${ser.name}: ${formatNum(p.y, 2)} at ${isDateX ? new Date(p.x).toISOString().slice(0, 10) : formatNum(p.x, 2)}`,
        selectionId: origRow.selectionId,
        tooltip: {
          items: [
            { displayName: "Series", value: ser.name },
            {
              displayName: columnLabels.x ?? "X",
              value: isDateX ? new Date(p.x).toISOString().slice(0, 10) : formatRoleValue("x", p.x, 2)
            },
            { displayName: "Value", value: formatRoleValue("y", p.y, 3) },
            { displayName: "Min / Max", value: `${formatNum(ser.min, 2)} / ${formatNum(ser.max, 2)}` },
            { displayName: "Latest", value: formatNum(ser.latest, 2) }
          ],
          selectionId: origRow.selectionId
        },
        callbacks,
        theme,
        highContrast,
        baseOpacity: 0.9
      });
      linesGroup.appendChild(dot);
      markCount++;
    }
  });

  // Top clickable legend bar
  const legGroup = elSvg("g", { class: "ggbi-strip-legend" });
  let legX = plotX + 8;
  const legY = panelRect.y + Math.max(9, fontSize);
  result.series.forEach((ser, sIdx) => {
    const color = highContrast?.isHighContrast
      ? [
          highContrast.foreground,
          highContrast.hyperlink ?? highContrast.foreground,
          highContrast.good ?? highContrast.foreground,
          highContrast.bad ?? highContrast.foreground
        ][sIdx % 4]
      : getHighContrastSeriesColor(spec.palette, sIdx, seriesCount, theme.isDark);
    const labelStr = `${truncateLabel(ser.name, 14)} (${formatNum(ser.latest, 1)})`;
    const item = elSvg("g");
    item.appendChild(
      elSvg("line", {
        x1: legX,
        y1: legY - 3,
        x2: legX + 14,
        y2: legY - 3,
        stroke: color,
        "stroke-width": 2.2,
        "stroke-dasharray": sIdx === 2 ? "4,2" : sIdx === 3 ? "2,2" : undefined
      })
    );
    item.appendChild(
      elSvg(
        "text",
        {
          x: legX + 18,
          y: legY,
          fill: theme.textPrimary,
          "font-family": theme.fontFamily,
          "font-size": Math.max(8, fontSize),
          "font-weight": "600"
        },
        labelStr
      )
    );
    attachLegendSelection(item, ser.name, seriesIdsMap.get(ser.name) ?? [], callbacks);
    legGroup.appendChild(item);
    legX += Math.max(70, labelStr.length * 6.2 + 28);
  });

  panelGroup.appendChild(linesGroup);
  panelGroup.appendChild(legGroup);

  if (result.droppedSeriesCount > 0 || result.totalPlottedPoints < result.totalInputPoints) {
    const notes: string[] = [];
    if (result.totalPlottedPoints < result.totalInputPoints) {
      notes.push(`LTTB ${result.totalInputPoints}→${result.totalPlottedPoints}`);
    }
    if (result.droppedSeriesCount > 0) {
      notes.push(`+${result.droppedSeriesCount} more capped`);
    }
    panelGroup.appendChild(
      elSvg(
        "text",
        {
          x: plotX + plotW,
          y: legY,
          fill: theme.textMuted,
          "font-family": theme.fontFamily,
          "font-size": Math.max(7.5, fontSize - 1),
          "text-anchor": "end"
        },
        notes.join(" · ")
      )
    );
  }

  drawCustomReferenceLines(
    panelGroup,
    { x: plotX, y: plotY, width: plotW, height: plotH },
    theme,
    spec.styling,
    { xScale: (v: number) => xScale.scale(v), yScale: firstYScale ?? undefined },
    highContrast
  );

  return {
    renderMode: useCanvas ? "hybrid_canvas" : "svg",
    markCount,
    visibleLabelCount: result.series.length
  };
}
