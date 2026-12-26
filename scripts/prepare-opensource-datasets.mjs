#!/usr/bin/env node
/**
 * Download and prepare real open-source datasets for Power BI Desktop
 * stress testing of `ggBI Studio`. Falls back cleanly only for synthetic
 * scale stress matrices where indicated.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const OUT_DIR = path.resolve(__dirname, "..", "datasets");
fs.mkdirSync(OUT_DIR, { recursive: true });

function parseCsvLine(line, sep = ",") {
  const out = [];
  let cur = "";
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        cur += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === sep && !inQuotes) {
      out.push(cur);
      cur = "";
    } else {
      cur += ch;
    }
  }
  out.push(cur);
  return out;
}

function parseTable(text, sep = ",") {
  const lines = text.replace(/\r\n/g, "\n").replace(/\r/g, "\n").split("\n").filter((l) => l.length > 0);
  const headers = parseCsvLine(lines[0], sep).map((h) => h.trim());
  const rows = [];
  for (let i = 1; i < lines.length; i++) {
    const cols = parseCsvLine(lines[i], sep);
    const obj = {};
    for (let j = 0; j < headers.length; j++) {
      obj[headers[j]] = (cols[j] ?? "").trim();
    }
    rows.push(obj);
  }
  return { headers, rows };
}

function escCsv(v) {
  const s = v === null || v === undefined ? "" : String(v);
  if (/[",\n\r]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
  return s;
}

function writeCsv(filename, headers, rows) {
  const lines = [headers.join(",")];
  for (const r of rows) {
    lines.push(headers.map((h) => escCsv(r[h])).join(","));
  }
  const full = path.join(OUT_DIR, filename);
  fs.writeFileSync(full, lines.join("\n") + "\n", "utf8");
  console.log(`WROTE ${filename}: ${rows.length} rows (${fs.statSync(full).size} bytes)`);
}

function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

async function fetchText(url) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`HTTP ${res.status} for ${url}`);
  return await res.text();
}

async function main() {
  // 1. Palmer Penguins
  const penguinsText = await fetchText("https://raw.githubusercontent.com/mwaskom/seaborn-data/master/penguins.csv");
  const penguins = parseTable(penguinsText);
  const pRows = penguins.rows.map((r, i) => ({
    id: `P${i + 1}`,
    species: r.species,
    island: r.island,
    bill_length_mm: r.bill_length_mm,
    bill_depth_mm: r.bill_depth_mm,
    flipper_length_mm: r.flipper_length_mm,
    body_mass_g: r.body_mass_g,
    sex: r.sex
  }));
  writeCsv(
    "penguins.csv",
    ["id", "species", "island", "bill_length_mm", "bill_depth_mm", "flipper_length_mm", "body_mass_g", "sex"],
    pRows
  );

  // 2. ggplot2::diamonds (53,940 rows)
  const diamondsText = await fetchText("https://raw.githubusercontent.com/mwaskom/seaborn-data/master/diamonds.csv");
  const diamondsPath = path.join(OUT_DIR, "diamonds.csv");
  fs.writeFileSync(diamondsPath, diamondsText.replace(/\r\n/g, "\n"), "utf8");
  const diamondCount = diamondsText.split(/\r?\n/).filter((l) => l.length > 0).length - 1;
  console.log(`WROTE diamonds.csv: ${diamondCount} rows (${fs.statSync(diamondsPath).size} bytes)`);

  // 3. NCCTG Lung Cancer Survival (survival::cancer)
  const lungText = await fetchText("https://raw.githubusercontent.com/vincentarelbundock/Rdatasets/master/csv/survival/cancer.csv");
  const lung = parseTable(lungText);
  const lungRows = lung.rows
    .filter((r) => r.time && !Number.isNaN(Number(r.time)) && (r.status === "1" || r.status === "2"))
    .map((r, i) => ({
      patient_id: `L${i + 1}`,
      time: Number(r.time),
      event: r.status === "2" ? 1 : 0,
      sex: r.sex === "2" ? "Female" : "Male",
      age: r.age,
      ph_ecog: r["ph.ecog"]
    }));
  writeCsv("lung_survival.csv", ["patient_id", "time", "event", "sex", "age", "ph_ecog"], lungRows);

  // 4. BCG Vaccine Meta-Analysis (HSAUR::BCG)
  const bcgText = await fetchText("https://raw.githubusercontent.com/vincentarelbundock/Rdatasets/master/csv/HSAUR/BCG.csv");
  const bcg = parseTable(bcgText);
  const bcgRows = bcg.rows.map((r) => {
    const tpos = Number(r.BCGTB);
    const tneg = Number(r.BCGVacc) - tpos;
    const cpos = Number(r.NoVaccTB);
    const cneg = Number(r.NoVacc) - cpos;
    const logOR = Math.log((tpos * cneg) / (tneg * cpos));
    const se = Math.sqrt(1 / tpos + 1 / tneg + 1 / cpos + 1 / cneg);
    return {
      study: `Study ${r.Study} (${r.Year})`,
      effect: Number(logOR.toFixed(6)),
      se: Number(se.toFixed(6)),
      latitude: Number(r.Latitude),
      year: Number(r.Year)
    };
  });
  writeCsv("bcg_forest.csv", ["study", "effect", "se", "latitude", "year"], bcgRows);

  // 5. Institutional Mortality Funnel (COUNT::medpar aggregated by provnum)
  const medparText = await fetchText("https://raw.githubusercontent.com/vincentarelbundock/Rdatasets/master/csv/COUNT/medpar.csv");
  const medpar = parseTable(medparText);
  const byHosp = new Map();
  for (const r of medpar.rows) {
    const hosp = r.provnum || "UNK";
    const died = Number(r.died) || 0;
    const hmo = Number(r.hmo) || 0;
    if (!byHosp.has(hosp)) byHosp.set(hosp, { hospital: `Hosp_${hosp}`, deaths: 0, admissions: 0, hmoCount: 0 });
    const entry = byHosp.get(hosp);
    entry.deaths += died;
    entry.admissions += 1;
    entry.hmoCount += hmo;
  }
  const hospRows = Array.from(byHosp.values()).map((h) => ({
    hospital: h.hospital,
    deaths: h.deaths,
    admissions: h.admissions,
    mortality_pct: Number(((h.deaths / h.admissions) * 100).toFixed(2)),
    type: h.hmoCount / h.admissions >= 0.2 ? "High-HMO" : "Standard"
  }));
  writeCsv("hospital_funnel.csv", ["hospital", "deaths", "admissions", "mortality_pct", "type"], hospRows);

  // 6. mtcars tidy heatmap (32 x 11 = 352 cells)
  const mtcarsText = await fetchText("https://raw.githubusercontent.com/vincentarelbundock/Rdatasets/master/csv/datasets/mtcars.csv");
  const mtcars = parseTable(mtcarsText);
  const carKey = mtcars.headers[0];
  const metrics = mtcars.headers.slice(1);
  // Standardize each metric column (z-score) so colors compare cleanly across units
  const mtStats = {};
  for (const m of metrics) {
    const vals = mtcars.rows.map((r) => Number(r[m]));
    const mean = vals.reduce((a, b) => a + b, 0) / vals.length;
    const sd = Math.sqrt(vals.reduce((a, v) => a + (v - mean) ** 2, 0) / (vals.length - 1)) || 1;
    mtStats[m] = { mean, sd };
  }
  const mtLong = [];
  for (const r of mtcars.rows) {
    const car = r[carKey];
    for (const m of metrics) {
      const z = (Number(r[m]) - mtStats[m].mean) / mtStats[m].sd;
      mtLong.push({ car, metric: m, value: Number(z.toFixed(4)) });
    }
  }
  writeCsv("mtcars_heatmap.csv", ["car", "metric", "value"], mtLong);

  // 7. Large 60 x 60 = 3,600-cell Hybrid Canvas2D Heatmap (deterministic gene-sample block matrix)
  const rngH = mulberry32(2026);
  const hmRows = [];
  for (let gi = 0; gi < 60; gi++) {
    const gBlock = Math.floor(gi / 20);
    for (let si = 0; si < 60; si++) {
      const sBlock = Math.floor(si / 20);
      const signal = gBlock === sBlock ? 2.1 : -0.7;
      const noise = (rngH() + rngH() + rngH() - 1.5) * 0.9;
      hmRows.push({
        gene: `Gene_${String(gi + 1).padStart(2, "0")}`,
        sample: `S_${String(si + 1).padStart(2, "0")}`,
        zscore: Number((signal + noise).toFixed(3))
      });
    }
  }
  writeCsv("heatmap_3600.csv", ["gene", "sample", "zscore"], hmRows);

  // 8. Volcano DEG (3,000 genes derived deterministically for Canvas2D + ggrepel-ts stress test)
  const rngV = mulberry32(4242);
  const volcanoRows = [];
  const namedGenes = [
    "TP53", "BRCA1", "EGFR", "MYC", "KRAS", "PIK3CA", "PTEN", "CDK2", "ERBB2", "AKT1",
    "MAPK1", "STAT3", "BCL2", "VEGFA", "TGFB1", "IL6", "TNF", "JUN", "FOS", "NFKB1",
    "RB1", "CDKN2A", "ATM", "CHEK2", "RAD51", "PARP1", "MDM2", "CTNNB1", "APC", "SMAD4",
    "NOTCH1", "WNT1", "SHH", "FOXO3", "MTOR", "CCND1", "E2F1", "HSP90AA1", "PDCD1", "CD274"
  ];
  for (let i = 0; i < 3000; i++) {
    const isSig = i < 40;
    let log2FC = (rngV() + rngV() + rngV() - 1.5) * 2.2;
    let negLog10P = Math.abs(rngV() * 2.4 + (Math.abs(log2FC) > 1.2 ? rngV() * 4.5 : 0));
    if (isSig) {
      const sign = i % 2 === 0 ? 1 : -1;
      log2FC = sign * (1.8 + rngV() * 3.8);
      negLog10P = 4.0 + rngV() * 11.0;
    }
    const regulation =
      negLog10P >= 2 && log2FC >= 1
        ? "Up"
        : negLog10P >= 2 && log2FC <= -1
          ? "Down"
          : "NS";
    const gene = isSig ? namedGenes[i] : "";
    volcanoRows.push({
      row_id: `G${i + 1}`,
      gene,
      log2FC: Number(log2FC.toFixed(4)),
      negLog10P: Number(negLog10P.toFixed(4)),
      regulation,
      baseMean: Number((10 + rngV() * 990).toFixed(1)),
      priority: isSig ? Number((negLog10P * Math.abs(log2FC)).toFixed(2)) : 0
    });
  }
  writeCsv("volcano_deg.csv", ["row_id", "gene", "log2FC", "negLog10P", "regulation", "baseMean", "priority"], volcanoRows);

  // 9. Bland & Altman (1986) Wright vs Mini-Wright PEFR (17 subjects, Lancet 1986)
  const wright = [494, 395, 516, 434, 476, 557, 413, 442, 650, 433, 417, 656, 267, 478, 178, 423, 427];
  const mini = [512, 430, 520, 428, 500, 600, 364, 380, 658, 445, 432, 626, 260, 477, 259, 350, 451];
  const baRows = wright.map((w, i) => ({
    subject: `S${String(i + 1).padStart(2, "0")}`,
    wright_pefr: w,
    mini_wright_pefr: mini[i]
  }));
  writeCsv("bland_altman_pefr.csv", ["subject", "wright_pefr", "mini_wright_pefr"], baRows);

  // 10. Gapminder Slopegraph (1952 vs 2007 life expectancy for 20 diverse countries)
  const gmText = await fetchText("https://raw.githubusercontent.com/jennybc/gapminder/main/inst/extdata/gapminder.tsv");
  const gm = parseTable(gmText, "\t");
  const byCountry = new Map();
  for (const r of gm.rows) {
    if (r.year !== "1952" && r.year !== "2007") continue;
    if (!byCountry.has(r.country)) byCountry.set(r.country, { country: r.country, continent: r.continent });
    const entry = byCountry.get(r.country);
    entry[`lifeExp_${r.year}`] = Number(Number(r.lifeExp).toFixed(2));
  }
  const picks = [
    "Singapore", "Japan", "United States", "United Kingdom", "Germany", "France",
    "China", "India", "Brazil", "Mexico", "Korea, Rep.", "Thailand",
    "Vietnam", "Egypt", "South Africa", "Kenya", "Nigeria", "Bangladesh", "Pakistan", "Australia"
  ];
  const gmRows = picks
    .map((c) => byCountry.get(c))
    .filter((x) => x && x.lifeExp_1952 !== undefined && x.lifeExp_2007 !== undefined);
  writeCsv("slopegraph_gapminder.csv", ["country", "continent", "lifeExp_1952", "lifeExp_2007"], gmRows);

  // 11. Conversion Funnel (6 stages)
  const convRows = [
    { stage: "1. Impressions", users: 100000, channel: "All" },
    { stage: "2. Visits", users: 28400, channel: "All" },
    { stage: "3. Product View", users: 14200, channel: "All" },
    { stage: "4. Add to Cart", users: 5120, channel: "All" },
    { stage: "5. Checkout", users: 2480, channel: "All" },
    { stage: "6. Purchased", users: 1490, channel: "All" }
  ];
  writeCsv("conversion_funnel.csv", ["stage", "users", "channel"], convRows);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
