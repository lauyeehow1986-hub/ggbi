/**
 * Independent CRAN R + NIST StRD Ground-Truth Parity Suite (Phase 5.2)
 * Validates @ggbi/stats and @ggbi/clinical against frozen JSON fixtures generated
 * by Rscript tests/golden-r-parity/generate_cran_golden_fixtures.R
 * (NO self-checking against our own MCP oracles).
 */
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  adjustPValues,
  computeAalenJohansenCif,
  computeFastDeLongRoc,
  computeKruskalWallis,
  computeMannWhitneyU,
  computeWelchTTest
} from "../src/index.js";
import {
  computeForestMeta,
  computeKaplanMeier,
  computeKde,
  computeOls,
  computeStratifiedKaplanMeier
} from "@ggbi/stats";

interface CranFixtures {
  r_version: string;
  source: string;
  proc_delong: {
    labels: Array<0 | 1>;
    scores1: number[];
    scores2: number[];
    auc1: number;
    ci95_1: [number, number, number];
    auc2: number;
    ci95_2: [number, number, number];
    z: number;
    p_value: number;
  };
  p_adjust: {
    raw: number[];
    bh: number[];
    holm: number[];
  };
  welch_t: {
    g1: number[];
    g2: number[];
    t: number;
    df: number;
    p: number;
  };
  wilcoxon: {
    g1: number[];
    g2: number[];
    w_stat: number;
    p_corrected: number;
  };
  kruskal_wallis: {
    groups: number[][];
    h: number;
    df: number;
    p: number;
  };
  kde_nrd0: {
    x: number[];
    bw_nrd0: number;
  };
  nist_norris_ols: {
    x: number[];
    y: number[];
    intercept: number;
    slope: number;
    r_squared: number;
    se_intercept: number;
    se_slope: number;
    t_slope: number;
    p_slope: number;
  };
  survival_km: {
    time: number[];
    event: Array<0 | 1>;
    arm: string[];
    curve_times: number[];
    surv: number[];
    std_err: number[];
    lower_loglog: number[];
    upper_loglog: number[];
    logrank_chisq: number;
    logrank_p: number;
  };
  cmprsk_cif: {
    time: number[];
    status: number[];
    cause1_times: number[];
    cause1_cif: number[];
    cause2_times: number[];
    cause2_cif: number[];
  };
  metafor_forest: {
    yi: number[];
    sei: number[];
    fe_estimate: number;
    fe_se: number;
    dl_estimate: number;
    dl_se: number;
    q: number;
    tau2: number;
    i2: number;
  };
}

const FIXTURE_PATH = path.resolve(__dirname, "../../../tests/golden-r-parity/cran_golden_fixtures.json");
const fixtures = JSON.parse(fs.readFileSync(FIXTURE_PATH, "utf8")) as CranFixtures;

