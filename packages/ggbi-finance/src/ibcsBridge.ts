/**
 * Pure TypeScript, zero-dependency, CSP-safe IBCS Variance / Waterfall Bridge engine.
 */

export type IbcsItemKind = "start" | "delta" | "subtotal" | "end";
export type IbcsPolarity = "base" | "positive" | "negative" | "subtotal" | "end";

export interface IbcsBridgeItem {
  label: string;
  value: number | null | undefined;
  kind?: IbcsItemKind;
}

export interface IbcsBridgeOptions {
  /** Auto-detect subtotal keywords when `kind` is omitted. Default true. */
  detectSubtotals?: boolean;
  /** Optional baseline override for % variance calculations (defaults to the first start value). */
  baselineValue?: number;
}

export interface IbcsBridgeStep {
  index: number;
  label: string;
  kind: IbcsItemKind;
  polarity: IbcsPolarity;
  /** Input value (or computed running total if omitted on subtotal/end). */
  value: number;
  /** Signed change applied to the running total (0 for start/subtotal/end). */
  delta: number;
  /** Floating bar anchor start coordinate. */
  y0: number;
  /** Floating bar anchor end coordinate. */
  y1: number;
  /** Running total immediately after this step. */
  runningTotal: number;
  /** Variance % vs baseline as a fraction (e.g. 0.1 = +10%), or null if baseline is 0. */
  pctVsBaseline: number | null;
  /** Variance % vs prior running total as a fraction, or null for start or when prior total is 0. */
  pctVsPrior: number | null;
}

export interface IbcsBridgeResult {
  steps: IbcsBridgeStep[];
  startValue: number;
  endValue: number;
  totalDelta: number;
  reconciled: boolean;
  reconciliationDiff: number;
  yMin: number;
  yMax: number;
  warnings: string[];
}

const SUBTOTAL_KEYWORD_RE =
  /^(sub[- ]?total|gross\s+(profit|margin)|ebitda|ebit|operating\s+(income|profit)|net\s+(income|profit)|total|balance|interim)$/i;

function isFiniteNum(v: unknown): v is number {
  return typeof v === "number" && Number.isFinite(v);
}

/**
 * Compute IBCS-compliant waterfall bridge layout, deltas, % variances, and polarity flags.
 */
export function computeIbcsBridge(
  items: ReadonlyArray<IbcsBridgeItem>,
  opts: IbcsBridgeOptions = {}
): IbcsBridgeResult {
  const detectSubtotals = opts.detectSubtotals ?? true;
  const warnings: string[] = [];

  if (!items || items.length === 0) {
    warnings.push("No bridge items provided.");
    return {
      steps: [],
      startValue: 0,
      endValue: 0,
      totalDelta: 0,
      reconciled: true,
      reconciliationDiff: 0,
      yMin: 0,
      yMax: 0,
      warnings
    };
  }

  const hasExplicitKind = items.some((it) => it?.kind !== undefined);
  const n = items.length;
  const steps: IbcsBridgeStep[] = [];

  let runningTotal = 0;
  let startValue = 0;
  let baseline = isFiniteNum(opts.baselineValue) ? opts.baselineValue : null;
  let reconciled = true;
  let reconciliationDiff = 0;
  let yMin = 0;
  let yMax = 0;

  for (let i = 0; i < n; i++) {
    const raw = items[i];
    const label = raw?.label ?? `Item ${i + 1}`;
    const rawVal = raw?.value;
    const hasVal = isFiniteNum(rawVal);

    let kind: IbcsItemKind;
    if (raw?.kind !== undefined) {
      kind = raw.kind;
    } else if (!hasExplicitKind) {
      if (i === 0) {
        kind = "start";
      } else if (i === n - 1 && n >= 2) {
        kind = "end";
      } else if (detectSubtotals && SUBTOTAL_KEYWORD_RE.test(label.trim())) {
        kind = "subtotal";
      } else {
        kind = "delta";
      }
    } else if (detectSubtotals && i > 0 && i < n - 1 && SUBTOTAL_KEYWORD_RE.test(label.trim())) {
      kind = "subtotal";
    } else {
      kind = "delta";
    }

    let polarity: IbcsPolarity;
    let value: number;
    let delta: number;
    let y0: number;
    let y1: number;
    const priorTotal = runningTotal;
    let pctVsPrior: number | null = null;

    if (kind === "start") {
      value = hasVal ? rawVal : 0;
      if (!hasVal) warnings.push(`Start item "${label}" has non-finite value; defaulted to 0.`);
      delta = 0;
      y0 = 0;
      y1 = value;
      runningTotal = value;
      if (i === 0 || startValue === 0) {
        startValue = value;
      }
      if (baseline === null) {
        baseline = value;
      }
      polarity = "base";
    } else if (kind === "subtotal") {
      if (hasVal) {
        const diff = rawVal - runningTotal;
        if (Math.abs(diff) > 1e-6 * Math.max(1, Math.abs(runningTotal))) {
          warnings.push(
            `Subtotal "${label}" value (${rawVal}) differs from running total (${runningTotal}) by ${diff}.`
          );
        }
        value = rawVal;
      } else {
        value = runningTotal;
      }
      delta = 0;
      y0 = 0;
      y1 = value;
      runningTotal = value;
      polarity = "subtotal";
      const refBase = baseline ?? startValue;
      pctVsPrior = Math.abs(refBase) > 1e-15 ? (value - refBase) / Math.abs(refBase) : null;
    } else if (kind === "end") {
      if (hasVal) {
        const diff = rawVal - runningTotal;
        reconciliationDiff = diff;
        if (Math.abs(diff) > 1e-6 * Math.max(1, Math.abs(runningTotal))) {
          reconciled = false;
          warnings.push(
            `End item "${label}" value (${rawVal}) does not reconcile with running total (${runningTotal}); diff=${diff}.`
          );
        }
        value = rawVal;
      } else {
        value = runningTotal;
        reconciliationDiff = 0;
      }
      delta = 0;
      y0 = 0;
      y1 = value;
      runningTotal = value;
      polarity = "end";
      pctVsPrior = Math.abs(priorTotal) > 1e-15 ? (value - priorTotal) / Math.abs(priorTotal) : null;
    } else {
      // delta
      if (!hasVal) {
        warnings.push(`Delta item "${label}" has non-finite value; treated as 0.`);
      }
      value = hasVal ? rawVal : 0;
      delta = value;
      y0 = priorTotal;
      y1 = priorTotal + delta;
      runningTotal = y1;
      polarity = delta >= 0 ? "positive" : "negative";
      pctVsPrior = Math.abs(priorTotal) > 1e-15 ? delta / Math.abs(priorTotal) : null;
    }

    const activeBaseline = baseline ?? startValue;
    const pctVsBaseline =
      kind === "start"
        ? 0
        : Math.abs(activeBaseline) > 1e-15
          ? (kind === "delta" ? delta : runningTotal - activeBaseline) / Math.abs(activeBaseline)
          : null;

    yMin = Math.min(yMin, y0, y1);
    yMax = Math.max(yMax, y0, y1);

    steps.push({
      index: i,
      label,
      kind,
      polarity,
      value,
      delta,
      y0,
      y1,
      runningTotal,
      pctVsBaseline,
      pctVsPrior
    });
  }

  const endValue = steps[steps.length - 1].runningTotal;
  const totalDelta = steps
    .filter((s) => s.kind === "delta")
    .reduce((acc, s) => acc + s.delta, 0);

  return {
    steps,
    startValue,
    endValue,
    totalDelta,
    reconciled,
    reconciliationDiff,
    yMin,
    yMax,
    warnings
  };
}
