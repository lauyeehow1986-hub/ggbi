/**
 * @ggbi/clinical — PK/PD Visual Predictive Check (VPC) & Oncology Spider Plot Engine (v6.0.0).
 * Zero-dependency, CSP-safe, pure TypeScript (ES2022).
 */

export interface PkpdVpcInputRow {
  time: number;
  value: number;
  simulated?: number | null;
  group?: string | null;
}

export interface PkpdVpcBin {
  group: string;
  time: number;
  n: number;
  obsP5: number;
  obsP50: number;
  obsP95: number;
  obsMean: number;
  simP5: number;
  simP50: number;
  simP95: number;
  hasSimulated: boolean;
}

export interface PkpdVpcGroupSummary {
  group: string;
  nObs: number;
  nTimeBins: number;
  cmax: number;
  tmax: number;
  aucLast: number;
  hasSimulated: boolean;
}

export interface PkpdVpcResult {
  bins: PkpdVpcBin[];
  groups: PkpdVpcGroupSummary[];
  hasSimulated: boolean;
}

export interface SpiderInputRow {
  subject: string;
  time: number;
  pctChange: number;
  group?: string | null;
}

export type SpiderResponse = "CR" | "PR" | "SD" | "PD";

export interface SpiderPoint {
  time: number;
  pctChange: number;
}

export interface SpiderTrajectory {
  subject: string;
  group: string;
  points: SpiderPoint[];
  anchoredBaseline: boolean;
  bestPctChange: number;
  maxPctChange: number;
  lastPctChange: number;
  response: SpiderResponse;
}

export interface SpiderSummary {
  nSubjects: number;
  orrPct: number;
  pdPct: number;
  responseCounts: Record<SpiderResponse, number>;
}

export interface OncologySpiderResult {
  trajectories: SpiderTrajectory[];
  summary: SpiderSummary;
}

function normalizeGroup(group: string | null | undefined): string {
  if (typeof group !== "string") return "All";
  const trimmed = group.trim();
  return trimmed.length > 0 ? trimmed : "All";
}

/**
 * Linear interpolation percentile (R type 7 / NumPy linear quantile).
 * Expects `sortedValues` to be sorted ascending and non-empty.
 */
function linearPercentile(sortedValues: number[], p: number): number {
  const n = sortedValues.length;
  if (n === 0) return 0;
  if (n === 1) return sortedValues[0];
  const clamped = Math.max(0, Math.min(1, p));
  const idx = clamped * (n - 1);
  const lo = Math.floor(idx);
  const hi = Math.ceil(idx);
  if (lo === hi) return sortedValues[lo];
  const weight = idx - lo;
  return sortedValues[lo] + weight * (sortedValues[hi] - sortedValues[lo]);
}

/**
 * Computes PK/PD Visual Predictive Check (VPC) observed and simulated p5/p50/p95
 * envelopes per group and time bin, plus Cmax, Tmax, and trapezoidal AUC_last
 * derived from each group's median observed profile.
 */
export function computePkpdVpc(rows: PkpdVpcInputRow[]): PkpdVpcResult {
  if (!Array.isArray(rows) || rows.length === 0) {
    return {
      bins: [],
      groups: [],
      hasSimulated: false
    };
  }

  const groupMap = new Map<string, Map<number, { obs: number[]; sim: number[] }>>();

  for (const row of rows) {
    if (!Number.isFinite(row.time) || !Number.isFinite(row.value)) continue;
    const grp = normalizeGroup(row.group);
    let timeMap = groupMap.get(grp);
    if (!timeMap) {
      timeMap = new Map();
      groupMap.set(grp, timeMap);
    }
    let bucket = timeMap.get(row.time);
    if (!bucket) {
      bucket = { obs: [], sim: [] };
      timeMap.set(row.time, bucket);
    }
    bucket.obs.push(row.value);
    if (
      row.simulated !== null &&
      row.simulated !== undefined &&
      Number.isFinite(row.simulated)
    ) {
      bucket.sim.push(row.simulated);
    }
  }

  const sortedGroups = Array.from(groupMap.keys()).sort((a, b) => a.localeCompare(b));
  const bins: PkpdVpcBin[] = [];
  const groups: PkpdVpcGroupSummary[] = [];
  let anySimulatedOverall = false;

  for (const grp of sortedGroups) {
    const timeMap = groupMap.get(grp)!;
    const sortedTimes = Array.from(timeMap.keys()).sort((a, b) => a - b);
    const groupBins: PkpdVpcBin[] = [];
    let groupHasSim = false;
    let totalObs = 0;

    for (const time of sortedTimes) {
      const bucket = timeMap.get(time)!;
      const obsSorted = bucket.obs.slice().sort((a, b) => a - b);
      const n = obsSorted.length;
      totalObs += n;

      const obsMean = obsSorted.reduce((sum, v) => sum + v, 0) / n;
      const obsP5 = linearPercentile(obsSorted, 0.05);
      const obsP50 = linearPercentile(obsSorted, 0.5);
      const obsP95 = linearPercentile(obsSorted, 0.95);

      const hasSim = bucket.sim.length > 0;
      let simP5 = obsP5;
      let simP50 = obsP50;
      let simP95 = obsP95;
      if (hasSim) {
        groupHasSim = true;
        anySimulatedOverall = true;
        const simSorted = bucket.sim.slice().sort((a, b) => a - b);
        simP5 = linearPercentile(simSorted, 0.05);
        simP50 = linearPercentile(simSorted, 0.5);
        simP95 = linearPercentile(simSorted, 0.95);
      }

      const bin: PkpdVpcBin = {
        group: grp,
        time,
        n,
        obsP5,
        obsP50,
        obsP95,
        obsMean,
        simP5,
        simP50,
        simP95,
        hasSimulated: hasSim
      };
      groupBins.push(bin);
      bins.push(bin);
    }

    let cmax = -Infinity;
    let tmax = 0;
    for (const b of groupBins) {
      if (b.obsP50 > cmax) {
        cmax = b.obsP50;
        tmax = b.time;
      }
    }
    if (!Number.isFinite(cmax)) {
      cmax = 0;
      tmax = 0;
    }

    let aucLast = 0;
    for (let i = 1; i < groupBins.length; i++) {
      const prev = groupBins[i - 1];
      const curr = groupBins[i];
      aucLast += 0.5 * (prev.obsP50 + curr.obsP50) * (curr.time - prev.time);
    }

    groups.push({
      group: grp,
      nObs: totalObs,
      nTimeBins: groupBins.length,
      cmax,
      tmax,
      aucLast,
      hasSimulated: groupHasSim
    });
  }

  return {
    bins,
    groups,
    hasSimulated: anySimulatedOverall
  };
}

