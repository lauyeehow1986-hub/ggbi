/**
 * @ggbi/finance — Zero-dependency, CSP-safe pure-TypeScript Quantitative Finance & Actuarial Engine.
 * Zero network, zero DOM globals, zero Node globals, zero Math.random(), zero eval/new Function.
 */

export const FINANCE_MODULE_VERSION = "0.1.0";

export {
  computeEfficientFrontier,
  type AssetInput,
  type EfficientFrontierOptions,
  type AssetSummary,
  type PortfolioPoint,
  type CalPoint,
  type EfficientFrontierResult
} from "./efficientFrontier.js";

export {
  computeDrawdownAndVar,
  normalInvCdf,
  type DrawdownInputPoint,
  type DrawdownInputMode,
  type DrawdownVarOptions,
  type DrawdownSeriesPoint,
  type DrawdownVarResult
} from "./drawdownVar.js";

export {
  computeChainLadder,
  type LossTriangleCell,
  type ChainLadderOptions,
  type ChainLadderOriginSummary,
  type ChainLadderResult
} from "./lossTriangle.js";

export {
  computeIbcsBridge,
  type IbcsItemKind,
  type IbcsPolarity,
  type IbcsBridgeItem,
  type IbcsBridgeOptions,
  type IbcsBridgeStep,
  type IbcsBridgeResult
} from "./ibcsBridge.js";

export {
  parseTenorYears,
  evaluateNssYield,
  fitNelsonSiegelSvensson,
  type YieldPointInput,
  type YieldCurveOptions,
  type NssParams,
  type FittedYieldPoint,
  type ObservedYieldFit,
  type YieldCurveNssResult
} from "./yieldCurveNss.js";
