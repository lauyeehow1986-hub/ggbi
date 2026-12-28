import {
  computeConsortFlow,
  type ConsortNode,
  type ConsortStageInput,
  type ConsortStageType
} from "@ggbi/clinical";
import type { GGDataRow, HighContrastPalette } from "@ggbi/core";
import {
  attachMarkInteractivity,
  elSvg,
  formatNum,
  safeNum,
  truncateLabel
} from "./svgHelpers";
import type { PanelRenderContext, PanelRenderResult } from "./types";

const STAGE_TYPE_MAP: Readonly<Record<string, ConsortStageType>> = {
  screen: "screen",
  screened: "screen",
  screening: "screen",
  assessed: "screen",
  exclude: "exclude",
  excluded: "exclude",
  exclusion: "exclude",
  enroll: "enroll",
  enrolled: "enroll",
  enrollment: "enroll",
  randomize: "enroll",
  randomized: "enroll",
  allocate: "allocate",
  allocated: "allocate",
  allocation: "allocate",
  followup: "followup",
  "follow-up": "followup",
  follow_up: "followup",
  "follow up": "followup",
  analyze: "analyze",
  analyzed: "analyze",
  analysed: "analyze",
  analysis: "analyze"
};

interface StagePalette {
  fill: string;
  stroke: string;
  accent: string;
  badgeBg: string;
  badgeText: string;
  text: string;
}

function sanitizeId(raw: string): string {
  return raw.replace(/[^a-zA-Z0-9_-]/g, "_");
}

function parseStageType(raw: GGDataRow["color"]): ConsortStageType | undefined {
  if (raw === null || raw === undefined) {
    return undefined;
  }
  const key = String(raw).trim().toLowerCase();
  if (key.length === 0) {
    return undefined;
  }
  return STAGE_TYPE_MAP[key];
}

function extractStageLabel<TSelectionId>(row: GGDataRow<TSelectionId>, index: number): string {
  const labelStr =
    row.label !== null && row.label !== undefined ? String(row.label).trim() : "";
  const xStr =
    row.x === null || row.x === undefined
      ? ""
      : row.x instanceof Date
        ? row.x.toISOString().slice(0, 10)
        : String(row.x).trim();

  if (typeof row.x === "number" && labelStr.length > 0) {
    return labelStr;
  }
  if (xStr.length > 0) {
    return xStr;
  }
  if (labelStr.length > 0) {
    return labelStr;
  }
  return `Stage ${index + 1}`;
}

