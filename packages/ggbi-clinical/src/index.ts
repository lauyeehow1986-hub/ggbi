/**
 * @ggbi/clinical — Track 1 Clinical & Biostatistics Pure-TypeScript Engine.
 * Zero-dependency, CSP-safe, pure TypeScript (ES2022).
 */

export const CLINICAL_MODULE_VERSION = "0.1.0";

export {
  erf,
  normalCdf,
  studentTTwoSidedP,
  chiSquareUpperP,
  computeMidRanks
} from "./distributions.js";

export {
  computeFastDeLongRoc,
  computeRocCurve,
  computePrCurve,
  type DeLongYoudenPoint,
  type DeLongSingleResult,
  type DeLongComparison,
  type DeLongRocResult,
  type RocCurvePoint,
  type PrCurvePoint
} from "./delongRoc.js";

export {
  computeWelchTTest,
  computeMannWhitneyU,
  computeKruskalWallis,
  adjustPValues,
  formatPStars,
  formatPValue,
  computePairwiseSignificance,
  reAdjustFacetBrackets,
  type PAdjustMethod,
  type ComparisonTestMethod,
  type WelchTResult,
  type MannWhitneyResult,
  type KruskalWallisResult,
  type SignificanceBracket,
  type GroupSignificanceSummary
} from "./significance.js";

export {
  prepareOncologyData,
  type OncologyResponse,
  type OncologyEventGlyph,
  type OncologyInputRow,
  type OncologySubject,
  type OncologyDataset
} from "./oncology.js";

export {
  computeUpSetIntersections,
  type UpSetInputRow,
  type UpSetSetInfo,
  type UpSetIntersection,
  type UpSetResult
} from "./upset.js";

export {
  computeAalenJohansenCif,
  computeRmstComparison,
  computeCalibrationAndDca,
  fitDoseResponse4PL,
  fitDoseResponse5PL,
  type CompetingRiskRecord,
  type CompetingRiskPoint,
  type AalenJohansenCifResult,
  type SurvivalArmRecord,
  type SingleArmRmstResult,
  type RmstContrastResult,
  type RmstComparisonResult,
  type CalibrationBin,
  type DcaPoint,
  type CalibrationDcaResult,
  type DoseResponseFitResult
} from "./clinicalV4Stats.js";

export {
  detectCdiscAdamColumns,
  invertCnsrToEvent,
  pivotCdiscArdRows,
  type CdiscDetectionResult,
  type CdiscArdInputRow,
  type CdiscArdPivotedRow
} from "./cdiscAdamMapper.js";

export {
  computeConsortFlow,
  type ConsortStageType,
  type ConsortStageInput,
  type ConsortNode,
  type ConsortEdge,
  type ConsortFlowResult
} from "./consortFlow.js";

export {
  computePkpdVpc,
  computeOncologySpider,
  type PkpdVpcInputRow,
  type PkpdVpcBin,
  type PkpdVpcGroupSummary,
  type PkpdVpcResult,
  type SpiderInputRow,
  type SpiderResponse,
  type SpiderPoint,
  type SpiderTrajectory,
  type SpiderSummary,
  type OncologySpiderResult
} from "./pkpdVpcSpider.js";

export {
  HEOR_CHI2_2DF_95,
  computeNmb,
  classifyHeorQuadrant,
  computeHeorCeac,
  type HeorQuadrant,
  type HeorCeacInputRow,
  type HeorCeacOptions,
  type HeorCeacPoint,
  type HeorCovariance2D,
  type HeorConfidenceEllipse,
  type HeorCeacCurvePoint,
  type HeorCeacResult
} from "./heorCeac.js";

export {
  computeMethodComparison,
  type MethodComparisonMode,
  type MethodComparisonOptions,
  type MethodComparisonResult
} from "./passingBablok.js";

export {
  classifyEdishQuadrant,
  computeEdishHysLaw,
  type EdishQuadrant,
  type EdishInputRow,
  type EdishPoint,
  type EdishCounts,
  type EdishResult
} from "./edishHysLaw.js";

export {
  computeEpiCurveRt,
  type EpiInputRow,
  type EpiRtPoint,
  type EpiCurveRtResult
} from "./epiCurveRt.js";
