import powerbi from "powerbi-visuals-api";
import { select, Selection } from "d3-selection";
import { scaleLinear, scaleSqrt } from "d3-scale";
import { extent } from "d3-array";
import { axisBottom, axisLeft } from "d3-axis";
import IVisualHost = powerbi.extensibility.visual.IVisualHost;
import ISelectionManager = powerbi.extensibility.ISelectionManager;
import ISelectionId = powerbi.visuals.ISelectionId;
import VisualTooltipDataItem = powerbi.extensibility.VisualTooltipDataItem;
import { GGSpec } from "../core/grammarTypes";
import { MappedDataset } from "../dataMapper";
import { solveRepelLabels, LabelNodeInput } from "../core/repelEngine";
import { resolveColorScale } from "./palettes";

export interface RenderContext {
  container: HTMLElement;
  width: number;
  height: number;
  dataset: MappedDataset;
  spec: GGSpec;
  host: IVisualHost;
  selectionManager: ISelectionManager;
  selectedIds: ISelectionId[];
}

const HYBRID_CANVAS_THRESHOLD = 3000;

function estimateTextWidthPx(text: string, fontSizePx = 11): number {
  return Math.max(16, text.length * fontSizePx * 0.58 + 6);
}

function isRowSelected(id: ISelectionId, selected: ISelectionId[]): boolean {
  if (!selected.length) return true;
  return selected.some((s) => s.equals(id));
}

/**
 * Live Certified Scatter / Volcano Renderer with:
 *  - CSP-safe ggrepel-ts non-overlapping labels + clipped leader segments
 *  - Hybrid Retina Canvas2D mark layer above 3,000 rows (SVG below 3,000)
 *  - Native Power BI ISelectionManager cross-filtering, contextmenu & ITooltipService
 *  - Windows High Contrast & WCAG 2.2 AA keyboard navigation
 */
