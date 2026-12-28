import {
  DEFAULT_GG_OMICS_V5_CONFIG,
  createLinearScale,
  type GGDataRow
} from "@ggbi/core";
import {
  computeManhattanAndQq,
  normalizeChromosome,
  type ManhattanHitClass,
  type ManhattanVariantInput
} from "@ggbi/omics";
import { attachHorizontalBrush } from "./brushHelper";
import {
  attachCanvasPointHitOverlay,
  drawCanvasPoints,
  type CanvasPointItem
} from "./canvasLayer";
import { renderRepelLabels, type RepelTextRequest } from "./repelOverlay";
import {
  attachMarkInteractivity,
  buildNumericTicks,
  buildRowTooltip,
  drawAxesAndGrid,
  elSvg,
  formatNum,
  formatPValue,
  safeNum,
  toNumericX,
  truncateLabel,
  type AxisTick
} from "./svgHelpers";
import type { PanelRenderContext, PanelRenderResult } from "./types";

interface ParsedVariant<TSelectionId> {
  row: GGDataRow<TSelectionId>;
  chr: string;
  chrRank: number;
  pos: number;
  pValue: number;
  label?: string;
  originalIndex: number;
}

const CHR_PREFIX_RE = /^(chr[0-9XYMT]+|[0-9]{1,2}|X|Y|MT)[:_\-\s]+(-?\d+(?:\.\d+)?(?:e[+-]?\d+)?)$/i;

function parseVariantRow<TSelectionId>(
  row: GGDataRow<TSelectionId>,
  originalIndex: number
): ParsedVariant<TSelectionId> | null {
  const pValue = typeof row.y === "number" && Number.isFinite(row.y) && row.y >= 0 ? row.y : null;
  if (pValue === null) {
    return null;
  }

  let chrRaw: string | null = null;
  let pos: number | null = null;

  if (row.color !== null && row.color !== undefined && String(row.color).trim() !== "") {
    chrRaw = String(row.color).trim();
  } else if (row.facetRow !== null && row.facetRow !== undefined && String(row.facetRow).trim() !== "") {
    chrRaw = String(row.facetRow).trim();
  }

  if (typeof row.x === "string") {
    const m = CHR_PREFIX_RE.exec(row.x.trim());
    if (m) {
      if (!chrRaw) {
        chrRaw = m[1];
      }
      const parsedPos = Number(m[2]);
      if (Number.isFinite(parsedPos)) {
        pos = parsedPos;
      }
    }
  }

  if (pos === null) {
    const numX = toNumericX(row.x);
    pos = numX !== null ? numX : originalIndex + 1;
  }
  if (!Number.isFinite(pos)) {
    return null;
  }

  const norm = normalizeChromosome(chrRaw ?? "1");
  const label = row.label !== null && row.label !== undefined && String(row.label).trim() !== ""
    ? String(row.label).trim()
    : undefined;

  return {
    row,
    chr: norm.label,
    chrRank: norm.rank,
    pos: Math.max(0, pos),
    pValue,
    label,
    originalIndex
  };
}

