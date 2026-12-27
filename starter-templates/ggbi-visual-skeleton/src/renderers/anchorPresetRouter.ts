import { select } from "d3-selection";
import { scaleLinear } from "d3-scale";
import { axisBottom, axisLeft } from "d3-axis";
import { line } from "d3-shape";
import { renderScatterRepel, RenderContext } from "./scatterRepelRenderer";
import { computeXmRChart } from "../spc/spcEngine";
import { computeFastDeLongRoc } from "../clinical/clinicalStats";

/**
 * Phase 5.1 Vertical Slice Router:
 *  - Full live rendering for Anchor Presets (scatter_repel, spc_control_suite, roc_delong)
 *  - Clean typed dispatch ready for Antigravity Neon High to plug in Presets 2-26 renderers
 */
export function renderGgbiPreset(ctx: RenderContext): void {
  const { spec } = ctx;

  if (spec.preset === "scatter_repel") {
    renderScatterRepel(ctx);
    return;
  }

  if (spec.preset === "spc_control_suite") {
    renderSpcXmRAnchor(ctx);
    return;
  }

  if (spec.preset === "roc_delong") {
    renderRocDeLongAnchor(ctx);
    return;
  }

  // Default fallback renders scatter_repel cleanly while displaying preset status badge
  renderScatterRepel(ctx);
}

function renderSpcXmRAnchor(ctx: RenderContext): void {
  const { container, width, height, dataset, host } = ctx;
  const hc = host.colorPalette.isHighContrast;
  const fg = hc ? host.colorPalette.foreground.value : "#1E293B";
  const bg = hc ? host.colorPalette.background.value : "#FFFFFF";

  const vals = dataset.rows.map((r) => r.y).filter((v): v is number => typeof v === "number" && Number.isFinite(v));
  const root = select(container);
  root.selectAll("*").remove();

  const shell = root.append("div").classed("ggbi-canvas-shell", true).style("width", `${width}px`).style("height", `${height}px`).style("background-color", bg).style("color", fg);
  if (vals.length < 3) {
    shell.append("div").classed("ggbi-empty-state", true).text("Bind >= 3 numeric Y values (ordered by X) to render SPC XmR with 8 Nelson Rules.");
    return;
  }

  const spc = computeXmRChart(vals, "neutral");
  const violationSet = new Set(spc.nelsonViolations.map((v) => v.index));

  const m = { top: 32, right: 64, bottom: 40, left: 54 };
  const pw = Math.max(80, width - m.left - m.right);
  const ph = Math.max(60, height - m.top - m.bottom);

  const minY = Math.min(spc.lcl, ...vals);
  const maxY = Math.max(spc.ucl, ...vals);
  const pad = (maxY - minY || 1) * 0.1;

  const xScale = scaleLinear().domain([0, vals.length - 1]).range([0, pw]);
  const yScale = scaleLinear().domain([minY - pad, maxY + pad]).range([ph, 0]).nice();

  const svg = shell.append("svg").classed("ggbi-svg", true).attr("width", width).attr("height", height).attr("data-ggbi-rendered", "true");
  const g = svg.append("g").attr("transform", `translate(${m.left},${m.top})`);

  g.append("text").attr("x", 0).attr("y", -12).attr("fill", fg).attr("font-size", "12px").attr("font-weight", "600")
    .text(`SPC XmR | CL=${spc.cl.toFixed(2)} | UCL=${spc.ucl.toFixed(2)} | LCL=${spc.lcl.toFixed(2)} | Nelson Signals=${spc.nelsonViolations.length}`);

  g.append("g").attr("transform", `translate(0,${ph})`).call(axisBottom(xScale).ticks(6)).selectAll("text").attr("fill", fg);
  g.append("g").call(axisLeft(yScale).ticks(5)).selectAll("text").attr("fill", fg);

  for (const [lbl, val, dash] of [["UCL", spc.ucl, "4,3"], ["CL", spc.cl, ""], ["LCL", spc.lcl, "4,3"]] as const) {
    g.append("line").attr("x1", 0).attr("x2", pw).attr("y1", yScale(val)).attr("y2", yScale(val))
      .attr("stroke", lbl === "CL" ? "#0F766E" : "#B91C1C").attr("stroke-dasharray", dash).attr("stroke-width", 1.25);
    g.append("text").attr("x", pw + 6).attr("y", yScale(val) + 4).attr("fill", fg).attr("font-size", "10px").text(`${lbl} ${val.toFixed(2)}`);
  }

  const pathGen = line<number>().x((_, i) => xScale(i)).y((d) => yScale(d));
  g.append("path").datum(vals).attr("fill", "none").attr("stroke", hc ? fg : "#1D4ED8").attr("stroke-width", 1.6).attr("d", pathGen);

  // Dual-encoded markers (circle = common cause, rotated square/diamond = Nelson violation)
  vals.forEach((v, idx) => {
    const isViol = violationSet.has(idx);
    const cx = xScale(idx);
    const cy = yScale(v);
    if (isViol) {
      g.append("rect")
        .attr("x", cx - 4.5).attr("y", cy - 4.5).attr("width", 9).attr("height", 9)
        .attr("transform", `rotate(45,${cx},${cy})`)
        .attr("fill", hc ? fg : "#EA580C").attr("stroke", bg).attr("stroke-width", 1);
    } else {
      g.append("circle").attr("cx", cx).attr("cy", cy).attr("r", 3.5).attr("fill", hc ? fg : "#1D4ED8");
    }
  });
}

