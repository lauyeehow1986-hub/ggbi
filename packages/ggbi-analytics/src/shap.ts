export interface ShapInputRow<TSelectionId = unknown> {
  rowIndex: number;
  x?: string | number | Date | null;
  y?: number | null;
  size?: number | null;
  y2?: number | null;
  color?: string | number | null;
  label?: string | null;
  selectionId: TSelectionId;
}

export interface ShapPoint<TSelectionId = unknown> {
  feature: string;
  featureIndex: number;
  shapValue: number;
  featureValue: number | null;
  normalizedValue: number;
  jitterY: number;
  sampleLabel: string;
  selectionId: TSelectionId;
}

export interface ShapWaterfallStep<TSelectionId = unknown> {
  feature: string;
  shapValue: number;
  featureValue: number | null;
  start: number;
  end: number;
  selectionId: TSelectionId;
}

export interface ShapResult<TSelectionId = unknown> {
  features: Array<{ name: string; meanAbsShap: number }>;
  points: ShapPoint<TSelectionId>[];
  minShap: number;
  maxShap: number;
  baseValue: number;
  waterfallSteps: ShapWaterfallStep<TSelectionId>[];
  finalPrediction: number;
}

function asNonEmptyString(value: unknown): string | null {
  if (value === null || value === undefined) return null;
  const s = String(value).trim();
  return s === "" ? null : s;
}

