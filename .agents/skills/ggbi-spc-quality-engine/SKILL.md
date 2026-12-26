---
name: ggbi-spc-quality-engine
description: Build and verify a complete Statistical Process Control (SPC) and Healthcare Quality Improvement engine in pure TypeScript for Power BI (XmR, Xbar-R, Xbar-S, p, np, c, u, Laney p'/u', EWMA, Tabular CUSUM, 8 Nelson Rules, Western Electric Rules, Anhøj Run Rules from qicharts2, phase re-basing, and NHS Making Data Count variation/assurance icons).
---

# ggBI SPC & Quality Improvement Engine Skill (Track 2)

## Scope
Replaces retiring Power BI R visuals powered by `qicharts2`, `NHSRplotthedots`, and `qcc` with a native, interactive, Microsoft-certifiable TypeScript SPC engine (`packages/ggbi-spc/`).

## Mandatory Reference Manual
Read `references/spc-formulas-and-rules.md` before coding any SPC chart or rule detector.

## Non-Negotiable Engineering Rules
1. **Fixed Baseline Limits (Never Rolling by Default)**: Control limits MUST remain fixed within each phase and recalculate ONLY at explicit user-defined `rebaseIndices` / change points (matching SPC best practice and `qicharts2(part=...)` / `NHSRplotthedots` rebasing).
2. **Dual-Encoded Accessibility (Never Color Alone)**: Every special-cause violation MUST render with both a distinct color AND a distinct SVG glyph shape (e.g., diamond for 3-sigma, triangle for trend, square for shift) plus accessible `aria-label` and tooltip naming the exact rule broken.
3. **NHS Making Data Count (MDC) Semantics**: Support `improvementDirection: "increase" | "decrease" | "neutral"` and `targetValue` so the visual automatically renders standardized **Variation** (Special Cause Improving / Concern / Neither, Common Cause) and **Assurance** (Pass / Fail / Hit-or-Miss) summary badges.
4. **Strict CUSUM Threshold Convention**: Signal ONLY when $C_t^+ > h$ or $C_t^- > h$ (strict inequality; equality does not signal, matching GMP/NIST tabular CUSUM).
5. **Zero Negative Limits on Attributes**: Floor lower control limits at `0` for `p`, `np`, `c`, `u`, `Laney p'`, `Laney u'`, and `MR`/`R`/`S` charts; cap upper limits at `1` for `p` / `Laney p'`.

## Verification Protocol
- Call MCP `validate_spc_engine_oracle` for `xmr`, `laney_p`, `laney_u`, `ewma`, `cusum`, `nelson_rules`, and `anhoj_rules` and confirm exact match (`< 1e-6` on limits, 100% exact violation indices).
