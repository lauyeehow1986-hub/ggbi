---
name: ggbi-clinical-biostats-pack
description: Implement, verify, and render Clinical & Biostatistics ggplot2-grade visualizations in pure TypeScript for Power BI (Sun & Xu 2014 Fast DeLong ROC + Youden threshold, ggsignif/ggpubr significance brackets with Welch t/Mann-Whitney/Kruskal-Wallis + BH FDR & Holm, Combined Oncology RECIST Waterfall + Swimmer plot, UpSet set-intersection plot, and ggsci scientific journal palettes).
---

# ggBI Clinical & Biostatistics Pack Skill (Track 1)

## Scope
Delivers publication-grade clinical trial and translational research charts in pure TypeScript (`packages/ggbi-clinical/`) with zero R runtime dependencies and `< 1e-6` numerical parity against CRAN references (`pROC`, `ggpubr`, `rstatix`, `ComplexUpset`, `ggsci`).

## Mandatory Reference Manual
Read `references/clinical-biostats-formulas.md` before coding any statistical routine.

## Engineering Rules
1. **Sun & Xu (2014) Fast DeLong ($O(N \log N)$)**: Never implement naive $O(m \cdot n)$ quadratic DeLong loops — Power BI clinical cohorts with 10,000+ patients will stall the iframe. Always use the mid-rank Heaviside equivalence (`T_Z(X_i) - T_X(X_i)`) so variance & correlated two-model covariance run in `< 5 ms`.
2. **Tie-Corrected Nonparametrics**: Both Mann-Whitney/Wilcoxon rank-sum and Kruskal-Wallis $H$ MUST assign average mid-ranks to ties and apply the exact tie variance/correction factor ($\sum (t_k^3 - t_k)$).
3. **Facet-Safe Multiple-Testing Adjustment**: Apply **Benjamini-Hochberg FDR** (`p_adj[i] = min(1, min_{j>=i} (m * p[j] / j))`) or **Holm-Bonferroni** across all pairwise brackets per panel or across the full faceted layer (user toggle, fixing `ggsignif` facet limitations).
4. **Deterministic Oncology Ordering**: Waterfall bars sort by `% change from baseline` ascending (greatest shrinkage left to greatest growth right) with deterministic secondary sort by `patientId` so repeated renders and linked Swimmer lanes stay 1:1 aligned. Draw explicit dashed RECIST landmarks at `-30%` and `+20%` with legend caveat that reference lines are visual landmarks.
5. **UpSet Cross-Filtering**: Every intersection column aggregates member `ISelectionId[]` so clicking an intersection bar cross-filters the exact subset of subjects across all other Power BI visuals on the page.

## Verification Protocol
- Call MCP `validate_clinical_biostats_oracle` on every test fixture (`delong_roc`, `pairwise_compare`, `kruskal_wallis`, `p_adjust`) and assert absolute difference `< 1e-6`.