export function prepareShapData<TSelectionId>(
  rows: ShapInputRow<TSelectionId>[],
  options?: { maxFeatures?: number; baseValue?: number }
): ShapResult<TSelectionId> {
  const maxFeatures = Math.max(1, Math.trunc(options?.maxFeatures ?? 15));
  const baseValue =
    options?.baseValue !== undefined && Number.isFinite(options.baseValue)
      ? options.baseValue
      : 0;

  interface ParsedRow {
    feature: string;
    shapValue: number;
    featureValue: number | null;
    sampleLabel: string;
    rowIndex: number;
    selectionId: TSelectionId;
  }

  const parsed: ParsedRow[] = [];
  for (const r of rows) {
    if (typeof r.y !== "number" || !Number.isFinite(r.y)) continue;
    const feature = asNonEmptyString(r.x) ?? "Feature";
    const colorNum =
      typeof r.color === "number"
        ? r.color
        : typeof r.color === "string" && r.color.trim() !== ""
          ? Number(r.color)
          : Number.NaN;
    const fVal =
      typeof r.size === "number" && Number.isFinite(r.size)
        ? r.size
        : Number.isFinite(colorNum)
          ? colorNum
          : typeof r.y2 === "number" && Number.isFinite(r.y2)
            ? r.y2
            : null;
    const sampleLabel = asNonEmptyString(r.label) ?? `Sample ${r.rowIndex + 1}`;
    parsed.push({
      feature,
      shapValue: r.y,
      featureValue: fVal,
      sampleLabel,
      rowIndex: r.rowIndex,
      selectionId: r.selectionId
    });
  }

  if (parsed.length === 0) {
    return {
      features: [],
      points: [],
      minShap: -1,
      maxShap: 1,
      baseValue,
      waterfallSteps: [],
      finalPrediction: baseValue
    };
  }

  // Group by feature and compute mean |SHAP|
  const byFeature = new Map<string, ParsedRow[]>();
  for (const p of parsed) {
    let list = byFeature.get(p.feature);
    if (!list) {
      list = [];
      byFeature.set(p.feature, list);
    }
    list.push(p);
  }

  const rankedFeatures = Array.from(byFeature.entries())
    .map(([name, list]) => {
      let absSum = 0;
      for (const item of list) absSum += Math.abs(item.shapValue);
      return {
        name,
        meanAbsShap: list.length > 0 ? absSum / list.length : 0
      };
    })
    .sort((a, b) => b.meanAbsShap - a.meanAbsShap || a.name.localeCompare(b.name))
    .slice(0, maxFeatures);

  const featureIndexMap = new Map<string, number>();
  rankedFeatures.forEach((f, idx) => featureIndexMap.set(f.name, idx));

  let minShap = Infinity;
  let maxShap = -Infinity;
  for (const f of rankedFeatures) {
    const list = byFeature.get(f.name) ?? [];
    for (const item of list) {
      if (item.shapValue < minShap) minShap = item.shapValue;
      if (item.shapValue > maxShap) maxShap = item.shapValue;
    }
  }
  if (!Number.isFinite(minShap) || !Number.isFinite(maxShap)) {
    minShap = -1;
    maxShap = 1;
  } else if (minShap === maxShap) {
    minShap -= 0.5;
    maxShap += 0.5;
  }
  const span = maxShap - minShap;
  const numBins = 28;

  const points: ShapPoint<TSelectionId>[] = [];
  for (const f of rankedFeatures) {
    const fIdx = featureIndexMap.get(f.name) ?? 0;
    const list = byFeature.get(f.name) ?? [];

    let fMin = Infinity;
    let fMax = -Infinity;
    for (const item of list) {
      if (item.featureValue !== null) {
        if (item.featureValue < fMin) fMin = item.featureValue;
        if (item.featureValue > fMax) fMax = item.featureValue;
      }
    }
    const fSpan = Number.isFinite(fMin) && Number.isFinite(fMax) && fMax > fMin ? fMax - fMin : 0;

    // Bin points horizontally for deterministic symmetric beeswarm jitter
    const bins = new Map<number, ParsedRow[]>();
    for (const item of list) {
      const b = Math.min(numBins - 1, Math.max(0, Math.floor(((item.shapValue - minShap) / span) * numBins)));
      let bucket = bins.get(b);
      if (!bucket) {
        bucket = [];
        bins.set(b, bucket);
      }
      bucket.push(item);
    }

    for (const bucket of bins.values()) {
      bucket.sort(
        (a, b) =>
          a.shapValue - b.shapValue ||
          a.sampleLabel.localeCompare(b.sampleLabel) ||
          a.rowIndex - b.rowIndex
      );
      const count = bucket.length;
      const step = count <= 1 ? 0 : Math.min(0.11, 0.4 / Math.ceil((count - 1) / 2));
      for (let i = 0; i < count; i++) {
        const item = bucket[i];
        const ring = Math.ceil(i / 2);
        const sign = i === 0 ? 0 : i % 2 === 1 ? 1 : -1;
        const jitterY = Math.max(-0.42, Math.min(0.42, sign * ring * step));
        const normalizedValue =
          item.featureValue === null || fSpan === 0
            ? 0.5
            : Math.max(0, Math.min(1, (item.featureValue - fMin) / fSpan));

        points.push({
          feature: f.name,
          featureIndex: fIdx,
          shapValue: item.shapValue,
          featureValue: item.featureValue,
          normalizedValue,
          jitterY,
          sampleLabel: item.sampleLabel,
          selectionId: item.selectionId
        });
      }
    }
  }

  // Waterfall steps: choose the sample with the most features present;
  // if each row belongs to a different sampleLabel, fall back to mean SHAP per feature.
  const bySample = new Map<string, ParsedRow[]>();
  for (const item of parsed) {
    if (!featureIndexMap.has(item.feature)) continue;
    let sList = bySample.get(item.sampleLabel);
    if (!sList) {
      sList = [];
      bySample.set(item.sampleLabel, sList);
    }
    sList.push(item);
  }

  let bestSampleRows: ParsedRow[] = [];
  for (const sList of bySample.values()) {
    if (sList.length > bestSampleRows.length) {
      bestSampleRows = sList;
    }
  }

  interface RawStep {
    feature: string;
    shapValue: number;
    featureValue: number | null;
    selectionId: TSelectionId;
  }

  let rawSteps: RawStep[];
  if (bestSampleRows.length >= 2 || bySample.size === 1) {
    // Deduplicate per feature keeping latest row order
    const seenFeature = new Map<string, ParsedRow>();
    for (const r of bestSampleRows) {
      seenFeature.set(r.feature, r);
    }
    rawSteps = Array.from(seenFeature.values()).map((r) => ({
      feature: r.feature,
      shapValue: r.shapValue,
      featureValue: r.featureValue,
      selectionId: r.selectionId
    }));
  } else {
    rawSteps = rankedFeatures.map((f) => {
      const list = byFeature.get(f.name) ?? [];
      const sumShap = list.reduce((acc, it) => acc + it.shapValue, 0);
      const meanShap = list.length > 0 ? sumShap / list.length : 0;
      const valList = list
        .map((it) => it.featureValue)
        .filter((v): v is number => v !== null);
      const meanVal =
        valList.length > 0 ? valList.reduce((acc, v) => acc + v, 0) / valList.length : null;
      return {
        feature: f.name,
        shapValue: meanShap,
        featureValue: meanVal,
        selectionId: list[0].selectionId
      };
    });
  }

  rawSteps.sort(
    (a, b) => Math.abs(b.shapValue) - Math.abs(a.shapValue) || a.feature.localeCompare(b.feature)
  );

  let cursor = baseValue;
  const waterfallSteps: ShapWaterfallStep<TSelectionId>[] = rawSteps.map((st) => {
    const start = cursor;
    const end = cursor + st.shapValue;
    cursor = end;
    return {
      feature: st.feature,
      shapValue: st.shapValue,
      featureValue: st.featureValue,
      start,
      end,
      selectionId: st.selectionId
    };
  });

  return {
    features: rankedFeatures,
    points,
    minShap,
    maxShap,
    baseValue,
    waterfallSteps,
    finalPrediction: cursor
  };
}