function getStagePalette(
  stageType: ConsortStageType,
  isDark: boolean,
  hc?: HighContrastPalette
): StagePalette {
  if (hc?.isHighContrast) {
    const bg = hc.background;
    const fg = hc.foreground;
    const hl = hc.hyperlink ?? fg;
    const good = hc.good ?? fg;
    const bad = hc.bad ?? fg;
    switch (stageType) {
      case "screen":
        return { fill: bg, stroke: hl, accent: hl, badgeBg: bg, badgeText: hl, text: fg };
      case "exclude":
        return { fill: bg, stroke: bad, accent: bad, badgeBg: bg, badgeText: bad, text: fg };
      case "analyze":
        return { fill: bg, stroke: good, accent: good, badgeBg: bg, badgeText: good, text: fg };
      default:
        return { fill: bg, stroke: fg, accent: fg, badgeBg: bg, badgeText: fg, text: fg };
    }
  }

  switch (stageType) {
    case "screen":
      return {
        fill: isDark ? "#14293d" : "#EFF6FF",
        stroke: isDark ? "#60A5FA" : "#2563EB",
        accent: "#2563EB",
        badgeBg: isDark ? "#1E3A5F" : "#DBEAFE",
        badgeText: isDark ? "#BFDBFE" : "#1E40AF",
        text: isDark ? "#F1F5F9" : "#0F172A"
      };
    case "exclude":
      return {
        fill: isDark ? "#3b1f1a" : "#FFF1F2",
        stroke: isDark ? "#FB7185" : "#D55E00",
        accent: "#D55E00",
        badgeBg: isDark ? "#5C261E" : "#FFE4E6",
        badgeText: isDark ? "#FECDD3" : "#9A3412",
        text: isDark ? "#FFE4E6" : "#450A0A"
      };
    case "enroll":
      return {
        fill: isDark ? "#10323a" : "#ECFEFF",
        stroke: isDark ? "#22D3EE" : "#0072B2",
        accent: "#0072B2",
        badgeBg: isDark ? "#154652" : "#CFFAFE",
        badgeText: isDark ? "#A5F3FC" : "#155E75",
        text: isDark ? "#F1F5F9" : "#0F172A"
      };
    case "allocate":
      return {
        fill: isDark ? "#251f40" : "#F5F3FF",
        stroke: isDark ? "#A78BFA" : "#6D28D9",
        accent: "#6D28D9",
        badgeBg: isDark ? "#3B3166" : "#EDE9FE",
        badgeText: isDark ? "#DDD6FE" : "#5B21B6",
        text: isDark ? "#F1F5F9" : "#0F172A"
      };
    case "analyze":
      return {
        fill: isDark ? "#10352a" : "#ECFDF5",
        stroke: isDark ? "#34D399" : "#009E73",
        accent: "#009E73",
        badgeBg: isDark ? "#154E3D" : "#D1FAE5",
        badgeText: isDark ? "#A7F3D0" : "#065F46",
        text: isDark ? "#F1F5F9" : "#0F172A"
      };
    default:
      return {
        fill: isDark ? "#1f2937" : "#F8FAFC",
        stroke: isDark ? "#94A3B8" : "#475569",
        accent: "#475569",
        badgeBg: isDark ? "#334155" : "#E2E8F0",
        badgeText: isDark ? "#E2E8F0" : "#1E293B",
        text: isDark ? "#F1F5F9" : "#0F172A"
      };
  }
}

