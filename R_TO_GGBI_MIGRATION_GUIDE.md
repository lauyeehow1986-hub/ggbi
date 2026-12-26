# R / `ggplot2` to `ggBI Studio` Migration Guide

> **Retirement Deadline:** Microsoft announced on November 9, 2026 that built-in Power BI R and Python visuals (and R-powered AppSource visuals) retire in **May 2027**. Every migrated visual below runs **100% pure TypeScript** offline (`privileges: []`) with full native cross-filtering, modern & report-page tooltips, High Contrast, keyboard navigation, and crisp SVG/Canvas2D rendering.

---

## 1. Quick 1:1 Preset Matrix (All 10 Presets)

| # | R / `ggplot2` Ecosystem Equivalent | `ggBI` Preset (`chartConfig.preset`) | Primary Field Wells |
|---|---|---|---|
| 1 | `geom_point` + `geom_smooth` + `ggrepel::geom_text_repel` | `scatter_repel` | `X`, `Y`, `Color`, `Size`, `Repel Label`, `Label Priority` |
| 2 | `FunnelPlotR::funnel_plot` (Spiegelhalter 2005) | `funnel_spiegelhalter` | `Y` (Numerator), `Y2` (Denominator / Expected), `Repel Label`, `Color` |
| 3 | `ggplot2` stepped/symmetrical funnel bars | `funnel_conversion` | `X` (Stage), `Y` (Count), `Color` |
| 4 | `ComplexHeatmap::Heatmap` / `pheatmap` | `heatmap_clustered` | `X` (Column), `Color` / `Repel Label` (Row), `Y` (Value) |
| 5 | `ggdist::stat_halfeye` + `geom_boxplot` + `geom_quasirandom` | `raincloud` | `X` (Group), `Y` (Value), `Color` |
| 6 | `ggridges::geom_density_ridges` | `ridgeline` | `X` (Group), `Y` (Value), `Color` (Group) |
| 7 | `geom_violin` + `ggbeeswarm::geom_sina` | `violin_beeswarm` | `X` (Group), `Y` (Value), `Color` |
| 8 | `survival::survfit` + `survminer::ggsurvplot` | `kaplan_meier` | `X` (Time), `Y` (Event `0/1`), `Color` (Strata) *(bind unique ID to `Tooltips`)* |
| 9 | `metafor` / `forestplot` / `ggforest` | `forest_plot` | `X` / `Repel Label` (Study), `Y` (Effect), `Y2` (SE) |
| 10 | `blandr` / Bland-Altman & `ggplot2` slopegraph | `bland_altman` | Bland-Altman: `Y` (Method A), `Y2` (Method B), `Repel Label` *(leave `X` empty)*; Dumbbell/Slopegraph: `X` (Category), `Y` (Start), `Y2` (End), `Color`, `Repel Label` |

---

## 2. Five Realistic R Script Migrations (Verified via `ggbi-mcp::analyze_r_ggplot_migration`)

### Script 1 — Volcano Plot with `ggrepel` & `geom_smooth`

**Original R Script**
```r
library(ggplot2)
library(ggrepel)
ggplot(dataset, aes(x = log2FC, y = negLog10P, color = regulation, size = baseMean, label = gene)) +
  geom_point(alpha = 0.8) +
  geom_text_repel(max.overlaps = 15, box.padding = 0.4) +
  geom_smooth(method = "loess") +
  scale_color_viridis_d(option = "viridis") +
  theme_minimal()
```

**`analyze_r_ggplot_migration` Output:** `4` constructs detected (`HIGH` May 2027 retirement risk)
- `geom_text_repel / geom_label_repel` → `ggBI repelEngine (ggbi-repel)`
- `geom_point()` → `preset: scatter_repel`
- `geom_smooth()` → `statsConfig.smoothMethod (ols | loess)`
- `scale_color_viridis_*` → `palette: viridis / cividis`

**Power BI Field Well Mappings**
| Power BI Well | Column |
|---|---|
| `X / Category / Time` | `log2FC` |
| `Y / Value / Numerator` | `negLog10P` |
| `Color / Group / Strata` | `regulation` |
| `Size / Weight` | `baseMean` |
| `Repel Label` | `gene` |
| `Label Priority` *(optional)* | `negLog10P` |

**Format Pane Settings**
- **Grammar & Theme**: `Preset = Scatter / Volcano (ggrepel)`, `Theme = theme_minimal()`, `Palette = Viridis (Colorblind Safe)`
- **ggrepel-ts Label Engine**: `Enabled = On`, `Force = 1`, `Spring Pull = 1`, `Box Padding = 4`, `Point Padding = 4`, `Max Overlaps = 15`, `Direction = Both Axes`
- **Statistical Transforms**: `Smoother = LOESS Smoother`

---

### Script 2 — Spiegelhalter Institutional Funnel Plot (`FunnelPlotR`)

**Original R Script**
```r
library(FunnelPlotR)
library(ggrepel)
funnel_plot(numerator = dataset$deaths, denominator = dataset$discharges,
            group = dataset$hospital, data_type = "PR", limit = 99, overdispersion = TRUE) +
  geom_label_repel(aes(label = outlier_label))
```

**`analyze_r_ggplot_migration` Output:** `2` constructs detected (`HIGH` May 2027 retirement risk)
- `geom_text_repel / geom_label_repel` → `ggBI repelEngine (ggbi-repel)`
- `Funnel Plot (Spiegelhalter)` → `preset: funnel_spiegelhalter`

**Power BI Field Well Mappings**
| Power BI Well | Column |
|---|---|
| `Y / Value / Numerator` | `deaths` |
| `Y2 / Denominator / Event` | `discharges` |
| `Repel Label` | `hospital` *(or `outlier_label`)* |
| `Color / Group / Strata` *(optional)* | `region` |

