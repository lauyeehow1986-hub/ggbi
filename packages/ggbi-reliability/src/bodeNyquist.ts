/**
 * Bode & Nyquist Frequency-Response Control Systems engine.
 * Accepts frequency (>0), magnitude (dB), and phase (degrees).
 * Interpolates 0 dB gain crossover -> Phase Margin (deg) and
 * -180 deg phase crossover -> Gain Margin (dB) + polar Nyquist coordinates.
 */

export interface BodeInputRow {
  freq: number;
  magDb: number;
  phaseDeg: number;
  series?: string;
}

export interface BodePoint {
  freq: number;
  logFreq: number;
  magDb: number;
  phaseDeg: number;
  nyquistRe: number;
  nyquistIm: number;
}

export interface BodeSeriesResult {
  name: string;
  points: BodePoint[];
  gainCrossFreq: number | null;
  phaseMarginDeg: number | null;
  phaseCrossFreq: number | null;
  gainMarginDb: number | null;
  stable: boolean | null;
}

export interface BodeNyquistResult {
  series: BodeSeriesResult[];
  minFreq: number;
  maxFreq: number;
  minMag: number;
  maxMag: number;
  minPhase: number;
  maxPhase: number;
}

export function computeBodeNyquist(rows: readonly BodeInputRow[]): BodeNyquistResult | null {
  const bySeries = new Map<string, BodePoint[]>();
  for (const r of rows) {
    if (!Number.isFinite(r.freq) || r.freq <= 0 || !Number.isFinite(r.magDb) || !Number.isFinite(r.phaseDeg)) {
      continue;
    }
    const name = (r.series ?? "System").trim() || "System";
    const linMag = Math.pow(10, r.magDb / 20);
    const rad = (r.phaseDeg * Math.PI) / 180;
    if (!bySeries.has(name)) bySeries.set(name, []);
    bySeries.get(name)!.push({
      freq: r.freq,
      logFreq: Math.log10(r.freq),
      magDb: r.magDb,
      phaseDeg: r.phaseDeg,
      nyquistRe: linMag * Math.cos(rad),
      nyquistIm: linMag * Math.sin(rad)
    });
  }
  if (bySeries.size === 0) {
    return null;
  }

  let minFreq = Infinity;
  let maxFreq = -Infinity;
  let minMag = Infinity;
  let maxMag = -Infinity;
  let minPhase = Infinity;
  let maxPhase = -Infinity;

  const series: BodeSeriesResult[] = [];
  for (const [name, pts] of bySeries.entries()) {
    pts.sort((a, b) => a.freq - b.freq);
    for (const p of pts) {
      if (p.freq < minFreq) minFreq = p.freq;
      if (p.freq > maxFreq) maxFreq = p.freq;
      if (p.magDb < minMag) minMag = p.magDb;
      if (p.magDb > maxMag) maxMag = p.magDb;
      if (p.phaseDeg < minPhase) minPhase = p.phaseDeg;
      if (p.phaseDeg > maxPhase) maxPhase = p.phaseDeg;
    }

    let gainCrossFreq: number | null = null;
    let phaseMarginDeg: number | null = null;
    let phaseCrossFreq: number | null = null;
    let gainMarginDb: number | null = null;

    for (let i = 1; i < pts.length; i++) {
      const a = pts[i - 1];
      const b = pts[i];
      // 0 dB gain crossover
      if (gainCrossFreq === null && (a.magDb - 0) * (b.magDb - 0) <= 0 && a.magDb !== b.magDb) {
        const t = (0 - a.magDb) / (b.magDb - a.magDb);
        const logFc = a.logFreq + t * (b.logFreq - a.logFreq);
        const ph = a.phaseDeg + t * (b.phaseDeg - a.phaseDeg);
        gainCrossFreq = Math.pow(10, logFc);
        phaseMarginDeg = 180 + ph;
      }
      // -180 deg phase crossover
      if (phaseCrossFreq === null && (a.phaseDeg + 180) * (b.phaseDeg + 180) <= 0 && a.phaseDeg !== b.phaseDeg) {
        const t = (-180 - a.phaseDeg) / (b.phaseDeg - a.phaseDeg);
        const logFc = a.logFreq + t * (b.logFreq - a.logFreq);
        const mg = a.magDb + t * (b.magDb - a.magDb);
        phaseCrossFreq = Math.pow(10, logFc);
        gainMarginDb = -mg;
      }
    }

    const stable =
      phaseMarginDeg !== null || gainMarginDb !== null
        ? (phaseMarginDeg === null || phaseMarginDeg > 0) && (gainMarginDb === null || gainMarginDb > 0)
        : null;

    series.push({
      name,
      points: pts,
      gainCrossFreq,
      phaseMarginDeg,
      phaseCrossFreq,
      gainMarginDb,
      stable
    });
  }

  return { series, minFreq, maxFreq, minMag, maxMag, minPhase, maxPhase };
}