function drawEmptyHint(
  ctx: PanelRenderContext<unknown>,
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

function isDarkColor(hex: string): boolean {
  const m = /^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/.exec(hex.trim());
  if (!m) {
    return false;
  }
  const raw = m[1];
  const full = raw.length === 3 ? raw[0] + raw[0] + raw[1] + raw[1] + raw[2] + raw[2] : raw;
  const r = parseInt(full.slice(0, 2), 16);
  const g = parseInt(full.slice(2, 4), 16);
  const b = parseInt(full.slice(4, 6), 16);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b < 110;
}

function formatSciThreshold(p: number): string {
  if (!Number.isFinite(p) || p <= 0) {
    return "—";
  }
  return p < 1e-2 ? p.toExponential(0).replace("+", "") : formatNum(p, 3);
}

export function renderManhattanQq<TSelectionId>(
  ctx: PanelRenderContext<TSelectionId>
): PanelRenderResult {
  const { panelGroup, panelRect, rows, spec, theme, columnLabels, highContrast, callbacks, clipId } = ctx;
  const omicsCfg = spec.omicsV5 ?? DEFAULT_GG_OMICS_V5_CONFIG;

  const genomeWideP =
    Number.isFinite(omicsCfg.gwasGenomeWideP) && omicsCfg.gwasGenomeWideP > 0
      ? omicsCfg.gwasGenomeWideP
      : 5e-8;
  const suggestiveP =
    Number.isFinite(omicsCfg.gwasSuggestiveP) && omicsCfg.gwasSuggestiveP > 0
      ? omicsCfg.gwasSuggestiveP
      : 1e-5;
  const showQqInset = omicsCfg.showQqInset !== false;

  const parsed: ParsedVariant<TSelectionId>[] = [];
  for (let i = 0; i < rows.length; i++) {
    const v = parseVariantRow(rows[i], i);
    if (v) {
      parsed.push(v);
    }
  }

  if (parsed.length === 0) {
    return drawEmptyHint(
      ctx as PanelRenderContext<unknown>,
      "Bind Position (X), P-value (Y), and optional Chromosome (Color) for Manhattan / Q-Q."
    );
  }

  const inputs: ManhattanVariantInput[] = parsed.map((v) => ({
    chr: v.chr,
    pos: v.pos,
    pValue: v.pValue,
    label: v.label
  }));

  const result = computeManhattanAndQq(inputs, {
    genomeWideP,
    suggestiveP,
    maxQqPoints: 1200
  });

  if (result.points.length === 0) {
    return drawEmptyHint(
      ctx as PanelRenderContext<unknown>,
      "No valid variant rows found (requires numeric p-values ≥ 0)."
    );
  }

  // Replicate computeManhattanAndQq deterministic ordering to map each computed point back to its GGDataRow.
  const chrBuckets = new Map<string, { rank: number; entries: ParsedVariant<TSelectionId>[] }>();
  for (const entry of parsed) {
    const existing = chrBuckets.get(entry.chr);
    if (existing) {
      existing.entries.push(entry);
    } else {
      chrBuckets.set(entry.chr, { rank: entry.chrRank, entries: [entry] });
    }
  }
  const orderedBuckets = Array.from(chrBuckets.entries()).sort((a, b) => {
    if (a[1].rank !== b[1].rank) return a[1].rank - b[1].rank;
    return a[0].localeCompare(b[0]);
  });
  const rowByPointIndex: GGDataRow<TSelectionId>[] = [];
  for (const [, bucket] of orderedBuckets) {
    bucket.entries.sort((a, b) => {
      if (a.pos !== b.pos) return a.pos - b.pos;
      return a.originalIndex - b.originalIndex;
    });
    for (const e of bucket.entries) {
      rowByPointIndex.push(e.row);
    }
  }

  const canShowQq =
    showQqInset &&
    panelRect.width >= 420 &&
    panelRect.height >= 175 &&
    result.qq.length > 0;

  const qqGap = canShowQq ? Math.min(36, Math.max(24, panelRect.width * 0.04)) : 0;
  const qqPlotSize = canShowQq
    ? Math.max(96, Math.min(185, panelRect.width * 0.24, panelRect.height - 46))
    : 0;
  const mainWidth = canShowQq
    ? Math.max(160, panelRect.width - qqPlotSize - qqGap - 6)
    : panelRect.width;

  const mainRect = {
    x: panelRect.x,
    y: panelRect.y,
    width: Math.max(1, mainWidth),
    height: Math.max(1, panelRect.height)
  };

  let maxNegLog10 = 0;
  for (let i = 0; i < result.points.length; i++) {
    if (result.points[i].negLog10P > maxNegLog10) {
      maxNegLog10 = result.points[i].negLog10P;
    }
  }

  const yMax = Math.max(
    result.genomeWideThresholdNegLog10 * 1.15,
    result.suggestiveThresholdNegLog10 * 1.2,
    maxNegLog10 * 1.12,
    2
  );
  const xMax = Math.max(1, result.totalLength);

  const xScale = createLinearScale([0, xMax], [mainRect.x, mainRect.x + mainRect.width]);
  const yScale = createLinearScale([0, yMax], [mainRect.y + mainRect.height, mainRect.y]);

  // Chromosome tick labels (thin cleanly if panel is narrow)
  const chrStep =
    mainRect.width < 280 && result.chromosomes.length > 10
      ? Math.ceil(result.chromosomes.length / 8)
      : mainRect.width < 460 && result.chromosomes.length > 16
        ? 2
        : 1;
  const xTicks: AxisTick[] = [];
  for (let i = 0; i < result.chromosomes.length; i++) {
    if (i % chrStep === 0 || result.chromosomes.length <= 6) {
      const band = result.chromosomes[i];
      const pos = xScale.scale(band.midpoint);
      if (Number.isFinite(pos)) {
        xTicks.push({ pos, label: truncateLabel(band.chr, 4) });
      }
    }
  }

  drawAxesAndGrid(panelGroup, mainRect, theme, {
    xTicks,
    yTicks: buildNumericTicks(yScale, mainRect.height, 1),
    xTitle: ctx.panelCount === 1 ? (columnLabels.color ? `Chromosome (${truncateLabel(columnLabels.color, 16)})` : "Chromosome") : undefined,
    yTitle: ctx.panelCount === 1 ? "-log10(p)" : undefined,
    showXGrid: false
  });

  const isDark = isDarkColor(theme.panelBackground);
  const paletteColors = highContrast?.isHighContrast
    ? {
        band0: highContrast.foreground,
        band1: highContrast.foregroundNeutralSecondary ?? highContrast.foreground,
        suggestive: highContrast.hyperlink ?? highContrast.foreground,
        genomeWide: highContrast.bad ?? highContrast.foreground,
        gwLine: highContrast.bad ?? highContrast.foreground,
        sugLine: highContrast.hyperlink ?? highContrast.foreground,
        bandBg: "none"
      }
    : {
        band0: isDark ? "#60a5fa" : "#2563eb",
        band1: isDark ? "#94a3b8" : "#64748b",
        suggestive: isDark ? "#fbbf24" : "#d97706",
        genomeWide: isDark ? "#fb7185" : "#d55e00",
        gwLine: isDark ? "#fb7185" : "#d55e00",
        sugLine: isDark ? "#fbbf24" : "#d97706",
        bandBg: isDark ? "#ffffff" : "#0f172a"
      };

  const getPointColor = (hitClass: ManhattanHitClass, bandIndex: number): string => {
    if (hitClass === "genome_wide") return paletteColors.genomeWide;
    if (hitClass === "suggestive") return paletteColors.suggestive;
    return bandIndex === 0 ? paletteColors.band0 : paletteColors.band1;
  };

  // Subtle alternating chromosome background bands
  const bandsGroup = elSvg("g", { class: "ggbi-manhattan-bands", "clip-path": `url(#${clipId})` });
  if (!highContrast?.isHighContrast) {
    for (let i = 0; i < result.chromosomes.length; i++) {
      const band = result.chromosomes[i];
      if (band.bandIndex === 1) {
        const bx0 = xScale.scale(band.start);
        const bx1 = xScale.scale(band.end);
        bandsGroup.appendChild(
          elSvg("rect", {
            x: safeNum(Math.min(bx0, bx1)),
            y: safeNum(mainRect.y),
            width: Math.max(0, safeNum(Math.abs(bx1 - bx0))),
            height: Math.max(0, safeNum(mainRect.height)),
            fill: paletteColors.bandBg,
            opacity: 0.035
          })
        );
      }
    }
  }
  panelGroup.appendChild(bandsGroup);

  // Dashed threshold lines
  const linesGroup = elSvg("g", { class: "ggbi-manhattan-thresholds" });
  const sugY = yScale.scale(result.suggestiveThresholdNegLog10);
  if (sugY >= mainRect.y && sugY <= mainRect.y + mainRect.height) {
    linesGroup.appendChild(
      elSvg("line", {
        class: "ggbi-manhattan-sug-line",
        x1: safeNum(mainRect.x),
        y1: safeNum(sugY),
        x2: safeNum(mainRect.x + mainRect.width),
        y2: safeNum(sugY),
        stroke: paletteColors.sugLine,
        "stroke-width": 1.15,
        "stroke-dasharray": "4,3",
        opacity: 0.85
      })
    );
    if (mainRect.width >= 200) {
      linesGroup.appendChild(
        elSvg(
          "text",
          {
            class: "ggbi-manhattan-threshold-label",
            x: safeNum(mainRect.x + mainRect.width - 4),
            y: safeNum(sugY - 3),
            fill: paletteColors.sugLine,
            "font-family": theme.fontFamily,
            "font-size": 8.5,
            "font-weight": "600",
            "text-anchor": "end"
          },
          `Sug (${formatSciThreshold(suggestiveP)})`
        )
      );
    }
  }

  const gwY = yScale.scale(result.genomeWideThresholdNegLog10);
  if (gwY >= mainRect.y && gwY <= mainRect.y + mainRect.height) {
    linesGroup.appendChild(
      elSvg("line", {
        class: "ggbi-manhattan-gw-line",
        x1: safeNum(mainRect.x),
        y1: safeNum(gwY),
        x2: safeNum(mainRect.x + mainRect.width),
        y2: safeNum(gwY),
        stroke: paletteColors.gwLine,
        "stroke-width": 1.35,
        "stroke-dasharray": "6,3",
        opacity: 0.92
      })
    );
    if (mainRect.width >= 200) {
      linesGroup.appendChild(
        elSvg(
          "text",
          {
            class: "ggbi-manhattan-threshold-label",
            x: safeNum(mainRect.x + mainRect.width - 4),
            y: safeNum(Math.max(mainRect.y + 10, gwY - 3)),
            fill: paletteColors.gwLine,
            "font-family": theme.fontFamily,
            "font-size": 8.5,
            "font-weight": "700",
            "text-anchor": "end"
          },
          `GW (${formatSciThreshold(genomeWideP)})`
        )
      );
    }
  }
  panelGroup.appendChild(linesGroup);

  const plotted = result.points.map((pt, i) => ({
    pt,
    row: rowByPointIndex[i] ?? rows[0],
    px: safeNum(xScale.scale(pt.cumulativePos)),
    py: safeNum(yScale.scale(pt.negLog10P)),
    fill: getPointColor(pt.hitClass, pt.bandIndex),
    r:
      pt.hitClass === "genome_wide"
        ? mainRect.width < 260 ? 3.4 : 4.2
        : pt.hitClass === "suggestive"
          ? mainRect.width < 260 ? 2.7 : 3.4
          : mainRect.width < 260 ? 2.0 : 2.6
  }));

  const buildManhattanTooltip = (item: (typeof plotted)[number]) =>
    buildRowTooltip(item.row, columnLabels, [
      { displayName: "Chromosome", value: `chr${item.pt.chr}` },
      { displayName: "Position", value: item.pt.pos.toLocaleString("en-US") },
      { displayName: "P-value", value: formatPValue(item.pt.pValue) },
      { displayName: "-log10(p)", value: formatNum(item.pt.negLog10P, 2) },
      {
        displayName: "Class",
        value:
          item.pt.hitClass === "genome_wide"
            ? "Genome-wide"
            : item.pt.hitClass === "suggestive"
              ? "Suggestive"
              : "Background"
      }
    ]);

  const marksGroup = elSvg("g", { class: "ggbi-marks", "clip-path": `url(#${clipId})` });
  const useCanvas = plotted.length > ctx.canvasThreshold;
  let renderMode: "svg" | "hybrid_canvas" = "svg";

  if (useCanvas) {
    renderMode = "hybrid_canvas";
    const c2d = ctx.ensureCanvas(plotted.length);
    const canvasItems: CanvasPointItem<TSelectionId>[] = plotted.map((item) => ({
      x: item.px,
      y: item.py,
      r: Math.max(1.5, item.r * 0.85),
      fill: item.fill,
      opacity: item.pt.hitClass === "ns" ? 0.62 : 0.9,
      rowIndex: item.row.rowIndex,
      selectionId: item.row.selectionId,
      tooltip: buildManhattanTooltip(item)
    }));
    drawCanvasPoints(c2d, canvasItems);
    attachCanvasPointHitOverlay(panelGroup, mainRect, canvasItems, callbacks);

    // Keep top genome-wide / suggestive hits as interactive SVG dots
    const topHits = plotted
      .filter((item) => item.pt.hitClass !== "ns")
      .slice()
      .sort((a, b) => a.pt.clampedPValue - b.pt.clampedPValue)
      .slice(0, 80);
    const strokeCol = highContrast?.isHighContrast ? highContrast.background : theme.panelBackground;
    for (const item of topHits) {
      const circle = elSvg("circle", {
        class: "ggbi-manhattan-hit",
        cx: safeNum(item.px),
        cy: safeNum(item.py),
        r: safeNum(item.r),
        fill: item.fill,
        stroke: strokeCol,
        "stroke-width": 0.9
      });
      attachMarkInteractivity(circle, {
        rowIndex: item.row.rowIndex,
        ariaLabel: `${item.pt.label ? `${item.pt.label} ` : ""}chr${item.pt.chr}:${item.pt.pos}, -log10(p) ${formatNum(item.pt.negLog10P, 2)}`,
        selectionId: item.row.selectionId,
        tooltip: buildManhattanTooltip(item),
        callbacks,
        theme,
        highContrast,
        baseOpacity: 0.95
      });
      marksGroup.appendChild(circle);
    }
  } else {
    const hitStroke = highContrast?.isHighContrast ? highContrast.background : theme.panelBackground;
    for (const item of plotted) {
      const isHit = item.pt.hitClass !== "ns";
      const circle = elSvg("circle", {
        class: isHit ? "ggbi-manhattan-hit" : "ggbi-manhattan-point",
        cx: safeNum(item.px),
        cy: safeNum(item.py),
        r: safeNum(item.r),
        fill: item.fill,
        stroke: isHit ? hitStroke : "none",
        "stroke-width": isHit ? 0.75 : 0
      });
      attachMarkInteractivity(circle, {
        rowIndex: item.row.rowIndex,
        ariaLabel: `${item.pt.label ? `${item.pt.label} ` : ""}chr${item.pt.chr}:${item.pt.pos}, -log10(p) ${formatNum(item.pt.negLog10P, 2)}`,
        selectionId: item.row.selectionId,
        tooltip: buildManhattanTooltip(item),
        callbacks,
        theme,
        highContrast,
        baseOpacity: isHit ? 0.95 : 0.72
      });
      marksGroup.appendChild(circle);
    }
  }
  panelGroup.appendChild(marksGroup);

  if (!useCanvas) {
    attachHorizontalBrush(
      panelGroup,
      mainRect,
      plotted.map((item) => ({ x: item.px, selectionId: item.row.selectionId })),
      callbacks,
      spec.analytics?.enableBrushLasso !== false
    );
  }

  // Repelled labels for top significant / explicitly labeled variants
  const labeledCandidates = plotted
    .filter((item) => item.pt.label && (item.pt.hitClass !== "ns" || plotted.length <= 40))
    .slice()
    .sort((a, b) => a.pt.clampedPValue - b.pt.clampedPValue)
    .slice(0, 20);

  const labelRequests: RepelTextRequest[] = labeledCandidates.map((item, idx) => ({
    id: `gwas-${idx}-${item.row.rowIndex}`,
    text: item.pt.label!,
    anchorX: item.px,
    anchorY: item.py,
    pointRadius: item.r,
    priority: item.pt.hitClass === "genome_wide" ? 3 : item.pt.hitClass === "suggestive" ? 2 : 1,
    color:
      item.pt.hitClass === "genome_wide"
        ? paletteColors.genomeWide
        : highContrast?.isHighContrast
          ? highContrast.foreground
          : theme.textPrimary
  }));

  const obstacles = labeledCandidates.map((item) => ({
    x: item.px,
    y: item.py,
    radius: item.r
  }));

  const visibleLabelCount = renderRepelLabels(
    panelGroup,
    labelRequests,
    {
      left: mainRect.x,
      top: mainRect.y,
      right: mainRect.x + mainRect.width,
      bottom: mainRect.y + mainRect.height
    },
    spec,
    theme,
    obstacles,
    { maxLabels: 20 }
  );

  // Compact summary badge (top-left of Manhattan plot)
  const lambdaText = Number.isFinite(result.lambdaGC) ? result.lambdaGC.toFixed(3) : "—";
  if (mainRect.width >= 200) {
    const summaryText = canShowQq
      ? `GW: ${result.genomeWideCount} · Sug: ${result.suggestiveCount} · n=${result.totalVariants}`
      : `GW: ${result.genomeWideCount} · Sug: ${result.suggestiveCount} · λGC=${lambdaText}`;
    panelGroup.appendChild(
      elSvg(
        "text",
        {
          class: canShowQq ? "ggbi-manhattan-summary" : "ggbi-lambda-gc-badge",
          x: safeNum(mainRect.x + 8),
          y: safeNum(mainRect.y + 13),
          fill: theme.textSecondary,
          "font-family": theme.fontFamily,
          "font-size": 9,
          "font-weight": "600"
        },
        summaryText
      )
    );
  }

  // Optional Q-Q Inset plot
  if (canShowQq) {
    const qqX = mainRect.x + mainRect.width + qqGap;
    const qqY = mainRect.y + Math.max(12, (mainRect.height - qqPlotSize) * 0.42);
    const qqRect = {
      x: qqX,
      y: qqY,
      width: qqPlotSize,
      height: qqPlotSize
    };

    const qqGroup = elSvg("g", { class: "ggbi-qq-inset" });
    qqGroup.appendChild(
      elSvg(
        "text",
        {
          class: "ggbi-qq-title",
          x: safeNum(qqRect.x + qqRect.width * 0.5),
          y: safeNum(qqRect.y - 6),
          fill: theme.textPrimary,
          "font-family": theme.fontFamily,
          "font-size": 10,
          "font-weight": "700",
          "text-anchor": "middle"
        },
        "Q-Q Plot"
      )
    );

    let maxQqVal = 1;
    for (let i = 0; i < result.qq.length; i++) {
      const q = result.qq[i];
      if (q.expectedNegLog10 > maxQqVal) maxQqVal = q.expectedNegLog10;
      if (q.observedNegLog10 > maxQqVal) maxQqVal = q.observedNegLog10;
    }
    const qqMax = maxQqVal * 1.08;
    const qxScale = createLinearScale([0, qqMax], [qqRect.x, qqRect.x + qqRect.width]);
    const qyScale = createLinearScale([0, qqMax], [qqRect.y + qqRect.height, qqRect.y]);

    drawAxesAndGrid(qqGroup, qqRect, theme, {
      xTicks: buildNumericTicks(qxScale, qqRect.width, 1),
      yTicks: buildNumericTicks(qyScale, qqRect.height, 1),
      xTitle: "Expected -log10(p)",
      yTitle: undefined,
      showXGrid: false,
      showYGrid: true
    });

    // Diagonal y = x reference line
    qqGroup.appendChild(
      elSvg("line", {
        class: "ggbi-qq-diag",
        x1: safeNum(qxScale.scale(0)),
        y1: safeNum(qyScale.scale(0)),
        x2: safeNum(qxScale.scale(qqMax)),
        y2: safeNum(qyScale.scale(qqMax)),
        stroke: highContrast?.isHighContrast ? highContrast.foreground : paletteColors.gwLine,
        "stroke-width": 1.1,
        "stroke-dasharray": "4,3",
        opacity: 0.85
      })
    );

    const qqDots =
      result.qq.length > 600
        ? result.qq.filter((_, idx) => idx < 60 || idx % Math.ceil(result.qq.length / 540) === 0)
        : result.qq;
    for (let i = 0; i < qqDots.length; i++) {
      const q = qqDots[i];
      const cx = safeNum(qxScale.scale(q.expectedNegLog10));
      const cy = safeNum(qyScale.scale(q.observedNegLog10));
      qqGroup.appendChild(
        elSvg("circle", {
          class: "ggbi-qq-point",
          cx,
          cy,
          r: q.hitClass === "genome_wide" ? 2.8 : q.hitClass === "suggestive" ? 2.3 : 1.9,
          fill:
            q.hitClass === "genome_wide"
              ? paletteColors.genomeWide
              : q.hitClass === "suggestive"
                ? paletteColors.suggestive
                : paletteColors.band0,
          opacity: q.hitClass === "ns" ? 0.7 : 0.92
        })
      );
    }

    // λ_GC badge inside top-left of Q-Q inset
    const badgeW = 74;
    const badgeH = 18;
    qqGroup.appendChild(
      elSvg("rect", {
        class: "ggbi-lambda-gc-badge",
        x: safeNum(qqRect.x + 5),
        y: safeNum(qqRect.y + 5),
        width: badgeW,
        height: badgeH,
        rx: 3,
        fill: theme.panelBackground,
        "fill-opacity": 0.9,
        stroke: theme.gridMajor,
        "stroke-width": 0.8
      })
    );
    qqGroup.appendChild(
      elSvg(
        "text",
        {
          class: "ggbi-lambda-gc-text",
          x: safeNum(qqRect.x + 5 + badgeW * 0.5),
          y: safeNum(qqRect.y + 17),
          fill: theme.textPrimary,
          "font-family": theme.fontFamily,
          "font-size": 9,
          "font-weight": "700",
          "text-anchor": "middle"
        },
        `λGC = ${lambdaText}`
      )
    );

    panelGroup.appendChild(qqGroup);
  }

  return {
    renderMode,
    markCount: plotted.length,
    visibleLabelCount
  };
}
