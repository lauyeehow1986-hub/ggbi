---
name: ggbi-manufacturing-capability-mspc-msa
description: Implement and verify Manufacturing Process Capability (normal Cp/Cpk/Pp/Ppk/Cpm + non-normal Box-Cox and Clements percentile), Multivariate SPC (Hotelling T2 Phase I/II + Mason-Tracy-Young variable decomposition + MEWMA via ml-matrix), and Crossed Gage R&R Two-Way ANOVA (MSA 6-pack + AIAG ndc >= 5) in pure TypeScript for Power BI.
---

# ggBI Manufacturing Capability, MSPC & MSA Skill (Workstream B)

## Scope
Delivers Presets 24–26 (`packages/ggbi-spc/`) aligned with ISO 7870, AIAG MSA 4th Ed., IATF 16949, AS9100, and NIST/SEMATECH e-Handbook Section 6.

## Mandatory Reference Manual
Read `references/capability-mspc-gage-rr-formulas.md` before coding.

## Critical Guardrails
1. **Stability & Stratification Before Capability**: Always compare within-subgroup $C_{pk}$ against overall $P_{pk}$ and check for bimodality/special causes; display a visible non-blocking warning if $P_{pk} < 0.85 \cdot C_{pk}$ so users stratify multi-cavity/multi-line data before transforming.
2. **Box–Cox Negative-$\lambda$ Bound Guard**: When transforming positive-shifted data with $\lambda < 0$, the transformation reverses ordering — ALWAYS swap `LSL_t` and `USL_t` when $\lambda < 0$ so $C_p/C_{pk}$ never turn spuriously negative.
3. **Hotelling $T^2$ Matrix Regularization & MYT Reconciliation**: Require Phase I sample size $m > p$ variables; verify exact telescoping reconciliation $\sum_{j=1}^p T^2_{\text{MYT},j} = T^2$ within `< 1e-6`.
4. **Crossed Gage R&R Interaction Pooling**: Support configurable $\alpha_{\text{lim}}$ (default `0.25` Minitab / `0.05` `SixSigma::ss.rr`) to automatically pool non-significant Operator×Part interaction into Repeatability; clamp negative variance components to `0`; truncate `ndc = Math.floor(1.41 * sigmaPart / sigmaGRR)`.
