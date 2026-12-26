(function () {
  "use strict";

  const CHARTS = [
    {
      id: "volcano_repel",
      title: "Volcano + LOESS + ggrepel-ts",
      dataset: "volcano_deg · 3,000 genes",
      img: "assets/screenshots/volcano_repel.png",
      categories: ["statistical", "canvas2d", "repel"],
      tags: ["Canvas2D", "LOESS", "ggrepel-ts", "Legend"],
      desc: "3,000 genes plotted via hybrid Canvas2D with a LOESS (span=0.75) curve, rounded top-right regulation legend, and 40 non-overlapping gene labels.",
      wells: "X=log2FC · Y=negLog10P · Color=regulation · Size=baseMean · Repel Label=gene · Label Priority=priority",
      rcode: "ggplot(deg, aes(log2FC, negLog10P, color = regulation, label = gene)) +\n  geom_point() + geom_smooth(method = 'loess') +\n  ggrepel::geom_text_repel()"
    },
    {
      id: "spiegelhalter_funnel",
      title: "Spiegelhalter Funnel Plot",
      dataset: "hospital_funnel · 54 hospitals",
      img: "assets/screenshots/spiegelhalter_funnel.png",
      categories: ["statistical", "repel"],
      tags: ["Spiegelhalter", "Overdispersion φ", "ggrepel-ts"],
      desc: "Binomial institutional funnel with Winsorized overdispersion (target=0.343, φ=1.34 adj), 95% & 99.8% control limits, amber warning outliers, and 54 clean labels.",
      wells: "Y=deaths · Y2=admissions · Color=type · Repel Label=hospital",
      rcode: "FunnelPlotR::funnel_plot(\n  numerator = deaths, denominator = admissions,\n  group = hospital, data_type = 'PR', overdispersion = TRUE\n)"
    },
    {
      id: "mtcars_heatmap",
      title: "Clustered Heatmap (SVG + Row Labels)",
      dataset: "mtcars_heatmap · 352 cells",
      img: "assets/screenshots/mtcars_heatmap.png",
      categories: ["statistical"],
      tags: ["Ward.D2", "RdBu", "SVG Dendrograms", "Row Labels"],
      desc: "32×11 z-scored matrix clustered with Ward.D2 linkage in ColorBrewer RdBu Diverging, showing top & left dendrograms, all 32 right-side row labels, and active cell selection.",
      wells: "X=metric · Y=value · Color=car",
      rcode: "ComplexHeatmap::Heatmap(\n  mat, clustering_method_rows = 'ward.D2',\n  clustering_method_columns = 'ward.D2'\n)"
    },
    {
      id: "heatmap_3600_canvas2d",
      title: "Clustered Heatmap (3,600 Cells Canvas2D)",
      dataset: "heatmap_3600 · 60×60 matrix",
      img: "assets/screenshots/heatmap_3600_canvas2d.png",
      categories: ["statistical", "canvas2d"],
      tags: ["Canvas2D", "Ward.D2", "3,600 Cells"],
      desc: "Auto-switches cell grid to Canvas2D above 2,500 cells while keeping vector SVG dendrograms crisp — recovering all 3 planted 20×20 diagonal blocks.",
      wells: "X=sample · Y=zscore · Color=gene",
      rcode: "pheatmap::pheatmap(mat_60x60, clustering_method = 'ward.D2')"
    },
    {
      id: "kaplan_meier",
      title: "Kaplan-Meier Survival + At-Risk Table",
      dataset: "lung_survival · 228 patients",
      img: "assets/screenshots/kaplan_meier.png",
      categories: ["statistical"],
      tags: ["Greenwood CI", "Log-Rank", "At-Risk Table"],
      desc: "Okabe-Ito survival step curves extending cleanly through final censored '+' marks, 95% log-log Greenwood CI ribbons, Mantel-Haenszel log-rank test, and synchronized At-Risk table.",
      wells: "X=time · Y=event · Color=sex (bind patient_id to Tooltips to keep tied times distinct)",
      rcode: "fit <- survfit(Surv(time, event) ~ sex, data = lung)\nsurvminer::ggsurvplot(fit, conf.int = TRUE, risk.table = TRUE, pval = TRUE)"
    },
    {
      id: "forest_plot",
      title: "Meta-Analysis Forest Plot",
      dataset: "bcg_forest · 13 trials",
      img: "assets/screenshots/forest_plot.png",
      categories: ["statistical"],
      tags: ["Fixed + Random (DL)", "I²", "Natural Sort"],
      desc: "Naturally sorted Study 1..13 with inverse-variance squares, 95% CI whiskers, Fixed (-0.44) & DerSimonian-Laird Random (-0.75) diamonds, and clean I²/Q/τ² footer.",
      wells: "X=study · Y=effect · Y2=se",
      rcode: "metafor::forest(metafor::rma(yi = effect, sei = se, slab = study, data = bcg))"
    },
    {
      id: "bland_altman",
      title: "Bland-Altman Agreement Plot",
      dataset: "bland_altman_pefr · 17 subjects",
      img: "assets/screenshots/bland_altman.png",
      categories: ["statistical", "repel"],
      tags: ["t-based 95% CI", "ggrepel-ts", "LoA Beads"],
      desc: "Mean vs. difference with Bias (-2.12), ±1.96 SD Limits of Agreement (73.86 / -78.1), exact t-based 95% CI bands, amber outlier S15, and labels repelled clear of reference lines.",
      wells: "Y=wright_pefr · Y2=mini_wright_pefr · Repel Label=subject (leave X empty)",
      rcode: "blandr::blandr.draw(wright_pefr, mini_wright_pefr)"
    },
    {
      id: "slopegraph_gapminder",
      title: "Dumbbell / Slopegraph",
      dataset: "slopegraph_gapminder · 20 countries",
      img: "assets/screenshots/slopegraph_gapminder.png",
      categories: ["repel"],
      tags: ["Dynamic Margin", "ggrepel-ts", "Delta Labels"],
      desc: "Categorical X switches bland_altman into Dumbbell/Slopegraph mode with full unambiguous country names (United Kingdom vs. United States) and repelled delta labels.",
      wells: "X=country · Y=lifeExp_1952 · Y2=lifeExp_2007 · Color=continent",
      rcode: "ggplot(gap, aes(y = country)) +\n  geom_segment(aes(x = lifeExp_1952, xend = lifeExp_2007, yend = country))"
    },
    {
      id: "diamonds_54k_canvas2d",
      title: "High-Density Scatter (54k Source Rows)",
      dataset: "diamonds · 53,940 CSV rows",
      img: "assets/screenshots/diamonds_54k_canvas2d.png",
      categories: ["canvas2d"],
      tags: ["Canvas2D", "window: 10,000", "Legend"],
      desc: "Stress test against ggplot2::diamonds demonstrating automatic Canvas2D rendering, Power BI segmented window capping, and discrete cut legend with zero UI freeze.",
      wells: "X=carat · Y=price · Color=cut",
      rcode: "ggplot(diamonds, aes(carat, price, color = cut)) +\n  geom_point(alpha = 0.6)"
    },
    {
      id: "conversion_funnel",
      title: "Conversion Funnel",
      dataset: "conversion_funnel · 6 stages",
      img: "assets/screenshots/conversion_funnel.png",
      categories: ["statistical"],
      tags: ["Step %", "Cumulative %", "SVG"],
      desc: "Stepped symmetrical trapezoid funnel showing stage counts (100,000 → 1,490) with aligned step-over-step and cumulative conversion percentages.",
      wells: "X=stage · Y=users · Color=channel",
      rcode: "ggplot(stages, aes(stage, users, fill = stage)) + geom_col()"
    },
    {
      id: "raincloud_penguins",
      title: "Raincloud Plot (coord_flip)",
      dataset: "penguins · 344 rows",
      img: "assets/screenshots/raincloud_penguins.png",
      categories: ["distributions"],
      tags: ["Half-KDE", "Boxplot", "coord_flip"],
      desc: "Combines half-violin Gaussian KDE (Silverman nrd0), boxplot IQR, mean ± SE marker, and deterministic Mulberry32 raindrops.",
      wells: "X=species · Y=bill_length_mm · Color=species (coord_flip = On)",
      rcode: "ggplot(penguins, aes(species, bill_length_mm, fill = species)) +\n  ggdist::stat_halfeye() + geom_boxplot() + coord_flip()"
    },
    {
      id: "ridgeline_penguins",
      title: "Ridgeline Plot (ggridges)",
      dataset: "penguins · 344 rows",
      img: "assets/screenshots/ridgeline_penguins.png",
      categories: ["distributions"],
      tags: ["KDE", "Quantiles", "Okabe-Ito"],
      desc: "Overlapping kernel density ridges with Q25 / Q50 / Q75 quantile ticks per group (v1.1.0 adds dynamic top headroom to eliminate peak clipping).",
      wells: "X=species · Y=bill_length_mm · Color=species",
      rcode: "ggplot(penguins, aes(bill_length_mm, species, fill = species)) +\n  ggridges::geom_density_ridges(quantile_lines = TRUE)"
    },
    {
      id: "violin_crossfilter",
      title: "Violin + Native Slicer Cross-Filter",
      dataset: "penguins · compact tile",
      img: "assets/screenshots/violin_crossfilter.png",
      categories: ["distributions"],
      tags: ["Cross-Filter", "Compact Tile", "Okabe-Ito"],
      desc: "Native Power BI Slicer (species = Adelie) cross-filtering a compact ~210×200 Violin + Beeswarm tile with live axis rescaling.",
      wells: "X=species · Y=bill_length_mm · Color=species",
      rcode: "ggplot(penguins, aes(species, bill_length_mm, fill = species)) +\n  geom_violin() + ggbeeswarm::geom_sina()"
    }
  ];

  const grid = document.getElementById("gallery-grid");
  const filterBtns = Array.from(document.querySelectorAll(".filter-btn"));
  const lightbox = document.getElementById("lightbox");
  const lbImg = document.getElementById("lb-img");
  const lbTitle = document.getElementById("lb-title");
  const lbDataset = document.getElementById("lb-dataset");
  const lbDesc = document.getElementById("lb-desc");
  const lbWells = document.getElementById("lb-wells");
  const lbRcode = document.getElementById("lb-rcode");
  const themeToggle = document.getElementById("theme-toggle");

  function openLightbox(item) {
    lbImg.src = item.img;
    lbImg.alt = item.title;
    lbTitle.textContent = item.title;
    lbDataset.textContent = item.dataset;
    lbDesc.textContent = item.desc;
    lbWells.textContent = item.wells;
    lbRcode.textContent = item.rcode;
    lightbox.hidden = false;
    document.body.style.overflow = "hidden";
  }

  function closeLightbox() {
    lightbox.hidden = true;
    document.body.style.overflow = "";
  }

  function renderGallery(filter) {
    while (grid.firstChild) {
      grid.removeChild(grid.firstChild);
    }
    const items = filter === "all"
      ? CHARTS
      : CHARTS.filter((c) => c.categories.includes(filter));

    for (const item of items) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "chart-card";
      btn.setAttribute("aria-label", `Inspect ${item.title}`);

      const img = document.createElement("img");
      img.className = "chart-thumb";
      img.src = item.img;
      img.alt = item.title;
      img.loading = "lazy";

      const body = document.createElement("div");
      body.className = "chart-body";

      const head = document.createElement("div");
      head.className = "chart-head";

      const h3 = document.createElement("h3");
      h3.textContent = item.title;

      const badge = document.createElement("span");
      badge.className = "badge";
      badge.textContent = item.dataset.split(" · ")[0];

      head.appendChild(h3);
      head.appendChild(badge);

      const desc = document.createElement("p");
      desc.textContent = item.desc;

      const tags = document.createElement("div");
      tags.className = "chart-tags";
      for (const t of item.tags) {
        const span = document.createElement("span");
        span.className = "tag";
        span.textContent = t;
        tags.appendChild(span);
      }

      body.appendChild(head);
      body.appendChild(desc);
      body.appendChild(tags);
      btn.appendChild(img);
      btn.appendChild(body);
      btn.addEventListener("click", () => openLightbox(item));
      grid.appendChild(btn);
    }
  }

  for (const btn of filterBtns) {
    btn.addEventListener("click", () => {
      for (const b of filterBtns) b.classList.remove("active");
      btn.classList.add("active");
      renderGallery(btn.dataset.filter || "all");
    });
  }

  lightbox.addEventListener("click", (evt) => {
    const target = evt.target;
    if (target instanceof HTMLElement && target.dataset.close === "true") {
      closeLightbox();
    }
  });

  document.addEventListener("keydown", (evt) => {
    if (evt.key === "Escape" && !lightbox.hidden) {
      closeLightbox();
    }
  });

  const savedTheme = localStorage.getItem("ggbi-theme");
  if (savedTheme === "dark" || savedTheme === "light") {
    document.documentElement.setAttribute("data-theme", savedTheme);
  }
  themeToggle.addEventListener("click", () => {
    const current = document.documentElement.getAttribute("data-theme");
    const next = current === "dark" ? "light" : "dark";
    document.documentElement.setAttribute("data-theme", next);
    localStorage.setItem("ggbi-theme", next);
  });

  renderGallery("all");
})();
