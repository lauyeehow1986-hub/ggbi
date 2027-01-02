export const NETWORK_MODULE_VERSION = "0.1.0";

export {
  computeNetworkGraph,
  type NetworkEdge,
  type NetworkEdgeInput,
  type NetworkGraphOptions,
  type NetworkGraphResult,
  type NetworkLayout,
  type NetworkNode
} from "./networkGraph.js";

export {
  computeCausalDag,
  type CausalDagEdge,
  type CausalDagEdgeInput,
  type CausalDagNode,
  type CausalDagOptions,
  type CausalDagResult,
  type CausalNodeRole
} from "./causalDag.js";

export {
  computeMarimekko,
  type MarimekkoColumn,
  type MarimekkoOptions,
  type MarimekkoRecord,
  type MarimekkoResult,
  type MarimekkoSegment
} from "./marimekko.js";

export {
  computeAcfPacf,
  computeStlDecomposition,
  type AcfPacfResult,
  type StlComponentPoint,
  type StlOptions,
  type StlPointInput,
  type StlResult
} from "./stlAcf.js";

export {
  computeCohortRetention,
  type AverageRetentionPoint,
  type CohortCell,
  type CohortRetentionRecord,
  type CohortRetentionResult,
  type CohortRow
} from "./cohortRetention.js";

export {
  ASEAN_10_HEX,
  EU_27_HEX,
  SG_AREAS_HEX,
  UK_REGIONS_HEX,
  US_STATES_HEX,
  WORLD_ISO_HEX,
  WORLD_REGIONS_HEX,
  computeHexCartogram,
  type HexCartogramOptions,
  type HexCartogramRecord,
  type HexCartogramResult,
  type HexCartogramTile,
  type HexGridTile,
  type HexPreset,
  type HexVertex
} from "./hexCartogram.js";

export {
  computeCalendarHeatmap,
  computeHorizonChart,
  computePopulationPyramid,
  type CalendarHeatmapCell,
  type CalendarHeatmapInput,
  type CalendarHeatmapResult,
  type CalendarYearSummary,
  type HorizonBand,
  type HorizonChartOptions,
  type HorizonChartResult,
  type HorizonRowInput,
  type HorizonSeries,
  type PopulationPyramidBand,
  type PopulationPyramidInput,
  type PopulationPyramidResult
} from "./calendarHorizonPyramid.js";

export {
  BIVARIATE_PALETTES,
  computeBivariateHexCartogram,
  type BivariatePaletteName,
  type BivariateHexRecord,
  type BivariateHexOptions,
  type BivariateHexTile,
  type BivariateHexResult
} from "./bivariateHex.js";

export {
  OFFLINE_HUB_COORDS,
  OFFLINE_REGION_POLYGONS,
  computeOdFlowMap,
  type OdFlowArc,
  type OdFlowInputRow,
  type OdFlowMapOptions,
  type OdFlowMapResult,
  type OdHubNode,
  type OdProjectedPolygon,
  type OdRegion,
  type OdRegionBounds
} from "./odFlowMap.js";
