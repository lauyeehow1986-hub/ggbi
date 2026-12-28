import { computeCausalDag, type CausalNodeRole } from "@ggbi/network";
import type { GGDataRow, HighContrastPalette } from "@ggbi/core";
import {
  attachMarkInteractivity,
  elSvg,
  formatNum,
  getStatusPalette,
  safeNum,
  truncateLabel
} from "./svgHelpers";
import type { PanelRenderContext, PanelRenderResult } from "./types";

function toTrimmedString(value: GGDataRow["x"] | GGDataRow["color"] | GGDataRow["label"]): string {
  if (value === null || value === undefined) return "";
  if (value instanceof Date) return value.toISOString().slice(0, 10);
  return String(value).trim();
}

function sanitizeId(raw: string): string {
  return raw.replace(/[^a-zA-Z0-9_-]/g, "_");
}

interface RoleStyle {
  tag: string;
  label: string;
  fill: string;
  stroke: string;
  strokeWidth: number;
  dash?: string;
  doubleBorder?: boolean;
  hexShape?: boolean;
}

function getRoleStyle(
  role: CausalNodeRole,
  isDark: boolean,
  isHC: boolean,
  hc?: HighContrastPalette
): RoleStyle {
  if (isHC) {
    const fg = hc?.foreground ?? "#FFFFFF";
    const bg = hc?.background ?? "#000000";
    const hl = hc?.hyperlink ?? fg;
    const good = hc?.good ?? fg;
    const bad = hc?.bad ?? fg;
    switch (role) {
      case "exposure":
        return { tag: "[E]", label: "Exposure", fill: bg, stroke: hl, strokeWidth: 2.5 };
      case "outcome":
        return { tag: "[O]", label: "Outcome", fill: bg, stroke: good, strokeWidth: 2.5, doubleBorder: true };
      case "confounder":
        return { tag: "[C]", label: "Confounder", fill: bg, stroke: bad, strokeWidth: 2, dash: "5,3" };
      case "mediator":
        return { tag: "[M]", label: "Mediator", fill: bg, stroke: fg, strokeWidth: 1.8 };
      case "collider":
        return { tag: "[K]", label: "Collider", fill: bg, stroke: bad, strokeWidth: 2, hexShape: true };
      default:
        return { tag: "[N]", label: "Node", fill: bg, stroke: fg, strokeWidth: 1.3 };
    }
  }

  switch (role) {
    case "exposure":
      return {
        tag: "[E]",
        label: "Exposure",
        fill: isDark ? "#13344d" : "#E0F2FE",
        stroke: "#0072B2",
        strokeWidth: 2.4
      };
    case "outcome":
      return {
        tag: "[O]",
        label: "Outcome",
        fill: isDark ? "#113d30" : "#DCFCE7",
        stroke: "#009E73",
        strokeWidth: 2.4,
        doubleBorder: true
      };
    case "confounder":
      return {
        tag: "[C]",
        label: "Confounder",
        fill: isDark ? "#4a2c10" : "#FEF3C7",
        stroke: "#D97706",
        strokeWidth: 2,
        dash: "5,3"
      };
    case "mediator":
      return {
        tag: "[M]",
        label: "Mediator",
        fill: isDark ? "#2d2248" : "#EDE9FE",
        stroke: "#7C3AED",
        strokeWidth: 1.9
      };
    case "collider":
      return {
        tag: "[K]",
        label: "Collider",
        fill: isDark ? "#4d1d29" : "#FFE4E6",
        stroke: "#D55E00",
        strokeWidth: 2,
        hexShape: true
      };
    default:
      return {
        tag: "[N]",
        label: "Node",
        fill: isDark ? "#1f2937" : "#F3F4F6",
        stroke: isDark ? "#9CA3AF" : "#6B7280",
        strokeWidth: 1.4
      };
  }
}

