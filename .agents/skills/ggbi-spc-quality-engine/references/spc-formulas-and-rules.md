# SPC Formulas, Constants, Nelson Rules, Anhøj Rules & NHS MDC Icons

## 1. Shewhart Control Charts (Montgomery / NIST e-Handbook)
- **XmR (Individuals & Moving Range)**:
  - $\text{MR}_i = |x_i - x_{i-1}|$ ($i \ge 2$), $\overline{\text{MR}} = \frac{1}{n-1}\sum \text{MR}_i$, $d_2(2) = 1.128379$.
  - $\hat{\sigma} = \overline{\text{MR}} / 1.128379$.
  - Individuals limits: $\text{CL} = \bar{x}$, $\text{UCL}/\text{LCL} = \bar{x} \pm 3\hat{\sigma} \approx \bar{x} \pm 2.659\,\overline{\text{MR}}$.
  - Moving Range limits: $\text{CL}_{MR} = \overline{\text{MR}}$, $\text{UCL}_{MR} = D_4(2)\,\overline{\text{MR}} = 3.267\,\overline{\text{MR}}$, $\text{LCL}_{MR} = 0$.
- **Classic $p$ & $u$ Charts**:
  - $p_i = d_i / n_i$, $\bar{p} = \sum d_i / \sum n_i$, $\sigma_{p,i} = \sqrt{\bar{p}(1-\bar{p})/n_i}$, limits $= \text{clamp}_{[0,1]}(\bar{p} \pm 3\sigma_{p,i})$.
  - $u_i = c_i / n_i$, $\bar{u} = \sum c_i / \sum n_i$, $\sigma_{u,i} = \sqrt{\bar{u}/n_i}$, limits $= \max(0, \bar{u} \pm 3\sigma_{u,i})$.
- **Laney $p'$ & Laney $u'$ (Overdispersion / Underdispersion Correction, Laney 2002)**:
  - Standardize each point against its within-sample model SE: $z_i = (y_i - \bar{y}) / \sigma_{y,i}$.
  - Compute average moving range of $z_i$: $\overline{\text{MR}}_z = \frac{1}{k-1}\sum |z_i - z_{i-1}|$.
  - Dispersion factor: $\sigma_z = \overline{\text{MR}}_z / 1.128379$.
  - Adjusted limits: $\bar{y} \pm 3 \cdot \sigma_z \cdot \sigma_{y,i}$ (clamped to $[0,1]$ for $p'$, floored at $0$ for $u'$).

## 2. Small-Shift Charts (EWMA & Tabular CUSUM)
- **EWMA** (weight $0 < \lambda \le 1$, typically $0.2$; limit multiplier $L$, typically $2.7$–$3.0$):
  - $z_0 = T$ (target or baseline mean $\bar{x}$), $z_i = \lambda x_i + (1 - \lambda) z_{i-1}$.
  - Exact time-varying control limits:
    $$\text{UCL}_i, \text{LCL}_i = T \pm L \cdot \hat{\sigma} \sqrt{\frac{\lambda}{2 - \lambda}\bigl[1 - (1 - \lambda)^{2i}\bigr]}$$
- **Tabular CUSUM** (standardized allowance $k = 0.5$, decision interval $h = 4$ or $5$):
  - $z_t = (x_t - \mu_0) / \hat{\sigma}$, $C_0^+ = C_0^- = 0$.
  - $C_t^+ = \max(0,\; C_{t-1}^+ + z_t - k)$, $\quad C_t^- = \max(0,\; C_{t-1}^- - z_t - k)$.
  - Strict signal convention: signal when $C_t^+ > h$ (upward shift) or $C_t^- > h$ (downward shift).

## 3. Special-Cause Rule Sets
### All 8 Nelson Rules (Nelson 1984)
1. **Rule 1**: 1 point beyond $\pm 3\sigma$ (outside UCL/LCL).
2. **Rule 2**: 9 (or 8 for Western Electric / 7 for NHS MDC) consecutive points on the same side of CL.
3. **Rule 3**: 6 consecutive points strictly increasing or strictly decreasing (trend).
4. **Rule 4**: 14 consecutive points alternating up and down (oscillation).
5. **Rule 5**: 2 of 3 consecutive points beyond $\pm 2\sigma$ on the same side of CL.
6. **Rule 6**: 4 of 5 consecutive points beyond $\pm 1\sigma$ on the same side of CL.
7. **Rule 7**: 15 consecutive points within $\pm 1\sigma$ of CL (stratification / too little variation).
8. **Rule 8**: 8 consecutive points in a row outside $\pm 1\sigma$ on either side (mixture).

### Anhøj Run-Chart Rules (`qicharts2` — Distribution-Free)
Let $n_{\text{useful}}$ be the count of points not exactly equal to the median:
- **Longest Run (Shift)**: Upper critical run length $\text{maxRun} = \lfloor \log_2(n_{\text{useful}}) \rfloor + 3$. Signals if longest run on one side of median $\ge \text{maxRun}$.
- **Too Few Crossings**: Number of median crossings $C$ follows $\text{Binomial}(n_{\text{useful}} - 1, 0.5)$. Signals if $C < \text{qbinom}(0.05, n_{\text{useful}} - 1, 0.5)$.

## 4. NHS Making Data Count (MDC) Icons
- **Variation Icon**: Evaluates latest point/phase rules + `improvementDirection` -> `common_cause` (grey C), `special_improving_high` / `special_improving_low` (blue H/L), `special_concern_high` / `special_concern_low` (orange H/L), `special_neither` (purple).
- **Assurance Icon** (when `targetValue` is set):
  - `pass` (blue P): Entire control band $[\text{LCL}, \text{UCL}]$ is on the favorable side of `targetValue`.
  - `fail` (orange F): Entire control band is on the unfavorable side of `targetValue`.
  - `hit_or_miss` (grey ?): `targetValue` falls between $\text{LCL}$ and $\text{UCL}$ (process cannot consistently meet target without redesign).
