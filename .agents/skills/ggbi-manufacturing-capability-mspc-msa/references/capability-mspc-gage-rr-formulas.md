# Capability, Multivariate SPC & Gage R&R Reference (Workstream B)

## 1. Normal & Non-Normal Process Capability (NIST 6.1.6 / ISO 7870)
- **Within-subgroup (Short-Term)**: $\hat{\sigma}_w = \overline{\text{MR}}/d_2(2)$ (individuals) or $\bar{R}/d_2(n)$ (subgroups).
  $$C_p = \frac{\text{USL} - \text{LSL}}{6\hat{\sigma}_w}, \quad C_{pk} = \min\!\left(\frac{\text{USL}-\bar{x}}{3\hat{\sigma}_w},\; \frac{\bar{x}-\text{LSL}}{3\hat{\sigma}_w}\right), \quad C_{pm} = \frac{\text{USL}-\text{LSL}}{6\sqrt{\hat{\sigma}_w^2 + (\bar{x}-T)^2}}$$
- **Overall (Long-Term)**: $\hat{\sigma}_o = s$ (sample SD of all $N$ observations) gives $P_p, P_{pk}$.
- **Box–Cox Power Transform**: For strictly positive $y > 0$ (add shift $c$ to all $y$, LSL, USL if $\min \le 0$):
  $$y^{(\lambda)} = \begin{cases} (y^\lambda - 1)/\lambda & \lambda \neq 0 \\ \ln(y) & \lambda = 0 \end{cases}$$
  Maximize profile log-likelihood $\ell(\lambda) = -\frac{N}{2}\ln\bigl(\hat{\sigma}^2(y^{(\lambda)})\bigr) + (\lambda - 1)\sum \ln(y_i)$ over $\lambda \in [-3, 3]$. If $\lambda < 0$, swap transformed bounds $(\text{LSL}_t, \text{USL}_t) \leftarrow (\text{USL}_t, \text{LSL}_t)$.
- **Clements / NIST Non-Parametric Percentile Method**:
  $$C_{np} = \frac{\text{USL} - \text{LSL}}{p_{0.99865} - p_{0.00135}}, \quad C_{npk} = \min\!\left(\frac{\text{USL} - p_{0.50}}{p_{0.99865} - p_{0.50}},\; \frac{p_{0.50} - \text{LSL}}{p_{0.50} - p_{0.00135}}\right)$$

## 2. Hotelling's $T^2$, MYT Decomposition & MEWMA
Given $m$ Phase I in-control observations of $p$ variables with sample mean $\bar{\mathbf{x}}$ and covariance $\mathbf{S}$:
- Statistic: $T_i^2 = (\mathbf{x}_i - \bar{\mathbf{x}})^T \mathbf{S}^{-1} (\mathbf{x}_i - \bar{\mathbf{x}})$.
- **Phase I UCL (Beta distribution)**: $\text{UCL}_{\text{I}} = \frac{(m - 1)^2}{m}\, B_{1-\alpha}\!\left(\frac{p}{2},\; \frac{m - p - 1}{2}\right)$.
- **Phase II UCL ($F$-distribution)**: $\text{UCL}_{\text{II}} = \frac{p(m + 1)(m - 1)}{m^2 - mp}\, F_{1-\alpha}(p,\; m - p)$.
- **Mason–Tracy–Young (MYT) Telescoping Decomposition**:
  $$T^2 = T_1^2 + T_{2 \cdot 1}^2 + \dots + T_{p \cdot 1,\dots,p-1}^2, \qquad T_{j \cdot 1,\dots,j-1}^2 = T_{(1\dots j)}^2 - T_{(1\dots j-1)}^2$$
- **Lowry (1992) MEWMA** ($0 < r \le 1$, $\mathbf{z}_0 = \bar{\mathbf{x}}$):
  $$\mathbf{z}_t = r\mathbf{x}_t + (1-r)\mathbf{z}_{t-1}, \quad \Sigma_{z_t} = \frac{r}{2-r}\bigl[1 - (1-r)^{2t}\bigr]\mathbf{S}, \quad T_{\text{MEWMA}, t}^2 = (\mathbf{z}_t - \bar{\mathbf{x}})^T \Sigma_{z_t}^{-1} (\mathbf{z}_t - \bar{\mathbf{x}})$$

## 3. Crossed Gage R&R Two-Way ANOVA (AIAG MSA 4th Ed.)
For $p$ parts, $o$ operators, $r$ replicates ($N = p \cdot o \cdot r$):
- Full model: $\hat{\sigma}^2_{\text{Repeat}} = \text{MS}_E$, $\hat{\sigma}^2_{\text{Int}} = \max(0, (\text{MS}_{OP} - \text{MS}_E)/r)$, $\hat{\sigma}^2_{\text{Op}} = \max(0, (\text{MS}_O - \text{MS}_{OP})/(pr))$, $\hat{\sigma}^2_{\text{Part}} = \max(0, (\text{MS}_P - \text{MS}_{OP})/(or))$.
- Reduced model (when interaction $p > \alpha_{\text{lim}}$): pool $\text{SS}_{OP} + \text{SS}_E$ into $\text{MS}_{E,\text{pool}}$ with $\text{df} = (o-1)(p-1) + po(r-1)$.
- $\sigma_{GRR} = \sqrt{\sigma^2_{\text{Repeat}} + \sigma^2_{\text{Op}} + \sigma^2_{\text{Int}}}$, $\sigma_{\text{Total}} = \sqrt{\sigma^2_{GRR} + \sigma^2_{\text{Part}}}$.
- `%Contribution` $= 100\,\sigma^2_{GRR}/\sigma^2_{\text{Total}}$, `%StudyVar` $= 100\,\sigma_{GRR}/\sigma_{\text{Total}}$, `%Tolerance` $= 100 \cdot 6\sigma_{GRR}/(\text{USL}-\text{LSL})$, `ndc` $= \lfloor 1.41\,\sigma_{\text{Part}}/\sigma_{GRR} \rfloor$ (AIAG acceptable: `%StudyVar < 10%` and `ndc >= 5`).
