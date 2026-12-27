---
name: ggbi-clinical-v4-regulatory
description: Implement and verify regulated Clinical & Biostatistics v4 visualizations in pure TypeScript for Power BI (Aalen-Johansen Competing Risks CIF, Restricted Mean Survival Time RMST, TRIPOD+AI Calibration & Vickers Decision Curve Analysis DCA, 4PL/5PL Levenberg-Marquardt Dose-Response curves, CDISC ADaM auto-binding, and GxP/FDA CSA/EMA GCP Rev.1 Qualification Dossier).
---

# ggBI Clinical v4 & GxP/CSA Regulatory Skill (Workstream A)

## Scope
Delivers Presets 21–23 (`packages/ggbi-clinical/`) plus CDISC ADaM auto-mapping and automated GxP / FDA CSA / EMA GCP Rev.1 supplier qualification documentation.

## Mandatory Reference Manual
Read `references/competing-risks-dca-4pl-formulas.md` before coding.

## Engineering & Regulatory Rules
1. **Competing Risks Integrity**: Warn users whenever competing event frequency exceeds 10% and a standard Kaplan–Meier preset is active; compute Aalen–Johansen CIF cleanly without treating competing events as non-informative censoring.
2. **RMST Truncation Transparency**: Always display the exact truncation horizon $\tau$ (default = minimum of max observed follow-up across arms, per `survRM2`), individual arm RMST + 95% CI, RMST difference, and p-value.
3. **TRIPOD+AI Calibration & DCA**: Report calibration intercept, calibration slope, ICI, and Brier score alongside flexible calibration curves and Vickers DCA Net Benefit (with Treat-All and Treat-None reference curves).
4. **4PL/5PL Numerical Stability**: Fit on $\log_{10}(\text{concentration})$ internally using damped Levenberg–Marquardt; report both relative $\text{IC}_{50}/\text{EC}_{50}$ and $\text{pIC}_{50} = -\log_{10}(\text{IC}_{50,M})$ plus $\text{IC}_{10}$ and $\text{IC}_{90}$.
5. **GxP / FDA CSA / EMA Rev.1 Traceability**: Every release must emit SHA-256 checksums, version/build identifiers, and automated `< 1e-6` oracle parity test evidence via `generate_gxp_csa_traceability_report`.