function ensureArrowMarker(
  defs: SVGDefsElement,
  markerId: string,
  color: string
): void {
  const existing = defs.querySelector(`#${markerId}`);
  if (existing) {
    return;
  }
  const marker = elSvg("marker", {
    id: markerId,
    viewBox: "0 0 10 10",
    refX: 8.5,
    refY: 5,
    markerWidth: 6.5,
    markerHeight: 6.5,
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

function renderEmpty(
  ctx: PanelRenderContext<unknown>,
  message: string
): PanelRenderResult {
  const { panelGroup, panelRect, theme } = ctx;
  const isCompact = panelRect.width < 260 || panelRect.height < 140;
  panelGroup.appendChild(
    elSvg("rect", {
      class: "ggbi-panel-bg",
      x: safeNum(panelRect.x),
      y: safeNum(panelRect.y),
      width: Math.max(0, safeNum(panelRect.width)),
      height: Math.max(0, safeNum(panelRect.height)),
      fill: theme.panelBackground,
      stroke: theme.panelBorderWidth > 0 ? theme.panelBorder : "none",
      "stroke-width": safeNum(theme.panelBorderWidth)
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
      truncateLabel(message, Math.max(18, Math.floor(panelRect.width / 7)))
    )
  );
  return { renderMode: "svg", markCount: 0, visibleLabelCount: 0 };
}

interface PositionedBox {
  node: ConsortNode;
  x: number;
  y: number;
  width: number;
  height: number;
}

export function renderConsortFlowchart<TSelectionId>(
  ctx: PanelRenderContext<TSelectionId>
): PanelRenderResult {
  const {
    panelGroup,
    defs,
    panelRect,
    rows,
    theme,
    highContrast,
    callbacks,
    clipId
  } = ctx;

  const stages: ConsortStageInput[] = [];
  const rowById = new Map<string, GGDataRow<TSelectionId>>();

  for (let i = 0; i < rows.length; i++) {
    const row = rows[i];
    if (typeof row.y !== "number" || !Number.isFinite(row.y)) {
      continue;
    }
    const id = `stage-${row.rowIndex}-${i}`;
    const label = extractStageLabel(row, i);
    const stageType = parseStageType(row.color);
    const reason =
      row.facetCol !== null && row.facetCol !== undefined && String(row.facetCol).trim() !== ""
        ? String(row.facetCol).trim()
        : null;
    stages.push({
      id,
      label,
      count: row.y,
      stageType,
      reason
    });
    rowById.set(id, row);
  }

  if (stages.length === 0) {
    return renderEmpty(
      ctx as PanelRenderContext<unknown>,
      "Bind Stage Label (X/Label) and Count (Y) for CONSORT flow"
    );
  }

  const flow = computeConsortFlow(stages);
  if (flow.nodes.length === 0) {
    return renderEmpty(
      ctx as PanelRenderContext<unknown>,
      "No valid CONSORT stages to display"
    );
  }

  const isHC = Boolean(highContrast?.isHighContrast);
  const isCompact = panelRect.width < 360 || panelRect.height < 230;
  const padX = isCompact ? 8 : 18;
  const padTop = isCompact ? 8 : 14;
  const padBottom = isCompact ? 8 : 14;

  panelGroup.appendChild(
    elSvg("rect", {
      class: "ggbi-panel-bg",
      x: safeNum(panelRect.x),
      y: safeNum(panelRect.y),
      width: Math.max(0, safeNum(panelRect.width)),
      height: Math.max(0, safeNum(panelRect.height)),
      fill: theme.panelBackground,
      stroke: theme.panelBorderWidth > 0 ? theme.panelBorder : "none",
      "stroke-width": safeNum(theme.panelBorderWidth)
    })
  );

  const arrowColor = isHC
    ? (highContrast?.foreground ?? "#FFFFFF")
    : theme.isDark
      ? "#94A3B8"
      : "#475569";
  const exclArrowColor = isHC
    ? (highContrast?.bad ?? highContrast?.foreground ?? "#FFFFFF")
    : "#D55E00";
  const safeClip = sanitizeId(clipId || ctx.panelId || "consort");
  const mainMarkerId = `consort-arrow-main-${safeClip}`;
  const exclMarkerId = `consort-arrow-excl-${safeClip}`;
  ensureArrowMarker(defs, mainMarkerId, arrowColor);
  ensureArrowMarker(defs, exclMarkerId, exclArrowColor);

  let cursorY = panelRect.y + padTop;
  const availW = Math.max(40, panelRect.width - padX * 2);

  // Conservation warning banner if any warnings exist
  if (flow.warnings.length > 0) {
    const warnH = isCompact ? 20 : 26;
    const warnBg = isHC ? (highContrast?.background ?? "#000000") : theme.isDark ? "#431407" : "#FFF7ED";
    const warnStroke = isHC ? (highContrast?.bad ?? highContrast?.foreground ?? "#FFFFFF") : "#C2410C";
    const warnText = isHC ? (highContrast?.foreground ?? "#FFFFFF") : theme.isDark ? "#FDBA74" : "#9A3412";
    const warnGroup = elSvg("g", { class: "ggbi-consort-warning" });
    warnGroup.appendChild(
      elSvg("rect", {
        x: safeNum(panelRect.x + padX),
        y: safeNum(cursorY),
        width: Math.max(1, safeNum(availW)),
        height: safeNum(warnH),
        rx: 4,
        fill: warnBg,
        stroke: warnStroke,
        "stroke-width": isHC ? 1.8 : 1.1
      })
    );
    const warnFont = isCompact ? 8 : 10;
    const prefix = flow.warnings.length === 1 ? "⚠ " : `⚠ (${flow.warnings.length}) `;
    const maxWarnChars = Math.max(16, Math.floor((availW - 14) / (warnFont * 0.56)));
    warnGroup.appendChild(
      elSvg(
        "text",
        {
          x: safeNum(panelRect.x + padX + 8),
          y: safeNum(cursorY + warnH * 0.5 + warnFont * 0.34),
          fill: warnText,
          "font-family": theme.fontFamily,
          "font-size": warnFont,
          "font-weight": "600"
        },
        truncateLabel(`${prefix}${flow.warnings[0]}`, maxWarnChars)
      )
    );
    panelGroup.appendChild(warnGroup);
    cursorY += warnH + (isCompact ? 5 : 8);
  }

  // Summary strip when height permits
  if (!isCompact || panelRect.height >= 190) {
    const stripH = isCompact ? 16 : 20;
    const stripText = `Screened: ${formatNum(flow.totalScreened, 0)}  →  Analyzed: ${formatNum(flow.totalAnalyzed, 0)}  |  Retention: ${formatNum(flow.overallRetentionPct, 1)}%  |  Excluded: ${formatNum(flow.excludedTotal, 0)}`;
    const stripFont = isCompact ? 8 : Math.min(11, theme.fontSizeLabel);
    const maxStripChars = Math.max(20, Math.floor(availW / (stripFont * 0.55)));
    panelGroup.appendChild(
      elSvg(
        "text",
        {
          class: "ggbi-consort-summary",
          x: safeNum(panelRect.x + panelRect.width * 0.5),
          y: safeNum(cursorY + stripFont),
          fill: isHC ? (highContrast?.foreground ?? "#FFFFFF") : theme.textSecondary,
          "font-family": theme.fontFamily,
          "font-size": stripFont,
          "font-weight": "600",
          "text-anchor": "middle"
        },
        truncateLabel(stripText, maxStripChars)
      )
    );
    cursorY += stripH + (isCompact ? 4 : 8);
  }

  const mainNodes = flow.nodes.filter((n) => n.stageType !== "exclude");
  const excludeNodes = flow.nodes.filter((n) => n.stageType === "exclude");
  const hasExclusions = excludeNodes.length > 0;

  const exclByParent = new Map<string, ConsortNode[]>();
  const orphanExclusions: ConsortNode[] = [];
  for (const ex of excludeNodes) {
    if (ex.parentId) {
      const list = exclByParent.get(ex.parentId) ?? [];
      list.push(ex);
      exclByParent.set(ex.parentId, list);
    } else {
      orphanExclusions.push(ex);
    }
  }

  const flowHeight = Math.max(40, panelRect.y + panelRect.height - padBottom - cursorY);
  const nMain = Math.max(1, mainNodes.length);

  // Compute horizontal geometry (horizontally centered on wide canvases)
  const mainBoxW = hasExclusions
    ? Math.max(60, Math.min(340, availW * (isCompact ? 0.48 : 0.40)))
    : Math.max(80, Math.min(380, availW * 0.68));
  const gapX = hasExclusions ? Math.max(14, Math.min(64, availW * 0.08)) : 0;
  const exclBoxW = hasExclusions
    ? Math.max(54, Math.min(300, availW * (isCompact ? 0.36 : 0.34)))
    : 0;
  const totalBlockW = hasExclusions ? mainBoxW + gapX + exclBoxW : mainBoxW;
  const blockLeft = panelRect.x + padX + Math.max(0, (availW - totalBlockW) * 0.5);
  const spineCenterX = hasExclusions
    ? blockLeft + mainBoxW * 0.5
    : panelRect.x + panelRect.width * 0.5;
  const exclBoxX = hasExclusions ? blockLeft + mainBoxW + gapX : 0;

  // Compute vertical geometry for main spine
  const minGapY = isCompact ? 10 : 20;
  const rawStep = flowHeight / nMain;
  const gapY = nMain > 1 ? Math.max(minGapY * 0.7, Math.min(44, rawStep * 0.36)) : 0;
  const totalGapY = gapY * Math.max(0, nMain - 1);
  const mainBoxH = Math.max(22, Math.min(isCompact ? 34 : 62, (flowHeight - totalGapY) / nMain));
  const usedTotalH = mainBoxH * nMain + totalGapY;
  const startY = cursorY + Math.max(0, (flowHeight - usedTotalH) * 0.5);

  const boxById = new Map<string, PositionedBox>();
  for (let i = 0; i < mainNodes.length; i++) {
    const node = mainNodes[i];
    const y = startY + i * (mainBoxH + gapY);
    boxById.set(node.id, {
      node,
      x: spineCenterX - mainBoxW * 0.5,
      y,
      width: mainBoxW,
      height: mainBoxH
    });
  }

  // Position exclusion callout boxes beside their parent outgoing transition
  for (let i = 0; i < mainNodes.length; i++) {
    const parent = mainNodes[i];
    const exList = exclByParent.get(parent.id) ?? [];
    if (exList.length === 0) {
      continue;
    }
    const parentBox = boxById.get(parent.id)!;
    const isLastMain = i === mainNodes.length - 1;
    const nextBox = !isLastMain ? boxById.get(mainNodes[i + 1].id) : undefined;
    const anchorY = nextBox
      ? (parentBox.y + parentBox.height + nextBox.y) * 0.5
      : parentBox.y + parentBox.height * 0.5;
    const slotH = exList.length > 1
      ? Math.max(20, Math.min(36, (mainBoxH + gapY) / exList.length - 4))
      : Math.max(22, Math.min(mainBoxH, 48));
    const exGap = 4;
    const blockH = exList.length * slotH + (exList.length - 1) * exGap;
    let exTop = anchorY - blockH * 0.5;
    // Clamp within vertical bounds
    const minY = cursorY;
    const maxY = panelRect.y + panelRect.height - padBottom - blockH;
    if (exTop < minY) exTop = minY;
    if (exTop > maxY) exTop = Math.max(minY, maxY);

    for (let j = 0; j < exList.length; j++) {
      const ex = exList[j];
      boxById.set(ex.id, {
        node: ex,
        x: exclBoxX,
        y: exTop + j * (slotH + exGap),
        width: exclBoxW,
        height: slotH
      });
    }
  }

  // Position any orphan exclusions neatly at bottom-right
  for (let j = 0; j < orphanExclusions.length; j++) {
    const ex = orphanExclusions[j];
    const slotH = Math.max(22, Math.min(36, flowHeight / Math.max(1, orphanExclusions.length) - 4));
    boxById.set(ex.id, {
      node: ex,
      x: exclBoxX,
      y: cursorY + j * (slotH + 6),
      width: exclBoxW,
      height: slotH
    });
  }

  const edgesGroup = elSvg("g", { class: "ggbi-consort-edges" });
  const nodesGroup = elSvg("g", { class: "ggbi-consort-nodes" });

  // Draw orthogonal edges first so arrowheads terminate cleanly behind/at box borders
  for (const edge of flow.edges) {
    const fromBox = boxById.get(edge.fromId);
    const toBox = boxById.get(edge.toId);
    if (!fromBox || !toBox) {
      continue;
    }
    if (edge.edgeType === "retain") {
      const x1 = fromBox.x + fromBox.width * 0.5;
      const y1 = fromBox.y + fromBox.height;
      const x2 = toBox.x + toBox.width * 0.5;
      const y2 = toBox.y - 1;
      const d = Math.abs(x1 - x2) < 1
        ? `M${safeNum(x1).toFixed(2)},${safeNum(y1).toFixed(2)} L${safeNum(x2).toFixed(2)},${safeNum(y2).toFixed(2)}`
        : `M${safeNum(x1).toFixed(2)},${safeNum(y1).toFixed(2)} L${safeNum(x1).toFixed(2)},${safeNum((y1 + y2) * 0.5).toFixed(2)} L${safeNum(x2).toFixed(2)},${safeNum((y1 + y2) * 0.5).toFixed(2)} L${safeNum(x2).toFixed(2)},${safeNum(y2).toFixed(2)}`;
      edgesGroup.appendChild(
        elSvg("path", {
          class: "ggbi-consort-edge ggbi-consort-edge-retain",
          d,
          fill: "none",
          stroke: arrowColor,
          "stroke-width": isHC ? 2 : 1.6,
          "marker-end": `url(#${mainMarkerId})`
        })
      );
    } else {
      // Orthogonal branch arrow to exclusion box on the right
      const branchTargetY = toBox.y + toBox.height * 0.5;
      const fromRightX = fromBox.x + fromBox.width;
      const spineX = fromBox.x + fromBox.width * 0.5;
      const fromBottomY = fromBox.y + fromBox.height;
      const toLeftX = toBox.x - 1;

      const isBelowParent = branchTargetY >= fromBottomY + 2;
      const d = isBelowParent
        ? `M${safeNum(spineX).toFixed(2)},${safeNum(branchTargetY).toFixed(2)} L${safeNum(toLeftX).toFixed(2)},${safeNum(branchTargetY).toFixed(2)}`
        : `M${safeNum(fromRightX).toFixed(2)},${safeNum(fromBox.y + fromBox.height * 0.5).toFixed(2)} L${safeNum(fromRightX + gapX * 0.4).toFixed(2)},${safeNum(fromBox.y + fromBox.height * 0.5).toFixed(2)} L${safeNum(fromRightX + gapX * 0.4).toFixed(2)},${safeNum(branchTargetY).toFixed(2)} L${safeNum(toLeftX).toFixed(2)},${safeNum(branchTargetY).toFixed(2)}`;

      edgesGroup.appendChild(
        elSvg("path", {
          class: "ggbi-consort-edge ggbi-consort-edge-exclude",
          d,
          fill: "none",
          stroke: exclArrowColor,
          "stroke-width": isHC ? 1.8 : 1.4,
          "stroke-dasharray": isHC ? "4,2" : undefined,
          "marker-end": `url(#${exclMarkerId})`
        })
      );
    }
  }

  let markCount = 0;
  let visibleLabelCount = 0;
  const labelFontSize = isCompact ? 8.5 : Math.min(12, Math.max(9.5, theme.fontSizeLabel));
  const subFontSize = isCompact ? 7.5 : Math.max(8.5, labelFontSize - 1.5);

  for (const node of flow.nodes) {
    const box = boxById.get(node.id);
    if (!box) {
      continue;
    }
    const isExclude = node.stageType === "exclude";
    const pal = getStagePalette(node.stageType, theme.isDark, highContrast);
    const nodeGroup = elSvg("g", {
      class: `ggbi-consort-node ${isExclude ? "ggbi-consort-node-exclude" : "ggbi-consort-node-main"}`,
      "data-stage-type": node.stageType
    });

    nodeGroup.appendChild(
      elSvg("rect", {
        x: safeNum(box.x),
        y: safeNum(box.y),
        width: Math.max(1, safeNum(box.width)),
        height: Math.max(1, safeNum(box.height)),
        rx: 5,
        fill: pal.fill,
        stroke: pal.stroke,
        "stroke-width": isHC ? 2 : 1.4
      })
    );

    // Subtle left accent bar on main boxes
    if (!isExclude && box.width > 40) {
      nodeGroup.appendChild(
        elSvg("rect", {
          x: safeNum(box.x),
          y: safeNum(box.y),
          width: 4,
          height: Math.max(1, safeNum(box.height)),
          rx: 2,
          fill: pal.accent
        })
      );
    }

    const innerPadL = isExclude ? 7 : 10;
    const badgeW = isExclude || isCompact ? 0 : Math.min(54, box.width * 0.28);
    const textAvailW = Math.max(20, box.width - innerPadL - 6 - (badgeW > 0 ? badgeW + 6 : 0));
    const maxTitleChars = Math.max(6, Math.floor(textAvailW / (labelFontSize * 0.56)));

    const titleText = truncateLabel(node.label, maxTitleChars);
    const showTwoLines = box.height >= 30;
    const titleY = showTwoLines
      ? box.y + box.height * 0.38 + labelFontSize * 0.16
      : box.y + box.height * 0.5 + labelFontSize * 0.32;

    nodeGroup.appendChild(
      elSvg(
        "text",
        {
          class: "ggbi-consort-node-label",
          x: safeNum(box.x + innerPadL),
          y: safeNum(titleY),
          fill: pal.text,
          "font-family": theme.fontFamily,
          "font-size": labelFontSize,
          "font-weight": "600"
        },
        showTwoLines ? titleText : truncateLabel(`${node.label} (n=${formatNum(node.count, 0)})`, maxTitleChars)
      )
    );
    visibleLabelCount++;

    if (showTwoLines) {
      const countLine = isExclude && node.reason
        ? `n = ${formatNum(node.count, 0)} · ${node.reason}`
        : `n = ${formatNum(node.count, 0)}`;
      const maxSubChars = Math.max(6, Math.floor(textAvailW / (subFontSize * 0.55)));
      nodeGroup.appendChild(
        elSvg(
          "text",
          {
            class: "ggbi-consort-node-count",
            x: safeNum(box.x + innerPadL),
            y: safeNum(box.y + box.height * 0.72 + subFontSize * 0.2),
            fill: isHC ? (highContrast?.foreground ?? "#FFFFFF") : theme.textSecondary,
            "font-family": theme.fontFamily,
            "font-size": subFontSize
          },
          truncateLabel(countLine, maxSubChars)
        )
      );
      visibleLabelCount++;
    }

    // Retention % badge inside right side of main boxes
    if (!isExclude && box.width >= 96 && box.height >= 24) {
      const pctText = `${formatNum(node.retentionPct, 1)}%`;
      const pillW = Math.min(48, Math.max(32, pctText.length * subFontSize * 0.62 + 10));
      const pillH = Math.min(18, box.height - 8);
      const pillX = box.x + box.width - pillW - 6;
      const pillY = box.y + (box.height - pillH) * 0.5;
      const badge = elSvg("g", { class: "ggbi-consort-retention-badge" });
      badge.appendChild(
        elSvg("rect", {
          x: safeNum(pillX),
          y: safeNum(pillY),
          width: Math.max(1, safeNum(pillW)),
          height: Math.max(1, safeNum(pillH)),
          rx: Math.min(9, pillH * 0.5),
          fill: pal.badgeBg,
          stroke: isHC ? pal.stroke : "none",
          "stroke-width": isHC ? 1 : 0
        })
      );
      badge.appendChild(
        elSvg(
          "text",
          {
            x: safeNum(pillX + pillW * 0.5),
            y: safeNum(pillY + pillH * 0.5 + subFontSize * 0.34),
            fill: pal.badgeText,
            "font-family": theme.fontFamily,
            "font-size": subFontSize,
            "font-weight": "700",
            "text-anchor": "middle"
          },
          pctText
        )
      );
      nodeGroup.appendChild(badge);
    }

    const row = rowById.get(node.id);
    if (row) {
      const tooltipItems = [
        { displayName: "Stage", value: node.label },
        { displayName: "Type", value: node.stageType },
        { displayName: "Count", value: formatNum(node.count, 0) },
        { displayName: "Retention vs Screened", value: `${formatNum(node.retentionPct, 1)}%` },
        { displayName: "Step Retention", value: `${formatNum(node.stepRetentionPct, 1)}%` }
      ];
      if (node.attritionFromParent > 0) {
        tooltipItems.push({ displayName: "Attrition", value: formatNum(node.attritionFromParent, 0) });
      }
      if (node.reason) {
        tooltipItems.push({ displayName: "Reason", value: node.reason });
      }
      attachMarkInteractivity(nodeGroup, {
        rowIndex: row.rowIndex,
        ariaLabel: `${node.label}: n=${formatNum(node.count, 0)} (${formatNum(node.retentionPct, 1)}% retention)`,
        selectionId: row.selectionId,
        tooltip: { items: tooltipItems, selectionId: row.selectionId },
        callbacks,
        theme,
        highContrast,
        baseOpacity: 1,
        applyOpacity: true
      });
    }

    nodesGroup.appendChild(nodeGroup);
    markCount++;
  }

  panelGroup.appendChild(edgesGroup);
  panelGroup.appendChild(nodesGroup);

  return { renderMode: "svg", markCount, visibleLabelCount };
}
