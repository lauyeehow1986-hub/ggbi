import type { GGDataRow } from "@ggbi/core";
import { computeOdFlowMap, type OdFlowInputRow } from "@ggbi/network";
import { solveRepelWithMetrics, type LabelNodeInput } from "@ggbi/repel";
import {
  attachLegendSelection,
  attachMarkInteractivity,
  elSvg,
  estimateTextWidth,
  formatNum,
  formatRoleValue,
  getHighContrastSeriesColor,
  safeNum,
  truncateLabel
} from "./svgHelpers";
import type { PanelRenderContext, PanelRenderResult } from "./types";

export function renderOdFlowMap<TSelectionId>(
  ctx: PanelRenderContext<TSelectionId>
): PanelRenderResult {
  const { panelGroup, panelRect, rows, spec, theme, highContrast, callbacks } = ctx;
  const region = spec.engV9?.odRegion ?? "world";
  const topN = Math.max(5, Math.min(200, Math.round(spec.engV9?.odTopN ?? 40)));
  const isCompact = panelRect.width < 320 || panelRect.height < 200;

  const inputs: OdFlowInputRow[] = [];
  const rowByPair = new Map<string, GGDataRow<TSelectionId>[]>();
  const rowByCat = new Map<string, TSelectionId[]>();

  for (let i = 0; i < rows.length; i++) {
    const r = rows[i];
    const origin = r.x !== null && r.x !== undefined ? String(r.x).trim() : "";
    // Support destination in Y2 (1-click text via y2Label) or Label!
    const dest =
      (r.y2Label && r.y2Label.trim() !== "" ? r.y2Label.trim() : "") ||
      (r.label && r.label.trim() !== "" ? r.label.trim() : "");
    const flow = typeof r.y === "number" && Number.isFinite(r.y) ? r.y : 0;
    if (!origin || !dest || flow <= 0) continue;
    const category =
      r.color !== null && r.color !== undefined && String(r.color).trim() !== ""
        ? String(r.color).trim()
        : null;
    inputs.push({ origin, destination: dest, flow, category, rowIndex: i });
    const pKey = `${origin.toLowerCase()}->${dest.toLowerCase()}`;
    const arr = rowByPair.get(pKey) ?? [];
    arr.push(r);
    rowByPair.set(pKey, arr);
    if (category) {
      const cArr = rowByCat.get(category) ?? [];
      cArr.push(r.selectionId);
      rowByCat.set(category, cArr);
    }
  }

  if (inputs.length === 0) {
    panelGroup.appendChild(
      elSvg(
        "text",
        {
          x: panelRect.x + panelRect.width * 0.5,
          y: panelRect.y + panelRect.height * 0.5,
          fill: theme.textMuted,
          "font-family": theme.fontFamily,
          "font-size": theme.fontSizeLabel,
          "text-anchor": "middle"
        },
        "Bind Origin (X), Flow Volume (Y), Destination (Y2 or Label), optional Mode (Color)."
      )
    );
    return { renderMode: "svg", markCount: 0, visibleLabelCount: 0 };
  }

  const mapX = panelRect.x + 6;
  const mapY = panelRect.y + 18;
  const mapW = Math.max(80, panelRect.width - 12);
  const mapH = Math.max(60, panelRect.height - 26);

  const res = computeOdFlowMap(inputs, {
    region,
    topN,
    width: mapW,
    height: mapH,
    curvature: 0.22
  });

  // Ocean / panel background
  panelGroup.appendChild(
    elSvg("rect", {
      class: "ggbi-panel-bg",
      x: mapX,
      y: mapY,
      width: mapW,
      height: mapH,
      rx: 4,
      fill: theme.isDark ? "#0F172A" : "#F1F5F9",
      stroke: theme.gridMajor,
      "stroke-width": 0.9
    })
  );

  // Offline stylized continent / region silhouettes
  const landFill = highContrast?.isHighContrast
    ? highContrast.background
    : theme.isDark
      ? "#1E293B"
      : "#E2E8F0";
  const landStroke = highContrast?.isHighContrast
    ? highContrast.foreground
    : theme.isDark
      ? "#334155"
      : "#CBD5E1";

  const polyGroup = elSvg("g", { class: "ggbi-od-polygons" });
  for (const poly of res.polygons) {
    if (poly.points.length < 3) continue;
    const d =
      poly.points
        .map((pt, idx) => `${idx === 0 ? "M" : "L"}${(mapX + pt[0] * mapW).toFixed(1)},${(mapY + pt[1] * mapH).toFixed(1)}`)
        .join(" ") + " Z";
    polyGroup.appendChild(
      elSvg("path", {
        d,
        fill: landFill,
        stroke: landStroke,
        "stroke-width": 0.8
      })
    );
  }
  panelGroup.appendChild(polyGroup);

  const categories = Array.from(rowByCat.keys());
  const colorForCategory = (cat: string | null): string => {
    if (highContrast?.isHighContrast) {
      return highContrast.hyperlink ?? highContrast.foreground;
    }
    if (!cat) {
      return getHighContrastSeriesColor(spec.palette, 0, Math.max(1, categories.length), theme.isDark);
    }
    const idx = Math.max(0, categories.indexOf(cat));
    return getHighContrastSeriesColor(spec.palette, idx, Math.max(1, categories.length), theme.isDark);
  };

  const maxFlow = Math.max(1e-9, ...res.arcs.map((a) => a.flow));
  const arcGroup = elSvg("g", { class: "ggbi-od-arcs" });
  let markCount = 0;

  for (const arc of res.arcs) {
    const x1 = mapX + arc.x1 * mapW;
    const y1 = mapY + arc.y1 * mapH;
    const cx = mapX + arc.cx * mapW;
    const cy = mapY + arc.cy * mapH;
    const x2 = mapX + arc.x2 * mapW;
    const y2 = mapY + arc.y2 * mapH;
    const strokeW = Math.max(1.0, Math.min(7.5, 1.0 + Math.sqrt(arc.flow / maxFlow) * 6.5));
    const col = colorForCategory(arc.category);
    const d = `M${x1.toFixed(1)},${y1.toFixed(1)} Q${cx.toFixed(1)},${cy.toFixed(1)} ${x2.toFixed(1)},${y2.toFixed(1)}`;
    const matching = rowByPair.get(`${arc.originLabel.toLowerCase()}->${arc.destinationLabel.toLowerCase()}`) ?? [];
    const primaryRow = matching[0];

    const pathEl = elSvg("path", {
      class: "ggbi-od-arc",
      d,
      fill: "none",
      stroke: col,
      "stroke-width": strokeW.toFixed(2),
      "stroke-linecap": "round",
      opacity: 0.72
    });
    if (primaryRow) {
      attachMarkInteractivity(pathEl, {
        rowIndex: primaryRow.rowIndex,
        ariaLabel: `${arc.originLabel} → ${arc.destinationLabel}: ${formatNum(arc.flow, 1)}`,
        selectionId: primaryRow.selectionId,
        tooltip: {
          items: [
            { displayName: "Corridor", value: `${arc.originLabel} → ${arc.destinationLabel}` },
            { displayName: "Flow", value: formatRoleValue("y", arc.flow, 2) },
            { displayName: "Share", value: `${formatNum(arc.share * 100, 1)}%` },
            ...(arc.category ? [{ displayName: "Mode", value: arc.category }] : []),
            { displayName: "Rank", value: `#${arc.rank}` }
          ],
          selectionId: primaryRow.selectionId
        },
        callbacks,
        theme,
        highContrast,
        baseOpacity: 0.72
      });
    }
    arcGroup.appendChild(pathEl);

    // Directional chevron at t = 0.62 along quadratic Bezier
    const t = 0.62;
    const mt = 1 - t;
    const px = mt * mt * x1 + 2 * mt * t * cx + t * t * x2;
    const py = mt * mt * y1 + 2 * mt * t * cy + t * t * y2;
    const tx = 2 * mt * (cx - x1) + 2 * t * (x2 - cx);
    const ty = 2 * mt * (cy - y1) + 2 * t * (y2 - cy);
    const ang = (Math.atan2(ty, tx) * 180) / Math.PI;
    const arrowSz = Math.max(3.5, Math.min(6, strokeW * 0.9 + 2));
    arcGroup.appendChild(
      elSvg("path", {
        d: `M${-arrowSz},${-arrowSz * 0.65} L${arrowSz * 0.6},0 L${-arrowSz},${arrowSz * 0.65}`,
        fill: "none",
        stroke: col,
        "stroke-width": Math.max(1.1, strokeW * 0.45),
        "stroke-linecap": "round",
        transform: `translate(${px.toFixed(1)},${py.toFixed(1)}) rotate(${ang.toFixed(1)})`,
        "pointer-events": "none"
      })
    );
    markCount++;
  }
  panelGroup.appendChild(arcGroup);

  // Hub nodes sized by total volume
  const maxHubVol = Math.max(1e-9, ...res.hubs.map((h) => h.totalVolume));
  const hubGroup = elSvg("g", { class: "ggbi-od-hubs" });
  const topHubs = res.hubs.slice().sort((a, b) => b.totalVolume - a.totalVolume);
  const labelCandidates: Array<{ id: string; text: string; ax: number; ay: number }> = [];

  for (let hIdx = 0; hIdx < topHubs.length; hIdx++) {
    const h = topHubs[hIdx];
    const hx = mapX + h.x * mapW;
    const hy = mapY + h.y * mapH;
    const r = Math.max(3.0, Math.min(11, 3.0 + Math.sqrt(h.totalVolume / maxHubVol) * 8));
    hubGroup.appendChild(
      elSvg("circle", {
        cx: safeNum(hx),
        cy: safeNum(hy),
        r: safeNum(r),
        fill: theme.textPrimary,
        stroke: theme.panelBackground,
        "stroke-width": 1.3,
        opacity: 0.92
      })
    );
    if (!isCompact && labelCandidates.length < 22) {
      labelCandidates.push({
        id: `hub-${hIdx}`,
        text: truncateLabel(h.label, 12),
        ax: hx,
        ay: hy
      });
    }
  }
  panelGroup.appendChild(hubGroup);

  // Repelled hub labels
  let visibleLabelCount = 0;
  if (labelCandidates.length > 0) {
    const lf = Math.max(8, Math.min(10, theme.fontSizeLabel - 1));
    const nodes: LabelNodeInput[] = labelCandidates.map((c, i) => ({
      id: c.id,
      anchorX: c.ax,
      anchorY: c.ay,
      width: estimateTextWidth(c.text, lf),
      height: lf + 3,
      pointRadius: 7,
      priority: labelCandidates.length - i
    }));
    const placed = solveRepelWithMetrics(
      nodes,
      { left: mapX + 4, top: mapY + 4, right: mapX + mapW - 4, bottom: mapY + mapH - 4 },
      { boxPadding: 3, pointPadding: 4, force: 1.0, forcePull: 0.9, maxIter: 350, maxTimeMs: 40, maxOverlaps: 8, minSegmentLength: 5, direction: "both", seed: 42 },
      labelCandidates.map((c) => ({ x: c.ax, y: c.ay, radius: 7 }))
    );
    for (const c of labelCandidates) {
      const pl = placed.labels.find((l) => l.id === c.id);
      if (!pl || !pl.visible) continue;
      const t = elSvg(
        "text",
        {
          class: "ggbi-repel-text",
          x: safeNum(pl.x),
          y: safeNum(pl.y + lf * 0.34),
          fill: theme.textPrimary,
          stroke: theme.panelBackground,
          "stroke-width": 2.6,
          "font-family": theme.fontFamily,
          "font-size": lf,
          "font-weight": "700",
          "text-anchor": "middle"
        },
        c.text
      );
      t.style.paintOrder = "stroke fill";
      panelGroup.appendChild(t);
      visibleLabelCount++;
    }
  }

  // Header KPI strip
  panelGroup.appendChild(
    elSvg(
      "text",
      {
        class: "ggbi-od-kpi",
        x: mapX,
        y: panelRect.y + 11,
        fill: theme.textPrimary,
        "font-family": theme.fontFamily,
        "font-size": isCompact ? 8.5 : 10,
        "font-weight": "700"
      },
      `OD Flow (${region.toUpperCase()}) · ${res.arcs.length} corridors · ${res.hubs.length} hubs · Total ${formatRoleValue("y", res.totalFlow, 0)}`
    )
  );

  // Top-right clickable category legend
  if (categories.length > 0 && !isCompact) {
    let lx = mapX + mapW;
    for (let i = categories.length - 1; i >= 0; i--) {
      const cat = categories[i];
      const col = colorForCategory(cat);
      const lbl = truncateLabel(cat, 10);
      const w = Math.max(46, lbl.length * 6 + 18);
      lx -= w;
      const item = elSvg("g");
      item.appendChild(elSvg("line", { x1: lx, y1: panelRect.y + 8, x2: lx + 11, y2: panelRect.y + 8, stroke: col, "stroke-width": 3 }));
      item.appendChild(
        elSvg("text", { x: lx + 15, y: panelRect.y + 11, fill: theme.textPrimary, "font-family": theme.fontFamily, "font-size": 9, "font-weight": "600" }, lbl)
      );
      attachLegendSelection(item, cat, rowByCat.get(cat) ?? [], callbacks);
      panelGroup.appendChild(item);
      lx -= 6;
    }
  }

  return { renderMode: "svg", markCount, visibleLabelCount };
}