function renderRocDeLongAnchor(ctx: RenderContext): void {
  const { container, width, height, dataset, host } = ctx;
  const hc = host.colorPalette.isHighContrast;
  const fg = hc ? host.colorPalette.foreground.value : "#1E293B";
  const bg = hc ? host.colorPalette.background.value : "#FFFFFF";

  const pairs = dataset.rows.filter(
    (r) => typeof r.y === "number" && (r.y2 === 0 || r.y2 === 1)
  );
  const root = select(container);
  root.selectAll("*").remove();

  const shell = root.append("div").classed("ggbi-canvas-shell", true).style("width", `${width}px`).style("height", `${height}px`).style("background-color", bg).style("color", fg);
  const pos = pairs.filter((p) => p.y2 === 1);
  const neg = pairs.filter((p) => p.y2 === 0);
  if (pos.length < 2 || neg.length < 2) {
    shell.append("div").classed("ggbi-empty-state", true).text("Bind Model Score to Y and Binary Outcome (0/1) to Y2 (>=2 cases & >=2 controls) for Fast DeLong ROC.");
    return;
  }

  const roc = computeFastDeLongRoc(pairs.map((p) => p.y2 as 0 | 1), pairs.map((p) => p.y as number)).modelA;
  const m = { top: 32, right: 24, bottom: 44, left: 52 };
  const size = Math.max(80, Math.min(width - m.left - m.right, height - m.top - m.bottom));
  const xScale = scaleLinear().domain([0, 1]).range([0, size]);
  const yScale = scaleLinear().domain([0, 1]).range([size, 0]);

  const svg = shell.append("svg").classed("ggbi-svg", true).attr("width", width).attr("height", height).attr("data-ggbi-rendered", "true");
  const g = svg.append("g").attr("transform", `translate(${m.left},${m.top})`);

  g.append("text").attr("x", 0).attr("y", -12).attr("fill", fg).attr("font-size", "12px").attr("font-weight", "600")
    .text(`Fast DeLong ROC | AUC=${roc.auc.toFixed(3)} (95% CI ${roc.ciLower95.toFixed(3)}-${roc.ciUpper95.toFixed(3)}) | Youden J=${roc.youdenOptimal.youdenJ.toFixed(3)}`);

  g.append("g").attr("transform", `translate(0,${size})`).call(axisBottom(xScale).ticks(5)).selectAll("text").attr("fill", fg);
  g.append("g").call(axisLeft(yScale).ticks(5)).selectAll("text").attr("fill", fg);
  g.append("line").attr("x1", 0).attr("y1", size).attr("x2", size).attr("y2", 0).attr("stroke", "#94A3B8").attr("stroke-dasharray", "4,4");

  const thresholds = Array.from(new Set(pairs.map((p) => p.y as number))).sort((a, b) => b - a);
  const pts: Array<[number, number]> = [[0, 0]];
  for (const t of thresholds) {
    const tpr = pos.filter((p) => (p.y as number) >= t).length / pos.length;
    const fpr = neg.filter((p) => (p.y as number) >= t).length / neg.length;
    pts.push([fpr, tpr]);
  }
  pts.push([1, 1]);

  const rocLine = line<[number, number]>().x((d) => xScale(d[0])).y((d) => yScale(d[1]));
  g.append("path").datum(pts).attr("fill", "none").attr("stroke", hc ? fg : "#0072B5").attr("stroke-width", 2).attr("d", rocLine);

  const yx = xScale(1 - roc.youdenOptimal.specificity);
  const yy = yScale(roc.youdenOptimal.sensitivity);
  g.append("circle").attr("cx", yx).attr("cy", yy).attr("r", 5).attr("fill", "#E64B35").attr("stroke", bg);
  g.append("text").attr("x", Math.min(size - 90, yx + 8)).attr("y", Math.max(14, yy - 6)).attr("fill", fg).attr("font-size", "11px")
    .text(`Thr=${roc.youdenOptimal.threshold.toFixed(2)}`);
}
