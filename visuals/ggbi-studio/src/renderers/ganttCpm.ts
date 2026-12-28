import { createLinearScale, type GGDataRow } from "@ggbi/core";
import { computeGanttCpm, type GanttTaskInput, type GanttTaskResult } from "@ggbi/reliability";
import {
  attachMarkInteractivity,
  buildColorScaleFn,
  buildNumericTicks,
  buildRowTooltip,
  drawAxesAndGrid,
  elSvg,
  formatNum,
  safeNum,
  truncateLabel
} from "./svgHelpers";
import type { PanelRenderContext, PanelRenderResult } from "./types";

function extractDependsFromExtras(row: GGDataRow<unknown>): string | undefined {
  const parts: string[] = [];
  for (let i = 0; i < row.tooltipExtras.length; i++) {
    const extra = row.tooltipExtras[i];
    if (/depends|pred/i.test(extra.displayName) && extra.value && extra.value.trim() !== "") {
      parts.push(extra.value.trim());
    }
  }
  return parts.length > 0 ? parts.join(",") : undefined;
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

export function renderGanttCpm<TSelectionId>(
  ctx: PanelRenderContext<TSelectionId>
): PanelRenderResult {
  const { defs, panelGroup, panelRect, rows, spec, theme, columnLabels, highContrast, callbacks, clipId } = ctx;
  const isCompact = panelRect.width < 320 || panelRect.height < 180;

  interface ParsedTask {
    id: string;
    label: string;
    duration: number;
    group?: string;
    explicitDeps?: string;
    labelCandidate?: string;
    row: GGDataRow<TSelectionId>;
  }

  const parsed: ParsedTask[] = [];
  const knownIds = new Set<string>();
  const rowById = new Map<string, GGDataRow<TSelectionId>>();

  for (let i = 0; i < rows.length; i++) {
    const row = rows[i];
    const duration = typeof row.y === "number" && Number.isFinite(row.y) && row.y >= 0 ? row.y : null;
    if (duration === null) continue;

    const xStr =
      row.x !== null && row.x !== undefined && !(row.x instanceof Date)
        ? String(row.x).trim()
        : "";
    const lblStr =
      row.label !== null && row.label !== undefined
        ? String(row.label).trim()
        : "";
    const id = xStr !== "" ? xStr : lblStr !== "" ? lblStr : `T${i + 1}`;
    if (knownIds.has(id)) continue;
    knownIds.add(id);

    const extraDeps = extractDependsFromExtras(row as GGDataRow<unknown>);
    const facetDeps =
      row.facetCol !== null && row.facetCol !== undefined && String(row.facetCol).trim() !== ""
        ? String(row.facetCol).trim()
        : undefined;
    const explicitDeps = extraDeps ?? facetDeps;
    const group =
      row.color !== null && row.color !== undefined && String(row.color).trim() !== ""
        ? String(row.color).trim()
        : undefined;

    parsed.push({
      id,
      label: lblStr !== "" && lblStr !== id && !extraDeps && !facetDeps ? `${id} (${lblStr})` : id,
      duration,
      group,
      explicitDeps,
      labelCandidate: lblStr !== "" && lblStr !== id ? lblStr : undefined,
      row
    });
    rowById.set(id, row);
  }

  if (parsed.length === 0) {
    return renderEmpty(
      ctx as PanelRenderContext<unknown>,
      "Schedule Duration",
      "Task",
      "Bind Task ID (X/Label), Duration (Y), optional Dependencies"
    );
  }

  // Only treat row.label as dependsOn if it references known task IDs (so normal task titles stay titles).
  const taskInputs: GanttTaskInput[] = parsed.map((t) => {
    let deps = t.explicitDeps;
    let displayLabel = t.label;
    if (!deps && t.labelCandidate) {
      const tokens = t.labelCandidate
        .split(/[,;]/)
        .map((s) => s.trim())
        .filter((s) => s.length > 0);
      const matchesKnown = tokens.length > 0 && tokens.every((tok) => knownIds.has(tok));
      if (matchesKnown) {
        deps = t.labelCandidate;
        displayLabel = t.id;
      }
    }
    return {
      id: t.id,
      label: displayLabel,
      duration: t.duration,
      ...(deps !== undefined ? { dependsOn: deps } : {}),
      ...(t.group !== undefined ? { group: t.group } : {})
    };
  });

  const cpm = computeGanttCpm(taskInputs);
  if (cpm.tasks.length === 0) {
    return renderEmpty(
      ctx as PanelRenderContext<unknown>,
      "Schedule Duration",
      "Task",
      "No valid tasks found for Gantt CPM schedule"
    );
  }

  // Order tasks cleanly by earlyStart then input order
  const orderIdx = new Map<string, number>();
  cpm.tasks.forEach((t, i) => orderIdx.set(t.id, i));
  const sortedTasks: GanttTaskResult[] = [...cpm.tasks].sort((a, b) =>
    a.earlyStart !== b.earlyStart
      ? a.earlyStart - b.earlyStart
      : (orderIdx.get(a.id) ?? 0) - (orderIdx.get(b.id) ?? 0)
  );

  // Reserve header strip for duration badge/legend and left strip for task labels
  const topHeaderH = isCompact ? 18 : 26;
  const leftLabelW = Math.min(isCompact ? 62 : 120, Math.max(46, panelRect.width * 0.22));
  const chartX = safeNum(panelRect.x + leftLabelW);
  const chartY = safeNum(panelRect.y + topHeaderH);
  const chartW = Math.max(24, safeNum(panelRect.width - leftLabelW, 80));
  const chartH = Math.max(24, safeNum(panelRect.height - topHeaderH, 80));
  const chartRect = { x: chartX, y: chartY, width: chartW, height: chartH };

  const maxTime = Math.max(
    1,
    cpm.projectDuration,
    ...sortedTasks.map((t) => (Number.isFinite(t.lateFinish) ? t.lateFinish : t.earlyFinish))
  );
  const xScale = createLinearScale([0, maxTime * 1.06], [chartX, chartX + chartW]);

  drawAxesAndGrid(panelGroup, chartRect, theme, {
    xTicks: buildNumericTicks(xScale, chartW, 1),
    yTicks: [],
    xTitle: ctx.panelCount === 1 && !isCompact ? (columnLabels.y ? `Duration (${columnLabels.y})` : "Schedule Time") : undefined,
    showYGrid: false
  });

  const hc = highContrast?.isHighContrast;
  const criticalColor = hc ? (highContrast.bad ?? highContrast.foreground) : "#D55E00";
  const criticalBorder = hc ? highContrast.foreground : "#7C2D12";
  const colorScale = buildColorScaleFn(
    spec.palette,
    sortedTasks.map((t) => t.group),
    theme,
    highContrast
  );

  // Unique diagonal hatch pattern for Critical Path (never color alone!)
  const critPatId = `${clipId}-gantt-critical`;
  const critPat = elSvg("pattern", {
    id: critPatId,
    width: 6,
    height: 6,
    patternUnits: "userSpaceOnUse",
    patternTransform: "rotate(45)"
  });
  critPat.appendChild(elSvg("rect", { width: 6, height: 6, fill: criticalColor, "fill-opacity": hc ? 0.3 : 0.25 }));
  critPat.appendChild(elSvg("line", { x1: 0, y1: 0, x2: 0, y2: 6, stroke: criticalColor, "stroke-width": 2 }));
  defs.appendChild(critPat);

  // Arrowhead markers
  const arrowNormId = `${clipId}-gantt-arrow`;
  const arrowCritId = `${clipId}-gantt-arrow-crit`;
  const mkArrow = (id: string, color: string): void => {
    const marker = elSvg("marker", {
      id,
      viewBox: "0 0 8 8",
      refX: 7,
      refY: 4,
      markerWidth: 5,
      markerHeight: 5,
      orient: "auto"
    });
    marker.appendChild(elSvg("path", { d: "M0,1 L7,4 L0,7 Z", fill: color }));
    defs.appendChild(marker);
  };
  mkArrow(arrowNormId, theme.textMuted);
  mkArrow(arrowCritId, criticalColor);

  const n = sortedTasks.length;
  const laneH = chartH / n;
  const barH = Math.max(4, Math.min(isCompact ? 14 : 26, laneH * 0.58));
  const posById = new Map<string, { laneY: number; esX: number; efX: number; task: GanttTaskResult }>();

  for (let i = 0; i < n; i++) {
    const t = sortedTasks[i];
    const laneY = safeNum(chartY + (i + 0.5) * laneH);
    const esX = safeNum(xScale.scale(t.earlyStart));
    const efX = safeNum(xScale.scale(t.earlyFinish));
    posById.set(t.id, { laneY, esX, efX, task: t });

    // Subtle alternating lane band
    if (i % 2 === 1) {
      panelGroup.appendChild(
        elSvg("rect", {
          x: chartX,
          y: safeNum(chartY + i * laneH),
          width: chartW,
          height: laneH,
          fill: theme.textMuted,
          "fill-opacity": hc ? 0.04 : 0.05
        })
      );
    }

    // Left task label
    const maxChars = Math.max(5, Math.floor((leftLabelW - 8) / (isCompact ? 5.2 : 5.8)));
    panelGroup.appendChild(
      elSvg(
        "text",
        {
          class: "ggbi-gantt-task-label",
          x: safeNum(chartX - 6),
          y: safeNum(laneY + (isCompact ? 2.8 : 3.5)),
          fill: t.isCritical ? theme.textPrimary : theme.textSecondary,
          "font-family": theme.fontFamily,
          "font-size": isCompact ? 8.5 : 10,
          "font-weight": t.isCritical ? "700" : "400",
          "text-anchor": "end"
        },
        truncateLabel(t.label, maxChars)
      )
    );
  }

  const clipped = elSvg("g", { class: "ggbi-marks", "clip-path": `url(#${clipId})` });
  let markCount = 0;

  // Dependency connector arrows (orthogonal elbow routing)
  for (let i = 0; i < cpm.edges.length; i++) {
    const edge = cpm.edges[i];
    const from = posById.get(edge.from);
    const to = posById.get(edge.to);
    if (!from || !to) continue;
    const midX = safeNum(to.esX >= from.efX + 6 ? (from.efX + to.esX) * 0.5 : from.efX + 6);
    const d = [
      `M${from.efX.toFixed(1)},${from.laneY.toFixed(1)}`,
      `L${midX.toFixed(1)},${from.laneY.toFixed(1)}`,
      `L${midX.toFixed(1)},${to.laneY.toFixed(1)}`,
      `L${to.esX.toFixed(1)},${to.laneY.toFixed(1)}`
    ].join(" ");
    clipped.appendChild(
      elSvg("path", {
        class: edge.isCritical ? "ggbi-gantt-edge ggbi-gantt-edge-critical" : "ggbi-gantt-edge",
        d,
        fill: "none",
        stroke: edge.isCritical ? criticalColor : theme.textMuted,
        "stroke-width": edge.isCritical ? 1.6 : 1,
        "stroke-dasharray": edge.isCritical ? undefined : "3,2",
        "marker-end": `url(#${edge.isCritical ? arrowCritId : arrowNormId})`,
        opacity: edge.isCritical ? 0.95 : 0.65
      })
    );
  }

  // Slack whiskers, task bars, and milestone diamonds
  for (let i = 0; i < sortedTasks.length; i++) {
    const t = sortedTasks[i];
    const pos = posById.get(t.id)!;
    const row = rowById.get(t.id) ?? rows[0];

    // Slack whisker line from earlyFinish to lateFinish
    if (!t.inCycle && Number.isFinite(t.totalSlack) && t.totalSlack > 1e-6) {
      const lfX = safeNum(xScale.scale(t.lateFinish));
      clipped.appendChild(
        elSvg("line", {
          class: "ggbi-gantt-slack",
          x1: pos.efX,
          y1: pos.laneY,
          x2: lfX,
          y2: pos.laneY,
          stroke: theme.textMuted,
          "stroke-width": 1.3,
          "stroke-dasharray": "3,3"
        })
      );
      clipped.appendChild(
        elSvg("line", {
          class: "ggbi-gantt-slack-cap",
          x1: lfX,
          y1: safeNum(pos.laneY - barH * 0.35),
          x2: lfX,
          y2: safeNum(pos.laneY + barH * 0.35),
          stroke: theme.textMuted,
          "stroke-width": 1.4
        })
      );
    }

    const tooltip = buildRowTooltip(row, columnLabels, [
      { displayName: "Task", value: t.label },
      { displayName: "Duration", value: formatNum(t.duration, 2) },
      { displayName: "ES → EF", value: `${formatNum(t.earlyStart, 1)} → ${formatNum(t.earlyFinish, 1)}` },
      { displayName: "LS → LF", value: `${formatNum(t.lateStart, 1)} → ${formatNum(t.lateFinish, 1)}` },
      { displayName: "Total Slack", value: Number.isFinite(t.totalSlack) ? formatNum(t.totalSlack, 2) : "Cycle" },
      { displayName: "Free Slack", value: Number.isFinite(t.freeSlack) ? formatNum(t.freeSlack, 2) : "Cycle" },
      { displayName: "Critical Path", value: t.isCritical ? "Yes" : "No" },
      { displayName: "Depends On", value: t.dependsOn.length > 0 ? t.dependsOn.join(", ") : "None" }
    ]);

    if (t.isMilestone) {
      const r = Math.max(4, Math.min(8, barH * 0.55));
      const pts = [
        `${pos.esX.toFixed(1)},${(pos.laneY - r).toFixed(1)}`,
        `${(pos.esX + r).toFixed(1)},${pos.laneY.toFixed(1)}`,
        `${pos.esX.toFixed(1)},${(pos.laneY + r).toFixed(1)}`,
        `${(pos.esX - r).toFixed(1)},${pos.laneY.toFixed(1)}`
      ].join(" ");
      const diamond = elSvg("polygon", {
        class: t.isCritical ? "ggbi-gantt-milestone ggbi-gantt-critical" : "ggbi-gantt-milestone",
        points: pts,
        fill: t.isCritical ? criticalColor : colorScale.getColor(t.group),
        stroke: t.isCritical ? criticalBorder : theme.textPrimary,
        "stroke-width": t.isCritical ? 2 : 1.2
      });
      attachMarkInteractivity(diamond, {
        rowIndex: row.rowIndex,
        ariaLabel: `Milestone ${t.label} at ${formatNum(t.earlyStart, 1)}${t.isCritical ? ", Critical Path" : ""}`,
        selectionId: row.selectionId,
        tooltip,
        callbacks,
        theme,
        highContrast,
        baseOpacity: 0.96,
        applyOpacity: false
      });
      clipped.appendChild(diamond);
      markCount++;
    } else {
      const w = Math.max(2, pos.efX - pos.esX);
      const y = safeNum(pos.laneY - barH * 0.5);
      const fill = t.isCritical
        ? `url(#${critPatId})`
        : colorScale.getColor(t.group);
      const stroke = t.inCycle
        ? theme.textPrimary
        : t.isCritical
          ? criticalBorder
          : hc
            ? highContrast.foreground
            : theme.panelBackground;
      const bar = elSvg("rect", {
        class: t.isCritical ? "ggbi-gantt-bar ggbi-gantt-critical" : "ggbi-gantt-bar",
        x: pos.esX,
        y,
        width: w,
        height: barH,
        rx: 2,
        fill,
        stroke,
        "stroke-width": t.isCritical ? 2 : 1,
        "stroke-dasharray": t.inCycle ? "3,2" : undefined
      });
      attachMarkInteractivity(bar, {
        rowIndex: row.rowIndex,
        ariaLabel: `${t.label}: ${formatNum(t.earlyStart, 1)} to ${formatNum(t.earlyFinish, 1)}, slack ${Number.isFinite(t.totalSlack) ? formatNum(t.totalSlack, 1) : "cycle"}${t.isCritical ? ", Critical Path" : ""}`,
        selectionId: row.selectionId,
        tooltip,
        callbacks,
        theme,
        highContrast,
        baseOpacity: 0.94,
        applyOpacity: false
      });
      clipped.appendChild(bar);
      markCount++;

      // Duration label inside wide bars
      if (!isCompact && w >= 28 && barH >= 12) {
        clipped.appendChild(
          elSvg(
            "text",
            {
              x: safeNum(pos.esX + w * 0.5),
              y: safeNum(pos.laneY + 3),
              fill: t.isCritical ? theme.textPrimary : theme.panelBackground,
              stroke: t.isCritical ? theme.panelBackground : "none",
              "stroke-width": t.isCritical ? 3 : 0,
              "stroke-linejoin": "round",
              "paint-order": t.isCritical ? "stroke" : undefined,
              "font-family": theme.fontFamily,
              "font-size": 8.5,
              "font-weight": "700",
              "text-anchor": "middle",
              "pointer-events": "none"
            },
            `${formatNum(t.duration, 1)}${t.isCritical ? "*" : ""}`
          )
        );
      }
    }
  }

  panelGroup.appendChild(clipped);

  // Header badge: total project duration + critical path legend (never color alone)
  const headerY = safeNum(panelRect.y + (isCompact ? 11 : 15));
  const durText = cpm.hasCycle
    ? `Total: ${formatNum(cpm.projectDuration, 1)}  ·  ⚠ Cycle (${cpm.cycleTaskIds.length})`
    : `Total: ${formatNum(cpm.projectDuration, 1)}  ·  Critical: ${cpm.criticalPathIds.length}`;
  panelGroup.appendChild(
    elSvg(
      "text",
      {
        class: "ggbi-gantt-duration-badge",
        x: safeNum(panelRect.x + panelRect.width - 4),
        y: headerY,
        fill: theme.textPrimary,
        "font-family": theme.fontFamily,
        "font-size": isCompact ? 8.5 : 10,
        "font-weight": "600",
        "text-anchor": "end"
      },
      durText
    )
  );

  if (!isCompact) {
    const leg = elSvg("g", { class: "ggbi-gantt-legend" });
    let lx = safeNum(chartX);
    // Critical swatch (hatched + thick border)
    leg.appendChild(
      elSvg("rect", {
        x: lx,
        y: headerY - 8,
        width: 12,
        height: 8,
        fill: `url(#${critPatId})`,
        stroke: criticalBorder,
        "stroke-width": 1.6
      })
    );
    leg.appendChild(
      elSvg("text", { x: lx + 16, y: headerY, fill: theme.textSecondary, "font-family": theme.fontFamily, "font-size": 9 }, "Critical (*)")
    );
    lx += 80;
    // Slack swatch
    leg.appendChild(
      elSvg("line", {
        x1: lx,
        y1: headerY - 4,
        x2: lx + 14,
        y2: headerY - 4,
        stroke: theme.textMuted,
        "stroke-width": 1.3,
        "stroke-dasharray": "3,3"
      })
    );
    leg.appendChild(
      elSvg("text", { x: lx + 18, y: headerY, fill: theme.textSecondary, "font-family": theme.fontFamily, "font-size": 9 }, "Slack")
    );
    lx += 54;
    // Milestone diamond swatch
    leg.appendChild(
      elSvg("polygon", {
        points: `${lx + 4},${headerY - 8} ${lx + 8},${headerY - 4} ${lx + 4},${headerY} ${lx},${headerY - 4}`,
        fill: colorScale.getColor(undefined),
        stroke: theme.textPrimary,
        "stroke-width": 1
      })
    );
    leg.appendChild(
      elSvg("text", { x: lx + 12, y: headerY, fill: theme.textSecondary, "font-family": theme.fontFamily, "font-size": 9 }, "Milestone")
    );
    panelGroup.appendChild(leg);
  }

  return {
    renderMode: "svg",
    markCount,
    visibleLabelCount: sortedTasks.length
  };
}
