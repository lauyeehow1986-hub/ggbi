---
name: ggbi-repel-benchmark-lab
description: Benchmark, profile, and verify zero-overlap convergence, deterministic rendering, and sub-150ms latency of the ggrepel-ts force-directed label placement engine across dense Power BI scatter, volcano, funnel, and slope charts.
---

# ggBI Repel Benchmark Lab Skill

## Objective
Guarantee that `packages/ggbi-repel` matches or outperforms R's `ggrepel` inside a Power BI browser iframe without ever risking Power BI's 30-second timeout or PDF export non-determinism.

## Benchmark Suite (Execute via MCP `simulate_ggrepel_layout` + Vitest)
| Scenario | Points | Labels | Target Overlaps | Max Latency | Determinism |
|---|---:|---:|---:|---:|---|
| Sparse Scatter | 50 | 30 | `0` | `< 15 ms` | 100% bitwise identical |
| Dense Volcano Plot | 500 | 100 | `0` (or pruned via `maxOverlaps`) | `< 80 ms` | 100% bitwise identical |
| Extreme Coincident Cluster | 200 | 60 (same x,y) | `0` | `< 120 ms` | 100% bitwise identical |
| Slopegraph Direct Labels (`direction="y"`) | 25 | 25 | `0` | `< 10 ms` | 100% bitwise identical |
| Small Viewport (`300×200`) | 80 | 40 | Pruned cleanly (`maxOverlaps=10`) | `< 50 ms` | 100% inside clipRect |

## Verification Rules
1. Run every scenario twice with the same `seed` and assert `JSON.stringify(run1) === JSON.stringify(run2)`.
2. Assert every visible label's padded AABB stays strictly inside `[panel.left, panel.right] × [panel.top, panel.bottom]`.
3. Assert every leader line starts on the label border and terminates outside `pointRadius + pointPadding`.
4. If latency exceeds budget, tune spatial hash cell size or cap `maxTimeMs = 200`.
