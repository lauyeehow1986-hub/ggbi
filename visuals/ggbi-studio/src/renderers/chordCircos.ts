import type { GGDataRow } from "@ggbi/core";
import { computeChordLayout, type ChordLinkInput } from "@ggbi/omics";
import {
  attachMarkInteractivity,
  buildRowTooltip,
  elSvg,
  formatNum,
  getHighContrastSeriesColor,
  safeNum,
  truncateLabel
} from "./svgHelpers";
import type { PanelRenderContext, PanelRenderResult } from "./types";

const TWO_PI = 2 * Math.PI;

function isDarkBg(hex: string): boolean {
  const m = /^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/.exec(hex.trim());
  if (!m) return false;
  const raw = m[1];
  const full = raw.length === 3 ? raw[0] + raw[0] + raw[1] + raw[1] + raw[2] + raw[2] : raw;
  const r = parseInt(full.slice(0, 2), 16);
  const g = parseInt(full.slice(2, 4), 16);
  const b = parseInt(full.slice(4, 6), 16);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b < 110;
}

function polar(r: number, angle: number): { x: number; y: number } {
  return {
    x: safeNum(r * Math.cos(angle)),
    y: safeNum(r * Math.sin(angle))
  };
}

function buildArcPath(
  innerR: number,
  outerR: number,
  startAngle: number,
  endAngle: number
): string {
  const span = endAngle - startAngle;
  if (!Number.isFinite(span) || span <= 0) {
    return "";
  }
  if (span >= TWO_PI - 1e-4) {
    const mid = startAngle + Math.PI;
    const o0 = polar(outerR, startAngle);
    const o1 = polar(outerR, mid);
    const i0 = polar(innerR, startAngle);
    const i1 = polar(innerR, mid);
    return [
      `M${o0.x.toFixed(2)},${o0.y.toFixed(2)}`,
      `A${outerR.toFixed(2)},${outerR.toFixed(2)} 0 1 1 ${o1.x.toFixed(2)},${o1.y.toFixed(2)}`,
      `A${outerR.toFixed(2)},${outerR.toFixed(2)} 0 1 1 ${o0.x.toFixed(2)},${o0.y.toFixed(2)}`,
      `M${i0.x.toFixed(2)},${i0.y.toFixed(2)}`,
      `A${innerR.toFixed(2)},${innerR.toFixed(2)} 0 1 0 ${i1.x.toFixed(2)},${i1.y.toFixed(2)}`,
      `A${innerR.toFixed(2)},${innerR.toFixed(2)} 0 1 0 ${i0.x.toFixed(2)},${i0.y.toFixed(2)}`,
      "Z"
    ].join(" ");
  }

  const large = span > Math.PI ? 1 : 0;
  const oStart = polar(outerR, startAngle);
  const oEnd = polar(outerR, endAngle);
  const iEnd = polar(innerR, endAngle);
  const iStart = polar(innerR, startAngle);

  return [
    `M${oStart.x.toFixed(2)},${oStart.y.toFixed(2)}`,
    `A${outerR.toFixed(2)},${outerR.toFixed(2)} 0 ${large} 1 ${oEnd.x.toFixed(2)},${oEnd.y.toFixed(2)}`,
    `L${iEnd.x.toFixed(2)},${iEnd.y.toFixed(2)}`,
    `A${innerR.toFixed(2)},${innerR.toFixed(2)} 0 ${large} 0 ${iStart.x.toFixed(2)},${iStart.y.toFixed(2)}`,
    "Z"
  ].join(" ");
}

