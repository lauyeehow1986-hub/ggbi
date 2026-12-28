import { computeNetworkGraph, type NetworkNode } from "@ggbi/network";
import { getDiscreteColor, type GGDataRow } from "@ggbi/core";
import {
  attachMarkInteractivity,
  elSvg,
  formatNum,
  safeNum,
  truncateLabel
} from "./svgHelpers";
import type { PanelRenderContext, PanelRenderResult } from "./types";

function toTrimmedString(value: GGDataRow["x"] | GGDataRow["color"] | GGDataRow["label"]): string {
  if (value === null || value === undefined) return "";
  if (value instanceof Date) return value.toISOString().slice(0, 10);
  return String(value).trim();
}

function toFiniteWeight(value: number | null | undefined): number {
  return typeof value === "number" && Number.isFinite(value) && value > 0 ? value : 1;
}

function getContrastText(hexColor: string): string {
  const m = /^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/.exec(hexColor.trim());
  if (!m) return "#FFFFFF";
  const raw = m[1];
  const full = raw.length === 3 ? raw[0] + raw[0] + raw[1] + raw[1] + raw[2] + raw[2] : raw;
  const toLinear = (ch: number): number => {
    const s = ch / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  };
  const lum =
    0.2126 * toLinear(parseInt(full.slice(0, 2), 16)) +
    0.7152 * toLinear(parseInt(full.slice(2, 4), 16)) +
    0.0722 * toLinear(parseInt(full.slice(4, 6), 16));
  return lum > 0.42 ? "#111827" : "#FFFFFF";
}

function buildPolygonPoints(cx: number, cy: number, r: number, sides: number, rotRad: number): string {
  const pts: string[] = [];
  for (let i = 0; i < sides; i++) {
    const a = rotRad + (Math.PI * 2 * i) / sides;
    pts.push(`${(cx + Math.cos(a) * r).toFixed(2)},${(cy + Math.sin(a) * r).toFixed(2)}`);
  }
  return pts.join(" ");
}

function createNodeShape(
  community: number,
  cx: number,
  cy: number,
  r: number,
  fill: string,
  stroke: string,
  strokeWidth: number
): SVGElement {
  const shapeIdx = Math.abs(community) % 5;
  const dash = shapeIdx === 4 ? "3,2" : undefined;

  if (shapeIdx === 1) {
    return elSvg("polygon", {
      class: "ggbi-network-node",
      points: buildPolygonPoints(cx, cy, r * 1.15, 4, 0),
      fill,
      stroke,
      "stroke-width": strokeWidth
    });
  }
  if (shapeIdx === 2) {
    return elSvg("rect", {
      class: "ggbi-network-node",
      x: cx - r * 0.9,
      y: cy - r * 0.9,
      width: r * 1.8,
      height: r * 1.8,
      rx: Math.min(3, r * 0.25),
      fill,
      stroke,
      "stroke-width": strokeWidth
    });
  }
  if (shapeIdx === 3) {
    return elSvg("polygon", {
      class: "ggbi-network-node",
      points: buildPolygonPoints(cx, cy, r * 1.18, 3, -Math.PI / 2),
      fill,
      stroke,
      "stroke-width": strokeWidth
    });
  }
  return elSvg("circle", {
    class: "ggbi-network-node",
    cx,
    cy,
    r,
    fill,
    stroke,
    "stroke-width": strokeWidth,
    "stroke-dasharray": dash
  });
}

function drawEmptyState(
  panelGroup: SVGGElement,
  panelRect: PanelRenderContext["panelRect"],
  theme: PanelRenderContext["theme"],
  message: string
): PanelRenderResult {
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
        fill: theme.textSecondary,
        "font-family": theme.fontFamily,
        "font-size": panelRect.width < 320 ? 10 : 12,
        "text-anchor": "middle",
        "dominant-baseline": "middle"
      },
      message
    )
  );
  return { renderMode: "svg", markCount: 0, visibleLabelCount: 0 };
}