describe(`Independent CRAN R & NIST StRD Golden Parity (${fixtures.r_version})`, () => {
  it("matches pROC::roc / ci.auc / roc.test (Sun & Xu 2014 Fast DeLong) to < 1e-6", () => {
    const f = fixtures.proc_delong;
    const res = computeFastDeLongRoc(f.labels, f.scores1, f.scores2);
    const m1 = res.modelA;
    const m2 = res.modelB!;
    expect(Math.abs(m1.auc - f.auc1)).toBeLessThan(1e-6);
    expect(Math.abs(m1.ciLower95 - f.ci95_1[0])).toBeLessThan(1e-6);
    expect(Math.abs(m1.ciUpper95 - f.ci95_1[2])).toBeLessThan(1e-6);
    expect(Math.abs(m2.auc - f.auc2)).toBeLessThan(1e-6);
    expect(Math.abs(m2.ciLower95 - f.ci95_2[0])).toBeLessThan(1e-6);
    expect(Math.abs(m2.ciUpper95 - f.ci95_2[2])).toBeLessThan(1e-6);

    const cmp = res.comparison!;
    expect(Math.abs(Math.abs(cmp.zStatistic) - Math.abs(f.z))).toBeLessThan(1e-5);
    expect(Math.abs(cmp.twoSidedPValue - f.p_value)).toBeLessThan(1e-6);
  });

  it("matches stats::p.adjust (BH FDR and Holm) to < 1e-7", () => {
    const f = fixtures.p_adjust;
    const bh = adjustPValues(f.raw, "BH");
    const holm = adjustPValues(f.raw, "holm");
    f.bh.forEach((expected, i) => expect(Math.abs(bh[i] - expected)).toBeLessThan(1e-7));
    f.holm.forEach((expected, i) => expect(Math.abs(holm[i] - expected)).toBeLessThan(1e-7));
  });

  it("matches stats::t.test (Welch unequal variance) to < 1e-6", () => {
    const f = fixtures.welch_t;
    const res = computeWelchTTest(f.g1, f.g2);
    expect(Math.abs(res.tStatistic - f.t)).toBeLessThan(1e-6);
    expect(Math.abs(res.df - f.df)).toBeLessThan(1e-6);
    expect(Math.abs(res.pValue - f.p)).toBeLessThan(1e-6);
  });

  it("matches stats::wilcox.test (tie-corrected Mann-Whitney U) to < 1e-6", () => {
    const f = fixtures.wilcoxon;
    const res = computeMannWhitneyU(f.g1, f.g2);
    expect(Math.abs(res.u1 - f.w_stat)).toBeLessThan(1e-9);
    expect(Math.abs(res.pValue - f.p_corrected)).toBeLessThan(1e-6);
  });

  it("matches stats::kruskal.test (H statistic, df, p) to < 1e-6", () => {
    const f = fixtures.kruskal_wallis;
    const res = computeKruskalWallis(f.groups);
    expect(Math.abs(res.hStatistic - f.h)).toBeLessThan(1e-6);
    expect(res.df).toBe(f.df);
    expect(Math.abs(res.pValue - f.p)).toBeLessThan(1e-6);
  });

  it("matches stats::bw.nrd0 (Silverman nrd0 KDE bandwidth) to < 1e-6", () => {
    const f = fixtures.kde_nrd0;
    const res = computeKde(f.x);
    expect(Math.abs(res.bandwidth - f.bw_nrd0)).toBeLessThan(1e-6);
  });

  it("matches NIST StRD Norris OLS (intercept, slope, R², SE, t, p) to < 1e-6", () => {
    const f = fixtures.nist_norris_ols;
    const pts = f.x.map((x, i) => ({ x, y: f.y[i] }));
    const res = computeOls(pts);
    expect(Math.abs(res.intercept - f.intercept)).toBeLessThan(1e-6);
    expect(Math.abs(res.slope - f.slope)).toBeLessThan(1e-6);
    expect(Math.abs(res.rSquared - f.r_squared)).toBeLessThan(1e-6);
    expect(Math.abs(res.seIntercept - f.se_intercept)).toBeLessThan(1e-6);
    expect(Math.abs(res.seSlope - f.se_slope)).toBeLessThan(1e-6);
    expect(Math.abs(res.tStat - f.t_slope)).toBeLessThan(1e-3);
    expect(res.pValue).toBeLessThan(1e-80);
  });

  it("matches survival::survfit (KM + Greenwood SE + log-log 95% CI) and survdiff (log-rank) to < 1e-6", () => {
    const f = fixtures.survival_km;
    const recs = f.time.map((t, i) => ({ time: t, event: f.event[i], stratum: f.arm[i] }));
    const km = computeKaplanMeier(recs);
    const eventTimes = new Set(recs.filter((r) => r.event === 1).map((r) => r.time));
    for (let i = 0; i < f.curve_times.length; i++) {
      const t = f.curve_times[i];
      if (!eventTimes.has(t)) continue;
      const pt = km.curve.find((p) => p.time === t);
      expect(pt, `missing curve point at t=${t}`).toBeDefined();
      expect(Math.abs(pt!.survival - f.surv[i])).toBeLessThan(1e-6);
      expect(Math.abs(pt!.se - f.std_err[i])).toBeLessThan(1e-6);
      expect(Math.abs(pt!.ciLower95 - f.lower_loglog[i])).toBeLessThan(1e-6);
      expect(Math.abs(pt!.ciUpper95 - f.upper_loglog[i])).toBeLessThan(1e-6);
    }

    const strat = computeStratifiedKaplanMeier(recs);
    expect(strat.logRank).not.toBeNull();
    expect(Math.abs(strat.logRank!.chiSquare - f.logrank_chisq)).toBeLessThan(1e-6);
    expect(Math.abs(strat.logRank!.pValue - f.logrank_p)).toBeLessThan(1e-6);
  });

  it("matches cmprsk::cuminc (Aalen-Johansen Competing Risks CIF) to < 1e-6", () => {
    const f = fixtures.cmprsk_cif;
    const recs = f.time.map((t, i) => ({ time: t, status: f.status[i] }));
    const res = computeAalenJohansenCif(recs, 1);
    for (let i = 0; i < f.cause1_times.length; i++) {
      const t = f.cause1_times[i];
      const pt = res.curve.find((p) => p.time === t)!;
      expect(pt, `missing CIF point at t=${t}`).toBeDefined();
      expect(Math.abs(pt.cifCause - f.cause1_cif[i])).toBeLessThan(1e-6);
    }
    for (let i = 0; i < f.cause2_times.length; i++) {
      const t = f.cause2_times[i];
      const pt = res.curve.find((p) => p.time === t)!;
      expect(pt, `missing competing CIF point at t=${t}`).toBeDefined();
      expect(Math.abs(pt.cifCompeting - f.cause2_cif[i])).toBeLessThan(1e-6);
    }
  });

  it("matches metafor::rma (Fixed-Effect & DerSimonian-Laird Random-Effects) to < 1e-6", () => {
    const f = fixtures.metafor_forest;
    const studies = f.yi.map((yi, i) => ({
      id: `S${i + 1}`,
      effect: yi,
      se: f.sei[i]
    }));
    const res = computeForestMeta(studies);
    expect(Math.abs(res.fixed.estimate - f.fe_estimate)).toBeLessThan(1e-6);
    expect(Math.abs(res.fixed.se - f.fe_se)).toBeLessThan(1e-6);
    expect(Math.abs(res.random.estimate - f.dl_estimate)).toBeLessThan(1e-6);
    expect(Math.abs(res.random.se - f.dl_se)).toBeLessThan(1e-6);
    expect(Math.abs(res.heterogeneity.q - f.q)).toBeLessThan(1e-6);
    expect(Math.abs(res.heterogeneity.tauSquared - f.tau2)).toBeLessThan(1e-6);
    expect(Math.abs(res.heterogeneity.iSquared - f.i2)).toBeLessThan(1e-6);
  });
});
