/**
 * RF Impedance Smith Chart pure-TypeScript engine.
 * Maps complex impedance Z = R + jX (normalized to Z0) into the unit
 * reflection-coefficient disk Gamma = (z - 1) / (z + 1), computing
 * |Gamma|, phase (deg), Return Loss (dB), VSWR, and exact parametric
 * constant-resistance circles, constant-reactance arcs, and VSWR rings.
 *
 * Pure TypeScript: zero network, zero DOM globals, zero Math.random(),
 * zero eval / new Function / WebAssembly.
 */

export interface SmithInputRow {
  r: number;
  x: number;
  freq?: number | null;
  series?: string | null;
  label?: string | null;
  rowIndex?: number;
}

export interface SmithPoint {
  r: number;
  x: number;
  rn: number;
  xn: number;
  gammaR: number;
  gammaI: number;
  gammaMag: number;
  gammaPhaseDeg: number;
  returnLossDb: number;
  vswr: number;
  freq: number | null;
  label: string | null;
  rowIndex: number;
}

export interface SmithSeries {
  name: string;
  points: SmithPoint[];
  minVswr: number;
  bestReturnLossDb: number;
}

export interface SmithCircle {
  r: number;
  cx: number;
  cy: number;
  radius: number;
}

export interface SmithVswrRing {
  vswr: number;
  cx: number;
  cy: number;
  radius: number;
}

export interface SmithArc {
  x: number;
  cx: number;
  cy: number;
  radius: number;
}

export interface SmithOptions {
  /** Characteristic reference impedance in Ohms (default 50). */
  z0?: number;
  /** Normalization mode: "auto" divides by z0 when max(|r|, |x|) > 10 (default "auto"). */
  normalize?: "auto" | boolean;
  /** Constant-VSWR concentric rings to emit (default [1.5, 2.0, 3.0]). */
  vswrCircles?: readonly number[];
}

export interface SmithResult {
  series: SmithSeries[];
  resistanceCircles: SmithCircle[];
  reactanceArcs: SmithArc[];
  vswrRings: SmithVswrRing[];
  minVswr: number | null;
  bestReturnLossDb: number | null;
  pointCount: number;
  z0: number;
  normalized: boolean;
}

const DEFAULT_Z0 = 50;
const DEFAULT_SERIES_NAME = "Impedance";
const DEFAULT_VSWR_CIRCLES: readonly number[] = [1.5, 2.0, 3.0];
const RESISTANCE_GRID: readonly number[] = [0, 0.2, 0.5, 1, 2, 5];
const REACTANCE_GRID: readonly number[] = [-5, -2, -1, -0.5, -0.2, 0.2, 0.5, 1, 2, 5];
const AUTO_NORMALIZE_THRESHOLD = 10;
const MAX_RETURN_LOSS_DB = 120;
const MAX_VSWR = 999;

function buildResistanceCircles(): SmithCircle[] {
  return RESISTANCE_GRID.map((r) => ({
    r,
    cx: r / (1 + r),
    cy: 0,
    radius: 1 / (1 + r)
  }));
}

function buildReactanceArcs(): SmithArc[] {
  return REACTANCE_GRID.map((x) => ({
    x,
    cx: 1,
    cy: 1 / x,
    radius: 1 / Math.abs(x)
  }));
}

function buildVswrRings(vswrCircles: readonly number[]): SmithVswrRing[] {
  const rings: SmithVswrRing[] = [];
  for (let i = 0; i < vswrCircles.length; i++) {
    const vswr = vswrCircles[i];
    if (Number.isFinite(vswr) && vswr > 1) {
      rings.push({
        vswr,
        cx: 0,
        cy: 0,
        radius: (vswr - 1) / (vswr + 1)
      });
    }
  }
  return rings;
}

/**
 * Compute Smith Chart reflection coefficients, RF metrics, and parametric
 * constant-R / constant-X / VSWR grid geometry.
 */
