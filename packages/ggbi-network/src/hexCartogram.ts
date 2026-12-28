export type HexPreset = "us_states" | "sg_areas" | "world_regions" | "custom";

export interface HexGridTile {
  q: number;
  r: number;
  code: string;
  name: string;
}

export interface HexCartogramRecord {
  region: string;
  value: number;
  label?: string;
}

export interface HexCartogramOptions {
  preset?: HexPreset | "auto";
  padding?: number;
}

export interface HexVertex {
  x: number;
  y: number;
}

export interface HexCartogramTile {
  code: string;
  name: string;
  matchedRegion: string | null;
  value: number | null;
  hasData: boolean;
  q: number;
  r: number;
  cx: number;
  cy: number;
  vertices: HexVertex[];
}

export interface HexCartogramResult {
  preset: HexPreset;
  tiles: HexCartogramTile[];
  hexRadius: number;
  vertexOffsets: HexVertex[];
  matchedCount: number;
  unmatchedRegions: string[];
  minValue: number | null;
  maxValue: number | null;
}

function offsetToAxial(
  col: number,
  row: number,
  code: string,
  name: string
): HexGridTile {
  return {
    q: col - Math.floor(row / 2),
    r: row,
    code,
    name
  };
}

/**
 * 51-tile offline pointy-top axial hex grid for the 50 US states + DC.
 */
export const US_STATES_HEX: readonly HexGridTile[] = [
  offsetToAxial(0, 0, "AK", "Alaska"),
  offsetToAxial(11, 0, "ME", "Maine"),

  offsetToAxial(9, 1, "VT", "Vermont"),
  offsetToAxial(10, 1, "NH", "New Hampshire"),

  offsetToAxial(0, 2, "WA", "Washington"),
  offsetToAxial(1, 2, "ID", "Idaho"),
  offsetToAxial(2, 2, "MT", "Montana"),
  offsetToAxial(3, 2, "ND", "North Dakota"),
  offsetToAxial(4, 2, "MN", "Minnesota"),
  offsetToAxial(5, 2, "IL", "Illinois"),
  offsetToAxial(6, 2, "WI", "Wisconsin"),
  offsetToAxial(7, 2, "MI", "Michigan"),
  offsetToAxial(8, 2, "NY", "New York"),
  offsetToAxial(9, 2, "MA", "Massachusetts"),
  offsetToAxial(10, 2, "RI", "Rhode Island"),

  offsetToAxial(0, 3, "OR", "Oregon"),
  offsetToAxial(1, 3, "NV", "Nevada"),
  offsetToAxial(2, 3, "WY", "Wyoming"),
  offsetToAxial(3, 3, "SD", "South Dakota"),
  offsetToAxial(4, 3, "IA", "Iowa"),
  offsetToAxial(5, 3, "IN", "Indiana"),
  offsetToAxial(6, 3, "OH", "Ohio"),
  offsetToAxial(7, 3, "PA", "Pennsylvania"),
  offsetToAxial(8, 3, "NJ", "New Jersey"),
  offsetToAxial(9, 3, "CT", "Connecticut"),

  offsetToAxial(0, 4, "CA", "California"),
  offsetToAxial(1, 4, "UT", "Utah"),
  offsetToAxial(2, 4, "CO", "Colorado"),
  offsetToAxial(3, 4, "NE", "Nebraska"),
  offsetToAxial(4, 4, "MO", "Missouri"),
  offsetToAxial(5, 4, "KY", "Kentucky"),
  offsetToAxial(6, 4, "WV", "West Virginia"),
  offsetToAxial(7, 4, "VA", "Virginia"),
  offsetToAxial(8, 4, "MD", "Maryland"),
  offsetToAxial(9, 4, "DE", "Delaware"),

  offsetToAxial(1, 5, "AZ", "Arizona"),
  offsetToAxial(2, 5, "NM", "New Mexico"),
  offsetToAxial(3, 5, "KS", "Kansas"),
  offsetToAxial(4, 5, "AR", "Arkansas"),
  offsetToAxial(5, 5, "TN", "Tennessee"),
  offsetToAxial(6, 5, "NC", "North Carolina"),
  offsetToAxial(7, 5, "SC", "South Carolina"),
  offsetToAxial(8, 5, "DC", "District of Columbia"),

  offsetToAxial(3, 6, "OK", "Oklahoma"),
  offsetToAxial(4, 6, "LA", "Louisiana"),
  offsetToAxial(5, 6, "MS", "Mississippi"),
  offsetToAxial(6, 6, "AL", "Alabama"),
  offsetToAxial(7, 6, "GA", "Georgia"),

  offsetToAxial(0, 7, "HI", "Hawaii"),
  offsetToAxial(3, 7, "TX", "Texas"),
  offsetToAxial(7, 7, "FL", "Florida")
];

