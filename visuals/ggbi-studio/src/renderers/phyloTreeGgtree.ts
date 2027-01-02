import type { GGDataRow } from "@ggbi/core";
import { computePhyloTree, type PhyloEdgeInput, type PhyloNode } from "@ggbi/omics";
import {
  attachMarkInteractivity,
  drawCustomReferenceLines,
  elSvg,
  formatNum,
  getHighContrastSeriesColor,
  safeNum,
  truncateLabel
} from "./svgHelpers";
import type { PanelRenderContext, PanelRenderResult } from "./types";

function toTrimmed(
  value: GGDataRow["x"] | GGDataRow["color"] | GGDataRow["label"] | GGDataRow["y2Label"]
): string {
  if (value === null || value === undefined) return "";
  if (value instanceof Date) return value.toISOString().slice(0, 10);
  return String(value).trim();
}

function isDarkColor(hex: string): boolean {
  const m = /^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/.exec(hex.trim());
  if (!m) return false;
  const raw = m[1];
  const full = raw.length === 3 ? raw[0] + raw[0] + raw[1] + raw[1] + raw[2] + raw[2] : raw;
  const r = parseInt(full.slice(0, 2), 16);
  const g = parseInt(full.slice(2, 4), 16);
  const b = parseInt(full.slice(4, 6), 16);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b < 110;
}

function niceScaleStep(maxDepth: number): number {
  if (!Number.isFinite(maxDepth) || maxDepth <= 0) return 1;
  const target = maxDepth * 0.22;
  const exp = Math.floor(Math.log10(target));
  const base = Math.pow(10, exp);
  const frac = target / base;
  if (frac <= 1.5) return base;
  if (frac <= 3.5) return 2 * base;
  if (frac <= 7.5) return 5 * base;
  return 10 * base;
}

function drawPanelBg<TSelectionId>(ctx: PanelRenderContext<TSelectionId>): void {
  const { panelGroup, panelRect, theme } = ctx;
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
}

function drawEmptyState<TSelectionId>(
  ctx: PanelRenderContext<TSelectionId>,
  message: string
): PanelRenderResult {
  drawPanelBg(ctx);
  const { panelGroup, panelRect, theme } = ctx;
  panelGroup.appendChild(
    elSvg(
      "text",
      {
        class: "ggbi-empty-state",
        x: safeNum(panelRect.x + panelRect.width * 0.5),
        y: safeNum(panelRect.y + panelRect.height * 0.5),
        fill: theme.textMuted,
        "font-family": theme.fontFamily,
        "font-size": panelRect.width < 320 ? 10 : Math.max(10, Math.min(12, theme.fontSizeLabel + 1)),
        "text-anchor": "middle",
        "dominant-baseline": "middle"
      },
      message
    )
  );
  return { renderMode: "svg", markCount: 0, visibleLabelCount: 0 };
}

function polarToCartesian(
  cx: number,
  cy: number,
  r: number,
  angle: number
): { x: number; y: number } {
  return {
    x: safeNum(cx + r * Math.cos(angle)),
    y: safeNum(cy + r * Math.sin(angle))
  };
}

function buildRadialLinkPath(
  cx: number,
  cy: number,
  pRadius: number,
  pAngle: number,
  cRadius: number,
  cAngle: number,
  isBackEdge: boolean
): string {
  const start = polarToCartesian(cx, cy, pRadius, pAngle);
  const end = polarToCartesian(cx, cy, cRadius, cAngle);
  if (isBackEdge || pRadius < 0.5) {
    return `M${start.x.toFixed(2)},${start.y.toFixed(2)} L${end.x.toFixed(2)},${end.y.toFixed(2)}`;
  }

  let delta = cAngle - pAngle;
  while (delta > Math.PI) delta -= 2 * Math.PI;
  while (delta < -Math.PI) delta += 2 * Math.PI;
  const sweepFlag = delta >= 0 ? 1 : 0;
  const largeArcFlag = Math.abs(delta) > Math.PI ? 1 : 0;
  const mid = polarToCartesian(cx, cy, pRadius, cAngle);

  return [
    `M${start.x.toFixed(2)},${start.y.toFixed(2)}`,
    `A${safeNum(pRadius).toFixed(2)},${safeNum(pRadius).toFixed(2)} 0 ${largeArcFlag} ${sweepFlag} ${mid.x.toFixed(2)},${mid.y.toFixed(2)}`,
    `L${end.x.toFixed(2)},${end.y.toFixed(2)}`
  ].join(" ");
}