function classifySpiderResponse(bestPctChange: number, maxPctChange: number): SpiderResponse {
  if (bestPctChange <= -100) return "CR";
  if (bestPctChange <= -30) return "PR";
  if (maxPctChange >= 20) return "PD";
  return "SD";
}

/**
 * Builds normalized oncology spider plot trajectories anchored at (time=0, pctChange=0)
 * when absent, and classifies each subject's best overall response (CR/PR/SD/PD)
 * along with ORR% and PD% summary metrics.
 */
export function computeOncologySpider(rows: SpiderInputRow[]): OncologySpiderResult {
  const emptyCounts: Record<SpiderResponse, number> = { CR: 0, PR: 0, SD: 0, PD: 0 };
  if (!Array.isArray(rows) || rows.length === 0) {
    return {
      trajectories: [],
      summary: {
        nSubjects: 0,
        orrPct: 0,
        pdPct: 0,
        responseCounts: emptyCounts
      }
    };
  }

  const subjectMap = new Map<string, { group: string; points: SpiderPoint[] }>();

  for (const row of rows) {
    if (typeof row.subject !== "string") continue;
    const subject = row.subject.trim();
    if (!subject) continue;
    if (!Number.isFinite(row.time) || !Number.isFinite(row.pctChange)) continue;

    let entry = subjectMap.get(subject);
    if (!entry) {
      entry = { group: normalizeGroup(row.group), points: [] };
      subjectMap.set(subject, entry);
    } else if (entry.group === "All" && row.group) {
      entry.group = normalizeGroup(row.group);
    }
    entry.points.push({ time: row.time, pctChange: row.pctChange });
  }

  const sortedSubjects = Array.from(subjectMap.keys()).sort((a, b) => a.localeCompare(b));
  const trajectories: SpiderTrajectory[] = [];
  const responseCounts: Record<SpiderResponse, number> = { CR: 0, PR: 0, SD: 0, PD: 0 };

  for (const subject of sortedSubjects) {
    const entry = subjectMap.get(subject)!;
    const points = entry.points.slice().sort((a, b) => a.time - b.time);

    const hasBaseline = points.some((pt) => Math.abs(pt.time) < 1e-12);
    let anchoredBaseline = false;
    if (!hasBaseline) {
      points.push({ time: 0, pctChange: 0 });
      points.sort((a, b) => a.time - b.time);
      anchoredBaseline = true;
    }

    let bestPctChange = Infinity;
    let maxPctChange = -Infinity;
    for (const pt of points) {
      if (pt.pctChange < bestPctChange) bestPctChange = pt.pctChange;
      if (pt.pctChange > maxPctChange) maxPctChange = pt.pctChange;
    }
    const lastPctChange = points[points.length - 1].pctChange;
    const response = classifySpiderResponse(bestPctChange, maxPctChange);
    responseCounts[response] += 1;

    trajectories.push({
      subject,
      group: entry.group,
      points,
      anchoredBaseline,
      bestPctChange,
      maxPctChange,
      lastPctChange,
      response
    });
  }

  const nSubjects = trajectories.length;
  const orrCount = responseCounts.CR + responseCounts.PR;
  const orrPct = nSubjects > 0 ? (orrCount / nSubjects) * 100 : 0;
  const pdPct = nSubjects > 0 ? (responseCounts.PD / nSubjects) * 100 : 0;

  return {
    trajectories,
    summary: {
      nSubjects,
      orrPct,
      pdPct,
      responseCounts
    }
  };
}
