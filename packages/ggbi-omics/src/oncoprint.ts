/**
 * OncoPrint mutation matrix and mutual-exclusivity memo-sort computations.
 * Zero-dependency, pure TypeScript, CSP-safe, deterministic.
 */

export interface OncoPrintRecord {
  gene: string;
  sample: string;
  /** Single alteration or multi-alteration string separated by ";" or ",". */
  alteration: string;
}

export interface OncoPrintGeneStat {
  gene: string;
  alteredCount: number;
  alteredPct: number;
  alterationCounts: Record<string, number>;
}

export interface OncoPrintSampleStat {
  sample: string;
  /** Number of unique genes altered in this sample. */
  alteredGeneCount: number;
  /** Total unique gene-alteration events in this sample. */
  totalAlterationCount: number;
  alterationCounts: Record<string, number>;
}

export interface OncoPrintCell {
  gene: string;
  sample: string;
  geneIndex: number;
  sampleIndex: number;
  alterations: string[];
}

export interface OncoPrintResult {
  /** Memo-sorted gene order (highest alteration frequency first, then alphabetical). */
  genes: string[];
  /** Memo-sorted sample order (lexicographic binary alteration profile across memo-sorted genes). */
  samples: string[];
  geneStats: OncoPrintGeneStat[];
  sampleStats: OncoPrintSampleStat[];
  /** Distinct alteration types encountered, sorted lexicographically. */
  alterationTypes: string[];
  /** Sparse list of altered cells indexed against memo-sorted genes & samples. */
  cells: OncoPrintCell[];
  /** Dense [geneIndex][sampleIndex] matrix of deduplicated alteration arrays. */
  matrix: string[][][];
  totalGenes: number;
  totalSamples: number;
}

function parseAlterations(raw: string): string[] {
  if (!raw) return [];
  const parts = raw.split(/[;,]/);
  const out: string[] = [];
  for (let i = 0; i < parts.length; i++) {
    const token = parts[i].trim();
    if (token.length > 0) {
      out.push(token);
    }
  }
  return out;
}

/**
 * Build a gene x sample alteration map, apply mutual-exclusivity memo-sort,
 * and compute per-gene percentages, alteration counts, and per-sample mutation burdens.
 */
export function computeOncoPrint(records: OncoPrintRecord[]): OncoPrintResult {
  const geneSet = new Set<string>();
  const sampleSet = new Set<string>();
  const alterationTypeSet = new Set<string>();
  const geneSampleMap = new Map<string, Map<string, Set<string>>>();

  for (let i = 0; i < records.length; i++) {
    const rec = records[i];
    const gene = String(rec.gene ?? "").trim();
    const sample = String(rec.sample ?? "").trim();
    if (!gene || !sample) continue;

    geneSet.add(gene);
    sampleSet.add(sample);

    let sampleMap = geneSampleMap.get(gene);
    if (!sampleMap) {
      sampleMap = new Map<string, Set<string>>();
      geneSampleMap.set(gene, sampleMap);
    }

    const tokens = parseAlterations(String(rec.alteration ?? ""));
    if (tokens.length > 0) {
      let alts = sampleMap.get(sample);
      if (!alts) {
        alts = new Set<string>();
        sampleMap.set(sample, alts);
      }
      for (const tok of tokens) {
        alts.add(tok);
        alterationTypeSet.add(tok);
      }
    }
  }

  const totalGenes = geneSet.size;
  const totalSamples = sampleSet.size;
  if (totalGenes === 0 || totalSamples === 0) {
    return {
      genes: [],
      samples: [],
      geneStats: [],
      sampleStats: [],
      alterationTypes: [],
      cells: [],
      matrix: [],
      totalGenes: 0,
      totalSamples: 0
    };
  }

  // Compute raw gene alteration frequencies for memo-sort.
  const geneFreq = new Map<string, number>();
  for (const gene of geneSet) {
    const sampleMap = geneSampleMap.get(gene);
    let count = 0;
    if (sampleMap) {
      for (const alts of sampleMap.values()) {
        if (alts.size > 0) count++;
      }
    }
    geneFreq.set(gene, count);
  }

  // Sort genes by alteration frequency desc, then name asc.
  const genes = Array.from(geneSet).sort((a, b) => {
    const fa = geneFreq.get(a) ?? 0;
    const fb = geneFreq.get(b) ?? 0;
    if (fb !== fa) return fb - fa;
    return a.localeCompare(b);
  });

  // Memo-sort samples lexicographically by binary alteration profile across memo-sorted genes.
  const samples = Array.from(sampleSet).sort((a, b) => {
    for (let g = 0; g < genes.length; g++) {
      const sampleMap = geneSampleMap.get(genes[g]);
      const aAltered = sampleMap && (sampleMap.get(a)?.size ?? 0) > 0 ? 1 : 0;
      const bAltered = sampleMap && (sampleMap.get(b)?.size ?? 0) > 0 ? 1 : 0;
      if (bAltered !== aAltered) return bAltered - aAltered;
    }
    return a.localeCompare(b);
  });

  const alterationTypes = Array.from(alterationTypeSet).sort((a, b) => a.localeCompare(b));

  // Build ordered stats, sparse cells, and dense matrix.
  const matrix: string[][][] = new Array(genes.length);
  const cells: OncoPrintCell[] = [];
  const geneStats: OncoPrintGeneStat[] = new Array(genes.length);

  const sampleAlteredGeneCounts = new Array<number>(samples.length).fill(0);
  const sampleTotalAltCounts = new Array<number>(samples.length).fill(0);
  const sampleAltMaps: Array<Record<string, number>> = samples.map(() => ({}));

  for (let g = 0; g < genes.length; g++) {
    const gene = genes[g];
    const sampleMap = geneSampleMap.get(gene);
    const row: string[][] = new Array(samples.length);
    const geneAltCounts: Record<string, number> = {};
    let alteredCount = 0;

    for (let s = 0; s < samples.length; s++) {
      const sample = samples[s];
      const altSet = sampleMap?.get(sample);
      const alterations = altSet ? Array.from(altSet) : [];
      row[s] = alterations;

      if (alterations.length > 0) {
        alteredCount++;
        sampleAlteredGeneCounts[s]++;
        sampleTotalAltCounts[s] += alterations.length;

        const sMap = sampleAltMaps[s];
        for (const alt of alterations) {
          geneAltCounts[alt] = (geneAltCounts[alt] ?? 0) + 1;
          sMap[alt] = (sMap[alt] ?? 0) + 1;
        }

        cells.push({
          gene,
          sample,
          geneIndex: g,
          sampleIndex: s,
          alterations
        });
      }
    }

    matrix[g] = row;
    geneStats[g] = {
      gene,
      alteredCount,
      alteredPct: (alteredCount / totalSamples) * 100,
      alterationCounts: geneAltCounts
    };
  }

  const sampleStats: OncoPrintSampleStat[] = samples.map((sample, s) => ({
    sample,
    alteredGeneCount: sampleAlteredGeneCounts[s],
    totalAlterationCount: sampleTotalAltCounts[s],
    alterationCounts: sampleAltMaps[s]
  }));

  return {
    genes,
    samples,
    geneStats,
    sampleStats,
    alterationTypes,
    cells,
    matrix,
    totalGenes: genes.length,
    totalSamples: samples.length
  };
}
