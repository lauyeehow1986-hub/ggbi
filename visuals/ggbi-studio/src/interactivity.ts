import type { GGPreset, HighContrastPalette } from "@ggbi/core";
import powerbi from "powerbi-visuals-api";

import ISelectionId = powerbi.extensibility.ISelectionId;
import ISelectionManager = powerbi.extensibility.ISelectionManager;
import ITooltipService = powerbi.extensibility.ITooltipService;
import IVisualHost = powerbi.extensibility.visual.IVisualHost;

const FILTER_ACTION_MERGE = 0 as powerbi.FilterAction;
const FILTER_ACTION_REMOVE = 1 as powerbi.FilterAction;

interface PresetGuideMeta {
  domain: string;
  title: string;
  required: string[];
  optional: string[];
  tip: string;
}

const PRESET_GUIDE_META: Record<GGPreset, PresetGuideMeta> = {
  scatter_repel: { domain: "Core", title: "Scatter / Volcano (ggrepel-ts)", required: ["X (numeric)", "Y (numeric)"], optional: ["Color", "Size", "Repel Label", "Label Priority"], tip: "Enable OLS/LOESS in Statistical Transforms or drag a 2D brush lasso." },
  funnel_spiegelhalter: { domain: "Core", title: "Statistical Funnel (Spiegelhalter)", required: ["Y (events)", "Y2 (denominator)"], optional: ["Repel Label", "Color"], tip: "Toggle overdispersion adjustment for high-volume institutional counts." },
  funnel_conversion: { domain: "Core", title: "Conversion Funnel", required: ["X (stage)", "Y (count)"], optional: ["Color"], tip: "Sorts stages sequentially to highlight step-to-step conversion drop-off." },
  heatmap_clustered: { domain: "Core", title: "Clustered Heatmap", required: ["X (column)", "Y (value)", "Color / Label (row)"], optional: ["Facet Row", "Facet Col"], tip: "Switches to Retina Canvas2D automatically above 2,500 cells." },
  raincloud: { domain: "Core", title: "Raincloud Plot", required: ["X (group)", "Y (numeric)"], optional: ["Color", "Facet Row/Col"], tip: "Combines half-KDE density, boxplot, and deterministic jittered points." },
  ridgeline: { domain: "Core", title: "Ridgeline Plot (ggridges)", required: ["X (group)", "Y (numeric)"], optional: ["Color", "Facet Row/Col"], tip: "Displays overlapping Gaussian KDE ridges with median/quartile ticks." },
  violin_beeswarm: { domain: "Core", title: "Violin + Beeswarm", required: ["X (group)", "Y (numeric)"], optional: ["Color", "Facet Row/Col"], tip: "Turn on clinical brackets under Clinical & Biostats for pairwise p-values." },
  kaplan_meier: { domain: "Core", title: "Kaplan-Meier Survival", required: ["X (time)", "Y (event 0/1)"], optional: ["Color (arm)", "Facet Row/Col"], tip: "Shows Greenwood 95% CI, log-rank p-value, and synchronized At-Risk table." },
  forest_plot: { domain: "Core", title: "Meta-Analysis Forest Plot", required: ["X / Label (study)", "Y (effect)", "Y2 (SE)"], optional: ["Color"], tip: "Computes both fixed-effect and DerSimonian-Laird random-effects pooled diamonds." },
  bland_altman: { domain: "Core", title: "Bland-Altman / Slopegraph", required: ["Y (method A)", "Y2 (method B)"], optional: ["X (category)"], tip: "Bind a text category on X to switch into paired dumbbell/slopegraph view." },
  significance_brackets: { domain: "Clinical", title: "Significance Brackets (ggsignif)", required: ["X (group)", "Y (numeric)"], optional: ["Color", "Facet Row/Col"], tip: "Choose Welch t, Wilcoxon, or Kruskal-Wallis with BH/Holm/Bonferroni adjustment." },
  oncology_waterfall_swimmer: { domain: "Clinical", title: "Oncology Waterfall + Swimmer", required: ["X (subject)", "Y (% change)"], optional: ["Y2 (duration)", "Color (response)"], tip: "Includes RECIST -30% PR and +20% PD reference thresholds." },
  roc_delong: { domain: "Clinical", title: "ROC / PR Curve (Fast DeLong)", required: ["X (score A)", "Y (outcome 0/1)"], optional: ["Y2 (score B)", "Color (model)"], tip: "Computes Sun & Xu O(N log N) DeLong AUC, 95% CI, and Youden J threshold." },
  upset_plot: { domain: "Clinical", title: "UpSet Set Intersections", required: ["X / Label (item)", "Color (set)"], optional: [], tip: "Click any intersection bar to cross-filter connected report visuals." },
  spc_control_suite: { domain: "SPC & Quality", title: "SPC Control Chart Suite", required: ["X (time)", "Y (value)"], optional: ["Y2 (denominator/n)"], tip: "Supports XmR, Xbar-R/S, p/np/c/u, Laney p'/u', EWMA, CUSUM & NHS MDC icons." },
  corrplot_clustered: { domain: "Analytics", title: "Clustered Correlation Matrix", required: ["X (variable)", "Y (value)", "Label (obs ID)"], optional: [], tip: "Switch Pearson/Spearman and full/upper/lower triangle layouts." },
  pca_umap_biplot: { domain: "Analytics", title: "PCA / UMAP Biplot", required: ["X (dim 1)", "Y (dim 2)"], optional: ["Color (group)", "Repel Label"], tip: "Includes 95% bivariate ellipses and 2D d3-brush lasso selection." },
  shap_beeswarm: { domain: "Analytics", title: "SHAP Beeswarm / Waterfall", required: ["X (feature)", "Y (SHAP value)"], optional: ["Color (feature value)", "Label (row ID)"], tip: "Switch between global Beeswarm and individual Waterfall explanation modes." },
  alluvial_mosaic: { domain: "Analytics", title: "Alluvial & Mosaic Plot", required: ["X (source)", "Y (weight)", "Color (target)"], optional: [], tip: "Toggle between proportional Alluvial ribbons and residual-shaded Mosaic tiles." },
  hexbin_contour: { domain: "Analytics", title: "Hexbin & 2D Contour", required: ["X (numeric)", "Y (numeric)"], optional: [], tip: "Choose hexbin, smooth 2D KDE contours, or both with Delaunay hover." },
  competing_risks_rmst: { domain: "Clinical", title: "Competing Risks (CIF) & RMST", required: ["X (time)", "Y (status 0/1/2)"], optional: ["Color (arm)"], tip: "Uses Aalen-Johansen cumulative incidence and restricted mean survival difference." },
  calibration_dca: { domain: "Clinical", title: "Calibration & Decision Curve", required: ["X (pred prob)", "Y (outcome 0/1)"], optional: ["Color (model)"], tip: "Displays TRIPOD+AI calibration slope/Brier score alongside Vickers net benefit." },
  dose_response_4pl: { domain: "Clinical", title: "4PL / 5PL Dose-Response", required: ["X (dose > 0)", "Y (response)"], optional: ["Color (compound)"], tip: "Fits Hill Levenberg-Marquardt curves with EC50/IC50/pIC50 callouts." },
  process_capability: { domain: "SPC & Quality", title: "Process Capability (ISO 7870)", required: ["Y (measurement)"], optional: ["X (order)", "Facet Row/Col"], tip: "Set LSL, USL, and Target in Quality v4; supports Box-Cox & Clements non-normal." },
  multivariate_spc: { domain: "SPC & Quality", title: "Multivariate SPC (T² / MEWMA)", required: ["X (observation)", "Y (value)", "Color (variable)"], optional: [], tip: "Decomposes Hotelling T² alarms with Mason-Tracy-Young variable contributions." },
  gage_rr_anova: { domain: "SPC & Quality", title: "Crossed Gage R&R (MSA 6-Pack)", required: ["X (part)", "Y (measurement)", "Color (operator)"], optional: [], tip: "Computes Two-Way ANOVA %StudyVar, %Tolerance, and AIAG ndc >= 5 badge." },
  efficient_frontier: { domain: "Finance", title: "Efficient Frontier & Sharpe CAL", required: ["X (time)", "Y (return)", "Color / Label (asset)"], optional: [], tip: "Auto-scales annual Rf to monthly when given monthly return observations." },
  drawdown_var: { domain: "Finance", title: "Drawdown Underwater & VaR", required: ["X (time)", "Y (return or price)"], optional: [], tip: "Auto-detects prices vs returns and overlays VaR, CVaR & Cornish-Fisher lines." },
  loss_triangle: { domain: "Finance", title: "Actuarial Loss Triangle", required: ["X (dev lag)", "Y (cum loss)", "Color / Label (origin)"], optional: [], tip: "Runs Chain-Ladder completion with Mack standard error and reserve totals." },
  ibcs_variance_bridge: { domain: "Finance", title: "IBCS Variance Bridge", required: ["X / Label (step)", "Y (value)"], optional: ["Color (start/delta/subtotal/end)"], tip: "Automatically orders steps canonically when Power BI sorts labels alphabetically." },
  yield_curve_nss: { domain: "Finance", title: "Yield Curve (NSS)", required: ["X / Label (tenor)", "Y (yield %)"], optional: ["Facet Row/Col"], tip: "Accepts tenors like 3M, 2Y, 10Y, 30Y and flags 10Y-2Y curve inversion." },
  manhattan_qq: { domain: "Omics", title: "GWAS Manhattan & Q-Q Plot", required: ["X (pos or chr:pos)", "Y (p-value)"], optional: ["Color (chr)", "Repel Label (SNP)"], tip: "Includes genome-wide 5e-8 & suggestive 1e-5 lines plus λGC Q-Q inset." },
  oncoprint_matrix: { domain: "Omics", title: "OncoPrint Mutation Matrix", required: ["X (sample)", "Label (gene)", "Color (alteration)"], optional: [], tip: "Separate multiple co-occurring alterations with semicolons or commas." },
  gsea_ma_plot: { domain: "Omics", title: "GSEA Running-Score & MA Plot", required: ["X (gene / baseMean)", "Y (rank / log2FC)"], optional: ["Color (hit)", "Y2 (p-value)"], tip: "Switch between GSEA enrichment curve and DESeq2-style MA plot." },
  chord_circos: { domain: "Omics", title: "Offline Chord / Circos", required: ["X (source)", "Color / Label (target)", "Y (weight)"], optional: [], tip: "Symmetric directed ribbon matrix with hover isolation and click filtering." },
  weibull_reliability: { domain: "Reliability", title: "Weibull Reliability & B10/B50", required: ["X / Y (time > 0)"], optional: ["Y2 (event 0/1)", "Facet Row/Col"], tip: "Estimates β, η, MTTF, B10/B50 life, and failure regime classification." },
  lorenz_pareto: { domain: "Reliability", title: "Lorenz/Gini & Pareto 80/20", required: ["X (category)", "Y (value)"], optional: [], tip: "Toggle ABC Pareto bars vs Lorenz concentration curve with exact Gini index." },
  ternary_diagram: { domain: "Reliability", title: "Ternary Phase Diagram", required: ["X (A)", "Y (B)", "Y2 (C)"], optional: ["Color", "Repel Label"], tip: "Normalizes any positive A+B+C triple automatically onto a simplex triangle." },
  gantt_cpm: { domain: "Reliability", title: "Critical-Path Gantt (CPM)", required: ["X / Label (task)", "Y (duration)"], optional: ["Color (group)", "Facet Col (dependsOn)"], tip: "Highlights zero-slack critical path tasks with hatched alert encoding." },
  polar_wind_rose: { domain: "Reliability", title: "Polar / Wind Rose", required: ["X (angle 0–360°)"], optional: ["Y (magnitude)", "Color (group)"], tip: "Fits directional Rayleigh / frequency bins across configurable sectors." },
  network_graph: { domain: "Network & Policy", title: "Force-Directed Network Graph", required: ["X (source)", "Color / Label (target)"], optional: ["Y (weight)"], tip: "Deterministic Mulberry32 force layout with community clustering & density." },
  causal_dag: { domain: "Network & Policy", title: "Causal DAG (Sugiyama)", required: ["X (source)", "Color / Label (target)"], optional: ["Y (path coef)"], tip: "Layered directed acyclic graph highlighting exposures, mediators & colliders." },
  marimekko_mekko: { domain: "Network & Policy", title: "Marimekko (Mekko)", required: ["X (column)", "Color (segment)", "Y (value)"], optional: [], tip: "Encodes total column share in width and segment mix in height." },
  stl_acf_timeseries: { domain: "Network & Policy", title: "STL & ACF/PACF Time Series", required: ["X (time)", "Y (value)"], optional: ["Facet Row/Col"], tip: "Drag horizontally to brush time windows or switch to ACF/PACF diagnostics." },
  cohort_retention: { domain: "Network & Policy", title: "Cohort Retention Matrix", required: ["X (period)", "Color / Label (cohort)", "Y (value)"], optional: [], tip: "Displays triangular retention heatmap with sample-weighted average curve." },
  hex_tile_cartogram: { domain: "Network & Policy", title: "Offline Hex-Tile Cartogram", required: ["X / Label (region)", "Y (metric)"], optional: [], tip: "Auto-detects US, SG, EU-27, UK, ASEAN-10, World ISO-2/3, or custom grids." },
  confusion_lift_gain: { domain: "MLOps", title: "Confusion Matrix, Gain & Lift", required: ["X (actual)", "Color / Label (predicted)"], optional: ["Y (score 0–1)"], tip: "Switch between Confusion Matrix, Cumulative Gain/KS, and Decile Lift." },
  pdp_ice_plot: { domain: "MLOps", title: "PDP & ICE Curve", required: ["X (feature value)", "Y (prediction)"], optional: ["Color (instance ID)"], tip: "Toggle Centered ICE to compare marginal slopes relative to baseline." },
  drift_psi_monitor: { domain: "MLOps", title: "Data Drift (PSI & KS)", required: ["Y (value)", "Color (ref / cur)"], optional: ["X (feature)"], tip: "Flags PSI >= 0.10 warning and >= 0.25 alert with two-sample KS p-values." },
  ab_sequential_test: { domain: "MLOps", title: "Sequential A/B Test", required: ["X (step)", "Y (conversions)", "Y2 (visitors)"], optional: ["Color (variant A/B)"], tip: "Plots alpha-spending O'Brien-Fleming boundaries and running z-statistic." },
  consort_flowchart: { domain: "Clinical", title: "CONSORT Trial Flowchart", required: ["X / Label (stage)", "Y (count)"], optional: ["Color (stage type)", "Facet Col (reason)"], tip: "Checks attrition conservation across enrollment, allocation & analysis." },
  pkpd_vpc_spider: { domain: "Clinical", title: "PK/PD VPC & Oncology Spider", required: ["X (time)", "Y (value / % change)"], optional: ["Y2 (simulated)", "Color (arm / subject)"], tip: "Toggle VPC (p5/p50/p95 ribbons + AUC) vs Spider (RECIST trajectories)." },
  heor_ce_plane_ceac: { domain: "Clinical", title: "HEOR CE Plane & CEAC", required: ["X (ΔQALY)", "Y (ΔCost)"], optional: ["Color (arm / strategy)", "Repel Label"], tip: "Configure willingness-to-pay threshold to evaluate ICER, NMB & CEAC curve." },
  candlestick_bollinger: { domain: "Finance", title: "Candlestick, Bollinger & RSI", required: ["X (date / order)", "Y (close)"], optional: ["Y2 (open / high-low)", "Size (volume)"], tip: "Overlays SMA, Bollinger Bands, volume bars, and RSI-14 sub-panel." },
  bullet_vintage_credit: { domain: "Finance", title: "Bullet Chart & Credit Vintage", required: ["X (category / age)", "Y (actual / loss %)"], optional: ["Y2 (target)", "Color (vintage)"], tip: "Switch between IBCS Bullet KPIs and credit vintage seasoning curves." },
  process_mining_dfg: { domain: "Reliability", title: "Process Mining DFG", required: ["X (case/source)", "Color / Label (activity/target)"], optional: ["Y (timestamp / count)"], tip: "Discovers directly-follows graph edges, durations, and happy-path variant." },
  ishikawa_oee_rul: { domain: "Reliability", title: "Ishikawa 6M, OEE & RUL", required: ["X (category / time)", "Y (weight / health)"], optional: ["Color / Label (cause / asset)"], tip: "Toggle OEE Loss Waterfall, Ishikawa 6M fishbone, or RUL degradation." },
  phylo_tree_ggtree: { domain: "Omics", title: "Phylogenetic Tree (ggtree)", required: ["X (parent)", "Color / Label (child)"], optional: ["Y (branch length)"], tip: "Supports rectangular cladogram and radial/circular tree layouts." },
  scrna_dotplot: { domain: "Omics", title: "scRNA-seq Marker DotPlot", required: ["X (cluster)", "Label (gene)", "Y (expression)"], optional: ["Y2 (% expressing)"], tip: "Encodes mean z-score in color and % cells expressing in dot radius." },
  calendar_horizon_pyramid: { domain: "Network & Policy", title: "Calendar, Horizon & Pyramid", required: ["X (date / age / time)", "Y (value)"], optional: ["Color (series / cohort)"], tip: "Toggle Calendar Heatmap, Horizon Band Chart, or Population Pyramid." },
  likert_diverging: { domain: "Survey", title: "Likert Diverging Stacked Bar", required: ["X (item)", "Color (response)"], optional: ["Y (count/weight)"], tip: "Splits odd neutral midpoints 50/50 around 0% and sorts by net agreement." },
  bump_rank_chart: { domain: "Survey", title: "Bump / Rank Trajectory", required: ["X (period)", "Y (metric)", "Color / Label (entity)"], optional: [], tip: "Displays smooth rank ribbons with start-to-end rank delta indicators." },
  event_study_did: { domain: "Econometrics", title: "Event Study / Diff-in-Diff (DiD)", required: ["X (relative time t)", "Y (estimate)"], optional: ["Y2 (SE)", "Color (group)"], tip: "Includes pre-trend Wald chi-square p-value and post-treatment ATT badge." },
  coef_multi_model: { domain: "Econometrics", title: "Multi-Model Coefficient Plot", required: ["X / Label (term)", "Y (estimate)", "Y2 (SE)"], optional: ["Color (model)"], tip: "Overlays dodged 90% (thick) and 95% (thin) CIs across nested specifications." },
  mmm_saturation_curve: { domain: "Econometrics", title: "MMM / Hill Saturation Curve", required: ["X (spend >= 0)", "Y (response >= 0)"], optional: ["Color (channel)"], tip: "Fits diminishing Hill curves with R², marginal ROI, and current spend markers." },
  parallel_coords: { domain: "Analytics", title: "Parallel Coordinates Plot", required: ["X (dim) + Y (val) OR Features (Wide)"], optional: ["Color (group)", "Label (obs ID)"], tip: "Supports Wide auto-unpivot via Features / Values (Wide) or tidy X/Y/Label." },
  method_comparison_pb: { domain: "Clinical", title: "Passing-Bablok & Deming", required: ["X (reference)", "Y (new method)"], optional: ["Label (sample)"], tip: "CLSI EP09 method comparison with 95% CIs, Cusum linearity & bias flags." },
  bivariate_hex_map: { domain: "Network & Policy", title: "Bivariate Hex-Tile Cartogram (3×3)", required: ["X / Label (region)", "Y (metric X)", "Y2 (metric Y)"], optional: [], tip: "Reuses all 7 offline hex grids with quantile-binned 3×3 bivariate legend." },
  taylor_diagram: { domain: "MLOps", title: "Taylor Diagram (Model Skill)", required: ["X (obs or r)", "Y (pred or SD)"], optional: ["Y2 (ref SD)", "Color / Label (model)"], tip: "Visualizes correlation, SD, centered RMSD contours & Taylor Skill Score." },
  regression_diagnostics: { domain: "Core", title: "Regression Diagnostics 4-Pack", required: ["X (predictor)", "Y (outcome)"], optional: ["Label (obs)"], tip: "Classic R plot.lm 2×2 suite with Normal Q-Q, LOESS & Cook's D contours." },
  macc_abatement: { domain: "ESG & Energy", title: "Marginal Abatement Cost Curve (MACC)", required: ["X (measure)", "Y (abatement kt)", "Y2 ($/tCO₂e)"], optional: ["Color (category)"], tip: "Variable-width decarbonization bars sorted by cost with carbon price line." },
  energy_sankey_balance: { domain: "ESG & Energy", title: "Energy / Carbon Sankey Balance", required: ["X (source)", "Color / Label (target)", "Y (flow)"], optional: ["Facet Col (type)"], tip: "Multi-stage topological flow highlighting loss/waste branches & conservation." },
  load_duration_carpet: { domain: "ESG & Energy", title: "Load Duration & Diurnal Carpet", required: ["X (day)", "Y (load MW)", "Y2 (hour 0–23)"], optional: [], tip: "Switch between Day×Hour carpet heatmap and sorted Load Duration Curve." },
  hr_nine_box: { domain: "HR & Supply Chain", title: "HR 9-Box Talent Grid", required: ["X (performance)", "Y (potential)"], optional: ["Label (employee)", "Color (dept)"], tip: "Auto-bins 1–3 or continuous terciles with deterministic jitter & % counts." },
  pay_equity_band: { domain: "HR & Supply Chain", title: "Pay-Equity & Compa-Ratio Band", required: ["X (grade/tenure)", "Y (pay)"], optional: ["Color (cohort)", "Label (staff ID)"], tip: "OLS curve ±15% band, group residual gap p-value & ggrepel-ts outliers." },
  abc_xyz_matrix: { domain: "HR & Supply Chain", title: "Supply Chain ABC-XYZ Matrix", required: ["X (SKU)", "Y (annual value)", "Y2 (demand CV)"], optional: ["Color (category)"], tip: "Value (A/B/C) × volatility (X/Y/Z) grid with replenishment policies." },
  edish_hys_law: { domain: "Clinical", title: "FDA eDISH / Hy's Law (DILI)", required: ["X (ALT/ULN > 0)", "Y (TBL/ULN > 0)"], optional: ["Color (arm)", "Label (subject)"], tip: "Log10 safety scatter with 3×/2× ULN FDA thresholds & Hy's Law alerts." },
  epi_curve_rt: { domain: "Clinical", title: "Epi Curve + Instantaneous Rt", required: ["X (date)", "Y (cases >= 0)"], optional: [], tip: "Dual-panel incidence bars + Cori (2013) sliding-window Rt with 95% CrI." },
  splom_pairs: { domain: "Analytics", title: "Scatterplot Matrix (SPLOM)", required: ["X (variable) + Y (value) OR Features (Wide)"], optional: ["Color (group)", "Label (obs ID)"], tip: "Drop wide numeric columns directly into Features / Values (Wide) — zero Power Query unpivot needed!" },
  bode_nyquist_freq: { domain: "Reliability", title: "Bode & Nyquist Frequency Response", required: ["X (freq > 0)", "Y (mag dB)", "Y2 (phase °)"], optional: ["Color (loop)"], tip: "Log-frequency Gain/Phase margins or polar Nyquist complex plane." },
  multi_axis_strip: { domain: "Reliability", title: "Multi-Y-Axis Telemetry Strip", required: ["X (time/order)", "Features (Wide 2–4) OR Y + Color"], optional: ["Label"], tip: "Synchronized X axis with 2–4 independent color-coded Y scales & deterministic LTTB downsampling." },
  smith_chart: { domain: "Reliability", title: "RF Impedance Smith Chart", required: ["X (resistance R)", "Y (reactance X)"], optional: ["Color (sweep)", "Repel Label (freq)"], tip: "Plots Γ=(z-1)/(z+1), constant r/x arcs, VSWR 1.5/2/3 rings, and best Return Loss (dB)." },
  od_flow_map: { domain: "Network & Policy", title: "Offline OD Flow Arc Map", required: ["X (origin)", "Y (volume)", "Y2 / Label (destination)"], optional: ["Color (mode/category)"], tip: "100% offline hub/city/ISO coordinates with curved directional arcs separating bidirectional routes." },
  doe_effects_rsm: { domain: "SPC & Quality", title: "DOE Half-Normal & RSM Contour", required: ["X (factor / X1)", "Y (effect / response)"], optional: ["Y2 (X2 for RSM)", "Color (category)"], tip: "Half-Normal Effects with Lenth PSE/ME/SME thresholds, or switch to RSM Quadratic Contour." }
};