export function renderPhyloTreeGgtree<TSelectionId>(
  ctx: PanelRenderContext<TSelectionId>
): PanelRenderResult {
  const { panelGroup, panelRect, rows, spec, theme, columnLabels, highContrast, callbacks } = ctx;
  const layout = spec.omicsV5?.phyloLayout === "radial" ? "radial" : "rectangular";

  const edges: PhyloEdgeInput[] = [];
  const edgeRowMap = new Map<string, GGDataRow<TSelectionId>>();
  const nodeRowMap = new Map<string, GGDataRow<TSelectionId>>();

  for (let i = 0; i < rows.length; i++) {
    const r = rows[i];
    const parent = toTrimmed(r.x);
    const labelStr =
      toTrimmed(r.label) ||
      (r.y2 === null || r.y2 === undefined ? toTrimmed(r.y2Label) : "");
    const colorStr = toTrimmed(r.color);
    const child = labelStr || colorStr;
    if (!parent || !child) {
      continue;
    }
    const group = labelStr && colorStr && colorStr !== labelStr ? colorStr : null;
    const length =
      typeof r.y === "number" && Number.isFinite(r.y) && r.y >= 0 ? r.y : undefined;

    edges.push({ parent, child, length, group });
    const edgeKey = `${parent}\u0000${child}`;
    if (!edgeRowMap.has(edgeKey)) {
      edgeRowMap.set(edgeKey, r);
    }
    if (!nodeRowMap.has(child)) {
      nodeRowMap.set(child, r);
    }
    if (!nodeRowMap.has(parent)) {
      nodeRowMap.set(parent, r);
    }
  }

  if (edges.length === 0) {
    return drawEmptyState(
      ctx,
      "Bind Parent (X), Child (Label/Color), and optional Branch Length (Y) for Phylogenetic Tree."
    );
  }

  const tree = computePhyloTree(edges, { layout });
  if (tree.nodes.length === 0) {
    return drawEmptyState(ctx, "No valid parent-child edges for Phylogenetic Tree.");
  }

  drawPanelBg(ctx);

  const isHC = Boolean(highContrast?.isHighContrast);
  const isDark = isDarkColor(theme.panelBackground);
  const isCompact = panelRect.width < 320 || panelRect.height < 210;

  const nodeMap = new Map<string, PhyloNode>();
  const groupSet = new Set<string>();
  for (let i = 0; i < tree.nodes.length; i++) {
    const n = tree.nodes[i];
    nodeMap.set(n.id, n);
    if (n.group) {
      groupSet.add(n.group);
    }
  }
  const groups = Array.from(groupSet).sort();

  const defaultBranchColor = isHC
    ? (highContrast?.foreground ?? "#FFFFFF")
    : theme.textSecondary;

  const getGroupColor = (group: string | null): string => {
    if (!group) {
      return isHC
        ? (highContrast?.foreground ?? "#FFFFFF")
        : theme.accent || getHighContrastSeriesColor(spec.palette, 0, Math.max(1, groups.length), isDark);
    }
    const idx = Math.max(0, groups.indexOf(group));
    if (isHC) {
      const hcCycle = [
        highContrast?.foreground ?? "#FFFFFF",
        highContrast?.hyperlink ?? highContrast?.foreground ?? "#FFFFFF",
        highContrast?.good ?? highContrast?.foreground ?? "#FFFFFF",
        highContrast?.bad ?? highContrast?.foreground ?? "#FFFFFF"
      ];
      return hcCycle[idx % hcCycle.length];
    }
    return getHighContrastSeriesColor(spec.palette, idx, Math.max(1, groups.length), isDark);
  };

  // Summary badge (Leaves, Branch Depth, Hop Depth, Layout)
  const maxHopDepth = tree.nodes.reduce((acc, n) => Math.max(acc, n.depth), 0);
  const badgeText = isCompact
    ? `Leaves: ${tree.nLeaves} · Depth: ${formatNum(tree.maxDepth, 2)} · ${layout}`
    : `Leaves: ${tree.nLeaves} · Branch Depth: ${formatNum(tree.maxDepth, 2)} · Hops: ${maxHopDepth} · Layout: ${layout}`;
  const badgeFont = isCompact ? 8.5 : 10;
  const badgeH = isCompact ? 16 : 20;
  const badgeW = Math.min(
    Math.max(40, panelRect.width - 16),
    Math.max(90, badgeText.length * badgeFont * 0.56 + 16)
  );
  const badgeGroup = elSvg("g", { class: "ggbi-phylo-badge" });
  badgeGroup.appendChild(
    elSvg("rect", {
      x: safeNum(panelRect.x + 8),
      y: safeNum(panelRect.y + 4),
      width: safeNum(badgeW),
      height: safeNum(badgeH),
      rx: 4,
      fill: isHC ? (highContrast?.background ?? "#000000") : theme.panelBackground,
      stroke: isHC ? (highContrast?.foreground ?? "#FFFFFF") : theme.panelBorder || theme.gridMajor,
      "stroke-width": 1
    })
  );
  badgeGroup.appendChild(
    elSvg(
      "text",
      {
        x: safeNum(panelRect.x + 15),
        y: safeNum(panelRect.y + 4 + badgeH * 0.5 + badgeFont * 0.34),
        fill: theme.textPrimary,
        "font-family": theme.fontFamily,
        "font-size": badgeFont,
        "font-weight": "600"
      },
      truncateLabel(badgeText, Math.max(10, Math.floor((badgeW - 12) / (badgeFont * 0.55))))
    )
  );
  panelGroup.appendChild(badgeGroup);

  const headerH = badgeH + 10;
  let markCount = 0;
  let visibleLabelCount = 0;

  if (layout === "rectangular") {
    const scaleBarH = isCompact ? 22 : 28;
    const labelFont = isCompact ? 8.5 : Math.max(9, Math.min(11, theme.fontSizeLabel));
    const maxLeafNameLen = tree.nodes
      .filter((n) => n.isLeaf)
      .reduce((acc, n) => Math.max(acc, n.id.length), 4);
    const labelMargin = Math.min(
      panelRect.width * 0.34,
      Math.max(44, maxLeafNameLen * labelFont * 0.58 + 14)
    );
    const padLeft = isCompact ? 10 : 18;
    const padTop = 6;
    const plotX = safeNum(panelRect.x + padLeft);
    const plotY = safeNum(panelRect.y + headerH + padTop);
    const plotW = Math.max(24, safeNum(panelRect.width - padLeft - labelMargin));
    const plotH = Math.max(24, safeNum(panelRect.height - headerH - scaleBarH - padTop - 4));

    const toPxX = (normX: number): number => safeNum(plotX + normX * plotW);
    const toPxY = (normY: number): number => safeNum(plotY + normY * plotH);

    const maxDepth = tree.maxDepth > 0 ? tree.maxDepth : 1;
    const branchesG = elSvg("g", { class: "ggbi-phylo-branches" });
    const nodesG = elSvg("g", { class: "ggbi-phylo-nodes" });
    const labelsG = elSvg("g", { class: "ggbi-phylo-labels" });

    // Orthogonal cladogram branches: M p.x p.y V c.y H c.x
    for (let i = 0; i < tree.links.length; i++) {
      const link = tree.links[i];
      const pNode = nodeMap.get(link.parent);
      const cNode = nodeMap.get(link.child);
      if (!pNode || !cNode) continue;

      const px = toPxX(pNode.x);
      const py = toPxY(pNode.y);
      const cx = toPxX(cNode.x);
      const cy = toPxY(cNode.y);
      const d = link.isBackEdge
        ? `M${px.toFixed(2)},${py.toFixed(2)} L${cx.toFixed(2)},${cy.toFixed(2)}`
        : `M${px.toFixed(2)},${py.toFixed(2)} V${cy.toFixed(2)} H${cx.toFixed(2)}`;
      const stroke = link.group ? getGroupColor(link.group) : defaultBranchColor;

      const pathEl = elSvg("path", {
        class: link.isBackEdge ? "ggbi-phylo-branch ggbi-phylo-backedge" : "ggbi-phylo-branch",
        d,
        fill: "none",
        stroke,
        "stroke-width": isHC ? 1.8 : 1.5,
        "stroke-dasharray": link.isBackEdge ? "3,3" : undefined
      });

      const row = edgeRowMap.get(`${link.parent}\u0000${link.child}`) ?? rows[0];
      attachMarkInteractivity(pathEl, {
        rowIndex: row.rowIndex,
        ariaLabel: `${link.parent} to ${link.child}, branch length ${formatNum(link.length, 3)}`,
        selectionId: row.selectionId,
        tooltip: {
          items: [
            { displayName: columnLabels.x ?? "Parent", value: link.parent },
            { displayName: columnLabels.label ?? "Child", value: link.child },
            { displayName: columnLabels.y ?? "Branch Length", value: formatNum(link.length, 3) },
            ...(link.group ? [{ displayName: columnLabels.color ?? "Group", value: link.group }] : [])
          ],
          selectionId: row.selectionId
        },
        callbacks,
        theme,
        highContrast,
        baseOpacity: 0.92
      });

      branchesG.appendChild(pathEl);
      markCount += 1;
    }

    const leafStep = tree.nLeaves > 1 ? plotH / (tree.nLeaves - 1) : plotH;
    const labelEvery = Math.max(1, Math.ceil((labelFont + 2) / Math.max(1, leafStep)));
    const maxChars = Math.max(4, Math.floor((labelMargin - 10) / (labelFont * 0.56)));
    let leafSeen = 0;

    for (let i = 0; i < tree.nodes.length; i++) {
      const node = tree.nodes[i];
      const cx = toPxX(node.x);
      const cy = toPxY(node.y);
      const r = node.isLeaf ? (isCompact ? 3.2 : 4.2) : (isCompact ? 2.0 : 2.6);
      const fill = node.group ? getGroupColor(node.group) : getGroupColor(null);
      const stroke = isHC ? (highContrast?.background ?? "#000000") : theme.panelBackground;

      const dot = elSvg("circle", {
        class: node.isLeaf ? "ggbi-phylo-leaf" : "ggbi-phylo-node",
        cx: cx.toFixed(2),
        cy: cy.toFixed(2),
        r: safeNum(r).toFixed(2),
        fill,
        stroke,
        "stroke-width": isHC ? 1.2 : 0.9,
        "data-node-id": node.id,
        "data-is-leaf": node.isLeaf ? "true" : "false"
      });

      const row = nodeRowMap.get(node.id) ?? rows[0];
      attachMarkInteractivity(dot, {
        rowIndex: row.rowIndex,
        ariaLabel: `${node.id} (${node.isLeaf ? "leaf" : "internal"}), depth ${node.depth}, branch distance ${formatNum(node.branchDistance, 3)}`,
        selectionId: row.selectionId,
        tooltip: {
          items: [
            { displayName: "Taxon", value: node.id },
            { displayName: "Role", value: node.isRoot ? "Root" : node.isLeaf ? "Leaf" : "Internal" },
            { displayName: "Hop Depth", value: String(node.depth) },
            { displayName: "Distance", value: formatNum(node.branchDistance, 3) },
            ...(node.group ? [{ displayName: columnLabels.color ?? "Group", value: node.group }] : [])
          ],
          selectionId: row.selectionId
        },
        callbacks,
        theme,
        highContrast,
        baseOpacity: 0.96
      });

      nodesG.appendChild(dot);
      markCount += 1;

      if (node.isLeaf) {
        if (leafSeen % labelEvery === 0) {
          labelsG.appendChild(
            elSvg(
              "text",
              {
                class: "ggbi-phylo-label",
                x: safeNum(cx + r + 5).toFixed(2),
                y: safeNum(cy + labelFont * 0.34).toFixed(2),
                fill: theme.textPrimary,
                "font-family": theme.fontFamily,
                "font-size": labelFont,
                "font-weight": "500",
                "text-anchor": "start"
              },
              truncateLabel(node.id, maxChars)
            )
          );
          visibleLabelCount += 1;
        }
        leafSeen += 1;
      }
    }

    panelGroup.appendChild(branchesG);
    panelGroup.appendChild(nodesG);
    panelGroup.appendChild(labelsG);

    // Branch-scale bar at bottom
    const step = niceScaleStep(maxDepth);
    const barPx = Math.min(plotW * 0.65, Math.max(18, (step / maxDepth) * plotW));
    const sbY = safeNum(plotY + plotH + (isCompact ? 11 : 14));
    const sbX0 = plotX;
    const sbX1 = safeNum(plotX + barPx);
    const sbColor = isHC ? (highContrast?.foreground ?? "#FFFFFF") : theme.textSecondary;
    const sbG = elSvg("g", { class: "ggbi-phylo-scale-bar" });
    sbG.appendChild(
      elSvg("line", {
        x1: sbX0,
        y1: sbY,
        x2: sbX1,
        y2: sbY,
        stroke: sbColor,
        "stroke-width": 1.4
      })
    );
    sbG.appendChild(
      elSvg("line", { x1: sbX0, y1: sbY - 3, x2: sbX0, y2: sbY + 3, stroke: sbColor, "stroke-width": 1.2 })
    );
    sbG.appendChild(
      elSvg("line", { x1: sbX1, y1: sbY - 3, x2: sbX1, y2: sbY + 3, stroke: sbColor, "stroke-width": 1.2 })
    );
    sbG.appendChild(
      elSvg(
        "text",
        {
          x: safeNum((sbX0 + sbX1) * 0.5),
          y: safeNum(sbY + (isCompact ? 9 : 11)),
          fill: theme.textSecondary,
          "font-family": theme.fontFamily,
          "font-size": isCompact ? 8 : 9,
          "text-anchor": "middle"
        },
        formatNum(step, 3)
      )
    );
    panelGroup.appendChild(sbG);

    drawCustomReferenceLines(
      panelGroup,
      { x: plotX, y: plotY, width: plotW, height: plotH },
      theme,
      spec.styling,
      {
        xScale: (val) => safeNum(plotX + (val / maxDepth) * plotW),
        yScale: (val) =>
          safeNum(plotY + (tree.nLeaves > 1 ? (val / (tree.nLeaves - 1)) * plotH : plotH * 0.5))
      },
      highContrast
    );
  } else {
    // Radial / circular layout
    const availW = Math.max(40, panelRect.width - 16);
    const availH = Math.max(40, panelRect.height - headerH - 8);
    const minDim = Math.min(availW, availH);
    const labelFont = isCompact ? 8 : Math.max(9, Math.min(11, theme.fontSizeLabel));
    const maxLeafNameLen = tree.nodes
      .filter((n) => n.isLeaf)
      .reduce((acc, n) => Math.max(acc, n.id.length), 6);
    const labelMargin = minDim < 200
      ? 34
      : Math.min(
          Math.max(82, minDim * 0.24),
          Math.max(56, maxLeafNameLen * labelFont * 0.60 + 18)
        );
    const maxR = Math.max(18, minDim * 0.5 - labelMargin);
    const cx = safeNum(panelRect.x + panelRect.width * 0.5);
    const cy = safeNum(panelRect.y + headerH + availH * 0.5);

    const radialG = elSvg("g", { class: "ggbi-phylo-radial" });
    // Subtle outer guide ring
    radialG.appendChild(
      elSvg("circle", {
        class: "ggbi-phylo-guide-ring",
        cx: cx.toFixed(2),
        cy: cy.toFixed(2),
        r: maxR.toFixed(2),
        fill: "none",
        stroke: isHC ? (highContrast?.foreground ?? "#FFFFFF") : theme.gridMajor,
        "stroke-width": 0.6,
        "stroke-dasharray": "2,3",
        opacity: 0.45
      })
    );

    const branchesG = elSvg("g", { class: "ggbi-phylo-branches" });
    for (let i = 0; i < tree.links.length; i++) {
      const link = tree.links[i];
      const pNode = nodeMap.get(link.parent);
      const cNode = nodeMap.get(link.child);
      if (!pNode || !cNode) continue;

      const d = buildRadialLinkPath(
        cx,
        cy,
        pNode.radius * maxR,
        pNode.angle,
        cNode.radius * maxR,
        cNode.angle,
        link.isBackEdge
      );
      const stroke = link.group ? getGroupColor(link.group) : defaultBranchColor;
      const pathEl = elSvg("path", {
        class: link.isBackEdge ? "ggbi-phylo-branch ggbi-phylo-backedge" : "ggbi-phylo-branch",
        d,
        fill: "none",
        stroke,
        "stroke-width": isHC ? 1.8 : 1.4,
        "stroke-dasharray": link.isBackEdge ? "3,3" : undefined
      });
      const row = edgeRowMap.get(`${link.parent}\u0000${link.child}`) ?? rows[0];
      attachMarkInteractivity(pathEl, {
        rowIndex: row.rowIndex,
        ariaLabel: `${link.parent} to ${link.child}, branch length ${formatNum(link.length, 3)}`,
        selectionId: row.selectionId,
        tooltip: {
          items: [
            { displayName: columnLabels.x ?? "Parent", value: link.parent },
            { displayName: columnLabels.label ?? "Child", value: link.child },
            { displayName: columnLabels.y ?? "Branch Length", value: formatNum(link.length, 3) },
            ...(link.group ? [{ displayName: columnLabels.color ?? "Group", value: link.group }] : [])
          ],
          selectionId: row.selectionId
        },
        callbacks,
        theme,
        highContrast,
        baseOpacity: 0.92
      });
      branchesG.appendChild(pathEl);
      markCount += 1;
    }

    const nodesG = elSvg("g", { class: "ggbi-phylo-nodes" });
    const labelsG = elSvg("g", { class: "ggbi-phylo-labels" });
    const maxChars = Math.max(4, Math.floor((labelMargin - 10) / (labelFont * 0.56)));
    const leafLabelStep = tree.nLeaves > 28 && minDim < 280 ? 2 : 1;
    let leafSeen = 0;

    for (let i = 0; i < tree.nodes.length; i++) {
      const node = tree.nodes[i];
      const pt = polarToCartesian(cx, cy, node.radius * maxR, node.angle);
      const r = node.isLeaf ? (isCompact ? 3 : 4) : (isCompact ? 1.8 : 2.5);
      const fill = node.group ? getGroupColor(node.group) : getGroupColor(null);
      const dot = elSvg("circle", {
        class: node.isLeaf ? "ggbi-phylo-leaf" : "ggbi-phylo-node",
        cx: pt.x.toFixed(2),
        cy: pt.y.toFixed(2),
        r: safeNum(r).toFixed(2),
        fill,
        stroke: isHC ? (highContrast?.background ?? "#000000") : theme.panelBackground,
        "stroke-width": isHC ? 1.2 : 0.85,
        "data-node-id": node.id,
        "data-is-leaf": node.isLeaf ? "true" : "false"
      });
      const row = nodeRowMap.get(node.id) ?? rows[0];
      attachMarkInteractivity(dot, {
        rowIndex: row.rowIndex,
        ariaLabel: `${node.id} (${node.isLeaf ? "leaf" : "internal"}), distance ${formatNum(node.branchDistance, 3)}`,
        selectionId: row.selectionId,
        tooltip: {
          items: [
            { displayName: "Taxon", value: node.id },
            { displayName: "Role", value: node.isRoot ? "Root" : node.isLeaf ? "Leaf" : "Internal" },
            { displayName: "Distance", value: formatNum(node.branchDistance, 3) },
            ...(node.group ? [{ displayName: columnLabels.color ?? "Group", value: node.group }] : [])
          ],
          selectionId: row.selectionId
        },
        callbacks,
        theme,
        highContrast,
        baseOpacity: 0.96
      });
      nodesG.appendChild(dot);
      markCount += 1;

      if (node.isLeaf) {
        if (leafSeen % leafLabelStep === 0) {
          const deg = (node.angle * 180) / Math.PI;
          const flip = Math.cos(node.angle) < 0;
          const rotDeg = flip ? deg + 180 : deg;
          const labelR = node.radius * maxR + r + 5;
          const tx = safeNum(flip ? -labelR : labelR);
          labelsG.appendChild(
            elSvg(
              "text",
              {
                class: "ggbi-phylo-label",
                x: tx.toFixed(2),
                y: (labelFont * 0.34).toFixed(2),
                fill: theme.textPrimary,
                "font-family": theme.fontFamily,
                "font-size": labelFont,
                "font-weight": "500",
                "text-anchor": flip ? "end" : "start",
                transform: `translate(${cx.toFixed(2)}, ${cy.toFixed(2)}) rotate(${safeNum(rotDeg).toFixed(1)})`
              },
              truncateLabel(node.id, maxChars)
            )
          );
          visibleLabelCount += 1;
        }
        leafSeen += 1;
      }
    }

    radialG.appendChild(branchesG);
    radialG.appendChild(nodesG);
    radialG.appendChild(labelsG);
    panelGroup.appendChild(radialG);
  }

  return {
    renderMode: "svg",
    markCount,
    visibleLabelCount
  };
}