function buildRibbonPath(
  r: number,
  sStart: number,
  sEnd: number,
  tStart: number,
  tEnd: number,
  isSelfLoop: boolean
): string {
  const s0 = polar(r, sStart);
  const s1 = polar(r, sEnd);
  const sLarge = Math.abs(sEnd - sStart) > Math.PI ? 1 : 0;

  if (isSelfLoop) {
    const mid = (sStart + sEnd) * 0.5;
    const ctrl = polar(r * 0.35, mid);
    return [
      `M${s0.x.toFixed(2)},${s0.y.toFixed(2)}`,
      `A${r.toFixed(2)},${r.toFixed(2)} 0 ${sLarge} 1 ${s1.x.toFixed(2)},${s1.y.toFixed(2)}`,
      `Q${ctrl.x.toFixed(2)},${ctrl.y.toFixed(2)} ${s0.x.toFixed(2)},${s0.y.toFixed(2)}`,
      "Z"
    ].join(" ");
  }

  const t0 = polar(r, tStart);
  const t1 = polar(r, tEnd);
  const tLarge = Math.abs(tEnd - tStart) > Math.PI ? 1 : 0;

  return [
    `M${s0.x.toFixed(2)},${s0.y.toFixed(2)}`,
    `A${r.toFixed(2)},${r.toFixed(2)} 0 ${sLarge} 1 ${s1.x.toFixed(2)},${s1.y.toFixed(2)}`,
    `Q0,0 ${t0.x.toFixed(2)},${t0.y.toFixed(2)}`,
    `A${r.toFixed(2)},${r.toFixed(2)} 0 ${tLarge} 1 ${t1.x.toFixed(2)},${t1.y.toFixed(2)}`,
    `Q0,0 ${s0.x.toFixed(2)},${s0.y.toFixed(2)}`,
    "Z"
  ].join(" ");
}

function drawEmptyHint<TSelectionId>(
  ctx: PanelRenderContext<TSelectionId>,
  message: string
): PanelRenderResult {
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
        "font-size": Math.max(10, Math.min(12, theme.fontSizeLabel + 1)),
        "text-anchor": "middle"
      },
      message
    )
  );
  return { renderMode: "svg", markCount: 0, visibleLabelCount: 0 };
}

