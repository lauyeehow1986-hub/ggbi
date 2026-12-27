# Independent CRAN Ground-Truth Fixture Generator (Phase 5.2)
# Run with R (>= 4.2) to freeze reference JSON vectors for Vitest (< 1e-6 parity):
#   Rscript tests/golden-r-parity/generate_cran_golden_fixtures.R

suppressPackageStartupMessages({
  library(jsonlite)
  library(survival)
})

out <- list(
  r_version = R.version.string,
  source = "Independent CRAN R packages (stats, survival, pROC, cmprsk, metafor) + NIST StRD Norris"
)

# 1. pROC Fast DeLong (Sun & Xu 2014) + correlated two-model comparison
if (requireNamespace("pROC", quietly = TRUE)) {
  labels <- c(0,0,0,0,0,0,0,0,1,1,1,1,1,1,1,1)
  scores1 <- c(0.10,0.22,0.35,0.40,0.55,0.62,0.28,0.45,0.48,0.68,0.74,0.81,0.90,0.95,0.60,0.77)
  scores2 <- c(0.05,0.18,0.30,0.32,0.58,0.49,0.20,0.38,0.52,0.79,0.85,0.88,0.93,0.98,0.72,0.84)
  r1 <- pROC::roc(labels, scores1, quiet = TRUE, direction = "<")
  r2 <- pROC::roc(labels, scores2, quiet = TRUE, direction = "<")
  ci1 <- as.numeric(pROC::ci.auc(r1, method = "delong"))
  ci2 <- as.numeric(pROC::ci.auc(r2, method = "delong"))
  rt <- pROC::roc.test(r1, r2, method = "delong", paired = TRUE)
  out$proc_delong <- list(
    labels = labels,
    scores1 = scores1,
    scores2 = scores2,
    auc1 = as.numeric(pROC::auc(r1)),
    ci95_1 = ci1,
    auc2 = as.numeric(pROC::auc(r2)),
    ci95_2 = ci2,
    z = unname(as.numeric(rt$statistic)),
    p_value = as.numeric(rt$p.value)
  )
}

# 2. Benjamini-Hochberg & Holm p.adjust
raw_p <- c(0.001, 0.008, 0.039, 0.041, 0.042, 0.06, 0.074, 0.205)
out$p_adjust <- list(
  raw = raw_p,
  bh = stats::p.adjust(raw_p, method = "BH"),
  holm = stats::p.adjust(raw_p, method = "holm")
)

# 3. Welch t-test
g1 <- c(10.2, 11.4, 9.8, 12.1, 10.9, 11.0)
g2 <- c(13.5, 14.1, 12.8, 15.0, 13.9, 14.4)
wt <- stats::t.test(g1, g2, var.equal = FALSE)
out$welch_t <- list(
  g1 = g1,
  g2 = g2,
  t = unname(as.numeric(wt$statistic)),
  df = unname(as.numeric(wt$parameter)),
  p = as.numeric(wt$p.value)
)

# 4. Mann-Whitney / Wilcoxon rank-sum (normal approx with tie handling)
m1 <- c(12, 15, 15, 18, 21, 24)
m2 <- c(14, 18, 22, 25, 29, 31)
wx <- suppressWarnings(stats::wilcox.test(m1, m2, exact = FALSE, correct = TRUE))
out$wilcoxon <- list(
  g1 = m1,
  g2 = m2,
  w_stat = unname(as.numeric(wx$statistic)),
  p_corrected = as.numeric(wx$p.value)
)

# 5. Kruskal-Wallis H test (3 groups)
k1 <- c(2.9, 3.0, 2.5, 2.6, 3.2)
k2 <- c(3.8, 2.7, 4.0, 2.4)
k3 <- c(2.8, 3.4, 3.7, 2.2, 2.0)
kw <- stats::kruskal.test(list(k1, k2, k3))
out$kruskal_wallis <- list(
  groups = list(k1, k2, k3),
  h = unname(as.numeric(kw$statistic)),
  df = unname(as.numeric(kw$parameter)),
  p = as.numeric(kw$p.value)
)

# 6. Silverman nrd0 bandwidth (stats::bw.nrd0)
kde_x <- c(1.2, 2.3, 2.5, 3.1, 3.4, 3.9, 4.2, 4.8, 5.1, 6.0, 6.5, 7.2)
out$kde_nrd0 <- list(
  x = kde_x,
  bw_nrd0 = as.numeric(stats::bw.nrd0(kde_x))
)

# 7. NIST StRD Norris linear regression (exact certified dataset)
norris_x <- c(0.2, 337.4, 118.2, 884.6, 10.1, 226.5, 666.3, 996.3, 448.6, 777.0,
              558.2, 0.4, 0.6, 775.5, 666.9, 338.0, 447.5, 11.6, 556.0, 228.1,
              995.8, 887.6, 120.2, 0.3, 0.3, 556.8, 339.1, 887.2, 999.0, 779.0,
              11.1, 118.3, 229.2, 669.1, 448.9, 0.5)
