export const OMICS_MODULE_VERSION = "0.1.0";

export {
  CHI_SQ_1_MEDIAN,
  MIN_P_VALUE,
  probit,
  normalizeChromosome,
  computeManhattanAndQq,
  type ChromosomeInfo,
  type ManhattanVariantInput,
  type ManhattanOptions,
  type ManhattanHitClass,
  type ManhattanPoint,
  type ManhattanChromosomeBand,
  type QqPoint,
  type ManhattanQqResult
} from "./manhattanQq.js";

export {
  computeOncoPrint,
  type OncoPrintRecord,
  type OncoPrintGeneStat,
  type OncoPrintSampleStat,
  type OncoPrintCell,
  type OncoPrintResult
} from "./oncoprint.js";

export {
  computeGseaRunningScore,
  computeMaPlotStats,
  type GseaRankedItem,
  type GseaOptions,
  type GseaCurvePoint,
  type GseaLeadingEdgeItem,
  type GseaResult,
  type MaPointInput,
  type MaLogScale,
  type MaDeStatus,
  type MaPlotOptions,
  type MaPlotPoint,
  type MaPlotResult
} from "./gseaMa.js";

export {
  computeChordLayout,
  type ChordLinkInput,
  type ChordLayoutOptions,
  type ChordNode,
  type ChordRibbon,
  type ChordLayoutResult
} from "./chordCircos.js";

export {
  computePhyloTree,
  type PhyloLayout,
  type PhyloEdgeInput,
  type PhyloTreeOptions,
  type PhyloNode,
  type PhyloLink,
  type PhyloTreeResult
} from "./phyloTree.js";

export {
  computeScrnaDotplot,
  type ScrnaDotplotRowInput,
  type ScrnaDotplotCell,
  type ScrnaDotplotResult
} from "./scrnaDotplot.js";
