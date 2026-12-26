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