const PRESET_FIELD_HINTS: Record<GGPreset, string> = Object.fromEntries(
  (Object.keys(PRESET_GUIDE_META) as GGPreset[]).map((key) => {
    const m = PRESET_GUIDE_META[key];
    const opt = m.optional.length > 0 ? `, optional ${m.optional.join(", ")}` : "";
    return [key, `${m.required.join(", ")}${opt}.`];
  })
) as Record<GGPreset, string>;

export interface CrossFilterPayload {
  target: { table: string; column: string };
  values: Array<string | number>;
}

export type CrossFilterResolver = (selectedIds: ISelectionId[]) => CrossFilterPayload | null;

export interface TooltipItem {
  displayName: string;
  value: string;
}

export interface TooltipPayload<TSelectionId = unknown> {
  items: TooltipItem[];
  selectionId?: TSelectionId;
}

export interface RenderChartCallbacks<TSelectionId = unknown> {
  onSelect: (selectionId: TSelectionId, multiSelect: boolean) => void;
  onSelectMany?: (selectionIds: TSelectionId[], multiSelect: boolean) => void;
  onClearSelection: () => void;
  onContextMenu: (selectionId: TSelectionId | null, point: { x: number; y: number }) => void;
  onTooltipShow: (payload: TooltipPayload<TSelectionId>, point: { x: number; y: number }) => void;
  onTooltipMove: (payload: TooltipPayload<TSelectionId>, point: { x: number; y: number }) => void;
  onTooltipHide: () => void;
  isSelected?: (selectionId: TSelectionId) => boolean;
  hasActiveSelection?: () => boolean;
  allowInteractions?: boolean;
}