/**
 * 28 unique major Singapore URA Planning Areas axial hex grid.
 */
export const SG_AREAS_HEX: readonly HexGridTile[] = [
  offsetToAxial(2, 0, "SBW", "Sembawang"),
  offsetToAxial(3, 0, "YSH", "Yishun"),

  offsetToAxial(1, 1, "WDL", "Woodlands"),
  offsetToAxial(3, 1, "AMK", "Ang Mo Kio"),
  offsetToAxial(4, 1, "SKG", "Sengkang"),
  offsetToAxial(5, 1, "PGL", "Punggol"),

  offsetToAxial(0, 2, "CCK", "Choa Chu Kang"),
  offsetToAxial(1, 2, "BPJ", "Bukit Panjang"),
  offsetToAxial(3, 2, "BSH", "Bishan"),
  offsetToAxial(4, 2, "SRG", "Serangoon"),
  offsetToAxial(5, 2, "HGN", "Hougang"),
  offsetToAxial(6, 2, "PSR", "Pasir Ris"),

  offsetToAxial(0, 3, "JRW", "Jurong West"),
  offsetToAxial(1, 3, "BBT", "Bukit Batok"),
  offsetToAxial(2, 3, "BTM", "Bukit Timah"),
  offsetToAxial(3, 3, "NVN", "Novena"),
  offsetToAxial(4, 3, "TPY", "Toa Payoh"),
  offsetToAxial(5, 3, "KLG", "Kallang"),
  offsetToAxial(6, 3, "TMP", "Tampines"),

  offsetToAxial(0, 4, "JRE", "Jurong East"),
  offsetToAxial(1, 4, "CLM", "Clementi"),
  offsetToAxial(2, 4, "QUT", "Queenstown"),
  offsetToAxial(3, 4, "ORC", "Orchard"),
  offsetToAxial(4, 4, "CTN", "Central"),
  offsetToAxial(5, 4, "GYL", "Geylang"),
  offsetToAxial(6, 4, "BDK", "Bedok"),

  offsetToAxial(3, 5, "BMR", "Bukit Merah"),
  offsetToAxial(5, 5, "MPR", "Marine Parade")
];

/**
 * 30 major countries/regions ISO-3 offline axial hex grid.
 */
export const WORLD_REGIONS_HEX: readonly HexGridTile[] = [
  offsetToAxial(1, 0, "CAN", "Canada"),
  offsetToAxial(4, 0, "NOR", "Norway"),
  offsetToAxial(5, 0, "SWE", "Sweden"),

  offsetToAxial(1, 1, "USA", "United States"),
  offsetToAxial(3, 1, "GBR", "United Kingdom"),
  offsetToAxial(4, 1, "NLD", "Netherlands"),
  offsetToAxial(5, 1, "POL", "Poland"),
  offsetToAxial(7, 1, "CHN", "China"),
  offsetToAxial(8, 1, "KOR", "South Korea"),
  offsetToAxial(9, 1, "JPN", "Japan"),

  offsetToAxial(1, 2, "MEX", "Mexico"),
  offsetToAxial(3, 2, "FRA", "France"),
  offsetToAxial(4, 2, "DEU", "Germany"),
  offsetToAxial(5, 2, "CHE", "Switzerland"),
  offsetToAxial(7, 2, "IND", "India"),
  offsetToAxial(8, 2, "VNM", "Vietnam"),
  offsetToAxial(9, 2, "PHL", "Philippines"),

  offsetToAxial(3, 3, "ESP", "Spain"),
  offsetToAxial(4, 3, "ITA", "Italy"),
  offsetToAxial(5, 3, "EGY", "Egypt"),
  offsetToAxial(6, 3, "ARE", "United Arab Emirates"),
  offsetToAxial(7, 3, "THA", "Thailand"),
  offsetToAxial(8, 3, "MYS", "Malaysia"),

  offsetToAxial(2, 4, "BRA", "Brazil"),
  offsetToAxial(8, 4, "SGP", "Singapore"),
  offsetToAxial(9, 4, "IDN", "Indonesia"),

  offsetToAxial(2, 5, "ARG", "Argentina"),
  offsetToAxial(5, 5, "ZAF", "South Africa"),
  offsetToAxial(8, 5, "AUS", "Australia"),
  offsetToAxial(9, 5, "NZL", "New Zealand")
];

