# Clinical & Biostatistics Pure-TypeScript Formulas (Track 1)

## 1. Sun & Xu (2014) Fast $O(N \log N)$ DeLong ROC AUC & Covariance
Given $m$ positive (case) scores $X_1 \dots X_m$ and $n$ negative (control) scores $Y_1 \dots Y_n$, let $Z = X \cup Y$ ($N = m + n$):
- Compute mid-ranks $T_Z(\cdot)$ on pooled $Z$, $T_X(\cdot)$ within $X$, and $T_Y(\cdot)$ within $Y$ via $O(N \log N)$ sort + tie-block averaging.
- Placement values (Theorem 1 of Sun & Xu 2014):
  $$V_{10}(X_i) = \frac{T_Z(X_i) - T_X(X_i)}{n}, \qquad V_{01}(Y_j) = 1 - \frac{T_Z(Y_j) - T_Y(Y_j)}{m}$$
- Empirical AUC:
  $$\hat{\theta} = \frac{1}{m}\sum_{i=1}^m V_{10}(X_i)$$
- Unbiased sample variances & DeLong AUC variance:
  $$S_{10} = \frac{1}{m - 1}\sum_{i=1}^m \bigl(V_{10}(X_i) - \hat{\theta}\bigr)^2, \quad S_{01} = \frac{1}{n - 1}\sum_{j=1}^n \bigl(V_{01}(Y_j) - \hat{\theta}\bigr)^2$$
  $$\widehat{\text{Var}}(\hat{\theta}) = \frac{S_{10}}{m} + \frac{S_{01}}{n}, \qquad \text{CI}_{95\%} = \text{clamp}_{[0,1]}\!\left(\hat{\theta} \pm z_{0.975}\sqrt{\widehat{\text{Var}}(\hat{\theta})}\right)$$
- **Correlated Two-Model Comparison** (same cohort evaluated by Model A and Model B):
  $$S_{10}^{(AB)} = \frac{1}{m-1}\sum (V_{10}^A - \hat{\theta}_A)(V_{10}^B - \hat{\theta}_B), \quad S_{01}^{(AB)} = \frac{1}{n-1}\sum (V_{01}^A - \hat{\theta}_A)(V_{01}^B - \hat{\theta}_B)$$
  $$\widehat{\text{Var}}(\hat{\theta}_A - \hat{\theta}_B) = \widehat{\text{Var}}(\hat{\theta}_A) + \widehat{\text{Var}}(\hat{\theta}_B) - 2\left(\frac{S_{10}^{(AB)}}{m} + \frac{S_{01}^{(AB)}}{n}\right)$$
  $$z = \frac{\hat{\theta}_A - \hat{\theta}_B}{\sqrt{\widehat{\text{Var}}(\hat{\theta}_A - \hat{\theta}_B)}}, \qquad p = 2\bigl(1 - \Phi(|z|)\bigr)$$
- **Optimal Youden Threshold**: $t^* = \arg\max_t \bigl(\text{Sensitivity}(t) + \text{Specificity}(t) - 1\bigr)$.

## 2. Automated Significance Brackets (`ggsignif` / `ggpubr`)
- **Welch's Unequal-Variance $t$-test**:
  $$t = \frac{\bar{x}_1 - \bar{x}_2}{\sqrt{s_1^2/n_1 + s_2^2/n_2}}, \qquad \nu = \frac{(s_1^2/n_1 + s_2^2/n_2)^2}{\frac{(s_1^2/n_1)^2}{n_1 - 1} + \frac{(s_2^2/n_2)^2}{n_2 - 1}}$$
- **Mann-Whitney U / Wilcoxon Rank-Sum (with tie correction)**:
  - Pooled mid-ranks $R_1 = \sum \text{rank}(x_i)$, $U_1 = R_1 - \frac{n_1(n_1 + 1)}{2}$, $N = n_1 + n_2$.
  - $\mu_U = \frac{n_1 n_2}{2}$, $\sigma_{\text{ties}} = \sqrt{\frac{n_1 n_2}{12}\left[(N + 1) - \frac{\sum_k (t_k^3 - t_k)}{N(N - 1)}\right]}$.
  - Continuity-corrected $z = \frac{|U_1 - \mu_U| - 0.5}{\sigma_{\text{ties}}}$ (optional toggle matching R `wilcox.test(..., correct=TRUE)`).
- **Kruskal-Wallis $H$ (3+ independent groups)**:
  $$H = \frac{12}{N(N+1)}\sum_{i=1}^g \frac{R_i^2}{n_i} - 3(N+1), \quad C = 1 - \frac{\sum_j (t_j^3 - t_j)}{N^3 - N}, \quad H_{\text{corr}} = \frac{H}{C} \sim \chi^2_{g-1}$$
  - Effect size: $\varepsilon^2 = \frac{H_{\text{corr}} - g + 1}{N - g}$.
- **Benjamini-Hochberg FDR (`p.adjust(..., method="BH")`)**:
  - Sort $p_{(1)} \le \dots \le p_{(m)}$; compute $q_{(i)} = \min\!\left(1,\; \min_{j \ge i} \frac{m \cdot p_{(j)}}{j}\right)$ via backward running minimum; map back to original order.
- **Holm-Bonferroni (`method="holm"`)**:
  - Sort $p_{(1)} \le \dots \le p_{(m)}$; compute $q_{(i)} = \min\!\left(1,\; \max_{j \le i} (m - j + 1) \cdot p_{(j)}\right)$ via forward running maximum.

## 3. Combined Oncology Waterfall + Swimmer Plot
- **Waterfall**: One vertical bar per evaluable patient, sorted ascending by `bestPctChange`, colored by best overall response (CR, PR, SD, PD, NE), dashed horizontal reference lines at `y = -30%` and `y = +20%`.
- **Swimmer**: Synchronized horizontal lanes (`geom_segment`) in identical subject order showing duration on treatment, overlaid with distinct event glyphs (CR star, PR triangle, PD diamond, Death cross, Ongoing right arrow).

## 4. Scientific Journal Palettes (`ggsci` Offline Hex Tables)
- **NPG (Nature)**: `["#E64B35", "#4DBBD5", "#00A087", "#3C5488", "#F39B7F", "#8491B4", "#91D1C2", "#DC0000", "#7E6148", "#B09C85"]`
- **Lancet**: `["#00468B", "#ED0000", "#42B540", "#0099B4", "#925E9F", "#FDAF91", "#AD002A", "#ADB6B6", "#1B1919"]`
- **NEJM**: `["#BC3C29", "#0072B5", "#E18727", "#20854E", "#7876B1", "#6F99AD", "#FFDC91", "#EE4C97"]`
- **JAMA**: `["#374E55", "#DF8F44", "#00A1D5", "#B24745", "#79AF97", "#6A6599", "#80796B"]`
- **JCO**: `["#0073C2", "#EFC000", "#868686", "#CD534C", "#7AA6DC", "#003C67", "#8F7700", "#3B3B3B", "#A73030", "#4A6990"]`