function getSelectionKey(selectionId: ISelectionId): string | null {
  const candidate = selectionId as { getKey?: () => string };
  if (candidate && typeof candidate.getKey === "function") {
    const key = candidate.getKey();
    if (typeof key === "string" && key.length > 0) {
      return key;
    }
  }
  return null;
}

function selectionIdsEqual(a: ISelectionId, b: ISelectionId): boolean {
  if (a === b) {
    return true;
  }
  const keyA = getSelectionKey(a);
  const keyB = getSelectionKey(b);
  if (keyA !== null && keyB !== null) {
    return keyA === keyB;
  }
  const candidateA = a as { equals?: (other: ISelectionId) => boolean };
  if (candidateA && typeof candidateA.equals === "function") {
    return candidateA.equals(b);
  }
  return false;
}

export class InteractivityController {
  private readonly selectionManager: ISelectionManager;
  private readonly tooltipService?: ITooltipService;
  private readonly host?: IVisualHost;
  private crossFilterResolver?: CrossFilterResolver;
  private hasAppliedJsonFilter = false;
  private allowInteractions = true;
  private selectedIds: ISelectionId[] = [];
  private selectedKeys: Set<string> = new Set<string>();
  private selectionVersion = 0;

  constructor(
    selectionManager: ISelectionManager,
    tooltipService?: ITooltipService,
    host?: IVisualHost
  ) {
    this.selectionManager = selectionManager;
    this.tooltipService = tooltipService;
    this.host = host;
  }

