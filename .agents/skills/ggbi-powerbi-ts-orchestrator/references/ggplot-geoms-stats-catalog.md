# `ggbi-stats` Mathematical & Statistical Reference Catalog

All calculations run in pure TypeScript (`packages/ggbi-stats/`) with zero external dependencies beyond `simple-statistics` and `ml-hclust`.

## 1. Spiegelhalter (2005) Institutional Funnel Plot
Given institutions $i = 1 \dots M$ with observed numerator $O_i$ and denominator/sample size $n_i$:
- **Binomial Proportions** ($p_i = O_i / n_i$, target $\theta_0 = \sum O_i / \sum n_i$):
  - Standard error at precision $n$: $\text{SE}(n) = \sqrt{\frac{\theta_0(1 - \theta_0)}{n}}$
  - Control limits ($z_{95} = 1.959964$, $z_{99.8} = 3.090232$):
    $$L(n), U(n) = \text{clamp}_{[0,1]}\left(\theta_0 \pm z \cdot \sqrt{\phi} \cdot \text{SE}(n)\right)$$
  - Optional exact Clopper–Pearson / interpolated binomial quantiles for small $n$.
- **Poisson Standardized Ratios (SMR = $O_i / E_i$)**:
  - Target $\theta_0 = 1$, $\text{SE}(E) = 1 / \sqrt{E}$ (or Byar's approximation / exact Poisson quantiles).
- **Multiplicative Overdispersion ($\phi$, Spiegelhalter 2005)**:
  - Compute standardized $z_i = (p_i - \theta_0) / \text{SE}(n_i)$.
  - Winsorize extreme 10% tails of $z_i$ (5% each side) to compute $\hat{\phi} = \max\left(1,\; \frac{1}{M}\sum z_{i,\text{win}}^2\right)$.
  - Inflate SE by $\sqrt{\hat{\phi}}$ when `adjustOverdispersion = true`.

## 2. Kernel Density Estimation (`kde.ts`) for Violin, Raincloud, Ridgeline
- **Bandwidth (`nrd0` — R's default Silverman rule)**:
  $$h = 0.9 \cdot \min\left(\hat{\sigma},\; \frac{\text{IQR}}{1.34}\right) \cdot n^{-1/5}$$
- **Gaussian Kernel**:
  $$\hat{f}(x) = \frac{1}{nh}\sum_{i=1}^n \frac{1}{\sqrt{2\pi}} \exp\left(-\frac{(x - x_i)^2}{2h^2}\right)$$
- Evaluate across `gridSize = 128` evenly spaced points over $[\min - 3h, \max + 3h]$; trim tails below `relMinHeight * maxDensity`.

## 3. Hierarchical Clustered Heatmap (`hclust.ts`)
- Matrix $X \in \mathbb{R}^{R \times C}$; optional row/column z-score normalization $z_{rc} = (x_{rc} - \mu_r)/\sigma_r$.
- Distance metrics: Euclidean, Manhattan, Cosine, Correlation distance $d(u, v) = 1 - r(u, v)$.
- Agglomerative clustering (`ml-hclust` AGNES): `ward`, `complete`, `average`, `single`.
- Extract leaf traversal permutation + merge heights to render aligned top & left SVG dendrograms.

## 4. Kaplan-Meier Survival Estimator (`survival.ts`)
- At each distinct event time $t_j$ with $n_j$ at risk and $d_j$ events:
  $$\hat{S}(t) = \prod_{t_j \le t} \left(1 - \frac{d_j}{n_j}\right)$$
- **Greenwood Variance**:
  $$\widehat{\text{Var}}(\hat{S}(t)) = \hat{S}(t)^2 \sum_{t_j \le t} \frac{d_j}{n_j(n_j - d_j)}$$
- **Log–Log Transformed 95% CI** (guaranteed inside $[0, 1]$, matching R `survival::survfit`):
  $$\hat{S}(t)^{\exp(\pm 1.96 \cdot \sigma_{LL})}, \quad \sigma_{LL} = \frac{\sqrt{\sum \frac{d_j}{n_j(n_j-d_j)}}}{|\ln \hat{S}(t)|}$$
- **Log-Rank Test** (2+ strata): Mantzel–Haenszel $\chi^2 = \frac{(O_1 - E_1)^2}{V_1}$ (or multivariate $(O - E)^T V^{-1} (O - E)$) with $\chi^2_{k-1}$ p-value.

## 5. Forest Plot Meta-Analysis (`forest.ts`)
- Study effect $y_i$, variance $v_i = \text{SE}_i^2$, fixed weight $w_i = 1/v_i$.
- Fixed-effect pooled: $\hat{\mu}_{FE} = \frac{\sum w_i y_i}{\sum w_i}$, $\text{SE}_{FE} = \frac{1}{\sqrt{\sum w_i}}$.
- Cochran's $Q = \sum w_i(y_i - \hat{\mu}_{FE})^2$, $I^2 = \max(0, \frac{Q - (k-1)}{Q}) \times 100\%$.
- DerSimonian–Laird $\tau^2 = \max\left(0,\; \frac{Q - (k-1)}{\sum w_i - \frac{\sum w_i^2}{\sum w_i}}\right)$, random weights $w_i^* = 1/(v_i + \tau^2)$.

## 6. Bland-Altman Agreement (`blandAltman.ts`)
- For paired $(a_i, b_i)$: $m_i = (a_i + b_i)/2$, $d_i = a_i - b_i$.
- Mean bias $\bar{d}$, sample SD $s_d$.
- Limits of Agreement: $\text{LoA} = \bar{d} \pm 1.96 s_d$.
- 95% CI of bias: $\bar{d} \pm t_{0.975, n-1} \frac{s_d}{\sqrt{n}}$.
- 95% CI of each LoA: $\text{LoA} \pm t_{0.975, n-1} \cdot s_d \sqrt{\frac{3}{n}}$ (Bland & Altman, 1986).
