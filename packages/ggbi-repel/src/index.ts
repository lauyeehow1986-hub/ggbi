/**
 * @ggbi/repel — CSP-safe, zero-dependency TypeScript port of ggrepel's
 * force-directed non-overlapping text label placement solver.
 */

export { mulberry32 } from "./prng.js";
export { SpatialHashGrid } from "./spatialGrid.js";
export {
  boxesOverlap,
  buildLeaderPath,
  clamp,
  clipRayToBox,
  type LeaderPath,
  type RepelSegment
} from "./geometry.js";
export {
  solveRepelLabels,
  solveRepelWithMetrics,
  type LabelNodeInput,
  type PlacedLabel,
  type RepelObstacle,
  type RepelPanelBounds,
  type RepelParams,
  type RepelSolveMetrics
} from "./solver.js";
