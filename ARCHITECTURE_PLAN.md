# ggBI Engineering Architecture Plan
**A Native TypeScript Grammar-of-Graphics & `ggrepel-ts` Visual Suite for Power BI**

---

## 1. Strategic Architecture: Unified Studio vs. Certified Single-Visual Split

Microsoft's **Power BI Visual Certification** enforces a strict repository rule:
> *The GitHub repository submitted for certification must contain code for **only one Power BI visual** on a lowercase `certification` branch, with zero external network calls, zero `eval`/`new Function`, zero high/moderate `npm audit` vulnerabilities, `eslint-plugin-powerbi-visuals` passing, and `pbiviz package --certification-audit` passing.*

To get both developer velocity and frictionless Microsoft certification, `ggBI` uses a **Shared-Core + Certified-Target Architecture**:

```
ggbi-monorepo/
├── packages/
│   ├── ggbi-core/        # Layered Grammar IR (GGSpec), Scales, Coords, Facets, Themes, Color Palettes
│   ├── ggbi-repel/       # Pure-TS ggrepel-ts physics solver + CSP-safe spatial grid + ray-AABB clipping
│   ├── ggbi-stats/       # Pure-TS statistical transforms (Spiegelhalter Funnel, KDE, LOESS, OLS, KM, Forest, Bland-Altman, Ward hclust)
│   └── ggbi-render/      # Hybrid SVG + Canvas2D renderer + Power BI Selection/Tooltip/HighContrast adapters
└── visuals/
    └── ggbi-studio/      # Single flagship .pbiviz implementing all 10 ggplot2 geoms via Format Pane preset & layer cards
                          # (Optional build script exports standalone single-geom repos onto clean `certification` branches)
```

### Why Pure TypeScript + Modular D3 + Custom Grammar Beats Alternatives
| Criterion | R / Python Visuals | Deneb (Vega-Lite) | **ggBI (Custom TypeScript SDK)** |
|---|---|---|---|
| Lifespan in Power BI | **Retiring May 2027** | Active & Certified | **Future-proof & Certifiable** |
| Interactivity (Selection / Tooltips) | None (static 72-DPI PNG) | Good (JSON config required) | **Full native Power BI UX** |
| True `ggrepel` Non-Overlapping Labels | Yes (`ggrepel` C++) | No native force-repel + clipped leader lines | **Yes (`ggrepel-ts` native)** |
| Statistical Transforms (Funnel/KM/KDE/hclust) | Yes (CRAN) | Very hard / impossible in pure JSON | **Built-in pure TS (`ggbi-stats`)** |
| Authoring UX for Non-Coders | Requires R/Python scripts | Requires Vega JSON coding | **Zero-code Format Pane + optional Grammar JSON** |
| Large Data Handling | Hard 150k cap, 60s timeout | Memory-bound | **`fetchMoreData` up to 100 MB + Canvas2D fallback** |

---

## 2. Layered Grammar-of-Graphics IR (`GGSpec`)

Faithful to Hadley Wickham's *A Layered Grammar of Graphics* (2010):
1. **Data**: Mapped directly from Power BI `DataView` (`table` or `categorical` + `fetchMoreData` incremental merge via `lastMergeIndex`).
2. **Aesthetic Mappings (`aes`)**: Drag-and-drop Power BI `dataRoles`:
   - `x` (Grouping or Measure)
   - `y` (Measure)
   - `y2` / `denominator` / `event` (Optional secondary measure for Funnel $N$, Dumbbell end, KM status, Bland-Altman method 2, Forest CI)
   - `color` / `fill` (Grouping or Measure)
   - `size` (Measure)
   - `label` (Grouping — triggers `ggrepel-ts`)
   - `labelPriority` (Measure — optional rank for `maxOverlaps` pruning)
   - `facetRow`, `facetCol` (Grouping — `facet_grid` / `facet_wrap`)
   - `tooltips` (Additional measures for native Power BI tooltips)
