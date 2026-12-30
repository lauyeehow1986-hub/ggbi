/**
 * 3x3 Bivariate Hex-Tile Cartogram engine.
 * Reuses all 7 offline hex grids from hexCartogram.ts and bins (valueX, valueY)
 * into quantile tertiles mapped to offline colorblind-conscious 3x3 matrices.
 */

import {
  computeHexCartogram,
  type HexCartogramTile,
  type HexPreset,
  type HexVertex
} from "./hexCartogram.js";

export type BivariatePaletteName = "teal_plum" | "blue_orange" | "green_magenta";

export interface BivariateHexRecord {
  region: string;
  valueX: number;
  valueY: number;
}

export interface BivariateHexOptions {
  preset?: HexPreset | "auto";
  palette?: BivariatePaletteName;
}

export interface BivariateHexTile extends HexCartogramTile {
  valueX: number | null;
  valueY: number | null;
  binX: 0 | 1 | 2 | null;
  binY: 0 | 1 | 2 | null;
  color: string | null;
}

export interface BivariateHexResult {
  preset: HexPreset;
  palette: BivariatePaletteName;
  matrix: readonly (readonly string[])[]; // [binY][binX], binY=0 low, binY=2 high
  tiles: BivariateHexTile[];
  hexRadius: number;
  vertexOffsets: HexVertex[];
  matchedCount: number;
  unmatchedRegions: string[];
  xBreaks: readonly [number, number];
  yBreaks: readonly [number, number];
  cellCounts: number[][]; // 3x3 [binY][binX]
}

/**
 * Offline 3x3 bivariate color matrices indexed as [binY (0=low..2=high)][binX (0=low..2=high)].
 */
export const BIVARIATE_PALETTES: Readonly<Record<BivariatePaletteName, readonly (readonly string[])[]>> = {
  teal_plum: [
    ["#e8e8e8", "#ace4e4", "#5ac8c8"],
    ["#dfb0d6", "#a5add3", "#5698b9"],
    ["#be64ac", "#8c62aa", "#3b4994"]
  ],
  blue_orange: [
    ["#f0f0f0", "#9ecae1", "#3182bd"],
    ["#fdae6b", "#b2b2b2", "#5278a3"],
    ["#e6550d", "#9f6b47", "#3f4551"]
  ],
  green_magenta: [
    ["#eaeaea", "#b8d6be", "#73ae80"],
    ["#dd9ac7", "#a5b3b5", "#5a9178"],
    ["#b94291", "#8c5786", "#2a5a5b"]
  ]
};

function tertileBreaks(values: readonly number[]): readonly [number, number] {
  if (values.length === 0) return [0, 0];
  const s = values.slice().sort((a, b) => a - b);
  const q = (p: number): number => {
    const pos = p * (s.length - 1);
    const lo = Math.floor(pos);
    const hi = Math.ceil(pos);
    return s[lo] + (s[hi] - s[lo]) * (pos - lo);
  };
  return [q(1 / 3), q(2 / 3)];
}

function toBin(v: number, breaks: readonly [number, number]): 0 | 1 | 2 {
  if (v <= breaks[0]) return 0;
  if (v <= breaks[1]) return 1;
  return 2;
}

export function computeBivariateHexCartogram(
  records: readonly BivariateHexRecord[],
  options: BivariateHexOptions = {}
): BivariateHexResult {
  const palette: BivariatePaletteName =
    options.palette && Object.prototype.hasOwnProperty.call(BIVARIATE_PALETTES, options.palette)
      ? options.palette
      : "teal_plum";
  const matrix = BIVARIATE_PALETTES[palette];

  const valid = records.filter(
    (r) =>
      String(r.region ?? "").trim() !== "" &&
      Number.isFinite(r.valueX) &&
      Number.isFinite(r.valueY)
  );

  // Use base hex geometry computed with valueX
  const base = computeHexCartogram(
    valid.map((r) => ({ region: r.region, value: r.valueX })),
    { preset: options.preset ?? "auto" }
  );

  // Map aggregated mean valueX & valueY by region key (case-insensitive)
  const regionAgg = new Map<string, { sumX: number; sumY: number; count: number }>();
  for (const r of valid) {
    const key = String(r.region).trim().toLowerCase();
    const prev = regionAgg.get(key);
    if (prev) {
      prev.sumX += r.valueX;
      prev.sumY += r.valueY;
      prev.count += 1;
    } else {
      regionAgg.set(key, { sumX: r.valueX, sumY: r.valueY, count: 1 });
    }
  }

  const matchedX: number[] = [];
  const matchedY: number[] = [];
  for (const t of base.tiles) {
    if (!t.hasData || !t.matchedRegion) continue;
    const agg = regionAgg.get(t.matchedRegion.trim().toLowerCase());
    if (!agg) continue;
    matchedX.push(agg.sumX / agg.count);
    matchedY.push(agg.sumY / agg.count);
  }

  const xBreaks = tertileBreaks(matchedX);
  const yBreaks = tertileBreaks(matchedY);
  const cellCounts: number[][] = [
    [0, 0, 0],
    [0, 0, 0],
    [0, 0, 0]
  ];

  const tiles: BivariateHexTile[] = base.tiles.map((t) => {
    if (!t.hasData || !t.matchedRegion) {
      return { ...t, valueX: null, valueY: null, binX: null, binY: null, color: null };
    }
    const agg = regionAgg.get(t.matchedRegion.trim().toLowerCase());
    if (!agg) {
      return { ...t, valueX: null, valueY: null, binX: null, binY: null, color: null };
    }
    const valueX = agg.sumX / agg.count;
    const valueY = agg.sumY / agg.count;
    const binX = toBin(valueX, xBreaks);
    const binY = toBin(valueY, yBreaks);
    cellCounts[binY][binX] += 1;
    return {
      ...t,
      valueX,
      valueY,
      binX,
      binY,
      color: matrix[binY][binX]
    };
  });

  return {
    preset: base.preset,
    palette,
    matrix,
    tiles,
    hexRadius: base.hexRadius,
    vertexOffsets: base.vertexOffsets,
    matchedCount: base.matchedCount,
    unmatchedRegions: base.unmatchedRegions,
    xBreaks,
    yBreaks,
    cellCounts
  };
}
