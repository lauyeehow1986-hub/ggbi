import { computeTaylorDiagram, type TaylorInputRow } from "@ggbi/mlops";
import { renderRepelLabels, type RepelTextRequest } from "./repelOverlay";
import {
  attachMarkInteractivity,
  elSvg,
  formatNum,
  getHighContrastSeriesColor,
  safeNum,
  toNumericX,
  truncateLabel
} from "./svgHelpers";
import type { PanelRenderContext, PanelRenderResult } from "./types";

const CORR_TICKS = [0.0, 0.2, 0.4, 0.6, 0.7, 0.8, 0.9, 0.95, 0.99, 1.0];

export function renderTaylorDiagram<TSelectionId>(
  ctx: PanelRenderContext<TSelectionId>
): PanelRenderResult {
  const { panelGroup, panelRect, rows, spec, theme, highContrast, callbacks, clipId } = ctx;
  const showNeg = spec.surveyEconV7?.taylorShowNegativeR ?? false;

  const input: TaylorInputRow[] = [];
  for (const r of rows) {
    const xv = toNumericX(r.x);
    const yv = typeof r.y === "number" && Number.isFinite(r.y) ? r.y : null;
    if (xv === null || yv === null) continue;
    const y2 = typeof r.y2 === "number" && Number.isFinite(r.y2) ? r.y2 : null;
    const model =
      r.color !== null && r.color !== undefined
        ? String(r.color)
        : r.label ? String(r.label) : "Model 1";
    input.push({ x: xv, y: yv, y2, model });
  }

  const res = computeTaylorDiagram(input, { showNegativeR: showNeg });
  if (res.models.length === 0) {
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
        "Bind X (Observed or r), Y (Predicted or SD), Color/Label (Model)"
      )
    );
    return { renderMode: "svg", markCount: 0, visibleLabelCount: 0 };
  }

  const useSemi = res.hasNegativeCorrelation;
  const padTop = 20;
  const padBottom = 34;
  const padSide = 28;
  const availW = Math.max(80, panelRect.width - padSide * 2);
  const availH = Math.max(80, panelRect.height - padTop - padBottom);
  const radiusPx = useSemi ? Math.min(availW * 0.48, availH * 0.92) : Math.min(availW * 0.9, availH * 0.9);
  const originX = useSemi
    ? panelRect.x + panelRect.width * 0.5
    : panelRect.x + Math.max(padSide + 8, (panelRect.width - radiusPx) * 0.5);
  const originY = panelRect.y + panelRect.height - padBottom;
  const sdToPx = radiusPx / Math.max(1e-6, res.maxStdDev);

  const toPx = (cx: number, cy: number): { x: number; y: number } => ({
    x: originX + cx * sdToPx,
    y: originY - cy * sdToPx
  });

  // Arc generator helper
  const arcPath = (r: number, semi: boolean): string => {
    const startAngle = 0;
    const endAngle = semi ? Math.PI : Math.PI * 0.5;
    const steps = 60;
    const pts: string[] = [];
    for (let i = 0; i <= steps; i++) {
      const a = startAngle + ((endAngle - startAngle) * i) / steps;
      const px = originX + r * sdToPx * Math.cos(a);
      const py = originY - r * sdToPx * Math.sin(a);
      pts.push(`${i === 0 ? "M" : "L"}${px.toFixed(2)},${py.toFixed(2)}`);
    }
    return pts.join(" ");
  };

  // Outer boundary
  panelGroup.appendChild(
    elSvg("path", {
      d: arcPath(res.maxStdDev, useSemi),
      fill: "none",
      stroke: theme.textPrimary,
      "stroke-width": 1.3
    })
  );
  // Base axes
  panelGroup.appendChild(
    elSvg("line", {
      x1: safeNum(useSemi ? originX - radiusPx : originX),
      y1: safeNum(originY),
      x2: safeNum(originX + radiusPx),
      y2: safeNum(originY),
      stroke: theme.textPrimary,
      "stroke-width": 1.3
    })
  );
  if (!useSemi) {
    panelGroup.appendChild(
      elSvg("line", {
        x1: safeNum(originX),
        y1: safeNum(originY),
        x2: safeNum(originX),
        y2: safeNum(originY - radiusPx),
        stroke: theme.textPrimary,
        "stroke-width": 1.3
      })
    );
  }

  // Radial SD circles (4 rings + reference dashed circle)
  const sdStep = res.maxStdDev / 4;
  for (let i = 1; i <= 3; i++) {
    const rv = sdStep * i;
    panelGroup.appendChild(
      elSvg("path", {
        d: arcPath(rv, useSemi),
        fill: "none",
        stroke: theme.gridMajor,
        "stroke-width": 0.9
      })
    );
    panelGroup.appendChild(
      elSvg(
        "text",
        {
          x: safeNum(originX + rv * sdToPx),
          y: safeNum(originY + 12),
          fill: theme.textSecondary,
          "font-family": theme.fontFamily,
          "font-size": 8.5,
          "text-anchor": "middle"
        },
        formatNum(rv, 2)
      )
    );
  }
  panelGroup.appendChild(
    elSvg("path", {
      d: arcPath(res.refStdDev, useSemi),
      fill: "none",
      stroke: highContrast?.isHighContrast ? highContrast.foreground : "#0072B2",
      "stroke-width": 1.3,
      "stroke-dasharray": "5,3"
    })
  );

  // Centered RMSD dashed contours centered on Reference point (refStdDev, 0)
  const clipped = elSvg("g", { class: "ggbi-taylor-rmsd", "clip-path": `url(#${clipId})` });
  for (let i = 1; i <= 3; i++) {
    const eVal = (res.maxStdDev * 0.25) * i;
    const pts: string[] = [];
    for (let s = 0; s <= 60; s++) {
      const a = (Math.PI * s) / 60;
      const cx = res.refStdDev + eVal * Math.cos(a);
      const cy = eVal * Math.sin(a);
      if (cy < 0) continue;
      if (Math.hypot(cx, cy) > res.maxStdDev) continue;
      const p = toPx(cx, cy);
      pts.push(`${pts.length === 0 ? "M" : "L"}${p.x.toFixed(1)},${p.y.toFixed(1)}`);
    }
    if (pts.length >= 2) {
      clipped.appendChild(
        elSvg("path", {
          d: pts.join(" "),
          fill: "none",
          stroke: "#009E73",
          "stroke-opacity": 0.45,
          "stroke-width": 1,
          "stroke-dasharray": "3,3"
        })
      );
    }
  }
  panelGroup.appendChild(clipped);

  // Azimuthal correlation rays
  const corrList = useSemi ? [-0.9, -0.7, -0.4, 0, 0.4, 0.7, 0.9, 0.99] : CORR_TICKS;
  corrList.forEach((rv) => {
    const angle = Math.acos(Math.max(-1, Math.min(1, rv)));
    const ex = originX + radiusPx * Math.cos(angle);
    const ey = originY - radiusPx * Math.sin(angle);
    panelGroup.appendChild(
      elSvg("line", {
        x1: safeNum(originX),
        y1: safeNum(originY),
        x2: safeNum(ex),
        y2: safeNum(ey),
        stroke: theme.gridMajor,
        "stroke-width": 0.7,
        "stroke-dasharray": "2,3"
      })
    );
    const lx = originX + (radiusPx + 13) * Math.cos(angle);
    const ly = originY - (radiusPx + 13) * Math.sin(angle);
    panelGroup.appendChild(
      elSvg(
        "text",
        {
          x: safeNum(lx),
          y: safeNum(ly + 3),
          fill: theme.textSecondary,
          "font-family": theme.fontFamily,
          "font-size": 8.5,
          "text-anchor": "middle"
        },
        String(rv)
      )
    );
  });

  // Reference star marker on x-axis
  const refPt = toPx(res.refStdDev, 0);
  panelGroup.appendChild(
    elSvg(
      "text",
      {
        class: "ggbi-taylor-ref",
        x: safeNum(refPt.x),
        y: safeNum(refPt.y + 5),
        fill: "#0072B2",
        "font-family": theme.fontFamily,
        "font-size": 16,
        "text-anchor": "middle"
      },
      "★"
    )
  );
  panelGroup.appendChild(
    elSvg(
      "text",
      {
        x: safeNum(originX + radiusPx * 0.5),
        y: safeNum(originY + 29),
        fill: theme.textPrimary,
        "font-family": theme.fontFamily,
        "font-size": 9.5,
        "font-weight": "600",
        "text-anchor": "middle"
      },
      "Standard Deviation"
    )
  );

  // Model markers + ggrepel-ts labels
  const labelRequests: RepelTextRequest[] = [];
  const obstacles = [{ x: refPt.x, y: refPt.y, radius: 10 }];

  res.models.forEach((m, idx) => {
    const p = toPx(m.coordX, m.coordY);
    const color = highContrast?.isHighContrast
      ? highContrast.foreground
      : getHighContrastSeriesColor(spec.palette, idx, res.models.length, theme.isDark);
    const dot = elSvg("circle", {
      class: "ggbi-taylor-pt",
      cx: safeNum(p.x),
      cy: safeNum(p.y),
      r: 5.5,
      fill: color,
      stroke: theme.panelBackground,
      "stroke-width": 1.3
    });
    const matchRow = rows.find((r) => String(r.color ?? r.label ?? "").trim() === m.model);
    attachMarkInteractivity(dot, {
      rowIndex: matchRow?.rowIndex ?? idx,
      ariaLabel: `${m.model}: r=${formatNum(m.correlation, 3)}, SD=${formatNum(m.stdDev, 2)}, Skill=${formatNum(m.skillScore, 3)}`,
      selectionId: matchRow?.selectionId ?? rows[0].selectionId,
      tooltip: {
        items: [
          { displayName: "Model", value: m.model },
          { displayName: "Correlation (r)", value: formatNum(m.correlation, 3) },
          { displayName: "Std Dev (σ)", value: formatNum(m.stdDev, 3) },
          { displayName: "Ref SD", value: formatNum(m.refStdDev, 3) },
          { displayName: "Centered RMSD", value: formatNum(m.crmsd, 3) },
          { displayName: "Taylor Skill", value: formatNum(m.skillScore, 3) }
        ],
        selectionId: matchRow?.selectionId ?? rows[0].selectionId
      },
      callbacks,
      theme,
      highContrast,
      baseOpacity: 0.96
    });
    panelGroup.appendChild(dot);
    obstacles.push({ x: p.x, y: p.y, radius: 7 });

    const txt = truncateLabel(m.model, 16);
    labelRequests.push({
      id: `taylor-${idx}`,
      anchorX: p.x,
      anchorY: p.y,
      text: txt,
      pointRadius: 6,
      priority: m.skillScore,
      color: theme.textPrimary
    });
  });

  const visibleLabelCount = renderRepelLabels(
    panelGroup,
    labelRequests,
    {
      left: panelRect.x,
      top: panelRect.y,
      right: panelRect.x + panelRect.width,
      bottom: panelRect.y + panelRect.height
    },
    spec,
    theme,
    obstacles,
    { fontSize: 9.5 }
  );

  return { renderMode: "svg", markCount: res.models.length, visibleLabelCount };
}