norris_y <- c(0.1, 338.8, 118.1, 888.0, 9.2, 228.1, 668.5, 998.5, 449.1, 778.9,
              559.2, 0.3, 0.1, 778.1, 668.8, 339.3, 448.9, 10.8, 557.7, 228.3,
              998.0, 888.8, 119.6, 0.3, 0.6, 557.6, 339.3, 888.0, 998.5, 778.9,
              10.2, 117.6, 228.9, 668.4, 449.2, 0.2)
fit_ols <- stats::lm(norris_y ~ norris_x)
sm <- summary(fit_ols)
out$nist_norris_ols <- list(
  x = norris_x,
  y = norris_y,
  intercept = unname(coef(fit_ols)[1]),
  slope = unname(coef(fit_ols)[2]),
  r_squared = as.numeric(sm$r.squared),
  se_intercept = unname(sm$coefficients[1, 2]),
  se_slope = unname(sm$coefficients[2, 2]),
  t_slope = unname(sm$coefficients[2, 3]),
  p_slope = unname(sm$coefficients[2, 4])
)

# 8. survival::survfit (Kaplan-Meier + Greenwood) & survival::survdiff (log-rank)
km_time <- c(2, 3, 5, 5, 7, 9, 11, 12, 14, 15, 4, 6, 8, 10, 13, 16, 18, 19, 20, 22)
km_event <- c(1, 1, 1, 0, 1, 0, 1, 1, 0, 1, 1, 0, 1, 0, 1, 0, 1, 0, 1, 0)
km_arm <- c(rep("A", 10), rep("B", 10))
sf_all <- survival::survfit(survival::Surv(km_time, km_event) ~ 1, conf.type = "log-log")
sd_lr <- survival::survdiff(survival::Surv(km_time, km_event) ~ km_arm)
out$survival_km <- list(
  time = km_time,
  event = km_event,
  arm = km_arm,
  curve_times = sf_all$time,
  surv = sf_all$surv,
  std_err = sf_all$std.err * sf_all$surv,
  lower_loglog = sf_all$lower,
  upper_loglog = sf_all$upper,
  logrank_chisq = as.numeric(sd_lr$chisq),
  logrank_p = as.numeric(stats::pchisq(sd_lr$chisq, df = 1, lower.tail = FALSE))
)

# 9. cmprsk::cuminc (Aalen-Johansen CIF)
if (requireNamespace("cmprsk", quietly = TRUE)) {
  cr_time <- c(1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12)
  cr_status <- c(1, 2, 0, 1, 2, 1, 0, 2, 1, 0, 1, 2)
  ci_res <- cmprsk::cuminc(cr_time, cr_status)
  t1 <- unique(cr_time[cr_status == 1])
  t2 <- unique(cr_time[cr_status == 2])
  # Extract step values right at each unique cause-1 / cause-2 event time
  step_at <- function(grp, times) {
    sapply(times, function(t) {
      idx <- max(which(grp$time <= t))
      unname(grp$est[idx])
    })
  }
  out$cmprsk_cif <- list(
    time = cr_time,
    status = cr_status,
    cause1_times = t1,
    cause1_cif = as.numeric(step_at(ci_res[["1 1"]], t1)),
    cause2_times = t2,
    cause2_cif = as.numeric(step_at(ci_res[["1 2"]], t2))
  )
}

# 10. metafor::rma (Fixed-Effect & DerSimonian-Laird Random-Effects)
if (requireNamespace("metafor", quietly = TRUE)) {
  yi <- c(-0.8893, -1.5854, -1.3481, -1.4416, -0.2175, -0.7861, -1.6209, 0.0120, -0.4694, -1.3713, -0.3394, 0.4459, -0.0173)
  sei <- sqrt(c(0.3256, 0.1946, 0.4154, 0.0200, 0.0512, 0.0069, 0.2230, 0.0040, 0.0564, 0.0730, 0.0124, 0.5325, 0.0714))
  fe <- metafor::rma(yi = yi, sei = sei, method = "FE")
  dl <- metafor::rma(yi = yi, sei = sei, method = "DL")
  out$metafor_forest <- list(
    yi = yi,
    sei = sei,
    fe_estimate = as.numeric(fe$beta),
    fe_se = as.numeric(fe$se),
    dl_estimate = as.numeric(dl$beta),
    dl_se = as.numeric(dl$se),
    q = as.numeric(dl$QE),
    tau2 = as.numeric(dl$tau2),
    i2 = as.numeric(dl$I2)
  )
}

write_json(out, "tests/golden-r-parity/cran_golden_fixtures.json", auto_unbox = TRUE, pretty = TRUE, digits = 12)
cat("Wrote tests/golden-r-parity/cran_golden_fixtures.json\n")
cat("Sections:", paste(names(out), collapse = ", "), "\n")