const SQRT3 = Math.sqrt(3);

function normalizeKey(raw: string): string {
  return raw.trim().toLowerCase().replace(/\s+/g, " ");
}

function clamp(value: number, min: number, max: number): number {
  if (value < min) return min;
  if (value > max) return max;
  return value;
}

function buildPresetLookup(grid: readonly HexGridTile[]): Map<string, HexGridTile> {
  const map = new Map<string, HexGridTile>();
  for (let i = 0; i < grid.length; i++) {
    const tile = grid[i];
    map.set(normalizeKey(tile.code), tile);
    map.set(normalizeKey(tile.name), tile);
  }
  return map;
}

const PRESET_GRIDS: Record<Exclude<HexPreset, "custom">, readonly HexGridTile[]> = {
  us_states: US_STATES_HEX,
  sg_areas: SG_AREAS_HEX,
  world_regions: WORLD_REGIONS_HEX
};

const PRESET_LOOKUPS: Record<Exclude<HexPreset, "custom">, Map<string, HexGridTile>> = {
  us_states: buildPresetLookup(US_STATES_HEX),
  sg_areas: buildPresetLookup(SG_AREAS_HEX),
  world_regions: buildPresetLookup(WORLD_REGIONS_HEX)
};

function detectPreset(records: readonly HexCartogramRecord[]): HexPreset {
  const keys = records
    .map((r) => normalizeKey(r.region))
    .filter((k) => k.length > 0);
  if (keys.length === 0) return "custom";

  const candidates: Array<Exclude<HexPreset, "custom">> = [
    "us_states",
    "sg_areas",
    "world_regions"
  ];

  let bestPreset: HexPreset = "custom";
  let bestMatches = 0;
  let bestRatio = 0;

  for (const preset of candidates) {
    const lookup = PRESET_LOOKUPS[preset];
    let matches = 0;
    for (let i = 0; i < keys.length; i++) {
      if (lookup.has(keys[i])) {
        matches += 1;
      }
    }
    const ratio = matches / keys.length;
    if (matches > bestMatches || (matches === bestMatches && matches > 0 && ratio > bestRatio)) {
      bestPreset = preset;
      bestMatches = matches;
      bestRatio = ratio;
    }
  }

  return bestMatches > 0 ? bestPreset : "custom";
}

function buildCustomGrid(records: readonly HexCartogramRecord[]): HexGridTile[] {
  const seen = new Set<string>();
  const labels: string[] = [];
  for (let i = 0; i < records.length; i++) {
    const trimmed = records[i].region.trim();
    const key = normalizeKey(trimmed);
    if (!key || seen.has(key)) continue;
    seen.add(key);
    labels.push(trimmed);
  }

  const cols = Math.max(1, Math.ceil(Math.sqrt(labels.length)));
  return labels.map((label, idx) => {
    const col = idx % cols;
    const row = Math.floor(idx / cols);
    return offsetToAxial(col, row, label, label);
  });
}

function createPointyTopVertexOffsets(radius: number): HexVertex[] {
  const vertices: HexVertex[] = new Array(6);
  for (let i = 0; i < 6; i++) {
    const angle = (Math.PI / 180) * (60 * i - 30);
    vertices[i] = {
      x: radius * Math.cos(angle),
      y: radius * Math.sin(angle)
    };
  }
  return vertices;
}

