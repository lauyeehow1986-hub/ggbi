# ggBI v4 Enterprise Roadmap — Regulated Clinical, Manufacturing Metrology & Fabric Scale

Sequenced across **4 workstreams** closing every v3 SWOT gap and delivering a 26-preset, qualification-ready Power BI custom visual platform.

---

## Workstream A — Clinical & Biostatistics v4 (Presets 21–23 + CDISC ADaM + GxP/CSA Dossier)
1. **Preset 21: Competing Risks (Aalen–Johansen CIF) & Restricted Mean Survival Time (RMST)**
   - Implements non-parametric Aalen–Johansen Cumulative Incidence Function $F_k(t) = \sum_{t_j \le t} \hat{S}(t_{j-1}) (d_{kj} / n_j)$ avoiding the upward bias of naive Kaplan–Meier censoring when competing events exceed 10%.
   - Computes two-arm RMST (area under KM up to clinically chosen truncation horizon $\tau$), Greenwood-derived RMST variance, RMST difference, 95% CI, and two-sided p-value (aligned with CRAN `survRM2` and ICH E9(R1) estimand transparency when proportional hazards fails).
2. **Preset 22: Clinical Calibration & Vickers Decision Curve Analysis (DCA)**
   - Renders flexible calibration curves with 45° reference line, pointwise CIs, weak-calibration intercept & slope (IRLS logistic recalibration), Integrated Calibration Index (ICI), E90/Emax, and Brier score (TRIPOD+AI aligned).
   - Renders Vickers Decision Curve Analysis plotting Net Benefit $\text{NB}(p_t) = \frac{\text{TP}}{N} - \frac{\text{FP}}{N}\frac{p_t}{1 - p_t}$ against **Treat All** and **Treat None** across threshold probabilities $p_t$ (matching CRAN `dcurves`).
3. **Preset 23: Pharmacology 4PL / 5PL Dose-Response Curves**
   - Pure-TS damped Levenberg–Marquardt nonlinear solver fitting $y(x) = \text{bottom} + \frac{\text{top} - \text{bottom}}{1 + (x / \text{EC}_{50})^{H}}$ (4PL) and optional 5PL asymmetry exponent, returning relative $\text{IC}_{50}/\text{EC}_{50}$, $\text{pIC}_{50} = -\log_{10}(\text{IC}_{50,M})$, $\text{IC}_{10}$, $\text{IC}_{90}$, Hill slope, $R^2$, log-scale 95% CI, and `ggrepel-ts` potency callouts.
4. **CDISC ADaM Auto-Binder & GxP/CSA Qualification Package**
   - Auto-detects standard CDISC `ADSL` (`USUBJID`, `TRT01A`), `ADTTE` (`AVAL`, `CNSR`, `PARAMCD`), `ADTR` (`PCHG`, `AVAL`), and `ADRS` (`AVALC`) fields.
   - Ships `gxp-csa-dossier/` aligned with **ICH E9**, **FDA Computer Software Assurance (CSA, Feb 2026, 21 CFR Part 820)**, **EMA GCP Computerised Systems Notice (Oct 2026 Rev.1)**, and **GAMP 5 (2nd Ed.)** risk-based supplier leverage.

---

## Workstream B — Manufacturing Capability, Multivariate SPC & Metrology v4 (Presets 24–26)
1. **Preset 24: Process Capability & Non-Normal Suite (ISO 7870 / AIAG)**
   - Histogram + KDE + Normal fit + LSL/Target/USL markers showing within-subgroup $C_p, C_{pk}, C_{pm}$ ($\hat{\sigma}_{within} = \overline{\text{MR}}/d_2$), overall $P_p, P_{pk}$, estimated PPM defect rate, and an **automatic Stability & Stratification Guardrail** flagging $P_{pk} \ll C_{pk}$ or multimodality before applying non-normal transforms.
   - **Non-Normal Capability**: Profile-likelihood **Box–Cox** ($\lambda \in [-3, 3]$, transforming data + USL + LSL together with positive offset and negative-$\lambda$ bound-reversal protection), Johnson $S_B/S_L/S_U$ roadmap hook, and **Clements / NIST percentile** indices ($C_{np}, C_{npk}, C_{npm}$ via $p_{0.99865}, p_{0.50}, p_{0.00135}$).
2. **Preset 25: Multivariate SPC (Hotelling's $T^2$ + MYT Decomposition + MEWMA)**
   - Uses pure-TS linear algebra (`ml-matrix` / built-in Gauss-Jordan solver) for Phase I baseline $(\bar{\mathbf{x}}, \mathbf{S})$, Phase I Beta UCL, Phase II $F$-distribution UCL, 2D tilted covariance control ellipses, exact **Mason–Tracy–Young (MYT)** sequential variable contribution decomposition, and Lowry (1992) **MEWMA** charts.
3. **Preset 26: Crossed Gage R&R (Two-Way ANOVA MSA 6-Pack)**
   - Computes two-way crossed ANOVA (`SS_Part`, `SS_Operator`, `SS_Interaction`, `SS_Repeatability`), auto-pools non-significant interaction ($p > \alpha_{\text{lim}}$) matching Minitab / CRAN `SixSigma::ss.rr`, outputs `%Contribution`, `%StudyVar`, `%Tolerance` ($6\sigma_{GRR}/(\text{USL}-\text{LSL})$), AIAG **Number of Distinct Categories** (`ndc = floor(1.41 * sigmaPart / sigmaGRR) >= 5`), and renders the classic 6-panel MSA view.

---

## Workstream C — Microsoft Fabric Ecosystem & Enterprise Hardening
1. **Hybrid Semantic Link (`SemPy`) Pattern**: Run heavy upstream models (`mmrm`, Cox PH, large UMAP/SHAP) in Fabric Notebooks (`sempy.fabric.FabricDataFrame`), save tidy results into the semantic model, and render interactively in `ggBI` well under the 100 MB Power BI client cap.
2. **Translytical Task Flows Write-Back**: Companion Fabric User Data Function (`fabric-companions/translytical_spc_writeback_udf.py`) enabling report viewers to log SPC root causes, CAPA tickets, or phase-rebase approvals from inside Power BI.
3. **Agentic PBIP + TMDL Authoring**: Reusable TMDL measure definitions (`fabric-companions/ggbi_adsl_adtte_measures.tmdl`) and validated PBIR JSON schemas ready for Microsoft's **Skills for Fabric** and **Remote Power BI Authoring MCP server**.
4. **Global Accessibility, Localization & Visual Regression**:
   - **WCAG 2.2 AA**: Synchronized accessible HTML/ARIA table toggle, 4.5:1 text / 3:1 mark contrast, zero color-only encodings, keyboard arrows + Escape-dismissible focus tooltips.
   - **Localization (`ILocalizationManager`)** + **`drill-down`** role hierarchy + **Playwright `toHaveScreenshot()`** golden baseline tests inside deterministic Linux Docker CI.

---

## Workstream D — Commercial Marketplace & Org Apps Rollout
- Publish certified `ggBI Studio` on **Microsoft Marketplace** (0 listing fee, 3% standard store service fee on transactable plans).
- Configure **Community (Free, Core 10)** + **Pro (Public Plan + 1-month trial)** + **Enterprise Private Plans (up to 20,000 Entra Tenant IDs via CSV)** — always keeping a public plan active so the public **PBI Certified** badge is preserved.
- Package two turnkey **Fabric Org Apps** with audience-scoped navigation (*Clinical Trial Safety & Efficacy* and *Hospital QI & Manufacturing SPC/MSA*).