export function renderChordCircos<TSelectionId>(
  ctx: PanelRenderContext<TSelectionId>
): PanelRenderResult {
  const { panelGroup, panelRect, rows, spec, theme, columnLabels, highContrast, callbacks } = ctx;

  const links: ChordLinkInput[] = [];
  const linkRowMap = new Map<string, GGDataRow<TSelectionId>>();
  const nodeRowMap = new Map<string, GGDataRow<TSelectionId>>();

  for (let i = 0; i < rows.length; i++) {
    const r = rows[i];
    const source = r.x !== null && r.x !== undefined ? String(r.x).trim() : "";
    const targetRaw =
      r.color !== null && r.color !== undefined && String(r.color).trim() !== ""
        ? r.color
        : r.label ?? "";
    const target = String(targetRaw).trim();
    const value = typeof r.y === "number" && Number.isFinite(r.y) && r.y > 0 ? r.y : null;
    if (!source || !target || value === null) {
      continue;
    }
    links.push({ source, target, value });
    const key = `${source}\u0000${target}`;
    if (!linkRowMap.has(key)) {
      linkRowMap.set(key, r);
    }
    if (!nodeRowMap.has(source)) {
      nodeRowMap.set(source, r);
    }
    if (!nodeRowMap.has(target)) {
      nodeRowMap.set(target, r);
    }
  }

  if (links.length === 0) {
    return drawEmptyHint(
      ctx,
      "Bind Source (X), Target (Color/Label), and positive Weight (Y) for Chord / Circos."
    );
  }

  const layout = computeChordLayout(links, {
    padAngle: 0.045,
    startAngle: -Math.PI / 2
  });

  if (layout.nodes.length === 0 || layout.chords.length === 0) {
    return drawEmptyHint(ctx, "No valid flow links for Chord / Circos diagram.");
  }

  const isDark = isDarkBg(theme.panelBackground);
  const cx = safeNum(panelRect.x + panelRect.width * 0.5);
  const cy = safeNum(panelRect.y + panelRect.height * 0.5);
  const minDim = Math.max(40, Math.min(panelRect.width, panelRect.height));
  const labelMargin =
    minDim < 220 ? 32 : Math.min(82, Math.max(46, minDim * 0.16));
  const outerR = Math.max(20, minDim * 0.5 - labelMargin);
  const ringThickness = Math.max(6, Math.min(18, outerR * 0.11));
  const innerR = Math.max(12, outerR - ringThickness);

  // Background rect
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

  const root = elSvg("g", {
    class: "ggbi-chord-root",
    transform: `translate(${cx.toFixed(2)}, ${cy.toFixed(2)})`
  });

  const getNodeColor = (idx: number): string => {
    if (highContrast?.isHighContrast) {
      const cycle = [
        highContrast.foreground,
        highContrast.hyperlink ?? highContrast.foreground,
        highContrast.good ?? highContrast.foreground,
        highContrast.bad ?? highContrast.foreground,
        highContrast.tableAccent ?? highContrast.foreground
      ];
      return cycle[Math.abs(idx) % cycle.length];
    }
    return getHighContrastSeriesColor(spec.palette, idx, layout.nodes.length, isDark);
  };

  const totalFlow = layout.chords.reduce((acc, c) => acc + c.value, 0);
  const hasSelection = callbacks.hasActiveSelection ? callbacks.hasActiveSelection() : false;

  const ribbonEls: Array<{ el: SVGPathElement; sIdx: number; tIdx: number; baseOpacity: number }> = [];
  const arcEls: Array<{ el: SVGPathElement; idx: number; baseOpacity: number }> = [];

  const applyHoverDim = (activeNodeIdx: number | null, activeRibbonEl: SVGPathElement | null): void => {
    for (let i = 0; i < ribbonEls.length; i++) {
      const item = ribbonEls[i];
      if (activeRibbonEl) {
        item.el.setAttribute("opacity", item.el === activeRibbonEl ? "0.9" : "0.14");
      } else if (activeNodeIdx !== null) {
        const connected = item.sIdx === activeNodeIdx || item.tIdx === activeNodeIdx;
        item.el.setAttribute("opacity", connected ? "0.86" : "0.14");
      } else {
        item.el.setAttribute("opacity", String(item.baseOpacity));
      }
    }
    for (let i = 0; i < arcEls.length; i++) {
      const item = arcEls[i];
      if (activeNodeIdx !== null) {
        item.el.setAttribute("opacity", item.idx === activeNodeIdx ? "1" : "0.45");
      } else {
        item.el.setAttribute("opacity", String(item.baseOpacity));
      }
    }
  };

  // 1) Chord ribbons (quadratic Bézier paths)
  const ribbonsGroup = elSvg("g", { class: "ggbi-chord-ribbons" });
  const ribbonStroke = highContrast?.isHighContrast
    ? highContrast.background
    : isDark
      ? "rgba(15,23,42,0.45)"
      : "rgba(255,255,255,0.65)";

  let markCount = 0;
  for (let i = 0; i < layout.chords.length; i++) {
    const chord = layout.chords[i];
    const d = buildRibbonPath(
      innerR - 0.5,
      chord.sStart,
      chord.sEnd,
      chord.tStart,
      chord.tEnd,
      chord.isSelfLoop
    );
    if (!d) continue;

    const row = linkRowMap.get(`${chord.source}\u0000${chord.target}`) ?? rows[0];
    const isSel = callbacks.isSelected ? callbacks.isSelected(row.selectionId) : false;
    const baseOpacity = hasSelection ? (isSel ? 0.92 : 0.16) : 0.6;
    const pct = totalFlow > 0 ? (chord.value / totalFlow) * 100 : 0;

    const path = elSvg("path", {
      class: "ggbi-chord-ribbon",
      d,
      fill: getNodeColor(chord.sourceIndex),
      stroke: ribbonStroke,
      "stroke-width": 0.6,
      opacity: baseOpacity
    });

    attachMarkInteractivity(path, {
      rowIndex: row.rowIndex,
      ariaLabel: `${chord.source} to ${chord.target}: ${formatNum(chord.value, 2)} (${pct.toFixed(1)}%)`,
      selectionId: row.selectionId,
      tooltip: buildRowTooltip(row, columnLabels, [
        { displayName: "Source", value: chord.source },
        { displayName: "Target", value: chord.target },
        { displayName: "Weight", value: formatNum(chord.value, 2) },
        { displayName: "Share", value: `${pct.toFixed(1)}%` }
      ]),
      callbacks,
      theme,
      highContrast,
      baseOpacity,
      applyOpacity: false
    });

    path.addEventListener("pointerenter", () => applyHoverDim(null, path));
    path.addEventListener("pointerleave", () => applyHoverDim(null, null));

    ribbonsGroup.appendChild(path);
    ribbonEls.push({ el: path, sIdx: chord.sourceIndex, tIdx: chord.targetIndex, baseOpacity });
    markCount++;
  }
  root.appendChild(ribbonsGroup);

  // 2) Outer proportional circular arcs
  const arcsGroup = elSvg("g", { class: "ggbi-chord-arcs" });
  const labelsGroup = elSvg("g", { class: "ggbi-chord-labels" });
  const arcStroke = highContrast?.isHighContrast ? highContrast.background : theme.panelBackground;
  const labelFontSize = minDim < 240 ? 8 : Math.max(9, Math.min(11, theme.fontSizeLabel));
  const useRadialLabels = layout.nodes.length > 10;
  let visibleLabelCount = 0;

  for (let i = 0; i < layout.nodes.length; i++) {
    const node = layout.nodes[i];
    const d = buildArcPath(innerR, outerR, node.startAngle, node.endAngle);
    if (!d) continue;

    const row = nodeRowMap.get(node.id) ?? rows[0];
    const baseOpacity = 0.94;
    const arcEl = elSvg("path", {
      class: "ggbi-chord-arc",
      d,
      fill: getNodeColor(node.index),
      stroke: arcStroke,
      "stroke-width": 1.0,
      opacity: baseOpacity
    });

    attachMarkInteractivity(arcEl, {
      rowIndex: row.rowIndex,
      ariaLabel: `${node.id}: outgoing ${formatNum(node.outgoing, 2)}, incoming ${formatNum(node.incoming, 2)}`,
      selectionId: row.selectionId,
      tooltip: {
        items: [
          { displayName: "Node", value: node.id },
          { displayName: "Outgoing", value: formatNum(node.outgoing, 2) },
          { displayName: "Incoming", value: formatNum(node.incoming, 2) },
          { displayName: "Total", value: formatNum(node.value, 2) }
        ],
        selectionId: row.selectionId
      },
      callbacks,
      theme,
      highContrast,
      baseOpacity,
      applyOpacity: false
    });

    arcEl.addEventListener("pointerenter", () => applyHoverDim(node.index, null));
    arcEl.addEventListener("pointerleave", () => applyHoverDim(null, null));

    arcsGroup.appendChild(arcEl);
    arcEls.push({ el: arcEl, idx: node.index, baseOpacity });
    markCount++;

    // Outer perimeter label
    const span = node.endAngle - node.startAngle;
    if (span < 0.08 && minDim < 280) {
      continue;
    }

    const labelR = outerR + (minDim < 220 ? 6 : 10);
    const lp = polar(labelR, node.midAngle);
    const deg = (node.midAngle * 180) / Math.PI;
    const normCos = Math.cos(node.midAngle);
    const maxChars = Math.max(4, Math.floor((labelMargin - 10) / (labelFontSize * 0.56)));
    const display = truncateLabel(node.id, maxChars);

    let transform: string | undefined;
    let textAnchor: "start" | "end" = normCos >= 0 ? "start" : "end";
    let lx = lp.x;
    let ly = lp.y + labelFontSize * 0.34;

    if (useRadialLabels) {
      const flipText = normCos < 0;
      const rotDeg = flipText ? deg + 180 : deg;
      textAnchor = flipText ? "end" : "start";
      lx = 0;
      ly = labelFontSize * 0.34;
      transform = `rotate(${safeNum(rotDeg).toFixed(1)}) translate(${safeNum(flipText ? -labelR : labelR).toFixed(2)}, 0)`;
    }

    labelsGroup.appendChild(
      elSvg(
        "text",
        {
          class: "ggbi-chord-label",
          x: safeNum(lx),
          y: safeNum(ly),
          fill: theme.textPrimary,
          "font-family": theme.fontFamily,
          "font-size": labelFontSize,
          "font-weight": "600",
          "text-anchor": textAnchor,
          transform
        },
        display
      )
    );
    visibleLabelCount++;
  }

  root.appendChild(arcsGroup);
  root.appendChild(labelsGroup);
  panelGroup.appendChild(root);

  return {
    renderMode: "svg",
    markCount,
    visibleLabelCount
  };
}