3. **Statistical Transformations (`stat`)**: Location-scale invariant transforms returning derived columns (`density`, `ecdf`, `loess`, `ols`, `funnel_limits`, `km_survival`, `bland_altman`, `hclust_order`, `boxplot_quantiles`).
4. **Geometric Layers (`geom`)**: Composable layers rendered in z-order (e.g., `geom_ribbon` + `geom_line` + `geom_point` + `geom_text_repel`).
5. **Scales & Guides**: Linear, Log10, Symlog, Sqrt, Band, Point, Time, plus perceptually uniform colorblind-safe scales (`viridis`, `cividis`, `inferno`, `plasma`, `Okabe-Ito`, `ColorBrewer RdBu / Set2`).
6. **Coordinates**: `coord_cartesian` (zoom clipping), `coord_flip` (horizontal violins/ridges/forest/bars), `coord_fixed`.
7. **Faceting**: `facet_wrap(ncol, scales)` and `facet_grid(rows, cols, scales)` with independent `ggrepel-ts` runs per facet panel.
8. **Themes**: `theme_minimal`, `theme_bw`, `theme_classic`, `theme_light`, `theme_dark`, `theme_pubr`, automatically respecting Power BI `colorPalette.isHighContrast`.

---

## 3. `ggrepel-ts` Non-Overlapping Label Engine Specification

### Physics & Algorithm (Faithful to Slowikowski's `repel_boxes.cpp`)
- **Deterministic PRNG**: Seeded **Mulberry32** generator (no `Math.random()`) so coincident points nudge reproducibly across exports, unit tests, and PDF snapshots.
- **CSP-Safe Spatial Index**: Uniform 2D Spatial Hash Grid (or zero-`eval` static-accessor R-tree). Avoids any dynamic `new Function` calls that fail Power BI CSP / certification audits.
- **Forces per Iteration**:
  1. **Label–Label Repulsion (`force`)**: For colliding padded AABBs $(i, j)$, compute center displacement $(\Delta x, \Delta y)$ normalized to panel scale; push symmetrically scaled by overlap area and `force * 1e-6` normalized units (or pixel-calibrated equivalents).
  2. **Label–Point Repulsion**: Treat every plotted data marker $(p_x, p_y)$ as an immovable circular/square obstacle padded by `pointPadding + markerRadius`. Push any overlapping label box away from all nearby markers.
  3. **Hookean Spring Pull (`forcePull`)**: Pulls displaced label box back toward its own anchor $(x_i^0, y_i^0)$ when free of overlap, minimizing unnecessary leader line length.
  4. **Directional Constraint (`direction`)**: `"both"` (scatter/volcano/funnel), `"y"` (right-edge direct labels on line/slope charts), `"x"` (horizontal timelines).
  5. **Boundary Clamping**: Hard clamp to `[panel.left, panel.right] × [panel.top, panel.bottom]` every step.
  6. **Velocity Damping & Early Exit**: Momentum decay (`velocityDecay = 0.7`), exit immediately when `totalOverlaps === 0`, or when `iter >= maxIter` (default 2,000) or `performance.now() - t0 >= maxTimeMs` (default 200 ms).
- **`maxOverlaps` Priority Pruning**:
  - After convergence, compute remaining overlap count for every label.
  - Labels exceeding `maxOverlaps` (default `10`, or `Infinity` for show-all) are pruned lowest-`labelPriority` first (or top-N highest-importance labels kept first).
- **Leader Line Clipping**:
  - Exact Liang–Barsky / Ray–AABB intersection between anchor $(x_i^0, y_i^0)$ and box center $(c_x, c_y)$ clips the line cleanly at the label border (`boxPadding`) and marker edge (`pointPadding`).
  - Suppresses line if clipped length `< minSegmentLength`.
  - Supports straight segments and quadratic Bézier curves (`segmentCurvature`).

---

## 4. Ten Flagship `ggplot2` Chart Presets Included