  public setAllowInteractions(allowed: boolean): void {
    this.allowInteractions = Boolean(allowed);
  }

  public isInteractionAllowed(): boolean {
    return this.allowInteractions;
  }

  public setCrossFilterResolver(resolver: CrossFilterResolver): void {
    this.crossFilterResolver = resolver;
  }

  private syncCrossFilter(): void {
    if (!this.host || typeof this.host.applyJsonFilter !== "function") {
      return;
    }
    if (this.selectedIds.length === 0) {
      if (this.hasAppliedJsonFilter) {
        this.hasAppliedJsonFilter = false;
        this.host.applyJsonFilter(
          null as unknown as powerbi.IFilter,
          "general",
          "filter",
          FILTER_ACTION_REMOVE
        );
      }
      return;
    }
    const payload = this.crossFilterResolver?.(this.selectedIds);
    if (!payload || payload.values.length === 0) {
      if (this.hasAppliedJsonFilter) {
        this.hasAppliedJsonFilter = false;
        this.host.applyJsonFilter(
          null as unknown as powerbi.IFilter,
          "general",
          "filter",
          FILTER_ACTION_REMOVE
        );
      }
      return;
    }
    // Plain JSON IBasicFilter (zero extra runtime dependency, 100% CSP-safe).
    const basicFilter = {
      $schema: "https://powerbi.com/product/schema#basic",
      target: {
        table: payload.target.table,
        column: payload.target.column
      },
      operator: "In",
      values: payload.values.slice(0, 500),
      filterType: 1
    } as unknown as powerbi.IFilter;
    this.hasAppliedJsonFilter = true;
    this.host.applyJsonFilter(basicFilter, "general", "filter", FILTER_ACTION_MERGE);
  }