**Format Pane Settings**
- **Grammar & Theme**: `Preset = Statistical Funnel (Spiegelhalter)`, `Theme = theme_minimal()`
- **Statistical Transforms**: `Funnel Overdispersion (phi) = On`
- **ggrepel-ts Label Engine**: `Enabled = On`, `Max Overlaps = 10` *(automatically labels warning/alarm outliers)*

---

### Script 3 — Clustered Annotated Heatmap (`ComplexHeatmap`)

**Original R Script**
```r
library(ComplexHeatmap)
library(viridis)
Heatmap(mat, name = "z_score", clustering_method_rows = "ward.D2",
        clustering_method_columns = "ward.D2", col = viridis(100))
```

**`analyze_r_ggplot_migration` Output:** `2` constructs detected (`HIGH` May 2027 retirement risk)
- `geom_tile / ComplexHeatmap` → `preset: heatmap_clustered`
- `scale_color_viridis_*` → `palette: viridis / cividis`

**Power BI Field Well Mappings** *(long/tidy format)*
| Power BI Well | Column |
|---|---|
| `X / Category / Time` | `sample_id` *(columns)* |
| `Color / Group / Strata` *(or `Repel Label`)* | `gene_id` *(rows)* |
| `Y / Value / Numerator` | `expression_value` *(cell value)* |

**Format Pane Settings**
- **Grammar & Theme**: `Preset = Clustered Heatmap`, `Palette = Viridis (Colorblind Safe)` *(or `ColorBrewer RdBu Diverging` for z-scores)*
- **Statistical Transforms**: `Cluster Method (hclust) = Ward.D2`
- **Performance & Data Reduction**: `Canvas2D Threshold = 2500` *(auto-switches cell grid to Canvas2D above 2,500 cells while keeping SVG dendrograms crisp)*

---

### Script 4 — Raincloud Plot (`ggdist` + `ggbeeswarm`)

**Original R Script**
```r
library(ggplot2)
library(ggdist)
library(ggbeeswarm)
ggplot(dataset, aes(x = cohort, y = biomarker, fill = cohort)) +
  stat_halfeye(adjust = 0.5, justification = -0.2) +
  geom_boxplot(width = 0.15) +
  geom_quasirandom(alpha = 0.4) +
  coord_flip() +
  theme_minimal()
```

**`analyze_r_ggplot_migration` Output:** `3` constructs detected (`HIGH` May 2027 retirement risk)
- `geom_violin / ggbeeswarm` → `preset: violin_beeswarm`
- `ggdist / raincloud` → `preset: raincloud`
- `coord_flip()` → `chartConfig.coordFlip = true`

**Power BI Field Well Mappings**
| Power BI Well | Column |
|---|---|
| `X / Category / Time` | `cohort` |
| `Y / Value / Numerator` | `biomarker` |
| `Color / Group / Strata` | `cohort` |

**Format Pane Settings**
- **Grammar & Theme**: `Preset = Raincloud Plot`, `Theme = theme_minimal()`, `Palette = Okabe-Ito Discrete`, **`coord_flip() = On`**

---

### Script 5 — Kaplan-Meier Survival Curve + At-Risk Table (`survminer`)

**Original R Script**
```r
library(survival)
library(survminer)
fit <- survfit(Surv(time, status) ~ arm, data = dataset)
ggsurvplot(fit, data = dataset, conf.int = TRUE, risk.table = TRUE, pval = TRUE) +
  facet_wrap(~ site)
```

**`analyze_r_ggplot_migration` Output:** `2` constructs detected (`HIGH` May 2027 retirement risk)
- `survminer::ggsurvplot()` → `preset: kaplan_meier`
- `facet_wrap / facet_grid` → `ggBI Faceting Engine`

**Power BI Field Well Mappings**
| Power BI Well | Column |
|---|---|
| `X / Category / Time` | `time` |
| `Y / Value / Numerator` | `status` *(`1` = event, `0` = censored)* |
| `Color / Group / Strata` | `arm` |
| `Tooltips` *(recommended)* | `patient_id` *(unique row key so Power BI's `table` DataView does not collapse tied `(time, event, arm)` observations)* |
| `Facet Column` *(or `Facet Row`)* | `site` |

**Format Pane Settings**
- **Grammar & Theme**: `Preset = Kaplan-Meier Survival`, `Palette = Okabe-Ito Discrete`
- **Statistical Transforms**: `KM Number-at-Risk Table = On` *(renders aligned Number-at-Risk table + Greenwood log-log 95% CI ribbon + Mantel-Haenszel log-rank χ² & p-value)*
- **Faceting**: `Facet Mode = facet_wrap`, `Scales = fixed`

---

## 3. Importing `ggBI Studio` into Power BI Desktop

1. Open **Power BI Desktop**.
2. In the **Visualizations** pane, click **`...`** (*Get more visuals*) → **Import a visual from a file**.
3. If prompted about untrusted custom visuals, select **Import**.
4. Browse to the compiled `.pbiviz` file emitted under `.tmp/certification-export/dist/` (see `CERTIFICATION_REPORT.md` for the exact filename and size).
5. Drag fields into the Grammar field wells (`X`, `Y`, `Y2`, `Color`, `Size`, `Repel Label`, `Label Priority`, `Facet Row`, `Facet Column`, `Tooltips`) and select your desired chart preset under **Format visual → Grammar & Theme**.
6. For datasets exceeding 10,000 rows, adjust **Performance & Data Reduction → Max Rows** (up to `100,000`, subject to Power BI's 100 MB client cap) and **Canvas2D Threshold** (default `2,500`).