export function renderScatterRepel(ctx: RenderContext): void {
  const { container, width, height, dataset, spec, host, selectionManager, selectedIds } = ctx;
  const hc = host.colorPalette.isHighContrast;
  const fg = hc ? host.colorPalette.foreground.value : spec.theme === "dark" ? "#F1F5F9" : "#1E293B";
  const bg = hc ? host.colorPalette.background.value : spec.theme === "dark" ? "#0F172A" : "#FFFFFF";
  const gridColor = hc ? host.colorPalette.foreground.value : spec.theme === "dark" ? "#334155" : "#E2E8F0";

  const valid = dataset.rows.filter(
    (r) => typeof r.x === "number" && Number.isFinite(r.x) && typeof r.y === "number" && Number.isFinite(r.y)
  );

  const root = select(container);
  root.selectAll("*").remove();

  const wrapper = root
    .append("div")
    .classed("ggbi-canvas-shell", true)
    .style("width", `${width}px`)
    .style("height", `${height}px`)
    .style("background-color", bg)
    .style("color", fg);

  if (valid.length === 0) {
    wrapper
      .append("div")
      .classed("ggbi-empty-state", true)
      .text("Bind numeric X and Y fields (plus optional Repel Label & Color) to render ggBI Scatter + ggrepel-ts.");
    return;
  }

  const margin = { top: 24, right: 24, bottom: 44, left: 56 };
  const plotW = Math.max(80, width - margin.left - margin.right);
  const plotH = Math.max(60, height - margin.top - margin.bottom);

  const xVals = valid.map((r) => (spec.coordFlip ? (r.y as number) : (r.x as number)));
  const yVals = valid.map((r) => (spec.coordFlip ? (r.x as number) : (r.y as number)));
  const [xMin, xMax] = extent(xVals) as [number, number];
  const [yMin, yMax] = extent(yVals) as [number, number];
  const xPad = xMax === xMin ? 1 : (xMax - xMin) * 0.06;
  const yPad = yMax === yMin ? 1 : (yMax - yMin) * 0.06;

  const xScale = scaleLinear().domain([xMin - xPad, xMax + xPad]).range([0, plotW]).nice();
  const yScale = scaleLinear().domain([yMin - yPad, yMax + yPad]).range([plotH, 0]).nice();

  const sizeVals = valid.map((r) => r.size).filter((v): v is number => typeof v === "number" && Number.isFinite(v));
  const [sMin, sMax] = sizeVals.length >= 2 ? (extent(sizeVals) as [number, number]) : [1, 1];
  const rScale = scaleSqrt().domain([sMin, sMax === sMin ? sMin + 1 : sMax]).range([3.5, 11]);

  const groups = Array.from(new Set(valid.map((r) => String(r.color ?? "All"))));
  const colorOf = resolveColorScale(spec.palette, groups, hc, fg);

  // Hybrid Retina Canvas2D layer for > 3,000 marks
  const useCanvas = valid.length > HYBRID_CANVAS_THRESHOLD;
  if (useCanvas) {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const canvasEl = document.createElement("canvas");
    canvasEl.className = "ggbi-hybrid-canvas";
    canvasEl.width = Math.floor(width * dpr);
    canvasEl.height = Math.floor(height * dpr);
    canvasEl.style.width = `${width}px`;
    canvasEl.style.height = `${height}px`;
    wrapper.node()?.appendChild(canvasEl);

    const c2d = canvasEl.getContext("2d");
    if (c2d) {
      c2d.scale(dpr, dpr);
      c2d.translate(margin.left, margin.top);
      for (const row of valid) {
        const px = xScale(spec.coordFlip ? (row.y as number) : (row.x as number));
        const py = yScale(spec.coordFlip ? (row.x as number) : (row.y as number));
        const rad = row.size !== null && row.size !== undefined ? rScale(row.size) : 3.5;
        const selected = isRowSelected(row.selectionId, selectedIds);
        c2d.globalAlpha = selected ? 0.85 : 0.22;
        c2d.fillStyle = colorOf(String(row.color ?? "All"));
        c2d.beginPath();
        c2d.arc(px, py, rad, 0, Math.PI * 2);
        c2d.fill();
      }
      c2d.globalAlpha = 1;
    }
  }

  const svg: Selection<SVGSVGElement, unknown, null, undefined> = wrapper
    .append("svg")
    .classed("ggbi-svg", true)
    .attr("width", width)
    .attr("height", height)
    .attr("role", "img")
    .attr("aria-label", `ggBI Scatter plot with ${valid.length} points`)
    .attr("data-ggbi-rendered", "true");

  svg.on("click", () => {
    void selectionManager.clear();
  });
  svg.on("contextmenu", (event: MouseEvent) => {
    event.preventDefault();
    void selectionManager.showContextMenu({}, { x: event.clientX, y: event.clientY });
  });

  const panel = svg.append("g").attr("transform", `translate(${margin.left},${margin.top})`);

  // Gridlines (subtle ggplot theme_minimal)
  if (spec.theme !== "classic" && spec.theme !== "tufte") {
    panel
      .append("g")
      .classed("ggbi-grid", true)
      .selectAll("line")
      .data(yScale.ticks(5))
      .join("line")
      .attr("x1", 0)
      .attr("x2", plotW)
      .attr("y1", (d) => yScale(d))
      .attr("y2", (d) => yScale(d))
      .attr("stroke", gridColor)
      .attr("stroke-dasharray", "2,2")
      .attr("stroke-opacity", 0.65);
  }

  // Axes
  const xAxisG = panel.append("g").attr("transform", `translate(0,${plotH})`).call(axisBottom(xScale).ticks(6));
  const yAxisG = panel.append("g").call(axisLeft(yScale).ticks(5));
  xAxisG.selectAll("text").attr("fill", fg);
  yAxisG.selectAll("text").attr("fill", fg);
  xAxisG.selectAll("path,line").attr("stroke", fg);
  yAxisG.selectAll("path,line").attr("stroke", fg);

  panel
    .append("text")
    .classed("ggbi-axis-title", true)
    .attr("x", plotW / 2)
    .attr("y", plotH + 34)
    .attr("text-anchor", "middle")
    .attr("fill", fg)
    .text(spec.coordFlip ? dataset.yDisplayName : dataset.xDisplayName);

  panel
    .append("text")
    .classed("ggbi-axis-title", true)
    .attr("transform", "rotate(-90)")
    .attr("x", -plotH / 2)
    .attr("y", -42)
    .attr("text-anchor", "middle")
    .attr("fill", fg)
    .text(spec.coordFlip ? dataset.xDisplayName : dataset.yDisplayName);

  // SVG Marks (interactive below threshold)
  if (!useCanvas) {
    const marks = panel
      .append("g")
      .classed("ggbi-marks", true)
      .selectAll("circle")
      .data(valid)
      .join("circle")
      .attr("cx", (d) => xScale(spec.coordFlip ? (d.y as number) : (d.x as number)))
      .attr("cy", (d) => yScale(spec.coordFlip ? (d.x as number) : (d.y as number)))
      .attr("r", (d) => (d.size !== null && d.size !== undefined ? rScale(d.size) : 4.5))
      .attr("fill", (d) => colorOf(String(d.color ?? "All")))
      .attr("fill-opacity", (d) => (isRowSelected(d.selectionId, selectedIds) ? 0.88 : 0.22))
      .attr("stroke", hc ? fg : bg)
      .attr("stroke-width", 1)
      .attr("tabindex", 0)
      .attr("role", "graphics-symbol")
      .attr("aria-label", (d) => `${d.label ?? "Point"}: ${dataset.xDisplayName}=${d.x}, ${dataset.yDisplayName}=${d.y}`);

    const buildTooltip = (d: (typeof valid)[number]): VisualTooltipDataItem[] => {
      const items: VisualTooltipDataItem[] = [];
      if (d.label) items.push({ displayName: dataset.labelDisplayName, value: d.label });
      items.push({ displayName: dataset.xDisplayName, value: String(d.x) });
      items.push({ displayName: dataset.yDisplayName, value: String(d.y) });
      if (d.color !== null && d.color !== undefined) {
        items.push({ displayName: dataset.colorDisplayName, value: String(d.color) });
      }
      for (const extra of d.tooltipExtras) items.push(extra);
      return items;
    };

    marks
      .on("click", (event: MouseEvent, d) => {
        event.stopPropagation();
        const isMulti = event.ctrlKey || event.metaKey;
        void selectionManager.select(d.selectionId, isMulti);
      })
      .on("keydown", (event: KeyboardEvent, d) => {
        if (event.key === "Enter" || event.key === " ") {
          event.preventDefault();
          void selectionManager.select(d.selectionId, event.ctrlKey || event.metaKey);
        } else if (event.key === "Escape") {
          host.tooltipService.hide({ immediately: true, isTouchEvent: false });
        }
      })
      .on("contextmenu", (event: MouseEvent, d) => {
        event.preventDefault();
        event.stopPropagation();
        void selectionManager.showContextMenu(d.selectionId, { x: event.clientX, y: event.clientY });
      })
      .on("pointerenter", (event: PointerEvent, d) => {
        host.tooltipService.show({
          coordinates: [event.clientX, event.clientY],
          isTouchEvent: false,
          dataItems: buildTooltip(d),
          identities: [d.selectionId]
        });
      })
      .on("pointermove", (event: PointerEvent, d) => {
        host.tooltipService.move({
          coordinates: [event.clientX, event.clientY],
          isTouchEvent: false,
          dataItems: buildTooltip(d),
          identities: [d.selectionId]
        });
      })
      .on("pointerleave", () => {
        host.tooltipService.hide({ immediately: true, isTouchEvent: false });
      });
  }

  // ggrepel-ts Non-Overlapping Label Layer
  if (spec.repel.enabled) {
    const labeledRows = valid.filter((r) => Boolean(r.label)).slice(0, 300);
    if (labeledRows.length > 0) {
      const nodes: LabelNodeInput[] = labeledRows.map((row) => {
        const text = row.label as string;
        return {
          id: String(row.rowIndex),
          anchorX: xScale(spec.coordFlip ? (row.y as number) : (row.x as number)),
          anchorY: yScale(spec.coordFlip ? (row.x as number) : (row.y as number)),
          width: estimateTextWidthPx(text, 11),
          height: 14,
          pointRadius: row.size !== null && row.size !== undefined ? rScale(row.size) : 4.5,
          priority: row.labelPriority ?? 0
        };
      });

      const placed = solveRepelLabels(
        nodes,
        { left: 0, top: 0, right: plotW, bottom: plotH },
        {
          boxPadding: spec.repel.boxPadding,
          pointPadding: spec.repel.pointPadding,
          force: spec.repel.force,
          forcePull: spec.repel.forcePull,
          maxIter: spec.repel.maxIter,
          maxTimeMs: spec.repel.maxTimeMs,
          maxOverlaps: spec.repel.maxOverlaps,
          minSegmentLength: spec.repel.minSegmentLength,
          direction: spec.repel.direction,
          seed: spec.repel.seed
        }
      );

      const rowById = new Map(labeledRows.map((r) => [String(r.rowIndex), r]));
      const visiblePlaced = placed.filter((p) => p.visible);

      panel
        .append("g")
        .classed("ggbi-repel-segments", true)
        .selectAll("line")
        .data(visiblePlaced.filter((p) => p.segment !== null))
        .join("line")
        .attr("x1", (d) => d.segment!.x1)
        .attr("y1", (d) => d.segment!.y1)
        .attr("x2", (d) => d.segment!.x2)
        .attr("y2", (d) => d.segment!.y2)
        .attr("stroke", fg)
        .attr("stroke-opacity", 0.55)
        .attr("stroke-width", 1);

      panel
        .append("g")
        .classed("ggbi-repel-labels", true)
        .selectAll("text")
        .data(visiblePlaced)
        .join("text")
        .attr("x", (d) => d.x)
        .attr("y", (d) => d.y + 4)
        .attr("text-anchor", "middle")
        .attr("fill", fg)
        .attr("font-size", "11px")
        .text((d) => rowById.get(d.id)?.label ?? "");
    }
  }

  // Optional WCAG 2.2 AA Accessible Data Table
  if (spec.showAccessibleTable) {
    const tblWrap = wrapper.append("div").classed("ggbi-a11y-table-wrap", true);
    const tbl = tblWrap.append("table").classed("ggbi-a11y-table", true);
    const thead = tbl.append("thead").append("tr");
    for (const h of [dataset.labelDisplayName, dataset.xDisplayName, dataset.yDisplayName, dataset.colorDisplayName]) {
      thead.append("th").text(h);
    }
    const tbody = tbl.append("tbody");
    for (const row of valid.slice(0, 100)) {
      const tr = tbody.append("tr");
      tr.append("td").text(row.label ?? `#${row.rowIndex + 1}`);
      tr.append("td").text(String(row.x));
      tr.append("td").text(String(row.y));
      tr.append("td").text(String(row.color ?? "All"));
    }
  }
}
