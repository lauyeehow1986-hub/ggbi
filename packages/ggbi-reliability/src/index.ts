export const RELIABILITY_MODULE_VERSION = "0.1.0";

export {
  computeWeibullAnalysis,
  lanczosGamma,
  type WeibullRecord,
  type WeibullRegime,
  type WeibullOptions,
  type WeibullPlotPoint,
  type WeibullFittedPoint,
  type WeibullCurvePoint,
  type WeibullParameterCI,
  type WeibullResult
} from "./weibull.js";

export {
  computeParetoAnalysis,
  computeLorenzGini,
  type ParetoItemInput,
  type ParetoOptions,
  type ParetoTier,
  type ParetoItemResult,
  type ParetoResult,
  type LorenzPoint,
  type LorenzGiniResult
} from "./lorenzPareto.js";

export {
  TERNARY_HEIGHT,
  projectTernaryPoint,
  computeTernaryDataset,
  type TernaryCoords,
  type TernaryPointInput,
  type TernaryProjectedPoint,
  type TernaryVertex,
  type TernaryGridline,
  type TernaryDatasetOptions,
  type TernaryDataset
} from "./ternary.js";

export {
  computeGanttCpm,
  type GanttTaskInput,
  type GanttTaskResult,
  type GanttDependencyEdge,
  type GanttCpmResult
} from "./ganttCpm.js";

export {
  computePolarRose,
  type PolarRoseSample,
  type PolarRoseOptions,
  type PolarRoseStack,
  type PolarRoseBin,
  type PolarRoseResult
} from "./polarRose.js";