export function computeHexCartogram(
  records: readonly HexCartogramRecord[],
  opts: HexCartogramOptions = {}
): HexCartogramResult {
  const padding = clamp(opts.padding ?? 0.05, 0, 0.35);
  const requestedPreset = opts.preset ?? "auto";
  const preset: HexPreset =
    requestedPreset === "auto" ? detectPreset(records) : requestedPreset;

  const grid: readonly HexGridTile[] =
    preset === "custom" ? buildCustomGrid(records) : PRESET_GRIDS[preset];
  const lookup =
    preset === "custom" ? buildPresetLookup(grid) : PRESET_LOOKUPS[preset];

  const matchedValues = new Map<string, { value: number; region: string }>();
  const unmatchedRegions: string[] = [];
  const unmatchedSeen = new Set<string>();

  for (let i = 0; i < records.length; i++) {
    const rec = records[i];
    const trimmed = rec.region.trim();
    const key = normalizeKey(trimmed);
    if (!key || !Number.isFinite(rec.value)) continue;

    const tile = lookup.get(key);
    if (!tile) {
      if (!unmatchedSeen.has(key)) {
        unmatchedSeen.add(key);
        unmatchedRegions.push(trimmed);
      }
      continue;
    }

    const existing = matchedValues.get(tile.code);
    if (existing) {
      existing.value += rec.value;
    } else {
      matchedValues.set(tile.code, {
        value: rec.value,
        region: rec.label?.trim() || trimmed
      });
    }
  }

  if (grid.length === 0) {
    return {
      preset,
      tiles: [],
      hexRadius: 0,
      vertexOffsets: [],
      matchedCount: 0,
      unmatchedRegions,
      minValue: null,
      maxValue: null
    };
  }

  // Pointy-top axial -> pixel in unit hex-radius space
  const rawX = new Array<number>(grid.length);
  const rawY = new Array<number>(grid.length);
  const halfHexWidth = SQRT3 / 2;

  let minX = Number.POSITIVE_INFINITY;
  let maxX = Number.NEGATIVE_INFINITY;
  let minY = Number.POSITIVE_INFINITY;
  let maxY = Number.NEGATIVE_INFINITY;

  for (let i = 0; i < grid.length; i++) {
    const x = SQRT3 * (grid[i].q + grid[i].r / 2);
    const y = 1.5 * grid[i].r;
    rawX[i] = x;
    rawY[i] = y;
    if (x - halfHexWidth < minX) minX = x - halfHexWidth;
    if (x + halfHexWidth > maxX) maxX = x + halfHexWidth;
    if (y - 1 < minY) minY = y - 1;
    if (y + 1 > maxY) maxY = y + 1;
  }

  const avail = 1 - 2 * padding;
  const spanX = Math.max(maxX - minX, 1e-9);
  const spanY = Math.max(maxY - minY, 1e-9);
  const hexRadius = Math.min(avail / spanX, avail / spanY);
  const offsetX = 0.5 - ((minX + maxX) / 2) * hexRadius;
  const offsetY = 0.5 - ((minY + maxY) / 2) * hexRadius;

  const vertexOffsets = createPointyTopVertexOffsets(hexRadius);

  let minValue: number | null = null;
  let maxValue: number | null = null;
  let matchedCount = 0;

  const tiles: HexCartogramTile[] = grid.map((tile, i) => {
    const cx = rawX[i] * hexRadius + offsetX;
    const cy = rawY[i] * hexRadius + offsetY;
    const entry = matchedValues.get(tile.code);
    const hasData = entry !== undefined;
    const value = hasData ? entry.value : null;

    if (hasData && value !== null) {
      matchedCount += 1;
      if (minValue === null || value < minValue) minValue = value;
      if (maxValue === null || value > maxValue) maxValue = value;
    }

    return {
      code: tile.code,
      name: tile.name,
      matchedRegion: entry ? entry.region : null,
      value,
      hasData,
      q: tile.q,
      r: tile.r,
      cx,
      cy,
      vertices: vertexOffsets.map((v) => ({ x: cx + v.x, y: cy + v.y }))
    };
  });

  return {
    preset,
    tiles,
    hexRadius,
    vertexOffsets,
    matchedCount,
    unmatchedRegions,
    minValue,
    maxValue
  };
}
