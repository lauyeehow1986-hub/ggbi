# Clinical v4 Mathematical & Regulatory Reference (Workstream A)

## 1. Aalen–Johansen Cumulative Incidence Function (Competing Risks)
At distinct event times $t_1 < t_2 < \dots < t_M$ with $n_j$ subjects at risk just before $t_j$, $d_{kj}$ events of cause $k$, and $d_{\bullet j} = \sum_c d_{cj}$ total events of all causes:
- Overall event-free survival just before $t_j$:
  $$\hat{S}(t_{j-1}) = \prod_{l < j} \left(1 - \frac{d_{\bullet l}}{n_l}\right)$$
- Cause-$k$ Cumulative Incidence Function (CIF):
  $$\hat{F}_k(t) = \sum_{t_j \le t} \hat{S}(t_{j-1}) \frac{d_{kj}}{n_j}$$

## 2. Restricted Mean Survival Time (RMST, `survRM2`)
For truncation horizon $\tau > 0$:
$$\widehat{\text{RMST}}(\tau) = \int_0^\tau \hat{S}(t)\,dt = \sum_{j=0}^{m-1} \hat{S}(t_j)\,(t_{j+1} - t_j)$$
where $0 = t_0 < t_1 < \dots < t_m = \tau$.
- Greenwood-derived variance (Irwin / Uno `survRM2`):
  $$\widehat{\text{Var}}\bigl(\widehat{\text{RMST}}(\tau)\bigr) = \sum_{t_j < \tau} \left(\int_{t_j}^\tau \hat{S}(u)\,du\right)^2 \frac{d_j}{n_j(n_j - d_j)}$$
- Two-arm contrast: $\Delta = \widehat{\text{RMST}}_1(\tau) - \widehat{\text{RMST}}_0(\tau)$, $\text{SE}(\Delta) = \sqrt{V_1 + V_0}$, $z = \Delta / \text{SE}(\Delta)$, $p = 2(1 - \Phi(|z|))$.

## 3. Clinical Calibration & Vickers Decision Curve Analysis (DCA)
- **Brier Score**: $\text{BS} = \frac{1}{N}\sum_{i=1}^N (y_i - \hat{p}_i)^2$.
- **Calibration-in-the-Large (Intercept $a$) & Slope ($b$)**: Logistic regression $\text{logit}(P(Y=1)) = a + b\cdot\text{logit}(\hat{p})$ solved by IRLS (Newton–Raphson). Ideal: $a = 0, b = 1$.
- **Integrated Calibration Index (ICI)**: Weighted mean absolute difference $\frac{1}{N}\sum_i |\hat{p}_i - \hat{p}_{i,\text{obs}}|$ across smoothed calibration bins.
- **Decision Curve Net Benefit (Vickers & Elkin 2006)**: At threshold probability $p_t \in (0, 1)$,
  $$\text{NB}_{\text{model}}(p_t) = \frac{\text{TP}(p_t)}{N} - \frac{\text{FP}(p_t)}{N}\cdot\frac{p_t}{1 - p_t}$$
  $$\text{NB}_{\text{all}}(p_t) = \pi - (1 - \pi)\frac{p_t}{1 - p_t}, \qquad \text{NB}_{\text{none}}(p_t) = 0$$
  where $\pi = \bar{y}$ is outcome prevalence.

## 4. 4PL / 5PL Hill Dose-Response Curve (Rodbard 1974 / `drc`)
$$y(x) = \text{bottom} + \frac{\text{top} - \text{bottom}}{\left(1 + \left(\frac{x}{\text{EC}_{50}}\right)^{H}\right)^s}$$
($s = 1$ for 4PL; $s > 0$ asymmetry for 5PL). Relative $\text{IC}_{10}/\text{IC}_{90}$ for 4PL: $\text{IC}_F = \text{EC}_{50} \left(\frac{F}{100-F}\right)^{1/H}$; potency $\text{pIC}_{50} = -\log_{10}(\text{IC}_{50\text{ in M}})$.
