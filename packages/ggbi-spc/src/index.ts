/**
 * @ggbi/spc — Pure TypeScript Statistical Process Control & Quality Improvement Engine
 * Zero network, zero DOM globals, zero Math.random(), zero eval/new Function/WebAssembly.
 */

export {
  D2_2,
  D4_2,
  getSubgroupConstants,
  type SubgroupConstants
} from "./constants.js";

export {
  detectNelsonRules,
  detectWesternElectricRules,
  detectNhsMdcRules,
  computeAnhojRules,
  detectViolationsByRuleSet,
  classifyNhsMdcIcons,
  type SpcRuleSet,
  type SpcImprovementDirection,
  type SpcViolationGlyph,
  type NhsVariationIcon,
  type NhsAssuranceIcon,
  type NelsonViolation,
  type SpcViolationDetail,
  type AnhojResult,
  type NhsMdcIcons
} from "./rules.js";

export {
  computeXmRChart,
  computeXbarRChart,
  computeXbarSChart,
  type XmRChartResult,
  type XbarRChartResult,
  type XbarSChartResult
} from "./variables.js";

export {
  computePChart,
  computeNpChart,
  computeCChart,
  computeUChart,
  computeLaneyPrimeChart,
  type AttributePointResult,
  type LaneyPrimePointResult,
  type LaneyPrimeChartResult,
  type PChartResult,
  type NpChartResult,
  type CChartResult,
  type UChartResult
} from "./attributes.js";

export {
  computeEwmaChart,
  computeTabularCusum,
  type EwmaPointResult,
  type EwmaChartResult,
  type CusumPointResult,
  type TabularCusumResult
} from "./smallShift.js";

export {
  computeSpcSuite,
  type SpcChartType,
  type SpcInputRow,
  type SpcSuiteConfig,
  type SpcPlottedPoint,
  type SpcPhaseSummary,
  type SpcSuiteResult
} from "./phases.js";

export {
  normalCdf,
  computeNormalCapability,
  computeNonNormalCapability,
  type NormalCapabilityResult,
  type ClementsPercentileResult,
  type BoxCoxCapabilityResult,
  type NonNormalCapabilityResult
} from "./capabilityEngine.js";

export {
  computeHotellingT2,
  computeMewmaChart,
  computeCovarianceEllipse2D,
  type HotellingT2Observation,
  type HotellingT2Result,
  type MewmaObservation,
  type MewmaResult,
  type CovarianceEllipse2D
} from "./mspcEngine.js";

export {
  computeCrossedGageRR,
  type GageMeasurement,
  type GageRrAiagVerdict,
  type GageRrDesign,
  type GageRrAnova,
  type GageRrVarianceComponents,
  type GageRrMetrics,
  type GageRrResult
} from "./gageRrEngine.js";

export {
  computeDoeHalfNormal,
  computeRsmContour,
  type DoeEffectInput,
  type DoeEffectPoint,
  type DoeHalfNormalOptions,
  type DoeHalfNormalResult,
  type RsmContourOptions,
  type RsmContourResult,
  type RsmPointInput,
  type RsmQuadraticCoefficients,
  type RsmStationaryType
} from "./doeEffectsRsm.js";