export function computeSmithChart(
  records: readonly SmithInputRow[],
  options: SmithOptions = {}
): SmithResult {
  const rawZ0 = options.z0 ?? DEFAULT_Z0;
  const z0 = Number.isFinite(rawZ0) && rawZ0 > 0 ? rawZ0 : DEFAULT_Z0;
  const normalizeMode = options.normalize ?? "auto";
  const vswrList = options.vswrCircles ?? DEFAULT_VSWR_CIRCLES;

  const validRows: Array<{
    r: number;
    x: number;
    freq: number | null;
    series: string;
    label: string | null;
    rowIndex: number;
  }> = [];

  let maxAbs = 0;
  for (let i = 0; i < records.length; i++) {
    const row = records[i];
    if (!row || !Number.isFinite(row.r) || !Number.isFinite(row.x)) {
      continue;
    }
    const absR = Math.abs(row.r);
    const absX = Math.abs(row.x);
    if (absR > maxAbs) maxAbs = absR;
    if (absX > maxAbs) maxAbs = absX;

    const rawSeries = typeof row.series === "string" ? row.series.trim() : "";
    const series = rawSeries.length > 0 ? rawSeries : DEFAULT_SERIES_NAME;
    const freq =
      typeof row.freq === "number" && Number.isFinite(row.freq) ? row.freq : null;
    const label =
      typeof row.label === "string" && row.label.trim().length > 0
        ? row.label
        : null;
    const rowIndex =
      typeof row.rowIndex === "number" && Number.isFinite(row.rowIndex)
        ? row.rowIndex
        : i;

    validRows.push({ r: row.r, x: row.x, freq, series, label, rowIndex });
  }

  const normalized =
    normalizeMode === true ||
    (normalizeMode === "auto" && maxAbs > AUTO_NORMALIZE_THRESHOLD);

  const grouped = new Map<string, SmithPoint[]>();
  let globalMinVswr = Infinity;
  let globalBestRl = -Infinity;

  for (let i = 0; i < validRows.length; i++) {
    const row = validRows[i];
    const rawRn = normalized ? row.r / z0 : row.r;
    const xn = normalized ? row.x / z0 : row.x;
    // Clamp negative resistance defensively so (rn + 1)^2 + xn^2 never collapses to 0.
    const rn = Math.max(-0.99, rawRn);

    const denom = (rn + 1) * (rn + 1) + xn * xn;
    const gammaR = (rn * rn + xn * xn - 1) / denom;
    const gammaI = (2 * xn) / denom;
    const gammaMag = Math.hypot(gammaR, gammaI);
    const gammaPhaseDeg = (Math.atan2(gammaI, gammaR) * 180) / Math.PI;
    const returnLossDb =
      gammaMag > 1e-12
        ? Math.min(MAX_RETURN_LOSS_DB, -20 * Math.log10(gammaMag))
        : MAX_RETURN_LOSS_DB;
    const vswr =
      gammaMag < 0.999999
        ? (1 + gammaMag) / Math.max(1e-6, 1 - gammaMag)
        : MAX_VSWR;

    if (vswr < globalMinVswr) globalMinVswr = vswr;
    if (returnLossDb > globalBestRl) globalBestRl = returnLossDb;

    let list = grouped.get(row.series);
    if (!list) {
      list = [];
      grouped.set(row.series, list);
    }
    list.push({
      r: row.r,
      x: row.x,
      rn,
      xn,
      gammaR,
      gammaI,
      gammaMag,
      gammaPhaseDeg,
      returnLossDb,
      vswr,
      freq: row.freq,
      label: row.label,
      rowIndex: row.rowIndex
    });
  }

  const series: SmithSeries[] = [];
  for (const [name, pts] of grouped.entries()) {
    const hasAllFreq = pts.every((p) => p.freq !== null);
    if (hasAllFreq) {
      pts.sort((a, b) =>
        a.freq! !== b.freq! ? a.freq! - b.freq! : a.rowIndex - b.rowIndex
      );
    } else {
      pts.sort((a, b) => a.rowIndex - b.rowIndex);
    }

    let minVswr = Infinity;
    let bestReturnLossDb = -Infinity;
    for (let i = 0; i < pts.length; i++) {
      if (pts[i].vswr < minVswr) minVswr = pts[i].vswr;
      if (pts[i].returnLossDb > bestReturnLossDb) {
        bestReturnLossDb = pts[i].returnLossDb;
      }
    }

    series.push({
      name,
      points: pts,
      minVswr,
      bestReturnLossDb
    });
  }

  const pointCount = validRows.length;

  return {
    series,
    resistanceCircles: buildResistanceCircles(),
    reactanceArcs: buildReactanceArcs(),
    vswrRings: buildVswrRings(vswrList),
    minVswr: pointCount > 0 ? globalMinVswr : null,
    bestReturnLossDb: pointCount > 0 ? globalBestRl : null,
    pointCount,
    z0,
    normalized
  };
}
