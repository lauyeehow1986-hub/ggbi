import type { GGDataRow } from "@ggbi/core";
import {
  computeProcessMiningDfg,
  computeProcessMiningDfgFromEdges,
  type EventLogRow,
  type ProcessMiningEdgeInput
} from "@ggbi/reliability";
import {
  attachMarkInteractivity,
  elSvg,
  formatNum,
  getStatusPalette,
  safeNum,
  truncateLabel
} from "./svgHelpers";
import type { PanelRenderContext, PanelRenderResult } from "./types";

function drawEmpty(
  ctx: PanelRenderContext<unknown>,
  message: string
): PanelRenderResult {
  const { panelGroup, panelRect, theme } = ctx;
  const isCompact = panelRect.width < 320 || panelRect.height < 160;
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

function appendArrowMarker(
  defs: SVGDefsElement,
  id: string,
  color: string
): void {
  const marker = elSvg("marker", {
    id,
    viewBox: "0 0 10 10",
    refX: 8,
    refY: 5,
    markerWidth: 6,
    markerHeight: 6,
    orient: "auto-start-reverse"
  });
  marker.appendChild(
    elSvg("path", {
      d: "M 0 1 L 10 5 L 0 9 z",
      fill: color
    })
  );
  defs.appendChild(marker);
}

function parseNodeTimestamp(y: GGDataRow<unknown>["y"]): number | null {
  if (typeof y === "number" && Number.isFinite(y)) {
    return y;
  }
  return null;
}

function strOf(v: unknown): string {
  if (v === null || v === undefined) return "";
  if (v instanceof Date && Number.isFinite(v.getTime())) {
    return v.toISOString().slice(0, 10);
  }
  return String(v).trim();
}

export function renderProcessMiningDfg<TSelectionId>(
  ctx: PanelRenderContext<TSelectionId>
): PanelRenderResult {
  const {
    defs,
    panelGroup,
    panelRect,
    rows,
    theme,
    columnLabels,
    highContrast,
    callbacks,
    clipId
  } = ctx;

  const isCompact = panelRect.width < 320 || panelRect.height < 160;
  const hc = Boolean(highContrast?.isHighContrast);
  const status = getStatusPalette(theme, highContrast);

  interface ParsedRow {
    x: string;
    act: string;
    y: number;
    size: number | undefined;
    resource: string | undefined;
    row: GGDataRow<TSelectionId>;
  }

  const parsed: ParsedRow[] = [];
  const xCounts = new Map<string, number>();
  const xSet = new Set<string>();
  const actSet = new Set<string>();
  const pairSet = new Set<string>();
  let hasDuplicatePair = false;

  for (let i = 0; i < rows.length; i++) {
    const row = rows[i];
    const x = strOf(row.x);
    const act = strOf(row.color) || strOf(row.label);
    const y = parseNodeTimestamp(row.y);
    if (!x || !act || y === null) {
      continue;
    }
    const resource = strOf(row.facetCol) || undefined;
    const size = typeof row.size === "number" && Number.isFinite(row.size) && row.size >= 0 ? row.size : undefined;
    parsed.push({ x, act, y, size, resource, row });
    xCounts.set(x, (xCounts.get(x) ?? 0) + 1);
    xSet.add(x);
    actSet.add(act);
    const pairKey = `${x}\u0000${act}`;
    if (pairSet.has(pairKey)) {
      hasDuplicatePair = true;
    }
    pairSet.add(pairKey);
  }

  if (parsed.length === 0) {
    return drawEmpty(
      ctx as PanelRenderContext<unknown>,
      "Bind Case/Source (X), Timestamp/Count (Y), Activity/Target (Color/Label)"
    );
  }

  // Auto-detect event-log mode vs pre-aggregated edge mode
  let maxPerX = 0;
  for (const c of xCounts.values()) {
    if (c > maxPerX) maxPerX = c;
  }
  let overlapCount = 0;
  for (const id of xSet) {
    if (actSet.has(id)) overlapCount++;
  }

  const xHint = columnLabels.x ?? "";
  const yHint = columnLabels.y ?? "";
  const cHint = `${columnLabels.color ?? ""} ${columnLabels.label ?? ""}`;
  const explicitEventHint =
    /case|trace|event/i.test(xHint) || /time|date|ts|epoch/i.test(yHint) || /activity/i.test(cHint);
  const explicitEdgeHint =
    /source|from/i.test(xHint) || /target|to/i.test(cHint) || /count|freq|weight|trans/i.test(yHint);

  let isEventLog: boolean;
  if (explicitEventHint && !explicitEdgeHint) {
    isEventLog = true;
  } else if (explicitEdgeHint && !explicitEventHint) {
    isEventLog = false;
  } else if (overlapCount > 0 && !hasDuplicatePair) {
    isEventLog = false;
  } else if (maxPerX >= 2) {
    isEventLog = true;
  } else {
    isEventLog = false;
  }

  const dfg = isEventLog
    ? computeProcessMiningDfg(
        parsed.map(
          (p): EventLogRow => ({
            caseId: p.x,
            activity: p.act,
            timestamp: p.y,
            resource: p.resource
          })
        )
      )
    : computeProcessMiningDfgFromEdges(
        parsed.map(
          (p): ProcessMiningEdgeInput => ({
            source: p.x,
            target: p.act,
            count: p.y > 0 ? p.y : 0,
            avgDuration: p.size
          })
        )
      );

  if (dfg.nodes.length === 0) {
    return drawEmpty(
      ctx as PanelRenderContext<unknown>,
      "No valid transitions found in dataset"
    );
  }

  // Representative row lookup for interactivity
  const rowByNode = new Map<string, GGDataRow<TSelectionId>>();
  const rowByEdge = new Map<string, GGDataRow<TSelectionId>>();
  for (let i = 0; i < parsed.length; i++) {
    const p = parsed[i];
    if (!rowByNode.has(p.act)) rowByNode.set(p.act, p.row);
    if (!isEventLog) {
      if (!rowByNode.has(p.x)) rowByNode.set(p.x, p.row);
      if (!rowByEdge.has(`${p.x}\u0000${p.act}`)) {
        rowByEdge.set(`${p.x}\u0000${p.act}`, p.row);
      }
    }
  }

  // Panel background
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

  // Colors
  const happyColor = hc
    ? (highContrast?.hyperlink ?? highContrast?.foreground ?? "#FFFF00")
    : status.ok;
  const edgeNormalColor = hc
    ? (highContrast?.foregroundNeutralSecondary ?? highContrast?.foreground ?? "#CCCCCC")
    : theme.isDark
      ? "#94A3B8"
      : "#64748B";
  const startAccent = hc
    ? (highContrast?.good ?? highContrast?.foreground ?? "#00FF00")
    : "#009E73";
  const endAccent = hc
    ? (highContrast?.bad ?? highContrast?.foreground ?? "#FF00FF")
    : "#D55E00";

  const arrowNormalId = `${clipId}-dfg-arrow`;
  const arrowHappyId = `${clipId}-dfg-arrow-happy`;
  appendArrowMarker(defs, arrowNormalId, edgeNormalColor);
  appendArrowMarker(defs, arrowHappyId, happyColor);

  const badgeH = isCompact ? 16 : 22;
  const padX = isCompact ? 28 : 56;
  const padY = isCompact ? 22 : 34;

  // Estimate max nodes in any single layer to size boxes cleanly
  const layerCounts = new Map<number, number>();
  for (let i = 0; i < dfg.nodes.length; i++) {
    const l = dfg.nodes[i].layer;
    layerCounts.set(l, (layerCounts.get(l) ?? 0) + 1);
  }
  let maxNodesInLayer = 1;
  for (const c of layerCounts.values()) {
    if (c > maxNodesInLayer) maxNodesInLayer = c;
  }

  const numLayers = Math.max(1, dfg.maxLayer + 1);
  const availW = Math.max(40, panelRect.width - padX * 2);
  const availH = Math.max(40, panelRect.height - badgeH - padY * 2);
  const nodeW = Math.max(
    36,
    Math.min(isCompact ? 68 : 118, (availW / numLayers) * 0.72)
  );
  const nodeH = Math.max(
    22,
    Math.min(isCompact ? 32 : 44, (availH / maxNodesInLayer) * 0.68)
  );

  const innerX = panelRect.x + Math.max(nodeW * 0.55, padX * 0.5);
  const innerY = panelRect.y + badgeH + Math.max(nodeH * 0.6, padY * 0.5);
  const innerW = Math.max(10, panelRect.width - Math.max(nodeW * 1.1, padX));
  const innerH = Math.max(10, panelRect.height - badgeH - Math.max(nodeH * 1.2, padY));

  const coords = new Map<string, { cx: number; cy: number }>();
  let maxNodeCount = 1;
  for (let i = 0; i < dfg.nodes.length; i++) {
    const node = dfg.nodes[i];
    if (node.count > maxNodeCount) maxNodeCount = node.count;
    coords.set(node.id, {
      cx: safeNum(innerX + node.nx * innerW),
      cy: safeNum(innerY + node.ny * innerH)
    });
  }

  let maxEdgeCount = 1;
  for (let i = 0; i < dfg.edges.length; i++) {
    if (dfg.edges[i].count > maxEdgeCount) maxEdgeCount = dfg.edges[i].count;
  }

  const edgesGroup = elSvg("g", { class: "ggbi-dfg-edges" });
  const nodesGroup = elSvg("g", { class: "ggbi-dfg-nodes" });
  const edgeLabelGroup = elSvg("g", { class: "ggbi-dfg-edge-labels" });

  let markCount = 0;
  let visibleLabelCount = 0;

  // Render directional edges
  for (let i = 0; i < dfg.edges.length; i++) {
    const edge = dfg.edges[i];
    const src = coords.get(edge.source);
    const dst = coords.get(edge.target);
    if (!src || !dst) continue;

    const strokeW = safeNum(1.2 + (edge.count / maxEdgeCount) * (isCompact ? 2.8 : 4.2));
    const edgeColor = edge.isHappyPath ? happyColor : edgeNormalColor;
    const markerRef = `url(#${edge.isHappyPath ? arrowHappyId : arrowNormalId})`;

    let d: string;
    let labelX: number;
    let labelY: number;

    if (edge.isSelfLoop) {
      const topY = safeNum(src.cy - nodeH * 0.5);
      const loopH = Math.max(18, nodeH * 0.85);
      const x1 = safeNum(src.cx - nodeW * 0.22);
      const x2 = safeNum(src.cx + nodeW * 0.22);
      d = `M${x1.toFixed(1)},${topY.toFixed(1)} C${(x1 - 8).toFixed(1)},${(topY - loopH).toFixed(1)} ${(x2 + 8).toFixed(1)},${(topY - loopH).toFixed(1)} ${x2.toFixed(1)},${topY.toFixed(1)}`;
      labelX = src.cx;
      labelY = safeNum(topY - loopH * 0.72);
    } else if (edge.isBackEdge || dst.cx < src.cx - 4) {
      const x1 = safeNum(src.cx);
      const y1 = safeNum(src.cy + nodeH * 0.5);
      const x2 = safeNum(dst.cx);
      const y2 = safeNum(dst.cy + nodeH * 0.5);
      const arcDrop = Math.min(54, Math.max(22, Math.abs(x1 - x2) * 0.22));
      const cyCtrl = safeNum(Math.max(y1, y2) + arcDrop);
      d = `M${x1.toFixed(1)},${y1.toFixed(1)} C${x1.toFixed(1)},${cyCtrl.toFixed(1)} ${x2.toFixed(1)},${cyCtrl.toFixed(1)} ${x2.toFixed(1)},${y2.toFixed(1)}`;
      labelX = safeNum((x1 + x2) * 0.5);
      labelY = safeNum(cyCtrl - 6);
    } else {
      const goingRight = dst.cx >= src.cx;
      const x1 = safeNum(goingRight ? src.cx + nodeW * 0.5 : src.cx);
      const y1 = safeNum(goingRight ? src.cy : src.cy + nodeH * 0.5);
      const x2 = safeNum(goingRight ? dst.cx - nodeW * 0.5 : dst.cx);
      const y2 = safeNum(goingRight ? dst.cy : dst.cy - nodeH * 0.5);
      const dx = (x2 - x1) * 0.45;
      const cx1 = safeNum(goingRight ? x1 + dx : x1);
      const cy1 = safeNum(goingRight ? y1 : (y1 + y2) * 0.5);
      const cx2 = safeNum(goingRight ? x2 - dx : x2);
      const cy2 = safeNum(goingRight ? y2 : (y1 + y2) * 0.5);
      d = `M${x1.toFixed(1)},${y1.toFixed(1)} C${cx1.toFixed(1)},${cy1.toFixed(1)} ${cx2.toFixed(1)},${cy2.toFixed(1)} ${x2.toFixed(1)},${y2.toFixed(1)}`;
      labelX = safeNum((x1 + x2) * 0.5);
      labelY = safeNum((y1 + y2) * 0.5 - 5);
    }

    const edgePath = elSvg("path", {
      class: `ggbi-dfg-edge${edge.isHappyPath ? " ggbi-dfg-happy-edge" : ""}`,
      d,
      fill: "none",
      stroke: edgeColor,
      "stroke-width": strokeW,
      "stroke-dasharray": edge.isBackEdge ? "5,3" : undefined,
      "marker-end": markerRef
    });

    const edgeRow = rowByEdge.get(`${edge.source}\u0000${edge.target}`) ?? parsed[0].row;
    const edgeTooltip = [
      { displayName: "Transition", value: `${edge.source} → ${edge.target}` },
      { displayName: "Count", value: formatNum(edge.count, 0) }
    ];
    if (edge.hasDuration) {
      edgeTooltip.push({ displayName: "Mean Duration", value: formatNum(edge.meanDuration, 2) });
    }
    if (edge.isHappyPath) {
      edgeTooltip.push({ displayName: "Path", value: "Happy Path" });
    }

    attachMarkInteractivity(edgePath, {
      rowIndex: markCount,
      ariaLabel: `${edge.source} to ${edge.target}: ${formatNum(edge.count, 0)}`,
      selectionId: edgeRow.selectionId,
      tooltip: { items: edgeTooltip, selectionId: edgeRow.selectionId },
      callbacks,
      theme,
      highContrast,
      baseOpacity: edge.isHappyPath ? 0.95 : 0.68
    });
    edgesGroup.appendChild(edgePath);
    markCount++;

    // Edge label (count + optional mean duration)
    if (!isCompact || dfg.edges.length <= 8) {
      const labelText =
        edge.hasDuration && edge.meanDuration > 0 && !isCompact
          ? `${formatNum(edge.count, 0)} (${formatNum(edge.meanDuration, 1)})`
          : formatNum(edge.count, 0);
      edgeLabelGroup.appendChild(
        elSvg(
          "text",
          {
            class: "ggbi-dfg-edge-label",
            x: labelX,
            y: labelY,
            fill: edge.isHappyPath ? happyColor : theme.textSecondary,
            stroke: theme.panelBackground,
            "stroke-width": 2.6,
            "paint-order": "stroke",
            "font-family": theme.fontFamily,
            "font-size": isCompact ? 7.5 : 8.5,
            "font-weight": edge.isHappyPath ? "700" : "500",
            "text-anchor": "middle"
          },
          labelText
        )
      );
      visibleLabelCount++;
    }
  }

  // Render activity node boxes
  const fontSize = isCompact ? 7.5 : Math.min(10, theme.fontSizeLabel);
  for (let i = 0; i < dfg.nodes.length; i++) {
    const node = dfg.nodes[i];
    const pos = coords.get(node.id);
    if (!pos) continue;

    const intensity = Math.max(0.1, Math.min(1, node.count / maxNodeCount));
    const fill = hc
      ? (highContrast?.background ?? "#000000")
      : theme.isDark
        ? `rgba(56, 189, 248, ${(0.12 + intensity * 0.34).toFixed(2)})`
        : `rgba(0, 114, 178, ${(0.08 + intensity * 0.28).toFixed(2)})`;
    const stroke = node.isHappyPath
      ? happyColor
      : hc
        ? (highContrast?.foreground ?? "#FFFFFF")
        : theme.textSecondary;

    const rx = safeNum(pos.cx - nodeW * 0.5);
    const ry = safeNum(pos.cy - nodeH * 0.5);

    const box = elSvg("rect", {
      class: `ggbi-dfg-node${node.isHappyPath ? " ggbi-dfg-happy-node" : ""}${node.isStart ? " ggbi-dfg-start" : ""}${node.isEnd ? " ggbi-dfg-end" : ""}`,
      x: rx,
      y: ry,
      width: safeNum(nodeW),
      height: safeNum(nodeH),
      rx: 6,
      fill,
      stroke,
      "stroke-width": node.isHappyPath ? 2.2 : 1.2
    });

    const nodeRow = rowByNode.get(node.id) ?? parsed[0].row;
    const nodeTooltip = [
      { displayName: "Activity", value: node.label },
      { displayName: "Count", value: formatNum(node.count, 0) },
      { displayName: "In / Out", value: `${formatNum(node.inCount, 0)} / ${formatNum(node.outCount, 0)}` }
    ];
    if (node.isStart) nodeTooltip.push({ displayName: "Role", value: "Start Activity" });
    if (node.isEnd) nodeTooltip.push({ displayName: "Role", value: "End Activity" });

    attachMarkInteractivity(box, {
      rowIndex: markCount,
      ariaLabel: `${node.label}: count ${formatNum(node.count, 0)}`,
      selectionId: nodeRow.selectionId,
      tooltip: { items: nodeTooltip, selectionId: nodeRow.selectionId },
      callbacks,
      theme,
      highContrast,
      baseOpacity: 0.98
    });
    nodesGroup.appendChild(box);
    markCount++;

    // Start / End accent bars
    if (node.isStart) {
      nodesGroup.appendChild(
        elSvg("rect", {
          class: "ggbi-dfg-start-accent",
          x: rx,
          y: safeNum(ry + 3),
          width: 4,
          height: Math.max(4, safeNum(nodeH - 6)),
          rx: 2,
          fill: startAccent
        })
      );
    }
    if (node.isEnd) {
      nodesGroup.appendChild(
        elSvg("rect", {
          class: "ggbi-dfg-end-accent",
          x: safeNum(rx + nodeW - 4),
          y: safeNum(ry + 3),
          width: 4,
          height: Math.max(4, safeNum(nodeH - 6)),
          rx: 2,
          fill: endAccent
        })
      );
    }

    // Node label & count
    const maxChars = Math.max(4, Math.floor((nodeW - 12) / (fontSize * 0.56)));
    const showSubCount = nodeH >= 28;
    nodesGroup.appendChild(
      elSvg(
        "text",
        {
          class: "ggbi-dfg-node-label",
          x: pos.cx,
          y: safeNum(showSubCount ? pos.cy - 2 : pos.cy + fontSize * 0.34),
          fill: theme.textPrimary,
          "font-family": theme.fontFamily,
          "font-size": fontSize,
          "font-weight": "600",
          "text-anchor": "middle",
          "pointer-events": "none"
        },
        truncateLabel(node.label, maxChars)
      )
    );
    visibleLabelCount++;

    if (showSubCount) {
      nodesGroup.appendChild(
        elSvg(
          "text",
          {
            class: "ggbi-dfg-node-count",
            x: pos.cx,
            y: safeNum(pos.cy + fontSize + 1),
            fill: theme.textSecondary,
            "font-family": theme.fontFamily,
            "font-size": Math.max(7, fontSize - 1.5),
            "text-anchor": "middle",
            "pointer-events": "none"
          },
          `n=${formatNum(node.count, 0)}`
        )
      );
    }
  }

  panelGroup.appendChild(edgesGroup);
  panelGroup.appendChild(nodesGroup);
  panelGroup.appendChild(edgeLabelGroup);

  // Summary badge (Variants, Happy Path, Nodes/Edges)
  const happyShareStr =
    dfg.happyPath !== null
      ? isEventLog
        ? `${formatNum(dfg.happyPath.share * 100, 0)}%`
        : `${formatNum(dfg.happyPath.count, 0)}`
      : "—";
  const badgeText = isCompact
    ? `${isEventLog ? `V:${dfg.variantCount}` : "Edges"} | ${dfg.nodes.length}N/${dfg.edges.length}E`
    : `${isEventLog ? `Variants: ${dfg.variantCount}` : "Mode: Edge"}  ·  Happy Path: ${happyShareStr}  ·  ${dfg.nodes.length}N / ${dfg.edges.length}E`;

  panelGroup.appendChild(
    elSvg(
      "text",
      {
        class: "ggbi-summary-badge",
        x: safeNum(panelRect.x + panelRect.width - 4),
        y: safeNum(panelRect.y + (isCompact ? 11 : 13)),
        fill: theme.textPrimary,
        "font-family": theme.fontFamily,
        "font-size": isCompact ? 8 : Math.min(10.5, theme.fontSizeLabel),
        "font-weight": "600",
        "text-anchor": "end"
      },
      truncateLabel(badgeText, isCompact ? 34 : 80)
    )
  );
  visibleLabelCount++;

  return { renderMode: "svg", markCount, visibleLabelCount };
}
