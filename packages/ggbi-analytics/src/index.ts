/**
 * @ggbi/analytics — Pure TypeScript Track 3 General Analytics Engine
 * Zero network, zero DOM globals, zero Math.random(), zero eval/new Function/WebAssembly.
 */

export {
  computeCorrelationMatrix,
  logGamma,
  regularizedIncompleteBeta,
  type CorrInputRow,
  type CorrCell,
  type HcClusterRect,
  type CorrelationMatrixResult
} from "./correlation.js";

export {
  computePcaBiplot,
  computeSeededUmap,
  type ProjectionInputRow,
  type ProjectedSample,
  type PcaLoading,
  type ConfidenceEllipse,
  type ProjectionResult
} from "./pcaUmap.js";

export {
  prepareShapData,
  type ShapInputRow,
  type ShapPoint,
  type ShapWaterfallStep,
  type ShapResult
} from "./shap.js";

export {
  computeAlluvialFlow,
  computeMosaicResiduals,
  type CategoricalInputRow,
  type AlluvialNode,
  type AlluvialLink,
  type AlluvialResult,
  type MosaicTile,
  type MosaicResult
} from "./alluvialMosaic.js";

export {
  extractNumericPoints,
  computeDensityGrid2D,
  type Point2D,
  type DensityGrid2D
} from "./density2d.js";

export {
  parseGrammarJsonOverlay,
  type GrammarOverlayResult
} from "./grammarJson.js";

export {
  computeParallelCoordinates,
  type ParallelCoordsInputRow,
  type ParallelAxisInfo,
  type ParallelLine,
  type ParallelGroupMedian,
  type ParallelCoordsResult
} from "./parallelCoords.js";

export {
  computeSplomPairs,
  type SplomTidyRow,
  type SplomPairStat,
  type SplomKdeCurve,
  type SplomResult
} from "./splomPairs.js";
