import type { GGSpec, GGThemeTokens } from "@ggbi/core";
import {
  solveRepelWithMetrics,
  type LabelNodeInput,
  type RepelObstacle,
  type RepelPanelBounds
} from "@ggbi/repel";
import { elSvg, estimateTextWidth, safeNum, truncateLabel } from "./svgHelpers";

export interface RepelTextRequest {
  id: string;
  text: string;
  anchorX: number;
  anchorY: number;
  pointRadius?: number;
  priority?: number;
  color?: string;
  nudgeX?: number;
  nudgeY?: number;
}

export interface RenderRepelOptions {
  direction?: "both" | "x" | "y";
  segmentCurvature?: number;
  fontSize?: number;
  maxLabels?: number;
  maxChars?: number;
}

export function renderRepelLabels(
  parent: SVGGElement,
  requests: ReadonlyArray<RepelTextRequest>,
  bounds: RepelPanelBounds,
  spec: GGSpec,
  theme: GGThemeTokens,
  extraObstacles: RepelObstacle[] = [],
  options: RenderRepelOptions = {}
): number {
  if (!spec.repel.enabled || requests.length === 0) {
    return 0;
  }
  const panelW = bounds.right - bounds.left;
  const panelH = bounds.bottom - bounds.top;
  if (panelW < 24 || panelH < 20) {
    return 0;
  }

  const fontSize = options.fontSize ?? (panelW < 260 ? Math.max(8, theme.fontSizeLabel - 1.5) : theme.fontSizeLabel);
  const maxChars = options.maxChars ?? (panelW < 260 ? 12 : 24);
  const maxLabels = options.maxLabels ?? 180;

  // Prioritize highest-priority labels first if capped
  const filtered = requests
    .filter((r) => r.text.trim() !== "" && Number.isFinite(r.anchorX) && Number.isFinite(r.anchorY))
    .slice()
    .sort((a, b) => (b.priority ?? 1) - (a.priority ?? 1))
    .slice(0, maxLabels);

  if (filtered.length === 0) {
    return 0;
  }

  const requestById = new Map<string, { req: RepelTextRequest; display: string }>();
  const nodes: LabelNodeInput[] = filtered.map((req) => {
    const display = truncateLabel(req.text.trim(), maxChars);
    requestById.set(req.id, { req, display });
    return {
      id: req.id,
      anchorX: req.anchorX,
      anchorY: req.anchorY,
      width: estimateTextWidth(display, fontSize),
      height: fontSize + 4,
      pointRadius: req.pointRadius ?? 4,
      priority: req.priority ?? 1,
      nudgeX: req.nudgeX,
      nudgeY: req.nudgeY
    };
  });

  const metrics = solveRepelWithMetrics(
    nodes,
    bounds,
    {
      boxPadding: spec.repel.boxPadding,
      pointPadding: spec.repel.pointPadding,
      force: spec.repel.force,
      forcePull: spec.repel.forcePull,
      maxIter: spec.repel.maxIter,
      maxTimeMs: spec.repel.maxTimeMs,
      maxOverlaps: spec.repel.maxOverlaps,
      minSegmentLength: spec.repel.minSegmentLength,
      direction: options.direction ?? spec.repel.direction,
      seed: spec.repel.seed,
      segmentCurvature: options.segmentCurvature
    },
    extraObstacles
  );

  const labelGroup = elSvg("g", { class: "ggbi-repel-labels" });
  const leaders = elSvg("g", { class: "ggbi-repel-leaders" });
  const texts = elSvg("g", { class: "ggbi-repel-texts" });

  for (const placed of metrics.labels) {
    if (!placed.visible || !Number.isFinite(placed.x) || !Number.isFinite(placed.y)) {
      continue;
    }
    const entry = requestById.get(placed.id);
    if (!entry) {
      continue;
    }
    const strokeColor = theme.textMuted;
    if (placed.curvedPath) {
      leaders.appendChild(
        elSvg("path", {
          class: "ggbi-leader-line",
          d: placed.curvedPath,
          fill: "none",
          stroke: strokeColor,
          "stroke-width": 0.9,
          opacity: 0.78
        })
      );
    } else if (placed.segment) {
      leaders.appendChild(
        elSvg("line", {
          class: "ggbi-leader-line",
          x1: safeNum(placed.segment.x1),
          y1: safeNum(placed.segment.y1),
          x2: safeNum(placed.segment.x2),
          y2: safeNum(placed.segment.y2),
          stroke: strokeColor,
          "stroke-width": 0.9,
          opacity: 0.78
        })
      );
    }

    const txt = elSvg(
      "text",
      {
        class: "ggbi-repel-text",
        x: safeNum(placed.x),
        y: safeNum(placed.y + fontSize * 0.34),
        fill: entry.req.color ?? theme.textPrimary,
        "font-family": theme.fontFamily,
        "font-size": fontSize,
        "font-weight": "500",
        "text-anchor": "middle",
        stroke: theme.panelBackground,
        "stroke-width": 3,
        "stroke-linejoin": "round"
      },
      entry.display
    );
    txt.style.paintOrder = "stroke fill";
    texts.appendChild(txt);
  }

  labelGroup.appendChild(leaders);
  labelGroup.appendChild(texts);
  parent.appendChild(labelGroup);
  return metrics.visibleLabels;
}