  public registerSelectionRestoreCallback(onSelectionChanged: () => void): void {
    if (typeof this.selectionManager.registerOnSelectCallback !== "function") {
      return;
    }
    this.selectionManager.registerOnSelectCallback((ids: ISelectionId[]) => {
      this.selectionVersion++;
      this.selectedIds = Array.isArray(ids) ? ids.slice() : [];
      this.rebuildKeyIndex();
      onSelectionChanged();
    });
  }

  public isSelected(selectionId: ISelectionId): boolean {
    if (this.selectedIds.length === 0) {
      return false;
    }
    const key = getSelectionKey(selectionId);
    if (key !== null && this.selectedKeys.has(key)) {
      return true;
    }
    for (let i = 0; i < this.selectedIds.length; i++) {
      if (selectionIdsEqual(this.selectedIds[i], selectionId)) {
        return true;
      }
    }
    return false;
  }

  public hasActiveSelection(): boolean {
    if (this.selectedIds.length > 0) {
      return true;
    }
    if (typeof this.selectionManager.hasSelection === "function") {
      return Boolean(this.selectionManager.hasSelection());
    }
    return false;
  }

  public select(
    selectionId: ISelectionId,
    multiSelect: boolean,
    onSelectionChanged: () => void
  ): void {
    if (!this.allowInteractions) {
      return;
    }
    const version = ++this.selectionVersion;
    // Optimistically update local selection state for crisp UI feedback.
    if (multiSelect) {
      if (this.isSelected(selectionId)) {
        this.selectedIds = this.selectedIds.filter((id) => !selectionIdsEqual(id, selectionId));
      } else {
        this.selectedIds = [...this.selectedIds, selectionId];
      }
    } else if (this.selectedIds.length === 1 && this.isSelected(selectionId)) {
      this.selectedIds = [];
    } else {
      this.selectedIds = [selectionId];
    }
    this.rebuildKeyIndex();
    this.syncCrossFilter();

    const promise =
      this.selectedIds.length === 0
        ? this.selectionManager.clear()
        : this.selectionManager.select(selectionId, multiSelect);
    if (promise && typeof promise.then === "function") {
      promise.then(
        (ids) => {
          if (version !== this.selectionVersion) {
            return;
          }
          if (Array.isArray(ids)) {
            this.selectedIds = ids.slice();
            this.rebuildKeyIndex();
          }
          onSelectionChanged();
        },
        () => {
          if (version !== this.selectionVersion) {
            return;
          }
          onSelectionChanged();
        }
      );
    } else {
      onSelectionChanged();
    }
  }

  public selectMany(
    selectionIds: ISelectionId[],
    multiSelect: boolean,
    onSelectionChanged: () => void
  ): void {
    if (!this.allowInteractions) {
      return;
    }
    const version = ++this.selectionVersion;
    if (selectionIds.length === 0) {
      this.clear(onSelectionChanged);
      return;
    }

    if (multiSelect) {
      const next = this.selectedIds.slice();
      for (const candidate of selectionIds) {
        const existsIdx = next.findIndex((existing) => selectionIdsEqual(existing, candidate));
        if (existsIdx >= 0) {
          next.splice(existsIdx, 1);
        } else {
          next.push(candidate);
        }
      }
      this.selectedIds = next;
    } else {
      const allAlreadySelected =
        this.selectedIds.length === selectionIds.length &&
        selectionIds.every((id) => this.isSelected(id));
      this.selectedIds = allAlreadySelected ? [] : selectionIds.slice();
    }
    this.rebuildKeyIndex();
    this.syncCrossFilter();

    const promise =
      this.selectedIds.length === 0
        ? this.selectionManager.clear()
        : this.selectionManager.select(selectionIds, multiSelect);
    if (promise && typeof promise.then === "function") {
      promise.then(
        (ids) => {
          if (version !== this.selectionVersion) {
            return;
          }
          if (Array.isArray(ids)) {
            this.selectedIds = ids.slice();
            this.rebuildKeyIndex();
          }
          onSelectionChanged();
        },
        () => {
          if (version !== this.selectionVersion) {
            return;
          }
          onSelectionChanged();
        }
      );
    } else {
      onSelectionChanged();
    }
  }

  public clear(onSelectionChanged: () => void): void {
    if (!this.allowInteractions) {
      return;
    }
    const version = ++this.selectionVersion;
    this.selectedIds = [];
    this.selectedKeys.clear();
    this.syncCrossFilter();
    const promise = this.selectionManager.clear();
    if (promise && typeof promise.then === "function") {
      promise.then(
        () => {
          if (version !== this.selectionVersion) {
            return;
          }
          onSelectionChanged();
        },
        () => {
          if (version !== this.selectionVersion) {
            return;
          }
          onSelectionChanged();
        }
      );
    } else {
      onSelectionChanged();
    }
  }

