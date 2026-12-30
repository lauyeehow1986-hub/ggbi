export const SURVEY_ECON_MODULE_VERSION = "0.1.0";

export {
  computeLikertDiverging,
  type LikertInputRow,
  type LikertOptions,
  type LikertSegment,
  type LikertItemSummary,
  type LikertResult
} from "./likert.js";

export {
  computeBumpRankings,
  type BumpInputRow,
  type BumpPoint,
  type BumpSeries,
  type BumpResult
} from "./bump.js";

export {
  computeEventStudyDid,
  type EventStudyInputRow,
  type EventStudyPoint,
  type EventStudyResult
} from "./eventStudy.js";

export {
  computeMultiModelCoefs,
  type CoefInputRow,
  type CoefPoint,
  type CoefPlotResult
} from "./coefPlot.js";

export {
  computeMmmSaturation,
  hillValue,
  hillMarginalRoi,
  type MmmInputRow,
  type MmmCurvePoint,
  type MmmChannelResult,
  type MmmSaturationResult
} from "./mmmSaturation.js";