export function renderNetworkGraph<TSelectionId>(
  ctx: PanelRenderContext<TSelectionId>
): PanelRenderResult {
  const { panelGroup, panelRect, rows, spec, theme, highContrast, callbacks, columnLabels } = ctx;
  const isHC = Boolean(highContrast?.isHighContrast);
  const layout = spec.networkV5?.networkLayout ?? "force";

  const edgeInputs: Array<{ source: string; target: string; weight: number }> = [];
  const edgeRowMap = new Map<string, GGDataRow<TSelectionId>>();
  const nodeRowMap = new Map<string, GGDataRow<TSelectionId>>();

  for (let i = 0; i < rows.length; i++) {
    const row = rows[i];
    const source = toTrimmedString(row.x);
    const targetRaw = toTrimmedString(row.color);
    const target = targetRaw || toTrimmedString(row.label);
    if (!source || !target) continue;

    const weight = toFiniteWeight(row.y);
    edgeInputs.push({ source, target, weight });

    const pairA = `${source}\u0000${target}`;
    const pairB = `${target}\u0000${source}`;
    if (!edgeRowMap.has(pairA)) edgeRowMap.set(pairA, row);
    if (!edgeRowMap.has(pairB)) edgeRowMap.set(pairB, row);
    if (!nodeRowMap.has(source)) nodeRowMap.set(source, row);
    if (!nodeRowMap.has(target)) nodeRowMap.set(target, row);
  }

  const graph = computeNetworkGraph(edgeInputs, {
    layout,
    seed: 42,
    directed: false,
    padding: 0.08
  });

  if (graph.nodes.length === 0) {
    return drawEmptyState(
      panelGroup,
      panelRect,
      theme,
      "Bind Source (X), Target (Color/Label), and optional Weight (Y)"
    );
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

  const isCompact = panelRect.width < 320 || panelRect.height < 210;
  const headerH = isCompact ? 20 : 28;
  const legendH = !isCompact && graph.communityCount <= 8 && panelRect.height >= 260 ? 22 : 0;
  const padX = isCompact ? 18 : 34;
  const padY = isCompact ? 14 : 24;

  const plotX = panelRect.x + padX;
  const plotY = panelRect.y + headerH + padY * 0.5;
  const plotW = Math.max(24, panelRect.width - padX * 2);
  const plotH = Math.max(24, panelRect.height - headerH - legendH - padY);

  // Summary badge
  const badgeText = isCompact
    ? `C=${graph.communityCount} · d=${graph.density.toFixed(2)}`
    : `${layout === "circular" ? "Circular" : "Force"} · ${graph.communityCount} Communities · Density ${graph.density.toFixed(2)} · ${graph.nodes.length} Nodes`;
  const badgeFontSize = isCompact ? 9 : 10.5;
  const maxBadgeW = Math.max(92, panelRect.width - 12);
  const fullBadgeW = Math.max(92, badgeText.length * badgeFontSize * 0.58 + 20);
  const badgeW = Math.min(maxBadgeW, fullBadgeW);
  const renderedBadgeText =
    fullBadgeW <= maxBadgeW
      ? badgeText
      : truncateLabel(badgeText, Math.max(12, Math.floor((badgeW - 20) / (badgeFontSize * 0.58))));
  const badgeG = elSvg("g", { class: "ggbi-network-summary" });
  badgeG.appendChild(
    elSvg("rect", {
      x: safeNum(panelRect.x + 8),
      y: safeNum(panelRect.y + 4),
      width: badgeW,
      height: isCompact ? 15 : 19,
      rx: 4,
      fill: isHC ? highContrast?.background ?? "#000000" : theme.panelBackground,
      stroke: isHC ? highContrast?.foreground ?? "#FFFFFF" : theme.panelBorder || theme.gridMajor,
      "stroke-width": 1
    })
  );
  badgeG.appendChild(
    elSvg(
      "text",
      {
        x: safeNum(panelRect.x + 16),
        y: safeNum(panelRect.y + (isCompact ? 14.5 : 16.5)),
        fill: theme.textPrimary,
        "font-family": theme.fontFamily,
        "font-size": badgeFontSize,
        "font-weight": "600"
      },
      renderedBadgeText
    )
  );
  panelGroup.appendChild(badgeG);

  const nodePositions = new Map<string, { x: number; y: number; r: number; node: NetworkNode }>();
  let maxDeg = 1;
  let maxBetw = 0;
  for (let i = 0; i < graph.nodes.length; i++) {
    const n = graph.nodes[i];
    if (n.degree > maxDeg) maxDeg = n.degree;
    if (n.betweenness > maxBetw) maxBetw = n.betweenness;
  }

  const minR = isCompact ? 4.5 : 7;
  const maxR = isCompact ? 11 : Math.min(22, Math.max(12, Math.min(plotW, plotH) * 0.05));

  for (let i = 0; i < graph.nodes.length; i++) {
    const node = graph.nodes[i];
    const degNorm = maxDeg > 0 ? node.degree / maxDeg : 0;
    const betwNorm = maxBetw > 1e-12 ? node.betweenness / maxBetw : 0;
    const centrality = 0.6 * degNorm + 0.4 * betwNorm;
    const r = safeNum(minR + (maxR - minR) * centrality, minR);
    const x = safeNum(plotX + node.x * plotW, plotX + plotW * 0.5);
    const y = safeNum(plotY + node.y * plotH, plotY + plotH * 0.5);
    nodePositions.set(node.id, { x, y, r, node });
  }

  const getCommunityColor = (community: number): string => {
    if (isHC) {
      const hcColors = [
        highContrast?.foreground ?? "#FFFFFF",
        highContrast?.hyperlink ?? "#FFFF00",
        highContrast?.good ?? "#00FF00",
        highContrast?.bad ?? "#FF00FF"
      ];
      return hcColors[Math.abs(community) % hcColors.length];
    }
    return getDiscreteColor(spec.palette, community, Math.max(graph.communityCount, 2));
  };

  let maxWeight = 1;
  for (let i = 0; i < graph.edges.length; i++) {
    if (graph.edges[i].weight > maxWeight) maxWeight = graph.edges[i].weight;
  }

  // Edges layer
  const edgeGroup = elSvg("g", { class: "ggbi-network-edges" });
  let markCount = 0;

  for (let i = 0; i < graph.edges.length; i++) {
    const edge = graph.edges[i];
    const src = nodePositions.get(edge.source);
    const tgt = nodePositions.get(edge.target);
    if (!src || !tgt) continue;

    const strokeW = safeNum(1 + 3.6 * Math.sqrt(edge.weight / maxWeight), 1);
    const edgeColor = isHC ? (highContrast?.foreground ?? "#FFFFFF") : theme.textMuted;
    const edgeEl =
      edge.source === edge.target
        ? elSvg("path", {
            class: "ggbi-network-edge",
            d: `M ${(src.x - src.r * 0.5).toFixed(2)} ${(src.y - src.r * 0.7).toFixed(2)} C ${(src.x - src.r * 2.2).toFixed(2)} ${(src.y - src.r * 3.0).toFixed(2)}, ${(src.x + src.r * 2.2).toFixed(2)} ${(src.y - src.r * 3.0).toFixed(2)}, ${(src.x + src.r * 0.5).toFixed(2)} ${(src.y - src.r * 0.7).toFixed(2)}`,
            fill: "none",
            stroke: edgeColor,
            "stroke-width": strokeW
          })
        : elSvg("line", {
            class: "ggbi-network-edge",
            x1: src.x.toFixed(2),
            y1: src.y.toFixed(2),
            x2: tgt.x.toFixed(2),
            y2: tgt.y.toFixed(2),
            stroke: edgeColor,
            "stroke-width": strokeW,
            "stroke-linecap": "round"
          });

    const row = edgeRowMap.get(`${edge.source}\u0000${edge.target}`);
    if (row) {
      attachMarkInteractivity(edgeEl, {
        rowIndex: row.rowIndex,
        ariaLabel: `${edge.source} to ${edge.target}, weight ${formatNum(edge.weight, 2)}`,
        selectionId: row.selectionId,
        tooltip: {
          items: [
            { displayName: columnLabels.x ?? "Source", value: edge.source },
            { displayName: columnLabels.color ?? columnLabels.label ?? "Target", value: edge.target },
            { displayName: columnLabels.y ?? "Weight", value: formatNum(edge.weight, 3) }
          ],
          selectionId: row.selectionId
        },
        callbacks,
        theme,
        highContrast,
        baseOpacity: isHC ? 0.9 : 0.45
      });
    }
    edgeGroup.appendChild(edgeEl);
    markCount += 1;
  }
  panelGroup.appendChild(edgeGroup);

  // Nodes & labels layer
  const nodeGroup = elSvg("g", { class: "ggbi-network-nodes" });
  const labelGroup = elSvg("g", { class: "ggbi-network-labels" });
  let visibleLabelCount = 0;
  const labelFontSize = isCompact ? 8 : Math.min(11.5, Math.max(9, theme.fontSizeAxisTick));
  const maxLabels = isCompact ? 14 : 60;
  const sortedByCentrality = Array.from(nodePositions.values()).sort(
    (a, b) => b.node.degree + b.node.betweenness * 10 - (a.node.degree + a.node.betweenness * 10)
  );
  const labelSet = new Set<string>(sortedByCentrality.slice(0, maxLabels).map((d) => d.node.id));

  for (let i = 0; i < graph.nodes.length; i++) {
    const node = graph.nodes[i];
    const pos = nodePositions.get(node.id);
    if (!pos) continue;

    const fill = getCommunityColor(node.community);
    const stroke = isHC ? (highContrast?.background ?? "#000000") : theme.panelBackground;
    const nodeEl = createNodeShape(node.community, pos.x, pos.y, pos.r, fill, stroke, isHC ? 1.8 : 1.5);
    nodeEl.setAttribute("data-community", String(node.community));
    nodeEl.setAttribute("data-node-id", node.id);

    const row = nodeRowMap.get(node.id);
    if (row) {
      attachMarkInteractivity(nodeEl, {
        rowIndex: row.rowIndex,
        ariaLabel: `Node ${node.id}, community ${node.community + 1}, degree ${node.degree}, betweenness ${node.betweenness.toFixed(3)}`,
        selectionId: row.selectionId,
        tooltip: {
          items: [
            { displayName: "Node", value: node.id },
            { displayName: "Community", value: `C${node.community + 1}` },
            { displayName: "Degree", value: String(node.degree) },
            { displayName: "Weighted Degree", value: formatNum(node.weightedDegree, 2) },
            { displayName: "Betweenness", value: formatNum(node.betweenness, 4) }
          ],
          selectionId: row.selectionId
        },
        callbacks,
        theme,
        highContrast,
        baseOpacity: 0.95
      });
    }
    nodeGroup.appendChild(nodeEl);
    markCount += 1;

    if (labelSet.has(node.id)) {
      const label = truncateLabel(node.id, isCompact ? 10 : 18);
      const placeBelow = pos.y < plotY + plotH * 0.85;
      const ly = safeNum(placeBelow ? pos.y + pos.r + labelFontSize + 1 : pos.y - pos.r - 4, pos.y);
      const lx = safeNum(
        Math.max(panelRect.x + 12, Math.min(panelRect.x + panelRect.width - 12, pos.x)),
        pos.x
      );

      if (!isHC) {
        labelGroup.appendChild(
          elSvg(
            "text",
            {
              class: "ggbi-network-label-halo",
              x: lx.toFixed(2),
              y: ly.toFixed(2),
              fill: "none",
              stroke: theme.panelBackground,
              "stroke-width": 3,
              "stroke-linejoin": "round",
              "font-family": theme.fontFamily,
              "font-size": labelFontSize,
              "text-anchor": "middle",
              "pointer-events": "none"
            },
            label
          )
        );
      }
      labelGroup.appendChild(
        elSvg(
          "text",
          {
            class: "ggbi-network-label",
            x: lx.toFixed(2),
            y: ly.toFixed(2),
            fill: isHC ? (highContrast?.foreground ?? "#FFFFFF") : theme.textPrimary,
            "font-family": theme.fontFamily,
            "font-size": labelFontSize,
            "font-weight": pos.node.degree === maxDeg ? "700" : "500",
            "text-anchor": "middle",
            "pointer-events": "none"
          },
          label
        )
      );
      visibleLabelCount += 1;
    }
  }
  panelGroup.appendChild(nodeGroup);
  panelGroup.appendChild(labelGroup);

  // Community legend
  if (legendH > 0) {
    const legG = elSvg("g", { class: "ggbi-network-legend" });
    const legY = panelRect.y + panelRect.height - legendH * 0.5;
    let cursorX = panelRect.x + 10;
    const shapeNames = ["●", "◆", "■", "▲", "◌"];
    for (let c = 0; c < graph.communityCount; c++) {
      const color = getCommunityColor(c);
      const txt = `${shapeNames[c % 5]} C${c + 1}`;
      const itemW = txt.length * 6.5 + 16;
      if (cursorX + itemW > panelRect.x + panelRect.width - 8) break;
      legG.appendChild(
        elSvg("rect", {
          x: cursorX,
          y: legY - 6,
          width: 10,
          height: 10,
          rx: 2,
          fill: color,
          stroke: isHC ? (highContrast?.background ?? "#000000") : "none"
        })
      );
      legG.appendChild(
        elSvg(
          "text",
          {
            x: cursorX + 14,
            y: legY + 3,
            fill: theme.textSecondary,
            "font-family": theme.fontFamily,
            "font-size": 9.5,
            "data-contrast": getContrastText(color)
          },
          `C${c + 1}`
        )
      );
      cursorX += itemW;
    }
    panelGroup.appendChild(legG);
  }

  return { renderMode: "svg", markCount, visibleLabelCount };
}