  public showContextMenu(
    selectionId: ISelectionId | null,
    point: { x: number; y: number }
  ): void {
    if (!this.allowInteractions) {
      return;
    }
    if (typeof this.selectionManager.showContextMenu !== "function") {
      return;
    }
    const targetId = (selectionId ?? {}) as ISelectionId;
    const promise = this.selectionManager.showContextMenu(targetId, {
      x: point.x,
      y: point.y
    });
    if (promise && typeof promise.then === "function") {
      promise.then(
        () => undefined,
        () => undefined
      );
    }
  }

  public showTooltip(
    payload: TooltipPayload<ISelectionId>,
    point: { x: number; y: number }
  ): void {
    if (!this.tooltipService) {
      return;
    }
    if (typeof this.tooltipService.enabled === "function" && !this.tooltipService.enabled()) {
      return;
    }
    this.tooltipService.show({
      coordinates: [point.x, point.y],
      isTouchEvent: false,
      dataItems: payload.items.map((item) => ({
        displayName: item.displayName,
        value: item.value
      })),
      identities: payload.selectionId ? [payload.selectionId] : []
    });
  }

  public moveTooltip(
    payload: TooltipPayload<ISelectionId>,
    point: { x: number; y: number }
  ): void {
    if (!this.tooltipService) {
      return;
    }
    if (typeof this.tooltipService.enabled === "function" && !this.tooltipService.enabled()) {
      return;
    }
    this.tooltipService.move({
      coordinates: [point.x, point.y],
      isTouchEvent: false,
      dataItems: payload.items.map((item) => ({
        displayName: item.displayName,
        value: item.value
      })),
      identities: payload.selectionId ? [payload.selectionId] : []
    });
  }

  public hideTooltip(): void {
    if (!this.tooltipService) {
      return;
    }
    this.tooltipService.hide({
      isTouchEvent: false,
      immediately: true
    });
  }

  /**
   * Attach keyboard navigation handlers to the visual root:
   * - Escape dismisses active tooltips (WCAG SC 1.4.13)
   * - Arrow keys move focus across focusable `.ggbi-mark` elements (WCAG SC 2.1.1)
   */
  public attachKeyboardNavigation(root: HTMLElement): () => void {
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key === "Escape") {
        this.hideTooltip();
        return;
      }

      const isForward = event.key === "ArrowRight" || event.key === "ArrowDown";
      const isBackward = event.key === "ArrowLeft" || event.key === "ArrowUp";
      if (!isForward && !isBackward) {
        return;
      }

      const target = event.target as HTMLElement | null;
      if (target && typeof target.closest === "function" && target.closest(".ggbi-a11y-table-wrap")) {
        return;
      }

      const marks = Array.from(root.querySelectorAll<HTMLElement | SVGElement>(".ggbi-mark")).filter(
        (el) => el.getAttribute("tabindex") !== "-1" && el.getAttribute("aria-disabled") !== "true"
      );
      if (marks.length === 0) {
        return;
      }

      const active = document.activeElement;
      const currentIndex = active
        ? marks.findIndex((el) => el === active)
        : -1;

      let nextIndex: number;
      if (currentIndex === -1) {
        nextIndex = isForward ? 0 : marks.length - 1;
      } else if (isForward) {
        nextIndex = (currentIndex + 1) % marks.length;
      } else {
        nextIndex = (currentIndex - 1 + marks.length) % marks.length;
      }