| # | Preset | Core Stats / Layout | Power BI Superpowers |
|---|---|---|---|
| 1 | **Repel Scatter / Bubble / Volcano** | OLS / LOESS `stat_smooth` + 95% CI ribbon + `ggrepel-ts` | Click point or label to cross-filter; threshold quadrants |
| 2 | **Statistical Funnel Plot (Spiegelhalter 2005)** | Exact/normal binomial, Poisson SMR, continuous mean; 95% & 99.8% control limits; Winsorized overdispersion $\phi$ | Automatic `ggrepel-ts` outlier labeling + cross-filter |
| 3 | **Conversion Funnel (ggplot style)** | Symmetrical/stepped proportional trapezoid bars + stage-to-stage % conversion callouts | Clean publication typography + dynamic tooltips |
| 4 | **Clustered Annotated Heatmap (`ComplexHeatmap`)** | Ward/Complete/Average AGNES (`ml-hclust`), Euclidean/Pearson distance, SVG dendrograms, row/col z-score, side color tracks | Canvas2D fast grid for >2,500 cells + click cell/cluster cross-filter |
| 5 | **Raincloud Plot (`ggdist` + `ggridges`)** | Half-violin KDE (`nrd0` bandwidth) + boxplot + quasirandom jittered raw points + mean±CI | Compare multi-group distributions with raw transparency |
| 6 | **Ridgeline Density Plot (`ggridges`)** | Stacked overlapping KDE curves (`scale`, `rel_min_height`, quantile lines Q25/Q50/Q75, x-gradient fill) | Temporal/cohort distribution shifts |
| 7 | **Violin + Beeswarm / Sina Plot** | Mirrored KDE (area/count/width scaling) + collision-free beeswarm / sina points | Replaces crude Power BI box plots |
| 8 | **Kaplan-Meier Survival Curve (`survminer`)** | Product-limit $\hat{S}(t)$, Greenwood / log-log 95% CI ribbon, `+` censoring ticks, log-rank $\chi^2$ p-value, aligned At-Risk table | Clinical & churn analytics without R |
| 9 | **Forest Plot (Meta-Analysis / Subgroup)** | Effect size + 95% CI whiskers, inverse-variance weighted squares, DerSimonian-Laird pooled diamond, aligned text table | Clinical trials, HR/OR/RR comparisons |
| 10 | **Bland-Altman & Dumbbell / Slopegraph** | Bias line, $\pm 1.96\text{ SD}$ LoA + 95% CI bands, optional LOESS trend; direct `direction="y"` `ggrepel-ts` slope labels | Method agreement & before/after comparisons |

---

## 5. Performance, Accessibility & Microsoft Certification Gates
1. **Rendering Lifecycle**: Always wrap `update()` in `eventService.renderingStarted(options)` → `try { ... renderingFinished(options) } catch { renderingFailed(options, msg) }`.
2. **Zero Unsafe DOM**: Never assign `.innerHTML`, `outerHTML`, `document.write`, or inline `javascript:` URLs. Build SVG/HTML strictly via `d3-selection` `.text()` / `.attr()` / `document.createElementNS`.
3. **Zero External Calls**: `privileges: []` in `capabilities.json` (no telemetry, no CDNs, no `fetch`, no `XMLHttpRequest`). All fonts/palettes/math are 100% bundled offline.
4. **High Contrast & Keyboard Accessibility**: Support `host.colorPalette.isHighContrast` (`foreground`, `background`, `hyperlink`, `foregroundSelected`) and `supportsKeyboardFocus: true` with `tabindex="0"` and `aria-label` on interactive marks.
5. **Hybrid SVG/Canvas Threshold**: Auto-switch mark layer to `<canvas>` above `2,500` marks while keeping axes, `ggrepel-ts` labels, and hit-testing crisp and interactive.
6. **Automated CI Gates**:
   - `npm run lint` (`eslint-plugin-powerbi-visuals`) → 0 errors
   - `npm audit --audit-level=moderate` → 0 moderate/high/critical advisories
   - `npm test` (Vitest unit tests for `ggbi-repel` + `ggbi-stats` + Karma/Jasmine `IVisual` DOM tests)
   - `pbiviz package --certification-audit` → 0 audit warnings/errors
