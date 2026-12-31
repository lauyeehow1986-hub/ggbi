import { computeEnergySankey, type SankeyEdgeInput, type SankeyNode } from "@ggbi/esg-ops";
import type { GGPanelRect, GGThemeTokens, HighContrastPalette } from "@ggbi/core";
import {
  attachMarkInteractivity,
  elSvg,
  formatNum,
  formatPbiValue,
  getHighContrastSeriesColor,
  safeNum,
  truncateLabel
} from "./svgHelpers";
import type { PanelRenderContext, PanelRenderResult } from "./types";

interface PositionedNode {
  node: SankeyNode;
  x: number;
  y: number;
  w: number;
  h: number;
  color: string;
  outOffset: number;
  inOffset: number;
}

function drawSummaryPill(
  parent: SVGGElement,
  rect: GGPanelRect,
  text: string,
  theme: GGThemeTokens,
  highContrast?: HighContrastPalette
): void {
  const isCompact = rect.width < 320 || rect.height < 180;
  const fontSize = isCompact ? 8.5 : Math.min(10.5, theme.fontSizeLabel);
  const maxChars = Math.max(16, Math.floor((rect.width - 14) / (fontSize * 0.56)));
  const display = truncateLabel(text, maxChars);
  const pillW = Math.min(rect.width - 8, Math.max(76, display.length * fontSize * 0.56 + 16));
  const pillH = isCompact ? 17 : 21;
  const px = rect.x + rect.width - pillW - 4;
  const py = rect.y + 4;
  const isHC = Boolean(highContrast?.isHighContrast);

  const g = elSvg("g", { class: "ggbi-sankey-kpi", "pointer-events": "none" });
  g.appendChild(
    elSvg("rect", {
      x: safeNum(px),
      y: safeNum(py),
      width: Math.max(1, safeNum(pillW)),
      height: Math.max(1, safeNum(pillH)),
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
  g.appendChild(
    elSvg(
      "text",
      {
        x: safeNum(px + pillW * 0.5),
        y: safeNum(py + pillH * 0.5 + fontSize * 0.34),
        fill: isHC ? (highContrast?.foreground ?? "#FFFFFF") : theme.textPrimary,
        "font-family": theme.fontFamily,
        "font-size": fontSize,
        "font-weight": "600",
        "text-anchor": "middle"
      },
      display
    )
  );
  parent.appendChild(g);
}

export function renderEnergySankeyBalance<TSelectionId>(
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
    callbacks
  } = ctx;

  const isHC = Boolean(highContrast?.isHighContrast);
  const isCompact = panelRect.width < 320 || panelRect.height < 200;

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
      "stroke-width": theme.panelBorderWidth > 0 ? theme.panelBorderWidth : 0
    })
  );

  const edges: SankeyEdgeInput[] = [];
  const edgeRowMap = new Map<string, { selectionId: TSelectionId; rowIndex: number }>();
  const nodeRowMap = new Map<string, { selectionId: TSelectionId; rowIndex: number }>();

  for (const row of rows) {
    const src = row.x !== null && row.x !== undefined ? String(row.x).trim() : "";
    const tgtRaw =
      row.color !== null && row.color !== undefined && String(row.color).trim() !== ""
        ? row.color
        : row.label;
    const tgt = tgtRaw !== null && tgtRaw !== undefined ? String(tgtRaw).trim() : "";
    const val = typeof row.y === "number" && Number.isFinite(row.y) ? row.y : null;

    if (!src || !tgt || src === tgt || val === null || val <= 0) {
      continue;
    }

    const cat =
      row.facetCol !== null && row.facetCol !== undefined && String(row.facetCol).trim() !== ""
        ? String(row.facetCol).trim()
        : undefined;

    edges.push({
      source: src,
      target: tgt,
      value: val,
      category: cat
    });

    const edgeKey = `${src}\u0000${tgt}`;
    if (!edgeRowMap.has(edgeKey)) {
      edgeRowMap.set(edgeKey, { selectionId: row.selectionId, rowIndex: row.rowIndex });
    }
    if (!nodeRowMap.has(src)) {
      nodeRowMap.set(src, { selectionId: row.selectionId, rowIndex: row.rowIndex });
    }
    if (!nodeRowMap.has(tgt)) {
      nodeRowMap.set(tgt, { selectionId: row.selectionId, rowIndex: row.rowIndex });
    }
  }

  const result = computeEnergySankey(edges);
  if (!result || result.nodes.length === 0 || result.links.length === 0) {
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
        truncateLabel(
          "Bind X (Source), Color/Label (Target), and Y (Flow > 0)",
          Math.max(18, Math.floor(panelRect.width / 6.8))
        )
      )
    );
    return { renderMode: "svg", markCount: 0, visibleLabelCount: 0 };
  }

  const topPad = isCompact ? 26 : 32;
  const bottomPad = isCompact ? 10 : 14;
  const sidePad = isCompact ? 8 : 14;
  const plotX = panelRect.x + sidePad;
  const plotY = panelRect.y + topPad;
  const plotW = Math.max(40, panelRect.width - sidePad * 2);
  const plotH = Math.max(40, panelRect.height - topPad - bottomPad);

  const nodeW = Math.max(8, Math.min(18, plotW * 0.032));
  const layerGap =
    result.layerCount > 1 ? (plotW - nodeW) / (result.layerCount - 1) : 0;
  const nodePadY = isCompact ? 6 : Math.max(6, Math.min(16, plotH * 0.035));

  // Group nodes by topological layer
  const layers: SankeyNode[][] = Array.from({ length: result.layerCount }, () => []);
  for (const node of result.nodes) {
    const li = Math.max(0, Math.min(result.layerCount - 1, node.layer));
    layers[li].push(node);
  }

  // Compute unified flow-to-pixel scale so tallest layer fits cleanly
  let pxPerUnit = Infinity;
  for (const layerNodes of layers) {
    if (layerNodes.length === 0) continue;
    const sumFlow = layerNodes.reduce((acc, n) => acc + Math.max(1e-9, n.total), 0);
    const totalGap = Math.max(0, layerNodes.length - 1) * nodePadY;
    const availH = Math.max(12, plotH - totalGap);
    const candidate = availH / sumFlow;
    if (candidate < pxPerUnit) {
      pxPerUnit = candidate;
    }
  }
  if (!Number.isFinite(pxPerUnit) || pxPerUnit <= 0) {
    pxPerUnit = 1;
  }

  const lossColor = isHC ? (highContrast?.bad ?? highContrast?.foreground ?? "#FFFFFF") : "#D55E00";
  const nodePos = new Map<string, PositionedNode>();
  const normalNodeIds = result.nodes.filter((n) => !n.isLoss).map((n) => n.id);
  const normalColorMap = new Map<string, string>();
  normalNodeIds.forEach((id, idx) => {
    if (isHC) {
      const hcColors = [
        highContrast?.foreground ?? "#FFFFFF",
        highContrast?.hyperlink ?? highContrast?.foreground ?? "#FFFFFF",
        highContrast?.good ?? highContrast?.foreground ?? "#FFFFFF",
        highContrast?.tableAccent ?? highContrast?.foreground ?? "#FFFFFF"
      ];
      normalColorMap.set(id, hcColors[idx % hcColors.length]);
    } else {
      normalColorMap.set(id, getHighContrastSeriesColor(spec.palette, idx, normalNodeIds.length, theme.isDark));
    }
  });

  // Assign vertical positions centered per layer
  for (let li = 0; li < layers.length; li++) {
    const layerNodes = layers[li];
    if (layerNodes.length === 0) continue;
    const x =
      result.layerCount > 1
        ? plotX + li * layerGap
        : plotX + (plotW - nodeW) * 0.5;
    const heights = layerNodes.map((n) => Math.max(4, n.total * pxPerUnit));
    const totalStackH =
      heights.reduce((acc, h) => acc + h, 0) + Math.max(0, layerNodes.length - 1) * nodePadY;
    // Scale down uniformly if minimum-height clamping caused overflow
    const squeeze = totalStackH > plotH ? plotH / totalStackH : 1;
    const effGap = nodePadY * squeeze;
    let curY = plotY + Math.max(0, (plotH - totalStackH * squeeze) * 0.5);

    for (let ni = 0; ni < layerNodes.length; ni++) {
      const node = layerNodes[ni];
      const h = Math.max(3, heights[ni] * squeeze);
      nodePos.set(node.id, {
        node,
        x,
        y: curY,
        w: nodeW,
        h,
        color: node.isLoss ? lossColor : (normalColorMap.get(node.id) ?? theme.accent),
        outOffset: 0,
        inOffset: 0
      });
      curY += h + effGap;
    }
  }

  const fmtVal = (v: number): string =>
    columnFormats?.y ? formatPbiValue(v, columnFormats.y, 1) : formatNum(v, 1);

  const linksG = elSvg("g", { class: "ggbi-sankey-links" });
  const nodesG = elSvg("g", { class: "ggbi-sankey-nodes" });
  const labelsG = elSvg("g", { class: "ggbi-sankey-labels", "pointer-events": "none" });

  // Sort links deterministically by source Y then target Y to minimize crossings
  const sortedLinks = result.links.slice().sort((a, b) => {
    if (a.isBackEdge !== b.isBackEdge) return a.isBackEdge ? 1 : -1;
    const sa = nodePos.get(a.source);
    const sb = nodePos.get(b.source);
    const ta = nodePos.get(a.target);
    const tb = nodePos.get(b.target);
    return (sa?.y ?? 0) - (sb?.y ?? 0) || (ta?.y ?? 0) - (tb?.y ?? 0);
  });

  let markCount = 0;
  for (let i = 0; i < sortedLinks.length; i++) {
    const link = sortedLinks[i];
    const srcP = nodePos.get(link.source);
    const tgtP = nodePos.get(link.target);
    if (!srcP || !tgtP) continue;

    const srcScale = srcP.node.outFlow > 0 ? srcP.h / Math.max(srcP.node.total, srcP.node.outFlow) : pxPerUnit;
    const tgtScale = tgtP.node.inFlow > 0 ? tgtP.h / Math.max(tgtP.node.total, tgtP.node.inFlow) : pxPerUnit;
    const hSrc = Math.max(1.5, Math.min(srcP.h - srcP.outOffset, link.value * srcScale));
    const hTgt = Math.max(1.5, Math.min(tgtP.h - tgtP.inOffset, link.value * tgtScale));

    const y0Top = srcP.y + srcP.outOffset;
    const y0Bot = y0Top + hSrc;
    const y1Top = tgtP.y + tgtP.inOffset;
    const y1Bot = y1Top + hTgt;

    srcP.outOffset += hSrc;
    tgtP.inOffset += hTgt;

    let d: string;
    if (link.isBackEdge) {
      // Dashed loop ribbon curving beneath the nodes for cycle back-edges
      const xStart = srcP.x + srcP.w * 0.5;
      const xEnd = tgtP.x + tgtP.w * 0.5;
      const archY = Math.min(plotY + plotH - 4, Math.max(srcP.y + srcP.h, tgtP.y + tgtP.h) + 22);
      const yMid0 = (y0Top + y0Bot) * 0.5;
      const yMid1 = (y1Top + y1Bot) * 0.5;
      d = `M${safeNum(xStart).toFixed(2)},${safeNum(yMid0).toFixed(2)} C${safeNum(xStart).toFixed(2)},${safeNum(archY).toFixed(2)} ${safeNum(xEnd).toFixed(2)},${safeNum(archY).toFixed(2)} ${safeNum(xEnd).toFixed(2)},${safeNum(yMid1).toFixed(2)}`;
    } else {
      const x0 = srcP.x + srcP.w;
      const x1 = tgtP.x;
      const cx = (x0 + x1) * 0.5;
      d = [
        `M${safeNum(x0).toFixed(2)},${safeNum(y0Top).toFixed(2)}`,
        `C${safeNum(cx).toFixed(2)},${safeNum(y0Top).toFixed(2)} ${safeNum(cx).toFixed(2)},${safeNum(y1Top).toFixed(2)} ${safeNum(x1).toFixed(2)},${safeNum(y1Top).toFixed(2)}`,
        `L${safeNum(x1).toFixed(2)},${safeNum(y1Bot).toFixed(2)}`,
        `C${safeNum(cx).toFixed(2)},${safeNum(y1Bot).toFixed(2)} ${safeNum(cx).toFixed(2)},${safeNum(y0Bot).toFixed(2)} ${safeNum(x0).toFixed(2)},${safeNum(y0Bot).toFixed(2)}`,
        "Z"
      ].join(" ");
    }

    const baseFill = link.isLoss ? lossColor : srcP.color;
    const isAlertStroke = link.isLoss || link.isBackEdge;

    const pathEl = elSvg("path", {
      class: link.isBackEdge
        ? "ggbi-sankey-link ggbi-sankey-backedge"
        : link.isLoss
          ? "ggbi-sankey-link ggbi-sankey-loss"
          : "ggbi-sankey-link",
      d,
      fill: link.isBackEdge ? "none" : baseFill,
      "fill-opacity": link.isBackEdge ? undefined : isHC ? 0.5 : link.isLoss ? 0.48 : 0.4,
      stroke: isAlertStroke
        ? lossColor
        : isHC
          ? (highContrast?.foreground ?? "#FFFFFF")
          : baseFill,
      "stroke-width": link.isBackEdge
        ? Math.max(1.8, Math.min(6, hSrc * 0.6))
        : link.isLoss
          ? 1.2
          : isHC
            ? 0.9
            : 0.4,
      "stroke-dasharray": link.isBackEdge ? "5,3" : link.isLoss ? "4,2" : undefined,
      "stroke-opacity": isAlertStroke ? 0.92 : 0.55
    });

    const rowHit = edgeRowMap.get(`${link.source}\u0000${link.target}`);
    if (rowHit) {
      const sharePct = result.totalInput > 0 ? (link.value / result.totalInput) * 100 : 0;
      const flags: string[] = [];
      if (link.isLoss) flags.push("Loss/Waste");
      if (link.isBackEdge) flags.push("Cycle Back-Edge");
      const items = [
        { displayName: columnLabels.x ?? "Source", value: link.source },
        { displayName: columnLabels.color ?? columnLabels.label ?? "Target", value: link.target },
        { displayName: columnLabels.y ?? "Flow", value: fmtVal(link.value) },
        { displayName: "Share of Input", value: `${formatNum(sharePct, 1)}%` },
        { displayName: "Category", value: link.category }
      ];
      if (flags.length > 0) {
        items.push({ displayName: "Flag", value: flags.join(", ") });
      }
      attachMarkInteractivity(pathEl, {
        rowIndex: rowHit.rowIndex,
        ariaLabel: `${link.source} to ${link.target}: ${fmtVal(link.value)}${flags.length ? ` (${flags.join(", ")})` : ""}`,
        selectionId: rowHit.selectionId,
        tooltip: { items, selectionId: rowHit.selectionId },
        callbacks,
        theme,
        highContrast,
        baseOpacity: link.isBackEdge ? 0.92 : 0.88,
        applyOpacity: false
      });
    }

    linksG.appendChild(pathEl);
    markCount++;
  }

  // Nodes + haloed labels
  const labelFontSize = isCompact ? 8.5 : Math.min(10.5, theme.fontSizeLabel);
  let visibleLabelCount = 0;

  for (const p of nodePos.values()) {
    const n = p.node;
    const nodeStroke = n.isLoss
      ? lossColor
      : isHC
        ? (highContrast?.foreground ?? "#FFFFFF")
        : theme.panelBackground;

    const rectEl = elSvg("rect", {
      class: n.isLoss ? "ggbi-sankey-node ggbi-sankey-node-loss" : "ggbi-sankey-node",
      x: safeNum(p.x),
      y: safeNum(p.y),
      width: safeNum(p.w),
      height: safeNum(p.h),
      rx: 2,
      fill: p.color,
      stroke: nodeStroke,
      "stroke-width": n.isLoss ? 1.5 : isHC ? 1.4 : 1,
      "stroke-dasharray": n.isLoss ? "3,2" : undefined
    });

    const rowHit = nodeRowMap.get(n.id);
    if (rowHit) {
      const role = n.isLoss
        ? "Loss / Waste"
        : n.isSource
          ? "Source"
          : n.isSink
            ? "Sink"
            : "Intermediate";
      attachMarkInteractivity(rectEl, {
        rowIndex: rowHit.rowIndex,
        ariaLabel: `${n.id} (${role}): total ${fmtVal(n.total)}`,
        selectionId: rowHit.selectionId,
        tooltip: {
          items: [
            { displayName: "Node", value: n.id },
            { displayName: "Role", value: role },
            { displayName: "Layer", value: String(n.layer) },
            { displayName: "In Flow", value: fmtVal(n.inFlow) },
            { displayName: "Out Flow", value: fmtVal(n.outFlow) },
            { displayName: "Balance Δ", value: fmtVal(n.balanceDelta) }
          ],
          selectionId: rowHit.selectionId
        },
        callbacks,
        theme,
        highContrast,
        baseOpacity: 0.96
      });
    }

    nodesG.appendChild(rectEl);
    markCount++;

    // Haloed node label with total
    if (p.h >= 9 || result.nodes.length <= 14) {
      const isRightMost = n.layer >= result.layerCount - 1 && result.layerCount > 1;
      const lx = isRightMost ? p.x - 6 : p.x + p.w + 6;
      const anchor = isRightMost ? "end" : "start";
      const maxChars = Math.max(8, Math.floor((layerGap > 0 ? layerGap * 0.72 : plotW * 0.4) / (labelFontSize * 0.56)));
      const textStr = truncateLabel(`${n.id} (${fmtVal(n.total)})`, maxChars);

      const txt = elSvg(
        "text",
        {
          class: "ggbi-sankey-label",
          x: safeNum(lx),
          y: safeNum(p.y + p.h * 0.5 + labelFontSize * 0.34),
          fill: n.isLoss && !isHC
            ? lossColor
            : isHC
              ? (highContrast?.foreground ?? "#FFFFFF")
              : theme.textPrimary,
          stroke: theme.panelBackground,
          "stroke-width": 3,
          "stroke-linejoin": "round",
          "font-family": theme.fontFamily,
          "font-size": labelFontSize,
          "font-weight": "600",
          "text-anchor": anchor
        },
        textStr
      );
      txt.style.paintOrder = "stroke fill";
      labelsG.appendChild(txt);
      visibleLabelCount++;
    }
  }

  panelGroup.appendChild(linksG);
  panelGroup.appendChild(nodesG);
  panelGroup.appendChild(labelsG);

  // Subtle cycle indicator when back-edges detected
  if (result.hasCycles) {
    const cycG = elSvg("g", { class: "ggbi-sankey-cycle-badge", "pointer-events": "none" });
    const badgeColor = isHC ? (highContrast?.bad ?? highContrast?.foreground ?? "#FFFFFF") : "#D55E00";
    cycG.appendChild(
      elSvg("line", {
        x1: safeNum(plotX),
        y1: safeNum(panelRect.y + 13),
        x2: safeNum(plotX + 18),
        y2: safeNum(panelRect.y + 13),
        stroke: badgeColor,
        "stroke-width": 2,
        "stroke-dasharray": "4,2"
      })
    );
    cycG.appendChild(
      elSvg(
        "text",
        {
          x: safeNum(plotX + 23),
          y: safeNum(panelRect.y + 16),
          fill: badgeColor,
          "font-family": theme.fontFamily,
          "font-size": isCompact ? 8 : 9.5,
          "font-weight": "600"
        },
        "Cycle back-edge"
      )
    );
    panelGroup.appendChild(cycG);
  }

  // Top-right summary pill
  const summaryText = `In: ${fmtVal(result.totalInput)} | Out: ${fmtVal(result.totalOutput)} | Loss: ${fmtVal(result.totalLoss)} | Eff: ${formatNum(result.conservationPct, 1)}%`;
  drawSummaryPill(panelGroup, panelRect, summaryText, theme, highContrast);

  return {
    renderMode: "svg",
    markCount,
    visibleLabelCount
  };
}