      event.preventDefault();
      const next = marks[nextIndex];
      if (next && typeof next.focus === "function") {
        next.focus();
      }
    };

    root.addEventListener("keydown", onKeyDown);
    return () => {
      root.removeEventListener("keydown", onKeyDown);
    };
  }

  public createRenderCallbacks(onSelectionChanged: () => void): RenderChartCallbacks<ISelectionId> {
    return {
      onSelect: (selectionId: ISelectionId, multiSelect: boolean) => {
        this.select(selectionId, multiSelect, onSelectionChanged);
      },
      onSelectMany: (selectionIds: ISelectionId[], multiSelect: boolean) => {
        this.selectMany(selectionIds, multiSelect, onSelectionChanged);
      },
      onClearSelection: () => {
        this.clear(onSelectionChanged);
      },
      onContextMenu: (selectionId: ISelectionId | null, point: { x: number; y: number }) => {
        this.showContextMenu(selectionId, point);
      },
      onTooltipShow: (payload: TooltipPayload<ISelectionId>, point: { x: number; y: number }) => {
        this.showTooltip(payload, point);
      },
      onTooltipMove: (payload: TooltipPayload<ISelectionId>, point: { x: number; y: number }) => {
        this.moveTooltip(payload, point);
      },
      onTooltipHide: () => {
        this.hideTooltip();
      },
      isSelected: (selectionId: ISelectionId) => this.isSelected(selectionId),
      hasActiveSelection: () => this.hasActiveSelection(),
      allowInteractions: this.allowInteractions
    };
  }

  public renderLandingPage(
    container: HTMLElement,
    highContrast?: HighContrastPalette,
    activePreset?: GGPreset,
    onSelectPreset?: (preset: GGPreset) => void
  ): void {
    while (container.firstChild) {
      container.removeChild(container.firstChild);
    }

    const isHc = Boolean(highContrast?.isHighContrast);
    const panel = document.createElement("div");
    panel.className = "ggbi-landing";
    panel.setAttribute("role", "status");
    if (isHc && highContrast) {
      panel.style.backgroundColor = highContrast.background;
      panel.style.color = highContrast.foreground;
    }

    const title = document.createElement("h2");
    title.className = "ggbi-landing-title";
    title.textContent = "ggBI Studio";
    if (isHc && highContrast) {
      title.style.color = highContrast.hyperlink ?? highContrast.foreground;
    }

    const body = document.createElement("p");
    body.className = "ggbi-landing-body";
    body.textContent =
      "Pure-TypeScript Grammar-of-Graphics visual with deterministic ggrepel-ts labels. Zero R, zero Python, zero network calls.";
    if (isHc && highContrast) {
      body.style.color = highContrast.foreground;
    }

    panel.appendChild(title);
    panel.appendChild(body);

    const meta = activePreset ? PRESET_GUIDE_META[activePreset] : undefined;
    if (activePreset && meta) {
      const card = document.createElement("div");
      card.className = "ggbi-landing-card";
      if (isHc && highContrast) {
        card.style.backgroundColor = highContrast.background;
        card.style.borderColor = highContrast.foreground;
      }

      const header = document.createElement("div");
      header.className = "ggbi-landing-card-header";

      const badge = document.createElement("span");
      badge.className = "ggbi-landing-badge";
      badge.textContent = meta.domain;
      if (isHc && highContrast) {
        badge.style.color = highContrast.hyperlink ?? highContrast.foreground;
        badge.style.borderColor = highContrast.hyperlink ?? highContrast.foreground;
      }

      const presetTitle = document.createElement("span");
      presetTitle.className = "ggbi-landing-preset-title";
      presetTitle.textContent = meta.title;
      if (isHc && highContrast) {
        presetTitle.style.color = highContrast.foreground;
      }

      header.appendChild(badge);
      header.appendChild(presetTitle);
      card.appendChild(header);

      const addChipRow = (labelText: string, chips: string[], chipClass: string): void => {
        if (chips.length === 0) return;
        const row = document.createElement("div");
        row.className = "ggbi-landing-row";
        const lbl = document.createElement("span");
        lbl.className = "ggbi-landing-row-label";
        lbl.textContent = labelText;
        if (isHc && highContrast) {
          lbl.style.color = highContrast.foregroundNeutralSecondary ?? highContrast.foreground;
        }
        row.appendChild(lbl);
        const list = document.createElement("div");
        list.className = "ggbi-landing-chips";
        for (const ch of chips) {
          const chip = document.createElement("span");
          chip.className = `ggbi-landing-chip ${chipClass}`;
          chip.textContent = ch;
          if (isHc && highContrast) {
            chip.style.color = highContrast.foreground;
            chip.style.borderColor = highContrast.foreground;
            chip.style.backgroundColor = highContrast.background;
          }
          list.appendChild(chip);
        }
        row.appendChild(list);
        card.appendChild(row);
      };

      addChipRow("Required", meta.required, "ggbi-landing-chip-req");
      addChipRow("Optional", meta.optional, "ggbi-landing-chip-opt");

      const tip = document.createElement("p");
      tip.className = "ggbi-landing-tip";
      tip.textContent = meta.tip;
      if (isHc && highContrast) {
        tip.style.color = highContrast.foregroundNeutralSecondary ?? highContrast.foreground;
      }
      card.appendChild(tip);

      const hint = document.createElement("p");
      hint.className = "ggbi-landing-hint";
      hint.textContent = `Preset "${activePreset}" fields: ${PRESET_FIELD_HINTS[activePreset]}`;
      if (isHc && highContrast) {
        hint.style.color = highContrast.foregroundNeutralSecondary ?? highContrast.foreground;
      }
      panel.appendChild(card);
      panel.appendChild(hint);
    }

    // In-canvas searchable preset browser (1-click persistProperties switch)
    if (onSelectPreset) {
      const allKeys = Object.keys(PRESET_GUIDE_META) as GGPreset[];
      const uniqueDomains: string[] = ["All"];
      for (const k of allKeys) {
        const d = PRESET_GUIDE_META[k].domain;
        if (!uniqueDomains.includes(d)) {
          uniqueDomains.push(d);
        }
      }

      const browser = document.createElement("div");
      browser.className = "ggbi-landing-browser";
      if (isHc && highContrast) {
        browser.style.backgroundColor = highContrast.background;
        browser.style.borderColor = highContrast.foreground;
      }

      const browserHeader = document.createElement("div");
      browserHeader.className = "ggbi-landing-browser-header";
      const browserLabel = document.createElement("span");
      browserLabel.className = "ggbi-landing-browser-title";
      browserLabel.textContent = `Quick Preset Browser (${allKeys.length})`;
      if (isHc && highContrast) {
        browserLabel.style.color = highContrast.foreground;
      }
      browserHeader.appendChild(browserLabel);

      const searchInput = document.createElement("input");
      searchInput.type = "search";
      searchInput.className = "ggbi-landing-search";
      searchInput.setAttribute("aria-label", "Search chart presets");
      searchInput.placeholder = `Search ${allKeys.length} presets (e.g. ROC, SPC, Violin, Funnel)...`;
      if (isHc && highContrast) {
        searchInput.style.backgroundColor = highContrast.background;
        searchInput.style.color = highContrast.foreground;
        searchInput.style.borderColor = highContrast.foreground;
      }
      browserHeader.appendChild(searchInput);
      browser.appendChild(browserHeader);

      const domainBar = document.createElement("div");
      domainBar.className = "ggbi-landing-domains";
      domainBar.setAttribute("role", "tablist");
      domainBar.setAttribute("aria-label", "Filter presets by domain");
      browser.appendChild(domainBar);

      const grid = document.createElement("div");
      grid.className = "ggbi-landing-grid";
      browser.appendChild(grid);

      let selectedDomain = "All";
      let searchQuery = "";

      const renderDomainPills = (): void => {
        while (domainBar.firstChild) {
          domainBar.removeChild(domainBar.firstChild);
        }
        for (const dom of uniqueDomains) {
          const pill = document.createElement("button");
          pill.type = "button";
          pill.className =
            dom === selectedDomain
              ? "ggbi-landing-domain-pill is-active"
              : "ggbi-landing-domain-pill";
          pill.setAttribute("role", "tab");
          pill.setAttribute("aria-selected", String(dom === selectedDomain));
          pill.setAttribute("data-domain", dom);
          pill.textContent = dom;
          if (isHc && highContrast) {
            pill.style.backgroundColor =
              dom === selectedDomain ? (highContrast.hyperlink ?? highContrast.foreground) : highContrast.background;
            pill.style.color =
              dom === selectedDomain ? highContrast.background : highContrast.foreground;
            pill.style.borderColor = highContrast.foreground;
          }
          pill.addEventListener("click", (evt) => {
            evt.stopPropagation();
            selectedDomain = dom;
            renderDomainPills();
            renderPresetGrid();
          });
          domainBar.appendChild(pill);
        }
      };

      const renderPresetGrid = (): void => {
        while (grid.firstChild) {
          grid.removeChild(grid.firstChild);
        }
        const q = searchQuery.trim().toLowerCase();
        let shown = 0;
        for (const key of allKeys) {
          const m = PRESET_GUIDE_META[key];
          if (selectedDomain !== "All" && m.domain !== selectedDomain) {
            continue;
          }
          if (
            q.length > 0 &&
            !m.title.toLowerCase().includes(q) &&
            !m.domain.toLowerCase().includes(q) &&
            !key.toLowerCase().includes(q) &&
            !m.tip.toLowerCase().includes(q)
          ) {
            continue;
          }
          const btn = document.createElement("button");
          btn.type = "button";
          btn.className =
            key === activePreset
              ? "ggbi-landing-preset-btn is-selected"
              : "ggbi-landing-preset-btn";
          btn.setAttribute("data-preset", key);
          btn.setAttribute("aria-pressed", String(key === activePreset));
          if (isHc && highContrast) {
            btn.style.backgroundColor =
              key === activePreset ? (highContrast.hyperlink ?? highContrast.foreground) : highContrast.background;
            btn.style.color = key === activePreset ? highContrast.background : highContrast.foreground;
            btn.style.borderColor = highContrast.foreground;
          }

          const domTag = document.createElement("span");
          domTag.className = "ggbi-landing-preset-dom";
          domTag.textContent = m.domain;
          btn.appendChild(domTag);

          const nameSpan = document.createElement("span");
          nameSpan.className = "ggbi-landing-preset-name";
          nameSpan.textContent = m.title;
          btn.appendChild(nameSpan);

          btn.addEventListener("click", (evt) => {
            evt.stopPropagation();
            onSelectPreset(key);
          });
          grid.appendChild(btn);
          shown++;
        }

        if (shown === 0) {
          const empty = document.createElement("div");
          empty.className = "ggbi-landing-empty";
          empty.textContent = `No presets match "${searchQuery}".`;
          grid.appendChild(empty);
        }
      };

      searchInput.addEventListener("input", () => {
        searchQuery = searchInput.value;
        renderPresetGrid();
      });

      renderDomainPills();
      renderPresetGrid();
      panel.appendChild(browser);
    }

    container.appendChild(panel);
  }

  public mountFieldGuideDrawer(
    container: HTMLElement,
    activePreset: GGPreset,
    columnLabels: {
      x?: string;
      y?: string;
      y2?: string;
      color?: string;
      size?: string;
      label?: string;
      facetRow?: string;
      facetCol?: string;
    },
    highContrast?: HighContrastPalette,
    onSelectPreset?: (preset: GGPreset) => void
  ): void {
    const existing = container.querySelector(".ggbi-guide-widget");
    if (existing?.parentElement) {
      existing.parentElement.removeChild(existing);
    }
    if (!this.allowInteractions) {
      return;
    }

    const meta = PRESET_GUIDE_META[activePreset];
    const isHc = Boolean(highContrast?.isHighContrast);

    const widget = document.createElement("div");
    widget.className = "ggbi-guide-widget";

    const toggleBtn = document.createElement("button");
    toggleBtn.type = "button";
    toggleBtn.className = "ggbi-guide-toggle";
    toggleBtn.setAttribute("data-ggbi-guide-toggle", "true");
    toggleBtn.setAttribute("aria-expanded", "false");
    toggleBtn.setAttribute("aria-label", "Toggle field mapping guide and quick preset switcher");
    toggleBtn.title = "Field Mapping Guide & Preset Switcher";
    toggleBtn.textContent = "?";
    if (isHc && highContrast) {
      toggleBtn.style.backgroundColor = highContrast.background;
      toggleBtn.style.color = highContrast.foreground;
      toggleBtn.style.borderColor = highContrast.foreground;
    }

    const drawer = document.createElement("div");
    drawer.className = "ggbi-guide-drawer";
    drawer.hidden = true;
    drawer.setAttribute("role", "dialog");
    drawer.setAttribute("aria-label", "Field mapping guide");
    if (isHc && highContrast) {
      drawer.style.backgroundColor = highContrast.background;
      drawer.style.color = highContrast.foreground;
      drawer.style.borderColor = highContrast.foreground;
    }

    const header = document.createElement("div");
    header.className = "ggbi-guide-header";
    const titleWrap = document.createElement("div");
    const badge = document.createElement("span");
    badge.className = "ggbi-landing-badge";
    badge.textContent = meta.domain;
    titleWrap.appendChild(badge);
    const title = document.createElement("span");
    title.className = "ggbi-guide-title";
    title.textContent = meta.title;
    titleWrap.appendChild(title);
    header.appendChild(titleWrap);

    const closeBtn = document.createElement("button");
    closeBtn.type = "button";
    closeBtn.className = "ggbi-dedup-dismiss";
    closeBtn.setAttribute("aria-label", "Close guide");
    closeBtn.textContent = "×";
    header.appendChild(closeBtn);
    drawer.appendChild(header);

    const wells = document.createElement("div");
    wells.className = "ggbi-guide-wells";
    const entries: Array<[string, string | undefined]> = [
      ["X", columnLabels.x],
      ["Y", columnLabels.y],
      ["Y2", columnLabels.y2],
      ["Color", columnLabels.color],
      ["Size", columnLabels.size],
      ["Label", columnLabels.label],
      ["Facet Row", columnLabels.facetRow],
      ["Facet Col", columnLabels.facetCol]
    ];
    for (const [role, bound] of entries) {
      const chip = document.createElement("span");
      chip.className = bound ? "ggbi-guide-well is-bound" : "ggbi-guide-well";
      chip.textContent = bound ? `✓ ${role}: ${bound}` : `○ ${role}`;
      wells.appendChild(chip);
    }
    drawer.appendChild(wells);

    const tip = document.createElement("p");
    tip.className = "ggbi-guide-tip";
    tip.textContent = `${meta.tip} Recommended: ${PRESET_FIELD_HINTS[activePreset]}`;
    drawer.appendChild(tip);

    if (onSelectPreset) {
      const switchWrap = document.createElement("div");
      switchWrap.className = "ggbi-guide-switch";
      const allKeys = Object.keys(PRESET_GUIDE_META) as GGPreset[];
      const search = document.createElement("input");
      search.type = "search";
      search.className = "ggbi-landing-search";
      search.placeholder = `Quick switch (${allKeys.length} presets)...`;
      search.setAttribute("aria-label", "Quick switch chart preset");
      switchWrap.appendChild(search);

      const list = document.createElement("div");
      list.className = "ggbi-guide-list";
      const renderList = (query: string): void => {
        while (list.firstChild) {
          list.removeChild(list.firstChild);
        }
        const q = query.trim().toLowerCase();
        let shown = 0;
        for (const key of allKeys) {
          const m = PRESET_GUIDE_META[key];
          if (
            q.length > 0 &&
            !m.title.toLowerCase().includes(q) &&
            !m.domain.toLowerCase().includes(q) &&
            !key.toLowerCase().includes(q)
          ) {
            continue;
          }
          const btn = document.createElement("button");
          btn.type = "button";
          btn.className = key === activePreset ? "ggbi-guide-item is-selected" : "ggbi-guide-item";
          btn.setAttribute("data-quick-preset", key);
          btn.textContent = `[${m.domain}] ${m.title}`;
          btn.addEventListener("click", (evt) => {
            evt.stopPropagation();
            drawer.hidden = true;
            toggleBtn.setAttribute("aria-expanded", "false");
            onSelectPreset(key);
          });
          list.appendChild(btn);
          shown++;
          if (shown >= 18 && q.length === 0) {
            break;
          }
        }
      };
      search.addEventListener("input", () => renderList(search.value));
      renderList("");
      switchWrap.appendChild(list);
      drawer.appendChild(switchWrap);
    }

    const toggleDrawer = (open?: boolean): void => {
      const next = open === undefined ? drawer.hidden : open;
      drawer.hidden = !next;
      toggleBtn.setAttribute("aria-expanded", String(next));
    };

    toggleBtn.addEventListener("click", (evt) => {
      evt.stopPropagation();
      toggleDrawer();
    });
    closeBtn.addEventListener("click", (evt) => {
      evt.stopPropagation();
      toggleDrawer(false);
    });
    drawer.addEventListener("click", (evt) => {
      evt.stopPropagation();
    });

    widget.appendChild(toggleBtn);
    widget.appendChild(drawer);
    container.appendChild(widget);
  }

  private rebuildKeyIndex(): void {
    this.selectedKeys.clear();
    for (let i = 0; i < this.selectedIds.length; i++) {
      const key = getSelectionKey(this.selectedIds[i]);
      if (key !== null) {
        this.selectedKeys.add(key);
      }
    }
  }
}