function buildHexPillPoints(cx: number, cy: number, halfW: number, halfH: number): string {
  const bevel = Math.min(halfH * 0.72, halfW * 0.24);
  const pts: Array<[number, number]> = [
    [cx - halfW + bevel, cy - halfH],
    [cx + halfW - bevel, cy - halfH],
    [cx + halfW, cy],
    [cx + halfW - bevel, cy + halfH],
    [cx - halfW + bevel, cy + halfH],
    [cx - halfW, cy]
  ];
  return pts.map(([x, y]) => `${x.toFixed(2)},${y.toFixed(2)}`).join(" ");
}

function clipToRectEdge(
  cx: number,
  cy: number,
  halfW: number,
  halfH: number,
  dx: number,
  dy: number
): { x: number; y: number } {
  const absX = Math.abs(dx);
  const absY = Math.abs(dy);
  if (absX < 1e-6 && absY < 1e-6) {
    return { x: cx, y: cy };
  }
  const tx = absX > 1e-6 ? halfW / absX : Number.POSITIVE_INFINITY;
  const ty = absY > 1e-6 ? halfH / absY : Number.POSITIVE_INFINITY;
  const t = Math.min(tx, ty);
  return { x: cx + dx * t, y: cy + dy * t };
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

export function renderCausalDag<TSelectionId>(
  ctx: PanelRenderContext<TSelectionId>
): PanelRenderResult {
  const { panelGroup, defs, panelRect, panelId, rows, theme, highContrast, callbacks, columnLabels } = ctx;
  const isHC = Boolean(highContrast?.isHighContrast);
  const status = getStatusPalette(theme, highContrast);

  const edgeInputs: Array<{ source: string; target: string; weight: number }> = [];
  const edgeRowMap = new Map<string, GGDataRow<TSelectionId>>();
  const signedCoeffMap = new Map<string, { value: number; hasExplicit: boolean }>();
  const nodeRowMap = new Map<string, GGDataRow<TSelectionId>>();

  for (let i = 0; i < rows.length; i++) {
    const row = rows[i];
    const source = toTrimmedString(row.x);
    const targetRaw = toTrimmedString(row.color);
    const target = targetRaw || toTrimmedString(row.label);
    if (!source || !target) continue;

    const hasExplicit = typeof row.y === "number" && Number.isFinite(row.y);
    const signedVal = hasExplicit ? (row.y as number) : 1;
    const positiveWeight = hasExplicit && Math.abs(signedVal) > 0 ? Math.abs(signedVal) : 1;
    edgeInputs.push({ source, target, weight: positiveWeight });

    const key = `${source}\u0000${target}`;
    if (!edgeRowMap.has(key)) edgeRowMap.set(key, row);
    const prev = signedCoeffMap.get(key);
    if (!prev) {
      signedCoeffMap.set(key, { value: signedVal, hasExplicit });
    } else if (hasExplicit) {
      signedCoeffMap.set(key, { value: prev.hasExplicit ? prev.value + signedVal : signedVal, hasExplicit: true });
    }
    if (!nodeRowMap.has(source)) nodeRowMap.set(source, row);
    if (!nodeRowMap.has(target)) nodeRowMap.set(target, row);
  }

  const dag = computeCausalDag(edgeInputs, { padding: 0.04 });
  if (dag.nodes.length === 0) {
    return drawEmptyState(
      panelGroup,
      panelRect,
      theme,
      "Bind Source (X), Target (Color/Label), and optional Path Coefficient (Y)"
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

  // Create unique arrow markers in <defs>
  const safePanelId = sanitizeId(panelId);
  const fwdMarkerId = `ggbi-dag-arrow-${safePanelId}`;
  const backMarkerId = `ggbi-dag-back-arrow-${safePanelId}`;
  const fwdColor = isHC ? (highContrast?.foreground ?? "#FFFFFF") : theme.textSecondary;
  const backColor = isHC ? (highContrast?.bad ?? highContrast?.foreground ?? "#FF00FF") : status.alarm;

  const makeArrowMarker = (id: string, color: string): SVGMarkerElement => {
    const marker = elSvg("marker", {
      id,
      viewBox: "0 0 10 10",
      refX: 9,
      refY: 5,
      markerWidth: 7,
      markerHeight: 7,
      orient: "auto-start-reverse"
    });
    marker.appendChild(
      elSvg("path", {
        d: "M 0 1.2 L 9.2 5 L 0 8.8 Z",
        fill: color
      })
    );
    return marker;
  };
  defs.appendChild(makeArrowMarker(fwdMarkerId, fwdColor));
  defs.appendChild(makeArrowMarker(backMarkerId, backColor));

  const isCompact = panelRect.width < 340 || panelRect.height < 220;
  const bannerH = dag.hasCycle ? (isCompact ? 20 : 26) : 0;
  const legendH = !isCompact && panelRect.height >= 260 ? 22 : 0;

  if (dag.hasCycle) {
    const bannerG = elSvg("g", { class: "ggbi-dag-cycle-warning" });
    const bgFill = isHC ? (highContrast?.background ?? "#000000") : theme.isDark ? "#4a1c17" : "#FEF2F2";
    bannerG.appendChild(
      elSvg("rect", {
        x: safeNum(panelRect.x + 8),
        y: safeNum(panelRect.y + 4),
        width: Math.max(40, panelRect.width - 16),
        height: bannerH - 4,
        rx: 4,
        fill: bgFill,
        stroke: backColor,
        "stroke-width": 1.2
      })
    );
    bannerG.appendChild(
      elSvg(
        "text",
        {
          x: safeNum(panelRect.x + 16),
          y: safeNum(panelRect.y + bannerH * 0.5 + 3),
          fill: isHC ? backColor : theme.isDark ? "#FCA5A5" : "#991B1B",
          "font-family": theme.fontFamily,
          "font-size": isCompact ? 9 : 10.5,
          "font-weight": "700"
        },
        isCompact
          ? "⚠ Cycle detected (dashed back-edges)"
          : "⚠ Cycle detected in causal graph — feedback/back-edges shown dashed"
      )
    );
    panelGroup.appendChild(bannerG);
  }

  // Node pill geometry scaled cleanly to layer count & viewport
  const maxPerLayer = Math.max(1, ...dag.layers.map((l) => l.length));
  const pillW = safeNum(
    Math.max(isCompact ? 46 : 74, Math.min(isCompact ? 76 : 132, (panelRect.width - 36) / Math.max(dag.layerCount, 1.5) * 0.72)),
    80
  );
  const pillH = safeNum(
    Math.max(isCompact ? 20 : 28, Math.min(isCompact ? 28 : 42, (panelRect.height - bannerH - legendH - 28) / Math.max(maxPerLayer, 1.5) * 0.65)),
    32
  );
  const halfW = pillW * 0.5;
  const halfH = pillH * 0.5;

  const padX = Math.max(halfW + 10, isCompact ? 34 : 58);
  const padTop = bannerH + Math.max(halfH + 10, isCompact ? 18 : 28);
  const padBottom = legendH + Math.max(halfH + 8, isCompact ? 16 : 24);
  const plotX = panelRect.x + padX;
  const plotY = panelRect.y + padTop;
  const plotW = Math.max(12, panelRect.width - padX * 2);
  const plotH = Math.max(12, panelRect.height - padTop - padBottom);

  const nodePos = new Map<string, { cx: number; cy: number; role: CausalNodeRole; layer: number; inDeg: number; outDeg: number; isCycleMember: boolean }>();
  for (let i = 0; i < dag.nodes.length; i++) {
    const n = dag.nodes[i];
    const cx = safeNum(plotX + n.x * plotW, panelRect.x + panelRect.width * 0.5);
    const cy = safeNum(plotY + n.y * plotH, panelRect.y + panelRect.height * 0.5);
    nodePos.set(n.id, {
      cx,
      cy,
      role: n.role,
      layer: n.layer,
      inDeg: n.inDegree,
      outDeg: n.outDegree,
      isCycleMember: n.isCycleMember
    });
  }

  let markCount = 0;
  let visibleLabelCount = 0;

  // Directed edges layer
  const edgeG = elSvg("g", { class: "ggbi-dag-edges" });
  const edgeLabelG = elSvg("g", { class: "ggbi-dag-edge-labels" });
  const coeffFontSize = isCompact ? 8 : 9.5;

  for (let i = 0; i < dag.edges.length; i++) {
    const edge = dag.edges[i];
    const src = nodePos.get(edge.source);
    const tgt = nodePos.get(edge.target);
    if (!src || !tgt) continue;

    const key = `${edge.source}\u0000${edge.target}`;
    const coeffInfo = signedCoeffMap.get(key);
    const displayCoeff = coeffInfo?.value ?? edge.weight;
    const strokeCol = edge.isBackEdge ? backColor : fwdColor;
    const markerRef = `url(#${edge.isBackEdge ? backMarkerId : fwdMarkerId})`;
    const strokeW = safeNum(edge.isBackEdge ? 1.8 : 1.5 + Math.min(2, Math.abs(displayCoeff) * 0.6), 1.5);

    let d = "";
    let labelX = 0;
    let labelY = 0;

    if (edge.source === edge.target) {
      const sx = src.cx - halfW * 0.35;
      const sy = src.cy - halfH;
      const ex = src.cx + halfW * 0.35;
      const ey = src.cy - halfH;
      const peakY = Math.max(panelRect.y + bannerH + 6, src.cy - halfH - (isCompact ? 22 : 34));
      d = `M ${sx.toFixed(2)} ${sy.toFixed(2)} C ${(src.cx - halfW * 0.9).toFixed(2)} ${peakY.toFixed(2)}, ${(src.cx + halfW * 0.9).toFixed(2)} ${peakY.toFixed(2)}, ${ex.toFixed(2)} ${ey.toFixed(2)}`;
      labelX = src.cx;
      labelY = peakY + 4;
    } else {
      const dx = tgt.cx - src.cx;
      const dy = tgt.cy - src.cy;
      const start = clipToRectEdge(src.cx, src.cy, halfW, halfH, dx, dy);
      const end = clipToRectEdge(tgt.cx, tgt.cy, halfW + 2, halfH + 2, -dx, -dy);

      if (edge.isBackEdge) {
        const arcLift = Math.max(24, Math.min(64, Math.abs(dx) * 0.22 + 18));
        const ctrlX = (start.x + end.x) * 0.5;
        const ctrlY = Math.min(start.y, end.y) - arcLift;
        d = `M ${start.x.toFixed(2)} ${start.y.toFixed(2)} Q ${ctrlX.toFixed(2)} ${ctrlY.toFixed(2)}, ${end.x.toFixed(2)} ${end.y.toFixed(2)}`;
        labelX = ctrlX;
        labelY = (start.y + end.y) * 0.25 + ctrlY * 0.5 - 3;
      } else {
        const midX = (start.x + end.x) * 0.5;
        const midY = (start.y + end.y) * 0.5;
        const layerSpan = Math.abs(tgt.layer - src.layer);
        if (layerSpan >= 2) {
          const ctrlY = midY + (i % 2 === 0 ? -18 : 18);
          d = `M ${start.x.toFixed(2)} ${start.y.toFixed(2)} Q ${midX.toFixed(2)} ${ctrlY.toFixed(2)}, ${end.x.toFixed(2)} ${end.y.toFixed(2)}`;
          labelX = midX;
          labelY = 0.25 * start.y + 0.5 * ctrlY + 0.25 * end.y;
        } else {
          d = `M ${start.x.toFixed(2)} ${start.y.toFixed(2)} L ${end.x.toFixed(2)} ${end.y.toFixed(2)}`;
          labelX = midX;
          labelY = midY - 4;
        }
      }
    }

    const pathEl = elSvg("path", {
      class: edge.isBackEdge ? "ggbi-dag-edge ggbi-dag-back-edge" : "ggbi-dag-edge",
      d,
      fill: "none",
      stroke: strokeCol,
      "stroke-width": strokeW,
      "stroke-dasharray": edge.isBackEdge ? "5,3" : undefined,
      "marker-end": markerRef
    });

    const row = edgeRowMap.get(key);
    if (row) {
      attachMarkInteractivity(pathEl, {
        rowIndex: row.rowIndex,
        ariaLabel: `${edge.source} to ${edge.target}, coefficient ${formatNum(displayCoeff, 2)}${edge.isBackEdge ? ", back-edge cycle" : ""}`,
        selectionId: row.selectionId,
        tooltip: {
          items: [
            { displayName: columnLabels.x ?? "From", value: edge.source },
            { displayName: columnLabels.color ?? columnLabels.label ?? "To", value: edge.target },
            { displayName: columnLabels.y ?? "Path Coefficient", value: formatNum(displayCoeff, 3) },
            { displayName: "Edge Type", value: edge.isBackEdge ? "Back-edge (Cycle)" : "Directed" }
          ],
          selectionId: row.selectionId
        },
        callbacks,
        theme,
        highContrast,
        baseOpacity: isHC ? 1 : 0.9
      });
    }
    edgeG.appendChild(pathEl);
    markCount += 1;

    if (coeffInfo?.hasExplicit || (!isCompact && dag.edges.length <= 20)) {
      const coeffText = formatNum(displayCoeff, 2);
      const pillLabelW = Math.max(22, coeffText.length * coeffFontSize * 0.62 + 8);
      edgeLabelG.appendChild(
        elSvg("rect", {
          x: safeNum(labelX - pillLabelW * 0.5),
          y: safeNum(labelY - coeffFontSize * 0.72),
          width: pillLabelW,
          height: coeffFontSize + 3,
          rx: 3,
          fill: theme.panelBackground,
          stroke: edge.isBackEdge ? backColor : "none",
          "stroke-width": edge.isBackEdge ? 0.6 : 0,
          opacity: 0.92
        })
      );
      edgeLabelG.appendChild(
        elSvg(
          "text",
          {
            class: "ggbi-dag-edge-label",
            x: safeNum(labelX),
            y: safeNum(labelY + coeffFontSize * 0.28),
            fill: edge.isBackEdge ? backColor : theme.textPrimary,
            "font-family": theme.fontFamily,
            "font-size": coeffFontSize,
            "font-weight": "600",
            "text-anchor": "middle",
            "pointer-events": "none"
          },
          coeffText
        )
      );
      visibleLabelCount += 1;
    }
  }
  panelGroup.appendChild(edgeG);

  // Role-coded node pills layer
  const nodeG = elSvg("g", { class: "ggbi-dag-nodes" });
  const nameFontSize = isCompact ? 8.5 : Math.min(11, Math.max(9.5, theme.fontSizeAxisTick));
  const tagFontSize = isCompact ? 7 : 8.5;

  for (let i = 0; i < dag.nodes.length; i++) {
    const node = dag.nodes[i];
    const pos = nodePos.get(node.id);
    if (!pos) continue;

    const style = getRoleStyle(node.role, theme.isDark, isHC, highContrast);
    const pillG = elSvg("g", {
      class: `ggbi-dag-node ggbi-dag-role-${node.role}`,
      "data-node-id": node.id,
      "data-role": node.role
    });

    if (style.hexShape) {
      pillG.appendChild(
        elSvg("polygon", {
          points: buildHexPillPoints(pos.cx, pos.cy, halfW, halfH),
          fill: style.fill,
          stroke: style.stroke,
          "stroke-width": style.strokeWidth
        })
      );
    } else {
      pillG.appendChild(
        elSvg("rect", {
          x: safeNum(pos.cx - halfW),
          y: safeNum(pos.cy - halfH),
          width: pillW,
          height: pillH,
          rx: node.role === "exposure" ? halfH * 0.85 : 6,
          fill: style.fill,
          stroke: style.stroke,
          "stroke-width": style.strokeWidth,
          "stroke-dasharray": style.dash
        })
      );
      if (style.doubleBorder) {
        pillG.appendChild(
          elSvg("rect", {
            x: safeNum(pos.cx - halfW + 3),
            y: safeNum(pos.cy - halfH + 3),
            width: Math.max(0, pillW - 6),
            height: Math.max(0, pillH - 6),
            rx: 4,
            fill: "none",
            stroke: style.stroke,
            "stroke-width": 1
          })
        );
      }
    }

    const maxChars = Math.max(4, Math.floor((pillW - 10) / (nameFontSize * 0.56)));
    const showSubTag = !isCompact && pillH >= 32;
    pillG.appendChild(
      elSvg(
        "text",
        {
          class: "ggbi-dag-node-label",
          x: safeNum(pos.cx),
          y: safeNum(showSubTag ? pos.cy - 2 : pos.cy + nameFontSize * 0.34),
          fill: isHC ? (highContrast?.foreground ?? "#FFFFFF") : theme.textPrimary,
          "font-family": theme.fontFamily,
          "font-size": nameFontSize,
          "font-weight": "700",
          "text-anchor": "middle",
          "pointer-events": "none"
        },
        truncateLabel(node.id, maxChars)
      )
    );
    visibleLabelCount += 1;

    pillG.appendChild(
      elSvg(
        "text",
        {
          class: "ggbi-dag-role-tag",
          x: safeNum(pos.cx),
          y: safeNum(showSubTag ? pos.cy + 10.5 : pos.cy + halfH - 2),
          fill: isHC ? style.stroke : theme.textSecondary,
          "font-family": theme.fontFamily,
          "font-size": tagFontSize,
          "font-weight": "600",
          "text-anchor": "middle",
          "pointer-events": "none"
        },
        showSubTag ? `${style.tag} ${style.label}` : style.tag
      )
    );

    const row = nodeRowMap.get(node.id);
    if (row) {
      attachMarkInteractivity(pillG, {
        rowIndex: row.rowIndex,
        ariaLabel: `${node.id}, role ${style.label}, layer ${node.layer + 1}`,
        selectionId: row.selectionId,
        tooltip: {
          items: [
            { displayName: "Node", value: node.id },
            { displayName: "Role", value: `${style.tag} ${style.label}` },
            { displayName: "Layer", value: String(node.layer + 1) },
            { displayName: "In / Out Degree", value: `${node.inDegree} / ${node.outDegree}` },
            { displayName: "Cycle Member", value: node.isCycleMember ? "Yes" : "No" }
          ],
          selectionId: row.selectionId
        },
        callbacks,
        theme,
        highContrast,
        baseOpacity: 1,
        applyOpacity: false
      });
    }
    nodeG.appendChild(pillG);
    markCount += 1;
  }

  panelGroup.appendChild(edgeLabelG);
  panelGroup.appendChild(nodeG);

  // Role legend footer
  if (legendH > 0) {
    const presentRoles = Array.from(new Set(dag.nodes.map((n) => n.role)));
    const legG = elSvg("g", { class: "ggbi-dag-legend" });
    let cursorX = panelRect.x + 10;
    const legY = panelRect.y + panelRect.height - legendH * 0.5;
    for (const role of presentRoles) {
      const style = getRoleStyle(role, theme.isDark, isHC, highContrast);
      const label = `${style.tag} ${style.label}`;
      const itemW = label.length * 6 + 22;
      if (cursorX + itemW > panelRect.x + panelRect.width - 8) break;
      legG.appendChild(
        elSvg("rect", {
          x: cursorX,
          y: legY - 5,
          width: 12,
          height: 9,
          rx: role === "exposure" ? 4 : 2,
          fill: style.fill,
          stroke: style.stroke,
          "stroke-width": 1.3,
          "stroke-dasharray": style.dash
        })
      );
      legG.appendChild(
        elSvg(
          "text",
          {
            x: cursorX + 16,
            y: legY + 3,
            fill: theme.textSecondary,
            "font-family": theme.fontFamily,
            "font-size": 9.5
          },
          label
        )
      );
      cursorX += itemW;
    }
    panelGroup.appendChild(legG);
  }

  return { renderMode: "svg", markCount, visibleLabelCount };
}
