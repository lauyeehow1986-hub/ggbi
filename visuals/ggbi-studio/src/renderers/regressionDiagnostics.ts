import { createLinearScale } from "@ggbi/core";
import type { RepelObstacle } from "@ggbi/repel";
import { computeLmDiagnostics } from "@ggbi/stats";
import { renderRepelLabels, type RepelTextRequest } from "./repelOverlay";
import {
  attachMarkInteractivity,
  buildLinePath,
  buildNumericTicks,
  drawAxesAndGrid,
  elSvg,
  extentOf,
  formatNum,
  safeNum,
  toNumericX,
  truncateLabel
} from "./svgHelpers";
import type { PanelRenderContext, PanelRenderResult } from "./types";

export function renderRegressionDiagnostics<TSelectionId>(
  ctx: PanelRenderContext<TSelectionId>
): PanelRenderResult {
  const { panelGroup, panelRect, rows, spec, theme, highContrast, callbacks } = ctx;

  const valid = rows
    .map((r, i) => {
      const x = toNumericX(r.x);
      const y = typeof r.y === "number" && Number.isFinite(r.y) ? r.y : null;
      if (x === null || y === null) return null;
      return {
        row: r,
        x,
        y,
        label:
          r.label !== null && r.label !== undefined && String(r.label).trim() !== ""
            ? String(r.label).trim()
            : (r.y2 === null || r.y2 === undefined) &&
                r.y2Label !== null &&
                r.y2Label !== undefined &&
                String(r.y2Label).trim() !== ""
              ? String(r.y2Label).trim()
              : `#${i + 1}`
      };
    })
    .filter((d): d is { row: typeof rows[number]; x: number; y: number; label: string } => d !== null);

  const diag = computeLmDiagnostics(valid.map((d) => ({ x: d.x, y: d.y, label: d.label })));
  if (!diag) {
    panelGroup.appendChild(
      elSvg(
        "text",
        {
          x: safeNum(panelRect.x + panelRect.width * 0.5),
          y: safeNum(panelRect.y + panelRect.height * 0.5),
          fill: theme.textSecondary,
          "font-family": theme.fontFamily,
          "font-size": theme.fontSizeLabel,
          "text-anchor": "middle"
        },
        "Bind >= 4 numeric rows: X (Predictor), Y (Outcome), optional Label (Obs)"
      )
    );
    return { renderMode: "svg", markCount: 0, visibleLabelCount: 0 };
  }

  const gapX = 50;
  const gapY = 68;
  const cellW = Math.max(60, (panelRect.width - gapX) * 0.5);
  const cellH = Math.max(46, (panelRect.height - gapY - 22) * 0.5);
  const ptColor = highContrast?.isHighContrast ? highContrast.foreground : "#0072B2";
  const smoothColor = highContrast?.isHighContrast ? (highContrast.hyperlink ?? highContrast.foreground) : "#D55E00";
  const cookColor = "#D55E00";

  const drawSubPanel = (
    gx: number,
    gy: number,
    title: string,
    xTitle: string,
    yTitle: string,
    xs: number[],
    ys: number[],
    extras?: (xScale: ReturnType<typeof createLinearScale>, yScale: ReturnType<typeof createLinearScale>, g: SVGGElement) => void,
    xDecimals = 1,
    yFormat?: string
  ): void => {
    const r = { x: gx, y: gy + 16, width: cellW, height: cellH };
    const xScale = createLinearScale(extentOf(xs, 0.08), [r.x, r.x + r.width]);
    const yScale = createLinearScale(extentOf(ys, 0.12), [r.y + r.height, r.y]);

    panelGroup.appendChild(
      elSvg(
        "text",
        {
          class: "ggbi-lmdiag-title",
          x: safeNum(r.x + r.width * 0.5),
          y: safeNum(gy + 10),
          fill: theme.textPrimary,
          "font-family": theme.fontFamily,
          "font-size": 10.5,
          "font-weight": "700",
          "text-anchor": "middle"
        },
        title
      )
    );

    const g = elSvg("g", { class: "ggbi-lmdiag-panel" });
    drawAxesAndGrid(g, r, theme, {
      xTicks: buildNumericTicks(xScale, r.width, xDecimals),
      yTicks: buildNumericTicks(yScale, r.height, 1, yFormat),
      xTitle,
      yTitle
    });

    if (extras) extras(xScale, yScale, g);

    const labelRequests: RepelTextRequest[] = [];
    const obstacles: RepelObstacle[] = [];

    diag.points.forEach((pt) => {
      const px = xScale.scale(xs[pt.index]);
      const py = yScale.scale(ys[pt.index]);
      obstacles.push({ x: px, y: py, radius: pt.isInfluential ? 5 : 3 });
      const dot = elSvg("circle", {
        class: "ggbi-lmdiag-pt",
        cx: safeNum(px),
        cy: safeNum(py),
        r: pt.isInfluential ? 4 : 3,
        fill: pt.isInfluential ? smoothColor : ptColor,
        "fill-opacity": pt.isInfluential ? 0.95 : 0.72,
        stroke: theme.panelBackground,
        "stroke-width": 0.6
      });
      const srcRow = valid[pt.index].row;
      attachMarkInteractivity(dot, {
        rowIndex: srcRow.rowIndex,
        ariaLabel: `${pt.label}: resid=${formatNum(pt.residual, 2)}, D=${formatNum(pt.cooksD, 3)}`,
        selectionId: srcRow.selectionId,
        tooltip: {
          items: [
            { displayName: "Obs", value: pt.label },
            { displayName: "Fitted", value: formatNum(pt.fitted, 2) },
            { displayName: "Residual", value: formatNum(pt.residual, 2) },
            { displayName: "Std. Resid", value: formatNum(pt.stdResidual, 2) },
            { displayName: "Leverage (h)", value: formatNum(pt.leverage, 3) },
            { displayName: "Cook's D", value: formatNum(pt.cooksD, 3) }
          ],
          selectionId: srcRow.selectionId
        },
        callbacks,
        theme,
        highContrast,
        baseOpacity: 0.9
      });
      g.appendChild(dot);

      if (pt.isInfluential && cellW >= 120) {
        labelRequests.push({
          id: `lmdiag-${title}-${pt.index}`,
          anchorX: px,
          anchorY: py,
          text: truncateLabel(pt.label, cellW >= 260 ? 18 : 12),
          pointRadius: 5,
          priority: pt.cooksD,
          color: smoothColor
        });
      }
    });

    if (labelRequests.length > 0) {
      renderRepelLabels(
        g,
        labelRequests,
        {
          left: r.x + 2,
          top: r.y + 2,
          right: r.x + r.width - 2,
          bottom: r.y + r.height - 2
        },
        {
          ...spec,
          repel: {
            ...spec.repel,
            enabled: true,
            maxOverlaps: 10,
            boxPadding: 4,
            pointPadding: 4
          }
        },
        theme,
        obstacles,
        { fontSize: 8.5 }
      );
    }

    panelGroup.appendChild(g);
  };

  // 1. Residuals vs Fitted
  drawSubPanel(
    panelRect.x,
    panelRect.y,
    "Residuals vs Fitted",
    "Fitted Values",
    "Residuals",
    diag.points.map((p) => p.fitted),
    diag.points.map((p) => p.residual),
    (xs, ys, g) => {
      const zy = ys.scale(0);
      g.appendChild(elSvg("line", { x1: xs.range[0], y1: zy, x2: xs.range[1], y2: zy, stroke: theme.textSecondary, "stroke-dasharray": "4,3", "stroke-width": 1 }));
      g.appendChild(elSvg("path", { d: buildLinePath(diag.residSmooth.map((s) => ({ x: xs.scale(s.x), y: ys.scale(s.y) }))), fill: "none", stroke: smoothColor, "stroke-width": 1.8 }));
    },
    1,
    ctx.columnFormats?.y
  );

  // 2. Normal Q-Q
  const qqXs = diag.points.map((p) => p.theoreticalQ);
  const qqYs = diag.points.map((p) => p.stdResidual);
  drawSubPanel(
    panelRect.x + cellW + gapX,
    panelRect.y,
    "Normal Q-Q",
    "Theoretical Quantiles",
    "Std. Residuals",
    qqXs,
    qqYs,
    (xs, ys, g) => {
      const [lo, hi] = extentOf(qqXs, 0.05);
      g.appendChild(
        elSvg("line", {
          x1: xs.scale(lo),
          y1: ys.scale(diag.qqLineIntercept + diag.qqLineSlope * lo),
          x2: xs.scale(hi),
          y2: ys.scale(diag.qqLineIntercept + diag.qqLineSlope * hi),
          stroke: smoothColor,
          "stroke-dasharray": "5,3",
          "stroke-width": 1.3
        })
      );
    }
  );

  // 3. Scale-Location
  drawSubPanel(
    panelRect.x,
    panelRect.y + cellH + gapY,
    "Scale-Location",
    "Fitted Values",
    "√|Std. Resid|",
    diag.points.map((p) => p.fitted),
    diag.points.map((p) => p.sqrtAbsStdResidual),
    (xs, ys, g) => {
      g.appendChild(elSvg("path", { d: buildLinePath(diag.scaleLocSmooth.map((s) => ({ x: xs.scale(s.x), y: ys.scale(s.y) }))), fill: "none", stroke: smoothColor, "stroke-width": 1.8 }));
    }
  );

  // 4. Residuals vs Leverage + Cook's D = 0.5 / 1.0 contours
  const levXs = diag.points.map((p) => p.leverage);
  const levYs = diag.points.map((p) => p.stdResidual);
  drawSubPanel(
    panelRect.x + cellW + gapX,
    panelRect.y + cellH + gapY,
    "Residuals vs Leverage (Cook's D)",
    "Leverage (h)",
    "Std. Residuals",
    levXs,
    levYs,
    (xs, ys, g) => {
      const zy = ys.scale(0);
      g.appendChild(elSvg("line", { x1: xs.range[0], y1: zy, x2: xs.range[1], y2: zy, stroke: theme.textSecondary, "stroke-dasharray": "4,3", "stroke-width": 1 }));
      const plotContour = (pts: Array<{ h: number; r: number }>, dash: string): void => {
        const filtered = pts.filter((p) => p.h >= xs.domain[0] && p.h <= xs.domain[1] && p.r >= ys.domain[0] && p.r <= ys.domain[1]);
        if (filtered.length >= 2) {
          g.appendChild(elSvg("path", { d: buildLinePath(filtered.map((p) => ({ x: xs.scale(p.h), y: ys.scale(p.r) }))), fill: "none", stroke: cookColor, "stroke-dasharray": dash, "stroke-width": 1 }));
        }
      };
      plotContour(diag.cooksContours.d05Upper, "4,3");
      plotContour(diag.cooksContours.d05Lower, "4,3");
      plotContour(diag.cooksContours.d10Upper, "2,2");
      plotContour(diag.cooksContours.d10Lower, "2,2");
    },
    2
  );

  return { renderMode: "svg", markCount: diag.points.length * 4, visibleLabelCount: diag.topInfluential.length };
}
